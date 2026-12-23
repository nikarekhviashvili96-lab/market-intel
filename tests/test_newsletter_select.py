"""PLAN-0006 T3 (SPEC-0019 REQ-1906; AC-1903, AC-1915 selection part; ADR-0110 decision 4): the shortlist the writer is
given — 24 plus up to 4 flagged left-out kinds, chosen by points in code. Pure functions; the terms table is a stub."""

from __future__ import annotations

import datetime as dt
from collections import Counter

import pytest

from ingest import newsletter_topics as T
from ingest.newsletter_select import Candidate, Selection, select
from tests.test_newsletter_topics import fixture_items, item


def everyone(source_id: str) -> bool:
    return True


def main_and_flagged(chosen: Selection) -> tuple[list[Candidate], list[Candidate]]:
    return ([c for c in chosen.candidates if c.left_out is None], [c for c in chosen.candidates if c.left_out])


def by_title(chosen: Selection, start: str) -> Candidate:
    return next(c for c in chosen.candidates if c.title.startswith(start))


@pytest.mark.parametrize("focus", [frozenset(), frozenset({"Resolution"})])
def test_the_shortlist_is_24_plus_4_and_4_per_institution(focus: frozenset[str]) -> None:
    main, flagged = main_and_flagged(select(fixture_items(), everyone, focus))
    assert len(main) == 24 and len(flagged) == 4
    assert max(Counter(c.source_id for c in main).values()) == 4
    kinds = {i.link: T.left_out_kind(i) for i in fixture_items()}
    assert all(kinds[link] is None for c in main for link in c.links)
    assert all(kinds[link] == c.left_out for c in flagged for link in c.links)
    assert "development bank announcement" in {c.left_out for c in flagged}


def test_no_known_left_out_item_is_an_unflagged_candidate() -> None:
    # judged by reading the titles and links, not by the rules: these two scored 6 in the evidence's table
    main, _ = main_and_flagged(select(fixture_items(), everyone))
    assert not [c.title for c in main if "Bank Secrecy Act" in c.title or "/working-paper" in c.link]


def test_the_points_are_those_of_the_evidence_ranking() -> None:
    chosen = select(fixture_items(), everyone)
    for start, points in (("SRB finalises operational guidance", 9), ("Final sterling-denominated", 8),
                          ("Agencies issue final rules", 8), ("Crisis readiness", 8), ("The EBA consults", 8),
                          ("Eurosystem position paper", 7), ("Global Monitoring Report", 7),
                          ("Financial Stability Report", 7)):
        assert by_title(chosen, start).points == points, start


@pytest.mark.parametrize(("title", "category", "points"), [
    ("Final rule on capital", "News", 8),  # 5 + 3
    ("Consultation on capital", "News", 7),  # 4 + 3
    ("Annual report on capital", "News", 7),
    ("Guidance on capital", "News", 6),  # 3 + 3
    ("Speech on capital", "News", 4),  # 1 + 3
    ("Statistics on capital", "News", 3),  # 0 + 3
    ("Guidance on resolution", "News", 7),  # 3 + 3 + 1 for topic 1
    ("Guidance on banknotes", "News", 1),  # 3 - 2
])
def test_points_by_kind_of_document_and_topic(title: str, category: str, points: int) -> None:
    assert select([item(title, category=category)], everyone).candidates[0].points == points


def test_the_focus_changes_the_points_of_the_ticked_topic_only() -> None:
    every = [i for i in fixture_items() if i.source_id in ("srb", "ecb")]  # few enough that all stay on the list
    small = [i for n, i in enumerate(every) if n % 3 == 0]
    plain = {c.link: c for c in select(small, everyone).candidates}
    ticked = {c.link: c for c in select(small, everyone, {"Resolution"}).candidates}
    both = plain.keys() & ticked.keys()
    assert any(plain[link].focus == "Resolution" for link in both) and any(plain[k].focus != "Resolution" for k in both)
    for link in both:
        assert ticked[link].points - plain[link].points == (3 if plain[link].focus == "Resolution" else 0)


def test_an_unknown_focus_topic_is_refused() -> None:
    with pytest.raises(ValueError, match="Weather"):
        select([], everyone, {"Weather"})


def test_the_two_fsb_items_of_one_report_are_one_candidate_with_two_links() -> None:
    chosen = select(fixture_items(), everyone)
    report = [c for c in chosen.candidates if c.title.startswith("Global Monitoring Report")]
    stored = {i.link for i in fixture_items() if i.title.startswith("Global Monitoring Report")}
    assert len(stored) == 2 and len(report) == 1
    assert report[0].title == "Global Monitoring Report on Nonbank Financial Intermediation 2026"
    assert set(report[0].links) == stored and report[0].links[0] == report[0].link


