"""SPEC-0020 REQ-2003, REQ-2008 (AC-2002, AC-2007, AC-2013): the Weekly letter's facts. The week is a synthetic one:
its three SPY closes come from the trial text and were not checked against the database. No database: a stand-in
connection answers the module's own queries."""

from __future__ import annotations

import ast
import datetime as dt
import json
from pathlib import Path
from typing import Any

import pytest

from ingest import digest_facts as D
from ingest import weekly_facts as W

FRIDAY = dt.date(2026, 12, 18)
BEFORE = dt.date(2026, 12, 11)
DAYS = [dt.date(2026, 12, d) for d in (14, 15, 16, 17, 18)]
NAMES = {"SPY": "S&P 500 (SPY)", "VIXCLS": "VIX", "DGS2": "US 2-Year Treasury Yield",
         "DGS10": "US 10-Year Treasury Yield", "UNRATE": "US Unemployment Rate"}


def closes(before: float, *week: float) -> list[D.Point]:
    return [(BEFORE, before), *zip(DAYS, week)]


def history(**over: list[D.Point]) -> dict[str, list[D.Point]]:
    base = {sid: closes(100, 101, 102, 103, 104, 105) for sid in W.FUNDS}
    base["SPY"] = closes(705.29, 701.00, 688.57, 700.10, 715.00, 727.39)
    base["VIXCLS"] = closes(18.20, 19.00, 21.50, 20.00, 18.00, 17.00)
    base["DGS2"] = closes(3.60, 3.60, 3.61, 3.60, 3.58, 3.59)
    base["DGS10"] = closes(4.20, 4.22, 4.25, 4.24, 4.28, 4.31)
    base["DGS30"] = closes(4.80, 4.80, 4.80, 4.80, 4.80, 4.80)
    return {**base, **over}


def inputs(**over: Any) -> W.Inputs:
    base: dict[str, Any] = dict(week=W.Week(FRIDAY), registry={s: W.Registered(NAMES.get(s, s), "FRED", f"https://f.test/{s}")
                                                             for s in W.READ_SERIES},
                                history=history(), released={})
    return W.Inputs(**{**base, **over})


def by_id(facts: dict[str, Any], sid: str) -> dict[str, Any]:
    return next(s for s in facts["series"] if s["id"] == sid)


# ---------------------------------------------------------------- the week

def test_a_week_is_named_by_its_friday() -> None:
    week = W.Week(FRIDAY)
    assert week.title == "Weekly letter — Saturday, December 19, 2026"
    assert week.text == "December 12 – 18, 2026"
    assert (week.start, week.end) == (dt.datetime(2026, 12, 12, tzinfo=dt.UTC), dt.datetime(2026, 12, 19, tzinfo=dt.UTC))
    assert W.Week(dt.date(2027, 1, 1)).text == "December 26, 2026 – January 1, 2027"
    assert W.Week(dt.date(2026, 12, 4)).text == "November 28 – December 4, 2026"
    with pytest.raises(ValueError):
        W.Week(dt.date(2026, 12, 17))


@pytest.mark.parametrize("now, friday", [
    (dt.datetime(2026, 12, 19, 5, 30, tzinfo=dt.UTC), FRIDAY),  # the slot
    (dt.datetime(2026, 12, 18, 23, 59, tzinfo=dt.UTC), BEFORE),  # Friday is not over
    (dt.datetime(2026, 12, 25, 12, 0, tzinfo=dt.UTC), FRIDAY),
])
def test_the_last_finished_week(now: dt.datetime, friday: dt.date) -> None:
    assert W.last_finished_week(now) == W.Week(friday)


def _until(last: dt.date, friday: dt.date) -> W.Inputs:
    """A week in which every fund closed on each weekday up to one day."""
    days = [friday - dt.timedelta(days=n) for n in range(4, -1, -1)]
    points = [(friday - dt.timedelta(days=7), 100.0), *((d, 101.0) for d in days if d <= last)]
    return inputs(week=W.Week(friday), history={sid: points for sid in W.FUNDS})


def test_a_week_whose_friday_closes_are_not_stored_is_not_finished() -> None:
    """REQ-2003: finished once that Friday's closes are stored, whatever the clock says."""
    assert W.closes_are_stored(_until(FRIDAY, FRIDAY))
    assert not W.closes_are_stored(_until(dt.date(2026, 12, 17), FRIDAY))
    one = _until(dt.date(2026, 12, 17), FRIDAY)
    one.history["SPY"] = [*one.history["SPY"], (FRIDAY, 102.0)]
    assert W.closes_are_stored(one)  # the market was open and its day is there; the others are named as missing


@pytest.mark.parametrize("friday", [dt.date(2026, 12, 25), dt.date(2027, 1, 1), dt.date(2027, 3, 26)])
def test_a_holiday_friday_needs_the_last_trading_days_closes(friday: dt.date) -> None:
    thursday = friday - dt.timedelta(days=1)
    assert W.closes_are_stored(_until(thursday, friday))
    assert not W.closes_are_stored(_until(thursday - dt.timedelta(days=1), friday))
    assert by_id(W.build(_until(thursday, friday)), "SPY")["date"] == thursday.isoformat()


