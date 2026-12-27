"""The commit hook leaves exactly two tests to GitHub, and GitHub's run leaves none out (owner, 2026-12-26, P-019).

The newsletter guard's 3-second timing test stopped unrelated commits on a loaded computer. The owner's word: run that
one test on GitHub only; same test, same limit, and it still blocks a merge. On 2026-12-27 the owner said the same of
its sibling, the 10-second test of a source made of figures. These checks keep the exception from growing: a third
deselected test, a filter in the full run, or a changed limit fails here.
"""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HOOK = (ROOT / "scripts" / "precommit_changed.sh").read_text(encoding="utf-8")
FULL_RUN = (ROOT / "scripts" / "test.sh").read_text(encoding="utf-8")
GUARD_TESTS = (ROOT / "tests" / "test_newsletter_guard.py").read_text(encoding="utf-8")

# each test the hook leaves out, with the line that holds its limit
LEFT_TO_CI = {
    "tests/test_newsletter_guard.py::test_long_hostile_text_is_judged_in_time": "assert time.monotonic() - started < 3\n",
    "tests/test_newsletter_guard.py::test_a_source_made_of_figures_does_not_hold_the_guard_up": "assert time.monotonic() - started < 10\n",
}
# every way pytest has of leaving a test out from the command line
FILTERS = re.compile(r"--deselect|--ignore|(?<![\w-])-k(?![\w-])|(?<![\w-])-m(?![\w-])|--co\b|--collect-only|--lf\b|--last-failed")


def code_lines(script: str) -> str:
    return "\n".join(line for line in script.splitlines() if not line.lstrip().startswith("#"))


def pytest_arguments(code: str) -> list[str]:
    """What follows `"$py" -m pytest` in each call, so that python's own `-m` is not read as a filter."""
    return re.findall(r'"\$py" -m pytest([^\n;]*)', code)


def test_the_hook_leaves_out_those_two_tests_and_no_other() -> None:
    code = code_lines(HOOK)
    left_out = " ".join(f'--deselect "{name}"' for name in LEFT_TO_CI)
    assert re.findall(r"^\s*ci_only=(.*)$", code, flags=re.M) == [f"({left_out})"]
    # both pytest calls of the hook (the quiet one and the one that prints) take that list and no filter of their own
    calls = pytest_arguments(code)
    assert len(calls) == 2
    for call in calls:
        assert '"${ci_only[@]}"' in call and not FILTERS.search(call)
    assert code.count("-m pytest") == 2 and code.count("ci_only") == 3


def test_the_full_run_on_github_leaves_nothing_out() -> None:
    code = code_lines(FULL_RUN)
    assert pytest_arguments(code) == [" -q -rfs"]
    assert code.count("-m pytest") == 1


def test_each_test_and_its_limit_are_still_there() -> None:
    assert len(LEFT_TO_CI) == 2
    for full_name, limit in LEFT_TO_CI.items():
        name = full_name.split("::")[1]
        body = GUARD_TESTS.split(f"def {name}(", 1)[1].split("\ndef ", 1)[0]
        assert limit in body
        decorators = GUARD_TESTS.split(f"def {name}(", 1)[0].rsplit("\n\n\n", 1)[1]
        assert "skip" not in decorators and "xfail" not in decorators
