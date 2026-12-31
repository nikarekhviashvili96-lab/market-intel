"""The INVENTED companies of the site's browser tests (PLAN-0017 T5): python -m tests.companies_site_sample

Runs the real job (ingest/companies/job.py) on an invented SEC and writes what the tables would then hold to
web/tests/fixtures/companies-sample.json (three more companies for Compare to companies-compare-sample.json, and two with every quarterly
report to companies-quarters-sample.json), so that the pages are tested on rows as the job makes them. No company, number or filing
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

from ingest.companies import job, sec
from ingest.companies.figures import Figures, from_sec
from ingest.companies.measures import Close
from tests.companies_made_up import REGISTRY
from tests.companies_stand_ins import NAMES, Facts, Memory, Sec, put
from tests.test_companies_segments import CORPORATE, ELIMINATION, ITEM, SEG, fact, file

OUT = Path(__file__).parent.parent / "web" / "tests" / "fixtures" / "companies-sample.json"
BESIDE = OUT.with_name("companies-compare-sample.json")
BY_QUARTER = OUT.with_name("companies-quarters-sample.json")
RIVER = OUT.with_name("companies-river-sample.json")
NOW = dt.datetime(2026, 12, 28, 9, tzinfo=dt.UTC)
YEARS = range(2021, 2027)
COLUMNS = {
    "documents": ("id", "company_id", "link", "form", "kind", "is_amendment", "period_start", "period_end", "filed"),
    "figures_current": ("id", "company_id", "document_id", "line_id", "segment", "period_start", "period_end", "value", "unit", "currency", "place", "note"),
    "checks_current": ("id", "company_id", "document_id", "name", "period_start", "period_end", "status", "difference", "because"),
    "measures_current": ("id", "company_id", "measure_id", "measure_version", "unit", "segment", "basis", "fiscal_year", "period_start", "period_end",
                         "value", "currency", "reason", "detail", "notes", "restated", "failed_checks", "close_day", "close_price"),
    "measure_figures": ("measure_id", "figure_id", "company_id"),
    "measure_definitions": ("id", "version", "label", "words", "expression", "unit", "places", "better", "source"),
    "measure_names_current": ("measure_id", "short", "tells"),
    "lines": ("id", "version", "name", "meaning", "unit", "statement", "period"),
    "readings": ("id", "addition_id", "company_id", "started_at", "ended_at", "outcome", "detail"),
    "additions": ("id", "created_at", "ticker"),
    "industries_current": ("company_id", "playbook", "second_playbook", "reason", "created_by"),
}
QUARTERS = {"quarters_current": (
    "company_id", "kind", "item_id", "item_version", "unit", "fiscal_year", "quarter", "quarter_start", "quarter_end", "basis", "period_start", "period_end", "value",
    "currency", "calculated", "reason", "detail", "notes", "restated", "failed_checks", "figure_ids", "close_day", "close_price")}

ONCE = ("measure_definitions", "measure_names_current", "lines")  # the registries stand in the first file alone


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


def beside(cik: int, scale: int, month: int, day: int, last: int, change: Any = None) -> Facts:
    """A company to stand beside the tools company in Compare (PLAN-0017 T8): the same invented years, `scale` times as large, its fiscal
    year ending on another day and the last one in `last`; annual reports only, so it has no "last twelve months" of its own.
    `change` alters the flows and the balance sheet of a year, keeping the statements whole."""
    facts: Facts = {"cik": cik, "entityName": "Invented", "facts": {}}
    for year in range(2021, last + 1):
        ends = {of: dt.date(of, month, day) for of in range(year - 3, year + 1)}
        about = (f"{cik:010d}-{year - 2000}-000010", (ends[year] + dt.timedelta(days=45)).isoformat(), "10-K")
        for of in range(max(year - 2, 2021), year + 1):
            flows, held = year_of(of)
            if change:
                change(flows, held, of)
            flows, held = ({name: value * scale if isinstance(value, int) else value for name, value in one.items()} for one in (flows, held))
            put(facts, flows, (ends[of - 1] + dt.timedelta(days=1)).isoformat(), ends[of].isoformat(), *about)
            if of >= year - 1:
                put(facts, held, "", ends[of].isoformat(), *about)
        put(facts, {"shares_outstanding": (410 - 4 * (year - 2021)) * scale}, "", (ends[year] + dt.timedelta(days=32)).isoformat(), *about)
    return facts


def by_quarter(cik: int, scale: int, month: int, first: int, upto: tuple[int, int], change: Any = None, lag: int = 0) -> Facts:
    """A company with every quarterly report since the fiscal year `first`, which ends on the last day of `month`; `upto` is the last report,
    a year and how many of its quarters; `lag` takes the invented amounts of so many years before. A quarterly report gives the three months and the year to date of the income statement, the cash
    flow for the year to date alone, the balance sheet, and the same of the year before. `change` alters what one report says of a period."""
    facts: Facts = {"cik": cik, "entityName": "Invented", "facts": {}}

    def end(year: int, quarter: int) -> dt.date:  # of quarter 1 to 4; 0 is the end of the year before
        months = year * 12 + month - 1 - 3 * (4 - quarter)
        return dt.date(months // 12 + (months % 12 == 11), (months + 1) % 12 + 1, 1) - dt.timedelta(days=1)

    def three_months(year: int, quarter: int) -> dict[str, Any]:
        flows = {name: value for name, value in year_of(year - lag)[0].items() if name not in ("litigation", "restructuring", "goodwill_impairment", "weighted_shares", "change_in_cash")}
        parts = {name: [round(value * share) for share in (0.22, 0.24, 0.26)] for name, value in flows.items()}
        out = {name: [*three, flows[name] - sum(three)][quarter - 1] for name, three in parts.items()}
        return out | {"gross_profit": out["revenue"] - out["cost_of_revenue"], "change_in_cash": out["operating_cash_flow"] + out["investing_cash_flow"] + out["financing_cash_flow"]}

    def report(year: int, quarter: int) -> None:
        about = (f"{cik:010d}-{year - 2000:02d}-{quarter:06d}", (end(year, quarter) + dt.timedelta(days=35)).isoformat(), "10-K" if quarter == 4 else "10-Q")
        for of in (year, year - 1):
            to_date: dict[str, Any] = {}
            for one in range(1, quarter + 1):
                to_date = {name: to_date.get(name, 0) + value for name, value in three_months(of, one).items()}
            shares = {"weighted_shares": year_of(of - lag)[0]["weighted_shares"]}
            held = year_of(of - lag)[1]
            cash = year_of(of - lag - 1)[1]["cash"] + to_date["change_in_cash"]
            held |= {"cash": cash, "cash_flow_cash": cash, "cash_and_investments": cash + 260, "inventory": held["inventory"] - 25 * (4 - quarter)}
            balanced(held)
            cash_flow = {name for name in to_date if REGISTRY.lines[name].statement == "cash flow"}
            now = {name: value for name, value in three_months(of, quarter).items() if name not in cash_flow}
            periods = [(to_date | shares, end(of, 0)), *([(now | shares, end(of, quarter - 1))] if 1 < quarter < 4 else [])]
            for flows, before in periods:
                if change:
                    change((year, quarter), of, flows, held)
                put(facts, {name: value * scale for name, value in flows.items()}, (before + dt.timedelta(days=1)).isoformat(), end(of, quarter).isoformat(), *about)
            put(facts, {name: value if isinstance(value, str) else value * scale for name, value in held.items()}, "", end(of, quarter).isoformat(), *about)
        put(facts, {"shares_outstanding": (410 - 4 * (year - lag - 2021)) * scale}, "", (end(year, quarter) + dt.timedelta(days=30)).isoformat(), *about)

    for year in range(first, upto[0] + 1):
        for quarter in range(1, 5 if year < upto[0] else upto[1] + 1):
            report(year, quarter)
    return facts


def moved_and_short(report: tuple[int, int], of: int, flows: dict[str, Any], held: dict[str, Any]) -> None:
    """The report to September 2026 moves 40 million between two parts of the cash flow of the first nine months of 2025: what is made of
    them stays empty. The report to March 2026 gives the research of the first quarter of 2025 anew: a restated figure. And in the report
    to June 2026 the balance sheet is 12 million out: a failed check."""
    if report == (2026, 1) and of == 2025 and "research_development" in flows:
        flows["research_development"] += 3
    if report == (2026, 3) and of == 2025 and "operating_cash_flow" in flows:
        flows |= {"operating_cash_flow": flows["operating_cash_flow"] - 40, "investing_cash_flow": flows["investing_cash_flow"] + 40}
    if report == (2026, 2) and of == 2026:
        held["equity"] = held["total_assets"] - held["total_liabilities"] + 12


def balanced(held: dict[str, Any]) -> None:
    """Without the tools company's failed check of 2025: assets equal liabilities and equity in every year."""
    held["equity"] = held["total_assets"] - held["total_liabilities"]


