"""The first job of a Research run (ADR-0116 §2, SPEC-0025 REQ-2508): may this start run, and what was asked?

    python -m ingest.research.prepare <file>    writes the request's fields, sealed, to <file>

- Reads RESEARCH_MODE and RESEARCH_REQUEST_ID (the workflow's two inputs), GH_TOKEN (the job's own, `actions: read`),
  GITHUB_REPOSITORY, GITHUB_RUN_NUMBER, GITHUB_RUN_ATTEMPT, INGEST_DATABASE_URL and RESEARCH_REQUEST_KEY.
- The database: this job and `store` connect as the daily job's role (ADR-0118 §1), which may read the requests, read
  the reports and insert a report, and nothing else on these two tables; the SQL below needs no more.
- A start is refused when it is a re-run, when the id is no saved request without a report or has another mode, and when
  it would break the day's limit, which the site applies too: a start from GitHub's page is held by this one. When the
  list of runs cannot be read, nothing starts. Nothing is stored for a refused start.
- The log is public: fixed sentences only, never the id, a word of the request or an error's text.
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
from pathlib import Path
from typing import Any

from ingest.research import check, sealed

MODES = {"overview": "overview", "comparison": "comparison", "probe": "overview", "planted": "overview"}  # → the request's mode
FIELDS = ("mode", "language", "country", "topic", "own_topic", "standards", "focus")
STANDARDS = Path(__file__).parent / "standards"  # each standard's checked list of requirements (PLAN-0016 T11)
UNITS_A_DAY = 2  # of a day in Tbilisi
UNITS_FOR_A_TIME = 6  # the owner's order of 2026-12-28 (PLAN-0016, deviations), up to and including the day below
LAST_DAY_OF_SIX = dt.date(2027, 1, 2)  # in Tbilisi; from the next day UNITS_A_DAY holds again by itself
APART = dt.timedelta(minutes=15)
TBILISI = dt.timezone(dt.timedelta(hours=4))
LOOK_BACK = dt.timedelta(days=3)  # a run lasts at most some hours; a waiting one is seen as well
_LONGEST_LIST = 5_000_000
_ID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")

SQL_REQUEST = (
    "select mode, language, country, topic, own_topic, standards, focus,"
    " exists (select 1 from markets.research_reports p where p.request_id = r.id)"
    " from markets.research_requests r where r.id = %s"
)
# When today's reports of a Comparison with one standard were stored: their runs used one unit, not two
SQL_SINGLE = (
    "select coalesce(array_agg(p.created_at), '{}') from markets.research_reports p"
    " join markets.research_requests r on r.id = p.request_id"
    " where p.created_at >= %s and cardinality(r.standards) = 1"
)
# A probe started without an id (PLAN-0016 T7, deviation of 2026-12-26) carries this fixed request, which is no row of
# the database and holds nothing of the owner's. It still counts as a unit of the day and keeps the 15 minutes.
PROBE_REQUEST: dict[str, Any] = {"id": "00000000-0000-0000-0000-000000000000", "mode": "overview", "language": "en", "country": "Georgia",
                                 "topic": "resolution", "own_topic": None, "standards": [], "focus": None}
_ONE_UNIT =("research overview", "research probe", "research planted")
_CLOCKS = dt.timedelta(minutes=5)  # GitHub's clock and the database's may differ by so much


class Stop(Exception):
    """The run does not go on. The text is one of this package's own fixed sentences, so it may be printed."""


def now() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


def why(exc: Exception) -> str:
    """What may be said of a fault: our own sentence, or its kind; a message may hold an address."""
    return str(exc) if isinstance(exc, (Stop, sealed.SealError)) else f"a fault ({type(exc).__name__})"


# ── the request ────────────────────────────────────────────────────────────────────────────────────────────────────
def connect() -> Any:
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    if not url:
        raise Stop("INGEST_DATABASE_URL is not set")
    import psycopg

    return psycopg.connect(url, connect_timeout=20)


def requirements(standard: str) -> list[dict[str, str]]:
    """The checked list of a standard's requirements; general good practice has none."""
    if standard == check.GOOD_PRACTICE:
        return []
    file = STANDARDS / f"{standard}.json"
    if not re.fullmatch(r"[a-z-]+", standard) or not file.exists():
        raise Stop("a chosen standard has no checked list of requirements yet")
    return json.loads(file.read_text(encoding="utf-8"))["requirements"]


def read_request(conn: Any, given: str, mode: str) -> dict[str, Any]:
    """The saved request's fields, when it may be run in this mode."""
    if mode not in MODES:
        raise Stop("the mode is not a known one")
    if not _ID.fullmatch(given):
        raise Stop("the request's id is not an id")
    row = conn.execute(SQL_REQUEST, (given,)).fetchone()
    if row is None:
        raise Stop("there is no saved request with this id")
    *fields, has_report = row
    request = {"id": given, **dict(zip(FIELDS, fields, strict=True))}
    if has_report:
        raise Stop("this request already has its report")
    if request["mode"] != MODES[mode]:
        raise Stop("the request was saved for the other mode")
    for standard in request["standards"]:
        requirements(standard)
    return request


# ── the day's limit ────────────────────────────────────────────────────────────────────────────────────────────────
class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect is refused, not followed: the library would send the job's token on to the other host."""

    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


OPENER = urllib.request.build_opener(_NoRedirect)


