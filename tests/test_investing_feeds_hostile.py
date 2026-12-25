"""PLAN-0009, review of 2026-12-25 — what a slow, huge, broken or hostile answer of a News → Investing outlet can do: that
outlet's run is recorded as failed (or the item is dropped), and nothing else changes. The Radar's rows come first. No
network: httpx answers from a stand-in transport, and the clock that ends a slow read is a stand-in too."""

from __future__ import annotations

import datetime as dt
import threading
import time
from collections.abc import Callable, Iterator

import httpx
import psycopg
import pytest

from ingest import feeds
from ingest.feeds import FEEDS, INVESTING_FEEDS, Feed, parse_feed, read_outlet
from ingest.job import SourceError
from tests.test_investing_feeds_parse import NOW, _Db

SEMAFOR = INVESTING_FEEDS["semafor"]


def _feed(*items: tuple[str, str], date: str = "Thu, 24 Dec 2026 10:00:00 GMT") -> bytes:
    body = "".join(f"<item><title>{title}</title><link>{link}</link><category>Business</category><pubDate>{date}</pubDate>"
                   "</item>" for title, link in items)
    return f"<rss version='2.0'><channel>{body}</channel></rss>".encode()


def _run(answers: dict[str, Callable[[], httpx.Response]], db: _Db) -> dict[str, feeds.FeedRun]:
    """A whole feeds run: `answers` by address; every other address gives one item on its own site."""
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url in answers:
            return answers[url]()
        return httpx.Response(200, content=_feed((f"Sample {url}", f"https://{request.url.host}/story/{abs(hash(url))}")))

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        return {r.source_id: r for r in feeds.run_all(db, client, "", lambda: NOW)}  # type: ignore[arg-type]


def _only_this_failed(runs: dict[str, feeds.FeedRun], db: _Db, source_id: str) -> str:
    assert (runs[source_id].result, runs[source_id].rows_added) == ("failed", 0)
    # the World Bank and Google News do not read the plain sample feed; every other source stored its item
    others = set(FEEDS) | set(feeds.GEORGIA_FEEDS) | set(feeds.AI_FEEDS) | set(INVESTING_FEEDS)
    stored = {row[0] for row in db.items.values()}
    assert set(FEEDS) - {source_id} <= stored
    assert {i for i in others if runs[i].result == "failed"} == {source_id}
    error = runs[source_id].error or ""
    assert (source_id, "failed", 0, error) in db.runs
    return error


# ── H1: one feed's error is that feed's failure ──────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("encoding", ["no-such-encoding", "shift_jis"])
@pytest.mark.parametrize("source_id", ["pewire", "fsb"])
def test_an_unknown_encoding_fails_its_own_feed_only(source_id: str, encoding: str) -> None:
    url = INVESTING_FEEDS["pewire"].url if source_id == "pewire" else FEEDS["fsb"][1][0].url
    db = _Db()
    body = f"<?xml version='1.0' encoding='{encoding}'?>".encode() + _feed(("A", "https://privateequitywire.com/a"))
    error = _only_this_failed(_run({url: lambda: httpx.Response(200, content=body)}, db), db, source_id)
    assert "UTF-8" in error if source_id == "pewire" else error.startswith("unreadable: ")


def test_a_date_beyond_the_calendar_drops_the_item_and_not_the_run() -> None:
    beyond = "Fri, 31 Dec 9999 23:59:59 -0500"
    db = _Db()
    good, bad = ("Fine", "https://hedgeweek.com/fine"), ("Bad", "https://hedgeweek.com/bad")
    body = _feed(good).replace(b"</channel></rss>", b"") + _feed(bad, date=beyond).split(b"<channel>")[1]
    runs = _run({INVESTING_FEEDS["hedgeweek"].url: lambda: httpx.Response(200, content=body)}, db)
    assert (runs["hedgeweek"].result, runs["hedgeweek"].rows_added) == ("success", 1)
    assert good[1] in db.items and bad[1] not in db.items
    # the same for a source from before: an item with no usable date is not kept
    assert [it.title for it in parse_feed(body, "FSB", Feed("News", "https://x.test"))] == ["Fine"]


