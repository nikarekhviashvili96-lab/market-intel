"""From stored figures to the inputs of the valuation (SPEC-0027 §4a, §4b, §4c, §4f, §4j, §4l, §4m; PLAN-0018 T2).

Pure functions: no database, no network, Decimal only. `inputs(stored, settings)` gives the kind of company, the
figures of year 0, a suggestion for every input the rules can make (with its sentence why, its source and date),
every warning, and the name of every input that is missing with nothing to stand in. A missing input is never
filled silently. `Inputs.request()` is the part the engine of `ingest/valuation` takes (`Figures`, `InputValue`).

Money is in millions of dollars, shares in millions, rates and margins in percent (10 is 10%).
"""
from __future__ import annotations

import datetime as dt
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Context, Decimal, DivisionByZero, FloatOperation, InvalidOperation, Overflow, localcontext
from typing import Any

from .settings import Refused, Settings, in_words

CONTEXT = Context(prec=50, traps=[InvalidOperation, DivisionByZero, Overflow, FloatOperation])
CASES = ("bear", "base", "bull")
ALL = "all"
MINUS = "\u2212"
HUNDRED = Decimal(100)

# §4b: where a growth made by the rule is held; §4l: how far the last year may lie outside, and what can be carried
GROWTH_LIMITS = (Decimal(-5), Decimal(25))
FAR = Decimal(5)
AS_IF = {"growth": (Decimal(-50), Decimal(150)), "margin": (Decimal(-50), Decimal(90))}
MOST_SALES_TO_CAPITAL = Decimal(10)
SHEETS_IN_USE = 6  # five yearly values of sales to capital rest on six balance sheets
PREFERRED_SHARE = Decimal(5)  # percent of the capital
REPORT_MONTHS = 14
PRICE_BUSINESS_DAYS = 5

FINANCIAL, SHORT, LOSSES, SEVERAL, STEADY = "financial", "short history", "losses or a turn-round", "several very different businesses", "steady"
DCF = "DCF on free cash flow to the firm"
KIND_SENTENCES = {
    FINANCIAL: "A bank's debt is its raw material, not its financing, so a cost of all capital has no meaning here; it comes with the banks' method.",
    SHORT: "There are only {n} years of figures, so the assumptions below rest on little and should be set by you.",
    LOSSES: "It earns too little today for a multiple of profit to mean anything; its value rests on the margin it returns to, and only a forecast shows that.",
    SEVERAL: "It is valued as one firm; its businesses differ, and the filings' structured data give no figures by segment to value each apart.",
    STEADY: "Its value comes from the cash its operations produce for lenders and shareholders together, so that cash is discounted at the cost of all its capital.",
}

# The specification's words
GAIN_INSIDE = "Operating income of {year} holds a {what} of {amount} on disposals; the valuation uses {x} without it."
MARGIN_NOT_OWN = "The margin target is not from this company's own history"
# What stands in where the company's own figures give nothing usable (the owner's order of 2027-01-01): the owner's own words beside
# the field and at the result. The order is fixed: the company's own figures, its industry's row of the table, the market's row.
WEAK_INDUSTRY = "Weak: the company's own figures give no usable value, so this is the average of its industry."
WEAK_MARKET = "Weak: the company's own figures give no usable value and its industry gives none either, so this is the average of the market."
WEAK_NO_INDUSTRY = "Weak: no industry is confirmed for this company, so this is the average of the market."
WEAK_STATUTORY = "Weak: the company's own figures give no usable value, so this is the US statutory rate."
INDUSTRY, MARKET = "industry", "market"
# The company's own sales to capital above the rule's limit takes the limit itself (the owner, 2027-01-01): not a stand-in, and not "Weak"
# (the sentence of SPEC-0027 §4b and §4m, word for word)
LIMITED = "This company's own sales to capital is {x}, above the rule's limit of 10; 10 is used."
# Bear and Bull around a stand-in lie as far from it as the company's own yearly values lie from their own middle; around a margin
# never further than this share of the stand-in: a spread measured in loss years can be wider than the level it is put around.
MOST_SPREAD = Decimal("0.5")
WHAT_STANDS_IN = {"growth": "the yearly growth of revenue over five years", "margin": "the operating margin",
                  "sales_to_capital": "the revenue for each dollar of invested capital"}
NO_SALES_TO_CAPITAL = "Sales to capital cannot be read from this company's history ({n})"
INVESTMENTS_NOT_COUNTED = "long-term investments are not counted"
AVERAGE_COUNT = "the share count is an average of the period, not the count of a day"
PREFERRED_MISSING = "the amount of the preferred shares is missing"
RISK_FREE_MISSING = "the risk-free rate is missing"
# Written by the builder where the specification asks for a line without giving its words
PRELIMINARY = "PRELIMINARY: the industry group {group} is a proposal, not confirmed by the owner; beta and any margin stand-in rest on it."


def exact() -> Any:
    return localcontext(CONTEXT)


def shown(value: Decimal, digits: int = 1) -> str:
    """Half away from zero to the digits shown, with thousands separated and a true minus sign."""
    with exact():
        rounded = value.quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    text = f"{abs(rounded):,.{digits}f}"
    return (MINUS if rounded < 0 else "") + text


def percent(value: Decimal, digits: int = 1) -> str:
    return shown(value, digits) + "%"


def money(value: Decimal) -> str:
    return shown(value, 0)


def dollars(value: Decimal) -> str:
    """An amount of money in a sentence, with its unit: the stored figures are in millions of dollars."""
    return money(value) + " million dollars"


# ------------------------------------------------------------------------------------------- what is stored
@dataclass(frozen=True)
class Year:
    """One fiscal year as stage 1 stores it. `None` always means: not stored, never a nought."""

    fiscal_year: int
    end: dt.date
    revenue: Decimal | None = None
    operating_income: Decimal | None = None  # as reported
    disposal_gain: Decimal | None = None  # stage 1's gain or loss on disposals of assets and of a business, together
    disposal_gains_inside: Decimal | None = None  # how much of it stands inside operating income; None: cannot be told
    net_operating_assets: Decimal | None = None  # the plain figure, at the year's end
    long_term_investments: Decimal | None = None
    equity_method_investments: Decimal | None = None
    unlisted_equity_investments: Decimal | None = None
    tax_rate_used: Decimal | None = None  # stage 1's, in percent

    @property
    def gain_inside(self) -> Decimal:
        return self.disposal_gains_inside or Decimal(0)

    @property
    def operating_income_used(self) -> Decimal | None:
        """Operating income without a gain on disposals that stands inside it (§4b)."""
        return None if self.operating_income is None else self.operating_income - self.gain_inside

    @property
    def gain_untold(self) -> bool:
        return bool(self.disposal_gain) and self.disposal_gains_inside is None


@dataclass(frozen=True)
class Stored:
    ticker: str
    years: tuple[Year, ...]  # consecutive fiscal years, oldest first; the last is year 0
    financial: bool = False
    playbooks: tuple[str, ...] = ()
    filing: str = ""  # the annual report of year 0, as the page names it
    tax_reason: str = ""  # stage 1's own reason for `tax_rate_used` of year 0
    interest_expense: Decimal | None = None
    borrowings: Decimal | None = None
    borrowings_opening: Decimal | None = None
    cash_and_investments: Decimal | None = None
    market_value: Decimal | None = None
    long_term_investments_note: str = ""  # stage 1's note where the line is a stand-in
    equity_method_income_inside: Decimal | None = None  # 0: no line of operating income in the filing's sum; None: cannot be told
    pension_deficit: Decimal | None = None
    pension_deficit_note: str = ""
    pension_surplus: Decimal | None = None
    pension_deficit_current: Decimal | None = None
    preferred_shares: Decimal | None = None
    preferred_missing: bool = False  # the filing shows preferred shares and no amount of them is stored
    preferred_source: str = ""  # "typed from print", or the document
    minority_interests: Decimal | None = None  # non-controlling interests, redeemable ones too
    operating_lease_liabilities: Decimal | None = None
    net_income: Decimal | None = None
    cover_shares: Decimal | None = None  # the count on the cover of the annual report of year 0
    cover_day: dt.date | None = None
    cover_refused: bool = False  # stage 1 refused the cover's count: it may be one class of several
    diluted_average: Decimal | None = None
    basic_average: Decimal | None = None
    newest_cover: Decimal | None = None
    newest_cover_day: dt.date | None = None
    price: Decimal | None = None
    price_day: dt.date | None = None
    risk_free: Decimal | None = None
    risk_free_day: dt.date | None = None
    failed_checks: tuple[tuple[str, dt.date], ...] = ()  # (the check, the end of the period it failed for)
    today: dt.date | None = None
    # What the market value and the newest count are made again from when the close of another day is put in
    # (`document.with_market`): every stored count of the whole company's shares at a day, in millions, oldest first, and
    # the days of the counts a filing gave and stage 1 did not take (one may be one class of several).
    counts: tuple[tuple[dt.date, Decimal], ...] = ()
    counts_refused: tuple[dt.date, ...] = ()


