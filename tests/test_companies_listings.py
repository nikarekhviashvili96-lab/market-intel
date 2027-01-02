"""SPEC-0026 REQ-2602 (the owner's order of 2026-12-30, search while I type): the SEC's list of tickers becomes the rows of companies.listings.
Every list here is INVENTED, in the shape we expect; what only a database shows is in tests/db/test_companies_listings.py."""

from __future__ import annotations

import contextlib
import re
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import job, listings, sec
from tests.companies_stand_ins import CONTACT, Memory, Sec
from tests.test_companies_job import psycopg_logs_as_before  # noqa: F401 — the start silences that log; no test leaves it so
from tests.test_companies_migration import statements

COUNT = 1_200
FIELDS = ["cik", "name", "ticker", "exchange"]


def names(count: int = COUNT, **changed: tuple[int, str]) -> dict[str, tuple[int, str]]:
    """ticker → (number, name)."""
    return {f"T{n}": (n, f"Invented {n} Inc.") for n in range(1, count + 1)} | changed


def first(rows: dict[str, tuple[int, str]]) -> dict[str, Any]:
    return {str(at): {"cik_str": cik, "ticker": ticker, "title": name} for at, (ticker, (cik, name)) in enumerate(rows.items())}


def second(rows: dict[str, tuple[int, str]], exchange: str | None = "Nasdaq") -> dict[str, Any]:
    return {"fields": FIELDS, "data": [[cik, name, ticker, exchange] for ticker, (cik, name) in rows.items()]}


class World:
    def __init__(self) -> None:
        self.sec, self.db = Sec(), Memory()

    def run(self, tickers: Any, exchanges: Any, answer: Any = None) -> str | None:
        self.sec.asked.clear()
        self.sec.answers |= {sec.TICKERS: tickers, sec.EXCHANGES: exchanges}
        return listings.refresh(self.db, self.sec.reader(), answer)

    def now(self) -> dict[str, tuple[str, str, str | None]]:
        return {ticker: (cik, name, exchange) for ticker, cik, name, exchange in self.db.listings("sec")}


@pytest.fixture()
def world() -> World:
    found = World()
    assert found.run(first(names()), second(names())) is None
    return found


def test_each_ticker_is_a_row_with_its_number_name_exchange_and_place(world: World) -> None:
    rows = world.db.tables["listings"]
    assert len(rows) == COUNT and world.now()["T7"] == ("7", "Invented 7 Inc.", "Nasdaq")
    assert (rows[6]["ticker"], rows[6]["list_order"], rows[6]["listed"], rows[6]["source"]) == ("T7", 7, True, "sec")


def test_a_second_run_with_the_same_list_writes_nothing(world: World) -> None:
    assert world.run(first(names()), second(names())) is None and len(world.db.tables["listings"]) == COUNT


def test_what_changed_is_a_new_row_and_one_that_left_says_so(world: World) -> None:
    later = names(T7=(7, "Invented Seven Inc."), NEW=(9_001, "Invented New Inc."))
    del later["T9"]
    assert world.run(first(later), second(later)) is None
    assert [(row["ticker"], row["name"], row["listed"]) for row in world.db.tables["listings"][COUNT:]] == [
        ("T7", "Invented Seven Inc.", True), ("NEW", "Invented New Inc.", True), ("T9", "Invented 9 Inc.", False)]
    assert "T9" not in world.now() and world.now()["NEW"][0] == "9001"
    assert world.run(first(names()), second(names())) is None and "T9" in world.now()  # it came back


def test_two_share_classes_of_one_company_are_two_rows(world: World) -> None:
    both = names(ZZA=(77_777, "Invented Twice Inc."), ZZB=(77_777, "Invented Twice Inc."))
    world.run(first(both), second(both))
    assert world.now()["ZZA"][:2] == world.now()["ZZB"][:2] == ("77777", "Invented Twice Inc.")


@pytest.mark.parametrize("answer", [404, b"<html>", {"fields": ["cik", "ticker"], "data": []}, {"data": 1}, [], {"fields": FIELDS, "data": [[1, "x"]] * 2_000}])
def test_without_the_sister_list_the_tickers_stand_and_keep_the_exchange_they_had(world: World, answer: Any) -> None:
    later = names(NEW=(9_001, "Invented New Inc."), T8=(8_008, "Another Company"))
    assert world.run(first(later), answer) is None
    assert world.now()["T7"][2] == "Nasdaq" and world.now()["NEW"][2] is None
    assert world.now()["T8"] == ("8008", "Another Company", None), "another company has the ticker now, so the old exchange is not its own"


def test_without_the_first_list_the_sister_list_is_enough() -> None:
    world = World()
    assert world.run(404, second(names(), None)) is None and len(world.now()) == COUNT and world.now()["T1"][2] is None


