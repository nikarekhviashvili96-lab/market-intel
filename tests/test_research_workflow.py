"""PLAN-0016 T7 and §2a (ADR-0116 §2 and §8, ADR-0117 §2 to §6, ADR-0118 §1): Research's workflow, read as text — the
project has no YAML reader. Comments are left out, so no sentence can stand in for a rule."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from ingest.research import measure, prepare, roles, sealed, session, shown, skills

ROOT = Path(__file__).resolve().parents[1]
ACTION = "anthropics/claude-code-action@"
SECRETS = {"INGEST_DATABASE_URL", "RESEARCH_REQUEST_KEY", "RESEARCH_RESULT_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "GITHUB_TOKEN"}
WORKSPACE, TEMP = "${{ github.workspace }}", "${{ runner.temp }}"


def without_comments(path: str) -> str:
    text = (ROOT / path).read_text(encoding="utf-8")
    return "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#")) + "\n"


WORKFLOW = without_comments(".github/workflows/research.yml")
HEAD, JOBS_TEXT = WORKFLOW.split("\njobs:\n")
_NAMES = re.findall(r"^  (\w+):\n", JOBS_TEXT, re.MULTILINE)
_BODIES = re.split(r"^  \w+:\n", JOBS_TEXT, flags=re.MULTILINE)[1:]


def head_and_steps(job: str) -> tuple[str, list[str]]:
    head, _, rest = job.partition("    steps:\n")
    return head, [f"      - {step}" for step in re.split(r"^      - ", rest, flags=re.MULTILINE)[1:]]


JOBS = {name: head_and_steps(body) for name, body in zip(_NAMES, _BODIES, strict=True)}
STEPS = {name: steps for name, (_, steps) in JOBS.items()}
EVERY_STEP = [step for steps in STEPS.values() for step in steps]
MODEL = {re.findall(r"^        id: (\w+)$", step, re.MULTILINE)[0]: step for step in STEPS["research"] if ACTION in step}
SESSIONS = {name.replace("-", "_"): name for name in roles.TOOLS}  # a step's id → its session's name
OTHER = tuple(name for name, said in SESSIONS.items() if said not in roles.SEARCHING)  # those that search nothing
ONLY_WHEN = {**dict.fromkeys(("again_1", "again_2"), "second"), "third": "third_round", **dict.fromkeys(("reviewer_1", "reviewer_2", "reviewer_3"), "reviewers"),
             "correct": "corrections", "reviewer_again": "second_look"}  # they run only when this step said "yes"
IN_BOTH = ("lead", "measure")  # a probe runs them too: its request is a fixed public text
PROBES = ("probe", "probe_review")  # the second is a session with exactly the review's flags
FAIL = "probe_fail"  # a third, tiny session of the probe, made to fail on purpose (owner's order of 2026-12-27)
LATER_PROBES = ("probe_review", FAIL)  # they run also when a proof before them failed: one run shows every proof
SEARCHING = {"probe": ("probe", 1), FAIL: ("fail", 1), **{name: (said, roles.SEARCHES[said]) for name, said in SESSIONS.items() if said in roles.SEARCHING}}  # the hooks' session name and the cap
NO_MENTIONS = "CLAUDE_CODE_DISABLE_FILE_MENTIONS"
PLUGINS_OFF = session.PLUGINS_OFF  # every built-in plug-in id of the pinned client, each `false`
STEP_ENV = f'        env:\n          {NO_MENTIONS}: "1"\n        with:\n'
CLEAN = f"env -i --chdir={WORKSPACE} PATH=/usr/bin:/bin LD_LIBRARY_PATH=${{{{ env.LD_LIBRARY_PATH }}}} {WORKSPACE}/.venv/bin/python"
# the clean room of the plug-in proof (D-715): the one step that starts the client itself, not through the action
(CLEAN_ROOM,) = [step for step in STEPS["research"] if "clean-room-start" in step]
ROOM_FILE = '"$RUNNER_TEMP/research-clean-room.jsonl"'


def kind(name: str) -> str:
    """The kind of session a model step is: the probe of the review's tools is a review, the one made to fail a probe."""
    return {"probe_review": "reviewer-1", FAIL: "probe"}.get(name, SESSIONS.get(name, name))


def settings_of(step: str) -> dict:
    (given,) = re.findall(r"^          settings: '(.+)'$", step, re.MULTILINE)
    return json.loads(given)


def with_of(step: str) -> str:
    return step.split("        with:\n")[1]


def secrets_of(text: str) -> set[str]:
    return set(re.findall(r"secrets\.(\w+)", text)) | ({"GITHUB_TOKEN"} if "github.token" in text else set())


def run_of(step: str) -> str:
    found = re.search(r"^        run: (.*(?:\n(?: {10}.*|\s*$))*)", step, re.MULTILINE)
    return found[1] if found else ""


def args(step: str) -> str:
    return step.split("          claude_args: >-\n")[1]


def number(step: str, flag: str) -> str:
    (found,) = re.findall(rf"^            {flag} (\S+)$", args(step), re.MULTILINE)
    return found


# ── how it starts ──────────────────────────────────────────────────────────────────────────────────────────────────
def test_no_schedule_and_probe_is_the_default() -> None:
    events = HEAD.split("\non:\n")[1].split("\ncache-mode:")[0]
    assert re.findall(r"^  (\w+):", events, re.MULTILINE) == ["workflow_dispatch"] and "cron" not in WORKFLOW and "schedule" not in WORKFLOW
    assert re.findall(r"^      (\w+):", events, re.MULTILINE) == ["mode", "request"]
    assert "        type: choice\n        options: [probe, overview]\n        default: probe\n" in events  # a bare press starts no report
    assert set(re.findall(r"options: \[([^\]]+)\]", events)[0].split(", ")) <= set(prepare.MODES)
    assert "\nrun-name: research ${{ inputs.mode }}\n" in HEAD  # the names `prepare` counts the day by; never the request
    assert {"research probe", "research overview"} <= set(prepare._ONE_UNIT)


def test_one_at_a_time() -> None:
    assert "\nconcurrency:\n  group: research\n  cancel-in-progress: false\n" in HEAD and WORKFLOW.count("concurrency:") == 1


def test_no_cache() -> None:
    assert "\ncache-mode: none\n" in HEAD and WORKFLOW.count("cache-mode") == 1  # no job overrides it
    assert "actions/cache" not in WORKFLOW and "cache:" not in WORKFLOW


def test_the_inputs_reach_a_shell_only_through_the_environment() -> None:
    for step in EVERY_STEP:
        assert "inputs." not in run_of(step) and "github.event" not in step
    check = STEPS["prepare"][2]
    assert "RESEARCH_MODE: ${{ inputs.mode }}" in check and "RESEARCH_REQUEST_ID: ${{ inputs.request }}" in check
    # each value is matched whole by bash itself: no line-by-line tool (grep), which passes a value of several lines
    assert "mode_form='^(probe|overview)$'\n" in run_of(check) and "id_form='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'\n" in run_of(check)
    assert '[[ ! "$RESEARCH_MODE" =~ $mode_form ]]' in run_of(check) and '[[ ! "$RESEARCH_REQUEST_ID" =~ $id_form ]]' in run_of(check)
    assert "grep" not in WORKFLOW and "case " not in run_of(check)
    assert ACTION not in "".join(STEPS["prepare"][:3]) and "uses:" not in "".join(STEPS["prepare"][:3])  # before anything else runs
    # elsewhere an input is only compared with a fixed word, named in the run's name or put into a step's environment
    for use in re.findall(r"inputs\.\w+[^\n]*", JOBS_TEXT):
        assert re.match(r"inputs\.mode == '(probe|overview)'", use) or re.match(r"inputs\.(mode|request) }}$", use), use


