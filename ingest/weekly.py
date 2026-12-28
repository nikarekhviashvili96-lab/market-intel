"""One run of the Weekly letter (SPEC-0020, PLAN-0011 T5): the two steps around the AI writer, as ingest/newsletter.py has
them for the regulatory kind, whose helpers and stored tables it uses.

    python -m ingest.weekly prepare <folder> <state.json>
        The run's request (ISSUE_KIND=weekly, ISSUE_ORIGIN, ISSUE_PERIOD, ISSUE_REQUEST from the environment; the period is
        the week's Friday, YYYY-MM-DD, or empty for the last finished week; a stored request of the site may hold the
        owner's own dates instead, 3 to 31 days), the week's facts, the candidates, the
        reading; then the writer's files in <folder> and, outside it, <state.json> for the guard step.
    python -m ingest.weekly guard <state.json> <execution file> [<second execution file>] [--feedback <file>]
        With --feedback: check the first answer; if it gets the retry, write the list and set the output `retry=true`.
        Without: judge, then store the letter as a draft, or as refused with its reason and fail.
    python -m ingest.weekly facts
        Facts only, no writer call (PLAN-0011 T16; AC-2014): a start by hand with ISSUE_KIND=weekly-facts,
        ISSUE_ORIGIN=generated, the same ISSUE_PERIOD and no ISSUE_REQUEST. Stores one request and one record of the
        kind `weekly` with `status = rejected` and the reason "facts only, no writer": the week's facts, their hash, and
        in the facts every series without a value by its name. A rejected record is shown on no page. It reads no item
        and no page of the web, writes no file and calls no model; it ends green although its record is `rejected`.

- The repository's logs are public: only fixed words, rule names and counts are printed.
- Nothing about the owner's holdings is read, and the writer is given nothing about them (ADR-0107).
- A week with no material is stored as refused with the reason "no material", and the run fails.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
import uuid
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import asdict, dataclass, replace
from pathlib import Path
from typing import Any

from ingest import weekly_terms
from ingest.digest_facts import facts_hash
from ingest.newsletter import (INDEX, PER_FILE, SQL_NEW_REQUEST, SQL_REQUEST, SQL_SOURCE, Stop, _answer, _connect,
                               _counts, _lines, _why, _write, writer_use)
from ingest.newsletter_guard import sources_by_id
from ingest.newsletter_sources import Reading, SourceRecord, SourcesRead, clean_text, read_sources
from ingest.newsletter_terms import NOT_SUMMARISED
from ingest.weekly_candidates import Candidates, Cause, Post, causes_for_writer, choose, load_items
from ingest.weekly_facts import (OwnDates, Week, build, closes_are_stored, day_text, has_material, last_finished_week,
                                 read_inputs as read_facts, release_links)
from ingest.weekly_guard import Judgement, Weekly, judge, public_lines, write_feedback
from ingest.weekly_render import body as render

KIND = "weekly"
Period = Week | OwnDates
NO_MATERIAL = "no material"
NOT_FINISHED = "the closes of the week's last trading day are not stored yet"
NOT_STORED = "the closes are not stored up to the last day of the period yet"
FIRST_ANSWER = "weekly-first-answer.json"  # as newsletter.FIRST_ANSWER: both attempts write one and the same file
FACTS_KIND = "weekly-facts"  # the workflow's word for a facts-only start; what it stores is of the kind KIND
FACTS_ONLY = "facts only, no writer"  # the reason of the record a facts-only run stores

Json = dict[str, Any]


# ── the request ────────────────────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Inputs:
    origin: str
    week: Week
    is_given: bool  # the week was named, not worked out
    request: uuid.UUID | None


@dataclass(frozen=True)
class Request:
    """The stored row of markets.issue_requests that the run works from; its period is Saturday to Friday, or the
    owner's own dates."""

    id: str
    origin: str
    week: Period


def _week(friday: dt.date, now: dt.datetime) -> Week:
    try:
        week = Week(friday)
    except ValueError:
        raise Stop("the period is not a week's Friday") from None
    if week.end > now:
        raise Stop("the week of the period has not ended")
    return week


