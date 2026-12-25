"""SPEC-0024 REQ-2402, REQ-2407 (AC-2403, AC-2408); PLAN-0015 T4 and T5: euro-area unemployment from the ECB Data Portal and
the inflation of the United Kingdom and Japan from the IMF, on answers recorded from the real addresses on 2026-12-25
(20:26 UTC; docs/domain/fred.md, "The two figures from outside FRED"), asked from January 2026. The IMF's file is cut in its
dataset description only; every series and value is as answered. The daily run's stand-ins: tests/test_ingest_main.py."""

from __future__ import annotations

import datetime as dt
from pathlib import Path

import httpx
import pytest

from ingest import __main__ as M
from ingest import ecb, economy
from ingest.fred import FredParseError, ParsedSeries
from ingest.georgia import GeorgiaParseError
from ingest.job import SourceError
from tests.test_basis_backfill import Result
from tests.test_ingest_main import ECONOMY, NOW, Registry, recorded, run_job, stored

FIXTURES = Path(__file__).parent / "fixtures" / "economy"
ECB_CSV = (FIXTURES / "ecb_unemployment.csv").read_text(encoding="utf-8")
PAIR_XML = (FIXTURES / "imf_cpi_gbr_jpn.xml").read_bytes()
PAIR = {"IMFCPIYOYGBR": "imf", "IMFCPIYOYJPN": "imf"}
SERIES = {"DGS10": "fred", "ECBUNEMPEA": "ecbdata", **ECONOMY, **PAIR}


class Months(Registry):
    """The stand-in registry with the ECB's row as monthly, as the migration has it: a later run looks 400 days back."""

    def execute(self, sql: str, params: tuple = ()) -> Result:
        if "select source_id, frequency from core.series" in sql and params[0] == "ECBUNEMPEA":
            return Result([("ecbdata", "Monthly")])
        return super().execute(sql, params)


def values(series: ParsedSeries) -> dict[str, str]:
    return {o.date.isoformat(): str(o.value) for o in series.observations}


# ── the readers ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_ecb_unemployment_is_dated_the_first_of_the_month() -> None:
    got = values(ecb.parse_data_csv(ECB_CSV, "ECBUNEMPEA"))
    assert len(got) == 10 and got["2026-01-01"] == "6.3" and list(got.items())[-1] == ("2026-10-01", "6.6")


def test_a_month_without_a_value_is_skipped_never_stored_as_zero() -> None:
    got = values(ecb.parse_data_csv(ECB_CSV.replace("2026-10,6.6,", "2026-10,,"), "ECBUNEMPEA"))
    assert list(got)[-1] == "2026-09-01" and len(got) == 9


@pytest.mark.parametrize(("old", "new"), [
    ("LFSI.M.U2.S.UNEHRT.TOTAL0.15_74.T,M,U2,S,UNEHRT,TOTAL0,15_74,T,2026-10", "LFSI.M.DE.S.UNEHRT.TOTAL0.15_74.T,M,DE,S,UNEHRT,TOTAL0,15_74,T,2026-10"),
    ("2026-10,6.6,", "2026-10,n/a,"),
    ("2026-10,6.6,", "2026-10,NaN,"),
    ("2026-10,6.6,", "2026-10,-0.1,"),
    ("2026-10,6.6,", "2026-10,100.1,"),
    ("2026-10,6.6,", "2026-Q4,6.6,"),
    ("2026-10,6.6,", "2026-13,6.6,"),
    ("2026-10,6.6,", "2026-09,6.6,"),  # a month twice, with another value
    ("OBS_VALUE", "VALUE"),
    (",PC,0", ",PURE_NUMB,0"),
    (",PC,0", ",PC,3"),
    (",PC,0", ",,"),
    (",UNIT,UNIT_MULT", ",X,Y"),
], ids=["another area", "not a number", "NaN", "negative", "over 100", "a quarter", "month 13", "a month twice", "no value column",
        "another unit", "thousands", "no unit", "no unit columns"])
