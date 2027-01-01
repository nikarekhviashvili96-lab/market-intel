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
A FIGURE THAT A LATER REPORT GIVES DIFFERENTLY (SPEC-0027 §4o, REQ-2732; the owner, 2027-01-01). Where one of the first three refuses,
and only there, like is held against like (`_like_against_like`): both amounts are read under the same names of the source, and whether
a later report changed an amount is judged name by name, never total against total. Nothing changed under the same names: subtract.
Both amounts changed by later reports: subtract the two later amounts and say what the first pair gives. Both reports already show
last year's change: subtract and say so. Only one of the two changed, or the change lies between the two reports: the place stays
empty, and the reason names both amounts and both answers. A figure made by the second or third way carries ASSUMES in its note, and
with it every measure of the quarter that is made of it. A figure that exists without this rule is not touched by it. The quarters
must still add up, and a restated earlier quarter of the year still leaves the place empty, except beside two later amounts: the
later reports that changed them changed that quarter too, and the sum holds the three together.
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
from ingest.companies.figures import Column, Figure, Figures, Reported, place_of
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
# SPEC-0027 §4o: the mark of a figure that rests on the assumption, and what is said beside a figure the rule made or refused
ASSUMES = "assumes no second change within the year"
READ_AS = "{whole} less {part}, both read as {names}"
SAME_NAMES = "{said}, the names both reports give; under {them} no later report changed either amount"
BOTH_LATER = "{mark}: {said}, both as later reports give them (filed {whole_filed} and {part_filed}); the first reports give {first}"
BOTH_SHOW = ("{mark}: {said}; the report of the larger period (filed {whole_filed}) and the report of the earlier part (filed {part_filed}) "
             "both already show last year's change")
ONE_CHANGED = "{old}: {whole_name} is {whole}; {part_name} is {part}; the quarter would be {first} or {later}"
AS_FIRST = "{amount} as first reported{again}"
BETWEEN = "{old}: {whole_name} is {whole}; {part_name} is {part}; the quarter would be {made}"
FIRST_AND_LATER = "{first} as first reported and {later} as given later"
MORE_THAN_ONCE = "{old}: later reports changed it more than once"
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


def four_of(figures: Figures, column: Column) -> tuple[Quarter, ...] | None:
    """The four quarters the last twelve months are made of, oldest first and without a gap; None when the reports do not give them."""
    if column.to_date is None or column.before is None:
        return None
    found = tuple(one for one in quarters(figures) if column.before < one.end <= column.to_date)
    whole = len(found) == 4 and found[0].start == column.before + _DAY and found[-1].end == column.to_date
    return found if whole and all(a.end + _DAY == b.start for a, b in zip(found, found[1:], strict=False)) else None


def amount(figures: Figures, line: Line, quarter: Quarter, segment: str | None = None, where_named: bool = False, rule: bool = True) -> Amount:
    """`where_named`: a one-off item, which a report names only where there was one. `rule=False`: without the rule on a figure that a
    later report gives differently (§4o), as the quarters were read before it; the tests hold the two against each other."""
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
    names = ("the year to date" if quarter.number < 4 else "the fiscal year", "the earlier part of the year")
    refused = next((RESTATED.format(which=which) for one, which in ((whole, names[0]), (part, names[1]), *((one, "an earlier quarter of the year") for one in earlier if one))
                    if one.restated), "")
    if not refused and (whole.last.place, whole.last.stand_in) != (part.last.place, part.last.stand_in):
        refused = OTHER_SCOPE
    recast = None if refused else _recast(figures, whole, segment)
    if recast:
        refused = RECAST
    made = None
    if refused:  # only here is the rule asked: a figure that exists without it is never touched (§4o, point 5)
        made = _like_against_like(figures, line, quarter.year_start, quarter.end, quarter.start - _DAY, segment, how, refused, names,
                                  any(one and one.restated for one in earlier)) if rule else None
        if not isinstance(made, Amount):
            return Amount(reason=made or refused)
    short = _apart(earlier, part, quarter.number - 1)
    if short and short[1]:
        return Amount(reason=f"{NOT_ADDING_UP}: {short[0]:f} apart")
    return made or replace(_difference(whole, part, how), note=VERSION_UNKNOWN if recast is None else "")


