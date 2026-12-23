"""PLAN-0006 T3 (SPEC-0019 REQ-1905, AC-1902 job side): the focus topics of the Radar items are counted by code from
one rules file, on the 191 titles of the evidence file §5 (no FINMA title: this repository is public). The site's own
counting (T17) must give the same numbers on the same fixture."""

from __future__ import annotations

import dataclasses
import datetime as dt
import json
from collections import Counter
from pathlib import Path

import pytest

from ingest import newsletter_topics as T

FIXTURE = Path(__file__).parent / "fixtures" / "newsletter" / "radar_titles_2026-11-22_2026-12-21.json"

# Evidence §5 "Suggestions the code would show", less the two items the tried table let through although REQ-1906 (a)
# leaves their kind out: a BIS working paper (AI 6 -> 5) and a Bank Secrecy Act statement (Supervision 18 -> 17).
EXPECTED = [
    ("Supervision", 17), ("Financial stability", 16), ("Capital and Basel", 11), ("Resolution", 8),
    ("Crypto and stablecoins", 7), ("AI", 5), ("Payments and fintech", 5), ("Cyber and operational resilience", 2),
    ("Deposit insurance", 1),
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


def test_the_fixture_is_the_evidence_period_without_finma() -> None:
    by_source = Counter(i.source_id for i in fixture_items())
    assert by_source == {"boe": 48, "bis": 27, "fdic": 22, "adb": 20, "eib": 17, "ecb": 15, "fed": 13, "eba": 10,
                         "fsb": 10, "srb": 5, "aiib": 4}  # evidence §5, "By institution"
    assert "finma" not in FIXTURE.read_text(encoding="utf-8").lower()


def test_topic_counts_on_the_shared_fixture_largest_first() -> None:
    assert T.topic_counts(fixture_items()) == EXPECTED


def test_a_title_stored_twice_by_one_institution_counts_once() -> None:
    items = fixture_items()
    twin = next(i for i in items if i.title.startswith("SRB finalises operational guidance"))
    again = dataclasses.replace(twin, link=twin.link + "?again", title=twin.title.upper() + " ")
    assert T.topic_counts([*items, again]) == EXPECTED
    elsewhere = dataclasses.replace(again, source_id="fsb")  # another institution's item is another item
    assert dict(T.topic_counts([*items, elsewhere]))["Resolution"] == 9


def test_titles_without_latin_letters_are_not_taken_for_one_another() -> None:
    assert len(T.unique_items([item("报告", link="https://x.test/1"), item("Доклад", link="https://x.test/2")])) == 2


def test_left_out_kinds_are_not_counted() -> None:
    assert T.topic_counts([item("General insurance stress test", "boe")]) == []
    assert T.topic_counts([item("A bank stress test", "boe")]) == [("Stress tests", 1)]


@pytest.mark.parametrize(("title", "source_id", "link", "kind"), [
    ("Federal Reserve Board issues enforcement action with former employee of a bank", "fed", "", "enforcement"),
    ("FDIC Publishes Enforcement Orders for October 2026", "fdic", "", "enforcement"),
    ("Staff Working Paper No. 1,223", "boe", "", "academic paper"),
    ("Drivers of credit risk", "boe", "https://www.bankofengland.co.uk/working-paper/2026/drivers", "academic paper"),
    ("AI misalignment", "bis", "https://www.bis.org/publications/working-paper-1405-ai", "academic paper"),
    ("New rules for insurers", "boe", "", "insurance"),
    ("New MiFID guidance", "esrb", "", "securities"),
    ("Anti-money laundering guidance", "eba", "", "AML"),
    ("Joint Statement of Supervisory Policy for Bank Secrecy Act Reporting", "fdic", "", "AML"),
    ("ADB Approves $650 Million Loan", "adb", "", "development bank announcement"),
    ("€30 million in EU grants for water", "eib", "", "development bank announcement"),
    ("ADB Appoints a Director General", "adb", "", "development bank announcement"),
    # not of a left-out kind
    ("FDIC updates its deposit insurance rule", "fdic", "", None),
    ("Agencies issue final capital rule on loans above $10 billion", "fed", "", None),
    ("Final stablecoins policy statement", "boe", "https://www.bankofengland.co.uk/paper/2026/ps/final", None),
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
