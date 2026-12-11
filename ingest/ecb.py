"""The ECB's euro reference rates — the fallback for a currency the National Bank of Georgia does not publish
(SPEC-0010 REQ-1013; docs/domain/georgia-sources.md, checked 2026-12-11).

`https://data-api.ecb.europa.eu/service/data/EXR/D.<X>.EUR.SP00.A?startPeriod=…&endPeriod=…&format=csvdata` — CSV with
`CURRENCY`, `TIME_PERIOD` (the day the rate is published for) and `OBS_VALUE` (units of X per one euro). Registry ids
`ECBEUR<X>`; `ECBEURUSD` is the leg to US dollars. Anything unexpected refuses the whole answer, as for NBG.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import re
from collections.abc import Callable
from decimal import Decimal

import httpx

from ingest.fred import Observation, ParsedSeries
from ingest.georgia import GeorgiaParseError, _get, _number, _plain, _series

ECB_API = "https://data-api.ecb.europa.eu/service/data/EXR"
SERIES_ID = re.compile(r"^ECBEUR([A-Z]{3})$")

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
