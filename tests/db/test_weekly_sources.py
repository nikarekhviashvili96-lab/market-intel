"""SPEC-0020 REQ-2011; AC-2015 (database part) — PLAN-0011 T1: the three feeds of AI companies' own posts are
registered owner-only, and row-level security gives their items to the owner alone. Every title is invented."""

from __future__ import annotations

import datetime as dt

from ingest import feeds

THREE = {"googleai": "Google", "mistral": "Mistral", "nvidia": "NVIDIA"}
AT = dt.datetime(2026, 12, 18, 9, tzinfo=dt.timezone.utc)
OURS = "select source_id, region from markets.feed_items where link like 'https://weekly.test/%%' order by source_id"


def _store_one_each(s) -> None:
    s.role("ingest_writer")
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    for source_id, name in THREE.items():
        item = [feeds.FeedItem("Sample AI model released", f"https://weekly.test/{source_id}", name, "News", AT)]
        run = feeds.store(s.conn, source_id, "news", lambda item=item: item, now, "ai")
        assert (run.result, run.rows_added) == ("success", 1), source_id


def test_the_three_are_registered_and_not_shareable(s) -> None:
    s.admin()
    rows = {r[0]: r[1:] for r in s.rows(
        "select id, name, shareable, terms_url, sharing_basis from core.sources where id = any(%s)", (list(THREE),))}
    assert {i: r[0] for i, r in rows.items()} == THREE
    for source_id, (_name, shareable, terms_url, basis) in rows.items():
        assert shareable is False, source_id
        assert terms_url.startswith("https://"), source_id
        assert "Owner-only" in basis and "SPEC-0020" in basis, source_id


def test_the_owner_reads_the_items_and_a_viewer_reads_none(s) -> None:
    _store_one_each(s)
    owner, viewer = s.new_account(), s.new_account()
    s.make_owner(owner)
    s.user(owner)
    assert s.rows(OURS) == [(i, "ai") for i in sorted(THREE)]
    s.user(viewer)
    assert s.rows(OURS) == []
    assert s.rows("select count(*) from markets.feed_items where source_id = any(%s)", (list(THREE),)) == [(0,)]
    s.anon()
    s.refused("select * from markets.feed_items")
