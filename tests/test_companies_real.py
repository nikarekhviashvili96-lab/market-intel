"""PLAN-0017 T1, the proof on real filings: small cuts of the SEC's answers of 2026-12-29 for three companies (public data of the SEC,
tests/fixtures/companies_sec_*.json) read by our mapping and calculated by our formulas, against the numbers printed in the companies'
own reports (docs/domain/companies-control-numbers.md). A difference stands here with its cause; no code is written to make one go."""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable
from decimal import Decimal
from functools import cache
from pathlib import Path

import pytest

from ingest.companies import audit, registry, sec
from ingest.companies import measures as M
from ingest.companies.figures import Column, Figures, _Reading, from_sec
from ingest.companies.measures import Company, Result, calculate
from tests.companies_made_up import MILLION, REGISTRY

NAMES = registry.mapping(REGISTRY.lines)
NUMBERS = {"MSFT": 789019, "WMT": 104169, "BA": 12927}
FOLDER = Path(__file__).parent / "fixtures"

# In millions of dollars as printed, costs and payments without their minus; rates in percent. The newest year first. None: not printed.
# "of parts": the report prints no such line, so its printed parts are added here by hand, as the note says.
PRINTED: dict[str, dict[str, tuple[str | None, ...]]] = {
    "MSFT": {
        "revenue": ("331839", "281724"), "cost_of_revenue": ("106374", "87831"), "operating_income": ("155237", "128528"), "interest_expense": ("3051", "2385"),
        "pretax_income": ("165934", "123627"), "income_tax": ("32185", "21795"), "net_income": ("133749", "101832"), "depreciation_amortisation": ("38534", "29433"),
        "share_based_pay": ("12405", "11974"), "operating_cash_flow": ("182935", "136162"), "capital_expenditure": ("115948", "64551"),
        "dividends": ("26445", "24082"), "buybacks": ("22271", "18420"), "cash": ("20935", "30242"), "cash_and_investments": ("76843", "94565"),
        "current_assets": ("207710", "191131"), "total_assets": ("758376", "619003"), "borrowings": ("106888", "89323"),
        "operating_lease_liabilities": ("21925", "22861"), "operating_lease_cost": ("6968", "5524"), "lease_discount_rate": ("3.7", "3.5"),
        "current_liabilities": ("168825", "141218"), "total_liabilities": ("315989", "275524"), "equity": ("442387", "343479")},
    "WMT": {
        "revenue": ("713163", "680985"), "cost_of_revenue": ("535395", "511753"), "operating_income": ("29825", "29348"), "interest_expense": ("2799", "2728"),
        "pretax_income": ("29469", "26309"), "income_tax": ("7199", "6152"), "net_income_all": ("22270", "20157"), "net_income": ("21893", "19436"),
        "net_income_outside": ("377", "721"), "depreciation_amortisation": ("14203", "12973"), "share_based_pay": ("3603", "2769"),
        "operating_cash_flow": ("41565", "36443"), "capital_expenditure": ("26642", "23783"), "dividends": ("7507", "6688"), "buybacks": ("8088", "4494"),
        "cash": ("10727", "9037"), "cash_and_investments": ("10727", "9037"), "current_assets": ("84874", "79458"), "total_assets": ("284668", "260823"),
        "borrowings": ("51523", "45790"), "operating_lease_liabilities": ("15572", "14324"), "operating_lease_cost": ("2434", "2347"),
        "lease_discount_rate": ("6.7", "6.5"), "current_liabilities": ("107469", "96584"), "total_liabilities": ("178488", "163131"),
        "non_controlling_interests": ("6270", "6408"), "redeemable_interests": ("293", "271"), "equity": ("99617", "91013"), "equity_all": ("105887", "97421"),
        "cash_flow_cash": ("11321", "9536")},
    "BA": {
        "revenue": ("89463", "66517", "77794"), "cost_of_revenue": ("85174", "68508", "70070"), "operating_income": ("4281", "-10707", "-773"),
        "interest_expense": ("2771", "2725", "2459"), "pretax_income": ("2635", "-12210", "-2005"), "income_tax": ("397", "-381", "237"),
        "net_income_all": ("2238", "-11829", "-2242"), "net_income": ("2235", "-11817", "-2222"), "net_income_outside": ("3", "-12", "-20"),
        "depreciation_amortisation": ("1953", "1836", "1861"), "share_based_pay": ("426", "407", "690"), "operating_cash_flow": ("1065", "-12080", "5960"),
        "capital_expenditure": ("2942", "2230", "1527"), "dividends": ("331", None, None), "cash": ("10921", "13801", "12691"),
        "cash_and_investments": ("29400", "26282", "15965"), "current_assets": ("128459", "127998", "109275"), "total_assets": ("168235", "156363", "137012"),
        "borrowings": ("54098", "53864", "52307"), "operating_lease_liabilities": (None, "2094", "1814"), "operating_lease_cost": (None, "530", "457"),
        "lease_discount_rate": (None, "3.43", "3.21"), "current_liabilities": ("108115", "97078", "95827"), "total_liabilities": ("162778", "160277", "154240"),
        "non_controlling_interests": ("3", "-6", "5"), "preferred_shares": ("5750", "5750", None), "equity": ("5454", "-3908", "-17233"),
        "equity_all": ("5457", "-3914", "-17228"), "disposal_gain": ("9672", None, None), "cash_flow_cash": ("11663", "13822", "12713"),
        "restricted_cash": ("742", "21", "22")}}
