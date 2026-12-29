"""The Weekly's own workflow, .github/workflows/weekly.yml (the owner's order of 2026-12-28; PLAN-0011's deviation of that
day), read as text with the helpers of tests/test_newsletter_workflow.py (comments left out). Its one job is the
newsletter's `write` job built again: the same steps, rights, secrets, writer limits, tools and denied files, compared line
by line, and every line that is the Weekly's own is named here. And it cannot disturb the newsletter: its own file, its
own group, no schedule."""

from __future__ import annotations

import datetime as dt
import itertools
import json
import math
import re

import pytest

from ingest import newsletter, newsletter_pdf, newsletter_sources, weekly, weekly_candidates
from tests.test_newsletter_workflow import NOT_WRITTEN, ROOT, WRITE, head_and_steps, run_of, without_comments
from tests.test_newsletter_workflow import WORKFLOW as NEWSLETTER

WORKFLOW = without_comments(".github/workflows/weekly.yml") + "\n"
HEAD, JOB = WORKFLOW.split("\njobs:\n")
JOB_HEAD, STEPS = head_and_steps(JOB)
WRITERS = [step for step in STEPS if "anthropics/claude-code-action@" in step]


def step_with(text: str) -> str:
    (step,) = [step for step in STEPS if text in run_of(step)]
    return step


START = step_with("weekly_start.py")


# ── what may start it, and what it can touch ───────────────────────────────────────────────────────────────────────
def test_it_is_started_by_hand_with_one_required_request_and_by_no_schedule() -> None:
    events = HEAD.split("\non:\n")[1].split("\npermissions:")[0]
    assert re.findall(r"^  (\w+):", events, re.MULTILINE) == ["workflow_dispatch"]
    assert re.findall(r"^      (\w+):", events, re.MULTILINE) == ["request"] and "        required: true\n" in f"{events}\n"
    assert "schedule" not in WORKFLOW and "cron" not in WORKFLOW and "default:" not in events
    assert re.findall(r"^run-name: (.+)$", HEAD, re.MULTILINE) == ["weekly generated"]  # no request, no date: the list is public


def test_its_group_is_its_own_and_no_running_letter_is_cancelled() -> None:
    assert "    concurrency:\n      group: weekly-writer\n      cancel-in-progress: false\n" in JOB_HEAD
    assert WORKFLOW.count("concurrency:") == WORKFLOW.count("group:") == 1
    for path in (ROOT / ".github/workflows").glob("*.yml"):
        if path.name != "weekly.yml":
            text = path.read_text(encoding="utf-8")
            assert "weekly-writer" not in text and "ingest.weekly" not in text, path.name  # and nobody else writes a letter


def test_it_has_one_job_that_may_only_read_the_repository() -> None:
    assert re.findall(r"^  (\S+):$", JOB, re.MULTILINE) == ["weekly"]
    assert "\npermissions:\n  contents: read\n" in f"{HEAD}\n" and WORKFLOW.count("permissions:") == 1
    assert "secrets." not in HEAD + JOB_HEAD and "github.token" not in WORKFLOW and "github.event" not in WORKFLOW
    assert set(re.findall(r"uses: (\S+)", WORKFLOW)) == set(re.findall(r"uses: (\S+)", NEWSLETTER))  # the same pinned ones
    assert "newsletter" not in WORKFLOW.replace(START.splitlines()[0], "")  # not one file, command or name of the other kind


