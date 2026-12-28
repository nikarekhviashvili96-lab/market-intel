"""SPEC-0024 REQ-2404, REQ-2405, REQ-2407 (AC-2405); PLAN-0015 T1, T4, T5 (CI database): the euro-area, United Kingdom
and Japan series are in the registry with their source, unit, frequency and stale rule; the job can store every one of
them; a viewer reads no observation of a source that is not shareable; no source or series that was there is changed."""

from __future__ import annotations

import datetime as dt
import uuid

from tests.test_spec0024_fred_rows import FRED_PAGE

THIRD = "fred-third-party"
# id → source, frequency, unit sign, stale after (business days; PLAN-0015 section 3)
FRED_ROWS = {
    "CP0000EZCCM086NEST": (THIRD, "Monthly", "", 60),
    "00XEFDEZCCM086NEST": (THIRD, "Monthly", "", 60),
    "ECBDFR": (THIRD, "Daily", "%", 2),
    "CLVMNACSCAB1GQEA": (THIRD, "Quarterly", "", 190),
    "DEXUSEU": (THIRD, "Daily", "", 8),
    "IUDSOIA": (THIRD, "Daily", "%", 3),
    "LRHUTTTTGBM156S": (THIRD, "Monthly", "%", 130),
    "NGDPRSAXDCGBQ": (THIRD, "Quarterly", "", 190),
    "DEXUSUK": (THIRD, "Daily", "", 8),
    "IRLTLT01GBM156N": (THIRD, "Monthly", "%", 60),
    "IRSTCI01JPM156N": (THIRD, "Monthly", "%", 60),
    "LRHUTTTTJPM156S": (THIRD, "Monthly", "%", 90),
    "JPNRGDPEXP": (THIRD, "Quarterly", "", 190),
    "DEXJPUS": (THIRD, "Daily", "", 8),
    "IRLTLT01JPM156N": (THIRD, "Monthly", "%", 60),
}
ECB_ROWS = {"ECBUNEMPEA": ("ecbdata", "Monthly", "%", 90)}
IMF_ROWS = {"IMFCPIYOYGBR": ("imf", "Monthly", "%", 90), "IMFCPIYOYJPN": ("imf", "Monthly", "%", 90)}
OWNER_ONLY = {**FRED_ROWS, **ECB_ROWS}
ALL = {**OWNER_ONLY, **IMF_ROWS}


def rows_of(s, expected: dict[str, tuple]) -> dict[str, tuple]:
    s.admin()
    return {r[0]: tuple(r[1:]) for r in s.rows(
        "select id, source_id, frequency, unit_symbol, stale_after_business_days from core.series where id = any(%s)",
        (list(expected),))}


def test_the_fred_rows(s) -> None:
    assert rows_of(s, FRED_ROWS) == FRED_ROWS and len(FRED_ROWS) == 15


def test_the_fred_rows_say_what_freds_pages_say(s) -> None:
    """Title, units and frequency as each series' own FRED page showed them on 2026-12-26 (docs/domain/fred.md)."""
    s.admin()
    got = {r[0]: tuple(r[1:]) for r in s.rows(
        "select id, title, units, frequency from core.series where id = any(%s)", (list(FRED_PAGE),))}
    assert got == FRED_PAGE


def test_the_ecb_row_and_its_own_source(s) -> None:
    assert rows_of(s, ECB_ROWS) == ECB_ROWS
    assert s.rows("select shareable from core.sources where id = 'ecbdata'") == [(False,)]
    # ECBDEPOSITRATE came on 2026-12-28 (tests/db/test_four_economies_series.py)
    assert s.rows("select id from core.series where source_id = 'ecbdata' order by id") == [("ECBDEPOSITRATE",), ("ECBUNEMPEA",)]


def test_the_imf_rows(s) -> None:
    assert rows_of(s, IMF_ROWS) == IMF_ROWS


def test_every_row_has_a_unit_a_credit_line_and_an_address(s) -> None:
    s.admin()
    rows = s.rows("select id, source_id, units, credit_line, source_url, owner_only from core.series where id = any(%s)", (list(ALL),))
    assert len(rows) == 18
    for sid, source, units, credit, url, owner_only in rows:
        assert units and credit.startswith("Source: ") and url.startswith("https://") and not owner_only, sid
        if source == THIRD:
            assert credit.endswith("; retrieved from FRED, Federal Reserve Bank of St. Louis"), sid
            assert url == f"https://fred.stlouisfed.org/series/{sid}"


def test_what_was_there_is_unchanged(s) -> None:
    s.admin()
    assert dict(s.rows("select id, shareable from core.sources where id in ('fred', 'fred-third-party', 'ecb', 'imf')")) == {
        "fred": True, THIRD: False, "ecb": False, "imf": True}
    assert s.rows("select stale_after_business_days from core.series where id = 'CP0000EZ19M086NEST'") == [(60,)]
    assert {r[0] for r in s.rows("select id from core.series where source_id = 'ecb'")} <= {"ECBEURMXN", "ECBEURUSD"}


def test_a_viewer_reads_no_figure_of_a_source_that_is_not_shareable(s) -> None:
    owner, viewer = s.new_account(), s.new_account()
    s.make_owner(owner)
    s.role("ingest_writer")  # also proves that the job's role can store a value for each series
    now = dt.datetime.now(dt.timezone.utc)
    for source in sorted({row[0] for row in ALL.values()}):
        run_id = uuid.uuid4()
        s.conn.execute(
            "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
            " values (%s, %s, %s, %s, 'success', 1, null)", (run_id, source, now, now))
        for sid, row in ALL.items():
            if row[0] == source:
                s.conn.execute(
                    "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
                    " values (%s, date '2026-10-01', 1.5, %s, %s, %s)", (sid, now, source, run_id))
    for view in ("markets.observations", "markets.observations_latest"):
        sql = f"select distinct series_id from {view} where series_id = any(%s)"
        s.user(owner)
        assert {r[0] for r in s.rows(sql, (list(ALL),))} == set(ALL)
        s.user(viewer)
        assert {r[0] for r in s.rows(sql, (list(ALL),))} == set(IMF_ROWS), "none of the FRED and ECB figures"
