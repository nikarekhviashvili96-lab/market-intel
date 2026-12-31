"""An INVENTED company with quarterly reports, for the tests of the quarters (SPEC-0026, D-761 point 2): no figure is of a real company.
Amounts are in millions. The fiscal year is the calendar year unless `shift` moves it; a quarterly report gives its three months and
its year to date for the income statement, only the year to date for the cash flow, and the same periods of the year before."""

from __future__ import annotations

import datetime as dt
from typing import Any

from ingest.companies.figures import Document, Figure
from tests.companies_made_up import day, document, figures

# line → the three months of the four quarters; the fourth stands in no report of its own
INCOME: dict[int, dict[str, tuple[int, int, int, int]]] = {
    2025: {"revenue": (200, 230, 260, 310), "operating_income": (40, 46, 52, 62), "net_income": (26, 30, 34, 40),
           "depreciation_amortisation": (11, 12, 13, 14), "interest_expense": (5, 5, 5, 5)},
    2024: {"revenue": (160, 190, 210, 240), "operating_income": (30, 36, 42, 52), "net_income": (20, 24, 28, 34),
           "depreciation_amortisation": (12, 13, 14, 11), "interest_expense": (5, 5, 5, 5)},
    2023: {"revenue": (130, 150, 170, 250), "operating_income": (25, 30, 35, 50), "net_income": (16, 20, 24, 30),
           "depreciation_amortisation": (10, 10, 10, 10), "interest_expense": (5, 5, 5, 5)},
}
# only ever given for the year to date
CASH: dict[int, dict[str, tuple[int, int, int, int]]] = {
    2025: {"operating_cash_flow": (30, 50, 60, 55), "capital_expenditure": (15, 18, 21, 21)},
    2024: {"operating_cash_flow": (25, 40, 50, 45), "capital_expenditure": (12, 15, 16, 17)},
    2023: {"operating_cash_flow": (20, 30, 40, 35), "capital_expenditure": (10, 12, 13, 15)},
}
SHARES = {"weighted_shares": 10}  # the same in every period: an average is never the difference of two averages
# at each quarter's end
SHEET: dict[int, tuple[dict[str, int], ...]] = {
    2025: ({"borrowings": 360, "cash_and_investments": 160, "inventory": 130}, {"borrowings": 370, "cash_and_investments": 170, "inventory": 135},
           {"borrowings": 380, "cash_and_investments": 180, "inventory": 140}, {"borrowings": 400, "cash_and_investments": 200, "inventory": 150}),
    2024: ({"borrowings": 330, "cash_and_investments": 120, "inventory": 105}, {"borrowings": 340, "cash_and_investments": 130, "inventory": 110},
           {"borrowings": 345, "cash_and_investments": 140, "inventory": 120}, {"borrowings": 350, "cash_and_investments": 150, "inventory": 125}),
    2023: ({"borrowings": 300, "cash_and_investments": 100, "inventory": 90}, {"borrowings": 310, "cash_and_investments": 105, "inventory": 95},
           {"borrowings": 320, "cash_and_investments": 110, "inventory": 100}, {"borrowings": 325, "cash_and_investments": 115, "inventory": 100}),
}
ENDS = ((3, 31), (6, 30), (9, 30), (12, 31))


def ends(year: int, shift: int = 0) -> list[dt.date]:
    """The four quarter ends of a fiscal year; `shift` moves each by so many days (a year that ends elsewhere)."""
    return [dt.date(year, month, last) + dt.timedelta(days=shift) for month, last in ENDS]


def starts(year: int, shift: int = 0) -> list[dt.date]:
    return [dt.date(year, 1, 1) + dt.timedelta(days=shift), *(end + dt.timedelta(days=1) for end in ends(year, shift)[:3])]


def _period(of: Document, year: int, first: int, last: int, shift: int, changed: dict[str, Any]) -> list[Figure]:
    """The quarters `first` to `last` (0 to 3) of a year as one period in one report."""
    values: dict[str, Any] = {line: sum(four[first:last + 1]) for line, four in {**INCOME[year], **CASH[year]}.items()}
    if first > 0:
        values = {line: value for line, value in values.items() if line in INCOME[year]}  # the cash flow only from the year's start
    values |= SHARES | SHEET[year][last]
    values |= {line: value for (when, line), value in changed.items() if when == (year, first, last)}
    return figures(of, str(starts(year, shift)[first]), str(ends(year, shift)[last]), values)


def reports(years: tuple[int, ...] = (2023, 2024, 2025), shift: int = 0, changed: dict[tuple[tuple[int, int, int], str], Any] | None = None,
            upto: tuple[int, int] | None = None, again: dict[tuple[tuple[int, int, int], str], Any] | None = None) -> list[Figure]:
    """Three quarterly reports and the annual report of each year. A quarterly report repeats the same periods of the year before
    when that year is among `years`. `changed`: ((year, first quarter, last quarter), line) → another amount, None for no figure,
    in the report of that year itself; `again`: the same, in the quarterly report of the NEXT year that repeats the period;
    `upto`: (year, quarter) of the last report that is there, 0 to 3."""
    changed, again = changed or {}, again or {}
    found: list[Figure] = []
    for year in years:
        for quarter in range(3):
            if upto and (year, quarter) > upto:
                continue
            filed = ends(year, shift)[quarter] + dt.timedelta(days=30)
            of = document(f"quarter-{year}-{quarter + 1}", str(filed), "quarterly")
            for when in (year, year - 1) if year - 1 in INCOME and year - 1 >= min(years) else (year,):
                own = changed if when == year else again
                found += _period(of, when, quarter, quarter, shift, own)
                if quarter:
                    found += _period(of, when, 0, quarter, shift, own)
        if not upto or (year, 3) <= upto:
            found += _period(document(f"annual-{year}", str(ends(year, shift)[3] + dt.timedelta(days=40))), year, 0, 3, shift, changed)
    return found


__all__ = ["CASH", "INCOME", "SHEET", "day", "ends", "reports", "starts"]
