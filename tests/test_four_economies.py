"""PLAN-0014 (deviation of 2026-12-28), D-741: the figures of the United States, the euro area, the United Kingdom and Japan
from outside FRED, on answers recorded from the real addresses on 2026-12-28 (docs/domain/four-large-economies-sources.md);
the Board's file is the trimmed one of tests/fixtures/board. The rows of the migration and the readers fit each other, a
fault in an answer for the four never takes the five countries' figures with it, and nothing is asked for twice."""

from __future__ import annotations

import datetime as dt
import re
import time
from collections.abc import Callable
from pathlib import Path

import httpx
import pytest

from ingest import __main__ as M
from ingest import board, ecb, economy
from ingest.fred import FredParseError, ParsedSeries
from ingest.georgia import GeorgiaParseError
from ingest.job import SourceError
from tests.board_fakes import zip_of
from tests.test_ingest_main import ECONOMY, POLICY, Registry, recorded, run_job, stored

FIXTURES = Path(__file__).parent / "fixtures" / "economy"
SQL = (Path(__file__).parents[1] / "supabase/migrations/20261228210000_four_large_economies_series.sql").read_text(encoding="utf-8")
ROWS = dict(re.findall(r"^  \('([A-Z]+)', '(imf|wbdata|ecbdata|frbdata)', ", SQL, re.M))
RATE_CSV = (FIXTURES / "ecb_deposit_rate.csv").read_text(encoding="utf-8")
FILES = {"CPI": "imf_cpi_usa_ea.xml", "WEO": "imf_weo_four.xml", "GDP": "wb_gdp_four.json", "UEM": "wb_unemp_three.json"}
BODY = {kind: (FIXTURES / name).read_bytes() for kind, name in FILES.items()}
# what was read before the four: a fault in an answer for them may cost none of it
BEFORE = {**ECONOMY, "IMFCPIYOYGBR": "imf", "IMFCPIYOYJPN": "imf", "ECBUNEMPEA": "ecbdata"}
SERIES = {"DGS10": "fred", **BEFORE, **ROWS}
PAIR_XML = (FIXTURES / "imf_cpi_gbr_jpn.xml").read_bytes()
UNEMPLOYMENT_CSV = (FIXTURES / "ecb_unemployment.csv").read_text(encoding="utf-8")


def registry(sources: dict[str, str] = SERIES) -> Registry:
    """The stand-in as production is after the migration of 2026-12-30: DGS10 is read from the Board's file too."""
    db = Registry(sources)
    db.known_sources = {"frbh15"}
    return db


def values(series: ParsedSeries) -> dict[str, str]:
    return {o.date.isoformat(): str(o.value) for o in series.observations}


# ── the rows ────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_migration_only_adds_and_every_row_has_a_reader() -> None:
    code = re.sub(r"--.*", "", SQL).lower()
    assert re.findall(r"^\s*(\w+)", code.replace("(\n", "( "), re.M).count("insert") == 2
    assert not re.search(r"\b(update|delete|drop|alter|create|grant|revoke|truncate)\b", re.sub(r"'[^']*'", "''", code))
    assert len(ROWS) == 19
    for sid, source in ROWS.items():
        if source == "ecbdata":
            assert sid in ecb.DATA_SERIES
        else:
            assert sid == economy.BOARD_FUNDS_RATE or economy._FOUR.match(sid), sid
            assert source in economy.SOURCES


@pytest.mark.parametrize("sid", ["WBUNEMPEMU", "IMFCPIYOYDEU", "XIMFCPIYOYUSA", "WBGDPGROWTHUSAX"])
def test_no_other_id_is_read(sid: str) -> None:
    with httpx.Client(transport=httpx.MockTransport(lambda r: pytest.fail("nothing is asked"))) as client:
        with pytest.raises(SourceError, match="no reader"):
            economy.Economy(client).fetch_for(sid)(dt.date(2026, 1, 1), dt.date(2026, 12, 28))


# ── the readers ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_inflation_of_the_united_states_and_the_harmonised_index_of_the_euro_area() -> None:
    got = economy.parse_imf_cpi(BODY["CPI"], named=economy.CPI_TWO)
    assert set(got) == {"USA", "EMU"}
    assert values(got["USA"])["2026-11-01"] == "3.677011" and values(got["EMU"])["2026-11-01"] == "3.654203"


@pytest.mark.parametrize(("old", "new", "why"), [
    (b'INDEX_TYPE="HICP"', b'INDEX_TYPE="CPI"', "IMF CPI EMU: no values"),
    (b'COUNTRY="USA"', b'COUNTRY="G163"', "IMF CPI USA: no values"),
    (b'YOY_PCH_PA_PT', b'POP_PCH_PA_PT', "no values"),
])
def test_another_index_or_country_is_not_taken_for_the_one_asked(old: bytes, new: bytes, why: str) -> None:
    assert old in BODY["CPI"]
    with pytest.raises(economy.EconomyParseError, match=why):
        economy.parse_imf_cpi(BODY["CPI"].replace(old, new), named=economy.CPI_TWO)