def _difference(whole: Reported, part: Reported, how: str) -> Amount:
    return Amount(((1, whole), (-1, part)), how)


# ── a figure that a later report gives differently (SPEC-0027 §4o) ─────────────────────────────────────────────────────
def said(value: Decimal) -> str:
    """An amount in words beside a figure: in millions where it is a whole number of them, else as it stands."""
    return f"{value / 10 ** 6:,f} million" if value % 10 ** 6 == 0 else f"{value:,f}"


def _under(figure: Figure, names: frozenset[tuple[int, str]]) -> Decimal | None:
    """The figure's amount under these names of the source alone; None where its report does not give every one of them."""
    own = figure.amounts
    return sum((sign * own[(sign, name)] for sign, name in names), Decimal(0)) if names and names <= own.keys() else None


def _taken(figure: Figure, names: frozenset[tuple[int, str]], value: Decimal) -> Figure:
    """The figure as it is used: itself, or its amount under fewer names than its report adds up, which knows the figure it is read from."""
    if value == figure.value and frozenset(figure.amounts) == names:
        return figure
    kept = tuple(sorted(((sign, name, figure.amounts[(sign, name)]) for sign, name in names), key=lambda one: (-one[0], one[1])))
    return replace(figure, value=value, place=place_of((sign, name) for sign, name, _ in kept), note="", named=kept, read_from=figure.read_from or figure)


def _changes_the_year_before(figures: Figures, given: Figure, segment: str | None) -> bool | None:
    """Whether the report of `given` gives the same line of the year before otherwise than an earlier report did, name by name: the two
    are held against each other under the names both give, so a report that begins to name one more line has changed nothing. Where
    they share no name that is known, total against total as before. None: it gives no such period, or no earlier report gave it."""
    of, told = given.document, None
    for one in figures.given_by(of.id, given.line):
        if one.segment != segment or one.start is None or given.start is None:
            continue
        if abs((given.end - one.end).days - 365) > _ABOUT.days or abs((given.start - one.start).days - 365) > _ABOUT.days:
            continue
        for other in figures.all_of(one.line, one.start, one.end, segment):
            if other.document == of or (other.document.filed, other.document.id) >= (of.filed, of.id):
                continue
            both = frozenset(one.amounts.keys() & other.amounts.keys())
            if (_under(one, both) != _under(other, both)) if both else (one.value != other.value):
                return True
            told = False
    return told


def _left_out_with_a_change(newest_first: list[Figure], periods: tuple[Any, Any], names: frozenset[tuple[int, str]]) -> frozenset[tuple[int, str]] | None:
    """A report that does not give every one of `names` falls out of a reading under them. Where it gives some of them, for the same
    period, with an amount no report inside the reading gives, it shows a change that must not fall away: the names it shares. None:
    no report left out shows one."""
    for one in newest_first:
        shared = frozenset(names & one.amounts.keys())
        if not shared or shared == names:
            continue
        inside = {_under(other, shared) for other in next(given for given in periods if one in given) if names <= other.amounts.keys()}
        if inside and _under(one, shared) not in inside:
            return shared
    return None


