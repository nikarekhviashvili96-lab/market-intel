"""PLAN-0011 T9 (SPEC-0020 REQ-2001, REQ-2009; AC-2010, AC-2017 file): the weekly kind's two jobs of the newsletter's
workflow, `weekly-slot` and `weekly`, read as text with the helpers of tests/test_newsletter_workflow.py (comments left
out). The whole-file checks are that file's and cover these jobs too. Here: the two jobs are the regulatory kind's two
built again — the same steps, rights, secrets, conditions, writer limits, tools and denied files, compared line by
line — and what is the weekly kind's own is named.

PLAN-0011 T16 (REQ-2003; AC-2014): the kind `weekly-facts` — a start by hand that runs one step of the `weekly` job, the
facts by code, and skips the reading, the writer and the guard. What T16 adds to the job is exactly that one step and
one condition on six others; the last section walks both paths step by step."""

from __future__ import annotations

import datetime as dt
import itertools
import json
import math
import re

import pytest

from ingest import newsletter, newsletter_pdf, newsletter_sources, weekly, weekly_candidates, weekly_schedule
from ingest import newsletter_schedule as S
from tests.test_newsletter_workflow import (ALL_JOBS, HEAD, NOT_WRITTEN, ROOT, SCHEDULED, SLOT, WEEKLY_BACKUPS, WORKFLOW,
                                            WRITE, head_and_steps, run_of)

WEEKLY_SLOT, WEEKLY = ALL_JOBS["weekly-slot"], ALL_JOBS["weekly"]
SLOT_HEAD, SLOT_STEPS = head_and_steps(WEEKLY_SLOT)
JOB_HEAD, STEPS = head_and_steps(WEEKLY)
WRITERS = [step for step in STEPS if "anthropics/claude-code-action@" in step]
# T16: the one step of a facts-only start, and the condition that keeps every step of a writer's run out of it
(FACTS,) = [step for step in STEPS if "ingest.weekly facts" in run_of(step)]
IS_FACTS, NOT_FACTS = "inputs.kind == 'weekly-facts'", "inputs.kind != 'weekly-facts'"
SATURDAY = ("github.event_name == 'schedule' && ("
            + " || ".join(f"github.event.schedule == '{cron}'" for cron in WEEKLY_BACKUPS) + ")")
# what turns a job of the regulatory kind into the weekly kind's: its names, its commands, its files — nothing else
ITS_OWN = [
    ("  slot:\n", "  weekly-slot:\n"), ("  write:\n", "  weekly:\n"),
    ("needs: slot\n", "needs: weekly-slot\n"), ("needs.slot.", "needs.weekly-slot."),
    ("-m ingest.newsletter_schedule", "-m ingest.weekly_schedule"), ("-m ingest.newsletter ", "-m ingest.weekly "),
    ('"$RUNNER_TEMP/newsletter.json"', '"$RUNNER_TEMP/weekly.json"'),
    ('"$RUNNER_TEMP/newsletter-first-answer.json"', '"$RUNNER_TEMP/weekly-first-answer.json"'),
    ("ingest/newsletter_schema.json", "ingest/weekly_schema.json"), ("ingest/newsletter_prompt.md", "ingest/weekly_prompt.md"),
    ("id: prompt\n", "id: letter\n"), ("steps.prompt.outputs.", "steps.letter.outputs."),
    ('echo "newsletter: stopped', 'echo "weekly: stopped'),
]


def step_with(text: str) -> str:
    (step,) = [step for step in STEPS if text in run_of(step)]
    return step


def built_again(job: str) -> str:
    for old, new in ITS_OWN:
        assert old not in job or new not in job  # a replacement never meets its own result
        job = job.replace(old, new)
    return job


def without_names(job: str) -> str:
    """A step's name is a sentence for the reader of the run's page; the weekly kind's are checked by themselves."""
    return re.sub(r"^(      - name: ).*$", r"\1…", job, flags=re.MULTILINE)


def without_the_facts_path(job: str) -> str:
    """The `weekly` job with what T16 added taken out again: its one step, and its one condition where it stands — as
    the last part of a step's own `if:`, six times. Anything else that T16 changed would show as a line that differs."""
    assert job.count(FACTS) == 1 and job.count(IS_FACTS) == 1
    rest = job.replace(FACTS, "")
    lines = re.findall(rf"^        if: .* && {re.escape(NOT_FACTS)}(?: }}}})?$", rest, re.MULTILINE)
    assert len(lines) == rest.count(NOT_FACTS) == 6 and "weekly-facts" not in rest.replace(NOT_FACTS, "")
    return rest.replace(f" && {NOT_FACTS}", "")


