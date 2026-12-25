"""SPEC-0025 REQ-2501, REQ-2509, AC-2501, AC-2513; ADR-0116 §6 (CI database): only the owner reads Research's requests and
reports, saves a request and deletes his own; the run's role reads requests and adds reports and nothing else; the daily
job, a viewer, an account without a role, `anon` and the AI role get nothing; nobody changes or truncates."""

from __future__ import annotations

import json
import uuid
from pathlib import Path

import psycopg
import pytest

MIGRATION = Path(__file__).resolve().parents[2] / "supabase" / "migrations" / "20261225001200_spec0025_research.sql"
REQUESTS, REPORTS = "markets.research_requests", "markets.research_reports"
REQUEST = (
    f"insert into {REQUESTS} (created_by, mode, language, country, topic, own_topic, standards)"
    " values (%s, %s, %s, %s, %s, %s, %s) returning id"
)
REPORT = (
    f"insert into {REPORTS} (request_id, status, reason, model, body, documents, searches)"
    " values (%s, %s, %s, %s, %s, '[{\"address\": \"https://fsb.test/1\"}]', '[\"a search\"]') returning id"
)
BODY = {"methods": [{"name": "legal analyst", "version": 1}], "review": [{"op": "mark", "id": "s1"}]}
OUTSIDERS = ["viewer", "no role", "anon", "ai_reader", "ingest_writer"]
NO_GRANT = ("anon", "ai_reader", "ingest_writer")
WRONG = psycopg.errors.CheckViolation


def request(created_by: uuid.UUID | None, **fields: object) -> tuple:
    row = {"mode": "overview", "language": "en", "country": "Uzbekistan", "topic": "supervision", "own_topic": None,
           "standards": []} | fields
    return (created_by, *row.values())


def report(rid: uuid.UUID, status: str = "ok", reason: str | None = None, model: str | None = "m",
           body: object = BODY) -> tuple:
    return rid, status, reason, model, None if body is None else json.dumps(body)


def become(s, who: str) -> uuid.UUID | None:
    """Takes the role; returns the account's id for the roles that are an account."""
    if who == "anon":
        s.anon()
    elif who in ("ai_reader", "ingest_writer", "research_writer"):
        s.role(who)
    else:
        uid = s.new_account()
        if who == "owner":
            s.make_owner(uid)
        elif who == "no role":
            s.admin()
            s.conn.execute("delete from core.user_roles where user_id = %s", (uid,))
        s.user(uid)
        return uid
    return None


def saved(s, **fields: object) -> tuple[uuid.UUID, uuid.UUID]:
    """The owner and a request he saved himself, without a report."""
    owner = become(s, "owner")
    return owner, s.rows(REQUEST, request(owner, **fields))[0][0]


def seed(s) -> tuple[uuid.UUID, uuid.UUID, int]:
    """The owner, his request and its report, stored by the run's role."""
    owner, rid = saved(s)
    s.role("research_writer")
    return owner, rid, s.rows(REPORT, report(rid))[0][0]


def counts(s) -> tuple[int, int]:
    s.admin()
    return s.rows(f"select (select count(*) from {REQUESTS}), (select count(*) from {REPORTS})")[0]


# ---------------------------------------------------------------- who reads, saves and deletes


@pytest.mark.parametrize("who", ["owner", "research_writer"])
def test_the_owner_and_the_runs_role_read_both(s, who: str) -> None:
    owner, rid, report_id = seed(s)
    s.user(owner) if who == "owner" else s.role(who)
    assert s.rows(f"select id, created_by, country from {REQUESTS}") == [(rid, owner, "Uzbekistan")]
    assert s.rows(f"select id, request_id, status, body from {REPORTS}") == [(report_id, rid, "ok", BODY)]


