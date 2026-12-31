"""SPEC-0026, D-761 point 2: the job stores a company's quarters, with an INVENTED SEC and a database in memory
(tests/companies_stand_ins.py), and what the text of the migration of the table must say. Every expected value is worked by hand in
the comment beside it, in millions. What only a real database shows is in tests/db/test_companies_job.py (CI only)."""

from __future__ import annotations

import re
import socket
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import job, measures, registry
from ingest.companies import quarters as Q
from ingest.companies.measures import Close
from tests.companies_made_up import MILLION, REGISTRY, day
from tests.companies_stand_ins import NAMES, NOW, Facts, Memory, Sec, filings, put
from tests.test_companies_migration import statements


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


def a_year_of_quarters() -> Facts:
    """The invented company's two annual reports and its first quarter of 2026 (which repeats the first of 2025: revenue 200, net
    income 25, operating cash flow 40, operating income 41), and the second and third quarterly report of 2025."""
    facts = filings()
    second, third = ("0000000001-25-000002", "2025-08-01", "10-Q"), ("0000000001-25-000003", "2025-11-01", "10-Q")
    put(facts, {"revenue": 230, "net_income": 30, "operating_income": 46, "weighted_shares": 10}, "2025-04-01", "2025-06-30", *second)
    put(facts, {"revenue": 430, "net_income": 55, "operating_income": 87, "operating_cash_flow": 90}, "2025-01-01", "2025-06-30", *second)
    put(facts, {"total_assets": 1400}, "", "2025-06-30", *second)
    put(facts, {"revenue": 260, "net_income": 35, "operating_income": 52, "weighted_shares": 10}, "2025-07-01", "2025-09-30", *third)
    put(facts, {"revenue": 690, "net_income": 90, "operating_income": 139, "operating_cash_flow": 140}, "2025-01-01", "2025-09-30", *third)
    put(facts, {"total_assets": 1450}, "", "2025-09-30", *third)
    return facts


class World:
    def __init__(self) -> None:
        self.sec, self.db = Sec(), Memory()
        self.sec.company(11, facts=a_year_of_quarters())
        self.db.ask("INV")
        self.db.closes["INV"] = Close(day("2026-05-29"), Decimal(120))

    def run(self, refresh: bool = False) -> int:
        return job.Job(self.db, self.sec.reader(), REGISTRY, NAMES, lambda: NOW).run(refresh)

    def of(self, item: str, kind: str = "measure") -> dict[str, dict[str, Any]]:
        """The stored quarters of one line or measure, by the day the quarter ends."""
        return {str(row["quarter_end"]): row for row in self.db.tables["quarters"] if (row["kind"], row["item_id"]) == (kind, item)}


@pytest.fixture(scope="module")
def world() -> World:
    found = World()
    assert found.run() == 0 and found.db.ends() == [("stored", None)]
    return found


def millions(row: dict[str, Any]) -> Decimal | None:
    return None if row["value"] is None else row["value"] / MILLION


def test_every_quarter_of_a_line_is_stored_and_the_fourth_says_that_it_is_calculated(world: World) -> None:
    rows = world.of("revenue", "line")
    assert {end: millions(row) for end, row in rows.items()} == {
        "2025-03-31": 200, "2025-06-30": 230, "2025-09-30": 260, "2025-12-31": 310, "2026-03-31": 250}  # 1000 - 690 = 310
    assert [(row["fiscal_year"], row["quarter"]) for row in rows.values()] == [(2025, 1), (2025, 2), (2025, 3), (2025, 4), (2026, 1)]
    fourth = rows["2025-12-31"]
    assert Q.YEAR_LESS_NINE in fourth["calculated"] and len(fourth["figure_ids"]) == 2 and fourth["basis"] == registry.QUARTER
    assert (fourth["quarter_start"], fourth["period_start"], fourth["period_end"]) == (day("2025-10-01"), day("2025-10-01"), day("2025-12-31"))
    assert rows["2025-06-30"]["calculated"] is None and len(rows["2025-06-30"]["figure_ids"]) == 1


def test_the_cash_flow_of_a_quarter_comes_from_the_year_to_date_figures(world: World) -> None:
    rows = world.of("operating_cash_flow", "line")  # to date 40, 90, 140, and 195 for the year
    assert [millions(rows[end]) for end in ("2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31")] == [40, 50, 50, 55]
    assert rows["2025-03-31"]["calculated"] is None and Q.FROM_YEAR_TO_DATE in rows["2025-06-30"]["calculated"]


