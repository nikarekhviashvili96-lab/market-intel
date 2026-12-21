"""SPEC-0005 AC-501 — the owner's Watchlist and portfolios: only the owner reads or changes them; the daily job sees
the tracked tickers only; a viewer never sees an owner-only registry row; quotes are owner-only and append-only."""

from __future__ import annotations

import base64
import datetime
import hashlib
import hmac
import json
import os
import threading
import time
import uuid

import httpx
import psycopg
import pytest

TABLES = [
    "portfolio.watchlist", "portfolio.watchlists", "portfolio.portfolios", "portfolio.lots",
    "portfolio.asset_classes", "portfolio.targets", "portfolio.ips", "portfolio.ips_ranges",  # + SPEC-0014
]
BENCHMARKS = {"SPY", "AGG", "HYG", "IEUR", "IEMG", "EMB", "GLD", "BIL", "EWU", "EFA", "EWJ"}  # + SPEC-0010


def owner_with_records(s) -> tuple[uuid.UUID, uuid.UUID]:
    """An owner who tracks TESTA (registered through track_symbol) in the Watchlist and holds one lot of it."""
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    s.conn.execute("select portfolio.track_symbol('TESTA', 'Test A Corp')")
    s.conn.execute("insert into portfolio.watchlist (symbol) values ('TESTA')")
    pid = s.rows("insert into portfolio.portfolios (name) values ('Core') returning id")[0][0]
    s.conn.execute(
        "insert into portfolio.lots (portfolio_id, symbol, quantity, buy_price, buy_date)"
        " values (%s, 'TESTA', 10, 100, '2026-01-05')",
        (pid,),
    )
    return owner, pid


def test_the_owner_reads_changes_and_deletes_their_records(s) -> None:
    owner, pid = owner_with_records(s)
    s.user(owner)
    assert s.rows("select symbol from portfolio.watchlist") == [("TESTA",)]
    s.conn.execute("update portfolio.portfolios set name = 'Renamed' where id = %s", (pid,))
    s.conn.execute("update portfolio.lots set quantity = 12")
    assert s.rows("select name from portfolio.portfolios") == [("Renamed",)]
    s.conn.execute("delete from portfolio.portfolios where id = %s", (pid,))
    assert s.rows("select count(*) from portfolio.lots") == [(0,)]  # the lots go with their portfolio
    s.conn.execute("delete from portfolio.watchlist")
    assert s.rows("select count(*) from portfolio.watchlist") == [(0,)]


def test_a_lot_dated_in_the_future_or_in_someone_elses_portfolio_is_refused(s) -> None:
    owner, pid = owner_with_records(s)
    s.user(owner)
    s.refused(
        "insert into portfolio.lots (portfolio_id, symbol, quantity, buy_price, buy_date)"
        " values (%s, 'TESTA', 1, 1, current_date + 1)",
        (pid,),
    )
    s.refused(
        "insert into portfolio.lots (portfolio_id, symbol, quantity, buy_price, buy_date)"
        " values (%s, 'TESTA', 1, 1, '2026-01-05')",
        (uuid.uuid4(),),
        error=psycopg.Error,
    )
    s.refused(
        "insert into portfolio.lots (portfolio_id, symbol, quantity, buy_price, buy_date)"
        " values (%s, 'TESTA', 0, 1, '2026-01-05')",
        (pid,),
        error=psycopg.errors.CheckViolation,
    )


@pytest.mark.parametrize("who", ["viewer", "no-role", "anon", "ai_reader", "ingest_writer"])
def test_nobody_else_reads_or_writes_the_owners_records(s, who: str) -> None:
    _, pid = owner_with_records(s)
    if who == "viewer":
        s.user(s.new_account())  # the first accounts become viewers
    elif who == "no-role":
        account = s.new_account()
        s.admin()
        s.conn.execute("delete from core.user_roles where user_id = %s", (account,))
        s.user(account)
    elif who == "anon":
        s.anon()
    else:
        s.role(who)
    for table in TABLES:
        try:
            with s.conn.transaction():
                assert s.rows(f"select * from {table}") == [], table  # RLS: no rows
        except psycopg.errors.InsufficientPrivilege:
            pass  # no grant at all: refused outright
    for sql in (
        "insert into portfolio.watchlist (symbol) values ('TESTA')",
        "insert into portfolio.portfolios (name) values ('Mine')",
        "insert into portfolio.asset_classes (symbol, asset_class) values ('TESTA', 'cash')",
        f"insert into portfolio.targets (portfolio_id, asset_class, target_pct) values ('{pid}', 'cash', 10)",
        f"insert into portfolio.ips (portfolio_id, max_volatility_pct) values ('{pid}', 15)",
        f"insert into portfolio.ips_ranges (portfolio_id, asset_class, min_pct, max_pct) values ('{pid}', 'cash', 0, 10)",
    ):
        s.refused(sql, error=psycopg.Error)  # no grant, or the row fails the owner-only check
    for sql in ("update portfolio.lots set quantity = 1", "delete from portfolio.portfolios"):
        try:
            with s.conn.transaction():
                touched = s.conn.execute(sql).rowcount
        except psycopg.errors.InsufficientPrivilege:
            continue  # no grant at all
        assert touched == 0, f"{who}: {sql} changed {touched} rows"  # RLS hides every row
    s.admin()
    assert s.rows("select count(*) from portfolio.lots where portfolio_id = %s", (pid,)) == [(1,)]
    assert s.rows("select name from portfolio.portfolios where id = %s", (pid,)) == [("Core",)]


def test_the_job_sees_tracked_tickers_only(s) -> None:
    owner_with_records(s)
    s.role("ingest_writer")
    tracked = {r[0] for r in s.rows("select symbol from portfolio.tracked_symbols")}
    assert tracked == {"TESTA"} | BENCHMARKS  # SPEC-0007 REQ-702: the benchmark ETFs keep 10 years too
    s.refused("select quantity from portfolio.lots")
    s.user(s.new_account())
    s.refused("select symbol from portfolio.tracked_symbols")


def test_only_the_owner_registers_tickers_and_viewers_never_see_them(s) -> None:
    owner_with_records(s)
    viewer = s.new_account()
    s.user(viewer)
    s.refused("select portfolio.track_symbol('TESTB', 'x')")
    assert s.rows("select id from core.series where id = 'TESTA'") == []  # owner-only row
    assert s.rows("select id from core.series where id = 'DGS10'") == [("DGS10",)]
    s.admin()
    owner = s.rows("select user_id from core.user_roles where role = 'owner'")[0][0]
    s.user(owner)
    assert s.rows("select owner_only, source_id from core.series where id = 'TESTA'") == [(True, "yahoo")]
    s.refused("select portfolio.track_symbol('DGS10', 'x')", error=psycopg.errors.UniqueViolation)
    s.refused("select portfolio.track_symbol('bad ticker', 'x')", error=psycopg.errors.InvalidParameterValue)
    s.conn.execute("select portfolio.track_symbol('SPY', 'x')")  # already a price series: nothing changes
    assert s.rows("select owner_only from core.series where id = 'SPY'") == [(False,)]


