"""PLAN-0018 T2, the second part: the rules that make the valuation's inputs from stored figures (SPEC-0027 §4a, §4b, §4c, §4f, §4j,
§4l, §4m). Every company here is INVENTED unless a test says whose printed figures it holds; the real ten are in
tests/test_valuation_stored.py. Money in millions, rates in percent."""

from __future__ import annotations

import dataclasses
import datetime as dt
import json
import socket
from decimal import Decimal as D
from pathlib import Path

import pytest

from ingest.valuation_inputs import rules, settings
from ingest.valuation_inputs.rules import Stored, Year, inputs

ROOT = Path(__file__).resolve().parent.parent
HELD = settings.load()
CONFIRMED = dataclasses.replace(HELD, groups={**HELD.groups, "MADE": settings.Group("Aerospace/Defense", True)})
PROPOSED = dataclasses.replace(HELD, groups={**HELD.groups, "MADE": settings.Group("Aerospace/Defense", False)})  # an invented company, its group not confirmed
TODAY = dt.date(2026, 3, 2)


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


def years(revenues: list[str], margins: list[str] | None = None, capital: list[str] | None = None, **last: object) -> tuple[Year, ...]:
    """Consecutive fiscal years ending in 2025; operating income by the margin given (20% where none is)."""
    first, found = 2025 - len(revenues) + 1, []
    for at, revenue in enumerate(revenues):
        margin = D(margins[at]) if margins else D(20)
        found.append(Year(first + at, dt.date(first + at, 12, 31), D(revenue), D(revenue) * margin / 100,
                          net_operating_assets=D(capital[at]) if capital else D(revenue) / 2, tax_rate_used=D(25)))
    found[-1] = dataclasses.replace(found[-1], **last)
    return tuple(found)


STEADY = ["1000", "1100", "1210", "1331", "1464.1", "1610.51"]


def company(**changes: object) -> Stored:
    base = dict(ticker="MADE", years=years(STEADY), playbooks=("software",), filing="10-K of 2026-02-01", tax_reason="",
                interest_expense=D(20), borrowings=D(500), borrowings_opening=D(500), cash_and_investments=D(200), market_value=D(2000),
                minority_interests=D(50), net_income=D(200), cover_shares=D(100), cover_day=dt.date(2026, 1, 20), diluted_average=D(102),
                basic_average=D(100), newest_cover=D(100), newest_cover_day=dt.date(2026, 1, 20), price=D(20), price_day=dt.date(2026, 2, 27),
                risk_free=D("4.96"), risk_free_day=dt.date(2026, 2, 27), pension_deficit=D(10), today=TODAY)
    return Stored(**{**base, **changes})


def made(**changes: object) -> rules.Inputs:
    return inputs(company(**changes), CONFIRMED)


def value(found: rules.Inputs, id_: str, case: str = "all") -> D | None:
    suggestion = found.of(id_, case)
    return None if suggestion is None else suggestion.value


# ══ (1) the kind of company (§4a, AC-2704) ══════════════════════════════════════════════════════════════════════════
def test_a_financial_company_gets_no_method_and_no_input() -> None:
    found = made(financial=True)
    assert (found.kind.name, found.kind.recommended) == ("financial", None)
    assert "comes with the banks' method" in found.kind.sentence and found.suggestions == () and found.figures == {"financial": True}


def test_a_short_history_is_named_with_its_number_of_years() -> None:
    found = made(years=years(["1000", "1100"]))
    assert found.kind.name == "short history" and found.kind.recommended == rules.DCF and found.kind.warned
    assert found.kind.sentence.startswith("There are only 2 years of figures")
    assert found.warned("short_history") == [found.kind.sentence]


def test_a_loss_in_the_last_year_or_in_two_of_the_last_five_is_the_kind_losses() -> None:
    last = made(years=years(STEADY, ["20", "20", "20", "20", "20", "-1"]))
    two = made(years=years(STEADY, ["20", "-3", "20", "-2", "20", "20"]))
    one = made(years=years(STEADY, ["20", "20", "20", "-2", "20", "20"]))
    older = made(years=years(STEADY, ["-5", "-3", "20", "20", "20", "20"]))  # the sixth year back is not one of the last five
    assert [found.kind.name for found in (last, two, one, older)] == ["losses or a turn-round", "losses or a turn-round", "steady", "steady"]
    assert "below zero in 2 of the last 5 fiscal years (2021 \u221233, 2023 \u221227)" in two.kind.reasons[0]
    assert "the last fiscal year is one of them" in last.kind.reasons[0]


def test_the_order_of_the_kinds_the_first_rule_that_holds_wins() -> None:
    both = made(years=years(STEADY, ["20", "20", "20", "20", "20", "-1"]), playbooks=("retail", "software"))
    short = made(years=years(["1000", "1100"], ["-5", "-5"]), playbooks=("retail", "software"))
    assert (both.kind.name, short.kind.name) == ("losses or a turn-round", "short history")
    assert made(playbooks=("retail", "software")).kind.name == "several very different businesses"
    assert made(playbooks=("retail", "software")).kind.reasons == ("stage 1 gave it two playbooks: retail and software",)
    assert made().kind.name == "steady" and made().kind.sentence.startswith("Its value comes from the cash its operations produce")


# ══ (2) year 0 and a gain on disposals inside operating income (§4b; example f) ═════════════════════════════════════
def boeing_like() -> Stored:
    """Boeing's printed 2025: revenue 89,463, operating income 4,281, of which 9,672 is "Gain on dispositions, net"."""
    found = list(years(["58000", "62000", "66608", "77794", "66517", "89463"]))
    incomes = ["-12767", "-2902", "-3547", "-773", "-10707", "4281"]
    found = [dataclasses.replace(year, operating_income=D(income)) for year, income in zip(found, incomes, strict=True)]
    found[-1] = dataclasses.replace(found[-1], disposal_gain=D(9672), disposal_gains_inside=D(9672))
    return company(years=tuple(found), interest_expense=D(2771), borrowings=D(54000), borrowings_opening=D(53864))


def test_boeing_2025_is_valued_without_the_gain_of_9672_in_all_five_places() -> None:
    found = inputs(boeing_like(), CONFIRMED)
    assert found.year0["operating_income_reported"] == D(4281) and found.year0["operating_income_used"] == D(-5391)
    with rules.exact():
        margin = D(-5391) / D(89463) * 100
    assert found.figures["operating_margin"] == margin and rules.percent(margin, 2) == "\u22126.03%"  # the margin of year 0
    assert found.drivers["margin"].values[-1] == margin  # the series of yearly margins
    assert found.kind.name == "losses or a turn-round" and "2025 \u22125,391" in found.kind.reasons[0]  # the kind test
    assert found.cost_of_capital.cover is None and found.cost_of_capital.rating is None  # the interest cover: a loss, so no rating
    assert found.warned("gain_inside") == ["Operating income of 2025 holds a gain of 9,672 million dollars on disposals; the valuation uses \u22125,391 million dollars without it."]
    reported = inputs(dataclasses.replace(boeing_like(), years=(*boeing_like().years[:-1], dataclasses.replace(boeing_like().years[-1], disposal_gains_inside=D(0)))), CONFIRMED)
    assert reported.year0["return_on_capital_median"] != found.year0["return_on_capital_median"]  # the return on invested capital


def test_example_f_a_gain_of_50_inside_makes_the_margin_15_not_20() -> None:
    inside = made(years=years(["900", "1000"] * 3, operating_income=D(200), disposal_gain=D(50), disposal_gains_inside=D(50)))
    assert inside.figures["operating_margin"] == D(15) and inside.year0["operating_income_reported"] == D(200)
    assert "holds a gain of 50 million dollars on disposals; the valuation uses 150 million dollars without it" in inside.warned("gain_inside")[0]


def test_a_gain_outside_operating_income_changes_nothing_and_says_what_the_sum_cannot_see() -> None:
    outside = made(years=years(["900", "1000"] * 3, operating_income=D(200), disposal_gain=D(50), disposal_gains_inside=D(0)))
    assert outside.figures["operating_margin"] == D(20) and outside.warned("gain_inside") == []
    assert "an amount netted inside one of those costs would not be seen" in outside.warned("gain_outside")[0]