def test_a_week_without_any_close_is_a_thin_week_and_not_an_unfinished_one() -> None:
    assert W.closes_are_stored(inputs(history={}))  # AC-2007: the letter is then written from the posts alone
    assert W.closes_are_stored(inputs(history={sid: [(BEFORE, 100.0)] for sid in W.FUNDS}))


# ---------------------------------------------------------------- the figures (AC-2002)

def test_a_funds_week_its_low_and_the_move_from_it() -> None:
    spy = by_id(W.build(inputs()), "SPY")
    assert spy["level_text"] == D.fmt_level("pct", 727.39) == "727.39"
    assert (spy["date"], spy["before"]) == ("2026-12-18", {"date": "2026-12-11", "date_text": "December 11",
                                                          "level_text": "705.29"})
    assert spy["week"]["text"] == D.fmt_move("pct", 727.39, 705.29)[1] == "+3.13%"
    assert spy["week"]["abs_text"] == "3.13%"
    assert spy["low"] == {"date": "2026-12-15", "date_text": "December 15", "level_text": "688.57"}
    assert spy["high"]["date"] == "2026-12-18"
    assert spy["from_low"]["text"] == "+5.64%"


def test_vix_in_points_yields_and_the_spread_in_basis_points() -> None:
    facts = W.build(inputs())
    assert by_id(facts, "VIXCLS")["week"]["text"] == "-1.20"
    assert by_id(facts, "DGS10")["level_text"] == "4.31%" and by_id(facts, "DGS10")["week"]["text"] == "+11 bp"
    spread = by_id(facts, "2s10s")
    assert (spread["level_text"], spread["week"]["text"]) == ("72 bp", "+12 bp")
    assert "low" not in by_id(facts, "DGS10")  # the week's range is the funds' only


def test_a_friday_without_a_close_uses_the_last_one_before_it() -> None:
    short = {sid: points[:-1] for sid, points in history().items()}
    spy = by_id(W.build(inputs(history=short)), "SPY")
    assert (spy["date"], spy["date_text"], spy["level_text"]) == ("2026-12-17", "December 17", "715.00")


def test_a_value_after_the_week_is_never_used() -> None:
    late = history(SPY=[*history()["SPY"], (dt.date(2026, 12, 21), 500.0)])
    assert by_id(W.build(inputs(history=late)), "SPY")["level_text"] == "727.39"


def test_a_series_without_the_last_days_value_is_named_and_not_given() -> None:
    facts = W.build(inputs(history=history(VIXCLS=history()["VIXCLS"][:-1])))
    assert all(s["id"] != "VIXCLS" for s in facts["series"])
    assert facts["not_in_this_issue"] == ["VIX: no value is stored for the week's last trading day."]


def test_a_series_without_the_value_before_the_week_is_named_and_not_given() -> None:
    """An older close would make the move longer than a week."""
    points = [(BEFORE - dt.timedelta(days=9), 90.0), *history()["GLD"][1:]]
    facts = W.build(inputs(history=history(GLD=points)))
    assert all(s["id"] != "GLD" for s in facts["series"])
    assert facts["not_in_this_issue"] == ["GLD: no value is stored for the last trading day of the week before."]


def test_the_spread_needs_both_yields_of_the_day() -> None:
    facts = W.build(inputs(history=history(DGS2=history()["DGS2"][:-1])))
    assert {s["id"] for s in facts["series"]}.isdisjoint({"DGS2", "2s10s"})
    assert len(facts["not_in_this_issue"]) == 2


def test_lowest_and_highest_close_since() -> None:
    old = [(dt.date(2026, 9, 1), 600.0), (dt.date(2026, 10, 1), 688.57), (dt.date(2026, 10, 2), 720.0)]
    spy = by_id(W.build(inputs(history=history(SPY=[*old, *history()["SPY"]]))), "SPY")
    assert spy["lowest_since_text"] == "lowest close since October 1, 2026"
    assert spy["highest_since_text"] == "highest close since at least September 1, 2026"  # the stored history's start
    near = [(dt.date(2026, 12, 8), 680.0), (dt.date(2026, 12, 9), 800.0)]
    spy = by_id(W.build(inputs(history=history(SPY=[*near, *history()["SPY"]]))), "SPY")
    assert "lowest_since_text" not in spy and "highest_since_text" not in spy  # days ago says nothing


# ---------------------------------------------------------------- releases

def test_a_release_of_the_week_is_written_as_the_digest_writes_it() -> None:
    points = [(dt.date(2026, 10, 1), 4.4), (dt.date(2026, 11, 1), 4.5)]
    day = dt.date(2026, 12, 16)
    inp = inputs(history=history(UNRATE=points), released={"UNRATE": day})
    [release] = W.build(inp)["releases"]
    expected = D.release_facts("UNRATE", "level", points, "US Unemployment Rate")
    assert expected is not None and expected.items() <= release.items()
    assert (release["source"], release["date"], release["date_text"]) == ("FRED", "2026-12-16", "December 16")
    assert W.release_links(inp) == {release["cite"]: "https://f.test/UNRATE"}
    assert "https://" not in json.dumps(W.build(inp))  # an address is never the writer's


