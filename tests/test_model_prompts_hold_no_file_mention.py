"""The prompts of the model workflows beside Research (digest, newsletter, country-analysis, weekly), read as text.

Why (owner's order of 2026-12-27, PLAN-0016's deviation of that day): the Research probe showed that the model's client
loads a file by itself when a prompt holds an `@` in front of a path, although the Read tool is denied. Research switches
that off. These workflows are not changed by that order; this file holds what makes them safe without it: no prompt
source holds an `@` in front of a path, and a prompt is the fixed text of a file of the repository — with, in the second
attempt, a fixed paragraph of the workflow — and never a headline, a fact, an answer or any other step's output.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
ACTION = "anthropics/claude-code-action@"
# each workflow and the files its prompt step may `cat`
WORKFLOWS = {
    "digest.yml": ("ingest/digest_prompt.md",),
    "newsletter.yml": ("ingest/newsletter_prompt.md",),
    "weekly.yml": ("ingest/weekly_prompt.md", "ingest/weekly_own_dates.md"),
    "country-analysis.yml": ("ingest/analysis_prompt.md", "ingest/analysis_probe_prompt.md"),
}
FIRST = "          prompt: ${{ steps.prompt.outputs.text }}\n"
SECOND = "          prompt: |\n            ${{ steps.prompt.outputs.text }}\n\n            Second attempt: your first answer broke the rules listed in "
# an `@` in front of what the client could read as a file or a folder: a path, a name with a dot or a slash, `~`
MENTION = re.compile(r"(?<![\w.])@(?=[\w.~/\\$\"'{-])")


def steps_of(name: str) -> list[str]:
    text = (ROOT / ".github" / "workflows" / name).read_text(encoding="utf-8")
    text = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#")) + "\n"
    return [f"      - {step}" for step in re.split(r"^      - ", text, flags=re.MULTILINE)[1:]]


def prompt_of(step: str) -> str:
    return step.split("          prompt: ")[1].split("          claude_args:")[0]


@pytest.mark.parametrize("text, held", [
    ("@/home/runner/work/_temp/research-probe-marker.txt", True), ("see @./facts.json", True), ("@facts.json", True), ("(@README.md)", True),
    ("@~/notes", True), ("@${{ runner.temp }}/x", True), ('@"a file.txt"', True), ("@docs", True),
    ("an e-mail name@example.org", False), ("5 @ 3", False), ("no sign at all", False), ("a lone @", False),
])
def test_what_counts_as_a_file_mention(text: str, held: bool) -> None:
    assert bool(MENTION.search(text)) is held


@pytest.mark.parametrize("name", WORKFLOWS)
def test_no_prompt_source_holds_a_file_mention(name: str) -> None:
    for source in WORKFLOWS[name]:
        text = (ROOT / source).read_text(encoding="utf-8")
        assert text.strip() and not MENTION.search(text), source
        assert "${{" not in text  # a file is no workflow text: nothing is put into it by GitHub
    for step in steps_of(name):
        if ACTION in step:
            assert not MENTION.search(prompt_of(step)), name


@pytest.mark.parametrize("name", WORKFLOWS)
def test_a_prompt_is_the_fixed_file_and_fixed_text_only(name: str) -> None:
    steps = steps_of(name)
    model = [step for step in steps if ACTION in step]
    assert len(model) == 2 and [bool(re.search(r"^        id: (writer|retry)$", step, re.MULTILINE)) for step in model] == [True, True]
    first, second = model
    assert FIRST in first and SECOND in second
    for step in model:
        prompt = prompt_of(step)
        # the one output of the prompt step and nothing else: no fact, no headline, no answer, no other step's output
        assert re.findall(r"\$\{\{([^}]*)\}\}", prompt) == [" steps.prompt.outputs.text "], name
        assert "prompt_file" not in step and "--system-prompt" not in step and "--append-system-prompt" not in step
        # what else of a step's output reaches the session: the answer's shape, made from a file of the repository
        assert set(re.findall(r"steps\.(\w+)\.outputs\.(\w+)", step.split("        with:\n")[1])) == {("prompt", "text"), ("prompt", "schema")}
    # the second attempt's own paragraph is fixed text: it names files by a plain relative path, without `@`
    rest = prompt_of(second).split("${{ steps.prompt.outputs.text }}\n", 1)[1]
    assert "${{" not in rest and "@" not in rest and rest.strip().startswith("Second attempt:")
    assert rest.strip().endswith("structured output only.")
    # the prompt step itself: it writes `text` from the fixed files only
    (source,) = [step for step in steps if re.search(r"^        id: prompt$", step, re.MULTILINE)]
    run = source.split("        run: |\n")[1]
    assert "${{" not in run and 'echo "text<<PROMPT_END"' in run and run.count("PROMPT_END") == 2
    body = run.split('echo "text<<PROMPT_END"\n')[1].split('echo "PROMPT_END"')[0]
    lines = [line.strip() for line in body.splitlines() if line.strip()]
    if name == "country-analysis.yml":
        # one of the two fixed files, chosen by a fixed word; in probe mode two fixed paths of the runner beside it
        assert lines == ['cat "$prompt"', 'if [ "$MODE" = probe ]; then', 'echo "$GITHUB_WORKSPACE/tests/probe-marker-absolute.txt"',
                         'echo "$RUNNER_TEMP/probe-marker-temp.txt"', "fi"]
        assert set(re.findall(r"prompt=(\S+) ;;", run)) == set(WORKFLOWS[name])
    elif name == "weekly.yml":
        # the fixed file, and for a letter over the owner's own dates a second one, by a fixed word
        assert lines == [f"cat {WORKFLOWS[name][0]}", f'if [ "$OWN_DATES" = "true" ]; then cat {WORKFLOWS[name][1]}; fi']
    else:
        assert lines == [f"cat {WORKFLOWS[name][0]}"]
    assert "@" not in body
