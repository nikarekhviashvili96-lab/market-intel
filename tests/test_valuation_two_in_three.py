"""SPEC-0027 §4e, REQ-2736, REQ-2737 (AC-2738, AC-2739, AC-2740): the line "two in three" under Bear, Base and
Bull, and the sentence beside a number outside it. Every company is INVENTED; every expected figure is the specification's own or is worked
out beside its test. Through the one function the service calls."""
from __future__ import annotations

import dataclasses
import json
import re
from decimal import Decimal as D
from pathlib import Path
from typing import Any

import pytest

from ingest.valuation_inputs import alike, document, rules, settings
from tests import valuation_page_sample as sample

ROOT = Path(__file__).resolve().parent.parent
KNOWN = dataclasses.replace(sample.held(), groups={"MADE": settings.Group("Aerospace/Defense", True)})
FIRST = {"margins": "29 30 31 32 33 34", "rates": "6 8 10 12 14"}
SECOND = {"margins": "29 30 31 32 33 34", "rates": "-10 5 13.4 20 30"}  # the middle 13.4, the span 40: "10 and above, over 28 to 55"
ABOVE = "Above this range: at most about one in six such companies of all sizes did better."
BELOW = "Below this range: at most about one in six such companies of all sizes did worse."
ALONE = "Each holds alone, not for both together: both at once held for about one in two."


def made(margins: str, rates: str, start: str = "5000", **changes: Any) -> rules.Stored:
    """A company with these yearly margins, one more than the yearly growth rates, oldest first."""
    revenue = [D(start)]
    for rate in rates.split():
        revenue.append(revenue[-1] * (1 + D(rate) / 100))
    return sample._stored("MADE", " ".join(map(str, revenue)), margins, "2.1", **changes)


def asked(stored: rules.Stored, mine: dict[str, Any] | None = None) -> dict[str, Any]:
    return document.answer(sample.request(sample.asked_of(stored), mine or {}), KNOWN)


def line(stored: rules.Stored, mine: dict[str, Any] | None = None) -> str:
    return asked(stored, mine)["two_in_three"]["line"]


def beside(stored: rules.Stored, mine: dict[str, Any] | None = None) -> dict[str, dict[str, str]]:
    return asked(stored, mine)["two_in_three"]["outside"]


# ------------------------------------------------------------------------------------------------ the tables
def test_every_row_of_the_file_is_the_row_of_section_13_and_the_other_way_round() -> None:
    text = (ROOT / "docs" / "domain" / "companies-sources.md").read_text(encoding="utf-8")
    part = text[text.index("## 13. "):text.index("## What this file does not hold")]
    raw = json.loads(settings.FILE.read_text(encoding="utf-8"))["two_in_three"]
    assert raw["domain"] == "companies-sources" and raw["section"] == "13"

    def steady(row: dict[str, Any]) -> str:
        low, high = row["span_over"], row["span_to"]
        return f"at most {high}" if low is None else f"over {low}" if high is None else f"over {low} to {high}"

    def high(row: dict[str, Any]) -> str:
        low, top = row["middle_from"], row["middle_under"]
        return "below 0" if low is None else f"{low} and above" if top is None else f"{low} to under {top}"

    def point(one: str) -> str:
        return one if one == "0" else "+" + one if not one.startswith("-") else "\u2212" + one[1:]

    def points(row: dict[str, Any]) -> str:
        return "no line" if row["lower"] is None else f"{point(row['lower'])} / {point(row['upper'])}"

    ours = {"margin": [f"| {steady(r)} | {high(r)} | {points(r)} | {r['companies']} |" for r in raw["margin"]],
            "growth": [f"| {high(r)} | {steady(r)} | {points(r)} | {r['companies']} |" for r in raw["growth"]]}
    tables = {"margin": part[part.index("**Margin** ("):part.index("**Growth** (")], "growth": part[part.index("**Growth** ("):part.index("In both tables")]}
    for name, table in tables.items():
        theirs = [one.strip() for one in table.splitlines() if re.search(r"\| [0-9]+ \|$", one)]
        assert ours[name] == theirs, name
    assert (len(ours["margin"]), len(ours["growth"])) == (20, 16)


def test_a_file_with_a_gap_a_row_twice_or_half_a_pair_of_points_is_refused(tmp_path: Path) -> None:
    raw = json.loads(settings.FILE.read_text(encoding="utf-8"))
    for change in (lambda t: t["margin"].pop(3), lambda t: t["growth"].append(t["growth"][0]), lambda t: t["growth"][0].update(upper=None),
                   lambda t: t["margin"][1].update(lower=-4), lambda t: t.pop("section"), lambda t: t.pop("growth")):
        changed = json.loads(json.dumps(raw))
        change(changed["two_in_three"])
        (tmp_path / "settings.json").write_text(json.dumps(changed), encoding="utf-8")
        with pytest.raises(settings.SettingsError):
            settings.load(tmp_path / "settings.json")


