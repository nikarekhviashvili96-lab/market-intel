"""SPEC-0028 REQ-2801, REQ-2846, REQ-2856 to REQ-2861, AC-2843, AC-2856, AC-2858 (the database's part); ADR-0121 point 11; PLAN-0019 T9a (CI
database): kept valuations. The owner adds the whole result of a valuation and reads his own; nobody changes it; a name is a row of its own; one
function deletes one of his own. Each rule of access is proved twice: it holds, and with the rule taken away the same statement gets through.
INVENTED companies."""

from __future__ import annotations

import json
import uuid
from collections.abc import Callable
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import psycopg
import pytest

from tests.companies_made_up import day
from tests.db.test_companies_access import JOB, insert, new_company, put, sha

E = psycopg.errors
KEPT, NAMES, LIST, SPACE = "kept_valuations", "kept_valuation_names", "kept_valuations_list", "kept_valuations_space"
NEWEST = "kept_valuations_by_company"
NO_RIGHT = ("anon", "ai_reader", "service_role", JOB)
COLUMNS = {
    KEPT: {"company_id", "created_by", "fingerprint", "currency", "price", "price_day", "bear", "base", "bull", "difference", "methods", "depth", "form_version",
           "engine_version", "rules_version", "site_version", "request", "result", "beside", "renewed_from", "comparison",
           "report_source_id", "report_filed"},
    NAMES: {"valuation_id", "created_by", "name"}}
# not in the order of the alphabet, one field twice as long, a space and a zero at the end: the text has to come back as it was sent
RESULT = '{"views": {"wacc": 1, "dcf": 2}, "base": {"exact": "109.857528", "text": "109.86"}, "a":  [1.50, 1E+3]}'


def row(company: uuid.UUID, owner: uuid.UUID | None, print_: str = "first", **changed: Any) -> dict[str, Any]:
    return {"company_id": company, "created_by": owner, "fingerprint": sha(print_), "currency": "USD", "price": Decimal("195.20"), "price_day": day("2026-12-30"),
            "bear": Decimal("80.10"), "base": Decimal("109.86"), "bull": Decimal("140.00"), "difference": Decimal("-43.7"), "methods": ["dcf"],
            "depth": "calculation", "form_version": 1, "engine_version": "1", "rules_version": 2, "site_version": "aaf02695", "request": '{"values": {}}',
            "result": RESULT, "beside": '{"ticker": "INV"}', "report_source_id": "INV-10K", "report_filed": day("2026-07-30")} | changed


def name_row(valuation: uuid.UUID, owner: uuid.UUID | None, name: str = "My case") -> dict[str, Any]:
    return {"valuation_id": valuation, "created_by": owner, "name": name}


@pytest.fixture()
def kept(s) -> SimpleNamespace:
    """The owner signed in, with one kept valuation under a name and one without a name; and another account, a viewer."""
    s.role(JOB)
    company = new_company(s)
    other, owner = s.new_account(), s.new_account()
    s.make_owner(owner)
    s.user(owner)
    first = put(s, KEPT, row(company, owner))["id"]
    put(s, NAMES, name_row(first, owner))
    plain = put(s, KEPT, row(company, owner, "plain"))["id"]
    return SimpleNamespace(company=company, owner=owner, other=other, first=first, plain=plain)


def become(s, kept: SimpleNamespace, who: str) -> None:
    """`viewer`: another account. `former owner`: the account of the rows, now a viewer. `next owner`: another account, which now has the role."""
    s.admin()
    if who in ("former owner", "next owner"):
        s.conn.execute("update core.user_roles set role = 'viewer' where user_id = %s", (kept.owner,))
    if who == "next owner":
        s.make_owner(kept.other)
    if who in ("owner", "former owner"):
        s.user(kept.owner)
    elif who in ("viewer", "next owner"):
        s.user(kept.other)
    elif who == "anon":
        s.anon()
    elif who != "the tables' owner":
        s.role(who)


