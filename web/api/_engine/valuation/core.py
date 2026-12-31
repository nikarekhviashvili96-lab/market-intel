"""The formulas of SPEC-0027 §4b to §4f and §4i, on exact decimals. Rates are fractions here (9% is 0.09).

Nothing in this file knows an input's id, a case or a sentence: `engine.py` decides which value is used and what
is refused; this file only calculates, and is called inside the engine's decimal context.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

ZERO = Decimal(0)
ONE = Decimal(1)
HALF = Decimal(5).scaleb(-1)


# ------------------------------------------------------------------------------------ the cost of capital, §4c
def beta_with_debt(beta_unlevered: Decimal, tax: Decimal, debt_weight: Decimal) -> Decimal:
    """beta = beta_u x (1 + (1 - tax) x w / (1 - w)); w below 1 is the caller's refusal."""
    return beta_unlevered * (ONE + (ONE - tax) * debt_weight / (ONE - debt_weight))


def cost_of_equity(risk_free: Decimal, beta: Decimal, premium: Decimal) -> Decimal:
    return risk_free + beta * premium


def wacc(equity_weight: Decimal, equity_cost: Decimal, debt_weight: Decimal, debt_cost: Decimal,
         tax: Decimal) -> Decimal:
    return equity_weight * equity_cost + debt_weight * debt_cost * (ONE - tax)


def cost_of_debt_stand_in(effective_rate: Decimal | None, risk_free: Decimal,
                          bbb_spread: Decimal) -> tuple[Decimal, str]:
    """The floor of §4c where operating income is zero or below: the HIGHER of the effective rate and the
    risk-free rate plus the table's spread for Baa2/BBB; with no interest line, the second. Says which was used."""
    floor = risk_free + bbb_spread
    if effective_rate is not None and effective_rate > floor:
        return effective_rate, "effective_rate"
    return floor, "risk_free_plus_bbb"


# ------------------------------------------------------------------------------------------ the forecast, §4b
def growth_path(slider: Decimal, growth_forever: Decimal, year: int, growth_years: int, years: int) -> Decimal:
    """§4m rule 7: the slider's value to the last growth year, then equal steps to growth for ever."""
    if year <= growth_years:
        return slider
    return slider + (growth_forever - slider) * (year - growth_years) / (years - growth_years)


def margin_path(slider: Decimal, margin_year_0: Decimal, year: int, growth_years: int) -> Decimal:
    """Equal steps from the margin of year 0 to the target in the last growth year; the target after it."""
    if year <= growth_years:
        return margin_year_0 + (slider - margin_year_0) * year / growth_years
    return slider


def tax_path(start: Decimal, end: Decimal, year: int, years: int) -> Decimal:
    """`start` in year 1, equal steps, `end` in the last forecast year."""
    if years == 1:
        return start
    return start + (end - start) * (year - 1) / (years - 1)


@dataclass(frozen=True)
class Year:
    year: int
    growth: Decimal
    revenue: Decimal
    margin: Decimal
    ebit: Decimal
    loss_opening: Decimal
    taxed_profit: Decimal
    tax_rate: Decimal
    tax: Decimal
    nopat: Decimal
    sales_to_capital: Decimal
    reinvestment: Decimal
    fcff: Decimal
    capital_opening: Decimal
    capital: Decimal


def forecast(revenue_0: Decimal, capital_0: Decimal, growth: list[Decimal], margin: list[Decimal],
             tax_rate: list[Decimal], sales_to_capital: list[Decimal]) -> tuple[list[Year], Decimal]:
    """The lines of §4b, year by year, and the losses still carried after the last year.

    A loss pays no tax and is carried against later operating income; losses carried at the start are zero (a
    stated limit of §4b).
    """
    rows: list[Year] = []
    revenue, capital, loss = revenue_0, capital_0, ZERO
    for index in range(len(growth)):
        new_revenue = revenue * (ONE + growth[index])
        ebit = new_revenue * margin[index]
        loss_opening = loss
        if ebit < 0:
            taxed = ZERO
            loss = loss - ebit
        else:
            used = min(loss, ebit)
            taxed = ebit - used
            loss = loss - used
        tax = taxed * tax_rate[index]
        reinvestment = (new_revenue - revenue) / sales_to_capital[index]
        rows.append(Year(
            year=index + 1, growth=growth[index], revenue=new_revenue, margin=margin[index], ebit=ebit,
            loss_opening=loss_opening, taxed_profit=taxed, tax_rate=tax_rate[index], tax=tax, nopat=ebit - tax,
            sales_to_capital=sales_to_capital[index], reinvestment=reinvestment, fcff=ebit - tax - reinvestment,
            capital_opening=capital, capital=capital + reinvestment,
        ))
        revenue, capital = new_revenue, capital + reinvestment
    return rows, loss


# ------------------------------------------------------------------------------------ the terminal value, §4d
@dataclass(frozen=True)
class Terminal:
    nopat: Decimal
    reinvestment: Decimal
    fcff: Decimal
    value: Decimal


