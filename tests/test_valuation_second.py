"""The valuation engine, second spell of PLAN-0018 T1 (SPEC-0027 §4g, §4j, §4l, §4m): the warnings, what each
change did, "if the last year held", what the price implies, the sensitivity table; and the five points of the
independent review of the first spell. The expected figures are the specification's or the reviewer's own.
"""
from __future__ import annotations

import ast
from dataclasses import replace
from decimal import Decimal as D

import pytest

from ingest.valuation import Figures, InputValue, Request, Settings, Shares, numbers, to_plain, value
from tests.test_valuation_engine import (
    E2_DRIVERS,
    E2_SETTINGS,
    E2_SHARED,
    PACKAGE,
    base,
    e2,
    e2_figures,
    e3,
    suggestions,
)

PARTS = {"risk_free": "4.50", "equity_premium": "4.60", "beta_unlevered": "0.90", "tax_capital": "21",
         "debt_weight": "20", "debt_spread": "0.89"}
AT_BALANCE_DAY = dict(price_day=None)  # the hand examples of §4m and §4l speak of the balance-sheet day
M = "\u2212"


def said(case, wid):
    return [w.sentence for w in case.warnings if w.id == wid]


# --------------------------------------------------------------------------- the hand examples (a) to (f) of §4m
def test_example_a_three_parts_changed():
    c = base(e2(shared=PARTS))
    assert numbers.text(c.cost_of_capital.wacc.exact, 3) == "8.418" and c.per_share_balance_day.text == "23.12"
    c = base(e2(("beta_unlevered", "1.10"), ("equity_premium", "5.00"), ("debt_weight", "30"), shared=PARTS))
    assert numbers.text(c.cost_of_capital.beta.exact, 4) == "1.4724"
    assert numbers.text(c.cost_of_capital.cost_of_equity.exact, 3) == "11.862"
    assert numbers.text(c.cost_of_capital.wacc.exact, 3) == "9.581" and c.per_share_balance_day.text == "18.45"
    assert said(c, "relever_debt_weight") == []  # the weight for beta follows: one debt weight, no line
    apart = base(e2(("debt_weight", "30"), ("relever_debt_weight", "20"), shared=PARTS))
    assert numbers.text(apart.cost_of_capital.wacc.exact, 3) == "7.898"
    assert said(apart, "relever_debt_weight") == [
        "Beta is given the debt of a company with 20.0% debt; the cost of capital is weighted with 30.0% debt. You "
        "set them apart."]


def test_example_b_the_cost_of_capital_set_directly():
    c = base(e2(("wacc_direct", "8")))
    assert (c.per_share_balance_day.text, c.per_share_price_day.text) == ("25.33", "26.13")  # carried at the cost of equity (the one rule, 2026-12-31)
    assert c.terminal.value.text == "3,084.593"  # the return on new capital stays 12% while the cost is 8%
    assert c.cost_of_capital.line.startswith("The cost of capital is set directly at 8.00%. The parts below do not make it; they would give")


def test_example_c_a_year_typed_then_the_slider_moved():
    assert base(e2(("growth", "0", "base", 3))).per_share_balance_day.text == "19.02"
    a = e2(("growth", "0", "base", 3), ("growth", "20", "base"), figures=e2_figures(**AT_BALANCE_DAY))
    assert base(a).per_share_balance_day.text == "22.27"
    assert [(x.id, x.scope, x.value.text) for x in a.effects.changes] == [
        ("growth", "base", "25.94"), ("growth_years", "base", "19.02")]  # all typed years of a driver: one change
    assert a.effects.together["base"].value.text == "22.27"


def test_example_d_what_each_change_did():
    changes = [("growth", "25", "base"), ("wacc_direct", "10")]
    a = e2(*changes, figures=e2_figures(**AT_BALANCE_DAY))
    e = a.effects
    assert e.at_suggestions["base"].text == "20.56"
    assert [(x.id, x.scope, x.measured_on, x.value.text, x.dollars.text, x.percent.text) for x in e.changes] == [
        ("growth", "base", "base", "28.98", "+8.42", "+41.0"),
        ("wacc_direct", "all three", "base", "17.15", M + "3.41", M + "16.6")]
    t = e.together["base"]
    assert (t.value.text, t.dollars.text, t.percent.text) == ("24.02", "+3.46", "+16.8")
    assert [numbers.text(x.dollars.exact, 4) for x in (*e.changes, t)] == ["8.4237", M + "3.4068", "3.4613"]
    assert e.line == "The single effects need not add up to the total: the assumptions work on each other."
    # the order in which the owner made the changes plays no part
    assert to_plain(e2(*reversed(changes), figures=e2_figures(**AT_BALANCE_DAY)).effects) == to_plain(e)
    one = e2(("growth", "25", "base"), figures=e2_figures(**AT_BALANCE_DAY)).effects
    assert one.line is None and len(one.changes) == 1
    none = e2().effects
    assert none.changes == () and none.line is None
    assert (none.together["base"].dollars.text, none.together["base"].percent.text) == ("0.00", "0.0")


