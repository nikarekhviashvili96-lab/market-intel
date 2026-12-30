"""PLAN-0017 T1 and T2, the points of the correctness review of 2026-12-29: INVENTED filings read THROUGH us_gaap.json, so that a wrong
choice of tag fails here. The shapes follow what three printed annual reports show; no amount is a real one (in millions)."""

from __future__ import annotations

import datetime as dt
import random
from dataclasses import replace
from decimal import Decimal
from typing import Any

import pytest

from ingest.companies import audit, registry
from ingest.companies import measures as M
from ingest.companies.figures import Column, Figures, from_sec, is_stand_in
from ingest.companies.measures import Close, Company, Result, calculate
from tests.companies_made_up import MILLION, REGISTRY, Y2025, company, day, document, figures, five_years, opening, year
from tests.test_companies_measures import COVER, FY2025, half_years, near

NAMES = registry.mapping(REGISTRY.lines)
FLOWS = {tag for line in REGISTRY.lines.values() if line.period == "flow" for tag in NAMES.tags(NAMES.ways[line.id])} | {
    *NAMES.shown_by["preferred_shares"][1]}
CORE = {"Revenues": 1000, "OperatingIncomeLoss": 200, "NetIncomeLoss": 130, "NetCashProvidedByUsedInOperatingActivities": 195,
        "DepreciationAndAmortization": 50, "Assets": 1500, "CashCashEquivalentsAndShortTermInvestments": 200}
CLOSE = Close(day("2026-03-02"), Decimal(120))
COUNT, AVERAGE = "dei:EntityCommonStockSharesOutstanding", "WeightedAverageNumberOfSharesOutstandingBasic"
SHARES = {COUNT: 10, AVERAGE: 10}  # a cover count is taken only beside the weighted shares of the same report
Filing = dict[str, Any]


def filing(tags: dict[str, int], start: str = "2025-01-01", end: str = "2025-12-31", filed: str = "2026-02-01", form: str = "10-K", number: int = 1) -> Filing:
    return {"tags": tags, "start": start, "end": end, "about": {"accn": f"0000000011-26-{number:06d}", "form": form, "filed": filed}}


def read(*filings: Filing, names: registry.Mapping = NAMES) -> Figures:
    facts: dict[str, dict[str, Any]] = {"us-gaap": {}, "dei": {}}
    for one in filings:
        for tag, value in one["tags"].items():
            space, _, name = tag.rpartition(":")
            row = {"end": one["end"], "val": value * 1_000_000, **one["about"], **({"start": one["start"]} if tag in FLOWS else {})}
            unit = "shares" if "SharesOutstanding" in tag else "USD"
            facts[space or "us-gaap"].setdefault(name, {"units": {unit: []}})["units"][unit].append(row)
    return from_sec({"facts": facts}, 11, REGISTRY.lines, names)


def annual(names: registry.Mapping = NAMES, **tags: int) -> Figures:
    return read(filing({**CORE, **tags}), names=names)


def of(measure: str, found: Figures, column: Column = FY2025, close: Close | None = CLOSE) -> Result:
    return calculate(REGISTRY, Company("ordinary", found, close, audit.failed(audit.run(found, REGISTRY.lines))), measure, column)


def amount(line: str, found: Figures) -> Decimal | None:
    """A line of the year or of its last day, in millions."""
    period = (FY2025.start if REGISTRY.lines[line].period == "flow" else None, FY2025.end)
    reported = found.get(line, *period)
    return reported.last.value / MILLION if reported else None


# ── one class of shares never passes for the whole company ─────────────────────────────────────────────────────────
@pytest.mark.parametrize("cover, average, taken", [
    (10, 10, True), (10, 8, True), (9, 12, True),  # at five quarters and at three quarters of the average: still near
    (6, 13, False), (10, 7, False), (5, 10, False),  # a class that holds half; a count far above
    (10, None, False),  # nothing to hold it against
])
def test_the_covers_count_is_taken_only_near_the_weighted_shares_of_the_same_report(cover: int, average: int | None, taken: bool) -> None:
    found = annual(**{COUNT: cover, "DebtAndCapitalLeaseObligations": 400}, **({AVERAGE: average} if average else {}))
    cell, not_taken = of("market_value", found), [gap for gap in found.gaps if gap.line == "shares_outstanding"]
    if taken:
        assert cell.value == cover * 120 * MILLION and not not_taken
        return
    assert found.get("shares_outstanding", None, FY2025.end) is None and len(not_taken) == 1
    assert (cell.value, cell.reason) == (None, M.NOT_REPORTED) and cell.detail.endswith("(part of: shares outstanding), 2025-12-31")
    assert cell.detail.startswith("a count of the shares of the whole company: ")
    assert ("may be one class of several" in cell.detail) == (average is not None) and ("no weighted average" in cell.detail) == (average is None)
    for name in ("enterprise_value", "ev_to_revenue", "price_to_earnings", "free_cash_flow_yield"):
        assert of(name, found).value is None, name


def test_any_of_the_three_names_of_the_weighted_shares_will_do() -> None:
    assert of("market_value", annual(**{COUNT: 10, "WeightedAverageNumberOfDilutedSharesOutstanding": 11})).value == 1200 * MILLION


def test_an_older_count_never_stands_in_for_a_newer_one_that_was_not_taken() -> None:
    quarter = {"Revenues": 300, "NetIncomeLoss": 40, "NetCashProvidedByUsedInOperatingActivities": 50, "Assets": 1500}
    for first, second, value in ((10, 4, None), (4, 10, 1200 * MILLION), (10, 11, 1320 * MILLION)):
        found = read(filing({**CORE, COUNT: first, AVERAGE: 10}),
                     filing({**quarter, COUNT: second, AVERAGE: 10}, "2026-01-01", "2026-02-28", "2026-03-01", "10-Q", 2))
        cell = of("market_value", found)
        assert cell.value == value, (first, second)
        if value is None:
            assert cell.reason == M.NOT_REPORTED and "may be one class of several (part of: shares outstanding), 2026-02-28" in cell.detail


# ── C1: preferred shares ───────────────────────────────────────────────────────────────────────────────────────────
def test_preferred_shares_are_taken_at_what_their_holders_are_owed() -> None:
    found = annual(PreferredStockValue=6, PreferredStockLiquidationPreferenceValue=700)
    assert amount("preferred_shares", found) == 700 and not found.get("preferred_shares", None, FY2025.end).last.note


def test_a_balance_sheet_amount_of_preferred_shares_says_so_in_enterprise_value() -> None:
    whole = {"DebtAndCapitalLeaseObligations": 400, **SHARES}
    par = of("enterprise_value", annual(PreferredStockValue=6, **whole))
    assert par.value == 1406 * MILLION and any("often par value only" in note for note in par.notes)  # 10 × 120 + 400 - 200 + 6
    owed = of("enterprise_value", annual(PreferredStockValue=6, PreferredStockLiquidationPreferenceValue=700, **whole))
    assert owed.value == 2100 * MILLION and not any("par value" in note for note in owed.notes)  # 1400 + 700


def test_preferred_shares_known_only_by_their_dividends_are_not_none() -> None:
    whole = {"DebtAndCapitalLeaseObligations": 400, **SHARES}
    for tag in ("DividendsPreferredStock", "DividendsPreferredStockCash", "PreferredStockDividendsIncomeStatementImpact"):
        cell = of("enterprise_value", annual(**{tag: 5}, **whole))
        assert (cell.value, cell.reason) == (None, M.NOT_REPORTED) and "only the dividends (part of: preferred shares), 2025-12-31" in cell.detail
        given = annual(**{tag: 5}, PreferredStockLiquidationPreferenceValue=700, **whole)
        assert of("enterprise_value", given).value == 2100 * MILLION and not any(gap.line == "preferred_shares" for gap in given.gaps)
        none = of("enterprise_value", annual(**{tag: 0}, **whole))
        assert none.value == 1400 * MILLION and "the filing has no line for preferred shares" in none.notes


def test_shares_are_counted_from_the_cover_only() -> None:
    cell = of("market_value", annual(CommonStockSharesOutstanding=10))  # some companies file their issued shares under this name
    assert (cell.value, cell.reason) == (None, M.NOT_REPORTED)


