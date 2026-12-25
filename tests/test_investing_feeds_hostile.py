"""PLAN-0009, review of 2026-12-25 — what a slow, huge, broken or hostile answer of a News → Investing outlet can do: that
outlet's run is recorded as failed (or the item is dropped), and nothing else changes. The Radar's rows come first. No
network: httpx answers from a stand-in transport, and the clock that ends a slow read is a stand-in too."""

from __future__ import annotations

import datetime as dt
import random
import re
import threading
import time
from collections.abc import Callable, Iterator
from decimal import Decimal

import httpx
import psycopg
import pytest

from ingest import __main__ as M
from ingest import feeds
from ingest.feeds import FEEDS, INVESTING_FEEDS, Feed, parse_feed, read_outlet
from ingest.fred import Observation, ParsedSeries
from ingest.job import SourceError
from tests.test_basis_backfill import Database, Result
from tests.test_investing_feeds_parse import NOW, _Db

SEMAFOR = INVESTING_FEEDS["semafor"]


class _Once(httpx.SyncByteStream):
    def __init__(self, data: bytes) -> None:
        self.data = data

    def __iter__(self) -> Iterator[bytes]:
        yield self.data


def _ok(data: bytes) -> httpx.Response:
    """An answer whose body arrives as on a network (`content=` would count as read already)."""
    return httpx.Response(200, stream=_Once(data))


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
        return _ok(_feed((f"Sample {url}", f"https://{request.url.host}/story/{abs(hash(url))}")))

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
    error = _only_this_failed(_run({url: lambda: _ok(body)}, db), db, source_id)
    assert "UTF-8" in error if source_id == "pewire" else error.startswith("unexpected ")


def test_a_date_beyond_the_calendar_drops_the_item_and_not_the_run() -> None:
    beyond = "Fri, 31 Dec 9999 23:59:59 -0500"
    db = _Db()
    good, bad = ("Fine", "https://hedgeweek.com/fine"), ("Bad", "https://hedgeweek.com/bad")
    body = _feed(good).replace(b"</channel></rss>", b"") + _feed(bad, date=beyond).split(b"<channel>")[1]
    runs = _run({INVESTING_FEEDS["hedgeweek"].url: lambda: _ok(body)}, db)
    assert (runs["hedgeweek"].result, runs["hedgeweek"].rows_added) == ("success", 1)
    assert good[1] in db.items and bad[1] not in db.items
    # the same for a source from before: an item with no usable date is not kept
    assert [it.title for it in parse_feed(body, "FSB", Feed("News", "https://x.test"))] == ["Fine"]


def test_an_outlets_item_dated_ahead_is_refused_until_its_day() -> None:
    """Refused, not moved to today: it would stand first in the list for years, or carry a date its outlet never gave."""
    data = _feed(("Ahead", "https://www.semafor.com/a"), date="Fri, 01 Jan 2027 10:00:00 GMT")
    assert read_outlet(data, SEMAFOR, NOW) == ([], 1)
    assert [it.title for it in read_outlet(data, SEMAFOR, NOW + dt.timedelta(days=7))[0]] == ["Ahead"]


def test_an_absurd_time_zone_drops_the_item_and_not_the_source() -> None:
    body = _feed(("Fine", "https://x.test/1")).replace(b"</channel></rss>", b"") + _feed(
        ("Bad", "https://x.test/2"), date="Fri, 25 Dec 2026 10:00:00 +99999999999999999").split(b"<channel>")[1]
    assert [it.title for it in parse_feed(body, "FSB", Feed("News", "https://x.test"))] == ["Fine"]


def test_a_dropped_item_takes_no_place_among_the_ten_newest() -> None:
    outlet = INVESTING_FEEDS["pewire"]
    ahead = _feed(*((f"Ahead {n}", f"https://privateequitywire.com/{n}") for n in range(10)), date="1 Feb 2027 10:00:00 GMT")
    data = ahead.replace(b"</channel></rss>", b"") + _feed(("Today", "https://privateequitywire.com/t")).split(b"<channel>")[1]
    assert [it.title for it in read_outlet(data, outlet, NOW)[0]] == ["Today"]


# ── an unexpected error: an older source's ends the job red, after everything is stored and printed; an outlet's does not ──
def _job(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], broken: str, db: _Db) -> tuple[int, list[str]]:
    """`python -m ingest --feeds-only` with a fault in our own reading of one address."""
    def fetch_feed(client: httpx.Client, url: str) -> bytes:
        return _feed((f"Sample {url}", f"https://{httpx.URL(url).host}/a/{abs(hash(url))}"))

    parse = feeds.parse_feed

    def parse_feed_(data: bytes, publisher: str, feed: Feed) -> list[feeds.FeedItem]:
        if feed.url == broken:
            raise TypeError("text that stays out of the public log")
        return parse(data, publisher, feed)

    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.delenv("FINNHUB_API_KEY", raising=False)
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: db)
    monkeypatch.setattr(M, "print_dispatches", lambda conn: None)
    monkeypatch.setattr(feeds, "fetch_feed", fetch_feed)
    monkeypatch.setattr(feeds, "fetch_json", lambda *a: {"documents": {"1": {
        "title": "A statement", "url": "https://www.worldbank.org/a", "lnchdt": "2026-12-24T00:00:00Z", "displayconttype": "Statement"}}})
    monkeypatch.setattr(feeds, "parse_google_news", lambda data: feeds.GoogleNewsAnswer([], 0, 0, 0, 0))
    monkeypatch.setattr(feeds, "parse_feed", parse_feed_)
    code = M.main(["--feeds-only"])
    return code, capsys.readouterr().out.splitlines()


