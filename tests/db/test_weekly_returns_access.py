"""PLAN-0011 T7 (SPEC-0020 REQ-2004, AC-2004; ADR-0107), CI database: who reads and writes the saved weekly returns. The
owner saves one row a week and reads their own; nobody changes or deletes one; no other role has any way in."""

from __future__ import annotations

import datetime as dt
import uuid

import psycopg
import pytest

TABLE = "portfolio.weekly_returns"
WEEK = dt.date(2026, 12, 18)  # a Friday
INSERT = f"insert into {TABLE} (week, portfolio_pct, benchmark_pct) values (%s, %s, %s)"  # noqa: S608
READ = f"select week, portfolio_pct, benchmark_pct from {TABLE}"  # noqa: S608


@pytest.fixture
def owner(s) -> uuid.UUID:
    """The owner with one saved week. The week is set in the past, so the test does not depend on the day it runs."""
    account = s.new_account()
    s.make_owner(account)
    s.user(account)
    s.conn.execute(INSERT, (dt.date(2025, 12, 19), 1.23, -0.45))
    return account


def test_the_table_has_the_five_columns_and_no_other(s) -> None:
    s.admin()
    assert s.rows(
        "select column_name::text, data_type::text, is_nullable::text from information_schema.columns"
        " where table_schema = 'portfolio' and table_name = 'weekly_returns' order by ordinal_position") == [
        ("user_id", "uuid", "NO"), ("week", "date", "NO"), ("portfolio_pct", "numeric", "NO"),
        ("benchmark_pct", "numeric", "NO"), ("computed_at", "timestamp with time zone", "NO")]


def test_an_account_with_a_saved_week_can_be_deleted(s, owner: uuid.UUID) -> None:
    """REVIEW.md: personal data goes on request. The row has no link to the account, so it cannot hold it back."""
    s.admin()
    s.conn.execute("delete from auth.users where id = %s", (owner,))
    assert s.rows("select 1 from auth.users where id = %s", (owner,)) == []
    assert s.rows(f"select user_id from {TABLE}") == [(owner,)]  # noqa: S608 — what stays: two percentages and an id


def test_the_owner_saves_and_reads_their_own_row(s, owner: uuid.UUID) -> None:
    assert s.rows(f"select user_id, week, portfolio_pct::float, benchmark_pct::float, computed_at = now() from {TABLE}") == [  # noqa: S608
        (owner, dt.date(2025, 12, 19), 1.23, -0.45, True)]


def test_the_next_owner_does_not_see_the_row(s, owner: uuid.UUID) -> None:
    other = s.new_account()
    s.conn.execute("update core.user_roles set role = 'viewer' where user_id = %s", (owner,))  # one owner at a time
    s.make_owner(other)
    s.user(other)
    assert s.rows(READ) == []


def test_one_row_a_week_and_the_first_one_stays(s, owner: uuid.UUID) -> None:
    s.refused(INSERT, (dt.date(2025, 12, 19), 9, 9), error=psycopg.errors.UniqueViolation)
    s.conn.execute(INSERT + " on conflict (user_id, week) do nothing", (dt.date(2025, 12, 19), 9, 9))  # as the site saves
    assert [float(r[1]) for r in s.rows(READ)] == [1.23]


@pytest.mark.parametrize("week, portfolio, benchmark", [
    (dt.date(2025, 12, 18), 1, 1),  # a Thursday
    (dt.date(2025, 12, 26), "NaN", 1), (dt.date(2025, 12, 26), 1, "Infinity"), (dt.date(2025, 12, 26), -101, 1),
])
def test_a_row_that_is_no_week_or_no_percentage_is_refused(s, owner: uuid.UUID, week: dt.date, portfolio: object,
                                                           benchmark: object) -> None:
    s.refused(INSERT, (week, portfolio, benchmark), error=psycopg.errors.CheckViolation)


def test_a_week_that_has_not_ended_is_refused(s, owner: uuid.UUID) -> None:
    s.refused(f"insert into {TABLE} (week, portfolio_pct, benchmark_pct)"  # noqa: S608
              " select d::date, 1, 1 from generate_series(current_date, current_date + 6, interval '1 day') d"
              " where extract(isodow from d) = 5")


def test_the_owner_names_neither_the_account_nor_the_time(s, owner: uuid.UUID) -> None:
    s.refused(f"insert into {TABLE} (user_id, week, portfolio_pct, benchmark_pct) values (%s, '2025-12-26', 1, 1)",  # noqa: S608
              (uuid.uuid4(),))
    s.refused(f"insert into {TABLE} (week, portfolio_pct, benchmark_pct, computed_at)"  # noqa: S608
              " values ('2025-12-26', 1, 1, '2020-01-01')")


CHANGES = [f"update {TABLE} set portfolio_pct = 5", f"delete from {TABLE}", f"truncate {TABLE}"]  # noqa: S608


@pytest.mark.parametrize("sql", CHANGES)
def test_nobody_changes_or_deletes_a_row(s, owner: uuid.UUID, sql: str) -> None:
    s.refused(sql)  # the owner has no grant for it
    s.admin()  # and the database's own administrator meets the trigger
    s.refused(sql, error=psycopg.errors.RaiseException)
    assert len(s.rows(READ)) == 1


@pytest.mark.parametrize("role", ["viewer", "no role"])
def test_another_account_reads_nothing_and_saves_nothing(s, owner: uuid.UUID, role: str) -> None:
    account = s.new_account()
    if role == "no role":
        s.conn.execute("delete from core.user_roles where user_id = %s", (account,))
    s.user(account)
    assert s.rows("select core.app_role()") == [("viewer" if role == "viewer" else None,)]
    assert s.rows(READ) == []
    s.refused(INSERT, (WEEK - dt.timedelta(days=364), 1, 1))


@pytest.mark.parametrize("role", ["anon", "ai_reader", "ingest_writer"])
def test_the_job_the_ai_and_a_visitor_have_no_way_in(s, owner: uuid.UUID, role: str) -> None:
    s.role(role)
    for sql in (READ, *CHANGES, f"insert into {TABLE} (week, portfolio_pct, benchmark_pct) values ('2025-12-26', 1, 1)"):  # noqa: S608
        s.refused(sql)
    s.admin()
    # neither on the table nor on one column of it, by a grant of the role's own or of everybody's
    assert s.rows("select has_any_column_privilege(%s, %s, 'select, insert, update, references'),"
                  " has_table_privilege(%s, %s, 'delete, truncate, trigger')", (role, TABLE, role, TABLE)) == [(False, False)]


@pytest.mark.parametrize("table", ["lots", "sales", "portfolios", "watchlist"])
def test_the_job_is_still_refused_on_the_holdings(s, table: str) -> None:
    s.role("ingest_writer")
    s.refused(f"select * from portfolio.{table}")  # noqa: S608 — the four names above
