"""PLAN-0006 T10, T13 (SPEC-0019 REQ-1903, REQ-1909; ADR-0109; AC-1910 group and backups part, AC-1918 tools part): the
newsletter's workflow, read as text — the project has no YAML reader. Comments are left out, so no sentence can stand
in for a rule. The names without a prefix are the writer job's; the `slot` job (T13) has its own, at the end."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

import pytest

from ingest import newsletter, newsletter_pdf, newsletter_schedule, newsletter_sources

ROOT = Path(__file__).resolve().parents[1]


def without_comments(path: str) -> str:
    text = (ROOT / path).read_text(encoding="utf-8")
    return "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))


WORKFLOW = without_comments(".github/workflows/newsletter.yml")
DIGEST = without_comments(".github/workflows/digest.yml")
HEAD, JOBS = WORKFLOW.split("\njobs:\n")


def jobs_of(text: str) -> dict[str, str]:
    """Every job of the file by its name, each from its own name's line to the line before the next job's name
    (PLAN-0011 T9: the file holds the weekly kind's two jobs after the regulatory kind's two)."""
    parts = re.split(r"^  ([\w-]+):\n", text, flags=re.MULTILINE)
    assert parts[0] == ""  # nothing stands before the first job
    return {name: f"  {name}:\n{body}" for name, body in zip(parts[1::2], parts[2::2])}


def head_and_steps(job: str) -> tuple[str, list[str]]:
    head, _, rest = job.partition("    steps:\n")
    return head, [f"      - {step}" for step in re.split(r"^      - ", rest, flags=re.MULTILINE)[1:]]


ALL_JOBS = jobs_of(JOBS)
SLOT, WRITE = ALL_JOBS["slot"], ALL_JOBS["write"]
JOB_HEAD, STEPS = head_and_steps(WRITE)
SLOT_HEAD, SLOT_STEPS = head_and_steps(SLOT)
WRITERS = [step for step in STEPS if "anthropics/claude-code-action@" in step]
# the whole file's steps and writer steps, the weekly kind's jobs included: what must hold for every writer is asked of these
ALL_STEPS = [step for job in ALL_JOBS.values() for step in head_and_steps(job)[1]]
ALL_WRITERS = [step for step in ALL_STEPS if "anthropics/claude-code-action@" in step]
WEEKLY_BACKUPS = ["30 7 * * 6", "30 9 * * 6"]  # Saturdays, two and four hours after the scheduler's 05:30 UTC


def run_of(step: str) -> str:
    """What the step gives to the shell: the `run:` line, or the block under it."""
    found = re.search(r"^        run: (.*(?:\n(?: {10}.*|\s*$))*)", step, re.MULTILINE)
    return found[1] if found else ""


def step_with(text: str) -> str:
    (step,) = [step for step in STEPS if text in run_of(step)]
    return step


def test_it_is_started_by_hand_by_a_dispatch_or_by_its_two_backups_only() -> None:
    events = HEAD.split("\non:\n")[1].split("\npermissions:")[0]
    assert re.findall(r"^  (\w+):", events, re.MULTILINE) == ["schedule", "workflow_dispatch"]
    # AC-1910: two backup entries per kind, two and four hours after the scheduler's 04:30 UTC on the 3rd
    # AC-2017: and two for the weekly kind, at 07:30 and 09:30 UTC on Saturdays
    assert re.findall(r'^    - cron: "([^"]+)"', events, re.MULTILINE) == ["30 6 3 * *", "30 8 3 * *", *WEEKLY_BACKUPS]
    assert WORKFLOW.count("cron:") == 4


def test_its_inputs_are_the_ones_the_schedulers_entry_passes() -> None:
    migration = (ROOT / "supabase/migrations/20261224000200_spec0019_newsletter_schedule.sql").read_text(encoding="utf-8")
    entry = migration[migration.index("cron.schedule("):]
    passed = re.findall(r"^    '(\w+)', ", entry, re.MULTILINE)
    inputs = HEAD.split("    inputs:\n")[1].split("\npermissions:")[0]
    assert re.findall(r"^      (\w+):", inputs, re.MULTILINE) == passed == ["kind", "origin", "period", "request"]


def test_its_name_is_built_from_the_first_three_inputs_only() -> None:
    (name,) = re.findall(r"^run-name: (.+)$", HEAD, re.MULTILINE)
    assert name.startswith("newsletter ") and set(re.findall(r"inputs\.(\w+)", name)) == {"kind", "origin", "period"}


def test_one_writer_at_a_time_and_none_is_cancelled() -> None:
    assert re.findall(r"^  (\w+):", JOB_HEAD, re.MULTILINE) == ["write"]
    assert "    concurrency:\n      group: newsletter-writer\n      cancel-in-progress: false\n" in JOB_HEAD
    # one group for the writer job of every kind (AC-2010): the regulatory kind's and the weekly kind's, neither cancels
    assert WORKFLOW.count("concurrency:") == 2 and "newsletter-writer" not in DIGEST
    assert re.findall(r"^    concurrency:\n      group: (\S+)\n      cancel-in-progress: (\S+)\n", WORKFLOW,
                      re.MULTILINE) == [("newsletter-writer", "false")] * 2
    assert WORKFLOW.count("group:") == 2 and WORKFLOW.count("cancel-in-progress:") == 2
    assert "    timeout-minutes: 25\n" in JOB_HEAD


def test_the_steps_fit_in_the_jobs_time_so_that_the_guard_can_store_a_result() -> None:
    writers = [int(re.findall(r"^        timeout-minutes: (\d+)$", step, re.MULTILINE)[0]) for step in WRITERS]
    # the last request and the last PDF may still end after the reading step's own limit
    reading = (newsletter_sources.READING_SECONDS + newsletter_sources.DOWNLOAD_SECONDS + newsletter_pdf.PDF_SECONDS) / 60
    assert reading + sum(writers) + 3 <= 25  # 3 minutes for the setting up, the guard and the clearing away


def test_the_job_may_only_read_the_repository() -> None:
    assert "\npermissions:\n  contents: read\n" in f"{HEAD}\n" and "permissions:" not in JOB_HEAD + "".join(STEPS)
    checkout = [step for step in STEPS if "actions/checkout@" in step]
    assert len(checkout) == 1 and "persist-credentials: false" in checkout[0]


def test_every_action_is_pinned_and_the_same_as_the_digests() -> None:
    used = re.findall(r"uses: (\S+)", WORKFLOW)
    assert used and all(re.fullmatch(r"[\w./-]+@[0-9a-f]{40}", action) for action in used)
    assert set(used) <= set(re.findall(r"uses: (\S+)", DIGEST))
    assert not [action for action in used if "artifact" in action]  # nothing is uploaded


def test_the_writer_reads_the_prepared_files_and_can_do_nothing_else() -> None:
    files = ["index.json", *(f"sources-{n}.json" for n in range(1, newsletter.MAX_FILES + 1))]
    assert len(WRITERS) == 2
    assert ALL_WRITERS[:2] == WRITERS and len(ALL_WRITERS) == 4  # and the weekly kind's two, held to the same
    digests = re.findall(r'--disallowedTools "([^"]+)"', DIGEST)[0].split(",")
    for step, more in zip(ALL_WRITERS, ([], ["feedback.json"]) * 2, strict=True):
        (allowed,) = re.findall(r'--allowedTools "([^"]+)"', step)
        assert allowed.split(",") == [f"Read(./writer/{name})" for name in [*files, *more]]
        (denied,) = re.findall(r'--disallowedTools "([^"]+)"', step)
        assert denied.split(",")[:len(digests)] == digests
        assert all(re.fullmatch(r"Read\([^(),]+\)", rule) for rule in denied.split(",")[len(digests):])
        assert "--setting-sources user\n" in step  # not the repository's own settings, hooks and instructions
        for line in ("--model sonnet", "--permission-mode default", 'show_full_output: "false"',
                     'display_report: "false"', "claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}",
                     "continue-on-error: true"):
            assert line in step, line
        assert "mcp" not in step.lower() and "api_key" not in step.lower()


def test_the_writer_is_denied_every_other_file_of_its_folder() -> None:
    """An allowed Read only pre-approves: Claude Code lets a session read anything under its working directory, which the
    action fixes to the checkout. So everything else there is denied by name; a new entry of the repository's top folder
    fails this test until both writer steps deny it."""
    tracked = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout.decode()
    top = {(name.split("/")[0], "/" in name) for name in tracked.split("\0") if name}
    assert len(top) > 20 and ("ingest", True) in top and ("writer", True) not in top
    wanted = {f"Read(./{name}/**)" if folder else f"Read(./{name})" for name, folder in top}
    wanted |= {"Read(./.git/**)", "Read(./.venv/**)",  # the action writes the job's token into .git/config
               "Read(/${{ runner.temp }}/**)", "Read(//proc/**)"}  # the guard's state; the job's environment
    assert len(ALL_WRITERS) == 4
    for step in ALL_WRITERS:
        denied = set(re.findall(r"Read\([^()]+\)", re.findall(r'--disallowedTools "([^"]+)"', step)[0]))
        assert not wanted - denied, f"add to --disallowedTools: {sorted(wanted - denied)}"
        assert not [rule for rule in denied if "writer" in rule]


def test_the_secrets_go_only_to_the_steps_that_need_them() -> None:
    with_database = [step for step in STEPS if "INGEST_DATABASE_URL" in step]
    assert [run_of(step).rstrip("'\n").split(" -m ")[1].split(" ")[:2] for step in with_database] == [
        ["ingest.newsletter_schedule", "again"], ["ingest.newsletter", "prepare"], ["ingest.newsletter", "guard"]]
    # those three and the slot's one question; the same four of the weekly kind's two jobs; and the one step of a
    # facts-only start in the `weekly` job (PLAN-0011 T16) — each named per step
    assert WORKFLOW.count("secrets.INGEST_DATABASE_URL") == 9
    assert (SLOT + WRITE).count("secrets.INGEST_DATABASE_URL") == 4
    assert [step.count("secrets.INGEST_DATABASE_URL") for step in ALL_STEPS if "INGEST_DATABASE_URL" in step] == [1] * 9
    assert not [step for step in ALL_WRITERS if "DATABASE" in step]
    assert set(re.findall(r"secrets\.(\w+)", WORKFLOW)) == {
        "CLAUDE_CODE_OAUTH_TOKEN", "GITHUB_TOKEN", "INGEST_DATABASE_URL"}
    assert "secrets." not in HEAD + JOB_HEAD
    assert "secrets." not in "".join(head_and_steps(job)[0] for job in ALL_JOBS.values())  # no job's head, of any kind


def test_nothing_from_outside_is_put_into_a_command() -> None:
    assert len([step for step in STEPS if run_of(step)]) >= 6
    for step in STEPS:
        assert "${{" not in run_of(step)
    for step in ALL_STEPS:  # nor in a command of any other job of the file
        assert "${{" not in run_of(step)
    in_steps = "".join(STEPS)
    # a backup has no inputs: what the `slot` job worked out and checked stands in for the first three
    lines = re.findall(r"^ {10}(\w+): \$\{\{ inputs\.(\w+)(?: \|\| needs\.slot\.outputs\.(\w+))? \}\}$", in_steps,
                       re.MULTILINE)
    assert lines == [("ISSUE_KIND", "kind", "kind"), ("ISSUE_ORIGIN", "origin", "origin"),
                     ("ISSUE_PERIOD", "period", "period"), ("ISSUE_REQUEST", "request", "")]
    # and the job's own question about a scheduled start works from the slot's checked values alone
    again = step_with("ingest.newsletter_schedule again")
    assert re.findall(r"^ {10}(\w+): \$\{\{ (.+) \}\}$", again, re.MULTILINE) == [
        ("INGEST_DATABASE_URL", "secrets.INGEST_DATABASE_URL"), ("ISSUE_KIND", "needs.slot.outputs.kind"),
        ("ISSUE_ORIGIN", "needs.slot.outputs.origin"), ("ISSUE_PERIOD", "needs.slot.outputs.period")]
    assert "inputs." not in again and again.count("needs.") == 4
    assert in_steps.count("inputs.") == 4 and in_steps.count("needs.") == 3 + 4


def test_the_state_stays_out_of_the_writers_reach_and_everything_is_removed_at_the_end() -> None:
    prepare = step_with("ingest.newsletter prepare")
    assert 'prepare writer "$RUNNER_TEMP/newsletter.json"' in run_of(prepare)
    last = STEPS[-1]
    assert "if: always()" in last and run_of(last).startswith("rm -f writer/*.json \"$RUNNER_TEMP/newsletter.json\"")
    assert f'"$RUNNER_TEMP/{newsletter.FIRST_ANSWER}"' in run_of(last)
    for name in ("EXECUTION_FILE", "RETRY_FILE"):
        assert f'${{{name}:+"${name}"}}' in run_of(last)


def test_every_file_of_the_last_step_is_a_word_of_its_own() -> None:
    """Two files written with no space between them are one name to the shell, and neither is removed."""
    assert run_of(STEPS[-1]).split() == [
        "rm", "-f", "writer/*.json", '"$RUNNER_TEMP/newsletter.json"',
        f'"$RUNNER_TEMP/{newsletter.FIRST_ANSWER}"',
        '${EXECUTION_FILE:+"$EXECUTION_FILE"}', '${RETRY_FILE:+"$RETRY_FILE"}',
    ]


@pytest.mark.parametrize("text, condition", [
    ("--feedback", "steps.prepare.outcome == 'success'"),
    ("${RETRY_FILE:+", "steps.prepare.outcome == 'success'"),
])
def test_the_guard_runs_whatever_the_writer_did(text: str, condition: str) -> None:
    (step,) = [s for s in STEPS if "ingest.newsletter guard" in run_of(s) and text in run_of(s)]
    assert "!cancelled()" in step and condition in step and "continue-on-error" not in step


def test_with_githubs_debug_log_on_the_job_stops_before_it_reads_anything() -> None:
    first = STEPS[0]
    assert "        if: runner.debug == '1'\n" in first and run_of(first).rstrip().endswith("exit 1")
    assert "continue-on-error" not in first and "uses:" not in first
    # and no later step but the clearing away runs after a failed one, unless the sources were prepared
    for step in STEPS[1:-1]:
        condition = re.search(r"^        if: (.+)$", step, re.MULTILINE)
        assert not condition or "always()" not in condition[1]
        if condition and "cancelled()" in condition[1]:
            assert "steps.prepare.outcome == 'success'" in condition[1] or "steps.check.outputs.retry" in condition[1]


def test_a_second_attempt_only_when_the_guard_asks_for_it() -> None:
    assert "steps.check.outputs.retry == 'true'" in WRITERS[1]
    # the first attempt is held back by nothing but "the month's issue is already written" (T13)
    assert re.findall(r"^        if: (.+)$", WRITERS[0], re.MULTILINE) == [NOT_WRITTEN]


# ── T13: inside its group the writer job asks the database once more ───────────────────────────────────────────────
NOT_WRITTEN = "steps.again.outputs.written != 'true'"


def test_the_writer_job_asks_again_as_its_first_working_step_and_only_for_a_scheduled_start() -> None:
    """Between the slot's yes and the writer job's turn in the group another run can store the month's issue, and
    "Re-run failed jobs" starts the writer job alone with a yes of long ago."""
    again = step_with("ingest.newsletter_schedule again")
    place = STEPS.index(again)
    assert place == 5 and "        id: again\n" in again
    before = STEPS[:place]  # the debug stop and the setting up: no secret, no source, no writer
    assert run_of(before[0]).rstrip().endswith("exit 1")
    assert ["checkout", "setup-python", "cache"] == [re.findall(r"uses: actions/([\w-]+)@", s)[0] for s in before[1:4]]
    assert run_of(before[4]).strip() == "bash scripts/setup_venv.sh"
    assert "secrets." not in "".join(before) and "ingest." not in "".join(run_of(s) for s in before)
    # a start by hand or by the site has no origin from the slot, so the step does not run for it
    assert re.findall(r"^        if: (.+)$", again, re.MULTILINE) == ["needs.slot.outputs.origin == 'scheduled'"]
    assert run_of(again).strip() == "'\"$(bash scripts/venv_python.sh)\" -m ingest.newsletter_schedule again'"
    assert "continue-on-error" not in again  # a database that cannot be read fails the job; nothing is written


def test_every_later_step_of_the_writer_job_is_skipped_when_the_issue_is_already_written() -> None:
    """Walked step by step: a step added later without the condition fails here. The clearing away still runs."""
    place = STEPS.index(step_with("ingest.newsletter_schedule again"))
    later, last = STEPS[place + 1:-1], STEPS[-1]
    assert len(later) >= 6 and all(writer in later for writer in WRITERS)
    for step in later:
        conditions = re.findall(r"^        if: (.+)$", step, re.MULTILINE)
        assert len(conditions) == 1, step
        condition = conditions[0].removeprefix("${{ ").removesuffix(" }}")
        assert NOT_WRITTEN in condition.split(" && "), step
        assert "||" not in condition and "always()" not in condition, step
    assert re.findall(r"^        if: (.+)$", last, re.MULTILINE) == ["always()"]
    # counted per job: this job's, and over the whole file the same number again for the weekly kind's writer job
    assert WRITE.count("steps.again.outputs.written") == len(later)
    assert WORKFLOW.count("steps.again.outputs.written") == 2 * len(later)


# ── T13: the `slot` job, "should this start write?" (ADR-0109 decision 4) ──────────────────────────────────────────
SCHEDULED = "github.event_name == 'schedule' || inputs.origin == 'scheduled'"


def slot_step_with(text: str) -> str:
    (step,) = [step for step in SLOT_STEPS if text in run_of(step)]
    return step


def test_there_are_two_jobs_and_the_writer_waits_for_the_slots_yes() -> None:
    # the regulatory kind's two jobs, then the weekly kind's two (PLAN-0011 T9); a name may hold a hyphen
    assert re.findall(r"^  (\S+):$", JOBS, re.MULTILINE) == ["slot", "write", "weekly-slot", "weekly"]
    assert list(ALL_JOBS) == ["slot", "write", "weekly-slot", "weekly"]
    assert "    needs: slot\n" in JOB_HEAD and "    if: needs.slot.outputs.run == 'true'\n" in JOB_HEAD
    assert "always()" not in JOB_HEAD and "failure()" not in JOB_HEAD  # a failed slot starts no writer
    assert "concurrency" not in SLOT  # the slot never waits in the writer's group, and cancels nobody in it


def test_a_backup_has_the_fixed_name_that_the_slot_looks_for() -> None:
    (name,) = re.findall(r"^run-name: (.+)$", HEAD, re.MULTILINE)
    # a backup of either kind: a Saturday entry is the weekly kind's, every other entry the regulatory kind's as before
    saturday = " || ".join(f"github.event.schedule == '{cron}'" for cron in WEEKLY_BACKUPS)
    assert name.startswith("newsletter ${{ github.event_name == 'schedule' && "
                           f"(({saturday}) && 'weekly scheduled backup' || 'regulatory scheduled backup') || ")
    assert newsletter_schedule.BACKUP_KIND == "regulatory" and newsletter_schedule.WORKFLOW == "newsletter.yml"
    # nothing of an event's content is read but `github.event.schedule`: the cron line of our own file that fired,
    # and it is only ever compared with the two Saturday entries, each written out
    assert "github.event." not in WORKFLOW.replace("github.event.schedule", "")
    assert set(re.findall(r"github\.event\.schedule(.{0,16})", WORKFLOW)) == {f" == '{cron}'" for cron in WEEKLY_BACKUPS}
    assert all("github.event.schedule" not in step for step in ALL_STEPS)  # in the run's name and a job's `if:` only


def test_the_slots_token_may_read_the_run_list_and_nothing_else() -> None:
    # the workflow's `contents: read`, the slot's own, and the weekly kind's slot's own (the second `actions: read`)
    assert WORKFLOW.count("permissions:") == 3
    assert re.findall(r"^    permissions:\n((?:      .+\n)+)", SLOT_HEAD, re.MULTILINE) == ["      actions: read\n"]
    assert re.findall(r"^    permissions:\n((?:      .+\n)+)", WORKFLOW, re.MULTILINE) == ["      actions: read\n"] * 2
    assert not re.findall(r"^ *[\w-]+: *write\b", WORKFLOW, re.MULTILINE)  # no right to write anything, in any block
    assert "write" not in SLOT_HEAD and "id-token" not in WORKFLOW
    assert "    timeout-minutes: 5\n" in SLOT_HEAD
    token = [step for step in SLOT_STEPS if "github.token" in step]
    assert len(token) == 1 and "ingest.newsletter_schedule" in run_of(token[0])
    # one in this slot's step and one in the weekly kind's slot's step: no writer job holds the job's token
    assert "          GH_TOKEN: ${{ github.token }}\n" in token[0] and WORKFLOW.count("github.token") == 2
    assert [name for name, job in ALL_JOBS.items() if "github.token" in job] == ["slot", "weekly-slot"]
    assert [step.count("github.token") for step in ALL_STEPS if "github.token" in step] == [1, 1]
    checkout = [step for step in SLOT_STEPS if "actions/checkout@" in step]
    assert len(checkout) == 1 and "persist-credentials: false" in checkout[0]


def test_the_slot_gets_the_databases_address_for_its_one_question_and_no_other_secret() -> None:
    assert re.findall(r"secrets\.(\w+)", SLOT) == ["INGEST_DATABASE_URL"]
    step = slot_step_with("ingest.newsletter_schedule")
    assert "          INGEST_DATABASE_URL: ${{ secrets.INGEST_DATABASE_URL }}\n" in step
    assert run_of(step).strip() == "'\"$(bash scripts/venv_python.sh)\" -m ingest.newsletter_schedule'"
    assert "claude" not in SLOT.lower() and "secrets." not in SLOT_HEAD
    assert "REVALIDATE" not in WORKFLOW and "vars." not in WORKFLOW


def test_nothing_from_outside_is_put_into_a_command_of_the_slot() -> None:
    assert len([step for step in SLOT_STEPS if run_of(step)]) == 2  # the .venv and the question
    for step in SLOT_STEPS:
        assert "${{" not in run_of(step)
    step = slot_step_with("ingest.newsletter_schedule")
    assert re.findall(r"^ {10}(\w+): \$\{\{ (.+) \}\}$", step, re.MULTILINE) == [
        ("GH_TOKEN", "github.token"), ("INGEST_DATABASE_URL", "secrets.INGEST_DATABASE_URL"),
        ("EVENT_NAME", "github.event_name"), ("ISSUE_KIND", "inputs.kind"), ("ISSUE_ORIGIN", "inputs.origin"),
        ("ISSUE_PERIOD", "inputs.period")]
    assert "request" not in SLOT  # the slot has no use for the site's request
    # what the slot hands on is what its code checked and wrote, never an input or an answer of the run list as it came
    outputs = re.findall(r"^      (\w+): \$\{\{ (.+) \}\}$", SLOT_HEAD, re.MULTILINE)
    assert [name for name, _ in outputs] == ["run", "kind", "origin", "period"]
    assert outputs[1:] == [(name, f"steps.check.outputs.{name}") for name in ("kind", "origin", "period")]
    assert "        id: check\n" in step


def test_every_step_of_the_slot_is_for_a_scheduled_start_only() -> None:
    """A start by hand or by Generate passes the slot without a step: nothing there can hold it up."""
    assert len(SLOT_STEPS) == 5
    for step in SLOT_STEPS:
        conditions = re.findall(r"^        if: (.+)$", step, re.MULTILINE)
        assert conditions in ([SCHEDULED], [f"({SCHEDULED}) && steps.venv.outputs.cache-hit != 'true'"]), step
        assert "continue-on-error" not in step  # a question that failed fails the job, and no writer starts
    assert "continue-on-error" not in SLOT_HEAD


def test_without_the_slots_answer_only_a_generated_dispatch_writes() -> None:
    """No silent yes: when the question did not run, a scheduled start and a backup do not write."""
    (run,) = re.findall(r"^      run: \$\{\{ (.+) \}\}$", SLOT_HEAD, re.MULTILINE)
    assert run == ("steps.check.outputs.run"
                   " || (github.event_name == 'workflow_dispatch' && inputs.origin == 'generated' && 'true')"
                   " || 'false'")
