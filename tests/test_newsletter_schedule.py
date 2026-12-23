"""PLAN-0006 T13 (SPEC-0019 REQ-1903, AC-1910; ADR-0109 decision 4): "should this start write?" — one case per state
of AC-1910, the cases the plan names, and what happens when the run list or the database cannot be read."""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Any

import pytest

from ingest import newsletter_schedule as S

DECEMBER = (dt.date(2026, 12, 1), dt.date(2026, 12, 31))
BACKUP = "newsletter regulatory scheduled backup"
DISPATCHED = "newsletter regulatory scheduled 2026-12"
OWN = {"id": 500, "run_number": 50}
_real_other_runs = S.other_runs  # the `out` fixture puts an empty list in its place


def run(title: str, id_: int, number: int, status: str = "in_progress", conclusion: str | None = None,
        event: str | None = None) -> dict:
    event = event or ("schedule" if title == BACKUP else "workflow_dispatch")
    return {"id": id_, "run_number": number, "display_title": title, "status": status, "conclusion": conclusion,
            "event": event}


def decide(*, origin: str = "scheduled", exists: bool = False, runs: list[Any] | None = ()) -> bool:
    return S.should_write(origin, "regulatory", exists=exists, runs=None if runs is None else list(runs),
                          own_id=OWN["id"], own_number=OWN["run_number"])


# ── AC-1910, one case per state ────────────────────────────────────────────────────────────────────────────────────
def test_a_scheduled_issue_of_the_month_exists_so_nothing_is_written() -> None:
    assert not decide(exists=True)
    assert not decide(exists=True, runs=None)


def test_a_scheduled_issue_of_the_month_is_being_written_so_nothing_is_written() -> None:
    assert not decide(runs=[run(DISPATCHED, 400, 40)])
    assert not decide(runs=[run(DISPATCHED, 400, 40, status="queued")])
    assert not decide(runs=[run(BACKUP, 400, 40, status="waiting")])


def test_none_exists_so_one_is_written_whatever_other_kinds_hold() -> None:
    """The database is asked for this kind only (see the question's own test); here the run list holds another kind."""
    assert decide(runs=[])
    assert decide(runs=[run("newsletter weekly scheduled 2026-W53", 400, 40)])
    assert decide(runs=[run("newsletter regulatory scheduledx", 400, 40)])  # the words, not a beginning of a word


def test_the_first_start_never_wrote_so_the_first_backup_writes_and_the_second_does_not() -> None:
    lost = [run(DISPATCHED, 300, 30, status="completed", conclusion="cancelled")]
    failed = [run(DISPATCHED, 300, 30, status="completed", conclusion="failure")]
    assert decide(runs=lost) and decide(runs=failed)  # the first backup
    assert not decide(exists=True, runs=lost)  # the second backup, after the first one stored the issue
    assert not decide(runs=[*lost, run(BACKUP, 400, 40)])  # the second backup, while the first one still writes


def test_a_refused_scheduled_issue_lets_the_next_backup_try_again() -> None:
    """A refused issue is not an `ok` row, so the database's answer is "none"; its run ended as failed."""
    assert S.SQL_EXISTS.count("status = 'ok'") == 1
    assert decide(runs=[run(BACKUP, 400, 40, status="completed", conclusion="failure")])


# ── the cases the plan names ───────────────────────────────────────────────────────────────────────────────────────
def test_a_backup_meets_a_running_dispatched_run() -> None:
    assert not decide(runs=[run(DISPATCHED, 400, 40), run(BACKUP, OWN["id"], OWN["run_number"])])


def test_a_run_does_not_count_itself() -> None:
    assert decide(runs=[run(BACKUP, OWN["id"], OWN["run_number"])])
    assert decide(runs=[run(DISPATCHED, OWN["id"], OWN["run_number"], status="queued")])


def test_the_period_on_3_january_is_december_of_the_year_before() -> None:
    assert S.previous_month(dt.date(2027, 1, 3)) == DECEMBER
    assert S.previous_month(dt.date(2027, 3, 3)) == (dt.date(2027, 2, 1), dt.date(2027, 2, 28))
    assert S.previous_month(dt.date(2028, 3, 31)) == (dt.date(2028, 2, 1), dt.date(2028, 2, 29))


