"""SPEC-0018 REQ-1807 (AC-1805, AC-1808), ADR-0113, PLAN-0010 T4: the economy sources in the daily run. The whole of `main`
runs here with stand-ins for the database (tests/test_basis_backfill.py) and for the network; the answers are the
recorded ones of tests/fixtures/economy/."""

from __future__ import annotations

import datetime as dt
import re
import threading
import time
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
# the five banks' own pages with the policy rate (PLAN-0012): address → its saved copy in tests/fixtures/policy_rate/
PAGES = {("nationalbank.kz", "/en"): "nbkpolicy.html", ("cbu.uz", "/en/"): "cbupolicy.html",
         ("www.nbkr.kg", "/index1.jsp"): "nbkrpolicy.html", ("www.cba.am", "/en/"): "cbapolicy.html",
         ("www.cbar.az", "/home"): "cbarpolicy.html"}
POLICY_MIGRATION = ROOT / "supabase" / "migrations" / "20261225001000_spec0018_policy_rate.sql"
POLICY = dict(re.findall(r"^  \('([A-Z]+)', '([a-z]+policy)', ", POLICY_MIGRATION.read_text(encoding="utf-8"), re.M))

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
        if sql == M.SQL_LAST_POLICY_RATES:
            newest = {sid: list(self.latest(self.obs, sid).values()) for sid in params[0]}
            return Result([(sid, *rows[-1][1:4]) for sid, rows in newest.items() if rows])
        return super().execute(sql, params)


def recorded(request: httpx.Request) -> httpx.Response:
    host, path = request.url.host, request.url.path
    if (host, path) in PAGES:
        return httpx.Response(200, content=(FIXTURES.parent / "policy_rate" / PAGES[host, path]).read_bytes())
    if host == "api.imf.org":
        name = "imf_weo.xml" if "/WEO/" in path else "imf_cpi.xml"
    elif host == "api.worldbank.org":
        name = "wb_unemp.json" if "SL.UEM" in path else "wb_gdp.json"
    else:
        name = FILES[host]
    return httpx.Response(200, content=(FIXTURES / name).read_bytes())


def run_job(monkeypatch: pytest.MonkeyPatch, db: Registry, handler: Handler = recorded, fred_ok: bool = True,
            real_fred: bool = False) -> tuple[int, list[str]]:
    """`real_fred`: the job's own FRED fetch, so `handler` answers for api.stlouisfed.org too."""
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
    if not real_fred:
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


# ── FRED does not answer (the review of PLAN-0015, 2026-12-26): the job is ended after 15 minutes, 30 seconds a series add up
FRED_IDS = ("CP0000EZCCM086NEST", "DGS10", "DGS2", "VIXCLS")
WITH_FRED = {**{sid: "fred" for sid in FRED_IDS}, "NBGGELGBP": "nbg", **ECONOMY}


def with_fred(fred: Callable[[httpx.Request], httpx.Response]) -> Handler:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "api.stlouisfed.org":
            return fred(request)
        if request.url.host == "nbg.gov.ge":
            return httpx.Response(200, text="Code,Quantity,Rate,Diff,Name,Date,ValidFromDate\nGBP,1,3.6,0.1,x,12/23/2026,12/24/2026\n")
        return recorded(request)

    return handler


@pytest.mark.parametrize("fault", [httpx.ReadTimeout, httpx.ConnectTimeout])
def test_fred_that_does_not_answer_is_waited_for_once(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], fault: type[httpx.TimeoutException]
) -> None:
    def silent(request: httpx.Request) -> httpx.Response:
        raise fault("timed out", request=request)

    db = Registry(WITH_FRED)
    code, asked = run_job(monkeypatch, db, with_fred(silent), real_fred=True)
    assert asked.count("api.stlouisfed.org") == 1, "one wait, not one per series"
    assert set(stored(db)) == set(WITH_FRED) - set(FRED_IDS), "every other source is stored"
    failed = [r for r in db.runs if r[4] == "failed"]
    assert len(failed) == len(FRED_IDS) and {r[1] for r in failed} == {"fred"}, "each series has its own failed run"
    assert all(f"FRED request failed: {fault.__name__}" in str(r) for r in failed), "with the same reason"
    assert code == 1 and f"4 failed: {', '.join(FRED_IDS)}" in capsys.readouterr().out, "the run ends red, as before"


