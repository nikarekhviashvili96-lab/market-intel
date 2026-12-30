"""What goes into the engine and what comes out (SPEC-0027 §4m, "The engine's interface").

IN — one `Request`:
  * `figures`: the figures of year 0, which are not inputs and cannot be changed (§4m, "Words");
  * `values`: every input as `InputValue(id, value, whose, case, year)`. `whose` is "suggestion" (made by the rules
    from stored figures and held sources: the caller's part, PLAN-0018 T2) or "mine" (set by the owner). `case` is
    "all" (for all three) or one of "bear", "base", "bull". `year` is a typed year of one of the three drivers.
    The specification's document of the owner's values (`shared` / `bear` / `base` / `bull`) is read into the same
    list by `values_from_document`;
  * `settings`: the number of forecast years and the digits of an amount.

Percentages are given in percent (10 is 10%), money in millions of dollars, shares in millions, days as
"YYYY-MM-DD". A number is an int, a Decimal or a string of digits; a float is refused.

OUT — one `Answer`: the three cases under their own names, each with every input of the table (its suggestion, the
value used, where that came from), the working, its warnings and its refusals. A refusal is a value with its fixed
sentence; the engine raises nothing.
"""
from __future__ import annotations

from dataclasses import dataclass, fields, is_dataclass
from decimal import Decimal
from typing import Any

from .numbers import Num

CASES = ("bear", "base", "bull")
ALL = "all"
ALL_THREE = "all three"
DRIVERS = ("growth", "margin", "sales_to_capital")

# id -> (kind of number, the words used when it is missing with no stand-in). The order is the table's of §4m.
INPUTS: dict[str, tuple[str, str]] = {
    "growth": ("percent", "revenue growth"),
    "margin": ("percent", "the operating margin reached"),
    "sales_to_capital": ("times", "sales to capital"),
    "wacc_direct": ("rate", "the cost of capital"),
    "risk_free": ("rate", "the risk-free rate"),
    "beta_unlevered": ("number", "the beta without debt"),
    "relever_debt_weight": ("percent", "the debt weight for beta"),
    "equity_premium": ("rate", "the equity risk premium"),
    "debt_spread": ("rate", "the spread of the cost of debt"),
    "cost_of_debt": ("rate", "the cost of debt"),
    "tax_capital": ("percent", "the tax rate in the cost of capital"),
    "debt_weight": ("percent", "the weight of debt"),
    "equity_weight": ("percent", "the weight of equity"),
    "tax_start": ("percent", "the tax rate on operating profit of year 1"),
    "tax_end": ("percent", "the tax rate on operating profit of the last year"),
    "growth_forever": ("rate", "growth for ever"),
    "return_new_capital": ("rate", "the return on new capital"),
    "cash": ("money", "cash and short-term investments"),
    "long_term_investments": ("money", "long-term investments"),
    "debt": ("money", "the amount of the borrowings"),
    "pension_deficit": ("money", "pension and other retirement deficits"),
    "preferred_shares": ("money", "the amount of the preferred shares"),
    "minority_interests": ("money", "the amount of the non-controlling interests"),
    "share_count": ("shares", "the number of shares"),
    "timing": ("word", "the timing"),
}
# Not an input of the table but a mark of the document of the owner's values (§4m rule 5).
COST_OF_DEBT_FROM = "cost_of_debt_from"
WORDS = {"timing": ("middle", "end"), COST_OF_DEBT_FROM: ("spread", "cost")}
# Inputs whose suggestion the engine makes itself, so a suggestion sent for one is refused: §4m's table says
# "none", "follows", or names a rule on other inputs of the same request.
NO_SUGGESTION_FROM_OUTSIDE = ("wacc_direct", "relever_debt_weight", "cost_of_debt", "equity_weight", "share_count",
                              "timing", "growth_forever", "return_new_capital", COST_OF_DEBT_FROM)


@dataclass(frozen=True)
class InputValue:
    id: str
    value: Any
    whose: str = "suggestion"
    case: str = ALL
    year: Any = None
    source: str | None = None
    date: str | None = None


