"""A made-up run of the topic "Banking Sector Overview" for the invented country Freedonia (tests/fixtures/
research_banking_freedonia.json), from the lead researcher's plan to the stored body. The real reader's record, check, review
and page's part; no model, no web, no network."""

from __future__ import annotations

import datetime as dt
import json
from pathlib import Path
from typing import Any

from ingest.research import banking, doubts, joined, kept, reader, roles, rounds, server

ROOT = Path(__file__).resolve().parents[1]
WHOLE = json.loads((ROOT / "tests/fixtures/research_banking_freedonia.json").read_text(encoding="utf-8"))
SAMPLE = ROOT / "web/tests/fixtures/research-banking.json"
NOW = dt.datetime(2026, 12, 30, 21, 0, tzinfo=dt.UTC)
REQUEST = {"id": "x", "mode": "overview", "language": "en", "country": "Freedonia", "topic": None, "own_topic": "banking sector Overview", "standards": [], "focus": None}
MORE = """Bank of Freedonia. The banks in 2025
The Bank of Freedonia licenses and supervises all banks under the Law on Banks of 12 May 2009, and the Deposit Fund insures deposits.
The three banks with the largest assets are named by the Bank of Freedonia as systemically important.
Foreign groups own two banks: Firefly Group and Sylvania Holding.
In March 2024 the licence of Pottsylvania Bank was withdrawn. In October 2022 Ruritania Bank was merged into Firefly Bank.
Banks keep a capital conservation buffer of 2.5 per cent above the required ratio, and one borrower may owe at most 15 per cent of capital.
The Ministry of Finance sent the draft Law on Bank Resolution to parliament in September 2025; it is planned to apply from 2027.
Households took more loans in 2025 than in any year before, and deposits grew more slowly than loans.
The Bank of Freedonia names fast lending to households as the main risk in its report of November 2025.
Deposits of one person are insured up to a limit, and the Bank of Freedonia may lend to a bank in need against collateral.
"""
LINES = MORE.splitlines()
ADDRESSES = {1: "https://bank-of-freedonia.gov/statistics", 2: "https://bank-of-freedonia.gov/stability-report", 3: "https://bank-of-freedonia.gov/banks",
             4: "https://www.imf.org/freedonia", 5: "https://daily.example/teasdale", 6: "https://bank-of-freedonia.gov/banks-2025"}
TITLES = {1: "Banking sector statistics", 2: "Financial Stability Report 2025", 3: "Assets of banks", 4: "Financial Soundness Indicators, Freedonia",
          5: "Teasdale Bank reports its assets", 6: "The banks in 2025"}
REFUSED = "https://www.fsb.org/freedonia"
# question → its statement: the text and the line of MORE it quotes
SAID = {
    1: ("Lending to households grew faster than deposits in 2025.", 7), 2: ("The Bank of Freedonia names the three largest banks as systemically important.", 2),
    3: ("Two banks belong to foreign groups, Firefly Group and Sylvania Holding.", 3), 4: ("Banks must keep a capital conservation buffer of 2.5 per cent.", 5),
    5: ("Deposits grew more slowly than loans in 2025.", 7), 6: ("The Bank of Freedonia licenses and supervises all banks under the Law on Banks of 12 May 2009.", 1),
    7: ("One borrower may owe a bank at most 15 per cent of its capital.", 5), 8: ("Deposits are insured up to a limit, and the Bank of Freedonia may lend against collateral.", 9),
    9: ("The licence of Pottsylvania Bank was withdrawn in March 2024, and Ruritania Bank was merged into Firefly Bank in October 2022.", 4),
    10: ("The Bank of Freedonia names fast lending to households as the main risk in its report of November 2025.", 8),
    11: ("A draft Law on Bank Resolution was sent to parliament in September 2025 and is planned to apply from 2027.", 6)}


def lead(own: int = 4, **changed: Any) -> dict[str, Any]:
    """The lead researcher's plan: the fixed questions with its searches, then its own."""
    given = [{**{name: q[name] for name in ("question", "title", "main", "figure", "where", "session")}, "search_en": [f"Freedonia {q['title']}"], "search_local": [f"Fredonia {q['title']} pesos"]}
             for q in banking.QUESTIONS]
    given += [{"question": f"What does Freedonia do about matter {n}?", "title": f"Matter {n}", "main": True, "figure": None, "where": ["news"], "session": 1,
               "search_en": [f"Freedonia matter {n}"], "search_local": [f"Fredonia matter {n}"]} for n in range(own)]
    return {"official_language": "Freedonian", "questions": given, **changed}


def write(folder: Path, name: str, answer: Any) -> None:
    joined.keep_answer(folder, name, {"answer": answer, "model": "claude-opus", "limit": False, "usage": {"usd": 0.5, "turns": 3, "ms": 10}})


def statement(number: int) -> dict[str, Any]:
    text, line = SAID.get(number, SAID[3])
    return {"question": f"q{number}", "text": text, "level": None, "documents": [6], "article": None, "quotes": [{"document": 6, "text": LINES[line], "translation": None}],
            "figure": None, "grade_row": None}


