"""The job against the CI database, as `ingest_writer` (SPEC-0001 AC-001, AC-002, AC-003; PLAN-0001 T5)."""

from __future__ import annotations

import copy
import datetime as dt
import json
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.job import SourceError, run

FIXTURE = json.loads((Path(__file__).parents[1] / "fixtures" / "fred_dgs10.json").read_text(encoding="utf-8"))
UTC = dt.timezone.utc


class Clock:
    def __init__(self, start: dt.datetime) -> None:
        self.t = start

    def __call__(self) -> dt.datetime:
        self.t += dt.timedelta(seconds=1)
        return self.t


def window(payload: dict, start: dt.date, end: dt.date) -> dict:
    """What FRED answers for observation_start / observation_end."""
    out = copy.deepcopy(payload)
    out["observations"] = [o for o in out["observations"] if start.isoformat() <= o["date"] <= end.isoformat()]
    out["count"] = len(out["observations"])
    return out


def fake(payload: dict | None = None, error: Exception | None = None):
    calls: list[tuple[dt.date, dt.date]] = []

    def fetch(start: dt.date, end: dt.date) -> Any:
        calls.append((start, end))
        if error is not None:
            raise error
        return window(payload, start, end) if "observations" in payload else payload

    fetch.calls = calls
    return fetch


SATURDAY = dt.datetime(2026, 11, 14, 2, 17, tzinfo=UTC)  # the day after the recording's last date


def stored(s) -> list[tuple]:
    s.admin()
    return s.rows("select observation_date, value, as_of from markets.observations where series_id = 'DGS10'")


def runs(s) -> list[tuple]:
    s.admin()
    return s.rows("select result, rows_added, error_text from core.job_runs order by ended_at")


def first_run(s) -> Clock:
    clock = Clock(SATURDAY)
    s.role("ingest_writer")
    result = run(s.conn, fake(FIXTURE), clock)
    assert result.result == "success", result.error
    return clock


def test_first_run_loads_ten_years_and_skips_dots(s) -> None:
    fetch = fake(FIXTURE)
    s.role("ingest_writer")
    result = run(s.conn, fetch, Clock(SATURDAY))
    assert fetch.calls == [(dt.date(2016, 11, 14), dt.date(2026, 11, 14))]
    expected = {
        o["date"]: Decimal(o["value"]) for o in FIXTURE["observations"] if o["value"] != "." and o["date"] >= "2016-11-14"
    }
    rows = stored(s)
    assert result.rows_added == len(expected) == len(rows)
    assert {d.isoformat(): v for d, v, _ in rows} == expected
    assert min(d for d, _, _ in rows) == dt.date(2016, 11, 14)
    dots = {o["date"] for o in FIXTURE["observations"] if o["value"] == "."}
    assert dots and not dots & {d.isoformat() for d, _, _ in rows}
    assert runs(s) == [("success", len(expected), None)]


def test_second_run_adds_nothing_and_fetches_30_days(s) -> None:
    clock = first_run(s)
    before = stored(s)
    fetch = fake(FIXTURE)
    s.role("ingest_writer")
    result = run(s.conn, fetch, clock)
    assert fetch.calls == [(dt.date(2026, 10, 15), dt.date(2026, 11, 14))]
    assert result.rows_added == 0
    assert stored(s) == before


def test_revision_adds_one_row_and_keeps_the_old_one(s) -> None:
    clock = first_run(s)
    revised = copy.deepcopy(FIXTURE)
    target = next(o for o in reversed(revised["observations"]) if o["value"] != ".")
    old = Decimal(target["value"])
    target["value"] = str(old + Decimal("0.01"))
    s.role("ingest_writer")
    result = run(s.conn, fake(revised), clock)
    assert result.rows_added == 1
    s.admin()
    day = dt.date.fromisoformat(target["date"])
    assert sorted(v for d, v, _ in stored(s) if d == day) == [old, old + Decimal("0.01")]
    latest = s.rows("select value from markets.observations_latest where series_id = 'DGS10' and observation_date = %s", (day,))
    assert latest == [(old + Decimal("0.01"),)]


def test_saturday_run_leaves_a_run_record(s) -> None:
    clock = first_run(s)
    s.role("ingest_writer")
    assert SATURDAY.weekday() == 5
    run(s.conn, fake(FIXTURE), clock)
    assert [r[0] for r in runs(s)] == ["success", "success"]


@pytest.mark.parametrize(
    "case",
    ["down", "error_body", "non_numeric", "empty", "repeated_date"],
)
def test_faulty_source_records_failure_and_stores_nothing(s, case: str) -> None:
    clock = first_run(s)
    before = stored(s)
    bad = copy.deepcopy(FIXTURE)
    last = bad["observations"][-1]
    fetch = {
        "down": lambda: fake(error=SourceError("FRED request failed: ConnectError")),
        "error_body": lambda: fake({"error_code": 400, "error_message": "Bad Request."}),
        "non_numeric": lambda: (last.update(value="n/a"), fake(bad))[1],
        "empty": lambda: fake({"count": 0, "observations": []}),
        "repeated_date": lambda: (bad["observations"].append(dict(last, value="4.00")), fake(bad))[1],
    }[case]()
    s.role("ingest_writer")
    result = run(s.conn, fetch, clock)
    assert result.result == "failed"
    assert result.error
    assert stored(s) == before
    assert runs(s)[-1][:2] == ("failed", 0)

