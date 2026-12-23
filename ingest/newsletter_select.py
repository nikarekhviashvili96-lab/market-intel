"""SPEC-0019 REQ-1906: which Radar items of the period the writer may choose from. Items in, shortlist out — no
database, no network, no model. The points only cut the period down; the writer decides what matters.

ADR-0110 decision 4: a source that may not be given to the writer is taken out before anything is chosen, so it takes
none of the places; its items come back as `withheld`, for the block "Could not be read" (REQ-1908).
"""

from __future__ import annotations

import datetime as dt
from collections import Counter
from collections.abc import Callable, Collection, Iterable
from dataclasses import dataclass, replace

from ingest import newsletter_topics as topics
from ingest.newsletter_topics import RULES, RadarItem

_POINTS: dict[str, int] = RULES["points"]
_SIZES: dict[str, int] = RULES["shortlist"]
_KINDS = [(kind["points"], topics.words_rule(kind["terms"])) for kind in RULES["document_kinds"]]


@dataclass(frozen=True)
class Candidate:
    """One story: a stored item, with the links of the same day's items that were merged into it."""

    source_id: str
    publisher: str
    category: str
    title: str
    link: str
    links: tuple[str, ...]  # its own link first
    published_at: dt.datetime
    points: int  # the focus bonus included
    focus: str | None
    topic: int | None  # the standard topic, 1 to 4
    left_out: str | None  # the left-out kind: such a candidate may stand only under "Also worth knowing"


@dataclass(frozen=True)
class Selection:
    candidates: tuple[Candidate, ...]  # at most 24 by points, then at most 4 of left-out kinds
    withheld: tuple[Candidate, ...]  # sources that may not be given to the writer, highest points first


def select(items: Iterable[RadarItem], may_give_to_writer: Callable[[str], bool],
           focus: Collection[str] = frozenset()) -> Selection:
    """The shortlist of a period's items; `focus` holds the focus topics the owner ticked."""
    unknown = set(focus) - set(topics.focus_topics())
    if unknown:
        raise ValueError(f"not a focus topic: {', '.join(sorted(unknown))}")
    items = list(items)
    allowed = {source: may_give_to_writer(source) for source in {i.source_id for i in items}}
    plain = _candidates([i for i in items if allowed[i.source_id]])
    withheld = _candidates([i for i in items if not allowed[i.source_id]])

    main = [c for c in plain if c.left_out is None]
    # the top stories are placed before the focus bonus is counted, so the bonus cannot push one out
    top = _take(main, [], _SIZES["always_kept_without_focus"])
    chosen = _take(_with_bonus(main, focus), _with_bonus(top, focus), _SIZES["main"])
    flagged = _with_bonus([c for c in plain if c.left_out], focus)[:_SIZES["left_out"]]
    return Selection((*sorted(chosen, key=_order), *flagged),
                     tuple(c for c in _with_bonus(withheld, focus) if c.left_out is None))


def _order(c: Candidate) -> tuple[int, float, str, str]:
    """Most points first, then the newest; title and link only make the order the same on every run."""
    return (-c.points, -c.published_at.timestamp(), c.title, c.link)


def _take(ranked: list[Candidate], already: list[Candidate], size: int) -> list[Candidate]:
    """`already` filled up to `size` from the ranked list, within the limit per institution."""
    chosen = list(already)
    links = {c.link for c in chosen}
    per_source = Counter(c.source_id for c in chosen)
    for c in ranked:
        if len(chosen) == size:
            break
        if c.link not in links and per_source[c.source_id] < _SIZES["per_institution"]:
            chosen.append(c)
            per_source[c.source_id] += 1
    return chosen


def _with_bonus(candidates: list[Candidate], focus: Collection[str]) -> list[Candidate]:
    bonus = _POINTS["chosen_focus"]
    return sorted((replace(c, points=c.points + bonus) if c.focus in focus else c for c in candidates), key=_order)


def _candidates(items: list[RadarItem]) -> list[Candidate]:
    """The items as stories, best first: one institution's items of one day that share most of their title words are
    one, and a title stored again on another day is not a second one."""
    groups: list[list[Candidate]] = []
    for c in sorted((_candidate(i) for i in items), key=_order):
        group = next((g for g in groups if _same_story(g[0], c)), None)
        if group is None:
            groups.append([c])
        else:
            group.append(c)
    first_day = {(i.source_id, topics.title_key(i.title)): _day(i) for i in topics.unique_items(items)}
    return [replace(g[0], links=tuple(c.link for c in g)) for g in groups
            if _day(g[0]) == first_day[g[0].source_id, topics.title_key(g[0].title)]]


def _same_story(a: Candidate, b: Candidate) -> bool:
    if (a.source_id, a.left_out, _day(a)) != (b.source_id, b.left_out, _day(b)):
        return False
    words_a, words_b = set(topics.title_key(a.title).split()), set(topics.title_key(b.title).split())
    return 2 * len(words_a & words_b) > max(len(words_a), len(words_b))  # most of the words of both titles


def _day(story: Candidate | RadarItem) -> dt.date:
    return story.published_at.astimezone(dt.UTC).date()


def _candidate(item: RadarItem) -> Candidate:
    focus = topics.focus_topic(item.title)
    topic = topics.standard_topic(focus) if focus else None
    points = _document_points(item) + _POINTS["in_a_standard_topic" if topic else "in_no_topic"]
    if topic == 1:
        points += _POINTS["topic_1"]
    return Candidate(item.source_id, item.publisher, item.category, item.title, item.link, (item.link,),
                     item.published_at, points, focus, topic, topics.left_out_kind(item))


def _document_points(item: RadarItem) -> int:
    """The points of the first kind of document the title names; with none, those of the stored category."""
    for points, rule in _KINDS:
        if rule.search(item.title):
            return points
    return RULES["points_by_category"].get(item.category, RULES["points_for_another_category"])
