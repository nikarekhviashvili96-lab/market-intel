"""The research plan (the owner's order of 2026-12-28, point 4; PLAN-0016, deviations): the lead researcher, a session of
its own, writes the questions of a report for any topic. This module holds the forms of its two answers and what code does
with them; nobody writes a list of questions for a topic by hand.

- `first` checks the plan, gives the ids (q1 is the most important) and evens out the sessions: one without a question or
  with more than MOST_OF_A_SESSION is no reason to refuse, it is put right and noted. A plan with more questions than all
  sessions together may get is refused.
- `more` adds the questions of a later round. It can only add: a question of the plan is never changed or taken away.
- `read` checks a kept plan again where it comes back from another machine.
- `fixed`: the questions code itself writes for one topic (banking.py). They stand first, in their order, main and in their own
  words, whatever the lead researcher wrote; it gives them search words and adds up to MOST_OWN of its own.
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

from ingest.research import claims, form
from ingest.research import text as t

SESSIONS = 5  # reading sessions of the first round
# What a reading session can answer within its limit (the owner's order of 2026-12-30, point 3). In the runs 52496552705 and
# 52595013846 a question cost 0.41 and 0.38 US dollars on average, the lost sessions counted, and one of the lost ones had 4
# at the old limit of 2.00. A session now reads for up to 1.95 before it must write (pace.py).
MOST_OF_A_SESSION = 4
FIRST = (15, SESSIONS * MOST_OF_A_SESSION)  # questions of the first round
MAIN = (6, 12)  # how many questions are main ones
MOST_MORE = 10  # questions a later round may add
MOST = 50  # questions of a kept plan: the first plan's, those a later round added and those code asks itself
MOST_BODIES = 9  # bodies and tools code asks about after the first round
FINDINGS = "Findings of "  # how the title of code's question about an international body's findings begins
TELLS = ("creates", "owns", "supervises")  # what a reader must know of each
MOVED, THERE_ALREADY = "questions moved to another session", "questions of a later round already in the plan"
PUT_BACK, TOO_MANY = "fixed questions put back by code", "questions beyond those that may be added"
MOST_OWN = 6  # beside fixed questions
_NOTE = re.compile(rf"(?:{MOVED}|{THERE_ALREADY}|{PUT_BACK}|{TOO_MANY}): \d{{1,2}}")
_FIXED = ("question", "title", "main", "figure", "where", "session")  # of a fixed question no word is the lead researcher's
WHERE = ("law", "regulation", "authority page", "international report", "statistics", "news")


_WHO = re.compile(r"\b(?:own(?:s|ers?|ership|ed\s+by)|shareholders?|founde(?:rs?|d)|founding|creat(?:es|ed|ion|or)|established\s+by|who\s+(?:supervises|oversees|watches))\b"
                  r"|მფლობელ|მესაკუთრ|დამფუძნებ|აქციონერ|ვინ\s+(?:შექმნა|ქმნის|ფლობს)", re.IGNORECASE)


def asks_who(request: Mapping[str, Any]) -> bool:
    """The owner's own words ask who created, owns or watches over a body: only then code asks for it and names it as missing
    (his order of 2026-12-30, point 6)."""
    return any(_WHO.search(request.get(name) or "") for name in ("own_topic", "focus"))


class PlanError(Exception):
    """A plan that is not as agreed: nothing is researched by it."""


@dataclass(frozen=True)
class Plan:
    official_language: str
    # {id, question, title, main, figure, where, search_en, search_local, session, body}, the most important first; the
    # session is None for a question of a later round. `figure`: what figure the answer must hold, None for a question that
    # asks for none; `body`: the body or tool a question of code asks about (about_bodies)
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
    "figure": {**_text(120), "type": ["string", "null"]},
    "where": _list({"type": "string", "enum": list(WHERE)}, 1, 4),
    "search_en": _list(_text(200), 1, 3), "search_local": _list(_text(200), 1, 3),
}
_LANGUAGE = _text(60)
SCHEMA = _object(official_language=_LANGUAGE,
                 questions=_list(_object(**_QUESTION, session={"type": "integer", "minimum": 1, "maximum": SESSIONS}), *FIRST))
MORE_SCHEMA = _object(questions=_list(_object(**_QUESTION), 0, MOST_MORE))
_KEPT = _object(official_language=_LANGUAGE, notes=_list(_text(100), 0, 4),
                questions=_list(_object(id=_text(4), **{**_QUESTION, "title": _text(160), "search_local": _list(_text(200), 0, 3)},
                                        session={"type": ["integer", "null"], "minimum": 1, "maximum": SESSIONS},
                                        body={**_text(100), "type": ["string", "null"]}), FIRST[0], MOST))


# ── the rules ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _hold(problems: Sequence[str]) -> None:
    if problems:
        raise PlanError(f"plan: {'; '.join(problems[:5])}")


def _is_line(said: str) -> bool:
    return t.is_plain(said) and said == " ".join(said.split())


# "site:bank.example" in words for a search: the lead researcher is asked to name the supervisor's own site so (skills/lead-researcher.md)
_SITE = re.compile(r"(?<![^\s(])site: ?(?:https?://)?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:/[A-Za-z0-9_-]+)*/?(?![^\s)])", re.IGNORECASE)


def _is_search(said: str) -> bool:
    """Words for a search: plain text on one line, in which a site may be named with "site:"; no other address."""
    return said == " ".join(said.split()) and t.is_plain(rest := _SITE.sub("", said)) and any(c.isalnum() for c in rest)


def _with_searches(q: Mapping[str, Any]) -> dict[str, Any]:
    """The question without the search words that cannot be used; its title stands for them when none is left: a plan is not
    lost for a search."""
    return {**q, **{name: [said for said in q[name] if _is_search(said)] or [q["title"]] for name in ("search_en", "search_local")}}


def _same(said: str) -> str:
    """What two questions are compared by: letter forms, case, spaces and marks aside."""
    return " ".join("".join(c if c.isalnum() else " " for c in t.fold(said).casefold()).split())


def _problems(questions: Sequence[Mapping[str, Any]]) -> list[str]:
    found = []
    seen: set[str] = set()
    for n, q in enumerate(questions):
        if not all(map(_is_line, (q["question"], q["title"], *(q[name] for name in ("figure", "body") if q.get(name))))) or not all(map(_is_search, (*q["search_en"], *q["search_local"]))):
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
def first(answer: Any, fixed: Sequence[Mapping[str, Any]] = ()) -> Plan:
    """The plan of the first round."""
    _hold(form.shape_problems(answer, SCHEMA))
    questions = [_with_searches(q) for q in answer["questions"]]
    _hold([*([] if _is_line(answer["official_language"]) else ["official_language: not plain text on one line"]),
           *_problems(questions), *([] if fixed else _main_problems(questions))])
    if fixed:
        return _around(fixed, answer["official_language"], questions)
    before = [q["session"] for q in questions]
    after = _shared_out(before)
    moved = sum(a != b for a, b in zip(before, after, strict=True))
    return Plan(answer["official_language"], tuple({"id": f"q{n}", **_with_figure(q), "session": s, "body": None} for n, (q, s) in enumerate(zip(questions, after, strict=True), 1)),
                (f"{MOVED}: {moved}",) if moved else ())


def _around(fixed: Sequence[Mapping[str, Any]], official_language: str, given: Sequence[Mapping[str, Any]]) -> Plan:
    """The fixed questions with the search words the lead researcher gave them, then its own, each to the session that has the least.
    A fixed one is known by its title or its words; one that is not there is put back with code's own searches."""
    names = [{_same(f["title"]), _same(f["question"])} for f in fixed]
    said = [next((q for q in given if {_same(q["title"]), _same(q["question"])} & own), None) for own in names]
    whole = [{**f, "search_en": list(q["search_en"] if q else f["search_en"]), "search_local": list(q["search_local"] if q else f["search_en"][:3])} for f, q in zip(fixed, said, strict=True)]
    known = set().union(*names)
    own = [q for q in given if not {_same(q["title"]), _same(q["question"])} & known]
    count = Counter(f["session"] for f in fixed)
    for q in own[:MOST_OWN]:
        session = min(range(1, SESSIONS + 1), key=lambda n: (count[n], n))
        count[session] += 1
        whole.append({**q, "main": False, "session": session})
    counts = ((PUT_BACK, sum(q is None for q in said)), (TOO_MANY, len(own[MOST_OWN:])))
    return Plan(official_language, tuple({"id": f"q{n}", **(q if n <= len(fixed) else _with_figure(q)), "body": None} for n, q in enumerate(whole, 1)),
                tuple(f"{note}: {n}" for note, n in counts if n))


