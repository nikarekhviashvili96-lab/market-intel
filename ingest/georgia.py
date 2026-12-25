"""Fetchers for the Georgia page (SPEC-0003): the National Bank of Georgia (NBG) and Geostat, run by the same job as
FRED (ingest/job.py `run`, with a fetch that returns already-parsed observations).

- NBG official exchange rates, GEL per unit of currency: the site's CSV export
  `.../monetarypolicy/currencies/export/csv?currencies=USD&start=YYYY-MM-DD&end=YYYY-MM-DD` — one row per date,
  `Code,Quantity,Rate,Diff,Name,Date,ValidFromDate` with M/D/YYYY dates; stored on `ValidFromDate` (the day the
  official rate applies to), value = Rate / Quantity.
- NBG monetary policy rate: `.../MonetaryPolicy/Rates?take=99&skip=N` — every Monetary Policy Committee decision
  (`date`, `rate`), paged; stored on the decision's date.
- Geostat CPI, year on year: the XLSX "Consumer Price Index to the same month of the previous year", sheet
  "Georgia", row "Total": the index with the same month a year earlier = 100; stored as value − 100 (%).
Checked 2026-11-29 (docs/domain/georgia-sources.md). Anything unexpected refuses the whole answer, as for FRED.

SPEC-0012 (checked 2026-12-12, same file): Geostat's annual unemployment rate and quarterly real GDP growth (XLSX, the
link read off each category page), and the Pension Fund of Georgia — its public JSON API behind pensions.ge (total net
assets and each portfolio's unit price, daily) and its monthly Georgian "statistical data" news items (participants,
beneficiaries, pensions paid out), read with plain patterns. The job reads the fund through `PensionFund` (D-133): all
seven series together may hold it at most PFG_SECONDS, and their failure is a note.
"""

from __future__ import annotations

import csv
import datetime as dt
import html
import io
import re
import time
import xml.etree.ElementTree as ET
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation

import httpx

from ingest.bounded import DeadlinePassed, within
from ingest.fred import FredParseError, Observation, ParsedSeries
from ingest.job import LATER_RUN_DAYS_SLOW, SourceError

NBG_API = "https://nbg.gov.ge/gw/api/ct"
FX_CSV = f"{NBG_API}/monetarypolicy/currencies/export/csv"
POLICY_RATES = f"{NBG_API}/MonetaryPolicy/Rates"
# Geostat re-uploads the workbook every month under a new media id (83814 → 84610 between Nov and Dec 2026, so the
# fixed link answered 404 from 2026-12-04): the job reads the current link off the category page each run.
GEOSTAT_CPI_PAGE = "https://www.geostat.ge/en/modules/categories/26/consumer-price-index-inflation"
_CPI_LINK = re.compile(r"media/\d+/consumer-price-index-to-the-same-month-of-previous-year\.xlsx", re.I)
PAGE = 99  # the rates endpoint refuses take >= 100
# SPEC-0012: the annual unemployment rate and quarterly real GDP growth, each a workbook whose media id changes with
# each upload, so the link is read off its category page like the CPI's
GEOSTAT_LABOUR_PAGE = "https://www.geostat.ge/en/modules/categories/683/Employment-Unemployment"
GEOSTAT_GDP_PAGE = "https://www.geostat.ge/en/modules/categories/23/gross-domestic-product-gdp"
_LABOUR_LINK = re.compile(r"media/\d+/01-Labour-Force-Indicators\.xlsx", re.I)
_GDP_LINK = re.compile(r"media/\d+/06_Real-GDP-Growth\.xlsx", re.I)
UNEMPLOYMENT_SERIES = "GEOSTATUNEMP"
GDP_SERIES = "GEOSTATGDPYOY"

# registry id → what to fetch. Any NBGGEL<code> is GEL per unit of that currency (SPEC-0010 REQ-1013: one series per
# currency held); USD and EUR are on the Georgia page.
FX_SERIES = {"NBGGELUSD": "USD", "NBGGELEUR": "EUR"}
FX_ID = re.compile(r"^NBGGEL([A-Z]{3})$")
POLICY_SERIES = "NBGPOLICYRATE"
CPI_SERIES = "GEOSTATCPIYOY"
SERIES_IDS = (*FX_SERIES, POLICY_SERIES, CPI_SERIES, "GEOSTATUNEMP", "GEOSTATGDPYOY")

