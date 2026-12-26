"""The ECB's euro reference rates — the fallback for a currency the National Bank of Georgia does not publish
(SPEC-0010 REQ-1013; docs/domain/georgia-sources.md, checked 2026-12-11).

`https://data-api.ecb.europa.eu/service/data/EXR/D.<X>.EUR.SP00.A?startPeriod=…&endPeriod=…&format=csvdata` — CSV with
`CURRENCY`, `TIME_PERIOD` (the day the rate is published for) and `OBS_VALUE` (units of X per one euro). Registry ids
`ECBEUR<X>`; `ECBEURUSD` is the leg to US dollars. Anything unexpected refuses the whole answer, as for NBG.

And the ECB Data Portal's statistics (SPEC-0024 REQ-2402; PLAN-0015 T4; docs/domain/fred.md, "The two figures from outside
FRED", checked 2026-12-25), on a registry source of their own, `ecbdata`: `ECBUNEMPEA`, euro-area unemployment, monthly, in
percent — the same CSV with `KEY`, `TIME_PERIOD` (YYYY-MM, stored as the first of the month) and `OBS_VALUE`.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import re
import time
from collections.abc import Callable
from decimal import Decimal

import httpx

from ingest.bounded import DeadlinePassed, within
from ingest.fred import FredParseError, Observation, ParsedSeries
from ingest.georgia import GeorgiaParseError, _get, _number, _plain, _series
from ingest.job import SourceError, reader_error

ECB_API = "https://data-api.ecb.europa.eu/service/data/EXR"
SERIES_ID = re.compile(r"^ECBEUR([A-Z]{3})$")
# registry id on source `ecbdata` → the Data Portal's dataflow and series key; each one is a rate in percent, by month
DATA_API = "https://data-api.ecb.europa.eu/service/data"
DATA_SERIES = {"ECBUNEMPEA": ("LFSI", "M.U2.S.UNEHRT.TOTAL0.15_74.T")}
DATA_SECONDS = 20.0  # for all the Data Portal's series of a run together: a soft source holds the run a short time only
_MONTH = re.compile(r"((?:19|20)\d\d)-(0[1-9]|1[0-2])")

Fetch = Callable[[dt.date, dt.date], ParsedSeries]


def parse_csv(text: str, code: str) -> ParsedSeries:
    """The ECB's CSV → units of `code` per euro, by the date the reference rate is for."""
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    need = {"CURRENCY", "CURRENCY_DENOM", "TIME_PERIOD", "OBS_VALUE"}
    if not reader.fieldnames or not need <= set(reader.fieldnames):
        raise GeorgiaParseError(f"ECB {code}: the CSV header lacks CURRENCY, TIME_PERIOD or OBS_VALUE")
    rows: list[Observation] = []
    for rec in reader:
        if rec["CURRENCY"] != code or rec["CURRENCY_DENOM"] != "EUR":
            raise GeorgiaParseError(f"ECB {code}: a row for {rec['CURRENCY']!r}/{rec['CURRENCY_DENOM']!r}")
        if not rec["OBS_VALUE"].strip():
            continue  # a day without a rate
        try:
            day = dt.date.fromisoformat(rec["TIME_PERIOD"].strip())
        except ValueError:
            raise GeorgiaParseError(f"ECB {code}: invalid date {rec['TIME_PERIOD'][:20]!r}") from None
        value = _number(rec["OBS_VALUE"], f"ECB {code} rate")
        if value <= 0:
            raise GeorgiaParseError(f"ECB {code}: a rate that is not positive on {day}")
        rows.append(Observation(day, _plain(value.quantize(Decimal("0.000001")))))
    return _series(rows, f"ECB {code}")


def fetch_for(client: httpx.Client, series_id: str) -> Fetch:
    m = SERIES_ID.match(series_id)
    if not m:
        raise KeyError(series_id)
    code = m.group(1)

    def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
        params = {"startPeriod": start.isoformat(), "endPeriod": end.isoformat(), "format": "csvdata"}
        return parse_csv(_get(client, f"{ECB_API}/D.{code}.EUR.SP00.A", params).content.decode("utf-8-sig"), code)

    return fetch


