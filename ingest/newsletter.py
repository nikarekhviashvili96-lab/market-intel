"""One run of the newsletter (SPEC-0019, PLAN-0006 T9): the job's two steps around the AI writer, as the Digest has them.

    python -m ingest.newsletter prepare <folder> <state.json>
        The run's request (ISSUE_KIND, ISSUE_ORIGIN, ISSUE_PERIOD, ISSUE_REQUEST from the environment), the period's
        Radar items, the shortlist, the reading; then the writer's files in <folder> and, outside it, <state.json> for
        the guard step. With nothing to write from it stores a refused issue and fails.
    python -m ingest.newsletter guard <state.json> <execution file> [<second execution file>] [--feedback <file>]
        With --feedback: check the first answer; if it gets the retry, write the list and set the output `retry=true`.
        Without: judge, then store the issue as a draft, or as refused with its reason and fail.

- The writer's files hold the read candidates only: nothing of a withheld or unread item, not even its title. Those are
  put under "Could not be read" by code, after the guard.
- The repository's logs are public: only fixed words, rule names and counts are printed — never a title, an address, a
  text, a reason or an exception's message.
- A fault anywhere ends the run as failed, and never leaves a good issue; once the run has its request, the refusal is
  stored if the database can still be reached.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
import textwrap
import uuid
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from contextlib import AbstractContextManager
from dataclasses import asdict, dataclass, replace
from pathlib import Path
from typing import Any

from ingest.newsletter_guard import (Judgement, filled, judge, public_lines, read_execution, sources_by_id,
                                     write_feedback)
from ingest.newsletter_regulatory import Regulatory
from ingest.newsletter_select import Candidate, Selection, select
from ingest.newsletter_sources import Reading, SourceRecord, SourcesRead, read_sources
from ingest.newsletter_terms import NOT_SUMMARISED, may_give_to_writer
from ingest.newsletter_topics import STANDARD_TOPICS, RadarItem, title_key, unique_items

LAST_DAYS = 30  # the period of a start without one: today (UTC) and the 29 days before it
MAX_DAYS = 92  # the longest period the site may ask for (SPEC-0022 REQ-2201)
COPY_DAYS = 30  # how far before the period the original of a copy may lie (SPEC-0022 REQ-2203)
MAX_LISTED = 5  # under "Could not be read"
PER_FILE = 3  # candidates in one of the writer's text files
MAX_FILES = 11  # 33 candidates: 24, 4 of left-out kinds and 5 links of the owner (SPEC-0019 §7)
LINE_CHARS = 1_000  # the writer's reading tool cuts a line after 2,000 characters
INDEX = "index.json"
# Beside the state. The writer's action gives every attempt one and the same output file, so the first answer is moved
# away before the second attempt: what then stands in that file can only be the second answer.
FIRST_ANSWER = "newsletter-first-answer.json"

Json = dict[str, Any]


class Stop(Exception):
    """The run cannot go on. The text is one of this file's own fixed sentences, so it may be printed and stored."""


# ── the period and the title ───────────────────────────────────────────────────────────────────────────────────────
# Written out: the names of Python's calendar follow the machine's language.
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November",
          "December")


def _month(first: dt.date) -> tuple[dt.date, dt.date]:
    """The first and last day of the month that begins on `first`."""
    return first, (first + dt.timedelta(days=31)).replace(day=1) - dt.timedelta(days=1)


def _day(day: dt.date, *, year: bool) -> str:
    return f"{MONTHS[day.month - 1]} {day.day}" + (f", {day.year}" if year else "")


def title(start: dt.date, end: dt.date) -> str:
    """REQ-1911: the regulatory kind's title, in the owner's words."""
    if (start, end) == _month(start.replace(day=1)):
        period = f"{MONTHS[start.month - 1]} {start.year}"
    elif start == end:
        period = _day(end, year=True)
    else:
        period = f"{_day(start, year=start.year != end.year)} to {_day(end, year=True)}"
    return f"International Regulatory Review — {period}"


# ── the request ────────────────────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Inputs:
    """The workflow's four inputs, checked."""

    kind: str
    origin: str
    period: tuple[dt.date, dt.date] | None  # a whole month; None when the input is empty
    request: uuid.UUID | None


@dataclass(frozen=True)
class Request:
    """The stored row of markets.issue_requests that the run works from."""

    id: str
    kind: str
    origin: str
    start: dt.date
    end: dt.date
    focus: tuple[str, ...] = ()
    skip: bool = False  # "Skip what I already have" (SPEC-0022): only on a request the owner stored from the site


