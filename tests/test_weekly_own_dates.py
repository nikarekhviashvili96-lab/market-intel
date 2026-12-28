"""The Weekly over the owner's own dates (PLAN-0011, deviation of 2026-12-28; SPEC-0020 REQ-2009): the period and its
figures, the job's own check of the stored dates, the letter's words, and that a Saturday start stays as it was.
The site's side is in web/tests/newsletter-generate.test.ts."""

from __future__ import annotations

import datetime as dt
import json
import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from ingest import newsletter, weekly, weekly_candidates, weekly_guard
from ingest import weekly_facts as W
from ingest import weekly_schedule
from tests import weekly_run as week
from tests.newsletter_run import give_inputs
from tests.test_weekly_facts import by_id, inputs
from tests.test_weekly_run import Database, Steps, db, public_log, steps  # noqa: F401 — the run's fixtures
from tests.weekly_run import answer

D = dt.date
ID = str(uuid.UUID(int=9))
NOW = dt.datetime(2026, 12, 28, 12, tzinfo=dt.UTC)


def funds(*points: tuple[D, float], **over: list[tuple[D, float]]) -> dict[str, list[tuple[D, float]]]:
    return {**{sid: list(points) for sid in W.FUNDS}, **over}


def built(first: D, last: D, history: dict[str, list[tuple[D, float]]]) -> dict[str, Any]:
    return W.build(inputs(week=W.OwnDates(first, last), history=history))


# ── the period ─────────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("first, last, right", [
    (D(2026, 12, 3), D(2026, 12, 5), True), (D(2026, 12, 3), D(2026, 12, 4), False),
    (D(2026, 12, 1), D(2026, 12, 31), True), (D(2026, 11, 30), D(2026, 12, 31), False),
    (D(2026, 12, 18), D(2026, 12, 3), False),
])
def test_a_period_is_3_to_31_days(first: D, last: D, right: bool) -> None:
    if right:
        assert W.OwnDates(first, last).last == last
    else:
        with pytest.raises(ValueError):
            W.OwnDates(first, last)


def test_a_period_across_two_weeks() -> None:
    """Wednesday 9 to Tuesday 15 December: from Tuesday's close to Tuesday's, and the news of exactly these days."""
    period = W.OwnDates(D(2026, 12, 9), D(2026, 12, 15))
    assert (period.start, period.end) == (dt.datetime(2026, 12, 9, tzinfo=dt.UTC), dt.datetime(2026, 12, 16, tzinfo=dt.UTC))
    assert (period.title, period.text) == ("Letter — December 9 – 15, 2026", "December 9 – 15, 2026")
    facts = built(period.first, period.last, funds(
        (D(2026, 12, 7), 50.0), (D(2026, 12, 8), 100.0), (D(2026, 12, 9), 90.0), (D(2026, 12, 11), 95.0),
        (D(2026, 12, 15), 110.0), (D(2026, 12, 16), 500.0)))
    spy = by_id(facts, "SPY")
    assert (spy["before"]["date"], spy["date"], spy["move"]["text"]) == ("2026-12-08", "2026-12-15", "+10.00%")
    assert (spy["low"]["date"], spy["high"]["date"]) == ("2026-12-09", "2026-12-15")
    assert (facts["from"], facts["to"], facts["period_text"]) == ("2026-12-09", "2026-12-15", "December 9 – 15, 2026")
    assert "week" not in facts and "week" not in spy


def test_a_period_across_new_year() -> None:
    period = W.OwnDates(D(2026, 12, 29), D(2027, 1, 6))
    assert period.title == "Letter — December 29, 2026 – January 6, 2027"
    spy = by_id(built(period.first, period.last, funds((D(2026, 12, 28), 200.0), (D(2026, 12, 31), 190.0),
                                                       (D(2027, 1, 6), 204.0))), "SPY")
    assert (spy["before"]["date"], spy["date"], spy["move"]["text"]) == ("2026-12-28", "2027-01-06", "+2.00%")


def test_a_closed_market_day_at_each_end() -> None:
    """Friday 25 December 2026 to Friday 1 January 2027, both closed: from the 24th's close to the 31st's."""
    history = funds((D(2026, 12, 23), 90.0), (D(2026, 12, 24), 100.0), (D(2026, 12, 28), 101.0), (D(2026, 12, 31), 103.0),
                    (D(2027, 1, 4), 999.0))
    given = inputs(week=W.OwnDates(D(2026, 12, 25), D(2027, 1, 1)), history=history)
    assert W.closes_are_stored(given)
    facts = W.build(given)
    spy = by_id(facts, "SPY")
    assert (spy["before"]["date"], spy["date"], spy["move"]["text"]) == ("2026-12-24", "2026-12-31", "+3.00%")


