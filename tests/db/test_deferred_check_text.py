"""PLAN-0003 T1 — the proof ADR-0105 lists as not verified: a check of ours in the database refuses a change with its
own sentence and its own error code, and the data API hands both on unchanged.

Two forms of the same check are measured, each on a throwaway table this file makes and drops again (no migration):

* at the end of the TRANSACTION — a constraint trigger, `deferrable initially deferred` (ADR-0105 decision 2);
* at the end of the STATEMENT — an ordinary `after insert ... for each statement` trigger (ADR-0105's named fallback;
  the owner's answer 3 under the plan's deviations: it may be used only if this file proves it delivers the text).

Each form has a database test (psycopg, a real COMMIT on the test's own connection — the shared `db` fixture rolls
every test back, which would never reach a check that fires at commit) and a data-API test (the same insert sent
through the local PostgREST behind Kong as a signed-in owner). The data API's answer must equal the committed file
`web/tests/fixtures/deferred-check-error.json`, which the site's own tests read — so they cannot drift from what the
data API really sends.

The error code. `PF001`: a five-character SQLSTATE whose class `PF` PostgreSQL does not use (PL/pgSQL's own class is
`P0`), so no built-in error can be mistaken for ours. It is neither `P0001` (a plain `raise exception`, which every
unnamed error in any function shares) nor in a class PostgREST gives a meaning of its own: `PT…` sets the HTTP status
from the code, `PGRST…` are PostgREST's own errors, and `P0…` other than `P0001` is answered as a server error (500).
An unlisted class is answered with status 400 and the body {code, details, hint, message}. That last sentence and the
`PT`/`P0` rules are PostgREST's documented behaviour as remembered, not read in this repository (the repository's only
evidence is that a raised 22023 arrives as status 400 with that body — ADR-0106, web/e2e/fake-supabase.ts):
**to be confirmed by CI**, which is what the data-API tests below are for.

Where it runs: only where TEST_DATABASE_URL is set (tests/db/conftest.py skips the folder elsewhere). The data-API
tests also need TEST_API_URL, TEST_API_ANON_KEY and TEST_API_JWT_SECRET (the Supabase CLI's local development
values, handed over by .github/workflows/gates.yml); without TEST_API_URL they are skipped on a laptop and FAIL in CI.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
import uuid
from collections.abc import Iterator
from pathlib import Path

import httpx
import psycopg
import pytest

SENTENCE = "You hold 20 on that date"
CODE = "PF001"
RECORDED = Path(__file__).resolve().parents[2] / "web" / "tests" / "fixtures" / "deferred-check-error.json"

DB_URL = os.environ.get("TEST_DATABASE_URL", "")
API_URL = os.environ.get("TEST_API_URL", "").rstrip("/")
API_ANON_KEY = os.environ.get("TEST_API_ANON_KEY", "")
API_JWT_SECRET = os.environ.get("TEST_API_JWT_SECRET", "")
IN_CI = os.environ.get("GITHUB_ACTIONS") == "true"

# `public` is a schema the data API exposes (supabase/config.toml [api] schemas) and every role may use.
AT_COMMIT = "t1_proof_check_at_commit"
AT_STATEMENT = "t1_proof_check_at_statement"
FUNCTION = "t1_proof_refuse"

DROP = [
    f"drop table if exists public.{AT_COMMIT}",
    f"drop table if exists public.{AT_STATEMENT}",
    f"drop function if exists public.{FUNCTION}()",
]
CREATE = [
    f"""create function public.{FUNCTION}() returns trigger language plpgsql as $$
        begin
          raise exception '{SENTENCE}' using errcode = '{CODE}';
        end $$""",
    f"create table public.{AT_COMMIT} (id integer primary key, quantity numeric not null)",
    f"""create constraint trigger refuse_at_commit after insert on public.{AT_COMMIT}
        deferrable initially deferred for each row execute function public.{FUNCTION}()""",
    f"create table public.{AT_STATEMENT} (id integer primary key, quantity numeric not null)",
    f"""create trigger refuse_at_statement after insert on public.{AT_STATEMENT}
        for each statement execute function public.{FUNCTION}()""",
    f"grant select, insert on public.{AT_COMMIT}, public.{AT_STATEMENT} to authenticated",
    "notify pgrst, 'reload schema'",  # the data API reads the list of tables once and must be told about new ones
]


def _stored(table: str) -> int:
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        return conn.execute(f"select count(*) from public.{table}").fetchone()[0]


@pytest.fixture(scope="module")
def proof_tables() -> Iterator[None]:
    """The two throwaway tables, committed (the data API reads them on its own connection) and dropped at the end —
    also when a test fails, and before the start if an interrupted run left them behind."""
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        for sql in DROP:
            conn.execute(sql)
        try:
            for sql in CREATE:
                conn.execute(sql)
            yield
        finally:
            for sql in DROP:
                conn.execute(sql)
            conn.execute("notify pgrst, 'reload schema'")


def _is_our_refusal(error: psycopg.Error) -> None:
    assert error.sqlstate == CODE, f"the error code is {error.sqlstate!r}, not {CODE!r}: {error!r}"
    assert error.diag.message_primary == SENTENCE, f"the sentence is {error.diag.message_primary!r}: {error!r}"


def test_a_check_at_commit_fails_the_commit_with_its_own_text(proof_tables: None) -> None:
    conn = psycopg.connect(DB_URL)
    try:
        conn.execute(f"insert into public.{AT_COMMIT} (id, quantity) values (1, 25)")  # accepted: no error yet
        seen = conn.execute(f"select count(*) from public.{AT_COMMIT}").fetchone()[0]
        assert seen == 1, "the insert itself must be accepted; the check fires only at commit"
        with pytest.raises(psycopg.Error) as refused:
            conn.commit()
        _is_our_refusal(refused.value)
    finally:
        conn.rollback()
        conn.close()
    assert _stored(AT_COMMIT) == 0, "a refused commit must store no row"


def test_a_check_at_the_end_of_the_statement_fails_with_its_own_text(proof_tables: None) -> None:
    conn = psycopg.connect(DB_URL)
    try:
        with pytest.raises(psycopg.Error) as refused:
            conn.execute(f"insert into public.{AT_STATEMENT} (id, quantity) values (1, 25)")
        _is_our_refusal(refused.value)
        conn.rollback()
        conn.commit()  # nothing is left to commit, and nothing fails
    finally:
        conn.rollback()
        conn.close()
    assert _stored(AT_STATEMENT) == 0, "a refused statement must store no row"


# ---------------------------------------------------------------- the data API


def _segment(value: dict) -> bytes:
    return base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).rstrip(b"=")


def _signed_in_token(user_id: uuid.UUID) -> str:
    """A session token as Supabase Auth issues it for a signed-in account: HS256 over the local JWT secret. Signed by
    hand with the standard library — the project's .venv has no JWT package (ingest/requirements.txt)."""
    now = int(time.time())
    claims = {"aud": "authenticated", "role": "authenticated", "sub": str(user_id), "iat": now, "exp": now + 600}
    signing_input = _segment({"alg": "HS256", "typ": "JWT"}) + b"." + _segment(claims)
    signature = hmac.new(API_JWT_SECRET.encode(), signing_input, hashlib.sha256).digest()
    return (signing_input + b"." + base64.urlsafe_b64encode(signature).rstrip(b"=")).decode()