def read_inputs(env: Mapping[str, str], today: dt.date) -> Inputs:
    kind, origin, period, request = (env.get(f"ISSUE_{name}", "") for name in ("KIND", "ORIGIN", "PERIOD", "REQUEST"))
    if kind == "weekly":
        raise Stop("the weekly kind is not built yet")
    if kind != "regulatory":
        raise Stop("the input kind is not a known kind")
    if origin not in ("scheduled", "generated"):
        raise Stop("the input origin is neither scheduled nor generated")
    month = None
    if period:
        if not re.fullmatch(r"[0-9]{4}-[0-9]{2}", period):
            raise Stop("the input period is not a month written as YYYY-MM")
        try:
            month = _month(dt.date(int(period[:4]), int(period[5:]), 1))
        except (ValueError, OverflowError):
            raise Stop("the input period is not a month") from None
        if month[1] >= today:
            raise Stop("the month of the input period has not ended")
    elif origin == "scheduled":
        raise Stop("a scheduled start needs a period")
    id_ = None
    if request:
        if not re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", request):
            raise Stop("the input request is not an id")
        id_ = uuid.UUID(request)
    return Inputs(kind, origin, month, id_)


SQL_REQUEST = (
    "select kind, origin, period_start, period_end, focus, links, skip_covered from markets.issue_requests"
    " where id = %s"
)
SQL_NEW_REQUEST = (
    "insert into markets.issue_requests (kind, origin, period_start, period_end) values (%s, %s, %s, %s) returning id"
)


def open_request(conn: Any, inputs: Inputs, today: dt.date) -> Request:
    """The request the site stored, or a new one without choices and creator for the scheduler and a start by hand."""
    if inputs.request is None:
        start, end = inputs.period or (today - dt.timedelta(days=LAST_DAYS - 1), today)
        with conn.transaction():
            row = conn.execute(SQL_NEW_REQUEST, (inputs.kind, inputs.origin, start, end)).fetchone()
        return Request(str(row[0]), inputs.kind, inputs.origin, start, end)
    row = conn.execute(SQL_REQUEST, (inputs.request,)).fetchone()
    if row is None:
        raise Stop("there is no stored request with the given id")
    kind, origin, start, end, focus, links, skip = row
    if (kind, origin) != (inputs.kind, inputs.origin) or inputs.period not in (None, (start, end)):
        raise Stop("the stored request does not agree with the inputs")
    if start > end:
        raise Stop("the first day of the stored request is after its last day")
    if end > today:
        raise Stop("the last day of the stored request is after today")
    if (end - start).days >= MAX_DAYS:
        raise Stop(f"the stored request holds more than {MAX_DAYS} days")
    if skip and origin != "generated":
        raise Stop("a scheduled request cannot skip what an earlier issue had")
    if links:
        raise Stop("the request holds links of the owner, which this version cannot read yet")
    return Request(str(inputs.request), kind, origin, start, end, tuple(focus), skip)


SQL_ITEMS = (
    "select source_id, publisher, category, title, link, published_at from markets.feed_items"
    " where kind = 'radar' and published_at >= %s and published_at < %s order by published_at, link"
)


def _midnight(day: dt.date) -> dt.datetime:
    return dt.datetime.combine(day, dt.time(tzinfo=dt.UTC))


def load_items(conn: Any, request: Request) -> list[RadarItem]:
    """The Radar items published in the period, by their date in UTC."""
    between = (_midnight(request.start), _midnight(request.end + dt.timedelta(days=1)))
    return [RadarItem(*row) for row in conn.execute(SQL_ITEMS, between).fetchall()]


# ── "Skip what I already have" (SPEC-0022 REQ-2203) ────────────────────────────────────────────────────────────────
# The site counts by the same rule (web/lib/newsletter-new-items.ts); one fixture holds both to it.
SQL_GOOD_ISSUES = (
    "select i.period_start, i.period_end, r.created_at from markets.issues i"
    " join markets.issue_requests r on r.id = i.request_id where i.kind = %s and i.status = 'ok'"
)
SQL_STORED = (
    "select f.source_id, f.title, f.link, f.published_at, f.as_of, exists (select from markets.issue_sources s"
    " join markets.issues i on i.id = s.issue_id where s.item_link = f.link and s.used and i.kind = %s"
    " and i.status = 'ok') from markets.feed_items f"
    " where f.kind = 'radar' and f.published_at >= %s and f.published_at < %s"
)


