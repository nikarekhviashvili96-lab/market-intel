"""SPEC-0024 AC-2403, AC-2408; PLAN-0015 T4, T5 (CI database): the job stores the recorded answers of the ECB and the IMF as
`ingest_writer`; a second run adds no row; a revised value is a new row beside the old one; a wrong answer stores nothing."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from pathlib import Path

import httpx
import pytest

from ingest import ecb, economy
from ingest.job import RunResult, run

FIXTURES = Path(__file__).parents[1] / "fixtures" / "economy"
START = dt.datetime(2026, 12, 25, 22, 30, tzinfo=dt.timezone.utc)
# series → its recorded answer, the newest month's value there, a revised one, the newest month, what is stored, how many
CASES = {
    "ECBUNEMPEA": ("ecb_unemployment.csv", b"2026-10,6.6,", b"2026-10,6.5,", dt.date(2026, 10, 1), "6.6", "6.5", 10),
    "IMFCPIYOYGBR": ("imf_cpi_gbr_jpn.xml", b'"3.586800573888092"', b'"3.6"', dt.date(2026, 11, 1), "3.586801", "3.6", 11),
    "IMFCPIYOYJPN": ("imf_cpi_gbr_jpn.xml", b'"2.65017667844523"', b'"2.7"', dt.date(2026, 11, 1), "2.650177", "2.7", 11),
}


def job(s, sid: str, body: bytes, minutes: int) -> RunResult:
    """One run of the job for one series, as the daily run makes it, `minutes` after the first."""
    began = START + dt.timedelta(minutes=minutes)
    s.role("ingest_writer")
    with httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(200, content=body))) as client:
        if sid in ecb.DATA_SERIES:
            return run(s.conn, ecb.fetch_data(client, sid), lambda: began, sid)
        return run(s.conn, economy.Economy(client).fetch_for(sid), lambda: began, sid, span=economy.Economy.span(sid, began))


@pytest.mark.parametrize("sid", CASES)
def test_stored_once_and_a_revision_beside_the_old_value(s, sid: str) -> None:
    name, old, new, day, value, revised, months = CASES[sid]
    body = (FIXTURES / name).read_bytes()
    first = job(s, sid, body, 0)
    assert (first.result, first.rows_added) == ("success", months), first.error
    again = job(s, sid, body, 1)
    assert (again.result, again.rows_added) == ("success", 0), again.error
    assert body.count(old) == 1
    changed = job(s, sid, body.replace(old, new), 2)
    assert (changed.result, changed.rows_added) == ("success", 1), changed.error
    s.admin()
    rows = s.rows("select value, as_of from markets.observations where series_id = %s and observation_date = %s order by as_of",
                  (sid, day))
    assert [r[0] for r in rows] == [Decimal(value), Decimal(revised)] and rows[0][1] < rows[1][1]
    latest = "select value from markets.observations_latest where series_id = %s and observation_date = %s"
    assert s.rows(latest, (sid, day)) == [(Decimal(revised),)]


@pytest.mark.parametrize("sid", CASES)
@pytest.mark.parametrize("body", [b"", b"<html>Service unavailable</html>"])
def test_a_wrong_answer_stores_nothing(s, sid: str, body: bytes) -> None:
    result = job(s, sid, body, 0)
    assert result.result == "failed" and result.error
    s.admin()
    assert s.rows("select count(*) from markets.observations where series_id = %s", (sid,)) == [(0,)]