def attempt(s, sql: str, params: tuple = ()) -> int | type[Exception]:
    """How many rows the statement reads, adds, changes or deletes (-1: a truncate went through), or how it was refused. It leaves nothing behind."""
    found = 0
    try:
        with s.conn.transaction() as undone:
            found = s.conn.execute(sql, params).rowcount
            raise psycopg.Rollback(undone)
    except psycopg.Error as refused:
        return type(refused)
    return found


def snapshot(s) -> dict[str, int]:
    """The rows of every table of the site's schemas."""
    s.admin()
    tables = [name for (name,) in s.rows("select format('%%I.%%I', n.nspname, c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace"
                                         " where c.relkind = 'r' and n.nspname in ('core', 'markets', 'portfolio', 'companies')")]
    return {name: s.rows(f"select count(*) from {name}")[0][0] for name in tables}


# ---------------------------------------------------------------- each rule holds, and without it the same statement gets through

OWNER, HIS = "(select core.app_role()) = 'owner'", "created_by = (select auth.uid())"
OF_HIS = "exists (select 1 from companies.kept_valuations k where k.id = valuation_id and k.created_by = (select auth.uid()))"
DELETE = "select 1 where companies.delete_kept_valuation(%s)"


def policy(table: str, name: str, *parts: str) -> str:
    return f"alter policy {name} on companies.{table} {'using' if name == 'read_owner' else 'with check'} ({' and '.join(parts)})"


def off(table: str, trigger: str) -> str:
    return f"alter table companies.{table} disable trigger {trigger}"


def without(part: str, instead: str = "") -> Callable[[Any], None]:
    """The delete function made again without one of its conditions."""
    def make(s) -> None:
        [(text,)] = s.rows("select pg_get_functiondef('companies.delete_kept_valuation(uuid)'::regprocedure)")
        assert part in text
        s.conn.execute(text.replace(part, instead))
    return make


