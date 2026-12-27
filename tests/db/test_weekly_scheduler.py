"""SPEC-0020 REQ-2009 and AC-2017's scheduler part, PLAN-0011 T10, migration M3 (CI database): the Saturday entry — its
name, its time and the four inputs it passes, the week worked out when it fires and named by its Friday the way the
job names it (ingest/weekly_facts.py `last_finished_week`), so the `weekly-slot` job takes it as it is. The migration
only adds the entry: the monthly entry of the regulatory newsletter and the function `scheduler.dispatch` are as
20261224000200 left them (tests/db/test_newsletter_scheduler.py, unedited, asserts them in full), running the
migration a second time changes nothing, and no role of the site or of the job can reach the scheduler's entries."""

from __future__ import annotations

import datetime as dt
import pathlib

import pytest

from ingest import weekly_schedule
from ingest.weekly_facts import last_finished_week

ENTRY = "newsletter-weekly-0930-tbilisi"
MONTHLY = "newsletter-regulatory-0830-tbilisi"
MIGRATIONS = pathlib.Path(__file__).resolve().parents[2] / "supabase" / "migrations"
MONTHLY_MIGRATION = MIGRATIONS / "20261224000200_spec0019_newsletter_schedule.sql"


def text_of(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


def migration() -> str:
    files = sorted(MIGRATIONS.glob("*_spec0020_newsletter_weekly_schedule.sql"))
    assert len(files) == 1
    return text_of(files[0])


def entry(s) -> tuple[str, str]:
    s.admin()
    rows = s.rows("select schedule, command from cron.job where jobname = %s and active", (ENTRY,))
    assert len(rows) == 1
    return rows[0]


def fired(s, command: str) -> tuple[str, dict]:
    """Runs an entry's command as the scheduler does; the workflow and the inputs it logged. All of it is rolled back
    with the test, and pg_net sends a request only after a commit, so nothing leaves the database."""
    s.conn.execute(command)
    return s.rows("select workflow, inputs from scheduler.dispatch_log order by id desc limit 1")[0]


def test_the_weekly_entry_fires_on_saturdays_at_0930_tbilisi(s) -> None:
    assert entry(s)[0] == "30 5 * * 6"  # 05:30 UTC; day 6 of the week is Saturday


def test_the_entry_passes_the_four_inputs_for_the_last_finished_week(s) -> None:
    _, command = entry(s)
    now = s.rows("select now()")[0][0]
    assert fired(s, command) == ("newsletter.yml", {
        "kind": "weekly", "origin": "scheduled", "period": last_finished_week(now).friday.isoformat(), "request": ""})


MOMENTS = [
    ("2027-01-09 05:30+00", "2027-01-08"),  # the first scheduled letter: the week that ended the day before
    ("2027-01-02 05:30+00", "2027-01-01"),  # a week across the year end (26 December to 1 January)
    ("2027-01-09 00:00+00", "2027-01-08"),  # the first moment after the week
    ("2027-01-08 23:59+00", "2027-01-01"),  # a Friday that is not over is not a finished week
    ("2027-01-10 05:30+00", "2027-01-08"),  # fired a day late
    ("2027-01-13 05:30+00", "2027-01-08"),  # fired on a Wednesday
    ("2027-01-14 05:30+00", "2027-01-08"),  # ... and on a Thursday
    ("2027-02-27 05:30+00", "2027-02-26"),
    ("2028-03-04 05:30+00", "2028-03-03"),  # after a 29 February
]


@pytest.mark.parametrize("moment, friday", MOMENTS)
def test_the_week_is_worked_out_when_the_entry_fires(s, moment: str, friday: str) -> None:
    _, command = entry(s)
    assert command.count("now()") == 1
    assert fired(s, command.replace("now()", f"timestamptz '{moment}'"))[1]["period"] == friday


@pytest.mark.parametrize("moment, friday", MOMENTS)
def test_the_job_takes_the_week_the_entry_names(s, moment: str, friday: str) -> None:
    """The inputs as the entry sends them, read by the `weekly-slot` job's own code at that moment: the same week as a
    backup (which has no inputs) works out for itself."""
    _, command = entry(s)
    inputs = fired(s, command.replace("now()", f"timestamptz '{moment}'"))[1]
    at = dt.datetime.fromisoformat(moment.replace("+00", "+00:00"))
    env = {"EVENT_NAME": "workflow_dispatch", "ISSUE_KIND": inputs["kind"], "ISSUE_ORIGIN": inputs["origin"],
           "ISSUE_PERIOD": inputs["period"]}
    start = weekly_schedule.read_start(env, at)
    assert start == weekly_schedule.read_start({"EVENT_NAME": "schedule"}, at)
    assert start.period is not None and start.period[1].isoformat() == friday == last_finished_week(at).friday.isoformat()


def test_the_two_newsletter_entries_stand_side_by_side(s) -> None:
    """One entry a kind and no third; the monthly one is word for word the one of 20261224000200."""
    s.admin()
    rows = s.rows("select jobname, schedule, command, active from cron.job where command like %s order by jobname",
                  ("%newsletter.yml%",))
    assert [(name, schedule, active) for name, schedule, _, active in rows] == [
        (MONTHLY, "30 4 3 * *", True), (ENTRY, "30 5 * * 6", True)]
    assert rows[0][2] == text_of(MONTHLY_MIGRATION).split("$$")[3]
    assert "regulatory" not in rows[1][2] and "weekly" not in rows[0][2]


def test_the_migration_does_not_change_the_function(s) -> None:
    """M3 "The function `scheduler.dispatch` is not changed": its stored text is the one of 20261224000200, and the
    migration's own statements are one call of `cron.schedule` and nothing else."""
    s.admin()
    assert s.rows("select prosrc from pg_proc where oid = 'scheduler.dispatch(text, jsonb)'::regprocedure") == [
        (text_of(MONTHLY_MIGRATION).split("$$")[1],)]
    statements = "\n".join(line for line in migration().splitlines() if not line.lstrip().startswith("--")).lower()
    for word in ("create ", "alter ", "drop ", "grant ", "revoke ", "delete ", "update ", "insert ", "unschedule", "vault", "net."):
        assert word not in statements, word
    assert statements.count("cron.schedule(") == 1 and statements.count(";") == 1


def test_run_a_second_time_the_migration_changes_nothing(s) -> None:
    s.admin()
    before = s.rows("select jobid, jobname, schedule, command, active from cron.job order by jobid")
    s.conn.execute(migration())
    assert s.rows("select jobid, jobname, schedule, command, active from cron.job order by jobid") == before


@pytest.mark.parametrize("who", ["owner", "viewer", "anon", "ingest_writer", "ai_reader"])
def test_no_role_of_the_site_can_reach_the_entry(s, who: str) -> None:
    """Not read, not stopped, not replaced by an entry of the same name — and the function it calls stays closed."""
    if who in ("owner", "viewer"):
        uid = s.new_account()
        if who == "owner":
            s.make_owner(uid)
        s.user(uid)
    else:
        s.role(who)
    s.refused("select count(*) from cron.job")
    s.refused("select cron.unschedule(%s)", (ENTRY,))
    s.refused("select cron.schedule(%s, '30 5 * * 6', 'select 1')", (ENTRY,))
    s.refused("select scheduler.dispatch('newsletter.yml', '{\"kind\": \"weekly\"}'::jsonb)")
    assert entry(s)[0] == "30 5 * * 6"