@dataclass(frozen=True)
class Shares:
    """§4f step 10. `cover`: the count on the cover of the annual report of year 0; the two averages are of that
    same report. `newest_cover`: the newest cover count, for the test of a split after the balance-sheet day."""

    cover: Any = None
    cover_day: Any = None
    diluted_average: Any = None
    basic_average: Any = None
    newest_cover: Any = None
    newest_cover_day: Any = None


@dataclass(frozen=True)
class Figures:
    revenue: Any = None
    operating_margin: Any = None  # of year 0, in percent, on operating income as the valuation uses it (§4b)
    invested_capital: Any = None
    balance_day: Any = None
    price: Any = None
    price_day: Any = None
    shares: Any = None
    operating_lease_liabilities: Any = None  # shown in the bridge, never taken off (§4f step 5)
    last_growth: Any = None  # revenue growth of year 0 itself, in percent: §4l's "last year" (its margin is above)
    financial: Any = False


@dataclass(frozen=True)
class History:
    """What §4j's warnings compare the forecast with, as the inputs' builder writes it under `history`."""

    return_on_capital_median: Any = None  # the company's own median return on invested capital, in percent
    return_on_capital_years: Any = None  # the number of years behind it
    return_on_capital_note: Any = None  # the builder's own sentence when they are fewer than five, or ""


@dataclass(frozen=True)
class Note:
    """A warning the caller made itself. The answer hands it on unchanged, before its own warnings; a note with the
    id `long_term_investments` or `pension_deficit` stands in place of the engine's own line that the amount is not
    counted, so that it is said once, with the caller's reason."""

    id: Any
    text: Any


@dataclass(frozen=True)
class Settings:
    years: Any = 10  # forecast years; the hand examples of §4k use 3 and 5
    growth_years: Any = 5  # growth is held and the margin target is reached in this year
    money_digits: Any = 0  # digits of an amount in millions; the hand examples show 3
    implied_driver: Any = "growth"  # §4g: the driver searched for the price, "growth" or "margin"
    # False: the searches are left out (the implied driver of §4g and the growth of §4i's "Why they differ"), so that
    # a moved slider is answered fast; every value is the same. The page asks again with True for the rest.
    searches: Any = True
    # For the hand examples of SPEC-0027 only, as their number of years is: the suggested return on new capital is
    # this figure. Examples §4k (second), §4m (b) and (d) hold it at 12% while the cost of capital moves; in a real
    # valuation it stays None and the suggestion is the rule's, the cost of capital in use (§4d).
    return_new_capital: Any = None


MULTIPLES = ("ev_to_ebitda", "ev_to_revenue", "price_to_earnings")  # §4i: stage 1's three measures


@dataclass(frozen=True)
class Peer:
    name: Any
    ev_to_ebitda: Any = None  # None: stage 1 stores no such multiple for this peer; it is left out of that median
    ev_to_revenue: Any = None
    price_to_earnings: Any = None


@dataclass(frozen=True)
class PeerFigures:
    """§4i: the company's own figures of the period the multiples are of, and the lines and the count stage 1 used
    to build its enterprise value. Money and shares in millions. Nothing here reaches the forecast."""

    peers: Any = ()  # the confirmed peers, each a Peer
    ebitda: Any = None
    revenue: Any = None
    net_income: Any = None
    net_debt: Any = None
    non_controlling_interests: Any = None
    redeemable_interests: Any = None
    preferred_shares: Any = None  # None: "the amount of the preferred shares is missing"
    share_count: Any = None  # the newest count at the stored close, the one stage 1's market value used


@dataclass(frozen=True)
class Request:
    figures: Any
    values: Any
    settings: Any = Settings()
    document: Any = None  # §4m's document of the owner's values (`shared`, `bear`, `base`, `bull`), read with `values`
    peers: Any = None  # §4i: a PeerFigures, or None for no check by peer multiples
    history: Any = None  # a History, or None
    notes: Any = ()  # the caller's own warnings, each a Note


# ------------------------------------------------------------------------------------------------ the answer
@dataclass(frozen=True)
class Refusal:
    id: str
    case: str
    sentence: str


@dataclass(frozen=True)
class Warning:  # noqa: A001 - the specification's word
    id: str
    case: str
    sentence: str


