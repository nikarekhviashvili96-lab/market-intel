"""The valuation engine (SPEC-0027 §4b to §4m, PLAN-0018 T1, first spell).

The identities of §4k as far as the first spell's parts allow, and the hand examples of the specification to the
last shown digit. Every expected figure below is copied from SPEC-0027; none was taken from the engine.
"""
from __future__ import annotations

import ast
import pathlib
from decimal import Decimal as D

import pytest

from ingest.valuation import (
    Figures,
    InputValue,
    Request,
    Settings,
    Shares,
    core,
    numbers,
    to_plain,
    value,
    values_from_document,
)

PACKAGE = pathlib.Path(__file__).resolve().parents[1] / "ingest" / "valuation"


# ---------------------------------------------------------------------------------------------------------------
# The second example of §4k: three forecast years. Its cost of capital of 9% and cost of equity of 10% are made
# here from parts that give them exactly: 4% + 1.2 × 5% = 10%; 0.8 × 10% + 0.2 × 6.25% × 0.8 = 9%.
# ---------------------------------------------------------------------------------------------------------------
E2_SHARED = {
    "risk_free": "4", "equity_premium": "5", "beta_unlevered": "1", "tax_capital": "20", "debt_weight": "20",
    "debt_spread": "2.25", "tax_start": "25", "tax_end": "25",
    "cash": "200", "long_term_investments": "0", "debt": "500", "pension_deficit": "0", "preferred_shares": "0",
    "minority_interests": "50",
}
E2_DRIVERS = {"growth": "10", "margin": "20", "sales_to_capital": "2.0"}
# the example holds the return on new capital at 12% whatever the cost of capital is: a setting of the examples
E2_SETTINGS = Settings(years=3, growth_years=3, growth_held=3, money_digits=3, return_new_capital="12")


def e2_figures(**over):
    base = dict(
        revenue="1000", operating_margin="20", invested_capital="500", balance_day="2026-01-01",
        price_day="2026-05-01",  # 120 days later
        shares=Shares(cover="100", cover_day="2026-01-20", diluted_average="100", basic_average="100"),
    )
    base.update(over)
    return Figures(**base)


def suggestions(shared, drivers, per_case=None):
    out = [InputValue(i, v) for i, v in shared.items()]
    for case in ("bear", "base", "bull"):
        for i, v in {**drivers, **((per_case or {}).get(case, {}))}.items():
            out.append(InputValue(i, v, case=case))
    return out


def mine(*items):
    """(id, value), (id, value, case) or (id, value, case, year)."""
    out = []
    for item in items:
        i, v = item[0], item[1]
        case = item[2] if len(item) > 2 else "all"
        year = item[3] if len(item) > 3 else None
        out.append(InputValue(i, v, whose="mine", case=case, year=year))
    return out


def e2(*changes, figures=None, settings=E2_SETTINGS, shared=None, per_case=None, drop=()):
    s = {k: v for k, v in {**E2_SHARED, **(shared or {})}.items() if k not in drop}
    drivers = {k: v for k, v in E2_DRIVERS.items() if k not in drop}
    values = suggestions(s, drivers, per_case) + mine(*changes)
    return value(Request(figures=figures or e2_figures(), values=tuple(values), settings=settings))


def base(answer):
    case = answer.cases["base"]
    assert case.refusals == (), case.refusals
    return case


# ------------------------------------------------------------------------------------------- the rounding rule
def test_one_rounding_rule_half_away_from_zero():
    assert numbers.text(D("0.125"), 2) == "0.13"
    assert numbers.text(D("-0.125"), 2) == "\u22120.13"
    assert numbers.text(D("0.135"), 2) == "0.14"
    assert numbers.text(D("2.5"), 0) == "3"
    assert numbers.text(D("-2.5"), 0) == "\u22123"
    assert numbers.text(D("1.005"), 2) == "1.01"  # exact decimal, where a binary float would give 1.00
    assert numbers.text(D("1234567.891"), 2) == "1,234,567.89"
    assert numbers.text(D("-0.004"), 2) == "0.00"  # never "minus zero"
    assert numbers.text(D("8.4237"), 2, signed=True) == "+8.42"
    assert numbers.text(D("-3.4068"), 2, signed=True) == "\u22123.41"
    assert numbers.text(D("0"), 1, signed=True) == "0.0"


def test_every_number_of_the_answer_carries_exact_value_and_text():
    plain = to_plain(e2())
    seen = []

    def walk(node):
        if isinstance(node, dict):
            if set(node) == {"exact", "text"}:
                seen.append(node)
                assert isinstance(node["exact"], str) and isinstance(node["text"], str)
                D(node["exact"])
                return
            for v in node.values():
                walk(v)
        elif isinstance(node, (list, tuple)):
            for v in node:
                walk(v)
        else:
            assert not isinstance(node, (float, D)), node  # a bare number never leaves the engine

    walk(plain)
    assert len(seen) > 100


# ------------------------------------------------------------------------- identity 1: a flat perpetuity by hand
def test_identity_1_flat_perpetuity():
    a = e2(("growth", "0", "base"), ("wacc_direct", "10"), ("growth_forever", "0"),
           settings=Settings(years=10, growth_years=5, money_digits=2))
    c = base(a)
    assert c.years[0].nopat.text == "150.00"
    assert c.operating.year_end.text == "1,500.00"
    assert c.operating.mid_year.text == "1,573.21"
    assert c.operating.used.text == "1,573.21"  # the middle of the year is the suggestion
    end = base(e2(("growth", "0", "base"), ("wacc_direct", "10"), ("growth_forever", "0"), ("timing", "end"),
                  settings=Settings(years=10, growth_years=5, money_digits=2)))
    assert end.operating.used.text == "1,500.00"


# ------------------------------------------------------------------------------- the second example, by hand
def test_second_example_every_shown_figure():
    c = base(e2())
    assert c.cost_of_capital.wacc.exact == D("9") and c.cost_of_capital.cost_of_equity.exact == D("10")
    rows = [(y.revenue.text, y.ebit.text, y.nopat.text, y.reinvestment.text, y.fcff.text, y.factor_year_end.text,
             y.present_value_year_end.text) for y in c.years]
    assert rows == [
        ("1,100.000", "220.000", "165.000", "50.000", "115.000", "0.917431", "105.505"),
        ("1,210.000", "242.000", "181.500", "55.000", "126.500", "0.841680", "106.473"),
        ("1,331.000", "266.200", "199.650", "60.500", "139.150", "0.772183", "107.449"),
    ]
    t = c.terminal
    assert t.nopat.exact == D("205.6395")
    assert numbers.text(t.reinvestment.exact, 4) == "51.4099"
    assert numbers.text(t.fcff.exact, 4) == "154.2296"
    assert t.value.text == "2,570.494"
    assert t.present_value_year_end.text == "1,984.893"
    assert c.operating.year_end.text == "2,304.319"
    assert t.share.text == "86.1"
    assert c.operating.mid_year.text == "2,405.780"
    assert c.equity.text == "2,055.780"
    assert c.per_share_balance_day.text == "20.56"
    assert numbers.text(c.per_share_balance_day.exact, 4) == "20.5578"
    assert c.per_share_price_day.text == "21.21"


