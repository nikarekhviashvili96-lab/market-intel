"""The text of one document as the reader keeps it, and what is looked up in it: places, links, a literal search.

`Text.find` compares folded letters (case, width, quotation marks, dashes) but answers with places of the text itself. It
is a plain search: nothing the model writes is ever a pattern.

`Text.passage` cuts the whole article or paragraph around a quotation, for a reviewer that must have it before its eyes
when it doubts a statement (the owner's order of 2026-12-28, point 6).
"""

from __future__ import annotations

import json
import re
import unicodedata
from bisect import bisect_left, bisect_right
from collections.abc import Sequence
from dataclasses import dataclass
from functools import cached_property, lru_cache
from itertools import accumulate
from pathlib import Path
from typing import Any

import httpx

from ingest.research import extract, fetch
from ingest.research import text as t
from ingest.research.text import fold

MOST_AROUND = 6_000  # characters of a passage
MOST_PLACES = 20  # of one quotation that are judged; a page may repeat a sentence thousands of times
LOOK_BACK = 20_000  # characters before a quotation in which its article's heading is looked for
_PIECE, _LONGEST_PIECE = 1_000, 5_000  # characters of a line that are folded at once to find a place in it

_LONGEST_FORM = 4  # letters one letter may become: "ﬁ" two, "…" three; a rare one that becomes 18 stays as it is


def _folded(c: str) -> str:
    if c.isspace():
        return " "
    form = fold(unicodedata.normalize("NFKC", fold(c).casefold()))
    return form if 0 < len(form) <= _LONGEST_FORM else c


@lru_cache(maxsize=20_000)
def _stands_alone(c: str) -> bool:
    """A letter, a digit or an ASCII mark that no neighbour changes when a text is folded: a line may be cut before it."""
    if c.isascii():
        return c.isprintable() and c != " "
    forms = unicodedata.normalize("NFKC", c)
    return all(unicodedata.category(f) in ("Lu", "Ll", "Lo", "Nd") and not "\u1100" <= f <= "\u11ff" for f in forms)


def _table(text: str) -> dict[int, str]:
    return {ord(c): _folded(c) for c in set(text)}


@dataclass(frozen=True)
class Passage:
    """The article or paragraph a quotation stands in: [start, end) of the document's text."""

    start: int
    end: int
    heading: str  # what it stands under, as the outline says it; "" when no heading is before it
    is_cut: bool  # the article is longer than MOST_AROUND: this is the piece of it around the quotation


