"""D-095 (PLAN-0003 T9; ADR-0105 decision 4) — `core.last_full_check()`: the one thing the ingest job may learn from
the run log is when the last full pass succeeded. Against the CI database: the job's role gets the right time and
still cannot read `core.job_runs`; no role of the site may call the function, in the database or through the data API;
the down script removes the function and changes no run record, and the migration applies again after it.

Each test runs in one transaction that the `db` fixture rolls back — DDL included.
"""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import hmac
import json
import os
import time
import uuid
from pathlib import Path

import httpx
import pytest

from ingest.job import KIND_BASIS_BACKFILL, KIND_FULL_CHECK, KIND_FULL_SERIES, SQL_LAST_FULL_PASS, last_full_pass

ROOT = Path(__file__).resolve().parents[2]
UP = ROOT / "supabase" / "migrations" / "20261223000100_d095_last_full_check.sql"
DOWN = ROOT / "supabase" / "down" / "20261223000100_d095_last_full_check.down.sql"

UTC = dt.timezone.utc
T0 = dt.datetime(2026, 12, 1, 2, 17, tzinfo=UTC)
MINUTE, DAY = dt.timedelta(minutes=1), dt.timedelta(days=1)
CALL = "select core.last_full_check()"
ROLES = ["public", "anon", "authenticated", "ai_reader", "ingest_writer"]
GRANTED = (
    "select r from unnest(%s::text[]) r where has_function_privilege(r::name, 'core.last_full_check()', 'execute')"
)
EXISTS = "select to_regprocedure('core.last_full_check()') is not null"
# every column of every run record, in a fixed order: one changed value anywhere changes the checksum
RUNS = "select count(*), md5(coalesce(string_agg(j::text, '|' order by j.run_id), '')) from core.job_runs j"


def record(s, ended: dt.datetime, result: str, kind: str | None) -> None:
    """One run record, written by the job's own role the way ingest/job.py writes it."""
    s.role("ingest_writer")
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text, kind)"
        " values (%s, 'yahoo', %s, %s, %s, 0, %s, %s)",
        (uuid.uuid4(), ended - MINUTE, ended, result, None if result == "success" else "Prices: full pass: failed", kind),
    )


def asked_by_the_job(s) -> dt.datetime | None:
    s.role("ingest_writer")
    rows = s.rows(CALL)
    assert len(rows) == 1 and len(rows[0]) == 1, f"one value, nothing else: {rows}"
    return rows[0][0]


def test_the_job_gets_the_time_of_the_last_successful_full_pass_and_nothing_else(s) -> None:
    assert asked_by_the_job(s) is None, "no full pass yet: NULL (the CI database holds no run record of a full pass)"
    record(s, T0, "success", None)  # an ordinary daily run
    record(s, T0 + MINUTE, "success", KIND_FULL_SERIES)  # one ticker's run inside a pass: not the pass itself
    record(s, T0 + 2 * MINUTE, "failed", KIND_FULL_CHECK)  # a check that failed for a ticker
    record(s, T0 + 3 * MINUTE, "failed", KIND_BASIS_BACKFILL)
    record(s, T0 + 4 * MINUTE, "success", "something-else")
    assert asked_by_the_job(s) is None, "only a successful full pass counts"

    record(s, T0 + DAY, "success", KIND_BASIS_BACKFILL)  # the backfill is a full pass (ingest/job.py)
    assert asked_by_the_job(s) == T0 + DAY
    record(s, T0 + 9 * DAY, "success", KIND_FULL_CHECK)
    record(s, T0 + 3 * DAY, "success", KIND_FULL_CHECK)  # written later, ended earlier: the newest end wins
    assert asked_by_the_job(s) == T0 + 9 * DAY
    record(s, T0 + 20 * DAY, "failed", KIND_FULL_CHECK)  # a later failure does not move it
    record(s, T0 + 21 * DAY, "success", None)  # nor does a later ordinary run
    assert asked_by_the_job(s) == T0 + 9 * DAY

    # the job's own code asks the function and gets the same answer
    assert SQL_LAST_FULL_PASS == CALL, "ingest/job.py must ask the function, not the table"
    assert last_full_pass(s.conn) == (True, T0 + 9 * DAY)


def test_the_job_still_cannot_read_the_run_log(s) -> None:
    record(s, T0, "success", KIND_FULL_CHECK)
    s.role("ingest_writer")
    for sql in (
        "select * from core.job_runs",
        "select ended_at from core.job_runs",
        "select count(*) from core.job_runs",
        "select max(ended_at) from core.job_runs where result = 'success'",
    ):
        s.refused(sql)
    s.admin()
    may = s.rows(
        "select p from unnest(array['SELECT', 'UPDATE', 'DELETE', 'TRUNCATE']) p"
        " where has_table_privilege('ingest_writer', 'core.job_runs', p)"
    )
    assert may == [], f"ingest_writer has more than INSERT on core.job_runs: {may}"
    assert s.rows("select has_table_privilege('ingest_writer', 'core.job_runs', 'INSERT')") == [(True,)]


