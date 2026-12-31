"""The report a reader gets, second form (the owner's order of 2026-12-28, points 2 and 3): the editor's text checked sentence
by sentence, the stored body, and the whole way from a run's folder to the row `store` writes. No model, no web."""

from __future__ import annotations

import copy
import json
import re
from pathlib import Path
from typing import Any

import pytest

from ingest.research import check, doubts, form, joined, report, roles, rounds, server, session, skills, store
from tests import research_answers as a
from tests.test_research_doubts import doubt, reviewed
from tests.test_research_rounds import answer_all, folder, said, statement, write  # noqa: F401 — `folder` is a fixture

REQUEST = {"id": "x", "mode": "overview", "language": "en", "country": "Georgia", "topic": None, "own_topic": "SECRET topic", "standards": [],
           "focus": "SECRET focus"}
PLAIN = "The Bank supervises commercial banks."
FINE = "A breach costs up to 1,500 lari a day under Article 15."


LISTS: dict[str, Any] = {"international": [], "changes": [], "standard_ideas": [], "bodies": []}  # empty ones hold
NOBODY = "What the IMF, the World Bank and the FSB found"  # what "Not covered" says when no finding of theirs is there


def sentence(text: str = PLAIN, *rests_on: str) -> dict[str, Any]:
    return {"text": text, "rests_on": list(rests_on or ("s3",))}


def text_block(*sentences: dict[str, Any]) -> dict[str, Any]:
    return {"kind": "text", "sentences": list(sentences or (sentence(),)), "columns": [], "rows": []}


def table(*rows: list[str], columns: tuple[str, ...] = ("Measure", "Amount"), rests_on: str = "s1") -> dict[str, Any]:
    return {"kind": "table", "sentences": [], "columns": list(columns), "rows": [{"cells": row, "rests_on": [rests_on]} for row in rows]}


def edited(*blocks: dict[str, Any], **more: Any) -> dict[str, Any]:
    """An editor's answer that holds: the blocks under test in the first section."""
    sections = [{"heading": "Who supervises", "blocks": list(blocks or (text_block(),))}, *({"heading": f"Part {'x' * n}", "blocks": [text_block()]} for n in range(1, 6))]
    return {"in_short": [sentence() for _ in range(5)], "glance": [{"question": "q1", "answer": "Up to 1,500 lari a day", "rests_on": ["s1"]}], "sections": sections, **LISTS, **more}


@pytest.fixture
def ready(folder: Path) -> Path:  # noqa: F811
    """s1 (q1) a fine, s2 (q7) from the press, s3 (q13) the Bank; every other question has a statement like s3."""
    answer_all(folder)
    write(folder, "reading-1", said(
        statement("q1", "A breach is punished with a fine of up to 1,500 lari a day.", quoted=a.Q_FINE, article="Article 15"),
        statement("q7", "A ministry plans a new banking act in 2027.", 4, a.Q_PRESS), statement("q13"),
        sources=[{"document": 1, "title": "Law on the National Bank", "date": None, "version": None, "read": "original", "text_date": None}]))
    reviewed(folder)
    write(folder, roles.EDITOR, edited())
    return folder


def judged(folder: Path, answer: Any) -> report.Report:  # noqa: F811
    write(folder, roles.EDITOR, answer)
    from ingest.research import reader

    return report.judged(rounds.answers(folder), rounds.given(folder), rounds.the_plan(folder), reader.checked(folder), REQUEST, {})


def kept_texts(found: report.Report) -> list[str]:
    return [s["text"] for b in found.sections[0]["blocks"] if b["kind"] == "text" for s in b["sentences"]]


# ── the editor's draft ─────────────────────────────────────────────────────────────────────────────────────────────
def test_the_editor_gets_what_stands_and_nothing_of_a_doubt(ready: Path, capsys: pytest.CaptureFixture[str]) -> None:
    reviewed(ready, doubt("s2"), doubt("s1"))
    assert session.main(["draft", "editor", str(ready)]) == 0
    out = capsys.readouterr().out
    assert "doubted 2, lost to doubts 2, operations ignored 0" in out and "fine" not in out
    [piece] = json.loads(server.draft_file(ready, roles.EDITOR).read_text(encoding="utf-8"))["pieces"]
    assert "1,500" not in json.dumps(piece) and "doubt" not in json.dumps(piece)
    assert "q1" not in [q["id"] for q in piece["questions"]] and "title" not in json.dumps(piece["statements"])
    said_of = {source["source"]: source["title"] for source in piece["sources"]}  # a source is told once, not with every statement
    assert said_of[piece["statements"][0]["sources"][0]] == "Law on the National Bank"
    assert list(said_of) == sorted({n for s in piece["statements"] for n in s["sources"]})
    assert session.allowed_tools(roles.EDITOR) == {"mcp__reader__read_draft"}


