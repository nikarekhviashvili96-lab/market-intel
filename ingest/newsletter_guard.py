"""The guard of every kind of issue (SPEC-0019 REQ-1910; ADR-0110): an item is checked against its own source text —
exactly the text the writer was given for it — and a kind adds its own rules as a plug-in (`Kind`).

- The parts shared with the Digest are the Digest's own, imported as they are: how a number is read and compared, how
  Claude's answer file is read, the verdict, the counts-only public lines and the feedback file. There is one copy.
- Hard rules refuse the issue; whatever cannot be checked is refused too. A format fault (`FORMAT_RULES`) does not.
- `Verdict.problems` may quote the answer: they are for the owner's storage and the writer's feedback file. Only rule
  names and `Verdict.counts` may be printed, and they never hold a word of a source or of the answer.

Known limits (SPEC-0019 §8): a number written in words is not seen, and a figure or date that an injected line puts
into the item's own source passes.
"""

from __future__ import annotations

import datetime as dt
import re
import unicodedata
from collections.abc import Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal, NamedTuple, Protocol, TypeVar

from ingest.digest_facts import item_id
from ingest.digest_guard import (NUMBER, Token, Verdict, number_ok, public_lines, read_execution, sentences, tokens,
                                 write_feedback)
from ingest.newsletter_sources import Reading, SourcesRead, Story

__all__ = ["NUMBER", "Token", "Verdict", "number_ok", "public_lines", "read_execution", "sentences", "tokens",
           "write_feedback", "FORMAT_RULES", "IssueVerdict", "Kind", "Pointer", "StoredItem", "Written", "WrittenItem",
           "Filled", "Judgement", "PRESS_RELEASE", "check", "filled", "judge", "one_line", "sources_by_id"]

PRESS_RELEASE = "From the press release"
COPIED_WORDS = 12  # a run of this many words of the source is a copy
FORMAT_RULES = frozenset({"sentences", "copied words", "why it matters"})  # every other rule refuses the issue


class IssueVerdict(Verdict):
    """The Digest's verdict with the newsletter's split between hard rules and format rules."""

    @property
    def rejects(self) -> bool:
        return any(rule not in FORMAT_RULES for rule in self.rules)


# ── what is checked ────────────────────────────────────────────────────────────────────────────────────────────────
class StoredItem(Story, Protocol):
    """What the guard needs of a candidate (ingest.newsletter_select.Candidate has it)."""

    @property
    def links(self) -> tuple[str, ...]: ...
    @property
    def published_at(self) -> dt.datetime: ...


C = TypeVar("C", bound=StoredItem)


def sources_by_id(read: SourcesRead[C]) -> dict[str, Reading[C]]:
    """The read candidates — the only ones an item may be written from — by the id the writer is given for each."""
    found = {item_id("c", r.candidate.link): r for r in read.read if r.was_read}
    if len(found) != len(read.read):
        raise ValueError("two read candidates with one id, or one that was not read")
    return found


@dataclass(frozen=True)
class WrittenItem:
    where: str  # its place in the answer ("item 3"), for the log: never a word of the answer
    id: str
    rests_on: str  # "page" or "document"
    link: str
    summary: str
    why: str | None  # None when the line is missing


@dataclass(frozen=True)
class Pointer:
    """A sentence that stands outside the items and points to one of them."""

    where: str
    id: str
    text: str


@dataclass(frozen=True)
class Written:
    """A writer's answer, read out of its JSON by the kind."""

    items: tuple[WrittenItem, ...]
    in_short: tuple[Pointer, ...]


W = TypeVar("W", bound=Written)


class Kind(Protocol[W, C]):
    """A kind's own rules."""

    def parse(self, v: IssueVerdict, answer: Any) -> W | None:
        """The answer in its typed form; None, with the reason in `v`, when its shape is broken."""

    def check(self, v: IssueVerdict, issue: W, sources: Mapping[str, Reading[C]]) -> None:
        """The kind's own rules on an answer whose shape holds. Ids may still be unknown."""


# ── dates ──────────────────────────────────────────────────────────────────────────────────────────────────────────
class Day(NamedTuple):
    """A date as far as it is written: "15 December" has no year, "December 2026" no day."""

    year: int | None
    month: int
    day: int | None

    def stands_in(self, known: Iterable[Day]) -> bool:
        """Some known date says all that this one says."""
        return any(self.month == k.month and self.year in (None, k.year) and self.day in (None, k.day) for k in known)


_MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
# "may" and "march" are ordinary words too: in lower case they are months only before a year
_MONTH = (r"(?:(?:January|February|(?-i:March|MARCH|May|MAY)|(?:march|may)(?=(?:\s+\d{1,2})?,?\s+\d{4}\b)|April|June|July"
          r"|August|September|October|November|December)(?!\w)"
          r"|(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)(?:\.|(?!\w)))")
_DAY = r"\d{1,2}(?:st|nd|rd|th)?\b(?![.,]\d|\s?%)"
_DAYS = rf"{_DAY}(?:\s*(?:[-–—/&]|and|to)\s*{_DAY}){{0,4}}"  # "15 and 16", "15–16"
_YEAR = r"\d{4}\b(?![.,]\d)"
_DATE = re.compile(
    rf"(?<![\w.,])(?P<iso>\d{{4}}-\d{{1,2}}-\d{{1,2}})(?!\d)"
    rf"|(?<![\w.,/])(?P<figures>\d{{1,2}}(?P<sep>[/.-])\d{{1,2}}(?P=sep)\d{{4}})(?!\d)"
    rf"|(?<![\w.,])(?P<days1>{_DAYS})\s+(?:of\s+)?(?P<month1>{_MONTH})(?:,?\s+(?P<year1>{_YEAR}))?"
    rf"|\b(?P<month2>{_MONTH})\s*(?P<days2>{_DAYS})(?:,?\s+(?P<year2>{_YEAR}))?"
    rf"|\b(?P<month3>{_MONTH})(?:,?\s+(?P<year3>{_YEAR}))?",
    re.IGNORECASE,
)


def _dates(text: str) -> Iterator[tuple[re.Match[str], list[Day]]]:
    """Every date written in the text, with the days it may mean: one for each day it names; for figures that can be
    read in two orders ("5/12/2026"), both; none for figures that are no date."""
    for m in _DATE.finditer(text):
        if m["iso"]:
            year, month, day = map(int, m["iso"].split("-"))
            yield m, [Day(year, month, day)]
        elif m["figures"]:
            first, second, year = map(int, m["figures"].split(m["sep"]))
            yield m, sorted({Day(year, month, day) for day, month in ((first, second), (second, first)) if month <= 12})
        else:
            written = m["month1"] or m["month2"] or m["month3"]
            days = m["days1"] or m["days2"]
            year = m["year1"] or m["year2"] or m["year3"]
            if not days and not year and written.lower() in ("may", "march", "mar") and not _AFTER_IN.search(text[:m.start()]):
                continue  # no month's name: "May the bank …"
            month = _MONTHS.index(written[:3].lower()) + 1
            numbers = [int(n) for n in re.findall(r"\d+", days)] if days else [None]
            yield m, [Day(int(year) if year else None, month, n) for n in numbers]


_AFTER_IN = re.compile(r"\b(?:in|since|by|from|until|during|of|to|last|early|late|mid)[\s-]$", re.IGNORECASE)


# ── numbers ────────────────────────────────────────────────────────────────────────────────────────────────────────
_SCALE = re.compile(r"[\s-]?(thousand|million|billion|trillion|mn|bn|tn|m|b)\b", re.IGNORECASE)
_SCALES = {"mn": "million", "m": "million", "bn": "billion", "b": "billion", "tn": "trillion"}


def _same_units(text: str) -> str:
    """The units of the Digest's number reading, for the words an institution writes instead."""
    text = re.sub(r"\s?\bper\s?cent\b", "%", text, flags=re.IGNORECASE)
    return re.sub(r"\bbasis\spoints?\b", "bp", text, flags=re.IGNORECASE)


def _figures(text: str) -> Iterator[tuple[re.Match[str], Token, str]]:
    """Every number as the Digest reads it, with the word that scales it ("billion") or ""."""
    for m in NUMBER.finditer(text):
        scale = _SCALE.match(text, m.end())
        word = scale[1].lower() if scale else ""
        yield m, tokens(m[0])[0], _SCALES.get(word, word)


