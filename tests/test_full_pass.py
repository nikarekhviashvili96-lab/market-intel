"""PLAN-0003 T9 (ADR-0105 decision 4) — the parts of the restatement and of the weekly full check that need no
database: when a window's answer holds a dividend or split that is not stored yet, when the weekly check is due, what
the public log says about it, and that the job's price fetch downloads one ticker's full history when its run asks
for dates before the batch. The runs themselves are tested against the CI database (tests/db/test_price_basis_job.py).
"""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from pathlib import Path

import psycopg
import pytest

from ingest import prices
from ingest.__main__ import _price_fetch, weekly_check_line
from ingest.fred import Observation, ParsedSeries
from ingest.job import (
    FULL_CHECK_DAYS,
    KIND_BASIS_BACKFILL,
    KIND_FULL_CHECK,
    KIND_FULL_SERIES,
    SQL_LAST_FULL_PASS,
    BasisRow,
    SourceError,
    _new_event,
    full_check_due,
    last_full_pass,
)

UTC = dt.timezone.utc
NOW = dt.datetime(2026, 12, 20, 22, 30, tzinfo=UTC)
D1, D2, D3 = dt.date(2026, 11, 25), dt.date(2026, 11, 26), dt.date(2026, 11, 27)
START = D1 - dt.timedelta(days=30)


def basis(day: dt.date, ratio: str = "1", dividend: str = "0") -> BasisRow:
    return BasisRow(day, Decimal("100"), Decimal(ratio), Decimal(dividend))


class EventConn:
    """Stands in for the one read `_new_event` makes: the newest stored ratio and dividend of the event dates."""

    def __init__(self, stored: dict[dt.date, tuple[str, str]]) -> None:
        self.stored = stored
        self.asked: list[list[dt.date]] = []

    def execute(self, sql: str, params: tuple) -> "EventConn":
        assert "price_basis_latest" in sql, sql
        self.asked.append(list(params[1]))
        return self

    def fetchall(self) -> list[tuple]:
        return [(day, Decimal(ratio), Decimal(dividend)) for day, (ratio, dividend) in self.stored.items()
                if day in self.asked[-1]]


def test_a_window_without_a_dividend_or_split_asks_the_database_nothing_and_is_no_event() -> None:
    conn = EventConn({})
    assert _new_event(conn, "X", START, D3, (basis(D1), basis(D2), basis(D3))) is False
    assert conn.asked == [], "an ordinary new date must not look like a restatement"


@pytest.mark.parametrize(
    "stored, answer, expected",
    [
        ({}, basis(D2, dividend="0.25"), True),  # a new ex-date: nothing stored for it
        ({D2: ("1", "0")}, basis(D2, dividend="0.25"), True),  # the date is stored, the dividend came later
        ({D2: ("1", "0.25")}, basis(D2, dividend="0.26"), True),  # a corrected amount
        ({D2: ("1", "0.25")}, basis(D2, dividend="0.250000"), False),  # the same dividend: spent
        ({}, basis(D2, ratio="2"), True),  # a new split
        ({D2: ("2.0000000000", "0")}, basis(D2, ratio="2"), False),  # the same split
        ({D2: ("2", "0")}, basis(D2, ratio="0.5"), True),  # a changed ratio
    ],
)
def test_a_dividend_or_split_that_is_not_stored_as_answered_is_an_event(stored, answer, expected) -> None:
    conn = EventConn(stored)
    assert _new_event(conn, "X", START, D3, (basis(D1), answer, basis(D3))) is expected
    assert conn.asked == [[D2]], "only the event dates are read"


def test_an_event_outside_the_window_is_not_counted() -> None:
    assert _new_event(EventConn({}), "X", D2, D3, (basis(D1, dividend="1"), basis(D2), basis(D3))) is False


def test_the_weekly_check_is_due_7_days_after_the_last_successful_full_pass() -> None:
    week = dt.timedelta(days=FULL_CHECK_DAYS)
    assert full_check_due(True, NOW - week, NOW) is True
    assert full_check_due(True, NOW - week - dt.timedelta(days=1), NOW) is True
    assert full_check_due(True, NOW - week + dt.timedelta(minutes=1), NOW) is False
    # a check that failed is not recorded as a success, so the last success stays where it was: due again next day
    assert full_check_due(True, NOW - week, NOW + dt.timedelta(days=1)) is True


def test_the_weekly_check_never_starts_the_first_full_pass_and_never_runs_blind() -> None:
    """The first full pass is the backfill the owner starts (PLAN-0003 T13); and without a readable run log the job
    cannot know when one succeeded, so it does not guess."""
    assert full_check_due(True, None, NOW) is False
    assert full_check_due(False, None, NOW) is False
    assert full_check_due(False, NOW - dt.timedelta(days=30), NOW) is False


def test_the_log_says_why_the_weekly_check_runs_or_does_not() -> None:
    last = NOW - dt.timedelta(days=8)
    unknown = weekly_check_line(False, None, False)
    assert unknown.startswith("weekly full check: not run — "), unknown
    # why, in plain words: the function the job asks is missing or refused it, and which migration adds it
    assert "core.last_full_check()" in unknown and "20261223000100" in unknown, unknown
    assert "the daily run goes on" in unknown, unknown
    assert "no full pass yet" in weekly_check_line(True, None, False)
    assert "basis_backfill" in weekly_check_line(True, None, False)
    assert weekly_check_line(True, last, True).startswith("weekly full check: due (the last full pass succeeded 2026-12-12)")
    assert weekly_check_line(True, last, False).startswith("weekly full check: not due")


