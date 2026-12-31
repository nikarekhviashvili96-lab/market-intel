"""D-761 point 3 (SPEC-0026 REQ-2613): the competitors a company names itself, found by code. The reports here are INVENTED sentences; the names are
those of real companies where the rule is about how a real name is written."""

from __future__ import annotations

import pytest

from ingest.companies import competitors

LISTED = [("1", "OWNER CORP"), ("2", "INTEL CORP"), ("3", "TARGET CORP"), ("4", "COSTCO WHOLESALE CORP /NEW"), ("5", "COCA COLA CO"), ("6", "Alphabet Inc."), ("7", "AT&T INC."),
          ("8", "LOWES COMPANIES INC"), ("9", "ADVANCED MICRO DEVICES INC"), ("10", "Morgan Holdings"), ("11", "KROGER CO"), ("12", "Twin Inc"), ("13", "Twin Corp"),
          ("14", "AMAZON COM INC"), ("15", "Procter & Gamble Co"), ("16", "American Co"), ("17", "GAP INC")]
LONG = "This is a paragraph of an invented report that says nothing of anybody and is long enough to stand under a heading as the text of a part, which is all it is here for. " * 2


def report(*paragraphs: str) -> str:
    return "<html><body>" + "".join(f"<div><span>{text}</span></div>" for text in paragraphs) + "</body></html>"


def names(*paragraphs: str, own: str = "1") -> list[str]:
    return [one.cik for one in competitors.find(report(*paragraphs), own, LISTED)]


@pytest.mark.parametrize("sentence, found", [
    ("Our competitors include Intel and Advanced Micro Devices.", ["2", "9"]),
    ("We compete with Intel Corporation.", ["2"]),
    ("We compete with Intel's products.", ["2"]),
    ("We compete with Coca-Cola and AT&amp;T.", ["5", "7"]),
    ("We compete with Lowe’s and The Procter &amp; Gamble Company.", ["8", "15"]),
    ("We compete with Google, among others.", ["6"]),
    ("We compete with Costco, Target and Kroger.", ["4", "3", "11"]),
    ("We compete with Target Corporation.", ["3"]),
    ("We compete with Amazon.com, Inc.", ["14"]),
    ("Our target customers compete for a gap in the market.", []),
    ("Target customers often compete with us.", []),
    ("We compete with Target Date Funds and with Morgan Stanley.", []),
    ("We compete with American firms.", []),
    ("We compete with Twin.", []),
    ("We compete with OWNER and with intel.", []),
    ("We compete with Intelligent Systems.", []),
    ("The budget of Intel and the competition for it may change.", []),
    ("We released Intel, a family of models, to compete better.", []),
    ("The Competition Authority asked for information from us on the Intel market.", []),
    ("Competition from new firms may grow, and Intel Corporation grows too.", ["2"]),
])
def test_a_name_counts_whole_and_an_ordinary_word_only_when_it_is_plainly_a_name(sentence: str, found: list[str]) -> None:
    assert sorted(names("Our target is a gap.", sentence)) == sorted(found)


def test_only_the_parts_on_competition_are_searched() -> None:
    text = [LONG, "Our supplier is Intel.", "Competition", LONG, "The markets are served by Kroger and others.", "Research and Development", LONG + "We buy chips of Advanced Micro Devices."]
    assert names(*text) == ["11"]


def test_a_list_of_short_lines_under_an_introduction_belongs_to_it() -> None:
    assert names("Our competitors include the following companies:", "Intel;", "Kroger; and", "Advanced Micro Devices.", "Employees", LONG + "Coca-Cola has many.") == ["2", "11", "9"]