def test_items_are_merged_only_within_one_institution_one_day_and_most_words() -> None:
    a, b = "Guidance on bank capital buffers", "Guidance on bank capital buffers: annex"
    one = select([item(a, link="https://x.test/a"), item(b, link="https://x.test/b")], everyone)
    assert len(one.candidates) == 1
    for other in (item(b, "eba", "https://x.test/b"), item(b, link="https://x.test/b", when="2026-12-11T00:00:00+00:00"),
                  item("Guidance on the liquidity of funds", link="https://x.test/b")):
        assert len(select([item(a, link="https://x.test/a"), other], everyone).candidates) == 2


def test_a_left_out_item_is_never_merged_into_an_unflagged_one() -> None:
    chosen = select([item("Guidance on bank capital buffers", link="https://x.test/a"),
                     item("Guidance on bank capital buffers", link="https://x.test/working-paper/b")], everyone)
    assert sorted(len(c.links) for c in chosen.candidates) == [1, 1]


def test_a_title_stored_again_on_another_day_takes_one_place() -> None:
    chosen = select([item("Guidance on capital", link="https://x.test/a"),
                     item("Guidance on capital", link="https://x.test/b", when="2026-12-12T00:00:00+00:00")], everyone)
    assert [c.link for c in chosen.candidates] == ["https://x.test/a"]


def test_the_order_of_the_input_does_not_matter() -> None:
    items = fixture_items()
    assert select(items, everyone) == select(items[::-1], everyone)


WORDS = ("alpha", "bravo", "charlie", "delta")


def liquidity_items() -> list[T.RadarItem]:
    """32 reports on liquidity, 4 from each of 8 institutions: 6 points each, 9 with the focus."""
    return [item(f"Liquidity guidance {w} {w}{n} {w}x {w}y {w}z", f"bank{n}", f"https://x.test/{n}{w}")
            for n in range(8) for w in WORDS]


def test_a_focus_never_hides_a_top_story() -> None:
    top = item("Final rule on capital", "fed", "https://x.test/top", when="2026-12-01T00:00:00+00:00")  # 8 points
    also = item("Guidance on capital", "ecb", "https://x.test/also", when="2026-12-01T00:00:00+00:00")  # 6, not in the 5
    chosen = select([*liquidity_items(), top, also], everyone, {"Liquidity"})
    assert len(chosen.candidates) == 24
    assert sum(c.points > 8 for c in select([*liquidity_items(), top], everyone, {"Liquidity"}).candidates) == 23
    assert top.link in {c.link for c in chosen.candidates}
    assert also.link not in {c.link for c in chosen.candidates}


def test_the_five_top_stories_keep_the_limit_of_four_per_institution() -> None:
    six = [item(f"Final rule on capital {w} {w}a {w}b {w}c {w}d {w}e", "fed", f"https://x.test/f{w}")
           for w in (*WORDS, "echo", "foxtrot")]
    chosen = select([*liquidity_items(), *six], everyone, {"Liquidity"})
    assert Counter(c.source_id for c in chosen.candidates)["fed"] == 4


def test_a_source_marked_no_is_taken_out_before_the_shortlist_is_chosen() -> None:
    items = fixture_items()
    asked: list[str] = []

    def not_the_srb(source_id: str) -> bool:
        asked.append(source_id)
        return source_id != "srb"

    before, after = select(items, everyone), select(items, not_the_srb)
    assert any(c.source_id == "srb" for c in before.candidates)
    assert all(c.source_id != "srb" for c in after.candidates)
    assert len(main_and_flagged(after)[0]) == 24  # its places went to others
    assert {c.link for c in after.withheld} == {i.link for i in items if i.source_id == "srb"}
    assert [c.points for c in after.withheld] == sorted((c.points for c in after.withheld), reverse=True)
    assert before.withheld == () and set(asked) == {i.source_id for i in items}


def test_a_withheld_item_of_a_left_out_kind_is_not_listed_either() -> None:
    chosen = select([item("ADB Approves $650 Million Loan", "adb"), item("ADB report on bank capital", "adb",
                                                                          "https://x.test/2")], lambda s: False)
    assert chosen.candidates == () and [c.link for c in chosen.withheld] == ["https://x.test/2"]


def test_a_quiet_period_gives_a_short_list_and_no_error() -> None:
    assert select([], everyone) == Selection((), ())
    assert len(select([item("Guidance on capital")], everyone).candidates) == 1


def test_the_newest_comes_first_among_equal_points() -> None:
    old = item("Guidance on bank capital", link="https://x.test/old", when="2026-12-01T00:00:00+00:00")
    new = item("Report about leverage ratio", link="https://x.test/new", when="2026-12-09T00:00:00+00:00")
    assert [c.link for c in select([old, new], everyone).candidates] == [new.link, old.link]
    assert select([old], everyone).candidates[0].published_at == dt.datetime(2026, 12, 1, tzinfo=dt.UTC)
