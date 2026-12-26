"""SPEC-0024 REQ-2402, REQ-2407 (AC-2403, AC-2408); PLAN-0015 T4 and T5: euro-area unemployment from the ECB Data Portal and
the inflation of the United Kingdom and Japan from the IMF, on answers recorded from the real addresses on 2026-12-25
(20:26 UTC; docs/domain/fred.md, "The two figures from outside FRED"), asked from January 2026. The IMF's file is cut in its
dataset description only; every series and value is as answered. The daily run's stand-ins: tests/test_ingest_main.py."""

from __future__ import annotations

import datetime as dt
import time
from collections.abc import Callable
from pathlib import Path

import httpx
import pytest

from ingest import __main__ as M
from ingest import ecb, economy
from ingest.fred import FredParseError, ParsedSeries
from ingest.georgia import GeorgiaParseError
from ingest.job import SourceError, is_reader_error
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


ECB_FAULTS = {
    "no answer in time": "request to data-api.ecb.europa.eu failed: ConnectTimeout",
    "connection refused": "request to data-api.ecb.europa.eu failed: ConnectError",
    "HTTP 500": "data-api.ecb.europa.eu answered HTTP 500",
    "not CSV": "ECB ECBUNEMPEA: the CSV header lacks",
    "not text": "ECB ECBUNEMPEA: the answer is not UTF-8 text",
    "another unit": "ECB ECBUNEMPEA: a row in another unit",
}


def ecb_fails(fault: str) -> Callable[[httpx.Request], httpx.Response]:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host != "data-api.ecb.europa.eu":
            return answers(request)
        if fault == "no answer in time":
            raise httpx.ConnectTimeout("timed out", request=request)
        if fault == "connection refused":
            raise httpx.ConnectError("refused", request=request)
        if fault == "HTTP 500":
            return httpx.Response(500)
        if fault == "not text":
            return httpx.Response(200, content=b"\xff\xfe\xff")
        return httpx.Response(200, text="<html/>" if fault == "not CSV" else ECB_CSV.replace(",PC,0", ",PC,3"))

    return handler


@pytest.mark.parametrize("fault", list(ECB_FAULTS))
def test_an_ecb_data_portal_failure_is_a_note_not_a_red_run(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], fault: str
) -> None:
    """The owner's word of 2026-12-26 (PLAN-0015, deviations): the run ends green, the failure stands in the log as the
    Pension Fund's does and in the run record, what was stored before is untouched and everything else is stored."""
    db = Months(SERIES)
    with monkeypatch.context() as first:
        assert run_job(first, db, answers)[0] == 0
    assert "ECB Data Portal: ok" in capsys.readouterr().out
    before = [o for o in db.obs if o[0] == "ECBUNEMPEA"]
    runs = len(db.runs)

    code = run_job(monkeypatch, db, ecb_fails(fault))[0]
    said = capsys.readouterr()
    assert code == 0, said.out
    assert f"ECB Data Portal: 1 of 1 series failed (a note, not a job failure): {ECB_FAULTS[fault]}" in said.out
    assert f"{len(SERIES)} series, 0 failed" in said.out and "ECBUNEMPEA" not in said.err
    assert [o for o in db.obs if o[0] == "ECBUNEMPEA"] == before and len(before) == 10
    assert [r[1] for r in db.runs[runs:] if r[4] == "failed"] == ["ecbdata"], "its own source: the Radar's 'ecb' status is untouched"
    assert set(stored(db)) == set(SERIES)


def test_an_ecb_data_portal_that_was_never_stored_fails_as_a_note_too(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    db = Months(SERIES)
    assert run_job(monkeypatch, db, ecb_fails("not CSV"))[0] == 0
    assert set(stored(db)) == set(SERIES) - {"ECBUNEMPEA"}
    assert "ECB Data Portal: 1 of 1 series failed (a note, not a job failure)" in capsys.readouterr().out


def test_an_ecb_data_portal_that_hangs_costs_its_deadline_and_no_more(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A soft source may hold the run only a short time, whatever its server does (ADR-0113 decision 2)."""
    monkeypatch.setattr(ecb, "DATA_SECONDS", 0.5)

    def hangs(request: httpx.Request) -> httpx.Response:
        if request.url.host == "data-api.ecb.europa.eu":
            time.sleep(8)
        return answers(request)

    db = Months({"DGS10": "fred", "ECBUNEMPEA": "ecbdata"})
    began = time.monotonic()
    code = run_job(monkeypatch, db, hangs)[0]
    took = time.monotonic() - began
    assert code == 0 and took < 5, f"{took:.1f} s"  # 4.5 seconds beyond the deadline, 3 before the answer (L-019)
    assert "ECB Data Portal: 1 of 1 series failed (a note, not a job failure): ECB Data Portal: no answer within" in capsys.readouterr().out
    assert set(stored(db)) == {"DGS10"}


def test_the_real_deadline_of_the_data_portal_is_short() -> None:
    assert 0 < ecb.DATA_SECONDS <= 25, "no longer than one request of the other soft sources (economy.REQUEST_SECONDS)"
    assert ecb.DATA_SECONDS <= economy.REQUEST_SECONDS


def test_a_failure_of_a_source_that_is_not_soft_still_ends_red(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """With the Data Portal failing in the same run: FRED's failure is not hidden by the note."""
    db = Months(SERIES)
    assert run_job(monkeypatch, db, ecb_fails("HTTP 500"), fred_ok=False)[0] == 1
    said = capsys.readouterr().out
    assert f"{len(SERIES)} series, 1 failed: DGS10" in said and "ECB Data Portal: 1 of 1 series failed" in said


def test_the_ecbs_exchange_rates_are_not_soft() -> None:
    """Only the Data Portal's statistics joined the soft sources; the euro reference rates (`ecb`) still end a run red."""
    assert "ecbdata" in M.SOFT_SOURCES and "ecb" not in M.SOFT_SOURCES and not set(M.FRED_SOURCES) & set(M.SOFT_SOURCES)


def test_a_database_error_on_the_data_portals_series_still_ends_red(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Never the outside source's fault (ADR-0113 decision 1)."""
    db = Months(SERIES, refuses="ECBUNEMPEA")
    assert run_job(monkeypatch, db, answers)[0] == 1
    assert "1 failed: ECBUNEMPEA" in capsys.readouterr().out


def test_a_fault_of_our_own_data_portal_reader_ends_red_with_everything_else_stored(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A soft source excuses the outside server, never our code (review of #240, C1): a bug in the reader would
    otherwise be a quiet note every night. It is named as a reader error, without the answer's text."""
    def broken(text: str, series_id: str) -> None:
        raise ZeroDivisionError("secretword from the answer")

    monkeypatch.setattr(ecb, "parse_data_csv", broken)
    db = Months(SERIES)
    code = run_job(monkeypatch, db, answers)[0]
    said = capsys.readouterr()
    assert code == 1, said.out
    assert "1 failed: ECBUNEMPEA" in said.out and "a note, not a job failure" not in said.out
    assert "secretword" not in said.out + said.err
    assert set(stored(db)) == set(SERIES) - {"ECBUNEMPEA"}
    told = [field for r in db.runs if r[1] == "ecbdata" and r[4] == "failed" for field in r if isinstance(field, str)]
    assert any(is_reader_error(field) for field in told) and not any("secretword" in field for field in told), told


def test_refusals_are_the_kind_the_run_records() -> None:
    assert issubclass(GeorgiaParseError, FredParseError)
