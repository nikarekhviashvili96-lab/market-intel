"""PLAN-0017 T0 and §2a: Companies' workflow, read as text — the project has no YAML reader. Comments are left out, so no
sentence can stand in for a rule."""

from __future__ import annotations

import re
from pathlib import Path

from ingest.companies import sec

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / ".github" / "workflows"


def without_comments(name: str) -> str:
    text = (FOLDER / name).read_text(encoding="utf-8")
    return "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#")) + "\n"


WORKFLOW = without_comments("companies.yml")
HEAD, JOBS = WORKFLOW.split("\njobs:\n")
JOB_HEAD, _STEPS = JOBS.split("    steps:\n")
STEPS = [f"      - {step}" for step in re.split(r"^      - ", _STEPS, flags=re.MULTILINE)[1:]]
[ASK] = [step for step in STEPS if "ingest.companies" in step]
[KEEP] = [step for step in STEPS if "upload-artifact" in step]


def test_it_starts_by_hand_only_and_has_one_mode() -> None:
    events = HEAD.split("\non:\n")[1].split("\ncache-mode:")[0]
    assert re.findall(r"^  (\w+):", events, re.MULTILINE) == ["workflow_dispatch"] and "schedule" not in WORKFLOW and "cron" not in WORKFLOW
    assert re.findall(r"^      (\w+):", events, re.MULTILINE) == ["mode"]
    assert "        type: choice\n        options: [prove]\n        default: prove" in events
    assert re.findall(r"^  (\w+):\n", JOBS, re.MULTILINE) == ["prove"] and "    if: inputs.mode == 'prove'\n" in JOB_HEAD


def test_one_at_a_time_and_ten_minutes_at_most() -> None:
    assert "\nconcurrency:\n  group: companies\n  cancel-in-progress: false\n" in f"{HEAD}\n" and WORKFLOW.count("concurrency:") == 1
    assert "    timeout-minutes: 10\n" in JOB_HEAD
    for path in FOLDER.glob("*.yml"):
        if path.name != "companies.yml":  # no other job asks the SEC through this code, or waits in this group
            text = path.read_text(encoding="utf-8")
            assert "ingest.companies" not in text and "group: companies" not in text and sec.VARIABLE not in text, path.name


def test_it_may_only_read_the_repository() -> None:
    assert "\npermissions:\n  contents: read\n\n" in HEAD and WORKFLOW.count("permissions:") == 1
    assert "write" not in WORKFLOW and "id-token" not in WORKFLOW
    [checkout] = [step for step in STEPS if "actions/checkout@" in step]
    assert "          persist-credentials: false\n" in checkout


def test_exactly_one_secret_in_the_one_step_that_needs_it() -> None:
    assert re.findall("secret", WORKFLOW, re.IGNORECASE) == ["secret"]  # `secrets.` once, in any spelling
    assert f"        env:\n          {sec.VARIABLE}: ${{{{ secrets.{sec.VARIABLE} }}}}\n        run: " in ASK
    assert WORKFLOW.count("env:") == 1 and "uses:" not in ASK
    assert "github.token" not in WORKFLOW and "vars." not in WORKFLOW and "toJSON" not in WORKFLOW


def test_no_database_and_no_model() -> None:
    lower = WORKFLOW.lower()
    assert not any(word in lower for word in ("database", "supabase", "claude", "anthropic", "oauth"))


def test_every_action_is_pinned_as_in_the_other_workflows() -> None:
    used = re.findall(r"uses: (\S+)", WORKFLOW)
    assert len(used) == 3 and all(re.fullmatch(r"actions/[\w-]+@[0-9a-f]{40}", action) for action in used)
    assert set(used) <= set(re.findall(r"uses: (\S+)", without_comments("research.yml")))
    assert "\ncache-mode: none\n" in HEAD and WORKFLOW.count("cache") == 1


def test_no_rerun_and_no_debug_log_before_anything_else() -> None:
    first, second = STEPS[0], STEPS[1]
    assert "        if: github.run_attempt != 1\n" in first and first.rstrip().endswith("exit 1")
    assert "        if: runner.debug == '1'\n" in second and second.rstrip().endswith("exit 1")


def test_no_expression_stands_in_a_shell_text_and_no_step_goes_on_after_a_failure() -> None:
    shells = re.findall(r"^(?:      - |        )run: (.*(?:\n {10}.*)*)", WORKFLOW, re.MULTILINE)
    assert len(shells) == len(re.findall(r"\brun\s*:", WORKFLOW)) == 4  # none is written in a way this test does not see
    assert not any("${{" in shell for shell in shells)
    assert "continue-on-error" not in WORKFLOW and "if:" not in ASK


def test_only_the_proofs_folder_is_kept_and_for_seven_days() -> None:
    assert '-m ingest.companies.prove "$RUNNER_TEMP/companies-proof"' in ASK
    assert re.findall(r"^          path: (.+)$", KEEP, re.MULTILINE) == ["${{ runner.temp }}/companies-proof"]
    assert "          retention-days: 7\n" in KEEP and STEPS[-1] == KEEP and STEPS[-2] == ASK
    assert "        if: ${{ !cancelled() && steps.ask.outcome != 'skipped' }}\n" in KEEP  # never after a stop in the first steps
    assert "GITHUB_STEP_SUMMARY" not in WORKFLOW and "GITHUB_OUTPUT" not in WORKFLOW
