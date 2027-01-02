"""SPEC-0027 §4d, rule A (REQ-2708, AC-2732, identity 14 of §4k): a proven return falls slowly.

The expected figures are the specification's own, worked by hand on its second example (three forecast years, a cost
of capital of 9%, growth for ever of 3%, an operating profit after tax of 205.6395 in the first year after the
forecast, whose last year earns 199.65 / 605 = 33.0%).
"""
from __future__ import annotations

from decimal import Decimal as D

import pytest

from ingest.valuation import Figures, History, Request, Settings, core, numbers, sentences, to_plain, value
from ingest.valuation import lab as the_lab
from tests.test_valuation_engine import E2_DRIVERS, E2_SETTINGS, E2_SHARED, base, e2_figures, mine, suggestions

OWN = Settings(years=3, growth_years=3, growth_held=3, money_digits=3)  # no return held by a setting: the rule itself is asked
FIVE = ("12", "18", "21", "24", "40")  # the middle is 21%
AT_BALANCE_DAY = dict(price_day=None)


def a(*changes, returns=FIVE, settings=OWN, per_case=None, **figures):
    values = suggestions(E2_SHARED, E2_DRIVERS, per_case) + mine(*changes)
    history = None if returns is None else History(return_on_capital_values=list(returns))
    return value(Request(figures=e2_figures(**figures), values=tuple(values), settings=settings, history=history))


def t(worth, digits=3):
    return numbers.text(worth, digits)


# ------------------------------------------------------------------------------------------- the formula
def test_the_first_year_earns_the_start_itself_and_the_part_above_the_cost_halves_every_five_years():
    with numbers.exact():
        fall = [core.fading_return(D("0.09"), D("0.21"), k) for k in range(1, 12)]
        assert [t(one * 100, 4) for one in fall[:3]] == ["21.0000", "19.4466", "18.0943"]
        assert fall[0] == D("0.21")
        assert abs(fall[5] - D("0.15")) < D("1e-40") and abs(fall[10] - D("0.12")) < D("1e-40")


def test_a1_the_first_three_years_after_the_forecast_and_the_sum_by_hand():
    with numbers.exact():
        rows = list(core.fading_years(D("205.6395"), D("0.03"), D("0.21"), D("0.09"), 3))
        assert [t(r.nopat) for r in rows] == ["205.640", "211.809", "218.163"]
        assert [t(r.reinvestment) for r in rows] == ["29.377", "32.675", "36.171"]
        assert [t(r.fcff) for r in rows] == ["176.262", "179.133", "181.992"]
        assert [t(r.present_value) for r in rows] == ["161.709", "150.773", "140.531"]
        years = sum(r.present_value for r in core.fading_years(D("205.6395"), D("0.03"), D("0.21"), D("0.09"), 200))
        end = core.terminal_fading(D("266.2"), D("0.03"), D("0.25"), D("0.21"), D("0.09"))
        assert t(years) == "2,555.665" and t(end.value - years) == "0.028" and t(end.value) == "2,555.693"
        assert end.nopat == D("205.6395") and t(end.reinvestment) == "29.377" and t(end.fcff) == "176.262"


def test_a1_a_middle_of_21_starts_at_21():
    c = base(a(**AT_BALANCE_DAY))
    assert c.terminal.value.text == "2,555.693" and c.terminal.present_value_year_end.text == "1,973.464"
    assert c.operating.year_end.text == "2,292.890" and c.operating.mid_year.text == "2,393.848"
    assert c.per_share_balance_day.text == "20.44"
    row = c.inputs["return_new_capital"]
    assert (row.suggestion.text, row.used.text, row.origin) == ("21.00", "21.00", "suggestion")
    rule = c.return_rule
    assert rule.used and rule.count == 5 and (rule.start.text, rule.middle.text, rule.year_last.text) == ("21.00", "21.00", "33.00")
    assert (rule.after_5_years.text, rule.after_10_years.text) == ("15.00", "12.00")
    assert rule.sentence.startswith(
        "Starts at 21.00%, the lowest of this company's own middle return of five years (21.00%), the forecast's year 3 (33.00%) "
        "and the limit of 30%; the part above the cost of capital (9.00%) halves every 5 years. The 5 years and the 30% are judgements.")
    # by economic profit: 500 + 333.315 + (2,555.693 - 665.5) x 0.772183 = 2,292.890
    assert c.economic_profit.total.text == "2,292.890"


