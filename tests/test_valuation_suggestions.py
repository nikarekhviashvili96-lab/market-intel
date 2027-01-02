"""Every input of the valuation has a suggestion (the owner's order of 2027-01-01, points 2 to 5; docs/plans/PROPOSAL-valuation-suggestions.md).

"EVERY input has a suggestion by itself, for every company, so that "Generate" always gives Bear, Base and Bull. An empty field or "No value"
is a fault, not a normal state. The one exception is a bank, whose method comes later." The order is fixed: the company's own figures, then
its industry's row of the table held, then the market's row; a stand-in says so in one sentence, beside the field and at the result.

The ten are the SEC's real cuts (tests/fixtures/companies_sec_*.json). The close of 100 dollars is invented, so no value per share here is a
real one: the tests hold that three values come out, and that a company without a stand-in keeps its values to the last digit. Boeing's cut
lacks what the site reads from its report's own data file (tests/test_valuation_stored.py), so those two amounts are put in here, and said so.
"""

from __future__ import annotations

import dataclasses
import datetime as dt
import socket
from decimal import Context, localcontext
from decimal import Decimal as D
from typing import Any

import pytest

from ingest.companies import audit
from ingest.companies import measures as M
from ingest.valuation_inputs import rules, settings, stored
from ingest.valuation_inputs.document import answer, to_document
from tests import test_companies_real as three
from tests import test_companies_seven as seven
from tests import test_valuation_rules as invented

TODAY = dt.date(2026, 12, 30)
TEN = ("MSFT", "WMT", "BA", "AAPL", "GOOGL", "AMZN", "META", "NVDA", "TSLA", "PG")
MARKET = {"close": "100.0000", "close_day": "2026-12-29", "risk_free": "4.31", "risk_free_day": "2026-12-29", "today": "2026-12-30"}
CASES = ("bear", "base", "bull")
HELD = settings.load()
# The only two of the ten whose every input is the rules' own. Until 2027-01-02 these were the values before the stand-ins came; with the
# path of growth of SPEC-0027 §4b they are the separate hand calculation's (tests/valuation_control/by_hand.py, `value`), worked out from
# the inputs of this request. Forty decimals: the last digits of the fifty are the order of the sums
BY_HAND = {"MSFT": ("206.6435321375680823924955674624889745610263", "247.7247301081712681400103566927485236507419", "262.6461531696908898104475773884490850176716"),
           "WMT": ("42.5285900916787471573760593581815887779655", "43.2020844194684294748918979111888726790008", "45.4767083095975304130424265732961662781635")}


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


def cut(ticker: str) -> rules.Stored:
    figures = (three if ticker in ("MSFT", "WMT", "BA") else seven).real(ticker)
    company = M.Company("ordinary", figures, None, audit.failed(audit.run(figures, three.REGISTRY.lines)))
    found = stored.from_company(three.REGISTRY, company, ticker, (), None, None, TODAY)
    if ticker == "BA":  # what the site reads from the report's own data file, and this cut does not hold (docs/domain/companies-control-numbers.md)
        last = dataclasses.replace(found.years[-1], disposal_gains_inside=D(9672))
        found = dataclasses.replace(found, years=(*found.years[:-1], last), preferred_shares=D(5750), preferred_missing=False)
    return found


def asked(ticker: str, **more: Any) -> dict[str, Any]:
    return answer({"document": to_document(cut(ticker)), "market": MARKET, **more})


def per_share(got: dict[str, Any]) -> list[str | None]:
    return [(got["answer"]["cases"].get(case) or {}).get("per_share_price_day", {}).get("exact") for case in CASES]