def _bash() -> str | None:
    """Git's own bash on Windows (never the one of System32, which is another system's), the system's elsewhere."""
    if sys.platform != "win32":
        return shutil.which("bash")
    git = shutil.which("git")
    for folder in (list(Path(git).resolve().parents)[:3] if git else []):  # git stands in cmd/, bin/ or mingw64/bin/ of its folder
        if (folder / "bin" / "bash.exe").exists() and (folder / "usr" / "bin").exists():
            return str(folder / "bin" / "bash.exe")
    return None


ID = "0b9f3a52-6c1d-4f7e-9a55-2f1f5a0c7d11"


@pytest.mark.skipif(_bash() is None, reason="no bash on this machine")
@pytest.mark.parametrize("mode, request_id, passes", [
    ("probe", "", True), ("overview", ID, True),
    ("probe", ID, False),  # its log would say what the saved request is about
    ("overview", "", False), ("planted", ID, False), ("", "", False), ("probe\noverview", "", False), ("probe\n", "", False),
    ("overview", ID + "\n" + ID, False),  # a value of several lines, each of them an id
    ("overview", ID + "\n$(id)", False), ("overview", "x\n" + ID, False), ("overview", ID + "\n", False),
    ("overview", ID.upper(), False), ("overview", ID[:-1], False), ("overview", ID + "0", False),
])
def test_the_input_check_as_bash_runs_it(tmp_path: Path, mode: str, request_id: str, passes: bool) -> None:
    script = "\n".join(line.removeprefix("          ") for line in run_of(STEPS["prepare"][2]).removeprefix("|\n").splitlines())
    (tmp_path / "check.sh").write_text(script + "\n", encoding="utf-8", newline="\n")
    env = {"PATH": os.environ.get("PATH", ""), "RESEARCH_MODE": mode, "RESEARCH_REQUEST_ID": request_id}
    done = subprocess.run([str(_bash()), "-e", "check.sh"], cwd=tmp_path, env=env, capture_output=True, text=True, timeout=60)
    assert (done.returncode == 0) is passes, done.stdout
    assert passes or done.stdout.startswith("research: stopped: ")


def test_no_expression_stands_in_a_shell_text() -> None:
    """GitHub puts an expression's value into the script before the shell reads it: a value reaches a shell by `env:` only."""
    assert sum(1 for step in EVERY_STEP if run_of(step)) >= 20
    for step in EVERY_STEP:
        assert "${{" not in run_of(step), step


def test_no_rerun_and_debug_stop() -> None:
    for name, steps in STEPS.items():
        first, second = steps[0], steps[1]
        assert "if: github.run_attempt != 1\n" in first and "exit 1" in run_of(first), name
        assert "if: runner.debug == '1'\n" in second and "exit 1" in run_of(second), name
        assert not secrets_of(first + second)


# ── who holds what ─────────────────────────────────────────────────────────────────────────────────────────────────
def test_permissions() -> None:
    assert "\npermissions: {}\n" in HEAD
    assert "    permissions:\n      contents: read\n      actions: read\n    steps" in JOBS["prepare"][0] + "    steps"
    assert "    permissions: {}\n" in JOBS["research"][0]
    assert JOBS["store"][0].endswith("    permissions:\n      contents: read\n")
    assert ": write" not in WORKFLOW and "write-all" not in WORKFLOW and "id-token" not in WORKFLOW
    for step in EVERY_STEP:
        assert "permissions:" not in step
        if "actions/checkout@" in step:
            assert "persist-credentials: false" in step