def test_a_gain_that_cannot_be_placed_leaves_the_reported_figure_and_is_named() -> None:
    untold = made(years=years(["900", "1000"] * 3, operating_income=D(200), disposal_gain=D(50), disposal_gains_inside=None))
    assert untold.figures["operating_margin"] == D(20)
    assert "may hold a gain or loss of 50 million dollars on disposals" in untold.warned("gain_untold")[0]


def test_a_loss_on_disposals_inside_is_taken_out_too() -> None:
    loss = made(years=years(["900", "1000"] * 3, operating_income=D(200), disposal_gain=D(-30), disposal_gains_inside=D(-30)))
    assert loss.figures["operating_margin"] == D(23) and "holds a loss of 30 million dollars on disposals; the valuation uses 230" in loss.warned("gain_inside")[0]


def test_year_0_missing_figures_are_named_never_filled() -> None:
    found = made(years=years(STEADY, revenue=None, net_operating_assets=None))
    assert "revenue of year 0 is missing" in found.missing and any(line.startswith("invested capital of year 0 is missing") for line in found.missing)
    assert found.figures["revenue"] is None and found.figures["invested_capital"] is None


# ══ (3) Bear, Base and Bull by the number of values (§4b, §4e, AC-2706) ═════════════════════════════════════════════
def test_five_four_three_and_two_values() -> None:
    assert rules.by_number((D(5), D(1), D(4), D(2), D(3)))[2] == {"bear": D(2), "base": D(3), "bull": D(4)}
    assert rules.by_number((D(4), D(1), D(7), D(2)))[2] == {"bear": D(1), "base": D(3), "bull": D(7)}  # the mean of 2 and 4
    assert rules.by_number((D(3), D(1), D(2)))[2] == {"bear": D(1), "base": D(2), "bull": D(3)}
    assert rules.by_number((D(3), D(1)))[2] == {"bear": None, "base": None, "bull": None}
    assert rules.by_number((D(9), D(5), D(1), D(4), D(2), D(3)))[2]["base"] == D(3)  # the newest five only


def with_growth(*rates: str) -> rules.Inputs:
    revenue, found = D(1000), ["1000"]
    for rate in rates:
        revenue = revenue * (1 + D(rate) / 100)
        found.append(str(revenue))
    return made(years=years(found))


def test_five_growth_rates_take_six_years_and_say_which_row_was_used() -> None:
    found = with_growth("5", "1", "4", "2", "3")
    assert [round(value(found, "growth", case), 9) for case in ("bear", "base", "bull")] == [D(2), D(3), D(4)]
    assert found.drivers["growth"].years == (2021, 2022, 2023, 2024, 2025) and found.warned("few_values") == []
    assert found.of("growth", "bear").why == "The second lowest of this company's own 5 yearly growth rates (2021 5.0%, 2022 1.0%, 2023 4.0%, 2024 2.0%, 2025 3.0%)."
    assert found.of("growth", "base").why.startswith("The middle of") and found.of("growth", "bull").why.startswith("The second highest of")


def test_four_growth_rates_lowest_mean_of_the_two_middle_highest_with_the_warning() -> None:
    found = with_growth("4", "1", "7", "2")
    assert [round(value(found, "growth", case), 9) for case in ("bear", "base", "bull")] == [D(1), D(3), D(7)]
    assert found.warned("few_values")[0].startswith("Revenue growth rests on four values: the lowest, the mean of the two middle values, the highest (2022 4.0%")


def test_three_values_and_two() -> None:
    three, two = with_growth("3", "1", "2"), with_growth("3", "1")
    assert [round(value(three, "growth", case), 9) for case in ("bear", "base", "bull")] == [D(1), D(2), D(3)]
    # two values are no rule: the industry's growth stands in, with half the distance of the two on either side (tests/test_valuation_suggestions.py)
    assert [value(two, "growth", case) for case in ("bear", "base", "bull")] == [D("10.10"), D("11.10"), D("12.10")] and two.drivers["growth"].stand_in == "industry"
    assert not any(line.startswith("revenue growth is missing") for line in two.missing)
    # the warning says what is in the field: not "the owner sets the slider" where a figure stands in
    assert two.warned("few_values")[0] == ("Revenue growth: this company's own 2 yearly values (2024 3.0%, 2025 1.0%) give no rule value, which needs three, "
                                           "so the figure of its industry stands in.")
    bare = dataclasses.replace(CONFIRMED, growth={}, market={})  # truly nothing stands in: the old sentence
    assert inputs(company(years=years(["1000", "1030", "1040.3"])), bare).warned("few_values")[0].startswith(
        "Revenue growth rests on 2 values: the rule gives none, and the owner sets the slider (2024 3.0%, 2025 1.0%)")
    none = inputs(company(years=years(["1000", "1030", "1040.3"]), ticker="NONE"), HELD).warned("few_values")
    assert none[0].endswith("so the figure of the market stands in.") and none[1].startswith("The operating margin rests on three values")
    short = made(years=years(STEADY[-2:]))  # one growth rate, two margins, one value of sales to capital: all three say so
    assert [line.split(":")[0] for line in short.warned("few_values")] == ["Revenue growth", "The operating margin", "Sales to capital"]
    assert all("the owner sets the slider" not in line and "so the figure of its industry stands in" in line for line in short.warned("few_values"))
    assert short.warned("few_values")[0].startswith("Revenue growth: this company's own 1 yearly value (2025 10.0%) gives no rule value")
    assert short.warned("few_values")[2].endswith("so the figure of its industry stands in; no balance sheet is stored before fiscal 2024.")


def test_a_growth_outside_the_limits_is_held_and_the_history_s_own_value_named() -> None:
    found = with_growth("30", "8", "9", "-9", "40")  # sorted: -9, 8, 9, 30, 40
    assert [round(value(found, "growth", case), 9) for case in ("bear", "base", "bull")] == [D(8), D(9), D(25)]
    assert found.warned("held_at_limit") == ["Revenue growth of Bull is held at the rule's limit of 25.0%; the history's own value is 30.0%."]
    assert found.of("growth", "bull").why.endswith(", held at the rule's limit of 25.0%.")
    low = with_growth("-30", "-8", "-9", "9", "-40")
    assert round(value(low, "growth", "bear"), 9) == D(-5) and "the history's own value is \u221230.0%" in low.warned("held_at_limit")[0]


def test_nvidia_s_five_rates_put_all_three_at_one_limit_with_one_warning() -> None:
    found = with_growth("0.2", "125.9", "114.2", "61.4", "65.5")
    assert [value(found, "growth", case) for case in ("bear", "base", "bull")] == [D(25)] * 3
    assert found.warned("same_limit") == ["Bear, Base and Bull all stand at the rule's limit of 25.0%: the three scenarios do not differ in growth."]
    assert len(found.warned("held_at_limit")) == 3
    assert with_growth("5", "1", "4", "2", "3").warned("same_limit") == []


def test_the_margin_target_follows_the_table_and_is_not_held_at_a_limit() -> None:
    found = made(years=years(STEADY, ["0", "50", "10", "40", "20", "30"]))  # the newest five: 50, 10, 40, 20, 30
    assert [value(found, "margin", case) for case in ("bear", "base", "bull")] == [D(20), D(30), D(40)]
    assert found.of("margin", "base").why == "The middle of this company's own 5 yearly operating margins (2021 50.0%, 2022 10.0%, 2023 40.0%, 2024 20.0%, 2025 30.0%)."


def test_a_base_margin_of_zero_or_below_takes_the_industry_s_margin_marked() -> None:
    found = made(years=years(STEADY, ["-9", "-8", "-1", "-7", "3", "-2"]))
    # its own would be -7, -2 and -1: a Bull below the Base. Bear and Bull stand as far from the stand-in as its own lie from their middle (5 and 1 points),
    # the Bear held at half of the stand-in
    assert found.drivers["margin"].used == {"bear": D("4.325"), "base": D("8.65"), "bull": D("9.65")} and found.drivers["margin"].stand_in == "industry"
    assert [value(found, "margin", case) for case in ("bear", "base", "bull")] == [D("4.325"), D("8.65"), D("9.65")]
    assert found.warned("margin_no_bear_bull") == [] and {one.weak for one in found.suggestions if one.id == "margin"} == {rules.WEAK_INDUSTRY}
    assert found.warned("margin_not_own")[0].startswith("The margin target is not from this company's own history: its own Base would be \u22122.0%; "
                                                        "the operating margin before tax of Aerospace/Defense, 79 companies, January 2026, 8.65%, stands in.")
    assert found.of("margin", "base").why == "This company's own margins give no target; this is the operating margin of Aerospace/Defense, 79 companies, January 2026."
    assert "margin.html" in found.of("margin", "base").source