RULES: dict[str, tuple[str, Callable[[SimpleNamespace], tuple[str, tuple]], int | type[Exception], list[Any]]] = {
    "a former owner reads no result": (
        "former owner", lambda k: (f"select * from companies.{KEPT}", ()), 0, [policy(KEPT, "read_owner", HIS)]),
    "the next owner reads no result of the one before": (
        "next owner", lambda k: (f"select * from companies.{KEPT}", ()), 0, [policy(KEPT, "read_owner", OWNER)]),
    "a former owner reads no name": (
        "former owner", lambda k: (f"select * from companies.{NAMES}", ()), 0, [policy(NAMES, "read_owner", HIS)]),
    "the next owner reads no name of the one before": (
        "next owner", lambda k: (f"select * from companies.{NAMES}", ()), 0, [policy(NAMES, "read_owner", OWNER)]),
    "the library's view follows the row rules": (
        "next owner", lambda k: (f"select * from companies.{LIST}", ()), 0, [f"alter view companies.{LIST} set (security_invoker = false)"]),
    "the view of each company's newest follows the row rules": (
        "next owner", lambda k: (f"select * from companies.{NEWEST}", ()), 0, [f"alter view companies.{NEWEST} set (security_invoker = false)"]),
    "a viewer keeps no result": (
        "viewer", lambda k: insert(KEPT, row(k.company, k.other, "new")), E.InsufficientPrivilege, [policy(KEPT, "insert_owner", HIS)]),
    "the owner keeps none in another's name": (
        "owner", lambda k: insert(KEPT, row(k.company, k.other, "new")), E.InsufficientPrivilege, [policy(KEPT, "insert_owner", OWNER)]),
    "a former owner gives no name": (  # he cannot read the valuation either, so both rules are taken away
        "former owner", lambda k: insert(NAMES, name_row(k.first, k.owner, "New")), E.InsufficientPrivilege,
        [policy(NAMES, "insert_owner", HIS, OF_HIS), policy(KEPT, "read_owner", HIS)]),
    "the owner gives no name in another's name": (
        "owner", lambda k: insert(NAMES, name_row(k.first, k.other, "New")), E.InsufficientPrivilege, [policy(NAMES, "insert_owner", OWNER, OF_HIS)]),
    "the next owner gives no name to a valuation of the one before": (
        "next owner", lambda k: insert(NAMES, name_row(k.first, k.other, "New")), E.InsufficientPrivilege, [policy(NAMES, "insert_owner", OWNER, HIS)]),
    "the owner has no right to change a result": (
        "owner", lambda k: (f"update companies.{KEPT} set base = 1 where id = %s", (k.first,)), E.InsufficientPrivilege,
        [f"grant update on companies.{KEPT} to authenticated", f"create policy x on companies.{KEPT} for update to authenticated using (true)", off(KEPT, "no_update")]),
    "the owner has no right to delete a result without the function": (
        "owner", lambda k: (f"delete from companies.{KEPT} where id = %s", (k.plain,)), E.InsufficientPrivilege,
        [f"grant delete on companies.{KEPT} to authenticated", f"create policy x on companies.{KEPT} for delete to authenticated using (true)",
         off(KEPT, "no_other_delete")]),
    "the tables' owner changes no result": (
        "the tables' owner", lambda k: (f"update companies.{KEPT} set base = 1 where id = %s", (k.first,)), E.RaiseException, [off(KEPT, "no_update")]),
    "the tables' owner changes no name": (
        "the tables' owner", lambda k: (f"update companies.{NAMES} set name = 'Other'", ()), E.RaiseException, [off(NAMES, "no_update")]),
    "the tables' owner deletes no result": (
        "the tables' owner", lambda k: (f"delete from companies.{KEPT} where id = %s", (k.plain,)), E.RaiseException, [off(KEPT, "no_other_delete")]),
    "the tables' owner deletes no name": (
        "the tables' owner", lambda k: (f"delete from companies.{NAMES}", ()), E.RaiseException, [off(NAMES, "no_other_delete")]),
    "the tables' owner empties no names": (
        "the tables' owner", lambda k: (f"truncate companies.{NAMES}", ()), E.RaiseException, [off(NAMES, "no_truncate")]),
    "the tables' owner empties no results": (
        "the tables' owner", lambda k: (f"truncate companies.{KEPT} cascade", ()), E.RaiseException, [off(KEPT, "no_truncate"), off(NAMES, "no_truncate")]),
    "a former owner deletes none": (
        "former owner", lambda k: (DELETE, (k.first,)), E.InsufficientPrivilege, [without("core.app_role() is distinct from 'owner'", "false")]),
    "the next owner deletes none of the one before": (
        "next owner", lambda k: (DELETE, (k.first,)), 0, [without(" and k.created_by = his")]),
    "the same valuation is kept once": (
        "owner", lambda k: insert(KEPT, row(k.company, k.owner)), E.UniqueViolation, [f"alter table companies.{KEPT} drop constraint kept_valuations_same_key"]),
}


@pytest.mark.parametrize("rule", RULES)
def test_the_rule_holds_and_without_it_the_statement_gets_through(s, kept, rule: str) -> None:
    who, statement, refused, loosened = RULES[rule]
    become(s, kept, who)
    assert attempt(s, *statement(kept)) == refused
    s.admin()
    for step in loosened:
        step(s) if callable(step) else s.conn.execute(step)
    become(s, kept, who)
    through = attempt(s, *statement(kept))
    assert isinstance(through, int) and through != 0, through


