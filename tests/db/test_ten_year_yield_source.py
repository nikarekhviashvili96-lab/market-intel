"""D-703 for DGS10 (CI database): the Board's source is in place, the job stores under it as `ingest_writer`, a viewer
reads the new value beside FRED's history as he did before, and the Board's other data stays the owner's."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal

from ingest.fred import Observation, ParsedSeries
from ingest.job import run
from tests.db.test_job import FIXTURE, SATURDAY, Clock, fake


def test_a_viewer_reads_the_boards_new_value_beside_freds_history(s) -> None:
    clock, viewer = Clock(SATURDAY), s.new_account()
    s.role("ingest_writer")
    assert run(s.conn, fake(FIXTURE), clock).result == "success"
    new = dt.date(2026, 11, 13)
    board = ParsedSeries((Observation(new, Decimal("5.12")),), ())
    result = run(s.conn, lambda start, end: board, clock, "DGS10", read_from="frbh15")
    assert result.result == "success" and result.rows_added == 1, result.error
    s.user(viewer)
    newest = s.rows("select observation_date, value, source_id from markets.observations_latest where series_id = 'DGS10'"
                    " order by observation_date desc limit 2")
    assert newest[0] == (new, Decimal("5.12"), "frbh15") and newest[1][2] == "fred"
    s.admin()
    assert s.rows("select source_id from core.job_runs order by ended_at desc limit 1") == [("frbh15",)]


def test_the_source_and_the_registry_row(s) -> None:
    s.admin()
    assert dict(s.rows("select id, shareable from core.sources where id in ('frbh15', 'frbdata')")) == {
        "frbh15": True, "frbdata": False}
    assert s.rows("select source_id from core.series where id = 'DGS10'") == [("fred",)], "no stored row was changed"
    assert s.rows("select count(*) from core.series where source_id = 'frbh15'") == [(0,)]
