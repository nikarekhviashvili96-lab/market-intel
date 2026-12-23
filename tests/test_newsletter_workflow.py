"""PLAN-0006 T10 (SPEC-0019 REQ-1903, REQ-1909; ADR-0109; AC-1910 group part, AC-1918 tools part): the newsletter's
workflow, read as text — the project has no YAML reader. Comments are left out, so no sentence can stand in for a rule."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

import pytest

from ingest import newsletter, newsletter_pdf, newsletter_sources

ROOT = Path(__file__).resolve().parents[1]


def without_comments(path: str) -> str:
    text = (ROOT / path).read_text(encoding="utf-8")
    return "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))


WORKFLOW = without_comments(".github/workflows/newsletter.yml")
DIGEST = without_comments(".github/workflows/digest.yml")
HEAD, JOBS = WORKFLOW.split("\njobs:\n")
JOB_HEAD, _, REST = JOBS.partition("    steps:\n")
STEPS = [f"      - {step}" for step in re.split(r"^      - ", REST, flags=re.MULTILINE)[1:]]
WRITERS = [step for step in STEPS if "anthropics/claude-code-action@" in step]


def run_of(step: str) -> str:
    """What the step gives to the shell: the `run:` line, or the block under it."""
    found = re.search(r"^        run: (.*(?:\n(?: {10}.*|\s*$))*)", step, re.MULTILINE)
    return found[1] if found else ""


def step_with(text: str) -> str:
    (step,) = [step for step in STEPS if text in run_of(step)]
    return step


def test_it_is_started_by_hand_or_by_a_dispatch_only() -> None:
    events = HEAD.split("\non:\n")[1].split("\npermissions:")[0]
    assert re.findall(r"^  (\w+):", events, re.MULTILINE) == ["workflow_dispatch"]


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
    assert WORKFLOW.count("concurrency:") == 1 and "newsletter-writer" not in DIGEST
    assert "    timeout-minutes: 25\n" in JOB_HEAD


def test_the_steps_fit_in_the_jobs_time_so_that_the_guard_can_store_a_result() -> None:
    writers = [int(re.findall(r"^        timeout-minutes: (\d+)$", step, re.MULTILINE)[0]) for step in WRITERS]
    # the last request and the last PDF may still end after the reading step's own limit
    reading = (newsletter_sources.READING_SECONDS + newsletter_sources.DOWNLOAD_SECONDS + newsletter_pdf.PDF_SECONDS) / 60
    assert reading + sum(writers) + 3 <= 25  # 3 minutes for the setting up, the guard and the clearing away


def test_the_job_may_only_read_the_repository() -> None:
    assert "\npermissions:\n  contents: read\n" in f"{HEAD}\n" and WORKFLOW.count("permissions:") == 1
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
    digests = re.findall(r'--disallowedTools "([^"]+)"', DIGEST)[0].split(",")
    for step, more in zip(WRITERS, ([], ["feedback.json"])):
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
    for step in WRITERS:
        denied = set(re.findall(r"Read\([^()]+\)", re.findall(r'--disallowedTools "([^"]+)"', step)[0]))
        assert not wanted - denied, f"add to --disallowedTools: {sorted(wanted - denied)}"
        assert not [rule for rule in denied if "writer" in rule]


def test_the_secrets_go_only_to_the_steps_that_need_them() -> None:
    with_database = [step for step in STEPS if "INGEST_DATABASE_URL" in step]
    assert [run_of(step).split(" -m ")[1].split(" ")[:2] for step in with_database] == [
        ["ingest.newsletter", "prepare"], ["ingest.newsletter", "guard"]]
    assert not [step for step in WRITERS if "DATABASE" in step]
    assert set(re.findall(r"secrets\.(\w+)", WORKFLOW)) == {
        "CLAUDE_CODE_OAUTH_TOKEN", "GITHUB_TOKEN", "INGEST_DATABASE_URL"}
    assert "secrets." not in HEAD + JOB_HEAD


def test_nothing_from_outside_is_put_into_a_command() -> None:
    assert len([step for step in STEPS if run_of(step)]) >= 6
    for step in STEPS:
        assert "${{" not in run_of(step)
    in_steps = "".join(STEPS)
    lines = re.findall(r"^ {10}(\w+): \$\{\{ inputs\.(\w+) \}\}$", in_steps, re.MULTILINE)
    assert lines == [("ISSUE_KIND", "kind"), ("ISSUE_ORIGIN", "origin"), ("ISSUE_PERIOD", "period"),
                     ("ISSUE_REQUEST", "request")]
    assert in_steps.count("inputs.") == 4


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
    assert "steps.check.outputs.retry == 'true'" in WRITERS[1] and "        if:" not in WRITERS[0]
