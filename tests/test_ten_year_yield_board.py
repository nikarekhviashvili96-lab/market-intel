"""D-703 for one series (the owner's word of 2026-12-30): DGS10 is read from the Federal Reserve Board's release H.15 and no
longer from FRED, under the same id and beside the history FRED gave. The Board's file is the trimmed real one of
tests/fixtures/board with the 10-year rows of the days below in place of its own; the daily run's stand-ins:
tests/test_ingest_main.py. That a viewer still reads the series: tests/db/test_ten_year_yield_source.py."""

from __future__ import annotations

import datetime as dt
import io
import json
import re
from collections.abc import Callable
from decimal import Decimal
from pathlib import Path

import httpx
import pytest

from ingest import __main__ as M
from ingest import board, economy
from ingest.fred import parse_observations
from tests.board_fakes import xml_text, zip_of
from tests.test_four_economies import answers, kind_of
from tests.test_ingest_main import Registry, run_job, stored

SQL = (Path(__file__).parents[1] / "supabase/migrations/20261230120000_ten_year_yield_board_source.sql").read_text(encoding="utf-8")
FRED_FILE = Path(__file__).parent / "fixtures" / "fred_dgs10.json"
SERIES = {"DGS10": "fred", "DGS2": "fred", "FRBFEDFUNDS": "frbdata", "NBKKZTUSD": "nbk"}
# the Board's rows of the week of Christmas 2026; "ND" is its mark for a day without a value
WEEK = {"2026-12-22": "5.02", "2026-12-23": "5.03", "2026-12-24": "5.04", "2026-12-25": "ND"}
FROM_FRED = {"2016-12-28": "2.55", "2026-12-21": "5.02", "2026-12-22": "5.02"}
Handler = Callable[[httpx.Request], httpx.Response]


def file_with(rows: dict[str, str], change: Callable[[str], str] = lambda text: text) -> str:
    """The Board's file whose 10-year series holds `rows`; `change` is applied to that series alone."""
    text = xml_text("H15")
    head = text.index('SERIES_NAME="RIFLGFCY10_N.B"')
    start, first, end = text.rindex("<kf:Series", 0, head), text.index("<frb:Obs", head), text.index("</kf:Series>", head)
    obs = "".join(
        f'<frb:Obs OBS_STATUS="{"ND" if value == "ND" else "A"}" OBS_VALUE="{"-9999" if value == "ND" else value}"'
        f' TIME_PERIOD="{day}" />' for day, value in rows.items())
    return text[:start] + change(text[start:first] + obs) + text[end:]


def board_gives(text: str) -> Handler:
    def handler(request: httpx.Request) -> httpx.Response:
        if kind_of(request) == "BOARD":
            return httpx.Response(200, stream=httpx.ByteStream(zip_of("H15", text)))
        return answers(request)

    return handler


def registry() -> Registry:
    """The daily run's stand-in after the migration, holding what FRED gave before."""
    db = Registry(SERIES)
    db.known_sources = {"frbh15"}
    old = dt.datetime(2026, 12, 23, 22, 31, tzinfo=dt.timezone.utc)
    db.obs.extend(("DGS10", dt.date.fromisoformat(day), Decimal(value), old, "fred", None) for day, value in FROM_FRED.items())
    return db


def ten_year(db: Registry) -> list[tuple[str, str, str]]:
    return [(row[1].isoformat(), str(row[2]), row[4]) for row in db.obs if row[0] == "DGS10"]


HISTORY = [(day, value, "fred") for day, value in FROM_FRED.items()]


def board_record(db: Registry) -> tuple:
    """The last run record of the Board's 10-year source: (result, rows added, error)."""
    return [(r[4], r[5], r[6]) for r in db.runs if r[1] == "frbh15"][-1]


# ── the switch ────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_only_this_one_series_moves() -> None:
    assert M.READ_FROM == {"DGS10": "frbh15"}
    assert "frbh15" in M.SOFT_SOURCES and "frbh15" not in M.FRED_SOURCES


