"""May this start of the Weekly run at all? The first working step of .github/workflows/weekly.yml (the owner's order of
2026-12-28; PLAN-0011's deviation of that day), before the packages are set up and before anything is read.

    python ingest/weekly_start.py        exit 0: go on; 1: stopped, with one fixed sentence

- ISSUE_REQUEST must have the form of a stored request's id. Nothing here prints it; GitHub's own step header shows it in
  the public log, where it says nothing: only the owner and the job can look a request up.
- No letter is started while the newsletter is being written: from the 2nd 20:00 to the 3rd 12:00 UTC of every month. The
  newsletter comes on each 3rd, so the rule holds each month, not in January alone. web/lib/weekly-generate.ts has the
  same rule for the button; web/tests/weekly-generate.test.ts compares the two.
Standard library only: it runs before the project's packages are there.
"""

from __future__ import annotations

import datetime as dt
import os
import re
import sys

QUIET_FROM, QUIET_TO = (2, 20), (3, 12)  # day of the month and hour, UTC; the end is the first moment that is free again
ID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")


def is_quiet(at: dt.datetime) -> bool:
    at = at.astimezone(dt.UTC)
    return QUIET_FROM <= (at.day, at.hour) < QUIET_TO


def refusal(request: str, at: dt.datetime) -> str | None:
    """Why this start stops, in fixed words, or None."""
    if not ID.fullmatch(request):
        return "a letter is written from a request the site stored; start it at Markets - Weekly"
    if is_quiet(at):
        return "no letter starts from the 2nd 20:00 to the 3rd 12:00 UTC, while the newsletter is being written"
    return None


def main() -> int:
    why = refusal(os.environ.get("ISSUE_REQUEST", ""), dt.datetime.now(dt.UTC))
    if why:
        print(f"weekly: stopped: {why}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
