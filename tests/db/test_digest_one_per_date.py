"""SPEC-0008 REQ-811 / AC-809: one digest per data date — two regenerations of one date leave exactly one row, with the
second one's text and judgements; a rejected attempt is kept beside it until a good one replaces it.
SPEC-0009 REQ-901: the CFTC positions are written and read by the job only; nobody changes a stored report.
SPEC-0008 REQ-813: a feed source's items go in with one statement; a link already stored is not added twice."""

from __future__ import annotations

import copy
import datetime as dt
import uuid

import psycopg

from ingest import digest_guard as G
from ingest import feeds
from tests.test_digest_guard import FACTS, GOOD, LINKS


def seed_news(s) -> None:
    s.admin()
    run = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
        " values (%s, 'finnhub', now(), now(), 'success', 2)",
        (run,),
    )
    for link in LINKS.values():
        s.conn.execute(
            "insert into markets.feed_items (link, source_id, kind, title, publisher, category, published_at, as_of,"
            " run_id) values (%s, 'finnhub', 'news', 'T', 'Wire', 'general', now(), now(), %s)",
            (link, run),
        )


def test_two_regenerations_on_one_date_leave_exactly_one_row(s) -> None:
    seed_news(s)
    s.role("ingest_writer")
    first = G.store(s.conn, FACTS, LINKS, GOOD, "m", G.check(GOOD, FACTS))
    again = copy.deepcopy(GOOD)
    again["headline"] = "Stocks rise 1.23% as the 10-year yield climbs to 4.31%"
    again["sentiment"][0]["label"] = "Bullish"
    second = G.store(s.conn, FACTS, LINKS, again, "m", G.check(again, FACTS))
    assert second == first  # the same row, replaced in place
    assert s.rows("select count(*), max(body ->> 'headline') from markets.digests where digest_date = '2026-12-10'") == [
        (1, again["headline"])]
    assert s.rows("select label from markets.news_sentiment where digest_id = %s order by item_link", (first,)) == [
        ("Bullish",), ("Bearish",)]
    # a rejected attempt is stored beside the good one, and the next good one clears it
    made_up = copy.deepcopy(GOOD)
    made_up["headline"] = "Stocks up 9.99%"
    G.store(s.conn, FACTS, LINKS, made_up, "m", G.check(made_up, FACTS))
    assert s.rows("select status from markets.digests order by status") == [("ok",), ("rejected",)]
    G.store(s.conn, FACTS, LINKS, again, "m", G.check(again, FACTS))
    assert s.rows("select status from markets.digests") == [("ok",)]


def test_cot_positions_are_the_jobs_alone(s) -> None:
    s.role("ingest_writer")
    run = uuid.uuid4()
    with s.conn.transaction():  # the report first, the run record after it: the reference waits for the commit
        s.conn.execute(
            "insert into markets.cot_positions (contract_code, report_date, trader_group, long_positions,"
            " short_positions, as_of, run_id) values ('088691', '2026-12-01', 'non-commercial', 205002, 53764, now(), %s)",
            (run,),
        )
        s.conn.execute(
            "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
            " values (%s, 'cftc', now(), now(), 'success', 1)",
            (run,),
        )
    assert s.rows("select long_positions - short_positions from markets.cot_positions") == [(151238,)]
    s.refused("update markets.cot_positions set long_positions = 1", error=psycopg.Error)
    s.refused("delete from markets.cot_positions", error=psycopg.Error)
    for who in ("anon", "authenticated", "ai_reader"):
        s.admin()
        s.conn.execute(f"set local role {who}")
        s.refused("select * from markets.cot_positions")


def test_feed_items_go_in_with_one_statement(s) -> None:
    s.role("ingest_writer")
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    at = dt.datetime(2026, 12, 11, 9, tzinfo=dt.timezone.utc)
    items = [feeds.FeedItem("One", "https://n.test/x1", "Wire", "general", at, "https://img.test/1.jpg"),
             feeds.FeedItem("Two", "https://n.test/x2", "Wire", "general", at)]
    assert feeds.store(s.conn, "finnhub", "news", lambda: items, now).rows_added == 2
    assert feeds.store(s.conn, "finnhub", "news", lambda: items, now).rows_added == 0  # already stored
    assert s.rows("select title, image_url from markets.feed_items where link like 'https://n.test/x%%' order by link") == [
        ("One", "https://img.test/1.jpg"), ("Two", None)]


def test_the_regenerate_freshness_check_runs_as_the_job(s) -> None:
    """REQ-813: `--feeds-only --fresh-minutes` asks when News was last stored, as the job's role (live run 48806696241
    failed when it asked core.job_runs, which that role cannot read)."""
    from ingest import __main__ as M

    seed_news(s)
    s.role("ingest_writer")
    assert s.rows(M.SQL_LAST_NEWS)[0][0] is not None