@pytest.mark.parametrize(("source_id", "code"), [("fsb", 1), ("ocmedia", 1), ("semafor", 0)])
def test_a_fault_of_our_own_code(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], source_id: str, code: int) -> None:
    outlet = INVESTING_FEEDS.get(source_id)
    url = outlet.url if outlet else {**FEEDS, **feeds.GEORGIA_FEEDS}[source_id][1][0].url
    db = _Db()
    got, log = _job(monkeypatch, capsys, url, db)
    assert got == code
    every = [*FEEDS, *feeds.GEORGIA_FEEDS, *feeds.AI_FEEDS, "worldbank", feeds.GOOGLE_NEWS_ID, *INVESTING_FEEDS,
             *feeds.COUNTRY_FEEDS, *feeds.AI_OUTLETS]
    assert [r[0] for r in db.runs] == every  # each source has its record …
    assert [line.split(":")[0] for line in log if ", items added " in line] == every  # … and its line
    assert {r[0] for r in db.runs if r[1] == "failed"} == {source_id}
    assert set(FEEDS) - {source_id} <= {row[0] for row in db.items.values()}
    note = next(line for line in log if line.startswith(f"{source_id} note: "))
    assert re.fullmatch(rf"{source_id} note: unexpected TypeError at ingest/feeds\.py:\d+", note)
    assert "stays out" not in "".join(log)
    assert any("JOB FAILURE" in line and source_id in line for line in log) == bool(code)


class _OneSeries(Database):
    def __init__(self) -> None:
        super().__init__([], set())

    def execute(self, sql: str, params: tuple = ()) -> Result:
        if "s.owner_only," in sql:
            return Result([("DGS10", "fred", False, None)])
        if "select source_id, frequency from core.series" in sql:
            return Result([("fred", "Daily")])
        return super().execute(sql, params)


@pytest.mark.parametrize(("fault", "code"), [(True, 1), (False, 0)])
def test_the_daily_job_too_goes_on_and_ends_red(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str],
                                                fault: bool, code: int) -> None:
    def fred(client: object, key: str, series_id: str) -> object:
        day = dt.datetime.now(dt.timezone.utc).date() - dt.timedelta(days=1)
        return lambda start, end: ParsedSeries((Observation(day, Decimal("4.1")),), ())

    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.setenv("FRED_API_KEY", "stand-in")
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: _OneSeries())
    monkeypatch.setattr(M.httpx, "Client", lambda *a, _real=httpx.Client, **k: _real(
        transport=httpx.MockTransport(lambda request: httpx.Response(500))))
    monkeypatch.setattr(M, "fred_fetch", fred)
    monkeypatch.setattr(M.prices, "fill_profiles", lambda *a, **k: (0, 0))
    monkeypatch.setattr(M.cot, "run", lambda *a, **k: ("success", 0, None))
    monkeypatch.setattr(feeds, "run_all", lambda *a: [feeds.FeedRun("fsb", "failed", 0, "a note", fault=fault),
                                                      feeds.FeedRun("bis", "success", 2, None)])
    assert M.main([]) == code
    out = capsys.readouterr().out
    assert "bis: success, items added 2" in out and "cftc: success" in out
    assert ("JOB FAILURE: an unexpected error in fsb" in out) == fault


def test_a_fault_while_storing_an_older_source_is_caught_and_red() -> None:
    """Half an emoji in a headline: psycopg cannot write it, and says so with an error that is not its own."""
    class Strict(_Db):
        def execute(self, sql: str, params: tuple):  # type: ignore[no-untyped-def]
            if sql == feeds.SQL_INSERT:
                "".join(params[6]).encode()
            return super().execute(sql, params)

    item = feeds.FeedItem("Broken \ud83d", "https://x.test/1", "Sample", "News", NOW)
    run = feeds.store(Strict(), "finnhub", "news", lambda: [item], lambda: NOW)  # type: ignore[arg-type]
    assert (run.result, run.fault) == ("failed", True)
    assert (run.error or "").startswith("unexpected UnicodeEncodeError at ")
    outlet = feeds.store(Strict(), "semafor", "news", lambda: [item], lambda: NOW, "investing")  # type: ignore[arg-type]
    assert (outlet.result, outlet.fault) == ("failed", False)


