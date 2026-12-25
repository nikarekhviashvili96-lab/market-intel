"""PLAN-0016 T3 — what the text of Research's migration must say; its behaviour is tested in tests/db (CI only)."""

from __future__ import annotations

import re
from pathlib import Path

from ingest.research import form

ROOT = Path(__file__).resolve().parents[1]
SQL = (ROOT / "supabase" / "migrations" / "20261225001200_spec0025_research.sql").read_text(encoding="utf-8")
CODE = re.sub(r"--[^\n]*", "", SQL).lower()


def test_the_reasons_of_a_refusal_are_the_forms() -> None:
    listed = re.search(r"reason in \(([^)]*)\)", CODE)
    assert listed
    assert re.findall(r"'([a-z_]+)'", listed.group(1)) == list(form.REFUSALS)
    assert "usage limit was reached" in form.REFUSALS["plan_limit"]["en"]


def test_the_migration_creates_no_role_and_no_password() -> None:
    assert not re.search(r"\b(create|alter|drop)\s+(role|user)\b", CODE)
    assert "password" not in CODE


def test_it_stops_before_anything_else_when_the_role_is_missing_or_too_strong() -> None:
    guard, _, rest = CODE.partition("end\n$$;")
    assert "create table" not in guard and "create table" in rest
    assert "'research_writer'" in guard and "is missing" in guard
    assert "rolsuper or rolbypassrls" in guard