def test_the_migration_adds_one_source_and_changes_nothing() -> None:
    code = re.sub(r"'(?:[^']|'')*'", "''", re.sub(r"--.*", "", SQL)).lower()
    assert [" ".join(s.split()[:3]) for s in code.split(";") if s.strip()] == ["insert into core.sources"]
    assert not re.search(r"\b(update|delete|drop|alter|create|grant|revoke|truncate|conflict)\b", code)
    assert re.findall(r"^  \('([a-z0-9]+)'", SQL, re.M) == ["frbh15"]


def test_a_new_value_stands_beside_freds_history_without_a_jump(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    fred_asked: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "api.stlouisfed.org":
            fred_asked.append(request.url.params["series_id"])
            return httpx.Response(200, json={"observations": [{"date": "2026-12-24", "value": "4.40"}]})
        return board_gives(file_with(WEEK))(request)

    db = registry()
    code, asked = run_job(monkeypatch, db, handler, real_fred=True)
    out = capsys.readouterr().out
    assert code == 0 and "DGS10: success, window 2026-11-25 .. 2026-12-25, rows added 2" in out, "the window it had at FRED"
    assert fred_asked == ["DGS2"], "FRED is not asked for the 10-year yield; every other series stays as it is"
    assert ten_year(db) == [*HISTORY, ("2026-12-23", "5.03", "frbh15"), ("2026-12-24", "5.04", "frbh15")]
    assert board_record(db) == ("success", 2, None)
    assert asked.count("www.federalreserve.gov") == 1 and "FRBFEDFUNDS" in stored(db), "one request serves both series"
    rows = len(db.obs)
    assert run_job(monkeypatch, db, handler, real_fred=True)[0] == 0 and len(db.obs) == rows, "a second run adds none"


def test_a_holiday_gets_no_row(monkeypatch: pytest.MonkeyPatch) -> None:
    db = registry()
    run_job(monkeypatch, db, board_gives(file_with(WEEK)))
    days = stored(db)["DGS10"]
    assert "2026-12-24" in days and "2026-12-25" not in days and "-9999" not in days.values()


def test_a_revised_value_is_a_new_row_and_the_old_one_stays(monkeypatch: pytest.MonkeyPatch) -> None:
    db = registry()
    run_job(monkeypatch, db, board_gives(file_with({**WEEK, "2026-12-22": "5.01"})))
    assert [r for r in ten_year(db) if r[0] == "2026-12-22"] == [("2026-12-22", "5.02", "fred"), ("2026-12-22", "5.01", "frbh15")]


def test_a_day_after_today_is_never_stored(monkeypatch: pytest.MonkeyPatch) -> None:
    db = registry()
    run_job(monkeypatch, db, board_gives(file_with({**WEEK, "2026-12-29": "5.04"})))
    assert max(stored(db)["DGS10"]) == "2026-12-24"


# ── a failure ends the run red, so the backup run asks again; what is stored stays ────────────────────────────────────
@pytest.mark.parametrize(("change", "why"), [
    (lambda s: s.replace("Percent:_Per_Year", "Index"), "another unit"),
    (lambda s: s.replace("RIFLGFCY10_N.B", "RIFLGFCY10_N.C"), "lacks the series of DGS10"),
    (lambda s: s.replace("2026-12-24", "24.12.2026"), "without a valid date"),
    (lambda s: s.replace("2026-12-24", "2026-12-21"), "out-of-order date"),
    (lambda s: s.replace('"5.04"', '"five"'), "not a number"),
], ids=["unit", "series gone", "another date form", "wrong date", "no number"])
def test_a_changed_layout_stores_nothing(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str],
                                         change: Callable[[str], str], why: str) -> None:
    db = registry()
    assert run_job(monkeypatch, db, board_gives(file_with(WEEK, change)))[0] == 1, "red, as it was at FRED"
    assert ten_year(db) == HISTORY
    result, added, error = board_record(db)
    assert (result, added) == ("failed", 0) and why in error
    out = capsys.readouterr().out
    assert "1 failed: DGS10" in out and "economy sources: 2 ok, 0 unreachable" in out, "never counted among the good ones"
    assert {"DGS2", "NBKKZTUSD", "FRBFEDFUNDS"} <= stored(db).keys(), "nothing else is lost"


