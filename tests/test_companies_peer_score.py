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
    strong = [peers.NAMED, peer_score.NAMED_BY, peer_score.TOGETHER, peer_score.SELLS]
    assert lists == [[*strong, *peers.EVIDENCE[1:]], strong, list(peers.WEAK), strong[:3]] and tuple(strong) == peer_score.STRONG
    assert f"score <= {sum(peer_score.POINTS.values())})" in MIGRATION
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
    others = [filer(2, "3711", 100), filer(3, "7372", 60), filer(4, "3714", 10), filer(5, "7372", 60)]  # the one that names it is of a neighbouring code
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
    assert sum(peer_score.POINTS.values()) == 115
    assert peer_score.POINTS["names it"] > max(value for name, value in peer_score.POINTS.items() if name != "names it")
    twin = Facts(public_float=Decimal(50 * BN), margin=Decimal("0.2"), growth=Decimal("0.1"), words=GADGETS, names=(Named("2", "q", LINK),))
    facts = {"1": twin, "2": replace(twin, names=(Named("1", "q", LINK),))}
    [one] = peer_score.propose(OWN, [filer(2)], facts)
    assert one.score == Decimal(100) and set(one.parts) == set(peer_score.POINTS) - {"named together"}
    [one] = peer_score.propose(OWN, [filer(2)], facts | {str(n): Facts(names=both(1, 2)) for n in range(3, 9)})
    assert one.score == Decimal(115) and set(one.parts) == set(peer_score.POINTS) and one.peer.evidence == "named" and one.peer.quote == "q"


def both(*ciks: int, place: int = 0) -> tuple[Named, ...]:
    return tuple(Named(str(cik), f"We compete with Invented {cik}.", LINK, (place,)) for cik in ciks)


def test_two_that_other_reports_name_as_competitors_in_one_passage_sell_in_one_market() -> None:
    others = [filer(2, "2000", 30), filer(3, "2000", 30), filer(4, "2000", 30), filer(5, "2000", 30), filer(6, "3711", 900), filer(7, "3711", 20), filer(8, None, 5)]
    facts = {"6": Facts(names=both(1, 2, 4)), "7": Facts(names=both(1, 2) + both(3, place=5)), "8": Facts(names=both(1, 2, 5)), "1": Facts(names=both(2, 3))}
    found = {one.peer.cik: one for one in peer_score.propose(OWN, others, facts)}
    assert found["2"].peer.evidence == "named" and found["2"].parts["named together"] == Decimal("11.2"), "its own word stands first, and the three reports add to it"
    assert found["3"].peer.evidence == "named" and "named together" not in found["3"].parts, "named by a third in another passage: not together"
    assert "4" not in found and "5" not in found, "one report alone, with a far size and a far code, proposes nobody"
    del facts["1"]
    found = {one.peer.cik: one for one in peer_score.propose(OWN, others, facts)}
    assert found["2"].peer.evidence == "named together" and not peer_score.is_weak(found["2"]) and found["2"].parts["named together"] == Decimal("11.2")
    assert found["2"].peer.reason.startswith("Three other companies name both as competitors, for example Invented 6 Inc.. Another industry"), "the largest is the example"
    assert found["2"].peer.quote == "We compete with Invented 2." and found["2"].peer.link == LINK, "the third company's sentence on the peer"
    long = {str(n): Facts(names=both(1, 2, *range(100, 110))) for n in (6, 7, 8)}  # each names twelve in one list: three such reports count as one and a half
    [one] = peer_score.propose(OWN, [filer(2, "2000", 100)], long)
    assert one.parts["named together"] == Decimal("5.6") and one.peer.evidence == "size" and peer_score.is_weak(one), "a long list holds several markets"
    assert one.peer.reason.startswith("Weak proposal, please check: other reports name both only once, or in long lists. Three other companies name both as competitors.")
    assert peer_score.propose(OWN, [filer(2, "2000", 100)], long | {"9": Facts(names=both(1, 2))})[0].peer.evidence == "named together"
    [one] = peer_score.propose(OWN, [filer(2, "3714", 100)], {"2": Facts(names=both(1, *range(100, 111)))})
    assert one.parts["named by it"] == Decimal("10.0") and one.peer.evidence == "named by it", "its own naming of the company in a list of twelve counts half"
    near = [filer(4, "2000", 100)]
    [one] = peer_score.propose(OWN, near, facts)
    assert one.peer.evidence == "size" and peer_score.is_weak(one) and one.peer.quote is None and one.parts["named together"] == Decimal("3.8")
    assert one.peer.reason.startswith("Weak proposal, please check: other reports name both only once, or in long lists. One other company names both as competitors. Another"), "a third that is not known by name is not named"
    assert peer_score.propose(OWN, others, {"1": Facts(names=both(2, 3))} | {"2": Facts(names=both(1, 3))})[0].parts.get("named together") is None, "the two themselves are no third"


