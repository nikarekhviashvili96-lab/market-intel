"""SPEC-0018 REQ-1808, REQ-1809; AC-1809, M-002 — PLAN-0013 T3: which country a headline belongs to and whether it passes
the topic rule, from its title alone. Measured on the public sample (648 items of ten feeds of groups N1 and N2, 418
judged by a person); every other title here is invented."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from ingest import country_news
from ingest.country_news import classify

SAMPLE = json.loads((Path(__file__).parents[1] / "docs" / "domain" / "economy-em-news-sample-2026-12-22.json")
                    .read_text(encoding="utf-8"))["items"]
CODES = {"Kazakhstan": "kz", "Uzbekistan": "uz", "Kyrgyzstan": "kg", "Armenia": "am", "Azerbaijan": "az"}


def _source(item: dict) -> str:
    return "cbunews" if item["feed"].startswith("Central Bank of Uzbekistan") else "another"


def _shown(item: dict) -> bool:
    countries, topic = classify(item["title"], _source(item))
    return bool(countries) and topic


def test_the_sample_is_the_one_the_spec_measured() -> None:
    judged = [i["fits_topics"] for i in SAMPLE]
    assert (len(SAMPLE), judged.count("yes") + judged.count("no"), judged.count("not judged")) == (648, 418, 230)


def test_nine_in_ten_shown_are_right_and_seven_in_ten_right_ones_are_shown() -> None:
    right = sum(_shown(i) for i in SAMPLE if i["fits_topics"] == "yes")
    wrong = sum(_shown(i) for i in SAMPLE if i["fits_topics"] == "no")
    yes = sum(i["fits_topics"] == "yes" for i in SAMPLE)
    assert right / (right + wrong) >= 0.90 and right / yes >= 0.70
    assert (right, wrong, yes) == (49, 4, 65)  # the spec's own run of the rule; a changed word list changes this line


def test_nothing_the_person_did_not_judge_is_shown() -> None:
    assert [i["n"] for i in SAMPLE if i["fits_topics"] == "not judged" and _shown(i)] == []


def test_shown_by_country_as_in_the_spec() -> None:
    shown = [classify(i["title"], _source(i))[0] for i in SAMPLE if _shown(i)]
    assert {c: sum(c in s for s in shown) for c in CODES.values()} == {"kz": 30, "uz": 21, "kg": 0, "am": 1, "az": 1}


def test_the_item_its_summary_assigned_wrongly_belongs_to_uzbekistan_only() -> None:
    item = next(i for i in SAMPLE if i["title"].startswith("EDB Plans to Invest at Least"))
    assert item["countries"] == ["Kazakhstan", "Uzbekistan"]  # what title and summary together said
    assert classify(item["title"], "astanatimes") == (("uz",), True)


def test_no_country_comes_from_a_summary() -> None:
    """The countries are those the sample's match found in the title alone, never one it found in the summary only. The one
    difference is a word REQ-1809 has and the sample's list had not: Samruk, Kazakhstan's state fund."""
    for item in SAMPLE:
        if _source(item) == "another":
            in_title = {CODES[c] for c in item["countries_matched_in_title"]}
            in_title |= {"kz"} if "Samruk" in item["title"] else set()
            assert set(classify(item["title"], "another")[0]) == in_title, item["n"]


@pytest.mark.parametrize("title", [
    "Turkmenistan puts a new 100-manat banknote into circulation",
    "Ashgabat keeps the manat's official rate unchanged, central bank says",
])
def test_the_manat_names_no_country(title: str) -> None:
    assert classify(title, "another")[0] == ()


@pytest.mark.parametrize(("title", "countries"), [
    ("KAZAKHSTANI lender opens a branch", ("kz",)), ("The tenge firms", ("kz",)), ("Samruk-Kazyna names a chair", ("kz",)),
    ("Uzbek and Kyrgyz leaders meet in Tashkent", ("uz", "kg")), ("Bishkek hosts a forum", ("kg",)),
    ("Armenia’s parliament votes", ("am",)), ("Armenia's parliament votes", ("am",)), ("Armenians vote", ("am",)),
    ("Yerevan and Baku sign a deal", ("am", "az")), ("SOCAR and SOFAZ report", ("az",)),
    # words that matched wrongly in the sample, a word inside a word, and no word at all
    ("The dram, the som and the soum", ()), ("Osh market reopens; CBA, CBU and NBK meet at KASE", ()),
    ("Pastanaga soup is back", ()), ("A quiet day in Tbilisi", ()), ("", ()),
])
def test_the_country_words(title: str, countries: tuple[str, ...]) -> None:
    assert classify(title, "another")[0] == countries


@pytest.mark.parametrize(("title", "passes"), [
    ("Kazakhstan's base rate stays", True), ("Baku: Fitch’s view", True), ("Moody’s upgrades Azerbaijan", True),
    ("S&P on Uzbekistan", True), ("Samruk Kazyna in Kazakhstan", True), ("Samruk-Kazyna in Kazakhstan", True),
    ("Kyrgyz fuel subsidies end", True), ("Kazakhstan joins WTO talks", True),
    # a weak word passes only together with a figure
    ("Kazakhstan's exports grow", False), ("Kazakhstan's exports grow 5%", True), ("Kazakhstan's exports reach $5", True),
    ("Uzbekistan budgets 3 million for schools", True), ("Uzbekistan draws 1.5 billion in investment", True),
    ("Kazakhstan's 5 trade missions", False), ("Kazakhstan sees 5% more rain", False),
    # a strong word inside another word is no strong word
    ("Kazakhstan's riverbank walk", False), ("Kazakh taxi drivers meet", False), ("Armenian security council meets", False),
])
def test_the_topic_words(title: str, passes: bool) -> None:
    assert classify(title, "another")[1] is passes


def test_a_central_banks_own_item_belongs_to_its_country_and_passes() -> None:
    assert classify("On the working hours of the press service", "cbunews") == (("uz",), True)
    assert classify("Meeting with colleagues from Kazakhstan", "cbunews") == (("kz", "uz"), True)


def test_only_oc_media_may_be_given_to_the_writer() -> None:
    """The mark of REQ-1808. Step C's "no for every feed" ended with step D (PLAN-0014 T2), which recorded each outlet's
    terms: "yes" for OC Media alone; the record and its test are in tests/test_country_analysis_facts.py."""
    assert country_news.WRITER_MAY_READ == frozenset({"ocmedia"})
    assert country_news.may_give_to_writer("ocmedia") is True
    for source_id in ("eurasianet", "astanatimes", "kursiv", "cbunews", "newsam", "bne", "timesca", "kg24", "never heard of"):
        assert country_news.may_give_to_writer(source_id) is False