def test_without_a_confirmed_group_a_margin_below_zero_takes_the_market_s_margin_marked() -> None:
    found = inputs(company(years=years(STEADY, ["-9", "-8", "-1", "-7", "3", "-2"])), PROPOSED)
    assert value(found, "margin", "base") == D("13.14") and found.drivers["margin"].stand_in == "market"
    assert {one.weak for one in found.suggestions if one.id == "margin"} == {rules.WEAK_MARKET}
    assert not any(line.startswith("the operating margin reached") for line in found.missing)


def test_sales_to_capital_is_revenue_on_the_average_capital_the_same_in_all_three() -> None:
    found = made(years=years(STEADY, capital=["500", "500", "600", "700", "700", "900"]))
    with rules.exact():
        expected = sorted([D(1100) / 500, D(1210) / 550, D(1331) / 650, D("1464.1") / 700, D("1610.51") / 800])[2]
    assert [value(found, "sales_to_capital", case) for case in ("bear", "base", "bull")] == [expected] * 3
    assert found.of("sales_to_capital", "base").why.startswith("The middle of 5 years of revenue for each dollar of capital in the business (2021 2.20")


def test_sales_to_capital_not_above_zero_takes_the_industry_s_the_same_in_all_three() -> None:
    for capital in (["-500"] * 6,):
        found = made(years=years(STEADY, capital=capital))
        assert [value(found, "sales_to_capital", case) for case in ("bear", "base", "bull")] == [D("2.74")] * 3
        assert found.warned("no_sales_to_capital")[0].startswith("Sales to capital cannot be read from this company's history (")
        assert found.warned("no_sales_to_capital")[0].endswith("the figure of its industry stands in.")
        assert not any(line.startswith("sales to capital is missing") for line in found.missing)
        assert found.year0["sales_to_capital_values"] is None  # no median of its own that the rule takes


# ══ (4) the tax rate of year 1 (§4b: stage 1's tax_rate_used, no new rule) ══════════════════════════════════════════
def test_the_tax_rate_of_year_1_is_stage_1_s_with_its_own_reason_and_ends_at_the_statutory_rate() -> None:
    reason = "US statutory tax rate of 21% used, because the year's own rate is moved by more than five points by a one-off item: gain on the sale of a business"
    found = made(years=years(STEADY, tax_rate_used=D(21)), tax_reason=reason)
    assert value(found, "tax_start") == D(21) and found.of("tax_start").why == f"This year's rate of tax on profit ({reason})."
    assert value(found, "tax_end") == D(21) and value(found, "tax_capital") == D(21) and "govinfo.gov" in found.of("tax_end").source
    own = made(years=years(STEADY, tax_rate_used=D("17.4")))
    assert value(own, "tax_start") == D("17.4") and "the year's own rate" in own.of("tax_start").why
    # the source in plain words: no name of a stored measure, no "stage 1"
    assert own.of("tax_start").source == "the company's own rate of fiscal 2025; 10-K of 2026-02-01"
    assert found.of("tax_start").source == ("the statutory rate, because the year's own rate is moved by more than five points by a one-off item: "
                                            "gain on the sale of a business; 10-K of 2026-02-01")
    none = made(years=years(STEADY, tax_rate_used=None))
    assert not any("tax_rate_used" in line or "stage 1" in line for line in none.missing)
    assert value(none, "tax_start") == D(21) and none.of("tax_start").weak == rules.WEAK_STATUTORY and not any("tax rate" in line for line in none.missing)


# ══ (5) the cost of capital (§4c, AC-2707) ══════════════════════════════════════════════════════════════════════════
def by_hand() -> rules.Inputs:
    """§4c's example: r_f 4.50%, ERP 4.60%, beta without debt 0.90, D / E 0.25, spread 0.89% (a cover between 3 and 4.25)."""
    held = dataclasses.replace(CONFIRMED, premium=dataclasses.replace(CONFIRMED.premium, value=D("4.60"), solved_against=D("4.50")),
                               betas={**CONFIRMED.betas, "Aerospace/Defense": settings.GroupRow("Aerospace/Defense", 79, D("0.90"))})
    return inputs(company(risk_free=D("4.50"), borrowings=D(500), market_value=D(2000), interest_expense=D("80.5255")), held)


def test_the_hand_example_of_the_cost_of_capital() -> None:
    capital = by_hand().cost_of_capital
    assert (round(capital.cover, 4), capital.rating, capital.spread) == (D(4), "A3/A-", D("0.89"))
    assert round(capital.beta, 4) == D("1.0778") and round(capital.cost_of_equity, 2) == D("9.46") and capital.cost_of_debt == D("5.39")
    assert capital.debt_weight == D(20) and round(capital.wacc, 2) == D("8.42")
    assert value(by_hand(), "debt_weight") == D(20) and value(by_hand(), "debt_spread") == D("0.89")
    assert by_hand().of("debt_spread").why == "Interest cover of 4.00 gives a rating of A3/A- in the table of January 2026."


def test_every_part_has_its_source_the_date_of_the_figure_and_the_day_read() -> None:
    found = made()
    for id_, address in (("equity_premium", "home.htm"), ("beta_unlevered", "Betas.html"), ("debt_spread", "ratings.html"), ("tax_capital", "govinfo.gov")):
        assert address in found.of(id_).source and ", read Dec " in found.of(id_).source and ", 2026" in found.of(id_).source and found.of(id_).date, id_
    assert found.of("risk_free").source == "Source: U.S. Treasury via Federal Reserve H.15" and found.of("risk_free").date == "2026-02-27"
    assert found.of("equity_premium").why == "The premium implied by US share prices on Dec 1, 2026, solved against a Treasury rate of 4.96% (Damodaran)."
    assert found.of("beta_unlevered").why.startswith("The average of 79 companies in Aerospace/Defense, their debt taken out, January 2026")


def test_the_rows_of_the_spread_table() -> None:
    for cover, rating in (("8.51", "Aaa/AAA"), ("2.75", "Baa2/BBB"), ("0.21", "C2/C"), ("0.01", "D2/D"), ("-3", "D2/D")):
        assert HELD.spread_of(D(cover)).rating == rating, cover
    assert (HELD.floor.rating, HELD.floor.spread) == ("Baa2/BBB", D("1.11"))


@pytest.mark.parametrize("bound, at, below", [
    ("8.5", "Aaa/AAA", "Aa2/AA"), ("6.5", "Aa2/AA", "A1/A+"), ("5.5", "A1/A+", "A2/A"), ("4.25", "A2/A", "A3/A-"), ("3", "A3/A-", "Baa2/BBB"),
    ("2.5", "Baa2/BBB", "Ba1/BB+"), ("2.25", "Ba1/BB+", "Ba2/BB"), ("2", "Ba2/BB", "B1/B+"), ("1.75", "B1/B+", "B2/B"), ("1.5", "B2/B", "B3/B-"),
    ("1.25", "B3/B-", "Caa/CCC"), ("0.8", "Caa/CCC", "Ca2/CC"), ("0.65", "Ca2/CC", "C2/C"), ("0.2", "C2/C", "D2/D")])
def test_a_cover_exactly_at_a_bound_takes_the_row_that_starts_there_as_the_source_table_ends_the_row_below_just_under_it(bound: str, at: str, below: str) -> None:
    """The page prints each row from its lower bound to just under the next one (6.5 to 8.499999): the bound itself is the upper row's."""
    assert HELD.spread_of(D(bound)).rating == at and HELD.spread_of(D(bound) - D("0.000001")).rating == below