def test_a2_the_limit_of_30():
    c = base(a(returns=("40", "45", "52", "60", "70"), **AT_BALANCE_DAY))
    assert c.terminal.value.text == "2,653.355" and c.per_share_balance_day.text == "21.23"
    assert c.return_rule.start.text == "30.00" and c.return_rule.middle.text == "52.00"
    with numbers.exact():
        assert [t(core.fading_return(D("0.09"), D("0.30"), k) * 100, 4) for k in (1, 2, 3)] == ["30.0000", "27.2816", "24.9150"]


@pytest.mark.parametrize(("returns", "said"), [
    (("2", "5", "8", "11", "40"), sentences.RETURN_MIDDLE_NOT_ABOVE.format(m="8.00", w="9.00")),
    (("18", "21", "24", "40"), sentences.RETURN_FEW.format(n=4, s="s")),
    (("21",), sentences.RETURN_FEW.format(n=1, s="")),
    ((), sentences.RETURN_FEW.format(n=0, s="s")),
    (None, sentences.RETURN_FEW.format(n=0, s="s")),
    (("2", "5", "9", "11", "40"), sentences.RETURN_MIDDLE_NOT_ABOVE.format(m="9.00", w="9.00")),  # the middle AT the cost
])
def test_a3_a_middle_at_or_below_the_cost_or_fewer_than_five_returns_the_rule_is_not_used(returns, said):
    c = base(a(returns=returns, **AT_BALANCE_DAY))
    assert c.terminal.value.text == "2,284.883" and c.per_share_balance_day.text == "18.26"
    assert c.inputs["return_new_capital"].suggestion.text == "9.00"
    assert not c.return_rule.used and c.return_rule.sentence == said
    assert said.startswith("New investment earns exactly its cost: ")


def test_a4_a_return_the_owner_types_is_held_for_ever_whatever_the_history():
    for returns in (FIVE, None):
        c = base(a(("return_new_capital", "12"), returns=returns, **AT_BALANCE_DAY))
        assert c.terminal.value.text == "2,570.494" and c.per_share_balance_day.text == "20.56"
    c = base(a(("return_new_capital", "21"), **AT_BALANCE_DAY))
    assert c.terminal.value.text == "2,937.707" and c.per_share_balance_day.text == "23.52"
    row = c.inputs["return_new_capital"]
    assert (row.suggestion.text, row.used.text, row.origin) == ("21.00", "21.00", "mine")  # the suggestion beside it is still the start
    assert not c.return_rule.used and c.return_rule.start.text == "21.00"


def test_the_setting_of_the_hand_examples_still_holds_the_return_and_asks_no_rule():
    c = base(a(settings=E2_SETTINGS, **AT_BALANCE_DAY))
    assert c.terminal.value.text == "2,570.494" and c.return_rule is None


# ------------------------------------------------------------------------------- identity 14: the edges
def test_identity_14_with_the_start_at_the_cost_the_sum_is_the_plain_value():
    with numbers.exact():
        for growth in ("0.03", "0.01", "0"):
            got = core.terminal_fading(D("266.2"), D(growth), D("0.25"), D("0.09"), D("0.09")).value
            plain = D("266.2") * (1 + D(growth)) * D("0.75") / D("0.09")
            assert abs(got / plain - 1) < D("1e-9")


def test_identity_14_with_growth_for_ever_of_zero_the_start_does_not_matter():
    with numbers.exact():
        values = {core.terminal_fading(D("266.2"), D(0), D("0.25"), D(start), D("0.09")).value for start in ("0.09", "0.21", "0.30")}
        assert len({t(one, 9) for one in values}) == 1
    with_rule, without = base(a(("growth_forever", "0"), **AT_BALANCE_DAY)), base(a(("growth_forever", "0"), returns=None, **AT_BALANCE_DAY))
    assert with_rule.per_share_balance_day.exact == pytest.approx(without.per_share_balance_day.exact)
    assert with_rule.per_share_balance_day.text == without.per_share_balance_day.text


def test_identity_14_with_growth_for_ever_below_zero_the_rule_is_not_used():
    with_history, without = base(a(("growth_forever", "-1"), **AT_BALANCE_DAY)), base(a(("growth_forever", "-1"), returns=None, **AT_BALANCE_DAY))
    assert with_history.terminal.value.exact == without.terminal.value.exact
    assert with_history.inputs["return_new_capital"].used.text == "9.00"
    assert not with_history.return_rule.used and with_history.return_rule.sentence == sentences.RETURN_GROWTH_BELOW_ZERO


def test_identity_14_a_higher_start_never_lowers_the_value_and_it_lies_between_the_two_plain_values():
    with numbers.exact():
        values = [core.terminal_fading(D("266.2"), D("0.03"), D("0.25"), D(start) / 100, D("0.09")).value for start in range(9, 31)]
        assert values == sorted(values)
    low = base(a(returns=None, **AT_BALANCE_DAY)).per_share_balance_day
    fall = base(a(**AT_BALANCE_DAY)).per_share_balance_day
    held = base(a(("return_new_capital", "21"), **AT_BALANCE_DAY)).per_share_balance_day
    assert (low.text, fall.text, held.text) == ("18.26", "20.44", "23.52")