def test_an_outlets_item_dated_ahead_is_refused_until_its_day() -> None:
    """Refused, not moved to today: it would stand first in the list for years, or carry a date its outlet never gave."""
    data = _feed(("Ahead", "https://www.semafor.com/a"), date="Fri, 01 Jan 2027 10:00:00 GMT")
    assert read_outlet(data, SEMAFOR, NOW) == ([], 1)
    assert [it.title for it in read_outlet(data, SEMAFOR, NOW + dt.timedelta(days=7))[0]] == ["Ahead"]


def test_a_dropped_item_takes_no_place_among_the_ten_newest() -> None:
    outlet = INVESTING_FEEDS["pewire"]
    ahead = _feed(*((f"Ahead {n}", f"https://privateequitywire.com/{n}") for n in range(10)), date="1 Feb 2027 10:00:00 GMT")
    data = ahead.replace(b"</channel></rss>", b"") + _feed(("Today", "https://privateequitywire.com/t")).split(b"<channel>")[1]
    assert [it.title for it in read_outlet(data, outlet, NOW)[0]] == ["Today"]


def test_a_database_error_is_named_as_before() -> None:
    def load() -> list[feeds.FeedItem]:
        raise psycopg.OperationalError("secret text of the database")

    with pytest.raises(psycopg.OperationalError):
        feeds._settle(load)()


# ── H2: a slow or a huge answer ──────────────────────────────────────────────────────────────────────────────────────
class _Body(httpx.SyncByteStream):
    def __init__(self, chunk: bytes, each: Callable[[], None]) -> None:
        self.chunk, self.each, self.sent = chunk, each, 0

    def __iter__(self) -> Iterator[bytes]:
        while True:  # it never ends by itself
            self.each()
            self.sent += 1
            assert self.sent < 1_000, "the read did not stop"
            yield self.chunk


def test_a_slow_drip_ends_at_the_deadline(monkeypatch: pytest.MonkeyPatch) -> None:
    clock = [0.0]
    monkeypatch.setattr(feeds, "_clock", lambda: clock[0])

    def ten_seconds() -> None:
        clock[0] += 10

    body, db = _Body(b" ", ten_seconds), _Db()
    error = _only_this_failed(_run({SEMAFOR.url: lambda: httpx.Response(200, stream=body)}, db), db, "semafor")
    assert error == "www.semafor.com gave no whole answer in 60 s"
    assert body.sent == 7


def test_an_oversized_answer_is_not_read_to_its_end() -> None:
    body, db = _Body(b" " * 1_000_000, lambda: None), _Db()
    error = _only_this_failed(_run({SEMAFOR.url: lambda: httpx.Response(200, stream=body)}, db), db, "semafor")
    assert error == "www.semafor.com: the answer is larger than 5000000 bytes"
    assert body.sent == 6


def test_an_answer_that_never_begins_does_not_hold_the_run(monkeypatch: pytest.MonkeyPatch) -> None:
    release = threading.Event()
    monkeypatch.setattr(feeds, "OUTLETS_WAIT", 0.3)
    seen: list[set[str]] = []

    def stuck() -> httpx.Response:
        seen.append({row[0] for row in db.items.values()})
        release.wait(30)
        return httpx.Response(200, content=b"")

    db = _Db()
    started = time.monotonic()
    try:
        runs = _run({SEMAFOR.url: stuck}, db)
    finally:
        release.set()
    assert time.monotonic() - started < 10
    assert "did not answer" in _only_this_failed(runs, db, "semafor")
    assert set(FEEDS) <= seen[0]  # the Radar was stored before this outlet was asked at all


def test_unclosed_cdata_is_refused_in_a_moment() -> None:
    """The repair of a bare "&" must not search the rest of the file once per opening."""
    data = b"<rss><channel>" + b"<![CDATA[" * 100_000
    started = time.monotonic()
    with pytest.raises(feeds.FeedParseError):
        parse_feed(data, "Sample", Feed("News", "https://x.test"))
    assert time.monotonic() - started < 5


