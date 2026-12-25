"""SPEC-0018 REQ-1808, REQ-1809; AC-1810 (stored columns) — PLAN-0013 T4: the feeds run reads the eleven country outlets
after every other source, stores what names one of the five countries, and nothing one of them does can end the run or
cost another source a row. No network: httpx answers from a stand-in. Every title is invented; the shapes of the feeds
are those seen on 2026-12-25 (docs/domain/economy-central-asia-caucasus-sources.md §6)."""

from __future__ import annotations

import datetime as dt
import threading
import time
from collections.abc import Callable

import httpx
import psycopg
import pytest

from ingest import __main__ as M
from ingest import feeds
from ingest.feeds import COUNTRY_FEEDS, Feed, _parse_date, parse_feed
from tests.test_investing_feeds_hostile import _feed, _ok
from tests.test_investing_feeds_parse import NOW, _Cursor, _Db

IDS = ["eurasianet", "rferl", "astanatimes", "kursiv", "cbunews", "azatutyun", "newsam", "apaaz", "bne", "timesca", "kg24"]
OLDER = [*feeds.FEEDS, *feeds.GEORGIA_FEEDS, *feeds.AI_FEEDS, "worldbank", feeds.GOOGLE_NEWS_ID, *feeds.INVESTING_FEEDS]
TITLE = "Invented: Kazakhstan's central bank holds its base rate"
COLUMNS = ("link", "title", "publisher", "category", "published_at", "countries", "topic_pass")


class Db(_Db):
    """The older sources' stand-in, plus the country statement's rows as dicts."""

    def __init__(self, unknown_source: str = "", no_records: bool = False) -> None:
        super().__init__()
        self.country: dict[str, dict] = {}
        self.unknown_source, self.no_records = unknown_source, no_records

    def execute(self, sql: str, params: tuple) -> _Cursor:
        if sql == feeds.SQL_INSERT_COUNTRY:
            source_id, _as_of, _run, *columns = params
            fresh = 0
            for row in zip(*columns, strict=True):
                if row[0] not in self.items and row[0] not in self.country:
                    fresh += 1
                    self.country[row[0]] = {"source_id": source_id, **dict(zip(COLUMNS, row, strict=True))}
            cur = _Cursor()
            cur.rowcount = fresh
            return cur
        if "core.job_runs" in sql and params[1] in COUNTRY_FEEDS and (self.no_records or params[1] == self.unknown_source):
            raise psycopg.errors.ForeignKeyViolation("text of the database with a title in it")
        return super().execute(sql, params)


def _url(source_id: str, n: int = 0) -> str:
    return COUNTRY_FEEDS[source_id][n].url


def _site(source_id: str) -> str:
    return f"https://{COUNTRY_FEEDS[source_id][0].site}"


def _run(db: _Db, answers: dict[str, Callable[[], httpx.Response]] | None = None) -> list[feeds.FeedRun]:
    """A whole feeds run; an address not in `answers` gives one item, about Kazakhstan's base rate, on its own site."""
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if answers and url in answers:
            return answers[url]()
        return _ok(_feed((TITLE, f"https://{request.url.host}/a{request.url.path}")))

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        return feeds.run_all(db, client, "", lambda: NOW)  # type: ignore[arg-type]


def _by_id(runs: list[feeds.FeedRun]) -> dict[str, feeds.FeedRun]:
    return {r.source_id: r for r in runs}


# ── what is read ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_registry_is_the_specs_list() -> None:
    assert {i: [o.url for o in outlets] for i, outlets in COUNTRY_FEEDS.items()} == {
        "eurasianet": ["https://eurasianet.org/rss"],
        "rferl": ["https://www.rferl.org/api/"],
        "astanatimes": ["https://astanatimes.com/feed/"],
        "kursiv": ["https://kz.kursiv.media/en/feed/"],
        "cbunews": ["https://cbu.uz/en/press_center/releases/rss/", "https://cbu.uz/en/press_center/news/rss/"],
        "azatutyun": ["https://www.azatutyun.am/api/"],
        "newsam": ["https://news.am/eng/rss/"],
        "apaaz": ["https://en.apa.az/rss"],
        "bne": ["https://www.intellinews.com/feed"],
        "timesca": ["https://timesca.com/feed/"],
        "kg24": ["https://24.kg/english/rss/"],
    }
    for outlets in COUNTRY_FEEDS.values():
        for outlet in outlets:
            assert feeds._on_site(outlet.url, outlet.site), outlet.url
    everything = {f.url for registry in (feeds.FEEDS, feeds.GEORGIA_FEEDS, feeds.AI_FEEDS) for _p, fs in registry.values() for f in fs}
    left_out = ("trend.az", "azernews", "kun.uz", "daryo", "akipress", "armenpress")
    assert not any(name in url for name in left_out for url in everything | {o.url for os in COUNTRY_FEEDS.values() for o in os})


