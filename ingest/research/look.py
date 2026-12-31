"""Counts over the newest stored report (the owner's order of 2026-12-30, D-757 part 1, points 2, 3, 9 and 10): how many of
its statements came from which session, which of them the text uses, what was doubted, and where the figures went. It reads
one row, changes nothing and asks no model. The log of a run is public, and what a report is about is private: so this file
names no country, topic, site or figure that a report was seen to hold, and the log has our own words and numbers only.

    python -m ingest.research.look
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Mapping, Sequence
from typing import Any

from ingest.research import check, doubts, fetch, hosts, prepare, roles

SQL_READ_ONLY = "set transaction read only"
SQL_NEWEST = """select body, documents from markets.research_reports
                where status = 'ok' and body ->> 'form' = '2' order by created_at desc, id desc limit 1"""
# of reports made before 31 December 2026, when doubted statements were still corrected
OLD_OUTCOMES = ("corrected", "not corrected", "the correction failed the check", "doubted again")


def _shown(body: Mapping[str, Any]) -> set[str]:
    """The statements that a sentence, a line or a row of the shown text rests on: the body keeps passages for these only."""
    return set(body["evidence"])


def lines(body: Mapping[str, Any], documents: Sequence[Mapping[str, Any]]) -> list[str]:
    record, shown = body["record"], _shown(body)
    statements, out, doubted = record["statements"], record["left_out"], record["doubts"]
    usd = {s["session"]: s["usd"] for s in record["sessions"]}
    said = [f"passed statements {len(statements)}, in the text {sum(s['id'] in shown for s in statements)}, left out by the check {len(out)}, doubted {len(doubted)}"]

    # which session a statement came from. A statement that was doubted and lost stands in neither list.
    for name in (n for n in roles.ROUNDS if n in usd):
        own = [s for s in statements if s["session"] == name]
        price = "unknown" if usd[name] is None else f"{usd[name]:.2f}"
        said.append(f"{name}: usd {price}, passed {len(own)}, in the text {sum(s['id'] in shown for s in own)}")
    last = [s for s in statements if s["session"] == roles.THIRD]
    before = {s["question"] for s in statements if s["session"] != roles.THIRD}
    said.append(f"third round: questions with a statement that no earlier session answered {len({s['question'] for s in last} - before)}, "
                f"figures {sum(bool(s['figure']) for s in last)}")

    by = Counter((d["session"], d["reason"], d["outcome"]) for d in doubted)
    known, outcomes = {*roles.REVIEWERS, doubts.BY_CODE}, {*OLD_OUTCOMES, doubts.LEFT_OUT, doubts.MARKED}
    said += [f"doubted by {who}: {why if why in {*doubts.REASONS, 'exclusive_wording'} else 'other'}, {outcome if outcome in outcomes else 'other'}: {n}"
             for (who, why, outcome), n in sorted(by.items(), key=str) if who in known]

    # Statements called "Press" though hosts.txt, as it stands today, knows the site: a document's number is its place in the
    # list, and it is said when that does not hold.
    address = {n: d["address"] for n, d in enumerate(documents, 1)}
    cited = {source["n"]: source["address"] for source in body["sources"]}
    pairs = [(address.get(q["document"]), cited.get(e["source"])) for s in statements if s["id"] in shown
             for q, e in zip(s["quotes"], body["evidence"][s["id"]], strict=True)]
    holds = bool(pairs) and all(a is not None and a == b for a, b in pairs)
    said.append(f"the numbers of the documents hold: {'yes' if holds else 'no'}")
    press = [s for s in statements if s["press"]]
    known_today = {s["id"] for s in press if any(_label(address.get(q["document"])) != "press" for q in s["quotes"])}
    said.append(f"passed statements called press {len(press)}, in the text {sum(s['id'] in shown for s in press)}; "
                f"of them on a site the list knows today {len(known_today)}, not in the text {len(known_today - shown)}")

    # the figures the plan asks for: found, cut, or never there. By the question's number in the plan, never by its words.
    for n, q in enumerate(record["plan"]["questions"], 1):
        if not q["figure"]:
            continue
        kept, cut = [s for s in statements if s["question"] == q["id"]], [s for s in out if s.get("question") == q["id"]]
        rules = Counter(rule for s in cut for rule in s.get("rules", ()) if rule in _RULES)
        said.append(f"figure asked by question {n}{', main' if q['main'] else ''}: passed statements {len(kept)}, with a figure {sum(bool(s['figure']) for s in kept)}, "
                    f"in the text {sum(s['id'] in shown for s in kept)}, left out {len(cut)}" + "".join(f"; {rule} {k}" for rule, k in sorted(rules.items())))
    kinds = Counter(_kind(address) for address in (*record["unreadable"], *record["refused"]))
    said.append(f"not readable {len(record['unreadable'])}, refused {len(record['refused'])}; by the address's ending: " + ", ".join(f"{k} {n}" for k, n in sorted(kinds.items())))
    return said


def _label(address: str | None) -> str:
    return "press" if address is None else hosts.label(fetch.host(fetch.plain(address)))


_RULES = frozenset({"plain text", "numbers", "short quote", "quotation not read", "field value", "field date", "field article", "no translation", "numbers of a translation",
                    "grade in prose", "absence wording", "web address in a quote", "quote from a table that could not be read", check.PLAIN_TEXT, check.OTHER_QUESTION, check.DOCUMENT_NOT_READ})


def _kind(address: str) -> str:
    found = re.search(r"\.(xlsx?|csv|ods|docx?|pdf|zip)(?:$|[?#])", address, re.I)
    return found.group(1).lower() if found else "page"


def main() -> int:
    try:
        with prepare.connect() as conn:
            conn.execute(SQL_READ_ONLY)
            row = conn.execute(SQL_NEWEST).fetchone()
        if row is None:
            raise prepare.Stop("there is no stored report of this form")
        said = lines(*row)
    except Exception as exc:  # noqa: BLE001 — a message may hold a report's words (prepare.why)
        print(f"look: stopped: {prepare.why(exc)}")
        return 1
    for line in said:
        print(f"look: {line}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
