"""PLAN-0011 T2 (SPEC-0020 REQ-2003), CI database: a monthly figure is released on the day it was first stored. A later
restatement of the same month is no release of its week."""

from __future__ import annotations

import datetime as dt
import uuid

from ingest import weekly_facts

NOVEMBER = dt.date(2026, 11, 1)


def _released(s, friday: dt.date) -> dict[str, dt.date]:
    return weekly_facts.read_inputs(s.conn, weekly_facts.Week(friday)).released


def test_a_restated_figure_is_released_in_the_week_it_first_came(s) -> None:
    s.admin()
    run = uuid.uuid4()
    s.conn.execute("insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
                   " values (%s, 'fed', now(), now(), 'success', 2)", (run,))
    for value, stored in ((4.5, "2026-12-04"), (4.6, "2026-12-16")):  # stored on 4 December, restated on the 16th
        s.conn.execute("insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
                       " select id, %s, %s, %s::timestamptz, source_id, %s from core.series where id = 'UNRATE'",
                       (NOVEMBER, value, f"{stored} 13:31+00", run))
    s.role("ingest_writer")
    assert _released(s, dt.date(2026, 12, 4)) == {"UNRATE": dt.date(2026, 12, 4)}
    assert _released(s, dt.date(2026, 12, 18)) == {}
