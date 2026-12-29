"""What a round of reading left open (the owner's order of 2026-12-28, point 5). Pure functions: no file, no model."""

from __future__ import annotations

import time
from typing import Any

import pytest

from ingest.research import gaps
from ingest.research.gaps import Gap, Session

LOCAL = "ბანკის რეზოლუციის ფონდი"
THREE = ["bank resolution fund", "resolution fund target size", LOCAL]


def asked(*ids: str, main: tuple[str, ...] = ("q1", "q2")) -> list[dict[str, Any]]:
    return [{"id": i, "main": i in main} for i in ids]


def named(question: str, *searches: str) -> dict[str, Any]:
    return {"question": question, "searches": list(searches)}


def test_a_question_with_a_statement_is_answered() -> None:
    left = gaps.after(asked("q1", "q2"), [{"question": "q1"}, {"question": "q1"}, {"question": "q9"}], [Session(["q1", "q2"], [], [])], "Georgia")
    assert left == [Gap("q2", True, 0, False)]


def test_three_different_searches_one_in_the_official_language_close_a_question() -> None:
    def left(*searches: str, record: list[str] | None = None, country: str = "Georgia") -> list[Gap]:
        return gaps.after(asked("q1"), [], [Session(["q1"], [named("q1", *searches)], list(searches) if record is None else record)], country)

    assert left(*THREE) == []
    assert left(*THREE[:2]) == [Gap("q1", True, 2, False)]
    assert left(*THREE[:2], "resolution fund payers") == [Gap("q1", True, 3, False)]  # three, all in English
    assert left(*THREE[:2], "resolution fund payers", country="Ireland") == []  # where English is the official language
    assert left(THREE[0], "Fund  RESOLUTION, bank", LOCAL) == [Gap("q1", True, 2, True)]  # one search in other clothes
    assert left(*THREE, record=THREE[:2]) == [Gap("q1", True, 2, False)]  # a search that was never made
    assert left(*THREE, record=["fund bank  Resolution", *THREE[1:]]) == []  # found in the record all the same
    assert left("", " ", "?") == [Gap("q1", True, 0, False)]


def test_a_long_search_is_known_by_the_piece_the_record_keeps() -> None:
    long = " ".join(f"word{n}" for n in range(100))
    assert gaps.behind([named("q1", long)], [long[:400]], ["q1"]) == {"q1": [long[:400]]}  # what was searched, not what was said


def test_a_searchs_language_is_told_from_the_record_never_from_the_session() -> None:
    record = ["bank resolution fund", "resolution fund target size", "resolution fund payers"]
    said = [record[0] + " " * 400 + LOCAL * 5, *record[1:]]
    assert gaps.after(asked("q1"), [], [Session(["q1"], [named("q1", *said)], record)], "Georgia") == [Gap("q1", True, 3, False)]


@pytest.mark.parametrize("long", ["a" * 200_000, "a:" * 100_000, ":" * 200_000, "." * 200_000, "ab." * 70_000 + "1"])
def test_a_long_run_without_spaces_is_judged_at_once(long: str) -> None:
    begun = time.monotonic()
    gaps.is_local(long, "Georgia"), gaps.is_local(long, "Serbia")
    assert time.monotonic() - begun < 10


def test_a_search_counts_for_one_question_only() -> None:
    session = Session(["q1", "q2"], [named("q1", *THREE), named("q2", *THREE), named("q8", "x")], [*THREE, "x"])
    assert gaps.after(asked("q1", "q2"), [], [session], "Georgia") == [Gap("q2", True, 0, False)]
    # one named for an answered question is free for the next
    assert gaps.after(asked("q1", "q2"), [{"question": "q1"}], [session], "Georgia") == []


def test_searches_of_another_session_or_for_another_sessions_question_do_not_count() -> None:
    first, second = Session(["q1"], [named("q1", *THREE)], []), Session(["q2"], [named("q1", *THREE)], THREE)
    assert [g.question for g in gaps.after(asked("q1", "q2"), [], [first, second], "Georgia")] == ["q1", "q2"]


def test_a_session_without_an_answer_leaves_its_questions_open() -> None:
    sessions = [Session(["q1"], None, THREE), Session(["q2"], [named("q2", *THREE)], THREE)]
    assert gaps.after(asked("q1", "q2", "q3"), [], sessions, "Georgia") == [Gap("q1", True, 0, False), Gap("q3", False, 0, False)]


