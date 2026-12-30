"""PLAN-0017 T1 (SPEC-0026 AC-2604, AC-2607, AC-2608, AC-2609, AC-2615): the calculations on the invented company of
companies_made_up.py. Every expected value is worked by hand in the comment beside it. The control numbers of the three real
companies (AC-2623) wait for T0's recorded answers."""

from __future__ import annotations

import random
from decimal import Decimal
from typing import Any

import pytest

from ingest.companies import measures as M
from ingest.companies import registry
from ingest.companies.figures import FORMS, Column, Figure, Figures, from_sec
from ingest.companies.measures import Close, Result, calculate
from tests.companies_made_up import MILLION, REGISTRY, Y2024, Y2025, company, day, document, figures, five_years, year

CLOSE = Close(day("2026-03-02"), Decimal(120))
COVER = Figure("shares_outstanding", 10 * MILLION, day("2026-01-20"), document("annual-2025", "2026-02-01"), "Invented_cover")
FY2025 = Column(day("2025-01-01"), day("2025-12-31"))
MONEY = {measure.id for measure in REGISTRY.measures.values() if measure.unit == "money"}


def of(measure: str, found: list[Figure], column: Column = FY2025, **more: Any) -> Result:
    return calculate(REGISTRY, company(found, **more), measure, column)


def near(value: Decimal | None, worked: str) -> bool:
    return value is not None and abs(value - Decimal(worked)) < Decimal("0.0000005")


# ── every formula, worked by hand ──────────────────────────────────────────────────────────────────────────────────
WORKED = {
    "revenue_shown": "1000",
    "revenue_growth": "0.25",  # 1000 / 800 - 1
    "operating_margin": "0.2",  # 200 / 1000
    "revenue_growth_five_years": "0.25",  # 1000 / 409.6 = 2.44140625 = 1.25 ⁴: four steps of a quarter
    "operating_income_growth": "0.25",  # 200 / 160 - 1
    "free_cash_flow_growth": "0.2",  # (195 - 75) / (160 - 60) - 1 = 120 / 100 - 1
    "gross_margin": "0.4",  # (1000 - 600) / 1000
    "ebitda": "250",  # 200 + 50
    "ebitda_leases": "280",  # 250 + 30
    "ebitda_margin": "0.25",  # 250 / 1000
    "ebitda_margin_leases": "0.28",  # 280 / 1000
    "net_margin": "0.13",  # 130 / 1000
    "cash_against_profit": "1.5",  # 195 / 130
    "free_cash_flow": "120",  # 195 - 75
    "free_cash_flow_margin": "0.12",  # 120 / 1000
    "share_based_pay_share": "0.04",  # 40 / 1000
    "tax_rate_used": "0.25",  # 45 / 180
    "net_operating_assets": "800",  # 1500 - 200 - (900 - 400); the 100 of operating leases stay in the 900 and so are deducted
    "net_operating_assets_leases": "900",  # 800 + 100
    "return_on_operating_assets": "0.2",  # 200 × 0.75 = 150; opening 1300 - 150 - (800 - 350) = 700; average 750; 150 / 750
    "lease_interest": "3.6",  # (80 + 100) / 2 = 90; 90 × 0.04
    "return_on_operating_assets_leases": "0.181785714",  # (200 + 3.6) × 0.75 = 152.7; average of 780 and 900 = 840; 152.7 / 840
    "return_without_goodwill": "0.25",  # average of 700 - 150 and 800 - 150 = 600; 150 / 600
    "net_debt": "200",  # 400 - 200
    "net_debt_leases": "300",  # 200 + 100
    "net_debt_to_ebitda": "0.8",  # 200 / 250
    "net_debt_to_ebitda_leases": "1.071428571",  # 300 / 280
    "cover": "10",  # 200 / 20
    "one_off_restructuring": "7", "one_off_goodwill": "8", "one_off_impairment": "9", "one_off_disposals": "-3",
    "one_off_business_sale": "6", "one_off_litigation": "4",
    "operating_income_shown": "200",
    "outside_business": "0",  # 180 - 200 + 20: all that lies between the two is the interest
    "outside_business_after_interest": "-20",  # 180 - 200
    "operating_income_without_disposals": "203",  # 200 - (-3)
    "cash_from_business": "195", "cash_to_investment": "-100", "cash_from_debt": "90", "cash_to_debt": "-40", "cash_to_dividends": "-50",
    "cash_to_buybacks": "-60", "cash_short_term_debt": "10", "cash_change": "30",
    "cash_everything_else": "-15",  # 30 - (195 - 100 + 90 - 40 + 10 - 50 - 60) = 30 - 45
    "market_value": "1200",  # 10 shares × 120
    "enterprise_value": "1450",  # 1200 + 200 + 30 + 20; the 100 of operating leases are not in it
    "ev_to_ebitda": "5.8",  # 1450 / 250
    "ev_to_revenue": "1.45",  # 1450 / 1000
    "price_to_earnings": "9.230769231",  # 1200 / 130
    "free_cash_flow_yield": "0.1",  # 120 / 1200
    "rule_of_40": "0.37",  # 0.25 + 0.12
    "rule_of_40_after_share_pay": "0.33",  # 0.25 + (120 - 40) / 1000
    "research_share": "0.08",  # 80 / 1000
    "inventory_share": "0.15",  # 150 / 1000
    "inventory_against_revenue": "-0.05",  # 150 / 125 = 1.2; 1000 / 800 = 1.25
    "operating_lease_cost_share": "0.03",  # 30 / 1000
    "capital_expenditure_share": "0.075",  # 75 / 1000
    "capital_expenditure_to_depreciation": "1.5",  # 75 / 50
    "customer_advances_share": "0.06",  # 60 / 1000
    "advertising_share": "0.025",  # 25 / 1000
    "dividends_to_free_cash_flow": "0.416666667",  # 50 / 120
}
ONE_OFFS = {"restructuring": 7, "goodwill_impairment": 8, "asset_impairment": 9, "disposal_gain": -3, "business_gain": 6, "litigation": 4}