def other_runs(repository: str, since: dt.datetime, token: str) -> list[Any]:
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository) or ".." in repository:
        raise Stop("the repository's name is not a name")
    query = urllib.parse.urlencode({"event": "workflow_dispatch", "per_page": "100", "created": f">={since:%Y-%m-%dT%H:%M:%SZ}"})
    asked = urllib.request.Request(
        f"https://api.github.com/repos/{repository}/actions/workflows/research.yml/runs?{query}",
        headers={"Accept": "application/vnd.github+json", "Authorization": f"Bearer {token}", "X-GitHub-Api-Version": "2022-11-28",
                 "User-Agent": "market-intel-research"})
    with OPENER.open(asked, timeout=20) as answer:
        whole = json.loads(answer.read(_LONGEST_LIST))
    found, count = whole["workflow_runs"], whole["total_count"]
    if not isinstance(found, list) or type(count) is not int:
        raise Stop("the list of runs has another shape")
    if count > len(found):
        raise Stop("the list of runs is not whole")
    return found


def is_quiet(at: dt.datetime) -> bool:
    """From the 2nd 14:00 to the 3rd 12:00 UTC the newsletter needs the plan's limits; a run may take six hours."""
    return (2, 14) <= (at.day, at.hour) < (3, 12)


def units_a_day(day: dt.date) -> int:
    """How many units a day in Tbilisi has: 6 up to and including 2 January 2027, 2 on every later day."""
    return UNITS_FOR_A_TIME if day <= LAST_DAY_OF_SIX else UNITS_A_DAY


def hold_the_limits(runs: Sequence[Any], units: int, single: Sequence[dt.datetime], at: dt.datetime, own_number: int) -> None:
    """Stops unless this start, worth `units`, fits: one run at a time, 15 minutes apart, `units_a_day` units a Tbilisi day.

    Every earlier start of the day counts, a failed one too. The list names only the mode, so a Comparison counts as two
    units unless a report shows that it had one standard (`single`: when each such report of today was stored); a name we
    do not know counts as two. A report that a run started before today may have stored, over midnight, says nothing of
    today's runs. Only starts before this one count: of two at the same minute the later one stops."""
    if is_quiet(at):
        raise Stop("no Research run starts between the 2nd 14:00 and the 3rd 12:00 UTC")
    today, used = at.astimezone(TBILISI).date(), units
    comparisons: list[dt.datetime] = []  # today's starts
    earlier: list[tuple[dt.datetime, dt.datetime]] = []  # start and end of those before today that may be Comparisons
    for run in runs:
        try:
            if run["event"] != "workflow_dispatch" or run["run_number"] >= own_number:
                continue
            started = dt.datetime.fromisoformat(run["created_at"])
            if run["status"] != "completed":
                raise Stop("another Research run is going on")
            if at - started < APART:
                raise Stop("the last Research run started less than 15 minutes ago")
            name = run["display_title"]
            if started.astimezone(TBILISI).date() == today:
                used += 1 if name in _ONE_UNIT else 2
                if name == "research comparison":
                    comparisons.append(started)
            elif name not in _ONE_UNIT:
                earlier.append((started - _CLOCKS, dt.datetime.fromisoformat(run["updated_at"]) + _CLOCKS))
        except (LookupError, TypeError, ValueError):
            raise Stop("the list of runs has another shape") from None
    todays = [stored for stored in single if any(started <= stored for started in comparisons)
              and not any(started <= stored <= ended for started, ended in earlier)]
    limit = units_a_day(today)
    if used - min(len(todays), len(comparisons)) > limit:
        raise Stop(f"the day's limit of {limit} Research units is reached")


def day_start(at: dt.datetime) -> dt.datetime:
    return at.astimezone(TBILISI).replace(hour=0, minute=0, second=0, microsecond=0)


def _prepared(env: Mapping[str, str]) -> bytes:
    if env.get("GITHUB_RUN_ATTEMPT") != "1":
        raise Stop("a Research run is never run again: save a new request")
    if env.get("RESEARCH_MODE") == "probe" and env.get("RESEARCH_REQUEST_ID"):
        raise Stop("a probe takes no saved request")  # its log says how good the plan is, and so what the request is about
    at = now()
    runs = other_runs(env["GITHUB_REPOSITORY"], at - LOOK_BACK, env.get("GH_TOKEN", ""))
    if env.get("RESEARCH_MODE") == "probe":
        request, single = dict(PROBE_REQUEST), []  # nothing of the owner's is read: the database is not asked
    else:
        with connect() as conn:
            request = read_request(conn, env.get("RESEARCH_REQUEST_ID", ""), env.get("RESEARCH_MODE", ""))
            single = conn.execute(SQL_SINGLE, (day_start(at),)).fetchone()[0]
    hold_the_limits(runs, max(1, len(request["standards"])), single, at, int(env["GITHUB_RUN_NUMBER"]))
    return sealed.seal_request(json.dumps(request, ensure_ascii=False).encode(), env.get("RESEARCH_REQUEST_KEY", ""))


def main(argv: Sequence[str] | None = None) -> int:
    [file] = sys.argv[1:] if argv is None else argv
    try:
        Path(file).write_bytes(_prepared(os.environ))
    except Exception as exc:  # noqa: BLE001 — any fault stops the run; see `why` for what may be said
        print(f"research: stopped: {why(exc)}")
        return 1
    print("research: the request is ready")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
