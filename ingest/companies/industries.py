"""The proposal of a company's playbook, with its reason in one sentence (SPEC-0026 REQ-2611, REQ-2622; intent §7 question 19; PLAN-0017
T6). The first comes from the industry code of the company's SEC record, through industries.json; the second, where the figures
have segments, from another segment that makes at least a quarter of revenue and whose name tells its industry. The owner's
choice is his own row and is never written here.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path

from ingest.companies import playbooks
from ingest.companies.figures import Figures
from ingest.companies.registry import Registry, RegistryError, read
from ingest.companies.sentences import percent

FILE = Path(__file__).resolve().parent / "industries.json"
SECOND_FROM = Decimal("0.25")  # of revenue
_CODE = re.compile(r"[0-9]{4}")


@dataclass(frozen=True)
class Proposal:
    playbook: str
    second: str | None
    reason: str


@dataclass(frozen=True)
class Codes:
    first: str
    last: str
    name: str
    playbook: str | None


@dataclass(frozen=True)
class Industries:
    books: dict[str, playbooks.Playbook]
    codes: tuple[Codes, ...]
    words: dict[str, str]  # a word in a segment's name → its playbook

    def propose(self, code: str, figures: Figures | None) -> Proposal | None:
        """None when no playbook fits. Only for an ordinary company: a financial one gets none of the five."""
        of = next((row for row in self.codes if row.first <= code.zfill(4) <= row.last), None)
        if of is None or of.playbook is None:
            return None
        reason = f"The SEC lists the company under industry code {code.zfill(4)} ({of.name}), which fits the playbook “{self.books[of.playbook].title}”"
        second = self.second(of.playbook, figures) if figures else None
        if second is None:
            return Proposal(of.playbook, None, f"{reason}.")
        book, segment, share, year = second
        return Proposal(of.playbook, book, f"{reason}, and its segment “{segment}” made {percent(share)} of the revenue of fiscal {year},"
                                           f" which fits “{self.books[book].title}”.")

    def second(self, first: str, figures: Figures) -> tuple[str, str, Decimal, int] | None:
        """The largest segment of the last fiscal year with a quarter of revenue or more that belongs to another playbook."""
        if not figures.years:
            return None
        year = figures.years[-1]
        whole, found = figures.get("revenue", year.start, year.end), []
        for segment in figures.segments:
            part, book = figures.get("revenue", year.start, year.end, segment), self.of_segment(segment)
            if whole and part and whole.last.value > 0 and book not in (None, first) and part.last.value >= SECOND_FROM * whole.last.value:
                found.append((part.last.value / whole.last.value, segment, book))
        if not found:
            return None
        share, segment, book = max(found)
        # the name comes from outside and is shown to the owner: plain and short
        return book, " ".join(re.sub(r"[^\w&,.'() -]", " ", segment).split())[:100], share, year.fiscal_year

    def of_segment(self, segment: str) -> str | None:
        """The one playbook its name speaks of; none when it speaks of no industry or of two."""
        books = {book for word, book in self.words.items() if re.search(rf"\b{re.escape(word)}\b", segment, re.IGNORECASE)}
        return books.pop() if len(books) == 1 else None


def load(registry: Registry, path: Path = FILE, folder: Path = playbooks.FOLDER) -> Industries:
    books, found = playbooks.load(registry, folder), read(path)
    if not isinstance(found.get("proof"), str) or not found["proof"].strip():
        raise RegistryError(f"{path.name} does not say whether its codes are proven")
    codes: list[Codes] = []
    for row in found["codes"]:
        if set(row) != {"from", "to", "name", "playbook"} or not _CODE.fullmatch(row["from"]) or not _CODE.fullmatch(row["to"]) or row["from"] > row["to"] or not row["name"].strip():
            raise RegistryError(f"{path.name}: the codes {row.get('from')} to {row.get('to')} are not whole")
        if row["playbook"] is not None and row["playbook"] not in books:
            raise RegistryError(f"{path.name}: there is no playbook {row['playbook']!r}")
        if any(before.first <= row["from"] and row["to"] <= before.last for before in codes):
            raise RegistryError(f"{path.name}: the codes {row['from']} to {row['to']} can never count, a row above holds them")
        codes.append(Codes(row["from"], row["to"], row["name"], row["playbook"]))
    if unnamed := set(books) - {row.playbook for row in codes}:
        raise RegistryError(f"{path.name}: no code leads to {', '.join(sorted(unnamed))}")
    words: dict[str, str] = {}
    for book, of in found["segment_words"].items():
        if book not in books or set(of) & set(words):
            raise RegistryError(f"{path.name}: the words of {book!r} belong to no playbook, or to two")
        words |= dict.fromkeys(of, book)
    return Industries(books, tuple(codes), words)