def test_an_effect_is_rounded_once_from_the_exact_values_and_measured_on_its_own_case():
    a = e2(("growth", "25", "bull"), ("tax_end", "30"), ("tax_end", "35", "bear"))
    got = {(x.id, x.scope): x for x in a.effects.changes}
    assert set(got) == {("growth", "bull"), ("tax_end", "all three"), ("tax_end", "bear")}
    assert got[("growth", "bull")].measured_on == "bull" and got[("tax_end", "all three")].measured_on == "base"
    assert got[("tax_end", "bear")].measured_on == "bear"
    for x in got.values():
        before = a.effects.at_suggestions[x.measured_on].exact
        with numbers.exact():
            assert x.dollars.exact == x.value.exact - before
            assert x.percent.exact == (x.value.exact - before) / before * 100
    assert a.effects.together["bull"].value.exact == a.cases["bull"].per_share_price_day.exact  # the shown value
    refused = e2(("growth", "-100", "base"), ("debt", "400")).effects
    by_id = {x.id: x for x in refused.changes}
    assert by_id["growth"].value is None and by_id["growth"].dollars is None  # a refused change has no effect
    assert by_id["debt"].dollars.exact > 0
    assert refused.together["base"].value is None


def test_example_e_the_bridge():
    assert base(e2(("debt", "400"))).per_share_balance_day.text == "21.56"
    assert base(e2(("share_count", "110"))).per_share_balance_day.text == "18.69"
    a = e2(("debt", "400"), ("share_count", "110"), figures=e2_figures(**AT_BALANCE_DAY))
    assert base(a).per_share_balance_day.text == "19.60"
    assert [(x.id, x.value.text) for x in a.effects.changes] == [("debt", "21.56"), ("share_count", "18.69")]


def test_example_f_a_gain_inside_operating_income_is_not_in_the_margin_used():
    # the caller hands over the margin of year 0 on operating income without the gain: 150 / 1,000 = 15.0%
    held = base(e2(("margin", "15", "base"), figures=e2_figures(operating_margin="15")))
    assert held.per_share_balance_day.text == "14.18"


# ------------------------------------------------------------------------------------------- the warnings of §4m
RANGE_WARNINGS = [
    (("growth", "70", "base"), "growth", "Revenue growth of 70.0% is outside the sensible range of \u221220.0% to 60.0%."),
    (("growth", "-25", "base"), "growth",
     "Revenue growth of \u221225.0% is outside the sensible range of \u221220.0% to 60.0%."),
    (("growth", "90", "base", 2), "growth_year_2",
     "Revenue growth of 90.0% is outside the sensible range of \u221220.0% to 60.0%."),
    (("margin", "75", "base"), "margin",
     "The operating margin reached of 75.0% is outside the sensible range of \u221230.0% to 70.0%."),
    (("margin", "100", "base"), "margin", "Operating profit would be the whole of revenue or more."),
    (("margin", "130", "base", 1), "margin_year_1", "Operating profit would be the whole of revenue or more."),
    (("sales_to_capital", "25", "base"), "sales_to_capital",
     "Sales to capital of 25.00 is outside the sensible range of 0.20 to 20.00."),
    (("wacc_direct", "25"), "wacc_direct",
     "The cost of capital of 25.00% is outside the sensible range of 3.00% to 20.00%."),
    (("risk_free", "11"), "risk_free", "The risk-free rate of 11.00% is outside the sensible range of 0.00% to 10.00%."),
    (("beta_unlevered", "2.5"), "beta_unlevered",
     "Beta without debt of 2.5000 is outside the sensible range of 0.3000 to 2.0000."),
    (("equity_premium", "1"), "equity_premium",
     "The equity risk premium of 1.00% is outside the sensible range of 2.00% to 10.00%."),
    (("debt_spread", "-1"), "debt_spread", "The company would borrow below the risk-free rate."),
    (("debt_spread", "16"), "debt_spread",
     "The spread of the cost of debt of 16.00% is outside the sensible range of 0.00% to 15.00%."),
    (("cost_of_debt", "3"), "cost_of_debt", "The cost of debt of 3.00% is outside the sensible range of 4.00% to 20.00%."),
    (("tax_capital", "45"), "tax_capital",
     "The tax rate in the cost of capital of 45.0% is outside the sensible range of 0.0% to 40.0%."),
    (("tax_start", "-5"), "tax_start",
     "The tax rate on operating profit of year 1 of \u22125.0% is outside the sensible range of 0.0% to 40.0%."),
    (("growth_forever", "3.5"), "growth_forever",
     "Growth for ever of 3.50% is outside the sensible range of \u22122.00% to 3.00%."),
    (("growth_forever", "8.5"), "growth_forever",
     "Growth for ever of 8.50% is within one percentage point of the cost of capital of 9.00%."),
    (("return_new_capital", "2"), "return_new_capital",
     "A return of 2.00% does not pay for growth of 3.00%: the firm would invest more than it earns, for ever."),
    (("return_new_capital", "31"), "return_new_capital",  # §4m: to the larger of twice the cost and 30%, so that rule A's own start never warns
     "The return on new capital of 31.00% is outside the sensible range of 9.00% to 30.00%."),
    (("cash", "-10"), "cash", "Cash and short-term investments is below zero: \u221210.000."),
    (("debt", "1200"), "debt", "Borrowings of 1,200.000 is outside the sensible range of 250.000 to 1,000.000."),
    (("minority_interests", "20"), "minority_interests",
     "Non-controlling interests of 20.000 is outside the sensible range of 25.000 to 100.000."),
    (("share_count", "130"), "share_count",
     "The number of shares of 130.000 is outside the sensible range of 80.000 to 120.000."),
    (("relever_debt_weight", "85"), "relever_debt_weight",
     "The debt weight for beta of 85.0% is outside the sensible range of 0.0% to 80.0%."),
]


