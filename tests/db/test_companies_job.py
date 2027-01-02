"""PLAN-0017 T4; SPEC-0026 REQ-2602, REQ-2603, REQ-2623, AC-2602 (CI database): what only a real database shows of the Companies job — that
its SQL runs with the rights of `ingest_writer` alone, that a company is stored whole or not at all, that a second run adds nothing,
and that the views show the newest. The SEC is the INVENTED one of tests/companies_stand_ins.py; the same steps are run on its
database in memory too, and both must hold the same rows."""

from __future__ import annotations

import datetime as dt
import uuid
from collections import Counter
from collections.abc import Sequence
from dataclasses import replace
from decimal import Decimal
from typing import Any

import psycopg
import pytest

from ingest.companies import job
from ingest.companies.measures import Close
from ingest.companies.store import Row, Store
from tests.companies_made_up import MILLION, REGISTRY, day
from tests.companies_stand_ins import NAMES, NOW, Memory, Sec, filings

JOB = "ingest_writer"
WRITTEN = ("companies", "company_details", "readings", "lines", "measure_definitions", "documents", "figures", "checks", "measures", "measure_figures", "industries", "quarters", "measure_names")
# what both databases must hold, without the numbers each gives a row itself (and the fingerprints, which hold such numbers)
SEEN = {
    "company_details": job.DETAILS, "readings": ("started_at", "ended_at", "outcome", "detail"),
    "documents": ("way", "source_id", "link", "form", "kind", "is_amendment", "period_start", "period_end", "filed", "currency", "fingerprint"),
    "figures": ("mapping_version", "line_id", "line_version", "period_start", "period_end", "value", "unit", "currency", "kind", "place", "note"),
    "checks": ("mapping_version", "rules_version", "name", "period_start", "period_end", "status", "difference", "because"),
    "measures": ("measure_id", "measure_version", "unit", "basis", "fiscal_year", "period_start", "period_end", "value", "currency", "reason", "detail",
                 "notes", "restated", "failed_checks", "close_day", "close_price"),
    "industries": ("playbook", "second_playbook", "reason"),
    "measure_names": ("measure_id", "short", "tells"),
    # the quarters (D-761 point 2), without the numbers of the figures they rest on
    "quarters": ("kind", "item_id", "item_version", "unit", "fiscal_year", "quarter", "quarter_start", "quarter_end", "basis", "period_start", "period_end",
                 "value", "currency", "calculated", "reason", "detail", "notes", "restated", "failed_checks", "close_day", "close_price"),
}


def owner_of(s) -> uuid.UUID:
    uid = s.new_account()
    s.make_owner(uid)
    return uid


def ask(s, owner: uuid.UUID, *tickers: str) -> None:
    s.user(owner)
    for ticker in tickers:
        s.conn.execute("insert into companies.additions (ticker, created_by) values (%s, %s)", (ticker, owner))


def run(s, sec: Sec, refresh: bool = False, store: Store | None = None, now: dt.datetime = NOW, names: Any = NAMES, hand: Sequence[str] = ()) -> int:
    """One run with the rights of the job; what waits for the end of a transaction is checked at once."""
    s.role(JOB)
    code = job.Job(store or Store(s.conn), sec.reader(), REGISTRY, names, lambda: now).run(refresh, hand)
    s.conn.execute("set constraints all immediate")
    s.conn.execute("set constraints all deferred")
    return code


def counts(s, *without: str) -> dict[str, int]:
    s.admin()
    return {table: s.rows(f"select count(*) from companies.{table}")[0][0] for table in WRITTEN if table not in without}


def ends(s) -> list[tuple[str, str | None]]:
    s.admin()
    return s.rows("select outcome, detail from companies.readings order by id")


def price(s, owner: uuid.UUID, ticker: str, currency: str, *closes: tuple[str, str]) -> None:
    s.user(owner)
    s.conn.execute("select portfolio.track_symbol(%s, 'Invented', %s)", (ticker, currency))
    s.admin()
    run_id = uuid.uuid4()
    s.conn.execute("insert into core.job_runs (run_id, source_id, started_at, ended_at, result) values (%s, 'yahoo', now(), now(), 'success')", (run_id,))
    for number, (when, close) in enumerate(closes):  # a later one of the same day corrects the one before
        s.conn.execute("insert into markets.price_basis (series_id, observation_date, raw_close, as_of, source_id, run_id)"
                       " values (%s, %s, %s, now() + %s * interval '1 second', 'yahoo', %s)", (ticker, day(when), Decimal(close), number, run_id))


def in_memory(rows: Sequence[Row], columns: Sequence[str]) -> Counter[tuple[Any, ...]]:
    return Counter(tuple(tuple(row[name]) if isinstance(row[name], list) else row[name] for name in columns) for row in rows)


