"""The last eight quarters of one company as our code reads them from a SAVED answer of the SEC, as a table to lay beside the
company's printed reports (SPEC-0026, D-761 point 2; docs/domain/companies-quarters-comparison.md):

    python -m ingest.companies.quarters_table <the saved company facts, a .json file> <the SEC's number of the company>

It asks nobody anything and stores nothing. Amounts are in millions of dollars; "(c)" marks an amount no report gives and that was
made from year-to-date figures; a cell without an amount holds the reason. It prints figures of one company: run it on your own
machine or as a file to download, never into a public log.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from ingest.companies import measures, quarters, registry
from ingest.companies.figures import from_sec

LINES = ("revenue", "cost_of_revenue", "operating_income", "net_income", "depreciation_amortisation", "operating_cash_flow", "capital_expenditure",
         "weighted_shares_diluted", "cash_and_investments", "total_assets", "borrowings", "equity")
MEASURES = ("revenue_growth", "operating_margin", "free_cash_flow", "net_debt_to_ebitda", "return_on_operating_assets")
MILLION = 1_000_000


def _cell(result: measures.Result, unit: str) -> str:
    if result.value is None:
        return f"none: {result.detail or result.reason}".replace("|", "/")
    shown = f"{result.value / MILLION:,.0f}" if unit in ("money", "shares") else f"{result.value * 100:.1f}%" if unit == "percent" else f"{result.value:.2f}x"
    return shown + (" (c)" if result.calculated else "") + (" [failed check]" if result.failed_checks else "")


def table(facts: dict[str, Any], cik: int, found: registry.Registry, names: registry.Mapping) -> str:
    company = measures.Company("ordinary", from_sec(facts, cik, found.lines, names))
    last = quarters.last(company.figures)
    rows = ["| | " + " | ".join(f"Q{one.number} FY{one.fiscal_year}" for one in last) + " |",
            "| three months | " + " | ".join(f"{one.start} to {one.end}" for one in last) + " |", "|---" * (len(last) + 1) + "|"]
    for line in LINES:
        rows.append(f"| {found.lines[line].name} | " + " | ".join(
            _cell(measures.line_of_quarter(found, company, line, one), found.lines[line].unit) for one in last) + " |")
    for name in MEASURES:
        about = found.measures[name]
        rows.append(f"| {about.label} ({found.over_a_quarter(name)}) | " + " | ".join(
            _cell(measures.calculate(found, company, name, one), about.unit) for one in last) + " |")
    return "\n".join(rows)


def main(arguments: list[str]) -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # type: ignore[union-attr]  # L-001
    if len(arguments) != 2 or not arguments[1].isdigit():
        print(__doc__)
        return 2
    found = registry.load()
    print(table(json.loads(Path(arguments[0]).read_text(encoding="utf-8")), int(arguments[1]), found, registry.mapping(found.lines)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