def test_every_measure_is_worked_by_hand() -> None:
    assert set(WORKED) == set(REGISTRY.measures)


@pytest.mark.parametrize("measure", WORKED)
def test_formula(measure: str) -> None:
    found = of(measure, [*five_years(ONE_OFFS), COVER], close=CLOSE)
    assert found.reason == "" and found.version == REGISTRY.measures[measure].version
    assert near(found.value / MILLION if measure in MONEY else found.value, WORKED[measure]), found.value
    assert isinstance(found.value, Decimal) and found.figures


@pytest.mark.parametrize("changed, worked", [
    ({"pretax_income": 330}, "150"),  # a gain on investments of 150: 330 - 200 + 20
    ({"pretax_income": 80}, "-100"),  # a loss of 100
    ({"pretax_income": 90, "operating_income": -10}, "120"),  # 90 + 10 + 20, beside an operating loss
])
def test_income_from_outside_the_business(changed: dict[str, Any], worked: str) -> None:
    found = of("outside_business", five_years(changed))
    assert near(found.value / MILLION, worked)


def test_without_an_interest_line_only_the_difference_after_interest_stands() -> None:
    found = five_years({"pretax_income": 330, "interest_expense": None})
    assert (of("outside_business", found).value, of("outside_business", found).reason) == (None, M.NOT_REPORTED)
    assert near(of("outside_business_after_interest", found).value / MILLION, "130")


def test_the_two_returns_are_never_mixed() -> None:
    """Numerator of one over the denominator of the other: 150 / 840 = 0.178571, 152.7 / 750 = 0.2036. Neither is ever shown."""
    plain, leases = of("return_on_operating_assets", five_years()), of("return_on_operating_assets_leases", five_years())
    for mixed in ("0.178571429", "0.2036"):
        assert not near(plain.value, mixed) and not near(leases.value, mixed)
    assert "plain" in REGISTRY.measures[plain.measure].label and "adjusted for leases" in REGISTRY.measures[leases.measure].label


def test_without_leases_the_adjusted_return_is_empty_and_the_plain_one_stands() -> None:
    found = five_years({"lease_discount_rate": None})
    assert of("return_on_operating_assets", found).value is not None
    empty = of("return_on_operating_assets_leases", found)
    assert (empty.value, empty.reason) == (None, M.NOT_REPORTED) and empty.detail.startswith("Discount rate of operating leases, 2025-12-31")


