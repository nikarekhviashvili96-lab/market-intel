"""PLAN-0011 T9 (SPEC-0020 REQ-2009, AC-2010): "should this weekly start write?" — one case per state of AC-2010, the
week a start stands for, and what happens when the run list or the database cannot be read. The regulatory kind's own
question (tests/test_newsletter_schedule.py) is not touched: the weekly's stands beside it."""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Any

import pytest

from ingest import newsletter_schedule as S
from ingest import weekly_schedule as W
from ingest.weekly_facts import Week

NOW = dt.datetime(2027, 1, 9, 7, 30, tzinfo=dt.UTC)  # a Saturday, the first backup's time
WEEK = (dt.date(2027, 1, 2), dt.date(2027, 1, 8))  # Saturday to Friday, as ingest/weekly.py stores a letter's period
BACKUP = "newsletter weekly scheduled backup"
DISPATCHED = "newsletter weekly scheduled 2027-01-08"
OWN = {"id": 500, "run_number": 50}


def run(title: str, id_: int, number: int, status: str = "in_progress", conclusion: str | None = None,
        event: str | None = None) -> dict:
    event = event or ("schedule" if title.endswith(" backup") else "workflow_dispatch")
    return {"id": id_, "run_number": number, "display_title": title, "status": status, "conclusion": conclusion,
            "event": event}


def decide(*, origin: str = "scheduled", exists: bool = False, runs: list[Any] | None = ()) -> bool:
    return W.should_write(origin, friday=WEEK[1], exists=exists, runs=None if runs is None else list(runs),
                          own_id=OWN["id"], own_number=OWN["run_number"])


def test_a_scheduled_run_that_names_another_week_is_not_in_the_way() -> None:
    """REQ-2009: "the scheduled weekly issue of that week … is not being written". A start by hand with the origin
    "scheduled" for an older week must not cost this week its letter at the last backup. A name without a week (a
    backup, a dispatch with no period) stands for the last finished week and counts."""
    assert decide(runs=[run("newsletter weekly scheduled 2027-01-01", 400, 40)])
    assert decide(runs=[run("newsletter weekly scheduled 2026-12-25", 400, 40, status="queued")])
    assert not decide(runs=[run("newsletter weekly scheduled 2027-01-08", 400, 40)])
    assert not decide(runs=[run("newsletter weekly scheduled", 400, 40)])
    assert not decide(runs=[run(BACKUP, 400, 40)])
    # what is no day written as a day is no other week: it counts
    assert not decide(runs=[run("newsletter weekly scheduled 2027-01-01 x", 400, 40)])
    assert not decide(runs=[run("newsletter weekly scheduled last week", 400, 40)])


# ── AC-2010, one case per state ────────────────────────────────────────────────────────────────────────────────────
def test_a_scheduled_letter_of_the_week_exists_so_nothing_is_written() -> None:
    assert not decide(exists=True)
    assert not decide(exists=True, runs=None)


def test_a_scheduled_letter_of_the_week_is_being_written_so_nothing_is_written() -> None:
    assert not decide(runs=[run(DISPATCHED, 400, 40)])
    assert not decide(runs=[run("newsletter weekly scheduled", 400, 40, status="queued")])  # dispatched with no period
    assert not decide(runs=[run(BACKUP, 400, 40, status="waiting")])


def test_none_exists_so_one_is_written_whatever_the_other_kind_and_other_starts_hold() -> None:
    assert decide(runs=[])
    assert decide(runs=[run("newsletter regulatory scheduled backup", 400, 40)])  # the monthly issue, on a Saturday the 3rd
    assert decide(runs=[run("newsletter regulatory scheduled 2027-03", 400, 40)])
    assert decide(runs=[run("newsletter weekly generated 2027-01-08", 400, 40)])
    assert decide(runs=[run("newsletter weekly-facts generated 2026-12-18", 400, 40)])
    assert decide(runs=[run("newsletter weekly scheduledx", 400, 40)])  # the words, not a beginning of a word


