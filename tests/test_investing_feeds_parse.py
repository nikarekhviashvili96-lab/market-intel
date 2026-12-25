"""SPEC-0021 REQ-2103, REQ-2106, REQ-2108; AC-2104, AC-2106 (link part), AC-2110 — PLAN-0009 T5, T6: the six feeds of
News → Investing. The samples (tests/fixtures/investing/) keep the real structure of each feed as fetched on 2026-12-25,
with invented titles and links: no real headline is in the repository."""

from __future__ import annotations

import dataclasses
import datetime as dt
from pathlib import Path

import httpx
import pytest

from ingest import feeds
from ingest.feeds import FEEDS, INVESTING_FEEDS, FeedItem, parse_feed, unique
from ingest.job import SourceError

FIX = Path(__file__).parent / "fixtures" / "investing"
NOW = dt.datetime(2026, 12, 25, 6, tzinfo=dt.timezone.utc)
# SPEC-0021 §4.1, rows 1–6, the owner's "yes" of 2026-12-22 → the saved sample
SIX = {
    "https://www.cnbc.com/id/10000664/device/rss/rss.html": "feed_cnbc_finance.xml",
    "https://www.cnbc.com/id/10001147/device/rss/rss.html": "feed_cnbc_business.xml",
    "https://www.semafor.com/rss.xml": "feed_semafor.xml",
    "https://privateequitywire.com/feed/": "feed_pewire.xml",
    "https://hedgeweek.com/feed/": "feed_hedgeweek.xml",
    "https://alternativecreditinvestor.com/feed/": "feed_altcredit.xml",
}


def _items(source_id: str) -> list[FeedItem]:
    publisher, list_ = INVESTING_FEEDS[source_id]
    return unique([it for f in list_ for it in parse_feed((FIX / SIX[f.url]).read_bytes(), publisher, f)])


def test_the_list_holds_the_six_accepted_feeds_and_no_other() -> None:
    urls = [f.url for _publisher, list_ in INVESTING_FEEDS.values() for f in list_]
    assert sorted(urls) == sorted(SIX)
    assert not any(word in url for url in urls for word in ("techcrunch", "crunchbase"))
    assert list(INVESTING_FEEDS) == ["cnbc", "semafor", "pewire", "hedgeweek", "altcredit"]
    # a left-out headline stays stored and is counted by the site, so the job drops none by its title (REQ-2105)
    assert not any(f.lifestyle or f.exclude for _publisher, list_ in INVESTING_FEEDS.values() for f in list_)


def test_only_these_feeds_ask_for_secure_links() -> None:
    assert all(f.https_only for _publisher, list_ in INVESTING_FEEDS.values() for f in list_)
    others = [*FEEDS.values(), *feeds.GEORGIA_FEEDS.values(), *feeds.AI_FEEDS.values()]
    assert not any(f.https_only for _publisher, list_ in others for f in list_)


def test_cnbc_two_feeds_one_outlet_one_item_per_link() -> None:
    items = _items("cnbc")
    assert [it.title for it in items] == [
        "Sample: Grocer Alpha agrees merger with rival Beta",  # offered by both feeds
        "Sample: Stocks slide as yields climb",
        "Sample: Lender Gamma & Sons opens a new desk",
        "Sample: Carmaker Delta plans a new factory",
        "Sample: Retailer Epsilon warns on quarterly profit",
    ]
    assert {it.publisher for it in items} == {"CNBC"}
    assert items[0].published_at == dt.datetime(2026, 12, 24, 16, 30, tzinfo=dt.timezone.utc)


def test_a_link_that_is_not_https_is_not_kept() -> None:
    assert b"http://www.cnbc.com/" in (FIX / "feed_cnbc_finance.xml").read_bytes()
    assert all(it.link.startswith("https://") for source_id in INVESTING_FEEDS for it in _items(source_id))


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
        else:
            assert "core.job_runs" in sql, sql
            self.runs.append((params[1], params[4], params[5], params[6]))
        return cur


def _run(monkeypatch: pytest.MonkeyPatch, db: _Db, down: str = "") -> dict[str, feeds.FeedRun]:
    def fetch_feed(client: httpx.Client, url: str) -> bytes:
        if url not in SIX or url == down:
            raise SourceError(f"{httpx.URL(url).host} answered HTTP 503")
        return (FIX / SIX[url]).read_bytes()

    def fetch_json(*a: object) -> object:
        raise SourceError("down")

    monkeypatch.setattr(feeds, "fetch_feed", fetch_feed)
    monkeypatch.setattr(feeds, "fetch_json", fetch_json)
    return {r.source_id: r for r in feeds.run_all(db, httpx.Client(), "", lambda: NOW)}  # type: ignore[arg-type]


def test_stored_as_news_of_region_investing_and_a_second_run_adds_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    db = _Db()
    first = _run(monkeypatch, db)
    counts = {"cnbc": 5, "semafor": 2, "pewire": 10, "hedgeweek": 10, "altcredit": 3}
    assert {i: (first[i].result, first[i].rows_added) for i in INVESTING_FEEDS} == {i: ("success", n) for i, n in counts.items()}
    assert {row[1:] for row in db.items.values()} == {("news", "investing")}
    assert {i: sum(row[0] == i for row in db.items.values()) for i in counts} == counts
    second = _run(monkeypatch, db)
    assert {i: (second[i].result, second[i].rows_added) for i in INVESTING_FEEDS} == {i: ("success", 0) for i in counts}


def test_they_are_stored_after_every_source_that_was_there_before(monkeypatch: pytest.MonkeyPatch) -> None:
    order = list(_run(monkeypatch, _Db()))
    assert order[-5:] == list(INVESTING_FEEDS)
    assert set(FEEDS) | {"worldbank", feeds.GOOGLE_NEWS_ID} <= set(order[:-5])


@pytest.mark.parametrize("down", sorted(SIX))
def test_one_failed_feed_stops_no_other(monkeypatch: pytest.MonkeyPatch, down: str) -> None:  # REQ-2108, AC-2110
    db = _Db()
    runs = _run(monkeypatch, db, down)
    mine = next(i for i, (_p, list_) in INVESTING_FEEDS.items() if down in [f.url for f in list_])
    assert runs[mine].result == "failed" and "HTTP 503" in (runs[mine].error or "")
    assert (mine, "failed", 0, runs[mine].error) in db.runs
    for other in set(INVESTING_FEEDS) - {mine}:
        assert runs[other].result == "success" and runs[other].rows_added > 0
    assert not any(row[0] == mine for row in db.items.values())
