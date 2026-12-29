"""ingest/weekly_start.py: may this start of weekly.yml run at all? (the owner's order of 2026-12-28)"""

from __future__ import annotations

import datetime as dt
import subprocess
import sys

import pytest

from ingest import weekly_start as S

ID = "00000000-0000-4000-8000-00000000000a"
FREE = dt.datetime(2026, 12, 29, 12, tzinfo=dt.UTC)


@pytest.mark.parametrize("at, quiet", [
    ("2027-01-02T19:59:59.999999+00:00", False), ("2027-01-02T20:00:00+00:00", True),
    ("2027-01-03T00:00:00+00:00", True), ("2027-01-03T04:30:00+00:00", True),
    ("2027-01-03T11:59:59.999999+00:00", True), ("2027-01-03T12:00:00+00:00", False),
    ("2027-01-02T08:00:00+00:00", False), ("2027-01-01T21:00:00+00:00", False), ("2027-01-04T05:00:00+00:00", False),
    ("2027-01-12T21:00:00+00:00", False), ("2026-12-31T21:00:00+00:00", False),
    ("2027-02-03T05:00:00+00:00", True), ("2027-12-02T23:00:00+00:00", True),  # every month
    ("2027-01-03T00:30:00+04:00", True), ("2027-01-03T15:59:00+04:00", True), ("2027-01-03T16:00:00+04:00", False),  # Tbilisi's clock
])
def test_no_letter_starts_from_the_2nd_20_00_to_the_3rd_12_00_utc(at: str, quiet: bool) -> None:
    moment = dt.datetime.fromisoformat(at)
    assert S.is_quiet(moment) is quiet
    assert (S.refusal(ID, moment) is not None) is quiet


@pytest.mark.parametrize("request_", ["", " ", "x", "ABCDEF00-0000-4000-8000-00000000000A", f"{ID}\n", f" {ID}", f"{ID}0",
                                      ID.replace("-", ""), "$(id)"])
def test_a_start_without_a_stored_requests_id_is_refused_and_the_id_is_never_said(request_: str) -> None:
    said = S.refusal(request_, FREE)
    assert said == "a letter is written from a request the site stored; start it at Markets - Weekly"
    assert S.refusal(ID, FREE) is None


@pytest.mark.parametrize("request_", ["", "a-secret-looking-word"])
def test_as_the_workflow_runs_it_it_needs_no_package_and_prints_one_fixed_sentence(
        request_: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ISSUE_REQUEST", request_)
    done = subprocess.run([sys.executable, "-I", "-S", S.__file__], capture_output=True, text=True, check=False)
    assert (done.returncode, done.stderr) == (1, "")
    assert done.stdout.strip() == "weekly: stopped: a letter is written from a request the site stored; start it at Markets - Weekly"


@pytest.mark.parametrize("at, code", [("2027-01-02T20:00:00+00:00", 1), ("2027-01-02T19:59:59+00:00", 0)])
def test_the_step_itself_fails_in_the_quiet_time_and_passes_before_it(
        at: str, code: int, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    class Clock(dt.datetime):
        @classmethod
        def now(cls, tz: dt.tzinfo | None = None) -> dt.datetime:
            return dt.datetime.fromisoformat(at)

    monkeypatch.setenv("ISSUE_REQUEST", ID)
    monkeypatch.setattr(S.dt, "datetime", Clock)
    assert S.main() == code
    assert ID not in capsys.readouterr().out
