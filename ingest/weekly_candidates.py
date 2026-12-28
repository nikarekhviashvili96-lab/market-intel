"""SPEC-0020 REQ-2005, REQ-2006: what the Weekly letter's writer may choose from — the week's Radar titles and market
headlines as causes, and the AI companies' own posts. Stored items in, candidates out; no network, no model.

A source that may not be given to the writer is taken out first, so it takes no place (ADR-0110). The rules only remove
and cap: the writer chooses from the text read.
"""

from __future__ import annotations

import datetime as dt
import re
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Any

from ingest import newsletter_terms, weekly_terms
from ingest.ai_news import is_ai_headline
from ingest.digest_facts import item_id
from ingest.newsletter_sources import clean_text
from ingest.weekly_facts import OwnDates, Week, day_text

RADAR_TITLES = 20
HEADLINES = 40
POSTS = 8
POSTS_PER_COMPANY = 4
OWNER_LINKS = 5
ADDED_BY_YOU = "Added by you"


@dataclass(frozen=True)
class Item:
    """One row of markets.feed_items."""

    kind: str  # "radar" or "news"
    source_id: str
    publisher: str
    title: str
    link: str
    published_at: dt.datetime


@dataclass(frozen=True)
class OwnerLink:
    link: str
    title: str | None


@dataclass(frozen=True)
class Cause:
    id: str
    kind: str  # "radar", a primary source; "news", a secondary one
    publisher: str
    title: str
    link: str
    published_at: dt.datetime


@dataclass(frozen=True)
class Post:
    """An own post of a company, or a link of the owner's: what the reading step and the guard take
    (newsletter_sources.Story, newsletter_guard.StoredItem)."""

    id: str  # as newsletter_guard.sources_by_id makes it
    source_id: str
    publisher: str
    title: str
    link: str
    published_at: dt.datetime | None  # None for the owner's link
    added_by_you: bool = False

    @property
    def links(self) -> tuple[str, ...]:
        return (self.link,)


@dataclass(frozen=True)
class Candidates:
    causes: tuple[Cause, ...]  # the Radar's first, then the headlines, each newest first
    posts: tuple[Post, ...]  # newest first, then the owner's links
    withheld: tuple[Post, ...]  # for "Could not be read", title and link only


# ── the customer-story rule: "How <a name> …" and "At <a name>, …" ─────────────────────────────────────────────────
_NO_NAME = r"(?!(?i:a|an|ai|the|this|we|our|i|you|your|it|to|not|much|many|last|least)\b)"
_NAMED = re.compile(rf"(?:How\s+{_NO_NAME}(?P<how>[A-Z0-9]\w*)|At\s+{_NO_NAME}(?P<at>[A-Z0-9]\w*)[^,]{{0,60}},)")
_SOME_BUSINESS = re.compile(
    r"How\s+(?:teams?\b|an?\s+(?:[\w-]+\s+){0,3}(?:agency|bank|business|company|firm|hospital|retailer|school|startup|team)\b)",
    re.IGNORECASE)
_SMALL_WORDS = frozenset("a an and as at but by for from in into of on or over s t the to vs with".split())


def is_customer_story(title: str, publisher: str) -> bool:
    """A name that is the company's own is no customer."""
    if _SOME_BUSINESS.match(title):
        return True
    named = _NAMED.match(title)
    if named is None or named["how"] and _is_title_case(title):
        return False
    return (named["how"] or named["at"]).lower() not in publisher.lower().split()


def _is_title_case(title: str) -> bool:
    """Every word is capitalised but the small ones, so a capital letter does not mark a name."""
    return _SMALL_WORDS.issuperset(w for w in re.findall(r"[^\W\d_]+", title) if w[0].islower())


# ── the choice ─────────────────────────────────────────────────────────────────────────────────────────────────────
def choose(items: Iterable[Item], owner_links: Sequence[OwnerLink] = ()) -> Candidates:
    if len(owner_links) > OWNER_LINKS:
        raise ValueError(f"more than {OWNER_LINKS} links of the owner's")
    newest = sorted(items, key=lambda i: (-i.published_at.timestamp(), i.link))
    own = [i for i in newest if i.kind == "news" and i.source_id in weekly_terms.COMPANIES and _is_candidate(i)]
    allowed = [i for i in own if weekly_terms.may_give_to_writer(i.source_id)]
    withheld = [i for i in own if not weekly_terms.may_give_to_writer(i.source_id)]
    radar = [i for i in newest if i.kind == "radar" and newsletter_terms.may_give_to_writer(i.source_id)]
    headlines = [i for i in newest if i.kind == "news" and i.source_id not in weekly_terms.COMPANIES
                 and weekly_terms.may_give_to_writer(i.source_id)]
    return Candidates(
        tuple(Cause(item_id("r" if i.kind == "radar" else "n", i.link), i.kind, i.publisher, i.title, i.link,
                    i.published_at) for i in (*radar[:RADAR_TITLES], *headlines[:HEADLINES])),
        (*_per_company(allowed)[:POSTS], *map(_added, owner_links)),
        tuple(_per_company(withheld)),
    )


def _is_candidate(item: Item) -> bool:
    if item.source_id == "nvidia" and not is_ai_headline(item.title):  # its feed is the whole blog
        return False
    return not is_customer_story(item.title, item.publisher)


def _per_company(items: Iterable[Item]) -> list[Post]:
    count: Counter[str] = Counter()
    out = []
    for i in items:
        count[i.source_id] += 1
        if count[i.source_id] <= POSTS_PER_COMPANY:
            out.append(Post(item_id("c", i.link), i.source_id, i.publisher, i.title, i.link, i.published_at))
    return out


def _added(mine: OwnerLink) -> Post:
    return Post(item_id("c", mine.link), "owner", ADDED_BY_YOU, mine.title or mine.link, mine.link, None, True)


def causes_for_writer(causes: Iterable[Cause]) -> list[dict[str, str]]:
    """What the writer is given of the causes: no address, and the publisher's text only as a title."""
    return [{"id": c.id, "kind": "primary source" if c.kind == "radar" else "secondary source",
             "publisher": clean_text(c.publisher), "title": clean_text(c.title), "date": day_text(c.published_at.astimezone(dt.UTC).date())}
            for c in causes]


# ── the stored items of the week ───────────────────────────────────────────────────────────────────────────────────
SQL_ITEMS = (
    "select kind, source_id, publisher, title, link, published_at from markets.feed_items"
    " where published_at >= %s and published_at < %s"
    " and (kind = 'radar' or kind = 'news' and (region = 'global' or source_id = any(%s)))"
)


def load_items(conn: Any, week: Week | OwnDates) -> list[Item]:
    return [Item(*row) for row in
            conn.execute(SQL_ITEMS, (week.start, week.end, sorted(weekly_terms.COMPANIES))).fetchall()]