def test_a_proposed_group_is_refused_and_the_market_s_beta_stands_in_marked() -> None:
    refused = PROPOSED.group_of("MADE")
    assert isinstance(refused, settings.Refused) and refused.reason == "the industry group Aerospace/Defense is proposed for MADE and not confirmed by the owner"
    found = inputs(company(), PROPOSED)
    # never the proposed group's own beta (0.87): the market's, and it says so
    assert value(found, "beta_unlevered") == D("0.90") and found.cost_of_capital.wacc is not None and not found.preliminary
    assert found.of("beta_unlevered").weak == rules.WEAK_NO_INDUSTRY
    assert found.of("beta_unlevered").why.startswith("The industry group Aerospace/Defense is proposed for MADE and not confirmed by the owner; this is the average of 4822 companies")
    assert isinstance(HELD.group_of("NONE"), settings.Refused) and value(inputs(company(ticker="NONE"), HELD), "beta_unlevered") == D("0.90")
    assert inputs(company(ticker="NONE"), HELD).of("beta_unlevered").why.startswith("No industry group is named for NONE; ")
    assert made().of("beta_unlevered").weak == ""


def test_the_ten_groups_are_the_owner_s_of_30_december_amazon_as_software() -> None:
    raw = json.loads(settings.FILE.read_text(encoding="utf-8"))["groups"]
    assert {ticker: HELD.group_of(ticker).group for ticker in raw} == {
        "MSFT": "Software (System & Application)", "WMT": "Retail (General)", "BA": "Aerospace/Defense", "AAPL": "Computers/Peripherals",
        "GOOGL": "Software (Entertainment)", "AMZN": "Software (System & Application)", "META": "Software (Entertainment)", "NVDA": "Semiconductor",
        "TSLA": "Auto & Truck", "PG": "Household Products"}
    assert all(row["confirmed"] is True and row["by"] == "owner" and row["confirmed_on"] == "2026-12-30" for row in raw.values())
    sources = (ROOT / "docs" / "domain" / "companies-sources.md").read_text(encoding="utf-8")
    for ticker, row in raw.items():
        assert f"| {ticker} | {row['group']} | {HELD.betas[row['group']].value} |" in sources, ticker


def test_amazon_s_second_group_is_words_beside_the_beta_and_never_a_number_in_a_calculation() -> None:
    amazon = inputs(company(ticker="AMZN"), HELD)
    assert value(amazon, "beta_unlevered") == D("1.25") and amazon.cost_of_capital.group == "Software (System & Application)" and not amazon.preliminary
    assert amazon.of("beta_unlevered").why == (
        "The average of 309 companies in Software (System & Application), their debt taken out, January 2026; one company's own measurement is noisy. "
        "It is two businesses, a retailer and a cloud; the group is that of the cloud, because the cloud earns much of its profit. "
        "For comparison, the beta without debt of Retail (General) is 0.78 (23 companies).")
    moved = dataclasses.replace(HELD, betas={**HELD.betas, "Retail (General)": settings.GroupRow("Retail (General)", 23, D("9.99"))})
    other = inputs(company(ticker="AMZN"), moved)
    assert "Retail (General) is 9.99" in other.of("beta_unlevered").why
    assert [(s.id, s.case, s.value) for s in other.suggestions] == [(s.id, s.case, s.value) for s in amazon.suggestions]
    assert other.cost_of_capital == amazon.cost_of_capital and other.figures == amazon.figures
    assert "For comparison" not in inputs(company(ticker="MSFT"), HELD).of("beta_unlevered").why


def test_a_proposed_group_used_for_our_own_eyes_marks_the_result_preliminary() -> None:
    found = inputs(company(), PROPOSED, use_proposed_groups=True)
    assert value(found, "beta_unlevered") == D("0.87") and found.preliminary
    assert found.warned("preliminary")[0].startswith("PRELIMINARY: the industry group Aerospace/Defense is a proposal, not confirmed by the owner")
    assert made().warned("preliminary") == [] and not made().preliminary


def test_a_loss_with_cheap_old_debt_takes_the_risk_free_rate_plus_the_bbb_spread_and_says_so() -> None:
    loss = years(STEADY, ["20", "20", "20", "20", "20", "-5"])
    cheap = made(years=loss, interest_expense=D(10), borrowings=D(500), borrowings_opening=D(500))  # an effective rate of 2.00%, below 4.96%
    assert value(cheap, "debt_spread") == D("1.11") and cheap.cost_of_capital.cost_of_debt == D("6.07") and cheap.cost_of_capital.rating is None
    assert cheap.warned("debt_stand_in") == ["The synthetic rating is not used: operating income is negative. The cost of debt is the risk-free rate plus the spread "
                                             "of Baa2/BBB, 6.07%, which is the higher of the two (its effective rate is 2.00%)."]
    dear = made(years=loss, interest_expense=D(40), borrowings=D(500), borrowings_opening=D(300))  # 40 / 400 = 10.00%
    assert dear.cost_of_capital.cost_of_debt == D(10) and value(dear, "debt_spread") == D("5.04")
    assert "its effective rate of 10.00% (interest expense on average borrowings), which is the higher of the two" in dear.warned("debt_stand_in")[0]


def test_borrowings_without_an_interest_line_and_no_borrowings_at_all() -> None:
    no_line = made(interest_expense=None)
    assert value(no_line, "debt_spread") == D("1.11") and "no stored interest expense" in no_line.warned("debt_stand_in")[0]
    none = made(borrowings=D(0), borrowings_opening=D(0), interest_expense=None)
    assert value(none, "debt_weight") == D(0) and value(none, "debt_spread") is None and none.warned("debt_stand_in") == []
    assert none.cost_of_capital.wacc == none.cost_of_capital.cost_of_equity and none.cost_of_capital.spread_from.startswith("no borrowings")


def test_a_company_without_borrowings_sends_a_debt_weight_of_nought_and_a_debt_of_nought_and_needs_no_spread() -> None:
    none = made(borrowings=D(0), borrowings_opening=D(0), interest_expense=None)
    sent = {row["id"]: row["value"] for row in none.request()["values"] if row["case"] == "all"}
    assert sent["debt_weight"] == 0 and sent["debt"] == 0 and "debt_spread" not in sent
    assert not any("spread" in line or "borrowings" in line for line in none.missing)
    unpriced = made(borrowings=D(0), borrowings_opening=D(0), interest_expense=None, market_value=None, price=None, diluted_average=None)
    assert value(unpriced, "debt_weight") == D(0)  # nought of anything is nought: the weight does not wait for the market value
    assert "No borrowings" in unpriced.of("debt_weight").why and value(made(market_value=None, price=None, diluted_average=None), "debt_weight") is None


def test_an_interest_expense_stored_as_nought_or_below_is_said_as_it_is() -> None:
    nought, below, absent = made(interest_expense=D(0)), made(interest_expense=D(-5)), made(interest_expense=None)
    assert "an interest expense of 0 million dollars is stored" in nought.warned("debt_stand_in")[0] and "no stored interest expense" not in nought.warned("debt_stand_in")[0]
    assert "an interest expense of \u22125 million dollars is stored" in below.warned("debt_stand_in")[0]
    assert "no stored interest expense" in absent.warned("debt_stand_in")[0]
    assert nought.of("debt_spread").why.startswith("An interest expense of 0 million dollars is stored, which gives no cover;") and absent.of("debt_spread").why.startswith("No interest expense is stored;")
    assert [value(found, "debt_spread") for found in (nought, below, absent)] == [D("1.11")] * 3


def test_no_risk_free_rate_is_named_and_gives_no_cost_of_capital() -> None:
    found = made(risk_free=None, risk_free_day=None)
    assert "the risk-free rate is missing" in found.missing and value(found, "risk_free") is None and found.cost_of_capital.wacc is None


def test_an_empty_market_value_takes_the_diluted_average_times_the_close_with_the_warning() -> None:
    found = made(market_value=None)
    assert found.cost_of_capital.equity == D(102) * 20
    assert "the share count is an average of the period, not the count of a day" in found.warned("average_count")[0]
    nothing = made(market_value=None, diluted_average=None)
    assert any(line.startswith("the market value of the shares is missing") for line in nothing.missing) and value(nothing, "debt_weight") is None


# ══ (6) the bridge (§4f; the review's rules of 2026-12-30: one asset in one place) ══════════════════════════════════
def invested(noa: str, **amounts: object) -> tuple[Year, ...]:
    found = years(STEADY)
    return tuple(dataclasses.replace(year, net_operating_assets=D(noa), **amounts) for year in found)


def step3(found: rules.Inputs) -> D | None:
    return next(line.amount for line in found.bridge if line.step == 3)


