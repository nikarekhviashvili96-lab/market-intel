"""One made-up week for the Weekly letter's tests: its facts, its causes, its read posts, and a good answer."""

from __future__ import annotations

import datetime as dt
from typing import Any

import httpx
import pytest

from ingest import newsletter_sources, weekly, weekly_facts
from ingest import weekly_candidates as candidates
from ingest.newsletter_sources import Reading, SourceRecord
from tests.test_weekly_facts import history, inputs

DAY = dt.datetime(2026, 12, 16, 14, 0, tzinfo=dt.UTC)


def item(kind: str, source_id: str, publisher: str, title: str, link: str, day: dt.datetime = DAY) -> candidates.Item:
    return candidates.Item(kind, source_id, publisher, title, link, day)


ITEMS = [
    item("radar", "fed", "Federal Reserve", "FOMC statement of the December meeting", "https://www.federalreserve.gov/a"),
    item("news", "finnhub", "Reuters", "Stocks slide 9% from their peak as chip makers warn", "https://reuters.test/b"),
    item("news", "mistral", "Mistral", "Mistral opens a new model", "https://mistral.ai/news/one"),
    item("news", "deepmind", "Google DeepMind", "Weather forecasts from a model", "https://deepmind.google/blog/two"),
    item("news", "nvidia", "NVIDIA", "AI factories in Europe", "https://blogs.nvidia.com/blog/three"),
    item("news", "openai", "OpenAI", "Meet Skydive", "https://openai.com/index/meet-skydive"),
]
TEXTS = {
    "https://mistral.ai/news/one": "Mistral released its model on December 14, 2026. It was trained for $10 million and"
                                   " runs on a laptop with 16 GB of memory. Anyone may download the weights.",
    "https://deepmind.google/blog/two": "The model forecasts the weather 15 days ahead. It is free for researchers.",
    "https://blogs.nvidia.com/blog/three": "Twelve sites open next year. The first one stands in France.",
}

FACTS_INPUT = inputs(
    history=history(UNRATE=[(dt.date(2026, 10, 1), 4.4), (dt.date(2026, 11, 1), 4.5)],
                    PAYEMS=[(dt.date(2026, 9, 1), 159_000.0), (dt.date(2026, 10, 1), 159_100.0),
                            (dt.date(2026, 11, 1), 159_219.0)]),
    released={"UNRATE": dt.date(2026, 12, 16), "PAYEMS": dt.date(2026, 12, 16)})
FACTS = weekly_facts.build(FACTS_INPUT)
RELEASE_LINKS = weekly_facts.release_links(FACTS_INPUT)
CHOSEN = candidates.choose(ITEMS)
RADAR, HEADLINE = CHOSEN.causes
UNEMPLOYMENT = next(r["cite"] for r in FACTS["releases"] if r["id"] == "UNRATE")


def reading(post: candidates.Post, text: str | None) -> Reading[candidates.Post]:
    if text is None:
        return Reading(post, (SourceRecord(post.link, post.link, "page", False, "answered HTTP 403", DAY, None, None),))
    return Reading(post, (SourceRecord(post.link, post.link, "page", True, None, DAY, len(text), "f"),), page_text=text)


READINGS = {p.id: reading(p, TEXTS[p.link]) for p in CHOSEN.posts}
MISTRAL, DEEPMIND, NVIDIA = (next(p for p in CHOSEN.posts if p.source_id == s) for s in ("mistral", "deepmind", "nvidia"))


def answer_the_web(monkeypatch: pytest.MonkeyPatch, pages: dict[str, str]) -> list[str]:
    """The reading step's own client answers from `pages`; returns the list of the addresses it asks."""
    asked: list[str] = []

    def handle(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        return httpx.Response(200, html=f"<main><p>{pages[str(request.url)]}</p></main>")

    monkeypatch.setattr(newsletter_sources, "open_client", lambda: httpx.Client(transport=httpx.MockTransport(handle)))
    monkeypatch.setattr(weekly, "read_sources", lambda posts, **more: newsletter_sources.read_sources(
        posts, resolve=lambda host: ["93.184.216.34"], sleep=lambda seconds: None, **more))
    return asked


def ai_item(post: candidates.Post, opening: str, text: str, practical: str | None) -> dict[str, Any]:
    out = {"item": post.id, "opening": opening, "text": text, "rests_on": "page", "link": post.link}
    return out if practical is None else {**out, "what_is_practical": practical}


def answer() -> dict[str, Any]:
    """A good answer: a paragraph that cites nothing, a cause from the Radar, a release, and a headline."""
    return {
        "market": [
            {"text": "S&P 500 (SPY) ended the week at 727.39, up 3.13% from the Friday before. Its low was on December 15.",
             "cause_id": None},
            {"text": "The 10-year yield rose 11 bp after the Federal Reserve published its statement.", "cause_id": RADAR.id},
            {"text": "Unemployment rose to 4.50% in November, and payrolls grew by 119k.", "cause_id": UNEMPLOYMENT},
            {"text": "Shares fell early in the week because chip makers warned, according to Reuters.",
             "cause_id": HEADLINE.id},
        ],
        "ai": [
            ai_item(MISTRAL, "Mistral opened a new model.", "It runs on a laptop with 16 GB of memory.",
                    "Download the weights and try it on your own machine."),
            ai_item(DEEPMIND, "A model now forecasts the weather.", "It looks 15 days ahead.",
                    "Researchers can use it for free."),
        ],
    }
