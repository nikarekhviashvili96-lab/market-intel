"""PLAN-0017 T4 (SPEC-0026 REQ-2602, REQ-2603, REQ-2622, REQ-2625; AC-2602, AC-2603, AC-2625): the job, with an INVENTED SEC and a
database in memory (tests/companies_stand_ins.py). What only a real database shows is in tests/db/test_companies_job.py."""

from __future__ import annotations

import contextlib
import datetime as dt
import json
import logging
import re
import socket
from dataclasses import replace
from decimal import Decimal
from typing import Any

import psycopg
import pytest

from ingest.companies import audit, figures, industries, job, measures, sec
from ingest.companies.figures import Document, Figure, accounting_rules, from_sec
from ingest.companies.measures import Close
from tests.companies_made_up import MILLION, REGISTRY, day
from tests.companies_stand_ins import CONTACT, NAMES, NOW, Memory, Sec, filings, put, record

FY, LTM = "fiscal year", "last twelve months"


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


@pytest.fixture(autouse=True)
def psycopg_logs_as_before() -> Any:
    """The start silences psycopg's own log; no test leaves it so for the next one."""
    logger = logging.getLogger("psycopg")
    before = logger.level
    yield
    logger.setLevel(before)


class World:
    def __init__(self) -> None:
        self.sec, self.db, self.now, self.names, self.registry = Sec(), Memory(), NOW, NAMES, REGISTRY

    def run(self, refresh: bool = False, hand: tuple[str, ...] = ()) -> int:
        self.sec.asked.clear()
        return job.Job(self.db, self.sec.reader(), self.registry, self.names, lambda: self.now).run(refresh, hand)

    def results(self, measure: str, basis: str = FY, year: int | None = 2025) -> list[dict[str, Any]]:
        return [row for row in self.db.tables["measures"] if (row["measure_id"], row["basis"]) == (measure, basis) and year in (None, row["fiscal_year"])]


@pytest.fixture()
def world() -> World:
    found = World()
    found.sec.company(11)
    found.db.ask("INV")
    return found


# ── what the real tables refuse, the tables of the tests refuse too ────────────────────
def test_a_check_that_passes_with_an_explanation_is_stored_without_it(world: World) -> None:
    """Boeing, 2026-12-30: the change in cash misses the closing cash by the cash of a business held for sale. The table keeps a reason
    only for a check that could not run, and refused the whole company."""
    world.sec.company(11, facts=filings(change_in_cash=71, investing_cash_flow=-59, cash_held_for_sale=41))
    assert world.run() == 0
    [held] = [row for row in world.db.tables["checks"] if row["name"] == audit.CASH_HELD and row["period_end"] == day("2025-12-31") and row["period_start"]]
    assert (held["status"], held["difference"], held["because"]) == (audit.PASSED, 0, None)
    assert all(row["because"] for row in world.db.tables["checks"] if row["status"] == audit.NOT_CHECKED)


# ── one company, whole ─────────────────────────────────────────────────────────────────────────────────────────────
def test_a_company_asked_for_is_stored_with_its_reports_figures_checks_and_measures(world: World) -> None:
    assert world.run() == 0
    tables = world.db.tables
    [company], [details], [reading] = tables["companies"], tables["company_details"], tables["readings"]
    assert (company["cik"], company["country"], company["addition_id"]) == ("11", "US", tables["additions"][0]["id"])
    assert {name: details[name] for name in job.DETAILS} == {
        "name": "Invented Company", "ticker": "INV", "year_end_month": 12, "kind": "ordinary", "financial_kind": None, "accounting_rules": "us_gaap",
        "industry_code": "7372", "business_country": None, "registered_country": None}
    assert (reading["outcome"], reading["detail"], reading["company_id"]) == ("stored", None, company["id"])
    assert [(row["form"], row["kind"], row["period_start"], row["period_end"], row["filed"]) for row in tables["documents"]] == [
        ("10-K", "annual", day("2024-01-01"), day("2024-12-31"), day("2025-02-01")), ("10-K", "annual", day("2025-01-01"), day("2025-12-31"), day("2026-02-01")),
        ("10-Q", "quarterly", day("2026-01-01"), day("2026-03-31"), day("2026-05-01"))]
    assert all(row["link"].startswith("https://www.sec.gov/Archives/edgar/data/11/") and re.fullmatch("[0-9a-f]{64}", row["fingerprint"])
               for row in tables["documents"])
    [growth], [debt] = world.results("revenue_growth"), world.results("net_debt")
    assert growth["value"] == Decimal("0.25") and growth["currency"] is None and debt["value"] == 200 * MILLION and debt["currency"] == "USD"
    assert {row["status"] for row in tables["checks"]} >= {audit.PASSED} and audit.FAILED not in {row["status"] for row in tables["checks"]}


def test_every_measure_stands_for_each_year_and_the_last_twelve_months_with_a_value_or_a_reason(world: World) -> None:
    world.run()
    rows = world.db.tables["measures"]
    assert sorted((row["measure_id"], row["basis"], row["fiscal_year"]) for row in rows) == sorted(
        (name, *column) for name in REGISTRY.measures for column in ((FY, 2024), (FY, 2025), (LTM, 2025)))
    assert all((row["value"] is None) == (row["reason"] in measures.REASONS) for row in rows)
    [twelve] = world.results("revenue_shown", LTM)
    assert (twelve["value"], twelve["period_start"], twelve["period_end"]) == (1050 * MILLION, day("2025-04-01"), day("2026-03-31"))  # 1000 + 250 - 200
    assert twelve["notes"] == []


def test_without_a_later_quarter_the_last_twelve_months_are_the_year_and_say_so(world: World) -> None:
    world.sec.company(11, facts=filings(quarter=False))
    world.run()
    [twelve], [year] = world.results("revenue_shown", LTM), world.results("revenue_shown")
    assert twelve["value"] == year["value"] and job.SAME_AS_YEAR in twelve["notes"] and job.SAME_AS_YEAR not in year["notes"]


