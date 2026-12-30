"""The Emerging Markets figures of the daily job (SPEC-0018 REQ-1804, REQ-1805, REQ-1807; ADR-0113; PLAN-0010 T3, T4):
Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan, from the IMF, the World Bank's data and the national banks.
Addresses, shapes and terms: docs/domain/economy-central-asia-caucasus-sources.md (re-checked 2026-12-25).

Readers — pure functions, an answer's bytes in, dated values out. Anything unexpected refuses the whole answer: a missing
country, a value that is not a number, a rate that is not positive, two US-dollar entries. Their messages never quote the
answer (the job's log is public). An exception that is none of these is a fault of this code: the series is not stored
and the job ends red (ingest/job.py reader_error).
- IMF `CPI` (SDMX-ML): the series "YOY_PCH_PA_PT" per country, by month.
- IMF `WEO` (SDMX-ML): only years AFTER the country's and indicator's LATEST_ACTUAL_ANNUAL_DATA, as forecasts; a year at
  or before it is dropped (actual growth comes from the World Bank).
- World Bank (JSON): one indicator, a year without a value is skipped.
- Four banks: the one US-dollar rate with the date the file gives.
- The Central Bank of Armenia: the US-dollar row of the box "Exchange Rates" on its home page, with the box's "Updated
  at" day (D-144; PLAN-0010, deviations of 2026-12-26: the bank's rates service did not accept a connection from the
  build machine on two days, so no answer of it could be recorded). The page is the one the policy rate is read from:
  one request a run serves both.
- IMF `CPI` for the United Kingdom and Japan (SPEC-0024 REQ-2402; PLAN-0015 T5; docs/domain/fred.md): the same reader on a
  request of their own (CPI_PAIR), so a fault in that answer cannot take the five countries' figures with it; the job
  asks it after every other series of the IMF (`asked_last`).
- The four large economies (PLAN-0014, deviation of 2026-12-28; docs/domain/four-large-economies-sources.md): the
  United States, the euro area, the United Kingdom and Japan from the same two sources, for the text "What is
  happening". Requests of their own again (FOUR), asked last. The IMF names the euro area G163 and has only its
  harmonised index (HICP) there; the World Bank names it EMU.
- The federal funds rate from the Federal Reserve Board's own file (ingest/board.py), as a series beside FRED's; and the
  10-year Treasury yield, DGS10, from the same answer in place of FRED's (the owner's word of 2026-12-30, D-703).
- The policy rate on the five banks' own web pages: ingest/policy_rate.py (REQ-1820; PLAN-0012), asked for here.

`Economy` is one run's fetcher: the IMF's and the World Bank's answers are asked for once and handed to each series; a
request holds the job at most 25 s in all, and a host that could not be connected to is not asked again. It also refuses
a bank's rate that cannot be right (_plausible) and an answer from another site than the one written here (_ask).
"""

from __future__ import annotations

import datetime as dt
import json
import re
import xml.etree.ElementTree as ET
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx

from ingest import board, policy_rate
from ingest.bounded import DeadlinePassed, within
from ingest.fred import FredParseError, Observation, ParsedSeries
from ingest.georgia import _connect_guard, _note_connect_failure
from ingest.job import SourceError, history_start, reader_error

