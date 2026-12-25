"""PLAN-0006 T9 (SPEC-0019 REQ-1902, REQ-1908; AC-1918 "no other request"), CI database: a whole run of the newsletter's
two commands as the job's role, on the real tables. The run without a database is tests/test_newsletter_run.py."""

from __future__ import annotations

import datetime as dt
import uuid
from contextlib import nullcontext
from pathlib import Path

import pytest

from ingest import newsletter
from ingest.newsletter_terms import NOT_SUMMARISED
from tests import newsletter_run as fixture
from tests.newsletter_run import ITEMS, READ, TODAY, UNREAD, WITHHELD, answer, execution


@pytest.fixture
def job(s, monkeypatch: pytest.MonkeyPatch):
    """The Radar items are stored and the commands use the test's transaction, as the job's role."""
    s.admin()
    run = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
        " values (%s, 'eba', now(), now(), 'success', 4)", (run,))
    for i in ITEMS:
        s.conn.execute(
            "insert into markets.feed_items (link, source_id, kind, title, publisher, category, published_at, as_of,"
            " run_id) values (%s, %s, 'radar', %s, %s, %s, %s, now(), %s)",
            (i.link, i.source_id, i.title, i.publisher, i.category, i.published_at, run))
    s.role("ingest_writer")
    monkeypatch.setattr(newsletter, "_connect", lambda: nullcontext(s.conn))
    fixture.give_inputs(monkeypatch)
    return s


def test_the_items_of_a_month_are_the_radars_from_its_first_second_to_its_last(job) -> None:
    job.admin()
    run = job.rows("select run_id from core.job_runs limit 1")[0][0]
    for name, kind, at in (
            ("before", "radar", "2025-10-31 23:59:59+00"), ("first", "radar", "2025-11-01 00:00:00+00"),
            ("news", "news", "2025-11-15 12:00:00+00"), ("last", "radar", "2025-11-30 23:59:59+00"),
            ("after", "radar", "2025-12-01 00:00:00+00")):
        job.conn.execute(
            "insert into markets.feed_items (link, source_id, kind, title, publisher, category, published_at, as_of,"
            " run_id) values (%s, 'eba', %s, 'A hand-made title', 'EBA', 'report', %s, now(), %s)",
            (f"https://www.eba.europa.eu/{name}", kind, at, run))
    job.role("ingest_writer")
    request = newsletter.Request("", "regulatory", "scheduled", dt.date(2025, 11, 1), dt.date(2025, 11, 30))
    assert [i.link.rpartition("/")[2] for i in newsletter.load_items(job.conn, request)] == ["first", "last"]


def test_the_skip_reads_the_earlier_issues_and_what_they_summarised(job) -> None:
    """SPEC-0022 REQ-2203 on the real tables: a good issue of the kind had the items stored before it was asked for; a
    copy of a title it summarised goes too; a refused issue and one of the other kind count for nothing."""
    job.admin()
    run = job.rows("select run_id from core.job_runs limit 1")[0][0]
    for name, title, at, stored in (
            ("had", "A had title", "2025-11-05", "2025-11-05"), ("late", "A late title", "2025-11-06", "2025-11-20"),
            ("copy", "a HAD title.", "2025-11-18", "2025-11-18"), ("new", "A new title", "2025-11-19", "2025-11-19")):
        job.conn.execute(
            "insert into markets.feed_items (link, source_id, kind, title, publisher, category, published_at, as_of,"
            " run_id) values (%s, 'eba', 'radar', %s, 'EBA', 'report', %s, %s, %s)",
            (f"https://www.eba.europa.eu/{name}", title, f"{at} 12:00+00", f"{stored} 12:00+00", run))
    for kind, status, start, end in (("regulatory", "ok", "2025-11-01", "2025-11-10"),
                                     ("regulatory", "rejected", "2025-11-01", "2025-11-30"),
                                     ("weekly", "ok", "2025-11-01", "2025-11-30")):
        row = job.rows("insert into markets.issue_requests (kind, period_start, period_end, origin, created_at)"
                       " values (%s, %s, %s, 'generated', '2025-11-10 10:00+00') returning id", (kind, start, end))[0][0]
        issue = job.rows(
            "insert into markets.issues (request_id, kind, period_start, period_end, origin, status, reason, model,"
            " title, body) values (%s, %s, %s, %s, 'generated', %s, %s, 'm', 'T', '{}') returning id",
            (row, kind, start, end, status, None if status == "ok" else "a reason"))[0][0]
        link = "https://www.eba.europa.eu/" + ("had" if status == "ok" and kind == "regulatory" else "new")
        job.conn.execute(
            "insert into markets.issue_sources (issue_id, position, item_link, url, source, was_read, read_at, length,"
            " fingerprint, used) values (%s, 1, %s, %s, 'page', true, now(), 9, %s, true)", (issue, link, link, "0" * 64))
    job.role("ingest_writer")
    request = newsletter.Request("", "regulatory", "generated", dt.date(2025, 11, 1), dt.date(2025, 11, 30), skip=True)
    items = newsletter.load_items(job.conn, request)
    new, left_out = newsletter.leave_out(job.conn, request, items)
    assert ([i.link.rpartition("/")[2] for i in new], left_out) == (["late", "new"], 2)


