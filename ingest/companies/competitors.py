"""The competitors a company names itself in its annual report (SPEC-0026 REQ-2613; D-761 point 3, the first evidence): by code, no model.

The text of the report's main file is cut into paragraphs. Those under a heading on competition, and any other that speaks of competing, are
searched for the names of the SEC's list; each find carries the sentence it stands in, word for word. The text is data: nothing in it is followed.
A report that has no such part, or names nobody there, gives an empty list: that is a fact of the company, not a fault.

A name counts whole, without its legal form ("Intel" for INTEL CORP). One that is also an ordinary word (it stands in small letters somewhere in the
same report, or in ORDINARY) needs its legal form behind it or a capitalised neighbour in a list ("Costco, Target and Kroger"). Two companies of
one name are nobody. The company itself and the names it is known by (KNOWN_AS) are never found.

Used by the proof ingest/companies/prove_peers.py alone, until its answers for the ten companies have been looked at.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from itertools import pairwise

from ingest.companies.prove import _Paragraphs, one_spelling

LEGAL = frozenset("INC INCORPORATED CORP CORPORATION CO COMPANY COMPANIES LTD LIMITED PLC LLC LP LLP SA NV AG SE AB ASA SPA HOLDINGS HOLDING GROUP TRUST THE DE NEW CL ADR".split())
# words a company is usually named without; the short name is then held to the rule of an ordinary word
TAIL = frozenset("TECHNOLOGIES TECHNOLOGY SYSTEMS WHOLESALE PLATFORMS STORES INTERNATIONAL COMMUNICATIONS INDUSTRIES ENTERPRISES BRANDS MOTORS MOTOR COM GLOBAL".split())
ORDINARY = frozenset("AMERICAN UNITED GENERAL NATIONAL FIRST GLOBAL PACIFIC ATLANTIC NORTH SOUTH EAST WEST WESTERN CHINA CANADA EUROPE JAPAN INDIA AMERICA STATE FEDERAL"
                     " CENTRAL DIGITAL CAPITAL ENERGY HEALTH SOFTWARE INTERNET CLOUD MOBILE WINDOWS OFFICE NOVEMBER JANUARY MARCH MAY APRIL JUNE JULY AUGUST".split())
KNOWN_AS = {"GOOGLE": "ALPHABET", "YOUTUBE": "ALPHABET", "FACEBOOK": "META PLATFORMS", "INSTAGRAM": "META PLATFORMS", "WHATSAPP": "META PLATFORMS", "META": "META PLATFORMS"}
HEADING = re.compile(r"(?:our |the )?(?:compet(?:ition|itors|itive (?:conditions|environment|landscape|factors))\b|.{0,40}\bcompetition$)", re.IGNORECASE)
SPEAKS = re.compile(r"\bcompet(?:e|es|ed|ing|itors?|ition)\b", re.IGNORECASE)
OTHER_TIES = re.compile(r"\b(?:partner|supplier|supplies|acquired|acquisition|merger|lawsuit|plaintiff|complaint|director|officer)", re.IGNORECASE)
MOST_LETTERS = 12_000  # of one part on competition; without a clear next heading it ends there
LONGEST = 600  # letters of a quote, as the table takes it
_WORD = re.compile(r"[A-Za-z0-9&]+(?:'[A-Za-z]+)?")
_SENTENCE = re.compile(r"(?<=[.!?;])(?<!Inc\.)(?<!Corp\.)(?<!Co\.)(?<!Ltd\.)(?<!U\.S\.)\s+(?=[A-Z\"'(])")


@dataclass(frozen=True)
class Found:
    cik: str
    name: str  # as the report writes it
    quote: str
    times: int  # sentences on competition that name it


class _Report(_Paragraphs):
    """The report carries its figures as tags inside the sentences ("ix:…"); they end no paragraph."""

    def _cut(self, tag: str) -> None:
        if not tag.startswith("ix:"):
            super()._cut(tag)


def text_paragraphs(page: str) -> list[str]:
    reader = _Report()
    reader.feed(page)
    reader.close()
    return [text for part in reader.parts if (text := one_spelling(part)) and re.search("[A-Za-z]", text)]


def _is_heading(text: str) -> bool:
    return len(text) <= 80 and text[0].isupper() and text[-1] not in ".,;:" and not re.search("[,;:]", text)


def parts(paragraphs: list[str]) -> list[str]:
    """The paragraphs that speak of competition, each once, in the order of the report."""
    chosen: dict[int, None] = {}
    inside, letters = False, 0
    for at, text in enumerate(paragraphs):
        if len(text) <= 80 and text[-1] not in ".,;:" and HEADING.match(text):
            inside, letters = True, 0
            continue
        following = paragraphs[at + 1] if at + 1 < len(paragraphs) else ""
        # a short line before a long paragraph is the next heading; one among other short lines is an item of a list
        if inside and (letters > MOST_LETTERS or (_is_heading(text) and len(following) > 150 and letters > 0)):
            inside = False
        letters += len(text)
        after_a_list = at > 0 and at - 1 in chosen and (paragraphs[at - 1].endswith((":", ";")) or len(paragraphs[at - 1]) < 150) and len(text) < 300 and not _is_heading(text)
        if inside or SPEAKS.search(text) or after_a_list:
            chosen[at] = None
    return [paragraphs[at] for at in chosen]


def _key(word: str) -> str:
    return word.replace("'", "").upper()


def _names(listed: Iterable[tuple[str, str]]) -> dict[str, dict[tuple[str, ...], tuple[str | None, bool]]]:
    """First word → the whole name → (the SEC's number, or None when two companies have it; whether it is a shortened one)."""
    whole: dict[tuple[str, ...], tuple[str | None, bool]] = {}

    def put(words: tuple[str, ...], cik: str, short: bool) -> None:
        if not words or len("".join(words)) < 2:
            return
        there = whole.get(words)
        if there is None or (there[1] and not short):
            whole[words] = (cik, short)
        elif there[0] != cik and there[1] == short:
            whole[words] = (None, short)

    of_name: dict[tuple[str, ...], str] = {}
    for cik, name in listed:
        words = tuple(_key(word) for word in _WORD.findall(one_spelling(name).split(" /")[0]))
        while len(words) > 1 and words[0] == "THE":
            words = words[1:]
        while len(words) > 1 and words[-1] in LEGAL:
            words = words[:-1]
        put(words, cik, False)
        of_name.setdefault(words, cik)
        if len(words) > 1 and words[-1] in TAIL:
            put(words[:-1], cik, True)
    for alias, name in KNOWN_AS.items():
        if cik := of_name.get(tuple(name.split())):
            whole[(alias,)] = (cik, False)
    found: dict[str, dict[tuple[str, ...], tuple[str | None, bool]]] = {}
    for words, one in whole.items():
        found.setdefault(words[0], {})[words] = one
    return found


def _in(sentence: str, names: dict[str, dict[tuple[str, ...], tuple[str | None, bool]]], small: set[str]) -> Iterator[tuple[str, str]]:
    """(the SEC's number, the name as it is written) for each name of the sentence, the longest at each place."""
    words = list(_WORD.finditer(sentence))
    at = 0
    while at < len(words):
        step = 1
        for size in range(min(8, len(words) - at), 0, -1):
            run = words[at:at + size]
            joined = all(re.fullmatch(r"[ .\-]{0,2}|, ", sentence[a.end():b.start()]) for a, b in pairwise(run))
            keys = [_key(word[0]) for word in run]
            last = run[-1][0]
            options = [tuple(keys)] + ([(*keys[:-1], _key(last[:-2]))] if last.lower().endswith("'s") else [])
            hit = next((names[option[0]][option] for option in options if option[0] in names and option in names[option[0]]), None)
            if hit is None or not joined or not all(word[0][0].isupper() or word[0][0].isdigit() or word[0].lower() in ("of", "and", "the", "for", "com", "&") for word in run):
                continue
            step = size
            if hit[0] and _counts(sentence, words, at, size, hit[1], small):
                yield hit[0], sentence[run[0].start():run[-1].end()].removesuffix("'s")
            break
        at += step


def _counts(sentence: str, words: list[re.Match[str]], at: int, size: int, short: bool, small: set[str]) -> bool:
    """Whether a name that stands there means the company. More words than one are enough; a single one is held to the rules of the head of this file."""
    if size > 1 and not short:
        return True
    key, behind, ahead = _key(words[at][0]), words[at + size] if at + size < len(words) else None, words[at - 1] if at else None
    between = sentence[words[at + size - 1].end():behind.start()] if behind else ""
    if behind and between in (" ", ", ") and _key(behind[0]) in LEGAL - {"THE", "NEW", "DE"} and behind[0][0].isupper():
        return True
    if behind and between == " " and behind[0][0].isupper() and _key(behind[0]) not in TAIL or ahead and sentence[ahead.end():words[at].start()] == " " and ahead[0][0].isupper() and at > 1:
        return False  # a part of a longer name nobody here knows: "Target Date", "Morgan Stanley"
    if len(key) > 2 and not short and key not in small and key not in ORDINARY:
        return True
    beside = [one[0] for one, gap in ((behind, between), (ahead, sentence[ahead.end():words[at].start()] if ahead else "")) if one and gap in (", ", " ")]
    if behind and between in (" ", ", ") and behind[0] in ("and", "or") and at + size + 1 < len(words):
        beside.append(words[at + size + 1][0])
    if ahead and ahead[0] in ("and", "or") and at > 1:
        beside.append(words[at - 2][0])
    return at > 0 and any(word[0].isupper() for word in beside if word not in ("The", "We", "Our", "In"))


def find(page: str, own: str, listed: Iterable[tuple[str, str]]) -> list[Found]:
    """`listed`: (the SEC's number, name) of every company of its list; `own`: the number of the company whose report this is. The one named in the
    most sentences first, then the one named first."""
    paragraphs, names = text_paragraphs(page), _names(listed)
    small = {word.upper() for text in paragraphs for word in re.findall(r"\b[a-z]{2,}\b", text)}
    found: dict[str, Found] = {}
    for text in parts(paragraphs):
        for sentence in _SENTENCE.split(text):
            if OTHER_TIES.search(sentence) and not SPEAKS.search(sentence):
                continue
            for cik, name in dict(_in(sentence, names, small)).items():
                if cik == own:
                    continue
                before = found.get(cik)
                found[cik] = Found(cik, before.name if before else name, before.quote if before else quote(sentence, name), before.times + 1 if before else 1)
    return sorted(found.values(), key=lambda one: -one.times)


def quote(sentence: str, name: str) -> str:
    """The sentence, or the part of a very long one around the name, cut between words: always a piece of the text as it stands."""
    if len(sentence) <= LONGEST:
        return sentence.strip()
    middle = sentence.index(name)
    first = max(0, middle - LONGEST // 2)
    piece = sentence[first:first + LONGEST]
    if first:
        piece = piece[piece.index(" ") + 1:]
    return (piece[:piece.rindex(" ")] if first + LONGEST < len(sentence) else piece).strip()