def _shown(answer: httpx.Response) -> str:
    """The data API's whole answer, for an assertion message: one CI run must be enough to correct the fixture."""
    return (
        f"\n--- the data API answered ---\nstatus: {answer.status_code}\n"
        f"content-type: {answer.headers.get('content-type')}\nbody: {answer.text}\n--- end ---"
    )


@pytest.fixture(scope="module")
def owner_api(proof_tables: None) -> Iterator[httpx.Client]:
    """An HTTP client for the local data API, signed in as the site's owner: a committed account with the owner role
    (removed again at the end), and a check that the data API itself reports that account as `owner`."""
    if not API_URL:
        if IN_CI:
            pytest.fail("TEST_API_URL is not set in CI: the step that starts the local Supabase must hand it over "
                        "(.github/workflows/gates.yml) — the data-API proof did not run")
        pytest.skip("TEST_API_URL is not set: the data-API tests run in CI only, against the local Supabase's data API")
    missing = [n for n, v in (("TEST_API_ANON_KEY", API_ANON_KEY), ("TEST_API_JWT_SECRET", API_JWT_SECRET)) if not v]
    assert not missing, f"TEST_API_URL is set but {', '.join(missing)} is not: the data-API proof cannot run"

    owner = uuid.uuid4()
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        conn.execute(
            "insert into auth.users (id, email, aud, role) values (%s, %s, 'authenticated', 'authenticated')",
            (owner, f"{owner.hex[:12]}@example.test"),
        )
        try:
            conn.execute(
                "insert into core.user_roles (user_id, role) values (%s, 'owner')"
                " on conflict (user_id) do update set role = 'owner'",
                (owner,),
            )
            headers = {"apikey": API_ANON_KEY, "Authorization": f"Bearer {_signed_in_token(owner)}"}
            with httpx.Client(base_url=f"{API_URL}/rest/v1", headers=headers, timeout=10) as client:
                _wait_until_served(client)
                role = client.post("/rpc/app_role", json={}, headers={"Content-Profile": "core"})
                assert role.status_code == 200 and role.json() == "owner", (
                    "the data API does not see the test account as the signed-in owner" + _shown(role)
                )
                yield client
        finally:
            conn.execute("delete from auth.users where id = %s", (owner,))  # its role row goes with it


