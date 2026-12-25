"""SPEC-0004 REQ-404–REQ-407: the News and Radar parsers (ingest/feeds.py) on documents shaped like the real feeds
seen on 2026-11-29 — RSS 2.0 (FSB, ECB, EBA, Fed with CDATA and a byte-order mark, BoE with a "Z" zone), RSS 1.0
(BIS) and Atom — and Finnhub's general news list."""

from __future__ import annotations

import datetime as dt

import pytest

from ingest.feeds import Feed, FeedParseError, parse_feed, parse_finnhub

UTC = dt.timezone.utc
PRESS = Feed("Press release", "https://example.org/rss")

RSS2 = b"""<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>FSB</title>
<item><title>  FSB publishes
  2026 G-SIB list </title><link>https://www.fsb.org/2026/11/fsb-publishes-2026-g-sib-list/</link>
<pubDate>Wed, 25 Nov 2026 17:00:00 +0000</pubDate><description>long text that is never stored</description></item>
<item><title>No date</title><link>https://www.fsb.org/x/</link></item>
<item><title>Bad link</title><link>javascript:alert(1)</link><pubDate>Wed, 25 Nov 2026 17:00:00 +0000</pubDate></item>
</channel></rss>"""

FED = (
    "﻿<?xml version=\"1.0\" encoding=\"utf-8\" ?><rss version=\"2.0\"><channel><title>FRB</title><item>"
    "<title>Agencies announce dollar thresholds</title>"
    "<link><![CDATA[https://www.federalreserve.gov/newsevents/pressreleases/bcreg20261125b.htm]]></link>"
    "<category>Banking and Consumer Regulatory Policy</category>"
    "<pubDate><![CDATA[Wed, 25 Nov 2026 20:00:00 GMT]]></pubDate></item></channel></rss>"
).encode("utf-8")

BOE = (b'<rss xmlns:a10="http://www.w3.org/2005/Atom" version="2.0"><channel><title>News</title><item>'
       b'<guid isPermaLink="false">{D3CE}</guid><link>https://www.bankofengland.co.uk/news/2026/november/x</link>'
       b'<title>Payments systems MoU </title><pubDate>Thu, 26 Nov 2026 15:00:00 Z</pubDate></item></channel></rss>')

BIS = b"""<?xml version="1.0" encoding="utf-8"?>
<rdf:RDF xmlns="http://purl.org/rss/1.0/" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
 xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel rdf:about="https://www.bis.org"><title>BIS</title></channel>
<item rdf:about="https://www.bis.org/media-releases/20261125-x"><title>Basel Committee publishes details</title>
<link>https://www.bis.org/media-releases/20261125-x</link><dc:date>2026-11-25T00:00:00Z</dc:date></item>
</rdf:RDF>"""

ATOM = b"""<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>X</title>
<entry><title>An Atom entry</title><link rel="self" href="https://example.org/self"/>
<link href="https://example.org/a"/><updated>2026-11-20T10:00:00+01:00</updated></entry></feed>"""


def test_rss2_keeps_title_link_date_and_skips_incomplete_items() -> None:
    items = parse_feed(RSS2, "FSB", Feed("Publication", "https://www.fsb.org/feed/"))
    assert len(items) == 1
    it = items[0]
    assert (it.title, it.link, it.publisher, it.category) == (
        "FSB publishes 2026 G-SIB list", "https://www.fsb.org/2026/11/fsb-publishes-2026-g-sib-list/", "FSB",
        "Publication",
    )
    assert it.published_at == dt.datetime(2026, 11, 25, 17, 0, tzinfo=UTC)


def test_fed_cdata_bom_and_the_items_own_category() -> None:
    [it] = parse_feed(FED, "Federal Reserve", Feed("Press release", "https://x.org", item_category=True))
    assert it.link.endswith("bcreg20261125b.htm")
    assert it.category == "Banking and Consumer Regulatory Policy"
    assert it.published_at == dt.datetime(2026, 11, 25, 20, 0, tzinfo=UTC)


def test_the_feeds_label_is_used_unless_the_feed_names_the_topic() -> None:
    [it] = parse_feed(FED, "Federal Reserve", PRESS)
    assert it.category == "Press release"


