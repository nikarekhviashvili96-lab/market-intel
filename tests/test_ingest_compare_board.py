"""D-727 (the owner's order of 2026-12-28): the comparison of the Federal Reserve Board's files with FRED is started by hand
from the ingest workflow, holds FRED's key and no other secret, stores nothing, and nothing else runs with it."""

from __future__ import annotations

import re
from pathlib import Path

from ingest import schedule

TEXT = (Path(__file__).resolve().parent.parent / ".github" / "workflows" / "ingest.yml").read_text(encoding="utf-8")


def job(name: str) -> str:
    """One job's own lines, from its name to the next job, without the comments."""
    body = re.split(r"^  (?=[a-z][a-z-]*:$)", TEXT.split("\njobs:\n", 1)[1], flags=re.MULTILINE)
    found = [part for part in body if part.startswith(f"{name}:\n")]
    assert len(found) == 1, name
    return "\n".join(line for line in found[0].splitlines() if not line.lstrip().startswith("#"))


def test_the_comparison_is_by_hand_and_holds_freds_key_alone() -> None:
    comparison = job("compare-board")
    assert "    if: github.event_name == 'workflow_dispatch' && inputs.compare_board\n" in comparison
    assert re.findall(r"secrets\.(\w+)", comparison) == ["FRED_API_KEY"]
    assert "DATABASE" not in comparison and "vars." not in comparison and "github.token" not in comparison
    assert "permissions:" not in comparison  # the workflow's own: contents, read
    assert comparison.rstrip().endswith('"$py" -m ingest.board compare')
    assert comparison.count("ingest.board") == TEXT.count("-m ingest.board") == 1


def test_the_tick_is_off_by_default_and_nothing_else_runs_with_it() -> None:
    inputs = TEXT.split("      compare_board:\n", 1)[1].split("\npermissions:", 1)[0]
    assert "type: boolean\n        default: false" in inputs
    assert "    if: needs.slot.outputs.run == 'true' && !inputs.compare_board\n" in job("ingest")
    # a group of its own: it can neither wait behind the daily run nor replace a queued one
    assert "${{ inputs.compare_board && 'ingest-compare-board' ||" in TEXT


def test_its_run_is_never_taken_for_a_daily_run() -> None:
    assert "inputs.compare_board && ' compare board' ||" in TEXT
    for part in ("all", "feeds", "prices"):
        run = {"display_title": f"ingest {part} compare board", "status": "completed", "conclusion": "success", "event": "workflow_dispatch"}
        assert not any(schedule.already_ran([run], title) for title in ("ingest feeds", "ingest prices"))