# the owner's own dates (PLAN-0011, 2026-12-28): the one step that reads the instructions adds a second fixed file when the
# reading step said so; for every other start it writes the same bytes as before
OWN_DATES = ("        env:\n          OWN_DATES: ${{ steps.prepare.outputs.own_dates }}\n",
             '            if [ "$OWN_DATES" = "true" ]; then cat ingest/weekly_own_dates.md; fi\n')


def without_the_own_dates(job: str) -> str:
    """The `weekly` job without those three lines, which stand once and in the step `letter` alone."""
    (step,) = [step for step in STEPS if "        id: letter\n" in step]
    for lines in OWN_DATES:
        assert job.count(lines) == step.count(lines) == 1
        job = job.replace(lines, "")
    assert "own_dates" not in job.lower()
    return job


def lines_apart(one: str, other: str) -> list[tuple[str, str]]:
    pairs = itertools.zip_longest(one.rstrip().splitlines(), other.rstrip().splitlines(), fillvalue="")
    return [(a, b) for a, b in pairs if a != b]


# ── the two jobs are the regulatory kind's two, built again ────────────────────────────────────────────────────────
def test_the_weekly_writer_job_is_the_regulatory_one_line_by_line() -> None:
    """Every step, condition, secret, limit, tool and denied file: one line that differs beyond the kind's own names
    fails here. So the weekly writer can do nothing the regulatory writer cannot."""
    assert lines_apart(without_names(built_again(WRITE)), without_names(without_the_own_dates(without_the_facts_path(WEEKLY)))) == []
    assert len(STEPS) == 13 + 1 and len(WRITERS) == 2  # the regulatory job's thirteen, and T16's one


def test_the_weekly_slot_is_the_regulatory_slot_line_by_line_but_for_which_starts_it_takes() -> None:
    ours, theirs = without_names(WEEKLY_SLOT), without_names(built_again(SLOT))
    assert lines_apart(theirs, ours) == [
        (f"    if: inputs.kind != 'weekly' && inputs.kind != 'weekly-facts' && !({SATURDAY})",
         f"    if: inputs.kind == 'weekly' || inputs.kind == 'weekly-facts' || ({SATURDAY})")]
    assert len(SLOT_STEPS) == 5


def test_the_replacements_change_names_commands_and_files_only() -> None:
    """No replacement can turn a right, a secret, a limit, a tool or a condition into another."""
    for old, new in ITS_OWN:
        for word in ("permissions", "secrets", "timeout", "Tools", "Read(", "if:", "continue-on-error", "uses:", "token",
                     "concurrency", "group", "cancel"):
            assert word not in old and word not in new, (old, new)


# ── which start is whose ───────────────────────────────────────────────────────────────────────────────────────────
def takes(job_head: str, *, event: str, kind: str = "", cron: str = "") -> bool:
    """The job's own `if:`, worked out for one start. The file's text is ours; only its three names are given values."""
    (condition,) = re.findall(r"^    if: (.+)$", job_head, re.MULTILINE)
    assert re.fullmatch(r"[\w .'()!=&|*-]+", condition)
    words = (condition.replace("!(", "not (").replace("&&", "and").replace("||", "or")
             .replace("github.event_name", "event").replace("github.event.schedule", "cron").replace("inputs.kind", "kind"))
    return bool(eval(words, {"__builtins__": {}}, {"event": event, "kind": kind, "cron": cron}))  # noqa: S307


STARTS = [
    ({"event": "workflow_dispatch", "kind": "regulatory"}, "slot"),
    ({"event": "schedule", "cron": "30 6 3 * *"}, "slot"),
    ({"event": "schedule", "cron": "30 8 3 * *"}, "slot"),
    ({"event": "workflow_dispatch", "kind": "weekly"}, "weekly-slot"),
    ({"event": "schedule", "cron": "30 7 * * 6"}, "weekly-slot"),
    ({"event": "schedule", "cron": "30 9 * * 6"}, "weekly-slot"),
    ({"event": "workflow_dispatch", "kind": "weekly-facts"}, "weekly-slot"),  # PLAN-0011 T16: the facts-only start
    ({"event": "workflow_dispatch", "kind": "weekly-fact"}, "slot"),  # any other word is the old slot's, whose code refuses it
]


