"""The rounds of a research plan, decided by code (the owner's order of 2026-12-28, points 4 and 5): which session gets which
questions, what goes out again, and whether there is a third round.

- What the lead researcher wrote is data. It reaches a later session only through `read_request` and `read_draft`, between
  the run's marks (security review of 2026-12-28, U1), from the files this module writes into the reader's folder.
- After the first round every question goes out again that has neither an answer that held nor three honest searches
  (gaps.py), with it what the lead researcher added and the answers it found thin. A question that asks for a figure goes
  out whenever the figure is not there, however often it was searched (the owner's order of 2026-12-29, point 1).
- Code asks two things itself in that round: who creates, owns and supervises each body or tool the findings name, as far as
  no statement says it (point 2), and what an international body found when its own site refused (point 6).
- A session that ended without an answer ends no run (the owner's order of 2026-12-30, point 2). Its questions go out again to a
  session with fewer of them than it had, with the addresses it had opened, so that nothing is looked for twice.
- A third round there is only for main questions that are still open, and only while the job's time and the run's money
  allow what must follow it.
- Nothing is printed here; `session.py` prints counts.
"""

from __future__ import annotations

import datetime as dt
import json
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from ingest.research import bank_tables, banking, check, doubts, fetch, findings, form, gaps, plan, reader, report, roles, shown

TBILISI = dt.timezone(dt.timedelta(hours=4))
REQUEST, PLAN, STATE = "request.json", "plan.json", "rounds.json"
MOST_THIN = 6  # answered questions the lead researcher may send out again
MOST_AGAIN = 9  # questions of a session of the second round: with more, none gets its three searches
LOST_WEIGHS = 3  # a question of a lost session is read for from the start: it cost about 0.40 US dollars, one of a second round 0.10
MOST_THIRD = 3  # of the third round: with 3 it answered for 0.42 US dollars in the run 52595013846
_IDS = form.list_of(form.text_of(5), 4)
LEAD_SECOND_SCHEMA = form.object_of(
    questions=plan.MORE_SCHEMA["properties"]["questions"], thin=form.list_of(form.text_of(4), MOST_THIN),
    bodies=form.list_of(form.object_of(name=form.text_of(100), local=form.or_null(form.text_of(100)), **{what: _IDS for what in plan.TELLS}), plan.MOST_BODIES))
_ASKED = ("id", "question", "main", "figure", "where", "search_en", "search_local")
MOST_TITLE = 200


def schema(session: str) -> dict[str, Any]:
    return {roles.LEAD: plan.SCHEMA, roles.LEAD_SECOND: LEAD_SECOND_SCHEMA, **dict.fromkeys(roles.REVIEWERS, doubts.SCHEMA),
            roles.EDITOR: report.SCHEMA}.get(session, findings.SCHEMA)


# ── the files of a run ─────────────────────────────────────────────────────────────────────────────────────────────
def _write(file: Path, value: object) -> None:
    file.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8", newline="\n")


def _read(file: Path) -> Any:
    return json.loads(file.read_text(encoding="utf-8"))


def material_file(folder: Path, session: str) -> Path:
    """What `read_request` hands a session beside the request's fields."""
    return folder / f"given-{session}.json"


def _today(now: dt.datetime) -> str:
    return now.astimezone(TBILISI).date().isoformat()


def start(folder: Path, now: dt.datetime) -> None:
    """The run begins: the time its limit counts from, and the date for the lead researcher."""
    _write(folder / STATE, {"started": now.isoformat(), "given": {}})
    topic = {"fixed_questions": banking.for_the_lead()} if banking.is_asked(_read(folder / REQUEST)) else {}
    _write(material_file(folder, roles.LEAD), {"today": _today(now), **topic})


def given(folder: Path) -> dict[str, list[str]]:
    """Session → the questions it was sent, for the sessions that were."""
    return _read(folder / STATE)["given"]


def the_plan(folder: Path) -> plan.Plan:
    return plan.read(_read(folder / PLAN), banking.fixed(_read(folder / REQUEST)))


def answers(folder: Path) -> dict[str, Any]:
    """The answer of every session that ran."""
    return {session: _answer(folder, session) for session in roles.ALL if (folder / f"answer-{session}.json").exists()}


def _answer(folder: Path, session: str) -> Any:
    file = folder / f"answer-{session}.json"
    return _read(file)["answer"] if file.exists() else None


def _send(folder: Path, shares: Mapping[str, Sequence[str]], materials: Mapping[str, Mapping[str, Any]]) -> None:
    state = _read(folder / STATE)
    state["given"].update({session: list(ids) for session, ids in shares.items()})
    for session, material in materials.items():
        _write(material_file(folder, session), material)
    _write(folder / STATE, state)