def test_a_viewer_never_reads_an_owner_only_tickers_prices_even_from_a_shareable_source(s) -> None:
    owner_with_records(s)
    s.admin()
    run = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result) values (%s, 'fred', now(), now(), 'success')",
        (run,),
    )
    s.conn.execute(  # a TESTA row tagged with the shareable FRED source: only owner_only can hide it
        "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
        " values ('TESTA', '2026-11-27', 101, now(), 'fred', %s)",
        (run,),
    )
    s.user(s.new_account())
    assert s.rows("select * from markets.observations_latest where series_id = 'TESTA'") == []
    assert s.rows("select count(*) from markets.observations_latest where series_id = 'DGS10'")[0][0] >= 0


def test_quotes_are_owner_only_and_append_only(s) -> None:
    owner, _ = owner_with_records(s)
    s.role("ingest_writer")
    s.conn.execute(
        "insert into markets.quotes (series_id, as_of, source_id, currency, market_cap, low_52w, high_52w)"
        " values ('TESTA', now(), 'yahoo', 'USD', 1000000, 80, 120)"
    )
    s.user(owner)
    assert s.rows("select currency, low_52w from markets.quotes_latest where series_id = 'TESTA'") == [("USD", 80)]
    s.user(s.new_account())
    assert s.rows("select * from markets.quotes_latest") == []
    s.admin()
    s.refused("update markets.quotes set currency = 'EUR'", error=psycopg.errors.RaiseException)
    s.refused("delete from markets.quotes", error=psycopg.errors.RaiseException)


def test_named_watchlists_are_the_owners_own_and_general_stays(s) -> None:  # SPEC-0006 AC-601
    owner, _ = owner_with_records(s)
    s.user(owner)
    general = s.rows("select id from portfolio.watchlists where is_default")[0][0]
    assert s.rows("select watchlist_id from portfolio.watchlist where symbol = 'TESTA'") == [(general,)]
    mag = s.rows("insert into portfolio.watchlists (name) values ('MAG7') returning id")[0][0]
    s.conn.execute("insert into portfolio.watchlist (watchlist_id, symbol) values (%s, 'TESTA')", (mag,))
    assert s.rows("select count(*) from portfolio.watchlist where symbol = 'TESTA'") == [(2,)]  # one ticker, two lists
    assert s.conn.execute("delete from portfolio.watchlists where id = %s", (general,)).rowcount == 0  # General stays
    s.conn.execute("delete from portfolio.watchlists where id = %s", (mag,))
    assert s.rows("select watchlist_id from portfolio.watchlist") == [(general,)]  # only MAG7's row went
    s.admin()  # another account's list, made behind RLS: the owner may not put a row into it
    other = s.new_account()
    foreign = s.rows("insert into portfolio.watchlists (user_id, name) values (%s, 'Theirs') returning id", (other,))[0][0]
    s.user(owner)
    s.refused("insert into portfolio.watchlist (watchlist_id, symbol) values (%s, 'TESTA')", (foreign,), error=psycopg.Error)
    s.user(other)  # a viewer reads no list, not even one stored under their own id
    assert s.rows("select * from portfolio.watchlists") == []
    s.refused("insert into portfolio.watchlists (name) values ('Mine')", error=psycopg.Error)


def test_existing_watchlist_rows_move_into_general(s) -> None:  # SPEC-0006 AC-602
    owner, _ = owner_with_records(s)
    s.admin()  # the table as it was before the migration: rows without a list, no General yet
    s.conn.execute("alter table portfolio.watchlist drop constraint watchlist_pkey")
    s.conn.execute("alter table portfolio.watchlist alter column watchlist_id drop not null")
    s.conn.execute("alter table portfolio.watchlist disable trigger watchlist_default_list")
    s.conn.execute("update portfolio.watchlist set watchlist_id = null")
    s.conn.execute("delete from portfolio.watchlists")
    s.conn.execute("insert into portfolio.watchlist (user_id, symbol) values (%s, 'SPY')", (owner,))
    s.conn.execute("select portfolio.adopt_into_general()")  # what the migration ran
    rows = s.rows(
        "select w.symbol, l.name, l.is_default from portfolio.watchlist w join portfolio.watchlists l on l.id = w.watchlist_id"
        " order by w.symbol"
    )
    assert rows == [("SPY", "General", True), ("TESTA", "General", True)]
    assert s.rows("select count(*) from portfolio.watchlist where watchlist_id is null") == [(0,)]


def test_class_overrides_and_targets_are_the_owners_own(s) -> None:  # SPEC-0007 AC-702
    owner, pid = owner_with_records(s)
    s.user(owner)
    s.conn.execute("insert into portfolio.asset_classes (symbol, asset_class) values ('TESTA', 'em_equity')")
    s.conn.execute("insert into portfolio.targets (portfolio_id, asset_class, target_pct) values (%s, 'cash', 10)", (pid,))
    s.conn.execute("update portfolio.targets set target_pct = 15 where portfolio_id = %s", (pid,))
    assert s.rows("select asset_class from portfolio.asset_classes") == [("em_equity",)]
    assert s.rows("select target_pct from portfolio.targets") == [(15,)]
    s.refused(
        "insert into portfolio.asset_classes (symbol, asset_class) values ('TESTA', 'crypto')",
        error=psycopg.Error,
    )
    s.refused(
        "insert into portfolio.targets (portfolio_id, asset_class, target_pct) values (%s, 'cash', 101)",
        (pid,),
        error=psycopg.Error,
    )
    other = s.new_account()
    s.admin()  # one owner at a time: the role moves to another account, which still cannot use the first one's portfolio
    s.conn.execute("update core.user_roles set role = 'viewer' where user_id = %s", (owner,))
    s.make_owner(other)
    s.user(other)
    s.refused(
        "insert into portfolio.targets (portfolio_id, asset_class, target_pct) values (%s, 'us_equity', 50)",
        (pid,),
        error=psycopg.Error,
    )
    assert s.rows("select * from portfolio.targets") == []
    s.user(s.new_account())  # a viewer reads the benchmark list (public ETFs) but no owner row
    assert {r[0] for r in s.rows("select symbol from markets.benchmark_etfs")} == BENCHMARKS


