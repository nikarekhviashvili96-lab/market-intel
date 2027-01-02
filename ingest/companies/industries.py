"""The proposal of a company's playbook, with its reason in one sentence (SPEC-0026 REQ-2611, REQ-2622; intent §7 question 19; PLAN-0017
T6). The first comes from the industry code of the company's SEC record, through industries.json; the second, where the figures
have segments, from another segment that makes at least a quarter of revenue and whose name tells its industry. The owner's
choice is his own row and is never written here.

When none fits, that is a proposal too, with the playbook "none" and its reason: a row can never be changed or deleted, so only a
newer one can take an older proposal back. Whoever reads the rows treats "none" as no playbook.

The same code tells which groups of the published references may stand beside the company; outside them there is no reference.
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
OUTSIDE = f"{playbooks.NO_REFERENCE}the industry code does not place the company in one of the groups quoted here"
BANKS = "A financial company: it comes with the banks' method, and none of the five playbooks is for it."
SECOND_FROM = Decimal("0.25")  # of revenue
# SIC codes of finance: the first two digits → what it is. From memory, like every name of the SEC's data until T0's run. Real
# estate operators (65) are ordinary companies here. The code alone settles nothing: what a company IS says ingest/companies/kinds.py, from the code
# and the accounts together. Here it is only which companies may stand beside each other as peers before their accounts were read.
FINANCIAL = {"60": "bank", "63": "insurer", "61": "other", "62": "other", "64": "other", "67": "other"}
NOT_FINANCIAL = ("6794",)  # patent owners and lessors
NO_BANKS_CODE = "609"  # services around deposits: trust companies and payment networks stand there, so this code makes no bank
_CODE = re.compile(r"[0-9]{4}")


def financial_kind(industry_code: str) -> str | None:
    code = industry_code.zfill(4)
    return None if code in NOT_FINANCIAL or code.startswith(NO_BANKS_CODE) else FINANCIAL.get(code[:2])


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
    groups: tuple[str, ...]


@dataclass(frozen=True)
class Industries:
    books: dict[str, playbooks.Playbook]
    codes: tuple[Codes, ...]
    words: dict[str, str]  # a word in a segment's name → its playbook

    def of_code(self, code: str) -> Codes | None:
        return next((row for row in self.codes if row.first <= code.zfill(4) <= row.last), None)

    def reference(self, code: str, measure: playbooks.PlaybookMeasure) -> tuple[str, str]:
        """The reference that may stand beside a company with this code, in words, or "" and the reason why there is none."""
        if measure.reference is None:
            return "", measure.no_reference
        of = self.of_code(code)
        if of is None or not of.groups or not set(of.groups) <= set(measure.reference.groups):
            return "", OUTSIDE
        return playbooks.compared(measure.reference, of.groups), ""

    def propose(self, code: str, figures: Figures | None) -> Proposal:
        """For an ordinary company; a financial one gets none of the five."""
        of = self.of_code(code)
        if of is None or of.playbook is None:
            named = f" ({of.name})" if of else ""
            return Proposal(playbooks.NONE, None, f"The SEC lists the company under industry code {code.zfill(4)}{named}, which none of the five playbooks fits.")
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
        if set(row) != {"from", "to", "name", "playbook", "groups"} or not isinstance(row["groups"], list):
            raise RegistryError(f"{path.name}: the codes {row.get('from')} to {row.get('to')} are not whole")
        if not _CODE.fullmatch(row["from"]) or not _CODE.fullmatch(row["to"]) or row["from"] > row["to"] or not row["name"].strip():
            raise RegistryError(f"{path.name}: the codes {row.get('from')} to {row.get('to')} are not whole")
        if row["playbook"] is not None and row["playbook"] not in books:
            raise RegistryError(f"{path.name}: there is no playbook {row['playbook']!r}")
        if any(before.first <= row["from"] and row["to"] <= before.last for before in codes):
            raise RegistryError(f"{path.name}: the codes {row['from']} to {row['to']} can never count, a row above holds them")
        quoted = [set(measure.reference.groups) for measure in (books[row["playbook"]].measures if row["playbook"] else ()) if measure.reference]
        if row["groups"] and (len(set(row["groups"])) != len(row["groups"]) or not quoted or any(not set(row["groups"]) <= groups for groups in quoted)):
            raise RegistryError(f"{path.name}: the codes {row['from']} to {row['to']} name a group its playbook does not quote")
        codes.append(Codes(row["from"], row["to"], row["name"], row["playbook"], tuple(row["groups"])))
    if unnamed := set(books) - {row.playbook for row in codes}:
        raise RegistryError(f"{path.name}: no code leads to {', '.join(sorted(unnamed))}")
    words: dict[str, str] = {}
    for book, of in found["segment_words"].items():
        if book not in books or set(of) & set(words):
            raise RegistryError(f"{path.name}: the words of {book!r} belong to no playbook, or to two")
        words |= dict.fromkeys(of, book)
    return Industries(books, tuple(codes), words)