def test_a_database_error_and_a_failed_fetch_are_no_fault() -> None:
    for error in (psycopg.OperationalError("secret text of the database"), SourceError("fsb.org answered HTTP 503")):
        def load(error: Exception = error) -> list[feeds.FeedItem]:
            raise error

        run = feeds.store(_Db(), "fsb", "radar", feeds._settle(load), lambda: NOW)  # type: ignore[arg-type]
        assert (run.result, run.fault) == ("failed", False)
        assert "secret" not in (run.error or "")


class _Dying(_Db):
    """The database goes away when the last source from before Investing's is stored."""
    dead = False

    def execute(self, sql: str, params: tuple):  # type: ignore[no-untyped-def]
        if self.dead:
            raise psycopg.OperationalError("the connection is lost")
        answer = super().execute(sql, params)
        if "core.job_runs" in sql and params[1] == feeds.GOOGLE_NEWS_ID:
            self.dead = True
        return answer


def test_a_database_lost_after_the_radar_keeps_the_radars_lines(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    db = _Dying()
    code, log = _job(monkeypatch, capsys, "", db)
    assert db.dead and code == 0
    assert set(FEEDS) <= {r[0] for r in db.runs} and not set(INVESTING_FEEDS) & {r[0] for r in db.runs}
    for source_id in FEEDS:
        assert any(line.startswith(f"{source_id}: success, items added ") for line in log), source_id
    for source_id in INVESTING_FEEDS:
        assert f"{source_id}: failed, items added 0" in log
        assert f"{source_id} note: database error: OperationalError; this run is not recorded" in log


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


def test_a_packed_answer_is_not_unpacked() -> None:
    asked: list[str] = []
    body = _Body(b"\x1f\x8b" * 10, lambda: None)

    def handler(request: httpx.Request) -> httpx.Response:
        asked.append(request.headers["accept-encoding"])
        return httpx.Response(200, headers={"content-encoding": "gzip, gzip"}, stream=body)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(SourceError, match="packed"):
            feeds.fetch_feed(client, SEMAFOR.url)
    assert asked == ["identity"] and body.sent == 0


def test_the_size_is_counted_on_the_bytes_as_sent(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(httpx.Response, "iter_bytes", lambda *a, **k: pytest.fail("the unpacking reader was used"))
    with httpx.Client(transport=httpx.MockTransport(
            lambda request: httpx.Response(200, headers={"content-encoding": "identity"}, stream=_Once(b"<rss/>")))) as client:
        assert feeds.fetch_feed(client, SEMAFOR.url) == b"<rss/>"


def test_an_answer_that_never_begins_does_not_hold_the_run(monkeypatch: pytest.MonkeyPatch) -> None:
    release = threading.Event()
    monkeypatch.setattr(feeds, "OUTLETS_WAIT", 0.3)
    seen: list[set[str]] = []

    def stuck() -> httpx.Response:
        seen.append({row[0] for row in db.items.values()})
        release.wait(30)
        return _ok(b"")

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


def test_the_ampersand_repair_is_the_same_as_before_the_review() -> None:
    """The text of a feed is repaired exactly as one pattern over the whole file did it (D-108), a lone CDATA opening
    inside a comment included; only the time it takes on a file of openings is new."""
    lone = b"<rss><!-- <![CDATA[ --><channel><title>R&D</title></channel></rss>"
    assert feeds._repair_ampersands(lone) == lone.replace(b"&", b"&amp;")
    before = re.compile(rb"<!\[CDATA\[.*?\]\]>|&(?![A-Za-z_][A-Za-z0-9._-]*;|#[0-9]+;|#x[0-9A-Fa-f]+;)", re.DOTALL)
    pick = random.Random(20261225)
    parts = [b"<![CDATA[", b"]]>", b"]]", b">", b"&", b"&amp;", b"&#38;", b"&#x26;", b"a", b";", b"<!--", b"-->", b"\n"]
    for _ in range(20_000):
        data = b"".join(pick.choices(parts, k=pick.randint(0, 12)))
        assert feeds._repair_ampersands(data) == before.sub(lambda m: b"&amp;" if m.group() == b"&" else m.group(), data), data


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
    runs = _run({SEMAFOR.url: lambda: _ok(_feed(("Taken", link)))}, db)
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
        return httpx.Response(301, headers={"location": to}) if len(asked) == 1 else _ok(b"<rss/>")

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
    _run({SEMAFOR.url: lambda: _ok(_feed(("Morning", link)))}, db)
    assert db.items[link] == ("semafor", "news", "investing")
    evening = feeds.store(db, "finnhub", "news", lambda: [feeds.FeedItem("Evening", link, "Semafor", "top news", NOW)],  # type: ignore[arg-type]
                          lambda: NOW)
    assert (evening.result, evening.rows_added) == ("success", 0)
    assert db.items[link] == ("semafor", "news", "investing")
