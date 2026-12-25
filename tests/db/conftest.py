"""Database tests (ADR-0100): they run only where TEST_DATABASE_URL names a local Supabase database — the CI `gates`
job on Ubuntu starts one with `supabase start`. Elsewhere every test here is reported as skipped.

Each test runs in one transaction that is rolled back, so the database is left as the migrations made it. Roles are
taken with SET LOCAL ROLE; a logged-in account is simulated the way Supabase's API does it, through the
`request.jwt.claims` setting that `auth.uid()` reads.
"""

from __future__ import annotations

import json
import os
import uuid
from collections.abc import Callable, Iterator

import pytest

URL = os.environ.get("TEST_DATABASE_URL", "")

if not URL:
    pytest.skip("TEST_DATABASE_URL is not set: database tests run in CI only (ADR-0100)", allow_module_level=True)

import psycopg  # noqa: E402  (imported after the skip on purpose)


@pytest.fixture(scope="session", autouse=True)
def _role_membership() -> None:
    """The test login (postgres) must be able to SET ROLE to the project's roles (supabase/roles.sql grants it)."""
    with psycopg.connect(URL, autocommit=True) as conn:
        for role in ("ai_reader", "ingest_writer", "research_writer"):
            member = conn.execute(
                "select pg_has_role(current_user, %s, 'SET')", (role,)
            ).fetchone()[0]
            assert member, f"postgres cannot SET ROLE {role}: check supabase/roles.sql"


@pytest.fixture()
def db() -> Iterator[psycopg.Connection]:
    conn = psycopg.connect(URL)
    try:
        yield conn
    finally:
        conn.rollback()
        conn.close()


class Session:
    """Switches the role inside the test's transaction."""

    def __init__(self, conn: psycopg.Connection) -> None:
        self.conn = conn

    def admin(self) -> None:
        self.conn.execute("reset role")
        self.conn.execute("select set_config('request.jwt.claims', '', true)")

    def anon(self) -> None:
        self.admin()
        self.conn.execute("set local role anon")

    def user(self, user_id: uuid.UUID) -> None:
        self.admin()
        claims = json.dumps({"sub": str(user_id), "role": "authenticated"})
        self.conn.execute("select set_config('request.jwt.claims', %s, true)", (claims,))
        self.conn.execute("set local role authenticated")

    def role(self, name: str) -> None:
        self.admin()
        self.conn.execute(f"set local role {name}")

    def new_account(self) -> uuid.UUID:
        """A Supabase Auth account, created the way the dashboard does it: a row in auth.users."""
        self.admin()
        user_id = uuid.uuid4()
        self.conn.execute(
            "insert into auth.users (id, email, aud, role) values (%s, %s, 'authenticated', 'authenticated')",
            (user_id, f"{user_id.hex[:12]}@example.test"),
        )
        return user_id

    def make_owner(self, user_id: uuid.UUID) -> None:
        self.admin()
        self.conn.execute("update core.user_roles set role = 'owner' where user_id = %s", (user_id,))

    def rows(self, sql: str, params: tuple = ()) -> list[tuple]:
        return self.conn.execute(sql, params).fetchall()

    def refused(self, sql: str, params: tuple = (), error: type[Exception] = psycopg.errors.InsufficientPrivilege) -> None:
        with pytest.raises(error):
            with self.conn.transaction():
                self.conn.execute(sql, params)


@pytest.fixture()
def s(db: psycopg.Connection) -> Session:
    return Session(db)


# A figure a test measured in the database, for a person to read in the run's output. Printed in the middle of the run
# it is lost: the `unit` gate shows only the last lines of a passing run. So it is printed again at the end.
_MEASURED: list[str] = []


@pytest.fixture()
def measured() -> Callable[[str], None]:
    """Hands a test the way to leave one line for the end of the run's output."""
    return _MEASURED.append


def pytest_terminal_summary(terminalreporter: pytest.TerminalReporter) -> None:
    for line in _MEASURED:
        terminalreporter.write_line(line)
