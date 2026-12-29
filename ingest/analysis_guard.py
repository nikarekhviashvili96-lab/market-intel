"""SPEC-0018 REQ-1811, REQ-1813 (PLAN-0014 T4): the guard of the country analysis "What is happening".

The writer answers with a list of sentences, each marked figure, event, meaning or note, with the ids of the headlines
and figures it rests on. How a number and a date are read and compared, how Claude's answer file is read, the verdict,
the counts-only public lines and the feedback file are the Digest's and the newsletter's own, imported unchanged
(ADR-0110). The rules here do not rest on the writer's own label:

- a sentence that names no headline states no event, no cause, no outside policy or person, and holds no capitalised
  word that the facts do not explain;
- a number or a date is that of a figure or a headline the sentence itself names, with its unit and its sign;
- a movement ("fell", "is rising") is refused without a headline: the writer is given one value of each figure, so
  nothing it was given shows one;
- a forecast is said with the words "IMF forecast"; a figure with its period, and with its publisher where the facts ask
  for it (`say_source`: the page itself shows another publisher's figure); the sentence about the news is the fixed
  one the facts name, letter for letter.

Only a text without a fault is stored. A text whose sole faults are format faults gets one second attempt. A refused
text is stored nowhere (ADR-0114 decision 3), and the log says rule names and counts, never a word of it.

Known limits: a number written in words; an event worded without a listed word, verb or unfamiliar name; a named
headline that does not in fact say what the sentence says.

    python -m ingest.analysis_guard facts.json keep.json <execution file>... [--feedback FILE]
"""

from __future__ import annotations

import json
import os
import re
import sys
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from ingest.digest_guard import CONNECTORS, OUTSIDE
from ingest.newsletter_guard import (_SOURCES_DATE, Day, IssueVerdict, Token, _blank, _check_text, _dates, _figures,
                                     _same_units, _shown, _Source, one_line, public_lines, read_execution, sentences,
                                     tokens, write_feedback)

KINDS = ("figure", "event", "meaning", "note")
FIELDS = {"text", "kind", "item_ids", "figure_ids"}
MAX_SENTENCES = 30
MAX_IDS = 40  # in one list of one sentence: the facts hold at most 30 headlines and a page's figures
ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9:._-]{0,63}")  # the facts' own ids are a series' id, with a year, or "n" and digits
MAX_WORDS = 170
MIN_WORDS = 100
MIN_WORDS_LITTLE_NEWS = 60  # with fewer than three headlines the text "may be shorter" (REQ-1810)
FORMAT_RULES = frozenset({"length", "one sentence", "period", "source"})  # one second attempt; still there → refused

CAUSE = re.compile(
    r"\b(because|due to|owing to|thanks to|as a result|after|following|led to|leading to|leads to|caused|causing"
    r"|driven by|on the back of|in response to|prompted|helped by|hurt by)\b", re.IGNORECASE)
REPORTING = re.compile(
    r"\b(said|says|announced|approved|signed|launched|agreed|reported|decided|plans|will)\b", re.IGNORECASE)
RATE_MOVE = re.compile(r"\brate (?:cut|hike)s?\b", re.IGNORECASE)
MOVEMENT = re.compile(
    r"\b(rose|risen|fell|fallen|increased|decreased|declined|dropped|climbed|jumped|surged|soared|plunged|slipped|eased"
    r"|slowed|accelerated|weakened|strengthened|improved|worsened|deteriorated|recovered|doubled|tripled|halved"
    r"|picked up|cooled|(?:is|are|was|were|been) (?:cut|raised|lowered|hiked|kept|held|left unchanged)"
    r"|(?:is|are|was|were|been|keeps?|kept) (?:still |now |also )?(?:rising|falling|increasing|decreasing|declining"
    r"|dropping|climbing|easing|slowing|accelerating|weakening|strengthening|improving|worsening|cooling))\b",
    re.IGNORECASE)
IMF_FORECAST = re.compile(r"\bIMF forecasts?\b")

