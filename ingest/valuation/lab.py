"""The figures of the valuation lab (D-772): what its views show beyond the three values, made from the answer's own
exact numbers and, where a figure needs another valuation, by running the same engine again (`around.py`).

Nothing here enters a value of the three cases, and no value of the answer changes: the lab is asked for with the
setting `lab`, a list of the parts wanted, and stands beside the answer.

  * "views": per case the way from the cash flows to one share, the forecast with the return on capital, every step of
    the cost of capital, the working of the discounting; the scenarios; the football field. Light: three more runs.
  * "one_at_a_time": Base with one input moved, sorted by the size of its effect. Ten more runs.
  * "growth_by_margin": Base for five growth rates against five margins, each cell a whole run. Twenty-four runs.

The formulas' WORDS belong to the page; here each figure carries the operands its formula needs.
"""
from __future__ import annotations

from decimal import Decimal
from typing import Any

from . import core
from .around import HALF_A_POINT, Around, apart, shown_value
from .engine import DIGITS, FACTOR_DIGITS, HUNDRED, PER_SHARE_DIGITS, _Book, _Case
from .model import CASES, DRIVERS, MULTIPLES, CaseAnswer, PeerLine
from .numbers import Num, num, text
from .sentences import COST_ABOVE_ZERO, GROWTH_FOREVER, NO_RESULT, RETURN_ZERO, REVENUE_FALL
from .sentences import LAB_HOW as HOW
from .sentences import LAB_NO_CAPITAL as NO_CAPITAL
from .sentences import LAB_NO_PEERS as NO_PEERS
from .sentences import LAB_NO_SUGGESTION as NO_SUGGESTION
from .sentences import LAB_NO_VALUE as NO_VALUE
from .sentences import LAB_NOT_STORED as NOT_STORED
from .sentences import LAB_PEER_BASIS as PEER_BASIS
from .sentences import LAB_RETURN_BASIS_SAID as RETURN_BASIS_SAID
from .sentences import LAB_SAME as SAME
from .sentences import LAB_TYPED as TYPED

PARTS = ("views", "one_at_a_time", "growth_by_margin")
ZERO, ONE = Decimal(0), Decimal(1)
SIGNS = ("+", "-")
STEP = Decimal(2)  # points of growth and of margin between two neighbours of the five-by-five table
STEPS = (-2, -1, 0, 1, 2)
FOUR = 4  # peers: with fewer, a bar runs from the lowest to the highest and says so
# The basis of every return on invested capital of the lab, history and forecast alike.
RETURN_BASIS = "average capital"

def maybe(worth: Decimal | None, digits: int = PER_SHARE_DIGITS) -> Num | None:
    return None if worth is None else num(worth, digits)


def full(around: Around, book: _Book, name: str = "base") -> tuple[Decimal | None, str | None]:
    """One whole run of one case: its shown value of one share, or the reason why there is none."""
    try:
        case = _Case(name, book, around.facts, *around.settings).answer()
    except ArithmeticError:
        return None, NO_RESULT
    worth = shown_value(case)
    if worth is None:
        return None, case.refusals[0].sentence if case.refusals else NO_RESULT
    return worth, None


def moved(around: Around, cost: Decimal, forever: Decimal) -> tuple[Decimal | None, str | None]:
    """Base with the cost of capital and growth for ever replaced, as the table of §4g and the slider of the cost of
    capital do it (`Around.again`): the same value as a whole run with that cost set directly. Where nothing is moved
    it is Base's own figure."""
    state = around.base.state
    if cost == state.cost and forever == state.forever:
        return shown_value(around.cases["base"]), None
    if cost <= 0:
        return None, COST_ABOVE_ZERO
    if forever >= cost:
        return None, GROWTH_FOREVER.format(g=text(forever, 2), w=text(cost, 2))
    if forever <= -HUNDRED:
        return None, REVENUE_FALL
    if around.return_at(cost) == 0 and forever != 0:
        return None, RETURN_ZERO
    worth = around.again(cost=cost, forever=forever)
    return worth, None if worth is not None else NO_RESULT


# ------------------------------------------------------------------------------------------------ one case
def carry_factor(case: CaseAnswer) -> Decimal:
    """What carries a value of the balance-sheet day to the day of the price; 1 where the case is not carried."""
    if case.per_share_price_day is None:
        return ONE
    return core.carried(ONE, case.cost_of_capital.carried_at.exact / HUNDRED, case.days_carried)


