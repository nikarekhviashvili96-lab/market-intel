"""The check of a Research report before anything is stored (ADR-0116 §5, ADR-0117 §5; SPEC-0025 REQ-2505, REQ-2506,
REQ-2515): the sessions' answers against the record the reader kept of what was really read.

- `check_reading` reads the answers of the reading sessions, `check_conclusions` the editor's, `check_georgian` the
  Georgian pass's; `body` puts the checked report into the form the page renders. The review stands between the first
  two (ingest/research/review.py). `store` runs the same functions again on the same input.
- A bad statement costs that statement, not the report (the owner's order of 2026-12-28; PLAN-0016, deviations): it is
  left out, counted, and kept with the rule it broke in a list of its own (`Report.left_out`), which neither the
  reviewer nor the editor is given. So too a statement whose quotation does not stand in what was read, that names a
  document not read for it, or that holds markup or a web address; and a sentence of the conclusions.
- Counted apart, and no part of the limit: a table field that becomes "could not be established" while its statement
  stays, a line of "not found", a link to a document that was not read.
- `Refused` ends the report with one reason of the fixed list (form.REFUSALS): an answer that is missing or has not the
  agreed form, or more than half of the statements left out.
- `Refused.detail`, `Report.problems` and `Report.rules` name places and rules, never a word of a page or of an answer.

What it does not prove: that a document supports a sentence, that a translation is right, that the search was complete.
"""

from __future__ import annotations

import copy
from bisect import bisect_left, bisect_right
from collections import Counter
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from itertools import accumulate, islice
from typing import Any

from ingest.research import form
from ingest.research import text as t

GOOD_PRACTICE = "good-practice"  # the "standard" without a stored list: the model chooses the requirements
# "company": a figure of a bank read on that bank's own site (fields.is_own_site); a document's own label is never that. It
# ranks with the press: the name of a site makes no figure better than another one's
_RANK = {"official": 0, "international": 1, "company": 2, "press": 2}
# the fixed sentences the page puts at a statement or under the title; every other sentence is written into the body whole
PAGE_TEXTS = ("none_stated", "not_original", "ai_translation", "press_only", "chosen_by_ai", "method")
TABLE_QUOTE = "quote from a table that could not be read"  # the rule's fixed word in `Report.problems`
# The other rules by which a whole statement is left out; form.RULES holds each in plain words for the page.
QUOTE_NOT_READ, DOCUMENT_NOT_READ, PLAIN_TEXT = "quotation not read", "document not read", "plain text"
EXCLUSIVE, NO_FIGURE, NO_LAW = "exclusive wording", "no figure", "no passage of the law"  # the owner's order of 2026-12-29
RANK, NOT_LATIN, NOT_SERVED, POINTS = "a word for a rank", "not in Latin letters", "serves no question", "points to what was cut"
OTHER_QUESTION = "question of another session"  # of a statement that follows a research plan (findings.py)
OTHER_NAME, PRESS_NOT_SAID, TABLE_SHAPE = "names", "press not said", "table shape"  # of the editor's text (report.py)
ANSWER_SHAPE, CHECK_STOPPED = "shape of an answer", "check stopped"  # of one statement: its own form, or a fault of ours
# What a fault of our own code raises when it meets something nobody thought of: what it was checking is not accepted
FAULTS = (LookupError, TypeError, ValueError, AttributeError, ArithmeticError, RecursionError, StopIteration)
BASIS, LENGTH, NOT_GEORGIAN = "basis of a conclusion", "length of the conclusions", "not Georgian"
# Refused addresses a report names; the rest are counted. A refusal by terms or by robots rules already read costs no
# request, so no limit of the reader bounds their number; and the page shows 100 sentences of a part.
MAX_REFUSED = 50
MOST_PLACES = 20  # of one quotation that are judged
MAX_LEFT_OUT_QUOTE = 800  # characters kept of a quotation in the list "Left out by the check"
_OPTIONAL = {"p4": ("article",), "p5": ("article",), "c2": ("article",)}


class Refused(Exception):
    """No report: `reason` is a code of form.REFUSALS. `report`: what was counted until then, when statements were."""

    def __init__(self, reason: str, detail: str = "", report: Report | None = None) -> None:
        super().__init__(f"{reason}: {detail}" if detail else reason)
        self.reason, self.detail, self.report = reason, detail, report


# ── what the reader kept ───────────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Document:
    number: int
    address: str  # the one that answered
    title: str
    label: str  # "official", "international" or "press": set by code from the host that answered, never by the model
    length: int  # characters of its text
    language: str | None = None  # as the document states it
    refused: str | None = None  # the official address that refused, when this one was read instead of it
    # [from, to) of its text: the stretches of a PDF that are a table nobody can vouch for (extract.table_stretches)
    tables: Sequence[tuple[int, int]] = ()


@dataclass(frozen=True)
class Part:
    """A piece of a document's text handed to a session."""

    session: str
    document: int
    start: int
    text: str
    # the reader saw that the edge falls between two words (text.whole_at); else the token at the edge is not trusted
    whole_start: bool = False
    whole_end: bool = False


@dataclass(frozen=True)
class Record:
    documents: Mapping[int, Document]
    parts: Sequence[Part]
    unreadable: Sequence[str] = ()  # what could not be read, as code names it
    refused: Sequence[str] = ()  # the addresses whose site refused: found, but not readable; at most MAX_REFUSED
    refused_more: int = 0  # how many more refused than are named
    refused_by: Mapping[str, Sequence[str]] = field(default_factory=dict)  # session → those of `refused` it had asked for
    refusal_numbers: Mapping[int, str] = field(default_factory=dict)  # a refusal's number, as a session was told it → its address of `refused`
    day: str | None = None  # the run's day, "2026-12-31": that of the document opened last