# ------------------------------------------------------------------------------------------- what comes out
@dataclass(frozen=True)
class Suggestion:
    id: str
    value: Decimal
    why: str
    source: str
    date: str
    case: str = ALL
    weak: str = ""  # the one sentence where the value is a stand-in for the company's own figures; "" where it is the rule's own


@dataclass(frozen=True)
class Reason:
    """Why an input has no suggestion of the rules, in words; and how the engine's own count of shares is made."""

    id: str
    why: str
    source: str
    case: str = ALL


@dataclass(frozen=True)
class Warning:  # noqa: A001 - the specification's word
    id: str
    sentence: str


@dataclass(frozen=True)
class Kind:
    name: str
    recommended: str | None
    sentence: str
    reasons: tuple[str, ...]
    warned: bool = False


@dataclass(frozen=True)
class Driver:
    """One driver's series and what the table of §4b makes of it. `history` is the table's own value before a
    limit; `used` after it. All three are None where the rule gives none."""

    id: str
    years: tuple[int, ...]
    values: tuple[Decimal, ...]
    n: int
    row: str
    history: dict[str, Decimal | None]
    used: dict[str, Decimal | None]
    names: dict[str, str]
    stand_in: str = ""  # "industry" or "market" where `used` is a stand-in and not the company's own history
    limited: bool = False  # the company's own value lies above the rule's limit, and `used` is the limit itself


@dataclass(frozen=True)
class FarOutside:
    driver: str
    last: Decimal
    direction: str
    rule_bear: Decimal
    rule_base: Decimal | None
    rule_bull: Decimal
    cut_by_limit: bool
    too_far: bool
    cut_cases: tuple[str, ...] = ()  # of which of Bear and Bull `cut_by_limit` is true


@dataclass(frozen=True)
class CostOfCapital:
    """The parts, and what they give by the formulas of §4c. The engine calculates these again from the
    suggestions; they stand here so that a table of the inputs can show them."""

    risk_free: Decimal | None = None
    premium: Decimal | None = None
    beta_unlevered: Decimal | None = None
    group: str | None = None
    debt: Decimal | None = None
    equity: Decimal | None = None
    debt_weight: Decimal | None = None
    cover: Decimal | None = None
    rating: str | None = None
    spread: Decimal | None = None
    spread_from: str = ""
    beta: Decimal | None = None
    cost_of_equity: Decimal | None = None
    cost_of_debt: Decimal | None = None
    wacc: Decimal | None = None


@dataclass(frozen=True)
class BridgeLine:
    step: int
    id: str
    sign: str
    amount: Decimal | None
    words: str


@dataclass(frozen=True)
class Inputs:
    ticker: str
    kind: Kind
    figures: dict[str, Any]
    suggestions: tuple[Suggestion, ...]
    warnings: tuple[Warning, ...]
    missing: tuple[str, ...]
    drivers: dict[str, Driver] = field(default_factory=dict)
    cost_of_capital: CostOfCapital = CostOfCapital()
    bridge: tuple[BridgeLine, ...] = ()
    far_outside: tuple[FarOutside, ...] = ()
    year0: dict[str, Any] = field(default_factory=dict)
    preliminary: bool = False
    reasons: tuple[Reason, ...] = ()

    def of(self, id_: str, case: str = ALL) -> Suggestion | None:
        return next((s for s in self.suggestions if s.id == id_ and s.case == case), None)

    def warned(self, id_: str) -> list[str]:
        return [w.sentence for w in self.warnings if w.id == id_]

    def request(self) -> dict[str, Any]:
        """What the engine takes: its `Figures`, one `InputValue` for each suggestion, and the history its warnings compare with."""
        years = self.year0.get("return_on_capital_years")
        note = f"The median return on invested capital is of {years} year{'' if years == 1 else 's'}, fewer than five." if years is not None and years < 5 else ""
        return {"figures": self.figures,
                "values": [{"id": s.id, "value": s.value, "whose": "suggestion", "case": s.case, "source": s.source, "date": s.date}
                           for s in self.suggestions],
                # for §4j's warning of a return in year 10 above twice this median: the engine's side makes the sentence
                "history": {"return_on_capital_median": self.year0.get("return_on_capital_median"), "return_on_capital_years": years, "return_on_capital_note": note,
                            # §4d, rule A: the newest unbroken run of yearly returns on capital, at most five, oldest first
                            "return_on_capital_values": self.year0.get("return_on_capital_values"),
                            # REQ-2758: the own yearly rates behind the start of growth, for the one line of a steady company
                            "growth_values": self.year0.get("growth_values"),
                            # the yearly values behind the rule's sales to capital, for §4l's sentence on a last year far from their median
                            "sales_to_capital_values": self.year0.get("sales_to_capital_values"),
                            # the drivers whose suggestions stand in for the company's own years: no last year is "far from its own history" there
                            "stand_ins": [id_ for id_ in ("growth", "margin") if id_ in self.drivers and self.drivers[id_].stand_in]}}


# ------------------------------------------------------------------------------------------- the rules
def by_number(values: tuple[Decimal, ...]) -> tuple[int, str, dict[str, Decimal | None], dict[str, str]]:
    """§4b, "How many values a rule has": the newest values, at most five, and what Bear, Base and Bull are."""
    ordered, n = sorted(values[-5:]), len(values[-5:])
    none: dict[str, Decimal | None] = dict.fromkeys(CASES)
    if n == 5:
        return n, "five values: the second lowest, the median (the third), the second highest", dict(zip(CASES, ordered[1:4], strict=True)), {
            "bear": "second lowest", "base": "middle", "bull": "second highest"}
    if n == 4:
        return n, "four values: the lowest, the mean of the two middle values, the highest", {
            "bear": ordered[0], "base": (ordered[1] + ordered[2]) / 2, "bull": ordered[3]}, {"bear": "lowest", "base": "mean of the two middle ones", "bull": "highest"}
    if n == 3:
        return n, "three values: the lowest, the median (the second), the highest", dict(zip(CASES, ordered, strict=True)), {
            "bear": "lowest", "base": "middle", "bull": "highest"}
    return n, f"{n} value{'' if n == 1 else 's'}: the rule gives none, and the owner sets the slider", none, {}


def _newest_run(years: tuple[Year, ...], value_of: Any) -> tuple[tuple[int, ...], tuple[Decimal, ...]]:
    """The newest values of a yearly series, at most five, oldest first; the series ends where a year gives none."""
    found: list[tuple[int, Decimal]] = []
    for at in range(len(years) - 1, -1, -1):
        value = value_of(at)
        if value is None or len(found) == 5:
            break
        found.append((years[at].fiscal_year, value))
    found.reverse()
    return tuple(y for y, _ in found), tuple(v for _, v in found)