def _utc_day(at: dt.datetime) -> dt.date:
    return at.astimezone(dt.UTC).date()


def leave_out(conn: Any, request: Request, items: list[RadarItem]) -> tuple[list[RadarItem], int]:
    """The items no earlier good issue had, and how many were left out; it only ever removes. An issue had an item when
    its period holds the item's day and the item was stored before the issue was asked for, whatever it did with it. A
    later copy of a title that an issue summarised goes too. Without the tick, and for a scheduled run whatever its row
    says, nothing is read and every item stays."""
    if not request.skip or request.origin != "generated":
        return items, 0
    issues = conn.execute(SQL_GOOD_ISSUES, (request.kind,)).fetchall()
    between = (_midnight(request.start - dt.timedelta(days=COPY_DAYS)), _midnight(request.end + dt.timedelta(days=1)))
    stored_at: dict[str, dt.datetime] = {}
    summarised: dict[tuple[str, str], dt.date] = {}  # an institution's title → the first day it was summarised from
    for source, title_, link, published, stored, used in conn.execute(SQL_STORED, (request.kind, *between)).fetchall():
        stored_at[link] = stored
        if used:
            key, day = (source, title_key(title_)), _utc_day(published)
            summarised[key] = min(day, summarised.get(key, day))

    def had(item: RadarItem) -> bool:
        day, stored = _utc_day(item.published_at), stored_at.get(item.link)
        if stored and any(start <= day <= end and stored < asked for start, end, asked in issues):
            return True
        return summarised.get((item.source_id, title_key(item.title)), day) < day

    new = [item for item in items if not had(item)]
    return unique_items(new), len(items) - len(new)


# ── what the guard step needs of the first step ────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Run:
    request: Request
    items: int = 0  # Radar items of the period
    selection: Selection = Selection((), ())
    sources: SourcesRead[Candidate] = SourcesRead((), (), 0)
    summarisable: int = 0  # the items the shortlist was made from whose source may be summarised
    left_out: int = 0  # already had by an earlier issue


def save_state(path: Path, run: Run) -> None:
    path.write_text(json.dumps(asdict(run), ensure_ascii=False, default=lambda day: day.isoformat()), encoding="utf-8")


def load_state(path: Path) -> Run:
    state = json.loads(path.read_text(encoding="utf-8"))
    request, sources = state["request"], state["sources"]
    dates = {name: dt.date.fromisoformat(request[name]) for name in ("start", "end")}
    return Run(Request(**{**request, **dates, "focus": tuple(request["focus"])}), state["items"],
               Selection(*(tuple(map(_candidate, state["selection"][n])) for n in ("candidates", "withheld"))),
               SourcesRead(*(tuple(map(_reading, sources[n])) for n in ("read", "not_read")), sources["requests"]),
               state["summarisable"], state["left_out"])


def _candidate(row: Json) -> Candidate:
    return Candidate(**{**row, "links": tuple(row["links"]),
                        "published_at": dt.datetime.fromisoformat(row["published_at"])})


def _reading(row: Json) -> Reading[Candidate]:
    records = tuple(SourceRecord(**{**r, "read_at": r["read_at"] and dt.datetime.fromisoformat(r["read_at"])})
                    for r in row["records"])
    return Reading(**{**row, "candidate": _candidate(row["candidate"]), "records": records,
                      "page_links": tuple(row["page_links"])})


# ── the writer's files ─────────────────────────────────────────────────────────────────────────────────────────────
def _lines(text: str) -> list[str]:
    """The text's own lines, a long one folded at a space."""
    return [part for line in text.splitlines()
            for part in textwrap.wrap(line, LINE_CHARS, break_on_hyphens=False) or [""]]


def _write(path: Path, content: Any) -> None:
    path.write_text(json.dumps(content, ensure_ascii=False, indent=1), encoding="utf-8")


