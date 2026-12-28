"""D-716: the hand start of the news-sentiment check in `.github/workflows/pooler-probe.yml`, read as text (the project
has no YAML reader; comments are left out, so no sentence can stand in for a rule). The workflow is never run here.

Held: it starts by hand only; the new step runs only when `sentiment` is chosen; a start that names nothing is the old
pooler proof, step for step as it was before this change; the two never run together; the new step gets the one
database secret the workflow already had; nothing is uploaded."""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def without_comments(path: str) -> str:
    text = (ROOT / path).read_text(encoding="utf-8")
    return "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#")) + "\n"


WORKFLOW = without_comments(".github/workflows/pooler-probe.yml")
HEAD, JOBS = WORKFLOW.split("\njobs:\n")
JOB_HEAD, _, _REST = JOBS.partition("    steps:\n")
STEPS = [f"      - {step}" for step in re.split(r"^      - ", _REST, flags=re.MULTILINE)[1:]]

# The workflow as it stood before D-716 (main at 80b989e), comments left out: its head and its four steps.
OLD_HEAD = "name: pooler-probe\n\non:\n  workflow_dispatch:\n\npermissions:\n  contents: read\n"
OLD_JOB_HEAD = "  probe:\n    runs-on: ubuntu-latest\n    timeout-minutes: 10\n"
OLD_STEPS = [
    "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1  # v7.0.1\n"
    "        with:\n          persist-credentials: false\n",
    "      - uses: actions/setup-python@5fda3b95a4ea91299a34e894583c3862153e4b97  # v7.0.0\n"
    "        with:\n          python-version: \"3.12\"\n          cache: pip\n"
    "          cache-dependency-path: ingest/requirements.txt\n",
    "      - name: The project's .venv from the pinned ingest/requirements.txt\n"
    "        run: bash scripts/setup_venv.sh\n",
    "      - name: ingest_writer through the session pooler\n"
    "        env:\n          INGEST_DATABASE_URL: ${{ secrets.INGEST_DATABASE_URL }}\n"
    "        run: |\n          \"$(bash scripts/venv_python.sh)\" -m ingest.pooler_probe\n",
]
POOLER_ONLY = "        if: inputs.check != 'sentiment'\n"
SENTIMENT_ONLY = "        if: inputs.check == 'sentiment'\n"
INPUT = """    inputs:
      check:
        description: "pooler: the proof of the write path, as before. sentiment: the read-only news-sentiment figures (D-716)"
        type: choice
        default: pooler
        options:
          - pooler
          - sentiment
"""


def test_it_is_started_by_hand_only() -> None:
    events = HEAD.split("\non:\n")[1].split("\npermissions:")[0]
    assert re.findall(r"^  (\w+):", events, re.MULTILINE) == ["workflow_dispatch"]
    for word in ("schedule", "cron", "workflow_call", "workflow_run", "pull_request", "push:", "repository_dispatch"):
        assert word not in WORKFLOW, word


def test_the_head_is_the_old_one_with_the_one_choice_added() -> None:
    assert HEAD == OLD_HEAD.replace("  workflow_dispatch:\n", "  workflow_dispatch:\n" + INPUT)
    assert re.findall(r"^      (\w+):$", HEAD, re.MULTILINE) == ["check"]
    assert re.findall(r"^          - (\w+)$", HEAD, re.MULTILINE) == ["pooler", "sentiment"]
    assert re.findall(r"^        default: (\S+)$", HEAD, re.MULTILINE) == ["pooler"], "a bare start is the old proof"


def test_a_start_that_does_not_choose_sentiment_takes_exactly_the_old_steps() -> None:
    """Take away the new step and the one condition on the old probe: what is left is the old workflow, text for text."""
    assert JOB_HEAD == OLD_JOB_HEAD
    assert len(STEPS) == 5
    assert STEPS[:3] == OLD_STEPS[:3], "the checkout, Python and the .venv are untouched and carry no condition"
    assert STEPS[3].replace(POOLER_ONLY, "", 1) == OLD_STEPS[3] and STEPS[3].count(POOLER_ONLY) == 1
    assert "sentiment_check" in STEPS[4] and "sentiment_check" not in "".join(STEPS[:4])
    for step in STEPS:
        assert "continue-on-error" not in step and "always()" not in step and "failure()" not in step


def test_the_two_checks_never_run_together_and_the_choice_is_read_nowhere_else() -> None:
    conditions = re.findall(r"^        if:.*\n", "".join(STEPS), re.MULTILINE)
    assert conditions == [POOLER_ONLY, SENTIMENT_ONLY]
    assert POOLER_ONLY in STEPS[3] and SENTIMENT_ONLY in STEPS[4]
    assert WORKFLOW.count("inputs.") == 2, "only the two conditions read the choice: it reaches no shell and no name"
    assert "github.event" not in WORKFLOW and "run-name" not in WORKFLOW
    for step in STEPS:
        script = step.split("        run:", 1)[1] if "        run:" in step else ""
        assert "${{" not in script


def test_the_new_step_is_one_fixed_command_with_the_one_secret_the_workflow_had() -> None:
    step = STEPS[4]
    assert step == (
        "      - name: News sentiment, read only (D-716)\n" + SENTIMENT_ONLY
        + "        env:\n          INGEST_DATABASE_URL: ${{ secrets.INGEST_DATABASE_URL }}\n"
        + "        run: |\n          \"$(bash scripts/venv_python.sh)\" -m ingest.sentiment_check\n")
    assert set(re.findall(r"secrets\.(\w+)", WORKFLOW)) == {"INGEST_DATABASE_URL"}
    assert WORKFLOW.count("secrets.INGEST_DATABASE_URL") == 2
    assert "pooler_probe" not in step, "the check that inserts a row is not part of the read-only one"


def test_nothing_is_uploaded_and_the_token_only_reads() -> None:
    for word in ("upload-artifact", "GITHUB_STEP_SUMMARY", "GITHUB_OUTPUT", "GITHUB_ENV", "actions/cache", "curl", "git push",
                 "set -x", "tee "):
        assert word not in WORKFLOW, word
    assert not re.findall(r"(?<![\w-])gh (?:api|run|workflow|pr|release)", WORKFLOW)
    assert WORKFLOW.count("permissions:") == 1 and "\npermissions:\n  contents: read\n" in WORKFLOW
    assert "write" not in WORKFLOW.replace("the proof of the write path", "").replace("ingest_writer", "")
    used = re.findall(r"uses: (\S+)", WORKFLOW)
    assert len(used) == 2 and all(re.fullmatch(r"[\w./-]+@[0-9a-f]{40}", action) for action in used)