# ── further states ─────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_start_by_hand_or_by_generate_always_writes() -> None:
    assert decide(origin="generated", exists=True, runs=[run(DISPATCHED, 400, 40)])
    assert decide(origin="generated", runs=None)


def test_a_generated_run_that_is_running_does_not_stop_a_scheduled_start() -> None:
    assert decide(runs=[run("newsletter regulatory generated", 400, 40),
                        run("newsletter regulatory generated 2026-11", 401, 41)])


def test_two_starts_of_the_same_minute_do_not_stop_each_other() -> None:
    """Only a run started before this one stands in its way: the later of two sees the earlier and writes nothing, the
    earlier does not see the later and writes. Without an order both would write nothing, and both would end green."""
    later = run(BACKUP, 600, 60)
    assert decide(runs=[later])
    assert not S.should_write("scheduled", "regulatory", exists=False, runs=[run(BACKUP, 500, 50)],
                              own_id=600, own_number=60)


def slots_say(out: Path, monkeypatch: pytest.MonkeyPatch, both: list[tuple[dict, str]]) -> list[str]:
    """Each of the runs, all running at once and each on the given attempt, asks its slot: the answers in order."""
    said = []
    monkeypatch.setattr(S, "other_runs", lambda *_: [one for one, _ in both])
    for one, attempt in both:
        monkeypatch.setenv("GITHUB_RUN_ID", str(one["id"]))
        monkeypatch.setenv("GITHUB_RUN_NUMBER", str(one["run_number"]))
        monkeypatch.setenv("GITHUB_RUN_ATTEMPT", attempt)
        assert S.main([]) == 0
        said.append(outputs(out)["run"])
        out.unlink()
    return said


