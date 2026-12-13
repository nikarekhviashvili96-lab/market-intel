"""D-069: ingest/probe_feeds.py prints one line per Georgia outlet and never raises (stubbed fetch, no network)."""

from __future__ import annotations

import httpx

from ingest.feeds import CANDIDATE_GEORGIA_FEEDS, GEORGIA_FEEDS
from ingest.job import SourceError
from ingest.probe_feeds import main, probe

RSS = (b'<rss version="2.0"><channel><item><title>Roads closed</title><link>https://example.org/a</link>'
       b"<pubDate>Fri, 11 Dec 2026 10:00:00 +0000</pubDate></item></channel></rss>")


def test_one_line_per_outlet_with_status_and_count() -> None:
    def fetch(client: httpx.Client, url: str) -> bytes:
        if "1tv.ge" in url:
            raise SourceError("1tv.ge answered HTTP 403")
        if "oc-media" in url:
            return b"<html>not a feed</html>"
        return RSS

    lines = probe(httpx.Client(), fetch)
    assert len(lines) == len(GEORGIA_FEEDS) + len(CANDIDATE_GEORGIA_FEEDS)
    assert lines[-1].startswith("candidate:alia  HTTP 200")  # candidates are probed, marked, last
    assert lines[0] == "1tv  1tv.ge answered HTTP 403  0 items"
    by_id = {line.split()[0]: line for line in lines}
    assert by_id["ocmedia"].startswith("ocmedia  error: FeedParseError")
    assert "HTTP 200  1 items" in by_id["netgazeti"]


def test_main_exits_zero_even_when_every_fetch_fails(monkeypatch, capsys) -> None:
    def boom(client: httpx.Client, url: str) -> bytes:
        raise SourceError("down")

    monkeypatch.setattr("ingest.probe_feeds.fetch_feed", boom)
    monkeypatch.setattr("ingest.probe_feeds.probe", lambda client, fetch=boom: probe(client, boom))
    assert main() == 0
    assert capsys.readouterr().out.count("down") == len(GEORGIA_FEEDS) + len(CANDIDATE_GEORGIA_FEEDS)