Fetch = Callable[[dt.date, dt.date], ParsedSeries]


class GeorgiaParseError(FredParseError):
    """The answer is not what the source publishes; nothing from it may be stored."""


# the hosts not asked again in a run once a connection to one has failed: the Pension Fund's (they share one server,
# D-096) and those of the economy sources (ingest/economy.py; ADR-0113 decision 2)
FAIL_FAST_DOMAINS = ("pensions.ge", "api.imf.org", "api.worldbank.org", "nationalbank.kz", "cbu.uz", "nbkr.kg", "cbar.az")


def _connect_guard(client: httpx.Client, url: str) -> str:
    """After one request to one of FAIL_FAST_DOMAINS has failed to CONNECT in this run, the other requests to it fail
    at once instead of waiting again. They are still recorded as failed."""
    host = httpx.URL(url).host
    for domain in FAIL_FAST_DOMAINS:
        if host == domain or host.endswith("." + domain):
            if domain in getattr(client, "_connect_failed", set()):
                raise SourceError(f"request to {host} failed: skipped, an earlier request to {domain} could not connect")
            return domain
    return ""


def _note_connect_failure(client: httpx.Client, domain: str, exc: Exception) -> None:
    if domain and isinstance(exc, (httpx.ConnectTimeout, httpx.ConnectError)):
        if not hasattr(client, "_connect_failed"):
            client._connect_failed = set()  # type: ignore[attr-defined]
        client._connect_failed.add(domain)  # type: ignore[attr-defined]


def _get(client: httpx.Client, url: str, params: dict | None = None, headers: dict | None = None) -> httpx.Response:
    domain = _connect_guard(client, url)
    try:
        response = client.get(url, params=params, headers=headers, timeout=60, follow_redirects=True)
    except httpx.HTTPError as exc:
        _note_connect_failure(client, domain, exc)
        raise SourceError(f"request to {httpx.URL(url).host} failed: {type(exc).__name__}") from None
    if response.status_code != 200:
        raise SourceError(f"{httpx.URL(url).host} answered HTTP {response.status_code}")
    return response


def _number(text: object, what: str) -> Decimal:
    try:
        value = Decimal(str(text).strip())
    except InvalidOperation:
        raise GeorgiaParseError(f"{what}: not a number") from None  # never the text itself: the log is public
    if not value.is_finite():
        raise GeorgiaParseError(f"{what}: not a number")
    return value


def _plain(value: Decimal) -> Decimal:
    """2.5078000 → 2.5078 and 10.00 → 10, never 1E+1."""
    return Decimal(format(value.normalize(), "f"))


def _series(rows: list[Observation], what: str) -> ParsedSeries:
    if not rows:
        raise GeorgiaParseError(f"{what}: empty series: no observations")
    rows.sort(key=lambda o: o.date)
    out: list[Observation] = []
    for o in rows:
        if out and out[-1].date == o.date:
            if out[-1].value != o.value:  # NBG's export repeats a row now and then (2021-12-17): identical is fine
                raise GeorgiaParseError(f"{what}: date {o.date} appears twice with different values")
            continue
        out.append(o)
    return ParsedSeries(observations=tuple(out), missing_dates=())


# ── NBG exchange rates ─────────────────────────────────────────────────────────────────────────────────────────────
def parse_fx_csv(text: str, code: str) -> ParsedSeries:
    """NBG's CSV export → GEL per one unit of `code`, by the date the official rate applies to."""
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    need = {"Code", "Quantity", "Rate", "ValidFromDate"}
    if not reader.fieldnames or not need <= set(reader.fieldnames):
        raise GeorgiaParseError(f"NBG {code}: the CSV header is not Code,Quantity,Rate,…,ValidFromDate")
    rows: list[Observation] = []
    for rec in reader:
        if rec["Code"] != code:
            raise GeorgiaParseError(f"NBG {code}: a row for {rec['Code']!r}")
        try:
            day = dt.datetime.strptime(rec["ValidFromDate"].strip(), "%m/%d/%Y").date()
        except ValueError:
            raise GeorgiaParseError(f"NBG {code}: invalid date {rec['ValidFromDate'][:20]!r}") from None
        quantity = _number(rec["Quantity"], f"NBG {code} quantity")
        rate = _number(rec["Rate"], f"NBG {code} rate")
        if quantity <= 0 or rate <= 0:
            raise GeorgiaParseError(f"NBG {code}: a rate or quantity that is not positive on {day}")
        rows.append(Observation(day, _plain((rate / quantity).quantize(Decimal("0.000001")))))
    return _series(rows, f"NBG {code}")