def signed(line: Any) -> Decimal:
    """A line of the bridge as what it adds to the value: an amount taken off stands below zero, a nought stays a nought."""
    return line.amount.exact if line.sign == "+" else ZERO - line.amount.exact


def bridge_lines(case: CaseAnswer) -> list[Any]:
    return [line for line in case.bridge if line.sign in SIGNS and line.step > 1]


def bridge_sum(case: CaseAnswer) -> Decimal:
    return sum((signed(line) for line in bridge_lines(case)), ZERO)


def per_share_of(case: CaseAnswer, operating: Decimal) -> Decimal:
    """A value of the operating assets as one share, by the case's own bridge, count and day."""
    return core.per_share(operating + bridge_sum(case), case.shares.exact) * carry_factor(case)


def timing_of(case: CaseAnswer) -> str:
    return case.inputs["timing"].used


def present(case: CaseAnswer, line: Any) -> Decimal:
    return (line.present_value_mid_year if timing_of(case) == "middle" else line.present_value_year_end).exact


def walk(case: CaseAnswer, split: int) -> dict[str, Any] | None:
    """From the cash flows to the value of one share, every part in dollars a share on the day of the value."""
    if shown_value(case) is None:
        return None
    each = carry_factor(case) / case.shares.exact
    terminal = case.terminal.present_value_mid_year if timing_of(case) == "middle" else case.terminal.present_value_year_end
    amounts: list[tuple[str, Decimal]] = [
        ("years_first", sum((present(case, line) for line in case.years if line.year <= split), ZERO)),
        ("years_later", sum((present(case, line) for line in case.years if line.year > split), ZERO)),
        ("terminal_value", terminal.exact)]
    amounts += [(line.id, signed(line)) for line in bridge_lines(case)]
    parts = [{"id": rid, "amount": num(amount, 0), "per_share": num(amount * each, PER_SHARE_DIGITS)} for rid, amount in amounts]
    value = shown_value(case)
    cent = Decimal(1).scaleb(-PER_SHARE_DIGITS)
    shown = sum((Decimal(part["per_share"].text.replace(",", "").replace("\u2212", "-")) for part in parts), ZERO)
    return {
        "day": "price" if case.per_share_price_day is not None else "balance sheet", "timing": timing_of(case),
        "years_first": [1, min(split, len(case.years))], "years_later": [min(split, len(case.years)) + 1, len(case.years)],
        "parts": parts, "sum": num(sum((amount * each for _, amount in amounts), ZERO), PER_SHARE_DIGITS),
        "value": num(value, PER_SHARE_DIGITS),
        # the parts as shown, each rounded to the cent, may add up to a cent or two beside the value as shown
        "rounding": num(value.quantize(cent, rounding="ROUND_HALF_UP") - shown, PER_SHARE_DIGITS, signed=True)}


def returns(case: CaseAnswer, opening: Decimal) -> list[dict[str, Any]]:
    """The return on invested capital of each forecast year, on the year's average capital: the row's own operating profit after
    tax, so that a reader can redo it from the row. Mostly that is operating profit less tax at the year's rate. It is not in
    a loss year (no tax is taken back) nor in a year whose tax is cut by losses carried forward: the row's figure enters the cash flow."""
    out = []
    for line in case.years:
        mean = (opening + line.invested_capital.exact) / 2
        worth = None if mean <= 0 else line.nopat.exact / mean * HUNDRED
        out.append({"year": line.year, "value": maybe(worth, 1), "reason": None if worth is not None else NO_CAPITAL})
        opening = line.invested_capital.exact
    return out


def forecast(case: CaseAnswer, opening: Decimal) -> dict[str, Any] | None:
    if not case.years:
        return None
    earned = returns(case, opening)
    return {"years": [{
        "year": line.year, "revenue": line.revenue, "growth": line.growth, "growth_origin": line.growth_origin,
        "margin": line.margin, "margin_origin": line.margin_origin, "operating_profit": line.ebit, "operating_costs": line.operating_costs,
        "tax_rate": line.tax_rate,
        "tax": line.tax, "nopat": line.nopat, "sales_to_capital": line.sales_to_capital,
        "sales_to_capital_origin": line.sales_to_capital_origin, "reinvestment": line.reinvestment, "free_cash_flow": line.fcff,
        "invested_capital": line.invested_capital, "return_on_capital": one["value"], "return_on_capital_reason": one["reason"],
    } for line, one in zip(case.years, earned)]}


