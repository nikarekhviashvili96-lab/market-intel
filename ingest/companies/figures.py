"""A company's figures as reported (ADR-0119 §1; SPEC-0026 REQ-2603; PLAN-0017 T1): each with its document, its place in it, its
period and its date, and the choice between two reports of one figure — the newest filing wins, the first value stays.

`from_sec` turns the SEC's company facts into these figures through the mapping file. The names of the SEC's fields are from
memory, as in ingest/companies/prove.py, until its first run.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from ingest.companies.registry import Line, Mapping

FORMS = {"10-K": ("annual", False), "10-K/A": ("annual", True), "10-Q": ("quarterly", False), "10-Q/A": ("quarterly", True)}
UNITS = {"money": "USD", "shares": "shares", "rate": "pure"}
_DAY = dt.timedelta(days=1)
_YEAR_DAYS = range(350, 381)  # a fiscal year has 52 or 53 weeks, or twelve months
_ABOUT = dt.timedelta(days=10)  # how far the same quarter's end may move from year to year


@dataclass(frozen=True)
class Document:
    id: str
    kind: str  # "annual" or "quarterly"
    filed: dt.date
    link: str
    amends: bool = False
    way: str = "sec"  # ADR-0119: sec, xbrl_org, saras, pdf


@dataclass(frozen=True)
class Figure:
    line: str
    value: Decimal
    end: dt.date  # the last day of the period, or the day it stands at
    document: Document
    place: str  # the source's own name for it: a tag, or the tags it is added up from
    start: dt.date | None = None  # none for what stands at a day
    segment: str | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.value, Decimal) or not self.value.is_finite():
            raise TypeError(f"{self.line}: a figure is a Decimal")

    @property
    def is_added_up(self) -> bool:
        return " " in self.place


@dataclass(frozen=True)
class Reported:
    """One line at one period: as last reported, and as first reported."""

    last: Figure
    first: Figure

    @property
    def restated(self) -> bool:
        """The company changed the figure. (Another value under another name of the source is not called restated.)"""
        return self.last.value != self.first.value and self.last.place == self.first.place


@dataclass(frozen=True)
class Column:
    """What a measure is calculated for: a fiscal year, or the last twelve months (intent §7 question 6): that year, plus the
    current year to date, minus the same part of the year before."""

    start: dt.date  # of the fiscal year
    end: dt.date
    to_date: dt.date | None = None  # the end of the current year to date
    before: dt.date | None = None  # the end of the same part of the year before; none when that is not stored

    @property
    def is_last_twelve_months(self) -> bool:
        return self.to_date is not None

    @property
    def at(self) -> dt.date:
        return self.to_date or self.end

    @property
    def opening(self) -> dt.date | None:
        return self.before if self.to_date else self.start - _DAY

    @property
    def fiscal_year(self) -> int:
        """The calendar year it ends in; a year of 52 or 53 weeks may end a few days into the next month."""
        return (self.end - dt.timedelta(days=7)).year

    @property
    def end_month(self) -> int:
        return (self.end - dt.timedelta(days=7)).month


def _newest(figure: Figure) -> tuple[dt.date, bool, str]:
    return figure.document.filed, figure.document.amends, figure.document.id


class Figures:
    """All figures of one company. Nothing in it is ever changed or left out."""

    def __init__(self, figures: Iterable[Figure]) -> None:
        self.all = tuple(figures)
        self._by: dict[tuple[str, str | None, dt.date | None, dt.date], list[Figure]] = {}
        for figure in self.all:
            self._by.setdefault((figure.line, figure.segment, figure.start, figure.end), []).append(figure)
        for key, found in self._by.items():
            found.sort(key=_newest)
            if len({(figure.document.id, figure.value) for figure in found}) != len({figure.document.id for figure in found}):
                raise ValueError(f"{key[0]}: one document gives two values for one period")
        self.segments = sorted({figure.segment for figure in self.all if figure.segment})
        self._days = {figure.end for figure in self.all if figure.start is None and figure.segment is None and figure.line != "shares_outstanding"}
        self._periods = {(figure.start, figure.end) for figure in self.all if figure.start and figure.segment is None}
        self.years = self._years()

    def get(self, line: str, start: dt.date | None, end: dt.date, segment: str | None = None) -> Reported | None:
        found = self._by.get((line, segment, start, end))
        return Reported(found[-1], found[0]) if found else None

    def has_period(self, start: dt.date | None, end: dt.date) -> bool:
        """Whether anything at all is stored for it."""
        return (start, end) in self._periods if start else end in self._days

    def latest(self, line: str, day: dt.date) -> Reported | None:
        ends = [end for name, segment, start, end in self._by if name == line and segment is None and start is None and end <= day]
        return self.get(line, None, max(ends)) if ends else None

    def _years(self) -> tuple[Column, ...]:
        """The fiscal years of the annual reports, oldest first; of two years with one end the newest filing's."""
        found: dict[dt.date, Figure] = {}
        for figure in sorted(self.all, key=_newest):
            if figure.start and figure.document.kind == "annual" and (figure.end - figure.start).days + 1 in _YEAR_DAYS:
                found[figure.end] = figure
        return tuple(Column(figure.start, end) for end, figure in sorted(found.items()) if figure.start)

    def prior(self, column: Column) -> Column | None:
        """The same column one year before; none when the year before is not stored, or does not touch this one."""
        year = next((year for year in self.years if year.end == column.start - _DAY), None)
        if year is None or column.to_date is None:
            return year
        before = self._same_part(year, column.before)
        return Column(year.start, year.end, column.before, before) if before else None

    def _same_part(self, year: Column, day: dt.date | None) -> dt.date | None:
        """The end of the part of `year` that ends one year before `day`."""
        if day is None:
            return None
        ends = [end for start, end in self._periods if start == year.start and abs(day - dt.timedelta(days=365) - end) <= _ABOUT and end < year.end]
        return min(ends, key=lambda end: abs(day - dt.timedelta(days=365) - end), default=None)

    def last_twelve_months(self) -> Column | None:
        """The last fiscal year itself when no quarterly report followed it."""
        if not self.years:
            return None
        year = self.years[-1]
        ends = [figure.end for figure in self.all if figure.document.kind == "quarterly" and figure.start == year.end + _DAY and figure.segment is None]
        return Column(year.start, year.end, max(ends), self._same_part(year, max(ends))) if ends else year

    def columns(self) -> list[Column]:
        """Five fiscal years, and the last twelve months when they are not the last year (intent §7 question 8)."""
        last = self.last_twelve_months()
        return [*self.years[-5:], *([last] if last and last.is_last_twelve_months else [])]


