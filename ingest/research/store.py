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

import dataclasses
import datetime as dt
import json
import os
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

from ingest.research import banking, check, extract, fetch, form, hosts, joined, plan, prepare, report, review, roles, sealed, shown

MAX_RESULT = 60_000_000  # bytes; a run hands its sessions at most some millions of characters
# An Overview's three reading sessions open at most fetch.MAX_DOCUMENTS each (ADR-0116 §8): 36. The entries of the result's
# `documents` and of its `unreadable` are each held to it. A Comparison of two standards has six reading sessions: T11
# raises it with its own test.
MAX_DOCUMENTS = 3 * fetch.MAX_DOCUMENTS
MAX_REFUSED_MORE = 1_000_000  # the count of refused addresses that are not named: a number to print, nothing more
MAX_TABLES = 20_000  # table stretches of one document: extract.MAX_ENTRIES
# Characters of the stored body as JSON. The specification names no size for the body; this is about four times the
# 720,000 characters an Overview's three reading sessions may read (3 × 240,000, ADR-0116 §8) — a body's quotes are words
# of what was read, and its statements are shorter than their quotes. In the list of what the check left out a quote may be
# invented, so there it is cut (check.MAX_LEFT_OUT_QUOTE).
MAX_BODY = 3_000_000
# The same for a run with a research plan: what its eight reading sessions may open and read (roles.LIMITS), at
# most 200 documents and 1,170,000 characters. A quotation stands twice in that body, in the page's part and in
# the record, and each of its statements is shorter than its quotations: four times the characters again.
MAX_PLANNED_DOCUMENTS = sum(roles.LIMITS[name].documents for name in roles.ROUNDS)
MAX_PLANNED_BODY = 4 * sum(roles.LIMITS[name].characters for name in roles.ROUNDS)
MAX_MODEL = 100  # characters the table takes (supabase/migrations/20261226002100_spec0025_research.sql)
MAX_SEARCHES = 500  # of a whole run; the sessions' own caps allow under 250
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
    log: tuple[str, ...] = ()  # what the check counted, for the public log: fixed words and numbers (check.counted)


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


def _time(value: Any) -> str:
    """A document's time as the reader writes it: ISO 8601 with its offset, and nothing else in the text."""
    text = _text(value, 40)
    if "T" not in text or text != text.strip() or dt.datetime.fromisoformat(text).tzinfo is None:
        raise ValueError("not a time")
    return text


def _tables(value: Any, length: int) -> tuple[tuple[int, int], ...]:
    """A document's table stretches: pairs of places inside its text, the first before the second."""
    if not isinstance(value, list) or len(value) > MAX_TABLES:
        raise ValueError("no list of table stretches")
    found = []
    for pair in value:
        if not isinstance(pair, list) or len(pair) != 2:
            raise ValueError("no stretch")
        start, end = _number(pair[0], 0), _number(pair[1], 1)
        if not start < end <= length:
            raise ValueError("a stretch outside its text")
        found.append((start, end))
    return tuple(found)


def _record(result: Mapping[str, Any], most_documents: int = MAX_DOCUMENTS) -> check.Record:
    for name, most in (("documents", most_documents), ("unreadable", most_documents), ("refused", check.MAX_REFUSED)):
        if not isinstance(result[name], list) or len(result[name]) > most:
            raise ValueError("more than a run can open")
    if _number(result["refused_more"], 0) > MAX_REFUSED_MORE:
        raise ValueError("no count of refusals")
    documents = {}
    for d in result["documents"]:
        number, address, refused = _number(d["number"], 1), str(fetch.plain(d["address"])), d["refused"]
        label = _label(address)
        if refused is not None:
            refused = str(fetch.plain(refused))
            if "press" in (label, _label(refused)):
                refused = None  # the note "read instead" stands only between two bodies we know
        language = None if d["language"] is None else _text(d["language"], 40)
        length = _number(d["length"], 0)
        # cleaned here again as the extractor cleans it: the title stands in a sentence of the report
        title = " ".join(extract.clean(_text(d["title"], 500)).split())
        documents[number] = check.Document(number, address, title, label, length, language, refused, _tables(d["tables"], length))
    parts = []
    for session, number, start, text, whole_start, whole_end in result["parts"]:
        if number not in documents:
            raise ValueError("a part of no document")
        if type(whole_start) is not bool or type(whole_end) is not bool:
            raise ValueError("an edge is whole or not")
        parts.append(check.Part(_text(session, 40), _number(number, 1), _number(start, 0), _text(text, fetch.PAGE_BYTES), whole_start, whole_end))
    return check.Record(documents, tuple(parts), tuple(str(fetch.plain(address)) for address in result["unreadable"]),
                        tuple(str(fetch.plain(address)) for address in result["refused"]), result["refused_more"])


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


