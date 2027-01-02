"""A company's figures as reported (ADR-0119 §1; SPEC-0026 REQ-2603; PLAN-0017 T1): each with its document, its place in it, its
period and its date, and the choice between two reports of one figure — the newest filing wins, the first value stays.

`from_sec` turns the SEC's company facts into these figures through the mapping file. The names of the SEC's fields were seen in
its answers of 2026-12-29 (docs/domain/companies-sources.md).
"""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Collection, Iterable, Iterator
from dataclasses import dataclass, field, replace
from decimal import Decimal
from itertools import combinations
from typing import Any

from ingest.companies.registry import Line, Mapping, Way

FORMS = {"10-K": ("annual", False), "10-K/A": ("annual", True), "10-KT": ("annual", False), "10-KT/A": ("annual", True),  # KT: a change of the fiscal year
         "10-Q": ("quarterly", False), "10-Q/A": ("quarterly", True)}
FOREIGN_FORMS = ("20-F", "20-F/A", "40-F", "40-F/A")  # the annual reports of companies from other countries
ELSEWHERE = ("6-K", "6-K/A")  # where a company that files a 40-F may leave its yearly statements; most of these hold something else
CORE = ("revenue", "net_income", "operating_cash_flow")  # the flows every report has: they say which periods are its own
UNITS = {"money": "USD", "shares": "shares", "rate": "pure"}
COUNTED_AS_NONE = "counted as none"
EXACT, PROVEN_NONE, UNNAMED = 0, 1, 2
SMALLER = "is smaller than its own part"  # an amount proven not to be what its name says: the gap says so, and so does the check that needed it  # how a line is read from one document: every part named; a part proven to be none; a part that is not named left out and said
COVER, WEIGHTED = "shares_outstanding", "weighted_shares"
NO_WHOLE_COUNT = "a count of the shares of the whole company"  # what is missing where the cover's count is not taken
# The cover's count against the weighted average of the same report: taken between three quarters and five quarters of it. In the 84 reports of
# Microsoft, Walmart and Boeing filed since 2019-12-29 it lies between 0.98 and 1.16 (1.16: Boeing sold 112.5 million new shares late in 2024).
# A class that holds more than three quarters of all shares passes; docs/domain/companies-first-comparison.md says so under "Not verified".
SHARES_NEAR = (Decimal("0.75"), Decimal("1.25"))
# What one reading may bring at most: stored rows can never be deleted. Reckoned for a large company over seven years: one annual and
# three quarterly reports a year are about 29, with amendments some 40; each gives our 36 lines over a period for at most four periods
# and our 23 lines at a day for three days, about 200 figures, so about 6,000 in all; a sum of dollars has at most 13 digits.
MOST_REPORTS = 100
MOST_FIGURES = 32_000  # 73 lines since the review of PLAN-0018 T2: seven years of quarterly reports of a company that files every line come to 30,276
MOST_DIGITS = 15  # before the point: less than a thousand million million
MOST_DECIMALS = 12  # after it: only rates have any
_NUMBER = re.compile(r"[0-9]{10}-[0-9]{2}-[0-9]{6}")  # the SEC's number of a filing; it becomes a part of the link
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
    form: str = ""  # the source's own word: 10-K, 10-Q/A


@dataclass(frozen=True)
class Figure:
    line: str
    value: Decimal
    end: dt.date  # the last day of the period, or the day it stands at
    document: Document
    place: str  # the source's own name for it: a tag, or the tags it is added up from
    start: dt.date | None = None  # none for what stands at a day
    segment: str | None = None
    note: str = ""  # what must be said beside it
    stand_in: bool = False  # preferred shares at their balance-sheet amount, a part counted as none or under a wider name, or debt without finance leases that are not named
    weak: bool = False  # a stand-in that leaves out a part nothing proves to be none: the last choice, also among stand-ins
    # Two things a reading holds in memory and the store has no place for (SPEC-0027 §4o); neither makes two figures differ.
    # The amount under each of the source's names the figure is added up from, with its sign: `from_sec` keeps them.
    named: tuple[tuple[int, str, Decimal], ...] = field(default=(), compare=False)
    # For an amount read again under some of those names only: the figure of the report it is read from.
    read_from: Figure | None = field(default=None, compare=False)

    def __post_init__(self) -> None:
        if not isinstance(self.value, Decimal) or not self.value.is_finite():
            raise TypeError(f"{self.line}: a figure is a Decimal")

    @property
    def is_added_up(self) -> bool:
        return " " in self.place

    @property
    def amounts(self) -> dict[tuple[int, str], Decimal]:
        """(sign, the source's name) → the amount under that name. A figure of one name is that amount itself; one added up from
        several whose amounts were not kept (a stored row) gives none, and can then only be held whole against whole."""
        if self.named:
            return {(sign, name): value for sign, name, value in self.named}
        return {} if self.is_added_up or not self.place else {(1, self.place): self.value}


