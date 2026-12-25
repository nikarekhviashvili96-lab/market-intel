"""SPEC-0021 REQ-2103, REQ-2107; AC-2104 (source part), AC-2107 (CI database) — PLAN-0009 T4: the five outlets of
News → Investing are registered owner-only, and row-level security gives their headlines, and Finnhub's, to the owner
alone — whatever page or address asks. Every title is invented."""

from __future__ import annotations

import datetime as dt
import uuid

from ingest import feeds

FIVE = {"cnbc": "CNBC", "semafor": "Semafor", "pewire": "Private Equity Wire", "hedgeweek": "Hedgeweek",
        "altcredit": "Alternative Credit Investor"}
NOT_FOUND = {"semafor", "altcredit"}  # no terms page was found on 2026-12-22
AT = dt.datetime(2026, 12, 22, 9, tzinfo=dt.timezone.utc)
OURS = "select source_id, region from markets.feed_items where link like 'https://investing.test/%%' order by source_id"


def _store_one_each(s) -> None:
    s.role("ingest_writer")
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    for source_id, region in [*((i, "investing") for i in FIVE), ("finnhub", "global")]:
        item = [feeds.FeedItem("Alpha agrees merger", f"https://investing.test/{source_id}", "Sample", "News", AT)]
        run = feeds.store(s.conn, source_id, "news", lambda item=item: item, now, region)
        assert (run.result, run.rows_added) == ("success", 1), source_id
        again = feeds.store(s.conn, source_id, "news", lambda item=item: item, now, region)
        assert (again.result, again.rows_added) == ("success", 0), source_id


def test_the_five_outlets_are_registered_owner_only(s) -> None:
    s.admin()
    rows = {r[0]: r[1:] for r in s.rows(
        "select id, name, shareable, terms_url, sharing_basis from core.sources where id = any(%s)", (list(FIVE),))}
    assert {i: r[0] for i, r in rows.items()} == FIVE
    for source_id, (_name, shareable, terms_url, basis) in rows.items():
        assert shareable is False, source_id
        assert terms_url.startswith("https://"), source_id
        assert "never given to an AI model" in basis, source_id
        assert ("terms not found" in basis) == (source_id in NOT_FOUND), source_id


def test_the_two_refused_outlets_are_not_registered(s) -> None:
    s.admin()
    assert s.rows("select id from core.sources where id ~* 'crunch' or name ~* 'techcrunch|crunchbase'") == []


def test_the_owner_reads_the_items_and_a_viewer_reads_none(s) -> None:
    _store_one_each(s)
    owner, viewer = s.new_account(), s.new_account()
    s.make_owner(owner)
    s.user(owner)
    assert s.rows(OURS) == sorted([*((i, "investing") for i in FIVE), ("finnhub", "global")])
    s.user(viewer)
    assert s.rows(OURS) == []
    # asked directly, by region or by source, for anything these six ever stored
    assert s.rows("select count(*) from markets.feed_items where region = 'investing' or source_id = any(%s)",
                  ([*FIVE, "finnhub"],)) == [(0,)]


def test_an_account_without_a_role_and_a_signed_out_reader_get_nothing(s) -> None:
    _store_one_each(s)
    stranger = s.new_account()
    s.admin()  # a new account is a viewer: take the role away
    s.conn.execute("delete from core.user_roles where user_id = %s", (stranger,))
    s.user(stranger)
    assert s.rows(OURS) == []
    s.user(uuid.uuid4())  # a signed-in id the site does not know
    assert s.rows(OURS) == []
    s.anon()
    s.refused("select * from markets.feed_items")
