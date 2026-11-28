"""PLAN-0001 T3 — live proof that `ingest_writer` logs in through Supabase's session pooler (ADR-0101).

Run by the manual workflow `.github/workflows/pooler-probe.yml` with `INGEST_DATABASE_URL` from GitHub Secrets.
It inserts one row into `public.pooler_probe`, then checks that UPDATE and DELETE are refused. It never prints the
connection string or any part of it; on success the last line is "insert ok, update refused, delete refused".
"""

from __future__ import annotations

import os
import sys

import psycopg
from psycopg import errors


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # L-001
    url = os.environ.get("INGEST_DATABASE_URL", "")
    if not url:
        print("INGEST_DATABASE_URL is not set", file=sys.stderr)
        return 2
    try:
        conn = psycopg.connect(url, autocommit=True, connect_timeout=20)
    except psycopg.OperationalError as exc:
        # The driver's message can name the host; it never holds the password. Print only the error class.
        print(f"connect failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    with conn:
        user, superuser, bypass = conn.execute(
            "select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user"
        ).fetchone()
        print(f"connected as {user} (superuser={superuser}, bypassrls={bypass})")
        if user != "ingest_writer" or superuser or bypass:
            print("wrong role: expected ingest_writer without superuser or bypassrls", file=sys.stderr)
            return 1
        row_id = conn.execute(
            "insert into public.pooler_probe (note) values ('T3 pooler proof') returning id"
        ).fetchone()[0]
        print("insert ok")
        refused = []
        for verb, sql in (
            ("update", "update public.pooler_probe set note = 'changed' where id = %s"),
            ("delete", "delete from public.pooler_probe where id = %s"),
        ):
            try:
                conn.execute(sql, (row_id,))
            except errors.InsufficientPrivilege:
                print(f"{verb} refused")
                refused.append(verb)
            else:
                print(f"{verb} was NOT refused", file=sys.stderr)
        if len(refused) != 2:
            return 1
    print("insert ok, update refused, delete refused")
    return 0


if __name__ == "__main__":
    sys.exit(main())