def test_when_everything_is_doubted_away_there_is_no_report(ready: Path, capsys: pytest.CaptureFixture[str]) -> None:
    reviewed(ready, *(doubt(f"s{n}") for n in range(1, 19)))
    assert session.main(["draft", "editor", str(ready)]) == 1
    assert "(no_answer)" in capsys.readouterr().out


def test_the_editors_method_and_task_say_nothing_of_the_old_form() -> None:
    said_of_it = skills.compose(roles.EDITOR)
    assert "read_draft" in said_of_it and "250 words" not in said_of_it and "Georgian" not in said_of_it


# ── every sentence ─────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("text", "rests_on", "rule"), [
    ("The Bank supervises 4321 banks.", ["s3"], "numbers"), (PLAIN, ["s99"], check.BASIS),
    (FINE, ["s3"], "numbers"),  # the number stands, but not in this statement
    ("The Bank supervises <b>banks</b>.", ["s3"], check.PLAIN_TEXT), ("See https://bank.gov.uz for it.", ["s3"], check.PLAIN_TEXT),
    ("The Bank and the Ministry of Finance supervise banks.", ["s3"], check.OTHER_NAME), ("The ECB supervises banks.", ["s3"], check.OTHER_NAME),
    ("There is no law on the Bank.", ["s3"], "absence wording"),
    ("The Bank was graded materially non-compliant.", ["s3"], "grade in prose"),
])
def test_a_sentence_that_breaks_a_rule_is_left_out_and_the_report_stays(ready: Path, text: str, rests_on: list[str], rule: str) -> None:
    found = judged(ready, edited(text_block(sentence(text, *rests_on), sentence())))
    assert kept_texts(found) == [PLAIN] and found.out == 1 and found.rules[rule] == 1


@pytest.mark.parametrize(("text", "rests_on"), [
    (FINE, ["s1"]), ("According to press reports, a ministry plans a new act in 2027.", ["s2"]), ("A ministry plans a new act in 2027.", ["s2"]),  # the press alone: marked, not left out
    ("The plan of a ministry is new, and the Bank supervises banks.", ["s2", "s3"]),  # not the press alone
    ("In Georgia the Georgian Bank supervises banks from January on.", ["s3"]),  # the request and the months
    ("Supervision is the task of one body: The Bank. Banks pay for it.", ["s3"]), ("The Bank's law is the Law on the National Bank.", ["s3"]),
])
def test_a_sentence_that_holds(ready: Path, text: str, rests_on: list[str]) -> None:
    assert kept_texts(judged(ready, edited(text_block(sentence(text, *rests_on))))) == [text]


@pytest.mark.parametrize(("text", "found"), [
    ("The Bank and its Council", ["Bank", "Council"]), ("Banks pay. Others do not: They wait.", []), ("MREL is a share", ["MREL"]),
    ("the write-down of non-Basel tools", []), ("the Franco-German plan", ["Franco-German"]), ('He said "Stop" to the IMF', ["Stop", "IMF"]),
])
def test_what_is_a_name(text: str, found: list[str]) -> None:
    assert report.names(text) == found


def test_a_doubted_statement_carries_no_sentence(ready: Path) -> None:
    reviewed(ready, doubt("s1"))
    found = judged(ready, edited(text_block(sentence(FINE, "s1"), sentence())))
    assert kept_texts(found) == [PLAIN] and not found.glance


@pytest.mark.parametrize("field", ["question", "title", "search_en"])
def test_a_name_the_plan_brought_in_is_not_free(ready: Path, field: str) -> None:
    """S5: the model that wrote the plan had seen outside text."""
    made = json.loads((ready / rounds.PLAN).read_text(encoding="utf-8"))
    for q in made["questions"]:
        q[field] = ["Fund Acme law"] * len(q[field]) if field == "search_en" else f"{q[field][:80]} of Acme"
    (ready / rounds.PLAN).write_text(json.dumps(made), encoding="utf-8")
    found = judged(ready, edited(text_block(sentence("The Bank supervises Acme.", "s3"), sentence())))
    assert kept_texts(found) == [PLAIN] and found.rules == {check.OTHER_NAME: 1}