class AskedConn:
    """Stands in for the one question `last_full_pass` asks; `answer` is a time, None, or the error to raise."""

    def __init__(self, answer: object) -> None:
        self.answer = answer
        self.asked: list[tuple] = []

    def transaction(self) -> "AskedConn":
        return self

    def __enter__(self) -> "AskedConn":
        return self

    def __exit__(self, *exc: object) -> bool:
        return False

    def execute(self, sql: str, params: tuple = ()) -> "AskedConn":
        self.asked.append((sql, params))
        if isinstance(self.answer, Exception):
            raise self.answer
        return self

    def fetchone(self) -> tuple:
        return (self.answer,)


def test_the_job_asks_the_function_for_one_time_and_never_reads_the_run_log() -> None:
    """D-095: the job's role has no SELECT on core.job_runs; `core.last_full_check()` answers with the one time."""
    assert SQL_LAST_FULL_PASS == "select core.last_full_check()"
    last = NOW - dt.timedelta(days=8)
    conn = AskedConn(last)
    assert last_full_pass(conn) == (True, last)
    assert conn.asked == [("select core.last_full_check()", ())], conn.asked
    assert last_full_pass(AskedConn(None)) == (True, None), "no full pass yet is an answer, not a failure"


@pytest.mark.parametrize(
    "error",
    [
        psycopg.errors.UndefinedFunction("function core.last_full_check() does not exist"),  # code before migration
        psycopg.errors.InsufficientPrivilege("permission denied for function last_full_check"),
        psycopg.OperationalError("the connection is lost"),
    ],
)
def test_a_question_that_fails_is_reported_as_unknown_not_as_never_and_starts_no_check(error: Exception) -> None:
    readable, last = last_full_pass(AskedConn(error))
    assert (readable, last) == (False, None)
    assert full_check_due(readable, last, NOW) is False, "the job does not guess"


def test_the_function_counts_the_same_runs_the_job_records_as_a_full_pass() -> None:
    """The kinds and the result live in two texts — ingest/job.py writes them, the migration's function reads them.
    This holds them together: a renamed kind here without a new migration goes red."""
    root = Path(__file__).resolve().parents[1]
    sql = (root / "supabase" / "migrations" / "20261223000100_d095_last_full_check.sql").read_text(encoding="utf-8")
    body = sql.split("as $$", 1)[1].split("$$", 1)[0]
    assert " ".join(body.split()) == (
        "select max(j.ended_at) from core.job_runs j"
        f" where j.result = 'success' and j.kind in ('{KIND_FULL_CHECK}', '{KIND_BASIS_BACKFILL}')"
    ), body
    assert KIND_FULL_SERIES not in body, "one ticker's run inside a pass is not the pass"
    statements = " ".join(sql.split("$$;", 1)[1].split())
    assert statements == (
        "revoke all on function core.last_full_check() from public, anon, authenticated, ai_reader, ingest_writer;"
        " grant execute on function core.last_full_check() to ingest_writer;"
    ), statements
    assert "security definer set search_path = ''" in sql and "returns timestamptz" in sql
    down = (root / "supabase" / "down" / "20261223000100_d095_last_full_check.down.sql").read_text(encoding="utf-8")
    code = [line for line in down.splitlines() if line.strip() and not line.startswith("--")]
    assert code == ["drop function if exists core.last_full_check();"], code


def series(*days: dt.date) -> ParsedSeries:
    return ParsedSeries(tuple(Observation(d, Decimal("99")) for d in days), ())


def test_the_price_fetch_downloads_the_full_history_only_when_the_run_asks_for_dates_before_the_batch() -> None:
    batch = prices.PriceResult(series(D2, D3), "yahoo", None, (basis(D2), basis(D3)))
    full = prices.PriceResult(series(D1, D2, D3), "yahoo", None, (basis(D1), basis(D2), basis(D3)))
    asked: list[tuple[dt.date, dt.date]] = []

    def again(start: dt.date, end: dt.date) -> prices.PriceResult:
        asked.append((start, end))
        return full

    fetch = _price_fetch(batch, D2, again)
    assert fetch(D2, D3).series == batch.series and asked == []  # the window: the batch's own answer
    got = fetch(START, D3)  # the full history
    assert asked == [(START, D3)] and got.series == full.series and got.basis == full.basis


def test_a_full_history_that_cannot_be_downloaded_is_a_soft_failure() -> None:
    batch = prices.PriceResult(series(D2), "yahoo", None, (basis(D2),))
    missing = prices.PriceResult(None, None, f"{prices.SOFT_FAIL} X: yahoo: no prices for it")
    fetch = _price_fetch(batch, D2, lambda start, end: missing)
    with pytest.raises(SourceError) as info:
        fetch(START, D3)
    assert str(info.value).startswith(prices.SOFT_FAIL)
