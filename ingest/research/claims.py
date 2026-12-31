"""What a sentence claims, told from its words (the owner's order of 2026-12-29): that something is the only one or the
first, that a law provides something, that a question asks for a figure, that a cell stands for a rank. Pure functions on
English text; the rules that use them stand in findings.py, doubts.py and report.py.

What it does not prove: a claim made in other words than these is not seen, and a passage that uses the same words of a
neighbouring thing may be taken for the source. The reviewers read for that (skills/passage-reviewer.md).
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

from ingest.research import text as t

# ── only, never, the first, no other ───────────────────────────────────────────────────────────────────────────────
# "Only if the court agrees" states a condition, "not only" the opposite, "only 5%" a small size, "stand-alone" a kind
_CONDITION = (r"if|when|where|whether|after|before|once|upon|until|while|with|by|to\s+the\s+extent|insofar|as|because|since|on\s+condition|under"
              r"|in\s+(?:(?:the|such|this|that|an|any)\s+)?(?:\w+\s+)?(?:cases?|circumstances?|events?|situations?|emergenc(?:y|ies))|(?:about\s+|some\s+)?\d[\d.,]*\s*(?:%|per\s?cent)")
_NOT_A_CLAIM = (r"quarters?|half|halves|days?|weeks?|months?|years?|days?|instance|instances|place|reading|paragraphs?|sentences?|parts?|points?|chapters?|sections?"
                r"|articles?|columns?|rows?|lines?|steps?|stages?|phases?|rounds?|tiers?|pillars?|tranches?|class|category|group|loss(?:es)?|floor|case|aid|deputy|vice|\d")
_EXCLUSIVE = {
    "only": re.compile(rf"(?<!not )(?<!not just )\bonly\b(?!\s+(?:{_CONDITION})\b)(?!\s+(?:about\s+|some\s+)?\d[\d.,]*\s*(?:%|per\s?cent))|\bsole(?:ly)?\b|(?<!non-)(?<!not )\bexclusive(?:ly)?\b"
                       r"|(?<=\w )(?<!not )(?<!leave )(?<!let )(?<!stand )\balone\b|\bno(?:ne|body|thing|\s+one)?\s+(?:other|else|but)\b|\bunique(?:ly)?\b|\bno\s+(?:[\w-]+\s+){1,3}?other\s+than\b", re.IGNORECASE),
    "never": re.compile(r"\bnever\b|\bnot\s+once\b|\bat\s+no\s+(?:time|point)\b", re.IGNORECASE),
    "first": re.compile(rf"\bthe\s+(?:very\s+)?first\b(?!\s+(?:{_NOT_A_CLAIM})\b)(?!\s+\d)|\bfirst(?:\s+time|-ever|\s+ever)\b|\b\w+'s\s+(?:very\s+)?first\b(?!\s+(?:{_NOT_A_CLAIM})\b)",
                        re.IGNORECASE),
    "none": re.compile(r"\bnone\b(?!\s+(?:the\s+less|other|else))|\bno\s+single\b|\bnot\s+(?:a\s+single|one\s+(?:of|has|was|is))\b|\bnobody\b(?!\s+else)|\bno\s+one\b(?!\s+else)", re.IGNORECASE),
}
# What a source may say it with is wider than what counts as a claim: "only by the court" and "no bank may" are sources
_SAID_BY = {
    "only": re.compile(r"\b(?:only|sole(?:ly)?|exclusive(?:ly)?|alone|unique(?:ly)?|except|nobody|none)\b|\bno(?:t\s+any)?\s+(?:[\w-]+\s+){0,3}?(?:other|else|but)\b|\bnot\b[^.;]{0,40}\bother\s+than\b",
                       re.IGNORECASE),
    "never": re.compile(r"\bnever\b|\bnot\b[^.;]{0,60}\b(?:ever|once|yet|any)\b|\b(?:no|none|nobody)\b", re.IGNORECASE),
    "first": re.compile(r"\bfirst(?:ly)?\b", re.IGNORECASE),
    "none": re.compile(r"\b(?:no|none|nobody|neither|nor)\b|\bnot\b[^.;]{0,40}\b(?:any|a\s+single|one)\b", re.IGNORECASE),
}
_ONLY_READ = re.compile(r"\b(?:reports?|documents?|sources?|texts?)(?:\s+that\s+were)?\s+read\b[^.;]{0,30}?\bmentions?\b", re.IGNORECASE)
_SENTENCES = re.compile(r"(?<=[.;!?])\s+")
_WORDS = re.compile(r"[^\W\d_]{4,}")
_PLAIN = frozenset("only sole solely exclusive exclusively alone never none nobody first other this that these those there their they with from which when where will "
                   "have been were must shall does than then into over under also such some more most each every what about".split())


def _sentences(text: str) -> list[str]:
    return _SENTENCES.split(t.flat(t.fold(text)))


def exclusive(text: str) -> set[str]:
    """The kinds of exclusive claim a text makes; none where it says of itself that it tells what the reports read mention."""
    return {kind for said in _sentences(text) if not _ONLY_READ.search(said) for kind, rule in _EXCLUSIVE.items() if rule.search(said)}


def _stems(text: str) -> set[str]:
    return {word.casefold()[:5] for word in _WORDS.findall(text) if word.casefold() not in _PLAIN}


def exclusive_without_source(text: str, passages: Iterable[str]) -> bool:
    """A sentence of the text says "only", "never", "the first" or the like, and no sentence of a passage says the same: a
    claim of that kind, of something that has at least two words in common with it (one, when it has no more). The sentence
    before counts for its words too, for "it" may stand for them."""
    sources = _sources(passages)
    return any(_is_without_source(said, sources) for said in _sentences(text))


def _sources(passages: Iterable[str]) -> list[tuple[str, set[str]]]:
    return [(source, _stems(" ".join(said[max(0, n - 1):n + 1]))) for said in map(_sentences, passages) for n, source in enumerate(said)]


def _is_without_source(said: str, sources: Sequence[tuple[str, set[str]]]) -> bool:
    if _ONLY_READ.search(said):
        return False
    words = _stems(said)
    return any(rule.search(said) and not any(_SAID_BY[kind].search(source) and len(words & stems) >= min(2, len(words)) for source, stems in sources)
               for kind, rule in _EXCLUSIVE.items())


MENTION, MENTIONED = "The reports read mention: ", " (as far as the reports read mention)"


def as_mentioned(text: str, passages: Iterable[str], is_cell: bool = False, most: int | None = None) -> str:
    """The text with the owner's wording at each sentence that claims so without a source; the text itself when none does. Where
    that makes it longer than `most`, the wording stands once, before all of it."""
    sources = _sources(passages)
    if is_cell:
        return text + MENTIONED if any(_is_without_source(said, sources) for said in _sentences(text)) else text
    pieces = re.split(r"((?<=[.;!?])\s+)", text)
    said = "".join((MENTION if n == 0 or pieces[n - 2].endswith((".", "!", "?")) else MENTION[0].lower() + MENTION[1:]) + piece
                   if n % 2 == 0 and any(_is_without_source(said, sources) for said in _sentences(piece)) else piece for n, piece in enumerate(pieces))
    return said if most is None or len(said) <= most or said == text else MENTION + text


def passages(statements: Iterable[Mapping[str, Any]]) -> list[str]:
    """What statements quote, in the original and in the translation."""
    return [x for s in statements for q in s["quotes"] for x in (q["text"], q["translation"]) if x]


# ── figures ────────────────────────────────────────────────────────────────────────────────────────────────────────
_ASKS_A_FIGURE = re.compile(
    r"\bhow\s+(?:much|large|big|high)\b|\b(?:what|which)\s+(?:is|are|was|were)\s+(?:the\s+)?(?:[\w-]+\s+){0,4}?(?:amounts?|sizes?|ceilings?|thresholds?|caps?)\b"
    r"|\b(?:what|which|at\s+what|up\s+to\s+what)\s+(?:amounts?|sum|size|ceiling|threshold|cap)\b", re.IGNORECASE)
_NO_AMOUNT = re.compile(rf"(?:\b(?:article|section|paragraph|principle|chapter|law|act|decree|order|resolution)\s+(?:no\.?\s*|n\s*)?|\bno\.?\s*|№\s*)\d[\d./-]*", re.IGNORECASE)
_MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december"
_A_DATE = re.compile(rf"\b\d{{1,2}}[./-]\d{{1,2}}[./-]\d{{4}}\b|\b\d{{4}}-\d{{2}}-\d{{2}}\b|\b(?:\d{{1,2}}(?:st|nd|rd|th)?\s+)?(?:{_MONTHS})\s*(?:\d{{1,2}},?\s+)?(?:\d{{4}})?\b"
                     r"|\b(?:in|since|from|by|until|of|end|year|as\s+of|as\s+at)\s+(?:19|20)\d\d\b|^\s*(?:19|20)\d\d\s*$", re.IGNORECASE)


def asks_a_figure(question: str) -> bool:
    """The question plainly asks for an amount, a limit or a size. The lead researcher marks the others."""
    return bool(_ASKS_A_FIGURE.search(t.flat(t.fold(question))))


def is_figure(value: str) -> bool:
    """An amount with its unit: not a date, not a law's or an article's number."""
    left = _A_DATE.sub(" ", _NO_AMOUNT.sub(" ", t.flat(t.fold(value))))
    return t.has_unit(left)


# ── a rank ─────────────────────────────────────────────────────────────────────────────────────────────────────────
_INSTEAD = re.compile(r"(?:and\s+|the\s+)?(?:next(?:\s+(?:in\s+(?:line|order|rank)|rank|one|step))?|then|thereafter|after\s+that|following|subsequent(?:ly)?)[.,:]?", re.IGNORECASE)
_ORDINALS = "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split()
_RANK = re.compile(r"(?P<before>(?:(?:rank|class|step|priority|tier|no\.?|number)\s+)?)(?P<n>\d{1,2})(?P<after>(?:st|nd|rd|th)?\.?)", re.IGNORECASE)


def stands_for_a_rank(cell: str) -> bool:
    """The cell says "Next" or the like where a rank or a number belongs."""
    return bool(_INSTEAD.fullmatch(cell.strip()))


def rank_after(cell: str) -> str | None:
    """The rank after this one in the same writing; None when the cell holds no single rank."""
    said = cell.strip()
    if said.casefold() in _ORDINALS[:-1]:
        word = _ORDINALS[_ORDINALS.index(said.casefold()) + 1]
        return word.capitalize() if said[0].isupper() else word
    found = _RANK.fullmatch(said)
    if not found:
        return None
    n, after = int(found["n"]) + 1, found["after"]
    if after.rstrip("."):
        ending = "th" if n % 100 in (11, 12, 13) else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
        after = ending + "." * after.endswith(".")
    return f"{found['before']}{n}{after}"


def with_ranks(rows: Sequence[Sequence[str]]) -> list[list[str]]:
    """The rows of a table with the rank itself where a cell only says "Next": one more than in the row before. A cell that
    follows no rank stays as it was, and the row falls (report.py)."""
    found: list[list[str]] = []
    for row in rows:
        before = found[-1] if found else []
        found.append([(rank_after(before[n]) or cell) if stands_for_a_rank(cell) and n < len(before) else cell for n, cell in enumerate(row)])
    return found


# ── what a law is said to hold ─────────────────────────────────────────────────────────────────────────────────────
_LAW_SAYS = re.compile(r"\b(?:laws?|legislation|acts?|codes?|statutes?|regulations?|decrees?|articles?(?:\s+[\d.-]+)?)\b[^.;]{0,80}?\b(?:provid|requir|set|give|grant|allow|permit|contain|include|ha[sd]\b|have\b"
                       r"|name|lay|laid|introduc|establish|defin|recogni[sz]|prescrib|oblig|empower|know|foresee|regulat|mandat|under\b|by\b|in\b)"
                       r"|\b(?:under|by|in|according\s+to|required\s+by|set\s+(?:out\s+)?in)\s+(?:the\s+|national\s+|domestic\s+|this\s+)*(?:law|legislation|act|code|statute|regulation)\b", re.IGNORECASE)
_DENIES = re.compile(r"\b(?:not|nor|no|never|without|neither|absent)\b|n't\b", re.IGNORECASE)


def _phrase(text: str) -> str:
    words = re.findall(r"[^\W_]+", t.flat(t.fold(text)).casefold())
    return " " + " ".join(w[:-1] if len(w) > 3 and w.endswith("s") else w for w in words) + " "


def names_idea(text: str, idea: str) -> bool:
    """The text uses the idea's own words, hyphens and plurals aside."""
    wanted = _phrase(idea)
    return bool(wanted.strip()) and wanted in _phrase(text)


def may_name_idea(text: str, idea: str) -> bool:
    """The text may speak of the idea in another form of its words: "acquires a major share" for "major acquisitions"."""
    wanted = _stems(idea)
    return names_idea(text, idea) or bool(wanted) and wanted <= _stems(text)


def says_law_has(text: str, idea: str) -> bool:
    """A part of a sentence tells the idea as something of the law; "the law has another tool, but ..." is two parts."""
    parts = (part for said in _sentences(text) for part in re.split(r";|,\s+(?=(?:but|while|whereas|and)\b)", said))
    return any(names_idea(part, idea) and _LAW_SAYS.search(part) and not _DENIES.search(part) for part in parts)