def test_a_changed_ecb_answer_is_refused(old: str, new: str) -> None:
    assert old in ECB_CSV, "the case changes something"
    with pytest.raises(GeorgiaParseError) as refused:
        ecb.parse_data_csv(ECB_CSV.replace(old, new), "ECBUNEMPEA")
    assert "n/a" not in str(refused.value), "the public log does not quote the answer"


@pytest.mark.parametrize("garbage", ["", "<html><body>Service unavailable</body></html>", "{}", ECB_CSV.splitlines()[0],
                                     ECB_CSV.replace("2026-10,6.6,", "2026-10\r,6.6,")])  # the CSV reader itself refuses
def test_garbage_is_refused(garbage: str) -> None:
    with pytest.raises(GeorgiaParseError):
        ecb.parse_data_csv(garbage, "ECBUNEMPEA")
    with pytest.raises(economy.EconomyParseError):
        economy.parse_imf_cpi(garbage.encode(), economy.CPI_PAIR)


def test_the_ecb_is_asked_for_the_months_of_the_window() -> None:
    asked: list[httpx.URL] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url)
        return httpx.Response(200, text=ECB_CSV)

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        ecb.fetch_data(client, "ECBUNEMPEA")(dt.date(2015, 11, 26), dt.date(2026, 12, 26))
    assert asked[0].host == "data-api.ecb.europa.eu"
    assert asked[0].path == "/service/data/LFSI/M.U2.S.UNEHRT.TOTAL0.15_74.T"
    assert dict(asked[0].params) == {"startPeriod": "2015-11", "endPeriod": "2026-12", "format": "csvdata"}


def test_a_data_portal_row_without_a_reader_fails_inside_its_own_run() -> None:
    fetch = ecb.fetch_data(None, "ECBNEW")  # type: ignore[arg-type]  # making it raises nothing
    with pytest.raises(SourceError, match="no reader"):
        fetch(dt.date(2026, 1, 1), dt.date(2026, 12, 26))


def test_the_exchange_rate_reader_does_not_take_the_new_series() -> None:
    """So a backfill run, which picks exchange rates by their id, never asks for it."""
    assert ecb.SERIES_ID.match("ECBUNEMPEA") is None
    assert M.select_series([("ECBUNEMPEA", "ecbdata", False, None)], set(), True, NOW.date()) == []


def test_imf_inflation_of_the_two_countries() -> None:
    got = economy.parse_imf_cpi(PAIR_XML, economy.CPI_PAIR)
    assert set(got) == {"GBR", "JPN"}
    assert values(got["GBR"])["2026-11-01"] == "3.586801" and values(got["JPN"])["2026-11-01"] == "2.650177"
    assert len(got["GBR"].observations) == len(got["JPN"].observations) == 11
    with pytest.raises(economy.EconomyParseError, match="IMF CPI JPN: no values"):
        economy.parse_imf_cpi(PAIR_XML.replace(b'COUNTRY="JPN"', b'COUNTRY="XXX"'), economy.CPI_PAIR)


# ── in the daily run ────────────────────────────────────────────────────────────────────────────────────────────────
def is_pair(request: httpx.Request) -> bool:
    return request.url.host == "api.imf.org" and "GBR+JPN" in request.url.path


def answers(request: httpx.Request) -> httpx.Response:
    if request.url.host == "data-api.ecb.europa.eu":
        return httpx.Response(200, text=ECB_CSV)
    return httpx.Response(200, content=PAIR_XML) if is_pair(request) else recorded(request)