def write_writer_files(folder: Path, run: Run) -> int:
    """The index (what each read candidate is) and the texts, PER_FILE candidates a file; how many text files."""
    folder.mkdir(parents=True, exist_ok=True)
    readings = list(sources_by_id(run.sources).items())
    parts = [readings[n:n + PER_FILE] for n in range(0, len(readings), PER_FILE)]
    if len(parts) > MAX_FILES:
        raise ValueError("more candidates than the writer's files can hold")
    index = []
    for n, part in enumerate(parts, 1):
        name = f"sources-{n}.json"
        texts = []
        for id_, r in part:
            story = r.candidate
            both = {"document": r.document_text, "page": r.page_text}
            links = [*story.links, *([r.document_url] if r.document_text and r.document_url else [])]
            index.append({
                "item": id_, "institution": story.publisher,
                "date": _day(story.published_at.astimezone(dt.UTC).date(), year=True),
                "title": story.title, "topic_by_title": story.topic, "left_out_kind": story.left_out,
                "rests_on_can_be": [name for name, text in both.items() if text],
                "links": list(dict.fromkeys(link for link in links if link.startswith("https://"))), "text_in": name,
            })
            texts.append({"item": id_, **{name: _lines(text) for name, text in both.items() if text}})
        _write(folder / name, texts)
    _write(folder / INDEX, {
        "period": f"{_day(run.request.start, year=True)} to {_day(run.request.end, year=True)}",
        "topics": {str(n): name for n, name in STANDARD_TOPICS.items()}, "focus": list(run.request.focus),
        "files": [f"sources-{n}.json" for n in range(1, len(parts) + 1)], "items": index,
    })
    return len(parts)


# ── the issue ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _not_read(run: Run) -> list[Json]:
    """REQ-1908: the block "Could not be read" — title and link only, the highest points first."""
    unread = [(r.candidate, r.words) for r in run.sources.not_read]
    unread += [(c, NOT_SUMMARISED) for c in run.selection.withheld]
    unread.sort(key=lambda pair: (-pair[0].points, -pair[0].published_at.timestamp()))
    return [{"institution": c.publisher, "date": c.published_at.astimezone(dt.UTC).date().isoformat(),
             "title": c.title, "link": c.link, "words": words} for c, words in unread[:MAX_LISTED]]


def assemble(answer: Json, run: Run, warnings: Iterable[str] = ()) -> Json:
    """The body of a good issue: the writer's sentences, and everything else by code (REQ-1910, REQ-1911)."""
    readings = sources_by_id(run.sources)

    def item(written: Json) -> Json:
        fields = filled(readings[written["item"]], written["rests_on"])
        return {"id": written["item"], "institution": fields.institution, "date": fields.date.isoformat(),
                "title": fields.title, "link": fields.link, "mark": fields.mark, "star": written["star"],
                "summary": written["summary"], "why_it_matters": (written.get("why_it_matters") or "").strip() or None,
                "rests_on": written["rests_on"]}

    topics = [{"topic": n, "name": name, "items": [item(i) for i in answer["items"] if i["topic"] == n]}
              for n, name in sorted(STANDARD_TOPICS.items())]
    # what a generated issue was chosen from (SPEC-0022 REQ-2207); a scheduled one carries nothing of it
    chosen_from = {"chosen_from": {"skip": run.request.skip, "can_be_summarised": run.summarisable,
                                   "left_out": run.left_out}} if run.request.origin == "generated" else {}
    return {
        "focus": list(run.request.focus),
        "in_short": [{"item": s["item"], "text": s["text"]} for s in answer["in_short"]],
        "topics": [t for t in topics if t["items"]],
        "also_worth_knowing": [item(i) for i in answer["also_worth_knowing"]],
        "could_not_be_read": _not_read(run),
        "counts": {"read": len(run.sources.read), "not_read": len(run.sources.not_read),
                   "withheld": len(run.selection.withheld)},
        "always_stay": list(answer["always_stay"]),
        "warnings": list(warnings),
        **chosen_from,
    }


# ── storage ────────────────────────────────────────────────────────────────────────────────────────────────────────
SQL_ISSUE = (
    "insert into markets.issues (request_id, kind, period_start, period_end, origin, status, reason, model, title,"
    " body, shortlist, usage) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) returning id"
)
SQL_SOURCE = (
    "insert into markets.issue_sources (issue_id, position, item_link, url, source, was_read, reason, read_at, length,"
    " fingerprint, used) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)"
)


