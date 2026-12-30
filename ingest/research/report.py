"""The report a reader gets, second form (the owner's order of 2026-12-28, points 2 and 3): the editor's one text, its check
sentence by sentence, and the stored body.

- The editor writes only from statements that stand. Each sentence, each row of a table and each line of "At a glance"
  names the statements it rests on; code looks up its numbers, its names, its grades and what it says does not exist. One
  that fails is left out and counted, never the report.
- Nothing that was found is thrown away (the owner's order of 2026-12-30, evening). When the editor gave no text that can be
  used, the statements that passed stand as a plain list, by question, each with its source (`plain`); so do those no
  reviewer looked at, each marked "not reviewed", and in every report those no shown sentence, line or row rests on. `why`
  says in plain lines what is missing: then the report is a partial one.
- What rests on the press alone and does not say so stays: code marks it (`press_only`), and the page says it right there.
- `judged` goes from the sessions' answers to the checked report. The machine that reads the web runs it for the next
  session's draft, `store` runs it again on the sealed result and is the one that decides.
- The owner's order of 2026-12-29: what the IMF, the World Bank and the FSB found and what changed stand in sections of their
  own, which code builds from lists of their own; a line on a figure gives the figure; an idea of a standard whose words no
  quoted passage of the law uses gets a sentence that says so; who creates, owns and supervises each body, and every figure that was
  sought and not found, stand under "Not covered"; every name a reader sees is in Latin letters.
- Where such a rule cannot tell, it marks and does not delete: a claim without its source stands as what the reports read
  mention, what only another document says of the law is told as that, a figure code knows is added to the line.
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

from ingest.research import check, claims, doubts, fetch, findings, form, gaps, hosts, latin, plan, roles
from ingest.research import text as t
from ingest.research.check import Refused

# The three whose findings have a place of their own: how a text names each. A host's body is the name in hosts.txt.
INSTITUTIONS = {"the IMF": re.compile(r"\bIMF\b|International Monetary Fund", re.IGNORECASE), "the World Bank": re.compile(r"\bWorld Bank\b", re.IGNORECASE),
                "the FSB": re.compile(r"\bFSB\b|Financial Stability Board", re.IGNORECASE)}
_HOSTS = {"imf": "the IMF", "worldbank": "the World Bank", "fsb": "the FSB"}
# A body of hosts.txt → its names, which are known where a document of its own is quoted
_NAMES = {"imf": "IMF International Monetary Fund", "worldbank": "World Bank Group WB", "fsb": "FSB Financial Stability Board", "adb": "ADB Asian Development Bank",
          "bis": "BIS Bank for International Settlements BCBS Basel Committee on Banking Supervision", "iadi": "IADI International Association of Deposit Insurers",
          "eba": "EBA European Banking Authority", "ecb": "ECB European Central Bank", "ebrd": "EBRD European Bank for Reconstruction and Development",
          "eu-law": "EU European Union"}
_BASIS = form.list_of(form.text_of(5), 8, 1)
_SENTENCE = form.object_of(text=form.text_of(700), rests_on=_BASIS)
SCHEMA = form.object_of(
    in_short=form.list_of(_SENTENCE, 7, 1),
    glance=form.list_of(form.object_of(question=form.text_of(4), answer=form.text_of(240), rests_on=_BASIS), 12),
    sections=form.list_of(form.object_of(heading=form.text_of(120), blocks=form.list_of(form.object_of(
        kind=form.choice("text", "table"), sentences=form.list_of(_SENTENCE, 10), columns=form.list_of(form.text_of(80), 5),
        rows=form.list_of(form.object_of(cells=form.list_of(form.text_of(240), 5, 1), rests_on=_BASIS), 25)), 12, 1)), 9, 1),
    international=form.list_of(form.object_of(by=form.choice(*INSTITUTIONS), text=form.text_of(700), rests_on=_BASIS), 12),
    changes=form.list_of(form.object_of(question=form.text_of(4), text=form.text_of(240), rests_on=_BASIS), 8),
    standard_ideas=form.list_of(form.object_of(idea=form.text_of(80), standard=form.text_of(80), rests_on=_BASIS), 8),
    bodies=form.list_of(form.object_of(name=form.text_of(100), **{what: form.list_of(form.text_of(5), 4) for what in plan.TELLS}), 25))
INTERNATIONAL_HEADING, CHANGES_HEADING = "What {} found", "Recent changes"
MOST_ANSWER, MOST_NOT_COVERED = 380, 5_800  # characters; the page takes 400 and 6,000 (web/lib/research.ts)
MOST_LISTED = 1_600  # of a listed statement: as many as the page takes; and so of a sentence, and of a cell or a line
MOST_SENTENCE, MOST_CELL = 1_000, 400
LEAST_ASKED = (5, 6)  # sentences "In short" and sections the task asks for; fewer refuses nothing, the log says it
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
_SAYS_PRESS = re.compile(r"\bpress\b(?!\s+(?:releases?|offices?|officers?|conferences?|services?|secretar\w+|statements?|cent(?:re|er)s?|briefings?|notes?|departments?)\b)",
                         re.IGNORECASE)  # "reported" alone may be the bank's own report, and a press release is its own word
# A heading about changes as such, and a question about them: "The latest assessment" and "Who may change the rate?" are neither
_CHANGES = re.compile(r"(?:the\s+)?(?:(?:most|recent|latest|new|last|main|key|planned|coming|legal|legislative|regulatory|and)\s+)*(?:changes?|developments?|reforms?|amendments?|news|updates?)"
                      r"(?:\s+and\s+(?:changes|developments|reforms|amendments|plans|updates))?(?:\s+(?:to|in|of)\s+(?:the\s+)?(?:laws?|legislation|rules|regulations?))?"
                      r"(?:\s+(?:since|in|from|after|over)\s+(?:the\s+(?:last|past)\s+[\w\s]{1,20}|(?:\w+\s+)?\d{4}(?:\s+(?:and|to)\s+\d{4})?))?|what\s+(?:has\s+|was\s+)?changed(?:\s+(?:since|in|recently|lately)\b.*)?", re.IGNORECASE)
_ASKS_CHANGES = re.compile(r"^\W*(?:what|which)\s+(?:(?:has|have|was|were|is|are|been|the|recent|latest|main|new|legal|legislative|planned|major|important|key|further|other|recently|and)\s+){0,5}"
                           r"(?:chang(?:es|ed)|amend(?:ed|ments)|reform(?:s|ed))\b", re.IGNORECASE)
_A_RANK_COLUMN = re.compile(r"rank(?:ing)?|order|priority|place|position|step|class|no\.?|number|#|№", re.IGNORECASE)
NOT_STATED = "not stated"
NO_LIST = "Not covered: the list of what is missing could not be made for this report."
# Why the editor's text is not there, by the reason its check ended with (`written`)
NO_TEXT = {"no_answer": "No text was written", "shape": "The written text came back in a form that cannot be used",
           "conclusion_basis": "No sentence of the written text could be proved", "check_fault": "The written text could not be checked"}
NOTHING_SHOWN = 'what was found stands under "Also found"'
FIGURE_NOT_SHOWN = "its figure of today was found, but is not in this report"
_KINDS_OF_BODY = frozenset("national state central public fund agency authority commission committee council board bureau corporation facility office bank service company".split())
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


def institution(address: str) -> str | None:
    """Which of INSTITUTIONS a site belongs to."""
    return _HOSTS.get(hosts.body(fetch.host(fetch.plain(address))) or "")


def _names_of(address: str) -> str:
    """The names of the body a site belongs to: its short and its full one, or the words hosts.txt names it by."""
    own = hosts.body(fetch.host(fetch.plain(address))) or ""
    return _NAMES.get(own) or own.replace("-", " ")


def _initials(name: str) -> str:
    """The abbreviation a name of three words or more would have: "Example Savings Agency", "ESA"."""
    found = "".join(word[0] for word in _WORD.findall(name) if word[0].isupper())
    return found if len(found) >= 3 else ""


def _called(name: str) -> tuple[str, list[str]]:
    """A body's name without its bracketed part and its article, and its abbreviations."""
    said = latin.shown(name)
    whole = " ".join(re.sub(r"^the\s+", "", re.sub(r"\([^)]*\)", " ", said), flags=re.IGNORECASE).split())
    return whole, [short for short in dict.fromkeys([*re.findall(r"\(\s*([A-Z][\w-]*[A-Z])\s*\)", said), _initials(whole)]) if short]


