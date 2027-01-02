"""The calculations of Companies (SPEC-0026 REQ-2603, REQ-2606 to REQ-2608, REQ-2615, REQ-2616 and §4a; PLAN-0017 T1): pure
functions over stored figures. Each measure is the expression of its row in measures.json and nothing else.

Nothing missing is ever counted as zero: a measure without one of its figures is empty and carries a reason of REASONS. The
one exception is written into the row itself, if_filed(), for the lines the owner named "where the filing has them". Numbers
are Decimal; a percent is kept as a fraction (0.21); nothing is rounded here.
"""

from __future__ import annotations

import ast
import calendar
import datetime as dt
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field, replace
from decimal import Decimal, localcontext

from ingest.companies import quarters
from ingest.companies.audit import Check
from ingest.companies.figures import Column, Document, Figures, Reported
from ingest.companies.quarters import Quarter
from ingest.companies.registry import AT_END, QUARTER, TWELVE_MONTHS, Line, Measure, Registry

NOT_REPORTED = "not reported by the company"
NOT_PUBLISHED = "not published by the company"
DOES_NOT_FIT = "does not fit this kind of company"
CHECK_FAILED = "audit check failed"
NOT_ENOUGH = "not enough history"
MIXED_NAMES = "the year and the two parts of a year are read under different names of the reports"
NO_PRICE = "no stored price"
NO_SEGMENTS = "segments not available in structured data"
# Not in the list of REQ-2615: a proposal to the owner (PLAN-0017, deviations). None of the seven is true of a division by a loss.
NO_MEANING = "no meaningful value, because it would divide by zero or by a loss"
REASONS = (NOT_REPORTED, NOT_PUBLISHED, DOES_NOT_FIT, CHECK_FAILED, NOT_ENOUGH, NO_PRICE, NO_SEGMENTS, NO_MEANING)

STATUTORY = "us_statutory_tax_rate"
HIGHEST_RATE = Decimal("0.35")  # above it the year's own rate is not used (intent §7 question 2)
MOVED_BY = Decimal("0.05")  # more than five percentage points
MOST_COMPARED = 4
# The only multiples whose value below zero may be the best of a row (the owner, 2026-12-30; the one adjusted for leases: PLAN-0017, a choice): see best()
NET_CASH_MAY_BE_BEST = ("net_debt_to_ebitda", "net_debt_to_ebitda_leases")
_DAY = dt.timedelta(days=1)
Period = Column | Quarter  # what a measure is calculated over


@dataclass(frozen=True)
class Close:
    """A stored closing price."""

    day: dt.date
    value: Decimal


@dataclass(frozen=True)
class PriceOf:
    """What the stored closing price is a price of, where that is not one share in the currency of the reports (SPEC-0028 REQ-2863): the ordinary
    shares in one security, and the stored rate into the price's currency with its day. `why`: one of them is not known, so nothing is made
    with the price; never assumed, also not as 1."""

    shares: Decimal | None
    currency: str  # of the reports
    rate: Decimal | None  # US dollars for one unit of it, in force on the day of the price
    rate_day: dt.date | None = None
    depositary: bool = False
    why: str = ""
    reason: str = NOT_REPORTED  # of REASONS: for a missing rate NO_PRICE

    def of_one_share(self, close: Decimal) -> Decimal:
        """The price of one ordinary share in the currency of the reports: every multiple is then made in one unit and one currency."""
        assert self.shares is not None and self.rate is not None
        return close / self.shares / self.rate

    @property
    def notes(self) -> tuple[str, ...]:
        shares = f"{self.shares.normalize():f}" if self.shares is not None else ""
        return (*([f"1 ADS = {shares} share{'' if self.shares == 1 else 's'}"] if self.depositary else []),
                *([f"at {self.rate.normalize():f} US dollars for 1 {self.currency}, the stored rate of {self.rate_day}"] if self.rate_day and self.rate is not None else []))


DOLLARS = "USD"  # every stored close is in US dollars (store.py, `close`)