# ── the tax rate ───────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("changed, rate, because", [
    ({"income_tax": 45}, "0.25", None),
    ({"income_tax": 63}, "0.35", None),  # 63 / 180 = 35 percent exactly is not above it
    ({"income_tax": "64.8"}, "0.21", "above 35%"),  # 64.8 / 180 = 36 percent
    ({"income_tax": -9}, "0.21", "negative"),  # -5 percent
    ({"income_tax": 9, "pretax_income": -100}, "0.21", "negative"),
    ({"income_tax": 0}, "0", None),
    ({"income_tax": 5, "pretax_income": 0}, "0.21", "income before tax is zero"),
    # goodwill of 100 written down with no tax relief: 58.8 / 180 = 32.67 %; without it (58.8 + 21) / 280 = 28.5 %: 4.17 points
    ({"income_tax": "58.8", "goodwill_impairment": 100}, "0.326666667", None),
    # the same of 200: 58.8 / 180 = 32.67 %; (58.8 + 42) / 380 = 26.53 %: 6.14 points
    ({"income_tax": "58.8", "goodwill_impairment": 200}, "0.21", "a one-off item: impairment of goodwill"),
    # a cost of 100 with its usual tax relief: 37.8 / 180 = 21 %; (37.8 + 21) / 280 = 21 %: nothing moved
    ({"income_tax": "37.8", "restructuring": 100}, "0.21", None),
    # an untaxed gain of 90: 18.9 / 180 = 10.5 %; (18.9 - 18.9) / 90 = 0 %: 10.5 points
    ({"income_tax": "18.9", "disposal_gain": 90}, "0.21", "a one-off item: gain or loss on disposals"),
    ({"pretax_income": 100, "income_tax": 30, "disposal_gain": 100}, "0.21", "a one-off item: gain or loss on disposals"),  # nothing is left without it
    ({"tax_law_change": 9}, "0.25", None),  # 9 / 180 = 5 points exactly is not more than five
    ({"tax_law_change": "-9.18"}, "0.21", "a one-off item: tax effect of a change in the law or the rate"),  # 5.1 points
])
def test_the_tax_rule(changed: dict[str, Any], rate: str, because: str | None) -> None:
    found = of("tax_rate_used", five_years(changed))
    assert near(found.value, rate)
    if because:
        assert len(found.notes) == 1 and found.notes[0].startswith("US statutory tax rate of 21% used, because ") and because in found.notes[0]
        assert of("return_on_operating_assets", five_years(changed)).notes == found.notes  # it stands in the cell's note
        assert near(of("return_on_operating_assets", five_years(changed)).value, "0.210666667")  # 200 × 0.79 / 750
    else:
        assert found.notes == ()


def test_the_statutory_rate_is_not_used_for_a_year_it_was_not_read_for() -> None:
    old = year(2017, {**Y2025, "income_tax": -9})
    found = of("tax_rate_used", old, Column(day("2017-01-01"), day("2017-12-31")))
    assert found.value is None and "2018-01-01" in found.detail


# ── nothing missing is a zero ──────────────────────────────────────────────────────────────────────────────────────
OPTIONAL = {"non_controlling_interests", "redeemable_interests", "preferred_shares"}  # the owner: "where the filing has them"
IN_THE_REST = {"debt_raised", "debt_repaid", "net_short_term_borrowing", "dividends", "buybacks"}  # not named by the filing: it is in "Everything else"


def lines_under(measure: str) -> set[str]:
    found: set[str] = set()
    for name in registry.names_in(REGISTRY.measures[measure].tree):
        found |= lines_under(name) if name in REGISTRY.measures else {name}
    return found | ({"income_tax", "pretax_income"} if "tax_rate" in REGISTRY.measures[measure].expression else set())


@pytest.mark.parametrize("measure", WORKED)
def test_a_missing_line_empties_the_measure(measure: str) -> None:
    for line in lines_under(measure) - OPTIONAL - (IN_THE_REST if measure == "cash_everything_else" else set()):
        whole = [*five_years(ONE_OFFS), COVER]
        found = of(measure, [figure for figure in whole if figure.line != line], close=CLOSE)
        assert (found.value, found.reason) == (None, M.NOT_REPORTED), line
        assert found.detail.startswith(REGISTRY.lines[line].name)


def test_enterprise_value_names_what_the_filing_does_not_have() -> None:
    found = of("enterprise_value", [*five_years({"non_controlling_interests": None}), COVER], close=CLOSE)
    assert found.value == 1420 * MILLION  # 1200 + 200 + 20
    assert "the filing has no line for non-controlling interests" in found.notes
    with_redeemable = of("enterprise_value", [*five_years({"redeemable_interests": 11}), COVER], close=CLOSE)
    assert with_redeemable.value == 1461 * MILLION and not any("redeemable" in note for note in with_redeemable.notes)


@pytest.mark.parametrize("measure, changed", [
    ("net_debt_to_ebitda", {"operating_income": -50}), ("net_debt_to_ebitda", {"operating_income": -80}), ("cash_against_profit", {"net_income": -1}),
    ("cover", {"interest_expense": 0}), ("ev_to_ebitda", {"operating_income": -90}), ("price_to_earnings", {"net_income": -5}),
    ("return_on_operating_assets", {"total_assets": 0}), ("revenue_growth_five_years", {"revenue": 0}),
])
def test_a_division_by_zero_or_by_a_loss_gives_no_value(measure: str, changed: dict[str, Any]) -> None:
    found = of(measure, [*five_years(changed), COVER], close=CLOSE)
    assert (found.value, found.reason) == (None, M.NO_MEANING) and found.detail.endswith("is zero or negative")


def test_growth_after_a_loss_has_no_value_and_a_loss_itself_is_shown() -> None:
    after = [*year(2024, {**Y2024, "operating_income": -10}), *year(2025, Y2025)]
    assert of("operating_income_growth", after).reason == M.NO_MEANING
    assert of("cover", five_years({"operating_income": -40})).value == -2
    assert of("operating_margin", five_years({"operating_income": -40})).value == Decimal("-0.04")


