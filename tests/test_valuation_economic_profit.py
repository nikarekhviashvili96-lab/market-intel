"""Economic profit against the discounted cash flows (the owner, 2026-12-31: "Calculate it with the same timing of cash flows as the
DCF, so that both agree under the same assumptions, and test it"). The two are separate calculations: economic profit reads the
profits after tax, the capital and the rates (ingest/valuation/core.py, `by_economic_profit`) and never a cash flow or a terminal
value. Held against each other here for the control calculation's companies, an invented company of the site's sample, the
specification's hand example and a company worked by hand in this file."""

from __future__ import annotations

import json
from dataclasses import replace
from decimal import Decimal
from typing import Any

import pytest

from ingest.valuation import Settings, core, value
from ingest.valuation import lab as the_lab
from ingest.valuation.numbers import exact
from ingest.valuation_inputs.document import answer as service_answer
from tests import valuation_page_sample as sample
from tests.test_valuation_control import COMPANIES, asked
from tests.test_valuation_engine import VARIANTS, base, e2

D = Decimal
TINY = D("1e-30")  # of the value itself: both calculate with fifty digits
SAMPLE = json.loads(sample.OUT.read_text(encoding="utf-8"))["companies"]
KNOWN = sample.held()
# the owner's own values a case is valued with: none, typed years, the cost of capital and growth for ever moved, and a return
# on new capital above its cost
MINE: list[dict[str, Any]] = [
    {},
    {"base": {"years": {"growth": {"2": "31", "7": "-4"}, "margin": {"4": "12.5"}, "sales_to_capital": {"1": "0.9"}}}},
    {"shared": {"wacc_direct": "11.3", "growth_forever": "1.1"}},
    {"shared": {"growth_forever": "-1"}},
    {"shared": {"growth_forever": "0"}},
    {"shared": {"return_new_capital": "19"}},
    {"shared": {"wacc_direct": "6.2", "growth_forever": "3.9", "return_new_capital": "31"}, "bull": {"growth": "22", "margin": "48"}},
]


@pytest.fixture(autouse=True)
def _the_engines_own_arithmetic() -> Any:
    with exact():
        yield


def close(a: Decimal, b: Decimal) -> bool:
    return abs(a - b) <= abs(b) * TINY


def with_timing(mine: dict[str, Any], timing: str) -> dict[str, Any]:
    return {**mine, "shared": {**mine.get("shared", {}), "timing": timing}}


# ------------------------------------------------------------------------------------------ a company worked by hand
# Invented: capital of 1,000 at the start; two forecast years with a profit after tax of 200 and 230 and capital of 1,100 and 1,180 at
# their ends; a profit after tax of 240 in the year after; growth for ever 2%, return on new capital 12%, cost of capital 10%.
HAND = dict(capital_0=D(1000), profits=[D(200), D(230)], capital=[D(1100), D(1180)], profit_after=D(240), growth_forever=D("0.02"),
            return_new_capital=D("0.12"), cost_of_capital=D("0.10"))


def hand_cash_flows(middle: bool) -> Decimal:
    """The discounted cash flows, every step written out: profit less new capital; after year 2 a cash flow of
    240 x (1 - 2/12) = 200 for ever, worth 200 / (10% - 2%) = 2,500 a year before it arrives."""
    first, second, forever = D(200) - D(100), D(230) - D(80), D(2500)
    at_end = first / D("1.1") + second / D("1.21") + forever / D("1.21")
    return at_end * D("1.1").sqrt() if middle else at_end  # every cash flow half a year earlier


def test_the_company_worked_by_hand_at_the_end_of_each_year() -> None:
    got = core.by_economic_profit(**HAND, middle=False)
    # 1,000 in place; year 1 earns 200 against a cost of 10% of 1,000; year 2 earns 230 against 10% of 1,100
    assert close(got.in_years, D(100) / D("1.1") + D(120) / D("1.21"))
    # after year 2: 240 a year for ever is worth 2,400; each year's new capital of 240 x 2/12 = 40, growing, earns 12% against 10%:
    # 40 x (12% - 10%) / 10% = 8 of value a year, growing at 2%, worth 8 / (10% - 2%) = 100; less the 1,180 in place
    assert close(got.after, (D(2400) + D(100) - D(1180)) / D("1.21"))
    assert got.capital == D(1000) and close(got.total, hand_cash_flows(False)) and close(got.total, D(2760) / D("1.21"))
    assert abs(got.total - D("2280.9917")) < D("0.0001")