class Text:
    def __init__(self, folder: Path, number: int, address: str) -> None:
        found = json.loads(_file(folder, number).read_text(encoding="utf-8"))
        self.title: str = found["title"]
        self.text: str = found["text"]
        self.outline: list[list[Any]] = found["outline"]
        self._links, self._base = found["links"], httpx.URL(address)
        # the stretches of a PDF that are a table nobody can vouch for (extract.table_stretches), in their order
        self.tables: list[tuple[int, int]] = [(start, end) for start, end in found.get("tables", ())]
        if found["base"]:
            self._base = _joined(self._base, found["base"]) or self._base
        self._cut: dict[int, tuple[list[int], list[int]]] = {}  # line → its pieces

    def links(self, start: int, end: int) -> list[tuple[int, str, str]]:
        """Place, address and words of the links of a piece that lead to a plain https address."""
        found = []
        for place, address, words in self._links[bisect_left(self._links, start, key=_place_of):bisect_left(self._links, end, key=_place_of)]:
            url = _joined(self._base, address)
            if url is not None:
                found.append((place, str(url), words))
        return found

    def tables_in(self, start: int, end: int) -> list[tuple[int, int]]:
        """The table stretches that the piece [start, end) touches."""
        return [(a, b) for a, b in self.tables if a < end and start < b]

    @cached_property
    def _search(self) -> tuple[str, list[int], list[int]]:
        """The folded text; and where a letter became several, the place after it and how many more there are by then."""
        table = _table(self.text)
        longer = "".join(re.escape(chr(c)) for c, form in table.items() if len(form) > 1)
        if not longer:
            return self.text.translate(table), [], []
        met = [(m.start(), len(table[ord(m[0])]) - 1) for m in re.finditer(f"[{longer}]", self.text)]
        more = list(accumulate(extra for _, extra in met))
        ends = [place + 1 + sum_ for (place, _), sum_ in zip(met, more)]  # in the folded text
        return self.text.translate(table), ends, more

    def _place(self, folded: int) -> int:
        """The place in the text of a place in the folded text."""
        _, ends, more = self._search
        n = bisect_right(ends, folded)
        place = folded - (more[n - 1] if n else 0)
        if n < len(ends):  # inside a letter that became several: the letter itself
            place = min(place, ends[n] - 1 - more[n])
        return place

    def find(self, wanted: str, first: int, most: int) -> tuple[int, list[tuple[int, int]]]:
        """How often the text stands there, and from the `first` of these places (counted from 1) at most `most`, each
        from and to."""
        folded = self._search[0]
        needle = wanted.translate(_table(wanted))
        count = folded.count(needle)
        found: list[tuple[int, int]] = []
        at = -len(needle)
        for n in range(1, min(count, first + most - 1) + 1):
            at = folded.find(needle, at + len(needle))
            if n >= first:
                found.append((self._place(at), self._place(at + len(needle) - 1) + 1))
        return count, found

    # ── a quotation and what stands around it ──────────────────────────────────────────────────────────────────────
    @cached_property
    def _lines(self) -> tuple[str, list[int], list[int]]:
        """The text as the check compares it (text.fold, on one line), and where each of its lines begins there and here."""
        folded, there, here = [], [], []
        at = place = 0
        for line in self.text.split("\n"):
            said = t.flat(fold(line))
            if said:
                folded.append(said)
                there.append(at)
                here.append(place)
                at += len(said) + 1
            place += len(line) + 1
        return " ".join(folded), there, here

    def _pieces(self, n: int) -> tuple[list[int], list[int]]:
        """Where the pieces of a line begin, in the folded line and in the line itself; made once for a line. A piece is
        cut where folding it alone gives what folding the line gives; after _LONGEST_PIECE anywhere, and then a place may
        be a few letters off."""
        if n not in self._cut:
            start = self._lines[2][n]
            line = self.text[start:self._line_end(start)]
            there, here, at = [0], [0], _PIECE
            while at < len(line):
                last = here[-1]
                if at - last < _LONGEST_PIECE and not (_stands_alone(line[at]) and (line[at - 1].isspace() or _stands_alone(line[at - 1]))):
                    at += 1
                    continue
                said = there[-1] + len(fold(line[last:at]))
                there.append(said + (said > 0 and line[at - 1].isspace()))
                here.append(at)
                at += _PIECE
            self._cut[n] = there, here
        return self._cut[n]

    def _in_text(self, folded: int, is_end: bool) -> int:
        """The place in the text of a place in the folded one."""
        _, lines_there, lines_here = self._lines
        n = bisect_right(lines_there, folded - is_end) - 1
        there, here = self._pieces(n)
        wanted = folded - lines_there[n]
        p = max(0, bisect_right(there, wanted - is_end) - 1)
        start = lines_here[n] + here[p]
        piece = self.text[start:lines_here[n] + here[p + 1] if p + 1 < len(here) else self._line_end(start)]

        def reached(length: int) -> int:
            return there[p] + len(fold(piece[:length]))

        if is_end:  # the shortest beginning of the line that holds the quotation whole
            return start + bisect_left(range(len(piece)), wanted, key=reached)
        return start + max(0, bisect_right(range(len(piece)), wanted, key=reached) - 1)  # the longest one before it

    def _in_folded(self, place: int) -> int:
        """The place in the folded text that a place in the text has reached."""
        _, lines_there, lines_here = self._lines
        n = bisect_right(lines_here, place) - 1
        if n < 0:
            return 0
        there, here = self._pieces(n)
        within = place - lines_here[n]
        p = bisect_right(here, within) - 1
        return lines_there[n] + there[p] + len(fold(self.text[lines_here[n] + here[p]:min(place, self._line_end(lines_here[n]))]))

    def _line_end(self, start: int) -> int:
        end = self.text.find("\n", start)
        return end if end >= 0 else len(self.text)

    def quote_places(self, quote: str, read: Sequence[tuple[int, int]] = ()) -> list[tuple[int, int]]:
        """Where a quotation stands in the text, found as the check finds it: letter forms, spaces and line ends aside. At
        most MOST_PLACES of them: first those inside the pieces `read`, then the others, each in the text's order."""
        pieces = sorted((self._in_folded(a), self._in_folded(b)) for a, b in read)
        reach = list(accumulate((end for _, end in pieces), max))  # how far the pieces that begin by then go
        inside: list[tuple[int, int]] = []
        others: list[tuple[int, int]] = []
        for i, j in t.places(t.flat(fold(quote)), self._lines[0]):
            n = bisect_right(pieces, i, key=_place_of)
            kind = inside if n and reach[n - 1] >= j else others
            if len(kind) < MOST_PLACES:
                kind.append((i, j))
            if len(inside if pieces else others) == MOST_PLACES:
                break
        return [(self._in_text(i, False), self._in_text(j, True)) for i, j in (inside + others)[:MOST_PLACES]]

    def around(self, start: int, end: int, most: int = MOST_AROUND) -> Passage:
        """From the heading before [start, end) to the next one after it; where that is longer than `most`, the piece of
        it around [start, end), which is whole in it. Headings with nothing between them ("Chapter II", "Article 5",
        "Fees") are one."""
        last_heading = n = bisect_right(self.outline, start, key=_place_of) - 1
        while n > 0 and not self.text[self._line_end(self.outline[n - 1][0]):self.outline[n][0]].strip():
            n -= 1
        after = bisect_left(self.outline, end, key=_place_of)
        first = self.outline[n][0] if n >= 0 else 0
        last = self.outline[after][0] if after < len(self.outline) else len(self.text)
        heading = " — ".join(words for _, words in self.outline[max(n, last_heading - 2):last_heading + 1]) if n >= 0 else ""
        if last - first <= most:
            return Passage(first, max(end, first + len(self.text[first:last].rstrip())), heading, False)
        room = max(0, most - (end - start))
        before = max(min(start - first, room // 2), room - (last - end))
        a, b = start - before, end + room - before
        if a > first:  # no piece of a word at either edge
            space = re.search(r"\s+", self.text[a - 1:start])
            a = a - 1 + space.end() if space else start
        if b < last:
            space = re.search(r"\s+\S*$", self.text[end:b + 1])
            b = end + space.start() if space else end
        return Passage(a, max(end, a + len(self.text[a:b].rstrip())), heading, True)

    def passage(self, quote: str, read: Sequence[tuple[int, int]] = (), article: str | None = None,
                most: int = MOST_AROUND) -> Passage | None:
        """The passage around a quotation, or None when it does not stand in the text. Where it stands more than once: a
        place inside the pieces its session `read`, then one that `article` heads, then the first. At most `most` characters around it."""
        said = len(fold(quote))

        def misses(place: tuple[int, int]) -> tuple[bool, bool]:
            i, j = place
            return not any(a <= i and j <= b for a, b in read), article is None or not self._heads(article, i, j, said)

        places = self.quote_places(quote, read)
        return self.around(*min(places, key=misses), most) if places else None

    def _heads(self, article: str, start: int, end: int, said: int) -> bool:
        """The article heads the quotation at [start, end), which has `said` letters when folded."""
        first = max(self.around(start, end, len(self.text)).start, start - LOOK_BACK)
        is_in_a_line = first > 0 and self.text[first - 1] != "\n"
        above = fold(("- " if is_in_a_line else "") + self.text[first:end])  # what begins inside a line is no heading
        at = len(above) - said
        return t.article_is(article, at, len(above), t.headings(above))


def _place_of(entry: Sequence[Any]) -> int:
    return entry[0]


def _joined(base: httpx.URL, address: str) -> httpx.URL | None:
    try:
        return fetch.plain(str(base.join(address.strip())))
    except (httpx.InvalidURL, fetch.NotRead, ValueError):
        return None


def _file(folder: Path, number: int) -> Path:
    return folder / f"document-{number}.json"


def keep(folder: Path, number: int, found: dict[str, Any]) -> None:
    _file(folder, number).write_text(json.dumps(found, ensure_ascii=False), encoding="utf-8", newline="\n")


def search_text(wanted: object) -> str | None:
    """What to look for, on one line and without hidden characters, when it has 2 to 100 characters."""
    if not isinstance(wanted, str) or len(wanted) > 1_000:
        return None
    said = " ".join(extract.clean(wanted).split())
    return said if 2 <= len(said) <= 100 else None
