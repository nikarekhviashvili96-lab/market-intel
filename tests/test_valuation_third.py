"""PLAN-0018 T1, third spell: the second review's points, the rules found by breaking the code on purpose, peer
multiples (§4i, identities 9 and 12, AC-2718), §4j's warning of the return on capital, a case with a missing input,
a request that arrives as a document, and the printed table."""
from __future__ import annotations

import runpy
from dataclasses import asdict, replace
from decimal import Decimal as D

import pytest
from tests.test_valuation_engine import (
    E2_DRIVERS,
    E2_SETTINGS,
    E2_SHARED,
    base,
    e2,
    e2_figures,
    mine,
    suggestions,
)
from tests.test_valuation_second import M, priced, said

from ingest.valuation import (
    Figures,
    History,
    InputValue,
    Note,
    Peer,
    PeerFigures,
    Request,
    Settings,
    Shares,
    core,
    numbers,
    request_from_document,
    to_plain,
    value,
    value_of_document,
)
from ingest.valuation.table import invented, printed

SPLIT = Shares(cover="100", cover_day="2026-01-20", diluted_average="100", basic_average="100", newest_cover="150",
               newest_cover_day="2026-04-20")
RULE = replace(E2_SETTINGS, return_new_capital=None)  # as a real valuation: the rule sets the return on new capital


# ------------------------------------------------------------------ A. the second review's points
def test_review_a1_no_percent_of_an_effect_when_the_value_at_the_suggestions_is_zero_or_below():
    a = e2(("growth", "5", "base"), shared={"debt": "3000"})
    assert a.effects.at_suggestions["base"].text == M + "4.58"
    change = a.effects.changes[0]
    assert (change.value.text, change.dollars.text, change.percent) == (M + "7.02", M + "2.44", None)
    assert a.effects.together["base"].percent is None and a.effects.together["base"].dollars.text == M + "2.44"
    # found by breaking the rule: a value at the suggestions of exactly zero has no percent either
    with numbers.exact():
        all_of_it = base(e2()).operating.used.exact + 200 - 50  # debt that leaves the equity at exactly nothing
    nothing = e2(("growth", "5", "base"), shared={"debt": str(all_of_it)})
    assert nothing.effects.at_suggestions["base"].exact == 0 and nothing.refusals == ()
    assert nothing.effects.changes[0].percent is None and nothing.effects.changes[0].dollars.exact < 0
    above = e2(("growth", "5", "base")).effects.changes[0]  # above zero the percent is there, as before
    assert above.percent is not None and above.percent.text.startswith(M)


def test_review_a2_the_return_of_reason_2_is_after_the_tax_of_the_last_growth_year_not_of_year_1():
    # tax 0% in year 1, 25% in year 3; sales to capital 0.42, margin 22%: 9.24% before tax would pass a cost of 9.00%
    thin = e2(shared={"tax_start": "0"}, figures=e2_figures(operating_margin="22"),
              per_case={n: {"growth": g, "margin": "22", "sales_to_capital": "0.42"}
                        for n, g in (("bear", "0"), ("base", "10"), ("bull", "20"))})
    worth = [c.per_share_balance_day.exact for c in thin.cases.values()]
    assert worth[0] > worth[1] > worth[2]
    assert base(thin).years[0].tax_rate.text == "0.0" and base(thin).years[2].tax_rate.text == "25.0"
    assert thin.order.reason == "return" and thin.order.line == (
        "Each new dollar of capital earns 6.9% against a cost of 9.0%, so faster growth lowers the value here")


def plain_e2(**more):
    values = [{"id": v.id, "value": v.value, "case": v.case} for v in suggestions(E2_SHARED, E2_DRIVERS)]
    figures = asdict(e2_figures())
    return {"figures": figures, "values": values, "settings": {"money_digits": 3}, **more}


def test_review_a3_a_request_that_arrives_as_a_document_cannot_set_the_return_on_new_capital():
    plain = plain_e2()
    plain["settings"]["return_new_capital"] = "12"
    request, refused = request_from_document(plain)
    assert request is None and [(r.id, r.sentence) for r in refused] == [
        ("return_new_capital", "return_new_capital is not an input.")]
    answer = value_of_document(plain)
    assert answer.cases == {} and answer.refusals == refused  # no number at all
    as_values = plain_e2()
    as_values["values"].append({"id": "return_new_capital", "value": "12"})  # nor as a suggestion from outside
    assert "return_new_capital" in [r.id for r in value_of_document(as_values).refusals]


def test_review_a3_a_document_gives_what_the_same_request_in_code_gives_and_refuses_what_it_does_not_know():
    request, refused = request_from_document(plain_e2(document={"base": {"growth": "12"}}))
    assert refused == () and isinstance(request.figures.shares, Shares)
    assert request.settings == Settings(money_digits=3)  # ten years, five of growth: a real valuation
    direct = e2(("growth", "12", "base"), settings=Settings(money_digits=3))
    assert to_plain(value(request)) == to_plain(direct)
    assert to_plain(value_of_document(plain_e2(document={"base": {"growth": "12"}}))) == to_plain(direct)
    for wrong, rid in ((None, "request"), ({**plain_e2(), "proof": "x"}, "proof"),
                       ({**plain_e2(), "figures": {**plain_e2()["figures"], "ebit": "1"}}, "ebit"),
                       ({**plain_e2(), "values": "none"}, "values"),
                       ({**plain_e2(), "values": [{"id": "growth", "worth": "1"}]}, "worth"),
                       ({**plain_e2(), "values": [{"id": 7, "value": "1"}]}, "values"),
                       ({**plain_e2(), "values": [{"id": "growth"}]}, "values"),
                       ({**plain_e2(), "values": ["growth"]}, "values"),
                       ({**plain_e2(), "peers": {"peers": [{"ev_to_ebitda": "9"}]}}, "peers"),
                       ({**plain_e2(), "settings": []}, "settings"),
                       ({**plain_e2(), "peers": {"peers": "all"}}, "peers"),
                       ({**plain_e2(), "peers": {"peers": [{"name": "A", "pe": "1"}]}}, "pe")):
        answer = value_of_document(wrong)
        assert answer.cases == {} and rid in [r.id for r in answer.refusals], rid
    peers = {"peers": [{"name": n, "price_to_earnings": m} for n, m in (("A", "10"), ("B", "12"), ("C", "14"))],
             "net_income": "100", "share_count": "50"}
    assert value_of_document(plain_e2(peers=peers)).peer_multiples.lines["price_to_earnings"].value.text == "24.00"


