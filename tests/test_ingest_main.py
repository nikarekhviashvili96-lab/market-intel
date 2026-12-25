"""SPEC-0018 REQ-1807 (AC-1805, AC-1808), ADR-0113, PLAN-0010 T4: the economy sources in the daily run. The whole of `main`
runs here with stand-ins for the database (tests/test_basis_backfill.py) and for the network; the answers are the
recorded ones of tests/fixtures/economy/."""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Callable
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx
import psycopg
import pytest

from ingest import __main__ as M
from ingest.fred import Observation, ParsedSeries
from tests.test_basis_backfill import Database, Result

ROOT = Path(__file__).parents[1]
FIXTURES = ROOT / "tests" / "fixtures" / "economy"
MIGRATION = ROOT / "supabase" / "migrations" / "20261225000400_spec0018_emerging_markets_figures.sql"
ECONOMY = dict(re.findall(r"^  \('([A-Z]+)', '(imf|wbdata|nbk|cbu|nbkr|cbar)', ", MIGRATION.read_text(encoding="utf-8"), re.M))
NOW = dt.datetime(2026, 12, 25, 22, 30, tzinfo=dt.timezone.utc)
FILES = {"nationalbank.kz": "nbk.xml", "cbu.uz": "cbu.json", "www.nbkr.kg": "nbkr.xml", "www.cbar.az": "cbar.xml"}

Handler = Callable[[httpx.Request], httpx.Response]


class Registry(Database):
    def __init__(self, sources: dict[str, str], refuses: str = "") -> None:
        super().__init__([], set())
        self.sources, self.refuses = sources, refuses

    def executemany(self, sql: str, rows: list[tuple]) -> None:
        if self.refuses and any(r[0] == self.refuses for r in rows):
            raise psycopg.errors.InsufficientPrivilege("permission denied")
        super().executemany(sql, rows)

    def execute(self, sql: str, params: tuple = ()) -> Result:
        if "s.owner_only," in sql:
            return Result([(sid, src, False, None) for sid, src in sorted(self.sources.items()) if src in params[0]])
        if "select source_id, frequency from core.series" in sql:
            return Result([(self.sources[params[0]], "Daily")])
        if sql == M.SQL_LAST_RATES:
            newest = {sid: list(self.latest(self.obs, sid).values()) for sid in params[0]}
            return Result([(sid, rows[-1][2]) for sid, rows in newest.items() if rows])
        return super().execute(sql, params)


def recorded(request: httpx.Request) -> httpx.Response:
    host, path = request.url.host, request.url.path
    if host == "api.imf.org":
        name = "imf_weo.xml" if "/WEO/" in path else "imf_cpi.xml"
    elif host == "api.worldbank.org":
        name = "wb_unemp.json" if "SL.UEM" in path else "wb_gdp.json"
    else:
        name = FILES[host]
    return httpx.Response(200, content=(FIXTURES / name).read_bytes())


def run_job(monkeypatch: pytest.MonkeyPatch, db: Registry, handler: Handler = recorded, fred_ok: bool = True) -> tuple[int, list[str]]:
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.host)
        return handler(request)

    def fred(client: Any, key: str, series_id: str) -> Any:
        def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
            if not fred_ok:
                raise M.SourceError("request to api.stlouisfed.org failed: ConnectTimeout")
            return ParsedSeries((Observation(end - dt.timedelta(days=1), Decimal("4.1")),), ())

        return fetch

    real_client = httpx.Client
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.setenv("FRED_API_KEY", "stand-in")
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: db)
    monkeypatch.setattr(M.httpx, "Client", lambda *a, **k: real_client(transport=httpx.MockTransport(answer)))
    monkeypatch.setattr(M, "utc_now", lambda: NOW)
    monkeypatch.setattr(M, "fred_fetch", fred)
    monkeypatch.setattr(M.prices, "fill_profiles", lambda *a, **k: (0, 0))
    monkeypatch.setattr(M.cot, "run", lambda *a, **k: ("success", 0, None))
    return M.main(["--no-feeds"]), asked


def stored(db: Registry) -> dict[str, dict[str, str]]:
    out: dict[str, dict[str, str]] = {}
    for sid, day, value, *_ in db.obs:
        out.setdefault(sid, {})[day.isoformat()] = str(value)
    return out


