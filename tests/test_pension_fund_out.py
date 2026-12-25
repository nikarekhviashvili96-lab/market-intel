"""The Pension Fund of Georgia in the daily job. Out on 2026-12-25 (D-096) and back the same day (D-133), on the owner's
conditions: "a failure of this one source must not turn the run red, must not send an email, and must cost at most a few
seconds. It must still be written in the run's log." And: "A failure of any other source still turns the run red."
GitHub emails about a red run only, so exit 0 is also "no email". The whole of `main` runs here with stand-ins for the
database (tests/test_basis_backfill.py) and for the network."""

from __future__ import annotations

import datetime as dt
import json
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

PFG = ("PFGNAV", "PFGUNITCONS", "PFGUNITBAL", "PFGUNITDYN", "PFGPARTICIPANTS", "PFGBENEFICIARIES", "PFGPAIDOUT")
TODAY = dt.datetime.now(dt.timezone.utc).date()
FIXTURES = Path(__file__).parent / "fixtures" / "georgia"


class Registry(Database):
    """The registry of several sources: the seven Pension Fund rows are in it, as in the live database."""

    def __init__(self, sources: dict[str, str], refuses: str = "") -> None:
        super().__init__([], set())
        self.sources, self.refuses = {**sources, **dict.fromkeys(PFG, "pfg")}, refuses

    def executemany(self, sql: str, rows: list[tuple]) -> None:
        if self.refuses and any(r[0] == self.refuses for r in rows):
            raise psycopg.errors.InsufficientPrivilege("permission denied")
        super().executemany(sql, rows)

    def execute(self, sql: str, params: tuple = ()) -> Result:
        if "s.owner_only," in sql:
            assert "where s.source_id = any(%s)" in sql, sql  # the job asks for named sources only
            return Result([(sid, src, False, None) for sid, src in sorted(self.sources.items()) if src in params[0]])
        if "select source_id, frequency from core.series" in sql:
            return Result([(self.sources[params[0]], "Daily")])
        return super().execute(sql, params)


def cannot_connect(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectTimeout("timed out", request=request)  # as from GitHub since 2026-12-18


def run_job(
    monkeypatch: pytest.MonkeyPatch,
    sources: dict[str, str],
    fred_ok: bool = True,
    fund: Callable[[httpx.Request], httpx.Response] = cannot_connect,
    refuses: str = "",
) -> tuple[int, list[str], Registry]:
    """The daily prices run (`--no-feeds`): its exit code, the hosts it asked and the database afterwards. `fund`
    answers for pensions.ge; any other host says 500."""
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.host)
        return fund(request) if request.url.host.endswith("pensions.ge") else httpx.Response(500)

    def fred(client: Any, key: str, series_id: str) -> Any:
        def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
            if not fred_ok:
                raise M.SourceError("FRED answered HTTP 500")
            return ParsedSeries((Observation(TODAY - dt.timedelta(days=1), Decimal("4.1")),), ())

        return fetch

    db, real_client = Registry(sources, refuses), httpx.Client
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.setenv("FRED_API_KEY", "stand-in")
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: db)
    monkeypatch.setattr(M.httpx, "Client", lambda *a, **k: real_client(transport=httpx.MockTransport(answer)))
    monkeypatch.setattr(M, "fred_fetch", fred)
    monkeypatch.setattr(M.prices, "fill_profiles", lambda *a, **k: (0, 0))
    monkeypatch.setattr(M.cot, "run", lambda *a, **k: ("success", 0, None))
    return M.main(["--no-feeds"]), asked, db


def assert_noted(code: int, db: Registry, said: str) -> None:
    """Green, in the log, recorded — and the other source's value stored."""
    assert code == 0, said
    assert "Pension Fund of Georgia: 7 of 7 series failed (a note, not a job failure)" in said
    assert "8 series, 0 failed" in said
    assert [r[1] for r in db.runs if r[4] == "failed"] == ["pfg"] * 7
    assert {r[0] for r in db.obs} == {"DGS10"}


