"""PLAN-0009 T5 (owner's rule for the newsletter's freeze): News → Investing's feeds change nothing for the sources the
job read before them. `python -m ingest --feeds-only` is run whole on saved answers with a stand-in database, and what
it stores (every column of every row, in order) and what it prints, source by source, is compared with a record made
by the code as it was before Investing's feeds (tests/fixtures/investing/feeds_run_before.json, 2026-12-25, commit
647703d). The Radar and the Regulatory Newsletter read these rows, and the feeds run's log lines are how a live run is
checked. A change that is meant to alter an existing source's rows makes this record again, in its own commit."""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import zlib
from pathlib import Path

import httpx
import pytest

from ingest import __main__ as M
from ingest import feeds
from ingest.job import SourceError

FIX = Path(__file__).parent / "fixtures"
BEFORE = FIX / "investing" / "feeds_run_before.json"
SAVED_ON = dt.datetime(2026, 12, 12, 12, tzinfo=dt.timezone.utc)
INVESTING = ("cnbc", "semafor", "pewire", "hedgeweek", "altcredit")
# PLAN-0013's country news feeds, later than both records: in neither part
COUNTRY = ("eurasianet", "rferl", "astanatimes", "kursiv", "cbunews", "azatutyun", "newsam", "apaaz", "bne", "timesca", "kg24")
AI_COMPANIES = ("googleai", "mistral", "nvidia")  # PLAN-0011 T1's, later than both records too

# a feed's address → its saved answer; any other address answers with a small made-up feed of its own
SAVED = {
    "https://www.srb.europa.eu/en/rss": "radar/feed_srb.xml",
    "https://public.govdelivery.com/topics/USFDIC_26/feed.rss": "radar/feed_fdic_press.xml",
    "https://feeds.feedburner.com/adb_news": "radar/feed_adb.xml",
    "https://www.eib.org/en/press/all/index.rss": "radar/feed_eib_press.xml",
    "https://www.aiib.org/en/rss/aiib-news-rss.xml": "radar/feed_aiib.xml",
    "https://www.finma.ch/en/rss/news/": "radar/feed_finma.xml",
    "https://www.esrb.europa.eu/rss/press.xml": "radar/feed_esrb_press.xml",
    "https://www.esrb.europa.eu/rss/pub.rss": "radar/feed_esrb_pub.xml",
    "https://www.esrb.europa.eu/rss/esrb_policy.rss": "radar/feed_esrb_policy.xml",
    "https://www.ecb.europa.eu/rss/pub.html": "radar/feed_ecb_pub.xml",
    "https://openai.com/news/rss.xml": "ai/feed_openai.xml",
    "https://deepmind.google/blog/rss.xml": "ai/feed_deepmind.xml",
    "https://www.technologyreview.com/topic/artificial-intelligence/feed": "ai/feed_mittr.xml",
    "https://arstechnica.com/ai/feed/": "ai/feed_arstechnica.xml",
    "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml": "ai/feed_theverge.xml",
    "https://oc-media.org/feed/": "georgia/feed_ocmedia.xml",
    "https://jam-news.net/feed/": "georgia/feed_jamnews.xml",
    "https://netgazeti.ge/feed/": "georgia/feed_netgazeti.xml",
    "https://forbes.ge/feed/": "georgia/feed_forbesge.xml",
    feeds.GOOGLE_NEWS_GEORGIA_URL: "georgia/google_news_georgia.xml",
}
DOWN = "https://www.bankofengland.co.uk/rss/news"  # one source fails, so its note is in the record too
FINNHUB = [
    {"category": "top news", "datetime": 1795941000 + i, "source": "Sample Wire", "headline": title, "image": image,
     "url": f"https://finnhub.test/{i}"}
    for i, (title, image) in enumerate([
        ("Stocks edge higher before the jobs report", "https://img.test/1.jpg"), ("Alpha agrees merger with Beta", ""),
        ("Millionaires share their morning routine", ""), ("Fed holds interest rates steady", "http://img.test/2.jpg")])
]


def _made_up(url: str) -> bytes:
    n = zlib.crc32(url.encode())
    items = "".join(
        f"<item><title>Sample {n} {i}</title><link>http{'s' if i else ''}://feed.test/{n}/{i}</link>"
        f"<category>Business</category><pubDate>Tue, {8 + i:02d} Dec 2026 10:00:00 GMT</pubDate></item>" for i in range(4))
    return f"<rss version='2.0'><channel>{items}</channel></rss>".encode()