@dataclass(frozen=True)
class Company:
    kind: str  # one of registry.KINDS
    figures: Figures
    close: Close | None = None
    failed: Mapping[tuple[str, dt.date], Sequence[Check]] = field(default_factory=dict)  # audit.failed()
    price_of: PriceOf | None = None  # none: the close is of one share in the currency of the reports


@dataclass(frozen=True)
class Result:
    """One measure for one column: a value, or the reason why there is none."""

    measure: str
    version: int
    column: Column | Quarter | None
    value: Decimal | None
    reason: str = ""
    detail: str = ""  # which line, which period
    notes: tuple[str, ...] = ()
    figures: tuple[Reported, ...] = ()  # what it rests on
    failed_checks: tuple[Check, ...] = ()  # not empty: the value is marked "audit check failed"
    basis: str = ""  # for a quarter: registry.QUARTER, TWELVE_MONTHS or AT_END, by the measure's definition
    calculated: tuple[str, ...] = ()  # the lines of a quarter that no report gives and that were made from year-to-date figures, each with how
    over: Column | Quarter | None = None  # what it was calculated over: for a quarter's return or debt against profit, the twelve months to its end
    currency: str = ""  # of an amount made with the price, where it is not the currency of the reports

    @property
    def restated(self) -> bool:
        return any(reported.restated for reported in self.figures)

    @property
    def amendments(self) -> list[Document]:
        """The amended reports a value rests on, to be named with their dates."""
        return list(dict.fromkeys(reported.last.document for reported in self.figures if reported.last.document.amends))

    def compared(self) -> Result:
        """As Compare shows it (REQ-2615): a value that rests on a failed check is an empty cell there, with that reason."""
        if self.value is None or not self.failed_checks:
            return self
        return replace(self, value=None, reason=CHECK_FAILED, detail=self.failed_checks[0].name)


class _Empty(Exception):
    def __init__(self, reason: str, detail: str, part_missing: bool = False) -> None:
        super().__init__(reason)
        self.reason, self.detail, self.part_missing = reason, detail, part_missing


# ── one measure ────────────────────────────────────────────────────────────────────────────────────────────────────
def calculate(registry: Registry, company: Company, measure_id: str, column: Column | Quarter | None, segment: str | None = None) -> Result:
    """For a quarter the measure's own definition says what it is calculated over (Registry.over_a_quarter): a return or debt against
    profit over the last twelve months to the quarter's end, never over the quarter alone."""
    measure = registry.measures[measure_id]
    working = _Working(registry, company, segment)
    value, reason, detail, currency = None, "", "", ""
    basis, over = registry.over_a_quarter(measure_id) if isinstance(column, Quarter) else "", column
    try:
        if company.kind not in measure.fits:
            raise _Empty(DOES_NOT_FIT, "")
        if column is None:
            raise _Empty(NOT_ENOUGH, "the stored reports do not give this period")
        if isinstance(column, Quarter) and basis == TWELVE_MONTHS:
            over = quarters.twelve_months(company.figures, column)
            if over is None:
                raise _Empty(NOT_ENOUGH, f"the twelve months to {column.end:%Y-%m-%d} are not stored")
            working.notes.append(f"last twelve months to {column.end:%Y-%m-%d}: this measure is never made from a single quarter")
        with localcontext(prec=34):
            value = working.value(measure.tree, over)
            if working.priced and company.price_of and measure.unit == "money":  # an amount made with the price is shown in the price's currency
                value, currency = value * company.price_of.rate, DOLLARS  # type: ignore[operator]  # a missing rate ended it in close()
        if currency or working.priced and company.price_of:
            with localcontext(prec=28):  # one sixth of a share has no last digit: the six digits more above are there to be rounded here
                value = +value
    except _Empty as empty:
        reason, detail = empty.reason, empty.detail
    checks = {id(check): check for used in working.used.values() for document in used.documents
              for check in company.failed.get((document.id, used.last.end), ())}
    return Result(measure.id, measure.version, column, value, reason, detail, tuple(dict.fromkeys(working.notes)), tuple(working.used.values()),
                  (*checks.values(), *dict.fromkeys(working.failed)), basis, tuple(dict.fromkeys(working.calculated)), over if column else None, currency)