def test_boe_z_zone() -> None:
    [it] = parse_feed(BOE, "Bank of England", Feed("News", "https://x.org"))
    assert it.title == "Payments systems MoU"
    assert it.published_at == dt.datetime(2026, 11, 26, 15, 0, tzinfo=UTC)


def test_bis_rss1_rdf() -> None:
    [it] = parse_feed(BIS, "BIS", PRESS)
    assert (it.title, it.published_at) == ("Basel Committee publishes details", dt.datetime(2026, 11, 25, tzinfo=UTC))


def test_atom_takes_the_alternate_link_and_converts_to_utc() -> None:
    [it] = parse_feed(ATOM, "X", PRESS)
    assert it.link == "https://example.org/a"
    assert it.published_at == dt.datetime(2026, 11, 20, 9, 0, tzinfo=UTC)


@pytest.mark.parametrize(
    "data",
    [
        b"<html><body>Not found</body></html>",
        b"not xml at all",
        b'<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaa">]><rss><channel><item><title>&a;</title></item></channel></rss>',
        b'<rss version="2.0"><channel><title>Empty</title></channel></rss>',
    ],
    ids=["html", "garbage", "entities", "no-items"],
)
def test_a_document_that_is_not_a_usable_feed_is_refused(data: bytes) -> None:
    with pytest.raises(FeedParseError):
        parse_feed(data, "X", PRESS)


# ── Finnhub ───────────────────────────────────────────────────────────────────────────────────────────────────────
NEWS = [
    {"category": "top news", "datetime": 1795941000, "headline": "Stocks rise as yields ease", "id": 7, "image": "",
     "related": "", "source": "Reuters", "summary": "never stored", "url": "https://www.reuters.com/markets/x"},
    {"category": "business", "datetime": 0, "headline": "No date", "source": "CNBC", "url": "https://cnbc.com/y"},
    {"category": "business", "datetime": 1795941000, "headline": "", "source": "CNBC", "url": "https://cnbc.com/z"},
]


def test_finnhub_keeps_five_facts_and_skips_incomplete_entries() -> None:
    [it] = parse_finnhub(NEWS)
    assert (it.title, it.link, it.publisher, it.category) == (
        "Stocks rise as yields ease", "https://www.reuters.com/markets/x", "Reuters", "top news",
    )
    assert it.published_at == dt.datetime.fromtimestamp(1795941000, UTC)


def test_finnhub_empty_list_is_no_news_not_an_error() -> None:
    assert parse_finnhub([]) == []


@pytest.mark.parametrize("payload", [{"error": "Invalid API key"}, "text", [1, 2], [{"headline": "x", "datetime": 1}]])
def test_finnhub_error_or_unusable_answer_is_refused(payload: object) -> None:
    with pytest.raises(FeedParseError):
        parse_finnhub(payload)


def test_finnhub_drops_a_lifestyle_item_and_keeps_a_markets_item() -> None:  # D-041
    lifestyle = {"category": "top news", "datetime": 1795941000, "source": "CNBC", "url": "https://www.cnbc.com/a",
                 "headline": "I retired at 45 with $1 million: here are my best money tips"}
    markets = {"category": "top news", "datetime": 1795941000, "source": "Reuters", "url": "https://www.reuters.com/b",
               "headline": "Treasury yields climb as Fed signals fewer rate cuts"}
    assert [it.title for it in parse_finnhub([lifestyle, markets])] == [markets["headline"]]


def test_a_failed_fetch_is_re_raised_with_its_own_error() -> None:
    # Python deletes `except ... as exc` names when the block ends: a closure over `exc` raised NameError instead of
    # the fetch's error, and one unreachable feed stopped the whole run (ingest run 48962420706, 2026-12-12).
    from ingest.feeds import _settle
    from ingest.job import SourceError

    def boom() -> list:
        raise ConnectionError("feed unreachable")

    load = _settle(boom)
    with pytest.raises(SourceError, match="ConnectionError"):  # this feed's failure, by its name (PLAN-0009's review)
        load()
