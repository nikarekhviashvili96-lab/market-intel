"""What stands around the three values, each made by running the same engine again with one thing changed:
the effect of each change (§4m), "if the last year held" (§4l), what the price implies and the sensitivity table
(§4g). No formula of the value lives here: every figure is a run of `engine._Case`.

The value per share compared everywhere is the one the page shows: carried to the day of the price where the
request names that day, else the value of the balance-sheet day.
"""
from __future__ import annotations

from dataclasses import replace
from decimal import ROUND_HALF_UP, Decimal

from typing import Any

from . import core
from .engine import DIGITS, HUNDRED, PER_SHARE_DIGITS, RANGES, _Book, _Case, _Facts, start_of_return
from .model import (
    ALL,
    ALL_THREE,
    CASES,
    COST_OF_DEBT_FROM,
    DRIVERS,
    INPUTS,
    AsIf,
    AsIfDriver,
    AsIfSales,
    CaseAnswer,
    Effect,
    Effects,
    Gap,
    GapLine,
    GapReach,
    Implied,
    KeepsReturn,
    Order,
    Sensitivity,
    SensitivityCell,
)
from .numbers import Num, num, text
from .sentences import (
    COST_ABOVE_ZERO,
    EFFECTS_LINE,
    GAP_HEAD,
    GAP_HOW,
    GAP_HOW_NONE,
    GAP_LINE,
    GAP_LINE_FALL,
    GAP_WHAT_FALL,
    MARGIN_HALF,
    MARGIN_HALF_NO_BASE,
    MARGIN_HALF_NO_OWN,
    MARGIN_HALF_NO_RESULT,
    MARGIN_HALF_NONE,
    MARGIN_HALF_SAME,
    GAP_NAMES,
    GAP_OVERLAP,
    GAP_PAST,
    GAP_REACH,
    GAP_REACH_NAMES,
    GAP_REACH_NONE,
    GAP_REACH_POINTS,
    GAP_REACH_RANGE,
    GAP_TOGETHER,
    GAP_TYPED,
    GAP_WHAT,
    KEEPS_BELOW_GROWTH,
    KEEPS_NO_BASE,
    KEEPS_NO_CAPITAL,
    KEEPS_NOT_ABOVE_ZERO,
    KEEPS_RETURN,
    KEEPS_USED,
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
    SALES_FAR,
)

FAR = Decimal(5)  # §4l: more than 5 percentage points above the rule's Bull or below its Bear
AS_IF_RANGE = {"growth": (Decimal(-50), Decimal(150)), "margin": (Decimal(-50), Decimal(90))}
# §4g: the whole range the owner himself may set, searched in steps of a tenth of a point, then to half a cent
IMPLIED_RANGE = {"growth": (Decimal(-20), Decimal(60)), "margin": (Decimal(-30), Decimal(70))}
STEPS_A_POINT = 10
HALF_A_CENT = Decimal(5) / 1000
HALF_A_POINT = Decimal(5) / 10
SHOWN = Decimal(1) / 100  # a cost of capital and a growth for ever are shown with two digits
FINE = Decimal(1) / 1000
NOT_ASKED = "not asked"
GAP_FAR = Decimal(25)  # owner, 2026-12-30: Base more than 25% from the price, above or below
QUARTER = Decimal(1) / 4  # and a last year's sales to capital more than a quarter of the median from the median
FIVE = 5  # yearly values behind it: with fewer, no sentence
POINT = Decimal(1)
MOST_LINES = 3
TENTH = Decimal(1) / 10  # a third assumption that closes less than a tenth of what the first does is not named
REACH_ORDER = ("wacc_direct", "margin", "growth")
# The cost of capital is searched no further than three points either side of what Base uses, and never outside
# the range the owner himself may set; margin and growth over the whole range of §4g.
REACH_POINTS = Decimal(3)
COST_RANGE = tuple(Decimal(end) for end in RANGES["wacc_direct"])
# the digits of what Base uses and of what it is changed to, as each stands elsewhere in the answer
GAP_DIGITS = {"return_new_capital": (2, 1), "wacc_direct": (2, 2), "growth": (1, 1), "margin": (1, 1),
              "sales_to_capital": (DIGITS["times"], DIGITS["times"])}


