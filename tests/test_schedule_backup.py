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


def test_a_redirect_is_not_followed_so_the_token_goes_to_no_other_host(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Two servers of this machine: the first answers with a redirect to the second. The second must never be asked —
    a followed redirect would carry the job's token along. A refused redirect is a run list that cannot be read, so
    the backup runs."""
    import datetime as dt
    import http.server
    import threading
    import urllib.error

    asked: list[tuple[str, str | None]] = []

    class Other(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802 — the library's name
            asked.append(("other", self.headers.get("Authorization")))
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"workflow_runs": [{"display_title": "digest", "status": "completed",'
                             b' "conclusion": "success", "event": "workflow_dispatch"}]}')

        def log_message(self, *_: object) -> None:
            return None

    other = http.server.HTTPServer(("127.0.0.1", 0), Other)

    class First(Other):
        def do_GET(self) -> None:  # noqa: N802
            asked.append(("first", self.headers.get("Authorization")))
            self.send_response(302)
            self.send_header("Location", f"http://127.0.0.1:{other.server_port}/elsewhere")
            self.end_headers()

    first = http.server.HTTPServer(("127.0.0.1", 0), First)
    threads = [threading.Thread(target=server.serve_forever, daemon=True) for server in (first, other)]
    for thread in threads:
        thread.start()
    try:
        monkeypatch.setattr(S, "API", f"http://127.0.0.1:{first.server_port}")
        with pytest.raises(urllib.error.HTTPError):
            S.dispatched_runs("owner/repo", "digest.yml", dt.datetime(2027, 1, 1, tzinfo=dt.UTC), "t0ken")
        assert asked == [("first", "Bearer t0ken")]
        # and the command: a refused redirect is a run list that cannot be read, so the backup runs
        out = tmp_path / "out"
        monkeypatch.setenv("GITHUB_OUTPUT", str(out))
        monkeypatch.setenv("GITHUB_REPOSITORY", "owner/repo")
        monkeypatch.setenv("GH_TOKEN", "t0ken")
        assert S.main(["digest.yml", "digest", "600"]) == 0
        assert out.read_text() == "run=true\n"
        assert "the run list could not be read (HTTPError)" in capsys.readouterr().out
        assert [name for name, _ in asked] == ["first", "first"]
    finally:
        for server in (first, other):
            server.shutdown()
            server.server_close()