def test_the_number_of_years_is_the_hand_examples_own_and_no_document_can_set_it():
    for key, worth in (("years", 3), ("growth_years", 3), ("years", 10), ("growth_years", 5), ("growth_held", 3), ("growth_held", 0)):
        plain = plain_e2()
        plain["settings"][key] = worth
        request, refused = request_from_document(plain)
        assert request is None and [(r.id, r.sentence) for r in refused] == [(key, f"{key} is not an input.")]
        assert value_of_document(plain).cases == {}
    ten = value_of_document(plain_e2())
    assert [len(c.years) for c in ten.cases.values()] == [10, 10, 10]
    assert base(ten).years[4].growth.text == "4.2" and base(ten).years[9].growth.text == "3.2"  # 3 + 7 x 0.7^5 and 3 + 7 x 0.7^10
    assert value_of_document({**plain_e2(), "settings": {"implied_driver": "margin"}}).refusals == ()


def test_the_searches_can_be_left_out_so_that_a_moved_slider_is_answered_fast():
    given = PeerFigures(peers=FOUR, **{**OWN, "net_income": "100"})

    def run(searches, **more):
        return value(Request(e2_figures(**{"price": "25", **more}), suggestions(E2_SHARED, E2_DRIVERS),
                             replace(E2_SETTINGS, searches=searches), None, given))

    whole, fast = run(True), run(False)
    assert whole == value(Request(e2_figures(price="25"), suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS, None, given))
    assert (fast.implied.outcome, fast.implied.solutions, fast.implied.sentence) == ("not asked", (), None)
    assert (fast.implied.base.text, fast.implied.low.text, fast.implied.high.text) == ("10.0", M + "20.0", "25.0")
    for name, line in fast.peer_multiples.lines.items():
        full = whole.peer_multiples.lines[name]
        assert (line.implied_growth, line.why, line.why_not) == (None, None, "the searches were not asked for")
        assert replace(line, why_not=None) == replace(full, implied_growth=None, why=None)  # every value the same
    assert replace(fast, implied=None, peer_multiples=None) == replace(whole, implied=None, peer_multiples=None)
    assert fast.sensitivity == whole.sensitivity and fast.sensitivity is not None
    # what is no search stays said as it is
    assert run(False, price_day=None).implied.outcome == "no day of the price"
    assert run(False, price=None).implied.outcome == "no stored price"
    calls = []
    from ingest.valuation import around

    original = around.solve
    try:
        around.solve = lambda *a, **k: calls.append(1) or original(*a, **k)
        run(False)
        assert calls == []
        run(True)
        assert len(calls) == 8  # the implied growth and the three multiples, each in whole tenths and the rest up to the end
    finally:
        around.solve = original
    for wrong in (None, 0, 1, "no", "false"):
        assert [r.id for r in run(wrong).refusals] == ["searches"], wrong
    plain = plain_e2()
    plain["figures"]["price"] = "25"
    plain["settings"]["searches"] = False
    assert value_of_document(plain).implied.outcome == "not asked"


def test_the_reviewers_case_of_reason_2_with_no_tax_in_the_first_year():
    shared = {"risk_free": "4.2", "equity_premium": "4.6", "beta_unlevered": "0.95", "debt_weight": "12",
              "debt_spread": "0.6", "tax_capital": "21", "tax_start": "0", "tax_end": "21", "cash": "8000",
              "long_term_investments": "3000", "debt": "9000", "pension_deficit": "250", "preferred_shares": "0",
              "minority_interests": "0"}
    figures = Figures(revenue="50000", operating_margin="22", invested_capital="30000", balance_day="2026-06-30",
                      price="95", price_day="2026-12-29",
                      shares=Shares(cover="1500", cover_day="2026-07-20", diluted_average="1530", basic_average="1510"))
    per_case = {name: {"growth": g} for name, g in (("bear", "4"), ("base", "8"), ("bull", "12"))}
    a = value(Request(figures, suggestions(shared, {"margin": "22", "sales_to_capital": "0.4"}, per_case)))
    assert a.refusals == ()
    assert [c.per_share_price_day.text for c in a.cases.values()] == ["81.18", "80.84", "80.48"]  # by hand, as the case above
    assert (a.order.reason, a.order.scenario) == ("return", "base")
    assert a.order.line == ("Each new dollar of capital earns 8.0% against a cost of 8.4%, so faster growth lowers "
                            "the value here")
    assert base(a).years[0].tax_rate.text == "0.0"  # at the rate of year 1 it would earn 8.8%, above the cost


def test_review_a3_an_answer_made_with_the_examples_setting_says_so():
    marked = e2()
    for name in ("bear", "base", "bull"):
        assert [w.sentence for w in marked.cases[name].warnings if w.id == "settings"] == [
            "The suggested return on new capital is held at 12.00% by the setting of the hand examples, not by the "
            "rule."]
    assert [w for w in marked.warnings if w.id == "settings"]
    assert not [w for w in e2(settings=RULE).warnings if w.id == "settings"]


def test_review_a4_a_price_with_its_day_but_no_value_per_share_does_not_say_the_day_is_missing():
    split = e2(figures=e2_figures(price="25", shares=SPLIT))
    assert split.cases["base"].per_share_balance_day is None
    assert (split.implied.outcome, split.implied.solutions) == ("no value at the day of the price", ())
    assert e2(figures=e2_figures(price="25", price_day=None)).implied.outcome == "no day of the price"
    # found by breaking the rule: with no value per share there is no table to show
    assert split.sensitivity is None and priced().sensitivity is not None


def test_review_a4_the_weight_of_equity_of_mine_is_judged_as_the_weight_of_debt_it_sets():
    sentence = "The weight of debt of 80.1% is outside the sensible range of 0.0% to 80.0%."
    assert said(base(e2(("equity_weight", "19.9"))), "debt_weight") == [sentence]
    assert said(base(e2(("debt_weight", "80.1"))), "debt_weight") == [sentence]
    assert said(base(e2(("equity_weight", "20"))), "debt_weight") == []
    assert said(base(e2()), "debt_weight") == []  # the suggestion itself is never judged


def test_review_a4_a_line_of_mine_against_a_suggestion_of_zero_is_said():
    assert said(base(e2(("long_term_investments", "50"))), "long_term_investments") == [
        "Long-term investments of 50.000 is outside the sensible range of 0.000 to 0.000."]
    assert said(base(e2(("long_term_investments", "0"))), "long_term_investments") == []


def test_review_a4_three_solutions_are_said_in_words_that_are_true_of_three(monkeypatch):
    from ingest.valuation import around

    def three_roots(self, growth=None, margin=None, cost=None, forever=None):
        return None if growth is None else 25 + (growth - 3) * (growth - 14) * (growth - 21) / 1000

    monkeypatch.setattr(around.Around, "again", three_roots)
    i = priced().implied
    assert (i.outcome, [x.text for x in i.solutions], i.between) == ("several", ["3.0", "14.0", "21.0"], "above")
    assert i.sentence == ("Three paths of growth give today's price with the other assumptions at Base: 3.0%, 14.0% "
                          "and 21.0% a year over three years. Between the first two our value is above the price")


