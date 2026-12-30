"""The review of a report made by a research plan (the owner's order of 2026-12-28, point 6): the reviewer gets every
statement with the whole article or paragraph around each of its quotations, may only doubt, and a doubt goes back once.

- `shares` deals the statements out over the reviewers by question, evenly by what there is to read; `pieces` is what one of them, or the session that
  corrects, is handed. A passage is cut by code from the kept text (kept.Text.passage) and stands once in a piece.
- `doubted` reads the reviewers' answers, `corrected` the corrections, `settle` decides what stands. A statement stays
  when nobody doubted it, or when its correction passes the whole check and is not doubted again.
- Code doubts one thing itself: a statement that says "only", "never", "the first" or the like where none of its quotations
  says so (the owner's order of 2026-12-29, point 3). It goes the same way. Without a correction it is not lost, for nobody
  showed it to be wrong: it stands with the words "The reports read mention: ..." before it.
- What is lost to doubts is counted apart from what the check left out, and is no part of its limit.
- An operation that names no statement its reviewer was given does nothing and is counted. A reviewer without an answer,
  or with one of another form, costs no statement (the owner's order of 2026-12-30, evening): each of his that nobody doubted
  is marked `not_reviewed`, the editor is not given it, and the page shows it as not reviewed. The doubts in such an answer
  that have the agreed form still count. A second look without an answer costs the corrected statements only.
"""

from __future__ import annotations

import copy
import dataclasses
import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ingest.research import check, claims, findings, form, gaps, kept, roles
from ingest.research.roles import MOST_A_PIECE

REASONS = tuple(r for r in form.REVIEW_REASONS if r not in ("missing_topic", "not_reviewed"))
MOST_AN_ID = 5
SCHEMA = form.object_of(doubts=form.list_of(form.object_of(id=form.text_of(MOST_AN_ID), reason=form.choice(*REASONS), other=form.or_null(form.text_of(MOST_AN_ID))), 250))
CORRECT_SCHEMA = form.object_of(corrected=form.list_of(form.object_of(id=form.text_of(5), statement=form.or_null(findings.STATEMENT)), 250))
MOST_A_STATEMENT = 8_000  # characters of the passages of one statement together
MOST_TO_CORRECT = 3_000  # the same for the session that corrects: its task has it read the article again itself
CORRECTED, NOT_CORRECTED, FAILED, AGAIN = "corrected", "not corrected", "the correction failed the check", "doubted again"
MARKED = "marked as what the reports mention"
_SHOWN = ("id", "text", "level", "article", "figure", "press")
BY_CODE = "check"  # who doubted, where no reviewer did


@dataclass
class Settled:
    """What stands after the review, and what became of each doubt."""

    statements: list[dict[str, Any]]
    doubts: list[dict[str, Any]] = field(default_factory=list)  # {id, session, reason, other, outcome}
    ignored: int = 0  # operations that named no statement of their session

    def lost(self) -> int:
        return sum(d["outcome"] not in (CORRECTED, MARKED) for d in self.doubts)

    def reviewed(self) -> list[dict[str, Any]]:
        """What the editor may write from."""
        return [s for s in self.statements if not s.get("not_reviewed")]


# ── who reviews what ───────────────────────────────────────────────────────────────────────────────────────────────
def shares(statements: Sequence[Mapping[str, Any]], questions: Sequence[str]) -> dict[str, list[str]]:
    """Reviewer → the ids of its statements: whole questions, in the plan's order, so that what may contradict stands
    before the same eyes, and as evenly as that allows. A question weighs its statements and their quotations: that stands
    in the statements themselves, so `store`, which has no text of a document, deals the same shares."""
    weights = {q: sum(1 + len(s["quotes"]) for s in statements if s["question"] == q) for q in questions}
    return {session: [s["id"] for q in ids for s in statements if s["question"] == q]
            for session, ids in zip(roles.REVIEWERS, gaps.split_by_weight({q: w for q, w in weights.items() if w}, len(roles.REVIEWERS)))}


_Entry = tuple[dict[str, Any], list[tuple[int, kept.Passage | None]]]  # a statement, and (document, passage) of each quotation