@pytest.mark.parametrize("change,wid,sentence", RANGE_WARNINGS)
def test_a_value_outside_its_sensible_range_is_used_as_it_is_and_said(change, wid, sentence):
    a = e2(change)
    c = base(a)
    assert sentence in said(c, wid)
    assert c.per_share_balance_day is not None  # a warning never removes a value
    assert len(change) == 4 or c.inputs[change[0]].used.exact == D(change[1])  # and nothing is moved to an edge
    assert sentence in [w.sentence for w in a.warnings]
    if change[2:3] == ("base",):
        assert said(a.cases["bull"], wid) == []  # a case's own value warns in that case alone


def test_inside_its_range_and_at_its_edges_nothing_is_said():
    for change in (("growth", "60", "base"), ("growth", "-20", "base"), ("margin", "70", "base"),
                   ("sales_to_capital", "0.2", "base"), ("wacc_direct", "20"), ("beta_unlevered", "0.3"),
                   ("debt_spread", "0"), ("cost_of_debt", "4"), ("growth_forever", "3"), ("growth_forever", "-2"),
                   ("return_new_capital", "9"), ("return_new_capital", "18"), ("return_new_capital", "30"), ("debt", "250"), ("debt", "1000"),
                   ("share_count", "80"), ("share_count", "120"), ("cash", "100"), ("growth", "60", "base", 2)):
        c = base(e2(change))
        assert said(c, change[0]) == [] and said(c, f"{change[0]}_year_2") == [], change
    assert not [w for w in base(e2()).warnings if "sensible range" in w.sentence]  # a suggestion is never judged
    assert said(base(e2(("growth_forever", "3"), ("wacc_direct", "4"))), "growth_forever") == []  # one point away
    assert said(base(e2(("growth_forever", "3"), ("wacc_direct", "3.99"))), "growth_forever") != []


def test_a_weight_below_zero_is_warned_of_whichever_of_the_two_it_is():
    c = base(e2(("debt_weight", "120"), ("relever_debt_weight", "20")))
    assert said(c, "equity_weight") == ["The weight of equity is below zero: \u221220.0%."]
    assert said(c, "debt_weight") == ["The weight of debt of 120.0% is outside the sensible range of 0.0% to 80.0%."]
    c = base(e2(("equity_weight", "110")))
    assert "The weight of debt is below zero: \u221210.0%." in said(c, "debt_weight")


