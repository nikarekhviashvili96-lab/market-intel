"""The Weekly letter's rules in the guard (SPEC-0020 REQ-2005, REQ-2007), on ingest/newsletter_guard.py: `Weekly` is the
kind's plug-in, and `judge` its own wrapper, because the Weekly sorts faults into three groups, not two.

- Hard faults refuse the issue at once: every rule not named below.
- `ONCE` gives the writer one retry and then refuses: the two word lists, a missing part, no "What is practical".
- `FORMAT` gives the writer one retry and is then a warning.

An AI item is checked by the shared per-item rules against its own post. A paragraph of "The week in the markets" goes
through the same text rules against the week's facts and the title of the one source it cites.
"""

from __future__ import annotations

import datetime as dt
import json
import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any, Literal, TypedDict

from ingest import newsletter_guard, weekly_terms
from ingest.digest_facts import SERIES
from ingest.digest_guard import CONNECTORS, DOUBLE_SIGN, JARGON, OUTSIDE
from ingest.newsletter_guard import (FORMAT_RULES, MAX_LIST, NUMBER, IssueVerdict, Judgement, Written, WrittenItem, _blank,
                                     _check_text, _dates, _same_units, _shown, _Source, _to_keep, one_line, public_lines,
                                     tokens, write_feedback)
from ingest.newsletter_regulatory import _fits, _is_short, _sentences_in
from ingest.newsletter_sources import Reading
from ingest.weekly_candidates import Cause, Post
from ingest.weekly_facts import is_own_dates

__all__ = ["Answer", "Judgement", "Weekly", "WeeklyVerdict", "judge", "public_lines", "write_feedback"]

MAX_WORDS = 750
MAX_ITEMS = 4
ITEM_SENTENCES = (1, 3)  # after the opening sentence
PRACTICAL = "what is practical"
FORMAT = (FORMAT_RULES - {"why it matters"}) | {"length", "double sign", "jargon"}
NOT_A_WEEK = "not a week"  # only in a letter over the owner's own dates
ONCE = frozenset({"money", "advice", "missing part", PRACTICAL, NOT_A_WEEK})
ABOUT_THE_PORTFOLIO = "the writer wrote about the portfolio"  # the whole stored reason: it must not quote the answer

_LISTS = json.loads(Path(__file__).with_name("weekly_words.json").read_text(encoding="utf-8"))


def _either(entries: Iterable[str]) -> str:
    return f"(?:{'|'.join(entries)})"


# A currency's code can be glued to its figure ("EUR2.3bn"), so only a letter beside a money word makes it another word.
_MONEY = re.compile(rf"[{re.escape(_LISTS['money_signs'])}]|(?<![^\W\d_]){_either(_LISTS['money'])}(?![^\W\d_])"
                    rf"|{_LISTS['money_amount']}(?!\w)", re.IGNORECASE)
_ADVICE = re.compile(rf"(?<!\w){_either(_LISTS['advice'])}(?!\w)", re.IGNORECASE)
_PORTFOLIO = re.compile(r"\b(?:your\s+(?:\w+\s+){0,2}(?:portfolio|holdings?|benchmark)|the\s+portfolio)\b", re.IGNORECASE)


# ── the writer's answer ────────────────────────────────────────────────────────────────────────────────────────────
class Paragraph(TypedDict):
    text: str
    cause_id: str | None  # the one source it cites


class _Practical(TypedDict, total=False):
    what_is_practical: str  # a missing one is a fault with one retry, not a broken shape


class AiItem(_Practical):
    item: str  # the post's id, as given to the writer
    opening: str  # one sentence, shown bold
    text: str  # 1 to 3 sentences
    rests_on: Literal["page", "document"]
    link: str


class Answer(TypedDict):
    market: list[Paragraph]
    ai: list[AiItem]


@dataclass(frozen=True)
class WeeklyIssue(Written):
    market: tuple[Paragraph, ...]
    ai: tuple[AiItem, ...]


class WeeklyVerdict(IssueVerdict):
    @property
    def rejects(self) -> bool:
        return any(rule not in FORMAT | ONCE for rule in self.rules)


@dataclass(frozen=True)
class _Given:
    """What a paragraph may say, in the form the shared text rules read a source."""

    published_at: dt.datetime


# The fields of the facts that hold a figure, and those that hold a day: the 18 of "December 18" is no figure.
_VALUES = frozenset({"text", "abs_text", "level_text", "value_text", "previous_text", "change_text"})
_DAYS = frozenset({"date", "date_text", "period", "lowest_since_text", "highest_since_text"})


