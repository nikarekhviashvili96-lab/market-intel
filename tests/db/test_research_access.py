"""SPEC-0025 REQ-2501, REQ-2509, AC-2501, AC-2513; ADR-0116 §6 as changed by ADR-0118 §1 (CI database): only the owner
reads Research's requests and reports on the site, saves a request and deletes his own. The run's two database jobs
connect as the daily job's role, `ingest_writer`, which has exactly three rights here: it reads the requests, reads the
reports and adds a report. A viewer, an account without a role, `anon` and the AI role get nothing; nobody changes or
truncates. There is no separate role for Research."""

from __future__ import annotations

import contextlib
import datetime as dt
import json
import uuid
from pathlib import Path

import psycopg
import pytest

from ingest.research import check, prepare, store

MIGRATION = Path(__file__).resolve().parents[2] / "supabase" / "migrations" / "20261226002100_spec0025_research.sql"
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
JOB = "ingest_writer"  # the role of the `prepare` and `store` jobs (ADR-0118 §1)
OUTSIDERS = ["viewer", "no role", "anon", "ai_reader"]
NO_GRANT = ("anon", "ai_reader")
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
    elif who in ("ai_reader", JOB):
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
    """The owner, his request and its report, stored by the job's role."""
    owner, rid = saved(s)
    s.role(JOB)
    return owner, rid, s.rows(REPORT, report(rid))[0][0]


def counts(s) -> tuple[int, int]:
    s.admin()
    return s.rows(f"select (select count(*) from {REQUESTS}), (select count(*) from {REPORTS})")[0]


# ---------------------------------------------------------------- the owner and the outsiders


def test_the_owner_reads_both(s) -> None:
    owner, rid, report_id = seed(s)
    s.user(owner)
    assert s.rows(f"select id, created_by, country from {REQUESTS}") == [(rid, owner, "Uzbekistan")]
    assert s.rows(f"select id, request_id, status, body from {REPORTS}") == [(report_id, rid, "ok", BODY)]


@pytest.mark.parametrize("with_report", [True, False])
@pytest.mark.parametrize("who", OUTSIDERS)
def test_others_read_nothing_store_nothing_and_delete_nothing(s, who: str, with_report: bool) -> None:
    owner, rid = saved(s)
    if with_report:
        s.role(JOB)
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


# ---------------------------------------------------------------- the job's role: three rights, each its own case


def test_the_ingest_role_reads_a_request(s) -> None:
    owner, rid = saved(s)
    s.role(JOB)
    assert s.rows(f"select id, created_by, country from {REQUESTS}") == [(rid, owner, "Uzbekistan")]


def test_the_ingest_role_reads_a_report(s) -> None:
    _, rid, report_id = seed(s)
    s.role(JOB)
    assert s.rows(f"select id, request_id, status, body from {REPORTS}") == [(report_id, rid, "ok", BODY)]


def test_the_ingest_role_inserts_a_report(s) -> None:
    _, rid = saved(s)
    s.role(JOB)
    assert s.conn.execute(REPORT, report(rid)).rowcount == 1
    assert counts(s) == (1, 1)


def test_the_ingest_role_inserts_no_request(s) -> None:
    owner, _ = saved(s)
    s.role(JOB)
    s.refused(REQUEST, request(owner))
    s.refused(REQUEST, request(None))
    assert counts(s) == (1, 0)


FOURTH = {
    "update a request": f"update {REQUESTS} set country = 'Other'",
    "update a report": f"update {REPORTS} set model = 'x'",
    "delete a request": f"delete from {REQUESTS}",
    "delete a report": f"delete from {REPORTS}",
    "truncate the requests": f"truncate {REQUESTS} cascade",
    "truncate the reports": f"truncate {REPORTS}",
}


@pytest.mark.parametrize("what", list(FOURTH))
def test_the_ingest_role_may_not(s, what: str) -> None:
    """Refused for want of the right itself (not by the trigger, which would refuse the table's owner too)."""
    seed(s)
    s.role(JOB)
    s.refused(FOURTH[what])
    assert counts(s) == (1, 1)


# ---------------------------------------------------------------- rights, exactly

RIGHTS = ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER")
THREE = {(REQUESTS, "SELECT"), (REPORTS, "SELECT"), (REPORTS, "INSERT")}


def test_the_ingest_roles_effective_rights_on_the_two_tables_are_the_three(s) -> None:
    """From the catalogue, so a right that came through `public`, a default or a role it is a member of counts too."""
    s.admin()
    has = {(table, right) for table in (REQUESTS, REPORTS) for right in RIGHTS
           if s.rows("select has_table_privilege(%s, %s, %s)", (JOB, table, right))[0][0]}
    assert has == THREE
    columns = {(table, right) for table in (REQUESTS, REPORTS) for right in ("SELECT", "INSERT", "UPDATE", "REFERENCES")
               if s.rows("select has_any_column_privilege(%s, %s, %s)", (JOB, table, right))[0][0]}
    assert columns == THREE  # no right on a single column beyond what the table's own rights give
    assert s.rows("select rolsuper, rolbypassrls, rolcreaterole from pg_roles where rolname = %s", (JOB,)) == [(False, False, False)]
    assert s.rows("select count(*) from pg_class c join pg_roles r on r.oid = c.relowner"
                  " where c.oid = any(%s::regclass[]) and r.rolname = %s", ([REQUESTS, REPORTS], JOB)) == [(0,)]