def test_review_a4_with_a_return_of_zero_the_tables_other_columns_give_the_sentence_of_the_return():
    t = priced(("growth_forever", "0"), ("return_new_capital", "0")).sensitivity
    reason = ("With a return on new capital of 0% the investment that growth needs has no value: set a return, or a "
              "growth for ever of 0%.")
    for row in t.rows:
        assert row[0].value is not None and row[0].reason is None  # growth for ever 0%: no investment is needed
        assert [(cell.value, cell.reason) for cell in row[1:]] == [(None, reason)] * 4


# ------------------------------------------- B. rules found by breaking the code on purpose (val2/mutate2.py)
def test_a_return_on_new_capital_equal_to_growth_for_ever_pays_for_it_exactly():
    at = said(base(e2(("return_new_capital", "3"))), "return_new_capital")
    assert at == ["The return on new capital of 3.00% is outside the sensible range of 9.00% to 30.00%."]
    assert said(base(e2(("return_new_capital", "2.9"))), "return_new_capital") == [
        "A return of 2.90% does not pay for growth of 3.00%: the firm would invest more than it earns, for ever."]


def test_a_bridge_line_of_mine_of_exactly_zero_is_not_below_zero():
    assert said(base(e2(("cash", "0"))), "cash") == [
        "Cash and short-term investments of 0.000 is outside the sensible range of 100.000 to 400.000."]
    assert "below zero" in said(base(e2(("cash", "-1"))), "cash")[0]


def test_rule_6_compares_the_tax_rate_of_the_cost_of_capital_with_the_rate_of_the_last_year_and_after():
    same_as_the_first_year = base(e2(shared={"tax_capital": "20", "tax_start": "20", "tax_end": "25"}))
    assert said(same_as_the_first_year, "tax_capital") == [
        "The tax rate in the cost of capital is 20.0%; the tax rate on operating profit in the last forecast year "
        "and after is 25.0%."]
    same_as_the_last_year = base(e2(shared={"tax_capital": "25", "tax_start": "20", "tax_end": "25"}))
    assert said(same_as_the_last_year, "tax_capital") == []


def test_identity_7_holds_to_half_a_cent_for_a_share_worth_thousands():
    # the same company with a thousandth of the shares: one point of growth moves the value by hundreds of dollars
    few = Shares(cover="0.1", cover_day="2026-01-20", diluted_average="0.1", basic_average="0.1")

    def run(*changes):
        return e2(*changes, figures=e2_figures(price="25000", shares=few))

    i = run().implied
    assert (i.outcome, len(i.solutions)) == ("one", 1)
    back = base(run(("growth", str(i.solutions[0].exact), "base")))
    assert abs(back.per_share_price_day.exact - D("25000")) < D("0.005")


def test_no_cell_is_marked_nearest_the_price_when_the_value_is_not_carried_to_the_day_of_the_price():
    t = e2(figures=e2_figures(price="25", price_day=None)).sensitivity
    assert t is not None and not [cell for row in t.rows for cell in row if cell.nearest_the_price]
    assert [cell for row in priced().sensitivity.rows for cell in row if cell.nearest_the_price]


# --------------------------------------------- C. §4i: peer multiples (AC-2718, identities 9 and 12)
FOUR = (Peer("Alder", "10", "2", "20"), Peer("Birch", "12", "3", "25"), Peer("Cedar", "14", "4", "30"),
        Peer("Dogwood", "8", "1", None))
OWN = dict(ebitda="100", revenue="500", net_income="40", net_debt="50", non_controlling_interests="20",
           redeemable_interests="5", preferred_shares="10", share_count="100")


def peers(listed=FOUR, **over):
    return value(Request(
        e2_figures(price="25"), suggestions(E2_SHARED, E2_DRIVERS), RULE, None,
        PeerFigures(peers=listed, **{**OWN, **over}))).peer_multiples


def test_ac_2718_four_peers_give_a_value_per_share_at_their_median_for_each_multiple_with_the_peers_named():
    p = peers()
    a = p.lines["ev_to_ebitda"]
    assert a.shown and a.reason is None
    assert [(n, m.text) for n, m in a.peers] == [("Alder", "10.00"), ("Birch", "12.00"), ("Cedar", "14.00"),
                                                 ("Dogwood", "8.00")]
    assert (a.lower_quartile.text, a.median.text, a.upper_quartile.text) == ("9.50", "11.00", "12.50")
    # by hand: (11 x 100 - 50 - 20 - 5 - 10) / 100 = 10.15; at the quartiles 8.65 and 11.65
    assert (a.value_low.text, a.value.text, a.value_high.text, a.figure.text) == ("8.65", "10.15", "11.65", "100")
    b = p.lines["ev_to_revenue"]
    assert (b.median.text, b.value.text) == ("2.50", "11.65")  # (2.5 x 500 - 85) / 100
    c = p.lines["price_to_earnings"]  # three peers have it: 25 x 40 / 100, and no line is taken off
    assert ([n for n, _ in c.peers], c.median.text, c.value.text) == (["Alder", "Birch", "Cedar"], "25.00", "10.00")
    assert (c.value_low.text, c.value_high.text) == ("9.00", "11.00")
    assert list(p.lines) == ["ev_to_ebitda", "ev_to_revenue", "price_to_earnings"] and p.refusals == ()
    assert p.note.startswith("Independent of the forecast.")


def test_ac_2718_fewer_than_three_peers_and_a_multiple_of_a_negative_figure_are_not_shown():
    two = peers(FOUR[:2])
    for line in two.lines.values():
        assert (line.shown, line.reason, line.value, line.median) == (False, "fewer than three peers", None, None)
        assert [n for n, _ in line.peers] == ["Alder", "Birch"]  # the peers there are stay named
    assert peers().lines["price_to_earnings"].shown and len(peers(FOUR[:3]).lines["ev_to_ebitda"].peers) == 3
    loss = peers(net_income="-40", ebitda="0")
    assert (loss.lines["price_to_earnings"].shown, loss.lines["price_to_earnings"].reason) == (
        False, "The company's own net income is not above zero: a multiple of it gives no value.")
    assert loss.lines["ev_to_ebitda"].reason == "The company's own EBITDA is not above zero: a multiple of it gives no value."
    assert loss.lines["ev_to_revenue"].shown
    # a peer's own multiple of a negative figure is no multiple: it is left out of the median
    with_a_loss = peers((*FOUR[:2], Peer("Elm", "-7", "3", "-12"), Peer("Fir", "11", None, "22")))
    assert [n for n, _ in with_a_loss.lines["ev_to_ebitda"].peers] == ["Alder", "Birch", "Fir"]
    assert with_a_loss.lines["ev_to_revenue"].median.text == "3.00"
    assert with_a_loss.lines["price_to_earnings"].median.text == "22.00"