def test_the_company_worked_by_hand_at_the_middle_of_each_year() -> None:
    got = core.by_economic_profit(**HAND, middle=True)
    half = D("1.1").sqrt() - 1  # the cost of capital of half a year
    # year 1: 200 at its middle, charged for the first half on 1,000 (at the middle) and for the second on 1,100 (at the end)
    first = (D(200) - half * D(1000)) / D("1.1").sqrt() - half * D(1100) / D("1.1")
    second = (D(230) - half * D(1100)) / (D("1.1") * D("1.1").sqrt()) - half * D(1180) / D("1.21")
    assert close(got.in_years, first + second)
    assert close(got.after, (D(2500) * D("1.1").sqrt() - D(1180)) / D("1.21"))
    assert got.capital == D(1000) and close(got.total, hand_cash_flows(True))
    assert abs(got.total - D("2392.3243")) < D("0.0001")


def test_capital_that_earns_exactly_its_cost_is_worth_its_book_value_in_both_timings() -> None:
    """What the half-year charge is for: no return above the cost, no value above the capital in place."""
    half = D("1.1").sqrt() - 1
    middle_profit = half * D(1000) + half * D(1000) / D("1.1").sqrt()  # the two half-year charges, as of the year's middle
    for middle, profit in ((False, D(100)), (True, middle_profit)):
        got = core.by_economic_profit(D(1000), [profit] * 3, [D(1000)] * 3, profit, D(0), D(0), D("0.10"), middle)
        assert abs(got.in_years) < TINY and abs(got.after) < D("1e-25") and close(got.total, D(1000))


# ------------------------------------------------------------------------------ the control calculation's companies
@pytest.mark.parametrize("timing", ["middle", "end"])
@pytest.mark.parametrize("mine", MINE)
@pytest.mark.parametrize("ticker", ["MSFT", "WMT", "BA"])
def test_economic_profit_is_the_discounted_cash_flows_in_every_case(ticker: str, mine: dict[str, Any], timing: str) -> None:
    got = value(replace(asked(COMPANIES[ticker]), settings=Settings(searches=False, lab=["views"]), document=with_timing(mine, timing)))
    seen = 0
    for name, case in got.cases.items():
        if case.per_share_price_day is None:
            continue
        seen += 1
        by = the_lab.by_profit(case)
        used = case.operating.mid_year if timing == "middle" else case.operating.year_end
        assert case.inputs["timing"].used == timing and case.operating.used == used
        assert close(by.total, used.exact), (name, by.total - used.exact)
        assert close(by.capital + by.in_years + by.after, by.total)
        shown = got.lab["views"]["cases"][name]["economic_profit"]
        assert shown["timing"] == timing and shown["agrees"] is True and abs(shown["apart"].exact) < D("1e-25")
        assert abs(shown["value"].exact - case.per_share_price_day.exact) < D("1e-25")
        assert shown["value"].text == case.per_share_price_day.text == shown["discounted_cash_flows"].text
    assert seen == len(COMPANIES[ticker]["cases"])


def test_microsoft_and_walmart_to_the_cent() -> None:
    want = {"MSFT": {"bear": "233.22", "base": "249.28", "bull": "262.81"}, "WMT": {"bear": "40.04", "base": "40.39", "bull": "42.36"}}
    for ticker, cases in want.items():
        got = value(replace(asked(COMPANIES[ticker]), settings=Settings(searches=False, lab=["views"])))
        views = got.lab["views"]
        assert {name: views["cases"][name]["economic_profit"]["value"].text for name in cases} == cases
        entry = next(bar for bar in views["football_field"] if bar["id"] == "economic_profit")
        assert entry["middle"].text == cases["base"] == entry["figures"]["discounted_cash_flows"].text
        assert entry["figures"]["timing"] == entry["figures"]["base_timing"] == "middle" and entry["figures"]["apart"].text == "0.00"
    # the figure this entry showed before, every year counted at its end, is still there under its own name
    field = value(replace(asked(COMPANIES["MSFT"]), settings=Settings(searches=False, lab=["views"]))).lab["views"]["football_field"]
    assert next(bar for bar in field if bar["id"] == "economic_profit")["figures"]["at_year_end"].text == "236.88"


def test_a_return_on_new_capital_above_its_cost_adds_value_after_the_forecast_in_both_calculations() -> None:
    plain = value(replace(asked(COMPANIES["MSFT"]), settings=Settings(searches=False), document={"shared": {"return_new_capital": "11"}})).cases["base"]
    above = value(replace(asked(COMPANIES["MSFT"]), settings=Settings(searches=False), document={"shared": {"return_new_capital": "19"}})).cases["base"]
    assert above.inputs["return_new_capital"].used.exact > above.cost_of_capital.wacc.exact
    assert the_lab.by_profit(above).after > the_lab.by_profit(plain).after and the_lab.by_profit(above).in_years == the_lab.by_profit(plain).in_years
    assert close(the_lab.by_profit(above).total, above.operating.used.exact) and above.operating.used.exact > plain.operating.used.exact


