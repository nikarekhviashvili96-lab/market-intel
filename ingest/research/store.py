"""The last job of a Research run (ADR-0116 §5, ADR-0117 §4): opens the sealed result, checks it whole and stores one row,
a report or a refusal with one reason of the fixed list (form.REFUSALS).

    python -m ingest.research.store <file>    <file> is the sealed result; a missing one is a run that did not finish

- The result comes from the machine that read the web, so nothing in it is believed: the request is read from the
  database again, each document's label is made from its address again, the methods' hashes are computed from this
  checkout, and every check runs again. Whatever does not fit is a refusal.
- Order: every statement is checked, those the review removed included; then the review's operations are validated and
  applied; then the conclusions, then the Georgian text.
- A document's text is never stored, only the quotes. The log is public: counts and the reason's code only.
"""

from __future__ import annotations

import json
import os
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

from ingest.research import check, fetch, form, hosts, joined, prepare, review, sealed

MAX_RESULT = 60_000_000  # bytes; a run hands its sessions at most some millions of characters
SQL_INSERT = (
    "insert into markets.research_reports (request_id, status, reason, model, body, documents)"
    " values (%s, %s, %s, %s, %s, %s)"
)
_UNIQUE_VIOLATION = "23505"


@dataclass(frozen=True)
class Row:
    status: str
    reason: str | None = None
    model: str | None = None
    body: dict[str, Any] | None = None
    documents: list[dict[str, Any]] = field(default_factory=list)
    counts: str = ""


# ── what was read ──────────────────────────────────────────────────────────────────────────────────────────────────
def _label(address: str) -> str:
    return hosts.label(fetch.host(fetch.plain(address)))


def _text(value: Any, most: int) -> str:
    if not isinstance(value, str) or len(value) > most:
        raise ValueError("not a text of this length")
    return value


def _number(value: Any, least: int) -> int:
    if type(value) is not int or value < least:
        raise ValueError("not a number")
    return value


def _record(result: Mapping[str, Any]) -> check.Record:
    documents = {}
    for d in result["documents"]:
        number, address, refused = _number(d["number"], 1), str(fetch.plain(d["address"])), d["refused"]
        label = _label(address)
        if refused is not None:
            refused = str(fetch.plain(refused))
            if "press" in (label, _label(refused)):
                refused = None  # the note "read instead" stands only between two bodies we know
        language = None if d["language"] is None else _text(d["language"], 40)
        documents[number] = check.Document(number, address, _text(d["title"], 500), label, _number(d["length"], 0), language, refused)
    parts = []
    for session, number, start, text, whole_start, whole_end in result["parts"]:
        if number not in documents:
            raise ValueError("a part of no document")
        if type(whole_start) is not bool or type(whole_end) is not bool:
            raise ValueError("an edge is whole or not")
        parts.append(check.Part(_text(session, 40), _number(number, 1), _number(start, 0), _text(text, fetch.PAGE_BYTES), whole_start, whole_end))
    return check.Record(documents, tuple(parts), tuple(str(fetch.plain(address)) for address in result["unreadable"]))


# ── the judgement ──────────────────────────────────────────────────────────────────────────────────────────────────
def _nothing_vanished(before: check.Report, after: check.Report) -> None:
    """What the review took out stands in the removed list, word for word."""
    left = {s["id"]: s for s in (*after.statements, *after.removed)}  # a removed comparison row stands in both
    if set(left) != {s["id"] for s in before.statements} or any(left[s["id"]]["text"] != s["text"] for s in before.statements):
        raise check.Refused("check_fault")


def as_request(request: Mapping[str, Any]) -> check.Request:
    """The stored request as the check and the review read it; its topic chooses the expected topics."""
    return check.Request(request["mode"], request["language"], tuple(request["standards"]),
                         {name: prepare.requirements(name) for name in request["standards"]}, request["topic"])