def test_the_reasons_are_the_fixed_list() -> None:
    assert M.REASONS[:7] == ("not reported by the company", "not published by the company", "does not fit this kind of company", "audit check failed",
                             "not enough history", "no stored price", "segments not available in structured data")
    assert len(M.REASONS) == 8  # the eighth is a proposal to the owner
    assert of("ev_to_revenue", [*five_years(), COVER]).reason == M.NO_PRICE
    assert of("revenue_shown", five_years(), kind="financial").reason == M.DOES_NOT_FIT
    first = Column(day("2021-01-01"), day("2021-12-31"))
    assert of("revenue_growth", five_years(), first).reason == of("return_on_operating_assets", five_years(), first).reason == M.NOT_ENOUGH
    assert of("revenue_growth_five_years", year(2024, Y2024) + year(2025, Y2025)).reason == M.NOT_ENOUGH
    assert calculate(REGISTRY, company([]), "revenue_shown", None).reason == M.NOT_ENOUGH


def test_every_result_has_a_value_or_a_reason_of_the_list() -> None:
    """Lines are taken away at random: never a blank, never an error."""
    chance = random.Random(17)
    whole = [*five_years(ONE_OFFS), *half_years(), COVER]
    for _ in range(25):
        some = company([figure for figure in whole if chance.random() > 0.15], CLOSE)
        for measure in REGISTRY.measures:
            for column in some.figures.columns():
                found = calculate(REGISTRY, some, measure, column)
                assert (found.value is None) == (found.reason in M.REASONS) and (found.value is not None) == (found.reason == "")


# ── restated and amended ───────────────────────────────────────────────────────────────────────────────────────────
def test_the_newest_filing_wins_and_the_first_value_stays() -> None:
    later = document("annual-2025", "2026-02-01")
    found = [*five_years(), *figures(later, "2024-01-01", "2024-12-31", {"revenue": 900})]
    y2024 = of("revenue_shown", found, Column(day("2024-01-01"), day("2024-12-31")))
    assert y2024.value == 900 * MILLION and y2024.restated
    assert y2024.figures[0].first.value == 800 * MILLION and y2024.figures[0].first.document.id == "annual-2024"
    growth = of("revenue_growth", found)
    assert near(growth.value, "0.111111111") and growth.restated  # 1000 / 900 - 1
    assert not of("operating_margin", found).restated  # 2025 itself was not changed


def test_an_amendment_replaces_only_what_it_carries_and_is_named() -> None:
    amended = document("amended-2025", "2026-06-01", amends=True)
    found = [*five_years(), *figures(amended, "2025-01-01", "2025-12-31", {"operating_income": 150})]
    margin = of("operating_margin", found)
    assert near(margin.value, "0.15") and margin.restated and margin.amendments == [amended]  # 150 / 1000
    assert of("gross_margin", found).amendments == [] and near(of("gross_margin", found).value, "0.4")


def test_an_amendment_of_the_same_day_wins_over_the_report() -> None:
    amended = document("a-first-by-name", "2026-02-01", amends=True)
    assert of("revenue_shown", [*figures(amended, "2025-01-01", "2025-12-31", {"revenue": 990}), *five_years()]).value == 990 * MILLION


def test_the_order_of_reading_changes_nothing_and_no_figure_is_lost() -> None:
    chance = random.Random(3)
    found = [*five_years()]
    for n in range(1, 6):
        found += figures(document(f"later-{n}", f"2026-0{n + 2}-01"), "2024-01-01", "2024-12-31", {"revenue": 800 + n})
    for _ in range(20):
        chance.shuffle(found)
        kept = Figures(found)
        reported = kept.get("revenue", day("2024-01-01"), day("2024-12-31"))
        assert (reported.first.value, reported.last.value) == (800 * MILLION, 805 * MILLION) and len(kept.all) == len(found)


def test_another_value_under_another_name_of_the_source_is_restated_too() -> None:
    renamed = Figure("revenue", 990 * MILLION, day("2025-12-31"), document("next", "2027-02-01"), "Another_name", day("2025-01-01"))
    found = of("revenue_shown", [*five_years(), renamed])
    assert found.value == 990 * MILLION and found.restated


def test_one_document_with_two_values_for_one_period_is_refused() -> None:
    with pytest.raises(ValueError, match="^revenue: one document gives two values for one period$"):
        Figures([*five_years(), *year(2025, {"revenue": 1})])


def test_a_figure_is_never_a_float() -> None:
    with pytest.raises(TypeError):
        Figure("revenue", 0.1, day("2025-12-31"), document("x", "2026-01-01"), "x", day("2025-01-01"))  # type: ignore[arg-type]