@pytest.mark.parametrize("with_report", [True, False])
@pytest.mark.parametrize("who", OUTSIDERS)
def test_others_read_nothing_store_nothing_and_delete_nothing(s, who: str, with_report: bool) -> None:
    owner, rid = saved(s)
    if with_report:
        s.role("research_writer")
        s.rows(REPORT, report(rid))
    uid = become(s, who)
    for table in (REPORTS, REQUESTS):
        if who in NO_GRANT:
            s.refused(f"select * from {table}")
            s.refused(f"delete from {table}")
        else:
            assert s.rows(f"select * from {table}") == [], table
            assert s.conn.execute(f"delete from {table}").rowcount == 0, table
    s.refused(REQUEST, request(uid or owner))
    s.refused(REQUEST, request(owner))
    s.refused(REPORT, report(rid))
    assert counts(s) == (1, int(with_report))


def test_the_runs_role_saves_no_request_and_deletes_nothing(s) -> None:
    owner, _, _ = seed(s)
    s.role("research_writer")
    s.refused(REQUEST, request(owner))
    s.refused(f"delete from {REPORTS}")
    s.refused(f"delete from {REQUESTS}")


def test_the_owner_saves_only_requests_of_his_own_and_no_report(s) -> None:
    _, rid = saved(s)
    s.refused(REQUEST, request(uuid.uuid4()))
    s.refused(REPORT, report(rid))


def test_the_owner_deletes_a_report_and_then_its_request(s) -> None:
    owner, rid, _ = seed(s)
    s.user(owner)
    s.refused(f"delete from {REQUESTS} where id = %s", (rid,), error=psycopg.errors.ForeignKeyViolation)
    assert s.conn.execute(f"delete from {REPORTS} where request_id = %s", (rid,)).rowcount == 1
    assert s.conn.execute(f"delete from {REQUESTS} where id = %s", (rid,)).rowcount == 1
    assert counts(s) == (0, 0)


def test_the_owner_deletes_a_request_that_never_got_a_report(s) -> None:
    _, rid = saved(s)
    assert s.conn.execute(f"delete from {REQUESTS} where id = %s", (rid,)).rowcount == 1
    assert counts(s) == (0, 0)


def test_an_owner_does_not_delete_another_accounts_rows(s) -> None:
    first, _, _ = seed(s)
    s.admin()  # one owner at a time: the role moves to another account
    s.conn.execute("update core.user_roles set role = 'viewer' where user_id = %s", (first,))
    become(s, "owner")
    assert s.conn.execute(f"delete from {REPORTS}").rowcount == 0
    assert s.conn.execute(f"delete from {REQUESTS}").rowcount == 0


# ---------------------------------------------------------------- rights, exactly


def grants(s, where: str, params: tuple) -> set[tuple[str, str, str]]:
    s.admin()
    return set(s.rows(
        "select n.nspname || '.' || c.relname, coalesce(r.rolname, 'public'), a.privilege_type"
        " from pg_class c join pg_namespace n on n.oid = c.relnamespace"
        " cross join lateral aclexplode(c.relacl) a left join pg_roles r on r.oid = a.grantee"
        f" where a.grantee <> c.relowner and {where}", params))


def test_the_rights_on_the_two_tables_are_exactly_these(s) -> None:
    assert grants(s, "n.nspname || '.' || c.relname = any(%s)", ([REQUESTS, REPORTS],)) == {
        (REQUESTS, "authenticated", "SELECT"), (REQUESTS, "authenticated", "INSERT"), (REQUESTS, "authenticated", "DELETE"),
        (REPORTS, "authenticated", "SELECT"), (REPORTS, "authenticated", "DELETE"),
        (REQUESTS, "research_writer", "SELECT"),
        (REPORTS, "research_writer", "SELECT"), (REPORTS, "research_writer", "INSERT"),
    }


def test_the_runs_role_has_rights_on_no_other_table(s) -> None:
    assert {table for table, _, _ in grants(s, "r.rolname = %s", ("research_writer",))} == {REQUESTS, REPORTS}