class _Answer:
    def __init__(self, rows: list[tuple] | None = None, rowcount: int = 0) -> None:
        self.rows, self.rowcount = rows or [], rowcount

    def fetchall(self) -> list[tuple]:
        return self.rows


class _Db:
    """markets.feed_items with its one row per link, and core.job_runs, in memory."""

    def __init__(self) -> None:
        self.items: dict[str, list] = {}
        self.runs: list[list] = []

    def __enter__(self) -> "_Db":
        return self

    def __exit__(self, *a: object) -> None:
        return None

    def transaction(self) -> "_Db":
        return self

    def execute(self, sql: str, params: tuple = ()) -> _Answer:
        if sql == feeds.SQL_INSERT:
            source_id, kind, region, _as_of, _run, *columns = params
            added = 0
            for link, *rest in zip(*columns, strict=True):
                if link not in self.items:
                    self.items[link] = [source_id, kind, region, link, *map(str, rest)]
                    added += 1
            return _Answer(rowcount=added)
        if sql == feeds.SQL_STORED_GEORGIA_TITLES:
            return _Answer([(r[4],) for r in self.items.values() if r[1:3] == ["news", "georgia"] and r[3] not in params[1]])
        if "core.job_runs" in sql:
            self.runs.append([params[1], *params[4:]])
        return _Answer()


def record(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> tuple[dict, dict]:
    """(what the run did for the sources that were there before Investing's, what it did for Investing's)."""
    db = _Db()

    def fetch_feed(client: httpx.Client, url: str) -> bytes:
        if url == DOWN:
            raise SourceError("www.bankofengland.co.uk answered HTTP 503")
        return (FIX / SAVED[url]).read_bytes() if url in SAVED else _made_up(url)

    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.setenv("FINNHUB_API_KEY", "stand-in")
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: db)
    monkeypatch.setattr(feeds, "fetch_feed", fetch_feed)
    monkeypatch.setattr(feeds, "fetch_finnhub", lambda client, token: FINNHUB)
    monkeypatch.setattr(feeds, "fetch_json", lambda *a: json.loads((FIX / "radar/worldbank_news.json").read_text("utf-8")))
    # the World Bank's answer holds one future-dated report: the record must not change on the day it is published
    parse = feeds.parse_worldbank
    monkeypatch.setattr(feeds, "parse_worldbank", lambda payload: parse(payload, SAVED_ON))
    assert M.main(["--feeds-only"]) == 0
    log = [re.sub(r"[\d.]+ s$", "N s", line) for line in capsys.readouterr().out.splitlines()]

    def part(mine: bool) -> dict:
        def kept(source_id: str) -> bool:
            return (source_id in INVESTING) == mine and source_id not in COUNTRY + AI_COMPANIES
        sources = list(dict.fromkeys(r[0] for r in db.runs if kept(r[0])))
        rows = {s: [r for r in db.items.values() if r[0] == s] for s in sources}
        return {
            "log": [line for line in log if kept(re.split(r"[: ]", line)[0])],
            "runs": [r for r in db.runs if kept(r[0])],
            "rows": {s: {"count": len(r), "region": sorted({f"{x[1]}/{x[2]}" for x in r}),
                         "sha256": hashlib.sha256(json.dumps(r, ensure_ascii=False).encode()).hexdigest()}
                     for s, r in rows.items()},
        }

    return part(False), part(True)


def test_every_source_from_before_stores_and_logs_the_same(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    before = json.loads(BEFORE.read_text(encoding="utf-8"))
    now, _investing = record(monkeypatch, capsys)
    assert now["log"] == before["log"]  # the lines of the public log, in their order, the count of notes included
    assert now["runs"] == before["runs"]
    assert now["rows"] == before["rows"]


def test_the_record_covers_every_radar_source() -> None:
    before = json.loads(BEFORE.read_text(encoding="utf-8"))
    radar = {s for s, r in before["rows"].items() if r["region"] == ["radar/global"]}
    assert radar | {"boe"} == {*feeds.FEEDS, "worldbank"}  # the Bank of England is the one that fails in the record
    assert all(before["rows"][s]["count"] > 0 for s in radar)