# ── from the SEC's company facts ───────────────────────────────────────────────────────────────────────────────────
def from_sec(facts: dict[str, Any], cik: int, lines: dict[str, Line], names: Mapping) -> list[Figure]:
    """The figures of the annual and quarterly reports. Within one document a line is taken the first way whose tags all
    stand there for the same period; a figure without a filing date, a form or a number is not taken at all."""
    documents: dict[str, Document] = {}
    values: dict[tuple[str, str, str], dict[tuple[dt.date | None, dt.date], Decimal]] = {}  # (document, unit, tag) → period → value
    for space, tags in facts["facts"].items():
        for tag, about in tags.items():
            for unit, rows in about["units"].items():
                for row in rows:
                    document, period, value = _document(row, cik), _period(row), row.get("val")
                    if document and period and isinstance(value, int | Decimal) and not isinstance(value, bool):
                        documents[document.id] = document
                        name = tag if space == "us-gaap" else f"{space}:{tag}"
                        if values.setdefault((document.id, unit, name), {}).setdefault(period, Decimal(value)) != value:
                            raise ValueError(f"{name}: one document gives two values for one period")
    found = []
    for document in documents.values():
        for line in lines.values():
            taken: set[tuple[dt.date | None, dt.date]] = set()
            for way in names.ways[line.id]:
                parts = [(sign, values.get((document.id, UNITS[line.unit], tag), {})) for sign, tag in way]
                for period in set(parts[0][1]).intersection(*(part for _, part in parts[1:])) - taken:
                    if (period[0] is not None) == (line.period == "flow"):
                        taken.add(period)
                        value = sum((sign * part[period] for sign, part in parts), Decimal(0))
                        place = " ".join(f"{'+' if sign > 0 else '-'} {tag}" for sign, tag in way).removeprefix("+ ")
                        found.append(Figure(line.id, value, period[1], document, place, period[0]))
    return found


def _document(row: dict[str, Any], cik: int) -> Document | None:
    number, form, filed = row.get("accn"), row.get("form"), _date(row.get("filed"))
    if not isinstance(number, str) or not number or form not in FORMS or filed is None:
        return None
    kind, amends = FORMS[form]
    return Document(number, kind, filed, f"https://www.sec.gov/Archives/edgar/data/{cik}/{number.replace('-', '')}/", amends)


def _period(row: dict[str, Any]) -> tuple[dt.date | None, dt.date] | None:
    end, start = _date(row.get("end")), _date(row.get("start"))
    return (start, end) if end and (start or "start" not in row) else None


def _date(text: Any) -> dt.date | None:
    try:
        return dt.date.fromisoformat(text)
    except (TypeError, ValueError):
        return None
