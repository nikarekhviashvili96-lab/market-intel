"""What "How it works" on the page of Research says (the owner's order of 2026-12-30, A3): the agents and the numbers of
web/lib/research-how.json are those of the settings and of research.yml, and what its sentences claim is what the code does."""

from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

import pytest

from ingest.research import bank_tables, banking, findings, how, pace, plan, prepare, report, roles, rounds

ROOT = Path(__file__).resolve().parents[1]
KEPT = json.loads((ROOT / "web/lib/research-how.json").read_text(encoding="utf-8"))
WORKFLOW = "\n".join(line for line in (ROOT / ".github/workflows/research.yml").read_text(encoding="utf-8").splitlines() if not line.lstrip().startswith("#"))


def test_the_kept_file_is_what_the_settings_say_today():
    assert KEPT == how.facts(), "run: python -m ingest.research.how"


def test_the_agents_are_the_sessions_the_workflow_starts_in_its_order():
    started = list(dict.fromkeys(re.findall(r"ingest\.research\.session compose ([\w-]+) ", WORKFLOW)))
    assert started == [session for agent in how.AGENTS.values() for session in agent] == list(roles.ALL)
    assert [(a["key"], a["count"]) for a in KEPT["agents"]] == [(key, len(sessions)) for key, sessions in how.AGENTS.items()]


def test_what_is_calculated_is_what_the_tables_calculate():
    """The sentence "Calculated" of the page names each kind of figure code works out, and no other (it said "none" until 2026-12-31)."""
    whole = json.loads((ROOT / "tests/fixtures/research_banking_freedonia.json").read_text(encoding="utf-8"))
    made = {c["what"] for c in bank_tables.tables(whole["checked"]["fields"])["calculated"]}
    assert made == {*how.CALCULATED}
    assert (KEPT["calculated_in"], KEPT["calculated"]) == (banking.TOPIC, list(dict.fromkeys(how.CALCULATED.values())))


def test_the_longest_time_is_that_of_the_job():
    job = WORKFLOW.split("\n  research:\n")[1].split("\n    steps:\n")[0]
    assert re.findall(r"^    timeout-minutes: (\d+)$", job, re.MULTILINE) == [str(roles.JOB_MINUTES)]
    assert KEPT["most_hours"] == round(roles.JOB_MINUTES / 60)


def test_the_numbers_of_a_day_and_the_closed_hours_are_those_the_job_holds():
    last = dt.date.fromisoformat(KEPT["last_day_of_more"])
    assert [prepare.units_a_day(last), prepare.units_a_day(last + dt.timedelta(days=1))] == [KEPT["more_reports_a_day"], KEPT["reports_a_day"]]
    assert dt.timedelta(minutes=KEPT["minutes_apart"]) == prepare.APART
    for month in (1, 2):
        begin, end = (dt.datetime(2027, month, KEPT[name]["day"], KEPT[name]["hour"], tzinfo=prepare.TBILISI).astimezone(dt.UTC) for name in ("closed_from", "closed_until"))
        minute = dt.timedelta(minutes=1)
        assert [prepare.is_quiet(at) for at in (begin - minute, begin, end - minute, end)] == [False, True, True, False]


def test_what_the_sentences_say_of_each_agent():
    # only the lead researcher's plan and the readers search the web; a reviewer and the editor open nothing
    assert set(roles.SEARCHING) == {roles.LEAD, *roles.ROUNDS}
    assert all("open" not in roles.TOOLS[name] for name in (roles.LEAD, roles.LEAD_SECOND, *roles.REVIEWERS, roles.EDITOR))
    assert findings.STATEMENT["properties"]["quotes"]["minItems"] == 1  # each statement with a quotation
    assert (KEPT["questions"], KEPT["main_questions"]) == (list(plan.FIRST), list(plan.MAIN))
    assert (KEPT["questions_a_reader"], KEPT["added_questions"], KEPT["last_questions"]) == (plan.MOST_OF_A_SESSION, plan.MOST_MORE, rounds.MOST_THIRD)
    assert set(roles.ROUNDS) >= {*roles.AGAIN, roles.THIRD} and pace.SHARE < 1


@pytest.mark.parametrize(("open_", "partly", "why", "is_partial"), [
    (3, 0, {}, False), (2, 1, {}, False), (2, 2, {}, True), (4, 0, {}, True), (0, 0, {"not reviewed": "x"}, True)])
def test_a_full_report_answers_at_least_half_of_the_main_questions_and_misses_nothing(open_, partly, why, is_partial):
    assert report.Standing(6, ("p",) * partly, ("o",) * open_, why).is_partial is is_partial


def test_every_reason_of_a_partial_report_is_one_the_page_names():
    """A new reason in Report.why needs its words in web/app/components/research/HowText.tsx."""
    names = re.findall(r'^            "([\w ]+)": ', (ROOT / "ingest/research/report.py").read_text(encoding="utf-8").split("def why(self)")[1].split("def states(self)")[0], re.MULTILINE)
    assert names == ["left out", "usage limit", "not reviewed", "no text", "language"]  # the form asks for no other language than English