def test_the_stored_figures_are_read_back_as_they_were_read_from_the_sec(world: World) -> None:
    facts = filings()
    put(facts, {"preferred_shares": 7}, "", "2023-12-31", "0000000001-25-000001", "2025-02-01", "10-K")
    facts["facts"]["us-gaap"]["PreferredStockValue"] = {"units": {"USD": [
        {"end": "2022-12-31", "val": 5, "accn": "0000000001-25-000001", "form": "10-K", "filed": "2025-02-01"}]}}
    world.sec.company(11, facts=facts)
    world.run()
    read = from_sec(sec.parsed(world.sec.reader().get(sec.company_facts(11))), 11, REGISTRY.lines, NAMES)
    assert any(figure.stand_in for figure in read.all)
    back = set()
    for _, source, kind, filed, link, amends, form, line, value, start, end, segment, place, note in world.db.figures(world.db.tables["companies"][0]["id"]):
        back.add(Figure(line, value, end, Document(source, kind, filed, link, amends, form=form), place, start, segment, note or "",
                        job.is_stand_in(place, note or "", NAMES), job.is_weak(note or "", NAMES)))
    assert back == set(read.all)


def test_a_part_counted_as_none_is_known_as_a_stand_in_from_its_note() -> None:
    facts: dict[str, Any] = {"facts": {}}
    put(facts, {"cash": 5, "current_assets": 5}, "", "2025-12-31", "0000000011-26-000009", "2026-02-01", "10-K")
    read = from_sec(facts, 1, REGISTRY.lines, NAMES).all
    assert any("counted as none" in figure.note for figure in read)
    for figure in read:
        assert job.is_stand_in(figure.place, figure.note, NAMES) == figure.stand_in, figure.line


# ── twice ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_second_run_asks_nothing_and_adds_nothing(world: World) -> None:
    world.run()
    before = world.db.count()
    assert world.run() == 0 and world.sec.asked == [] and world.db.count() == before


def test_a_new_reading_with_nothing_new_adds_only_the_line_that_it_ran(world: World) -> None:
    world.db.closes["INV"] = Close(day("2026-05-29"), Decimal(120))
    world.run()
    before = world.db.count("readings")
    world.now += dt.timedelta(days=1)
    assert world.run(refresh=True) == 0
    assert world.sec.asked == [sec.submissions(11), sec.company_facts(11)]
    assert world.db.count("readings") == before and [end for end, _ in world.db.ends()] == ["stored", "stored"]
    assert world.db.tables["readings"][1]["addition_id"] is None


def test_a_new_filing_adds_its_own_rows_and_the_old_ones_stay(world: World) -> None:
    world.sec.company(11, facts=filings(quarter=False))
    world.run()
    old = {name: list(rows) for name, rows in world.db.tables.items()}
    world.sec.company(11, facts=filings())
    world.run(refresh=True)
    assert all(world.db.tables[name][:len(rows)] == rows for name, rows in old.items())
    assert [row["form"] for row in world.db.tables["documents"]] == ["10-K", "10-K", "10-Q"]
    assert [row["value"] / MILLION for row in world.results("revenue_shown", LTM)] == [1000, 1050] and len(world.results("revenue_shown")) == 1


def test_a_restated_figure_is_marked_and_the_first_one_stays(world: World) -> None:
    facts = filings()
    put(facts, {"revenue": 790}, "2024-01-01", "2024-12-31", "0000000001-26-000001", "2026-02-01", "10-K")
    world.sec.company(11, facts=facts)
    world.run()
    [of_2024] = world.results("revenue_shown", year=2024)
    assert of_2024["value"] == 790 * MILLION and of_2024["restated"] is True
    revenue = [row["value"] / MILLION for row in world.db.tables["figures"] if row["line_id"] == "revenue" and row["period_end"] == day("2024-12-31")]
    assert sorted(revenue) == [790, 800]


def test_an_amended_report_replaces_only_what_it_carries_and_is_marked(world: World) -> None:
    facts = filings()
    put(facts, {"revenue": 990}, "2025-01-01", "2025-12-31", "0000000001-26-000003", "2026-03-01", "10-K/A")
    world.sec.company(11, facts=facts)
    world.run()
    assert [(row["form"], row["is_amendment"]) for row in world.db.tables["documents"]] == [
        ("10-K", False), ("10-K", False), ("10-K/A", True), ("10-Q", False)]
    [revenue], [debt] = world.results("revenue_shown"), world.results("net_debt")
    assert (revenue["value"], revenue["restated"], debt["value"]) == (990 * MILLION, True, 200 * MILLION)


def test_a_failed_check_marks_the_measures_that_rest_on_it_and_changes_no_figure(world: World) -> None:
    world.sec.company(11, facts=filings(total_assets=1400))
    assert world.run() == 0
    [assets], [margin] = world.results("net_operating_assets"), world.results("operating_margin", year=2024)  # another year
    assert audit.BALANCE in assets["failed_checks"] and assets["value"] is not None and margin["failed_checks"] == []
    assert [row["difference"] for row in world.db.tables["checks"] if (row["name"], row["status"]) == (audit.BALANCE, audit.FAILED)] == [-100 * MILLION]


def test_a_stored_stand_in_never_replaces_the_figure_itself(world: World) -> None:
    facts = filings()
    facts["facts"]["us-gaap"]["PreferredStockValue"] = {"units": {"USD": [
        {"end": "2025-12-31", "val": 1_000_000, "accn": "0000000001-26-000002", "form": "10-Q", "filed": "2026-05-01"}]}}
    world.sec.company(11, facts=facts)
    world.db.closes["INV"] = Close(day("2026-05-29"), Decimal(120))
    world.run()
    [value] = world.results("enterprise_value")
    assert value["value"] == 1450 * MILLION  # 10 × 120, net debt 200, outside owners 30, preferred shares 20 (not their par value of 1)


def test_a_stored_report_that_reads_differently_later_is_kept_and_the_owner_is_told(world: World) -> None:
    world.run()
    before = world.db.count("readings")
    world.sec.company(11, facts=filings(revenue=1111))
    assert world.run(refresh=True) == 0
    outcome, detail = world.db.ends()[-1]
    assert outcome == "stored" and detail.startswith("The SEC now gives other figures for 1 of the reports already stored")
    assert world.db.count("readings") == before and [row["value"] for row in world.results("revenue_shown")] == [1000 * MILLION]


def test_a_corrected_mapping_stores_the_reports_again_and_shows_only_the_new_reading(world: World) -> None:
    world.run()
    figures = len(world.db.tables["figures"])
    world.names = replace(NAMES, version=NAMES.version + 1, ways={**NAMES.ways, "revenue": NAMES.ways["gross_profit"]})  # wrong on purpose
    world.run(refresh=True)
    assert len(world.db.tables["figures"]) == 2 * figures - 2 and len(world.db.tables["documents"]) == 3  # the quarter names no gross profit
    assert [row["value"] / MILLION for row in world.results("revenue_shown")] == [1000, 400]
    world.names = replace(NAMES, version=NAMES.version + 2)
    world.run(refresh=True)
    assert [row["value"] / MILLION for row in world.results("revenue_shown")] == [1000, 400, 1000]