@pytest.mark.parametrize("start, whose", STARTS)
def test_every_start_is_taken_by_the_slot_of_its_own_kind_and_by_no_other(start: dict[str, str], whose: str | None) -> None:
    taken = [name for name in ("slot", "weekly-slot") if takes(head_and_steps(ALL_JOBS[name])[0], **start)]
    assert taken == ([whose] if whose else [])


def test_the_backups_in_the_conditions_are_the_files_own_saturday_entries() -> None:
    crons = re.findall(r'^    - cron: "([^"]+)"', HEAD, re.MULTILINE)
    assert crons[2:] == WEEKLY_BACKUPS == ["30 7 * * 6", "30 9 * * 6"]  # AC-2017: 07:30 and 09:30 UTC on Saturdays
    assert not set(crons[:2]) & set(WEEKLY_BACKUPS)
    assert [(start["cron"], whose) for start, whose in STARTS if "cron" in start] == [
        *((cron, "slot") for cron in crons[:2]), *((cron, "weekly-slot") for cron in crons[2:])]
    # a regulatory backup on a Saturday the 3rd and a weekly backup never fire in the same minute
    assert {cron.split()[1] for cron in crons[:2]} == {"6", "8"} and {cron.split()[1] for cron in crons[2:]} == {"7", "9"}


def test_each_writer_job_waits_for_its_own_slot_and_a_skipped_or_failed_slot_starts_no_writer() -> None:
    assert "    needs: weekly-slot\n" in JOB_HEAD and "    if: needs.weekly-slot.outputs.run == 'true'\n" in JOB_HEAD
    assert "always()" not in JOB_HEAD and "failure()" not in JOB_HEAD and "needs.slot." not in WEEKLY + WEEKLY_SLOT
    assert re.findall(r"^    needs: (.+)$", WORKFLOW, re.MULTILINE) == ["slot", "weekly-slot"]
    assert "weekly" not in WRITE and "weekly" not in SLOT.replace("inputs.kind != 'weekly' && inputs.kind != 'weekly-facts'", "")
    assert "concurrency" not in WEEKLY_SLOT


def test_the_kind_can_be_chosen_by_hand_and_the_default_is_as_before() -> None:
    kind = HEAD.split("      kind:\n")[1].split("      origin:\n")[0]
    assert "        options: [regulatory, weekly, weekly-facts]\n" in kind and "        default: regulatory\n" in kind
    # T16: a third word of the one input, no fifth input
    assert re.findall(r"^      (\w+):$", HEAD.split("    inputs:\n")[1].split("\npermissions:")[0], re.MULTILINE) == [
        "kind", "origin", "period", "request"]


# ── the run's name is the one the questions look for ───────────────────────────────────────────────────────────────
def test_a_weekly_start_has_a_name_that_only_the_weekly_question_counts() -> None:
    (name,) = re.findall(r"^run-name: (.+)$", HEAD, re.MULTILINE)
    assert f"(({SATURDAY.split(' && ', 1)[1][1:-1]}) && 'weekly scheduled backup' || 'regulatory scheduled backup')" in name
    # the whole expression: a dispatch is named by its kind, its origin and, after one space, its period
    assert name == ("newsletter ${{ github.event_name == 'schedule' && "
                    f"(({SATURDAY.split(' && ', 1)[1][1:-1]}) && 'weekly scheduled backup' || 'regulatory scheduled backup')"
                    " || format('{0} {1}{2}', inputs.kind, inputs.origin, inputs.period && format(' {0}', inputs.period) || '') }}")

    def run(title: str, event: str) -> dict:
        return {"id": 1, "run_number": 1, "display_title": title, "status": "in_progress", "event": event}

    def in_the_way(kind: str, title: str, event: str) -> bool:
        return S._in_the_way(run(title, event), kind, 2, 2)

    for title, event in (("newsletter weekly scheduled backup", "schedule"),
                         ("newsletter weekly scheduled 2027-01-08", "workflow_dispatch"),
                         ("newsletter weekly scheduled", "workflow_dispatch")):
        assert in_the_way(weekly_schedule.KIND, title, event) and not in_the_way("regulatory", title, event)
        assert weekly_schedule.should_write("scheduled", friday=dt.date(2027, 1, 8), exists=False,
                                            runs=[run(title, event)], own_id=2, own_number=2) is False
        assert S.should_write("scheduled", "regulatory", exists=False, runs=[run(title, event)], own_id=2, own_number=2)
    for title, event in (("newsletter regulatory scheduled backup", "schedule"),
                         ("newsletter regulatory scheduled 2027-03", "workflow_dispatch"),
                         ("newsletter weekly generated", "workflow_dispatch")):
        assert not in_the_way(weekly_schedule.KIND, title, event)