@dataclass(frozen=True)
class Gap:
    """A line one document gives only in part: the names of the parts it lacks."""

    line: str
    start: dt.date | None
    end: dt.date
    document: Document
    missing: tuple[str, ...]


@dataclass(frozen=True)
class Reported:
    """One line at one period: as last reported, and as first reported. The newest filing wins (intent §7 question 9); a stand-in
    counts only where no filing gives the figure itself."""

    last: Figure
    first: Figure
    documents: tuple[Document, ...]  # all that give the last value

    @property
    def restated(self) -> bool:
        """A later report gives another value, under the same name of the source or another."""
        return self.last.value != self.first.value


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

    def __init__(self, figures: Iterable[Figure], gaps: Iterable[Gap] = ()) -> None:
        self.all = tuple(figures)
        self.gaps = tuple(gaps)
        self._by: dict[tuple[str, str | None, dt.date | None, dt.date], list[Figure]] = {}
        for figure in self.all:
            self._by.setdefault((figure.line, figure.segment, figure.start, figure.end), []).append(figure)
        for key, found in self._by.items():
            found.sort(key=_newest)
            if len({(figure.document.id, figure.value) for figure in found}) != len({figure.document.id for figure in found}):
                raise ValueError(f"{key[0]}: one document gives two values for one period")
        self._given: dict[tuple[str, str], list[Figure]] = {}
        for figure in self.all:
            self._given.setdefault((figure.document.id, figure.line), []).append(figure)
        self.segments = sorted({figure.segment for figure in self.all if figure.segment})
        self._days = {figure.end for figure in self.all if figure.start is None and figure.segment is None and figure.line != "shares_outstanding"}
        self._periods = {(figure.start, figure.end) for figure in self.all if figure.start and figure.segment is None}
        self._annual, self._quarterly = self._own_periods("annual"), self._own_periods("quarterly")
        self.years = self._years()

    def get(self, line: str, start: dt.date | None, end: dt.date, segment: str | None = None) -> Reported | None:
        found = self._by.get((line, segment, start, end))
        if not found:
            return None
        found = [figure for figure in found if not figure.stand_in] or [figure for figure in found if not figure.weak] or found
        last = found[-1]
        return Reported(last, found[0], tuple(figure.document for figure in found if figure.value == last.value))

    def all_of(self, line: str, start: dt.date | None, end: dt.date, segment: str | None = None) -> list[Figure]:
        """Every report's figure of one line at one period, the oldest filing first."""
        return list(self._by.get((line, segment, start, end), ()))

    def given_by(self, document: str, line: str) -> list[Figure]:
        """What one report gives of one line, for every period: a report that recasts the year before shows it here (quarters.py)."""
        return list(self._given.get((document, line), ()))

    def missing(self, line: str, start: dt.date | None, end: dt.date) -> tuple[str, ...]:
        """The parts the newest document lacks that gives this line only in part."""
        gaps = [gap for gap in self.gaps if (gap.line, gap.start, gap.end) == (line, start, end)]
        return max(gaps, key=lambda gap: (gap.document.filed, gap.document.amends, gap.document.id)).missing if gaps else ()

    def not_taken(self, line: str, day: dt.date) -> Gap | None:
        """The newest figure of a line at a day, up to `day`, that a document gave and that was not taken, with its reason."""
        gaps = [gap for gap in self.gaps if gap.line == line and gap.start is None and gap.end <= day]
        return max(gaps, key=lambda gap: (gap.end, gap.document.filed, gap.document.amends, gap.document.id), default=None)

    def has_period(self, start: dt.date | None, end: dt.date) -> bool:
        """Whether anything at all is stored for it."""
        return (start, end) in self._periods if start else end in self._days

    def latest(self, line: str, day: dt.date) -> Reported | None:
        ends = [end for name, segment, start, end in self._by if name == line and segment is None and start is None and end <= day]
        return self.get(line, None, max(ends)) if ends else None

    def periods(self, kind: str) -> set[tuple[dt.date, dt.date]]:
        """The periods of the reports of one kind, "annual" or "quarterly": the quarters are made from them (quarters.py)."""
        return set(self._annual if kind == "annual" else self._quarterly)

    def _own_periods(self, kind: str) -> dict[tuple[dt.date, dt.date], int]:
        """The periods of the reports of one kind: those that most of the core flows share, each with how many do. One single
        figure for another period (a purchase as if owned all year, a payment after the year's end) makes no period."""
        found: dict[tuple[dt.date, dt.date], set[str]] = {}
        for figure in self.all:
            if figure.start and figure.segment is None and figure.document.kind == kind and figure.line in CORE:
                found.setdefault((figure.start, figure.end), set()).add(figure.line)
        known = set().union(*found.values())
        return {period: len(lines) for period, lines in found.items() if 2 * len(lines) > len(known)}

    def _years(self) -> tuple[Column, ...]:
        """The fiscal years of the annual reports, oldest first; of two with one end the one more core flows share."""
        found: dict[dt.date, dt.date] = {}
        for (start, end), _ in sorted(self._annual.items(), key=lambda item: (item[1], item[0])):
            if (end - start).days + 1 in _YEAR_DAYS:
                found[end] = start
        return tuple(Column(start, end) for end, start in sorted(found.items()))

    def prior(self, column: Column) -> Column | None:
        """The same column one year before; none when the year before is not stored, or does not touch this one."""
        year = next((year for year in self.years if year.end == column.start - _DAY), None)
        if year is None or column.to_date is None:
            return year
        before = self.same_part(year, column.before)
        return Column(year.start, year.end, column.before, before) if before else None

    def same_part(self, year: Column, day: dt.date | None) -> dt.date | None:
        """The end of the part of `year` that ends one year before `day`."""
        if day is None:
            return None
        ends = [end for start, end in self._quarterly if start == year.start and abs(day - dt.timedelta(days=365) - end) <= _ABOUT and end < year.end]
        return min(ends, key=lambda end: abs(day - dt.timedelta(days=365) - end), default=None)

    def last_twelve_months(self) -> Column | None:
        """The last fiscal year itself when no report followed it; none when the newest report does not begin where the last
        stored year ends (a year is missing, or the fiscal year was moved): an old year is never shown as the latest."""
        if not self.years:
            return None
        year = self.years[-1]
        newest = max(end for _, end in [*self._annual, *self._quarterly])
        if newest <= year.end:
            return year
        return Column(year.start, year.end, newest, self.same_part(year, newest)) if (year.end + _DAY, newest) in self._quarterly else None

    def columns(self) -> list[Column]:
        """Five fiscal years, and the last twelve months when they are not the last year (intent §7 question 8)."""
        last = self.last_twelve_months()
        return [*self.years[-5:], *([last] if last and last.is_last_twelve_months else [])]