def test_a_result_that_comes_back_is_the_newest_again(world: World) -> None:
    close = Close(day("2026-05-29"), Decimal(120))
    for known in ({"INV": close}, {}, {"INV": close}, {"INV": close}):
        world.db.closes = known
        world.run(refresh=True)
    assert [row["value"] and row["value"] / MILLION for row in world.results("market_value")] == [1200, None, 1200]
    assert len({row["fingerprint"] for row in world.results("market_value")}) == 3


def test_a_changed_definition_under_an_old_version_stops_the_run_before_the_sec_is_asked(world: World) -> None:
    world.run()
    world.db.ask("NEW")
    changed = replace(REGISTRY.measures["net_debt"], words="Something else.")
    world.registry = replace(REGISTRY, measures={**REGISTRY.measures, "net_debt": changed})
    with pytest.raises(job.Stop, match="without a new version"):
        world.run()
    assert world.sec.asked == []


def test_the_everyday_names_are_stored_once_and_a_changed_one_is_a_new_row_that_recalculates_nothing(world: World) -> None:
    world.run()
    names = world.db.tables["measure_names"]
    assert [(row["measure_id"], row["short"], row["tells"]) for row in names] == [(one.id, one.short, one.tells) for one in REGISTRY.measures.values()]
    before = world.db.count("readings")
    changed = replace(REGISTRY.measures["net_debt"], short="Debt after cash")
    world.registry = replace(REGISTRY, measures={**REGISTRY.measures, "net_debt": changed})
    assert world.run(refresh=True) == 0
    assert world.db.count("readings") == {**before, "measure_names": before["measure_names"] + 1}, "no definition, no figure and no result is new"
    assert world.db.names()["net_debt"][0] == "Debt after cash"


