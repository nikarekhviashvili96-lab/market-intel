"""SPEC-0008 AC-803 — the digests and the news sentiment: only the owner reads them; a viewer, an account with no role,
`anon` and the AI role read nothing and write nothing; the job role inserts, reads, and replaces a day's digest
(REQ-811); nobody truncates."""

from __future__ import annotations

import uuid

import psycopg
import pytest

TABLES = ["markets.digests", "markets.news_sentiment"]
HASH = "0" * 64


def seed(s) -> int:
    """One news item, one good digest that judged it — written as the job role, the way the guard writes them."""
    s.admin()
    run = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
        " values (%s, 'finnhub', now(), now(), 'success', 1)",
        (run,),
    )
    s.conn.execute(
        "insert into markets.feed_items (link, source_id, kind, title, publisher, category, published_at, as_of, run_id)"
        " values ('https://n.test/1', 'finnhub', 'news', 'Fed holds', 'Wire', 'general', now(), now(), %s)",
        (run,),
    )
    s.role("ingest_writer")
    digest = s.rows(
        "insert into markets.digests (digest_date, status, model, facts_hash, body)"
        " values (current_date, 'ok', 'm', %s, '{}') returning id",
        (HASH,),
    )[0][0]
    s.conn.execute(
        "insert into markets.news_sentiment (item_link, digest_id, label, confidence, assets, reason)"
        " values ('https://n.test/1', %s, 'Neutral', 0.6, '{SPY}', 'Expected.')",
        (digest,),
    )
    return digest


def writes(digest: int) -> list[tuple[str, tuple]]:
    return [
        ("insert into markets.digests (digest_date, status, model, facts_hash, body)"
         " values (current_date, 'ok', 'm', %s, '{}')", (HASH,)),
        ("insert into markets.news_sentiment (item_link, digest_id, label, confidence, reason)"
         " values ('https://n.test/1', %s, 'Bullish', 0.5, 'x')", (digest,)),
        ("update markets.digests set status = 'rejected'", ()),
        ("delete from markets.news_sentiment", ()),
    ]


def test_the_owner_reads_both(s) -> None:
    seed(s)
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    assert s.rows("select status from markets.digests") == [("ok",)]
    assert s.rows("select label, assets from markets.news_sentiment") == [("Neutral", ["SPY"])]


@pytest.mark.parametrize("who", ["viewer", "no role", "anon", "ai_reader"])
def test_others_read_nothing_and_write_nothing(s, who: str) -> None:
    digest = seed(s)
    if who == "anon":
        s.anon()
    elif who == "ai_reader":
        s.role("ai_reader")
    else:
        uid = s.new_account()
        if who == "no role":
            s.admin()
            s.conn.execute("delete from core.user_roles where user_id = %s", (uid,))
        s.user(uid)
    for table in TABLES:
        try:
            with s.conn.transaction():
                rows = s.rows(f"select * from {table}")
        except psycopg.errors.InsufficientPrivilege:
            rows = []
        assert rows == [], (who, table)
    for sql, params in writes(digest):
        s.refused(sql, params, error=psycopg.Error)


def test_the_job_inserts_reads_and_replaces_but_never_truncates(s) -> None:
    digest = seed(s)
    s.role("ingest_writer")
    assert s.rows("select count(*) from markets.digests") == [(1,)]
    s.conn.execute(
        "insert into markets.digests (digest_date, status, reason, model, facts_hash, body)"
        " values (current_date, 'rejected', %s, 'm', %s, '{}')",
        ("numbers: 9.99% is not a number in the facts", HASH),
    )
    s.conn.execute("update markets.digests set body = '{\"x\": 1}' where id = %s", (digest,))
    s.conn.execute("delete from markets.news_sentiment where digest_id = %s", (digest,))
    s.refused("truncate markets.digests", error=psycopg.Error)


def test_a_rejected_digest_needs_a_reason_and_a_label_must_be_known(s) -> None:
    digest = seed(s)
    s.role("ingest_writer")
    s.refused(
        "insert into markets.digests (digest_date, status, model, facts_hash, body)"
        " values (current_date, 'rejected', 'm', %s, '{}')",
        (HASH,),
        error=psycopg.Error,
    )
    s.refused(
        "insert into markets.news_sentiment (item_link, digest_id, label, confidence, reason)"
        " values ('https://n.test/1', %s, 'Positive', 0.5, 'x')",
        (digest,),
        error=psycopg.Error,
    )