@pytest.mark.parametrize("who", ["owner", "viewer", "no-role", "anon", "ai_reader"])
def test_no_role_of_the_site_may_call_it(s, who: str) -> None:
    record(s, T0, "success", KIND_FULL_CHECK)
    if who == "owner":
        account = s.new_account()
        s.make_owner(account)
        s.user(account)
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
    s.refused(CALL)  # permission denied for function last_full_check
    s.refused("select * from core.last_full_check()")
    s.admin()
    assert s.rows(GRANTED, (ROLES,)) == [("ingest_writer",)], "exactly one role may execute the function"


def test_it_is_one_function_without_arguments_that_runs_as_its_owner_with_an_empty_search_path(s) -> None:
    s.admin()
    rows = s.rows(
        "select p.pronargs, pg_get_function_result(p.oid), p.prosecdef, p.provolatile, p.proretset, p.proconfig"
        " from pg_proc p join pg_namespace n on n.oid = p.pronamespace"
        " where n.nspname = 'core' and p.proname = 'last_full_check'"
    )
    assert len(rows) == 1, f"one function of that name, no overloads: {rows}"
    nargs, returns, definer, volatility, is_set, config = rows[0]
    assert (nargs, returns, definer, is_set) == (0, "timestamp with time zone", True, False), rows
    assert volatility in ("s", b"s"), f"STABLE: {volatility!r}"
    assert config in (['search_path=""'], ["search_path="]), f"an empty search_path: {config}"


def test_the_down_script_removes_the_function_only_and_the_migration_applies_again(s) -> None:
    record(s, T0, "success", None)
    record(s, T0 + DAY, "success", KIND_FULL_CHECK)
    record(s, T0 + 2 * DAY, "failed", KIND_FULL_CHECK)
    s.admin()
    before = s.rows(RUNS)
    assert before[0][0] >= 3, f"the test's own run records are missing: {before}"
    assert s.rows(EXISTS) == [(True,)], "the migration is not applied where the tests run"

    s.conn.execute(DOWN.read_text(encoding="utf-8"))
    assert s.rows(EXISTS) == [(False,)], "the down script left the function behind"
    assert s.rows(RUNS) == before, "the down script changed a run record"
    # code deployed without the function: the job learns "could not ask", its connection stays usable, it still inserts
    s.role("ingest_writer")
    assert last_full_pass(s.conn) == (False, None)
    assert s.rows("select 1") == [(1,)], "a failed call must not break the job's connection"
    s.refused("select * from core.job_runs")
    record(s, T0 + 3 * DAY, "success", None)

    s.admin()
    between = s.rows(RUNS)
    s.conn.execute(DOWN.read_text(encoding="utf-8"))  # safe to run twice
    s.conn.execute(UP.read_text(encoding="utf-8"))
    assert s.rows(EXISTS) == [(True,)], "the migration did not add the function back"
    assert s.rows(RUNS) == between, "the migration changed a run record"
    assert s.rows(GRANTED, (ROLES,)) == [("ingest_writer",)], "the grants after applying it again"
    assert asked_by_the_job(s) == T0 + DAY
    s.refused("select * from core.job_runs")


def _api_token(user_id: uuid.UUID, secret: str) -> str:
    """A signed-in session token for the local data API (HS256, standard library only), as in test_portfolio_access."""
    def segment(value: dict) -> bytes:
        return base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).rstrip(b"=")
    now = int(time.time())
    claims = {"aud": "authenticated", "role": "authenticated", "sub": str(user_id), "iat": now, "exp": now + 600}
    signing_input = segment({"alg": "HS256", "typ": "JWT"}) + b"." + segment(claims)
    signature = hmac.new(secret.encode(), signing_input, hashlib.sha256).digest()
    return (signing_input + b"." + base64.urlsafe_b64encode(signature).rstrip(b"=")).decode()


@pytest.mark.parametrize("who", ["anon", "signed-in"])
@pytest.mark.parametrize("method", ["post", "get"])
def test_rpc_last_full_check_is_refused_through_the_data_api(who: str, method: str) -> None:
    """`/rpc/last_full_check` as the two roles the data API can take (every signed-in account is the database role
    `authenticated`; ai_reader and ingest_writer never come through the data API). A STABLE function can also be
    called with GET, so both are tried."""
    api_url = os.environ.get("TEST_API_URL", "").rstrip("/")
    anon_key = os.environ.get("TEST_API_ANON_KEY", "")
    secret = os.environ.get("TEST_API_JWT_SECRET", "")
    if not (api_url and anon_key and secret):
        if os.environ.get("GITHUB_ACTIONS") == "true":
            pytest.fail("the data API's address or keys are not set in CI (.github/workflows/gates.yml)")
        pytest.skip("TEST_API_URL is not set: the data-API test runs in CI only")
    bearer = anon_key if who == "anon" else _api_token(uuid.uuid4(), secret)
    url = f"{api_url}/rest/v1/rpc/last_full_check"
    if method == "post":
        headers = {"apikey": anon_key, "Authorization": f"Bearer {bearer}", "Content-Profile": "core"}
        answer = httpx.post(url, json={}, headers=headers, timeout=10)
    else:
        headers = {"apikey": anon_key, "Authorization": f"Bearer {bearer}", "Accept-Profile": "core"}
        answer = httpx.get(url, headers=headers, timeout=10)
    shown = f"status {answer.status_code}, body {answer.text}"
    assert answer.status_code in (401, 403, 404), f"/rpc/last_full_check as {who} ({method}) was not refused: {shown}"