def test_the_last_day_is_not_later_than_the_last_stored_close() -> None:
    def stored(last: D) -> bool:
        return W.closes_are_stored(inputs(week=W.OwnDates(D(2026, 12, 9), last), history=funds((D(2026, 12, 15), 1.0))))
    assert stored(D(2026, 12, 15)) and not stored(D(2026, 12, 16))
    assert not W.closes_are_stored(inputs(week=W.OwnDates(D(2026, 12, 9), D(2026, 12, 15)), history={}))


def test_what_is_missing_is_said_without_the_word_week() -> None:
    facts = built(D(2026, 12, 9), D(2026, 12, 15), funds(
        (D(2026, 12, 8), 1.0), (D(2026, 12, 15), 2.0), QQQ=[(D(2026, 12, 8), 1.0)], IWM=[(D(2026, 12, 15), 1.0)]))
    lines = [*facts["not_in_this_issue"], *W.left_out(facts, 0), *W.left_out({**facts, "series": []}, 1)]
    assert "QQQ: no value is stored for the period's last trading day." in lines
    assert "IWM: no value is stored for the last trading day before the period." in lines
    assert W.OWN_NO_POSTS in lines and W.OWN_NO_FUNDS in lines and not [t for t in lines if "week" in t]


# ── the job checks the stored dates again ──────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("origin, first, last, why", [
    ("generated", D(2026, 12, 18), D(2026, 12, 3), "the stored dates are not a period of 3 to 31 days"),
    ("generated", D(2026, 12, 3), D(2026, 12, 4), "the stored dates are not a period of 3 to 31 days"),
    ("generated", D(2026, 11, 1), D(2026, 12, 2), "the stored dates are not a period of 3 to 31 days"),
    ("generated", D(2026, 12, 20), D(2026, 12, 29), "the last day of the period has not come yet"),
    ("scheduled", D(2026, 12, 3), D(2026, 12, 16), "the stored request does not agree with the inputs"),
])
def test_wrong_stored_dates_stop_the_run(origin: str, first: D, last: D, why: str) -> None:
    with pytest.raises(newsletter.Stop, match=why):
        weekly._stored_period(origin, first, last, NOW)


def test_dates_that_are_a_finished_week_are_that_week() -> None:
    assert weekly._stored_period("generated", D(2026, 12, 19), D(2026, 12, 25), NOW) == W.Week(D(2026, 12, 25))
    on_friday = dt.datetime(2026, 12, 25, 23, tzinfo=dt.UTC)  # not over: the dates, with their own title
    assert weekly._stored_period("generated", D(2026, 12, 19), D(2026, 12, 25), on_friday).title == "Letter — December 19 – 25, 2026"


@pytest.fixture
def own(db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch) -> Steps:  # noqa: F811
    """A start of the site for 15 to 18 December: the made-up week's closes end on the 18th."""
    give_inputs(monkeypatch, "weekly", "generated", "", ID)
    db.stored = ("weekly", "generated", D(2026, 12, 15), D(2026, 12, 18), [], [], False)
    return steps


def own_answer() -> dict[str, Any]:
    out = answer()
    out["market"] = [
        {"text": "From December 15 to 18 S&P 500 (SPY) rose 3.76% to 727.39, after a low on December 15.", "cause_id": None},
        {"text": "Shares fell early in the period because chip makers warned, according to Reuters.",
         "cause_id": week.HEADLINE.id}]
    return out


