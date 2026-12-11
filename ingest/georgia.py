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
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import re
import xml.etree.ElementTree as ET
import zipfile
from collections.abc import Callable
from decimal import Decimal, InvalidOperation

import httpx

from ingest.fred import FredParseError, Observation, ParsedSeries
from ingest.job import SourceError

NBG_API = "https://nbg.gov.ge/gw/api/ct"
FX_CSV = f"{NBG_API}/monetarypolicy/currencies/export/csv"
POLICY_RATES = f"{NBG_API}/MonetaryPolicy/Rates"
# Geostat re-uploads the workbook every month under a new media id (83814 → 84610 between Nov and Dec 2026, so the
# fixed link answered 404 from 2026-12-04): the job reads the current link off the category page each run.
GEOSTAT_CPI_PAGE = "https://www.geostat.ge/en/modules/categories/26/consumer-price-index-inflation"
_CPI_LINK = re.compile(r"media/\d+/consumer-price-index-to-the-same-month-of-previous-year\.xlsx", re.I)
PAGE = 99  # the rates endpoint refuses take >= 100

# registry id → what to fetch. Any NBGGEL<code> is GEL per unit of that currency (SPEC-0010 REQ-1013: one series per
# currency held); USD and EUR are on the Georgia page.
FX_SERIES = {"NBGGELUSD": "USD", "NBGGELEUR": "EUR"}
FX_ID = re.compile(r"^NBGGEL([A-Z]{3})$")
POLICY_SERIES = "NBGPOLICYRATE"
CPI_SERIES = "GEOSTATCPIYOY"
SERIES_IDS = (*FX_SERIES, POLICY_SERIES, CPI_SERIES)

Fetch = Callable[[dt.date, dt.date], ParsedSeries]


class GeorgiaParseError(FredParseError):
    """The answer is not what the source publishes; nothing from it may be stored."""


def _get(client: httpx.Client, url: str, params: dict | None = None) -> httpx.Response:
    try:
        response = client.get(url, params=params, timeout=60, follow_redirects=True)
    except httpx.HTTPError as exc:
        raise SourceError(f"request to {httpx.URL(url).host} failed: {type(exc).__name__}") from None
    if response.status_code != 200:
        raise SourceError(f"{httpx.URL(url).host} answered HTTP {response.status_code}")
    return response


def _number(text: object, what: str) -> Decimal:
    try:
        value = Decimal(str(text).strip())
    except InvalidOperation:
        raise GeorgiaParseError(f"{what}: not a number: {str(text)[:20]!r}") from None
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


def _sheet_rows(data: bytes, sheet_name: str) -> list[dict[str, str]]:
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
            raise GeorgiaParseError(f"Geostat CPI: no sheet named {sheet_name!r}")
        root = ET.fromstring(book.read("xl/" + target.lstrip("/").removeprefix("xl/")))
    except (zipfile.BadZipFile, KeyError, ET.ParseError):
        raise GeorgiaParseError("Geostat CPI: the file is not a readable XLSX workbook") from None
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


def fetch_for(client: httpx.Client, series_id: str) -> Fetch:
    if m := FX_ID.match(series_id):
        return fx_fetch(client, m.group(1))
    if series_id == POLICY_SERIES:
        return policy_fetch(client)
    if series_id == CPI_SERIES:
        return cpi_fetch(client)
    raise KeyError(series_id)