def richer(flows: dict[str, Any], held: dict[str, Any], of: int) -> None:
    """A wider margin and hardly any debt: more cash than debt. Every check passes."""
    balanced(held)
    more = round(flows["revenue"] * 0.06)
    flows |= {"cost_of_revenue": flows["cost_of_revenue"] - more, "gross_profit": flows["gross_profit"] + more, "operating_income": flows["operating_income"] + more,
              "pretax_income": flows["pretax_income"] + more, "income_tax": flows["income_tax"] + more}
    held["borrowings"] = 400


def losing(flows: dict[str, Any], held: dict[str, Any], of: int) -> None:
    """An operating loss larger than depreciation: EBITDA below zero; a revenue that grows more slowly. Every check passes."""
    balanced(held)
    less = 400 * (of - 2021)
    flows |= {"revenue": flows["revenue"] - less, "cost_of_revenue": flows["cost_of_revenue"] - less}
    loss = -flows["depreciation_amortisation"] - 150
    flows |= {"operating_income": loss, "pretax_income": loss - flows["interest_expense"], "income_tax": 0, "net_income": loss - flows["interest_expense"]}


def burning(flows: dict[str, Any], held: dict[str, Any], of: int) -> None:
    """The newest year (2025: the report on 2026 is not filed yet) uses more cash than the business brings in: operating cash flow below nought, paid by new debt; no dividend,
    no buyback; and the currencies moved the cash, so that the change in cash is not the sum of the three totals."""
    balanced(held)
    if of != 2025:
        return
    flows.pop("dividends", None)
    flows |= {"revenue": 5400, "cost_of_revenue": 3294, "gross_profit": 2106, "operating_cash_flow": -310, "capital_expenditure": 300, "investing_cash_flow": -420,
              "debt_raised": 1500, "debt_repaid": 200, "buybacks": 0, "financing_cash_flow": 1300, "exchange_rate_effect": 12, "change_in_cash": 582}


