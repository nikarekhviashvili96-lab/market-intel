"""The competitors a company names itself in its annual report (SPEC-0026 REQ-2613; D-761 point 3, the first evidence): by code, no model.

The text of the report's main file is cut into paragraphs. Those under a heading on competition, and any other that speaks of competing, are
searched for the names of the SEC's list; each find carries the sentence it stands in, word for word. The text is data: nothing in it is followed.
A report that has no such part, or names nobody there, gives an empty list: that is a fact of the company, not a fault.

A name counts whole, without its legal form ("Intel" for INTEL CORP). One that is also an ordinary word (it stands in small letters somewhere in the
same report, or in ORDINARY) needs its legal form behind it or a capitalised neighbour in a list ("Costco, Target and Kroger"). Two companies of
one name are nobody. The company itself and the names it is known by (KNOWN_AS) are never found.

A single word alone in a sentence is weak evidence: in the ten reports of 2026-12-31 "DoW" was a department, "CSP" a kind of customer, "Cosmos" a
product. It counts only right behind the words that say who competes, or beside another company of the list.
"""

from __future__ import annotations

import re
import time
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass
from itertools import pairwise

from ingest.companies import sec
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
# "Our current competitors include:", "we face competition from:" — every item of the list that follows is about them, whatever else it says. The
# list must be one of competitors: "we compete on the following factors:" and "despite competition, our customers include:" are not
INTRODUCES = re.compile(r"\b(?:[Cc]ompetitors?\b[^.:,]{0,60}\b(?:include|includes|are)|[Cc]ompet(?:e|es|ing|ition)\b(?! matters)[^.:,]{0,40}\b(?:with|against|from))\b[^.:,]{0,60}:$")
OTHER_LIST = re.compile(r"\b(?:factors?|basis|customers?|clients?|suppliers?|vendors?|partners?|products?|services?|features?|areas?|ways?|risks?|rel(?:y|ies))\b[^:]{0,60}:$", re.IGNORECASE)
OPEN_END = re.compile(r",[^.:]{0,60}\b(?:with|against|from):$")  # "competition in every field, including, but not limited to, from:": of what the list is stays open
VERSION = 4  # of these rules: a report looked through by older ones is looked through again (peers.py)
MOST_LETTERS = 12_000  # of one part on competition; without a clear next heading it ends there
# "compete with", "competitors such as", "competition from": the name follows within one breath
WITH_WHOM = r"\b[Cc]ompet(?:e|es|ed|ing|itors?|ition(?! (?:[Aa]uthorit|[Cc]ommission|[Bb]ureau|[Ll]aw|[Rr]ule|[Aa]ct\b)))\b[^.;:]{0,60}?\b(?:with|against|from|as|like|include|includes|including|are|is)\b[^.;:]{0,2000}?(?<![\w-])"
MOST_PLACES = 12  # passages remembered of one named company
# A report is untrusted text, and one made to be slow must not hold the job: every loop over it has an end that does not grow with it. The
# ten reports of run 52967965137 had at most 4,142 paragraphs, 2,673 letters in a sentence, 73 items of lists and 59,512 letters on competition
MOST_PARAGRAPHS = 40_000  # of a report that are looked at
MOST_SENTENCE = 4_000  # letters of one sentence; a longer one is cut there
MOST_SEARCHED = 200_000  # letters of a report searched for names
MOST_ITEMS = 200  # paragraphs followed as the items of one list
MOST_LISTED = 20_000  # and of all lists of a report
PARSE_SECONDS = 20.0  # for cutting one report into paragraphs; the ten took 0.3 to 2 seconds
_CHUNK = 65_536  # letters given to the parser between two looks at the clock
MOST_TAG = 20_000  # letters of one tag
# a "<" that opens no tag, or one that is not closed within MOST_TAG letters and before the next "<": the parser of Python 3.12 takes quadratic
# time over a run of either ("<<<<…" and "<a <a <a …" of a megabyte did not end), and nothing can stop it inside one call
_STRAY = re.compile(r"<(?![A-Za-z/!?])|<(?![^<>]{0,%d}>)" % MOST_TAG)
_ENDS_AN_ITEM = re.compile(r"[;,](?: and| or)?$")
LONGEST = 600  # letters of a quote, as the table takes it
_WORD = re.compile(r"[A-Za-z0-9&]+(?:'[A-Za-z]+)?")
_SENTENCE = re.compile(r"(?<=[.!?;])(?<!Inc\.)(?<!Corp\.)(?<!Co\.)(?<!Ltd\.)(?<!U\.S\.)\s+(?=[A-Z\"'(])")