@pytest.mark.parametrize("who", ["viewer", *NO_RIGHT])
def test_nobody_but_the_owner_reads_adds_changes_or_deletes(s, kept, who: str) -> None:
    before = snapshot(s)
    become(s, kept, who)
    for name in (KEPT, NAMES, LIST, SPACE, NEWEST):
        assert attempt(s, f"select * from companies.{name}") == (0 if who == "viewer" else E.InsufficientPrivilege), name
    for named in (kept.owner, kept.other):
        s.refused(*insert(KEPT, row(kept.company, named, "new")))
        s.refused(*insert(NAMES, name_row(kept.first, named, "New")))
    for table, column in ((KEPT, "base"), (NAMES, "name")):
        s.refused(f"update companies.{table} set {column} = {column}")
        s.refused(f"delete from companies.{table}")
        s.refused(f"truncate companies.{table} cascade")
    s.refused(DELETE, (kept.first,))
    assert snapshot(s) == before


def test_an_account_without_a_role_reads_and_deletes_none(s, kept) -> None:
    s.admin()
    s.conn.execute("delete from core.user_roles where user_id = %s", (kept.owner,))
    s.user(kept.owner)
    for name in (KEPT, NAMES, LIST, SPACE, NEWEST):
        assert s.rows(f"select * from companies.{name}") == [], name
    s.refused(DELETE, (kept.first,))
    s.refused(*insert(KEPT, row(kept.company, kept.owner, "new")))


def test_the_rights_the_row_rules_and_the_functions_are_exactly_these(s) -> None:
    """A right that a default gave and nobody took away would show here."""
    s.admin()
    of_ours = "c.relnamespace = 'companies'::regnamespace and c.relname like 'kept_valuation%%'"  # the sequence and the indexes too
    who = "coalesce(r.rolname, 'public'), a.privilege_type"
    given = "cross join lateral aclexplode({}) a left join pg_roles r on r.oid = a.grantee"
    assert set(s.rows(f"select c.relname, {who} from pg_class c {given.format('c.relacl')} where {of_ours} and a.grantee <> c.relowner")) == {
        (name, "authenticated", "SELECT") for name in (KEPT, NAMES, LIST, SPACE, NEWEST)}
    assert set(s.rows(f"select c.relname, t.attname, {who} from pg_class c join pg_attribute t on t.attrelid = c.oid {given.format('t.attacl')}"
                      f" where {of_ours} and a.grantee <> c.relowner")) == {
        (table, column, "authenticated", "INSERT") for table, columns in COLUMNS.items() for column in columns}
    assert dict(s.rows(f"select c.relname, c.relrowsecurity from pg_class c where {of_ours} and c.relkind = 'r'")) == {KEPT: True, NAMES: True}
    assert dict(s.rows(f"select c.relname, c.reloptions from pg_class c where {of_ours} and c.relkind = 'v'")) == {
        LIST: ["security_invoker=true"], SPACE: ["security_invoker=true"], NEWEST: ["security_invoker=true"]}
    assert sorted(s.rows("select tablename, policyname, cmd, roles::text[]::text from pg_policies where schemaname = 'companies' and tablename = any(%s)", ([KEPT, NAMES],))) == sorted(
        (table, name, command, "{authenticated}") for table in (KEPT, NAMES) for name, command in (("read_owner", "SELECT"), ("insert_owner", "INSERT")))
    assert sorted(s.rows("select p.proname, p.prosecdef, p.proconfig, p.pronargs from pg_proc p where p.pronamespace = 'companies'::regnamespace"
                         " and p.proname in ('delete_kept_valuation', 'refuse_other_delete')")) == [
        ("delete_kept_valuation", True, ['search_path=""'], 1), ("refuse_other_delete", False, ['search_path=""'], 0)]
    for role in ("authenticated", *NO_RIGHT):
        assert s.rows("select has_function_privilege(%s, 'companies.delete_kept_valuation(uuid)', 'EXECUTE'), has_function_privilege(%s, 'companies.refuse_other_delete()',"
                      " 'EXECUTE')", (role, role)) == [(role == "authenticated", False)], role


# ---------------------------------------------------------------- what the owner does