def test_second_example_by_economic_profit():
    c = base(e2())
    ep = c.economic_profit
    assert [y.economic_profit.text for y in c.years] == ["120.000", "132.000", "145.200"]
    assert ep.capital_invested.text == "500.000"
    assert ep.total.text == "2,304.319"
    with numbers.exact():
        assert ep.capital_invested.exact + ep.returns_above_cost.exact == ep.total.exact


# -------------------------------------------- the third example: a loss carried and used, the tax rate moving
E3_SETTINGS = Settings(years=5, growth_years=5, money_digits=3)
E3_GROWTH = [("growth", g, "base", t) for t, g in enumerate(["20", "20", "15", "10", "5"], start=1)]


def e3(*changes):
    return e2(*E3_GROWTH, ("wacc_direct", "10"), *changes, settings=E3_SETTINGS,
              figures=e2_figures(operating_margin="-10", invested_capital="400"),
              shared={"tax_start": "15", "tax_end": "21"}, per_case={"base": {"margin": "15"}},
              drop=("return_new_capital",))


def test_third_example_loss_carried_and_used():
    c = base(e3())
    got = [(y.revenue.text, y.margin.text, y.ebit.text, y.loss_carried_opening.text, y.taxed_profit.text,
            y.tax_rate.text, y.tax.text, y.reinvestment.text, y.fcff.text, y.factor_year_end.text,
            y.present_value_year_end.text) for y in c.years]
    m = "\u2212"
    assert got == [
        ("1,200.000", m + "5.0", m + "60.000", "0.000", "0.000", "15.0", "0.000", "100.000", m + "160.000",
         "0.909091", m + "145.455"),
        ("1,440.000", "0.0", "0.000", "60.000", "0.000", "16.5", "0.000", "120.000", m + "120.000", "0.826446",
         m + "99.174"),
        ("1,656.000", "5.0", "82.800", "60.000", "22.800", "18.0", "4.104", "108.000", m + "29.304", "0.751315",
         m + "22.017"),
        ("1,821.600", "10.0", "182.160", "0.000", "182.160", "19.5", "35.521", "82.800", "63.839", "0.683013",
         "43.603"),
        ("1,912.680", "15.0", "286.902", "0.000", "286.902", "21.0", "60.249", "45.540", "181.113", "0.620921",
         "112.457"),
    ]
    t = c.terminal
    assert t.nopat.text == "233.452" and t.fcff.text == "163.417"
    assert t.value.text == "2,334.522" and t.present_value_year_end.text == "1,449.554"
    assert c.operating.year_end.text == "1,338.969"
    assert c.operating.mid_year.text == "1,404.323"
    assert t.share.text == "108.3"
    assert t.losses_left.exact == 0
    assert [y.economic_profit.text for y in c.years] == [m + "100.000", m + "50.000", "16.696", "73.839", "145.573"]
    assert c.years[-1].invested_capital.text == "856.340"
    assert c.economic_profit.total.text == "1,338.969"


def test_identity_6_return_on_new_capital_equal_to_wacc():
    shown, divided = [], set()
    for g in ("0", "2", "3"):
        t = base(e3(("growth_forever", g))).terminal
        shown.append(t.value.text)
        divided.add(numbers.text(t.value.exact / (1 + D(g) / 100), 12))
        # TV = EBIT(10) x (1 + g) x (1 - tax) / WACC exactly
        assert abs(t.value.exact - D("286.902") * (1 + D(g) / 100) * D("0.79") / D("0.10")) < D("1e-30")
    assert shown == ["2,266.526", "2,311.856", "2,334.522"]
    assert divided == {"2,266.525800000000"}


def test_losses_still_carried_after_the_last_year_are_named():
    c = base(e2(("margin", "-5", "base"), figures=e2_figures(operating_margin="-5")))
    assert c.terminal.losses_left.exact == D("55") + D("60.5") + D("66.55")
    assert all(y.tax.exact == 0 for y in c.years)
    assert any(w.id == "losses_carried" and w.case == "base" for w in c.warnings)


# ---------------------------------------------------------------------------------- the cost of capital, §4c
def test_cost_of_capital_hand_example_8_42():
    c = base(e2(shared={"risk_free": "4.50", "equity_premium": "4.60", "beta_unlevered": "0.90",
                        "tax_capital": "21", "debt_weight": "20", "debt_spread": "0.89"}))
    k = c.cost_of_capital
    assert k.beta.text == "1.0778" and k.beta.exact == D("1.07775")
    assert k.cost_of_equity.text == "9.46"
    assert k.cost_of_debt.text == "5.39"
    assert c.inputs["equity_weight"].used.exact == D("80") and c.inputs["equity_weight"].origin == "suggestion"
    assert k.wacc.text == "8.42" and k.wacc.exact == D("8.417740")
    assert k.direct is False and k.carried_at.text == "9.46"


def test_cost_of_debt_floor_is_the_higher_of_the_two_stand_ins():
    # §4c, operating income zero or below: the higher of the effective rate and risk-free + the BBB spread
    assert core.cost_of_debt_stand_in(D("0.031"), D("0.045"), D("0.0111")) == (D("0.0561"), "risk_free_plus_bbb")
    assert core.cost_of_debt_stand_in(D("0.07"), D("0.045"), D("0.0111")) == (D("0.07"), "effective_rate")
    assert core.cost_of_debt_stand_in(None, D("0.045"), D("0.0111")) == (D("0.0561"), "risk_free_plus_bbb")


# ----------------------------------------------------------------------------------- identities 2, 3, 4, 5, 8
VARIANTS = [
    (),
    (("growth", "25", "base"),),
    (("margin", "-8", "base"), ("sales_to_capital", "0.7", "base")),
    (("wacc_direct", "13.7"), ("growth_forever", "-1.5"), ("return_new_capital", "4")),
    (("growth", "-12", "base"), ("tax_start", "0"), ("tax_end", "38")),
    (("growth", "40", "base", 2), ("margin", "55", "base", 3), ("sales_to_capital", "9", "base", 1)),
]


@pytest.mark.parametrize("changes", VARIANTS)
@pytest.mark.parametrize("years", [3, 10])
def test_identity_2_dcf_equals_economic_profit(changes, years):
    c = base(e2(*changes, settings=Settings(years=years, growth_years=min(5, years), money_digits=3)))
    dcf, ep = c.operating.year_end.exact, c.economic_profit.total.exact
    with numbers.exact():
        assert abs(dcf - ep) <= abs(dcf) * D("1e-9")
        assert abs(dcf - ep) <= abs(dcf) * D("1e-30")  # in fact to the engine's own precision


def test_identity_2_no_debt_no_cash_three_methods_one_number():
    c = base(e2(("wacc_direct", "9"), settings=Settings(years=10, growth_years=5, money_digits=3),
                shared={"cash": "0", "debt": "0", "minority_interests": "0", "debt_weight": "0"}))
    w = D("0.09")
    g = c.inputs["growth_forever"].used.exact / 100
    dividends = [y.fcff.exact for y in c.years]  # free cash flow is paid out as the dividend
    income = [y.nopat.exact for y in c.years]  # no debt: net income is the operating profit after tax
    with numbers.exact():
        ddm = core.dividend_discount(dividends, c.terminal.fcff.exact, w, g)
        ri = core.residual_income_on_equity(D("500"), income, dividends, c.terminal.fcff.exact, w, g)
        dcf = c.operating.year_end.exact
        assert abs(ddm - dcf) <= dcf * D("1e-30")
        assert abs(ri - dcf) <= dcf * D("1e-30")
    assert c.equity.exact == c.operating.used.exact  # no debt and no cash: the firm is the equity


