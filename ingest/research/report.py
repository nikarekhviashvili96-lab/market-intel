"""The report a reader gets, second form (the owner's order of 2026-12-28, points 2 and 3): the editor's one text, its check
sentence by sentence, and the stored body.

- The editor writes only from statements that stand. Each sentence, each row of a table and each line of "At a glance"
  names the statements it rests on; code looks up its numbers, its names, its grades and what it says does not exist. One
  that fails is left out and counted, never the report; a report without a sentence in its sections is refused.
- `judged` goes from the sessions' answers to the checked report. The machine that reads the web runs it for the next
  session's draft, `store` runs it again on the sealed result and is the one that decides.
- `body` is what the page gets. What was doubted, left out or not found stands under `record`, which the page never shows.

What it does not prove: that a sentence says what its statements say. A name at the start of a sentence is looked up only
when it is an abbreviation, for there every word has a capital.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from ingest.research import check, doubts, fetch, findings, form, gaps, hosts, plan, roles
from ingest.research import text as t
from ingest.research.check import Refused

_BASIS = form.list_of(form.text_of(5), 8, 1)
_SENTENCE = form.object_of(text=form.text_of(700), rests_on=_BASIS)
SCHEMA = form.object_of(
    in_short=form.list_of(_SENTENCE, 7, 5),
    glance=form.list_of(form.object_of(question=form.text_of(4), answer=form.text_of(240), rests_on=_BASIS), 12),
    sections=form.list_of(form.object_of(heading=form.text_of(120), blocks=form.list_of(form.object_of(
        kind=form.choice("text", "table"), sentences=form.list_of(_SENTENCE, 10), columns=form.list_of(form.text_of(80), 5),
        rows=form.list_of(form.object_of(cells=form.list_of(form.text_of(240), 5, 1), rests_on=_BASIS), 25)), 12, 1)), 9, 6))
WORDS = (1_800, 3_500)  # what the task asks for; the record holds the count, nothing is refused for it
GLANCE_WORDS = 30  # the task asks for 25
PUBLISHERS = {"official": "Official", "international": "International body", "press": "Press"}
NAME, PRESS = check.OTHER_NAME, check.PRESS_NOT_SAID
_FREE = frozenset("""
    january february march april may june july august september october november december
    monday tuesday wednesday thursday friday saturday sunday i english
    article articles law laws act acts regulation regulations directive section chapter annex part paragraph principle""".split())
_WORD = re.compile(r"[^\W\d_](?:[\w'’&-]*\w)?")
_SENTENCE_START = re.compile(r"(?:^|[.!?:;]\s+|\n)[\"'(\[]*$")
_SAYS_PRESS = re.compile(r"\b(?:press|reported(?:ly)?)\b", re.IGNORECASE)
_FILE_NAME = re.compile(r"\.(?:pdf|docx?|xlsx?|html?|aspx?|php|txt|zip)\b|\w_\w|%[0-9A-Fa-f]{2}", re.IGNORECASE)


# ── names ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def _plain_word(word: str) -> str:
    said = t.fold(word).casefold().removesuffix("'s").strip("'")
    return said[:-1] if len(said) > 3 and said.endswith("s") else said


def _words(texts: Iterable[str]) -> set[str]:
    """Every word of these texts, whole and in the pieces between its hyphens."""
    whole = [word for text in texts for word in _WORD.findall(t.fold(text))]
    return {_plain_word(piece) for word in whole for piece in (word, *re.split(r"[-&]", word)) if piece}


def names(text: str) -> list[str]:
    """The names of a text: its abbreviations, and the words with a capital that begin no sentence."""
    text = t.flat(t.fold(text))
    found = []
    for m in _WORD.finditer(text):
        is_short = sum(c.isupper() for c in m[0]) >= 2
        if is_short or m[0][0].isupper() and not _SENTENCE_START.search(text[max(0, m.start() - 6):m.start()] if m.start() > 6 else text[:m.start()]):
            found.append(m[0])
    return found


def _unknown_name(text: str, known: set[str]) -> bool:
    def stands(name: str) -> bool:
        pieces = [piece for piece in re.split(r"[-&]", name) if piece[:1].isupper()]
        return _plain_word(name) in known or all(_plain_word(p) in known or p.casefold() in _FREE for p in pieces)

    return any(not stands(name) for name in names(text))


# ── the statements a sentence may rest on ──────────────────────────────────────────────────────────────────────────
@dataclass
class Basis:
    """What the check looks up: the statements that stand, the request and the sources' titles."""

    statements: dict[str, dict[str, Any]]
    sources: Mapping[int, Mapping[str, Any]]  # document → what a session said of it, as checked
    documents: Mapping[int, check.Document]
    always: set[str]  # words of the request, and the country's official language

    def said(self, s: Mapping[str, Any]) -> list[str]:
        """Everything a sentence may repeat of a statement."""
        about = [value for n in s["documents"] for value in (self.sources.get(n) or {}).values() if value]
        return [s["text"], *([f"Article {s['article']}"] if s["article"] else []), *(v for v in (s["row"] or {}).values() if v),
                *(q["text"] for q in s["quotes"]), *(q["translation"] for q in s["quotes"] if q["translation"]), *about,
                *(self.documents[n].title for n in s["documents"])]

    def broken(self, texts: Sequence[str], rests_on: Sequence[str]) -> list[str]:
        """The rules these texts break together; each text is a sentence, a heading or a cell of its own."""
        if any(not t.is_plain(text) for text in texts):
            return [check.PLAIN_TEXT]
        if not rests_on or any(i not in self.statements for i in rests_on):
            return [check.BASIS]
        basis = [self.statements[i] for i in rests_on]
        said = [x for s in basis for x in self.said(s)]
        known = self.always | _words(said)
        numbers = t.long_numbers("\n".join(said))
        rules = []
        if any(t.long_numbers(text) - numbers for text in texts):
            rules.append("numbers")
        if any(_unknown_name(text, known) for text in texts):
            rules.append(NAME)
        if any(check._claims_absence(text, basis) for text in texts):
            rules.append("absence wording")
        if not t.grades_hold(list(texts), True, {pair for s in basis for pair in check._grades_given(s)}):
            rules.append("grade in prose")
        return rules

    def is_press_only(self, rests_on: Sequence[str]) -> bool:
        return all(self.statements[i]["press"] for i in rests_on)