# ── the columns ────────────────────────────────────────────────────────────────────────────────────────────────────
def half_years() -> list[Figure]:
    """The first half of 2026, of 2025 and of 2024, each in its own quarterly report; the next one repeats the year before."""
    now = document("half-2026", "2026-08-01", "quarterly")
    then = document("half-2025", "2025-08-01", "quarterly")
    earlier = document("half-2024", "2024-08-01", "quarterly")
    h2026 = {**Y2025, "revenue": 600, "operating_income": 130, "income_tax": 33, "pretax_income": 110, "total_assets": 1700, "cash_and_investments": 250,
             "total_liabilities": 1000, "borrowings": 450}
    h2025 = {**Y2024, "revenue": 450, "operating_income": 90, "income_tax": 18, "pretax_income": 90, "total_assets": 1400, "cash_and_investments": 200,
             "total_liabilities": 850, "borrowings": 400}
    flows = {line: value for line, value in h2025.items() if REGISTRY.lines[line].period == "flow"}
    return [*figures(now, "2026-01-01", "2026-06-30", h2026), *figures(now, "2025-01-01", "2025-06-30", flows),
            *figures(then, "2025-01-01", "2025-06-30", h2025), *figures(earlier, "2024-01-01", "2024-06-30", {**Y2024, "revenue": 350})]


def test_the_last_twelve_months() -> None:
    whole = company([*five_years(), *half_years()])
    last = whole.figures.last_twelve_months()
    assert last == Column(day("2025-01-01"), day("2025-12-31"), day("2026-06-30"), day("2025-06-30"))
    assert calculate(REGISTRY, whole, "revenue_shown", last).value == 1150 * MILLION  # 1000 + 600 - 450
    # one year before: 800 + 450 - 350 = 900; 1150 / 900 - 1
    assert near(calculate(REGISTRY, whole, "revenue_growth", last).value, "0.277777778")
    # net debt at the latest quarter end: 450 - 250
    assert calculate(REGISTRY, whole, "net_debt", last).value == 200 * MILLION
    # operating income 200 + 130 - 90 = 240; tax (45 + 33 - 18) / (180 + 110 - 90) = 60 / 200 = 0.3;
    # assets 1700 - 250 - (1000 - 450) = 900 now, 1400 - 200 - (850 - 400) = 750 a year before, average 825; 240 × 0.7 / 825
    assert near(calculate(REGISTRY, whole, "return_on_operating_assets", last).value, "0.203636364")
    assert whole.figures.columns()[-1] == last and len(whole.figures.columns()) == 6


def test_before_the_first_quarterly_report_it_is_the_year_itself() -> None:
    earlier = [figure for figure in half_years() if figure.document.id != "half-2026"]
    whole = Figures([*five_years(), *earlier])
    assert whole.last_twelve_months() == whole.years[-1] == FY2025 and not whole.years[-1].is_last_twelve_months
    assert len(whole.columns()) == 5


def test_without_the_same_part_of_the_year_before_there_is_no_sum() -> None:
    found = [figure for figure in half_years() if figure.end != day("2025-06-30")]
    whole = company([*five_years(), *found])
    last = whole.figures.last_twelve_months()
    revenue = calculate(REGISTRY, whole, "revenue_shown", last)
    assert last.to_date == day("2026-06-30") and (revenue.value, revenue.reason) == (None, M.NOT_ENOUGH)
    assert calculate(REGISTRY, whole, "net_debt", last).value == 200 * MILLION  # what stands at a day needs no year before


def test_five_years_are_shown_also_when_more_are_stored() -> None:
    six = Figures([*year(2020, Y2024), *five_years()])
    assert [column.fiscal_year for column in six.columns()] == [2021, 2022, 2023, 2024, 2025] and len(six.years) == 6


def test_a_missing_year_between_is_not_jumped_over() -> None:
    gap = [figure for figure in five_years() if figure.document.id != "annual-2024"]
    assert of("revenue_growth", gap).reason == M.NOT_ENOUGH


def test_a_year_of_53_weeks_is_named_after_the_year_it_belongs_to() -> None:
    assert Column(day("2022-01-03"), day("2023-01-01")).fiscal_year == 2022 and Column(day("2022-01-03"), day("2023-01-01")).end_month == 12
    weeks = [*figures(document("a", "2024-02-20"), "2023-01-02", "2023-12-31", Y2024), *figures(document("b", "2025-02-20"), "2024-01-01", "2025-01-05", Y2025)]
    assert len(Figures(weeks).years) == 2 and near(of("revenue_growth", weeks, Figures(weeks).years[-1]).value, "0.25")