def test_ips_limits_are_the_owners_own(s) -> None:  # SPEC-0014 AC-1404
    owner, pid = owner_with_records(s)
    s.user(owner)
    s.conn.execute("insert into portfolio.ips (portfolio_id, max_volatility_pct, max_drawdown_pct) values (%s, 15, 25)", (pid,))
    s.conn.execute(
        "insert into portfolio.ips_ranges (portfolio_id, asset_class, min_pct, max_pct) values (%s, 'us_equity', 40, 60)", (pid,)
    )
    s.conn.execute("update portfolio.ips set max_volatility_pct = 12 where portfolio_id = %s", (pid,))
    assert s.rows("select max_volatility_pct, max_drawdown_pct from portfolio.ips") == [(12, 25)]
    for sql in (
        "insert into portfolio.ips_ranges (portfolio_id, asset_class, min_pct, max_pct) values (%s, 'cash', 20, 10)",
        "insert into portfolio.ips_ranges (portfolio_id, asset_class, min_pct, max_pct) values (%s, 'crypto', 0, 10)",
        "update portfolio.ips set max_drawdown_pct = 0 where portfolio_id = %s",
    ):
        s.refused(sql, (pid,), error=psycopg.Error)
    other = s.new_account()
    s.admin()  # the owner role moves to another account, which cannot set limits on the first one's portfolio
    s.conn.execute("update core.user_roles set role = 'viewer' where user_id = %s", (owner,))
    s.make_owner(other)
    s.user(other)
    s.refused("insert into portfolio.ips (portfolio_id, max_volatility_pct) values (%s, 10)", (pid,), error=psycopg.Error)
    s.refused(
        "insert into portfolio.ips_ranges (portfolio_id, asset_class, min_pct, max_pct) values (%s, 'cash', 0, 5)", (pid,), error=psycopg.Error
    )
    assert s.rows("select * from portfolio.ips") == []
    s.admin()
    assert s.rows("select count(*) from portfolio.ips_ranges where portfolio_id = %s", (pid,)) == [(1,)]


# ---- SPEC-0010 REQ-1011, REQ-1013: a ticker's currency and exchange, the rate series it brings, indices watch-only

def test_a_pence_ticker_registers_pounds_and_its_nbg_rate(s) -> None:
    owner, pid = owner_with_records(s)
    s.user(owner)
    s.conn.execute("select portfolio.track_symbol('BGEO.L', 'Lion Finance Group PLC', 'GBp', 'LSE', 'EQUITY')")
    assert s.rows("select quote_currency, currency, exchange, instrument_type from core.series where id = 'BGEO.L'") == [
        ("GBp", "GBP", "LSE", "EQUITY")]
    assert s.rows("select source_id, owner_only from core.series where id = 'NBGGELGBP'") == [("nbg", False)]
    assert s.rows("select currency from core.series where id = 'TESTA'") == [("USD",)]  # the default
    s.conn.execute(
        "insert into portfolio.lots (portfolio_id, symbol, quantity, buy_price, buy_date)"
        " values (%s, 'BGEO.L', 10, 98.5, '2026-03-02')", (pid,))


def test_a_currency_nbg_lacks_uses_the_ecb_and_an_unknown_one_is_refused(s) -> None:
    owner, _ = owner_with_records(s)
    s.user(owner)
    s.conn.execute("select portfolio.track_symbol('WALMEX.MX', 'Walmart de Mexico', 'MXN', 'MEX', 'EQUITY')")
    assert {r[0] for r in s.rows("select id from core.series where source_id = 'ecb'")} == {"ECBEURMXN", "ECBEURUSD"}
    s.refused("select portfolio.track_symbol('2330.TW', 'TSMC', 'TWD', 'TAI', 'EQUITY')",
              error=psycopg.errors.InvalidParameterValue)
    assert s.rows("select count(*) from core.series where id = '2330.TW'") == [(0,)]


def test_an_index_is_watched_but_never_held(s) -> None:
    owner, pid = owner_with_records(s)
    s.user(owner)
    s.conn.execute("select portfolio.watch_symbol(null, '^FTSE', 'FTSE 100', 'GBP', 'FGI', 'INDEX')")
    assert s.rows("select instrument_type from core.series where id = '^FTSE'") == [("INDEX",)]
    s.refused(
        "insert into portfolio.lots (portfolio_id, symbol, quantity, buy_price, buy_date)"
        " values (%s, '^FTSE', 1, 1, '2026-01-05')", (pid,))
    s.refused("select portfolio.track_symbol('BTC-USD', 'Bitcoin', 'USD', 'CCC', 'CRYPTOCURRENCY')",
              error=psycopg.errors.InvalidParameterValue)


def test_the_logo_profile_is_kept_at_add_by_the_owner_only(s) -> None:  # logos at Add (owner, 2026-12-12)
    owner, _ = owner_with_records(s)
    s.user(owner)
    s.conn.execute("select portfolio.set_logo_profile('TESTA', 'https://www.testa.example', null)")
    s.conn.execute("select portfolio.set_logo_profile('TESTA', null, 'Test Funds')")  # a missing value keeps the stored one
    assert s.rows("select website, fund_family from core.series where id = 'TESTA'") == [
        ("https://www.testa.example", "Test Funds")]
    s.refused("select portfolio.set_logo_profile('TESTA', 'javascript:alert(1)', null)",
              error=psycopg.errors.InvalidParameterValue)
    s.conn.execute("select portfolio.set_logo_profile('DGS10', 'https://fred.example', null)")  # not a price series
    assert s.rows("select website from core.series where id = 'DGS10'") == [(None,)]
    s.user(s.new_account())  # a viewer
    s.refused("select portfolio.set_logo_profile('SPY', 'https://evil.example', null)")
    s.anon()
    s.refused("select portfolio.set_logo_profile('SPY', 'https://evil.example', null)")


def test_the_job_writes_only_the_logo_profile_of_the_registry(s) -> None:
    owner_with_records(s)
    s.role("ingest_writer")
    s.conn.execute("update core.series set website = 'https://www.ssga.com', fund_family = 'State Street' where id = 'SPY'")
    assert s.rows("select website, fund_family from core.series where id = 'SPY'") == [
        ("https://www.ssga.com", "State Street")]
    s.refused("update core.series set title = 'x' where id = 'SPY'")
    s.refused("update core.series set website = 'not a site' where id = 'SPY'", error=psycopg.errors.CheckViolation)
    s.refused("delete from core.series where id = 'SPY'")


# ---- SPEC-0015 / ADR-0105: recorded sales (AC-1506) and the raw close beside the adjusted close
# These access tests end in a rollback, so the holding check — which fires at the end of the transaction — never runs
# in them; it has its own tests further down.

