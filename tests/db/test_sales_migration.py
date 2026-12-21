"""SPEC-0015 AC-1507 / M-003 (PLAN-0003 T2) — the Sell migration and its down script change no lot row and no
adjusted close.

The database the tests run on already has the migration applied (`supabase start` applies every file in
supabase/migrations/). So the order here is: read the lots and the adjusted closes; run the down script
(supabase/down/, which the `migrate` workflow never reads); read them again; run the migration file again; read them a
third time. All three readings must be equal, and what the migration adds must be gone after the down script and back
after the migration. Everything happens inside the test's one transaction, which the `db` fixture rolls back — DDL
included — so the database is left as the migrations made it.
"""

from __future__ import annotations

import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
UP = ROOT / "supabase" / "migrations" / "20261222000100_spec0015_sales_and_price_basis.sql"
DOWN = ROOT / "supabase" / "down" / "20261222000100_spec0015_sales_and_price_basis.down.sql"

# every column of every row, in a fixed order: one changed digit anywhere changes the checksum
LOTS = "select count(*), md5(coalesce(string_agg(l::text, '|' order by l.id), '')) from portfolio.lots l"
CLOSES = (
    "select count(*), md5(coalesce(string_agg(o::text, '|' order by o.series_id, o.observation_date, o.as_of), ''))"
    " from markets.observations o"
)
ADDED = (  # what the migration adds, as the catalog sees it
    "select to_regclass('portfolio.sales') is not null,"
    " to_regclass('markets.price_basis') is not null,"
    " to_regclass('markets.price_basis_latest') is not null,"
    " to_regprocedure('portfolio.held_on(uuid, text, date)') is not null,"
    " to_regprocedure('portfolio.check_holding()') is not null,"
    " exists (select 1 from pg_trigger t where t.tgrelid = 'portfolio.lots'::regclass and t.tgname = 'lots_holding_check'),"
    " exists (select 1 from information_schema.columns c"
    "         where c.table_schema = 'core' and c.table_name = 'job_runs' and c.column_name = 'kind')"
)


def test_lots_are_unchanged_by_the_migration_and_by_its_down_script(s) -> None:
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    s.conn.execute("select portfolio.track_symbol('TESTA', 'Test A Corp')")
    pid = s.rows("insert into portfolio.portfolios (name) values ('Core') returning id")[0][0]
    s.conn.execute(
        "insert into portfolio.lots (portfolio_id, symbol, quantity, buy_price, buy_date) values"
        " (%s, 'TESTA', 10, 100, '2026-01-05'), (%s, 'TESTA', 2.5, 98.7654, '2026-02-03'), (%s, 'SPY', 1, 680.5, '2026-03-02')",
        (pid, pid, pid),
    )
    s.admin()
    run = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result) values (%s, 'fred', now(), now(), 'success')",
        (run,),
    )
    s.conn.execute(
        "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id) values"
        " ('TESTA', '2026-01-05', 85.1234, now(), 'yahoo', %s), ('TESTA', '2026-01-06', 86, now(), 'yahoo', %s)",
        (run, run),
    )
    s.conn.execute("set constraints all immediate")  # no check is left waiting: a table with one cannot be altered

    before = (s.rows(LOTS), s.rows(CLOSES))
    assert before[0][0][0] >= 3 and before[1][0][0] >= 2, f"the test's own rows are missing: {before}"
    assert s.rows(ADDED) == [(True,) * 7], f"the migration is not applied where the tests run: {s.rows(ADDED)}"

    s.conn.execute(DOWN.read_text(encoding="utf-8"))
    after_down = (s.rows(LOTS), s.rows(CLOSES))
    assert s.rows(ADDED) == [(False,) * 7], f"the down script left something behind: {s.rows(ADDED)}"
    assert after_down == before, f"the down script changed lots or adjusted closes: {before} -> {after_down}"

    s.conn.execute(UP.read_text(encoding="utf-8"))
    after_up = (s.rows(LOTS), s.rows(CLOSES))
    assert s.rows(ADDED) == [(True,) * 7], f"the migration did not add everything back: {s.rows(ADDED)}"
    assert after_up == before, f"the migration changed lots or adjusted closes: {before} -> {after_up}"
    assert s.rows("select count(*) from portfolio.sales") == [(0,)]  # filled by the owner, never by the migration
    assert s.rows("select count(*) from markets.price_basis") == [(0,)]  # filled by the backfill, never by the migration

    s.user(owner)  # the owner's lots read and change as before
    assert s.rows("select count(*) from portfolio.lots") == [(3,)]
    assert s.conn.execute("update portfolio.lots set quantity = 11 where quantity = 10").rowcount == 1
    rls = s.rows(
        "select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace"
        " where (n.nspname, c.relname) in (('portfolio', 'sales'), ('markets', 'price_basis')) order by 1"
    )
    assert rls == [("price_basis", True), ("sales", True)], rls