def test_identity_14_dcf_and_economic_profit_agree_with_the_fall_in_both_timings():
    for changes in ((), (("timing", "end"),), (("growth", "15", "base"),)):
        c = base(a(*changes, **AT_BALANCE_DAY))
        assert c.return_rule.used
        assert c.economic_profit.total.text == c.operating.year_end.text
        got = the_lab.by_profit(c)
        with numbers.exact():
            assert abs(got.total - c.operating.used.exact) < D("1e-20")


# ------------------------------------------------------------------------------------- the start, case by case
def test_where_the_forecasts_last_year_earns_less_than_the_middle_it_is_the_start():
    c = base(a(returns=("30", "35", "40", "45", "50"), **AT_BALANCE_DAY))  # 33.0% of year 3 is not the lowest: 30% is
    assert c.return_rule.start.text == "30.00"
    c = base(a(("sales_to_capital", "0.4", "base"), **AT_BALANCE_DAY))  # more capital: year 3 earns less than 21%
    last = c.return_on_capital_last_year.exact
    assert D(9) < last < D(21) and c.return_rule.used and c.return_rule.start.exact == c.return_rule.year_last.exact
    assert c.inputs["return_new_capital"].used.exact == c.return_rule.start.exact


def test_where_the_forecasts_last_year_earns_no_more_than_its_cost_the_rule_is_not_used():
    c = base(a(("sales_to_capital", "0.12", "base"), **AT_BALANCE_DAY))
    assert c.return_rule.year_last.exact <= D(9) and not c.return_rule.used
    assert c.inputs["return_new_capital"].used.text == "9.00"
    assert c.return_rule.sentence == sentences.RETURN_YEAR_NOT_ABOVE.format(n=3, y=c.return_rule.year_last.text, w="9.00")


def test_where_the_capital_at_the_start_of_the_last_year_is_at_or_below_zero_that_return_is_left_out():
    c = base(a(invested_capital="-500", **AT_BALANCE_DAY))
    assert c.return_on_capital_last_year is None and c.return_rule.year_last is None
    assert c.return_rule.used and c.return_rule.start.text == "21.00"
    assert c.return_rule.sentence.startswith(sentences.RETURN_FALLS_NO_YEAR.format(r="21.00", m="21.00", n=3, w="9.00"))
    c = base(a(returns=("40", "45", "52", "60", "70"), invested_capital="-500", **AT_BALANCE_DAY))
    assert c.return_rule.start.text == "30.00"


def test_each_case_has_its_own_test_its_own_start_and_its_own_sentence():
    answer = a(("wacc_direct", "25", "bull"), per_case={"bear": {"sales_to_capital": "0.4"}}, **AT_BALANCE_DAY)
    bear, middle, bull = (answer.cases[name] for name in ("bear", "base", "bull"))
    assert bear.return_rule.used and middle.return_rule.used and bear.return_rule.start.exact < middle.return_rule.start.exact
    # a cost set directly above the middle return: the rule is not used, and the return is that cost
    assert not bull.return_rule.used and bull.inputs["return_new_capital"].used.text == "25.00"
    assert bull.return_rule.sentence == sentences.RETURN_MIDDLE_NOT_ABOVE.format(m="21.00", w="25.00")
    assert bear.return_rule.sentence != middle.return_rule.sentence


def test_what_is_refused_of_the_history_is_named():
    values = tuple(suggestions(E2_SHARED, E2_DRIVERS))
    for wrong in ("21", ["21", "x"], [1.5]):
        answer = value(Request(figures=e2_figures(), values=values, settings=OWN, history=History(return_on_capital_values=wrong)))
        assert [r.id for r in answer.refusals] == ["return_on_capital_values"]
    six = value(Request(figures=e2_figures(), values=values, settings=OWN, history=History(return_on_capital_values=["1", *FIVE])))
    assert base(six).return_rule.middle.text == "21.00"  # the newest five


# ------------------------------------------------------------------- every place that runs the calculation again
def priced(*changes, price="22", **more):
    return a(*changes, price=price, **more)


