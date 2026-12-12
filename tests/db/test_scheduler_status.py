"""ADR-0103 follow-up (CI database): scheduler.dispatch_log records GitHub's real answer — 204 accepted, another status
refused, none within 15 minutes failed — and the ingest job may read only the last outcomes, never the log itself."""

from __future__ import annotations

import psycopg


def _log(s, request_id: int, minutes_ago: int = 1) -> int:
    return s.rows(
        "insert into scheduler.dispatch_log (at, workflow, inputs, outcome, request_id)"
        " values (now() - make_interval(mins => %s), 'ingest.yml', '{\"part\": \"feeds\"}', 'sent', %s) returning id",
        (minutes_ago, request_id))[0][0]


def test_answers_are_copied_onto_the_log(s) -> None:
    s.admin()
    base = 900_000_000 + s.rows("select coalesce(max(id), 0) from net._http_response")[0][0]
    ok, refused, silent = _log(s, base + 1), _log(s, base + 2), _log(s, base + 3, minutes_ago=20)
    s.conn.execute("insert into net._http_response (id, status_code) values (%s, 204), (%s, 401)", (base + 1, base + 2))
    s.rows("select scheduler.record_responses()")
    rows = dict((i, (o, c)) for i, o, c in s.rows(
        "select id, outcome, status_code from scheduler.dispatch_log where id = any(%s)", ([ok, refused, silent],)))
    assert rows == {ok: ("accepted (204)", 204), refused: ("refused (401)", 401),
                    silent: ("failed: no answer within 15 minutes", None)}


def test_a_fresh_request_waits_for_its_answer(s) -> None:
    s.admin()
    waiting = _log(s, 999_999_999)
    s.rows("select scheduler.record_responses()")
    assert s.rows("select outcome, checked_at from scheduler.dispatch_log where id = %s", (waiting,)) == [("sent", None)]


def test_the_job_reads_the_last_outcomes_only(s) -> None:
    s.admin()
    _log(s, 999_999_998)
    s.role("ingest_writer")
    rows = s.rows("select workflow, part, outcome from scheduler.recent_dispatches(1)")
    assert rows == [("ingest.yml", "feeds", "sent")]
    s.refused("select count(*) from scheduler.dispatch_log")
    s.refused("select scheduler.record_responses()")


def test_no_site_account_reads_the_outcomes(s) -> None:
    owner = s.new_account()
    s.make_owner(owner)
    for become in (lambda: s.user(owner), lambda: s.role("anon"), lambda: s.role("ai_reader")):
        become()
        s.refused("select * from scheduler.recent_dispatches()", error=psycopg.errors.InsufficientPrivilege)