def _wait_until_served(client: httpx.Client, seconds: float = 60.0) -> None:
    """Until the data API answers a read of both new tables (it reloads its list of tables after the `notify`). An API
    that never answers is a failure, not a skip: TEST_API_URL was set, so the proof was meant to run."""
    deadline = time.monotonic() + seconds
    last = "no answer yet"
    while True:
        try:
            answers = [client.get(f"/{t}", params={"select": "id"}) for t in (AT_COMMIT, AT_STATEMENT)]
            if all(a.status_code == 200 for a in answers):
                assert [a.json() for a in answers] == [[], []], "the throwaway tables must start empty"
                return
            last = "".join(_shown(a) for a in answers)
        except httpx.TransportError as error:
            last = f"{type(error).__name__}: {error}"
        if time.monotonic() > deadline:
            pytest.fail(f"the data API at TEST_API_URL did not serve the throwaway tables within {seconds:.0f} s: {last}")
        time.sleep(1)


def _the_data_api_refuses_with_our_text(client: httpx.Client, table: str) -> None:
    answer = client.post(f"/{table}", json={"id": 1, "quantity": 25}, headers={"Prefer": "return=minimal"})
    stored = _stored(table)
    recorded = json.loads(RECORDED.read_text(encoding="utf-8"))
    what = f"insert into {table} through the data API" + _shown(answer) + f"\nrows stored afterwards: {stored}"
    try:
        body = answer.json()
    except ValueError:
        pytest.fail(f"the answer is not JSON — {what}")
    assert isinstance(body, dict), f"the answer is not one JSON object — {what}"
    assert body.get("message") == SENTENCE, f"the sentence did not arrive — {what}"
    assert body.get("code") == CODE, f"the code did not arrive — {what}"
    assert stored == 0, f"a refused insert must store no row — {what}"
    assert body == recorded, f"the answer differs from {RECORDED.name} ({recorded}) — {what}"
    assert answer.status_code == 400, f"the status is not the 400 the site's browser test uses — {what}"


def test_the_data_api_returns_the_checks_text_and_code(owner_api: httpx.Client) -> None:
    """The form ADR-0105 decides on: the check fires at COMMIT, after the insert itself was accepted."""
    _the_data_api_refuses_with_our_text(owner_api, AT_COMMIT)


def test_the_data_api_returns_the_end_of_statement_checks_text_and_code(owner_api: httpx.Client) -> None:
    """ADR-0105's fallback form: the same check at the end of the statement."""
    _the_data_api_refuses_with_our_text(owner_api, AT_STATEMENT)