# registry source id → the name the public log uses
SOURCES = {
    "imf": "International Monetary Fund",
    "wbdata": "World Bank data",
    "nbk": "National Bank of Kazakhstan",
    "cbu": "Central Bank of Uzbekistan",
    "nbkr": "National Bank of the Kyrgyz Republic",
    "cbar": "Central Bank of Azerbaijan",
    "cba": "Central Bank of Armenia",
    "frbdata": "Federal Reserve Board data",
    "frbh15": "Federal Reserve Board, H.15 (10-year yield)",
    **policy_rate.SOURCES,  # each bank's own page with its policy rate is a source beside the bank's rate file
}
COUNTRIES = ("KAZ", "UZB", "KGZ", "ARM", "AZE")
CPI_PAIR = ("GBR", "JPN")  # inflation only
FOUR = ("USA", "EMU", "GBR", "JPN")  # EMU: the euro area, by the World Bank's code
_AT_IMF = {"USA": "USA", "EMU": "G163", "GBR": "GBR", "JPN": "JPN"}
CPI_TWO = {("USA", "CPI"): "USA", ("G163", "HICP"): "EMU"}  # inflation of the two that CPI_PAIR lacks
BOARD_FUNDS_RATE = "FRBFEDFUNDS"
BOARD_TEN_YEAR = "DGS10"
# the series read from the Board's release H.15 → its id in ingest/board.py; one request serves them
BOARD = {BOARD_FUNDS_RATE: "DFF", BOARD_TEN_YEAR: "DGS10"}
BOARD_SECONDS = 60.0  # for the Board's file, 4.3 MB packed and 71 MB unpacked: here it took about 10 s
REQUEST_SECONDS = 25.0
READ_SECONDS = 10.0  # for reading one bank's web page once it is here: the real ones take less than 0.1 s
MAX_BYTES = 8_000_000 # the largest answer seen is about 0.3 MB
IMF_API = "https://api.imf.org/external/sdmx/2.1/data"
WB_API = "https://api.worldbank.org/v2/country"
NBK_RATES = "https://nationalbank.kz/rss/rates_all.xml"
CBU_RATES = "https://cbu.uz/en/arkhiv-kursov-valyut/json/USD"
NBKR_RATES = "https://www.nbkr.kg/XML/daily.xml"
CBAR_RATES = "https://www.cbar.az/currencies"
CBA_RATES = "https://www.cba.am/en/"  # the bank's home page; also the address of its policy rate (ingest/policy_rate.py)
GDP_GROWTH, UNEMPLOYMENT = "NY.GDP.MKTP.KD.ZG", "SL.UEM.TOTL.ZS"

_ISO = "|".join(COUNTRIES)
_PER_COUNTRY = re.compile(rf"^(IMFCPIYOY|IMFWEOGDPF|IMFWEOCPIF|WBGDPGROWTH|WBUNEMP)({_ISO})$")
_PAIR_CPI = re.compile(rf"^IMFCPIYOY({'|'.join(CPI_PAIR)})$")
_FOUR = re.compile(r"^(?:(IMFCPIYOY)(USA|EMU)|(IMFWEOGDPF|IMFWEOCPIF|WBGDPGROWTH)(USA|EMU|GBR|JPN)|(WBUNEMP)(USA|GBR|JPN))$")
UNEMPLOYMENT_OF = ("USA", "GBR", "JPN")  # the euro area's own comes from the ECB (ingest/ecb.py)
# a bank's series → how far its country's clock is ahead of UTC: its rate is dated by the day it applies to there, and at
# the daily run's 22:30 UTC that day is already the next one
_RATE_OFFSETS = {"NBKKZTUSD": 5, "CBUUZSUSD": 5, "NBKRKGSUSD": 6, "CBARAZNUSD": 4, "CBAAMDUSD": 4}
_RATE_DAYS = 30
# A rate may differ from the last stored one by at most this share. An official rate moves by a few percent on a hard day,
# and the fault this is for, a misplaced decimal mark, is a factor of ten; 30 % lies far from both. A real step beyond it
# is refused every day, by name in the log, until a person has looked and raised the limit here.
_RATE_STEP = Decimal("0.3")
# Nothing stored yet: the rates recorded on 2026-12-25, the dram's on 2026-12-26
# (docs/domain/economy-central-asia-caucasus-sources.md); a first rate must lie less than ten times away from its own.
_RATE_SEEN = {"NBKKZTUSD": Decimal("459.23"), "CBUUZSUSD": Decimal("12106.23"), "NBKRKGSUSD": Decimal("87.45"),
              "CBARAZNUSD": Decimal("1.7"), "CBAAMDUSD": Decimal("357.13")}
_REDIRECTS = 5
_WEO_INDICATOR = {"IMFWEOGDPF": "NGDP_RPCH", "IMFWEOCPIF": "PCPIPCH"}

Fetch = Callable[[dt.date, dt.date], ParsedSeries]


class EconomyParseError(FredParseError):
    """The answer is not what the source publishes; nothing from it may be stored."""