SALE = (
    "insert into portfolio.sales (portfolio_id, symbol, quantity, sale_price, sale_date)"
    " values (%s, 'TESTA', 4, 112, '2026-02-02')"
)
SALE_OPERATIONS = {
    "select": "select id from portfolio.sales",
    "insert": SALE,
    "update": "update portfolio.sales set quantity = 1",
    "delete": "delete from portfolio.sales",
}


def owner_with_a_sale(s) -> tuple[uuid.UUID, uuid.UUID, uuid.UUID]:
    """The owner of owner_with_records (10 TESTA bought on 2026-01-05) with one sale of 4 on 2026-02-02."""
    owner, pid = owner_with_records(s)
    s.user(owner)
    sale = s.rows(SALE + " returning id", (pid,))[0][0]
    return owner, pid, sale


def test_the_owner_reads_adds_changes_and_deletes_their_own_sales(s) -> None:  # AC-1506, the owner's row
    owner, pid, sale = owner_with_a_sale(s)
    s.user(owner)
    assert s.rows("select id, user_id, quantity, sale_price, sale_date::text from portfolio.sales") == [
        (sale, owner, 4, 112, "2026-02-02")]
    assert s.conn.execute(SALE, (pid,)).rowcount == 1  # insert
    assert s.conn.execute("update portfolio.sales set quantity = 3 where id = %s", (sale,)).rowcount == 1
    assert s.conn.execute("delete from portfolio.sales where id <> %s", (sale,)).rowcount == 1
    assert s.rows("select quantity from portfolio.sales") == [(3,)]
    s.conn.execute("delete from portfolio.portfolios where id = %s", (pid,))
    assert s.rows("select count(*) from portfolio.sales") == [(0,)]  # the sales go with their portfolio


def test_a_sale_in_the_future_of_an_index_or_in_someone_elses_portfolio_is_refused(s) -> None:  # REQ-1501
    owner, pid, _ = owner_with_a_sale(s)
    s.user(owner)
    insert = "insert into portfolio.sales (portfolio_id, symbol, quantity, sale_price, sale_date) values (%s, %s, %s, %s, {})"
    s.refused(insert.format("current_date + 1"), (pid, "TESTA", 1, 1))  # the policy: never in the future
    s.conn.execute(insert.format("current_date"), (pid, "TESTA", 1, 1))  # today is allowed
    s.conn.execute("select portfolio.watch_symbol(null, '^FTSE', 'FTSE 100', 'GBP', 'FGI', 'INDEX')")
    s.refused(insert.format("'2026-02-02'"), (pid, "^FTSE", 1, 1))  # the policy: an index is never held, so never sold
    s.refused(insert.format("'2026-02-02'"), (uuid.uuid4(), "TESTA", 1, 1), error=psycopg.Error)  # no such portfolio
    s.refused(insert.format("'2026-02-02'"), (pid, "TESTA", 0, 1), error=psycopg.errors.CheckViolation)
    s.refused(insert.format("'2026-02-02'"), (pid, "TESTA", 1, 0), error=psycopg.errors.CheckViolation)
    s.refused(insert.format("'1969-12-31'"), (pid, "TESTA", 1, 1), error=psycopg.errors.CheckViolation)
    s.refused("update portfolio.sales set sale_date = current_date + 1")  # an edit meets the same rule
    s.admin()  # another account's portfolio, made behind RLS: the owner may not put a sale into it
    other = s.new_account()
    foreign = s.rows("insert into portfolio.portfolios (user_id, name) values (%s, 'Theirs') returning id", (other,))[0][0]
    s.user(owner)
    s.refused(insert.format("'2026-02-02'"), (foreign, "TESTA", 1, 1))
    s.refused("update portfolio.sales set portfolio_id = %s", (foreign,))
    s.refused(  # nor a sale stored under someone else's id
        "insert into portfolio.sales (portfolio_id, user_id, symbol, quantity, sale_price, sale_date)"
        " values (%s, %s, 'TESTA', 1, 1, '2026-02-02')", (pid, other))


@pytest.mark.parametrize("operation", ["select", "insert", "update", "delete"])
@pytest.mark.parametrize("who", ["another-owner", "viewer", "no-role", "anon", "ingest_writer", "ai_reader"])
def test_nobody_else_reads_or_writes_the_owners_sales(s, who: str, operation: str) -> None:  # AC-1506
    """One assertion per role and operation. anon, ingest_writer and ai_reader have no grant: permission denied on all
    four. Another owner, a viewer and an account without a role read 0 rows, change 0 rows, and cannot insert."""
    owner, pid, sale = owner_with_a_sale(s)
    if who == "another-owner":  # one owner at a time: the role moves to another account
        other = s.new_account()
        s.admin()
        s.conn.execute("update core.user_roles set role = 'viewer' where user_id = %s", (owner,))
        s.make_owner(other)
        s.user(other)
        assert s.rows("select core.app_role()") == [("owner",)]
    elif who == "viewer":
        s.user(s.new_account())  # the first accounts become viewers
    elif who == "no-role":
        account = s.new_account()
        s.admin()
        s.conn.execute("delete from core.user_roles where user_id = %s", (account,))
        s.user(account)
    elif who == "anon":
        s.anon()
    else:
        s.role(who)
    sql = SALE_OPERATIONS[operation]
    params = (pid,) if operation == "insert" else ()
    if who in ("anon", "ingest_writer", "ai_reader"):
        s.refused(sql, params)  # permission denied: no grant at all
    elif operation == "insert":
        s.refused(sql, params)  # the row fails the owner-only check: it is not their portfolio
    elif operation == "select":
        assert s.rows(sql) == [], f"{who} reads someone else's sales"
    else:
        touched = s.conn.execute(sql).rowcount
        assert touched == 0, f"{who}: {sql} changed {touched} rows"  # RLS hides every row
    s.admin()
    assert s.rows("select id, quantity from portfolio.sales where portfolio_id = %s", (pid,)) == [(sale, 4)], (
        f"{who}/{operation}: the owner's sale is not as it was")


def test_the_job_still_sees_tickers_only_and_no_sale(s) -> None:  # ADR-0105 decision 1: tracked_symbols is unchanged
    owner_with_a_sale(s)
    s.role("ingest_writer")
    assert "TESTA" in {r[0] for r in s.rows("select symbol from portfolio.tracked_symbols")}
    s.refused("select quantity from portfolio.sales")