def test_a_fund_that_cannot_be_reached_is_a_note_and_is_asked_once(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    code, asked, db = run_job(monkeypatch, {"DGS10": "fred"})
    said = capsys.readouterr()
    assert_noted(code, db, said.out)
    assert "ConnectTimeout" in said.out
    assert len([host for host in asked if "pensions.ge" in host]) == 1


def test_a_fund_that_hangs_costs_the_total_deadline_and_no_more(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The deadline is for all seven series together, whatever the fund does — not a timeout per read."""
    monkeypatch.setattr(M.georgia, "PFG_SECONDS", 0.5)

    def hangs(request: httpx.Request) -> httpx.Response:
        time.sleep(4)
        return httpx.Response(200, json=[])

    began = time.monotonic()
    code, _, db = run_job(monkeypatch, {"DGS10": "fred"}, fund=hangs)
    took = time.monotonic() - began
    assert_noted(code, db, capsys.readouterr().out)
    assert took < 2, f"{took:.1f} s"


def test_slow_failures_share_one_deadline(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(M.georgia, "PFG_SECONDS", 5.0)  # two seconds to spare for the second request's start (L-019)

    def slow(request: httpx.Request) -> httpx.Response:
        time.sleep(3)
        return httpx.Response(500)

    code, asked, db = run_job(monkeypatch, {"DGS10": "fred"}, fund=slow)
    assert_noted(code, db, capsys.readouterr().out)
    assert len([host for host in asked if "pensions.ge" in host]) == 2, "3 s each: the third is not asked"


def test_the_real_deadline_is_a_few_seconds() -> None:
    assert 0 < M.georgia.PFG_SECONDS <= 6


def test_a_changed_answer_is_a_note_too(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    code, _, db = run_job(monkeypatch, {"DGS10": "fred"}, fund=lambda r: httpx.Response(200, json={"other": 1}))
    assert_noted(code, db, capsys.readouterr().out)


def test_no_word_of_the_answer_is_in_the_log(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    """The run's log is public: a refusal says which field was wrong, never what stood in it (security review, S5)."""
    word = "QUOTEDWORD"

    def answers(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if "nav-asset-value-portfolios" in path:
            asked = json.loads(request.content)["portfolioIds"][0]
            row = {"navDate": "2026-12-01T00:00:00Z", "closingUnitPrice": word if asked % 2 else "987654321"}
            return httpx.Response(200, json=[{"portfolioId": asked, "netAssetValue": [row]}])
        if "navs" in path:
            return httpx.Response(200, json=[{"date": word, "nav": "1"}])
        return httpx.Response(200, json={"result": [{"slug": "statistics", "date": word}]})

    code, _, db = run_job(monkeypatch, {"DGS10": "fred"}, fund=answers)
    said = capsys.readouterr()
    assert_noted(code, db, said.out)
    assert "unit price" in said.out and "net assets" in said.out and "news list" in said.out, "which field is named"
    text = said.out + said.err + " ".join(str(r) for r in db.runs)
    assert word not in text and word[:8] not in text and "987654321" not in text


def test_a_fund_that_answers_is_stored(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    """Its daily figures from the recorded answers; the news list fails here, and only those three series with it."""

    def fund(request: httpx.Request) -> httpx.Response:
        for part, name in (("asset-value-portfolios", "pfg_portfolios.json"), ("navs", "pfg_navs.json")):
            if part in request.url.path:
                return httpx.Response(200, json=json.loads((FIXTURES / name).read_text(encoding="utf-8")))
        return httpx.Response(500)

    code, _, db = run_job(monkeypatch, {"DGS10": "fred"}, fund=fund)
    assert code == 0
    assert "Pension Fund of Georgia: 3 of 7 series failed (a note, not a job failure)" in capsys.readouterr().out
    assert {r[0] for r in db.obs} == {"DGS10", "PFGNAV", "PFGUNITCONS", "PFGUNITBAL", "PFGUNITDYN"}


def test_a_database_error_on_a_fund_series_is_not_the_funds_fault(monkeypatch: pytest.MonkeyPatch) -> None:
    navs = json.loads((FIXTURES / "pfg_navs.json").read_text(encoding="utf-8"))
    code, _, _ = run_job(monkeypatch, {"DGS10": "fred"}, fund=lambda r: httpx.Response(200, json=navs), refuses="PFGNAV")
    assert code == 1


@pytest.mark.parametrize(
    ("sources", "fred_ok", "failed"),
    [
        ({"DGS10": "fred", "NBGPOLICYRATE": "nbg"}, True, "NBGPOLICYRATE"),
        ({"DGS10": "fred", "GEOSTATCPIYOY": "geostat"}, True, "GEOSTATCPIYOY"),
        ({"DGS10": "fred"}, False, "DGS10"),
    ],
)
def test_a_failure_of_any_other_source_still_makes_the_job_exit_1(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], sources: dict[str, str], fred_ok: bool, failed: str
) -> None:
    code, _, _ = run_job(monkeypatch, sources, fred_ok)
    assert code == 1
    assert f"{len(sources) + len(PFG)} series, 1 failed: {failed}\n" in capsys.readouterr().out