def test_weak_ground_of_4j_is_said_with_its_number():
    second, third = base(e2()), base(e3())
    assert said(second, "terminal_value") == ["The terminal value is 86.1% of the value of the operating assets."]
    assert said(third, "terminal_value") == ["The terminal value is 108.3% of the value of the operating assets."]
    assert said(third, "margin_year_0") == ["The operating margin of year 0 is \u221210.0%: below zero."]
    assert said(second, "margin_year_0") == []
    low = base(e2(("wacc_direct", "30"), ("growth_forever", "-2")))
    assert low.terminal.share.exact < 75 and said(low, "terminal_value") == []
    loss = base(e2(("margin", "-5", "base"), figures=e2_figures(operating_margin="-5")))
    assert ("The terminal value rests on a loss: operating income of the last forecast year is \u221266.550, and the "
            "formula carries it on for ever.") in said(loss, "terminal_value")
    assert said(loss, "losses_carried") == [
        "Losses of 182.050 are still carried after the last forecast year; the terminal year does not use them."]


def test_rule_6_the_two_tax_rates_are_named_when_they_differ():
    assert said(base(e2()), "tax_capital") == [
        "The tax rate in the cost of capital is 20.0%; the tax rate on operating profit in the last forecast year "
        "and after is 25.0%."]
    assert said(base(e2(("tax_capital", "25"))), "tax_capital") == []


def test_every_sentence_of_the_engine_stands_in_the_one_file():
    source = (PACKAGE / "sentences.py").read_text(encoding="utf-8")
    assert "PART ONE" in source and "PART TWO" in source
    for path in sorted(PACKAGE.glob("*.py")):
        if path.name == "sentences.py":
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"))
        documented = {ast.get_docstring(n, clean=False) for n in ast.walk(tree)
                      if isinstance(n, (ast.Module, ast.ClassDef, ast.FunctionDef))}
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, str) and node.value not in documented:
                sentence = len(node.value.split()) >= 4 and (node.value.rstrip().endswith(".") or "{" in node.value)
                assert not sentence, (path.name, node.lineno, node.value)  # it belongs in sentences.py


# ----------------------------------------------------------------------------- §4l: if the last year held
HISTORY = {"bear": {"growth": "5", "margin": "15"}, "bull": {"growth": "15", "margin": "22"}}


def as_if(*changes, **figures):
    return e2(*changes, per_case=HISTORY, figures=e2_figures(price_day=None, **figures)).as_if


def test_as_if_the_last_years_growth_held_by_hand():
    a = as_if(last_growth="40")
    g = a.growth
    assert (g.last.text, g.direction, g.rule_bear.text, g.rule_base.text, g.rule_bull.text) == (
        "40.0", "above", "5.0", "10.0", "15.0")
    assert (g.value.text, g.too_far, a.base.text) == ("39.60", False, "20.56")
    assert a.margin is None and a.both is None  # 20% is inside 15% to 22%


def test_as_if_margin_alone_and_both_by_hand():
    a = as_if(last_growth="40", operating_margin="30")
    assert (a.margin.last.text, a.margin.direction, a.margin.value.text) == ("30.0", "above", "33.31")
    assert a.both.text == "64.92"
    assert a.growth.value is not None and a.growth.direction == "above"
    only = as_if(operating_margin="30")
    assert only.growth is None and only.both is None and only.margin.value.text == "33.31"


def test_far_outside_is_more_than_five_points_beyond_the_rules_bear_or_bull():
    assert as_if(last_growth="20").growth is None  # exactly five points above the Bull of 15
    assert as_if(last_growth="20.1").growth.direction == "above"
    assert as_if(last_growth="0").growth is None  # exactly five below the Bear of 5
    below = as_if(last_growth="-0.1")
    assert below.growth.direction == "below" and below.growth.value.exact < below.base.exact
    assert as_if().growth is None  # no last year's growth given: no sentence
    assert e2(figures=e2_figures(last_growth="40"), drop=("growth",)).as_if.growth is None  # no rule value
    assert as_if(operating_margin="27").margin is None and as_if(operating_margin="27.1").margin is not None
    assert as_if(operating_margin="9.9").margin.direction == "below"


def test_as_if_has_its_own_range_and_is_base_as_used():
    far = as_if(last_growth="151").growth
    assert far.too_far is True and far.value is None and far.direction == "above"
    assert as_if(last_growth="150").growth.value is not None
    assert as_if(last_growth="-50.5").growth.too_far is True
    assert as_if(operating_margin="91").margin.too_far is True and as_if(operating_margin="90").margin.value
    assert as_if(last_growth="151", operating_margin="30").both is None
    # one driver replaced and nothing else changed: the owner's own cost of capital stays, his typed year does not
    assert as_if(("wacc_direct", "8"), last_growth="40").growth.value.text != "39.60"
    assert as_if(("growth", "0", "base", 3), last_growth="40").growth.value.text == "39.60"
    assert as_if(("growth", "12", "base"), last_growth="40").growth.value.text == "39.60"
    assert as_if(("growth", "12", "bull"), last_growth="40").growth.rule_bull.text == "15.0"  # the rule's Bull