# ── readers ───────────────────────────────────────────────────────────────────────────────────────────────────────
def _number(text: object, what: str) -> Decimal:
    try:
        value = Decimal(str(text).strip())
    except InvalidOperation:
        raise EconomyParseError(f"{what}: a value that is not a number") from None
    if not value.is_finite():
        raise EconomyParseError(f"{what}: a value that is not a number")
    return value


def _tidy(value: Decimal) -> Decimal:
    """Six decimals, without trailing zeros: the World Bank's 7.09999999999999 is its 7.1."""
    return Decimal(format(value.quantize(Decimal("0.000001")).normalize(), "f"))


def _percent(text: object, what: str) -> Decimal:
    value = _number(text, what)
    if not Decimal(-100) <= value <= Decimal(1000):
        raise EconomyParseError(f"{what}: a value that is not a plausible percentage")
    return _tidy(value)


def _series(rows: dict[dt.date, Decimal], what: str) -> ParsedSeries:
    if not rows:
        raise EconomyParseError(f"{what}: no values")
    return ParsedSeries(tuple(Observation(day, rows[day]) for day in sorted(rows)), ())


def _add(rows: dict[dt.date, Decimal], day: dt.date, value: Decimal, what: str) -> None:
    if day in rows:
        raise EconomyParseError(f"{what}: a period appears twice")
    rows[day] = value


def _xml(body: bytes, what: str) -> ET.Element:
    try:
        return ET.fromstring(body)
    except (ET.ParseError, LookupError, ValueError):
        raise EconomyParseError(f"{what}: the answer is not XML") from None


def _json(body: bytes, what: str) -> Any:
    try:
        return json.loads(body.decode("utf-8-sig"), parse_float=Decimal)
    except (ValueError, RecursionError):
        raise EconomyParseError(f"{what}: the answer is not JSON") from None


def _sdmx(root: ET.Element, wanted: Callable[[dict[str, str]], Any], period: Callable[[str], dt.date | None],
          what: str) -> dict[Any, dict[dt.date, Decimal]]:
    """The series of an SDMX-ML answer that `wanted` gives a key; an observation without a value is SDMX's missing one."""
    out: dict[Any, dict[dt.date, Decimal]] = {}
    for series in root.iter("Series"):
        key = wanted(series.attrib)
        if key is None:
            continue
        if key in out:
            raise EconomyParseError(f"{what}: a series appears twice")
        rows = out[key] = {}
        for obs in series.iter("Obs"):
            day = period(obs.get("TIME_PERIOD", ""))
            if day is None:
                raise EconomyParseError(f"{what}: a period in another form")
            value = obs.get("OBS_VALUE")
            if value is None or value.strip() in ("", "NaN"):
                continue
            _add(rows, day, _percent(value, what), what)
    return out


def _month(text: str) -> dt.date | None:
    found = re.fullmatch(r"((?:19|20)\d\d)-M(0[1-9]|1[0-2])", text)
    return dt.date(int(found.group(1)), int(found.group(2)), 1) if found else None


def _year(text: str) -> dt.date | None:
    return dt.date(int(text), 1, 1) if re.fullmatch(r"(19|20)\d\d", text) else None


def parse_imf_cpi(body: bytes, countries: tuple[str, ...] = COUNTRIES,
                  named: dict[tuple[str, str], str] | None = None) -> dict[str, ParsedSeries]:
    """The IMF's `CPI` answer → headline inflation on a year, in percent, for each of `countries`, dated the first of the
    month. `named`: instead of `countries`, the IMF's own country and index type → our code."""
    what = "IMF CPI"
    if named is not None:
        return _named_cpi(body, named, what)

    def wanted(a: dict[str, str]) -> str | None:
        keys = ("INDEX_TYPE", "COICOP_1999", "TYPE_OF_TRANSFORMATION", "FREQUENCY")
        return a.get("COUNTRY") if tuple(a.get(k) for k in keys) == ("CPI", "_T", "YOY_PCH_PA_PT", "M") else None

    found = _sdmx(_xml(body, what), wanted, _month, what)
    return {iso: _series(found.get(iso, {}), f"{what} {iso}") for iso in countries}


