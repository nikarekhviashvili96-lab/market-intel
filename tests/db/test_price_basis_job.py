"""The job stores both tables or neither — against the CI database, as `ingest_writer`, with a fake download
(SPEC-0015 REQ-1514 b and c, AC-1515; ADR-0105 decisions 3 and 4; PLAN-0003 T8).

The fake stands where `ingest/__main__.py` hands Yahoo's parsed answer to `ingest.job.run`: a `Sourced` with the
adjusted closes and the price basis of the same answer. Every assertion prints what it saw when it fails.
"""

from __future__ import annotations

import copy
import datetime as dt
import json
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest import prices
from ingest.fred import Observation, ParsedSeries
from ingest.job import (
    KIND_FULL_CHECK,
    KIND_FULL_SERIES,
    BasisRow,
    Sourced,
    SourceError,
    count_text,
    full_check_due,
    last_full_pass,
    record_pass,
    run,
)

UTC = dt.timezone.utc
TICKER = "TBASIS"
T0 = dt.datetime(2026, 11, 14, 2, 17, tzinfo=UTC)
OLD = dt.date(2025, 10, 20)  # inside the first 100 days of the 13 months: later runs ask the recent window only
D1, D2, D3, D4 = dt.date(2026, 11, 10), dt.date(2026, 11, 11), dt.date(2026, 11, 12), dt.date(2026, 11, 13)

# date → (adjusted close, raw close, split ratio, dividend)
Answer = dict[dt.date, tuple[str, str, str, str]]
BASE: Answer = {
    OLD: ("90", "95", "1", "0"),
    D1: ("100", "101", "1", "0"),
    D2: ("100", "101.5", "1", "0.25"),
    D3: ("0.5000", "0.5100", "2", "0"),
}


class Clock:
    def __init__(self, start: dt.datetime) -> None:
        self.t = start

    def __call__(self) -> dt.datetime:
        self.t += dt.timedelta(seconds=1)
        return self.t


def fake(
    answer: Answer,
    source: str = "yahoo",
    basis: bool = True,
    drop_basis: tuple[dt.date, ...] = (),
    fail_before: dt.date | None = None,
):
    """A download that answers the asked window from `answer` and records what it was asked. With `fail_before`, a
    download that starts before that date fails the way Yahoo's does (the full history cannot be had)."""
    calls: list[tuple[dt.date, dt.date]] = []

    def fetch(start: dt.date, end: dt.date) -> Any:
        calls.append((start, end))
        if fail_before is not None and start < fail_before:
            raise SourceError(f"{prices.SOFT_FAIL} yahoo: no prices for it")
        days = sorted(d for d in answer if start <= d <= end)
        series = ParsedSeries(tuple(Observation(d, Decimal(answer[d][0])) for d in days), ())
        rows = tuple(BasisRow(d, *(Decimal(v) for v in answer[d][1:])) for d in days if d not in drop_basis)
        return Sourced(series, source, rows if basis else None)

    fetch.calls = calls
    return fetch


@pytest.fixture()
def ticker(s) -> str:
    """A Yahoo price series of its own, copied from a seeded ETF row, so no seeded ticker's rows are in the way."""
    s.admin()
    s.conn.execute(
        "insert into core.series select (jsonb_populate_record(null::core.series,"
        " to_jsonb(x) || jsonb_build_object('id', %s::text, 'source_id', 'yahoo'))).* from core.series x"
        " where x.id = 'SPY'",
        (TICKER,),
    )
    got = s.rows("select source_id, frequency from core.series where id = %s", (TICKER,))
    assert got == [("yahoo", "Daily")], f"the test ticker's registry row: {got}"
    return TICKER


def adjusted(s) -> list[tuple]:
    s.admin()
    return s.rows(
        "select observation_date, value, source_id, run_id from markets.observations where series_id = %s"
        " order by observation_date, as_of", (TICKER,))


