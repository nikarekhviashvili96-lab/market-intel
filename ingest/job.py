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
- A price series (SPEC-0015 REQ-1514, ADR-0105 decisions 3 and 4; PLAN-0003 T8): the adjusted closes and the
  price-basis rows of the same answer (raw close, split ratio, dividend → `markets.price_basis`) are written in one
  transaction under one run id — both tables or neither. Raw close, split and dividend are compared exactly; an
  already stored adjusted close from Yahoo gets a new row only beyond the tolerance (`beyond_tolerance`); the window
  starts 30 days back or at the latest stored date, whichever is earlier; an incomplete answer stores nothing for
  that ticker and the run is recorded as failed. The price-basis row of a date whose session may still be open is
  not stored yet (`basis_through`; ingest/prices.py `settled_through`): its raw close is the price so far, and
  compared exactly it would be stored again by every run of that day.
- Restatement (ADR-0105 decision 4; PLAN-0003 T9): when the window's answer shows a dividend or a split that the
  newest stored price-basis row of that date does not have (a new ex-date or a changed amount), the same run asks
  once more — for the ticker's full history, the dates the job keeps for it — and stores the restated adjusted closes
  in the same transaction as the row that carries the event. If that download or the write fails, nothing is stored
  and the next run meets the same event again.
- A full pass (`full=True`: the weekly full check and the `--basis-backfill` mode) asks for the full history at once
  and compares it under the same rules; its run record carries `kind`. One more record per pass (`record_pass`) says
  whether every ticker succeeded; `last_full_pass` asks the database function
  `core.last_full_check()` when the newest successful one ended (D-095: the job's role cannot read the run log).
- The run record of a price series that got a price basis carries its counts ("raw closes stored: N, splits stored:
  M") in `error_text` — the record's only free text; only the owner reads the run log, so an owner-only ticker's
  counts never reach the public log (ADR-0105 "the count line and private tickers").
"""

from __future__ import annotations

import datetime as dt
import traceback
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx
import psycopg

from ingest.fred import FredParseError, Observation, ParsedSeries, parse_observations

FRED_URL = "https://api.stlouisfed.org/fred/series/observations"
FRED_SECONDS = 30.0
FIRST_RUN_YEARS = 10
LATER_RUN_DAYS = 30
LATER_RUN_DAYS_SLOW = 400  # monthly and quarterly series: revisions reach back months (SPEC-0002 REQ-103)
YOY_EXTRA_MONTHS = 13  # monthly and quarterly series: the year before the chart's first YoY point, plus a month
# A source whose terms restrict accumulating its data looks back this many months at most (owner, 2026-11-29: FMP;
# Yahoo Finance the same, SPEC-0004)
HISTORY_MONTHS_BY_SOURCE = {"fmp": 13, "yahoo": 13}
HISTORY_SLACK_DAYS = 100  # a quarterly series' first observation can fall up to a quarter after the history start
PRICE_SOURCES = ("yahoo", "fmp")  # the registry sources of a price series (a ticker)
BASIS_SOURCE = "yahoo"  # the only source that gives a raw close, split ratio and dividend (SPEC-0015 REQ-1513)
# A run that could not store a complete price basis: recorded as failed with nothing stored for the ticker. The text
# starts like ingest/prices.py's SOFT_FAIL, so it is a note in the job's output, not a reason to exit 1.
BASIS_INCOMPLETE = "Prices: price basis incomplete:"
# core.job_runs.kind (ADR-0105 decision 4): null for an ordinary run
KIND_FULL_SERIES = "full-history"  # one ticker's run inside a full pass
KIND_FULL_CHECK = "full-check"  # the weekly full check as a whole: success only when every ticker succeeded
KIND_BASIS_BACKFILL = "basis-backfill"  # the manual backfill as a whole (PLAN-0003 T11)
FULL_CHECK_DAYS = 7
# D-095: the job's role has no SELECT on core.job_runs (ADR-0101). The database function answers with one time — when
# the newest successful full pass (KIND_FULL_CHECK or KIND_BASIS_BACKFILL) ended, NULL when there is none. Its text is
# supabase/migrations/20261223000100_d095_last_full_check.sql; tests/test_full_pass.py holds the kinds together.
SQL_LAST_FULL_PASS = "select core.last_full_check()"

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
    basis_added: int = 0  # rows written to markets.price_basis in the same transaction (price series only)
    splits_added: int = 0  # of those, the rows that carry a split
    restated: bool = False  # the run downloaded the full history after a new dividend or split in its window
    raw_changed: int = 0  # of basis_added, the rows whose date already had another raw close stored (a new version)


def count_text(basis_added: int, splits_added: int) -> str:
    """The count line of SPEC-0015 REQ-1514 (a), the same words in the public log and in the run record."""
    return f"raw closes stored: {basis_added}, splits stored: {splits_added}"


def record_text(basis_added: int, splits_added: int, raw_changed: int) -> str:
    """The run record's count line: REQ-1514 (a)'s words and, only when the source answered another raw close for a
    date already stored, how many such dates — each a new version beside the earlier one (ADR-0105 decision 3)."""
    text = count_text(basis_added, splits_added)
    return f"{text}, stored raw closes changed: {raw_changed}" if raw_changed else text


def full_check_due(readable: bool, last: dt.datetime | None, now: dt.datetime) -> bool:
    """Whether this prices run is the weekly full check: the newest successful full pass (a full check or the
    backfill) ended 7 days ago or more. A failed check is not a success, so the next day's run is due again.

    Not due when the database could not say when the last one succeeded (the function is missing or the call
    failed — the job does not guess), and not due before the first full pass: that one is the backfill the owner
    starts (PLAN-0003 T13) — a full pass writes restated closes that cannot be removed, so the job never starts the
    first one by itself."""
    if not readable or last is None:
        return False
    return now - last >= dt.timedelta(days=FULL_CHECK_DAYS)


def last_full_pass(conn: psycopg.Connection) -> tuple[bool, dt.datetime | None]:
    """(whether the database answered, when the newest successful full pass ended — None when there is none yet).
    The job asks `core.last_full_check()` (D-095), never the run log itself. A call that fails — the function is not
    there yet, or is refused — leaves the connection usable: it happens inside its own transaction block."""
    try:
        with conn.transaction():
            row = conn.execute(SQL_LAST_FULL_PASS).fetchone()
    except psycopg.Error:
        return False, None
    return True, row[0] if row else None


def record_pass(
    conn: psycopg.Connection, kind: str, started: dt.datetime, ended: dt.datetime, tickers: int, failed: int
) -> str:
    """The record of a full pass as a whole (its own run, ADR-0105 decision 4): `success` only when it had tickers
    and none failed. Counts only — no ticker is named; the rows are counted in each ticker's own record, so this one
    adds none. Returns the result."""
    ok = tickers > 0 and failed == 0
    error = None if ok else f"{SOFT_FULL_PASS} {failed} of {tickers} tickers failed"
    _record(conn, uuid.uuid4(), BASIS_SOURCE, started, ended, "success" if ok else "failed", 0, error, kind)
    return "success" if ok else "failed"


SOFT_FULL_PASS = "Prices: full pass:"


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
    today: dt.date,
    frequency: str,
    oldest_stored: dt.date | None,
    source_id: str = "",
    full_history: bool = False,
    newest_stored: dt.date | None = None,
) -> dt.date:
    """The first date this run asks for: the history start when nothing (or too little) is stored, else the recent
    window that catches new values and revisions. For a price series the caller passes `newest_stored`: the window
    then starts 30 days back or at the latest stored date, whichever is earlier, so after an outage longer than the
    window no ex-date falls between two runs (ADR-0105 decision 4) — never before the history start."""
    begin = history_start(today, frequency, source_id, full_history)
    recent = today - dt.timedelta(days=later_run_days(frequency))
    if newest_stored is not None:
        recent = max(min(recent, newest_stored), begin)
    if oldest_stored is None or oldest_stored > begin + dt.timedelta(days=HISTORY_SLACK_DAYS):
        # D-049: a capped source keeps only ~13 months of an untracked ticker, so older stored data can only come from
        # a full fetch — a young listing's first day, not a gap
        if full_history and source_id in HISTORY_MONTHS_BY_SOURCE and oldest_stored is not None and (
            oldest_stored < months_back(today, HISTORY_MONTHS_BY_SOURCE[source_id]) - dt.timedelta(days=HISTORY_SLACK_DAYS)
        ):
            return recent
        return begin
    return recent


def later_run_days(frequency: str) -> int:
    """How far back a later run looks, by the registry's `frequency` ("Daily", "Monthly", "Quarterly")."""
    return LATER_RUN_DAYS if is_daily(frequency) else LATER_RUN_DAYS_SLOW


def fred_fetch(client: httpx.Client, api_key: str, series_id: str) -> Fetch:
    """One FRED series. After the first request of a run (one `client`) that timed out, connecting or reading, the other
    series fail at once with the same reason: 34 series waiting FRED_SECONDS each would outlast the workflow's 15 minutes,
    and everything sorted after them would not be stored. Any other error is that one series' own."""

    def fetch(start: dt.date, end: dt.date) -> Any:
        timed_out = getattr(client, "_fred_timed_out", "")
        if timed_out:
            raise SourceError(f"{timed_out} (skipped, an earlier request to FRED timed out)")
        params = {
            "series_id": series_id,
            "api_key": api_key,
            "file_type": "json",
            "observation_start": start.isoformat(),
            "observation_end": end.isoformat(),
        }
        try:
            response = client.get(FRED_URL, params=params, timeout=FRED_SECONDS)
        except httpx.HTTPError as exc:
            reason = f"FRED request failed: {type(exc).__name__}"
            if isinstance(exc, httpx.TimeoutException):
                client._fred_timed_out = reason  # type: ignore[attr-defined]
            raise SourceError(reason) from None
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
    conn: psycopg.Connection,
    fetch: Fetch,
    now: Clock,
    series_id: str = "DGS10",
    full_history: bool = False,
    full: bool = False,
    kind: str | None = None,
    basis_through: dt.date | None = None,
    span: tuple[dt.date, dt.date] | None = None,
    read_from: str | None = None,
) -> RunResult:
    """One run of the job on `conn` (autocommit in production; each write block is its own transaction).
    `full` (a price series only): ask for the full history instead of the recent window — the weekly full check and
    the backfill; `kind` goes to the run record. `basis_through` (a price series only; None: no limit): the last
    date whose session has closed (ingest/prices.py `settled_through`) — the price-basis row of a later date is not
    stored in this run and is not looked at for a new dividend or split; its adjusted close is stored as always.
    `span` (an economy series only, ingest/economy.py): the first and the last date this run asks for and may store,
    instead of the window worked out here, which ends today — a forecast is dated in years to come.
    `read_from`: the source `fetch` asks when it is not the registry row's (ingest/__main__.py READ_FROM): the new rows
    and the run record name it."""
    run_id = uuid.uuid4()
    started = now()
    today = started.date()
    source_id, frequency = conn.execute(
        "select source_id, frequency from core.series where id = %s", (series_id,)
    ).fetchone()
    source_id = read_from or source_id
    oldest, newest = conn.execute(
        "select min(observation_date), max(observation_date) from markets.observations where series_id = %s",
        (series_id,),
    ).fetchone()
    is_price = source_id in PRICE_SOURCES
    begin = history_start(today, frequency, source_id, full_history)  # the first date the job keeps for the series
    if full and is_price:
        start = begin
    else:
        start = run_start(today, frequency, oldest, source_id, full_history, newest if is_price else None)
    last = today
    if span is not None:
        start, last = span
    window = (start, last)
    restated = False

    try:
        # a FRED answer, or observations a non-FRED fetcher parsed (ingest/georgia.py)
        parsed, row_source, basis = _ask(fetch, start, last, source_id)
        basis = _closed_sessions(basis, basis_through)
        if (is_price and start > begin and row_source == BASIS_SOURCE and basis is not None
                and _new_event(conn, series_id, start, today, basis)):
            # ADR-0105 decision 4: a dividend or split not stored yet — exactly one full-history download, stored
            # below in the same transaction as the row that carries it
            parsed, row_source, basis = _ask(fetch, begin, today, source_id)
            basis = _closed_sessions(basis, basis_through)
            if row_source != BASIS_SOURCE or basis is None:
                raise SourceError(f"{BASIS_INCOMPLETE} the full history came without a price basis; nothing stored")
            start, restated = begin, True
            window = (start, today)
        as_of = now()
        latest = dict(
            conn.execute(
                "select observation_date, value from markets.observations_latest"
                " where series_id = %s and observation_date >= %s",
                (series_id, start),
            ).fetchall()
        )
        # ADR-0105 decision 4: the tolerance is for Yahoo's adjusted closes only; every other value keeps the exact rule
        tolerant = is_price and row_source == BASIS_SOURCE
        answered = [o for o in parsed.observations if start <= o.date <= last]
        rows = [o for o in answered if _changed(o, latest, tolerant)]
        basis_rows, raw_changed = (
            _new_basis(conn, series_id, start, today, answered, basis, basis_through) if is_price else ([], 0))
        # both tables or neither (REQ-1514): the adjusted closes, the price basis and the run record in one transaction
        with conn.transaction():
            with conn.cursor() as cur:
                cur.executemany(
                    "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
                    " values (%s, %s, %s, %s, %s, %s)",
                    [(series_id, o.date, o.value, as_of, row_source, run_id) for o in rows],
                )
                cur.executemany(
                    "insert into markets.price_basis (series_id, observation_date, raw_close, split_ratio, dividend,"
                    " as_of, source_id, run_id) values (%s, %s, %s, %s, %s, %s, %s, %s)",
                    [(series_id, b.observation_date, b.raw_close, b.split_ratio, b.dividend, as_of, row_source, run_id)
                     for b in basis_rows],
                )
            splits = sum(1 for b in basis_rows if b.split_ratio != 1)
            # the counts of a price series that got a price basis: for the owner, in the run log (REQ-1514 a)
            note = record_text(len(basis_rows), splits, raw_changed) if is_price and basis is not None else None
            _record(conn, run_id, source_id, started, now(), "success", len(rows), note, kind)
        return RunResult(run_id, "success", len(rows), None, window, len(basis_rows), splits, restated, raw_changed)
    except (SourceError, FredParseError, psycopg.Error) as exc:
        error = _describe(exc)
        _record(conn, run_id, source_id, started, now(), "failed", 0, error, kind)
        return RunResult(run_id, "failed", 0, error, window)


def _ask(
    fetch: Fetch, start: dt.date, end: dt.date, source_id: str
) -> tuple[ParsedSeries, str, tuple[BasisRow, ...] | None]:
    """One download: the observations, the source that supplied them and the price basis of the same answer."""
    answer = fetch(start, end)
    basis: tuple[BasisRow, ...] | None = None
    if isinstance(answer, Sourced):
        source_id, basis, answer = answer.source_id, answer.basis, answer.series
    parsed = answer if isinstance(answer, ParsedSeries) else parse_observations(answer)
    return parsed, source_id, basis


def _closed_sessions(basis: tuple[BasisRow, ...] | None, through: dt.date | None) -> tuple[BasisRow, ...] | None:
    """The answer's price basis without the rows dated after `through` — a session that may still be open, whose
    raw close is the price so far. They are dropped after the parser has used them, so the raw closes of the earlier
    dates already count a split dated on such a day. None (no basis at all) and no limit pass through."""
    if basis is None or through is None:
        return basis
    return tuple(b for b in basis if b.observation_date <= through)


def _new_event(
    conn: psycopg.Connection, series_id: str, start: dt.date, today: dt.date, basis: tuple[BasisRow, ...]
) -> bool:
    """Whether the window's answer shows a dividend or a split that is not stored yet: its date has no price-basis
    row, or the newest stored row of that date has another ratio or another dividend (a corrected amount, or one the
    source rescaled after a split). A day without an event never counts, so an ordinary new date asks for nothing."""
    events = {
        b.observation_date: (b.split_ratio, b.dividend)
        for b in basis
        if start <= b.observation_date <= today and (b.split_ratio != 1 or b.dividend != 0)
    }
    if not events:
        return False
    stored = {
        day: (ratio, dividend)
        for day, ratio, dividend in conn.execute(
            "select observation_date, split_ratio, dividend from markets.price_basis_latest"
            " where series_id = %s and observation_date = any(%s)",
            (series_id, sorted(events)),
        ).fetchall()
    }
    return any(stored.get(day) != event for day, event in events.items())


def _changed(o: Observation, latest: dict[dt.date, Decimal], tolerant: bool = False) -> bool:
    """A new date is always stored. A stored one gets a new row when the value differs — exactly, or for a Yahoo
    adjusted close (`tolerant`) by more than ADR-0105's tolerance."""
    if o.date not in latest:
        return True
    return beyond_tolerance(latest[o.date], o.value) if tolerant else latest[o.date] != o.value


def _new_basis(
    conn: psycopg.Connection,
    series_id: str,
    start: dt.date,
    today: dt.date,
    answered: list[Observation],
    basis: tuple[BasisRow, ...] | None,
    through: dt.date | None = None,
) -> tuple[list[BasisRow], int]:
    """The price-basis rows this run must add for a price series: a date not stored yet, or one whose raw close,
    split ratio or dividend differs from the newest stored row — compared exactly (ADR-0105 decision 4). With them,
    how many of those rows give another raw close to a date that already had one: the source restated a past day's
    price. It is stored as a new version like any correction; the count is for the owner (the run record, the log).

    `through`: the last date whose session has closed (`run`'s `basis_through`); no row after it is added, and an
    adjusted close after it needs no basis row yet. None: no limit.

    Raises SourceError (so nothing of the ticker is stored and the run is recorded as failed) when the answer is
    incomplete: it has an adjusted close for a date but no basis row for it; or it has no basis at all (the fallback
    source priced the ticker) or skips a date inside its own span, for a ticker that has basis rows stored. A ticker
    that never had a basis and is priced by the fallback keeps its adjusted closes as before and gets no basis row.
    The text names no ticker: it goes to the public log."""
    stored = {
        day: (raw, ratio, dividend)
        for day, raw, ratio, dividend in conn.execute(
            "select observation_date, raw_close, split_ratio, dividend from markets.price_basis_latest"
            " where series_id = %s and observation_date >= %s",
            (series_id, start),
        ).fetchall()
    }
    if basis is None:
        has_basis = stored or conn.execute(
            "select 1 from markets.price_basis where series_id = %s limit 1", (series_id,)
        ).fetchone()
        if has_basis:
            raise SourceError(f"{BASIS_INCOMPLETE} the answer has no raw close, split or dividend; nothing stored")
        return [], 0
    last_day = today if through is None else min(today, through)
    given = {b.observation_date: b for b in basis if start <= b.observation_date <= last_day}
    without = [o.date for o in answered if o.date not in given and o.date <= last_day]
    if without:
        raise SourceError(
            f"{BASIS_INCOMPLETE} {len(without)} dates with an adjusted close but no raw close; nothing stored")
    if given:
        first, last = min(given), max(given)
        dropped = [day for day in stored if first <= day <= last and day not in given]
        if dropped:
            raise SourceError(
                f"{BASIS_INCOMPLETE} {len(dropped)} stored dates are missing from the answer; nothing stored")
    rows = [
        b for day, b in sorted(given.items())
        if day not in stored or stored[day] != (b.raw_close, b.split_ratio, b.dividend)
    ]
    raw_changed = sum(1 for b in rows if b.observation_date in stored and stored[b.observation_date][0] != b.raw_close)
    return rows, raw_changed


DATABASE_ERROR = "database error:"


def is_database_error(error: str) -> bool:
    """Whether a failed run failed in the database — never the outside source's fault (ADR-0113 decision 1)."""
    return error.startswith(DATABASE_ERROR)


READER_ERROR = "reader error:"


def reader_error(exc: Exception) -> SourceError:
    """An exception nobody foresaw in a reader, as the failure of its series: its type and the last line of ingest/ it
    passed, never its text, which could hold what an answer said. It is this code's fault, not the source's: the job
    ends red once everything else is stored (the rule of ingest/feeds.py for the feeds)."""
    here = Path(__file__).parent
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if Path(f.filename).parent == here]
    at = f" at ingest/{Path(frames[-1].filename).name}:{frames[-1].lineno}" if frames else ""
    return SourceError(f"{READER_ERROR} {type(exc).__name__}{at}")


def is_reader_error(error: str) -> bool:
    return error.startswith(READER_ERROR)


def _describe(exc: Exception) -> str:
    if isinstance(exc, psycopg.Error):
        return f"{DATABASE_ERROR} {type(exc).__name__}"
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
    kind: str | None = None,
) -> None:
    """`error`: the failure's text — or, for a successful run of a price series, its count line. `kind` is written
    only when the run has one, so an ordinary run's insert is the one it always was."""
    with conn.transaction():
        if kind is None:
            conn.execute(
                "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
                " values (%s, %s, %s, %s, %s, %s, %s)",
                (run_id, source_id, started, ended, result, rows_added, error),
            )
        else:
            conn.execute(
                "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text,"
                " kind) values (%s, %s, %s, %s, %s, %s, %s, %s)",
                (run_id, source_id, started, ended, result, rows_added, error, kind),
            )
