"""ADR-0109, SPEC-0019 REQ-1903 and AC-1910's scheduler part (CI database): the monthly entry — its name, its time and
the four inputs it passes, the period worked out when it fires; `scheduler.dispatch` starts `newsletter.yml` beside the
two workflows it already started and no other; no account of the site and no job role can call it."""

from __future__ import annotations

import datetime as dt

import psycopg
import pytest

ENTRY = "newsletter-regulatory-0830-tbilisi"
SECRET = "select count(*) from vault.decrypted_secrets where name = 'github_dispatch_token'"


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


def test_the_monthly_entry_fires_on_the_third_at_0830_tbilisi(s) -> None:
    assert entry(s)[0] == "30 4 3 * *"


def test_the_entry_passes_the_four_inputs_for_the_previous_month(s) -> None:
    _, command = entry(s)
    today = s.rows("select (now() at time zone 'UTC')::date")[0][0]
    previous = today.replace(day=1) - dt.timedelta(days=1)
    assert fired(s, command) == ("newsletter.yml", {
        "kind": "regulatory", "origin": "scheduled", "period": f"{previous:%Y-%m}", "request": ""})


@pytest.mark.parametrize("moment, period", [
    ("2027-01-03 04:30+00", "2026-12"),  # the first automatic issue: across the year end
    ("2027-03-03 04:30+00", "2027-02"),
    ("2027-03-31 23:59+00", "2027-02"),  # a day the month before does not have
])
def test_the_period_is_worked_out_when_the_entry_fires(s, moment: str, period: str) -> None:
    _, command = entry(s)
    assert command.count("now()") == 1
    assert fired(s, command.replace("now()", f"timestamptz '{moment}'"))[1]["period"] == period


@pytest.mark.parametrize("workflow", ["newsletter.yml", "ingest.yml", "digest.yml"])
def test_the_three_workflows_are_accepted(s, workflow: str) -> None:
    s.admin()
    if s.rows(SECRET)[0][0]:
        return  # a database that has the secret is not this test's case
    before = s.rows("select count(*) from net.http_request_queue")[0][0]
    assert s.rows("select scheduler.dispatch(%s)", (workflow,)) == [("skipped",)]
    assert s.rows("select workflow, inputs, outcome, request_id from scheduler.dispatch_log order by id desc limit 1") == [
        (workflow, {}, "skipped: no secret", None)]
    assert s.rows("select count(*) from net.http_request_queue")[0][0] == before


@pytest.mark.parametrize("workflow", ["regenerate.yml", "migrate.yml", "newsletter.yaml", "newsletter.yml/../gates.yml", ""])
def test_any_other_name_is_refused(s, workflow: str) -> None:
    s.admin()
    s.refused("select scheduler.dispatch(%s)", (workflow,), error=psycopg.errors.RaiseException)


def test_with_a_secret_the_request_goes_to_the_newsletter_workflow(s) -> None:
    s.admin()
    if s.rows(SECRET)[0][0]:
        return  # never touch a real one
    s.conn.execute("select vault.create_secret('placeholder', 'github_dispatch_token')")
    assert s.rows("select scheduler.dispatch('newsletter.yml', '{\"kind\": \"regulatory\"}'::jsonb)") == [("sent",)]
    outcome, request_id = s.rows("select outcome, request_id from scheduler.dispatch_log order by id desc limit 1")[0]
    assert outcome == "sent"
    assert s.rows("select url, convert_from(body, 'UTF8')::jsonb from net.http_request_queue where id = %s", (request_id,)) == [
        ("https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/newsletter.yml/dispatches",
         {"ref": "main", "inputs": {"kind": "regulatory"}})]


def test_the_function_keeps_its_security_settings(s) -> None:
    s.admin()
    assert s.rows("select prosecdef, proconfig from pg_proc where oid = 'scheduler.dispatch(text, jsonb)'::regprocedure") == [
        (True, ['search_path=""'])]


@pytest.mark.parametrize("who", ["owner", "viewer", "anon", "ingest_writer", "ai_reader"])
def test_no_role_of_the_site_can_start_the_newsletter(s, who: str) -> None:
    if who in ("owner", "viewer"):
        uid = s.new_account()
        if who == "owner":
            s.make_owner(uid)
        s.user(uid)
    else:
        s.role(who)
    s.refused("select scheduler.dispatch('newsletter.yml')")
    s.admin()
    role = "authenticated" if who in ("owner", "viewer") else who
    assert s.rows("select has_function_privilege(%s::name, 'scheduler.dispatch(text, jsonb)', 'execute')", (role,)) == [(False,)]