def basis_rows(s) -> list[tuple]:
    s.admin()
    return s.rows(
        "select observation_date, raw_close, split_ratio, dividend, source_id, run_id from markets.price_basis"
        " where series_id = %s order by observation_date, as_of", (TICKER,))


def runs(s) -> list[tuple]:
    s.admin()
    return s.rows("select run_id, result, rows_added, error_text from core.job_runs where source_id = 'yahoo'"
                  " order by ended_at")


def go(s, fetch, clock: Clock, series_id: str = TICKER):
    s.role("ingest_writer")
    return run(s.conn, fetch, clock, series_id)


def first_run(s) -> Clock:
    clock = Clock(T0)
    result = go(s, fake(BASE), clock)
    assert result.result == "success", f"the first run failed: {result.error}"
    return clock


def with_value(day: dt.date, position: int, value: str) -> Answer:
    answer = copy.deepcopy(BASE)
    cells = list(answer[day])
    cells[position] = value
    answer[day] = tuple(cells)
    return answer


def test_one_run_writes_both_tables_under_one_run_id(s, ticker) -> None:
    clock = Clock(T0)
    result = go(s, fake(BASE), clock)
    assert (result.result, result.rows_added, result.basis_added, result.splits_added) == ("success", 4, 4, 1), result
    closes, basis = adjusted(s), basis_rows(s)
    assert [(d, v) for d, v, _, _ in closes] == [(d, Decimal(BASE[d][0])) for d in sorted(BASE)], closes
    assert [r[:4] for r in basis] == [(d, *(Decimal(v) for v in BASE[d][1:])) for d in sorted(BASE)], basis
    ids = {r[-1] for r in closes} | {r[-1] for r in basis}
    assert ids == {result.run_id}, f"run ids in the two tables: {ids}"
    assert {r[2] for r in closes} == {"yahoo"} and {r[4] for r in basis} == {"yahoo"}
    assert [r[:3] for r in runs(s)] == [(result.run_id, "success", 4)], runs(s)


def test_a_second_run_with_the_same_answer_writes_nothing(s, ticker) -> None:
    clock = first_run(s)
    before = (adjusted(s), basis_rows(s))
    result = go(s, fake(BASE), clock)
    assert (result.result, result.rows_added, result.basis_added) == ("success", 0, 0), result
    assert (adjusted(s), basis_rows(s)) == before


@pytest.mark.parametrize(
    "day, new, rows",
    [
        (D1, "100.0002", 0),  # 0.0002 %: the measured noise
        (D1, "100.002", 1),  # 0.002 %
        (D3, "0.5001", 0),  # one rounding step of a small price: inside the 0.0001 floor
        (D3, "0.5002", 1),
    ],
)
def test_a_stored_yahoo_adjusted_close_gets_a_new_row_only_beyond_the_tolerance(s, ticker, day, new, rows) -> None:
    clock = first_run(s)
    before_basis = basis_rows(s)
    result = go(s, fake(with_value(day, 0, new)), clock)
    assert (result.result, result.rows_added, result.basis_added) == ("success", rows, 0), (day, new, result)
    values = [v for d, v, _, _ in adjusted(s) if d == day]
    expected = [Decimal(BASE[day][0])] + ([Decimal(new)] if rows else [])
    assert values == expected, f"{day}: stored adjusted closes {values}"
    assert basis_rows(s) == before_basis, "an adjusted close alone must not write a basis row"


FRED_FIXTURE = json.loads((Path(__file__).parents[1] / "fixtures" / "fred_dgs10.json").read_text(encoding="utf-8"))
FRED_SATURDAY = dt.datetime(2026, 11, 14, 2, 17, tzinfo=UTC)  # the day after the recording's last date