def more(plan: Plan, answer: Any) -> Plan:
    """The plan with the questions of a later round after its own. One that is there already is not added again: that is
    noted, not refused, for the lead researcher cannot be asked a second time."""
    _hold(form.shape_problems(answer, MORE_SCHEMA))
    known, new = {_same(q["question"]) for q in plan.questions}, []
    for q in map(_with_searches, answer["questions"]):
        if _same(q["question"]) not in known:
            new.append(q)
            known.add(_same(q["question"]))
    _hold(_problems(new))
    questions = _added(plan, [{**_with_figure(q), "body": None} for q in new])
    if len(questions) > MOST:
        raise PlanError("plan: too many questions")
    again = len(answer["questions"]) - len(new)
    return Plan(plan.official_language, questions, (*plan.notes, *((f"{THERE_ALREADY}: {again}",) if again else ())))


def _with_figure(q: Mapping[str, Any]) -> dict[str, Any]:
    """A question that plainly asks for an amount, a limit or a size is marked as one, whatever the lead researcher said."""
    return {**q, "figure": q["figure"] or (q["title"] if claims.asks_a_figure(q["question"]) else None)}


def _added(plan: Plan, questions: Sequence[Mapping[str, Any]]) -> tuple[dict[str, Any], ...]:
    return (*plan.questions, *({"id": f"q{n}", **q, "session": None} for n, q in enumerate(questions, len(plan.questions) + 1)))