# ── the first round ────────────────────────────────────────────────────────────────────────────────────────────────
def first(folder: Path, now: dt.datetime) -> plan.Plan:
    """The lead researcher's plan, checked and fixed, and its questions shared among the reading sessions. A
    PlanError goes up: without a plan nothing is researched."""
    made = plan.first(_answer(folder, roles.LEAD), banking.fixed(_read(folder / REQUEST)))
    _write(folder / PLAN, made.kept())
    shares = {session: made.of(n) for n, session in enumerate(roles.READING, 1)}
    _send(folder, {session: [q["id"] for q in questions] for session, questions in shares.items()},
          {session: {"today": _today(now), "official_language": made.official_language, "questions": [_asked(q, made) for q in questions]}
           for session, questions in shares.items()})
    return made


def _asked(question: Mapping[str, Any], made: plan.Plan) -> dict[str, Any]:
    """A question as a session gets it; one of a fixed topic with the figures it asks for as fields (banking.py)."""
    wanted = banking.wanted(question["id"]) if banking.holds(made.questions) else []
    return {**{name: question[name] for name in _ASKED}, **({"fields": wanted} if wanted else {})}


# ── after a round ──────────────────────────────────────────────────────────────────────────────────────────────────
def found_so_far(folder: Path) -> findings.Found:
    """Every answer so far, after the check."""
    sent = given(folder)
    return findings.check_answers({session: _answer(folder, session) for session in sent}, reader.checked(folder), sent, with_fields=banking.holds(the_plan(folder).questions))


def still_open(folder: Path, found: findings.Found, country: str) -> list[gaps.Gap]:
    sessions = [gaps.Session(ids, found.named[session], shown.queries(folder, session)) for session, ids in given(folder).items()]
    return gaps.after(the_plan(folder).questions, found.statements, sessions, country)


def draft_for_the_lead(folder: Path, country: str) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """What the lead researcher sees after the first round: its plan with what is open, the counts, and the statements
    that held. No word of a page but what stands in a statement."""
    found = found_so_far(folder)
    left = {gap.question: gap for gap in still_open(folder, found, country)}
    answers, done = [s["question"] for s in found.statements], gaps.answered(found.statements, the_plan(folder).questions)
    questions = [{**{name: q[name] for name in _ASKED}, "statements": answers.count(q["id"]),
                  "state": "open" if q["id"] in left or q["figure"] and q["id"] not in done else "answered" if q["id"] in answers else "searched, not found"} for q in the_plan(folder).questions]
    return ({"questions": questions, "statements_left_out": found.failed},
            [{name: s[name] for name in ("id", "question", "text", "level", "article", "figure", "press")} for s in found.statements])


def second(folder: Path, country: str, now: dt.datetime) -> dict[str, list[str]]:
    """The second round: session → its questions. Without an answer of the lead researcher, or with one that is not as
    agreed, the code's own list goes out alone. Time and money are asked for the sessions that go out and no other."""
    made, found = the_plan(folder), found_so_far(folder)
    answer, thin = _answer(folder, roles.LEAD_SECOND), []
    before = len(made.questions)
    bodies: list[dict[str, Any]] = []
    if answer is not None and not form.shape_problems(answer, LEAD_SECOND_SCHEMA):
        answered = gaps.answered(found.statements)
        thin = [q["id"] for q in made.questions if q["id"] in answer["thin"] and q["id"] in answered]
        try:
            made = plan.more(made, {"questions": answer["questions"]})
        except plan.PlanError:
            pass
        bodies = _bodies(answer["bodies"], found) if plan.asks_who(_read(folder / REQUEST)) else []
    added = len(made.questions)
    made = plan.about_findings(plan.about_bodies(made, bodies), refused_institutions(folder, found))
    _write(folder / PLAN, made.kept())
    lost = {q for had in _silent(folder, found).values() for q in had}
    done, still = gaps.answered(found.statements, made.questions), {gap.question for gap in still_open(folder, found, country)}
    old, by_code = made.questions[:before], made.questions[added:]
    lacks = banking.missing(found.statements, _today(now)) if banking.holds(made.questions) else {}
    no_figure = [q["id"] for q in old if q["figure"] and q["id"] not in done or q["id"] in lacks]
    ids = list(dict.fromkeys([*(q["id"] for q in old if q["main"] and q["id"] in {*still, *lost, *no_figure}),  # every open main question first
                              *(q["id"] for q in old if q["id"] in lost), *no_figure, *(q["id"] for q in old if q["id"] in still), *thin,
                              *(q["id"] for q in made.questions[before:added]), *(q["id"] for q in by_code if q["body"] is None), *(q["id"] for q in by_code)]))
    shares = dict(zip(roles.AGAIN, _shares(folder, found, ids, len(roles.AGAIN), MOST_AGAIN, LOST_WEIGHS)))
    if not _has_room(folder, now, *shares):  # one session, when one fits
        shares = dict(zip(roles.AGAIN[:1], _shares(folder, found, ids, 1, MOST_AGAIN, LOST_WEIGHS))) if _has_room(folder, now, roles.AGAIN[0]) else {}
    _send(folder, shares, {session: _material(folder, made, found, country, share, now) for session, share in shares.items()})
    return shares


