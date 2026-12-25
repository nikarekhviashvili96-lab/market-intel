"""SPEC-0020 REQ-2011; AC-2015 — PLAN-0011 T1: Google's AI blog, Mistral and NVIDIA are read as the outlets are: asked
after every other source is stored, from their own site alone, and whatever goes wrong is a note, never a red run. Their
items are News of region 'ai'. The three answers are those fetched on 2026-12-25 (tests/fixtures/ai/)."""

from __future__ import annotations

import datetime as dt
from pathlib import Path

import httpx
import psycopg
import pytest

from ingest import feeds
from ingest.feeds import AI_OUTLETS, FeedItem, read_outlet
from tests.test_investing_feeds_hostile import _feed, _job, _ok, _run
from tests.test_investing_feeds_parse import _Db

FIX = Path(__file__).parent / "fixtures" / "ai"
AT = dt.datetime(2026, 12, 25, 12, tzinfo=dt.timezone.utc)
THREE = ["googleai", "mistral", "nvidia"]


def _read(source_id: str) -> list[FeedItem]:
    items, dropped = read_outlet((FIX / f"feed_{source_id}.xml").read_bytes(), AI_OUTLETS[source_id], AT)
    assert dropped == 0
    return items


def test_googles_ai_blog() -> None:
    items = _read("googleai")
    assert len(items) == 20
    assert items[0].title == "70 of our most helpful tips and prompts of 2026"
    assert {it.publisher for it in items} == {"Google"}


def test_mistrals_newest_twenty_of_its_whole_archive() -> None:
    items = _read("mistral")
    assert len(items) == 20  # 101 in the feed
    assert items[0].title == "Mistral Discovery: Frontier AI in the hands of scientists"
    assert items[0].published_at == dt.datetime(2026, 12, 22, 12, 0, 42, tzinfo=dt.timezone.utc)
    assert {it.publisher for it in items} == {"Mistral"}


def test_nvidias_blog() -> None:
    items = _read("nvidia")
    assert len(items) == 18
    assert "What Should Companies Invest in When AI Models Keep Getting Better?" in [it.title for it in items]
    assert {it.publisher for it in items} == {"NVIDIA"}


def test_the_three_are_outlets_and_not_among_the_older_sources() -> None:
    assert list(AI_OUTLETS) == THREE
    assert not set(THREE) & set(feeds.AI_FEEDS)
    assert all(outlet.newest == 20 for outlet in AI_OUTLETS.values())


def test_stored_last_as_news_of_region_ai() -> None:
    db = _Db()
    runs = _run({}, db)
    assert list(runs)[-3:] == THREE
    assert [r[0] for r in db.runs][-3:] == THREE
    assert {row[:3] for row in map(tuple, db.items.values()) if row[0] in THREE} == {(i, "news", "ai") for i in THREE}


@pytest.mark.parametrize("answer", [
    lambda: httpx.Response(503),
    lambda: httpx.Response(302, headers={"location": "https://elsewhere.test/rss"}),
    lambda: _ok(b"not a feed"),
    lambda: httpx.Response(200, headers={"content-encoding": "gzip"}, stream=httpx.ByteStream(b"x")),
])
@pytest.mark.parametrize("source_id", THREE)
def test_a_bad_answer_is_a_note(source_id: str, answer) -> None:  # type: ignore[no-untyped-def]
    db = _Db()
    runs = _run({AI_OUTLETS[source_id].url: answer}, db)
    assert (runs[source_id].result, runs[source_id].fault) == ("failed", False)
    assert {i for i in THREE if runs[i].result == "failed"} == {source_id}
    assert set(feeds.FEEDS) <= {row[0] for row in db.items.values()}


def test_a_redirect_on_its_own_site_is_followed_and_an_item_off_it_is_dropped() -> None:
    db = _Db()
    runs = _run({
        AI_OUTLETS["mistral"].url: lambda: httpx.Response(302, headers={"location": "/news/rss"}),
        "https://mistral.ai/news/rss": lambda: _ok(_feed(("Ours", "https://mistral.ai/a"), ("Not", "https://bis.org/b"))),
    }, db)
    assert (runs["mistral"].result, runs["mistral"].rows_added, runs["mistral"].dropped) == ("success", 1, 1)
    assert "https://bis.org/b" not in db.items


def test_a_fault_of_our_own_code_in_one_of_them_does_not_turn_the_run_red(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    db = _Db()
    code, log = _job(monkeypatch, capsys, AI_OUTLETS["nvidia"].url, db)
    assert code == 0
    assert any(line.startswith("nvidia note: unexpected TypeError at ingest/feeds.py:") for line in log)
    assert not any("JOB FAILURE" in line for line in log)


class _NoSourceRow(_Db):
    """The three source rows are not there yet: the database refuses their run records."""

    def execute(self, sql: str, params: tuple):  # type: ignore[no-untyped-def]
        if "core.job_runs" in sql and params[1] in THREE:
            raise psycopg.errors.ForeignKeyViolation("no such source")
        return super().execute(sql, params)


def test_without_their_source_rows_the_run_still_ends_and_says_so() -> None:
    db = _NoSourceRow()
    runs = _run({}, db)
    for source_id in THREE:
        assert (runs[source_id].result, runs[source_id].fault) == ("failed", False)
        assert runs[source_id].error == "database error: ForeignKeyViolation; this run is not recorded"
    assert set(feeds.FEEDS) <= {row[0] for row in db.items.values()}