def test_of_two_runs_started_again_at_once_exactly_one_passes_the_slot(
    out: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Both sides decided: counted both ways, each would see the other, both would end green and no issue is written."""
    older, newer = run(DISPATCHED, 300, 30), run(BACKUP, 400, 40)
    assert slots_say(out, monkeypatch, [(older, "2"), (newer, "2")]) == ["true", "false"]


def test_of_an_old_run_started_again_and_a_newer_first_backup_exactly_one_passes_the_slot(
    out: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A run started again keeps its old number, so it is the earlier one whenever it runs: it passes, the backup does
    not. The second issue that this could give is stopped inside the writer job's group (see `again` below)."""
    again, backup = run(DISPATCHED, 300, 30), run(BACKUP, 500, 50)
    assert slots_say(out, monkeypatch, [(again, "2"), (backup, "1")]) == ["true", "false"]
    assert slots_say(out, monkeypatch, [(backup, "1"), (again, "3")]) == ["false", "true"]


@pytest.mark.parametrize("attempt", ["1", "2", "", "x", None])
def test_the_attempt_does_not_change_the_slots_answer(
    out: Path, monkeypatch: pytest.MonkeyPatch, attempt: str | None
) -> None:
    for other, written in ((run(BACKUP, 600, 60), "true"), (run(BACKUP, 400, 40), "false")):
        monkeypatch.setattr(S, "other_runs", lambda *_, other=other: [other])
        if attempt is None:
            monkeypatch.delenv("GITHUB_RUN_ATTEMPT", raising=False)
        else:
            monkeypatch.setenv("GITHUB_RUN_ATTEMPT", attempt)
        assert S.main([]) == 0
        assert outputs(out)["run"] == written
        out.unlink()


def test_what_the_run_list_holds_is_data() -> None:
    odd: list[Any] = [None, "newsletter regulatory scheduled", 7, {}, {"display_title": None, "id": None},
                      {"display_title": ["newsletter regulatory scheduled"], "id": 1, "run_number": 1}]
    assert decide(runs=odd)
    # a matching run without a usable number is counted: when in doubt about the order, a second issue is not written
    ours = {"display_title": BACKUP, "id": 400, "event": "schedule"}
    assert not decide(runs=[{**ours, "status": "queued"}])
    assert not decide(runs=[{**ours, "run_number": "$(id)", "status": "queued"}])
    assert not decide(runs=[{**ours, "run_number": True}])  # no status: not finished


@pytest.mark.parametrize("event", ["pull_request", "pull_request_target", "push", "workflow_run", "", None, 7])
def test_a_run_of_another_event_with_a_look_alike_name_does_not_stop_the_months_issue(event: object) -> None:
    """A pull request from a fork can change the workflow's file and so list a run of any name under this workflow.
    Only a run that the schedule or a dispatch started — which need the repository's own rights — is counted."""
    for title in (BACKUP, DISPATCHED):
        other = {**run(title, 400, 40, status="queued"), "event": event}
        assert decide(runs=[other])
        assert S.should_write("scheduled", "regulatory", exists=False, runs=[other], own_id=1, own_number=1)
    assert not decide(runs=[run(BACKUP, 400, 40, event="schedule")])
    assert not decide(runs=[run(DISPATCHED, 400, 40, event="workflow_dispatch")])


def test_an_unknown_origin_or_kind_is_refused_and_not_guessed() -> None:
    with pytest.raises(S.Stop):
        decide(origin="")
    with pytest.raises(S.Stop):
        S.should_write("scheduled", "weekly", exists=False, runs=[], own_id=1, own_number=1)


# ── the start: what the event and the inputs say ───────────────────────────────────────────────────────────────────
TODAY = dt.date(2027, 1, 3)


def test_a_backup_is_regulatory_scheduled_and_the_previous_month() -> None:
    assert S.read_start({"EVENT_NAME": "schedule"}, TODAY) == S.Start("regulatory", "scheduled", DECEMBER)
    # a backup has no inputs: whatever stands in their place is not read
    env = {"EVENT_NAME": "schedule", "ISSUE_KIND": "weekly", "ISSUE_ORIGIN": "generated", "ISSUE_PERIOD": "2020-01"}
    assert S.read_start(env, TODAY) == S.Start("regulatory", "scheduled", DECEMBER)


def test_a_dispatched_scheduled_start_brings_its_month() -> None:
    env = {"EVENT_NAME": "workflow_dispatch", "ISSUE_KIND": "regulatory", "ISSUE_ORIGIN": "scheduled",
           "ISSUE_PERIOD": "2026-11"}
    assert S.read_start(env, TODAY) == S.Start("regulatory", "scheduled", (dt.date(2026, 11, 1), dt.date(2026, 11, 30)))
    assert S.read_start({**env, "ISSUE_ORIGIN": "generated", "ISSUE_PERIOD": ""}, TODAY) == S.Start(
        "regulatory", "generated", None)


@pytest.mark.parametrize("change", [
    {"EVENT_NAME": "push"}, {"EVENT_NAME": ""}, {"ISSUE_KIND": "weekly"}, {"ISSUE_KIND": "regulatory; id"},
    {"ISSUE_ORIGIN": "backup"}, {"ISSUE_PERIOD": ""}, {"ISSUE_PERIOD": "2026-13"}, {"ISSUE_PERIOD": "2026-11\nrun=true"},
    {"ISSUE_PERIOD": "$(id)"}, {"ISSUE_PERIOD": "2026-11 "},
])
def test_a_dispatched_start_with_inputs_that_cannot_be_right_is_stopped(change: dict[str, str]) -> None:
    env = {"EVENT_NAME": "workflow_dispatch", "ISSUE_KIND": "regulatory", "ISSUE_ORIGIN": "scheduled",
           "ISSUE_PERIOD": "2026-11", **change}
    with pytest.raises(S.Stop):
        S.read_start(env, TODAY)


# ── the database's question ────────────────────────────────────────────────────────────────────────────────────────
class Conn:
    def __init__(self, answer: bool) -> None:
        self.answer, self.asked = answer, []

    def execute(self, sql: str, values: tuple) -> "Conn":
        self.asked.append((sql, values))
        return self

    def fetchone(self) -> tuple[bool]:
        return (self.answer,)


def test_the_database_is_asked_for_a_good_scheduled_issue_of_that_kind_and_month_only() -> None:
    conn = Conn(True)
    assert S.issue_exists(conn, "regulatory", DECEMBER) is True
    assert conn.asked == [(S.SQL_EXISTS, ("regulatory", *DECEMBER))]
    sql = " ".join(S.SQL_EXISTS.split())
    for part in ("from markets.issues", "kind = %s", "origin = 'scheduled'", "status = 'ok'", "period_start = %s",
                 "period_end = %s"):
        assert part in sql, part
    assert sql.lower().startswith("select exists") and "insert" not in sql.lower() and "update" not in sql.lower()
    assert S.issue_exists(Conn(False), "regulatory", DECEMBER) is False


# ── the command ────────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.fixture
def out(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    path = tmp_path / "out"
    for name, value in {"GITHUB_OUTPUT": str(path), "GITHUB_REPOSITORY": "owner/repo", "GITHUB_RUN_ID": "500",
                        "GITHUB_RUN_NUMBER": "50", "GITHUB_RUN_ATTEMPT": "1", "EVENT_NAME": "schedule",
                        "GH_TOKEN": "t"}.items():
        monkeypatch.setenv(name, value)
    for name in ("ISSUE_KIND", "ISSUE_ORIGIN", "ISSUE_PERIOD"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(S, "_today", lambda: TODAY)
    monkeypatch.setattr(S, "_exists_in_database", lambda start: False)
    monkeypatch.setattr(S, "other_runs", lambda *_: [])
    return path


def outputs(path: Path) -> dict[str, str]:
    return dict(line.split("=", 1) for line in path.read_text(encoding="utf-8").splitlines())


def test_a_backup_with_nothing_in_its_way_writes_and_names_its_month(out: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert S.main([]) == 0
    assert outputs(out) == {"run": "true", "kind": "regulatory", "origin": "scheduled", "period": "2026-12"}
    assert capsys.readouterr().out.strip() == "slot: regulatory scheduled 2026-12: no issue yet and no earlier run: writing"


def test_an_issue_that_exists_ends_the_run_green_without_a_writer(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(S, "_exists_in_database", lambda start: True)
    assert S.main([]) == 0
    assert outputs(out)["run"] == "false"
    assert "the issue exists: nothing to write" in capsys.readouterr().out


def test_the_run_list_is_read_before_the_database(out: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A run that stores its issue and ends between the two readings is then seen by one of them: read the other way
    round, it would be gone from the run list and not yet looked for in the database, and a second issue is written."""
    asked: list[str] = []
    monkeypatch.setattr(S, "other_runs", lambda *_: asked.append("run list") or [])
    monkeypatch.setattr(S, "_exists_in_database", lambda start: bool(asked.append("database")))
    assert S.main([]) == 0
    assert asked == ["run list", "database"]
    # The other run stores its issue and ends right after the first reading, whichever that is. Read in this order it is
    # seen at least once; the other way round the database says "none" and then the run list says "ended".
    out.unlink()
    readings: list[str] = []

    def the_list(*_: object) -> list[dict]:
        readings.append("run list")
        return [run(DISPATCHED, 400, 40, **({} if len(readings) == 1 else {"status": "completed"}))]

    def the_database(start: object) -> bool:
        readings.append("database")
        return len(readings) > 1

    monkeypatch.setattr(S, "other_runs", the_list)
    monkeypatch.setattr(S, "_exists_in_database", the_database)
    assert S.main([]) == 0 and outputs(out)["run"] == "false"


def test_an_earlier_run_that_still_writes_ends_the_run_green_without_a_writer(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(S, "other_runs", lambda *_: [run(DISPATCHED, 400, 40)])
    assert S.main([]) == 0
    assert outputs(out)["run"] == "false"
    assert "an earlier scheduled run is running or waiting: nothing to write" in capsys.readouterr().out


def test_when_the_run_list_cannot_be_read_the_database_alone_decides(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """ADR-0109, decision 4: "If GitHub's run list cannot be read, the database's answer alone decides." """

    def broken(*_: object) -> list[dict]:
        raise OSError("https://api.github.com/secret-looking-address")

    monkeypatch.setattr(S, "other_runs", broken)
    assert S.main([]) == 0
    assert outputs(out)["run"] == "true"
    said = capsys.readouterr().out
    assert "the run list could not be read (OSError)" in said and "api.github.com" not in said
    monkeypatch.setattr(S, "_exists_in_database", lambda start: True)
    out.unlink()
    assert S.main([]) == 0 and outputs(out)["run"] == "false"


def test_when_the_database_cannot_be_read_the_run_fails_and_no_writer_starts(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Neither a silent "write" (a second issue) nor a silent "nothing to write" (no issue and a green run): the step
    fails, the writer job does not start, GitHub emails the owner, and the next backup asks again."""

    def broken(start: object) -> bool:
        raise RuntimeError("postgresql://user:password@host/db")

    monkeypatch.setattr(S, "_exists_in_database", broken)
    assert S.main([]) == 1
    assert outputs(out) == {"run": "false"}
    said = capsys.readouterr().out
    assert "stopped: a fault of the check (RuntimeError)" in said and "password" not in said


def test_without_the_databases_address_the_run_fails(out: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.undo()
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    monkeypatch.setenv("EVENT_NAME", "schedule")
    monkeypatch.delenv("INGEST_DATABASE_URL", raising=False)
    assert S.main([]) == 1
    assert outputs(out) == {"run": "false"}


def test_inputs_that_cannot_be_right_fail_the_run_and_reach_no_output(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("EVENT_NAME", "workflow_dispatch")
    monkeypatch.setenv("ISSUE_KIND", "regulatory")
    monkeypatch.setenv("ISSUE_ORIGIN", "scheduled")
    monkeypatch.setenv("ISSUE_PERIOD", "2026-11\nrun=true")
    assert S.main([]) == 1
    assert out.read_text(encoding="utf-8") == "run=false\n"
    assert "run=true" not in capsys.readouterr().out


def test_a_generated_start_writes_without_asking_anybody(out: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("EVENT_NAME", "workflow_dispatch")
    monkeypatch.setenv("ISSUE_KIND", "regulatory")
    monkeypatch.setenv("ISSUE_ORIGIN", "generated")
    monkeypatch.setattr(S, "_exists_in_database", lambda start: pytest.fail("not asked"))
    monkeypatch.setattr(S, "other_runs", lambda *_: pytest.fail("not asked"))
    assert S.main([]) == 0
    assert outputs(out) == {"run": "true", "kind": "regulatory", "origin": "generated", "period": ""}


# ── the writer job asks the database once more, inside its group (`again`) ─────────────────────────────────────────
@pytest.fixture
def writer_job(out: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """The writer job's first working step: the slot's checked kind, origin and month, and no run list."""
    for name, value in {"ISSUE_KIND": "regulatory", "ISSUE_ORIGIN": "scheduled", "ISSUE_PERIOD": "2026-12"}.items():
        monkeypatch.setenv(name, value)
    for name in ("EVENT_NAME", "GH_TOKEN", "GITHUB_RUN_ID", "GITHUB_RUN_NUMBER", "GITHUB_RUN_ATTEMPT"):
        monkeypatch.delenv(name)
    monkeypatch.setattr(S, "other_runs", lambda *_: pytest.fail("the writer job does not read the run list"))
    return out


def test_rerun_failed_jobs_of_an_old_scheduled_run_stores_no_second_issue(
    writer_job: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """"Re-run failed jobs" runs the writer job alone with the slot's old "yes". A backup has stored the month's
    issue since: the writer job's own question finds it, and every later step is skipped."""
    asked: list[S.Start] = []
    monkeypatch.setattr(S, "_exists_in_database", lambda start: asked.append(start) or True)
    assert S.main(["again"]) == 0
    assert outputs(writer_job) == {"written": "true"}
    assert asked == [S.Start("regulatory", "scheduled", DECEMBER)]
    assert capsys.readouterr().out.strip() == "newsletter: already written - nothing to do"


def test_rerun_all_jobs_that_passed_the_slot_still_stores_no_second_issue(
    out: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The end of the chain: an old run started again passes the slot while a newer run is writing (its old number
    makes it the earlier one). Its writer job waits in the group; the newer run stores the issue. Asked again inside
    the group, the answer is "written", and no second issue is stored."""
    monkeypatch.setenv("GITHUB_RUN_ATTEMPT", "2")
    monkeypatch.setattr(S, "other_runs", lambda *_: [run(BACKUP, 600, 60)])  # newer, and writing
    assert S.main([]) == 0
    said = outputs(out)
    assert said["run"] == "true"
    out.unlink()
    for name in ("KIND", "ORIGIN", "PERIOD"):
        monkeypatch.setenv(f"ISSUE_{name}", said[name.lower()])
    monkeypatch.setattr(S, "_exists_in_database", lambda start: True)
    assert S.main(["again"]) == 0
    assert outputs(out) == {"written": "true"}


def test_nothing_written_yet_lets_the_writer_job_go_on(writer_job: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert S.main(["again"]) == 0
    assert outputs(writer_job) == {"written": "false"}
    assert capsys.readouterr().out.strip() == "newsletter: not written yet - going on"


def test_a_database_that_cannot_be_read_fails_the_writer_job_before_anything_is_written(
    writer_job: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def broken(start: object) -> bool:
        raise OSError("an address that must not be printed")

    monkeypatch.setattr(S, "_exists_in_database", broken)
    assert S.main(["again"]) == 1
    assert not writer_job.exists()  # no output at all: the later steps are skipped because the step failed
    said = capsys.readouterr().out
    assert "stopped: a fault of the check (OSError)" in said and "address" not in said


@pytest.mark.parametrize("change", [
    {"ISSUE_ORIGIN": "generated"}, {"ISSUE_ORIGIN": ""}, {"ISSUE_KIND": "weekly"}, {"ISSUE_PERIOD": ""},
    {"ISSUE_PERIOD": "2026-12\nwritten=true"}, {"ISSUE_PERIOD": "2026-00"},
])
def test_the_writer_jobs_question_is_for_a_checked_scheduled_start_only(
    writer_job: Path, monkeypatch: pytest.MonkeyPatch, change: dict[str, str]
) -> None:
    for name, value in change.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(S, "_exists_in_database", lambda start: pytest.fail("not asked"))
    assert S.main(["again"]) == 1
    assert not writer_job.exists()


def test_any_other_word_is_not_a_command(writer_job: Path) -> None:
    assert S.main(["again", "x"]) == 2 and S.main(["slot"]) == 2
    assert not writer_job.exists()


# ── the run list's address ─────────────────────────────────────────────────────────────────────────────────────────
def test_the_run_list_is_asked_at_a_fixed_address_with_the_jobs_own_token(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[Any] = []

    class Answer:
        def __enter__(self) -> "Answer":
            return self

        def __exit__(self, *_: object) -> None:
            return None

        def read(self, *_: object) -> bytes:
            return b'{"workflow_runs": [{"id": 1}]}'

    def fake(request: Any, timeout: int) -> Answer:
        seen.append(request)
        return Answer()

    monkeypatch.setattr(S, "_OPENER", type("Opener", (), {"open": staticmethod(fake)}))
    since = dt.datetime(2027, 1, 1, 6, 30, tzinfo=dt.UTC)
    assert S.other_runs("owner/repo", since, "t0ken") == [{"id": 1}]
    (request,) = seen
    assert request.full_url.startswith("https://api.github.com/repos/owner/repo/actions/workflows/newsletter.yml/runs?")
    assert request.get_method() == "GET" and request.get_header("Authorization") == "Bearer t0ken"
    for repo in ("owner/repo/../../x", "owner", "owner/repo?x=1", "o wner/repo", ""):
        with pytest.raises(S.Stop):
            S.other_runs(repo, since, "t0ken")
    assert len(seen) == 1


def test_a_redirect_is_not_followed_so_the_token_goes_to_no_other_host(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Two servers of this machine: the first answers with a redirect to the second. The second must never be asked —
    a followed redirect would carry the job's token along. A refused redirect is a run list that cannot be read."""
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
            self.wfile.write(b'{"workflow_runs": []}')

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
            _real_other_runs("owner/repo", dt.datetime(2027, 1, 1, tzinfo=dt.UTC), "t0ken")
        assert asked == [("first", "Bearer t0ken")]
        # and the command, with the real reading in place of the fixture's: the database alone decides
        monkeypatch.setattr(S, "other_runs", _real_other_runs)
        assert S.main([]) == 0 and outputs(out)["run"] == "true"
        assert "the run list could not be read (HTTPError)" in capsys.readouterr().out
        assert [name for name, _ in asked] == ["first", "first"]
    finally:
        for server in (first, other):
            server.shutdown()
            server.server_close()
