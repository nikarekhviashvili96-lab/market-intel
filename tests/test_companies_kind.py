"""SPEC-0028 REQ-2801, REQ-2806, REQ-2807, REQ-2815; AC-2801, AC-2806, AC-2807, AC-2859 (PLAN-0019 T1): what a company is, by rule, and what the rule
may never do. Real companies: cuts of the SEC's records, figures and covers of 2027-01-02 (tests/fixtures/companies_kinds.json), and the industry codes of the
first ten as docs/domain/companies-ten-figures.md has them. Where a company's record was not read, its case says so."""

from __future__ import annotations

import datetime as dt
import json
import re
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import industries, job, kinds, listings, peers, sec
from ingest.companies.kinds import Accounts, Share
from tests import companies_foreign_made_up as made_up
from tests.companies_stand_ins import CONTACT, NAMES, NOW, REGISTRY, Memory, Sec, filings, record

FOLDER = Path(__file__).parent / "fixtures"
REAL = json.loads((FOLDER / "companies_kinds.json").read_text(encoding="utf-8"))["companies"]
# the first ten: ticker → the SEC's industry code (docs/domain/companies-ten-figures.md)
TEN = {"MSFT": "7372", "WMT": "5331", "BA": "3721", "AAPL": "3571", "GOOGL": "7370", "AMZN": "5961", "META": "7370", "NVDA": "3674", "TSLA": "3711", "PG": "2840"}
# AC-2806: ticker → group, registered country and its standing, sector's start, currency, rules, kind
WANTED = {
    "TM": ("other", "JP", "set", "Motor Vehicles", "JPY", "ifrs", "ordinary"),
    "SAP": ("other", "DE", "set", "Services-Prepackaged Software", "EUR", "ifrs", "ordinary"),
    "TSM": ("other", "TW", "set", "Semiconductors", "TWD", "ifrs", "ordinary"),
    "NVO": ("other", "DK", "set", "Pharmaceutical", "DKK", "ifrs", "ordinary"),
    "BABA": ("other", "KY", "proposed", "Services-Business Services", "CNY", "us_gaap", "ordinary"),  # the record says Hong Kong, the cover the Cayman Islands
    "CNI": ("other", "CA", "set", "Railroads", "CAD", "us_gaap", "ordinary"),
    "JPM": ("us", "US", "set", "National Commercial Banks", "USD", "us_gaap", "bank"),
    "MTB": ("us", "US", "set", "State Commercial Banks", "USD", "us_gaap", "bank"),
    "HSBC": ("other", "GB", "set", "Savings Institution", "USD", "ifrs", "bank"),
    "SAN": ("other", "ES", "set", "Commercial Banks", "EUR", "ifrs", "bank"),
}
A_BANK = Accounts(dt.date(2025, 12, 31), "us_gaap", "USD", (), lends=True, current=False, deposits=True)
A_SHOP = Accounts(dt.date(2025, 12, 31), "us_gaap", "USD", (), lends=False, current=True, deposits=False)


def found(ticker: str, cover: bool = True, **more: Any) -> dict[str, kinds.Trait]:
    its = REAL[ticker]
    said = sec.record_of(its["record"])
    return {one.name: one for one in kinds.traits_of(said, str(int(its["record"]["cik"])), kinds.accounts_of(its), kinds.of_the_us(its),
                                                     cover=sec.country_on_cover(its["cover"]) if cover else None, **more)}


# ── AC-2806: the table ──
@pytest.mark.parametrize("ticker", WANTED)
def test_each_test_company_gets_the_values_of_the_table_with_where_they_come_from(ticker: str) -> None:
    its = found(ticker)
    group, country, standing, sector, currency, rules, kind = WANTED[ticker]
    assert tuple(its) == kinds.TRAITS and all(one.source.endswith(".") for one in its.values())
    assert (its["group"].value, its["currency"].value, its["accounting_rules"].value) == (group, currency, rules)
    assert (its["registered_country"].value, its["registered_country"].standing) == (country, standing)
    assert its["sector"].value.startswith(sector) and (its["kind"].value, its["kind"].standing) == (kind, "set")
    assert (its["main_country"].value, its["main_country"].standing) == (country, "stands in")


