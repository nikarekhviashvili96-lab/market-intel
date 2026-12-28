"""The topic playbooks (the owner's order of 2026-12-28; PLAN-0016, deviations): what must be answered for a topic, as
neutral questions with their points, each given to one of the six reading sessions. A method (skills.py) says how to work.

- `load` reads a topic's file of `playbooks/`. A topic without one, and a topic in the owner's own words, gets its list
  from the session `plan`: `SCHEMA` is that session's answer, `made` checks it and gives the ids, `read_made` checks such
  a list again where it comes back from another machine.
- A list that is not as agreed is refused whole. `PlaybookError` names places and rules, never a word of a list: a made
  one follows from the request, and the log is public.
- That a question is neutral, and states no answer, no code can prove.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from ingest.research import form, skills
from ingest.research import text as t

FOLDER = Path(__file__).parent / "playbooks"
SESSIONS = tuple(f"reading-{n}" for n in range(1, 7))
METHODS: dict[str, tuple[str, ...]] = {  # of a made list; a file names its own
    **dict.fromkeys(SESSIONS[:3], ("legal-analyst",)),
    **dict.fromkeys(SESSIONS[3:5], ("legal-analyst", "sector-analyst")),
    SESSIONS[5]: ("sector-analyst", "standards-assessor"),
}
MOST_OF_A_SESSION = 4  # questions of a made list
_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


class PlaybookError(Exception):
    """A list of questions that is not as agreed: nothing is researched by it."""


@dataclass(frozen=True)
class Playbook:
    topic: str | None  # None: made by the session `plan`
    version: int | None
    sha256: str  # of a file with its line ends normalised, of a made list as `_written` writes it
    methods: Mapping[str, tuple[str, ...]]  # reading session → its methods
    questions: Sequence[Mapping[str, Any]]  # {id, session, title, ask, points: [{id, ask}]}, in the report's order

    def of(self, session: str) -> list[Mapping[str, Any]]:
        return [q for q in self.questions if q["session"] == session]


# ── the forms ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _object(**properties: Any) -> dict[str, Any]:
    return {"type": "object", "additionalProperties": False, "required": list(properties), "properties": properties}


def _list(items: dict[str, Any], least: int, most: int) -> dict[str, Any]:
    return {"type": "array", "items": items, "minItems": least, "maxItems": most}


_TITLE, _ASK = {"type": "string", "minLength": 1, "maxLength": 100}, {"type": "string", "minLength": 1, "maxLength": 300}
_NAME = {"type": "string", "minLength": 1, "maxLength": 40}
_SESSION = {"type": "string", "enum": list(SESSIONS)}

SCHEMA = _object(questions=_list(_object(title=_TITLE, ask=_ASK, points=_list(_object(ask=_ASK), 1, 5), session=_SESSION), 10, 18))


def _questions(least: int, most: int, points: int) -> dict[str, Any]:
    return _list(_object(id=_NAME, session=_SESSION, title=_TITLE, ask=_ASK, points=_list(_object(id=_NAME, ask=_ASK), 1, points)), least, most)


_FILE = _object(topic=_NAME, version={"type": "integer", "minimum": 1}, title=_TITLE,
                groups=_list(_object(session=_SESSION, methods=_list(_NAME, 1, 3)), 6, 6), questions=_questions(10, 24, 6))
_MADE = _object(questions=_questions(10, 18, 5))


# ── the rules ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _hold(where: str, problems: Sequence[str]) -> None:
    if problems:
        raise PlaybookError(f"{where}: {'; '.join(problems[:5])}")


def _twice(values: Sequence[str]) -> bool:
    return len(set(values)) != len(values)


def _is_line(said: str) -> bool:
    return t.is_plain(said) and said == " ".join(said.split())


def _question_problems(questions: Sequence[Mapping[str, Any]]) -> list[str]:
    found = []
    for n, q in enumerate(questions):
        if not all(map(_is_line, (q["title"], q["ask"], *(p["ask"] for p in q["points"])))):
            found.append(f"questions[{n}]: not plain text on one line")
        if not all(map(_ID.fullmatch, (q["id"], *(p["id"] for p in q["points"])))):
            found.append(f"questions[{n}]: an id of another form")
        if _twice([p["id"] for p in q["points"]]):
            found.append(f"questions[{n}]: one point's id twice")
    if _twice([q["id"] for q in questions]):
        found.append("one question's id twice")
    if _twice([t.fold(q["title"]).casefold() for q in questions]):
        found.append("one title twice")
    without = set(SESSIONS) - {q["session"] for q in questions}
    return found + [f"{session}: no question" for session in sorted(without)]


# ── a file of the repository ───────────────────────────────────────────────────────────────────────────────────────
def _once(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    if _twice([name for name, _ in pairs]):
        raise ValueError("one field twice")
    return dict(pairs)


def load(topic: str | None, folder: Path = FOLDER) -> Playbook | None:
    """The topic's playbook, or None when it has none: then the session `plan` makes the list."""
    if topic is None:
        return None
    if topic not in form.SUBJECTS:  # so that no other word becomes a path
        raise PlaybookError("not a topic of the form")
    file = folder / f"{topic}.json"
    if not file.exists():
        return None
    try:
        text = file.read_bytes().decode("utf-8").replace("\r\n", "\n")
        found = json.loads(text, object_pairs_hook=_once)
    except (OSError, ValueError, RecursionError) as exc:
        raise PlaybookError(f"{topic}: the file cannot be read ({type(exc).__name__})") from None
    _hold(topic, form.shape_problems(found, _FILE, "playbook"))
    problems = _question_problems(found["questions"])
    if found["topic"] != topic:
        problems.append("the file's topic is another one")
    if not _is_line(found["title"]):
        problems.append("title: not plain text on one line")
    if [g["session"] for g in found["groups"]] != list(SESSIONS):
        problems.append("groups: not the six sessions in their order")
    known = {path.stem for path in skills.FOLDER.glob("*.md")}
    if any(_twice(g["methods"]) or set(g["methods"]) - known for g in found["groups"]):
        problems.append("groups: a method that is not there, or twice")
    _hold(topic, problems)
    return Playbook(topic, found["version"], hashlib.sha256(text.encode("utf-8")).hexdigest(),
                    {g["session"]: tuple(g["methods"]) for g in found["groups"]}, found["questions"])