def test_without_the_amount_of_the_preferred_shares_the_two_enterprise_value_multiples_give_no_value():
    p = peers(preferred_shares=None)
    for multiple in ("ev_to_ebitda", "ev_to_revenue"):
        assert (p.lines[multiple].shown, p.lines[multiple].reason) == (
            False, "the amount of the preferred shares is missing")
    assert p.lines["price_to_earnings"].value.text == "10.00"  # needs no enterprise value
    assert peers(net_debt=None).lines["ev_to_ebitda"].reason == "net debt is missing"
    assert peers(net_debt=None).lines["price_to_earnings"].shown
    assert peers(share_count=None).lines["price_to_earnings"].reason == "the number of shares is missing"
    assert peers(share_count="0").lines["ev_to_revenue"].reason == "The number of shares must be above zero."
    assert peers(revenue=None).lines["ev_to_revenue"].reason == "revenue is missing"


def test_identity_12_a_company_valued_at_its_own_multiple_gets_its_own_price_back_to_the_cent():
    price, count = D("187.43"), D("3391.7")
    lines = {"net_debt": D("-1234.5"), "non_controlling_interests": D("77.7"), "redeemable_interests": D("12.3"),
             "preferred_shares": D("5750")}
    figures = {"ebitda": D("10444.4"), "revenue": D("66517.1"), "net_income": D("3333.3")}
    with numbers.exact():
        enterprise = price * count + sum(lines.values())
        own = (enterprise / figures["ebitda"], enterprise / figures["revenue"], price * count / figures["net_income"])
    same = tuple(Peer(name, *own) for name in ("Alder", "Birch", "Cedar"))
    p = peers(same, share_count=count, **lines, **figures)
    for line in p.lines.values():
        assert (line.value_low.text, line.value.text, line.value_high.text) == ("187.43",) * 3, line.multiple
        assert abs(line.value.exact - price) < D("1e-40")
    # no carrying forward and no dilution: the day of the price and the averages play no part
    later = value(Request(e2_figures(price="25", price_day="2026-12-01"), suggestions(E2_SHARED, E2_DRIVERS), RULE,
                          None, PeerFigures(peers=same, share_count=count, **lines, **figures))).peer_multiples
    assert later == p


def test_identity_9_changing_the_peers_changes_the_peer_line_and_nothing_in_the_headline():
    def run(given):
        return value(Request(e2_figures(price="25"), suggestions(E2_SHARED, E2_DRIVERS), RULE, None, given))

    without, first = run(None), run(PeerFigures(peers=FOUR, **OWN))
    second = run(PeerFigures(peers=tuple(Peer(p.name, "30", "9", "50") for p in FOUR), **OWN))
    assert without.peer_multiples is None and first.peer_multiples != second.peer_multiples
    assert replace(first, peer_multiples=None) == without == replace(second, peer_multiples=None)
    assert [c.per_share_price_day.text for c in first.cases.values()] == [
        c.per_share_price_day.text for c in second.cases.values()]
    broken = run(PeerFigures(peers=(Peer("Alder", "ten"), "Birch"), **{**OWN, "ebitda": True}))
    assert replace(broken, peer_multiples=None) == without  # a refused check takes nothing from the headline
    assert sorted(r.id for r in broken.peer_multiples.refusals) == ["ebitda", "peers"]
    assert not [line for line in broken.peer_multiples.lines.values() if line.shown]
    assert [r.id for r in run("peers").peer_multiples.refusals] == ["peers"]
    assert [r.id for r in run(PeerFigures(peers=(Peer("Alder", "ten"),), **OWN)).peer_multiples.refusals] == [
        "ev_to_ebitda of Alder"]


def test_why_the_two_differ_is_said_in_the_fixed_form_with_the_growth_the_peers_value_implies():
    def run(given, **figures):
        return value(Request(e2_figures(price="25", **figures), suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS,
                             None, given))

    # P/E 25 x net income 100 / 100 shares = 25.00 a share: the growth the price of 25.00 implies, 17.0% (§4g's test)
    at_25 = PeerFigures(peers=FOUR, **{**OWN, "net_income": "100"})
    a = run(at_25)
    line = a.peer_multiples.lines["price_to_earnings"]
    assert (line.value.text, line.implied_growth.text, a.implied.solutions[0].text) == ("25.00", "17.0", "17.0")
    assert line.why == ("The peers' multiple values this year's profit; the DCF values three years of forecast. At "
                        "the peers' median multiple the price of this company would imply revenue growth of 17.0% "
                        "a year over three years (Base: 10.0%).")
    put_back = e2(("growth", str(line.implied_growth.exact), "base"), figures=e2_figures(price="25"))
    assert abs(base(put_back).per_share_price_day.exact - line.value.exact) < D("0.005")
    assert replace(a, peer_multiples=None) == run(None)  # the line reads the forecast and changes nothing in it
    far = a.peer_multiples.lines["ev_to_ebitda"]  # 10.15 a share: within the range searched, its own rate
    assert far.implied_growth is not None and far.implied_growth.exact < 0 and "(Base: 10.0%)" in far.why
    out_of_reach = run(PeerFigures(peers=FOUR, **{**OWN, "net_income": "1000"}))  # 250.00 a share: no such growth
    line = out_of_reach.peer_multiples.lines["price_to_earnings"]
    assert (line.value.text, line.implied_growth, line.why) == ("250.00", None, None)
    assert (line.why_not, a.peer_multiples.lines["price_to_earnings"].why_not) == (
        "The peers' multiple values this year's profit; the DCF values three years of forecast. No growth within the limits explains the "
        "peers' multiple.", None)
    for silent in (run(at_25, price_day=None), run(at_25, shares=SPLIT)):
        line = silent.peer_multiples.lines["price_to_earnings"]  # no value at the day of the price: no such line
        assert (line.value.text, line.implied_growth, line.why) == ("25.00", None, None)
        assert line.why_not == "the forecast gives no value at the day of the price to compare with"
    refused = value(Request(e2_figures(price="25"), [], E2_SETTINGS, None, at_25))  # no forecast at all
    assert refused.peer_multiples.lines["price_to_earnings"].why_not == (
        "the forecast gives no value at the day of the price to compare with")
    assert refused.peer_multiples.lines["price_to_earnings"].value.text == "25.00"
    assert [line.why_not for line in run(PeerFigures(peers=FOUR[:2], **OWN)).peer_multiples.lines.values()] == [
        None] * 3  # a multiple that is not shown has its own reason already


