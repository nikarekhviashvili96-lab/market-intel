"""PLAN-0016 T3, ADR-0118 §1 — what the text of Research's migration must say; its behaviour is tested in tests/db (CI only)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from ingest.research import form

ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / "supabase" / "migrations" / "20261226002100_spec0025_research.sql"
SQL = FILE.read_text(encoding="utf-8")
REQUESTS, REPORTS = "markets.research_requests", "markets.research_reports"
JOB = "ingest_writer"
THREE = {("select", REQUESTS), ("select", REPORTS), ("insert", REPORTS)}


def code(sql: str) -> str:
    return re.sub(r"--[^\n]*", "", sql).lower()


def names(listed: str) -> list[str]:
    return [name.strip() for name in listed.split(",")]


def granted(sql: str, role: str) -> set[tuple[str, str]]:
    """Every (right, object) a `grant` statement of the text gives the role, each right and object on its own."""
    found = set()
    for rights, objects, roles in re.findall(r"\bgrant\s+(.+?)\s+on\s+(.+?)\s+to\s+(.+?);", code(sql), flags=re.S):
        if role in names(roles):
            found |= {(right, thing) for right in names(rights) for thing in names(objects)}
    return found


def policies(sql: str, role: str) -> set[tuple[str, str]]:
    """Every (command, table) a row rule of the text opens for the role; a rule without `for` or `to` counts as for all."""
    found = set()
    for table, rest in re.findall(r"\bcreate\s+policy\s+\w+\s+on\s+([\w.]+)(.*?);", code(sql), flags=re.S):
        command = re.search(r"\bfor\s+(\w+)", rest)
        roles = re.search(r"\bto\s+(.+?)\s+(?:using|with)\b", rest, flags=re.S)
        if roles is None or role in names(roles.group(1)) or "public" in names(roles.group(1)):
            found.add((command.group(1) if command else "all", table))
    return found


def test_the_reasons_of_a_refusal_are_the_forms() -> None:
    listed = re.search(r"reason in \(([^)]*)\)", code(SQL))
    assert listed
    assert re.findall(r"'([a-z_]+)'", listed.group(1)) == list(form.REFUSALS)
    assert "usage limit was reached" in form.REFUSALS["plan_limit"]["en"]


def test_the_migration_creates_no_role_and_no_password() -> None:
    assert not re.search(r"\b(create|alter|drop)\s+(role|user)\b", code(SQL))
    assert "password" not in code(SQL)


def test_no_separate_role_is_named_anywhere_not_even_in_a_comment() -> None:
    assert "research_" + "writer" not in SQL.lower()  # in two halves: no file of Research spells the name (ADR-0118 §1)
    assert not list(FILE.parent.glob("*20261225001200*"))  # the old number is gone


def test_it_stops_before_anything_else_when_the_ingest_role_is_too_strong() -> None:
    guard, _, rest = code(SQL).partition("end\n$$;")
    assert "create table" not in guard and "create table" in rest
    assert "rolname = 'ingest_writer' and (rolsuper or rolbypassrls)" in guard
    assert "raise exception" in guard and "is missing" not in guard


def test_the_ingest_role_is_granted_the_three_rights_and_nothing_else() -> None:
    assert granted(SQL, JOB) == THREE


def test_the_ingest_role_has_a_row_rule_for_each_of_the_three_rights_and_no_other() -> None:
    assert policies(SQL, JOB) == THREE
    assert code(SQL).count("enable row level security") == 2
    assert "disable row level security" not in code(SQL) and "bypassrls;" not in code(SQL)


def test_everything_is_taken_from_the_ingest_role_before_the_three_are_given() -> None:
    text = code(SQL)
    taken = re.search(r"\brevoke all on (.+?)\s+from\s+(.+?);", text, flags=re.S)
    assert taken and set(names(taken.group(1))) == {REQUESTS, REPORTS} and JOB in names(taken.group(2))
    assert taken.end() < text.index(f"to {JOB};")
    assert text.count("revoke") == 1  # nothing is taken back later, so nothing can be given in between
    assert "alter default privileges" not in text and "grant option" not in text


@pytest.mark.parametrize("more", [
    f"grant all on {REPORTS} to ingest_writer;",
    f"grant update on {REPORTS} to ingest_writer;",
    f"grant select, delete on {REQUESTS} to authenticated, ingest_writer;",
    f"grant insert on {REQUESTS} to ingest_writer;",
    f"grant truncate, references, trigger on {REQUESTS}, {REPORTS} to ingest_writer;",
    f"GRANT ALL PRIVILEGES\n  ON {REPORTS}\n  TO ai_reader,\n     ingest_writer;",
    "grant usage on sequence markets.research_reports_id_seq to ingest_writer;",
], ids=lambda sql: " ".join(sql.split())[:40])
def test_a_fourth_right_in_the_text_would_be_seen(more: str) -> None:
    assert granted(SQL + "\n" + more, JOB) != THREE


@pytest.mark.parametrize("more", [
    f"create policy x on {REPORTS} for update to ingest_writer using (true);",
    f"create policy x on {REQUESTS} for insert to ingest_writer with check (true);",
    f"create policy x on {REQUESTS} for delete to authenticated, ingest_writer using (true);",
    f"create policy x on {REPORTS} for all to ingest_writer using (true);",
    f"create policy x on {REPORTS} using (true);",
    f"create policy x on {REPORTS} for delete to public using (true);",
], ids=lambda sql: sql[:60])
def test_a_fourth_row_rule_in_the_text_would_be_seen(more: str) -> None:
    assert policies(SQL + "\n" + more, JOB) != THREE


# ── the focus column (the owner's order of 2026-12-28) ─────────────────────────────────────────────────────────────
FOCUS = FILE.with_name("20261228003000_spec0025_research_focus.sql")


def test_the_focus_migration_adds_one_column_that_may_be_empty_and_nothing_else() -> None:
    [statement] = [part.strip() for part in code(FOCUS.read_text(encoding="utf-8")).split(";") if part.strip()]
    assert re.fullmatch(rf"alter table {REQUESTS}\s+add column focus text check \(.+\)", statement, flags=re.S)
    assert "not null" not in statement and "default" not in statement
    assert FOCUS.name > FILE.name