def prepare(tmp: Path) -> int:
    return newsletter.main(["prepare", str(tmp / "writer"), str(tmp / "state.json")])


def guard(tmp: Path, given: object) -> int:
    return newsletter.main(["guard", str(tmp / "state.json"), execution(tmp / "execution.json", given)])


def test_a_hand_start_without_a_request_id_stores_its_own_request(
        job, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    fixture.answer_the_web(monkeypatch)
    assert prepare(tmp_path) == 0
    assert job.rows("select kind, origin, period_start, period_end, focus, links, created_by"
                    " from markets.issue_requests") == [
        ("regulatory", "generated", TODAY - dt.timedelta(days=29), TODAY, [], [], None)]


def test_a_good_issue_and_its_reading_records_with_no_other_request(
        job, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    asked = fixture.answer_the_web(monkeypatch)
    assert prepare(tmp_path) == 0
    assert sorted(asked) == sorted([*READ, UNREAD])
    fixture.refuse_network(monkeypatch)
    assert guard(tmp_path, answer()) == 0
    (row,) = job.rows(
        "select i.status, i.reason, i.model, i.title, i.kind, i.origin, i.period_end, i.request_id = r.id,"
        " jsonb_array_length(i.body -> 'topics'), i.body -> 'counts', jsonb_array_length(i.shortlist),"
        " i.usage ->> 'pages', i.facts from markets.issues i, markets.issue_requests r")
    start = TODAY - dt.timedelta(days=29)
    assert row == ("ok", None, "claude-sonnet-test", newsletter.title(start, TODAY), "regulatory", "generated", TODAY,
                   True, 2, {"read": 2, "not_read": 1, "withheld": 1}, 3, "2", None)
    records = job.rows("select position, item_link, source, was_read, used, length > 400, reason"
                       " from markets.issue_sources order by position")
    assert [r[0] for r in records] == [1, 2, 3, 4]
    assert {r[1]: r[2:6] for r in records} == {
        **{link: ("page", True, True, True) for link in READ},
        UNREAD: ("page", False, False, None), WITHHELD: ("page", False, False, None)}
    assert records[3][6] == NOT_SUMMARISED


def test_a_refused_issue_is_stored_with_its_reason(job, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    fixture.answer_the_web(monkeypatch)
    prepare(tmp_path)
    bad = answer()
    bad["items"][1]["summary"] = "The buffer is 41.35% of capital. It binds at once."
    assert guard(tmp_path, bad) == 1
    assert guard(tmp_path, None) == 1  # no answer: no body
    rows = job.rows("select status, reason like '%%numbers%%', body is null from markets.issues order by id", ())
    assert rows == [("rejected", True, False), ("rejected", False, True)]
    assert job.rows("select count(*) from markets.issue_sources where used") == [(0,)]


def test_a_run_with_nothing_read_is_stored_as_refused(job, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    fixture.answer_the_web(monkeypatch, dict.fromkeys([*READ, UNREAD], "short"))
    assert prepare(tmp_path) == 1
    assert job.rows("select status, model, body from markets.issues") == [("rejected", None, None)]


def test_a_stored_request_is_used_and_no_second_one_is_made(
        job, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    job.admin()
    (rid,), = job.rows(
        "insert into markets.issue_requests (kind, origin, period_start, period_end, focus, created_by)"
        " values ('regulatory', 'generated', %s, %s, '{Resolution}', %s) returning id",
        (TODAY - dt.timedelta(days=29), TODAY, uuid.uuid4()))
    job.role("ingest_writer")
    fixture.answer_the_web(monkeypatch)
    fixture.give_inputs(monkeypatch, request=str(rid))
    assert prepare(tmp_path) == 0 and guard(tmp_path, answer()) == 0
    assert job.rows("select request_id, body -> 'focus' from markets.issues") == [(rid, ["Resolution"])]
    assert job.rows("select count(*) from markets.issue_requests") == [(1,)]