# ══ point 5: every company of the ten gives Bear, Base and Bull, untouched ═══════════════════════════════════════════
@pytest.mark.parametrize("ticker", TEN)
def test_every_company_of_the_ten_gives_bear_base_and_bull_without_a_value_set(ticker: str) -> None:
    got = asked(ticker)
    assert got["answer"]["refusals"] == [] and got["missing"] == [], ticker
    values = per_share(got)
    assert all(value is not None for value in values), ticker
    assert D(values[0]) <= D(values[1]) <= D(values[2]), ticker
    drivers = {(one["id"], one["case"]) for one in got["suggestions"]}
    assert {(id_, case) for id_ in ("growth", "margin", "sales_to_capital") for case in CASES} <= drivers


@pytest.mark.parametrize("ticker", sorted(BY_HAND))
def test_a_company_without_a_stand_in_keeps_its_values_to_the_last_digit_and_carries_no_mark(ticker: str) -> None:
    got = asked(ticker)
    with localcontext(Context(prec=60)):
        assert all(abs(D(one) - D(by_hand)) < D("1e-39") for one, by_hand in zip(per_share(got), BY_HAND[ticker], strict=True))
    assert got["weak"] == {case: [] for case in CASES} and not any("weak" in one for one in got["suggestions"])


def test_which_inputs_of_the_ten_are_stand_ins() -> None:
    weak = {ticker: sorted({one["id"] for one in asked(ticker)["suggestions"] if "weak" in one}) for ticker in TEN}
    assert weak == {"MSFT": [], "WMT": [], "BA": ["margin"], **{ticker: ["growth", "sales_to_capital"] for ticker in TEN[3:]}}


def test_boeing_s_bear_and_bull_stand_around_its_industry_s_margin_as_far_as_its_own_years_lie_from_their_middle() -> None:
    found = rules.inputs(cut("BA"), HELD)
    margin = found.drivers["margin"]
    assert margin.stand_in == "industry" and margin.used["base"] == D("8.65") and margin.n == 5
    with rules.exact():
        down, up = margin.history["base"] - margin.history["bear"], margin.history["bull"] - margin.history["base"]
        assert margin.used["bear"] == D("8.65") - min(down, D("4.325")) and margin.used["bull"] == D("8.65") + min(up, D("4.325"))
    assert 0 < margin.used["bear"] < margin.used["base"] < margin.used["bull"]
    # worked from its five own margins: the second lowest, the middle and the second highest are -6.03, -5.28 and -4.61 %
    assert [str(round(one, 2)) for one in margin.values] == ["-4.61", "-5.28", "-0.99", "-16.10", "-6.03"]
    assert [str(round(margin.history[case], 2)) for case in CASES] == ["-6.03", "-5.28", "-4.61"]
    assert [str(round(margin.used[case], 2)) for case in CASES] == ["7.91", "8.65", "9.33"]  # 8.65 - 0.74 and 8.65 + 0.68
    assert {one.weak for one in found.suggestions if one.id == "margin"} == {rules.WEAK_INDUSTRY}
    assert found.of("margin", "bear").why.startswith("This company's own margins give no target; this is the operating margin of Aerospace/Defense, 79 companies, January 2026. Bear lies ")


# ══ the order: own, industry, market ═════════════════════════════════════════════════════════════════════════════════
def test_the_owner_s_sentence_stands_beside_the_field_and_names_the_market_where_the_market_stood_in() -> None:
    assert rules.WEAK_INDUSTRY == "Weak: the company's own figures give no usable value, so this is the average of its industry."
    assert rules.WEAK_MARKET == "Weak: the company's own figures give no usable value and its industry gives none either, so this is the average of the market."
    short = invented.years(invented.STEADY[-2:])  # two years: one growth rate, one value of sales to capital, two margins
    industry = rules.inputs(invented.company(years=short), invented.CONFIRMED)
    assert {one.id: one.weak for one in industry.suggestions if one.weak} == dict.fromkeys(("growth", "margin", "sales_to_capital"), rules.WEAK_INDUSTRY)
    assert [industry.of(id_, "base").value for id_ in ("growth", "margin", "sales_to_capital")] == [D("11.10"), D("8.65"), D("2.74")]
    market = rules.inputs(invented.company(years=short, ticker="NONE"), HELD)  # no industry named: the market's rows
    assert {one.id: one.weak for one in market.suggestions if one.weak} == {
        **dict.fromkeys(("growth", "margin", "sales_to_capital"), rules.WEAK_MARKET), "beta_unlevered": rules.WEAK_NO_INDUSTRY}
    assert [market.of(id_, "base").value for id_ in ("growth", "margin", "sales_to_capital")] == [D("13.75"), D("13.14"), D("1.43")]
    assert "Total Market (without financials), 4822 companies" in market.of("margin", "base").why
    assert market.missing == () and industry.missing == ()


