"""ADR-0114 decisions 1 and 2, SPEC-0018 REQ-1813 and REQ-1814, AC-1813's database part (PLAN-0014 T1, CI database):
a country's analysis is stored in two append-only tables. The owner and the job read both; a viewer, an account
without a role, `anon` and the AI role read nothing (the viewer's rule is a second migration that waits for the owner);
only the job inserts; nobody changes, deletes or truncates; a text without a source, of an unknown country, or a facts
row without its analysis is refused.

At most one account is made the owner in each test: the database allows a single owner."""

from __future__ import annotations

import json
import uuid

import psycopg
import pytest

from ingest import analysis_guard as G

TABLES = ["markets.country_analyses", "markets.country_analysis_facts"]
BODY = {"sentences": [{"kind": "figure", "text": "Inflation is 9.8%.", "item_ids": [], "figure_ids": ["f1"]}], "items": []}
FIGURES = [{"id": "f1", "series": "IMFCPIYOYKAZ", "period": "2026-11", "value": 9.8}]
FACTS = {"country": "kz", "figures": {"f1": {"series": "IMFCPIYOYKAZ", "value": 9.8, "source": "imf"}}, "items": {}}

ANALYSIS = (
    "insert into markets.country_analyses (country, model, body, figures, sources)"
    " values (%s, %s, %s, %s, %s) returning id"
)
FACTS_ROW = "insert into markets.country_analysis_facts (analysis_id, facts) values (%s, %s)"


def analysis(country: str = "kz", model: str = "m", sources: list[str | None] | None = None) -> tuple:
    return (country, model, json.dumps(BODY), json.dumps(FIGURES), ["imf"] if sources is None else sources)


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


def seed(s) -> int:
    """One good text and the facts it was written from, stored by the job."""
    s.role("ingest_writer")
    aid = s.rows(ANALYSIS, analysis())[0][0]
    s.conn.execute(FACTS_ROW, (aid, json.dumps(FACTS)))
    return aid


# ---------------------------------------------------------------- who reads


@pytest.mark.parametrize("who", ["owner", "ingest_writer"])
def test_the_owner_and_the_job_read_both_tables(s, who: str) -> None:
    aid = seed(s)
    become(s, who)
    assert s.rows("select id, country, model, body, figures, sources from markets.country_analyses") == [
        (aid, "kz", "m", BODY, FIGURES, ["imf"])]
    assert s.rows("select analysis_id, facts from markets.country_analysis_facts") == [(aid, FACTS)]


@pytest.mark.parametrize("who", ["viewer", "no role", "anon", "ai_reader"])
def test_others_read_nothing_and_store_nothing(s, who: str) -> None:
    aid = seed(s)
    s.role("ingest_writer")  # a second text without facts, so that a facts row could be added for it
    bare = s.rows(ANALYSIS, analysis("ge"))[0][0]
    become(s, who)
    for table in TABLES:
        if who in ("anon", "ai_reader"):
            s.refused(f"select * from {table}")  # no right on the table at all
        else:
            assert s.rows(f"select * from {table}") == [], table
    s.refused(ANALYSIS, analysis())
    s.refused(FACTS_ROW, (bare, json.dumps(FACTS)))
    assert aid != bare


def test_a_viewer_reads_no_text_even_when_its_source_is_shareable(s) -> None:
    """Until the owner's word (PLAN-0014 §5 line 3) there is no viewer's rule: every text is the owner's alone."""
    s.admin()
    shareable = s.rows("select id from core.sources where shareable order by id limit 1")
    assert shareable, "the registry holds no shareable source: this test would prove nothing"
    s.role("ingest_writer")
    s.rows(ANALYSIS, analysis(sources=[shareable[0][0]]))
    become(s, "viewer")
    for table in TABLES:
        assert s.rows(f"select * from {table}") == [], table


def test_the_owner_cannot_store_a_text_or_its_facts(s) -> None:
    s.role("ingest_writer")
    bare = s.rows(ANALYSIS, analysis())[0][0]
    become(s, "owner")
    s.refused(ANALYSIS, analysis())
    s.refused(FACTS_ROW, (bare, json.dumps(FACTS)))


def test_the_rights_on_the_two_tables_are_exactly_these(s) -> None:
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
    assert set(rows) == read | write


def test_the_rules_on_the_two_tables_are_exactly_these_six(s) -> None:
    s.admin()
    rows = s.rows(
        "select schemaname || '.' || tablename, cmd, roles::text[] from pg_policies"
        " where schemaname || '.' || tablename = any(%s)",
        (TABLES,),
    )
    want = {(table, cmd, role) for table in TABLES
            for cmd, role in (("SELECT", "authenticated"), ("SELECT", "ingest_writer"), ("INSERT", "ingest_writer"))}
    assert {(table, cmd, role) for table, cmd, roles in rows for role in roles} == want
    assert len(rows) == 6
    secured = s.rows(
        "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace"
        " where n.nspname || '.' || c.relname = any(%s) and c.relrowsecurity", (TABLES,))
    assert secured == [(2,)]


# ---------------------------------------------------------------- append-only