def fx_fetch(client: httpx.Client, code: str) -> Fetch:
    def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
        params = {"currencies": code, "start": start.isoformat(), "end": end.isoformat()}
        return parse_fx_csv(_get(client, FX_CSV, params).content.decode("utf-8-sig"), code)

    return fetch


# ── NBG monetary policy rate ───────────────────────────────────────────────────────────────────────────────────────
def parse_policy_rates(pages: list[object]) -> ParsedSeries:
    """The decisions list (all pages) → the rate set at each decision, on the decision's date (Tbilisi = UTC+4)."""
    rows: list[Observation] = []
    for page in pages:
        if not isinstance(page, dict) or not isinstance(page.get("data"), list):
            raise GeorgiaParseError("NBG policy rate: an answer page without a 'data' list")
        for rec in page["data"]:
            if not isinstance(rec, dict) or not isinstance(rec.get("date"), str):
                raise GeorgiaParseError("NBG policy rate: a decision without a date")
            try:
                stamp = dt.datetime.fromisoformat(rec["date"].replace("Z", "+00:00"))
            except ValueError:
                raise GeorgiaParseError(f"NBG policy rate: invalid date {rec['date'][:30]!r}") from None
            day = stamp.astimezone(dt.timezone(dt.timedelta(hours=4))).date()
            rate = _number(rec.get("rate"), f"NBG policy rate on {day}")
            if not Decimal(0) <= rate <= Decimal(100):
                raise GeorgiaParseError(f"NBG policy rate: {rate} on {day} is not a rate")
            rows.append(Observation(day, _plain(rate)))
    return _series(rows, "NBG policy rate")


def policy_fetch(client: httpx.Client) -> Fetch:
    def fetch(start: dt.date, end: dt.date) -> ParsedSeries:  # the list is short (~175 decisions): fetch all of it
        pages: list[object] = []
        skip = 0
        while True:
            try:
                page = _get(client, POLICY_RATES, {"take": PAGE, "skip": skip}).json()
            except ValueError:
                raise SourceError("NBG policy rate: the answer is not JSON") from None
            pages.append(page)
            total = page.get("meta", {}).get("total") if isinstance(page, dict) else None
            skip += PAGE
            if not isinstance(total, int) or skip >= total or skip > 20 * PAGE:
                break
        return parse_policy_rates(pages)

    return fetch


# ── Geostat CPI, year on year ──────────────────────────────────────────────────────────────────────────────────────
_NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
       "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
_ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9, "X": 10, "XI": 11,
          "XII": 12}
_CELL = re.compile(r"([A-Z]+)(\d+)$")


