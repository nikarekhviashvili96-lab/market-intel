"""D-069 — report-only probe: can a GitHub runner read the Georgia news feeds?

Run by `.github/workflows/feeds-probe.yml`. It uses ingest's own `fetch_feed` and `parse_feed` (no database, no
secrets) and prints one line per outlet in GEORGIA_FEEDS: `id  status  items`. The exit code is always 0 — the probe
reports, it never blocks a pull request. 1TV answered HTTP 403 to GitHub's runners (2026-12-12) and was removed (2026-12-13).

SPEC-0016 REQ-1651: the probe also reads Google News' RSS search for Georgia (the feed is added to the job only if a
runner gets items): one line `googlenews  status  N items in the feed, K kept (…dropped…)`, then the first kept
headlines with the publisher each item's <source> names.
"""

from __future__ import annotations

import sys
from collections.abc import Callable

import httpx

from ingest.feeds import GEORGIA_FEEDS, GOOGLE_NEWS_GEORGIA_URL, GOOGLE_NEWS_ID, fetch_feed, parse_feed, parse_google_news
from ingest.job import SourceError

Fetch = Callable[[httpx.Client, str], bytes]


def probe(client: httpx.Client, fetch: Fetch = fetch_feed) -> list[str]:
    lines: list[str] = []
    for source_id, (publisher, feeds) in GEORGIA_FEEDS.items():
        count, status = 0, "HTTP 200"
        try:
            for feed in feeds:
                count += len(parse_feed(fetch(client, feed.url), publisher, feed))
        except SourceError as exc:
            status = str(exc)  # "<host> answered HTTP 403" or "request to <host> failed: <ErrorName>"
        except Exception as exc:  # noqa: BLE001 — report-only: any failure is one line, never a crash
            status = f"error: {type(exc).__name__}"
        lines.append(f"{source_id}  {status}  {count} items")
    return lines


def probe_google_news(client: httpx.Client, fetch: Fetch = fetch_feed, show: int = 5) -> list[str]:
    """One status line for Google News' Georgia search, then up to `show` kept headlines with their publishers."""
    try:
        answer = parse_google_news(fetch(client, GOOGLE_NEWS_GEORGIA_URL))
    except SourceError as exc:
        return [f"{GOOGLE_NEWS_ID}  {exc}  0 items"]
    except Exception as exc:  # noqa: BLE001 — report-only, as above
        return [f"{GOOGLE_NEWS_ID}  error: {type(exc).__name__}  0 items"]
    lines = [
        f"{GOOGLE_NEWS_ID}  HTTP 200  {answer.readable} items in the feed, {len(answer.items)} kept"
        f" ({answer.us_state} US-state, {answer.not_country} not showing the country, {answer.not_carried} outlets not"
        f" carried, {answer.match_pages} match pages or lifestyle, "
        f"{answer.readable - answer.us_state - answer.not_country - answer.not_carried - answer.match_pages - len(answer.items)}"
        " repeated titles dropped)"
    ]
    lines += [f"{GOOGLE_NEWS_ID}    {it.published_at:%Y-%m-%d}  {it.title}  [{it.publisher}]" for it in answer.items[:show]]
    return lines


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # L-001
    with httpx.Client() as client:
        for line in probe(client) + probe_google_news(client, fetch_feed):  # the name is read here, at run time
            print(line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
