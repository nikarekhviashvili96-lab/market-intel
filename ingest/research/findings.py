"""The answers of the sessions that work by a research plan (the owner's order of 2026-12-28, points 4 and 5): their form
and their check. Every rule for one statement is the one of check.py; what differs is what a statement belongs to: a
question of the plan, not a part of a fixed form.

- A statement may name only a question its own session was given; code looks that up (security review of 2026-12-28, U2).
- An answer that is missing, that has another form or that holds nothing of a session that read nothing costs its session, not the report: its questions are open and go out again.
  Of an answer of another form the entries that hold the form are checked like all others, so that nothing found is thrown
  away (the owner's order of 2026-12-30, evening); an entry that does not is a statement left out.
- Statements get their ids here, session after session in the order they run, so that a later round adds and never
  renumbers.
- What a session says of a document (its title in English, its date and version, which text it read) is kept only where it
  read the document, and each number of it must stand there.
"""

from __future__ import annotations

import copy
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from ingest.research import banking, check, claims, fields, figures, form, gaps, roles
from ingest.research import text as t

_GRADE = ("principle", "grade", "date", "edition")
APPLIES = ("now", "later")  # a change already adopted for a later date is part of the answer, never the whole of it
_SAID_OF_A_SOURCE = ("date", "version", "text_date")
STATEMENT = form.object_of(
    question=form.text_of(4), text=form.text_of(900), level=form.or_null(form.choice("law", "regulation", "guidance")),
    documents=form.list_of(form.NUMBER, 6, 1), article=form.or_null(form.text_of(120)),
    quotes=form.list_of(form.object_of(document=form.NUMBER, text=form.text_of(1_500), translation=form.or_null(form.text_of(2_500))), 4, 1),
    figure=form.or_null(form.object_of(value=form.text_of(120), date=form.or_null(form.text_of(60)), applies=form.choice(*APPLIES))),
    grade_row=form.or_null(form.object_of(**{name: form.text_of(120) for name in _GRADE})))
SCHEMA = form.object_of(
    statements=form.list_of(STATEMENT, 80),
    sources=form.list_of(form.object_of(
        document=form.NUMBER, title=form.text_of(200), date=form.or_null(form.text_of(60)), version=form.or_null(form.text_of(120)),
        read=form.choice("original", "official translation", "unofficial translation"), text_date=form.or_null(form.text_of(60))), 25),
    open=form.list_of(form.object_of(question=form.text_of(4), searches=form.list_of(form.text_of(400), 8, 1)), 40),
    not_found=form.list_of(form.text_of(200), 20))
# The figures of the one topic that has tables of its own (banking.py). The schema stands in the run's public log, so it is the same
# for every topic; an answer without them is whole.
_WITHOUT_FIELDS = {**SCHEMA, "properties": dict(SCHEMA["properties"])}
SCHEMA["properties"]["fields"] = fields.FIELDS
SCHEMA["properties"]["refused_for"] = banking.REFUSED_FOR  # which figures were sought at an address that refused (banking.refused)


@dataclass
class Found(check.Report):
    """What the rounds found so far. `row` of a statement holds its official grade, when it has one that stands."""

    sources: dict[int, dict[str, Any]] = field(default_factory=dict)  # document → what a session said of it
    named: dict[str, list[dict[str, Any]] | None] = field(default_factory=dict)  # session → its `open`; None: no answer
    bank: fields.Checked = field(default_factory=fields.Checked)  # the figures of a "Banking Sector Overview"
    checked: int = 0  # the statements that were checked: their ids count on from here, and a lost entry takes none

    def fail(self, given: Mapping[str, Any], rules: Sequence[str]) -> None:
        super().fail(given, rules)
        self.left_out[-1]["question"] = given["question"] if t.is_plain(given["question"]) else None  # it is stored


def _places(s: Mapping[str, Any], read: check._Read) -> list[tuple[str, int, int]]:
    """Where the statement's quotations stand in what was read, and their translations: (folded text, start, end)."""
    found = [(run.folded, i, j) for q in s["quotes"] for run, i, j in read.quote_places(q)]
    return found + [(said, 0, len(said)) for q in s["quotes"] if q["translation"] and (said := t.fold(q["translation"]))]


def _broken(s: Mapping[str, Any], read: check._Read) -> list[str]:
    """The rules by which a whole statement fails. A number of its sentence that no document has in these signs still stands
    when a quotation has the same amount with the same unit in another way of writing."""
    broken = check._statement_rules(s, read, {})
    if "numbers" in broken:
        known = read.numbers(s["documents"])
        others = [q["translation"] for q in s["quotes"] if q["translation"]]
        if not any(t.long_numbers(x) - known for x in others) and not t.long_numbers(s["text"]) - known - figures.proved_otherwise(s["text"], _places({"quotes": [{**q, "translation": None} for q in s["quotes"]]}, read)):
            broken.remove("numbers")
    return broken