@dataclass(frozen=True)
class InputAnswer:
    id: str
    suggestion: Num | str | None
    used: Num | str | None
    origin: str  # suggestion | mine | follows | not used | not counted | missing
    scope: str | None  # for a value of mine: "all three" or the case it belongs to
    mine: Num | str | None
    source: str | None
    date: str | None


@dataclass(frozen=True)
class CostOfCapital:
    beta: Num | None
    cost_of_equity: Num | None
    cost_of_debt: Num | None
    wacc_parts: Num | None  # what the parts give, also when they are not used
    wacc: Num  # the cost of capital in use
    direct: bool
    carried_at: Num | None  # the rate of §4f step 12
    line: str | None  # the line of §4m rule 2


@dataclass(frozen=True)
class YearLine:
    year: int
    growth: Num
    growth_origin: str
    revenue: Num
    margin: Num
    margin_origin: str
    ebit: Num
    loss_carried_opening: Num
    taxed_profit: Num
    tax_rate: Num
    tax: Num
    nopat: Num
    sales_to_capital: Num
    sales_to_capital_origin: str
    reinvestment: Num
    fcff: Num
    invested_capital: Num
    economic_profit: Num
    factor_year_end: Num
    factor_mid_year: Num
    present_value_year_end: Num
    present_value_mid_year: Num


@dataclass(frozen=True)
class TerminalAnswer:
    nopat: Num
    reinvestment: Num
    fcff: Num
    value: Num
    present_value_year_end: Num
    present_value_mid_year: Num
    share: Num  # PV(TV) / the value of the operating assets, in percent
    losses_left: Num


@dataclass(frozen=True)
class Operating:
    year_end: Num
    mid_year: Num
    used: Num  # the one of the two that `timing` chose


@dataclass(frozen=True)
class EconomicProfit:
    """§4i, with year-end timing: the same value, read as capital in place and returns above its cost."""

    capital_invested: Num
    returns_above_cost: Num
    total: Num


@dataclass(frozen=True)
class BridgeLine:
    step: int
    id: str
    sign: str  # "+", "-" or "not taken off"
    amount: Num | None
    origin: str


@dataclass(frozen=True)
class CaseAnswer:
    name: str
    refusals: tuple[Refusal, ...] = ()
    warnings: tuple[Warning, ...] = ()
    inputs: Any = None  # {id: InputAnswer}, every id of the table
    cost_of_capital: CostOfCapital | None = None
    years: tuple[YearLine, ...] = ()
    terminal: TerminalAnswer | None = None
    operating: Operating | None = None
    economic_profit: EconomicProfit | None = None
    return_on_capital_last_year: Num | None = None
    bridge: tuple[BridgeLine, ...] = ()
    equity: Num | None = None
    shares: Num | None = None
    per_share_balance_day: Num | None = None
    days_carried: int | None = None
    per_share_price_day: Num | None = None
    difference: Num | None = None  # (value per share / price - 1) x 100


@dataclass(frozen=True)
class Effect:
    """§4m, "What each change did": the value per share with this change alone on top of all suggestions, and
    the difference from the value at all suggestions, in dollars and in percent of that value."""

    id: str  # an input's id; all typed years of one driver in one case are one change, "{driver}_years"
    scope: str  # "all three" or the case the value belongs to
    measured_on: str  # the case whose value is compared: Base for a value for all three
    value: Num | None
    dollars: Num | None
    percent: Num | None


@dataclass(frozen=True)
class Effects:
    at_suggestions: Any  # {case: Num | None}: the value per share with no value of mine at all
    changes: tuple[Effect, ...]
    together: Any  # {case: Effect}: all my changes together, per case; the page's one line is Base's
    line: str | None  # the fixed line, when there is more than one change


@dataclass(frozen=True)
class AsIfDriver:
    last: Num  # the last fiscal year's value, L
    direction: str  # "above" the rule's Bull by more than 5 points, or "below" its Bear
    rule_bear: Num
    rule_base: Num | None
    rule_bull: Num
    value: Num | None  # the value per share if L held; None when L is too far from any history to carry forward
    too_far: bool


@dataclass(frozen=True)
class AsIf:
    """§4l. Base's, as used. `growth` and `margin` are None where the last year is not far outside."""

    base: Num | None
    growth: AsIfDriver | None
    margin: AsIfDriver | None
    both: Num | None


