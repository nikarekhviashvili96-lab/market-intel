"""PLAN-0017, the owner's yes of 2026-12-30: the job reads revenue and the profit line by segment out of the annual reports' own data files
and stores them in the column `segment`, with their measures. An INVENTED company, SEC and files; the database is kept in memory."""

from __future__ import annotations

import socket
from decimal import Decimal
from typing import Any

import pytest

from ingest.companies import job, sec, segments
from tests.companies_made_up import MILLION
from tests.test_companies_job import FY, World
from tests.test_companies_segments import CORPORATE, ITEM, SEG, fact, file

NEWEST, BEFORE = "0000000001-26-000001", "0000000001-25-000001"  # the two annual reports of tests/companies_stand_ins.py
FILINGS = {"recent": {"form": ["10-Q", "10-K", "10-K"], "filingDate": ["2026-05-01", "2026-02-01", "2025-02-01"],
                      "accessionNumber": ["0000000001-26-000002", NEWEST, BEFORE], "primaryDocument": ["q.htm", "inv-2025.htm", "inv-2024.htm"]}}
CLOUD, DEVICES = (SEG, "inv:CloudMember"), (SEG, "inv:DevicesSegmentMember")
Y2025, Y2024, Y2023 = ("2025-01-01", "2025-12-31"), ("2024-01-01", "2024-12-31"), ("2023-01-01", "2023-12-31")
INCOME = "us-gaap:OperatingIncomeLoss"
OUTSIDE = "Not in a segment: Corporate Non Segment"


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


@pytest.fixture()
def world() -> World:
    found = World()
    found.sec.company(11)
    found.db.ask("INV")
    return found


def year(period: tuple[str, str], revenue: tuple[int, int, int], income: tuple[int, int, int, int], cik: int = 11) -> list[str]:
    """The company, Cloud and Devices; for the operating income the corporate part too. In millions, as the collected figures."""
    def money(value: int, *members: tuple[str, str], tag: str = "us-gaap:Revenues") -> str:
        return fact(value * 10**6, *members, tag=tag, period=period, cik=cik)

    return [money(revenue[0]), money(revenue[1], CLOUD), money(revenue[2], DEVICES), money(income[0], tag=INCOME), money(income[1], CLOUD, tag=INCOME),
            money(income[2], DEVICES, tag=INCOME), money(income[3], (ITEM, CORPORATE), tag=INCOME)]


LAST = year(Y2025, (1000, 600, 400), (200, 150, 80, -30))  # the company's totals are those of tests/companies_made_up.py
EARLIER = year(Y2024, (800, 500, 300), (160, 120, 60, -20))
OLDEST = year(Y2023, (700, 450, 250), (140, 100, 55, -15))  # a year the collected figures of this company do not hold


def address(number: str, name: str, cik: int = 11) -> str:
    return sec.report_file(cik, number, name)


def with_files(world: World, newest: Any = None, before: Any = None) -> World:
    world.sec.company(11, filings=FILINGS)
    world.sec.answers[address(NEWEST, "inv-2025_htm.xml")] = file(*LAST, *EARLIER) if newest is None else newest
    world.sec.answers[address(BEFORE, "inv-2024_htm.xml")] = file(*EARLIER, *OLDEST) if before is None else before
    return world


def by_segment(world: World, line: str | None = None) -> dict[tuple[str, str, int], Decimal]:
    return {(row["line_id"], row["segment"], row["period_end"].year): row["value"] / MILLION for row in world.db.tables["figures"]
            if row["segment"] is not None and line in (None, row["line_id"])}


def measured(world: World, name: str) -> dict[tuple[str, int], Decimal]:
    return {(row["segment"], row["fiscal_year"]): row["value"] for row in world.db.tables["measures"] if row["measure_id"] == name and row["segment"] is not None}