def line_of_quarter(registry: Registry, company: Company, line_id: str, quarter: Quarter) -> Result:
    """One line of the registry in one quarter, in the shape of a measure's result: the three months as reported or made from the
    year-to-date figures (`calculated` says how), what stands at a day at the quarter's end, or the reason why there is none."""
    line, working = registry.lines[line_id], _Working(registry, company, None)
    value, reason, detail = None, "", ""
    try:
        value = working.line(line, quarter)
    except _Empty as empty:
        reason, detail = empty.reason, empty.detail
    checks = {id(check): check for used in working.used.values() for document in used.documents
              for check in company.failed.get((document.id, used.last.end), ())}
    return Result(line.id, registry.version[0], quarter, value, reason, detail, tuple(dict.fromkeys(working.notes)), tuple(working.used.values()),
                  (*checks.values(), *dict.fromkeys(working.failed)), QUARTER if line.period == "flow" else AT_END, tuple(dict.fromkeys(working.calculated)), quarter)


class _Working:
    """The way from the figures to one value; it keeps what was used and what must be said beside it."""

    def __init__(self, registry: Registry, company: Company, segment: str | None) -> None:
        self.registry, self.company, self.figures, self.segment = registry, company, company.figures, segment
        self.used: dict[tuple[str, dt.date | None, dt.date], Reported] = {}
        self.notes: list[str] = []
        self.calculated: list[str] = []
        self.priced = False  # the price was used
        self.failed: list[Check] = []  # of a quarter held against its year to date (quarters.QUARTERS_ADD_UP)

    def value(self, node: ast.expr, column: Period, opening: bool = False) -> Decimal:
        match node:
            case ast.Constant(value=number):
                return Decimal(number)
            case ast.UnaryOp(operand=inner):
                return -self.value(inner, column, opening)
            case ast.Name(id=name) if name in self.registry.measures:
                return self.value(self.registry.measures[name].tree, column, opening)
            case ast.Name(id=name):
                return self.line(self.registry.lines[name], column, opening)
            case ast.BinOp(left=left, op=op, right=right):
                first, second = self.value(left, column, opening), self.value(right, column, opening)
                match op:
                    case ast.Add():
                        return first + second
                    case ast.Sub():
                        return first - second
                    case ast.Mult():
                        return first * second
                if isinstance(right, ast.Call) and right.func.id == "average":
                    for of_day in (True, False):
                        self.above_zero(self.value(right.args[0], column, opening=of_day), right, or_zero=True)
                return first / self.above_zero(second, right)
            case ast.Call(func=ast.Name(id=name), args=args):
                return self.call(name, args, column)
        raise TypeError(f"an expression holds {ast.dump(node)}")  # the registry lets nothing else in

    def call(self, name: str, args: list[ast.expr], column: Period) -> Decimal:
        match name:
            case "opening":
                return self.value(args[0], column, opening=True)
            case "average":
                return (self.value(args[0], column, opening=True) + self.value(args[0], column)) / 2
            case "prior":
                return self.value(args[0], self.prior(column))
            case "average_growth":
                steps, then = ast.literal_eval(args[1]), column
                for _ in range(steps):
                    then = self.prior(then)
                first, last = self.value(args[0], then), self.value(args[0], column)
                return (self.above_zero(last, args[0]) / self.above_zero(first, args[0])) ** (Decimal(1) / steps) - 1
            case "if_filed":
                line = self.registry.lines[ast.unparse(args[0])]
                try:
                    return self.line(line, column)
                except _Empty as empty:
                    if empty.reason != NOT_REPORTED or empty.part_missing:  # a line that is there without its whole amount is not none
                        raise
                    self.notes.append(f"the filing has no line for {line.name.lower()}")
                    return Decimal(0)
            case "tax_rate":
                return self.tax_rate(column)
            case "latest":
                line, close = self.registry.lines[ast.unparse(args[0])], self.close(column)
                found = self.figures.latest(line.id, close.day)
                refused = self.figures.not_taken(line.id, close.day)
                if refused and (found is None or refused.end > found.last.end):  # a newer count was given and not taken: an older one is not shown in its place
                    raise _Empty(NOT_REPORTED, f"{' and '.join(refused.missing)} (part of: {line.name.lower()}), {refused.end:%Y-%m-%d}", part_missing=True)
                if found is None:
                    raise _Empty(NOT_REPORTED, line.name)
                if found.last.end < column.at:
                    raise _Empty(NOT_REPORTED, f"{line.name}: the last count, of {found.last.end}, is older than the balance sheet of {column.at}")
                self.use(found)
                self.notes.append(f"{line.name.lower()} as of {found.last.end}")
                return found.last.value
            case "close":
                close, of = self.close(column).value, self.company.price_of
                self.priced = True
                if of is None:
                    return close
                self.notes += of.notes
                return of.of_one_share(close)
        raise TypeError(f"an expression calls {name}")

    def close(self, column: Period) -> Close:
        close = self.company.close
        if close is None or close.day < column.at:
            raise _Empty(NO_PRICE, f"the last stored close, of {close.day}, is older than the balance sheet of {column.at}" if close else "")
        if self.company.price_of and self.company.price_of.why:
            raise _Empty(self.company.price_of.reason, self.company.price_of.why)
        return close

    def prior(self, column: Period) -> Period:
        if isinstance(column, Quarter):
            same = quarters.same_quarter_before(self.figures, column)
            if same is None:  # never the quarter before it
                raise _Empty(NOT_ENOUGH, f"the same quarter of the year before {column.end:%Y-%m-%d} is not stored")
            if same.weeks != column.weeks:
                self.notes.append(f"a quarter of {column.weeks} weeks against one of {same.weeks} weeks a year before")
            return same
        before = self.figures.prior(column)
        if before is None:
            raise _Empty(NOT_ENOUGH, f"the year before {column.start:%Y-%m-%d} is not stored")
        return before

    def above_zero(self, value: Decimal, node: ast.expr, or_zero: bool = False) -> Decimal:
        """What is divided by. A ratio to a loss or to nothing would read as its opposite."""
        if value < 0 or value == 0 and not or_zero:
            named = [self.registry.measures[name].label if name in self.registry.measures else self.registry.lines[name].name
                     for name in ([node.id] if isinstance(node, ast.Name) else [n.id for n in ast.walk(node) if isinstance(n, ast.Name)])
                     if name in self.registry.measures or name in self.registry.lines]
            raise _Empty(NO_MEANING, f"{' and '.join(named)} is zero or negative")
        return value

    def use(self, reported: Reported) -> None:
        self.used[(reported.last.line, reported.last.start, reported.last.end)] = reported
        if reported.last.note:
            self.notes.append(reported.last.note)

    # ── a line ──
    def line(self, line: Line, column: Period, opening: bool = False) -> Decimal:
        parts = self.parts(line, column, opening)
        for _, reported in parts:
            self.use(reported)
        return sum((sign * reported.last.value for sign, reported in parts), Decimal(0))

    def parts(self, line: Line, column: Period, opening: bool = False) -> list[tuple[int, Reported]]:
        """The stored figures a line is made of in this column, each with its sign."""
        if isinstance(column, Quarter):
            return self.of_quarter(line, column, opening)
        if line.period == "date":
            return [(1, self.stored(line, None, column.opening if opening else column.at))]
        if not column.to_date:
            return [(1, self.stored(line, column.start, column.end))]
        periods = [(1, column.start, column.end), (1, column.end + _DAY, column.to_date), (-1, column.start, column.before)]
        if line.one_off or line.id in {other.total for other in self.registry.lines.values()}:
            found = self.where_named(line, periods)
            return found if len(found) < len(periods) or self.same_names(found) else self.by_quarter(line, column)
        three = [(sign, self.stored(line, start, end)) for sign, start, end in periods]
        return three if line.unit != "money" or self.same_names(three) else self.by_quarter(line, column)

    @staticmethod
    def same_names(parts: list[tuple[int, Reported]]) -> bool:
        return len({(reported.last.place, reported.last.stand_in) for _, reported in parts}) == 1

    def by_quarter(self, line: Line, column: Column) -> list[tuple[int, Reported]]:
        """The last twelve months of a line whose three amounts are read under different names of the source: one may hold what another
        does not, so like is held against like quarter by quarter (SPEC-0027 §4o, point 7). Empty where one of the four is."""
        four = quarters.four_of(self.figures, column)
        if four is None:
            raise _Empty(NOT_PUBLISHED, f"{line.name}: {MIXED_NAMES}, and the four quarters to {column.at:%Y-%m-%d} are not all stored", part_missing=True)
        try:
            made = [part for quarter in four for part in self.of_quarter(line, quarter, False)]
        except _Empty as empty:  # a part of the twelve months is missing: never "the filing has no line", which would count as nothing
            raise _Empty(empty.reason, empty.detail, part_missing=True) from empty
        self.notes.append(f"{line.name.lower()}: {MIXED_NAMES}, so the last twelve months are the sum of its four newest quarters")
        return made

    def of_quarter(self, line: Line, quarter: Quarter, opening: bool) -> list[tuple[int, Reported]]:
        """A line in one quarter (quarters.amount): as reported, or made from the year-to-date figures and said so, or empty with the
        reason: a restated year, two amounts read in different ways, quarters that do not add up, a count of shares."""
        if line.period == "date":
            return [(1, self.stored(line, None, quarter.opening if opening else quarter.at))]
        one_off = bool(line.one_off) or line.id in {other.total for other in self.registry.lines.values()}
        got = quarters.amount(self.figures, line, quarter, self.segment, one_off)
        when = f"{quarter.start:%Y-%m-%d} to {quarter.end:%Y-%m-%d}"
        if got.reason:
            raise _Empty(NOT_PUBLISHED, f"{line.name}, {when}: {got.reason}", part_missing=True)
        if got.missing:
            self.stored(line, *got.missing)  # says which period is missing, in the words of every other column
        if quarter.weeks != quarters.USUAL_WEEKS:
            self.notes.append(f"a quarter of {quarter.weeks} weeks")
        if quarter.transition:
            self.notes.append(quarters.TRANSITION)
        if got.note:
            self.notes.append(f"{line.name.lower()}: {got.note}")
        self.failed += got.checks
        if got.calculated:
            self.calculated.append(f"{line.name.lower()}, {when}: {got.calculated}")
            self.notes.append(f"{line.name.lower()} of the quarter is {got.calculated}")
        return list(got.parts)

    def where_named(self, line: Line, periods: list[tuple[int, dt.date, dt.date | None]]) -> list[tuple[int, Reported]]:
        """A one-off item over the last twelve months: a report names it only where there was one, so it is taken from the
        reports that do, and the note names the others. Without the year, the part of that year is not taken off either.
        A report that gives it only inside a total does name it: then there is no figure."""
        found, absent = [], []
        for sign, start, end in periods:
            try:
                found.append((sign, self.stored(line, start, end)))
            except _Empty as empty:
                if empty.reason != NOT_REPORTED or empty.part_missing:
                    raise
                absent.append((start, end, empty))
        if any(end == periods[0][2] for _, end, _ in absent):
            found = [(sign, reported) for sign, reported in found if sign > 0]
        if not found:
            raise absent[0][2]
        if absent:
            self.notes.append(f"{line.name.lower()} is not named for {' and '.join(f'{start} to {end}' for start, end, _ in absent)}, and counted without it")
        return found

    def stored(self, line: Line, start: dt.date | None, end: dt.date | None) -> Reported:
        if end is None:
            raise _Empty(NOT_ENOUGH, "the same part of the year before is not stored")
        found = self.figures.get(line.id, start, end, self.segment)
        if found is None:
            when = f"{start:%Y-%m-%d} to {end:%Y-%m-%d}" if start else f"{end:%Y-%m-%d}"
            if self.segment and not self.figures.segments:
                raise _Empty(NO_SEGMENTS, "")
            if missing := self.figures.missing(line.id, start, end):
                raise _Empty(NOT_REPORTED, f"{' and '.join(missing)} (part of: {line.name.lower()}), {when}", part_missing=True)
            raise _Empty(NOT_REPORTED if self.figures.has_period(start, end) else NOT_ENOUGH, f"{line.name}, {when}")
        return found

    # ── the tax rate (intent §7 question 2) ──
    def tax_rate(self, column: Period) -> Decimal:
        lines = self.registry.lines
        tax, before_tax = self.line(lines["income_tax"], column), self.line(lines["pretax_income"], column)
        if before_tax == 0:
            return self.statutory(column, "income before tax is zero")
        rate = tax / before_tax
        if rate < 0:
            return self.statutory(column, "the year's own rate is negative")
        if rate > HIGHEST_RATE:
            return self.statutory(column, "the year's own rate is above 35%")
        for line in lines.values():
            if line.one_off and self.moves_the_rate(line, column, tax, before_tax):
                return self.statutory(column, f"the year's own rate is moved by more than five points by a one-off item: {line.name.lower()}")
        return rate

    def moves_the_rate(self, line: Line, column: Period, tax: Decimal, before_tax: Decimal) -> bool:
        """Whether the year's rate differs by more than five points from what it would be without this item. A cost or a
        gain is taken out together with tax at the statutory rate, so an item taxed as usual moves nothing."""
        try:
            parts = self.parts(line, column)
        except _Empty as empty:
            total = self.registry.lines[line.total] if line.total else None
            try:
                if total is None:
                    if empty.part_missing:  # it is there, but not as one amount: the rate stands, and says what it does not know
                        self.notes.append(f"{line.name.lower()} could not be weighed in the tax rate: {empty.detail}")
                    return False
                parts = self.parts(total, column)  # where the item stands only inside its total, all of that is a one-off
            except _Empty:
                if empty.part_missing:
                    self.notes.append(f"{line.name.lower()} could not be weighed in the tax rate: not reported is {empty.detail}")
                return False
            self.notes.append(f"{line.name.lower()} was weighed in the tax rate as {total.name[0].lower()}{total.name[1:]}")
        amount = sum((sign * reported.last.value for sign, reported in parts), Decimal(0))
        if line.one_off == "tax":
            tax_without, before_without = tax - amount, before_tax
        else:
            cost = amount if line.one_off == "charge" else -amount
            tax_without, before_without = tax + cost * self.known_rate(column), before_tax + cost
        moved = before_without == 0 or abs(tax / before_tax - tax_without / before_without) > MOVED_BY
        if moved:
            for _, reported in parts:
                self.use(reported)
        return moved

    def known_rate(self, column: Period) -> Decimal:
        constant = self.registry.constants[STATUTORY]
        if column.start < constant.since:
            raise _Empty(NOT_ENOUGH, f"the US statutory tax rate is recorded for years beginning {constant.since:%Y-%m-%d} or later")
        return constant.value

    def statutory(self, column: Period, because: str) -> Decimal:
        rate = self.known_rate(column)
        self.notes.append(f"US statutory tax rate of {rate * 100:f}% used, because {because}".replace(".00%", "%"))
        return rate


