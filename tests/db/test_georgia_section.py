"""SPEC-0012 REQ-1205, REQ-1207: Georgia news goes in as the job with region 'georgia', existing items stay 'global', a
region that is not a lower-case word is refused; the outlets are owner-only, the Pension Fund's source shareable and its
seven series in the registry (row-level security itself is the one tests/db/test_access.py already covers)."""

from __future__ import annotations

import datetime as dt

import psycopg

from ingest import feeds


def test_georgia_items_carry_their_region(s) -> None:
    s.role("ingest_writer")
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    at = dt.datetime(2026, 12, 11, 9, tzinfo=dt.timezone.utc)
    ge = [feeds.FeedItem("Parliament adopts the budget", "https://g.test/1", "1TV", "News", at)]
    gl = [feeds.FeedItem("Stocks rise", "https://g.test/2", "Wire", "general", at)]
    assert feeds.store(s.conn, "1tv", "news", lambda: ge, now, "georgia").rows_added == 1
    assert feeds.store(s.conn, "finnhub", "news", lambda: gl, now).rows_added == 1
    assert s.rows("select link, region from markets.feed_items where link like 'https://g.test/%%' order by link") == [
        ("https://g.test/1", "georgia"), ("https://g.test/2", "global")]


def test_a_region_must_be_a_lower_case_word(s) -> None:
    s.role("ingest_writer")
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    at = dt.datetime(2026, 12, 11, 9, tzinfo=dt.timezone.utc)
    item = [feeds.FeedItem("x", "https://g.test/3", "1TV", "News", at)]
    run = feeds.store(s.conn, "1tv", "news", lambda: item, now, "Georgia; drop")
    assert run.result == "failed" and run.error and run.error.startswith("database error")


def test_pension_fund_series_are_registered_and_shareable(s) -> None:
    s.admin()
    ids = {r[0] for r in s.rows("select id from core.series where source_id = 'pfg'")}
    assert ids == {"PFGNAV", "PFGUNITCONS", "PFGUNITBAL", "PFGUNITDYN", "PFGPARTICIPANTS", "PFGBENEFICIARIES", "PFGPAIDOUT"}
    assert s.rows("select shareable from core.sources where id = 'pfg'") == [(True,)]
    assert s.rows("select count(*) from core.sources where id in ('1tv','ocmedia','jamnews','netgazeti','forbesge')"
                  " and not shareable") == [(5,)]
    assert s.rows("select count(*) from core.series where id in ('GEOSTATUNEMP', 'GEOSTATGDPYOY')") == [(2,)]
    try:
        s.conn.execute("insert into markets.feed_items (link, source_id, kind, title, publisher, category,"
                       " published_at, as_of, run_id, region) values ('https://g.test/4', '1tv', 'news', 'x', '1TV',"
                       " 'News', now(), now(), gen_random_uuid(), 'GEORGIA')")
        raise AssertionError("an upper-case region was accepted")
    except psycopg.errors.CheckViolation:
        pass
