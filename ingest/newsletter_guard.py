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
import json
import math
import re
import unicodedata
from collections.abc import Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal, NamedTuple, Protocol, TypeVar

import httpx

from ingest.digest_facts import item_id
from ingest.digest_guard import (NUMBER, Token, Verdict, number_ok, public_lines, read_execution, sentences, tokens,
                                 write_feedback)
from ingest.newsletter_sources import Reading, SourcesRead, Story

__all__ = ["NUMBER", "Token", "Verdict", "number_ok", "public_lines", "read_execution", "sentences", "tokens",
           "write_feedback", "FORMAT_RULES", "IssueVerdict", "Kind", "Pointer", "StoredItem", "Written", "WrittenItem",
           "Filled", "Judgement", "PRESS_RELEASE", "check", "filled", "judge", "one_line", "sources_by_id"]

PRESS_RELEASE = "From the press release"
COPIED_WORDS = 12  # a run of this many words of the source is a copy
# The spec sets no length. These are far above any issue (its longest fixture: three sentences of 25 words) and are
# there so that no rule is run on a text without an end.
MAX_TEXT = 1_500  # characters of a summary, a "Why it matters" or a sentence of "In short"
MAX_FIELD = 2_000  # characters of an id or a link
MAX_LIST = 30  # entries of a list
MAX_DETAIL = 300  # characters of one problem
MAX_REASON = 4_000  # as the Digest's
MAX_STORED = 200_000  # characters of a refused answer that is kept
FORMAT_RULES = frozenset({"sentences", "copied words", "why it matters"})  # every other rule refuses the issue


class IssueVerdict(Verdict):
    """The Digest's verdict with the newsletter's split between hard rules and format rules."""

    def fail(self, rule: str, detail: str) -> None:
        super().fail(rule, _storable(detail[:MAX_DETAIL]))

    @property
    def rejects(self) -> bool:
        return any(rule not in FORMAT_RULES for rule in self.rules)


