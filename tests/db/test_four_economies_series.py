"""PLAN-0014 (deviation of 2026-12-28), D-741 (CI database): the 19 series of the four large economies are in the registry
with their source, frequency and stale rule; the job can store a value for each; a viewer reads those of the IMF and the
World Bank and none of the ECB's or the Federal Reserve Board's."""

from __future__ import annotations

import datetime as dt
import uuid

FOUR = ("USA", "EMU", "GBR", "JPN")
ROWS = {
    **{f"IMFCPIYOY{iso}": ("imf", "Monthly", 90) for iso in ("USA", "EMU")},
    **{f"{base}{iso}": ("imf", "Annual", 650) for base in ("IMFWEOGDPF", "IMFWEOCPIF") for iso in FOUR},
    **{f"WBGDPGROWTH{iso}": ("wbdata", "Annual", 650) for iso in FOUR},
    **{f"WBUNEMP{iso}": ("wbdata", "Annual", 650) for iso in ("USA", "GBR", "JPN")},
    "ECBDEPOSITRATE": ("ecbdata", "Daily", 5),
    "FRBFEDFUNDS": ("frbdata", "Daily", 6),
}


def test_the_rows(s) -> None:
    s.admin()
    rows = s.rows("select id, source_id, frequency, stale_after_business_days, unit_symbol, units, credit_line, title, owner_only"
                  " from core.series where id = any(%s)", (list(ROWS),))
    assert {r[0]: r[1:4] for r in rows} == ROWS and len(ROWS) == 19
    for sid, _, _, _, symbol, units, credit, title, owner_only in rows:
        assert symbol == "%" and units and credit.startswith("Source: ") and not owner_only, sid
        assert ("IMF Forecast" in title) == sid.startswith("IMFWEO"), sid
    assert s.rows("select shareable from core.sources where id = 'frbdata'") == [(False,)]


def test_the_job_stores_each_and_a_viewer_reads_the_shareable_ones_only(s) -> None:
    owner, viewer = s.new_account(), s.new_account()
    s.make_owner(owner)
    s.role("ingest_writer")
    now = dt.datetime.now(dt.timezone.utc)
    for source in sorted({row[0] for row in ROWS.values()}):
        run_id = uuid.uuid4()
        s.conn.execute(
            "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
            " values (%s, %s, %s, %s, 'success', 1, null)", (run_id, source, now, now))
        for sid in (sid for sid, row in ROWS.items() if row[0] == source):
            s.conn.execute(
                "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
                " values (%s, date '2025-01-01', 1.5, %s, %s, %s)", (sid, now, source, run_id))
    sql = "select distinct series_id from markets.observations_latest where series_id = any(%s)"
    s.user(owner)
    assert {r[0] for r in s.rows(sql, (list(ROWS),))} == set(ROWS)
    s.user(viewer)
    assert {r[0] for r in s.rows(sql, (list(ROWS),))} == {sid for sid, row in ROWS.items() if row[0] in ("imf", "wbdata")}