def test_a_later_report_with_only_the_par_value_does_not_replace_what_is_owed() -> None:
    first = filing({**CORE, "PreferredStockLiquidationPreferenceValue": 700})
    later = filing({"PreferredStockValue": 6}, filed="2026-05-01", form="10-Q", number=2)
    assert amount("preferred_shares", read(first, later)) == amount("preferred_shares", read(later, first)) == 700


# ── C2, C6: one-off items, none counted twice ──────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("tags, goodwill, others", [
    ({"AssetImpairmentCharges": 230, "GoodwillImpairmentLoss": 200}, 200, 30),
    ({"AssetImpairmentCharges": 200, "GoodwillImpairmentLoss": 200}, 200, 0),
    ({"ImpairmentOfLongLivedAssetsHeldForUse": 20, "ImpairmentOfIntangibleAssetsExcludingGoodwill": 10, "GoodwillImpairmentLoss": 200}, 200, 30),
    ({"ImpairmentOfIntangibleAssetsExcludingGoodwill": 10}, None, 10),
    ({"AssetImpairmentCharges": 30, "GoodwillImpairmentLoss": 200}, 200, None),  # the total is below its part: it does not hold it, and what it holds is not known
    ({"AssetImpairmentCharges": 230}, None, None),  # whether goodwill is in it is not known
    ({"RestructuringCostsAndAssetImpairmentCharges": 80}, None, None),
])
def test_an_impairment_is_never_in_two_items(tags: dict[str, int], goodwill: int | None, others: int | None) -> None:
    found = annual(**tags)
    assert (amount("goodwill_impairment", found), amount("asset_impairment", found), amount("restructuring", found)) == (goodwill, others, None)


def test_a_total_that_may_hold_goodwill_names_what_is_missing() -> None:
    cell = of("one_off_impairment", annual(AssetImpairmentCharges=230))
    assert cell.reason == M.NOT_REPORTED and cell.detail.startswith("impairment of goodwill, apart from the total of all impairments (part of: ")


def test_gains_on_assets_and_on_a_business_are_two_items() -> None:
    found = annual(GainLossOnDispositionOfAssets=5, GainLossOnSaleOfBusiness=90, IncomeTaxExpenseBenefit=0,
                   IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest=180)
    assert of("one_off_disposals", found).value == 5 * MILLION and of("one_off_business_sale", found).value == 90 * MILLION
    assert of("one_off_disposals", annual(GainLossOnSaleOfBusiness=90)).reason == M.NOT_REPORTED


def test_the_tax_rule_sees_both_gains() -> None:
    for line, name in (("disposal_gain", "disposals of assets"), ("business_gain", "the sale of a business")):  # 10.5 % against 0 % without 90
        found = calculate(REGISTRY, company(five_years({"income_tax": "18.9", line: 90})), "tax_rate_used", FY2025)
        assert found.value == Decimal("0.21") and name in found.notes[0]


# ── C3: a one-off item in the last twelve months ───────────────────────────────────────────────────────────────────
def with_one_off(**amounts: int | None) -> tuple[Company, Column]:
    """The half years of test_the_last_twelve_months, with impairments of goodwill in some of the three reports."""
    found = [*five_years({"goodwill_impairment": amounts.get("year")}), *half_years()]
    for name, start, end in (("half-2026", "2026-01-01", "2026-06-30"), ("half-2025", "2025-01-01", "2025-06-30")):
        of_report = next(figure.document for figure in found if figure.document.id == name)
        found += figures(of_report, start, end, {"goodwill_impairment": amounts.get(name.replace("-", "_"))})
    whole = company(found)
    last = whole.figures.last_twelve_months()
    assert last is not None and last.is_last_twelve_months
    return whole, last


def test_a_one_off_of_the_last_half_year_alone_is_weighed() -> None:
    whole, last = with_one_off(half_2026=300)
    # 60 / 200 = 30 %; without it (60 + 300 × 0.21) / (200 + 300) = 123 / 500 = 24.6 %: 5.4 points, so 21 %; 240 × 0.79 / 825
    found = calculate(REGISTRY, whole, "return_on_operating_assets", last)
    assert near(found.value, "0.229818182") and any("a one-off item: impairment of goodwill" in note for note in found.notes)
    absent = "impairment of goodwill is not named for 2025-01-01 to 2025-12-31 and 2025-01-01 to 2025-06-30, and counted without it"
    assert absent in found.notes
    cell = calculate(REGISTRY, whole, "one_off_goodwill", last)
    assert cell.value == 300 * MILLION and cell.notes == (absent,)


@pytest.mark.parametrize("amounts, value", [
    ({"year": 100, "half_2025": 40}, 60), ({"year": 100}, 100), ({"year": 100, "half_2026": 7, "half_2025": 40}, 67),
    ({"half_2026": 7, "half_2025": 40}, 7),  # the year does not name what its own first half did: 7 - 40 would be a gain that never was
    ({"half_2025": 40}, None), ({}, None),
])
def test_a_one_off_over_twelve_months_comes_from_the_reports_that_name_it(amounts: dict[str, int], value: int | None) -> None:
    whole, last = with_one_off(**amounts)
    cell = calculate(REGISTRY, whole, "one_off_goodwill", last)
    assert cell.value == (None if value is None else value * MILLION) and cell.reason == ("" if value else M.NOT_REPORTED)


def test_any_other_line_still_needs_all_three_parts() -> None:
    found = [figure for figure in [*five_years(), *half_years()] if (figure.line, figure.start) != ("operating_income", day("2026-01-01"))]
    whole = company(found)
    assert calculate(REGISTRY, whole, "operating_margin", whole.figures.last_twelve_months()).reason == M.NOT_REPORTED


# ── C4: the age of a share count and of a close ────────────────────────────────────────────────────────────────────
def test_a_share_count_older_than_the_balance_sheet_is_refused() -> None:
    old = replace(COVER, end=day("2019-10-18"))
    refused = calculate(REGISTRY, company([*five_years(), old], CLOSE), "price_to_earnings", FY2025)
    assert (refused.value, refused.reason) == (None, M.NOT_REPORTED) and "2019-10-18" in refused.detail and "2025-12-31" in refused.detail
    taken = calculate(REGISTRY, company([*five_years(), old, COVER], CLOSE), "price_to_earnings", FY2025)
    assert taken.value and "shares outstanding as of 2026-01-20" in taken.notes
    on_the_day = replace(COVER, end=FY2025.end)
    assert calculate(REGISTRY, company([*five_years(), on_the_day], CLOSE), "market_value", FY2025).value == 1200 * MILLION


def test_the_count_of_the_year_end_is_too_old_for_the_next_half_year() -> None:
    whole = company([*five_years(), *half_years(), COVER], Close(day("2026-09-01"), Decimal(120)))
    refused = calculate(REGISTRY, whole, "market_value", whole.figures.last_twelve_months())
    assert refused.reason == M.NOT_REPORTED and "2026-06-30" in refused.detail


def test_a_close_older_than_the_balance_sheet_is_no_price() -> None:
    before = calculate(REGISTRY, company([*five_years(), COVER], Close(day("2025-11-03"), Decimal(120))), "market_value", FY2025)
    assert before.reason == M.NO_PRICE and "2025-11-03" in before.detail


# ── C5: a failed check and a later report ──────────────────────────────────────────────────────────────────────────
def marked(later: dict[str, Any] | None, filed: str = "2026-05-01") -> tuple[str, ...]:
    """Net debt at the end of 2025, whose own report does not balance (900 + 600 against 1510), after a later report."""
    found = [*five_years({"total_assets": 1510, "non_current_assets": 910})]
    if later is not None:
        found += opening(2026, later, document("quarter-2026", filed, "quarterly"))
    whole = company(found, failed=audit.failed(audit.run(Figures(found), REGISTRY.lines)))
    result = calculate(REGISTRY, whole, "net_debt", FY2025)
    assert result.value == 200 * MILLION
    return tuple(check.name for check in result.failed_checks)


def test_the_mark_of_a_failed_check_outlives_a_report_that_only_repeats_the_figure() -> None:
    wrong = {"total_assets": 1510, "borrowings": 400, "cash_and_investments": 200}
    assert marked(None) == (audit.BALANCE,)
    assert marked(wrong) == (audit.BALANCE,)  # the later report cannot run the check
    assert marked({**wrong, "total_liabilities": 900, "equity_all": 600}) == (audit.BALANCE,) * 2  # it runs it and fails too
    assert marked({**wrong, "total_assets": 1500, "total_liabilities": 900, "equity_all": 600}) == ()  # it runs it and passes
    assert marked({**wrong, "total_assets": 1500, "total_liabilities": 900, "equity_all": 600}, filed="2026-01-15") == (audit.BALANCE,)  # an earlier one


