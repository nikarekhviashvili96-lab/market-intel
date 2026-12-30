"""PLAN-0017, the gaps of the ten named companies (2026-12-30): small cuts of the SEC's real answers for the seven further companies
(public data of the SEC, tests/fixtures/companies_sec_*.json: the newest annual report and the newest quarterly one), read by our mapping.

COMPARED WITH PRINT on 2026-12-30. A reader took the figures of two fiscal years from the printed annual reports before seeing ours
(the addresses and pages stand in docs/domain/companies-first-comparison.md, "The seven further companies"). `FILED` (the newest year)
and `BEFORE` (the year before) hold the printed figures in millions of dollars; borrowings are the printed debt lines added, finance
leases included. Where ours differs from print, `DIFFERENT` holds ours and the reason, and nothing else may differ. The pages were read
as text, not looked at as pictures."""

from __future__ import annotations

import datetime as dt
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

# The newest fiscal year as printed (and as the SEC's data gives it); None: print has no such line.
FILED: dict[str, dict[str, str | None]] = {
    "AAPL": {"revenue": "478834", "operating_income": "158063", "net_income": "132175", "operating_cash_flow": "145097", "capital_expenditure": "9041",
             "borrowings": "81567", "cash": "36305", "cash_and_investments": "56722", "equity": "112093", "total_assets": "404548", "depreciation_amortisation": "13423"},
    "GOOGL": {"revenue": "402836", "operating_income": "129039", "net_income": "132170", "operating_cash_flow": "164713", "capital_expenditure": "91447",
              "borrowings": "51043", "cash": "30708", "cash_and_investments": "126843", "equity": "415265", "total_assets": "595281", "depreciation_amortisation": "21136"},
    "AMZN": {"revenue": "716924", "operating_income": "79975", "net_income": "77670", "operating_cash_flow": "139514", "capital_expenditure": "131819",
             "borrowings": "81137", "cash": "86810", "cash_and_investments": "123029", "equity": "411065", "total_assets": "818042", "depreciation_amortisation": "65756"},
    "META": {"revenue": "200966", "operating_income": "83276", "net_income": "60458", "operating_cash_flow": "115800", "capital_expenditure": "69691",
             "borrowings": "59928", "cash": "35873", "cash_and_investments": "81592", "equity": "217243", "total_assets": "366021", "depreciation_amortisation": "18616"},
    "NVDA": {"revenue": "215938", "operating_income": "130387", "net_income": "120067", "operating_cash_flow": "102718", "capital_expenditure": "6042",
             "borrowings": "8468", "cash": "10605", "cash_and_investments": "62556", "equity": "157293", "total_assets": "206803", "depreciation_amortisation": "2843"},
    "TSLA": {"revenue": "94827", "operating_income": "4355", "net_income": "3794", "operating_cash_flow": "14747", "capital_expenditure": "8527",
             "borrowings": "8376", "cash": "16513", "cash_and_investments": "44059", "equity": "82137", "total_assets": "137806", "depreciation_amortisation": "6148"},
    "PG": {"revenue": "87032", "operating_income": "19748", "net_income": "16046", "operating_cash_flow": "19556", "capital_expenditure": "4409",
           "borrowings": "34138", "cash": "9942", "cash_and_investments": "9942", "equity": "54081", "total_assets": "126521", "depreciation_amortisation": "3160"},
}
# The year before, as printed in the same reports. Borrowings: Apple 7,979 + 12,350 + 78,328 + 538 + 692; Amazon 151 + 5,017 + 52,623 + 1,375 +
# 9,227; Nvidia 8,463; Tesla 2,456 + 5,757; Procter & Gamble 9,513 + 24,995; Alphabet 2,300 + 999 + 10,883 + 235 + 1,442, of which the commercial
# paper is printed in words only and rounded, "$2.3 billion" (report of 2024, p. 52, 73, 74); Meta 28,826 + 76 + 633, nothing due within a
# year (its own report of 2024, p. 88 and 107: the report of 2025 does not print the finance leases of 2024).
BEFORE: dict[str, dict[str, str]] = {
    "AAPL": {"revenue": "416161", "operating_income": "133050", "net_income": "112010", "operating_cash_flow": "111482", "total_assets": "359241", "equity": "73733",
             "cash": "35934", "borrowings": "99887", "depreciation_amortisation": "11698"},
    "GOOGL": {"revenue": "350018", "operating_income": "112390", "net_income": "100118", "operating_cash_flow": "125299", "total_assets": "450256", "equity": "325084",
              "cash": "23466", "borrowings": "15859", "depreciation_amortisation": "15311"},
    "AMZN": {"revenue": "637959", "operating_income": "68593", "net_income": "59248", "operating_cash_flow": "115877", "total_assets": "624894", "equity": "285970",
             "cash": "78779", "borrowings": "68393", "depreciation_amortisation": "52795"},
    "META": {"revenue": "164501", "operating_income": "69380", "net_income": "62360", "operating_cash_flow": "91328", "total_assets": "276054", "equity": "182637",
             "cash": "43889", "borrowings": "29535", "depreciation_amortisation": "15498"},
    "NVDA": {"revenue": "130497", "operating_income": "81453", "net_income": "72880", "operating_cash_flow": "64089", "total_assets": "111601", "equity": "79327",
             "cash": "8589", "borrowings": "8463", "depreciation_amortisation": "1864"},
    "TSLA": {"revenue": "97690", "operating_income": "7076", "net_income": "7091", "operating_cash_flow": "14923", "total_assets": "122070", "equity": "72913",
             "cash": "16139", "borrowings": "8213", "depreciation_amortisation": "5368"},
    "PG": {"revenue": "84284", "operating_income": "20451", "net_income": "15974", "operating_cash_flow": "17817", "total_assets": "125231", "equity": "52012",
           "cash": "9556", "borrowings": "34508", "depreciation_amortisation": "2847"},
}
# Where ours is not the printed figure: (ticker, line, 0 for the newest year and 1 for the one before) → ours, and why.
DIFFERENT: dict[tuple[str, str, int], str | None] = {
    # Tesla prints one line, "Depreciation, amortization and impairment" (6,148; 5,368), which the SEC's data does not carry. It carries
    # Depreciation alone, 1,118 and 1,248 less; ours shows that as a stand-in which says that amortisation is not in it.
    ("TSLA", "depreciation_amortisation", 0): "5030", ("TSLA", "depreciation_amortisation", 1): "4120",
    # Procter & Gamble's two printed lines, each rounded, add to 34,508; the names of the note, which ours adds, to 34,507.
    ("PG", "borrowings", 1): "34507",
    # Meta's report of 2025, the only annual one in this cut, names its finance leases for the newest day only: for 2024 it gives no amount.
    # The report of 2024 does: there ours is the printed 29,535 (the test on that report's own cut, below).
    ("META", "borrowings", 1): None,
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
    for back, printed in enumerate((FILED[ticker], BEFORE[ticker])):
        year = real(ticker).years[-1 - back]
        ours = {line: None if (got := real(ticker).get(line, year.start if REGISTRY.lines[line].period == "flow" else None, year.end)) is None
                else f"{got.last.value / MILLION:f}" for line in printed}
        assert ours == {line: DIFFERENT.get((ticker, line, back), value) for line, value in printed.items()}, back
    assert not {key for key in DIFFERENT if key[0] == ticker and key[1] not in (FILED[ticker], BEFORE[ticker])[key[2]]}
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
    # Meta's report of 2025 names its finance leases for the newest day only: the day before is a missing amount, not "debt without leases"
    year = real("META").years[-2]
    assert real("META").get("borrowings", None, year.end) is None
    assert [gap.missing for gap in real("META").gaps if (gap.line, gap.end) == ("borrowings", year.end)] == [("finance leases",)]


def test_metas_debt_of_2024_in_its_report_for_2024_is_the_printed_29535() -> None:
    """Printed in Meta's own report for 2024: long-term debt 28,826, nothing due within a year, finance leases 76 + 633. The cut holds that
    report's balance sheet of 31 December 2024 only (tests/fixtures/companies_sec_meta_2024.json)."""
    facts = sec.parsed((FOLDER / "companies_sec_meta_2024.json").read_bytes())
    debt = from_sec(facts, facts["cik"], REGISTRY.lines, NAMES).get("borrowings", None, dt.date(2024, 12, 31)).last
    assert debt.value == 29535 * MILLION == (28826 + 76 + 633) * MILLION and debt.place == "LongTermDebt + FinanceLeaseLiability"
    assert debt.note == f"{NO_SHORT_DEBT}; {ADDED}"


ONLY_DEPRECIATION = "only depreciation is named in this filing; amortisation is not in it"
TWICE = "finance leases due within a year were added to the debt due within a year, whose name does not say whether it already holds them; if it does, they are counted twice"
LATER = "long-term debt is taken as the part due later than in a year: all liabilities equal the current ones plus it and the other later lines, to the dollar"


def test_teslas_debt_equals_print_because_its_liabilities_prove_which_part_long_term_debt_is() -> None:
    """Printed: current portion of debt and finance leases 1,640, net of current portion 6,736, together 8,376 (2024: 8,213). Filed: DebtCurrent
    1,569, FinanceLeaseLiabilityCurrent 71, LongTermDebt 6,584, FinanceLeaseLiabilityNoncurrent 152. All liabilities 54,941 = current 31,714 +
    6,584 + 152 + other 12,860 + deferred revenue 3,631, to the dollar: the 6,584 are not in the current ones."""
    names = ("LiabilitiesCurrent", "LongTermDebt", "FinanceLeaseLiabilityNoncurrent", "OtherLiabilitiesNoncurrent", "ContractWithCustomerLiabilityNoncurrent")
    assert sum(tag("TSLA", name) for name in names) == tag("TSLA", "Liabilities") == 54941
    debt = reported("TSLA", "borrowings").last
    assert debt.value == 8376 * MILLION == (tag("TSLA", "DebtCurrent") + tag("TSLA", "FinanceLeaseLiabilityCurrent") + 6584 + 152) * MILLION
    assert debt.stand_in and not debt.weak and TWICE in debt.note and LATER in debt.note  # print settles it for Tesla; the names alone do not
    assert measure("TSLA", "net_debt").value == (8376 - 44059) * MILLION
    assert reported("TSLA", "redeemable_interests").last.value == 58 * MILLION and reported("TSLA", "non_controlling_interests").last.value == 670 * MILLION


def test_depreciation_alone_is_shown_with_its_note_and_ebitda_carries_it() -> None:
    """Alphabet prints one line, "Depreciation of property and equipment" (21,136), and no amortisation: ours equals it. Tesla: see DIFFERENT."""
    for ticker in ("GOOGL", "TSLA"):
        line, cell = reported(ticker, "depreciation_amortisation").last, measure(ticker, "ebitda")
        assert line.stand_in and line.weak and line.note == ONLY_DEPRECIATION and line.place == "Depreciation"
        assert cell.value == reported(ticker, "operating_income").last.value + line.value and ONLY_DEPRECIATION in cell.notes
    assert measure("GOOGL", "ebitda").value == (129039 + 21136) * MILLION


def test_alphabets_preferred_shares_of_2026_are_read() -> None:
    """Printed in the quarterly report to 30 September 2026: convertible preferred shares 18,023 inside the equity of 677,549."""
    found = real("GOOGL")
    shares = found.get("preferred_shares", None, dt.date(2026, 9, 30)).last
    assert shares.value == 18023 * MILLION and shares.stand_in and "balance-sheet amount" in shares.note
    assert not [gap for gap in found.gaps if gap.line == "preferred_shares"]


def test_every_stored_figure_of_the_seven_is_known_again_as_what_it_is() -> None:
    for ticker in FILED:
        for figure in real(ticker).all:
            assert (is_stand_in(figure.place, figure.note, NAMES), is_weak(figure.note, NAMES)) == (figure.stand_in, figure.weak), (ticker, figure.line)
            assert not figure.weak or figure.stand_in