def test_they_are_stored_after_every_older_source() -> None:
    runs = _run(Db())
    assert [r.source_id for r in runs] == [*OLDER, *IDS]


# ── what is stored ───────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_columns_of_a_stored_item() -> None:
    db = Db()
    runs = _by_id(_run(db))
    assert {i: (runs[i].result, runs[i].rows_added) for i in IDS if i != "cbunews"} == {i: ("success", 1) for i in IDS if i != "cbunews"}
    assert runs["cbunews"].rows_added == 2  # its two feeds, one item each
    row = next(r for r in db.country.values() if r["source_id"] == "eurasianet")
    assert row == {"source_id": "eurasianet", "link": "https://eurasianet.org/a/rss", "title": TITLE, "publisher": "Eurasianet",
                   "category": "News", "published_at": dt.datetime(2026, 12, 24, 10, tzinfo=dt.timezone.utc),
                   "countries": "kz", "topic_pass": True}
    assert not any(link in db.items for link in db.country)  # none went through the older statement


def test_the_statement_writes_news_of_region_em_and_no_summary() -> None:
    sql = feeds.SQL_INSERT_COUNTRY
    assert "'news', 'em'" in sql and sql.endswith("on conflict (link) do nothing")
    named = sql.split("(")[1].split(")")[0].split(", ")
    assert named == ["link", "source_id", "kind", "region", "title", "publisher", "category", "published_at", "as_of",
                     "run_id", "countries", "topic_pass"]


def test_only_items_naming_one_of_the_five_countries_are_stored() -> None:
    db, site = Db(), _site("newsam")
    body = _feed(("Invented: Paris market opens", f"{site}/1"), ("Invented: Baku and Yerevan talk", f"{site}/2"),
                 ("Invented: Armenia's inflation slows", f"{site}/3"))
    run = _by_id(_run(db, {_url("newsam"): lambda: _ok(body)}))["newsam"]
    assert (run.result, run.rows_added) == ("success", 2)
    mine = {r["link"][-1]: (r["countries"], r["topic_pass"]) for r in db.country.values() if r["source_id"] == "newsam"}
    assert mine == {"2": ("am,az", False), "3": ("am", True)}


def test_a_feed_with_nothing_about_the_five_is_a_success_with_no_row() -> None:
    db = Db()
    body = _feed(("Invented: Paris market opens", f"{_site('bne')}/1"))
    assert _by_id(_run(db, {_url("bne"): lambda: _ok(body)}))["bne"].line() == "bne: success, items added 0"


def test_the_central_banks_own_items_belong_to_uzbekistan() -> None:
    db = Db()
    _run(db, {_url("cbunews", n): lambda n=n: _ok(_feed((f"Invented: notice {n}", f"https://cbu.uz/en/{n}"))) for n in (0, 1)})
    assert {(r["link"], r["publisher"], r["countries"], r["topic_pass"]) for r in db.country.values() if r["source_id"] == "cbunews"} == {
        (f"https://cbu.uz/en/{n}", "Central Bank of Uzbekistan", "uz", True) for n in (0, 1)}


def test_a_second_run_stores_nothing_new() -> None:
    db = Db()
    _run(db)
    count = len(db.country)
    assert {r.rows_added for r in _run(db) if r.source_id in IDS} == {0} and len(db.country) == count


def test_a_link_elsewhere_never_takes_another_sources_row() -> None:
    link, db = "https://www.bis.org/press/p261225.htm", Db()
    run = _by_id(_run(db, {_url("timesca"): lambda: _ok(_feed((TITLE, link)))}))["timesca"]
    assert link not in db.country
    assert run.line() == "timesca: success, items added 0, dropped 1 (not on its own site, or dated ahead)"