def _texts(value: Any, fields: frozenset[str], name: str = "") -> list[str]:
    """The facts' texts that stand in one of the fields."""
    if isinstance(value, dict):
        return [t for key, v in value.items() for t in _texts(v, fields, key)]
    if isinstance(value, list):
        return [t for v in value for t in _texts(v, fields, name)]
    return [value] if isinstance(value, str) and name in fields else []


# What may not follow a name or a day: there its last digits would be a figure of their own ("S&P 500%")
_NO_UNIT = r"(?![\w%]|[.,]\d|\s?(?:%|bps?\b))"
# Of the verbs only the past forms: "10-year drops" can be a claim about ten years
_AFTER_A_MATURITY = (r"(?=\s(?:(?:US|government)\s){0,2}(?:Treasur(?:y|ies)|yields?|notes?|bonds?|rates?|spread|both|rose|fell"
                     r"|gained|lost|added|climbed|slipped|jumped|dropped|declined|eased|edged|moved|ended|closed|finished"
                     r"|stood|was|is)\b)")


def _names(facts: Mapping[str, Any]) -> re.Pattern[str]:
    """The names of the week's series that hold a digit: whole, or without their brackets ("S&P 500 (SPY)", "S&P 500");
    of a yield also its maturity beside a word of its kind ("the 10-year yield"), of the spread also "2s10s"."""
    names = [_shown(s["name"]) for s in (*facts["series"], *facts["releases"])]
    whole = {form for name in names for form in (name, re.sub(r"\s*\([^()]*\)$", "", name)) if re.search(r"\d", form)}
    whole |= {pair for name in names for pair in re.findall(r"\b\d+s\d+s\b", name)}
    spelled = [re.sub(r"\\?[ −-]", "[ −–-]", re.escape(form)) for form in sorted(whole, key=len, reverse=True)]
    rules = [rf"(?<![\w.,]){_either(spelled)}{_NO_UNIT}"] if spelled else []
    if years := {re.escape(y) for name in names for y in re.findall(r"(\d+\+?)[ -]Year", name, re.IGNORECASE)}:
        one = _either(sorted(years))
        rules.append(rf"(?<![\w.,+-])(?:{one}(?:[ -]year|-)(?:,? (?:and|or|to) |, ))*{one}[ -]year{_AFTER_A_MATURITY}")
    return re.compile("|".join(rules) or r"(?!)", re.IGNORECASE)


def _range(friday: dt.date) -> re.Pattern[str]:
    """The week's own days, said as the week: "the week of December 12 to 18". Neither day is known by itself."""
    first = friday - dt.timedelta(days=6)
    month = "" if first.month != friday.month else "?"
    return re.compile(
        rf"\bweek\s(?:(?:of|from|between)\s)?\(?{first:%B} {first.day}(?:,? {first.year})?"
        rf"\s?(?:to|through|until|and|[–—-])\s?(?:{friday:%B} ){month}{friday.day}(?:,? {friday.year})?{_NO_UNIT}"
        rf"(?!{_POINTS.pattern})", re.IGNORECASE)


def _own_range(first: dt.date, last: dt.date) -> re.Pattern[str]:
    """The owner's own first and last day, said together: "from December 3 to 18". Neither day is known by itself."""
    month = "" if first.month != last.month else "?"
    return re.compile(
        rf"\b(?:(?:of|from|between)\s)?\(?{first:%B} {first.day}(?:,? {first.year})?"
        rf"\s?(?:to|through|until|and|[–—-])\s?(?:{last:%B} ){month}{last.day}(?:,? {last.year})?{_NO_UNIT}"
        rf"(?!{_POINTS.pattern})", re.IGNORECASE)


# What a letter over the owner's own dates may not call its period; a company's own "one-week trial" is no such word
_WEEK_IN_MARKET = re.compile(r"\bweek\b", re.IGNORECASE)
_WEEK_IN_AI = re.compile(r"\b(?:this|the)\s+week\b", re.IGNORECASE)

_POINTS = re.compile(r"[\s-]?(?:(?:full|whole|index|volatility)\s)?points?\b", re.IGNORECASE)


def _in_points(text: str) -> list[str]:
    """The digits of every figure that counts points; "percentage points" and "basis points" are other units."""
    text = _same_units(_shown(text))
    text = _blank(text, (m.span() for m, _ in _dates(text)))
    return [tokens(m[0])[0].digits for m in NUMBER.finditer(text) if _POINTS.match(text, m.end())]


_SPAN = re.compile(r"(?<![\w.,])(\d[\d.,]*)[\s–—-](year|month|week|day)s?\b", re.IGNORECASE)