# ── from the SEC's company facts ───────────────────────────────────────────────────────────────────────────────────
def _rows(facts: dict[str, Any]) -> Iterator[tuple[str, str, str, dict[str, Any]]]:
    for space, tags in facts["facts"].items():
        for tag, about in tags.items():
            for unit, rows in about["units"].items():
                for row in rows:
                    yield space, tag, unit, row


class TooMuch(Exception):
    """More, or a longer number, than seven years of reports can hold."""


class TwoValues(ValueError):
    """One report gives two values for one line and period; `name` is the source's own word."""

    def __init__(self, name: str) -> None:
        super().__init__(f"{name}: one document gives two values for one period")
        self.name = name


def numbers_in(facts: dict[str, Any]) -> set[Any]:
    """The SEC's numbers of all reports the answer holds a figure of."""
    return {row.get("accn") for _, _, _, row in _rows(facts)}


def until(facts: dict[str, Any], last: dt.date) -> tuple[dict[str, Any], int]:
    """The answer without what was filed after `last`, and how many reports that leaves out: one with a wrong date to come would
    stand before every later report for good."""
    late: set[Any] = set()

    def in_time(row: dict[str, Any]) -> bool:
        filed = _date(row.get("filed"))
        if filed is None or filed <= last:
            return True
        if row.get("form") in FORMS or row.get("form") in FOREIGN_FORMS:
            late.add(str(row.get("accn")))
        return False

    kept = {space: {tag: {"units": {unit: [row for row in rows if in_time(row)] for unit, rows in about["units"].items()}} for tag, about in tags.items()}
            for space, tags in facts["facts"].items()}
    return {"facts": kept}, len(late)


