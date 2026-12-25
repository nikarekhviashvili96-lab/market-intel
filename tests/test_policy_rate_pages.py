"""SPEC-0018 REQ-1820 (AC-1824, AC-1825); PLAN-0012 T1 and T3: the policy rate on the five central banks' own pages. The
pages were read once from the real addresses on 2026-12-25 (docs/domain/economy-central-asia-caucasus-sources.md,
"Re-checked for PLAN-0012"); a file keeps the real markup around the label only: the repository is public."""

from __future__ import annotations

from pathlib import Path

import pytest

FIXTURES = Path(__file__).parent / "fixtures" / "policy_rate"


@pytest.mark.parametrize(
    ("bank", "holds"),
    [
        ("nbkpolicy", ['<p class="stats__number">15.75%</p>', '<p class="stats__label">Base rate</p>']),
        ("cbupolicy", ['<div class="dashboard__informer_title">Policy rate</div>', "<span>14%</span>", "from 04.11.2026"]),
        ("nbkrpolicy", ["Policy rate, %", "01.12.2026</td>", "12.00    </td>"]),
        ("cbapolicy", ['font-medium">7.25%</span>', 'fs18">Policy Rate</div>']),
        ("cbarpolicy", ["From 24.09.2026", "<span>Refinancing rate</span>", "<strong>6.5%</strong>"]),
    ],
)
def test_the_saved_pages_are_there(bank: str, holds: list[str]) -> None:
    raw = (FIXTURES / f"{bank}.html").read_bytes()
    for part in holds:
        assert part in raw.decode("utf-8"), f"{bank} lacks {part}"
    assert len(raw) < 3000, "trimmed to the markup around the label"
