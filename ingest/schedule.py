"""SPEC-0013 REQ-1320, REQ-1321: the GitHub backup schedule. Supabase (pg_cron + pg_net, ADR-0103) starts each part on
time through `workflow_dispatch`; GitHub's own cron runs each part again about 40 minutes later as a backup, and this
check makes that backup do nothing when the dispatched run for the same part already happened (succeeded or is still
running) in the window. Standard library only, so the check needs no .venv.

    python -m ingest.schedule <workflow file> "<run name>" <window minutes>

Reads GH_TOKEN (the job's own GITHUB_TOKEN, actions: read) and GITHUB_REPOSITORY; writes `run=true|false` to
$GITHUB_OUTPUT and one line to the log. Any doubt (the API cannot be read) runs the backup: a second run of a part is
harmless (feeds and prices skip what is stored; the digest is written again in place), a missed one is not.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import sys
import urllib.parse
import urllib.request
from typing import Any

API = "https://api.github.com"


def already_ran(runs: list[dict[str, Any]], title: str) -> bool:
    """True when a dispatched run named `title` succeeded or has not finished yet."""
    for run in runs:
        if run.get("event") != "workflow_dispatch" or run.get("display_title") != title:
            continue
        if run.get("status") != "completed" or run.get("conclusion") == "success":
            return True
    return False


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect is refused, not followed: the library would send the job's token on to the other host."""

    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


_OPENER = urllib.request.build_opener(_NoRedirect)


def dispatched_runs(repo: str, workflow: str, since: dt.datetime, token: str) -> list[dict[str, Any]]:
    query = urllib.parse.urlencode({
        "event": "workflow_dispatch", "per_page": "50", "created": f">={since:%Y-%m-%dT%H:%M:%SZ}",
    })
    request = urllib.request.Request(
        f"{API}/repos/{repo}/actions/workflows/{workflow}/runs?{query}",
        headers={"Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}",
                 "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "market-intel-schedule"},
    )
    with _OPENER.open(request, timeout=20) as response:  # a fixed https host; a redirect ends as a fault
        return list(json.load(response).get("workflow_runs") or [])


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 3:
        print('usage: python -m ingest.schedule <workflow file> "<run name>" <window minutes>')
        return 2
    workflow, title, minutes = args[0], args[1], int(args[2])
    since = dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=minutes)
    try:
        ran = already_ran(dispatched_runs(os.environ["GITHUB_REPOSITORY"], workflow, since,
                                          os.environ.get("GH_TOKEN", "")), title)
        note = f"'{title}' {'already ran' if ran else 'did not run'} since {since:%H:%M} UTC"
    except Exception as exc:  # noqa: BLE001 — any doubt runs the backup; the type only (no URL, no token)
        ran, note = False, f"the run list could not be read ({type(exc).__name__})"
    print(f"backup: {note}: {'skipped' if ran else 'running'}")
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as f:
            f.write(f"run={'false' if ran else 'true'}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