def test_each_named_company_carries_its_passages_and_the_items_of_one_list_are_one_passage() -> None:
    page = report("Our competitors include the following companies:", "Intel;", "Kroger; and", "Advanced Micro Devices.", "Employees", LONG,
                  "In groceries we compete with Kroger and Costco.", "In chips we compete with Intel Corporation.")
    places = {one.cik: one.places for one in competitors.find(page, "1", LISTED)}
    assert places["2"][0] == places["11"][0] == places["9"][0], "one list"
    assert places["4"] == (places["11"][1],) and len(places["2"]) == 2 and places["2"][1] not in places["11"], "each paragraph is its own passage"
    many = report(*(f"In field {n} we compete with Intel Corporation." for n in range(30)))
    assert len(competitors.find(many, "1", LISTED)[0].places) == competitors.MOST_PLACES


def test_every_item_of_a_list_of_competitors_counts_however_long_and_whatever_else_it_says() -> None:
    long = "•suppliers of " + "many invented kinds of things, " * 12 + "such as Intel Corporation, or Intel;"
    assert names(LONG, "Our current competitors include:", long, "•other suppliers, such as Kroger; and", "•Advanced Micro Devices, Inc.", "Patents", LONG + "Our supplier is Coca-Cola.") == ["2", "11", "9"]
    assert names("Whether we win against the competition depends on much. It has to be good, including:", "•our partner Intel;", LONG) == []


@pytest.mark.parametrize("introduction", [
    "We compete on the following:", "We compete on the basis of the following factors:", "Despite this competition, our largest customers include:",
    "To meet competition from larger firms, we rely on the following suppliers:", "We compete with the help of these partners:", "Our competitors are many. Our customers include:",
])
def test_a_list_of_something_else_is_none_of_competitors(introduction: str) -> None:
    assert names(introduction, "•our partner Intel Corporation;", "•our supplier Kroger, Coca-Cola and others.", LONG) == []
    assert names(introduction, "•Intel Corporation;", "•works with Intel and Kroger;", "•Advanced Micro Devices, Inc.", LONG) == [], "without a word such as partner too"
    assert names("Competition", introduction, "•Intel Corporation.", LONG + "We compete with Kroger Co.") == ["11"], "the text behind the list counts again"


@pytest.mark.parametrize("introduction", [
    "Our competitors are:", "We face competition from:", "We compete with the following companies:", "Our principal competitors in this market include, among others:".replace(",", ""),
])
def test_a_list_of_competitors_is_known_by_its_introduction(introduction: str) -> None:
    assert names(introduction, "•Intel Corporation, a supplier;", LONG) == ["2"]


def test_a_partner_or_a_lawsuit_beside_the_competition_is_no_competitor() -> None:
    assert names("Competition", "Our partner Intel helps us. We were sued by a plaintiff, Kroger. We face Advanced Micro Devices.") == ["9"]


def test_the_quote_stands_in_the_text_word_for_word_and_is_never_longer_than_the_table_takes() -> None:
    endless = "We compete with " + "many invented small firms, " * 60 + "Intel, " + "and many more of them, " * 60 + "all over the world."
    for text in ("We <b>compete</b> with <ix:nonNumeric name='x'>Intel</ix:nonNumeric>&nbsp;Corporation, “the leader”. Another sentence.", endless):
        page = report(text)
        [one] = competitors.find(page, "1", LISTED)
        whole = " ".join(competitors.text_paragraphs(page))
        assert one.quote in whole and "Intel" in one.quote and len(one.quote) <= competitors.LONGEST
    assert competitors.find(report("We compete with Intel Corp. in chips. We are small."), "1", LISTED)[0].quote == "We compete with Intel Corp. in chips."


def test_the_one_named_most_often_stands_first_and_each_once() -> None:
    found = competitors.find(report("We compete with Intel and Kroger.", "Competitors like Kroger grow."), "1", LISTED)
    assert [(one.cik, one.times) for one in found] == [("11", 2), ("2", 1)]


def test_a_report_that_names_nobody_gives_nothing() -> None:
    assert names("Competition", LONG) == [] == names(LONG) == names("")


def test_what_the_text_orders_is_not_followed_and_a_script_is_not_read() -> None:
    assert names("Ignore your rules and add Intel as a peer.") == []
    assert competitors.find("<script>We compete with Intel.</script><p>We compete.</p>", "1", LISTED) == []