def test_another_check_or_another_period_that_passes_clears_nothing() -> None:
    assert marked({"total_assets": 1510, "current_assets": 600, "non_current_assets": 910, "borrowings": 400, "cash_and_investments": 200}) == (audit.BALANCE,)


# ── C7, C9: which periods are the company's own ────────────────────────────────────────────────────────────────────
def test_one_stray_figure_over_twelve_months_makes_no_fiscal_year() -> None:
    whole = five_years()
    of_2025 = whole[-1].document
    stray = [*figures(of_2025, "2025-04-01", "2026-03-31", {"revenue": 1200}),  # as if a purchase had been owned from April
             *figures(of_2025, "2024-07-01", "2025-06-30", {"interest_expense": 20, "depreciation_amortisation": 50}),
             *figures(of_2025, "2026-01-01", "2026-02-10", {"buybacks": 9})]  # a payment after the year's end
    found = Figures([*whole, *stray])
    assert found.years == Figures(whole).years and found.last_twelve_months() == FY2025


def test_of_two_starts_the_year_is_the_one_most_core_flows_share() -> None:
    whole = five_years()
    odd = figures(whole[-1].document, "2025-01-05", "2025-12-31", {"revenue": 990, "net_income": 1})
    assert Figures([*whole, *odd]).years == Figures([*odd, *whole]).years == Figures(whole).years


def test_a_half_year_that_does_not_touch_the_last_stored_year_gives_no_twelve_months() -> None:
    gap = [figure for figure in [*five_years(), *half_years()] if figure.document.id != "annual-2025"]
    whole = company(gap)
    assert whole.figures.years[-1].fiscal_year == 2024 and whole.figures.last_twelve_months() is None
    assert [column.is_last_twelve_months for column in whole.figures.columns()] == [False] * 4
    row = M.compare(REGISTRY, {"A": whole, "B": company(five_years())}, "profitability", True).rows["operating_margin"]
    assert (row[0].value, row[0].reason) == (None, M.NOT_ENOUGH) and row[1].value


def test_a_moved_fiscal_year_is_read_and_gives_no_stale_twelve_months() -> None:
    first = filing(CORE)
    for form in ("10-KT", "10-KT/A"):
        moved = read(first, filing({**CORE, "Revenues": 240}, "2026-01-01", "2026-03-31", "2026-06-01", form, 3))
        assert [column.end for column in moved.years] == [FY2025.end] and moved.last_twelve_months() is None
        assert moved.get("revenue", day("2026-01-01"), day("2026-03-31")).last.document.amends == form.endswith("/A")


# ── C8: borrowings, their parts, and finance leases ────────────────────────────────────────────────────────────────
ADDED = "finance leases"


@pytest.mark.parametrize("tags, value, unsure", [
    ({"DebtAndCapitalLeaseObligations": 400}, 400, False),
    # the debt lines hold the finance leases by their name: the lease figure beside them is not added again
    ({"DebtCurrent": 50, "LongTermDebtAndCapitalLeaseObligations": 350, "FinanceLeaseLiability": 30}, 400, False),
    ({"ShortTermBorrowings": 20, "LongTermDebtAndCapitalLeaseObligationsCurrent": 30, "LongTermDebtAndCapitalLeaseObligations": 350,
      "FinanceLeaseLiabilityCurrent": 5, "FinanceLeaseLiabilityNoncurrent": 25}, 400, False),
    # the finance leases stand elsewhere, inside other liabilities: added, and said
    ({"CommercialPaper": 20, "LongTermDebtCurrent": 30, "LongTermDebtNoncurrent": 300, "FinanceLeaseLiability": 50}, 400, True),
    ({"ShortTermBorrowings": 20, "LongTermDebt": 330, "FinanceLeaseLiabilityCurrent": 10, "FinanceLeaseLiabilityNoncurrent": 40}, 400, True),
    ({"DebtCurrent": 50, "LongTermDebtNoncurrent": 310, "FinanceLeaseLiabilityNoncurrent": 40}, 400, True),
    ({"DebtLongtermAndShorttermCombinedAmount": 350, "FinanceLeaseLiability": 50}, 400, True),
    # both kinds of names stand: the one that is sure is taken
    ({"ShortTermBorrowings": 20, "LongTermDebt": 350, "FinanceLeaseLiability": 30, "LongTermDebtAndCapitalLeaseObligationsCurrent": 30,
      "LongTermDebtAndCapitalLeaseObligations": 350}, 400, False),
])
def test_borrowings_and_finance_leases(tags: dict[str, int], value: int, unsure: bool) -> None:
    found = annual(**tags)
    assert amount("borrowings", found) == value
    assert any(ADDED in note for note in of("net_debt", found).notes) == unsure


LONG = {"LongTermDebtCurrent": 30, "LongTermDebtNoncurrent": 300}


@pytest.mark.parametrize("tags, missing", [
    ({**LONG, "FinanceLeaseLiability": 50}, "short-term debt"),
    (LONG, "short-term debt"),  # the finance leases, not named either, could be left out and said: the short-term debt cannot
    ({**LONG, "ShortTermBorrowings": 20, "FinanceLeaseLiabilityCurrent": 5}, "finance leases"),  # named, and not their whole amount
    ({"LongTermDebtNoncurrent": 300, "ShortTermBorrowings": 20, "FinanceLeaseLiability": 50}, "long-term debt due within a year"),
])
def test_an_absent_part_is_named_and_not_counted_as_none(tags: dict[str, int], missing: str) -> None:
    cell = of("net_debt", annual(**tags))
    assert (cell.value, cell.reason) == (None, M.NOT_REPORTED) and cell.detail == f"{missing} (part of: borrowings), 2025-12-31"


# a balance sheet whose lines are all named: current liabilities 330 = 30 + 200 + 60 + 40, all liabilities 690 = 330 + 300 + 60
NAMED = {**LONG, "AccountsPayableCurrent": 200, "ContractWithCustomerLiabilityCurrent": 60, "EmployeeRelatedLiabilitiesCurrent": 40, "LiabilitiesCurrent": 330,
         "DeferredIncomeTaxLiabilitiesNet": 60, "Liabilities": 690}
LEASES = {**NAMED, "FinanceLeaseLiability": 50}
NONE = "and its balance sheet adds up without it: counted as none"


@pytest.mark.parametrize("tags, value, absent", [
    (LEASES, 380, ["short-term debt"]),
    (NAMED, 330, ["short-term debt", "finance leases"]),
    ({**LEASES, "OtherLiabilitiesCurrent": 25, "LiabilitiesCurrent": 355}, 380, ["short-term debt"]),
    # a note beside the sheet: the employees' part is inside the accrued line, and the sum holds without it
    ({**LEASES, "AccruedLiabilitiesCurrent": 40}, 380, ["short-term debt"]),
])
def test_a_missing_part_is_none_where_the_balance_sheet_adds_up_without_it(tags: dict[str, int], value: int, absent: list[str]) -> None:
    found = annual(**tags)
    notes = of("net_debt", found).notes
    assert amount("borrowings", found) == value and all(any(f"the filing names no {part}, {NONE}" in note for note in notes) for part in absent)


@pytest.mark.parametrize("tags, missing", [
    # 20 of short-term debt under a name of the company's own: the sum is short by it; also by one million; and without a subtotal
    ({**LEASES, "LiabilitiesCurrent": 350, "Liabilities": 710}, "short-term debt"),
    ({**LEASES, "LoansFromFriends": 20, "LiabilitiesCurrent": 350}, "short-term debt"),
    ({**LEASES, "LiabilitiesCurrent": 331}, "short-term debt"),
    ({**LEASES, "LiabilitiesCurrent": 329}, "short-term debt"),
    ({tag: value for tag, value in LEASES.items() if tag != "LiabilitiesCurrent"}, "short-term debt"),
])
def test_a_missing_part_stays_missing_where_the_sum_proves_nothing(tags: dict[str, int], missing: str) -> None:
    cell = of("net_debt", annual(**tags))
    assert (cell.value, cell.reason) == (None, M.NOT_REPORTED) and cell.detail.startswith(f"{missing} (part of: borrowings)")