# ── the `weekly-slot` job ──────────────────────────────────────────────────────────────────────────────────────────
def test_the_weekly_slots_token_may_read_the_run_list_and_nothing_else() -> None:
    assert re.findall(r"^    permissions:\n((?:      .+\n)+)", SLOT_HEAD, re.MULTILINE) == ["      actions: read\n"]
    assert "write" not in WEEKLY_SLOT and "    timeout-minutes: 5\n" in SLOT_HEAD
    (token,) = [step for step in SLOT_STEPS if "github.token" in step]
    assert "          GH_TOKEN: ${{ github.token }}\n" in token
    assert run_of(token).strip() == "'\"$(bash scripts/venv_python.sh)\" -m ingest.weekly_schedule'"
    assert re.findall(r"secrets\.(\w+)", WEEKLY_SLOT) == ["INGEST_DATABASE_URL"] and "secrets." not in SLOT_HEAD
    assert "claude" not in WEEKLY_SLOT.lower() and "request" not in WEEKLY_SLOT
    assert re.findall(r"^ {10}(\w+): \$\{\{ (.+) \}\}$", token, re.MULTILINE) == [
        ("GH_TOKEN", "github.token"), ("INGEST_DATABASE_URL", "secrets.INGEST_DATABASE_URL"),
        ("EVENT_NAME", "github.event_name"), ("ISSUE_KIND", "inputs.kind"), ("ISSUE_ORIGIN", "inputs.origin"),
        ("ISSUE_PERIOD", "inputs.period")]
    checkout = [step for step in SLOT_STEPS if "actions/checkout@" in step]
    assert len(checkout) == 1 and "persist-credentials: false" in checkout[0]


def test_every_step_of_the_weekly_slot_is_for_a_scheduled_start_only_and_none_may_fail_quietly() -> None:
    for step in SLOT_STEPS:
        conditions = re.findall(r"^        if: (.+)$", step, re.MULTILINE)
        assert conditions in ([SCHEDULED], [f"({SCHEDULED}) && steps.venv.outputs.cache-hit != 'true'"]), step
        assert "continue-on-error" not in step and "${{" not in run_of(step)
    (run,) = re.findall(r"^      run: \$\{\{ (.+) \}\}$", SLOT_HEAD, re.MULTILINE)
    assert run == ("steps.check.outputs.run"
                   " || (github.event_name == 'workflow_dispatch' && inputs.origin == 'generated' && 'true')"
                   " || 'false'")
    outputs = re.findall(r"^      (\w+): \$\{\{ (.+) \}\}$", SLOT_HEAD, re.MULTILINE)
    assert outputs[1:] == [(name, f"steps.check.outputs.{name}") for name in ("kind", "origin", "period")]


# ── the `weekly` job ───────────────────────────────────────────────────────────────────────────────────────────────
def test_one_writer_at_a_time_over_both_kinds_and_none_is_cancelled() -> None:
    assert "    concurrency:\n      group: newsletter-writer\n      cancel-in-progress: false\n" in JOB_HEAD
    assert "    timeout-minutes: 25\n" in JOB_HEAD and "permissions:" not in WEEKLY and "secrets." not in JOB_HEAD


def test_with_githubs_debug_log_on_the_weekly_job_stops_before_it_reads_anything() -> None:
    first = STEPS[0]
    assert "        if: runner.debug == '1'\n" in first and run_of(first).rstrip().endswith("exit 1")
    assert "continue-on-error" not in first and "uses:" not in first and "secrets." not in first
    assert [step for step in STEPS if "runner.debug" in step] == [first]
    # and no later step but the clearing away runs after a failed one, unless the sources were prepared
    for step in STEPS[1:-1]:
        condition = re.search(r"^        if: (.+)$", step, re.MULTILINE)
        assert not condition or "always()" not in condition[1]
        if condition and "cancelled()" in condition[1]:
            assert "steps.prepare.outcome == 'success'" in condition[1] or "steps.check.outputs.retry" in condition[1]