def test_more_than_one_growth_rate_for_the_peers_value_gives_the_reason_and_no_sentence(monkeypatch):
    from ingest.valuation import around

    def two_roots(self, growth=None, margin=None, cost=None, forever=None):
        return None if growth is None else 25 + (growth - D("3.14")) * (growth - 21) / 100

    monkeypatch.setattr(around.Around, "again", two_roots)
    a = value(Request(e2_figures(price="25"), suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS, None,
                      PeerFigures(peers=FOUR, **{**OWN, "net_income": "100"})))
    line = a.peer_multiples.lines["price_to_earnings"]
    assert (line.implied_growth, line.why, line.why_not) == (
        None, None, "more than one path of growth gives the peers' value with the other assumptions at Base")


def test_a_financial_company_gets_no_peer_check_at_all():
    given = PeerFigures(peers=FOUR, **OWN)
    for flag in (True, "yes", None, 1):
        a = value(Request(e2_figures(price="25", financial=flag), suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS,
                          None, given))
        assert [r.id for r in a.refusals] == ["method"] and a.cases == {} and a.peer_multiples is None, flag
    assert "PEER MULTIPLES" not in printed(a)
    plain = plain_e2(peers={"peers": [], "net_income": "100"})
    plain["figures"]["financial"] = True
    assert value_of_document(plain).peer_multiples is None
    assert peers().lines["price_to_earnings"].shown  # the same check for a company that is not financial


def test_a_peer_line_says_who_was_left_out_and_why_and_no_peer_counts_twice():
    p = peers((*FOUR, Peer("Elm", "-7", "0", "18"), Peer("Fir", "11", None, "22")))
    assert p.lines["ev_to_ebitda"].left_out == (("Elm", "multiple at or below zero"),)
    assert p.lines["ev_to_revenue"].left_out == (("Elm", "multiple at or below zero"), ("Fir", "no multiple stored"))
    assert p.lines["price_to_earnings"].left_out == (("Dogwood", "no multiple stored"),)
    assert [n for n, _ in p.lines["ev_to_revenue"].peers] == ["Alder", "Birch", "Cedar", "Dogwood"]
    two = peers((*FOUR[:2], Peer("Elm", "-7", None, None)))  # a line that is not shown names them too
    assert (two.lines["ev_to_ebitda"].reason, two.lines["ev_to_ebitda"].left_out) == (
        "fewer than three peers", (("Elm", "multiple at or below zero"),))
    assert peers().lines["ev_to_ebitda"].left_out == ()
    twice = peers((*FOUR, Peer("Alder", "10", "2", "20")))
    assert [r.id for r in twice.refusals] == ["peers"] and not [x for x in twice.lines.values() if x.shown]
    assert p.quartile_rule == twice.quartile_rule == (
        "The peers' multiples are put in order; the median and the two quartiles are read at the half and the two "
        "quarters of the way from the lowest to the highest, on a straight line between the two neighbouring "
        "multiples.")
    table = printed(value(Request(e2_figures(price="25"), suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS, None,
                                  PeerFigures(peers=(*FOUR, Peer("Elm", "-7", "0", "18")), **OWN))))
    assert "ev_to_revenue, left out: Elm (multiple at or below zero)" in table and p.quartile_rule in table
    assert "price_to_earnings, left out: Dogwood (no multiple stored)" in table


def test_the_quartiles_lie_on_a_straight_line_between_their_neighbours():
    from ingest.valuation.peers import quartile

    with numbers.exact():
        assert [quartile([D(1), D(2), D(3)], q) for q in (1, 2, 3)] == [D("1.5"), D(2), D("2.5")]
        assert [quartile([D(1), D(2), D(3), D(10)], q) for q in (1, 2, 3)] == [D("1.75"), D("2.5"), D("4.75")]
        assert [quartile([D(k) for k in range(1, 6)], q) for q in (1, 2, 3)] == [D(2), D(3), D(4)]


# ---------------------------------- D. §4j: the return on capital of the last year against the company's median
def with_history(median, years=None, note=None, **more):
    return value(Request(e2_figures(), suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS,
                         history=History(median, years, note), **more))


def test_4j_the_return_of_the_last_forecast_year_more_than_twice_the_companys_median_is_said():
    c = base(with_history("10", 5, ""))
    assert c.return_on_capital_last_year.text == "33.0"
    assert said(c, "return_on_capital") == [
        "The return on invested capital of the last forecast year, 33.0%, is more than twice the company's own "
        "median of 10.0% over 5 years."]
    few = "The median return on invested capital is of 3 years, fewer than five."  # the inputs' own sentence
    assert said(base(with_history("16.4", 3, few)), "return_on_capital") == [
        "The return on invested capital of the last forecast year, 33.0%, is more than twice the company's own "
        "median of 16.4% over 3 years. " + few]
    assert said(base(with_history("10")), "return_on_capital")[0].endswith("median of 10.0%.")
    assert said(base(with_history("10", 1)), "return_on_capital")[0].endswith("median of 10.0% of one year.")
    assert said(base(with_history("16.5", 5)), "return_on_capital") == []  # exactly twice is not more than twice
    assert said(base(e2()), "return_on_capital") == []  # no median sent: nothing to compare with
    none_yet = with_history(None, 0, "")  # no year behind it: no median, and nothing refused
    assert none_yet.refusals == () and said(base(none_yet), "return_on_capital") == []
    for median in ("0", "-3"):  # found by breaking the rule: there is no "twice" of nothing or of a loss
        assert said(base(with_history(median, 5)), "return_on_capital") == []
    assert base(with_history("10", 5)).per_share_price_day == base(e2()).per_share_price_day  # no value removed
    for wrong, rid in ((History("ten"), "return_on_capital_median"), (History("10", "five"), "return_on_capital_years"),
                       (History("10", -1), "return_on_capital_years"), (History("10", 5, 7), "return_on_capital_note"),
                       ({"return_on_capital_median": "10"}, "history")):
        refused = value(Request(e2_figures(), suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS, history=wrong))
        assert [r.id for r in refused.refusals] == [rid]


def test_the_history_arrives_under_its_own_key_as_the_inputs_builder_writes_it():
    history = {"return_on_capital_median": "10", "return_on_capital_years": 5, "return_on_capital_note": ""}
    c = value_of_document(plain_e2(history=history)).cases["base"]
    assert said(c, "return_on_capital")[0].endswith("more than twice the company's own median of 10.0% over 5 years.")
    refused = value_of_document(plain_e2(history={**history, "margin_median": "20"}))  # a key it does not know
    assert refused.cases == {} and [r.id for r in refused.refusals] == ["margin_median"]
    assert [r.id for r in value_of_document(plain_e2(history="none")).refusals] == ["history"]


