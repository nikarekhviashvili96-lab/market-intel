"""SPEC-0008 REQ-810: `python -m ingest --feeds-only` runs News and the Radar and nothing else — no FRED key needed, no
series fetched — so a Regenerate rebuilds the digest from the latest headlines while prices stay at the last close."""

from __future__ import annotations

from types import SimpleNamespace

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


def test_feeds_only_runs_the_feeds_and_no_series(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    conn = Conn()
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.delenv("FRED_API_KEY", raising=False)
    monkeypatch.setenv("FINNHUB_API_KEY", "stand-in")
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: conn)
    calls: list[str] = []

    def run_all(c: object, client: object, key: str, now: object):
        calls.append(key)
        return [SimpleNamespace(source_id="finnhub", result="success", rows_added=3, error=None),
                SimpleNamespace(source_id="bis", result="failed", rows_added=0, error="timeout")]

    monkeypatch.setattr(M.feeds, "run_all", run_all)
    monkeypatch.setattr(M.prices, "fetch_prices", lambda *a, **k: pytest.fail("prices must not be fetched"))
    monkeypatch.setattr(M, "fred_fetch", lambda *a, **k: pytest.fail("FRED must not be fetched"))
    assert M.main(["--feeds-only"]) == 0  # a feed note is not a job failure
    assert calls == ["stand-in"]
    assert conn.sql == []  # no registry read, no series run
    out = capsys.readouterr().out
    assert "finnhub: success, items added 3" in out and "feeds only: 1 with a note" in out


def test_feeds_only_needs_the_database(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("INGEST_DATABASE_URL", raising=False)
    assert M.main(["--feeds-only"]) == 2
