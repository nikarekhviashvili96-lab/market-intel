"""PLAN-0017, the gaps of the ten named companies (2026-12-30): small cuts of the SEC's real answers for the seven further companies
(public data of the SEC, tests/fixtures/companies_sec_*.json: the newest annual report and the newest quarterly one), read by our mapping.

NOT COMPARED WITH PRINT. `FILED` holds what the SEC's data gives for the newest fiscal year, in millions of dollars; nobody has held these
numbers against the printed annual reports yet, as tests/test_companies_real.py does for the first three. What is proven here is
arithmetic inside one filing (a balance sheet that adds up to the dollar) and that a rule of the mapping does what it says."""

from __future__ import annotations

from decimal import Decimal
from functools import cache
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import audit, registry, sec
from ingest.companies import measures as M
from ingest.companies.figures import Figures, Reported, from_sec, is_stand_in, is_weak
from ingest.companies.measures import Company, Result, calculate
from tests.companies_made_up import MILLION, REGISTRY

NAMES = registry.mapping(REGISTRY.lines)
FOLDER = Path(__file__).parent / "fixtures"
UNNAMED = "finance leases are not named in this filing"
ADDED = "finance leases were added: the names of the filing's debt lines leave them out"
NO_SHORT_DEBT = "the filing names no short-term debt, and its balance sheet adds up without it: counted as none"
NO_INVESTMENTS = "the filing names no short-term investments, and its balance sheet adds up without it: counted as none"
TWO_KINDS = "short-term investments are the current debt securities plus the equity securities at fair value, whose name does not say that all of them are current"
WIDER_CASH = "cash is taken from a name that would also hold restricted cash; the filing names no restricted cash"
LESS_OUTSIDE = "shareholders' equity is the total equity less the non-controlling interests; the filing names no line for it"

# The newest fiscal year as the SEC's data gives it; None: our reading has no figure, and the test below says why.
FILED: dict[str, dict[str, str | None]] = {
    "AAPL": {"revenue": "478834", "operating_income": "158063", "net_income": "132175", "operating_cash_flow": "145097", "capital_expenditure": "9041",
             "borrowings": "81567", "cash": "36305", "cash_and_investments": "56722", "equity": "112093", "total_assets": "404548", "depreciation_amortisation": "13423"},
    "GOOGL": {"revenue": "402836", "operating_income": "129039", "net_income": "132170", "operating_cash_flow": "164713", "capital_expenditure": "91447",
              "borrowings": "51043", "cash": "30708", "cash_and_investments": "126843", "equity": "415265", "total_assets": "595281", "depreciation_amortisation": None},
    "AMZN": {"revenue": "716924", "operating_income": "79975", "net_income": "77670", "operating_cash_flow": "139514", "capital_expenditure": "131819",
             "borrowings": "81137", "cash": "86810", "cash_and_investments": "123029", "equity": "411065", "total_assets": "818042", "depreciation_amortisation": "65756"},
    "META": {"revenue": "200966", "operating_income": "83276", "net_income": "60458", "operating_cash_flow": "115800", "capital_expenditure": "69691",
             "borrowings": "59928", "cash": "35873", "cash_and_investments": "81592", "equity": "217243", "total_assets": "366021", "depreciation_amortisation": "18616"},
    "NVDA": {"revenue": "215938", "operating_income": "130387", "net_income": "120067", "operating_cash_flow": "102718", "capital_expenditure": "6042",
             "borrowings": "8468", "cash": "10605", "cash_and_investments": "62556", "equity": "157293", "total_assets": "206803", "depreciation_amortisation": "2843"},
    "TSLA": {"revenue": "94827", "operating_income": "4355", "net_income": "3794", "operating_cash_flow": "14747", "capital_expenditure": "8527",
             "borrowings": None, "cash": "16513", "cash_and_investments": "44059", "equity": "82137", "total_assets": "137806", "depreciation_amortisation": None},
    "PG": {"revenue": "87032", "operating_income": "19748", "net_income": "16046", "operating_cash_flow": "19556", "capital_expenditure": "4409",
           "borrowings": "34138", "cash": "9942", "cash_and_investments": "9942", "equity": "54081", "total_assets": "126521", "depreciation_amortisation": "3160"},
}
YEAR_ENDS = {"AAPL": "2026-09-26", "GOOGL": "2025-12-31", "AMZN": "2025-12-31", "META": "2025-12-31", "NVDA": "2026-01-25", "TSLA": "2025-12-31", "PG": "2026-06-30"}


