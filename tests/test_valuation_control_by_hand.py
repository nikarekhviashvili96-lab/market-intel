"""The control calculation of PLAN-0018 T3 checks itself: tests/valuation_control/by_hand.py against the specification's
own identities, against its second way, and against the data file the engine will later be compared with."""

from __future__ import annotations

import importlib.util
import json
from collections.abc import Iterator
from decimal import Decimal, localcontext
from pathlib import Path
from types import ModuleType

import pytest

HERE = Path(__file__).parent


@pytest.fixture(autouse=True)
def own_precision() -> Iterator[None]:
    """The script sets 50 digits for the whole process when it is loaded; here that ends with each test."""
    with localcontext():
        yield


def by_hand() -> ModuleType:
    spec = importlib.util.spec_from_file_location("valuation_control_by_hand", HERE / "valuation_control" / "by_hand.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_a_flat_perpetuity_has_the_value_the_specification_gives() -> None:
    """SPEC-0027 §4k, identity 1: revenue 1,000 for ever, margin 20%, tax 25%, no growth, WACC 10%: 1,573.21 mid-year."""
    hand = by_hand()
    flat = {"wacc": Decimal("0.10"), "growth_forever": Decimal(0), "return_new_capital": Decimal("0.10"), "growth": Decimal(0),
            "margin_0": Decimal("0.20"), "margin": Decimal("0.20"), "tax_start": Decimal("0.25"), "tax_end": Decimal("0.25"),
            "sales_to_capital": Decimal(2), "revenue_0": Decimal(1000), "capital_0": Decimal(500), "cash": Decimal(0),
            "long_term_investments": Decimal(0), "debt": Decimal(0), "pension_deficit": Decimal(0), "preferred_shares": Decimal(0),
            "minority_interests": Decimal(0), "share_count": Decimal(100), "days": 0, "carry_rate": Decimal("0.10")}
    result = hand.value(flat)
    assert hand.shown(result["operating"], 2) == "1,573.21"
    assert hand.shown(result["per_share"], 2) == "15.73"


def test_a_loss_is_carried_and_pays_no_tax_until_it_is_used() -> None:
    hand = by_hand()
    rows = hand.value(hand.drivers(hand.COMPANIES["BA"])["cases"]["base"])["rows"]
    assert rows[0]["tax"] == 0 and rows[1]["tax"] == 0 and rows[2]["tax"] == 0  # two years of loss, then a profit smaller than the losses
    assert rows[3]["taxed"] == rows[3]["operating_income"] - (rows[2]["losses_opening"] - rows[2]["operating_income"])
    assert rows[4]["taxed"] == rows[4]["operating_income"]


def test_growth_and_rule_a_by_hand_are_the_specifications_own_examples() -> None:
    """§4b: a start of 25 with a growth for ever of 3; §4l: 65.5 held for five years; §4d, example A1 and A2 on a profit of 205.6395."""
    hand = by_hand()
    case = {"growth": Decimal("0.25"), "growth_forever": Decimal("0.03")}
    assert [hand.shown(hand.growth_of_year(case, t) * 100, 4) for t in range(1, 11)] == [
        "18.4000", "13.7800", "10.5460", "8.2822", "6.6975", "5.5883", "4.8118", "4.2683", "3.8878", "3.6214"]
    held = {"growth": Decimal("0.655"), "growth_forever": Decimal("0.03"), "held": 5}
    assert [hand.shown(hand.growth_of_year(held, t) * 100, 4) for t in range(1, 11)] == ["65.5000"] * 5 + ["46.7500", "33.6250", "24.4375", "18.0063", "13.5044"]
    profit, cost, forever = Decimal("205.6395"), Decimal("0.09"), Decimal("0.03")
    assert hand.shown(hand.falling_terminal(profit, cost, forever, Decimal("0.21")), 3) == "2,555.693"
    assert hand.shown(hand.falling_terminal(profit, cost, forever, Decimal("0.30")), 3) == "2,653.355"
    own = [Decimal(one) for one in ("0.12", "0.18", "0.21", "0.24", "0.40")]
    asked = {"own_returns": own, "growth_forever": forever, "wacc": cost}
    assert hand.first_return(asked, Decimal("0.33")) == Decimal("0.21") and hand.first_return(dict(asked, own_returns=own[1:]), Decimal("0.33")) is None


def test_the_second_and_the_third_way_give_the_same_value() -> None:
    hand = by_hand()
    for company in hand.COMPANIES.values():
        for case in hand.drivers(company)["cases"].values():
            result = hand.value(case)
            assert abs(hand.by_economic_profit(case, result) - result["operating"]) < Decimal("1e-30")
            assert abs(Decimal(repr(hand.like_a_spreadsheet(case))) - result["on_price_day"]) < Decimal("1e-9")


def test_the_data_file_is_what_the_calculation_gives() -> None:
    stored = json.loads((HERE / "fixtures" / "valuation_control.json").read_text(encoding="utf-8"))
    assert stored == json.loads(json.dumps(by_hand().fixture()))
    shown = {ticker: {name: case["results"]["value_per_share_price_day_shown"] for name, case in company["cases"].items()}
             for ticker, company in stored["companies"].items()}
    assert shown == {"MSFT": {"bear": "233.22", "base": "249.28", "bull": "262.81"}, "WMT": {"bear": "40.04", "base": "40.39", "bull": "42.36"},
                     "BA": {"base": "44.33"}}