def test_a_count_of_shares_no_report_gives_is_stored_empty_with_the_reason(world: World) -> None:
    row = world.of("weighted_shares", "line")["2025-12-31"]
    assert row["value"] is None and row["reason"] == measures.NOT_PUBLISHED and Q.NEVER_SUBTRACTED in row["detail"] and row["figure_ids"] == []


def test_a_line_no_quarter_has_is_not_stored(world: World) -> None:
    assert world.of("litigation", "line") == {}


def test_growth_and_margin_are_of_the_quarter(world: World) -> None:
    growth = world.of("revenue_growth")
    assert growth["2026-03-31"]["value"] == Decimal("0.25") and growth["2026-03-31"]["basis"] == registry.QUARTER  # 250 / 200 - 1
    assert growth["2025-06-30"]["reason"] == measures.NOT_ENOUGH  # the second quarter of 2024 is not stored
    margin = world.of("operating_margin")["2025-12-31"]
    assert abs(margin["value"] - Decimal(61) / Decimal(310)) < Decimal("1e-12") and Q.YEAR_LESS_NINE in margin["calculated"]  # (200 - 139) / 310


def test_debt_against_profit_is_stored_over_the_twelve_months_and_says_so(world: World) -> None:
    row = world.of("net_debt_to_ebitda")["2025-12-31"]
    assert row["value"] == Decimal("0.8") and row["basis"] == registry.TWELVE_MONTHS  # (400 - 200) / (200 + 50): the year, not 61 + a quarter's depreciation
    assert (row["period_start"], row["period_end"]) == (day("2025-01-01"), day("2025-12-31"))
    assert any("last twelve months to 2025-12-31" in note for note in row["notes"])
    debt = world.of("net_debt")["2025-12-31"]
    assert millions(debt) == 200 and debt["basis"] == registry.AT_END and debt["period_start"] is None


def test_the_newest_price_is_set_against_the_newest_quarter_only(world: World) -> None:
    rows = world.of("market_value")
    assert millions(rows["2026-03-31"]) == 1200 and rows["2026-03-31"]["close_price"] == 120  # 10 million shares at 120
    assert (rows["2025-12-31"]["reason"], rows["2025-12-31"]["detail"]) == (measures.NO_PRICE, job.PRICE_OF_TODAY)


def test_every_measure_stands_for_every_quarter_with_a_value_or_a_reason(world: World) -> None:
    rows = [row for row in world.db.tables["quarters"] if row["kind"] == "measure"]
    assert len(rows) == 5 * len(REGISTRY.measures)
    assert all((row["value"] is None) != (row["reason"] is None) and row["reason"] in (None, *measures.REASONS) for row in rows)
    assert {row["basis"] for row in rows} == {registry.QUARTER, registry.TWELVE_MONTHS, registry.AT_END}
    assert {(row["item_id"], row["basis"]) for row in rows} == {(name, REGISTRY.over_a_quarter(name)) for name in REGISTRY.measures}


def test_a_new_reading_with_nothing_new_adds_no_quarter(world: World) -> None:
    before = len(world.db.tables["quarters"])
    assert world.run(refresh=True) == 0 and len(world.db.tables["quarters"]) == before