def test_the_other_hand_figures_of_the_specification_that_these_parts_already_give():
    """The values only. The functions that will hand them out — the effect of each change (§4m, d), the "as if"
    value (§4l) and the gain taken out of operating income (§4b, f) — are the next spells'."""
    parts = {"risk_free": "4.50", "equity_premium": "4.60", "beta_unlevered": "0.90", "tax_capital": "21",
             "debt_weight": "20", "debt_spread": "0.89"}
    assert base(e2(shared=parts)).per_share_balance_day.text == "23.12"  # (a), at 8.418%
    changed = e2(("beta_unlevered", "1.10"), ("equity_premium", "5.00"), ("debt_weight", "30"), shared=parts)
    assert base(changed).per_share_balance_day.text == "18.45"  # (a), at 9.581%
    grown = base(e2(("growth", "25", "base"))).per_share_balance_day
    direct = base(e2(("wacc_direct", "10"))).per_share_balance_day
    both = base(e2(("growth", "25", "base"), ("wacc_direct", "10"))).per_share_balance_day
    assert [numbers.text(x.exact, 4) for x in (grown, direct, both)] == ["28.9815", "17.1510", "24.0191"]  # (d)
    assert (grown.text, direct.text, both.text) == ("28.98", "17.15", "24.02")
    held = base(e2(("margin", "15", "base"), figures=e2_figures(operating_margin="15")))
    assert numbers.text(held.per_share_balance_day.exact, 4) == "14.1809"  # (f)
    fast = base(e2(("growth", "40", "base")))  # §4l by hand
    assert [y.revenue.text for y in fast.years] == ["1,400.000", "1,960.000", "2,744.000"]
    assert [y.fcff.text for y in fast.years] == ["10.000", "14.000", "19.600"]
    assert (fast.terminal.value.text, fast.operating.year_end.text, fast.operating.mid_year.text) == (
        "5,299.350", "4,128.163", "4,309.929")
    assert fast.per_share_balance_day.text == "39.60"
    wide = e2_figures(operating_margin="30")
    assert base(e2(("margin", "30", "base"), figures=wide)).per_share_balance_day.text == "33.31"
    assert base(e2(("growth", "40", "base"), ("margin", "30", "base"),
                   figures=wide)).per_share_balance_day.text == "64.92"


@pytest.mark.parametrize("changes", VARIANTS)
def test_identity_3_mid_year_over_year_end_is_exactly_the_half_year_factor(changes):
    c = base(e2(*changes))
    w = c.cost_of_capital.wacc.exact / 100
    with numbers.exact():
        factor = (1 + w) ** D("0.5")
        ratio = c.operating.mid_year.exact / c.operating.year_end.exact
        assert abs(ratio - factor) < D("1e-40")


@pytest.mark.parametrize("changes", VARIANTS + [(("debt", "-30"), ("pension_deficit", "77.777"),
                                                 ("preferred_shares", "12.345"), ("share_count", "97.3"))])
def test_identity_4_the_bridge_adds_up(changes):
    c = base(e2(*changes))
    with numbers.exact():
        total = sum((line.amount.exact if line.sign == "+" else -line.amount.exact) for line in c.bridge
                    if line.sign in "+-")
    assert total == c.equity.exact
    assert [line.step for line in c.bridge] == [1, 2, 3, 4, 5, 6, 7, 8]
    with numbers.exact():
        assert abs(c.per_share_balance_day.exact * c.shares.exact - c.equity.exact) < D("1e-40")
    # to the cent: the shown lines, added, give the shown equity
    cents = sum((D(1) if line.sign == "+" else D(-1)) * line.amount.exact for line in c.bridge if line.sign in "+-")
    assert numbers.text(cents, 2) == numbers.text(c.equity.exact, 2)


def test_operating_leases_are_shown_and_not_taken_off():
    c = base(e2())
    lease = [line for line in c.bridge if line.step == 5][0]
    assert lease.sign == "not taken off"
    assert c.equity.exact == base(e2(figures=e2_figures(operating_lease_liabilities="900"))).equity.exact


def test_identity_5_zero_growth_needs_no_capital():
    zero = [("growth", "0", "base"), ("growth_forever", "0")]
    a = base(e2(*zero))
    assert all(y.reinvestment.exact == 0 for y in a.years)
    assert a.terminal.reinvestment.exact == 0
    b = base(e2(*zero, ("sales_to_capital", "0.3", "base"), ("return_new_capital", "37")))
    c = base(e2(*zero, ("sales_to_capital", "15", "base"), ("return_new_capital", "0")))  # g / R is not asked
    assert a.operating.used.exact == b.operating.used.exact == c.operating.used.exact
    assert a.per_share_price_day.exact == b.per_share_price_day.exact


def test_identity_8_direction():
    low, high = base(e2(("wacc_direct", "8"))), base(e2(("wacc_direct", "9.5")))
    assert all(y.fcff.exact > 0 for y in low.years)
    assert high.operating.used.exact < low.operating.used.exact
    assert base(e2(("margin", "22", "base"))).operating.used.exact > base(e2()).operating.used.exact


# ------------------------------------------------------------------- Bear, Base and Bull, identity 10 in part
def test_three_cases_under_their_own_names_never_sorted():
    # more growth at a loss: Bull comes out below Base, and Bear above Base
    a = e2(figures=e2_figures(operating_margin="-10"),
           per_case={"bear": {"growth": "0", "margin": "-10"}, "base": {"growth": "10", "margin": "-10"},
                     "bull": {"growth": "30", "margin": "-10"}})
    assert list(a.cases) == ["bear", "base", "bull"]
    v = {name: case.per_share_balance_day.exact for name, case in a.cases.items()}
    assert v["bull"] < v["base"] < v["bear"]
    assert a.cases["bull"].inputs["growth"].used.exact == D("30")
    assert a.cases["bear"].name == "bear" and a.cases["bull"].name == "bull"


def test_no_probability_and_no_blend_in_the_answer():
    plain = to_plain(e2())
    for case in plain["cases"].values():  # the average of a path of growth is no blend of values (SPEC-0027 §4b)
        del case["growth_average"], case["growth_line"]
    text = repr(plain).lower()
    for word in ("probab", "expected", "weighted", "average"):
        assert word not in text


# -------------------------------------------------------------------------------- which value wins, §4m rules
def test_rule_8_case_value_beats_value_for_all_beats_suggestion():
    a = e2(("tax_end", "30"), ("tax_end", "35", "bull"))
    got = {n: (c.inputs["tax_end"].used.exact, c.inputs["tax_end"].origin, c.inputs["tax_end"].scope)
           for n, c in a.cases.items()}
    assert got == {"bear": (D("30"), "mine", "all three"), "base": (D("30"), "mine", "all three"),
                   "bull": (D("35"), "mine", "bull")}
    assert a.cases["bull"].inputs["tax_end"].suggestion.exact == D("25")
    assert base(e2()).inputs["tax_end"].origin == "suggestion"
    assert a.cases["bull"].terminal.nopat.exact == D("266.2") * D("1.03") * D("0.65")