def _report(result: Mapping[str, Any], request: Mapping[str, Any]) -> Row:
    asked = as_request(request)
    methods = joined.methods(request)
    if result["methods"] != methods:
        raise check.Refused("method_differs")
    model = _text(result["model"], 100)
    if not model:
        raise ValueError("no model")
    answers = result["answers"]
    if not isinstance(answers, dict) or any(answers.get(session) is None for session in joined.sessions(request)):
        raise check.Refused("no_answer")
    record = _record(result)
    read = check.check_reading(answers, record, asked)
    given = {scope: answers[session] for scope, session in zip(review.scopes(read), joined.reviews(request), strict=True)}
    report = review.apply(given, read)
    _nothing_vanished(read, report)
    report = check.check_conclusions(answers["conclusions"], report, review.editor_ids(report))
    if asked.language == "ka":
        report = check.check_georgian(answers["georgian"], report)
    body = check.body(report, record)
    body["methods"] = methods
    body["review"] = [{"session": session, **op} for session in joined.reviews(request) for op in answers[session]["operations"]]
    times = {d["number"]: _text(d["opened_at"], 40) for d in result["documents"]}
    documents = [{"address": d.address, "title": d.title, "time": times[n], "label": d.label, "language": d.language, "refused": d.refused}
                 for n, d in record.documents.items()]
    counts = (f"{read.total} statements given, {report.failed} left out by the check, {len(report.removed)} removed by the review,"
              f" {len(documents)} documents")
    return Row("ok", None, model, body, documents, counts)


def judge(result: Any, request: Mapping[str, Any], run: str) -> Row:
    """The row to store. A fault of the check itself is a refusal too: nothing is accepted unchecked."""
    try:
        if (result["request"], result["run"]) != (request["id"], run):
            raise ValueError("the result of another request or run")
        if result["reason"] is not None:
            if result["reason"] not in ("plan_limit", "no_answer"):
                raise ValueError("no reason of a run")
            return Row("refused", result["reason"])
        return _report(result, request)
    except check.Refused as exc:
        return Row("refused", exc.reason if exc.reason in form.REFUSALS else "check_fault")
    except (LookupError, TypeError, ValueError, AttributeError, ArithmeticError, RecursionError, fetch.NotRead, httpx.InvalidURL, prepare.Stop):
        return Row("refused", "check_fault")


def _opened(file: Path, key: str) -> Any:
    try:
        if file.stat().st_size > MAX_RESULT:
            return None
        return json.loads(sealed.open_result(file.read_bytes(), key))
    except (sealed.SealError, ValueError, RecursionError):
        return None


def main(argv: Sequence[str] | None = None) -> int:
    [name] = sys.argv[1:] if argv is None else argv
    file, mode = Path(name), os.environ.get("RESEARCH_MODE", "")
    try:
        if mode in ("probe", "planted"):
            raise prepare.Stop("a run by hand for a check stores nothing")
        with prepare.connect() as conn:
            request = prepare.read_request(conn, os.environ.get("RESEARCH_REQUEST_ID", ""), mode)
            if file.exists():
                row = judge(_opened(file, os.environ.get("RESEARCH_RESULT_KEY", "")), request, os.environ["GITHUB_RUN_ID"])
            else:
                row = Row("refused", "no_answer")  # the run broke off before it could seal anything
            try:
                conn.execute(SQL_INSERT, (request["id"], row.status, row.reason, row.model,
                                          None if row.body is None else json.dumps(row.body, ensure_ascii=False),
                                          json.dumps(row.documents, ensure_ascii=False)))
            except Exception as exc:
                if getattr(exc, "sqlstate", None) == _UNIQUE_VIOLATION:  # another `store` was faster; one report a request
                    raise prepare.Stop("a report is already stored") from None
                raise
    except Exception as exc:  # noqa: BLE001 — nothing is stored; see `why` for what may be said
        print(f"research: stopped: {prepare.why(exc)}")
        return 1
    if row.status == "refused":
        print(f"research: refused: {row.reason}")
        return 1
    print(f"research: stored: {row.counts}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
