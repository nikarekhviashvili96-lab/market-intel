"""D-069: ingest/probe_feeds.py prints one line per Georgia outlet and never raises (stubbed fetch, no network)."""

from __future__ import annotations

import httpx

from ingest.feeds import GEORGIA_FEEDS, GOOGLE_NEWS_GEORGIA_URL
from ingest.job import SourceError
from ingest.probe_feeds import main, probe, probe_google_news

RSS = (b'<rss version="2.0"><channel><item><title>Roads closed</title><link>https://example.org/a</link>'
       b"<pubDate>Fri, 11 Dec 2026 10:00:00 +0000</pubDate></item></channel></rss>")


def test_one_line_per_outlet_with_status_and_count() -> None:
    def fetch(client: httpx.Client, url: str) -> bytes:
        if "forbes.ge" in url:
            raise SourceError("forbes.ge answered HTTP 403")
        if "oc-media" in url:
            return b"<html>not a feed</html>"
        return RSS

    lines = probe(httpx.Client(), fetch)
    assert len(lines) == len(GEORGIA_FEEDS)
    assert "1tv" not in GEORGIA_FEEDS  # removed (owner, 2026-12-13)
    by_id0 = {line.split()[0]: line for line in lines}
    assert by_id0["forbesge"] == "forbesge  forbes.ge answered HTTP 403  0 items"
    by_id = {line.split()[0]: line for line in lines}
    assert by_id["ocmedia"].startswith("ocmedia  error: FeedParseError")
    assert "HTTP 200  1 items" in by_id["netgazeti"]


def test_main_exits_zero_even_when_every_fetch_fails(monkeypatch, capsys) -> None:
    def boom(client: httpx.Client, url: str) -> bytes:
        raise SourceError("down")

    monkeypatch.setattr("ingest.probe_feeds.fetch_feed", boom)
    monkeypatch.setattr("ingest.probe_feeds.probe", lambda client, fetch=boom: probe(client, boom))
    assert main() == 0
    assert capsys.readouterr().out.count("down") == len(GEORGIA_FEEDS) + 1  # the outlets and Google News


def test_google_news_line_counts_and_first_headlines_with_publishers() -> None:
    """SPEC-0016 REQ-1651: on the answer saved 2026-12-14 the probe prints the counts and the kept headlines."""
    from pathlib import Path

    saved = (Path(__file__).parent / "fixtures" / "georgia" / "google_news_georgia.xml").read_bytes()
    asked: list[str] = []

    def fetch(client: httpx.Client, url: str) -> bytes:
        asked.append(url)
        return saved

    lines = probe_google_news(httpx.Client(), fetch, show=3)
    assert asked == [GOOGLE_NEWS_GEORGIA_URL]
    assert lines[0] == ("googlenews  HTTP 200  15 items in the feed, 7 kept (6 US-state, 1 not showing the"
                        " country, 0 outlets not carried, 1 match pages or lifestyle, 0 repeated titles dropped)")
    assert lines[1:] == [
        "googlenews    2026-12-13  Georgia’s Opposition Alliance Ceases to Exist  [Civil Georgia]",
        "googlenews    2026-12-12  “Resign, Tbilisi mayor!” – Saturday pro-European march. Video podcast"
        ' "Protests in Georgia"  [JAMnews]',
        "googlenews    2026-12-12  The demand for the mayor's resignation was voiced by protesters in Tbilisi."
        "  [Caucasian Knot]",
    ]


def test_google_news_failure_is_one_line_never_a_crash() -> None:
    def refused(client: httpx.Client, url: str) -> bytes:
        raise SourceError("news.google.com answered HTTP 429")

    assert probe_google_news(httpx.Client(), refused) == ["googlenews  news.google.com answered HTTP 429  0 items"]
    assert probe_google_news(httpx.Client(), lambda c, u: b"<html>consent page</html>") == [
        "googlenews  error: FeedParseError  0 items"]