def test_each_cell_of_the_table_is_a_whole_run_of_its_own():
    answer = priced()
    table = answer.sensitivity
    own = base(answer).per_share_price_day
    assert table.rows[2][0].value.text == own.text and table.rows[2][0].value.exact == own.exact
    for r, c in ((0, 0), (0, 4), (1, 2), (3, 1), (4, 4), (4, 0)):
        cell = table.rows[r][c]
        run = base(priced(("wacc_direct", cell.cost_of_capital.text), ("growth_forever", cell.growth_forever.text)))
        assert run.return_rule.used
        assert cell.value.text == run.per_share_price_day.text, (r, c)
    # the rows do not share one return: a lower cost leaves more above it
    assert base(priced(("wacc_direct", "8.00"))).return_rule.start.text == "21.00"


def test_a_cell_whose_cost_is_above_the_middle_return_is_valued_without_the_rule():
    answer = priced(returns=("2", "5", "9.4", "11", "40"))  # above Base's 9%, below the row of 9.5%
    assert base(answer).return_rule.used
    cell = answer.sensitivity.rows[3][0]
    run = base(priced(("wacc_direct", cell.cost_of_capital.text), returns=("2", "5", "9.4", "11", "40")))
    assert not run.return_rule.used and cell.value.text == run.per_share_price_day.text


@pytest.mark.parametrize(("driver", "price"), [("growth", "25"), ("growth", "18"), ("margin", "25")])
def test_identity_7_the_implied_driver_put_back_gives_the_price_under_the_rule(driver, price):
    answer = a(price=price, settings=Settings(years=3, growth_years=3, growth_held=3, money_digits=3, implied_driver=driver))
    implied = answer.implied
    assert implied.outcome == "one" and base(answer).return_rule.used
    with numbers.exact():
        back = base(a((driver, str(implied.solutions[0].exact), "base"), price=price)).per_share_price_day.exact
        assert abs(back - D(price)) <= D("0.005")


def test_what_each_change_did_and_the_as_if_runs_are_whole_runs():
    answer = priced(("growth", "15", "base"))
    alone = base(priced(("growth", "15", "base"))).per_share_price_day
    assert answer.effects.changes[0].value.text == alone.text
    assert answer.effects.at_suggestions["base"].text == base(priced()).per_share_price_day.text


def test_base_if_new_capital_kept_its_return_names_the_fall_it_is_compared_with():
    keeps = priced().keeps_return
    assert keeps.set_by == "fall" and keeps.return_used.text == "21.00" and keeps.return_on_capital.text == "33.0"
    assert "instead of starting at 21.00% and falling to its cost" in keeps.sentence
    assert keeps.value.text == base(priced(("return_new_capital", str(keeps.return_on_capital.exact)))).per_share_price_day.text


def test_the_answer_as_plain_data_carries_the_rule():
    plain = to_plain(a(**AT_BALANCE_DAY))["cases"]["base"]["return_rule"]
    assert plain["used"] is True and plain["start"]["text"] == "21.00" and plain["count"] == 5
    assert isinstance(Figures, type)


def test_where_year_3s_return_is_the_start_itself_holding_it_for_ever_is_still_named_as_a_reason_for_the_gap():
    # the review of f5c3e0a5: year 3 earns 19.48%, below the middle of 21%, so it is the rule's start. "What Base uses" and "what it is
    # changed to" are then one number, and yet they are two things: the one falls to its cost, the other is held for ever
    answer = priced(("sales_to_capital", "0.4", "base"))
    c, keeps = base(answer), answer.keeps_return
    assert c.return_rule.used and c.return_rule.start.exact == c.return_rule.year_last.exact == keeps.return_on_capital.exact
    assert (c.per_share_price_day.text, keeps.value.text) == ("14.92", "17.96") and answer.gap.head == "Why Base stands 32.2% below the price"
    lines = {line.id: line for line in answer.gap.lines}
    assert list(lines) == ["wacc_direct", "return_new_capital"]  # 3.66 and 3.04 dollars nearer the price of 22
    held = lines["return_new_capital"]
    assert (held.value.text, held.closes.text, held.used.exact == held.changed_to.exact) == ("17.96", "3.04", True)
    assert held.sentence == ("The return on new capital after year 3: Base starts at 19.48% and lets the part above its cost halve every 5 years; with "
                             "19.5% held for ever, what capital earns in year 3 of Base, the value would be 17.96 dollars a share, 3.04 dollars more.")


def test_a_return_that_does_not_fall_and_equals_what_it_would_be_changed_to_is_not_named():
    # typed by the owner at the very return year 3 earns: held for ever already, so a change to it changes nothing and is no line
    earned = base(priced(("sales_to_capital", "0.4", "base"))).return_on_capital_last_year.exact
    answer = priced(("sales_to_capital", "0.4", "base"), ("return_new_capital", str(earned)), price="40")
    assert not base(answer).return_rule.used and "return_new_capital" not in [line.id for line in answer.gap.lines]