def test_the_row_is_chosen_on_unrounded_figures() -> None:
    def row(rows: tuple[settings.AlikeRow, ...], span: str, middle: str) -> tuple[D | None, D | None]:
        found = [one for one in rows if one.holds(D(span), D(middle))]
        assert len(found) == 1
        return found[0].lower, found[0].upper

    margin, growth = KNOWN.alike_margin, KNOWN.alike_growth
    assert row(margin, "4.0", "5.0") == (D(-6), D(4)) and row(margin, "4.0001", "5") == (D(-9), D(5)) and row(margin, "4", "4.9999") == (D(-4), D(4))
    assert row(margin, "9", "20") == (D(-16), D(4)) and row(margin, "21", "-0.01") == (D(-9), D(16)) and row(margin, "21.01", "20") == (D(-47), D(5))
    assert row(margin, "4", "-1") == (None, None)
    assert row(growth, "15", "10") == (D(-13), D(2)) and row(growth, "15.01", "9.99") == (D(-8), D(4)) and row(growth, "55.01", "0") == (D(-9), D(14))


# ------------------------------------------------------------------------------------------------ the words (AC-2738)
def test_the_first_company_reads_exactly_the_words_of_the_specification() -> None:
    assert line(made(**FIRST)) == (
        "Of US companies of all sizes whose margins were about as steady and as high as MADE's, two in three had a margin between 22% and 35% "
        "five years later. Of those whose revenue had grown about as fast and as steadily, two in three grew between \u22123% and 12% a year over "
        "the next five years. " + ALONE)


def test_four_yearly_margins_give_neither_sentence() -> None:
    stored = made(margins="31 32 33 34", rates="10 12 14")
    assert line(stored) == "No comparison: too few companies like this one were counted."
    assert beside(stored, {"bull": {"margin": "90", "growth": "90"}}) == {"bear": {}, "base": {}, "bull": {}}
    # five years of revenue with their five margins have four growth rates: both sentences stand, growth around the mean of the two middle rates
    # (11: the limits -2 and 13)
    assert "two in three grew between \u22122% and 13% a year" in line(made(margins="30 31 32 33 34", rates="8 10 12 14"))


def test_a_middle_margin_below_minus_50_has_no_margin_sentence_and_growth_names_its_companies_itself() -> None:
    growth = ("Of US companies of all sizes whose revenue had grown about as fast and as steadily as MADE's, two in three grew between "
              "\u22123% and 12% a year over the next five years. No comparison for the margin: too few companies like this one were counted.")
    assert line(made(margins="-61 -62 -61 -60 -58 -40", rates=FIRST["rates"])) == growth
    # at -50 itself the company was counted: a span of 12 gives -50 - 9 and -50 + 16
    assert "two in three had a margin between \u221259% and \u221234% five years later" in line(made(margins="-61 -56 -52 -50 -46 -44", rates=FIRST["rates"]))
    # a loss in the middle and margins within 4 points: 37 companies were counted, and no line
    assert line(made(margins="-3 -3 -2 -2 -1 -1", rates=FIRST["rates"])) == growth


def test_a_loss_in_the_middle_has_its_own_beginning() -> None:
    assert line(made(margins="1 -9 -2 -5 -1 -14", rates=FIRST["rates"])).startswith(  # the middle -5, the span 13: -9 and +16
        "Of US companies of all sizes with a loss in the middle of five years, and margins about as unsteady as MADE's, two in three had a "
        "margin between \u221214% and 11% five years later. Of those whose revenue had grown about as fast and as steadily, ")


def test_a_gap_in_the_growth_rates_alone_leaves_the_margin_sentence_alone() -> None:
    found = {"margin": (D(22), D(35)), "growth": None, "loss": False, "cut": False}
    assert alike.line(found, "MADE") == (
        "Of US companies of all sizes whose margins were about as steady and as high as MADE's, two in three had a margin between 22% and 35% "
        "five years later. No comparison for the growth: too few companies like this one were counted.")