def _spans(text: str) -> list[tuple[str, str]]:
    """Every span of time with a digit ("10-year", "2 days"), in a text whose series' names are taken out."""
    text = _shown(text)
    text = _blank(text, (m.span() for m, _ in _dates(text)))
    return [(m[1], m[2].lower()) for m in _SPAN.finditer(text)]


class _Week(_Source):
    """What one paragraph may say. The title's own names are no figures either."""

    def __init__(self, day: _Given, values: str, days: str, title: str, names: re.Pattern[str], written: str) -> None:
        super().__init__(Reading(day, (), values, names.sub("name", _shown(title))))  # type: ignore[arg-type,type-var]
        as_said = _Source(Reading(day, (), days, title))  # type: ignore[arg-type,type-var]
        self._days = as_said._days
        self._copies = as_said.copied(_same_units(_shown(written)))  # of the text as written: a name counts as its words

    def copied(self, text: str) -> bool:
        return self._copies


def _strings(value: Any) -> list[str]:
    """Every text of an answer, whatever its shape."""
    if isinstance(value, dict):
        return [t for v in value.values() for t in _strings(v)]
    if isinstance(value, list):
        return [t for v in value for t in _strings(v)]
    return [value] if isinstance(value, str) else []


class Weekly:
    """The plug-in for ingest.newsletter_guard.check: one week's facts and the causes the writer was given."""

    def __init__(self, facts: Mapping[str, Any], causes: Iterable[Cause]) -> None:
        self._has_market = bool(facts["series"])
        # the day of the newest stored value, not the week's Friday: on a holiday nothing closed on it. Without a series
        # there is no market part to check.
        self._is_own = is_own_dates(facts)
        newest = max((s["date"] for s in facts["series"]), default=facts["to" if self._is_own else "week"])
        self._last_day = _Given(dt.datetime.combine(dt.date.fromisoformat(newest), dt.time(), dt.UTC))
        given = [facts["series"], facts["releases"]]
        # with a sign between them that joins nothing: "2026-12-11" next to "December 15" would be read as more days
        self._values, self._days = (" ; ".join(_texts(given, fields)) for fields in (_VALUES, _DAYS))
        self._names = _names(facts)
        self._range = (_own_range(*(dt.date.fromisoformat(facts[end]) for end in ("from", "to"))) if self._is_own
                       else _range(dt.date.fromisoformat(facts["week"])))
        # the one move that is told in points
        self._points = {t.digits for s in facts["series"] if SERIES.get(s["id"]) == "pts" 
                        for t in tokens(s["move" if self._is_own else "week"]["text"])}
        self._counts = re.findall(r"\d[\d.,]*k\b", self._values)  # "+119k" of payrolls is a figure of the facts, no money
        self._causes = {c.id: c for c in causes}
        self._releases = {r["cite"] for r in facts["releases"]}

    # ── the shape ──
    def parse(self, v: IssueVerdict, answer: Any) -> WeeklyIssue | None:
        # first of all, and in any shape: nothing else is checked then, so that nothing of it is quoted or kept
        if any(_PORTFOLIO.search(_shown(t)) for t in _strings(answer)):
            v.fail("portfolio", ABOUT_THE_PORTFOLIO)
            return None
        if not _fits(v, "the answer", answer, Answer):
            return None
        for name in Answer.__annotations__:
            if not isinstance(answer[name], list) or len(answer[name]) > MAX_LIST:
                v.fail("shape", f"{name}: must be a list of at most {MAX_LIST}")
        if v.rejects:
            return None
        for n, value in enumerate(answer["market"], 1):
            if _fits(v, f"paragraph {n}", value, Paragraph):
                _plain(v, f"paragraph {n}", value, "text")
                if value["cause_id"] is not None and not _is_short(value["cause_id"]):
                    v.fail("shape", f"paragraph {n}: cause_id must be an id or null")
        items = [self._item(v, f"item {n}", value) for n, value in enumerate(answer["ai"], 1)]
        if v.rejects:
            return None
        return WeeklyIssue(items=tuple(i for i in items if i), in_short=(), market=tuple(answer["market"]),
                           ai=tuple(answer["ai"]))

    @staticmethod
    def _item(v: IssueVerdict, where: str, value: Any) -> WrittenItem | None:
        if not _fits(v, where, value, AiItem):
            return None
        _plain(v, where, value, "opening", "text")
        for name in ("item", "rests_on", "link"):
            if not _is_short(value[name]):
                v.fail("shape", f"{where}: {name} must be a short text")
        practical = value.get("what_is_practical")
        if isinstance(practical, str) and not practical.strip():
            practical = None
        if practical is not None:
            _plain(v, where, value, "what_is_practical")
        return None if v.rejects else WrittenItem(where, value["item"], value["rests_on"], value["link"],
                                                  f"{value['opening']} {value['text']}", practical)

    # ── the rules ──
    def check(self, v: IssueVerdict, issue: WeeklyIssue, sources: Mapping[str, Reading[Post]]) -> None:
        if len(issue.ai) > MAX_ITEMS:
            v.fail("size", f"{len(issue.ai)} AI items, more than {MAX_ITEMS}")
        if issue.market and not self._has_market:
            v.fail("size", "a market part, for a week without its facts")
        for name, written, material in (("market", issue.market, self._has_market), ("ai", issue.ai, bool(sources))):
            if material and not written:
                v.fail("missing part", f"{name}: is empty, and there is material for it")
        for n, p in enumerate(issue.market, 1):
            self._paragraph(v, f"paragraph {n}", p)
        for n, i in enumerate(issue.ai, 1):
            where = f"item {n}"
            if i["item"] in sources and not _may_be_an_item(sources[i["item"]].candidate):
                v.fail("candidates", f"{where}: is not a post of a company whose terms allow it")
            _count_sentences(v, f"{where}, opening", i["opening"], 1, 1)
            _count_sentences(v, where, i["text"], *ITEM_SENTENCES)
            for text in (i["opening"], i["text"], i.get("what_is_practical") or ""):
                self._style(v, where, text)
                self._no_week(v, where, text, _WEEK_IN_AI)
        words = sum(len(t.split()) for p in issue.market for t in [p["text"]]) + sum(
            len(t.split()) for i in issue.ai for t in (i["opening"], i["text"], i.get("what_is_practical") or ""))
        if words > MAX_WORDS:
            v.fail("length", f"{words} words, more than {MAX_WORDS}")
            v.counts.append(f"{words} words")

    def _paragraph(self, v: IssueVerdict, where: str, p: Paragraph) -> None:
        text, cited = p["text"], p["cause_id"]
        cause = self._causes.get(cited) if cited else None
        if cited is None:
            if m := CONNECTORS.search(_shown(text)) or OUTSIDE.search(_shown(text)):
                v.fail("cause", f"{where}: explains a move ({m[0]!r}) without citing a source")
        elif cause is None and cited not in self._releases:
            v.fail("cause", f"{where}: {cited!r} is no source of the week")
        if cause and cause.kind == "news":
            if not re.search(rf"(?<!\w){re.escape(_shown(cause.publisher))}(?!\w)", _shown(text), re.IGNORECASE):
                v.fail("cause", f"{where}: cites a headline and does not name its publisher")
            if "." in cause.publisher:  # "Investing.com" is a name here, no address
                text = text.replace(cause.publisher, "the publisher")
        title = cause.title if cause else ""
        plain = self._range.sub("period" if self._is_own else "week", self._names.sub("name", _shown(text)))
        _check_text(v, where, plain, _Week(self._last_day, self._values, self._days, title, self._names, text))
        for digits in _in_points(plain):
            if digits not in self._points and digits not in _in_points(title):
                v.fail("numbers", f"{where}: {digits} points is no figure in points of the facts or of the cited title")
        # by itself, for the 10 of "a 10-year high" may be the 10 of a move of 10 bp
        of_the_title = _spans(self._names.sub("name", _shown(title)))
        for span in _spans(plain):
            if span not in of_the_title:
                v.fail("numbers", f"{where}: '{span[0]}-{span[1]}' is no series' name and not in the cited title")
        if found := self.money(text):
            v.fail("money", f"{where}: {found!r} — no amount of money in the market part")
        self._style(v, where, text)
        self._no_week(v, where, text, _WEEK_IN_MARKET)

    def _no_week(self, v: IssueVerdict, where: str, text: str, pattern: re.Pattern[str]) -> None:
        if self._is_own and (m := pattern.search(_shown(text))):
            v.fail(NOT_A_WEEK, f"{where}: {m[0]!r} — the letter is about the dates the reader chose, not about a week")

    def money(self, text: str) -> str | None:
        """The first amount or word of the money list; a count the facts write themselves is none."""
        text = _same_units(_shown(text))
        for count in self._counts:
            text = re.sub(rf"(?<![\d.,]){re.escape(count)}(?!\w)", "#", text)
        m = _MONEY.search(text)
        return m[0] if m else None

    @staticmethod
    def _style(v: IssueVerdict, where: str, text: str) -> None:
        for rule, pattern, why in (("advice", _ADVICE, "no advice to buy or sell"),
                                   ("double sign", DOUBLE_SIGN, "a direction word and a sign say it twice"),
                                   ("jargon", JARGON, "say it in plain words")):
            if m := pattern.search(_shown(text)):
                v.fail(rule, f"{where}: {m[0]!r} — {why}")


