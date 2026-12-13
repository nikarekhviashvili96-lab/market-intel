"""SPEC-0012 REQ-1205, REQ-1206: one parser test per Georgia news outlet (ingest/feeds.py GEORGIA_FEEDS) on its feed as
fetched 2026-12-12 (tests/fixtures/georgia/feed_*.xml, saved as sent)."""

from __future__ import annotations

import datetime as dt
from pathlib import Path

import pytest

from ingest.feeds import CANDIDATE_GEORGIA_FEEDS, GEORGIA_FEEDS, Feed, FeedParseError, parse_feed

FIX = Path(__file__).parent / "fixtures" / "georgia"


def _parse(source_id: str, name: str) -> list:
    publisher, feeds = {**GEORGIA_FEEDS, **CANDIDATE_GEORGIA_FEEDS}[source_id]
    return parse_feed((FIX / name).read_bytes(), publisher, feeds[0])


def test_1tv_english_news() -> None:
    items = _parse("1tv", "feed_1tv_en.xml")
    assert len(items) == 10
    assert items[0].title == "Roads Department imposes traffic restrictions on certain roads due to heavy snow"
    assert items[0].link.startswith("https://1tv.ge/lang/en/news/")
    assert items[0].publisher == "1TV" and items[0].published_at.tzinfo is not None


def test_oc_media_keeps_only_georgia_and_drops_paid_content() -> None:
    items = _parse("ocmedia", "feed_ocmedia.xml")
    titles = [it.title for it in items]
    assert len(items) == 4
    assert "Georgian Parliament approves making advertisers pay money to UK-sanctioned broadcasters" in titles
    assert not any("Kocharyan" in t or "Galt & Taggart" in t or "TBC supports" in t for t in titles)


def test_jamnews_keeps_only_georgia() -> None:
    items = _parse("jamnews", "feed_jamnews.xml")
    titles = [it.title for it in items]
    assert len(items) == 4
    assert "Georgia’s parliament backs special tax regime for crypto companies" in titles
    assert not any(t.startswith("Armenia ranks first") for t in titles)


def test_netgazeti_georgian_newest_ten() -> None:
    items = _parse("netgazeti", "feed_netgazeti.xml")
    assert len(items) == 10  # 32 in the feed; the 10 newest are kept
    assert items[0].title == "რა ხდება საავტომობილო გზებზე – დეპარტამენტი მძღოლებს აფრთხილებს"
    assert items[0].published_at == dt.datetime(2026, 12, 12, 7, 42, 27, tzinfo=dt.timezone.utc)
    assert [it.published_at for it in items] == sorted((it.published_at for it in items), reverse=True)


def test_forbes_georgia_drops_partner_content() -> None:
    items = _parse("forbesge", "feed_forbesge.xml")
    assert len(items) == 2  # 4 in the feed, 2 tagged "პარტნიორის კონტენტი" (partner content)
    assert all("ბანკ" not in it.title for it in items)


def test_a_filtered_feed_with_nothing_about_georgia_is_empty_not_failed() -> None:
    rss = (b'<rss version="2.0"><channel><item><title>Yerevan news</title><link>https://example.org/a</link>'
           b"<pubDate>Fri, 11 Dec 2026 10:00:00 +0000</pubDate><category>Armenia</category></item></channel></rss>")
    assert parse_feed(rss, "X", Feed("News", "https://example.org/feed", only="Georgia")) == []
    with pytest.raises(FeedParseError):  # no readable item at all is still a broken feed
        parse_feed(b'<rss version="2.0"><channel></channel></rss>', "X", Feed("News", "https://example.org/feed", only="Georgia"))


def test_the_lifestyle_filter_applies_to_georgia_feeds() -> None:
    rss = (b'<rss version="2.0"><channel>'
           b"<item><title>Side hustles: how to save money</title><link>https://example.org/a</link>"
           b"<pubDate>Fri, 11 Dec 2026 10:00:00 +0000</pubDate></item>"
           b"<item><title>Parliament adopts the budget</title><link>https://example.org/b</link>"
           b"<pubDate>Fri, 11 Dec 2026 11:00:00 +0000</pubDate></item></channel></rss>")
    items = parse_feed(rss, "X", Feed("News", "https://example.org/feed", lifestyle=True))
    assert [it.title for it in items] == ["Parliament adopts the budget"]


def test_alia_georgian_feed_newest_ten_cap() -> None:
    assert "alia" not in GEORGIA_FEEDS  # a candidate only: never ingested until the owner decides (D-069)
    publisher, feeds = CANDIDATE_GEORGIA_FEEDS["alia"]
    items = _parse("alia", "feed_alia.xml")
    assert items and len(items) <= feeds[0].newest and all(it.title for it in items)
    assert items[0].publisher == "Alia" and items[0].link.startswith("https://")