def one_asset_in_one_place(found: rules.Inputs, noa: str) -> bool:
    """What the bridge adds has left invested capital, and what it leaves out has stayed in it."""
    return found.figures["invested_capital"] + (step3(found) or 0) == D(noa)


def test_equity_method_income_proven_outside_adds_the_whole_line() -> None:
    found = made(years=invested("3000", long_term_investments=D(1048), equity_method_investments=D(997)), equity_method_income_inside=D(0))
    assert step3(found) == D(1048) and found.warned("equity_method_left_out") == [] and one_asset_in_one_place(found, "3000")
    # The sum proves that no line inside is theirs, never that nothing is netted in a cost: said as a warning, as for a gain.
    assert found.warned("equity_method_outside") == [
        "Equity-method investments of 997 million dollars are added with the long-term investments: their income is no line of operating income in the filing's own sum; "
        "an amount netted inside one of those costs would not be seen."]
    assert not any("proven" in x.words for x in found.bridge)
    assert value(found, "long_term_investments") == D(1048) and found.figures["invested_capital"] == D(1952)


def test_equity_method_income_inside_adds_the_line_less_that_amount_boeing_51() -> None:
    found = made(years=invested("3000", long_term_investments=D(1048), equity_method_investments=D(997)), equity_method_income_inside=D(33))
    assert step3(found) == D(51) and found.figures["invested_capital"] == D(2949) and one_asset_in_one_place(found, "3000")
    assert found.warned("equity_method_left_out") == [
        "Long-term investments of 1,048 million dollars are added without the equity-method investments of 997 million dollars: its income stands inside operating income, so that amount "
        "stays in the capital of the operations and 51 million dollars is added, until a way proves the income outside."]


def test_where_it_cannot_be_told_the_amount_is_left_out_too_microsoft_12000_of_36348() -> None:
    found = made(years=invested("90000", long_term_investments=D(36348), equity_method_investments=D(12000)), equity_method_income_inside=None)
    assert step3(found) == D(24348) and one_asset_in_one_place(found, "90000")
    assert "added without the equity-method investments of 12,000 million dollars: whether its income stands inside operating income cannot be told" in found.warned("equity_method_left_out")[0]


def test_a_line_with_no_equity_method_amount_is_added_whole() -> None:
    found = made(years=invested("3000", long_term_investments=D(800)))
    assert step3(found) == D(800) and found.warned("equity_method_left_out") == [] and one_asset_in_one_place(found, "3000")


def test_unlisted_shares_are_a_part_of_the_line_and_never_added_to_it_nvidia() -> None:
    found = made(years=invested("90000", long_term_investments=D(22251), unlisted_equity_investments=D(22251)))
    assert step3(found) == D(22251) and one_asset_in_one_place(found, "90000")


def test_with_the_line_empty_unlisted_shares_count_and_the_equity_method_amount_follows_its_rule_meta_and_amazon() -> None:
    meta = made(years=invested("90000", unlisted_equity_investments=D(20076), equity_method_investments=D(7448)), equity_method_income_inside=None)
    assert step3(meta) == D(20076) and one_asset_in_one_place(meta, "90000")
    assert "Equity-method investments of 7,448 million dollars are left out and stay in the capital of the operations" in meta.warned("investments_from_parts")[0]
    outside = made(years=invested("90000", unlisted_equity_investments=D(16200), equity_method_investments=D(659)), equity_method_income_inside=D(0))
    assert step3(outside) == D(16859) and one_asset_in_one_place(outside, "90000") and "left out" not in outside.warned("investments_from_parts")[0]
    assert len(outside.warned("equity_method_outside")) == 1 and meta.warned("equity_method_outside") == []


def test_no_line_at_all_is_counted_as_nothing_with_the_warning_and_stays_in_capital() -> None:
    found = made(years=invested("3000"))
    assert step3(found) is None and value(found, "long_term_investments") is None and found.figures["invested_capital"] == D(3000)
    assert found.warned("investments_not_counted")[0].startswith("long-term investments are not counted")
    beside = made(years=invested("3000", equity_method_investments=D(40)))
    assert step3(beside) is None and "equity-method investments of 40 million dollars are stored beside it and are left in the capital" in beside.warned("investments_not_counted")[0]


def test_a_line_taken_from_a_name_of_one_kind_says_so() -> None:
    note = "long-term investments are taken from a name of one kind of them; investments of another kind are not in it"
    assert made(years=invested("3000", long_term_investments=D(800)), long_term_investments_note=note).warned("investments_stand_in") == [note]


def test_the_pension_deficit_is_taken_off_a_surplus_is_named_and_not_added() -> None:
    found = made(pension_deficit=D(2940), pension_surplus=D(6205), pension_deficit_current=D(130))  # Procter & Gamble's printed amounts
    assert value(found, "pension_deficit") == D(3070)  # the part due within a year is on the balance sheet too (SPEC-0027 §4f step 6)
    assert "2,940 million dollars after a year and 130 million dollars due within a year" in found.of("pension_deficit").why
    assert found.warned("pension_surplus") == ["Pension plans with more than they owe show a surplus of 6,205 million dollars: it is named here and not added."]
    assert found.warned("pension_current") == []
    assert value(made(pension_deficit=None, pension_deficit_current=D(130)), "pension_deficit") == D(130)
    assert made(pension_deficit=D(2940)).of("pension_deficit").why.startswith("Pension and other retirement deficits in the balance sheet of")
    assert not any(D(6205) == suggestion.value for suggestion in found.suggestions)
    none = made(pension_deficit=None)
    assert value(none, "pension_deficit") is None and none.warned("pension_not_counted")[0].startswith("pension and other retirement deficits are not taken off")
    one = made(pension_deficit_note="only the pension line is named in this filing")
    assert one.warned("pension_stand_in") == ["only the pension line is named in this filing"]


def test_the_other_lines_of_the_bridge_and_operating_leases_shown_not_taken_off() -> None:
    found = made(operating_lease_liabilities=D(77), preferred_shares=D(30), preferred_source="read from the annual report's own data file")
    assert [(line.step, line.id, line.sign, line.amount) for line in found.bridge] == [
        (2, "cash", "+", D(200)), (3, "long_term_investments", "+", None), (4, "debt", "-", D(500)), (5, "operating_lease_liabilities", "not taken off", D(77)),
        (6, "pension_deficit", "-", D(10)), (7, "preferred_shares", "-", D(30)), (8, "minority_interests", "-", D(50))]
    assert found.of("operating_lease_liabilities") is None and found.figures["operating_lease_liabilities"] == D(77)
    assert found.of("cash").why == "Cash and short-term investments in the balance sheet of Dec 31, 2025 (10-K of 2026-02-01)."
    assert "own data file" in found.of("preferred_shares").why


def test_preferred_shares_without_an_amount_give_no_value_and_a_filing_without_the_line_a_nought_that_says_so() -> None:
    missing = made(preferred_missing=True)
    assert "the amount of the preferred shares is missing" in missing.missing and value(missing, "preferred_shares") is None
    none = made()
    assert value(none, "preferred_shares") == D(0) and none.of("preferred_shares").why == "The filing has no line for preferred shares."


# ══ (7) every warning of §4j that the inputs can decide, one invented case each (AC-2714) ═══════════════════════════
def test_a_steady_company_with_everything_stored_has_no_warning_but_the_missing_line_of_investments() -> None:
    assert [warning.id for warning in made().warnings] == ["investments_not_counted"] and made().missing == ()