def test_a_letter_over_own_dates(db: Database, own: Steps, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    asked: list[Any] = []
    load = weekly.load_items
    monkeypatch.setattr(weekly, "load_items", lambda conn, period: asked.append((period.start, period.end)) or load(conn, period))
    assert own.prepare() == 0
    assert asked == [(dt.datetime(2026, 12, 15, tzinfo=dt.UTC), dt.datetime(2026, 12, 19, tzinfo=dt.UTC))]
    index = json.loads((own.folder / "index.json").read_text(encoding="utf-8"))
    assert index["period"] == "December 15 – 18, 2026" and "week" not in index
    assert (own.tmp / "output").read_text(encoding="utf-8") == "own_dates=true\n"
    assert own.guard(own_answer()) == 0
    [issue] = db.issues
    assert (issue["origin"], issue["status"], issue["title"]) == ("generated", "ok", "Letter — December 15 – 18, 2026")
    assert (issue["start"], issue["end"], issue["request"]) == (D(2026, 12, 15), D(2026, 12, 18), ID)
    assert "week" not in issue["title"].lower() and issue["body"]["week"] == "December 15 – 18, 2026"
    assert db.requests == []


def test_closes_that_are_not_stored_up_to_the_last_day_stop_the_run(db: Database, own: Steps) -> None:  # noqa: F811
    db.stored = ("weekly", "generated", D(2026, 12, 15), D(2026, 12, 19), [], [], False)
    assert own.prepare() == 1 and weekly_candidates.SQL_ITEMS not in db.asked
    assert db.issues[0]["reason"] == f"The run stopped before the writer: {weekly.NOT_STORED}"


@pytest.mark.parametrize("change, rules", [
    (lambda a: a["market"][1].update(text="Shares fell early in the week, according to Reuters."), ["not a week"]),
    (lambda a: a["ai"][0].update(opening="Mistral opened a new model this week."), ["not a week"]),
    (lambda a: a["ai"][0].update(opening="Mistral opened a new model after a week of tests."), []),
    (lambda a: a["market"][0].update(text="The fund rose from December 15 to 17."), ["dates"]),  # 17 is no day of the facts
    (lambda a: a["market"][0].update(text="The fund rose from December 13 to 18."), ["dates"]),
])
def test_the_letter_names_the_real_dates_and_never_calls_them_a_week(change: Callable[[dict[str, Any]], Any], rules: list[str]) -> None:
    given = inputs(week=W.OwnDates(D(2026, 12, 15), D(2026, 12, 18)), history=week.FACTS_INPUT.history)
    kind = weekly_guard.Weekly(W.build(given), week.CHOSEN.causes)
    bad = own_answer()
    change(bad)
    first = weekly_guard.judge([bad], week.READINGS, kind)
    assert first.verdict.rules == rules
    if rules == ["not a week"]:  # one retry, then refused: such a letter is never stored as good
        assert first.decision == "retry" and weekly_guard.judge([bad, bad], week.READINGS, kind).decision == "refused"


# ── the Saturday run is unchanged ──────────────────────────────────────────────────────────────────────────────────
def test_the_saturday_run_is_unchanged(db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """A scheduled start stores the week's request, writes the same files, asks for no second instruction, and may call
    its week a week; and a letter over own dates never answers the question 'is this week's letter written?'."""
    assert steps.prepare() == 0
    assert db.requests == [("weekly", "scheduled", D(2026, 12, 12), D(2026, 12, 18))]
    assert not (steps.tmp / "output").exists(), "nothing asks for the second instructions"
    index = json.loads((steps.folder / "index.json").read_text(encoding="utf-8"))
    assert list(index) == ["week", "parts", "facts", "causes", "posts", "files"]
    assert {"week", "week_text"} < set(week.FACTS) and "period_text" not in week.FACTS
    assert steps.guard(answer()) == 0 and db.issues[0]["title"] == "Weekly letter — Saturday, December 19, 2026"
    asked: list[Any] = []
    monkeypatch.setattr(weekly_schedule.schedule, "_exists_in_database", lambda start: asked.append(start) or False)
    start = weekly_schedule.read_start({"EVENT_NAME": "schedule"}, dt.datetime(2026, 12, 19, 7, 30, tzinfo=dt.UTC))
    weekly_schedule._exists_in_database(start)
    assert [(s.kind, s.origin, s.period) for s in asked] == [("weekly", "scheduled", (D(2026, 12, 12), D(2026, 12, 18)))]
    # a run of own dates carries no date in its name and is a `generated` one: it is in no Saturday run's way
    run = {"id": 1, "run_number": 1, "status": "in_progress", "display_title": "newsletter weekly generated"}
    assert weekly_schedule.should_write("scheduled", friday=D(2026, 12, 18), exists=False, runs=[run], own_id=2, own_number=2)


def test_the_second_instructions_name_what_the_writer_is_given() -> None:
    text = Path(weekly.__file__).with_name("weekly_own_dates.md").read_text(encoding="utf-8")
    for name in ("`period`", "`move`", "`week`", "`market`", "`ai`", "3 to 31"):
        assert name in text, name
