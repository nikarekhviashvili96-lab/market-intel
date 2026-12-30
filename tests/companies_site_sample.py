"""The INVENTED companies of the site's browser tests (PLAN-0017 T5): python -m tests.companies_site_sample

Runs the real job (ingest/companies/job.py) on an invented SEC and writes what the tables would then hold to
web/tests/fixtures/companies-sample.json, so that the pages are tested on rows as the job makes them. No company, number or filing
in it is a real one. Run this one command again after a change of the lines, the measures, the checks or the job:
tests/test_companies_site_sample.py is red until then. The file is read by web/e2e/fake-supabase.ts and by the site's unit tests.
"""

from __future__ import annotations

import datetime as dt
import json
import uuid
from decimal import Decimal
from pathlib import Path
from typing import Any
from unittest.mock import patch

from ingest.companies import job
from ingest.companies.figures import Figures, from_sec
from ingest.companies.measures import Close
from tests.companies_made_up import REGISTRY
from tests.companies_stand_ins import NAMES, Facts, Memory, Sec, put

OUT = Path(__file__).parent.parent / "web" / "tests" / "fixtures" / "companies-sample.json"
NOW = dt.datetime(2026, 12, 28, 9, tzinfo=dt.UTC)
YEARS = range(2021, 2027)
COLUMNS = {
    "documents": ("id", "company_id", "link", "form", "kind", "is_amendment", "period_start", "period_end", "filed"),
    "figures_current": ("id", "company_id", "document_id", "line_id", "segment", "period_start", "period_end", "value", "unit", "currency", "note"),
    "checks_current": ("id", "company_id", "document_id", "name", "period_start", "period_end", "status", "difference", "because"),
    "measures_current": ("id", "company_id", "measure_id", "measure_version", "unit", "segment", "basis", "fiscal_year", "period_start", "period_end",
                         "value", "currency", "reason", "detail", "notes", "restated", "failed_checks", "close_day", "close_price"),
    "measure_figures": ("measure_id", "figure_id", "company_id"),
    "measure_definitions": ("id", "version", "label", "words", "unit", "places", "better", "source"),
    "lines": ("id", "version", "name", "meaning", "unit", "statement", "period"),
    "readings": ("id", "addition_id", "company_id", "started_at", "ended_at", "outcome", "detail"),
    "additions": ("id", "created_at", "ticker"),
    "industries_current": ("company_id", "playbook", "second_playbook", "reason", "created_by"),
}


def year_of(year: int) -> tuple[dict[str, Any], dict[str, Any]]:
    """The flows of one fiscal year and the balance sheet at its end, in millions."""
    n = year - 2021
    revenue = [7120, 7810, 8460, 8290, 9180, 10240][n]
    operating = [980, 1130, 1290, 1010, 1420, 1710][n]
    net, cash_flow = [702, 815, 921, 688, 1015, 1232][n], [1010, 1080, 1340, 1190, 1460, 1390][n]
    pretax = operating - 90 - 6 * n
    flows: dict[str, Any] = {
        "revenue": revenue, "cost_of_revenue": round(revenue * 0.61), "gross_profit": revenue - round(revenue * 0.61), "operating_income": operating,
        "interest_expense": 90 + 6 * n, "pretax_income": pretax, "income_tax": pretax - net, "net_income": net,
        "depreciation_amortisation": 310 + 22 * n, "share_based_pay": 95 + 14 * n, "research_development": 118 + 11 * n, "operating_lease_cost": 120 + 9 * n,
        "operating_cash_flow": cash_flow, "capital_expenditure": 390 + 35 * n, "investing_cash_flow": -[520, 610, 1480, 455, 590, 720][n],
        "debt_raised": [300, 0, 900, 250, 0, 400][n], "debt_repaid": [250, 150, 200, 600, 350, 300][n], "buybacks": [200, 220, 150, 100, 310, 480][n],
        "weighted_shares": 412 - 4 * n,  # the cover's count is held against it
    }
    if year > 2022:
        flows["dividends"] = 180 + 12 * n
    out = flows["debt_raised"] - flows["debt_repaid"] - flows["buybacks"] - flows.get("dividends", 0)
    flows |= {"financing_cash_flow": out, "change_in_cash": cash_flow + flows["investing_cash_flow"] + out}
    if year == 2024:
        flows |= {"restructuring": 210, "goodwill_impairment": 145}
    if year >= 2025:
        flows["litigation"] = {2025: 38, 2026: 64}[year]
    cash = [900, 1000, 1206, 1275, 1257, 1307][n]  # each the one before and the change of the year
    debt, assets = [2400, 2250, 2950, 2600, 2250, 2350][n], [7900, 8300, 9700, 9600, 9950, 10700][n]
    owed = debt + 1900 + 130 * n
    held: dict[str, Any] = {
        "cash": cash, "cash_flow_cash": cash, "cash_and_investments": cash + 260, "goodwill": 1450 if year < 2024 else 1305, "total_assets": assets,
        "inventory": [1180, 1290, 1420, 1530, 1610, 1700][n], "total_liabilities": owed, "current_assets": 3600 + 150 * n, "current_liabilities": 1700 + 90 * n, "borrowings": debt,
        "operating_lease_liabilities": 610 + 35 * n, "equity": assets - owed}
    if year >= 2024:
        held["lease_discount_rate"] = "0.047"
    if year == 2025:
        held["equity"] += 12  # the failed check: assets are 12 million short of liabilities and equity
    return flows, held