def test_the_first_start_never_wrote_so_the_first_backup_writes_and_the_second_does_not() -> None:
    lost = [run(DISPATCHED, 300, 30, status="completed", conclusion="cancelled")]
    failed = [run(DISPATCHED, 300, 30, status="completed", conclusion="failure")]
    assert decide(runs=lost) and decide(runs=failed)  # the first backup
    assert not decide(exists=True, runs=lost)  # the second backup, after the first one stored the letter
    assert not decide(runs=[*lost, run(BACKUP, 400, 40)])  # the second backup, while the first one still writes


def test_only_an_earlier_run_of_our_own_events_is_in_the_way() -> None:
    assert decide(runs=[run(BACKUP, 600, 60)])  # started after this one: it sees this one and writes nothing
    assert decide(runs=[run(BACKUP, OWN["id"], OWN["run_number"])])  # this run itself
    assert decide(runs=[run(BACKUP, 400, 40, event="pull_request")])  # a fork's run under any name
    assert decide(runs=["text", None, {"display_title": 7}])  # what is no run is no run


def test_a_generated_start_always_writes_and_an_unknown_origin_is_refused() -> None:
    assert decide(origin="generated", exists=True, runs=[run(DISPATCHED, 400, 40)])
    with pytest.raises(S.Stop):
        decide(origin="")


# ── the week a start stands for ────────────────────────────────────────────────────────────────────────────────────
def start(now: dt.datetime = NOW, **env: str) -> S.Start:
    return W.read_start({"EVENT_NAME": "workflow_dispatch", "ISSUE_KIND": "weekly", "ISSUE_ORIGIN": "scheduled", **env},
                        now)


def test_a_backup_is_the_weekly_kind_and_stands_for_the_week_that_ended_the_day_before() -> None:
    assert W.read_start({"EVENT_NAME": "schedule"}, NOW) == S.Start("weekly", "scheduled", WEEK)
    # a backup has no inputs, and whatever stands in their place is not read
    env = {"EVENT_NAME": "schedule", "ISSUE_KIND": "regulatory", "ISSUE_ORIGIN": "generated", "ISSUE_PERIOD": "2020-01-03"}
    assert W.read_start(env, NOW) == S.Start("weekly", "scheduled", WEEK)
    assert W.KIND == "weekly" and W.WORKFLOW == S.WORKFLOW == "newsletter.yml"


def test_the_period_asked_for_is_saturday_to_friday() -> None:
    """The two values `ingest/weekly.py` stores a letter under (`week.start.date()`, `week.friday`; what it stores is
    tests/test_weekly_run.py's to prove): the question's period is worked out the same way."""
    week = Week(WEEK[1])
    assert W.read_start({"EVENT_NAME": "schedule"}, NOW).period == (week.start.date(), week.friday) == WEEK
    assert start(ISSUE_PERIOD="2027-01-08").period == (week.start.date(), week.friday)


def test_a_dispatched_scheduled_start_names_its_weeks_friday_or_none_for_the_last_finished_week() -> None:
    assert start(ISSUE_PERIOD="2027-01-08") == S.Start("weekly", "scheduled", WEEK)
    assert start(ISSUE_PERIOD="") == start() == S.Start("weekly", "scheduled", WEEK)
    assert start(ISSUE_PERIOD="2027-01-01").period == (dt.date(2026, 12, 26), dt.date(2027, 1, 1))
    # a Friday evening is not yet the end of its week; the Saturday's first minute is
    assert start(dt.datetime(2027, 1, 8, 23, 59, tzinfo=dt.UTC)).period == (dt.date(2026, 12, 26), dt.date(2027, 1, 1))
    assert start(dt.datetime(2027, 1, 9, 0, 0, tzinfo=dt.UTC)).period == WEEK