# ------------------------------------------------------- the five points of the review of the first spell
def test_review_1_growth_for_ever_at_or_below_minus_100_is_refused():
    for worth in ("-100", "-150"):
        c = e2(("growth_forever", worth)).cases["base"]
        assert [(r.id, r.sentence) for r in c.refusals] == [
            ("growth_forever", "Revenue cannot fall by 100% or more in a year.")]
        assert c.per_share_balance_day is None and c.years == ()
    ten = Settings(years=10, growth_years=5, money_digits=3)
    assert e2(("growth_forever", "-150"), settings=ten).cases["base"].refusals != ()
    c = base(e2(("growth_forever", "-99"), ("growth", "-99.5", "base"), settings=ten))
    assert all(y.growth.exact > -100 for y in c.years)  # every used year stays above -100%


def test_review_2_no_suggestion_from_outside_replaces_the_rule_of_the_terminal_value():
    for rid in ("return_new_capital", "growth_forever"):
        values = suggestions(E2_SHARED, E2_DRIVERS) + [InputValue(rid, "8")]
        a = value(Request(figures=e2_figures(), values=tuple(values), settings=Settings(years=3, growth_years=3, growth_held=3)))
        assert [(r.id, r.sentence) for r in a.cases["base"].refusals] == [(rid, f"{rid} is not an input.")]
    rule = Settings(years=3, growth_years=3, growth_held=3, money_digits=3)
    c = base(e2(("wacc_direct", "12"), settings=rule))
    assert c.inputs["return_new_capital"].suggestion.exact == D("12")  # the cost of capital in use
    assert c.inputs["growth_forever"].suggestion.exact == D("3")
    assert e2(settings=Settings(years=3, growth_years=3, growth_held=3, return_new_capital="x")).refusals != ()


def test_review_3_a_price_without_its_day_or_with_a_day_before_the_balance_sheet_is_said_not_carried():
    c = base(e2(figures=e2_figures(price="20", price_day=None)))
    assert said(c, "price") == [
        "The price has no day: the value is not carried to it, and no difference from the price is shown."]
    assert c.per_share_price_day is None and c.difference is None and c.per_share_balance_day.text == "20.56"
    c = base(e2(figures=e2_figures(price="20", price_day="2025-12-31")))
    assert said(c, "price") == [
        "The day of the price, 2025-12-31, is before the balance-sheet day, 2026-01-01: the value is not carried "
        "back to it, and no difference from the price is shown."]
    assert c.per_share_price_day is None and c.difference is None and c.days_carried is None
    assert c.per_share_balance_day.text == "20.56"
    assert said(base(e2(figures=e2_figures(price="20", price_day="2026-01-01"))), "price") == []


def test_review_4_the_refusals_of_the_documents_shape_arrive_in_the_answer():
    def ask(document):
        return value(Request(figures=e2_figures(), values=tuple(suggestions(E2_SHARED, E2_DRIVERS)),
                             settings=E2_SETTINGS, document=document))

    good = ask({"shared": {"wacc_direct": "8"}, "base": {"years": {"growth": {"3": "0"}}}})
    assert good.refusals == () and good.cases["bull"].per_share_balance_day.text == "25.33"
    assert to_plain(good) == to_plain(e2(("wacc_direct", "8"), ("growth", "0", "base", 3)))
    for document in ({"moon": {"cash": "1"}}, {"base": "x"}, "nonsense", {"base": {"years": "x"}}):
        bad = ask(document)
        assert bad.refusals != () and all("is not an input." in r.sentence for r in bad.refusals), document
        assert bad.cases["base"].per_share_balance_day is None  # nothing of a document half read is valued
    assert to_plain(ask(None)) == to_plain(e2())


def test_review_5_the_share_count_without_its_averages_and_a_negative_revenue():
    def count(**shares):
        return base(e2(figures=e2_figures(shares=Shares(cover="100", cover_day="2026-01-20", **shares))))

    for shares in ({}, {"diluted_average": "104"}, {"basic_average": "100"}):
        c = count(**shares)
        assert c.shares.exact == D("100") and c.per_share_balance_day.text == "20.56"
        assert said(c, "share_count") == [
            "The diluted and basic numbers of shares could not both be read: the count on the cover is used without "
            "the effect of options and awards."]
    c = count(diluted_average="98", basic_average="100")
    assert c.shares.exact == D("98")
    assert said(c, "share_count") == [
        "The diluted number of shares, 98.000, is below the basic number, 100.000: the count is made smaller by it."]
    assert said(count(diluted_average="100", basic_average="100"), "share_count") == []
    own = base(e2(("share_count", "100"), figures=e2_figures(shares=Shares(cover="100"))))
    assert said(own, "share_count") == []  # the owner's own count needs no average
    a = e2(figures=e2_figures(revenue="-1"))
    assert [(r.id, r.sentence) for r in a.refusals] == [("revenue", "revenue is not an input.")]
    assert all(case.years == () for case in a.cases.values())


