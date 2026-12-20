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
from ingest.job import BasisRow, Sourced, run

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


def fake(answer: Answer, source: str = "yahoo", basis: bool = True, drop_basis: tuple[dt.date, ...] = ()):
    """A download that answers the asked window from `answer` and records what it was asked."""
    calls: list[tuple[dt.date, dt.date]] = []

    def fetch(start: dt.date, end: dt.date) -> Any:
        calls.append((start, end))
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