# ── tables ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def table(registry: Registry, company: Company, place: str, columns: Sequence[Column], segment: str | None = None) -> dict[str, list[Result]]:
    """The measures of a block or an angle, each over the columns."""
    return {measure.id: [calculate(registry, company, measure.id, column, segment) for column in columns] for measure in registry.at(place)}


@dataclass(frozen=True)
class Business:
    """REQ-2606: the company, and each segment; without segments the reason that is shown."""

    columns: list[Column]
    total: dict[str, list[Result]]
    segments: dict[str, dict[str, list[Result]]]
    reason: str


def business(registry: Registry, company: Company) -> Business:
    columns = company.figures.columns()
    return Business(columns, table(registry, company, "business", columns),
                    {segment: table(registry, company, "business", columns, segment) for segment in company.figures.segments},
                    "" if company.figures.segments else NO_SEGMENTS)


def best(measure: Measure, results: Sequence[Result]) -> list[int]:
    """The places of the best value in a row, more than one when they are equal; none without a better direction. Of multiples the
    lowest is the best, but a negative one never is (the owner, 2026-12-29). The one exception (the owner, 2026-12-30): net debt to
    EBITDA, plain and adjusted for leases. It has a value only when what it is divided by is above zero (a division by zero or by a
    loss gives the reason NO_MEANING and no value), so below zero it says that cash is larger than the debt, and that may be the best.
    Among companies with net cash none is the better one: 100 of net cash on an EBITDA of 10 is -10, on one of 1,000 it is -0.1, and
    the first is not a hundred times as good. So for these two measures every value below zero is the best, and all of them are marked."""
    net_cash = measure.id in NET_CASH_MAY_BE_BEST
    values = [result.value for result in results if result.value is not None and not (measure.unit == "times" and result.value < 0 and not net_cash)]
    if measure.better == "none" or len(values) < 2:
        return []
    if net_cash and min(values) < 0:
        return [n for n, result in enumerate(results) if result.value is not None and result.value < 0]
    top = max(values) if measure.better == "high" else min(values)
    return [n for n, result in enumerate(results) if result.value == top]