@pytest.mark.parametrize(("id_", "changes", "words"), [
    ("margin_below_zero", {"years": years(STEADY, ["20", "20", "20", "20", "20", "-4"])}, "The operating margin of year 0 is \u22124.0%: below zero."),
    ("few_values", {"years": years(STEADY[:5])}, "Revenue growth rests on four values"),
    ("premium_rate_apart", {"risk_free": D("4.45")}, "Today's risk-free rate, 4.45%, is more than 0.50 point from the 4.96% the premium of 4.62% was solved against on Dec 1, 2026; "
                                                      "if the implied return on shares of 9.58% were held instead, the cost of equity would be"),
    ("typed_from_print", {"preferred_shares": D(30), "preferred_source": "typed from print"}, "The amount of the preferred shares, 30 million dollars, is typed from print."),
    ("audit_failed", {"failed_checks": (("the balance sheet adds up", dt.date(2023, 12, 31)),)}, "A check of the stored figures failed for a period the valuation uses: the balance sheet adds up, the period to Dec 31, 2023."),
    ("debt_stand_in", {"interest_expense": None}, "The cost of debt is set by a stand-in"),
    ("pension_not_counted", {"pension_deficit": None}, "pension and other retirement deficits are not taken off"),
    ("average_count", {"cover_refused": True}, "The cover's count may be one class of several and is not taken; the diluted weighted average of fiscal 2025, 102 million, stands in: "
                                               "the share count is an average of the period, not the count of a day."),
    ("loss_no_dilution", {"net_income": D(-7)}, "Fiscal 2025 was a loss (net income \u22127 million dollars), so the company reports no dilution"),
    ("no_dilution_read", {"diluted_average": None}, "the basic count is used"),
    ("preferred_large", {"preferred_shares": D(140)}, "Preferred shares of 140 million dollars are 5.3% of the capital"),
    ("old_report", {"today": dt.date(2027, 3, 1)}, "The last annual report is for the year to Dec 31, 2025: more than 14 months old on Mar 1, 2027."),
    ("old_price", {"price_day": dt.date(2026, 2, 20)}, "The price is the close of Feb 20, 2026: 6 business days old, more than 5."),
    ("old_risk_free", {"risk_free_day": dt.date(2026, 2, 19)}, "The risk-free rate is of Feb 19, 2026, 8 days before Feb 27, 2026: older than 7 days."),
    ("old_premium", {"today": dt.date(2027, 1, 16)}, "The equity risk premium is of Dec 1, 2026, 46 days old: older than 45 days."),
    ("two_playbooks", {"playbooks": ("retail", "software")}, "The company has two playbooks (retail and software): the beta is that of the group of the first, Aerospace/Defense."),
    ("no_price", {"price": None, "price_day": None}, "no stored price"),
])
def test_each_warning_stands_with_its_number_and_only_when_its_condition_holds(id_: str, changes: dict, words: str) -> None:
    found = made(**changes)
    assert len(found.warned(id_)) >= 1 and words in found.warned(id_)[0], found.warned(id_)
    assert made().warned(id_) == []


@pytest.mark.parametrize(("id_", "changes"), [
    ("premium_rate_apart", {"risk_free": D("4.46")}),  # exactly half a point
    ("preferred_large", {"preferred_shares": D(131)}),  # 131 / 2,631 = 4.98%
    ("old_report", {"today": dt.date(2027, 2, 28)}),  # fourteen months to the day
    ("old_price", {"price_day": dt.date(2026, 2, 23)}),  # five business days
    ("old_risk_free", {"risk_free_day": dt.date(2026, 2, 20)}),  # seven days
    ("old_premium", {"today": dt.date(2027, 1, 15)}),  # forty-five days
    ("audit_failed", {"failed_checks": (("the balance sheet adds up", dt.date(2019, 12, 31)),)}),  # a period the valuation does not use
])
def test_at_its_limit_a_warning_is_not_yet_given(id_: str, changes: dict) -> None:
    assert made(**changes).warned(id_) == []


def test_a_failed_check_of_the_opening_balance_sheet_of_the_oldest_year_used_is_named_too() -> None:
    assert made(failed_checks=(("the balance sheet adds up", dt.date(2020, 12, 31)),)).warned("audit_failed") != []


def test_a_warning_never_removes_a_value_only_a_missing_input_does() -> None:
    found = made(years=years(STEADY, ["20", "20", "20", "20", "20", "-4"]), net_income=D(-7), interest_expense=None)
    assert len(found.warnings) >= 4 and found.missing == ()
    assert {suggestion.id for suggestion in found.suggestions} >= {"growth", "margin", "sales_to_capital", "risk_free", "equity_premium", "beta_unlevered",
                                                                    "debt_weight", "debt_spread", "tax_start", "tax_end", "tax_capital", "cash", "debt"}


def test_the_request_carries_only_what_the_engine_takes() -> None:
    request = made().request()
    assert set(request) == {"figures", "values", "history"} and all(row["whose"] == "suggestion" for row in request["values"])
    yearly = list(made().drivers["sales_to_capital"].values)
    assert len(yearly) == 5 and all(round(one, 9) == round(D(1000) / D("477.2727272727"), 9) or one > 2 for one in yearly)
    assert request["history"] == {"return_on_capital_median": made().year0["return_on_capital_median"], "return_on_capital_years": 5, "return_on_capital_note": "",
                                  "sales_to_capital_values": yearly,  # the five yearly values behind the rule, the last year's last
                                  "return_on_capital_values": made().year0["return_on_capital_values"],  # §4d, rule A: the newest five
                                  "growth_values": list(made().drivers["growth"].values),  # REQ-2758: the yearly rates behind the start
                                  "stand_ins": []}  # no driver of this company is a stand-in for its own years
    assert request["figures"]["last_sales_to_capital"] == yearly[-1] and None not in yearly
    returns = request["history"]["return_on_capital_values"]
    assert len(returns) == 5 and sorted(returns)[2] == made().year0["return_on_capital_median"]  # oldest first, the newest unbroken run
    assert len(made(years=years(STEADY[-3:])).request()["history"]["return_on_capital_values"]) == 2  # three years give two returns
    assert made(years=years(STEADY[-2:])).request()["history"]["sales_to_capital_values"] is None  # no value of the rule: no median to be far from
    short = made(years=years(STEADY[-4:])).request()["history"]
    assert (short["return_on_capital_years"], short["return_on_capital_note"]) == (3, "The median return on invested capital is of 3 years, fewer than five.")
    assert set(request["figures"]) == {"revenue", "operating_margin", "invested_capital", "balance_day", "price", "price_day", "shares",
                                       "operating_lease_liabilities", "last_growth", "last_sales_to_capital", "financial"}
    assert {row["id"] for row in request["values"]}.isdisjoint({"share_count", "growth_forever", "return_new_capital", "equity_weight", "relever_debt_weight", "cost_of_debt", "wacc_direct", "timing"})
    assert all(isinstance(row["value"], D) for row in request["values"])
    assert request["figures"]["shares"] == {"cover": D(100), "cover_day": "2026-01-20", "diluted_average": D(102), "basic_average": D(100),
                                            "newest_cover": D(100), "newest_cover_day": "2026-01-20"}


# ══ §4l: a last year far outside the company's own history (AC-2720, the part of the inputs) ════════════════════════
def test_nvidia_s_growth_is_far_above_the_rule_s_25_and_its_margin_is_not_far_outside() -> None:
    revenue, found = D(1000), ["1000"]
    for rate in ("0.2", "125.9", "114.2", "61.4", "65.5"):
        revenue = revenue * (1 + D(rate) / 100)
        found.append(str(revenue))
    nvidia = made(years=years(found, ["30", "15.7", "37.3", "54.1", "62.4", "60.4"]))
    assert len(nvidia.far_outside) == 1
    far = nvidia.far_outside[0]
    assert (far.driver, round(far.last, 9), far.direction, far.rule_bear, far.rule_base, far.rule_bull, far.cut_by_limit, far.too_far) == (
        "growth", D("65.5"), "above", D(25), D(25), D(25), True, False)
    assert round(nvidia.figures["last_growth"], 9) == D("65.5") and nvidia.figures["operating_margin"] == D("60.4")


def test_four_points_beyond_is_not_far_six_below_is_and_160_percent_is_too_far_to_carry() -> None:
    assert with_growth("5", "6", "7", "8", "12.5").far_outside == ()  # the Bull is 8: 4.5 points
    below = with_growth("10", "11", "12", "13", "3")
    assert [(far.driver, far.direction, round(far.rule_bear, 9), far.too_far) for far in below.far_outside] == [("growth", "below", D(10), False)]
    assert [(far.direction, far.too_far) for far in with_growth("10", "11", "12", "13", "160").far_outside] == [("above", True)]
    margin = made(years=years(STEADY, ["20", "20", "21", "22", "23", "31"]))
    assert [(far.driver, far.direction, far.rule_bull) for far in margin.far_outside] == [("margin", "above", D(23))]