# ---------------------------------------------------------- the caller's own warnings, and each thing said once
def test_the_callers_notes_pass_through_unchanged_and_stand_in_place_of_the_engines_own_not_counted_lines():
    def run(*notes):
        return value(Request(e2_figures(), suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS, notes=notes))

    absent = [v for v in suggestions(E2_SHARED, E2_DRIVERS) if v.id not in ("long_term_investments", "pension_deficit")]

    def not_counted(*notes):
        return value(Request(e2_figures(), absent, E2_SETTINGS, notes=notes))

    alone = not_counted()
    assert [(w.id, w.case, w.sentence) for w in alone.warnings
            if w.id in ("long_term_investments", "pension_deficit")] == [
        ("long_term_investments", "all three", "long-term investments are not counted"),
        ("pension_deficit", "all three", "pension and other retirement deficits are not taken off")]
    mine = Note("long_term_investments", "Long-term investments are not counted: the report gives no amount.")
    noted = not_counted(mine, Note("price", "The price is 40 days old."))
    assert noted.notes == (mine, Note("price", "The price is 40 days old."))  # unchanged, in the order given
    assert [w.id for w in noted.warnings if w.id in ("long_term_investments", "pension_deficit")] == ["pension_deficit"]
    both = not_counted(mine, Note("pension_deficit", "No pension amount is stored."))
    assert not [w for w in both.warnings if w.id in ("long_term_investments", "pension_deficit")]
    assert [c.per_share_price_day for c in both.cases.values()] == [c.per_share_price_day for c in alone.cases.values()]
    assert base(both).inputs["pension_deficit"].origin == "not counted"
    # a note about an amount that IS counted changes nothing but is still handed on
    assert replace(run(mine), notes=()) == run() and run(mine).notes == (mine,)
    # the engine's own two stay its own: margin of year 0 below zero, and no dilution
    kept = value(Request(e2_figures(operating_margin="-5", shares=Shares(cover="100", cover_day="2026-01-20")),
                         suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS,
                         notes=(Note("margin_year_0", "x"), Note("share_count", "y"))))
    assert {"margin_year_0", "share_count"} <= {w.id for w in kept.warnings}
    table = printed(noted)
    assert table.index("price: The price is 40 days old.") < table.index("pension and other retirement deficits")
    for wrong in ("a note", (("price", "old"),), (Note("price", 7),), (Note(None, "old"),)):
        refused = value(Request(e2_figures(), suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS, notes=wrong))
        assert [r.id for r in refused.refusals] == ["notes"]
    plain = value_of_document(plain_e2(notes=[{"id": "price", "text": "The price is 40 days old."}]))
    assert plain.notes == (Note("price", "The price is 40 days old."),)
    assert [r.id for r in value_of_document(plain_e2(notes=[{"id": "price", "words": "old"}])).refusals] == [
        "words", "notes"]
    assert [r.id for r in value_of_document(plain_e2(notes="old")).refusals] == ["notes"]
    for nothing in (0, {}, "", False):  # found in review: what is not a list is refused, never read as "no notes"
        assert [r.id for r in value_of_document(plain_e2(notes=nothing)).refusals] == ["notes"], nothing
        refused = value(Request(e2_figures(), suggestions(E2_SHARED, E2_DRIVERS), E2_SETTINGS, notes=nothing))
        assert [r.id for r in refused.refusals] == ["notes"], nothing
    assert value_of_document(plain_e2(notes=None)).refusals == () and value_of_document(plain_e2(notes=[])).notes == ()
    # a note that says nothing does not silence the engine's own line
    for text in ("", "   "):
        silent = not_counted(Note("long_term_investments", text), Note("pension_deficit", "No amount is stored."))
        assert [w.id for w in silent.warnings if w.id in ("long_term_investments", "pension_deficit")] == [
            "long_term_investments"]
        assert silent.notes[0] == Note("long_term_investments", text)  # handed on as it came all the same


def test_what_all_three_cases_say_in_the_same_words_stands_once_in_the_general_list():
    a = e2(("return_new_capital", "0"))
    sentence = ("With a return on new capital of 0% the investment that growth needs has no value: set a return, or a "
                "growth for ever of 0%.")
    assert [(r.id, r.case, r.sentence) for r in a.refusals] == [("return_new_capital", "all three", sentence)]
    for name, case in a.cases.items():  # each case still carries its own
        assert [(r.id, r.case) for r in case.refusals] == [("return_new_capital", name)]
    w = e2().warnings
    assert len(w) == len(set(w)) and [x.case for x in w if x.id == "settings"] == ["all three"]
    assert [x.case for x in w if x.id == "tax_capital"] == ["all three"]
    one = e2(("margin", "-5", "bull"))  # what one case alone says keeps its name
    assert "bull" in {x.case for x in one.warnings} and "all three" in {x.case for x in one.warnings}
    two = without_a_margin_for_bear_and_bull()
    assert [(r.id, r.case) for r in two.refusals] == [("margin", "bear"), ("margin", "bull")]
    first_two = e2(("growth", "-100", "bear"), ("growth", "-100", "base"))  # found by breaking the rule
    assert [(r.id, r.case) for r in first_two.refusals] == [("growth", "bear"), ("growth", "base")]
    differing = e2(("growth_forever", "9.5", "base"), ("growth_forever", "9.2", "bull"),
                   ("growth_forever", "9.1", "bear"))
    assert sorted(r.case for r in differing.refusals) == ["base", "bear", "bull"]  # three sentences, three lines


# ------------------------------------------------- E. one case without an input: the others still come out
def without_a_margin_for_bear_and_bull(price="25"):
    drivers = {k: v for k, v in E2_DRIVERS.items() if k != "margin"}
    values = suggestions(E2_SHARED, drivers) + [InputValue("margin", "20", case="base")]
    return value(Request(e2_figures(price=price), values, E2_SETTINGS))


def test_a_case_whose_input_is_missing_gives_no_value_for_that_case_alone_and_names_the_input():
    a = without_a_margin_for_bear_and_bull()
    whole = priced()
    for name in ("bear", "bull"):
        c = a.cases[name]
        assert [(r.id, r.case, r.sentence) for r in c.refusals] == [
            ("margin", name, "the operating margin reached is missing")]
        assert (c.per_share_balance_day, c.per_share_price_day, c.equity, c.years, c.terminal) == (
            None, None, None, (), None)
        assert c.inputs["margin"].origin == "missing" and c.inputs["growth"].used.text == "10.0"
    assert a.cases["base"] == whole.cases["base"] and base(a).per_share_price_day.text == "21.21"
    assert [(r.id, r.case) for r in a.refusals] == [("margin", "bear"), ("margin", "bull")]
    # what is Base's is all there; what compares the three is silent
    assert a.order is None
    assert a.implied == whole.implied and a.implied.outcome == "one"
    assert a.sensitivity == whole.sensitivity
    assert a.effects.at_suggestions["bear"] is None and a.effects.at_suggestions["base"].text == "21.21"
    assert a.effects.together["bull"].value is None and a.effects.together["base"].value.text == "21.21"
    table = printed(a)
    assert "bear: margin: the operating margin reached is missing" in table and "21.21" in table


