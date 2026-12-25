"""SPEC-0013 REQ-1301, REQ-1309: one parser test per new Radar institution and per AI news source (ingest/feeds.py
FEEDS, WORLD_BANK_URL, AI_FEEDS) on its answer as fetched 2026-12-12 (tests/fixtures/radar/, tests/fixtures/ai/, saved
as sent)."""

from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

import pytest

from ingest.feeds import AI_FEEDS, FEEDS, Feed, FeedItem, FeedParseError, parse_feed, parse_worldbank, unique

FIX = Path(__file__).parent / "fixtures"
NOW = dt.datetime(2026, 12, 12, 12, tzinfo=dt.timezone.utc)


def _parse(registry: dict, source_id: str, name: str, feed: int = 0) -> list[FeedItem]:
    publisher, feeds = registry[source_id]
    return parse_feed((FIX / name).read_bytes(), publisher, feeds[feed])


# ── Radar ────────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_srb_drops_vacancies_and_tenders() -> None:
    items = _parse(FEEDS, "srb", "radar/feed_srb.xml")
    titles = [it.title for it in items]
    assert len(items) == 7  # 10 in the feed: a valuation-services tender, a vacancy and a procurement notice dropped
    assert titles[0] == "SRB confirms banks continue to meet their MREL targets through its bi-annual Dashboard"
    assert not any("Provision of advice" in t or "Administrative" in t or "Ex-ante publicity" in t for t in titles)
    assert all(it.publisher == "SRB" and it.link.startswith("https://www.srb.europa.eu/") for it in items)


def test_fdic_press_releases_from_its_govdelivery_topic() -> None:
    items = _parse(FEEDS, "fdic", "radar/feed_fdic_press.xml")
    assert len(items) == 25
    first = items[0]
    assert first.title.startswith("Press Release: FDIC Approves the Deposit Insurance Application for Affirm Bank")
    assert first.published_at == dt.datetime(2026, 12, 10, 18, 23, 14, tzinfo=dt.timezone.utc)  # -0600 → UTC
    assert first.category == "Press release" and first.link.startswith("https://content.govdelivery.com/accounts/USFDIC/")
    assert [f.label for f in FEEDS["fdic"][1]] == ["Press release", "Speech", "Letter"]


def test_fdic_one_item_per_link_across_its_topics() -> None:
    a = FeedItem("Board meeting", "https://example.org/1", "FDIC", "Press release", NOW)
    b = FeedItem("Board meeting", "https://example.org/1", "FDIC", "Speech", NOW)
    assert unique([a, b, a]) == [a]


def test_adb_news_releases() -> None:
    items = _parse(FEEDS, "adb", "radar/feed_adb.xml")
    assert len(items) == 20
    assert items[0].title.startswith("ADB Appoints Joyce Y. Meyer as Vice-President")
    assert items[0].published_at == dt.datetime(2026, 12, 11, tzinfo=dt.timezone.utc)  # a bare date: midnight UTC
    assert all(it.link.startswith("https://www.adb.org/") for it in items)


def test_eib_press_releases() -> None:
    items = _parse(FEEDS, "eib", "radar/feed_eib_press.xml")
    assert len(items) == 10
    assert items[0].title == "EIB signs $200 million loan with Enel Chile for battery storage and Santiago grid upgrades"
    assert items[0].category == "Press release"


def test_aiib_news_with_its_spelled_out_dates() -> None:
    items = _parse(FEEDS, "aiib", "radar/feed_aiib.xml")
    assert len(items) == 10
    assert items[0].title == "AIIB and Abu Dhabi Fund for Development Strengthen Strategic Partnership"
    assert items[0].published_at == dt.datetime(2026, 12, 8, tzinfo=dt.timezone.utc)  # "December 08, 2026"


def test_world_bank_press_releases_statements_and_flagships_only() -> None:
    payload = json.loads((FIX / "radar" / "worldbank_news.json").read_text(encoding="utf-8"))
    items = parse_worldbank(payload, NOW)
    kinds = {it.category for it in items}
    assert kinds <= {"Press release", "Statement", "Publication"}
    assert len(items) == 30  # 60 asked: briefs, features and other publications dropped, one future-dated flagship too
    assert items[0].title.startswith("World Bank Board Endorses Reforms to the Bank-Fund Debt Sustainability Framework")
    assert all(it.link.startswith("https://www.worldbank.org/") and it.publisher == "World Bank" for it in items)
    assert all(it.published_at <= NOW for it in items)
    assert "Christian González Amador Appointed World Bank Group Country Manager for Ecuador" in [it.title for it in items]