def _asked_by_code(plan: Plan, questions: Sequence[Mapping[str, Any]]) -> Plan:
    """The plan with questions code writes itself; one that is there already, that does not hold or that finds no room is passed over."""
    known, new = {_same(q["question"]) for q in plan.questions}, []
    for q in questions:
        whole = {"main": False, "figure": None, **q}
        if _same(q["question"]) not in known and not _problems([whole]) and len(plan.questions) + len(new) < MOST:
            known.add(_same(q["question"]))
            new.append(whole)
    return Plan(plan.official_language, _added(plan, new), plan.notes)


def about_bodies(plan: Plan, bodies: Sequence[Mapping[str, Any]]) -> Plan:
    """The owner's order of 2026-12-29, point 2: for each body or tool the findings name, a question about what is not yet
    known of it. `bodies`: {name, local, missing}, missing being some of TELLS."""
    def question(body: Mapping[str, Any]) -> dict[str, Any]:
        name, asked = body["name"], [f"who {what} it" for what in body["missing"]]
        return {"question": f"About {name}: {', '.join(asked)}, and by which law or decision?", "title": f"{name}: {', '.join(asked)}", "body": name,
                "where": ["law", "authority page"], "search_en": [f"{name} established by law", f"{name} owner supervision"],
                "search_local": [body["local"]] if body["local"] else []}

    return _asked_by_code(plan, [question(body) for body in bodies if body["missing"]])


def about_findings(plan: Plan, bodies: Sequence[str]) -> Plan:
    """Point 6: the same findings looked for where they may be read, when the sites of these bodies refused."""
    said = " and ".join([", ".join(bodies[:-1]), bodies[-1]] if len(bodies) > 1 else bodies)
    return _asked_by_code(plan, [{
        "question": f"What did {said} find on this topic, as the country's own authority tells it on its pages, their own sites having refused?",
        "title": f"{FINDINGS}{said}, from the authority's own pages", "body": None, "where": ["authority page", "news"],
        "search_en": [f"{body} assessment recommendations" for body in bodies][:3], "search_local": []}] if bodies else [])


def read(found: Any, fixed: Sequence[Mapping[str, Any]] = ()) -> Plan:
    """A kept plan, checked as if nobody had checked it before: it may come out of a run's result."""
    least, most = (len(fixed), len(fixed) + MOST_OWN) if fixed else FIRST
    _hold(form.shape_problems(found, {**_KEPT, "properties": {**_KEPT["properties"], "questions": {**_KEPT["properties"]["questions"], "minItems": least}}}))
    questions = found["questions"]
    problems = [] if _is_line(found["official_language"]) else ["official_language: not plain text on one line"]
    if not all(map(_NOTE.fullmatch, found["notes"])):
        problems.append("a note of another form")
    problems += _problems(questions)
    if [q["id"] for q in questions] != [f"q{n}" for n in range(1, len(questions) + 1)]:
        problems.append("not the ids given here")
    planned = [q for q in questions if q["session"] is not None]
    if any(q["body"] is not None or not q["search_local"] or len(q["title"]) > 80 for q in planned):
        problems.append("a question of the first round of another form")
    if questions[:len(planned)] != planned or not least <= len(planned) <= most:
        problems.append("not a first round and what was added to it")
    problems += _main_problems(planned)
    if fixed and ([{name: q[name] for name in _FIXED} for q in planned[:len(fixed)]] != [{name: f[name] for name in _FIXED} for f in fixed] or any(q["main"] for q in planned[len(fixed):])):
        problems.append("not the fixed questions of its topic")
    count = Counter(q["session"] for q in planned)
    if any(not 1 <= count[n] <= MOST_OF_A_SESSION for n in range(1, SESSIONS + 1)):
        problems.append(f"not every session has 1 to {MOST_OF_A_SESSION} questions")
    _hold(problems)
    return Plan(found["official_language"], tuple(questions), tuple(found["notes"]))