def test_ten_years_against_the_reviewers_own_calculation():
    """The healthy company of the independent review (2026-12-30): its own code, written from the specification
    alone, gave 124.3820920704 a share at the balance-sheet day and 129.8676006308 at the day of the price. Since the path of growth
    of 2027-01-01 the two come from the control calculation by hand (tests/valuation_control/by_hand.py) on the same inputs."""
    shared = {"risk_free": "4.2", "equity_premium": "4.6", "beta_unlevered": "0.95", "debt_weight": "12",
              "debt_spread": "0.6", "tax_capital": "21", "tax_start": "17.5", "tax_end": "21", "cash": "8000",
              "long_term_investments": "3000", "debt": "9000", "pension_deficit": "250", "preferred_shares": "0",
              "minority_interests": "0"}
    values = [InputValue(i, v) for i, v in shared.items()]
    for case, g, m, s in (("bear", "4", "20", "1.8"), ("base", "8", "25", "2.0"), ("bull", "12", "30", "2.2")):
        values += [InputValue("growth", g, case=case), InputValue("margin", m, case=case),
                   InputValue("sales_to_capital", s, case=case)]
    figures = Figures(revenue="50000", operating_margin="22", invested_capital="30000", balance_day="2026-06-30",
                      price="95", price_day="2026-12-29",
                      shares=Shares(cover="1500", cover_day="2026-07-20", diluted_average="1530",
                                    basic_average="1510"))
    c = base(value(Request(figures=figures, values=tuple(values))))
    assert numbers.text(c.per_share_balance_day.exact, 10) == "106.5693030477"
    assert numbers.text(c.per_share_price_day.exact, 10) == "111.2692306210"
    assert c.operating.used.exact == c.operating.mid_year.exact and len(c.years) == 10


# ------------------------------------------------------------------------- §4g: what the price implies
def priced(*changes, price="25", driver="growth", **more):
    return e2(*changes, figures=e2_figures(price=price), settings=replace(E2_SETTINGS, implied_driver=driver), **more)


@pytest.mark.parametrize("driver,price,shown", [("growth", "25", "17.0"), ("growth", "15", M + "3.8"),
                                                ("margin", "25", "23.1"), ("margin", "12", "12.5")])
def test_identity_7_the_implied_driver_put_back_gives_the_price(driver, price, shown):
    i = priced(price=price, driver=driver).implied
    assert (i.driver, i.outcome, [x.text for x in i.solutions]) == (driver, "one", [shown])
    back = base(priced((driver, str(i.solutions[0].exact), "base"), price=price, driver=driver))
    assert abs(back.per_share_price_day.exact - D(price)) < D("0.005")  # to within half a cent
    assert back.difference.text == "0.0"


def test_the_implied_growth_in_its_three_fixed_forms(monkeypatch):
    one = priced().implied
    assert one.sentence == ("At 25.00 dollars the price needs revenue to grow 17.0% a year for three years, to 1.6 times today's, the "
                            "other assumptions unchanged; Base gives 10.0% a year, 1.3 times.")
    assert (one.low.text, one.high.text, one.base.text, one.between) == (M + "20.0", "25.0", "10.0", None)
    none = priced(price="1000").implied
    assert (none.outcome, none.solutions) == ("none", ())
    assert none.sentence == "No growth within the limits explains this price."
    assert (none.value_at_low.text, none.value_at_high.text) == ("9.56", "29.90")  # both ends: 28.98 at a growth of 25% (§4m, d), 120 days at 10%
    from ingest.valuation import around

    def two_roots(self, growth=None, margin=None, cost=None, forever=None):
        return None if growth is None else 25 + (growth - D("3.14")) * (growth - 21) / 100

    monkeypatch.setattr(around.Around, "again", two_roots)
    several = priced().implied
    assert (several.outcome, [x.text for x in several.solutions], several.between) == (
        "several", ["3.1", "21.0"], "below")
    assert several.sentence == ("Two paths of growth give today's price with the other assumptions at Base: 3.1% and "
                                "21.0% a year over three years. Between them our value is below the price")


