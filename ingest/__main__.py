"""`python -m ingest` — the daily job (PLAN-0001 T5, SPEC-0002 REQ-103; run by `.github/workflows/ingest.yml`).

Runs every series in the registry of the FRED, NBG, Geostat and price sources (`core.series`), one after another; one
run record per series. FRED series go through ingest/job.py's FRED fetch, the Georgia ones through ingest/georgia.py
(SPEC-0003), the ETF prices through the price adapter ingest/prices.py (SPEC-0004: Yahoo Finance in one batch, FMP as
fallback). Then News (Finnhub) and the Regulatory Radar (regulators' feeds) through ingest/feeds.py.

Environment: `FRED_API_KEY` and `INGEST_DATABASE_URL` (GitHub Secrets; never printed); `FMP_API_KEY` and
`FINNHUB_API_KEY` are optional — without them the FMP fallback, or the News source, is skipped with a note.

Exit 0 when every series' run says `success`, 1 when one says `failed` or the database cannot be reached, 2 when
configuration is missing. Prices that neither Yahoo nor FMP could give, a symbol outside the FMP plan, and every News
or Radar failure are recorded as failed runs and printed as notes, but never make the job exit 1 (owner, 2026-11-29).
"""

from __future__ import annotations

import datetime as dt
import os
import sys
from collections.abc import Callable

import httpx
import psycopg

from ingest import feeds, fmp, georgia, prices
from ingest.job import Sourced, SourceError, fred_fetch, history_start, run

FRED_SOURCES = ("fred", "fred-third-party")
GEORGIA_SOURCES = ("nbg", "geostat")
PRICE_SOURCES = ("yahoo", "fmp")


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # L-001
    api_key = os.environ.get("FRED_API_KEY", "").strip()
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    fmp_key = os.environ.get("FMP_API_KEY", "").strip()
    finnhub_key = os.environ.get("FINNHUB_API_KEY", "").strip()
    missing = [name for name, value in (("FRED_API_KEY", api_key), ("INGEST_DATABASE_URL", url)) if not value]
    if missing:
        print(f"not set: {', '.join(missing)}", file=sys.stderr)
        return 2
    try:
        conn = psycopg.connect(url, autocommit=True, connect_timeout=20)
    except psycopg.OperationalError as exc:
        print(f"database connect failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    failed: list[str] = []
    notes: list[str] = []
    with conn, httpx.Client() as client:
        rows = conn.execute(
            "select id, source_id from core.series where source_id = any(%s) order by id",
            (list(FRED_SOURCES + GEORGIA_SOURCES + PRICE_SOURCES),),
        ).fetchall()
        series_ids = [r[0] for r in rows]

        # Prices: one batch for every symbol, over the longest window any of them needs (each run keeps its own)
        symbols = [sid for sid, source in rows if source in PRICE_SOURCES]
        price_results: dict[str, prices.PriceResult] = {}
        if symbols:
            if not fmp_key:
                print("FMP_API_KEY not set: no FMP fallback for prices")
            today = now().date()
            fallback = prices.FmpSource(client, fmp_key) if fmp_key else None
            price_results = prices.fetch_prices(
                symbols, history_start(today, "Daily", "yahoo"), today, prices.YahooSource(), fallback
            )

        for series_id, source_id in rows:
            if source_id in FRED_SOURCES:
                fetch = fred_fetch(client, api_key, series_id)
            elif source_id in PRICE_SOURCES:
                fetch = _price_fetch(price_results[series_id])
            else:
                fetch = georgia.fetch_for(client, series_id)
            result = run(conn, fetch, now, series_id)
            count, newest = conn.execute(
                "select count(*), max(observation_date) from markets.observations_latest where series_id = %s",
                (series_id,),
            ).fetchone()
            start, end = result.window
            via = ""
            if source_id in PRICE_SOURCES and price_results[series_id].source_id:
                via = f" via {price_results[series_id].source_id}"
            print(
                f"{series_id}: {result.result}{via}, window {start} .. {end}, rows added {result.rows_added};"
                f" {count} dates stored, newest {newest}"
            )
            if result.result != "success":
                error = result.error or ""
                print(f"{series_id} error: {error}", file=sys.stderr)
                if error.startswith((fmp.PLAN_LIMIT, prices.SOFT_FAIL)):
                    notes.append(series_id)  # recorded as failed in core.job_runs; not a reason to exit 1
                else:
                    failed.append(series_id)

        if not finnhub_key:
            print("FINNHUB_API_KEY not set: News is skipped")
        for fr in feeds.run_all(conn, client, finnhub_key, now):
            print(f"{fr.source_id}: {fr.result}, items added {fr.rows_added}")
            if fr.result != "success":
                print(f"{fr.source_id} note: {fr.error}")
                notes.append(fr.source_id)

    print(f"{len(series_ids)} series, {len(failed)} failed{': ' + ', '.join(failed) if failed else ''}")
    if notes:
        print(f"{len(notes)} with a note (recorded as failed, not a job failure): {', '.join(notes)}")
    return 1 if failed or not series_ids else 0


def _price_fetch(result: prices.PriceResult) -> Callable[[dt.date, dt.date], Sourced]:
    """The batch's answer for one symbol, handed to ingest/job.py's run like any other fetch."""

    def fetch(start: dt.date, end: dt.date) -> Sourced:
        if result.series is None or result.source_id is None:
            raise SourceError(result.error or f"{prices.SOFT_FAIL} no prices")
        return Sourced(result.series, result.source_id)

    return fetch


if __name__ == "__main__":
    sys.exit(main())