def test_forecasts_are_only_of_years_after_the_latest_actual_one() -> None:
    got = economy.parse_imf_weo(BODY["WEO"], tuple(economy._AT_IMF.values()))
    assert len(got) == 8
    for series in got.values():
        assert [o.date.year for o in series.observations] == [2026, 2027, 2028, 2029, 2030, 2031]


def test_the_world_banks_figures() -> None:
    growth = economy.parse_world_bank(BODY["GDP"], economy.GDP_GROWTH, economy.FOUR)
    jobs = economy.parse_world_bank(BODY["UEM"], economy.UNEMPLOYMENT, economy.UNEMPLOYMENT_OF)
    assert values(growth["EMU"])["2025-01-01"] == "1.228479" and values(growth["JPN"])["2024-01-01"] == "-0.240084"
    assert set(jobs) == {"USA", "GBR", "JPN"} and values(jobs["USA"])["2025-01-01"] == "4.198"
    with pytest.raises(economy.EconomyParseError, match="another country"):
        economy.parse_world_bank(BODY["GDP"], economy.GDP_GROWTH)  # the five do not take the four's answer


def test_the_deposit_rate_is_by_day_and_may_be_below_zero() -> None:
    got = values(ecb.parse_data_csv(RATE_CSV, "ECBDEPOSITRATE"))
    assert len(got) == 28 and got["2026-12-28"] == "2.75" and got["2026-12-01"] == "2.5"
    below = ecb.parse_data_csv(RATE_CSV.replace("2026-12-01,2.5,", "2026-12-01,-0.5,"), "ECBDEPOSITRATE")
    assert values(below)["2026-12-01"] == "-0.5"


@pytest.mark.parametrize(("old", "new"), [
    ("2026-12-01,2.5,", "2026-12,2.5,"), ("2026-12-01,2.5,", "2026-12-32,2.5,"), ("2026-12-01,2.5,", "2026-12-01,27.5,"),
    (",PCPA,0", ",PC,0"), (".DFR.LEV,D", ".MLFR.LEV,D"),
], ids=["a month", "no such day", "out of range", "another unit", "another rate"])
def test_a_changed_answer_about_the_deposit_rate_is_refused(old: str, new: str) -> None:
    assert old in RATE_CSV
    with pytest.raises(GeorgiaParseError):
        ecb.parse_data_csv(RATE_CSV.replace(old, new), "ECBDEPOSITRATE")


# ── in the daily run ────────────────────────────────────────────────────────────────────────────────────────────────
def kind_of(request: httpx.Request) -> str:
    """Which of the new answers a request is for; "" for one of the five countries' or another source."""
    path = request.url.path
    if request.url.host == "api.imf.org" and "USA+G163" in path:
        return "CPI" if "/CPI/" in path else "WEO"
    if request.url.host == "api.worldbank.org" and "/USA;" in path:
        return "GDP" if "NY.GDP" in path else "UEM"
    if request.url.host == "data-api.ecb.europa.eu" and "/FM/" in path:
        return "ECB"
    return "BOARD" if request.url.host == "www.federalreserve.gov" else ""


def answers(request: httpx.Request) -> httpx.Response:
    kind = kind_of(request)
    if kind == "BOARD":
        return httpx.Response(200, stream=httpx.ByteStream(zip_of("H15")))
    if kind == "ECB":
        return httpx.Response(200, text=RATE_CSV)
    if kind:
        return httpx.Response(200, content=BODY[kind])
    if request.url.host == "data-api.ecb.europa.eu":
        return httpx.Response(200, text=UNEMPLOYMENT_CSV)
    return httpx.Response(200, content=PAIR_XML) if "GBR+JPN.CPI" in request.url.path else recorded(request)


