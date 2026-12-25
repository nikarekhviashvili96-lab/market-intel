"""SPEC-0021 REQ-2105, PLAN-0009 T2: the site leaves lifestyle headlines out of News → Investing by the same list that
ingest/feeds.py drops them by (D-041). The list is kept in both places, so this test compares the two copies."""

from __future__ import annotations

import json
from pathlib import Path

from ingest import feeds

WORDS = Path(__file__).resolve().parents[1] / "web" / "lib" / "investing-news.json"


def test_the_sites_lifestyle_list_is_the_jobs() -> None:
    listed = json.loads(WORDS.read_text(encoding="utf-8"))["lifestyle"]
    assert rf"\b(?:{'|'.join(listed)})\b" == feeds._LIFESTYLE.pattern