def _named_cpi(body: bytes, named: dict[tuple[str, str], str], what: str) -> dict[str, ParsedSeries]:
    def wanted(a: dict[str, str]) -> str | None:
        keys = ("COICOP_1999", "TYPE_OF_TRANSFORMATION", "FREQUENCY")
        if tuple(a.get(k) for k in keys) != ("_T", "YOY_PCH_PA_PT", "M"):
            return None
        return named.get((a.get("COUNTRY", ""), a.get("INDEX_TYPE", "")))

    found = _sdmx(_xml(body, what), wanted, _month, what)
    return {iso: _series(found.get(iso, {}), f"{what} {iso}") for iso in named.values()}


def parse_imf_weo(body: bytes, countries: tuple[str, ...] = COUNTRIES) -> dict[tuple[str, str], ParsedSeries]:
    """The IMF's `WEO` answer → the forecasts per (indicator, country): only years after LATEST_ACTUAL_ANNUAL_DATA."""
    what = "IMF WEO"
    root = _xml(body, what)
    actual: dict[tuple[str, str], int] = {}
    for group in root.iter("Group"):
        if "LATEST_ACTUAL_ANNUAL_DATA" in group.attrib and "COUNTRY" in group.attrib:
            day = _year(group.attrib["LATEST_ACTUAL_ANNUAL_DATA"])
            if day is None:
                raise EconomyParseError(f"{what}: the latest actual year is not a year")
            key = (group.get("INDICATOR", ""), group.attrib["COUNTRY"])
            if actual.setdefault(key, day.year) != day.year:
                raise EconomyParseError(f"{what}: two latest actual years for one series")

    def wanted(a: dict[str, str]) -> tuple[str, str] | None:
        return (a.get("INDICATOR", ""), a.get("COUNTRY", "")) if a.get("FREQUENCY") == "A" else None

    found = _sdmx(root, wanted, _year, what)
    out: dict[tuple[str, str], ParsedSeries] = {}
    for indicator in _WEO_INDICATOR.values():
        for iso in countries:
            key = (indicator, iso)
            if key not in actual:
                raise EconomyParseError(f"{what} {indicator} {iso}: the answer does not say which years are actual")
            after = {day: value for day, value in found.get(key, {}).items() if day.year > actual[key]}
            out[key] = _series(after, f"{what} {indicator} {iso}")
    return out


def parse_world_bank(body: bytes, code: str, countries: tuple[str, ...] = COUNTRIES) -> dict[str, ParsedSeries]:
    """The World Bank's answer for one indicator → percent per country, dated 1 January of the year."""
    what = f"World Bank {code}"
    payload = _json(body, what)
    if not (isinstance(payload, list) and len(payload) == 2 and isinstance(payload[0], dict) and isinstance(payload[1], list)):
        raise EconomyParseError(f"{what}: the answer is not a page of values")
    if payload[0].get("pages") != 1:
        raise EconomyParseError(f"{what}: the answer has more than one page")
    found: dict[str, dict[dt.date, Decimal]] = {iso: {} for iso in countries}
    for rec in payload[1]:
        if not isinstance(rec, dict) or not isinstance(rec.get("indicator"), dict) or rec["indicator"].get("id") != code:
            raise EconomyParseError(f"{what}: a row of another indicator")
        iso, day = rec.get("countryiso3code"), _year(str(rec.get("date")))
        if not isinstance(iso, str) or iso not in found or day is None:
            raise EconomyParseError(f"{what}: a row of another country or without a year")
        if rec.get("value") is None:
            continue
        value = _percent(rec["value"], what)
        if code == UNEMPLOYMENT and not Decimal(0) <= value <= Decimal(100):
            raise EconomyParseError(f"{what}: a value that is not a rate")
        _add(found[iso], day, value, what)
    return {iso: _series(rows, f"{what} {iso}") for iso, rows in found.items()}


def _rate(day: object, per: object, value: object, what: str) -> ParsedSeries:
    """One US-dollar rate: DD.MM.YYYY, the number of dollars it is for, the amount."""
    try:
        date = dt.datetime.strptime(str(day).strip(), "%d.%m.%Y").date()
    except ValueError:
        raise EconomyParseError(f"{what}: no date in the form DD.MM.YYYY") from None
    dollars, amount = _number(per, what), _number(value, what)
    if dollars <= 0 or amount <= 0:
        raise EconomyParseError(f"{what}: a rate that is not positive")
    try:
        return _series({date: _tidy(amount / dollars)}, what)
    except ArithmeticError:  # beyond what a decimal here holds
        raise EconomyParseError(f"{what}: refused: implausible rate (out of all bounds)") from None