def test_every_figure_is_stored_with_one_request_an_answer_and_a_second_run_adds_none(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    kinds: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        kinds.append(kind_of(request))
        return answers(request)

    monkeypatch.setattr("tests.test_ingest_main.NOW", dt.datetime(2026, 12, 28, 22, 30, tzinfo=dt.timezone.utc))
    db = registry()
    code, _ = run_job(monkeypatch, db, handler)
    out = capsys.readouterr().out
    assert code == 0 and "ECB Data Portal: ok" in out and "frbdata" not in out
    got = stored(db)
    assert set(ROWS) <= set(got), sorted(set(ROWS) - set(got))
    assert got["FRBFEDFUNDS"] and got["IMFWEOGDPFEMU"]["2031-01-01"]
    asked = [k for k in kinds if k]
    assert sorted(asked) == sorted([*FILES, "BOARD", "ECB"]), "one request for each answer"
    rows = len(db.obs)
    assert run_job(monkeypatch, db, handler)[0] == 0 and len(db.obs) == rows



@pytest.mark.parametrize("fault", ["no answer in time", "HTTP 500", "garbage", "one missing"])
@pytest.mark.parametrize("kind", list(FILES))
def test_a_fault_in_an_answer_for_the_four_leaves_everything_older_stored(
    monkeypatch: pytest.MonkeyPatch, kind: str, fault: str
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if kind_of(request) != kind:
            return answers(request)
        if fault == "no answer in time":
            raise httpx.ConnectTimeout("timed out", request=request)
        if fault == "HTTP 500":
            return httpx.Response(500)
        return httpx.Response(200, content=b"<html/>" if fault == "garbage" else BODY[kind].replace(b"USA", b"XXX"))

    db = registry()
    assert run_job(monkeypatch, db, handler)[0] == 0, "a soft source: a note, not a red run"
    assert set(BEFORE) <= set(stored(db)), sorted(set(BEFORE) - set(stored(db)))


def board_fault(fault: str) -> Callable[[httpx.Request], httpx.Response]:
    def handler(request: httpx.Request) -> httpx.Response:
        if kind_of(request) != "BOARD":
            return answers(request)
        if fault == "no answer in time":
            raise httpx.ConnectTimeout("timed out", request=request)
        return httpx.Response(503) if fault == "HTTP 503" else httpx.Response(200, stream=httpx.ByteStream(b"<html/>"))

    return handler


@pytest.mark.parametrize("fault", ["no answer in time", "HTTP 503", "garbage"])
def test_a_fault_at_the_board_costs_its_two_series_only_and_ends_the_run_red(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], fault: str
) -> None:
    db = registry()
    assert run_job(monkeypatch, db, board_fault(fault))[0] == 1, "the 10-year yield: the backup run asks again"
    log = capsys.readouterr()
    assert "Federal Reserve Board data: 1 of 1 series not stored: Board H15:" in log.out, "the funds rate is a note"
    assert "1 failed: DGS10" in log.out and "DGS10 error: Board H15:" in log.err
    assert set(SERIES) - set(stored(db)) == {"FRBFEDFUNDS", "DGS10"}


def test_before_the_migration_a_fault_at_the_board_is_a_note(monkeypatch: pytest.MonkeyPatch) -> None:
    db = Registry(SERIES)
    assert run_job(monkeypatch, db, board_fault("HTTP 503"))[0] == 0
    assert set(SERIES) - set(stored(db)) == {"FRBFEDFUNDS"}, "the 10-year yield is still FRED's"


def test_the_board_holds_the_run_a_short_time_only(monkeypatch: pytest.MonkeyPatch) -> None:
    assert economy.BOARD_SECONDS <= 60
    monkeypatch.setattr(economy, "BOARD_SECONDS", 0.2)
    monkeypatch.setattr(board, "fetch_zip", lambda *_: time.sleep(3))
    with httpx.Client() as client, pytest.raises(SourceError, match="Board H15: no answer within"):
        economy.Economy(client).fetch_for("FRBFEDFUNDS")(dt.date(2026, 1, 1), dt.date(2026, 12, 28))


def test_a_deposit_rate_that_hangs_leaves_the_euro_areas_unemployment_stored(monkeypatch: pytest.MonkeyPatch) -> None:
    """The Data Portal's series share one deadline: the older one is asked first."""
    monkeypatch.setattr(ecb, "DATA_SECONDS", 0.5)

    def hangs(request: httpx.Request) -> httpx.Response:
        if kind_of(request) == "ECB":
            time.sleep(3)
        return answers(request)

    db = registry()
    assert run_job(monkeypatch, db, hangs)[0] == 0
    assert "ECBUNEMPEA" in stored(db) and "ECBDEPOSITRATE" not in stored(db)


def test_the_new_figures_are_asked_after_everything_older(monkeypatch: pytest.MonkeyPatch) -> None:
    order: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        order.append(kind_of(request))
        return answers(request)

    assert run_job(monkeypatch, registry({**SERIES, **POLICY}), handler)[0] == 0
    new = [n for n, kind in enumerate(order) if kind]
    assert order[0] == "BOARD", "the 10-year yield first: the digest and the weekly letter read it"
    assert len(new) == 6 and new[1:] == list(range(len(order) - 5, len(order))), order
    assert set(M.SOFT_SOURCES) >= {"imf", "wbdata", "ecbdata", "frbdata"}


def test_the_refusals_are_of_the_kind_the_run_records() -> None:
    assert issubclass(board.BoardParseError, FredParseError) and issubclass(economy.EconomyParseError, FredParseError)
