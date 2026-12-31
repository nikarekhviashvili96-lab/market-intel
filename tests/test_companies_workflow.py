"""PLAN-0017 T0, T4 and §2a: Companies' workflow, read as text — the project has no YAML reader. Comments are left out, so no
sentence can stand in for a rule."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from ingest.companies import sec

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / ".github" / "workflows"


def without_comments(name: str) -> str:
    text = (FOLDER / name).read_text(encoding="utf-8")
    return "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#")) + "\n"


WORKFLOW = without_comments("companies.yml")
HEAD, JOBS = WORKFLOW.split("\njobs:\n")
_, *_PARTS = re.split(r"^  (\w+):\n", JOBS, flags=re.MULTILINE)
JOB = dict(zip(_PARTS[::2], _PARTS[1::2], strict=True))
JOB_HEAD = {name: text.split("    steps:\n")[0] for name, text in JOB.items()}
STEPS = {name: [f"      - {step}" for step in re.split(r"^      - ", text.split("    steps:\n")[1], flags=re.MULTILINE)[1:]] for name, text in JOB.items()}
[ASK] = [step for step in STEPS["prove"] if "ingest.companies" in step]
[KEEP] = [step for step in STEPS["prove"] if "upload-artifact" in step]
[ASK_PEERS] = [step for step in STEPS["prove_peers"] if "ingest.companies" in step]
[READ] = [step for step in STEPS["read"] if "ingest.companies" in step]
MODES = ("prove", "prove_peers", "read")
DATABASE = "INGEST_DATABASE_URL"


def test_it_starts_by_hand_only_and_has_three_modes() -> None:
    events = HEAD.split("\non:\n")[1].split("\ncache-mode:")[0]
    assert re.findall(r"^  (\w+):", events, re.MULTILINE) == ["workflow_dispatch"] and "schedule" not in WORKFLOW and "cron" not in WORKFLOW
    assert re.findall(r"^      (\w+):", events, re.MULTILINE) == ["mode", "tickers", "refresh"]
    assert "        type: choice\n        options: [prove, prove_peers, read]\n        default: prove" in events
    assert re.search(r"      refresh:\n        description: .+\n        type: boolean\n        default: false\n", events + "\n")
    assert tuple(JOB) == MODES
    for mode in MODES:
        assert JOB_HEAD[mode].startswith(f"    if: inputs.mode == '{mode}'\n") and JOB_HEAD[mode].count("if:") == 1


def test_the_one_input_that_takes_a_text_is_used_by_no_line_so_no_company_is_named_in_public() -> None:
    assert re.findall(r"^        type: (\w+)$", HEAD, re.MULTILINE) == ["choice", "string", "boolean"]
    assert '      tickers:\n        description: "Only with read: up to ten tickers' in HEAD and '        type: string\n        default: ""\n' in HEAD
    assert re.findall(r"^run-name: (.+)$", HEAD, re.MULTILINE) == ["companies ${{ inputs.mode }}"]
    # every use of the inputs, each known: the text input, or the whole of the inputs or of the event, stands in none
    assert sorted(set(re.findall(r"\binputs\b[\w.\[\]'\"-]*", WORKFLOW))) == ["inputs", "inputs.mode", "inputs.refresh"]
    assert WORKFLOW.count("inputs:") == 1 and len(re.findall(r"\binputs\b", WORKFLOW)) == 6  # the block, the name, three jobs, the refresh
    assert len(re.findall("tickers", WORKFLOW, re.IGNORECASE)) == 2  # its own name and its description
    assert not any(word in WORKFLOW for word in ("github.event", "GITHUB_EVENT", "toJSON", "fromJSON", "format(", "join("))
    assert WORKFLOW.count("${{") == 10  # the name; each proof's contact line and two of its kept file; the reading's two settings and the refresh


def test_the_code_reads_the_tickers_from_githubs_file_and_from_no_setting() -> None:
    code = (ROOT / "ingest" / "companies" / "job.py").read_text(encoding="utf-8")
    assert 'EVENT = "GITHUB_EVENT_PATH"' in code and "by_hand(os.environ.get(EVENT))" in code
    assert re.findall(r"environ\.get\((.+?)[,)]", code) == ["EVENT", '"INGEST_DATABASE_URL"', '"COMPANIES_REFRESH"'] and "environ[" not in code


def test_one_at_a_time_and_a_time_limit_on_each() -> None:
    assert "\nconcurrency:\n  group: companies\n  cancel-in-progress: false\n" in f"{HEAD}\n" and WORKFLOW.count("concurrency:") == 1
    assert "    timeout-minutes: 10\n" in JOB_HEAD["prove"] and "    timeout-minutes: 30\n" in JOB_HEAD["read"]
    assert "        timeout-minutes: 7 " in ASK  # a slow SEC ends the step, not the job: what came is still kept
    for path in FOLDER.glob("*.yml"):
        if path.name != "companies.yml":  # no other job asks the SEC through this code, or waits in this group
            text = path.read_text(encoding="utf-8")
            assert "ingest.companies" not in text and "group: companies" not in text and sec.VARIABLE not in text, path.name


def test_it_may_only_read_the_repository() -> None:
    assert "\npermissions:\n  contents: read\n\n" in HEAD and WORKFLOW.count("permissions:") == 1
    assert "write" not in WORKFLOW and "id-token" not in WORKFLOW
    for mode in MODES:
        [checkout] = [step for step in STEPS[mode] if "actions/checkout@" in step]
        assert "          persist-credentials: false\n" in checkout


def test_prove_holds_exactly_one_secret_in_the_one_step_that_needs_it() -> None:
    assert re.findall("secret", JOB["prove"], re.IGNORECASE) == ["secret"]  # `secrets.` once, in any spelling
    assert f"        env:\n          {sec.VARIABLE}: ${{{{ secrets.{sec.VARIABLE} }}}}\n        run: " in ASK
    assert JOB["prove"].count("env:") == 1 and "uses:" not in ASK


def test_read_holds_exactly_its_two_secrets_in_the_one_step_that_needs_them() -> None:
    assert re.findall("secret", JOB["read"], re.IGNORECASE) == ["secret"] * 2
    assert (f"        env:\n          {sec.VARIABLE}: ${{{{ secrets.{sec.VARIABLE} }}}}\n          {DATABASE}: ${{{{ secrets.{DATABASE} }}}}\n"
            "          COMPANIES_REFRESH: ${{ inputs.refresh }}\n        run: ") in READ
    assert JOB["read"].count("env:") == 1 and "uses:" not in READ


def test_the_proof_of_the_peers_is_the_proof_with_another_program() -> None:
    """Whatever is held of "prove" below and above holds of it too: its secret, its limits, what it keeps."""
    assert JOB["prove_peers"].replace("prove_peers", "prove") == JOB["prove"]
    assert '-m ingest.companies.prove_peers "$RUNNER_TEMP/companies-proof"' in ASK_PEERS


def test_no_secret_or_token_outside_the_two_steps() -> None:
    assert "secret" not in HEAD.lower() and "env:" not in HEAD
    assert "github.token" not in WORKFLOW and "vars." not in WORKFLOW and "toJSON" not in WORKFLOW and "GH_TOKEN" not in WORKFLOW


def test_prove_has_no_database_and_neither_mode_a_model() -> None:
    assert not any(word in JOB["prove"].lower() for word in ("database", "supabase"))
    assert not any(word in WORKFLOW.lower() for word in ("claude", "anthropic", "oauth"))


def test_every_action_is_pinned_as_in_the_other_workflows() -> None:
    used = {mode: re.findall(r"uses: (\S+)", JOB[mode]) for mode in MODES}
    assert len(used["prove"]) == 3 and used["prove_peers"] == used["prove"] and used["read"] == used["prove"][:2]
    assert all(re.fullmatch(r"actions/[\w-]+@[0-9a-f]{40}", action) for action in used["prove"])
    assert set(used["prove"]) <= set(re.findall(r"uses: (\S+)", without_comments("research.yml")))
    assert "\ncache-mode: none\n" in HEAD and WORKFLOW.count("cache") == 1


@pytest.mark.parametrize("mode", MODES)
def test_no_rerun_and_no_debug_log_before_anything_else(mode: str) -> None:
    first, second = STEPS[mode][0], STEPS[mode][1]
    assert "        if: github.run_attempt != 1\n" in first and first.rstrip().endswith("exit 1")
    assert "        if: runner.debug == '1'\n" in second and second.rstrip().endswith("exit 1")


def test_no_expression_stands_in_a_shell_text_and_no_step_goes_on_after_a_failure() -> None:
    shells = re.findall(r"^(?:      - |        )run: (.*(?:\n {10}.*)*)", WORKFLOW, re.MULTILINE)
    assert len(shells) == len(re.findall(r"\brun\s*:", WORKFLOW)) == 12  # none is written in a way this test does not see
    assert not any("${{" in shell for shell in shells)
    assert "continue-on-error" not in WORKFLOW and "if:" not in ASK and "if:" not in READ


def test_only_the_proofs_folder_is_kept_and_for_seven_days() -> None:
    assert '-m ingest.companies.prove "$RUNNER_TEMP/companies-proof"' in ASK
    assert re.findall(r"^          path: (.+)$", KEEP, re.MULTILINE) == ["${{ runner.temp }}/companies-proof"]
    assert "          retention-days: 7\n" in KEEP and STEPS["prove"][-1] == KEEP and STEPS["prove"][-2] == ASK
    assert "        if: ${{ !cancelled() && steps.ask.outcome != 'skipped' }}\n" in KEEP  # never after a stop in the first steps
    assert "GITHUB_STEP_SUMMARY" not in WORKFLOW and "GITHUB_OUTPUT" not in WORKFLOW


def test_read_ends_with_the_reading_and_keeps_nothing() -> None:
    assert STEPS["read"][-1] == READ and READ.rstrip().endswith("""run: '"$(bash scripts/venv_python.sh)" -m ingest.companies.job'""")
    assert "artifact" not in JOB["read"] and len(STEPS["read"]) == 6


def test_what_the_site_sends_is_what_the_workflow_takes() -> None:
    """PLAN-0017 T9: "Add" starts this file, on main, in the mode "read" and with no other input — above all no ticker: `tickers`, where
    the workflow has it, is for a start by hand. So every input the site leaves out must have a value of its own and be asked of nobody."""
    site = (ROOT / "web" / "lib" / "companies" / "add.ts").read_text(encoding="utf-8")
    assert re.findall(r'^const WORKFLOW = "(.+)";$', site, re.MULTILINE) == ["companies.yml"]
    assert re.findall(r"/dispatches`, (.+)\);$", site, re.MULTILINE) == ['{ ref: "main", inputs: { mode: "read" } }']
    assert site.count("github(token, ") == 1  # there is no second start
    _, *parts = re.split(r"^      (\w+):\n", HEAD.split("    inputs:\n")[1].split("\ncache-mode:")[0] + "\n", flags=re.MULTILINE)
    taken = dict(zip(parts[::2], parts[1::2], strict=True))
    assert "read" in re.findall(r"options: \[(.+)\]", taken.pop("mode"))[0].split(", ")
    nothing = {"tickers": '""', "refresh": "false"}  # what each means when it is not sent: no ticker by hand, no reading again
    assert taken and "required: true" not in HEAD
    for name, text in taken.items():
        assert re.findall(r"^        default: (.+)$", text, re.MULTILINE) == [nothing[name]], name
