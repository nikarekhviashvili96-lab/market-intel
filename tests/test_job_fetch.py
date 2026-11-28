"""FRED fetch without the network (httpx.MockTransport): failures become SourceError texts without the key."""

from __future__ import annotations

import datetime as dt

import httpx
import pytest

from ingest.fred import FredParseError, parse_observations
from ingest.job import SourceError, fred_fetch, later_run_days, years_back

KEY = "k" * 32
DAY = (dt.date(2026, 1, 1), dt.date(2026, 1, 2))


def fetch_with(handler):
    return fred_fetch(httpx.Client(transport=httpx.MockTransport(handler)), KEY, "DGS10")


def test_request_sends_series_window_and_key() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"count": 0, "observations": []})

    fetch_with(handler)(*DAY)
    q = seen[0].url.params
    assert (q["series_id"], q["observation_start"], q["observation_end"], q["file_type"]) == (
        "DGS10", "2026-01-01", "2026-01-02", "json"
    )


@pytest.mark.parametrize(
    "handler",
    [
        lambda r: (_ for _ in ()).throw(httpx.ConnectError(f"cannot reach {r.url}", request=r)),
        lambda r: httpx.Response(500, text=f"oops {r.url}"),
        lambda r: httpx.Response(503, json={"detail": "down"}),
    ],
    ids=["down", "not-json", "http-503"],
)
def test_source_failures_never_hold_the_key(handler) -> None:
    with pytest.raises(SourceError) as info:
        fetch_with(handler)(*DAY)
    assert KEY not in str(info.value)


def test_error_body_is_refused_without_the_key() -> None:
    payload = fetch_with(
        lambda r: httpx.Response(400, json={"error_code": 400, "error_message": f"api_key {KEY} is not registered"})
    )(*DAY)
    with pytest.raises(FredParseError) as info:
        parse_observations(payload)
    assert KEY not in str(info.value)


def test_years_back_handles_leap_day() -> None:
    assert years_back(dt.date(2028, 2, 29), 10) == dt.date(2018, 2, 28)
    assert years_back(dt.date(2026, 11, 14), 10) == dt.date(2016, 11, 14)


def test_later_run_look_back_follows_the_frequency() -> None:  # SPEC-0002 REQ-103
    assert [later_run_days(f) for f in ("Daily", "Daily, 7-Day", "Monthly", "Quarterly")] == [30, 30, 400, 400]