def test_with_four_values_a_last_year_is_far_outside_only_where_the_limit_cut_the_rule_s_value() -> None:
    assert with_growth("2", "3", "4", "20").far_outside == ()  # the highest of four is the Bull itself
    cut = with_growth("2", "3", "4", "40").far_outside
    assert [(far.direction, far.rule_bull, far.cut_by_limit, far.cut_cases) for far in cut] == [("above", D(25), True, ("bull",))]
    assert with_growth("2", "40").far_outside == ()  # two values: no rule value and no sentence


# ══ (8) the one versioned settings file (REQ-2703, AC-2707) ═════════════════════════════════════════════════════════
def test_the_premium_is_held_with_its_day_its_rate_and_its_basis() -> None:
    premium = HELD.premium
    assert (premium.value, premium.day, premium.solved_against, premium.basis) == (D("4.62"), dt.date(2026, 12, 1), D("4.96"), "the Treasury rate as it stands")
    assert premium.value + premium.solved_against == premium.implied_return == D("9.58")
    raw = json.loads(settings.FILE.read_text(encoding="utf-8"))
    assert D(raw["equity_premium"]["other_basis"]["value"]) + D(raw["equity_premium"]["other_basis"]["rate"]) == premium.implied_return
    assert isinstance(raw["version"], int) and HELD.version == raw["version"]


def test_every_source_of_the_settings_file_is_named_in_docs_domain() -> None:
    raw = json.loads(settings.FILE.read_text(encoding="utf-8"))
    domain = {path.stem: path.read_text(encoding="utf-8") for path in (ROOT / "docs" / "domain").glob("*.md")}
    held = [name for name, row in raw.items() if isinstance(row, dict) and "address" in row]
    assert sorted(held) == sorted(settings.SOURCES)
    for name in held:
        row = raw[name]
        assert row["domain"] in domain, f"{name}: docs/domain/{row['domain']}.md does not exist"
        assert any(row["address"] in text for text in domain.values()), f"{name}: {row['address']} is named in no file of docs/domain/"
        assert dt.date.fromisoformat(row["read"]) <= dt.date(2027, 1, 1) and row["source"] and row.get("data_as_of") or name == "equity_premium"
    assert raw["risk_free"]["domain"] in domain and "H.15" in domain[raw["risk_free"]["domain"]]


def test_the_figures_of_the_file_are_those_written_down_in_docs_domain() -> None:
    text = (ROOT / "docs" / "domain" / "companies-valuation-inputs.md").read_text(encoding="utf-8")
    for row in HELD.betas.values():
        assert f"| {row.group} | {row.firms} | {row.value} | {HELD.margins[row.group].value}% |" in text, row.group
    sources = (ROOT / "docs" / "domain" / "companies-sources.md").read_text(encoding="utf-8")
    for row in HELD.spreads:
        assert f"{row.rating} {row.spread}%" in sources.replace("\n ", ""), row.rating
    assert "4.62%" in sources and "4.96%" in sources


def test_a_settings_file_without_an_address_a_day_or_a_known_group_is_refused(tmp_path: Path) -> None:
    raw = json.loads(settings.FILE.read_text(encoding="utf-8"))
    for change in (lambda r: r["betas"].pop("address"), lambda r: r["spreads"].update(read="soon"), lambda r: r["groups"]["MSFT"].update(group="Sofware"), lambda r: r["groups"]["MSFT"].pop("by"),
                   lambda r: r["groups"]["AMZN"]["beside"].pop("sentence"), lambda r: r["groups"]["AMZN"]["beside"].update(group="Shops"),
                   lambda r: r["equity_premium"].update(value=4.62), lambda r: r["spreads"]["rows"].reverse(), lambda r: r.pop("margins")):
        changed = json.loads(json.dumps(raw))
        change(changed)
        (tmp_path / "settings.json").write_text(json.dumps(changed), encoding="utf-8")
        with pytest.raises(settings.SettingsError):
            settings.load(tmp_path / "settings.json")


def test_nothing_in_the_package_reaches_a_database_or_the_network_and_no_float_is_made() -> None:
    for path in (ROOT / "ingest" / "valuation_inputs").glob("*.py"):
        text = path.read_text(encoding="utf-8")
        for word in ("import requests", "import httpx", "urllib", "psycopg", "supabase", "socket", "float("):
            assert word not in text, f"{path.name}: {word}"
    with pytest.raises(Exception):  # the context traps a float mixed into a calculation  # noqa: B017, PT011
        with rules.exact():
            D(1) + D(0.1) * 2.0  # type: ignore[operator]


# ══ what the table of the real ten showed, each as an invented case ═════════════════════════════════════════════════
def test_a_loss_without_a_risk_free_rate_names_the_spread_as_missing_instead_of_leaving_it_empty() -> None:
    found = made(years=years(STEADY, ["20", "20", "20", "20", "20", "-5"]), risk_free=None, risk_free_day=None)
    assert value(found, "debt_spread") is None and found.warned("debt_stand_in") == []
    assert any(line.startswith("the spread of the cost of debt is missing: operating income is not above zero") for line in found.missing)


def test_preferred_shares_are_not_measured_against_a_capital_whose_equity_is_missing() -> None:
    assert made(preferred_shares=D(140), market_value=None, diluted_average=None).warned("preferred_large") == []


def test_a_short_series_of_sales_to_capital_says_which_year_lacks_what() -> None:
    no_assets = list(years(STEADY))
    no_assets[2] = dataclasses.replace(no_assets[2], net_operating_assets=None)
    found = made(years=tuple(no_assets))
    assert found.drivers["sales_to_capital"].years == (2024, 2025) and found.drivers["sales_to_capital"].stand_in == "industry"
    assert found.warned("few_values")[-1].endswith("net operating assets at the end of fiscal 2022 are not stored.")
    partly = tuple(dataclasses.replace(year, long_term_investments=D(100), equity_method_investments=D(30) if year.fiscal_year >= 2024 else None) for year in years(STEADY))
    alike = made(years=partly)  # the equity-method amount is not reported in every year: it is taken out in no year, and no year is lost
    assert alike.drivers["sales_to_capital"].years == (2021, 2022, 2023, 2024, 2025) and alike.drivers["sales_to_capital"].stand_in == ""


# The owner, 2027-01-01: "where the equity-method amount is not reported in every year, it is taken out in no year, so that all years are
# measured alike. The value of these investments is still added in the bridge, once." Every year: the six balance sheets in use.
def reported_from(first: int, income_inside: D | None = None, **more: object) -> rules.Inputs:
    held = tuple(dataclasses.replace(year, net_operating_assets=D(90000), long_term_investments=D(36348), equity_method_investments=D(12000) if year.fiscal_year >= first else None)
                 for year in years(STEADY))
    return made(years=held, equity_method_income_inside=income_inside, **more)


def test_an_equity_method_amount_not_reported_in_every_year_is_taken_out_in_no_year() -> None:
    found = reported_from(2023)
    assert step3(found) == D(36348) and found.figures["invested_capital"] == D(90000 - 36348) and one_asset_in_one_place(found, "90000")  # added once, whole
    assert found.drivers["sales_to_capital"].n == 5 and found.drivers["sales_to_capital"].stand_in == ""
    assert found.warned("equity_method_left_out") == []
    assert found.warned("equity_method_not_every_year") == [
        "Long-term investments of 36,348 million dollars are added whole, with the equity-method investments of 12,000 million dollars inside them: that amount is not reported "
        "for every one of the 6 balance sheets in use (none for fiscal 2020, 2021, 2022), so it is taken out of the capital of the operations in no year and all years are measured "
        "alike. Whether its income stands inside operating income cannot be told from the filing's sum; if it does, it is counted a second time."]


def test_an_equity_method_amount_reported_in_every_year_in_use_is_left_in_capital_as_before() -> None:
    found = reported_from(2020)
    assert step3(found) == D(24348) and found.warned("equity_method_not_every_year") == [] and len(found.warned("equity_method_left_out")) == 1
    older = tuple(dataclasses.replace(year, net_operating_assets=D(90000), long_term_investments=D(36348), equity_method_investments=D(12000) if year.fiscal_year >= 2020 else None)
                  for year in years(["900", *STEADY]))  # seven years stored: the oldest is not one of the six in use
    assert step3(made(years=older, equity_method_income_inside=None)) == D(24348)


