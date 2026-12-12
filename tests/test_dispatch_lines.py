"""ADR-0103 follow-up: the ingest log's lines about the schedule's last dispatches (time, workflow, part, answer)."""

from __future__ import annotations

import datetime as dt

from ingest.__main__ import dispatch_lines


def test_each_dispatch_is_one_line_with_github_s_answer() -> None:
    at = dt.datetime(2026, 12, 12, 12, 5, tzinfo=dt.timezone.utc)
    assert dispatch_lines([(at, "ingest.yml", "feeds", "accepted (204)"), (at, "digest.yml", None, "refused (401)")]) == [
        "scheduler: 2026-12-12 12:05 UTC ingest.yml feeds: accepted (204)",
        "scheduler: 2026-12-12 12:05 UTC digest.yml: refused (401)",
    ]


def test_an_empty_log_says_so() -> None:
    assert dispatch_lines([]) == ["scheduler: no dispatch logged yet"]