def test_a_viewer_never_reads_an_owner_only_tickers_price_basis_even_from_a_shareable_source(s) -> None:
    owner, _ = owner_with_records(s)
    s.admin()
    run = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result) values (%s, 'fred', now(), now(), 'success')",
        (run,),
    )
    s.conn.execute(  # TESTA and DGS10 rows tagged with the shareable FRED source: only owner_only can hide TESTA's
        "insert into markets.price_basis (series_id, observation_date, raw_close, split_ratio, dividend, as_of, source_id, run_id)"
        " values ('TESTA', '2026-11-27', 101, 2, 0.25, now(), 'fred', %s), ('DGS10', '2026-11-27', 4.1, 1, 0, now(), 'fred', %s)",
        (run, run),
    )
    s.user(s.new_account())  # a viewer
    for relation in ("markets.price_basis", "markets.price_basis_latest"):
        seen = {r[0] for r in s.rows(f"select series_id from {relation}")}
        assert seen == {"DGS10"}, f"a viewer reads {seen} from {relation}"
    s.user(owner)
    for relation in ("markets.price_basis", "markets.price_basis_latest"):
        seen = {r[0] for r in s.rows(f"select series_id from {relation}")}
        assert seen == {"DGS10", "TESTA"}, f"the owner reads {seen} from {relation}"


# ---- SPEC-0015 / ADR-0105 decision 2: the holding check (PLAN-0003 T3; AC-1505, AC-1510, AC-1513, AC-1519)
#
# The check fires at the END OF THE TRANSACTION, and every test here ends in a rollback, which would never reach it.
# So a "save" below is the change followed by `set constraints all immediate`: that statement runs, at once, every
# check that is waiting for the commit — the same checks, on the same rows, that COMMIT would run. Change and check
# sit in one savepoint, so a refusal undoes the change, as a failed commit does. One test further down
# (two connections at once) really commits.

CHECK_CODE = "PF001"  # PLAN-0003 T1; web/lib/check-message.ts shows the sentence of this code and of no other
NOT_LOADED = "split data for this ticker is not loaded yet"
SELL = "insert into portfolio.sales (portfolio_id, symbol, quantity, sale_price, sale_date) values (%s, %s, %s, 100, %s)"


def you_hold(n: str) -> str:
    return f"You hold {n} on that date"


def price_basis(s, symbol: str, rows: list[tuple], age: str = "0 hours") -> None:
    """Price-basis rows (date, split ratio) for a symbol, stored `age` ago. Leaves the session as the database admin."""
    s.admin()
    run = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result) values (%s, 'yahoo', now(), now(), 'success')",
        (run,),
    )
    for day, ratio in rows:
        s.conn.execute(
            "insert into markets.price_basis (series_id, observation_date, raw_close, split_ratio, dividend, as_of, source_id, run_id)"
            " values (%s, %s, 100, %s, 0, now() - %s::interval, 'yahoo', %s)",
            (symbol, day, ratio, age, run),
        )


def holder(s, lots: list[tuple], basis_from: str | None = "2025-12-01", splits: tuple = ()) -> tuple[uuid.UUID, uuid.UUID]:
    """An owner with one portfolio holding the given TESTA lots (quantity, buy date). TESTA's price-basis rows start at
    `basis_from` (None: the ticker has none) and carry the given splits (ex-date, ratio). Returns owner and portfolio;
    the session is left signed in as the owner."""
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    s.conn.execute("select portfolio.track_symbol('TESTA', 'Test A Corp')")
    pid = s.rows("insert into portfolio.portfolios (name) values ('Core') returning id")[0][0]
    for quantity, day in lots:
        s.conn.execute(
            "insert into portfolio.lots (portfolio_id, symbol, quantity, buy_price, buy_date) values (%s, 'TESTA', %s, 100, %s)",
            (pid, quantity, day),
        )
    if basis_from is not None:
        price_basis(s, "TESTA", [(basis_from, 1), *splits])
    s.user(owner)
    return owner, pid


def save(s, sql: str, params: tuple = ()) -> None:
    """The change and the checks its commit would run — both, or (on a refusal) neither."""
    with s.conn.transaction():
        s.conn.execute(sql, params)
        s.conn.execute("set constraints all immediate")
        s.conn.execute("set constraints all deferred")


def refused_with(s, sentence: str, sql: str, params: tuple = ()) -> None:
    """The save is refused by the holding check: its code and exactly its sentence, and nothing is stored."""
    before = s.rows("select count(*) from portfolio.sales") + s.rows("select count(*), sum(quantity) from portfolio.lots")
    try:
        save(s, sql, params)
    except psycopg.Error as error:
        seen = (error.sqlstate, error.diag.message_primary)
        assert seen == (CHECK_CODE, sentence), f"{sql} {params}: refused with {seen!r}, expected {(CHECK_CODE, sentence)!r}"
    else:
        pytest.fail(f"{sql} {params}: accepted, expected the refusal {sentence!r}; sales now: {sales_of(s)}")
    after = s.rows("select count(*) from portfolio.sales") + s.rows("select count(*), sum(quantity) from portfolio.lots")
    assert after == before, f"a refused save left a change behind: {before} -> {after}"


def sales_of(s) -> list[tuple]:
    return s.rows("select symbol, quantity, sale_date::text from portfolio.sales order by sale_date, quantity")


def would_accept(s, pid: uuid.UUID, quantity: object, day: str, symbol: str = "TESTA") -> None:
    """The sale is accepted by its commit-time check — and then taken back, so the next case starts from the same holding."""
    try:
        with s.conn.transaction() as trial:
            s.conn.execute(SELL, (pid, symbol, quantity, day))
            s.conn.execute("set constraints all immediate")
            s.conn.execute("set constraints all deferred")
            raise psycopg.Rollback(trial)
    except psycopg.Error as error:
        pytest.fail(f"a sale of {quantity} {symbol} on {day} was refused: {error.sqlstate} {error.diag.message_primary!r}")


def test_h10_after_the_split_5_and_20_pass_and_25_is_refused_you_hold_20(s) -> None:  # AC-1513
    _, pid = holder(s, [(10, "2026-01-05")], splits=(("2026-02-02", 2),))  # buy 10, then a 2:1 split: 20 held
    would_accept(s, pid, 5, "2026-03-02")
    would_accept(s, pid, 20, "2026-03-02")
    refused_with(s, you_hold("20"), SELL, (pid, "TESTA", 25, "2026-03-02"))
    refused_with(s, you_hold("20"), SELL, (pid, "TESTA", "20.0001", "2026-03-02"))
    assert sales_of(s) == []
    save(s, SELL, (pid, "TESTA", 5, "2026-03-02"))  # the 5 of the spec's case stays; 15 are left
    would_accept(s, pid, 15, "2026-03-03")
    refused_with(s, you_hold("15"), SELL, (pid, "TESTA", 16, "2026-03-03"))