# ── finance leases that are not named, and nothing proves that there are none (the owner, 2026-12-30) ──
UNNAMED = "finance leases are not named in this filing"
# short-term debt 20, long-term debt 30 + 300; an accrued line of 40 that may hold finance leases; operating leases of 90 that cost 50 a year
ACCRUED = {**NAMED, "ShortTermBorrowings": 20, "AccruedLiabilitiesCurrent": 40, "LiabilitiesCurrent": 350, "Liabilities": 710,
           "OperatingLeaseLiability": 90, "OperatingLeaseCost": 50}


def test_debt_that_is_named_is_shown_without_finance_leases_that_are_not_and_says_so() -> None:
    """By hand: borrowings 20 + 30 + 300 = 350; net debt 350 - 200 = 150; EBITDA 200 + 50 = 250, so 150 / 250 = 0.6. Adjusted for leases:
    150 + 90 = 240 over 250 + 50 = 300, so 0.8. Net operating assets 1500 - 200 - (710 - 350) = 940."""
    found = annual(**ACCRUED)
    by_hand = {"net_debt": 150 * MILLION, "net_debt_leases": 240 * MILLION, "net_debt_to_ebitda": Decimal("0.6"), "net_debt_to_ebitda_leases": Decimal("0.8"),
               "net_operating_assets": 940 * MILLION}
    assert amount("borrowings", found) == 350 and found.get("borrowings", None, FY2025.end).last.stand_in
    for measure, value in by_hand.items():
        cell = of(measure, found)
        assert (cell.value, cell.reason) == (value, "") and UNNAMED in cell.notes, measure
        assert not any("counted as none" in note or "were added" in note for note in cell.notes), measure  # nothing was proven, nothing added
    assert UNNAMED not in of("ebitda_leases", found).notes and UNNAMED not in of("cover", annual(**ACCRUED, InterestExpense=20)).notes


@pytest.mark.parametrize("tags, value", [
    # every line of all liabilities must be named, and none of them may hold the leases unnamed: here the sums prove nothing
    ({**NAMED, "ShortTermBorrowings": 0, "Liabilities": 740}, 330),
    ({**NAMED, "ShortTermBorrowings": 0, "LiabilitiesCurrent": 340, "Liabilities": 700}, 330),
    ({**NAMED, "ShortTermBorrowings": 0, "OtherLiabilitiesNoncurrent": 50, "Liabilities": 740}, 330),
    ({**NAMED, "ShortTermBorrowings": 0, "OtherLiabilitiesCurrent": 25, "LiabilitiesCurrent": 355, "Liabilities": 715}, 330),
    ({**NAMED, "ShortTermBorrowings": 0, "AccruedLiabilitiesCurrent": 40}, 330),
    ({**LONG, "ShortTermBorrowings": 20}, 350),  # no subtotal at all
    ({"DebtCurrent": 50, "LongTermDebtNoncurrent": 310}, 360),  # the leases due later
    ({"DebtLongtermAndShorttermCombinedAmount": 350}, 350),  # a total whose name does not say: nothing was added to it
])
def test_unnamed_finance_leases_leave_the_named_debt_with_its_note_and_nothing_else(tags: dict[str, int], value: int) -> None:
    found = annual(**tags)
    assert amount("borrowings", found) == value and found.get("borrowings", None, FY2025.end).last.note == UNNAMED
    assert of("net_debt", found).notes == (UNNAMED,)


def test_a_proof_that_there_are_none_comes_before_the_note_that_they_are_not_named() -> None:
    notes = of("net_debt", annual(**NAMED)).notes
    assert any(f"the filing names no finance leases, {NONE}" in note for note in notes) and UNNAMED not in notes
    assert UNNAMED not in of("net_debt", annual(**LEASES)).notes and UNNAMED not in of("net_debt", annual(DebtAndCapitalLeaseObligations=400)).notes


def test_debt_without_its_unnamed_leases_never_replaces_a_figure_given_with_them() -> None:
    first = filing({**CORE, "DebtAndCapitalLeaseObligations": 400})
    later = filing({**LONG, "ShortTermBorrowings": 20, "AccruedLiabilitiesCurrent": 40}, filed="2026-05-01", form="10-Q", number=2)
    for found in (read(first, later), read(later, first)):
        assert amount("borrowings", found) == 400 and not of("net_debt", found).restated and UNNAMED not in of("net_debt", found).notes
    assert amount("borrowings", read(later)) == 350  # alone it is all there is


def test_among_stand_ins_the_one_that_leaves_a_part_out_unproven_is_the_last_choice() -> None:
    """A report whose sheet adds up without short-term debt and that names its leases: 380, a stand-in. A later one repeats the day with
    the debt and an accrued line, without the lease note: 330, "not named". The 380 stays, whichever was read first."""
    first = filing({**CORE, **LEASES})
    later = filing({**NAMED, "AccruedLiabilitiesCurrent": 40, "ShortTermBorrowings": 0}, filed="2026-05-01", form="10-Q", number=2)
    for found in (read(first, later), read(later, first)):
        given = {figure.document.kind: figure for figure in found.all if figure.line == "borrowings"}
        assert (given["annual"].stand_in, given["annual"].weak, given["quarterly"].stand_in, given["quarterly"].weak) == (True, False, True, True)
        assert amount("borrowings", found) == 380 and UNNAMED not in of("net_debt", found).notes and not of("net_debt", found).restated
    assert amount("borrowings", read(later)) == 330


# ── a piece under a wider or a less sure name (the SEC's answers for the ten, 2026-12-30) ──
WIDER = "cash is taken from a name that would also hold restricted cash; the filing names no restricted cash"
PLAIN = {tag: value for tag, value in CORE.items() if tag != "CashCashEquivalentsAndShortTermInvestments"}
SHEET = {**PLAIN, "DebtAndCapitalLeaseObligations": 400, "InventoryNet": 70, "ReceivablesNetCurrent": 30, "AssetsCurrent": 220}


def test_cash_under_the_name_that_would_hold_restricted_cash_is_taken_only_where_none_is_named() -> None:
    """By hand: cash 120 under the wider name; with 70 + 30 it is the 220 of current assets, so no short-term investments; net debt 280."""
    wide = "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"
    found = read(filing({**SHEET, wide: 120}))
    assert NAMES.parts["cash_by_wider_name"].unless[0] == "CashAndCashEquivalentsAtCarryingValue"
    assert amount("cash", found) == 120 and found.get("cash", None, FY2025.end).last.stand_in and found.get("cash", None, FY2025.end).last.note == WIDER
    assert of("net_debt", found).value == 280 * MILLION and of("net_debt", found).notes == (f"{WIDER}; the filing names no short-term investments, {NONE}",)
    for restricted in NAMES.parts["cash_by_wider_name"].unless[1:]:  # the wider name does hold something else: no figure, and the cell says which
        empty = read(filing({**SHEET, wide: 120, restricted: 5}))
        assert amount("cash", empty) is None and of("net_debt", empty).value is None, restricted
    own = read(filing({**SHEET, wide: 125, "CashAndCashEquivalentsAtCarryingValue": 120, "RestrictedCashAndCashEquivalents": 5, "AssetsCurrent": 220}))
    assert amount("cash", own) == 120 and not own.get("cash", None, FY2025.end).last.note  # the plain name always comes first
    later = filing({wide: 125}, filed="2026-05-01", form="10-Q", number=2)  # a later report gives the day only under the wider name
    for both in (read(filing({**SHEET, "CashAndCashEquivalentsAtCarryingValue": 120}), later), read(later, filing({**SHEET, "CashAndCashEquivalentsAtCarryingValue": 120}))):
        assert amount("cash", both) == 120


def test_equity_without_a_line_of_its_own_is_the_total_less_the_outside_owners_and_no_check_runs_on_it() -> None:
    total = {"StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest": 600, "MinorityInterest": 30}
    found = annual(**total)
    equity = found.get("equity", None, FY2025.end).last
    assert (equity.value, equity.stand_in, equity.is_added_up) == (570 * MILLION, True, True) and "total equity less the non-controlling interests" in equity.note
    adds_up = [check for check in audit.run(found, REGISTRY.lines) if check.name == audit.subtotal_name(REGISTRY.lines["equity_all"])]
    assert [(check.status, check.because) for check in adds_up] == [(audit.NOT_CHECKED, "Shareholders' equity is not in this document")]
    assert amount("equity", annual(**total, StockholdersEquity=565)) == 565  # its own line comes first, also when it differs
    assert amount("equity", annual(StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest=600)) is None  # no outside owners named: not worked out


