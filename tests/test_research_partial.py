"""A report with most main questions open is shown as a partial one (the owner's order of 2026-12-30, about 17:30). Made-up runs from
the sessions' answers through the check, the review, the editor and the machine that stores; the page's part of the first one is
web/tests/fixtures/research-partial.json, which web/tests/research-partial.test.tsx shows. No model, no web, no network."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from ingest.research import check, joined, report, roles, rounds, session, store
from tests import research_answers as a
from tests.test_research_doubts import doubt, reviewed
from tests.test_research_general_rules import figure, marked
from tests.test_research_never_lost import Run
from tests.test_research_plan import answer as plan_answer
from tests.test_research_report import LISTS, sentence, text_block
from tests.test_research_rounds import REQUEST, folder, said, statement, write  # noqa: F401 — `folder` is a fixture

SAMPLE = Path(__file__).resolve().parents[1] / "web" / "tests" / "fixtures" / "research-partial.json"
MAIN = tuple(f"q{n}" for n in range(1, 10))


def text(ids: list[str], **more: Any) -> dict[str, Any]:
    """An editor's answer as short as what was found: a sentence and a section for each of these statements."""
    return {"in_short": [sentence("The Bank supervises commercial banks.", rests_on) for rests_on in ids], "glance": [],
            "sections": [{"heading": "Who supervises", "blocks": [text_block(*(sentence("The Bank supervises commercial banks.", i) for i in ids))]}], **LISTS, **more}


def ids_of(folder: Path, *questions: str) -> list[str]:  # noqa: F811
    return [s["id"] for s in rounds.found_so_far(folder).statements if s["question"] in questions]


def stored(folder: Path, answer: dict[str, Any], *doubts: dict[str, Any]) -> store.Row:  # noqa: F811
    """The review, the text and what `store` makes of the result; a refusal on the way is the run's."""
    reviewed(folder, *doubts)
    write(folder, roles.EDITOR, answer)
    return store.judge(joined.join(folder, REQUEST, "77"), REQUEST, "77")


def silent(folder: Path, *questions: str, given: dict[str, list[dict[str, Any]]] | None = None) -> None:  # noqa: F811
    """The first round of the plan of 18 (q1 to q8 main): no statement on these questions."""
    for name in roles.READING:
        ids = rounds.given(folder)[name]
        write(folder, name, said(*(s for q in ids for s in (given or {}).get(q, [] if q in questions else [statement(q)]))))


