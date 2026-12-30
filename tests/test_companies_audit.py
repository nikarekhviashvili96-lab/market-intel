"""PLAN-0017 T2 (SPEC-0026 REQ-2604, AC-2605): the audit checks on the invented company of companies_made_up.py. The result for the
three real companies waits for T0's recorded answers."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import pytest

from ingest.companies import audit
from ingest.companies.audit import BALANCE, CASH_FLOWS, CASH_HELD, FAILED, NOT_CHECKED, PASSED, Check
from ingest.companies.figures import Column, Figure, Figures
from ingest.companies.measures import calculate
from tests.companies_made_up import MILLION, REGISTRY, Y2024, Y2025, company, day, document, figures, opening, year

END = day("2025-12-31")
GROSS = "the parts of gross profit add up"
ASSETS = "the parts of total assets add up"


def report(changed: dict[str, Any] | None = None, before: dict[str, Any] | None = None) -> Figures:
    """One annual report: the year, and the balance sheet of the year before."""
    of = document("annual-2025", "2026-02-01")
    return Figures([*year(2025, {**Y2025, **(changed or {})}, of), *opening(2025, {**Y2024, **(before or {})}, of)])


def checks(found: Figures, end: Any = END) -> dict[str, Check]:
    of_year = [check for check in audit.run(found, REGISTRY.lines) if check.end == end]
    assert len({check.name for check in of_year}) == len(of_year)
    return {check.name: check for check in of_year}


def test_statements_that_tie_pass_every_check() -> None:
    found = checks(report())
    assert set(found) == {BALANCE, CASH_FLOWS, CASH_HELD, GROSS, ASSETS, "the parts of net income including non-controlling interests add up",
                          "the parts of total liabilities add up", "the parts of total equity add up"}
    assert {check.status for check in found.values()} == {PASSED} and {check.difference for check in found.values()} == {0}


@pytest.mark.parametrize("changed, before, name, difference", [
    ({"total_assets": 1510, "non_current_assets": 910}, {}, BALANCE, 10),  # 1510 - (900 + 600)
    ({"investing_cash_flow": -90}, {}, CASH_FLOWS, 10),  # 195 - 90 - 60 - 5 = 40 against 30
    ({"cash_flow_cash": 125, "change_in_cash": 35, "investing_cash_flow": -95}, {}, CASH_HELD, 5),  # 125 against 120
    ({}, {"cash": 85}, CASH_HELD, 5),  # 90 against 85 at the start of the year
    ({"gross_profit": 405}, {}, GROSS, -5),  # 1000 - 600 - 405
])
def test_the_made_up_failing_sets(changed: dict[str, Any], before: dict[str, Any], name: str, difference: int) -> None:
    broken = report(changed, before)
    kept = list(broken.all)
    found = checks(broken)
    assert [check.name for check in found.values() if check.status == FAILED] == [name]  # that one and no other
    assert found[name].difference == difference * MILLION
    assert list(broken.all) == kept  # no figure is changed


@pytest.mark.parametrize("line, name", [
    ("cost_of_revenue", GROSS), ("gross_profit", GROSS), ("non_current_assets", ASSETS), ("exchange_rate_effect", CASH_FLOWS), ("change_in_cash", CASH_FLOWS),
    ("cash_flow_cash", CASH_HELD), ("cash", CASH_HELD), ("total_assets", BALANCE), ("operating_cash_flow", CASH_FLOWS),
])
def test_a_check_that_lacks_a_line_is_not_checked_and_never_passed(line: str, name: str) -> None:
    found = checks(report({line: None}))[name]
    assert found.status == NOT_CHECKED and found.difference is None
    assert found.because.startswith(REGISTRY.lines[line].name) and "is not in this document" in found.because


def test_a_missing_opening_balance_is_named() -> None:
    of = document("annual-2025", "2026-02-01")
    found = checks(Figures(year(2025, Y2025, of)))[CASH_HELD]
    assert found.status == NOT_CHECKED and found.because == "Cash of the cash flow statement at the start of the period is not in this document"


# ── the tolerance: one unit of the amounts as reported ─────────────────────────────────────────────────────────────
@pytest.mark.parametrize("values, unit", [
    (["1500000000", "900000000", "0"], 1_000_000), (["1500100000", "900000000"], 100_000), (["1500123000", "900000000"], 1000), (["1500123456", "900000000"], 1),
    (["-7000000"], 1_000_000), (["0", "0"], 1), ([], 1),
])
def test_the_unit_is_read_from_the_amounts(values: list[str], unit: int) -> None:
    assert audit.rounding(map(Decimal, values)) == unit


@pytest.mark.parametrize("assets, status", [(1501, PASSED), (1499, PASSED), (1502, FAILED), (1498, FAILED),
                                            ("1500.001", PASSED), ("1500.002", FAILED)])  # an amount in thousands: the unit is a thousand
def test_one_unit_is_rounding_and_two_are_not(assets: Any, status: str) -> None:
    assert checks(report({"total_assets": assets}))[BALANCE].status == status


def test_in_whole_dollars_a_million_is_a_fault() -> None:
    of = document("small", "2026-02-01")
    whole = {"total_assets": "1.500007", "total_liabilities": "0.900003", "equity_all": "0.600003"}  # 1,500,007 against 1,500,006
    assert checks(Figures(figures(of, "2025-01-01", "2025-12-31", whole)))[BALANCE].status == PASSED
    assert checks(Figures(figures(of, "2025-01-01", "2025-12-31", {**whole, "total_assets": "1.500008"})))[BALANCE].status == FAILED


# ── the balance without a line for the liabilities, and with something between ─────────────────────────────────────
def test_liabilities_we_worked_out_prove_nothing_so_the_printed_total_is_compared() -> None:
    of = document("annual-2025", "2026-02-01")
    worked = Figure("total_liabilities", 900 * MILLION, END, of, "LiabilitiesAndStockholdersEquity - StockholdersEquity")
    rest = {**Y2025, "total_liabilities": None}
    assert checks(Figures([*year(2025, rest, of), worked]))[BALANCE].status == PASSED
    assert checks(Figures([*year(2025, {**rest, "liabilities_and_equity": 1490}, of), worked]))[BALANCE].difference == 10 * MILLION
    none = checks(Figures([*year(2025, {**rest, "liabilities_and_equity": None}, of), worked]))[BALANCE]
    assert none.status == NOT_CHECKED and none.because == "Total liabilities and equity is not in this document"
    assert checks(Figures([*year(2025, rest, of), worked]))["the parts of total liabilities add up"].status == NOT_CHECKED


def test_equity_without_its_total_and_redeemable_interests_are_counted() -> None:
    assert checks(report({"equity_all": None}))[BALANCE].status == PASSED  # 570 + 30
    assert checks(report({"equity_all": 590, "equity": 560, "redeemable_interests": 10}))[BALANCE].status == PASSED
    assert checks(report({"redeemable_interests": 10}))[BALANCE].status == FAILED


def test_temporary_equity_of_the_own_shareholders_stands_between_liabilities_and_equity() -> None:
    """Tesla 2020: 51 of convertible notes stood there. By hand: 1,500 = liabilities 900 + equity 590 + 10. It is no allowance: a balance
    sheet that does not balance still fails, with the line and without it."""
    assert checks(report({"equity_all": 590, "equity": 560, "temporary_equity": 10}))[BALANCE].status == PASSED
    assert checks(report({"equity_all": 590, "equity": 560}))[BALANCE].status == FAILED
    assert checks(report({"temporary_equity": 10}))[BALANCE].status == FAILED
    assert checks(report({"equity_all": 590, "equity": 560, "temporary_equity": 10, "redeemable_interests": 3}))[BALANCE].status == FAILED


# ── restricted cash, counted as the cash flow statement counts it ──────────────────────────────────────────────────
def with_restricted(place: str, restricted: int | None) -> Check:
    plain = report({"cash_flow_cash": None, "restricted_cash": restricted, "change_in_cash": 38, "investing_cash_flow": -92}).all
    stated = Figure("cash_flow_cash", 128 * MILLION, END, plain[0].document, place)
    return checks(Figures([*plain, stated]))[CASH_HELD]


def test_restricted_cash() -> None:
    counts_it = "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"
    assert with_restricted(counts_it, 8).status == PASSED  # 128 = 120 + 8
    assert with_restricted(counts_it, 5).difference == 3 * MILLION
    missing = with_restricted(counts_it, None)
    assert missing.status == NOT_CHECKED and missing.because == "Restricted cash at its end is not in this document"
    assert with_restricted("CashAndCashEquivalentsAtCarryingValue", 8).status == FAILED  # this statement does not count it


def test_opening_cash_and_the_change_lead_to_the_closing_cash() -> None:
    """The three flows agree with a wrong change; the two balance sheets do not."""
    found = checks(report({"change_in_cash": 40, "investing_cash_flow": -90}))
    assert found[CASH_FLOWS].status == PASSED and found[CASH_HELD].difference == 10 * MILLION  # 90 + 40 - 120


# ── cash of a business held for sale: a line of its own between the opening and the closing cash ───────────────────
def moved(by: int, at_the_end: int | None = None, at_the_start: int | None = None) -> Check:
    """Opening 90, closing 120, and a change that misses the closing cash by `by`; the three flows still add up to that change."""
    return checks(report({"change_in_cash": 30 + by, "investing_cash_flow": -100 + by, "cash_held_for_sale": at_the_end},
                         {"cash_held_for_sale": at_the_start}))[CASH_HELD]


@pytest.mark.parametrize("by, at_the_end, at_the_start, status, difference", [
    (41, None, None, FAILED, 41),  # no such line in the document: nothing changes
    (41, None, 41, PASSED, 0), (41, 41, None, PASSED, 0), (-41, None, 41, PASSED, 0), (-41, 41, None, PASSED, 0),
    (41, None, 40, FAILED, 41), (41, 42, None, FAILED, 41), (41, 20, 21, FAILED, 41),  # near it, or the two together: a real difference
    (0, 41, 41, PASSED, 0), (1, None, 41, PASSED, 1),  # nothing to explain; rounding stays rounding
])
def test_the_change_in_cash_may_miss_by_exactly_the_cash_held_for_sale(by: int, at_the_end: int | None, at_the_start: int | None, status: str,
                                                                        difference: int) -> None:
    found = moved(by, at_the_end, at_the_start)
    assert (found.status, found.difference) == (status, difference * MILLION)
    assert ("held for sale" in found.because) == (status == PASSED and abs(by) == 41)  # a check that passes this way says so


@pytest.mark.parametrize("restricted, apart, status, said", [
    (8, 41, PASSED, ""),  # 169 = 120 + 8 + 41
    (8, 39, FAILED, ""), (8, None, NOT_CHECKED, "Cash of a business held for sale at its end is not in this document"),
    (None, 41, NOT_CHECKED, "Restricted cash at its end is not in this document"),
])
def test_a_statement_whose_cash_holds_the_business_for_sale_is_compared_with_that_line_too(restricted: int | None, apart: int | None, status: str, said: str) -> None:
    """The name of the statement's cash says what it counts: restricted cash, and the cash of a business held for sale."""
    place = "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsIncludingDisposalGroupAndDiscontinuedOperations"
    plain = report({"cash_flow_cash": None, "restricted_cash": restricted, "cash_held_for_sale": apart, "change_in_cash": 79, "investing_cash_flow": -51}).all
    found = checks(Figures([*plain, Figure("cash_flow_cash", 169 * MILLION, END, plain[0].document, place)]))[CASH_HELD]
    assert (found.status, found.because) == (status, said) and found.difference == {PASSED: 0, FAILED: 2 * MILLION, NOT_CHECKED: None}[status]