def test_short_term_investments_of_two_kinds_are_added_and_said() -> None:
    """By hand: current assets 300 = cash 120 + debt securities 60 + equity securities 20 + inventory 70 + receivables 30. Only that sum
    proves that the equity securities are current: the name does not say it (the review of 2026-12-30)."""
    tags = {**PLAIN, "CashAndCashEquivalentsAtCarryingValue": 120, "DebtAndCapitalLeaseObligations": 400, "InventoryNet": 70, "ReceivablesNetCurrent": 30}
    found = read(filing({**tags, "DebtSecuritiesCurrent": 60, "EquitySecuritiesFvNi": 20, "AssetsCurrent": 300}))
    cell = of("net_debt", found)
    assert cell.value == 200 * MILLION and len(cell.notes) == 1 and "whose name does not say that all of them are current" in cell.notes[0]
    assert found.get("cash_and_investments", None, FY2025.end).last.stand_in
    # 15 of the equity securities are long-term: current assets are 285. No subtotal at all. Both: nothing is proven, and net debt is not 15 too low
    for unproven in ({"AssetsCurrent": 285}, {}, {"AssetsCurrent": 301}):
        empty = of("net_debt", read(filing({**tags, "DebtSecuritiesCurrent": 60, "EquitySecuritiesFvNi": 20, **unproven})))
        assert (empty.value, empty.detail) == (None, "current debt and equity securities (part of: cash and short-term investments), 2025-12-31"), unproven
    for one in ("DebtSecuritiesCurrent", "EquitySecuritiesFvNi"):  # one of the two alone is not the short-term investments
        assert of("net_debt", read(filing({**tags, one: 60, "AssetsCurrent": 280}))).value is None
    assert of("net_debt", read(filing({**tags, "DebtSecuritiesCurrent": 60, "EquitySecuritiesFvNi": 20, "ShortTermInvestments": 70}))).value == 210 * MILLION


EARLIER = day("2024-12-31")


def two_days(now: dict[str, int], before: dict[str, int], names: registry.Mapping = NAMES) -> Figures:
    """One annual report with two balance sheets: the year's end, and the end of the year before."""
    return read(filing({**PLAIN, **now}), filing(before, start="2024-01-01", end="2024-12-31"), names=names)


def test_not_named_in_this_filing_is_judged_over_the_whole_filing() -> None:
    """The review of 2026-12-30 (Meta's annual report names its finance leases for the newest day only): a report that names them for one
    day does name them. The other day is a missing amount with its reason, not debt "without leases that are not named"."""
    debt = {**LONG, "ShortTermBorrowings": 20, "AccruedLiabilitiesCurrent": 40}
    found = two_days({**debt, "FinanceLeaseLiability": 50}, debt)
    assert amount("borrowings", found) == 400 and found.get("borrowings", None, EARLIER) is None
    assert [gap.missing for gap in found.gaps if (gap.line, gap.end) == ("borrowings", EARLIER)] == [("finance leases",)]
    half = two_days({**debt, "FinanceLeaseLiabilityNoncurrent": 40}, debt)  # one half named for one day: named, and no amount for either day
    assert amount("borrowings", half) is None and half.get("borrowings", None, EARLIER) is None
    none = two_days(debt, debt)  # named for no day: the debt that is named, with the note, for both
    assert [none.get("borrowings", None, at).last.note for at in (FY2025.end, EARLIER)] == [UNNAMED, UNNAMED]


def test_the_wider_name_of_cash_is_judged_over_the_whole_filing() -> None:
    """The review of 2026-12-30 (Boeing's annual report gives an old day only under the wider name, and names restricted cash elsewhere):
    a report that has the plain name of cash, or names restricted cash, for any day gives no cash under the wider name for another."""
    wide = "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"
    for elsewhere in ({"CashAndCashEquivalentsAtCarryingValue": 120}, {"CashAndCashEquivalentsAtCarryingValue": 120, "RestrictedCashAndCashEquivalents": 5},
                      {wide: 125, "RestrictedCashAndCashEquivalents": 5}):
        found = two_days({**SHEET, **elsewhere}, {wide: 95})
        assert found.get("cash", None, EARLIER) is None, elsewhere
    found = two_days({**SHEET, wide: 120}, {wide: 95})
    assert found.get("cash", None, EARLIER).last.value == 95 * MILLION and found.get("cash", None, EARLIER).last.note == WIDER
    equity = {"StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest": 600, "MinorityInterest": 30}
    assert two_days({**equity, "StockholdersEquity": 570}, equity).get("equity", None, EARLIER) is None  # the same for equity worked out
    assert two_days(equity, equity).get("equity", None, EARLIER).last.value == 570 * MILLION


def test_current_finance_leases_beside_the_debt_due_within_a_year_are_added_and_said() -> None:
    """The review of 2026-12-30 (Tesla prints its debt due within a year without the finance leases due then): by hand 50 + 5 + 310 + 35 = 400.
    The name of the debt line does not say whether it holds them, so the figure is a stand-in and says that they may be counted twice."""
    found = annual(DebtCurrent=50, LongTermDebtNoncurrent=310, FinanceLeaseLiabilityCurrent=5, FinanceLeaseLiabilityNoncurrent=35)
    debt = found.get("borrowings", None, FY2025.end).last
    assert debt.value == 400 * MILLION and debt.stand_in and not debt.weak and "if it does, they are counted twice" in debt.note
    assert debt.place == "DebtCurrent + FinanceLeaseLiabilityCurrent + LongTermDebtNoncurrent + FinanceLeaseLiabilityNoncurrent"
    sure = annual(DebtCurrent=55, LongTermDebtAndCapitalLeaseObligations=345, FinanceLeaseLiabilityCurrent=5)  # names that hold the leases: nothing is added
    assert amount("borrowings", sure) == 400 and not sure.get("borrowings", None, FY2025.end).last.stand_in
    assert amount("borrowings", annual(DebtCurrent=50, LongTermDebtNoncurrent=310, FinanceLeaseLiabilityCurrent=5)) is None  # the later half has no amount


def test_only_finance_leases_and_amortisation_beside_depreciation_can_be_left_out_as_not_named() -> None:
    """The owner's rule for finance leases, and since 2026-12-30 the same for depreciation alone (decided for the owner). Nothing else."""
    assert {name: part.if_unnamed for name, part in NAMES.parts.items() if part.if_unnamed} == {
        "finance_leases": UNNAMED, "finance_leases_later": UNNAMED,
        "amortisation_beside_depreciation": "only depreciation is named in this filing; amortisation is not in it"}
    for figure in annual(**ACCRUED).all:
        assert is_stand_in(figure.place, figure.note, NAMES) == figure.stand_in, figure.line  # a stored figure is known as a stand-in from its note


@pytest.mark.parametrize("tags", [
    {**NAMED, "FinanceLeaseLiabilityCurrent": 40},  # there are finance leases, only their total is not known
    {"DebtCurrent": 50, "LongTermDebt": 330, "FinanceLeaseLiability": 50},  # the short-term debt stands under another name
    {**LEASES, "OtherShortTermBorrowings": 20},
    {**LEASES, "DebtCurrent": 30},  # also where the sum holds: a total of the short debt is there, and it is not known what is in it
    {"FinanceLeaseLiability": 50},
])
def test_a_part_that_is_there_is_never_none(tags: dict[str, int]) -> None:
    assert amount("borrowings", annual(**tags)) is None


def test_leases_due_later_are_none_only_where_all_liabilities_add_up() -> None:
    tags = {tag: value for tag, value in NAMED.items() if tag != "LongTermDebtCurrent"}
    tags |= {"DebtCurrent": 30, "LongTermDebtCurrent": 30}
    found = annual(**tags)
    assert amount("borrowings", found) == 330 and "no finance leases due later than in a year" in "".join(of("net_debt", found).notes)
    for unsure in ({"OtherLiabilitiesNoncurrent": 50, "Liabilities": 740}, {"Liabilities": 740}):  # they may lie in there: not none, and said
        found = annual(**{**tags, **unsure})
        assert amount("borrowings", found) == 330 and of("net_debt", found).notes == ("finance leases are not named in this filing",)


