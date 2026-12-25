"""PLAN-0008 T11 (CI database): the query the owner runs on the stored history (docs/perf/market-mood-test.sql) works in
PostgreSQL and answers what SPEC-0023 section 4.3 says, on made-up prices. Rolled back by the `db` fixture."""

from __future__ import annotations

import datetime as dt
import uuid

import psycopg

from tests.test_mood_query import SQL, check, made_up


def test_the_query_runs_in_postgresql_and_gives_what_the_rules_give(db: psycopg.Connection) -> None:
    series = made_up()
    now = dt.datetime.now(dt.timezone.utc)
    sources = dict(db.execute("select id, source_id from core.series where id = any(%s)", (list(series),)).fetchall())
    assert sources.keys() == series.keys(), "all six input series are in the registry"
    runs = {source: uuid.uuid4() for source in set(sources.values())}
    for source, run_id in runs.items():
        db.execute("insert into core.job_runs (run_id, source_id, started_at, ended_at, result) values (%s, %s, %s, %s, 'success')",
                   (run_id, source, now, now))
    with db.cursor() as cursor:
        cursor.executemany(
            "insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id) values (%s, %s, %s, %s, %s, %s)",
            [(sid, day, value, now, sources[sid], runs[sources[sid]]) for sid, points in series.items() for day, value in points.items()])
    check(db.execute(SQL).fetchall(), series)