ALWAYS = frozenset("""IMF GDP CPI US January February March April May June July August September October November December
Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec""".split())
OPENERS = frozenset("""The This These That It Its In At On For With A An As By Over Both Together Overall Taken Compared
However Still Yet Meanwhile Higher Lower Stable Real Annual Monthly Headline Economic Inflation Growth Output Unemployment
Exchange Policy Prices Households Borrowers Lenders Banks""".split())
_WORD = re.compile(r"[^\W\d_]+")


class AnalysisVerdict(IssueVerdict):
    """The newsletter's verdict with this text's own format rules."""

    @property
    def rejects(self) -> bool:
        return any(rule not in FORMAT_RULES for rule in self.rules)


# ── what a sentence may say ────────────────────────────────────────────────────────────────────────────────────────
class _Given(_Source):
    """The numbers and dates of the figures and headlines one sentence names, for the newsletter's rules on a text."""

    def __init__(self, texts: Iterable[str]) -> None:  # no page was read here: the texts are the facts' own
        self._texts = [_same_units(_shown(t)) for t in texts]
        self._days: set[Day] = set()
        self._numbers: set[Token] = set()
        self._measures: dict[str, set[str]] = {}
        for text in self._texts:
            dates = list(_dates(text, _SOURCES_DATE))
            self._days.update(day for _, days in dates for day in days)
            for day in self._days:  # "in 2026" is part of "Nov 2026"
                if day.year:
                    self._add(Token("", str(day.year), ""), "")
            for _, token, measure in _figures(_blank(text, (m.span() for m, _ in dates))):
                self._add(token, measure)

    def _add(self, token: Token, measure: str) -> None:
        self._numbers.add(token)
        self._measures.setdefault(token.digits, set()).add(measure)

    def has_number(self, token: Token, measure: str) -> bool:
        """The Digest lets a sign be left out, for "fell 2.9%"; a level keeps its own."""
        signs = {known.sign == "-" for known in self._numbers if known.digits == token.digits}
        return (token.sign == "-") in signs and super().has_number(token, measure)

    def copied(self, text: str) -> bool:
        return False  # a headline is one line, linked and credited


def _figure_texts(figure: Mapping[str, Any]) -> list[str]:
    return [figure["value_text"], figure["period_text"], figure["name"], figure["title"], figure["units"]]


def _names(facts: Mapping[str, Any]) -> list[str]:
    """The names of the figures and of their sources, the longest first."""
    return sorted({f[key] for f in facts["figures"] for key in ("name", "title", "source")}, key=len, reverse=True)


def _publishers(facts: Mapping[str, Any]) -> set[str]:
    """The names a figure is to be said with: only where the page shows another publisher's figures."""
    return {f["say_source"] for f in facts["figures"] if "say_source" in f}


def _without_names(text: str, names: Iterable[str]) -> str:
    """The text without the names of figures and sources, also where a name's first word has an "'s"."""
    for name in names:
        first, _, rest = name.partition(" ")
        whole = rf"{re.escape(first)}(?:['’]s)?\s{re.escape(rest)}" if rest else re.escape(name)
        text = re.sub(rf"(?<!\w){whole}(?!\w)", " ", text)
    return text


def _without_attribution(text: str, publishers: Iterable[str]) -> str:
    """The text without "according to the Federal Reserve": there the publisher is named for its figure and does nothing."""
    for name in publishers:
        text = re.sub(rf"\b(?:according to|(?:figures?|data|estimates?) (?:of|from|by)) (?:the )?{re.escape(name)}(?!\w)", " ",
                      text, flags=re.IGNORECASE)
    return text


def _known_words(facts: Mapping[str, Any]) -> frozenset[str]:
    country = facts["country"]
    return ALWAYS | {w for text in (country["name"], *country["adjectives"], *_names(facts)) for w in _WORD.findall(text)}


