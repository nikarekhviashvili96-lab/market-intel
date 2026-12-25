"""SPEC-0020 REQ-2002, REQ-2005: the stored body of a Weekly letter — the writer's sentences, and everything code adds to
them: each source line with its link and its "secondary source" label, "Not in this issue", "Could not be read".

The page and the print show these texts as they are. The portfolio's sentence is not here (ADR-0107)."""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterable, Mapping
from typing import Any

from ingest.newsletter_guard import filled
from ingest.newsletter_sources import Reading
from ingest.newsletter_terms import NOT_SUMMARISED
from ingest.weekly_candidates import ADDED_BY_YOU, Cause, Post
from ingest.weekly_facts import day_text, left_out

SECONDARY = " — secondary source"


def _day(moment: dt.datetime | None) -> str | None:
    return day_text(moment.astimezone(dt.UTC).date()) if moment else None


def _line(name: str, day: str | None, link: str, label: str = "") -> dict[str, str]:
    return {"text": f"Source: {', '.join(filter(None, (name, day)))}{label}", "link": link}


def body(*, answer: Mapping[str, Any], facts: Mapping[str, Any], causes: Iterable[Cause],
         release_links: Mapping[str, str], read: Iterable[Reading[Post]], not_read: Iterable[Reading[Post]],
         withheld: Iterable[Post]) -> dict[str, Any]:
    """The body of an answer that passed the guard."""
    lines = {c.id: _line(c.publisher, _day(c.published_at), c.link, SECONDARY if c.kind == "news" else "")
             for c in causes}
    lines |= {r["cite"]: _line(r["source"], r["date_text"], release_links[r["cite"]]) for r in facts["releases"]}
    readings = {r.candidate.id: r for r in read}
    unread = [(r.candidate, r.words) for r in not_read] + [(p, NOT_SUMMARISED) for p in withheld]
    unread.sort(key=lambda entry: -entry[0].published_at.timestamp() if entry[0].published_at else 0.0)
    return {
        "market": [{"text": p["text"], "source": lines[p["cause_id"]] if p["cause_id"] else None}
                   for p in answer["market"]],
        "ai": [_item(i, readings[i["item"]]) for i in answer["ai"]],
        "not_in_this_issue": [*facts["not_in_this_issue"], *left_out(dict(facts), len(readings))],
        "could_not_be_read": [{"title": p.title, "publisher": p.publisher, "date": _day(p.published_at), "link": p.link,
                               "words": words} for p, words in unread],
    }


def _item(written: Mapping[str, Any], reading: Reading[Post]) -> dict[str, Any]:
    post = reading.candidate
    link = filled(reading, written["rests_on"]).link if post.published_at else post.link
    return {"opening": written["opening"], "text": written["text"], "what_is_practical": written["what_is_practical"],
            "source": _line(ADDED_BY_YOU if post.added_by_you else post.publisher, _day(post.published_at), link),
            "added_by_you": post.added_by_you}
