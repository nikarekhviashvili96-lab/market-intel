"""What a round of reading left open (the owner's order of 2026-12-28, point 5): code says it, from the statements that hold
and from the searches the hook saw, never from a session's word.

A question is answered when a statement that passed the check names it; one that asks for a figure only when such a statement
holds the figure of today with its date (the owner's order of 2026-12-29, point 1). It is searched honestly when at least SEARCHES
different searches stand behind it, one of them in the country's official language: the session names them in `open`, and
only those count that stand in its own record (shown.queries). One that asks for a figure must have been searched in English, in
the official language and at a site named with "site:" (the owner's order of 2026-12-30, point 3). Every other question is open. All functions are pure.

What it does not prove: that an answer is whole, or that a search was a good one. The language of a search is told by its
script where the country's language has one of its own, else by its words, and a short search can be judged wrongly.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from itertools import combinations
from typing import Any

from ingest.research import shown
from ingest.research import text as t

SEARCHES = 3

# ── the official language ──────────────────────────────────────────────────────────────────────────────────────────
# A small table written from general knowledge, not from a source: it decides how a search is counted and nothing a
# reader sees. A country that is missing here falls under the last rule, "not English".
_SCRIPTS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {  # the script's name in Unicode → the countries
    "georgian": (("GEORGIAN",), ("georgia",)),
    "armenian": (("ARMENIAN",), ("armenia",)),
    "greek": (("GREEK",), ("greece", "cyprus")),
    "cyrillic": (("CYRILLIC",), ("russia", "russian federation", "ukraine", "belarus", "bulgaria", "north macedonia", "kazakhstan", "kyrgyzstan",
                                 "kyrgyz republic", "tajikistan", "mongolia")),
    "arabic": (("ARABIC",), ("saudi arabia", "united arab emirates", "uae", "egypt", "jordan", "kuwait", "qatar", "bahrain", "oman", "iraq", "yemen",
                             "syria", "lebanon", "libya", "tunisia", "algeria", "morocco", "iran")),
    "hebrew": (("HEBREW",), ("israel",)),
    "chinese": (("CJK",), ("china", "people's republic of china", "taiwan")),
    "japanese": (("CJK", "HIRAGANA", "KATAKANA"), ("japan",)),
    "korean": (("HANGUL",), ("south korea", "korea", "north korea")),
    "thai": (("THAI",), ("thailand",)),
}
_SCRIPT_OF = {country: names for names, countries in _SCRIPTS.values() for country in countries}
_ENGLISH_SPEAKING = frozenset((
    "united kingdom", "uk", "great britain", "britain", "england", "scotland", "wales", "united states", "united states of america", "usa", "us",
    "ireland", "australia", "new zealand", "canada", "singapore", "malta", "hong kong", "india", "pakistan", "philippines", "nigeria", "ghana",
    "kenya", "uganda", "tanzania", "south africa", "zambia", "zimbabwe", "botswana", "namibia", "malawi", "mauritius", "jamaica", "bahamas",
    "barbados", "trinidad and tobago", "bermuda", "cayman islands", "gibraltar", "jersey", "guernsey", "isle of man",
    # no countries, but the form's list has both: they have no one language, and their law and their bodies' papers stand in English
    "euro area", "european union"))
# Words of an English search that text.is_english does not know: a search has few of the small words that function counts
_ENGLISH = re.compile(
    r"law|laws|legislation|regulations?|regulatory|authority|authorities|banks|banking|resolution|insurance|deposits?|depositors?|recovery|planning"
    r"|requirements?|amendments?|amended|adopted|draft|framework|assessment|review|emergency|liquidity|assistance|lender|losses|creditors?"
    r"|supervision|supervisory|committee|court|appeal|bridge|funds?|coverage|size|act|central|crisis|management|world|international|financial|stability|system|sector|news|latest|guarantee|report|annual|national|of|in|on|for|to|by|how|who|what", re.IGNORECASE)
_NO_WORD = re.compile(r"[^:]:[^:]|.\.[^\W\d_]")  # in "site:nbg.gov.ge" and in a host's name, which are of no language


def _country(name: str) -> str:
    said = " ".join(t.fold(re.sub(r"\([^)]*\)", " ", name)).casefold().replace("&", " and ").split())  # the form's list writes "&"
    return said.removeprefix("the ").removeprefix("republic of ")


def needs_local_search(country: str) -> bool:
    """English is no other language than the country's own: there no search in another one is asked for."""
    return _country(country) not in _ENGLISH_SPEAKING