OF_PARTS = {"MSFT": {"cash_and_investments": "cash + short-term investments", "borrowings": "current portion + long-term debt + finance leases"},
            "WMT": {"interest_expense": "interest on debt + on finance leases", "cash_and_investments": "cash; no short-term investments are printed",
                    "borrowings": "short-term borrowings + long-term debt, both parts + finance leases, both parts",
                    "operating_lease_liabilities": "both parts", "total_liabilities": "total assets - total equity - redeemable interest"},
            "BA": {"cash_and_investments": "cash + short-term and other investments", "borrowings": "2025: the two printed debt lines; 2024 and 2023: Total debt"}}
# Ours where it is not the printed figure (None: our cell is empty), and why.
ROUNDED = "The filing names no total in the SEC's standard words. Ours adds depreciation and the amortisation of intangible assets, which the notes give in " \
          "billions; the printed line is \"Depreciation, amortization, and other\". The cell says so."
NO_AMOUNT = "The SEC's data names only the dividends on these shares, not their amount. Our cell is empty with that reason."
DIFFERENT: dict[tuple[str, str], tuple[tuple[str | None, ...], str]] = {
    ("MSFT", "depreciation_amortisation"): (("39000", "28000"), ROUNDED),
    ("BA", "preferred_shares"): ((None, None, None), NO_AMOUNT)}