# ── M1, L2, L3: only the outlet's own site ───────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("link", [
    "https://semafor.com.evil.example/a", "https://evilsemafor.com/a", "https://semafor.com@evil.example/a",
    "https://www.semafor.com:pw@evil.example/a", "https://evil.example/semafor.com", "https://evil.example?.semafor.com",
    "https://evil.example\\.semafor.com/a", "https://semafor.com\\@evil.example/a", "https://user@semafor.com/a",
    "http://www.semafor.com/a", "https://www.bis.org/press/p261224.htm", "https://semafor.com:8443/a", "https://[semafor.com/a",
])
def test_a_link_elsewhere_is_dropped_and_counted(link: str) -> None:
    data = _feed(("Elsewhere", link), ("Here", "https://WWW.Semafor.com/a"), ("Bare", "https://semafor.com/b"))
    items, dropped = read_outlet(data, SEMAFOR, NOW)
    assert ([it.title for it in items], dropped) == (["Here", "Bare"], 1)


def test_an_outlet_cannot_take_a_regulators_row() -> None:
    link = "https://www.bis.org/press/p261225.htm"
    db = _Db()
    runs = _run({SEMAFOR.url: lambda: httpx.Response(200, content=_feed(("Taken", link)))}, db)
    assert link not in db.items
    assert runs["semafor"].line() == "semafor: success, items added 0, dropped 1 (not on its own site, or dated ahead)"
    assert runs["pewire"].line() == "pewire: success, items added 1"


@pytest.mark.parametrize(("to", "ok"), [
    ("https://semafor.com/feed", True), ("/feed", True), ("https://evil.example/rss.xml", False),
    ("http://www.semafor.com/feed", False)])
def test_a_redirect_is_followed_on_the_outlets_own_site_only(to: str, ok: bool) -> None:
    asked: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        return httpx.Response(301, headers={"location": to}) if len(asked) == 1 else httpx.Response(200, content=b"<rss/>")

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        if ok:
            assert feeds.fetch_feed(client, SEMAFOR.url) == b"<rss/>"
        else:
            with pytest.raises(SourceError, match="redirects to another site"):
                feeds.fetch_feed(client, SEMAFOR.url)
    assert len(asked) == (2 if ok else 1)  # the other site was not asked


def test_a_redirect_loop_ends() -> None:
    with httpx.Client(transport=httpx.MockTransport(
            lambda request: httpx.Response(302, headers={"location": SEMAFOR.url}))) as client:
        with pytest.raises(SourceError, match="redirects"):
            feeds.fetch_feed(client, SEMAFOR.url)


ENTITY = '<!DOCTYPE rss [<!ENTITY a "x">]>'


@pytest.mark.parametrize("data", [
    ("<?xml version='1.0' encoding='utf-16'?>" + ENTITY + "<rss/>").encode("utf-16"),
    (ENTITY + "<rss/>").encode("utf-16-le"),
    b"<?xml version='1.0' encoding='cp037'?>" + (ENTITY + "<rss/>").encode("cp037"),
    b"\xfe\xff<rss/>", b"<rss>\x00</rss>",
])
def test_an_outlets_feed_that_is_not_plain_utf8_text_is_refused_unparsed(data: bytes, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(feeds.ET, "fromstring", lambda *a: pytest.fail("parsed"))
    with pytest.raises(feeds.FeedParseError, match="UTF-8"):
        read_outlet(data, SEMAFOR, NOW)


# ── H3: one link, two sources, two runs ──────────────────────────────────────────────────────────────────────────────
def test_the_source_that_stores_a_link_first_keeps_it() -> None:
    """What happens, not what is wanted: a link an outlet stored in the morning stays Investing's when Finnhub gives it
    in the evening, so Global, the AI tab, the Overview and the Digest never show it. This is why CNBC's own feeds, whose
    articles Finnhub carries, are not read. For the four that are, Finnhub would have to carry the outlet itself."""
    link, db = "https://www.semafor.com/a", _Db()
    _run({SEMAFOR.url: lambda: httpx.Response(200, content=_feed(("Morning", link)))}, db)
    assert db.items[link] == ("semafor", "news", "investing")
    evening = feeds.store(db, "finnhub", "news", lambda: [feeds.FeedItem("Evening", link, "Semafor", "top news", NOW)],  # type: ignore[arg-type]
                          lambda: NOW)
    assert (evening.result, evening.rows_added) == ("success", 0)
    assert db.items[link] == ("semafor", "news", "investing")