def test_an_industry_row_that_is_not_above_zero_is_no_usable_value_and_the_market_s_row_is_taken() -> None:
    row = settings.GroupRow("Aerospace/Defense", 79, D("-3.1"))
    held = dataclasses.replace(invented.CONFIRMED, margins={**HELD.margins, "Aerospace/Defense": row}, sales_to_capital={})
    found = rules.inputs(invented.company(years=invented.years(invented.STEADY[-2:])), held)
    assert found.of("margin", "base").value == D("13.14") and found.of("margin", "base").weak == rules.WEAK_MARKET
    assert found.of("sales_to_capital", "base").value == D("1.43") and found.drivers["sales_to_capital"].stand_in == "market"
    assert found.of("growth", "base").weak == rules.WEAK_INDUSTRY  # a growth below zero would be a value; this row is 11.10


def test_where_no_table_gives_a_row_the_input_is_named_as_missing_never_filled() -> None:
    bare = dataclasses.replace(invented.CONFIRMED, margins={}, sales_to_capital={}, growth={}, market={"beta": HELD.market["beta"]})
    found = rules.inputs(invented.company(years=invented.years(invented.STEADY[-2:])), bare)
    assert [found.of(id_, "base") for id_ in ("growth", "margin", "sales_to_capital")] == [None, None, None]
    assert len(found.missing) == 3 and {one.id for one in found.reasons} >= {"growth", "margin", "sales_to_capital"}


# ══ Bear and Bull around a stand-in ══════════════════════════════════════════════════════════════════════════════════
def test_bear_and_bull_lie_as_far_from_the_stand_in_as_the_company_s_own_values_lie_from_their_middle() -> None:
    found = invented.made(years=invented.years(invented.STEADY, ["-9", "-4", "-1", "-3", "2", "-2"]))  # the newest five: -4, -3, -2, -1, 2
    assert [found.of("margin", case).value for case in CASES] == [D("7.65"), D("8.65"), D("9.65")]  # one point below, one above
    assert found.of("margin", "bull").why.endswith("Bull lies 1.0 points above it: as far from it as the second lowest and the second highest of this company's own 5 yearly values lie from their middle.")


def test_a_spread_wider_than_half_of_the_stand_in_is_held_there_and_says_its_own_width() -> None:
    wide = invented.made(years=invented.years(invented.STEADY[-3:], ["-30", "-2", "9"]))  # three values: lowest, middle, highest
    assert [wide.of("margin", case).value for case in CASES] == [D("4.325"), D("8.65"), D("12.975")]
    assert wide.of("margin", "bear").why.endswith("held at half of the stand-in (its own spread is 28.0 points).")


def test_two_own_values_give_half_their_distance_and_fewer_give_the_same_value_in_all_three() -> None:
    two = rules.inputs(invented.company(years=invented.years(invented.STEADY[-2:], ["10", "14"])), invented.CONFIRMED)
    assert [two.of("margin", case).value for case in CASES] == [D("6.65"), D("8.65"), D("10.65")]
    one = rules.inputs(invented.company(years=invented.years(invented.STEADY[-2:])), invented.CONFIRMED)
    assert [one.of("growth", case).value for case in CASES] == [D("11.10")] * 3
    assert one.of("growth", "bear").why.endswith("Bear is the same value: this company has no two yearly values of its own to measure a spread with.")


