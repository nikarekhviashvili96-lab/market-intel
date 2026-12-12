"""SPEC-0013 REQ-1321: GitHub's backup run skips a part whose dispatched run already happened (succeeded or still
running) and runs it otherwise — also when the run list cannot be read."""

from __future__ import annotations

from pathlib import Path

import pytest

from ingest import schedule as S


def run(title: str, status: str = "completed", conclusion: str | None = "success",
        event: str = "workflow_dispatch") -> dict:
    return {"display_title": title, "status": status, "conclusion": conclusion, "event": event}


def test_a_successful_or_running_dispatch_of_the_same_part_counts() -> None:
    assert S.already_ran([run("ingest feeds")], "ingest feeds")
    assert S.already_ran([run("ingest feeds", status="in_progress", conclusion=None)], "ingest feeds")
    assert S.already_ran([run("ingest feeds", status="queued", conclusion=None)], "ingest feeds")


def test_a_failed_run_another_part_or_a_scheduled_run_does_not() -> None:
    assert not S.already_ran([run("ingest feeds", conclusion="failure")], "ingest feeds")
    assert not S.already_ran([run("ingest prices")], "ingest feeds")
    assert not S.already_ran([run("ingest feeds", event="schedule")], "ingest feeds")
    assert not S.already_ran([], "digest")


def test_main_writes_the_output_and_runs_the_backup_when_the_list_cannot_be_read(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    out = tmp_path / "out"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    monkeypatch.setenv("GITHUB_REPOSITORY", "owner/repo")

    def broken(*_: object) -> list[dict]:
        raise OSError("no network")

    monkeypatch.setattr(S, "dispatched_runs", broken)
    assert S.main(["ingest.yml", "ingest feeds", "50"]) == 0
    assert out.read_text() == "run=true\n"
    assert "could not be read (OSError)" in capsys.readouterr().out

    monkeypatch.setattr(S, "dispatched_runs", lambda *_: [run("ingest feeds")])
    out.unlink()
    assert S.main(["ingest.yml", "ingest feeds", "50"]) == 0
    assert out.read_text() == "run=false\n"