def _one(entries: list[Any], what: str) -> Any:
    if len(entries) != 1:
        raise EconomyParseError(f"{what}: {len(entries)} US-dollar entries instead of one")
    return entries[0]


def parse_nbk(body: bytes) -> ParsedSeries:
    """National Bank of Kazakhstan, `rates_all.xml` → tenge per US dollar."""
    what = "National Bank of Kazakhstan"
    items = [i for i in _xml(body, what).iter("item") if (i.findtext("title") or "").strip() == "USD"]
    usd = _one(items, what)
    return _rate(usd.findtext("pubDate"), usd.findtext("quant"), usd.findtext("description"), what)


def parse_cbu(body: bytes) -> ParsedSeries:
    """Central Bank of Uzbekistan, JSON → soum per US dollar."""
    what = "Central Bank of Uzbekistan"
    payload = _json(body, what)
    if not isinstance(payload, list):
        raise EconomyParseError(f"{what}: the answer is not a list")
    usd = _one([r for r in payload if isinstance(r, dict) and r.get("Ccy") == "USD"], what)
    return _rate(usd.get("Date"), usd.get("Nominal"), usd.get("Rate"), what)


def parse_nbkr(body: bytes) -> ParsedSeries:
    """National Bank of the Kyrgyz Republic, `daily.xml` (windows-1251, a decimal comma) → som per US dollar."""
    what = "National Bank of the Kyrgyz Republic"
    root = _xml(body, what)
    usd = _one([c for c in root.iter("Currency") if c.get("ISOCode") == "USD"], what)
    value = (usd.findtext("Value") or "").strip()
    if not re.fullmatch(r"\d+(,\d+)?", value):
        raise EconomyParseError(f"{what}: a rate not written with a decimal comma")
    return _rate(root.get("Date"), usd.findtext("Nominal"), value.replace(",", "."), what)


def parse_cbar(body: bytes) -> ParsedSeries:
    """Central Bank of Azerbaijan, dated XML → manat per US dollar."""
    what = "Central Bank of Azerbaijan"
    root = _xml(body, what)
    usd = _one([v for v in root.iter("Valute") if v.get("Code") == "USD"], what)
    return _rate(root.get("Date"), usd.findtext("Nominal"), usd.findtext("Value"), what)


_CBA_HEADING, _CBA_CELL, _CBA_VALUE, _CBA_DATE = "news__right-title", "news__table-cell", "news__table-cell--value", "news__exchange-date"
_CBA_UPDATED = "Updated at: "


def parse_cba(body: bytes) -> ParsedSeries:
    """Central Bank of Armenia, its home page → dram per US dollar, dated by the day the box says it was updated. Only
    the box's own rows are read: from its heading "Exchange Rates" to its date. One way forward through the page's
    texts, so the time grows with the page's length."""
    what = "Central Bank of Armenia"
    try:
        texts = policy_rate._texts(body)
    except policy_rate.PolicyRateError:
        raise EconomyParseError(f"{what}: the page is not UTF-8 text") from None
    headings = [at for at, t in enumerate(texts) if t.tag == "h2" and _CBA_HEADING in t.classes and t.text == "Exchange Rates"]
    dates = [at for at, t in enumerate(texts) if t.tag == "span" and _CBA_DATE in t.classes]
    if len(headings) != 1:
        raise EconomyParseError(f"{what}: the heading of the rates box is not where it was on the page")
    if len(dates) != 1 or dates[0] < headings[0] or not texts[dates[0]].text.startswith(_CBA_UPDATED):
        raise EconomyParseError(f"{what}: the date of the rates box is not where it was on the page")
    box = texts[headings[0] + 1:dates[0]]
    at = _one([n for n, t in enumerate(box) if t.tag == "td" and _CBA_CELL in t.classes and t.text == "USD"], what)
    cells = box[at + 1:at + 3]
    if (len(cells) != 2 or any(c.tag != "td" or _CBA_CELL not in c.classes for c in cells) or _CBA_VALUE in cells[0].classes
            or _CBA_VALUE not in cells[1].classes or not all(re.fullmatch(r"[0-9]+(\.[0-9]+)?", c.text) for c in cells)):
        raise EconomyParseError(f"{what}: no rate in the expected form in the US-dollar row")
    return _rate(texts[dates[0]].text.removeprefix(_CBA_UPDATED), cells[0].text, cells[1].text, what)