def store(conn: Any, run: Run, *, reason: str | None = None, model: str | None = None, body: Any = None,
          usage: Json | None = None) -> None:
    """One issue with its reading records, all or nothing: good without a `reason`, refused with one."""
    good = reason is None
    read = {r.candidate.link for r in run.sources.read}
    shortlist = [{**asdict(c), "published_at": c.published_at.isoformat(), "read": c.link in read}
                 for c in run.selection.candidates]
    used = set()
    if good:
        links = {id_: r.candidate.link for id_, r in sources_by_id(run.sources).items()}
        items = [*(i for t in body["topics"] for i in t["items"]), *body["also_worth_knowing"]]
        used = {(links[i["id"]], i["rests_on"]) for i in items}
    records = [record for r in (*run.sources.read, *run.sources.not_read) for record in r.records]
    listed = {i["link"] for i in _not_read(run)}  # an item of the issue has its record, a withheld one too
    records += [SourceRecord(c.link, c.link, "page", False, NOT_SUMMARISED, None, None, None)
                for c in run.selection.withheld if c.link in listed]
    q = run.request
    with conn.transaction():
        issue = conn.execute(SQL_ISSUE, (
            q.id, q.kind, q.start, q.end, q.origin, "ok" if good else "rejected", reason, model, title(q.start, q.end),
            None if body is None else json.dumps(body, ensure_ascii=False), json.dumps(shortlist, ensure_ascii=False),
            json.dumps(usage or {}))).fetchone()[0]
        for n, r in enumerate(records, 1):
            conn.execute(SQL_SOURCE, (issue, n, r.item_link, r.url, r.source, r.was_read, r.reason, r.read_at,
                                      r.length, r.fingerprint, (r.item_link, r.source) in used))


def _connect() -> AbstractContextManager[Any]:
    """The database as the job's role; what was written is kept when the block ends without a fault."""
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    if not url:
        raise Stop("INGEST_DATABASE_URL is not set")
    import psycopg

    return psycopg.connect(url, connect_timeout=20)


def _why(exc: Exception) -> str:
    """What may be said of a fault: this file's own sentence, or the fault's kind — a message may quote a source."""
    return str(exc) if isinstance(exc, Stop) else f"a fault of the run ({type(exc).__name__})"


def _refuse(run: Run, reason: str, usage: Json | None = None) -> None:
    """Store the refusal of a run that ended before a verdict; a database that cannot be reached changes nothing."""
    try:
        with _connect() as conn:
            store(conn, run, reason=reason, usage=usage)
        print("newsletter: stored as refused")
    except Exception as exc:  # noqa: BLE001 — the run fails either way
        print(f"newsletter: the refusal could not be stored: {_why(exc)}")


# ── use, in counts ─────────────────────────────────────────────────────────────────────────────────────────────────
def reading_use(run: Run) -> Json:
    records = [record for r in run.sources.read for record in r.records if record.was_read]
    kinds = Counter(record.source for record in records)
    return {"radar_items": run.items, "requests": run.sources.requests, "pages": kinds["page"],
            "documents": kinds["document"], "characters": sum(record.length or 0 for record in records)}


def writer_use(path: str) -> Json:
    """The steps and tokens that Claude's execution file reports: whole numbers only, and none that it does not hold."""
    try:
        messages = json.loads(Path(path).read_text(encoding="utf-8"))
        last = [m for m in messages if m.get("type") == "result"][-1]
        tokens = last.get("usage") or {}
        found = {"steps": last.get("num_turns"), **{name: tokens.get(f"{name}_tokens") for name in (
            "input", "output", "cache_creation_input", "cache_read_input")}}
    except Exception:  # noqa: BLE001 — the counts are a report, never a reason to fail
        return {}
    return {name: n for name, n in found.items() if type(n) is int and 0 <= n < 10**12}


def _counts(use: Json) -> str:
    return ", ".join(f"{name.replace('_', ' ')} {n}" for name, n in use.items())


# ── the two commands ───────────────────────────────────────────────────────────────────────────────────────────────
def prepare(folder: Path, state: Path) -> int:
    run: Run | None = None
    try:
        today = dt.datetime.now(dt.UTC).date()
        inputs = read_inputs(os.environ, today)
        with _connect() as conn:
            run = Run(open_request(conn, inputs, today))
        with _connect() as conn:
            items = load_items(conn, run.request)
            chosen_from, left_out = leave_out(conn, run.request, items)
        run = Run(run.request, len(items), select(chosen_from, may_give_to_writer, run.request.focus),
                  summarisable=sum(may_give_to_writer(i.source_id) for i in chosen_from), left_out=left_out)
        print(f"newsletter: {len(items)} Radar items in the period, {len(run.selection.candidates)} on the shortlist,"
              f" {len(run.selection.withheld)} withheld by their source's terms")
        if run.request.skip:
            print(f"newsletter: {run.summarisable} new items that can be summarised, {left_out} left out")
        run = replace(run, sources=read_sources(run.selection.candidates))
        print(f"newsletter: {len(run.sources.read)} read, {len(run.sources.not_read)} not read;"
              f" {_counts(reading_use(run))}")
        if not run.sources.read:
            raise Stop("no source could be read, so there is nothing to write from")
        files = write_writer_files(folder, run)
        save_state(state, run)
        print(f"newsletter: {files} text files for the writer")
        return 0
    except Exception as exc:  # noqa: BLE001 — fail closed; see _why for what may be said
        print(f"newsletter: stopped: {_why(exc)}")
        if run is not None:
            _refuse(run, f"The run stopped before the writer: {_why(exc)}", reading_use(run))
        return 1


