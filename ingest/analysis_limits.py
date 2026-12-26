"""SPEC-0018 REQ-1812, ADR-0115 decision 4 (PLAN-0014 T5): the limits of the country analysis, held by the run itself so
that they hold however it was started. The first step of .github/workflows/country-analysis.yml, before anything is
read or written:

    python -m ingest.analysis_limits <country>

- the country is one of the fixed list;
- at most 10 runs in a Tbilisi day, over all countries together: an 11th is refused;
- none sooner than 5 minutes after the previous run ended;
- a re-run of an old run is refused: it would keep its old number and pass unseen;
- a run list that cannot be read refuses the run. A redirect is not followed.

Only this workflow's own runs with a lower number than this one's count; a run waiting behind this one does not. Reads
GH_TOKEN (the job's own token, `actions: read`), GITHUB_REPOSITORY, GITHUB_RUN_NUMBER and GITHUB_RUN_ATTEMPT. The log is
public: this file's own sentences and a count.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from collections.abc import Sequence
from typing import Any
from zoneinfo import ZoneInfo

from ingest.analysis_facts import COUNTRIES
from ingest.newsletter_schedule import _OPENER

API = "https://api.github.com"
WORKFLOW = "country-analysis.yml"
RUNS_A_DAY = 10
WAIT_AFTER_END = dt.timedelta(minutes=5)
LOOK_BACK = dt.timedelta(days=2)
MAX_ANSWER = 5_000_000  # bytes of the run list
TBILISI = ZoneInfo("Asia/Tbilisi")

DAY = "10 runs were started today already"
WAIT = "the previous run ended less than 5 minutes ago, or has not ended"
RERUN = "a run is not started again; start a new one"
UNREADABLE = "the list of runs could not be read"


def _now() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


def _moment(text: str) -> dt.datetime:
    moment = dt.datetime.fromisoformat(text)
    if moment.tzinfo is None:
        raise ValueError("a time without a zone")
    return moment


def _earlier(runs: Any, own_number: int) -> list[tuple[dt.datetime, dt.datetime | None]]:
    """(started, ended — None while it has not) of every run before this one; ValueError when a run cannot be read."""
    if not isinstance(runs, list):
        raise ValueError("no list")
    found = []
    for run in runs:
        if not isinstance(run, dict) or type(run.get("run_number")) is not int or not all(
                isinstance(run.get(key), str) for key in ("status", "created_at", "updated_at")):
            raise ValueError("a run without its number, state or times")
        if run["run_number"] < own_number:
            found.append((_moment(run["created_at"]), _moment(run["updated_at"]) if run["status"] == "completed" else None))
    return found


def _today(earlier: Sequence[tuple[dt.datetime, Any]], now: dt.datetime) -> int:
    return sum(started.astimezone(TBILISI).date() == now.astimezone(TBILISI).date() for started, _ in earlier)


def refusal(runs: Any, own_number: int, attempt: int, now: dt.datetime) -> str | None:
    """Why this run may not go on, or None."""
    if attempt != 1:
        return RERUN
    try:
        earlier = _earlier(runs, own_number)
    except ValueError:
        return UNREADABLE
    if _today(earlier, now) >= RUNS_A_DAY:
        return DAY
    if any(ended is None or now - ended < WAIT_AFTER_END for _, ended in earlier):
        return WAIT
    return None


def _runs(repo: str, token: str, since: dt.datetime) -> Any:
    """The newest runs of this workflow, as GitHub lists them."""
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo) or ".." in repo:
        raise ValueError("the repository's name is not a name")
    query = urllib.parse.urlencode({"per_page": "100", "created": f">={since:%Y-%m-%dT%H:%M:%SZ}"})
    request = urllib.request.Request(
        f"{API}/repos/{repo}/actions/workflows/{WORKFLOW}/runs?{query}",
        headers={"Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}",
                 "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "market-intel-country-analysis"},
    )
    with _OPENER.open(request, timeout=20) as response:  # a redirect ends as a fault
        return json.loads(response.read(MAX_ANSWER))["workflow_runs"]


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 1 or args[0] not in COUNTRIES:
        print(f"limits: the country is not one of {', '.join(COUNTRIES)}")
        return 2
    now = _now()
    try:
        number, attempt = int(os.environ["GITHUB_RUN_NUMBER"]), int(os.environ["GITHUB_RUN_ATTEMPT"])
        runs = _runs(os.environ["GITHUB_REPOSITORY"], os.environ.get("GH_TOKEN", ""), now - LOOK_BACK)
        why = refusal(runs, number, attempt, now)
    except Exception:  # noqa: BLE001 — any doubt refuses the run; a message could hold an address
        runs, number, why = [], 0, UNREADABLE
    if why:
        print(f"limits: stopped: {why}")
        return 1
    print(f"limits: {_today(_earlier(runs, number), now)} of {RUNS_A_DAY} runs before this one today: going on")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