@cache
def answer(ticker: str) -> dict[str, Any]:
    return sec.parsed((FOLDER / f"companies_sec_{ticker.lower()}.json").read_bytes())


@cache
def real(ticker: str) -> Figures:
    return from_sec(answer(ticker), answer(ticker)["cik"], REGISTRY.lines, NAMES)


def reported(ticker: str, line: str) -> Reported | None:
    year = real(ticker).years[-1]
    return real(ticker).get(line, year.start if REGISTRY.lines[line].period == "flow" else None, year.end)


def measure(ticker: str, name: str) -> Result:
    found = real(ticker)
    return calculate(REGISTRY, Company("ordinary", found, None, audit.failed(audit.run(found, REGISTRY.lines))), name, found.years[-1])


def tag(ticker: str, name: str, form: str = "10-K") -> Decimal:
    """One name of the filing at the year's end, in millions, from the annual report or the quarterly one."""
    rows = [row for rows in answer(ticker)["facts"]["us-gaap"][name]["units"].values() for row in rows
            if row["end"] == YEAR_ENDS[ticker] and "start" not in row and row["form"] == form]
    assert len({row["val"] for row in rows}) == 1, name
    return Decimal(rows[0]["val"]) / MILLION


@pytest.mark.parametrize("ticker", list(FILED))
def test_the_newest_year_of_the_seven_as_the_secs_data_gives_it(ticker: str) -> None:
    assert f"{real(ticker).years[-1].end}" == YEAR_ENDS[ticker]
    ours = {line: None if (got := reported(ticker, line)) is None else f"{got.last.value / MILLION:f}" for line in FILED[ticker]}
    assert ours == FILED[ticker]
    assert not [check for check in audit.run(real(ticker), REGISTRY.lines) if check.status == audit.FAILED]


def test_meta_accounts_payable_under_its_trade_name_lets_current_liabilities_add_up() -> None:
    """41,836 of current liabilities = 8,894 trade payables + 30,729 accrued + 2,213 operating leases, to the dollar: so no short-term debt
    lies unnamed, and borrowings are the 58,744 of long-term debt plus the 1,184 of finance leases."""
    assert tag("META", "AccountsPayableTradeCurrent") + tag("META", "AccruedLiabilitiesCurrent") + tag("META", "OperatingLeaseLiabilityCurrent") == tag("META", "LiabilitiesCurrent")
    debt = reported("META", "borrowings")
    assert debt.last.value == (tag("META", "LongTermDebt") + tag("META", "FinanceLeaseLiability")) * MILLION == 59928 * MILLION
    assert debt.last.note == f"{NO_SHORT_DEBT}; {ADDED}" and debt.last.document.kind == "annual"
    assert measure("META", "net_debt").value == (59928 - 81592) * MILLION


def test_metas_quarterly_report_without_the_lease_note_does_not_replace_the_annual_figure() -> None:
    """The quarterly report filed later repeats the year's end with the debt and without the lease note: 58,744 and "not named". That is
    the weakest stand-in, so the annual report's 59,928 stays, and nothing reads as restated."""
    year = real("META").years[-1]
    given = {figure.document.kind: figure for figure in real("META").all if (figure.line, figure.end) == ("borrowings", year.end)}
    assert given["quarterly"].value == 58744 * MILLION and UNNAMED in given["quarterly"].note and given["quarterly"].weak and given["quarterly"].document.filed > given["annual"].document.filed
    assert given["annual"].stand_in and not given["annual"].weak
    assert reported("META", "borrowings").last == given["annual"] and not measure("META", "net_debt").restated