def growth_of(years: tuple[Year, ...], at: int) -> Decimal | None:
    if at < 1 or years[at].revenue is None or years[at - 1].revenue is None or years[at - 1].revenue <= 0:
        return None
    return (years[at].revenue / years[at - 1].revenue - 1) * HUNDRED


def margin_of(years: tuple[Year, ...], at: int) -> Decimal | None:
    year = years[at]
    if year.revenue is None or year.revenue <= 0 or year.operating_income_used is None:
        return None
    return year.operating_income_used / year.revenue * HUNDRED


# §4f step 3 with the review's rules of 2026-12-30 (one asset in one place):
WHOLE, LESS_EQUITY_METHOD, PARTS, NOTHING = "the whole line", "the line less the equity-method investments", "the parts stored beside the empty line", "nothing"


def investments_rule(stored: Stored) -> str:
    year = stored.years[-1]
    outside = stored.equity_method_income_inside == 0
    if year.long_term_investments is None:
        return PARTS if year.unlisted_equity_investments is not None or (outside and year.equity_method_investments is not None) else NOTHING
    if not year.equity_method_investments or outside:
        return WHOLE
    return WHOLE if years_without_equity_method(stored) else LESS_EQUITY_METHOD


def years_without_equity_method(stored: Stored) -> tuple[int, ...]:
    """The owner, 2027-01-01: where the equity-method amount is not reported in every year, it is taken out in no year, so that all
    years are measured alike. Every year: the balance sheets in use."""
    return tuple(year.fiscal_year for year in sheets_in_use(stored) if year.equity_method_investments is None)


def sheets_in_use(stored: Stored) -> tuple[Year, ...]:
    """The balance sheets the series of sales to capital can rest on: back from year 0 while net operating assets and long-term
    investments are stored, at most six (five yearly values). An older stored year behind a gap is never used, so it is not counted."""
    used: list[Year] = []
    for year in reversed(stored.years[-SHEETS_IN_USE:]):
        if year.net_operating_assets is None or year.long_term_investments is None:
            break
        used.append(year)
    return tuple(reversed(used))


def investments_added(stored: Stored, year: Year) -> Decimal | None:
    """What step 3 of the bridge adds for a year's balance sheet, by the rule year 0 falls under; None where the
    year does not store what that rule needs. Exactly this amount leaves invested capital, and nothing else does."""
    rule, outside = investments_rule(stored), stored.equity_method_income_inside == 0
    if rule == NOTHING:
        return Decimal(0)
    if rule == PARTS:
        year0, total = stored.years[-1], Decimal(0)
        for part, counts in ((year.unlisted_equity_investments, year0.unlisted_equity_investments is not None),
                             (year.equity_method_investments, outside and year0.equity_method_investments is not None)):
            if counts and part is None:
                return None
            total += part if counts else Decimal(0)
        return total
    if year.long_term_investments is None:
        return None
    if rule == WHOLE:
        return year.long_term_investments
    return None if year.equity_method_investments is None else year.long_term_investments - year.equity_method_investments


def invested_capital(stored: Stored, at: int) -> Decimal | None:
    """§4b: net operating assets, plain, less what the bridge adds as its own line."""
    year, added = stored.years[at], investments_added(stored, stored.years[at])
    return None if year.net_operating_assets is None or added is None else year.net_operating_assets - added


def sales_to_capital_of(stored: Stored, at: int) -> Decimal | None:
    if at < 1 or stored.years[at].revenue is None:
        return None
    opening, closing = invested_capital(stored, at - 1), invested_capital(stored, at)
    if opening is None or closing is None or opening + closing == 0:
        return None
    return stored.years[at].revenue / ((opening + closing) / 2)


def return_on_capital_of(stored: Stored, at: int) -> Decimal | None:
    year = stored.years[at]
    if at < 1 or year.operating_income_used is None or year.tax_rate_used is None:
        return None
    opening, closing = invested_capital(stored, at - 1), invested_capital(stored, at)
    if opening is None or closing is None or opening + closing <= 0:
        return None
    return year.operating_income_used * (1 - year.tax_rate_used / HUNDRED) / ((opening + closing) / 2) * HUNDRED


def kind_of(stored: Stored) -> Kind:
    """§4a: the first rule that holds wins."""
    if stored.financial:
        return Kind(FINANCIAL, None, KIND_SENTENCES[FINANCIAL], ("stage 1 marks the company as financial",))
    n = len(stored.years)
    if n < 3:
        return Kind(SHORT, DCF, KIND_SENTENCES[SHORT].format(n=n), (f"{n} fiscal year{'' if n == 1 else 's'} stored, fewer than three",), warned=True)
    last_five = [(year.fiscal_year, year.operating_income_used) for year in stored.years[-5:] if year.operating_income_used is not None]
    below = [f"{fiscal} {money(income)}" for fiscal, income in last_five if income < 0]
    newest = stored.years[-1].operating_income_used
    if (newest is not None and newest < 0) or len(below) >= 2:
        return Kind(LOSSES, DCF, KIND_SENTENCES[LOSSES], (
            f"operating income, without a gain on disposals inside it, is below zero in {len(below)} of the last {len(last_five)} fiscal years ({', '.join(below)})"
            + ("; the last fiscal year is one of them" if newest is not None and newest < 0 else ""),))
    if len(stored.playbooks) >= 2:
        return Kind(SEVERAL, DCF, KIND_SENTENCES[SEVERAL], (f"stage 1 gave it two playbooks: {' and '.join(stored.playbooks[:2])}",), warned=True)
    return Kind(STEADY, DCF, KIND_SENTENCES[STEADY], (
        f"{n} fiscal years stored; operating income below zero in {len(below)} of the last {len(last_five)}; one playbook; not financial",))


def business_days_between(first: dt.date, last: dt.date) -> int:
    """Mondays to Fridays after `first` up to `last`; holidays are not known here and count as business days."""
    return sum(1 for step in range(1, (last - first).days + 1) if (first + dt.timedelta(days=step)).weekday() < 5)