# ── the rules ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _check_without_headline(v: AnalysisVerdict, where: str, text: str, facts: Mapping[str, Any]) -> None:
    """Rule (a): whatever the label says, a sentence that names no headline reports nothing from outside the figures."""
    publishers = _publishers(facts)
    # "Central Bank of Uzbekistan" as a source, not "the central bank"
    blanked = _without_names(_without_attribution(text, publishers), _names(facts))
    if m := RATE_MOVE.search(text) or OUTSIDE.search(blanked):
        v.fail("outside event", f"{where}: {m[0]!r} without a headline")
    if m := CAUSE.search(text) or CONNECTORS.search(blanked):
        v.fail("cause", f"{where}: explains with {m[0]!r} without a headline")
    if m := REPORTING.search(text):
        v.fail("event without a headline", f"{where}: reports something ({m[0]!r}) without a headline")
    if m := MOVEMENT.search(text):
        v.fail("movement", f"{where}: {m[0]!r}: one value of each figure is given, which shows no movement")
    known = _known_words(facts)
    openers = OPENERS | {"According"} if publishers else OPENERS
    text = re.sub(r"\bU\.S\.", "US ", text)
    for m in _WORD.finditer(text):
        word, opens = m[0], re.fullmatch(r"\W*|.*[.!?]\s", text[:m.start()])
        if word != word.lower() and word not in known and not (opens and word in openers):
            v.fail("unknown name", f"{where}: {word!r} is not a word of the facts, and no headline is named")


def _has_period(text: str, figure: Mapping[str, Any]) -> bool:
    """The figure's period stands in the text: its month and year, its day, its quarter's or its own year."""
    period = figure["period_text"]
    wanted = [day for _, days in _dates(period) for day in days]
    if wanted:
        said = [day for _, days in _dates(text) for day in days]
        return any(day.month == w.month and day.year == w.year and day.day in (None, w.day) for w in wanted for day in said)
    return period.split()[-1] in re.findall(r"\d{4}", text)


def _check_figures(v: AnalysisVerdict, where: str, text: str, figures: Sequence[Mapping[str, Any]],
                   publishers: Iterable[str]) -> None:
    said = {t.digits for t in tokens(_same_units(_shown(text)))}
    own, asked = IMF_FORECAST.sub(" ", text), set()  # the "IMF" of "IMF forecast" is the forecast's, not another figure's
    for figure in figures:
        if figure["forecast"] and not IMF_FORECAST.search(text):
            v.fail("forecast", f"{where}: a forecast without the words \"IMF forecast\"")
        value = tokens(_same_units(_shown(figure["value_text"])))
        if value and value[0].digits in said and not _has_period(text, figure):
            v.fail("period", f"{where}: {figure['value_text']} is said without its period, {figure['period_text']}")
        publisher = figure.get("say_source")
        if publisher and value and value[0].digits in said:
            asked.add(publisher)
            if publisher not in own:
                v.fail("source", f"{where}: {figure['value_text']} is said without its publisher, {publisher}")
    beside = _without_names(own, [f["name"] for f in figures])  # "ECB deposit facility rate" names the ECB, and no one else
    if asked and (others := sorted(p for p in publishers if p not in asked and re.search(rf"(?<!\w){re.escape(p)}(?!\w)", beside))):
        v.fail("source", f"{where}: names {others[0]} beside a figure of {sorted(asked)[0]}")
    elif len(asked) > 1:  # which figure is whose cannot be told by code
        v.fail("source", f"{where}: figures of more than one publisher; say each publisher's in a sentence of its own")


def _parse(v: AnalysisVerdict, answer: Any) -> list[dict[str, Any]]:
    """The sentences, when every one has the right shape; else none, with the reason in `v`."""
    if answer is None:
        v.fail("answer", "no structured answer in Claude's output")
        return []
    said = answer.get("sentences") if isinstance(answer, dict) and set(answer) == {"sentences"} else None
    if not isinstance(said, list) or not 1 <= len(said) <= MAX_SENTENCES:
        v.fail("shape", f"the answer must be an object with 1 to {MAX_SENTENCES} sentences")
        return []
    for n, x in enumerate(said, 1):
        if not isinstance(x, dict) or set(x) != FIELDS or not isinstance(x["kind"], str) or x["kind"] not in KINDS or not all(
                isinstance(x[ids], list) for ids in ("item_ids", "figure_ids")):
            v.fail("shape", f"sentence {n}: must have a text, a kind of {', '.join(KINDS)}, item_ids and figure_ids")
        elif not all(len(x[ids]) <= MAX_IDS and all(isinstance(i, str) and ID.fullmatch(i) for i in x[ids])
                     for ids in ("item_ids", "figure_ids")):  # the id itself is never repeated: it is the writer's text
            v.fail("shape", f"sentence {n}: an id is one of the facts' ids, copied letter for letter")
        elif not one_line(x["text"]):
            v.fail("shape", f"sentence {n}: must be one line of plain characters")
    return [] if v.rejects else said


