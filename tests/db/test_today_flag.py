"""PLAN-0003 T4 — the "Show on Today" flag on a portfolio (owner, 2026-12-20): at most one flagged portfolio per
account, moved in a single step by portfolio.set_today_portfolio, read and set by nobody but the owner; nothing is
flagged by the migration; the down script removes the column and leaves every portfolio row."""

from __future__ import annotations

import uuid
from pathlib import Path

import psycopg
import pytest

ROOT = Path(__file__).resolve().parents[2]
UP = ROOT / "supabase" / "migrations" / "20261222000200_today_portfolio_flag.sql"
DOWN = ROOT / "supabase" / "down" / "20261222000200_today_portfolio_flag.down.sql"

FLAGGED = "select name from portfolio.portfolios where show_on_today order by name"
HAS_COLUMN = (
    "select exists (select 1 from information_schema.columns c where c.table_schema = 'portfolio'"
    " and c.table_name = 'portfolios' and c.column_name = 'show_on_today'),"
    " to_regprocedure('portfolio.set_today_portfolio(uuid)') is not null,"
    " to_regclass('portfolio.portfolios_one_on_today') is not null"
)


def owner_with_portfolios(s, *names: str) -> tuple[uuid.UUID, dict[str, uuid.UUID]]:
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    ids = {n: s.rows("insert into portfolio.portfolios (name) values (%s) returning id", (n,))[0][0] for n in names}
    return owner, ids


def test_a_new_portfolio_is_not_flagged(s) -> None:  # the owner's answer 1: nothing is flagged until they tick one
    owner_with_portfolios(s, "Core", "Play")
    assert s.rows("select name, show_on_today from portfolio.portfolios order by name") == [("Core", False), ("Play", False)]
    assert s.rows(FLAGGED) == []


def test_a_second_flagged_portfolio_of_the_same_account_is_refused(s) -> None:
    _, ids = owner_with_portfolios(s, "Core", "Play")
    s.conn.execute("update portfolio.portfolios set show_on_today = true where id = %s", (ids["Core"],))
    s.refused(
        "update portfolio.portfolios set show_on_today = true where id = %s", (ids["Play"],),
        error=psycopg.errors.UniqueViolation,
    )
    s.refused(
        "insert into portfolio.portfolios (name, show_on_today) values ('Third', true)",
        error=psycopg.errors.UniqueViolation,
    )
    assert s.rows(FLAGGED) == [("Core",)]


def test_two_accounts_each_flag_one(s) -> None:
    """Only one account is the owner at a time, so the second account's rows are made behind row-level security, as
    the database admin: the rule "one per account" is the index's, whoever writes the rows."""
    _, ids = owner_with_portfolios(s, "Core")
    s.conn.execute("select portfolio.set_today_portfolio(%s)", (ids["Core"],))
    other = s.new_account()
    s.admin()
    s.conn.execute(
        "insert into portfolio.portfolios (user_id, name, show_on_today) values (%s, 'Theirs', true), (%s, 'Spare', false)",
        (other, other),
    )
    assert s.rows(FLAGGED) == [("Core",), ("Theirs",)]
    s.refused(
        "update portfolio.portfolios set show_on_today = true where user_id = %s and name = 'Spare'", (other,),
        error=psycopg.errors.UniqueViolation,
    )


def test_moving_the_flag_leaves_exactly_one_and_null_clears_it(s) -> None:
    _, ids = owner_with_portfolios(s, "Core", "Play", "Old")
    for name in ("Core", "Play", "Play", "Old", "Core"):  # also onto the one that already has it
        s.conn.execute("select portfolio.set_today_portfolio(%s)", (ids[name],))
        assert s.rows(FLAGGED) == [(name,)], f"after flagging {name}: {s.rows(FLAGGED)}"
    s.refused(  # not a portfolio at all: refused, and the flag stays where it was
        "select portfolio.set_today_portfolio(%s)", (uuid.uuid4(),), error=psycopg.errors.InvalidParameterValue)
    assert s.rows(FLAGGED) == [("Core",)]
    s.conn.execute("select portfolio.set_today_portfolio(null)")
    assert s.rows(FLAGGED) == []
    s.conn.execute("select portfolio.set_today_portfolio(null)")  # clearing twice is not an error
    s.conn.execute("delete from portfolio.portfolios where id = %s", (ids["Old"],))  # a portfolio still deletes
    assert s.rows("select count(*) from portfolio.portfolios") == [(2,)]


