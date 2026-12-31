"""D-769 point 4: a better choice of peers, one score from everything that speaks for a pair. Every company, code, word and amount here is
INVENTED."""

from __future__ import annotations

import re
from dataclasses import replace
from decimal import Decimal
from pathlib import Path

from ingest.companies import peer_score, peers
from ingest.companies.peer_score import Facts
from ingest.companies.peers import Named
from tests.test_companies_migration import statements
from tests.test_companies_peers import BN, OWN, filer

LINK = "https://www.sec.gov/Archives/edgar/data/2/000000000226000001/a.htm"
MIGRATION = re.sub(r"--[^\n]*", "", (Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20261231000900_spec0026_peer_score.sql").read_text(encoding="utf-8"))


def test_the_migration_takes_the_words_of_the_code_and_touches_only_the_two_tables_of_the_peers() -> None:
    found = statements(MIGRATION)
    forms = (r"alter table companies\.peer_proposals drop constraint peer_proposals_(?:evidence_check|check1?)", r"alter table companies\.(?:peer_proposals|filers) add (?:constraint|column) .*",
             r"create or replace view companies\.peer_proposals_current with \(security_invoker = true\) as select p\.\* from .*", r"grant insert \([\w, ]+\) on companies\.(?:filers|peer_proposals) to ingest_writer")
    assert [one for one in found if not any(re.fullmatch(form, one) for form in forms)] == [] and len(found) == 3 + 2 + 1 + 2
    lists = [re.findall(r"'([^']+)'", one) for one in re.findall(r"evidence (?:not )?in \(([^)]*)\)", MIGRATION)]
    strong = [peers.NAMED, peer_score.NAMED_BY, peer_score.SELLS]
    assert lists == [[*strong, *peers.EVIDENCE[1:]], strong, list(peers.WEAK), strong[:2]]
    assert f"at most {peer_score.WORDS} words" in (Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20261231000900_spec0026_peer_score.sql").read_text(encoding="utf-8")
GADGETS = {"gadgets": 900, "widgets": 700, "sprockets": 500}


def chosen(others: list[peers.Filer], facts: dict[str, Facts], own: peers.Filer = OWN) -> list[tuple[str, str]]:
    return [(one.peer.cik, one.peer.evidence) for one in peer_score.propose(own, others, facts)]


# ── what they sell ─────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_description_is_the_part_between_item_1_and_the_next_item_and_not_the_table_of_contents() -> None:
    page = ["Item 1.", "Business", "3", "Item 1A.", "Risk Factors", "9", "Item 1. Business", "We make gadgets.", "We sell widgets.", "Item 1A. Risk Factors", "Risks are many."]
    assert peer_score.business(page) == "We make gadgets. We sell widgets."
    assert peer_score.business(["We make gadgets.", "Item 7. Discussion"]) == "", "a report without the headings has no description"
    assert len(peer_score.business(["ITEM 1 \u2013 BUSINESS", "gadget " * 50_000, "Item 2. Properties"])) == peer_score.MOST_LETTERS


def test_a_word_weighs_by_its_rarity_and_one_that_a_single_report_uses_is_dropped() -> None:
    counts = {str(n): peer_score.counted(text) for n, text in enumerate(("Gadgets gadgets WIDGETS services <b>x</b> 123", "gadgets services onlyhere", "services tractors", "services tractors"))}
    found = peer_score.weights(counts)
    assert set(found["0"]) == {"gadgets"} and "services" not in found["1"] and "onlyhere" not in found["1"], "everybody's word and a lone word say nothing"
    assert found == peer_score.weights(dict(reversed(counts.items()))) and all(type(value) is int for value in found["0"].values())
    many = {str(n): peer_score.counted(" ".join(f"word{chr(97 + n % 3)}{chr(97 + m // 26)}{chr(97 + m % 26)}" for m in range(200))) for n in range(6)}
    assert all(len(words) == peer_score.WORDS for words in peer_score.weights(many).values())


def test_likeness_is_a_cosine_and_names_the_shared_words() -> None:
    assert peer_score.likeness(GADGETS, GADGETS) == (Decimal("1.000"), ("gadgets", "widgets", "sprockets"))
    assert peer_score.likeness(GADGETS, {"tractors": 5}) == (Decimal("0.000"), ()) == peer_score.likeness(GADGETS, None)
    half, shared = peer_score.likeness(GADGETS, {"gadgets": 900, "tractors": 900})
    assert Decimal("0.4") < half < Decimal("0.6") and shared == ("gadgets",)


# ── the score ──────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_naming_from_either_side_and_the_business_weigh_more_than_code_and_size() -> None:
    others = [filer(2, "3711", 100), filer(3, "7372", 60), filer(4, "7372", 60), filer(5, "7372", 60)]
    facts = {"1": Facts(words=GADGETS, names=(Named("5", "We compete with Invented 5.", LINK),)), "3": Facts(words=GADGETS),
             "4": Facts(names=(Named("1", "Invented 1 is a competitor.", LINK),)), "2": Facts(words={"tractors": 9})}
    assert chosen(others, facts) == [("5", "named"), ("3", "same business"), ("4", "named by it"), ("2", "same code")]
    found = {one.peer.cik: one for one in peer_score.propose(OWN, others, facts)}
    assert [peer_score.is_weak(found[cik]) for cik in "5342"] == [False, False, False, True]
    assert found["4"].peer.quote == "Invented 1 is a competitor." and found["4"].peer.link == LINK and "It names the company as a competitor in its own annual report." in found["4"].peer.reason
    assert found["3"].peer.reason == "Both describe gadgets, widgets, sprockets. Another industry at the SEC: Trade 7372. Revenue $60.0bn in the year to Dec 2025."
    assert found["2"].peer.reason.startswith("Weak proposal, please check: only the industry code and the size speak for it. The same industry at the SEC: Trade 3711.")
    assert found["3"].parts == {"sells": Decimal("20.0"), "revenue": Decimal("6.7")} and found["3"].score == Decimal("26.7")


def test_the_parts_add_up_to_a_hundred_and_no_part_alone_beats_a_naming() -> None:
    assert sum(peer_score.POINTS.values()) == 100
    assert peer_score.POINTS["names it"] > max(value for name, value in peer_score.POINTS.items() if name != "names it")
    twin = Facts(public_float=Decimal(50 * BN), margin=Decimal("0.2"), growth=Decimal("0.1"), words=GADGETS, names=(Named("2", "q", LINK),))
    [one] = peer_score.propose(OWN, [filer(2)], {"1": twin, "2": replace(twin, names=(Named("1", "q", LINK),))})
    assert one.score == Decimal(100) and set(one.parts) == set(peer_score.POINTS)


def test_size_margin_and_growth_only_order_those_that_already_fit() -> None:
    facts = {"1": Facts(public_float=Decimal(900 * BN), margin=Decimal("0.30"), growth=Decimal("0.05"), words=GADGETS),
             "2": Facts(public_float=Decimal(800 * BN), margin=Decimal("0.28"), growth=Decimal("0.06"), words=GADGETS),
             "3": Facts(public_float=Decimal(40 * BN), margin=Decimal("0.02"), growth=Decimal("0.40"), words=GADGETS),
             "4": Facts(public_float=Decimal(900 * BN), margin=Decimal("0.30"), growth=Decimal("0.05"))}
    assert chosen([filer(2, "7372"), filer(3, "7372"), filer(4, "2000")], facts) == [("2", "same business"), ("3", "same business"), ("4", "size")]
    assert chosen([filer(4, "2000", 301)], facts) == [], "the same float, margin and growth propose nobody"


def test_a_likeness_below_the_threshold_says_nothing() -> None:
    faint = {"gadgets": 100, **{f"other{chr(97 + n)}": 900 for n in range(20)}}
    assert peer_score.likeness(GADGETS, faint)[0] < peer_score.LIKE
    assert peer_score.counted("Gadgetry Corp makes gadgets; Gadgetry leads.", "GADGETRY CORP /DE/") == {"makes": 1, "gadgets": 1, "leads": 1}, "its own name is not what it sells"
    [alone] = peer_score.propose(OWN, [filer(2, "2000", 100)], {})
    assert alone.peer.reason.startswith("Weak proposal, please check: only the size speaks for it. Another industry at the SEC: Trade 2000.")
    assert chosen([filer(2, "7372", 20)], {"1": Facts(words=GADGETS), "2": Facts(words=faint)}) == []


def test_a_bank_only_beside_banks_and_an_unknown_industry_nowhere_whatever_else_speaks() -> None:
    loud = Facts(words=GADGETS, names=(Named("1", "q", LINK),))
    assert chosen([filer(2, "6021"), filer(3, None)], {"1": Facts(words=GADGETS), "2": loud, "3": loud}) == []


def test_ties_go_to_the_nearer_revenue_and_then_to_the_smaller_number_and_twelve_are_kept() -> None:
    far = replace(OWN, revenue=None)
    assert [cik for cik, _ in chosen([filer(30, revenue=None), filer(4, revenue=None)], {}, far)] == ["4", "30"]
    assert [cik for cik, _ in chosen([filer(2, revenue=50), filer(3, revenue=150)], {})] == ["3", "2"]
    assert len(peer_score.propose(OWN, [filer(n) for n in range(2, 40)], {})) == peers.KEPT


def test_one_company_is_one_peer_whatever_its_share_classes() -> None:
    assert chosen([filer(2), replace(filer(2), ticker="T2B")], {}) == [("2", "same code")]
