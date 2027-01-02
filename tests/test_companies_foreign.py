"""SPEC-0028 REQ-2833, REQ-2864, AC-2832, AC-2861: the yearly figures of companies from other countries, under IFRS or US rules and in their own currency; the
newest year from the report's own file when the SEC's collected figures carry only its cover, and a plain sentence when it cannot be read."""

from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import door, foreign, job, kinds, peers, registry, sec
from ingest.companies.figures import from_sec
from tests.companies_foreign_made_up import CIK, MAIN, NUMBER, collected, cover, data_file, money, page, put, year_facts
from tests.companies_made_up import REGISTRY, day
from tests.companies_stand_ins import NAMES, Memory, Sec

IFRS = registry.mapping(REGISTRY.lines, registry.FOLDER / "ifrs.json")
YEARS = json.loads((Path(__file__).parent / "fixtures" / "companies_foreign_years.json").read_text(encoding="utf-8"))["companies"]
MILLION = 1_000_000
# As PRINTED in the annual reports of 2026, in millions of their own currency, typed by hand by another reader than this code: revenue, operating income, net
# income of the owners, total assets, equity of the owners, cash flow from operations. Canadian National's stand in its 6-K of the same days.
PRINTED = {
    "TM": ("50684952", "3766216", "3848098", "105522331", "39918854", "5472920"), "SAP": ("36800", "9617", "7161", "70362", "44586", "9156"),
    "TSM": ("3809054.3", "1936091.7", "1697604.0", "7932842.5", "5355038.7", "2274975.6"), "NVO": ("309064", "127658", "102434", "542902", "194047", "119102"),
    "BABA": ("1023670", "50150", "103592", "1909570", "1060886", "76213"),
    "CNI": ("17304", "6587", "4720", "58555", "21568", "7049"),
}
LINES = ("revenue", "operating_income", "net_income", "total_assets", "equity", "operating_cash_flow")


def figures_of(ticker: str) -> Any:
    its = YEARS[ticker]
    rules = kinds.accounts_of(its).rules  # type: ignore[union-attr]
    found = from_sec(its, its["cik"], REGISTRY.lines, NAMES if rules == "us_gaap" else IFRS, dt.date.min, its["currency"], its["month"])
    assert found.years[-1].end == day(its["end"])
    return found


def newest_year(ticker: str) -> dict[str, Any]:
    found = figures_of(ticker)
    year = found.years[-1]
    return {line: found.get(line, year.start if REGISTRY.lines[line].period == "flow" else None, year.end).last.value for line in LINES}  # type: ignore[union-attr]


@pytest.mark.parametrize("ticker", PRINTED)
def test_the_newest_year_equals_the_printed_report(ticker: str) -> None:
    assert [str(value) for value in newest_year(ticker).values()] == [str(int(float(printed) * MILLION + 0.5)) for printed in PRINTED[ticker]]


# As printed, in millions: the borrowings on the balance sheet (SAP: its note, the nominal amount; TSMC: 136,925.7 of long-term liabilities due within a year, bonds
# of 856,227.5 and bank loans of 39,834.5), and what was paid for property, plant and equipment in the year (SAP: with intangible assets).
@pytest.mark.parametrize("ticker, borrowings, paid", [("TM", "43205469", None), ("SAP", "6150", "739"), ("TSM", "1032987.7", "1272410.5"), ("NVO", "130958", "60140")])
def test_borrowings_and_capital_expenditure_equal_the_printed_ones_or_say_why_not(ticker: str, borrowings: str, paid: str | None) -> None:
    found = figures_of(ticker)
    year = found.years[-1]
    debt = found.get("borrowings", None, year.end)
    assert debt is not None and debt.last.value == int(float(borrowings) * 10 + 0.5) * MILLION // 10
    assert "lease liabilities" in debt.last.note  # one definition for every company, said on each figure
    spent = found.get("capital_expenditure", year.start, year.end)
    if paid is None:  # Toyota gives it in two lines under names of its own, which are read only once the owner has confirmed them (REQ-2804)
        assert spent is None and found.missing("capital_expenditure", year.start, year.end) == (IFRS.shown_by["capital_expenditure"][0],)
    else:
        assert spent is not None and spent.last.value == int(float(paid) * 10 + 0.5) * MILLION // 10


def test_a_sum_of_debt_names_its_parts_and_what_is_not_in_it() -> None:
    debt = figures_of("TSM").get("borrowings", None, day("2025-12-31")).last  # type: ignore[union-attr]
    assert debt.place == "CurrentPortionOfLongtermBorrowings + NoncurrentPortionOfNoncurrentBondsIssued + LongtermBorrowings"
    assert "a sum of three lines of the balance sheet" in debt.note and "no other borrowings due within a year are named in this filing" in debt.note and debt.weak