def test_rule_2_wacc_direct_beats_the_parts_and_is_carried_at_the_cost_of_equity_as_ever():
    # example (b) of §4m: 8.00% set directly
    c = base(e2(("wacc_direct", "8")))
    # SPEC-0027 prints 106.482 for the first year; 115 / 1.08 = 106.48148..., which the one rounding rule shows
    # as 106.481. The other figures of the example agree to the last digit, so this is a slip of the hand there.
    assert c.years[0].fcff.exact == D("115") and c.years[0].present_value_year_end.exact * D("1.08") == D("115")
    assert [y.present_value_year_end.text for y in c.years] == ["106.481", "108.453", "110.462"]
    assert c.terminal.value.text == "3,084.593" and c.terminal.present_value_year_end.text == "2,448.649"
    assert c.operating.year_end.text == "2,774.046" and c.operating.mid_year.text == "2,882.873"
    assert c.per_share_balance_day.text == "25.33"
    # One rule (the owner, 2026-12-31): carried at the parts' cost of equity of 10%, as without a cost set directly; at 8.00% it was 25.98
    assert c.per_share_price_day.text == "26.13"
    k = c.cost_of_capital
    assert k.direct is True and k.carried_at.exact == k.cost_of_equity.exact == D("10") and k.wacc_parts.exact == D("9")
    # so the cost of capital set at what the parts give is the value of the parts
    assert base(e2(("wacc_direct", "9"))).per_share_price_day.exact == base(e2()).per_share_price_day.exact
    assert k.line == ("The cost of capital is set directly at 8.00%. The parts below do not make it; they would give 9.00%. "
                      "Their cost of equity, 10.00%, still carries the value from the balance-sheet day to the day of the "
                      "price, as it does when the cost of capital is not set directly.")
    # a part changed while it is set is kept and moves no value at the balance-sheet day; it moves only the rate of carrying
    d = base(e2(("wacc_direct", "8"), ("beta_unlevered", "1.7")))
    assert d.inputs["beta_unlevered"].used.exact == D("1.7") and d.inputs["beta_unlevered"].origin == "mine"
    assert d.per_share_balance_day.exact == c.per_share_balance_day.exact
    assert d.cost_of_capital.carried_at.exact == d.cost_of_capital.cost_of_equity.exact != D("10")
    assert base(e2()).cost_of_capital.line is None


def test_example_b_with_the_parts_of_4c_is_carried_at_their_cost_of_equity():
    """SPEC-0027 §4m, example (b), and AC-2721: 8.00% set directly over the parts of §4c; 26.09 on the day of the price, 120 days later."""
    parts = {"risk_free": "4.50", "equity_premium": "4.60", "beta_unlevered": "0.90", "tax_capital": "21",
             "debt_weight": "20", "debt_spread": "0.89"}
    c = base(e2(("wacc_direct", "8"), shared=parts))
    k = c.cost_of_capital
    assert c.days_carried == 120 and c.per_share_balance_day.text == "25.33"
    assert numbers.text(k.cost_of_equity.exact, 3) == "9.458" and k.carried_at.exact == k.cost_of_equity.exact
    assert c.per_share_price_day.text == "26.09"  # not 25.98, which 8.00% would give
    assert k.line == ("The cost of capital is set directly at 8.00%. The parts below do not make it; they would give 8.42%. "
                      "Their cost of equity, 9.46%, still carries the value from the balance-sheet day to the day of the "
                      "price, as it does when the cost of capital is not set directly.")
    # the risk-free rate from 4.50% to 4.00% moves nothing at the balance-sheet day, and the carrying alone after it
    lower = base(e2(("wacc_direct", "8"), ("risk_free", "4.00"), shared=parts))
    assert lower.per_share_balance_day.exact == c.per_share_balance_day.exact
    assert lower.per_share_price_day.text == "26.05"  # by hand: 4.00% + 1.07775 x 4.60% = 8.958%; 25.3287 x 1.08958^(120 / 365)
    # at 2.50% the suggested growth for ever falls to 2.50% with it, and that does move the value
    low = base(e2(("wacc_direct", "8"), ("risk_free", "2.50"), shared=parts))
    assert low.inputs["growth_forever"].used.exact == D("2.5") and low.per_share_balance_day.exact != c.per_share_balance_day.exact


def test_rule_8_wacc_direct_for_one_case_alone():
    a = e2(("wacc_direct", "8", "bull"))
    assert a.cases["bull"].cost_of_capital.direct is True
    assert a.cases["base"].cost_of_capital.direct is False
    assert a.cases["base"].per_share_balance_day.text == "20.56"
    assert a.cases["bull"].per_share_balance_day.text == "25.33"


def test_no_part_is_needed_when_the_cost_of_capital_is_set_directly():
    c = base(e2(("wacc_direct", "8"), drop=("beta_unlevered", "equity_premium", "debt_spread", "debt_weight")))
    # no part, so no cost of equity: carried at the cost set directly
    assert c.per_share_price_day.text == "25.98" and c.cost_of_capital.wacc_parts is None and c.cost_of_capital.carried_at.exact == D("8")
    assert "8.00%" in c.cost_of_capital.line and "no cost of equity" in c.cost_of_capital.line  # and the line says so (§4m, rule 2)


def test_rule_3_weights_one_follows_both_must_add_up():
    c = base(e2(("debt_weight", "30")))
    assert c.inputs["equity_weight"].used.exact == D("70") and c.inputs["equity_weight"].origin == "follows"
    assert c.inputs["relever_debt_weight"].used.exact == D("30")
    assert c.inputs["relever_debt_weight"].origin == "follows"
    c = base(e2(("equity_weight", "60")))
    assert c.inputs["debt_weight"].used.exact == D("40") and c.inputs["debt_weight"].origin == "follows"
    a = e2(("debt_weight", "30"), ("equity_weight", "60"))
    r = a.cases["base"].refusals
    assert [(x.id, x.sentence) for x in r] == [
        ("debt_weight", "The weights of debt and equity add up to 90.0%, not 100%.")]
    assert a.cases["base"].per_share_balance_day is None and a.cases["base"].years == ()
    assert base(e2(("debt_weight", "30.04"), ("equity_weight", "70"))).inputs["debt_weight"].used.exact == D("30.04")
    assert e2(("debt_weight", "30.06"), ("equity_weight", "70")).cases["base"].refusals != ()
    # the weights must add up in each case: Bull's own equity weight meets the debt weight for all
    b = e2(("debt_weight", "30"), ("equity_weight", "60", "bull"))
    assert b.cases["bull"].refusals != () and b.cases["base"].refusals == ()