def _sheet_rows(data: bytes, sheet_name: str, what: str = "Geostat CPI") -> list[dict[str, str]]:
    """One XLSX sheet as rows of {column letter: text} (shared strings resolved), standard library only."""
    try:
        book = zipfile.ZipFile(io.BytesIO(data))
        shared: list[str] = []
        if "xl/sharedStrings.xml" in book.namelist():
            for si in ET.fromstring(book.read("xl/sharedStrings.xml")).findall("m:si", _NS):
                shared.append("".join(t.text or "" for t in si.iter(f"{{{_NS['m']}}}t")))
        workbook = ET.fromstring(book.read("xl/workbook.xml"))
        rels = {r.get("Id"): r.get("Target", "") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
        target = None
        sheets = workbook.find("m:sheets", _NS)
        for sheet in sheets if sheets is not None else []:
            if sheet.get("name") == sheet_name:
                target = rels.get(sheet.get(f"{{{_NS['r']}}}id"), "")
        if not target:
            raise GeorgiaParseError(f"{what}: no sheet named {sheet_name!r}")
        root = ET.fromstring(book.read("xl/" + target.lstrip("/").removeprefix("xl/")))
    except (zipfile.BadZipFile, KeyError, ET.ParseError):
        raise GeorgiaParseError(f"{what}: the file is not a readable XLSX workbook") from None
    rows: list[dict[str, str]] = []
    for row in root.iter(f"{{{_NS['m']}}}row"):
        cells: dict[str, str] = {}
        for c in row.findall("m:c", _NS):
            m = _CELL.match(c.get("r", ""))
            v = c.find("m:v", _NS)
            if not m or v is None or v.text is None:
                continue
            cells[m.group(1)] = shared[int(v.text)] if c.get("t") == "s" else v.text
        rows.append(cells)
    return rows


def parse_cpi_yoy_xlsx(data: bytes) -> ParsedSeries:
    """Sheet "Georgia": a year row (the year at each January column), a month row (I … XII) and the "Total" row."""
    rows = _sheet_rows(data, "Georgia")
    years_at = next((i for i, r in enumerate(rows) if r.get("A", "").strip() == "Level"), None)
    total = next((r for r in rows if r.get("C", "").strip() == "Total"), None)
    if years_at is None or years_at + 1 >= len(rows) or total is None:
        raise GeorgiaParseError("Geostat CPI: no year row ('Level'), month row or 'Total' row")
    year_row, month_row = rows[years_at], rows[years_at + 1]

    def order(col: str) -> int:
        n = 0
        for ch in col:
            n = n * 26 + ord(ch) - 64
        return n

    out: list[Observation] = []
    year: int | None = None
    for col in sorted(month_row, key=order):
        if col in year_row and re.fullmatch(r"\d{4}", year_row[col].strip()):
            year = int(year_row[col].strip())
        month = _ROMAN.get(month_row[col].strip())
        if month is None:
            continue
        if year is None:
            raise GeorgiaParseError("Geostat CPI: a month column before any year")
        text = total.get(col, "").strip()
        if text in ("", "...", "-") or not re.fullmatch(r"-?\d+(\.\d+)?(E-?\d+)?", text, re.I):
            continue  # not yet published
        index = _number(text, f"Geostat CPI {year}-{month:02d}")
        if not Decimal(50) < index < Decimal(300):
            raise GeorgiaParseError(f"Geostat CPI: {index} for {year}-{month:02d} is not an index (previous year = 100)")
        out.append(Observation(dt.date(year, month, 1), _plain((index - 100).quantize(Decimal("0.0001")))))
    return _series(out, "Geostat CPI")


def cpi_link(page_html: str) -> str:
    """The current year-on-year CPI workbook's absolute URL, read from Geostat's CPI category page."""
    found = _CPI_LINK.search(page_html)
    if found is None:
        raise GeorgiaParseError("Geostat CPI: the category page no longer links the year-on-year workbook")
    return f"https://www.geostat.ge/{found.group(0)}"


def cpi_fetch(client: httpx.Client) -> Fetch:
    def fetch(start: dt.date, end: dt.date) -> ParsedSeries:  # one workbook holds the whole history
        url = cpi_link(_get(client, GEOSTAT_CPI_PAGE).text)
        return parse_cpi_yoy_xlsx(_get(client, url).content)

    return fetch


def _col_order(col: str) -> int:
    n = 0
    for ch in col:
        n = n * 26 + ord(ch) - 64
    return n


def _media_link(page_html: str, pattern: re.Pattern[str], what: str) -> str:
    found = pattern.search(page_html)
    if found is None:
        raise GeorgiaParseError(f"{what}: the category page no longer links the workbook")
    return f"https://www.geostat.ge/{found.group(0)}"


def _published(text: str) -> bool:
    return bool(re.fullmatch(r"-?\d+(\.\d+)?(E-?\d+)?", text.strip(), re.I))


# ── Geostat unemployment rate, annual (SPEC-0012 REQ-1203) ─────────────────────────────────────────────────────────
def parse_unemployment_xlsx(data: bytes) -> ParsedSeries:
    """"Labour Force Indicators", sheet "1": a row of years (1998 …) and the row "Unemployment rate, percentage";
    stored on 1 January of each year, in percent as published."""
    what = "Geostat unemployment"
    rows = _sheet_rows(data, "1", what)
    years = next((r for r in rows if sum(bool(re.fullmatch(r"(19|20)\d\d", v.strip())) for v in r.values()) >= 5), None)
    rate = next((r for r in rows if r.get("A", "").strip().lower().startswith("unemployment rate")), None)
    if years is None or rate is None:
        raise GeorgiaParseError(f"{what}: no year row or 'Unemployment rate, percentage' row")
    out: list[Observation] = []
    for col, year in years.items():
        if not re.fullmatch(r"(19|20)\d\d", year.strip()) or not _published(rate.get(col, "")):
            continue
        value = _number(rate[col], f"{what} {year}")
        if not Decimal(0) <= value <= Decimal(60):
            raise GeorgiaParseError(f"{what}: {value} for {year} is not a rate")
        out.append(Observation(dt.date(int(year), 1, 1), _plain(value.quantize(Decimal("0.0001")))))
    return _series(out, what)


# ── Geostat real GDP growth, quarterly, year on year (SPEC-0012 REQ-1203) ──────────────────────────────────────────
_QUARTER = re.compile(r"^(I|II|III|IV) (\d\d)\*?$")


def parse_gdp_growth_xlsx(data: bytes) -> ParsedSeries:
    """"Real GDP Growth": a header row of quarters ("I 11" … "II 26*", annual columns between them) and the row
    "(=) GDP at market prices" = the index with the same period of the previous year = 100. Stored on the quarter's
    first day as index − 100 (%); the annual columns are left out."""
    what = "Geostat GDP growth"
    rows = _sheet_rows(data, "Real GDP Growth", what)
    header = next((r for r in rows if sum(bool(_QUARTER.match(v.strip())) for v in r.values()) >= 4), None)
    gdp = next((r for r in rows if "gdp at market prices" in r.get("B", "").lower()), None)
    if header is None or gdp is None:
        raise GeorgiaParseError(f"{what}: no quarter header row or '(=) GDP at market prices' row")
    out: list[Observation] = []
    for col in sorted(header, key=_col_order):
        m = _QUARTER.match(header[col].strip())
        if m is None or not _published(gdp.get(col, "")):
            continue
        quarter = ("I", "II", "III", "IV").index(m.group(1))
        index = _number(gdp[col], f"{what} {header[col]}")
        if not Decimal(50) < index < Decimal(150):
            raise GeorgiaParseError(f"{what}: {index} for {header[col]} is not an index (previous year = 100)")
        out.append(Observation(dt.date(2000 + int(m.group(2)), quarter * 3 + 1, 1),
                               _plain((index - 100).quantize(Decimal("0.0001")))))
    return _series(out, what)


def _workbook_fetch(client: httpx.Client, page: str, link: re.Pattern[str], what: str,
                    parse: Callable[[bytes], ParsedSeries]) -> Fetch:
    def fetch(start: dt.date, end: dt.date) -> ParsedSeries:  # one workbook holds the whole history
        url = _media_link(_get(client, page).text, link, what)
        return parse(_get(client, url).content)

    return fetch


# ── Pension Fund of Georgia (SPEC-0012 REQ-1201, REQ-1202) ────────────────────────────────────────────────────────
# The owner, 2026-12-25 (D-133): fetched again, but a failure "must cost at most a few seconds" — PensionFund below.
PFG_SECONDS = 6.0  # for all seven series of a run together; a healthy fund took 2.7 s (2026-12-25)
PFG_ITEMS = 4  # the monthly items a later run reads, newest first: the older months are stored
PFG_API = "https://api7.pensions.ge/api"
PFG_NAVS = f"{PFG_API}/v2/contributions/navs"
PFG_PORTFOLIOS = f"{PFG_API}/v2/contributions/nav-asset-value-portfolios"
PFG_NEWS_LIST = "https://site-api.pensions.ge/api/v1/news/get-all"
PFG_NEWS_ITEM = "https://site-api.pensions.ge/api/v1/news/get"
PFG_HEADERS = {"User-Agent": "market-intel/1.0 (personal dashboard)"}
PFG_NAV_SERIES = "PFGNAV"
# registry id → the fund's portfolio id (its am-list: 1 Conservative PA-L1, 2 Balanced PA-M1, 3 Dynamic PA-H1)
PFG_UNIT_SERIES = {"PFGUNITCONS": 1, "PFGUNITBAL": 2, "PFGUNITDYN": 3}
PFG_STATS_SERIES = {"PFGPARTICIPANTS": "participants", "PFGBENEFICIARIES": "beneficiaries", "PFGPAIDOUT": "paid_out"}
TBILISI = dt.timezone(dt.timedelta(hours=4))


def _tbilisi_day(text: object, what: str) -> dt.date:
    if not isinstance(text, str):
        raise GeorgiaParseError(f"{what}: an entry without a date")
    try:
        return dt.datetime.fromisoformat(text.replace("Z", "+00:00")).astimezone(TBILISI).date()
    except ValueError:
        raise GeorgiaParseError(f"{what}: an entry with an invalid date") from None


def parse_pfg_navs(payload: object) -> ParsedSeries:
    """`/v2/contributions/navs` → the fund's total net assets in GEL, by the Tbilisi date it is published for. The
    launch day's 0 (2019-01-07, before any contribution) is left out; a negative value refuses the answer."""
    what = "Pension Fund net assets"
    if not isinstance(payload, list):
        raise GeorgiaParseError(f"{what}: the answer is not a list")
    rows: list[Observation] = []
    for rec in payload:
        if not isinstance(rec, dict):
            raise GeorgiaParseError(f"{what}: an entry that is not an object")
        day = _tbilisi_day(rec.get("date"), what)
        value = _number(rec.get("nav"), f"{what} on {day}")
        if value < 0:
            raise GeorgiaParseError(f"{what}: a negative value on {day}")
        if value > 0:
            rows.append(Observation(day, _plain(value.quantize(Decimal("0.01")))))
    return _series(rows, what)


def parse_pfg_unit_prices(payload: object, portfolio_id: int) -> ParsedSeries:
    """`/v2/contributions/nav-asset-value-portfolios` → one portfolio's unit price (GEL per unit, 10 at launch)."""
    what = f"Pension Fund portfolio {portfolio_id} unit price"
    if not isinstance(payload, list):
        raise GeorgiaParseError(f"{what}: the answer is not a list")
    block = next((p for p in payload if isinstance(p, dict) and p.get("portfolioId") == portfolio_id), None)
    if block is None or not isinstance(block.get("netAssetValue"), list):
        raise GeorgiaParseError(f"{what}: the answer has no such portfolio")
    rows: list[Observation] = []
    for rec in block["netAssetValue"]:
        if not isinstance(rec, dict):
            raise GeorgiaParseError(f"{what}: an entry that is not an object")
        day = _tbilisi_day(rec.get("navDate"), what)
        price = _number(rec.get("closingUnitPrice"), f"{what} on {day}")
        if not Decimal(0) < price < Decimal(10000):
            raise GeorgiaParseError(f"{what}: a value on {day} that is not a plausible price")
        rows.append(Observation(day, _plain(price)))
    return _series(rows, what)


# The monthly "Statistical data of the Pension Fund" news items (Georgian; checked 2026-12-12 back to November 2023):
# "… მონაწილეთა რაოდენობა 1 მილიონ 797 ათასი …" (participants, published rounded to thousands), "… ისარგებლა
# 39 208-მა პირმა …" (beneficiaries of a funded pension), "… გაიცა 209 079 350.37 ლარი" or "… გაიცა 137,2 მილიონი
# ლარი" (paid out in pensions, cumulative). Plain patterns, no model; an item without the participants sentence is not
# a statistics item (the fund also posts portfolio results and Power BI notes under similar titles).
_KA_MONTHS = {"იანვრის": 1, "თებერვლის": 2, "მარტის": 3, "აპრილის": 4, "მაისის": 5, "ივნისის": 6, "ივლისის": 7,
              "აგვისტოს": 8, "სექტემბრის": 9, "ოქტომბრის": 10, "ნოემბრის": 11, "დეკემბრის": 12}
_AS_OF = re.compile(r"(\d{4}) წლის (\d{1,2}) (" + "|".join(_KA_MONTHS) + ")")
_PARTICIPANTS = re.compile(r"მონაწილეთა (?:რაოდენობა|ოდენობა)\s+(?:შეადგენს\s+)?(\d{1,2}) მილიონ (\d{1,3})\s*ათას")
_BENEFICIARIES = re.compile(r"ისარგებლა\s+(?:სხვადასხვა კატეგორიის\s+)?(\d{1,3}(?:[ ,.] ?\d{3})+|\d+)\s*(?:-\s*მა\s+)?პირ")
_PAID_OUT = re.compile(r"(?:გაიცა|გაცემული თანხა(?: კი)?)\s+(\d[\d ,.]*?)\s*(მილიონი|მლნ)?\s*ლარ")
_TAG = re.compile(r"<[^>]+>")


@dataclass(frozen=True)
class FundStats:
    month: dt.date  # the first day of the month the figures are "as of"
    participants: Decimal
    beneficiaries: Decimal | None
    paid_out: Decimal | None


def _plain_text(html_text: str) -> str:
    return " ".join(html.unescape(_TAG.sub(" ", html_text)).replace("\xa0", " ").split())


def parse_pfg_stats_item(payload: object, published: dt.date) -> FundStats | None:
    """One news item → its figures, or None when it is not a monthly statistics item. The month is the item's own
    "as of" date when it names one, else the month before it was published (every item since 2023 is so)."""
    what = f"Pension Fund statistics of {published}"
    if not isinstance(payload, dict) or not isinstance(payload.get("result"), dict):
        raise GeorgiaParseError(f"{what}: the answer has no 'result' object")
    text = _plain_text(str(payload["result"].get("text") or ""))
    found = _PARTICIPANTS.search(text)
    if found is None:
        return None
    participants = Decimal(int(found.group(1)) * 1_000_000 + int(found.group(2)) * 1_000)
    if as_of := _AS_OF.search(text):
        month = dt.date(int(as_of.group(1)), _KA_MONTHS[as_of.group(3)], 1)
    else:
        month = (published.replace(day=1) - dt.timedelta(days=1)).replace(day=1)
    beneficiaries = None
    if m := _BENEFICIARIES.search(text):
        beneficiaries = Decimal(re.sub(r"[ ,.]", "", m.group(1)))  # a whole number of people: every mark groups
    paid_out = None
    if m := _PAID_OUT.search(text):
        number = m.group(1).strip().rstrip(".,")
        if m.group(2):  # "137,2 მილიონი", "42,3 მლნ", "31.9 მლნ": a comma is the decimal mark
            paid_out = _number(number.replace(" ", "").replace(",", "."), what) * 1_000_000
        else:  # "209 079 350.37", "201,645,743.53": spaces and commas group thousands
            paid_out = _number(re.sub(r"[ ,]", "", number), what)
    if not Decimal(100_000) <= participants <= Decimal(10_000_000):
        raise GeorgiaParseError(f"{what}: the number of participants is not plausible")
    if beneficiaries is not None and not Decimal(0) < beneficiaries < participants:
        raise GeorgiaParseError(f"{what}: the number of beneficiaries is not plausible")
    if paid_out is not None and not Decimal(0) < paid_out < Decimal(100_000_000_000):
        raise GeorgiaParseError(f"{what}: the sum paid out is not plausible")
    return FundStats(month, participants, beneficiaries, _plain(paid_out.quantize(Decimal("0.01"))) if paid_out else None)


def stats_candidates(payload: object, since: dt.date) -> list[tuple[dt.date, str]]:
    """The news list → (publication date, slug) of every item that may be a statistics item, newest first."""
    what = "Pension Fund news list"
    if not isinstance(payload, dict) or not isinstance(payload.get("result"), list):
        raise GeorgiaParseError(f"{what}: the answer has no 'result' list")
    out: list[tuple[dt.date, str]] = []
    for rec in payload["result"]:
        if not isinstance(rec, dict) or not isinstance(rec.get("slug"), str) or not isinstance(rec.get("date"), str):
            raise GeorgiaParseError(f"{what}: an entry without a slug or a date")
        try:
            day = dt.date.fromisoformat(rec["date"][:10])
        except ValueError:
            raise GeorgiaParseError(f"{what}: an entry with an invalid date") from None
        about = f"{rec['slug']} {rec.get('title') or ''}"
        if day >= since and re.search(r"statist|სტატისტიკ", about, re.I):
            out.append((day, rec["slug"]))
    return sorted(out, reverse=True)


def stats_series(items: list[tuple[dt.date, FundStats | None]], key: str) -> ParsedSeries:
    """The parsed items → one figure's monthly series. The newest candidate must be a statistics item: if the fund
    changes its wording, the run fails instead of quietly stopping."""
    what = f"Pension Fund {key.replace('_', ' ')}"
    ordered = sorted(items, key=lambda it: it[0], reverse=True)
    if not ordered or ordered[0][1] is None:
        raise GeorgiaParseError(f"{what}: the newest statistics item no longer reads as one (wording changed?)")
    by_month: dict[dt.date, Decimal] = {}
    for _, stats in ordered:  # newest publication first: a later item's figure for a month wins
        value = getattr(stats, key) if stats is not None else None
        if value is not None and stats is not None:
            by_month.setdefault(stats.month, value)
    return _series([Observation(d, v) for d, v in by_month.items()], what)


_STATS_CACHE: dict[tuple[int, dt.date], list[tuple[dt.date, FundStats | None]]] = {}


def _stats_items(client: httpx.Client, since: dt.date, most: int | None = None) -> list[tuple[dt.date, FundStats | None]]:
    """The statistics items published since `since` (the newest `most` of them), fetched once per run for the three
    series that read them."""
    key = (id(client), since)
    if key not in _STATS_CACHE:
        listing = _json(_get(client, PFG_NEWS_LIST, {"currentPage": 1, "pageSize": 400}, PFG_HEADERS), "news list")
        items: list[tuple[dt.date, FundStats | None]] = []
        for i, (day, slug) in enumerate(stats_candidates(listing, since)[:most]):
            if i:
                time.sleep(0.3)  # one request at a time, gently
            item = _json(_get(client, PFG_NEWS_ITEM, {"slug": slug}, PFG_HEADERS), "news item")
            items.append((day, parse_pfg_stats_item(item, day)))
        _STATS_CACHE[key] = items
    return _STATS_CACHE[key]


def _json(response: httpx.Response, what: str) -> object:
    try:
        return response.json()
    except ValueError:
        raise SourceError(f"Pension Fund {what}: the answer is not JSON") from None


def pfg_fetch(client: httpx.Client, series_id: str) -> Fetch:
    def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
        if series_id == PFG_NAV_SERIES:
            return parse_pfg_navs(_json(_get(client, PFG_NAVS, headers=PFG_HEADERS), "net assets"))
        if series_id in PFG_UNIT_SERIES:
            portfolio = PFG_UNIT_SERIES[series_id]
            body = {"portfolioIds": [portfolio]}
            return parse_pfg_unit_prices(_json(_post(client, PFG_PORTFOLIOS, body), "portfolios"), portfolio)
        later_run = (end - start).days <= LATER_RUN_DAYS_SLOW
        return stats_series(_stats_items(client, start, PFG_ITEMS if later_run else None), PFG_STATS_SERIES[series_id])

    return fetch


class PensionFund:
    """The Pension Fund in one run of the job: whatever its servers do — refuse, hang, answer a byte at a time — its
    seven series together hold the run at most PFG_SECONDS. When the time is used up the rest fail at once."""

    def __init__(self, client: httpx.Client) -> None:
        self.client, self.left = client, PFG_SECONDS

    def fetch_for(self, series_id: str) -> Fetch:
        def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
            left = self.left
            if left <= 0:
                raise SourceError(f"Pension Fund: skipped, its {PFG_SECONDS:g} s of this run are used up")
            began = time.monotonic()
            try:
                return within(left, lambda: pfg_fetch(self.client, series_id)(start, end))
            except (SourceError, FredParseError):
                raise
            except DeadlinePassed:
                raise SourceError(f"Pension Fund: no answer within its {PFG_SECONDS:g} s of this run") from None
            except Exception as exc:  # noqa: BLE001 — a shape nobody foresaw refuses this answer, not the whole run
                raise SourceError(f"Pension Fund: the answer could not be read ({type(exc).__name__})") from None
            finally:
                self.left -= time.monotonic() - began

        return fetch


def _post(client: httpx.Client, url: str, body: dict) -> httpx.Response:
    domain = _connect_guard(client, url)
    try:
        response = client.post(url, json=body, headers=PFG_HEADERS, timeout=60)
    except httpx.HTTPError as exc:
        _note_connect_failure(client, domain, exc)
        raise SourceError(f"request to {httpx.URL(url).host} failed: {type(exc).__name__}") from None
    if response.status_code != 200:
        raise SourceError(f"{httpx.URL(url).host} answered HTTP {response.status_code}")
    return response


def fetch_for(client: httpx.Client, series_id: str) -> Fetch:
    if m := FX_ID.match(series_id):
        return fx_fetch(client, m.group(1))
    if series_id == POLICY_SERIES:
        return policy_fetch(client)
    if series_id == CPI_SERIES:
        return cpi_fetch(client)
    if series_id == UNEMPLOYMENT_SERIES:
        return _workbook_fetch(client, GEOSTAT_LABOUR_PAGE, _LABOUR_LINK, "Geostat unemployment", parse_unemployment_xlsx)
    if series_id == GDP_SERIES:
        return _workbook_fetch(client, GEOSTAT_GDP_PAGE, _GDP_LINK, "Geostat GDP growth", parse_gdp_growth_xlsx)
    raise KeyError(series_id)