def _stored_period(origin: str, first: dt.date, last: dt.date, now: dt.datetime) -> Period:
    """What the two days of a stored request mean. Saturday to Friday of a week that is over is that week, however it
    was chosen; any other pair is the owner's own dates, which only a `generated` request may hold."""
    if last.weekday() == 4 and (last - first).days == 6 and Week(last).end <= now:
        return Week(last)
    if origin != "generated":
        raise Stop("the stored request does not agree with the inputs")
    try:
        period = OwnDates(first, last)
    except ValueError:
        raise Stop("the stored dates are not a period of 3 to 31 days") from None
    if last > now.date():
        raise Stop("the last day of the period has not come yet")
    return period


def read_inputs(env: Mapping[str, str], now: dt.datetime) -> Inputs:
    kind, origin, period, request = (env.get(f"ISSUE_{name}", "") for name in ("KIND", "ORIGIN", "PERIOD", "REQUEST"))
    if kind != KIND:
        raise Stop("the input kind is not the weekly kind")
    if origin not in ("scheduled", "generated"):
        raise Stop("the input origin is neither scheduled nor generated")
    week = last_finished_week(now)
    if period:
        try:
            friday = dt.datetime.strptime(period, "%Y-%m-%d").date()
        except ValueError:
            raise Stop("the input period is not a day written as YYYY-MM-DD") from None
        week = _week(friday, now)
    id_ = None
    if request:
        if not re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", request):
            raise Stop("the input request is not an id")
        id_ = uuid.UUID(request)
    return Inputs(origin, week, bool(period), id_)


def open_request(conn: Any, inputs: Inputs, now: dt.datetime) -> Request:
    """The request the site stored, or a new one for the scheduler and a start by hand."""
    if inputs.request is None:
        with conn.transaction():
            row = conn.execute(SQL_NEW_REQUEST, (KIND, inputs.origin, inputs.week.start.date(),
                                                 inputs.week.friday)).fetchone()
        return Request(str(row[0]), inputs.origin, inputs.week)
    row = conn.execute(SQL_REQUEST, (inputs.request,)).fetchone()
    if row is None:
        raise Stop("there is no stored request with the given id")
    kind, origin, start, end, _, links, _ = row
    if (kind, origin) != (KIND, inputs.origin):
        raise Stop("the stored request does not agree with the inputs")
    week = _stored_period(origin, start, end, now)
    if inputs.is_given and week != inputs.week:
        raise Stop("the stored request does not agree with the inputs")
    if links:
        raise Stop("the request holds links of the owner, which this version cannot read yet")
    return Request(str(inputs.request), origin, week)


# ── what the guard step needs of the first step ────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Run:
    request: Request
    facts: Json | None = None  # None until they were built
    release_links: Mapping[str, str] | None = None
    items: int = 0
    chosen: Candidates = Candidates((), (), ())
    sources: SourcesRead[Post] = SourcesRead((), (), 0)


def save_state(path: Path, run: Run) -> None:
    path.write_text(json.dumps(asdict(run), ensure_ascii=False, default=lambda day: day.isoformat()), encoding="utf-8")


def load_state(path: Path) -> Run:
    state = json.loads(path.read_text(encoding="utf-8"))
    request, chosen, sources = state["request"], state["chosen"], state["sources"]
    days = {name: dt.date.fromisoformat(day) for name, day in request["week"].items()}
    week = Week(**days) if "friday" in days else OwnDates(**days)
    return Run(Request(request["id"], request["origin"], week), state["facts"], state["release_links"], state["items"],
               Candidates(tuple(Cause(**_dated(c)) for c in chosen["causes"]),
                          *(tuple(Post(**_dated(p)) for p in chosen[n]) for n in ("posts", "withheld"))),
               SourcesRead(*(tuple(map(_reading, sources[n])) for n in ("read", "not_read")), sources["requests"]))


def _dated(row: Json, name: str = "published_at") -> Json:
    return {**row, name: row[name] and dt.datetime.fromisoformat(row[name])}


def _reading(row: Json) -> Reading[Post]:
    return Reading(**{**row, "candidate": Post(**_dated(row["candidate"])), "page_links": tuple(row["page_links"]),
                      "records": tuple(SourceRecord(**_dated(r, "read_at")) for r in row["records"])})


