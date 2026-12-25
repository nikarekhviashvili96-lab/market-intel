"""ADR-0108, SPEC-0019 REQ-1902 and AC-1901 (CI database): one storage for every kind of issue. Only the owner reads the
requests (with their pasted texts), the issues and the reading records; the owner may add a request of their own and
nothing else; the job writes issues, reading records and requests that carry no choice and no person; a viewer, an
account without a role, `anon` and the AI role get no row and store none; nobody changes, deletes or truncates."""

from __future__ import annotations

import json
import uuid

import psycopg
import pytest

TABLES = ["markets.issue_requests", "markets.issues", "markets.issue_sources"]
HASH = "0" * 64
PASTED = "Pasted by the owner. " * 25
LINK = {"url": "https://imf.test/1", "title": "A report", "text": PASTED}

REQUEST = (
    "insert into markets.issue_requests (kind, period_start, period_end, origin, focus, links, created_by)"
    " values (%s, '2026-12-01', '2026-12-31', %s, %s, %s, %s) returning id"
)
ISSUE = (
    "insert into markets.issues (request_id, kind, period_start, period_end, origin, status, reason, model, title, body)"
    " values (%s, 'regulatory', '2026-12-01', '2026-12-31', 'generated', %s, %s, 'm', 'T', '{}') returning id"
)
SOURCE = (
    "insert into markets.issue_sources (issue_id, position, url, source, was_read, reason, read_at, length, fingerprint, used)"
    " values (%s, %s, 'https://bis.test/1', %s, %s, %s, now(), %s, %s, %s)"
)


def request(origin: str = "generated", focus: list[str] | None = None, links: list[dict] | None = None,
            created_by: uuid.UUID | None = None, kind: str = "regulatory") -> tuple:
    return (kind, origin, focus or [], json.dumps(links or []), created_by)


def become(s, who: str) -> uuid.UUID | None:
    """Takes the role; returns the account's id for the roles that are an account."""
    if who == "anon":
        s.anon()
    elif who in ("ai_reader", "ingest_writer"):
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


def seed(s) -> tuple[uuid.UUID, int]:
    """One request with a pasted text (stored by the database admin), its issue and one reading record (by the job)."""
    s.admin()
    rid = s.rows(REQUEST, request(focus=["capital"], links=[LINK], created_by=uuid.uuid4()))[0][0]
    s.role("ingest_writer")
    issue = s.rows(ISSUE, (rid, "ok", None))[0][0]
    s.conn.execute(SOURCE, (issue, 1, "pasted", True, None, len(PASTED), HASH, True))
    return rid, issue


# ---------------------------------------------------------------- who reads


@pytest.mark.parametrize("who", ["owner", "ingest_writer"])
def test_the_owner_and_the_job_read_all_three(s, who: str) -> None:
    rid, issue = seed(s)
    become(s, who)
    assert s.rows("select id, links -> 0 ->> 'text' from markets.issue_requests") == [(rid, PASTED)]
    assert s.rows("select id, request_id, status from markets.issues") == [(issue, rid, "ok")]
    assert s.rows("select issue_id, source, was_read, used from markets.issue_sources") == [(issue, "pasted", True, True)]


@pytest.mark.parametrize("who", ["viewer", "no role", "anon", "ai_reader"])
def test_others_read_nothing_and_store_nothing(s, who: str) -> None:
    rid, issue = seed(s)
    uid = become(s, who)
    for table in TABLES:
        if who in ("anon", "ai_reader"):
            s.refused(f"select * from {table}")  # no right on the table at all
        else:
            assert s.rows(f"select * from {table}") == [], table
    s.refused(REQUEST, request(created_by=uid))
    s.refused(REQUEST, request())
    s.refused(ISSUE, (rid, "ok", None))
    s.refused(SOURCE, (issue, 2, "page", True, None, 500, HASH, False))


def test_the_rights_on_the_three_tables_are_exactly_these(s) -> None:
    s.admin()
    rows = s.rows(
        "select n.nspname || '.' || c.relname, coalesce(r.rolname, 'public'), a.privilege_type"
        " from pg_class c join pg_namespace n on n.oid = c.relnamespace"
        " cross join lateral aclexplode(c.relacl) a left join pg_roles r on r.oid = a.grantee"
        " where n.nspname || '.' || c.relname = any(%s) and a.grantee <> c.relowner",
        (TABLES,),
    )
    read = {(table, role, "SELECT") for table in TABLES for role in ("authenticated", "ingest_writer")}
    write = {(table, "ingest_writer", "INSERT") for table in TABLES}
    assert set(rows) == read | write | {("markets.issue_requests", "authenticated", "INSERT")}


# ---------------------------------------------------------------- append-only


@pytest.mark.parametrize("who", ["owner", "viewer", "no role", "anon", "ai_reader", "ingest_writer"])
def test_no_role_changes_deletes_or_truncates(s, who: str) -> None:
    seed(s)
    become(s, who)
    for table in TABLES:
        column = "used = false" if table == "markets.issue_sources" else "kind = 'weekly'"
        s.refused(f"update {table} set {column}")
        s.refused(f"delete from {table}")
        s.refused(f"truncate {table} cascade")