# ── the owner's test ───────────────────────────────────────────────────────────────────────────────────────────────
def test_two_of_nine_main_questions_answered_is_a_partial_report(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    plan_given = plan_answer(19)
    plan_given["questions"][8]["main"] = True
    run = Run(tmp_path, monkeypatch, plan_given)
    run.rounds((), silent_on=tuple(q for q in MAIN if q not in ("q2", "q5")))
    assert session.main(["draft", "reviewers", str(tmp_path)]) == 0  # it was refused here
    reviewed(tmp_path)
    assert session.main(["draft", "correct", str(tmp_path)]) == session.main(["draft", "editor", str(tmp_path)]) == 0
    found = ids_of(tmp_path, "q2", "q5")
    run.keep(roles.EDITOR, text(found, glance=[{"question": "q2", "answer": "The Bank supervises them", "rests_on": found[:1]}]), 0.65)
    capsys.readouterr()
    assert session.main(["seal", str(tmp_path), str(tmp_path / "out")]) == 0
    assert "partial report yes, main questions answered 2 of 9, of them without a figure of today 0" in capsys.readouterr().out
    row = store.judge(json.loads((tmp_path / "out").read_text(encoding="utf-8")), REQUEST, "77")
    assert (row.status, row.reason) == ("ok", None) and row.body is not None
    names = [f"Matter {n}" for n in (0, 2, 3, 5, 6, 7, 8)]
    assert row.body["partial"] == {"answered": 2, "main": 9, "without_figure": 0, "open": names}
    assert row.body["not_covered"].startswith("Not covered: " + "; ".join(names) + "; ")
    page = {name: value for name, value in row.body.items() if name not in ("record", "methods", "review")}
    assert json.loads(SAMPLE.read_text(encoding="utf-8")) == page, "the page's test reads what the code stores"


# ── where partial begins, and what counts as answered ──────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("open_ones", "partial"), [(("q1", "q3", "q6", "q8"), None), (("q1", "q3", "q4", "q6", "q8"), 3)])
def test_exactly_half_open_is_a_whole_report_and_one_more_a_partial_one(folder: Path, open_ones: tuple[str, ...], partial: int | None) -> None:  # noqa: F811
    silent(folder, *open_ones)
    row = stored(folder, text(ids_of(folder, *(q for q in MAIN[:8] if q not in open_ones))))
    assert row.body is not None and row.body["not_covered"].startswith("Not covered: Matter 0; Matter 2; ")
    assert (row.body["partial"] or {}).get("answered") == partial
    assert any(x.startswith(f"partial report {'yes' if partial else 'no'}, main questions answered {8 - len(open_ones)} of 8") for x in row.log)


def test_none_answered_and_one_statement_on_a_side_question_is_a_partial_report(folder: Path) -> None:  # noqa: F811
    silent(folder, *(f"q{n}" for n in range(1, 19) if n != 9))
    row = stored(folder, text(ids_of(folder, "q9")))
    assert row.body is not None and row.body["partial"] == {"answered": 0, "main": 8, "without_figure": 0, "open": [f"Matter {n}" for n in range(8)]}


def test_what_is_shown_nowhere_is_not_answered_for_the_reader(folder: Path) -> None:  # noqa: F811
    """Eight main questions with a statement each, and a text that uses three of them."""
    silent(folder)
    row = stored(folder, text(ids_of(folder, "q1", "q2", "q3")))
    assert row.body is not None and row.body["partial"]["answered"] == 3
    listed = row.body["not_covered"].removeprefix("Not covered: ").split("; ")
    assert listed[:5] == [f"{name} ({report.NOTHING_SHOWN})" for name in row.body["partial"]["open"]]


def test_an_answer_without_its_figure_of_today_is_told_as_that(folder: Path) -> None:  # noqa: F811
    marked(folder, "q1", "q2")
    silent(folder, "q4", "q5", "q6", "q7", "q8")
    row = stored(folder, text(ids_of(folder, "q1", "q3")))
    assert row.body is not None and row.body["partial"] == {"answered": 2, "main": 8, "without_figure": 1, "open": [f"Matter {n}" for n in (1, 3, 4, 5, 6, 7)]}
    assert "Matter 0 (no figure of today with its date was confirmed: the assets today)" in row.body["not_covered"]


def test_a_figure_that_was_found_and_is_shown_nowhere_is_told(folder: Path) -> None:  # noqa: F811
    """q1 asks for a figure: one statement holds today's, another only words, and the text uses the words (review, C3)."""
    figure_text = "Total assets were 250 billion lari."
    marked(folder, "q1")
    silent(folder, given={"q1": [statement("q1"), figure()]})
    found = {s["text"]: s["id"] for s in rounds.found_so_far(folder).statements if s["question"] == "q1"}
    others = ids_of(folder, *(f"q{n}" for n in range(2, 7)))
    [words] = [i for said, i in found.items() if said != figure_text]
    row = stored(folder, text([words, *others]))
    assert row.body is not None and row.body["partial"] is None
    assert f"Matter 0 ({report.FIGURE_NOT_SHOWN}: the assets today)" in row.body["not_covered"]
    assert any("of them without a figure of today 1" in line for line in row.log)
    with_it = text([words, *others])
    with_it["in_short"].append(sentence(figure_text, found[figure_text]))
    shown = stored(folder, with_it)
    assert shown.body is not None and report.FIGURE_NOT_SHOWN not in (shown.body["not_covered"] or "")


def test_the_figure_counts_as_shown_by_what_the_text_says(folder: Path) -> None:  # noqa: F811
    """Not by the statement a sentence rests on (review, C5): the amount may stand in a sentence on words of the same question,
    and a sentence on the figure's own statement may not say it."""
    amount, words = "Total assets were 250 billion lari.", "Total assets were large."
    marked(folder, "q1")
    silent(folder, given={"q1": [figure(), statement("q1", "Total assets of the banks were 250 billion lari.", 3, a.Q_FIGURE)]})
    with_field, without = (next(s["id"] for s in rounds.found_so_far(folder).statements if s["question"] == "q1" and bool(s["figure"]) is given) for given in (True, False))
    others = ids_of(folder, *(f"q{n}" for n in range(2, 7)))
    for said, rests_on, is_told in ((amount, without, False), (words, with_field, True)):
        answer = text(others)
        answer["in_short"].append(sentence(said, rests_on))
        row = stored(folder, answer)
        assert row.body is not None and said in [x["text"] for x in row.body["in_short"]]
        assert (report.FIGURE_NOT_SHOWN in (row.body["not_covered"] or "")) is is_told, said


def test_the_log_says_when_the_text_is_shorter_than_the_task_asks_for(folder: Path) -> None:  # noqa: F811
    silent(folder)
    row = stored(folder, text(ids_of(folder, *MAIN[:8])[:1]))
    assert any("short text yes" in line for line in row.log)


def test_a_question_named_only_in_other_letters_has_a_name_on_the_page(folder: Path) -> None:  # noqa: F811
    assert report._in_latin("“存款保险”") == "a question whose name cannot be written in Latin letters"


def test_the_log_gives_the_two_counts_two_names(folder: Path) -> None:  # noqa: F811
    silent(folder)
    log = stored(folder, text(ids_of(folder, "q1", "q2", "q3"))).log
    assert sum("main questions answered" in line for line in log) == 1
    assert "main questions with a confirmed answer: 8" in log


def test_everything_named_as_open_stands_under_not_covered_too(folder: Path) -> None:  # noqa: F811
    silent(folder, "q2", "q4", "q9")
    row = stored(folder, text(ids_of(folder, "q1")))
    assert row.body is not None
    listed = [x.split(" (")[0] for x in row.body["not_covered"].removeprefix("Not covered: ").split("; ")]
    assert sorted(row.body["partial"]["open"]) == sorted(listed[:7]) and row.body["partial"]["open"] == [f"Matter {n}" for n in range(1, 8)]


# ── the doubts ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_doubt_makes_a_report_partial(folder: Path) -> None:  # noqa: F811
    silent(folder, "q1", "q2", "q3", "q4")
    whole = text(ids_of(folder, "q5", "q6", "q7", "q8"))
    assert stored(folder, whole).body["partial"] is None  # type: ignore[index]
    [taken] = ids_of(folder, "q5")
    row = stored(folder, text(ids_of(folder, "q6", "q7", "q8")), doubt(taken))
    assert row.body is not None and row.body["partial"] == {"answered": 3, "main": 8, "without_figure": 0, "open": [f"Matter {n}" for n in range(5)]}


def test_a_doubt_that_takes_the_last_statement_leaves_no_report(folder: Path, capsys: pytest.CaptureFixture[str]) -> None:  # noqa: F811
    silent(folder, *(f"q{n}" for n in range(2, 19)))
    [last] = ids_of(folder, "q1")
    row = stored(folder, text([last]), doubt(last))
    assert (row.status, row.reason) == ("refused", "no_answer")
    assert session.main(["draft", "editor", str(folder)]) == 1 and "(no_answer)" in capsys.readouterr().out


# ── what still refuses ─────────────────────────────────────────────────────────────────────────────────────────────
WRONG = statement("q9", "The Bank supervises 4321 banks.")


@pytest.mark.parametrize(("wrong", "right", "reason"), [(0, 0, "no_answer"), (3, 0, "too_many_failed"), (2, 1, "too_many_failed"), (1, 1, None)])
def test_no_statement_and_the_limit_on_statements_refuse_as_before(folder: Path, wrong: int, right: int, reason: str | None) -> None:  # noqa: F811
    silent(folder, *(f"q{n}" for n in range(1, 19)), given={"q9": [WRONG] * wrong + [statement("q9")] * right})
    if reason is None:
        assert len(rounds._final(folder)[0].statements) == 1
    else:
        with pytest.raises(check.Refused, match=reason):
            rounds._final(folder)


def test_no_sentence_left_refuses_and_one_anywhere_does_not(folder: Path) -> None:  # noqa: F811
    silent(folder, *(f"q{n}" for n in range(2, 19)))
    [s] = ids_of(folder, "q1")
    fallen, stands = sentence("The ECB.", s), sentence("The Bank supervises commercial banks.", s)
    section = {"heading": "Who supervises", "blocks": [text_block(fallen)]}
    table = {"heading": "Who", "blocks": [{"kind": "table", "sentences": [], "columns": ["Who", "Whom"], "rows": [{"cells": ["The Bank", "banks"], "rests_on": [s]}]}]}
    line = [{"question": "q1", "answer": "The Bank", "rests_on": [s]}]
    nothing = stored(folder, text([s], in_short=[fallen], sections=[section, table], glance=line))
    assert (nothing.status, nothing.reason) == ("refused", "conclusion_basis")
    alone = stored(folder, text([s], in_short=[stands], sections=[section]))
    assert alone.body is not None and alone.body["sections"] == [] and len(alone.body["in_short"]) == 1 and alone.body["partial"]["answered"] == 1
    assert stored(folder, text([s], in_short=[fallen])).status == "ok"  # it stands in a section
    write(folder, "reading-1", said(statement("q1", "The IMF assessed the Bank.", 3, a.Q_FIGURE)))
    [s] = ids_of(folder, "q1")
    theirs = [{"by": "the IMF", "text": "The IMF assessed the Bank.", "rests_on": [s]}]
    assert stored(folder, text([s], in_short=[sentence("The ECB.", s)], sections=[{"heading": "Who", "blocks": [text_block(sentence("The ECB.", s))]}], international=theirs)).status == "ok"


@pytest.mark.parametrize("name", ["reviewer-1", roles.EDITOR])
def test_a_part_that_ended_without_an_answer_refuses_as_before(folder: Path, name: str) -> None:  # noqa: F811
    """What nobody reviewed, or nobody wrote, is no partial report."""
    silent(folder, "q1")
    reviewed(folder)
    write(folder, roles.EDITOR, text(ids_of(folder, "q2")))
    write(folder, name, None)
    assert store.judge(joined.join(folder, REQUEST, "77"), REQUEST, "77").reason == "no_answer"


def test_the_machine_that_stores_takes_no_word_of_the_run_for_it(folder: Path) -> None:  # noqa: F811
    silent(folder, "q1", "q2", "q3", "q4", "q5")
    stored(folder, text(ids_of(folder, "q6", "q7", "q8")))
    result = joined.join(folder, REQUEST, "77")
    row = store.judge({**result, "partial": None}, REQUEST, "77")
    assert "partial" not in result and row.body is not None and row.body["partial"]["answered"] == 3