def test_h17_on_the_ex_date_30_pass_and_31_is_refused_you_hold_30(s) -> None:  # AC-1519
    x = "2026-02-03"  # the ex-date: an entry dated before it is doubled, an entry dated on it is not
    _, pid = holder(s, [(10, "2026-02-02"), (10, x)], splits=((x, 2),))
    would_accept(s, pid, 30, x)
    refused_with(s, you_hold("30"), SELL, (pid, "TESTA", 31, x))
    would_accept(s, pid, 10, "2026-02-02")  # the day before x only the first 10 exist, in that day's shares
    refused_with(s, you_hold("10"), SELL, (pid, "TESTA", 11, "2026-02-02"))
    save(s, SELL, (pid, "TESTA", 4, "2026-02-02"))  # a sale of 4 dated before x counts as 8 of the 30 on x
    would_accept(s, pid, 22, x)
    refused_with(s, you_hold("22"), SELL, (pid, "TESTA", 23, x))


def test_h18_ten_bought_before_a_2_for_1_split_15_pass_and_25_is_refused(s) -> None:  # REQ-1501's own example
    _, pid = holder(s, [(10, "2026-01-05")], splits=(("2026-02-02", "2.0"),))  # the ratio as a source writes it
    would_accept(s, pid, 15, "2026-02-02")  # on the ex-date itself the 20 are already held
    would_accept(s, pid, 15, "2026-03-02")
    refused_with(s, you_hold("20"), SELL, (pid, "TESTA", 25, "2026-03-02"))  # "20", never "20.0"
    would_accept(s, pid, 10, "2026-01-30")  # before the split only 10 are held, in that date's shares
    refused_with(s, you_hold("10"), SELL, (pid, "TESTA", 15, "2026-01-30"))


def test_the_check_reads_the_newest_vintage_of_a_split_and_a_reverse_split(s) -> None:  # ADR-0105 decision 3
    owner, pid = holder(s, [(10, "2026-01-05")])
    price_basis(s, "TESTA", [("2026-02-02", 3)], age="2 hours")  # first stored as 3:1 ...
    s.user(owner)
    refused_with(s, you_hold("30"), SELL, (pid, "TESTA", 31, "2026-03-02"))
    price_basis(s, "TESTA", [("2026-02-02", 2)], age="1 hour")  # ... then corrected by the source to 2:1
    s.user(owner)
    refused_with(s, you_hold("20"), SELL, (pid, "TESTA", 21, "2026-03-02"))
    price_basis(s, "TESTA", [("2026-02-02", 1)])  # ... and at last to "no split that day"
    s.user(owner)
    refused_with(s, you_hold("10"), SELL, (pid, "TESTA", 11, "2026-03-02"))
    price_basis(s, "TESTA", [("2026-02-10", "0.5")])  # a 1:2 reverse split: 5 held after it
    s.user(owner)
    would_accept(s, pid, 5, "2026-03-02")
    refused_with(s, you_hold("5"), SELL, (pid, "TESTA", 6, "2026-03-02"))


def test_a_sale_before_the_first_buy_is_refused(s) -> None:  # AC-1505
    _, pid = holder(s, [(10, "2026-01-05")])
    refused_with(s, you_hold("0"), SELL, (pid, "TESTA", 1, "2026-01-02"))
    would_accept(s, pid, 10, "2026-01-05")  # on the buy's own date it is held


def test_an_edit_or_delete_of_a_buy_under_a_later_sale_is_refused(s) -> None:  # AC-1505
    _, pid = holder(s, [(10, "2026-01-05")])
    save(s, SELL, (pid, "TESTA", 8, "2026-02-02"))
    refused_with(s, you_hold("5"), "update portfolio.lots set quantity = 5")  # 5 would be held under a sale of 8
    refused_with(s, you_hold("0"), "delete from portfolio.lots")
    refused_with(s, you_hold("0"), "update portfolio.lots set buy_date = '2026-02-03'")  # the buy moved after the sale
    refused_with(s, you_hold("7"), SELL, (pid, "TESTA", 3, "2026-01-10"))  # an earlier sale under the later one: 7 left for it
    refused_with(s, you_hold("10"), "update portfolio.sales set quantity = 11")  # the sale itself grown past the buy
    save(s, "update portfolio.lots set quantity = 8")  # shrinking the buy exactly to what was sold is allowed
    save(s, "update portfolio.sales set quantity = 2")  # the sale must be changed first ...
    save(s, "update portfolio.lots set quantity = 2")  # ... then the buy can follow
    assert s.rows("select quantity from portfolio.lots") == [(2,)]
    save(s, "delete from portfolio.sales")
    save(s, "delete from portfolio.lots")  # with no sale left, the buy can go
    assert s.rows("select count(*) from portfolio.lots") == [(0,)]


def test_two_sales_of_10_on_one_day_against_15_the_second_is_refused(s) -> None:  # ADR-0105 verification
    _, pid = holder(s, [(15, "2026-01-05")])
    refused_with(  # both in one statement: together they exceed the holding
        s, you_hold("5"),
        "insert into portfolio.sales (portfolio_id, symbol, quantity, sale_price, sale_date)"
        " values (%s, 'TESTA', 10, 100, '2026-02-02'), (%s, 'TESTA', 10, 100, '2026-02-02')", (pid, pid))
    save(s, SELL, (pid, "TESTA", 10, "2026-02-02"))
    refused_with(s, you_hold("5"), SELL, (pid, "TESTA", 10, "2026-02-02"))
    would_accept(s, pid, 5, "2026-02-02")
    assert sales_of(s) == [("TESTA", 10, "2026-02-02")]


def test_buy_20_sell_20_is_accepted(s) -> None:  # a sale of everything held: the balance is exactly 0
    _, pid = holder(s, [(20, "2026-01-05")])
    save(s, SELL, (pid, "TESTA", 20, "2026-02-02"))
    assert sales_of(s) == [("TESTA", 20, "2026-02-02")]
    refused_with(s, you_hold("0"), SELL, (pid, "TESTA", 1, "2026-02-02"))
    refused_with(s, you_hold("0"), SELL, (pid, "TESTA", 1, "2026-03-02"))


