"""PLAN-0018 T4: the answers the valuation block is tested with are what the rules and the engine give today."""

from __future__ import annotations

from tests import valuation_page_sample as sample


def test_the_sample_is_up_to_date() -> None:
    stored = sample.OUT.read_text(encoding="utf-8")
    assert stored == sample.made(), "out of date: run  python -m tests.valuation_page_sample  and look at what changed in the valuation block"
