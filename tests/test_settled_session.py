"""A price-basis row (raw close, split ratio, dividend) is stored only for a date whose session has closed — so a run
during an open session writes nothing for today and a second run on a trading day writes 0 (found 2026-12-21: two
backfill runs an hour apart on a Monday morning stored three moving raw closes of that Monday).

The rule (ingest/prices.py `settled_through`) is a clock rule in UTC, with no call to the source. The stand-ins for
the database and for Yahoo are the ones of tests/test_basis_backfill.py; the clock is a fake one.
"""

from __future__ import annotations

import datetime as dt
from decimal import Decimal

import pytest

from ingest import __main__ as M
from ingest import prices
from ingest.fred import Observation, ParsedSeries
from ingest.job import BasisRow, Sourced, SourceError, _new_basis, count_text, run
from tests.test_basis_backfill import Answer, Database, yahoo
from tests.test_ingest_tickers import BasisConn, answered, basis

UTC = dt.timezone.utc
FRI, MON = dt.date(2026, 12, 18), dt.date(2026, 12, 21)  # a Friday and the Monday after it


def at(hour: int, minute: int = 0, day: dt.date = MON) -> dt.datetime:
    return dt.datetime(day.year, day.month, day.day, hour, minute, tzinfo=UTC)


# ---------------------------------------------------------------------------------------------- the clock rule


@pytest.mark.parametrize(
    "symbol, now, through",
    [
        # a US listing (no suffix): the regular session ends 21:00 UTC in winter; one hour more for the close to settle
        ("SPY", at(9), FRI + dt.timedelta(days=2)),  # Monday morning: Sunday is the last date that is over
        ("SPY", at(21, 59), MON - dt.timedelta(days=1)),
        ("SPY", at(22, 0), MON),
        ("SPY", at(22, 30), MON),  # the daily run: today's row is stored that evening
        ("SPY", at(23, 10), MON),  # its backup
        # in summer the US close is 20:00 UTC: the same clock time is an hour more careful, never less
        ("SPY", at(21, 0, dt.date(2026, 7, 6)), dt.date(2026, 7, 5)),
        ("SPY", at(22, 30, dt.date(2026, 7, 6)), dt.date(2026, 7, 6)),
        # London (.L): the session ends 16:30 UTC in winter
        ("VOD.L", at(9), MON - dt.timedelta(days=1)),
        ("VOD.L", at(17, 29), MON - dt.timedelta(days=1)),
        ("VOD.L", at(17, 30), MON),
        ("VOD.L", at(22, 30), MON),
        # any exchange the table does not know, an index, a currency pair, a coin: only a date that is over in UTC
        ("7203.T", at(23, 59), MON - dt.timedelta(days=1)),
        ("SAP.DE", at(22, 30), MON - dt.timedelta(days=1)),
        ("^GSPC", at(22, 30), MON - dt.timedelta(days=1)),
        ("EURUSD=X", at(22, 30), MON - dt.timedelta(days=1)),
        ("BTC-USD", at(22, 30), MON - dt.timedelta(days=1)),
        ("BRK-B", at(22, 30), MON - dt.timedelta(days=1)),  # not the plain US form: the careful default
        ("", at(22, 30), MON - dt.timedelta(days=1)),
    ],
)
def test_the_last_date_whose_session_has_closed(symbol: str, now: dt.datetime, through: dt.date) -> None:
    assert prices.settled_through(symbol, now) == through


def test_the_rule_reads_the_clock_in_utc_whatever_zone_it_is_given_in() -> None:
    tbilisi = dt.timezone(dt.timedelta(hours=4))
    assert prices.settled_through("SPY", dt.datetime(2026, 12, 22, 2, 30, tzinfo=tbilisi)) == MON  # 22:30 UTC Monday
    assert prices.settled_through("7203.T", dt.datetime(2026, 12, 22, 2, 30, tzinfo=tbilisi)) == FRI + dt.timedelta(2)
    with pytest.raises(ValueError):
        prices.settled_through("SPY", dt.datetime(2026, 12, 21, 22, 30))  # a clock without a zone is refused


# -------------------------------------------------------------------------------- one ticker's run (ingest/job.py)

OLD = dt.date(2025, 12, 1)  # stored history starts near the 13 months: a later run asks the recent window only
D1 = dt.date(2026, 12, 17)


class Clock:
    def __init__(self, start: dt.datetime) -> None:
        self.t = start

    def __call__(self) -> dt.datetime:
        self.t += dt.timedelta(seconds=1)
        return self.t


def fake(answer: Answer):
    calls: list[tuple[dt.date, dt.date]] = []

    def fetch(start: dt.date, end: dt.date) -> Sourced:
        calls.append((start, end))
        days = sorted(d for d in answer if start <= d <= end)
        series = ParsedSeries(tuple(Observation(d, Decimal(answer[d][0])) for d in days), ())
        return Sourced(series, "yahoo", tuple(BasisRow(d, *(Decimal(v) for v in answer[d][1:])) for d in days))

    fetch.calls = calls
    return fetch


def stored_basis(db: Database, day: dt.date) -> list[Decimal]:
    return [r[2] for r in db.basis if r[1] == day]


