"""SPEC-0019 REQ-1905 and REQ-1906 (a): the topic of a Radar item and the kinds that are left out, by keyword rules on
its title. No model, no database, no network.

The rules are one file, newsletter_topics.json, which the site reads too (evals/newsletter-topics/README.md explains
it). They are compiled with ASCII word borders, as JavaScript reads them, so both sides count alike.
"""

from __future__ import annotations

import datetime as dt
import json
import re
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

RULES: dict[str, Any] = json.loads(Path(__file__).with_name("newsletter_topics.json").read_text(encoding="utf-8"))
_FLAGS = re.IGNORECASE | re.ASCII


@dataclass(frozen=True)
class RadarItem:
    """One row of markets.feed_items (kind 'radar'), with the columns the rules need."""

    source_id: str
    publisher: str
    category: str
    title: str
    link: str
    published_at: dt.datetime


def words_rule(terms: Iterable[str]) -> re.Pattern[str]:
    """The terms of one rule as whole words, in any letter case."""
    return re.compile(rf"\b(?:{'|'.join(terms)})\b", _FLAGS)


STANDARD_TOPICS: dict[int, str] = {t["id"]: t["name"] for t in RULES["standard_topics"]}
_STANDARD_OF: dict[str, int] = {f["name"]: f["standard_topic"] for f in RULES["focus_topics"]}
_FOCUS = [(f["name"], words_rule(f["terms"])) for f in RULES["focus_topics"]]


@dataclass(frozen=True)
class _LeftOut:
    kind: str
    title: re.Pattern[str]
    link: re.Pattern[str] | None
    unless: re.Pattern[str] | None
    marks: tuple[str, ...]
    only_sources: frozenset[str]


_LEFT_OUT = [
    _LeftOut(
        rule["kind"], words_rule(rule["terms"]),
        re.compile("|".join(rule["link_parts"]), _FLAGS) if "link_parts" in rule else None,
        words_rule(rule["unless"]) if "unless" in rule else None,
        tuple(rule.get("marks", ())), frozenset(rule.get("only_sources", ())),
    )
    for rule in RULES["left_out"]
]


def focus_topics() -> tuple[str, ...]:
    """Every focus topic, in the order the rules are tried."""
    return tuple(_STANDARD_OF)


def standard_topic(focus: str) -> int:
    """The number of the standard topic a focus topic belongs to."""
    return _STANDARD_OF[focus]


def focus_topic(title: str) -> str | None:
    """The one focus topic of a title — the first rule that matches — or None."""
    return next((name for name, rule in _FOCUS if rule.search(title)), None)


def left_out_kind(item: RadarItem) -> str | None:
    """The left-out kind an item belongs to (REQ-1906 a), or None."""
    for rule in _LEFT_OUT:
        if rule.only_sources and item.source_id not in rule.only_sources:
            continue
        if rule.unless and rule.unless.search(item.title):
            continue
        if (rule.title.search(item.title) or (rule.link and rule.link.search(item.link))
                or any(mark in item.title for mark in rule.marks)):
            return rule.kind
    return None


def title_key(title: str) -> str:
    """A title without letter case and punctuation: two items with one key carry the same title."""
    return re.sub(r"[^a-z0-9]+", " ", title.lower()).strip() or title.strip()


def unique_items(items: Iterable[RadarItem]) -> list[RadarItem]:
    """The items with a title stored twice by one institution kept once, the first published."""
    first: dict[tuple[str, str], RadarItem] = {}
    for item in sorted(items, key=lambda i: (i.published_at, i.link)):
        first.setdefault((item.source_id, title_key(item.title)), item)
    return list(first.values())


def topic_counts(items: Iterable[RadarItem]) -> list[tuple[str, int]]:
    """The focus topics that have items, largest first; equal counts in the order of the rules."""
    counts = Counter(focus_topic(i.title) for i in unique_items(items) if left_out_kind(i) is None)
    return sorted(((name, counts[name]) for name in focus_topics() if counts[name]), key=lambda pair: -pair[1])