def test_the_weekly_job_asks_again_inside_the_group_and_skips_every_later_step_when_the_letter_is_written() -> None:
    again = step_with("ingest.weekly_schedule again")
    place = STEPS.index(again)
    assert place == 5 and "        id: again\n" in again and "continue-on-error" not in again
    before = STEPS[:place]
    assert "secrets." not in "".join(before) and "ingest." not in "".join(run_of(s) for s in before)
    assert re.findall(r"^        if: (.+)$", again, re.MULTILINE) == ["needs.weekly-slot.outputs.origin == 'scheduled'"]
    assert re.findall(r"^ {10}(\w+): \$\{\{ (.+) \}\}$", again, re.MULTILINE) == [
        ("INGEST_DATABASE_URL", "secrets.INGEST_DATABASE_URL"), ("ISSUE_KIND", "needs.weekly-slot.outputs.kind"),
        ("ISSUE_ORIGIN", "needs.weekly-slot.outputs.origin"), ("ISSUE_PERIOD", "needs.weekly-slot.outputs.period")]
    assert "inputs." not in again
    # T16's one step stands right after the question and is no step of a scheduled start at all (see the last section)
    assert STEPS[place + 1] == FACTS
    later, last = STEPS[place + 2:-1], STEPS[-1]
    assert len(later) == 6 and all(writer in later for writer in WRITERS)
    for step in later:
        (condition,) = re.findall(r"^        if: (.+)$", step, re.MULTILINE)
        condition = condition.removeprefix("${{ ").removesuffix(" }}")
        assert NOT_WRITTEN in condition.split(" && ") and "||" not in condition and "always()" not in condition, step
    assert re.findall(r"^        if: (.+)$", last, re.MULTILINE) == ["always()"]
    assert WEEKLY.count("steps.again.outputs.written") == len(later)


def test_the_secrets_go_only_to_the_steps_that_need_them() -> None:
    with_database = [step for step in STEPS if "INGEST_DATABASE_URL" in step]
    assert [run_of(step).rstrip("'\n").split(" -m ")[1].split(" ")[:2] for step in with_database] == [
        ["ingest.weekly_schedule", "again"], ["ingest.weekly", "facts"], ["ingest.weekly", "prepare"],
        ["ingest.weekly", "guard"]]
    assert set(re.findall(r"secrets\.(\w+)", WEEKLY)) == {"CLAUDE_CODE_OAUTH_TOKEN", "GITHUB_TOKEN", "INGEST_DATABASE_URL"}
    assert not [step for step in WRITERS if "DATABASE" in step] and "github.token" not in WEEKLY
    for step in STEPS:
        assert "${{" not in run_of(step)
    lines = re.findall(r"^ {10}(\w+): \$\{\{ inputs\.(\w+)(?: \|\| needs\.weekly-slot\.outputs\.(\w+))? \}\}$",
                       "".join(STEPS), re.MULTILINE)
    # the facts step's four are the inputs as they came (a start by hand: no slot's value stands in for one), then the
    # reading step's four as in the regulatory job
    assert lines == [("ISSUE_KIND", "kind", ""), ("ISSUE_ORIGIN", "origin", ""), ("ISSUE_PERIOD", "period", ""),
                     ("ISSUE_REQUEST", "request", ""),
                     ("ISSUE_KIND", "kind", "kind"), ("ISSUE_ORIGIN", "origin", "origin"),
                     ("ISSUE_PERIOD", "period", "period"), ("ISSUE_REQUEST", "request", "")]


def test_the_writers_are_the_regulatory_writers_with_the_weekly_instructions() -> None:
    regulatory = [step for step in head_and_steps(WRITE)[1] if "anthropics/claude-code-action@" in step]
    for ours, theirs in zip(WRITERS, regulatory, strict=True):
        for flag in ("--allowedTools", "--disallowedTools"):
            (one,), (other,) = (re.findall(rf'{flag} "([^"]+)"', step) for step in (ours, theirs))
            assert one == other
        for line in ("--model sonnet", "--max-turns 30", "--permission-mode default", "--setting-sources user\n",
                     'show_full_output: "false"', 'display_report: "false"', "continue-on-error: true",
                     "claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}",
                     "--json-schema '${{ steps.letter.outputs.schema }}'"):
            assert line in ours, line
        assert re.findall(r"timeout-minutes: (\d+)", ours) == re.findall(r"timeout-minutes: (\d+)", theirs)
        assert "mcp" not in ours.lower() and "api_key" not in ours.lower() and "steps.prompt." not in ours
    assert [re.findall(r"timeout-minutes: (\d+)", step) for step in WRITERS] == [["8"], ["6"]]
    assert "steps.check.outputs.retry == 'true'" in WRITERS[1]
    assert re.findall(r"^        if: (.+)$", WRITERS[0], re.MULTILINE) == [f"{NOT_WRITTEN} && {NOT_FACTS}"]