@dataclass(frozen=True)
class Comparison:
    names: list[str]
    columns: list[Column | None]
    warnings: list[str]
    rows: dict[str, list[Result]]
    best: dict[str, list[int]]


def compare(registry: Registry, companies: Mapping[str, Company], angle: str, last_twelve_months: bool) -> Comparison:
    """REQ-2615: one period for all, the warnings, and a reason in every empty cell."""
    if not 2 <= len(companies) <= MOST_COMPARED:
        raise ValueError(f"Compare takes two to {MOST_COMPARED} companies")
    names, all_of = list(companies), list(companies.values())
    columns = [company.figures.last_twelve_months() if last_twelve_months else next(iter(company.figures.years[-1:]), None) for company in all_of]
    rows = {measure.id: [calculate(registry, company, measure.id, column).compared() for company, column in zip(all_of, columns, strict=True)]
            for measure in registry.at(angle)}
    return Comparison(names, columns, warnings(dict(zip(names, columns, strict=True))), rows,
                      {name: best(registry.measures[name], row) for name, row in rows.items()})


def warnings(columns: Mapping[str, Column | None]) -> list[str]:
    known = {name: column for name, column in columns.items() if column}
    said = []
    if len({column.end_month for column in known.values()}) > 1:
        said.append("The fiscal years end in different months: " + ", ".join(f"{name} in {calendar.month_name[c.end_month]}" for name, c in known.items()) + ".")
    if len({column.fiscal_year for column in known.values()}) > 1:
        said.append("The latest fiscal years are not the same: " + ", ".join(f"{name} {column.fiscal_year}" for name, column in known.items()) + ".")
    return said


def price_over_time(closes: Mapping[str, Sequence[Close]]) -> dict[str, list[Close]]:
    """Every line starts at 100 on the first day for which all companies with stored closes have one; a company without any
    gets an empty line (its reason is "no stored price")."""
    by_day = {name: {close.day: close.value for close in line} for name, line in closes.items()}
    shared = set.intersection(*(set(days) for days in by_day.values() if days)) if any(by_day.values()) else set()
    if not shared:
        return {name: [] for name in closes}
    first = min(shared)
    return {name: [Close(day, 100 * value / days[first]) for day, value in sorted(days.items()) if day >= first] if days else []
            for name, days in by_day.items()}