class _Work:
    def __init__(self, stored: Stored, settings: Settings, use_proposed_groups: bool) -> None:
        self.stored, self.settings, self.use_proposed = stored, settings, use_proposed_groups
        self.suggestions: list[Suggestion] = []
        self.warnings: list[Warning] = []
        self.missing: list[str] = []
        self.reasons: list[Reason] = []
        self.year = stored.years[-1] if stored.years else None
        self.filing = stored.filing or (f"the annual report of fiscal {self.year.fiscal_year}" if self.year else "")
        self.day = self.year.end.isoformat() if self.year else ""
        self.on = in_words(self.year.end) if self.year else ""  # the balance-sheet day inside a sentence

    def warn(self, id_: str, sentence: str) -> None:
        self.warnings.append(Warning(id_, sentence))

    def lack(self, name: str, because: str = "") -> None:
        self.missing.append(f"{name} is missing{': ' + because if because else ''}")

    def reason(self, id_: str, why: str, case: str = ALL, source: str | None = None) -> None:
        """`source`: "" for a reason no filing gives."""
        self.reasons.append(Reason(id_, why, self.filing if source is None else source, case))

    def suggest(self, id_: str, value: Decimal, why: str, source: str = "", date: str = "", case: str = ALL, weak: str = "") -> None:
        self.suggestions.append(Suggestion(id_, value, why, source or self.filing, date or self.day, case, weak))

    # ---- what stands in for the company's own figures: its industry's row, else the market's (the owner's order of 2027-01-01)
    def row_standing_in(self, id_: str, group: str | None) -> tuple[Any, Any, str] | None:
        """The row, its source and whose it is. A row of a margin or of sales to capital that is not above zero is no usable value."""
        settings = self.settings
        table, source = {"growth": (settings.growth, settings.growth_source), "margin": (settings.margins, settings.margins_source),
                         "sales_to_capital": (settings.sales_to_capital, settings.sales_to_capital_source)}[id_]
        for whose, row in ((INDUSTRY, table.get(group) if group else None), (MARKET, settings.market.get(id_))):
            if row is not None and (id_ == "growth" or row.value > 0):
                return row, source, whose
        return None

    def spread(self, driver: Driver) -> tuple[Decimal, Decimal, str]:
        """How far Bear lies below and Bull above a stand-in: as far as the company's own yearly values lie from their own middle,
        measured by the same table of §4b; with two values half their distance; with fewer none can be measured."""
        if driver.n >= 3:
            down, up = driver.history["base"] - driver.history["bear"], driver.history["bull"] - driver.history["base"]
            return down, up, f"as far from it as the {driver.names['bear']} and the {driver.names['bull']} of this company's own {driver.n} yearly values lie from their {driver.names['base']}"
        if driver.n == 2:
            half = abs(driver.values[1] - driver.values[0]) / 2
            return half, half, "half the distance between this company's own two yearly values away from it"
        return Decimal(0), Decimal(0), ""

    def stand_in(self, driver: Driver, group: str | None, cause: str, limits: tuple[Decimal, Decimal] | None = None, spread: bool = True) -> Driver | None:
        """Suggests the stand-in for all three cases, marked weak, and gives the driver with it; None where no table gives a usable row."""
        found = self.row_standing_in(driver.id, group)
        if found is None:
            return None
        row, source, whose = found
        weak = WEAK_INDUSTRY if whose == INDUSTRY else WEAK_MARKET
        digits, unit = (2, "") if driver.id == "sales_to_capital" else (1, " points")
        base_why = f"{cause}; this is {WHAT_STANDS_IN[driver.id]} of {row.group}, {row.firms} companies, {source.data_as_of}."
        down, up, how = self.spread(driver) if spread else (Decimal(0), Decimal(0), "")
        most = row.value * MOST_SPREAD if driver.id == "margin" else None  # a growth is held by the rule's own limits instead
        used: dict[str, Decimal | None] = {}
        for case in CASES:
            if case == "base" or not spread:
                value, why = row.value, base_why if case == "base" or not spread else ""
            else:
                wide = down if case == "bear" else up
                far = max(wide, Decimal(0)) if most is None else min(max(wide, Decimal(0)), most)
                value = row.value - far if case == "bear" else row.value + far
                side, name = ("below", "Bear") if case == "bear" else ("above", "Bull")
                if not how:
                    why = f"{base_why} {name} is the same value: this company has no two yearly values of its own to measure a spread with."
                else:
                    held = f", held at half of the stand-in (its own spread is {shown(wide, digits)}{unit})" if far != wide else ""
                    why = f"{base_why} {name} lies {shown(far, digits)}{unit} {side} it: {how}{held}."
            if limits and not limits[0] <= value <= limits[1]:
                value = min(max(value, limits[0]), limits[1])
                why += f" Held at the rule's limit of {percent(value)}."
            used[case] = value
            self.suggest(driver.id, value, why, source.words, source.data_as_of, case=case, weak=weak)
        return Driver(driver.id, driver.years, driver.values, driver.n, driver.row, driver.history, used, driver.names, whose)

    # ---- the group
    def group(self) -> tuple[str | None, bool]:
        found = self.settings.group_of(self.stored.ticker, self.use_proposed)
        self.beside = ""
        if isinstance(found, Refused):
            self.group_refused = found.reason
            return None, False
        if found.beside_group:  # words for the page only: the second group's beta is named, never used
            other = self.settings.betas[found.beside_group]
            self.beside = f" {found.beside_sentence} For comparison, the beta without debt of {other.group} is {shown(other.value, 2)} ({other.firms} companies)."
        if not found.confirmed:
            self.warn("preliminary", PRELIMINARY.format(group=found.group))
        return found.group, not found.confirmed

    # ---- year 0 and the gain inside operating income (§4b)
    def year0(self) -> dict[str, Any]:
        stored, year = self.stored, self.year
        used_years = stored.years[-5:]
        for each in used_years:
            if each.gain_inside and each.operating_income is not None:
                self.warn("gain_inside", GAIN_INSIDE.format(year=each.fiscal_year, what="gain" if each.gain_inside > 0 else "loss",
                                                            amount=dollars(abs(each.gain_inside)), x=dollars(each.operating_income_used)))
            elif each.gain_untold:
                self.warn("gain_untold", f"Operating income of {each.fiscal_year} may hold a gain or loss of {dollars(each.disposal_gain)} on disposals: the filing's own sum "
                                         f"does not tell whether it stands inside, so the reported figure is used.")
            elif each.disposal_gain and each.disposal_gains_inside == 0:
                self.warn("gain_outside", f"The gain or loss of {dollars(each.disposal_gain)} on disposals of {each.fiscal_year} is no line of operating income in the "
                                          f"filing's own sum; an amount netted inside one of those costs would not be seen.")
        if year.revenue is None:
            self.lack("revenue of year 0")
        if year.operating_income is None:
            self.lack("operating income of year 0")
        margin, capital = margin_of(stored.years, len(stored.years) - 1), invested_capital(stored, len(stored.years) - 1)
        if capital is None:
            self.lack("invested capital of year 0", "net operating assets, or the investments the bridge adds, are not stored for the balance-sheet day")
        if margin is not None and margin < 0:
            self.warn("margin_below_zero", f"The operating margin of year 0 is {percent(margin)}: below zero.")
        return {"fiscal_year": year.fiscal_year, "revenue": year.revenue, "operating_income_reported": year.operating_income,
                "operating_income_used": year.operating_income_used, "gain_inside": year.disposal_gains_inside, "margin": margin,
                "net_operating_assets": year.net_operating_assets, "invested_capital": capital,
                "last_growth": growth_of(stored.years, len(stored.years) - 1)}

    # ---- the three drivers (§4b, §4e, §4m)
    def driver(self, id_: str, value_of: Any, limits: tuple[Decimal, Decimal] | None) -> Driver:
        years, values = _newest_run(self.stored.years, value_of)
        n, row, history, names = by_number(values)
        used = dict(history)
        if limits:
            for case, value in history.items():
                if value is not None and not limits[0] <= value <= limits[1]:
                    used[case] = min(max(value, limits[0]), limits[1])
        return Driver(id_, years, values, n, row, history, used, names)

    def listed(self, driver: Driver, as_percent: bool = True) -> str:
        return ", ".join(f"{year} {percent(value) if as_percent else shown(value, 2)}" for year, value in zip(driver.years, driver.values, strict=True))

    def few(self, driver: Driver, name: str, because: str = "", group: str | None = None) -> None:
        """The warning of fewer than five yearly values. It says what stands in the field: the rule's row of the own values, or, where
        their Base is not used, the stand-in or the limit (the review of 2027-01-01)."""
        if driver.n >= 5:
            return
        as_percent = driver.id != "sales_to_capital"
        listed, base = self.listed(driver, as_percent), driver.used["base"]
        if driver.n >= 3 and base is not None and driver.id == "sales_to_capital" and base > MOST_SALES_TO_CAPITAL:
            self.warn("few_values", f"{name}: this company's own {driver.n} yearly values ({listed}) give {shown(base, 2)}, above the rule's limit of "
                                    f"{shown(MOST_SALES_TO_CAPITAL, 0)}, so {shown(MOST_SALES_TO_CAPITAL, 0)} stands in the field{because}.")
            return
        unusable = driver.n >= 3 and base is not None and driver.id in ("margin", "sales_to_capital") and base <= 0
        found = self.row_standing_in(driver.id, group) if driver.n < 3 or unusable else None
        if found is not None and unusable:
            self.warn("few_values", f"{name}: this company's own {driver.n} yearly values ({listed}) give no usable value, so the figure of "
                                    f"{'its industry' if found[2] == INDUSTRY else 'the market'} stands in{because}.")
            return
        if found is None:  # three or four values, or truly nothing to stand in
            self.warn("few_values", f"{name} rests on {driver.row} ({listed or 'no value stored'}){because}.")
            return
        own = (f"this company's own {driver.n} yearly value{'' if driver.n == 1 else 's'} ({listed}) give{'s' if driver.n == 1 else ''} no rule value, which needs three"
               if driver.n else "this company has no yearly value of its own")
        self.warn("few_values", f"{name}: {own}, so the figure of {'its industry' if found[2] == INDUSTRY else 'the market'} stands in{because}.")

    def capital_stops(self, driver: Driver) -> str:
        """Why the series of sales to capital is no longer: which stored year lacks what."""
        years = self.stored.years
        at = next((index for index, year in enumerate(years) if driver.years and year.fiscal_year == driver.years[0]), len(years)) - 1
        for index in (at, at - 1):
            if index < 0:
                return f"; no balance sheet is stored before fiscal {years[0].fiscal_year}"
            if years[index].net_operating_assets is None:
                return f"; net operating assets at the end of fiscal {years[index].fiscal_year} are not stored"
            if investments_added(self.stored, years[index]) is None:
                return f"; the investments that the bridge adds are not stored for the end of fiscal {years[index].fiscal_year}, so its invested capital cannot be made the same way"
        return ""

    def growth(self, group: str | None = None) -> Driver:
        driver = self.driver("growth", lambda at: growth_of(self.stored.years, at), GROWTH_LIMITS)
        self.few(driver, "Revenue growth", group=group)
        if driver.n < 3:
            why = f"the history gives {driver.n} yearly growth rate{'' if driver.n == 1 else 's'}, and the rule needs three"
            stood = self.stand_in(driver, group, why[0].upper() + why[1:], GROWTH_LIMITS)
            if stood is None:
                self.lack("revenue growth", f"{why}: set the slider")
                self.reason("growth", why)
            return stood or driver
        for case in CASES:
            history, used = driver.history[case], driver.used[case]
            held = f", held at the rule's limit of {percent(used)}" if used != history else ""
            if held:
                self.warn("held_at_limit", f"Revenue growth of {case.capitalize()} is held at the rule's limit of {percent(used)}; the history's own value is {percent(history)}.")
            self.suggest("growth", used, f"The {driver.names[case]} of this company's own {driver.n} yearly growth rates ({self.listed(driver)}){held}.", case=case)
        if len(set(driver.used.values())) == 1 and driver.used["base"] in GROWTH_LIMITS and any(driver.used[c] != driver.history[c] for c in CASES):
            self.warn("same_limit", f"Bear, Base and Bull all stand at the rule's limit of {percent(driver.used['base'])}: the three scenarios do not differ in growth.")
        return driver

    def margin(self, group: str | None) -> Driver:
        driver = self.driver("margin", lambda at: margin_of(self.stored.years, at), None)
        self.few(driver, "The operating margin", group=group)
        if driver.n < 3:
            why = f"the history gives {driver.n} yearly margin{'' if driver.n == 1 else 's'}, and the rule needs three"
            stood = self.stand_in(driver, group, why[0].upper() + why[1:])
            if stood is None:
                self.lack("the operating margin reached", f"{why}: set the slider")
                self.reason("margin", why)
            return stood or driver
        base = driver.used["base"]
        if base > 0:
            for case in CASES:
                self.suggest("margin", driver.used[case], f"The {driver.names[case]} of this company's own {driver.n} yearly operating margins ({self.listed(driver)}).", case=case)
            return driver
        # Its own margins give no usable target, and that holds for all three: a Bear and a Bull from loss years beside a Base from the
        # industry would put the Bull below the Base. So all three stand around the stand-in (the owner's order of 2027-01-01).
        found = self.row_standing_in("margin", group)
        if found is None:
            why = f"this company's own margins give no target ({percent(base)}), and no table held gives a margin above zero"
            self.lack("the operating margin reached", f"{why}: set the slider")
            self.reason("margin", why)
            return Driver(driver.id, driver.years, driver.values, driver.n, driver.row, driver.history, dict.fromkeys(CASES), driver.names)
        row, source, _ = found
        self.warn("margin_not_own", f"{MARGIN_NOT_OWN}: its own Base would be {percent(base)}; the operating margin before tax of {row.group}, "
                                    f"{row.firms} companies, {source.data_as_of}, {percent(row.value, 2)}, stands in. It is the whole group added up: a reference, not a level.")
        return self.stand_in(driver, group, "This company's own margins give no target")

    def sales_to_capital(self, group: str | None = None) -> Driver:
        driver = self.driver("sales_to_capital", lambda at: sales_to_capital_of(self.stored, at), None)
        self.few(driver, "Sales to capital", self.capital_stops(driver), group)
        base = driver.used["base"]
        if base is None:
            why = f"the history gives {driver.n} yearly value{'' if driver.n == 1 else 's'}, and the rule needs three"
            stood = self.stand_in(driver, group, why[0].upper() + why[1:], spread=False)  # Bear and Bull as Base (§4e)
            if stood is None:
                self.lack("sales to capital", f"{why}: set the slider")
                self.reason("sales_to_capital", why)
            return stood or driver
        if base > MOST_SALES_TO_CAPITAL:  # the limit itself, in all three (§4e: Bear and Bull as Base), so 10.1 does not fall below 9.9
            limited = LIMITED.format(x=shown(base, 2))
            self.warn("sales_to_capital_limited", f"{limited} It is the {driver.names['base']} of {driver.n} years.")
            for case in CASES:
                self.suggest("sales_to_capital", MOST_SALES_TO_CAPITAL, f"{limited} It is the {driver.names['base']} of {driver.n} years of revenue for each dollar of "
                                                                        f"capital in the business ({self.listed(driver, False)}).", case=case)
            return Driver(driver.id, driver.years, driver.values, driver.n, driver.row, driver.history, dict.fromkeys(CASES, MOST_SALES_TO_CAPITAL), driver.names, limited=True)
        if base <= 0:
            why = NO_SALES_TO_CAPITAL.format(n=shown(base, 2))
            stood = self.stand_in(driver, group, why, spread=False)
            if stood is None:
                self.warn("no_sales_to_capital", why + ": the owner sets the slider; no table held stands in.")
                self.lack("sales to capital", why)
                self.reason("sales_to_capital", why)
                return Driver(driver.id, driver.years, driver.values, driver.n, driver.row, driver.history, dict.fromkeys(CASES), driver.names)
            self.warn("no_sales_to_capital", f"{why}: the figure of {stood.stand_in == INDUSTRY and 'its industry' or 'the market'} stands in.")
            return stood
        for case in CASES:  # Bear and Bull as Base (§4e)
            self.suggest("sales_to_capital", base, f"The {driver.names['base']} of {driver.n} years of revenue for each dollar of capital in the business ({self.listed(driver, False)}).", case=case)
        return Driver(driver.id, driver.years, driver.values, driver.n, driver.row, driver.history, dict.fromkeys(CASES, base), driver.names)

    # ---- §4l
    def far_outside(self, growth: Driver, margin: Driver, year0: dict[str, Any]) -> tuple[FarOutside, ...]:
        found = []  # a driver without its own Bear and Bull (a margin whose Base is a stand-in) has no history to be far from
        for driver, last in ((growth, year0["last_growth"]), (margin, year0["margin"])):
            bear, bull = driver.used["bear"], driver.used["bull"]
            if last is None or bear is None or bull is None or driver.stand_in:
                continue
            direction = "above" if last > bull + FAR else "below" if last < bear - FAR else None
            if direction:
                low, high = AS_IF[driver.id]
                cut = tuple(case for case in ("bear", "bull") if driver.used[case] != driver.history[case])
                found.append(FarOutside(driver.id, last, direction, bear, driver.used["base"], bull, cut_by_limit=bool(cut),
                                        too_far=not low <= last <= high, cut_cases=cut))
        return tuple(found)

    # ---- the tax rates (§4b)
    def tax(self) -> None:
        source = self.settings.statutory_source
        statutory = self.settings.statutory_tax
        rate = self.year.tax_rate_used
        if rate is None:
            self.suggest("tax_start", statutory, "The stored figures give no tax rate for year 0; this is the US statutory rate.", source.words, source.data_as_of,
                         weak=WEAK_STATUTORY)
        else:
            why = self.stored.tax_reason or "the year's own rate: income tax divided by income before tax"
            _, _, because = self.stored.tax_reason.partition(", because ")
            whose = f"the statutory rate, because {because}" if because else "the statutory rate" if self.stored.tax_reason else f"the company's own rate of fiscal {self.year.fiscal_year}"
            self.suggest("tax_start", rate, f"This year's rate of tax on profit ({why}).", f"{whose}; {self.filing}")
        self.suggest("tax_end", statutory, "The US statutory rate, reached in equal steps by year 10.", source.words, source.data_as_of)
        self.suggest("tax_capital", statutory, "The US federal rate on one more dollar of profit; interest saves tax at this rate.", source.words, source.data_as_of)

    # ---- the cost of capital (§4c)
    def cost_of_capital(self, group: str | None) -> CostOfCapital:
        stored, settings, premium = self.stored, self.settings, self.settings.premium
        today, tax = stored.today, settings.statutory_tax / HUNDRED
        risk_free = stored.risk_free
        if risk_free is None:
            self.missing.append(RISK_FREE_MISSING)
            self.reason("risk_free", "the risk-free rate is not stored", source="")
        else:
            day = stored.risk_free_day
            self.suggest("risk_free", risk_free, f"The yield of the 10-year US Treasury note on {in_words(day)}: what lending to the US government for ten years pays.",
                         settings.risk_free_credit, str(day))
            against = stored.price_day or today
            if day and against and (against - day).days > settings.risk_free_oldest_days:
                self.warn("old_risk_free", f"The risk-free rate is of {in_words(day)}, {(against - day).days} days before {in_words(against)}: older than {settings.risk_free_oldest_days} days.")
        self.suggest("equity_premium", premium.value, f"The premium implied by US share prices on {in_words(premium.day)}, solved against a Treasury rate of {percent(premium.solved_against, 2)} (Damodaran).",
                     premium.source.words, premium.day.isoformat())
        if today and (today - premium.day).days > premium.oldest_days:
            self.warn("old_premium", f"The equity risk premium is of {in_words(premium.day)}, {(today - premium.day).days} days old: older than {premium.oldest_days} days.")
        beta_unlevered = None
        if group is None:
            row, source = settings.market["beta"], settings.betas_source
            beta_unlevered = row.value
            refused = getattr(self, "group_refused", "")
            self.suggest("beta_unlevered", row.value, f"{refused[:1].upper() + refused[1:]}; this is the average of {row.firms} companies, {row.group}, their debt taken out, {source.data_as_of}.",
                         f"{source.words}; column “{settings.betas_column}”", source.data_as_of, weak=WEAK_NO_INDUSTRY)
        else:
            row, source = settings.betas[group], settings.betas_source
            beta_unlevered = row.value
            self.suggest("beta_unlevered", row.value, f"The average of {row.firms} companies in {row.group}, their debt taken out, {source.data_as_of}; one company's own measurement is noisy.{self.beside}",
                         f"{source.words}; column “{settings.betas_column}”", source.data_as_of)
            if len(stored.playbooks) >= 2:
                self.warn("two_playbooks", f"The company has two playbooks ({' and '.join(stored.playbooks[:2])}): the beta is that of the group of the first, {row.group}.")
        if group is None and len(stored.playbooks) >= 2:
            self.warn("two_playbooks", f"The company has two playbooks ({' and '.join(stored.playbooks[:2])}).")  # in an answer its note stands under the beta
        # E and D
        equity, debt = stored.market_value, stored.borrowings
        if equity is None and stored.diluted_average is not None and stored.price is not None:
            equity = stored.diluted_average * stored.price
            self.warn("average_count", f"The market value of the shares is made with the diluted weighted average of the period, {money(stored.diluted_average)} million: {AVERAGE_COUNT}.")
        if equity is None:
            self.lack("the market value of the shares", "no count of the whole company's shares at a stored close")
        if debt is None:
            self.lack("the amount of the borrowings")
        weight = None
        if debt is not None and debt == 0:  # nought of anything: the weight does not wait for the market value (§4c, D = 0)
            weight = Decimal(0)
            self.suggest("debt_weight", weight, "No borrowings stand in the balance sheet: the cost of capital is the cost of equity.", self.filing, str(self.day))
        elif equity is not None and debt is not None and debt + equity > 0:
            weight = debt / (debt + equity) * HUNDRED
            self.suggest("debt_weight", weight, f"Debt of {dollars(debt)} at book value and shares worth {dollars(equity)} at the close of {in_words(stored.price_day)}.",
                         f"{self.filing}; the stored close", str(stored.price_day))
        elif debt is None:
            self.reason("debt_weight", "the amount of the borrowings is not stored")
        else:
            self.reason("debt_weight", "the market value of the shares is not known: no count of the whole company's shares at a stored close")
        # the cost of debt
        cover, rating, spread, spread_from = None, None, None, ""
        income, interest = self.year.operating_income_used, stored.interest_expense
        floor = settings.floor
        source = settings.spreads_source
        if debt is None:
            self.reason("debt_spread", "the amount of the borrowings is not stored")
        if debt is not None and debt == 0:
            self.reason("debt_spread", "No borrowings stand in the balance sheet, so no cost of debt is needed unless you set a weight of debt.")
            spread_from = "no borrowings: a cost of debt is not needed"
        elif debt is not None and income is not None:
            if income > 0 and interest is not None and interest > 0:
                cover = income / interest
                found = settings.spread_of(cover)
                rating, spread, spread_from = found.rating, found.spread, f"the synthetic rating, part “{settings.spreads_part}”"
                self.suggest("debt_spread", spread, f"Interest cover of {shown(cover, 2)} gives a rating of {rating} in the table of {source.data_as_of}.", f"{source.words}; part “{settings.spreads_part}”", source.data_as_of)
            elif interest is None or interest <= 0:
                has = "no stored interest expense" if interest is None else f"an interest expense of {dollars(interest)} is stored, which gives no cover"
                spread, spread_from = floor.spread, f"the spread of {floor.rating}, because " + ("no interest expense is stored" if interest is None else f"the stored interest expense is {dollars(interest)}")
                self.warn("debt_stand_in", f"The cost of debt is set by a stand-in: the company has borrowings of {dollars(debt)} and {has}, so the "
                                           f"risk-free rate plus the spread of {floor.rating}, {percent(floor.spread, 2)}, is used.")
                why = "No interest expense is stored" if interest is None else f"An interest expense of {dollars(interest)} is stored, which gives no cover"
                self.suggest("debt_spread", spread, f"{why}; this is the spread of {floor.rating} in the table of {source.data_as_of}.", source.words, source.data_as_of)
            elif risk_free is not None:
                effective = None
                if stored.borrowings_opening is not None and stored.borrowings_opening + debt > 0:
                    effective = interest / ((stored.borrowings_opening + debt) / 2) * HUNDRED
                with_floor = risk_free + floor.spread
                if effective is not None and effective > with_floor:
                    spread, spread_from = effective - risk_free, "the effective rate, interest expense divided by average borrowings"
                    said = f"its effective rate of {percent(effective, 2)} (interest expense on average borrowings), which is the higher of the two"
                else:
                    spread, spread_from = floor.spread, f"the risk-free rate plus the spread of {floor.rating}"
                    said = (f"the risk-free rate plus the spread of {floor.rating}, {percent(with_floor, 2)}, which is the higher of the two"
                            + (f" (its effective rate is {percent(effective, 2)})" if effective is not None else " (its effective rate could not be read: no opening borrowings)"))
                self.warn("debt_stand_in", f"The synthetic rating is not used: operating income is {'zero' if income == 0 else 'negative'}. The cost of debt is {said}.")
                self.suggest("debt_spread", spread, f"Operating income is not above zero, so the rating table is not used; the cost of debt is {said}.", source.words, source.data_as_of)
            else:
                spread_from = "not made: the stand-in for a company without operating profit needs the risk-free rate"
                why = "operating income is not above zero, so the rating table is not used, and the stand-in needs the risk-free rate, which is missing"
                self.lack("the spread of the cost of debt", why)
                self.reason("debt_spread", why)
        elif debt is not None:
            self.lack("the spread of the cost of debt", "operating income of year 0 is not stored")
            self.reason("debt_spread", "operating income of year 0 is not stored")
        # what the parts give (the engine calculates this again)
        beta = cost_of_equity = cost_of_debt = wacc = None
        if None not in (beta_unlevered, weight, risk_free):
            beta = beta_unlevered if debt == 0 else beta_unlevered * (1 + (1 - tax) * debt / equity)
            cost_of_equity = risk_free + beta * premium.value
            if debt == 0:
                wacc = cost_of_equity
            elif spread is not None:
                cost_of_debt = risk_free + spread
                wacc = (HUNDRED - weight) / HUNDRED * cost_of_equity + weight / HUNDRED * cost_of_debt * (1 - tax)
        if risk_free is not None and abs(risk_free - premium.solved_against) > premium.apart_points:
            held = f"; if the implied return on shares of {percent(premium.implied_return, 2)} were held instead, the cost of equity would be " \
                   f"{percent(risk_free + beta * (premium.implied_return - risk_free), 2)} in place of {percent(cost_of_equity, 2)}" if beta is not None else ""
            self.warn("premium_rate_apart", f"Today's risk-free rate, {percent(risk_free, 2)}, is more than {shown(premium.apart_points, 2)} point from the "
                                            f"{percent(premium.solved_against, 2)} the premium of {percent(premium.value, 2)} was solved against on {in_words(premium.day)}{held}.")
        return CostOfCapital(risk_free, premium.value, beta_unlevered, group, debt, equity, weight, cover, rating, spread, spread_from, beta, cost_of_equity, cost_of_debt, wacc)

    # ---- the bridge (§4f)
    def bridge(self, capital: CostOfCapital) -> tuple[BridgeLine, ...]:
        stored, year, lines = self.stored, self.year, []

        def line(step: int, id_: str, sign: str, amount: Decimal | None, words: str) -> None:
            lines.append(BridgeLine(step, id_, sign, amount, words))
            if amount is not None and sign != "not taken off":
                self.suggest(id_, amount, words)
            elif amount is None:
                self.reason(id_, words)

        if stored.cash_and_investments is None:
            self.lack("cash and short-term investments")
            self.reason("cash", "cash and short-term investments are not stored")
        else:
            line(2, "cash", "+", stored.cash_and_investments, f"Cash and short-term investments in the balance sheet of {self.on} ({self.filing}).")
        # step 3
        rule, added = investments_rule(stored), investments_added(stored, year)
        whole, equity_method, unlisted = year.long_term_investments, year.equity_method_investments, year.unlisted_equity_investments
        untold = "its income stands inside operating income" if stored.equity_method_income_inside else "whether its income stands inside operating income cannot be told from the filing's sum"
        if rule == NOTHING:
            beside = f"; equity-method investments of {dollars(equity_method)} are stored beside it and are left in the capital of the operations, because {untold}" if equity_method else ""
            self.warn("investments_not_counted", f"{INVESTMENTS_NOT_COUNTED}: the filing names no such line{beside}.")
            line(3, "long_term_investments", "+", None, "Not counted: the line could not be read.")
        elif added is None:
            self.warn("investments_not_counted", f"{INVESTMENTS_NOT_COUNTED}: the amounts the rule needs are not stored for the balance-sheet day.")
            line(3, "long_term_investments", "+", None, "Not counted: the line could not be read.")
        elif rule == WHOLE:
            line(3, "long_term_investments", "+", added, f"Long-term investments in the balance sheet of {self.on} ({self.filing}).")
        elif rule == LESS_EQUITY_METHOD:
            self.warn("equity_method_left_out", f"Long-term investments of {dollars(whole)} are added without the equity-method investments of {dollars(equity_method)}: "
                                                f"{untold}, so that amount stays in the capital of the operations and {dollars(added)} is added, until a way proves the income outside.")
            line(3, "long_term_investments", "+", added, f"Long-term investments in the balance sheet of {self.on}, {dollars(whole)}, less equity-method investments of {dollars(equity_method)} ({self.filing}).")
        else:  # PARTS
            left = f" Equity-method investments of {dollars(equity_method)} are left out and stay in the capital of the operations, because {untold}." if equity_method and stored.equity_method_income_inside != 0 else ""
            self.warn("investments_from_parts", f"The filing names no line of long-term investments; {dollars(added)} is added from the amounts stored beside it "
                                                f"(shares without a market price{', and equity-method investments' if stored.equity_method_income_inside == 0 and equity_method else ''}). "
                                                f"Investments of another kind are not in it.{left}")
            line(3, "long_term_investments", "+", added, f"Shares without a market price, from the notes of the report of {self.on} ({self.filing}); the balance sheet names no line of long-term investments.")
        without = years_without_equity_method(stored)
        if rule == WHOLE and added is not None and equity_method and stored.equity_method_income_inside != 0 and without:
            sheets = len(sheets_in_use(stored))
            twice = "Its income stands inside operating income, so it is counted a second time" if stored.equity_method_income_inside else \
                "Whether its income stands inside operating income cannot be told from the filing's sum; if it does, it is counted a second time"
            self.warn("equity_method_not_every_year", f"Long-term investments of {dollars(whole)} are added whole, with the equity-method investments of {dollars(equity_method)} inside them: "
                                                      f"that amount is not reported for every one of the {sheets} balance sheets in use (none for fiscal {', '.join(map(str, without))}), so it is "
                                                      f"taken out of the capital of the operations in no year and all years are measured alike. {twice}.")
        if equity_method and added is not None and rule in (WHOLE, PARTS) and stored.equity_method_income_inside == 0:
            self.warn("equity_method_outside", f"Equity-method investments of {dollars(equity_method)} are added with the long-term investments: their income is no line of "
                                               f"operating income in the filing's own sum; an amount netted inside one of those costs would not be seen.")
        if stored.long_term_investments_note and whole is not None:
            self.warn("investments_stand_in", stored.long_term_investments_note)
        if stored.borrowings is not None:
            line(4, "debt", "-", stored.borrowings, f"Borrowings with finance leases in the balance sheet of {self.on} ({self.filing}).")
        else:
            self.reason("debt", "the amount of the borrowings is not stored")
        lines.append(BridgeLine(5, "operating_lease_liabilities", "not taken off", stored.operating_lease_liabilities,
                                "Operating lease liabilities are not taken off: the whole lease cost is inside operating expenses, so the cash flows have already paid the leases."))
        later, current = stored.pension_deficit, stored.pension_deficit_current or None  # both are "the amount on the balance sheet" (§4f step 6)
        if later is None and current is None:
            self.warn("pension_not_counted", "pension and other retirement deficits are not taken off: the filing names no such line.")
            line(6, "pension_deficit", "-", None, "Not counted: the line could not be read.")
        else:
            parts = (f": {dollars(later)} after a year and {dollars(current)} due within a year" if later is not None and current is not None
                     else ": the part due within a year, the only one the filing names" if later is None else "")
            line(6, "pension_deficit", "-", (later or Decimal(0)) + (current or Decimal(0)),
                 f"Pension and other retirement deficits in the balance sheet of {self.on}{parts} ({self.filing}), no tax effect taken.")
            if stored.pension_deficit_note:
                self.warn("pension_stand_in", stored.pension_deficit_note)
        if stored.pension_surplus:
            self.warn("pension_surplus", f"Pension plans with more than they owe show a surplus of {dollars(stored.pension_surplus)}: it is named here and not added.")
        if stored.preferred_missing and stored.preferred_shares is None:
            self.missing.append(PREFERRED_MISSING)
            line(7, "preferred_shares", "-", None, PREFERRED_MISSING)
        elif stored.preferred_shares is None:
            line(7, "preferred_shares", "-", Decimal(0), "The filing has no line for preferred shares.")
        else:
            typed = stored.preferred_source == "typed from print"
            line(7, "preferred_shares", "-", stored.preferred_shares, f"Preferred shares at {self.on} ({stored.preferred_source or self.filing}).")
            if typed:
                self.warn("typed_from_print", f"The amount of the preferred shares, {dollars(stored.preferred_shares)}, is typed from print.")
            total = (capital.debt or Decimal(0)) + (capital.equity or Decimal(0)) + stored.preferred_shares
            if capital.equity is not None and total > 0 and stored.preferred_shares / total * HUNDRED > PREFERRED_SHARE:
                self.warn("preferred_large", f"Preferred shares of {dollars(stored.preferred_shares)} are {percent(stored.preferred_shares / total * HUNDRED)} of the capital "
                                             f"(borrowings, the market value of the shares and the preferred shares): above {shown(PREFERRED_SHARE, 0)}%.")
        if stored.minority_interests is None:
            line(8, "minority_interests", "-", Decimal(0), "The filing has no line for non-controlling interests.")
        else:
            line(8, "minority_interests", "-", stored.minority_interests, f"Non-controlling interests, redeemable ones too, at book value in the balance sheet of {self.on} ({self.filing}).")
        return tuple(lines)

    # ---- the shares (§4f step 10)
    def shares(self) -> dict[str, Any]:
        stored = self.stored
        cover, cover_day, diluted, basic = stored.cover_shares, stored.cover_day, stored.diluted_average, stored.basic_average
        if cover is None or stored.cover_refused:
            if diluted is None:
                why = "neither a count of the whole company on the cover nor a diluted weighted average is stored"
                self.lack("the number of shares", why)
            else:
                why = f"The diluted weighted average of fiscal {self.year.fiscal_year}, {shown(diluted, 3)} million shares, stands in for the count on the cover: {AVERAGE_COUNT}."
                self.warn("average_count", f"The cover's count {'may be one class of several and is not taken' if stored.cover_refused else 'is not stored'}; the diluted weighted average of "
                                           f"fiscal {self.year.fiscal_year}, {money(diluted)} million, stands in: {AVERAGE_COUNT}.")
                cover, cover_day, basic = diluted, self.year.end, diluted
        else:  # the engine makes the count (§4f step 10); its sentence of §4m is made here, where the count's day is known
            counted = f", counted on {in_words(cover_day)}" if cover_day else ""
            why = f"{shown(cover, 3)} million shares on the cover of the report{counted}, " + (
                f"times {shown(diluted / basic, 4)} for options and awards." if diluted is not None and basic else "without the effect of options and awards.")
        self.reason("share_count", why)
        if stored.cover_shares is not None and not stored.cover_refused and (diluted is None or basic is None):
            self.warn("no_dilution_read", "The diluted and basic weighted average shares could not both be read: the basic count is used, without the effect of options and awards.")
        if stored.net_income is not None and stored.net_income < 0:
            self.warn("loss_no_dilution", f"Fiscal {self.year.fiscal_year} was a loss (net income {dollars(stored.net_income)}), so the company reports no dilution: the share count holds no effect of options and awards.")
        return {"cover": cover, "cover_day": cover_day and cover_day.isoformat(), "diluted_average": diluted, "basic_average": basic,
                "newest_cover": stored.newest_cover, "newest_cover_day": stored.newest_cover_day and stored.newest_cover_day.isoformat()}

    # ---- age and audit (§4g, §4j)
    def ages(self, used_years: set[int]) -> None:
        stored, today = self.stored, self.stored.today
        if stored.price is None:
            self.warn("no_price", "no stored price: the values are shown without a price, a difference or an implied assumption.")
        elif today and stored.price_day and business_days_between(stored.price_day, today) > PRICE_BUSINESS_DAYS:
            self.warn("old_price", f"The price is the close of {in_words(stored.price_day)}: {business_days_between(stored.price_day, today)} business days old, more than {PRICE_BUSINESS_DAYS}.")
        if today:
            end = self.year.end
            if (today.year - end.year) * 12 + today.month - end.month > REPORT_MONTHS or (
                    (today.year - end.year) * 12 + today.month - end.month == REPORT_MONTHS and today.day > end.day):
                self.warn("old_report", f"The last annual report is for the year to {in_words(end)}: more than {REPORT_MONTHS} months old on {in_words(today)}.")
        ends = {year.end: year.fiscal_year for year in stored.years if year.fiscal_year in used_years}
        opening = {year.end for at, year in enumerate(stored.years) if at + 1 < len(stored.years) and stored.years[at + 1].fiscal_year in used_years}
        for check, end in stored.failed_checks:
            if end in ends or end in opening:
                self.warn("audit_failed", f"A check of the stored figures failed for a period the valuation uses: {check}, the period to {in_words(end)}.")