def test_rule_4_debt_weight_for_beta_set_apart():
    # example (a) of §4m, its last line: the weight for beta at 20%, the weights at 30%: beta stays 1.0778
    parts = {"risk_free": "4.50", "equity_premium": "4.60", "beta_unlevered": "0.90", "tax_capital": "21",
             "debt_weight": "20", "debt_spread": "0.89"}
    c = base(e2(("debt_weight", "30"), ("relever_debt_weight", "20"), shared=parts))
    assert c.cost_of_capital.beta.text == "1.0778"
    assert numbers.text(c.cost_of_capital.wacc.exact, 3) == "7.898"
    # and the three parts changed together: 9.581%
    c = base(e2(("beta_unlevered", "1.10"), ("equity_premium", "5.00"), ("debt_weight", "30"), shared=parts))
    assert numbers.text(c.cost_of_capital.beta.exact, 4) == "1.4724"
    assert numbers.text(c.cost_of_capital.wacc.exact, 3) == "9.581"
    each = [numbers.text(base(e2(ch, shared=parts)).cost_of_capital.wacc.exact, 3) for ch in
            (("beta_unlevered", "1.10"), ("equity_premium", "5.00"), ("debt_weight", "30"))]
    assert each == ["9.299", "8.763", "8.307"]


def test_rule_5_cost_of_debt_or_its_spread():
    c = base(e2())
    assert c.inputs["cost_of_debt"].used.exact == D("6.25") and c.inputs["cost_of_debt"].origin == "follows"
    c = base(e2(("cost_of_debt", "7")))
    assert c.cost_of_capital.cost_of_debt.exact == D("7")
    assert c.inputs["debt_spread"].used.exact == D("3") and c.inputs["debt_spread"].origin == "not used"
    c = base(e2(("cost_of_debt", "7"), ("debt_spread", "1"), ("cost_of_debt_from", "spread")))
    assert c.cost_of_capital.cost_of_debt.exact == D("5")
    assert c.inputs["cost_of_debt"].origin == "not used" and c.inputs["cost_of_debt"].mine.exact == D("7")
    a = e2(("cost_of_debt", "7"), ("debt_spread", "1"))  # both and no mark: the cost of debt, and it says so
    assert base(a).cost_of_capital.cost_of_debt.exact == D("7")
    assert any(w.id == "cost_of_debt" for w in base(a).warnings)
    # the spread set alone leaves the cost of debt following the risk-free rate
    c = base(e2(("debt_spread", "1"), ("risk_free", "5")))
    assert c.cost_of_capital.cost_of_debt.exact == D("6")


def test_rule_6_two_tax_rates_do_not_touch_each_other():
    a, b = base(e2()), base(e2(("tax_capital", "35")))
    assert [y.tax.exact for y in a.years] == [y.tax.exact for y in b.years]
    assert a.terminal.nopat.exact == b.terminal.nopat.exact
    assert a.cost_of_capital.wacc.exact != b.cost_of_capital.wacc.exact
    c = base(e2(("tax_end", "35")))
    assert c.cost_of_capital.wacc.exact == a.cost_of_capital.wacc.exact


def test_rule_7_a_typed_year_beats_its_slider_and_the_path_does_not_bend():
    # example (c) of §4m
    c = base(e2(("growth", "0", "base", 3)))
    assert [y.revenue.text for y in c.years] == ["1,100.000", "1,210.000", "1,210.000"]
    assert c.years[2].fcff.text == "181.500" and c.operating.year_end.text == "2,156.576"
    assert c.per_share_balance_day.text == "19.02"
    assert [y.growth_origin for y in c.years] == ["suggestion", "suggestion", "mine"]
    c = base(e2(("growth", "0", "base", 3), ("growth", "20", "base")))
    assert [y.fcff.text for y in c.years] == ["80.000", "96.000", "216.000"]
    assert c.operating.year_end.text == "2,468.430" and c.per_share_balance_day.text == "22.27"
    assert base(e2(("growth", "20", "base"))).per_share_balance_day.text == "25.94"
    assert e2(("growth", "0", "base", 3)).cases["bull"].per_share_balance_day.text == "20.56"  # one case only


def test_the_slider_paths_of_ten_years():
    c = base(e2(settings=Settings(years=10, growth_years=5, money_digits=3),
                figures=e2_figures(operating_margin="10"), shared={"tax_start": "16", "tax_end": "25"}))
    # 3 + 7 x 0.7^t, each year worked by hand (tests/valuation_control/by_hand.py, growth_of_year)
    assert [numbers.text(y.growth.exact, 4) for y in c.years] == ["7.9000", "6.4300", "5.4010", "4.6807", "4.1765", "3.8235", "3.5765", "3.4035",
                                                                  "3.2825", "3.1977"]
    assert c.growth_average.text == "5.7" and c.growth_line == "Year 1: 7.9% \u00b7 year 5: 4.2% \u00b7 year 10: 3.2% \u00b7 years 1 to 5 on average: 5.7%"
    assert c.growth_why == "Each year growth keeps seven tenths of its distance to the growth for ever (3.00%)."
    assert [y.margin.exact for y in c.years] == [D(12), D(14), D(16), D(18)] + [D(20)] * 6
    assert [y.tax_rate.exact for y in c.years] == [D(16) + t for t in range(10)]
    assert c.inputs["growth_forever"].used.exact == D("3")  # the lower of the risk-free rate (4%) and 3%
    low = base(e2(("risk_free", "2.4"), settings=Settings(years=10, growth_years=5, money_digits=3)))
    assert low.inputs["growth_forever"].used.exact == D("2.4") and numbers.text(low.years[-1].growth.exact, 4) == "2.6147"  # 2.4 + 7.6 x 0.7^10
    assert low.inputs["return_new_capital"].suggestion.exact == low.cost_of_capital.wacc.exact


def test_return_on_new_capital_follows_the_cost_of_capital_in_use_when_no_suggestion_is_given():
    rule = Settings(years=3, growth_years=3, growth_held=3, money_digits=3)
    c = base(e2(settings=rule))
    assert c.inputs["return_new_capital"].used.exact == c.cost_of_capital.wacc.exact == D("9")
    c = base(e2(("wacc_direct", "8"), settings=rule))
    assert c.inputs["return_new_capital"].used.exact == D("8")
    assert c.terminal.value.exact == D("266.2") * D("1.03") * D("0.75") / D("0.08")


# ----------------------------------------------------------------------------------- the bridge and the shares
def test_bridge_changes_example_e():
    assert base(e2(("debt", "400"))).per_share_balance_day.text == "21.56"
    assert base(e2(("share_count", "110"))).per_share_balance_day.text == "18.69"
    assert base(e2(("debt", "400"), ("share_count", "110"))).per_share_balance_day.text == "19.60"
    c = base(e2(("debt", "400")))
    assert [(line.id, line.origin) for line in c.bridge if line.id == "debt"] == [("debt", "mine")]
    assert c.cost_of_capital.wacc.exact == D("9")  # an amount of mine in the bridge never moves the weights


def test_share_count_of_the_balance_sheet_day_times_the_dilution_ratio():
    c = base(e2(figures=e2_figures(shares=Shares(cover="100", cover_day="2026-01-20", diluted_average="104",
                                                 basic_average="100"))))
    assert c.shares.exact == D("104") and c.inputs["share_count"].origin == "suggestion"
    assert numbers.text(c.per_share_balance_day.exact, 4) == numbers.text(D("2055.780") / 104, 4)