def _figure_rules(s: Mapping[str, Any], read: check._Read) -> list[str]:
    """The figure stands in a quotation or its translation with its number and its unit, as it is written or in another way of
    writing the same (figures.stands). Its letters alone do not carry it: "4%" does not stand in "not 4%", nor "USD 100" in
    "USD 100 lakh" (figures.denied). Where all that differs is a currency name that several countries share, the source's
    own form is the figure ("$1,000", never a guessed "USD 1,000"); and where the field does not hold at all, the one amount
    of the statement's own sentence that does. Its date, where it has one, has a year and no number that the documents do
    not hold."""
    value, date = s["figure"]["value"], s["figure"]["date"]
    there = _places(s, read)
    stands = claims.is_figure(value) and any(
        t.field_stands_at(value, t.flat(folded), i, j) and not figures.denied(value, folded, i, j) or figures.stands(value, folded, i, j) for folded, i, j in there)
    if not stands:
        told = next((shown for place in there if (shown := figures.as_the_source(value, *place))), None) if claims.is_figure(value) else None
        if told := told or figures.of_the_sentence(s["text"], there):
            s["figure"], stands = {**s["figure"], "value": told}, True
    dated = date is None or t.has_year(date) and not t.long_numbers(date) - read.numbers(s["documents"])
    return [*([] if stands else ["field value"]), *([] if dated else ["field date"])]


def figure_date(s: Mapping[str, Any], sources: Mapping[int, Mapping[str, Any]]) -> str | None:
    """The date of a statement's figure as a reader is told it. A figure in a law or a regulation without a date of its own is
    that of the version read, with that version's date when it is known: only the date, for the rest of what a session says of a
    version is its own words, and code writes this one into the report (security review of 2026-12-30, S4)."""
    if s["figure"]["date"] or s["level"] not in ("law", "regulation"):
        return s["figure"]["date"]
    said = [(sources.get(q["document"]) or {}).get(name) for q in s["quotes"] for name in ("version", "text_date", "date")]
    known = next((date for x in said if x and (date := t.date_in(x))), None)
    return "in the version read" + (f" ({known})" if known else "")


def statement_holds(s: dict[str, Any], read: check._Read, found: Found, questions: Sequence[str]) -> bool:
    """Checks one statement in place. False when it is left out."""
    s["documents"] = list(dict.fromkeys([*s["documents"], *(q["document"] for q in s["quotes"])]))
    s["row"] = {"name": None, **grade} if (grade := s.pop("grade_row")) else None
    given, in_row = copy.deepcopy(s), []
    if not check._is_plain(s):
        broken = [check.PLAIN_TEXT]
    elif s["question"] not in questions:
        broken = [check.OTHER_QUESTION]
    elif any(n not in read.runs for n in s["documents"]):
        broken = [check.DOCUMENT_NOT_READ]
    elif not (broken := _broken(s, read)):
        if s["article"] is not None and not check._article_stands(s["article"], s, read):
            s["article"] = None
            in_row.append("field article")
        if s["figure"] and (wrong := _figure_rules(s, read)):
            s["figure"] = None if "field value" in wrong else {**s["figure"], "date": None}  # without a date it is still the figure
            in_row += wrong
        if s["level"] in ("law", "regulation") and all(read.label(q["document"]) == "international" for q in s["quotes"]):
            s["level"] = None  # what an international body writes is no passage of the law
            in_row.append(check.NO_LAW)
        if s["row"]:
            in_row += check._grade_row(s, read)
            s["row"] = s["row"] if s["row"]["grade"] else None
        if check._grade_in_prose(s, {"id": "p9" if given["row"] else ""}):
            broken = ["grade in prose"]
    if broken:
        found.fail(given, broken)
        return False
    if in_row:
        found.correct(s["id"], in_row, len(in_row))
    for quote in s["quotes"]:  # a statement may quote two documents, and the article stands in one of them
        quote["in_article"] = s["article"] is not None and check._article_stands(s["article"], {**s, "quotes": [quote]}, read)
    s["press"] = not check._not_press(s, read)
    return True


def _source(said: Mapping[str, Any], read: check._Read, found: Found) -> dict[str, Any] | None:
    """What a session says of a document it read, without the fields that do not hold. None when nothing may be kept."""
    number = said["document"]
    if number not in read.runs:
        found.dropped_links += 1
        return None
    known = read.numbers([number])

    def holds(value: str) -> bool:
        return t.is_plain(value) and not t.long_numbers(value) - known and not t.says_absent(value)

    kept = {name: said[name] if said[name] is None or holds(said[name]) else None for name in ("title", *_SAID_OF_A_SOURCE)}
    found.fields += sum(said[name] is not None and value is None for name, value in kept.items())
    return {**kept, "read": said["read"]}