def test_a_run_during_the_open_session_stores_no_basis_row_for_today_and_a_later_run_stores_it_once() -> None:
    db = Database([("X.L", False)], set())
    morning: Answer = {OLD: ("90", "95", "1", "0"), D1: ("100", "101", "1", "0"), FRI: ("102", "103", "1", "0"),
                       MON: ("104", "105", "1", "0")}  # Monday's bar is the price so far
    first = run(db, fake(morning), Clock(at(9)), "X.L", basis_through=MON - dt.timedelta(days=1))
    assert (first.result, first.rows_added, first.basis_added) == ("success", 4, 3), first
    assert sorted(r[1] for r in db.basis) == [OLD, D1, FRI], "the earlier dates are stored as always"
    assert stored_basis(db, MON) == []

    # an hour later the price has moved: nothing for today, nothing again for the earlier dates
    later: Answer = {**morning, MON: ("104.5", "105.5", "1", "0")}
    second = run(db, fake(later), Clock(at(10)), "X.L", basis_through=MON - dt.timedelta(days=1))
    assert (second.result, second.basis_added, second.raw_changed) == ("success", 0, 0), second
    assert stored_basis(db, MON) == []
    # the adjusted close of the open day is still stored and follows the price, as before this rule (the charts and
    # Today show the latest price): the one row of this second run
    assert second.rows_added == 1 and [r[2] for r in db.obs if r[1] == MON] == [Decimal("104"), Decimal("104.5")]

    # after the close: one row, with the closing price; and a run after that writes nothing at all
    closed: Answer = {**morning, MON: ("106", "107", "1", "0")}
    third = run(db, fake(closed), Clock(at(17, 45)), "X.L", basis_through=MON)
    assert (third.result, third.basis_added, third.raw_changed) == ("success", 1, 0), third
    assert stored_basis(db, MON) == [Decimal("107")]
    fourth = run(db, fake(closed), Clock(at(22, 30)), "X.L", basis_through=MON)
    assert (fourth.result, fourth.rows_added, fourth.basis_added) == ("success", 0, 0), fourth


def test_a_bar_held_back_is_stored_by_the_next_days_run() -> None:
    """An exchange the table does not know: Monday's row waits for Tuesday's run, whose window still reaches it."""
    db = Database([("X.T", False)], set())
    answer: Answer = {OLD: ("90", "95", "1", "0"), FRI: ("102", "103", "1", "0"), MON: ("104", "105", "1", "0")}
    run(db, fake(answer), Clock(at(22, 30)), "X.T", basis_through=MON - dt.timedelta(days=1))
    assert stored_basis(db, MON) == []
    tuesday = MON + dt.timedelta(days=1)
    result = run(db, fake(answer), Clock(at(22, 30, tuesday)), "X.T", basis_through=MON)
    assert (result.result, result.rows_added, result.basis_added) == ("success", 0, 1), result
    assert stored_basis(db, MON) == [Decimal("105")]


def test_an_adjusted_close_without_a_raw_close_is_still_refused_on_a_date_that_has_closed() -> None:
    """Only the dates after `through` may come without a basis row; an answer that lacks one for a closed date stores
    nothing, as before (REQ-1514 c)."""
    start = FRI - dt.timedelta(days=30)
    rows, changed = _new_basis(BasisConn([]), "X", start, MON, answered(FRI, MON), (basis(FRI), basis(MON)), FRI)
    assert (rows, changed) == ([basis(FRI)], 0)
    with pytest.raises(SourceError) as info:
        _new_basis(BasisConn([]), "X", start, MON, answered(D1, FRI, MON), (basis(FRI), basis(MON)), FRI)
    assert "1 dates with an adjusted close but no raw close" in str(info.value)


def test_a_dividend_on_the_open_day_asks_for_the_full_history_only_when_its_row_is_stored() -> None:
    """ADR-0105 decision 4: the full download is stored in the same transaction as the row that carries the event. A
    held-back row must not start it — or every run of the open day would download the full history again."""
    db = Database([("X.L", False)], set())
    before: Answer = {OLD: ("90", "95", "1", "0"), FRI: ("102", "103", "1", "0")}
    run(db, fake(before), Clock(at(22, 30, FRI)), "X.L", basis_through=FRI)
    ex_day: Answer = {OLD: ("89.5", "95", "1", "0"), FRI: ("101.5", "103", "1", "0"), MON: ("104", "105", "1", "0.5")}
    open_fetch = fake(ex_day)
    held = run(db, open_fetch, Clock(at(9)), "X.L", basis_through=MON - dt.timedelta(days=1))
    assert (held.result, held.restated, held.basis_added, len(open_fetch.calls)) == ("success", False, 0, 1), held
    closed_fetch = fake(ex_day)
    stored = run(db, closed_fetch, Clock(at(17, 45)), "X.L", basis_through=MON)
    assert (stored.result, stored.restated, stored.basis_added, len(closed_fetch.calls)) == ("success", True, 1, 2)
    assert [r[4] for r in db.basis if r[1] == MON] == [Decimal("0.5")]
    assert [r[2] for r in db.obs if r[1] == OLD] == [Decimal("90"), Decimal("89.5")], "the restated close of the old date"