def test_the_implied_driver_is_bases_as_used_and_says_when_there_is_no_price():
    assert priced(("growth", "12", "base")).implied.base.text == "12.0"
    assert priced(("growth", "12", "bull")).implied.base.text == "10.0"
    moved = priced(("wacc_direct", "8")).implied  # the other assumptions as Base uses them, mine included
    assert moved.solutions[0].exact < priced().implied.solutions[0].exact
    nothing = e2().implied
    assert (nothing.outcome, nothing.solutions, nothing.sentence) == ("no stored price", (), "no stored price")
    no_day = e2(figures=e2_figures(price="25", price_day=None)).implied
    assert (no_day.outcome, no_day.solutions) == ("no day of the price", ())
    assert priced(("growth", "-100", "base")).implied is None  # Base refused: nothing to search
    assert e2(settings=replace(E2_SETTINGS, implied_driver="beta")).refusals[0].id == "implied_driver"
    typed = priced(*[("growth", "10", "base", t) for t in (1, 2, 3)]).implied
    assert typed.outcome == "none"  # every year typed: the slider moves nothing


def test_the_search_finds_every_crossing_lowest_first():
    from ingest.valuation.around import solve

    with numbers.exact():
        two = solve(lambda x: (x - D("3.14")) * (x - D("41.07")), D(-20), D(60), 800, D("0.005"))
        assert [numbers.text(x, 1) for x in two] == ["3.1", "41.1"]
        assert all(abs((x - D("3.14")) * (x - D("41.07"))) < D("0.005") for x in two)
        assert solve(lambda x: x - 5, D(-20), D(60), 800, D("0.005")) == [D(5)]  # exactly on a step: once
        assert solve(lambda x: x + 20, D(-20), D(60), 800, D("0.005")) == [D(-20)]  # at the lower end
        assert solve(lambda x: x - 60, D(-20), D(60), 800, D("0.005")) == [D(60)]  # at the upper end
        assert solve(lambda x: x * x + 1, D(-20), D(60), 800, D("0.005")) == []
        assert solve(lambda x: None, D(-20), D(60), 800, D("0.005")) == []  # no value anywhere: no solution


def test_the_quick_run_of_base_equals_a_whole_run_of_the_engine():
    from ingest.valuation import around

    seen = []
    original = around.Around.sensitivity

    def keep(self):
        seen.append(self)
        return original(self)

    for changes, figures in (((), e2_figures(price="25")), ((("growth", "0", "base", 2), ("timing", "end")),
                                                             e2_figures(price="25")), ((), e2_figures())):
        around.Around.sensitivity = keep
        try:
            a = e2(*changes, figures=figures, settings=Settings(years=10, growth_years=5, money_digits=3))
        finally:
            around.Around.sensitivity = original
        whole = base(a).per_share_price_day or base(a).per_share_balance_day
        with numbers.exact():
            assert abs(seen[-1].again() - whole.exact) < D("1e-40")
            for growth, margin in ((D(25), None), (None, D(35)), (D(-7), D(4))):
                mine = [(i, str(v), "base") for i, v in (("growth", growth), ("margin", margin)) if v is not None]
                full = base(e2(*changes, *mine, figures=figures, settings=Settings(years=10, growth_years=5)))
                full = full.per_share_price_day or full.per_share_balance_day
                assert abs(seen[-1].again(growth=growth, margin=margin) - full.exact) < D("1e-40")


# ------------------------------------------------------------------------------- §4g: the sensitivity table
def test_sensitivity_five_costs_of_capital_against_five_growth_rates_none_above_base():
    t = priced().sensitivity
    assert [x.text for x in t.costs_of_capital] == ["8.00", "8.50", "9.00", "9.50", "10.00"]
    assert [x.text for x in t.growth_rates] == ["3.00", "2.50", "2.00", "1.50", "1.00"]
    assert len(t.rows) == 5 and all(len(row) == 5 for row in t.rows)
    centre = t.rows[2][0]
    assert centre.value.text == base(priced()).per_share_price_day.text == "21.21"  # Base WACC and Base growth
    low = priced(("risk_free", "2.4")).sensitivity
    assert [x.text for x in low.growth_rates] == ["2.40", "1.90", "1.40", "0.90", "0.40"]
    assert priced(("growth", "-100", "base")).sensitivity is None