def test_a_growth_standing_in_is_held_at_the_rule_s_limits_like_the_company_s_own() -> None:
    fast = dataclasses.replace(invented.CONFIRMED, growth={"Aerospace/Defense": settings.GroupRow("Aerospace/Defense", 79, D("40"))})
    found = rules.inputs(invented.company(years=invented.years(invented.STEADY[-2:])), fast)
    assert [found.of("growth", case).value for case in CASES] == [D(25)] * 3 and "Held at the rule's limit of 25.0%." in found.of("growth", "base").why


# ══ the mark at the result, and the owner's own figure ═══════════════════════════════════════════════════════════════
def test_the_mark_stands_at_the_result_of_each_case_and_a_figure_the_owner_sets_takes_it_away() -> None:
    plain = asked("BA")
    assert plain["weak"] == {case: [{"id": "margin", "sentence": rules.WEAK_INDUSTRY}] for case in CASES}
    mine = asked("BA", values={"bear": {"margin": "5"}})
    assert mine["weak"]["bear"] == [] and mine["weak"]["base"] == mine["weak"]["bull"] == plain["weak"]["base"]
    assert per_share(mine)[1:] == per_share(plain)[1:] and per_share(mine)[0] != per_share(plain)[0]


def test_a_bank_says_that_its_method_comes_later_and_gets_no_stand_in() -> None:
    got = answer({"document": to_document(invented.company(financial=True)), "market": MARKET}, invented.CONFIRMED)
    assert got["kind"]["name"] == "financial" and "it comes with the banks' method" in got["kind"]["sentence"]
    assert got["suggestions"] == [] and got["weak"] == {}


def test_the_settings_hold_the_two_tables_read_on_1_january_with_the_market_s_rows_as_the_domain_file_prints_them() -> None:
    text = (invented.ROOT / "docs" / "domain" / "companies-sources.md").read_text(encoding="utf-8")
    assert set(HELD.sales_to_capital) == set(HELD.growth) == set(HELD.betas) == set(HELD.margins)
    for group, row in HELD.sales_to_capital.items():
        assert f"| {group} | {row.firms} | {row.value} | {HELD.growth[group].value}% |" in text, group
    market = HELD.market
    assert {name: str(row.value) for name, row in market.items()} == {"beta": "0.90", "margin": "13.14", "sales_to_capital": "1.43", "growth": "13.75"}
    assert f"| {market['growth'].group} | 4822 | 1.43 | 13.75% |" in text and "13.14%" in text and "0.90" in text


def test_a_last_year_is_never_called_far_from_the_company_s_own_years_where_the_rule_s_value_is_a_stand_in() -> None:
    # Boeing's margin of its last year is far below the industry's 8.65%: that is no distance from "this company's own years"
    got = asked("BA")
    as_if = got["answer"]["as_if"]
    assert as_if["margin"] is None and as_if["both"] is None
    assert "margin" not in [far["driver"] for far in got["far_outside"]]
    found = rules.inputs(cut("BA"), HELD)  # and it would be said: the last year's margin lies more than five points below the Bear in the field
    assert found.year0["margin"] < found.of("margin", "bear").value - 5
    assert rules.inputs(cut("BA"), HELD).request()["history"]["stand_ins"] == ["margin"]
    assert rules.inputs(cut("MSFT"), HELD).request()["history"]["stand_ins"] == []


# ══ the limit of sales to capital (the owner, 2027-01-01) ════════════════════════════════════════════════════════════
# "Where the company's own sales to capital is above 10, take 10, the limit itself, not the industry's average; otherwise 9.9 keeps 9.9 and
# 10.1 falls to 3.62. Mark it in one sentence."
def turning(revenue: str) -> rules.Inputs:
    """Six flat years on a capital of 100: sales to capital is the revenue divided by 100 in every year."""
    return invented.made(years=invented.years([revenue] * 6, capital=["100"] * 6))


