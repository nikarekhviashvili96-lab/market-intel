"""PLAN-0017, the daily check (the owner's order of 2026-12-31, D-758 A6): once a day the SEC is asked for each company on the list whether it
has a new report, and only those are read. With an INVENTED SEC and a database in memory; the real database: tests/db/test_companies_daily.py."""

from __future__ import annotations

import contextlib
import datetime as dt
import logging
import re
import socket
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import daily, job, sec
from ingest.companies.daily import NEW_READ, NOT_THERE, NOTHING_NEW, Report, unread
from tests.companies_made_up import REGISTRY, Y2025, day
from tests.companies_stand_ins import CONTACT, IN_FIGURES, NAMES, NOW, QUARTER, Memory, Sec, filed, filings, put
from tests.test_companies_migration import statements

Q2 = ("10-Q", "2026-07-30", "0000000001-26-000003")
AMENDED = ("10-K/A", "2026-05-15", "0000000001-26-000004")
STORED = "stored"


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


def with_second_quarter() -> dict[str, Any]:
    facts = filings()
    later = (Q2[2], Q2[1], Q2[0])
    put(facts, {**QUARTER, "weighted_shares": 10}, "2026-04-01", "2026-06-30", *later)
    put(facts, {"total_assets": 1700, "shares_outstanding": 10}, "", "2026-06-30", *later)
    return facts


class World:
    """INV, TWO and THREE are on the list and read; every report of them is stored."""

    def __init__(self) -> None:
        self.sec, self.db, self.now = Sec(), Memory(), NOW
        for cik, ticker in ((11, "INV"), (12, "TWO"), (13, "THREE")):
            self.sec.company(cik, ticker, **filed(*IN_FIGURES))
            self.db.ask(ticker)
        assert self.job().run(False) == 0
        self.now += dt.timedelta(days=65)  # 5 August 2026
        self.before = self.db.count()

    def job(self) -> job.Job:
        self.sec.asked.clear()
        return job.Job(self.db, self.sec.reader(), REGISTRY, NAMES, lambda: self.now)

    def check(self) -> int:
        return self.job().daily()

    def added(self) -> dict[str, int]:
        return {name: count - self.before[name] for name, count in self.db.count().items() if count != self.before[name]}

    def checks(self, cik: int = 11) -> list[dict[str, Any]]:
        return [row for row in self.db.tables["report_checks"] if row["company_id"] == self.db.company_of(cik)]


@pytest.fixture()
def world() -> World:
    return World()


RECORDS = [sec.submissions(cik) for cik in (11, 12, 13)]