def test_the_writer_may_read_every_file_the_run_can_prepare() -> None:
    files = math.ceil(weekly_candidates.POSTS / weekly.PER_FILE)
    assert 1 <= files <= newsletter.MAX_FILES  # the list of the allowed files is the regulatory kind's eleven
    (allowed,) = re.findall(r'--allowedTools "([^"]+)"', WRITERS[0])
    for name in (weekly.INDEX, *(f"sources-{n}.json" for n in range(1, files + 1))):
        assert f"Read(./writer/{name})" in allowed.split(",")
    assert "Read(./writer/feedback.json)" in re.findall(r'--allowedTools "([^"]+)"', WRITERS[1])[0].split(",")
    assert "--feedback writer/feedback.json" in run_of(step_with("--feedback"))


def test_the_steps_fit_in_the_jobs_time_so_that_the_guard_can_store_a_result() -> None:
    writers = [int(re.findall(r"^        timeout-minutes: (\d+)$", step, re.MULTILINE)[0]) for step in WRITERS]
    # the weekly's reading is the regulatory kind's reading step with other terms: the same limits
    reading = (newsletter_sources.READING_SECONDS + newsletter_sources.DOWNLOAD_SECONDS + newsletter_pdf.PDF_SECONDS) / 60
    assert reading + sum(writers) + 3 <= 25


def test_the_instructions_are_the_weekly_kinds_fixed_files() -> None:
    (step,) = [step for step in STEPS if "        id: letter\n" in step]
    body = run_of(step)
    assert "cat ingest/weekly_prompt.md\n" in body and 'open("ingest/weekly_schema.json")' in body
    assert "newsletter_" not in body and body.count("PROMPT_END") == 2
    for name in ("ingest/weekly_prompt.md", "ingest/weekly_own_dates.md"):
        assert "PROMPT_END" not in (ROOT / name).read_text(encoding="utf-8")
    assert json.loads((ROOT / "ingest/weekly_schema.json").read_text(encoding="utf-8"))["type"] == "object"
    assert WEEKLY.count("${{ steps.letter.outputs.text }}") == 2 and "steps.letter." not in WRITE


def test_the_state_stays_out_of_the_writers_reach_and_everything_is_removed_at_the_end() -> None:
    assert 'prepare writer "$RUNNER_TEMP/weekly.json"' in run_of(step_with("ingest.weekly prepare"))
    for step in WRITERS:  # the state and the first answer lie in the runner's temporary folder, which is denied
        assert "Read(/${{ runner.temp }}/**)" in re.findall(r'--disallowedTools "([^"]+)"', step)[0].split(",")
    last = STEPS[-1]
    assert "if: always()" in last and "continue-on-error" not in last
    assert run_of(last).split() == [
        "rm", "-f", "writer/*.json", '"$RUNNER_TEMP/weekly.json"', f'"$RUNNER_TEMP/{weekly.FIRST_ANSWER}"',
        '${EXECUTION_FILE:+"$EXECUTION_FILE"}', '${RETRY_FILE:+"$RETRY_FILE"}',
    ]
    assert weekly.FIRST_ANSWER != newsletter.FIRST_ANSWER


@pytest.mark.parametrize("text", ["--feedback", "${RETRY_FILE:+"])
def test_the_guard_runs_whatever_the_writer_did(text: str) -> None:
    (step,) = [s for s in STEPS if "ingest.weekly guard" in run_of(s) and text in run_of(s)]
    assert "!cancelled()" in step and "steps.prepare.outcome == 'success'" in step and "continue-on-error" not in step


def test_every_named_step_of_the_weekly_jobs_says_whose_it_is() -> None:
    """The run's page and the site tell the two kinds' steps apart by this word: the site's Generate reads a step's
    name to say how far a run is (web/lib/newsletter-generate.ts), and until PLAN-0011 T11 it knows the regulatory
    job's names only."""
    names = re.findall(r"^      - name: (.+)$", WEEKLY_SLOT + WEEKLY, re.MULTILINE)
    assert len(names) == 3 + 11 + 1 and all(name.startswith('"Weekly: ') and name.endswith('"') for name in names)
    assert not [name for name in re.findall(r"^      - name: (.+)$", SLOT + WRITE, re.MULTILINE) if "Weekly" in name]


# ── T16: facts only, no writer call ────────────────────────────────────────────────────────────────────────────────
NAMES = {  # every name a step's `if:` of the `weekly` job may hold, and nothing else
    "runner.debug": "debug", "steps.venv.outputs.cache-hit": "cache", "needs.weekly-slot.outputs.origin": "slot_origin",
    "steps.again.outputs.written": "written", "inputs.kind": "kind", "steps.prepare.outcome": "prepared",
    "steps.check.outputs.retry": "retry",
}
LAST = 13  # the clearing away; 0 the stop on a debug log, 1 to 4 the setting up, 5 the question, 6 the facts, 7 to 12 a letter