def test_the_figures_are_stored_and_a_second_run_adds_none(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    db = Months(SERIES)
    code, asked = run_job(monkeypatch, db, answers)
    assert code == 0 and "economy sources: 6 ok, 0 unreachable" in capsys.readouterr().out
    got = stored(db)
    assert set(got) == set(SERIES)
    assert got["ECBUNEMPEA"]["2026-10-01"] == "6.6" and got["IMFCPIYOYJPN"]["2026-11-01"] == "2.650177"
    assert asked.count("data-api.ecb.europa.eu") == 1
    assert asked.count("api.imf.org") == 3, "the pair has one request of its own, beside the five countries' two"
    rows = len(db.obs)
    assert run_job(monkeypatch, db, answers)[0] == 0 and len(db.obs) == rows


def test_a_revised_value_is_a_new_row_beside_the_old_one(monkeypatch: pytest.MonkeyPatch) -> None:
    db = Months(SERIES)
    with monkeypatch.context() as first:  # its stand-ins are taken back: the second run gets the revised answers
        assert run_job(first, db, answers)[0] == 0
    rows = len(db.obs)

    def revised(request: httpx.Request) -> httpx.Response:
        if request.url.host == "data-api.ecb.europa.eu":
            return httpx.Response(200, text=ECB_CSV.replace("2026-10,6.6,", "2026-10,6.5,"))
        if is_pair(request):
            return httpx.Response(200, content=PAIR_XML.replace(b'"3.586800573888092"', b'"3.6"'))
        return answers(request)

    assert run_job(monkeypatch, db, revised)[0] == 0
    new = [(sid, day.isoformat(), str(value)) for sid, day, value, *_ in db.obs[rows:]]
    assert sorted(new) == [("ECBUNEMPEA", "2026-10-01", "6.5"), ("IMFCPIYOYGBR", "2026-11-01", "3.6")]
    assert [str(o[2]) for o in db.obs if o[0] == "ECBUNEMPEA" and o[1] == dt.date(2026, 10, 1)] == ["6.6", "6.5"]


@pytest.mark.parametrize("fault", ["no answer in time", "connection refused", "HTTP 500", "garbage", "one country missing"])
def test_a_fault_in_the_pairs_answer_leaves_the_five_countries_stored(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], fault: str
) -> None:
    """A host that could not be connected to is not asked again in the run: so the pair is asked after everything the five
    countries need from the IMF."""
    def handler(request: httpx.Request) -> httpx.Response:
        if not is_pair(request):
            return answers(request)
        if fault == "no answer in time":
            raise httpx.ConnectTimeout("timed out", request=request)
        if fault == "connection refused":
            raise httpx.ConnectError("refused", request=request)
        if fault == "HTTP 500":
            return httpx.Response(500)
        return httpx.Response(200, content=b"<html/>" if fault == "garbage" else PAIR_XML.replace(b'COUNTRY="JPN"', b'COUNTRY="XXX"'))

    db = Months(SERIES)
    assert run_job(monkeypatch, db, handler)[0] == 0, "the IMF is a soft source: a note, not a red run"
    assert set(stored(db)) == set(SERIES) - set(PAIR)
    assert "International Monetary Fund: 2 of 17 series not stored" in capsys.readouterr().out


def test_a_fault_in_the_five_countries_answer_leaves_the_pair_stored(monkeypatch: pytest.MonkeyPatch) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        five = request.url.host == "api.imf.org" and "/CPI/" in request.url.path and not is_pair(request)
        return httpx.Response(200, content=b"<html/>") if five else answers(request)

    db = Months(SERIES)
    assert run_job(monkeypatch, db, handler)[0] == 0
    assert set(PAIR) <= set(stored(db)) and "IMFCPIYOYKAZ" not in stored(db)


def test_an_ecb_failure_stores_nothing_of_it_and_everything_else(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Like the ECB's exchange rates and FRED, a failure makes the run red; the other series are stored all the same."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<html/>") if request.url.host == "data-api.ecb.europa.eu" else answers(request)

    db = Months(SERIES)
    assert run_job(monkeypatch, db, handler)[0] == 1
    assert set(stored(db)) == set(SERIES) - {"ECBUNEMPEA"}
    assert [r[1] for r in db.runs if r[4] == "failed"] == ["ecbdata"], "its own source: the Radar's 'ecb' status is untouched"
    assert "1 failed: ECBUNEMPEA" in capsys.readouterr().out


def test_refusals_are_the_kind_the_run_records() -> None:
    assert issubclass(GeorgiaParseError, FredParseError)