def _plain(v: IssueVerdict, where: str, value: Mapping[str, Any], *names: str) -> None:
    for name in names:
        if not one_line(value[name]):
            v.fail("shape", f"{where}: {name} must be a text of plain characters on one line")


def _count_sentences(v: IssueVerdict, where: str, text: str, least: int, most: int) -> None:
    found = _sentences_in(text)
    if not least <= found <= most:
        v.fail("sentences", f"{where}: {found} sentence(s), must be {least} to {most}")
        v.counts.append(f"{where}: {found} sentence(s)")


def _may_be_an_item(post: Post) -> bool:
    return post.added_by_you or post.source_id in weekly_terms.COMPANIES and weekly_terms.may_give_to_writer(post.source_id)


# A product's name with a dot in it, alone and no part of an address. Its last part is one of a fixed few that are
# endings of files and no endings of web addresses; ".ai", ".py" or ".zip" are both, so they stay addresses.
_DOTTED = re.compile(r"(?<![\w./:@\\-])([A-Za-z][\w-]*)\.(js|ts|jl|cpp|hpp|json|yaml|toml|csv|ipynb|onnx|gguf|ggml)"
                     r"(?![\w/:@\\-]|\.\w)", re.IGNORECASE)


def _without_dots(answer: Any, sources: Mapping[str, Reading[Post]]) -> tuple[Any, Mapping[str, Reading[Post]]]:
    """A copy for the shared rules, which take "llama.cpp" for a web address: in an AI item and in its own post, a dotted
    name of that post is written with a hyphen. The answer that is kept is the writer's."""
    names = {id_: {m[0].lower() for t in (r.page_text, r.document_text) for m in _DOTTED.finditer(t or "")}
             for id_, r in sources.items()}

    def plain(text: Any, id_: Any) -> Any:
        if not isinstance(text, str) or not isinstance(id_, str):
            return text
        return _DOTTED.sub(lambda m: f"{m[1]}-{m[2]}" if m[0].lower() in names.get(id_, ()) else m[0], text)

    if isinstance(answer, dict) and isinstance(answer.get("ai"), list):
        answer = {**answer, "ai": [
            {k: plain(t, i.get("item")) if k in ("opening", "text", "what_is_practical") else t for k, t in i.items()}
            if isinstance(i, dict) else i for i in answer["ai"]]}
    return answer, {id_: replace(r, page_text=plain(r.page_text, id_), document_text=plain(r.document_text, id_))
                    for id_, r in sources.items()}