@dataclass(frozen=True)
class Request:
    mode: str  # "overview" or "comparison"
    language: str = "en"
    standards: tuple[str, ...] = ()
    requirements: Mapping[str, Sequence[Mapping[str, str]]] = field(default_factory=dict)  # standard → its {id, title}
    topic: str | None = None  # the subject as the form stores it ("resolution"); None for a topic in the owner's words

    def sessions(self) -> tuple[str, ...]:
        if self.mode == "overview":
            return form.OVERVIEW_READING
        return form.COMPARISON_READING[:3 * len(self.standards)]

    def standard(self, session: str) -> str:
        return self.standards[form.COMPARISON_READING.index(session) // 3]


@dataclass
class Report:
    request: Request
    statements: list[dict[str, Any]]
    links: list[int] = field(default_factory=list)
    not_found: list[str] = field(default_factory=list)
    conclusions: list[dict[str, Any]] = field(default_factory=list)
    total: int = 0  # statements given by the reading sessions
    failed: int = 0  # of them left out, each once however many rules it broke
    fields: int = 0  # table fields that became "could not be established" by the check; their statements stay
    lines: int = 0  # "not found" lines left out
    dropped_links: int = 0  # links to documents the session did not read
    sentences: int = 0  # sentences the editor gave
    sentences_out: int = 0  # of them left out
    problems: list[str] = field(default_factory=list)  # "s4: numbers"
    rules: Counter[str] = field(default_factory=Counter)  # rule → statements, sentences and fields that broke it
    left_out: list[dict[str, Any]] = field(default_factory=list)  # as given, with "rules": for the owner's eyes only
    removed: list[dict[str, Any]] = field(default_factory=list)  # by the review
    missing: list[dict[str, str]] = field(default_factory=list)  # topics the review missed: {"part", "topic"}
    main_states: dict[str, int] = field(default_factory=dict)  # of a research plan: gaps.STATES → how many main questions
    notice: dict[str, int] | None = None  # {"doubted", "given"} when the review doubted more than 1 in 4

    def note(self, where: str, rules: Sequence[str]) -> None:
        self.problems += [f"{where}: {rule}" for rule in dict.fromkeys(rules)]

    def fail(self, given: Mapping[str, Any], rules: Sequence[str]) -> None:
        """Leaves out a statement or a sentence of the conclusions, `given` as its session gave it, and keeps it apart."""
        rules = list(dict.fromkeys(rules))
        if given["id"].startswith("k"):
            self.sentences_out += 1
        else:
            self.failed += 1
        self.note(given["id"], rules)
        self.rules.update(rules)
        self.left_out.append({**_as_given(given), "rules": rules})

    def correct(self, where: str, rules: Sequence[str], fields: int) -> None:
        """Table fields that did not hold; the statement stays. One rule may empty several fields."""
        self.fields += fields
        self.note(where, rules)
        self.rules.update(rules)

    def hold_the_limit(self) -> None:
        """Half may fall, not more (the owner's order of 2026-12-28; before it, 1 in 10)."""
        if self.failed * 2 > self.total:
            raise Refused("too_many_failed", f"{self.failed} of {self.total}", self)


def _as_given(given: Mapping[str, Any]) -> dict[str, Any]:
    """What the list "Left out by the check" keeps of a statement or a sentence. Of one that holds markup, an address
    with its scheme or a hidden character, none of its words."""
    shown = all(map(t.is_harmless, [*_strings(given), *_strings(list(given.get("quotes", ())))]))
    return {"id": given["id"], "part": given.get("part"), "documents": list(given.get("documents", ())), "text": given["text"] if shown else None,
            **{name: copy.deepcopy(given.get(name)) if shown else None for name in ("row", "law", "requirement")},
            "quotes": [{**q, "text": _cut(q["text"]), "translation": q["translation"] and _cut(q["translation"])}
                       for q in given.get("quotes", [])] if shown else []}


def _cut(quoted: str) -> str:
    """An invented quotation has no source that bounds its length; the stored body has a limit (store.MAX_BODY)."""
    return quoted if len(quoted) <= MAX_LEFT_OUT_QUOTE else f"{quoted[:MAX_LEFT_OUT_QUOTE]}…"


# ── the parts read ─────────────────────────────────────────────────────────────────────────────────────────────────
class _Run:
    """Parts of one document that touch or overlap, as one text."""

    def __init__(self, raw: str, whole_start: bool, whole_end: bool, tables: Sequence[tuple[int, int]] = ()) -> None:
        """`tables`: the table stretches of the document that touch `raw`, counted from the start of `raw`."""
        self.folded = t.fold(t.without_cut_tokens(raw, whole_start, whole_end))
        self.flat = t.flat(self.folded)
        self.headings = t.headings(self.folded)
        if tables and self.headings:
            rows = self._rows(raw, whole_start, whole_end, tables)  # in the text's order, and no two overlap
            ends = dict(rows or ())
            starts = sorted(ends)
            self.headings = [] if rows is None else [(at, n) for at, n in self.headings
                                                     if not ((k := bisect_right(starts, at)) and at < ends[starts[k - 1]])]

    def _rows(self, raw: str, whole_start: bool, whole_end: bool, tables: Sequence[tuple[int, int]]) -> list[tuple[int, int]] | None:
        """Where, in the folded text, the lines of a table stretch stand that are more than a heading alone: "Article 5 X"
        is a row of a grid and heads nothing, a plain "Article 5" between short lines is still a heading. None when the
        folded text cannot be laid beside the raw one line by line: then no heading of this run counts."""
        lead = t.without_cut_tokens(raw, whole_start, True)  # the cut at the start takes a piece from the front only
        at = len(raw) - len(lead)  # the place in `raw` of the line in hand
        kept = lead[:len(t.without_cut_tokens(raw, whole_start, whole_end))]  # and the cut at the end one from the back only
        stretches = sorted(tables)  # the result's order is not trusted
        starts = [a for a, _ in stretches]
        furthest = list(accumulate((b for _, b in stretches), max))  # the largest end so far
        found: list[tuple[int, int]] = []
        folded: list[str] = []
        place = 0
        for line in kept.split("\n"):
            said = t.fold(line)
            if said:
                before = bisect_right(starts, at)  # the stretches that begin at or before the line
                if before and furthest[before - 1] > at and not t.is_heading_alone(said):
                    found.append((place, place + len(said)))
                folded.append(said)
                place += len(said) + 1
            at += len(line) + 1
        return found if "\n".join(folded) == self.folded else None

    def places(self, quote: str) -> list[tuple[int, int]]:
        """At most MOST_PLACES of them, the first ones: a page may repeat a sentence thousands of times."""
        return list(islice(t.places(quote, self.flat), MOST_PLACES))


class _Read:
    """What one session read: the only text its statements may rest on."""

    def __init__(self, record: Record, session: str) -> None:
        self.documents = record.documents
        pieces: dict[int, list[Part]] = {}
        for part in record.parts:
            if part.session == session and part.text:
                pieces.setdefault(part.document, []).append(part)
        self.runs = {n: self._joined(found, record.documents[n].length, record.documents[n].tables)
                     for n, found in pieces.items() if n in record.documents}
        # the same without the table stretches of a PDF: what a quotation and a figure may rest on
        self._clear = {n: self._joined([piece for part in found for piece in _outside_tables(part, record.documents[n].tables)],
                                       record.documents[n].length) if record.documents[n].tables else self.runs[n]
                       for n, found in pieces.items() if n in record.documents}
        self._numbers = {n: {x for run in runs for x in t.long_numbers(run.folded)} for n, runs in self._clear.items()}

    @staticmethod
    def _joined(pieces: list[Part], length: int, tables: Sequence[tuple[int, int]] = ()) -> list[_Run]:
        joined: list[tuple[int, str, bool, bool]] = []  # start, text, and whether each edge is whole
        for part in sorted(pieces, key=lambda p: p.start):
            end = part.start + len(part.text)
            whole_end = part.whole_end or end >= length
            if joined and part.start <= joined[-1][0] + len(joined[-1][1]):
                first, text, whole_start, before = joined[-1]
                reached = first + len(text)
                joined[-1] = (first, text + part.text[max(0, reached - part.start):],
                              whole_start or part.start == first and part.whole_start,
                              whole_end if end > reached else before or end == reached and whole_end)
            else:
                joined.append((part.start, part.text, part.whole_start or part.start == 0, whole_end))
        return [_Run(text, whole_start, whole_end, [(a - first, b - first) for a, b in tables if a < first + len(text) and b > first])
                for first, text, whole_start, whole_end in joined]

    def label(self, document: int) -> str:
        return self.documents[document].label

    def address(self, document: int) -> str:
        return self.documents[document].address

    def numbers(self, documents: Sequence[int]) -> set[str]:
        return {x for n in documents for x in self._numbers[n]}

    def quote_places(self, quote: Mapping[str, Any]) -> list[tuple[_Run, int, int]]:
        wanted = t.flat(t.fold(quote["text"]))
        return [(run, i, j) for run in self.runs.get(quote["document"], ()) for i, j in run.places(wanted)][:MOST_PLACES]

    def is_clear(self, quote: Mapping[str, Any]) -> bool:
        """The quotation stands whole outside every table stretch: it neither lies in one nor runs into or out of one."""
        wanted = t.flat(t.fold(quote["text"]))
        return any(run.places(wanted) for run in self._clear.get(quote["document"], ()))

    def holds(self, document: int, value: str) -> bool:
        return any(t.field_stands(value, run.folded) for run in self._clear[document])  # never in a table stretch


def _outside_tables(part: Part, tables: Sequence[tuple[int, int]]) -> list[Part]:
    """The pieces of a part that stand outside the table stretches. A stretch begins and ends at a line's edge, so the
    edge of a piece beside one is whole."""
    pieces, at, end = [], part.start, part.start + len(part.text)
    for a, b in sorted(tables):
        if b <= at or a >= end:
            continue
        if a > at:
            pieces.append(Part(part.session, part.document, at, part.text[at - part.start:a - part.start], at > part.start or part.whole_start, True))
        at = max(at, b)
    if at < end:
        pieces.append(Part(part.session, part.document, at, part.text[at - part.start:], at > part.start or part.whole_start, part.whole_end))
    return [piece for piece in pieces if piece.text]


# ── one answer's shape ─────────────────────────────────────────────────────────────────────────────────────────────
def _strings(value: Any) -> Iterator[str]:
    """Every string of an answer but those inside its statements' quotes."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, Mapping):
        for name, entry in value.items():
            if name != "quotes":
                yield from _strings(entry)
    elif isinstance(value, list):
        for entry in value:
            yield from _strings(entry)


def shaped(session: str, answer: Any) -> dict[str, Any]:
    """The answer, when it has the session's strict form."""
    if answer is None:
        raise Refused("no_answer", session)
    problems = form.shape_problems(answer, form.schema(session))
    if problems:
        raise Refused("shape", f"{session}: {'; '.join(problems[:5])}")
    return answer


def _is_plain(given: Mapping[str, Any]) -> bool:
    """A statement or a sentence holds plain text only: no markup, no web address, no hidden character. A bare "bank.ge"
    inside a quoted passage is a rule of its own (_quote_rules); a translation adds none that its original has not."""
    quotes = given.get("quotes", ())
    return (all(map(t.is_plain, _strings(given))) and all(map(t.is_harmless, _strings(list(quotes))))
            and not any(q["translation"] and t.names_a_host(q["translation"]) and not t.names_a_host(q["text"]) for q in quotes))


# ── one statement ──────────────────────────────────────────────────────────────────────────────────────────────────
def _own_words(s: Mapping[str, Any]) -> list[str]:
    """What the model says in its own words, in the order a reader meets it. A stored list's titles are not its words."""
    row, requirement = s["row"] or {}, s.get("requirement") or {}
    title = requirement.get("title") if requirement.get("chosen_by_ai") else None
    return [x for x in (row.get("name"), s["text"], title, requirement.get("gap")) if x]


def _quote_rules(s: Mapping[str, Any], read: _Read) -> list[str]:
    broken = []
    for quote in s["quotes"]:
        if not read.quote_places(quote):
            broken.append(QUOTE_NOT_READ)
            continue
        if not read.is_clear(quote):
            broken.append(TABLE_QUOTE)
        if len(t.flat(t.fold(quote["text"]))) < form.MIN_QUOTE:
            broken.append("short quote")
        if t.names_a_host(quote["text"]):
            broken.append("web address in a quote")
        translation = quote["translation"]
        if translation is None:
            if not t.is_english(quote["text"], read.documents[quote["document"]].language):
                broken.append("no translation")
            continue
        if Counter(t.numbers(translation)) != Counter(t.numbers(quote["text"])):
            broken.append("numbers of a translation")
        in_quote, in_translation = t.months(quote["text"]), t.months(translation)
        if in_quote and in_translation and in_quote != in_translation:
            broken.append("numbers of a translation")
        if t.says_absent(translation) and not t.original_says_absent(quote["text"]):
            broken.append("absence wording")
    return broken


def _official_grades(s: Mapping[str, Any], read: _Read) -> list[tuple[int, str, int]]:
    """(principle, grade, document) of each quote that holds exactly one, from an international body's document."""
    found = [(t.quoted_grade(q["text"]), q["document"]) for q in s["quotes"] if read.label(q["document"]) == "international"]
    return [(*grade, document) for grade, document in found if grade]


def _claims_absence(text: str, statements: Sequence[Mapping[str, Any]]) -> bool:
    """The text says that something does not exist, and no quote of the statements says the same."""
    return t.says_absent(text) and not t.absence_is_quoted(
        text, [(q["text"], q["translation"]) for s in statements for q in s["quotes"]])


def _statement_rules(s: Mapping[str, Any], read: _Read, part: Mapping[str, Any]) -> list[str]:
    """The rules by which a whole statement fails."""
    broken = _quote_rules(s, read)
    said = _own_words(s)
    law = s.get("law") or {}
    known = read.numbers(s["documents"])
    in_law = [v for v in law.values() if isinstance(v, str)]
    if any(t.long_numbers(x) - known for x in [*said, *in_law]):
        broken.append("numbers")
    if any(_claims_absence(x, [s]) for x in [*said, *in_law]):
        broken.append("absence wording")
    if part.get("press") and any(read.label(n) != "press" for n in s["documents"]):
        broken.append("not only press")
    if part.get("laws") and not law:
        broken.append("no law named")
    if part.get("fields") and not s["row"] and not part.get("prose"):
        broken.append("no row")
    return broken


def _grades_given(s: Mapping[str, Any]) -> set[tuple[int, str]]:
    """The pair (principle, grade) of a checked row of the official grades."""
    row = s["row"] or {}
    number = t.principle_number(row.get("principle"))
    return {(number, row["grade"])} if number and row.get("grade") else set()


def _grade_in_prose(s: Mapping[str, Any], part: Mapping[str, Any]) -> bool:
    """A grade outside the row of the official table, or another than the statement's own checked row holds. It is run
    after the row was checked (ADR-0117 §5)."""
    texts = [*_own_words(s), *(v for v in (s.get("law") or {}).values() if isinstance(v, str)),
             *(v for name, v in (s["row"] or {}).items() if name not in ("name", "grade", "assessment") and v)]
    return not t.grades_hold(texts, part["id"] in ("p9", "p10", "c2"), _grades_given(s))


def _not_press(s: Mapping[str, Any], read: _Read) -> list[Mapping[str, Any]]:
    """The quotes a row's field or a comparison's mark may rest on."""
    return [q for q in s["quotes"] if read.label(q["document"]) != "press"]


def _article_stands(written: str, s: Mapping[str, Any], read: _Read) -> bool:
    if not t.is_article(written) or t.long_numbers(written) - read.numbers(s["documents"]):
        return False
    return any(t.article_is(written, i, j, run.headings) for q in _not_press(s, read) for run, i, j in read.quote_places(q))


def _grade_row(s: dict[str, Any], read: _Read) -> list[str]:
    """An official grade stands only with its assessment, its date and the edition of the standard (ADR-0117 §5)."""
    row = s["row"]
    number = t.principle_number(row["principle"])
    broken = ["field principle"] if row["principle"] is not None and number is None else []
    if row["grade"] is not None:
        for principle, grade, document in _official_grades(s, read):
            if (number == principle and t.grade_name(row["grade"]) == grade
                    and all(row[f] and t.has_year(row[f]) and read.holds(document, row[f]) for f in ("date", "edition"))):
                row["grade"], row["assessment"] = grade, read.documents[document].title
                return []
        broken.append("grade")
    row.update(grade=None, date=None, edition=None)  # they belong to a grade and stand with it only
    if number is None:
        row["principle"] = None
    return broken


def _fields(part: Mapping[str, Any]) -> tuple[str, ...]:
    """The fields a row of this part may fill, its name apart."""
    return (*part.get("fields", ()), *_OPTIONAL.get(part["id"], ()))


def _says_not_established(value: str) -> bool:
    return value.strip().lower() == form.NOT_ESTABLISHED


def _row_rules(s: dict[str, Any], read: _Read, part: Mapping[str, Any]) -> list[str]:
    """The fields of a table's row: one that does not hold becomes None, "could not be established"."""
    row = s["row"]
    kept = {"name", *_fields(part)}
    for name, value in row.items():
        if value is not None and _says_not_established(value):
            row[name] = None
    row.update({name: None for name in row if name not in kept})
    filled = [name for name in row if name != "name" and row[name] is not None]
    if part["id"] != "c2" and filled and s["quotes"] and not _not_press(s, read):
        row.update(dict.fromkeys(filled))
        return ["row rests on press"]
    if "grade" in kept:
        return _grade_row(s, read)
    broken = []
    for name in filled:
        if name == "article":
            holds = _article_stands(row[name], s, read)
        else:
            # at the quote's place in the text read: the word after the quote may be "million"
            holds = (t.has_unit(row[name]) if name == "value" else t.has_year(row[name])) and any(
                all(t.field_stands_at(row[name], run.flat, i, j) for run, i, j in read.quote_places(q)) for q in _not_press(s, read))
        if not holds:
            row[name] = None
            broken.append(f"field {name}")
    return broken


def empty_row(s: dict[str, Any]) -> None:
    """A comparison row that fell: the requirement stays in the table as "could not be established". The title of a stored
    list stays; one the model wrote falls with its row."""
    s.update(text="", quotes=[], row=None, level=None, documents=[], press=False)
    s["requirement"].update(mark=form.NOT_ESTABLISHED, gap=None)
    if s["requirement"].get("chosen_by_ai"):
        s["requirement"]["title"] = None


def _check_statement(s: dict[str, Any], read: _Read, report: Report) -> bool:
    """Checks one statement in place. False when it is left out."""
    part = form.part(s["part"])
    s["documents"] = list(dict.fromkeys([*s["documents"], *(q["document"] for q in s["quotes"])]))
    given, in_row = copy.deepcopy(s), []
    if not _is_plain(s):
        broken = [PLAIN_TEXT]
    elif any(n not in read.runs for n in s["documents"]):
        broken = [DOCUMENT_NOT_READ]  # no other rule can be asked of a text that was not read
    else:
        if part.get("fields") is None and part["id"] != "c2":
            s["row"] = None
        broken = _statement_rules(s, read, part)
        in_row = _row_rules(s, read, part) if s["row"] and not broken else []
        if not broken and _grade_in_prose(s, part):
            broken = ["grade in prose"]
    if broken:
        report.fail(given, broken)
        if part["id"] == "c2":
            empty_row(s)
        return part["id"] == "c2"
    if in_row:
        emptied = [f for f in _fields(part) if given["row"][f] is not None and not _says_not_established(given["row"][f]) and s["row"][f] is None]
        report.correct(s["id"], in_row, len(emptied))
    # by what it quotes; a statement without a quote, by the documents it names
    s["press"] = not _not_press(s, read) if s["quotes"] else all(read.label(n) == "press" for n in s["documents"])
    if s.get("law"):
        s["law"]["warning"] = s["law"]["read"] != "original"
    if part["id"] == "c2" and not _not_press(s, read):
        s["requirement"]["mark"] = form.NOT_ESTABLISHED  # a mark rests on an official or international quote
    if part["id"] == "c2" and s["requirement"]["mark"] in ("in place", "partly") and not any(read.label(q["document"]) == "official" for q in s["quotes"]):
        s["requirement"]["mark"] = form.NOT_ESTABLISHED  # that the law has it is told by a passage of the law, not of a report
        report.correct(s["id"], [NO_LAW], 1)
    return True


# ── the reading sessions ───────────────────────────────────────────────────────────────────────────────────────────
def _name_requirements(statements: Sequence[dict[str, Any]], request: Request) -> None:
    """Every requirement of each stored list exactly once, with the list's own title."""
    for standard in request.standards:
        rows = [s["requirement"] for s in statements if s["standard"] == standard]
        if standard == GOOD_PRACTICE:
            titles = [(r["title"] or "").strip().casefold() for r in rows]
            if not rows or "" in titles or len(set(titles)) != len(titles):
                raise Refused("comparison_rows", standard)
            for n, row in enumerate(rows, 1):
                row.update(id=f"gp-{n}", chosen_by_ai=True)
            continue
        titles = {r["id"]: r["title"] for r in request.requirements[standard]}
        if not titles or sorted(str(r["id"]) for r in rows) != sorted(titles):
            raise Refused("comparison_rows", standard)
        for row in rows:
            row.update(title=titles[row["id"]], chosen_by_ai=False)


def line_rules(line: str) -> list[str]:
    """The rules a line of "not found" breaks: the report prints it, so it may hold no claim and no grade."""
    return [rule for rule, breaks in ((PLAIN_TEXT, not t.is_plain(line)), ("absence wording", t.says_absent(line)),
                                      ("grade in prose", bool(t.grade_words(line, strict=True)))) if breaks]


def check_reading(answers: Mapping[str, Any], record: Record, request: Request) -> Report:
    """The reading sessions' answers as one checked report. Every statement gets its id here, by code and before any is
    left out, so that the same answers always give the same ids."""
    shaped_answers = {session: copy.deepcopy(shaped(session, answers.get(session))) for session in request.sessions()}
    report = Report(request, [])
    for session, answer in shaped_answers.items():
        for s in answer["statements"]:
            report.total += 1
            extra = {"standard": request.standard(session)} if request.mode == "comparison" else {}
            report.statements.append({"id": f"s{report.total}", "session": session, **extra, **s})
    if request.mode == "comparison":
        _name_requirements(report.statements, request)
    read = {session: _Read(record, session) for session in shaped_answers}
    report.statements = [s for s in report.statements if _check_statement(s, read[s["session"]], report)]
    for session, answer in shaped_answers.items():
        for n in dict.fromkeys(answer["links"]):
            if n not in read[session].runs:
                report.dropped_links += 1
                report.note(f"links of {session}", [DOCUMENT_NOT_READ])
            elif n not in report.links:
                report.links.append(n)
        for x in answer["not_found"]:
            if broken := line_rules(x):
                report.lines += 1
                report.note(f"not found of {session}", broken[:1])
            elif x not in report.not_found:
                report.not_found.append(x)
    report.hold_the_limit()
    return report


# ── the conclusions ────────────────────────────────────────────────────────────────────────────────────────────────
def _all_said(s: Mapping[str, Any]) -> str:
    """Everything a statement says that a conclusion may repeat."""
    translations = [q["translation"] or q["text"] for q in s["quotes"]]
    fields = [v for part in (s["row"], s.get("law")) if part for v in part.values() if isinstance(v, str)]
    return "\n".join([*_own_words(s), *fields, *translations])


def check_conclusions(answer: Any, report: Report, given: Sequence[str]) -> Report:
    """The editor's sentences. `given` are the ids of the statements the editor was given: neither removed nor marked. A
    sentence that fails costs that sentence, like a statement; a report can stand without any."""
    sentences = shaped("conclusions", answer)["sentences"]
    known = {s["id"]: s for s in report.statements if s["id"] in given}
    report = copy.deepcopy(report)
    room = form.CONCLUSION_WORDS[report.request.mode]
    for n, sentence in enumerate(sentences, 1):
        report.sentences += 1
        numbered = {"id": f"k{n}", **sentence}
        early = [rule for rule, breaks in ((PLAIN_TEXT, not _is_plain(sentence)), (BASIS, any(i not in known for i in sentence["rests_on"])),
                                           (LENGTH, t.words(sentence["text"]) > room)) if breaks]
        if early:
            report.fail(numbered, early)
            continue
        basis = [known[i] for i in sentence["rests_on"]]
        broken = []
        if t.long_numbers(sentence["text"]) - t.long_numbers("\n".join(map(_all_said, basis))):
            broken.append("numbers")
        if _claims_absence(sentence["text"], basis):
            broken.append("absence wording")
        if not t.grades_hold([sentence["text"]], True, {pair for b in basis for pair in _grades_given(b)}):
            broken.append("grade in prose")
        if broken:
            report.fail(numbered, broken)
        else:
            room -= t.words(sentence["text"])
            report.conclusions.append({"id": f"k{n}", "text": sentence["text"], "rests_on": list(sentence["rests_on"])})
    return report


# ── the Georgian pass ──────────────────────────────────────────────────────────────────────────────────────────────
def to_translate(report: Report) -> dict[str, dict[str, Any]]:
    """What the Georgian pass gets and must return, by id: each text, and the gap of a comparison row."""
    texts = {s["id"]: {"text": s["text"], "gap": (s.get("requirement") or {}).get("gap")} for s in report.statements if s["text"]}
    return texts | {k["id"]: {"text": k["text"], "gap": None} for k in report.conclusions}


def _terms_in_brackets(text: str) -> bool:
    """Each glossary term of a Georgian text carries its English in brackets. The longest terms are read first."""
    left = t.flat(t.fold(text))
    lowered = left.lower()
    for term in sorted(form.GLOSSARY, key=lambda g: -len(g["stem"])):
        left, count = t.stem_rule(term["stem"]).subn(" ; ", left)
        if count and f"({term['en']}" not in lowered:
            return False
    return True


def check_georgian(answer: Any, report: Report) -> Report:
    """The report with its prose in Georgian. Everything else stays from the first answer. An answer without every text is
    of a wrong form; one bad text costs its statement or its sentence."""
    texts = shaped("georgian", answer)["texts"]
    wanted = to_translate(report)
    if sorted(x["id"] for x in texts) != sorted(wanted):
        raise Refused("georgian", "not every text, or one too many")
    report = copy.deepcopy(report)
    by_id = {x["id"]: x for x in texts}
    before_it = {x["id"]: x for x in (*report.statements, *report.conclusions)}
    room = form.CONCLUSION_WORDS[report.request.mode]
    fallen = set()
    for i, english in wanted.items():
        new = by_id[i]
        if (new["gap"] is None) != (english["gap"] is None):
            raise Refused("georgian", f"{i}: gap")
        broken = [] if _is_plain(new) else [PLAIN_TEXT]
        for before, after in ((english["text"], new["text"]), (english["gap"], new["gap"])):
            if after is None:
                continue
            if not t.mostly_georgian(after):
                broken.append(NOT_GEORGIAN)
            if t.grade_words(after, strict=True) - t.grade_words(before, strict=True):
                broken.append("grade in prose")
            if set(t.numbers(before)) != set(t.numbers(after)):
                broken.append("numbers of a translation")
            if t.says_absent(after) and not t.says_absent(before):  # what the English says was checked against its quote
                broken.append("absence wording")
            if not _terms_in_brackets(after):
                broken.append("term without its English")
        if i.startswith("k"):  # after the statements: a sentence falls with a statement it rested on
            if fallen.intersection(before_it[i]["rests_on"]):
                broken.append(BASIS)
            if t.words(new["text"]) > room:
                broken.append(LENGTH)
            elif not broken:
                room -= t.words(new["text"])
        if broken:
            given = {**before_it[i], "text": new["text"]}
            if given.get("requirement"):
                given["requirement"] = {**given["requirement"], "gap": new["gap"]}
            report.fail(given, broken)
            fallen.add(i)
    report.hold_the_limit()
    kept = []
    for s in report.statements:
        if s["id"] in fallen and s.get("requirement"):
            empty_row(s)
        elif s["id"] in by_id:
            s["text"] = by_id[s["id"]]["text"]
            if s.get("requirement"):
                s["requirement"]["gap"] = by_id[s["id"]]["gap"]
        if s["id"] not in fallen or s.get("requirement"):
            kept.append(s)
    report.statements = kept
    report.conclusions = [{**k, "text": by_id[k["id"]]["text"]} for k in report.conclusions if k["id"] not in fallen]
    return report


# ── what the run's log says ────────────────────────────────────────────────────────────────────────────────────────
def main_questions(report: Report) -> list[str]:
    """How many main questions of a research plan are in each state (gaps.STATES), as one line; none where nobody counted."""
    states = report.main_states
    return [f"main questions {sum(states.values())}: " + ", ".join(f"{state} {count}" for state, count in states.items())] if states else []


def counted(report: Report) -> list[str]:
    """What the check counted, in fixed words and numbers only: the log of a run is public."""
    lines = [f"statements given {report.total}, left out {report.failed}",
             *([f"sentences of the conclusions given {report.sentences}, left out {report.sentences_out}"] if report.sentences else []),
             f"counted apart: table fields not established {report.fields}, not-found lines left out {report.lines}, links dropped {report.dropped_links}"]
    lines[1:1] = main_questions(report)
    return lines + [f"rule broken, {rule}: {count}" for rule, count in sorted(report.rules.items(), key=lambda r: (-r[1], r[0])) if rule in form.RULES]


# ── what is stored ─────────────────────────────────────────────────────────────────────────────────────────────────
def _sentence(name: str, language: str, **values: object) -> str:
    return form.TEXTS[name][language].format(**values)


def _left_out(report: Report, documents: Mapping[int, Document]) -> dict[str, Any] | None:
    """The closed list at the report's end: what the check left out, as it was given, each with its rules in plain words.
    Only the owner reads it; nothing of it is part of the report. It names no document that was not opened."""
    if not report.left_out:
        return None
    language = report.request.language
    headings = {p["id"]: p[language] for p in form.parts(report.request.mode)}
    conclusions = next(p[language] for p in form.parts(report.request.mode) if p["writer"] == "conclusions")

    def entry(s: Mapping[str, Any]) -> dict[str, Any]:
        row = {name: value for name, value in (s["row"] or {}).items() if value and name in form.COLUMNS}
        law, requirement = s["law"] or {}, s["requirement"] or {}
        fields = [*(f"{form.COLUMNS[name][language]}: {value}" for name, value in row.items()),
                  *([" · ".join(law[name] for name in ("title", "date", "version", "text_date") if law.get(name))] if law else []),
                  *(requirement[name] for name in ("title", "gap") if requirement.get(name))]
        return {"id": s["id"], "part": headings.get(s["part"], conclusions), "text": s["text"] or form.TEXTS["words_not_kept"][language],
                "fields": fields, "quotes": [{**q, "document": q["document"] if q["document"] in documents else None} for q in s["quotes"]],
                "documents": [n for n in s["documents"] if n in documents], "rules": [form.RULES[rule][language] for rule in s["rules"]]}

    return {"heading": form.TEXTS["left_out_heading"][language], "note": form.TEXTS["left_out_note"][language],
            "statements": [entry(s) for s in report.left_out]}


def _word_count(report: Report) -> int:
    """The report's words without the quoted originals."""
    said = [x for s in report.statements for x in [*_own_words(s), *(q["translation"] or "" for q in s["quotes"])]]
    return sum(map(t.words, [*said, *(k["text"] for k in report.conclusions)]))


def _tables_handed_over(documents: Mapping[int, Document], parts: Sequence[Part]) -> set[int]:
    """The documents of which a session was handed a piece that touches one of their table stretches. Each part is
    looked up once in its own document's stretches, sorted here: the result's order is not trusted."""
    sorted_tables = {n: sorted(d.tables) for n, d in documents.items() if d.tables}
    starts = {n: [a for a, _ in tables] for n, tables in sorted_tables.items()}
    furthest = {n: list(accumulate((b for _, b in tables), max)) for n, tables in sorted_tables.items()}  # the largest end so far
    found: set[int] = set()
    for p in parts:
        if p.document in starts and p.document not in found and p.text:
            before = bisect_left(starts[p.document], p.start + len(p.text))  # the stretches that begin before the part ends
            if before and furthest[p.document][before - 1] > p.start:
                found.add(p.document)
    return found


def body(report: Report, record: Record) -> dict[str, Any]:
    """The stored body: the parts in the form's order with their headings, and every sentence code writes. The page
    renders what it is given."""
    language, mode = report.request.language, report.request.mode
    documents = record.documents
    used = {n for s in [*report.statements, *report.removed] for n in s["documents"]} | set(report.links)

    left_out = _left_out(report, documents)
    named = used | {n for s in (left_out or {}).get("statements", ()) for n in s["documents"]}

    def by_source(numbers: set[int] | Sequence[int]) -> list[int]:
        return sorted(numbers, key=lambda n: (_RANK[documents[n].label], n))

    parts = []
    for p in form.parts(mode):
        entry: dict[str, Any] = {"id": p["id"], "heading": p[language]}
        if p["id"] == "c2":  # one table for each standard
            parts += [{"id": "c2", "standard": x, "heading": f"{p[language]}: {form.STANDARDS[x][language]}",
                       "columns": [form.COLUMNS[c][language] for c in form.COMPARISON_COLUMNS], "fields": list(form.COMPARISON_COLUMNS),
                       "statements": [s for s in report.statements if s["standard"] == x]} for x in report.request.standards]
            continue
        if p["writer"] == "conclusions":
            entry["sentences"] = report.conclusions
            if not report.conclusions:
                entry["missing"] = [form.TEXTS["no_conclusions"][language]]
        elif p["id"] in ("p13", "c3"):
            entry["documents"] = by_source(report.links if p["id"] == "p13" else used)
        elif p["writer"] == "code":
            # The page cuts a long part at its end (100 sentences, web/lib/research.ts), so what a reader must not miss
            # stands first: the tables that were not read (one for a document at most) and the count of the refused
            # addresses that are not listed. The listed refused addresses stand last: only they may be cut.
            entry["sentences"] = [
                *(_sentence("table_not_read", language, title=documents[n].title, address=documents[n].address)
                  for n in sorted(_tables_handed_over(documents, record.parts))),
                *([_sentence("refused_more", language, count=record.refused_more)] if record.refused_more else []),
                *(_sentence("could_not_be_read", language, what=x) for x in record.unreadable),
                *(_sentence("read_instead", language, refused=documents[n].refused, read=documents[n].address)
                  for n in sorted(used) if documents[n].refused),
                *(_sentence("not_found", language, what=x) for x in report.not_found),
                *(_sentence("found_not_readable", language, what=x) for x in record.refused[:MAX_REFUSED])]
        else:
            entry["fields"] = ["name", *p["fields"]] if p.get("fields") else []  # what each column holds, for the page
            entry["columns"] = [form.COLUMNS[f][language] for f in entry["fields"]]
            entry["statements"] = [s for s in report.statements if s["part"] == p["id"]]
            # official and international sources first
            entry["statements"].sort(key=lambda s: min(_RANK[documents[n].label] for n in s["documents"]))
            topics = {topic["id"]: topic[language] for topic in form.topics(report.request.topic).get(p["id"], ())}
            entry["missing"] = [_sentence("missing_topic", language, topic=topics[m["topic"]])
                                for m in report.missing if m["part"] == p["id"]]
            if not entry["statements"] and any(s["part"] == p["id"] for s in report.left_out) and not any(
                    s["part"] == p["id"] for s in report.removed):
                entry["missing"].append(form.TEXTS["part_left_out"][language])
        parts.append(entry)
    notes = [form.TEXTS["not_an_opinion"][language]]
    notes += [_sentence(name, language, count=count) for name, count in (
        ("fields_out", report.fields), ("lines_out", report.lines), ("links_out", report.dropped_links)) if count]
    count = _word_count(report)
    if mode == "overview" and not form.REPORT_WORDS[0] <= count <= form.REPORT_WORDS[1]:
        notes.append(_sentence("length", language, count=count))
    return {
        "mode": mode, "language": language, "standards": list(report.request.standards), "parts": parts, "notes": notes,
        "marks": {mark: text[language] for mark, text in form.MARKS.items()},
        "texts": {name: form.TEXTS[name][language] for name in PAGE_TEXTS},
        "check_notice": " ".join([
            *([_sentence("left_out", language, given=report.total, count=report.failed)] if report.failed else []),
            *([_sentence("sentences_out", language, given=report.sentences, count=report.sentences_out)] if report.sentences_out else [])]) or None,
        "notice": _sentence("many_doubted", language, **report.notice) if report.notice else None,
        "removed": {"heading": form.TEXTS["removed_heading"][language], "statements": report.removed} if report.removed else None,
        "left_out": left_out,
        # what only the closed list names stands here too, or its links would have no address; `listed` false: no source of the report
        "documents": [{"number": n, "listed": n in used, "address": d.address, "title": d.title, "label": d.label,
                       "label_text": form.LABELS[d.label][language], "refused": d.refused}
                      for n in by_source(named) for d in (documents[n],)],
    }