def pieces(folder: Path, record: check.Record, statements: Sequence[Mapping[str, Any]], asked: Mapping[str, str],
           why: Mapping[str, Mapping[str, Any]] | None = None, most: int = MOST_A_STATEMENT) -> list[dict[str, Any]]:
    """The statements for a reviewer, question by question, with the passages around their quotations; `why` adds the doubt
    to each, `most` is what the passages of one statement may have together. Within a question the statements stand in the
    order of the documents, so that those on one article come into one piece, where its passage stands once."""
    texts: dict[int, kept.Text] = {}
    found: list[_Entry] = []
    for s in statements:
        cut = []
        for quote in s["quotes"]:
            n = quote["document"]
            if n not in texts:
                texts[n] = kept.Text(folder, n, record.documents[n].address)
            read = [(p.start, p.start + len(p.text)) for p in record.parts if p.document == n and p.session in (s["session"], roles.CORRECT)]
            cut.append((n, texts[n].passage(quote["text"], read, s["article"], most // len(s["quotes"]))))
        entry = {**{name: s[name] for name in _SHOWN}, "question": asked[s["question"]], "grade": s["row"], "quotes": [dict(q) for q in s["quotes"]]}
        if why is not None:
            doubt = why[s["id"]]
            entry["doubt"] = form.REVIEW_REASONS[doubt["reason"]]["en"].format(other=doubt["other"])
            entry["other_statement"] = doubt.get("other_statement")
        found.append((entry, cut))
    questions = list(dict.fromkeys(entry["question"] for entry, _ in found))
    found.sort(key=lambda e: (questions.index(e[0]["question"]), min(((n, p.start) for n, p in e[1] if p), default=(0, 0))))
    groups: list[list[_Entry]] = [[]]
    for one in found:
        if groups[-1] and _length([*groups[-1], one], texts) > MOST_A_PIECE:
            groups.append([])
        groups[-1].append(one)
    return [_piece(group, texts) for group in groups]


def _together(entries: Sequence[_Entry]) -> list[tuple[int, kept.Passage]]:
    """The passages of these statements, (document, passage): those that overlap are one, so that no text stands twice."""
    found: list[tuple[int, kept.Passage]] = []
    for n, p in sorted(((n, p) for _, cut in entries for n, p in cut if p), key=lambda x: (x[0], x[1].start, -x[1].end)):
        if found and found[-1][0] == n and p.start < found[-1][1].end:
            before = found[-1][1]
            is_cut = before.is_cut or p.is_cut if p.end > before.end else before.is_cut and p.is_cut  # by whose the two ends are
            found[-1] = n, dataclasses.replace(before, end=max(before.end, p.end), is_cut=is_cut)
        else:
            found.append((n, p))
    return found


def _length(entries: Sequence[_Entry], texts: Mapping[int, kept.Text]) -> int:
    """The characters of a piece as they are handed over, but for the few names around them."""
    return (sum(len(json.dumps(entry, ensure_ascii=False)) for entry, _ in entries)
            + sum(len(json.dumps(texts[n].text[p.start:p.end], ensure_ascii=False)) for n, p in _together(entries)))


def _piece(entries: Sequence[_Entry], texts: Mapping[int, kept.Text]) -> dict[str, Any]:
    """The passages, numbered in the order the statements come to them, and the statements that name them."""
    joined = _together(entries)
    numbers: dict[int, int] = {}  # the place in `joined` → the passage's number
    passages: list[dict[str, Any]] = []
    for entry, cut in entries:
        for quote, (n, p) in zip(entry["quotes"], cut):
            quote["passage"] = None
            if p is None:
                continue
            at = next(i for i, (m, whole) in enumerate(joined) if m == n and whole.start <= p.start and p.end <= whole.end)
            if at not in numbers:
                numbers[at] = len(numbers) + 1
                whole = joined[at][1]
                passages.append({"passage": numbers[at], "document": n, "from": whole.start, "under": whole.heading, "is_a_piece": whole.is_cut,
                                 "text": texts[n].text[whole.start:whole.end]})
            quote["passage"] = numbers[at]
    return {"passages": passages, "statements": [entry for entry, _ in entries]}


# ── the answers ────────────────────────────────────────────────────────────────────────────────────────────────────
def _operations(session: str, answer: Any, ids: Sequence[str]) -> tuple[dict[str, dict[str, Any]], int]:
    """The doubts of one reviewer by statement, the first of each, and how many named none of its statements. Of an answer of
    another form only the doubts that have it."""
    given = answer.get("doubts") if isinstance(answer, dict) else None
    found: dict[str, dict[str, Any]] = {}
    ignored = 0
    for op in given if isinstance(given, list) else ():
        if form.shape_problems(op, SCHEMA["properties"]["doubts"]["items"]):
            ignored += 1
            continue
        if op["id"] not in ids:
            ignored += 1
            continue
        found.setdefault(op["id"], {**op, "session": session, "other": op["other"] if op["other"] in ids and op["other"] != op["id"] else None})
    return found, ignored


def doubted(statements: Sequence[Mapping[str, Any]], questions: Sequence[str], answers: Mapping[str, Any]) -> tuple[dict[str, dict[str, Any]], int]:
    """Statement → the doubt about it, after the first review."""
    found: dict[str, dict[str, Any]] = {}
    ignored = 0
    for session, ids in shares(statements, questions).items():
        more, wrong = _operations(session, answers.get(session), ids)
        found |= more
        ignored += wrong
    for s in statements:
        if s["id"] not in found and _is_exclusive(s):
            found[s["id"]] = {"id": s["id"], "reason": "exclusive_wording", "other": None, "session": BY_CODE}
    return found, ignored


def not_reviewed(statements: Sequence[Mapping[str, Any]], questions: Sequence[str], answers: Mapping[str, Any]) -> set[str]:
    """The statements of the reviewers that gave no answer, or none of the agreed form; and any whose id an answer cannot name."""
    return {i for session, ids in shares(statements, questions).items() for i in ids if len(i) > MOST_AN_ID or form.shape_problems(answers.get(session), SCHEMA)}


def _is_exclusive(s: Mapping[str, Any]) -> bool:
    return claims.exclusive_without_source(s["text"], claims.passages([s]))


def _read_by(record: check.Record, sessions: Sequence[str]) -> check._Read:
    """What these sessions read, as if one had."""
    return check._Read(dataclasses.replace(record, parts=[dataclasses.replace(p, session="") for p in record.parts if p.session in sessions]), "")


def _same(before: Mapping[str, Any], after: Mapping[str, Any]) -> bool:
    return all(before[name] == after[name] for name in ("text", "quotes", "article", "level", "row", "figure"))


def corrected(statements: Sequence[Mapping[str, Any]], doubts: Mapping[str, Mapping[str, Any]], answer: Any,
              record: check.Record) -> tuple[dict[str, dict[str, Any]], dict[str, str]]:
    """Statement → its correction that passed the whole check, and what became of the others. A correction rests on what
    the correcting session read or on what the statement's own session had read."""
    given = {} if answer is None or form.shape_problems(answer, CORRECT_SCHEMA) else {c["id"]: c["statement"] for c in reversed(answer["corrected"])}
    held: dict[str, dict[str, Any]] = {}
    outcomes: dict[str, str] = {}
    read: dict[str, check._Read] = {}  # the statement's session → what it and the correcting one read, laid together once
    for before in statements:
        if before["id"] not in doubts:
            continue
        new = given.get(before["id"])
        if new is None:
            outcomes[before["id"]] = NOT_CORRECTED
            continue
        s = {"id": before["id"], "session": before["session"], **copy.deepcopy(new)}
        if before["session"] not in read:
            read[before["session"]] = _read_by(record, (before["session"], roles.CORRECT))
        if not findings.statement_holds(s, read[before["session"]], findings.Found(check.Request("overview"), []),
                                        [before["question"]]) or _is_exclusive(s):
            outcomes[before["id"]] = FAILED
        elif _same(before, s):
            outcomes[before["id"]] = NOT_CORRECTED
        else:
            held[before["id"]] = s
    return held, outcomes


def settle(statements: Sequence[Mapping[str, Any]], questions: Sequence[str], answers: Mapping[str, Any], record: check.Record) -> Settled:
    """The statements that stand, in the plan's order."""
    doubts, ignored = doubted(statements, questions, answers)
    held, outcomes = corrected(statements, doubts, answers.get(roles.CORRECT), record)
    second = answers.get(roles.REVIEWER_AGAIN)
    if held:
        if second is None or form.shape_problems(second, SCHEMA):
            outcomes |= dict.fromkeys(held, AGAIN)
        else:
            again, wrong = _operations(roles.REVIEWER_AGAIN, second, list(held))
            outcomes |= {i: AGAIN if i in again else CORRECTED for i in held}
            ignored += wrong
    marked = {s["id"]: {**s, "text": claims.as_mentioned(s["text"], claims.passages([s]))} for s in statements
              if s["id"] in doubts and doubts[s["id"]]["session"] == BY_CODE and outcomes[s["id"]] != CORRECTED}
    outcomes |= dict.fromkeys(marked, MARKED)
    stand = [marked.get(s["id"]) or held.get(s["id"], s) for s in statements if s["id"] not in doubts or outcomes[s["id"]] in (CORRECTED, MARKED)]
    unread = {i for i in not_reviewed(statements, questions, answers) if outcomes.get(i) != CORRECTED}  # a correction had its second look
    stand = [{**s, "not_reviewed": True} if s["id"] in unread else s for s in stand]
    order = {q: n for n, q in enumerate(questions)}
    stand.sort(key=lambda s: order[s["question"]])  # stable: within a question the order they were given in
    return Settled([copy.deepcopy(dict(s)) for s in stand], [{**doubts[i], "outcome": outcomes[i]} for i in doubts], ignored)
