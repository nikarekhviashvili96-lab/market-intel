"""ADR-0101's access table, cell by cell (SPEC-0001 AC-007, AC-008, AC-009; PLAN-0001 T4)."""

from __future__ import annotations

import uuid

import psycopg
import pytest

TABLES = [
    "core.sources", "core.series", "core.job_runs", "core.user_roles", "markets.observations",
    "markets.price_basis",  # + SPEC-0015 / ADR-0105: the same cells as markets.observations
]
VIEWS = ["markets.observations_latest", "core.run_status", "markets.price_basis_latest"]


def insert_sql(table: str, user_id: uuid.UUID) -> tuple[str, tuple]:
    return {
        "core.sources": (
            "insert into core.sources (id, name, terms_url, sharing_basis, sharing_decided)"
            " values ('x', 'x', 'x', 'x', '2026-01-01')",
            (),
        ),
        "core.series": (
            "insert into core.series (id, source_id, title, short_title, definition, units, unit_symbol, frequency,"
            " transformation, stale_after_business_days, credit_line, source_url)"
            " values ('X', 'fred', 'x', 'x', 'x', 'x', 'x', 'x', 'none', 2, 'x', 'x')",
            (),
        ),
        "core.job_runs": (
            "insert into core.job_runs (source_id, started_at, ended_at, result) values ('fred', now(), now(), 'success')",
            (),
        ),
        "core.user_roles": ("insert into core.user_roles (user_id, role) values (%s, 'viewer')", (user_id,)),
        "markets.observations": (
            "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
            " values ('DGS10', '2000-01-03', 1, now(), 'fred', gen_random_uuid())",
            (),
        ),
        "markets.price_basis": (
            "insert into markets.price_basis (series_id, observation_date, raw_close, as_of, source_id, run_id)"
            " values ('DGS10', '2000-01-03', 1, now(), 'fred', gen_random_uuid())",
            (),
        ),
    }[table]


UPDATES = {
    "core.sources": "update core.sources set shareable = false",
    "core.series": "update core.series set title = 'x'",
    "core.job_runs": "update core.job_runs set result = 'failed'",
    "core.user_roles": "update core.user_roles set role = 'owner'",
    "markets.observations": "update markets.observations set value = 0",
    "markets.price_basis": "update markets.price_basis set raw_close = 1",
}


def seed(s, closed: bool = True) -> None:
    """One successful run with DGS10 rows, plus a non-shareable test source with its own rows."""
    s.admin()
    run = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
        " values (%s, 'fred', now(), now(), 'success', 2)",
        (run,),
    )
    s.conn.execute(
        "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id) values"
        " ('DGS10', '2026-11-12', 4.10, now(), 'fred', %s), ('DGS10', '2026-11-13', 4.12, now(), 'fred', %s)",
        (run, run),
    )
    s.conn.execute(  # the same dates in the price-basis table (ADR-0105): its readers must be the observations' readers
        "insert into markets.price_basis (series_id, observation_date, raw_close, as_of, source_id, run_id) values"
        " ('DGS10', '2026-11-12', 4.10, now(), 'fred', %s), ('DGS10', '2026-11-13', 4.12, now(), 'fred', %s)",
        (run, run),
    )
    if closed:
        s.conn.execute(
            "insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided)"
            " values ('closed', 'Closed test source', 'https://example.test', false, 'test', '2026-11-28')"
        )
        s.conn.execute(
            "insert into core.series (id, source_id, title, short_title, definition, units, unit_symbol, frequency,"
            " transformation, stale_after_business_days, credit_line, source_url)"
            " values ('CLOSED1', 'closed', 'Closed', 'Closed', 'x', 'Percent', '%', 'Daily', 'none', 2, 'x', 'x')"
        )
        s.conn.execute(
            "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
            " values ('CLOSED1', '2026-11-13', 1.5, now(), 'closed', %s)",
            (run,),
        )
        s.conn.execute(
            "insert into markets.price_basis (series_id, observation_date, raw_close, as_of, source_id, run_id)"
            " values ('CLOSED1', '2026-11-13', 1.5, now(), 'closed', %s)",
            (run,),
        )


def assert_writes_refused(s, user_id: uuid.UUID) -> None:
    for table in TABLES:
        sql, params = insert_sql(table, user_id)
        s.refused(sql, params)
        s.refused(UPDATES[table])
        s.refused(f"delete from {table}")


# ---------------------------------------------------------------- catalog