Printed = Callable[[str], Decimal]
# What a measure must be, worked out here from the printed figures alone, by a second formula of its own. `p` is this year, `q` the year before.
BY_HAND: dict[str, Callable[[Printed, Printed], Decimal]] = {
    "revenue_growth": lambda p, q: (p("revenue") - q("revenue")) / q("revenue"),
    "operating_income_growth": lambda p, q: (p("operating_income") - q("operating_income")) / q("operating_income"),
    "gross_margin": lambda p, q: 1 - p("cost_of_revenue") / p("revenue"),
    "operating_margin": lambda p, q: p("operating_income") / p("revenue"),
    "net_margin": lambda p, q: p("net_income") / p("revenue"),
    "ebitda": lambda p, q: p("operating_income") + p("depreciation_amortisation"),
    "ebitda_leases": lambda p, q: p("operating_income") + p("depreciation_amortisation") + p("operating_lease_cost"),
    "cash_against_profit": lambda p, q: p("operating_cash_flow") / p("net_income"),
    "free_cash_flow": lambda p, q: p("operating_cash_flow") - p("capital_expenditure"),
    "free_cash_flow_margin": lambda p, q: (p("operating_cash_flow") - p("capital_expenditure")) / p("revenue"),
    "share_based_pay_share": lambda p, q: p("share_based_pay") / p("revenue"),
    "net_operating_assets": lambda p, q: p("total_assets") - p("total_liabilities") + p("borrowings") - p("cash_and_investments"),
    "net_debt": lambda p, q: p("borrowings") - p("cash_and_investments"),
    "net_debt_leases": lambda p, q: p("borrowings") + p("operating_lease_liabilities") - p("cash_and_investments"),
    "net_debt_to_ebitda": lambda p, q: (p("borrowings") - p("cash_and_investments")) / (p("operating_income") + p("depreciation_amortisation")),
    "cover": lambda p, q: p("operating_income") / p("interest_expense"),
    "cash_to_dividends": lambda p, q: -p("dividends"),
    "cash_to_buybacks": lambda p, q: -p("buybacks"),
}


@cache
def answer(ticker: str) -> dict:
    return sec.parsed((FOLDER / f"companies_sec_{ticker.lower()}.json").read_bytes())


@cache
def real(ticker: str) -> Figures:
    return from_sec(answer(ticker), NUMBERS[ticker], REGISTRY.lines, NAMES)


def year(ticker: str, back: int = 0) -> Column:
    return real(ticker).years[-1 - back]


def ours(ticker: str, line: str, back: int = 0) -> Decimal | None:
    """In millions, or in percent."""
    column, about = year(ticker, back), REGISTRY.lines[line]
    reported = real(ticker).get(line, column.start if about.period == "flow" else None, column.end)
    return None if reported is None else reported.last.value * 100 if about.unit == "rate" else reported.last.value / MILLION


def measure(ticker: str, name: str, column: Column | None = None) -> Result:
    found = real(ticker)
    return calculate(REGISTRY, Company("ordinary", found, None, audit.failed(audit.run(found, REGISTRY.lines))), name, column or year(ticker))


def printed_in(ticker: str, at: int) -> Printed:
    """The printed figures of one year, `at` years back; KeyError or IndexError where a figure is not printed."""
    def one(line: str) -> Decimal:
        text = PRINTED[ticker][line][at]
        if text is None:
            raise KeyError(line)
        return Decimal(text)
    return one


def by_hand(ticker: str, name: str, back: int = 0) -> Decimal | None:
    """None where a printed figure is missing, or is not a base to divide by."""
    try:
        return BY_HAND[name](printed_in(ticker, back), printed_in(ticker, back + 1))
    except (KeyError, IndexError):
        return None


# ── our figure against the printed one ─────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("ticker, line", [(ticker, line) for ticker, lines in PRINTED.items() for line in lines])
def test_every_line_is_the_printed_figure_or_differs_for_a_reason_we_know(ticker: str, line: str) -> None:
    printed = PRINTED[ticker][line]
    wanted, _ = DIFFERENT.get((ticker, line), (printed, ""))
    for back, (print_, want) in enumerate(zip(printed, wanted, strict=True)):
        if print_ is not None:
            assert ours(ticker, line, back) == (None if want is None else Decimal(want)), (ticker, line, year(ticker, back).end)


def test_the_years_are_the_companies_own() -> None:
    assert [str(year(ticker).end) for ticker in PRINTED] == ["2026-06-30", "2026-01-31", "2025-12-31"]
    assert [str(real(ticker).last_twelve_months().at) for ticker in PRINTED] == ["2026-09-30", "2026-10-31", "2026-09-30"]


# Where the second formula gives a number and our cell is empty on purpose: growth from a loss, and a ratio to a loss.
NO_MEANING = {("BA", 0): {"operating_income_growth"}, ("BA", 1): {"operating_income_growth", "cash_against_profit", "net_debt_to_ebitda"}}


