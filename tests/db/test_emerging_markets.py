"""SPEC-0018 REQ-1804, REQ-1814; PLAN-0010 T2 (CI database): the Emerging Markets sources and series are in the registry
as the owner approved them; a viewer reads the figures of the shareable sources only; the job can store every one of
them; the Radar's World Bank feed is as it was. The Central Bank of Armenia is not in that migration (the plan's
deviations): its rows came on 2026-12-26 and have a file of their own, tests/db/test_armenia_rate.py."""

from __future__ import annotations

import datetime as dt
import uuid

from tests.db.test_four_economies_series import ROWS as FOUR_ROWS

SHAREABLE = {"imf": True, "wbdata": True, "nbk": True, "cbu": False, "nbkr": False, "cbar": False}
COUNTRIES = ("KAZ", "UZB", "KGZ", "ARM", "AZE")
PER_COUNTRY = {
    "IMFCPIYOY": ("imf", "Monthly", 90),
    "WBGDPGROWTH": ("wbdata", "Annual", 650),
    "WBUNEMP": ("wbdata", "Annual", 650),
    "IMFWEOGDPF": ("imf", "Annual", 650),
    "IMFWEOCPIF": ("imf", "Annual", 650),
}
RATES = {"NBKKZTUSD": "nbk", "CBUUZSUSD": "cbu", "NBKRKGSUSD": "nbkr", "CBARAZNUSD": "cbar"}
EXPECTED = {
    **{f"{base}{iso}": row for base, row in PER_COUNTRY.items() for iso in COUNTRIES},
    **{sid: (source, "Daily", 3) for sid, source in RATES.items()},
}


def seed(s) -> None:
    """One value for every new series, stored as the job stores it."""
    s.role("ingest_writer")
    now = dt.datetime.now(dt.timezone.utc)
    for source in SHAREABLE:
        run_id = uuid.uuid4()
        s.conn.execute(
            "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
            " values (%s, %s, %s, %s, 'success', 1, null)", (run_id, source, now, now))
        for sid, (src, _, _) in EXPECTED.items():
            if src == source:
                s.conn.execute(
                    "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
                    " values (%s, date '2025-01-01', 1.5, %s, %s, %s)", (sid, now, source, run_id))


def test_the_sources_and_their_sharing(s) -> None:
    s.admin()
    assert dict(s.rows("select id, shareable from core.sources where id = any(%s)", (list(SHAREABLE),))) == SHAREABLE
    # the Central Bank of Armenia came by a later migration, owner only (tests/db/test_armenia_rate.py)
    assert s.rows("select shareable from core.sources where id = 'cba'") == [(False,)]


def test_the_series_have_a_unit_a_frequency_a_stale_rule_and_a_credit_line(s) -> None:
    s.admin()
    # without the 17 rows of the four large economies, which have a file of their own (tests/db/test_four_economies_series.py)
    rows = s.rows("select id, source_id, frequency, stale_after_business_days, units, credit_line, title from core.series"
                  " where source_id = any(%s) and not id = any(%s)", (list(SHAREABLE), list(FOUR_ROWS)))
    later = {"IMFCPIYOYGBR": ("imf", "Monthly", 90), "IMFCPIYOYJPN": ("imf", "Monthly", 90)}  # SPEC-0024, on the same source
    assert {r[0]: r[1:4] for r in rows} == {**EXPECTED, **later} and len(rows) == 29 + 2
    for sid, _, _, _, units, credit, title in rows:
        assert units and credit.startswith("Source: "), sid
        assert ("IMF Forecast" in title) == sid.startswith("IMFWEO"), "a forecast says so in its title, and only a forecast"
        assert "policy" not in f"{sid} {title}".lower(), "no policy rate in step B"


def test_the_radars_world_bank_feed_is_unchanged(s) -> None:
    s.admin()
    assert s.rows("select shareable from core.sources where id = 'worldbank'") == [(False,)]
    assert s.rows("select count(*) from core.series where source_id = 'worldbank'") == [(0,)]


def test_a_viewer_reads_the_shareable_sources_figures_and_no_others(s) -> None:
    owner, viewer = s.new_account(), s.new_account()
    s.make_owner(owner)
    seed(s)  # also proves that the job's role can store a value for each source
    sql = "select series_id from markets.observations_latest where series_id = any(%s)"
    s.user(owner)
    assert {r[0] for r in s.rows(sql, (list(EXPECTED),))} == set(EXPECTED)
    s.user(viewer)
    assert {r[0] for r in s.rows(sql, (list(EXPECTED),))} == {sid for sid, row in EXPECTED.items() if SHAREABLE[row[0]]}
