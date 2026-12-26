"""SPEC-0018 REQ-1812, AC-1812 (PLAN-0014 T5; ADR-0115 decision 4): the limits the job holds itself, before any call to
the writer: 10 runs a Tbilisi day over all countries, 5 minutes after the previous run ended, no re-run, and nothing
when the run list cannot be read."""

from __future__ import annotations

import datetime as dt
import http.server
import json
import threading
from collections.abc import Callable
from typing import Any

import pytest

from ingest import analysis_limits as L

NOW = dt.datetime(2026, 12, 25, 12, tzinfo=dt.UTC)  # 16:00 in Tbilisi
OWN = 100


def run(number: int, ended_minutes_ago: float, *, status: str = "completed", started: float = 6) -> dict[str, Any]:
    def at(minutes: float) -> str:
        return f"{NOW - dt.timedelta(minutes=minutes):%Y-%m-%dT%H:%M:%SZ}"
    return {"run_number": number, "status": status, "created_at": at(ended_minutes_ago + started), "updated_at": at(ended_minutes_ago)}


def today(count: int, last_ended: float = 60) -> list[dict[str, Any]]:
    return [run(OWN - 1 - n, last_ended + 10 * n) for n in range(count)]


def said(runs: Any, attempt: int = 1) -> str | None:
    return L.refusal(runs, OWN, attempt, NOW)


@pytest.mark.parametrize(("runs", "why"), [
    ([], None),
    (today(9, 6), None),
    (today(10), L.DAY),
    (today(12), L.DAY),
    (today(1, 4), L.WAIT),
    (today(1, 5), None),
    ([run(OWN - 1, 0, status="in_progress")], L.WAIT),
    ([run(OWN + 1, 1), run(OWN, 0, status="in_progress")], None),  # itself, and one that waits behind it
], ids=["none", "9 today and 6 minutes", "10 today", "12 today", "4 minutes", "5 minutes", "one running", "later runs"])
def test_the_run_lists_states(runs: list[dict[str, Any]], why: str | None) -> None:
    assert said(runs) == why


def test_the_day_is_tbilisis() -> None:
    # 20:30 UTC yesterday is 00:30 today in Tbilisi and counts; 19:30 UTC yesterday does not
    started_today = [run(OWN - 1 - n, 15.5 * 60 - 6) for n in range(10)]
    started_yesterday = [run(OWN - 1 - n, 16.5 * 60 - 6) for n in range(10)]
    assert (said(started_today), said(started_yesterday)) == (L.DAY, None)


def test_a_rerun_is_refused_even_with_an_empty_day() -> None:
    assert said([], attempt=2) == L.RERUN


@pytest.mark.parametrize("runs", [None, {}, ["x"], [{}], [{**run(5, 60), "run_number": "5"}], [{**run(5, 60), "updated_at": None}],
                                  [{**run(5, 60), "created_at": "yesterday"}], [{**run(5, 60), "status": None}]])
def test_a_list_that_cannot_be_read_is_refused(runs: Any) -> None:
    assert said(runs) == L.UNREADABLE


# ── the request ────────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.fixture
def github(monkeypatch: pytest.MonkeyPatch) -> Any:
    """A stand-in for GitHub on this machine; `answer` decides what each address gets."""
    asked: list[str] = []
    answer: dict[str, Callable[[str], tuple[int, dict[str, str], bytes]]] = {}

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            asked.append(self.path)
            status, headers, body = answer["to"](self.path)
            self.send_response(status)
            for name, value in {**headers, "Content-Length": str(len(body))}.items():
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_: Any) -> None:
            return

    server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(L, "API", f"http://127.0.0.1:{server.server_port}")
    monkeypatch.setattr(L, "_now", lambda: NOW)
    for name, value in {"GITHUB_REPOSITORY": "o/r", "GITHUB_RUN_NUMBER": str(OWN), "GITHUB_RUN_ATTEMPT": "1", "GH_TOKEN": "x"}.items():
        monkeypatch.setenv(name, value)
    yield asked, answer
    server.shutdown()
    server.server_close()


def test_it_asks_for_its_own_workflows_runs_only(github: Any, capsys: pytest.CaptureFixture[str]) -> None:
    asked, answer = github
    answer["to"] = lambda _: (200, {}, json.dumps({"total_count": 9, "workflow_runs": today(9, 6)}).encode())
    assert L.main(["kz"]) == 0
    assert len(asked) == 1 and asked[0].startswith("/repos/o/r/actions/workflows/country-analysis.yml/runs?")
    assert capsys.readouterr().out == "limits: 9 of 10 runs before this one today: going on\n"


def test_a_redirect_is_refused_and_not_followed(github: Any, capsys: pytest.CaptureFixture[str]) -> None:
    asked, answer = github
    answer["to"] = lambda path: ((302, {"Location": "/elsewhere"}, b"") if "elsewhere" not in path
                                 else (200, {}, b'{"total_count": 0, "workflow_runs": []}'))
    assert L.main(["kz"]) == 1
    assert len(asked) == 1
    assert L.UNREADABLE in capsys.readouterr().out


@pytest.mark.parametrize("body", [b"", b"[]", b"{}", b'{"workflow_runs": 1}', b"<html>"])
def test_an_answer_that_is_no_list_stops_the_run(github: Any, body: bytes) -> None:
    _, answer = github
    answer["to"] = lambda _: (200, {}, body)
    assert L.main(["kz"]) == 1


def test_an_unknown_country_stops_before_anything_is_asked(github: Any, capsys: pytest.CaptureFixture[str]) -> None:
    asked, _ = github
    for args in (["xx"], ["kz; echo x"], [], ["kz", "uz"]):
        assert L.main(args) == 2
    assert asked == []
    assert "echo" not in capsys.readouterr().out