# ── by segment ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_business_by_segment_and_without_segments() -> None:
    plain = M.business(REGISTRY, company(five_years()))
    assert plain.reason == "segments not available in structured data" and not plain.segments and set(plain.total) == {
        "revenue_shown", "revenue_growth", "operating_margin"}
    parts = [*figures(document("annual-2024", "2025-02-01"), "2024-01-01", "2024-12-31", {"revenue": 300, "operating_income": 30}, "Cloud"),
             *figures(document("annual-2025", "2026-02-01"), "2025-01-01", "2025-12-31", {"revenue": 450, "operating_income": 90}, "Cloud")]
    both = M.business(REGISTRY, company([*five_years(), *parts]))
    cloud = both.segments["Cloud"]
    assert both.reason == "" and cloud["revenue_growth"][-1].value == Decimal("0.5") and cloud["operating_margin"][-1].value == Decimal("0.2")
    assert both.total["revenue_shown"][-1].value == 1000 * MILLION  # a segment's figure is never taken for the company's
    assert calculate(REGISTRY, company(five_years()), "revenue_shown", FY2025, "Cloud").reason == M.NO_SEGMENTS


# ── a failed check ─────────────────────────────────────────────────────────────────────────────────────────────────
def test_in_compare_a_value_on_a_failed_check_is_an_empty_cell() -> None:
    from ingest.companies import audit

    broken = Figures(five_years({"total_assets": 1510}))
    failed = audit.failed(audit.run(broken, REGISTRY.lines))
    ill, well = company(five_years({"total_assets": 1510}), failed=failed), company(five_years())
    shown = calculate(REGISTRY, ill, "operating_margin", FY2025)
    assert shown.value == Decimal("0.2") and shown.failed_checks  # nothing is hidden on the company's own page
    row = M.compare(REGISTRY, {"A": ill, "B": well}, "profitability", False).rows["operating_margin"]
    assert (row[0].value, row[0].reason) == (None, M.CHECK_FAILED) and row[1].value == Decimal("0.2")
    assert not calculate(REGISTRY, ill, "revenue_shown", Column(day("2024-01-01"), day("2024-12-31"))).failed_checks  # another year


# ── Compare ────────────────────────────────────────────────────────────────────────────────────────────────────────
def september(last: int) -> list[Figure]:
    found = []
    for number, values in ((last - 1, Y2024), (last, {**Y2025, "operating_income": 300})):
        found += figures(document(f"s-{number}", f"{number}-11-15"), f"{number - 1}-10-01", f"{number}-09-30", values)
    return found


def test_the_warnings_name_month_and_year() -> None:
    december, other = company(five_years()), company(september(2025))
    both = M.compare(REGISTRY, {"A": december, "B": other}, "profitability", False)
    assert both.warnings == ["The fiscal years end in different months: A in December, B in September."]
    late = company([figure for figure in five_years() if figure.document.id != "annual-2025"])
    assert M.compare(REGISTRY, {"A": december, "B": late}, "growth", False).warnings == ["The latest fiscal years are not the same: A 2025, B 2024."]
    assert M.compare(REGISTRY, {"A": december, "B": company(five_years())}, "growth", False).warnings == []


def test_the_best_of_a_row_is_marked_as_the_registry_says() -> None:
    both = M.compare(REGISTRY, {"A": company(five_years()), "B": company(september(2025))}, "debt", False)
    assert both.best["cover"] == [1]  # 15 times against 10: higher is better
    assert both.best["net_debt_to_ebitda"] == [1]  # 200 / 350 against 200 / 250: lower is better
    assert both.best["net_debt"] == []  # no direction is the better one
    alone = M.compare(REGISTRY, {"A": company(five_years()), "B": company(five_years({"interest_expense": None}))}, "debt", False)
    assert alone.best["cover"] == [] and alone.best["net_debt_to_ebitda"] == [0, 1]


def test_a_negative_multiple_is_never_the_best() -> None:
    def row(measure: str, *values: str | None) -> list[int]:
        about = REGISTRY.measures[measure]
        return M.best(about, [M.Result(measure, about.version, None, None if value is None else Decimal(value)) for value in values])

    assert row("price_to_earnings", "-4", "20", "15") == [2] and row("cash_against_profit", "-1.2", "0.8", "2") == [2]
    assert row("cover", "-3", "-9") == [] and row("ev_to_ebitda", "-4", "20") == []  # one value alone is not the best of anything
    assert row("ev_to_ebitda", "0", "3") == [0]
    assert row("operating_margin", "-0.2", "-0.1") == [1]  # no multiple: the smaller loss is better
    # the one exception (the owner, 2026-12-30): net debt to EBITDA, plain and adjusted for leases
    assert [name for name, about in REGISTRY.measures.items() if about.unit == "times" and about.better == "low" and row(name, "-1", "2", "3") == [0]] == [
        "net_debt_to_ebitda", "net_debt_to_ebitda_leases"]