# ── the writer's files ─────────────────────────────────────────────────────────────────────────────────────────────
def write_writer_files(folder: Path, run: Run) -> int:
    """The index — the week's facts, the causes, what each read post is — and the posts' texts; how many text files.
    Nothing of a post that was not read or may not be summarised, not even its title."""
    assert run.facts is not None
    folder.mkdir(parents=True, exist_ok=True)
    readings = list(sources_by_id(run.sources).items())
    parts = [readings[n:n + PER_FILE] for n in range(0, len(readings), PER_FILE)]
    names = [f"sources-{n}.json" for n in range(1, len(parts) + 1)]
    posts = []
    for name, part in zip(names, parts):
        texts = []
        for id_, r in part:
            both = {"document": r.document_text, "page": r.page_text}
            links = [r.candidate.link, *([r.document_url] if r.document_text and r.document_url else [])]
            day = r.candidate.published_at
            posts.append({"item": id_, "company": r.candidate.publisher, "title": clean_text(r.candidate.title),
                          "date": day_text(day.astimezone(dt.UTC).date()) if day else None,
                          "rests_on_can_be": [kind for kind, text in both.items() if text],
                          "links": list(dict.fromkeys(links)), "text_in": name})
            texts.append({"item": id_, **{kind: _lines(text) for kind, text in both.items() if text}})
        _write(folder / name, texts)
    has_market = bool(run.facts["series"])
    _write(folder / INDEX, {
        "period" if isinstance(run.request.week, OwnDates) else "week": run.request.week.text,
        "parts": [*(["market"] if has_market else []), *(["ai"] if posts else [])],
        "facts": {name: run.facts[name] if has_market else [] for name in ("series", "releases")},
        "causes": causes_for_writer(run.chosen.causes) if has_market else [],
        "posts": posts, "files": names,
    })
    return len(names)


# ── storage ────────────────────────────────────────────────────────────────────────────────────────────────────────
SQL_ISSUE = (
    "insert into markets.issues (request_id, kind, period_start, period_end, origin, status, reason, model, title,"
    " body, shortlist, facts, facts_hash, usage)"
    " values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) returning id"
)


def _json(value: Any) -> str | None:
    return None if value is None else json.dumps(value, ensure_ascii=False)


def store(conn: Any, run: Run, *, reason: str | None = None, model: str | None = None, body: Any = None,
          used: Iterable[tuple[str, str]] = (), usage: Json | None = None) -> None:
    """One letter with its facts and its reading records, all or nothing: good without a `reason`, refused with one."""
    read = {r.candidate.id for r in run.sources.read}
    shortlist = [{"as": "post", **asdict(p), "read": p.id in read} for p in run.chosen.posts]
    shortlist += [{"as": "cause", **asdict(c)} for c in run.chosen.causes]
    for entry in shortlist:
        entry["published_at"] = entry["published_at"] and entry["published_at"].isoformat()
    records = [record for r in (*run.sources.read, *run.sources.not_read) for record in r.records]
    records += [SourceRecord(p.link, p.link, "page", False, NOT_SUMMARISED, None, None, None) for p in run.chosen.withheld]
    used, week = set(used), run.request.week
    with conn.transaction():
        issue = conn.execute(SQL_ISSUE, (
            run.request.id, KIND, week.first, week.last, run.request.origin,
            "ok" if reason is None else "rejected", reason, model, week.title, _json(body), _json(shortlist),
            _json(run.facts), facts_hash(run.facts) if run.facts is not None else None, _json(usage or {}))).fetchone()[0]
        for n, r in enumerate(records, 1):
            conn.execute(SQL_SOURCE, (issue, n, r.item_link, r.url, r.source, r.was_read, r.reason, r.read_at, r.length,
                                      r.fingerprint, (r.item_link, r.source) in used))


def _refuse(run: Run, reason: str, usage: Json | None = None) -> None:
    """Store the refusal of a run that ended before a verdict; a database that cannot be reached changes nothing."""
    try:
        with _connect() as conn:
            store(conn, run, reason=reason, usage=usage)
        print("weekly: stored as refused")
    except Exception as exc:  # noqa: BLE001 — the run fails either way
        print(f"weekly: the refusal could not be stored: {_why(exc)}")