@pytest.mark.parametrize("ticker, back, at_least", [("MSFT", 0, 14), ("WMT", 0, 14), ("BA", 0, 14), ("BA", 1, 13)])  # Boeing prints three years: 2024 over 2023 too
def test_every_measure_is_what_the_printed_figures_give(ticker: str, back: int, at_least: int) -> None:
    compared = 0
    for name in BY_HAND:
        want = by_hand(ticker, name, back)
        if want is None or ticker == "MSFT" and "ebitda" in name:  # its depreciation differs, as above
            continue
        got = measure(ticker, name, year(ticker, back))
        if name in NO_MEANING.get((ticker, back), ()):
            assert (got.value, got.reason) == (None, M.NO_MEANING)
            continue
        scale = MILLION if REGISTRY.measures[name].unit == "money" else 1
        assert got.value is not None and abs(got.value / scale - want) < Decimal("0.0000001"), (ticker, name, got)
        compared += 1
    assert compared >= at_least


# ── the returns on operating assets, by hand from the printed figures ──────────────────────────────────────────────
STATUTORY = Decimal("0.21")


def operating_assets(p: Printed) -> Decimal:
    return p("total_assets") - p("cash_and_investments") - (p("total_liabilities") - p("borrowings"))


# (company, years back) → why the year's own rate is not used; None: it is used. What is said here was found by the rule, not typed to fit:
# Boeing 2025: 397 of tax on 2,635 is 15.1%; without the gain of 9,672, taxed at 21%, it is -1,634 on -7,037, or 23.2%: moved by 8.2 points.
RATES: dict[tuple[str, int], str | None] = {
    ("MSFT", 0): None, ("WMT", 0): None,
    ("BA", 0): "the year's own rate is moved by more than five points by a one-off item: gain or loss on disposals of assets",
    # Boeing 2024: a benefit of 381 on a loss of 12,210 is 3.1%. The first run of this test expected that rate and was wrong: the SEC's data holds
    # the tax note's 3,145 for a changed valuation allowance, which the control numbers do not print; without it the rate is 3,526 / 12,210 = 28.9%.
    ("BA", 1): "the year's own rate is moved by more than five points by a one-off item: tax effect of a changed valuation allowance"}


@pytest.mark.parametrize("ticker, back", list(RATES))
def test_the_returns_on_operating_assets_are_what_the_printed_figures_give(ticker: str, back: int) -> None:
    """Plain: operating income after tax over the average of the opening and closing net operating assets. Adjusted for leases: the
    interest part of the lease cost (average lease liability times the printed discount rate) is added above, the lease liabilities below."""
    p, q, column = printed_in(ticker, back), printed_in(ticker, back + 1), year(ticker, back)
    own = p("income_tax") / p("pretax_income")
    rate = measure(ticker, "tax_rate_used", column)
    because = RATES[(ticker, back)]
    want_rate = STATUTORY if because else own
    assert 0 <= own <= Decimal("0.35")  # the rule's other two cases do not arise at these four
    near = Decimal("0.0000001")
    assert abs(rate.value - want_rate) < near, rate
    assert [note for note in rate.notes if "statutory" in note] == ([f"US statutory tax rate of 21% used, because {because}"] if because else [])
    average = (operating_assets(p) + operating_assets(q)) / 2
    plain = measure(ticker, "return_on_operating_assets", column)
    assert plain.value is not None and abs(plain.value - p("operating_income") * (1 - want_rate) / average) < near, plain
    try:
        leases, interest = (p("operating_lease_liabilities") + q("operating_lease_liabilities")) / 2, p("lease_discount_rate") / 100
    except KeyError:
        assert (ticker, back) == ("BA", 0)  # the release prints no leases
        return
    adjusted = measure(ticker, "return_on_operating_assets_leases", column)
    want = (p("operating_income") + leases * interest) * (1 - want_rate) / (average + leases)
    assert adjusted.value is not None and abs(adjusted.value - want) < near, adjusted