def test_every_figure_is_stored_and_a_second_run_adds_no_duplicate(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    db = Registry({"DGS10": "fred", **ECONOMY})
    code, asked = run_job(monkeypatch, db)
    out = capsys.readouterr().out
    assert code == 0 and "economy sources: 6 ok, 0 unreachable" in out
    got = stored(db)
    assert set(got) == {"DGS10", *ECONOMY}
    assert got["NBKRKGSUSD"] == {"2026-12-26": "87.45"}, "at 22:30 UTC the file's date is the day in Bishkek"
    assert got["WBGDPGROWTHKAZ"]["2025-01-01"] == "6.5"
    assert list(got["IMFWEOGDPFKAZ"]) == [f"{year}-01-01" for year in range(2025, 2032)], "years still to come are stored"
    assert sorted(asked) == sorted([*["api.imf.org"] * 2, *["api.worldbank.org"] * 2, *FILES]), "one request per answer"
    assert not [sid for sid in got if "POLICY" in sid], "no policy rate is stored"
    rows = len(db.obs)
    assert run_job(monkeypatch, db)[0] == 0
    assert len(db.obs) == rows, "a second run adds no duplicate"


def test_an_economy_sources_failure_is_a_note(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "api.imf.org":
            raise httpx.ConnectTimeout("timed out", request=request)
        if request.url.host == "cbu.uz":
            return httpx.Response(200, content=b"<html>secret-looking body text</html>")
        return recorded(request)

    db = Registry({"DGS10": "fred", **ECONOMY})
    code, asked = run_job(monkeypatch, db, handler)
    said = capsys.readouterr()
    assert code == 0
    assert "economy sources: 4 ok, 2 unreachable: International Monetary Fund, Central Bank of Uzbekistan" in said.out
    assert "0 failed" in said.out
    text = said.out + said.err
    assert "request to api.imf.org failed: ConnectTimeout" in text and "the answer is not JSON" in text
    assert "body text" not in text and "startPeriod" not in text, "no body and no query in the public log"
    assert asked.count("api.imf.org") == 1, "the host that could not connect is asked once"
    failed = {source for _, source, _, _, result, *_ in db.runs if result == "failed"}
    assert failed == {"imf", "cbu"}, "both are recorded as failed runs"
    assert set(stored(db)) == {"DGS10"} | {sid for sid, source in ECONOMY.items() if source not in ("imf", "cbu")}


def test_an_answer_nobody_foresaw_does_not_stop_the_run(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A fault of this code is no source's failure: the others are stored and printed, and then the job ends red."""
    def broken(body: bytes) -> ParsedSeries:
        raise ZeroDivisionError("words of the answer")

    monkeypatch.setattr(M.economy, "parse_nbk", broken)
    db = Registry({"DGS10": "fred", **ECONOMY})
    assert run_job(monkeypatch, db)[0] == 1
    assert set(stored(db)) == {"DGS10", *ECONOMY} - {"NBKKZTUSD"}
    said = capsys.readouterr()
    fault = r"reader error: National Bank of Kazakhstan \(ZeroDivisionError at ingest/economy\.py:\d+\)"
    assert re.search(rf"economy sources: 5 ok, 0 unreachable; {fault}", said.out)
    assert "JOB FAILURE: an unexpected error in National Bank of Kazakhstan" in said.out
    assert "words of the answer" not in said.out + said.err
    assert [r[1] for r in db.runs if r[4] == "failed"] == ["nbk"]


def test_a_source_with_some_series_stored_says_how_many_are_not(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503) if "/WEO/" in request.url.path or request.url.host == "cbu.uz" else recorded(request)

    assert run_job(monkeypatch, Registry({"DGS10": "fred", **ECONOMY}), handler)[0] == 0
    out = capsys.readouterr().out
    assert "International Monetary Fund: 10 of 15 series not stored: api.imf.org answered HTTP 503" in out
    assert "Central Bank of Uzbekistan: 1 of 1 series not stored: cbu.uz answered HTTP 503" in out
    assert "economy sources: 4 ok, 1 unreachable: Central Bank of Uzbekistan; partly stored: International Monetary Fund" in out


def test_a_misplaced_decimal_is_refused_and_never_stored(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    rate = [b"45923"]

    def handler(request: httpx.Request) -> httpx.Response:
        answer = recorded(request)
        if request.url.host != "nationalbank.kz":
            return answer
        return httpx.Response(200, content=answer.content.replace(b"459.23", rate[0]))

    refused = "National Bank of Kazakhstan: 1 of 1 series not stored: refused: implausible rate"
    db = Registry({"DGS10": "fred", **ECONOMY})
    assert run_job(monkeypatch, db, handler)[0] == 0, "nothing stored yet: the fixed range"
    assert "NBKKZTUSD" not in stored(db) and "CBARAZNUSD" in stored(db)
    assert refused in capsys.readouterr().out
    rate[0] = b"459.23"
    assert run_job(monkeypatch, db, handler)[0] == 0 and stored(db)["NBKKZTUSD"] == {"2026-12-25": "459.23"}
    assert refused not in capsys.readouterr().out
    rate[0] = b"600.10"
    assert run_job(monkeypatch, db, handler)[0] == 0, "more than 30 % from the last stored value"
    assert stored(db)["NBKKZTUSD"] == {"2026-12-25": "459.23"} and refused in capsys.readouterr().out


def test_a_registry_row_without_a_reader_does_not_stop_the_run(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    # "has no reader" is this code's own message, not a fault it did not foresee: it stays a note
    db = Registry({"DGS10": "fred", "IMFNEW": "imf", **ECONOMY})
    assert run_job(monkeypatch, db)[0] == 0
    assert "this economy series has no reader" in capsys.readouterr().out and set(stored(db)) == {"DGS10", *ECONOMY}


def test_the_same_failure_of_a_fred_series_still_exits_1(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    code, _ = run_job(monkeypatch, Registry({"DGS10": "fred", **ECONOMY}), fred_ok=False)
    assert code == 1 and "1 failed: DGS10" in capsys.readouterr().out


def test_a_database_error_on_an_economy_series_exits_1(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    code, _ = run_job(monkeypatch, Registry({"DGS10": "fred", **ECONOMY}, refuses="NBKKZTUSD"))
    assert code == 1 and "1 failed: NBKKZTUSD" in capsys.readouterr().out


@pytest.mark.parametrize("mode", ["--backfill", "--basis-backfill"])
def test_the_backfills_do_not_ask_the_economy_sources(monkeypatch: pytest.MonkeyPatch, mode: str) -> None:
    rows = [(sid, source, False, None) for sid, source in ECONOMY.items()]
    chosen = M.select_series(rows, set(), True, NOW.date()) if mode == "--backfill" else [
        r for r in M.select_series(rows, set(), False, NOW.date()) if r[1] in M.PRICE_SOURCES]
    assert chosen == []