@pytest.mark.parametrize("ticker", TEN)
def test_the_first_ten_are_ordinary_companies_by_their_code_and_their_accounts(ticker: str) -> None:
    facts = json.loads((FOLDER / f"companies_sec_{ticker.lower()}.json").read_text(encoding="utf-8"))
    accounts = kinds.accounts_of(facts)
    assert accounts is not None and (accounts.rules, accounts.currency, accounts.beside) == ("us_gaap", "USD", ())
    kind = kinds.kind_of(str(facts["cik"]), facts["entityName"], TEN[ticker], accounts)
    assert (kind.value, kind.standing) == ("ordinary", "set")


def test_hsbc_is_registered_in_the_united_kingdom_and_asks_to_be_looked_at() -> None:
    its = found("HSBC")
    assert "the report is in USD" in its["main_country"].source
    assert "stands" in its["main_country"].standing and its["registered_country"].source == "The cover of its newest annual report."
    unread = found("HSBC", cover=False)
    assert (unread["registered_country"].value, unread["registered_country"].standing) == (None, "not read")
    assert (unread["main_country"].value, unread["main_country"].standing) == ("GB", "stands in") and "business address" in unread["main_country"].source


def test_two_places_that_disagree_on_the_registration_set_nothing() -> None:
    country = found("BABA")["registered_country"]
    assert country.standing == "proposed" and "Hong Kong" in country.source
    alone = found("BABA", cover=False)["registered_country"]
    assert (alone.value, alone.standing) == ("HK", "proposed") and "was not read" in alone.source  # the record alone would have been wrong


def test_a_sum_in_dollars_for_the_readers_ease_is_not_the_reports_currency() -> None:
    assert "also stands in USD" in found("BABA")["currency"].source


# ── the kind: the code and the accounts must agree ──
@pytest.mark.parametrize("code, accounts, kind, standing", [
    ("6021", A_BANK, "bank", "set"), ("6021", None, "bank", "proposed"), ("6021", A_SHOP, "ordinary", "proposed"),
    ("6099", A_SHOP, "ordinary", "set"), ("6099", A_BANK, "bank", "proposed"), ("6099", None, "other_financial", "proposed"),
    ("6141", A_BANK, "other_financial", "set"), ("6141", A_SHOP, "other_financial", "proposed"), ("6211", None, "other_financial", "proposed"),
    ("6331", A_SHOP, "insurer", "proposed"), ("6331", A_BANK, "insurer", "proposed"), ("6794", A_SHOP, "ordinary", "set"), ("6500", A_SHOP, "ordinary", "set"),
    ("3711", Accounts(dt.date(2025, 12, 31), "us_gaap", "USD", (), lends=True, current=True, deposits=False), "ordinary", "set"),  # a net interest line beside current assets
    ("3711", A_SHOP, "ordinary", "set"), ("3711", None, "ordinary", "proposed"), ("3711", A_BANK, "bank", "proposed"), ("", A_SHOP, "ordinary", "proposed"),
    # a maker of machines with a bank of its own prints no current assets: that alone makes it no bank
    ("3523", Accounts(dt.date(2025, 12, 31), "us_gaap", "USD", (), lends=True, current=False, deposits=False), "ordinary", "proposed"),
])
def test_one_witness_proposes_and_two_set(code: str, accounts: Accounts | None, kind: str, standing: str) -> None:
    one = kinds.kind_of("77", "INVENTED CORP", code, accounts)
    assert (one.value, one.standing) == (kind, standing) and one.source


def test_a_code_that_begins_with_60_is_not_a_bank_by_itself() -> None:
    assert industries.financial_kind("6099") is None and industries.financial_kind("6022") == "bank"


