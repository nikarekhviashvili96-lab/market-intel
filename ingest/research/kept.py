"""The text of one document as the reader keeps it, and what is looked up in it: places, links, a literal search.

`Text.find` compares folded letters (case, width, quotation marks, dashes) but answers with places of the text itself. It
is a plain search: nothing the model writes is ever a pattern.
"""

from __future__ import annotations

import json
import re
import unicodedata
from bisect import bisect_left, bisect_right
from functools import cached_property
from itertools import accumulate
from pathlib import Path
from typing import Any

import httpx

from ingest.research import extract, fetch
from ingest.research.text import fold

_LONGEST_FORM = 4  # letters one letter may become: "ﬁ" two, "…" three; a rare one that becomes 18 stays as it is


def _folded(c: str) -> str:
    if c.isspace():
        return " "
    form = fold(unicodedata.normalize("NFKC", fold(c).casefold()))
    return form if 0 < len(form) <= _LONGEST_FORM else c


def _table(text: str) -> dict[int, str]:
    return {ord(c): _folded(c) for c in set(text)}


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


def _place_of(link: list[Any]) -> int:
    return link[0]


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