def test_a_generated_start_has_no_period_here() -> None:
    assert start(ISSUE_ORIGIN="generated", ISSUE_PERIOD="2027-01-08") == S.Start("weekly", "generated", None)


@pytest.mark.parametrize("env", [
    {"EVENT_NAME": "push"}, {"EVENT_NAME": ""}, {"ISSUE_KIND": "regulatory"}, {"ISSUE_KIND": "weekly-facts"},
    {"ISSUE_KIND": "weekly; id"}, {"ISSUE_KIND": ""}, {"ISSUE_ORIGIN": "manual"}, {"ISSUE_ORIGIN": ""},
    {"ISSUE_PERIOD": "2027-01"}, {"ISSUE_PERIOD": "2027-01-07"}, {"ISSUE_PERIOD": "2027-01-15"},
    {"ISSUE_PERIOD": "2027-02-30"}, {"ISSUE_PERIOD": "2027-01-08\nrun=true"}, {"ISSUE_PERIOD": " 2027-01-08"},
    {"ISSUE_PERIOD": "8 January 2027"},
])
def test_inputs_that_cannot_be_right_stop_the_check(env: dict[str, str]) -> None:
    with pytest.raises(S.Stop):
        start(**env)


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
    monkeypatch.setattr(W, "_now", lambda: NOW)
    monkeypatch.setattr(W, "_exists_in_database", lambda start: False)
    monkeypatch.setattr(W, "other_runs", lambda *_: [])
    return path


def outputs(path: Path) -> dict[str, str]:
    return dict(line.split("=", 1) for line in path.read_text(encoding="utf-8").splitlines())


