"""Build the `postgres` user's session-pooler URL for `supabase db push --db-url` (owner, 2026-11-28).

No Management API token is used: the pooler host comes from INGEST_DATABASE_URL (the same Supavisor host the daily
job uses), the user is `postgres.<SUPABASE_PROJECT_REF>`, the password is SUPABASE_DB_PASSWORD, trimmed and
percent-encoded. Session mode, port 5432 (docs/domain/supabase.md).

Writes the URL to the file named by argv[1] (created owner-only) and prints only GitHub's `::add-mask::` command for
the encoded password, so a CLI error that echoes the URL shows `***` in the log. Nothing else is printed.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from urllib.parse import quote, urlsplit


def build(ingest_url: str, ref: str, password: str) -> str:
    host = urlsplit(ingest_url.strip()).hostname
    if not host or not host.endswith(".pooler.supabase.com"):
        raise ValueError("INGEST_DATABASE_URL does not name a Supabase pooler host")
    if not ref or not password.strip():
        raise ValueError("SUPABASE_PROJECT_REF or SUPABASE_DB_PASSWORD is empty")
    return f"postgresql://postgres.{ref}:{quote(password.strip(), safe='')}@{host}:5432/postgres"


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: pooler_db_url.py <output-file>", file=sys.stderr)
        return 2
    password = os.environ.get("SUPABASE_DB_PASSWORD", "")
    try:
        url = build(
            os.environ.get("INGEST_DATABASE_URL", ""), os.environ.get("SUPABASE_PROJECT_REF", "").strip(), password
        )
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    encoded = quote(password.strip(), safe="")
    for value in {encoded, password.strip()}:
        print(f"::add-mask::{value}")
    out = Path(argv[1])
    out.touch(mode=0o600)
    out.write_text(url, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