def tools() -> Facts:
    """Six annual reports (each repeats the two years before), one of them amended, and a quarterly report after the last."""
    facts: Facts = {"cik": 990001, "entityName": "Invented", "facts": {}}
    for year in YEARS:
        about = (f"0000990001-{year - 2000}-000010", f"{year}-08-14", "10-K")
        for of in range(max(year - 2, 2021), year + 1):
            flows, held = year_of(of)
            if (year, of) == (2025, 2025):
                flows["revenue"] = 9105  # first reported; the next year's report says 9,180
                flows["cost_of_revenue"] = flows["revenue"] - flows["gross_profit"]
            put(facts, flows, f"{of - 1}-07-01", f"{of}-06-30", *about)
            if of >= year - 1:
                put(facts, held, "", f"{of}-06-30", *about)
        put(facts, {"shares_outstanding": 410 - 4 * (year - 2021)}, "", f"{year}-08-01", *about)
    put(facts, {"share_based_pay": 141}, "2023-07-01", "2024-06-30", "0000990001-24-000031", "2024-11-20", "10-K/A")
    quarter = ("0000990001-26-000044", "2026-11-05", "10-Q")
    for of, share, borrowed in ((2026, 0.262, 2310), (2025, 0.251, 2240)):
        flows, held = year_of(of)
        flows = {name: round(value * share) for name, value in flows.items() if name != "litigation"} | {"weighted_shares": flows["weighted_shares"]}
        flows["change_in_cash"] = flows["operating_cash_flow"] + flows["investing_cash_flow"] + flows["financing_cash_flow"]
        cash = held["cash"] + flows["change_in_cash"]
        held |= {"cash": cash, "cash_flow_cash": cash, "cash_and_investments": cash + 260, "borrowings": borrowed}
        held["equity"] = held["total_assets"] - held["total_liabilities"]
        put(facts, flows, f"{of}-07-01", f"{of}-09-30", *quarter)
        put(facts, held, "", f"{of}-09-30", *quarter)
    put(facts, {"shares_outstanding": 388}, "", "2026-10-30", *quarter)
    return facts


def in_order(*asked: Any) -> Figures:
    """The job's own reading, its figures in one fixed order: the reader goes through sets, whose order Python changes at every
    start, and the rows' numbers follow it."""
    found = from_sec(*asked)
    return Figures(sorted(found.all, key=lambda f: (f.document.id, f.line, f.start or f.end, f.end)),
                   sorted(found.gaps, key=lambda g: (g.document.id, g.line, g.start or g.end, g.end)))


def made() -> str:
    """The text of the file, the same every time for the same code."""
    sec, db = Sec(), Memory()
    sec.company(990001, "ZZTOOL", tools(), name="Invented Tools Company", sic="3490", fiscalYearEnd="0630")
    sec.company(990002, "ZZBANK", name="Invented Savings Bank", sic="6022")
    db.closes["ZZTOOL"] = Close(dt.date(2026, 12, 24), Decimal("61.40"))
    db.ask("ZZTOOL", "ZZBANK", "ZZNONE")
    with patch.object(job, "from_sec", in_order):
        assert job.Job(db, sec.reader(), REGISTRY, NAMES, lambda: NOW).run(False) == 0
    db.ask("ZZWAIT")

    numbers: dict[uuid.UUID, str] = {}

    def plain(value: Any) -> Any:
        if isinstance(value, uuid.UUID):  # the same file every time
            return numbers.setdefault(value, f"00000000-0000-4000-8000-{0xC0000000 + len(numbers):012x}")
        if isinstance(value, Decimal):
            return int(value) if value == value.to_integral_value() else float(round(value, 10))
        return value.isoformat() if isinstance(value, dt.date) else value

    asked = {row["id"]: row for row in db.tables["additions"]}
    for n, row in enumerate(asked.values()):
        row["created_at"] = NOW - dt.timedelta(hours=1) + dt.timedelta(minutes=n)
    tables = {name.removesuffix("_current"): rows for name, rows in db.tables.items()}
    out: dict[str, Any] = {name: {"columns": columns, "rows": [[plain(row.get(one)) for one in columns] for row in tables[name.removesuffix("_current")]]}
                           for name, columns in COLUMNS.items()}
    listed = []
    for company in db.tables["companies"]:
        [details] = [row for row in db.tables["company_details"] if row["company_id"] == company["id"]]
        filed = [row["filed"] for row in db.tables["documents"] if row["company_id"] == company["id"]]
        listed.append([plain(one) for one in (company["id"], company["cik"], *(details[name] for name in job.DETAILS), max(filed, default=None))])
    out["company_list"] = {"columns": ("id", "cik", *job.DETAILS, "latest_filed"), "rows": listed}
    text = ",\n".join(f' {json.dumps(name)}: {{"columns": {json.dumps(table["columns"])}, "rows": [\n  '
                      + ",\n  ".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in table["rows"]) + "]}" for name, table in out.items())
    return "{\n" + text + "\n}\n"


def main() -> None:
    text = made()
    OUT.write_text(text, encoding="utf-8", newline="\n")
    print({name: len(table["rows"]) for name, table in json.loads(text).items()}, len(text))


if __name__ == "__main__":
    main()