def cost_of_capital(case: CaseAnswer) -> dict[str, Any] | None:
    """Every step of the cost of capital: its value, the operands of its formula by their ids, and for an input
    where it comes from."""
    cost, rows = case.cost_of_capital, case.inputs
    if cost is None:
        return None

    def given(rid: str) -> dict[str, Any]:
        row = rows[rid]
        return {"id": rid, "value": row.used, "operands": [], "origin": row.origin, "source": row.source, "date": row.date}

    def made(rid: str, value: Num | None, *operands: str) -> dict[str, Any]:
        return {"id": rid, "value": value, "operands": list(operands), "origin": "calculated", "source": None, "date": None}

    debt, tax = cost.cost_of_debt, rows["tax_capital"].used
    after = None if debt is None or not isinstance(tax, Num) else num(debt.exact * (1 - tax.exact / HUNDRED), 2)
    return {"direct": cost.direct, "line": cost.line, "carried_at": cost.carried_at, "steps": [
        given("beta_unlevered"), given("relever_debt_weight"), given("tax_capital"),
        made("beta", cost.beta, "beta_unlevered", "tax_capital", "relever_debt_weight"),
        given("risk_free"), given("equity_premium"), made("cost_of_equity", cost.cost_of_equity, "risk_free", "beta", "equity_premium"),
        given("debt_spread"),
        {**given("cost_of_debt"), "value": debt, "operands": ["risk_free", "debt_spread"] if rows["cost_of_debt"].origin == "follows" else []},
        made("cost_of_debt_after_tax", after, "cost_of_debt", "tax_capital"),
        given("equity_weight"), given("debt_weight"),
        made("wacc_parts", cost.wacc_parts, "equity_weight", "cost_of_equity", "debt_weight", "cost_of_debt_after_tax"),
        {**given("wacc_direct"), "origin": "mine" if cost.direct else "not used"},
        made("wacc", cost.wacc, "wacc_direct" if cost.direct else "wacc_parts")]}


def discounting(case: CaseAnswer) -> dict[str, Any] | None:
    """Per year the free cash flow, its factor and its present value by the timing in use; the terminal value's own
    steps; the bridge; the carrying to the day of the price."""
    if case.terminal is None:
        return None
    middle = timing_of(case) == "middle"
    end, last, rows = case.terminal, case.years[-1], case.inputs
    forever, new_return, rate = rows["growth_forever"].used, rows["return_new_capital"].used, case.cost_of_capital.wacc
    kept = None if forever.exact == 0 or new_return.exact == 0 else num(forever.exact / new_return.exact * HUNDRED, 1)
    factor = last.factor_mid_year if middle else last.factor_year_end
    each, at_price = case.per_share_balance_day, case.per_share_price_day
    rule = case.return_rule if case.return_rule is not None and case.return_rule.used else None
    return {
        "timing": timing_of(case),
        "years": [{"year": line.year, "free_cash_flow": line.fcff, "factor": line.factor_mid_year if middle else line.factor_year_end,
                   "present_value": line.present_value_mid_year if middle else line.present_value_year_end} for line in case.years],
        "years_sum": num(sum((present(case, line) for line in case.years), ZERO), 0),
        "terminal": {
            "operating_profit_last_year": last.ebit, "growth_forever": forever, "tax_rate": rows["tax_end"].used, "nopat": end.nopat,
            "return_new_capital": new_return, "reinvestment_rate": kept, "reinvestment": end.reinvestment,
            "free_cash_flow": end.fcff, "cost_of_capital": rate, "value": end.value, "factor": factor,
            "present_value": end.present_value_mid_year if middle else end.present_value_year_end, "share": end.share,
            # §4d, rule A: the return above is only the start; the value is then a sum of years and no single division
            "fall": None if rule is None else {"start": rule.start, "after_5_years": rule.after_5_years,
                                               "after_10_years": rule.after_10_years, "years_summed": core.FALL_YEARS}},
        "operating_assets": case.operating.used, "bridge": list(case.bridge), "equity": case.equity, "shares": case.shares,
        "per_share_balance_day": each,
        "carry": None if at_price is None else {"rate": case.cost_of_capital.carried_at, "days": case.days_carried,
                                               "factor": num(carry_factor(case), FACTOR_DIGITS), "per_share_price_day": at_price}}