def _readable(answer: Any, found: Found) -> dict[str, Any] | None:
    """Of an answer that has not the agreed form: the entries that have it, each by the same schema. A statement without it is
    counted as left out; what stands beyond the form's own number of entries too. None when there is nothing to read."""
    if not isinstance(answer, dict) or not isinstance(answer.get("statements"), list):
        return None

    def well_formed(name: str) -> list[Any]:
        wanted, given = SCHEMA["properties"][name], answer.get(name)
        return [x for x in given[:wanted["maxItems"]] if not form.shape_problems(x, wanted["items"])] if isinstance(given, list) else []

    kept = {name: well_formed(name) for name in ("statements", "sources", "not_found")}
    lost = len(answer["statements"]) - len(kept["statements"])
    found.total, found.failed = found.total + lost, found.failed + lost
    if lost:
        found.rules[check.ANSWER_SHAPE] += lost
    return {**kept, "open": []}


def _holds(s: dict[str, Any], read: check._Read, found: Found, questions: Sequence[str]) -> bool:
    """`statement_holds`, where a fault of the check itself costs the one statement it met: what was not checked to the end does
    not stand."""
    given = copy.deepcopy(s)
    try:
        return statement_holds(s, read, found, questions)
    except check.FAULTS:
        given["row"] = given.pop("grade_row", None)
        found.fail(given, [check.CHECK_STOPPED])
        return False


def check_answers(answers: Mapping[str, Any], record: check.Record, given: Mapping[str, Sequence[str]], with_fields: bool = False) -> Found:
    """The answers of the sessions that ran, checked: `given` names each of them with the questions it had. The limit on how
    many statements may fall is no limit any more, but a line on the page (report.why). `with_fields`: the plan is one of the
    topic with tables of its own (banking.py); only then are figures given as fields looked at."""
    found = Found(check.Request("overview"), [])
    for session in (name for name in roles.ROUNDS if name in given):
        answer = answers.get(session)
        given_fields = answer.get("fields") if isinstance(answer, dict) else None
        if isinstance(answer, dict):  # a figure of another form is a figure left out, never a lost answer
            answer = {name: value for name, value in answer.items() if name not in ("fields", "refused_for")}
        is_whole = answer is not None and not form.shape_problems(answer, _WITHOUT_FIELDS)
        if not is_whole and (answer := _readable(answer, found)) is None:
            found.named[session] = None
            continue
        read = check._Read(record, session)
        if not answer["statements"] and not read.runs:  # it read nothing at all, so it answered nothing: its questions go out again
            found.named[session] = None
            continue
        for s in copy.deepcopy(answer["statements"]):
            found.total += 1
            found.checked += 1
            s = {"id": f"s{found.checked}", "session": session, **s}
            if _holds(s, read, found, given[session]):
                found.statements.append(s)
        if with_fields:
            found.statements += banking.check_fields(given_fields, read, given[session], session, found.bank)
            own = [s for s in found.statements if s["session"] == session and "field" not in s]
            found.statements += banking.from_the_text(own, read, given[session], session, found.bank)
        for said in answer["sources"]:
            source = _source(said, read, found)
            if source and not (found.sources.get(said["document"]) or {}).get("title"):
                found.sources[said["document"]] = source
        found.named[session] = answer["open"] if is_whole else None  # its questions go out again, as those of any lost session
        for line in answer["not_found"]:
            if broken := check.line_rules(line):
                found.lines += 1
                found.note(f"not found of {session}", broken[:1])
            elif line not in found.not_found:
                found.not_found.append(line)
    return found


def hold_a_statement(statements: Sequence[Mapping[str, Any]], found: Found) -> None:
    """No report without a statement that stands. How many main questions are open refuses nothing: with more than half of them
    the report is shown as a partial one (report.standing; the owner's second order of 2026-12-30)."""
    if not statements:
        raise check.Refused("no_answer", "no statement stands", found)


def count_the_main_questions(statements: Sequence[Mapping[str, Any]], questions: Sequence[Mapping[str, Any]], found: Found,
                             given: Mapping[str, Sequence[str]], queries: Mapping[str, Sequence[str]], country: str) -> None:
    """In which state each main question is, counted for the log before anything may refuse the report."""
    sessions = [gaps.Session(ids, found.named[session], queries.get(session, ())) for session, ids in given.items()]
    found.main_states = gaps.main_states(questions, statements, sessions, country)


def final(answers: Mapping[str, Any], record: check.Record, given: Mapping[str, Sequence[str]], questions: Sequence[Mapping[str, Any]],
          queries: Mapping[str, Sequence[str]], country: str) -> Found:
    """What the rounds found together, or no report when no statement stands. How many were left out refuses nothing: with more
    than half of them the others are shown and the report says so (report.why; the owner's order of 2026-12-30, evening). A
    session that ended without an answer costs no more than its own questions."""
    found = check_answers(answers, record, given, with_fields=banking.holds(questions))
    count_the_main_questions(found.statements, questions, found, given, queries, country)
    hold_a_statement(found.statements, found)
    return found
