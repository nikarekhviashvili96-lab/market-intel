"""SPEC-0016 REQ-1651, AC-1651: Google News for Georgia inside the feeds run (ingest/feeds.py run_all) — stored as News
of region "georgia" with each item's own publisher, a headline an outlet already stored is not stored again, and a
second run stores nothing new. The database is a stand-in that keeps `markets.feed_items` in memory with the table's
one rule that matters here (one row per link); the real table is exercised in tests/db/test_google_news_georgia.py."""

from __future__ import annotations

import datetime as dt
from pathlib import Path

import httpx
import pytest

from ingest import feeds
from ingest.job import SourceError

SAVED = (Path(__file__).parent / "fixtures" / "georgia" / "google_news_georgia.xml").read_bytes()
NOW = dt.datetime(2026, 12, 14, 6, tzinfo=dt.timezone.utc)
JAMNEWS_OWN = "“Resign, Tbilisi mayor!” – Saturday pro-European march. Video podcast “Protests in Georgia”"


class Cursor:
    def __init__(self, rows: list[tuple], rowcount: int = 0) -> None:
        self._rows, self.rowcount = rows, rowcount

    def fetchall(self) -> list[tuple]:
        return self._rows


class Tx:
    def __enter__(self) -> None:
        return None

    def __exit__(self, *a: object) -> None:
        return None


class Db:
    """feed_items rows as dicts; job_runs as (source_id, result, rows_added, error)."""

    def __init__(self) -> None:
        self.items: list[dict] = []
        self.runs: list[tuple] = []

    def transaction(self) -> Tx:
        return Tx()

    def execute(self, sql: str, params: tuple) -> Cursor:
        if sql == feeds.SQL_INSERT:
            source_id, kind, region, _as_of, _run, links, titles, publishers, _cats, dates, _images = params
            have = {r["link"] for r in self.items}
            added = 0
            for link, title, publisher, when in zip(links, titles, publishers, dates, strict=True):
                if link not in have:
                    have.add(link)
                    added += 1
                    self.items.append({"link": link, "source_id": source_id, "kind": kind, "region": region,
                                       "title": title, "publisher": publisher, "published_at": when})
            return Cursor([], added)
        if sql == feeds.SQL_STORED_GEORGIA_TITLES:
            since, links = params
            return Cursor([(r["title"],) for r in self.items if r["kind"] == "news" and r["region"] == "georgia"
                           and r["published_at"] >= since and r["link"] not in links])
        if "core.job_runs" in sql:
            self.runs.append((params[1], params[4], params[5], params[6]))
            return Cursor([])
        raise AssertionError(f"unexpected statement: {sql[:60]}")


@pytest.fixture()
def only_google(monkeypatch: pytest.MonkeyPatch) -> list[bytes]:
    """Every other source is down (each is its own failed run); Google News answers with `answer[0]`."""
    answer = [SAVED]

    def fetch_feed(client: httpx.Client, url: str) -> bytes:
        if url == feeds.GOOGLE_NEWS_GEORGIA_URL:
            return answer[0]
        raise SourceError("down")

    def fetch_json(client: httpx.Client, url: str, params: dict[str, str]) -> object:
        raise SourceError("down")

    monkeypatch.setattr(feeds, "fetch_feed", fetch_feed)
    monkeypatch.setattr(feeds, "fetch_json", fetch_json)
    return answer


def _google(runs: list[feeds.FeedRun]) -> feeds.FeedRun:
    return next(r for r in runs if r.source_id == "googlenews")


def test_stored_as_georgia_news_with_each_publisher_and_not_the_outlets_own_headline(only_google: list[bytes]) -> None:
    db = Db()
    db.items.append({"link": "https://jam-news.net/resign-tbilisi-mayor/", "source_id": "jamnews", "kind": "news",
                     "region": "georgia", "title": JAMNEWS_OWN, "publisher": "JAMnews",
                     "published_at": NOW - dt.timedelta(days=1)})
    runs = feeds.run_all(db, httpx.Client(), "", lambda: NOW)  # type: ignore[arg-type]
    order = [r.source_id for r in runs]
    later = [*feeds.INVESTING_FEEDS, *feeds.COUNTRY_FEEDS, *feeds.AI_OUTLETS]  # SPEC-0021, SPEC-0018 step C, SPEC-0020
    assert order[-1 - len(later):] == ["googlenews", *later]  # after every outlet but those
    assert (_google(runs).result, _google(runs).rows_added) == ("success", 6)  # 7 kept by the rules, 1 already stored
    mine = [r for r in db.items if r["source_id"] == "googlenews"]
    assert {(r["kind"], r["region"]) for r in mine} == {("news", "georgia")}
    assert [r["publisher"] for r in mine] == ["Civil Georgia", "Caucasian Knot", "Civil Georgia", "SOVA",
                                              "georgiaonline.ge", "Latest news from Azerbaijan"]
    assert not any("Ocmulgee" in r["title"] or "recruiting" in r["title"] or r["title"].endswith("JAMnews") for r in mine)
    assert all(r["link"].startswith("https://news.google.com/") for r in mine)


def test_a_second_run_stores_nothing_new(only_google: list[bytes]) -> None:
    db = Db()
    first = _google(feeds.run_all(db, httpx.Client(), "", lambda: NOW))  # type: ignore[arg-type]
    count = len(db.items)
    second = _google(feeds.run_all(db, httpx.Client(), "", lambda: NOW))  # type: ignore[arg-type]
    assert (first.rows_added, second.result, second.rows_added, len(db.items)) == (7, "success", 0, count)


def test_the_same_headlines_under_new_links_are_not_stored_again(only_google: list[bytes]) -> None:
    """Google News' article links are its own redirect addresses: should one change, the title rule still holds."""
    db = Db()
    feeds.run_all(db, httpx.Client(), "", lambda: NOW)  # type: ignore[arg-type]
    count = len(db.items)
    only_google[0] = SAVED.replace(b"https://news.google.com/rss/articles/", b"https://news.google.com/rss/articles/x")
    again = _google(feeds.run_all(db, httpx.Client(), "", lambda: NOW))  # type: ignore[arg-type]
    assert (again.rows_added, len(db.items)) == (0, count)


def test_a_refused_fetch_is_a_failed_run_and_stores_nothing(only_google: list[bytes]) -> None:
    db = Db()
    only_google[0] = b"<html>Before you continue to Google</html>"
    run = _google(feeds.run_all(db, httpx.Client(), "", lambda: NOW))  # type: ignore[arg-type]
    assert (run.result, run.rows_added, db.items) == ("failed", 0, [])
    assert run.error == "Google News: not an RSS feed" or "well-formed" in (run.error or "")
    assert ("googlenews", "failed", 0, run.error) in db.runs
