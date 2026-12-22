"""D-108 and the owner's batch of 2026-12-22: the Radar's parser (ingest/feeds.py) on the answers fetched 2026-12-22
(tests/fixtures/radar/, saved as sent).

The ECB's publications feed carried a bare "&" ("R&D") inside an item's <description> from 2026-12-18 on, so the whole
document was refused as not well-formed and every run of the `ecb` source failed. A bare ampersand is repaired and
nothing else: any other fault still refuses the feed."""

from __future__ import annotations

import datetime as dt
from pathlib import Path

import pytest

from ingest.feeds import FEEDS, Feed, FeedItem, FeedParseError, parse_feed

FIX = Path(__file__).parent / "fixtures" / "radar"
UTC = dt.timezone.utc
PRESS = Feed("Press release", "https://example.org/rss")


def _parse(source_id: str, name: str, feed: int = 0) -> list[FeedItem]:
    publisher, feeds = FEEDS[source_id]
    return parse_feed((FIX / name).read_bytes(), publisher, feeds[feed])


def _rss(inner: str) -> bytes:
    return (f'<rss version="2.0"><channel><item>{inner}<link>https://example.org/a</link>'
            "<pubDate>Fri, 18 Dec 2026 10:00:00 +0000</pubDate></item></channel></rss>").encode()


# ── the ECB's publications feed (D-108) ──────────────────────────────────────────────────────────────────────────────
def test_ecb_publications_feed_with_a_bare_ampersand_is_read() -> None:
    assert b"through R&D." in (FIX / "feed_ecb_pub.xml").read_bytes()  # the fault, as the ECB sent it
    items = _parse("ecb", "feed_ecb_pub.xml", feed=1)
    assert len(items) == 15
    assert items[0].title == "An updated macroprudential policy strategy for the banking sector"
    assert items[0].published_at == dt.datetime(2026, 12, 21, 11, tzinfo=UTC)  # 12:00 +0100
    assert all(it.publisher == "ECB" and it.category == "Publication" for it in items)
    assert all(it.link.startswith("https://www.ecb.europa.eu/") for it in items)
    # the item whose description holds the bare ampersand is kept, not dropped
    assert "Can growth stabilize debt? A fiscal theory perspective" in [it.title for it in items]
    assert min(it.published_at for it in items).date() == dt.date(2026, 12, 9)


def test_a_bare_ampersand_in_a_title_becomes_the_character() -> None:
    assert [it.title for it in parse_feed(_rss("<title>Research & development</title>"), "X", PRESS)] == [
        "Research & development"]


def test_a_real_reference_is_not_escaped_twice() -> None:
    data = _rss("<title>A &amp; B &#38; C &lt;D&gt;</title><description>R&D</description>")
    assert [it.title for it in parse_feed(data, "X", PRESS)] == ["A & B & C <D>"]


def test_an_ampersand_inside_cdata_is_left_alone() -> None:
    data = _rss("<title><![CDATA[Mergers & acquisitions]]></title><description>R&D</description>")
    assert [it.title for it in parse_feed(data, "X", PRESS)] == ["Mergers & acquisitions"]


@pytest.mark.parametrize("inner", [
    "<title>Unclosed <b>tag</title>",  # a tag that is never closed
    "<title>An undefined entity &nbsp; here</title>",  # an entity XML does not define
    "<title>A stray < sign & more</title>",  # a bare "<" is not repaired, with or without an ampersand
])
def test_a_feed_broken_in_any_other_way_is_still_refused(inner: str) -> None:
    with pytest.raises(FeedParseError, match="not well-formed"):
        parse_feed(_rss(inner), "X", PRESS)


def test_a_declared_entity_is_still_refused_before_any_repair() -> None:
    data = b'<!DOCTYPE x [<!ENTITY a "b">]>' + _rss("<title>R&D &a;</title>")
    with pytest.raises(FeedParseError, match="declares XML entities"):
        parse_feed(data, "X", PRESS)


# ── FINMA and the ESRB (owner, 2026-12-22; docs/domain/radar-sources.md) ─────────────────────────────────────────────
def test_finma_news_in_english_without_the_sanction_list_notices() -> None:
    items = _parse("finma", "feed_finma.xml")
    titles = [it.title for it in items]
    # 50 in the feed: 25 sanction-list notices (the feed's own categories "Financial sanction" and "International
    # sanction", German titles) and one speech with a German title are not stored
    assert len(items) == 24
    assert items[0].title == "Federal Council appoints new member to FINMA’s Board of Directors"
    assert items[0].published_at == dt.datetime(2026, 12, 4, 7, 43, 14, tzinfo=UTC)
    assert not any("Sanktion" in t or "Verordnung" in t for t in titles)
    assert "Effektive und effiziente Finanzmarktaufsicht – zehn Kernelemente" not in titles
    # the item's own category is kept; an enforcement press release is stored like any other press release
    assert {it.category for it in items} == {"Press release", "Addresses and specialist articles"}
    assert "FINMA concludes enforcement proceeding against Julius Bär" in titles
    assert all(it.publisher == "FINMA" and it.link.startswith("https://www.finma.ch/en/") for it in items)


def test_esrb_three_feeds_and_their_labels() -> None:
    assert [f.label for f in FEEDS["esrb"][1]] == ["News", "Publication", "Policy"]
    # the fourth feed (national authorities' notifications) is not read
    assert not any("nat_policy" in f.url for f in FEEDS["esrb"][1])
    press = _parse("esrb", "feed_esrb_press.xml", 0)
    pub = _parse("esrb", "feed_esrb_pub.xml", 1)
    policy = _parse("esrb", "feed_esrb_policy.xml", 2)
    assert (len(press), len(pub), len(policy)) == (15, 15, 15)
    assert press[0].title == ("Christine Lagarde: Hearing of the Committee on Economic and Monetary Affairs of the "
                              "European Parliament")
    assert pub[0].title == "ESRB risk dashboard, November 2026 (Issue 58)"
    assert pub[0].category == "Publication"
    assert policy[0].title.startswith("ESRB response to the European Commission’s Communication on the competitiveness")
    assert policy[0].published_at.date() == dt.date(2026, 12, 14)
    everything = press + pub + policy
    assert all(it.publisher == "ESRB" and it.link.startswith("https://www.esrb.europa.eu/") for it in everything)
    assert len({it.link for it in everything}) == 45  # no item is in two of the three feeds