def test_the_site_deletes_from_no_other_table_of_these_schemas(s) -> None:
    found = grants(s, "n.nspname in ('core', 'markets') and r.rolname = 'authenticated' and a.privilege_type = %s", ("DELETE",))
    assert {table for table, _, _ in found} == {REQUESTS, REPORTS}


# ---------------------------------------------------------------- nobody changes a row

CHANGES = (f"update {REQUESTS} set country = 'Other'", f"update {REPORTS} set model = 'x'",
           f"truncate {REQUESTS} cascade", f"truncate {REPORTS}")


@pytest.mark.parametrize("who", ["owner", "research_writer", *OUTSIDERS])
def test_no_role_changes_or_truncates(s, who: str) -> None:
    owner, _, _ = seed(s)
    s.user(owner) if who == "owner" else become(s, who)
    for sql in CHANGES:
        s.refused(sql)


def test_even_the_tables_owner_cannot_change_or_truncate(s) -> None:
    seed(s)
    s.admin()
    for sql in CHANGES:
        s.refused(sql, error=psycopg.errors.RaiseException)  # core.refuse_change()


# ---------------------------------------------------------------- what a row may hold


@pytest.mark.parametrize("fields", [
    {"topic": None, "own_topic": "x" * 300, "language": "ka"},
    {"mode": "comparison", "standards": ["brrd", "good-practice"]},
], ids=str)
def test_the_forms_choices_are_stored(s, fields: dict) -> None:
    saved(s, **fields)


@pytest.mark.parametrize("fields", [
    {"country": " "}, {"country": "x" * 101}, {"country": "Uzbek\nistan"}, {"topic": "weather"}, {"topic": None},
    {"own_topic": "both"}, {"topic": None, "own_topic": "x" * 301}, {"topic": None, "own_topic": "  "},
    {"mode": "probe"}, {"language": "fr"}, {"standards": ["brrd"]}, {"mode": "comparison"},
    {"mode": "comparison", "standards": ["brrd", "brrd"]}, {"mode": "comparison", "standards": ["other"]},
    {"mode": "comparison", "standards": ["brrd", "good-practice", "iadi-core-principles"]},
    {"mode": "comparison", "standards": ["brrd", None]},
], ids=str)
def test_a_request_outside_the_form_is_refused(s, fields: dict) -> None:
    owner = become(s, "owner")
    s.refused(REQUEST, request(owner, **fields), error=WRONG)


def test_a_refused_report_has_one_reason_of_the_list_and_no_body(s) -> None:
    _, rid = saved(s)
    s.role("research_writer")
    s.refused(REPORT, report(rid, "refused", "plan_limit"), error=WRONG)  # with a body
    s.refused(REPORT, report(rid, "refused", None, body=None), error=WRONG)
    s.refused(REPORT, report(rid, "refused", "the page said so", body=None), error=WRONG)
    s.refused(REPORT, report(rid, "ok", "plan_limit"), error=WRONG)
    s.rows(REPORT, report(rid, "refused", "plan_limit", model=None, body=None))
    s.refused(REPORT, report(rid), error=psycopg.errors.UniqueViolation)  # one result a request


@pytest.mark.parametrize("wrong", [
    {"body": None}, {"body": {}}, {"body": {"methods": []}}, {"body": {"review": []}},
    {"body": {"methods": "x", "review": []}}, {"model": None},
], ids=str)
def test_a_good_report_keeps_its_model_methods_and_review(s, wrong: dict) -> None:
    _, rid = saved(s)
    s.role("research_writer")
    s.refused(REPORT, report(rid, **wrong), error=WRONG)


# ---------------------------------------------------------------- the role comes first


def test_the_migration_stops_without_the_role(s) -> None:
    s.admin()
    s.conn.execute("alter role research_writer rename to research_writer_away")  # rolled back with the test
    guard, end, _ = MIGRATION.read_text(encoding="utf-8").partition("end\n$$;")
    with pytest.raises(psycopg.errors.RaiseException, match="role research_writer is missing"):
        with s.conn.transaction():
            s.conn.execute(guard + end)
