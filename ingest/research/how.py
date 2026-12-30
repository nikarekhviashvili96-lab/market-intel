"""The agents and the numbers that "How it works" on the page of Research shows (the owner's order of 2026-12-30, A3), taken
from the settings the runs themselves use. The page reads the file; its sentences are in
web/app/components/research/HowText.tsx. tests/test_research_how.py fails when the file, the settings and research.yml differ.

    python -m ingest.research.how    writes web/lib/research-how.json
"""

from __future__ import annotations

import datetime as dt
import json
from pathlib import Path
from typing import Any

from ingest.research import banking, plan, prepare, roles, rounds

FILE = Path(__file__).resolve().parents[2] / "web/lib/research-how.json"
# An agent as a reader meets it → its sessions, in the order they run
AGENTS: dict[str, tuple[str, ...]] = {
    "lead": (roles.LEAD,), "reading": roles.READING, "lead-second": (roles.LEAD_SECOND,), "again": roles.AGAIN, "third": (roles.THIRD,),
    "reviewer": roles.REVIEWERS, "editor": (roles.EDITOR,)}


def _closed() -> tuple[dict[str, int], dict[str, int]]:
    """The first hour of a month in which no report starts and the first in which one may again, in Tbilisi."""
    hours = [dt.datetime(2027, 1, 1, tzinfo=dt.UTC) + dt.timedelta(hours=n) for n in range(28 * 24)]
    quiet = [at for at in hours if prepare.is_quiet(at)]
    first, after = (at.astimezone(prepare.TBILISI) for at in (quiet[0], quiet[-1] + dt.timedelta(hours=1)))
    return {"day": first.day, "hour": first.hour}, {"day": after.day, "hour": after.hour}


# What code calculates (bank_tables.py), as "How it works" names it; tests/test_research_how.py makes one of each and compares
CALCULATED = {"assets_to_gdp": "ratios", "loans_to_deposits": "ratios", "bank_share": "shares", "top3_share": "shares", "top5_share": "shares", "assets_usd": "US dollars"}


def facts() -> dict[str, Any]:
    closed_from, closed_until = _closed()
    return {
        "agents": [{"key": key, "count": len(sessions)} for key, sessions in AGENTS.items()],
        "questions": list(plan.FIRST), "main_questions": list(plan.MAIN), "questions_a_reader": plan.MOST_OF_A_SESSION,
        "added_questions": plan.MOST_MORE, "last_questions": rounds.MOST_THIRD,
        "most_hours": round(roles.JOB_MINUTES / 60), "minutes_apart": int(prepare.APART.total_seconds() // 60),
        "reports_a_day": prepare.UNITS_A_DAY, "more_reports_a_day": prepare.UNITS_FOR_A_TIME, "last_day_of_more": prepare.LAST_DAY_OF_SIX.isoformat(),
        "closed_from": closed_from, "closed_until": closed_until,
        "calculated_in": banking.TOPIC, "calculated": list(dict.fromkeys(CALCULATED.values()))}


if __name__ == "__main__":
    FILE.write_text(json.dumps(facts(), indent=2) + "\n", encoding="utf-8", newline="\n")