@pytest.mark.parametrize("who", ["another-owner", "viewer", "no-role", "anon", "ai_reader", "ingest_writer"])
def test_nobody_but_the_owner_reads_or_sets_the_flag(s, who: str) -> None:
    owner, ids = owner_with_portfolios(s, "Core", "Play")
    s.conn.execute("select portfolio.set_today_portfolio(%s)", (ids["Core"],))
    account = None
    if who == "another-owner":  # the role moves to another account, which still cannot touch the first one's portfolios
        account = s.new_account()
        s.admin()
        s.conn.execute("update core.user_roles set role = 'viewer' where user_id = %s", (owner,))
        s.make_owner(account)
    elif who == "viewer":
        account = s.new_account()
    elif who == "no-role":
        account = s.new_account()
        s.admin()
        s.conn.execute("delete from core.user_roles where user_id = %s", (account,))

    def become() -> None:
        if account is not None:
            s.user(account)
        elif who == "anon":
            s.anon()
        else:
            s.role(who)

    become()
    try:
        with s.conn.transaction():
            seen = s.rows("select name, show_on_today from portfolio.portfolios")
    except psycopg.errors.InsufficientPrivilege:
        seen = []  # no grant at all: refused outright
    assert seen == [], f"{who} reads the flag: {seen}"
    for sql, params in (
        ("select portfolio.set_today_portfolio(%s)", (ids["Play"],)),  # refused: not theirs, or no right to call it
        ("select portfolio.set_today_portfolio(null)", ()),
        ("update portfolio.portfolios set show_on_today = false", ()),
        ("update portfolio.portfolios set show_on_today = true where id = %s", (ids["Play"],)),
    ):
        become()
        try:
            with s.conn.transaction():
                s.conn.execute(sql, params)
        except psycopg.Error as error:  # permission denied, or "not one of your portfolios"
            assert error.sqlstate in ("42501", "22023"), f"{who}: {sql} failed with {error.sqlstate} {error!r}"
        s.admin()
        flagged = s.rows(FLAGGED)
        assert flagged == [("Core",)], f"{who}: after {sql} the flagged portfolios are {flagged}"
    if who in ("anon", "ai_reader", "ingest_writer"):  # no right to call the function at all
        become()
        s.refused("select portfolio.set_today_portfolio(%s)", (ids["Play"],))


def test_the_down_script_removes_the_flag_and_leaves_every_portfolio(s) -> None:
    owner, ids = owner_with_portfolios(s, "Core", "Play")
    s.conn.execute("select portfolio.set_today_portfolio(%s)", (ids["Core"],))
    rows = "select id, user_id, name, created_at from portfolio.portfolios order by id"
    before = s.rows(rows)
    assert len(before) == 2
    s.admin()
    assert s.rows(HAS_COLUMN) == [(True, True, True)], "the migration is not applied where the tests run"
    s.conn.execute("set constraints all immediate")  # no check is left waiting: a table with one cannot be altered
    s.conn.execute(DOWN.read_text(encoding="utf-8"))
    assert s.rows(HAS_COLUMN) == [(False, False, False)], f"the down script left something behind: {s.rows(HAS_COLUMN)}"
    s.user(owner)
    assert s.rows(rows) == before, "the down script changed or lost a portfolio row"
    s.admin()
    s.conn.execute(UP.read_text(encoding="utf-8"))
    assert s.rows(HAS_COLUMN) == [(True, True, True)]
    s.user(owner)
    assert s.rows(rows) == before, "the migration changed or lost a portfolio row"
    assert s.rows(FLAGGED) == []  # applied to existing portfolios it flags none of them
