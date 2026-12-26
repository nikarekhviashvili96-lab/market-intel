"""SPEC-0018 REQ-1810 (PLAN-0014 T3, CI database): the job's own role reads what the facts need — the newest value of each
figure, and every year of a series of forecasts — for every country page, and every series the list names exists."""

from __future__ import annotations

import datetime as dt
import uuid

from ingest import analysis_facts as A


def ids_of(code: str) -> tuple[list[str], list[str]]:
    page = A.COUNTRIES[code]
    forecasts = [f["id"] for f in page["forecasts"]]
    return [*page["key"], *(f["id"] for f in page["figures"]), *forecasts], forecasts


def test_every_listed_series_is_in_the_registry(s) -> None:
    s.admin()
    listed = {i for code in A.COUNTRIES for i in ids_of(code)[0]}
    assert len(listed) >= 35  # a check that read no list is no pass
    assert {r[0] for r in s.rows("select id from core.series where id = any(%s)", (list(listed),))} == listed


def test_the_job_reads_the_newest_figure_and_every_forecast_year(s) -> None:
    s.role("ingest_writer")
    now = dt.datetime.now(dt.timezone.utc)
    run_id = uuid.uuid4()
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
        " values (%s, 'imf', %s, %s, 'success', 1, null)", (run_id, now, now))
    for sid, day, value in [("IMFCPIYOYKAZ", "2026-10-01", 9.1), ("IMFCPIYOYKAZ", "2026-11-01", 9.8),
                            ("IMFWEOGDPFKAZ", "2026-01-01", 5.9), ("IMFWEOGDPFKAZ", "2027-01-01", 4.8)]:
        s.conn.execute(
            "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
            " values (%s, %s, %s, %s, 'imf', %s)", (sid, day, value, now, run_id))
    rows = [A.Stored(*r[:9], float(r[9])) for r in s.rows(A.SQL_FIGURES, ids_of("kz"))]
    assert [(r.series, r.day.isoformat(), r.value, r.source) for r in rows] == [
        ("IMFCPIYOYKAZ", "2026-11-01", 9.8, "imf"), ("IMFWEOGDPFKAZ", "2026-01-01", 5.9, "imf"),
        ("IMFWEOGDPFKAZ", "2027-01-01", 4.8, "imf")]
    built = A.build("kz", rows, [], dt.datetime(2026, 12, 25, tzinfo=dt.UTC))
    assert built.refused is None and built.keep["sources"] == ["imf"]