def terminal(ebit_last: Decimal, growth_forever: Decimal, tax: Decimal, return_new_capital: Decimal,
             cost_of_capital: Decimal) -> Terminal:
    """NOPAT(11) = EBIT(10) x (1 + g) x (1 - tax); FCFF(11) = NOPAT(11) x (1 - g / R); TV = FCFF(11) / (WACC - g).

    With g = 0 nothing is reinvested and R is not asked (so R = 0 has a result there, and only there).
    """
    nopat = ebit_last * (ONE + growth_forever) * (ONE - tax)
    reinvestment = ZERO if growth_forever == 0 else nopat * growth_forever / return_new_capital
    fcff = nopat - reinvestment
    return Terminal(nopat=nopat, reinvestment=reinvestment, fcff=fcff, value=fcff / (cost_of_capital - growth_forever))


# ---------------------------------------------------------------------------------------- discounting, §4e
def factor(rate: Decimal, years: Decimal | int) -> Decimal:
    """1 / (1 + rate)^years; `years` may be a half year."""
    return (ONE + rate) ** (-Decimal(years))


def economic_profit(nopat: Decimal, capital_opening: Decimal, cost_of_capital: Decimal) -> Decimal:
    """§4i: NOPAT(t) - WACC x IC(t-1)."""
    return nopat - cost_of_capital * capital_opening


@dataclass(frozen=True)
class ByEconomicProfit:
    """The value of the operating assets read as capital in place and what it earns above its cost."""

    capital: Decimal  # the capital in place at the start, at its book value
    in_years: Decimal  # the present value of the returns above the cost in the forecast years
    after: Decimal  # the present value of the returns above the cost after the last forecast year
    total: Decimal


def by_economic_profit(capital_0: Decimal, profits: list[Decimal], capital: list[Decimal], profit_after: Decimal,
                       growth_forever: Decimal, return_new_capital: Decimal, cost_of_capital: Decimal,
                       middle: bool) -> ByEconomicProfit:
    """The operating assets by economic profit, with the cash flows' own timing; no cash flow and no terminal value
    is read here. `profits` and `capital` are each forecast year's operating profit after tax and its closing
    capital; `profit_after` is the profit after tax of the year after the last.

    Year-end timing: the profit of a year arrives at its end, and the year is charged the cost of capital on its
    opening capital. Mid-year timing: the profit and the new investment of a year arrive at its middle, so the
    opening capital is in place for the first half and the closing capital for the second; each half is charged
    the half-year cost, (1 + WACC)^0.5 - 1, on the capital then in place, at that half's end. The capital in place
    stands at its book value in both.

    After the last year: the capital then in place earns `profit_after` for ever, worth profit / WACC at year-end
    timing; each later year invests profit x g / R, and an investment I earns R x I for ever from a year later,
    worth I x R / WACC against its cost I. Summed for ever at growth g that is profit x (g / R) x (R - WACC) /
    (WACC x (WACC - g)). Mid-year, each of these arrives half a year earlier: x (1 + WACC)^0.5.
    """
    rate = cost_of_capital
    half = (ONE + rate) ** HALF - ONE
    in_years, opening = ZERO, capital_0
    for index, profit in enumerate(profits):
        year = index + 1
        if middle:
            in_years += (profit - half * opening) * factor(rate, year - HALF) - half * capital[index] * factor(rate, year)
        else:
            in_years += (profit - rate * opening) * factor(rate, year)
        opening = capital[index]
    earned = profit_after / rate
    if growth_forever != 0:
        earned += profit_after * growth_forever / return_new_capital * (return_new_capital - rate) / (rate * (rate - growth_forever))
    if middle:
        earned *= (ONE + rate) ** HALF
    after = (earned - opening) * factor(rate, len(profits))
    return ByEconomicProfit(capital=capital_0, in_years=in_years, after=after, total=capital_0 + in_years + after)


# ---------------------------------------------------------------------------------------------- the bridge
def per_share(equity: Decimal, shares: Decimal) -> Decimal:
    return equity / shares


def carried(value: Decimal, rate: Decimal, days: int) -> Decimal:
    """§4f step 12: value x (1 + rate)^(days / 365)."""
    return value * (ONE + rate) ** (Decimal(days) / Decimal(365))


def shares_of_the_balance_sheet_day(cover: Decimal, diluted: Decimal, basic: Decimal) -> Decimal:
    """§4f step 10: the cover count nearest the balance-sheet day x (diluted / basic of that same report)."""
    return cover * diluted / basic


# --------------------------------------------------- the two methods of the banks, for identity 2 of §4k only
def dividend_discount(dividends: list[Decimal], terminal_dividend: Decimal, cost: Decimal,
                      growth_forever: Decimal) -> Decimal:
    """Year-end timing: the dividends of each year, and for ever after at `growth_forever`."""
    last = len(dividends)
    total = sum((dividends[i] * factor(cost, i + 1) for i in range(last)), ZERO)
    return total + terminal_dividend / (cost - growth_forever) * factor(cost, last)


def residual_income_on_equity(book_0: Decimal, income: list[Decimal], dividends: list[Decimal],
                              terminal_dividend: Decimal, cost: Decimal, growth_forever: Decimal) -> Decimal:
    """Book equity now + each year's income above the cost of the opening book equity; the book moves by income
    less dividends. After the last year: what the equity is then worth, less its book."""
    last = len(income)
    book, total = book_0, book_0
    for i in range(last):
        total = total + (income[i] - cost * book) * factor(cost, i + 1)
        book = book + income[i] - dividends[i]
    return total + (terminal_dividend / (cost - growth_forever) - book) * factor(cost, last)