# ── tables, headings, the glance ───────────────────────────────────────────────────────────────────────────────────
def test_a_table_loses_the_rows_that_do_not_hold(ready: Path) -> None:
    found = judged(ready, edited(text_block(), table(["Fine", "1,500 lari"], ["Fine", "4321 lari"], ["Fine"])))
    assert found.sections[0]["blocks"][1]["rows"] == [{"cells": ["Fine", "1,500 lari"], "rests_on": ["s1"]}]
    assert found.rules == {"numbers": 1, check.TABLE_SHAPE: 1} and found.out == 2


@pytest.mark.parametrize("given", [table(["Fine", "1,500 lari"], columns=("Only one",)), table(["Fine", "4321"]), table(["Fine", "1,500 lari"], columns=("Measure", "In 4321"))])
def test_a_table_that_does_not_hold_falls_whole(ready: Path, given: dict[str, Any]) -> None:
    assert [b["kind"] for b in judged(ready, edited(text_block(), given)).sections[0]["blocks"]] == ["text"]


def test_a_heading_that_does_not_hold_becomes_the_questions_title(ready: Path) -> None:
    answer = edited()
    answer["sections"][0]["heading"] = "What the ECB does in 4321"
    found = judged(ready, answer)
    [title] = [q["title"] for q in rounds.the_plan(ready).questions if q["id"] == "q13"]
    assert found.sections[0]["heading"] == title and found.headings == 1


def test_an_empty_section_falls_and_a_text_without_sentences_is_none(ready: Path) -> None:
    wrong = text_block(sentence("The ECB.", "s3"))
    assert len(judged(ready, edited(wrong)).sections) == 5
    answer = edited()
    answer["sections"] = [{"heading": "Who", "blocks": [wrong]} for _ in range(6)]
    assert judged(ready, answer).sections == []  # "In short" has its sentences
    answer["in_short"] = [sentence("The ECB.", "s3")]
    found = judged(ready, answer)
    assert found.no_text == "conclusion_basis" and not (found.in_short or found.glance or found.sections) and "ECB" not in str(found.plain)


@pytest.mark.parametrize("line", [
    {"question": "q99", "answer": "A fine", "rests_on": ["s1"]}, {"question": "q13", "answer": "The Bank", "rests_on": ["s3"]},  # no main question
    {"question": "q2", "answer": "A fine", "rests_on": ["s1"]},  # a statement about another question
    {"question": "q1", "answer": "a fine " * 20, "rests_on": ["s1"]}, {"question": "q1", "answer": "4321 lari", "rests_on": ["s1"]},
])
def test_a_line_of_the_glance_that_does_not_hold(ready: Path, line: dict[str, Any]) -> None:
    assert judged(ready, edited(glance=[line])).glance == []


def test_the_glance_stands_in_the_plans_order_each_question_once(ready: Path) -> None:
    [s] = [s["id"] for s in rounds.found_so_far(ready).statements if s["question"] == "q2"]
    lines = [{"question": "q2", "answer": "The Bank", "rests_on": [s]}, {"question": "q1", "answer": "A fine", "rests_on": ["s1"]},
             {"question": "q1", "answer": "Another fine", "rests_on": ["s1"]}]
    assert [line["answer"] for line in judged(ready, edited(glance=lines)).glance] == ["A fine", "The Bank"]


@pytest.mark.parametrize("answer", [None, {}, {**edited(), "sections": []}, {**edited(), "in_short": []}, "SECRET"])
def test_an_answer_of_another_form_is_no_text(ready: Path, answer: Any) -> None:
    found = judged(ready, answer)
    assert found.no_text == ("no_answer" if answer is None else "shape") and not (found.in_short or found.glance or found.sections)
    assert sum(len(q["statements"]) for q in found.plain) == len(found.settled.statements) and "SECRET" not in str(found.plain)


# ── the stored body, through the join and `store` ──────────────────────────────────────────────────────────────────
def result(folder: Path) -> dict[str, Any]:  # noqa: F811
    return json.loads(json.dumps(joined.join(folder, REQUEST, "77")))