def test_a_backup_with_nothing_in_its_way_writes_and_names_its_week(out: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert W.main([]) == 0
    assert outputs(out) == {"run": "true", "kind": "weekly", "origin": "scheduled", "period": "2027-01-08"}
    assert capsys.readouterr().out.strip() == (
        "weekly-slot: weekly scheduled 2027-01-08: no letter yet and no earlier run: writing")


def test_a_letter_that_exists_ends_the_run_green_without_a_writer(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list[S.Start] = []
    monkeypatch.setattr(W, "_exists_in_database", lambda start: asked.append(start) or True)
    assert W.main([]) == 0
    assert outputs(out)["run"] == "false"
    assert asked == [S.Start("weekly", "scheduled", WEEK)]  # this kind and this week, Saturday to Friday
    assert "the letter exists: nothing to write" in capsys.readouterr().out


def test_the_database_is_asked_with_the_regulatory_kinds_own_question(monkeypatch: pytest.MonkeyPatch) -> None:
    """One question for both kinds (`newsletter_schedule.SQL_EXISTS`: a good scheduled issue of the kind and period)."""
    asked: list[S.Start] = []
    monkeypatch.setattr(S, "_exists_in_database", lambda start: asked.append(start) or True)
    assert W._exists_in_database(S.Start("weekly", "scheduled", WEEK)) is True
    assert asked == [S.Start("weekly", "scheduled", WEEK)]
    for wrong in (S.Start("regulatory", "scheduled", WEEK), S.Start("weekly", "generated", WEEK),
                  S.Start("weekly", "scheduled", None)):
        with pytest.raises(S.Stop):
            W._exists_in_database(wrong)
    assert len(asked) == 1


def test_the_run_list_is_read_before_the_database(out: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A run that stores its letter and ends between the two readings is then seen by one of them."""
    asked: list[str] = []
    monkeypatch.setattr(W, "other_runs", lambda *_: asked.append("run list") or [])
    monkeypatch.setattr(W, "_exists_in_database", lambda start: bool(asked.append("database")))
    assert W.main([]) == 0
    assert asked == ["run list", "database"]


def test_an_earlier_run_that_still_writes_ends_the_run_green_without_a_writer(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(W, "other_runs", lambda *_: [run(DISPATCHED, 400, 40)])
    assert W.main([]) == 0
    assert outputs(out)["run"] == "false"
    assert "an earlier scheduled run is running or waiting: nothing to write" in capsys.readouterr().out


def test_the_monthly_issues_run_does_not_hold_the_weekly_back(out: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A Saturday the 3rd: the monthly run is writing. The weekly start passes its slot and waits in the writers' group."""
    monkeypatch.setattr(W, "other_runs", lambda *_: [run("newsletter regulatory scheduled 2027-03", 400, 40)])
    assert W.main([]) == 0 and outputs(out)["run"] == "true"


def test_when_the_run_list_cannot_be_read_the_database_alone_decides(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def broken(*_: object) -> list[dict]:
        raise OSError("https://api.github.com/an-address-that-must-not-be-printed")

    monkeypatch.setattr(W, "other_runs", broken)
    assert W.main([]) == 0
    assert outputs(out)["run"] == "true"
    said = capsys.readouterr().out
    assert "the run list could not be read (OSError)" in said and "api.github.com" not in said
    monkeypatch.setattr(W, "_exists_in_database", lambda start: True)
    out.unlink()
    assert W.main([]) == 0 and outputs(out)["run"] == "false"


def test_when_the_database_cannot_be_read_the_run_fails_and_no_writer_starts(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def broken(start: object) -> bool:
        raise RuntimeError("an address that must not be printed")

    monkeypatch.setattr(W, "_exists_in_database", broken)
    assert W.main([]) == 1
    assert outputs(out) == {"run": "false"}
    said = capsys.readouterr().out
    assert "stopped: a fault of the check (RuntimeError)" in said and "address" not in said


def test_without_the_databases_address_the_run_fails(out: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.undo()
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    monkeypatch.setenv("EVENT_NAME", "schedule")
    monkeypatch.setenv("GITHUB_REPOSITORY", "owner/repo")
    monkeypatch.setenv("GITHUB_RUN_ID", "500")
    monkeypatch.setenv("GITHUB_RUN_NUMBER", "50")
    monkeypatch.setattr(W, "other_runs", lambda *_: [])
    monkeypatch.delenv("INGEST_DATABASE_URL", raising=False)
    assert W.main([]) == 1
    assert outputs(out) == {"run": "false"}


def test_inputs_that_cannot_be_right_fail_the_run_and_reach_no_output(
    out: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("EVENT_NAME", "workflow_dispatch")
    monkeypatch.setenv("ISSUE_KIND", "weekly")
    monkeypatch.setenv("ISSUE_ORIGIN", "scheduled")
    monkeypatch.setenv("ISSUE_PERIOD", "2027-01-08\nrun=true")
    assert W.main([]) == 1
    assert out.read_text(encoding="utf-8") == "run=false\n"
    assert "run=true" not in capsys.readouterr().out


def test_a_generated_start_writes_without_asking_anybody(out: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("EVENT_NAME", "workflow_dispatch")
    monkeypatch.setenv("ISSUE_KIND", "weekly")
    monkeypatch.setenv("ISSUE_ORIGIN", "generated")
    monkeypatch.setattr(W, "_exists_in_database", lambda start: pytest.fail("not asked"))
    monkeypatch.setattr(W, "other_runs", lambda *_: pytest.fail("not asked"))
    assert W.main([]) == 0
    assert outputs(out) == {"run": "true", "kind": "weekly", "origin": "generated", "period": ""}


# ── the writer job asks the database once more, inside its group (`again`) ─────────────────────────────────────────
@pytest.fixture
def writer_job(out: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """The `weekly` job's first working step: the slot's checked kind, origin and week, and no run list."""
    for name, value in {"ISSUE_KIND": "weekly", "ISSUE_ORIGIN": "scheduled", "ISSUE_PERIOD": "2027-01-08"}.items():
        monkeypatch.setenv(name, value)
    for name in ("EVENT_NAME", "GH_TOKEN", "GITHUB_RUN_ID", "GITHUB_RUN_NUMBER", "GITHUB_RUN_ATTEMPT"):
        monkeypatch.delenv(name)
    monkeypatch.setattr(W, "other_runs", lambda *_: pytest.fail("the writer job does not read the run list"))
    return out


def test_rerun_failed_jobs_of_an_old_scheduled_run_stores_no_second_letter(
    writer_job: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Days later "Re-run failed jobs" runs the `weekly` job alone with the slot's old yes and its old week: the
    question is about that week, not about the week that ended last."""
    asked: list[S.Start] = []
    monkeypatch.setattr(W, "_exists_in_database", lambda start: asked.append(start) or True)
    monkeypatch.setattr(W, "_now", lambda: NOW + dt.timedelta(days=20))
    assert W.main(["again"]) == 0
    assert outputs(writer_job) == {"written": "true"}
    assert asked == [S.Start("weekly", "scheduled", WEEK)]
    assert capsys.readouterr().out.strip() == "weekly: already written - nothing to do"


def test_a_second_run_that_passed_the_slot_still_stores_no_second_letter(
    out: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The end of the chain: what the slot hands on is what the `weekly` job asks with, inside the group."""
    assert W.main([]) == 0
    said = outputs(out)
    assert said["run"] == "true"
    out.unlink()
    for name in ("KIND", "ORIGIN", "PERIOD"):
        monkeypatch.setenv(f"ISSUE_{name}", said[name.lower()])
    monkeypatch.setattr(W, "_exists_in_database", lambda start: True)
    assert W.main(["again"]) == 0
    assert outputs(out) == {"written": "true"}


def test_nothing_written_yet_lets_the_writer_job_go_on(writer_job: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert W.main(["again"]) == 0
    assert outputs(writer_job) == {"written": "false"}
    assert capsys.readouterr().out.strip() == "weekly: not written yet - going on"


def test_a_database_that_cannot_be_read_fails_the_writer_job_before_anything_is_written(
    writer_job: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def broken(start: object) -> bool:
        raise OSError("an address that must not be printed")

    monkeypatch.setattr(W, "_exists_in_database", broken)
    assert W.main(["again"]) == 1
    assert not writer_job.exists()  # no output at all: the later steps are skipped because the step failed
    said = capsys.readouterr().out
    assert "stopped: a fault of the check (OSError)" in said and "address" not in said


@pytest.mark.parametrize("change", [
    {"ISSUE_ORIGIN": "generated"}, {"ISSUE_ORIGIN": ""}, {"ISSUE_KIND": "regulatory"}, {"ISSUE_KIND": "weekly-facts"},
    {"ISSUE_PERIOD": ""}, {"ISSUE_PERIOD": "2027-01-08\nwritten=true"}, {"ISSUE_PERIOD": "2027-01-07"},
    {"ISSUE_PERIOD": "2027-01"},
])
def test_the_writer_jobs_question_is_for_a_checked_scheduled_start_only(
    writer_job: Path, monkeypatch: pytest.MonkeyPatch, change: dict[str, str]
) -> None:
    for name, value in change.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(W, "_exists_in_database", lambda start: pytest.fail("not asked"))
    assert W.main(["again"]) == 1
    assert not writer_job.exists()


def test_any_other_word_is_not_a_command(writer_job: Path) -> None:
    assert W.main(["again", "x"]) == 2 and W.main(["slot"]) == 2
    assert not writer_job.exists()


def test_the_regulatory_kinds_question_is_as_it_was() -> None:
    """The weekly's file adds a kind beside it and changes nothing of it."""
    assert S.KINDS == ("regulatory",) and S.BACKUP_KIND == "regulatory"
    with pytest.raises(S.Stop):
        S.should_write("scheduled", "weekly", exists=False, runs=[], own_id=1, own_number=1)