@pytest.mark.parametrize("cik, name", [("1403161", "VISA INC."), ("1141391", "Mastercard Inc")])
def test_a_payment_network_is_one_of_the_short_list_and_checked_against_its_accounts(cik: str, name: str) -> None:
    for code in ("6099", "7389"):
        one = kinds.kind_of(cik, name, code, A_SHOP)
        assert (one.value, one.standing) == ("payment_network", "set") and "no customers’ deposits" in one.source
        assert kinds.kind_of(cik, name, code, None).standing == kinds.kind_of(cik, name, code, A_BANK).standing == "proposed"
    assert kinds.kind_of(cik, "INVENTED CORP", "7389", A_SHOP).value == "ordinary"  # a wrong number names nobody
    assert kinds.kind_of("77", name, "7389", A_SHOP).value == "ordinary"  # and neither does a name alone


# ── AC-2859: the main country is never set by a run ──
def test_no_run_sets_a_main_country_however_clear_the_report_is() -> None:
    whole = Share("GE", Decimal(1), "Segment information", "All assets of the Group are in Georgia")
    for ticker in REAL:
        country = found(ticker, assets=whole)["main_country"]
        assert (country.value, country.standing) == ("GE", "proposed") and "100.0%" in country.source and "All assets of the Group" in country.source
    nothing = kinds.traits_of(sec.Record("Invented", (), "", None), "77", None, False)
    assert {one.name: (one.value, one.standing) for one in nothing}["main_country"] == (None, "not read")


@pytest.mark.parametrize("facts", [None, {}, {"facts": None}, {"facts": {"us-gaap": {}}}, {"facts": {"us-gaap": {"Assets": {"units": {"USD": [{"end": "x"}]}}}}},
                                   {"facts": {"us-gaap": {"Assets": {"units": {"shares": [{"end": "2025-12-31"}]}}}}}])
def test_figures_of_another_shape_say_nothing(facts: Any) -> None:
    assert kinds.accounts_of(facts) is None


def test_a_line_given_up_years_ago_does_not_count() -> None:
    day = {"end": "2025-12-31"}
    facts = {"facts": {"us-gaap": {"Assets": {"units": {"USD": [day]}}, "AssetsCurrent": {"units": {"USD": [{"end": "2023-12-31"}]}}}}}
    accounts = kinds.accounts_of(facts)
    assert accounts is not None and not accounts.current


@pytest.mark.parametrize("code, country", [("E9", "KY"), ("NY", "US"), ("Z4", "CA"), ("I0", None), ("", None), (None, None), ("??", None)])
def test_a_covers_code_counts_only_when_it_was_met_before(code: Any, country: str | None) -> None:
    assert sec.country_on_cover(code) == country


@pytest.mark.parametrize("filed, form", [
    ({"form": ["6-K", "20-F", "10-K"], "filingDate": ["2026-05-01", "2026-03-01", "2019-03-01"], "isXBRL": [0, 1, 1]}, ("20-F", True)),
    ({"form": ["10-K/A"], "filingDate": ["2026-05-01"]}, ("10-K", False)), ({"form": ["6-K"], "filingDate": ["2026-05-01"]}, (None, False)),
    ({"form": ["10-K"], "filingDate": []}, (None, False)), (None, (None, False))])
def test_the_newest_annual_report_of_the_record(filed: Any, form: tuple[str | None, bool]) -> None:
    assert sec.newest_annual({"filings": {"recent": filed}}) == form


# ── the job ──
class World:
    def __init__(self) -> None:
        self.sec, self.db = Sec(), Memory()

    def run(self, refresh: bool = False) -> int:
        return job.Job(self.db, self.sec.reader(), REGISTRY, NAMES, lambda: NOW).run(refresh)

    def traits(self) -> dict[str, tuple[str | None, str]]:
        return {row["trait"]: (row["value"], row["standing"]) for row in self.db.tables["traits"]}


@pytest.fixture()
def world() -> World:
    one = World()
    one.sec.company(11, stateOfIncorporation="DE", stateOfIncorporationDescription="DE")
    one.db.ask("INV")
    return one


def test_the_job_stores_all_seven_once_and_only_what_changed_again(world: World) -> None:
    assert world.run() == 0
    assert world.traits() == {"group": ("us", "set"), "registered_country": ("US", "set"), "main_country": ("US", "stands in"), "sector": (None, "not read"),
                              "currency": ("USD", "set"), "accounting_rules": ("us_gaap", "set"), "kind": ("ordinary", "set")}
    world.run(refresh=True)
    assert len(world.db.tables["traits"]) == 7
    world.sec.answers[sec.submissions(11)]["sicDescription"] = "Invented services"
    world.run(refresh=True)
    assert [row["trait"] for row in world.db.tables["traits"][7:]] == ["sector"]