def test_cash_held_for_sale_explains_no_other_check() -> None:
    found = checks(report({"cash_flow_cash": 161, "change_in_cash": 71, "investing_cash_flow": -59, "cash_held_for_sale": 41}))
    assert found[CASH_HELD].status == FAILED and found[CASH_HELD].difference == 41 * MILLION  # 161 against the balance sheet's 120
    assert checks(report({"investing_cash_flow": -59, "cash_held_for_sale": 41}))[CASH_FLOWS].status == FAILED


# ── every document, and what rests on it ───────────────────────────────────────────────────────────────────────────
def test_each_document_is_checked_on_its_own_figures() -> None:
    first = year(2025, {**Y2025, "total_assets": 1510}, document("first", "2026-02-01"))
    amended = year(2025, Y2025, document("amended", "2026-05-01", amends=True))
    both = [check for check in audit.run(Figures([*amended, *first]), REGISTRY.lines) if check.name == BALANCE]
    assert [(check.document.id, check.status) for check in both] == [("first", FAILED), ("amended", PASSED)]


def test_a_quarterly_report_is_checked_from_the_start_of_its_year() -> None:
    of = document("half-2025", "2025-08-01", "quarterly")
    half = [*figures(of, "2025-01-01", "2025-06-30", Y2025), *opening(2025, Y2024, of),
            *figures(of, "2025-04-01", "2025-06-30", {"revenue": 500, "cost_of_revenue": 300, "gross_profit": 190})]
    found = [check for check in audit.run(Figures(half), REGISTRY.lines) if check.end == day("2025-06-30")]
    assert {(check.start, check.status) for check in found if check.name in (CASH_FLOWS, CASH_HELD)} == {(day("2025-01-01"), PASSED)}
    assert {(check.start, check.status) for check in found if check.name == GROSS} == {(day("2025-01-01"), PASSED), (day("2025-04-01"), FAILED)}