def test_nvidias_short_term_investments_under_their_two_new_names_add_up_with_current_assets() -> None:
    """The annual report to January 2026 gives its marketable securities under no name of the mapping. The quarterly reports since then
    repeat that day with 39,065 of current debt securities and 12,886 of equity securities: with cash, receivables, inventory and prepaid
    they are the 125,605 of current assets, to the dollar."""
    both = tag("NVDA", "DebtSecuritiesCurrent", "10-Q") + tag("NVDA", "EquitySecuritiesFvNi", "10-Q")
    assert tag("NVDA", "CashAndCashEquivalentsAtCarryingValue") + both + tag("NVDA", "AccountsReceivableNetCurrent") + tag("NVDA", "InventoryNet") + tag(
        "NVDA", "PrepaidExpenseAndOtherAssetsCurrent") == tag("NVDA", "AssetsCurrent") == 125605
    cash = reported("NVDA", "cash_and_investments")
    assert cash.last.value == (10605 + 39065 + 12886) * MILLION and cash.last.note == TWO_KINDS and cash.last.stand_in and not cash.last.weak
    assert TWO_KINDS in measure("NVDA", "net_debt").notes and UNNAMED in measure("NVDA", "net_debt").notes
    assert measure("NVDA", "net_debt").value == (8468 - 62556) * MILLION and measure("NVDA", "net_debt_to_ebitda").value < 0


def test_procter_and_gamble_cash_under_the_wider_name_and_equity_less_the_outside_owners() -> None:
    """The filing names neither cash by its plain name nor the shareholders' own equity. Cash: the name that would also hold restricted
    cash, 9,942, and with receivables, inventory and prepaid it is the current assets to the dollar. Equity: 54,311 - 230 = 54,081."""
    assert not {"CashAndCashEquivalentsAtCarryingValue", "StockholdersEquity", "RestrictedCashAndCashEquivalents"} & {*answer("PG")["facts"]["us-gaap"]}
    cash, equity = reported("PG", "cash"), reported("PG", "equity")
    assert cash.last.value == tag("PG", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents") * MILLION == 9942 * MILLION
    assert cash.last.note == WIDER_CASH and cash.last.stand_in
    assert reported("PG", "cash_and_investments").last.note == f"{WIDER_CASH}; {NO_INVESTMENTS}"
    assert equity.last.value == (tag("PG", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest") - tag("PG", "MinorityInterest")) * MILLION == 54081 * MILLION
    assert equity.last.note == LESS_OUTSIDE and equity.last.stand_in
    debt = reported("PG", "borrowings")  # debt due within a year 11,296 (the current part of long-term debt is in it) + long-term debt 22,842
    assert debt.last.value == (tag("PG", "DebtCurrent") + tag("PG", "LongTermDebtNoncurrent")) * MILLION == 34138 * MILLION and debt.last.note == UNNAMED
    assert tag("PG", "LongTermDebtCurrent") < tag("PG", "DebtCurrent")  # counted once: inside the debt due within a year


def test_a_check_never_runs_on_a_figure_worked_out_from_the_same_filing() -> None:
    """Equity worked out as the total less the outside owners would pass "the parts of total equity add up" by itself."""
    checks = [check for check in audit.run(real("PG"), REGISTRY.lines) if check.name == audit.subtotal_name(REGISTRY.lines["equity_all"])]
    assert checks and all((check.status, check.because) == (audit.NOT_CHECKED, "Shareholders' equity is not in this document") for check in checks)
    held = [check for check in audit.run(real("PG"), REGISTRY.lines) if check.name == audit.CASH_HELD]
    assert held and all(check.status == audit.NOT_CHECKED for check in held)


def test_what_stays_empty_says_why() -> None:
    debt, tesla, alphabet = measure("TSLA", "net_debt"), measure("TSLA", "ebitda"), measure("GOOGL", "ebitda")
    # Tesla files its debt as DebtCurrent and LongTermDebt: the second name is by its definition the whole long-term debt, the part due
    # within a year included, so adding the two could count that part twice. No way of the mapping adds them.
    assert (debt.value, debt.reason, debt.detail) == (None, M.NOT_REPORTED, "short-term debt (part of: borrowings), 2025-12-31")
    for cell in (tesla, alphabet):  # only depreciation is filed for the newest year, no amortisation and no total
        assert (cell.value, cell.reason, cell.detail) == (None, M.NOT_REPORTED, "Depreciation and amortisation, 2025-01-01 to 2025-12-31")


def test_every_stored_figure_of_the_seven_is_known_again_as_what_it_is() -> None:
    for ticker in FILED:
        for figure in real(ticker).all:
            assert (is_stand_in(figure.place, figure.note, NAMES), is_weak(figure.note, NAMES)) == (figure.stand_in, figure.weak), (ticker, figure.line)
            assert not figure.weak or figure.stand_in