def apart(a: Decimal, b: Decimal, signed: bool = True) -> Num:
    """a - b in dollars a share: exact, and as text the difference of the two figures AS SHOWN, so that a reader
    who subtracts the two figures on the page finds this one to the cent."""
    cent = Decimal(1).scaleb(-PER_SHARE_DIGITS)
    shown = a.quantize(cent, rounding=ROUND_HALF_UP) - b.quantize(cent, rounding=ROUND_HALF_UP)
    return Num(a - b, text(shown if signed else abs(shown), PER_SHARE_DIGITS, signed=signed))


def in_dollars(signed: str) -> str:
    """"+49.39" as "+$49.39": the sign, if there is one, before the dollar."""
    return f"{signed[0]}${signed[1:]}" if signed[0] in "+\u2212" else f"${signed}"


def far_from_price(base: Decimal, price: Decimal) -> bool:
    """More than 25% of the price away from it, above or below; exactly 25% is not far."""
    return abs(base - price) * HUNDRED > GAP_FAR * price


def sales_far(values: tuple[Decimal, ...], last: Decimal | None) -> tuple[str, Decimal] | None:
    """"below" or "above" with the median, when five yearly values exist, the last year's is the lowest or the
    highest of them and it lies more than a quarter of their median away from that median; else None."""
    if last is None or len(values) != FIVE or values[-1] != last:
        return None
    ordered = sorted(values)
    median = ordered[2]
    if median <= 0 or last not in (ordered[0], ordered[-1]) or abs(last - median) <= QUARTER * median:
        return None
    return ("below" if last < median else "above"), median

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
                    margin=found["margin"], both=both, sales_to_capital=self.sales_as_if(base))

    def sales_as_if(self, base: Decimal | None) -> AsIfSales | None:
        """§4l for sales to capital: beside growth and margin, and in none of their figures."""
        last = self.facts.last_sales
        far = sales_far(self.facts.sales_history, last)
        if far is None or base is None:
            return None
        side, median = far
        worth = self.run(self.held(self.book, "sales_to_capital", last), "base")
        if worth is None:
            return None
        digits = DIGITS["times"]
        percent = (last / median - 1) * HUNDRED
        sentence = SALES_FAR.format(
            l=text(last, digits), end="lowest" if side == "below" else "highest", x=text(abs(percent), 1), side=side,
            m=text(median, digits), v=in_dollars(text(worth, PER_SHARE_DIGITS)), w=in_dollars(text(base, PER_SHARE_DIGITS)))
        return AsIfSales(last=num(last, digits), median=num(median, digits), direction=side,
                         percent=num(percent, 1, signed=True), value=num(worth, PER_SHARE_DIGITS),
                         base=num(base, PER_SHARE_DIGITS), sentence=sentence)

    # ------------------------------------------ beside the three values: if new capital kept its return
    def put(self, book: _Book, rid: str, worth: Decimal) -> _Book:
        """Base with one assumption replaced as the owner himself would set it for Base alone."""
        if rid in DRIVERS:
            return self.held(book, rid, worth)
        return replace(book, mine={**book.mine, (rid, "base"): worth})

    def keeps_return(self) -> KeepsReturn:
        state, case = self.base.state, self.cases.get("base")
        base, n = shown_value(case), self.base.years
        if state is None or base is None:
            return KeepsReturn(reason=KEEPS_NO_BASE)
        origin = case.inputs["return_new_capital"].origin
        set_by = "mine" if origin == "mine" else "setting" if self.settings[3] is not None else "fall" if state.falls else "rule"
        known = dict(return_used=num(state.new_return, 2), set_by=set_by, base=num(base, PER_SHARE_DIGITS))
        earned = case.return_on_capital_last_year
        if earned is None:
            return KeepsReturn(reason=KEEPS_NO_CAPITAL.format(n=n), **known)
        known["return_on_capital"] = earned
        if earned.exact <= 0:
            return KeepsReturn(reason=KEEPS_NOT_ABOVE_ZERO.format(r=earned.text, n=n), **known)
        if earned.exact <= state.forever:
            return KeepsReturn(reason=KEEPS_BELOW_GROWTH.format(r=earned.text, n=n, g=text(state.forever, 2)),
                               **known)
        worth = self.run(self.put(self.book, "return_new_capital", earned.exact), "base")
        if worth is None:
            return KeepsReturn(reason=NO_RESULT, **known)
        sentence = KEEPS_RETURN.format(
            n=n, r=earned.text, used=KEEPS_USED[set_by].format(m=text(state.new_return, 2)),
            v=in_dollars(text(worth, PER_SHARE_DIGITS)), d=in_dollars(apart(worth, base).text))
        price = self.facts.price
        from_price = apart(worth, price) if price is not None and state.priced else None
        return KeepsReturn(value=num(worth, PER_SHARE_DIGITS), from_base=apart(worth, base),
                           from_price=from_price, sentence=sentence, **known)

    # ------------------------------------------ and what explains a Base far from the price
    def has_years(self, rid: str) -> bool:
        """Years of this driver that the owner typed for Base: its slider is then not what Base uses, and a change of
        the driver would remove them. Such a driver is neither named nor searched."""
        return bool(self.book.typed.get((rid, "base")))

    def candidates(self, keeps: KeepsReturn, below: bool) -> list[tuple[str, Decimal, Decimal]]:
        """Each assumption that may be named: its id, what Base uses, and what it is changed to."""
        state, f = self.base.state, self.facts
        found: list[tuple[str, Decimal | None, Decimal | None]] = [
            ("return_new_capital", state.new_return,
             None if keeps.value is None else keeps.return_on_capital.exact),
            ("wacc_direct", state.cost, self.off(state.cost, -POINT if below else POINT)),
            ("growth", state.sliders["growth"], f.last_growth),
            ("margin", state.sliders["margin"], f.margin),
            ("sales_to_capital", state.sliders["sales_to_capital"], f.last_sales),
        ]
        # §4d, rule A: a return that falls is only a start, so holding that very number for ever is a change all the same
        start_only = {"return_new_capital"} if state.falls else set()
        return [(rid, used, to) for rid, used, to in found
                if used is not None and to is not None and (to != used or rid in start_only) and not self.has_years(rid)]

    def gap(self, keeps: KeepsReturn) -> Gap | None:
        state, price = self.base.state, self.facts.price
        base = shown_value(self.cases.get("base"))
        if state is None or base is None or price is None or not state.priced or not far_from_price(base, price):
            return None
        below = base < price
        n, m = self.base.years, self.base.growth_years
        measured: list[tuple[Decimal, str, Decimal, Decimal, Decimal]] = []
        for rid, used, to in self.candidates(keeps, below):
            worth = self.run(self.put(self.book, rid, to), "base")
            if worth is None:
                continue
            closes = abs(price - base) - abs(price - worth)
            if closes > 0:  # one that moves the value away from the price, or not at all, is not named
                measured.append((closes, rid, used, to, worth))
        measured.sort(key=lambda one: -one[0])  # equal effects keep the order of the list above
        named = measured[:MOST_LINES]
        if len(named) == MOST_LINES and named[-1][0] < named[0][0] * TENTH:
            named = named[:-1]
        lines = []
        book = self.book
        for closes, rid, used, to, worth in named:
            book = self.put(book, rid, to)
            was, now = GAP_DIGITS[rid]
            unit = "" if rid == "sales_to_capital" else "%"
            name = GAP_NAMES[rid].format(n=n, m=m)
            what = GAP_WHAT[rid].format(n=n, lower="lower" if below else "higher")
            falls = rid == "return_new_capital" and state.falls  # §4d, rule A: what Base "uses" is only a start
            past = worth > price if below else worth < price
            sentence = (GAP_LINE_FALL if falls else GAP_LINE).format(
                name=name, a=text(used, was), b=text(to, now), unit=unit, what=what,
                v=text(worth, PER_SHARE_DIGITS), d=apart(worth, base, signed=False).text,
                more="less" if worth < base else "more", past=GAP_PAST if past else "")
            lines.append(GapLine(
                id=rid, name=name, unit=unit, used=num(used, was), changed_to=num(to, now),
                what=GAP_WHAT_FALL.format(n=n, a=text(used, was)) if falls else what,
                value=num(worth, PER_SHARE_DIGITS), dollars=apart(worth, base),
                closes=num(closes, PER_SHARE_DIGITS), past=past, sentence=sentence))
        together = self.run(book, "base") if len(lines) > 1 else None  # one alone is its own line already
        percent = (base / price - 1) * HUNDRED
        head = GAP_HEAD.format(x=text(abs(percent), 1), side="below" if below else "above")
        return Gap(
            direction="below" if below else "above", base=num(base, PER_SHARE_DIGITS),
            price=num(price, PER_SHARE_DIGITS), percent=num(percent, 1, signed=True),
            dollars=apart(price, base), head=head, how=GAP_HOW if lines else GAP_HOW_NONE, lines=tuple(lines),
            together=None if together is None else num(together, PER_SHARE_DIGITS),
            together_line=None if together is None else GAP_TOGETHER.format(v=in_dollars(text(together, PER_SHARE_DIGITS))),
            overlap=GAP_OVERLAP, reach=self.reach(price),
            typed=GAP_TYPED if any(self.has_years(rid) for rid in DRIVERS) else None)

    def reach(self, price: Decimal) -> GapReach:
        """The first of the cost of capital (set directly), the margin reached and growth that alone gives the
        price inside its range; of several figures of one assumption, the one nearest what Base uses."""
        state = self.base.state
        if not self.searches:
            return GapReach(NOT_ASKED)
        used = {"wacc_direct": state.cost, "margin": state.sliders["margin"], "growth": state.sliders["growth"]}
        ranges = {"wacc_direct": (max(COST_RANGE[0], state.cost - REACH_POINTS),
                                  min(COST_RANGE[1], state.cost + REACH_POINTS)), **IMPLIED_RANGE}
        searched = []
        for rid in REACH_ORDER:
            if used[rid] is None or ranges[rid][0] >= ranges[rid][1] or self.has_years(rid):
                continue
            searched.append(rid)
            low, high = ranges[rid]

            def gap(x: Decimal, rid: str = rid) -> Decimal | None:
                if rid == "wacc_direct":
                    worth = None if x <= state.forever or x <= 0 else self.again(cost=x)
                else:
                    worth = self.again(**{rid: x})
                return None if worth is None else worth - price

            found = solve(gap, low, high, max(1, int((high - low) * STEPS_A_POINT)), HALF_A_CENT)
            if found:
                figure = min(found, key=lambda x: abs(x - used[rid]))
                was = GAP_DIGITS[rid][0]  # the digits of what Base uses, beside which it stands
                sentence = GAP_REACH.format(
                    name=GAP_REACH_NAMES[rid].format(m=self.base.growth_years), x=text(figure, was),
                    p=text(price, PER_SHARE_DIGITS), b=text(used[rid], was))
                return GapReach("one", rid, num(figure, was), num(used[rid], was), sentence)
        if not searched:
            return GapReach("none")
        named = []
        for rid in searched:
            (low, high), digits = ranges[rid], 2 if rid == "wacc_direct" else 0
            name = GAP_REACH_NAMES[rid].format(m=self.base.growth_years)
            named.append(GAP_REACH_RANGE.format(name=name[0].lower() + name[1:], low=text(low, digits), high=text(high, digits))
                         + (GAP_REACH_POINTS if rid == "wacc_direct" and high - low == 2 * REACH_POINTS else ""))
        return GapReach("none", sentence=GAP_REACH_NONE.format(ranges=", ".join(named), p=text(price, PER_SHARE_DIGITS)))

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
        if last is None or bear is None or bull is None or driver in self.facts.stand_ins:
            return None  # two values or fewer behind the driver, or a stand-in for its own years: no rule value of its own and no sentence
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
        same formulas of `core` and without the answer's lines. Typed years stay typed. One rule for a moved cost of
        capital (the owner, 2026-12-31): it counts as the cost of capital set directly (§4m rule 2), so a return on
        new capital that neither the owner nor a setting fixed follows it, and the value is carried as the engine
        carries it. A test holds it equal to a whole run of the engine."""
        state = self.base.state
        if state is None or not state.each:
            return None
        try:
            return self._again(state, growth, margin, cost, forever)[0]
        except ArithmeticError:
            return None

    @staticmethod
    def off(base: Decimal, by: Decimal) -> Decimal:
        """A cost of capital or a growth for ever moved off Base's by `by` points: rounded to the two digits it is shown with, and
        used as exactly that, so that the number on the page typed into its field gives the same value (the owner, 2026-12-31).
        Base's own figure is never rounded: it is Base."""
        return base if by == 0 else (base + by).quantize(SHOWN, rounding=ROUND_HALF_UP)

    def carry_at(self, cost: Decimal) -> Decimal | None:
        """The rate that carries Base's value to the day of the price when its cost of capital is `cost`: the parts' cost of
        equity, and without one the cost of capital itself, which is then set directly."""
        equity = self.cases["base"].cost_of_capital.cost_of_equity
        return cost if equity is None else self.base.state.carry_rate

    def return_at(self, cost: Decimal) -> Decimal:
        """The return on new capital Base uses when its cost of capital is `cost`: the owner's own or a setting's stays,
        the rule's is the cost of capital (§4d)."""
        state = self.base.state
        if self.settings[3] is None and self.cases["base"].inputs["return_new_capital"].origin != "mine":
            return cost
        return state.new_return

    def start_at(self, cost: Decimal, forever: Decimal, last: core.Year) -> Decimal | None:
        """§4d, rule A, asked anew of one run of Base: where its return on new capital starts, or None where the rule does not
        reach the run (then `return_at`). The owner's own return and a setting's are held, and no rule is asked."""
        if self.settings[3] is not None or self.cases["base"].inputs["return_new_capital"].origin == "mine":
            return None
        return start_of_return(self.facts.returns, cost, forever, last).start

    def return_used(self, cost: Decimal, forever: Decimal) -> Decimal | None:
        """The return on new capital of Base at this cost of capital and growth for ever: under rule A its start."""
        state = self.base.state
        try:
            return self._again(state, None, None, cost, forever)[1]
        except ArithmeticError:
            return None

    def _again(self, state: Any, growth: Decimal | None, margin: Decimal | None, cost: Decimal | None,
               forever: Decimal | None) -> tuple[Decimal, Decimal]:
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
        start = self.start_at(cost, forever, rows[-1])
        new_return = self.return_at(cost) if start is None else start
        make = core.terminal if start is None else core.terminal_fading
        end = make(rows[-1].ebit, forever / HUNDRED, state.tax_end / HUNDRED, new_return / HUNDRED, rate)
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
            each = core.carried(each, self.carry_at(cost) / HUNDRED, state.days)
        return each, new_return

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
        costs = [self.off(state.cost, HALF_A_POINT * step) for step in (-2, -1, 0, 1, 2)]
        rates = [self.off(state.forever, -HALF_A_POINT * step) for step in range(5)]  # the Base first: no column above it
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
                elif self.return_at(cost) == 0 and forever != 0:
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

    # ------------------------------------------------- §4g: the line of the margin half way to the newest year
    def margin_half_way(self) -> str:
        """REQ-2734: Base once more with (the middle of the company's own yearly margins + the margin of year 0) / 2 in place
        of the margin Base uses, everything else as Base uses it. A run of its own: no figure of the answer changes by it.
        The margin is rounded to the two digits shown and used as exactly that, so that typing it gives the line's value."""
        own = self.book.suggestion.get(("margin", "base"))
        if own is None or "margin" in self.facts.stand_ins:
            return MARGIN_HALF_NONE.format(why=MARGIN_HALF_NO_OWN)
        state, base = self.base.state, shown_value(self.cases.get("base"))
        if state is None or base is None:
            return MARGIN_HALF_NONE.format(why=MARGIN_HALF_NO_BASE)
        half = ((own + self.facts.margin) / 2).quantize(SHOWN, rounding=ROUND_HALF_UP)
        used = state.sliders["margin"]
        if text(half, 2) == text(used, 2):
            return MARGIN_HALF_SAME.format(m=text(half, 2))
        worth = self.run(replace(self.book, mine={**self.book.mine, ("margin", "base"): half}), "base")
        if worth is None or base == 0:
            return MARGIN_HALF_NONE.format(why=MARGIN_HALF_NO_RESULT)
        return MARGIN_HALF.format(m=text(half, 2), b=text(used, 2), v=text(worth, PER_SHARE_DIGITS),
                                  d=num((worth / base - 1) * HUNDRED, 1, signed=True).text)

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