def test_searches_of_two_rounds_count_together_each_once() -> None:
    first = Session(["q1"], [named("q1", *THREE[:2])], THREE[:2])
    assert gaps.after(asked("q1"), [], [first, Session(["q1"], [named("q1", THREE[0])], THREE)], "Georgia") == [Gap("q1", True, 2, False)]
    assert gaps.after(asked("q1"), [], [first, Session(["q1"], [named("q1", LOCAL)], THREE)], "Georgia") == []


def test_the_main_questions_still_open_in_the_plans_order() -> None:
    left = gaps.after(asked("q1", "q2", "q3", "q4", main=("q2", "q4")), [{"question": "q2"}], [], "Georgia")
    assert [g.question for g in left] == ["q1", "q3", "q4"] and gaps.main_open(left) == ["q4"]
    assert gaps.main_open([]) == []


@pytest.mark.parametrize(("count", "shares"), [(0, []), (1, [1]), (2, [1, 1]), (5, [3, 2]), (8, [4, 4])])
def test_the_open_questions_are_shared_evenly_in_their_order(count: int, shares: list[int]) -> None:
    ids = [f"q{n}" for n in range(count)]
    found = gaps.split(ids)
    assert list(map(len, found)) == shares and [i for share in found for i in share] == ids
    assert [len(share) for share in gaps.split([*map(str, range(7))], 3)] == [3, 2, 2]


@pytest.mark.parametrize(("weights", "shares"), [
    ([1] * 7, [3, 2, 2]), ([9, 9, 9, 1, 1, 1], [1, 1, 4]), ([1, 1, 1, 9], [2, 1, 1]), ([1, 1, 1, 1, 1, 30], [3, 2, 1]), ([5], [1]), ([5, 1], [1, 1]), ([], [])])
def test_questions_are_shared_evenly_by_their_weight_in_their_order(weights: list[int], shares: list[int]) -> None:
    ids = [f"q{n}" for n in range(len(weights))]
    found = gaps.split_by_weight(dict(zip(ids, weights)), 3)
    assert [len(share) for share in found] == shares and [q for share in found for q in share] == ids


@pytest.mark.parametrize(("country", "search", "is_local"), [
    ("Georgia", "საბანკო კანონი", True), ("Republic of Georgia", "MREL მოთხოვნა ბანკი", True), ("Georgia (country)", "ბანკი", True),
    ("Georgia", "Georgian banking law", False), ("Georgia", "закон о банках", False), ("Georgia", "bank resolution law ბანკი", False),
    ("Georgia", "site:nbg.gov.ge რეზოლუცია", True), ("Georgia", "nbg.gov.ge", False), ("Georgia", "2024 5%", False),
    ("the Kyrgyz Republic", "закон о банках", True), ("Ukraine", "гарантування вкладів", True), ("Ukraine", "deposit guarantee law", False),
    ("Greece", "νόμος τράπεζες", True), ("Armenia", "բանկերի մասին օրենք", True), ("Egypt", "قانون البنوك", True), ("Israel", "חוק הבנקים", True),
    ("Japan", "預金保険法", True), ("Japan", "ペイオフ", True), ("China", "存款保险条例", True), ("South Korea", "예금자보호법", True),
    ("Thailand", "กฎหมายธนาคาร", True), ("Japan", "deposit insurance act", False),
    # by words, where the script proves nothing
    ("Serbia", "zakon o sanaciji banaka", True), ("Serbia", "закон о банкама", True), ("Serbia", "bank resolution Serbia", False),
    ("Serbia", "IMF FSAP Serbia", False), ("Serbia", "NBS bank resolution fund size", False),
    ("Germany", "Sanierungs- und Abwicklungsgesetz Einlagensicherung", True), ("Germany", "the law on the recovery of banks", False),
    ("France", "loi résolution bancaire", True), ("France", "loi resolution bancaire France", True), ("Türkiye", "Türkiye banking law", False),
    ("Türkiye", "mevduat sigortası fonu", True), ("Uzbekistan", "banklar toʻgʻrisidagi qonun", True), ("Atlantis", "central bank law", False),
    ("Atlantis", "lex bancorum", True),
])
def test_whether_a_search_is_in_the_official_language(country: str, search: str, is_local: bool) -> None:
    assert gaps.is_local(search, country) is is_local


def test_where_english_is_the_official_language_no_other_is_asked_for() -> None:
    assert [gaps.needs_local_search(c) for c in ("the United Kingdom", "IRELAND", "Georgia", "Atlantis")] == [False, False, True, True]