def test_without_the_table_of_the_everyday_names_every_company_is_stored_and_the_run_is_red(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    world.db.broken = "measure_names"  # as on a database whose migration has not run
    assert world.run() == 1
    assert world.db.ends()[0][0] == "stored"
    assert "the everyday names of the measures, DatabaseRefuses" in capsys.readouterr().out


# ── the closing price ──────────────────────────────────────────────────────────────────────────────────────────────
def test_the_stored_close_makes_the_multiples_and_is_named_only_where_it_is_used(world: World) -> None:
    world.db.closes["INV"] = Close(day("2026-05-29"), Decimal(120))
    world.run()
    [value], [price], [margin] = world.results("market_value"), world.results("price_to_earnings"), world.results("net_margin")
    assert value["value"] == 1200 * MILLION and (value["close_day"], value["close_price"]) == (day("2026-05-29"), 120)
    assert price["close_price"] == 120 and margin["close_day"] is None and margin["close_price"] is None
    assert not any("price" in address for address in world.sec.asked)


def test_without_a_stored_close_the_cell_says_so(world: World) -> None:
    world.run()
    [value] = world.results("market_value")
    assert (value["value"], value["reason"], value["close_day"]) == (None, "no stored price", None)


# ── what is answered in a sentence ─────────────────────────────────────────────────────────────────────────────────
def test_an_unknown_ticker_and_a_company_already_there_add_nothing(world: World) -> None:
    world.sec.listed["INV-B"] = 11  # a second share class of the same company
    world.db.ask("NOPE", "INV", "INV.B")
    assert world.run() == 0
    assert world.db.ends() == [("stored", None), ("unknown ticker", job.NO_SUCH_TICKER), *[("already on the site", job.IS_THERE)] * 2]
    assert len(world.db.tables["companies"]) == 1 and world.sec.asked == [sec.TICKERS, sec.submissions(11), sec.company_facts(11)]
    assert [row["company_id"] is None for row in world.db.tables["readings"]] == [False, True, False, False]
    assert world.run() == 0 and world.sec.asked == []  # all four are finished


def test_a_ticker_with_a_point_is_looked_up_as_the_sec_writes_it(world: World) -> None:
    world.sec.company(12, "TWO-B")
    world.db.closes["TWO-B"] = Close(day("2026-05-29"), Decimal(120))
    world.db.ask("TWO.B")
    world.run()
    assert world.db.tables["company_details"][1]["ticker"] == "TWO-B" and len(world.results("market_value")) == 2
    assert [row["close_price"] for row in world.results("market_value")] == [None, 120]


@pytest.mark.parametrize("code, kind", [("6021", "bank"), ("6331", "insurer"), ("6211", "other"), ("6798", "other"), ("6500", None), ("6794", None),
                                        ("7372", None), ("100", None)])
def test_a_financial_company_is_told_by_its_industry_code(code: str, kind: str | None) -> None:
    assert industries.financial_kind(code) == kind


def test_a_bank_gets_its_name_and_no_figure(world: World) -> None:
    world.sec.company(12, "BNK", sic="6021", name="Invented Bank")
    world.db.tables["additions"].clear()
    world.db.ask("BNK")
    assert world.run() == 0
    assert world.db.ends() == [("stored", job.BANKS)] and "banks' method" in job.BANKS
    [details] = world.db.tables["company_details"]
    assert (details["name"], details["kind"], details["financial_kind"]) == ("Invented Bank", "financial", "bank")
    assert not any(world.db.tables[name] for name in ("documents", "figures", "checks", "measures"))


@pytest.mark.parametrize("space, rules", [("ifrs-full", "ifrs"), ("us-gaap", "other")])
def test_a_company_with_other_reports_is_named_and_not_calculated(world: World, space: str, rules: str) -> None:
    facts: dict[str, Any] = {"facts": {space: {"Revenue": {"units": {"EUR": [
        {"start": "2025-01-01", "end": "2025-12-31", "val": 5, "accn": "0000000011-26-000009", "form": "20-F", "filed": "2026-03-01"}]}}}}}
    world.sec.company(11, facts=facts)
    assert world.run() == 0
    assert world.db.ends() == [("stored", job.NOT_COVERED)] and "Not covered yet" in job.NOT_COVERED
    assert world.db.tables["company_details"][0]["accounting_rules"] == rules and world.db.tables["figures"] == []


def test_the_newest_report_decides_the_accounting_rules() -> None:
    def facts(ours: str, theirs: str) -> dict[str, Any]:
        def rows(form: str, filed: str) -> dict[str, Any]:
            return {"units": {"USD": [{"end": "2020-12-31", "val": 1, "accn": "0000000011-26-000009", "form": form, "filed": filed}]}}

        return {"facts": {"us-gaap": {"Assets": rows("10-K", ours)}, "ifrs-full": {"Assets": rows("20-F", theirs)}}}

    assert accounting_rules(facts("2026-02-01", "2021-02-01")) == "us_gaap" and accounting_rules(facts("2021-02-01", "2026-02-01")) == "ifrs"
    assert accounting_rules({"facts": {}}) is None


def test_reports_of_long_ago_are_not_read(world: World) -> None:
    facts = filings()
    put(facts, {"revenue": 1, "total_assets": 1}, "2015-01-01", "2015-12-31", "0000000011-16-000001", "2016-02-01", "10-K")
    world.sec.company(11, facts=facts)
    world.run()
    assert "0000000011-16-000001" not in {row["source_id"] for row in world.db.tables["documents"]} and len(world.db.tables["documents"]) == 3


# ── the day's limit ────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_company_beyond_the_twenty_of_a_day_waits_and_is_told_once(world: World) -> None:
    assert job.MOST_A_DAY == 20
    for number in range(12, 32):
        world.sec.company(number, f"T{number}")
        world.db.ask(f"T{number}")
    world.db.ask("NOPE")
    world.run()
    ends = world.db.ends()
    assert [end for end, _ in ends] == ["stored"] * 20 + ["day limit reached", "unknown ticker"] and ends[20][1] == job.ENOUGH_TODAY
    assert sec.submissions(31) not in world.sec.asked
    world.now += dt.timedelta(hours=1)
    world.run()
    assert len(world.db.ends()) == 22
    world.now = NOW.replace(hour=20, minute=1)  # after midnight in Tbilisi, still the same day in UTC
    world.run()
    assert world.db.ends()[-1] == ("stored", None) and len(world.db.tables["companies"]) == 21


def test_a_new_reading_does_not_count_and_is_not_held_back(world: World) -> None:
    for number in range(12, 21):
        world.sec.company(number, f"T{number}")
        world.db.ask(f"T{number}")
    world.run()
    world.run(refresh=True)
    assert [end for end, _ in world.db.ends()] == ["stored"] * 20


# ── tickers given by hand at the start of the run ──────────────────────────────────────────────────────────────────
def event(tmp_path: Any, inputs: Any) -> str:
    path = tmp_path / "event.json"
    path.write_text(json.dumps({"inputs": inputs, "ref": "refs/heads/x"}), encoding="utf-8")
    return str(path)


@pytest.mark.parametrize("given, taken", [
    ("TWO", ["TWO"]), ("TWO,THREE", ["TWO", "THREE"]), (" TWO  THREE,\nBRK.B ,", ["TWO", "THREE", "BRK.B"]), ("TWO, TWO BRK.B BRK-B", ["TWO", "BRK.B"]),
    ("", []), (" , ", []), (None, []), (" ".join(f"T{number}" for number in range(10)), [f"T{number}" for number in range(10)])], ids=str)
def test_the_tickers_given_by_hand_are_read_from_githubs_file(tmp_path: Any, monkeypatch: pytest.MonkeyPatch, given: str | None, taken: list[str]) -> None:
    monkeypatch.setattr(job, "NAMED", ("TWO", "THREE", "BRK.B", *(f"T{number}" for number in range(10))))
    assert job.by_hand(event(tmp_path, {"mode": "read", "tickers": given, "refresh": False})) == taken


def test_by_hand_only_the_ten_companies_the_owner_named_are_taken(tmp_path: Any) -> None:
    assert job.by_hand(event(tmp_path, {"tickers": "MSFT WMT BA AAPL GOOGL AMZN META NVDA TSLA PG"})) == list(job.NAMED) and len(job.NAMED) == 10
    for given in ("IBM", "MSFT, IBM"):
        with pytest.raises(job.Stop, match=job.NOT_NAMED):
            job.by_hand(event(tmp_path, {"tickers": given}))
    assert "IBM" not in job.NOT_NAMED


def test_without_githubs_file_or_without_the_input_nothing_is_given_by_hand(tmp_path: Any) -> None:
    assert job.by_hand(None) == job.by_hand("") == job.by_hand(event(tmp_path, {"mode": "read"})) == job.by_hand(event(tmp_path, None)) == []


@pytest.mark.parametrize("given, why", [
    ("two", job.NOT_TICKERS), ("TWO;THREE", job.NOT_TICKERS), ("TWO THR$E", job.NOT_TICKERS), ("-TWO", job.NOT_TICKERS), ("A" * 16, job.NOT_TICKERS),
    ("TWO'--", job.NOT_TICKERS), ("(TWO)", job.NOT_TICKERS), ("\u0422WO", job.NOT_TICKERS),  # the last starts with a Cyrillic letter
    (" ".join(f"T{number}" for number in range(11)), job.TOO_MANY), (["TWO"], job.NO_INPUTS), (5, job.NO_INPUTS)], ids=repr)
def test_what_is_not_up_to_ten_tickers_stops_the_run_before_anything_is_asked(
        tmp_path: Any, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], given: Any, why: str) -> None:
    def no(*_: object, **__: object) -> None:
        raise AssertionError("the SEC or the database was asked")

    with pytest.raises(job.Stop, match=re.escape(why)):
        job.by_hand(event(tmp_path, {"tickers": given}))
    monkeypatch.setattr(job, "connect", no)
    monkeypatch.setattr(job.sec, "Reader", no)
    start(monkeypatch, SEC_CONTACT=CONTACT, INGEST_DATABASE_URL=ADDRESS, GITHUB_EVENT_PATH=event(tmp_path, {"tickers": given}))
    assert job.main() == 1
    said = capsys.readouterr().out
    assert said == f"companies: stopped, nothing was read: {why}\n" and "TWO" not in said and "T1" not in said


@pytest.mark.parametrize("text", ["", "{", "[1]", '"x"', '{"inputs": [1]}', '{"inputs": "TWO"}'])
def test_a_file_of_github_that_cannot_be_read_stops_the_run(tmp_path: Any, text: str) -> None:
    path = tmp_path / "event.json"
    path.write_text(text, encoding="utf-8")
    for where in (str(path), str(tmp_path / "none.json")):
        with pytest.raises(job.Stop, match=job.NO_INPUTS):
            job.by_hand(where)


