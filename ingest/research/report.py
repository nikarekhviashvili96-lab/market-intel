"""The report a reader gets, second form (the owner's order of 2026-12-28, points 2 and 3): the editor's one text, its check
sentence by sentence, and the stored body.

- The editor writes only from statements that stand. Each sentence, each row of a table and each line of "At a glance"
  names the statements it rests on; code looks up its numbers, its names, its grades and what it says does not exist. One
  that fails is left out and counted, never the report; a report without a sentence in its sections is refused.
- `judged` goes from the sessions' answers to the checked report. The machine that reads the web runs it for the next
  session's draft, `store` runs it again on the sealed result and is the one that decides.
- The owner's order of 2026-12-29: what the IMF, the World Bank and the FSB found and what changed stand in sections of their
  own, which code builds from lists of their own; a line on a figure gives the figure; an idea of a standard that no passage
  of the law names gets a sentence that says so; who creates, owns and supervises each body, and every figure that was
  sought and not found, stand under "Not covered"; every name a reader sees is in Latin letters.
- `body` is what the page gets. What was doubted, left out or not found stands under `record`, which the page never shows.

What it does not prove: that a sentence says what its statements say. A name at the start of a sentence is looked up only
when it is an abbreviation, for there every word has a capital.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from ingest.research import check, claims, doubts, fetch, findings, form, gaps, hosts, latin, plan, roles
from ingest.research import text as t
from ingest.research.check import Refused

# The three whose findings have a place of their own: how a text names each. A host's body is the name in hosts.txt.
INSTITUTIONS = {"the IMF": re.compile(r"\bIMF\b|International Monetary Fund", re.IGNORECASE), "the World Bank": re.compile(r"\bWorld Bank\b", re.IGNORECASE),
                "the FSB": re.compile(r"\bFSB\b|Financial Stability Board", re.IGNORECASE)}
_HOSTS = {"imf": "the IMF", "worldbank": "the World Bank", "fsb": "the FSB"}
_BASIS = form.list_of(form.text_of(5), 8, 1)
_SENTENCE = form.object_of(text=form.text_of(700), rests_on=_BASIS)
SCHEMA = form.object_of(
    in_short=form.list_of(_SENTENCE, 7, 5),
    glance=form.list_of(form.object_of(question=form.text_of(4), answer=form.text_of(240), rests_on=_BASIS), 12),
    sections=form.list_of(form.object_of(heading=form.text_of(120), blocks=form.list_of(form.object_of(
        kind=form.choice("text", "table"), sentences=form.list_of(_SENTENCE, 10), columns=form.list_of(form.text_of(80), 5),
        rows=form.list_of(form.object_of(cells=form.list_of(form.text_of(240), 5, 1), rests_on=_BASIS), 25)), 12, 1)), 9, 6),
    international=form.list_of(form.object_of(by=form.choice(*INSTITUTIONS), text=form.text_of(700), rests_on=_BASIS), 12),
    changes=form.list_of(form.object_of(question=form.text_of(4), text=form.text_of(240), rests_on=_BASIS), 8),
    standard_ideas=form.list_of(form.object_of(idea=form.text_of(80), standard=form.text_of(80), rests_on=_BASIS), 8),
    bodies=form.list_of(form.object_of(name=form.text_of(100), **{what: form.list_of(form.text_of(5), 4) for what in plan.TELLS}), 25))
INTERNATIONAL_HEADING, CHANGES_HEADING = "What {} found", "Recent changes"
MOST_ANSWER, MOST_NOT_COVERED = 380, 5_800  # characters; the page takes 400 and 6,000 (web/lib/research.ts)
WORDS = (1_800, 3_500)  # what the task asks for; the record holds the count, nothing is refused for it
GLANCE_WORDS = 30  # the task asks for 25
PUBLISHERS = {"official": "Official", "international": "International body", "press": "Press"}
NAME, PRESS = check.OTHER_NAME, check.PRESS_NOT_SAID
_FREE = frozenset("""
    january february march april may june july august september october november december
    monday tuesday wednesday thursday friday saturday sunday i english
    article articles law laws act acts regulation regulations directive section chapter annex part paragraph principle""".split())
_WORD = re.compile(r"[^\W\d_](?:[\w'’&-]*\w)?")
_SENTENCE_START = re.compile(r"(?:^|[.!?:;]\s+|\n)[\"'(\[]*$")
_SAYS_PRESS = re.compile(r"\b(?:press|reported(?:ly)?)\b", re.IGNORECASE)
_CHANGES = re.compile(r"\b(?:recent|latest|new|last)\b.*\b(?:changes?|developments?|reforms?|amendments?|news|updates?)\b|\bwhat\s+(?:has\s+)?changed\b", re.IGNORECASE)
_ASKS_CHANGES = re.compile(r"\b(?:chang(?:e[sd]?|ing)|amend\w*|reform\w*|recent(?:ly)?|latest|planned)\b", re.IGNORECASE)
# A body as a text writes it: two or more words with a capital, the last a kind of body
_BODY = re.compile(r"\b(?:[A-Z][\w'-]*\s+(?:(?:of|for|and|the|on)\s+){0,2}){1,6}(?:Fund|Agency|Authority|Commission|Committee|Council|Board|Bureau|Corporation|Facility|Office"
                   r"|Bank|Service|Company|Inspectorate)\b")
_KINDS_OF_BODY = frozenset("national state central public fund agency authority commission committee council board bureau corporation facility office bank service company".split())
_NOT_OF_THE_COUNTRY = re.compile(r"\b(?:International|World|European|Basel|Financial Stability Board)\b")
_FILE_NAME = re.compile(r"\.(?:pdf|docx?|xlsx?|html?|aspx?|php|txt|zip)\b|\w_\w|%[0-9A-Fa-f]{2}", re.IGNORECASE)


# ── names ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def _plain_word(word: str) -> str:
    said = t.fold(word).casefold().removesuffix("'s").strip("'")
    return said[:-1] if len(said) > 3 and said.endswith("s") else said


def _words(texts: Iterable[str]) -> set[str]:
    """Every word of these texts, whole and in the pieces between its hyphens."""
    whole = [word for text in texts for word in _WORD.findall(t.fold(text))]
    return {_plain_word(piece) for word in whole for piece in (word, *re.split(r"[-&]", word)) if piece}


def names(text: str) -> list[str]:
    """The names of a text: its abbreviations, and the words with a capital that begin no sentence."""
    text = t.flat(t.fold(text))
    found = []
    for m in _WORD.finditer(text):
        is_short = sum(c.isupper() for c in m[0]) >= 2
        if is_short or m[0][0].isupper() and not _SENTENCE_START.search(text[max(0, m.start() - 6):m.start()] if m.start() > 6 else text[:m.start()]):
            found.append(m[0])
    return found


def _unknown_name(text: str, known: set[str]) -> bool:
    def stands(name: str) -> bool:
        pieces = [piece for piece in re.split(r"[-&]", name) if piece[:1].isupper()]
        return _plain_word(name) in known or all(_plain_word(p) in known or p.casefold() in _FREE for p in pieces)

    return any(not stands(name) for name in names(text))


def institution(address: str) -> str | None:
    """Which of INSTITUTIONS a site belongs to."""
    return _HOSTS.get(hosts.body(fetch.host(fetch.plain(address))) or "")


def names_body(s: Mapping[str, Any], name: str) -> bool:
    """A statement or its quotations hold a word of the body's name that tells it from others, or its abbreviation; a name
    of common words only ("National Bank") is known by one of them."""
    own = {_plain_word(word) for word in _WORD.findall(t.fold(name)) if len(word) >= 4 or word.isupper() and len(word) > 1}
    return bool(((own - _KINDS_OF_BODY) or own) & _words([s["text"], *claims.passages([s])]))


# ── the statements a sentence may rest on ──────────────────────────────────────────────────────────────────────────
@dataclass
class Basis:
    """What the check looks up: the statements that stand, the request and the sources' titles."""

    statements: dict[str, dict[str, Any]]
    sources: Mapping[int, Mapping[str, Any]]  # document → what a session said of it, as checked
    documents: Mapping[int, check.Document]
    always: set[str]  # words of the request, and the country's official language
    outside_law: tuple[str, ...] = ()  # ideas of a standard that no passage of the law names

    def said(self, s: Mapping[str, Any]) -> list[str]:
        """Everything a sentence may repeat of a statement."""
        about = [value for n in s["documents"] for value in (self.sources.get(n) or {}).values() if value]
        return [s["text"], *([f"Article {s['article']}"] if s["article"] else []), *(v for v in (s["row"] or {}).values() if v),
                *(q["text"] for q in s["quotes"]), *(q["translation"] for q in s["quotes"] if q["translation"]), *about,
                *(self.documents[n].title for n in s["documents"])]

    def broken(self, texts: Sequence[str], rests_on: Sequence[str]) -> list[str]:
        """The rules these texts break together; each text is a sentence, a heading or a cell of its own."""
        if any(not t.is_plain(text) for text in texts):
            return [check.PLAIN_TEXT]
        if not rests_on or any(i not in self.statements for i in rests_on):
            return [check.BASIS]
        basis = [self.statements[i] for i in rests_on]
        said = [x for s in basis for x in self.said(s)]
        known = self.always | _words(said)
        numbers = t.long_numbers("\n".join(said))
        rules = []
        if any(t.long_numbers(text) - numbers for text in texts):
            rules.append("numbers")
        if any(_unknown_name(text, known) for text in texts):
            rules.append(NAME)
        if any(check._claims_absence(text, basis) for text in texts):
            rules.append("absence wording")
        if not t.grades_hold(list(texts), True, {pair for s in basis for pair in check._grades_given(s)}):
            rules.append("grade in prose")
        if any(claims.exclusive_without_source(text, claims.passages(basis)) for text in texts):
            rules.append(check.EXCLUSIVE)
        if any(claims.says_law_has(text, idea) for text in texts for idea in self.outside_law):
            rules.append(check.NO_LAW)
        if not all(latin.is_latin(latin.written(text)) for text in texts):
            rules.append(check.NOT_LATIN)
        return rules

    def in_law(self, idea: str) -> bool:
        """A passage of a law or a regulation that stands in this report names the idea."""
        return any(claims.names_idea(passage, idea) for s in self.statements.values() if s["level"] in ("law", "regulation") for passage in claims.passages([s]))

    def is_press_only(self, rests_on: Sequence[str]) -> bool:
        return all(self.statements[i]["press"] for i in rests_on)