def _blank(text: str, spans: Iterable[tuple[int, int]]) -> str:
    for start, end in spans:
        text = text[:start] + " " * (end - start) + text[end:]
    return text


class _Source:
    """What one item's sentences may say: the numbers and dates of the texts given to the writer, and its stored date."""

    def __init__(self, reading: Reading[Any]) -> None:
        self._texts = [_same_units(t) for t in (reading.page_text, reading.document_text) if t]
        figures = [(token, scale) for text in self._texts for _, token, scale in _figures(text)]
        self._numbers = {token for token, _ in figures}
        self._scaled = {(token.digits, scale) for token, scale in figures if not token.unit}
        # figures that can be read in two orders name no certain day
        self._days = {day for text in self._texts for m, days in _dates(text) if not m["figures"] or len(days) == 1
                      for day in days}
        self._days.add(Day(*reading.candidate.published_at.astimezone(dt.UTC).timetuple()[:3]))
        self._words = [f" {' '.join(_words(text))} " for text in self._texts]

    def has_date(self, m: re.Match[str], days: list[Day]) -> bool:
        if m["figures"] and self.has_word(m[0]):
            return True
        return bool(days) and all(day.stands_in(self._days) for day in days)

    def has_number(self, token: Token, scale: str) -> bool:
        """The same digits — and not "2.3 billion" where the source says "2.3 million"."""
        return number_ok(token, self._numbers) and (
            not scale or bool({(token.digits, scale), (token.digits, "")} & self._scaled))

    def has_word(self, word: str) -> bool:
        rule = re.compile(rf"(?<!\w)(?<!\d[.,]){re.escape(word)}(?!\w|[.,]\d)", re.IGNORECASE)
        return any(rule.search(text) for text in self._texts)

    def copied(self, text: str) -> bool:
        words = _words(text)
        runs = (f" {' '.join(words[i:i + COPIED_WORDS])} " for i in range(len(words) - COPIED_WORDS + 1))
        return any(run in source for run in runs for source in self._words)


def _words(text: str) -> list[str]:
    return re.findall(r"[^\W_]+(?:[-'.,][^\W_]+)*", _same_units(text).replace("’", "'").lower())


# ── one text ───────────────────────────────────────────────────────────────────────────────────────────────────────
# "https://…", "www.…" and a bare "name.tld": "U.S." and "2.3bn" are none
_ADDRESS = re.compile(r"\w://|\bwww\.|(?<![\w.])(?:[^\W_][\w-]*\.)+[^\W\d_]{2,}(?!\w)", re.IGNORECASE)


def one_line(text: Any) -> bool:
    """A text with something in it, on one line, with no character a reader would not see."""
    return (isinstance(text, str) and bool(text.strip())
            and not any(unicodedata.category(c) in ("Cc", "Cf", "Cs", "Co", "Cn", "Zl", "Zp") for c in text))


def _check_text(v: IssueVerdict, where: str, text: str, source: _Source) -> None:
    if _ADDRESS.search(text):
        v.fail("address in a sentence", f"{where}: holds a web address")
    if source.copied(text):
        v.fail("copied words", f"{where}: {COPIED_WORDS} or more words in a row are the source's own")
        v.counts.append(f"{where}: a run of {COPIED_WORDS} or more copied words")
    text = _same_units(text)
    dates = list(_dates(text))
    for m, days in dates:
        if not source.has_date(m, days):
            v.fail("dates", f"{where}: {m[0]!r} is neither in the item's source nor its stored date")
    text = _blank(text, (m.span() for m, _ in dates))
    figures = list(_figures(text))
    for m, token, scale in figures:
        if not source.has_number(token, scale):
            v.fail("numbers", f"{where}: {' '.join((m[0], scale)).strip()!r} is not a number in the item's source")
    # a digit the number reading leaves out ("CRR3", "EUR2.3") is part of a word, and that word must be the source's
    left = _blank(text, (m.span() for m, _, _ in figures))
    for m in re.finditer(r"[\w.,]+", text):
        word = m[0].strip(".,")
        if any(c.isnumeric() for c in left[m.start():m.end()]) and not source.has_word(word):
            v.fail("numbers", f"{where}: {word!r} is not in the item's source")