def scenario(case: CaseAnswer, at_suggestions: Num | None) -> dict[str, Any]:
    rows = case.inputs or {}
    return {
        "assumptions": {rid: {"used": row.used, "suggestion": row.suggestion, "origin": row.origin} for rid, row in rows.items()},
        "value": maybe(shown_value(case)), "at_suggestions": at_suggestions, "difference": case.difference,
        "cost_of_capital": None if case.cost_of_capital is None else case.cost_of_capital.wacc,
        "operating_assets": None if case.operating is None else case.operating.used, "equity": case.equity,
        "terminal_share": None if case.terminal is None else case.terminal.share,
        "refusals": list(case.refusals)}


# ------------------------------------------------------------------------------------------- by economic profit
def by_profit(case: CaseAnswer) -> core.ByEconomicProfit:
    """The case's operating assets by economic profit, with the case's own timing of the cash flows. It reads the
    profits after tax, the capital and the rates of the case; never a cash flow, a terminal value or a present value
    of the discounted cash flows, so the two can be held against each other."""
    rows = case.inputs
    return core.by_economic_profit(
        case.economic_profit.capital_invested.exact, [line.nopat.exact for line in case.years],
        [line.invested_capital.exact for line in case.years], case.terminal.nopat.exact,
        rows["growth_forever"].used.exact / HUNDRED, rows["return_new_capital"].used.exact / HUNDRED,
        case.cost_of_capital.wacc.exact / HUNDRED, timing_of(case) == "middle",
        falls=case.return_rule is not None and case.return_rule.used)


def economic_profit(case: CaseAnswer) -> dict[str, Any] | None:
    """One case by economic profit beside its discounted cash flows: the parts in millions of dollars, the two values
    of one share on the day of the value, and their difference. Nothing is fitted: a difference stays a difference."""
    if shown_value(case) is None:
        return None
    got = by_profit(case)
    profit, flows = per_share_of(case, got.total), shown_value(case)
    at_end = per_share_of(case, case.economic_profit.total.exact)
    return {"timing": timing_of(case), "capital_invested": num(got.capital, 0),
            "returns_in_forecast_years": num(got.in_years, 0), "returns_after_forecast": num(got.after, 0),
            "returns_above_cost": num(got.in_years + got.after, 0), "operating_assets": num(got.total, 0),
            "value": num(profit, PER_SHARE_DIGITS), "discounted_cash_flows": num(flows, PER_SHARE_DIGITS),
            "agrees": text(profit, PER_SHARE_DIGITS) == text(flows, PER_SHARE_DIGITS), "apart": apart(profit, flows),
            # the figure with every year counted at its end, whatever the case's timing: what this entry showed before
            "at_year_end": num(at_end, PER_SHARE_DIGITS)}


# ---------------------------------------------------------------------------------------------- the football field
def bar(rid: str, how: str, independent: bool, low: Decimal | None = None, middle: Decimal | None = None,
        high: Decimal | None = None, reason: str | None = None, kind: str = "method", **figures: Any) -> dict[str, Any]:
    return {"id": rid, "kind": kind, "low": maybe(low), "middle": maybe(middle), "high": maybe(high), "how": how,
            "independent_of_dcf": independent, "reason": reason, "figures": figures}


def peer_bar(multiple: str, line: PeerLine | None) -> dict[str, Any]:
    rid = f"peers_{multiple}"
    if line is None or not line.shown:
        reason = NO_PEERS if line is None else line.reason
        return bar(rid, HOW["peers_quartiles"], True, reason=NOT_STORED.get(multiple, reason), basis=PEER_BASIS)
    multiples = sorted(worth.exact for _, worth in line.peers)
    low, middle, high = line.value_low.exact, line.value.exact, line.value_high.exact
    few = len(multiples) < FOUR
    width = line.upper_quartile.exact - line.lower_quartile.exact
    if few and width != 0:  # a value of one share is a straight line of the multiple: its two ends lie on it
        slope = (high - low) / width
        low = middle + slope * (multiples[0] - line.median.exact)
        high = middle + slope * (multiples[-1] - line.median.exact)
    return bar(rid, HOW["peers_ends" if few else "peers_quartiles"], True, low, middle, high,
               range="lowest to highest" if few else "quartiles", peers=[{"name": name, "multiple": worth} for name, worth in line.peers],
               multiple_low=num(multiples[0], 2) if few else line.lower_quartile, multiple_middle=line.median,
               multiple_high=num(multiples[-1], 2) if few else line.upper_quartile, figure=line.figure,
               left_out=[{"name": name, "reason": why} for name, why in line.left_out], basis=PEER_BASIS)