@pytest.mark.parametrize("tickers, why", [
    (first(names(1_000)), "much shorter"), (first(names(50)), "too short"), ({}, "too short"), ({"a": "x"}, "too short"),
    (first({ticker: (cik + 50_000, name) for ticker, (cik, name) in names().items()}), "other companies"),
    ({**first(names()), **{f"x{n}": {"ticker": n} for n in range(200)}}, "too short"),  # too many rows are no ticker at all
])
def test_a_list_that_is_odd_or_much_shorter_changes_nothing(world: World, capsys: pytest.CaptureFixture[str], tickers: Any, why: str) -> None:
    capsys.readouterr()
    assert world.run(tickers, 404) is None and len(world.db.tables["listings"]) == COUNT
    assert "stays as it was" in (out := capsys.readouterr().out) and why in out


def test_a_refusal_of_the_first_list_changes_nothing_and_is_no_fault(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    assert world.run(403, second(names(T7=(7, "New")))) is None and len(world.db.tables["listings"]) == COUNT
    assert "refused" in capsys.readouterr().out


@pytest.mark.parametrize("status", [403, 429, 500, 503])
def test_a_refusal_of_the_sister_list_alone_does_not_throw_the_first_list_away(world: World, capsys: pytest.CaptureFixture[str], status: int) -> None:
    capsys.readouterr()
    assert world.run(first(names(T7=(7, "New"))), status) is None
    assert world.now()["T7"] == ("7", "New", "Nasdaq") and len(world.db.tables["listings"]) == COUNT + 1
    assert "without exchanges" in capsys.readouterr().out
    empty = World()
    assert empty.run(first(names()), status) is None and empty.now()["T7"] == ("7", "Invented 7 Inc.", None)


def test_a_short_sister_list_counts_as_absent_and_erases_no_exchange(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    capsys.readouterr()
    assert world.run(first(names()), second(names(int(COUNT * 0.89)), "NYSE")) is None
    assert len(world.db.tables["listings"]) == COUNT and world.now()["T1"][2] == world.now()["T1200"][2] == "Nasdaq"
    assert "without exchanges" in capsys.readouterr().out


def test_a_ticker_the_sister_list_passes_over_keeps_its_exchange_and_gets_no_second_row(world: World) -> None:
    some = second(names())
    some["data"] = [row for row in some["data"] if row[2] != "T7"]
    assert world.run(first(names()), some) is None
    assert len(world.db.tables["listings"]) == COUNT and world.now()["T7"][2] == "Nasdaq"


def test_a_failure_in_the_middle_leaves_the_list_as_it_was_and_no_text_of_it_in_the_log(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    add = world.db.add

    def half(table: str, rows: Any, *more: Any, **named: Any) -> Any:
        add(table, rows[:3], *more, **named)
        raise RuntimeError("the address of the database")

    monkeypatch.setattr(world.db, "add", half)
    capsys.readouterr()
    assert world.run(first(names(A=(9_001, "A"), B=(9_002, "B"), C=(9_003, "C"), D=(9_004, "D"))), 404) == "RuntimeError"
    assert len(world.db.tables["listings"]) == COUNT and capsys.readouterr().out == ""


def test_a_list_this_run_has_read_is_not_asked_for_again(world: World) -> None:
    world.run(404, second(names()), first(names()))
    assert world.sec.asked == [sec.EXCHANGES]


def test_a_name_from_outside_is_plain_and_short() -> None:
    [row] = listings.of_tickers([{"ticker": "INV", "cik_str": 1, "title": "A\0\n  <b>" + "x" * 400}])
    assert row.name.startswith("A <b>x") and len(row.name) == 300
    assert listings.of_tickers([{"ticker": "INV", "cik_str": 1, "title": " -- "}]) == []


@pytest.mark.parametrize("fault, unpeered, code", [(None, None, 0), ("RuntimeError", None, 1), (None, "RuntimeError", 1)])
def test_the_job_brings_the_list_and_then_the_peers_up_to_date_after_the_companies(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], fault: str | None,
                                                                                    unpeered: str | None, code: int) -> None:
    done: list[Any] = []

    def run(self: job.Job, refresh: bool, hand: Any = ()) -> int:
        self.listed = {"0": 1}
        done.append("companies")
        return 0

    monkeypatch.setattr(job, "connect", lambda url: contextlib.nullcontext(url))
    monkeypatch.setattr(job.Job, "run", run)
    monkeypatch.setattr(job.listings, "refresh", lambda db, reader, answer: done.append(answer) or fault)
    monkeypatch.setattr(job.listings, "records", lambda db, reader: done.append("records"))
    monkeypatch.setattr(job.peers, "refresh", lambda db, reader, today: done.append("peers") or unpeered)
    monkeypatch.setenv("SEC_CONTACT", CONTACT)
    monkeypatch.setenv("INGEST_DATABASE_URL", "invented")
    monkeypatch.delenv("GITHUB_EVENT_PATH", raising=False)
    assert job.main() == code and done == ["companies", {"0": 1}, "records", "peers"]
    assert ("a fault of this code" in capsys.readouterr().out) is (code == 1)


# ── the text of the migration ──
FILE = Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20261231000100_spec0026_listings.sql"
CODE = re.sub(r"--[^\n]*", "", FILE.read_text(encoding="utf-8"))
EVERYONE = "public, anon, authenticated, service_role, ai_reader, ingest_writer"
T = r"companies\.listings"
SEARCH = r"companies\.search_listings\(text\)"
ALLOWED = (  # each exactly once
    rf"create table {T} \(.*\)", rf"create index listings_newest on {T} \(source, ticker, as_of desc, id desc\)",
    rf"create view {T}_current with \(security_invoker = true\) as select .*",
    r"create function companies\.search_listings\(p_query text\) returns table \([\w, ]+\) language sql stable set search_path = '' as \$\$.*\$\$",
    rf"alter table {T} enable row level security",
    rf"create trigger append_only before update or delete on {T} for each row execute function core\.refuse_change\(\)",
    rf"create trigger no_truncate before truncate on {T} for each statement execute function core\.refuse_change\(\)",
    rf"create policy read_owner on {T} for select to authenticated using \(\(select core\.app_role\(\)\) = 'owner'\)",
    rf"revoke all on {T} from {EVERYONE}", rf"revoke all on {T}_current from {EVERYONE}", rf"revoke all on sequence {T}_id_seq from {EVERYONE}",
    rf"revoke all on function {SEARCH} from {EVERYONE}", rf"grant execute on function {SEARCH} to authenticated",
    rf"grant select on {T} to authenticated", rf"grant select on {T}_current to authenticated", rf"grant select on {T} to ingest_writer",
    rf"grant insert \(source, ticker, cik, name, exchange, list_order, listed\) on {T} to ingest_writer",
    rf"create policy read_job on {T} for select to ingest_writer using \(true\)", rf"create policy insert_job on {T} for insert to ingest_writer with check \(true\)",
)


def test_the_migration_only_adds_and_gives_the_rights_of_the_sister_tables() -> None:
    found = statements(CODE)
    assert [one for one in found if not any(re.fullmatch(form, one) for form in ALLOWED)] == []
    assert [form for form in ALLOWED if sum(bool(re.fullmatch(form, one)) for one in found) != 1] == []


OVERVIEW = re.sub(r"--[^\n]*", "", FILE.with_name("20261231000200_spec0026_overview.sql").read_text(encoding="utf-8"))
OVERVIEW_ALLOWED = (  # each exactly once
    r"alter table companies\.company_details add column business_country text check \(business_country ~ '\^\[A-Z\]\{2\}\$'\),"
    r" add column registered_country text check \(registered_country ~ '\^\[A-Z\]\{2\}\$'\)",
    r"grant insert \(business_country, registered_country\) on companies\.company_details to ingest_writer",
    r"create or replace view companies\.company_list with \(security_invoker = true\) as select .*",
    r"create view companies\.list_measures with \(security_invoker = true\) as select .*",
    rf"revoke all on companies\.list_measures from {EVERYONE}", r"grant select on companies\.list_measures to authenticated",
)


def test_the_migration_of_the_overview_only_adds() -> None:
    found = statements(OVERVIEW)
    assert [one for one in found if not any(re.fullmatch(form, one) for form in OVERVIEW_ALLOWED)] == []
    assert [form for form in OVERVIEW_ALLOWED if sum(bool(re.fullmatch(form, one)) for one in found) != 1] == []


COMPARISON = re.sub(r"--[^\n]*", "", FILE.with_name("20261231000300_spec0026_comparison.sql").read_text(encoding="utf-8"))
MARKS = r"companies\.list_marks"
OWNER = r"\(select core\.app_role\(\)\) = 'owner'"
COMPARISON_ALLOWED = (  # each exactly once
    r"alter table companies\.additions add column for_comparison boolean not null default false",
    r"grant insert \(for_comparison\) on companies\.additions to authenticated",
    rf"create table {MARKS} \(.*\)", rf"alter table {MARKS} enable row level security",
    rf"create trigger append_only before update or delete on {MARKS} for each row execute function core\.refuse_change\(\)",
    rf"create trigger no_truncate before truncate on {MARKS} for each statement execute function core\.refuse_change\(\)",
    rf"create policy read_owner on {MARKS} for select to authenticated using \({OWNER}\)",
    rf"create policy insert_owner on {MARKS} for insert to authenticated with check \({OWNER} and created_by = \(select auth\.uid\(\)\)\)",
    rf"revoke all on {MARKS} from {EVERYONE}", rf"grant select on {MARKS} to authenticated",
    rf"grant insert \(company_id, created_by\) on {MARKS} to authenticated",
    r"create or replace view companies\.company_list with \(security_invoker = true\) as select .*",
)


def test_the_migration_of_the_comparison_mark_only_adds() -> None:
    found = statements(COMPARISON)
    assert [one for one in found if not any(re.fullmatch(form, one) for form in COMPARISON_ALLOWED)] == []
    assert [form for form in COMPARISON_ALLOWED if sum(bool(re.fullmatch(form, one)) for one in found) != 1] == []


def test_what_is_typed_is_never_a_pattern() -> None:
    [body] = re.findall(r"create function .*?\$\$(.*?)\$\$", CODE, flags=re.S)
    assert "'[^A-Z0-9]+'" in body and not re.search(r"\b(i?like|similar|execute|format)\b|~", body, flags=re.I)
