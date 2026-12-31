"""The site's sample with every bar of the football field drawn is the calculation's own, and holds each state the page has to show."""

from __future__ import annotations

import json
from decimal import Context, localcontext

from tests import valuation_lab_bars_sample as bars


def test_the_sample_with_every_bar_is_the_calculations_own() -> None:
    with localcontext(Context()):  # as the command writes it: in Python's own arithmetic
        assert bars.OUT.read_text(encoding="utf-8") == bars.made(), "out of date: run  python -m tests.valuation_lab_bars_sample"


def test_it_holds_every_state_the_page_has_to_show() -> None:
    field = {bar["id"]: bar for bar in json.loads(bars.OUT.read_text(encoding="utf-8"))["whole"]["lab"]["views"]["football_field"]}
    assert [name for name, bar in field.items() if bar["low"] is None] == ["analyst_targets"]  # none are stored for any company
    for name, bar in field.items():
        if name.startswith("peers_"):
            assert len(bar["figures"]["peers"]) == 5 and [one["name"] for one in bar["figures"]["left_out"]] == ["Invented Couplings"]
    multiples = field["own_multiples"]["figures"]["multiples"]
    assert all(len(one["years"]) == 4 and [year["fiscal_year"] for year in one["left_out"]] == [2023] for one in multiples.values())