@dataclass(frozen=True)
class Implied:
    """§4g, what the price implies: the value of one driver of Base that makes our value equal the price."""

    driver: str
    # "one", "none", "several", "no stored price", "no day of the price", "no value at the day of the price",
    # or "not asked" when the caller's setting left the searches out
    outcome: str
    solutions: tuple[Num, ...]  # lowest first, none preferred
    base: Num | None  # the Base assumption of the driver
    low: Num | None  # the ends of the range searched, and the values per share there
    high: Num | None
    value_at_low: Num | None
    value_at_high: Num | None
    between: str | None  # with several: is our value "above" or "below" the price between the first two
    sentence: str | None


@dataclass(frozen=True)
class SensitivityCell:
    cost_of_capital: Num
    growth_forever: Num
    value: Num | None
    reason: str | None  # why the cell is empty
    nearest_the_price: bool


@dataclass(frozen=True)
class Sensitivity:
    """§4g: Base's value per share, five costs of capital (rows) against five growth rates for ever (columns)."""

    costs_of_capital: tuple[Num, ...]
    growth_rates: tuple[Num, ...]
    rows: tuple[tuple[SensitivityCell, ...], ...]


@dataclass(frozen=True)
class Order:
    """§4e: the three values did not come out in the order Bear, Base, Bull. They stay under their own names."""

    reason: str  # "loss", "return" or "neither"
    scenario: str  # of the first two cases out of order, the one with more growth
    line: str


@dataclass(frozen=True)
class PeerLine:
    """One multiple of §4i. Not shown: `reason` says why and every value is None."""

    multiple: str
    shown: bool
    reason: str | None
    peers: tuple[tuple[str, Num], ...]  # the peers used and their multiples, in the order given
    lower_quartile: Num | None  # of the peers' multiple: Bear when the owner makes this check the headline
    median: Num | None
    upper_quartile: Num | None
    figure: Num | None  # the company's own figure the multiple is taken of
    value_low: Num | None  # per share, at the lower quartile
    value: Num | None  # per share, at the median
    value_high: Num | None
    implied_growth: Num | None = None  # the one growth rate at which the forecast's Base gives `value`, if one
    why: str | None = None  # §4i, "Why they differ": the fixed form, when there is exactly one such rate
    why_not: str | None = None  # for a shown multiple without that sentence: the reason
    left_out: tuple[tuple[str, str], ...] = ()  # the confirmed peers not in this median, each with its reason


@dataclass(frozen=True)
class PeerMultiples:
    refusals: tuple[Refusal, ...]
    lines: Any  # {multiple: PeerLine}, in the order of MULTIPLES
    note: str
    quartile_rule: str = ""  # how the median and the quartiles are read, in one sentence


@dataclass(frozen=True)
class Answer:
    refusals: tuple[Refusal, ...]
    warnings: tuple[Warning, ...]
    cases: Any  # {"bear": CaseAnswer, "base": ..., "bull": ...} in this order, never sorted by value
    price: Num | None = None
    # The places of the next spells of PLAN-0018 T1. They are Base's (§4m rule 8) and stay None until built.
    implied: Any = None  # §4g, the implied driver's search
    sensitivity: Any = None  # §4g, the table
    as_if: Any = None  # §4l, "if the last year held"
    effects: Any = None  # §4m, what each change did
    peer_multiples: Any = None  # §4i
    notes: tuple[Note, ...] = ()  # the caller's own warnings, unchanged; the page shows them before `warnings`
    order: Order | None = None  # §4e: None when the values come out as Bear, Base, Bull


def to_plain(node: Any) -> Any:
    """The answer as plain dicts, lists and strings, ready for JSON: a number is {"exact": "...", "text": "..."}."""
    if isinstance(node, Num):
        return {"exact": str(node.exact), "text": node.text}
    if isinstance(node, Decimal):
        return str(node)
    if is_dataclass(node) and not isinstance(node, type):
        return {f.name: to_plain(getattr(node, f.name)) for f in fields(node)}
    if isinstance(node, dict):
        return {str(k): to_plain(v) for k, v in node.items()}
    if isinstance(node, (list, tuple)):
        return [to_plain(v) for v in node]
    return node