def reading_use(run: Run) -> Json:
    records = [record for r in run.sources.read for record in r.records if record.was_read]
    return {"stored_items": run.items, "causes": len(run.chosen.causes), "requests": run.sources.requests,
            "pages": sum(r.source == "page" for r in records), "documents": sum(r.source == "document" for r in records),
            "characters": sum(r.length or 0 for r in records)}


# ── the two commands ───────────────────────────────────────────────────────────────────────────────────────────────
def read_posts(posts: Sequence[Post]) -> SourcesRead[Post]:
    return read_sources(posts, terms=weekly_terms)


def prepare(folder: Path, state: Path) -> int:
    run: Run | None = None
    try:
        now = dt.datetime.now(dt.UTC)
        inputs = read_inputs(os.environ, now)
        with _connect() as conn:
            run = Run(open_request(conn, inputs, now))
        with _connect() as conn:
            found = read_facts(conn, run.request.week)
            run = replace(run, facts=build(found), release_links=release_links(found))
            if not closes_are_stored(found):
                raise Stop(NOT_STORED if isinstance(run.request.week, OwnDates) else NOT_FINISHED)
            items = load_items(conn, run.request.week)
        run = replace(run, items=len(items), chosen=choose(items))
        run = replace(run, sources=read_posts(run.chosen.posts))
        assert run.facts is not None
        print(f"weekly: {len(run.facts['series'])} series, {len(run.facts['releases'])} releases,"
              f" {len(run.facts['not_in_this_issue'])} figures missing; {len(items)} stored items,"
              f" {len(run.chosen.causes)} causes, {len(run.chosen.posts)} posts, {len(run.chosen.withheld)} withheld;"
              f" {len(run.sources.read)} read, {len(run.sources.not_read)} not read")
        if not has_material(run.facts, len(run.sources.read)):
            raise Stop(NO_MATERIAL)
        files = write_writer_files(folder, run)
        save_state(state, run)
        if isinstance(run.request.week, OwnDates):  # the workflow then adds ingest/weekly_own_dates.md to the instructions
            _output("own_dates=true")
        print(f"weekly: {files} text files for the writer")
        return 0
    except Exception as exc:  # noqa: BLE001 — fail closed; see newsletter._why for what may be said
        why = _why(exc)
        print(f"weekly: stopped: {why}")
        if run is not None:
            _refuse(run, why if why == NO_MATERIAL else f"The run stopped before the writer: {why}", reading_use(run))
        return 1


def read_facts_inputs(env: Mapping[str, str], now: dt.datetime) -> Inputs:
    """A facts-only start: by hand, for a week named as for a letter, and never with a request of the site. It is
    never a `scheduled` start: a scheduled record would stand for the week's letter."""
    if env.get("ISSUE_KIND", "") != FACTS_KIND:
        raise Stop("the input kind is not the facts-only kind")
    if env.get("ISSUE_ORIGIN", "") != "generated":
        raise Stop("a facts-only run is a start by hand: the input origin is not generated")
    if env.get("ISSUE_REQUEST", ""):
        raise Stop("a facts-only run takes no request")
    return read_inputs({"ISSUE_KIND": KIND, "ISSUE_ORIGIN": "generated", "ISSUE_PERIOD": env.get("ISSUE_PERIOD", "")}, now)


def facts() -> int:
    """PLAN-0011 T16: the week's facts by code, stored as a hidden record; nothing for a writer and no writer."""
    run: Run | None = None
    try:
        now = dt.datetime.now(dt.UTC)
        inputs = read_facts_inputs(os.environ, now)
        with _connect() as conn:
            run = Run(open_request(conn, inputs, now))
        with _connect() as conn:
            found = read_facts(conn, run.request.week)
        built = build(found, whole_section_or_none=False)  # every series without a value stays named (AC-2014)
        run = replace(run, facts=built)
        print(f"weekly facts: {len(built['series'])} series, {len(built['releases'])} releases,"
              f" {len(built['not_in_this_issue'])} figures missing;"
              f" the week counts as finished: {'yes' if closes_are_stored(found) else 'no'}")
        with _connect() as conn:
            store(conn, run, reason=FACTS_ONLY, usage={"facts_only": True})
    except Exception as exc:  # noqa: BLE001 — fail closed; see newsletter._why for what may be said
        why = _why(exc)
        print(f"weekly facts: stopped: {why}")
        if run is not None:
            _refuse(run, f"The facts-only run stopped: {why}", {"facts_only": True})
        return 1
    print(f"weekly facts: stored as a hidden record ({FACTS_ONLY})")
    return 0