def names_body(s: Mapping[str, Any], name: str) -> bool:
    """A statement or its quotations hold a word of the body's name that tells it from others, or its abbreviation; a name
    of common words only ("National Bank") is known by one of them."""
    own = {_plain_word(word) for word in [*_WORD.findall(t.fold(name)), *_called(name)[1]] if len(word) >= 4 or word.isupper() and len(word) > 1}
    return bool(((own - _KINDS_OF_BODY) or own) & _words([s["text"], *claims.passages([s])]))


# ── the statements a sentence may rest on ──────────────────────────────────────────────────────────────────────────
@dataclass
class Basis:
    """What the check looks up: the statements that stand, the request and the sources' titles."""

    statements: dict[str, dict[str, Any]]
    sources: Mapping[int, Mapping[str, Any]]  # document → what a session said of it, as checked
    documents: Mapping[int, check.Document]
    always: set[str]  # words of the request, and the country's official language
    outside_law: tuple[str, ...] = ()  # ideas of a standard whose words no quoted passage of the law uses

    def said(self, s: Mapping[str, Any]) -> list[str]:
        """Everything a sentence may repeat of a statement."""
        about = [value for n in s["documents"] for value in (self.sources.get(n) or {}).values() if value]
        figure = [x for x in (s["figure"]["value"], findings.figure_date(s, self.sources)) if x] if s["figure"] else []  # its date may stand beside the quotation
        return [s["text"], *figure, *(_names_of(self.documents[q["document"]].address) for q in s["quotes"]), *([f"Article {s['article']}"] if s["article"] else []), *(v for v in (s["row"] or {}).values() if v),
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
        if not all(latin.shown(text) and latin.is_latin(latin.shown(text)) for text in texts):
            rules.append(check.NOT_LATIN)
        return rules

    def of_the_law(self, rests_on: Iterable[str] | None = None) -> list[dict[str, Any]]:
        """The statements on a law or a regulation, of all or of these."""
        return [s for i, s in self.statements.items() if s["level"] in ("law", "regulation") and (rests_on is None or i in rests_on)]

    def may_be_in_law(self, idea: str) -> bool:
        """A statement on the law, or a passage it quotes, uses the idea's words in some form; or no law was quoted, and then
        nothing can be said of it."""
        law = self.of_the_law()
        return not law or any(claims.may_name_idea(" ".join([s["text"], *claims.passages([s])]), idea) for s in law)

    def marked(self, text: str, rests_on: Sequence[str], is_cell: bool = False, most: int = MOST_SENTENCE) -> tuple[str, list[str]]:
        """The text with a word before it where it says more than its statements' passages do, and the rules it was for."""
        basis, rules, more = [self.statements[i] for i in rests_on], [], text
        said = claims.as_mentioned(text, claims.passages(basis), is_cell, most)
        if said != text:
            rules.append(check.EXCLUSIVE)
            more = said
        if not self.of_the_law(rests_on) and any(claims.says_law_has(text, idea) for idea in self.outside_law):
            rules.append(check.NO_LAW)
            more = f"{more}{NOT_THE_LAW}" if is_cell else f"{BY_ANOTHER}{more}"
        return next(x for x in (more, said, text) if len(x) <= most or x == text), rules  # what makes it too long for the page stays off


BY_ANOTHER, NOT_THE_LAW = "As a document other than the law tells it: ", " (told by a document other than the law)"


def _of_all(n: int, of: int) -> str:
    return f"{n} of the {of} statements" if of > 1 else "The one statement"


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
    bodies: list[dict[str, Any]] = field(default_factory=list)  # who is behind each, as the editor told it
    asked: frozenset[str] = frozenset()  # the questions a session was given
    international: tuple[str, ...] = ()  # the institutions whose findings stand in the report
    headings: int = 0  # headings that failed and were replaced
    rules: Counter[str] = field(default_factory=Counter)
    plain: list[dict[str, Any]] = field(default_factory=list)  # {question, statements}: what stands and no part of the text rests on
    no_text: str | None = None  # why there is no text: one of NO_TEXT
    at_limit: bool = False  # the plan's usage limit ended the run early
    language: str = "en"  # the one that was asked for

    def why(self) -> dict[str, str]:
        """What is missing and why, one plain line each, the owner's own first: a report with one of them is a partial one."""
        unread = sum(bool(s.get("not_reviewed")) for s in self.settled.statements)
        lines = {
            "left out": f"{self.found.failed} of the {self.found.total} statements found did not pass the check and were left out. What is shown here passed it."
            if self.found.failed * 2 > self.found.total else "",
            "usage limit": "The plan's usage limit was reached before the work was finished, so a part of it was not done." if self.at_limit else "",
            "not reviewed": f"{_of_all(unread, len(self.settled.statements))} that passed the check had no second look by a reviewer. {'Each of them' if unread > 1 else 'It'} is marked \"not reviewed\"." if unread else "",
            "no text": f"{NO_TEXT[self.no_text]}, so what was found stands here as a list, by question, each statement with its source." if self.no_text else "",
            "language": "This report was asked for in Georgian. There is no Georgian text, so it stands here in English." if self.language != "en" else ""}
        return {name: line for name, line in lines.items() if line}

    def open_main(self) -> list[dict[str, Any]]:
        """The main questions the report does not answer: no sentence, line or row of its text rests on a statement of theirs, nor
        does one of a list that stands in the text's place or was not reviewed. "Also found" alone, which is closed, is no answer."""
        used = {i for entry in _all_entries(self) if not entry.get("by_code") and (self.no_text or entry.get("not_reviewed", True)) for i in entry["rests_on"]}
        shown = {s["question"] for s in self.settled.statements if s["id"] in used}
        return [q for q in self.questions if q["main"] and q["id"] not in shown]

    def unshown(self) -> set[str]:
        """Those of them with a statement that stands."""
        return {q["id"] for q in self.open_main()} & {s["question"] for s in self.settled.statements}

    def without_its_figure(self) -> set[str]:
        """The main questions that ask for a figure, stand in the report, and whose figure of today was found but is said in no
        entry shown: the reader would not know it exists. What an entry says counts, not the statement it rests on: another
        statement of the question may give the amount in words only, and a sentence on the figure's own may leave it out."""
        asks_for = {s["id"]: s["question"] for s in self.settled.statements}
        told = set()
        for s in self.settled.statements:
            if s["figure"] and gaps.answered([s], self.questions):
                amount = {*t.numbers(s["figure"]["value"])}
                told |= {s["question"] for entry in _all_entries(self) if s["question"] in {asks_for.get(i) for i in entry["rests_on"]}
                         and amount <= {n for x in _said_in(entry) for n in t.numbers(x)}}
        left = {q["id"] for q in [*self.open_main(), *self.unanswered()]}
        return {q["id"] for q in self.questions if q["main"] and q["figure"] and q["id"] not in left | told}

    def unanswered(self) -> list[dict[str, Any]]:
        there = gaps.answered(self.settled.statements, self.questions)
        return [q for q in self.questions if q["id"] not in there]


@dataclass(frozen=True)
class Standing:
    """How many main questions a reader finds an answer to. The page's line, whether a report is partial and the log all come
    from here."""

    main: int
    without_figure: int  # of those answered, how many have no figure of today although they ask for one
    open: tuple[str, ...]  # the others, by their names, in the plan's order
    why: Mapping[str, str] = field(default_factory=dict)  # Report.why

    @property
    def answered(self) -> int:
        return self.main - len(self.open)

    @property
    def is_partial(self) -> bool:
        """More than half are open: exactly half is a whole report (the owner's second order of 2026-12-30). Or a part of the
        work is missing (his order of the same evening)."""
        return 2 * len(self.open) > self.main or bool(self.why)

    def stored(self) -> dict[str, Any] | None:
        """What the page gets on top of a partial report; None for a whole one."""
        if not self.is_partial:
            return None
        return {"answered": self.answered, "main": self.main, "without_figure": self.without_figure, "open": list(self.open), **({"why": list(self.why.values())} if self.why else {})}

    def counted(self) -> str:
        return (f"partial report {'yes' if self.is_partial else 'no'}, main questions answered {self.answered} of {self.main},"
                f" of them without a figure of today {self.without_figure}" + (f", because of: {', '.join(self.why)}" if self.why else ""))


def standing(report: Report) -> Standing:
    """A main question is answered for the reader when something of it stands in the report. Every other one stands under "Not
    covered" (not_covered asks the same `open_main`), and so does one that is answered without the figure of today."""
    left = [q["id"] for q in report.open_main()]
    main = [q for q in report.questions if q["main"]]
    no_figure = {q["id"] for q in report.unanswered()} - set(left) | report.without_its_figure()
    return Standing(len(main), sum(q["id"] in no_figure for q in main), tuple(_in_latin(q["title"]) for q in main if q["id"] in left), report.why())


def _in_latin(name: str) -> str:
    said = latin.shown(name)
    return said if said and latin.is_latin(said) else "a question whose name cannot be written in Latin letters"


# ── the editor's draft and answer ──────────────────────────────────────────────────────────────────────────────────
def editor_draft(found: findings.Found, settled: doubts.Settled, questions: Sequence[Mapping[str, Any]]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """What the editor gets: the questions that have an answer and the statements that stand. Nothing of a doubt, of what was
    left out, of what nobody reviewed or of what is not covered."""
    stand = settled.reviewed()
    there, done = {s["question"] for s in stand}, gaps.answered(stand, questions)

    def source(n: int) -> dict[str, Any]:
        said = found.sources.get(n) or {}
        return {"source": n, **{name: said.get(name) for name in ("title", "date", "version")}}

    def dated(s: Mapping[str, Any]) -> dict[str, Any] | None:
        return {**s["figure"], "date": findings.figure_date(s, found.sources)} if s["figure"] else None

    return ({"questions": [{**{name: q[name] for name in ("id", "question", "title", "main", "figure")}, "has_its_answer": q["id"] in done}
                           for q in questions if q["id"] in there],
             "sources": [source(n) for n in sorted({n for s in stand for n in s["documents"]})]},
            [{**{name: s[name] for name in ("id", "question", "text", "level", "article", "press")}, "figure": dated(s), "grade": s["row"],
              "sources": list(s["documents"]),
              "passages": [q["translation"] or q["text"] for q in s["quotes"]]} for s in stand])


def _kept(report: Report, basis: Basis, texts: Sequence[str], rests_on: Sequence[str], extra: Sequence[str] = ()) -> bool:
    """One sentence, row or line, counted. One that rests on the press alone without saying so is no longer left out: the reader
    has to know it, and `body` marks it (the owner's run of 2026-12-30 lost 61 of 102 sentences to this rule)."""
    report.given += 1
    rules = list(dict.fromkeys([*basis.broken(texts, rests_on), *extra]))
    report.rules.update(rules)
    report.out += bool(rules)
    return not rules


def _sentences(report: Report, basis: Basis, given: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """The sentences that hold, each with its mark where it needs one."""
    return [{**s, "text": _marked(report, basis, s["text"], s["rests_on"])} for s in given if _kept(report, basis, [s["text"]], s["rests_on"])]


def _marked(report: Report, basis: Basis, text: str, rests_on: Sequence[str], is_cell: bool = False, most: int = MOST_SENTENCE) -> str:
    said, rules = basis.marked(text, rests_on, is_cell, MOST_CELL if is_cell else most)
    report.rules.update(rules)
    return said


def _ranks(report: Report, block: Mapping[str, Any]) -> list[list[str]]:
    """The cells of a table, with the rank where one only says "Next", or "not stated" where none can be told. A column that
    holds no ranks keeps its words: "thereafter" may be a time."""
    given, columns = [r["cells"] for r in block["rows"]], block["columns"]
    ranked = {n for n, column in enumerate(columns) if _A_RANK_COLUMN.fullmatch(column.strip()) or any(claims.rank_after(cells[n]) for cells in given if n < len(cells))}
    rows = claims.with_ranks(given)
    for cells in rows:
        for n in ranked & set(range(len(cells))):
            if claims.stands_for_a_rank(cells[n]):
                cells[n] = NOT_STATED
                report.rules[check.RANK] += 1
    return rows


def _block(report: Report, basis: Basis, block: Mapping[str, Any]) -> dict[str, Any] | None:
    if block["kind"] == "text":
        sentences = _sentences(report, basis, block["sentences"])
        return {"kind": "text", "sentences": sentences} if sentences else None
    columns = block["columns"]
    if not 2 <= len(columns) <= 5:
        report.given += len(block["rows"])
        report.out += len(block["rows"])
        report.rules[check.TABLE_SHAPE] += 1
        return None
    rows = []
    for r, cells in zip(block["rows"], _ranks(report, block), strict=True):
        if _kept(report, basis, r["cells"], r["rests_on"], [] if len(cells) == len(columns) else [check.TABLE_SHAPE]):
            rows.append({**r, "cells": [_marked(report, basis, cell, r["rests_on"], True) for cell in cells]})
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
    ideas = _outside_law(report, basis, answer["standard_ideas"])
    basis.outside_law = tuple(idea["idea"] for idea in ideas)
    report.in_short = _sentences(report, basis, answer["in_short"])
    titles = {q["id"]: q["title"] for q in report.questions}
    lines: dict[str, dict[str, Any]] = {}
    for line in answer["glance"]:
        about = any(basis.statements[i]["question"] == line["question"] for i in line["rests_on"] if i in basis.statements)
        is_main = any(q["id"] == line["question"] and q["main"] for q in report.questions)
        length = t.words(line["answer"])  # of the editor's own words
        if about and is_main:
            line = _with_figures(line, basis, report.questions)
        extra = [*([] if _gives_the_figure(line, basis, report.questions) else [check.NO_FIGURE]), *([] if about and is_main and line["question"] not in lines else [check.BASIS]), *([check.LENGTH] if length > GLANCE_WORDS else [])]
        if _kept(report, basis, [line["answer"]], line["rests_on"], extra):
            lines[line["question"]] = {"question": titles[line["question"]], "answer": _marked(report, basis, line["answer"], line["rests_on"], most=MOST_CELL), "rests_on": line["rests_on"]}
    report.glance = [lines[q["id"]] for q in report.questions if q["id"] in lines]
    for section in answer["sections"]:
        blocks_given = section["blocks"]
        if _CHANGES.fullmatch(section["heading"].strip()):  # the changes have a list of their own: here too, only what serves a main question
            blocks_given = [_serving(report, basis, given) for given in blocks_given]
        blocks = [block for given in blocks_given if (block := _block(report, basis, given))]
        if not blocks:
            continue
        heading, rests_on = section["heading"], _rested(blocks)
        if rules := [*basis.broken([heading], rests_on), *basis.marked(heading, rests_on)[1]]:
            report.headings += 1
            report.rules.update(rules)
            asked = {basis.statements[i]["question"] for i in rests_on}
            heading = next(q["title"] for q in report.questions if q["id"] in asked)
        report.sections.append({"heading": heading, "blocks": blocks})
    has_text = bool(report.in_short) or any(b["kind"] == "text" for section in report.sections for b in section["blocks"])
    _name_what_the_law_does_not(report, basis, ideas)
    _changes(report, basis, answer["changes"])
    _international(report, basis, answer["international"])
    if not has_text and not report.international:  # no sentence of the editor's is left; a note of code's own is none
        raise Refused("conclusion_basis", report=report.found)
    report.bodies = answer["bodies"]
    return _in_latin_letters(report)


# ── what stands without a text ────────────────────────────────────────────────────────────────────────────────────
def written(report: Report, answer: Any, basis: Basis) -> Report:
    """The report with the editor's text; without one that can be used, all that stands as the plain list. A sentence of a text
    that did not hold is never shown, nor is any other part of that text. A fault of the check itself costs the text alone."""
    try:
        report = edited(report, answer, basis)
    except Refused as exc:
        report.no_text = exc.reason
    except check.FAULTS:
        report.no_text = "check_fault"
    if report.no_text:
        report.in_short, report.glance, report.sections, report.bodies, report.international = [], [], [], [], ()
    used = {i for entry in _all_entries(report) if not entry.get("by_code") for i in entry["rests_on"]}  # a note of code's own says nothing of it
    report.plain = listed(report, [s for s in report.settled.statements if s["id"] not in used])
    return report


def listed(report: Report, statements: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """These statements by question, in the plan's order, in the words that passed the check. Letters that are not Latin are
    written in Latin ones where that can be done; a statement whose letters cannot be is shown as it is, not thrown away."""
    def entry(s: Mapping[str, Any]) -> list[dict[str, Any]]:
        try:
            whole = _with_its_fields(s, report.found.sources)
            tries = (latin.shown(whole), whole, latin.shown(s["text"]), s["text"])  # a letter may become three
            text = next(x for x in tries if x and (len(x) <= MOST_LISTED or x == s["text"]))
        except check.FAULTS:  # a fault of ours at one statement costs that statement
            report.rules[check.CHECK_STOPPED] += 1
            return []
        return [{"text": text, "rests_on": [s["id"]], "not_reviewed": bool(s.get("not_reviewed"))}]

    return [{"question": _in_latin(q["title"]), "statements": found} for q in report.questions if (found := [e for s in statements if s["question"] == q["id"] for e in entry(s)])]


def _with_its_fields(s: Mapping[str, Any], sources: Mapping[int, Mapping[str, Any]]) -> str:
    """The statement with its checked figure and its checked grade where its own words do not give them."""
    more = []
    if s["figure"] and not {*t.numbers(s["figure"]["value"])} <= {*t.numbers(s["text"])}:
        more.append(", ".join(["the figure: " + s["figure"]["value"], *([date] if (date := findings.figure_date(s, sources)) else [])]))
    if s["row"] and s["row"]["grade"].casefold() not in s["text"].casefold():
        more.append(f"the official grade for principle {t.principle_number(s['row']['principle'])}: {s['row']['grade']}, {s['row']['date']}")
    return f"{s['text'].rstrip('. ')} ({'; '.join(more)})." if more else s["text"]


# ── figures ────────────────────────────────────────────────────────────────────────────────────────────────────────
def _figures(line: Mapping[str, Any], basis: Basis, applies: str) -> list[tuple[str, dict[str, Any]]]:
    return [(i, s["figure"]) for i, s in basis.statements.items() if s["question"] == line["question"] and s["figure"] and s["figure"]["applies"] == applies]


def _asks(line: Mapping[str, Any], questions: Sequence[Mapping[str, Any]]) -> bool:
    return any(q["id"] == line["question"] and q["figure"] for q in questions)


def _gives_the_figure(line: Mapping[str, Any], basis: Basis, questions: Sequence[Mapping[str, Any]]) -> bool:
    """A line on a question that asks for a figure holds the figure of today, and such a question without one (gaps.answered)
    has no line: an amount without its date, or one for later, would read as today's. "Not covered" says what is missing."""
    return not _asks(line, questions) or line["question"] in gaps.answered(basis.statements.values(), questions) and any(
        _holds(line, figure) for _, figure in _figures(line, basis, "now"))


def _holds(line: Mapping[str, Any], figure: Mapping[str, Any]) -> bool:
    return {*t.numbers(figure["value"])} <= {*t.numbers(line["answer"])}


def _with_figures(line: Mapping[str, Any], basis: Basis, questions: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """The line with what the editor left out: the figure of today, the version of the law it is read in, and the figures
    adopted for a later date. What code adds is checked first, so that it never costs the line."""
    if not _asks(line, questions):
        return dict(line)
    now, date = _figures(line, basis, "now"), {i: findings.figure_date(s, basis.sources) for i, s in basis.statements.items() if s["figure"]}
    if now and not any(_holds(line, figure) for _, figure in now):
        i, figure = next(((i, figure) for i, figure in now if date[i]), now[0])
        line = _with(line, i, f"; the figure: {figure['value']}" + (f", {date[i]}" if date[i] else ""), basis)
    for i, figure in now:
        if not figure["date"] and date[i] and _holds(line, figure) and "version" not in line["answer"]:
            line = _with(line, i, f", {date[i]}", basis)
            break
    for i, figure in _figures(line, basis, "later"):
        if not _holds(line, figure):
            when = re.sub(r"^from +", "", figure["date"] or "", flags=re.IGNORECASE)
            line = _with(line, i, f"; already adopted: {figure['value']}" + (f" from {when}" if when else ""), basis)
    return dict(line)


def _with(line: Mapping[str, Any], statement: str, more: str, basis: Basis) -> Mapping[str, Any]:
    answer, rests_on = line["answer"].rstrip(". ") + more, list(dict.fromkeys([*line["rests_on"], statement]))
    return line if len(answer) > MOST_ANSWER or len(rests_on) > 10 or basis.broken([answer], rests_on) else {**line, "answer": answer, "rests_on": rests_on}


# ── the law and the standards ──────────────────────────────────────────────────────────────────────────────────────
def _outside_law(report: Report, basis: Basis, given: Sequence[Mapping[str, Any]]) -> list[Mapping[str, Any]]:
    """The ideas of a standard whose words no quoted passage of the law uses, each once; one that rests on the law itself is
    the law's, and one whose own names do not hold is counted."""
    found: dict[str, Mapping[str, Any]] = {}
    for idea in given:
        if rules := basis.broken([idea["idea"], idea["standard"]], idea["rests_on"]):
            report.rules.update(rules)
        elif not basis.of_the_law(idea["rests_on"]) and not basis.may_be_in_law(idea["idea"]) and any(claims.names_idea(x, idea["idea"]) for i in idea["rests_on"] for x in basis.said(basis.statements[i])):
            found.setdefault(idea["idea"].casefold(), idea)
    return list(found.values())


def _name_what_the_law_does_not(report: Report, basis: Basis, ideas: Sequence[Mapping[str, Any]]) -> None:
    """The report says it plainly, at the end of the first section that speaks of the idea; an idea the report does not use
    needs no word, nor does one that a sentence of the report rests on the law."""
    notes: dict[int, list[dict[str, Any]]] = {}
    for idea in ideas:
        at = next((n for n, section in enumerate(report.sections)
                   if any(claims.names_idea(text, idea["idea"]) for b in section["blocks"] for text in _texts_of(b))), None)
        if at is not None and not any(basis.of_the_law(e["rests_on"]) for e in _all_entries(report) if any(claims.names_idea(text, idea["idea"]) for text in _said_in(e))):
            notes.setdefault(at, []).append({"text": f'The passages quoted from the law do not use the words "{idea["idea"]}": it is an idea of {idea["standard"]}.',
                                             "rests_on": list(idea["rests_on"]), "by_code": True})
    for at, sentences in notes.items():
        report.sections[at]["blocks"].append({"kind": "text", "sentences": sentences})


def _texts_of(block: Mapping[str, Any]) -> list[str]:
    return [s["text"] for s in block["sentences"]] if block["kind"] == "text" else [cell for row in block["rows"] for cell in row["cells"]]


# ── what changed, and what the international institutions found ────────────────────────────────────────────────────
def _served(report: Report) -> dict[str, str]:
    """The main questions a change can matter for → their titles. "What changed?" is not one of them, for every change would
    serve it, unless all main questions ask that."""
    main = [q for q in report.questions if q["main"]]
    return {q["id"]: q["title"] for q in [q for q in main if not _ASKS_CHANGES.search(q["question"])] or main}


def _serving(report: Report, basis: Basis, block: Mapping[str, Any]) -> dict[str, Any]:
    """A block of a section on changes without the sentences and rows that serve no main question. They name none, so one
    that rests on the answer to any of the main questions stays, also to "what changed?"."""
    served, kept = {q["id"] for q in report.questions if q["main"]}, {}
    for name in ("sentences", "rows"):
        kept[name] = [e for e in block[name] if any(basis.statements[i]["question"] in served for i in e["rests_on"] if i in basis.statements)]
        lost = len(block[name]) - len(kept[name])
        report.given, report.out = report.given + lost, report.out + lost
        if lost:
            report.rules[check.NOT_SERVED] += lost
    return {**block, **kept}


def _changes(report: Report, basis: Basis, given: Sequence[Mapping[str, Any]]) -> None:
    served = _served(report)
    rows = [{"cells": [_marked(report, basis, e["text"], e["rests_on"], True), served[e["question"]]], "rests_on": e["rests_on"]} for e in given
            if _kept(report, basis, [e["text"]], e["rests_on"], extra=[] if e["question"] in served else [check.NOT_SERVED])]
    if rows:
        report.sections.append({"heading": CHANGES_HEADING, "blocks": [{"kind": "table", "columns": ["What changed", "It matters for"], "rows": rows}]})


def _listed(said: Sequence[str]) -> str:
    return " and ".join([", ".join(said[:-1]), said[-1]] if len(said) > 1 else said)


def _international(report: Report, basis: Basis, given: Sequence[Mapping[str, Any]]) -> None:
    """Each finding rests on that institution's own document, or on a statement or a passage that names it; code writes the
    name before one that does not say whose it is."""
    kept = []
    for e in given:
        known, own = [basis.statements[i] for i in e["rests_on"] if i in basis.statements], INSTITUTIONS[e["by"]]
        is_theirs = any(institution(basis.documents[q["document"]].address) == e["by"] for s in known for q in s["quotes"]) or any(
            own.search(x) for x in [*(s["text"] for s in known), *claims.passages(known)])
        text = e["text"] if own.search(e["text"]) else f"{e['by'][0].upper()}{e['by'][1:]}: {e['text']}"
        if _kept(report, basis, [text], e["rests_on"], extra=[] if is_theirs else [check.BASIS]):
            kept.append({**e, "text": _marked(report, basis, text, e["rests_on"])})
    report.international = tuple(name for name in INSTITUTIONS if any(e["by"] == name for e in kept))
    if kept:
        report.sections.append({"heading": INTERNATIONAL_HEADING.format(_listed(report.international)),
                                "blocks": [{"kind": "text", "sentences": [{"text": e["text"], "rests_on": e["rests_on"]} for e in kept]}]})


def _in_latin_letters(report: Report) -> Report:
    """What stays is written in Latin letters: a text whose letters cannot be was left out before."""
    def fits(value: str, most: int) -> str:
        return said if len(said := latin.shown(value)) <= most else value  # a letter may become three

    def entry(e: Mapping[str, Any]) -> dict[str, Any]:
        return {name: fits(value, MOST_SENTENCE if name == "text" else MOST_CELL) if isinstance(value, str) else [fits(cell, MOST_CELL) for cell in value] if name == "cells" else value
                for name, value in e.items()}

    def block(b: Mapping[str, Any]) -> dict[str, Any]:
        if b["kind"] == "text":
            return {**b, "sentences": [entry(e) for e in b["sentences"]]}
        return {**b, "columns": [latin.shown(c) for c in b["columns"]], "rows": [entry(e) for e in b["rows"]]}

    report.in_short, report.glance = [entry(e) for e in report.in_short], [entry(e) for e in report.glance]
    report.sections = [{"heading": latin.shown(section["heading"]), "blocks": [block(b) for b in section["blocks"]]} for section in report.sections]
    return report


# ── what is not covered ────────────────────────────────────────────────────────────────────────────────────────────
def _behind(report: Report) -> dict[str, list[str]]:
    """Each body or tool the report names → what of "who creates, owns and supervises it" no statement of the report tells.
    Only one the editor or the lead researcher listed as the country's own: a name in the text alone may be any body's."""
    known, entries = {s["id"]: s for s in report.settled.statements}, _all_entries(report)
    text = t.flat(t.fold(" . ".join(x for e in entries for x in _said_in(e))))
    used = {i for e in entries for i in e["rests_on"] if i in known}
    answered = {s["question"] for s in report.settled.statements}
    found: dict[str, list[str]] = {}
    seen: set[str] = set()  # the names and abbreviations of the bodies so far

    def add(name: str, missing: list[str]) -> None:
        whole, short = _called(name)
        same = {x.casefold() for x in (whole, *short)}
        is_named = re.search(rf"(?<!\w){re.escape(t.flat(t.fold(whole)))}(?!\w)", text, re.IGNORECASE) or any(re.search(rf"\b{re.escape(x)}\b", text) for x in short)
        if whole and t.is_plain(whole) and is_named and not same & seen and not any(own.search(name) for own in INSTITUTIONS.values()):
            seen.update(same)
            found[whole] = missing

    for b in report.bodies:
        add(b["name"], [what for what in plan.TELLS if not any(i in used and names_body(known[i], b["name"]) for i in b[what])])
    for q in report.questions:
        if q["body"]:  # the lead researcher's: what an answer to code's question tells, only the editor could say
            add(q["body"], [] if q["id"] in answered else [what for what in plan.TELLS if f"who {what} it" in q["question"]])
    return {name: missing for name, missing in found.items() if missing}


def not_covered(report: Report, record: check.Record) -> str | None:
    """The one line at the report's end: the questions without an answer, the main ones first, with the figure that was sought,
    also where statements speak about it and only the figure of today is missing; the main ones of which nothing is shown;
    the institutions whose findings are missing; and what is not known of the bodies the report names. What no session was
    asked is told as not asked, never as looked for."""
    named, unanswered = {s["question"] for s in report.settled.statements}, {q["id"] for q in report.unanswered()}
    unshown, figure_unshown = report.unshown(), report.without_its_figure()
    undated = {s["question"] for s in report.settled.statements if s["figure"] and s["figure"]["applies"] == "now"}

    def title(q: Mapping[str, Any]) -> str:
        more = [*([] if not q["figure"] or q["id"] not in unanswered else ["the date of the figure found"] if q["id"] in undated else
                  [f"no figure of today with its date was confirmed: {q['figure']}"] if q["id"] in named else [f"the figure sought, with its date: {q['figure']}"]),
                *([f"{FIGURE_NOT_SHOWN}: {q['figure']}"] if q["id"] in figure_unshown else []), *([NOTHING_SHOWN] if q["id"] in unshown else []), *([] if q["id"] in report.asked else ["not asked"])]
        return q["title"] + (f" ({'; '.join(more)})" if more else "")

    def is_asked(name: str) -> bool:
        return any(q["body"] and _called(q["body"])[0].casefold() == name.casefold() and q["id"] in report.asked for q in report.questions)

    behind = _behind(report)
    listed = sorted((q for q in report.questions if q["id"] in unanswered | unshown | figure_unshown), key=lambda q: (not q["main"], q["id"] not in unanswered))
    missing = [title(q) for q in listed if not q["body"] or _called(q["body"])[0] not in behind]
    refused = {institution(address) for address in record.refused}
    known = {s["id"]: s for s in report.settled.statements}
    told = {institution(record.documents[q["document"]].address) for e in _all_entries(report) for i in e["rests_on"] if i in known for q in known[i]["quotes"]}
    without = [name for name in INSTITUTIONS if name not in report.international and name not in told]
    if without:
        closed = _listed([name for name in without if name in refused])
        instead = "no page read of the country's own authorities tells it" if any(
            q["title"].startswith(plan.FINDINGS) and q["id"] in report.asked for q in report.questions) else "the country's own authorities' pages were not asked for it"
        missing.append(f"what {_listed(without)} found" + (f" (the site of {closed} could not be read, and {instead})" if closed else ""))
    lines = [*missing, *(f"{name}: {', '.join(f'who {what} it' for what in whats)}" + ("" if is_asked(name) else " (no question of its own was asked)") for name, whats in behind.items())]
    lines = [_in_latin(x) for x in lines]
    kept: list[str] = []
    for n, line in enumerate(lines):
        if len("; ".join([*kept, line])) > MOST_NOT_COVERED:
            kept.append(f"and {len(lines) - n} more")
            break
        kept.append(line)
    return f"Not covered: {'; '.join(kept)}." if kept else None


def _not_covered_or_so(report: Report, record: check.Record) -> str | None:
    """The same; a fault of ours costs this list and not the report, which says so."""
    try:
        return not_covered(report, record)
    except check.FAULTS:
        report.rules[check.CHECK_STOPPED] += 1
        return NO_LIST


# ── from the answers to the report ─────────────────────────────────────────────────────────────────────────────────
def basis_of(found: findings.Found, settled: doubts.Settled, made: plan.Plan, record: check.Record, request: Mapping[str, Any]) -> Basis:
    asked = [request["country"], *(request.get(name) or "" for name in ("topic", "own_topic", "focus")), made.official_language,
             f"{request['country']}n"]  # Georgia and Georgian; where it fits no country it is no word
    # The plan's own words are not here: the model that wrote it had seen outside text (security review of 2026-12-28, S5)
    return Basis({s["id"]: s for s in settled.reviewed()}, found.sources, record.documents, _words(asked))


def judged(answers: Mapping[str, Any], given: Mapping[str, Sequence[str]], made: plan.Plan, record: check.Record, request: Mapping[str, Any],
           queries: Mapping[str, Sequence[str]], at_limit: bool = False) -> Report:
    """The whole way: the check of the statements, the review, the editor's text."""
    found = findings.final(answers, record, given, made.questions, queries, request["country"])
    settled = doubts.settle(found.statements, [q["id"] for q in made.questions], answers)
    findings.count_the_main_questions(settled.statements, made.questions, found, given, queries, request["country"])
    findings.hold_a_statement(settled.statements, found)  # a doubt may have taken the last one
    asked = frozenset(q for ids in given.values() for q in ids)
    return written(Report(found, settled, made.questions, asked=asked, at_limit=at_limit, language=request["language"]), answers.get(roles.EDITOR), basis_of(found, settled, made, record, request))


# ── the stored body ────────────────────────────────────────────────────────────────────────────────────────────────
def is_readable(title: str | None) -> bool:
    """A title a person would write: words, no address and no file's name."""
    return bool(title) and t.is_plain(title) and not _FILE_NAME.search(title) and sum(c.isalpha() for c in title) >= 4  # type: ignore[arg-type]


def _title(document: check.Document, said: Mapping[str, Any]) -> str:
    for title in (said.get("title"), document.title):
        if is_readable(title) and latin.is_latin(said_so := latin.written(" ".join(str(title).split()))):
            return said_so
    return f"{hosts.body(fetch.host(fetch.plain(document.address))) or PUBLISHERS[document.label]}: document"


def _said_in(entry: Mapping[str, Any]) -> list[str]:
    return [x for x in (entry.get("text"), entry.get("answer"), *entry.get("cells", ())) if x]


def _date(said: str | None) -> str | None:
    written = latin.written(said) if said else None
    return written if written and latin.is_latin(written) else None


def _all_entries(report: Report) -> list[dict[str, Any]]:
    """Every sentence, line and row in the order a reader meets it."""
    return [*_text_entries(report), *(entry for q in report.plain for entry in q["statements"])]


def _text_entries(report: Report) -> list[dict[str, Any]]:
    """Those of the text, without the lists of statements."""
    return [*report.in_short, *report.glance, *(entry for section in report.sections for b in section["blocks"] for entry in b.get("sentences") or b["rows"])]


def _is_unsaid_press(entry: Mapping[str, Any], known: Mapping[str, Mapping[str, Any]]) -> bool:
    """It rests on the press alone, and its words do not say so."""
    return all(known[i]["press"] for i in entry["rests_on"]) and not any(_SAYS_PRESS.search(x) for x in _said_in(entry))


def words(report: Report) -> int:
    """Of the text: a list of statements is not what the task asks the editor for."""
    said = [x for entry in _text_entries(report) for x in _said_in(entry)]
    return sum(map(t.words, [*said, *(section["heading"] for section in report.sections)]))


def body(report: Report, record: check.Record, made: plan.Plan, given: Mapping[str, Sequence[str]], queries: Mapping[str, Sequence[str]],
         usage: Mapping[str, Mapping[str, Any]], country: str) -> dict[str, Any]:
    """The body, form 2: the page's part first, then `record`, which the page is never sent."""
    known = {s["id"]: s for s in report.settled.statements}
    numbers: dict[int, int] = {}  # document → its number in the text, by first appearance

    def cited(entry: Mapping[str, Any]) -> dict[str, Any]:
        documents = dict.fromkeys(q["document"] for i in entry["rests_on"] for q in known[i]["quotes"])
        entry = {name: value for name, value in entry.items() if name != "by_code"}
        return {**entry, "cites": sorted(numbers.setdefault(n, len(numbers) + 1) for n in documents), **({"press_only": True} if _is_unsaid_press(entry, known) else {})}

    in_short, glance = [cited(s) for s in report.in_short], [cited(line) for line in report.glance]
    sections = [{"heading": section["heading"], "blocks": [
        {**b, **({"sentences": [cited(s) for s in b["sentences"]]} if b["kind"] == "text" else {"rows": [cited(r) for r in b["rows"]]})}
        for b in section["blocks"]]} for section in report.sections]
    plain = [{**q, "statements": [cited(s) for s in q["statements"]]} for q in report.plain]
    used = dict.fromkeys(i for entry in _all_entries(report) for i in entry["rests_on"])
    evidence = {i: [{"source": numbers[q["document"]], "article": known[i]["article"] if q["in_article"] else None, "text": q["text"], "translation": q["translation"]}
                    for q in known[i]["quotes"]] for i in used}
    sources = []
    for document, n in numbers.items():
        d, said = record.documents[document], report.found.sources.get(document) or {}
        sources.append({"n": n, "title": _title(d, said), "publisher": PUBLISHERS[d.label], "date": _date(said.get("date")), "address": d.address})
    left = gaps.after(made.questions, report.found.statements, [gaps.Session(ids, report.found.named[session], queries.get(session, ()))
                                                                for session, ids in given.items()], country)
    return {
        "form": 2, "mode": "overview", "language": "en", "in_short": in_short, "glance": glance, "sections": sections, **({"plain": plain} if plain else {}), "evidence": evidence,
        "sources": sources, "partial": standing(report).stored(), "not_covered": _not_covered_or_so(report, record),
        "record": {
            "counts": counts(report, record, given, queries, usage, [gap.question for gap in left]), "plan": made.kept(),
            "statements": report.settled.statements, "left_out": report.found.left_out, "doubts": report.settled.doubts,
            "refused": list(record.refused), "unreadable": list(record.unreadable), "not_found": report.found.not_found,
            "sessions": sessions(record, given, queries, usage)},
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
    known = {s["id"]: s for s in report.settled.statements}
    unsaid = Counter({PRESS: n} if (n := sum(_is_unsaid_press(e, known) for e in _text_entries(report))) else {})  # marked, not left out
    return {
        "documents": len(record.documents), "characters": sum(s["characters"] for s in each), "searches": sum(s["searches"] for s in each),
        "questions": len(report.questions), "questions_answered": len(report.questions) - len(unanswered),
        "main_questions": sum(q["main"] for q in report.questions), "main_questions_answered": sum(q["main"] for q in report.questions) - sum(q["main"] for q in unanswered),
        "questions_open_without_three_searches": len(still_open),
        "statements": report.found.total, "statements_left_out": report.found.failed, "fields_not_established": report.found.fields,
        "sessions_without_an_answer": sum(named is None for named in report.found.named.values()),
        "not_reviewed": sum(bool(s.get("not_reviewed")) for s in report.settled.statements), "doubted": len(report.settled.doubts), "lost_to_doubts": report.settled.lost(),
        "operations_ignored": report.settled.ignored, "sentences": report.given, "sentences_left_out": report.out, "headings_replaced": report.headings, "statements_listed": sum(len(q["statements"]) for q in report.plain),
        "words": words(report), "seconds": round(sum(s["ms"] or 0 for s in each) / 1000), "usd": round(sum(s["usd"] or 0 for s in each), 2),
        "sessions_without_a_price": sum(s["usd"] is None for s in each),
        "rules": dict(sorted((report.found.rules + report.rules + unsaid).items())),
    }


def counted(body_: Mapping[str, Any]) -> list[str]:
    """The same for the run's public log: fixed words and numbers only."""
    found = body_["record"]["counts"]
    # Not the page's count (Standing), which is of what a reader finds: two counts, two names
    names = {"main_questions_answered": "main questions with a confirmed answer"}
    lines = [f"{names.get(name, name.replace('_', ' '))}: {value}" for name, value in found.items() if name != "rules"]
    lines += [f"short text {'yes' if len(body_['in_short']) < LEAST_ASKED[0] or len(body_['sections']) < LEAST_ASKED[1] else 'no'}"]
    lines += [f"rule broken, {rule}: {count}" for rule, count in found["rules"].items() if rule in form.RULES]
    return lines + [f"{s['session']}: " + ", ".join(f"{name} {s[name]}" for name in ("questions", "documents", "characters", "searches", "usd", "turns"))
                    for s in body_["record"]["sessions"]]