def test_a_fred_value_keeps_the_exact_rule(s) -> None:
    """A FRED value that differs by 0.0002 % stores a row: the tolerance is for Yahoo's adjusted closes only."""

    def fred(payload: dict):
        def fetch(start: dt.date, end: dt.date) -> dict:
            out = copy.deepcopy(payload)
            out["observations"] = [o for o in out["observations"] if start.isoformat() <= o["date"] <= end.isoformat()]
            out["count"] = len(out["observations"])
            return out

        return fetch

    clock = Clock(FRED_SATURDAY)
    assert go(s, fred(FRED_FIXTURE), clock, "DGS10").result == "success"
    revised = copy.deepcopy(FRED_FIXTURE)
    target = next(o for o in reversed(revised["observations"]) if o["value"] != ".")
    old = Decimal(target["value"])
    new = old * Decimal("1.000002")
    target["value"] = str(new)
    result = go(s, fred(revised), clock, "DGS10")
    assert (result.result, result.rows_added, result.basis_added) == ("success", 1, 0), result
    s.admin()
    stored = s.rows("select value from markets.observations where series_id = 'DGS10' and observation_date = %s"
                    " order by as_of", (dt.date.fromisoformat(target["date"]),))
    assert stored == [(old,), (new,)], stored
    assert s.rows("select count(*) from markets.price_basis where series_id = 'DGS10'") == [(0,)]


@pytest.mark.parametrize(
    "day, position, new",
    [
        (D1, 1, "101.0001"),  # the raw close: exact, no tolerance
        (D2, 3, "0.26"),  # the dividend
        (D1, 2, "0.5"),  # the split ratio
    ],
)
def test_raw_close_split_and_dividend_are_compared_exactly(s, ticker, day, position, new) -> None:
    clock = first_run(s)
    before = adjusted(s)
    result = go(s, fake(with_value(day, position, new)), clock)
    assert (result.result, result.rows_added, result.basis_added) == ("success", 0, 1), result
    got = [r[:4] for r in basis_rows(s) if r[0] == day]
    old = tuple(Decimal(v) for v in BASE[day][1:])
    changed = list(old)
    changed[position - 1] = Decimal(new)
    assert got == [(day, *old), (day, *changed)], f"{day}: stored basis rows {got}"
    assert adjusted(s) == before
    s.admin()
    latest = s.rows("select raw_close, split_ratio, dividend from markets.price_basis_latest where series_id = %s"
                    " and observation_date = %s", (TICKER, day))
    assert latest == [tuple(changed)], latest


def test_a_new_date_is_always_stored_in_both_tables(s, ticker) -> None:
    clock = first_run(s)
    answer = copy.deepcopy(BASE)
    answer[D4] = ("0.5", "0.51", "1", "0")
    result = go(s, fake(answer), clock)
    assert (result.result, result.rows_added, result.basis_added) == ("success", 1, 1), result
    assert adjusted(s)[-1][:2] == (D4, Decimal("0.5")) and adjusted(s)[-1][3] == result.run_id
    assert basis_rows(s)[-1][:4] == (D4, Decimal("0.51"), Decimal("1"), Decimal("0"))
    assert basis_rows(s)[-1][5] == result.run_id


@pytest.mark.parametrize("case", ["no_basis", "a_date_without_basis", "a_stored_date_dropped"])
def test_an_incomplete_answer_stores_nothing_and_the_run_is_recorded_as_failed(s, ticker, case: str) -> None:
    """The answer also carries a new date and a restated adjusted close: neither may be stored."""
    clock = first_run(s)
    before = (adjusted(s), basis_rows(s))
    answer = with_value(D1, 0, "150")
    answer[D4] = ("0.5", "0.51", "1", "0")
    if case == "a_stored_date_dropped":
        del answer[D2]
    fetch = {
        "no_basis": lambda: fake(answer, source="fmp", basis=False),  # the fallback priced it: no raw close at all
        "a_date_without_basis": lambda: fake(answer, drop_basis=(D4,)),
        "a_stored_date_dropped": lambda: fake(answer),
    }[case]()
    result = go(s, fetch, clock)
    assert result.result == "failed" and result.rows_added == 0 and result.basis_added == 0, result
    assert result.error and result.error.startswith(prices.SOFT_FAIL) and TICKER not in result.error, result.error
    assert (adjusted(s), basis_rows(s)) == before, "an incomplete answer must store nothing in either table"
    assert runs(s)[-1][1:3] == ("failed", 0), runs(s)