def test_a_fault_in_the_quarters_costs_the_company_nothing_else(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    def broken(*_: object, **__: object) -> None:
        raise RuntimeError("INV, 1000 and the address of the database stand in this text")

    monkeypatch.setattr(Q, "last", broken)
    found = World()
    assert found.run() == 1  # the run ends red: a fault of the site is never passed over
    [(outcome, detail)] = found.db.ends()
    assert outcome == "stored" and detail == job.QUARTERS_NOT_MADE.format(kind="RuntimeError")
    assert found.db.tables["quarters"] == [] and len(found.db.tables["measures"]) > 100 and len(found.db.tables["figures"]) > 100
    said = capsys.readouterr().out
    assert "a fault of this code or of the database (the quarters, RuntimeError): 1" in said and "INV" not in said and "1000" not in said


def test_a_quarter_after_an_absent_one_says_which_days_are_missing() -> None:
    found = World()
    facts = a_year_of_quarters()
    for tags in facts["facts"].values():  # without the third quarterly report of 2025: July to September is no quarter, and October to December neither
        for about in tags.values():
            about["units"] = {unit: [row for row in rows if row["accn"] != "0000000001-25-000003"] for unit, rows in about["units"].items()}
    found.sec.company(11, facts=facts)
    assert found.run() == 0
    newest = found.of("revenue", "line")["2026-03-31"]
    assert any(note == job.ABSENT.format(start="2025-07-01", end="2025-12-31") for note in newest["notes"])
    assert "2025-09-30" not in found.of("revenue", "line") and not any("before this quarter" in note for note in found.of("revenue", "line")["2025-06-30"]["notes"])


# ── the text of the migration ──
FILE = Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20261231000400_spec0026_quarters.sql"
CODE = re.sub(r"--[^\n]*", "", FILE.read_text(encoding="utf-8"))
EVERYONE = "public, anon, authenticated, service_role, ai_reader, ingest_writer"
T = r"companies\.quarters"
ALLOWED = (  # each exactly once
    rf"create table {T} \(.*\)", rf"create index quarters_newest on {T} \(company_id, kind, item_id, quarter_end, calculated_at desc, id desc\)",
    rf"create view {T}_current with \(security_invoker = true\) as select .*", rf"alter table {T} enable row level security",
    rf"create trigger append_only before update or delete on {T} for each row execute function core\.refuse_change\(\)",
    rf"create trigger no_truncate before truncate on {T} for each statement execute function core\.refuse_change\(\)",
    rf"create policy read_owner on {T} for select to authenticated using \(\(select core\.app_role\(\)\) = 'owner'\)",
    rf"revoke all on {T} from {EVERYONE}", rf"revoke all on {T}_current from {EVERYONE}", rf"revoke all on sequence {T}_id_seq from {EVERYONE}",
    rf"grant select on {T} to authenticated", rf"grant select on {T}_current to authenticated", rf"grant select on {T} to ingest_writer",
    rf"grant insert \([\w, ]+\) on {T} to ingest_writer",
    rf"create policy read_job on {T} for select to ingest_writer using \(true\)", rf"create policy insert_job on {T} for insert to ingest_writer with check \(true\)",
)


def test_the_migration_only_adds_and_gives_the_rights_of_the_sister_tables() -> None:
    found = statements(CODE)
    assert [one for one in found if not any(re.fullmatch(form, one) for form in ALLOWED)] == []
    assert [form for form in ALLOWED if sum(bool(re.fullmatch(form, one)) for one in found) != 1] == []


@pytest.mark.parametrize("more", [
    "alter table companies.measures drop constraint measures_basis_check;", "grant update (value) on companies.quarters to ingest_writer;",
    "grant select on companies.quarters to anon;", "drop view companies.measures_current;", "delete from companies.measures;"])
def test_anything_else_in_the_text_would_be_seen(more: str) -> None:
    found = statements(CODE + "\n" + more)
    assert [one for one in found if not any(re.fullmatch(form, one) for form in ALLOWED)] != []


def test_the_lists_and_the_columns_are_those_of_the_code(world: World) -> None:
    table = next(one for one in statements(CODE) if one.startswith("create table"))
    assert re.findall(r"'([^']*(?:''[^']*)*)'", re.search(r"basis in \(([^)]*)\)", table).group(1)) == [  # type: ignore[union-attr]
        registry.QUARTER, registry.TWELVE_MONTHS, registry.AT_END.replace("'", "''")]
    assert re.findall(r"'([^']*)'", re.search(r"reason in \(((?:\s*'[^']*',?)+)\s*\)", table).group(1)) == list(measures.REASONS)  # type: ignore[union-attr]
    assert set(re.findall(r"'(\w+)'", re.search(r"unit in \(([^)]*)\)", table).group(1))) == {*registry.MEASURE_UNITS, *registry.LINE_UNITS}  # type: ignore[union-attr]
    granted = re.search(r"grant insert \(([\w, ]+)\) on companies\.quarters", " ".join(statements(CODE))).group(1).split(", ")  # type: ignore[union-attr]
    assert set(granted) == set(world.db.tables["quarters"][0]) - {"id", "number"}  # what the job writes, and neither the row's number nor its time
    assert not re.search(r"\b(real|float\d?|double precision)\b", CODE) and "value numeric" in table