# ── what is stored ─────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_segments_of_every_year_that_adds_up_are_stored_under_the_report_they_were_read_from(world: World) -> None:
    assert with_files(world).run() == 0 and world.db.ends() == [("stored", None)]
    assert by_segment(world) == {
        ("revenue", "Cloud", 2025): 600, ("revenue", "Devices", 2025): 400, ("revenue", "Cloud", 2024): 500, ("revenue", "Devices", 2024): 300,
        ("operating_income", "Cloud", 2025): 150, ("operating_income", "Devices", 2025): 80, ("operating_income", OUTSIDE, 2025): -30,
        ("operating_income", "Cloud", 2024): 120, ("operating_income", "Devices", 2024): 60, ("operating_income", OUTSIDE, 2024): -20}
    documents = {row["id"]: row["source_id"] for row in world.db.tables["documents"]}
    rows = [row for row in world.db.tables["figures"] if row["segment"] is not None]
    assert {documents[row["document_id"]] for row in rows} == {NEWEST}  # a year stands as the newest report gives it; 2023 is in no collected figure
    assert all((row["way"], row["kind"], row["unit"], row["currency"], row["note"]) == ("sec", "structured", "money", "USD", None) for row in rows)
    assert {row["place"] for row in rows if row["segment"] == "Cloud"} == {"us-gaap:Revenues [own:CloudMember]", f"{INCOME} [own:CloudMember]"}
    assert world.sec.asked[-2:] == [address(NEWEST, "inv-2025_htm.xml"), address(BEFORE, "inv-2024_htm.xml")]


def test_each_segment_gets_its_revenue_growth_operating_income_and_margin_and_a_row_outside_only_its_amounts(world: World) -> None:
    with_files(world).run()
    assert measured(world, "revenue_shown") == {("Cloud", 2025): 600 * MILLION, ("Devices", 2025): 400 * MILLION, ("Cloud", 2024): 500 * MILLION,
                                                ("Devices", 2024): 300 * MILLION}
    growth = measured(world, "revenue_growth")
    assert set(growth) == {("Cloud", 2025), ("Devices", 2025)} and growth["Cloud", 2025] == Decimal("0.2")  # 2024 has no year before it
    assert abs(growth["Devices", 2025] - Decimal(1) / 3) < Decimal("1e-20")
    assert measured(world, "operating_income_shown")["Cloud", 2025] == 150 * MILLION and measured(world, "operating_margin")["Cloud", 2025] == Decimal("0.25")
    assert not [key for name in job.SEGMENT_MEASURES for key in measured(world, name) if key[0].startswith(segments.OUTSIDE)]
    rows = [row for row in world.db.tables["measures"] if row["segment"] is not None]
    assert {row["measure_id"] for row in rows} == set(job.SEGMENT_MEASURES) and {row["basis"] for row in rows} == {FY}
    assert all(row["value"] is not None and row["reason"] is None for row in rows)
    named = {row["measure_id"] for row in world.db.tables["measure_figures"]}
    assert all(row["number"] in named for row in rows)  # each rests on the stored figures it was worked out from


def test_the_companys_own_measures_and_checks_are_what_they_are_without_segments(world: World) -> None:
    def own(of: World) -> list[tuple[Any, ...]]:
        return sorted((row["measure_id"], row["basis"], row["fiscal_year"], row["value"], row["reason"], row["fingerprint"])
                      for row in of.db.tables["measures"] if row["segment"] is None)

    plain = World()
    plain.sec.company(11)
    plain.db.ask("INV")
    plain.run()
    with_files(world).run()
    assert own(world) == own(plain) and len(world.db.tables["checks"]) == len(plain.db.tables["checks"])
    assert world.db.count("figures", "measures", "measure_figures") == plain.db.count("figures", "measures", "measure_figures")