def _like_against_like(figures: Figures, line: Line, start: dt.date, end: dt.date, upto: dt.date, segment: str | None, how: str, old: str,
                       names: tuple[str, str], earlier_restated: bool = False) -> Amount | str | None:
    """The larger period (`start` to `end`) less the earlier part (`start` to `upto`), both read under the same names of the source
    and of one generation of reports: the figure, or the reason why the place stays empty, or None where no names are given for both
    periods, or the amounts under each name are not known for every report (then the reason from before the rule stands, `old`). The
    readings are tried from the newest report's back, and the first one that both periods share decides: where it shows a change that
    leaves the place empty, no reading under older names may fill it, since it would drop the very report that shows the change."""
    wholes, parts = figures.all_of(line.id, start, end, segment), figures.all_of(line.id, start, upto, segment)
    if not all(one.amounts for one in (*wholes, *parts)):
        return None  # a report's amounts under each name are not known: it could hide a change, and nothing is judged name by name
    newest_first = sorted([*wholes, *parts], key=lambda one: (one.document.filed, one.document.amends, one.document.id), reverse=True)
    readings = list(dict.fromkeys(frozenset(one.amounts) for one in newest_first if one.amounts))
    fewest = frozenset(wholes[0].amounts.keys() & parts[0].amounts.keys()) if wholes and parts else frozenset()  # what the first report of each period names
    short: set[frozenset[tuple[int, str]]] = set()  # readings that would leave one of those names out of the quarter
    while readings:
        reading = readings.pop(0)
        whole = [(one, value) for one in wholes if (value := _under(one, reading)) is not None]  # the oldest filing first
        part = [(one, value) for one in parts if (value := _under(one, reading)) is not None]
        if not whole or not part:
            continue
        hidden = _left_out_with_a_change(newest_first, (wholes, parts), reading)
        if hidden in short:  # the change is there, and under the names it shares the quarter would lack one
            return old
        if hidden:  # fewer names, and both periods share them: the report that shows the change is then read too
            readings.insert(0, hidden)
            continue
        gave_whole, gave_part = ({value: one for one, value in reversed(given)} for given in (whole, part))  # each amount → the first report that gave it
        first, later = (whole[0][1], part[0][1]), (whole[-1][1], part[-1][1])
        if len(gave_whole) > 2 or len(gave_part) > 2:
            return MORE_THAN_ONCE.format(old=old)  # a second change: the assumption of the mark does not hold
        as_names = place_of(sorted(reading, key=lambda one: (-one[0], one[1])))
        them = "that name" if len(reading) == 1 else "those names"
        if len(gave_whole) == 1 and len(gave_part) == 1:  # nothing changed under the same names
            if earlier_restated:  # the two would stand beside a quarter of another version
                return RESTATED.format(which="an earlier quarter of the year")
            shows = [_changes_the_year_before(figures, given[0][0], segment) for given in (whole, part)]
            if shows[0] and not shows[1]:
                return BETWEEN.format(old=RECAST, whole_name=names[0], whole=said(first[0]), part_name=names[1], part=said(first[1]), made=said(first[0] - first[1]))  # the change lies between the two reports
            read = READ_AS.format(whole=said(first[0]), part=said(first[1]), names=as_names)
            if shows[0]:
                note = BOTH_SHOW.format(mark=ASSUMES, said=read, whole_filed=whole[0][0].document.filed, part_filed=part[0][0].document.filed)
            else:
                note = "; ".join(filter(None, (SAME_NAMES.format(said=read, them=them), VERSION_UNKNOWN if shows[0] is None else "")))
        elif len(gave_whole) == 2 and len(gave_part) == 2:  # both changed by later reports: the two later amounts
            note = BOTH_LATER.format(mark=ASSUMES, said=READ_AS.format(whole=said(later[0]), part=said(later[1]), names=as_names),
                                     whole_filed=gave_whole[later[0]].document.filed, part_filed=gave_part[later[1]].document.filed, first=said(first[0] - first[1]))
        else:  # only one of the two: nothing shows which pair is of one version
            told = [FIRST_AND_LATER.format(first=said(a), later=said(b)) if a != b else AS_FIRST.format(amount=said(a), again=" and repeated unchanged" if len(given) > 1 else "")
                    for given, a, b in ((whole, first[0], later[0]), (part, first[1], later[1]))]
            changed = RESTATED.format(which=names[0] if first[0] != later[0] else names[1])
            return ONE_CHANGED.format(old=changed, whole_name=names[0], whole=told[0], part_name=names[1], part=told[1], first=said(first[0] - first[1]), later=said(later[0] - later[1]))
        if not fewest <= reading:
            short.add(reading)
            continue
        if any(not reading & one.amounts.keys() and one.value not in {other.value for other, _ in given}
               for of_period, given in ((wholes, whole), (parts, part)) for one in of_period):
            return old  # a report under wholly other names gives another total: no name tells what it changed
        used = [Reported(_taken(given[-1][0], reading, given[-1][1]), _taken(given[0][0], reading, given[0][1]),
                         tuple(one.document for one, value in given if value == given[-1][1])) for given in (whole, part)]
        return Amount(((1, used[0]), (-1, used[1])), how, note=note)
    return None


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
