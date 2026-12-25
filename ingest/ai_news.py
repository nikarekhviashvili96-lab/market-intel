"""SPEC-0013 REQ-1308: the keyword rule that puts a Finnhub headline on News → AI — the same word list as the site's
(web/lib/ai-news.json, one file for both), so the digest scores the headlines the AI tab shows. Plain keywords, no model.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

TERMS_FILE = Path(__file__).resolve().parent.parent / "web" / "lib" / "ai-news.json"


def _rule() -> re.Pattern[str]:
    terms = json.loads(TERMS_FILE.read_text(encoding="utf-8"))["ai"]
    return re.compile(rf"\b(?:{'|'.join(terms)})\b", re.IGNORECASE)


AI_RULE = _rule()


def is_ai_headline(title: str) -> bool:
    """True when a headline is about AI by the shared keyword rule."""
    return AI_RULE.search(title) is not None


def on_ai_tab(title: str, publisher: str, region: str) -> bool:
    """Whether News → AI shows a stored headline: an AI source's item, and any other headline by the rule. NVIDIA's feed
    is its whole blog, so its items pass the rule too (SPEC-0020 REQ-2011). The site's copy: web/lib/ai-news.ts onAiTab."""
    return (region == "ai" and publisher != "NVIDIA") or is_ai_headline(title)
