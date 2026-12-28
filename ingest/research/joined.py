"""The end of a Research run on the machine that read the web (ADR-0116 §2, ADR-0117 §2): one session's answer out of the
action's file, and all answers joined with the reader's record into the one result that is sealed for `store`.

Whether a run stopped at the plan's usage limit is taken only from the action's own final error field (SPEC-0025
REQ-2517), never from a tool's result or the model's words. How the action writes it is NOT verified against a real run;
anything unknown is "a session did not finish". Nothing here starts a run again.
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from ingest.research import form, reader, roles, skills

_LIMIT = re.compile(r"(?:claude (?:ai )?usage limit reached|you['’]ve (?:hit|reached) your (?:[\w-]+ ){0,2}limit)(?!\w)", re.IGNORECASE)
REFUSAL_FILE = "refused.json"  # why a draft was not made; its folder is the reader's, where no session can write
_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$")


# ── the sessions of a request ──────────────────────────────────────────────────────────────────────────────────────
def reviews(request: Mapping[str, Any]) -> tuple[str, ...]:
    """One review for an Overview, one for each standard of a Comparison."""
    return ("review-1", "review-2") if len(request["standards"]) == 2 else ("review",)


def sessions(request: Mapping[str, Any]) -> tuple[str, ...]:
    reading = form.OVERVIEW_READING if request["mode"] == "overview" else form.COMPARISON_READING[:3 * len(request["standards"])]
    return (*reading, *reviews(request), "conclusions", *(("georgian",) if request["language"] == "ka" else ()))


def methods(request: Mapping[str, Any]) -> list[dict[str, Any]]:
    """Name, version and hash of each session's methods, from this checkout."""
    return [{"session": session, "name": s.name, "version": s.version, "sha256": s.sha256}
            for session in sessions(request) for s in skills.used("review" if session in reader.REVIEWS else session)]


# ── one session's answer ───────────────────────────────────────────────────────────────────────────────────────────
def _at_limit(last: Mapping[str, Any]) -> bool:
    errors = last.get("errors")
    said = [last.get("result"), *(errors if isinstance(errors, list) else [])]
    return last.get("is_error") is True and any(isinstance(x, str) and _LIMIT.match(x.strip()) for x in said)


def read_execution(file: Path) -> dict[str, Any]:
    """{"answer", "model", "limit"} of the action's execution file, a list of messages. Only its last result counts."""
    nothing = {"answer": None, "model": None, "limit": False}
    try:
        messages = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return nothing
    messages = [m for m in messages if isinstance(m, dict)] if isinstance(messages, list) else []
    model = next((m["model"] for m in messages if m.get("type") == "system" and isinstance(m.get("model"), str)), None)
    results = [m for m in messages if m.get("type") == "result"]
    if not results:
        return {**nothing, "model": model}
    last = results[-1]
    answer = None
    if last.get("is_error") is False:
        answer = last.get("structured_output")
        if answer is None and isinstance(last.get("result"), str):
            try:
                answer = json.loads(_FENCE.sub("", last["result"].strip()))
            except ValueError:
                answer = None
    return {"answer": answer, "model": model, "limit": _at_limit(last)}


def usage(file: Path) -> dict[str, float | int | None]:
    """What the session used, from its last result: the list price in US dollars, its turns and its milliseconds; None for
    what is not there or no number. Numbers only, so they may be printed."""
    try:
        messages = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError):
        messages = []
    results = [m for m in messages if isinstance(m, dict) and m.get("type") == "result"] if isinstance(messages, list) else []
    last = results[-1] if results else {}

    def number(value: Any, *kinds: type) -> Any:
        return value if type(value) in kinds and 0 <= value < 1e9 else None

    return {"usd": number(last.get("total_cost_usd"), int, float), "turns": number(last.get("num_turns"), int),
            "ms": number(last.get("duration_ms"), int, float)}


def keep_answer(folder: Path, session: str, found: Mapping[str, Any]) -> None:
    """Into the reader's folder, which only code writes."""
    if session not in (*form.OVERVIEW_READING, *form.COMPARISON_READING, *reader.REVIEWS, "conclusions", "georgian", *roles.ALL):
        raise ValueError("no session of this name")
    (folder / f"answer-{session}.json").write_text(json.dumps(found, ensure_ascii=False), encoding="utf-8", newline="\n")


# ── the result ─────────────────────────────────────────────────────────────────────────────────────────────────────
def keep_refusal(folder: Path, reason: str) -> None:
    """Why a draft was not made: no later session runs then, and the page must say this reason, not "no answer"."""
    (folder / REFUSAL_FILE).write_text(json.dumps({"reason": reason}), encoding="utf-8", newline="\n")


def join(folder: Path, request: Mapping[str, Any], run: str) -> dict[str, Any]:
    """The run's one result: every session's answer, what was read, the methods; or only the reason why there is none.
    It names its request and its run (GITHUB_RUN_ID), so that `store` can refuse the result of another. Of the reader's
    record only what the check needs goes in: not the sites' robots rules, nor the addresses that were asked."""
    whose = {"request": request["id"], "run": run}
    kept = {}
    for session in sessions(request):
        file = folder / f"answer-{session}.json"
        if file.exists():
            kept[session] = json.loads(file.read_text(encoding="utf-8"))
    if any(k["limit"] for k in kept.values()):
        return {**whose, "reason": "plan_limit"}
    if (refusal := folder / REFUSAL_FILE).exists():
        return {**whose, "reason": json.loads(refusal.read_text(encoding="utf-8"))["reason"]}
    if any(session not in kept or kept[session]["answer"] is None for session in sessions(request)):
        return {**whose, "reason": "no_answer"}
    record, opened = reader.checked(folder), {d["number"]: d["opened_at"] for d in reader.Record(folder).documents}
    return {
        **whose,
        "reason": None,
        "answers": {session: k["answer"] for session, k in kept.items()},
        "model": ", ".join(sorted({k["model"] for k in kept.values() if k["model"]})),
        "methods": methods(request),
        "documents": [{"number": d.number, "address": d.address, "title": d.title, "label": d.label, "length": d.length,
                       "language": d.language, "refused": d.refused, "opened_at": opened[d.number], "tables": [list(table) for table in d.tables]}
                      for d in record.documents.values()],
        "parts": [[p.session, p.document, p.start, p.text, p.whole_start, p.whole_end] for p in record.parts],
        "unreadable": list(record.unreadable),
        "refused": list(record.refused),
        "refused_more": record.refused_more,
    }