def shares_after(newest):
    return e2_figures(shares=Shares(cover="100", cover_day="2026-01-20", diluted_average="100", basic_average="100",
                                    newest_cover=newest, newest_cover_day="2026-04-20"))


def test_identity_11_a_buyback_after_the_balance_sheet_day_is_not_counted_twice():
    with numbers.exact():
        assert numbers.text(core.per_share(D("1000"), D("100")), 2) == "10.00"
    bought = e2(figures=shares_after("95")).cases["base"]
    assert bought.per_share_balance_day.text == "20.56"  # not 2,055.780 / 95 = 21.64
    assert bought.refusals == () and not [w for w in bought.warnings if w.id == "share_count"]
    assert not [w for w in e2(figures=shares_after("96")).cases["base"].warnings if w.id == "share_count"]
    six = e2(figures=shares_after("94")).cases["base"]
    assert six.per_share_balance_day.text == "20.56"
    assert [w.sentence for w in six.warnings if w.id == "share_count"] == [
        "The number of shares on the cover changed by more than 5% after the balance-sheet day: 100.000 on "
        "2026-01-20, 94.000 on 2026-04-20."]
    assert [w for w in e2(figures=shares_after("106")).cases["base"].warnings if w.id == "share_count"]
    for newest, factor in (("150", "1.50"), ("200", "2.00"), ("83", "0.83"), ("121", "1.21")):
        split = e2(figures=shares_after(newest)).cases["base"]
        assert split.per_share_balance_day is None and split.per_share_price_day is None
        assert [(r.id, r.sentence) for r in split.refusals] == [(
            "share_count",
            f"the number of shares changed by a factor of {factor} after the balance-sheet day (a split, or a very "
            f"large issue): 100.000 on 2026-01-20, {newest}.000 on 2026-04-20")]
        assert split.equity.text == "2,055.780"  # the firm's value stands; only the value per share is withheld
    for newest in ("120", "84"):  # exactly 1.2 times, and above 1 / 1.2: a warning, not a refusal
        assert e2(figures=shares_after(newest)).cases["base"].per_share_balance_day.text == "20.56"
    own = e2(("share_count", "150"), figures=shares_after("150")).cases["base"]
    assert own.refusals == () and own.per_share_balance_day.text == "13.71"  # until the owner sets the count


def test_carrying_to_the_day_of_the_price_and_the_difference():
    c = base(e2(figures=e2_figures(price="20", price_day="2026-05-01")))
    assert c.days_carried == 120
    assert c.per_share_price_day.text == "21.21"
    with numbers.exact():
        expected = (c.per_share_price_day.exact / 20 - 1) * 100
    assert c.difference.exact == expected and c.difference.text == "+6.1"
    below = base(e2(figures=e2_figures(price="25", price_day="2026-05-01")))
    assert below.difference.text == "\u221215.2"
    none = base(e2(figures=e2_figures(price=None, price_day=None)))
    assert none.per_share_price_day is None and none.difference is None
    assert none.per_share_balance_day.text == "20.56"
    assert [w.sentence for w in none.warnings if w.id == "price"] == ["no stored price"]
    same_day = base(e2(figures=e2_figures(price_day="2026-01-01")))
    assert same_day.per_share_price_day.exact == same_day.per_share_balance_day.exact


def test_long_term_investments_and_pension_not_proven_are_counted_as_nothing_and_said():
    c = base(e2(drop=("long_term_investments", "pension_deficit")))
    assert c.equity.text == "2,055.780"
    assert c.inputs["long_term_investments"].origin == "not counted"
    assert "long-term investments are not counted" in [w.sentence for w in c.warnings]
    assert [w.id for w in c.warnings if w.id == "pension_deficit"] == ["pension_deficit"]


# ------------------------------------------------------------------------------------------------- refusals
REFUSALS = [
    (("growth", "-100", "base"), "growth", "Revenue cannot fall by 100% or more in a year."),
    (("growth", "-140", "base", 2), "growth_year_2", "Revenue cannot fall by 100% or more in a year."),
    (("sales_to_capital", "0", "base"), "sales_to_capital", "Sales to capital must be above zero."),
    (("sales_to_capital", "-1", "base", 3), "sales_to_capital_year_3", "Sales to capital must be above zero."),
    (("wacc_direct", "0"), "wacc_direct", "The cost of capital must be above zero."),
    (("wacc_direct", "-4"), "wacc_direct", "The cost of capital must be above zero."),
    (("beta_unlevered", "-0.1"), "beta_unlevered",
     "A beta below zero is not accepted: it would say the shares rise when the market falls, for ever."),
    (("relever_debt_weight", "100"), "relever_debt_weight",
     "The debt weight for beta must be below 100%: with no equity left, beta has no value."),
    (("growth_forever", "9"), "growth_forever",
     "Growth for ever of 9.00% is at or above the cost of capital of 9.00%: the value would be without limit. "
     "Lower the growth or raise the cost of capital."),
    (("wacc_direct", "2.5"), "growth_forever",
     "Growth for ever of 3.00% is at or above the cost of capital of 2.50%: the value would be without limit. "
     "Lower the growth or raise the cost of capital."),
    (("return_new_capital", "0"), "return_new_capital",
     "With a return on new capital of 0% the investment that growth needs has no value: set a return, or a growth "
     "for ever of 0%."),
    (("share_count", "0"), "share_count", "The number of shares must be above zero."),
    (("share_count", "-5"), "share_count", "The number of shares must be above zero."),
    (("timing", "weekly"), "timing", "timing is not an input."),
    (("colour", "3"), "colour", "colour is not an input."),
    (("cash", "many"), "cash", "cash is not an input."),
    (("cash", 200.5), "cash", "cash is not an input."),  # a binary float is not a number of this engine
    (("cash", "NaN"), "cash", "cash is not an input."),
    (("cash", "Infinity"), "cash", "cash is not an input."),
    (("cash", True), "cash", "cash is not an input."),
    (("tax_end", "25", "base", 3), "tax_end_year_3", "tax_end_year_3 is not an input."),
    (("growth", "5", "base", 4), "growth_year_4", "growth_year_4 is not an input."),  # the example has three years
    (("growth", "5", "base", 0), "growth_year_0", "growth_year_0 is not an input."),
    (("growth", "5"), "growth", "growth is not an input."),  # a driver always belongs to one case
    (("cost_of_debt_from", "both"), "cost_of_debt_from", "cost_of_debt_from is not an input."),
]


@pytest.mark.parametrize("change,rid,sentence", REFUSALS)
def test_a_refusal_is_a_value_with_its_fixed_sentence(change, rid, sentence):
    a = e2(change)
    c = a.cases["base"]
    assert (rid, sentence) in [(r.id, r.sentence) for r in c.refusals]
    assert c.per_share_balance_day is None and c.per_share_price_day is None and c.operating is None
    assert c.years == () and c.bridge == () and c.equity is None  # no number of a refused case
    assert any(r.id == rid for r in a.refusals)