def test_a_growth_of_65_takes_its_limits_around_25_and_its_span_from_rates_held_within_minus_50_and_100() -> None:
    fast = made(margins=FIRST["margins"], rates="60 62 65 67 70")
    assert "two in three grew between 12% and 27% a year" in line(fast)  # a span of 10: 25 - 13 and 25 + 2
    # 300 is held at 100 and -60 at -50: the span is 150, "over 55"; the middle is 20: 20 - 30 and 20 + 0
    assert "two in three grew between \u221210% and 20% a year" in line(made(margins=FIRST["margins"], rates="-60 10 20 30 300"))
    # a rate of 110 is held at 100: the span is 47, not 57
    assert alike.span(tuple(alike.held(D(one), alike.HELD) for one in (53, 60, 70, 100, 110))) == 47


def test_a_shrinking_company_takes_its_limits_around_minus_5_and_its_row_by_the_span_of_its_own_rates() -> None:
    # the middle -10 is held at -5; the span is 35, "below 0, over 28 to 55": -5 - 2 and -5 + 17
    assert "two in three grew between \u22127% and 12% a year" in line(made(margins=FIRST["margins"], rates="-30 -20 -10 0 5"))


def test_a_company_with_a_stand_in_takes_row_and_limits_from_its_own_middle_and_without_five_years_has_no_range() -> None:
    boeing_like = made(margins="1 -9.8 -2.1 -5.3 -1.3 -14.2", rates="-18 3 8 18 -14")
    got = asked(boeing_like)
    assert got["weak"]["base"][0]["id"] == "margin"  # Base is a stand-in, 8.7% of the industry
    assert "two in three had a margin between \u221214% and 11% five years later" in got["two_in_three"]["line"]  # around -5.3: -14.3 and 10.7
    short = made(margins="5 6", rates="10")
    assert asked(short)["weak"]["base"] and line(short) == "No comparison: too few companies like this one were counted."


def test_a_company_under_50_million_has_no_range_and_a_financial_one_no_line_at_all() -> None:
    at = made(margins=FIRST["margins"], rates="0 0 0 0 0", start="50")
    assert "two in three had a margin" in line(at)
    assert line(made(margins=FIRST["margins"], rates="0 0 0 0 0", start="49.9")) == "No comparison: too few companies like this one were counted."
    assert asked(made(**FIRST, financial=True))["two_in_three"] is None
    assert document.answer({"document": 1}, KNOWN)["two_in_three"] is None


def test_a_limit_is_rounded_half_away_from_zero() -> None:
    assert [alike.whole(D(one)) for one in ("22.5", "-0.5", "-2.5", "34.49", "-0.4")] == [23, -1, -3, 34, 0]
    assert rules.shown(alike.whole(D("-0.4")), 0) == "0"


