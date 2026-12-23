"""SPEC-0019 REQ-1903, AC-1910; ADR-0109 decision 4 (PLAN-0006 T13): "should this start write?" — the `slot` job of
.github/workflows/newsletter.yml asks it before the writer job may start.

    python -m ingest.newsletter_schedule          the `slot` job
    python -m ingest.newsletter_schedule again    the writer job's first working step, for a scheduled start: asks the
                                                  database once more inside the job's group (`written=true|false`)

- A `generated` start (by hand, or the site's Generate) always writes.
- A `scheduled` start — the scheduler's dispatch with its month, or a backup (a `schedule` event: no inputs; its kind
  is fixed and its period is the previous calendar month, worked out here) — writes if and only if (a) the database
  holds no good (`ok`) scheduled issue of that kind and period, and (b) no run of this workflow that was started before
  this one, and whose name begins with that kind and "scheduled", is running or waiting. A refused issue is not an
  `ok` row and its run ended as failed, so the next backup tries again.
- The run list cannot be read → the database's answer alone decides (ADR-0109, decision 4).
- The database cannot be read, or the inputs cannot be right → the step fails with `run=false`: no writer starts,
  GitHub emails the owner, and the next backup asks again. Never a silent "write" and never a silent "nothing".

Reads EVENT_NAME and ISSUE_KIND, ISSUE_ORIGIN, ISSUE_PERIOD (the event and the workflow's inputs), GH_TOKEN (the job's
own token, `actions: read`), GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_NUMBER, GITHUB_RUN_ATTEMPT and INGEST_DATABASE_URL; writes `run`,
`kind`, `origin` and `period` to $GITHUB_OUTPUT. What the run list answers is data: names are compared with fixed words
and nothing of them is printed, stored or passed on. The log is public: fixed words only, and a fault's kind, never
its message.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

API = "https://api.github.com"
WORKFLOW = "newsletter.yml"
BACKUP_KIND = "regulatory"  # both backup entries of the workflow are the regulatory kind's (ADR-0109, decision 3)
KINDS = ("regulatory",)
ORIGINS = ("scheduled", "generated")
EVENTS = ("schedule", "workflow_dispatch")  # what starts a scheduled issue: a backup, the scheduler's dispatch
LOOK_BACK = dt.timedelta(days=2)  # a run that is still running or waiting was started within the last hours
MAX_ANSWER = 5_000_000  # bytes of the run list

Month = tuple[dt.date, dt.date]


class Stop(Exception):
    """The check cannot go on. The text is one of this file's own fixed sentences, so it may be printed."""


@dataclass(frozen=True)
class Start:
    kind: str
    origin: str
    period: Month | None  # a whole month; None only for a generated start


def previous_month(today: dt.date) -> Month:
    """The first and last day of the calendar month before `today`'s."""
    last = today.replace(day=1) - dt.timedelta(days=1)
    return last.replace(day=1), last


def read_start(env: Mapping[str, str], today: dt.date) -> Start:
    """What is starting: a backup by the event alone, a dispatched start by its inputs, checked."""
    event = env.get("EVENT_NAME", "")
    if event == "schedule":
        return Start(BACKUP_KIND, "scheduled", previous_month(today))
    if event != "workflow_dispatch":
        raise Stop("the event is neither a schedule nor a dispatch")
    kind, origin, period = (env.get(f"ISSUE_{name}", "") for name in ("KIND", "ORIGIN", "PERIOD"))
    if kind not in KINDS:
        raise Stop("the input kind is not a kind that is built")
    if origin not in ORIGINS:
        raise Stop("the input origin is neither scheduled nor generated")
    if origin == "generated":
        return Start(kind, origin, None)  # its period is the writer job's to check
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}", period):
        raise Stop("a scheduled start needs a period written as YYYY-MM")
    try:
        first = dt.date(int(period[:4]), int(period[5:]), 1)
    except ValueError:
        raise Stop("the input period is not a month") from None
    return Start(kind, origin, previous_month((first + dt.timedelta(days=31)).replace(day=1)))


def should_write(origin: str, kind: str, *, exists: bool, runs: Sequence[Any] | None, own_id: int,
                 own_number: int, attempt: int = 1) -> bool:
    """ADR-0109, decision 4. `exists`: the database holds a good scheduled issue of the kind and period; `runs`: the
    workflow's run list as GitHub answered it, or None when it could not be read; `attempt`: 1 unless the run was
    started again from GitHub's page."""
    if origin not in ORIGINS or kind not in KINDS:
        raise Stop("the origin or the kind is not known")
    if origin == "generated":
        return True
    if exists:
        return False
    return not any(_in_the_way(run, kind, own_id, own_number, first=attempt == 1) for run in runs or ())


def _in_the_way(run: Any, kind: str, own_id: int, own_number: int, *, first: bool = True) -> bool:
    """A scheduled run of the kind, not this one, started before this one, and not finished.

    Only an earlier run counts: of two starts of the same minute the later one sees the earlier and writes nothing, the
    earlier one writes; counted both ways, both would write nothing. A run whose number cannot be read is counted.
    A run started again ("Re-run all jobs") keeps its old number, which then says nothing of the order: not on its
    `first` attempt, every other such run counts."""
    if not isinstance(run, dict) or run.get("id") == own_id:
        return False
    # A pull request from a fork can change the workflow's file and so list a run of any name under this workflow;
    # the schedule and a dispatch need the repository's own rights.
    event = run.get("event")
    if not isinstance(event, str) or event not in EVENTS:
        return False
    title, words = run.get("display_title"), f"newsletter {kind} scheduled"
    if not isinstance(title, str) or not (title == words or title.startswith(f"{words} ")):
        return False
    number = run.get("run_number")
    if first and type(number) is int and number > own_number:
        return False
    return run.get("status") != "completed"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect is refused, not followed: the library would send the job's token on to the other host."""

    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