# ------------------------------------------------------------------- a changed raw close of a date already stored


def test_a_changed_old_raw_close_is_a_new_version_and_the_run_counts_it() -> None:
    """ADR-0105 decision 3: the raw close is compared exactly and a correction by the source is a new vintage — also
    for a date years back, also while today's row is held back. The run says how many; the run record too."""
    db = Database([("X.L", False)], set())
    answer: Answer = {OLD: ("90", "95.1234", "1", "0"), FRI: ("102", "103", "1", "0"), MON: ("104", "105", "1", "0")}
    first = run(db, fake(answer), Clock(at(9)), "X.L", full=True, basis_through=MON - dt.timedelta(days=1))
    assert (first.basis_added, first.raw_changed) == (2, 0), "a date stored for the first time is not a change"
    assert db.runs[-1][6] == count_text(2, 0)
    restated: Answer = {**answer, OLD: ("90", "95.1235", "1", "0")}  # the last stored digit
    second = run(db, fake(restated), Clock(at(10)), "X.L", full=True, basis_through=MON - dt.timedelta(days=1))
    assert (second.result, second.rows_added, second.basis_added, second.raw_changed) == ("success", 0, 1, 1), second
    assert stored_basis(db, OLD) == [Decimal("95.1234"), Decimal("95.1235")], "both versions are kept"
    assert db.runs[-1][6] == count_text(1, 0) + ", stored raw closes changed: 1", db.runs[-1]
    # a changed dividend or split ratio is a new version too, but not a changed raw close
    event: Answer = {**restated, FRI: ("102", "103", "1", "0.3")}
    third = run(db, fake(event), Clock(at(11)), "X.L", full=True, basis_through=MON - dt.timedelta(days=1))
    assert (third.basis_added, third.raw_changed) == (1, 0), third


def test_the_public_log_counts_changed_raw_closes_without_a_ticker_or_a_date() -> None:
    import uuid

    from ingest.job import RunResult

    def result(changed: int) -> RunResult:
        return RunResult(uuid.uuid4(), "success", 0, None, (FRI, MON), changed, 0, False, changed)

    assert M.raw_changed_line([("SPY", result(0)), ("SECRETCO", result(0))]) is None
    line = M.raw_changed_line([("SPY", result(0)), ("SECRETCO", result(1)), ("QQQ", result(2))])
    assert line is not None and line.startswith("raw closes changed on dates already stored: 3 in 2 price series")
    assert "SECRETCO" not in line and "QQQ" not in line and "2026" not in line


# ------------------------------------------------------------------- end to end: the backfill run twice on a Monday


def test_two_backfill_runs_during_open_sessions_write_nothing_for_today_and_each_close_is_stored_once(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """What happened on 2026-12-21, with a fake clock: `--basis-backfill` twice in the morning (UTC), then after the
    London close, then at the daily run's hour. USX stands for a US listing, LON.L for a London one."""
    db = Database([("LON.L", False), ("USX", False)], set())
    answers: dict[str, Answer] = {
        "LON.L": {OLD: ("9", "9.5", "1", "0"), FRI: ("10", "10.5", "1", "0"), MON: ("11", "11.5", "1", "0")},
        "USX": {OLD: ("90", "95", "1", "0"), FRI: ("100", "101", "1", "0")},  # no Monday bar before the US open
    }
    clock = {"now": at(9)}
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: db)
    monkeypatch.setattr(M, "utc_now", lambda: clock["now"])
    monkeypatch.setattr(M.prices, "YahooSource", yahoo(answers, []))

    def backfill(now: dt.datetime) -> list[tuple]:
        """One backfill at `now`; the price-basis rows it added."""
        clock["now"] = now
        before = len(db.basis)
        assert M.main(["--basis-backfill"]) == 0
        return [(r[0], r[1], r[2]) for r in db.basis[before:]]

    first = backfill(at(9))
    assert sorted((r[0], r[1]) for r in first) == [("LON.L", OLD), ("LON.L", FRI), ("USX", OLD), ("USX", FRI)], first

    answers["LON.L"][MON] = ("11.2", "11.7", "1", "0")  # London trades on
    answers["USX"][MON] = ("101", "102", "1", "0")  # … and the US session has a first price
    assert backfill(at(10)) == [], "the second run on a trading day writes no price-basis row"
    assert "LON.L: raw closes stored: 0, splits stored: 0" in capsys.readouterr().out

    answers["LON.L"][MON] = ("11.4", "11.9", "1", "0")  # the London close
    assert backfill(at(17, 45)) == [("LON.L", MON, Decimal("11.9"))], "after its close: one row; the US one waits"

    answers["USX"][MON] = ("103", "104", "1", "0")  # the US close, 21:00 UTC
    assert backfill(at(22, 30)) == [("USX", MON, Decimal("104"))], "the evening run stores today's US row"
    assert backfill(at(23, 10)) == [], "and the backup run after it writes nothing"
    assert len(db.basis) == 6 and len({(r[0], r[1]) for r in db.basis}) == 6, "one version of every date"