GROSS, OPERATING = "us-gaap:GrossProfit", "us-gaap:OperatingIncomeLoss"


def with_segments(answers: dict[str, Any], cik: int, month: int, day: int, of: dict[int, dict[str, Any]], names: tuple[str, ...], profit: str) -> None:
    """The own data files of the company's three newest annual reports (PLAN-0017, segments), three years in each, which the job reads the
    segments from. `of` gives for each year, in millions: "revenue" and "profit", each the company's total, then its segments in the order of
    `names`, then what stands outside them (corporate, then eliminations). The totals are those of the collected figures, as the job asks."""
    members = [*(((SEG, f"inv:{name}Member"),) for name in names), ((ITEM, CORPORATE),), ((ITEM, ELIMINATION),)]
    ends = {year: dt.date(year, month, day) for year in range(min(of) - 1, max(of) + 1)}
    filed: dict[str, list[str]] = {"form": [], "filingDate": [], "accessionNumber": [], "primaryDocument": []}
    for report in sorted(of, reverse=True)[:3]:
        facts = []
        for year in sorted(of):
            period = ((ends[year - 1] + dt.timedelta(days=1)).isoformat(), ends[year].isoformat())
            for line, tag in (("revenue", "us-gaap:Revenues"), ("profit", profit)) if report - 3 < year <= report else ():
                facts += [fact(value * 10**6, *member, tag=tag, period=period, cik=cik) for value, member in zip(of[year].get(line, ()), ((), *members), strict=False)]
        number = f"{cik:010d}-{report - 2000}-000010"
        answers[sec.report_file(cik, number, "inv_htm.xml")] = file(*facts)
        for column, value in zip(filed, ("10-K", (ends[report] + dt.timedelta(days=45)).isoformat(), number, "inv.htm"), strict=True):
            filed[column].append(value)
    answers[sec.submissions(cik)]["filings"] = {"recent": filed}


def split(total: int, *parts: float) -> list[int]:
    """`total` in whole millions by these parts, the first one taking what is left: the rows add up to the company's total."""
    rest = [round(total * part) for part in parts]
    return [total, total - sum(rest), *rest]