def test_a_buy_or_a_sale_moved_to_another_portfolio_or_symbol_is_refused(s) -> None:  # ADR-0105 verification
    owner, pid = holder(s, [(10, "2026-01-05")])
    s.conn.execute("select portfolio.track_symbol('TESTB', 'Test B Corp')")
    other = s.rows("insert into portfolio.portfolios (name) values ('Other') returning id")[0][0]
    price_basis(s, "TESTB", [("2025-12-01", 1)])
    s.user(owner)
    save(s, SELL, (pid, "TESTA", 6, "2026-02-02"))
    # the only buy leaves the key (portfolio, symbol) its sale depends on: the OLD key is checked
    refused_with(s, you_hold("0"), "update portfolio.lots set portfolio_id = %s", (other,))
    refused_with(s, you_hold("0"), "update portfolio.lots set symbol = 'TESTB'")
    # the sale arrives at a key that does not hold the symbol: the NEW key is checked
    refused_with(s, you_hold("0"), "update portfolio.sales set portfolio_id = %s", (other,))
    refused_with(s, you_hold("0"), "update portfolio.sales set symbol = 'TESTB'")
    assert s.rows("select portfolio_id, symbol from portfolio.lots") == [(pid, "TESTA")]
    assert s.rows("select portfolio_id, symbol from portfolio.sales") == [(pid, "TESTA")]
    # both moved in one transaction: nothing is left behind, so it is accepted
    with s.conn.transaction():
        s.conn.execute("update portfolio.lots set portfolio_id = %s", (other,))
        s.conn.execute("update portfolio.sales set portfolio_id = %s", (other,))
        s.conn.execute("set constraints all immediate")
        s.conn.execute("set constraints all deferred")
    assert s.rows("select portfolio_id from portfolio.sales") == [(other,)]
    refused_with(s, you_hold("4"), SELL, (other, "TESTA", 5, "2026-02-02"))  # and the holding moved with them


def test_deleting_a_portfolio_or_an_account_that_holds_lots_and_sales_succeeds(s) -> None:  # ADR-0105 decision 2 (b)
    owner, pid = holder(s, [(10, "2026-01-05")])
    save(s, SELL, (pid, "TESTA", 10, "2026-02-02"))
    save(s, "delete from portfolio.portfolios where id = %s", (pid,))  # lots and sales go together; the check sees both gone
    assert s.rows("select count(*) from portfolio.lots") + s.rows("select count(*) from portfolio.sales") == [(0,), (0,)]
    again = s.rows("insert into portfolio.portfolios (name) values ('Again') returning id")[0][0]
    s.conn.execute(
        "insert into portfolio.lots (portfolio_id, symbol, quantity, buy_price, buy_date) values (%s, 'TESTA', 10, 100, '2026-01-05')",
        (again,),
    )
    save(s, SELL, (again, "TESTA", 10, "2026-02-02"))
    s.admin()  # the account is deleted the way the dashboard does it; every row of its records goes with it
    save(s, "delete from auth.users where id = %s", (owner,))
    for table in ("portfolio.portfolios", "portfolio.lots", "portfolio.sales"):
        assert s.rows(f"select count(*) from {table} where user_id = %s", (owner,)) == [(0,)], table


def test_a_ticker_without_split_data_or_with_a_buy_older_than_it_is_refused_not_guessed(s) -> None:  # REQ-1516
    owner, pid = holder(s, [(10, "2026-01-05")], basis_from=None)  # no price-basis row at all: no backfill yet
    refused_with(s, NOT_LOADED, SELL, (pid, "TESTA", 1, "2026-02-02"))
    price_basis(s, "TESTA", [("2026-02-01", 1), ("2026-02-10", 2)])  # the daily run's recent days only
    s.user(owner)
    refused_with(s, NOT_LOADED, SELL, (pid, "TESTA", 1, "2026-02-02"))  # the buy is older than the stored rows
    refused_with(s, NOT_LOADED, SELL, (pid, "TESTA", 1, "2026-03-02"))
    s.conn.execute(  # a second buy, inside the stored days — the old one still cannot be counted
        "insert into portfolio.lots (portfolio_id, symbol, quantity, buy_price, buy_date) values (%s, 'TESTA', 5, 100, '2026-02-02')",
        (pid,),
    )
    refused_with(s, NOT_LOADED, SELL, (pid, "TESTA", 1, "2026-03-02"))
    price_basis(s, "TESTA", [("2025-12-01", 1)])  # the backfill reaches back past the first buy
    s.user(owner)
    would_accept(s, pid, 30, "2026-03-02")  # (10 + 5) x 2
    refused_with(s, you_hold("30"), SELL, (pid, "TESTA", 31, "2026-03-02"))


def test_a_buy_inside_the_stored_price_basis_days_is_checked_normally(s) -> None:  # ADR-0105: before the backfill
    _, pid = holder(s, [(5, "2026-02-02")], basis_from="2026-02-01")
    would_accept(s, pid, 5, "2026-02-03")
    refused_with(s, you_hold("5"), SELL, (pid, "TESTA", 6, "2026-02-03"))
    refused_with(s, you_hold("0"), SELL, (pid, "TESTA", 1, "2026-02-01"))


def test_the_check_counts_on_calendar_dates_a_sunday_sale(s) -> None:  # REQ-1512, AC-1510
    friday, sunday, monday = "2026-01-09", "2026-01-11", "2026-01-12"
    assert [datetime.date.fromisoformat(d).isoweekday() for d in (friday, sunday, monday)] == [5, 7, 1]
    _, pid = holder(s, [(10, friday), (5, monday)])  # no close and no price-basis row exists for the Sunday
    would_accept(s, pid, 10, sunday)
    refused_with(s, you_hold("10"), SELL, (pid, "TESTA", 11, sunday))  # Monday's buy is not held on Sunday
    would_accept(s, pid, 15, monday)


@pytest.mark.parametrize("who", ["owner", "viewer", "no-role", "anon", "ai_reader", "ingest_writer"])
def test_held_on_is_closed_to_every_role(s, who: str) -> None:  # ADR-0105: not a way to ask about holdings
    owner, pid = holder(s, [(10, "2026-01-05")])
    if who == "owner":
        s.user(owner)
    elif who == "viewer":
        s.user(s.new_account())
    elif who == "no-role":
        account = s.new_account()
        s.admin()
        s.conn.execute("delete from core.user_roles where user_id = %s", (account,))
        s.user(account)
    elif who == "anon":
        s.anon()
    else:
        s.role(who)
    s.refused("select portfolio.held_on(%s, 'TESTA', '2026-03-02')", (pid,))  # permission denied
    s.refused("select portfolio.check_holding()", error=psycopg.Error)  # a trigger function is never callable
    s.admin()
    granted = s.rows(
        "select r from unnest(array['public', 'anon', 'authenticated', 'ai_reader', 'ingest_writer']) r"
        " where has_function_privilege(r::name, 'portfolio.held_on(uuid, text, date)', 'execute')"
        "    or has_function_privilege(r::name, 'portfolio.check_holding()', 'execute')"
    )
    assert granted == [], f"these roles may still execute the holding functions: {granted}"
    assert s.rows("select portfolio.held_on(%s, 'TESTA', '2026-03-02')", (pid,)) == [(10,)]  # the function itself works