DEBT = (("CurrentPortionOfLongtermBorrowings", "10"), ("NoncurrentPortionOfNoncurrentBondsIssued", "70"), ("LongtermBorrowings", "20"), ("NoncurrentLeaseLiabilities", "5"))


@pytest.mark.parametrize("more, value", [
    ((("NoncurrentLiabilities", "95"),), 100 * MILLION),
    ((("NoncurrentLiabilities", "25"),), None),  # the bonds lie inside the long-term borrowings: added, they would count twice
    ((), None),  # nothing proves it
    ((("NoncurrentLiabilities", "95"), ("ShorttermBorrowings", "10")), None)])  # a name that may hold the 10 already
def test_bonds_are_added_only_where_the_balance_sheet_proves_them_a_line_of_their_own(more: tuple[tuple[str, str], ...], value: int | None) -> None:
    rows = [money("ifrs-full:Revenue", "10", "EUR", "2025-01-01", "2025-12-31"), *(money(f"ifrs-full:{tag}", amount, "EUR", None, "2025-12-31") for tag, amount in (*DEBT, *more))]
    found = from_sec(collected(rows), CIK, REGISTRY.lines, IFRS, dt.date.min, "EUR", 12)
    given = found.get("borrowings", None, day("2025-12-31"))
    assert (given.last.value if given else None) == value
    assert value or found.missing("borrowings", None, day("2025-12-31"))  # and the cell says what is not known


def test_canadian_nationals_year_is_known_by_its_period_though_it_stands_in_a_6_k() -> None:
    forms = {row["form"] for about in YEARS["CNI"]["facts"]["us-gaap"].values() for rows in about["units"].values() for row in rows}
    assert "6-K" in forms and newest_year("CNI")["revenue"] == 17304 * MILLION


def test_a_quarter_or_twelve_months_that_end_elsewhere_make_no_year() -> None:
    def rows(start: str, end: str) -> dict[str, Any]:
        return collected([money("ifrs-full:Revenue", "10", "EUR", start, end), money("ifrs-full:Assets", "10", "EUR", None, end)], form="6-K")

    for start, end in (("2025-10-01", "2025-12-31"), ("2024-07-01", "2025-06-30")):
        assert from_sec(rows(start, end), CIK, REGISTRY.lines, IFRS, dt.date.min, "EUR", 12).all == ()
    assert len(from_sec(rows("2025-01-01", "2025-12-31"), CIK, REGISTRY.lines, IFRS, dt.date.min, "EUR", 12).all) == 2


# ── AC-2861 ──
COVER_ONLY = collected(cover()[-2:-1])


class World:
    def __init__(self, data: Any, facts: Any, **more: Any) -> None:
        self.web, self.db = Sec(), Memory()
        put(self.web, data=data, text=page(), facts=facts, **more)
        self.db.ask("INV")

    def run(self, refresh: bool = False) -> dict[str, Any]:
        now = dt.datetime(2026, 12, 29, 12, tzinfo=dt.UTC)
        assert job.Job(self.db, self.web.reader(peers.REPORT), REGISTRY, NAMES, lambda: now).run(refresh) == 0, self.db.ends()
        return self.db.tables["foreign_reports"][-1]


def test_where_the_service_has_only_the_cover_the_year_comes_from_the_reports_own_file() -> None:
    world = World(data_file([*cover(), *year_facts()]), COVER_ONLY)
    row = world.run()
    assert (row["figures_read"], row["figures_why"], row["report_end"]) == (True, None, day("2025-12-31"))
    figures = {one["line_id"]: (one["value"], one["currency"]) for one in world.db.tables["figures"]}
    assert figures["revenue"] == (1000 * MILLION, "EUR") and figures["equity"] == (570 * MILLION, "EUR") and figures["shares_outstanding"] == (100 * MILLION, None)
    [document] = world.db.tables["documents"]
    assert (document["source_id"], document["form"], document["accounting_rules"], document["currency"]) == (NUMBER, "20-F", "ifrs", "EUR")
    assert world.db.tables["checks"] and world.db.tables["quarters"] == [] and world.db.tables["valuation_inputs"] == []


@pytest.mark.parametrize("data, why", [(404, foreign.NO_FILE), (b"<xbrl", "not well-formed"), (data_file(year_facts(), cik=12), "not about this company"),
                                       (b'<!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>', ""), (data_file(cover()), foreign.NO_YEAR)])