@pytest.mark.parametrize("fault", ["HTTP 500", "connection reset"])
def test_one_fred_series_error_does_not_stop_the_others(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], fault: str
) -> None:
    def fred(request: httpx.Request) -> httpx.Response:
        if request.url.params["series_id"] == "CP0000EZCCM086NEST":
            if fault == "HTTP 500":
                return httpx.Response(500, text="oops")
            raise httpx.ReadError("reset", request=request)
        return httpx.Response(200, json={"count": 1, "observations": [{"date": "2026-12-24", "value": "4.1"}]})

    db = Registry(WITH_FRED)
    code, asked = run_job(monkeypatch, db, with_fred(fred), real_fred=True)
    assert asked.count("api.stlouisfed.org") == len(FRED_IDS)
    assert set(stored(db)) == set(WITH_FRED) - {"CP0000EZCCM086NEST"}
    assert code == 1 and "1 failed: CP0000EZCCM086NEST" in capsys.readouterr().out


def test_a_database_error_on_an_economy_series_exits_1(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    code, _ = run_job(monkeypatch, Registry({"DGS10": "fred", **ECONOMY}, refuses="NBKKZTUSD"))
    assert code == 1 and "1 failed: NBKKZTUSD" in capsys.readouterr().out


# ── the policy rate from the banks' own pages (PLAN-0012 T4) ────────────────────────────────────────────────────────
POLICY_STORED = {
    "NBKPOLICYRATE": {"2026-12-26": "15.75"}, "CBUPOLICYRATE": {"2026-11-04": "14"},
    "NBKRPOLICYRATE": {"2026-12-01": "12.00"}, "CBAPOLICYRATE": {"2026-12-26": "7.25"},
    "CBARPOLICYRATE": {"2026-09-24": "6.5"},
}


def policy_page(bank_host: str, change: Callable[[bytes], httpx.Response | bytes]) -> Handler:
    """The recorded answers, one bank's page changed (its rate file is left alone)."""
    def handler(request: httpx.Request) -> httpx.Response:
        answer = recorded(request)
        if request.url.host != bank_host or (bank_host, request.url.path) not in PAGES:
            return answer
        changed = change(answer.content)
        return changed if isinstance(changed, httpx.Response) else httpx.Response(200, content=changed)

    return handler


# ── the dram's rate, from the same home page as Armenia's policy rate (D-144) ───────────────────────────────────────
WITH_DRAM = {"DGS10": "fred", **ECONOMY, **POLICY, "CBAAMDUSD": "cba"}


def armenias_page(change: Callable[[bytes], httpx.Response | bytes] = lambda page: page) -> Handler:
    """The recorded answers; the Central Bank of Armenia's home page is the copy that holds both of its figures."""
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host != "www.cba.am":
            return recorded(request)
        changed = change((FIXTURES / "cba.html").read_bytes())
        return changed if isinstance(changed, httpx.Response) else httpx.Response(200, content=changed)

    return handler


def test_the_dram_is_stored_from_the_page_the_policy_rate_is_read_from(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    assert "cba" in M.SOFT_SOURCES, "its failure is a note, like the other banks'"
    db = Registry(WITH_DRAM)
    code, asked = run_job(monkeypatch, db, armenias_page())
    out = capsys.readouterr().out
    assert code == 0 and "economy sources: 12 ok, 0 unreachable" in out
    got = stored(db)
    assert got["CBAAMDUSD"] == {"2026-12-25": "357.13"} and got["CBAPOLICYRATE"] == {"2026-12-26": "7.25"}
    assert asked.count("www.cba.am") == 1, "one request a day for the two figures"
    rows = len(db.obs)
    assert run_job(monkeypatch, db, armenias_page())[0] == 0
    assert len(db.obs) == rows, "a second run adds no duplicate"


def test_a_refused_dram_is_a_note_and_the_policy_rate_is_still_stored(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    db = Registry(WITH_DRAM)
    code, _ = run_job(monkeypatch, db, armenias_page(lambda page: page.replace(b">USD</td>", b">EUR</td>")))
    out = capsys.readouterr().out
    assert code == 0 and set(stored(db)) == set(WITH_DRAM) - {"CBAAMDUSD"}
    assert "Central Bank of Armenia: 1 of 1 series not stored:" in out and "0 US-dollar entries" in out
    assert "357" not in out, "the log does not quote the page"


def test_armenias_page_down_is_a_note_for_both_figures(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    db = Registry(WITH_DRAM)
    code, asked = run_job(monkeypatch, db, armenias_page(lambda page: httpx.Response(503)))
    out = capsys.readouterr().out
    assert code == 0 and set(stored(db)) == set(WITH_DRAM) - {"CBAAMDUSD", "CBAPOLICYRATE"}
    assert asked.count("www.cba.am") == 1
    assert "Central Bank of Armenia: 1 of 1 series not stored: www.cba.am answered HTTP 503" in out
    assert "Central Bank of Armenia, policy rate page: 1 of 1 series not stored: www.cba.am answered HTTP 503" in out


def test_the_registry_and_the_reader_name_the_same_five_banks() -> None:
    assert POLICY == {sid: bank.source for sid, bank in M.policy_rate.BANKS.items()} and len(POLICY) == 5
    assert set(POLICY.values()) <= set(M.SOFT_SOURCES)
    text = POLICY_MIGRATION.read_text(encoding="utf-8")
    assert all(f"'{bank.name}'" in text and f"'{bank.url}'" in text for bank in M.policy_rate.BANKS.values())


def test_a_second_run_adds_no_duplicate(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    db = Registry({"DGS10": "fred", **ECONOMY, **POLICY})
    code, asked = run_job(monkeypatch, db)
    out = capsys.readouterr().out
    assert code == 0 and "economy sources: 11 ok, 0 unreachable" in out
    assert {sid: rows for sid, rows in stored(db).items() if sid in POLICY} == POLICY_STORED
    assert "CBAPOLICYRATE: success" in out, "each bank is named when it is read"
    assert asked.count("www.cba.am") == 1 and asked.count("cbu.uz") == 2, "one request per page a day, beside the rate file"
    rows = len(db.obs)
    monkeypatch.setattr(M, "utc_now", lambda: NOW + dt.timedelta(days=1))
    assert M.main(["--no-feeds"]) == 0
    assert {sid: rows for sid, rows in stored(db).items() if sid in POLICY} == POLICY_STORED, "the next day, the same rate"
    assert len(db.obs) - rows == 1, "only the Treasury yield has a new day"
    assert [r[1] for r in db.runs if r[4] == "success"].count("nbkpolicy") == 2, "each accepted read is on record"


def test_a_refused_page_is_a_note(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    db = Registry({"DGS10": "fred", **ECONOMY, **POLICY})
    code, _ = run_job(monkeypatch, db, policy_page("cbu.uz", lambda page: page.replace(b"<span>14%</span>", b"<span>45%</span>")))
    said = capsys.readouterr()
    assert code == 0 and "0 failed" in said.out
    assert ("Central Bank of Uzbekistan, policy rate page: 1 of 1 series not stored: refused: implausible rate"
            " (outside 0.5 % to 30 %)") in said.out
    assert "economy sources: 10 ok, 1 unreachable: Central Bank of Uzbekistan, policy rate page" in said.out
    assert "45" not in said.out + said.err, "nothing the page said is in the public log"
    assert set(stored(db)) == {"DGS10", *ECONOMY, *POLICY} - {"CBUPOLICYRATE"}
    assert [r[1] for r in db.runs if r[4] == "failed"] == ["cbupolicy"]


def test_the_next_read_is_held_to_the_last_stored_rate(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    db = Registry({"DGS10": "fred", **POLICY})
    rate = [b"18.50%"]
    handler = policy_page("nationalbank.kz", lambda page: page.replace(b"15.75%", rate[0]))
    assert run_job(monkeypatch, db, handler)[0] == 0
    # two days later 5.25 points above the starting value, but 2.5 above the stored one
    monkeypatch.setattr(M, "utc_now", lambda: NOW + dt.timedelta(days=2))
    rate[0] = b"21.00%"
    assert M.main(["--no-feeds"]) == 0
    assert stored(db)["NBKPOLICYRATE"] == {"2026-12-26": "18.50", "2026-12-28": "21.00"}
    capsys.readouterr()
    rate[0] = b"15.75%"
    assert M.main(["--no-feeds"]) == 0
    assert "more than 3 percentage points from the last accepted one" in capsys.readouterr().out
    assert len(stored(db)["NBKPOLICYRATE"]) == 2


def test_a_rate_announced_for_a_later_day_waits_for_that_day(monkeypatch: pytest.MonkeyPatch) -> None:
    db = Registry({"DGS10": "fred", **POLICY})
    shown = [(b"14%", b"04.11.2026")]
    handler = policy_page("cbu.uz", lambda page: page.replace(b"14%", shown[0][0]).replace(b"04.11.2026", shown[0][1]))
    assert run_job(monkeypatch, db, handler)[0] == 0
    shown[0] = (b"13%", b"30.12.2026")
    assert M.main(["--no-feeds"]) == 0
    assert [r[4] for r in db.runs if r[1] == "cbupolicy"] == ["success", "success"]
    assert stored(db)["CBUPOLICYRATE"] == {"2026-11-04": "14"}, "the rate in force stays"
    monkeypatch.setattr(M, "utc_now", lambda: NOW + dt.timedelta(days=5))
    assert M.main(["--no-feeds"]) == 0
    assert stored(db)["CBUPOLICYRATE"] == {"2026-11-04": "14", "2026-12-30": "13"}


@pytest.mark.parametrize("host", ["nationalbank.kz", "cbu.uz", "www.nbkr.kg", "www.cbar.az"])
def test_a_bank_that_cannot_be_reached_is_asked_once_for_its_file_and_its_page(
    monkeypatch: pytest.MonkeyPatch, host: str
) -> None:
    asked_paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == host:
            asked_paths.append(request.url.path)
            raise httpx.ConnectTimeout("timed out", request=request)
        return recorded(request)

    db = Registry({"DGS10": "fred", **ECONOMY, **POLICY})
    assert run_job(monkeypatch, db, handler)[0] == 0
    assert len(asked_paths) == 1 and (host, asked_paths[0]) not in PAGES, "the rate file first, then nothing more"
    assert len([r for r in db.runs if r[4] == "failed"]) == 2


def test_a_page_that_sends_the_job_elsewhere_is_not_followed(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    db = Registry({"DGS10": "fred", **POLICY})
    away = policy_page("www.cba.am", lambda _: httpx.Response(302, headers={"location": "https://elsewhere.test/en/"}))
    code, asked = run_job(monkeypatch, db, away)
    assert code == 0 and "elsewhere.test" not in asked and "CBAPOLICYRATE" not in stored(db)
    assert "www.cba.am sent the job to another address: refused" in capsys.readouterr().out


def test_a_page_whose_reading_does_not_end_is_a_note(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The reading has a limit of its own on the clock, beside the request's: the other banks and the run's end follow."""
    over = threading.Event()

    def endless(body: bytes) -> list:
        if b"statistic-list" in body:
            over.wait(60)
        return texts(body)

    texts = M.policy_rate._texts
    monkeypatch.setattr(M.policy_rate, "_texts", endless)
    monkeypatch.setattr(M.economy, "READ_SECONDS", 3.0)
    db = Registry({"DGS10": "fred", **POLICY})
    began = time.monotonic()
    try:
        code, _ = run_job(monkeypatch, db)
    finally:
        over.set()
    assert time.monotonic() - began < 40, "not the sixty seconds the reading would take"
    out = capsys.readouterr().out
    assert code == 0 and set(stored(db)) == {"DGS10", *POLICY} - {"CBAPOLICYRATE"}
    assert "Central Bank of Armenia, policy rate page: 1 of 1 series not stored: refused: the page was not read within 3 s" in out
    assert "economy sources: 4 ok, 1 unreachable" in out


def test_a_fault_of_our_own_in_a_page_reader_ends_red_after_everything_is_stored(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def broken(body: bytes) -> list:
        if b"statistic-list" in body:
            raise ZeroDivisionError("words of the page")
        return texts(body)

    texts = M.policy_rate._texts
    monkeypatch.setattr(M.policy_rate, "_texts", broken)
    db = Registry({"DGS10": "fred", **ECONOMY, **POLICY})
    assert run_job(monkeypatch, db)[0] == 1
    assert set(stored(db)) == {"DGS10", *ECONOMY, *POLICY} - {"CBAPOLICYRATE"}
    said = capsys.readouterr()
    assert re.search(r"reader error: Central Bank of Armenia, policy rate page \(ZeroDivisionError at ingest/policy_rate\.py:\d+\)",
                     said.out)
    assert "JOB FAILURE: an unexpected error in Central Bank of Armenia" in said.out
    assert "words of the page" not in said.out + said.err


def test_without_the_migration_nothing_of_the_pages_is_asked(monkeypatch: pytest.MonkeyPatch) -> None:
    _, asked = run_job(monkeypatch, Registry({"DGS10": "fred", **ECONOMY}))
    assert "www.cba.am" not in asked and asked.count("cbu.uz") == 1


@pytest.mark.parametrize("mode", ["--backfill", "--basis-backfill"])
def test_the_backfills_do_not_ask_the_economy_sources(monkeypatch: pytest.MonkeyPatch, mode: str) -> None:
    rows = [(sid, source, False, None) for sid, source in {**ECONOMY, **POLICY}.items()]
    chosen = M.select_series(rows, set(), True, NOW.date()) if mode == "--backfill" else [
        r for r in M.select_series(rows, set(), False, NOW.date()) if r[1] in M.PRICE_SOURCES]
    assert chosen == []