def in_the_database(s, table: str, columns: Sequence[str]) -> Counter[tuple[Any, ...]]:
    s.admin()
    return Counter(tuple(tuple(value) if isinstance(value, list) else value for value in row)
                   for row in s.rows(f"select {', '.join(columns)} from companies.{table}"))


def test_the_real_tables_hold_what_the_ones_in_memory_hold_after_every_step(s) -> None:
    owner, memory = owner_of(s), Memory()
    price(s, owner, "INV", "USD", ("2026-05-28", "110"), ("2026-05-29", "119"), ("2026-05-29", "120"))
    memory.closes["INV"] = Close(day("2026-05-29"), Decimal(120))
    ask(s, owner, "INV")
    memory.ask("INV")
    corrected = replace(NAMES, version=NAMES.version + 1)
    steps: list[tuple[Any, bool, Any]] = [
        (filings(quarter=False), False, NAMES), (filings(quarter=False), True, NAMES), (filings(), True, NAMES), (filings(revenue=1111), True, NAMES),
        (filings(revenue=1111), True, corrected)]
    for number, (facts, refresh, names) in enumerate(steps):
        sec, now = Sec(), NOW + dt.timedelta(hours=number)
        sec.company(11, facts=facts)
        assert run(s, sec, refresh, now=now, names=names) == 0
        assert job.Job(memory, sec.reader(), REGISTRY, names, lambda now=now: now).run(refresh) == 0
        for table, columns in SEEN.items():
            assert in_the_database(s, table, columns) == in_memory(memory.tables[table], columns), (number, table)
        assert counts(s) == {table: len(memory.tables[table]) for table in WRITTEN}, number


def test_two_runs_store_a_company_once_and_a_new_reading_adds_only_its_own_line(s) -> None:
    owner, sec = owner_of(s), Sec()
    sec.company(11)
    ask(s, owner, "INV")
    assert run(s, sec) == 0 and ends(s) == [("stored", None)]
    before = counts(s)
    assert min(before.values()) > 0
    assert run(s, sec) == 0 and counts(s) == before
    assert run(s, sec, refresh=True) == 0
    assert counts(s) == {**before, "readings": 2}


def test_the_owner_sees_the_newest_of_each_through_the_views(s) -> None:
    owner, sec = owner_of(s), Sec()
    price(s, owner, "INV", "USD", ("2026-05-29", "120"))
    sec.company(11, facts=filings(quarter=False))
    ask(s, owner, "INV")
    run(s, sec)
    sec.company(11, name="Renamed", facts=filings())
    run(s, sec, refresh=True)
    s.user(owner)
    assert s.rows("select name, ticker, cik, latest_filed from companies.company_list") == [("Renamed", "INV", "11", day("2026-05-01"))]
    assert s.rows("select basis, fiscal_year, value from companies.measures_current where measure_id = 'revenue_shown' order by 1, 2") == [
        ("fiscal year", 2024, 800 * MILLION), ("fiscal year", 2025, 1000 * MILLION), ("last twelve months", 2025, 1050 * MILLION)]
    assert s.rows("select close_day, close_price, value from companies.measures_current where measure_id = 'market_value' and fiscal_year = 2025"
                  " and basis = 'fiscal year'") == [(day("2026-05-29"), 120, 1200 * MILLION)]
    # every value leads to a filing with its link and its day
    assert s.rows("select count(*) from companies.measures_current m where m.value is not null and not exists (select 1 from companies.measure_figures u"
                  " join companies.figures f on f.id = u.figure_id join companies.documents d on d.id = f.document_id where u.measure_id = m.id)") == [(0,)]


class Breaks(Store):
    """Gives the database one row it must refuse, near the end of a company's rows."""

    def add(self, table: str, rows: Sequence[Row], returning: str = "", once: bool = False) -> list[tuple[Any, ...]]:
        if table == "measures" and any(row["value"] == 1111 * MILLION for row in rows):
            rows = [*rows[:-1], {**rows[-1], "fiscal_year": 1}]
        return super().add(table, rows, returning, once)


def test_a_company_the_database_refuses_leaves_nothing_and_the_next_one_is_stored(s) -> None:
    owner, sec = owner_of(s), Sec()
    sec.company(11, "BAD", facts=filings(revenue=1111))
    sec.company(12, "GOOD")
    ask(s, owner, "BAD", "GOOD")
    assert run(s, sec, store=Breaks(s.conn)) == 1
    assert sorted(ends(s)) == [("failed", job.OUR_FAULT), ("stored", None)]
    assert s.rows("select cik from companies.companies") == [("12",)] and s.rows("select count(*) from companies.documents") == [(3,)]
    assert run(s, sec) == 0  # and it is tried again
    assert sorted(cik for cik, in s.rows("select cik from companies.companies")) == ["11", "12"]