def accounting_rules(facts: dict[str, Any]) -> str | None:
    """By the newest annual or quarterly report: "us_gaap" for one stage 1 reads, "ifrs" or "other" for one of a company from
    another country, None when the figures come from no such report at all."""
    ours, theirs = dt.date.min, (dt.date.min, "")
    for space, _, _, row in _rows(facts):
        filed = _date(row.get("filed"))
        if filed and space == "us-gaap" and row.get("form") in FORMS:
            ours = max(ours, filed)
        elif filed and space != "dei" and row.get("form") in FOREIGN_FORMS:
            theirs = max(theirs, (filed, "ifrs" if space == "ifrs-full" else "other"))
    return "us_gaap" if ours > theirs[0] else theirs[1] or None


def is_stand_in(place: str, note: str, names: Mapping) -> bool:
    """`Figure.stand_in` of a stored figure, which has no column of its own: its place and its note tell it."""
    return COUNTED_AS_NONE in note or any(tag in names.notes for tag in place.split()) or any(
        part.if_unnamed and part.if_unnamed in note or part.stand_in and part.note in note for part in names.parts.values())


def is_weak(note: str, names: Mapping) -> bool:
    """`Figure.weak` of a stored figure: its note says that a part is not named."""
    return any(part.if_unnamed and part.if_unnamed in note for part in names.parts.values())


def from_sec(facts: dict[str, Any], cik: int, lines: dict[str, Line], names: Mapping, since: dt.date = dt.date.min, currency: str = UNITS["money"],
             foreign: int | None = None) -> Figures:
    """The figures of the annual and quarterly reports. Within one document a line is taken the first way whose tags all
    stand there for the same period; a figure without a filing date, a form or a number is not taken at all. Where every way
    lacks something, no figure is made, and the parts that are missing are kept by name. Reports filed before `since` are left out.
    TooMuch when there is more of anything than the ceilings above.
    `foreign`: the month in which the year of a company from another country ends; only its yearly figures are then taken (`_only_years`), in the
    `currency` it reports in, and not the cover's count of shares: depositary.py judges that one."""
    units = UNITS | {"money": currency}
    of_lines = set().union(*map(names.tags, names.ways.values()))
    known = of_lines | names.beside
    documents: dict[str, Document] = {}
    values: dict[tuple[str, str], dict[str, dict[tuple[dt.date | None, dt.date], Decimal]]] = {}  # (document, unit) → tag → period → value
    for space, tag, unit, row in _rows(facts):
        name = tag if space == names.space else f"{space}:{tag}"
        if name not in known:
            continue
        document, period, value = _document(row, cik, foreign is not None), _period(row), row.get("val")
        if document and document.filed >= since and period and isinstance(value, int | Decimal) and not isinstance(value, bool):
            documents[document.id] = document
            if len(documents) > MOST_REPORTS or not _of_a_size(Decimal(value)):
                raise TooMuch
            if values.setdefault((document.id, unit), {}).setdefault(name, {}).setdefault(period, Decimal(value)) != value:
                raise TwoValues(name)
    if foreign is not None:
        _only_years(documents, values, foreign)
    found, gaps = [], []
    for document in documents.values():
        first = len(found)
        for line in lines.values():
            if foreign is not None and line.id == COVER:
                continue
            stand = values.get((document.id, units[line.unit]), {})
            for start, end in {period for tag in names.tags(names.ways[line.id]) for period in stand.get(tag, {})}:
                if (start is not None) != (line.period == "flow"):
                    continue
                here = {tag: at[(start, end)] for tag, at in stand.items() if (start, end) in at}
                got = _Reading(here, names, {*stand}).line(line.id)
                if isinstance(got, _Taken):
                    found.append(Figure(line.id, got.value, end, document, place_of(got.tags), start, note="; ".join(got.notes), stand_in=got.stand_in,
                                        weak=got.unnamed, named=tuple((sign, tag, here[tag]) for sign, tag in got.tags)))
                elif got.names:
                    gaps.append(Gap(line.id, start, end, document, got.names))
                if len(found) + len(gaps) > MOST_FIGURES:
                    raise TooMuch
        found[first:], one_class = _whole_company(found[first:])
        gaps += one_class
        gaps += _shown(document, values, found, names, currency, {line.id for line in lines.values() if line.period == "flow"})
    return Figures(found, gaps)


