"""FRED fetch without the network (httpx.MockTransport): failures become SourceError texts without the key."""

from __future__ import annotations

import datetime as dt
import socket

import httpx
import pytest

from ingest import job
from ingest.fred import FredParseError, parse_observations
from ingest.job import SourceError, fred_fetch, history_start, later_run_days, months_back, run_start, years_back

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


def test_a_server_that_accepts_and_never_answers_is_waited_for_once(monkeypatch: pytest.MonkeyPatch) -> None:
    """A real socket: it takes connections and says nothing. The first series waits, the next fail at once."""
    with socket.create_server(("127.0.0.1", 0)) as silent, httpx.Client(trust_env=False) as client:
        monkeypatch.setattr(job, "FRED_URL", f"http://127.0.0.1:{silent.getsockname()[1]}/")
        monkeypatch.setattr(job, "FRED_SECONDS", 1.0)
        for series_id in ("DGS10", "DGS2", "VIXCLS"):
            with pytest.raises(SourceError, match="FRED request failed: ReadTimeout") as info:
                fred_fetch(client, KEY, series_id)(*DAY)
            assert KEY not in str(info.value)
        silent.setblocking(False)
        connections = 0  # counted, not timed: a loaded machine cannot change it
        while True:
            try:
                silent.accept()[0].close()
            except BlockingIOError:
                break
            connections += 1
    assert connections == 1, "one series asked and waited, the other two did not ask"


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


def test_months_back_falls_back_to_the_month_end() -> None:
    assert months_back(dt.date(2016, 11, 29), 13) == dt.date(2015, 10, 29)
    assert months_back(dt.date(2017, 3, 31), 1) == dt.date(2017, 2, 28)
    assert months_back(dt.date(2016, 1, 15), 13) == dt.date(2014, 12, 15)


def test_history_start_adds_13_months_for_monthly_and_quarterly_series() -> None:
    today = dt.date(2026, 11, 29)
    assert history_start(today, "Daily") == dt.date(2016, 11, 29)
    assert history_start(today, "Monthly") == dt.date(2015, 10, 29)
    assert history_start(today, "Quarterly") == dt.date(2015, 10, 29)


def test_run_start_backfills_a_series_stored_too_short_once() -> None:
    today = dt.date(2026, 11, 29)
    # nothing stored: the full history
    assert run_start(today, "Monthly", None) == dt.date(2015, 10, 29)
    # CPI stored from Dec 2016 (10 years only): fetched again from the history start
    assert run_start(today, "Monthly", dt.date(2016, 12, 1)) == dt.date(2015, 10, 29)
    # after that backfill (first month Nov 2015): an ordinary later run
    assert run_start(today, "Monthly", dt.date(2015, 11, 1)) == today - dt.timedelta(days=400)
    # GDP's first quarter after the history start (Jan 1) is not "too short"
    assert run_start(today, "Quarterly", dt.date(2016, 1, 1)) == today - dt.timedelta(days=400)
    # a daily series stored for 10 years: a later run
    assert run_start(today, "Daily", dt.date(2016, 11, 28)) == today - dt.timedelta(days=30)


def test_fmp_history_is_capped_at_13_months() -> None:
    # owner, 2026-11-29: FMP's terms restrict accumulating its data, so ETF prices look back 13 months at most
    today = dt.date(2026, 11, 29)
    assert history_start(today, "Daily", "fmp") == dt.date(2025, 10, 29)
    assert run_start(today, "Daily", None, "fmp") == dt.date(2025, 10, 29)
    # 13 months stored: an ordinary later run, no backfill toward 10 years
    assert run_start(today, "Daily", dt.date(2025, 10, 29), "fmp") == today - dt.timedelta(days=30)
    assert history_start(today, "Daily", "fred") == dt.date(2016, 11, 29)
