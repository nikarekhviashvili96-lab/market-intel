"""The line "two in three" under Bear, Base and Bull, and the sentence beside a number outside it (SPEC-0027 §4e, REQ-2736, REQ-2737).

Two inputs only, the margin and the growth of revenue, each alone; never the value of a share. It is made from the company's own stored
years, the two tables of the versioned file (settings.json, `two_in_three`; docs/domain/companies-sources.md, section 13) and the finished
answer, which it reads and never changes. Every sentence is the specification's, word for word. Pure: no database, no network.
"""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from . import rules
from .rules import CASES, GROWTH_LIMITS, HUNDRED, Stored, exact
from .settings import AlikeRow, Settings

LEAST_REVENUE = Decimal(50)  # millions of dollars: companies under it were not counted
LOWEST_MIDDLE_MARGIN = Decimal(-50)  # a middle margin below it was cut from the count
HELD = (Decimal(-50), Decimal(100))  # each yearly growth rate is held within these before its span is read
YEARS = 5
AROUND_YEAR_5 = (4, 5, 6)  # the years the margins were counted on
# A root of a product of fifty digits misses its exact value in the last ones (13.5% typed five times would be 13.499…9%), and the
# rounding to a whole percent would fall on the wrong side: the average is first cut to these digits
ROOT_DIGITS = Decimal(1).scaleb(-30)

MARGIN = ("Of US companies of all sizes whose margins were about as steady and as high as {company}'s, two in three had a margin between "
          "{a}% and {b}% five years later.")
MARGIN_LOSS = ("Of US companies of all sizes with a loss in the middle of five years, and margins about as unsteady as {company}'s, two in "
               "three had a margin between {a}% and {b}% five years later.")
GROWTH = ("Of those whose revenue had grown about as fast and as steadily, two in three grew between {c}% and {d}% a year over the next "
          "five years.")
GROWTH_ALONE = ("Of US companies of all sizes whose revenue had grown about as fast and as steadily as {company}'s, two in three grew "
                "between {c}% and {d}% a year over the next five years.")
EACH_ALONE = "Each holds alone, not for both together: both at once held for about one in two."
NO_COMPARISON = "No comparison for the {which}: too few companies like this one were counted."
NO_COMPARISON_AT_ALL = "No comparison: too few companies like this one were counted."
ABOVE = "Above this range: at most about one in six such companies of all sizes did better."
BELOW = "Below this range: at most about one in six such companies of all sizes did worse."
BELOW_HELD = "Below this range: about one in four such companies of all sizes did worse."
AVERAGE = "Over the first five years this is {x}% a year on average. "


def whole(value: Decimal) -> Decimal:
    """Rounded to a whole percent, a half away from zero: a limit, and a number before it is compared with one."""
    with exact():
        return value.quantize(Decimal(1), rounding=ROUND_HALF_UP)


def middle(values: tuple[Decimal, ...]) -> Decimal:
    ordered, half = sorted(values), len(values) // 2
    return ordered[half] if len(ordered) % 2 else (ordered[half - 1] + ordered[half]) / 2


def held(value: Decimal, limits: tuple[Decimal, Decimal]) -> Decimal:
    return min(max(value, limits[0]), limits[1])


def span(values: tuple[Decimal, ...]) -> Decimal:
    return max(values) - min(values)


def limits_of(rows: tuple[AlikeRow, ...], steady: Decimal, own: Decimal) -> tuple[Decimal, Decimal] | None:
    """The two limits, whole percents, around the company's own middle; None where its row has no points."""
    row = next(row for row in rows if row.holds(steady, own))
    return None if row.lower is None or row.upper is None else (whole(own + row.lower), whole(own + row.upper))


def ranges(stored: Stored, settings: Settings) -> dict[str, Any]:
    """`margin` and `growth`, each its two limits or None; `loss`: the middle margin is below zero; `cut`: the own middle growth was
    above the most and was held there."""
    none = {"margin": None, "growth": None, "loss": False, "cut": False}
    years = stored.years
    if stored.financial or not years or years[-1].revenue is None or years[-1].revenue < LEAST_REVENUE:
        return none
    with exact():
        margins = rules._newest_run(years, lambda at: rules.margin_of(years, at))[1]
        rates = rules._newest_run(years, lambda at: rules.growth_of(years, at))[1]
        if len(margins) < YEARS:
            return none  # growth was counted only on companies with five yearly margins
        own = middle(margins)
        margin = None if own < LOWEST_MIDDLE_MARGIN else limits_of(settings.alike_margin, span(margins), own)
        growth, fast = None, None
        if len(rates) >= YEARS - 1:
            fast = middle(rates)
            growth = limits_of(settings.alike_growth, span(tuple(held(rate, HELD) for rate in rates)), held(fast, GROWTH_LIMITS))
    return {"margin": margin, "growth": growth, "loss": own < 0, "cut": fast is not None and fast > GROWTH_LIMITS[1]}


