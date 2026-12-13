"""D-069 — report-only probe: can a GitHub runner read the Georgia news feeds?

Run by `.github/workflows/feeds-probe.yml`. It uses ingest's own `fetch_feed` and `parse_feed` (no database, no
secrets) and prints one line per outlet in GEORGIA_FEEDS, then per candidate in CANDIDATE_GEORGIA_FEEDS
(marked `candidate:`, never ingested): `id  status  items`. The exit code is always 0 — the probe
reports, it never blocks a pull request. 1TV answered HTTP 403 to GitHub's runners (2026-12-12).
"""

from __future__ import annotations

import sys
from collections.abc import Callable

import httpx

from ingest.feeds import CANDIDATE_GEORGIA_FEEDS, GEORGIA_FEEDS, fetch_feed, parse_feed
from ingest.job import SourceError

Fetch = Callable[[httpx.Client, str], bytes]


def probe(client: httpx.Client, fetch: Fetch = fetch_feed) -> list[str]:
    lines: list[str] = []
    outlets = [(k, v, "") for k, v in GEORGIA_FEEDS.items()] + [(k, v, "candidate:") for k, v in CANDIDATE_GEORGIA_FEEDS.items()]
    for source_id, (publisher, feeds), mark in outlets:
        count, status = 0, "HTTP 200"
        try:
            for feed in feeds:
                count += len(parse_feed(fetch(client, feed.url), publisher, feed))
        except SourceError as exc:
            status = str(exc)  # "<host> answered HTTP 403" or "request to <host> failed: <ErrorName>"
        except Exception as exc:  # noqa: BLE001 — report-only: any failure is one line, never a crash
            status = f"error: {type(exc).__name__}"
        lines.append(f"{mark}{source_id}  {status}  {count} items")
    return lines


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # L-001
    with httpx.Client() as client:
        for line in probe(client):
            print(line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
