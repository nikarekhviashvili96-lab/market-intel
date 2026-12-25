"""SPEC-0018 REQ-1820, REQ-1814; PLAN-0012 T2 (CI database): the five policy-rate pages are sources of their own, owner
only; the job can store a value for each; a viewer reads none; the banks' step-B rows are as they were."""

from __future__ import annotations

import datetime as dt
import uuid

SERIES = {
    "NBKPOLICYRATE": ("nbkpolicy", "Source: National Bank of Kazakhstan, base rate page"),
    "CBUPOLICYRATE": ("cbupolicy", "Source: Central Bank of Uzbekistan, policy rate page"),
    "NBKRPOLICYRATE": ("nbkrpolicy", "Source: National Bank of the Kyrgyz Republic, policy rate page"),
    "CBAPOLICYRATE": ("cbapolicy", "Source: Central Bank of Armenia, policy rate page"),
    "CBARPOLICYRATE": ("cbarpolicy", "Source: Central Bank of Azerbaijan, refinancing rate page"),
}
SOURCES = sorted(source for source, _ in SERIES.values())


def seed(s) -> None:
    """One value for each series, stored as the job stores it."""
    s.role("ingest_writer")
    now = dt.datetime.now(dt.timezone.utc)
    for sid, (source, _) in SERIES.items():
        run_id = uuid.uuid4()
        s.conn.execute(
            "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
            " values (%s, %s, %s, %s, 'success', 1, null)", (run_id, source, now, now))
        s.conn.execute(
            "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
            " values (%s, date '2026-11-04', 14, %s, %s, %s)", (sid, now, source, run_id))


def test_the_five_sources_are_owner_only(s) -> None:
    s.admin()
    rows = s.rows("select id, shareable, sharing_decided, terms_url <> '' from core.sources where id = any(%s)", (SOURCES,))
    assert sorted(rows) == [(source, False, dt.date(2026, 12, 22), True) for source in SOURCES]


def test_the_five_series(s) -> None:
    s.admin()
    rows = s.rows("select id, source_id, credit_line, units, unit_symbol, frequency, stale_after_business_days"
                  " from core.series where source_id = any(%s)", (SOURCES,))
    assert {r[0]: r[1:3] for r in rows} == SERIES and len(rows) == 5
    assert {r[3:] for r in rows} == {("Percent", "%", "Per decision", 3)}


def test_the_banks_other_rows_are_unchanged(s) -> None:
    s.admin()
    assert dict(s.rows("select id, shareable from core.sources where id in ('nbk', 'cbu', 'nbkr', 'cbar')")) == {
        "nbk": True, "cbu": False, "nbkr": False, "cbar": False}
    assert dict(s.rows("select id, source_id from core.series where source_id in ('nbk', 'cbu', 'nbkr', 'cbar')")) == {
        "NBKKZTUSD": "nbk", "CBUUZSUSD": "cbu", "NBKRKGSUSD": "nbkr", "CBARAZNUSD": "cbar"}


def test_the_job_reads_back_what_the_next_read_is_held_to(s) -> None:
    from ingest.__main__ import SQL_LAST_POLICY_RATES

    seed(s)
    rows = s.rows(SQL_LAST_POLICY_RATES, (list(SERIES),))  # as ingest_writer
    assert {r[0] for r in rows} == set(SERIES) and len(rows) == 5
    assert {(r[1], int(r[2])) for r in rows} == {(dt.date(2026, 11, 4), 14)} and all(r[3].tzinfo for r in rows)


def test_a_viewer_reads_no_value_of_them(s) -> None:
    owner, viewer = s.new_account(), s.new_account()
    s.make_owner(owner)
    seed(s)  # also proves that the job's role can store a value for each source
    s.user(owner)
    for table in ("markets.observations", "markets.observations_latest"):
        assert {r[0] for r in s.rows(f"select series_id from {table} where series_id = any(%s)", (list(SERIES),))} == set(SERIES)
    s.user(viewer)
    for table in ("markets.observations", "markets.observations_latest"):
        assert s.rows(f"select series_id from {table} where series_id = any(%s)", (list(SERIES),)) == []