def test_sensitivity_cells_are_whole_runs_with_the_cost_of_capital_set_directly():
    rule = Settings(years=3, growth_years=3, growth_held=3, money_digits=3)  # the suggested return is the Base cost of capital, 9%
    table = e2(("wacc_direct", "9"), figures=e2_figures(price="25"), settings=rule).sensitivity
    for r, c, cost, forever in ((4, 0, "10", "3"), (0, 2, "8", "2"), (3, 4, "9.5", "1")):
        whole = base(e2(("wacc_direct", cost), ("growth_forever", forever), figures=e2_figures(price="25"), settings=rule))
        with numbers.exact():
            assert abs(table.rows[r][c].value.exact - whole.per_share_price_day.exact) < D("1e-40")
        assert (table.rows[r][c].cost_of_capital.exact, table.rows[r][c].growth_forever.exact) == (D(cost), D(forever))
    # one rule (the owner, 2026-12-31): the cost of capital set directly at what the parts give is the same table, cell for cell,
    # carried at the cost of equity of the parts either way (before, the two differed by (1.10 / 1.09)^(120 / 365))
    parts, direct = priced().sensitivity, priced(("wacc_direct", "9")).sensitivity
    assert [[cell.value.exact for cell in row] for row in parts.rows] == [[cell.value.exact for cell in row] for row in direct.rows]


def test_sensitivity_marks_the_cell_nearest_the_price_and_leaves_a_broken_cell_empty_with_its_reason():
    t = priced().sensitivity
    marked = [(r, c) for r, row in enumerate(t.rows) for c, cell in enumerate(row) if cell.nearest_the_price]
    assert marked == [(0, 1)] and t.rows[0][1].value.text == "24.95"
    assert not [cell for row in e2().sensitivity.rows for cell in row if cell.nearest_the_price]  # no price
    tight = priced(("wacc_direct", "3.9")).sensitivity
    empty = tight.rows[0][0]
    assert empty.value is None and empty.reason == (
        "Growth for ever of 3.00% is at or above the cost of capital of 2.90%: the value would be without limit. "
        "Lower the growth or raise the cost of capital.")
    assert tight.rows[0][1].value is not None  # 2.50% under 2.90%
    assert tight.rows[1][0].value is not None and tight.rows[2][0].value is not None
    zero = priced(("wacc_direct", "0.9"), ("growth_forever", "-5")).sensitivity
    assert zero.rows[0][0].reason == "The cost of capital must be above zero."
    assert zero.rows[2][0].value is not None


# ------------------------------------------------- §4e, identity 10: the three values out of their order
def test_identity_10_the_three_reasons_and_bear_above_base():
    assert e2().order is None  # the three are equal here: in order
    loss = e2(figures=e2_figures(operating_margin="-10"),
              per_case={"bear": {"growth": "0", "margin": "-10"}, "base": {"growth": "10", "margin": "-10"},
                        "bull": {"growth": "30", "margin": "-10"}})
    assert list(loss.cases) == ["bear", "base", "bull"]  # never sorted
    assert (loss.order.reason, loss.order.scenario) == ("loss", "base")
    assert loss.order.line == "More revenue at a loss costs cash, so faster growth lowers the value here"
    thin = e2(figures=e2_figures(operating_margin="5"),
              per_case={n: {"growth": g, "margin": "5", "sales_to_capital": "0.5"}
                        for n, g in (("bear", "0"), ("base", "10"), ("bull", "20"))})
    assert thin.cases["bull"].per_share_balance_day.exact < thin.cases["base"].per_share_balance_day.exact
    assert thin.order.reason == "return" and thin.order.line == (
        "Each new dollar of capital earns 1.9% against a cost of 9.0%, so faster growth lowers the value here")
    other = e2(per_case={"bear": {"margin": "30"}})  # Bear above Base, by its margin and not by growth
    assert other.cases["bear"].per_share_balance_day.exact > other.cases["base"].per_share_balance_day.exact
    assert (other.order.reason, other.order.scenario) == ("neither", "base")
    assert other.order.line == ("The values follow the assumptions above; the forecast under Assumptions shows year "
                                "by year where they part.")
    usual = e2(per_case={"bear": {"growth": "5"}, "bull": {"growth": "15"}})
    assert usual.order is None
    assert e2(("growth", "-100", "bull")).order is None  # a case without a value: no order to speak of


def test_a_suggestion_outside_a_sensible_range_is_not_judged_only_a_value_of_mine_is():
    # the ranges are what the owner may set (§4b, "The limits bind only the rule"); found by breaking the rule
    c = base(e2(shared={"tax_start": "45", "risk_free": "11"}, per_case={"base": {"growth": "70"}}))
    assert not [w for w in c.warnings if "sensible range" in w.sentence]
    assert said(base(e2(("growth", "70", "base"))), "growth") != []