# ── the shapes seen on 2026-12-25 ────────────────────────────────────────────────────────────────────────────────────
def test_eurasianets_short_date_is_read_for_the_country_feeds_only() -> None:
    db, body = Db(), _feed((TITLE, "https://eurasianet.org/x"), date="Dec 21, 2026")
    fsb = feeds.FEEDS["fsb"][1][0].url
    runs = _by_id(_run(db, {_url("eurasianet"): lambda: _ok(body), fsb: lambda: _ok(body)}))
    assert db.country["https://eurasianet.org/x"]["published_at"] == dt.datetime(2026, 12, 21, tzinfo=dt.timezone.utc)
    # the shared reader still refuses the form: a Radar feed written so has no readable item, as before
    assert _parse_date("Dec 21, 2026") is None
    assert (runs["fsb"].result, runs["fsb"].error) == ("failed", "FSB: the feed has no item with a title, a link and a date")


@pytest.mark.parametrize("prefix", ["", "r:"])
def test_the_uzbek_banks_namespace_is_taken_off_for_the_country_feeds_only(prefix: str) -> None:
    space = "http://backend.userland.com/rss2"
    declared = f"xmlns:{prefix[:-1]}='{space}'" if prefix else f"xmlns='{space}'"
    body = (f"<?xml version='1.0' encoding='UTF-8'?><{prefix}rss version='2.0' {declared} xmlns:yandex='http://news.yandex.ru'>"
            f"<{prefix}channel><{prefix}title>Invented bank</{prefix}title><{prefix}item><{prefix}title>Invented: a notice</{prefix}title>"
            f"<{prefix}link>https://cbu.uz/en/9</{prefix}link><{prefix}description>Invented summary</{prefix}description>"
            f"<yandex:full-text>Invented text</yandex:full-text><{prefix}pubDate>Fri, 25 Dec 2026 10:00:00 +0500</{prefix}pubDate>"
            f"</{prefix}item></{prefix}channel></{prefix}rss>").encode()
    db = Db()
    run = _by_id(_run(db, {_url("cbunews"): lambda: _ok(body)}))["cbunews"]
    assert run.result == "success", run.error
    row = db.country["https://cbu.uz/en/9"]
    assert row["title"] == "Invented: a notice" and "summary" not in str(row) and "text" not in str(row)
    with pytest.raises(feeds.FeedParseError, match="not an RSS or Atom feed"):
        parse_feed(body, "FSB", Feed("News", "https://x.test"))


def test_an_atom_feed_is_read() -> None:
    body = (f"<feed xmlns='http://www.w3.org/2005/Atom'><entry><title>{TITLE}</title><link rel='alternate' href='https://www.intellinews.com/x'/>"
            "<published>2026-12-25T05:00:00Z</published><summary>Invented summary</summary></entry></feed>").encode()
    db = Db()
    assert _by_id(_run(db, {_url("bne"): lambda: _ok(body)}))["bne"].rows_added == 1
    assert "https://www.intellinews.com/x" in db.country


@pytest.mark.parametrize("body", [
    "<?xml version='1.0' encoding='utf-16'?><rss/>".encode("utf-16"),
    b"<!DOCTYPE rss [<!ENTITY a 'x'>]><rss/>", b"<html>not a feed</html>", b"",
])
def test_a_document_that_is_no_plain_feed_is_a_note(body: bytes) -> None:
    db = Db()
    runs = _by_id(_run(db, {_url("kursiv"): lambda: _ok(body)}))
    assert (runs["kursiv"].result, runs["kursiv"].fault) == ("failed", False)
    assert {i for i in IDS if runs[i].result == "failed"} == {"kursiv"}


# ── nothing a country feed does ends the run ─────────────────────────────────────────────────────────────────────────
def _log(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], db: _Db,
         answers: dict[str, Callable[[], httpx.Response]] | None = None) -> list[str]:
    """`python -m ingest --feeds-only` on these answers: it ends 0, and this is what it printed."""
    runs = _run(db, answers)
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: db)
    monkeypatch.setattr(M, "print_dispatches", lambda conn: None)
    monkeypatch.setattr(feeds, "run_all", lambda *a: runs)
    assert M.main(["--feeds-only"]) == 0
    out = capsys.readouterr()
    assert "Invented" not in out.out + out.err and "title in it" not in out.out + out.err  # no title, no database text
    assert "JOB FAILURE" not in out.out
    return out.out.splitlines()