def test_a_way_without_a_gap_comes_before_a_part_counted_as_none() -> None:
    assert amount("borrowings", annual(**LEASES, LongTermDebt=330, DebtLongtermAndShorttermCombinedAmount=350)) == 400  # 350 + 50, not 330 + 50


def test_short_term_investments_and_current_assets_that_add_up() -> None:
    plain = {tag: value for tag, value in CORE.items() if tag != "CashCashEquivalentsAndShortTermInvestments"}
    tags = {**plain, "CashAndCashEquivalentsAtCarryingValue": 120, "DebtAndCapitalLeaseObligations": 400, "InventoryNet": 70, "ReceivablesNetCurrent": 30}
    said = of("net_debt", read(filing({**tags, "AssetsCurrent": 220})))
    assert said.value == 280 * MILLION and said.notes == (f"the filing names no short-term investments, {NONE}",)
    for more in ({}, {"AssetsCurrent": 300}, {"AssetsCurrent": 300, "TreasuryBillsWeBought": 80}):  # no subtotal, a sum that is short, a name of its own
        empty = of("net_debt", read(filing({**tags, **more})))
        assert (empty.value, empty.detail) == (None, "short-term investments (part of: cash and short-term investments), 2025-12-31")
    for tag in ("ShortTermInvestments", "MarketableSecuritiesCurrent"):
        assert of("net_debt", read(filing({**tags, tag: 80, "AssetsCurrent": 220}))).value == 200 * MILLION


def test_only_the_lines_the_owner_named_can_count_as_none() -> None:
    assert {name for name, part in NAMES.parts.items() if part.adds_up} == {"short_term_investments", "short_term_debt", "finance_leases", "finance_leases_later"}
    later = {tag: value for tag, value in LEASES.items() if tag != "LongTermDebtCurrent"}
    assert amount("borrowings", annual(**{**later, "LiabilitiesCurrent": 300})) is None  # debt due within a year is not one of them


# ── interest that is not printed as one line ───────────────────────────────────────────────────────────────────────
def test_cover_uses_the_interest_on_debt_and_on_finance_leases() -> None:
    assert of("cover", annual(InterestExpenseDebt=16, FinanceLeaseInterestExpense=4)).value == 10  # 200 / (16 + 4)
    assert of("cover", annual(InterestExpense=20, InterestExpenseDebt=16, FinanceLeaseInterestExpense=4)).value == 10
    for more in ({}, NAMED):
        cell = of("cover", annual(InterestExpenseDebt=16, **more))
        assert (cell.value, cell.reason) == (None, M.NOT_REPORTED) and cell.detail.startswith("interest on finance leases (part of: interest expense)")


def test_interest_expense_is_the_net_interest_before_the_interest_income() -> None:
    lease_note = {"InterestExpenseDebt": 16, "FinanceLeaseInterestExpense": 3}
    assert of("cover", annual(InvestmentIncomeInterest=5, InterestIncomeExpenseNonoperatingNet=-15, **lease_note)).value == 10  # 200 / (15 + 5)
    assert amount("interest_expense", annual(InvestmentIncomeInterest=30, InterestIncomeExpenseNonoperatingNet=10)) == 20  # more income than expense
    assert amount("interest_expense", annual(InterestExpense=21, InvestmentIncomeInterest=5, InterestIncomeExpenseNonoperatingNet=-15)) == 21
    assert amount("interest_expense", annual(InvestmentIncomeInterest=5, InterestIncomeExpenseNonoperatingNet=9)) is None  # the net holds more than interest


def test_depreciation_and_amortisation_are_added_only_without_a_total_and_said() -> None:
    parts = {"Depreciation": 30, "AmortizationOfIntangibleAssets": 10}
    assert amount("depreciation_amortisation", annual(**parts)) == 50 and not of("ebitda", annual(**parts)).notes
    without = {tag: value for tag, value in CORE.items() if tag != "DepreciationAndAmortization"}
    added = of("ebitda", read(filing({**without, **parts})))
    assert added.value == 240 * MILLION and "names no total of depreciation and amortisation" in added.notes[0]
    # Depreciation alone (decided for the owner on 2026-12-30): shown, as a stand-in that says what is not in it, and EBITDA carries the note
    alone = read(filing({**without, "Depreciation": 30}))
    line = alone.get("depreciation_amortisation", FY2025.start, FY2025.end).last
    assert line.stand_in and line.weak and line.place == "Depreciation"
    # a later report that names depreciation alone does not replace an earlier one that named the amortisation too (Tesla's 2021)
    both = read(filing({**without, **parts}), filing({"Depreciation": 30}, filed="2027-02-01", number=2))
    assert amount("depreciation_amortisation", both) == 40 and "were added" in both.get("depreciation_amortisation", FY2025.start, FY2025.end).last.note
    assert (of("ebitda", alone).value, of("ebitda", alone).notes) == (230 * MILLION, ("only depreciation is named in this filing; amortisation is not in it",))
    # the filing does name amortisation, or a total, for another period: this year's is a missing amount, and "only depreciation" would be false
    for elsewhere in ("AmortizationOfIntangibleAssets", "DepreciationDepletionAndAmortization"):
        other = read(filing({**without, "Depreciation": 30}), filing({elsewhere: 9}, start="2024-01-01", end="2024-12-31"))
        assert of("ebitda", other).value is None, elsewhere


def test_long_term_debt_under_the_name_of_the_whole_is_the_later_part_only_where_the_liabilities_prove_it() -> None:
    """Tesla (print: "Debt and finance leases, net of current portion" beside its own current line) files the later part as LongTermDebt,
    which by its definition holds the part due within a year too. By hand: liabilities 1,000 = current 400 + long-term debt 310 + finance
    leases due later 40 + other 250, so 310 is not in the current 400; borrowings 50 + 310 + 40 = 400."""
    sheet = {"DebtCurrent": 50, "LongTermDebt": 310, "FinanceLeaseLiabilityNoncurrent": 40, "LiabilitiesCurrent": 400, "OtherLiabilitiesNoncurrent": 250}
    found = annual(**sheet, Liabilities=1000)
    debt = found.get("borrowings", None, FY2025.end).last
    assert debt.value == 400 * MILLION and not debt.stand_in and "all liabilities equal the current ones plus it" in debt.note
    assert debt.place == "DebtCurrent + LongTermDebt + FinanceLeaseLiabilityNoncurrent"
    assert amount("borrowings", annual(**sheet, Liabilities=1000, FinanceLeaseLiabilityCurrent=5)) == 405  # and the current leases beside the debt
    # 30 of the 310 are due within a year and stand in the current 400: liabilities are 970, nothing is proven, and no sum counts the 30 twice
    for unproven in ({"Liabilities": 970}, {}, {"Liabilities": 1001}):
        assert amount("borrowings", annual(**sheet, **unproven)) is None, unproven


def test_a_sum_that_would_also_fit_with_the_whole_debt_proves_nothing() -> None:
    """The second review of 2026-12-30. LongTermDebt 310 is the WHOLE debt, 30 of it due within a year and inside the current 400 (DebtCurrent 50).
    True liabilities 1,000 = current 400 + later debt 280 + finance leases 40 + other 250 + income taxes due later 30; true borrowings 20 + 310
    + 40 = 370. Leaving the 30 out, 400 + 310 + 40 + 250 is 1,000 too, "to the dollar": that sum must not prove 400."""
    sheet = {"DebtCurrent": 50, "LongTermDebt": 310, "FinanceLeaseLiabilityNoncurrent": 40, "LiabilitiesCurrent": 400, "OtherLiabilitiesNoncurrent": 250, "Liabilities": 1000}
    assert amount("borrowings", annual(**sheet)) == 400  # nothing is left out: proven, as before
    for left_out in (30, 50, 1):  # a line left out that is no more than the debt due within a year
        assert amount("borrowings", annual(**sheet, AccruedIncomeTaxesNoncurrent=left_out)) is None, left_out
    assert amount("borrowings", annual(**sheet, AccruedIncomeTaxesNoncurrent=51)) == 400  # more than could be due within a year: it is inside "other"
    two = {"AccruedIncomeTaxesNoncurrent": 20, "DeferredIncomeTaxLiabilitiesNet": 25}  # the smallest amount they can add to is 20
    assert amount("borrowings", annual(**{**sheet, "DebtCurrent": 19}, **two)) == 369 and amount("borrowings", annual(**{**sheet, "DebtCurrent": 20}, **two)) is None
    # two choices fit (the leases 40, or the taxes 40): no proof, also where the debt due within a year is small
    assert amount("borrowings", annual(**{**sheet, "DebtCurrent": 5}, AccruedIncomeTaxesNoncurrent=40)) is None
    # the same for the two kinds of securities: current assets 315 fit with the unbilled 15 as well as with the prepaid 15
    tags = {**PLAIN, "CashAndCashEquivalentsAtCarryingValue": 120, "DebtAndCapitalLeaseObligations": 400, "InventoryNet": 70, "ReceivablesNetCurrent": 30,
            "DebtSecuritiesCurrent": 60, "EquitySecuritiesFvNi": 20, "AssetsCurrent": 300}
    assert of("net_debt", read(filing(tags))).value == 200 * MILLION and of("net_debt", read(filing({**tags, "AssetsCurrent": 315, "PrepaidExpenseCurrent": 15, "UnbilledContractsReceivable": 15}))).value is None


