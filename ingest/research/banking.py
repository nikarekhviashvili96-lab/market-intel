"""The topic "Banking Sector Overview" (the owner's order of 2026-12-30, Part 2): what code fixes of it, beside the figures
(fields.py) and their tables (bank_tables.py).

- The topic is stored in the owner's own words and known by its exact name, in any case of its letters (`is_asked`). Every
  other topic goes the way it went: nothing here runs for it.
- Its eleven questions are written here, always main, always in this order, each with the session that reads for it. The lead
  researcher gives them search words in the country's language and adds up to six questions of its own (plan.py).
- A figure that stands is a statement too (`as_statement`): the reviewers may doubt it, the editor may rest a sentence on it,
  and its quotation stands behind its number on the page like any other.
- `for_page` turns the tables into what the page gets: each cell with its sources, a calculated one with its two figures.

The request is not public and a run's log is: so a session's schema and its task are the same for every topic, and only
what `read_request` hands over differs.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from decimal import ROUND_HALF_EVEN, Decimal
from typing import Any

from ingest.research import bank_tables, check, fetch, fields, gaps, hosts, latin

TOPIC = "Banking Sector Overview"
MOST_LINES = 8  # of "At a glance"
SESSIONS = 5
_Q = tuple[int, int, str, str, tuple[str, ...], tuple[str, ...]]
# In the order in which they are cut into sessions: number, weight, title, question, where, searches in English. The heavy
# ones, 2, 4 and 5, come to three different sessions (gaps.split_by_weight; tests/test_research_banking.py).
_READ: tuple[_Q, ...] = (
    (1, 3, "The sector on one page", "How many banks are there, what are the banking sector's total assets in local currency and in US dollars, how large are they against GDP, and what is the banks' share of the financial system?",
     ("statistics", "authority page", "international report"), ("banking sector statistics total assets number of banks", "banking sector assets to GDP", "share of banks in financial system assets")),
    (3, 2, "Who owns the banks", "What share of the banking sector do state-owned, foreign-owned and private domestic banks hold, and which foreign banking groups are present?",
     ("statistics", "authority page", "international report"), ("state-owned banks share of banking assets", "foreign-owned banks share of banking assets")),
    (2, 4, "The largest banks", "Which are the largest banks, up to ten, each with its assets, market share, owner and whether it is systemically important, and what share do the largest three and five hold?",
     ("statistics", "authority page", "news"), ("largest banks by total assets", "domestic systemically important banks list", "bank annual report total assets shareholders")),
    (9, 2, "Bank failures, rescues, mergers and withdrawn licences", "Which banks failed, were rescued or merged, or lost their licence in the last ten years, each with its date?",
     ("authority page", "news", "international report"), ("bank licence revoked", "bank merger acquisition approved central bank", "bank bailout temporary administration")),
    (4, 4, "Soundness", "How sound are the banks: capital ratios, non-performing loans and provisions, profitability and liquidity, the newest figures and three to five years from one source?",
     ("statistics", "international report", "authority page"), ("financial soundness indicators banks", "financial stability report capital adequacy non-performing loans", "banking sector liquidity coverage ratio return on equity")),
    (10, 2, "Main risks", "What are the main risks of the banking sector, and what do the IMF, the World Bank and the rating agencies say of them, each with its date?",
     ("international report", "authority page", "news"), ("IMF Article IV banking sector risks", "financial stability report main risks banks", "rating agency banking system outlook")),
    (5, 3, "Loans, deposits and funding", "What are loans by type, deposits and the banks' other funding, how large are loans against deposits, and what share of loans and deposits is in foreign currency?",
     ("statistics", "authority page"), ("banking statistics loans to households loans to companies", "bank deposits statistics", "dollarisation of loans and deposits")),
    (6, 1, "Who supervises, licenses, resolves and insures", "Who supervises the banks, licenses them, resolves them and insures deposits, and which are the main laws?",
     ("law", "authority page"), ("law on banks supervision licensing", "deposit insurance agency law")),
    (8, 1, "The safety net", "What is the resolution regime for banks, up to which limit are deposits insured and how large is the fund, and who is the lender of last resort?",
     ("law", "authority page"), ("deposit insurance limit fund size", "bank resolution law emergency liquidity assistance")),
    (7, 3, "The main requirements", "Which capital requirements with their buffers, liquidity requirements and limits on exposures to one borrower are in force, and how far is Basel III applied?",
     ("regulation", "law", "authority page"), ("capital adequacy requirement buffers regulation", "Basel III implementation banks", "large exposure limit single borrower")),
    (11, 2, "What changes next", "Which laws and reforms for the banking sector are planned, drafted or already adopted for a later date, and at what stage is each?",
     ("authority page", "law", "news"), ("draft law on banks", "banking reform planned adopted")),
)
WEIGHTS = {number: weight for number, weight, *_ in _READ}
COUNT = len(_READ)
_CLOSED = "worldbank"  # the World Bank's own terms close its site to us (ingest/newsletter_terms.py)
NOTE = "The World Bank's own site was not read: its terms do not allow it. What stands here from the World Bank is what other sources quote."
# Of these figures a question is not whole without; every other missing one is named in its row of the table
_NEEDED = {1: ("banks", "assets", "assets_to_gdp"), 4: ("car", "npl", "roa", "roe"), 5: ("loans", "deposits", "loans_to_deposits"), 8: ("deposit_limit",)}


def _questions() -> tuple[dict[str, Any], ...]:
    shares = gaps.split_by_weight({str(number): weight for number, weight, *_ in _READ}, SESSIONS)
    session = {int(q): n for n, share in enumerate(shares, 1) for q in share}
    return tuple({"question": question, "title": title, "main": True, "figure": None, "where": list(where), "search_en": list(searches), "session": session[number]}
                 for number, _, title, question, where, searches in sorted(_READ))


QUESTIONS = _questions()  # as a plan holds them, but for their ids and the searches in the country's language


def is_asked(request: Mapping[str, Any]) -> bool:
    return request.get("mode") == "overview" and " ".join((request.get("own_topic") or "").split()).casefold() == TOPIC.casefold()


def fixed(request: Mapping[str, Any]) -> tuple[dict[str, Any], ...]:
    """The questions code fixes for this request: none for any other topic."""
    return QUESTIONS if is_asked(request) else ()


def holds(questions: Sequence[Mapping[str, Any]]) -> bool:
    """This plan is one of the topic: its first eleven questions are the fixed ones."""
    return [q["question"] for q in questions[:COUNT]] == [q["question"] for q in QUESTIONS]


def number_of(question: str) -> int:
    """q4 → 4; 0 for a question that is not one of the eleven."""
    number = int(question[1:])
    return number if number <= COUNT else 0


# ── what the sessions are given ────────────────────────────────────────────────────────────────────────────────────
def for_the_lead() -> list[dict[str, Any]]:
    return [{"title": q["title"], "question": q["question"]} for q in QUESTIONS]


def wanted(question: str) -> list[dict[str, Any]]:
    """The figures a reader fills in as fields for this question."""
    return [{"what": f.id, "name": f.label, "unit": f.unit, "scope": list(f.scopes), "of_each_bank": f.per_bank} for f in fields.for_question(number_of(question))]


def missing(statements: Iterable[Mapping[str, Any]]) -> dict[str, list[str]]:
    """Question → its figures of which no field stands and which code cannot calculate from two that do: they are looked for
    again. The local liquidity ratio is asked for only where there is no LCR and no NSFR."""
    there = {s["field"]["what"] for s in statements if "field" in s}
    there |= {what for what, (a, b) in {"assets_to_gdp": ("assets", "gdp"), "loans_to_deposits": ("loans", "deposits"), "bank_share": ("bank_assets", "assets")}.items() if {a, b} <= there}
    if there & {"lcr", "nsfr"}:
        there.add("liquidity")
    found = {f"q{n}": [f.id for f in fields.for_question(n) if f.id not in there] for n in range(1, COUNT + 1)}
    return {question: whats for question, whats in found.items() if whats}


def without_a_needed_one(statements: Iterable[Mapping[str, Any]]) -> list[str]:
    """The questions that lack a figure they are not whole without."""
    gone = missing(statements)
    return [q for q, whats in gone.items() if set(whats) & {*_NEEDED.get(number_of(q), ()), *(("bank_assets",) if q == "q2" else ())} or q == "q3" and {"state_share", "foreign_share"} <= set(whats)]


# ── a figure as a statement ────────────────────────────────────────────────────────────────────────────────────────
def shown(f: Mapping[str, Any]) -> str:
    said = bank_tables._shown(f)
    return written if (written := latin.shown(said)) and latin.is_latin(written) else said


def dollars(value: str) -> str:
    """A calculated amount in US dollars, rounded for the eye: 10000000000 → "10.0 billion US dollars"."""
    number = Decimal(value)
    size, word = next(((n, w) for n, w in ((Decimal(10) ** 12, " trillion"), (Decimal(10) ** 9, " billion"), (Decimal(10) ** 6, " million")) if number >= n), (Decimal(1), ""))
    return f"{(number / size).quantize(Decimal('0.1') if word else Decimal(1), ROUND_HALF_EVEN):,f}{word} US dollars"


def as_statement(f: Mapping[str, Any], session: str) -> dict[str, Any]:
    """The field in one sentence made by code, in the form of a statement that passed the check."""
    figure = fields.BY_ID[f["what"]]
    about = [f["date"] or "date not confirmed", *([] if figure.per_bank or f["scope"] == fields.NO_SCOPE else [f["scope"] or "scope not confirmed"])]
    of = f" of {latin.shown(f['bank']) or f['bank']}" if f["bank"] else ""
    return {"id": f["id"], "session": session, "question": f["question"], "text": f"{figure.label}{of}: {shown(f)} ({', '.join(about)}).",
            "level": None, "documents": [f["document"]], "article": None, "figure": None, "row": None, "press": f["label"] == "press",
            "quotes": [{"document": f["document"], "text": f["quote"], "translation": f["translation"], "in_article": False}], "field": dict(f)}


def check_fields(given: Any, read: check._Read, questions: Sequence[str], session: str, checked: fields.Checked) -> list[dict[str, Any]]:
    """The figures of one session that stand, as statements. A fault of the check itself costs the one field it met."""
    before = len(checked.fields)
    for entry in given[:fields.FIELDS["maxItems"]] if isinstance(given, list) else ():
        try:
            fields.check_fields([entry], read, questions, checked)
        except check.FAULTS:
            checked.left_out.append({"id": f"f{len(checked.fields) + len(checked.left_out) + 1}", "what": None, "rules": [check.CHECK_STOPPED]})
            checked.rules[check.CHECK_STOPPED] += 1
    return [as_statement(f, session) for f in checked.fields[before:]]


# ── the tables ─────────────────────────────────────────────────────────────────────────────────────────────────────
def refused(record: check.Record, given: Mapping[str, Sequence[str]]) -> dict[int, list[str]]:
    """Fixed question → the sites of authorities and institutions that refused a session that read for it, and of which
    nothing was opened in the whole run."""
    opened = {fetch.host(fetch.plain(d.address)) for d in record.documents.values()}
    found: dict[int, list[str]] = {}
    for session, addresses in record.refused_by.items():
        names = [host for address in addresses if (host := fetch.host(fetch.plain(address))) not in opened and hosts.label(host) != "press" and hosts.body(host) != _CLOSED]
        for question in given.get(session, ()) if names else ():
            if number := number_of(question):
                found[number] = list(dict.fromkeys([*found.get(number, []), *names]))
    return found


def tables(statements: Iterable[Mapping[str, Any]], record: check.Record, given: Mapping[str, Sequence[str]]) -> dict[str, Any]:
    """The tables from the figures that stand after the review."""
    return bank_tables.tables([s["field"] for s in statements if "field" in s], refused(record, given), record.day)


def _cells(made: Mapping[str, Any]) -> Iterable[Mapping[str, Any]]:
    yield from made["key_figures"]
    for bank in made["largest_banks"]["rows"]:
        yield from (bank[name] for name in ("assets", "share", "owner", "systemic"))
    yield from made["largest_banks"]["top"]
    for row in (*made["soundness"]["rows"], *made["soundness"]["apart"]):
        yield from row["cells"].values()
        yield from row["other_dates"]


def rests_on(made: Mapping[str, Any]) -> list[str]:
    """The figures a reader finds in the tables, in their own cell or behind a calculated one."""
    of = {c["id"]: c["of"] for c in made["calculated"]}
    return list(dict.fromkeys(i for cell in _cells(made) for i in (*([cell["field"]] if cell["field"] else of.get(cell["calculation"], [])), *(b["field"] for b in cell.get("also", ())))))


def lacking(made: Mapping[str, Any]) -> dict[str, list[str]]:
    """Question → what it is not whole without and the tables do not have, in plain words."""
    rows = {r["what"]: r for r in made["key_figures"]}

    def gone(what: str) -> bool:
        return rows[what]["state"] in (bank_tables.NOT_FOUND, bank_tables.REFUSED)

    found = {f"q{n}": [rows[what]["label"] for what in whats if gone(what)] for n, whats in _NEEDED.items()}
    if not any(r["assets"]["field"] for r in made["largest_banks"]["rows"]):
        found["q2"] = ["the largest banks with their assets"]
    if gone("state_share") and gone("foreign_share"):
        found["q3"] = ["the share of state-owned and of foreign-owned banks"]
    return {question: names for question, names in found.items() if names}


def for_page(made: Mapping[str, Any], known: Mapping[str, Mapping[str, Any]], cited: Callable[[dict[str, Any]], dict[str, Any]]) -> dict[str, Any]:
    """The tables as the page gets them. `cited` gives an entry the numbers of its sources (report.body)."""
    calculated = {c["id"]: c for c in made["calculated"]}

    def figure(i: str) -> dict[str, Any]:
        f = known[i]["field"]
        name = fields.BY_ID[f["what"]].label + (f", {latin.shown(f['bank']) or f['bank']}" if f["bank"] else "")
        return cited({"label": name, "shown": shown(f), "date": f["date"], "rests_on": [i]})

    def cell(c: Mapping[str, Any]) -> dict[str, Any]:
        whole = {name: c[name] for name in ("state", "date", "scope", "reason")} | {"shown": c["shown"], "hosts": list(c["hosts"])}
        if c["field"]:
            whole = cited({**whole, "shown": shown(known[c["field"]]["field"]), "rests_on": [c["field"]]})
        elif c["calculation"]:
            how = calculated[c["calculation"]]
            if how["currency"] == "USD":
                whole["shown"] = dollars(how["value"])
            whole |= {"formula": how["formula"], "of": [figure(i) for i in how["of"]]}
        behind = [c["field"]] if c["field"] else calculated[c["calculation"]]["of"] if c["calculation"] else []
        whole.pop("press_only", None)
        if any(known[i]["press"] for i in behind):
            whole["press_only"] = True  # a calculated figure is as good as its worse source
        if any(known[i].get("not_reviewed") for i in behind):
            whole["not_reviewed"] = True
        if c.get("also"):  # another source's figure of the same date, and one for later: each with its own source
            whole["also"] = [{"kind": b["kind"], **figure(b["field"])} for b in c["also"]]
        return whole

    def series(row: Mapping[str, Any]) -> dict[str, Any]:
        return {"label": row["label"], "scope": row["scope"], "method": list(row["method"]), "cells": [cell(row["cells"][year]) for year in made["soundness"]["years"]],
                "other_dates": [figure(c["field"]) for c in row["other_dates"]]}

    def named(row: Mapping[str, Any]) -> str:
        first, *more = (latin.shown(name) or name for name in (row["bank"], *row["also_named"]))
        return first + (f" (also: {', '.join(more)})" if more else "")

    banks = made["largest_banks"]
    return {
        "key_figures": [{"label": row["label"], "cell": cell(row)} for row in made["key_figures"]],
        "largest_banks": {"date": banks["date"], "rows": [{"bank": named(r), **{name: cell(r[name]) for name in ("assets", "share", "owner", "systemic")}} for r in banks["rows"]],
                          "top": [{"label": row["label"], "cell": cell(row)} for row in banks["top"]], "note": banks["note"]},
        "soundness": {"years": list(made["soundness"]["years"]), "rows": [series(r) for r in made["soundness"]["rows"]], "apart": [series(r) for r in made["soundness"]["apart"]]},
        "note": NOTE}


# ── the text around them ───────────────────────────────────────────────────────────────────────────────────────────
HEADINGS = {9: "Bank failures, rescues, mergers and licences withdrawn", 11: "What changes next"}
_LINES_FIRST = (1, 2, 4, 3, 5, 9, 11, 10, 7, 8, 6)  # which lines stay when there are more than eight


def arranged(glance: Sequence[dict[str, Any]], sections: Sequence[dict[str, Any]], asks_for: Mapping[str, str], fixed_places: Mapping[str, int]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """"At a glance" with at most eight lines, and the sections in the order of the questions: each stands where most of
    what it rests on belongs, those of the lead researcher's own questions after the eleven. `asks_for`: statement → its
    question; `fixed_places`: a heading code writes itself → the question it belongs to."""
    def number(entry: Mapping[str, Any]) -> int:
        return number_of(asks_for[entry["rests_on"][0]]) or COUNT + 1

    titles = {q["title"]: n for n, q in enumerate(QUESTIONS, 1)}
    kept = sorted(glance, key=lambda line: _LINES_FIRST.index(titles[line["question"]]) if line["question"] in titles else COUNT)[:MOST_LINES]
    lines = [line for line in glance if any(line is one for one in kept)]

    def place(section: Mapping[str, Any]) -> int:
        if section["heading"] in fixed_places:
            return fixed_places[section["heading"]]
        numbers = [number(e) for b in section["blocks"] for e in (b.get("sentences") or b.get("rows") or ())]
        return max(set(numbers), key=lambda n: (numbers.count(n), -n))

    placed = sorted(((place(s), s) for s in sections), key=lambda x: x[0])
    seen: set[int] = set()
    found = []
    for n, section in placed:
        if n in HEADINGS and n not in seen and section["heading"] not in fixed_places:
            seen.add(n)
            section = {**section, "heading": HEADINGS[n]}
        found.append(section)
    return lines, found