def test_the_owners_kind_holds_through_later_runs_and_decides_what_is_read(world: World) -> None:
    world.run()
    company = world.db.tables["companies"][0]["id"]
    world.db.say(company, "kind", "bank")
    assert world.run(refresh=True) == 0 and world.run(refresh=True) == 0
    newest = world.db.tables["company_details"][-1]
    assert (newest["kind"], newest["financial_kind"]) == ("financial", "bank")
    assert world.db.owners_kind(company) == "bank" and world.traits()["kind"] == ("bank", "confirmed")
    assert all(row["standing"] != "confirmed" for row in world.db.tables["traits"] if row.get("created_by") is None)
    world.db.say(company, "kind", "payment_network")  # handled as an ordinary company
    world.run(refresh=True)
    assert world.db.tables["company_details"][-1]["kind"] == "ordinary"


def test_a_banks_code_with_an_ordinary_companys_accounts_is_read_as_one_and_only_proposed(world: World) -> None:
    world.sec.company(12, "PAY", sic="6021", facts=filings())
    world.sec.company(13, "BNK", sic="6021")
    world.db.tables["additions"].clear()
    world.db.ask("PAY", "BNK")
    assert world.run() == 0
    assert [(row["ticker"], row["kind"]) for row in world.db.tables["company_details"]] == [("PAY", "ordinary"), ("BNK", "financial")]
    assert [(row["value"], row["standing"]) for row in world.db.tables["traits"] if row["trait"] == "kind"] == [("ordinary", "proposed"), ("bank", "set")]


def test_a_kind_proposed_from_the_accounts_alone_stops_no_figure(world: World) -> None:
    facts = filings()
    gaap = facts["facts"]["us-gaap"]
    day = {"end": "2025-12-31", "val": 5, "accn": "0000000001-26-000001", "form": "10-K", "filed": "2026-02-01"}
    gaap["InterestIncomeExpenseNet"] = {"units": {"USD": [day | {"start": "2025-01-01"}]}}
    gaap["Deposits"] = {"units": {"USD": [day]}}
    gaap.pop("AssetsCurrent", None)
    world.sec.company(11, facts=facts, sic="3523")
    assert world.run() == 0
    assert world.traits()["kind"] == ("bank", "proposed")
    assert world.db.tables["company_details"][0]["kind"] == "ordinary" and world.db.tables["figures"]
    company = world.db.tables["companies"][0]["id"]
    world.db.say(company, "kind", "bank")  # the owner's word does stop them
    world.run(refresh=True)
    assert world.db.tables["company_details"][-1]["financial_kind"] == "bank"


def test_a_company_on_a_20_f_under_us_rules_is_in_the_group_other(world: World) -> None:
    facts = made_up.collected([made_up.money("us-gaap:Revenues", "1000", "CNY", "2025-01-01", "2025-12-31"), made_up.money("us-gaap:Assets", "1500", "CNY", None, "2025-12-31"),
                               made_up.money("us-gaap:AssetsCurrent", "600", "CNY", None, "2025-12-31")])
    made_up.put(world.sec, data=made_up.data_file(made_up.cover()), text=made_up.page(), facts=facts)
    assert job.Job(world.db, world.sec.reader(peers.REPORT), REGISTRY, NAMES, lambda: NOW).run(False) == 0
    its = world.traits()
    assert (its["group"], its["accounting_rules"], its["currency"]) == (("other", "set"), ("us_gaap", "set"), ("CNY", "set"))
    assert world.db.tables["company_details"][0]["accounting_rules"] == "other"  # the site's group without a stored one
    assert {row["accounting_rules"] for row in world.db.tables["documents"]} == {"us_gaap"}
    world.sec.company(12, "USA")
    world.db.ask("USA")
    world.run()
    assert [row["value"] for row in world.db.tables["traits"] if row["trait"] == "group"] == ["other", "us"]