@dataclass
class Report:
    """The checked report: the editor's text without what failed, and all that was counted."""

    found: findings.Found
    settled: doubts.Settled
    questions: tuple[dict[str, Any], ...]
    in_short: list[dict[str, Any]] = field(default_factory=list)
    glance: list[dict[str, Any]] = field(default_factory=list)
    sections: list[dict[str, Any]] = field(default_factory=list)
    given: int = 0  # sentences and rows the editor gave
    out: int = 0
    headings: int = 0  # headings that failed and were replaced
    rules: Counter[str] = field(default_factory=Counter)

    def unanswered(self) -> list[dict[str, Any]]:
        there = {s["question"] for s in self.settled.statements}
        return [q for q in self.questions if q["id"] not in there]


# ── the editor's draft and answer ──────────────────────────────────────────────────────────────────────────────────
def editor_draft(found: findings.Found, settled: doubts.Settled, questions: Sequence[Mapping[str, Any]]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """What the editor gets: the questions that have an answer and the statements that stand. Nothing of a doubt, of what was
    left out or of what is not covered."""
    there = {s["question"] for s in settled.statements}

    def source(n: int) -> dict[str, Any]:
        said = found.sources.get(n) or {}
        return {"source": n, **{name: said.get(name) for name in ("title", "date", "version")}}

    return ({"questions": [{name: q[name] for name in ("id", "question", "title", "main")} for q in questions if q["id"] in there],
             "sources": [source(n) for n in sorted({n for s in settled.statements for n in s["documents"]})]},
            [{**{name: s[name] for name in ("id", "question", "text", "level", "article", "press")}, "grade": s["row"],
              "sources": list(s["documents"]),
              "passages": [q["translation"] or q["text"] for q in s["quotes"]]} for s in settled.statements])


def _kept(report: Report, basis: Basis, texts: Sequence[str], rests_on: Sequence[str], is_table: bool = False, extra: Sequence[str] = ()) -> bool:
    """One sentence, row or line, counted. A table's cells need no "reported": the sentences around it say it."""
    report.given += 1
    rules = basis.broken(texts, rests_on)
    if not rules and not is_table and basis.is_press_only(rests_on) and not _SAYS_PRESS.search(texts[0]):
        rules = [PRESS]
    rules = list(dict.fromkeys([*rules, *extra]))
    report.rules.update(rules)
    report.out += bool(rules)
    return not rules


def _block(report: Report, basis: Basis, block: Mapping[str, Any]) -> dict[str, Any] | None:
    if block["kind"] == "text":
        sentences = [s for s in block["sentences"] if _kept(report, basis, [s["text"]], s["rests_on"])]
        return {"kind": "text", "sentences": sentences} if sentences else None
    columns = block["columns"]
    if not 2 <= len(columns) <= 5:
        report.given += len(block["rows"])
        report.out += len(block["rows"])
        report.rules[check.TABLE_SHAPE] += 1
        return None
    rows = [r for r in block["rows"] if _kept(report, basis, r["cells"], r["rests_on"], True, () if len(r["cells"]) == len(columns) else [check.TABLE_SHAPE])]
    if rows and (rules := basis.broken(columns, list(dict.fromkeys(i for r in rows for i in r["rests_on"])))):
        report.rules.update(rules)
        report.out += len(rows)
        return None
    return {"kind": "table", "columns": list(columns), "rows": rows} if rows else None


def _rested(blocks: Sequence[Mapping[str, Any]]) -> list[str]:
    return list(dict.fromkeys(i for b in blocks for entry in (b.get("sentences") or b.get("rows") or ()) for i in entry["rests_on"]))


def edited(report: Report, answer: Any, basis: Basis) -> Report:
    """The editor's answer, checked piece by piece."""
    if answer is None:
        raise Refused("no_answer", roles.EDITOR)
    problems = form.shape_problems(answer, SCHEMA)
    if problems:
        raise Refused("shape", f"{roles.EDITOR}: {'; '.join(problems[:5])}")
    report.in_short = [s for s in answer["in_short"] if _kept(report, basis, [s["text"]], s["rests_on"])]
    titles = {q["id"]: q["title"] for q in report.questions}
    lines: dict[str, dict[str, Any]] = {}
    for line in answer["glance"]:
        about = any(basis.statements[i]["question"] == line["question"] for i in line["rests_on"] if i in basis.statements)
        is_main = any(q["id"] == line["question"] and q["main"] for q in report.questions)
        extra = [*([] if about and is_main and line["question"] not in lines else [check.BASIS]), *([check.LENGTH] if t.words(line["answer"]) > GLANCE_WORDS else [])]
        if _kept(report, basis, [line["answer"]], line["rests_on"], True, extra):
            lines[line["question"]] = {"question": titles[line["question"]], "answer": line["answer"], "rests_on": line["rests_on"]}
    report.glance = [lines[q["id"]] for q in report.questions if q["id"] in lines]
    for section in answer["sections"]:
        blocks = [block for given in section["blocks"] if (block := _block(report, basis, given))]
        if not blocks:
            continue
        heading, rests_on = section["heading"], _rested(blocks)
        if rules := basis.broken([heading], rests_on):
            report.headings += 1
            report.rules.update(rules)
            asked = {basis.statements[i]["question"] for i in rests_on}
            heading = next(q["title"] for q in report.questions if q["id"] in asked)
        report.sections.append({"heading": heading, "blocks": blocks})
    if not any(b["kind"] == "text" for section in report.sections for b in section["blocks"]):
        raise Refused("conclusion_basis", report=report.found)
    return report


# ── from the answers to the report ─────────────────────────────────────────────────────────────────────────────────
def basis_of(found: findings.Found, settled: doubts.Settled, made: plan.Plan, record: check.Record, request: Mapping[str, Any]) -> Basis:
    asked = [request["country"], *(request.get(name) or "" for name in ("topic", "own_topic", "focus")), made.official_language,
             f"{request['country']}n"]  # Georgia and Georgian; where it fits no country it is no word
    # The plan's own words are not here: the model that wrote it had seen outside text (security review of 2026-12-28, S5)
    return Basis({s["id"]: s for s in settled.statements}, found.sources, record.documents, _words(asked))


def judged(answers: Mapping[str, Any], given: Mapping[str, Sequence[str]], made: plan.Plan, record: check.Record, request: Mapping[str, Any]) -> Report:
    """The whole way: the check of the statements, the review with its corrections, the editor's text."""
    found = findings.final(answers, record, given)
    settled = doubts.settle(found.statements, [q["id"] for q in made.questions], answers, record)
    if not settled.statements:
        raise Refused("no_answer", "no statement stands", found)
    return edited(Report(found, settled, made.questions), answers.get(roles.EDITOR), basis_of(found, settled, made, record, request))


# ── the stored body ────────────────────────────────────────────────────────────────────────────────────────────────
def is_readable(title: str | None) -> bool:
    """A title a person would write: words, no address and no file's name."""
    return bool(title) and t.is_plain(title) and not _FILE_NAME.search(title) and sum(c.isalpha() for c in title) >= 4  # type: ignore[arg-type]


def _title(document: check.Document, said: Mapping[str, Any]) -> str:
    for title in (said.get("title"), document.title):
        if is_readable(title):
            return " ".join(str(title).split())
    return f"{hosts.body(fetch.host(fetch.plain(document.address))) or PUBLISHERS[document.label]}: document"


def _all_entries(report: Report) -> list[dict[str, Any]]:
    """Every sentence, line and row in the order a reader meets it."""
    return [*report.in_short, *report.glance, *(entry for section in report.sections for b in section["blocks"] for entry in b.get("sentences") or b["rows"])]


def words(report: Report) -> int:
    said = [x for entry in _all_entries(report) for x in (entry.get("text"), entry.get("answer"), *entry.get("cells", ())) if x]
    return sum(map(t.words, [*said, *(section["heading"] for section in report.sections)]))


def body(report: Report, record: check.Record, made: plan.Plan, given: Mapping[str, Sequence[str]], queries: Mapping[str, Sequence[str]],
         usage: Mapping[str, Mapping[str, Any]], country: str) -> dict[str, Any]:
    """The body, form 2: the page's part first, then `record`, which the page is never sent."""
    known = {s["id"]: s for s in report.settled.statements}
    numbers: dict[int, int] = {}  # document → its number in the text, by first appearance

    def cited(entry: Mapping[str, Any]) -> dict[str, Any]:
        documents = dict.fromkeys(q["document"] for i in entry["rests_on"] for q in known[i]["quotes"])
        return {**entry, "cites": sorted(numbers.setdefault(n, len(numbers) + 1) for n in documents)}

    in_short, glance = [cited(s) for s in report.in_short], [cited(line) for line in report.glance]
    sections = [{"heading": section["heading"], "blocks": [
        {**b, **({"sentences": [cited(s) for s in b["sentences"]]} if b["kind"] == "text" else {"rows": [cited(r) for r in b["rows"]]})}
        for b in section["blocks"]]} for section in report.sections]
    used = dict.fromkeys(i for entry in _all_entries(report) for i in entry["rests_on"])
    evidence = {i: [{"source": numbers[q["document"]], "article": known[i]["article"] if q["in_article"] else None, "text": q["text"], "translation": q["translation"]}
                    for q in known[i]["quotes"]] for i in used}
    sources = []
    for document, n in numbers.items():
        d, said = record.documents[document], report.found.sources.get(document) or {}
        sources.append({"n": n, "title": _title(d, said), "publisher": PUBLISHERS[d.label], "date": said.get("date"), "address": d.address})
    missing = [q["title"] for q in sorted(report.unanswered(), key=lambda q: not q["main"])]
    left = gaps.after(made.questions, report.found.statements, [gaps.Session(ids, report.found.named[session], queries.get(session, ()))
                                                                for session, ids in given.items()], country)
    return {
        "form": 2, "mode": "overview", "language": "en", "in_short": in_short, "glance": glance, "sections": sections, "evidence": evidence,
        "sources": sources, "not_covered": f"Not covered: {'; '.join(missing)}." if missing else None,
        "record": {
            "counts": counts(report, record, given, queries, usage, [gap.question for gap in left]), "plan": made.kept(),
            "statements": report.settled.statements, "left_out": report.found.left_out, "doubts": report.settled.doubts,
            "refused": list(record.refused), "unreadable": list(record.unreadable), "not_found": report.found.not_found,
            "sessions": sessions(record, given, queries, usage), "measure": None},
    }


# ── what is counted ────────────────────────────────────────────────────────────────────────────────────────────────
def sessions(record: check.Record, given: Mapping[str, Sequence[str]], queries: Mapping[str, Sequence[str]],
             usage: Mapping[str, Mapping[str, Any]]) -> list[dict[str, Any]]:
    """What each session did, in numbers."""
    found = []
    for name in (n for n in roles.ALL if n in usage):
        places: dict[int, set[int]] = {}
        for p in record.parts:
            if p.session == name:
                places.setdefault(p.document, set()).update(range(p.start, p.start + len(p.text)))  # a passage read twice counts once
        found.append({"session": name, "questions": len(given.get(name, ())), "documents": len(places), "characters": sum(map(len, places.values())),
                      "searches": len(queries.get(name, ())), **{key: usage[name].get(key) for key in ("usd", "turns", "ms")}})
    return found


def counts(report: Report, record: check.Record, given: Mapping[str, Sequence[str]], queries: Mapping[str, Sequence[str]],
           usage: Mapping[str, Mapping[str, Any]], still_open: Sequence[str]) -> dict[str, Any]:
    each, unanswered = sessions(record, given, queries, usage), report.unanswered()
    outcomes = Counter(d["outcome"] for d in report.settled.doubts)
    return {
        "documents": len(record.documents), "characters": sum(s["characters"] for s in each), "searches": sum(s["searches"] for s in each),
        "questions": len(report.questions), "questions_answered": len(report.questions) - len(unanswered),
        "main_questions": sum(q["main"] for q in report.questions), "main_questions_answered": sum(q["main"] for q in report.questions) - sum(q["main"] for q in unanswered),
        "questions_open_without_three_searches": len(still_open),
        "statements": report.found.total, "statements_left_out": report.found.failed, "fields_not_established": report.found.fields,
        "sessions_without_an_answer": sum(named is None for named in report.found.named.values()),
        "doubted": len(report.settled.doubts), "corrected": outcomes[doubts.CORRECTED], "lost_to_doubts": report.settled.lost(),
        "operations_ignored": report.settled.ignored, "sentences": report.given, "sentences_left_out": report.out, "headings_replaced": report.headings,
        "words": words(report), "seconds": round(sum(s["ms"] or 0 for s in each) / 1000), "usd": round(sum(s["usd"] or 0 for s in each), 2),
        "sessions_without_a_price": sum(s["usd"] is None for s in each),
        "rules": dict(sorted((report.found.rules + report.rules).items())),
    }


def counted(body_: Mapping[str, Any]) -> list[str]:
    """The same for the run's public log: fixed words and numbers only."""
    found = body_["record"]["counts"]
    lines = [f"{name.replace('_', ' ')}: {value}" for name, value in found.items() if name != "rules"]
    lines += [f"rule broken, {rule}: {count}" for rule, count in found["rules"].items() if rule in form.RULES]
    return lines + [f"{s['session']}: " + ", ".join(f"{name} {s[name]}" for name in ("questions", "documents", "characters", "searches", "usd", "turns"))
                    for s in body_["record"]["sessions"]]