def line(found: dict[str, Any], company: str) -> str:
    """The words under the three cases."""
    margin, growth = found["margin"], found["growth"]
    if margin is None and growth is None:
        return NO_COMPARISON_AT_ALL
    parts = []
    if margin is not None:
        parts.append((MARGIN_LOSS if found["loss"] else MARGIN).format(company=company, a=rules.shown(margin[0], 0), b=rules.shown(margin[1], 0)))
    if growth is not None:
        parts.append((GROWTH_ALONE if margin is None else GROWTH).format(company=company, c=rules.shown(growth[0], 0), d=rules.shown(growth[1], 0)))
    parts.append(EACH_ALONE if len(parts) == 2 else NO_COMPARISON.format(which="margin" if margin is None else "growth"))
    return " ".join(parts)


def average_growth(years: list[dict[str, Any]]) -> Decimal | None:
    """The compounded average of years 1 to 5 of the path as the case uses it, typed years included, in percent."""
    if len(years) < YEARS:
        return None
    with exact():
        product = Decimal(1)
        for one in years[:YEARS]:
            product *= 1 + Decimal(one["growth"]["exact"]) / HUNDRED
        if product <= 0:
            return None
        return ((product ** (Decimal(1) / YEARS) - 1) * HUNDRED).quantize(ROOT_DIGITS)


def margin_compared(case: dict[str, Any], typed: bool) -> Decimal | None:
    """The margin reached in year 5 (`margin`); where a year from 4 to 6 is typed, the average of years 4 to 6, which is what was counted."""
    if not typed:
        used = (((case.get("inputs") or {}).get("margin")) or {}).get("used")
        return None if used is None else Decimal(used["exact"])
    found = [Decimal(one["margin"]["exact"]) for one in case["years"] if one["year"] in AROUND_YEAR_5]
    if len(found) != len(AROUND_YEAR_5):
        return None
    with exact():
        return sum(found, Decimal(0)) / len(found)


def side(value: Decimal, limits: tuple[Decimal, Decimal], cut: bool = False) -> str | None:
    """The fixed sentence for a number outside its range; a number equal to a limit is inside."""
    compared = whole(value)
    if compared > limits[1]:
        return ABOVE
    if compared < limits[0]:
        return BELOW_HELD if cut else BELOW
    return None


def outside(found: dict[str, Any], cases: dict[str, Any], typed: set[tuple[str, str, Any]]) -> dict[str, dict[str, str]]:
    """For each case, the sentence beside its growth and its margin: beside a number the owner set, in any case, and beside a suggested
    Bear or Bull. `typed`: the years the owner typed, each (driver, case, year)."""
    out: dict[str, dict[str, str]] = {name: {} for name in CASES}
    for name in CASES:
        case = cases.get(name)
        if not isinstance(case, dict) or not case.get("years"):
            continue
        mine = {driver for driver in ("growth", "margin") if (((case.get("inputs") or {}).get(driver)) or {}).get("origin") == "mine"}
        near = any((("margin", name, year) in typed) for year in AROUND_YEAR_5)
        early = any((("growth", name, year) in typed) for year in range(1, YEARS + 1))
        if found["growth"] is not None and (name != "base" or "growth" in mine or early):
            average = average_growth(case["years"])
            said = None if average is None else side(average, found["growth"], found["cut"])
            if said:
                out[name]["growth"] = AVERAGE.format(x=rules.shown(average, 1)) + said
        if found["margin"] is not None and (name != "base" or "margin" in mine or near):
            reached = margin_compared(case, near)
            said = None if reached is None else side(reached, found["margin"])
            if said:
                out[name]["margin"] = said
    return out


def two_in_three(stored: Stored, settings: Settings, cases: dict[str, Any], values: Any, engine: Any) -> dict[str, Any] | None:
    """What stands beside the answer: `line`, and `outside` by case and driver. None where there are no three cases to stand under, and
    for a financial company, which has no valuation. `cases`: the finished answer's own, as plain values; `values`: the owner's document."""
    if stored.financial or not all(isinstance(cases.get(name), dict) for name in CASES):
        return None
    given = () if values is None else engine.values_from_document(values)[0]
    try:
        found = ranges(stored, settings)
        return {"line": line(found, stored.ticker or "this company"),
                "outside": outside(found, cases, {(one.id, one.case, one.year) for one in given if one.year is not None})}
    except ArithmeticError:  # a figure no company has: the valuation stands, without this line
        return None