def test_the_ingest_role_needs_no_sequence_for_a_report(s) -> None:
    s.admin()
    [(sequence,)] = s.rows("select pg_get_serial_sequence(%s, 'id')", (REPORTS,))
    assert s.rows("select has_sequence_privilege(%s, %s, 'USAGE'), has_sequence_privilege(%s, %s, 'UPDATE'),"
                  " has_sequence_privilege(%s, %s, 'SELECT')", (JOB, sequence) * 3) == [(False, False, False)]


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
        (REQUESTS, JOB, "SELECT"),
        (REPORTS, JOB, "SELECT"), (REPORTS, JOB, "INSERT"),
    }


def test_the_row_rules_of_the_two_tables_are_exactly_these(s) -> None:
    s.admin()
    found = {(f"{schema}.{table}", command, tuple(roles)) for schema, table, command, roles in s.rows(
        "select schemaname, tablename, cmd, roles::text[] from pg_policies where schemaname = 'markets'"
        " and tablename in ('research_requests', 'research_reports')")}
    assert found == {
        (REQUESTS, "SELECT", ("authenticated",)), (REQUESTS, "INSERT", ("authenticated",)), (REQUESTS, "DELETE", ("authenticated",)),
        (REPORTS, "SELECT", ("authenticated",)), (REPORTS, "DELETE", ("authenticated",)),
        (REQUESTS, "SELECT", (JOB,)),
        (REPORTS, "SELECT", (JOB,)), (REPORTS, "INSERT", (JOB,)),
    }
    assert s.rows("select relrowsecurity from pg_class where oid = any(%s::regclass[])", ([REQUESTS, REPORTS],)) == [(True,), (True,)]


def test_there_is_no_separate_role_for_research(s) -> None:
    s.admin()
    assert s.rows("select rolname from pg_roles where rolname like 'research%%'") == []


def test_the_site_deletes_from_no_other_table_of_these_schemas(s) -> None:
    found = grants(s, "n.nspname in ('core', 'markets') and r.rolname = 'authenticated' and a.privilege_type = %s", ("DELETE",))
    assert {table for table, _, _ in found} == {REQUESTS, REPORTS}


# ---------------------------------------------------------------- nobody changes a row

CHANGES = (f"update {REQUESTS} set country = 'Other'", f"update {REPORTS} set model = 'x'",
           f"truncate {REQUESTS} cascade", f"truncate {REPORTS}")


@pytest.mark.parametrize("who", ["owner", JOB, *OUTSIDERS])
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


FOCUS = f"insert into {REQUESTS} (created_by, mode, country, topic, focus) values (%s, 'overview', 'Uzbekistan', 'supervision', %s) returning focus"


@pytest.mark.parametrize("focus", [None, "x", "Who pays into the fund, and what happens when it is not enough?", "ვინ იხდის?", "x" * 400], ids=str)
def test_what_interests_the_owner_most_is_stored_and_read_by_him_and_the_job(s, focus: str | None) -> None:
    owner = become(s, "owner")
    assert s.rows(FOCUS, (owner, focus)) == [(focus,)]
    s.role(JOB)
    assert s.rows(f"select focus from {REQUESTS}") == [(focus,)]


@pytest.mark.parametrize("focus", ["", "   ", "x" * 401, "two\nlines", "a\ttab"], ids=ascii)
def test_a_focus_outside_the_form_is_refused(s, focus: str) -> None:
    s.refused(FOCUS, (become(s, "owner"), focus), error=WRONG)


def test_the_focus_opens_nothing_new(s) -> None:
    """The table's own rights cover the column: an outsider saves and reads none, and nobody changes one."""
    owner, _ = saved(s)
    for who in OUTSIDERS:
        uid = become(s, who)
        s.refused(FOCUS, (uid or owner, "mine"))
        if who in NO_GRANT:
            s.refused(f"select focus from {REQUESTS}")
        else:
            assert s.rows(f"select focus from {REQUESTS}") == []
    s.user(owner)
    s.refused(f"update {REQUESTS} set focus = 'other'")
    s.admin()
    s.refused(f"update {REQUESTS} set focus = 'other'", error=psycopg.errors.RaiseException)
    assert s.rows("select count(*) from pg_attribute where attrelid = %s::regclass and attacl is not null", (REQUESTS,)) == [(0,)]


def test_a_refused_report_has_one_reason_of_the_list_and_no_body(s) -> None:
    _, rid = saved(s)
    s.role(JOB)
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
    s.role(JOB)
    s.refused(REPORT, report(rid, **wrong), error=WRONG)


