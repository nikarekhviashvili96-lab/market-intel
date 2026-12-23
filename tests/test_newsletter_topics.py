"""PLAN-0006 T3 (SPEC-0019 REQ-1905, AC-1902 job side): the focus topics of the Radar items are counted by code from
one rules file, on a fixture of 75 titles: the 191 of the evidence file §5 minus the rows of the institutions whose
terms do not allow their text to be given to the writer (this repository is public). The site's own counting (T17)
must give the same numbers on the same fixture. Every other title in this file is invented."""

from __future__ import annotations

import dataclasses
import datetime as dt
import json
from collections import Counter
from pathlib import Path

import pytest

from ingest import newsletter_topics as T

FIXTURE = Path(__file__).parent / "fixtures" / "newsletter" / "radar_titles_2026-11-22_2026-12-21.json"

# The evidence's own scoring gives these counts for the same 75 rows, but for one: AI is 4, not 5, because a BIS
# working paper is of a left-out kind (REQ-1906 a) and the tried table let it through.
EXPECTED = [
    ("Financial stability", 10), ("Capital and Basel", 9), ("Supervision", 8), ("AI", 4),
    ("Crypto and stablecoins", 4), ("Payments and fintech", 2), ("Resolution", 1),
    ("Cyber and operational resilience", 1),
]
STANDARD = {
    "Resolution": 1, "Recovery planning": 1, "Deposit insurance": 1,
    "Capital and Basel": 2, "Liquidity": 2, "Stress tests": 2, "Supervision": 2,
    "Financial stability": 3,
    "AI": 4, "Crypto and stablecoins": 4, "Cyber and operational resilience": 4, "Payments and fintech": 4,
}


def fixture_items() -> list[T.RadarItem]:
    return [T.RadarItem(**{**row, "published_at": dt.datetime.fromisoformat(row["published_at"])})
            for row in json.loads(FIXTURE.read_text(encoding="utf-8"))]


def item(title: str, source_id: str = "fsb", link: str = "https://x.test/1", category: str = "Publication",
         when: str = "2026-12-10T09:00:00+00:00") -> T.RadarItem:
    return T.RadarItem(source_id, source_id.upper(), category, title, link, dt.datetime.fromisoformat(when))


def test_the_fixture_holds_only_institutions_whose_terms_allow_it() -> None:
    by_source = Counter(i.source_id for i in fixture_items())
    assert by_source == {"bis": 27, "ecb": 15, "fed": 13, "eba": 10, "fsb": 10}  # evidence §5, "By institution"


def test_topic_counts_on_the_shared_fixture_largest_first() -> None:
    assert T.topic_counts(fixture_items()) == EXPECTED


def test_a_title_stored_twice_by_one_institution_counts_once() -> None:
    items = fixture_items()
    twin = next(i for i in items if i.title.startswith("The EBA consults on amendments"))
    again = dataclasses.replace(twin, link=twin.link + "?again", title=twin.title.upper() + " ")
    assert T.topic_counts([*items, again]) == EXPECTED
    elsewhere = dataclasses.replace(again, source_id="fsb")  # another institution's item is another item
    assert dict(T.topic_counts([*items, elsewhere]))["Resolution"] == 2


def test_titles_without_latin_letters_are_not_taken_for_one_another() -> None:
    assert len(T.unique_items([item("报告", link="https://x.test/1"), item("Доклад", link="https://x.test/2")])) == 2


def test_left_out_kinds_are_not_counted() -> None:
    assert T.topic_counts([item("Stress test of insurers in an invented storm")]) == []
    assert T.topic_counts([item("Stress test of banks in an invented storm")]) == [("Stress tests", 1)]


@pytest.mark.parametrize(("title", "source_id", "link", "kind"), [
    ("Federal Reserve Board issues enforcement action with former employee of a bank", "fed", "", "enforcement"),
    ("Invented list of enforcement orders", "one", "", "enforcement"),
    ("Invented staff working paper", "one", "", "academic paper"),
    ("Invented study of lending", "one", "https://x.test/working-paper/2026/lending", "academic paper"),
    ("AI misalignment", "bis", "https://www.bis.org/publications/working-paper-1405-ai", "academic paper"),
    ("Invented rulebook for insurers", "one", "", "insurance"),
    ("New MiFID guidance", "esrb", "", "securities"),
    ("Anti-money laundering guidance", "eba", "", "AML"),
    ("Invented note on the Bank Secrecy Act", "one", "", "AML"),
    # the rule holds for the development banks alone, so these three carry a real source id
    ("Invented lighthouse gets $7", "adb", "", "development bank announcement"),
    ("Invented bridge gets €7", "eib", "", "development bank announcement"),
    ("Invented bank appoints a lighthouse keeper", "aiib", "", "development bank announcement"),
    # not of a left-out kind
    ("Invented rule on deposit insurance", "one", "", None),
    ("Invented capital rule on loans above $7", "one", "", None),
    ("Invented policy statement on tokens", "one", "https://x.test/paper/2026/ps/tokens", None),
])
def test_the_left_out_kinds_of_the_owner_are_recognised(title: str, source_id: str, link: str, kind: str | None) -> None:
    assert T.left_out_kind(item(title, source_id, link or "https://x.test/1")) == kind


def test_each_focus_topic_belongs_to_one_of_the_four_standard_topics() -> None:
    assert {f: T.standard_topic(f) for f in T.focus_topics()} == STANDARD
    assert T.STANDARD_TOPICS == {
        1: "Recovery, Resolution and Deposit Insurance", 2: "Banking Supervision and Capital",
        3: "Financial Stability", 4: "Fintech, AI and Cyber"}


def test_an_item_gets_at_most_one_focus_topic() -> None:
    # names resolution, liquidity and AI: the first rule of the table wins, and it is counted under that one alone
    both = item("Liquidity in resolution and the use of AI")
    assert T.focus_topic(both.title) == "Resolution"
    assert T.topic_counts([both]) == [("Resolution", 1)]
    assert T.focus_topic("Monetary policy decisions") is None
    items = [i for i in T.unique_items(fixture_items()) if T.left_out_kind(i) is None]
    assert sum(n for _, n in T.topic_counts(items)) == sum(T.focus_topic(i.title) is not None for i in items)
