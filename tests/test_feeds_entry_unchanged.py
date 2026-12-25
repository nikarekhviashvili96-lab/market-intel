"""PLAN-0012 T4, written before `ingest/__main__.py` was touched: that file is also the entry of the two-hourly feeds run,
whose Radar items the newsletter reads. tests/test_feeds_run_unchanged.py holds what the feeds store and their lines; this
one holds the entry around them, word for word: every line printed, the exit code of each ending, and that the run reads
no series and builds nothing of the economy sources."""

from __future__ import annotations

import re

import psycopg
import pytest

from ingest import __main__ as M


class Conn:
    def __init__(self) -> None:
        self.sql: list[str] = []

    def __enter__(self) -> "Conn":
        return self

    def __exit__(self, *a: object) -> None:
        return None

    def execute(self, sql: str, *a: object) -> "Conn":
        self.sql.append(sql)
        return self

    def fetchall(self) -> list[tuple]:
        return []


def feeds_run(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], fault: bool) -> tuple[int, list[str], str]:
    conn = Conn()
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.delenv("FINNHUB_API_KEY", raising=False)
    monkeypatch.delenv("FRED_API_KEY", raising=False)
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: conn)
    monkeypatch.setattr(M.economy, "Economy", lambda *a, **k: pytest.fail("the feeds run asks no economy source"))
    monkeypatch.setattr(M.georgia, "PensionFund", lambda *a, **k: pytest.fail("the feeds run asks no Pension Fund"))
    monkeypatch.setattr(M, "run", lambda *a, **k: pytest.fail("the feeds run stores no series"))
    monkeypatch.setattr(M.feeds, "run_all", lambda *a: [
        M.feeds.FeedRun("bis", "success", 3, None),
        M.feeds.FeedRun("boe", "failed", 0, "www.bankofengland.co.uk answered HTTP 503"),
        M.feeds.FeedRun("fsb", "failed", 0, "unexpected ValueError", fault=fault)])
    code = M.main(["--feeds-only"])
    assert conn.sql == [M.SQL_RECENT_DISPATCHES], "one read, of the schedule's log, and nothing of the registry"
    said = capsys.readouterr()
    return code, [re.sub(r"\d+\.\d s$", "N s", line) for line in said.out.splitlines()], said.err


LINES = [
    "scheduler: no dispatch logged yet",
    "FINNHUB_API_KEY not set: News is skipped",
    "bis: success, items added 3",
    "boe: failed, items added 0",
    "boe note: www.bankofengland.co.uk answered HTTP 503",
    "fsb: failed, items added 0",
    "fsb note: unexpected ValueError",
]


def test_the_feeds_runs_lines_and_exit_code_with_notes_only(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    assert feeds_run(monkeypatch, capsys, fault=False) == (
        0, [*LINES, "feeds only: 2 with a note (recorded as failed, not a job failure); N s"], "")


def test_the_feeds_runs_lines_and_exit_code_with_a_fault(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    assert feeds_run(monkeypatch, capsys, fault=True) == (
        1, [*LINES, "feeds only: 1 with a note (recorded as failed, not a job failure); N s",
            "JOB FAILURE: an unexpected error in fsb (its note above)"], "")


def test_without_a_database_the_feeds_run_ends_1_and_without_its_address_2(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def down(*a: object, **k: object) -> None:
        raise psycopg.OperationalError("host and user in this text")

    monkeypatch.setattr(M.psycopg, "connect", down)
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    assert M.main(["--feeds-only"]) == 1
    assert capsys.readouterr() == ("", "database connect failed: OperationalError\n")
    monkeypatch.delenv("INGEST_DATABASE_URL")
    assert M.main(["--feeds-only"]) == 2
    assert capsys.readouterr() == ("", "not set: INGEST_DATABASE_URL\n")
