"""Tests for `python -m ingest.board compare` — the dry comparison of the Board's files with FRED's figures (D-717).
It prints counts only and stores nothing: the last tests prove the module never loads the storage layer."""

from __future__ import annotations

import ast
import datetime as dt
import subprocess
import sys
from decimal import Decimal
from pathlib import Path

import httpx
import pytest

from ingest import board
from ingest.fred import Observation, ParsedSeries
from tests.board_fakes import FAKE_KEY, Served, fred_answer

ROOT = Path(__file__).resolve().parent.parent
ENV = {"FRED_API_KEY": FAKE_KEY}
ALL = ["compare", "--since", "1900-01-01"]
STORAGE = ("psycopg", "ingest.job", "ingest.__main__", "ingest.georgia", "ingest.ecb", "ingest.prices")


@pytest.fixture(autouse=True)
def no_pause(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(board, "FRED_PAUSE", 0)  # the pause between two requests to FRED is for the real server


def test_the_real_pause_between_two_requests_to_fred(monkeypatch: pytest.MonkeyPatch) -> None:
    waits: list[float] = []
    monkeypatch.setattr(board, "FRED_PAUSE", 0.5)
    monkeypatch.setattr(board.time, "sleep", waits.append)
    with Served().client() as client:
        assert board.main(ALL, client=client, environ=ENV) == 0
    assert waits == [0.5] * (len(board.SERIES) - 1)  # one request at a time, a pause before each but the first


def series(rows: dict[str, str], missing: tuple[str, ...] = ()) -> ParsedSeries:
    return ParsedSeries(
        tuple(Observation(dt.date.fromisoformat(d), Decimal(v)) for d, v in sorted(rows.items())),
        tuple(dt.date.fromisoformat(d) for d in missing),
    )


def whole(day: str = "1900-01-01") -> tuple[dt.date, dt.date]:
    return dt.date.fromisoformat(day), dt.date(2100, 1, 1)


# ── the counting ──────────────────────────────────────────────────────────────────────────────────────────────────────
def test_days_in_both_and_in_one_only() -> None:
    ours = series({"2026-01-05": "4.10", "2026-01-06": "4.12", "2026-01-07": "4.15"})
    theirs = series({"2026-01-06": "4.12", "2026-01-07": "4.15", "2026-01-08": "4.20"}, missing=("2026-01-05",))
    result = board.compare(ours, theirs, *whole())
    assert (result.both, result.only_board, result.only_fred, result.differ) == (2, 1, 1, 0)
    assert result.largest == Decimal("0")
    assert (result.first, result.last) == (dt.date(2026, 1, 6), dt.date(2026, 1, 7))


def test_a_difference_counts_beyond_half_a_unit_of_the_last_decimal() -> None:
    theirs = series({"2026-01-05": "4.10", "2026-01-06": "4.12", "2026-01-07": "4.15"})  # two decimals: half a unit = 0.005
    ours = series({"2026-01-05": "4.105", "2026-01-06": "4.1251", "2026-01-07": "4.15"})
    result = board.compare(ours, theirs, *whole())
    assert (result.both, result.differ) == (3, 1)  # 0.005 is not beyond the half unit, 0.0051 is
    assert result.largest == Decimal("0.0051")


def test_the_decimals_are_those_of_freds_figures() -> None:
    theirs = series({"2026-01-05": "1.1812", "2026-01-06": "1.1800"})  # four decimals, trailing zeros kept
    ours = series({"2026-01-05": "1.1813", "2026-01-06": "1.18"})
    result = board.compare(ours, theirs, *whole())
    assert (result.differ, result.largest) == (1, Decimal("0.0001"))


def test_only_the_days_of_the_window_are_compared() -> None:
    ours = series({"2020-01-02": "1.00", "2026-01-05": "4.10", "2027-01-04": "1.00"})
    theirs = series({"2020-01-02": "9.00", "2026-01-05": "4.10", "2027-01-04": "9.00"})
    result = board.compare(ours, theirs, dt.date(2026, 1, 1), dt.date(2026, 12, 31))
    assert (result.both, result.differ) == (1, 0)


def test_no_day_in_common() -> None:
    result = board.compare(series({"2026-01-05": "4.10"}), series({"2026-01-06": "4.10"}), *whole())
    assert (result.both, result.only_board, result.only_fred) == (0, 1, 1)
    assert (result.largest, result.first, result.last) == (None, None, None)


# ── the command ───────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_command_prints_counts_only(capsys: pytest.CaptureFixture[str]) -> None:
    served = Served(fred={"DGS10": fred_answer("DGS10", change={"1962-01-03": "4.13"}, drop=("1962-01-02",))})
    with served.client() as client:
        code = board.main(ALL, client=client, environ=ENV)
    out = capsys.readouterr().out
    lines = out.splitlines()
    assert code == 0
    assert len(lines) == len(board.SERIES) + 1
    dgs10 = next(line for line in lines if line.startswith("DGS10: "))
    assert "only at the Board 1, only at FRED 0, differ 1, largest difference 0.1" in dgs10
    assert lines[-1] == "compared 15 of 15 series; nothing was stored"
    assert FAKE_KEY not in out
    assert len(served.asked("www.federalreserve.gov")) == 2  # one request per file
    fred_requests = served.asked("api.stlouisfed.org")
    assert sorted(r.url.params["series_id"] for r in fred_requests) == sorted(board.SERIES)  # one request per series
    assert {r.url.params["observation_start"] for r in fred_requests} == {"1900-01-01"}
    assert all(set(r.extensions["timeout"].values()) == {30.0} for r in fred_requests)  # the job's own limit


def test_freds_answer_beyond_a_limit(capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(board, "MAX_FRED_BYTES", 300)
    with Served().client() as client:
        assert board.main(ALL, client=client, environ=ENV) == 1
    out = capsys.readouterr().out
    assert "not compared (FRED: the answer is larger than the limit)" in out
    assert FAKE_KEY not in out


def test_freds_answer_that_is_not_json(capsys: pytest.CaptureFixture[str]) -> None:
    class Words(Served):
        def __call__(self, request: httpx.Request) -> httpx.Response:
            if request.url.host == "api.stlouisfed.org" and request.url.params["series_id"] == "DGS2":
                self.requests.append(request)
                return httpx.Response(200, content=b"\xff\xfe<html>" + FAKE_KEY.encode())
            return super().__call__(request)

    with Words().client() as client:
        assert board.main(ALL, client=client, environ=ENV) == 1
    out = capsys.readouterr().out
    assert "DGS2: not compared (FRED answered HTTP 200 with a body that is not JSON)" in out
    assert FAKE_KEY not in out


def test_without_the_key_nothing_is_asked(capsys: pytest.CaptureFixture[str]) -> None:
    served = Served()
    with served.client() as client:
        code = board.main(["compare"], client=client, environ={})
    assert code == 2
    assert served.requests == []
    assert "FRED_API_KEY is not set" in capsys.readouterr().err


def test_freds_error_never_shows_the_key(capsys: pytest.CaptureFixture[str]) -> None:
    refusal = {"error_code": 400, "error_message": f"Bad Request. The value for variable api_key {FAKE_KEY} is not registered."}
    served = Served(fred={"DFF": refusal})
    with served.client() as client:
        code = board.main(ALL, client=client, environ=ENV)
    captured = capsys.readouterr()
    assert code == 1
    assert FAKE_KEY not in captured.out + captured.err
    assert "DFF: not compared (FRED refused the request)" in captured.out
    assert captured.out.splitlines()[-1] == "compared 14 of 15 series; nothing was stored"


def test_after_a_timeout_fred_is_not_asked_again(capsys: pytest.CaptureFixture[str]) -> None:
    first = next(iter(board.SERIES))
    served = Served(fred={first: httpx.ReadTimeout(f"timed out with {FAKE_KEY}")})
    with served.client() as client:
        code = board.main(ALL, client=client, environ=ENV)
    out = capsys.readouterr().out
    assert code == 1
    assert len(served.asked("api.stlouisfed.org")) == 1
    assert f"{first}: not compared (FRED request failed: ReadTimeout)" in out
    assert out.count("skipped, an earlier request to FRED timed out") == len(board.SERIES) - 1
    assert FAKE_KEY not in out


def test_a_board_file_that_cannot_be_read_stops_before_fred(capsys: pytest.CaptureFixture[str]) -> None:
    served = Served(board_status=500)
    with served.client() as client:
        code = board.main(ALL, client=client, environ=ENV)
    assert code == 1
    assert served.asked("api.stlouisfed.org") == []
    assert "Board H15: www.federalreserve.gov answered HTTP 500" in capsys.readouterr().err


def test_a_wrong_argument(capsys: pytest.CaptureFixture[str]) -> None:
    with Served().client() as client:
        assert board.main(["store"], client=client, environ=ENV) == 2
        assert board.main(["compare", "--since", "yesterday"], client=client, environ=ENV) == 2
    assert "usage: python -m ingest.board compare" in capsys.readouterr().err


def test_freds_request_is_the_jobs_own() -> None:
    from ingest import job  # the test may load the job; the module under test may not (below)

    assert (board.FRED_URL, board.FRED_SECONDS) == (job.FRED_URL, job.FRED_SECONDS)


# ── it stores nothing: the storage layer is never loaded ──────────────────────────────────────────────────────────────
def test_the_module_imports_nothing_of_the_storage_layer() -> None:
    tree = ast.parse((ROOT / "ingest" / "board.py").read_text(encoding="utf-8"))
    imported: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imported |= {alias.name for alias in node.names}
        elif isinstance(node, ast.ImportFrom):
            imported.add(node.module or "")
            imported |= {f"{node.module}.{alias.name}" for alias in node.names}
    project = {name for name in imported if name.split(".")[0] == "ingest"}
    assert project == {"ingest.fred", "ingest.fred.FredParseError", "ingest.fred.Observation",
                       "ingest.fred.ParsedSeries", "ingest.fred.parse_observations"}
    assert not {name.split(".")[0] for name in imported} & {"psycopg", "sqlite3", "supabase", "importlib", "subprocess"}
    source = (ROOT / "ingest" / "board.py").read_text(encoding="utf-8")
    assert "__import__" not in source and "DATABASE_URL" not in source


def test_a_whole_comparison_never_loads_the_storage_layer() -> None:
    script = (
        "import sys\n"
        "from tests.board_fakes import FAKE_KEY, Served\n"
        "from ingest import board\n"
        "board.FRED_PAUSE = 0\n"
        "with Served().client() as client:\n"
        "    code = board.main(['compare', '--since', '1900-01-01'], client=client, environ={'FRED_API_KEY': FAKE_KEY})\n"
        f"loaded = [m for m in sys.modules if m in {STORAGE!r} or m.startswith('psycopg')]\n"
        "print('LOADED', loaded, 'CODE', code)\n"
        "sys.exit(1 if loaded or code else 0)\n"
    )
    done = subprocess.run([sys.executable, "-c", script], cwd=ROOT, capture_output=True, text=True, timeout=120)
    assert done.returncode == 0, done.stdout[-400:] + done.stderr[-400:]
    assert "LOADED [] CODE 0" in done.stdout
    assert "compared 15 of 15 series; nothing was stored" in done.stdout
