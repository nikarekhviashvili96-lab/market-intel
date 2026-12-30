"""PLAN-0018 T4 (SPEC-0027 REQ-2703; ADR-0119, ADR-0120) — what the text of the migration of the valuation's inputs must say: it only
adds one table, one index and one view to `companies`, with the rights and row rules of its sister tables. Its behaviour is tested in
tests/db/test_companies_access.py (CI only)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from tests.test_companies_migration import statements

FOLDER = Path(__file__).resolve().parents[1] / "supabase" / "migrations"
FILE = FOLDER / "20261230130000_spec0027_valuation_inputs.sql"
TEXT = FILE.read_text(encoding="utf-8")
CODE = re.sub(r"--[^\n]*", "", TEXT)
EVERYONE = "public, anon, authenticated, service_role, ai_reader, ingest_writer"
T = r"companies\.valuation_inputs"
# the only statements the text may hold, each exactly once
ALLOWED = (
    rf"create table {T} \(.*\)", rf"create index valuation_inputs_company on {T} \(company_id, made_at desc, id desc\)",
    rf"create view {T}_current with \(security_invoker = true\) as select distinct on \(v\.company_id\) v\.\* from {T} v order by v\.company_id, v\.made_at desc, v\.id desc",
    rf"alter table {T} enable row level security",
    rf"create trigger append_only before update or delete on {T} for each row execute function core\.refuse_change\(\)",
    rf"create trigger no_truncate before truncate on {T} for each statement execute function core\.refuse_change\(\)",
    rf"create policy read_owner on {T} for select to authenticated using \(\(select core\.app_role\(\)\) = 'owner'\)",
    rf"revoke all on {T} from {EVERYONE}", rf"revoke all on {T}_current from {EVERYONE}", rf"revoke all on sequence {T}_id_seq from {EVERYONE}",
    rf"grant select on {T} to authenticated", rf"grant select on {T}_current to authenticated", rf"grant select on {T} to ingest_writer",
    rf"grant insert \(company_id, shape_version, mapping_version, fingerprint, document\) on {T} to ingest_writer",
    rf"create policy read_job on {T} for select to ingest_writer using \(true\)",
    rf"create policy insert_job on {T} for insert to ingest_writer with check \(true\)",
)


def strange(code: str) -> list[str]:
    found = statements(code)
    return [one for one in found if not any(re.fullmatch(form, one) for form in ALLOWED)] + [
        form for form in ALLOWED if sum(bool(re.fullmatch(form, one)) for one in found) != 1]


def test_the_migration_only_adds_its_table_its_index_and_its_view_with_the_sisters_rights() -> None:
    assert strange(CODE) == []


@pytest.mark.parametrize("more", [
    "alter table companies.figures add column x text;", "drop policy read_owner on companies.measures;", "delete from companies.measures;",
    "grant select on companies.valuation_inputs to anon;", "grant select on companies.valuation_inputs to ai_reader;",
    "grant select on companies.valuation_inputs_current to ingest_writer;", "grant update (document) on companies.valuation_inputs to ingest_writer;",
    "grant insert (made_at) on companies.valuation_inputs to ingest_writer;", "grant insert (document) on companies.valuation_inputs to authenticated;",
    "create policy x on companies.valuation_inputs for all to authenticated using (true);", "grant select on companies.valuation_inputs to authenticated;",
    "create policy change on companies.valuation_inputs for update to ingest_writer using (true);", "alter table companies.valuation_inputs disable row level security;",
    "create view companies.x with (security_invoker = false) as select 1;", "grant select on markets.price_basis to ingest_writer;",
])
def test_anything_else_in_the_text_would_be_seen(more: str) -> None:
    assert strange(CODE + "\n" + more) != []


@pytest.mark.parametrize("gone", ["alter table", "create trigger append_only", "create trigger no_truncate", "create policy read_owner", "revoke all on companies.valuation_inputs from"])
def test_a_rule_that_is_left_out_would_be_seen(gone: str) -> None:
    kept = ";".join(one for one in CODE.split(";") if gone not in " ".join(one.split()))
    assert kept != CODE and strange(kept) != []


def test_the_table_is_what_the_job_writes_and_holds_no_float_and_no_result() -> None:
    table = next(one for one in statements(CODE) if one.startswith("create table"))
    columns = re.findall(r"\b(\w+) (?:bigint|uuid|timestamptz|integer|text|jsonb)\b", table)
    assert columns == ["id", "company_id", "made_at", "shape_version", "mapping_version", "fingerprint", "document"]
    assert "id bigint generated always as identity primary key" in table and "made_at timestamptz not null default now()" in table
    assert "company_id uuid not null references companies.companies (id)" in table and "fingerprint ~ '^[0-9a-f]{64}$'" in table
    assert "document -> 'shape' is not distinct from to_jsonb(shape_version)" in table
    assert not re.search(r"\b(real|float\d?|double precision|numeric|value|price|per_share)\b", table)


def test_it_comes_after_its_sister_and_says_how_it_is_undone() -> None:
    names = sorted(path.name for path in FOLDER.glob("*.sql"))
    assert names.index(FILE.name) > names.index("20261229170000_spec0026_companies.sql")
    assert "\n-- Undo: " in TEXT and "No existing table, role, right, policy or" in TEXT