def forge_segments() -> dict[int, dict[str, Any]]:
    """Three segments and what stands outside them, in both lines; the profit of the first year is missing."""
    of: dict[int, dict[str, Any]] = {}
    for year in range(2023, 2027):
        flows, held = year_of(year)
        richer(flows, held, year)
        n = year - 2023
        of[year] = {"revenue": split(flows["revenue"] * 3, 0.27 + 0.02 * n, 0.12, 0.004, -0.016)}
        if year > 2023:
            of[year]["profit"] = split(flows["operating_income"] * 3, 0.34 + 0.03 * n, -0.04, -0.13)
    return of


def mill_segments() -> dict[int, dict[str, Any]]:
    """Two segments with a gross profit each and none before it: nothing stands outside them."""
    return {year: {"revenue": split(year_of(year)[0]["revenue"] * 2, 0.13 + 0.03 * (year - 2021)), "profit": split(year_of(year)[0]["gross_profit"] * 2, 0.11 + 0.03 * (year - 2021))}
            for year in range(2021, 2026)}


def written(db: Memory, wanted: dict[str, tuple[str, ...]], first: int = 0xC0000000, after: int = 0) -> str:
    """The text of one file, the same every time for the same code. `first` and `after` keep the ids of a second file apart from the
    first one's: both are put into one database by the browser tests."""
    numbers: dict[uuid.UUID, str] = {}

    def plain(value: Any, column: str = "") -> Any:
        if isinstance(value, uuid.UUID):  # the same file every time
            return numbers.setdefault(value, f"00000000-0000-4000-8000-{first + len(numbers):012x}")
        if isinstance(value, Decimal):
            return int(value) if value == value.to_integral_value() else float(round(value, 10))
        if after and column in ("id", "measure_id", "figure_id") and isinstance(value, int) and not isinstance(value, bool):
            return value + after
        if column == "figure_ids":
            return [number + after for number in value]
        return value.isoformat() if isinstance(value, dt.date) else value

    asked = {row["id"]: row for row in db.tables["additions"]}
    for n, row in enumerate(asked.values()):
        row["created_at"] = NOW - dt.timedelta(hours=1) + dt.timedelta(minutes=n)
    tables = {name.removesuffix("_current"): rows for name, rows in db.tables.items()}
    out: dict[str, Any] = {name: {"columns": columns, "rows": [[plain(row.get(one), one) for one in columns] for row in tables[name.removesuffix("_current")]]}
                           for name, columns in wanted.items()}
    listed = []
    for company in db.tables["companies"]:
        [details] = [row for row in db.tables["company_details"] if row["company_id"] == company["id"]]
        filed = [row["filed"] for row in db.tables["documents"] if row["company_id"] == company["id"]]
        listed.append([plain(one) for one in (company["id"], company["cik"], *(details[name] for name in job.DETAILS), max(filed, default=None))])
    out["company_list"] = {"columns": ("id", "cik", *job.DETAILS, "latest_filed"), "rows": listed}
    text = ",\n".join(f' {json.dumps(name)}: {{"columns": {json.dumps(table["columns"])}, "rows": [\n  '
                      + ",\n  ".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in table["rows"]) + "]}" for name, table in out.items())
    return "{\n" + text + "\n}\n"


def run(db: Memory, sec: Sec) -> None:
    with patch.object(job, "from_sec", in_order):
        assert job.Job(db, sec.reader(), REGISTRY, NAMES, lambda: NOW).run(False) == 0


def place(business: str, its_name: str, registered: str, that_name: str) -> dict[str, Any]:
    """Where the SEC's record says a company sits and where it is registered."""
    return {"addresses": {"business": {"stateOrCountry": business, "stateOrCountryDescription": its_name}},
            "stateOfIncorporation": registered, "stateOfIncorporationDescription": that_name}


def made() -> str:
    """The text of the file, the same every time for the same code."""
    sec, db = Sec(), Memory()
    sec.company(990001, "ZZTOOL", tools(), name="Invented Tools Company", sic="3490", fiscalYearEnd="0630", **place("WA", "WA", "DE", "DE"))
    sec.company(990002, "ZZBANK", name="Invented Savings Bank", sic="6022")
    db.closes["ZZTOOL"] = Close(dt.date(2026, 12, 24), Decimal("61.40"))
    db.ask("ZZTOOL", "ZZBANK", "ZZNONE")
    run(db, sec)
    db.ask("ZZWAIT")
    return written(db, COLUMNS)


