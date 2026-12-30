"""In which state each main question of an Overview ends, and what of it the public log says (the run 52735946263 of 2026-12-30:
nine main questions, refused with no_answer, and the log did not say how many of them had which answer). Made-up answers
through the real check and the workflow's own commands; no model, no web, no network."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from ingest.research import check, findings, gaps, joined, roles, rounds, session, store
from tests import research_answers as a
from tests.test_research_doubts import doubt, reviewed
from tests.test_research_general_rules import marked
from tests.test_research_report import edited, ready  # noqa: F401 — `ready` is a fixture
from tests.test_research_rounds import LOCAL, REQUEST, folder, said, searched, statement, write  # noqa: F401 — `folder` is a fixture

SEARCHES = ("deposit fund size", "deposit fund assets", LOCAL)


def line(answered: int, no_figure: int = 0, not_found: int = 0, still_open: int = 0) -> str:
    """The log's words, written out here: a change of them is seen."""
    return (f"main questions {answered + no_figure + not_found + still_open}: with their answer {answered}, with statements but no figure of today with its date {no_figure}, "
            f"searched and not found {not_found}, open {still_open}")


def about(q: str, value: str = "250 billion lari", date: str | None = "December 2025", applies: str = "now", **more: Any) -> dict[str, Any]:
    return statement(q, "Total assets were 250 billion lari.", 3, a.Q_FIGURE, figure={"value": value, "date": date, "applies": applies}, **more)


def answers(folder: Path, given: dict[str, list[dict[str, Any]]], searched_for: tuple[str, ...] = ()) -> None:  # noqa: F811
    """The first round: each question has the statements of `given`, a plain one when it is not named there."""
    for name in roles.READING:
        ids = rounds.given(folder)[name]
        named = [{"question": q, "searches": list(SEARCHES)} for q in ids if q in searched_for]
        if named:
            searched(folder, name, *SEARCHES)
        write(folder, name, said(*(s for q in ids for s in given.get(q, [statement(q)])), open=named))


def states(folder: Path) -> dict[str, int]:  # noqa: F811
    found = rounds.found_so_far(folder)
    sessions = [gaps.Session(ids, found.named[name], rounds.shown.queries(folder, name)) for name, ids in rounds.given(folder).items()]
    return gaps.main_states(rounds.the_plan(folder).questions, found.statements, sessions, "Georgia")


# ── the states ─────────────────────────────────────────────────────────────────────────────────────────────────────
FINE = {"value": "1,500 lari", "date": None, "applies": "now"}


@pytest.mark.parametrize(("asks_figure", "given", "is_searched", "state"), [
    (False, [statement("q1")], False, gaps.ANSWERED),
    (True, [about("q1")], False, gaps.ANSWERED),
    (True, [statement("q1", "A fine is up to 1,500 lari.", quoted=a.Q_FINE, level="law", figure=FINE)], False, gaps.ANSWERED),  # the law in force
    (True, [statement("q1")], False, gaps.NO_FIGURE),  # words about it
    (True, [statement("q1")] * 5, True, gaps.NO_FIGURE),  # however many, and however often it was searched
    (True, [about("q1", date=None)], False, gaps.NO_FIGURE),  # the figure, without its date
    (True, [about("q1", date="December 2019")], False, gaps.NO_FIGURE),  # a date no document holds: the check takes it away
    (True, [about("q1", value="999 billion lari")], False, gaps.NO_FIGURE),  # a figure that does not stand in the quotation: the same
    (True, [about("q1", applies="later")], False, gaps.NO_FIGURE),
    (True, [], True, gaps.NOT_FOUND), (False, [], True, gaps.NOT_FOUND),
    (True, [], False, gaps.OPEN), (False, [], False, gaps.OPEN),
    (False, [statement("q1", "The Bank supervises 4321 banks.")], False, gaps.OPEN),  # its only statement was left out
])
def test_every_state_a_main_question_can_be_in(folder: Path, asks_figure: bool, given: list[dict[str, Any]], is_searched: bool, state: str) -> None:  # noqa: F811
    if asks_figure:
        marked(folder, "q1")
    answers(folder, {"q1": given}, ("q1",) if is_searched else ())
    assert states(folder) == {**dict.fromkeys(gaps.STATES, 0), gaps.ANSWERED: 7, state: 8 if state == gaps.ANSWERED else 1}


