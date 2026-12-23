"""The regulatory kind's own rules for the guard (SPEC-0019 REQ-1909, REQ-1910): the shape of the writer's answer, the
four topics, stars, "always stay", the left-out kinds and the sizes. The per-item checks are ingest/newsletter_guard.py's.

`Answer` is the shape ingest/newsletter_schema.json forces on the writer. The writer gives no title, institution, date
or mark: code fills them in, and any field that is not listed here refuses the issue.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal, TypedDict

from ingest.newsletter_guard import MAX_FIELD, MAX_LIST, IssueVerdict, Pointer, Written, WrittenItem, one_line, sentences
from ingest.newsletter_select import Candidate
from ingest.newsletter_sources import Reading
from ingest.newsletter_topics import STANDARD_TOPICS

MAX_ITEMS = 15  # under the four topics
MAX_ALSO = 3  # under "Also worth knowing"
MAX_STARS = 5
IN_SHORT = (3, 5)  # fewer only when the issue has fewer items
SUMMARY_SENTENCES = (2, 3)
ALWAYS_STAY = (2, 3)  # an issue of fewer than 2 items marks all it has


# ── the writer's answer ────────────────────────────────────────────────────────────────────────────────────────────
class InShort(TypedDict):
    item: str  # the id of the item of the issue it is about
    text: str  # one sentence


class _WhyItMatters(TypedDict, total=False):
    why_it_matters: str  # one line; a missing one is a format fault, not a broken shape


class AlsoItem(_WhyItMatters):
    item: str  # the candidate's id, as given to the writer
    summary: str  # 2 or 3 sentences on one line
    rests_on: Literal["page", "document"]
    link: str  # copied from the candidate's own links
    star: bool


class TopicItem(AlsoItem):
    topic: int  # 1 to 4


class Answer(TypedDict):
    in_short: list[InShort]
    items: list[TopicItem]
    also_worth_knowing: list[AlsoItem]
    always_stay: list[str]  # ids of items of the issue


@dataclass(frozen=True)
class RegulatoryIssue(Written):
    also: frozenset[str]  # the ids under "Also worth knowing"
    under_topics: frozenset[str]
    topic_items: int
    also_items: int
    stars: int
    always_stay: tuple[str, ...]


def _fits(v: IssueVerdict, where: str, value: Any, shape: Any) -> bool:
    """The value is an object with the shape's fields and no other."""
    if not isinstance(value, dict):
        v.fail("shape", f"{where}: not an object")
        return False
    missing, extra = shape.__required_keys__ - value.keys(), value.keys() - shape.__annotations__.keys()
    if missing or extra:
        v.fail("shape", f"{where}: missing {sorted(missing)}, not known {sorted(map(str, extra))[:5]}")
    return not missing and not extra


def _is_short(value: Any) -> bool:
    return isinstance(value, str) and len(value) <= MAX_FIELD


def _texts(v: IssueVerdict, where: str, value: dict[str, Any], *names: str) -> None:
    """The sentences hold plain text; an id, a link and "rests on" are compared whole with the ones the job knows."""
    for name in names:
        if name in ("text", "summary") and not one_line(value[name]):
            v.fail("shape", f"{where}: {name} must be a text of plain characters on one line")
        elif not _is_short(value[name]):
            v.fail("shape", f"{where}: {name} must be a text of at most {MAX_FIELD} characters")


def _item(v: IssueVerdict, where: str, value: Any, shape: Any) -> WrittenItem | None:
    if not _fits(v, where, value, shape):
        return None
    _texts(v, where, value, "item", "summary", "rests_on", "link")
    if type(value["star"]) is not bool:
        v.fail("shape", f"{where}: star must be true or false")
    if "topic" in value and (type(value["topic"]) is not int or value["topic"] not in STANDARD_TOPICS):
        v.fail("shape", f"{where}: topic must be one of the four")
    why = value.get("why_it_matters")
    if isinstance(why, str) and not why.strip():
        why = None
    if why is not None and not one_line(why):
        v.fail("shape", f"{where}: why_it_matters must be a text of plain characters on one line")
    return WrittenItem(where, value["item"], value["rests_on"], value["link"], value["summary"], why)


