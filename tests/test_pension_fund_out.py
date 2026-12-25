"""D-096, the owner's decision of 2026-12-25: the Pension Fund of Georgia is taken out. The daily job never asks its
site, though its rows stay in the registry; every other failure still makes the job exit 1. The whole of `main` runs
here with stand-ins for the database (tests/test_basis_backfill.py) and for the network."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Any

import httpx
import pytest

from ingest import __main__ as M
from ingest.fred import Observation, ParsedSeries
from tests.test_basis_backfill import Database, Result

PFG = ("PFGNAV", "PFGUNITCONS", "PFGUNITBAL", "PFGUNITDYN", "PFGPARTICIPANTS", "PFGBENEFICIARIES", "PFGPAIDOUT")
TODAY = dt.datetime.now(dt.timezone.utc).date()


class Registry(Database):
    """The registry of several sources: the seven Pension Fund rows are in it, as in the live database."""

    def __init__(self, sources: dict[str, str]) -> None:
        super().__init__([], set())
        self.sources = {**sources, **dict.fromkeys(PFG, "pfg")}

    def execute(self, sql: str, params: tuple = ()) -> Result:
        if "s.owner_only," in sql:
            assert "where s.source_id = any(%s)" in sql, sql  # the job asks for named sources only
            return Result([(sid, src, False, None) for sid, src in sorted(self.sources.items()) if src in params[0]])
        if "select source_id, frequency from core.series" in sql:
            return Result([(self.sources[params[0]], "Daily")])
        return super().execute(sql, params)


def run_job(monkeypatch: pytest.MonkeyPatch, sources: dict[str, str], fred_ok: bool = True) -> tuple[int, list[str], Registry]:
    """The daily prices run (`--no-feeds`): its exit code, the hosts it asked and the database afterwards. Every
    outside request fails: pensions.ge cannot be reached (as from GitHub since 2026-12-18), any other host says 500."""
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.host)
        if request.url.host.endswith("pensions.ge"):
            raise httpx.ConnectTimeout("timed out", request=request)
        return httpx.Response(500)

    def fred(client: Any, key: str, series_id: str) -> Any:
        def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
            if not fred_ok:
                raise M.SourceError("FRED answered HTTP 500")
            return ParsedSeries((Observation(TODAY - dt.timedelta(days=1), Decimal("4.1")),), ())

        return fetch

    db, real_client = Registry(sources), httpx.Client
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.setenv("FRED_API_KEY", "stand-in")
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: db)
    monkeypatch.setattr(M.httpx, "Client", lambda *a, **k: real_client(transport=httpx.MockTransport(answer)))
    monkeypatch.setattr(M, "fred_fetch", fred)
    monkeypatch.setattr(M.prices, "fill_profiles", lambda *a, **k: (0, 0))
    monkeypatch.setattr(M.cot, "run", lambda *a, **k: ("success", 0, None))
    return M.main(["--no-feeds"]), asked, db


def test_the_pension_fund_is_never_asked_and_cannot_turn_the_run_red(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    code, asked, db = run_job(monkeypatch, {"DGS10": "fred"})
    assert [host for host in asked if "pensions.ge" in host] == [], "no request to the Pension Fund's servers"
    assert code == 0, capsys.readouterr()
    out = capsys.readouterr()
    assert "PFG" not in out.out + out.err
    assert [r[1] for r in db.runs] == ["fred"], "and no run is recorded for it"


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
    code, asked, _ = run_job(monkeypatch, sources, fred_ok)
    assert code == 1
    assert f"{len(sources)} series, 1 failed: {failed}" in capsys.readouterr().out
    assert not any("pensions.ge" in host for host in asked)


def test_no_series_id_leads_to_the_unhooked_reader() -> None:
    with httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(500))) as client:
        for series_id in PFG:
            with pytest.raises(KeyError):
                M.georgia.fetch_for(client, series_id)