def _storable(value: Any) -> Any:
    """The value without what PostgreSQL refuses in a text or in jsonb: zero characters, halves of a pair, NaN."""
    if isinstance(value, str):
        return value.replace("\0", "\ufffd").encode("utf-8", "replace").decode("utf-8")
    if isinstance(value, dict):
        return {_storable(str(k)): _storable(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_storable(v) for v in value]
    if value is None or isinstance(value, (bool, int)) or isinstance(value, float) and math.isfinite(value):
        return value
    return str(value)


# ── characters ─────────────────────────────────────────────────────────────────────────────────────────────────────
_PLAIN = frozenset("0123456789 .,;:!?'\"()-/&%+§°‘’“”–—−")  # besides letters and currency signs
_LETTERS = {"ı": "i", "ł": "l", "Ł": "L", "ø": "o", "Ø": "O", "đ": "d", "Đ": "D"}  # a base letter that has no parts
_OTHER_LETTERS = frozenset("ßæÆœŒðÐþÞ")
_NOT_SHOWN = frozenset("\u115f\u1160\u3164")  # letters that show nothing; the others are marks and controls
_DASHES = {"\u2010": "-", "\u2011": "-", "\u2012": "–", "\u2212": "−"}


def _base(c: str) -> str:
    """The character as a reader takes it: wide and ornamental forms plain, marks and unseen characters away."""
    if c.isspace():
        return " "
    if c.isdecimal():
        return str(unicodedata.decimal(c))
    if c.isnumeric():
        return f" {c} "  # "½", and the "¹" of a footnote: no part of the number next to it
    parts = unicodedata.normalize("NFKD", _DASHES.get(c, c))
    return "".join(_LETTERS.get(p, p) for p in parts if unicodedata.category(p)[0] not in "MC" and p not in _NOT_SHOWN)


def _shown(text: str) -> str:
    """The text as every rule compares it, a source's and the writer's alike: base letters, single spaces, its lines."""
    lines = ("".join(c if " " <= c <= "~" else _base(c) for c in line) for line in text.splitlines())
    return "\n".join(" ".join(line.split()) for line in lines)


def _is_plain(c: str) -> bool:
    if c in _PLAIN or c in _OTHER_LETTERS or unicodedata.category(c) == "Sc":
        return unicodedata.normalize("NFKC", c) == c
    base = _base(c)
    return c.isalpha() and len(base) == 1 and base.isascii() and unicodedata.normalize("NFKC", c) == c


def one_line(text: Any) -> bool:
    """A text of plain characters with single spaces. Whatever could be shown in another way than the rules read it — an
    unseen mark, a letter of another script, a wide digit, markup — is not one."""
    return (isinstance(text, str) and len(text) <= MAX_TEXT and bool(text.strip()) and "  " not in text
            and all(map(_is_plain, text)))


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
# "may" and "march" are ordinary words too: in lower case they are months only next to a year or
# at the end of a clause
_MONTH = (r"(?:(?:January|February|(?-i:March|MARCH|May|MAY)|(?:march|may)(?=(?:\s+\d{1,2})?,?\s+(?:(?:of|in)\s+)?\d{4}\b|\s*(?:[.,;:!?)]|$))|April|June|July"
          r"|August|September|October|November|December)(?!\w)"
          r"|(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)(?:\.|(?!\w)))")
_DAY = r"\d{1,2}(?:st|nd|rd|th)?\b(?![.,]\d|\s?%)"
_YEAR = r"\d{4}\b(?![.,]\d)"
_TO_YEAR = r"(?:,?\s+(?:(?:of|in)\s+(?:the\s+year\s+)?)?|[-/])"
_LINKS = r"(?:and|or|to|through|until|till)"
# What follows a further day that is no count: "December 15, 27 banks" is one day and one number
_DAY_ENDS = rf"(?:\s*(?:[,.;:!?)\"”]|$)|[/–-]\d|\s+(?:of\b|\d{{4}}\b|{_MONTH}))"
_NO_COUNT = (rf"(?=(?:the\s+)?\d{{1,2}}(?:st|nd|rd|th)?"
             rf"(?:{_DAY_ENDS}|\s+{_LINKS}\s+(?:the\s+)?\d{{1,2}}(?:st|nd|rd|th)?{_DAY_ENDS}))")


def _date_rule(after_a_link: str) -> re.Pattern[str]:
    more = rf"\s*(?:,\s*{_LINKS}\s+{after_a_link}|,\s*{_NO_COUNT}|[-–—/&]\s*{after_a_link}|{_LINKS}\s+{after_a_link})"
    days = rf"{_DAY}(?:{more}(?:the\s+)?{_DAY}){{0,30}}"  # "15 and 16", "15–16", "15, 16 and 17"
    return re.compile(
        rf"(?<![\w.,])(?P<iso>\d{{4}}(?P<sep0>[/.-])\d{{1,2}}(?P=sep0)\d{{1,2}})(?!\d)"
        rf"|(?<![\w.,/])(?P<month_year>\d{{1,2}}/\d{{4}})(?!\d)"
        rf"|(?<![\w.,/])(?P<figures>\d{{1,2}}(?P<sep>[/.-])\d{{1,2}}(?P=sep)\d{{4}})(?!\d)"
        rf"|(?<![\w.,])(?P<days1>{days})(?:\s+(?:of\s+)?|[-/])(?P<month1>{_MONTH})(?:{_TO_YEAR}(?P<year1>{_YEAR}))?"
        rf"|\b(?P<month2>{_MONTH})(?:\s*(?:the\s+)?|[-/])(?P<days2>{days})(?:{_TO_YEAR}(?P<year2>{_YEAR}))?"
        rf"|\b(?P<month3>{_MONTH})(?:{_TO_YEAR}(?P<year3>{_YEAR}))?",
        re.IGNORECASE)


# A figure that may be a day or a count ("December 15 and 27 banks") is a day to check where the writer says it, and
# no known day where the source does.
_WRITERS_DATE, _SOURCES_DATE = _date_rule(""), _date_rule(_NO_COUNT)
_IN = re.compile(r"\b(?:in|during)\s\Z", re.IGNORECASE)
# "May the bank …": the one capitalised month that is no month
_MAY_OPENS = re.compile(r"(?:^|[.!?][\"'”’)]*\s)(?=May (?:the|a|an|it|they|we|he|she|this|that|these|those|all)\b)")


def _dates(text: str, rule: re.Pattern[str] = _WRITERS_DATE) -> Iterator[tuple[re.Match[str], list[Day]]]:
    """Every date written in the text, with the days it may mean: one for each day it names; for figures that can be
    read in two orders ("5/12/2026"), both; none for figures that are no date."""
    opens = {m.end() for m in _MAY_OPENS.finditer(text)}
    for m in rule.finditer(text):
        if m["iso"]:
            year, month, day = map(int, m["iso"].split(m["sep0"]))
            yield m, [Day(year, month, day)]
        elif m["month_year"]:
            month, year = map(int, m["month_year"].split("/"))
            yield m, [Day(year, month, None)]
        elif m["figures"]:
            first, second, year = map(int, m["figures"].split(m["sep"]))
            yield m, sorted({Day(year, month, day) for day, month in ((first, second), (second, first)) if month <= 12})
        else:
            written = m["month1"] or m["month2"] or m["month3"]
            days = m["days1"] or m["days2"]
            year = m["year1"] or m["year2"] or m["year3"]
            if not days and not year and (written in ("mar", "may", "march") or m.start() in opens):
                continue
            month = _MONTHS.index(written[:3].lower()) + 1
            numbers = [int(n) for n in re.findall(r"\d+", days)] if days else [None]
            if rule is _SOURCES_DATE and m["days2"] and not year and _IN.search(text[max(0, m.start() - 8):m.start()]):
                numbers = [None]  # "In December 27 banks replied"
            yield m, [Day(int(year) if year else None, month, n) for n in numbers]


# ── numbers ────────────────────────────────────────────────────────────────────────────────────────────────────────
_MONEY = r"(?:(?:US|EUR|USD|GBP|CHF|euros?|dollars?|pounds?)\b)?\s?[$€£]?"
_MEASURE = re.compile(rf"[\s(\"'“‘-]{{0,3}}(?:{_MONEY}\s?)"
                      r"(%|(?:bps?|k|pp|dozens?|hundreds?|thousands?|millions?|billions?|trillions?|mio|mln|mn|m|bln|bn|b|trn|tn)\b)", re.IGNORECASE)
_SCALES = {"mio": "million", "mln": "million", "mn": "million", "m": "million", "bln": "billion", "bn": "billion",
           "b": "billion", "trn": "trillion", "tn": "trillion"}
_RANGE = re.compile(rf"\s?(?:[-–—]|to)\s?(?:{_MONEY}\s?)", re.IGNORECASE)  # "1.5–2.0 billion": the word is said once
_A_YEAR = re.compile(r"[+-]?(?:19|20)\d\d")  # "by 2028 to 14.35%" is no range
_SIZES = frozenset(("k", "dozen", "hundred", "thousand", "million", "billion", "trillion"))
_ORDINAL = re.compile(r"(?:st|nd|rd|th|s)\b", re.IGNORECASE)
# "27 000" and "27'000", on one line, are "27,000"
_GROUPS = re.compile(r"(?:(?<![\w.,])|(?<=EUR)|(?<=USD)|(?<=GBP)|(?<=CHF))\d{1,3}(?:[ '’]\d{3})+(?!\d)")


def _same_units(text: str) -> str:
    """The units of the Digest's number reading, for the words an institution writes instead, and one kind of minus."""
    text = _GROUPS.sub(lambda m: re.sub("[ '’]", ",", m[0]), text)
    for words, unit in ((r"(?:per\s?cent(?:age)?|%)[\s-]points?|ppts?", " pp"), (r"basis[\s-]points?", " bp"),
                        (r"per\s?cent|pct", "%")):
        text = re.sub(rf"[\s-]?(?<![A-Za-z])(?:{words})\b", unit, text, flags=re.IGNORECASE)
    text = re.sub(r"\b(?:minus|negative)\s(?=[.,]?\d)", "-", text, flags=re.IGNORECASE)
    return re.sub(r"(?<![\w.,%)])[–—](?=[.,]?\d)", "-", text)


def _measure(text: str, end: int) -> str:
    """What a number that ends there counts: a unit, a word that scales it ("billion"), or ""."""
    m = _MEASURE.match(text, end)
    word = m[1].lower() if m else ""
    return _SCALES.get(word, word.rstrip("s"))


def _figures(text: str) -> list[tuple[re.Match[str], Token, str]]:
    """Every number as the Digest reads it, with what it counts. A range says it once, for both its figures."""
    found: list[tuple[re.Match[str], Token, str]] = []
    after: tuple[int, str] = (-1, "")  # where the next figure starts, and what it counts
    for m in reversed(list(NUMBER.finditer(text))):
        token = tokens(m[0])[0]
        measure = token.unit or _measure(text, m.end())
        between = _RANGE.match(text, m.end())
        if not measure and between and between.end() == after[0] and not _A_YEAR.fullmatch(m[0]):
            measure = after[1]
            if measure in ("%", "bp", "k"):  # the units the Digest's reading knows
                token = Token(token.sign, token.digits, measure)
        found.append((m, token, measure))
        after = (m.start(), measure)
    return found[::-1]


def _counts_the_same(measure: str, in_source: Iterable[str]) -> bool:
    """`in_source` is what the source counts with the same digits: "2.3 billion" is neither "2.3 million" nor "2.3",
    and "2.3" is not "2.3 billion". Another unit may be left out, as in the Digest."""
    return measure in in_source if measure else not _SIZES.issuperset(in_source)


def _blank(text: str, spans: Iterable[tuple[int, int]]) -> str:
    for start, end in spans:
        text = text[:start] + " " * (end - start) + text[end:]
    return text


class _Source:
    """What one item's sentences may say: the numbers and dates of the texts given to the writer, and its stored date."""

    def __init__(self, reading: Reading[Any]) -> None:
        self._texts = [_same_units(_shown(t)) for t in (reading.page_text, reading.document_text) if t]
        self._numbers: set[Token] = set()
        self._measures: dict[str, set[str]] = {}  # digits → what they count
        for text in self._texts:
            for _, token, measure in _figures(text):
                self._numbers.add(token)
                self._measures.setdefault(token.digits, set()).add(measure)
        # figures that can be read in two orders name no certain day
        self._days = {day for text in self._texts for m, days in _dates(text, _SOURCES_DATE)
                      if not m["month_year"] and (not m["figures"] or len(days) == 1)
                      for day in days}
        self._days.add(Day(*reading.candidate.published_at.astimezone(dt.UTC).timetuple()[:3]))
        self._words = [f" {' '.join(_words(text))} " for text in self._texts]

    def has_date(self, m: re.Match[str], days: list[Day]) -> bool:
        if (m["figures"] or m["month_year"]) and self.has_word(m[0]):
            return True
        return bool(days) and all(day.stands_in(self._days) for day in days)

    def has_number(self, token: Token, measure: str) -> bool:
        return number_ok(token, self._numbers) and _counts_the_same(measure, self._measures[token.digits])

    def has_word(self, word: str, measure: str = "") -> bool:
        """A word with a figure in it that the number reading leaves out, and what the figure counts."""
        rule = re.compile(rf"(?<!\w)(?<!\d[.,]){re.escape(word)}(?!\d|[.,]\d)", re.IGNORECASE)
        found = [(_measure(text, m.end()), text[m.end():m.end() + 1]) for text in self._texts for m in rule.finditer(text)]
        found = [measure for measure, after in found if measure or not (after.isalnum() or after == "_")]
        return bool(found) and _counts_the_same(measure, found)

    def copied(self, text: str) -> bool:
        words = _words(text)
        runs = (f" {' '.join(words[i:i + COPIED_WORDS])} " for i in range(len(words) - COPIED_WORDS + 1))
        return any(run in source for run in runs for source in self._words)


def _words(text: str) -> list[str]:
    return re.findall(r"[^\W_]+(?:[-'.,][^\W_]+)*", text.replace("’", "'").lower())


# ── one text ───────────────────────────────────────────────────────────────────────────────────────────────────────
# The rules on a text of the writer hold because of what `one_line` lets through: nothing else reaches them.
# A colon or a full stop with a word right behind it ("data:x", "evil.test"; "U.S." and "10:30" are neither), or "//"
_ADDRESS = re.compile(r"[^\W\d]:(?=[^\s\"'”’)])|//|\b(?:java|vb)script\b|[^\s.]\.[^\W\d_]{2,}", re.IGNORECASE)


def _check_text(v: IssueVerdict, where: str, text: str, source: _Source) -> None:
    text = _same_units(_shown(text))
    if _ADDRESS.search(text):
        v.fail("address in a sentence", f"{where}: holds a web address")
    if source.copied(text):
        v.fail("copied words", f"{where}: {COPIED_WORDS} or more words in a row are the source's own")
        v.counts.append(f"{where}: a run of {COPIED_WORDS} or more copied words")
    dates = list(_dates(text))
    for m, days in dates:
        if not source.has_date(m, days):
            v.fail("dates", f"{where}: {m[0]!r} is neither in the item's source nor its stored date")
    text = _blank(text, (m.span() for m, _ in dates))
    figures = _figures(text)
    for m, token, measure in figures:
        if not source.has_number(token, measure):
            v.fail("numbers", f"{where}: {m[0] + text[m.end():m.end() + 12]!r} is not a number in the item's source")
        glued = re.match(r"[^\W\d_]\w*", text[m.end():])
        if glued and not measure and not _ORDINAL.match(glued[0]) and not source.has_word(m[0].lstrip("+-−") + glued[0]):
            v.fail("numbers", f"{where}: {m[0] + glued[0]!r} is not in the item's source")
    # a digit the number reading leaves out (".5", "CRR3", "EUR2.3bn") is part of a word, and that word must be the source's
    left = _blank(text, (m.span() for m, _, _ in figures))
    for m in re.finditer(r"[\w.,]+", text):
        if not any(c.isnumeric() for c in left[m.start():m.end()]):
            continue
        word = re.sub(r"^[.,]+(?![.,]?\d)|[.,]+$", "", m[0])
        end = text.index(word, m.start()) + len(word)
        scaled = re.fullmatch(r"(.*\d)([A-Za-z]+)", word)
        if scaled and _measure(text, end - len(scaled[2])):
            word, end = scaled[1], end - len(scaled[2])
        if not source.has_word(word, _measure(text, end)):
            v.fail("numbers", f"{where}: {word!r} is not in the item's source")


# ── one answer ─────────────────────────────────────────────────────────────────────────────────────────────────────
def _was_read(reading: Reading[Any], rests_on: str) -> bool:
    return bool({"page": reading.page_text, "document": reading.document_text}.get(rests_on))


def _on_site(link: str, address: str) -> bool:
    """The address is on the link's own site, or on a part of it ("files.example.org" for "www.example.org")."""
    url = httpx.URL(address)
    site, host = httpx.URL(link).host.removeprefix("www."), url.host
    return url.scheme == "https" and not url.userinfo and (host == site or host.endswith(f".{site}"))


def _check_origin(v: IssueVerdict, item: WrittenItem, reading: Reading[Any]) -> None:
    """The text the item says it rests on was read, and its link is one the job knows for it."""
    if not _was_read(reading, item.rests_on):
        v.fail("source not read", f"{item.where}: rests on a {item.rests_on!r} that was not read for it")
    # a page can link anywhere, and what it links may be somebody else's insertion: only its own site counts
    links = {reading.candidate.link, *reading.candidate.links,
             *(link for link in reading.page_links if link == item.link and _on_site(reading.candidate.link, link))}
    if reading.document_text and reading.document_url:
        links.add(reading.document_url)
    if item.link not in links or not item.link.startswith("https://"):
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
    answer: Any  # of a refused one only what the database can hold; None when that is nothing
    verdict: IssueVerdict

    @property
    def reason(self) -> str | None:
        """What is stored with a refused issue. For the owner: it may quote the answer and is never printed."""
        return "; ".join(self.verdict.problems)[:MAX_REASON] if self.decision == "refused" else None


def _checked(answer: Any, sources: Mapping[str, Reading[C]], kind: Kind[W, C]) -> IssueVerdict:
    """The verdict; a fault of the guard itself is a refusal, for then nothing was checked."""
    try:
        return check(answer, sources, kind)
    except Exception as exc:  # noqa: BLE001 — its message could hold a word of a source, so only its kind is kept
        v = IssueVerdict()
        v.fail("guard fault", type(exc).__name__)
        return v


def _to_keep(answer: Any) -> Any:
    try:
        kept = _storable(answer)
        return kept if len(json.dumps(kept, ensure_ascii=False)) <= MAX_STORED else None
    except (RecursionError, ValueError):
        return None


def judge(answers: Sequence[Any], sources: Mapping[str, Reading[C]], kind: Kind[W, C]) -> Judgement:
    """`answers` holds the writer's first answer, and the second one if the first got the retry. Only an answer whose
    sole faults are format faults gets it, and then the second answer is the one that counts."""
    if len(answers) not in (1, 2):
        raise ValueError("a run has one answer of the writer, or two")
    answer, verdict = answers[0], _checked(answers[0], sources, kind)
    if verdict.rank == 1:
        if len(answers) == 1:
            return Judgement("retry", answer, verdict)
        answer, verdict = answers[1], _checked(answers[1], sources, kind)
    return Judgement("refused", _to_keep(answer), verdict) if verdict.rejects else Judgement("good", answer, verdict)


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