# ── one run ────────────────────────────────────────────────────────────────────────────────────────────────────────
def _checked(answer: Any, sources: Mapping[str, Reading[Post]], kind: Weekly) -> WeeklyVerdict:
    """The verdict in the Weekly's groups; a fault of the guard itself is a refusal, for then nothing was checked."""
    try:
        shared = newsletter_guard.check(*_without_dots(answer, sources), kind)
    except Exception as exc:  # noqa: BLE001 — its message could hold a word of a source, so only its kind is kept
        shared = IssueVerdict()
        shared.fail("guard fault", type(exc).__name__)
    # the shared rules call an item's last line "why it matters"
    problems, rules, counts = ([t.replace("why it matters", PRACTICAL) for t in texts]
                               for texts in (shared.problems, shared.rules, shared.counts))
    return WeeklyVerdict(problems, rules, counts)


def judge(answers: Sequence[Any], sources: Mapping[str, Reading[Post]], kind: Weekly) -> Judgement:
    """`answers`: the writer's first answer, and the second one if the first got the retry; then the second counts."""
    if len(answers) not in (1, 2):
        raise ValueError("a run has one answer of the writer, or two")
    answer, verdict = answers[0], _checked(answers[0], sources, kind)
    if verdict.problems and not verdict.rejects:
        if len(answers) == 1:
            return Judgement("retry", answer, verdict)
        answer, verdict = answers[1], _checked(answers[1], sources, kind)
    if verdict.rejects or ONCE.intersection(verdict.rules):
        return Judgement("refused", None if "portfolio" in verdict.rules else _to_keep(answer), verdict)
    return Judgement("good", answer, verdict)
