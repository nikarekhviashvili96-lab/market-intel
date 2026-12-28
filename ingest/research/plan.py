"""The research plan (the owner's order of 2026-12-28, point 4; PLAN-0016, deviations): the lead researcher, a session of
its own, writes the questions of a report for any topic. This module holds the forms of its two answers and what code does
with them; nobody writes a list of questions for a topic by hand.

- `first` checks the plan, gives the ids (q1 is the most important) and evens out the sessions: one without a question or
  with more than MOST_OF_A_SESSION is no reason to refuse, it is put right and noted.
- `more` adds the questions of a later round. It can only add: a question of the plan is never changed or taken away.
- `read` checks a kept plan again where it comes back from another machine.
- A plan that is not as agreed is refused whole. `PlanError` names places and rules, never a word of a plan: it follows
  from the request, and the log is public.
- The plan is data in every later session. That a question is good, neutral and states no answer, no code can prove.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from ingest.research import form
from ingest.research import text as t

SESSIONS = 6  # reading sessions of the first round
MOST_OF_A_SESSION = 7
MAIN = (6, 12)  # how many questions are main ones
MOST_MORE = 10  # questions a later round may add
MOST = 50  # questions of a kept plan: the first plan's and those of two later rounds
MOVED, THERE_ALREADY = "questions moved to another session", "questions of a later round already in the plan"
_NOTE = re.compile(rf"(?:{MOVED}|{THERE_ALREADY}): \d{{1,2}}")
WHERE = ("law", "regulation", "authority page", "international report", "statistics", "news")


class PlanError(Exception):
    """A plan that is not as agreed: nothing is researched by it."""


@dataclass(frozen=True)
class Plan:
    official_language: str
    # {id, question, title, main, where, search_en, search_local, session}, the most important first; the session is None
    # for a question of a later round
    questions: tuple[dict[str, Any], ...]
    notes: tuple[str, ...] = ()  # what code put right, in fixed words and counts: it may stand in the public log

    def of(self, session: int) -> list[dict[str, Any]]:
        return [q for q in self.questions if q["session"] == session]

    def main(self) -> list[str]:
        return [q["id"] for q in self.questions if q["main"]]

    def kept(self) -> dict[str, Any]:
        """What goes into the stored record, and what `read` takes."""
        return {"official_language": self.official_language, "questions": [dict(q) for q in self.questions], "notes": list(self.notes)}


# ── the forms ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _object(**properties: Any) -> dict[str, Any]:
    return {"type": "object", "additionalProperties": False, "required": list(properties), "properties": properties}


def _list(items: dict[str, Any], least: int, most: int) -> dict[str, Any]:
    return {"type": "array", "items": items, "minItems": least, "maxItems": most}


def _text(most: int) -> dict[str, Any]:
    return {"type": "string", "minLength": 1, "maxLength": most}


_QUESTION = {
    "question": _text(300), "title": _text(80), "main": {"type": "boolean"},
    "where": _list({"type": "string", "enum": list(WHERE)}, 1, 4),
    "search_en": _list(_text(200), 1, 3), "search_local": _list(_text(200), 1, 3),
}
_LANGUAGE = _text(60)
SCHEMA = _object(official_language=_LANGUAGE,
                 questions=_list(_object(**_QUESTION, session={"type": "integer", "minimum": 1, "maximum": SESSIONS}), 15, 30))
MORE_SCHEMA = _object(questions=_list(_object(**_QUESTION), 0, MOST_MORE))
_KEPT = _object(official_language=_LANGUAGE, notes=_list(_text(100), 0, 4),
                questions=_list(_object(id=_text(4), **_QUESTION, session={"type": ["integer", "null"], "minimum": 1, "maximum": SESSIONS}), 15, MOST))


# ── the rules ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _hold(problems: Sequence[str]) -> None:
    if problems:
        raise PlanError(f"plan: {'; '.join(problems[:5])}")


def _is_line(said: str) -> bool:
    return t.is_plain(said) and said == " ".join(said.split())


def _same(said: str) -> str:
    """What two questions are compared by: letter forms, case, spaces and marks aside."""
    return " ".join("".join(c if c.isalnum() else " " for c in t.fold(said).casefold()).split())


def _problems(questions: Sequence[Mapping[str, Any]]) -> list[str]:
    found = []
    seen: set[str] = set()
    for n, q in enumerate(questions):
        if not all(map(_is_line, (q["question"], q["title"], *q["search_en"], *q["search_local"]))):
            found.append(f"questions[{n}]: not plain text on one line")
        if _same(q["question"]) in seen:
            found.append(f"questions[{n}]: the same as an earlier one")
        seen.add(_same(q["question"]))
    return found


def _main_problems(questions: Sequence[Mapping[str, Any]]) -> list[str]:
    count = sum(q["main"] for q in questions)
    return [] if MAIN[0] <= count <= MAIN[1] else [f"{count} main questions, not {MAIN[0]} to {MAIN[1]}"]


def _shared_out(sessions: Sequence[int]) -> list[int]:
    """The questions' sessions, evened out: while one session has none or another too many, the last question of the
    fullest one goes to the emptiest one. Between equals the first session."""
    given = list(sessions)
    while True:
        count = Counter({n: 0 for n in range(1, SESSIONS + 1)})
        count.update(given)
        full, empty = max(count, key=lambda n: (count[n], -n)), min(count, key=lambda n: (count[n], n))
        if count[empty] and count[full] <= MOST_OF_A_SESSION:
            return given
        given[len(given) - 1 - given[::-1].index(full)] = empty


# ── the lead researcher's answers ──────────────────────────────────────────────────────────────────────────────────
def first(answer: Any) -> Plan:
    """The plan of the first round."""
    _hold(form.shape_problems(answer, SCHEMA))
    questions = answer["questions"]
    _hold([*([] if _is_line(answer["official_language"]) else ["official_language: not plain text on one line"]),
           *_problems(questions), *_main_problems(questions)])
    before = [q["session"] for q in questions]
    after = _shared_out(before)
    moved = sum(a != b for a, b in zip(before, after, strict=True))
    return Plan(answer["official_language"], tuple({"id": f"q{n}", **q, "session": s} for n, (q, s) in enumerate(zip(questions, after, strict=True), 1)),
                (f"{MOVED}: {moved}",) if moved else ())


def more(plan: Plan, answer: Any) -> Plan:
    """The plan with the questions of a later round after its own. One that is there already is not added again: that is
    noted, not refused, for the lead researcher cannot be asked a second time."""
    _hold(form.shape_problems(answer, MORE_SCHEMA))
    known, new = {_same(q["question"]) for q in plan.questions}, []
    for q in answer["questions"]:
        if _same(q["question"]) not in known:
            new.append(q)
            known.add(_same(q["question"]))
    _hold(_problems(new))
    questions = (*plan.questions, *({"id": f"q{n}", **q, "session": None} for n, q in enumerate(new, len(plan.questions) + 1)))
    if len(questions) > MOST:
        raise PlanError("plan: too many questions")
    again = len(answer["questions"]) - len(new)
    return Plan(plan.official_language, questions, (*plan.notes, *((f"{THERE_ALREADY}: {again}",) if again else ())))


def read(found: Any) -> Plan:
    """A kept plan, checked as if nobody had checked it before: it may come out of a run's result."""
    _hold(form.shape_problems(found, _KEPT))
    questions = found["questions"]
    problems = [] if _is_line(found["official_language"]) else ["official_language: not plain text on one line"]
    if not all(map(_NOTE.fullmatch, found["notes"])):
        problems.append("a note of another form")
    problems += _problems(questions)
    if [q["id"] for q in questions] != [f"q{n}" for n in range(1, len(questions) + 1)]:
        problems.append("not the ids given here")
    planned = [q for q in questions if q["session"] is not None]
    if questions[:len(planned)] != planned or not 15 <= len(planned) <= 30:
        problems.append("not a first round and what was added to it")
    problems += _main_problems(planned)
    count = Counter(q["session"] for q in planned)
    if any(not 1 <= count[n] <= MOST_OF_A_SESSION for n in range(1, SESSIONS + 1)):
        problems.append("not every session has 1 to 7 questions")
    _hold(problems)
    return Plan(found["official_language"], tuple(questions), tuple(found["notes"]))