def test_a_refused_basis_row_takes_the_adjusted_closes_with_it(s, ticker) -> None:
    """Both tables or neither: when the database refuses one basis row, the adjusted closes of the same run are not
    stored either and the run is recorded as failed."""
    clock = first_run(s)
    before = (adjusted(s), basis_rows(s))
    answer = with_value(D1, 0, "150")
    answer[D4] = ("0.5", "0", "1", "0")  # a raw close of 0: refused by the table's check
    result = go(s, fake(answer), clock)
    assert result.result == "failed" and result.error.startswith("database error"), result
    assert (adjusted(s), basis_rows(s)) == before
    assert runs(s)[-1][1:3] == ("failed", 0), runs(s)


def test_a_ticker_only_the_fallback_prices_keeps_its_adjusted_closes_and_gets_no_basis(s, ticker) -> None:
    """A ticker Yahoo does not serve stays without a basis ("adjusted basis unavailable"); its closes keep the exact
    rule, because the tolerance is for Yahoo's figures."""
    clock = Clock(T0)
    result = go(s, fake(BASE, source="fmp", basis=False), clock)
    assert (result.result, result.rows_added, result.basis_added) == ("success", 4, 0), result
    assert basis_rows(s) == [] and {r[2] for r in adjusted(s)} == {"fmp"}
    result = go(s, fake(with_value(D1, 0, "100.0002"), source="fmp", basis=False), clock)
    assert (result.result, result.rows_added) == ("success", 1), result


def test_45_days_without_a_run_the_window_starts_at_the_latest_stored_date(s, ticker) -> None:
    clock = first_run(s)
    soon = fake(BASE)
    go(s, soon, clock)
    assert soon.calls == [(dt.date(2026, 10, 15), dt.date(2026, 11, 14))], soon.calls  # 30 days back
    late = Clock(T0 + dt.timedelta(days=45))
    fetch = fake(BASE)
    result = go(s, fetch, late)
    assert result.result == "success", result.error
    assert fetch.calls == [(D3, dt.date(2026, 12, 29))], f"asked {fetch.calls}; the latest stored date is {D3}"


# ------------------------------------------- restatement and the weekly full check (PLAN-0003 T9; ADR-0105 decision 4)

TODAY = T0.date()
WINDOW = dt.date(2026, 10, 15)  # 30 days before T0: what a later run asks for
BEGIN = dt.date(2025, 10, 14)  # 13 months before T0: the first date the job keeps for an untracked ticker
# a new date D4 that carries an event: (adjusted close, raw close, split ratio, dividend)
EVENTS = {"dividend": ("0.5", "0.51", "1", "0.1"), "split": ("0.25", "0.255", "2", "0")}


def restated_answer(event: str) -> Answer:
    """BASE with a new date that carries the event, and — as the source does after one — an old adjusted close
    restated (90 → 89) on a date far outside the 30-day window."""
    answer = with_value(OLD, 0, "89")
    answer[D4] = EVENTS[event]
    return answer


def latest_pair(s, day: dt.date) -> list[tuple]:
    """The newest adjusted close and the newest raw close of one date — what the ratio of the two is read from."""
    s.admin()
    return s.rows(
        "select o.value, b.raw_close from markets.observations_latest o join markets.price_basis_latest b"
        " on b.series_id = o.series_id and b.observation_date = o.observation_date"
        " where o.series_id = %s and o.observation_date = %s", (TICKER, day))


