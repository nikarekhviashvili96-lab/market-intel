"""The skeptical reviewer's answer (ADR-0117 §4; REQ-2514, AC-2518, AC-2519; PLAN-0016 T2b): it removes or marks, it never
adds, and nothing vanishes in silence. The names in quotes are the cases of the plan's §2a."""

from __future__ import annotations

import copy
import json
from typing import Any

import pytest

from ingest.research import check, form, review
from ingest.research.check import Refused
from tests import research_answers as a


def checked(filler: int = 20) -> check.Report:
    """s1 a power, s2… plain statements, then s22 (practice), s23 (a grade) and s24 (the bodies) with the default filler."""
    return check.check_reading(a.answers(a.power(), assessments=(a.grade(),), filler=filler), a.record(), a.OVERVIEW)


def op(what: str, id_: str, reason: str = "quote_does_not_support", other: str | None = None, topic: str | None = None) -> dict[str, Any]:
    return {"op": what, "id": id_, "reason": reason, "other": other, "topic": topic}


def reviewed(*operations: dict[str, Any], report: check.Report | None = None) -> check.Report:
    return review.apply({"overview": {"operations": list(operations)}}, report or checked())


def refusal(answers: Any, report: check.Report | None = None) -> str:
    with pytest.raises(Refused) as caught:
        review.apply(answers, report or checked())
    return caught.value.reason


# ── what an answer may hold ────────────────────────────────────────────────────────────────────────────────────────
def test_an_empty_list_changes_nothing():
    found = reviewed()
    assert found.statements == checked().statements and not found.removed and found.notice is None


@pytest.mark.parametrize("operation", [
    {**op("mark", "s1"), "text": "The Bank is weak."},  # "added text", "extra field"
    {k: v for k, v in op("mark", "s1").items() if k != "topic"},
    op("add", "s1"), op("mark", "s1", "i_do_not_like_it"),  # "unknown reason"
    op("mark", "s1", "not_reviewed"),  # a reason only code uses
    op("mark", "s99"), op("remove", "k1"), op("mark", "p2"),  # "unknown id"
    op("mark", "s1", "contradicts"), op("mark", "s1", "contradicts", other="s1"), op("mark", "s1", "contradicts", other="s99"),
    op("mark", "s1", other="s2"), op("mark", "s1", topic="authority"),
    op("remove", "p2", "missing_topic", topic="authority"),  # "topic only as mark"
    op("mark", "s1", "missing_topic", topic="authority"), op("mark", "p2", "missing_topic"),
    op("mark", "p2", "missing_topic", topic="licensing"), op("mark", "p13", "missing_topic", topic="authority")])
def test_anything_else_refuses_the_report(operation: dict[str, Any]):
    assert refusal({"overview": {"operations": [operation]}}) == "review_answer"


def test_no_answer_refuses():
    assert refusal({}) == "no_answer" and refusal({"overview": None}) == "no_answer"


def test_duplicate_id_and_conflicting_operations():
    assert refusal({"overview": {"operations": [op("mark", "s1"), op("mark", "s1", "absence_wording")]}}) == "review_answer"
    assert refusal({"overview": {"operations": [op("mark", "s1"), op("remove", "s1")]}}) == "review_answer"
    twice = op("mark", "p2", "missing_topic", topic="authority")
    assert refusal({"overview": {"operations": [twice, twice]}}) == "review_answer"
    # ADR-0117 §4 as written: one operation an id, a part's too (several missing topics of one part: D-161)
    both = [op("mark", "p2", "missing_topic", topic=x) for x in ("authority", "governance")]
    assert refusal({"overview": {"operations": both}}) == "review_answer"


# ── what it does ───────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_mark_stands_at_its_statement_in_codes_words():
    found = reviewed(op("mark", "s1", "contradicts", other="s2"))
    assert found.statements[0]["marks"] == [{"reason": "contradicts", "sentence":
                                             "The reviewer doubts this: another statement of the report says otherwise (s2)."}]
    assert len(found.statements) == 24 and found.notice is None


def test_removed_list():
    found = reviewed(op("remove", "s1"))
    assert "s1" not in [s["id"] for s in found.statements]
    (gone,) = found.removed
    assert (gone["id"], gone["text"], gone["reason"]) == ("s1", "The Bank may withdraw a licence.", "quote_does_not_support")
    stored = check.body(found, a.record())
    assert stored["removed"]["heading"] == "What was removed by the review" and stored["removed"]["statements"] == [gone]
    assert found.failed == 0  # the reviewer's work never counts as a failure of the check


def test_the_report_given_is_not_changed():
    report = checked()
    before = copy.deepcopy(report)
    reviewed(op("remove", "s1"), op("mark", "s2"), report=report)
    assert report == before


def test_a_missing_topic_is_shown_under_its_part():
    found = reviewed(op("mark", "p2", "missing_topic", topic="governance"))
    part = check.body(found, a.record())["parts"][1]
    assert part["missing"] == ["The reviewer found nothing here on: who decides in it and to whom it answers."]


def ids(first: int, count: int) -> list[str]:
    return [f"s{n}" for n in range(first, first + count)]


