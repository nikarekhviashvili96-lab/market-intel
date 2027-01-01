"""The site's sample with a free cash flow below nought is the calculation's own, and its operating costs are revenue less profit."""

from __future__ import annotations

import json
from decimal import Context, Decimal, localcontext
from pathlib import Path

import pytest

from tests import valuation_lab_negative_sample as negative
from tests import valuation_lab_sample as plain


def test_the_sample_below_nought_is_the_calculations_own() -> None:
    with localcontext(Context()):  # as the command writes it: in Python's own arithmetic
        assert negative.OUT.read_text(encoding="utf-8") == negative.made(), "out of date: run  python -m tests.valuation_lab_negative_sample"


def test_reinvestment_is_above_profit_after_tax_so_free_cash_flow_is_below_nought() -> None:
    years = json.loads(negative.OUT.read_text(encoding="utf-8"))["whole"]["lab"]["views"]["cases"]["base"]["forecast"]["years"]
    assert len(years) == 10
    assert all(Decimal(year["reinvestment"]["exact"]) > Decimal(year["nopat"]["exact"]) for year in years[:5])
    assert all(Decimal(year["free_cash_flow"]["exact"]) < 0 for year in years[:5])


@pytest.mark.parametrize("out", [plain.OUT, negative.OUT], ids=["plain", "below nought"])
def test_operating_costs_are_revenue_less_operating_profit_in_every_forecast_year(out: Path) -> None:
    cases = json.loads(out.read_text(encoding="utf-8"))["whole"]["lab"]["views"]["cases"]
    seen = 0
    for case in cases.values():
        for year in case["forecast"]["years"]:
            costs = year["operating_costs"]
            with localcontext(Context(prec=200)):  # the engine keeps 50 digits: equal but for the last ones it wrote
                apart = Decimal(costs["exact"]) - (Decimal(year["revenue"]["exact"]) - Decimal(year["operating_profit"]["exact"]))
                assert abs(apart) * Decimal(10) ** 40 < Decimal(year["revenue"]["exact"])
            # written like the other money amounts of the year: as many decimals as revenue shows
            assert len(costs["text"].partition(".")[2]) == len(year["revenue"]["text"].partition(".")[2])
            seen += 1
    assert seen == 30
