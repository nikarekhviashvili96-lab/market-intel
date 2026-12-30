"""In which state each main question of an Overview ends, and what of it the public log says (the run 52735946263 of 2026-12-30:
nine main questions, refused with no_answer, and the log did not say how many of them had which answer). Made-up answers
through the real check and the workflow's own commands; no model, no web, no network."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from ingest.research import check, findings, gaps, joined, report, roles, rounds, session, store
from tests import research_answers as a
from tests.test_research_doubts import doubt, reviewed
from tests.test_research_general_rules import marked
from tests.test_research_never_lost import Run
from tests.test_research_plan import answer as plan_answer
from tests.test_research_report import edited, ready, sentence, text_block  # noqa: F401 — `ready` is a fixture
from tests.test_research_rounds import LOCAL, NOW, REQUEST, folder, said, searched, statement, write  # noqa: F401 — `folder` is a fixture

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
    [only] = [s["id"] for s in rounds.found_so_far(ready).statements if s["question"] == "q4"]
    reviewed(ready, doubt(only))
    row = store.judge(joined.join(ready, REQUEST, "77"), REQUEST, "77")
    assert row.status == "ok" and row.log[0] == line(6, 0, 1, 1)  # after the doubts, not before them
    for name in ("reading-1", "reading-2", "reading-4", "reading-5"):
        result["answers"][name]["statements"] = result["answers"][name]["statements"][-1:]
    row = store.judge(result, REQUEST, "77")
    assert (row.status, row.reason) == ("refused", "no_answer") and line(1, 0, 1, 6) in row.log


def test_a_report_without_a_research_plan_has_no_such_line() -> None:
    assert check.main_questions(check.Report(check.Request("overview"), [])) == []
    assert not any("main questions" in x for x in check.counted(check.Report(check.Request("overview"), [])))
    assert findings.Found(check.Request("overview"), []).main_states == {}


# ── what refuses a report, and what does not ───────────────────────────────────────────────────────────────────────
FIGURES = ("q1", "q2", "q3", "q4", "q5")
NO_FIGURE, NOWHERE = "no figure of today with its date was confirmed", "something was found, but nothing of it is in this report"


def test_five_of_nine_main_questions_with_statements_but_no_figure_are_a_report(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    """The whole path of a run with the numbers of 52735946263, and one way it may have gone: every question has a statement that
    held, five main ones not the figure they ask for. It was refused; now the reader gets it and sees what was not found."""
    given = plan_answer(19)
    given["questions"][8]["main"] = True
    for q in given["questions"][:5]:
        q["figure"] = "the size today"
    run = Run(tmp_path, monkeypatch, given)
    run.rounds(())
    assert [rounds.given(tmp_path)[name] for name in (*roles.AGAIN, roles.THIRD)] == [["q1", "q3", "q5"], ["q2", "q4"], ["q1", "q2", "q3"]]  # the figure is still asked for again
    code, row = run.end()
    assert code == 0 and (row.status, row.reason) == ("ok", None) and row.body is not None
    assert line(4, 5) in capsys.readouterr().out and row.log[0] == line(4, 5)
    titles = {q["id"]: q["title"] for q in rounds.the_plan(tmp_path).questions}
    assert row.body["not_covered"].startswith("Not covered: " + "; ".join(f"{titles[q]} ({NO_FIGURE}: the size today; {NOWHERE})" for q in FIGURES) + "; ")
    assert not {titles[q] for q in FIGURES} & {x["question"] for x in row.body["glance"]}
    assert row.body["record"]["counts"]["main_questions_answered"] == 4  # the record still says how many have their figure


@pytest.mark.parametrize(("without", "is_refused"), [(("q1", "q2", "q3", "q4"), False), (("q1", "q2", "q3", "q4", "q5"), True)])
def test_more_than_half_without_any_statement_is_still_refused(folder: Path, without: tuple[str, ...], is_refused: bool) -> None:  # noqa: F811
    """Half of the eight is shown though the other half has no figure; one more without a statement is not, searched for or not."""
    marked(folder, *(f"q{n}" for n in range(1, 9)))
    answers(folder, {q: [] for q in without}, ("q1", "q3"))
    if is_refused:
        with pytest.raises(check.Refused, match="no_answer"):
            rounds._final(folder)
    else:
        assert list(rounds._final(folder)[0].main_states.values()) == [0, 4, 2, 2]


def test_a_doubt_that_takes_the_only_statement_without_its_figure_counts(folder: Path) -> None:  # noqa: F811
    marked(folder, "q5")
    answers(folder, {q: [] for q in ("q1", "q2", "q3", "q4")})
    [only] = [s["id"] for s in rounds.found_so_far(folder).statements if s["question"] == "q5"]
    reviewed(folder)
    rounds.for_the_editor(folder)
    reviewed(folder, doubt(only))
    with pytest.raises(check.Refused, match="no_answer"):
        rounds.for_the_editor(folder)


def test_a_side_question_lifts_and_refuses_nothing(folder: Path) -> None:  # noqa: F811
    answers(folder, {q: [] for q in ("q1", "q2", "q3", "q4", "q9", "q10", "q11", "q12")})
    rounds._final(folder)
    answers(folder, {q: [] for q in FIGURES})
    with pytest.raises(check.Refused, match="no_answer"):
        rounds._final(folder)


def test_a_question_without_its_figure_still_goes_out_again(folder: Path) -> None:  # noqa: F811
    """The stricter rule of 2026-12-29 stays where it was made for, however often the figure was searched."""
    marked(folder, "q1")
    answers(folder, {}, ("q1",))
    assert rounds.second(folder, "Georgia", NOW) == {"again-1": ["q1"]}


def test_not_covered_tells_the_four_cases_apart(ready: Path) -> None:  # noqa: F811
    """Nothing found; statements without the figure; the figure without its date; and a question that asks for none."""
    marked(ready, "q2", "q3", "q4")
    answers(ready, {"q2": [], "q4": [about("q4", date=None)], "q5": []})
    reviewed(ready)
    write(ready, roles.EDITOR, edited())
    row = store.judge(joined.join(ready, REQUEST, "77"), REQUEST, "77")
    assert row.body is not None and row.body["not_covered"].startswith(
        f"Not covered: Matter 1 (the figure sought, with its date: the assets today); Matter 2 ({NO_FIGURE}: the assets today; {NOWHERE}); "
        f"Matter 3 (the date of the figure found; {NOWHERE}); Matter 4; Matter 0 ({NOWHERE}); ")


# ── what the reader is told of it ──────────────────────────────────────────────────────────────────────────────────
def told(ready: Path, glance: str | None, *blocks: dict[str, Any]) -> tuple[list[str], str]:  # noqa: F811
    """The answers "At a glance" and the line "Not covered", when the editor gives q1 this line, resting on s1."""
    lines = [] if glance is None else [{"question": "q1", "answer": glance, "rests_on": ["s1"]}]
    write(ready, roles.EDITOR, edited(*blocks, glance=lines))
    body = store.judge(joined.join(ready, REQUEST, "77"), REQUEST, "77").body
    assert body is not None
    return [x["answer"] for x in body["glance"]], body["not_covered"]


@pytest.mark.parametrize(("given", "said_of_it"), [
    (statement("q1", "Total assets were 250 billion lari.", 3, a.Q_FIGURE), NO_FIGURE + ": the assets today"),  # the text names an amount, its field none
    (about("q1", value="999 billion lari"), NO_FIGURE + ": the assets today"),  # the check emptied the field
    (about("q1", applies="later"), NO_FIGURE + ": the assets today"), (about("q1", date=None), "the date of the figure found")])
def test_without_todays_figure_no_line_at_a_glance_reads_as_if_it_were(ready: Path, given: dict[str, Any], said_of_it: str) -> None:  # noqa: F811
    marked(ready, "q1")
    answers(ready, {"q1": [given]})
    reviewed(ready)
    glance, not_covered = told(ready, "250 billion lari", text_block(sentence("Total assets were 250 billion lari.", "s1")))
    assert glance == [] and not_covered.startswith(f"Not covered: Matter 0 ({said_of_it}); ")  # its sentence stands in a section


def test_with_todays_figure_the_line_stands(ready: Path) -> None:  # noqa: F811
    marked(ready, "q1")
    answers(ready, {"q1": [about("q1")]})
    reviewed(ready)
    glance, not_covered = told(ready, "250 billion lari, December 2025")
    assert glance == ["250 billion lari, December 2025"] and "Matter 0" not in not_covered


def test_a_line_with_a_later_figure_alone_falls_when_todays_finds_no_room(ready: Path, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    marked(ready, "q1")
    answers(ready, {"q1": [statement("q1", "It rises to 1,500 lari.", quoted=a.Q_FINE, figure={"value": "1,500 lari", "date": None, "applies": "later"}), about("q1")]})
    reviewed(ready)
    assert told(ready, "1,500 lari")[0] == ["1,500 lari; the figure: 250 billion lari, December 2025"]
    monkeypatch.setattr(report, "MOST_ANSWER", 20)
    assert told(ready, "1,500 lari")[0] == []


def test_a_main_question_of_which_nothing_is_shown_is_named(ready: Path) -> None:  # noqa: F811
    """Its statement stands, its line fell and no section uses it: it stood nowhere. A side question is not named for it."""
    glance, not_covered = told(ready, "It is 4321 lari")
    assert glance == [] and f"Matter 0 ({NOWHERE}); " in not_covered and "Matter 9" not in not_covered
    for shown_by in ({"glance": "Up to 1,500 lari a day"}, {"glance": None, "block": text_block(sentence("The fine is up to 1,500 lari.", "s1"))}):
        _, not_covered = told(ready, shown_by["glance"], *([shown_by["block"]] if "block" in shown_by else []))
        assert "Matter 0" not in not_covered and f"Matter 1 ({NOWHERE})" in not_covered


# ── how many go out again ──────────────────────────────────────────────────────────────────────────────────────────
def test_with_more_than_three_open_the_third_round_takes_three_and_leaves_the_rest(folder: Path) -> None:  # noqa: F811
    """A record of what is, not a wish: the second round takes every open main question, the third the first three."""
    answers(folder, {f"q{n}": [] for n in range(1, 8)})
    second = rounds.second(folder, "Georgia", NOW)
    assert sorted(q for ids in second.values() for q in ids) == [f"q{n}" for n in range(1, 8)]
    for name in second:
        write(folder, name, said())
    assert rounds.third(folder, "Georgia", NOW) == ["q1", "q2", "q3"]


def test_a_main_question_searched_three_times_gets_no_third_round_though_its_figure_is_missing(folder: Path) -> None:  # noqa: F811
    marked(folder, "q3")
    answers(folder, {}, ("q3",))
    assert rounds.second(folder, "Georgia", NOW) == {"again-1": ["q3"]}
    write(folder, "again-1", said())
    assert rounds.third(folder, "Georgia", NOW) == []