def _opened_documents(result: Mapping[str, Any], record: check.Record) -> list[dict[str, Any]]:
    times = {d["number"]: _time(d["opened_at"]) for d in result["documents"]}
    return [{"address": d.address, "title": d.title, "time": times[n], "label": d.label, "language": d.language, "refused": d.refused}
            for n, d in record.documents.items()]


# ── a run with a research plan ─────────────────────────────────────────────────────────────────────────────────────
def _given(value: Any, made: plan.Plan) -> dict[str, list[str]]:
    """Who was given which questions: the first round exactly as the plan shares them out, later ones questions of it."""
    known = {q["id"] for q in made.questions}
    if not isinstance(value, dict) or not set(roles.READING) <= set(value) <= set(roles.ROUNDS):
        raise ValueError("not the sessions of a run")
    for session, ids in value.items():
        if not isinstance(ids, list) or not all(isinstance(q, str) and q in known for q in ids) or len(set(ids)) != len(ids):
            raise ValueError("not questions of the plan")
    if any(value[session] != [q["id"] for q in made.of(n)] for n, session in enumerate(roles.READING, 1)):
        raise ValueError("not as the plan shares them out")
    return value


def _queries(value: Any, ran: Mapping[str, Any]) -> dict[str, list[str]]:
    if not isinstance(value, dict) or not set(value) <= set(ran) & set(roles.SEARCHING) or not all(isinstance(q, list) for q in value.values()):
        raise ValueError("no searches of the sessions")
    if sum(map(len, value.values())) > MAX_SEARCHES:
        raise ValueError("more searches than a run can make")
    return {session: [_text(search, shown.MAX_QUERY) for search in searches] for session, searches in value.items()}


def _refused_by(value: Any, given: Mapping[str, Any], record: check.Record) -> dict[str, list[str]]:
    """Which session met which of the refusals: sessions of the run and addresses of its own list, nothing else."""
    if not isinstance(value, dict) or not set(value) <= set(roles.ALL) or not all(isinstance(x, list) and len(x) <= check.MAX_REFUSED for x in value.values()):
        raise ValueError("not who met a refusal")
    if any(not isinstance(address, str) or address not in record.refused for addresses in value.values() for address in addresses):
        raise ValueError("a refusal nobody met")
    return {session: addresses for session, addresses in value.items() if session in given}


MAX_REFUSAL_NUMBERS = 2_000  # far above what a run's requests allow; what stands beyond is left out, never a fault


def _refusal_numbers(value: Any, record: check.Record) -> dict[int, str]:
    """A refusal's number → its address: numbers as the reader counts them and addresses of the run's own list. Several
    numbers may name one address, so their count is no fault: the first MAX_REFUSAL_NUMBERS are kept, and one whose number or
    address is not the run's own is left out. A result sealed before 2026-12-31 has none: then no figure says that a site
    refused."""
    if not isinstance(value, dict):
        raise ValueError("not the numbers of the refusals")
    known = set(record.refused)
    kept = sorted((int(n), address) for n, address in value.items()
                  if isinstance(n, str) and n.isascii() and n.isdigit() and len(n) <= 6 and isinstance(address, str) and address in known)
    return dict(kept[:MAX_REFUSAL_NUMBERS])


def _usage(value: Any, ran: Mapping[str, Any]) -> dict[str, dict[str, Any]]:
    if not isinstance(value, dict) or set(value) != set(ran):
        raise ValueError("not the use of the sessions")
    for used in value.values():
        if not isinstance(used, dict) or set(used) != {"usd", "turns", "ms"} or any(
                x is not None and (type(x) not in (int, float) or not 0 <= x < 1e9) for x in used.values()):
            raise ValueError("no numbers")
    return value


