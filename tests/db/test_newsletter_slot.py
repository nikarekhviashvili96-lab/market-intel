"""PLAN-0006 T13 (SPEC-0019 REQ-1903, AC-1910; ADR-0109 decision 4), CI database: the slot's one question — "does a good
scheduled issue of this kind and month exist?" — asked as the job's role on the real tables. The decision without a
database is tests/test_newsletter_schedule.py."""

from __future__ import annotations

import datetime as dt

from ingest import newsletter_schedule as S

NOVEMBER = (dt.date(2026, 11, 1), dt.date(2026, 11, 30))
DECEMBER = (dt.date(2026, 12, 1), dt.date(2026, 12, 31))


def issue(s, origin: str, period: tuple[dt.date, dt.date], *, good: bool) -> None:
    """One stored result, written as the job writes it."""
    request = s.rows("insert into markets.issue_requests (kind, origin, period_start, period_end)"
                     " values ('regulatory', %s, %s, %s) returning id", (origin, *period))[0][0]
    s.conn.execute(
        "insert into markets.issues (request_id, kind, period_start, period_end, origin, status, reason, model, title,"
        " body) values (%s, 'regulatory', %s, %s, %s, %s, %s, %s, 'A hand-made title', %s)",
        (request, *period, origin, "ok" if good else "rejected", None if good else "A hand-made reason",
         "a-model" if good else None, "{}" if good else None))


def test_only_a_good_scheduled_issue_of_the_same_month_counts(s) -> None:
    s.role("ingest_writer")
    assert S.issue_exists(s.conn, "regulatory", DECEMBER) is False
    issue(s, "scheduled", DECEMBER, good=False)  # refused: the next backup tries again
    issue(s, "generated", DECEMBER, good=True)  # the owner's own issue of the same month
    issue(s, "scheduled", NOVEMBER, good=True)  # another month
    issue(s, "generated", (dt.date(2026, 12, 4), dt.date(2027, 1, 2)), good=True)  # an overlapping period
    assert S.issue_exists(s.conn, "regulatory", DECEMBER) is False
    issue(s, "scheduled", DECEMBER, good=True)
    assert S.issue_exists(s.conn, "regulatory", DECEMBER) is True
    assert S.issue_exists(s.conn, "regulatory", NOVEMBER) is True
    assert S.issue_exists(s.conn, "weekly", DECEMBER) is False  # judged per kind


def test_the_question_writes_nothing(s) -> None:
    s.role("ingest_writer")
    S.issue_exists(s.conn, "regulatory", DECEMBER)
    assert s.rows("select count(*) from markets.issues") == [(0,)]
    assert s.rows("select count(*) from markets.issue_requests") == [(0,)]