def test_a_second_reading_asks_for_no_file_and_stores_nothing_again(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    with_files(world).run()
    before = world.db.count("readings")
    capsys.readouterr()
    assert world.run(refresh=True) == 0 and not [asked for asked in world.sec.asked if "/Archives/" in asked]
    assert world.db.count("readings") == before and world.db.ends()[-1] == ("stored", None)  # and the stored segments are no "other figures" of the SEC
    assert "companies: figures by segment already stored for the newest annual report: 1" in capsys.readouterr().out


def test_a_new_annual_report_is_read_with_the_two_before_it(world: World) -> None:
    with_files(world).run()
    newer, moved = "0000000001-27-000001", {"recent": {name: [*values[:1], values[1], *values[1:]] for name, values in FILINGS["recent"].items()}}
    moved["recent"]["accessionNumber"][1], moved["recent"]["filingDate"][1], moved["recent"]["primaryDocument"][1] = newer, "2026-05-20", "inv-new.htm"
    world.sec.company(11, filings=moved)
    world.run(refresh=True)
    assert [asked.rsplit("/", 1)[1] for asked in world.sec.asked if "/Archives/" in asked][:1] == ["inv-new_htm.xml"]


# ── what is not stored ─────────────────────────────────────────────────────────────────────────────────────────────
def test_a_year_that_does_not_add_up_is_not_stored_and_the_other_line_is(world: World) -> None:
    short = [*year(Y2025, (1000, 600, 400), (200, 150, 80, -20)), *EARLIER]  # 150 + 80 - 20 is not 200
    with_files(world, newest=file(*short)).run()
    assert {key[2] for key in by_segment(world, "operating_income")} == {2024} and {key[2] for key in by_segment(world, "revenue")} == {2025, 2024}
    assert ("Cloud", 2025) not in measured(world, "operating_margin") and ("Cloud", 2025) in measured(world, "revenue_shown")


def test_a_file_whose_total_is_not_the_companys_collected_figure_gives_no_row_of_that_line_and_year(world: World) -> None:
    other = [*year(Y2025, (990, 600, 390), (200, 150, 80, -30)), *EARLIER]  # adds up, but to another revenue than the SEC's collected 1,000
    with_files(world, newest=file(*other)).run()
    assert {key[2] for key in by_segment(world, "revenue")} == {2024} and {key[2] for key in by_segment(world, "operating_income")} == {2025, 2024}


def test_a_year_exact_only_to_the_rounding_the_file_states_says_so_on_each_of_its_rows(world: World) -> None:
    def to_the_million(value: int, *members: tuple[str, str]) -> str:
        return fact(value * 10**6, *members, period=Y2025, cik=11, more='decimals="-6"')

    rounded = [to_the_million(1000), to_the_million(600, CLOUD), to_the_million(401, DEVICES), *LAST[3:], *EARLIER]
    with_files(world, newest=file(*rounded)).run()
    notes = {(row["line_id"], row["period_end"].year): row["note"] for row in world.db.tables["figures"] if row["segment"] is not None}
    assert notes == {("revenue", 2025): "exact to the rounding the file states", ("revenue", 2024): None, ("operating_income", 2025): None,
                     ("operating_income", 2024): None}


def test_amounts_in_another_currency_than_the_companys_figures_are_not_stored(world: World) -> None:
    def euro(body: bytes) -> bytes:
        assert body.count(b'<unit id="usd"><measure>iso4217:USD') == 1
        return body.replace(b'<unit id="usd"><measure>iso4217:USD', b'<unit id="usd"><measure>iso4217:EUR')

    assert with_files(world, newest=euro(file(*LAST, *EARLIER)), before=euro(file(*EARLIER, *OLDEST))).run() == 0 and not by_segment(world)
    assert world.db.ends() == [("stored", None)]


def test_a_row_by_segment_that_is_there_stays_and_costs_the_company_nothing(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    given: list[Any] = []
    real = job.Job.segments

    def again(self: job.Job, *of: Any, **how: Any) -> Any:
        given.append(real(self, *of, **how) or given[0])  # the second reading is handed the rows of the first, as if they had been read anew
        return given[-1]

    monkeypatch.setattr(job.Job, "segments", again)
    with_files(world).run()
    before = world.db.count("readings")
    assert world.run(refresh=True) == 0 and world.db.ends()[-1] == ("stored", None) and given[1] == given[0] != []
    assert world.db.count("readings") == before


def test_the_fingerprint_of_a_result_of_the_company_itself_holds_no_segment(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[dict[str, Any]] = []
    real = job.fingerprint

    def recorded(*of: Any) -> str:
        seen.extend(one for one in of if isinstance(one, dict) and "measure_id" in one)
        return real(*of)

    monkeypatch.setattr(job, "fingerprint", recorded)
    with_files(world).run()
    assert {bool(row.get("segment")) for row in seen} == {True, False} and all(row["segment"] for row in seen if "segment" in row)


def test_another_measure_is_stored_under_its_own_line_and_never_as_operating_income(world: World) -> None:
    def gross(period: tuple[str, str], whole: int, one: int, two: int) -> list[str]:
        return [fact(value * 10**6, *members, tag="us-gaap:GrossProfit", period=period, cik=11) for value, members in ((whole, ()), (one, (CLOUD,)), (two, (DEVICES,)))]

    rows = [*LAST[:3], *gross(Y2025, 400, 300, 100), *EARLIER[:3], *gross(Y2024, 300, 200, 100)]
    with_files(world, newest=file(*rows), before=file(*EARLIER[:3], *gross(Y2024, 300, 200, 100))).run()
    assert by_segment(world, "gross_profit")["gross_profit", "Cloud", 2025] == 300 and not by_segment(world, "operating_income")
    assert not measured(world, "operating_margin") and not measured(world, "operating_income_shown") and measured(world, "revenue_shown")


# ── a failure in the segments never costs the company its other figures ────────────────────────────────────────────
ENTITY = b'<?xml version="1.0"?><!DOCTYPE xbrl [<!ENTITY a "9">]><xbrl xmlns="http://www.xbrl.org/2003/instance">&a;</xbrl>'


@pytest.mark.parametrize("newest", [b"<html/>", ENTITY, 404, file(*year(Y2025, (1000, 600, 400), (200, 150, 80, -30), cik=22)), file(fact("planted"))],
                         ids=["no XBRL", "a document type", "not there", "another company's", "no number"])
def test_a_file_that_cannot_be_used_leaves_the_company_stored_whole_without_segments(world: World, newest: Any, capsys: pytest.CaptureFixture[str]) -> None:
    plain = World()
    plain.sec.company(11)
    plain.db.ask("INV")
    plain.run()
    capsys.readouterr()
    assert with_files(world, newest=newest).run() == 0 and world.db.ends() == [("stored", None)] and not by_segment(world)
    assert world.db.count() == plain.db.count()
    out = capsys.readouterr().out
    assert "companies: figures by segment not read: 1" in out and "Cloud" not in out and "planted" not in out and "inv-" not in out


def test_a_refusal_at_a_report_file_leaves_this_company_stored_and_ends_the_asking_for_the_next(world: World) -> None:
    with_files(world, newest=403)
    world.sec.company(12, "TWO")
    world.db.ask("TWO")
    assert world.run() == 0 and [end for end, _ in world.db.ends()] == ["stored", "could not be refreshed"] and not by_segment(world)
    assert world.sec.asked[-1] == address(NEWEST, "inv-2025_htm.xml")  # nothing is asked after a refusal


def test_the_files_of_one_start_have_a_size_together_and_past_it_no_further_one_is_asked_for(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(job, "MAX_SEGMENT_BYTES", 1)
    assert with_files(world).run() == 0 and world.db.ends() == [("stored", None)] and not by_segment(world)
    assert [asked.rsplit("/", 1)[1] for asked in world.sec.asked if "/Archives/" in asked] == ["inv-2025_htm.xml"]
    monkeypatch.setattr(job, "MAX_SEGMENT_BYTES", len(file(*LAST, *EARLIER)) + 1)  # the limit is of the files together, not of the count of them
    assert world.run(refresh=True) == 0 and by_segment(world)


def test_a_fault_of_the_code_in_the_segments_is_counted_and_the_company_is_stored_all_the_same(world: World, monkeypatch: pytest.MonkeyPatch,
                                                                                               capsys: pytest.CaptureFixture[str]) -> None:
    def broken(*_: Any) -> None:
        raise LookupError("Cloud and INV stand in this text")

    monkeypatch.setattr(segments, "series", broken)
    assert with_files(world).run() == 1 and world.db.ends() == [("stored", None)] and not by_segment(world)
    out = capsys.readouterr().out
    assert "companies: a fault of this code or of the database (LookupError): 1" in out and "Cloud" not in out


def test_a_name_from_the_folders_list_is_asked_for_only_in_the_form_the_reader_allows(world: World) -> None:
    listing = {"directory": {"item": [{"name": "../../other_htm.xml", "size": "9"}]}}
    with_files(world, newest=404).sec.answers[address(NEWEST, "index.json")] = listing
    assert world.run() == 0 and world.db.ends() == [("stored", None)] and not by_segment(world)
    assert world.sec.asked[-1] == address(NEWEST, "index.json")  # the name is no address this reader may ask, so nothing more was asked


def test_a_record_that_names_no_annual_report_asks_for_no_file(world: World) -> None:
    assert world.run() == 0 and not [asked for asked in world.sec.asked if "/Archives/" in asked] and world.db.ends() == [("stored", None)]


# ── the names ──────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_rows_name_is_the_files_name_in_plain_words() -> None:
    assert segments.plain("own:WalmartInternationalSegmentMember") == "Walmart International" and segments.plain("own:SamsClubUSMember") == "Sams Club US"
    assert segments.plain("us-gaap:OtherIncome") == "Other Income" and segments.plain("own:Member") == "Member" and segments.plain("us-gaap:CorporateNonSegmentMember") == "Corporate Non Segment" and len(segments.plain("own:" + "Ab" * 300)) == 200


def test_two_rows_that_would_carry_one_name_leave_their_year_out() -> None:
    twins = [fact(100), fact(60, (SEG, "inv:CloudMember")), fact(40, (SEG, "inv:CloudSegmentMember"))]
    joined = segments.series([segments.by_name(segments.read(file(*twins), 11, None))])
    assert joined.years["revenue"][0].shown and segments.kept(joined) == []


# ── a later reading: the segments cut anew, restated, or not readable (review of 2026-12-30, H1) ───────────────────
ONLY_BEFORE = {"recent": {name: values[2:] for name, values in FILINGS["recent"].items()}}
RECUT = year(Y2025, (1000, 700, 300), (200, 150, 80, -30))  # the new cut: Cloud 700 where the old cut would have had 600


def a_year_ago(world: World) -> World:
    """The company as it was read when its record named the report of 2024 only: 2024 stored in the old cut, Cloud 500 and Devices 300."""
    world.sec.company(11, filings=ONLY_BEFORE)
    world.sec.answers[address(BEFORE, "inv-2024_htm.xml")] = file(*EARLIER, *OLDEST)
    assert world.run() == 0 and current(world, "revenue_shown") == {("Cloud", 2024): 500 * MILLION, ("Devices", 2024): 300 * MILLION}
    world.sec.company(11, filings=FILINGS)
    return world


def current(world: World, name: str) -> dict[tuple[str, int], Decimal]:
    """What stands by segment: of each segment and year the newest result, when it has a value (so reads the page)."""
    last = {(row["segment"], row["fiscal_year"]): row for row in world.db.tables["measures"] if row["measure_id"] == name and row["segment"] is not None}
    return {key: row["value"] for key, row in last.items() if row["value"] is not None}


def by_segment_rows(world: World) -> list[dict[str, Any]]:
    return [row for row in world.db.tables["measures"] if row["segment"] is not None]


def test_segments_cut_anew_never_give_a_growth_across_the_two_cuts_and_the_old_cuts_years_stand_no_more(world: World) -> None:
    a_year_ago(world).sec.answers[address(NEWEST, "inv-2025_htm.xml")] = file(*RECUT)
    assert world.run(refresh=True) == 0 and world.db.ends()[-1] == ("stored", None)
    assert current(world, "revenue_shown") == {("Cloud", 2025): 700 * MILLION, ("Devices", 2025): 300 * MILLION}
    assert current(world, "revenue_growth") == {}  # not 700 over the old cut's 500
    assert {key[1] for name in job.SEGMENT_MEASURES for key in current(world, name)} == {2025}
    assert ("revenue", "Cloud", 2024) in by_segment(world)  # the figure of the old cut is kept, as every figure is
    [gone] = [row for row in by_segment_rows(world) if (row["measure_id"], row["segment"], row["fiscal_year"], row["value"]) == ("revenue_shown", "Cloud", 2024, None)]
    assert (gone["reason"], gone["detail"]) == ("segments not available in structured data", job.NOT_NOW + "; comparable from 2025-01-01")
    count = len(by_segment_rows(world))
    assert world.run(refresh=True) == 0 and len(by_segment_rows(world)) == count  # and it is said once


def test_a_segment_that_only_the_old_cut_has_stands_no_more(world: World) -> None:
    phones = [one.replace("inv:DevicesSegmentMember", "inv:PhonesMember") for one in RECUT]
    a_year_ago(world).sec.answers[address(NEWEST, "inv-2025_htm.xml")] = file(*phones)
    world.run(refresh=True)
    assert set(current(world, "revenue_shown")) == {("Cloud", 2025), ("Phones", 2025)} and not [key for key in current(world, "operating_margin") if key[0] == "Devices"]


def test_a_restated_year_stands_as_the_newest_report_gives_it_and_the_growth_is_worked_out_on_it(world: World) -> None:
    restated = year(Y2024, (800, 600, 200), (160, 120, 60, -20))
    a_year_ago(world).sec.answers[address(NEWEST, "inv-2025_htm.xml")] = file(*RECUT, *restated)
    world.run(refresh=True)
    assert current(world, "revenue_shown") == {("Cloud", 2025): 700 * MILLION, ("Devices", 2025): 300 * MILLION, ("Cloud", 2024): 600 * MILLION,
                                               ("Devices", 2024): 200 * MILLION}
    growth = current(world, "revenue_growth")
    assert set(growth) == {("Cloud", 2025), ("Devices", 2025)} and abs(growth["Cloud", 2025] - Decimal(1) / 6) < Decimal("1e-20") and growth["Devices", 2025] == Decimal("0.5")
    assert sorted(row["value"] / MILLION for row in world.db.tables["figures"] if (row["line_id"], row["segment"], row["period_end"].year) == (
        "revenue", "Cloud", 2024)) == [500, 600]  # both figures are kept, each under its report
    assert not [row for row in by_segment_rows(world) if row["restated"]]  # and the result stands on the newest report's alone


@pytest.mark.parametrize("newest", [404, b"<html/>"], ids=["not there", "no XBRL"])
def test_when_the_newest_report_cannot_be_read_nothing_that_stands_by_segment_changes(world: World, newest: Any) -> None:
    a_year_ago(world).sec.answers[address(NEWEST, "inv-2025_htm.xml")] = newest
    count = len(by_segment_rows(world))
    assert world.run(refresh=True) == 0 and world.db.ends()[-1] == ("stored", None) and len(by_segment_rows(world)) == count
    assert current(world, "revenue_shown") == {("Cloud", 2024): 500 * MILLION, ("Devices", 2024): 300 * MILLION}


def test_a_growth_that_stood_and_has_no_year_before_it_in_the_new_series_stands_no_more(world: World) -> None:
    with_files(world).run()
    assert ("Cloud", 2025) in current(world, "revenue_growth")
    world.db.tables["figures"] = [row for row in world.db.tables["figures"] if not row["segment"]]  # so that the files are asked for again
    world.sec.answers[address(NEWEST, "inv-2025_htm.xml")] = file(*RECUT)
    world.sec.answers[address(BEFORE, "inv-2024_htm.xml")] = file(*OLDEST)
    world.run(refresh=True)
    assert current(world, "revenue_growth") == {} and set(current(world, "revenue_shown")) == {("Cloud", 2025), ("Devices", 2025)}


def test_a_series_of_which_nothing_can_be_stored_ends_what_stood_and_says_so_once(world: World) -> None:
    other = year(Y2025, (990, 600, 390), (190, 150, 70, -30))  # adds up, but to other totals than the SEC's collected figures: no row is stored
    a_year_ago(world).sec.answers[address(NEWEST, "inv-2025_htm.xml")] = file(*other)
    assert world.run(refresh=True) == 0 and not [key for name in job.SEGMENT_MEASURES for key in current(world, name)]
    assert {row["detail"] for row in by_segment_rows(world) if row["value"] is None} == {job.NOT_NOW}
    count = len(by_segment_rows(world))
    assert world.run(refresh=True) == 0 and len(by_segment_rows(world)) == count
    assert [asked.rsplit("/", 1)[1] for asked in world.sec.asked if "/Archives/" in asked] == ["inv-2025_htm.xml", "inv-2024_htm.xml"]  # read again, said once