_OPENER = urllib.request.build_opener(_NoRedirect)


def other_runs(repo: str, since: dt.datetime, token: str) -> list[Any]:
    """The newest runs of the newsletter's workflow, of every event, as GitHub lists them."""
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo) or ".." in repo:
        raise Stop("the repository's name is not a name")
    query = urllib.parse.urlencode({"per_page": "100", "created": f">={since:%Y-%m-%dT%H:%M:%SZ}"})
    request = urllib.request.Request(
        f"{API}/repos/{repo}/actions/workflows/{WORKFLOW}/runs?{query}",
        headers={"Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}",
                 "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "market-intel-schedule"},
    )
    with _OPENER.open(request, timeout=20) as response:  # a fixed https host; a redirect ends as a fault
        return list(json.loads(response.read(MAX_ANSWER)).get("workflow_runs") or [])


SQL_EXISTS = (
    "select exists (select 1 from markets.issues where kind = %s and origin = 'scheduled' and status = 'ok'"
    " and period_start = %s and period_end = %s)"
)


def issue_exists(conn: Any, kind: str, period: Month) -> bool:
    return bool(conn.execute(SQL_EXISTS, (kind, *period)).fetchone()[0])


def _exists_in_database(start: Start) -> bool:
    """Asked as the job's role, which may read the issues; nothing is written."""
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    if not url:
        raise Stop("INGEST_DATABASE_URL is not set")
    if start.period is None:
        raise Stop("a scheduled start without a period")
    import psycopg

    with psycopg.connect(url, connect_timeout=20) as conn:
        return issue_exists(conn, start.kind, start.period)


def _today() -> dt.date:
    return dt.datetime.now(dt.UTC).date()


def _why(exc: Exception) -> str:
    """What may be said of a fault: this file's own sentence, or the fault's kind — a message may hold an address."""
    return str(exc) if isinstance(exc, Stop) else f"a fault of the check ({type(exc).__name__})"


def _decide() -> tuple[Start, bool, str]:
    start = read_start(os.environ, _today())
    if start.origin == "generated":
        return start, True, "a start by hand or by Generate: writing"
    own_id, own_number = int(os.environ["GITHUB_RUN_ID"]), int(os.environ["GITHUB_RUN_NUMBER"])
    # The run list first, the database second: a run that stores its issue and ends between the two readings is then
    # still in the list or already in the database. The other way round it could be in neither.
    runs: list[Any] | None
    try:
        runs, unread = other_runs(os.environ["GITHUB_REPOSITORY"], dt.datetime.now(dt.UTC) - LOOK_BACK,
                                  os.environ.get("GH_TOKEN", "")), ""
    except Exception as exc:  # noqa: BLE001 — the database's answer alone decides; the kind only (no address, no token)
        runs, unread = None, type(exc).__name__
    if _exists_in_database(start):
        return start, False, "the issue exists: nothing to write"
    if runs is None:
        return start, True, f"no issue yet, and the run list could not be read ({unread}): writing"
    given = os.environ.get("GITHUB_RUN_ATTEMPT", "")
    attempt = int(given) if re.fullmatch(r"[1-9][0-9]{0,5}", given) else 2  # not readable: not taken for the first
    other = "earlier" if attempt == 1 else "other"
    if should_write(start.origin, start.kind, exists=False, runs=runs, own_id=own_id, own_number=own_number,
                    attempt=attempt):
        return start, True, f"no issue yet and no {other} run: writing"
    return start, False, f"an {other} scheduled run is running or waiting: nothing to write"


def _output(lines: Mapping[str, str]) -> None:
    if out := os.environ.get("GITHUB_OUTPUT"):
        with open(out, "a", encoding="utf-8") as f:
            f.write("".join(f"{name}={value}\n" for name, value in lines.items()))


def _again() -> int:
    """The writer job's first working step, for a scheduled start, inside the job's group: is the issue written by now?

    The slot's yes can be old — the job waited in its group behind the run that then stored the issue, or "Re-run
    failed jobs" started the job alone with the yes of an earlier attempt. `written=true` skips every later step and
    the job ends green; a fault fails the job before anything is read or written."""
    try:
        start = read_start({**{name: os.environ.get(name, "") for name in ("ISSUE_KIND", "ISSUE_ORIGIN", "ISSUE_PERIOD")},
                            "EVENT_NAME": "workflow_dispatch"}, _today())
        if start.origin != "scheduled":
            raise Stop("the question is for a scheduled start only")
        written = _exists_in_database(start)
    except Exception as exc:  # noqa: BLE001 — fail closed: the job fails; see _why for what may be said
        print(f"newsletter: stopped: {_why(exc)}")
        return 1
    print("newsletter: already written - nothing to do" if written else "newsletter: not written yet - going on")
    _output({"written": "true" if written else "false"})
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args == ["again"]:
        return _again()
    if args:
        print("usage: python -m ingest.newsletter_schedule [again]")
        return 2
    try:
        start, write, note = _decide()
    except Exception as exc:  # noqa: BLE001 — fail closed: no writer, a failed run; see _why for what may be said
        print(f"slot: stopped: {_why(exc)}")
        _output({"run": "false"})
        return 1
    period = f"{start.period[0]:%Y-%m}" if start.period else ""
    print(f"slot: {start.kind} {start.origin}{period and f' {period}'}: {note}")
    _output({"run": "true" if write else "false", "kind": start.kind, "origin": start.origin, "period": period})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
