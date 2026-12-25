"""PLAN-0011 T4 (SPEC-0020 REQ-2002, REQ-2005; AC-2018): what code puts into a letter — source lines with their label,
the items' own links, "Not in this issue" and "Could not be read"."""

from __future__ import annotations

import datetime as dt
from typing import Any

from ingest.newsletter_sources import COULD_NOT_BE_READ
from ingest.newsletter_terms import NOT_SUMMARISED
from ingest.weekly_facts import NO_POSTS
from ingest.weekly_render import body
from tests import weekly_run as week


def rendered(**over: Any) -> dict[str, Any]:
    given = dict(answer=week.answer(), facts=week.FACTS, causes=week.CHOSEN.causes, release_links=week.RELEASE_LINKS,
                 read=tuple(week.READINGS.values()), not_read=(), withheld=week.CHOSEN.withheld)
    return body(**{**given, **over})


def test_source_lines() -> None:
    quiet, radar, release, headline = rendered()["market"]
    assert quiet["source"] is None
    assert radar["source"] == {"text": "Source: Federal Reserve, December 16", "link": "https://www.federalreserve.gov/a"}
    assert release["source"] == {"text": "Source: FRED, December 16", "link": "https://f.test/UNRATE"}
    assert headline["source"] == {"text": "Source: Reuters, December 16 — secondary source", "link": "https://reuters.test/b"}


def test_an_ai_item_carries_its_companys_line_and_link() -> None:
    assert rendered()["ai"][0] == {
        "opening": "Mistral opened a new model.", "text": "It runs on a laptop with 16 GB of memory.",
        "what_is_practical": "Download the weights and try it on your own machine.",
        "source": {"text": "Source: Mistral, December 16", "link": "https://mistral.ai/news/one"}, "added_by_you": False}


def test_the_label_never_comes_from_the_writer() -> None:
    answer = week.answer()
    answer["market"][1]["text"] += " — secondary source"
    assert "secondary" not in rendered(answer=answer)["market"][1]["source"]["text"]


def test_could_not_be_read_is_title_link_and_fixed_words_newest_first() -> None:
    late = week.item("news", "mistral", "Mistral", "Late", "https://mistral.ai/news/late", week.DAY + dt.timedelta(days=1))
    [post] = week.candidates.choose([late]).posts
    assert rendered(not_read=(week.reading(post, None),))["could_not_be_read"] == [
        {"title": "Late", "publisher": "Mistral", "date": "December 17", "link": "https://mistral.ai/news/late",
         "words": COULD_NOT_BE_READ},
        {"title": "Meet Skydive", "publisher": "OpenAI", "date": "December 16",
         "link": "https://openai.com/index/meet-skydive", "words": NOT_SUMMARISED}]


def test_not_in_this_issue_names_the_figures_and_the_sections_left_out() -> None:
    facts = {**week.FACTS, "not_in_this_issue": ["VIX: gone."]}
    found = rendered(facts=facts, read=(), answer={**week.answer(), "ai": []})
    assert found["not_in_this_issue"] == ["VIX: gone.", NO_POSTS]
    assert found["ai"] == []
    assert set(found) == {"market", "ai", "not_in_this_issue", "could_not_be_read"}  # no portfolio, no week ahead