def test_the_result_comes_back_as_it_was_sent_and_the_database_names_and_dates_it(s, kept) -> None:
    assert s.rows(f"select result::text, base::text, price::text, difference::text from companies.{KEPT} where id = %s", (kept.first,)) == [
        (RESULT, "109.86", "195.20", "-43.7")]
    for table, good in ((KEPT, row(kept.company, kept.owner, "new")), (NAMES, name_row(kept.first, kept.owner))):
        s.refused(*insert(table, good | {"created_at": day("2020-01-01")}))
    s.refused(*insert(KEPT, row(kept.company, kept.owner, "new", id=uuid.uuid4())))
    s.admin()  # half past midnight in Tbilisi is still the day before in UTC
    put(s, KEPT, row(kept.company, kept.owner, "night", created_at="2026-12-31 20:30:00+00"))
    assert s.rows(f"select kept_on from companies.{KEPT} where fingerprint = %s", (sha("night"),)) == [(day("2027-01-01"),)]


def test_the_row_the_site_writes_is_taken_as_it_is(s, kept) -> None:
    """The kept sample of the form (written by web/tests/companies-kept-valuations.test.ts from the site's own code) goes into the real table: the
    site and the table agree on every column."""
    sample = Path(__file__).resolve().parents[2] / "web/tests/fixtures/kept-valuation-form-1.json"
    sent = json.loads(sample.read_text(encoding="utf-8"))["row"]
    given_by_the_database = {"id", "kept_on"}
    site = {key: json.dumps(value) if key in ("request", "result", "beside") else value for key, value in sent.items() if key not in given_by_the_database}
    assert set(site) == COLUMNS[KEPT] - {"renewed_from", "comparison"}  # these two are for "Renew" alone
    added = put(s, KEPT, site | {"company_id": kept.company, "created_by": kept.owner, "price": Decimal(sent["price"]), "price_day": day(sent["price_day"]),
                                 "report_filed": day(sent["report_filed"]), **{key: Decimal(sent[key]) for key in ("bear", "base", "bull", "difference")}})
    assert s.rows(f"select result ->> 'price_day' from companies.{KEPT} where id = %s", (added["id"],)) == [(sent["result"]["price_day"],)]
    assert s.rows(f"select bytes > 0 from companies.{LIST} where id = %s", (added["id"],)) == [(True,)]


def test_the_same_adds_no_second_row_and_anything_else_does(s, kept) -> None:
    same = row(kept.company, kept.owner)
    assert put(s, KEPT, same, more="on conflict (created_by, fingerprint) do nothing returning *") == {}
    assert s.rows(f"select id from companies.{KEPT} where fingerprint = %s", (same["fingerprint"],)) == [(kept.first,)]
    put(s, KEPT, row(kept.company, kept.owner, "another price", price=Decimal("196")))
    assert s.rows(f"select count(*) from companies.{KEPT}") == [(3,)]
    become(s, kept, "next owner")  # another account may keep the same; it learns nothing of the one before
    put(s, KEPT, same | {"created_by": kept.other})
    assert s.rows(f"select count(*) from companies.{KEPT}") == [(1,)]


def test_a_new_name_is_shown_and_the_result_is_equal_byte_for_byte(s, kept) -> None:
    whole = f"select k::text, k.xmin::text, k.ctid::text from companies.{KEPT} k where k.id = %s"
    before = s.rows(whole, (kept.first,))
    put(s, NAMES, name_row(kept.first, kept.owner, "ჩემი შეფასება"))
    assert s.rows(whole, (kept.first,)) == before
    assert dict(s.rows(f"select id, name from companies.{LIST}")) == {kept.first: "ჩემი შეფასება", kept.plain: None}
    assert s.rows(f"select name from companies.{NAMES} order by id") == [("My case",), ("ჩემი შეფასება",)]
    put(s, NAMES, name_row(kept.plain, kept.owner, "ჩემი შეფასება"))  # two may carry the same name