def _only_years(documents: dict[str, Document], values: dict[tuple[str, str], dict[str, dict[tuple[dt.date | None, dt.date], Decimal]]], month: int) -> None:
    """Leaves only the figures of whole fiscal years and of the days they begin and end at. AN ANNUAL FIGURE IS KNOWN BY ITS PERIOD, NOT BY THE FORM: a
    6-K may be the yearly statements of a company whose 40-F holds none, and it may be a quarter's. A document without one flow over a year that ends in
    the company's own month is left out whole."""
    for number in list(documents):
        of = [tags for (document, _), tags in values.items() if document == number]
        years = {period for tags in of for at in tags.values() for period in at
                 if period[0] and (period[1] - period[0]).days + 1 in _YEAR_DAYS and (period[1] - dt.timedelta(days=7)).month == month}
        if not years:
            del documents[number]
            continue
        days = {end for _, end in years} | {start - _DAY for start, _ in years if start}
        for tags in of:
            for tag, at in tags.items():
                tags[tag] = {period: value for period, value in at.items() if (period in years if period[0] else period[1] in days)}


def place_of(tags: Iterable[tuple[int, str]]) -> str:
    """The names a figure is added up from, as its place says them: "A + B - C"."""
    return " ".join(f"{'+' if sign > 0 else '-'} {tag}" for sign, tag in tags).removeprefix("+ ")


def _whole_company(own: list[Figure]) -> tuple[list[Figure], list[Gap]]:
    """The figures of one document without a cover count of shares that may be one class of several. A company with several classes
    gives the cover's count class by class, and this source carries no figure by class: what arrives under the plain name may then be
    one class. So the count is taken only when it is near the weighted shares of the same report, in the newest and shortest period
    it gives them for; otherwise no figure is made, and the reason is kept."""
    weighted = max((figure for figure in own if figure.line == WEIGHTED and figure.start), key=lambda figure: (figure.end, figure.start), default=None)
    gaps = []
    for cover in own:
        if cover.line != COVER:
            continue
        if weighted is None:
            gaps.append(Gap(COVER, None, cover.end, cover.document, (f"{NO_WHOLE_COUNT}: the report gives no weighted average of the shares to hold the cover's count against",)))
        elif not SHARES_NEAR[0] * weighted.value <= cover.value <= SHARES_NEAR[1] * weighted.value:
            gaps.append(Gap(COVER, None, cover.end, cover.document, (
                f"{NO_WHOLE_COUNT}: the cover's {cover.value:,f} is not within a quarter of the report's weighted average of {weighted.value:,f}, "
                "so it may be one class of several",)))
    refused = {gap.end for gap in gaps}
    return [figure for figure in own if not (figure.line == COVER and figure.end in refused)], gaps