def test_before_the_migration_the_job_reads_as_before(world: World) -> None:
    world.db.with_traits = False
    assert world.run() == 0 and world.db.tables["traits"] == [] and len(world.db.tables["company_details"]) == 1
    assert listings.records(world.db, world.sec.reader()) is None and world.db.tables["listing_records"] == []


# ── AC-2807: what the suggestions know of a company that is not on the site ──
def listed(world: World, **companies: int) -> None:
    world.db.add("listings", [{"source": "sec", "ticker": ticker, "cik": str(cik), "name": ticker, "exchange": None, "list_order": at, "listed": True}
                              for at, (ticker, cik) in enumerate(companies.items(), 1)])


def test_the_records_of_toyota_and_hsbc_give_country_and_kind_for_the_suggestions(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    for ticker in ("TM", "HSBC"):
        world.sec.answers[sec.submissions(int(REAL[ticker]["record"]["cik"]))] = REAL[ticker]["record"]
    listed(world, TM=1094517, HSBC=1089113, GONE=404)
    assert listings.records(world.db, world.sec.reader()) is None
    assert [{name: row[name] for name in ("registered_country", "business_country", "kind", "annual_form", "structured")} for row in world.db.tables["listing_records"]] == [
        {"registered_country": "JP", "business_country": "JP", "kind": "ordinary", "annual_form": "20-F", "structured": True},
        {"registered_country": None, "business_country": "GB", "kind": "bank", "annual_form": "20-F", "structured": True},
        {"registered_country": None, "business_country": None, "kind": None, "annual_form": None, "structured": False}]
    asked = len(world.sec.asked)
    assert listings.records(world.db, world.sec.reader()) is None and len(world.sec.asked) == asked  # each once
    log = capsys.readouterr().out
    assert "3 read" in log and not re.search("TM|HSBC|TOYOTA|1094517", log)  # the public log holds no company


def test_a_record_without_an_annual_report_is_asked_again_after_a_year(world: World) -> None:
    listed(world, NEW=1, OLD=2)
    row = {"registered_country": None, "business_country": None, "kind": None, "structured": False}
    now = dt.datetime.now(dt.UTC)
    for cik, form, days in (("1", None, 400), ("2", "20-F", 400)):
        world.db.add("listing_records", [{"cik": cik, "annual_form": form, "as_of": now - dt.timedelta(days=days), **row}])
    assert world.db.without_record("sec", 9) == ["1"]
    world.db.add("listing_records", [{"cik": "1", "annual_form": None, "as_of": now - dt.timedelta(days=300), **row}])
    assert world.db.without_record("sec", 9) == []


def test_a_refusal_keeps_what_was_read_and_a_run_asks_no_more_than_its_number(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    listed(world, A=1, B=2, C=3, D=4)
    for cik in (1, 2, 4):
        world.sec.answers[sec.submissions(cik)] = record(cik=cik)
    world.sec.answers[sec.submissions(3)] = 403
    assert listings.records(world.db, world.sec.reader()) is None
    assert [row["cik"] for row in world.db.tables["listing_records"]] == ["1", "2"]
    monkeypatch.setattr(listings, "MOST_RECORDS", 1)
    world.sec.answers[sec.submissions(3)] = record(cik=3)
    listings.records(world.db, world.sec.reader())
    assert [row["cik"] for row in world.db.tables["listing_records"]] == ["1", "2", "3"]


def test_a_fault_of_the_database_is_told_by_its_kind_alone(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    listed(world, A=1)
    world.db.broken = "listing_records"
    assert listings.records(world.db, sec.Reader(CONTACT, transport=world.sec.reader()._client._transport)) == "DatabaseRefuses"
    assert "1000" not in capsys.readouterr().out


# ── the text of the migration ──
FILE = Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20270102000100_spec0028_what_a_company_is.sql"
CODE = re.sub(r"--[^\n]*", "", FILE.read_text(encoding="utf-8"))
EVERYONE = "public, anon, authenticated, service_role, ai_reader, ingest_writer"
OWNER = r"\(select core\.app_role\(\)\) = 'owner'"
SEARCH = r"companies\.search_companies\(text\)"


def of(table: str, written: str, held: str) -> tuple[str, ...]:
    t = rf"companies\.{table}"
    return (
        rf"create table {t} \(.*\)", rf"create index {table}_newest on {t} \([\w, ]+\)", rf"create view {t}_current with \(security_invoker = true\) as select .*",
        rf"alter table {t} enable row level security",
        rf"create trigger append_only before update or delete on {t} for each row execute function core\.refuse_change\(\)",
        rf"create trigger no_truncate before truncate on {t} for each statement execute function core\.refuse_change\(\)",
        rf"create policy read_owner on {t} for select to authenticated using \({OWNER}\)",
        rf"revoke all on {t} from {EVERYONE}", rf"revoke all on {t}_current from {EVERYONE}", rf"revoke all on sequence {t}_id_seq from {EVERYONE}",
        rf"grant select on {t} to authenticated", rf"grant select on {t}_current to authenticated", rf"grant select on {t} to ingest_writer",
        rf"grant insert \({written}\) on {t} to ingest_writer", rf"create policy read_job on {t} for select to ingest_writer using \(true\)",
        rf"create policy insert_job on {t} for insert to ingest_writer with check \({held}\)",
    )


ALLOWED = (  # each exactly once
    *of("traits", "company_id, trait, value, standing, source", "created_by is null"),
    *of("listing_records", "cik, registered_country, business_country, kind, annual_form, structured", "true"),
    rf"create policy insert_owner on companies\.traits for insert to authenticated with check \({OWNER} and created_by = \(select auth\.uid\(\)\)\)",
    r"grant insert \(company_id, created_by, trait, value\) on companies\.traits to authenticated",
    r"create function companies\.search_companies\(p_query text\) returns table \([\w, ]+\) language sql stable set search_path = '' as \$\$.*\$\$",
    rf"revoke all on function {SEARCH} from {EVERYONE}", rf"grant execute on function {SEARCH} to authenticated",
)


def statements() -> list[str]:
    parts = re.split(r"(\$\$.*?\$\$)", CODE, flags=re.S)
    kept = "".join(part.replace(";", "\0") if n % 2 else part for n, part in enumerate(parts))
    return [" ".join(part.replace("\0", ";").split()) for part in kept.split(";") if part.strip()]


def test_the_migration_only_adds_and_gives_the_rights_of_the_sister_tables() -> None:
    assert [one for one in statements() if not any(re.fullmatch(form, one) for form in ALLOWED)] == []
    assert [form for form in ALLOWED if sum(bool(re.fullmatch(form, one)) for one in statements()) != 1] == []


def test_the_migrations_lists_are_those_of_the_code() -> None:
    def quoted(words: tuple[str, ...]) -> str:
        return "(" + ", ".join(f"'{word}'" for word in words) + ")"

    assert CODE.count(f"in {quoted(kinds.KINDS)}") == 2 and CODE.count(f"in {quoted(kinds.TRAITS)}") == 1
    assert f"in {quoted((kinds.SET, kinds.PROPOSED, kinds.STANDS_IN, kinds.NOT_READ, 'confirmed'))}" in CODE and f"in {quoted(sec.ANNUAL)}" in CODE
    assert "check (trait <> 'main_country' or standing <> 'set')" in CODE


@pytest.mark.parametrize("kind, code, chosen, wanted", [
    (kinds.BANK, "6021", None, "bank"), (kinds.ORDINARY, "6021", None, None),  # a bank's code: unless the accounts are an ordinary company's
    (kinds.BANK, "3711", None, None), (kinds.OTHER, "", None, None),  # the accounts alone never make it financial
    (kinds.ORDINARY, "3711", kinds.BANK, "bank"), (kinds.BANK, "6021", kinds.ORDINARY, None)])  # his word decides both ways
def test_only_his_word_or_the_code_makes_a_company_financial(kind: str, code: str, chosen: str | None, wanted: str | None) -> None:
    assert kinds.financial_of(kind, code, chosen) == wanted