def football_field(around: Around, peer_multiples: Any) -> list[dict[str, Any]]:
    cases, state = around.cases, around.base.state
    base_case = cases.get("base")
    base = shown_value(base_case)
    worth = {name: shown_value(cases.get(name)) for name in CASES}
    there = [one for one in worth.values() if one is not None]
    bars = [bar("dcf_cases", HOW["dcf_cases"], False, min(there, default=None), base, max(there, default=None),
                None if base is not None else NO_VALUE, cases={name: maybe(one) for name, one in worth.items()})]
    if base is None or state is None:
        bars.append(bar("dcf_cost_and_growth", HOW["dcf_cost_and_growth"], False, reason=NO_VALUE))
        bars.append(bar("economic_profit", HOW["economic_profit"], False, reason=NO_VALUE))
    else:
        cells, left_out = [], []
        for cost in (around.off(state.cost, by) for by in (-HALF_A_POINT, ZERO, HALF_A_POINT)):
            for forever in (around.off(state.forever, by) for by in (-HALF_A_POINT, ZERO, HALF_A_POINT)):
                value, reason = moved(around, cost, forever)
                cell = {"cost_of_capital": num(cost, 2), "growth_forever": num(forever, 2), "value": maybe(value), "reason": reason,
                        "return_new_capital": maybe(around.return_used(cost, forever) if value is not None else around.return_at(cost), 2),
                        "carried_at": maybe(around.carry_at(cost), 2)}
                (cells if value is not None else left_out).append(cell)
        values = [cell["value"].exact for cell in cells]
        bars.append(bar("dcf_cost_and_growth", HOW["dcf_cost_and_growth"], False, min(values), base, max(values), cells=cells,
                        left_out=left_out, step=num(HALF_A_POINT, 2), carried_at=base_case.cost_of_capital.carried_at))
        figures = economic_profit(base_case)
        profit = figures.pop("value").exact
        bars.append(bar("economic_profit", HOW["economic_profit"], False, profit, profit, profit, **figures,
                        base_timing=timing_of(base_case), base=num(base, PER_SHARE_DIGITS)))
    lines = None if peer_multiples is None else peer_multiples.lines
    for multiple in ("ev_to_ebitda", "ev_to_ebit", "price_to_earnings", "ev_to_revenue"):
        bars.append(peer_bar(multiple, None if lines is None or multiple not in MULTIPLES else lines.get(multiple))
                    if multiple in MULTIPLES else bar(f"peers_{multiple}", HOW["peers_quartiles"], True, reason=NOT_STORED[multiple]))
    bars.append(bar("own_multiples", HOW["own_multiples"], True, reason=NOT_STORED["own_multiples"]))
    for rid in ("price_range_52_weeks", "analyst_targets"):
        bars.append(bar(rid, HOW["orientation"], True, reason=NOT_STORED[rid], kind="orientation"))
    return bars