def _planned(result: Mapping[str, Any], request: Mapping[str, Any]) -> Row:
    """A report of form 2 (report.py). Its plan came from a machine that had read outside pages: it is checked again."""
    answers = result["answers"]
    if request["mode"] != "overview" or not isinstance(answers, dict) or not set(answers) <= set(roles.ALL):
        raise ValueError("not the answers of such a run")
    if result["methods"] != joined.methods_of(answers):
        raise check.Refused("method_differs")
    model = _text(result["model"], 1_000)[:MAX_MODEL] or "not stated"  # what no session's file told costs no report
    made = plan.read(result["plan"], banking.fixed(request))
    given, queries, usage = _given(result["given"], made), _queries(result["queries"], answers), _usage(result["usage"], answers)
    record = _record(result, MAX_PLANNED_DOCUMENTS)
    if banking.is_asked(request):
        opened = [dt.datetime.fromisoformat(_time(d["opened_at"])).astimezone(dt.UTC) for d in result["documents"]]
        # the run's day, for a figure dated after it is one for later (bank_tables.tables)
        record = dataclasses.replace(record, refused_by=_refused_by(result["refused_by"], given, record),
                                     refusal_numbers=_refusal_numbers(result.get("refusal_numbers", {}), record), day=max(opened).date().isoformat() if opened else None)
    if type(result["at_limit"]) is not bool:
        raise ValueError("at the limit or not")
    try:
        judged = report.judged(answers, given, made, record, request, queries, result["at_limit"])
    except check.Refused as exc:  # no statement stands: at the usage limit that is why
        raise check.Refused("plan_limit", exc.detail, exc.report) if result["at_limit"] and exc.reason == "no_answer" else exc from None
    body = {**report.body(judged, record, made, given, queries, usage, request["country"]), "methods": result["methods"], "review": []}
    if len(json.dumps(body, ensure_ascii=False)) > MAX_PLANNED_BODY:  # what no page shows goes first
        body["record"] |= {"statements": [], "left_out": [], "doubts": []}
    if len(json.dumps(body, ensure_ascii=False)) > MAX_PLANNED_BODY:
        raise ValueError("a body larger than a run can write")
    counts = body["record"]["counts"]
    said = f"questions {counts['questions_answered']} of {counts['questions']}, {counts['words']} words, {counts['documents']} documents"
    return Row("ok", None, model, body, _opened_documents(result, record), said, (*check.main_questions(judged.found), report.standing(judged).counted(), *report.counted(body)))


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
    if len(json.dumps(body, ensure_ascii=False)) > MAX_BODY:
        raise ValueError("a body larger than a run can write")
    documents = _opened_documents(result, record)
    counts = (f"{read.total} statements given, {report.failed} left out by the check, {len(report.removed)} removed by the review,"
              f" {len(documents)} documents")
    return Row("ok", None, model, body, documents, counts, tuple(check.counted(report)))


def judge(result: Any, request: Mapping[str, Any], run: str) -> Row:
    """The row to store. A fault of the check itself is a refusal too: nothing is accepted unchecked."""
    try:
        if (result["request"], result["run"]) != (request["id"], run):
            raise ValueError("the result of another request or run")
        if result["reason"] is not None:
            if result["reason"] not in form.REFUSALS:  # a draft that was refused hands its own reason on (joined.keep_refusal)
                raise ValueError("no reason of a run")
            return Row("refused", result["reason"])
        return _planned(result, request) if "plan" in result else _report(result, request)
    except check.Refused as exc:
        return Row("refused", exc.reason if exc.reason in form.REFUSALS else "check_fault", log=tuple(check.counted(exc.report)) if exc.report else ())
    except (LookupError, TypeError, ValueError, AttributeError, ArithmeticError, RecursionError, fetch.NotRead, httpx.InvalidURL, prepare.Stop,
            plan.PlanError):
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
    for line in row.log:
        print(f"research: {line}")
    if row.status == "refused":
        print(f"research: refused: {row.reason}")
        return 1
    print(f"research: stored: {row.counts}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
