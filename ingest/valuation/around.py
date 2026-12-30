"""What stands around the three values, each made by running the same engine again with one thing changed:
the effect of each change (§4m), "if the last year held" (§4l), what the price implies and the sensitivity table
(§4g). No formula of the value lives here: every figure is a run of `engine._Case`.

The value per share compared everywhere is the one the page shows: carried to the day of the price where the
request names that day, else the value of the balance-sheet day.
"""
from __future__ import annotations

from dataclasses import replace
from decimal import Decimal

from typing import Any

from . import core
from .engine import HUNDRED, PER_SHARE_DIGITS, _Book, _Case, _Facts
from .model import (
    ALL,
    ALL_THREE,
    CASES,
    COST_OF_DEBT_FROM,
    DRIVERS,
    INPUTS,
    AsIf,
    AsIfDriver,
    CaseAnswer,
    Effect,
    Effects,
    Implied,
    Order,
    Sensitivity,
    SensitivityCell,
)
from .numbers import num, text
from .sentences import (
    COST_ABOVE_ZERO,
    EFFECTS_LINE,
    GROWTH_FOREVER,
    IMPLIED_MANY,
    IMPLIED_NONE,
    IMPLIED_ONE,
    IMPLIED_SEVERAL,
    NO_PRICE,
    NO_RESULT,
    ORDER_LOSS,
    ORDER_NEITHER,
    ORDER_RETURN,
    RETURN_ZERO,
    REVENUE_FALL,
)

FAR = Decimal(5)  # §4l: more than 5 percentage points above the rule's Bull or below its Bear
AS_IF_RANGE = {"growth": (Decimal(-50), Decimal(150)), "margin": (Decimal(-50), Decimal(90))}
# §4g: the whole range the owner himself may set, searched in steps of a tenth of a point, then to half a cent
IMPLIED_RANGE = {"growth": (Decimal(-20), Decimal(60)), "margin": (Decimal(-30), Decimal(70))}
STEPS_A_POINT = 10
HALF_A_CENT = Decimal(5) / 1000
HALF_A_POINT = Decimal(5) / 10
FINE = Decimal(1) / 1000
NOT_ASKED = "not asked"
NUMBER_WORDS = ("one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten")


def solve(gap: Any, low: Decimal, high: Decimal, steps: int, tolerance: Decimal) -> list[Decimal]:
    """Every x between `low` and `high` where gap(x) passes through zero, lowest first.

    The range is walked in `steps` equal steps; where the gap changes its sign between two steps, the step is
    halved until the gap is within `tolerance` and the step is under a thousandth of a point. A step where the gap is exactly zero is a solution as it stands.
    Stated limit: a gap that touches zero between two steps without changing its sign is not seen.
    """
    found: list[Decimal] = []
    width = (high - low) / steps
    left, gap_left = low, gap(low)
    for index in range(1, steps + 1):
        right = low + width * index
        gap_right = gap(right)
        if gap_left is not None and gap_left == 0:
            found.append(left)
        elif gap_left is not None and gap_right is not None and gap_left * gap_right < 0:
            a, b, gap_a, middle = left, right, gap_left, left
            for _ in range(200):
                middle = (a + b) / 2
                gap_middle = gap(middle)
                if gap_middle is None or (abs(gap_middle) < tolerance and b - a < FINE):
                    break  # within half a cent, and the driver itself is known far finer than the digit shown
                if gap_a * gap_middle < 0:
                    b = middle
                else:
                    a, gap_a = middle, gap_middle
            found.append(middle)
        left, gap_left = right, gap_right
    if gap_left is not None and gap_left == 0:
        found.append(left)
    return found


def shown_value(case: CaseAnswer | None) -> Decimal | None:
    if case is None:
        return None
    figure = case.per_share_price_day or case.per_share_balance_day
    return None if figure is None else figure.exact