def test_a_value_of_mine_fills_the_missing_input_of_its_case_only():
    drivers = {k: v for k, v in E2_DRIVERS.items() if k != "margin"}
    values = suggestions(E2_SHARED, drivers) + [InputValue("margin", "20", case="base"),
                                                InputValue("margin", "18", whose="mine", case="bear")]
    a = value(Request(e2_figures(price="25"), values, E2_SETTINGS))
    assert a.cases["bear"].refusals == () and a.cases["bear"].per_share_price_day is not None
    assert [(r.id, r.case) for r in a.refusals] == [("margin", "bull")]
    assert a.order is None  # one case still has no value: no order to speak of


# ------------------------------------------------------------------------------- F. the printed table
def test_the_printed_table_holds_the_whole_valuation_of_the_invented_company(capsys):
    answer = value(invented())
    table = printed(answer)
    for heading in ("WARNINGS", "INPUTS", "COST OF CAPITAL", "FORECAST, BEAR", "FORECAST, BASE", "FORECAST, BULL",
                    "VALUE OF THE OPERATING ASSETS", "BRIDGE AND VALUE PER SHARE", "WHAT EACH CHANGE DID",
                    "WHAT THE PRICE IMPLIES", "SENSITIVITY (* NEAREST THE PRICE)", "PEER MULTIPLES"):
        assert "\n" + heading + "\n" in "\n" + table, heading
    # the second hand example's own figures stand in it (§4k): the forecast of Base and its two values
    for figure in ("1,100.000", "220.000", "165.000", "115.000", "2,304.319", "2,405.780", "0.917431", "25.00*"):
        assert figure in table, figure
    base_case = answer.cases["base"]
    assert "per share, day of the price  " in table and base_case.per_share_price_day.text in table
    for line in table.splitlines():
        assert line == line.rstrip()
    assert "None" not in table and "Num(" not in table and "Decimal" not in table
    runpy.run_module("ingest.valuation", run_name="__main__")
    assert capsys.readouterr().out == table


def test_the_printed_table_of_a_refused_request_says_why_and_never_raises():
    assert printed(value(Request(None, None))).startswith("REFUSED\nall three: figures: figures is not an input.")
    financial = printed(value(Request(e2_figures(financial=True), [])))
    assert financial.startswith("REFUSED\nall three: method: ")
    split = printed(e2(figures=e2_figures(price="25", shares=SPLIT)))
    assert "INPUTS" in split and "SENSITIVITY" not in split
    assert "IF THE LAST YEAR HELD" in printed(e2(figures=e2_figures(price="25", last_growth="40")))


# ------------------------------------------------------------------------- §4b, the path of growth (AC-2740, AC-2761)
TEN = Settings(money_digits=3)


def grows(start, forever="3", *more, **given):
    return base(e2(("growth", start, "base"), ("growth_forever", forever), *more, settings=TEN, **given))


def rates(case, digits=4):
    return [numbers.text(year.growth.exact, digits) for year in case.years]


def test_the_path_gives_the_specifications_years_from_every_start():
    c = grows("25")
    assert rates(c) == ["18.4000", "13.7800", "10.5460", "8.2822", "6.6975", "5.5883", "4.8118", "4.2683", "3.8878", "3.6214"]
    assert [numbers.text(c.years[at].revenue.exact / 1000, 2) for at in (4, 9)] == ["1.72", "2.14"] and c.growth_average.text == "11.5"
    assert (rates(grows("-5"))[0], rates(grows("-5"))[9]) == (M + "2.6000", "2.7740")
    assert set(rates(grows("3"), 20)) == {"3." + "0" * 20}
    assert [rates(grows("10", "-2"))[at] for at in (0, 4, 9)] == ["6.4000", "0.0168", M + "1.6610"] and rates(grows("10", "2.5"))[0] == "7.7500"
    assert "years 1 to 5 on average: 11.5%" in c.growth_line


def test_each_case_has_its_own_start_and_year_11_grows_at_the_growth_for_ever():
    a = e2(("growth", "4", "bear"), ("growth", "10", "base"), ("growth", "25", "bull"), settings=TEN)
    assert [rates(a.cases[name])[0] for name in ("bear", "base", "bull")] == ["3.7000", "7.9000", "18.4000"]
    for case in a.cases.values():
        last = case.years[-1]
        with numbers.exact():
            assert abs(case.terminal.nopat.exact - last.ebit.exact * D("1.03") * D("0.75")) < D("1e-30")


def test_a_typed_year_replaces_the_path_and_bends_no_other_year():
    """§4m, example (c) with the path itself: a start of 10, year 3 typed as 0; the values of the specification."""
    path = replace(E2_SETTINGS, growth_held=0)
    values = [base(e2(*changes, settings=path)).per_share_balance_day.text for changes in (
        (), (("growth", "0", "base", 3),), (("growth", "20", "base"), ("growth", "0", "base", 3)), (("growth", "20", "base"),))]
    assert values == ["18.94", "18.15", "20.01", "21.45"]
    c = grows("10", "3", ("growth", "0", "base", 3))
    assert rates(c)[:4] == ["7.9000", "6.4300", "0.0000", "4.6807"] and [y.growth_origin for y in c.years[1:4]] == ["mine", "mine", "mine"]


def test_identity_16_the_paths_revenue_is_the_product_and_the_average_its_root():
    c = grows("25")
    product = D(1)
    with numbers.exact():
        for year in c.years[:5]:
            product *= 1 + year.growth.exact / 100
        assert abs(c.years[4].revenue.exact / 1000 - product) < D("1e-40")
        assert abs((1 + c.growth_average.exact / 100) ** 5 - product) < D("1e-28")


def test_if_the_last_years_growth_held_it_stands_five_years_and_then_fades_from_there():
    from ingest.valuation import around

    seen = []
    original = around.Around.sensitivity

    def keep(self):
        seen.append(self)
        return original(self)

    around.Around.sensitivity = keep
    try:
        e2(("growth_forever", "3"), settings=TEN)
    finally:
        around.Around.sensitivity = original
    near = seen[-1]
    with numbers.exact():
        book = near.lasting(near.book, "growth", D("65.5"))
        got = [core.growth_path(D("65.5"), D(3), year, book.growth_held, book.growth_keeps) for year in range(1, 11)]
    assert [numbers.text(one, 4) for one in got] == ["65.5000"] * 5 + ["46.7500", "33.6250", "24.4375", "18.0063", "13.5044"]


