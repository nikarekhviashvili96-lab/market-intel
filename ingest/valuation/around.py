"""What stands around the three values, each made by running the same engine again with one thing changed:
the effect of each change (§4m), "if the last year held" (§4l), what the price implies and the sensitivity table
(§4g). No formula of the value lives here: every figure is a run of `engine._Case`.

The value per share compared everywhere is the one the page shows: carried to the day of the price where the
request names that day, else the value of the balance-sheet day.
"""
from __future__ import annotations

from dataclasses import replace
from decimal import Decimal

from .engine import HUNDRED, PER_SHARE_DIGITS, _Book, _Case, _Facts
from .model import (
    ALL,
    ALL_THREE,
    CASES,
    COST_OF_DEBT_FROM,
    INPUTS,
    AsIf,
    AsIfDriver,
    CaseAnswer,
    Effect,
    Effects,
)
from .numbers import num
from .sentences import EFFECTS_LINE

FAR = Decimal(5)  # §4l: more than 5 percentage points above the rule's Bull or below its Bear
AS_IF_RANGE = {"growth": (Decimal(-50), Decimal(150)), "margin": (Decimal(-50), Decimal(90))}


def shown_value(case: CaseAnswer | None) -> Decimal | None:
    if case is None:
        return None
    figure = case.per_share_price_day or case.per_share_balance_day
    return None if figure is None else figure.exact


class Around:
    def __init__(self, book: _Book, facts: _Facts, years: int, growth_years: int, money: int,
                 fixed_return: Decimal | None, cases: dict[str, CaseAnswer]) -> None:
        self.book, self.facts, self.cases = book, facts, cases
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
            percent = None if before == 0 else num((worth - before) / before * HUNDRED, 1, signed=True)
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