def _silent(folder: Path, found: findings.Found) -> dict[str, list[str]]:
    """The sessions so far that ended without an answer, each with the questions it had."""
    return {session: ids for session, ids in given(folder).items() if found.named[session] is None}


def _shares(folder: Path, found: findings.Found, ids: Sequence[str], sessions: int, most: int, lost_weighs: int = 1) -> list[list[str]]:
    """The questions dealt out in their order, each to the session with the least so far: at most `most` each, where one of a
    session that ended without an answer weighs `lost_weighs`, and of such a session's questions fewer than it had. What
    finds no place is passed over and stands under "Not covered" (report.not_covered)."""
    silent = _silent(folder, found).values()
    shares: list[list[str]] = [[] for _ in range(sessions)]

    def weight(share: Sequence[str]) -> int:
        return sum(lost_weighs if any(q in had for had in silent) else 1 for q in share)

    def fits(share: Sequence[str]) -> bool:
        return weight(share) <= most and all(len(set(had) & set(share)) <= max(1, len(had) - 1) for had in silent)

    for q in ids:
        if free := [share for share in shares if fits([*share, q])]:
            min(free, key=weight).append(q)
    return [share for share in shares if share]


def _opened_before(folder: Path, found: findings.Found, ids: Sequence[str]) -> list[dict[str, Any]]:
    """The addresses opened by the sessions that had one of these questions and ended without an answer, each with its
    document's number in this run and no word of a page. Each is checked once more as one the reader would open."""
    record = reader.Record(folder)
    opened = {n for session, had in _silent(folder, found).items() if set(had) & set(ids) for n in record.session(session)["opened"]}
    kept = []
    for d in record.documents:
        if d["number"] in opened and not d["unreadable"]:
            try:
                kept.append({"document": d["number"], "address": str(fetch.plain(d["address"]))})
            except fetch.NotRead:
                continue
    return kept


def _bodies(said: Sequence[Mapping[str, Any]], found: findings.Found) -> list[dict[str, Any]]:
    """The bodies and tools the lead researcher saw, each with what no statement tells of it: a statement counts only when it
    is there and names the body."""
    known = {s["id"]: s for s in found.statements}
    return [{"name": b["name"], "local": b["local"],
             "missing": [what for what in plan.TELLS if not any(i in known and report.names_body(known[i], b["name"]) for i in b[what])]} for b in said]


def refused_institutions(folder: Path, found: findings.Found) -> list[str]:
    """Which of the IMF, the World Bank and the FSB refused to be read while no statement quotes a document of theirs."""
    record = reader.checked(folder)
    quoted = {report.institution(record.documents[q["document"]].address) for s in found.statements for q in s["quotes"]}
    refused = {report.institution(address) for address in record.refused}
    return [name for name in report.INSTITUTIONS if name in refused - quoted]


def third(folder: Path, country: str, now: dt.datetime) -> list[str]:
    """The questions of the third round: the first of the main ones that are still open, when time and money are left for it."""
    found = found_so_far(folder)
    wanted = gaps.main_open(still_open(folder, found, country))
    if banking.holds(the_plan(folder).questions):
        # what lacks a needed figure stands wholly before what only has an old one of it (the second review of 2026-12-31, D2)
        wanted = list(dict.fromkeys([*wanted, *banking.without_a_needed_one(found.statements), *banking.without_a_needed_one(found.statements, _today(now))]))
    ids = [q for share in _shares(folder, found, wanted, 1, MOST_THIRD) for q in share]
    if not ids or not _has_room(folder, now, roles.THIRD):
        return []
    _send(folder, {roles.THIRD: ids}, {roles.THIRD: _material(folder, the_plan(folder), found, country, ids, now)})
    return ids


def _has_room(folder: Path, now: dt.datetime, *sessions: str) -> bool:
    """These sessions, the review and the editor still fit into the job and into the run's money, each at its cap. A clock
    that went back is no time."""
    minutes = (now - dt.datetime.fromisoformat(_read(folder / STATE)["started"])).total_seconds() / 60
    money = spent(folder) + sum(roles.MOST_USD[name] for name in sessions) + roles.AFTER_THE_ROUNDS_USD
    return 0 <= minutes <= roles.latest_start(*sessions) and round(money, 6) <= roles.MOST_USD_A_RUN  # not by a sum's last digit


