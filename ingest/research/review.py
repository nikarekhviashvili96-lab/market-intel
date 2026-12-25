"""The skeptical reviewer's work, applied by code (ADR-0117 §4; SPEC-0025 REQ-2514).

The reviewer gets the statements that survived the check and answers with operations: remove or mark, a statement's id
and a reason of a fixed list. Code validates the list, writes the sentence the reader sees, keeps every removed statement
in a list of its own, and gives the editor only what was neither removed nor marked. The reviewer has no way to add.
"""

from __future__ import annotations

import copy
import json
from collections.abc import Mapping, Sequence
from typing import Any

from ingest.research import check, form
from ingest.research.check import Refused, Report

MAX_GIVEN = 120_000  # characters of statements handed to one review session
_SHOWN = ("id", "part", "text", "level", "row", "law", "requirement", "press", "documents", "quotes")


def scopes(report: Report) -> tuple[str, ...]:
    """One review session for an Overview, one per standard for a Comparison."""
    return ("overview",) if report.request.mode == "overview" else report.request.standards


def _of(report: Report, scope: str) -> list[dict[str, Any]]:
    """The scope's statements that say something: a row that fell in the check has nothing to review."""
    return [s for s in report.statements if s["text"] and s.get("standard", "overview") == scope]


def material(report: Report, scope: str) -> dict[str, Any]:
    """What one review session is given: statements up to the cap, in the report's order, and each part's topics."""
    given, size = [], 0
    for s in _of(report, scope):
        entry = {name: s[name] for name in _SHOWN if name in s}
        length = len(json.dumps(entry, ensure_ascii=False))
        if size + length <= MAX_GIVEN:
            given.append(entry)
            size += length
    parts = [{"id": p["id"], "heading": p["en"], "topics": [{"id": x["id"], "topic": x["en"]} for x in form.TOPICS[p["id"]]]}
             for p in form.parts(report.request.mode) if p["id"] in form.TOPICS]
    return {"statements": given, "parts": parts}


def _operations(answer: Any, scope: str, given: Sequence[str], parts: Mapping[str, Sequence[str]]) -> list[dict[str, Any]]:
    """The answer's operations, or a refusal. The problems name places only."""
    if answer is None:
        raise Refused("no_answer", f"review of {scope}")
    problems = form.shape_problems(answer, form.schema("review"))
    if problems:
        raise Refused("review_answer", "; ".join(problems[:5]))
    seen: set[tuple[str, str | None]] = set()
    for n, op in enumerate(answer["operations"]):
        if op["reason"] == "missing_topic":
            if op["op"] != "mark" or op["other"] is not None or op["topic"] not in parts.get(op["id"], ()):
                raise Refused("review_answer", f"operation {n}: topic")
        elif op["id"] not in given or op["topic"] is not None:
            raise Refused("review_answer", f"operation {n}: id")
        elif (op["other"] is not None) != (op["reason"] == "contradicts"):
            raise Refused("review_answer", f"operation {n}: other")
        elif op["other"] is not None and (op["other"] not in given or op["other"] == op["id"]):
            raise Refused("review_answer", f"operation {n}: other")
        # one operation a statement; a part may miss several topics, each named once
        if (op["id"], op["topic"]) in seen:
            raise Refused("review_answer", f"operation {n}: twice")
        seen.add((op["id"], op["topic"]))
    return answer["operations"]


def _doubt(op: Mapping[str, Any], language: str) -> dict[str, str]:
    reason = form.REVIEW_REASONS[op["reason"]][language].format(other=op["other"])
    return {"reason": op["reason"], "sentence": form.TEXTS["reviewer_doubts"][language].format(reason=reason)}


def apply(answers: Mapping[str, Any], report: Report) -> Report:
    """The report after the review. `answers` holds one answer for each of `scopes(report)`."""
    language = report.request.language
    after = copy.deepcopy(report)
    by_id = {s["id"]: s for s in after.statements}
    noticed: list[tuple[int, int]] = []
    for scope in scopes(report):
        shown = material(report, scope)
        given = [s["id"] for s in shown["statements"]]
        topics = {p["id"]: [x["id"] for x in p["topics"]] for p in shown["parts"]}
        operations = _operations(answers.get(scope), scope, given, topics)
        after.missing += [{"part": op["id"], "topic": op["topic"]} for op in operations if op["reason"] == "missing_topic"]
        doubted = {op["id"]: op for op in operations if op["reason"] != "missing_topic"}
        removed = {i for i, op in doubted.items() if op["op"] == "remove"}
        if len(removed) * 4 > len(given):
            removed = set()  # a page may have told the reviewer to delete the truth: all of them become marks
        if len(doubted) * 4 > len(given):
            noticed.append((len(doubted), len(given)))
        for i, op in doubted.items():
            s = by_id[i]
            if i not in removed:
                s["marks"] = [_doubt(op, language)]
                continue
            after.removed.append({**copy.deepcopy(s), **_doubt(op, language)})
            if s["part"] == "c2":
                check.empty_row(s)  # every requirement still stands once in its table
            else:
                after.statements.remove(s)
        for s in _of(report, scope):
            if s["id"] not in given:
                by_id[s["id"]]["marks"] = [{"reason": "not_reviewed", "sentence": form.TEXTS["not_reviewed"][language]}]
    if noticed:
        after.notice = {"doubted": sum(d for d, _ in noticed), "given": sum(g for _, g in noticed)}
    return after


def _clean(report: Report) -> list[dict[str, Any]]:
    return [s for s in report.statements if s["text"] and not s.get("marks")]


def editor_ids(report: Report) -> list[str]:
    """The statements a conclusion may rest on."""
    return [s["id"] for s in _clean(report)]


def editor_draft(report: Report) -> dict[str, Any]:
    """What the editor is given: nothing of a removed or marked statement but how many there are."""
    return {"statements": [{name: s[name] for name in _SHOWN if name in s} for s in _clean(report)],
            "withheld": len(report.removed) + sum(bool(s.get("marks")) for s in report.statements)}
