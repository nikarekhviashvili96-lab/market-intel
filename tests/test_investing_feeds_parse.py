"""SPEC-0021 REQ-2103, REQ-2106, REQ-2108; AC-2104, AC-2106 (link part), AC-2110 — PLAN-0009 T5, T6: the feeds of News →
Investing (CNBC's two wait: PLAN-0009, deviations). What a slow, huge or hostile answer does: tests/test_investing_feeds_hostile.py. The samples (tests/fixtures/investing/) keep the real structure of each feed as fetched on 2026-12-25,
with invented titles and links: no real headline is in the repository."""

from __future__ import annotations

import dataclasses
import datetime as dt
from pathlib import Path

import httpx
import pytest

from ingest import feeds
from ingest.feeds import FEEDS, INVESTING_FEEDS, FeedItem, read_outlet
from ingest.job import SourceError

FIX = Path(__file__).parent / "fixtures" / "investing"
NOW = dt.datetime(2026, 12, 25, 6, tzinfo=dt.timezone.utc)
# SPEC-0021 §4.1, rows 3–6, the owner's "yes" of 2026-12-22 → the saved sample. Rows 1 and 2, CNBC's, are not read.
FOUR = {
    "https://www.semafor.com/rss.xml": "feed_semafor.xml",
    "https://privateequitywire.com/feed/": "feed_pewire.xml",
    "https://hedgeweek.com/feed/": "feed_hedgeweek.xml",
    "https://alternativecreditinvestor.com/feed/": "feed_altcredit.xml",
}


def _items(source_id: str) -> list[FeedItem]:
    outlet = INVESTING_FEEDS[source_id]
    return read_outlet((FIX / FOUR[outlet.url]).read_bytes(), outlet, NOW)[0]


def test_the_list_holds_four_accepted_feeds_and_no_other() -> None:
    assert {i: o.url for i, o in INVESTING_FEEDS.items()} == dict(
        zip(("semafor", "pewire", "hedgeweek", "altcredit"), FOUR, strict=True))
    # one link is one row, under the source that stores it first: a CNBC article read here before Finnhub gives it would
    # never reach Global, the AI tab, the Overview or the Digest
    assert "cnbc" not in INVESTING_FEEDS


def test_semafor_keeps_its_business_items_only() -> None:
    items = _items("semafor")
    assert [it.title for it in items] == ["Sample: Fund Zeta raises $3bn", "Sample: A chip plant opens"]
    assert {it.publisher for it in items} == {"Semafor"}


@pytest.mark.parametrize(("source_id", "publisher", "newest"), [
    ("pewire", "Private Equity Wire", 13), ("hedgeweek", "Hedgeweek", 14)])
def test_the_two_busy_outlets_give_their_ten_newest(source_id: str, publisher: str, newest: int) -> None:
    items = _items(source_id)
    assert [it.title for it in items] == [f"Sample: {publisher} story {n}" for n in range(newest, newest - 10, -1)]
    assert {it.publisher for it in items} == {publisher}


def test_alternative_credit_investor() -> None:
    items = _items("altcredit")
    assert [it.title for it in items] == ["Sample: Eta leads financing for Theta’s deal", "Sample: Direct lending steady",
                                          "Sample: Iota closes credit fund"]
    assert items[2].published_at == dt.datetime(2026, 12, 22, 9, 30, tzinfo=dt.timezone.utc)


def test_the_five_facts_only() -> None:
    for source_id in INVESTING_FEEDS:
        for it in _items(source_id):
            assert it.image_url is None and it.category == "News"
            assert "Invented text" not in " ".join(map(str, dataclasses.astuple(it)))


# ── the run ──────────────────────────────────────────────────────────────────────────────────────────────────────────
class _Cursor:
    rowcount = 0


class _Db:
    """markets.feed_items (one row per link) and core.job_runs, in memory."""

    def __init__(self) -> None:
        self.items: dict[str, tuple[str, str, str]] = {}
        self.runs: list[tuple] = []

    def __enter__(self) -> None:
        return None

    def __exit__(self, *a: object) -> None:
        return None

    def transaction(self) -> "_Db":
        return self

    def execute(self, sql: str, params: tuple) -> _Cursor:
        cur = _Cursor()
        if sql == feeds.SQL_INSERT:
            fresh = [link for link in params[5] if link not in self.items]
            self.items.update({link: params[:3] for link in fresh})
            cur.rowcount = len(fresh)
        elif sql == feeds.SQL_INSERT_COUNTRY:  # SPEC-0018 step C; what it stores: tests/test_country_news_store.py
            cur.rowcount = len(params[3])
        else:
            assert "core.job_runs" in sql, sql
            self.runs.append((params[1], params[4], params[5], params[6]))
        return cur


def _run(monkeypatch: pytest.MonkeyPatch, db: _Db, down: str = "") -> dict[str, feeds.FeedRun]:
    def fetch_feed(client: httpx.Client, url: str) -> bytes:
        if url not in FOUR or url == down:
            raise SourceError(f"{httpx.URL(url).host} answered HTTP 503")
        return (FIX / FOUR[url]).read_bytes()

    def fetch_json(*a: object) -> object:
        raise SourceError("down")

    monkeypatch.setattr(feeds, "fetch_feed", fetch_feed)
    monkeypatch.setattr(feeds, "fetch_json", fetch_json)
    return {r.source_id: r for r in feeds.run_all(db, httpx.Client(), "", lambda: NOW)}  # type: ignore[arg-type]


def test_stored_as_news_of_region_investing_and_a_second_run_adds_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    db = _Db()
    first = _run(monkeypatch, db)
    counts = {"semafor": 2, "pewire": 10, "hedgeweek": 10, "altcredit": 3}
    assert {i: (first[i].result, first[i].rows_added) for i in INVESTING_FEEDS} == {i: ("success", n) for i, n in counts.items()}
    assert {row[1:] for row in db.items.values()} == {("news", "investing")}
    assert {i: sum(row[0] == i for row in db.items.values()) for i in counts} == counts
    second = _run(monkeypatch, db)
    assert {i: (second[i].result, second[i].rows_added) for i in INVESTING_FEEDS} == {i: ("success", 0) for i in counts}


def test_they_are_stored_after_every_source_that_was_there_before(monkeypatch: pytest.MonkeyPatch) -> None:
    order = list(_run(monkeypatch, _Db()))
    later = [*feeds.COUNTRY_FEEDS, *feeds.AI_OUTLETS]  # SPEC-0018 step C, SPEC-0020: the groups after Investing's
    assert order[-4 - len(later):] == [*INVESTING_FEEDS, *later]
    assert set(FEEDS) | {"worldbank", feeds.GOOGLE_NEWS_ID} <= set(order[:-4 - len(later)])


@pytest.mark.parametrize("down", sorted(FOUR))
def test_one_failed_feed_stops_no_other(monkeypatch: pytest.MonkeyPatch, down: str) -> None:  # REQ-2108, AC-2110
    db = _Db()
    runs = _run(monkeypatch, db, down)
    mine = next(i for i, outlet in INVESTING_FEEDS.items() if down == outlet.url)
    assert runs[mine].result == "failed" and "HTTP 503" in (runs[mine].error or "")
    assert (mine, "failed", 0, runs[mine].error) in db.runs
    for other in set(INVESTING_FEEDS) - {mine}:
        assert runs[other].result == "success" and runs[other].rows_added > 0
    assert not any(row[0] == mine for row in db.items.values())
