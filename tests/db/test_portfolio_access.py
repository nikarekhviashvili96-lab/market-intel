"""SPEC-0005 AC-501 — the owner's Watchlist and portfolios: only the owner reads or changes them; the daily job sees
the tracked tickers only; a viewer never sees an owner-only registry row; quotes are owner-only and append-only."""

from __future__ import annotations

import uuid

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