def test_no_release_without_one_and_the_fed_funds_drift_is_none() -> None:
    drift = [(dt.date(2026, 12, 10), 3.60), (dt.date(2026, 12, 17), 3.61)]
    day = dt.date(2026, 12, 18)
    assert W.build(inputs())["releases"] == []
    assert W.build(inputs(history=history(DFF=drift), released={"DFF": day}))["releases"] == []
    cut = [(dt.date(2026, 12, 10), 3.60), (dt.date(2026, 12, 16), 3.35), (dt.date(2026, 12, 17), 3.35)]
    [release] = W.build(inputs(history=history(DFF=cut), released={"DFF": day}))["releases"]
    assert (release["value_text"], release["previous_text"], release["change_text"]) == ("3.35%", "3.60%", "-25 bp")


# ---------------------------------------------------------------- thin weeks (AC-2007)

def test_thin_weeks() -> None:
    two = {sid: pts for sid, pts in history().items() if sid in ("SPY", "GLD")}
    facts = W.build(inputs(history=two))
    assert [s["id"] for s in facts["series"]] == ["SPY", "GLD"]
    assert W.left_out(facts, posts_read=1) == []
    assert W.left_out(facts, posts_read=0) == [W.NO_POSTS]
    empty = W.build(inputs(history={}))
    assert empty["series"] == [] and empty["not_in_this_issue"] == []  # the section's own line says it once
    assert W.left_out(empty, posts_read=2) == [W.NO_FUNDS]
    assert W.has_material(empty, posts_read=2) and W.has_material(facts, posts_read=0)
    assert not W.has_material(empty, posts_read=0)
    assert "week ahead" not in json.dumps([W.NO_FUNDS, W.NO_POSTS]).lower()


def test_yields_alone_are_no_market_section() -> None:
    rates = {sid: pts for sid, pts in history().items() if sid not in W.FUNDS}
    assert W.build(inputs(history=rates))["series"] == []


# ---------------------------------------------------------------- nothing of the portfolio (AC-2013)

HOLDINGS = ("NVDA", "VWRA.L", "Nvidia Corporation", "Vanguard FTSE All-World")


class Rows(list):
    def fetchall(self) -> list:
        return self


class Database:
    """Answers the module's queries, and holds holdings that only a query it must not make would show."""

    def __init__(self) -> None:
        self.asked: list[tuple[str, tuple]] = []

    def execute(self, sql: str, params: tuple) -> Rows:
        self.asked.append((sql, params))
        if "portfolio" in sql:
            return Rows([(h,) for h in HOLDINGS])
        if sql == W.SQL_REGISTRY:
            return Rows([(s, NAMES.get(s, s), "FRED", f"https://f.test/{s}") for s in params[0]])
        if sql == D.SQL_HISTORY:
            return Rows([(s, d, v) for s in params[0] for d, v in history().get(s, [])])
        if sql == W.SQL_MACRO:
            return Rows([("UNRATE", dt.date(2026, 10, 1), 4.4), ("UNRATE", dt.date(2026, 11, 1), 4.5)])
        assert sql == W.SQL_RELEASED
        return Rows([("UNRATE", dt.date(2026, 11, 1), dt.datetime(2026, 12, 16, 13, 31, tzinfo=dt.UTC)),
                     ("PAYEMS", dt.date(2026, 9, 1), dt.datetime(2026, 12, 16, 13, 31, tzinfo=dt.UTC))])


def test_read_inputs_asks_for_the_public_list_and_the_week_only() -> None:
    db = Database()
    inp = W.read_inputs(db, W.Week(FRIDAY))
    assert set(inp.history) >= {"SPY", "UNRATE"} and inp.released == {"UNRATE": dt.date(2026, 12, 16)}
    asked = {s for _, params in db.asked for p in params if isinstance(p, list) for s in p}
    assert asked <= {*D.SERIES, *D.MACRO}
    assert W.build(inp)["releases"][0]["value_text"] == "4.50%"


def test_nothing_of_the_portfolio_in_the_writers_files_and_no_holding_in_a_reason() -> None:
    db = Database()
    facts = W.build(W.read_inputs(db, W.Week(FRIDAY)))
    text = json.dumps([facts, W.NO_FUNDS, W.NO_POSTS, W.NO_VALUE, W.NO_VALUE_BEFORE], ensure_ascii=False)
    assert not [h for h in HOLDINGS if h in text]
    assert "portfolio" not in text.lower() and "benchmark" not in text.lower()


def test_portfolio_left_out() -> None:
    source = Path(W.__file__).read_text(encoding="utf-8")
    tree = ast.parse(source)
    prose = {id(n.body[0].value) for n in ast.walk(tree)
             if isinstance(n, (ast.Module, ast.FunctionDef, ast.ClassDef)) and ast.get_docstring(n)}
    texts = [n.value for n in ast.walk(tree) if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in prose]
    assert texts and not [t for t in texts if "portfolio" in t.lower()]
    assert "and not s.owner_only" in W.SQL_REGISTRY  # an owner-only series is not read even if one were listed