@pytest.mark.parametrize("mine", [{}, {"bull": {"margin": "36"}, "base": {"growth": "3"}}, {"bear": {"years": {"growth": {"2": "30"}}}}])
def test_no_value_no_case_and_no_suggestion_differs_with_and_without_the_line(mine: dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    with_it = asked(made(**FIRST), mine)
    monkeypatch.setattr(alike, "two_in_three", lambda *_: None)
    without = asked(made(**FIRST), mine)
    assert with_it.pop("two_in_three") and without.pop("two_in_three") is None
    assert with_it == without


# ------------------------------------------------------------------------------------------------ outside it (AC-2739)
def test_a_margin_of_36_is_above_35_is_inside_and_21_is_below() -> None:
    stored = made(**FIRST)
    assert beside(stored, {"bull": {"margin": "36"}})["bull"] == {"margin": ABOVE}
    assert beside(stored, {"bull": {"margin": "35"}})["bull"] == {} and beside(stored, {"bull": {"margin": "35.4"}})["bull"] == {}
    assert beside(stored, {"bear": {"margin": "21"}})["bear"] == {"margin": BELOW}
    assert beside(stored, {"bear": {"margin": "22"}})["bear"] == {}
    assert beside(stored, {"base": {"margin": "36"}}) == {"bear": {}, "base": {"margin": ABOVE}, "bull": {}}


def typed(driver: str, values: str, first: int = 1) -> dict[str, Any]:
    return {"years": {driver: {str(first + at): one for at, one in enumerate(values.split())}}}


def test_growth_typed_as_13_4_is_inside_and_as_13_5_outside_and_the_sentence_names_the_average() -> None:
    stored = made(**SECOND)
    assert "two in three grew between \u22129% and 13% a year" in line(stored)
    assert beside(stored, {"base": typed("growth", "13.4 13.4 13.4 13.4 13.4")})["base"] == {}
    assert beside(stored, {"base": typed("growth", "13.5 13.5 13.5 13.5 13.5")})["base"] == {
        "growth": "Over the first five years this is 13.5% a year on average. " + ABOVE}


def test_a_start_of_13_4_left_as_it_is_is_inside() -> None:
    assert beside(made(**SECOND), {"base": {"growth": "13.4"}})["base"] == {}  # 7.0% a year on average over its five years


def test_a_start_of_25_is_compared_as_the_average_of_its_five_years_11_5() -> None:
    """The specification's own numbers (§4b, AC-2739, AC-2740): 3 + 22 x 0.7^t."""
    got = asked(made(**FIRST), {"bull": {"growth": "25"}, "shared": {"growth_forever": "3"}})
    case = got["answer"]["cases"]["bull"]
    assert got["two_in_three"]["outside"]["bull"] == {} and case["growth_average"]["text"] == "11.5"  # the range ends at 12
    assert [one["growth"]["text"] for one in case["years"]] == ["18.4", "13.8", "10.5", "8.3", "6.7", "5.6", "4.8", "4.3", "3.9", "3.6"]
    start = D(5000) * D("1.06") * D("1.08") * D("1.10") * D("1.12") * D("1.14")
    assert [round(D(case["years"][at]["revenue"]["exact"]) / start, 2) for at in (4, 9)] == [D("1.72"), D("2.14")]
    above = asked(made(**FIRST), {"bull": {"growth": "28"}, "shared": {"growth_forever": "3"}})["two_in_three"]["outside"]["bull"]["growth"]
    assert above == "Over the first five years this is 12.6% a year on average. " + ABOVE  # 3 + 25 x 0.7^t, by hand


def test_typed_years_of_25_20_15_10_and_5_are_compared_as_14_8() -> None:
    assert beside(made(**FIRST), {"bear": typed("growth", "25 20 15 10 5")})["bear"]["growth"] == (
        "Over the first five years this is 14.8% a year on average. " + ABOVE)


def test_below_the_range_of_a_company_held_at_25_it_is_about_one_in_four() -> None:
    fast = made(margins=FIRST["margins"], rates="60 62 65 67 70")  # the limits 12 and 27
    assert beside(fast, {"bear": typed("growth", "11 11 11 11 11")})["bear"]["growth"] == (
        "Over the first five years this is 11.0% a year on average. Below this range: about one in four such companies of all sizes did worse.")
    assert beside(fast, {"bear": typed("growth", "28 28 28 28 28")})["bear"]["growth"].endswith(ABOVE)
    exactly = made(margins=FIRST["margins"], rates="21 23 25 27 29")  # 25 itself is not above 25
    assert beside(exactly, {"bear": typed("growth", "11 11 11 11 11")})["bear"]["growth"].endswith(BELOW)


def test_a_typed_margin_of_the_years_4_to_6_is_compared_as_their_average() -> None:
    stored = made(**FIRST)
    assert beside(stored, {"base": typed("margin", "40 40 40", first=4)})["base"] == {"margin": ABOVE}
    # year 4 typed alone: its own 46, and Base's 32 in years 5 and 6, is 36.7; with 40 it is 34.7, inside
    assert beside(stored, {"base": typed("margin", "46", first=4)})["base"] == {"margin": ABOVE}
    assert beside(stored, {"base": typed("margin", "40", first=4)})["base"] == {}
    assert beside(stored, {"base": typed("margin", "90", first=7)})["base"] == {}  # no year that was counted


def test_a_suggested_bear_or_bull_outside_says_so_and_a_suggested_base_never() -> None:
    # margins of 10 to 60: Bull, the second highest, is 48; the row "over 21, 20 and above" gives 30 - 47 and 30 + 5
    wide = made(margins="9 10 20 30 48 60", rates=FIRST["rates"])
    assert beside(wide) == {"bear": {}, "base": {}, "bull": {"margin": ABOVE}}
    # Base's margin is the industry's 8.65%, its own middle -25 gives up to -9: outside, and a suggested Base carries no sentence
    lost = made(margins="-20 -21 -25 -26 -24 -28", rates=FIRST["rates"])
    got = asked(lost)
    assert "between \u221231% and \u221216% five years later" in got["two_in_three"]["line"] and got["two_in_three"]["outside"]["base"] == {}
    assert got["two_in_three"]["outside"]["bull"] == {"margin": ABOVE}


def test_a_case_that_was_refused_carries_no_sentence() -> None:
    assert beside(made(**FIRST), {"bull": {"growth": "-100", "margin": "90"}})["bull"] == {}


def test_no_sentence_says_only() -> None:
    words = [value for name, value in vars(alike).items() if name.isupper() and isinstance(value, str) and " " in value]
    assert len(words) == 11 and not any(re.search(r"\bonly\b", one, re.I) for one in words)