def parse_data_csv(text: str, series_id: str) -> ParsedSeries:
    """The Data Portal's CSV for one monthly series → percent, dated the first of the month."""
    what = f"ECB {series_id}"
    key = ".".join(DATA_SERIES[series_id])
    try:
        reader = csv.DictReader(io.StringIO(text))
        header, records = reader.fieldnames or (), list(reader)
    except csv.Error:
        raise GeorgiaParseError(f"{what}: the answer is not CSV") from None
    if not {"KEY", "TIME_PERIOD", "OBS_VALUE", "UNIT", "UNIT_MULT"} <= set(header):
        raise GeorgiaParseError(f"{what}: the CSV header lacks KEY, TIME_PERIOD, OBS_VALUE, UNIT or UNIT_MULT")
    rows: list[Observation] = []
    for rec in records:
        if rec["KEY"] != key:
            raise GeorgiaParseError(f"{what}: a row of another series")
        if (rec["UNIT"], rec["UNIT_MULT"]) != ("PC", "0"):  # percent, as it stands: the registry row's unit
            raise GeorgiaParseError(f"{what}: a row in another unit")
        month = _MONTH.fullmatch(rec["TIME_PERIOD"] or "")
        if month is None:
            raise GeorgiaParseError(f"{what}: a period that is not a month")
        if not (rec["OBS_VALUE"] or "").strip():
            continue  # a month without a value
        value = _number(rec["OBS_VALUE"], what)
        if not 0 <= value <= 100:
            raise GeorgiaParseError(f"{what}: a value that is not a rate")
        rows.append(Observation(dt.date(int(month.group(1)), int(month.group(2)), 1), _plain(value)))
    return _series(rows, what)


def fetch_data(client: httpx.Client, series_id: str) -> Fetch:
    """A series of the Data Portal. An id without a reader fails when it is fetched — inside its own run, recorded —
    and not here, where the error would stop the whole job."""

    def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
        if series_id not in DATA_SERIES:
            raise SourceError("this ECB Data Portal series has no reader")
        flow, key = DATA_SERIES[series_id]
        params = {"startPeriod": f"{start:%Y-%m}", "endPeriod": f"{end:%Y-%m}", "format": "csvdata"}
        body = _get(client, f"{DATA_API}/{flow}/{key}", params).content
        try:
            text = body.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise GeorgiaParseError(f"ECB {series_id}: the answer is not UTF-8 text") from None
        return parse_data_csv(text, series_id)

    return fetch


class DataPortal:
    """The Data Portal in one run of the job. It is a soft source (the owner's word of 2026-12-26, PLAN-0015 deviations):
    its failure is a note, so — like the Pension Fund — whatever its server does, its series together hold the run at
    most DATA_SECONDS. What its server does or sends is a note; an exception nobody foresaw is a fault of this reader and
    ends the run red once everything else is stored, as for every other source."""

    def __init__(self, client: httpx.Client) -> None:
        self.client, self.left = client, DATA_SECONDS

    def fetch_for(self, series_id: str) -> Fetch:
        def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
            left = self.left
            if left <= 0:
                raise SourceError(f"ECB Data Portal: skipped, its {DATA_SECONDS:g} s of this run are used up")
            began = time.monotonic()
            try:
                return within(left, lambda: fetch_data(self.client, series_id)(start, end))
            except (SourceError, FredParseError):
                raise
            except DeadlinePassed:
                raise SourceError(f"ECB Data Portal: no answer within its {DATA_SECONDS:g} s of this run") from None
            except Exception as exc:  # noqa: BLE001 — a fault of this code, not of the server: the others are stored, then the job is red
                raise reader_error(exc) from None
            finally:
                self.left -= time.monotonic() - began

        return fetch
