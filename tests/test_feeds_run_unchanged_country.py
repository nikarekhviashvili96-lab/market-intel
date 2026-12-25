"""PLAN-0013 T4 (owner's rule for the newsletter's freeze): the country news feeds change nothing for any source the job
read before them, News → Investing's included. The run of tests/test_feeds_run_unchanged.py is made once more, this time
with Investing's saved answers too, and compared with a record made by the code as it was before the country feeds
(tests/fixtures/country_news/feeds_run_before.json, 2026-12-25, the commit before `ingest/country_news.py` came in)."""

from __future__ import annotations

import json

import pytest

from ingest import feeds
from tests import test_feeds_run_unchanged as whole_run
from tests.test_investing_feeds_parse import FOUR

BEFORE = whole_run.FIX / "country_news" / "feeds_run_before.json"


def record(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> dict[str, dict]:
    for url, name in FOUR.items():
        monkeypatch.setitem(whole_run.SAVED, url, f"investing/{name}")
    older, investing = whole_run.record(monkeypatch, capsys)
    return {"older": older, "investing": investing}


def test_every_source_from_before_the_country_feeds_stores_and_logs_the_same(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    before = json.loads(BEFORE.read_text(encoding="utf-8"))
    now = record(monkeypatch, capsys)
    for part in ("older", "investing"):
        for what in ("log", "runs", "rows"):
            assert now[part][what] == before[part][what], (part, what)


def test_the_record_holds_every_source() -> None:
    before = json.loads(BEFORE.read_text(encoding="utf-8"))
    ran = {r[0] for part in before.values() for r in part["runs"]}
    assert ran == {"finnhub", *feeds.FEEDS, *feeds.GEORGIA_FEEDS, *feeds.AI_FEEDS, "worldbank", feeds.GOOGLE_NEWS_ID,
                   *feeds.INVESTING_FEEDS}
    assert all(before["investing"]["rows"][i]["count"] > 0 for i in feeds.INVESTING_FEEDS)


def test_the_statement_the_older_sources_are_stored_with_is_the_same() -> None:
    assert feeds.SQL_INSERT == (
        "insert into markets.feed_items"
        " (link, source_id, kind, region, title, publisher, category, published_at, as_of, run_id, image_url)"
        " select u.link, %s, %s, %s, u.title, u.publisher, u.category, u.published_at, %s, %s, u.image_url"
        " from unnest(%s::text[], %s::text[], %s::text[], %s::text[], %s::timestamptz[], %s::text[])"
        " as u(link, title, publisher, category, published_at, image_url)"
        " on conflict (link) do nothing")
