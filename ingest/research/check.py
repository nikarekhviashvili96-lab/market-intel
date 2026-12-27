"""The check of a Research report before anything is stored (ADR-0116 §5, ADR-0117 §5; SPEC-0025 REQ-2505, REQ-2506,
REQ-2515): the sessions' answers against the record the reader kept of what was really read.

- `check_reading` reads the answers of the reading sessions, `check_conclusions` the editor's, `check_georgian` the
  Georgian pass's; `body` puts the checked report into the form the page renders. The review stands between the first
  two (ingest/research/review.py). `store` runs the same functions again on the same input.
- `Refused` ends the report with one reason of the fixed list (form.REFUSALS). A statement that only fails is left out
  or its field becomes "could not be established", and is counted; more than 1 in 10 refuses the report.
- `Refused.detail` and `Report.problems` name places and rules, never a word of a page or of an answer.

What it does not prove: that a document supports a sentence, that a translation is right, that the search was complete.
"""

from __future__ import annotations

import copy
from bisect import bisect_left, bisect_right
from collections import Counter
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from itertools import accumulate
from typing import Any

from ingest.research import form
from ingest.research import text as t

GOOD_PRACTICE = "good-practice"  # the "standard" without a stored list: the model chooses the requirements
_RANK = {"official": 0, "international": 1, "press": 2}
# the fixed sentences the page puts at a statement or under the title; every other sentence is written into the body whole
PAGE_TEXTS = ("none_stated", "not_original", "ai_translation", "press_only", "chosen_by_ai", "method")
TABLE_QUOTE = "quote from a table that could not be read"  # the rule's fixed word in `Report.problems`
# Refused addresses a report names; the rest are counted. A refusal by terms or by robots rules already read costs no
# request, so no limit of the reader bounds their number; and the page shows 100 sentences of a part.
MAX_REFUSED = 50
_OPTIONAL = {"p4": ("article",), "p5": ("article",), "c2": ("article",)}


class Refused(Exception):
    """No report: `reason` is a code of form.REFUSALS."""

    def __init__(self, reason: str, detail: str = "") -> None:
        super().__init__(f"{reason}: {detail}" if detail else reason)
        self.reason, self.detail = reason, detail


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
    total: int = 0
    failed: int = 0
    problems: list[str] = field(default_factory=list)  # "s4: numbers"
    removed: list[dict[str, Any]] = field(default_factory=list)  # by the review
    missing: list[dict[str, str]] = field(default_factory=list)  # topics the review missed: {"part", "topic"}
    notice: dict[str, int] | None = None  # {"doubted", "given"} when the review doubted more than 1 in 4

    def fail(self, where: str, rules: Sequence[str]) -> None:
        self.failed += 1
        self.problems += [f"{where}: {rule}" for rule in rules]

    def hold_the_limit(self) -> None:
        if self.failed * 10 > self.total:
            raise Refused("too_many_failed", f"{self.failed} of {self.total}")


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
        return list(t.places(quote, self.flat))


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

    def numbers(self, documents: Sequence[int]) -> set[str]:
        return {x for n in documents for x in self._numbers[n]}

    def quote_places(self, quote: Mapping[str, Any]) -> list[tuple[_Run, int, int]]:
        wanted = t.flat(t.fold(quote["text"]))
        return [(run, i, j) for run in self.runs.get(quote["document"], ()) for i, j in run.places(wanted)]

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
    """The answer, when it has the session's strict form and holds plain text only."""
    if answer is None:
        raise Refused("no_answer", session)
    problems = form.shape_problems(answer, form.schema(session))
    if problems:
        raise Refused("shape", f"{session}: {'; '.join(problems[:5])}")
    quotes = [q for s in answer.get("statements", ()) for q in s["quotes"]]
    # a bare "bank.ge" inside a quoted passage costs its statement only (_quote_rules); a translation adds none of its own
    if not (all(map(t.is_plain, _strings(answer))) and all(map(t.is_harmless, _strings(quotes)))
            and not any(q["translation"] and t.names_a_host(q["translation"]) and not t.names_a_host(q["text"]) for q in quotes)):
        raise Refused("plain_text", session)
    return answer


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
            raise Refused("quote_not_read", s["id"])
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


def _row_rules(s: dict[str, Any], read: _Read, part: Mapping[str, Any]) -> list[str]:
    """The fields of a table's row: one that does not hold becomes None, "could not be established"."""
    row = s["row"]
    for name, value in row.items():
        if value is not None and value.strip().lower() == form.NOT_ESTABLISHED:
            row[name] = None
    kept = {"name", *part.get("fields", ()), *_OPTIONAL.get(part["id"], ())}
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
    """A comparison row that fell: the requirement stays in the table as "could not be established"."""
    s.update(text="", quotes=[], row=None, level=None, documents=[], press=False)
    s["requirement"].update(mark=form.NOT_ESTABLISHED, gap=None)