def test_every_table_has_row_level_security(s) -> None:
    rows = s.rows(
        "select n.nspname || '.' || c.relname, c.relrowsecurity from pg_class c"
        " join pg_namespace n on n.oid = c.relnamespace"
        " where c.relkind in ('r', 'p') and n.nspname in ('core', 'markets', 'portfolio', 'public')"
    )
    tables = {name for name, _ in rows}
    assert set(TABLES) <= tables
    assert [name for name, rls in rows if not rls] == []


def test_registry_holds_dgs10_with_its_credit_line(s) -> None:
    s.role("ai_reader")
    row = s.rows(
        "select s.units, s.frequency, s.transformation, s.stale_after_business_days, s.credit_line, src.shareable"
        " from core.series s join core.sources src on src.id = s.source_id where s.id = 'DGS10'"
    )
    assert row == [
        (
            "Percent",
            "Daily",
            "none",
            2,
            "Source: Board of Governors of the Federal Reserve System, release H.15 (yields of the U.S. Treasury); values stored before 31 December 2026 were"
            " retrieved from FRED, Federal Reserve Bank of St. Louis",
            True,
        )
    ]


# ---------------------------------------------------------------- not logged in


def test_anon_reads_and_writes_nothing(s) -> None:
    seed(s)
    s.anon()
    for name in TABLES + VIEWS:
        s.refused(f"select * from {name}")
    assert_writes_refused(s, uuid.uuid4())


# ---------------------------------------------------------------- account without a role


def test_roleless_account_reads_nothing_and_writes_nothing(s) -> None:
    seed(s)
    uid = s.new_account()
    s.admin()
    s.conn.execute("delete from core.user_roles where user_id = %s", (uid,))
    s.user(uid)
    for name in TABLES + VIEWS:
        assert s.rows(f"select * from {name}") == [], name
    assert_writes_refused(s, uid)


# ---------------------------------------------------------------- viewer


def test_new_account_is_viewer(s) -> None:
    uid = s.new_account()
    s.user(uid)
    assert s.rows("select core.app_role()") == [("viewer",)]
    assert s.rows("select role from core.user_roles") == [("viewer",)]


def test_viewer_reads_registry_status_and_shareable_rows_only(s) -> None:
    seed(s)
    uid = s.new_account()
    s.user(uid)
    assert {r[0] for r in s.rows("select id from core.sources")} == {
        "fred", "fred-third-party", "closed", "nbg", "geostat", "fmp",
        "yahoo", "finnhub", "bis", "fsb", "ecb", "eba", "fed", "boe",  # SPEC-0004
        "cftc",  # SPEC-0009
        "imf", "wbdata", "nbk", "cbu", "nbkr", "cbar",  # SPEC-0018 step B (cbu, nbkr, cbar: names only, values owner-only)
        "nbkpolicy", "cbupolicy", "nbkrpolicy", "cbapolicy", "cbarpolicy",  # SPEC-0018 step B2 (names only, values owner-only)
        "cba",  # SPEC-0018 step B, the dram's rate (D-144; the name only, its values are owner-only)
        "pfg", "1tv", "ocmedia", "jamnews", "netgazeti", "forbesge",  # SPEC-0012
        "srb", "fdic", "worldbank", "adb", "eib", "aiib",  # SPEC-0013 Radar
        "openai", "deepmind", "mittr", "arstechnica", "theverge",  # SPEC-0013 News → AI
        "googlenews",  # SPEC-0016 REQ-1651 (the registry row is readable; its items are owner-only)
        "finma", "esrb",  # owner, 2026-12-22 (Radar)
        "cnbc", "semafor", "pewire", "hedgeweek", "altcredit",  # SPEC-0021 (names only; their headlines are owner-only)
        "eurasianet",  # SPEC-0018 step C (shareable), then the owner-only outlets' names
        "astanatimes", "kursiv", "cbunews", "newsam", "bne", "timesca", "kg24",
        "ecbdata",  # SPEC-0024 (the name only; its figures are owner-only)
        "frbdata",  # PLAN-0014, 2026-12-28 (the name only; its figures are owner-only)
        "frbh15",  # D-703, 2026-12-30: DGS10 from the Board's own file, readable like FRED's was
        "googleai", "mistral", "nvidia",  # SPEC-0020 REQ-2011 (names only; their posts are owner-only)
    }
    assert {"DGS10", "DGS2", "CPIAUCSL", "VIXCLS", "CLOSED1"} <= {r[0] for r in s.rows("select id from core.series")}
    assert {r[0] for r in s.rows("select distinct series_id from markets.observations")} == {"DGS10"}
    assert {r[0] for r in s.rows("select distinct series_id from markets.observations_latest")} == {"DGS10"}
    assert {r[0] for r in s.rows("select distinct series_id from markets.price_basis")} == {"DGS10"}
    assert {r[0] for r in s.rows("select distinct series_id from markets.price_basis_latest")} == {"DGS10"}
    assert s.rows("select * from core.job_runs") == []
    assert [r[:2] for r in s.rows("select source_id, result from core.run_status")] == [("fred", "success")]


