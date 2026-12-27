"""SPEC-0020 REQ-2009, AC-2010 (PLAN-0011 T9): "should this weekly start write?" — the `weekly-slot` job of
.github/workflows/newsletter.yml asks it before the `weekly` job may start. It is the regulatory kind's question
(ingest/newsletter_schedule.py, ADR-0109 decision 4) asked for the kind "weekly" and a week; that file is not changed,
and its reading of the run list, its database question and its words for a fault are used as they are.

    python -m ingest.weekly_schedule          the `weekly-slot` job
    python -m ingest.weekly_schedule again    the `weekly` job's first working step, for a scheduled start: asks the
                                              database once more inside the job's group (`written=true|false`)

- A `generated` start (by hand, or the site's Generate) always writes.
- A `scheduled` start — the scheduler's dispatch, or a backup (a `schedule` event on a Saturday: no inputs) — stands
  for one week: the one its period names by its Friday (YYYY-MM-DD), or with no period the last finished week. It writes
  if and only if (a) the database holds no good (`ok`) scheduled weekly letter of that week, and (b) no run of this
  workflow that was started before this one, and whose name begins with "newsletter weekly scheduled", is running or
  waiting — unless that run's name ends with another week's Friday (a start by hand for an older week is not in this
  week's way). A refused letter is not an `ok` row, so the next backup tries again. The monthly issue's run is another
  kind: it is not in the way here, and the `weekly` job waits behind it in the writers' one group.
- The run list cannot be read → the database's answer alone decides.
- The database cannot be read, or the inputs cannot be right → the step fails with `run=false`: no writer starts,
  GitHub emails the owner, and the next backup asks again.

Reads EVENT_NAME and ISSUE_KIND, ISSUE_ORIGIN, ISSUE_PERIOD, GH_TOKEN (the job's own token, `actions: read`),
GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_NUMBER and INGEST_DATABASE_URL; writes `run`, `kind`, `origin` and `period`
(the week's Friday) to $GITHUB_OUTPUT. The log is public: fixed words only, and a fault's kind, never its message.
"""

from __future__ import annotations

import datetime as dt
import os
import re
import sys
from collections.abc import Mapping, Sequence
from typing import Any

from ingest import newsletter_schedule as schedule
from ingest.newsletter_schedule import LOOK_BACK, ORIGINS, WORKFLOW, Start, Stop, other_runs
from ingest.weekly_facts import Week, last_finished_week

__all__ = ["KIND", "WORKFLOW", "main", "other_runs", "read_start", "should_write"]

KIND = "weekly"  # both Saturday backup entries of the workflow are this kind's


def _period(week: Week) -> tuple[dt.date, dt.date]:
    """Saturday to Friday: what ingest/weekly.py stores as a letter's period_start and period_end."""
    return week.start.date(), week.friday


def read_start(env: Mapping[str, str], now: dt.datetime) -> Start:
    """What is starting: a backup by the event alone, a dispatched start by its inputs, checked."""
    event = env.get("EVENT_NAME", "")
    if event == "schedule":
        return Start(KIND, "scheduled", _period(last_finished_week(now)))
    if event != "workflow_dispatch":
        raise Stop("the event is neither a schedule nor a dispatch")
    kind, origin, period = (env.get(f"ISSUE_{name}", "") for name in ("KIND", "ORIGIN", "PERIOD"))
    if kind != KIND:
        raise Stop("the input kind is not the weekly kind")
    if origin not in ORIGINS:
        raise Stop("the input origin is neither scheduled nor generated")
    if origin == "generated":
        return Start(kind, origin, None)  # its period is the `weekly` job's to check
    if not period:
        return Start(kind, origin, _period(last_finished_week(now)))
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", period):
        raise Stop("a scheduled start's period is a week's Friday written as YYYY-MM-DD, or empty")
    try:
        week = Week(dt.date(int(period[:4]), int(period[5:7]), int(period[8:])))
    except ValueError:
        raise Stop("the input period is not a week's Friday") from None
    if week.end > now:
        raise Stop("the week of the period has not ended")
    return Start(kind, origin, _period(week))


_NAMED_WEEK = re.compile(rf"newsletter {KIND} scheduled ([0-9]{{4}}-[0-9]{{2}}-[0-9]{{2}})")