def inputs(stored: Stored, settings: Settings, use_proposed_groups: bool = False) -> Inputs:
    """Everything the rules make of one company's stored figures. `use_proposed_groups` is for a preliminary table
    for our own eyes: every result then carries the warning PRELIMINARY."""
    with exact():
        kind = kind_of(stored)
        if kind.name == FINANCIAL or not stored.years:
            return Inputs(stored.ticker, kind, {"financial": stored.financial}, (), (), () if stored.years else ("the figures of a fiscal year are missing",))
        work = _Work(stored, settings, use_proposed_groups)
        group, preliminary = work.group()
        year0 = work.year0()
        if kind.name == SHORT:
            work.warn("short_history", kind.sentence)
        growth, margin, sales = work.growth(group), work.margin(group), work.sales_to_capital(group)
        far = work.far_outside(growth, margin, year0)
        work.tax()
        capital = work.cost_of_capital(group)
        bridge = work.bridge(capital)
        shares = work.shares()
        work.ages({*growth.years, *margin.years, *sales.years, stored.years[-1].fiscal_year})
        returns = [value for value in (return_on_capital_of(stored, at) for at in range(len(stored.years) - 5, len(stored.years)) if at >= 1) if value is not None]
        ordered = sorted(returns)
        median = None if not ordered else ordered[len(ordered) // 2] if len(ordered) % 2 else (ordered[len(ordered) // 2 - 1] + ordered[len(ordered) // 2]) / 2
        year0["return_on_capital_median"], year0["return_on_capital_years"] = median, len(ordered)
        # §4d, rule A, point 1: the series is the newest unbroken run of such values, at most five
        year0["return_on_capital_values"] = list(_newest_run(stored.years, lambda at: return_on_capital_of(stored, at))[1])
        # only where the rule itself takes its value from these years: with no suggestion there is no median "the rule takes"
        year0["last_sales_to_capital"] = sales_to_capital_of(stored, len(stored.years) - 1)
        year0["growth_values"] = list(growth.values) if growth.used["base"] is not None and not growth.stand_in else None
        year0["sales_to_capital_values"] = list(sales.values) if sales.used["base"] is not None and not sales.stand_in and not sales.limited else None
        figures = {"revenue": year0["revenue"], "operating_margin": year0["margin"], "invested_capital": year0["invested_capital"],
                   "balance_day": stored.years[-1].end.isoformat(), "price": stored.price, "price_day": stored.price_day and stored.price_day.isoformat(),
                   "shares": shares, "operating_lease_liabilities": stored.operating_lease_liabilities, "last_growth": year0["last_growth"],
                   "last_sales_to_capital": year0["last_sales_to_capital"], "financial": False}
        return Inputs(stored.ticker, kind, figures, tuple(work.suggestions), tuple(work.warnings), tuple(work.missing),
                      {"growth": growth, "margin": margin, "sales_to_capital": sales}, capital, bridge, far, year0, preliminary, tuple(work.reasons))