def test_viewer_writes_nothing_and_cannot_flip_sharing_or_roles(s) -> None:
    uid = s.new_account()
    s.user(uid)
    assert_writes_refused(s, uid)
    s.refused("update core.sources set shareable = true where id = 'fred'")
    s.refused("update core.user_roles set role = 'owner' where user_id = %s", (uid,))


def test_viewer_reads_only_own_role_row(s) -> None:
    a, b = s.new_account(), s.new_account()
    s.user(a)
    assert s.rows("select user_id from core.user_roles") == [(a,)]


def test_sixth_viewer_gets_no_role_and_reads_nothing(s) -> None:
    seed(s)
    s.admin()
    s.conn.execute("delete from core.user_roles")
    for _ in range(5):
        s.new_account()
    sixth = s.new_account()
    s.admin()
    assert s.rows("select count(*) from core.user_roles where role = 'viewer'") == [(5,)]
    assert s.rows("select 1 from core.user_roles where user_id = %s", (sixth,)) == []
    s.refused(
        "insert into core.user_roles (user_id, role) values (%s, 'viewer')",
        (sixth,),
        error=psycopg.errors.RaiseException,
    )
    s.user(sixth)
    for name in TABLES + VIEWS:
        assert s.rows(f"select * from {name}") == [], name


def test_deleting_an_account_deletes_its_role_row(s) -> None:
    uid = s.new_account()
    s.admin()
    s.conn.execute("delete from auth.users where id = %s", (uid,))
    assert s.rows("select 1 from core.user_roles where user_id = %s", (uid,)) == []


# ---------------------------------------------------------------- owner


def test_owner_reads_everything(s) -> None:
    seed(s)
    uid = s.new_account()
    s.make_owner(uid)
    s.user(uid)
    assert {r[0] for r in s.rows("select distinct series_id from markets.observations")} == {"DGS10", "CLOSED1"}
    assert {r[0] for r in s.rows("select distinct series_id from markets.observations_latest")} == {"DGS10", "CLOSED1"}
    assert {r[0] for r in s.rows("select distinct series_id from markets.price_basis")} == {"DGS10", "CLOSED1"}
    assert {r[0] for r in s.rows("select distinct series_id from markets.price_basis_latest")} == {"DGS10", "CLOSED1"}
    assert len(s.rows("select * from core.job_runs")) >= 1
    assert s.rows("select role from core.user_roles") == [("owner",)]


def test_owner_cannot_change_a_sharing_flag_or_write(s) -> None:
    uid = s.new_account()
    s.make_owner(uid)
    s.user(uid)
    s.refused("update core.sources set shareable = false where id = 'fred'")
    assert_writes_refused(s, uid)


def test_only_one_owner(s) -> None:
    a, b = s.new_account(), s.new_account()
    s.make_owner(a)
    s.refused(
        "update core.user_roles set role = 'owner' where user_id = %s", (b,), error=psycopg.errors.UniqueViolation
    )


# ---------------------------------------------------------------- AI role and ai_run_allowed()


def test_ai_reader_reads_everything_and_writes_nothing(s) -> None:
    seed(s)
    s.new_account()
    s.role("ai_reader")
    for name in TABLES + VIEWS:
        assert s.rows(f"select * from {name}") != [], name
    assert_writes_refused(s, uuid.uuid4())


def test_ai_run_allowed_only_for_owner(s) -> None:
    viewer, owner = s.new_account(), s.new_account()
    s.make_owner(owner)
    s.anon()
    assert s.rows("select core.ai_run_allowed()") == [(False,)]
    s.user(viewer)
    assert s.rows("select core.ai_run_allowed()") == [(False,)]
    s.user(owner)
    assert s.rows("select core.ai_run_allowed()") == [(True,)]


# ---------------------------------------------------------------- ingest_writer