# --------------------------------------------------------------------------------------------- the sensitivities
def one_at_a_time(around: Around) -> dict[str, Any] | None:
    """Base with one input moved and the rest as Base uses them, the largest effect first. A driver is moved to the
    rules' Bear and Bull values, by a whole run of the engine; the cost of capital and growth for ever by half a
    point down and up, as the table of §4g and the slider of the cost of capital move them."""
    state, base = around.base.state, shown_value(around.cases.get("base"))
    if state is None or base is None:
        return None

    def end(to: Decimal | None, digits: int, run: Any, reason: str | None = None) -> dict[str, Any]:
        value = None
        if reason is None and to is None:
            reason = NO_SUGGESTION
        if reason is None:
            value, reason = run(to)
        return {"to": maybe(to, digits), "value": maybe(value), "dollars": None if value is None else apart(value, base),
                "reason": reason}

    lines = []
    for driver in DRIVERS:
        used, digits = state.sliders[driver], DIGITS["times"] if driver == "sales_to_capital" else 1
        typed = TYPED if around.has_years(driver) else None
        ends = []
        for name in ("bear", "bull"):
            to = around.book.suggestion.get((driver, name))
            why = typed or (SAME if to is not None and to == used else None)
            ends.append(end(to, digits, lambda to, driver=driver: full(around, around.held(around.book, driver, to)), why))
        lines.append({"id": driver, "unit": "" if driver == "sales_to_capital" else "%", "used": maybe(used, digits),
                      "moved_to": "the rules' Bear and Bull values", "low": ends[0], "high": ends[1]})
    for rid, used, run in (("wacc", state.cost, lambda to: moved(around, to, state.forever)),
                           ("growth_forever", state.forever, lambda to: moved(around, state.cost, to))):
        lines.append({"id": rid, "unit": "%", "used": num(used, 2),
                      "moved_to": "half a point down and up",
                      "low": end(around.off(used, -HALF_A_POINT), 2, run), "high": end(around.off(used, HALF_A_POINT), 2, run)})

    def size(line: dict[str, Any]) -> Decimal:
        return max((abs(one["value"].exact - base) for one in (line["low"], line["high"]) if one["value"] is not None), default=-ONE)

    lines.sort(key=lambda line: -size(line))  # equal effects keep the order of the inputs
    return {"base": num(base, PER_SHARE_DIGITS), "lines": lines}


def growth_by_margin(around: Around) -> dict[str, Any] | None:
    """Base's value of one share for five growth rates (rows) against five margins reached (columns), two points
    apart, around what Base uses; every cell a whole run of the engine, the middle one Base itself."""
    state, base = around.base.state, shown_value(around.cases.get("base"))
    if state is None or base is None:
        return None
    growth, margin = state.sliders["growth"], state.sliders["margin"]
    reason = TYPED if around.has_years("growth") or around.has_years("margin") else NO_SUGGESTION if None in (growth, margin) else None
    if reason is not None:
        return {"reason": reason, "growth_rates": [], "margins": [], "rows": [], "step": num(STEP, 1)}
    rates, margins = [growth + STEP * step for step in STEPS], [margin + STEP * step for step in STEPS]
    rows = []
    for g in rates:
        row = []
        for m in margins:
            if g == growth and m == margin:
                value, why = base, None
            else:
                book = around.book if g == growth else around.held(around.book, "growth", g)
                value, why = full(around, book if m == margin else around.held(book, "margin", m))
            row.append({"growth": num(g, 1), "margin": num(m, 1), "value": maybe(value), "reason": why})
        rows.append(row)
    return {"reason": None, "growth_rates": [num(g, 1) for g in rates], "margins": [num(m, 1) for m in margins], "rows": rows,
            "step": num(STEP, 1)}


# ------------------------------------------------------------------------------------------------------ the lab
def read_parts(raw: Any) -> tuple[str, ...] | None:
    """The parts asked for, or None when `raw` names anything else. Nothing asked: no lab."""
    if raw is None:
        return ()
    if not isinstance(raw, (list, tuple)) or not all(isinstance(one, str) and one in PARTS for one in raw):
        return None
    return tuple(part for part in PARTS if part in raw)


def build(around: Around, answer: Any, parts: tuple[str, ...]) -> dict[str, Any]:
    cases = around.cases
    out: dict[str, Any] = {"parts": list(parts)}
    if "views" in parts:
        at = None if answer.effects is None else answer.effects.at_suggestions
        split, opening = around.base.growth_years, around.facts.capital
        mine = answer.effects
        out["views"] = {
            "return_on_capital_basis": {"name": RETURN_BASIS, "said": RETURN_BASIS_SAID},
            "cases": {name: {
                "summary": walk(case, split), "forecast": forecast(case, opening), "cost_of_capital": cost_of_capital(case),
                "discounting": discounting(case) if case.cost_of_capital is not None else None,
                "economic_profit": economic_profit(case),
            } for name, case in cases.items()},
            "scenarios": {"cases": {name: scenario(case, None if at is None else at.get(name)) for name, case in cases.items()},
                          "mine": None if mine is None else {"changes": list(mine.changes), "together": mine.together, "line": mine.line}},
            "football_field": football_field(around, answer.peer_multiples)}
    if "one_at_a_time" in parts:
        out["one_at_a_time"] = one_at_a_time(around)
    if "growth_by_margin" in parts:
        out["growth_by_margin"] = growth_by_margin(around)
    return out