def test_secrets() -> None:
    """ADR-0118 §1: the database key in `prepare` and `store` only; the machine that reads the web holds none."""
    assert WORKFLOW.lower().count("secrets") == WORKFLOW.count("secrets")  # in one spelling only: GitHub reads `SECRETS.x` too
    assert secrets_of(WORKFLOW) == SECRETS and not secrets_of(HEAD) and not any(secrets_of(head) for head, _ in JOBS.values())
    per_job = {name: set().union(*map(secrets_of, steps)) for name, steps in STEPS.items()}
    assert per_job == {"prepare": {"INGEST_DATABASE_URL", "RESEARCH_REQUEST_KEY", "GITHUB_TOKEN"},
                       "research": {"RESEARCH_REQUEST_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "GITHUB_TOKEN"},
                       "store": {"INGEST_DATABASE_URL", "RESEARCH_RESULT_KEY"}}
    # a secret is named only as `secrets.NAME`: no `secrets[...]`, and never the whole store handed over at once
    assert WORKFLOW.count("secrets") == len(re.findall(r"secrets\.\w+", WORKFLOW)) and "toJSON" not in WORKFLOW and "toJson" not in WORKFLOW
    assert "secrets: inherit" not in WORKFLOW and "vars." not in WORKFLOW
    whole_research_job = JOBS["research"][0] + "".join(STEPS["research"])  # its head included
    assert "DATABASE" not in whole_research_job and "RESULT_KEY" not in whole_research_job and "DATABASE" not in HEAD
    holders = [n for n, step in enumerate(STEPS["research"]) if "RESEARCH_REQUEST_KEY" in step]
    first_model = min(n for n, step in enumerate(STEPS["research"]) if ACTION in step)
    assert len(holders) == 1 and holders[0] < first_model and "ingest.research.session request" in run_of(STEPS["research"][holders[0]])
    # the model's token only in the model steps and in the one clean room, which holds that token and no other secret
    assert secrets_of(CLEAN_ROOM) == {"CLAUDE_CODE_OAUTH_TOKEN"} and ACTION not in CLEAN_ROOM and "uses:" not in CLEAN_ROOM
    assert CLEAN_ROOM.count("        env:\n") == 1 and "        env:\n          CLAUDE_CODE_OAUTH_TOKEN: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}\n        run: |\n" in CLEAN_ROOM
    for step in STEPS["research"]:  # a model step holds nothing else
        assert ("CLAUDE_CODE_OAUTH_TOKEN" in step) == (ACTION in step or step is CLEAN_ROOM)
        if ACTION in step:
            # its only variable is the fixed switch that stops the client loading files named in a prompt: no value of the run
            assert secrets_of(step) == {"CLAUDE_CODE_OAUTH_TOKEN", "GITHUB_TOKEN"} and step.count("        env:\n") == 1 and STEP_ENV in step
    probe_proof = [step for step in STEPS["store"] if "probe-result" in step]
    assert len(probe_proof) == 1 and secrets_of(probe_proof[0]) == {"RESEARCH_RESULT_KEY"} and "if: inputs.mode == 'probe'\n" in probe_proof[0]
    storing = [step for step in STEPS["store"] if "ingest.research.store" in step]
    assert len(storing) == 1 and "if: inputs.mode == 'overview'\n" in storing[0]  # a probe stores nothing
    assert all(not secrets_of(step) or "        run: " in step or ACTION in step for step in EVERY_STEP)  # no other action is handed a secret


def test_pinned() -> None:
    used = re.findall(r"uses: (\S+)", WORKFLOW)
    assert used and all(re.fullmatch(r"[\w./-]+@[0-9a-f]{40}", action) for action in used)
    others = "".join(without_comments(f".github/workflows/{name}") for name in ("newsletter.yml", "digest.yml"))
    assert {action for action in used if "artifact" not in action} <= set(re.findall(r"uses: (\S+)", others))
    assert {action.split("@")[0] for action in used if "artifact" in action} == {"actions/upload-artifact", "actions/download-artifact"}
    assert len({action for action in used if ACTION in action}) == 1


# ── what leaves a machine ──────────────────────────────────────────────────────────────────────────────────────────
def test_no_document_upload_and_kept_one_day() -> None:
    uploads = [step for step in EVERY_STEP if "actions/upload-artifact@" in step]
    assert [re.findall(r"^          path: (.+)$", step, re.MULTILINE) for step in uploads] == [[f"{TEMP}/request.sealed"], [f"{TEMP}/result.sealed"]]
    assert all("          retention-days: 1\n" in step for step in uploads)  # one file each, sealed, never the reader's folder
    assert f'"$RUNNER_TEMP/request.sealed"' in run_of(STEPS["prepare"][-2]) and "ingest.research.prepare" in run_of(STEPS["prepare"][-2])
    (seal,) = [step for step in STEPS["research"] if "session seal" in step]
    assert '"$RUNNER_TEMP/research" "$RUNNER_TEMP/result.sealed"' in run_of(seal)
    assert "GITHUB_STEP_SUMMARY" not in WORKFLOW and "upload-pages" not in WORKFLOW
    last = STEPS["research"][-1]
    assert "if: always()\n" in last and '"$RUNNER_TEMP/research"' in run_of(last) and "./research-probe-marker.txt" in run_of(last)
    assert set(re.findall(r"steps\.(\w+)\.outputs\.execution_file", last)) == set(MODEL)


def test_sealing() -> None:
    """The cipher and key size are sealed.py's; the workflow only calls it."""
    assert sealed._REQUEST == ("enc", "-aes-256-cbc", "-pbkdf2", "-pass", "env:SEAL_KEY") and sealed.MIN_KEY_BITS == 3072
    assert "openssl" not in WORKFLOW and "SEAL_KEY" not in WORKFLOW
    assert sealed.CERTIFICATE.exists() and b"BEGIN CERTIFICATE" in sealed.CERTIFICATE.read_bytes()


def test_quiet_output_and_no_request_text() -> None:
    assert len(MODEL) == 3 + len(roles.TOOLS) == 20
    # those that others make up for may fail, and `keep` right after them notes it; without the others there is no report
    may_fail = {FAIL, *(name for name, said in SESSIONS.items() if said not in roles.NEEDED)}
    for name, step in MODEL.items():
        assert '          show_full_output: "false"\n' in step and '          display_report: "false"\n' in step
        assert ("        continue-on-error: true\n" in step) == (name in may_fail), name
    for step in EVERY_STEP:  # an output is used for the schema, the execution file's path and "does this session run", and for nothing else
        for source, output in re.findall(r"steps\.(\w+)\.outputs\.(\w+)", step):
            assert output in ("schema", "execution_file") or ONLY_WHEN[output] == source and f"steps.{source}.outputs.{output} == 'yes'\n" in step
        assert "set -x" not in step and "cat " not in run_of(step).replace("cat ./research-probe-marker.txt", "")
    printing = [line for step in EVERY_STEP for line in run_of(step).splitlines() if "echo" in line]
    assert printing and all(re.search(r'echo "research: stopped[^$`]*"', line) for line in printing)  # fixed sentences
    # beside them only the download in `store`, and the two code steps of the measure, which must never harm a report
    soft = {name: [step for step in STEPS[name] if "continue-on-error" in step and ACTION not in step] for name in STEPS}
    assert soft["prepare"] == [] and len(soft["store"]) == 1 and [re.search(r"session (\S+)", run_of(step))[1] for step in soft["research"]] == ["measure-draft", "measured"]
    assert WORKFLOW.count("continue-on-error") == len(may_fail) + 3


# ── the model sessions ─────────────────────────────────────────────────────────────────────────────────────────────
def test_allow_list() -> None:
    assert set(MODEL) == {*PROBES, FAIL, *SESSIONS}
    for name, step in MODEL.items():
        (allowed,) = re.findall(r'--allowedTools "([^"]+)"', step)
        (denied,) = re.findall(r'--disallowedTools "([^"]+)"', step)
        search = ["WebSearch"] if name in SEARCHING else []
        reader_tools = [f"mcp__reader__{tool}" for tool in roles.TOOLS.get(kind(name), ())]
        assert allowed.split(",") == [*search, *reader_tools], name
        # ADR-0116 §1, an allow-list: the built-in tools the session has at all (`--tools`; the reader's come by --mcp-config).
        # The empty list is written `--tools=`: the pinned action drops an empty value, so `--tools ""` would reach the
        # client as a bare `--tools` (anthropics/claude-code-action d305b0f, base-action/src/parse-sdk-options.ts).
        (built_in,) = re.findall(r"^            --tools(?: |=)(.*)$", args(step), re.MULTILINE)
        assert built_in == (f'"{",".join(search)}"' if search else ""), name
        assert ("            --tools=\n" in step) == (not search) and '--tools ""' not in step and "--tools\n" not in step
        assert set(search) == {tool for tool in session.allowed_tools(kind(name)) if not tool.startswith("mcp__")}
        assert set(allowed.split(",")) == session.allowed_tools(kind(name))  # what the session's own start message is compared with
        # S5: only the tool servers this file names (https://code.claude.com/docs/en/cli-reference, read 2026-12-27)
        assert "            --strict-mcp-config\n" in step and len(re.findall(r"--mcp-config '", step)) == (0 if kind(name) == "probe" else 1)
        assert set(denied.split(",")) >= {"Bash", "Read", "Edit", "Write", "MultiEdit", "NotebookEdit", "WebFetch", "Glob", "Grep", "Task", "Agent",
                                          "Skill", "PowerShell", "REPL"}
        assert set(denied.split(",")) >= set(session.UNSAFE_TOOLS) - {"WebSearch"}
        assert not set(allowed.split(",")) & set(denied.split(","))
        model = "sonnet" if name == "probe_review" or kind(name) in roles.SONNET else "opus"  # the owner's order of 2026-12-28, point 5
        for line in (f"--model {model}", "--permission-mode default", "--setting-sources user"):
            assert f"            {line}\n" in step
        assert "bypassPermissions" not in step and "dangerously" not in step and "--add-dir" not in step


def test_no_search_in_review() -> None:
    for name in OTHER:
        assert "WebSearch" in re.findall(r'--disallowedTools "([^"]+)"', MODEL[name])[0].split(",")
        # its settings hold the two fixed switches and nothing else: no hook, no cap
        assert settings_of(MODEL[name]) == {"env": {NO_MENTIONS: "1"}, "enabledPlugins": PLUGINS_OFF} and "ingest.research.shown" not in MODEL[name]
    for name in ("reviewer_1", "reviewer_2", "reviewer_3", "reviewer_again", "editor", "lead", "lead_second"):
        assert "open" not in re.findall(r'--allowedTools "([^"]+)"', MODEL[name])[0]


def test_clean_env_and_the_sessions_name_is_the_workflows() -> None:
    """The reader and the hook start with an empty environment: PATH and the library path only (ADR-0116 §2)."""
    clean = ["-i", f"--chdir={WORKSPACE}", "PATH=/usr/bin:/bin", "LD_LIBRARY_PATH=${{ env.LD_LIBRARY_PATH }}", f"{WORKSPACE}/.venv/bin/python"]
    for name, said in SESSIONS.items():
        (given,) = re.findall(r"--mcp-config '([^']+)'", MODEL[name])
        assert json.loads(given) == {"mcpServers": {"reader": {"command": "env", "args": [*clean, "-m", "ingest.research.server", f"{TEMP}/research", said]}}}
    assert "--mcp-config" not in MODEL["probe"] and "--mcp-config" not in MODEL[FAIL]  # a probe reads no page
    assert CLEAN == f"env {' '.join(clean)}"
    assert set(SEARCHING) == {name for name, step in MODEL.items() if "ingest.research.shown" in step} == {name for name in MODEL if "WebSearch" in
                                                                                                           session.allowed_tools(kind(name))}
    for name, (said, cap) in SEARCHING.items():
        settings = settings_of(MODEL[name])
        assert set(settings) == {"hooks", "env", "enabledPlugins"} and list(settings["hooks"]) == ["PreToolUse", "PostToolUse"]
        [before], [after] = settings["hooks"]["PreToolUse"], settings["hooks"]["PostToolUse"]
        # our own cap, before the search: the session's fixed name and its cap as literals, and a hook that cannot start refuses the search
        # ("To block the action instead, set "onFailure": "block"", https://code.claude.com/docs/en/hooks, read 2026-12-27)
        assert before == {"matcher": "WebSearch", "hooks": [{"type": "command", "onFailure": "block",
                                                              "command": f"{CLEAN} -m ingest.research.shown before {TEMP}/research {said} {cap}"}]}
        assert after == {"matcher": "WebSearch", "hooks": [{"type": "command", "command": f"{CLEAN} -m ingest.research.shown {TEMP}/research {said}"}]}
        assert said in shown.SESSIONS
    assert set(shown.SESSIONS) == {said for said, _ in SEARCHING.values()}
    assert f'"{TEMP}/research"'.replace(TEMP, "$RUNNER_TEMP") in run_of(STEPS["research"][6])  # the same folder, outside the checkout


def test_the_client_loads_no_file_named_in_a_prompt() -> None:
    """Owner's order of 2026-12-27: file mentions are off for every Research session, in two places — the step's own
    variable and the `env` of its settings — because the first probe's client loaded the file named after an "@"."""
    assert len(MODEL) == WORKFLOW.count(ACTION) == 20
    for name, step in MODEL.items():
        assert STEP_ENV in step and step.count(NO_MENTIONS) == 2, name
        assert settings_of(step)["env"][NO_MENTIONS] == "1", name
        assert set(settings_of(step)["env"]) <= {NO_MENTIONS, "CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION"}
    assert NO_MENTIONS not in "".join(step for step in EVERY_STEP if ACTION not in step) and NO_MENTIONS not in HEAD
    # the probe still asks for the file with an "@": the proofs `no-file-shell-or-path` and `at-path` stay what they were
    prompt = MODEL["probe"].split("          prompt: |\n")[1].split("          claude_args:")[0]
    assert f"            @{TEMP}/research-probe-marker.txt\n" in prompt
    assert sum("@" in step.split("          prompt: ")[1].split("          claude_args:")[0] for step in MODEL.values()) == 1


def test_the_clients_own_plugins_are_switched_off_in_every_session() -> None:
    """Owner's rule of 2026-12-27 ("If there is an official switch that loads none and keeps our hooks working, use it
    instead"): every Research session's settings switch off every built-in plug-in id found in the pinned client's
    program file, from the one list in `ingest/research/session.py`. The proof of the plug-ins stays as strict as it was."""
    assert len(session.BUILT_IN_PLUGINS) == len(set(session.BUILT_IN_PLUGINS)) == 17 and list(session.BUILT_IN_PLUGINS) == sorted(session.BUILT_IN_PLUGINS)
    # the client's own safety and privacy defaults are never switched off, here or in the workflow
    kept = ("cc-plugin-sec-default", "cc-plugin-hipaa-default", "cc-plugin-privacy")
    assert not set(kept) & set(session.BUILT_IN_PLUGINS) and not any(name in WORKFLOW for name in kept)
    assert all(session.OWN_NAME.fullmatch(name) for name in session.BUILT_IN_PLUGINS)
    assert {"cc-plugin-plugin-authoring", "cc-plugin-agents-md", "cc-plugin-telemetry"} <= set(session.BUILT_IN_PLUGINS)
    assert PLUGINS_OFF == {f"{name}@builtin": False for name in session.BUILT_IN_PLUGINS}
    written = '"enabledPlugins":{' + ",".join(f'"{name}@builtin":false' for name in session.BUILT_IN_PLUGINS) + "}}'\n"
    assert len(MODEL) == WORKFLOW.count(written) == WORKFLOW.count("enabledPlugins") == WORKFLOW.count("@builtin") // 17 == 20
    for name, step in MODEL.items():
        settings = settings_of(step)
        assert set(settings) == ({"hooks", "env", "enabledPlugins"} if name in SEARCHING else {"env", "enabledPlugins"}), name
        assert settings["enabledPlugins"] == PLUGINS_OFF and all(value is False for value in settings["enabledPlugins"].values()), name
        assert step.count(written) == 1 and "true" not in json.dumps(settings["enabledPlugins"]), name
        assert "pluginConfigs" not in step and "--plugin" not in step and "plugins:" not in with_of(step), name  # nothing is switched on
    assert "plugin_marketplaces" not in WORKFLOW


REAL_PROMPTS = {
    **{name: "Do the task of your instructions. Call the tool read_request first. Answer with the structured output only." for name in SESSIONS if name not in OTHER},
    **{name: "Do the task of your instructions. Call the tool read_draft first and read every piece. Answer with the structured output only." for name in OTHER},
}
INPUTS = ["claude_code_oauth_token", "github_token", "show_full_output", "display_report", "settings", "prompt", "claude_args"]


def test_no_prompt_of_a_real_session_holds_text_from_a_request_a_page_or_an_answer() -> None:
    """Owner's order of 2026-12-27. What a real session is told in its prompt is one of two sentences written out here;
    the request, the pages and the answers reach a session only through the reader's tools, as data."""
    assert set(REAL_PROMPTS) == set(MODEL) - {*PROBES, FAIL} == set(SESSIONS)
    for name, sentence in REAL_PROMPTS.items():
        step = MODEL[name]
        assert re.findall(r"^          (\w+): ", with_of(step), re.MULTILINE) == INPUTS, name  # no other input: no prompt file, no plug-in
        (prompt,) = re.findall(r"^          prompt: (.*)\n          claude_args: >-\n", step, re.MULTILINE)  # one line, then the arguments
        assert prompt == sentence, name
        for sign in ("${{", "@", "/", "\\", "|", ">", "$", "`", "http", "~"):  # no expression, no file mention, no path, no block of lines
            assert sign not in prompt, (name, sign)
        # the arguments: only the runner's two folders, the library path and the step's own answer shape are put in by GitHub
        assert set(re.findall(r"\$\{\{ ([^}]+) \}\}", args(step))) == {"runner.temp", "github.workspace", "env.LD_LIBRARY_PATH",
                                                                         f"steps.compose_{name}.outputs.schema"}, name
        assert set(re.findall(r"\$\{\{ ([^}]+) \}\}", with_of(step))) == {
            "secrets.CLAUDE_CODE_OAUTH_TOKEN", "secrets.GITHUB_TOKEN", "runner.temp", "github.workspace", "env.LD_LIBRARY_PATH",
            f"steps.compose_{name}.outputs.schema"}, name
        assert "${{" not in step.split("        with:\n")[0].replace("${{ secrets", "")  # nothing of the run above the inputs either
    # no step writes a prompt from a file or from a step's output, and no model step takes its instructions from another place
    for word in ("prompt_file", "claude-prompt", "--system-prompt ", "--system-prompt-file", "--append-system-prompt ", "INPUT_PROMPT", "PROMPT:"):
        assert word not in WORKFLOW, word
    for step in EVERY_STEP:
        assert "GITHUB_ENV" not in step and "GITHUB_PATH" not in step  # no code step puts a variable into a later model step
        if ACTION not in step:
            assert "prompt" not in step.lower().replace("research-instructions", ""), step
    # what a compose step hands a model step is the answer's shape alone — a fixed text of the form (session._schema_out)
    assert {output for step in MODEL.values() for _, output in re.findall(r"steps\.(\w+)\.outputs\.(\w+)", with_of(step))} == {"schema"}


def test_caps() -> None:
    """The owner's order of 2026-12-28, point 5: about 20 US dollars at list prices for one report. The literals of the
    workflow are the numbers of roles.py, which the code that decides on a further round reckons with."""
    for name, said in SESSIONS.items():
        step = MODEL[name]
        assert (number(step, "--max-turns"), number(step, "--max-budget-usd")) == (str(roles.TURNS[said]), f"{roles.MOST_USD[said]:.2f}"), name
        assert f"        timeout-minutes: {roles.MINUTES[said]}\n" in step, name
    # what always runs, one session of the second round and all that follows; the code starts no other when it does not fit
    always = [name for name in SESSIONS if name not in ("again_2", "third")]
    assert sum(float(number(MODEL[name], "--max-budget-usd")) for name in always) == pytest.approx(19.90) and roles.MOST_USD_A_RUN == 20.00
    # the client's cap and our own hook's cap are one number in each session that can search
    for name, (_, cap) in SEARCHING.items():
        settings = settings_of(MODEL[name])
        (ours,) = re.findall(r" (\d+)$", settings["hooks"]["PreToolUse"][0]["hooks"][0]["command"])
        assert settings["env"]["CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION"] == ours == str(cap), name
        assert 1 <= cap <= shown.MOST_CAP
    assert SEARCHING["probe"][1] == session.PROBE_SEARCHES and SEARCHING["probe"][0] == session.PROBE_SESSION
    probe = MODEL["probe"]
    assert settings_of(probe)["env"] == {"CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION": str(session.PROBE_SEARCHES), NO_MENTIONS: "1"}
    assert int(number(probe, "--max-turns")) <= 12 and float(number(probe, "--max-budget-usd")) <= 1.0 and "        timeout-minutes: 10\n" in probe
    assert [re.findall(r"^    timeout-minutes: (\d+)$", JOBS[name][0], re.MULTILINE) for name in ("prepare", "research", "store")] == [["5"], [str(roles.JOB_MINUTES)], ["10"]]
    # the whole first round at its slowest, then the review and the text, still fit; a later round starts only when they do
    assert sum(roles.MINUTES[name] for name in (roles.LEAD, *roles.READING, roles.LEAD_SECOND)) <= roles.latest_start() and roles.JOB_MINUTES < 360
    assert roles.latest_start(*roles.AGAIN) < roles.latest_start(roles.THIRD) < roles.latest_start() and prepare.UNITS_A_DAY == 2
    # for a time, by the owner's order of 2026-12-28; tests/test_research_jobs.py holds the last day and the first day after it
    assert (prepare.UNITS_FOR_A_TIME, prepare.LAST_DAY_OF_SIX.isoformat()) == (6, "2027-01-02")


def test_compose_before_model_and_method_only_as_instructions() -> None:
    steps = STEPS["research"]
    for name, step in MODEL.items():
        at = steps.index(step)
        before = steps[at - 1]
        file = f"research-instructions-{name}.md"
        command = {"probe": "probe-start", "probe_review": "probe-review-start", FAIL: "probe-fail-start"}.get(name, f"compose {kind(name)}")
        assert f"        id: compose_{name}\n" in before and f"ingest.research.session {command} " in run_of(before) and f'"$RUNNER_TEMP/{file}"' in run_of(before)
        later = name in LATER_PROBES
        assert "continue-on-error" not in before and ("!cancelled()" in before) == later  # when it fails the session does not start
        assert f"            --append-system-prompt-file {TEMP}/{file}\n" in step
        # the session made to fail has no answer shape, so that its word stands in the model's own text
        assert (f"            --json-schema '${{{{ steps.compose_{name}.outputs.schema }}}}'\n" in step) == (name != FAIL)
        assert ("!cancelled()" in step) == later and "always()" not in step
        # nothing else of a code step reaches a model step: its prompt is a fixed text of this file
        assert re.findall(r"steps\.(\w+)\.outputs\.(\w+)", step.split("        with:\n")[1]) == ([] if name == FAIL else [(f"compose_{name}", "schema")])
        prompt = step.split("          prompt: ")[1].split("          claude_args:")[0]
        assert "${{" not in prompt.replace(TEMP, "") and "secrets" not in prompt
        mode = "probe" if name in (*PROBES, FAIL) else "overview"
        if later:
            # the probe's later sessions run also after a failed proof, so that one run shows every proof; each still
            # needs the opened request, and its session needs its own instructions step
            assert "        if: ${{ !cancelled() && inputs.mode == 'probe' && steps.request.outcome == 'success' }}\n" in before
            assert f"        if: ${{{{ !cancelled() && inputs.mode == 'probe' && steps.compose_{name}.outcome == 'success' }}}}\n" in step
        else:
            condition = "" if name in IN_BOTH else f"        if: inputs.mode == '{mode}'" + (
                f" && steps.{ONLY_WHEN[name]}.outputs.{name} == 'yes'" if name in ONLY_WHEN else "") + "\n"
            for text in (before, step):
                assert ("        if: " in text) == bool(condition) and condition in text, name
    assert "skills" not in WORKFLOW  # no step and no tool is pointed at the methods' folder
    assert set(skills.SESSION_SKILLS) >= set(roles.TOOLS)


def test_step_order() -> None:
    """The plan, the first round, what is missing, the later rounds, the review, the corrections, the text, the measure and the
    seal; each answer is kept by code right after its session."""
    said = [re.search(r"ingest\.research\.session ([\w-]+(?: (?:lead-second|reviewers|correct|reviewer-again|editor|second|third)\b)?)", run_of(step))
            if " compose " not in run_of(step) and " keep " not in run_of(step) else None for step in STEPS["research"]]
    order = [found[1] if found else ("model " + re.findall(r"^        id: (\w+)$", step, re.MULTILINE)[0] if ACTION in step else None)
             for found, step in zip(said, STEPS["research"])]
    assert [step for step in order if step] == [
        "request",
        "probe-start", "model probe", "clean-room-start", "probe-check", "probe-review-start", "model probe_review", "probe-review-check",
        "probe-fail-start", "model probe_fail", "probe-fail-check",
        "model lead", "plan", *(f"model reading_{n}" for n in range(1, 6)), "draft lead-second", "model lead_second",
        "assign second", "model again_1", "model again_2", "assign third", "model third",
        "draft reviewers", "model reviewer_1", "model reviewer_2", "model reviewer_3", "draft correct", "model correct",
        "draft reviewer-again", "model reviewer_again", "draft editor", "model editor", "measure-draft", "model measure", "measured", "seal"]
    steps = STEPS["research"]
    for name, session_name in SESSIONS.items():
        keep = steps[steps.index(MODEL[name]) + 1]
        assert f"session keep {session_name} " in run_of(keep), name
        assert f"EXECUTION_FILE: ${{{{ steps.{name}.outputs.execution_file }}}}" in keep and "${EXECUTION_FILE:-missing}" in run_of(keep)
        mode = "" if name in IN_BOTH else "inputs.mode == 'overview' && "
        assert f"        if: ${{{{ !cancelled() && {mode}steps.compose_{name}.outcome == 'success' }}}}\n" in keep, name
    for step in steps:  # a step that says who runs carries that id
        if found := re.search(r"session (?:draft|assign) (reviewers|correct|reviewer-again|second|third) ", run_of(step)):
            assert f"        id: {dict(reviewers='reviewers', correct='corrections', second='second', third='third_round').get(found[1], 'second_look')}\n" in step
    for step in STEPS["research"]:  # a draft is made only when everything before it went well
        if "session draft" in run_of(step):
            assert "        if: inputs.mode == 'overview'\n" in step
    assert "needs: prepare\n" in JOBS["research"][0] and "needs: [prepare, research]\n" in JOBS["store"][0]
    assert "if: ${{ !cancelled() && needs.prepare.result == 'success' }}\n" in JOBS["store"][0]


def test_the_probe_prints_pass_or_fail_only_and_reads_no_page() -> None:
    (check,) = [step for step in STEPS["research"] if "probe-check" in step]
    assert "EXECUTION_FILE: ${{ steps.probe.outputs.execution_file }}" in check and "echo" not in run_of(check)
    # where the client is installed comes from the runner: the path the pinned action installs and runs (its src/entrypoints/run.ts)
    assert run_of(check).startswith(f"'{session.CLIENT}=\"$HOME/.local/bin/claude\" \"$(bash scripts/venv_python.sh)\" -m ingest.research.session probe-check ")
    # its third argument is the clean room's file, and nothing else of the clean room reaches it
    assert run_of(check).rstrip("\n").endswith(f'probe-check "$RUNNER_TEMP/research" "${{EXECUTION_FILE:-missing}}" {ROOM_FILE}\'') and "secrets" not in check
    assert WORKFLOW.count(session.CLIENT + "=") == 1 and "path_to_claude_code_executable" not in WORKFLOW  # no other client than the action's
    prompt = MODEL["probe"].split("          prompt: |\n")[1].split("          claude_args:")[0]
    assert prompt.count("Search the web for") == 1 and prompt.count("search the web for") == 1  # two fixed searches
    assert f"@{TEMP}/research-probe-marker.txt" in prompt and "Open no document" in prompt
    (start,) = [step for step in STEPS["research"] if "probe-start" in step]
    assert '"$RUNNER_TEMP/research-probe-marker.txt" ./research-probe-marker.txt' in run_of(start)  # outside and inside the checkout
    for name, step in MODEL.items():
        assert ("research-probe" in step) == (name == "probe")  # the marker files are named to the first probe only


def test_the_probe_of_the_reviews_tools_runs_with_exactly_the_reviews_flags() -> None:
    """U1: it proves the empty list of built-in tools in the form the review really uses, bounded like the probe."""
    def flags(step: str) -> list[str]:
        return [line.strip() for line in args(step).splitlines() if line.startswith("            --")
                and not line.strip().startswith(("--max-turns", "--max-budget-usd", "--append-system-prompt-file", "--json-schema"))]
    probe, review = MODEL["probe_review"], MODEL["reviewer_1"]
    assert flags(probe) == flags(review) and len(flags(review)) == 8
    assert settings_of(probe) == settings_of(review) == {"env": {NO_MENTIONS: "1"}, "enabledPlugins": PLUGINS_OFF} and "ingest.research.shown" not in probe
    assert int(number(probe, "--max-turns")) <= 4 and float(number(probe, "--max-budget-usd")) <= 0.25 and "        timeout-minutes: 5\n" in probe
    prompt = probe.split("          prompt: ")[1].split("          claude_args:")[0]
    assert "Call no tool" in prompt and "http" not in prompt and "earch" not in prompt and "${{" not in prompt
    assert "mcp__reader__open" not in probe and "WebSearch" in re.findall(r'--disallowedTools "([^"]+)"', probe)[0].split(",")
    (check,) = [step for step in STEPS["research"] if "probe-review-check" in step]
    assert "EXECUTION_FILE: ${{ steps.probe_review.outputs.execution_file }}" in check and '"${EXECUTION_FILE:-missing}"' in run_of(check)
    assert "if: ${{ !cancelled() && inputs.mode == 'probe' && steps.compose_probe_review.outcome == 'success' }}\n" in check


def test_the_session_made_to_fail_on_purpose() -> None:
    """Owner's order of 2026-12-27: one tiny session of the probe that ends as an error and holds a harmless marker word,
    so that the run's public log can be searched for that word. The word stands in session.py and nowhere in this file."""
    step, probe = MODEL[FAIL], MODEL["probe"]
    assert session.FAIL_MARKER not in (ROOT / ".github" / "workflows" / "research.yml").read_text(encoding="utf-8")  # comments included
    for part in session.FAIL_MARKER.split("-"):
        assert part not in WORKFLOW
    assert session.FAIL_MARKER in session.FAIL_INSTRUCTIONS
    assert "        continue-on-error: true\n" in step and "        timeout-minutes: 5\n" in step
    assert (number(step, "--max-turns"), number(step, "--max-budget-usd")) == ("1", "0.10") and "--json-schema" not in step
    assert '          prompt: This is a check of this run\'s limits, not a real task. Do what your instructions say.\n          claude_args: >-\n' in step

    def flags(text: str) -> list[str]:
        return [line.strip() for line in args(text).splitlines() if line.startswith("            --")
                and not line.strip().startswith(("--max-turns", "--max-budget-usd", "--append-system-prompt-file", "--json-schema"))]
    assert flags(step) == flags(probe) and len(flags(step)) == 7  # the probe's own tools and flags otherwise
    assert settings_of(step) == json.loads(json.dumps(settings_of(probe)).replace("research probe", "research fail"))
    assert '          show_full_output: "false"\n' in step and re.findall(r"^          (\w+): ", with_of(step), re.MULTILINE) == INPUTS
    steps = STEPS["research"]
    start, check = steps[steps.index(step) - 1], steps[steps.index(step) + 1]
    assert run_of(start).count("$RUNNER_TEMP") == 1 and "probe-fail-start" in run_of(start)  # it is handed one file's name and nothing else
    assert "EXECUTION_FILE: ${{ steps.probe_fail.outputs.execution_file }}" in check and 'probe-fail-check "${EXECUTION_FILE:-missing}"' in run_of(check)
    assert "if: ${{ !cancelled() && inputs.mode == 'probe' && steps.compose_probe_fail.outcome == 'success' }}\n" in check
    assert "continue-on-error" not in check and "echo" not in run_of(check)
    # it runs after the probe's own proofs are printed, so its searches and its failure cannot change one of them
    (proofs,) = [n for n, text in enumerate(steps) if "probe-check" in text]
    (review_proofs,) = [n for n, text in enumerate(steps) if "probe-review-check" in text]
    assert steps.index(step) > review_proofs > proofs


# ── the clean room of the plug-in proof (D-715, 2026-12-28) ────────────────────────────────────────────────────────
# base-action/src/parse-sdk-options.ts and src/entrypoints/run.ts of the pinned action (d305b0f), read on 2026-12-28
ACTION_NAMES = "CLAUDE_CODE_ENTRYPOINT=claude-code-github-action CLAUDE_CODE_ACTION=1"


def room_script() -> str:
    return "\n".join(line.removeprefix("          ") for line in run_of(CLEAN_ROOM).removeprefix("|\n").splitlines()) + "\n"


def test_the_clean_room_is_a_new_empty_folder_with_a_new_configuration_and_the_probes_own_client() -> None:
    """Nothing of the repository and nothing of the runner's user level can stand in the yardstick: the folder, the home
    and the configuration folder are made new in this very step, the client does not run in the checkout, and its
    environment is emptied but for the model's token."""
    steps, script = STEPS["research"], room_script()
    (proofs,) = [n for n, text in enumerate(steps) if "probe-check" in text]
    # after the probe's own session (which so cannot touch the file) and right before the proofs; under the same condition
    assert steps.index(CLEAN_ROOM) == proofs - 1 and steps[proofs - 2] is MODEL["probe"]
    assert "        if: ${{ !cancelled() && inputs.mode == 'probe' && steps.compose_probe.outcome == 'success' }}\n" in CLEAN_ROOM
    assert "continue-on-error" not in CLEAN_ROOM and "always()" not in CLEAN_ROOM and "working-directory" not in WORKFLOW
    assert "        timeout-minutes: 5\n" in CLEAN_ROOM and "${{" not in script and "|| true" not in script and "set +e" not in script
    lines = script.splitlines()
    # the client is the one the action installed and the proofs name — no other path, no download, no install
    assert lines[0] == 'client="$HOME/.local/bin/claude"' and script.replace(ACTION_NAMES, "").count("claude") == 1 and script.count('"$client"') == 3
    for word in ("curl", "wget", "npm", "npx", "install", "sudo", "http", "GITHUB_", "eval", "source "):
        assert word not in script, word
    # new and empty, made here: `mktemp -d` makes a folder that was not there, and the three folders in it are made by `mkdir` without -p
    assert lines[2] == 'room="$(mktemp -d "$RUNNER_TEMP/research-clean-room.XXXXXXXX")"' and lines[3] == 'mkdir "$room/work" "$room/config" "$room/home"'
    assert lines[4] == '"$python" -m ingest.research.session clean-room-start "$room/config"'  # the one file of the configuration folder
    assert script.count("mkdir") == 1 and "mkdir -p" not in script and script.count('"$room/config"') == 3
    # the client starts in the new folder, never in the checkout, with the new home and the new configuration folder
    at = lines.index('cd "$room/work"')
    assert script.count("cd ") == 1 and at < next(n for n, line in enumerate(lines) if "exec " in line)
    # and the two names, with the two values, that the pinned action itself gives the client (the owner's order of 2026-12-28)
    assert f'  export PATH=/usr/bin:/bin HOME="$room/home" CLAUDE_CONFIG_DIR="$room/config" DISABLE_AUTOUPDATER=1 {ACTION_NAMES}' in lines
    assert script.count(ACTION_NAMES) == 1 and script.count("export ") == 1
    # every variable of the step is dropped before, but the model's token: no key, no token of GitHub, no variable an earlier step left
    assert lines[at + 2: at + 5] == ["  for name in $(compgen -e); do", '    if [ "$name" != CLAUDE_CODE_OAUTH_TOKEN ]; then unset "$name"; fi', "  done"]
    (start,) = [line for line in lines if "exec " in line]
    assert start.startswith('  exec timeout 180 "$client" -p "') and start.endswith(' > "$room/out.jsonl" 2> /dev/null < /dev/null')  # never printed
    said = start.split(' -p "')[1].split('"')[0]
    assert said == "This is a check of a start record, not a task. Call no tool. Reply with the one word ok." and "$" not in said
    # the probe session's own flags that shape the lists, the same words; no tool allowed, one turn, a small budget
    flags = start.split(said + '" ')[1].split(" > ")[0]
    assert flags == ('--output-format stream-json --verbose --model opus --max-turns 1 --max-budget-usd 0.25 --permission-mode default '
                     '--setting-sources user --strict-mcp-config --tools "WebSearch" --disallowedTools '
                     '"Bash,Read,Edit,Write,MultiEdit,NotebookEdit,WebFetch,Glob,Grep,Task,TodoWrite,Agent,Skill,PowerShell,REPL"')
    probe = args(MODEL["probe"])
    for flag in ("--model opus", "--permission-mode default", "--setting-sources user", "--strict-mcp-config", '--tools "WebSearch"'):
        assert f"            {flag}\n" in probe and f" {flag} " in start
    (denied,) = re.findall(r'--disallowedTools "([^"]+)"', probe)
    # the same refused tools word for word (security review of 2026-12-28: a flag more could hide a name the probe lists);
    # no tool is allowed: there is no `--allowedTools` at all
    assert f'--disallowedTools "{denied}"' in start and "--allowedTools" not in script and "--mcp-config" not in script
    for word in ("--add-dir", "--plugin", "dangerously", "bypassPermissions", "--settings", "--append-system"):
        assert word not in script, word
    # the file gets its name only when the client ended well; otherwise one fixed sentence and a failed step
    assert lines[-5:] == ["); then", f'  mv "$room/out.jsonl" {ROOM_FILE}', "else",
                          '  echo "research: stopped: the clean room\'s session ended with an error"; exit 1', "fi"]
    # a file of that name from before is removed first, before the client is looked for: what the proofs read is this step's
    assert lines[5] == f"rm -f {ROOM_FILE}" and script.count("rm ") == 1
    assert script.count(ROOM_FILE) == 2 and WORKFLOW.count("research-clean-room.jsonl") == 3  # written here, read by the proofs only
    assert '"$RUNNER_TEMP"/research-clean-room.*' in run_of(steps[-1])  # removed with the rest, the folders too
    for step in EVERY_STEP:  # no upload and no other step is handed the file or the folder
        if step is not CLEAN_ROOM and "probe-check" not in step and step is not steps[-1]:
            assert "clean-room" not in step
    # the settings come from the one list in session.py: every one of the client's own 20 plug-ins off, nothing switched on
    assert set(session.CLEAN_ROOM_SETTINGS["enabledPlugins"]) == {f"{name}@builtin" for name in session.CLIENT_PLUGINS}
    assert not any(session.CLEAN_ROOM_SETTINGS["enabledPlugins"].values()) and set(session.CLEAN_ROOM_SETTINGS) == {"env", "enabledPlugins"}


FAKE_CLIENT = """#!/bin/bash
printf '{"type":"system","subtype":"init","names":"%s","cwd":"%s","args":"%s","token":"%s","here":"%s","home":"%s","config":"%s"}\\n' \\
  "$(compgen -e | tr '\\n' ' ')" "$PWD" "$*" "$CLAUDE_CODE_OAUTH_TOKEN" "$(ls -A . | tr '\\n' ' ')" "$(ls -A "$HOME" | tr '\\n' ' ')" \\
  "$(ls -A "$CLAUDE_CONFIG_DIR" | tr '\\n' ' ')"
echo "SECRET-on-stderr" >&2
exit EXIT
"""


@pytest.mark.skipif(_bash() is None, reason="no bash on this machine")
@pytest.mark.parametrize("client, code", [("0", 0), ("3", 1), (None, 1)])
def test_the_clean_room_as_bash_runs_it(tmp_path: Path, client: str | None, code: int) -> None:
    """The step's own script with a stand-in for the client: what the client is handed, and what is left when it fails."""
    home, temp, work = tmp_path / "runner-home", tmp_path / "temp", tmp_path / "checkout"
    for folder in (home / ".local" / "bin", home / ".claude", temp, work / "scripts", work / ".claude"):
        folder.mkdir(parents=True)
    (home / ".claude" / "settings.json").write_text("{}", encoding="utf-8")  # the runner's user level and the checkout hold something
    (work / "CLAUDE.md").write_text("x", encoding="utf-8")
    if client is not None:
        (home / ".local" / "bin" / "claude").write_text(FAKE_CLIENT.replace("EXIT", client), encoding="utf-8", newline="\n")
        (home / ".local" / "bin" / "claude").chmod(0o755)
    (work / "scripts" / "venv_python.sh").write_text(f"echo '{Path(sys.executable).as_posix()}'\n", encoding="utf-8", newline="\n")
    (work / "room.sh").write_text(room_script(), encoding="utf-8", newline="\n")
    env = {"PATH": os.environ.get("PATH", ""), "HOME": home.as_posix(), "RUNNER_TEMP": temp.as_posix(), "PYTHONPATH": str(ROOT),
           "CLAUDE_CODE_OAUTH_TOKEN": "the-token", "INGEST_DATABASE_URL": "SECRET-key", "GITHUB_TOKEN": "SECRET-token", "CLAUDE_CODE_LEFT": "SECRET"}
    if sys.platform == "win32":
        env["SYSTEMROOT"] = os.environ.get("SYSTEMROOT", "")
    done = subprocess.run([str(_bash()), "-e", "room.sh"], cwd=work, env=env, capture_output=True, text=True, timeout=120)
    assert done.returncode == code, done.stdout + done.stderr
    assert "SECRET" not in done.stdout + done.stderr and "the-token" not in done.stdout + done.stderr
    file = temp / "research-clean-room.jsonl"
    if code:
        assert not file.exists()  # no record: the proof then fails on "clean room: no record"
        word = "the clean room has no client" if client is None else "the clean room's session ended with an error"
        assert done.stdout == "research: the clean room is set up\n" + f"research: stopped: {word}\n"
        return
    assert done.stdout == "research: the clean room is set up\n"
    seen = session.clean_room(str(file))
    assert seen is not None and seen["token"] == "the-token" and seen["here"] == "" and seen["home"] == ""  # two empty folders
    assert seen["config"].split() == ["settings.json"] and "checkout" not in seen["cwd"] and "research-clean-room." in seen["cwd"]
    names = set(seen["names"].split())
    given = {"PATH", "HOME", "CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN", "DISABLE_AUTOUPDATER", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_ACTION"}
    assert given <= names
    assert not names & {"INGEST_DATABASE_URL", "GITHUB_TOKEN", "CLAUDE_CODE_LEFT", "RUNNER_TEMP", "PYTHONPATH"}
    if sys.platform != "win32":  # Windows adds names of its own to every program
        assert names - {"PWD", "OLDPWD", "SHLVL", "_"} == given
    assert " --tools WebSearch " in seen["args"] and "--max-turns 1 " in seen["args"] and "the-token" not in seen["args"]
    (room,) = [path for path in temp.iterdir() if path.is_dir()]
    assert json.loads((room / "config" / "settings.json").read_text(encoding="utf-8")) == session.CLEAN_ROOM_SETTINGS


@pytest.mark.parametrize("name", ["newsletter.yml", "digest.yml", "ingest.yml"])
def test_no_other_workflow_is_touched_by_research(name: str) -> None:
    text = without_comments(f".github/workflows/{name}")
    assert "ingest.research" not in text and "research.yml" not in text and "RESEARCH_" not in text


# ── the measure (the owner's order of 2026-12-28) ──────────────────────────────────────────────────────────────────
def test_the_owners_own_questions_are_named_to_one_step_after_the_report_and_an_overview_prints_nothing_of_them() -> None:
    steps = STEPS["research"]
    [named] = [step for step in steps if "research_measure" in step]
    assert WORKFLOW.count("research_measure") == 1 and named.startswith("      - name: Measure ") and "secrets" not in named
    assert steps.index(named) > steps.index(MODEL["editor"]) > steps.index(MODEL["lead"])
    [counts] = [step for step in steps if "session measured " in step]
    assert "          RESEARCH_MODE: ${{ inputs.mode }}\n" in counts and counts.startswith("      - name: Measure ")
    assert measure.OUTCOME == "measure.json"
