"""`python -m ingest` — the daily job (PLAN-0001 T5, SPEC-0002 REQ-103; run by `.github/workflows/ingest.yml`).

Runs every FRED series in the registry (`core.series` rows of the FRED sources), one after another; one run record
per series. Environment: `FRED_API_KEY` and `INGEST_DATABASE_URL` (GitHub Secrets; never printed). Exit 0 when every
run record says `success`, 1 when any says `failed` or the database cannot be reached, 2 when configuration is missing.
"""

from __future__ import annotations

import datetime as dt
import os
import sys

import httpx
import psycopg

from ingest.job import fred_fetch, run

FRED_SOURCES = ("fred", "fred-third-party")


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # L-001
    api_key = os.environ.get("FRED_API_KEY", "").strip()
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    missing = [name for name, value in (("FRED_API_KEY", api_key), ("INGEST_DATABASE_URL", url)) if not value]
    if missing:
        print(f"not set: {', '.join(missing)}", file=sys.stderr)
        return 2
    try:
        conn = psycopg.connect(url, autocommit=True, connect_timeout=20)
    except psycopg.OperationalError as exc:
        print(f"database connect failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    failed: list[str] = []
    with conn, httpx.Client() as client:
        series_ids = [
            r[0]
            for r in conn.execute(
                "select id from core.series where source_id = any(%s) order by id", (list(FRED_SOURCES),)
            ).fetchall()
        ]
        for series_id in series_ids:
            result = run(conn, fred_fetch(client, api_key, series_id), lambda: dt.datetime.now(dt.timezone.utc), series_id)
            count, newest = conn.execute(
                "select count(*), max(observation_date) from markets.observations_latest where series_id = %s",
                (series_id,),
            ).fetchone()
            start, end = result.window
            print(
                f"{series_id}: {result.result}, window {start} .. {end}, rows added {result.rows_added};"
                f" {count} dates stored, newest {newest}"
            )
            if result.result != "success":
                print(f"{series_id} error: {result.error}", file=sys.stderr)
                failed.append(series_id)
    print(f"{len(series_ids)} series, {len(failed)} failed{': ' + ', '.join(failed) if failed else ''}")
    return 1 if failed or not series_ids else 0


if __name__ == "__main__":
    sys.exit(main())