class Regulatory:
    """The plug-in for ingest.newsletter_guard.check."""

    def parse(self, v: IssueVerdict, answer: Any) -> RegulatoryIssue | None:
        if not _fits(v, "the answer", answer, Answer):
            return None
        for name in Answer.__annotations__:
            if not isinstance(answer[name], list) or len(answer[name]) > MAX_LIST:
                v.fail("shape", f"{name}: must be a list of at most {MAX_LIST}")
        if v.rejects:
            return None
        topics = [_item(v, f"item {n}", i, TopicItem) for n, i in enumerate(answer["items"], 1)]
        also = [_item(v, f"also worth knowing {n}", i, AlsoItem) for n, i in enumerate(answer["also_worth_knowing"], 1)]
        short: list[Pointer] = []
        for n, s in enumerate(answer["in_short"], 1):
            if _fits(v, f"in short {n}", s, InShort):
                _texts(v, f"in short {n}", s, "item", "text")
                short.append(Pointer(f"in short {n}", s["item"], s["text"]))
        if not all(_is_short(id_) for id_ in answer["always_stay"]):
            v.fail("shape", "always_stay: must hold ids")
        if v.rejects:
            return None
        items = tuple(i for i in (*topics, *also) if i)
        return RegulatoryIssue(
            items=items, in_short=tuple(short), also=frozenset(i.id for i in also if i),
            under_topics=frozenset(i.id for i in topics if i), topic_items=len(topics), also_items=len(also),
            stars=sum(i["star"] for i in (*answer["items"], *answer["also_worth_knowing"])),
            always_stay=tuple(answer["always_stay"]))

    def check(self, v: IssueVerdict, issue: RegulatoryIssue, sources: Mapping[str, Reading[Candidate]]) -> None:
        self._sizes(v, issue)
        self._always_stay(v, issue, sources)
        for id_ in sorted(issue.under_topics):
            if id_ in sources and sources[id_].candidate.left_out is not None:
                v.fail("left-out kind", f"{id_!r} may stand only under Also worth knowing")
        self._sentences(v, issue)

    def _sizes(self, v: IssueVerdict, issue: RegulatoryIssue) -> None:
        if not issue.items:
            v.fail("size", "the issue has no item")
        if issue.topic_items > MAX_ITEMS:
            v.fail("size", f"{issue.topic_items} items, more than {MAX_ITEMS}")
        if issue.also_items > MAX_ALSO:
            v.fail("size", f"{issue.also_items} items under Also worth knowing, more than {MAX_ALSO}")
        if len(issue.in_short) > IN_SHORT[1]:
            v.fail("size", f"{len(issue.in_short)} stories in short, more than {IN_SHORT[1]}")
        if issue.stars > MAX_STARS:
            v.fail("stars", f"{issue.stars} stars, more than {MAX_STARS}")

    def _always_stay(self, v: IssueVerdict, issue: RegulatoryIssue,
                     sources: Mapping[str, Reading[Candidate]]) -> None:
        marked, in_issue = set(issue.always_stay), issue.also | issue.under_topics
        least, most = ALWAYS_STAY if len(in_issue) >= ALWAYS_STAY[0] else (len(in_issue), len(in_issue))
        if len(marked) != len(issue.always_stay) or not least <= len(marked) <= most:
            v.fail("always stay", f"{len(issue.always_stay)} marked, must be {least} to {most} different items")
        for id_ in sorted(marked):
            if id_ not in sources:
                v.fail("always stay", f"{id_!r} is not a read candidate")
            elif id_ not in in_issue:
                v.fail("always stay", f"{id_!r} is not in the issue")

    def _sentences(self, v: IssueVerdict, issue: RegulatoryIssue) -> None:
        """Format faults: how many sentences stand where."""
        least, most = SUMMARY_SENTENCES
        for item in issue.items:
            self._count(v, item.where, _sentences_in(item.summary), least, most)
        for sentence in issue.in_short:
            self._count(v, sentence.where, _sentences_in(sentence.text), 1, 1)
        # too few is a fault of format; too many is a size, and refused
        least, most = min(IN_SHORT[0], len(issue.items)), max(IN_SHORT[1], len(issue.in_short))
        self._count(v, "in short", len(issue.in_short), least, most)

    @staticmethod
    def _count(v: IssueVerdict, where: str, found: int, least: int, most: int) -> None:
        if not least <= found <= most:
            v.fail("sentences", f"{where}: {found} sentence(s), must be {least} to {most}")
            v.counts.append(f"{where}: {found} sentence(s)")


def _sentences_in(text: str) -> int:
    """The Digest's count; a last sentence without its full stop is one too."""
    text = text.strip()
    return sentences(text if text.endswith((".", "!", "?")) else f"{text}.")