def made_beside() -> str:
    """Three more ordinary companies for Compare (PLAN-0017 T8), in a file of their own so that the list and Peers keep their three:
    ZZFORG (the tools company's industry and year end; more cash than debt; no failed check), ZZMILL (the same industry; its year ends in
    December and its latest is 2025, the year of the failed check; its close is of another day) and ZZLOSS (another industry, a year to
    September, an EBITDA below zero, no failed check and no stored close). By segment: ZZFORG has three and amounts outside them, since 2023, and
    no operating income by segment for 2023; ZZMILL has two with a gross profit in place of an operating income; ZZLOSS has none."""
    sec, db = Sec(), Memory()
    sec.company(990011, "ZZFORG", beside(990011, 3, 6, 30, 2026, richer), name="Invented Forge Works", sic="3490", fiscalYearEnd="0630")
    sec.company(990012, "ZZMILL", beside(990012, 2, 12, 31, 2025), name="Invented Rolling Mills", sic="3490", fiscalYearEnd="1231",
                **place("L2", "Ireland", "D0", "Bermuda"))
    sec.company(990013, "ZZLOSS", beside(990013, 1, 9, 30, 2026, losing), name="Invented Outlet Stores", sic="5311", fiscalYearEnd="0930", **place("TX", "TX", "NV", "NV"))
    with_segments(sec.answers, 990011, 6, 30, forge_segments(), ("OpenDieAndClosedDieForging", "RingsSegment", "RestOfWorks"), OPERATING)
    with_segments(sec.answers, 990012, 12, 31, mill_segments(), ("PlateAndSheet", "Rod"), GROSS)
    db.closes["ZZFORG"] = Close(dt.date(2026, 12, 24), Decimal("148.20"))
    db.closes["ZZMILL"] = Close(dt.date(2026, 12, 23), Decimal("37.90"))
    db.ask("ZZFORG", "ZZMILL", "ZZLOSS")
    run(db, sec)
    return written(db, {name: columns for name, columns in COLUMNS.items() if name not in ONCE}, 0xD0000000, 500_000)


def made_by_quarter() -> str:
    """Two companies with their quarters (SPEC-0026, "periods never mix"), in a file of their own: ZZGRID, whose fiscal year is the calendar
    year, with a restated cash flow and a failed check, and ZZVALE, whose year ends in January: its quarters end a month later."""
    sec, db = Sec(), Memory()
    sec.company(990021, "ZZGRID", by_quarter(990021, 2, 12, 2024, (2026, 3), moved_and_short), name="Invented Grid Works", sic="3490", fiscalYearEnd="1231")
    sec.company(990022, "ZZVALE", by_quarter(990022, 1, 1, 2025, (2027, 3), lag=2), name="Invented Vale Machines", sic="3490", fiscalYearEnd="0131")
    db.closes["ZZGRID"] = Close(dt.date(2026, 12, 24), Decimal("88.10"))
    db.closes["ZZVALE"] = Close(dt.date(2026, 12, 24), Decimal("52.30"))
    db.ask("ZZGRID", "ZZVALE")
    run(db, sec)
    return written(db, {name: columns for name, columns in (COLUMNS | QUARTERS).items() if name not in ONCE}, 0xE0000000, 1_000_000)


def made_river() -> str:
    """One company for the cash river (SPEC-0028 REQ-2849), in a file of its own: ZZBURN, whose newest year has an operating cash flow
    below nought, new debt, no dividend, and a change in cash that the named lines do not explain whole."""
    sec, db = Sec(), Memory()
    sec.company(990031, "ZZBURN", beside(990031, 1, 12, 31, 2025, burning), name="Invented Burning Works", sic="3490", fiscalYearEnd="1231")
    db.ask("ZZBURN")
    run(db, sec)
    return written(db, {name: columns for name, columns in COLUMNS.items() if name not in ONCE}, 0xF0000000, 1_500_000)


def main() -> None:
    for out, text in ((OUT, made()), (BESIDE, made_beside()), (BY_QUARTER, made_by_quarter()), (RIVER, made_river())):
        out.write_text(text, encoding="utf-8", newline="\n")
        print(out.name, {name: len(table["rows"]) for name, table in json.loads(text).items()}, len(text))


if __name__ == "__main__":
    main()