def test_even_the_tables_owner_cannot_change_delete_or_truncate(s) -> None:
    seed(s)
    s.admin()
    for table in TABLES:
        column = "used = false" if table == "markets.issue_sources" else "kind = 'weekly'"
        for sql in (f"update {table} set {column}", f"delete from {table}", f"truncate {table} cascade"):
            s.refused(sql, error=psycopg.errors.RaiseException)  # core.refuse_change()


# ---------------------------------------------------------------- requests


@pytest.mark.parametrize("kind", ["regulatory", "weekly"])
@pytest.mark.parametrize("origin", ["scheduled", "generated"])
def test_the_job_stores_a_request_without_choices(s, origin: str, kind: str) -> None:
    s.role("ingest_writer")
    rid = s.rows(REQUEST, request(origin, kind=kind))[0][0]
    assert s.rows("select kind, origin, focus, links, created_by from markets.issue_requests where id = %s", (rid,)) == [
        (kind, origin, [], [], None)]


@pytest.mark.parametrize("origin", ["scheduled", "generated"])
@pytest.mark.parametrize("extra", [
    {"focus": ["capital"]},
    {"links": [{"url": "https://imf.test/1"}]},
    {"links": [LINK]},
    {"created_by": uuid.UUID(int=1)},
], ids=["focus", "link", "pasted text", "creator"])
def test_the_job_cannot_store_a_choice_or_a_person(s, origin: str, extra: dict) -> None:
    s.role("ingest_writer")
    s.refused(REQUEST, request(origin, **extra))


def test_the_owner_stores_only_generated_requests_of_their_own(s) -> None:
    owner = become(s, "owner")
    rid = s.rows(REQUEST, request(focus=["capital"], links=[LINK], created_by=owner))[0][0]
    assert s.rows("select focus, links, created_by from markets.issue_requests where id = %s", (rid,)) == [
        (["capital"], [LINK], owner)]
    s.refused(REQUEST, request("scheduled", created_by=owner))
    s.refused(REQUEST, request(created_by=uuid.uuid4()))
    s.refused(REQUEST, request())  # no creator: only the job stores such a row


def test_the_owner_cannot_store_an_issue_or_a_reading_record(s) -> None:
    rid, issue = seed(s)
    become(s, "owner")
    s.refused(ISSUE, (rid, "ok", None))
    s.refused(SOURCE, (issue, 2, "page", True, None, 500, HASH, False))


def test_a_request_holds_at_most_five_links_in_a_list(s) -> None:
    owner = become(s, "owner")
    s.rows(REQUEST, request(links=[LINK] * 5, created_by=owner))
    s.refused(REQUEST, request(links=[LINK] * 6, created_by=owner), error=psycopg.errors.CheckViolation)
    s.refused(REQUEST, ("regulatory", "generated", [], json.dumps(LINK), owner), error=psycopg.errors.CheckViolation)


def test_unknown_kinds_origins_and_a_period_that_ends_before_it_starts_are_refused(s) -> None:
    s.role("ingest_writer")
    s.refused(REQUEST, request(kind="daily"), error=psycopg.errors.CheckViolation)
    s.refused(REQUEST, request("by hand"), error=psycopg.errors.CheckViolation)
    s.refused(
        "insert into markets.issue_requests (kind, period_start, period_end, origin)"
        " values ('regulatory', '2026-12-31', '2026-12-01', 'generated')",
        error=psycopg.errors.CheckViolation,
    )


# ---------------------------------------------------------------- the tick "Skip what I already have" (SPEC-0022, ADR-0111)

TICKED = (
    "insert into markets.issue_requests (kind, period_start, period_end, origin, created_by, skip_covered)"
    " values ('regulatory', '2027-01-03', '2027-01-14', %s, %s, %s) returning id, skip_covered"
)


def test_the_tick_only_on_the_owners_generated_request(s) -> None:
    owner = become(s, "owner")
    for tick in (True, False):
        assert s.rows(TICKED, ("generated", owner, tick))[0][1] is tick
    s.refused(TICKED, ("generated", uuid.uuid4(), True))  # not their own
    s.refused(TICKED, ("scheduled", owner, True))
    s.role("ingest_writer")
    wrong = psycopg.errors.CheckViolation
    s.refused(TICKED, ("scheduled", None, True), error=wrong)
    s.refused(TICKED, ("generated", None, True), error=wrong)  # a start by hand from GitHub's page
    s.admin()  # the check holds for the tables' owner too, whom no policy stops
    s.refused(TICKED, ("scheduled", owner, True), error=wrong)
    s.refused(TICKED, ("generated", None, True), error=wrong)


def test_a_request_stored_without_the_tick_reads_false_and_the_column_takes_no_empty_value(s) -> None:
    rid, _ = seed(s)  # the statement of before the column: it does not name it
    s.role("ingest_writer")
    scheduled = s.rows(REQUEST, request("scheduled"))[0][0]
    assert dict(s.rows("select id, skip_covered from markets.issue_requests")) == {rid: False, scheduled: False}
    owner = become(s, "owner")
    s.refused(TICKED, ("generated", owner, None), error=psycopg.errors.NotNullViolation)