def row(found: dict[str, Any]) -> store.Row:
    return store.judge(found, REQUEST, "77")


def test_from_the_folder_to_the_stored_report(ready: Path) -> None:
    write(ready, "reading-2", said())  # q2, q8 and q14 stay without an answer
    reviewed(ready, doubt("s2"))
    write(ready, roles.EDITOR, edited(text_block(sentence(FINE, "s1"), sentence()), table(["Fine", "1,500 lari"])))
    stored = row(result(ready))
    assert (stored.status, stored.reason) == ("ok", None)
    body = stored.body
    assert body is not None and set(body) == {"form", "mode", "language", "in_short", "glance", "sections", "plain", "evidence", "sources", "partial", "not_covered", "methods", "review", "record"}
    assert (body["form"], body["language"], body["review"]) == (2, "en", [])
    assert body["in_short"][0]["cites"] == [1] and body["sources"] == [
        {"n": 1, "title": "Law on the National Bank", "publisher": "Official", "date": None, "address": "https://bank.gov.uz/1"}]
    assert {i: body["evidence"][i] for i in ("s1", "s3")} == {"s3": [{"source": 1, "article": None, "text": a.Q_LAW, "translation": None}],
                                "s1": [{"source": 1, "article": "Article 15", "text": a.Q_FINE, "translation": None}]}
    titles = {q["id"]: q["title"] for q in rounds.the_plan(ready).questions}
    main = [*(titles[q] for q in ("q2", "q7", "q8")), *(f"{titles[q]} ({report.NOTHING_SHOWN})" for q in ("q3", "q4", "q5", "q6"))]
    assert body["not_covered"] == {"lines": main[:6], "more": [main[6], titles["q14"], NOBODY]}  # the main ones first
    counts = body["record"]["counts"]
    assert (counts["questions"], counts["questions_answered"], counts["doubted"], counts["lost_to_doubts"]) == (18, 14, 1, 1)
    assert counts["usd"] == pytest.approx(0.5 * len(rounds.answers(ready))) and counts["words"] > 50
    assert body["record"]["doubts"][0]["id"] == "s2" and "measure" not in body["record"]
    page = json.dumps({name: value for name, value in body.items() if name not in ("record", "methods")})
    assert not re.search(r"doubt|left_out|SECRET|ministry", page)  # what was lost stands under `record` only
    assert {m["name"] for m in body["methods"]} >= {"lead-researcher", "passage-reviewer", "report-editor"}


