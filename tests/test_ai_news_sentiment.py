"""SPEC-0013 REQ-1308, REQ-1311: News → AI's headlines are scored by the digest's existing per-asset sentiment call —
the shared keyword rule picks Finnhub's AI headlines, the facts list them apart from the market headlines, the guard
requires a judgement for each and never accepts one as a cause, and the market panel's counts leave them out."""

from __future__ import annotations

import copy

from ingest import digest_facts as F
from ingest import digest_guard as G
from ingest import digest_panel as P
from ingest.ai_news import is_ai_headline
from tests.test_digest_facts import inputs
from tests.test_digest_guard import FACTS, GOOD, LINKS

AI_FACTS = {**FACTS, "ai_headlines": [{"id": "a0000cccc", "title": "Nvidia unveils new GPU", "source": "Wire",
                                       "category": "general"}]}
AI_LINKS = {**LINKS, "a0000cccc": "https://n.test/ai"}
AI_JUDGEMENT = {"id": "a0000cccc", "label": "Bullish", "confidence": 0.8, "assets": ["NVDA"],
                "tones": [{"asset": "NDX", "label": "Bullish"}], "reason": "A new product line."}


def test_the_shared_rule_finds_ai_headlines_and_not_lookalikes() -> None:
    for title in ("Nvidia beats estimates on data center demand", "OpenAI releases a new model",
                  "Banks test generative AI for compliance", "Chip stocks slide", "Anthropic raises funding"):
        assert is_ai_headline(title), title
    for title in ("Blue chips close higher", "Fed holds rates", "Retailers cut prices", "Travel agent bookings rise",
                  "Said the chairman"):
        assert not is_ai_headline(title), title


def test_facts_list_ai_headlines_apart_and_without_the_market_ones() -> None:
    market = inputs().news
    ai = [market[0], {"link": "https://lab.test/1", "title": "A lab post", "publisher": "OpenAI", "category": "News"}]
    facts = F.build(inputs(ai_news=ai))
    assert [h["title"] for h in facts["ai_headlines"]] == ["A lab post"]  # Headline 0 is scored as a market headline
    assert facts["ai_headlines"][0]["id"].startswith("a")
    links = F.links_by_id(market, F.ai_only(inputs(ai_news=ai)))
    assert links[facts["ai_headlines"][0]["id"]] == "https://lab.test/1"


def test_guard_requires_a_judgement_for_each_ai_headline() -> None:
    missing = G.check(GOOD, AI_FACTS)
    assert any("a0000cccc" in p for p in missing.problems)
    good = copy.deepcopy(GOOD)
    good["sentiment"].append(AI_JUDGEMENT)
    assert G.judge(good, AI_FACTS, AI_LINKS).ok


def test_an_ai_headline_is_never_a_cause() -> None:
    d = copy.deepcopy(GOOD)
    d["sentiment"].append(AI_JUDGEMENT)
    d["sections"]["equities"] = {"text": "The S&P 500 rose 1.23% on the day.", "cause_id": "a0000cccc"}
    assert G.check(d, AI_FACTS).rejects


def test_market_panel_counts_leave_ai_headlines_out() -> None:
    d = copy.deepcopy(GOOD)
    d["sentiment"].append(AI_JUDGEMENT)
    panel = P.build(AI_FACTS, AI_LINKS, d)
    assert panel["sentiment"]["total"] == 2 and panel["sentiment"]["counts"]["Bullish"] == 0
    nasdaq = next(a for a in panel["assets"] if a["id"] == "NDX")
    assert nasdaq["news"]["count"] == 0