def _shown(document: Document, values: dict[tuple[str, str], dict[str, dict[tuple[dt.date | None, dt.date], Decimal]]], found: list[Figure],
           names: Mapping, currency: str, flows: Collection[str]) -> Iterator[Gap]:
    """The lines of which this document gives no amount and yet shows that they are there."""
    stand = values.get((document.id, currency), {})
    for line, (missing, tags) in names.shown_by.items():
        given = {figure.end for figure in found if figure.document == document and figure.line == line}
        shown = {(start if line in flows else None, end) for tag in tags for (start, end), value in stand.get(tag, {}).items() if value and end not in given}
        for start, end in sorted(shown, key=lambda period: (period[1], period[0] or dt.date.min)):
            yield Gap(line, start, end, document, (missing,))


@dataclass(frozen=True)
class _Taken:
    value: Decimal
    tags: tuple[tuple[int, str], ...]
    notes: tuple[str, ...] = ()
    stand_in: bool = False
    unnamed: bool = False  # a part was left out that is not named, and nothing proves that there is none


@dataclass(frozen=True)
class _Lacking:
    names: tuple[str, ...]  # of the missing parts; "" for a tag that is no named part
    some: bool  # something of it does stand there


class _Reading:
    """One document at one period: tag → value, read by the ways of the mapping. `document`: every name the document gives for any
    period. What a note says of "this filing" (it names no finance leases, no restricted cash) is judged over all of them: a report
    that names the leases for one day and not for another does name them, and the other day is a missing amount."""

    def __init__(self, stand: dict[str, Decimal], names: Mapping, document: set[str] | None = None) -> None:
        self.stand, self.names, self.document = stand, names, {*stand, *(document or ())}

    def line(self, line: str) -> _Taken | _Lacking:
        lacking = []
        for lenient in (EXACT, PROVEN_NONE, UNNAMED):  # a way without a gap always comes first, one that proves nothing last
            for way in self.names.ways[line]:
                got = self.way(way, lenient)
                if isinstance(got, _Taken):
                    return got
                lacking.append(got)
        nearest = [got for got in lacking if got.some and all(got.names)]
        return min(nearest, key=lambda got: len(got.names), default=_Lacking((), False))

    def way(self, way: Way, lenient: int) -> _Taken | _Lacking:
        value, some, stand_in, unnamed = Decimal(0), False, False, False
        tags: list[tuple[int, str]] = []
        notes: list[str] = []
        missing: list[str] = []
        for sign, name in way:
            got = self.term(name, lenient)
            if isinstance(got, _Taken):
                value += sign * got.value
                tags += [(sign * inner, tag) for inner, tag in got.tags]
                notes += got.notes
                stand_in |= got.stand_in
                unnamed |= got.unnamed
                some |= bool(got.tags)
            else:
                missing += got.names
                some |= got.some
        if missing:
            return _Lacking(tuple(missing), some)
        if value < 0 and any(sign < 0 for sign, _ in way):  # more taken off than was there: the part was not in the total
            return _Lacking(("",), some)
        if unnamed:  # nothing was added for the part: what a tag of this way says of adding it would be false
            notes = [note for note in notes if note not in {self.names.notes.get(name) for _, name in way}]
        return _Taken(value, tuple(tags), tuple(notes), stand_in, unnamed)

    def term(self, name: str, lenient: int) -> _Taken | _Lacking:
        if name not in self.names.parts:
            note = (self.names.notes[name],) if name in self.names.notes else ()
            return _Taken(self.stand[name], ((1, name),), note, bool(note)) if name in self.stand else _Lacking(("",), False)
        part, lacking = self.names.parts[name], []
        for way in part.ways if not (part.stand_in and {*part.unless} & self.document) else ():
            got = self.way(way, lenient)
            if isinstance(got, _Taken) and not all(self.proves(total, got.value, part.could_hold) for total in part.within):
                got = _Lacking((part.name,), True)  # the sum does not prove that the names of this way are the piece
            if isinstance(got, _Taken) and (larger := next((tag for tag in part.not_below if self.stand.get(tag, 0) > got.value), None)):
                place = " + ".join(tag for _, tag in got.tags)
                return _Lacking((f"{part.name}: the amount filed as {place} {SMALLER} {larger}, so it is not read as {part.name}",), True)
            if isinstance(got, _Taken):
                return replace(got, notes=(*got.notes, part.note), stand_in=got.stand_in or part.stand_in) if part.note else got
            lacking.append(got)
        named = (self.names.tags(part.ways) | {*part.unless}) & self.document
        if lenient and part.adds_up and not (self.names.tags(part.ways) | {*part.unless, *part.not_beside}) & set(self.stand) and all(map(self.adds_up, part.adds_up)):
            return _Taken(Decimal(0), (), (f"the filing names no {part.name}, and its balance sheet adds up without it: {COUNTED_AS_NONE}",), True)
        if lenient == UNNAMED and part.if_unnamed and not named:
            # The owner, 2026-12-30: the debt that IS named is shown, and the figure says what is not in it. No name of the part stands in
            # the filing (one that does is a missing amount, as before), and the sums could not prove that there is none.
            return _Taken(Decimal(0), (), (part.if_unnamed,), True, True)
        inner = next((got for got in lacking if got.some and all(got.names)), None)
        return inner or _Lacking((part.name,), any(got.some for got in lacking))

    def adds_up(self, total: str) -> bool:
        """Whether the subtotal equals its named lines to the dollar. One filed under a name we do not know leaves them short."""
        return bool(self._fits(total, Decimal(0)))

    def proves(self, total: str, piece: Decimal, could_hold: tuple[str, ...]) -> bool:
        """Whether the subtotal proves that `piece` is one of its lines: it equals its lines and the piece to the dollar with exactly one
        choice of the optional lines, and the optional lines left out do not add to an amount the piece's name could also hold. If they
        do, the sum would fit as well with that amount inside the piece and those lines inside the subtotal, and nothing is proven."""
        fits = self._fits(total, piece)
        if len(fits) != 1:
            return False
        most = max((self.stand[name] for name in could_hold if name in self.stand), default=Decimal(0))
        out = [value for n, value in enumerate(self._perhaps(total)) if n not in fits[0]]
        return not any(0 < value <= most for value in out)  # amounts are positive: if several add to no more than it, each one does

    def _perhaps(self, total: str) -> list[Decimal]:
        return [self.stand[name] for name in self.names.sums[total].perhaps if self.stand.get(name)]

    def _fits(self, total: str, more: Decimal) -> list[tuple[int, ...]]:
        """Every choice of the optional lines with which the subtotal equals its lines and `more`."""
        if total not in self.stand:
            return []
        lines = [next((self.stand[name] for name in names if name in self.stand), Decimal(0)) for names in self.names.sums[total].lines]
        perhaps = self._perhaps(total)
        left = self.stand[total] - sum(lines) - more
        return [some for many in range(len(perhaps) + 1) for some in combinations(range(len(perhaps)), many) if sum(perhaps[n] for n in some) == left]