def test_a_run_with_no_new_ex_date_asks_for_the_window_only(s, ticker) -> None:
    clock = first_run(s)
    answer = copy.deepcopy(BASE)  # D2's dividend and D3's split are in the window, stored as answered
    answer[D4] = ("0.5", "0.51", "1", "0")
    fetch = fake(answer)
    result = go(s, fetch, clock)
    assert fetch.calls == [(WINDOW, TODAY)], f"asked {fetch.calls}: a stored dividend or split must not ask again"
    assert (result.result, result.restated, result.rows_added, result.basis_added) == ("success", False, 1, 1), result


@pytest.mark.parametrize("event", ["dividend", "split"])
def test_a_new_dividend_or_split_makes_exactly_one_full_download_stored_with_its_row(s, ticker, event: str) -> None:
    """Also: the restated history is a new vintage, the raw closes are not rewritten, and the ratio read for an old
    date is the new one."""
    clock = first_run(s)
    before = basis_rows(s)
    fetch = fake(restated_answer(event))
    result = go(s, fetch, clock)
    assert fetch.calls == [(WINDOW, TODAY), (BEGIN, TODAY)], f"asked {fetch.calls}"
    got = (result.result, result.restated, result.rows_added, result.basis_added, result.window)
    assert got == ("success", True, 2, 1, (BEGIN, TODAY)), result
    old = [(v, run_id) for d, v, _, run_id in adjusted(s) if d == OLD]
    assert [v for v, _ in old] == [Decimal("90"), Decimal("89")], f"{OLD}: stored adjusted closes {old}"
    after = basis_rows(s)
    carried = (D4, *(Decimal(v) for v in EVENTS[event][1:]), "yahoo", result.run_id)
    assert after == before + [carried], f"only the row that carries the {event} is new: {after}"
    assert old[-1][1] == result.run_id, "the restated close and the event's row are stored under one run id"
    assert latest_pair(s, OLD) == [(Decimal("89"), Decimal("95"))], latest_pair(s, OLD)
    assert runs(s)[-1][:3] == (result.run_id, "success", 2), runs(s)
    # the event is spent: the next run asks for the window only
    quiet = fake(restated_answer(event))
    result = go(s, quiet, clock)
    assert quiet.calls == [(WINDOW, TODAY)] and (result.rows_added, result.basis_added) == (0, 0), (quiet.calls, result)


def test_when_the_full_download_fails_nothing_is_stored_and_the_next_run_downloads_again(s, ticker) -> None:
    clock = first_run(s)
    before = (adjusted(s), basis_rows(s))
    broken = fake(restated_answer("dividend"), fail_before=WINDOW)
    result = go(s, broken, clock)
    assert broken.calls == [(WINDOW, TODAY), (BEGIN, TODAY)], f"asked {broken.calls}"
    assert result.result == "failed" and (result.rows_added, result.basis_added) == (0, 0), result
    assert result.error and result.error.startswith(prices.SOFT_FAIL) and TICKER not in result.error, result.error
    assert (adjusted(s), basis_rows(s)) == before, "the new date and its dividend must wait for the full history"
    assert runs(s)[-1][1:3] == ("failed", 0), runs(s)
    again = fake(restated_answer("dividend"))
    result = go(s, again, clock)
    assert again.calls == [(WINDOW, TODAY), (BEGIN, TODAY)], f"the next run asked {again.calls}"
    assert (result.result, result.restated, result.rows_added, result.basis_added) == ("success", True, 2, 1), result


def late_dividend() -> Answer:
    """D1 gets a dividend the source did not show when D1 was stored."""
    return with_value(D1, 3, "0.3")


def stored_dividend(s, day: dt.date) -> list[tuple]:
    s.admin()
    return s.rows("select dividend from markets.price_basis_latest where series_id = %s and observation_date = %s",
                  (TICKER, day))