def runs(step: str, *, failed: bool = False, **values: str) -> bool:
    """One step's own `if:`, worked out for one run as GitHub does: without `always()` or `cancelled()` in it, a step
    runs only while no earlier step has failed. The file's text is ours; only the names above are given values."""
    conditions = re.findall(r"^        if: (.+)$", step, re.MULTILINE)
    if not conditions:
        return not failed
    (condition,) = conditions
    condition = condition.removeprefix("${{ ").removesuffix(" }}")
    assert re.fullmatch(r"[\w .'()!=&-]+", condition), condition  # no `||`: nothing widens a condition
    needs_success = "always()" not in condition and "cancelled()" not in condition
    words = condition.replace("!cancelled()", "True").replace("always()", "True").replace("&&", "and")
    for name in sorted(NAMES, key=len, reverse=True):
        words = words.replace(name, NAMES[name])
    given = {"debug": "", "cache": "true", "slot_origin": "", "written": "", "kind": "", "prepared": "skipped",
             "retry": "", **values}
    return bool(eval(words, {"__builtins__": {}}, given)) and not (needs_success and failed)  # noqa: S307


def steps_of(**values: str) -> list[int]:
    return [place for place, step in enumerate(STEPS) if runs(step, **values)]


def test_a_facts_only_start_runs_the_facts_step_and_no_step_of_a_writers_run() -> None:
    """The setting up, the facts and the clearing away. Not the question of a scheduled start, not the reading, the
    instructions, either writer or either check — whatever an earlier step's outputs say."""
    place = STEPS.index(FACTS)
    assert place == 6 and len(STEPS) == LAST + 1
    assert steps_of(kind="weekly-facts") == [1, 2, 3, place, LAST]
    assert steps_of(kind="weekly-facts", cache="") == [1, 2, 3, 4, place, LAST]
    letters = list(range(place + 1, LAST))
    assert all(STEPS.index(writer) in letters for writer in WRITERS)
    assert [n for n in letters if "ingest.weekly " in run_of(STEPS[n])] == [7, 10, 12]  # the reading and both checks
    for more in ({}, {"prepared": "success"}, {"retry": "true"}, {"prepared": "success", "retry": "true"},
                 {"written": "false"}, {"slot_origin": "generated"}, {"slot_origin": "scheduled"}):
        assert not set(steps_of(kind="weekly-facts", **more)) & set(letters), more
    for step in (STEPS[n] for n in letters):  # each by its own words, not by a step before it
        (condition,) = re.findall(r"^        if: (.+)$", step, re.MULTILINE)
        assert condition.removeprefix("${{ ").removesuffix(" }}").split(" && ")[-1] == NOT_FACTS


def test_the_facts_step_runs_for_the_facts_only_kind_alone() -> None:
    assert re.findall(r"^        if: (.+)$", FACTS, re.MULTILINE) == [IS_FACTS]
    for kind, origin in (("weekly", ""), ("weekly", "scheduled"), ("", "scheduled"), ("regulatory", "")):
        assert STEPS.index(FACTS) not in steps_of(kind=kind, slot_origin=origin, prepared="success", retry="true")
    # a letter's start by hand and a scheduled one run the steps they ran before T16
    assert steps_of(kind="weekly", prepared="success") == [1, 2, 3, 7, 8, 9, 10, 12, LAST]
    assert steps_of(kind="", slot_origin="scheduled", prepared="success", retry="true") == [
        1, 2, 3, 5, 7, 8, 9, 10, 11, 12, LAST]
    assert steps_of(kind="", slot_origin="scheduled", written="true") == [1, 2, 3, 5, LAST]