class Around:
    searches: Any = True  # Settings.searches: False leaves the implied driver and "Why they differ" unsearched

    def __init__(self, book: _Book, facts: _Facts, years: int, growth_years: int, money: int,
                 fixed_return: Decimal | None, cases: dict[str, CaseAnswer], base: _Case,
                 implied_driver: str) -> None:
        self.book, self.facts, self.cases, self.base, self.implied_driver = book, facts, cases, base, implied_driver
        self.settings = (years, growth_years, money, fixed_return)

    def run(self, book: _Book, name: str) -> Decimal | None:
        """One more run of one case; None when it has no value per share."""
        try:
            return shown_value(_Case(name, book, self.facts, *self.settings).answer())
        except ArithmeticError:
            return None

    # ------------------------------------------------------------------------- §4m: what each change did
    def effects(self) -> Effects:
        bare = replace(self.book, mine={}, typed={}, refusals=[])
        at_suggestions = {name: self.run(bare, name) for name in CASES}

        def effect(rid: str, scope: str, on: str, worth: Decimal | None) -> Effect:
            before = at_suggestions[on]
            if worth is None or before is None:
                return Effect(rid, scope, on, None if worth is None else num(worth, PER_SHARE_DIGITS), None, None)
            percent = None if before <= 0 else num((worth - before) / before * HUNDRED, 1, signed=True)
            return Effect(rid, scope, on, num(worth, PER_SHARE_DIGITS),
                          num(worth - before, PER_SHARE_DIGITS, signed=True), percent)

        order = list(INPUTS)
        changes: list[tuple[int, int, Effect]] = []
        for (rid, case), worth in self.book.mine.items():
            if rid == COST_OF_DEBT_FROM:
                continue  # a mark, not an input: it travels with the two inputs it chooses between
            alone = {(rid, case): worth}
            if rid in ("cost_of_debt", "debt_spread"):
                alone.update({key: mark for key, mark in self.book.mine.items() if key[0] == COST_OF_DEBT_FROM})
            on = "base" if case == ALL else case
            result = self.run(replace(bare, mine=alone), on)
            scope = ALL_THREE if case == ALL else case
            changes.append((order.index(rid), CASES.index(on), effect(rid, scope, on, result)))
        for (driver, case), typed in self.book.typed.items():
            result = self.run(replace(bare, typed={(driver, case): typed}), case)
            changes.append((order.index(driver), CASES.index(case), effect(f"{driver}_years", case, case, result)))
        changes.sort(key=lambda item: item[:2])  # the table's order: the order of the owner's changes plays no part
        together = {name: effect("all", name, name, shown_value(self.cases.get(name))) for name in CASES}
        return Effects(
            at_suggestions={name: None if worth is None else num(worth, PER_SHARE_DIGITS)
                            for name, worth in at_suggestions.items()},
            changes=tuple(item[2] for item in changes), together=together,
            line=EFFECTS_LINE if len(changes) > 1 else None)

    # ----------------------------------------------------------------------- §4l: if the last year held
    def as_if(self) -> AsIf:
        base = shown_value(self.cases.get("base"))
        last = {"growth": self.facts.last_growth, "margin": self.facts.margin}
        found: dict[str, AsIfDriver | None] = {}
        for driver in ("growth", "margin"):
            found[driver] = self.far_outside(driver, last[driver])
        both = None
        if all(entry is not None and not entry.too_far for entry in found.values()):
            worth = self.run(self.held(self.held(self.book, "growth", last["growth"]), "margin", last["margin"]),
                             "base")
            both = None if worth is None else num(worth, PER_SHARE_DIGITS)
        return AsIf(base=None if base is None else num(base, PER_SHARE_DIGITS), growth=found["growth"],
                    margin=found["margin"], both=both)

    @staticmethod
    def held(book: _Book, driver: str, last: Decimal) -> _Book:
        """Base with one driver replaced by the last year's value and nothing else changed: the slider stands at
        L, and no typed year of that driver stands in its way (growth: years 1 to 5 at L, then the steps to growth
        for ever; margin: L in every year, since the margin of year 0 is L already)."""
        mine = {**book.mine, (driver, "base"): last}
        typed = {key: worth for key, worth in book.typed.items() if key != (driver, "base")}
        return replace(book, mine=mine, typed=typed)

    def far_outside(self, driver: str, last: Decimal | None) -> AsIfDriver | None:
        bear, bull = self.book.suggestion.get((driver, "bear")), self.book.suggestion.get((driver, "bull"))
        if last is None or bear is None or bull is None:
            return None  # two values or fewer behind the driver: no rule value and no sentence
        if last > bull + FAR:
            direction = "above"
        elif last < bear - FAR:
            direction = "below"
        else:
            return None
        low, high = AS_IF_RANGE[driver]
        too_far = not low <= last <= high
        worth = None if too_far else self.run(self.held(self.book, driver, last), "base")
        rule_base = self.book.suggestion.get((driver, "base"))
        return AsIfDriver(
            last=num(last, 1), direction=direction, rule_bear=num(bear, 1),
            rule_base=None if rule_base is None else num(rule_base, 1), rule_bull=num(bull, 1),
            value=None if worth is None else num(worth, PER_SHARE_DIGITS), too_far=too_far)


    # ------------------------------------------------- §4g: Base again, with a driver or a rate replaced
    def again(self, growth: Decimal | None = None, margin: Decimal | None = None, cost: Decimal | None = None,
              forever: Decimal | None = None) -> Decimal | None:
        """Base's shown value per share with one slider, the cost of capital or growth for ever replaced, by the
        same formulas of `core` and without the answer's lines. Typed years stay typed; the return on new capital
        stays what Base uses. A test holds it equal to a whole run of the engine."""
        state = self.base.state
        if state is None or not state.each:
            return None
        try:
            return self._again(state, growth, margin, cost, forever)
        except ArithmeticError:
            return None

    def _again(self, state: Any, growth: Decimal | None, margin: Decimal | None, cost: Decimal | None,
               forever: Decimal | None) -> Decimal:
        f, years, growth_years = self.facts, self.base.years, self.base.growth_years
        cost = state.cost if cost is None else cost
        forever = state.forever if forever is None else forever
        sliders = {**state.sliders}
        if growth is not None:
            sliders["growth"] = growth
        if margin is not None:
            sliders["margin"] = margin
        paths: dict[str, list[Decimal]] = {}
        for driver in DRIVERS:
            typed = self.book.typed.get((driver, "base"), {})
            path = []
            for year in range(1, years + 1):
                if year in typed:
                    path.append(typed[year])
                elif driver == "growth":
                    path.append(core.growth_path(sliders[driver], forever, year, growth_years, years))
                elif driver == "margin":
                    path.append(core.margin_path(sliders[driver], f.margin, year, growth_years))
                else:
                    path.append(sliders[driver])
            paths[driver] = path
        rate = cost / HUNDRED
        rows, _ = core.forecast(
            f.revenue, f.capital, [g / HUNDRED for g in paths["growth"]], [m / HUNDRED for m in paths["margin"]],
            [core.tax_path(state.tax_start, state.tax_end, year, years) / HUNDRED for year in range(1, years + 1)],
            paths["sales_to_capital"])
        end = core.terminal(rows[-1].ebit, forever / HUNDRED, state.tax_end / HUNDRED, state.new_return / HUNDRED,
                            rate)
        step, factor, total = 1 / (1 + rate), Decimal(1), Decimal(0)
        for row in rows:
            factor *= step
            total += row.fcff * factor
        total += end.value * factor
        if state.timing == "middle":
            total *= (1 + rate).sqrt()
        amounts = state.amounts
        equity = (total + amounts["cash"] + amounts["long_term_investments"] - amounts["debt"]
                  - amounts["pension_deficit"] - amounts["preferred_shares"] - amounts["minority_interests"])
        each = core.per_share(equity, state.count)
        if state.priced:
            carry = cost if state.direct else state.carry_rate
            each = core.carried(each, carry / HUNDRED, state.days)
        return each

    def implied(self) -> Implied | None:
        state, driver = self.base.state, self.implied_driver
        if state is None:
            return None
        low, high = IMPLIED_RANGE[driver]
        used = state.sliders[driver]
        base = None if used is None else num(used, 1)
        price = self.facts.price
        if price is None or not state.priced:
            outcome = "no stored price" if price is None else (
                "no day of the price" if self.facts.price_day is None else "no value at the day of the price")
            return Implied(driver, outcome, (), base, num(low, 1), num(high, 1), None, None, None,
                           NO_PRICE if price is None else None)
        if not self.searches:
            return Implied(driver, NOT_ASKED, (), base, num(low, 1), num(high, 1), None, None, None, None)

        def gap(x: Decimal) -> Decimal | None:
            worth = self.again(**{driver: x})
            return None if worth is None else worth - price

        found = solve(gap, low, high, int(high - low) * STEPS_A_POINT, HALF_A_CENT)
        ends = [self.again(**{driver: x}) for x in (low, high)]
        between = sentence = None
        if len(found) > 1:
            middle = gap((found[0] + found[1]) / 2)
            between = None if middle is None else ("above" if middle > 0 else "below")
        if driver == "growth":  # the specification gives the three forms for revenue growth only
            n = self.base.growth_years
            if len(found) == 1 and base is not None:
                sentence = IMPLIED_ONE.format(price=text(price, PER_SHARE_DIGITS), x=text(found[0], 1),
                                              n=NUMBER_WORDS[n - 1] if n <= len(NUMBER_WORDS) else n, base=base.text)
            elif not found:
                sentence = IMPLIED_NONE.format(low=text(low, 0), high=text(high, 0, signed=True))
            elif len(found) > 1 and between is not None:
                count = len(found)
                word = NUMBER_WORDS[count - 1].capitalize() if count <= len(NUMBER_WORDS) else str(count)
                rates = [text(x, 1) + "%" for x in found]
                form = IMPLIED_SEVERAL if count == 2 else IMPLIED_MANY
                sentence = form.format(count=word, list=", ".join(rates[:-1]) + " and " + rates[-1], side=between)
        return Implied(
            driver=driver, outcome={0: "none", 1: "one"}.get(len(found), "several"),
            solutions=tuple(num(x, 1) for x in found), base=base, low=num(low, 1), high=num(high, 1),
            value_at_low=None if ends[0] is None else num(ends[0], PER_SHARE_DIGITS),
            value_at_high=None if ends[1] is None else num(ends[1], PER_SHARE_DIGITS), between=between,
            sentence=sentence)

    def growth_at(self, price: Decimal) -> tuple[list[Decimal] | None, Decimal | None, int]:
        """§4i, "Why they differ": the growth rates at which Base's value at the day of the price is `price` (None
        when there is no value at that day; "not asked" when the searches are left out), Base's own rate, the years."""
        state = self.base.state
        if state is None or not state.priced or state.sliders["growth"] is None:
            return None, None, self.base.years
        if not self.searches:
            return NOT_ASKED, None, self.base.years
        low, high = IMPLIED_RANGE["growth"]

        def gap(x: Decimal) -> Decimal | None:
            worth = self.again(growth=x)
            return None if worth is None else worth - price

        found = solve(gap, low, high, int(high - low) * STEPS_A_POINT, HALF_A_CENT)
        return found, state.sliders["growth"], self.base.years

    def sensitivity(self) -> Sensitivity | None:
        state = self.base.state
        if state is None or not state.each:
            return None
        costs = [state.cost + HALF_A_POINT * step for step in (-2, -1, 0, 1, 2)]
        rates = [state.forever - HALF_A_POINT * step for step in range(5)]  # the Base first: no column above it
        table: list[list[tuple[Decimal | None, str | None]]] = []
        for cost in costs:
            line: list[tuple[Decimal | None, str | None]] = []
            for forever in rates:
                if cost <= 0:
                    line.append((None, COST_ABOVE_ZERO))
                elif forever >= cost:
                    line.append((None, GROWTH_FOREVER.format(g=text(forever, 2), w=text(cost, 2))))
                elif forever <= -HUNDRED:
                    line.append((None, REVENUE_FALL))
                elif state.new_return == 0 and forever != 0:
                    line.append((None, RETURN_ZERO))
                else:
                    worth = self.again(cost=cost, forever=forever)
                    line.append((worth, None if worth is not None else NO_RESULT))
            table.append(line)
        nearest = None
        price = self.facts.price
        if price is not None and state.priced:
            filled = [(abs(worth - price), r, c) for r, line in enumerate(table) for c, (worth, _) in enumerate(line)
                      if worth is not None]
            nearest = min(filled)[1:] if filled else None
        return Sensitivity(
            costs_of_capital=tuple(num(cost, 2) for cost in costs), growth_rates=tuple(num(g, 2) for g in rates),
            rows=tuple(tuple(SensitivityCell(
                cost_of_capital=num(costs[r], 2), growth_forever=num(rates[c], 2),
                value=None if worth is None else num(worth, PER_SHARE_DIGITS), reason=reason,
                nearest_the_price=(r, c) == nearest) for c, (worth, reason) in enumerate(line))
                for r, line in enumerate(table)))

    # ------------------------------------------------- §4e: the values out of the order Bear, Base, Bull
    def order(self) -> Order | None:
        worth = {name: shown_value(self.cases.get(name)) for name in CASES}
        if None in worth.values():
            return None
        pairs = [(a, b) for a, b in zip(CASES, CASES[1:]) if worth[a] > worth[b]]
        if not pairs:
            return None
        first, second = pairs[0]
        growth = {name: self.cases[name].inputs["growth"].used for name in (first, second)}
        more = first if None not in growth.values() and growth[first].exact > growth[second].exact else second
        case = self.cases[more]
        if any(year.margin.exact < 0 for year in case.years[:self.base.growth_years]):
            return Order("loss", more, ORDER_LOSS)
        used = case.inputs
        if used["sales_to_capital"].used is not None and used["margin"].used is not None:
            tax = case.years[self.base.growth_years - 1].tax_rate.exact  # of the last growth year
            earned = used["sales_to_capital"].used.exact * used["margin"].used.exact * (1 - tax / HUNDRED)
            cost = case.cost_of_capital.wacc.exact
            if earned < cost:
                return Order("return", more, ORDER_RETURN.format(x=text(earned, 1), y=text(cost, 1)))
        return Order("neither", more, ORDER_NEITHER)