def test_the_start_hands_the_tickers_of_githubs_file_to_the_run(tmp_path: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[Any] = []
    monkeypatch.setattr(job, "connect", lambda url: contextlib.nullcontext(url))
    monkeypatch.setattr(job.Job, "run", lambda self, refresh, hand=(): asked.append((refresh, hand)) or 0)
    start(monkeypatch, SEC_CONTACT=CONTACT, INGEST_DATABASE_URL=ADDRESS, GITHUB_EVENT_PATH=event(tmp_path, {"tickers": "MSFT, WMT"}))
    monkeypatch.setenv("COMPANIES_TICKERS", "BA")  # no setting is read for them
    assert job.main() == 0 and asked == [(False, ["MSFT", "WMT"])]


def test_a_company_given_by_hand_is_stored_whole_without_a_wish_and_the_wishes_are_read_too(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    world.sec.company(12, "TWO")
    assert world.run(hand=("TWO",)) == 0
    tables = world.db.tables
    assert [(row["cik"], row["addition_id"] is None) for row in tables["companies"]] == [("11", False), ("12", True)]
    assert [(row["outcome"], row["addition_id"] is None, row["company_id"]) for row in tables["readings"]] == [
        ("stored", False, tables["companies"][0]["id"]), ("stored", True, tables["companies"][1]["id"])]
    assert tables["company_details"][1]["ticker"] == "TWO" and len(world.results("net_debt")) == 2 and len(tables["additions"]) == 1
    assert [row["company_id"] for row in tables["industries"]] == [row["id"] for row in tables["companies"]]
    out = capsys.readouterr().out
    assert out.splitlines() == ["companies: asked for 1, given by hand 1, to be read again 0", "companies: stored: 2", "companies: figures by segment not read: 2"] and "TWO" not in out


def test_a_second_start_with_the_same_ticker_adds_nothing_and_asks_only_for_the_list(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    world.sec.company(12, "TWO")
    world.run(hand=("TWO",))
    before = world.db.count()
    capsys.readouterr()
    assert world.run(hand=("TWO",)) == 0 and world.db.count() == before and world.sec.asked == [sec.TICKERS]
    assert capsys.readouterr().out.splitlines() == ["companies: asked for 0, given by hand 1, to be read again 0", "companies: already on the site: 1"]


def test_a_company_already_there_is_read_again_only_with_the_refresh_and_then_once(world: World) -> None:
    world.run()
    before = world.db.count()
    assert world.run(hand=("INV",)) == 0 and world.db.count() == before  # no line for the company either
    world.now += dt.timedelta(days=1)
    assert world.run(refresh=True, hand=("INV",)) == 0
    assert world.sec.asked == [sec.TICKERS, sec.submissions(11), sec.company_facts(11)]
    assert world.db.count() == {**before, "readings": 2} and world.db.tables["readings"][1]["outcome"] == "stored"


def test_a_ticker_that_is_also_a_wish_is_stored_once_under_the_wish(world: World) -> None:
    world.sec.listed["INV-B"] = 11
    assert world.run(hand=("INV", "INV.B")) == 0
    [company], [reading] = world.db.tables["companies"], world.db.tables["readings"]
    assert company["addition_id"] == world.db.tables["additions"][0]["id"] and reading["outcome"] == "stored"


def test_by_hand_an_unknown_ticker_and_a_company_that_cannot_be_read_are_only_counted(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    world.db.tables["additions"].clear()
    world.sec.company(12, "TWO", facts=TWICE)
    assert world.run(hand=("NOPE", "TWO")) == 0
    assert not any(world.db.tables[name] for name in ("companies", "readings", "additions", "company_details", "industries", "figures"))
    out = capsys.readouterr().out
    assert out.splitlines() == ["companies: asked for 0, given by hand 2, to be read again 0", "companies: failed: 1", "companies: unknown ticker: 1"]
    assert "NOPE" not in out and "TWO" not in out and "Revenues" not in out


def test_by_hand_a_refusal_of_the_sec_is_only_counted_and_a_fault_of_ours_makes_the_run_red(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    world.db.tables["additions"].clear()
    world.sec.company(12, "TWO")
    world.sec.company(13, "THREE")
    world.db.broken = "figures"
    assert world.run(hand=("TWO",)) == 1 and nothing_stored(world) and world.db.tables["readings"] == []
    world.db.broken = None
    world.sec.answers[sec.submissions(12)] = 429
    assert world.run(hand=("TWO", "THREE")) == 0 and nothing_stored(world) and world.db.tables["readings"] == []
    assert "companies: could not be refreshed: 2" in capsys.readouterr().out and sec.submissions(13) not in world.sec.asked


def test_the_days_twenty_hold_for_the_wishes_and_the_tickers_by_hand_together(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    for number in range(12, 34):
        world.sec.company(number, f"T{number}")
    for number in range(12, 26):
        world.db.ask(f"T{number}")
    hand = tuple(f"T{number}" for number in range(26, 33))
    assert world.run(hand=hand) == 0  # the wish INV and fourteen more, then five of the seven by hand
    assert len(world.db.tables["companies"]) == 20 and [end for end, _ in world.db.ends()] == ["stored"] * 20
    assert "companies: day limit reached: 2" in capsys.readouterr().out and sec.submissions(31) not in world.sec.asked
    world.db.ask("T33")
    world.now += dt.timedelta(hours=1)
    assert world.run(refresh=True, hand=hand[-2:]) == 0  # a new reading of the twenty does not count, and none of the three is added
    assert len(world.db.tables["companies"]) == 20 and world.db.ends()[20:] == [("day limit reached", job.ENOUGH_TODAY)] + [("stored", None)] * 20
    world.now = NOW.replace(hour=20, minute=1)  # after midnight in Tbilisi
    assert world.run(refresh=True) == 0  # twenty new readings on the new day hold nobody back
    assert world.run(hand=hand[-2:]) == 0
    assert [row["addition_id"] is None for row in world.db.tables["companies"]] == [False] * 15 + [True] * 5 + [False] + [True] * 2


# ── when something fails ───────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("status, why", [(403, "the SEC refused the request (HTTP 403)"), (429, "the SEC refused the request (HTTP 429)"),
                                         (503, "the SEC's server failed (HTTP 503)")])
def test_a_refusal_ends_the_asking_softly_and_what_is_stored_stays(world: World, status: int, why: str, capsys: pytest.CaptureFixture[str]) -> None:
    world.run()
    before = world.db.count("readings", "additions")
    world.sec.company(12, "TWO")
    world.db.ask("TWO", "THREE")
    world.sec.answers[sec.submissions(12)] = status
    assert world.run(refresh=True) == 0
    assert world.sec.asked == [sec.TICKERS, sec.submissions(12)]
    assert world.db.ends()[1:] == [("could not be refreshed", f"Nothing new was read: {why}. What was stored before stays.")] * 3
    assert world.db.count("readings", "additions") == before and why in capsys.readouterr().out
    world.sec.company(12, "TWO")
    world.run()
    assert [end for end, _ in world.db.ends()[4:]] == ["stored", "unknown ticker"]  # what was asked for is tried again


TWICE = filings()
TWICE["facts"]["us-gaap"]["Revenues"]["units"]["USD"].append({**TWICE["facts"]["us-gaap"]["Revenues"]["units"]["USD"][0], "val": 3})
LATE: dict[str, Any] = {"facts": {}}
put(LATE, {"revenue": 5}, "2026-01-01", "2026-12-31", "0000000011-26-000009", "2026-02-01", "10-K")
SHARES: dict[str, Any] = {"facts": {}}
put(SHARES, {"shares_outstanding": 5}, "", "2026-01-31", "0000000011-26-000009", "2026-02-01", "10-K")


@pytest.mark.parametrize("changed, why", [
    ({"facts": TWICE}, job.contradiction("Revenues")),
    ({"facts": {"facts": {"us-gaap": {"Assets": {"units": [1]}}}}}, job.OTHER_SHAPE), ({"facts": {}}, job.OTHER_SHAPE), ({"facts": []}, job.NOT_ABOUT_IT),
    ({"facts": 404}, job.NO_FIGURES), ({"facts": b"<html>"}, "The SEC's answer could not be used: the answer is not JSON."),
    ({"facts": {"facts": {}}}, job.NO_REPORT), ({"facts": SHARES}, job.NO_REPORT), ({"facts": LATE}, "One of the reports holds only figures of days after it was filed."),
    ({"sic": ""}, job.NO_INDUSTRY), ({"sic": None}, job.NO_INDUSTRY),
    ({"name": " "}, "The SEC's answer could not be used: the company's record has another shape than the one expected."),
], ids=str)
def test_one_companys_bad_data_leaves_nothing_of_it_and_the_next_is_read(world: World, changed: dict[str, Any], why: str) -> None:
    world.sec.company(11, **changed)
    world.sec.company(12, "TWO")
    world.db.ask("TWO")
    assert world.run() == 0
    assert world.db.ends() == [("failed", why), ("stored", None)]
    assert [row["cik"] for row in world.db.tables["companies"]] == ["12"] and world.db.tables["readings"][0]["company_id"] is None


@pytest.mark.parametrize("answer, first", [({"fields": ["cik"], "data": [[11]]}, job.NO_LIST),
                                           (b"<html>", "The SEC's answer could not be used: the answer is not JSON.")])
def test_a_list_of_tickers_that_cannot_be_used_is_asked_once(world: World, answer: Any, first: str) -> None:
    world.sec.answers[sec.TICKERS] = answer
    world.db.ask("TWO")
    assert world.run() == 0 and world.sec.asked == [sec.TICKERS] and world.db.ends() == [("failed", first), ("failed", job.NO_LIST)]


@pytest.mark.parametrize("table", ["companies", "documents", "figures", "checks", "measures", "measure_figures"])
def test_when_the_database_refuses_nothing_is_left_half_and_the_run_is_red(world: World, table: str, capsys: pytest.CaptureFixture[str]) -> None:
    world.db.broken = table
    assert world.run() == 1
    assert world.db.ends() == [("failed", job.OUR_FAULT)] and world.db.tables["companies"] == [] and world.db.tables["documents"] == []
    out = capsys.readouterr().out
    assert "(DatabaseRefuses): 1" in out and "address" not in out and "INV" not in out
    world.db.broken = None
    assert world.run() == 0 and world.db.ends()[-1] == ("stored", None)


# ── the points of the security review of 2026-12-29 ────────────────────────────────────────────────────────────────
def nothing_stored(world: World) -> bool:
    return not any(world.db.tables[name] for name in ("companies", "company_details", "documents", "figures", "checks", "measures"))


def many(reports: int, periods: int = 1) -> dict[str, Any]:
    """S1: that many annual reports in the last seven years, each with revenue for that many periods."""
    facts: dict[str, Any] = {"facts": {}}
    for report in range(reports):
        for period in range(periods):
            put(facts, {"revenue": 5}, f"{day('2020-01-01') - dt.timedelta(days=period)}", "2020-12-31", f"0000000011-21-{report:06d}", "2021-02-01", "10-K")
    return facts


def test_the_ceilings_leave_room_for_seven_years_of_a_large_company() -> None:
    flows = sum(line.period == "flow" for line in REGISTRY.lines.values())
    reports = 7 * 4 + 1
    assert reports * 3 <= figures.MOST_REPORTS
    assert reports * (4 * flows + 3 * (len(REGISTRY.lines) - flows)) * 4 <= figures.MOST_FIGURES
    assert reports * 4 * (3 + len(audit.SUBTOTALS)) * 4 <= job.MOST_CHECKS
    assert 9 * 10**12 < 10**figures.MOST_DIGITS


@pytest.mark.parametrize("name, ceiling, facts", [("MOST_REPORTS", 3, many(4)), ("MOST_FIGURES", 3, many(1, 4)), ("MOST_CHECKS", 3, many(1))], ids=str)
def test_a_company_above_a_ceiling_is_refused_before_anything_is_stored(world: World, monkeypatch: pytest.MonkeyPatch, name: str, ceiling: int,
                                                                        facts: dict[str, Any]) -> None:
    where = job if name == "MOST_CHECKS" else figures
    monkeypatch.setattr(where, name, ceiling)
    world.db.broken = "companies"  # were it reached, the end would be another one
    world.sec.company(11, facts=facts)
    assert world.run() == 0 and world.db.ends() == [("failed", job.TOO_MUCH)] and nothing_stored(world)


def test_a_hundred_reports_are_read_and_one_more_is_not(world: World) -> None:
    world.sec.company(11, facts=many(figures.MOST_REPORTS))
    world.sec.company(12, "TWO", facts=many(figures.MOST_REPORTS + 1))
    world.db.ask("TWO")
    world.run()
    assert world.db.ends() == [("stored", None), ("failed", job.TOO_MUCH)] and len(world.db.tables["documents"]) == figures.MOST_REPORTS


@pytest.mark.parametrize("value, fits", [("999999999999999", True), ("1000000000000000", False), ("-1000000000000000", False), ("1E+400", False), ("0.034", True),
                                         ("0.1234567890123", False), ("0", True), ("9" * 3000, False)])
def test_a_number_longer_than_any_company_has_is_refused(world: World, value: str, fits: bool) -> None:
    row = '{"start": "2025-01-01", "end": "2025-12-31", "val": %s, "accn": "0000000011-26-000001", "form": "10-K", "filed": "2026-02-01"}' % value
    world.sec.company(11, facts=('{"cik": 11, "facts": {"us-gaap": {"Revenues": {"units": {"USD": [%s]}}}}}' % row).encode())
    world.run()
    assert world.db.ends() == [("stored", None) if fits else ("failed", job.TOO_MUCH)] and nothing_stored(world) != fits


@pytest.mark.parametrize("which", [sec.submissions(11), sec.company_facts(11)])
@pytest.mark.parametrize("number", [12, "0000000012", None, "", "11 ", True, 11.0, [11]], ids=str)
def test_an_answer_about_another_company_or_none_is_refused(world: World, which: str, number: Any) -> None:
    world.sec.answers[which] = {**world.sec.answers[which], "cik": number}
    assert world.run() == 0 and world.db.ends() == [("failed", job.NOT_ABOUT_IT)] and nothing_stored(world)
    del world.sec.answers[which]["cik"]
    world.run()
    assert world.db.ends()[-1] == ("failed", job.NOT_ABOUT_IT)


@pytest.mark.parametrize("number", [11, "11", "0000000011"])
def test_the_number_may_be_written_with_leading_zeros(number: Any) -> None:
    assert sec.is_about({"cik": number}, 11) and not sec.is_about([], 11)


def test_a_report_dated_in_the_future_is_left_out_and_said(world: World) -> None:
    facts = filings()
    put(facts, {"revenue": 1}, "2025-01-01", "2025-12-31", "0000000011-26-000007", "2026-06-02", "10-K/A")  # tomorrow: it may be
    put(facts, {"revenue": 2, "total_assets": 2}, "2025-01-01", "2025-12-31", "0000000011-26-000008", "2026-06-03", "10-K/A")
    facts["facts"]["ifrs-full"] = {"Revenue": {"units": {"USD": [
        {"start": "2025-01-01", "end": "2025-12-31", "val": 5, "accn": "0000000011-99-000001", "form": "20-F", "filed": "2099-01-01"}]}}}
    world.sec.company(11, facts=facts)
    world.run()
    assert world.db.ends() == [("stored", "Reports left out because their filing date is still to come: 2.")]
    assert max(row["filed"] for row in world.db.tables["documents"]) == day("2026-06-02")
    assert [row["value"] for row in world.results("revenue_shown")] == [MILLION]


def test_when_every_report_is_dated_in_the_future_the_sentence_says_so(world: World) -> None:
    facts: dict[str, Any] = {"facts": {}}
    put(facts, {"revenue": 2}, "2025-01-01", "2025-12-31", "0000000011-26-000008", "2027-02-01", "10-K")
    world.sec.company(11, facts=facts)
    world.run()
    assert world.db.ends() == [("failed", f"{job.NO_REPORT} {job.left_out(1)}")] and nothing_stored(world)


@pytest.mark.parametrize("number", ["a", "", "0000000011-26-00001", "0000000011-26-000001/../x", " 0000000011-26-000001", "0000000011-26-000001\n",
                                    "٠٠٠٠٠٠٠٠١١-26-000001", 11])
def test_a_filing_number_in_another_form_is_not_taken(number: Any) -> None:
    facts: dict[str, Any] = {"facts": {}}
    put(facts, {"revenue": 5}, "2025-01-01", "2025-12-31", number, "2026-02-01", "10-K")
    assert from_sec(facts, 11, REGISTRY.lines, NAMES).all == ()
    put(facts, {"revenue": 5}, "2025-01-01", "2025-12-31", "0000000011-26-000001", "2026-02-01", "10-K")
    [figure] = from_sec(facts, 11, REGISTRY.lines, NAMES).all
    assert figure.document.link == "https://www.sec.gov/Archives/edgar/data/11/000000001126000001/"


@pytest.mark.parametrize("name, shown", [("Revenues", True), ("dei:EntityCommonStockSharesOutstanding", True), ("<b>x</b>", False), ("Rev enues", False),
                                         ("Revenues\n", False), ("", False), ("A" * 201, False)])
def test_a_word_from_outside_stands_in_the_sentence_only_as_a_name(world: World, monkeypatch: pytest.MonkeyPatch, name: str, shown: bool) -> None:
    def fails(*_: object, **__: object) -> None:
        raise figures.TwoValues(name)

    monkeypatch.setattr(job, "from_sec", fails)
    world.run()
    assert world.db.ends() == [("failed", f"{job.CONTRADICTION[:-1]} ({name})." if shown else job.CONTRADICTION)]


class BrokenRollback(psycopg.Transaction):
    """psycopg's own code for the end of a transaction, on a connection that is gone."""

    def __init__(self) -> None:
        pass

    def __repr__(self) -> str:
        return "<host=db.invented.example>"

    def _rollback_gen(self, exc_val: BaseException | None) -> Any:
        raise psycopg.OperationalError("connection to db.invented.example is lost")

    def __enter__(self) -> None:
        raise_ = psycopg.OperationalError("lost")
        list(self._exit_gen(type(raise_), raise_, None))
        raise raise_


def test_a_failed_rollback_prints_nothing(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], caplog: pytest.LogCaptureFixture) -> None:
    class Gone:
        def transaction(self) -> BrokenRollback:
            return BrokenRollback()

    logger = logging.getLogger("psycopg")
    before = logger.level
    monkeypatch.setattr(job, "connect", lambda _: contextlib.nullcontext(Gone()))
    start(monkeypatch, SEC_CONTACT=CONTACT, INGEST_DATABASE_URL=ADDRESS)
    try:
        with pytest.raises(psycopg.OperationalError), Gone().transaction():
            pass
        assert "db.invented.example" in caplog.text  # without the setting psycopg does say it
        caplog.clear()
        assert job.main() == 1
    finally:
        logger.setLevel(before)
    said = capsys.readouterr()
    assert caplog.records == [] and said.err == "" and said.out == "companies: stopped by a fault of this code or of the database (OperationalError)\n"


# ── the record ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_new_name_is_a_new_row_and_an_old_ticker_is_replaced(world: World) -> None:
    world.run()
    world.sec.answers[sec.submissions(11)] = record("Renamed", tickers=("bad ticker", "NEW"))
    world.run(refresh=True)
    world.run(refresh=True)
    assert [(row["name"], row["ticker"]) for row in world.db.tables["company_details"]] == [("Invented Company", "INV"), ("Renamed", "NEW")]


@pytest.mark.parametrize("text, month", [("1231", 12), ("0630", 6), ("0926", 9), ("0103", 12), ("0201", 1), ("1307", None), ("", None), (None, None), (930, None)])
def test_the_month_a_year_ends_in(text: Any, month: int | None) -> None:
    assert sec.record_of(record(fiscalYearEnd=text)).year_end_month == month


def test_without_the_year_end_in_the_record_the_annual_reports_say_it(world: World) -> None:
    world.sec.company(11, fiscalYearEnd=None)
    world.sec.company(12, "BNK", sic="6021", fiscalYearEnd=None)
    world.db.ask("BNK")
    world.run()
    assert world.db.tables["company_details"][0]["year_end_month"] == 12 and world.db.ends()[1] == ("failed", job.NO_YEAR_END)


def test_a_name_is_plain_text() -> None:
    assert sec.record_of(record("A\0 <b>B</b>\n C")).name == "A <b>B</b> C"


# ── the start and the public log ───────────────────────────────────────────────────────────────────────────────────
def test_the_log_holds_words_and_counts_only(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    world.sec.company(12, "TWO", facts=TWICE)
    world.db.ask("TWO", "NOPE")
    world.run()
    assert capsys.readouterr().out.splitlines() == ["companies: asked for 3, given by hand 0, to be read again 0", "companies: failed: 1", "companies: stored: 1",
                                                    "companies: unknown ticker: 1", "companies: figures by segment not read: 1"]


def start(monkeypatch: pytest.MonkeyPatch, **settings: str) -> None:
    for name in ("SEC_CONTACT", "INGEST_DATABASE_URL", "COMPANIES_REFRESH", "GITHUB_EVENT_PATH"):
        monkeypatch.setenv(name, settings.get(name, ""))
    monkeypatch.setattr(job.peers, "refresh", lambda db, reader, today: None)  # tests/test_companies_peers.py
    monkeypatch.setattr(job.listings, "records", lambda db, reader: None)  # tests/test_companies_kind.py


ADDRESS = "postgresql://invented:hidden@db.invented.example/x"  # gitleaks:allow — made up for these tests, no real address or password


def test_nothing_starts_without_its_settings(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    def no(_: str) -> None:
        raise AssertionError("the database was asked")

    monkeypatch.setattr(job, "connect", no)
    for settings, missing in (({"INGEST_DATABASE_URL": ADDRESS}, "SEC_CONTACT is empty"), ({"SEC_CONTACT": CONTACT}, "INGEST_DATABASE_URL is not set")):
        start(monkeypatch, **settings)
        assert job.main() == 1 and capsys.readouterr().out == f"companies: stopped, nothing was read: {missing}\n"


def test_a_database_that_does_not_answer_is_said_without_its_address(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    def fails(url: str) -> None:
        raise OSError(f"no answer from {url}")

    monkeypatch.setattr(job, "connect", fails)
    start(monkeypatch, SEC_CONTACT=CONTACT, INGEST_DATABASE_URL=ADDRESS)
    assert job.main() == 1
    said = capsys.readouterr()
    assert said.out == "companies: stopped by a fault of this code or of the database (OSError)\n" and said.err == ""


@pytest.mark.parametrize("ticked, again", [("true", True), ("false", False), ("", False)])
def test_the_input_decides_whether_all_are_read_again(monkeypatch: pytest.MonkeyPatch, ticked: str, again: bool) -> None:
    asked: list[bool] = []
    monkeypatch.setattr(job, "connect", lambda url: contextlib.nullcontext(url))
    monkeypatch.setattr(job.Job, "run", lambda self, refresh, hand=(): asked.append(refresh) or 0)
    start(monkeypatch, SEC_CONTACT=CONTACT, INGEST_DATABASE_URL=ADDRESS, COMPANIES_REFRESH=ticked)
    assert job.main() == 0 and asked == [again]


# ── where it is (the owner's order of 2026-12-30: the country, with the flag) ──
@pytest.mark.parametrize("code, words, country", [
    ("WA", "WA", "US"), ("DE", None, "US"), ("L2", "Ireland", "IE"), ("A6", "Ontario, Canada", "CA"), ("X0", "United Kingdom", "GB"),
    ("L2", "Israel", None), ("L2", None, None), ("Q9", "Atlantis", None), ("", "", None), (None, None, None), (["WA"], "WA", None), ("wa", "WA", None)])
def test_a_country_is_named_only_when_the_record_is_plain(code: object, words: object, country: str | None) -> None:
    assert sec.country_of(code, words) == country


@pytest.mark.parametrize("addresses", [None, [], "x", {"business": None}, {"business": ["WA"]}, {"mailing": {"stateOrCountry": "WA"}}])
def test_a_record_without_a_business_address_names_no_country(addresses: object) -> None:
    assert sec.record_of(record(addresses=addresses)).business_country is None


def test_both_countries_are_stored_and_a_company_that_was_there_gets_them_with_the_next_reading(world: World) -> None:
    assert world.run() == 0
    where = {"addresses": {"business": {"stateOrCountry": "L2", "stateOrCountryDescription": "Ireland"}}, "stateOfIncorporation": "D0", "stateOfIncorporationDescription": "Bermuda"}
    world.sec.answers[sec.submissions(11)] = record(**where)
    assert world.run(refresh=True) == 0 and world.run(refresh=True) == 0
    assert [(row["business_country"], row["registered_country"]) for row in world.db.tables["company_details"]] == [(None, None), ("IE", "BM")]