def spent(folder: Path) -> float:
    """The list price of the sessions so far. One that ran and did not say its price counts as its most."""
    total = 0.0
    for session in roles.ALL:
        file = folder / f"answer-{session}.json"
        if file.exists():
            usd = _read(file).get("usage", {}).get("usd")
            total += roles.MOST_USD[session] if usd is None else usd
    return total


def _material(folder: Path, made: plan.Plan, found: findings.Found, country: str, ids: Sequence[str], now: dt.datetime) -> dict[str, Any]:
    """What a session of a later round is given: its questions with what is known of each, the run's documents, and what
    a session that ended without an answer had opened for them."""
    counted = {gap.question: gap for gap in still_open(folder, found, country)}
    lacks = banking.missing(found.statements, _today(now)) if banking.holds(made.questions) else {}
    old = banking.old(found.statements, _today(now)) if lacks else {}
    questions = []
    for q in made.questions:
        if q["id"] in ids:
            gap = counted.get(q["id"])
            asked = _asked(q, made)
            if "fields" in asked:
                # those that are still missing, and those of which only an old one is there: with the date to be newer than
                asked["fields"] = [{**f, **({"newer_than": old[f["what"]]} if f["what"] in old else {})} for f in asked["fields"] if f["what"] in lacks.get(q["id"], ())]
            if q["id"] == "q2" and "fields" in asked and (bare := banking.banks_without_assets(found.statements)):
                asked["banks_without_assets"] = bare[:bank_tables.MOST_BANKS]
            if q["id"] == "q2" and "fields" in asked and (behind := banking.banks_with_old_assets(found.statements, _today(now))):
                asked["banks_with_old_assets"] = [{"bank": name, "newer_than": date} for name, date in list(behind.items())[:bank_tables.MOST_BANKS]]
            questions.append({**asked, "searches_that_count": gap.searches if gap else 0,
                              "a_search_in_the_official_language_counts": gap.has_local if gap else False,
                              "statements_there": [{"id": s["id"], "text": s["text"], "figure": s["figure"]} for s in found.statements if s["question"] == q["id"]]})
    questions.sort(key=lambda q: ids.index(q["id"]))
    record, documents = reader.Record(folder), reader.checked(folder).documents
    return {"today": _today(now), "official_language": made.official_language, "questions": questions,
            "documents": [{"document": d.number, "title": _title(d, found)} for d in documents.values()],
            "opened_before": _opened_before(folder, found, ids),
            "refused": [{"refusal": r["number"], "address": r["asked"]} for r in record.refusals
                        if r["why"] in reader.RETRIED and len(record.tries.get(r["asked"], [])) == 1]}


# ── the review ─────────────────────────────────────────────────────────────────────────────────────────────────────
def for_the_review(folder: Path) -> dict[str, list[dict[str, Any]]]:
    """Reviewer → the pieces of its draft. A Refused goes up."""
    found, record, asked = _final(folder)
    known = {s["id"]: s for s in found.statements}
    return {session: doubts.pieces(folder, record, [known[i] for i in ids], asked) for session, ids in doubts.shares(found.statements, list(asked)).items()}


def main_questions(folder: Path) -> list[str]:
    """In which state the main questions are after the last round, for the log. A Refused goes up."""
    return check.main_questions(_final(folder)[0])


def for_the_editor(folder: Path) -> tuple[dict[str, Any], list[dict[str, Any]], findings.Found, doubts.Settled]:
    """What the editor gets: a head and the statements that stand and were reviewed; and what was counted, for the log."""
    found, _, asked = _final(folder)
    settled = doubts.settle(found.statements, list(asked), answers(folder))
    findings.count_the_main_questions(settled.statements, the_plan(folder).questions, found, given(folder), _queries(folder), _country(folder))
    findings.hold_a_statement(settled.statements, found)
    head, statements = report.editor_draft(found, settled, the_plan(folder).questions)
    if banking.holds(the_plan(folder).questions):
        head = {"has_tables_of_its_own": True, **head}
    return head, statements, found, settled


def _final(folder: Path) -> tuple[findings.Found, check.Record, dict[str, str]]:
    record, questions = reader.checked(folder), the_plan(folder).questions
    found = findings.final(answers(folder), record, given(folder), questions, _queries(folder), _country(folder))
    return found, record, {q["id"]: q["question"] for q in questions}


def _queries(folder: Path) -> dict[str, list[str]]:
    return {session: shown.queries(folder, session) for session in given(folder)}


def _country(folder: Path) -> str:
    return _read(folder / REQUEST)["country"]


def _title(document: check.Document, found: findings.Found) -> str:
    return (found.sources.get(document.number) or {}).get("title") or document.title[:MOST_TITLE]