def _answer(path: str) -> tuple[Any, str]:
    """The answer and the model's name, fit to be stored; a file that cannot be read is no answer."""
    try:
        answer, model = read_execution(path)
    except Exception:  # noqa: BLE001 — for example JSON nested too deeply
        answer, model = None, ""
    return answer, re.sub(r"[^A-Za-z0-9._:/@()\[\]-]", "", model)[:100] or "unknown"


def _check_first(state: Path, run: Run, execution: str, feedback: Path) -> int:
    answer, _ = _answer(execution)
    result = judge([answer], sources_by_id(run.sources), Regulatory())
    if result.decision != "retry":
        print(f"first answer: {'clean' if result.decision == 'good' else 'refused, no second attempt'}")
        return 0
    write_feedback(str(feedback), answer, result.verdict)
    Path(execution).replace(state.with_name(FIRST_ANSWER))
    print("first answer: " + "\n".join(public_lines(result.verdict)) + "\na second attempt gets the list")
    if out := os.environ.get("GITHUB_OUTPUT"):
        with open(out, "a", encoding="utf-8") as f:
            f.write("retry=true\n")
    return 0


def _judge(run: Run, executions: Sequence[str]) -> tuple[Judgement, str]:
    answers = [_answer(path) for path in executions]
    sources, kind = sources_by_id(run.sources), Regulatory()
    result = judge([answers[0][0]], sources, kind)
    if result.decision == "retry":  # the second answer counts, and a second attempt without one is no answer
        answers = answers if len(answers) == 2 else [*answers, (None, answers[0][1])]
        result = judge([answer for answer, _ in answers], sources, kind)
        return result, answers[1][1]
    return result, answers[0][1]


def guard(state: Path, executions: Sequence[str], feedback: Path | None) -> int:
    run: Run | None = None
    use: Json = {}
    try:
        run = load_state(state)
        if feedback is not None:
            return _check_first(state, run, executions[0], feedback)
        first = state.with_name(FIRST_ANSWER)
        if retried := first.exists():
            executions = [str(first), *(executions[1:] or ["missing"])]
        use = {**reading_use(run), "retry": retried, "writer": [writer_use(path) for path in executions]}
        result, model = _judge(run, executions)
        good = result.decision == "good"
        body = assemble(result.answer, run, result.verdict.rules) if good else result.answer
        with _connect() as conn:
            store(conn, run, reason=result.reason, model=model, body=body, usage=use)
    except Exception as exc:  # noqa: BLE001 — fail closed; see _why for what may be said
        print(f"newsletter: stopped: {_why(exc)}")
        if run is not None and feedback is None:  # the check of the first answer stores nothing: the last step does
            _refuse(run, f"The run stopped at the guard: {_why(exc)}", use)
        return 1
    for n, counts in enumerate(use["writer"], 1):
        print(f"writer, attempt {n}: {_counts(counts) or 'no counts reported'}")
    if not good:
        print("issue refused and stored as refused: " + "\n".join(public_lines(result.verdict)))
        return 1
    items = sum(len(t["items"]) for t in body["topics"])
    print(f"issue stored as a draft: {items} items under {len(body['topics'])} topics,"
          f" {len(body['also_worth_knowing'])} also worth knowing, {len(body['could_not_be_read'])} listed as not read")
    if result.verdict.rules:
        print("with format warnings: " + "\n".join(public_lines(result.verdict)))
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) == 3 and args[0] == "prepare":
        return prepare(Path(args[1]), Path(args[2]))
    if args[:1] == ["guard"]:
        if len(args) == 5 and args[3] == "--feedback":
            return guard(Path(args[1]), args[2:3], Path(args[4]))
        if len(args) in (3, 4) and "--feedback" not in args:
            return guard(Path(args[1]), args[2:], None)
    print("usage: python -m ingest.newsletter prepare <folder> <state.json>"
          " | guard <state.json> <execution file> [<second one>] [--feedback <file>]")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
