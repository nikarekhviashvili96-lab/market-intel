"""PLAN-0017, the daily check (D-758 A6; CI database): what only a real database shows of it: that its SQL runs with the rights of
`ingest_writer` alone, that it leaves out what was read for a comparison only by the same rule as the owner's list, that a check and its
reading are stored together or not at all, and what the list then says. The SEC is the INVENTED one of tests/companies_stand_ins.py."""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import Sequence
from typing import Any

import psycopg
import pytest

from ingest.companies import job
from ingest.companies.store import Row, Store
from tests.companies_made_up import REGISTRY, day
from tests.companies_stand_ins import IN_FIGURES, NAMES, NOW, Sec, filed
from tests.db.test_companies_job import JOB, ask, counts, ends, owner_of, run
from tests.test_companies_daily import Q2, with_second_quarter

LATER = NOW + dt.timedelta(days=65)
SAID = "select ticker, newest_form, newest_filed, last_checked is not null, waiting_form, waiting_filed from companies.company_list order by ticker"


def check(s, sec: Sec, store: Store | None = None) -> int:
    s.role(JOB)
    sec.asked.clear()
    code = job.Job(store or Store(s.conn), sec.reader(), REGISTRY, NAMES, lambda: LATER).daily()
    s.conn.execute("set constraints all immediate")
    s.conn.execute("set constraints all deferred")
    return code


def checks(s) -> list[tuple[Any, ...]]:
    s.admin()
    return s.rows("select outcome, newest_id, waiting_id, read_ids from companies.report_checks order by id")


def one_company(s) -> tuple[uuid.UUID, Sec]:
    owner, sec = owner_of(s), Sec()
    sec.company(11, **filed(*IN_FIGURES))
    ask(s, owner, "INV")
    assert run(s, sec) == 0
    return owner, sec


def test_the_check_runs_with_the_jobs_rights_and_the_list_says_what_it_found(s) -> None:
    owner, sec = one_company(s)
    s.user(owner)
    assert s.rows(SAID) == [("INV", "10-Q", day("2026-05-01"), False, None, None)]
    before = counts(s)
    assert check(s, sec) == 0 and counts(s) == before
    s.user(owner)
    assert s.rows(SAID) == [("INV", "10-Q", day("2026-05-01"), True, None, None)]
    sec.company(11, **filed(*IN_FIGURES, Q2))  # it is out, and not in the figures
    assert check(s, sec) == 0 and counts(s) == before
    s.user(owner)
    assert s.rows(SAID) == [("INV", "10-Q", day(Q2[1]), True, "10-Q", day(Q2[1]))]
    sec.company(11, facts=with_second_quarter(), **filed(*IN_FIGURES, Q2))
    assert run(s, sec, refresh=True, now=LATER) == 0  # a reading by hand stored it: nothing waits any more, before the next check too
    s.user(owner)
    assert s.rows(SAID) == [("INV", "10-Q", day(Q2[1]), True, None, None)]
    assert check(s, sec) == 0
    assert [row[0] for row in checks(s)] == ["nothing new", "figures not there yet", "nothing new"]


def test_a_new_report_is_read_and_stored_with_its_check(s) -> None:
    _, sec = one_company(s)
    before = counts(s)
    sec.company(11, facts=with_second_quarter(), **filed(*IN_FIGURES, Q2))
    assert check(s, sec) == 0 and counts(s)["documents"] == before["documents"] + 1
    assert checks(s) == [("new report read", Q2[2], None, [Q2[2]])]
    after = counts(s)
    assert check(s, sec) == 0 and counts(s) == after and len(sec.asked) == 1


def test_a_check_the_database_refuses_takes_its_reading_back(s) -> None:
    class Breaks(Store):
        def add(self, table: str, rows: Sequence[Row], returning: str = "", once: bool = False) -> list[tuple[Any, ...]]:
            return super().add(table, [{**row, "read_ids": []} for row in rows] if table == "report_checks" else rows, returning, once)

    _, sec = one_company(s)
    before = counts(s, "readings")
    sec.company(11, facts=with_second_quarter(), **filed(*IN_FIGURES, Q2))
    assert check(s, sec, Breaks(s.conn)) == 1 and counts(s, "readings") == before and checks(s) == []
    assert ends(s)[-1] == ("failed", job.OUR_FAULT)


def test_the_companies_checked_are_those_of_the_owners_list_and_the_one_checked_longest_ago_is_first(s) -> None:
    owner, sec = owner_of(s), Sec()
    for cik, ticker in ((11, "AAA"), (12, "BBB"), (13, "CCC"), (14, "DDD")):
        sec.company(cik, ticker, sic="6021", **filed(*IN_FIGURES))
    s.user(owner)
    for ticker, compared in (("AAA", False), ("BBB", True), ("CCC", True), ("DDD", True)):
        s.conn.execute("insert into companies.additions (ticker, created_by, for_comparison) values (%s, %s, %s)", (ticker, owner, compared))
    assert run(s, sec) == 0
    s.user(owner)
    s.conn.execute("insert into companies.list_marks (company_id, created_by) select id, %s from companies.company_list where ticker = 'CCC'", (owner,))
    ask(s, owner, "DDD")  # asked for on the list since
    assert run(s, sec) == 0
    s.user(owner)
    listed = {ticker for ticker, in s.rows("select ticker from companies.company_list where not for_comparison")}
    s.role(JOB)
    assert {one.ticker for one in Store(s.conn).on_the_list()} == listed == {"AAA", "CCC", "DDD"}
    [first, *others] = Store(s.conn).on_the_list()
    s.conn.execute("insert into companies.report_checks (company_id, outcome, newest_id, newest_form, newest_filed)"
                   " values (%s, 'nothing new', '0000000001-26-000001', '10-K', '2026-02-01')", (first.company,))
    assert Store(s.conn).on_the_list() == [*others, first]


@pytest.mark.parametrize("wrong", [
    {"outcome": "nothing new", "waiting_id": "0000000001-26-000003", "waiting_form": "10-Q", "waiting_filed": "2026-07-30"}, {"outcome": "figures not there yet"},
    {"outcome": "new report read"}, {"outcome": "nothing new", "read_ids": ["0000000001-26-000003"]}, {"outcome": "nothing new", "newest_id": "3"},
    {"outcome": "figures not there yet", "waiting_id": "0000000001-26-000003"}, {"outcome": "failed"}], ids=str)
def test_a_check_that_contradicts_itself_is_refused(s, wrong: dict[str, Any]) -> None:
    one_company(s)
    [company] = Store(s.conn).on_the_list()
    row = {"company_id": company.company, "newest_id": "0000000001-26-000001", "newest_form": "10-K", "newest_filed": "2026-02-01", **wrong}
    s.role(JOB)
    s.refused(f"insert into companies.report_checks ({', '.join(row)}) values ({', '.join(['%s'] * len(row))})", tuple(row.values()),
              error=psycopg.errors.CheckViolation)