def _plausible(series_id: str, rate: Decimal, last: Decimal | None) -> None:
    """Refuses a rate that cannot be right: too far from the last stored one or, with none stored, from the recorded one."""
    if last is not None:
        fits, why = abs(rate - last) <= last * _RATE_STEP, f"more than {_RATE_STEP:.0%} from the last stored one"
    else:
        seen = _RATE_SEEN[series_id]
        fits, why = seen / 10 < rate < seen * 10, "outside the range for a first value"
    if not fits:
        raise EconomyParseError(f"refused: implausible rate ({why})")


# ── one run's fetcher ─────────────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class _Kept:
    """An answer already asked for in this run, or why it failed."""

    value: Any = None
    error: Exception | None = None


class Economy:
    """The economy sources of one run of the job."""

    def __init__(self, client: httpx.Client, seconds: float = REQUEST_SECONDS,
                 last_rates: dict[str, Decimal] | None = None,
                 last_policy: dict[str, policy_rate.Stored] | None = None) -> None:
        """`last_rates`: the last stored value of each bank's series that has one; `last_policy`: the newest stored row
        of each policy rate that has one."""
        self.client, self.seconds, self.last_rates = client, seconds, last_rates or {}
        self.last_policy = last_policy or {}
        self._kept: dict[str, _Kept] = {}

    @staticmethod
    def span(series_id: str, now: dt.datetime) -> tuple[dt.date, dt.date]:
        """The dates a run may store. A rate: up to today where the bank is. A forecast: years still to come. The IMF's
        and the World Bank's figures: the whole history each time — one answer holds it, and a yearly value is dated
        1 January, which a window of the last 400 days would miss when it is published late."""
        if series_id in policy_rate.BANKS:
            return policy_rate.span(series_id, now)
        if series_id in _RATE_OFFSETS:
            local = (now + dt.timedelta(hours=_RATE_OFFSETS[series_id])).date()
            return local - dt.timedelta(days=_RATE_DAYS), local
        if series_id == BOARD_FUNDS_RATE:
            return history_start(now.date(), "Daily"), now.date()
        start = history_start(now.date(), "Monthly")
        if series_id.startswith("IMFWEO"):
            return start, dt.date(now.year + 10, 12, 31)
        return start, now.date()

    @staticmethod
    def asked_last(series_id: str) -> int:
        """The order of the soft sources' requests: a host that did not answer in time is not asked again in the run,
        and the Data Portal's series share one deadline, so what came later is asked later. 0: the five countries and
        the euro area's unemployment; 1: the pair's inflation; 2: the four large economies and the ECB's rate; 3: the
        Board's file, the largest. Before them all, -1: the 10-year yield, which the digest and the letter read; it
        brings the Board's file with it, and that holds the run twice BOARD_SECONDS at most."""
        if series_id == BOARD_TEN_YEAR:
            return -1
        if series_id == BOARD_FUNDS_RATE:
            return 3
        if _FOUR.match(series_id) or series_id == "ECBDEPOSITRATE":
            return 2
        return 1 if _PAIR_CPI.match(series_id) else 0

    def fetch_for(self, series_id: str) -> Fetch:
        per_country = _PER_COUNTRY.match(series_id) or _PAIR_CPI.match(series_id)
        four = _FOUR.match(series_id)

        def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
            if (per_country is None and four is None and series_id not in _RATE_OFFSETS and series_id not in policy_rate.BANKS
                    and series_id not in BOARD):
                raise SourceError("this economy series has no reader")  # inside the series' run: recorded, a note
            try:
                if series_id in policy_rate.BANKS:
                    page = self._page(policy_rate.BANKS[series_id].url)
                    try:
                        return within(READ_SECONDS, lambda: policy_rate.read(series_id, page, self.last_policy.get(series_id), end))
                    except DeadlinePassed:
                        raise SourceError(f"refused: the page was not read within {READ_SECONDS:.0f} s") from None
                if series_id in BOARD:
                    return self._board(BOARD[series_id])
                if four is not None:
                    kind, iso = (part for part in four.groups() if part)
                    return self._four(kind, iso, start, end)
                if per_country is None:
                    return self._bank(series_id, start, end)
                if per_country.re is _PAIR_CPI:
                    return self._pair(per_country.group(1), start)
                return self._shared(per_country.group(1), per_country.group(2), start, end)
            except (SourceError, FredParseError):
                raise
            except Exception as exc:  # noqa: BLE001 — a fault of this code: the others are stored first, then the job is red
                raise reader_error(exc) from None

        return fetch

    def _pair(self, iso: str, start: dt.date) -> ParsedSeries:
        """The United Kingdom's and Japan's inflation: one request for the two, apart from the five countries'."""
        url = f"{IMF_API}/CPI/{'+'.join(CPI_PAIR)}.CPI._T.YOY_PCH_PA_PT.M"
        since = {"startPeriod": f"{start:%Y-%m}"}
        return self._once("cpi-pair", lambda: parse_imf_cpi(self._ask("GET", url, since), CPI_PAIR))[iso]

    def _four(self, kind: str, iso: str, start: dt.date, end: dt.date) -> ParsedSeries:
        """A figure of a large economy: three answers of the IMF and the World Bank for the four together, and none of
        them shared with the five countries."""
        if kind == "IMFCPIYOY":
            places, kinds = ("+".join(dict.fromkeys(part)) for part in zip(*CPI_TWO))
            url = f"{IMF_API}/CPI/{places}.{kinds}._T.YOY_PCH_PA_PT.M"
            since = {"startPeriod": f"{start:%Y-%m}"}
            return self._once("cpi-two", lambda: parse_imf_cpi(self._ask("GET", url, since), named=CPI_TWO))[iso]
        if kind in _WEO_INDICATOR:
            places = tuple(_AT_IMF.values())
            url = f"{IMF_API}/WEO/{'+'.join(places)}.{'+'.join(_WEO_INDICATOR.values())}.A"
            since = {"startPeriod": str(end.year - 15)}
            got = self._once("weo-four", lambda: parse_imf_weo(self._ask("GET", url, since), places))
            return got[(_WEO_INDICATOR[kind], _AT_IMF[iso])]
        code, of = (GDP_GROWTH, FOUR) if kind == "WBGDPGROWTH" else (UNEMPLOYMENT, UNEMPLOYMENT_OF)
        url = f"{WB_API}/{';'.join(of)}/indicator/{code}"
        params = {"format": "json", "per_page": "1000", "date": f"{start.year}:{end.year}"}
        return self._once(f"{code}-four", lambda: parse_world_bank(self._ask("GET", url, params), code, of))[iso]

    def _board(self, wanted: str) -> ParsedSeries:
        """One series of the Board's release H.15. One request a run; each series is read from the file by itself, so a
        fault in another one costs it nothing. The request and each reading take at most BOARD_SECONDS."""
        try:
            packed = self._once("board-h15", lambda: within(BOARD_SECONDS, lambda: board.fetch_zip(self.client, "H15")))
            return within(BOARD_SECONDS, lambda: board.parse_zip(packed, "H15", frozenset({wanted})))[wanted]
        except DeadlinePassed:
            raise SourceError(f"Board H15: no answer within {BOARD_SECONDS:.0f} s") from None
        except board.BoardFetchError as exc:  # its message is fixed text
            raise SourceError(str(exc)) from None

    def _shared(self, kind: str, iso: str, start: dt.date, end: dt.date) -> ParsedSeries:
        five = "+".join(COUNTRIES)
        if kind == "IMFCPIYOY":
            url = f"{IMF_API}/CPI/{five}.CPI._T..M"
            return self._once("cpi", lambda: parse_imf_cpi(self._ask("GET", url, {"startPeriod": f"{start:%Y-%m}"})))[iso]
        if kind in _WEO_INDICATOR:
            url = f"{IMF_API}/WEO/{five}.{'+'.join(_WEO_INDICATOR.values())}.A"
            # the flag can lag a few years behind; the years at or before it are dropped anyway
            since = {"startPeriod": str(end.year - 15)}
            return self._once("weo", lambda: parse_imf_weo(self._ask("GET", url, since)))[(_WEO_INDICATOR[kind], iso)]
        code = GDP_GROWTH if kind == "WBGDPGROWTH" else UNEMPLOYMENT
        url = f"{WB_API}/{';'.join(COUNTRIES)}/indicator/{code}"
        params = {"format": "json", "per_page": "1000", "date": f"{start.year}:{end.year}"}
        return self._once(code, lambda: parse_world_bank(self._ask("GET", url, params), code))[iso]

    def _bank(self, series_id: str, start: dt.date, end: dt.date) -> ParsedSeries:
        if series_id == "NBKKZTUSD":
            got = parse_nbk(self._ask("GET", NBK_RATES))
        elif series_id == "CBUUZSUSD":
            got = parse_cbu(self._ask("GET", f"{CBU_RATES}/{end:%Y-%m-%d}/"))
        elif series_id == "NBKRKGSUSD":
            got = parse_nbkr(self._ask("GET", NBKR_RATES))
        elif series_id == "CBAAMDUSD":
            page = self._page(CBA_RATES)
            try:
                got = within(READ_SECONDS, lambda: parse_cba(page))
            except DeadlinePassed:
                raise SourceError(f"refused: the page was not read within {READ_SECONDS:.0f} s") from None
        else:
            got = parse_cbar(self._ask("GET", f"{CBAR_RATES}/{end:%d.%m.%Y}.xml"))
        if got.observations[-1].date < start:
            raise EconomyParseError(f"the newest rate is more than {_RATE_DAYS} days old")
        _plausible(series_id, got.observations[-1].value, self.last_rates.get(series_id))
        return got

    def _page(self, url: str) -> bytes:
        """A bank's web page, asked for once in a run: Armenia's home page holds its policy rate and its dollar rate."""
        return self._once(url, lambda: self._ask("GET", url))

    def _once(self, key: str, load: Callable[[], Any]) -> Any:
        if key not in self._kept:
            try:
                self._kept[key] = _Kept(value=load())
            except Exception as exc:  # noqa: BLE001 — kept and raised again for each series of the answer
                self._kept[key] = _Kept(error=exc)
        kept = self._kept[key]
        if kept.error is not None:
            raise kept.error
        return kept.value

    def _ask(self, method: str, url: str, params: dict[str, str] | None = None) -> bytes:
        """One request, at most `seconds` in all; its body when the answer is HTTP 200. A redirect is followed only to
        https on the same site (nationalbank.kz and its subdomains): any other address is refused before it is asked."""
        domain = _connect_guard(self.client, url)
        host = httpx.URL(url).host
        site = ".".join(host.split(".")[-2:])  # every host written in this file is a name under a two-part domain

        def request() -> tuple[int, bytes]:
            ask = self.client.build_request(method, url, params=params, timeout=self.seconds)
            for _ in range(_REDIRECTS + 1):
                answer = self.client.send(ask, stream=True, follow_redirects=False)
                try:
                    if answer.next_request is None:
                        body = bytearray()
                        for chunk in answer.iter_bytes():
                            body += chunk
                            if len(body) > MAX_BYTES:
                                raise SourceError(f"{host} answered with more than {MAX_BYTES} bytes")
                        return answer.status_code, bytes(body)
                    ask = answer.next_request
                finally:
                    answer.close()
                to = ask.url
                if to.scheme != "https" or to.port is not None or not f".{to.host}".endswith(f".{site}"):
                    raise SourceError(f"{host} sent the job to another address: refused")
            raise SourceError(f"{host}: too many redirects")

        try:
            status, body = within(self.seconds, request)
        except httpx.HTTPError as exc:
            _note_connect_failure(self.client, domain, exc)
            raise SourceError(f"request to {host} failed: {type(exc).__name__}") from None
        except DeadlinePassed as exc:
            # nobody can say whether it ever connected: treated as a host that could not be reached
            _note_connect_failure(self.client, domain, httpx.ConnectTimeout(str(exc)))
            raise SourceError(f"request to {host} failed: {exc}") from None
        if status != 200:
            raise SourceError(f"{host} answered HTTP {status}")
        return body