def _kind(run: Run) -> Weekly:
    assert run.facts is not None
    return Weekly(run.facts, run.chosen.causes)


def _output(line: str) -> None:
    if out := os.environ.get("GITHUB_OUTPUT"):
        with open(out, "a", encoding="utf-8") as f:
            f.write(f"{line}\n")


def _check_first(state: Path, run: Run, execution: str, feedback: Path) -> int:
    answer, _ = _answer(execution)
    result = judge([answer], sources_by_id(run.sources), _kind(run))
    if result.decision != "retry":
        print(f"first answer: {'clean' if result.decision == 'good' else 'refused, no second attempt'}")
        return 0
    write_feedback(str(feedback), answer, result.verdict)
    Path(execution).replace(state.with_name(FIRST_ANSWER))
    print("first answer: " + "\n".join(public_lines(result.verdict)) + "\na second attempt gets the list")
    _output("retry=true")
    return 0


def _judge(run: Run, executions: Sequence[str]) -> tuple[Judgement, str]:
    answers = [_answer(path) for path in executions]
    sources, kind = sources_by_id(run.sources), _kind(run)
    result = judge([answers[0][0]], sources, kind)
    if result.decision == "retry":  # the second answer counts, and a second attempt without one is no answer
        answers = answers if len(answers) == 2 else [*answers, (None, answers[0][1])]
        return judge([answer for answer, _ in answers], sources, kind), answers[1][1]
    return result, answers[0][1]


def _letter(run: Run, result: Judgement) -> Json:
    assert run.facts is not None and run.release_links is not None
    return {"week": run.request.week.text,
            **render(answer=result.answer, facts=run.facts, causes=run.chosen.causes, release_links=run.release_links,
                     read=run.sources.read, not_read=run.sources.not_read, withheld=run.chosen.withheld),
            "warnings": list(result.verdict.rules)}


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
        links = {id_: r.candidate.link for id_, r in sources_by_id(run.sources).items()}
        with _connect() as conn:
            store(conn, run, reason=result.reason, model=model, body=_letter(run, result) if good else result.answer,
                  used=[(links[i["item"]], i["rests_on"]) for i in result.answer["ai"]] if good else (), usage=use)
    except Exception as exc:  # noqa: BLE001 — fail closed; see newsletter._why for what may be said
        print(f"weekly: stopped: {_why(exc)}")
        if run is not None and feedback is None:  # the check of the first answer stores nothing: the last step does
            _refuse(run, f"The run stopped at the guard: {_why(exc)}", use)
        return 1
    for n, counts in enumerate(use["writer"], 1):
        print(f"writer, attempt {n}: {_counts(counts) or 'no counts reported'}")
    if not good:
        print("letter refused and stored as refused: " + "\n".join(public_lines(result.verdict)))
        return 1
    print(f"letter stored as a draft: {len(result.answer['market'])} paragraphs, {len(result.answer['ai'])} AI items")
    if result.verdict.rules:
        print("with format warnings: " + "\n".join(public_lines(result.verdict)))
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) == 3 and args[0] == "prepare":
        return prepare(Path(args[1]), Path(args[2]))
    if args == ["facts"]:
        return facts()
    if args[:1] == ["guard"]:
        if len(args) == 5 and args[3] == "--feedback":
            return guard(Path(args[1]), args[2:3], Path(args[4]))
        if len(args) in (3, 4) and "--feedback" not in args:
            return guard(Path(args[1]), args[2:], None)
    print("usage: python -m ingest.weekly prepare <folder> <state.json>"
          " | guard <state.json> <execution file> [<second one>] [--feedback <file>] | facts")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