def test_a_failed_check_reaches_every_measure_of_that_period_and_no_other() -> None:
    found = [*year(2023, Y2024), *year(2024, Y2024), *year(2025, {**Y2025, "gross_profit": 405})]
    failed = audit.failed(audit.run(Figures(found), REGISTRY.lines))
    assert list(failed) == [("annual-2025", END)]
    ill = company(found, failed=failed)
    y2025, y2024 = Column(day("2025-01-01"), END), Column(day("2024-01-01"), day("2024-12-31"))
    for measure in REGISTRY.measures:
        now = calculate(REGISTRY, ill, measure, y2025)
        if now.value is not None:
            assert [check.name for check in now.failed_checks] == [GROSS], measure
        assert calculate(REGISTRY, ill, measure, y2024).failed_checks == ()


def test_not_checked_marks_nothing() -> None:
    assert audit.failed(audit.run(report({"gross_profit": None}), REGISTRY.lines)) == {}


def test_the_way_in_changes_nothing() -> None:
    """ADR-0119, AC-2622: a document shaped like a PDF's figures passes the same checks and gives the same measure."""
    pdf = document("a-pdf", "2026-03-01", way="pdf")
    found = Figures([*year(2025, Y2025, pdf), *opening(2025, Y2024, pdf)])
    assert {check.status for check in checks(found).values()} == {PASSED}
    assert calculate(REGISTRY, company(list(found.all)), "operating_margin", Column(day("2025-01-01"), END)).value == Decimal("0.2")