def test_a_dividend_20_days_late_is_caught_by_the_window(s, ticker) -> None:
    first_run(s)
    today = dt.date(2026, 12, 4)
    fetch = fake(late_dividend())
    result = go(s, fetch, Clock(T0 + dt.timedelta(days=20)))
    assert fetch.calls == [(dt.date(2026, 11, 4), today), (dt.date(2025, 11, 4), today)], f"asked {fetch.calls}"
    assert (result.result, result.restated, result.basis_added) == ("success", True, 1), result
    assert stored_dividend(s, D1) == [(Decimal("0.3"),)], stored_dividend(s, D1)


def test_a_dividend_40_days_late_is_caught_by_the_weekly_check_and_by_no_daily_run(s, ticker) -> None:
    first_run(s)
    today = dt.date(2026, 12, 24)
    clock = Clock(T0 + dt.timedelta(days=40))
    daily = fake(late_dividend())
    result = go(s, daily, clock)
    assert daily.calls == [(D3, today)], f"the daily run asked {daily.calls}: its window starts after {D1}"
    assert (result.result, result.restated, result.basis_added) == ("success", False, 0), result
    assert stored_dividend(s, D1) == [(Decimal("0"),)], "no daily run can see it"
    check = fake(late_dividend())
    s.role("ingest_writer")
    result = run(s.conn, check, clock, TICKER, False, True, KIND_FULL_SERIES)
    assert check.calls == [(dt.date(2025, 11, 24), today)], f"the full check asked {check.calls}"
    assert (result.result, result.rows_added, result.basis_added) == ("success", 0, 1), result
    assert stored_dividend(s, D1) == [(Decimal("0.3"),)], stored_dividend(s, D1)
    s.admin()
    record = s.rows("select kind, result, error_text from core.job_runs where run_id = %s", (result.run_id,))
    assert record == [(KIND_FULL_SERIES, "success", count_text(1, 0))], record


def test_a_full_check_that_found_nothing_stores_nothing(s, ticker) -> None:
    clock = first_run(s)
    before = (adjusted(s), basis_rows(s))
    check = fake(BASE)
    s.role("ingest_writer")
    result = run(s.conn, check, clock, TICKER, False, True, KIND_FULL_SERIES)
    assert check.calls == [(BEGIN, TODAY)] and (result.result, result.rows_added, result.basis_added) == (
        "success", 0, 0), (check.calls, result)
    assert (adjusted(s), basis_rows(s)) == before


def test_an_ordinary_run_has_no_kind_and_a_price_run_carries_its_counts(s, ticker) -> None:
    clock = Clock(T0)
    result = go(s, fake(BASE), clock)
    s.admin()
    record = s.rows("select kind, result, rows_added, error_text from core.job_runs where run_id = %s",
                    (result.run_id,))
    assert record == [(None, "success", 4, count_text(4, 1))], record


def test_the_full_check_is_its_own_run_and_a_failed_one_runs_again_the_next_day(s) -> None:
    """"Succeeded" comes from core.job_runs. The job's own role may not read that table (tests/db/test_access.py);
    it asks `core.last_full_check()` for the one time instead (D-095, tests/db/test_last_full_check.py). As that role,
    `last_full_pass` finds the last success and never a failed check."""
    week, minute = dt.timedelta(days=7), dt.timedelta(minutes=1)
    s.role("ingest_writer")
    readable, last = last_full_pass(s.conn)
    assert s.rows("select 1") == [(1,)], "asking must not break the job's connection"
    assert (readable, last) == (True, None), (readable, last)
    assert full_check_due(readable, last, T0) is False, "no full pass yet: the job does not start the first one"
    assert record_pass(s.conn, KIND_FULL_CHECK, T0, T0 + minute, 3, 0) == "success"
    assert record_pass(s.conn, KIND_FULL_CHECK, T0 + week, T0 + week + minute, 3, 1) == "failed"
    assert record_pass(s.conn, KIND_FULL_CHECK, T0 + week, T0 + week + minute, 0, 0) == "failed", "no ticker: no check"
    readable, last = last_full_pass(s.conn)  # still as the job's role
    assert (readable, last) == (True, T0 + minute), (readable, last)
    s.admin()
    assert full_check_due(readable, last, T0 + week + dt.timedelta(days=1)) is True, "due again the day after it failed"
    assert full_check_due(readable, last, T0 + dt.timedelta(days=6)) is False
    records = s.rows("select result, rows_added, error_text from core.job_runs where kind = %s order by ended_at,"
                     " error_text", (KIND_FULL_CHECK,))
    assert [r[0] for r in records] == ["success", "failed", "failed"], records
    assert records[0][1:] == (0, None) and "1 of 3 tickers failed" in (records[1][2] + records[2][2]), records


