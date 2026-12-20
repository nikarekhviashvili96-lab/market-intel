"""The daily job: fetch one FRED series and append what is new or revised — SPEC-0001 REQ-001, REQ-003;
SPEC-0002 REQ-103; ADR-0101.

- First run (no stored row for the series): 10 years of history — for a monthly or quarterly series 13 months more,
  so a year-on-year figure covers the whole 10-year chart (owner, 2026-11-29); later runs: the last 30 days for a
  daily series, the last 400 days for a monthly or quarterly one, so revisions to earlier months and quarters are
  stored. A series whose oldest stored date is later than its history start (stored before the 13 months were
  added) is fetched from the history start once more; afterwards it is a later run again.
- A row is inserted only when its date is new or its value differs from the latest stored value for that date;
  `"."` never becomes a row (ingest/fred.py). Every row carries `as_of` = the retrieval time and the run's id.
- One run record per run, written at the end: `success` with the rows added, or `failed` with the error. A failed
  run stores nothing from the answer, keeps earlier data, and makes the command exit 1 so GitHub marks the workflow
  run failed and emails the owner.
- The FRED key is never printed and never stored: error texts are built here, not taken from the HTTP library
  (whose messages hold the request URL with the key).
"""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

import httpx
import psycopg

from ingest.fred import FredParseError, Observation, ParsedSeries, parse_observations

FRED_URL = "https://api.stlouisfed.org/fred/series/observations"
FIRST_RUN_YEARS = 10
LATER_RUN_DAYS = 30
LATER_RUN_DAYS_SLOW = 400  # monthly and quarterly series: revisions reach back months (SPEC-0002 REQ-103)
YOY_EXTRA_MONTHS = 13  # monthly and quarterly series: the year before the chart's first YoY point, plus a month
# A source whose terms restrict accumulating its data looks back this many months at most (owner, 2026-11-29: FMP;
# Yahoo Finance the same, SPEC-0004)
HISTORY_MONTHS_BY_SOURCE = {"fmp": 13, "yahoo": 13}
HISTORY_SLACK_DAYS = 100  # a quarterly series' first observation can fall up to a quarter after the history start

Fetch = Callable[[dt.date, dt.date], Any]
Clock = Callable[[], dt.datetime]


class SourceError(RuntimeError):
    """FRED could not be reached or answered with something that is not a FRED answer."""


@dataclass(frozen=True)
class BasisRow:
    """One date of markets.price_basis (ADR-0105 decision 3): the close as quoted on the day, the split ratio on an
    ex-date (1 elsewhere) and the dividend on an ex-date (0 elsewhere), in the units of the adjusted close."""

    observation_date: dt.date
    raw_close: Decimal
    split_ratio: Decimal
    dividend: Decimal


# ADR-0105 decision 4: an already stored adjusted close of a Yahoo price series gets a new row only when the new
# figure differs by more than 0.001 % of the stored one or by more than 0.0001 (one rounding step), whichever is larger
TOLERANCE_RELATIVE = Decimal("0.00001")
TOLERANCE_FLOOR = Decimal("0.0001")


def beyond_tolerance(stored: Decimal, new: Decimal) -> bool:
    """Whether a Yahoo adjusted close differs from the stored one by more than ADR-0105's tolerance."""
    return abs(new - stored) > max(abs(stored) * TOLERANCE_RELATIVE, TOLERANCE_FLOOR)


@dataclass(frozen=True)
class Sourced:
    """Observations with the source that actually supplied them, when that can differ from the series' registry
    source (ingest/prices.py: Yahoo first, FMP as fallback); each stored row names it. `basis` is the price basis of
    the same answer (Yahoo only); None when the source gave none."""

    series: ParsedSeries
    source_id: str
    basis: tuple[BasisRow, ...] | None = None


@dataclass(frozen=True)
class RunResult:
    run_id: uuid.UUID
    result: str
    rows_added: int
    error: str | None
    window: tuple[dt.date, dt.date]


def years_back(day: dt.date, years: int) -> dt.date:
    try:
        return day.replace(year=day.year - years)
    except ValueError:  # 29 February
        return day.replace(year=day.year - years, day=28)


def is_daily(frequency: str) -> bool:
    return frequency.strip().lower().startswith("daily")


def months_back(day: dt.date, months: int) -> dt.date:
    """The same day `months` calendar months earlier; a day past that month's end falls back to its last day."""
    index = day.year * 12 + day.month - 1 - months
    year, month = divmod(index, 12)
    month += 1
    for d in (day.day, 30, 29, 28):
        try:
            return dt.date(year, month, d)
        except ValueError:
            continue
    raise ValueError(day)  # unreachable: every month has a 28th


def history_start(today: dt.date, frequency: str, source_id: str = "", full_history: bool = False) -> dt.date:
    """Where a series' stored history begins: 10 years back, 13 months more for a monthly or quarterly series; a
    source in HISTORY_MONTHS_BY_SOURCE only that many months back — unless the ticker is in the owner's Watchlist or
    a portfolio (`full_history`), which keeps 10 years whatever its source (SPEC-0005 REQ-503, owner 2026-11-29)."""
    if source_id in HISTORY_MONTHS_BY_SOURCE and not full_history:
        return months_back(today, HISTORY_MONTHS_BY_SOURCE[source_id])
    start = years_back(today, FIRST_RUN_YEARS)
    return start if is_daily(frequency) else months_back(start, YOY_EXTRA_MONTHS)