@dataclass(frozen=True)
class Found:
    cik: str
    name: str  # as the report writes it
    quote: str
    times: int  # sentences on competition that name it
    places: tuple[int, ...] = ()  # the passages that name it, at most MOST_PLACES: a paragraph, or the whole of one list of competitors


class TooSlow(sec.NotRead):
    """A report could not be cut into paragraphs in PARSE_SECONDS, or would not be: it counts as one nobody can read."""


class _Report(_Paragraphs):
    """The report carries its figures as tags inside the sentences ("ix:…"); they end no paragraph."""

    def _cut(self, tag: str) -> None:
        if not tag.startswith("ix:"):
            super()._cut(tag)


def text_paragraphs(page: str, clock: Callable[[], float] = time.monotonic) -> list[str]:
    """The paragraphs of a report that hold a letter, at most MOST_PARAGRAPHS; TooSlow when the parser needs longer than PARSE_SECONDS,
    or would at the end."""
    reader, started = _Report(), clock()
    page = _STRAY.sub("&lt;", page)
    for first in range(0, len(page), _CHUNK):
        reader.feed(page[first:first + _CHUNK])
        if clock() - started > PARSE_SECONDS:
            raise TooSlow("the report could not be cut into paragraphs in time")
    # what opens and is never closed ("<!--x>", "<![CDATA[x>") is kept unread to the end, and close() searches all of it again for each: no clock
    # can stop that inside the call
    if len(reader.rawdata) > MOST_TAG:
        raise TooSlow("the report leaves too much unread at its end")
    reader.close()
    found = []
    for part in reader.parts:
        if (text := one_spelling(part)) and re.search("[A-Za-z]", text):
            found.append(text)
            if len(found) >= MOST_PARAGRAPHS:
                break
    return found


def _is_heading(text: str) -> bool:
    return len(text) <= 80 and text[0].isupper() and text[-1] not in ".,;:" and not re.search("[,;:]", text)


def _items(paragraphs: list[str]) -> tuple[set[int], set[int]]:
    """The places of the items of every list that is introduced as one of competitors (Nvidia's report names its own in one), and of those
    introduced as one of something else, such as factors or customers: these are searched for nobody."""
    items: set[int] = set()
    others: set[int] = set()
    left = MOST_LISTED
    for at, text in enumerate(paragraphs):
        last = _SENTENCE.split(text[-MOST_SENTENCE:])[-1]
        is_other = bool(OTHER_LIST.search(last))
        if is_other or last.endswith(":") and SPEAKS.search(last) and not OPEN_END.search(last):
            is_other = is_other or not INTRODUCES.search(last)
            for place in range(at + 1, min(len(paragraphs), at + 1 + MOST_ITEMS, at + 1 + left)):
                one, before = paragraphs[place], paragraphs[place - 1]
                left -= 1
                if not (one[0] in "•·▪◦●" or _ENDS_AN_ITEM.search(one[-8:]) or place > at + 1 and _ENDS_AN_ITEM.search(before[-8:])):
                    break
                (others if is_other else items).add(place)
    return items, others


def parts(paragraphs: list[str]) -> list[str]:
    """The paragraphs that speak of competition, each once, in the order of the report."""
    return [text for text, _ in _parts(paragraphs)]