# ------------------------------------------------------- the backfill (PLAN-0003 T11; ADR-0105 "the backfill")
# `python -m ingest --basis-backfill` runs every price series through `run(…, full=True)`, one transaction and one run
# record per ticker; which series it takes and what it prints is tested through `main` in tests/test_basis_backfill.py.


def backfill(s, fetch, clock: Clock, tracked: bool = False):
    s.role("ingest_writer")
    return run(s.conn, fetch, clock, TICKER, tracked, True, KIND_FULL_SERIES)


def test_the_backfill_run_twice_every_stored_date_has_a_raw_close_and_the_second_run_writes_nothing(s, ticker) -> None:
    """The ticker starts as every ticker is today: adjusted closes stored by the old job, no price basis. One of them
    is under 10. The source's figures of today are within the tolerance for two dates and restated for one."""
    clock = Clock(T0)
    old_job = go(s, fake(BASE, basis=False), clock)
    assert (old_job.result, old_job.rows_added, old_job.basis_added) == ("success", 4, 0), old_job
    assert basis_rows(s) == []
    answer = copy.deepcopy(BASE)
    answer[OLD] = ("88", "95", "1", "0")  # restated since it was stored: beyond the tolerance
    answer[D1] = ("100.0002", "101", "1", "0")  # 0.0002 % away: within it
    answer[D3] = ("0.5001", "0.5100", "2", "0")  # a price under 10, one rounding step away: within it
    fetch = fake(answer)
    first = backfill(s, fetch, clock)
    assert fetch.calls == [(BEGIN, TODAY)], f"one full-history download: {fetch.calls}"
    got = (first.result, first.rows_added, first.basis_added, first.splits_added)
    assert got == ("success", 1, 4, 1), first
    s.admin()
    without = s.rows(
        "select o.observation_date from markets.observations_latest o where o.series_id = %s and not exists ("
        "select 1 from markets.price_basis_latest b where b.series_id = o.series_id"
        " and b.observation_date = o.observation_date and b.raw_close > 0 and b.split_ratio > 0)", (TICKER,))
    assert without == [], f"stored dates without a raw close or split ratio: {without}"
    stored = {d: [v for day, v, _, _ in adjusted(s) if day == d] for d in (OLD, D1, D3)}
    assert stored == {OLD: [Decimal("90"), Decimal("88")], D1: [Decimal("100")], D3: [Decimal("0.5000")]}, stored
    assert {r[5] for r in basis_rows(s)} == {first.run_id}, "one run id for the ticker's price basis"
    before = (adjusted(s), basis_rows(s))
    second = backfill(s, fake(answer), clock)
    assert (second.result, second.rows_added, second.basis_added) == ("success", 0, 0), second
    assert (adjusted(s), basis_rows(s)) == before, "the second backfill must write nothing"
    s.admin()
    kinds = s.rows("select kind, error_text from core.job_runs where run_id = any(%s) order by ended_at",
                   ([first.run_id, second.run_id],))
    assert kinds == [(KIND_FULL_SERIES, count_text(4, 1)), (KIND_FULL_SERIES, count_text(0, 0))], kinds