def run_start(
    today: dt.date, frequency: str, oldest_stored: dt.date | None, source_id: str = "", full_history: bool = False
) -> dt.date:
    """The first date this run asks for: the history start when nothing (or too little) is stored, else the recent
    window that catches new values and revisions."""
    begin = history_start(today, frequency, source_id, full_history)
    if oldest_stored is None or oldest_stored > begin + dt.timedelta(days=HISTORY_SLACK_DAYS):
        # D-049: a capped source keeps only ~13 months of an untracked ticker, so older stored data can only come from
        # a full fetch — a young listing's first day, not a gap
        if full_history and source_id in HISTORY_MONTHS_BY_SOURCE and oldest_stored is not None and (
            oldest_stored < months_back(today, HISTORY_MONTHS_BY_SOURCE[source_id]) - dt.timedelta(days=HISTORY_SLACK_DAYS)
        ):
            return today - dt.timedelta(days=later_run_days(frequency))
        return begin
    return today - dt.timedelta(days=later_run_days(frequency))


def later_run_days(frequency: str) -> int:
    """How far back a later run looks, by the registry's `frequency` ("Daily", "Monthly", "Quarterly")."""
    return LATER_RUN_DAYS if is_daily(frequency) else LATER_RUN_DAYS_SLOW


def fred_fetch(client: httpx.Client, api_key: str, series_id: str) -> Fetch:
    def fetch(start: dt.date, end: dt.date) -> Any:
        params = {
            "series_id": series_id,
            "api_key": api_key,
            "file_type": "json",
            "observation_start": start.isoformat(),
            "observation_end": end.isoformat(),
        }
        try:
            response = client.get(FRED_URL, params=params, timeout=30)
        except httpx.HTTPError as exc:
            raise SourceError(f"FRED request failed: {type(exc).__name__}") from None
        try:
            payload = response.json()
        except ValueError:
            raise SourceError(f"FRED answered HTTP {response.status_code} with a body that is not JSON") from None
        if response.status_code != 200 and not (isinstance(payload, dict) and "error_code" in payload):
            raise SourceError(f"FRED answered HTTP {response.status_code}")
        if isinstance(payload, dict) and isinstance(payload.get("error_message"), str):
            payload["error_message"] = payload["error_message"].replace(api_key, "[key]")
        return payload  # an error body (error_code) is refused by parse_observations

    return fetch


def run(
    conn: psycopg.Connection, fetch: Fetch, now: Clock, series_id: str = "DGS10", full_history: bool = False
) -> RunResult:
    """One run of the job on `conn` (autocommit in production; each write block is its own transaction)."""
    run_id = uuid.uuid4()
    started = now()
    today = started.date()
    source_id, frequency = conn.execute(
        "select source_id, frequency from core.series where id = %s", (series_id,)
    ).fetchone()
    oldest = conn.execute(
        "select min(observation_date) from markets.observations where series_id = %s", (series_id,)
    ).fetchone()[0]
    start = run_start(today, frequency, oldest, source_id, full_history)
    window = (start, today)

    try:
        answer = fetch(start, today)  # a FRED answer, or observations a non-FRED fetcher parsed (ingest/georgia.py)
        row_source = source_id
        if isinstance(answer, Sourced):
            row_source, answer = answer.source_id, answer.series
        parsed = answer if isinstance(answer, ParsedSeries) else parse_observations(answer)
        as_of = now()
        latest = dict(
            conn.execute(
                "select observation_date, value from markets.observations_latest"
                " where series_id = %s and observation_date >= %s",
                (series_id, start),
            ).fetchall()
        )
        rows = [o for o in parsed.observations if start <= o.date <= today and _changed(o, latest)]
        with conn.transaction():
            with conn.cursor() as cur:
                cur.executemany(
                    "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
                    " values (%s, %s, %s, %s, %s, %s)",
                    [(series_id, o.date, o.value, as_of, row_source, run_id) for o in rows],
                )
            _record(conn, run_id, source_id, started, now(), "success", len(rows), None)
        return RunResult(run_id, "success", len(rows), None, window)
    except (SourceError, FredParseError, psycopg.Error) as exc:
        error = _describe(exc)
        _record(conn, run_id, source_id, started, now(), "failed", 0, error)
        return RunResult(run_id, "failed", 0, error, window)


def _changed(o: Observation, latest: dict[dt.date, Decimal]) -> bool:
    return o.date not in latest or latest[o.date] != o.value


def _describe(exc: Exception) -> str:
    if isinstance(exc, psycopg.Error):
        return f"database error: {type(exc).__name__}"
    return str(exc)


def _record(
    conn: psycopg.Connection,
    run_id: uuid.UUID,
    source_id: str,
    started: dt.datetime,
    ended: dt.datetime,
    result: str,
    rows_added: int,
    error: str | None,
) -> None:
    with conn.transaction():
        conn.execute(
            "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
            " values (%s, %s, %s, %s, %s, %s, %s)",
            (run_id, source_id, started, ended, result, rows_added, error),
        )