def test_ingest_writer_inserts_reads_and_nothing_else(s) -> None:
    s.role("ingest_writer")
    run = uuid.uuid4()
    s.conn.execute(
        "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
        " values ('DGS10', '2026-11-13', 4.12, now(), 'fred', %s)",
        (run,),
    )
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
        " values (%s, 'fred', now(), now(), 'success', 1)",
        (run,),
    )
    s.conn.execute(  # ADR-0105: the job inserts and reads the price-basis rows, under the same run id
        "insert into markets.price_basis (series_id, observation_date, raw_close, split_ratio, dividend, as_of,"
        " source_id, run_id) values ('DGS10', '2026-11-13', 4.12, 1, 0, now(), 'fred', %s)",
        (run,),
    )
    assert len(s.rows("select * from markets.observations")) >= 1
    assert len(s.rows("select * from markets.price_basis")) >= 1
    assert len(s.rows("select * from markets.price_basis_latest")) >= 1
    assert len(s.rows("select * from core.series")) >= 1
    s.refused("select * from core.user_roles")
    s.refused("select * from core.job_runs")
    s.refused("insert into core.sources (id, name, terms_url, sharing_basis, sharing_decided)"
              " values ('x', 'x', 'x', 'x', '2026-01-01')")
    for table in TABLES:
        s.refused(UPDATES[table])
        s.refused(f"delete from {table}")


# ---------------------------------------------------------------- append-only, for every role


@pytest.mark.parametrize("table", ["markets.observations", "core.job_runs", "markets.price_basis"])
def test_append_only_even_for_the_database_owner(s, table: str) -> None:
    seed(s, closed=False)
    s.admin()
    s.refused(UPDATES[table], error=psycopg.errors.RaiseException)
    s.refused(f"delete from {table}", error=psycopg.errors.RaiseException)
    s.conn.execute("set constraints all immediate")  # TRUNCATE refuses to run while the deferred run-id check waits
    s.refused(f"truncate {table} cascade", error=psycopg.errors.RaiseException)


def test_the_price_basis_view_gives_the_newest_vintage_and_refuses_bad_values(s) -> None:  # ADR-0105 decision 3
    seed(s, closed=False)
    s.admin()
    run = s.rows("select run_id from core.job_runs limit 1")[0][0]
    s.conn.execute(  # the source corrects 2026-11-13: a new vintage, never a changed row
        "insert into markets.price_basis (series_id, observation_date, raw_close, split_ratio, dividend, as_of,"
        " source_id, run_id) values ('DGS10', '2026-11-13', 4.20, 2, 0.5, now() + interval '1 hour', 'fred', %s)",
        (run,),
    )
    assert s.rows("select count(*) from markets.price_basis where series_id = 'DGS10' and observation_date = '2026-11-13'") == [(2,)]
    latest = s.rows(
        "select observation_date::text, raw_close, split_ratio, dividend from markets.price_basis_latest"
        " where series_id = 'DGS10' order by 1"
    )
    assert [(day, str(raw), str(split), str(dividend)) for day, raw, split, dividend in latest] == [
        ("2026-11-12", "4.10", "1", "0"), ("2026-11-13", "4.20", "2", "0.5")], latest
    for column, value in (("raw_close", "0"), ("split_ratio", "0"), ("dividend", "-0.01")):
        values = {"raw_close": "1", "split_ratio": "1", "dividend": "0"} | {column: value}
        s.refused(
            "insert into markets.price_basis (series_id, observation_date, raw_close, split_ratio, dividend, as_of,"
            f" source_id, run_id) values ('DGS10', '2026-11-16', {values['raw_close']}, {values['split_ratio']},"
            f" {values['dividend']}, now(), 'fred', %s)",
            (run,),
            error=psycopg.errors.CheckViolation,
        )


def test_the_new_run_kind_is_empty_for_ordinary_runs_and_the_job_can_write_it(s) -> None:  # ADR-0105 decision 4
    ordinary, check = uuid.uuid4(), uuid.uuid4()
    s.role("ingest_writer")
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result)"
        " values (%s, 'fred', now(), now(), 'success')",
        (ordinary,),
    )
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, kind)"
        " values (%s, 'fred', now(), now(), 'success', 'full-check')",
        (check,),
    )
    s.admin()
    kinds = s.rows("select run_id, kind from core.job_runs where run_id = any(%s)", ([ordinary, check],))
    assert sorted(kinds, key=lambda r: r[1] or "") == [(ordinary, None), (check, "full-check")], kinds
