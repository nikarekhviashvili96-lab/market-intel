"""`python -m ingest` — the daily job (PLAN-0001 T5, SPEC-0002 REQ-103; run by `.github/workflows/ingest.yml`).

Runs every series in the registry of the FRED, NBG and Geostat sources (`core.series`), one after another; one run
record per series. FRED series go through ingest/job.py's FRED fetch, the Georgia ones through ingest/georgia.py
(SPEC-0003), the ETF prices through ingest/fmp.py. `FMP_API_KEY` is optional: without it the FMP
series are skipped with a note (not a failure) until the owner adds the secret. Environment: `FRED_API_KEY` and `INGEST_DATABASE_URL` (GitHub Secrets; never printed). Exit 0 when every
run record says `success`, 1 when any says `failed` or the database cannot be reached, 2 when configuration is missing.
"""

from __future__ import annotations

import datetime as dt
import os
import sys

import httpx
import psycopg

from ingest import fmp, georgia
from ingest.job import fred_fetch, run

FRED_SOURCES = ("fred", "fred-third-party")
GEORGIA_SOURCES = ("nbg", "geostat")
FMP_SOURCES = ("fmp",)


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # L-001
    api_key = os.environ.get("FRED_API_KEY", "").strip()
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    fmp_key = os.environ.get("FMP_API_KEY", "").strip()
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
    not_in_plan: list[str] = []
    with conn, httpx.Client() as client:
        rows = conn.execute(
            "select id, source_id from core.series where source_id = any(%s) order by id",
            (list(FRED_SOURCES + GEORGIA_SOURCES + FMP_SOURCES),),
        ).fetchall()
        if not fmp_key and any(r[1] in FMP_SOURCES for r in rows):
            print("FMP_API_KEY not set: the ETF series are skipped")
            rows = [r for r in rows if r[1] not in FMP_SOURCES]
        series_ids = [r[0] for r in rows]
        for series_id, source_id in rows:
            if source_id in FRED_SOURCES:
                fetch = fred_fetch(client, api_key, series_id)
            elif source_id in FMP_SOURCES:
                fetch = fmp.fmp_fetch(client, fmp_key, series_id)
            else:
                fetch = georgia.fetch_for(client, series_id)
            result = run(conn, fetch, lambda: dt.datetime.now(dt.timezone.utc), series_id)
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
                if (result.error or "").startswith(fmp.PLAN_LIMIT):
                    not_in_plan.append(series_id)  # recorded as failed in core.job_runs; not a reason to exit 1
                else:
                    failed.append(series_id)
    print(f"{len(series_ids)} series, {len(failed)} failed{': ' + ', '.join(failed) if failed else ''}")
    if not_in_plan:
        print(f"{len(not_in_plan)} not in the FMP plan (owner's subscription): {', '.join(not_in_plan)}")
    return 1 if failed or not series_ids else 0


if __name__ == "__main__":
    sys.exit(main())