def answer(folder: Path, session: str, without: tuple[str, ...] = ()) -> dict[str, Any]:
    """What a reading session gives: a statement for each of its questions and the figures of the fixture for them."""
    ids = rounds.given(folder)[session]
    return {"statements": [statement(int(q[1:])) for q in ids if q not in without],
            "fields": [f for f in WHOLE["given"] if f["question"] in ids and f["question"] not in without],
            "sources": [{"document": n, "title": title, "date": "2025", "version": None, "read": "original", "text_date": None} for n, title in TITLES.items()] if session == "reading-1" else [],
            "refused_for": [{"refusal": 1, "what": ["loans_household"]}] if "q5" in ids and "q5" not in without else [],
            "open": [], "not_found": []}


def started(folder: Path, request: dict[str, Any] | None = None, plan: dict[str, Any] | None = None) -> None:
    """The request, the plan and the documents, each read whole by every session; one site refused two of them."""
    (folder / server.REQUEST).write_text(json.dumps(request or REQUEST), encoding="utf-8")
    rounds.start(folder, NOW)
    write(folder, roles.LEAD, plan or lead())
    rounds.first(folder, NOW)
    record = reader.Record(folder)
    for n, address in ADDRESSES.items():
        text = MORE if n == 6 else WHOLE["documents"][str(n)]["text"]
        label = "international" if n == 4 else "press" if n == 5 else "official"
        kept.keep(folder, n, {"title": TITLES[n], "text": text, "outline": [], "links": [], "base": None})
        record.documents.append({"number": n, "asked": address, "address": address, "also": [], "label": label, "length": len(text), "language": "en",
                                 "refused": None, "unreadable": False, "opened_at": "2026-12-30T10:00:00+00:00"})
        record.parts += [(name, n, 0, len(text)) for name in roles.ROUNDS]
    of_five = next(s for s, ids in rounds.given(folder).items() if "q5" in ids)
    record.refusals.append({"number": 1, "asked": REFUSED, "address": REFUSED, "why": "site", "status": 403, "sessions": [of_five]})
    record.save()


def read_by_all(folder: Path, without: tuple[str, ...] = ()) -> None:
    for session in roles.READING:
        write(folder, session, answer(folder, session, without))


def reviewed(folder: Path, *doubted: str, silent: str | None = None) -> None:
    found, _, asked = rounds._final(folder)
    for name, ids in doubts.shares(found.statements, list(asked)).items():
        write(folder, name, None if name == silent else {"doubts": [{"id": i, "reason": "claim_stronger_than_source", "other": None} for i in doubted if i in ids]})


def of(folder: Path, question: str, what: str | None = None) -> str:
    """The id of the first statement of a question, or of its first figure of this kind."""
    return next(s["id"] for s in rounds._final(folder)[0].statements if s["question"] == question and (s.get("field") or {}).get("what") == what)


def edited(folder: Path) -> dict[str, Any]:
    s = {n: of(folder, f"q{n}") for n in range(1, 12)}
    titles = {n: q["title"] for n, q in enumerate(banking.QUESTIONS, 1)}

    def text(n: int, *more: dict[str, Any]) -> dict[str, Any]:
        return {"heading": titles[n], "blocks": [{"kind": "text", "sentences": [{"text": SAID[n][0], "rests_on": [s[n]]}, *more], "columns": [], "rows": []}]}

    def table(n: int, heading: str, columns: list[str], *rows: list[str]) -> dict[str, Any]:
        return {"heading": heading, "blocks": [{"kind": "table", "sentences": [], "columns": columns, "rows": [{"cells": row, "rests_on": [s[n]]} for row in rows]}]}

    npl = {"text": "Non-performing loans were 3.1% at the end of 2025.", "rests_on": [of(folder, "q4", "npl")]}
    return {
        "in_short": [{"text": SAID[n][0], "rests_on": [s[n]]} for n in (2, 5, 10)],
        "glance": [{"question": f"q{n}", "answer": SAID[n][0], "rests_on": [s[n]]} for n in range(1, 12)],
        "sections": [
            table(11, "Reforms", ["Law or reform", "Stage", "Date"], ["Law on Bank Resolution", "Draft sent to parliament in September 2025", "Planned to apply from 2027"]),
            table(9, "Failures", ["Date", "Bank", "What happened"], ["March 2024", "Pottsylvania Bank", "Its licence was withdrawn"], ["October 2022", "Ruritania Bank", "Merged into Firefly Bank"]),
            text(4, npl), text(3), text(5), text(6), text(7), text(8)],
        "international": [], "changes": [], "standard_ideas": [], "bodies": []}


def whole(folder: Path) -> Path:
    """The run to its end: read, reviewed and written."""
    started(folder)
    read_by_all(folder)
    reviewed(folder)
    write(folder, roles.EDITOR, edited(folder))
    return folder


def result(folder: Path) -> dict[str, Any]:
    """What is sealed for `store`, as it comes out of the file again."""
    return json.loads(json.dumps(joined.join(folder, json.loads((folder / server.REQUEST).read_text(encoding="utf-8")), "7")))


PAGE_PARTS = ("form", "in_short", "glance", "banking", "sections", "plain", "evidence", "sources", "partial", "not_covered")


def page_part(body: dict[str, Any]) -> dict[str, Any]:
    return {name: body[name] for name in PAGE_PARTS if name in body}



if __name__ == "__main__":  # writes the page's sample again
    import tempfile

    from ingest.research import store

    with tempfile.TemporaryDirectory() as name:
        row = store.judge(result(whole(Path(name))), REQUEST, "7")
    assert row.body
    SAMPLE.write_text(json.dumps(page_part(row.body), ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