def test_deleting_one_takes_its_names_and_nothing_else_and_is_final(s, kept) -> None:
    put(s, NAMES, name_row(kept.first, kept.owner, "Second name"))
    put(s, NAMES, name_row(kept.plain, kept.owner, "Stays"))
    renewed = put(s, KEPT, row(kept.company, kept.owner, "renewed", renewed_from=kept.first, comparison='{"from": "2027-01-01"}'))["id"]
    before = snapshot(s)
    s.user(kept.owner)
    assert s.rows("select companies.delete_kept_valuation(%s)", (uuid.uuid4(),)) == [(False,)]
    assert s.rows("select companies.delete_kept_valuation(null)") == [(False,)]
    assert s.rows("select companies.delete_kept_valuation(%s)", (kept.first,)) == [(True,)]
    assert s.rows("select companies.delete_kept_valuation(%s)", (kept.first,)) == [(False,)]
    after = snapshot(s)
    assert {name: before[name] - after[name] for name in before if before[name] != after[name]} == {f"companies.{KEPT}": 1, f"companies.{NAMES}": 2}
    # the function's word does not outlive it, even in the same transaction
    s.refused(f"delete from companies.{KEPT} where id = %s", (renewed,), error=E.RaiseException)
    s.user(kept.owner)
    assert dict(s.rows(f"select id, name from companies.{LIST}")) == {kept.plain: "Stays", renewed: None}
    assert s.rows(f"select renewed_from, comparison::text from companies.{KEPT} where id = %s", (renewed,)) == [(kept.first, '{"from": "2027-01-01"}')]
    put(s, KEPT, row(kept.company, kept.owner))  # the same valuation may be kept again after that


def test_each_company_has_one_line_with_the_one_kept_last_and_a_deleted_one_gives_its_place(s, kept) -> None:
    """By the moment of the keeping, not by the price's day, the report or the name (D-798)."""
    s.role(JOB)
    second = new_company(s, "INVB")
    s.admin()
    old = put(s, KEPT, row(second, kept.owner, "old", created_at="2099-01-01 10:00:00+00", price_day=day("2026-12-31"), report_filed=day("2026-12-31")))["id"]
    new = put(s, KEPT, row(second, kept.owner, "new", created_at="2099-01-01 15:00:00+00", report_source_id="INV-10Q", report_filed=day("2026-10-29")))["id"]
    s.user(kept.owner)
    put(s, NAMES, name_row(old, kept.owner, "Named later"))
    line = f"select id, report_source_id, report_filed from companies.{NEWEST} where company_id = %s"
    assert s.rows(f"select count(*) from companies.{NEWEST}") == [(2,)]
    assert s.rows(line, (second,)) == [(new, "INV-10Q", day("2026-10-29"))]
    assert s.rows("select companies.delete_kept_valuation(%s)", (new,)) == [(True,)]
    assert s.rows(line, (second,)) == [(old, "INV-10K", day("2026-12-31"))]
    assert s.rows("select companies.delete_kept_valuation(%s)", (old,)) == [(True,)]
    assert s.rows(line, (second,)) == []


def test_no_number_is_a_limit_and_the_space_is_the_databases_own_measure(s, kept) -> None:
    columns = ", ".join(sorted(COLUMNS[KEPT] - {"fingerprint"}))
    s.conn.execute(f"insert into companies.{KEPT} ({columns}, fingerprint) select {columns}, encode(sha256(convert_to(n::text, 'UTF8')), 'hex')"
                   f" from companies.{KEPT}, generate_series(1, 1000) n where id = %s", (kept.first,))
    even = put(s, KEPT, row(kept.company, kept.owner, "even", result='{"a": "' + "x" * 200_000 + '"}'))["id"]
    mixed = put(s, KEPT, row(kept.company, kept.owner, "mixed", result='{"a": "' + "".join(sha(n) for n in range(3_200)) + '"}'))["id"]
    size = dict(s.rows(f"select id, bytes from companies.{LIST}"))
    assert len(size) == 1004 and min(size.values()) > 200
    assert size[even] < 20_000 < 100_000 < size[mixed]  # as it is stored: a long value is compressed where that helps
    [(number, together, database)] = s.rows(f"select kept, bytes, database_bytes from companies.{SPACE}")
    assert (number, together) == (1004, sum(size.values())) and database > 0