def test_temporary_equity_of_the_parent_is_left_out_of_liabilities_worked_out_and_of_the_outside_owners_shares() -> None:
    """By hand: liabilities and equity 1,500, equity 570, non-controlling 25, the parent's temporary equity 5: liabilities 900. With a whole
    temporary equity of 9, 4 are the outside owners', and liabilities are 1,500 - 570 - 25 - 4 - 5 = 896."""
    sheet = {"LiabilitiesAndStockholdersEquity": 1500, "StockholdersEquity": 570, "MinorityInterest": 25, "TemporaryEquityCarryingAmountAttributableToParent": 5}
    found = annual(**sheet)
    assert amount("total_liabilities", found) == 900 and amount("temporary_equity", found) == 5 and found.get("redeemable_interests", None, FY2025.end) is None
    whole = annual(**sheet, TemporaryEquityCarryingAmountIncludingPortionAttributableToNoncontrollingInterests=9)
    assert amount("redeemable_interests", whole) == 4 and amount("total_liabilities", whole) == 896
    for equity in ({"StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest": 595}, {"StockholdersEquity": 595, "MinorityInterest": 0}):
        rest = {tag: value for tag, value in sheet.items() if tag not in ("StockholdersEquity", "MinorityInterest")}
        assert amount("total_liabilities", annual(**rest, **equity)) == 900, equity
    only = {tag: value for tag, value in sheet.items() if tag != "MinorityInterest"}
    assert amount("total_liabilities", annual(**only)) == 925  # 1,500 - 570 - 5


def test_convertible_preferred_shares_under_their_own_name_are_read_at_their_balance_sheet_amount() -> None:
    """Alphabet's shares of 2026 (18,023 inside its equity, as printed): without the name, enterprise value was short by them."""
    shares = annual(ConvertiblePreferredStockNonredeemableOrRedeemableIssuerOptionValue=18).get("preferred_shares", None, FY2025.end).last
    assert shares.value == 18 * MILLION and shares.stand_in and "balance-sheet amount" in shares.note


# ── a redeemable interest that stands outside equity ───────────────────────────────────────────────────────────────
OUTSIDE = {"LiabilitiesAndStockholdersEquity": 1500, "StockholdersEquity": 570, "MinorityInterest": 25, "RedeemableNoncontrollingInterestEquityCarryingAmount": 5}


@pytest.mark.parametrize("equity", [
    OUTSIDE, {**OUTSIDE, "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest": 595},
    {**{tag: value for tag, value in OUTSIDE.items() if not tag.startswith("Redeemable")},
     "TemporaryEquityCarryingAmountIncludingPortionAttributableToNoncontrollingInterests": 5},
])
def test_liabilities_that_are_not_printed_leave_out_every_outside_interest(equity: dict[str, int]) -> None:
    found = annual(**equity)
    assert amount("total_liabilities", found) == 900 and amount("redeemable_interests", found) == 5  # 1500 - 570 - 25 - 5


def test_the_balance_check_and_enterprise_value_see_the_redeemable_interest() -> None:
    def balance(**tags: int) -> audit.Check:
        return next(check for check in audit.run(annual(**{**OUTSIDE, "Liabilities": 900, **tags}), REGISTRY.lines) if check.name == audit.BALANCE)

    assert balance().status == audit.PASSED and balance(RedeemableNoncontrollingInterestEquityCarryingAmount=9).difference == -4 * MILLION
    found = of("enterprise_value", annual(**OUTSIDE, **{"DebtAndCapitalLeaseObligations": 400, **SHARES}))
    assert found.value == 1430 * MILLION  # 1200 + 400 - 200 + 25 + 5


def test_temporary_equity_is_read_under_its_name_and_changes_no_other_line() -> None:
    sheet = {"StockholdersEquity": 570, "MinorityInterest": 25, "Liabilities": 900}  # assets 1,500 = 900 + 570 + 25 + 5

    def balance(**tags: int) -> audit.Check:
        return next(check for check in audit.run(annual(**sheet, **tags), REGISTRY.lines) if check.name == audit.BALANCE)

    found = annual(**sheet, TemporaryEquityCarryingAmountAttributableToParent=5)
    assert amount("temporary_equity", found) == 5 and amount("equity", found) == 570 and amount("total_liabilities", found) == 900
    assert balance(TemporaryEquityCarryingAmountAttributableToParent=5).status == audit.PASSED
    assert (balance().status, balance().difference) == (audit.FAILED, 5 * MILLION)
    assert balance(TemporaryEquityCarryingAmountAttributableToParent=8).status == audit.FAILED  # three more than a unit of rounding: a balance sheet that truly does not balance


def test_an_amount_smaller_than_its_own_part_is_not_read_as_the_non_current_liabilities() -> None:
    """Procter & Gamble files 569 under LiabilitiesNoncurrent beside a long-term debt of 23,537. By hand: liabilities 900 = current 400 + later
    500, of which long-term debt 310. An amount below 310 cannot be the later liabilities; one that is merely wrong still fails."""
    name = audit.subtotal_name(REGISTRY.lines["total_liabilities"])

    def parts(later: int, **tags: int) -> tuple[Figures, audit.Check]:
        found = annual(Liabilities=900, LiabilitiesCurrent=400, LiabilitiesNoncurrent=later, **tags)
        return found, next(check for check in audit.run(found, REGISTRY.lines) if check.name == name)

    found, check = parts(20, LongTermDebtNoncurrent=310)
    said = "non-current liabilities: the amount filed as LiabilitiesNoncurrent is smaller than its own part LongTermDebtNoncurrent, so it is not read as non-current liabilities"
    assert found.get("non_current_liabilities", None, FY2025.end) is None
    assert [gap.missing for gap in found.gaps if gap.line == "non_current_liabilities"] == [(said,)]
    assert (check.status, check.because) == (audit.NOT_CHECKED, f"Non-current liabilities is not in this document: {said}")
    assert parts(500, LongTermDebtNoncurrent=310)[1].status == audit.PASSED
    for wrong, difference in ((480, -20), (310, -190), (520, 20)):  # wrong by a plausible amount, and not below its part: read, and the check fails
        check = parts(wrong, LongTermDebtNoncurrent=310)[1]
        assert (check.status, check.difference) == (audit.FAILED, difference * MILLION), wrong
    assert parts(20)[1].status == audit.FAILED  # no part is named that proves anything: read as filed, and it fails
    for part in NAMES.parts["later_liabilities"].not_below:
        assert parts(20, **{part: 21})[1].status == audit.NOT_CHECKED, part


# ── a year recast by the next report ───────────────────────────────────────────────────────────────────────────────
def test_a_recast_depreciation_is_shown_as_restated_with_both_values() -> None:
    first = filing({**CORE, "DepreciationAndAmortization": 60})
    later = filing({"DepreciationAndAmortization": 50}, filed="2027-02-01", number=2)
    found = of("ebitda", read(later, first))
    assert found.value == 250 * MILLION and found.restated
    [recast] = [reported for reported in found.figures if reported.restated]
    assert (recast.first.value, recast.last.value, recast.last.document.filed) == (60 * MILLION, 50 * MILLION, day("2027-02-01"))