@pytest.mark.parametrize("who", ["owner", "viewer", "no role", "anon", "ai_reader", "ingest_writer"])
def test_no_role_changes_deletes_or_truncates(s, who: str) -> None:
    seed(s)
    become(s, who)
    for table in TABLES:
        column = "facts = '{}'" if table == "markets.country_analysis_facts" else "country = 'us'"
        s.refused(f"update {table} set {column}")
        s.refused(f"delete from {table}")
        s.refused(f"truncate {table} cascade")


def test_even_the_tables_owner_cannot_change_delete_or_truncate(s) -> None:
    seed(s)
    s.admin()
    for table in TABLES:
        column = "facts = '{}'" if table == "markets.country_analysis_facts" else "country = 'us'"
        for sql in (f"update {table} set {column}", f"delete from {table}", f"truncate {table} cascade"):
            s.refused(sql, error=psycopg.errors.RaiseException)  # core.refuse_change()


# ---------------------------------------------------------------- what a row must hold


@pytest.mark.parametrize("country", ["kz", "uz", "kg", "am", "az", "ge", "us", "ea", "gb", "jp"])
def test_each_of_the_ten_countries_is_stored(s, country: str) -> None:
    s.role("ingest_writer")
    aid = s.rows(ANALYSIS, analysis(country))[0][0]
    assert s.rows("select country, created_at is not null from markets.country_analyses where id = %s", (aid,)) == [
        (country, True)]


@pytest.mark.parametrize("country", ["tj", "KZ", "", "kazakhstan", "eu", "uk", "de"])
def test_an_unknown_country_is_refused(s, country: str) -> None:
    s.role("ingest_writer")
    s.refused(ANALYSIS, analysis(country), error=psycopg.errors.CheckViolation)


@pytest.mark.parametrize("sources", [[], [None], ["imf", None]], ids=["empty", "only an empty element", "an empty element"])
def test_a_source_list_that_is_empty_or_holds_an_empty_element_is_refused(s, sources: list) -> None:
    s.role("ingest_writer")
    s.refused(ANALYSIS, analysis(sources=sources), error=psycopg.errors.CheckViolation)


def test_a_text_without_a_source_list_a_model_or_a_body_is_refused(s) -> None:
    s.role("ingest_writer")
    missing = psycopg.errors.NotNullViolation
    s.refused("insert into markets.country_analyses (country, model, body) values ('kz', 'm', '{}')", error=missing)
    s.refused("insert into markets.country_analyses (country, body, sources) values ('kz', '{}', '{imf}')", error=missing)
    s.refused("insert into markets.country_analyses (country, model, sources) values ('kz', 'm', '{imf}')", error=missing)
    s.refused(ANALYSIS, analysis(model=""), error=psycopg.errors.CheckViolation)
    s.refused(ANALYSIS, analysis(model="m" * 101), error=psycopg.errors.CheckViolation)
    s.rows(ANALYSIS, analysis(model="m" * 100))
    # the figures of a text that names none: the column's own default
    aid = s.rows("insert into markets.country_analyses (country, model, body, sources)"
                 " values ('kz', 'm', '{}', '{imf}') returning id")[0][0]
    assert s.rows("select figures from markets.country_analyses where id = %s", (aid,)) == [([],)]


def test_a_facts_row_needs_its_analysis_and_there_is_one_per_analysis(s) -> None:
    aid = seed(s)
    s.refused(FACTS_ROW, (aid + 1000, json.dumps(FACTS)), error=psycopg.errors.ForeignKeyViolation)
    s.refused(FACTS_ROW, (aid, json.dumps(FACTS)), error=psycopg.errors.UniqueViolation)
    s.refused("insert into markets.country_analysis_facts (analysis_id) values (%s)", (aid,),
              error=psycopg.errors.NotNullViolation)


def test_a_second_text_for_a_country_replaces_nothing_and_the_newest_is_found(s) -> None:
    s.role("ingest_writer")
    first = s.rows(ANALYSIS, analysis())[0][0]
    second = s.rows(ANALYSIS, analysis())[0][0]
    other = s.rows(ANALYSIS, analysis("ge"))[0][0]
    become(s, "owner")
    assert s.rows("select id from markets.country_analyses order by id") == [(first,), (second,), (other,)]
    # both rows of one transaction carry the same time, so the id decides between them
    assert s.rows("select id from markets.country_analyses where country = 'kz'"
                  " order by created_at desc, id desc limit 1") == [(second,)]


# ---------------------------------------------------------------- the job's own statements (PLAN-0014 T4)


def test_the_guards_two_inserts_store_a_good_text_and_its_facts(s) -> None:
    """The statements the job runs (`ingest/analysis_guard.py`) meet the real tables."""
    s.role("ingest_writer")
    aid = s.rows(G.SQL_ANALYSIS, ("am", "m", json.dumps(BODY), json.dumps(FIGURES), ["imf", "ocmedia"]))[0][0]
    s.conn.execute(G.SQL_FACTS, (aid, json.dumps(FACTS)))
    become(s, "owner")
    assert s.rows("select country, sources from markets.country_analyses") == [("am", ["imf", "ocmedia"])]
    assert s.rows("select analysis_id, facts from markets.country_analysis_facts") == [(aid, FACTS)]