# --------------------------------------------------------------------------------- the two are separate calculations
def test_economic_profit_reads_no_cash_flow_and_no_terminal_value() -> None:
    """Every figure of the discounted cash flows replaced by nonsense: economic profit does not move, so it is no copy of them."""
    case = value(replace(asked(COMPANIES["MSFT"]), settings=Settings(searches=False))).cases["base"]
    nonsense = case.years[0].growth
    years = tuple(replace(line, fcff=nonsense, reinvestment=nonsense, present_value_year_end=nonsense, present_value_mid_year=nonsense,
                          factor_year_end=nonsense, factor_mid_year=nonsense, economic_profit=nonsense) for line in case.years)
    terminal = replace(case.terminal, fcff=nonsense, value=nonsense, reinvestment=nonsense, present_value_year_end=nonsense, present_value_mid_year=nonsense)
    emptied = replace(case, years=years, terminal=terminal, operating=replace(case.operating, year_end=nonsense, mid_year=nonsense, used=nonsense),
                      economic_profit=replace(case.economic_profit, returns_above_cost=nonsense, total=nonsense))
    assert the_lab.by_profit(emptied) == the_lab.by_profit(case)


@pytest.mark.parametrize("broken", ["terminal", "forecast", "factor"])
def test_a_fault_in_the_discounted_cash_flows_shows_as_a_difference(broken: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """A fault put into the cash flows' side on purpose: the two then differ, and the entry says so in figures."""
    whole = {"terminal": core.terminal, "forecast": core.forecast, "factor": core.factor}[broken]

    def terminal(*args: Any) -> Any:
        good = whole(*args)
        return replace(good, value=good.value * D("1.001"))

    def forecast(*args: Any) -> Any:
        rows, losses = whole(*args)
        return [replace(row, fcff=row.fcff * D("1.05")) for row in rows], losses

    def factor(rate: Decimal, years: Any) -> Decimal:
        return whole(rate, years) * (D("0.999") if D(years) % 1 != 0 else 1)  # the mid-year factors alone

    if broken == "terminal":  # Microsoft's return on new capital falls slowly (§4d, rule A): its terminal value is the sum
        broken, whole = "terminal_fading", core.terminal_fading
    monkeypatch.setattr(core, broken, {"terminal_fading": terminal, "terminal": terminal, "forecast": forecast, "factor": factor}[broken])
    got = value(replace(asked(COMPANIES["MSFT"]), settings=Settings(searches=False, lab=["views"])))
    shown = got.lab["views"]["cases"]["base"]["economic_profit"]
    assert shown["agrees"] is False and shown["apart"].text != "0.00"
    assert shown["discounted_cash_flows"].text == got.cases["base"].per_share_price_day.text != shown["value"].text


# ------------------------------------------------------------------------------- the specification's hand example
@pytest.mark.parametrize("timing", ["middle", "end"])
@pytest.mark.parametrize("changes", VARIANTS)
@pytest.mark.parametrize("years", [3, 10])
def test_the_hand_example_of_the_specification(changes: Any, years: int, timing: str) -> None:
    case = base(e2(*changes, ("timing", timing), settings=Settings(years=years, growth_years=min(5, years), money_digits=3)))
    assert close(the_lab.by_profit(case).total, case.operating.used.exact)
    if timing == "end":  # and the engine's own year-end figure, which stays as it was
        assert close(the_lab.by_profit(case).total, case.economic_profit.total.exact)


# ------------------------------------------------------------------------------ invented companies, by the service
@pytest.mark.parametrize("timing", ["middle", "end"])
@pytest.mark.parametrize("mine", MINE)
def test_an_invented_company_through_the_service(mine: dict[str, Any], timing: str) -> None:
    got = service_answer({**SAMPLE["ZZFORG"]["request"], "settings": {"searches": False, "lab": ["views"]}, "values": with_timing(mine, timing)}, KNOWN)
    assert not got["answer"]["refusals"], got["answer"]["refusals"]
    for name in ("bear", "base", "bull"):
        case, shown = got["answer"]["cases"][name], got["lab"]["views"]["cases"][name]["economic_profit"]
        assert shown["timing"] == timing and shown["agrees"] is True
        assert abs(D(shown["value"]["exact"]) - D(case["per_share_price_day"]["exact"])) < D("1e-25"), name
        assert shown["value"]["text"] == case["per_share_price_day"]["text"]
        parts = [D(shown[key]["exact"]) for key in ("capital_invested", "returns_in_forecast_years", "returns_after_forecast")]
        assert close(sum(parts), D(shown["operating_assets"]["exact"])) and close(D(shown["operating_assets"]["exact"]), D(case["operating"]["used"]["exact"]))
    entry = next(bar for bar in got["lab"]["views"]["football_field"] if bar["id"] == "economic_profit")
    assert entry["middle"]["text"] == got["answer"]["cases"]["base"]["per_share_price_day"]["text"] and entry["figures"]["timing"] == timing
