"""PLAN-0017 T3 (ADR-0119; SPEC-0026 REQ-2601, REQ-2620, REQ-2623) — what the text of Companies' migration must say: it only adds, and
its lists are those of the code. Its behaviour is tested in tests/db/test_companies_access.py (CI only)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from ingest.companies import audit, measures, registry
from ingest.companies.figures import FORMS

FILE = Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20261229170000_spec0026_companies.sql"
CODE = re.sub(r"--[^\n]*", "", FILE.read_text(encoding="utf-8"))
# the only things the text may do; every object it names in them is of its own schema
ALLOWED = (
    r"create schema companies", r"create table companies\.\w+ \(.*\)", r"create (unique )?index \w+ on companies\.\w+ \(.*\)",
    r"create view companies\.\w+ with \(security_invoker = true\) as select .*",
    r"create function companies\.\w+\(\) returns trigger language plpgsql set search_path = '' as \$\$.*\$\$",
    r"create constraint trigger \w+ after insert on companies\.\w+ deferrable initially deferred for each row execute function companies\.\w+\(\)",
    r"create policy \w+ on companies\.\w+ for (select|insert) to (authenticated|ingest_writer) .*",
    r"grant usage on schema companies to authenticated, ingest_writer", r"grant select on all tables in schema companies to authenticated",
    r"grant (select|insert) \([\w, ]+\) on companies\.\w+ to (authenticated|ingest_writer)",
    r"revoke all on (schema companies|all (tables|sequences) in schema companies|function companies\.\w+\(\)) from [\w, ]+",
    r"do \$\$.*\$\$",
)


def statements(code: str) -> list[str]:
    """The statements of the text; a body between $$ is part of its statement."""
    parts = re.split(r"(\$\$.*?\$\$)", code, flags=re.S)
    kept = "".join(part.replace(";", "\0") if n % 2 else part for n, part in enumerate(parts))
    return [" ".join(part.replace("\0", ";").split()) for part in kept.split(";") if part.strip()]


def strange(code: str) -> list[str]:
    return [one for one in statements(code) if not any(re.fullmatch(form, one) for form in ALLOWED)]


def table(name: str) -> str:
    return next(one for one in statements(CODE) if one.startswith(f"create table companies.{name} ("))


def listed(name: str, column: str) -> list[str]:
    """The words a column's check allows."""
    found = re.search(rf"\b{column} in \(((?:\s*'[^']*',?)+)\s*\)", table(name))
    assert found, (name, column)
    return re.findall(r"'([^']*)'", found.group(1))


def test_the_migration_only_adds_and_only_to_its_own_schema() -> None:
    assert strange(CODE) == []


@pytest.mark.parametrize("more", [
    "alter table core.series add column x text;", "drop policy series_read_app on core.series;", "delete from markets.observations;",
    "create policy x on markets.observations for select to authenticated using (true);", "grant select on core.job_runs to ingest_writer;",
    "grant select on all tables in schema companies to ai_reader;", "grant usage on schema companies to anon;",
    "grant update (value) on companies.figures to ingest_writer;", "create policy x on companies.figures for all to authenticated using (true);",
    "create role x;", "alter default privileges in schema companies grant select on tables to anon;",
    "create view companies.x with (security_invoker = false) as select 1;",
    "create function companies.x() returns trigger language plpgsql security definer as $$ begin end $$;",
])
def test_anything_else_in_the_text_would_be_seen(more: str) -> None:
    assert strange(CODE + "\n" + more) != []


def test_the_blocks_reach_only_the_new_schema_and_give_only_select_and_insert() -> None:
    blocks = [one for one in statements(CODE) if one.startswith("do $$")]
    assert len(blocks) == 3
    done = [text for block in blocks for text in re.findall(r"format\('((?:[^']|'')*)'", block)]
    assert len(done) == 8 and all(" companies.%I" in text for text in done)
    assert [text for text in done if text.startswith("grant")] == [
        "grant select on companies.%I to ingest_writer", "grant insert (%s) on companies.%I to ingest_writer"]
    assert not re.search(r"\b(drop|delete from|disable|update companies|insert into)\b", " ".join(blocks))


def test_no_number_is_a_float() -> None:
    assert not re.search(r"\b(real|float\d?|double precision|money not null)\b", CODE)
    for name, column in (("figures", "value"), ("measures", "value"), ("measures", "close_price"), ("checks", "difference")):
        assert re.search(rf"\b{column} numeric\b", table(name)), (name, column)


def test_the_lists_are_those_of_the_code() -> None:
    assert listed("measures", "reason") == list(measures.REASONS)
    assert listed("checks", "status") == [audit.PASSED, audit.FAILED, audit.NOT_CHECKED]
    assert listed("company_details", "kind") == list(registry.KINDS)
    assert listed("lines", "unit") == list(registry.LINE_UNITS)
    assert listed("lines", "one_off") == list(registry.ONE_OFFS)
    assert listed("measure_definitions", "unit") == list(registry.MEASURE_UNITS)
    assert set(listed("documents", "kind")) == {kind for kind, _ in FORMS.values()}
    assert listed("documents", "way") == ["sec", "xbrl_org", "saras", "pdf"]  # ADR-0119 §1


def test_every_row_of_the_registries_fits_its_table() -> None:
    found = registry.load()
    pattern = re.compile(r"^[a-z][a-z0-9_]*$")
    assert "~ '^[a-z][a-z0-9_]*$'" in table("lines") and "~ '^[a-z][a-z0-9_]*$'" in table("measure_definitions")
    assert all(pattern.match(name) for name in [*found.lines, *found.measures])
    assert all(re.fullmatch(r"[0-9a-f]{12,64}", found.fingerprint(name)) for name in found.measures)