# ── the job is the newsletter's `write` job, built again ───────────────────────────────────────────────────────────
ITS_OWN = [  # (a line or lines of `write`, what stands there in `weekly`)
    ("  write:\n    needs: slot\n    if: needs.slot.outputs.run == 'true'\n", "  weekly:\n"),
    ("      group: newsletter-writer\n", "      group: weekly-writer\n"),
    ('echo "newsletter: stopped', 'echo "weekly: stopped'),
    (f"        if: {NOT_WRITTEN}\n", ""), (f"{NOT_WRITTEN} && ", ""),  # nothing is scheduled, so nothing is asked again
    ("          ISSUE_KIND: ${{ inputs.kind || needs.slot.outputs.kind }}\n", "          ISSUE_KIND: weekly\n"),
    ("          ISSUE_ORIGIN: ${{ inputs.origin || needs.slot.outputs.origin }}\n", "          ISSUE_ORIGIN: generated\n"),
    ("          ISSUE_PERIOD: ${{ inputs.period || needs.slot.outputs.period }}\n", '          ISSUE_PERIOD: ""\n'),
    ("-m ingest.newsletter ", "-m ingest.weekly "),
    ('"$RUNNER_TEMP/newsletter.json"', '"$RUNNER_TEMP/weekly.json"'),
    ('"$RUNNER_TEMP/newsletter-first-answer.json"', '"$RUNNER_TEMP/weekly-first-answer.json"'),
    ("ingest/newsletter_schema.json", "ingest/weekly_schema.json"),
    ("        id: prompt\n        run: |\n",
     "        id: prompt\n        env:\n          OWN_DATES: ${{ steps.prepare.outputs.own_dates }}\n        run: |\n"),
    ("            cat ingest/newsletter_prompt.md\n",
     '            cat ingest/weekly_prompt.md\n            if [ "$OWN_DATES" = "true" ]; then cat ingest/weekly_own_dates.md; fi\n'),
    ("then storing the issue (", "then storing the letter ("),
]


def test_the_job_is_the_newsletters_writer_job_line_by_line() -> None:
    """Every step, condition, secret, limit, tool and denied file: a line that differs and is not named above fails."""
    theirs = f"  write:\n{WRITE}\n"
    (again,) = [step for step in head_and_steps(theirs)[1] if "newsletter_schedule again" in run_of(step)]
    theirs = theirs.replace(again, "")  # a scheduled start's question
    for old, new in ITS_OWN:
        assert old in theirs, old
        theirs = theirs.replace(old, new)
    ours = JOB.replace(START, "")
    pairs = itertools.zip_longest(theirs.rstrip().splitlines(), ours.rstrip().splitlines(), fillvalue="")
    assert [(a, b) for a, b in pairs if a != b] == []
    assert len(STEPS) == 13 and len(WRITERS) == 2


def test_what_is_its_own_widens_nothing() -> None:
    for _, new in ITS_OWN:
        for word in ("permissions", "secrets", "timeout", "Tools", "Read(", "continue-on-error", "uses:", "token", "cancel", "||", "if:"):
            assert word not in new, new


def test_the_first_working_step_asks_whether_a_letter_may_start_before_anything_is_read() -> None:
    assert STEPS.index(START) == 3  # after the stop on a debug log, the checkout and the runner's Python
    assert "        if: runner.debug == '1'\n" in STEPS[0] and run_of(STEPS[0]).rstrip().endswith("exit 1")
    assert START.rstrip().splitlines()[1:] == [
        "        env:", "          ISSUE_REQUEST: ${{ inputs.request }}", "        run: python ingest/weekly_start.py"]
    assert "secrets." not in "".join(STEPS[:4]) and "ingest." not in "".join(run_of(step) for step in STEPS[:3])
    # after a refusal nothing runs but the clearing away: no later step widens its condition past a failed one
    for step in STEPS[4:-1]:
        condition = re.search(r"^        if: (.+)$", step, re.MULTILINE)
        assert not condition or "always()" not in condition[1]
        if condition and "cancelled()" in condition[1]:
            assert "steps.prepare.outcome == 'success'" in condition[1] or "steps.check.outputs.retry == 'true'" in condition[1]