def test_the_implied_growth_of_ten_years_is_an_average_and_its_start_put_back_gives_the_price():
    def run(*changes, price="25"):
        return e2(*changes, settings=TEN, figures=e2_figures(price=price))

    i = run().implied
    assert i.outcome == "one" and i.base.text == "4.6" and i.base_multiple.text == "1.6"  # 3 + 7 x 0.7^t, by hand 4.5769 and 1.5644
    assert i.high.text == "25.0" and i.sentence == (
        f"At 25.00 dollars the price needs revenue to grow {i.solutions[0].text}% a year for ten years, to {i.multiples[0].text} times today's, the other "
        "assumptions unchanged; Base gives 4.6% a year, 1.6 times.")
    back = base(run(("growth", str(i.starts[0].exact), "base")))
    assert abs(back.per_share_price_day.exact - D(25)) < D("0.005")
    product = D(1)
    for year in back.years:
        product *= 1 + year.growth.exact / 100
    with numbers.exact():
        assert abs((1 + i.solutions[0].exact / 100) ** 10 - product) < D("1e-9") and abs(i.multiples[0].exact - product) < D("1e-9")
    assert run(price="5000").implied.sentence == "No growth within the limits explains this price."
    # seven years typed: the search still goes to its end, an average of 25%; nine: it stops before, and says so
    seven = run(*[("growth", "10", "base", t) for t in range(1, 8)]).implied
    assert (seven.outcome, seven.high.text) == ("one", "25.0") and "were tried" not in seven.sentence
    for price in ("25", "5000"):
        nine = e2(*[("growth", "10", "base", t) for t in range(1, 10)], settings=TEN, figures=e2_figures(price=price)).implied
        assert D(10) < nine.high.exact < D(25)
        assert nine.sentence.endswith(f" With these years typed, only paths up to an average of {nine.high.text}% a year were tried.")
    assert nine.sentence.startswith("No growth within the limits explains this price. With")
    every = run(*[("growth", "10", "base", t) for t in range(1, 11)]).implied
    assert (every.outcome, every.base.text, every.low, every.high, every.base_multiple.text) == ("none", "10.0", None, None, "2.6")


def test_the_search_for_growth_never_takes_a_step_wider_than_a_tenth_and_shows_every_answer(monkeypatch):
    from ingest.valuation import around

    tried = []

    def two_answers_close_together(self, start):  # above the price only between two starts 0.3 apart, far out: a wider step walks over both
        tried.append(start)
        return D(51) if D("950.05") < start < D("950.35") else D(49)

    monkeypatch.setattr(around.Around, "worth_from", two_answers_close_together)
    i = e2(*[("growth", "10", "base", t) for t in range(1, 8)], settings=TEN, figures=e2_figures(price="50")).implied
    walked = sorted({*tried})
    assert max(b - a for a, b in zip(walked, walked[1:])) <= D("0.1")
    assert i.outcome == "several" and len(i.starts) == 2 and D(950) < i.starts[0].exact < i.starts[1].exact < D("950.4")
    assert i.sentence.startswith("Two paths of growth give today's price")


def test_an_answer_is_a_growth_that_has_a_value_and_none_is_left_out_of_the_sentence(monkeypatch):
    from ingest.valuation import around

    assert around.solve(lambda x: None if x == D("0.5") else x - D("0.5"), D(0), D(1), 1, D("0.005")) == []
    assert around.solve(lambda x: x - D("0.3"), D(0), D(1), 1, D("0.005"))[0].quantize(D("0.001")) == D("0.300")
    assert around.solve(lambda x: x - 1, D(0), D(1), 10, D("0.005")) == [D(1)]  # exactly on the last step

    def nothing_between(self, start):
        return None if D(2) < start < D(8) else D(49) if start < 0 or start > 10 else D(51)

    monkeypatch.setattr(around.Around, "worth_from", nothing_between)
    i = e2(settings=TEN, figures=e2_figures(price="50")).implied
    assert i.outcome == "several" and i.between is None
    assert i.sentence == f"Two paths of growth give today's price with the other assumptions at Base: {i.solutions[0].text}% and {i.solutions[1].text}% a year over ten years"


def test_the_peers_line_says_too_how_far_the_search_looked():
    def line(years, net_income):
        typed = [("growth", "10", "base", t) for t in range(1, years + 1)]
        values = suggestions(E2_SHARED, E2_DRIVERS) + mine(*typed)
        peers = PeerFigures(peers=FOUR, **{**OWN, "net_income": net_income})
        return value(Request(e2_figures(price="25"), values, TEN, None, peers)).peer_multiples.lines["price_to_earnings"]

    for years in (8, 9):
        assert " With these years typed, only paths up to an average of " in line(years, "4000").why_not
        assert line(years, "4000").why_not.endswith("% a year were tried.")
    assert line(7, "4000").why_not.endswith("explains the peers' multiple.")


def steady(rates_, start, *changes, **history):
    values = suggestions(E2_SHARED, {**E2_DRIVERS, "growth": start}) + mine(*changes)
    return value(Request(e2_figures(price="25"), values, TEN, history=History(growth_values=rates_.split(), **history)))


def test_the_line_for_a_steady_company_and_when_it_stands():
    from ingest.valuation import around

    a = steady("4 5 6 7 5", "5")
    seen = [core.growth_path(D(5), D(3), year, 0, core.NINE_TENTHS) for year in (1, 10)]
    assert [numbers.text(one, 4) for one in seen] == ["4.8000", "3.6974"]
    shown = base(a).per_share_price_day.text
    assert a.steady_line.startswith("Growth here has been steady: the five yearly rates lie at most 10 points apart, and the start is at least 3%. If growth "
                                    "kept nine tenths of its distance to the growth for ever each year, in place of seven, Base would be $")
    assert a.steady_line.endswith(f" in place of ${shown}; a test did not prove the slower fading better, so Base stays as it is.")
    assert replace(a, steady_line=None) == value(Request(e2_figures(price="25"), suggestions(E2_SHARED, {**E2_DRIVERS, "growth": "5"}), TEN, history=History()))
    assert steady("0 3 5 7 10", "5").steady_line and steady("-0.1 3 5 7 10", "5").steady_line is None  # exactly ten points, and a tenth more
    assert steady("4 5 6 7 5", "3").steady_line and steady("4 5 6 7 5", "2.9").steady_line is None
    assert steady("4 5 6 7", "5").steady_line is None and steady("4 5 6 7 5", "5", stand_ins=["growth"]).steady_line is None
    assert steady("101 110 130 95 100", "25").steady_line  # held within -50 and 100
    assert steady("4 5 6 7 5", "5", ("growth", "6", "base")).steady_line is None  # a growth of his own is not the company's
    assert steady("4 5 6 7 5", "5", ("growth", "6", "bull")).steady_line and around.STEADY_APART == 10