def test_what_is_not_refused_is_accepted_and_never_moved_to_an_edge():
    for change in (("beta_unlevered", "0"), ("relever_debt_weight", "99.9"), ("growth", "-99.9", "base"),
                   ("growth", "400", "base"), ("margin", "150", "base"), ("tax_start", "-5"), ("debt_spread", "-1"),
                   ("cash", "-10"), ("return_new_capital", "1"), ("growth_forever", "8.99"),
                   ("sales_to_capital", "0.001", "base")):
        c = base(e2(change))
        assert c.inputs[change[0]].used.exact == D(change[1])
        assert c.per_share_balance_day is not None
    c = base(e2(("growth_forever", "0"), ("return_new_capital", "0")))  # g = 0: g / R is not asked
    assert c.per_share_balance_day is not None


def test_a_refusal_in_one_case_leaves_the_other_two():
    a = e2(("growth", "-100", "bull"))
    assert a.cases["bull"].refusals != () and a.cases["bull"].per_share_balance_day is None
    assert a.cases["base"].per_share_balance_day.text == "20.56" and a.cases["bear"].refusals == ()


MISSING = [
    ("risk_free", "the risk-free rate is missing"),
    ("equity_premium", "the equity risk premium is missing"),
    ("beta_unlevered", "the beta without debt is missing"),
    ("debt_spread", "the spread of the cost of debt is missing"),
    ("debt_weight", "the weight of debt is missing"),
    ("tax_capital", "the tax rate in the cost of capital is missing"),
    ("tax_start", "the tax rate on operating profit of year 1 is missing"),
    ("tax_end", "the tax rate on operating profit of the last year is missing"),
    ("cash", "cash and short-term investments is missing"),
    ("debt", "the amount of the borrowings is missing"),
    ("preferred_shares", "the amount of the preferred shares is missing"),
    ("minority_interests", "the amount of the non-controlling interests is missing"),
    ("growth", "revenue growth is missing"),
    ("margin", "the operating margin reached is missing"),
    ("sales_to_capital", "sales to capital is missing"),
]


@pytest.mark.parametrize("rid,sentence", MISSING)
def test_a_missing_input_means_no_value_and_is_named_never_filled(rid, sentence):
    c = e2(drop=(rid,)).cases["base"]
    assert [(r.id, r.sentence) for r in c.refusals] == [(rid, sentence)]
    assert c.per_share_balance_day is None and c.operating is None
    assert c.inputs[rid].used is None and c.inputs[rid].origin == "missing"
    again = base(e2((rid, "7", "base") if rid in E2_DRIVERS else (rid, "7"), drop=(rid,)))
    assert again.inputs[rid].origin == "mine"  # the owner's own value stands in for a missing one


def test_missing_figures_and_shares_are_named():
    c = e2(figures=e2_figures(shares=None)).cases["base"]
    assert [(r.id, r.sentence) for r in c.refusals] == [("share_count", "the number of shares is missing")]
    assert c.equity.text == "2,055.780"
    for name in ("revenue", "operating_margin", "invested_capital", "balance_day"):
        a = e2(figures=e2_figures(**{name: None}))
        assert [(r.id, r.sentence) for r in a.refusals] == [(name, f"{name} is missing")]
        assert all(case.per_share_balance_day is None and case.years == () for case in a.cases.values())
    a = e2(figures=e2_figures(revenue="lots"))
    assert [(r.id, r.sentence) for r in a.refusals] == [("revenue", "revenue is not an input.")]
    a = e2(figures=e2_figures(price_day="31/12/2026"))
    assert [(r.id, r.sentence) for r in a.refusals] == [("price_day", "price_day is not an input.")]


def test_a_dcf_with_wacc_is_refused_for_a_financial_company_whatever_is_asked():
    a = e2(("wacc_direct", "8"), figures=e2_figures(financial=True))
    assert [(r.id, r.sentence) for r in a.refusals] == [(
        "method", "A bank's debt is its raw material, not its financing, so a cost of all capital has no meaning "
                  "here; it comes with the banks' method.")]
    assert a.cases == {}
    assert "exact" not in repr(to_plain(a))  # no number at all


GARBAGE = ["abc", None, 1.5, "NaN", "-Infinity", "-1000", "0", "1e30", "1e-30", True, [], "", " 7 ", "1_0", "99.99",
           "100", "-100", "1e400000"]


def test_no_input_makes_the_engine_raise():
    ids = list(E2_SHARED) + list(E2_DRIVERS) + ["wacc_direct", "equity_weight", "relever_debt_weight", "cost_of_debt",
                                                 "growth_forever", "share_count", "timing", "cost_of_debt_from", "x"]
    for i in ids:
        for g in GARBAGE:
            for case, year in (("all", None), ("base", None), ("base", 2), ("moon", None), ("base", "two")):
                # with a price only for the first three kinds of garbage: the search for the implied driver runs then
                priced = e2_figures(price="20") if g in GARBAGE[:3] else e2_figures()
                a = value(Request(figures=priced, settings=E2_SETTINGS, values=tuple(
                    suggestions(E2_SHARED, E2_DRIVERS) + [InputValue(i, g, whose="mine", case=case, year=year)])))
                to_plain(a)
    for g in GARBAGE:
        for name in ("revenue", "operating_margin", "invested_capital", "balance_day", "price", "price_day"):
            to_plain(e2(figures=e2_figures(**{name: g})))
        to_plain(e2(figures=e2_figures(shares=Shares(cover=g, cover_day=g, diluted_average=g, basic_average=g,
                                                     newest_cover=g, newest_cover_day=g))))
        to_plain(e2(settings=Settings(years=g, growth_years=g, money_digits=g)))
        to_plain(value(Request(figures=g, values=g, settings=g)))
    assert e2(settings=Settings(years=0, growth_years=0)).refusals != ()
    assert e2(settings=Settings(years=3, growth_years=4)).refusals != ()


def test_a_value_given_twice_is_refused_not_chosen():
    a = e2(("cash", "1"), ("cash", "2"))
    assert ("cash", "cash is not an input.") in [(r.id, r.sentence) for r in a.cases["base"].refusals]


def test_a_cost_of_equity_at_or_below_minus_100_gives_no_value_at_the_price_day_and_no_error():
    c = e2(("equity_premium", "-90")).cases["base"]
    assert c.per_share_price_day is None
    assert any(r.id == "wacc" for r in c.refusals) or any(w.id == "carry" for w in c.warnings)


# ----------------------------------------------- added for the rules that survived being broken on purpose
def test_a_typed_year_exactly_at_its_limit_is_refused_like_its_slider():
    for change, rid, sentence in (
            (("growth", "-100", "base", 2), "growth_year_2", "Revenue cannot fall by 100% or more in a year."),
            (("sales_to_capital", "0", "base", 1), "sales_to_capital_year_1", "Sales to capital must be above zero.")):
        c = e2(change).cases["base"]
        assert [(r.id, r.sentence) for r in c.refusals] == [(rid, sentence)]
        assert c.years == ()