def check(answer: Any, facts: Mapping[str, Any]) -> AnalysisVerdict:
    v = AnalysisVerdict()
    said = _parse(v, answer)
    if not said:
        return v
    figures = {f["id"]: f for f in facts["figures"]}
    items = {i["id"]: i for i in facts["news"]}
    notes = 0
    for n, x in enumerate(said, 1):
        where, text = f"sentence {n}", x["text"]
        if x["kind"] == "note":
            if text != facts["news_note"]:
                v.fail("news note", f"{where}: a note is the fixed sentence of the facts' news_note, letter for letter")
            if x["item_ids"] or x["figure_ids"]:  # fixed text rests on nothing; an id here would be stored unchecked
                v.fail("news note", f"{where}: a note names no headline and no figure: both lists are empty")
            notes += 1
            continue
        for id_ in [i for i in x["item_ids"] if i not in items] + [i for i in x["figure_ids"] if i not in figures]:
            v.fail("unknown id", f"{where}: {id_!r} is not among the facts")
        named = [figures[i] for i in x["figure_ids"] if i in figures]
        from_news = [items[i] for i in x["item_ids"] if i in items]
        if x["kind"] == "figure" and not x["figure_ids"]:
            v.fail("figure without an id", f"{where}: names no figure")
        if x["kind"] == "event" and not from_news:
            v.fail("event without a headline", f"{where}: reports an event and names no headline of the facts")
        if sentences(text) != 1:
            v.fail("one sentence", f"{where}: holds more than one sentence")
        if not from_news:
            _check_without_headline(v, where, text, facts)
        _check_text(v, where, text, _Given([*(t for f in named for t in _figure_texts(f)),
                                            *(t for i in from_news for t in (i["title"], i["date_text"]))]))
        _check_figures(v, where, text, named, _publishers(facts))
    if notes != (1 if facts["news_note"] else 0):
        v.fail("news note", f"the text must hold exactly this sentence, once: {facts['news_note']!r}"
               if facts["news_note"] else "there is enough news: the text holds no note")
    if not any(x["figure_ids"] for x in said):
        v.fail("figure without an id", "the text names no figure")
    words = sum(len(x["text"].split()) for x in said)
    least = MIN_WORDS_LITTLE_NEWS if facts["news_note"] else MIN_WORDS
    if not least <= words <= MAX_WORDS:
        v.fail("length", f"{words} words; must be {least} to {MAX_WORDS}")
        v.counts.append(f"{words} words")
    return v


# ── one run ────────────────────────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Decision:
    decision: Literal["good", "retry", "refused"]
    answer: Any
    verdict: AnalysisVerdict


def _checked(answer: Any, facts: Mapping[str, Any]) -> AnalysisVerdict:
    """A fault of the guard itself is a refusal, for then nothing was checked; only its kind is kept."""
    try:
        return check(answer, facts)
    except Exception as exc:  # noqa: BLE001 — fail closed
        v = AnalysisVerdict()
        v.fail("guard fault", type(exc).__name__)
        return v


def decide(answers: Sequence[Any], facts: Mapping[str, Any]) -> Decision:
    """`answers`: the first answer, and the second one if the first got its second attempt; then the second counts."""
    if len(answers) not in (1, 2):
        raise ValueError("a run has one answer of the writer, or two")
    verdict = _checked(answers[0], facts)
    if len(answers) == 1 or verdict.rank != 1:
        return Decision("good" if verdict.ok else "retry" if verdict.rank == 1 else "refused", answers[0], verdict)
    second = _checked(answers[1], facts)
    return Decision("good" if second.ok else "refused", answers[1], second)