@dataclass
class Report:
    """The checked report: the editor's text without what failed, and all that was counted."""

    found: findings.Found
    settled: doubts.Settled
    questions: tuple[dict[str, Any], ...]
    in_short: list[dict[str, Any]] = field(default_factory=list)
    glance: list[dict[str, Any]] = field(default_factory=list)
    sections: list[dict[str, Any]] = field(default_factory=list)
    given: int = 0  # sentences and rows the editor gave
    out: int = 0
    bodies: list[dict[str, Any]] = field(default_factory=list)  # who is behind each, as the editor told it
    international: tuple[str, ...] = ()  # the institutions whose findings stand in the report
    headings: int = 0  # headings that failed and were replaced
    rules: Counter[str] = field(default_factory=Counter)

    def unanswered(self) -> list[dict[str, Any]]:
        there = gaps.answered(self.settled.statements, self.questions)
        return [q for q in self.questions if q["id"] not in there]


# ── the editor's draft and answer ──────────────────────────────────────────────────────────────────────────────────
def editor_draft(found: findings.Found, settled: doubts.Settled, questions: Sequence[Mapping[str, Any]]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """What the editor gets: the questions that have an answer and the statements that stand. Nothing of a doubt, of what was
    left out or of what is not covered."""
    there, done = {s["question"] for s in settled.statements}, gaps.answered(settled.statements, questions)

    def source(n: int) -> dict[str, Any]:
        said = found.sources.get(n) or {}
        return {"source": n, **{name: said.get(name) for name in ("title", "date", "version")}}

    return ({"questions": [{**{name: q[name] for name in ("id", "question", "title", "main", "figure")}, "has_its_answer": q["id"] in done}
                           for q in questions if q["id"] in there],
             "sources": [source(n) for n in sorted({n for s in settled.statements for n in s["documents"]})]},
            [{**{name: s[name] for name in ("id", "question", "text", "level", "article", "figure", "press")}, "grade": s["row"],
              "sources": list(s["documents"]),
              "passages": [q["translation"] or q["text"] for q in s["quotes"]]} for s in settled.statements])


def _kept(report: Report, basis: Basis, texts: Sequence[str], rests_on: Sequence[str], is_table: bool = False, extra: Sequence[str] = ()) -> bool:
    """One sentence, row or line, counted. A table's cells need no "reported": the sentences around it say it."""
    report.given += 1
    rules = basis.broken(texts, rests_on)
    if not rules and not is_table and basis.is_press_only(rests_on) and not _SAYS_PRESS.search(texts[0]):
        rules = [PRESS]
    rules = list(dict.fromkeys([*rules, *extra]))
    report.rules.update(rules)
    report.out += bool(rules)
    return not rules


def _block(report: Report, basis: Basis, block: Mapping[str, Any]) -> dict[str, Any] | None:
    if block["kind"] == "text":
        sentences = [s for s in block["sentences"] if _kept(report, basis, [s["text"]], s["rests_on"])]
        return {"kind": "text", "sentences": sentences} if sentences else None
    columns = block["columns"]
    if not 2 <= len(columns) <= 5:
        report.given += len(block["rows"])
        report.out += len(block["rows"])
        report.rules[check.TABLE_SHAPE] += 1
        return None
    rows = []
    for r, cells in zip(block["rows"], claims.with_ranks([r["cells"] for r in block["rows"]]), strict=True):
        extra = [*([] if len(cells) == len(columns) else [check.TABLE_SHAPE]), *([check.RANK] if any(map(claims.stands_for_a_rank, cells)) else [])]
        if _kept(report, basis, r["cells"], r["rests_on"], True, extra):
            rows.append({**r, "cells": cells})
    if rows and (rules := basis.broken(columns, list(dict.fromkeys(i for r in rows for i in r["rests_on"])))):
        report.rules.update(rules)
        report.out += len(rows)
        return None
    return {"kind": "table", "columns": list(columns), "rows": rows} if rows else None


def _rested(blocks: Sequence[Mapping[str, Any]]) -> list[str]:
    return list(dict.fromkeys(i for b in blocks for entry in (b.get("sentences") or b.get("rows") or ()) for i in entry["rests_on"]))


def edited(report: Report, answer: Any, basis: Basis) -> Report:
    """The editor's answer, checked piece by piece."""
    if answer is None:
        raise Refused("no_answer", roles.EDITOR)
    problems = form.shape_problems(answer, SCHEMA)
    if problems:
        raise Refused("shape", f"{roles.EDITOR}: {'; '.join(problems[:5])}")
    ideas = _outside_law(report, basis, answer["standard_ideas"])
    basis.outside_law = tuple(idea["idea"] for idea in ideas)
    report.in_short = [s for s in answer["in_short"] if _kept(report, basis, [s["text"]], s["rests_on"])]
    titles = {q["id"]: q["title"] for q in report.questions}
    lines: dict[str, dict[str, Any]] = {}
    for line in answer["glance"]:
        about = any(basis.statements[i]["question"] == line["question"] for i in line["rests_on"] if i in basis.statements)
        is_main = any(q["id"] == line["question"] and q["main"] for q in report.questions)
        length = t.words(line["answer"])  # of the editor's own words
        if about and is_main:
            line = _with_later(line, basis, report.questions)
        extra = [*([] if _gives_the_figure(line, basis, report.questions) else [check.NO_FIGURE]), *([] if about and is_main and line["question"] not in lines else [check.BASIS]), *([check.LENGTH] if length > GLANCE_WORDS else [])]
        if _kept(report, basis, [line["answer"]], line["rests_on"], True, extra):
            lines[line["question"]] = {"question": titles[line["question"]], "answer": line["answer"], "rests_on": line["rests_on"]}
    report.glance = [lines[q["id"]] for q in report.questions if q["id"] in lines]
    for section in answer["sections"]:
        blocks_given = section["blocks"]
        if _CHANGES.search(section["heading"]):  # the changes have a list of their own: here too, only what serves a main question
            blocks_given = [_serving(report, basis, given) for given in blocks_given]
        blocks = [block for given in blocks_given if (block := _block(report, basis, given))]
        if not blocks:
            continue
        heading, rests_on = section["heading"], _rested(blocks)
        if rules := basis.broken([heading], rests_on):
            report.headings += 1
            report.rules.update(rules)
            asked = {basis.statements[i]["question"] for i in rests_on}
            heading = next(q["title"] for q in report.questions if q["id"] in asked)
        report.sections.append({"heading": heading, "blocks": blocks})
    if not any(b["kind"] == "text" for section in report.sections for b in section["blocks"]):
        raise Refused("conclusion_basis", report=report.found)
    _name_what_the_law_does_not(report, ideas)
    _changes(report, basis, answer["changes"])
    _international(report, basis, answer["international"])
    report.bodies = answer["bodies"]
    return _in_latin_letters(report)


# ── figures ────────────────────────────────────────────────────────────────────────────────────────────────────────
def _figures(line: Mapping[str, Any], basis: Basis, applies: str) -> list[tuple[str, dict[str, Any]]]:
    return [(i, s["figure"]) for i, s in basis.statements.items() if s["question"] == line["question"] and s["figure"] and s["figure"]["applies"] == applies]


def _asks(line: Mapping[str, Any], questions: Sequence[Mapping[str, Any]]) -> bool:
    return any(q["id"] == line["question"] and q["figure"] for q in questions)


def _gives_the_figure(line: Mapping[str, Any], basis: Basis, questions: Sequence[Mapping[str, Any]]) -> bool:
    """A line on a question that asks for a figure holds a figure of today that its own statements give."""
    if not _asks(line, questions):
        return True
    said = {*t.numbers(line["answer"])}
    return any(i in line["rests_on"] and {*t.numbers(figure["value"])} <= said for i, figure in _figures(line, basis, "now"))


def _with_later(line: Mapping[str, Any], basis: Basis, questions: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """The line with the figures that are adopted for a later date, where the editor left them out."""
    line = dict(line)
    for i, figure in _figures(line, basis, "later") if _asks(line, questions) else ():
        more = f"{line['answer'].rstrip('. ')}; already adopted: {figure['value']} from {re.sub(r'^from +', '', figure['date'], flags=re.IGNORECASE)}"
        rests_on = list(dict.fromkeys([*line["rests_on"], i]))
        if not {*t.numbers(figure["value"])} <= {*t.numbers(line["answer"])} and len(more) <= MOST_ANSWER and len(rests_on) <= 10:
            line.update(answer=more, rests_on=rests_on)
    return line


# ── the law and the standards ──────────────────────────────────────────────────────────────────────────────────────
def _outside_law(report: Report, basis: Basis, given: Sequence[Mapping[str, Any]]) -> list[Mapping[str, Any]]:
    """The ideas of a standard that no passage of the law names, each once; one whose own names do not hold is counted."""
    found: dict[str, Mapping[str, Any]] = {}
    for idea in given:
        if rules := basis.broken([idea["idea"], idea["standard"]], idea["rests_on"]):
            report.rules.update(rules)
        elif not basis.in_law(idea["idea"]) and any(claims.names_idea(x, idea["idea"]) for i in idea["rests_on"] for x in basis.said(basis.statements[i])):
            found.setdefault(idea["idea"].casefold(), idea)
    return list(found.values())


def _name_what_the_law_does_not(report: Report, ideas: Sequence[Mapping[str, Any]]) -> None:
    """The report says it plainly, at the end of the first section that speaks of the idea; an idea the report does not use
    needs no word."""
    notes: dict[int, list[dict[str, Any]]] = {}
    for idea in ideas:
        at = next((n for n, section in enumerate(report.sections)
                   if any(claims.names_idea(text, idea["idea"]) for b in section["blocks"] for text in _texts_of(b))), None)
        if at is not None:
            notes.setdefault(at, []).append({"text": f'The law, as far as it was read, does not name "{idea["idea"]}": it is an idea of {idea["standard"]}.',
                                             "rests_on": list(idea["rests_on"])})
    for at, sentences in notes.items():
        report.sections[at]["blocks"].append({"kind": "text", "sentences": sentences})


def _texts_of(block: Mapping[str, Any]) -> list[str]:
    return [s["text"] for s in block["sentences"]] if block["kind"] == "text" else [cell for row in block["rows"] for cell in row["cells"]]


# ── what changed, and what the international institutions found ────────────────────────────────────────────────────
def _served(report: Report) -> dict[str, str]:
    """The main questions a change can matter for → their titles. "What changed?" is not one of them, for every change would
    serve it, unless all main questions ask that."""
    main = [q for q in report.questions if q["main"]]
    return {q["id"]: q["title"] for q in [q for q in main if not _ASKS_CHANGES.search(q["question"])] or main}


def _serving(report: Report, basis: Basis, block: Mapping[str, Any]) -> dict[str, Any]:
    """A block of a section on changes without the sentences and rows that serve no main question."""
    served, kept = _served(report), {}
    for name in ("sentences", "rows"):
        kept[name] = [e for e in block[name] if any(basis.statements[i]["question"] in served for i in e["rests_on"] if i in basis.statements)]
        lost = len(block[name]) - len(kept[name])
        report.given, report.out = report.given + lost, report.out + lost
        if lost:
            report.rules[check.NOT_SERVED] += lost
    return {**block, **kept}


def _changes(report: Report, basis: Basis, given: Sequence[Mapping[str, Any]]) -> None:
    served = _served(report)
    rows = [{"cells": [e["text"], served[e["question"]]], "rests_on": e["rests_on"]} for e in given
            if _kept(report, basis, [e["text"]], e["rests_on"], extra=[] if e["question"] in served else [check.NOT_SERVED])]
    if rows:
        report.sections.append({"heading": CHANGES_HEADING, "blocks": [{"kind": "table", "columns": ["What changed", "It matters for"], "rows": rows}]})


def _listed(said: Sequence[str]) -> str:
    return " and ".join([", ".join(said[:-1]), said[-1]] if len(said) > 1 else said)


def _international(report: Report, basis: Basis, given: Sequence[Mapping[str, Any]]) -> None:
    """Each finding names its institution and rests on that institution's own document, or on another one that names it; never
    on the press alone."""
    kept = []
    for e in given:
        quotes = [q for i in e["rests_on"] if i in basis.statements for q in basis.statements[i]["quotes"] if basis.documents[q["document"]].label != "press"]
        is_theirs = INSTITUTIONS[e["by"]].search(e["text"]) and any(
            institution(basis.documents[q["document"]].address) == e["by"] or INSTITUTIONS[e["by"]].search(f"{q['text']} {q['translation'] or ''}") for q in quotes)
        if _kept(report, basis, [e["text"]], e["rests_on"], extra=[] if is_theirs else [check.BASIS]):
            kept.append(e)
    report.international = tuple(name for name in INSTITUTIONS if any(e["by"] == name for e in kept))
    if kept:
        report.sections.append({"heading": INTERNATIONAL_HEADING.format(_listed(report.international)),
                                "blocks": [{"kind": "text", "sentences": [{"text": e["text"], "rests_on": e["rests_on"]} for e in kept]}]})


def _in_latin_letters(report: Report) -> Report:
    """What stays is written in Latin letters: a text whose letters cannot be was left out before."""
    def entry(e: Mapping[str, Any]) -> dict[str, Any]:
        return {name: latin.written(value) if isinstance(value, str) else [latin.written(cell) for cell in value] if name == "cells" else value for name, value in e.items()}

    def block(b: Mapping[str, Any]) -> dict[str, Any]:
        if b["kind"] == "text":
            return {**b, "sentences": [entry(e) for e in b["sentences"]]}
        return {**b, "columns": [latin.written(c) for c in b["columns"]], "rows": [entry(e) for e in b["rows"]]}

    report.in_short, report.glance = [entry(e) for e in report.in_short], [entry(e) for e in report.glance]
    report.sections = [{"heading": latin.written(section["heading"]), "blocks": [block(b) for b in section["blocks"]]} for section in report.sections]
    return report


# ── what is not covered ────────────────────────────────────────────────────────────────────────────────────────────
def _behind(report: Report) -> dict[str, list[str]]:
    """Each body or tool the report names → what of "who creates, owns and supervises it" no statement of the report tells. A
    body the editor did not list is found by its name in the text, and then nothing of it is told."""
    known, entries = {s["id"]: s for s in report.settled.statements}, _all_entries(report)
    text = t.flat(t.fold(" . ".join(x for e in entries for x in (e.get("text"), e.get("answer"), *e.get("cells", ())) if x)))
    used = {i for e in entries for i in e["rests_on"] if i in known}
    found: dict[str, Mapping[str, Any]] = {}
    for b in report.bodies:
        name = re.sub(r"^the\s+", "", latin.written(b["name"]), flags=re.IGNORECASE)
        if t.is_plain(name) and t.flat(t.fold(name)).casefold() in text.casefold():
            found[name] = b
    for m in _BODY.finditer(text):
        name = re.sub(r"^The\s+", "", re.split(r"\s(?:of|on|for)\s+the\s+", m[0])[-1])  # "Board of the Example Agency": the agency
        if " " in name and not _NOT_OF_THE_COUNTRY.search(name) and not any(name.casefold() in other.casefold() or other.casefold() in name.casefold() for other in found):
            found[name] = {"name": name, **{what: [] for what in plan.TELLS}}
    return {name: missing for name, b in found.items()
            if (missing := [what for what in plan.TELLS if not any(i in used and names_body(known[i], b["name"]) for i in b[what])])}


def not_covered(report: Report, record: check.Record) -> str | None:
    """The one line at the report's end: the questions without an answer, the main ones first, with the figure that was sought;
    the institutions whose findings are missing; and what is not known of the bodies the report names."""
    def title(q: Mapping[str, Any]) -> str:
        return q["title"] + (f" (the figure sought: {q['figure']})" if q["figure"] and q["figure"] != q["title"] else "")

    behind = _behind(report)
    missing = [title(q) for q in sorted(report.unanswered(), key=lambda q: not q["main"]) if q["body"] not in behind]
    refused = {institution(address) for address in record.refused}
    without = [name for name in INSTITUTIONS if name not in report.international]
    if without:
        closed = _listed([name for name in without if name in refused])
        missing.append(f"what {_listed(without)} found" + (f" (the site of {closed} could not be read, and no page read of the country's own authorities tells it)" if closed else ""))
    lines = [*missing, *(f"{name}: {', '.join(f'who {what} it' for what in whats)}" for name, whats in behind.items())]
    lines = [x if latin.is_latin(x) else "a question whose name cannot be written in Latin letters" for x in map(latin.written, lines)]
    kept: list[str] = []
    for n, line in enumerate(lines):
        if len("; ".join([*kept, line])) > MOST_NOT_COVERED:
            kept.append(f"and {len(lines) - n} more")
            break
        kept.append(line)
    return f"Not covered: {'; '.join(kept)}." if kept else None


# ── from the answers to the report ─────────────────────────────────────────────────────────────────────────────────
def basis_of(found: findings.Found, settled: doubts.Settled, made: plan.Plan, record: check.Record, request: Mapping[str, Any]) -> Basis:
    asked = [request["country"], *(request.get(name) or "" for name in ("topic", "own_topic", "focus")), made.official_language,
             f"{request['country']}n"]  # Georgia and Georgian; where it fits no country it is no word
    # The plan's own words are not here: the model that wrote it had seen outside text (security review of 2026-12-28, S5)
    return Basis({s["id"]: s for s in settled.statements}, found.sources, record.documents, _words(asked))


def judged(answers: Mapping[str, Any], given: Mapping[str, Sequence[str]], made: plan.Plan, record: check.Record, request: Mapping[str, Any]) -> Report:
    """The whole way: the check of the statements, the review with its corrections, the editor's text."""
    found = findings.final(answers, record, given)
    settled = doubts.settle(found.statements, [q["id"] for q in made.questions], answers, record)
    if not settled.statements:
        raise Refused("no_answer", "no statement stands", found)
    return edited(Report(found, settled, made.questions), answers.get(roles.EDITOR), basis_of(found, settled, made, record, request))


# ── the stored body ────────────────────────────────────────────────────────────────────────────────────────────────
def is_readable(title: str | None) -> bool:
    """A title a person would write: words, no address and no file's name."""
    return bool(title) and t.is_plain(title) and not _FILE_NAME.search(title) and sum(c.isalpha() for c in title) >= 4  # type: ignore[arg-type]


def _title(document: check.Document, said: Mapping[str, Any]) -> str:
    for title in (said.get("title"), document.title):
        if is_readable(title) and latin.is_latin(said_so := latin.written(" ".join(str(title).split()))):
            return said_so
    return f"{hosts.body(fetch.host(fetch.plain(document.address))) or PUBLISHERS[document.label]}: document"


def _date(said: str | None) -> str | None:
    written = latin.written(said) if said else None
    return written if written and latin.is_latin(written) else None


def _all_entries(report: Report) -> list[dict[str, Any]]:
    """Every sentence, line and row in the order a reader meets it."""
    return [*report.in_short, *report.glance, *(entry for section in report.sections for b in section["blocks"] for entry in b.get("sentences") or b["rows"])]


def words(report: Report) -> int:
    said = [x for entry in _all_entries(report) for x in (entry.get("text"), entry.get("answer"), *entry.get("cells", ())) if x]
    return sum(map(t.words, [*said, *(section["heading"] for section in report.sections)]))


def body(report: Report, record: check.Record, made: plan.Plan, given: Mapping[str, Sequence[str]], queries: Mapping[str, Sequence[str]],
         usage: Mapping[str, Mapping[str, Any]], country: str) -> dict[str, Any]:
    """The body, form 2: the page's part first, then `record`, which the page is never sent."""
    known = {s["id"]: s for s in report.settled.statements}
    numbers: dict[int, int] = {}  # document → its number in the text, by first appearance

    def cited(entry: Mapping[str, Any]) -> dict[str, Any]:
        documents = dict.fromkeys(q["document"] for i in entry["rests_on"] for q in known[i]["quotes"])
        return {**entry, "cites": sorted(numbers.setdefault(n, len(numbers) + 1) for n in documents)}

    in_short, glance = [cited(s) for s in report.in_short], [cited(line) for line in report.glance]
    sections = [{"heading": section["heading"], "blocks": [
        {**b, **({"sentences": [cited(s) for s in b["sentences"]]} if b["kind"] == "text" else {"rows": [cited(r) for r in b["rows"]]})}
        for b in section["blocks"]]} for section in report.sections]
    used = dict.fromkeys(i for entry in _all_entries(report) for i in entry["rests_on"])
    evidence = {i: [{"source": numbers[q["document"]], "article": known[i]["article"] if q["in_article"] else None, "text": q["text"], "translation": q["translation"]}
                    for q in known[i]["quotes"]] for i in used}
    sources = []
    for document, n in numbers.items():
        d, said = record.documents[document], report.found.sources.get(document) or {}
        sources.append({"n": n, "title": _title(d, said), "publisher": PUBLISHERS[d.label], "date": _date(said.get("date")), "address": d.address})
    left = gaps.after(made.questions, report.found.statements, [gaps.Session(ids, report.found.named[session], queries.get(session, ()))
                                                                for session, ids in given.items()], country)
    return {
        "form": 2, "mode": "overview", "language": "en", "in_short": in_short, "glance": glance, "sections": sections, "evidence": evidence,
        "sources": sources, "not_covered": not_covered(report, record),
        "record": {
            "counts": counts(report, record, given, queries, usage, [gap.question for gap in left]), "plan": made.kept(),
            "statements": report.settled.statements, "left_out": report.found.left_out, "doubts": report.settled.doubts,
            "refused": list(record.refused), "unreadable": list(record.unreadable), "not_found": report.found.not_found,
            "sessions": sessions(record, given, queries, usage), "measure": None},
    }


# ── what is counted ────────────────────────────────────────────────────────────────────────────────────────────────
def sessions(record: check.Record, given: Mapping[str, Sequence[str]], queries: Mapping[str, Sequence[str]],
             usage: Mapping[str, Mapping[str, Any]]) -> list[dict[str, Any]]:
    """What each session did, in numbers."""
    found = []
    for name in (n for n in roles.ALL if n in usage):
        places: dict[int, set[int]] = {}
        for p in record.parts:
            if p.session == name:
                places.setdefault(p.document, set()).update(range(p.start, p.start + len(p.text)))  # a passage read twice counts once
        found.append({"session": name, "questions": len(given.get(name, ())), "documents": len(places), "characters": sum(map(len, places.values())),
                      "searches": len(queries.get(name, ())), **{key: usage[name].get(key) for key in ("usd", "turns", "ms")}})
    return found


def counts(report: Report, record: check.Record, given: Mapping[str, Sequence[str]], queries: Mapping[str, Sequence[str]],
           usage: Mapping[str, Mapping[str, Any]], still_open: Sequence[str]) -> dict[str, Any]:
    each, unanswered = sessions(record, given, queries, usage), report.unanswered()
    outcomes = Counter(d["outcome"] for d in report.settled.doubts)
    return {
        "documents": len(record.documents), "characters": sum(s["characters"] for s in each), "searches": sum(s["searches"] for s in each),
        "questions": len(report.questions), "questions_answered": len(report.questions) - len(unanswered),
        "main_questions": sum(q["main"] for q in report.questions), "main_questions_answered": sum(q["main"] for q in report.questions) - sum(q["main"] for q in unanswered),
        "questions_open_without_three_searches": len(still_open),
        "statements": report.found.total, "statements_left_out": report.found.failed, "fields_not_established": report.found.fields,
        "sessions_without_an_answer": sum(named is None for named in report.found.named.values()),
        "doubted": len(report.settled.doubts), "corrected": outcomes[doubts.CORRECTED], "lost_to_doubts": report.settled.lost(),
        "operations_ignored": report.settled.ignored, "sentences": report.given, "sentences_left_out": report.out, "headings_replaced": report.headings,
        "words": words(report), "seconds": round(sum(s["ms"] or 0 for s in each) / 1000), "usd": round(sum(s["usd"] or 0 for s in each), 2),
        "sessions_without_a_price": sum(s["usd"] is None for s in each),
        "rules": dict(sorted((report.found.rules + report.rules).items())),
    }


def counted(body_: Mapping[str, Any]) -> list[str]:
    """The same for the run's public log: fixed words and numbers only."""
    found = body_["record"]["counts"]
    lines = [f"{name.replace('_', ' ')}: {value}" for name, value in found.items() if name != "rules"]
    lines += [f"rule broken, {rule}: {count}" for rule, count in found["rules"].items() if rule in form.RULES]
    return lines + [f"{s['session']}: " + ", ".join(f"{name} {s[name]}" for name in ("questions", "documents", "characters", "searches", "usd", "turns"))
                    for s in body_["record"]["sessions"]]