def test_only_the_balance_sheets_the_run_uses_are_counted_not_an_older_stored_year_without_its_capital() -> None:
    # the oldest of six stored years has revenue alone: no net operating assets, no long-term investments, no equity-method amount. The
    # series of sales to capital never reaches it, so it is no balance sheet in use and cannot turn the rule (the review of 2027-01-01)
    held = tuple(dataclasses.replace(year, net_operating_assets=D(90000), long_term_investments=D(36348), equity_method_investments=D(12000)) if year.fiscal_year > 2020
                 else dataclasses.replace(year, net_operating_assets=None) for year in years(STEADY))
    found = made(years=held, equity_method_income_inside=None)
    assert rules.years_without_equity_method(company(years=held, equity_method_income_inside=None)) == () and [year.fiscal_year for year in rules.sheets_in_use(company(years=held))] == [2021, 2022, 2023, 2024, 2025]
    assert step3(found) == D(24348) and found.warned("equity_method_not_every_year") == [] and len(found.warned("equity_method_left_out")) == 1
    # the same with the amount missing in 2021, a sheet in use: the warning counts five sheets and names that year only
    gap = tuple(dataclasses.replace(year, equity_method_investments=None) if year.fiscal_year == 2021 else year for year in held)
    said = made(years=gap, equity_method_income_inside=None).warned("equity_method_not_every_year")
    assert len(said) == 1 and "for every one of the 5 balance sheets in use (none for fiscal 2021)" in said[0]
    # a year in the middle without its capital ends the run there: the older years behind it are not in use either
    broken = tuple(dataclasses.replace(year, net_operating_assets=None, equity_method_investments=None) if year.fiscal_year == 2022
                   else dataclasses.replace(year, equity_method_investments=None) if year.fiscal_year < 2022 else year for year in held)
    assert [year.fiscal_year for year in rules.sheets_in_use(company(years=broken))] == [2023, 2024, 2025] and step3(made(years=broken)) == D(24348)


def test_an_amount_reported_as_zero_in_an_older_year_is_reported() -> None:
    held = tuple(dataclasses.replace(year, net_operating_assets=D(90000), long_term_investments=D(36348), equity_method_investments=D(0) if year.fiscal_year < 2023 else D(12000))
                 for year in years(STEADY))
    found = made(years=held, equity_method_income_inside=None)
    assert rules.years_without_equity_method(company(years=held, equity_method_income_inside=None)) == () and step3(found) == D(24348) and found.warned("equity_method_not_every_year") == []
    assert found.drivers["sales_to_capital"].n == 5  # the older years take nothing out: zero is what they reported


def test_the_newest_year_alone_without_the_amount_is_the_whole_line_as_before_and_says_nothing_new() -> None:
    held = tuple(dataclasses.replace(year, net_operating_assets=D(90000), long_term_investments=D(36348), equity_method_investments=None if year.fiscal_year == 2025 else D(12000))
                 for year in years(STEADY))
    found = made(years=held, equity_method_income_inside=None)
    assert step3(found) == D(36348) and found.warned("equity_method_not_every_year") == []


def test_income_known_to_stand_inside_says_so_in_the_sentence() -> None:
    assert reported_from(2023, D(33)).warned("equity_method_not_every_year")[0].endswith("alike. Its income stands inside operating income, so it is counted a second time.")


def test_the_table_holds_the_inputs_and_no_value_per_share() -> None:
    from ingest.valuation_inputs import table

    text = table.markdown([inputs(company(), PROPOSED, use_proposed_groups=True), made(financial=True)], "Invented", ["a note"])
    assert "| MADE | steady | 1,611 (2025) | 20.0% | 10.0% / 10.0% / 10.0% | 20.0% / 20.0% / 20.0% | 2.10 / 2.10 / 2.10 | 25.0% |" in text
    assert "PRELIMINARY" in text and "| MADE | financial |" in text
    assert "per share" not in text.lower() and "a share" not in text.lower()


def test_a_margin_whose_base_is_a_stand_in_gets_no_sentence_of_a_last_year_far_outside() -> None:
    loss = made(years=years(STEADY, ["-9", "-8", "-1", "-7", "3", "-40"]))  # the last year is far below its own Bear of -9
    assert value(loss, "margin", "base") == D("8.65") and [far.driver for far in loss.far_outside] == []


def test_cut_by_the_limit_is_said_only_of_the_driver_s_own_bear_and_bull() -> None:
    row = dict(years=(2021, 2022, 2023, 2024, 2025), values=(), n=5, row="", names={})
    own = {"bear": D(10), "base": D(12), "bull": D(14)}
    growth = rules.Driver("growth", history=own, used=own | {"base": D(13)}, **row)  # only the Base differs: no Bear or Bull was cut
    cut = rules.Driver("growth", history=own | {"bull": D(30)}, used=own | {"bull": D(25)}, **row)
    empty = rules.Driver("margin", history=dict.fromkeys(own), used=dict.fromkeys(own), **row)
    far = rules._Work.far_outside(None, growth, empty, {"last_growth": D(40), "margin": None})
    assert [(one.driver, one.cut_by_limit) for one in far] == [("growth", False)]
    assert [one.cut_by_limit for one in rules._Work.far_outside(None, cut, empty, {"last_growth": D(40), "margin": None})] == [True]


# ------------------------------------------------------------------------------------------- the reason of an input, with a suggestion or without
def reason(found: rules.Inputs, id_: str, case: str = rules.ALL) -> str:
    [one] = [one for one in found.reasons if one.id == id_ and one.case == case]
    assert found.of(id_, case) is None, "a suggestion carries its own reason"
    return one.why


def test_an_input_without_a_suggestion_says_the_rules_own_reason() -> None:
    assert [one.id for one in made().reasons] == ["long_term_investments", "share_count"]
    losses = made(years=years(STEADY, ["1", "-9", "-2", "-4", "-1", "-14"]))
    assert [one for one in losses.reasons if one.id == "margin"] == [] and losses.of("margin", "bear").weak == rules.WEAK_INDUSTRY
    turned = made(years=years(STEADY, capital=["50", "50", "50", "50", "50", "50"]))
    assert turned.of("sales_to_capital", "base").why.startswith("This company's own sales to capital is 26.62, above the rule's limit of 10; 10 is used.")
    free = made(borrowings=D(0), interest_expense=None)
    assert free.of("debt_weight").value == 0
    assert reason(free, "debt_spread") == "No borrowings stand in the balance sheet, so no cost of debt is needed unless you set a weight of debt."
    short = made(years=years(STEADY[-3:]))
    assert short.of("growth", "base").why.startswith("The history gives 2 yearly growth rates, and the rule needs three; this is the yearly growth of revenue over five years of Aerospace/Defense")
    assert reason(made(pension_deficit=None), "pension_deficit") == "Not counted: the line could not be read."
    unpriced = made(market_value=None, price=None, price_day=None)
    assert "no count of the whole company's shares at a stored close" in reason(unpriced, "debt_weight")
    assert "group" in inputs(company(), dataclasses.replace(CONFIRMED, groups={})).of("beta_unlevered").why
    assert reason(made(risk_free=None, risk_free_day=None), "risk_free") == "the risk-free rate is not stored"
    nothing_read = inputs(company(risk_free=None, risk_free_day=None), dataclasses.replace(CONFIRMED, groups={}))
    assert {one.id: one.source for one in nothing_read.reasons} == {"risk_free": "", "long_term_investments": "10-K of 2026-02-01", "share_count": "10-K of 2026-02-01"}


def test_the_number_of_shares_says_its_count_day_and_ratio() -> None:
    plain = made(diluted_average=D("101.5"))
    assert reason(plain, "share_count") == "100.000 million shares on the cover of the report, counted on Jan 20, 2026, times 1.0150 for options and awards."
    assert "times" not in reason(made(basic_average=None), "share_count") and "without the effect of options and awards" in reason(made(basic_average=None), "share_count")
    assert reason(made(cover_refused=True), "share_count") == f"The diluted weighted average of fiscal 2025, 102.000 million shares, stands in for the count on the cover: {rules.AVERAGE_COUNT}."
    none = made(cover_shares=None, cover_day=None, diluted_average=None)
    assert reason(none, "share_count") == "neither a count of the whole company on the cover nor a diluted weighted average is stored"
