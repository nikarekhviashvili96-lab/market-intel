"""ADR-0106 (proposed) — markets.closes(ids, since): one JSON answer {series_id: [[date, value], …]} with the caller's
own rights. For every role it must equal markets.observations_latest row for row; a viewer never gets an owner-only
ticker or a non-shareable source; an account without a role gets nothing; anon is refused; the limits refuse an
oversized request."""

from __future__ import annotations

import uuid
from decimal import Decimal

import psycopg
import pytest

IDS = ["DGS10", "SPY", "TESTA", "NOSUCH"]
SINCE = "2026-11-01"

# the function's answer unpacked back into rows, so it is compared with the view inside the database (no float in between)
UNPACKED = (
    "select k.key, (p.value->>0)::date, (p.value->>1)::numeric"
    " from jsonb_each(markets.closes(%s::text[], %s::date)) k, jsonb_array_elements(k.value) p"
    " order by 1, 2"
)
VIEW = (
    "select series_id, observation_date, value from markets.observations_latest"
    " where series_id = any(%s::text[]) and observation_date >= %s::date order by 1, 2"
)


def seeded(s) -> uuid.UUID:
    """An owner who tracks TESTA (an owner-only ticker), and closes for three series: DGS10 from the shareable FRED
    source with two vintages of one date, SPY from a source made non-shareable here, TESTA once from its own source and
    once tagged with the shareable source. Returns the owner's id."""
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    s.conn.execute("select portfolio.track_symbol('TESTA', 'Test A Corp')")
    s.admin()
    spy_source = s.rows("select source_id from core.series where id = 'SPY'")[0][0]
    testa_source = s.rows("select source_id from core.series where id = 'TESTA'")[0][0]
    assert s.rows("select shareable from core.sources where id = 'fred'") == [(True,)]
    s.conn.execute("update core.sources set shareable = false where id = %s and shareable", (spy_source,))
    run = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result) values (%s, 'fred', now(), now(), 'success')",
        (run,),
    )
    insert = (
        "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
        " values (%s, %s, %s, now() - %s::interval, %s, %s)"
    )
    for series, day, value, age, source in (
        ("DGS10", "2026-10-30", "4.01", "0 days", "fred"),  # before SINCE: never in the answer
        ("DGS10", "2026-11-12", "4.10", "0 days", "fred"),
        ("DGS10", "2026-11-13", "4.00", "1 day", "fred"),  # an older vintage of the same date
        ("DGS10", "2026-11-13", "4.12", "0 days", "fred"),
        ("SPY", "2026-11-12", "680.50", "0 days", spy_source),
        ("SPY", "2026-11-13", "684.25", "0 days", spy_source),
        ("TESTA", "2026-11-12", "100", "0 days", testa_source),
        ("TESTA", "2026-11-13", "101", "0 days", "fred"),  # a shareable tag: only owner_only can hide it
    ):
        s.conn.execute(insert, (series, day, value, age, source, run))
    return owner


def become(s, who: str, owner: uuid.UUID) -> None:
    if who == "owner":
        s.user(owner)
    elif who == "viewer":
        s.user(s.new_account())  # the first accounts become viewers
    elif who == "no-role":
        account = s.new_account()
        s.admin()
        s.conn.execute("delete from core.user_roles where user_id = %s", (account,))
        s.user(account)
    else:
        s.role(who)


@pytest.mark.parametrize("who", ["owner", "viewer", "no-role", "ai_reader", "ingest_writer"])
def test_the_answer_equals_the_view_row_for_row_for_every_role(s, who: str) -> None:
    owner = seeded(s)
    become(s, who, owner)
    from_view = s.rows(VIEW, (IDS, SINCE))
    assert s.rows(UNPACKED, (IDS, SINCE)) == from_view
    series = {r[0] for r in from_view}
    if who in ("owner", "ai_reader", "ingest_writer"):
        assert series == {"DGS10", "SPY", "TESTA"}
    elif who == "viewer":
        assert series == {"DGS10"}  # not the non-shareable source, never the owner-only ticker
    else:
        assert series == set()


def test_the_owner_gets_dates_ascending_and_the_latest_vintage(s) -> None:
    owner = seeded(s)
    s.user(owner)
    answer = s.rows("select markets.closes(%s::text[], %s::date)", (IDS, SINCE))[0][0]
    assert sorted(answer) == ["DGS10", "SPY", "TESTA"]  # a series without rows is absent, not an empty list
    assert [p[0] for p in answer["DGS10"]] == ["2026-11-12", "2026-11-13"]
    assert Decimal(str(answer["DGS10"][1][1])) == Decimal("4.12")  # not the older 4.00
    assert [p[0] for p in answer["TESTA"]] == ["2026-11-12", "2026-11-13"]
    assert all(len(p) == 2 for points in answer.values() for p in points)


def test_a_viewer_gets_shareable_sources_only_and_never_an_owner_only_ticker(s) -> None:
    owner = seeded(s)
    become(s, "viewer", owner)
    answer = s.rows("select markets.closes(%s::text[], %s::date)", (IDS, SINCE))[0][0]
    assert sorted(answer) == ["DGS10"]
    assert s.rows("select markets.closes(%s::text[], %s::date)", (["TESTA", "SPY"], SINCE))[0][0] == {}


def test_an_account_without_a_role_gets_nothing_and_anon_is_refused(s) -> None:
    owner = seeded(s)
    become(s, "no-role", owner)
    assert s.rows("select markets.closes(%s::text[], %s::date)", (IDS, SINCE))[0][0] == {}
    s.anon()
    s.refused("select markets.closes(array['DGS10'], date '2026-11-01')")


def test_the_limits_refuse_an_oversized_request(s) -> None:
    owner = seeded(s)
    s.user(owner)
    forty = [f"ID{i}" for i in range(40)]
    assert s.rows("select markets.closes(%s::text[], %s::date)", (forty, SINCE))[0][0] == {}  # 40 ids are allowed
    assert s.rows("select markets.closes(%s::text[], current_date - 5479)", (["DGS10"],))[0][0] is not None  # the floor itself
    assert s.rows("select markets.closes(%s::text[], %s::date)", ([], SINCE))[0][0] == {}
    invalid = psycopg.errors.InvalidParameterValue
    s.refused("select markets.closes(%s::text[], %s::date)", (forty + ["ID40"], SINCE), error=invalid)
    s.refused("select markets.closes(%s::text[], current_date - 5480)", (["DGS10"],), error=invalid)
    s.refused("select markets.closes(%s::text[], date '1900-01-01')", (["DGS10"],), error=invalid)
    s.refused("select markets.closes(null::text[], %s::date)", (SINCE,), error=invalid)
    s.refused("select markets.closes(%s::text[], null::date)", (["DGS10"],), error=invalid)


def test_the_function_runs_with_the_callers_rights_and_only_the_three_roles_may_call_it(s) -> None:
    s.admin()
    row = s.rows(
        "select p.prosecdef, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace"
        " where n.nspname = 'markets' and p.proname = 'closes'"
    )
    assert len(row) == 1
    assert row[0][0] is False  # security invoker
    assert row[0][1] in (['search_path=""'], ["search_path="])  # fixed and empty
    signature = "markets.closes(text[], date)"
    may = {
        role: s.rows("select has_function_privilege(%s, %s, 'execute')", (role, signature))[0][0]
        for role in ("anon", "authenticated", "ai_reader", "ingest_writer")
    }
    assert may == {"anon": False, "authenticated": True, "ai_reader": True, "ingest_writer": True}