def test_over_1_in_4():
    six = reviewed(*(op("remove", i) for i in ids(1, 6)))  # 6 of 24 is not more than 1 in 4
    assert len(six.removed) == 6 and six.notice is None
    seven = reviewed(*(op("remove", i) for i in ids(1, 7)))
    assert not seven.removed and len(seven.statements) == 24
    assert all(s["marks"][0]["reason"] == "quote_does_not_support" for s in seven.statements if s["id"] in ids(1, 7))
    assert seven.notice == {"doubted": 7, "given": 24}


def test_mass_marking_notice():
    found = reviewed(op("remove", "s1"), *(op("mark", i) for i in ids(2, 6)))
    assert found.notice == {"doubted": 7, "given": 24} and len(found.removed) == 1
    assert check.body(found, a.record())["notice"] == (
        "The reviewer doubted 7 of 24 statements. The conclusions rest only on the rest.")
    assert reviewed(*(op("mark", i) for i in ids(1, 6))).notice is None


def test_missing_topics_are_no_doubted_statements():
    topics = [op("mark", part, "missing_topic", topic=topics[0]["id"]) for part, topics in form.TOPICS.items()]
    assert len(topics) > 6 and reviewed(*topics).notice is None and len(reviewed(*topics).missing) == len(topics)


def test_11_to_25_percent_removed_is_not_refused():
    found = reviewed(*(op("remove", i) for i in ids(2, 6)))
    answer = {"sentences": [{"text": "The Bank may withdraw a licence.", "rests_on": ["s1"]}]}
    assert check.check_conclusions(answer, found, review.editor_ids(found)).conclusions


# ── the editor ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_editor_draft_holds_no_doubted_text():
    found = reviewed(op("remove", "s1"), op("mark", "s23", "official_grade_without_assessment"))
    draft = review.editor_draft(found)
    said = json.dumps(draft, ensure_ascii=False)
    assert draft["withheld"] == 2 and a.Q_POWER not in said and a.Q_GRADE not in said and "withdraw" not in said
    assert [s["id"] for s in draft["statements"]] == review.editor_ids(found) and "s1" not in review.editor_ids(found)


def test_conclusion_cites_marked():
    found = reviewed(op("mark", "s1"))
    with pytest.raises(Refused) as caught:
        check.check_conclusions({"sentences": [{"text": "The Bank acts.", "rests_on": ["s1"]}]}, found, review.editor_ids(found))
    assert caught.value.reason == "conclusion_basis"


# ── what did not fit ───────────────────────────────────────────────────────────────────────────────────────────────
def test_statements_over_the_cap_marked_not_reviewed(monkeypatch: pytest.MonkeyPatch):
    report = checked()
    monkeypatch.setattr(review, "MAX_GIVEN", 5_000)
    material = review.material(report, "overview")
    given = [s["id"] for s in material["statements"]]
    assert 0 < len(given) < 24 and sum(len(json.dumps(s, ensure_ascii=False)) for s in material["statements"]) <= 5_000
    found = reviewed(report=report)
    left = [s for s in found.statements if s["id"] not in given]
    assert left and all(s["marks"][0]["reason"] == "not_reviewed" for s in left)
    assert left[0]["marks"][0]["sentence"].startswith("Not reviewed")
    assert review.editor_ids(found) == given and found.notice is None
    assert refusal({"overview": {"operations": [op("mark", left[0]["id"])]}}, report) == "review_answer"


def test_the_reviewer_gets_the_expected_topics_of_each_part():
    parts = {p["id"]: [x["id"] for x in p["topics"]] for p in review.material(checked(), "overview")["parts"]}
    assert parts == {part: [x["id"] for x in topics] for part, topics in form.TOPICS.items()}


# ── the comparison ─────────────────────────────────────────────────────────────────────────────────────────────────
def test_comparison_row_stays():
    report = check.check_reading(a.comparison(), a.COMPARISON_RECORD, a.STANDARD)
    found = review.apply({"fsb-key-attributes": {"operations": [op("remove", "s3")]}}, report)
    assert len(found.statements) == 12
    row = found.statements[2]
    assert (row["text"], row["requirement"]["mark"], row["requirement"]["id"]) == ("", form.NOT_ESTABLISHED, "KA3")
    assert found.removed[0]["text"] and found.removed[0]["requirement"]["mark"] == "in place"
    assert "s3" not in review.editor_ids(found) and review.editor_draft(found)["withheld"] == 1


def test_two_reviews_counted_apart():
    request = check.Request("comparison", standards=("ka", "kb"), requirements={
        x: a.STANDARD.requirements["fsb-key-attributes"] for x in ("ka", "kb")})
    sessions = [f"comparison-{n}" for n in range(1, 7)]
    first = a.comparison()
    answers = {s: copy.deepcopy(first[f"comparison-{n % 3 + 1}"]) for n, s in enumerate(sessions)}
    report = check.check_reading(answers, a.record(tuple(sessions)), request)
    assert review.scopes(report) == ("ka", "kb") and len(review.material(report, "kb")["statements"]) == 12
    four = [op("remove", i) for i in ids(1, 4)]
    found = review.apply({"ka": {"operations": four}, "kb": {"operations": [op("remove", "s13")]}}, report)
    assert [s["id"] for s in found.removed] == ["s13"]  # 4 of 12 is over 1 in 4, though 5 of 24 is not
    assert found.notice == {"doubted": 4, "given": 12}
    with pytest.raises(Refused):  # a statement of the other review
        review.apply({"ka": {"operations": [op("mark", "s13")]}, "kb": {"operations": []}}, report)