def is_local(search: str, country: str) -> bool:
    """The search is in the country's official language, as far as code can tell."""
    said = " ".join(piece for piece in unicodedata.normalize("NFKC", search).split() if not _NO_WORD.search(piece))
    scripts = _SCRIPT_OF.get(_country(country))
    letters = [c for c in said if c.isalpha()]
    if scripts:  # half of the letters: "MREL" and "IMF" stand in searches of every language
        return bool(letters) and 2 * sum(unicodedata.name(c, "").startswith(scripts) for c in letters) >= len(letters)
    own = set(_country(country).split())
    # the country's name, "bank" and a short name in capitals are of no language: "Türkiye banking law" is English
    words = [w for w in re.findall(r"[^\W\d_]+", said) if w.casefold() not in {*own, "bank"} and not (w.isupper() and 2 <= len(w) <= 5)]
    if not words or t.is_english(said, None):
        return False
    return 2 * sum(bool(_ENGLISH.fullmatch(w)) for w in words) < len(words)


# ── the searches behind a question ─────────────────────────────────────────────────────────────────────────────────
def _key(search: str) -> frozenset[str]:
    """What makes two searches one: case, spaces, marks and the order of words aside."""
    said = t.fold(search[:shown.MAX_QUERY]).casefold()
    return frozenset("".join(" " if unicodedata.category(c)[0] in "PSZ" else c for c in said).split())


def behind(named: Iterable[Mapping[str, Any]], record: Sequence[str], questions: Iterable[str]) -> dict[str, list[str]]:
    """Question → the different searches that count for it, as the record has them: a session's own words only point at one,
    for what it says could hold more than was searched. `named`: a session's `open`, {question, searches}; `record`: the
    searches of that same session; `questions`: those still without an answer. A search counts for one question only, the
    first that names it."""
    free = {key: search for search in reversed(record) if (key := _key(search))}
    found: dict[str, list[str]] = {question: [] for question in questions}
    for entry in named:
        for search in entry["searches"]:
            if entry["question"] in found and _key(search) in free:
                found[entry["question"]].append(free.pop(_key(search)))
    return found


_AT_A_SITE = re.compile(r"(?<![\w:])site:\s?(?:https?://)?[\w-]+(?:\.[\w-]+)+", re.IGNORECASE)
IN_ENGLISH, IN_THE_LANGUAGE, AT_THE_SITE = "in English", "in the official language", "at an authority's own site"


def ways_left(searches: Sequence[str], country: str) -> tuple[str, ...]:
    """The ways a figure was not searched for yet. A search with the site's address alone is of no language."""
    def is_english(search: str) -> bool:
        words = [w for piece in search.split() if not _NO_WORD.search(piece) for w in re.findall(r"[^\W\d_]{2,}", piece)]
        return bool(words) and not (needs_local_search(country) and is_local(search, country))

    return tuple(way for way, is_done in (
        (IN_ENGLISH, any(map(is_english, searches))),
        (IN_THE_LANGUAGE, not needs_local_search(country) or any(is_local(search, country) for search in searches)),
        (AT_THE_SITE, any(_AT_A_SITE.search(search) for search in searches))) if not is_done)


def is_searched(searches: Sequence[str], country: str, asks_a_figure: bool = False) -> bool:
    return len(searches) >= SEARCHES and not (ways := ways_left(searches, country)) or not asks_a_figure and len(searches) >= SEARCHES and IN_THE_LANGUAGE not in ways


# ── after a round ──────────────────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Session:
    """What one session of a round was given and what it left."""

    questions: Sequence[str]
    named: Sequence[Mapping[str, Any]] | None  # its `open`; None when the session ended without an answer
    record: Sequence[str]  # shown.queries