def test_with_nothing_new_one_thing_is_asked_of_each_and_only_the_check_is_written(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    capsys.readouterr()
    assert world.check() == 0 and world.sec.asked == RECORDS
    assert world.added() == {"report_checks": 3}
    [row] = world.checks()
    assert (row["outcome"], row["newest_form"], row["newest_filed"], row["waiting_id"], row["read_ids"]) == (NOTHING_NEW, "10-Q", day("2026-05-01"), None, [])
    assert capsys.readouterr().out.splitlines() == ["companies: to be checked 3", "companies: checked: 3"]


def test_a_new_quarterly_report_is_read_and_only_that_company(world: World) -> None:
    world.sec.company(12, "TWO", facts=with_second_quarter(), **filed(*IN_FIGURES, Q2))
    old = {name: list(rows) for name, rows in world.db.tables.items()}
    assert world.check() == 0
    assert [address for address in world.sec.asked if "companyfacts" in address] == [sec.company_facts(12)] and world.sec.asked.count(RECORDS[1]) == 1
    assert [row["source_id"] for row in world.db.tables["documents"][world.before["documents"]:]] == [Q2[2]]
    assert all(world.db.tables[name][:len(rows)] == rows for name, rows in old.items())  # nothing old changed or left
    assert world.db.tables["readings"][-1]["outcome"] == STORED and world.added()["readings"] == 1
    [row] = world.checks(12)
    assert (row["outcome"], row["newest_id"], row["read_ids"], row["waiting_id"]) == (NEW_READ, Q2[2], [Q2[2]], None)
    assert [row["outcome"] for row in (*world.checks(11), *world.checks(13))] == [NOTHING_NEW] * 2


def test_an_amendment_is_a_new_report_even_when_a_later_quarterly_one_is_stored(world: World) -> None:
    facts = filings()
    put(facts, {**Y2025, "revenue": 1010}, "2025-01-01", "2025-12-31", AMENDED[2], "2026-04-15", "10-K/A")
    world.sec.company(11, facts=facts, **filed(*IN_FIGURES, (AMENDED[0], "2026-04-15", AMENDED[2])))  # before the 10-Q of 1 May
    assert world.check() == 0
    assert [row["source_id"] for row in world.db.tables["documents"] if row["is_amendment"]] == [AMENDED[2]] and world.checks()[0]["outcome"] == NEW_READ


def test_a_report_whose_figures_are_not_there_waits_and_is_read_when_they_are(world: World) -> None:
    world.sec.company(11, facts=filings(), **filed(*IN_FIGURES, Q2))
    for times in (1, 2):
        assert world.check() == 0 and world.sec.asked.count(sec.company_facts(11)) == 1
        assert {name: count for name, count in world.added().items()} == {"report_checks": 3 * times}
        row = world.checks()[-1]
        assert (row["outcome"], row["waiting_id"], row["waiting_form"], row["waiting_filed"], row["read_ids"]) == (NOT_THERE, Q2[2], "10-Q", day(Q2[1]), [])
        world.now += dt.timedelta(days=1)
    world.sec.company(11, facts=with_second_quarter(), **filed(*IN_FIGURES, Q2))
    assert world.check() == 0 and world.checks()[-1]["outcome"] == NEW_READ and world.checks()[-1]["waiting_id"] is None
    assert world.check() == 0 and world.checks()[-1]["outcome"] == NOTHING_NEW


def test_a_report_that_is_there_is_read_while_another_still_waits(world: World) -> None:
    world.sec.company(11, facts=with_second_quarter(), **filed(*IN_FIGURES, AMENDED, Q2))
    assert world.check() == 0
    row = world.checks()[-1]
    assert (row["outcome"], row["newest_id"], row["read_ids"], row["waiting_id"]) == (NEW_READ, Q2[2], [Q2[2]], AMENDED[2])
    assert world.check() == 0 and world.checks()[-1]["outcome"] == NOT_THERE  # and it is asked for again


def test_a_new_report_without_a_figure_of_ours_is_read_once(world: World) -> None:
    facts = filings()
    facts["facts"].setdefault("dei", {})["EntityPublicFloat"] = {"units": {"USD": [
        {"end": "2025-06-30", "val": 5, "accn": AMENDED[2], "form": AMENDED[0], "filed": AMENDED[1]}]}}
    world.sec.company(11, facts=facts, **filed(*IN_FIGURES, AMENDED))
    assert world.check() == 0 and world.checks()[-1]["read_ids"] == [AMENDED[2]] and "documents" not in world.added()
    assert world.check() == 0 and world.checks()[-1]["outcome"] == NOTHING_NEW and sec.company_facts(11) not in world.sec.asked


@pytest.mark.parametrize("record", [404, b"{", {"cik": 12, "name": "Invented", "filings": {"recent": {"form": ["10-Q"]}}}, {"cik": 99, "name": "Other", **filed(*IN_FIGURES)},
                                    {"cik": 12, "name": "Invented", **filed()}, {"cik": 12, "name": "Invented", **filed(("10-Q", "soon", "0000000001-26-000003"))},
                                    {"cik": 12, "name": "Invented", **filed(("10-Q", "2026-07-30", "3"))}], ids=str)
def test_a_company_whose_record_cannot_be_used_keeps_its_day_and_the_next_is_checked(world: World, record: Any, capsys: pytest.CaptureFixture[str]) -> None:
    capsys.readouterr()
    world.sec.answers[sec.submissions(12)] = record
    assert world.check() == 0 and world.added() == {"report_checks": 2} and not world.checks(12) and len(world.checks(13)) == 1
    assert capsys.readouterr().out.splitlines()[1:] == ["companies: checked: 2", "companies: could not be checked: 1"]


def test_a_reading_that_fails_keeps_the_day_says_so_and_is_tried_again(world: World) -> None:
    world.sec.company(12, "TWO", facts=with_second_quarter(), **{**filed(*IN_FIGURES, Q2), "sic": ""})
    for times in (1, 2):
        assert world.check() == 0 and not world.checks(12) and len(world.checks(13)) == times
        assert world.db.ends()[-1] == ("failed", job.NO_INDUSTRY) and world.added()["readings"] == times


def test_a_fault_of_ours_ends_one_companys_turn_and_the_run_is_red(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    capsys.readouterr()
    read = world.db.reports_read

    def breaks(company: Any) -> set[str]:
        if company == world.db.company_of(12):
            raise RuntimeError("TWO and 1000 stand in this text")
        return read(company)

    monkeypatch.setattr(world.db, "reports_read", breaks)
    assert world.check() == 1 and world.added() == {"report_checks": 2}
    assert capsys.readouterr().out.splitlines()[1:] == ["companies: checked: 2", "companies: could not be checked: 1",
                                                        "companies: a fault of this code or of the database (RuntimeError): 1"]


def test_a_check_that_cannot_be_stored_takes_its_reading_back(world: World) -> None:
    world.sec.company(11, facts=with_second_quarter(), **filed(*IN_FIGURES, Q2))
    world.db.broken = "report_checks"
    assert world.check() == 1 and world.added() == {"readings": 1} and world.db.ends()[-1] == ("failed", job.OUR_FAULT)


def test_a_refusal_in_the_middle_ends_the_asking_and_those_left_are_the_first_the_next_day(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    capsys.readouterr()
    answer = world.sec.answers[RECORDS[1]]
    world.sec.answers[RECORDS[1]] = 403
    assert world.check() == 0 and world.sec.asked == RECORDS[:2]
    assert world.added() == {"report_checks": 1, "readings": 1} and len(world.checks(11)) == 1  # the others keep their day
    assert world.db.ends()[-1] == ("could not be refreshed", "Nothing new was read: the SEC refused the request (HTTP 403). What was stored before stays.")
    assert world.db.tables["readings"][-1]["company_id"] == world.db.company_of(12)  # it alone has a line; the one that was not asked has none
    assert capsys.readouterr().out.splitlines()[1:] == ["companies: checked: 1", "companies: could not be checked: 2",
                                                        "companies: the SEC was asked nothing more: the SEC refused the request (HTTP 403)"]
    world.sec.answers[RECORDS[1]] = answer
    assert world.check() == 0 and world.sec.asked == [RECORDS[2], RECORDS[0], RECORDS[1]]


def test_a_company_that_fails_every_day_keeps_no_other_from_being_checked(world: World) -> None:
    world.sec.answers[RECORDS[1]] = 503
    for _ in range(4):
        assert world.check() == 0
        world.now += dt.timedelta(days=1)
    assert len(world.checks(11)) == 4 and len(world.checks(13)) == 3 and world.checks(12) == []  # the first day alone cost the third its turn


@pytest.mark.parametrize("why", [403, "size"])
def test_a_new_annual_report_without_its_own_file_is_not_stored_and_is_tried_again(world: World, why: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """Stored without its segments it would count as read, and the new year would stand beside last year's segments."""
    world.sec.company(11, facts=with_second_quarter(), **filed(*IN_FIGURES, Q2))
    stopped = job.sec.Stopped("the SEC refused the request (HTTP 403)") if why == 403 else job.Enough()

    def no_file(*_: object) -> bytes:
        raise stopped

    with monkeypatch.context() as patch:
        patch.setattr(job.Job, "data_file", no_file)
        assert world.check() == 0 and world.checks(11) == [] and world.added().keys() <= {"readings", "report_checks"}
        assert ("could not be refreshed", "Nothing new was read: " + ("the SEC refused the request (HTTP 403)" if why == 403 else
                "the reports' own files of this run have reached their size together") + ". What was stored before stays.") in world.db.ends()
        assert len(world.checks(12)) == (0 if why == 403 else 1)  # a refusal ends the asking, the size does not
    assert world.check() == 0 and [row["outcome"] for row in world.checks(11)] == [NEW_READ]


def test_a_refusal_at_the_figures_ends_the_asking_too(world: World) -> None:
    world.sec.company(11, facts=429, **filed(*IN_FIGURES, Q2))
    assert world.check() == 0 and world.sec.asked == [RECORDS[0], sec.company_facts(11)]
    assert world.added() == {"readings": 1} and world.db.ends()[-1][0] == "could not be refreshed"


def test_twice_on_one_day_reads_nothing_twice(world: World) -> None:
    world.sec.company(11, facts=with_second_quarter(), **filed(*IN_FIGURES, Q2))
    assert world.check() == 0
    once = world.db.count("report_checks")
    assert world.check() == 0 and world.sec.asked == RECORDS and world.db.count("report_checks") == once
    assert [row["outcome"] for row in world.checks()] == [NEW_READ, NOTHING_NEW]


def test_a_company_read_for_a_comparison_only_is_not_checked_until_it_is_on_the_list(world: World) -> None:
    world.db.tables["additions"][1]["for_comparison"] = True
    assert world.check() == 0 and world.sec.asked == [RECORDS[0], RECORDS[2]]
    world.db.tables["list_marks"].append({"company_id": world.db.company_of(12)})
    assert world.check() == 0 and world.sec.asked == [RECORDS[1], RECORDS[0], RECORDS[2]]


def test_a_wish_that_waits_is_left_to_the_other_mode(world: World) -> None:
    world.sec.company(14, "FOUR", **filed(*IN_FIGURES))
    world.db.ask("FOUR")
    assert world.check() == 0 and world.sec.asked == RECORDS


def test_a_bank_has_no_stored_report_and_is_read_once_for_each_new_one(world: World) -> None:
    world.sec.company(14, "BANK", sic="6021", **filed(*IN_FIGURES))
    world.db.ask("BANK")
    world.job().run(False)
    assert world.check() == 0 and world.checks(14)[-1]["outcome"] == NEW_READ and world.checks(14)[-1]["newest_form"] == "10-Q"
    assert world.check() == 0 and world.checks(14)[-1]["outcome"] == NOTHING_NEW


def test_the_log_of_a_day_with_everything_in_it_names_nobody(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    capsys.readouterr()
    world.sec.company(11, facts=with_second_quarter(), **filed(*IN_FIGURES, Q2))
    world.sec.company(12, "TWO", facts=filings(), **filed(*IN_FIGURES, Q2))
    world.sec.answers[RECORDS[2]] = 503
    assert world.check() == 0
    said = capsys.readouterr()
    assert said.err == "" and said.out.splitlines() == [
        "companies: to be checked 3", "companies: checked: 2", "companies: could not be checked: 1",
        "companies: the SEC was asked nothing more: the SEC's server failed (HTTP 503)"]
    assert not any(word in said.out for word in ("INV", "TWO", "Invented", CONTACT, "robot", "0000000001", "10-Q"))


# ── which reports are new ──
def of(form: str, filed_on: str, number: int) -> Report:
    return Report(f"0000000001-26-{number:06d}", form, day(filed_on))


@pytest.mark.parametrize("read, new", [((1, 2, 3), []), ((1, 2), [3]), ((1, 3), [2]), ((3,), [2]), ((), [3, 2])], ids=str)
def test_of_each_kind_what_was_filed_since_the_newest_that_was_read(read: tuple[int, ...], new: list[int]) -> None:
    found = [of("10-Q", "2026-05-01", 3), of("10-K/A", "2026-03-01", 2), of("10-K", "2026-02-01", 1)]
    got = [int(report.number[-6:]) for report in unread(found, {f"0000000001-26-{one:06d}" for one in read}, day("2026-08-01"))]
    assert got == new


def test_a_report_of_the_same_day_is_new_and_a_late_one_is_looked_for_thirty_days() -> None:
    found = [of("10-Q", "2026-07-30", 9), of("10-Q/A", "2026-07-30", 8), of("10-Q/A", "2026-07-10", 7), of("10-Q/A", "2026-05-01", 6)]
    read = {found[0].number}
    assert unread(found, read, day("2026-08-01")) == (found[1], found[2])
    assert unread(found, read, day("2026-12-01")) == (found[1],)


def test_only_annual_and_quarterly_reports_of_the_days_asked_for_count_the_foreign_ones_too() -> None:
    about = filed(("20-F", "2026-04-01", "0000000001-26-000001"), ("10-KT", "2026-03-01", "0000000001-26-000002"), ("10-Q", "2010-03-01", "0000000001-10-000002"),
                  ("10-Q", "2027-03-01", "0000000001-27-000002"), ("NT 10-K", "x", "y"))
    assert [report.form for report in daily.reports(about, day("2019-01-01"), day("2026-08-01"))] == ["20-F", "10-KT"]


# ── the start ──
def test_only_the_word_check_starts_the_check_and_it_reads_no_ticker(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    done: list[str] = []
    monkeypatch.setattr(job, "connect", lambda url: contextlib.nullcontext(url))
    monkeypatch.setattr(job.Job, "run", lambda self, refresh, hand=(): done.append("run") or 0)
    monkeypatch.setattr(job.Job, "daily", lambda self: done.append("check") or 0)
    monkeypatch.setattr(job.listings, "refresh", lambda *_: done.append("listings"))
    monkeypatch.setattr(job.listings, "records", lambda *_: None)  # tests/test_companies_kind.py
    monkeypatch.setattr(job.peers, "refresh", lambda *_: done.append("peers"))
    monkeypatch.setenv("SEC_CONTACT", CONTACT)
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://invented.example/none")
    monkeypatch.setenv("COMPANIES_REFRESH", "true")
    monkeypatch.setenv("GITHUB_EVENT_PATH", "there/is/no/such/file.json")  # it would stop the other mode
    assert job.main(["check"]) == 0 and done == ["check"]
    monkeypatch.delenv("GITHUB_EVENT_PATH")
    assert job.main() == 0 and done == ["check", "run", "listings", "peers"]
    capsys.readouterr()
    for words in (["read"], ["check", "check"], ["INV"]):
        assert job.main(words) == 1 and capsys.readouterr().out == f"companies: stopped, nothing was read: {job.NO_SUCH_MODE}\n"
    assert len(done) == 4


# ── the text of the migration ──
FILE = Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20261231000600_spec0026_report_checks.sql"
CODE = re.sub(r"--[^\n]*", "", FILE.read_text(encoding="utf-8"))
EVERYONE = "public, anon, authenticated, service_role, ai_reader, ingest_writer"
T = r"companies\.report_checks"
ALLOWED = (  # each exactly once
    rf"create table {T} \(.*\)", rf"create index report_checks_newest on {T} \(company_id, checked_at desc, id desc\)", rf"alter table {T} enable row level security",
    rf"create trigger append_only before update or delete on {T} for each row execute function core\.refuse_change\(\)",
    rf"create trigger no_truncate before truncate on {T} for each statement execute function core\.refuse_change\(\)",
    rf"create policy read_owner on {T} for select to authenticated using \(\(select core\.app_role\(\)\) = 'owner'\)",
    rf"revoke all on {T} from {EVERYONE}", rf"revoke all on sequence {T}_id_seq from {EVERYONE}",
    rf"grant select on {T} to authenticated", rf"grant select on {T} to ingest_writer", rf"grant insert \([\w, ]+\) on {T} to ingest_writer",
    rf"create policy read_job on {T} for select to ingest_writer using \(true\)", rf"create policy insert_job on {T} for insert to ingest_writer with check \(true\)",
    r"grant select \(for_comparison\) on companies\.additions to ingest_writer", r"grant select \(company_id\) on companies\.list_marks to ingest_writer",
    r"create policy read_job on companies\.list_marks for select to ingest_writer using \(true\)",
    r"create or replace view companies\.company_list with \(security_invoker = true\) as select .*",
)


def test_the_migration_only_adds_and_gives_the_rights_of_the_sister_tables() -> None:
    found = statements(CODE)
    assert [one for one in found if not any(re.fullmatch(form, one) for form in ALLOWED)] == []
    assert [form for form in ALLOWED if sum(bool(re.fullmatch(form, one)) for one in found) != 1] == []


def test_the_view_keeps_every_column_it_had_in_its_place() -> None:
    before = (FILE.with_name("20261231000300_spec0026_comparison.sql")).read_text(encoding="utf-8")
    columns = [" ".join(text.split("create or replace view companies.company_list")[1].split("\nfrom companies.companies c")[0].split()) for text in (before, CODE)]
    assert columns[1].startswith(columns[0] + ", k.checked_at as last_checked, ")


def test_the_words_and_the_columns_are_those_of_the_code(world: World) -> None:
    table = next(one for one in statements(CODE) if one.startswith("create table"))
    assert re.findall(r"'([^']*)'", re.search(r"outcome in \(([^)]*)\)", table).group(1)) == [NOTHING_NEW, NEW_READ, NOT_THERE]  # type: ignore[union-attr]
    world.check()
    granted = re.search(r"grant insert \(([\w, ]+)\)", " ".join(statements(CODE))).group(1).split(", ")  # type: ignore[union-attr]
    assert set(granted) == set(world.checks()[0]) - {"id", "number"}  # neither the row's number nor its time