def test_a_report_that_cannot_be_read_is_said_and_the_older_year_stays_the_older(data: Any, why: str) -> None:
    before = collected(year_facts(end="2024-12-31"), number="0000000011-25-000009", filed="2025-03-01")
    world = World(data, {"facts": {**before["facts"], **COVER_ONLY["facts"]}})
    row = world.run()
    assert row["figures_read"] is False and row["figures_why"].startswith(foreign.COVER_ONLY) and why in row["figures_why"]
    assert (row["report_end"], row["report_filed"]) == (day("2025-12-31"), day("2026-03-01"))
    assert {one["fiscal_year"] for one in world.db.tables["measures"]} == {2024}
    assert {one["source_id"] for one in world.db.tables["documents"]} == {"0000000011-25-000009"}  # so the report still counts as not read
    # the next reading finds it whole
    world.web.answers[sec.report_file(CIK, NUMBER, MAIN.replace(".htm", "_htm.xml"))] = data_file([*cover(), *year_facts()])
    assert world.run(refresh=True)["figures_read"] is True
    assert max(one["fiscal_year"] for one in world.db.tables["measures"]) == 2025


def test_a_refusal_of_the_sec_stores_nothing() -> None:
    world = World(403, COVER_ONLY)
    assert job.Job(world.db, world.web.reader(peers.REPORT), REGISTRY, NAMES, lambda: dt.datetime(2026, 12, 29, tzinfo=dt.UTC)).run(False) == 0
    assert world.db.ends()[0][0] == job.NOT_REFRESHED and world.db.tables["companies"] == []


def test_the_newest_report_of_the_record() -> None:
    def about(**more: list[Any]) -> dict[str, Any]:
        return {"filings": {"recent": {"form": ["20-F/A", "6-K", "20-F"], "filingDate": ["2026-05-01", "2026-04-01", "2026-03-01"],
                                       "accessionNumber": [f"0000000011-26-00000{n}" for n in (3, 2, 1)], **more}}}

    assert foreign.newest(about(isXBRL=[0, 0, 1])).number.endswith("1")  # type: ignore[union-attr]  # an amendment without figures corrects a page
    assert foreign.newest(about(isXBRL=[1, 0, 1])).number.endswith("3")  # type: ignore[union-attr]
    assert foreign.newest(about(primaryDocument=["../x.htm", "", "a.htm"])).document is None  # type: ignore[union-attr]
    assert foreign.newest({"filings": {"recent": {"form": ["10-K"], "filingDate": ["2026-01-01"], "accessionNumber": ["x"]}}}) is None


def test_the_lines_without_a_name_say_why_and_are_never_counted_as_none() -> None:
    assert IFRS.space == "ifrs-full" and all(IFRS.ways[line] == () for line in IFRS.absent) and door.sources()
    with pytest.raises(registry.RegistryError):
        broken = registry.read(registry.FOLDER / "ifrs.json")
        broken["absent"]["revenue"] = "twice"
        original = registry.read
        try:
            registry.read = lambda path: broken  # type: ignore[assignment]
            registry.mapping(REGISTRY.lines, registry.FOLDER / "ifrs.json")
        finally:
            registry.read = original


# ── the text of the migration ──
CODE = re.sub(r"--[^\n]*", "", (Path(__file__).parents[1] / "supabase/migrations/20270102000200_spec0028_foreign_reports.sql").read_text(encoding="utf-8"))


def test_the_migration_only_adds_and_gives_the_rights_of_the_sister_tables() -> None:
    of = [" ".join(one.split()) for one in CODE.split(";") if one.strip()]
    t, everyone = r"companies\.foreign_reports", "public, anon, authenticated, service_role, ai_reader, ingest_writer"
    allowed = (
        rf"create table {t} \(.*\)", rf"create index foreign_reports_newest on {t} \([\w, ]+\)", rf"create view {t}_current with \(security_invoker = true\) as select .*",
        rf"alter table {t} enable row level security", rf"create trigger append_only before update or delete on {t} for each row execute function core\.refuse_change\(\)",
        rf"create trigger no_truncate before truncate on {t} for each statement execute function core\.refuse_change\(\)",
        rf"create policy read_owner on {t} for select to authenticated using \(\(select core\.app_role\(\)\) = 'owner'\)",
        rf"revoke all on {t} from {everyone}", rf"revoke all on {t}_current from {everyone}", rf"revoke all on sequence {t}_id_seq from {everyone}",
        rf"grant select on {t} to authenticated", rf"grant select on {t}_current to authenticated", rf"grant select on {t} to ingest_writer",
        rf"grant insert \({', '.join(('company_id', *Memory.FOREIGN))}\) on {t} to ingest_writer", rf"create policy read_job on {t} for select to ingest_writer using \(true\)",
        rf"create policy insert_job on {t} for insert to ingest_writer with check \(true\)", *(rf"select core\.register_fx\('{code}'\)" for code in ("JPY", "CNY", "DKK", "CAD")))
    assert [one for one in of if not any(re.fullmatch(form, one) for form in allowed)] == []
    assert [form for form in allowed if sum(bool(re.fullmatch(form, one)) for one in of) != 1] == []
