"""SPEC-0023 REQ-2309 (PLAN-0008 T14, CI database): PCE inflation's index and the Federal Reserve's target rate are in the
registry, on the FRED source that is not shared with viewers; the job can store both, and a viewer reads neither."""

from __future__ import annotations

import datetime as dt
import uuid

IDS = ("DFEDTARU", "PCEPI")


def test_the_two_series_are_registered_with_what_the_page_shows(s) -> None:
    s.admin()
    rows = s.rows("select id, source_id, title, units, unit_symbol, frequency, transformation, stale_after_business_days, credit_line"
                  " from core.series where id = any(%s) order by id", (list(IDS),))
    assert rows == [
        ("DFEDTARU", "fred-third-party", "Federal Funds Target Range - Upper Limit", "Percent", "%", "Daily", "none", 3,
         "Source: Board of Governors of the Federal Reserve System (US); retrieved from FRED, Federal Reserve Bank of St. Louis"),
        ("PCEPI", "fred-third-party", "Personal Consumption Expenditures: Chain-type Price Index", "Index 2017=100", "", "Monthly", "none", 70,
         "Source: U.S. Bureau of Economic Analysis; retrieved from FRED, Federal Reserve Bank of St. Louis"),
    ]


def test_the_job_stores_them_the_owner_reads_them_and_a_viewer_does_not(s) -> None:
    owner, viewer = s.new_account(), s.new_account()
    s.make_owner(owner)
    s.role("ingest_writer")
    now, run_id = dt.datetime.now(dt.timezone.utc), uuid.uuid4()
    s.conn.execute("insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
                   " values (%s, 'fred-third-party', %s, %s, 'success', 2)", (run_id, now, now))
    for sid in IDS:
        s.conn.execute("insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
                       " values (%s, date '2026-11-01', 4.25, %s, 'fred-third-party', %s)", (sid, now, run_id))
    sql = "select series_id from markets.observations_latest where series_id = any(%s) order by 1"
    s.user(owner)
    assert [r[0] for r in s.rows(sql, (list(IDS),))] == list(IDS)
    s.user(viewer)
    assert s.rows(sql, (list(IDS),)) == []