# ── the writer ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_secrets_go_only_to_the_steps_that_need_them_and_nothing_from_outside_into_a_command() -> None:
    with_database = [step for step in STEPS if "INGEST_DATABASE_URL" in step]
    assert [run_of(step).rstrip("'\n").split(" -m ")[1].split(" ")[:2] for step in with_database] == [
        ["ingest.weekly", "prepare"], ["ingest.weekly", "guard"]]
    assert set(re.findall(r"secrets\.(\w+)", WORKFLOW)) == {"CLAUDE_CODE_OAUTH_TOKEN", "GITHUB_TOKEN", "INGEST_DATABASE_URL"}
    assert not [step for step in STEPS if "${{" in run_of(step)]
    assert re.findall(r"^ *(\w+): \$\{\{ inputs\.(\w+) \}\}$", WORKFLOW, re.MULTILINE) == [("ISSUE_REQUEST", "request")] * 2
    assert WORKFLOW.count("inputs.") == 2


def test_the_writer_may_read_every_file_the_run_can_prepare() -> None:
    files = math.ceil(weekly_candidates.POSTS / weekly.PER_FILE)
    assert 1 <= files <= newsletter.MAX_FILES
    (allowed,) = re.findall(r'--allowedTools "([^"]+)"', WRITERS[0])
    for name in (weekly.INDEX, *(f"sources-{n}.json" for n in range(1, files + 1))):
        assert f"Read(./writer/{name})" in allowed.split(",")
    assert "Read(./writer/feedback.json)" in re.findall(r'--allowedTools "([^"]+)"', WRITERS[1])[0].split(",")


def test_the_steps_fit_in_the_jobs_time_so_that_the_guard_can_store_a_result() -> None:
    writers = [int(re.findall(r"^        timeout-minutes: (\d+)$", step, re.MULTILINE)[0]) for step in WRITERS]
    reading = (newsletter_sources.READING_SECONDS + newsletter_sources.DOWNLOAD_SECONDS + newsletter_pdf.PDF_SECONDS) / 60
    assert "    timeout-minutes: 25\n" in JOB_HEAD and reading + sum(writers) + 3 <= 25


def test_the_instructions_are_fixed_files() -> None:
    for name in ("ingest/weekly_prompt.md", "ingest/weekly_own_dates.md"):
        assert "PROMPT_END" not in (ROOT / name).read_text(encoding="utf-8")
    assert json.loads((ROOT / "ingest/weekly_schema.json").read_text(encoding="utf-8"))["type"] == "object"


def test_everything_is_removed_at_the_end() -> None:
    last = STEPS[-1]
    assert "        if: always()\n" in last and "continue-on-error" not in last
    assert run_of(last).split() == [
        "rm", "-f", "writer/*.json", '"$RUNNER_TEMP/weekly.json"', f'"$RUNNER_TEMP/{weekly.FIRST_ANSWER}"',
        '${EXECUTION_FILE:+"$EXECUTION_FILE"}', '${RETRY_FILE:+"$RETRY_FILE"}']


@pytest.mark.parametrize("text", ["--feedback", "${RETRY_FILE:+"])
def test_the_guard_runs_whatever_the_writer_did(text: str) -> None:
    (step,) = [s for s in STEPS if "ingest.weekly guard" in run_of(s) and text in run_of(s)]
    assert "!cancelled()" in step and "steps.prepare.outcome == 'success'" in step and "continue-on-error" not in step


def test_the_three_fixed_words_are_the_ones_the_jobs_code_takes_with_a_stored_request() -> None:
    step = step_with("ingest.weekly prepare")
    fixed = dict(re.findall(r'^ {10}(ISSUE_(?:KIND|ORIGIN|PERIOD)): "?(\w*)"?$', step, re.MULTILINE))
    assert fixed == {"ISSUE_KIND": "weekly", "ISSUE_ORIGIN": "generated", "ISSUE_PERIOD": ""}
    given = weekly.read_inputs({**fixed, "ISSUE_REQUEST": "00000000-0000-4000-8000-00000000000a"},
                               dt.datetime(2026, 12, 29, tzinfo=dt.UTC))
    assert given.origin == "generated" and given.request is not None and not given.is_given