@pytest.mark.parametrize("who", ["viewer", "no role", "anon"])
def test_the_tick_is_the_owners_alone_and_nobody_changes_it(s, who: str) -> None:
    owner = become(s, "owner")
    s.rows(TICKED, ("generated", owner, True))
    s.refused("update markets.issue_requests set skip_covered = false")
    s.refused("delete from markets.issue_requests")
    uid = become(s, who)
    if who == "anon":
        s.refused("select skip_covered from markets.issue_requests")
    else:
        assert s.rows("select skip_covered from markets.issue_requests") == []
    s.refused(TICKED, ("generated", uid, True))
    s.refused("update markets.issue_requests set skip_covered = false")


# ---------------------------------------------------------------- issues and reading records


def test_a_reason_is_stored_exactly_when_the_issue_is_refused(s) -> None:
    rid, _ = seed(s)
    s.rows(ISSUE, (rid, "rejected", "numbers: 9.99% is in no source"))
    s.refused(ISSUE, (rid, "rejected", None), error=psycopg.errors.CheckViolation)
    s.refused(ISSUE, (rid, "ok", "a reason"), error=psycopg.errors.CheckViolation)
    s.refused(ISSUE, (rid, "written", None), error=psycopg.errors.CheckViolation)


def test_both_kinds_store_and_read_back_and_a_second_issue_replaces_nothing(s) -> None:
    s.role("ingest_writer")
    facts = {"SPY": {"week": "+3.13%"}}
    sql = (
        "insert into markets.issues (request_id, kind, period_start, period_end, origin, status, model, title, body,"
        " shortlist, facts, facts_hash, usage)"
        " values (%s, %s, '2026-12-12', '2026-12-18', 'scheduled', 'ok', 'm', 'T', %s, '[{\"points\": 5}]', %s, %s,"
        " '{\"pages\": 3}')"
    )
    weekly = s.rows(REQUEST, request("scheduled", kind="weekly"))[0][0]
    regulatory = s.rows(REQUEST, request("scheduled"))[0][0]
    s.conn.execute(sql, (weekly, "weekly", '{"in_short": []}', json.dumps(facts), HASH))
    s.conn.execute(sql, (regulatory, "regulatory", '{"items": []}', None, None))
    s.conn.execute(sql, (regulatory, "regulatory", '{"items": []}', None, None))
    become(s, "owner")
    assert s.rows("select kind, body, shortlist, facts, facts_hash, usage from markets.issues order by id") == [
        ("weekly", {"in_short": []}, [{"points": 5}], facts, HASH, {"pages": 3}),
        ("regulatory", {"items": []}, [{"points": 5}], None, None, {"pages": 3}),
        ("regulatory", {"items": []}, [{"points": 5}], None, None, {"pages": 3}),
    ]


def test_a_reading_record_says_what_was_read_or_why_not(s) -> None:
    _, issue = seed(s)
    s.conn.execute(SOURCE, (issue, 2, "page", True, None, 500, HASH, False))
    s.conn.execute(SOURCE, (issue, 3, "document", False, "too large", None, None, False))
    wrong = psycopg.errors.CheckViolation
    s.refused(SOURCE, (issue, 4, "page", False, None, None, None, False), error=wrong)  # not read, no reason
    s.refused(SOURCE, (issue, 4, "page", True, "a reason", 500, HASH, False), error=wrong)  # read, with a reason
    s.refused(SOURCE, (issue, 4, "page", True, None, 500, None, False), error=wrong)  # read, no fingerprint
    s.refused(SOURCE, (issue, 4, "page", False, "forbidden", None, None, True), error=wrong)  # used, but not read
    s.refused(SOURCE, (issue, 4, "video", True, None, 500, HASH, False), error=wrong)
    s.refused(SOURCE, (issue, 3, "page", True, None, 500, HASH, False), error=psycopg.errors.UniqueViolation)


def test_a_reading_record_names_a_stored_item_or_none(s) -> None:
    _, issue = seed(s)
    s.admin()
    run = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
        " values (%s, 'bis', now(), now(), 'success', 1)",
        (run,),
    )
    s.conn.execute(
        "insert into markets.feed_items (link, source_id, kind, title, publisher, category, published_at, as_of, run_id)"
        " values ('https://bis.test/1', 'bis', 'radar', 'A standard', 'BIS', 'Press release', now(), now(), %s)",
        (run,),
    )
    s.role("ingest_writer")
    sql = (
        "insert into markets.issue_sources (issue_id, position, item_link, url, source, was_read, reason)"
        " values (%s, %s, %s, 'https://bis.test/1', 'page', false, 'forbidden')"
    )
    s.conn.execute(sql, (issue, 2, "https://bis.test/1"))
    s.refused(sql, (issue, 3, "https://bis.test/unknown"), error=psycopg.errors.ForeignKeyViolation)