# The rows the site's rule is held against too (tests/fixtures/companies_best.json on the branch of the peers, in its shape).
NET_CASH_ROWS = [
    {"about": "two with more cash than debt: both, none is the better one", "measure": "net_debt_to_ebitda", "net_cash": True,
     "row": [{"value": "-0.1"}, {"value": "-10"}, {"value": "2"}], "best": [0, 1]},
    {"about": "the same adjusted for leases", "measure": "net_debt_to_ebitda_leases", "net_cash": True,
     "row": [{"value": "-10"}, {"value": "3"}, {"value": "-0.1"}, {"value": None}], "best": [0, 2]},
    {"about": "no net cash in the row: the lowest, as for any multiple", "measure": "net_debt_to_ebitda", "row": [{"value": "0.4"}, {"value": "0"}, {"value": "2"}], "best": [1]},
    {"about": "one with net cash and nothing else: one value alone is not the best of anything", "measure": "net_debt_to_ebitda", "net_cash": True,
     "row": [{"value": "-3"}, {"value": None}], "best": []},
    {"about": "another multiple below zero is never the best, however many there are", "measure": "ev_to_ebitda",
     "row": [{"value": "-0.1"}, {"value": "-10"}, {"value": "2"}, {"value": "5"}], "best": [2]},
]


@pytest.mark.parametrize("case", NET_CASH_ROWS, ids=lambda case: case["about"])
def test_among_companies_with_net_cash_none_is_the_better_one(case: dict[str, Any]) -> None:
    """100 of net cash on an EBITDA of 10 is -10, on one of 1,000 it is -0.1: "the lowest" would call the first a hundred times better."""
    about = REGISTRY.measures[case["measure"]]
    results = [M.Result(about.id, about.version, None, None if cell["value"] is None else Decimal(cell["value"])) for cell in case["row"]]
    assert M.best(about, results) == case["best"]


def test_net_debt_to_ebitda_below_zero_for_more_cash_than_debt_may_be_the_best_and_never_for_a_loss() -> None:
    """The owner, 2026-12-30. Net cash: borrowings of 400 against cash and investments of 500, so -100 over an EBITDA of 250 is -0.4; with
    780 of cash it is -380 / 250 = -1.52. A loss: operating income of -400 gives an EBITDA of -350, one of -50 an EBITDA of zero."""
    cash, more_cash, debt = five_years({"cash_and_investments": 500}), five_years({"cash_and_investments": 780}), five_years()
    loss, nothing = five_years({"operating_income": -400}), five_years({"operating_income": -50})
    both = M.compare(REGISTRY, {"cash": company(cash), "debt": company(debt), "loss": company(loss), "nothing": company(nothing)}, "debt", False)
    row = both.rows["net_debt_to_ebitda"]
    assert (row[0].value, row[1].value) == (Decimal("-0.4"), Decimal("0.8")) and both.best["net_debt_to_ebitda"] == [0]
    assert [(result.value, result.reason, result.detail) for result in row[2:]] == [(None, M.NO_MEANING, "EBITDA is zero or negative")] * 2  # no value: never the best
    assert M.NO_MEANING == "no meaningful value, because it would divide by zero or by a loss"  # the stored words: the database checks them, the site reads them
    two = M.compare(REGISTRY, {"cash": company(cash), "more": company(more_cash)}, "debt", False)
    # of two with net cash none is the better one: both are marked (the review of 2026-12-30, decided for the owner)
    assert two.rows["net_debt_to_ebitda"][1].value == Decimal("-1.52") and two.best["net_debt_to_ebitda"] == [0, 1]
    # adjusted for leases: 400 + 100 - 780 = -280 over 250 + 30 = 280, so -1; against 400 + 100 - 500 = 0, which is no debt and no net cash
    assert two.rows["net_debt_to_ebitda_leases"][1].value == -1 and two.best["net_debt_to_ebitda_leases"] == [1]
    alone = M.compare(REGISTRY, {"loss": company(loss), "debt": company(debt)}, "debt", False)
    assert alone.best["net_debt_to_ebitda"] == []  # one value alone is not the best of anything
    lost = M.compare(REGISTRY, {"loss": company(loss), "debt": company(debt), "cash": company(cash)}, "debt", False)
    assert lost.best["net_debt_to_ebitda"] == [2] and lost.rows["net_debt_to_ebitda"][0].compared().value is None


def test_compare_takes_two_to_four_and_the_period_is_one_for_all() -> None:
    one = company([*five_years(), *half_years()])
    for wrong in (1, 5):
        with pytest.raises(ValueError, match="two to 4"):
            M.compare(REGISTRY, {str(n): one for n in range(wrong)}, "growth", False)
    assert all(column.is_last_twelve_months for column in M.compare(REGISTRY, {"A": one, "B": one}, "growth", True).columns)
    assert not any(column.is_last_twelve_months for column in M.compare(REGISTRY, {"A": one, "B": one}, "growth", False).columns)