def test_unknown_already_there_a_bank_and_the_days_limit(s) -> None:
    owner, sec = owner_of(s), Sec()
    small = {"sic": "6021"}  # banks by code and accounts (Sec.company gives them bank_filings): no figures, so the test stays short
    for number in range(20, 41):
        sec.company(number, f"T{number}", **small)
    ask(s, owner, "NOPE", *(f"T{number}" for number in range(20, 40)))
    assert run(s, sec) == 0
    assert Counter(ends(s)) == {("stored", job.BANKS): 20, ("unknown ticker", job.NO_SUCH_TICKER): 1}
    ask(s, owner, "T20", "T40")
    for _ in range(2):  # told of the limit once
        run(s, sec, now=NOW + dt.timedelta(hours=1))
        assert Counter(ends(s)[21:]) == {("already on the site", job.IS_THERE): 1, ("day limit reached", job.ENOUGH_TODAY): 1}
    run(s, sec, now=NOW + dt.timedelta(days=1))
    assert ends(s)[23:] == [("stored", job.BANKS)]
    assert counts(s)["figures"] == counts(s)["measures"] == 0


def test_a_company_given_by_hand_is_stored_with_the_jobs_rights_under_no_wish_and_no_wish_is_written(s) -> None:
    owner, sec = owner_of(s), Sec()
    small = {"sic": "6021"}  # banks by code and accounts, as above
    sec.company(11)
    for number in range(20, 41):
        sec.company(number, f"T{number}", **small)
    ask(s, owner, *(f"T{number}" for number in range(20, 35)))
    assert run(s, sec, hand=["INV", "NOPE"]) == 0  # the unknown one is only counted: a reading needs a wish or a company
    s.admin()
    assert s.rows("select cik, addition_id is null from companies.companies order by cik::int") == [("11", True), *((str(number), False) for number in range(20, 35))]
    assert s.rows("select outcome, company_id is not null, count(*) from companies.readings where addition_id is null group by 1, 2") == [("stored", True, 1)]
    assert s.rows("select count(*) from companies.additions") == [(15,)] and counts(s)["figures"] > 0
    before = counts(s)
    assert run(s, sec, hand=["INV"]) == 0 and counts(s) == before  # a second start adds nothing, not a line either
    # the day's twenty hold for both ways together: sixteen are there, so four of these five are added
    assert run(s, sec, hand=[f"T{number}" for number in range(35, 40)], now=NOW + dt.timedelta(hours=1)) == 0
    assert counts(s)["companies"] == 20
    assert run(s, sec, refresh=True, hand=["T39", "T40"], now=NOW + dt.timedelta(hours=2)) == 0 and counts(s)["companies"] == 20  # a new reading counts for nothing
    assert run(s, sec, refresh=True, now=NOW + dt.timedelta(days=1)) == 0  # twenty new readings on another day hold nobody back
    assert run(s, sec, hand=["T39", "T40"], now=NOW + dt.timedelta(days=1, hours=1)) == 0 and counts(s)["companies"] == 22
    s.admin()
    assert s.rows("select count(*) from companies.companies where addition_id is null") == [(7,)]
    assert s.rows("select count(*) from companies.additions") == [(15,)] and s.rows("select count(*) from companies.peers") == [(0,)]
    assert s.rows("select count(*) from companies.industries where created_by is not null") == [(0,)]
    s.role(JOB)
    s.refused("insert into companies.additions (ticker) values ('NEW')")
    s.refused("insert into companies.additions (ticker, created_by) values ('NEW', %s)", (owner,))
    s.refused("insert into companies.additions default values")


def test_a_price_is_taken_only_in_dollars_and_only_when_it_is_stored(s) -> None:
    owner = owner_of(s)
    price(s, owner, "INVE", "EUR", ("2026-05-29", "120"))
    price(s, owner, "INVU", "USD", ("2026-05-29", "7.5"), ("2026-05-28", "9"))
    s.role(JOB)
    store = Store(s.conn)
    assert store.close("INVE") is None and store.close("NOPE") is None and store.close("DGS10") is None
    assert store.close("INVU") == Close(day("2026-05-29"), Decimal("7.5"))


def test_a_definition_that_changed_under_its_old_version_is_seen(s) -> None:
    run(s, Sec())
    changed = replace(REGISTRY, measures={**REGISTRY.measures, "net_debt": replace(REGISTRY.measures["net_debt"], words="Something else.")})
    s.role(JOB)
    with pytest.raises(job.Stop):
        job.Job(Store(s.conn), Sec().reader(), changed, NAMES).run(False)


def test_a_value_without_its_figures_does_not_outlive_the_transaction(s) -> None:
    class Forgets(Store):
        def add(self, table: str, rows: Sequence[Row], returning: str = "", once: bool = False) -> list[tuple[Any, ...]]:
            return [] if table == "measure_figures" else super().add(table, rows, returning, once)

    owner, sec = owner_of(s), Sec()
    sec.company(11)
    ask(s, owner, "INV")
    with pytest.raises(psycopg.errors.CheckViolation, match="names no figure"):
        run(s, sec, store=Forgets(s.conn))