# ---------------------------------------------------------------- what the site never writes is refused


@pytest.mark.parametrize("wrong", [
    {"company_id": None}, {"fingerprint": None}, {"base": None}, {"currency": None}, {"methods": None}, {"depth": None}, {"form_version": None},
    {"report_source_id": None}, {"report_filed": None}, {"engine_version": None}, {"rules_version": None}, {"request": None}, {"result": None}, {"beside": None}])
def test_a_result_that_is_not_whole_is_refused(s, kept, wrong: dict[str, Any]) -> None:
    s.refused(*insert(KEPT, row(kept.company, kept.owner, "new") | wrong), error=E.NotNullViolation)


@pytest.mark.parametrize("wrong", [
    {"fingerprint": "a" * 63}, {"fingerprint": "G" * 64}, {"currency": "usd"}, {"price": 0}, {"price": "NaN"}, {"price": None}, {"price_day": None},
    {"price": None, "price_day": None}, {"base": "NaN"}, {"base": "Infinity"}, {"bear": "NaN"}, {"bull": "-Infinity"}, {"difference": "NaN"},
    {"methods": []}, {"methods": ["dcf", "guess"]}, {"methods": ["dcf"] * 5}, {"depth": "deep"}, {"form_version": 0}, {"engine_version": " "},
    {"report_source_id": " "}, {"report_source_id": "x" * 201}, {"rules_version": 0}, {"site_version": "main"}, {"request": "[]"}, {"result": "[]"}, {"result": "null"}, {"beside": '"x"'},
    {"comparison": "{}"}, {"renewed_from": uuid.uuid4()}, {"renewed_from": uuid.uuid4(), "comparison": "[]"}])
def test_a_wrong_value_is_refused(s, kept, wrong: dict[str, Any]) -> None:
    s.refused(*insert(KEPT, row(kept.company, kept.owner, "new") | wrong), error=E.CheckViolation)


@pytest.mark.parametrize("good", [
    {"bear": None, "bull": None}, {"base": Decimal("-4.20")}, {"price": None, "price_day": None, "difference": None}, {"site_version": None},
    {"methods": ["dcf", "economic_profit", "implied", "peers"]}, {"renewed_from": uuid.uuid4(), "comparison": "{}"}])
def test_what_the_site_does_write_is_taken(s, kept, good: dict[str, Any]) -> None:
    put(s, KEPT, row(kept.company, kept.owner, "new") | good)


@pytest.mark.parametrize("name", ["", " ", " My case", "My case ", "x" * 61, "two\nlines", "a\tb"])
def test_a_wrong_name_is_refused(s, kept, name: str) -> None:
    s.refused(*insert(NAMES, name_row(kept.first, kept.owner, name)), error=E.CheckViolation)
    put(s, NAMES, name_row(kept.first, kept.owner, "x" * 60))


def test_one_kept_valuation_has_a_limit_of_size_and_just_at_it_is_taken(s, kept) -> None:
    """5,000,000 bytes for the four long values of one row together; without the rule one byte more gets through."""
    def sized(total: int) -> dict[str, Any]:
        letters = "x" * (total - len('{"a": ""}') - len("{}") * 2)
        return row(kept.company, kept.owner, "large", request="{}", beside="{}", result='{"a": "' + letters + '"}')
    s.user(kept.owner)
    assert attempt(s, *insert(KEPT, sized(5_000_000))) == 1
    assert attempt(s, *insert(KEPT, sized(5_000_001))) is E.CheckViolation
    s.admin()
    s.conn.execute("alter table companies.kept_valuations drop constraint kept_valuations_size_check")
    s.user(kept.owner)
    assert attempt(s, *insert(KEPT, sized(5_000_001))) == 1
