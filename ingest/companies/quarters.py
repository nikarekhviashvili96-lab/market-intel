"""The quarters of a company (SPEC-0026, D-761 point 2; the owner's order of 2026-12-31, "periods never mix"): pure functions over the
stored figures, which already hold every period a quarterly report gives.

A quarter of the income statement is the three months as reported, never a six- or nine-month figure. Where no report gives the three
months (the fourth quarter; the cash flow, which a report gives only for the year to date), the amount is the difference of two
year-to-date figures and says "calculated". It is made only when that is safe: both amounts as first reported (neither restated
later), both read the same way, the two periods beginning on the same day, and the reported quarters adding up to the year to date.
Otherwise there is no amount, and the reason says why. A count of shares is never made by subtraction.

Quarters of two companies stand side by side by the calendar: `match`.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal

from ingest.companies.audit import rounding
from ingest.companies.figures import Column, Figures, Reported
from ingest.companies.registry import Line

YEAR_LESS_NINE = "calculated: the fiscal year less its first nine months"
FROM_YEAR_TO_DATE = "calculated: the difference of two year-to-date figures"
NOT_NAMED_BEFORE = "the reports name it for no earlier part of the year, so the whole amount is taken as this quarter's"
RESTATED = "not calculated: {which} was restated after it was first reported, so the two amounts may not be of one version"
OTHER_SCOPE = "not calculated: the two year-to-date amounts are read from the reports in different ways"
NOT_ADDING_UP = "not calculated: the reported quarters do not add up to the year to date"
NEVER_SUBTRACTED = "no report gives it for these three months, and a count of shares or a figure per share is never made by subtraction"
MOST_APART = dt.timedelta(days=45)  # between the ends of two quarters that stand side by side
MOST_UNITS = 2  # of rounding between three reported quarters and their nine months: each amount is rounded by itself
LAST = 8
_DAY = dt.timedelta(days=1)
_QUARTER_DAYS = range(80, 102)  # twelve to fourteen weeks, or three months
_ABOUT = dt.timedelta(days=10)  # how far the same quarter's end may move from year to year
_QUARTER = Decimal("91.3125")


@dataclass(frozen=True)
class Quarter:
    """Three months of a fiscal year. It can stand where a Column stands in a calculation."""

    start: dt.date
    end: dt.date
    year_start: dt.date  # of its fiscal year
    number: int  # 1 to 4 within that year
    year_end: dt.date | None = None  # of the fiscal year, where an annual report gives it
    to_date = None
    before = None

    @property
    def at(self) -> dt.date:
        return self.end

    @property
    def opening(self) -> dt.date:
        return self.start - _DAY

    @property
    def fiscal_year(self) -> int:
        """The calendar year its fiscal year ends in, as Column names it."""
        return ((self.year_end or self.year_start + dt.timedelta(days=364)) - dt.timedelta(days=7)).year


@dataclass(frozen=True)
class Amount:
    """One line in one quarter: the figures it is made of with their signs, or why there is none."""

    parts: tuple[tuple[int, Reported], ...] = ()
    calculated: str = ""  # how, where it is not a figure of a report
    reason: str = ""  # why it could not be made, where the figures are there
    missing: tuple[dt.date | None, dt.date] | None = None  # the period no report gives the line for
    note: str = ""

    @property
    def value(self) -> Decimal | None:
        return sum((sign * reported.last.value for sign, reported in self.parts), Decimal(0)) if self.parts else None


def _number(start: dt.date, end: dt.date) -> int:
    return min(4, max(1, round(Decimal((end - start).days + 1) / _QUARTER)))


def quarters(figures: Figures) -> tuple[Quarter, ...]:
    """Every quarter the reports give, oldest first: the three-month periods of the quarterly reports, and what lies between two ends
    of the year to date (the last of them the fiscal year's own end). Of two with one end the reported three months stay."""
    periods = figures.periods("quarterly")
    years = {year.start: year.end for year in figures.years}
    begins = sorted({start for start, end in periods if (end - start).days + 1 not in _QUARTER_DAYS} | set(years) | {end + _DAY for end in years.values()})
    found: dict[dt.date, Quarter] = {}
    for begin in begins:  # between two ends of the year to date
        to_date = sorted({end for start, end in periods if start == begin and (end - begin).days < 300} | ({years[begin]} if begin in years else set()))
        for before, end in zip([begin - _DAY, *to_date], to_date, strict=False):
            if (end - before).days in _QUARTER_DAYS:
                found[end] = Quarter(before + _DAY, end, begin, _number(begin, end), years.get(begin))
    for start, end in periods:  # as reported
        if (end - start).days + 1 in _QUARTER_DAYS:
            begin = max((day for day in begins if day <= start), default=start)
            if (end - begin).days < 381:
                found[end] = Quarter(start, end, begin, _number(begin, end), years.get(begin))
    return tuple(found[end] for end in sorted(found))


def last(figures: Figures, many: int = LAST) -> tuple[Quarter, ...]:
    return quarters(figures)[-many:]


def same_quarter_before(figures: Figures, quarter: Quarter) -> Quarter | None:
    """The quarter that ends one year before, by its dates and not by its name; none when it is not stored."""
    wanted = quarter.end - dt.timedelta(days=365)
    near = [one for one in quarters(figures) if abs(one.end - wanted) <= _ABOUT]
    return min(near, key=lambda one: abs(one.end - wanted), default=None)


def twelve_months(figures: Figures, quarter: Quarter) -> Column | None:
    """The last twelve months to the quarter's end, as the program calculates them (figures.Column): the fiscal year before, plus this
    year to date, minus the same part of the year before. For a fourth quarter they are the fiscal year. None when not stored."""
    if quarter.number == 4 and quarter.year_end == quarter.end:
        return next((year for year in figures.years if year.end == quarter.end), None)
    year = next((year for year in figures.years if year.end == quarter.year_start - _DAY), None)
    before = figures.same_part(year, quarter.end) if year else None
    return Column(year.start, year.end, quarter.end, before) if year and before else None


def amount(figures: Figures, line: Line, quarter: Quarter, segment: str | None = None, where_named: bool = False) -> Amount:
    """`where_named`: a one-off item, which a report names only where there was one."""
    if line.period == "date":
        found = figures.get(line.id, None, quarter.end, segment)
        return Amount(((1, found),)) if found else Amount(missing=(None, quarter.end))
    reported = figures.get(line.id, quarter.start, quarter.end, segment)
    if reported or quarter.number == 1:
        return Amount(((1, reported),)) if reported else Amount(missing=(quarter.start, quarter.end))
    if line.unit != "money":
        return Amount(reason=NEVER_SUBTRACTED)
    whole, part = (figures.get(line.id, quarter.year_start, end, segment) for end in (quarter.end, quarter.start - _DAY))
    how = YEAR_LESS_NINE if quarter.number == 4 else FROM_YEAR_TO_DATE
    if whole is None:
        return Amount(missing=(quarter.year_start, quarter.end))
    if part is None:
        if where_named and not figures.missing(line.id, quarter.year_start, quarter.start - _DAY):
            return Amount(((1, whole),), how, note=NOT_NAMED_BEFORE)
        return Amount(missing=(quarter.year_start, quarter.start - _DAY))
    for one, which in ((whole, "the year to date" if quarter.number < 4 else "the fiscal year"), (part, "the earlier part of the year")):
        if one.restated:
            return Amount(reason=RESTATED.format(which=which))
    if (whole.last.place, whole.last.stand_in) != (part.last.place, part.last.stand_in):
        return Amount(reason=OTHER_SCOPE)
    if (short := _short(figures, line, quarter, part, segment)) is not None:
        return Amount(reason=f"{NOT_ADDING_UP}: {short:f} apart")
    return Amount(((1, whole), (-1, part)), how)


def _short(figures: Figures, line: Line, quarter: Quarter, part: Reported, segment: str | None) -> Decimal | None:
    """By how much the reported quarters before this one miss the year to date they are taken off as; none when they add up within
    the rounding, or when a report does not give each of them (then the sum of the four is the year by construction)."""
    earlier = [figures.get(line.id, one.start, one.end, segment) for one in quarters(figures)
               if one.year_start == quarter.year_start and one.end < quarter.end]
    if len(earlier) != quarter.number - 1 or not all(earlier):
        return None
    values = [reported.last.value for reported in earlier if reported]
    apart = part.last.value - sum(values, Decimal(0))
    return apart if abs(apart) > MOST_UNITS * rounding([*values, part.last.value]) else None


# ── side by side by the calendar ───────────────────────────────────────────────────────────────────────────────────
def apart(one: dt.date, other: dt.date) -> int:
    return abs((one - other).days)


def match(first: Sequence[dt.date], other: Sequence[dt.date]) -> list[dt.date | None]:
    """For each quarter end of the first company the quarter end of the other that stands beside it: the nearest, at most 45 days away,
    one to one. The nearest pairs are made first; of two equally near, the earlier quarter of the other company. None: the place stays
    empty. The page shows both dates."""
    pairs = sorted((apart(mine, theirs), theirs, mine) for mine in first for theirs in other if abs(mine - theirs) <= MOST_APART)
    beside: dict[dt.date, dt.date] = {}
    for _, theirs, mine in pairs:
        if mine not in beside and theirs not in beside.values():
            beside[mine] = theirs
    return [beside.get(mine) for mine in first]
