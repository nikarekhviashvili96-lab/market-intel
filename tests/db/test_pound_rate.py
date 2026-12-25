"""SPEC-0023 §4.6 (PLAN-0008 T5) — the pound's official rate series is in the registry after the migrations, once, with
what its lari card shows, and running the migration again changes nothing. Rolled back by the `db` fixture."""

from __future__ import annotations

from pathlib import Path

import psycopg

UP = Path(__file__).resolve().parents[2] / "supabase" / "migrations" / "20261225000200_spec0023_pound_rate.sql"
ROW = "select * from core.series where id = 'NBGGELGBP'"


def test_the_pound_rate_is_registered_from_the_national_bank(db: psycopg.Connection) -> None:
    row = db.execute(
        "select source_id, units, frequency, stale_after_business_days, credit_line from core.series where id = 'NBGGELGBP'"
    ).fetchall()
    assert row == [("nbg", "Georgian lari per GBP", "Daily", 3, "Source: National Bank of Georgia")]


def test_a_second_run_changes_nothing(db: psycopg.Connection) -> None:
    before, count = db.execute(ROW).fetchall(), db.execute("select count(*) from core.series").fetchone()
    db.execute(UP.read_text(encoding="utf-8"))
    assert db.execute(ROW).fetchall() == before
    assert db.execute("select count(*) from core.series").fetchone() == count