def test_the_facts_step_gets_the_database_and_the_four_inputs_and_nothing_else() -> None:
    assert re.findall(r"^ {10}(\w+): \$\{\{ (.+) \}\}$", FACTS, re.MULTILINE) == [
        ("INGEST_DATABASE_URL", "secrets.INGEST_DATABASE_URL"), ("ISSUE_KIND", "inputs.kind"),
        ("ISSUE_ORIGIN", "inputs.origin"), ("ISSUE_PERIOD", "inputs.period"), ("ISSUE_REQUEST", "inputs.request")]
    assert run_of(FACTS).strip() == "'\"$(bash scripts/venv_python.sh)\" -m ingest.weekly facts'"
    assert "${{" not in run_of(FACTS) and "RUNNER_TEMP" not in FACTS and "writer" not in run_of(FACTS)
    assert re.findall(r"secrets\.(\w+)", FACTS) == ["INGEST_DATABASE_URL"]  # not the writer's token, not GitHub's
    for word in ("continue-on-error", "uses:", "claude", "github.token", "GH_TOKEN", "needs.", "        id:", "timeout"):
        assert word not in FACTS, word
    assert WEEKLY.count("ingest.weekly facts") == WORKFLOW.count("ingest.weekly facts") == 1
    # the whole step, line by line: the comparison with the regulatory job takes this step out unread, so every line
    # of it is named here and a line added to it fails (security review, S1)
    assert FACTS.rstrip().splitlines()[1:] == [
        "        if: inputs.kind == 'weekly-facts'",
        "        env:",
        "          INGEST_DATABASE_URL: ${{ secrets.INGEST_DATABASE_URL }}",
        "          ISSUE_KIND: ${{ inputs.kind }}",
        "          ISSUE_ORIGIN: ${{ inputs.origin }}",
        "          ISSUE_PERIOD: ${{ inputs.period }}",
        "          ISSUE_REQUEST: ${{ inputs.request }}",
        "        run: '\"$(bash scripts/venv_python.sh)\" -m ingest.weekly facts'",
    ]
    assert FACTS.splitlines()[0].startswith('      - name: "Weekly: facts only')


def test_with_githubs_debug_log_on_a_facts_only_start_stops_before_it_reads_anything() -> None:
    first = STEPS[0]
    assert runs(first, kind="weekly-facts", debug="1") and not runs(first, kind="weekly-facts")
    assert run_of(first).rstrip().endswith("exit 1") and "continue-on-error" not in first
    # after that failed step nothing runs but the clearing away: not the facts step, and no step with a secret
    after = [n for n, step in enumerate(STEPS) if n and runs(step, failed=True, kind="weekly-facts", debug="1")]
    assert after == [LAST] and "secrets." not in STEPS[LAST]


def test_a_facts_only_start_ends_with_the_removal_of_the_writers_files() -> None:
    last = STEPS[LAST]
    assert re.findall(r"^        if: (.+)$", last, re.MULTILINE) == ["always()"]
    for failed in (False, True):  # whether the facts step ended well or not
        assert runs(last, failed=failed, kind="weekly-facts")
    assert run_of(last).split()[:3] == ["rm", "-f", "writer/*.json"]


def test_a_facts_only_start_passes_the_weekly_slot_by_hand_only() -> None:
    """A start by hand passes the slot without a step, as the letter's does. One marked `scheduled` is asked the slot's
    question, whose code knows the kind `weekly` alone: the slot fails, and no step of the `weekly` job runs."""
    assert takes(SLOT_HEAD, event="workflow_dispatch", kind="weekly-facts")
    assert "weekly-facts" not in "".join(SLOT_STEPS) and SLOT_HEAD.count("weekly-facts") == 1
    now = dt.datetime(2026, 12, 26, 12, tzinfo=dt.UTC)
    for origin in ("scheduled", "generated"):
        env = {"EVENT_NAME": "workflow_dispatch", "ISSUE_KIND": "weekly-facts", "ISSUE_ORIGIN": origin,
               "ISSUE_PERIOD": "2026-12-18"}
        with pytest.raises(S.Stop):
            weekly_schedule.read_start(env, now)
    # and its run is no scheduled run of either kind: it stands in no letter's way
    run = {"id": 1, "run_number": 1, "display_title": "newsletter weekly-facts generated 2026-12-18",
           "status": "in_progress", "event": "workflow_dispatch"}
    assert not S._in_the_way(run, weekly_schedule.KIND, 2, 2) and not S._in_the_way(run, "regulatory", 2, 2)
    assert weekly_schedule.should_write("scheduled", friday=dt.date(2026, 12, 18), exists=False, runs=[run], own_id=2,
                                        own_number=2)


def test_the_facts_only_kind_is_named_in_the_slots_conditions_the_facts_step_and_the_six_skips_only() -> None:
    # the input's word and its description, the two slots' conditions, the step's own condition, the six skips
    assert WORKFLOW.count("weekly-facts") == 2 + 2 + 1 + 6
    assert HEAD.count("weekly-facts") == 2 and "weekly-facts" not in WRITE and SLOT.count("weekly-facts") == 1
    assert "weekly-facts" not in re.findall(r"^run-name: (.+)$", HEAD, re.MULTILINE)[0]