@pytest.mark.parametrize("ticker, back, plain, adjusted", [
    ("MSFT", 0, "0.30870", "0.29410"), ("WMT", 0, "0.16018", "0.14966"), ("BA", 0, "0.12567", None), ("BA", 1, "-0.39542", "-0.36006")])
def test_the_returns_worked_out_on_paper(ticker: str, back: int, plain: str, adjusted: str | None) -> None:
    """The same again as numbers typed from a calculator, to five places, so that the test above cannot agree with the code by sharing a slip.
    Microsoft: 155,237 × (1 - 32,185 / 165,934) over the average of 472,432 and 338,237; with leases, 155,237 + 22,393 × 3.7% above and
    22,393 more below. Boeing 2025 at 21%: 4,281 × 0.79 over the average of 30,155 and 23,668. Boeing 2024 at 21%: -10,707 × 0.79 over the
    average of 23,668 and 19,114; with leases, -10,707 + 1,954 × 3.43% above and 1,954 more below. (At its own 3.1% the two would be -0.48492
    and -0.44155.)"""
    column = year(ticker, back)
    for name, want in (("return_on_operating_assets", plain), ("return_on_operating_assets_leases", adjusted)):
        if want is not None:
            assert abs(measure(ticker, name, column).value - Decimal(want)) < Decimal("0.00005"), (ticker, name)


# ── the audit checks ───────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("ticker", list(PRINTED))
def test_the_checks_hold_and_the_newest_year_balances(ticker: str) -> None:
    checks = audit.run(real(ticker), REGISTRY.lines)
    failed = [(check.name, str(check.end), check.difference) for check in checks if check.status == audit.FAILED]
    assert failed == []
    # Boeing's report of 27 October 2026: 11,663 + (-2,081) misses the closing 9,541 by 41, the cash of a business held for sale at the opening day
    explained = [(str(check.end), check.difference) for check in checks if "held for sale" in check.because]
    assert explained == ([("2026-09-30", 0)] if ticker == "BA" else [])
    passed = {check.name for check in checks if check.status == audit.PASSED and check.end == year(ticker).end}
    assert audit.BALANCE in passed and len(passed) >= 3


def test_the_cash_flows_add_up_at_all_three() -> None:
    for ticker in PRINTED:
        [check] = {(check.status, check.difference) for check in audit.run(real(ticker), REGISTRY.lines)
                   if check.name == "the cash flows add up to the change in cash" and check.end == year(ticker).end and check.document.kind == "annual"}
        assert check == (audit.PASSED, 0), ticker


# ── what the real answers taught ───────────────────────────────────────────────────────────────────────────────────
def test_the_shares_come_from_the_cover_only() -> None:
    """Boeing files its issued shares under CommonStockSharesOutstanding: 1,012 million, with 228 million of them held by itself."""
    filed = answer("BA")["facts"]["us-gaap"]["CommonStockSharesOutstanding"]["units"]["shares"]
    assert {row["val"] for row in filed} == {1012261159}
    counts = {figure.value for figure in real("BA").all if figure.line == "shares_outstanding"}
    assert counts and max(counts) < 800 * MILLION


def test_the_covers_count_is_near_the_weighted_shares_at_all_three() -> None:
    """None of the three has a second class of ordinary shares: every cover count of the cuts is taken, and none is refused."""
    for ticker in PRINTED:
        found = real(ticker)
        assert len([figure for figure in found.all if figure.line == "shares_outstanding"]) >= 4 and not [gap for gap in found.gaps if gap.line == "shares_outstanding"]


def test_interest_is_what_the_income_statement_says_not_the_note() -> None:
    """Walmart prints 2,318 on debt and 481 on finance leases; the SEC's data has only the lease note's 383. Its net interest and its interest
    income are there: 2,431 net after 368 of income is 2,799 of expense."""
    [reported] = [figure for figure in real("WMT").all if figure.line == "interest_expense" and figure.start == year("WMT").start and figure.end == year("WMT").end]
    assert reported.place == "InvestmentIncomeInterest - InterestIncomeExpenseNonoperatingNet" and reported.value == 2799 * MILLION