def _check_statement(s: dict[str, Any], read: _Read, report: Report) -> bool:
    """Checks one statement in place. False when it is left out."""
    part = form.part(s["part"])
    s["documents"] = list(dict.fromkeys([*s["documents"], *(q["document"] for q in s["quotes"])]))
    if any(n not in read.runs for n in s["documents"]):
        raise Refused("document_not_read", s["id"])
    if part.get("fields") is None and part["id"] != "c2":
        s["row"] = None
    broken = _statement_rules(s, read, part)
    in_row = _row_rules(s, read, part) if s["row"] and not broken else []
    if not broken and _grade_in_prose(s, part):
        broken = ["grade in prose"]
    if broken:
        report.fail(s["id"], broken)
        if part["id"] == "c2":
            empty_row(s)
        return part["id"] == "c2"
    if in_row:
        report.fail(s["id"], in_row)
    # by what it quotes; a statement without a quote, by the documents it names
    s["press"] = not _not_press(s, read) if s["quotes"] else all(read.label(n) == "press" for n in s["documents"])
    if s.get("law"):
        s["law"]["warning"] = s["law"]["read"] != "original"
    if part["id"] == "c2" and not _not_press(s, read):
        s["requirement"]["mark"] = form.NOT_ESTABLISHED  # a mark rests on an official or international quote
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
        if any(n not in read[session].runs for n in answer["links"]):
            raise Refused("document_not_read", f"links of {session}")
        report.links += [n for n in answer["links"] if n not in report.links]
        for x in answer["not_found"]:  # printed in the report too, so it may hold no claim and no grade
            if t.says_absent(x) or t.grade_words(x, strict=True):
                report.fail(f"not found of {session}", ["absence wording" if t.says_absent(x) else "grade in prose"])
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


def _hold_the_length(sentences: Sequence[str], request: Request) -> None:
    if sum(map(t.words, sentences)) > form.CONCLUSION_WORDS[request.mode]:
        raise Refused("conclusion_length")


def check_conclusions(answer: Any, report: Report, given: Sequence[str]) -> Report:
    """The editor's sentences. `given` are the ids of the statements the editor was given: neither removed nor marked."""
    sentences = shaped("conclusions", answer)["sentences"]
    _hold_the_length([s["text"] for s in sentences], report.request)
    known = {s["id"]: s for s in report.statements if s["id"] in given}
    report = copy.deepcopy(report)
    for n, sentence in enumerate(sentences, 1):
        if any(i not in known for i in sentence["rests_on"]):
            raise Refused("conclusion_basis", f"k{n}")
        basis = [known[i] for i in sentence["rests_on"]]
        report.total += 1
        broken = []
        if t.long_numbers(sentence["text"]) - t.long_numbers("\n".join(map(_all_said, basis))):
            broken.append("numbers")
        if _claims_absence(sentence["text"], basis):
            broken.append("absence wording")
        if not t.grades_hold([sentence["text"]], True, {pair for b in basis for pair in _grades_given(b)}):
            broken.append("grade in prose")
        if broken:
            report.fail(f"k{n}", broken)
        else:
            report.conclusions.append({"id": f"k{n}", "text": sentence["text"], "rests_on": list(sentence["rests_on"])})
    report.hold_the_limit()
    if not report.conclusions:
        raise Refused("conclusion_basis", "none left")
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
    """The report with its prose in Georgian. Everything else stays from the first answer."""
    texts = shaped("georgian", answer)["texts"]
    wanted = to_translate(report)
    if sorted(x["id"] for x in texts) != sorted(wanted):
        raise Refused("georgian", "not every text, or one too many")
    report = copy.deepcopy(report)
    by_id = {x["id"]: x for x in texts}
    _hold_the_length([by_id[k["id"]]["text"] for k in report.conclusions], report.request)
    fallen = set()
    for i, english in wanted.items():
        new = by_id[i]
        if (new["gap"] is None) != (english["gap"] is None):
            raise Refused("georgian", f"{i}: gap")
        broken = []
        for before, after in ((english["text"], new["text"]), (english["gap"], new["gap"])):
            if after is None:
                continue
            if not t.mostly_georgian(after):
                raise Refused("georgian", f"{i}: not mostly Georgian")
            if t.grade_words(after, strict=True) - t.grade_words(before, strict=True):
                raise Refused("georgian", f"{i}: a grade the first answer did not hold")
            if set(t.numbers(before)) != set(t.numbers(after)):
                broken.append("numbers of a translation")
            if t.says_absent(after) and not t.says_absent(before):  # what the English says was checked against its quote
                broken.append("absence wording")
            if not _terms_in_brackets(after):
                broken.append("term without its English")
        if broken:
            report.fail(i, broken)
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
    # a sentence of the conclusions that rested on a statement left out here falls with it
    report.conclusions = [{**k, "text": by_id[k["id"]]["text"]} for k in report.conclusions
                          if k["id"] not in fallen and not fallen.intersection(k["rests_on"])]
    if not report.conclusions:
        raise Refused("conclusion_basis", "none left")
    return report


# ── what is stored ─────────────────────────────────────────────────────────────────────────────────────────────────
def _sentence(name: str, language: str, **values: object) -> str:
    return form.TEXTS[name][language].format(**values)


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
        parts.append(entry)
    notes = [form.TEXTS["not_an_opinion"][language]]
    if report.failed:
        notes.append(_sentence("left_out", language, count=report.failed))
    count = _word_count(report)
    if mode == "overview" and not form.REPORT_WORDS[0] <= count <= form.REPORT_WORDS[1]:
        notes.append(_sentence("length", language, count=count))
    return {
        "mode": mode, "language": language, "standards": list(report.request.standards), "parts": parts, "notes": notes,
        "marks": {mark: text[language] for mark, text in form.MARKS.items()},
        "texts": {name: form.TEXTS[name][language] for name in PAGE_TEXTS},
        "notice": _sentence("many_doubted", language, **report.notice) if report.notice else None,
        "removed": {"heading": form.TEXTS["removed_heading"][language], "statements": report.removed} if report.removed else None,
        "documents": [{"number": n, "address": d.address, "title": d.title, "label": d.label,
                       "label_text": form.LABELS[d.label][language], "refused": d.refused}
                      for n in by_source(used) for d in (documents[n],)],
    }
