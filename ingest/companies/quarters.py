"""The quarters of a company (SPEC-0026, D-761 point 2; the owner's order of 2026-12-31, "periods never mix"): pure functions over the
stored figures, which already hold every period a quarterly report gives.

A quarter of the income statement is the three months as reported, never a six- or nine-month figure. Where no report gives the three
months (the fourth quarter; the cash flow, which a report gives only for the year to date), the amount is the difference of two
year-to-date figures and says "calculated". THE RULE: a wrong figure never stands under a quarter's name; in doubt the place is empty
with the reason. So the difference is made only when all of this holds:
- neither amount, and no earlier quarter of the year, was restated after it was first reported;
- the report that gives the larger amount does not give the same line of the year before with another amount than was first reported:
  a report that recasts the year before (an operation set aside, a new standard) gives its own period on the new basis too, and the
  earlier part of the year stands on the old one. Where that report gives no year before, or none was reported earlier (the company's
  first stored year), this cannot be told, and the figure's own note says so;
- both are read from the reports in the same way, and both periods begin on the same day;
- the reported quarters add up to the year to date they are taken off as.
A count of shares is never made by subtraction. An item a report names only for the year to date is this quarter's only where a
stored report covers the part of the year before it and names none. A reported quarter is held against the year to date too:
within the rounding a note, beyond it a failed check said at the figure.

Quarters of two companies stand side by side by the calendar: `match`.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Sequence
from dataclasses import dataclass, replace
from decimal import Decimal

from ingest.companies.audit import FAILED, Check, rounding
from ingest.companies.figures import Column, Figures, Reported
from ingest.companies.registry import Line

YEAR_LESS_NINE = "calculated: the fiscal year less its first nine months"
FROM_YEAR_TO_DATE = "calculated: the difference of two year-to-date figures"
NOT_NAMED_BEFORE = "the stored reports of the earlier part of the year name no such item, so the whole amount is taken as this quarter's"
NAMED_ONLY_TO_DATE = ("not calculated: the reports name it only for the year to date, and no stored report covers the earlier part of the "
                      "year without it, so the quarter it fell in cannot be told")
RESTATED = "not calculated: {which} was restated after it was first reported, so the two amounts may not be of one version"
RECAST = ("not calculated: the report that gives the larger amount gives the same line of the year before with another amount than was "
          "first reported, so its own amount may be of another version than the earlier part of the year")
VERSION_UNKNOWN = ("the report that gives the larger amount repeats no earlier-reported amount of the year before, so it cannot be told "
                   "whether it is of the same version as the earlier part of the year")
OTHER_SCOPE = "not calculated: the two year-to-date amounts are read from the reports in different ways"
NOT_ADDING_UP = "not calculated: the reported quarters do not add up to the year to date"
NEVER_SUBTRACTED = "no report gives it for these three months, and a count of shares or a figure per share is never made by subtraction"
QUARTERS_ADD_UP = "the reported quarters add up to the year to date"  # the name of the check
WITHIN_ROUNDING = "the reported quarters miss the year to date by {apart:f}, within the rounding of amounts each rounded by itself"
TRANSITION = "transition period: a fiscal year cut short"
MOST_APART = dt.timedelta(days=45)  # between the ends of two quarters that stand side by side
MOST_UNITS = 2  # of rounding between three reported quarters and their nine months: each amount is rounded by itself
LAST = 8
USUAL_WEEKS = 13
_DAY = dt.timedelta(days=1)
_QUARTER_DAYS = range(80, 120)  # twelve to seventeen weeks, or three months: some years have a first or last quarter of sixteen weeks
_SHORT = 300  # days: a period up to here is a part of a year, or a year cut short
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
    transition: bool = False  # its fiscal year was cut short (a change of the year's end)
    to_date = None
    before = None

    @property
    def at(self) -> dt.date:
        return self.end

    @property
    def opening(self) -> dt.date:
        return self.start - _DAY

    @property
    def weeks(self) -> int:
        return round(((self.end - self.start).days + 1) / 7)

    @property
    def fiscal_year(self) -> int:
        """The calendar year its fiscal year ends in, as Column names it; for a year cut short, the year that period ends in."""
        return ((self.year_end or self.year_start + dt.timedelta(days=364)) - dt.timedelta(days=7)).year


@dataclass(frozen=True)
class Amount:
    """One line in one quarter: the figures it is made of with their signs, or why there is none."""

    parts: tuple[tuple[int, Reported], ...] = ()
    calculated: str = ""  # how, where it is not a figure of a report
    reason: str = ""  # why it could not be made, where the figures are there
    missing: tuple[dt.date | None, dt.date] | None = None  # the period no report gives the line for
    note: str = ""
    checks: tuple[Check, ...] = ()  # failed: said at the figure

    @property
    def value(self) -> Decimal | None:
        return sum((sign * reported.last.value for sign, reported in self.parts), Decimal(0)) if self.parts else None


def _number(start: dt.date, end: dt.date) -> int:
    return min(4, max(1, round(Decimal((end - start).days + 1) / _QUARTER)))


def _days(start: dt.date, end: dt.date) -> int:
    return (end - start).days + 1


def quarters(figures: Figures) -> tuple[Quarter, ...]:
    """Every quarter the reports give, oldest first: the three-month periods of the quarterly reports, and what lies between two ends
    of the year to date (the last of them the fiscal year's own end, or the end of a year cut short). Of two with one end the reported
    three months stay. A period of a year or about one ("twelve months ended" in a quarterly report) begins no fiscal year."""
    # a transition period; three months that an annual report gives by themselves (its fourth quarter) are none
    cut_short = {start: end for start, end in figures.periods("annual") if _days(start, end) < _SHORT and _days(start, end) not in _QUARTER_DAYS}
    periods = figures.periods("quarterly") | set(cut_short.items())
    years = {year.start: year.end for year in figures.years}
    closes = {**cut_short, **years}  # the first day of a fiscal year → its last, where an annual report gives it
    begins = sorted({start for start, end in periods if _days(start, end) not in _QUARTER_DAYS and _days(start, end) < _SHORT}
                    | set(closes) | {end + _DAY for end in closes.values()})
    found: dict[dt.date, Quarter] = {}
    for begin in begins:  # between two ends of the year to date
        to_date = sorted({end for start, end in periods if start == begin and (end - begin).days < 300} | ({years[begin]} if begin in years else set()))
        for before, end in zip([begin - _DAY, *to_date], to_date, strict=False):
            if (end - before).days in _QUARTER_DAYS:
                found[end] = Quarter(before + _DAY, end, begin, _number(begin, end), closes.get(begin), begin in cut_short)
    for start, end in periods:  # as reported
        if (end - start).days + 1 in _QUARTER_DAYS:
            begin = max((day for day in begins if day <= start), default=start)
            if (end - begin).days < 381:
                found[end] = Quarter(start, end, begin, _number(begin, end), closes.get(begin), begin in cut_short)
    return tuple(found[end] for end in sorted(found))


def last(figures: Figures, many: int = LAST) -> tuple[Quarter, ...]:
    return quarters(figures)[-many:]


def gap_before(found: Sequence[Quarter], place: int) -> tuple[dt.date, dt.date] | None:
    """The days between the quarter at `place` and the one before it in the row, where the two do not touch: a quarter that is absent,
    because no stored report gives it by itself and the year-to-date figures around it are not both stored."""
    if place < 1 or found[place - 1].end + _DAY >= found[place].start:
        return None
    return found[place - 1].end + _DAY, found[place].start - _DAY


def same_quarter_before(figures: Figures, quarter: Quarter) -> Quarter | None:
    """The quarter that ends one year before, by its dates and not by its name; none when it is not stored."""
    wanted = quarter.end - dt.timedelta(days=365)
    near = [one for one in quarters(figures) if abs(one.end - wanted) <= _ABOUT]
    return min(near, key=lambda one: abs(one.end - wanted), default=None)


def twelve_months(figures: Figures, quarter: Quarter) -> Column | None:
    """The last twelve months to the quarter's end, as the program calculates them (figures.Column): the fiscal year before, plus this
    year to date, minus the same part of the year before. For a fourth quarter they are the fiscal year. None when not stored."""
    if quarter.number == 4 and quarter.year_end == quarter.end and not quarter.transition:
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
        return _as_reported(figures, line, quarter, reported, segment) if reported else Amount(missing=(quarter.start, quarter.end))
    if line.unit != "money":
        return Amount(reason=NEVER_SUBTRACTED)
    whole, part = (figures.get(line.id, quarter.year_start, end, segment) for end in (quarter.end, quarter.start - _DAY))
    how = YEAR_LESS_NINE if quarter.number == 4 and not quarter.transition else FROM_YEAR_TO_DATE
    if whole is None:
        return Amount(missing=(quarter.year_start, quarter.end))
    if part is None:
        if not where_named or figures.missing(line.id, quarter.year_start, quarter.start - _DAY):
            return Amount(missing=(quarter.year_start, quarter.start - _DAY))
        if not figures.has_period(quarter.year_start, quarter.start - _DAY):  # no stored report is about the part of the year before it
            return Amount(reason=NAMED_ONLY_TO_DATE)
        return Amount(((1, whole),), how, note=NOT_NAMED_BEFORE)
    earlier = _earlier(figures, line, quarter, quarter.start - _DAY, segment)
    for one, which in ((whole, "the year to date" if quarter.number < 4 else "the fiscal year"), (part, "the earlier part of the year"),
                       *((one, "an earlier quarter of the year") for one in earlier if one)):
        if one.restated:
            return Amount(reason=RESTATED.format(which=which))
    if (whole.last.place, whole.last.stand_in) != (part.last.place, part.last.stand_in):
        return Amount(reason=OTHER_SCOPE)
    recast = _recast(figures, whole, segment)
    if recast:
        return Amount(reason=RECAST)
    short = _apart(earlier, part, quarter.number - 1)
    if short and short[1]:
        return Amount(reason=f"{NOT_ADDING_UP}: {short[0]:f} apart")
    return replace(_difference(whole, part, how), note=VERSION_UNKNOWN if recast is None else "")


def _difference(whole: Reported, part: Reported, how: str) -> Amount:
    return Amount(((1, whole), (-1, part)), how)


def _as_reported(figures: Figures, line: Line, quarter: Quarter, reported: Reported, segment: str | None) -> Amount:
    """The three months a report gives, held against the year to date where every quarter up to this one is reported: the figure stays
    as it is reported; a difference within the rounding is a note, a larger one a failed check that is said at the figure."""
    whole = figures.get(line.id, quarter.year_start, quarter.end, segment) if quarter.number > 1 and line.unit == "money" else None
    short = _apart(_earlier(figures, line, quarter, quarter.end, segment), whole, quarter.number) if whole else None
    if not short or not short[0]:
        return Amount(((1, reported),))
    if not short[1]:
        return Amount(((1, reported),), note=WITHIN_ROUNDING.format(apart=abs(short[0])))
    return Amount(((1, reported),), checks=(Check(QUARTERS_ADD_UP, reported.last.document, quarter.year_start, quarter.end, FAILED, short[0]),))


def _earlier(figures: Figures, line: Line, quarter: Quarter, upto: dt.date, segment: str | None) -> list[Reported | None]:
    """The reported three months of each quarter of the same fiscal year that ends by `upto`; None where no report gives them."""
    return [figures.get(line.id, one.start, one.end, segment) for one in quarters(figures) if one.year_start == quarter.year_start and one.end <= upto]


def _apart(reported: list[Reported | None], total: Reported, many: int) -> tuple[Decimal, bool] | None:
    """By how much the reported quarters miss the year to date `total`, and whether that is beyond the rounding; None when a report
    does not give each of the `many` quarters (then the sum is the year to date by construction, and there is nothing to hold it against)."""
    values = [one.last.value for one in reported if one]
    if len(reported) != many or len(values) != many:
        return None
    apart = total.last.value - sum(values, Decimal(0))  # noqa: F811 — the name of the difference here, of the days between two quarters below
    return apart, abs(apart) > MOST_UNITS * _unit([*values, total.last.value])


def _unit(values: list[Decimal]) -> Decimal:
    """One unit of these amounts as they were rounded. Some notes give tens or hundreds of millions (Microsoft's depreciation: "$6.7 billion"),
    seen by every one of three amounts or more ending so; two units of a coarser rounding are allowed as two of a finer one are."""
    unit = rounding(values)
    while unit in (10 ** 6, 10 ** 7) and len(values) >= 3 and all(value % (unit * 10) == 0 for value in values):
        unit *= 10
    return unit


def _recast(figures: Figures, whole: Reported, segment: str | None) -> bool | None:
    """Whether the report that first gave `whole` gives the same line of the year before with another amount than an earlier report
    did; None when it gives no such period, or no earlier report gave it: then nothing can be told."""
    given, of = whole.first, whole.first.document
    told = None
    for one in figures.given_by(of.id, given.line):
        if one.segment != segment or one.start is None or given.start is None:
            continue
        if abs((given.end - one.end).days - 365) > _ABOUT.days or abs((given.start - one.start).days - 365) > _ABOUT.days:
            continue
        before = [other for other in figures.all_of(one.line, one.start, one.end, segment)
                  if other.document != of and (other.document.filed, other.document.id) < (of.filed, of.id)]
        if any(other.value != one.value for other in before):
            return True
        told = False if before else told
    return told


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
