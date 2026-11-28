"""`python -m ingest` — the daily job (PLAN-0001 T5, run by `.github/workflows/ingest.yml`).

Environment: `FRED_API_KEY` and `INGEST_DATABASE_URL` (GitHub Secrets; never printed). Exit 0 when the run record
says `success`, 1 when it says `failed` or the database cannot be reached, 2 when configuration is missing.
"""

from __future__ import annotations

import datetime as dt
import os
import sys

import httpx
import psycopg

from ingest.job import fred_fetch, run

SERIES_ID = "DGS10"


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
    with conn, httpx.Client() as client:
        result = run(conn, fred_fetch(client, api_key, SERIES_ID), lambda: dt.datetime.now(dt.timezone.utc), SERIES_ID)
        count, newest = conn.execute(
            "select count(*), max(observation_date) from markets.observations_latest where series_id = %s",
            (SERIES_ID,),
        ).fetchone()
    start, end = result.window
    print(f"run {result.run_id}: {result.result}, window {start} .. {end}, rows added {result.rows_added}")
    print(f"{SERIES_ID}: {count} dates stored, newest {newest}")
    if result.result != "success":
        print(f"error: {result.error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