def _api_token(user_id: uuid.UUID, secret: str) -> str:
    """A signed-in session token for the local data API (HS256, standard library only), as in test_deferred_check_text."""
    def segment(value: dict) -> bytes:
        return base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).rstrip(b"=")
    now = int(time.time())
    claims = {"aud": "authenticated", "role": "authenticated", "sub": str(user_id), "iat": now, "exp": now + 600}
    signing_input = segment({"alg": "HS256", "typ": "JWT"}) + b"." + segment(claims)
    signature = hmac.new(secret.encode(), signing_input, hashlib.sha256).digest()
    return (signing_input + b"." + base64.urlsafe_b64encode(signature).rstrip(b"=")).decode()


@pytest.mark.parametrize("who", ["anon", "signed-in"])
def test_rpc_held_on_is_refused_through_the_data_api(who: str) -> None:
    """`/rpc/held_on` as the two roles the data API can take (every signed-in account — owner, viewer, without a role —
    is the database role `authenticated`; ai_reader and ingest_writer never come through the data API)."""
    api_url = os.environ.get("TEST_API_URL", "").rstrip("/")
    anon_key = os.environ.get("TEST_API_ANON_KEY", "")
    secret = os.environ.get("TEST_API_JWT_SECRET", "")
    if not (api_url and anon_key and secret):
        if os.environ.get("GITHUB_ACTIONS") == "true":
            pytest.fail("the data API's address or keys are not set in CI (.github/workflows/gates.yml)")
        pytest.skip("TEST_API_URL is not set: the data-API test runs in CI only")
    bearer = anon_key if who == "anon" else _api_token(uuid.uuid4(), secret)
    answer = httpx.post(
        f"{api_url}/rest/v1/rpc/held_on",
        json={"p_portfolio": str(uuid.uuid4()), "p_symbol": "SPY", "p_date": "2026-03-02"},
        headers={"apikey": anon_key, "Authorization": f"Bearer {bearer}", "Content-Profile": "portfolio"},
        timeout=10,
    )
    shown = f"status {answer.status_code}, body {answer.text}"
    assert answer.status_code in (401, 403, 404), f"/rpc/held_on as {who} was not refused: {shown}"


def test_two_sales_sent_at_the_same_moment_store_exactly_one() -> None:  # ADR-0105 decision 2: one writer per key
    """Buy 15; two connections each insert a sale of 10 and commit at the same moment, five times over. Each time
    exactly one sale is stored and the other commit is refused with "You hold 5 on that date".

    This test really commits (two connections cannot see each other's uncommitted rows), so it works on a throwaway
    ticker and account of its own and removes every row again. Two of those rows sit in append-only tables
    (markets.price_basis, core.job_runs): to remove them the clean-up switches that table's append-only trigger off
    for its one delete and on again — on the test database only, by the table's owner; nothing in the product can.
    """
    url = os.environ["TEST_DATABASE_URL"]
    symbol = f"ZZ{uuid.uuid4().hex[:10].upper()}"
    account, pid, run = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    sale = (
        "insert into portfolio.sales (portfolio_id, user_id, symbol, quantity, sale_price, sale_date)"
        " values (%s, %s, %s, 10, 100, '2026-02-02')"
    )
    outcomes: list[list[object]] = []

    def one_save(barrier: threading.Barrier, outcome: list[object], slot: int) -> None:
        conn = psycopg.connect(url)
        try:
            conn.execute(sale, (pid, account, symbol))  # accepted: the check waits for the commit
            barrier.wait(timeout=30)
            conn.commit()
            outcome[slot] = "stored"
        except psycopg.Error as error:
            outcome[slot] = (error.sqlstate, error.diag.message_primary)
        except threading.BrokenBarrierError:
            outcome[slot] = "the other connection never arrived"
        finally:
            conn.rollback()
            conn.close()

    with psycopg.connect(url, autocommit=True) as admin:  # the database admin: its rows need no signed-in owner
        try:
            admin.execute(
                "insert into auth.users (id, email, aud, role) values (%s, %s, 'authenticated', 'authenticated')",
                (account, f"{account.hex[:12]}@example.test"),
            )
            admin.execute(  # a throwaway owner-only ticker: SPY's registry row under another id
                "insert into core.series select (jsonb_populate_record(null::core.series,"
                " to_jsonb(s) || jsonb_build_object('id', %s::text, 'owner_only', true))).* from core.series s where s.id = 'SPY'",
                (symbol,),
            )
            admin.execute(
                "insert into core.job_runs (run_id, source_id, started_at, ended_at, result) values (%s, 'yahoo', now(), now(), 'success')",
                (run,),
            )
            admin.execute(
                "insert into markets.price_basis (series_id, observation_date, raw_close, split_ratio, dividend, as_of, source_id, run_id)"
                " values (%s, '2025-12-01', 100, 1, 0, now(), 'yahoo', %s)",
                (symbol, run),
            )
            admin.execute("insert into portfolio.portfolios (id, user_id, name) values (%s, %s, 'Race')", (pid, account))
            admin.execute(
                "insert into portfolio.lots (portfolio_id, user_id, symbol, quantity, buy_price, buy_date)"
                " values (%s, %s, %s, 15, 100, '2026-01-05')",
                (pid, account, symbol),
            )
            for _ in range(5):
                barrier = threading.Barrier(2)
                outcome: list[object] = [None, None]
                threads = [threading.Thread(target=one_save, args=(barrier, outcome, slot)) for slot in (0, 1)]
                for thread in threads:
                    thread.start()
                for thread in threads:
                    thread.join(timeout=60)
                stored = admin.execute("select count(*) from portfolio.sales where portfolio_id = %s", (pid,)).fetchone()[0]
                outcomes.append([*outcome, stored])
                admin.execute("delete from portfolio.sales where portfolio_id = %s", (pid,))
        finally:
            admin.execute("delete from portfolio.sales where portfolio_id = %s", (pid,))
            admin.execute("delete from portfolio.lots where portfolio_id = %s", (pid,))
            admin.execute("delete from portfolio.portfolios where id = %s", (pid,))
            for table, trigger, where, key in (
                ("markets.price_basis", "price_basis_append_only", "series_id", symbol),
                ("core.job_runs", "job_runs_append_only", "run_id", run),
            ):
                admin.execute(f"alter table {table} disable trigger {trigger}")
                try:
                    admin.execute(f"delete from {table} where {where} = %s", (key,))
                finally:
                    admin.execute(f"alter table {table} enable trigger {trigger}")
            admin.execute("delete from core.series where id = %s", (symbol,))
            admin.execute("delete from auth.users where id = %s", (account,))

    refusal = (CHECK_CODE, you_hold("5"))
    for first, second, stored in outcomes:
        assert stored == 1, f"a round stored {stored} sales, not exactly one — all rounds: {outcomes}"
        assert sorted([first, second], key=str) == sorted(["stored", refusal], key=str), (
            f"a round did not end as one stored and one refused — all rounds: {outcomes}")
