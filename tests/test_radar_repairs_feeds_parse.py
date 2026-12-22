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