def _is_of_another_week(run: Any, friday: dt.date) -> bool:
    """A dispatched scheduled run whose name ends with another week's Friday. Only that: a name without a day (a
    backup, a dispatch with no period) stands for the last finished week, and anything else after the words counts."""
    title = run.get("display_title") if isinstance(run, dict) else None
    named = _NAMED_WEEK.fullmatch(title) if isinstance(title, str) else None
    return named is not None and named[1] != friday.isoformat()


def should_write(origin: str, *, friday: dt.date, exists: bool, runs: Sequence[Any] | None, own_id: int,
                 own_number: int) -> bool:
    """`friday`: the week this start stands for; `exists`: the database holds a good scheduled weekly letter of that
    week; `runs`: the workflow's run list as GitHub answered it, or None when it could not be read. Which run is in the
    way is the regulatory kind's own rule (`newsletter_schedule._in_the_way`), asked with this kind's name — but for a
    run that names another week: REQ-2009 asks whether the letter "of that week" is being written."""
    if origin not in ORIGINS:
        raise Stop("the origin is not known")
    if origin == "generated":
        return True
    if exists:
        return False
    return not any(schedule._in_the_way(run, KIND, own_id, own_number) and not _is_of_another_week(run, friday)
                   for run in runs or ())


def _exists_in_database(start: Start) -> bool:
    """The regulatory kind's own question (a good scheduled issue of the kind and period), asked as the job's role."""
    if start.kind != KIND or start.origin != "scheduled" or start.period is None:
        raise Stop("the question is for a scheduled weekly start with its week")
    return schedule._exists_in_database(start)


def _now() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


def _decide() -> tuple[Start, bool, str]:
    start = read_start(os.environ, _now())
    if start.origin == "generated":
        return start, True, "a start by hand or by Generate: writing"
    own_id, own_number = int(os.environ["GITHUB_RUN_ID"]), int(os.environ["GITHUB_RUN_NUMBER"])
    # The run list first, the database second, as for the regulatory kind: a run that stores its letter and ends
    # between the two readings is then still in the list or already in the database.
    runs: list[Any] | None
    try:
        runs, unread = other_runs(os.environ["GITHUB_REPOSITORY"], _now() - LOOK_BACK,
                                  os.environ.get("GH_TOKEN", "")), ""
    except Exception as exc:  # noqa: BLE001 — the database's answer alone decides; the kind only (no address, no token)
        runs, unread = None, type(exc).__name__
    if _exists_in_database(start):
        return start, False, "the letter exists: nothing to write"
    if runs is None:
        return start, True, f"no letter yet, and the run list could not be read ({unread}): writing"
    assert start.period is not None  # a scheduled start always has its week (read_start)
    if should_write(start.origin, friday=start.period[1], exists=False, runs=runs, own_id=own_id, own_number=own_number):
        return start, True, "no letter yet and no earlier run: writing"
    return start, False, "an earlier scheduled run is running or waiting: nothing to write"


def _again() -> int:
    """The `weekly` job's first working step, for a scheduled start, inside the job's group: is the letter of the
    slot's week written by now? The week must be named: a job started again days later asks about its own week."""
    try:
        env = {name: os.environ.get(name, "") for name in ("ISSUE_KIND", "ISSUE_ORIGIN", "ISSUE_PERIOD")}
        if not env["ISSUE_PERIOD"]:
            raise Stop("the question needs the week that the slot checked")
        start = read_start({**env, "EVENT_NAME": "workflow_dispatch"}, _now())
        if start.origin != "scheduled":
            raise Stop("the question is for a scheduled start only")
        written = _exists_in_database(start)
    except Exception as exc:  # noqa: BLE001 — fail closed: the job fails; see newsletter_schedule._why
        print(f"weekly: stopped: {schedule._why(exc)}")
        return 1
    print("weekly: already written - nothing to do" if written else "weekly: not written yet - going on")
    schedule._output({"written": "true" if written else "false"})
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args == ["again"]:
        return _again()
    if args:
        print("usage: python -m ingest.weekly_schedule [again]")
        return 2
    try:
        start, write, note = _decide()
    except Exception as exc:  # noqa: BLE001 — fail closed: no writer, a failed run
        print(f"weekly-slot: stopped: {schedule._why(exc)}")
        schedule._output({"run": "false"})
        return 1
    period = f"{start.period[1]:%Y-%m-%d}" if start.period else ""
    print(f"weekly-slot: {start.kind} {start.origin}{period and f' {period}'}: {note}")
    schedule._output({"run": "true" if write else "false", "kind": start.kind, "origin": start.origin, "period": period})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
