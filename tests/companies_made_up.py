"""An INVENTED company for the tests of Companies: no figure here is of a real one. Amounts are in millions; the years are calendar
years. 2025 is the year the formulas are worked by hand on."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Any

from ingest.companies import registry
from ingest.companies.figures import Document, Figure, Figures
from ingest.companies.measures import Close, Company

REGISTRY = registry.load()
MILLION = Decimal(1_000_000)

Y2025: dict[str, Any] = {
    "revenue": 1000, "cost_of_revenue": 600, "gross_profit": 400, "operating_income": 200, "depreciation_amortisation": 50, "operating_lease_cost": 30,
    "interest_expense": 20, "pretax_income": 180, "income_tax": 45, "net_income_all": 135, "net_income_outside": 5, "net_income": 130, "share_based_pay": 40,
    "operating_cash_flow": 195, "investing_cash_flow": -100, "financing_cash_flow": -60, "exchange_rate_effect": -5, "change_in_cash": 30,
    "capital_expenditure": 75, "debt_raised": 90, "debt_repaid": 40, "net_short_term_borrowing": 10, "dividends": 50, "buybacks": 60,
    "total_assets": 1500, "current_assets": 600, "non_current_assets": 900, "cash": 120, "cash_flow_cash": 120, "cash_and_investments": 200, "goodwill": 150,
    "total_liabilities": 900, "current_liabilities": 300, "non_current_liabilities": 600, "borrowings": 400, "operating_lease_liabilities": 100,
    "lease_discount_rate": "0.04", "equity_all": 600, "equity": 570, "non_controlling_interests": 30, "liabilities_and_equity": 1500, "preferred_shares": 20,
    "research_development": 80, "advertising": 25, "inventory": 150, "customer_advances": 60,
}
Y2024: dict[str, Any] = {
    **Y2025, "revenue": 800, "cost_of_revenue": 500, "gross_profit": 300, "operating_income": 160, "operating_cash_flow": 160, "capital_expenditure": 60,
    "investing_cash_flow": -90, "financing_cash_flow": -50, "exchange_rate_effect": 0, "change_in_cash": 20, "cash": 90, "cash_flow_cash": 90,
    "total_assets": 1300, "current_assets": 500, "non_current_assets": 800, "cash_and_investments": 150, "total_liabilities": 800, "current_liabilities": 300,
    "non_current_liabilities": 500, "borrowings": 350, "operating_lease_liabilities": 80, "equity_all": 500, "equity": 470, "liabilities_and_equity": 1300,
    "inventory": 125,
}


def day(text: str) -> dt.date:
    return dt.date.fromisoformat(text)


def document(name: str, filed: str, kind: str = "annual", amends: bool = False, way: str = "sec") -> Document:
    return Document(name, kind, day(filed), f"https://invented.example/{name}", amends, way)


def figures(of: Document, start: str, end: str, values: dict[str, Any], segment: str | None = None) -> list[Figure]:
    """The figures of one period in one document; None leaves a line out."""
    found = []
    for line, value in values.items():
        if value is not None:
            about = REGISTRY.lines[line]
            amount = Decimal(str(value)) * (1 if about.unit == "rate" else MILLION)
            found.append(Figure(line, amount, day(end), of, f"Invented_{line}", day(start) if about.period == "flow" else None, segment))
    return found


def year(number: int, values: dict[str, Any], of: Document | None = None) -> list[Figure]:
    of = of or document(f"annual-{number}", f"{number + 1}-02-01")
    return figures(of, f"{number}-01-01", f"{number}-12-31", values)


def opening(number: int, values: dict[str, Any], of: Document) -> list[Figure]:
    """The balance sheet of the year before, as an annual report repeats it."""
    return figures(of, f"{number - 1}-01-01", f"{number - 1}-12-31", {line: value for line, value in values.items() if REGISTRY.lines[line].period == "date"})


def five_years(changed: dict[str, Any] | None = None) -> list[Figure]:
    """2021 to 2025; revenue 409.6, 500, 700, 800, 1000: uneven steps, so that only the right two years give a quarter a year."""
    found: list[Figure] = []
    for number, revenue in ((2021, "409.6"), (2022, 500), (2023, 700)):
        found += year(number, {**Y2024, "revenue": revenue})
    return found + year(2024, Y2024) + year(2025, {**Y2025, **(changed or {})})


def company(found: list[Figure], close: Close | None = None, **more: Any) -> Company:
    return Company(more.pop("kind", "ordinary"), Figures(found), close, **more)
