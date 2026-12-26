"""SPEC-0018 REQ-1804, REQ-1814; PLAN-0010 T2 and its deviations (D-144; CI database): the Central Bank of Armenia's
source and the dram's series are in the registry, owner only; the job can store a value and reads back the last one; a
viewer reads no value of it; the other banks' rows are as they were."""

from __future__ import annotations

import datetime as dt
import uuid

SERIES = "CBAAMDUSD"


def seed(s) -> None:
    """One value, stored as the job stores it."""
    s.role("ingest_writer")
    now = dt.datetime.now(dt.timezone.utc)
    run_id = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
        " values (%s, 'cba', %s, %s, 'success', 1, null)", (run_id, now, now))
    s.conn.execute(
        "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
        " values (%s, date '2026-12-25', 357.13, %s, 'cba', %s)", (SERIES, now, run_id))


def test_the_source_is_owner_only(s) -> None:
    s.admin()
    assert s.rows("select name, shareable, sharing_decided, terms_url from core.sources where id = 'cba'") == [
        ("Central Bank of Armenia", False, dt.date(2026, 12, 22), "https://www.cba.am/en/terms-of-use/")]


def test_the_series_is_a_daily_rate_like_the_other_banks(s) -> None:
    s.admin()
    columns = "source_id, units, unit_symbol, frequency, transformation, stale_after_business_days"
    assert s.rows(f"select id, credit_line, {columns} from core.series where source_id = 'cba'") == [
        (SERIES, "Source: Central Bank of Armenia", "cba", "Armenian dram per US dollar", "", "Daily", "none", 3)]
    other = s.rows(f"select unit_symbol, frequency, transformation, stale_after_business_days from core.series"
                   " where id = 'CBARAZNUSD'")
    assert other == [("", "Daily", "none", 3)]


def test_the_other_banks_rows_are_unchanged(s) -> None:
    s.admin()
    assert dict(s.rows("select id, shareable from core.sources where id in ('nbk', 'cbu', 'nbkr', 'cbar', 'cbapolicy')")) == {
        "nbk": True, "cbu": False, "nbkr": False, "cbar": False, "cbapolicy": False}
    assert dict(s.rows("select id, source_id from core.series where source_id in ('nbk', 'cbu', 'nbkr', 'cbar', 'cbapolicy')")) == {
        "NBKKZTUSD": "nbk", "CBUUZSUSD": "cbu", "NBKRKGSUSD": "nbkr", "CBARAZNUSD": "cbar", "CBAPOLICYRATE": "cbapolicy"}


def test_the_job_stores_a_value_and_reads_back_the_last_one(s) -> None:
    from ingest.__main__ import SQL_LAST_RATES

    seed(s)
    rows = s.rows(SQL_LAST_RATES, ([SERIES],))  # as ingest_writer
    assert [(r[0], float(r[1])) for r in rows] == [(SERIES, 357.13)]


def test_a_viewer_reads_no_value_of_it(s) -> None:
    owner, viewer = s.new_account(), s.new_account()
    s.make_owner(owner)
    seed(s)
    for table in ("markets.observations", "markets.observations_latest"):
        s.user(owner)
        assert s.rows(f"select series_id from {table} where series_id = %s", (SERIES,)) == [(SERIES,)]
        s.user(viewer)
        assert s.rows(f"select series_id from {table} where series_id = %s", (SERIES,)) == []