@pytest.mark.parametrize(("revenue", "base", "limited"), [("990", "9.9", False), ("1000", "10", False), ("1010", "10", True), ("3900", "10", True)])
def test_own_sales_to_capital_above_ten_takes_the_limit_itself_and_says_so_in_one_sentence(revenue: str, base: str, limited: bool) -> None:
    found = turning(revenue)
    driver = found.drivers["sales_to_capital"]
    # Bear and Bull as Base, as §4e has it for every company: the order holds and none is above 10
    assert [found.of("sales_to_capital", case).value for case in CASES] == [D(base)] * 3 and driver.used == dict.fromkeys(CASES, D(base))
    assert driver.stand_in == "" and driver.limited is limited  # never a stand-in: the industry's 2.74 is not asked
    assert {one.weak for one in found.suggestions if one.id == "sales_to_capital"} == {""}
    why = found.of("sales_to_capital", "base").why
    said = rules.LIMITED.format(x=f"{D(revenue) / 100:.2f}")
    assert why.startswith(said) is limited and ("Weak" not in why) and "Limited" not in why
    assert found.warned("sales_to_capital_limited") == ([f"{said} It is the middle of 5 years."] if limited else [])
    assert found.missing == () and found.warned("no_sales_to_capital") == []
    # the engine's sentence on a last year far from the median of its own years is for a value the rule takes from them
    assert (found.year0["sales_to_capital_values"] is None) is limited


def test_the_sentence_of_the_limit_is_that_of_the_specification_word_for_word() -> None:
    # the draft of SPEC-0027, §4b and the table of §4m
    assert rules.LIMITED == "This company's own sales to capital is {x}, above the rule's limit of 10; 10 is used."
    why = turning("3913").of("sales_to_capital", "bull").why
    assert why == ("This company's own sales to capital is 39.13, above the rule's limit of 10; 10 is used. It is the middle of 5 years of revenue for each dollar of "
                   "capital in the business (2021 39.13, 2022 39.13, 2023 39.13, 2024 39.13, 2025 39.13).")


def test_three_or_four_own_values_whose_base_is_not_used_say_what_stands_in_the_field() -> None:
    # four yearly values (five years stored): the rule's row is "four values: the lowest, the mean of the two middle values, the highest"
    high = invented.made(years=invented.years(["3900"] * 5, capital=["100"] * 5))
    assert high.drivers["sales_to_capital"].limited and high.warned("few_values")[-1] == (
        "Sales to capital: this company's own 4 yearly values (2022 39.00, 2023 39.00, 2024 39.00, 2025 39.00) give 39.00, above the rule's limit of 10, so 10 stands in "
        "the field; no balance sheet is stored before fiscal 2021.")
    losses = invented.made(years=invented.years(invented.STEADY[-4:], ["-2", "-4", "-1", "-14"]))
    assert losses.of("margin", "base").weak == rules.WEAK_INDUSTRY
    said = next(line for line in losses.warned("few_values") if line.startswith("The operating margin"))
    assert said == ("The operating margin: this company's own 4 yearly values (2022 −2.0%, 2023 −4.0%, 2024 −1.0%, 2025 −14.0%) give no usable value, so the figure of "
                    "its industry stands in.") and "rests on" not in said
    below = invented.made(years=invented.years(["1000"] * 5, capital=["-100"] * 5))
    assert below.drivers["sales_to_capital"].stand_in == "industry"
    assert below.warned("few_values")[-1].startswith("Sales to capital: this company's own 4 yearly values (") and "give no usable value, so the figure of its industry stands in" in below.warned("few_values")[-1]
    # with a usable Base of its own the sentence is the old one
    assert invented.made(years=invented.years(invented.STEADY[-5:])).warned("few_values")[0].startswith("Revenue growth rests on four values")


def test_own_sales_to_capital_not_above_zero_still_takes_the_industry_s() -> None:
    found = invented.made(years=invented.years(["1000"] * 6, capital=["-100"] * 6))
    assert found.of("sales_to_capital", "base").value == D("2.74") and found.drivers["sales_to_capital"].stand_in == "industry"
    assert not found.drivers["sales_to_capital"].limited
