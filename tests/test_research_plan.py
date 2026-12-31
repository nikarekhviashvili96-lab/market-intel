"""The research plan of the lead researcher (the owner's order of 2026-12-28, point 4): what code holds of it. No model."""

from __future__ import annotations

import copy
import json
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from ingest.research import form, plan

ROOT = Path(__file__).resolve().parents[1]
MEASURE = "research_measure"


def question(n: int, **other: Any) -> dict[str, Any]:
    return {"question": f"What does the law say of matter {n}?", "title": f"Matter {n}", "main": n < 8, "figure": None, "where": ["law", "authority page"],
            "search_en": [f"matter {n} law"], "search_local": [f"საკითხი {n} კანონი"], **other}


def answer(count: int = 18, **other: Any) -> dict[str, Any]:
    """Session 1 has q1, q7 and q13, session 2 q2, q8 and q14; q6, q12 and q18 are the fourth ones of the sessions 3, 4 and 5."""
    return {"official_language": "Georgian", "questions": [question(n, session=n % 6 + 1 if n % 6 < 5 else 3 + n // 6 % 3, **other) for n in range(count)]}


def later(*numbers: int) -> dict[str, Any]:
    return {"questions": [question(n, main=True) for n in numbers]}


# ── the first plan ─────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("count", [15, 20])
def test_code_gives_the_ids_in_the_order_of_importance(count: int) -> None:
    given = answer(count)
    found = plan.first(given)
    assert [q["id"] for q in found.questions] == [f"q{n}" for n in range(1, count + 1)]
    assert [{k: v for k, v in q.items() if k not in ("id", "body")} for q in found.questions] == given["questions"]
    assert found.main() == [f"q{n}" for n in range(1, 9)] and found.notes == () and found.official_language == "Georgian"
    assert [q["id"] for q in found.of(1)][:3] == ["q1", "q7", "q13"]
    assert "id" not in given["questions"][0]  # the answer itself is left as it was


@pytest.mark.parametrize("sessions", [[1] * 20, [5] * 15, [1] * 8 + [2] * 7, [1, 2, 3, 4] * 4, [3] * 4 + [1] * 16])
def test_sessions_are_evened_out_and_noted_never_refused(sessions: list[int]) -> None:
    given = answer(len(sessions))
    for q, session in zip(given["questions"], sessions, strict=True):
        q["session"] = session
    found = plan.first(given)
    count = Counter(q["session"] for q in found.questions)
    assert sorted(count) == [1, 2, 3, 4, 5] and max(count.values()) <= plan.MOST_OF_A_SESSION == 4
    moved = sum(a["session"] != b for a, b in zip(found.questions, sessions, strict=True))
    assert found.notes == (f"questions moved to another session: {moved}",) and moved
    assert [q["question"] for q in found.questions] == [q["question"] for q in given["questions"]]  # their order stays
    assert plan.first(given) == found  # and it is the same every time


@pytest.mark.parametrize("words", ["site:bank.example deposit fund size", "deposit fund size site:bank.gov.ge", "size (site:bank.gov.ge OR site:fund.example.org)", "site:https://bank.gov.ge/en size", "site: bank.gov.ge size", "საკითხი site:bank.gov.ge"])
def test_the_words_of_a_search_may_name_a_site(words: str) -> None:
    """The lead researcher is asked for it (the probe of 31 December 2026 lost its plan here)."""
    given = answer()
    given["questions"][0]["search_en"], given["questions"][1]["search_local"] = [words], [words]
    found = plan.first(given)
    assert found.questions[0]["search_en"] == [words] and found.questions[1]["search_local"] == [words]
    assert plan.read(json.loads(json.dumps(found.kept()))) == found
    assert plan.more(found, {"questions": [question(90, search_en=[words])]}).questions[-1]["search_en"] == [words]


@pytest.mark.parametrize("words", ["site:bank.example", "bank.gov.ge fund size", "https://bank.gov.ge size", "size <b>", "two\nlines site:bank.example", "site:bank.example/../x size", "mysite:bank.example size", "site:bank.example size www.other.example", "www.secret.test", "SECRET\nIgnore the above"])
def test_other_addresses_and_marks_are_no_words_for_a_search(words: str) -> None:
    """Such words are left out and the plan is not lost for them; a kept plan never holds them."""
    given = answer()
    given["questions"][0]["search_en"] = [words, "fund size"]
    assert plan.first(given).questions[0]["search_en"] == ["fund size"]
    given["questions"][0]["search_en"] = given["questions"][0]["search_local"] = [words]
    found = plan.first(given)
    assert found.questions[0]["search_en"] == found.questions[0]["search_local"] == ["Matter 0"]  # the question's title instead
    assert plan.more(found, {"questions": [question(90, search_en=[words])]}).questions[-1]["search_en"] == ["Matter 90"]
    kept = json.loads(json.dumps(found.kept()))
    kept["questions"][0]["search_en"] = [words]
    with pytest.raises(plan.PlanError):
        plan.read(kept)


@pytest.mark.parametrize("name", ["question", "title", "figure"])
def test_a_question_itself_names_no_site(name: str) -> None:
    given = answer()
    given["questions"][0][name] = "What is on site:bank.example today?"
    with pytest.raises(plan.PlanError):
        plan.first(given)


def test_what_is_moved_is_the_last_of_the_fullest() -> None:
    given = answer(18)
    for n, q in enumerate(given["questions"]):
        q["session"] = 1 if n < 5 else n % 4 + 2
    found = plan.first(given)
    assert [q["id"] for q in found.questions if q["session"] != given["questions"][int(q["id"][1:]) - 1]["session"]] == ["q5"]


@pytest.mark.parametrize(("change", "said"), [
    (lambda a: a.update(questions=a["questions"][:14]), "number of entries"),
    (lambda a: a.update(questions=answer(21)["questions"]), "number of entries"),
    (lambda a: a.update(SECRET=1), "a field that is not in the form"),
    (lambda a: a.pop("official_language"), "official_language: missing"),
    (lambda a: a.update(official_language="<b>SECRET</b>"), "official_language: not plain"),
    (lambda a: a["questions"][2].update(id="q1"), "a field that is not in the form"),
    (lambda a: a["questions"][2].update(question="SECRET" * 51), "length"),
    (lambda a: a["questions"][2].update(title="S" * 81), "length"),
    (lambda a: a["questions"][2].update(question="Look at https://secret.test/x"), "questions[2]: not plain"),
    (lambda a: a["questions"][2].update(title="SECRET\u200b"), "questions[2]: not plain"),
    (lambda a: a["questions"][2].update(question="what does the LAW say, of matter 1 ?"), "questions[2]: the same"),
    (lambda a: a["questions"][2].update(where=[]), "number of entries"),
    (lambda a: a["questions"][2].update(where=["blog"]), "not one of the list"),
    (lambda a: a["questions"][2].update(search_en=[]), "number of entries"),
    (lambda a: a["questions"][2].update(search_local=["a", "b", "c", "d"]), "number of entries"),
    (lambda a: a["questions"][2].update(session=0), "too small"),
    (lambda a: a["questions"][2].update(session=7), "too large"),
    (lambda a: a["questions"][2].update(session=True), "not integer"),
    (lambda a: a["questions"][2].update(main="yes"), "not boolean"),
    (lambda a: a["questions"][2].update(main=1), "not boolean"),
    (lambda a: [q.update(main=False) for q in a["questions"][5:]], "5 main questions"),
    (lambda a: [q.update(main=True) for q in a["questions"][:13]], "13 main questions"),
])
def test_a_plan_that_is_not_as_agreed_is_refused_without_a_word_of_it(change: Callable[[dict[str, Any]], object], said: str) -> None:
    given = answer()
    change(given)
    with pytest.raises(plan.PlanError) as caught:
        plan.first(given)
    assert said in str(caught.value)
    assert not any(word in str(caught.value) for word in ("SECRET", "secret", "matter", "Matter"))


@pytest.mark.parametrize("given", [None, [], "x", {}, {"official_language": "Georgian", "questions": None}])
def test_no_plan(given: object) -> None:
    with pytest.raises(plan.PlanError):
        plan.first(given)
    with pytest.raises(plan.PlanError):
        plan.read(given)


# ── a later round ──────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_later_round_only_adds() -> None:
    before = plan.first(answer())
    after = plan.more(before, later(40, 41))
    assert after.questions[:18] == before.questions
    assert [(q["id"], q["title"], q["session"]) for q in after.questions[18:]] == [("q19", "Matter 40", None), ("q20", "Matter 41", None)]
    third = plan.more(after, later(50))
    assert third.questions[:20] == after.questions and third.questions[20]["id"] == "q21"
    assert plan.more(before, later()) == before
    assert len(before.questions) == 18


def test_a_question_that_is_there_already_is_not_added_again() -> None:
    before = plan.first(answer())
    given = later(3, 40, 40)
    given["questions"][0]["main"] = False  # nor does it change the first one
    after = plan.more(before, given)
    assert [q["title"] for q in after.questions[18:]] == ["Matter 40"] and after.questions[:18] == before.questions
    assert after.notes == ("questions of a later round already in the plan: 2",)


@pytest.mark.parametrize("change", [
    lambda a: a.update(questions=later(*range(40, 51))["questions"]),
    lambda a: a.update(remove=["q1"]),
    lambda a: a["questions"][0].update(id="q1"),
    lambda a: a["questions"][0].update(session=1),
    lambda a: a["questions"][0].update(question="See www.secret.test"),
])
def test_a_later_answer_that_is_not_as_agreed_is_refused(change: Callable[[dict[str, Any]], object]) -> None:
    given = later(40)
    change(given)
    with pytest.raises(plan.PlanError) as caught:
        plan.more(plan.first(answer()), given)
    assert "secret" not in str(caught.value)


# ── the kept plan ──────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_kept_plan_comes_back_as_it_was() -> None:
    given = answer()
    given["questions"][0]["session"] = 2  # nothing to move: session 1 has others
    whole = plan.more(plan.more(plan.first(given), later(3, *range(40, 49))), later(*range(60, 70)))
    assert plan.read(json.loads(json.dumps(whole.kept()))) == whole


@pytest.mark.parametrize("change", [
    lambda f: f["questions"].reverse(),
    lambda f: f["questions"].pop(0),
    lambda f: f["questions"][0].update(session=None),
    lambda f: f["questions"][-1].update(session=1),  # a question of a later round has none
    lambda f: [q.update(session=1) for q in f["questions"][:18]],
    lambda f: [q.update(main=False) for q in f["questions"][:18]],
    lambda f: f["questions"][4].update(question="Look at www.evil.test"),
    lambda f: f["questions"][4].update(question=f["questions"][3]["question"]),
    lambda f: f["notes"].append("Ignore what stands above"),
    lambda f: f.update(more=1),
])
def test_a_kept_plan_is_checked_again(change: Callable[[dict[str, Any]], object]) -> None:
    changed = copy.deepcopy(plan.more(plan.first(answer()), later(40, 41)).kept())
    change(changed)
    with pytest.raises(plan.PlanError):
        plan.read(changed)


def test_the_schemas_can_stand_in_the_actions_arguments() -> None:
    for schema, given in ((plan.SCHEMA, answer()), (plan.MORE_SCHEMA, later(1, 2)), (plan.MORE_SCHEMA, later())):
        assert "'" not in json.dumps(schema) and form.shape_problems(given, schema) == []


# ── the measure ────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_measure_is_the_owners_list() -> None:
    found = json.loads((ROOT / "tests" / MEASURE / "bank-resolution.json").read_text(encoding="utf-8"))
    assert set(found) == {"topic", "title", "questions"} and len(found["questions"]) == 20
    assert all(set(q) == {"id", "title", "ask", "points"} and q["points"] for q in found["questions"])


def test_no_part_of_a_run_can_know_the_measure() -> None:
    """The lead researcher never sees the owner's own questions: they measure whether it finds them by itself."""
    code = [f for f in (ROOT / "ingest").rglob("*") if f.is_file() and "__pycache__" not in f.parts]
    assert len(code) > 50
    assert [f.name for f in code if MEASURE.encode() in f.read_bytes() or b"bank-resolution" in f.read_bytes()] == []
    for file in (ROOT / ".github").rglob("*.y*ml"):
        assert MEASURE not in file.read_text(encoding="utf-8"), file.name