# markets.country_analyses and markets.country_analysis_facts (ADR-0114 decision 1): both are append-only
SQL_ANALYSIS = (
    "insert into markets.country_analyses (country, model, body, figures, sources) values (%s, %s, %s, %s, %s) returning id"
)
SQL_FACTS = "insert into markets.country_analysis_facts (analysis_id, facts) values (%s, %s)"


def store(conn: Any, answer: Mapping[str, Any], facts: Mapping[str, Any], keep: Mapping[str, Any], model: str) -> None:
    """A good text, with the headlines it links, the figures it names and the source of everything that was given."""
    said = answer["sentences"]
    linked = dict.fromkeys(i for x in said for i in x["item_ids"])
    named = dict.fromkeys(i for x in said for i in x["figure_ids"])
    body = {"sentences": said, "items": [{"id": i, **keep["items"][i]} for i in linked]}
    figures = [{"id": i, **{key: keep["figures"][i][key] for key in ("series", "period", "value")}} for i in named]
    with conn.transaction():
        id_ = conn.execute(SQL_ANALYSIS, (keep["country"], model[:100], json.dumps(body, ensure_ascii=False),
                                          json.dumps(figures), list(keep["sources"]))).fetchone()[0]
        conn.execute(SQL_FACTS, (id_, json.dumps(facts, ensure_ascii=False)))


def _store_in_database(answer: Any, facts: Any, keep: Any, model: str) -> None:
    import psycopg

    with psycopg.connect(os.environ["INGEST_DATABASE_URL"].strip(), connect_timeout=20) as conn:
        store(conn, answer, facts, keep, model)


FAULT = "analysis guard: stopped by a fault ({}); nothing more is printed, and nothing was stored"


def main(argv: Sequence[str] | None = None) -> int:
    """With `--feedback FILE`: look at the first answer only; for format faults alone write FILE and set the step
    output `retry=true`. Without: store the good answer, or store nothing and exit 1.

    The log is public and an error's own words can be the writer's (a key it made up, a line of its answer): whatever
    fails here, only the kind of the error is printed, with one fixed sentence — never its message, never a traceback."""
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    try:
        return _run(list(sys.argv[1:] if argv is None else argv))
    except Exception as exc:  # noqa: BLE001 — fail closed and silent; the insert is one transaction
        print(FAULT.format(type(exc).__name__))
        return 1


def _run(args: list[str]) -> int:
    feedback = None
    if "--feedback" in args[:-1]:
        i = args.index("--feedback")
        feedback = args[i + 1]
        del args[i:i + 2]
    if not 3 <= len(args) <= (3 if feedback else 4):
        print("usage: python -m ingest.analysis_guard <facts.json> <keep.json> <execution file>... [--feedback FILE]")
        return 2
    facts, keep = (json.loads(Path(path).read_text(encoding="utf-8")) for path in args[:2])
    read = [read_execution(path) for path in args[2:]]
    decided = decide([answer for answer, _ in read], facts)
    if feedback:
        if decided.decision == "retry":
            write_feedback(feedback, decided.answer, decided.verdict)
            if out := os.environ.get("GITHUB_OUTPUT"):
                with open(out, "a", encoding="utf-8") as f:
                    f.write("retry=true\n")
        print(f"first answer: {decided.decision}" + "".join(f"\n{line}" for line in public_lines(decided.verdict) if not decided.verdict.ok))
        return 0
    if decided.decision != "good":
        print("refused, nothing stored: " + "\n".join(public_lines(decided.verdict)))
        return 1
    _store_in_database(decided.answer, facts, keep, read[-1][1])
    said = decided.answer["sentences"]
    print(f"analysis stored: {len(said)} sentences, {len({i for x in said for i in x['item_ids']})} headlines linked,"
          f" {len({i for x in said for i in x['figure_ids']})} figures named")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
