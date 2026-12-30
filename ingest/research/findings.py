"""The answers of the sessions that work by a research plan (the owner's order of 2026-12-28, points 4 and 5): their form
and their check. Every rule for one statement is the one of check.py; what differs is what a statement belongs to: a
question of the plan, not a part of a fixed form.

- A statement may name only a question its own session was given; code looks that up (security review of 2026-12-28, U2).
- An answer that is missing, that has another form or that holds nothing of a session that read nothing costs its session, not the report: its questions are open and go out again.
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

from ingest.research import check, claims, form, gaps, roles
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


@dataclass
class Found(check.Report):
    """What the rounds found so far. `row` of a statement holds its official grade, when it has one that stands."""

    sources: dict[int, dict[str, Any]] = field(default_factory=dict)  # document → what a session said of it
    named: dict[str, list[dict[str, Any]] | None] = field(default_factory=dict)  # session → its `open`; None: no answer

    def fail(self, given: Mapping[str, Any], rules: Sequence[str]) -> None:
        super().fail(given, rules)
        self.left_out[-1]["question"] = given["question"] if t.is_plain(given["question"]) else None  # it is stored


def _figure_rules(s: Mapping[str, Any], read: check._Read) -> list[str]:
    """The figure stands in a quotation or its translation as it is written, with its unit; its date, where it has one, has a
    year and no number that the documents do not hold."""
    value, date = s["figure"]["value"], s["figure"]["date"]
    stands = claims.is_figure(value) and any(
        any(t.field_stands_at(value, run.flat, i, j) for run, i, j in read.quote_places(q)) or q["translation"] and t.field_stands(value, q["translation"])
        for q in s["quotes"])
    dated = date is None or t.has_year(date) and not t.long_numbers(date) - read.numbers(s["documents"])
    return [*([] if stands else ["field value"]), *([] if dated else ["field date"])]


def figure_date(s: Mapping[str, Any], sources: Mapping[int, Mapping[str, Any]]) -> str | None:
    """The date of a statement's figure as a reader is told it. A figure in a law or a regulation without a date of its own is
    that of the version read, with that version's date when it is known."""
    if s["figure"]["date"] or s["level"] not in ("law", "regulation"):
        return s["figure"]["date"]
    said = [(sources.get(q["document"]) or {}).get(name) for q in s["quotes"] for name in ("version", "text_date", "date")]
    known = next((x for x in said if x and t.has_year(x)), None)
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
    elif not (broken := check._statement_rules(s, read, {})):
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


def check_answers(answers: Mapping[str, Any], record: check.Record, given: Mapping[str, Sequence[str]]) -> Found:
    """The answers of the sessions that ran, checked: `given` names each of them with the questions it had. The limit on how
    many statements may fall is not asked here but by who ends the rounds (`check.Report.hold_the_limit`)."""
    found = Found(check.Request("overview"), [])
    for session in (name for name in roles.ROUNDS if name in given):
        answer = answers.get(session)
        if answer is None or form.shape_problems(answer, SCHEMA):
            found.named[session] = None
            continue
        read = check._Read(record, session)
        if not answer["statements"] and not read.runs:  # it read nothing at all, so it answered nothing: its questions go out again
            found.named[session] = None
            continue
        for s in copy.deepcopy(answer["statements"]):
            found.total += 1
            s = {"id": f"s{found.total}", "session": session, **s}
            if statement_holds(s, read, found, given[session]):
                found.statements.append(s)
        for said in answer["sources"]:
            source = _source(said, read, found)
            if source and not (found.sources.get(said["document"]) or {}).get("title"):
                found.sources[said["document"]] = source
        found.named[session] = answer["open"]
        for line in answer["not_found"]:
            if broken := check.line_rules(line):
                found.lines += 1
                found.note(f"not found of {session}", broken[:1])
            elif line not in found.not_found:
                found.not_found.append(line)
    return found


def hold_the_main_questions(statements: Sequence[Mapping[str, Any]], questions: Sequence[Mapping[str, Any]], found: Found) -> None:
    """No report without a statement, or when more than half of the main questions have no answer (the owner's order of
    2026-12-30, point 4). With half of them or fewer it is shown, and each stands under "Not covered". Here a question has no
    answer when no statement names it. One with statements but without the figure it asks for refuses nothing: it goes out
    again (gaps.answered with the questions) and is named under "Not covered" (report.not_covered)."""
    main, there = [q["id"] for q in questions if q["main"]], gaps.answered(statements)
    if not statements or 2 * sum(q not in there for q in main) > len(main):
        raise check.Refused("no_answer", "the main questions", found)


def count_the_main_questions(statements: Sequence[Mapping[str, Any]], questions: Sequence[Mapping[str, Any]], found: Found,
                             given: Mapping[str, Sequence[str]], queries: Mapping[str, Sequence[str]], country: str) -> None:
    """In which state each main question is, counted for the log before anything may refuse the report."""
    sessions = [gaps.Session(ids, found.named[session], queries.get(session, ())) for session, ids in given.items()]
    found.main_states = gaps.main_states(questions, statements, sessions, country)


def final(answers: Mapping[str, Any], record: check.Record, given: Mapping[str, Sequence[str]], questions: Sequence[Mapping[str, Any]],
          queries: Mapping[str, Sequence[str]], country: str) -> Found:
    """What the rounds found together, or no report: more than half of the statements left out, or more than half of the main
    questions without a statement. A session that ended without an answer costs no more than its own questions."""
    found = check_answers(answers, record, given)
    count_the_main_questions(found.statements, questions, found, given, queries, country)
    found.hold_the_limit()
    hold_the_main_questions(found.statements, questions, found)
    return found
