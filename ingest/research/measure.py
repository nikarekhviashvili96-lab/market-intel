"""How many of the owner's own questions the lead researcher found by itself (his order of 2026-12-28): a plan compared with a
list that no session of the run but the measuring one ever sees.

- The list is a test file; the workflow names it to one code step, after the report is written, and nothing here knows its
  place (tests/test_research_plan.py). Whatever the topic, the session is handed the whole list and must answer every
  entry of it: how long its step takes stands in the public log. For another topic than the list's its answer is thrown away.
- The session answers with ids; code counts. The outcome stands in the stored record. In an Overview nothing of it is
  printed, for the topic could be read from it; the probe's request is a public text, so there it is.
- Whatever goes wrong here, the report stands: then it was "not measured".
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from ingest.research import form, joined, plan, roles, rounds, server

ASKED, OUTCOME = "measure-asked.json", joined.MEASURE_FILE
MOST = 200
ENTRIES = 90  # of the owner's list, its questions and their points; a test holds the two equal
_ENTRY = form.object_of(id=form.text_of(120), by=form.or_null(form.text_of(4)))
SCHEMA = form.object_of(found=form.list_of(_ENTRY, ENTRIES, ENTRIES))  # what the session must hand in
_READABLE = form.object_of(found=form.list_of(_ENTRY, MOST))  # an entry that is missing all the same was not found
_COUNTS = ("questions", "questions_found", "points", "points_found", "questions_found_in_the_first_round", "points_found_in_the_first_round")
_ID = re.compile(r"[a-z0-9-]{1,60}(?:/[a-z0-9-]{1,60})?")


def entries(asked: Mapping[str, Any]) -> list[dict[str, str]]:
    """The list's questions and their points as one list."""
    found = []
    for q in asked["questions"]:
        found.append({"id": q["id"], "asks": q["ask"]})
        found += [{"id": f"{q['id']}/{p['id']}", "asks": p["ask"]} for p in q["points"]]
    return found


def draft(folder: Path, asked_file: Path) -> None:
    """One piece for the measuring session, the same for every topic but for the plan. Whether its answer counts is noted
    where no session sees it: the list's ids, or none of them for another topic."""
    request = json.loads((folder / server.REQUEST).read_text(encoding="utf-8"))
    given = json.loads(asked_file.read_text(encoding="utf-8"))
    asked = entries(given)
    questions = [{"id": q["id"], "asks": q["question"]} for q in rounds.the_plan(folder).questions]
    ids = [a["id"] for a in asked] if request["topic"] == given["topic"] else []
    (folder / ASKED).write_text(json.dumps({"ids": ids}), encoding="utf-8", newline="\n")
    server.draft_file(folder, roles.MEASURE).write_text(json.dumps({"pieces": [{"plan": questions, "list": asked}]}, ensure_ascii=False),
                                                        encoding="utf-8", newline="\n")


def count(ids: list[str], answer: Any, made: plan.Plan) -> dict[str, Any] | None:
    """What was found, of the list's own ids by the plan's own ids only; None when it was not measured."""
    if not ids or answer is None or form.shape_problems(answer, _READABLE):
        return None
    session_of = {q["id"]: q["session"] for q in made.questions}
    by = {entry["id"]: entry["by"] for entry in answer["found"] if entry["id"] in ids and entry["by"] in session_of}

    def counted(points: bool) -> tuple[int, int, int]:
        mine = [i for i in ids if ("/" in i) == points]
        return len(mine), sum(i in by for i in mine), sum(i in by and session_of[by[i]] is not None for i in mine)

    (q, q_found, q_first), (p, p_found, p_first) = counted(False), counted(True)
    return {**dict(zip(_COUNTS, (q, q_found, p, p_found, q_first, p_first))), "missing": [i for i in ids if i not in by]}


def keep(folder: Path) -> dict[str, Any] | None:
    """The outcome into the reader's folder, from where it goes into the result."""
    asked = json.loads((folder / ASKED).read_text(encoding="utf-8"))
    file = folder / f"answer-{roles.MEASURE}.json"
    said = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {"answer": None, "usage": {"usd": None}}
    outcome = count(asked["ids"], said["answer"], rounds.the_plan(folder))
    if outcome is not None:
        outcome["usd"] = said["usage"]["usd"]
        (folder / OUTCOME).write_text(json.dumps(outcome), encoding="utf-8", newline="\n")
    return outcome


def checked(value: Any) -> dict[str, Any] | None:
    """An outcome as it may be stored; a ValueError for anything else."""
    if value is None:
        return None
    if not isinstance(value, dict) or set(value) != {*_COUNTS, "missing", "usd"}:
        raise ValueError("no measure")
    if any(type(value[name]) is not int or not 0 <= value[name] <= MOST for name in _COUNTS):
        raise ValueError("no count")
    if value["usd"] is not None and (type(value["usd"]) not in (int, float) or not 0 <= value["usd"] < 1e9):
        raise ValueError("no price")
    if not isinstance(value["missing"], list) or len(value["missing"]) > MOST or not all(isinstance(i, str) and _ID.fullmatch(i) for i in value["missing"]):
        raise ValueError("no list of ids")
    return value
