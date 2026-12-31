"""SPEC-0026, D-762: what the text of the migration of the everyday names must say: it only adds, and with the rights of the sister
tables. Its behaviour is tested in tests/db/test_companies_access.py and tests/db/test_companies_job.py (CI only)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from ingest.companies import registry
from tests.test_companies_migration import statements

FILE = Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20261231000700_spec0026_measure_names.sql"
CODE = re.sub(r"--[^\n]*", "", FILE.read_text(encoding="utf-8"))
EVERYONE = "public, anon, authenticated, service_role, ai_reader, ingest_writer"
T = r"companies\.measure_names"
ALLOWED = (  # each exactly once
    rf"create table {T} \(.*\)", rf"create index measure_names_newest on {T} \(measure_id, given_at desc, id desc\)",
    rf"create view {T}_current with \(security_invoker = true\) as select .*", rf"alter table {T} enable row level security",
    rf"create trigger append_only before update or delete on {T} for each row execute function core\.refuse_change\(\)",
    rf"create trigger no_truncate before truncate on {T} for each statement execute function core\.refuse_change\(\)",
    rf"create policy read_owner on {T} for select to authenticated using \(\(select core\.app_role\(\)\) = 'owner'\)",
    rf"revoke all on {T} from {EVERYONE}", rf"revoke all on {T}_current from {EVERYONE}", rf"revoke all on sequence {T}_id_seq from {EVERYONE}",
    rf"grant select on {T} to authenticated", rf"grant select on {T}_current to authenticated", rf"grant select on {T} to ingest_writer",
    rf"grant insert \(measure_id, short, tells\) on {T} to ingest_writer",
    rf"create policy read_job on {T} for select to ingest_writer using \(true\)", rf"create policy insert_job on {T} for insert to ingest_writer with check \(true\)",
)


def test_the_migration_only_adds_and_gives_the_rights_of_the_sister_tables() -> None:
    found = statements(CODE)
    assert [one for one in found if not any(re.fullmatch(form, one) for form in ALLOWED)] == []
    assert [form for form in ALLOWED if sum(bool(re.fullmatch(form, one)) for one in found) != 1] == []


@pytest.mark.parametrize("more", [
    "alter table companies.measure_definitions add column short text;", "grant update (short) on companies.measure_names to ingest_writer;",
    "grant select on companies.measure_names to anon;", "delete from companies.measures;"])
def test_anything_else_in_the_text_would_be_seen(more: str) -> None:
    assert [one for one in statements(CODE + "\n" + more) if not any(re.fullmatch(form, one) for form in ALLOWED)] != []


def test_every_name_of_the_registry_fits_the_table() -> None:
    short, tells = (int(re.search(rf"length\({column}\) <= (\d+)", CODE).group(1)) for column in ("short", "tells"))  # type: ignore[union-attr]
    for one in registry.load().measures.values():
        assert len(one.short) <= short and len(one.tells) <= tells, one.id