def test_a_report_of_no_saved_request_is_refused(s) -> None:
    saved(s)
    s.role(JOB)
    s.refused(REPORT, report(uuid.uuid4()), error=psycopg.errors.ForeignKeyViolation)


# ---------------------------------------------------------------- the two jobs' own SQL, as the job's role (D-276)


def test_prepare_reads_a_request_with_its_real_sql(s) -> None:
    _, rid = saved(s)
    s.role(JOB)
    assert prepare.read_request(s.conn, str(rid), "overview") == {
        "id": str(rid), "mode": "overview", "language": "en", "country": "Uzbekistan", "topic": "supervision", "own_topic": None,
        "standards": [], "focus": None}
    with pytest.raises(prepare.Stop, match="no saved request"):
        prepare.read_request(s.conn, str(uuid.uuid4()), "overview")
    with pytest.raises(prepare.Stop, match="the other mode"):
        prepare.read_request(s.conn, str(rid), "comparison")


def test_prepare_counts_todays_comparisons_of_one_standard_with_its_real_sql(s) -> None:
    owner, one = saved(s, mode="comparison", standards=[check.GOOD_PRACTICE])
    # the same owner saves the second one: the database allows a single owner account
    two = s.rows(REQUEST, request(owner, mode="comparison", standards=[check.GOOD_PRACTICE, "brrd"]))[0][0]
    s.role(JOB)
    since = dt.datetime.now(dt.UTC) - dt.timedelta(hours=1)
    assert s.conn.execute(prepare.SQL_SINGLE, (since,)).fetchone() == ([],)
    for rid in (one, two):
        s.conn.execute(store.SQL_INSERT, (str(rid), "refused", "no_answer", None, None, "[]"))
    [stored] = s.conn.execute(prepare.SQL_SINGLE, (since,)).fetchone()[0]
    assert isinstance(stored, dt.datetime) and stored >= since
    assert s.conn.execute(prepare.SQL_SINGLE, (dt.datetime.now(dt.UTC) + dt.timedelta(hours=1),)).fetchone() == ([],)


def test_store_inserts_a_report_with_its_real_sql_and_a_second_one_is_refused_as_store_expects(s) -> None:
    _, rid = saved(s)
    s.role(JOB)
    documents = [{"address": "https://fsb.test/1", "title": "t", "time": "2026-12-26T08:00:00Z", "label": "standard setter",
                  "language": "en", "refused": None}]
    s.conn.execute(store.SQL_INSERT, (str(rid), "ok", None, "claude-sonnet", json.dumps(BODY), json.dumps(documents)))
    assert s.rows(f"select request_id, status, reason, model, body, documents, searches from {REPORTS}") == [
        (rid, "ok", None, "claude-sonnet", BODY, documents, [])]
    with pytest.raises(prepare.Stop, match="already has its report"):
        prepare.read_request(s.conn, str(rid), "overview")
    with pytest.raises(psycopg.errors.UniqueViolation) as caught:
        with s.conn.transaction():
            s.conn.execute(store.SQL_INSERT, (str(rid), "refused", "no_answer", None, None, "[]"))
    assert caught.value.sqlstate == store._UNIQUE_VIOLATION


def test_the_store_job_itself_stores_a_refusal_as_the_ingest_role(s, tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                                                  capsys: pytest.CaptureFixture[str]) -> None:
    """`store.main` from end to end over the real tables: a run that sealed nothing leaves one refused row."""
    _, rid = saved(s)
    s.role(JOB)
    for name, value in {"RESEARCH_MODE": "overview", "RESEARCH_REQUEST_ID": str(rid), "GITHUB_RUN_ID": "77"}.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(prepare, "connect", lambda: contextlib.nullcontext(s.conn))
    assert s.rows("select current_user") == [(JOB,)]
    assert store.main([str(tmp_path / "nothing")]) == 1
    assert capsys.readouterr().out == "research: refused: no_answer\n"
    assert s.rows(f"select request_id, status, reason, model, body, documents from {REPORTS}") == [
        (rid, "refused", "no_answer", None, None, [])]
    assert store.main([str(tmp_path / "nothing")]) == 1  # a second `store` adds nothing
    assert capsys.readouterr().out == "research: stopped: this request already has its report\n"
    assert counts(s) == (1, 1)


# ---------------------------------------------------------------- the migration's stop


def test_the_migration_stops_for_a_role_that_bypasses_the_row_rules(s) -> None:
    """The stop is run as it stands (the ingest role is plain: it passes), then with the name of a role that is too strong."""
    s.admin()
    guard, end, _ = MIGRATION.read_text(encoding="utf-8").partition("end\n$$;")
    assert end and guard.count("'ingest_writer'") == 1
    s.conn.execute(guard + end)
    [(strong,)] = s.rows("select rolname from pg_roles where (rolsuper or rolbypassrls) and rolname ~ '^[a-z_]+$'"
                         " order by rolname limit 1")
    with pytest.raises(psycopg.errors.RaiseException, match="must not be superuser or bypass row-level security"):
        with s.conn.transaction():
            s.conn.execute((guard + end).replace("'ingest_writer'", f"'{strong}'"))