def test_world_bank_answer_without_documents_fails() -> None:
    with pytest.raises(FeedParseError):
        parse_worldbank({"error": "x"}, NOW)


# ── AI news ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_openai_newest_twenty_of_its_whole_archive() -> None:
    items = _parse(AI_FEEDS, "openai", "ai/feed_openai.xml")
    assert len(items) == 20
    assert items[0].title == "Introducing GPT‑6.3 Astra"
    assert [it.published_at for it in items] == sorted((it.published_at for it in items), reverse=True)


def test_google_deepmind_blog() -> None:
    items = _parse(AI_FEEDS, "deepmind", "ai/feed_deepmind.xml")
    assert len(items) == 20
    assert items[0].title == "Easing power grid congestion"
    assert items[0].link.startswith("https://deepmind.google/blog/")


def test_mit_technology_review_ai_section() -> None:
    items = _parse(AI_FEEDS, "mittr", "ai/feed_mittr.xml")
    assert len(items) == 10
    assert items[0].title == "Why dim software factories are the way forward"
    assert items[0].publisher == "MIT Technology Review"


def test_ars_technica_ai_section() -> None:
    items = _parse(AI_FEEDS, "arstechnica", "ai/feed_arstechnica.xml")
    assert len(items) == 20
    assert items[1].title == "Gemini Notebook upgrade promises 93% fewer hallucinations"


def test_the_verge_ai_section_atom() -> None:
    items = _parse(AI_FEEDS, "theverge", "ai/feed_theverge.xml")
    assert len(items) == 10
    assert items[0].title == "Google’s SynthID Detector is checking for C2PA metadata now"
    assert items[0].published_at == dt.datetime(2026, 12, 11, 23, 13, 5, tzinfo=dt.timezone.utc)


# SPEC-0020 REQ-2011 (PLAN-0011 T1): three more companies' own posts, their answers as fetched 2026-12-25
def test_google_ai_blog() -> None:
    items = _parse(AI_FEEDS, "googleai", "ai/feed_googleai.xml")
    assert len(items) == 20
    assert items[0].title == "70 of our most helpful tips and prompts of 2026"
    assert all(it.publisher == "Google" and it.link.startswith("https://blog.google/") for it in items)


def test_mistral_newest_twenty_of_its_whole_archive() -> None:
    items = _parse(AI_FEEDS, "mistral", "ai/feed_mistral.xml")
    assert len(items) == 20  # 101 in the feed
    assert items[0].title == "Mistral Discovery: Frontier AI in the hands of scientists"
    assert items[0].published_at == dt.datetime(2026, 12, 22, 12, 0, 42, tzinfo=dt.timezone.utc)
    assert all(it.publisher == "Mistral" and it.link.startswith("https://mistral.ai/") for it in items)


def test_nvidia_blog() -> None:
    items = _parse(AI_FEEDS, "nvidia", "ai/feed_nvidia.xml")
    assert len(items) == 18
    assert items[1].title == "What Should Companies Invest in When AI Models Keep Getting Better?"
    assert all(it.publisher == "NVIDIA" and it.link.startswith("https://blogs.nvidia.com/") for it in items)
    assert all(feed.newest == 20 for source in ("googleai", "mistral", "nvidia") for feed in AI_FEEDS[source][1])


def test_exclude_pattern_is_case_insensitive() -> None:
    rss = (b'<rss version="2.0"><channel>'
           b'<item><title>Call for Tenders: IT services</title><link>https://example.org/a</link>'
           b'<pubDate>Fri, 11 Dec 2026 10:00:00 +0000</pubDate></item>'
           b'<item><title>Resolution plan published</title><link>https://example.org/b</link>'
           b'<pubDate>Fri, 11 Dec 2026 11:00:00 +0000</pubDate></item></channel></rss>')
    items = parse_feed(rss, "SRB", Feed("News", "https://example.org/rss", exclude=FEEDS["srb"][1][0].exclude))
    assert [it.title for it in items] == ["Resolution plan published"]
