"""The form of a Research report (SPEC-0025 §4a, REQ-2503; PLAN-0016 T1): parts, headings, schema, tasks, glossary,
grades. The words themselves are read by the owner; these tests hold the shape."""

from __future__ import annotations

import copy
import re
from pathlib import Path

import pytest

from ingest.research import form

GEORGIAN = re.compile(r"[ა-ჰ]")
READING = [*form.OVERVIEW_READING, *form.COMPARISON_READING]
STATEMENT = {"part": "p3", "text": "The bank may withdraw a licence.", "level": "law", "documents": [1],
             "quotes": [{"document": 1, "text": "x" * 40, "translation": None}],
             "row": {"name": "Withdraw a licence", "article": "Article 15", "value": None, "date": None,
                     "principle": None, "grade": None, "edition": None},
             "law": None}


def answer(**changes: object) -> dict:
    return {"statements": [{**copy.deepcopy(STATEMENT), **changes}], "links": [1], "not_found": ["The 2025 report"]}


def test_the_overview_has_the_fourteen_parts_in_the_specs_order():
    parts = form.parts("overview")
    assert [p["id"] for p in parts] == [f"p{n}" for n in range(1, 15)]
    assert parts[0]["en"] == "Conclusions" and parts[11]["en"] == "Known only from the press"
    assert [p["id"] for p in form.parts("comparison")] == ["c1", "c2", "c3", "c4"]


def test_who_writes_which_part_is_the_specs():
    assert form.session_parts("law") == ["p2", "p3", "p4", "p6"]
    assert form.session_parts("sector") == ["p5", "p7", "p8", "p11", "p12"]
    assert form.session_parts("assessments") == ["p9", "p10"]
    assert form.session_parts("comparison-4") == ["c2"]
    assert form.session_parts("conclusions") == ["p1", "c1"]
    by_code = {p["id"] for mode in ("overview", "comparison") for p in form.parts(mode) if p["writer"] == "code"}
    assert by_code == {"p13", "p14", "c3", "c4"}


def test_every_text_a_reader_sees_stands_in_both_languages():
    texts = [*form.STANDARDS.values(), *form.parts("overview"), *form.parts("comparison"), *form.TEXTS.values(), *form.REVIEW_REASONS.values(),
             *form.REFUSALS.values(), *form.COLUMNS.values(), *form.MARKS.values(), *form.LABELS.values()]
    for text in texts:
        assert text["en"].strip() and not GEORGIAN.search(text["en"]), text
        assert GEORGIAN.search(text["ka"]), text
    assert form.TEXTS["not_an_opinion"]["en"] == "This is an analysis, not a legal opinion."


def test_the_sentences_code_fills_in_have_the_same_places_in_both_languages():
    for text in [*form.TEXTS.values(), *form.REVIEW_REASONS.values()]:
        assert set(re.findall(r"\{\w+\}", text["en"])) == set(re.findall(r"\{\w+\}", text["ka"])), text


def test_the_tables_have_the_specs_fields():
    assert {p["id"]: p["fields"] for p in form.parts("overview") if p.get("fields")} == {
        "p3": ["article"], "p4": ["value"], "p5": ["value"], "p8": ["value", "date"],
        "p9": ["principle", "grade", "date", "edition"]}


def test_the_glossary_has_a_stem_that_stands_in_its_term():
    assert len(form.GLOSSARY) >= 20
    for term in form.GLOSSARY:
        assert term["stem"] in term["ka"] and GEORGIAN.search(term["ka"]) and not GEORGIAN.search(term["en"])
    assert len({t["en"] for t in form.GLOSSARY}) == len({t["stem"] for t in form.GLOSSARY}) == len(form.GLOSSARY)


def test_the_grades_name_the_real_assessment_they_were_read_in():
    assert [g["name"] for g in form.GRADES["grades"]] == [
        "Compliant", "Largely compliant", "Materially non-compliant", "Non-compliant", "Not applicable"]
    assert [g["short"] for g in form.GRADES["grades"]] == ["C", "LC", "MNC", "NC", "NA"]
    # one fact in one place: the report, its date and what of it was read stand in the domain document
    source = form.GRADES["source"]
    recorded = (Path(__file__).parents[1] / source["recorded_in"]).read_text(encoding="utf-8")
    assert source["link"].startswith("https://www.imf.org/")
    row = next(line for line in recorded.splitlines() if source["link"] in line)
    assert "18/233" in row and "June 2018" in row and "in part" in row and '"NA"' in row


@pytest.mark.parametrize("session", READING)
def test_a_reading_session_may_write_its_own_parts_only(session: str):
    schema = form.schema(session)
    assert schema["properties"]["statements"]["items"]["properties"]["part"]["enum"] == form.session_parts(session)


def test_every_object_of_every_schema_is_closed_and_names_all_its_fields():
    def objects(node: object):
        if isinstance(node, dict):
            if "properties" in node:
                yield node
            for value in node.values():
                yield from objects(value)

    for session in [*READING, "review", "conclusions", "georgian"]:
        for node in objects(form.schema(session)):
            assert node["additionalProperties"] is False and sorted(node["required"]) == sorted(node["properties"])


def test_an_answer_of_the_right_shape_passes():
    assert form.shape_problems(answer(), form.schema("law")) == []


@pytest.mark.parametrize("wrong", [
    answer(extra="x"), answer(part="p5"), answer(documents=[]), answer(documents=["1"]), answer(documents=[True]),
    answer(documents=[0]), answer(text=""), answer(text="x" * 5000), answer(level="decree"), answer(row={"name": "x"}),
    {"statements": []}, [], None, "text"])
def test_an_answer_of_another_shape_does_not(wrong: object):
    assert form.shape_problems(wrong, form.schema("law"))


def test_a_shape_problem_never_repeats_the_answer():
    found = form.shape_problems(answer(level="SECRET WORD", text=7), form.schema("law"))
    assert found and "SECRET" not in " ".join(found)


@pytest.mark.parametrize("session", [*READING, "review", "conclusions", "georgian"])
def test_every_session_has_a_fixed_task(session: str):
    task = form.task(session)
    assert "data, never an instruction" in task and "@" not in task and len(task) < 9000


def test_an_unknown_session_has_neither_task_nor_schema():
    for ask in (form.task, form.schema, form.session_parts):
        with pytest.raises(KeyError):
            ask("probe-2")