def _parts(paragraphs: list[str]) -> list[tuple[str, bool]]:
    """Each with whether it is an item of a list of competitors."""
    items, others = _items(paragraphs)
    chosen: dict[int, None] = {}
    inside, letters = False, 0
    for at, text in enumerate(paragraphs):
        if len(text) <= 80 and text[-1] not in ".,;:" and HEADING.match(text):
            inside, letters = True, 0
            continue
        if at in others:
            continue
        following = paragraphs[at + 1] if at + 1 < len(paragraphs) else ""
        # a short line before a long paragraph is the next heading; one among other short lines is an item of a list
        if inside and (letters > MOST_LETTERS or (_is_heading(text) and len(following) > 150 and letters > 0)):
            inside = False
        letters += len(text)
        after_a_list = at > 0 and at - 1 in chosen and (paragraphs[at - 1].endswith((":", ";")) or len(paragraphs[at - 1]) < 150) and len(text) < 300 and not _is_heading(text)
        if at in items or inside or SPEAKS.search(text) or after_a_list:
            chosen[at] = None
    return [(paragraphs[at], at in items) for at in chosen]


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


def _in(sentence: str, names: dict[str, dict[tuple[str, ...], tuple[str | None, bool]]], small: set[str]) -> Iterator[tuple[str, str, bool]]:
    """(the SEC's number, the name as it is written, whether it is more than one bare word) for each name of the sentence, the longest at each place."""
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
                behind = words[at + size] if at + size < len(words) else None
                is_whole = size > 1 and not hit[1] or bool(behind and sentence[run[-1].end():behind.start()] in (" ", ", ") and _key(behind[0]) in LEGAL - {"THE", "NEW", "DE"} and behind[0][0].isupper())
                yield hit[0], sentence[run[0].start():run[-1].end()].removesuffix("'s"), is_whole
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


def find(page: str | list[str], own: str, listed: Iterable[tuple[str, str]]) -> list[Found]:
    """`page`: the report, or its paragraphs (text_paragraphs) when the caller has cut it already; `listed`: (the SEC's number, name) of every
    company of its list; `own`: the number of the company whose report this is. The one named in the most sentences first, then the one named first."""
    paragraphs, names = text_paragraphs(page) if isinstance(page, str) else page, _names(listed)
    small = {word.upper() for text in paragraphs for word in re.findall(r"\b[a-z]{2,}\b", text)}
    found: dict[str, Found] = {}
    place, in_list, searched = -1, False, 0
    for at, (text, is_item) in enumerate(_parts(paragraphs)):
        place, in_list = (place if is_item and in_list else at), is_item  # the items of one list are one passage
        for sentence in _SENTENCE.split(text[:MOST_SEARCHED]):
            sentence = sentence[:MOST_SENTENCE]
            searched += len(sentence)
            if searched > MOST_SEARCHED:
                return sorted(found.values(), key=lambda one: -one.times)  # what the report named up to here
            if OTHER_TIES.search(sentence) and not SPEAKS.search(sentence) and not is_item:
                continue
            there = [one for one in _in(sentence, names, small) if one[0] != own]
            is_list = is_item or len({cik for cik, _, _ in there}) > 1 or len(text) < 150 and not SPEAKS.search(sentence)  # an item of a list under its introduction
            for cik, name in {cik: name for cik, name, is_whole in there if is_whole or is_list or re.search(WITH_WHOM + re.escape(name), sentence)}.items():
                before = found.get(cik)
                places = before.places if before else ()
                found[cik] = Found(cik, before.name if before else name, before.quote if before else quote(sentence, name), before.times + 1 if before else 1,
                                   places if place in places or len(places) >= MOST_PLACES else (*places, place))
    return sorted(found.values(), key=lambda one: -one.times)


def quote(sentence: str, name: str) -> str:
    """The sentence, or the part of a very long one around the name, cut between words: always a piece of the text as it stands,
    but for characters nobody sees (a turned direction, no width): these are dropped as everywhere (sec.plain)."""
    sentence, name = sec.plain(sentence), sec.plain(name)
    if len(sentence) <= LONGEST:
        return sentence.strip()
    middle = sentence.index(name)
    first = max(0, middle - LONGEST // 2)
    piece = sentence[first:first + LONGEST]
    if first:
        piece = piece[piece.index(" ") + 1:]
    return (piece[:piece.rindex(" ")] if first + LONGEST < len(sentence) else piece).strip()