def test_only_main_questions_are_counted_each_once(folder: Path) -> None:  # noqa: F811
    marked(folder, "q2", "q9")
    answers(folder, {"q3": [], "q4": [], "q9": [], "q10": []}, ("q3",))
    assert list(states(folder).values()) == [5, 1, 1, 1]


# ── the log ────────────────────────────────────────────────────────────────────────────────────────────────────────
def log(folder: Path, step: str, capsys: pytest.CaptureFixture[str]) -> tuple[int, list[str]]:  # noqa: F811
    capsys.readouterr()
    code = session.main(["draft", step, str(folder)])
    return code, [x.removeprefix("research: ") for x in capsys.readouterr().out.splitlines()]


@pytest.fixture
def outputs(folder: Path, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    monkeypatch.setenv("GITHUB_OUTPUT", str(folder / "output"))


@pytest.mark.usefixtures("outputs")
def test_the_log_says_it_when_the_report_goes_on_and_after_the_doubts_again(folder: Path, capsys: pytest.CaptureFixture[str]) -> None:  # noqa: F811
    marked(folder, "q2")
    answers(folder, {"q3": [], "q5": []}, ("q3",))
    code, said_ = log(folder, "reviewers", capsys)
    assert code == 0 and said_[0] == line(5, 1, 1, 1)
    [only] = [s["id"] for s in rounds.found_so_far(folder).statements if s["question"] == "q4"]
    reviewed(folder, doubt(only))
    code, said_ = log(folder, "editor", capsys)
    assert code == 0 and [x for x in said_ if x.startswith("main questions")] == [line(4, 1, 1, 2)]  # the doubt took the only answer of q4


@pytest.mark.usefixtures("outputs")
@pytest.mark.parametrize(("wrong", "reason"), [(0, "no_answer"), (40, "too_many_failed")])
def test_the_log_says_it_when_the_check_refuses(folder: Path, capsys: pytest.CaptureFixture[str], wrong: int, reason: str) -> None:  # noqa: F811
    answers(folder, {"q1": [], "q2": [], "q3": [], "q4": [], "q5": [], "q9": [statement("q9", "The Bank supervises 4321 banks.")] * wrong}, ("q3",))
    code, said_ = log(folder, "reviewers", capsys)
    assert code == 1 and said_[1] == line(3, 0, 1, 4) and said_[-1] == f"the draft did not pass the check ({reason})"


def test_the_log_says_it_when_the_doubts_take_too_much(folder: Path, capsys: pytest.CaptureFixture[str]) -> None:  # noqa: F811
    answers(folder, {q: [] for q in ("q1", "q2", "q3", "q5")})
    [only] = [s["id"] for s in rounds.found_so_far(folder).statements if s["question"] == "q4"]
    reviewed(folder, doubt(only))
    code, said_ = log(folder, "editor", capsys)
    assert code == 1 and line(3, 0, 0, 5) in said_ and said_[-1] == "the draft did not pass the check (no_answer)"


def test_the_machine_that_stores_says_it_too(ready: Path) -> None:  # noqa: F811
    """Its own count, from the sealed result; with the searches of the sessions, or a question looked for would be told as open."""
    write(ready, "reading-3", said(*(statement(q) for q in ("q6", "q9", "q15")), open=[{"question": "q3", "searches": list(SEARCHES)}]))
    searched(ready, "reading-3", *SEARCHES)
    reviewed(ready)
    write(ready, roles.EDITOR, edited())
    result = joined.join(ready, REQUEST, "77")
    row = store.judge(result, REQUEST, "77")
    assert row.status == "ok" and row.log[0] == line(7, 0, 1, 0)
    for name in ("reading-1", "reading-2", "reading-4", "reading-5"):
        result["answers"][name]["statements"] = result["answers"][name]["statements"][-1:]
    row = store.judge(result, REQUEST, "77")
    assert (row.status, row.reason) == ("refused", "no_answer") and line(1, 0, 1, 6) in row.log


def test_a_report_without_a_research_plan_has_no_such_line() -> None:
    assert check.main_questions(check.Report(check.Request("overview"), [])) == []
    assert not any("main questions" in x for x in check.counted(check.Report(check.Request("overview"), [])))
    assert findings.Found(check.Request("overview"), []).main_states == {}