def test_a_number_is_limited_in_its_length_as_a_text_not_only_in_its_size():
    """A small number may be written with any count of digits: the text is capped, as a number of a stored document is (80)."""
    assert numbers.to_decimal("1." + "0" * 78) == 1 and numbers.to_decimal("1." + "0" * 79) is None
    assert numbers.to_decimal("0" * 81) is None and numbers.to_decimal(" " * 100 + "5") is None
    assert numbers.to_decimal("1." + "0" * 100000) is None and numbers.to_decimal("0." + "3" * 5000) is None
    c = e2(("cash", "1." + "0" * 200)).cases["base"]
    assert [(r.id, r.sentence) for r in c.refusals] == [("cash", "cash is not an input.")]


def test_digits_grouped_with_an_underscore_are_not_a_number():
    assert numbers.to_decimal("1_0") is None and numbers.to_decimal("10") == 10
    c = e2(("cash", "1_000")).cases["base"]
    assert [(r.id, r.sentence) for r in c.refusals] == [("cash", "cash is not an input.")]


def test_the_engines_context_traps_a_float():
    import decimal

    with numbers.exact():
        with pytest.raises(decimal.FloatOperation):
            D(0.5)
        with pytest.raises(decimal.FloatOperation):
            assert D("1") < 0.5


def test_a_cost_of_capital_from_the_parts_of_exactly_zero_is_refused():
    c = e2(("equity_premium", "-4.375")).cases["base"]  # 0.8 x (4 - 1.2 x 4.375) + 0.2 x 6.25 x 0.8 = 0
    assert [(r.id, r.sentence) for r in c.refusals] == [("wacc", "The cost of capital must be above zero.")]
    assert c.operating is None


def test_only_a_plain_no_lets_a_company_be_valued_as_not_financial():
    for flag in (True, "yes", 1, None, "false", 0):
        a = e2(figures=e2_figures(financial=flag))
        assert [r.id for r in a.refusals] == ["method"] and a.cases == {}, flag
    assert e2(figures=e2_figures(financial=False)).refusals == ()


def test_a_line_not_counted_is_nothing_each_by_itself():
    full = base(e2()).equity.exact
    for rid in ("long_term_investments", "pension_deficit"):
        c = base(e2(drop=(rid,)))
        assert c.equity.exact == full
        assert [line.amount.exact for line in c.bridge if line.id == rid] == [0]
        assert c.inputs[rid].origin == "not counted" and c.inputs[rid].used is None
        assert [w.id for w in c.warnings if w.id in ("long_term_investments", "pension_deficit")] == [rid]


def test_a_carrying_rate_at_or_below_minus_100_gives_the_value_of_the_balance_sheet_day_only():
    # an equity weight of -100% is accepted (a warning is the next spell's); the cost of equity is 4 - 1.2 x 90
    c = e2(("equity_premium", "-90"), ("debt_weight", "200"), ("relever_debt_weight", "20")).cases["base"]
    assert c.refusals == () and c.cost_of_capital.cost_of_equity.exact == D("-104")
    assert c.cost_of_capital.wacc.exact == D("114")
    assert c.per_share_balance_day is not None and c.per_share_price_day is None and c.difference is None
    assert [w.sentence for w in c.warnings if w.id == "carry"] == [
        "The value is not carried to the day of the price: the rate is at or below \u2212100% a year."]


# --------------------------------------------------------------------------- the document of the owner's values
def test_the_document_of_the_owners_values_gives_the_same_answer():
    doc = {"shared": {"wacc_direct": "8", "debt": "400"},
           "base": {"growth": "20", "years": {"growth": {"3": "0"}}},
           "bull": {"tax_end": "30"}}
    values, refused = values_from_document(doc)
    assert refused == ()
    direct = mine(("wacc_direct", "8"), ("debt", "400"), ("growth", "20", "base"), ("growth", "0", "base", 3),
                  ("tax_end", "30", "bull"))
    assert sorted(map(repr, values)) == sorted(map(repr, direct))
    values, refused = values_from_document({"shared": {"growth": "5"}, "moon": {"cash": "1"}, "base": "x"})
    assert sorted(r.sentence for r in refused) == ["base is not an input.", "moon is not an input."]
    assert [v.id for v in values] == ["growth"]  # and the engine refuses a driver set for all three
    assert values_from_document("nonsense")[1] != ()


def test_the_answer_holds_every_input_of_the_table_for_each_case():
    a = e2()
    table = {"growth", "margin", "sales_to_capital", "wacc_direct", "risk_free", "beta_unlevered",
             "relever_debt_weight", "equity_premium", "debt_spread", "cost_of_debt", "tax_capital", "debt_weight",
             "equity_weight", "tax_start", "tax_end", "growth_forever", "return_new_capital", "cash",
             "long_term_investments", "debt", "pension_deficit", "preferred_shares", "minority_interests",
             "share_count", "timing"}
    for case in a.cases.values():
        assert set(case.inputs) == table
        assert all(i.origin in {"suggestion", "mine", "follows", "not used", "not counted", "missing"}
                   for i in case.inputs.values())
    assert a.cases["base"].inputs["timing"].used == "middle"
    assert a.cases["base"].inputs["wacc_direct"].used is None
    # the places of the next spells exist and are empty
    assert a.peer_multiples is None


def test_source_and_date_of_a_suggestion_pass_through():
    values = suggestions(E2_SHARED, E2_DRIVERS)
    values = [v for v in values if v.id != "cash"] + [
        InputValue("cash", "200", source="10-K 2025", date="2025-12-31")]
    c = base(value(Request(figures=e2_figures(), values=tuple(values), settings=E2_SETTINGS)))
    assert (c.inputs["cash"].source, c.inputs["cash"].date) == ("10-K 2025", "2025-12-31")


def test_the_same_request_gives_the_same_answer_and_the_callers_decimal_context_plays_no_part():
    import decimal

    first = to_plain(e2())
    with decimal.localcontext() as ctx:
        ctx.prec = 5
        ctx.rounding = decimal.ROUND_DOWN
        assert to_plain(e2()) == first
    assert decimal.getcontext().prec == 28


# ------------------------------------------------------------------------- the package can be deployed alone
ALLOWED_IMPORTS = {"__future__", "dataclasses", "datetime", "decimal", "typing", "valuation"}


def test_the_package_is_standard_library_only_with_no_float_no_clock_no_file_and_no_network():
    files = sorted(PACKAGE.glob("**/*.py"))
    assert files
    for path in files:
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                names = [n.name.split(".")[0] for n in node.names]
            elif isinstance(node, ast.ImportFrom):
                names = [(node.module or "valuation").split(".")[0]] if node.level == 0 else ["valuation"]
            else:
                names = []
            assert set(names) <= ALLOWED_IMPORTS, (path.name, names)
            if isinstance(node, ast.Constant):
                assert not isinstance(node.value, float), (path.name, node.lineno, "a float literal")
            if isinstance(node, ast.Name):
                assert node.id not in {"float", "open", "eval", "exec", "round", "__import__"}, (path.name, node.id)
            if isinstance(node, ast.Attribute):
                assert node.attr not in {"today", "now", "utcnow", "time"}, (path.name, node.attr)
            if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
                pass  # Decimal division; an int / int would make a float and is caught by the trap below
    with numbers.exact():
        with pytest.raises(Exception):
            D("1") + 0.5  # the engine's context traps a float mixed into its arithmetic
