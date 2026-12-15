"""SPEC-0016 REQ-1651, AC-1651 on the real tables: the `googlenews` source is registered and owner-only; its items go in
as News of region 'georgia' with their own publisher; a headline already stored from an outlet is not stored again;
a second run stores nothing new (G3)."""

from __future__ import annotations

import datetime as dt
from pathlib import Path

import httpx

from ingest import feeds

SAVED = (Path(__file__).parent.parent / "fixtures" / "georgia" / "google_news_georgia.xml").read_bytes()
JAMNEWS_OWN = "“Resign, Tbilisi mayor!” – Saturday pro-European march. Video podcast “Protests in Georgia”"


def test_the_source_is_registered_and_owner_only(s) -> None:
    s.admin()
    assert s.rows("select name, shareable from core.sources where id = 'googlenews'") == [("Google News", False)]


def test_stored_once_with_publishers_and_without_the_outlets_own_headline(s) -> None:
    s.role("ingest_writer")
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    own = [feeds.FeedItem(JAMNEWS_OWN, "https://jam-news.test/resign", "JAMnews", "News", now() - dt.timedelta(days=1))]
    assert feeds.store(s.conn, "jamnews", "news", lambda: own, now, "georgia").rows_added == 1

    def load() -> list[feeds.FeedItem]:
        return feeds.parse_google_news(SAVED).items

    first = feeds.store(s.conn, "googlenews", "news", feeds._without_stored_titles(s.conn, load, now), now, "georgia")
    assert (first.result, first.rows_added) == ("success", 7)  # 8 kept by the rules, JAMnews' headline already stored
    rows = s.rows("select publisher, region, kind from markets.feed_items where source_id = 'googlenews' order by publisher")
    # sorted here, not by the database: its collation puts "georgiaonline.ge" before "Latest…", Python's order after
    assert sorted(r[0] for r in rows) == sorted(["Civil Georgia", "Caucasian Knot", "Civil Georgia", "SOVA", "EastFruit",
                                                 "georgiaonline.ge", "Latest news from Azerbaijan"])
    assert {(r[1], r[2]) for r in rows} == {("georgia", "news")}
    second = feeds.store(s.conn, "googlenews", "news", feeds._without_stored_titles(s.conn, load, now), now, "georgia")
    assert (second.result, second.rows_added) == ("success", 0)
    assert s.rows("select count(*) from markets.feed_items where source_id = 'googlenews'") == [(7,)]


def test_the_url_is_the_one_the_probe_reads() -> None:
    assert httpx.URL(feeds.GOOGLE_NEWS_GEORGIA_URL).host == "news.google.com"