def _older_are_stored(db: _Db) -> None:
    keeps_georgia_only = {"ocmedia", "jamnews"}  # the plain sample item carries no "Georgia" tag
    older = {*feeds.FEEDS, *feeds.GEORGIA_FEEDS, *feeds.AI_FEEDS, *feeds.INVESTING_FEEDS} - keeps_georgia_only
    assert older <= {row[0] for row in db.items.values()}
    assert [r[0] for r in db.runs][: len(OLDER)] == OLDER


def test_a_dead_feed_is_a_note(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    db = Db()
    log = _log(monkeypatch, capsys, db, {_url("rferl"): lambda: httpx.Response(503)})
    assert "rferl: failed, items added 0" in log and "rferl note: www.rferl.org answered HTTP 503" in log
    assert ("rferl", "failed", 0, "www.rferl.org answered HTTP 503") in db.runs
    assert "kg24: success, items added 1" in log
    _older_are_stored(db)


def test_an_unexpected_error_is_a_note_with_its_type_and_no_fault(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    def classify(title: str, source_id: str) -> tuple[tuple[str, ...], bool]:
        if source_id == "apaaz":
            raise RuntimeError(f"cannot read {title}")
        return ("kz",), True

    monkeypatch.setattr(feeds.country_news, "classify", classify)
    db = Db()
    log = _log(monkeypatch, capsys, db)
    note = next(line for line in log if line.startswith("apaaz note: "))
    assert note.startswith("apaaz note: unexpected RuntimeError at ingest/feeds.py:")
    assert "timesca: success, items added 1" in log
    _older_are_stored(db)


def test_a_missing_source_row_is_a_note(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    """The migration is not on the live database yet: the run record itself is refused."""
    db = Db(unknown_source="kursiv")
    log = _log(monkeypatch, capsys, db)
    assert "kursiv: failed, items added 0" in log
    assert "kursiv note: database error: ForeignKeyViolation; this run is not recorded" in log
    assert "kg24: success, items added 1" in log
    _older_are_stored(db)


def test_no_run_record_at_all_is_eleven_notes(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    db = Db(no_records=True)
    log = _log(monkeypatch, capsys, db)
    assert [line.split(":")[0] for line in log if line.endswith(": failed, items added 0") and line.split(":")[0] in IDS] == IDS
    _older_are_stored(db)


def test_an_error_that_is_not_the_databases_while_recording_is_a_note() -> None:
    class Broken(Db):
        def execute(self, sql: str, params: tuple) -> _Cursor:
            if "core.job_runs" in sql and params[1] in COUNTRY_FEEDS:
                raise ValueError("text")
            return super().execute(sql, params)

    db = Broken()
    runs = _by_id(_run(db))
    assert {runs[i].result for i in IDS} == {"failed"} and not any(runs[i].fault for i in IDS)
    assert "ValueError" in (runs["bne"].error or "") and "not recorded" in (runs["bne"].error or "")
    _older_are_stored(db)


def test_an_answer_that_never_begins_does_not_hold_the_run(monkeypatch: pytest.MonkeyPatch) -> None:
    release = threading.Event()
    monkeypatch.setattr(feeds, "OUTLETS_WAIT", 0.5)

    def stuck() -> httpx.Response:
        release.wait(30)
        return _ok(b"")

    db, started = Db(), time.monotonic()
    try:
        runs = _by_id(_run(db, {_url("azatutyun"): stuck}))
    finally:
        release.set()
    assert time.monotonic() - started < 15
    assert (runs["azatutyun"].result, "did not answer" in (runs["azatutyun"].error or "")) == ("failed", True)
    _older_are_stored(db)


def test_a_redirect_to_another_site_is_not_followed() -> None:
    db = Db()
    run = _by_id(_run(db, {_url("kg24"): lambda: httpx.Response(302, headers={"location": "https://evil.example/rss"})}))["kg24"]
    assert (run.result, run.error) == ("failed", "24.kg redirects to another site; not followed")