@pytest.mark.parametrize("code", ["RIFLGFCY07_N.B", "RIFSPFF_N.D"], ids=["a maturity nobody reads here", "the funds rate"])
@pytest.mark.parametrize("what", ["gone", "another unit"])
def test_a_fault_in_another_series_of_the_file_costs_the_yield_nothing(monkeypatch: pytest.MonkeyPatch, code: str, what: str) -> None:
    text = file_with(WEEK)
    at = text.index(f'SERIES_NAME="{code}"')
    old, new = (code, "OTHER") if what == "gone" else ("Percent:_Per_Year", "Index")
    text = text[:at] + text[at:].replace(old, new, 1)
    with pytest.raises(board.BoardParseError):
        board.parse_zip(zip_of("H15", text), "H15")  # the whole release is still refused
    db = registry()
    assert run_job(monkeypatch, db, board_gives(text))[0] == 0
    assert stored(db)["DGS10"]["2026-12-24"] == "5.04"
    assert ("FRBFEDFUNDS" in stored(db)) == (code != "RIFSPFF_N.D"), "the funds rate is a note, as before"


@pytest.mark.parametrize("fault", ["no answer in time", "HTTP 503", "moved", "too large"])
def test_a_file_that_does_not_come(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], fault: str) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if kind_of(request) != "BOARD":
            return answers(request)
        if fault == "no answer in time":
            raise httpx.ReadTimeout("timed out", request=request)
        if fault == "too large":
            return httpx.Response(200, stream=httpx.ByteStream(zip_of("H15", file_with(WEEK))))
        return httpx.Response(503) if fault == "HTTP 503" else httpx.Response(302, headers={"Location": "https://example.com/"})

    if fault == "too large":
        monkeypatch.setattr(board, "MAX_ZIP_BYTES", 100)
    db = registry()
    code, asked = run_job(monkeypatch, db, handler)
    assert code == 1 and ten_year(db) == HISTORY and board_record(db)[0] == "failed"
    assert asked.count("www.federalreserve.gov") == 1 and "example.com" not in asked, "asked once, followed nowhere"
    assert "DGS10 error: Board H15:" in capsys.readouterr().err and {"DGS2", "NBKKZTUSD"} <= stored(db).keys()


def test_before_the_migration_the_series_is_read_as_before(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Its source has no row yet: the database would refuse a value and even the run record under that name."""
    db = registry()
    db.known_sources = set()
    assert run_job(monkeypatch, db, board_gives(file_with(WEEK)))[0] == 0
    assert "frbh15: not in core.sources yet" in capsys.readouterr().out
    assert {source for *_, source in ten_year(db)} == {"fred"} and "2026-12-24" in stored(db)["DGS10"]


def test_the_yield_is_read_before_the_other_soft_sources() -> None:
    """The digest and the weekly letter read it: a run that is ended for its length must not lose it first."""
    assert economy.Economy.asked_last("DGS10") < min(economy.Economy.asked_last(s) for s in ("NBKKZTUSD", "FRBFEDFUNDS"))


# ── the two sources say the same ──────────────────────────────────────────────────────────────────────────────────────
def test_the_boards_values_are_freds_on_the_days_both_fixtures_hold() -> None:
    ours = board.parse_data(io.BytesIO(xml_text("H15").encode("utf-8")), "H15")["DGS10"]
    theirs = parse_observations(json.loads(FRED_FILE.read_text(encoding="utf-8")))
    fred = {o.date: o.value for o in theirs.observations}
    both = [o for o in ours.observations if o.date in fred]
    assert both and all(fred[o.date] == o.value for o in both)
    assert dt.date(2026, 11, 11) in ours.missing_dates and dt.date(2026, 11, 11) in theirs.missing_dates