# ── one answer ─────────────────────────────────────────────────────────────────────────────────────────────────────
def _was_read(reading: Reading[Any], rests_on: str) -> bool:
    return bool({"page": reading.page_text, "document": reading.document_text}.get(rests_on))


def _check_origin(v: IssueVerdict, item: WrittenItem, reading: Reading[Any]) -> None:
    """The text the item says it rests on was read, and its link is one the job knows for it."""
    if not _was_read(reading, item.rests_on):
        v.fail("source not read", f"{item.where}: rests on a {item.rests_on!r} that was not read for it")
    links = {reading.candidate.link, *reading.candidate.links, *reading.page_links}
    if reading.document_text and reading.document_url:
        links.add(reading.document_url)
    if item.link not in links:
        v.fail("links", f"{item.where}: {item.link!r} is not a link of this item")


def check(answer: Any, sources: Mapping[str, Reading[C]], kind: Kind[W, C]) -> IssueVerdict:
    """The verdict on one answer of the writer; `sources` are the read candidates (sources_by_id)."""
    v = IssueVerdict()
    if answer is None:
        v.fail("answer", "no structured answer in Claude's output")
        return v
    issue = kind.parse(v, answer)
    if issue is None or v.rejects:
        if not v.rejects:
            v.fail("shape", "the answer could not be read")
        return v
    given = {id_: _Source(reading) for id_, reading in sources.items()}
    in_issue: set[str] = set()
    for item in issue.items:
        if item.id in in_issue:
            v.fail("candidates", f"{item.where}: {item.id!r} is in the issue twice")
        in_issue.add(item.id)
        if item.id not in sources:
            v.fail("candidates", f"{item.where}: {item.id!r} is not a read candidate")
            continue
        _check_origin(v, item, sources[item.id])
        _check_text(v, item.where, item.summary, given[item.id])
        if item.why is None:
            v.fail("why it matters", f"{item.where}: the line is missing")
            v.counts.append(f"{item.where}: no line")
        else:
            _check_text(v, f"{item.where}, why it matters", item.why, given[item.id])
    for sentence in issue.in_short:
        if sentence.id not in sources or sentence.id not in in_issue:
            v.fail("candidates", f"{sentence.where}: points to {sentence.id!r}, which is not an item of the issue")
        else:
            _check_text(v, sentence.where, sentence.text, given[sentence.id])
    kind.check(v, issue, sources)
    return v


# ── one run ────────────────────────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Judgement:
    """What the run does now. "good": store `answer` as a draft, `verdict.rules` being its format warnings; "refused":
    store it as refused with `verdict.problems` as the reason, and fail; "retry": give the writer the list, once."""

    decision: Literal["good", "retry", "refused"]
    answer: Any
    verdict: IssueVerdict


def judge(answers: Sequence[Any], sources: Mapping[str, Reading[C]], kind: Kind[W, C]) -> Judgement:
    """`answers` holds the writer's first answer, and the second one if the first got the retry. Only an answer whose
    sole faults are format faults gets it, and then the second answer is the one that counts."""
    if len(answers) not in (1, 2):
        raise ValueError("a run has one answer of the writer, or two")
    answer, verdict = answers[0], check(answers[0], sources, kind)
    if verdict.rank == 1:
        if len(answers) == 1:
            return Judgement("retry", answer, verdict)
        answer, verdict = answers[1], check(answers[1], sources, kind)
    return Judgement("refused" if verdict.rejects else "good", answer, verdict)


# ── what code puts on an item ──────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Filled:
    """The fields of an item that never come from the writer (REQ-1910, REQ-1911)."""

    institution: str
    date: dt.date
    title: str
    link: str  # what the title links to
    mark: str | None  # PRESS_RELEASE, or None


def filled(reading: Reading[C], rests_on: str) -> Filled:
    """The fields of an item that passed the guard. The mark: its page links a document, and the sentences rest on the
    page alone."""
    if not _was_read(reading, rests_on):
        raise ValueError("an item cannot rest on a source that was not read")
    story = reading.candidate
    link = reading.document_url if rests_on == "document" and reading.document_url else story.link
    linked = any(record.source == "document" for record in reading.records)
    return Filled(story.publisher, story.published_at.astimezone(dt.UTC).date(), story.title, link,
                  PRESS_RELEASE if linked and rests_on == "page" else None)