def test_a_backfill_that_fails_for_a_ticker_stores_nothing_for_it(s, ticker) -> None:
    clock = Clock(T0)
    go(s, fake(BASE, basis=False), clock)
    before = adjusted(s)
    result = backfill(s, fake(BASE, fail_before=TODAY), clock)
    assert result.result == "failed" and (result.rows_added, result.basis_added) == (0, 0), result
    assert adjusted(s) == before and basis_rows(s) == []
    s.admin()
    record = s.rows("select kind, result from core.job_runs where run_id = %s", (result.run_id,))
    assert record == [(KIND_FULL_SERIES, "failed")], record


MEASURED_TABLES = ("observations", "price_basis")


def bytes_a_row_in_an_empty_copy(s, table: str, rows: int) -> float:
    """What the test ticker's stored rows take in a table of the same definition that holds nothing else: an empty
    copy of `markets.<table>` with its columns, defaults, checks and every index (a temporary table, gone with the
    test's transaction), filled with the rows the job stored, in date order as the job writes them. The copy's growth
    from empty, table with its indexes (pg_total_relation_size), is divided by the rows.

    Why a copy and not the growth of the stored table itself: new rows go first into free room the table and its
    indexes already have, and how much there is depends on what was written and rolled back before and on when the
    database's own clean-up last ran. On 2026-12-23 the CI run on main measured 12 pages of growth (98,304 bytes,
    37.7 bytes a row) for 2,610 rows of `markets.observations` — fewer bytes than the rows themselves hold."""
    assert table in MEASURED_TABLES, table
    copy_name = f"bytes_a_row_{table}"
    s.admin()
    s.conn.execute(f"create temporary table {copy_name} (like markets.{table} including all) on commit drop")
    empty = s.rows("select pg_total_relation_size(%s::regclass)", (copy_name,))[0][0]
    copied = s.conn.execute(
        f"insert into {copy_name} select * from markets.{table} where series_id = %s"
        " order by observation_date, as_of", (TICKER,)).rowcount
    assert copied == rows, f"markets.{table}: {copied} rows of the test ticker copied, {rows} written"
    filled = s.rows("select pg_total_relation_size(%s::regclass)", (copy_name,))[0][0]
    return (filled - empty) / rows


def test_bytes_per_stored_row_of_both_tables_are_measured(s, ticker, measured) -> None:
    """The measuring query of PLAN-0003 T11: ten years of weekdays for one tracked ticker go through the backfill, and
    the rows it stored are measured in an empty copy of each table, with its indexes (pg_total_relation_size), divided
    by the rows written — so the figure does not move with what other tests left in the tables. The figure is
    printed at the end of the test run's output (tests/db/conftest.py) — it replaces ADR-0105's estimate of 150 bytes
    a row once it is read there."""
    first = dt.date(2016, 11, 14)  # ten years before T0: the first date the job keeps for a tracked ticker
    days = [first + dt.timedelta(days=n) for n in range((TODAY - first).days + 1)]
    days = [d for d in days if d.weekday() < 5]
    answer: Answer = {}
    for i, day in enumerate(days):
        close = Decimal("80") + Decimal(i % 400) * Decimal("0.3717")
        answer[day] = (str(close), str(close + Decimal("1.2345")), "1", "0.4125" if i % 63 == 0 else "0")
    result = backfill(s, fake(answer), Clock(T0), tracked=True)
    assert (result.result, result.rows_added, result.basis_added) == ("success", len(days), len(days)), result
    per_row = [bytes_a_row_in_an_empty_copy(s, table, len(days)) for table in MEASURED_TABLES]
    measured(f"MEASURED (PLAN-0003 T11, {len(days)} rows a table, an empty copy of the table with its indexes):"
             f" markets.observations {per_row[0]:.0f} bytes a row; markets.price_basis {per_row[1]:.0f} bytes a row")
    assert all(40 < size < 600 for size in per_row), f"bytes a row {per_row}: not a believable measurement"
