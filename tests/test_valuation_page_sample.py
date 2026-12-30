"""PLAN-0018 T4: the answers the valuation block is tested with are what the rules and the engine give today."""

from __future__ import annotations

import pytest

from tests import valuation_page_sample as sample

# The engine's reading of a document and the rules that make the inputs come with two other pull requests of PLAN-0018. As soon as
# both are here this test runs by itself; until then:  VALUATION_SOURCES=<folder with ingest/>  runs it on their code.
pytestmark = pytest.mark.skipif(not sample.whole(), reason="ingest/valuation (with value_of_document) and ingest/valuation_inputs are not both on this branch yet")


def test_the_sample_is_up_to_date() -> None:
    stored = sample.OUT.read_text(encoding="utf-8")
    assert stored == sample.made(), "out of date: run  python -m tests.valuation_page_sample  and look at what changed in the valuation block"