def test_preferred_shares_known_only_by_their_dividends_empty_the_enterprise_value() -> None:
    column = real("BA").last_twelve_months()
    priced = Company("ordinary", real("BA"), M.Close(dt.date(2026, 12, 24), Decimal(200)))
    cell = calculate(REGISTRY, priced, "enterprise_value", column)
    assert (cell.value, cell.reason) == (None, M.NOT_REPORTED) and "names only the dividends (part of: preferred shares)" in cell.detail
    other = calculate(REGISTRY, Company("ordinary", real("WMT"), priced.close), "enterprise_value", real("WMT").last_twelve_months())
    assert other.value is not None and "the filing has no line for preferred shares" in other.notes


def test_a_missing_line_at_the_three() -> None:
    """Short-term debt at Microsoft and short-term investments at Walmart count as none: the balance sheets add up without them."""
    debt, cash = measure("MSFT", "net_debt"), measure("WMT", "net_debt")
    assert debt.value == (106888 - 76843) * MILLION and cash.value == (51523 - 10727) * MILLION
    said = "and its balance sheet adds up without it: counted as none"
    assert f"the filing names no short-term debt, {said}" in "".join(debt.notes) and f"the filing names no short-term investments, {said}" in "".join(cash.notes)
    assert not any("counted as none" in note for name in ("net_debt", "net_debt_leases") for note in measure("BA", name).notes)


def balance_sheets(ticker: str) -> list[dict[str, Decimal]]:
    """Every balance sheet of the cut: tag → amount."""
    sheets: dict[tuple[str, str], dict[str, Decimal]] = {}
    for tag, about in answer(ticker)["facts"]["us-gaap"].items():
        for row in about["units"].get("USD", []):
            if "start" not in row:
                sheets.setdefault((row["accn"], row["end"]), {})[tag] = Decimal(row["val"])
    return [sheet for sheet in sheets.values() if {"AssetsCurrent", "LiabilitiesCurrent"} <= set(sheet)]


OWN = {"AssetsCurrent": ("ShortTermInvestments",), "LiabilitiesCurrent": ("ShortTermBorrowings", "CommercialPaper", "DebtCurrent")}


@pytest.mark.parametrize("ticker, total, sheets, other", [
    ("MSFT", "AssetsCurrent", 8, 0), ("MSFT", "LiabilitiesCurrent", 8, 0), ("WMT", "AssetsCurrent", 9, 0), ("WMT", "LiabilitiesCurrent", 9, 0),
    ("BA", "LiabilitiesCurrent", 10, 1), ("BA", "AssetsCurrent", 10, 7)])
def test_the_printed_subtotals_catch_a_line_filed_under_another_name(ticker: str, total: str, sheets: int, other: int) -> None:
    """The rule on every balance sheet of the cut: with the company's own short-term debt or investments taken off the subtotal, our list of
    lines equals it; with them in it and their name hidden, it is short. `other`: sheets with one more line that has no
    name on our list (Boeing's customer financing, and what it holds for sale): there the rule proves nothing, and a missing line stays missing."""
    checked = short = 0
    for sheet in balance_sheets(ticker):
        together = total == "AssetsCurrent" and "CashCashEquivalentsAndShortTermInvestments" in sheet  # cash and investments in one line
        own = Decimal(0) if together else sum((sheet[tag] for tag in OWN[total] if tag in sheet), Decimal(0))
        hidden = {tag: value for tag, value in sheet.items() if tag not in OWN[total]}
        checked += 1
        short += not _Reading({**hidden, total: sheet[total] - own}, NAMES).adds_up(total)
        if own:
            assert not _Reading(hidden, NAMES).adds_up(total)
    assert (checked, short) == (sheets, other)