def test_a_naming_by_a_far_smaller_company_weighs_less_and_the_companys_own_keeps_its_weight() -> None:
    share = [peer_score.by_a_smaller(Decimal(100), Decimal(size)) for size in (400, 100, 34, 10, 3, 1, "0.1")]
    assert share[:3] == [1, 1, 1] and share[3] > share[4] > share[5] == share[6] == peer_score.LEAST and Decimal("0.7") < share[3] < Decimal("0.8")
    assert peer_score.by_a_smaller(Decimal(100), None) == peer_score.by_a_smaller(None, Decimal(1)) == Decimal("0.5")
    names = (Named("1", "q", LINK),)
    found = {one.peer.cik: one for one in peer_score.propose(OWN, [filer(2, "2000", "0.1"), filer(3, "3714", 900), filer(4, "3711", 100), filer(5, "2000", "0.1")],
                                                             {"2": Facts(names=names), "3": Facts(names=names), "1": Facts(names=(Named("5", "q", LINK),))})}
    assert found["3"].parts["named by it"] == Decimal("20.0") and found["5"].parts == {"names it": Decimal("30.0")}
    assert list(found) == ["5", "3", "4"] and found["3"].peer.evidence == "named by it", "a far smaller one of another trade is no proposal by its word alone"


def test_a_naming_by_a_company_of_another_trade_counts_a_half_and_is_by_itself_weak() -> None:
    names = (Named("1", "Invented 1 is a competitor.", LINK),)
    words = {"1": Facts(words=GADGETS), "2": Facts(names=names), "3": Facts(names=names), "4": Facts(names=names, words=GADGETS), "5": Facts(names=names)}
    found = {one.peer.cik: one for one in peer_score.propose(OWN, [filer(2, "2000", 100), filer(3, "3714", 100), filer(4, "2000", 100), filer(5, "2000", 5000), filer(6, "3711", 100)], words)}
    assert [found[cik].parts["named by it"] for cik in "234"] == [Decimal("10.0"), Decimal("20.0"), Decimal("20.0")], "whole with the same or a neighbouring code, or a likeness"
    [wide] = peer_score.propose(OWN, [filer(7, "3790", 100)], {"7": Facts(names=names)})
    assert wide.parts["named by it"] == Decimal("10.0") and wide.peer.evidence == "broad code" and peer_score.is_weak(wide), "the wide industry group alone is not one trade"
    assert (found["2"].peer.evidence, peer_score.is_weak(found["2"]), found["2"].peer.quote, found["2"].peer.link) == ("size", True, None, None)
    assert found["2"].peer.reason.startswith(peer_score.WEAK_TRADE + " It names the company as a competitor in its own annual report.")
    assert found["3"].peer.evidence == found["4"].peer.evidence == "named by it" and found["3"].peer.quote == "Invented 1 is a competitor."
    assert "5" not in found, "of another trade and of no similar size: its word alone proposes nobody"
    assert list(found).index("6") < list(found).index("2"), "one of the same code and size stands before it"
    both_say = words | {"1": Facts(names=(Named("2", "We compete with Invented 2.", LINK),), words=GADGETS)}
    assert peer_score.propose(OWN, [filer(2, "2000", 100)], both_say)[0].peer.evidence == "named", "the company names it itself: never weak"
    third = {"2": Facts(names=names), **{str(n): Facts(names=(Named("1", "q", LINK, (4,)), Named("2", "q", LINK, (4,)))) for n in (8, 9)}}
    assert peer_score.propose(OWN, [filer(2, "2000", 100)], third)[0].peer.evidence == "named together", "two other reports say it too: not weak"


def test_the_size_alone_stands_behind_all_others_and_is_stored_for_the_page_to_end_at_four() -> None:
    """Until the second correctness review (C1) this pinned that no more than four were STORED; the owner's removals then left fewer to show
    than the older rule did. The page ends weak proposals at four (web/lib/companies/peer-set.ts; tests/test_companies_peer_second.py)."""
    sized, coded = [filer(n, "2000", 100 + n) for n in range(10, 16)], [filer(n, "3711", 100) for n in range(2, 8)]
    behind = [(str(n), "size") for n in range(10, 16)]
    assert chosen(sized + coded[:5], {}) == [(str(n), "same code") for n in range(2, 7)] + behind, "behind the five better ones"
    assert chosen(sized + coded[:2], {}) == [("2", "same code"), ("3", "same code")] + behind
    assert chosen(sized[:3], {}) == [(str(n), "size") for n in (10, 11, 12)]
    assert len(chosen(sized + coded, {})) == peers.KEPT, "and never more than a set may hold"
    assert chosen(sized + coded[:4], {"99": Facts(names=both(1, 15))})[4] == ("15", "size"), "a single report beside the size is more than the size alone: before the others of its kind"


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
    assert peer_score.counted("Our Gizmox and iGadget lines: gadgets. President Smithson leads. Gadgets sell; gizmoxes too.") == {"lines": 1, "gadgets": 2, "leads": 1, "sell": 1, "gizmoxes": 1}, \
        "a word never written in small letters is a name"
    assert peer_score.counted("Our chief executive officer and senior vice president have served since then; we sell gadgets.") == {"then": 1, "sell": 1, "gadgets": 1}, \
        "the list of the officers says who leads it"
    [alone] = peer_score.propose(OWN, [filer(2, "2000", 100)], {})
    assert alone.peer.reason.startswith("Weak proposal, please check: only the size speaks for it. Another industry at the SEC: Trade 2000.")
    assert chosen([filer(2, "7372", 20)], {"1": Facts(words=GADGETS), "2": Facts(words=faint)}) == []


def test_a_revenue_whose_names_lie_a_unit_apart_is_not_believed() -> None:
    day = peers.dt.date(2025, 12, 31)
    one, other = {"1": (Decimal(100), day), "2": (Decimal(104_000), day), "3": (Decimal(7), day)}, {"1": (Decimal(120), day), "2": (Decimal(104), day)}
    assert peers.largest([one, other]) == {"1": (Decimal(120), day), "3": (Decimal(7), day)} == peers.largest([other, one]) and peers.largest([]) == {}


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