def test_a_bank_and_a_company_without_reports_are_empty_with_a_reason() -> None:
    row = M.compare(REGISTRY, {"A": company(five_years()), "Bank": company(five_years(), kind="financial"), "New": company([])}, "debt", False)
    for results in row.rows.values():
        assert [result.reason for result in results] == ["", M.DOES_NOT_FIT, M.NOT_ENOUGH]


def test_price_over_time_starts_at_100_on_the_first_shared_day() -> None:
    a = [Close(day("2026-01-01"), Decimal(50)), Close(day("2026-01-02"), Decimal(40)), Close(day("2026-01-05"), Decimal(60))]
    b = [Close(day("2026-01-02"), Decimal(10)), Close(day("2026-01-05"), Decimal(9))]
    found = M.price_over_time({"A": a, "B": b, "C": []})
    assert [(close.day, close.value) for close in found["A"]] == [(day("2026-01-02"), 100), (day("2026-01-05"), 150)]  # 60 / 40
    assert [close.value for close in found["B"]] == [100, 90] and found["C"] == []
    assert M.price_over_time({"A": a[:1], "B": b}) == {"A": [], "B": []}


# ── from the SEC's shape (the shape and the names are from memory until T0's run) ──────────────────────────────────
def fact(value: Any, end: str, start: str | None = "2025-01-01", **more: Any) -> dict[str, Any]:
    return {**({"start": start} if start else {}), "end": end, "val": value, "accn": "0000000011-26-000001", "form": "10-K", "filed": "2026-02-01", **more}


def taken(**tags: list[dict[str, Any]]) -> list[Figure]:
    units = {"OperatingLeaseWeightedAverageDiscountRatePercent": "pure"}
    facts = {"facts": {"us-gaap": {tag: {"units": {units.get(tag, "USD"): rows}} for tag, rows in tags.items()}}}
    return list(from_sec(facts, 11, REGISTRY.lines, registry.mapping(REGISTRY.lines)).all)


def test_a_line_is_taken_the_first_way_whose_tags_all_stand_in_one_document() -> None:
    at = {"end": "2025-12-31", "start": None}
    both = taken(Liabilities=[fact(900, **at)], LiabilitiesAndStockholdersEquity=[fact(1500, **at)], StockholdersEquity=[fact(590, **at)])
    [liabilities] = [figure for figure in both if figure.line == "total_liabilities"]
    assert liabilities.value == 900 and not liabilities.is_added_up
    [worked] = [f for f in taken(LiabilitiesAndStockholdersEquity=[fact(1500, **at)], StockholdersEquity=[fact(590, **at)]) if f.line == "total_liabilities"]
    assert worked.value == 910 and worked.is_added_up and worked.place == "LiabilitiesAndStockholdersEquity - StockholdersEquity"
    apart = taken(OperatingLeaseLiabilityCurrent=[fact(1, **at)], OperatingLeaseLiabilityNoncurrent=[fact(2, **at, accn="0000000011-26-000002")])
    assert not [figure for figure in apart if figure.line == "operating_lease_liabilities"]  # two documents are not added up
    half = taken(CashAndCashEquivalentsAtCarryingValue=[fact(5, **at)])
    assert not [figure for figure in half if figure.line == "cash_and_investments"]  # a missing part is not a zero


def test_a_figure_carries_its_document_place_and_dates() -> None:
    [found] = [figure for figure in taken(Goodwill=[fact(7, "2025-12-31", None, form="10-K/A")]) if figure.line == "goodwill"]
    assert found.place == "Goodwill" and found.document.filed == day("2026-02-01") and found.document.amends and found.document.kind == "annual"
    assert found.document.link == "https://www.sec.gov/Archives/edgar/data/11/000000001126000001/"


@pytest.mark.parametrize("wrong", [{"filed": None}, {"filed": "soon"}, {"form": "8-K"}, {"accn": ""}, {"end": None}, {"val": None}, {"val": "7"}, {"val": True},
                                   {"start": "x"}])
def test_a_figure_without_its_date_form_or_number_is_not_taken(wrong: dict[str, Any]) -> None:
    assert taken(Revenues=[{**fact(7, "2025-12-31"), **wrong}]) == []
    assert set(FORMS) == {"10-K", "10-K/A", "10-KT", "10-KT/A", "10-Q", "10-Q/A"}


def test_two_values_of_one_tag_in_one_document_are_refused() -> None:
    assert len(taken(Revenues=[fact(7, "2025-12-31"), fact(7, "2025-12-31")])) == 1
    with pytest.raises(ValueError, match="Revenues: one document gives two values"):
        taken(Revenues=[fact(7, "2025-12-31"), fact(8, "2025-12-31")])
