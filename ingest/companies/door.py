"""THE DOOR (SPEC-0028 REQ-2831; PLAN-0019 T2a): the one way a company's yearly figures come in, whatever they are read from.

Each source is one module of ingest/companies/sources/ with one object, `SOURCE`, that answers four questions: does it know this company, which years has it,
what are the figures of one year, each with where it stands, and when was it last read. The modules found there, in the order of their `place`, ARE the list:
a new source is one new file, and nothing outside it knows its name. The order the owner approved: the SEC (1), filings.xbrl.org (2), a country's own
database (3), a PDF (4).

A company's figures come from ONE source, the first that has any. Another one fills a year that source lacks only under the same accounting rules and in
the same currency, and each such figure says where it is from. Where two sources give one year differently, the first one's figure stays and says so:
nothing is averaged, and nothing is hidden.
"""

from __future__ import annotations

import datetime as dt
import importlib
import pkgutil
from collections.abc import Mapping as Dictionary
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from typing import Any, Protocol

from ingest.companies.figures import CORE, Figure, Figures, Gap
from ingest.companies.registry import Line, Mapping


@dataclass(frozen=True)
class Company:
    """What a source is told of the company it is asked for."""

    cik: int
    name: str
    year_end_month: int
    rules: str  # us_gaap or ifrs
    currency: str
    collected: Any  # the SEC's collected figures of it, as they were answered
    lines: dict[str, Line]
    names: Mapping  # of its accounting rules
    since: dt.date
    last_read: Dictionary[str, dt.datetime] = field(default_factory=dict)  # the way in → when its newest stored report was read


@dataclass(frozen=True)
class Year:
    """One fiscal year as one source gives it."""

    end: dt.date
    rules: str
    currency: str
    figures: tuple[Figure, ...]
    gaps: tuple[Gap, ...] = ()


class Source(Protocol):
    place: int  # in the order
    way: str  # the word of the stored documents: sec, xbrl_org, saras, pdf
    words: str  # its name on the page

    def knows(self, company: Company) -> bool: ...

    def years(self, company: Company) -> Sequence[dt.date]: ...

    def year(self, company: Company, end: dt.date) -> Year | None: ...

    def last_read(self, company: Company) -> dt.datetime | None: ...


def sources() -> tuple[Source, ...]:
    """The list, in its order."""
    from ingest.companies import sources as folder

    found = [importlib.import_module(f"{folder.__name__}.{module.name}").SOURCE for module in pkgutil.iter_modules(folder.__path__)]
    places = [one.place for one in found]
    if len({*places}) != len(places):
        raise ValueError("two sources stand at one place of the order")
    return tuple(sorted(found, key=lambda one: one.place))


def read(company: Company, order: Sequence[Source] | None = None) -> Figures:
    """The company's yearly figures by the rule above; without any source that has a year, none."""
    first, kept, gaps, held = None, [], [], set()
    for source in sources() if order is None else order:
        if not source.knows(company):
            continue
        for end in source.years(company):
            year = source.year(company, end)
            if year is None or (year.rules, year.currency) != (company.rules, company.currency):
                continue
            if first is None:
                first = source
            if source is first:
                kept += year.figures
                gaps += year.gaps
                held.add(end)
            elif end not in held:
                kept += [replace(figure, note="; ".join(filter(None, (f"from {source.words}", figure.note)))) for figure in year.figures]
                gaps += year.gaps
                held.add(end)
            else:
                kept = _beside(kept, year, source.words)
    return Figures(kept, gaps)


def _beside(kept: list[Figure], year: Year, words: str) -> list[Figure]:
    """The figures of the first source, each main one that another source gives differently with that said."""
    other = {(figure.line, figure.start, figure.end): figure.value for figure in year.figures if figure.end == year.end and figure.line in (*CORE, "total_assets", "equity")}

    def said(figure: Figure) -> Figure:
        value = other.get((figure.line, figure.start, figure.end))
        if value is None or value == figure.value or figure.segment:
            return figure
        return replace(figure, note="; ".join(filter(None, (figure.note, f"{words} gives {value:,f}"))))
    return [said(figure) for figure in kept]