@dataclass(frozen=True)
class Gap:
    """A question that is still open."""

    question: str
    main: bool
    searches: int  # different ones that count so far
    has_local: bool  # one of them is in the official language, or none is needed


def answered(statements: Iterable[Mapping[str, Any]], questions: Iterable[Mapping[str, Any]] = ()) -> frozenset[str]:
    """The questions that a statement names; give only statements that passed the check. One of `questions` that asks for a
    figure is answered by a figure that applies now, and by nothing that only speaks about it. The figure has its date; one in
    a law or a regulation in force needs none of its own, for it is that of the version read."""
    found = list(statements)
    asked = {q["id"] for q in questions if q.get("figure")}

    def is_there(s: Mapping[str, Any]) -> bool:
        figure = s.get("figure") or {}
        return figure.get("applies") == "now" and bool(figure["date"] or s["level"] in ("law", "regulation"))

    return frozenset(s["question"] for s in found if s["question"] not in asked or is_there(s))


def searches_behind(questions: Sequence[Mapping[str, Any]], statements: Iterable[Mapping[str, Any]], sessions: Iterable[Session]) -> dict[str, list[str]]:
    """Question without its answer → the searches that count for it: those of every session that had it together, each once."""
    done = answered(statements, questions)
    found: dict[str, dict[frozenset[str], str]] = {q["id"]: {} for q in questions if q["id"] not in done}
    for session in sessions:
        mine = behind(session.named or (), session.record, [q for q in session.questions if q in found])
        for question, searches in mine.items():
            for search in searches:
                found[question].setdefault(_key(search), search)
    return {question: list(searches.values()) for question, searches in found.items()}


def after(questions: Sequence[Mapping[str, Any]], statements: Iterable[Mapping[str, Any]], sessions: Iterable[Session], country: str) -> list[Gap]:
    """The open questions after the sessions of one or more rounds, in the plan's order (the most important first). A question
    no session was given is open."""
    found = searches_behind(questions, statements, sessions)
    gaps = []
    for q in questions:
        searches = found.get(q["id"], [])
        if q["id"] in found and not is_searched(searches, country, bool(q.get("figure"))):
            gaps.append(Gap(q["id"], q["main"], len(searches), not needs_local_search(country) or any(is_local(s, country) for s in searches)))
    return gaps


# What a main question can end as, in the words of the run's public log
ANSWERED, NO_FIGURE, NOT_FOUND, OPEN = STATES = (
    "with their answer", "with statements but no figure of today with its date", "searched and not found", "open")


def main_states(questions: Sequence[Mapping[str, Any]], statements: Iterable[Mapping[str, Any]], sessions: Iterable[Session], country: str) -> dict[str, int]:
    """How many main questions are in each of STATES, every one in exactly one. Counts for the log: it decides nothing."""
    found = list(statements)
    done, named = answered(found, questions), answered(found)
    left = {gap.question for gap in after(questions, found, sessions, country)}
    main = [q["id"] for q in questions if q["main"]]
    states = [ANSWERED if q in done else NO_FIGURE if q in named else OPEN if q in left else NOT_FOUND for q in main]
    return {state: states.count(state) for state in STATES}


def main_open(gaps: Iterable[Gap]) -> list[str]:
    """The main questions that are still open: only they can ask for a third round."""
    return [gap.question for gap in gaps if gap.main]


def split_by_weight(weights: Mapping[str, int], sessions: int) -> list[list[str]]:
    """The questions shared evenly over at most so many sessions by weight: question → how much there is of it. The questions stay in their order and whole; of all ways to
    cut them the most even one, and of equal ones the one that gives the first sessions more. No session without one."""
    questions, count = list(weights), min(sessions, len(weights))

    def shares(cuts: tuple[int, ...]) -> list[list[str]]:
        return [questions[a:b] for a, b in zip((0, *cuts), (*cuts, len(questions)))]

    def unevenness(cuts: tuple[int, ...]) -> tuple[int, list[int]]:
        return sum(sum(weights[q] for q in share) ** 2 for share in shares(cuts)), [-cut for cut in cuts]

    return shares(min(combinations(range(1, len(questions)), count - 1), key=unevenness)) if count else []