def test_the_public_log_holds_fixed_words_and_numbers_only(ready: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    (ready / server.REQUEST).write_text(json.dumps(REQUEST), encoding="utf-8")
    monkeypatch.setenv("GITHUB_RUN_ID", "77")
    monkeypatch.setattr(session.sealed, "seal_result", lambda said: said)
    assert session.main(["seal", str(ready), str(ready / "out")]) == 0
    lines = capsys.readouterr().out.splitlines()
    assert "research: the check on this machine: ok" in lines and "research: questions answered: 18" in lines
    assert all(re.fullmatch(r"research: [a-z0-9 ,:.\-]+", line) for line in lines)
    text = "\n".join(lines)
    assert not any(word in text for word in ("Bank", "SECRET", "matter", "Georgia", "http"))


def test_sources_are_numbered_as_a_reader_meets_them_and_never_a_raw_address(ready: Path) -> None:
    press = sentence("The press reported a new act for 2027.", "s2")
    write(ready, roles.EDITOR, edited(in_short=[press, *[sentence()] * 4]))
    body = row(result(ready)).body
    assert body is not None and [(s["n"], s["address"], s["publisher"]) for s in body["sources"]] == [
        (1, "https://daily.example/4", "Press"), (2, "https://bank.gov.uz/1", "Official")]
    assert body["in_short"][0]["cites"] == [1] and body["in_short"][1]["cites"] == [2] and a.missing(body) == (
        [*(f"Matter {n} ({report.NOTHING_SHOWN})" for n in (1, 2, 3, 4, 5, 7)), NOBODY])


def shape(value: Any) -> Any:
    """The names and kinds of a body's fields, one entry standing for a whole list; what may be null is a text."""
    if isinstance(value, dict):
        return {name: shape(entry) for name, entry in value.items()}
    if isinstance(value, list):
        return [found for n, entry in enumerate(value) if (found := shape(entry)) not in map(shape, value[:n])]
    return "text" if value is None or isinstance(value, str) else type(value).__name__


def test_the_pages_sample_has_the_shape_a_run_stores(ready: Path) -> None:
    """web/tests/fixtures/research-report.json is written by hand, about a country that does not exist: the page's tests read
    it, so it may hold no field, kind or number that the real code would not store."""
    sample = json.loads((Path(__file__).parent.parent / "web" / "tests" / "fixtures" / "research-report.json").read_text(encoding="utf-8"))
    write(ready, roles.EDITOR, edited(text_block(sentence(FINE, "s1"), sentence()), table(["Fine", "1,500 lari"])))
    real = row(result(ready)).body
    assert real is not None and {*sample, "plain"} == set(real) and set(sample["record"]) == set(real["record"])
    for name in ("in_short", "glance", "sources"):
        assert shape(sample[name]) == shape(real[name]), name
    assert {json.dumps(shape(e)) for e in sample["evidence"].values()} == {json.dumps(shape(e)) for e in real["evidence"].values()}

    def blocks(body: dict[str, Any]) -> list[Any]:
        return shape([block for section in body["sections"] for block in section["blocks"]])

    assert sorted(map(json.dumps, blocks(sample))) == sorted(map(json.dumps, blocks(real)))
    # the editor's own form and limits, and the numbers as `body` gives them
    plain = json.loads(json.dumps({name: sample[name] for name in ("in_short", "glance", "sections")}))
    entries = [*plain["in_short"], *plain["glance"], *(e for s in plain["sections"] for b in s["blocks"] for e in b.get("sentences") or b["rows"])]
    seen: list[int] = []
    for entry in entries:
        cites = entry.pop("cites")
        assert cites == sorted({q["source"] for i in entry["rests_on"] for q in sample["evidence"][i]})
        seen += [n for n in cites if n not in seen]
    assert seen == [s["n"] for s in sample["sources"]] == list(range(1, len(seen) + 1))
    for n, line in enumerate(plain["glance"], 1):
        line["question"] = f"q{n}"  # the stored line has the question's title
    for block in (b for s in plain["sections"] for b in s["blocks"]):
        block.update({name: block.get(name, []) for name in ("sentences", "columns", "rows")})
    assert form.shape_problems({**plain, **LISTS}, report.SCHEMA) == []


@pytest.mark.parametrize(("title", "is_good"), [
    ("Law on the National Bank", True), ("Закон о банках", True), ("https://bank.gov.uz/law", False), ("law_2024_final", False), ("NBG-law.pdf", False),
    ("", False), (None, False), ("12/3", False), ("www.bank.ge", False), ("a%20b law", False),
])
def test_a_title_a_reader_can_read(title: str | None, is_good: bool) -> None:
    assert report.is_readable(title) is is_good


def test_a_source_without_a_readable_title_gets_its_publisher() -> None:
    document = check.Document(1, "https://daily.example/4", "x_1.pdf", "press", 10)
    assert report._title(document, {"title": None}) == "Untitled document at daily.example"  # never "Press: document" (the owner's PDF, 2026-12-31)


def test_which_reasons_a_run_ends_with(ready: Path) -> None:
    write(ready, roles.EDITOR, None)
    assert result(ready)["reason"] is None and result(ready)["at_limit"] is False
    joined.keep_refusal(ready, "no_answer")
    assert result(ready) == {"request": "x", "run": "77", "reason": "no_answer"}
    joined.keep_answer(ready, "again-1", {"answer": None, "model": None, "limit": True, "usage": {"usd": None, "turns": None, "ms": None}})
    assert result(ready)["reason"] == "plan_limit"


def test_a_plan_that_failed_ends_the_run_with_its_reason(tmp_path: Path) -> None:
    write(tmp_path, roles.LEAD, None)
    assert result(tmp_path)["reason"] == "no_answer"


def changed(found: dict[str, Any], *path: Any, to: Any) -> dict[str, Any]:
    new = copy.deepcopy(found)
    at = new
    for key in path[:-1]:
        at = at[key]
    at[path[-1]] = to
    return new


@pytest.mark.parametrize(("path", "to"), [
    (("plan", "questions", 0, "id"), "q5"), (("plan", "questions", 0, "title"), "<b>"), (("plan",), None), (("given", "reading-1"), ["q2"]),
    (("given", "again-1"), ["q99"]), (("given", "again-1"), ["q1", "q1"]), (("given", "law"), ["q1"]), (("given",), {}),
    (("queries",), {"reading-1": ["x" * 401]}), (("queries",), {"reading-1": ["x"] * 501}), (("queries",), {"editor": ["x"]}), (("queries",), []),
    (("usage", "reading-1", "usd"), "SECRET"), (("usage", "reading-1", "usd"), float("nan")), (("usage", "reading-1", "turns"), True), (("usage",), {}),
    (("answers", "law"), {}), (("model",), None), (("at_limit",), None), (("at_limit",), 1), (("unreadable",), ["https://bank.gov.uz/x"] * 251),
])
def test_a_result_that_is_not_as_a_run_makes_it_is_refused(ready: Path, path: tuple[Any, ...], to: Any) -> None:
    good = result(ready)
    assert row(good).status == "ok"
    stored = row(changed(good, *path, to=to))
    assert stored.status == "refused" and stored.reason in ("check_fault", "method_differs") and stored.body is None


def test_methods_of_another_checkout_are_refused(ready: Path) -> None:
    good = result(ready)
    assert row(changed(good, "methods", 0, "sha256", to="0" * 64)).reason == "method_differs"


def test_no_part_of_a_comparison_and_the_bounds(ready: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert (store.MAX_PLANNED_DOCUMENTS, store.MAX_PLANNED_BODY) == (200, 4_680_000)
    good = result(ready)
    assert store.judge(good, {**REQUEST, "mode": "comparison"}, "77").reason == "check_fault"
    monkeypatch.setattr(store, "MAX_PLANNED_BODY", 100)
    assert row(good).reason == "check_fault"


def test_an_overview_of_the_first_form_is_still_made(tmp_path: Path) -> None:
    assert joined.join(tmp_path, REQUEST, "77")["reason"] == "no_answer"
    assert joined.sessions(REQUEST) == ("law", "sector", "assessments", "review", "conclusions")
    assert form.schema("conclusions") != report.SCHEMA and doubts.SCHEMA != form.schema("review")


def strings(value: Any) -> list[str]:
    if isinstance(value, dict):
        return [x for name, entry in value.items() for x in (name, *strings(entry))]
    return [x for entry in value for x in strings(entry)] if isinstance(value, list) else [value] if isinstance(value, str) else []


@pytest.mark.parametrize("bad", ["\x00", "\x1f", "\ud800", "\u202e"])
def test_the_stored_body_holds_no_character_the_database_refuses(ready: Path, bad: str) -> None:
    """S2: a question's id is the session's word, and one "\\u0000" makes PostgreSQL refuse the whole report."""
    wrong = statement("q1", f"The Bank{bad} acts.", article=f"Article{bad} 1", quoted=f"{a.Q_LAW}{bad}")
    answers = rounds.answers(ready)
    first = answers["reading-1"]
    first["statements"] += [{**statement("q1"), "question": f"q{bad}"}, wrong]
    first["sources"].append({"document": 2, "title": f"A law{bad}", "date": f"2024{bad}", "version": f"v{bad}", "read": "original", "text_date": f"2024{bad}"})
    first["open"].append({"question": f"q{bad}", "searches": [f"law{bad}"]})
    first["not_found"].append(f"A fund{bad}")
    answers["reviewer-1"]["doubts"].append({**doubt("s1"), "id": f"s{bad}", "other": f"s{bad}"})
    text = answers["editor"]
    text["in_short"].append(sentence(f"The Bank{bad}."))
    text["glance"].append({"question": f"q{bad}", "answer": f"The Bank{bad}", "rests_on": [f"s{bad}"]})
    text["sections"][1]["heading"] = f"Banks{bad}"
    text["sections"][0]["blocks"][0]["sentences"].append(sentence(PLAIN, "s3", f"s{bad}"))
    found = result(ready)
    found["answers"] = answers
    stored = row(found)
    assert stored.status == "ok" and stored.body is not None and stored.body["record"]["counts"]["statements_left_out"] == 2
    assert not [x for x in strings([stored.body, stored.documents]) if bad in x]
    assert None in [s["question"] for s in stored.body["record"]["left_out"]]