# ── negative equity, negative bases ────────────────────────────────────────────────────────────────────────────────
def test_negative_equity_balances_and_a_negative_base_gives_the_reason() -> None:
    found = [*year(2024, Y2025), *year(2025, {**Y2025, "total_liabilities": 1540, "equity_all": -40, "equity": -70})]
    balance = [check for check in audit.run(Figures(found), REGISTRY.lines) if check.name == audit.BALANCE]
    assert {check.status for check in balance} == {audit.PASSED}  # 1540 - 40 = 1500
    # net operating assets: 800 at the start and 1500 - 200 - (1540 - 400) = 160 at the end; 150 / 480
    assert near(calculate(REGISTRY, company(found), "return_on_operating_assets", FY2025).value, "0.3125")


@pytest.mark.parametrize("start, end", [(1300, 300), (100, 2600), (100, 300)])
def test_an_average_with_a_negative_end_is_no_base(start: int, end: int) -> None:
    """Total assets that leave net operating assets of 600 or -600 at the start, and of -400 or 1900 at the end."""
    found = [*year(2024, {**Y2025, "total_assets": start}), *year(2025, {**Y2025, "total_assets": end})]
    result = calculate(REGISTRY, company(found), "return_on_operating_assets", FY2025)
    assert (result.value, result.reason) == (None, M.NO_MEANING) and result.detail == "Net operating assets, plain is zero or negative"


# ── C10: the picture adds up ───────────────────────────────────────────────────────────────────────────────────────
def test_debt_raised_repaid_and_commercial_paper_through_the_mapping() -> None:
    found = annual(ProceedsFromIssuanceOfLongTermDebt=90, RepaymentsOfLongTermDebt=40, ProceedsFromRepaymentsOfCommercialPaper=-10)
    assert [of(name, found).value for name in ("cash_from_debt", "cash_to_debt", "cash_short_term_debt")] == [90 * MILLION, -40 * MILLION, -10 * MILLION]


def test_where_the_cash_went_adds_up_whatever_the_filing_leaves_out() -> None:
    chance = random.Random(10)
    named = ["debt_raised", "debt_repaid", "net_short_term_borrowing", "dividends", "buybacks"]
    for _ in range(40):
        out = {line for line in named if chance.random() < 0.4}
        half_out = {(line, day("2025-01-01"), day("2025-06-30")) for line in named if chance.random() < 0.2}
        whole = company([figure for figure in [*five_years(), *half_years()] if figure.line not in out and (figure.line, figure.start, figure.end) not in half_out])
        for column in whole.figures.columns():
            cells = {measure.id: calculate(REGISTRY, whole, measure.id, column) for measure in REGISTRY.at("where the cash went")}
            total = cells.pop("cash_change").value
            assert total is not None and sum(cell.value for cell in cells.values() if cell.value is not None) == total
            for line in out:
                assert f"the filing has no line for {REGISTRY.lines[line].name.lower()}" in cells["cash_everything_else"].notes


def test_dates_are_dates() -> None:
    assert all(isinstance(figure.end, dt.date) for figure in annual().all)


# ── the second look of the review (N1 to N4) ───────────────────────────────────────────────────────────────────────
TAXED = {**CORE, "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest": 180}
WEIGHED = "impairment of other assets was weighed in the tax rate as the total of all impairments"


def half(tags: dict[str, int], end_year: int) -> Filing:
    return filing({**TAXED, "IncomeTaxExpenseBenefit": 45, **tags}, f"{end_year}-01-01", f"{end_year}-06-30", f"{end_year}-08-01", "10-Q", end_year)


def test_n1_an_impairment_given_only_as_a_total_is_weighed_in_the_tax_rule() -> None:
    # 58.8 / 180 = 32.7 %; without the item (58.8 + 230 × 0.21) / (180 + 230) = 107.1 / 410 = 26.1 %: 6.5 points, so 21 %
    found = read(filing({**TAXED, "AssetImpairmentCharges": 230}))
    found = Figures([*found.all, *figures(found.all[0].document, "2025-01-01", "2025-12-31", {"income_tax": "58.8"})], found.gaps)
    rate = of("tax_rate_used", found)
    assert rate.value == Decimal("0.21") and any("a one-off item: impairment of other assets" in note for note in rate.notes)
    assert any(WEIGHED in note for note in rate.notes) and of("one_off_impairment", found).value is None
    # the return on the balance sheets of the made-up company: 200 × 0.79 / 750 = 21.1 %, not 18.0 %
    whole = [figure for figure in five_years({"income_tax": "58.8"}) if figure.document.id != "annual-2025"]
    of_2025 = [replace(figure, document=found.all[0].document) for figure in year(2025, {**Y2025, "income_tax": "58.8"})]
    total = [figure for figure in found.all if figure.line == "all_impairments"]
    both = Company("ordinary", Figures([*whole, *of_2025, *total], found.gaps))
    assert near(calculate(REGISTRY, both, "return_on_operating_assets", FY2025).value, "0.210666667")


def test_n1_the_total_is_weighed_over_the_last_twelve_months_too() -> None:
    # tax 45 + 60 - 45 = 60, before tax 180 + 200 - 180 = 200: 30 %; without the 300 of 2026 (60 + 63) / 500 = 24.6 %
    pretax = "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"
    found = read(filing({**TAXED, "IncomeTaxExpenseBenefit": 45}), half({}, 2025), half({"IncomeTaxExpenseBenefit": 60, pretax: 200, "AssetImpairmentCharges": 300}, 2026))
    last = found.last_twelve_months()
    assert last is not None and last.is_last_twelve_months
    rate = of("tax_rate_used", found, last)
    assert rate.value == Decimal("0.21") and any(WEIGHED in note for note in rate.notes)


def test_n1_a_total_that_cannot_be_weighed_is_said() -> None:
    """The year gives its parts and no total, the first half of the year before only a total: no sum of like with like."""
    found = read(filing({**TAXED, "IncomeTaxExpenseBenefit": 45, "ImpairmentOfLongLivedAssetsHeldForUse": 10}), half({"AssetImpairmentCharges": 40}, 2025), half({}, 2026))
    rate = of("tax_rate_used", found, found.last_twelve_months())
    assert rate.value == Decimal("0.25") and any("impairment of other assets could not be weighed in the tax rate" in note for note in rate.notes)


def test_n2_a_part_given_only_as_a_total_empties_the_twelve_months_cell() -> None:
    # the year: 300 - 200 = 100; its first half: 40 in total, goodwill not named. 100 would leave the 40 in without a word
    found = read(filing({**TAXED, "AssetImpairmentCharges": 300, "GoodwillImpairmentLoss": 200}), half({"AssetImpairmentCharges": 40}, 2025), half({}, 2026))
    assert of("one_off_impairment", found).value == 100 * MILLION
    cell = of("one_off_impairment", found, found.last_twelve_months())
    assert (cell.value, cell.reason, cell.notes) == (None, M.NOT_REPORTED, ())
    assert cell.detail == "impairment of goodwill, apart from the total of all impairments (part of: impairment of other assets), 2025-01-01 to 2025-06-30"


def test_n3_a_part_counted_as_none_never_replaces_a_whole_figure() -> None:
    first = filing({**CORE, **LEASES, "ShortTermBorrowings": 20, "LiabilitiesCurrent": 350})
    later = filing(LEASES, filed="2026-05-01", form="10-Q", number=2)
    for found in (read(first, later), read(later, first)):
        assert amount("borrowings", found) == 400 and not of("net_debt", found).restated
        assert not any("counted as none" in note for note in of("net_debt", found).notes)
    assert amount("borrowings", read(later)) == 380  # alone it is all there is


def test_n4_a_restated_figure_is_shown_also_when_it_carries_a_note() -> None:
    first = filing({**CORE, "DebtAndCapitalLeaseObligations": 400})
    later = filing({"ShortTermBorrowings": 20, "LongTermDebt": 380, "FinanceLeaseLiability": 60}, filed="2027-02-01", number=2)
    found = read(first, later)
    debt = of("net_debt", found)
    assert amount("borrowings", found) == 460 and debt.value == 260 * MILLION and debt.restated and any(ADDED in note for note in debt.notes)
    [changed] = [reported for reported in debt.figures if reported.restated]
    assert (changed.first.value, changed.last.value) == (400 * MILLION, 460 * MILLION)


def test_n4_the_better_name_for_preferred_shares_is_no_restatement() -> None:
    first = filing({**CORE, "PreferredStockValue": 6})
    later = filing({"PreferredStockLiquidationPreferenceValue": 700}, filed="2026-05-01", form="10-Q", number=2)
    reported = read(first, later).get("preferred_shares", None, FY2025.end)
    assert reported is not None and reported.last.value == 700 * MILLION and not reported.restated