# ── a list made by the session `plan` ──────────────────────────────────────────────────────────────────────────────
def made(answer: Any) -> dict[str, Any]:
    """The answer of `plan` as a list with ids made here ("q1", and "q1-p1" for its first point), checked. This is what
    is kept, and what `read_made` takes."""
    _hold("plan", form.shape_problems(answer, SCHEMA))
    numbered = {"questions": [{
        "id": f"q{n}", "session": q["session"], "title": q["title"], "ask": q["ask"],
        "points": [{"id": f"q{n}-p{m}", "ask": p["ask"]} for m, p in enumerate(q["points"], 1)],
    } for n, q in enumerate(answer["questions"], 1)]}
    read_made(numbered)
    return numbered


def _written(found: Mapping[str, Any]) -> bytes:
    return json.dumps(found, ensure_ascii=True, sort_keys=True, separators=(",", ":")).encode()


def read_made(found: Any) -> Playbook:
    """A made list, checked as if nobody had checked it before: it may come out of a run's result."""
    _hold("made", form.shape_problems(found, _MADE, "playbook"))
    questions = found["questions"]
    problems = _question_problems(questions)
    for n, q in enumerate(questions, 1):
        if q["id"] != f"q{n}" or [p["id"] for p in q["points"]] != [f"q{n}-p{m}" for m in range(1, len(q["points"]) + 1)]:
            problems.append(f"questions[{n - 1}]: not the ids given here")
    given = Counter(q["session"] for q in questions)
    problems += [f"{session}: more than {MOST_OF_A_SESSION} questions" for session in SESSIONS if given[session] > MOST_OF_A_SESSION]
    _hold("made", problems)
    return Playbook(None, None, hashlib.sha256(_written(found)).hexdigest(), METHODS, questions)
