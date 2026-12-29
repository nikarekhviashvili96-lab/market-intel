"""The browser checks run on two machines at GitHub, one half each (the owner, 2026-12-29). What must hold: both halves are
started, the merge needs both, each has the same time limit, and no half can shrink or be left out unseen.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
WORKFLOW = (ROOT / ".github/workflows/gates.yml").read_text(encoding="utf-8")
SCRIPT = (ROOT / "scripts/e2e.sh").read_text(encoding="utf-8")


def job(name: str) -> str:
    """The text of one job, without its comments."""
    found = re.search(rf"^  {name}:\n(.*?)(?=^  \w+:\n|\Z)", WORKFLOW, re.MULTILINE | re.DOTALL)
    assert found, name
    return re.sub(r"\s+#.*", "", found.group(1))


def test_each_half_is_run_once_and_by_the_same_script() -> None:
    assert re.findall(r'E2E_HALF: "(.+?)"', job("system")) == ["1/2"] and "tools/gates/gate.py" in job("system")
    assert re.findall(r'E2E_HALF: "(.+?)"', job("browser")) == ["2/2"] and "run: bash scripts/e2e.sh" in job("browser")


def test_the_required_check_needs_both_halves() -> None:
    gates = job("gates")
    assert "needs: [system, browser]" in gates and "if: always()" in gates
    assert "${{ needs.system.result }}" in gates and "${{ needs.browser.result }}" in gates
    assert 'test "$RESULT" = "success" && test "$BROWSER" = "success"' in gates


def test_no_half_may_be_skipped_or_forgiven() -> None:
    for name in ("system", "browser"):
        assert "continue-on-error" not in job(name) and not re.search(r"^ {4}if:", job(name), re.MULTILINE)


def test_the_limit_of_a_half_is_the_limit_of_the_whole() -> None:
    assert re.findall(r"^timeout (\d+) npm run --silent e2e", SCRIPT, re.MULTILINE) == ["1500"]


@pytest.mark.parametrize("half, asked", [("", ""), ("1/2", "-- --shard=1/2"), ("2/2", "-- --shard=2/2")])
def test_the_script_asks_for_the_half_it_was_given(tmp_path: Path, half: str, asked: str) -> None:
    ran = run(tmp_path, half)
    assert ran.returncode == 0 and ran.stdout.split("asked:")[1].strip() == f"run --silent e2e {asked}".strip()


@pytest.mark.parametrize("half", ["1/3", "3/2", "2", "all", "1/2 --grep x"])
def test_an_unknown_half_runs_nothing_and_fails(tmp_path: Path, half: str) -> None:
    ran = run(tmp_path, half)
    assert ran.returncode == 2 and "asked:" not in ran.stdout and "no browser check ran" in ran.stderr


def run(tmp_path: Path, half: str) -> subprocess.CompletedProcess[str]:
    """The script in a folder of its own, with a stand-in for node and npm: it only says what it was asked."""
    bash = shutil.which("bash")
    assert bash, "bash is not here"
    (tmp_path / "scripts").mkdir()
    (tmp_path / "web/node_modules").mkdir(parents=True)
    (tmp_path / "scripts/e2e.sh").write_text(SCRIPT, encoding="utf-8", newline="\n")
    tools = tmp_path / "tools"
    tools.mkdir()
    for name, text in {"node": "exit 0", "npm": 'echo "asked: $*"'}.items():
        (tools / name).write_text(f"#!/usr/bin/env bash\n{text}\n", encoding="utf-8", newline="\n")
        (tools / name).chmod(0o755)
    here = {**os.environ, "CI": "true", "E2E_HALF": half}
    return subprocess.run([bash, "-c", 'PATH="$PWD/tools:$PATH" exec bash scripts/e2e.sh'], cwd=tmp_path, env=here,
                          capture_output=True, text=True, encoding="utf-8", timeout=60)