def _of_a_size(value: Decimal) -> bool:
    """Decimal reads 1E+400 too, and a number of a thousand digits."""
    exponent = value.as_tuple().exponent
    return value.is_finite() and isinstance(exponent, int) and exponent >= -MOST_DECIMALS and value.adjusted() < MOST_DIGITS


def _document(row: dict[str, Any], cik: int, foreign: bool = False) -> Document | None:
    number, form, filed = row.get("accn"), row.get("form"), _date(row.get("filed"))
    if not isinstance(number, str) or not _NUMBER.fullmatch(number) or filed is None:
        return None
    if foreign and form in (*FOREIGN_FORMS, *ELSEWHERE):
        kind, amends = "annual", form.endswith("/A")
    elif form in FORMS and not foreign:
        kind, amends = FORMS[form]
    else:
        return None
    return Document(number, kind, filed, f"https://www.sec.gov/Archives/edgar/data/{cik}/{number.replace('-', '')}/", amends, form=form)


def _period(row: dict[str, Any]) -> tuple[dt.date | None, dt.date] | None:
    end, start = _date(row.get("end")), _date(row.get("start"))
    return (start, end) if end and (start or "start" not in row) else None


def _date(text: Any) -> dt.date | None:
    try:
        return dt.date.fromisoformat(text)
    except (TypeError, ValueError):
        return None
