"""The figures of the valuation lab (D-772; ingest/valuation/lab.py): every figure a view shows is the engine's, the parts add up, a
table's middle is Base, and asking for the lab changes no value of the answer. Microsoft and Walmart are the control calculation's
(tests/fixtures/valuation_control.json); the invented companies are those of tests/valuation_page_sample.py."""

from __future__ import annotations

import json
import re
from dataclasses import replace
from decimal import ROUND_HALF_UP, Context, Decimal, localcontext
from typing import Any

import pytest

from ingest.valuation import Peer, PeerFigures, Settings, to_plain, value
from ingest.valuation.lab import PARTS
from ingest.valuation.numbers import exact
from ingest.valuation_inputs import rules
from ingest.valuation_inputs.document import answer as service_answer
from ingest.valuation_inputs.document import from_document
from tests import valuation_lab_sample as lab_sample
from tests import valuation_page_sample as sample
from tests.test_valuation_control import COMPANIES, asked

D = Decimal
APART = D("1e-30")
SAMPLE = json.loads(sample.OUT.read_text(encoding="utf-8"))["companies"]
KNOWN = sample.held()
MINUS = "\u2212"


@pytest.fixture(autouse=True)
def _the_engines_own_arithmetic() -> Any:
    """What a test works out by hand, it works out with the engine's fifty digits."""
    with exact():
        yield


def lab_of(ticker: str = "MSFT", parts: tuple[str, ...] = PARTS, document: Any = None, peers: Any = None) -> Any:
    request = replace(asked(COMPANIES[ticker]), settings=Settings(searches=False, lab=list(parts)), document=document, peers=peers)
    return value(request)


def with_mine(ticker: str, document: Any) -> Any:
    return value(replace(asked(COMPANIES[ticker]), settings=Settings(searches=False), document=document))


def shown(case: Any) -> Decimal:
    return case.per_share_price_day.exact


def as_number(text: str) -> Decimal:
    return D(text.replace(",", "").replace(MINUS, "-").replace("+", ""))


# ------------------------------------------------------------------------------------------- asking changes nothing
def test_no_lab_unless_asked_and_asking_changes_no_value_of_the_answer() -> None:
    plain = value(replace(asked(COMPANIES["MSFT"]), settings=Settings(searches=False)))
    assert plain.lab is None
    with_lab = lab_of()
    assert to_plain(replace(with_lab, lab=None)) == to_plain(plain)
    assert with_lab.lab["parts"] == list(PARTS) and set(with_lab.lab) == {"parts", *PARTS}


def test_a_heavy_part_comes_alone_when_asked_alone() -> None:
    for part in PARTS:
        assert set(lab_of(parts=(part,)).lab) == {"parts", part}


@pytest.mark.parametrize("wrong", ["views", ["all"], [7], {"views": True}])
def test_a_part_that_is_not_one_is_refused_in_words(wrong: Any) -> None:
    got = value(replace(asked(COMPANIES["MSFT"]), settings=Settings(lab=wrong)))
    assert [refusal.id for refusal in got.refusals] == ["lab"] and got.lab is None


# -------------------------------------------------------------------------------------------------------- a. summary
@pytest.mark.parametrize("ticker", ["MSFT", "WMT"])
def test_the_parts_of_one_share_add_up_to_its_value_exactly(ticker: str) -> None:
    got = lab_of(ticker, ("views",))
    for name, case in got.cases.items():
        walk = got.lab["views"]["cases"][name]["summary"]
        assert [part["id"] for part in walk["parts"]] == ["years_first", "years_later", "terminal_value", "cash", "long_term_investments", "debt",
                                                         "pension_deficit", "preferred_shares", "minority_interests"]
        assert abs(sum(part["per_share"].exact for part in walk["parts"]) - shown(case)) < APART, name
        assert walk["value"].text == case.per_share_price_day.text and walk["day"] == "price"
        # and as shown: the parts to the cent, with the cent or two of their rounding said
        assert sum(as_number(part["per_share"].text) for part in walk["parts"]) + as_number(walk["rounding"].text) == as_number(walk["value"].text)
        assert walk["years_first"] == [1, 5] and walk["years_later"] == [6, 10]


def test_microsofts_parts_by_hand() -> None:
    got = lab_of("MSFT", ("views",))
    base, walk = got.cases["base"], got.lab["views"]["cases"]["base"]["summary"]
    each = (base.per_share_price_day.exact / base.per_share_balance_day.exact) / base.shares.exact  # the carrying, over the count
    parts = {part["id"]: part["per_share"].exact for part in walk["parts"]}
    assert abs(parts["years_first"] - sum(line.present_value_mid_year.exact for line in base.years[:5]) * each) < APART
    assert abs(parts["terminal_value"] - base.terminal.present_value_mid_year.exact * each) < APART
    assert abs(parts["debt"] + D(106888) * each) < APART and parts["debt"] < 0 < parts["cash"]
    assert str(parts["pension_deficit"]).startswith("0")  # a nought taken off is a nought, with no minus


def test_the_return_on_capital_is_on_average_capital_for_every_year_and_the_engines_own_figure_stays() -> None:
    got = lab_of("MSFT", ("views",))
    views, base = got.lab["views"], got.cases["base"]
    assert views["return_on_capital_basis"]["name"] == "average capital"
    years = views["cases"]["base"]["forecast"]["years"]
    assert len(years) == 10 and years[-1]["return_on_capital"].text == "32.3"  # the control document: 32.7% on opening capital, 32.3% on average
    assert base.return_on_capital_last_year.text == "32.7"
    last, before = base.years[-1], base.years[-2]
    by_hand = last.ebit.exact * (1 - last.tax_rate.exact / 100) / ((before.invested_capital.exact + last.invested_capital.exact) / 2) * 100
    assert abs(years[-1]["return_on_capital"].exact - by_hand) < APART
    first = base.years[0]
    opening = D(str(COMPANIES["MSFT"]["figures"]["invested_capital_0"]))
    assert abs(years[0]["return_on_capital"].exact - first.ebit.exact * (1 - first.tax_rate.exact / 100) / ((opening + first.invested_capital.exact) / 2) * 100) < APART


# ----------------------------------------------------------------------------------------------- c. cost of capital
def test_the_forecasts_return_is_the_rows_own_profit_after_tax_over_average_capital_in_loss_years_too() -> None:
    """A reader redoes it from the row: operating profit after tax over the mean of the capital at the start and at the end. In a loss
    year the profit after tax is not operating profit less tax at the year's rate, so the return is made from the row's own figure."""
    losses = 0
    for ticker, one in SAMPLE.items():
        got = service_answer({**one["request"], "settings": {"searches": False, "lab": ["views"]}}, KNOWN)
        for case in (got.get("lab") or {"views": {"cases": {}}})["views"]["cases"].values():
            if case["forecast"] is None:
                continue
            opening = None
            for year in case["forecast"]["years"]:
                capital, nopat, earned = D(year["invested_capital"]["exact"]), D(year["nopat"]["exact"]), year["return_on_capital"]
                if opening is not None and earned is not None:
                    assert abs(D(earned["exact"]) - nopat / ((opening + capital) / 2) * 100) < APART, (ticker, year["year"])
                    by_rate = D(year["operating_profit"]["exact"]) * (1 - D(year["tax_rate"]["exact"]) / 100)
                    losses += nopat < 0 and abs(by_rate - nopat) > APART
                opening = capital
    assert losses > 0  # the sample holds such years


def plain_of(ticker: str, settings: dict[str, Any], mine: Any = None) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """The answer and the lab as plain figures: of a company of the control calculation, or of an invented one through the service."""
    if ticker in COMPANIES:
        got = to_plain(value(replace(asked(COMPANIES[ticker]), settings=Settings(**settings), document=mine)))
        return got, got["lab"]
    got = asked_of(ticker, settings, mine)
    return got["answer"], got.get("lab")


OWN_RETURN = ({}, {"base": {"return_new_capital": "12"}}, {"shared": {"return_new_capital": "14.5"}})


def test_where_a_part_is_missing_each_cell_of_the_bar_names_its_own_rate_of_carrying() -> None:
    """Without a cost of equity the value is carried at the cost of capital set directly, so the nine cells have three rates."""
    whole = lab_of("MSFT", ("views",))
    cells = bars(whole)["dcf_cost_and_growth"]["figures"]["cells"]
    assert {cell["carried_at"].exact for cell in cells} == {whole.cases["base"].cost_of_capital.carried_at.exact}
    from tests.test_valuation_engine import E2_SETTINGS, e2, e2_figures

    lacking = e2(("wacc_direct", "8"), drop=("equity_premium",), figures=e2_figures(price="25"), settings=replace(E2_SETTINGS, searches=False, lab=["views"]))
    assert lacking.cases["base"].cost_of_capital.cost_of_equity is None and lacking.cases["base"].per_share_price_day is not None
    cells = bars(lacking)["dcf_cost_and_growth"]["figures"]["cells"]
    assert [cell["carried_at"].exact for cell in cells] == [cell["cost_of_capital"].exact for cell in cells] and len({cell["carried_at"].text for cell in cells}) == 3


@pytest.mark.parametrize("ticker", ["MSFT", "WMT", "ZZLOSS"])
@pytest.mark.parametrize("own", OWN_RETURN, ids=["the rule's return", "my return for Base", "my return for all"])
def test_one_rule_for_the_cost_of_capital_the_table_the_bar_and_one_at_a_time_are_the_slider_to_the_cent(ticker: str, own: dict[str, Any]) -> None:
    """The owner, 2026-12-31: the same assumptions give the same value everywhere. Each cell that moves the cost of capital is a WHOLE run of
    the engine with that cost set as the page sends it: the number AS IT IS SHOWN, two digits, for all three cases. The return on new capital
    follows it unless the owner set his own, and the value is carried to the day of the price by the one rule of the engine. Base's own row
    is Base, with every digit of its cost."""
    answer, lab = plain_of(ticker, {"searches": False, "lab": ["views", "one_at_a_time"]}, own)
    base = answer["cases"]["base"]
    cost, forever = D(base["cost_of_capital"]["wacc"]["exact"]), D(base["inputs"]["growth_forever"]["used"]["exact"])

    def slider(at: dict[str, Any], growth: dict[str, Any], digits: str = "text") -> dict[str, Any]:
        shared = dict(own.get("shared", {}))
        if D(at["exact"]) != cost or digits == "exact":  # Base's own cost as shown sets nothing: the page sends none
            shared["wacc_direct"] = at[digits]
        if D(growth["exact"]) != forever:
            shared["growth_forever"] = growth[digits]
        return plain_of(ticker, {"searches": False}, {**own, **({"shared": shared} if shared else {})})[0]["cases"]["base"]

    def shown_is_used(figure: dict[str, Any], base: Decimal) -> None:
        assert D(figure["exact"]) == base or D(figure["exact"]) == D(figure["text"]), figure  # off Base: calculated at exactly what is shown

    def same(cell: dict[str, Any], where: str) -> None:
        whole = slider(cell["cost_of_capital"], cell["growth_forever"])
        shown_is_used(cell["cost_of_capital"], cost)
        shown_is_used(cell["growth_forever"], forever)
        assert cell["value"] is not None and whole["per_share_price_day"] is not None, (where, cell)
        assert abs(D(cell["value"]["exact"]) - D(whole["per_share_price_day"]["exact"])) < APART, (where, cell["cost_of_capital"]["text"], cell["growth_forever"]["text"])
        assert cell["value"]["text"] == whole["per_share_price_day"]["text"]
        if where == "football field":
            assert cell["return_new_capital"] == whole["inputs"]["return_new_capital"]["used"], where  # the opened bar names what the cell used

    # the slider set exactly at Base's own cost of capital is Base: no jump
    assert slider(base["cost_of_capital"]["wacc"], base["inputs"]["growth_forever"]["used"], "exact")["per_share_price_day"] == base["per_share_price_day"]
    table = answer["sensitivity"]["rows"]
    two = D("0.01")
    assert [D(row[0]["cost_of_capital"]["exact"]) for row in table] == [
        cost if not step else (cost + D(step) / 2).quantize(two, rounding=ROUND_HALF_UP) for step in (-2, -1, 0, 1, 2)]
    assert [D(cell["growth_forever"]["exact"]) for cell in table[0]] == [
        forever if not step else (forever - D(step) / 2).quantize(two, rounding=ROUND_HALF_UP) for step in range(5)]
    assert len({row[0]["cost_of_capital"]["text"] for row in table}) == 5
    for row in table:
        for cell in row:
            same(cell, "table")
    bar = next(one for one in lab["views"]["football_field"] if one["id"] == "dcf_cost_and_growth")
    assert len(bar["figures"]["cells"]) == 9 and not bar["figures"]["left_out"]
    for cell in bar["figures"]["cells"]:
        same(cell, "football field")
    assert bar["figures"]["carried_at"] == base["cost_of_capital"]["carried_at"]
    wacc = next(line for line in lab["one_at_a_time"]["lines"] if line["id"] == "wacc")
    for end in ("low", "high"):
        same({"cost_of_capital": wacc[end]["to"], "growth_forever": base["inputs"]["growth_forever"]["used"], **wacc[end]}, "one at a time")
        assert D(wacc[end]["to"]["exact"]) == (cost + (D("-0.5") if end == "low" else D("0.5"))).quantize(two, rounding=ROUND_HALF_UP)
    grown = next(line for line in lab["one_at_a_time"]["lines"] if line["id"] == "growth_forever")
    for end in ("low", "high"):
        same({"cost_of_capital": base["cost_of_capital"]["wacc"], "growth_forever": grown[end]["to"], **grown[end]}, "one at a time")
    # and the return on new capital of a moved cell: the owner's own stays, the rule's follows the cost
    low = bar["figures"]["cells"][0]
    mine = own.get("base", own.get("shared", {})).get("return_new_capital")
    assert D(low["return_new_capital"]["exact"]) == (
        D(mine) if mine else D(30) if ticker == "MSFT" else sorted(D(one) * 100 for one in COMPANIES["WMT"]["history"]["after_tax_return"])[2] if ticker == "WMT"
        else D(low["cost_of_capital"]["exact"]))  # §4d, rule A: Microsoft starts at the limit of 30%, Walmart at the middle of its five returns


def test_the_control_values_stay_and_the_moved_costs_are_the_sliders() -> None:
    for ticker, three in (("MSFT", ["233.22", "249.28", "262.81"]), ("WMT", ["40.04", "40.39", "42.36"])):
        got = lab_of(ticker, ("views", "one_at_a_time"))
        assert [got.cases[name].per_share_price_day.text for name in ("bear", "base", "bull")] == three
        assert bars(got)["dcf_cost_and_growth"]["middle"].text == three[1] and got.sensitivity.rows[2][0].value.text == three[1]


def test_no_note_explains_a_difference_between_the_slider_and_the_table_any_more() -> None:
    from ingest.valuation import sentences

    assert not [name for name in vars(sentences) if name.startswith("LAB_COST_MOVED")]
    got = lab_of("MSFT", ("views", "one_at_a_time"))
    assert "cost_and_growth_said" not in got.lab["views"]
    said = json.dumps(to_plain(got.lab))
    for gone in ("slightly different value", "stays at Base's", "moved alone"):
        assert gone not in said, gone
    by_id = {line["id"]: line for line in got.lab["one_at_a_time"]["lines"]}
    assert by_id["wacc"]["moved_to"] == by_id["growth_forever"]["moved_to"] == "half a point down and up"


def test_a_fixed_return_of_the_settings_stays_when_the_cost_of_capital_moves() -> None:
    request = replace(asked(COMPANIES["MSFT"]), settings=Settings(searches=False, lab=["views"], return_new_capital=D(15)))
    got = value(request)
    cell = bars(got)["dcf_cost_and_growth"]["figures"]["cells"][0]
    whole = value(replace(request, document={"shared": {"wacc_direct": cell["cost_of_capital"].text, "growth_forever": cell["growth_forever"].text}})).cases["base"]
    assert abs(cell["value"].exact - shown(whole)) < APART and cell["return_new_capital"].exact == D(15)


def test_every_step_of_the_cost_of_capital_follows_from_its_operands() -> None:
    got = lab_of("MSFT", ("views",))
    cost = got.lab["views"]["cases"]["base"]["cost_of_capital"]
    step = {one["id"]: one for one in cost["steps"]}
    worth = {rid: one["value"].exact for rid, one in step.items() if one["value"] is not None}
    assert list(step) == ["beta_unlevered", "relever_debt_weight", "tax_capital", "beta", "risk_free", "equity_premium", "cost_of_equity", "debt_spread",
                          "cost_of_debt", "cost_of_debt_after_tax", "equity_weight", "debt_weight", "wacc_parts", "wacc_direct", "wacc"]
    assert all(set(one["operands"]) <= set(step) for one in step.values())
    debt_to_equity = worth["relever_debt_weight"] / (100 - worth["relever_debt_weight"])
    assert abs(worth["beta"] - worth["beta_unlevered"] * (1 + (1 - worth["tax_capital"] / 100) * debt_to_equity)) < APART
    assert abs(worth["cost_of_equity"] - (worth["risk_free"] + worth["beta"] * worth["equity_premium"])) < APART
    assert abs(worth["cost_of_debt"] - (worth["risk_free"] + worth["debt_spread"])) < APART and step["cost_of_debt"]["operands"] == ["risk_free", "debt_spread"]
    assert abs(worth["cost_of_debt_after_tax"] - worth["cost_of_debt"] * (1 - worth["tax_capital"] / 100)) < APART
    by_hand = (worth["equity_weight"] * worth["cost_of_equity"] + worth["debt_weight"] * worth["cost_of_debt_after_tax"]) / 100
    assert abs(worth["wacc_parts"] - by_hand) < APART and worth["wacc"] == worth["wacc_parts"] and step["wacc"]["operands"] == ["wacc_parts"]
    assert step["wacc_direct"]["origin"] == "not used" and cost["direct"] is False


def test_a_source_and_its_day_travel_with_the_step_and_a_direct_cost_says_so() -> None:
    company = SAMPLE["ZZFORG"]
    got = service_answer({**company["request"], "settings": {"searches": False, "lab": ["views"]}, "values": {"shared": {"wacc_direct": "9"}}}, KNOWN)
    cost = got["lab"]["views"]["cases"]["base"]["cost_of_capital"]
    step = {one["id"]: one for one in cost["steps"]}
    assert step["risk_free"]["source"] and step["risk_free"]["date"] and step["beta_unlevered"]["source"]
    assert cost["direct"] is True and step["wacc"]["operands"] == ["wacc_direct"] and step["wacc"]["value"]["text"] == "9.00" and cost["line"]


# -------------------------------------------------------------------------------------------------- d. discounting
@pytest.mark.parametrize("timing", ["middle", "end"])
def test_the_discounting_can_be_followed_figure_by_figure(timing: str) -> None:
    got = lab_of("MSFT", ("views",), document={"shared": {"timing": timing}})
    base, work = got.cases["base"], got.lab["views"]["cases"]["base"]["discounting"]
    assert work["timing"] == timing
    for line in work["years"]:
        assert abs(line["free_cash_flow"].exact * line["factor"].exact - line["present_value"].exact) < APART
    end = work["terminal"]
    g, tax, r, w = (end[key].exact / 100 for key in ("growth_forever", "tax_rate", "return_new_capital", "cost_of_capital"))
    assert abs(end["nopat"].exact - end["operating_profit_last_year"].exact * (1 + g) * (1 - tax)) < APART
    assert abs(end["reinvestment"].exact - end["nopat"].exact * g / r) < APART and abs(end["reinvestment_rate"].exact - g / r * 100) < APART
    assert abs(end["free_cash_flow"].exact - (end["nopat"].exact - end["reinvestment"].exact)) < APART
    flow, above, by_hand = end["nopat"].exact, r - w, D(0)  # §4d, rule A, one year after the other: the part above the cost halves in five years
    for k in range(1, 201):
        by_hand += flow * (1 - g / (w + above * D("0.5") ** (D(k - 1) / 5))) / (1 + w) ** k
        flow *= 1 + g
    assert abs(end["value"].exact - by_hand - flow / w / (1 + w) ** 200) < D("1e-25")
    assert abs(end["present_value"].exact - end["value"].exact * end["factor"].exact) < APART
    assert abs(work["operating_assets"].exact - (work["years_sum"].exact + end["present_value"].exact)) < APART
    taken = {"+": 1, "-": -1}
    equity = sum(taken[line.sign] * line.amount.exact for line in work["bridge"] if line.sign in taken)
    assert abs(work["equity"].exact - equity) < APART and work["bridge"][0].amount.exact == work["operating_assets"].exact
    assert abs(work["per_share_balance_day"].exact - work["equity"].exact / work["shares"].exact) < APART
    carry = work["carry"]
    assert carry["days"] == base.days_carried and abs(carry["factor"].exact - (1 + carry["rate"].exact / 100) ** (D(carry["days"]) / 365)) < APART
    assert abs(carry["per_share_price_day"].exact - work["per_share_balance_day"].exact * carry["factor"].exact) < APART
    assert carry["per_share_price_day"].exact == shown(base)


# ------------------------------------------------------------------------------------- e. scenarios, g. football field
def test_the_scenarios_hold_each_cases_assumptions_and_outcomes_and_what_is_mine() -> None:
    got = lab_of("MSFT", ("views",), document={"base": {"growth": "12"}})
    scenes = got.lab["views"]["scenarios"]
    assert list(scenes["cases"]) == ["bear", "base", "bull"]
    base = scenes["cases"]["base"]
    assert base["value"].exact == shown(got.cases["base"]) and base["assumptions"]["growth"]["origin"] == "mine"
    assert base["at_suggestions"].text == "249.28" and base["value"].text == "235.60"  # both by hand
    assert [change.id for change in scenes["mine"]["changes"]] == ["growth"]


def bars(got: Any) -> dict[str, Any]:
    return {bar["id"]: bar for bar in got.lab["views"]["football_field"]}


def test_the_football_field_names_every_method_and_averages_nothing() -> None:
    got = lab_of("MSFT", ("views",))
    field = bars(got)
    assert list(field) == ["dcf_cases", "dcf_cost_and_growth", "economic_profit", "peers_ev_to_ebitda", "peers_ev_to_ebit", "peers_price_to_earnings",
                           "peers_ev_to_revenue", "own_multiples", "price_range_52_weeks", "analyst_targets"]
    for bar in field.values():
        assert set(bar) == {"id", "kind", "low", "middle", "high", "how", "independent_of_dcf", "reason", "figures"} and bar["how"]
        assert (bar["low"] is None) == (bar["reason"] is not None)  # a range, or the reason why there is none
    assert [field[rid]["kind"] for rid in ("price_range_52_weeks", "analyst_targets")] == ["orientation"] * 2
    cases = field["dcf_cases"]
    assert [cases[key].text for key in ("low", "middle", "high")] == [got.cases[name].per_share_price_day.text for name in ("bear", "base", "bull")]
    assert not cases["independent_of_dcf"] and field["peers_ev_to_ebitda"]["independent_of_dcf"]
    assert "EV/EBIT" in field["peers_ev_to_ebit"]["reason"]


def test_the_bar_of_cost_and_growth_has_base_in_its_middle() -> None:
    got = lab_of("MSFT", ("views",))
    bar, base = bars(got)["dcf_cost_and_growth"], got.cases["base"]
    assert bar["middle"].exact == shown(base)
    cells = bar["figures"]["cells"]
    assert len(cells) == 9 and not bar["figures"]["left_out"] and cells[4]["value"].exact == shown(base)
    assert bar["low"].exact == min(cell["value"].exact for cell in cells) and bar["high"].exact == max(cell["value"].exact for cell in cells)
    assert bar["figures"]["carried_at"] == base.cost_of_capital.carried_at
    assert cells[4]["return_new_capital"].exact == base.inputs["return_new_capital"].used.exact
    # the same moves as the table of §4g: its cells are these
    table = {(cell.cost_of_capital.text, cell.growth_forever.text): cell.value.text for row in got.sensitivity.rows for cell in row}
    for cell in cells:
        key = (cell["cost_of_capital"].text, cell["growth_forever"].text)
        assert key not in table or table[key] == cell["value"].text


def test_a_corner_that_has_no_value_is_left_out_with_its_reason() -> None:
    got = lab_of("MSFT", ("views",), document={"shared": {"wacc_direct": "3.4"}})
    bar = bars(got)["dcf_cost_and_growth"]
    left = bar["figures"]["left_out"]
    assert left and all(cell["value"] is None and "growth for ever" in cell["reason"].lower() for cell in left)
    assert len(left) + len(bar["figures"]["cells"]) == 9 and bar["middle"].exact == shown(got.cases["base"])


@pytest.mark.parametrize("ticker", ["MSFT", "WMT"])
def test_economic_profit_agrees_with_the_cash_flows_under_the_same_timing(ticker: str) -> None:
    """The whole proof is tests/test_valuation_economic_profit.py; here the entry of the football field."""
    for timing in ("middle", "end"):
        got = lab_of(ticker, ("views",), document={"shared": {"timing": timing}})
        bar = bars(got)["economic_profit"]
        figures = bar["figures"]
        assert figures["agrees"] is True and figures["timing"] == figures["base_timing"] == timing
        assert abs(bar["middle"].exact - shown(got.cases["base"])) < D("1e-20") and bar["low"] == bar["middle"] == bar["high"]
        assert bar["middle"].text == figures["base"].text == figures["discounted_cash_flows"].text and figures["apart"].text == "0.00"
        # the figure with every year counted at its end is a whole valuation with that timing
        at_end = with_mine(ticker, {"shared": {"timing": "end"}}).cases["base"]
        assert abs(figures["at_year_end"].exact - shown(at_end)) < D("1e-20")
        assert "same timing" in bar["how"] and "end of each year" not in bar["how"]


def peers_of(count: int) -> PeerFigures:
    multiples = [D(8), D(10), D(13), D(17), D(22)][:count]
    return PeerFigures(peers=tuple(Peer(f"P{at}", ev_to_ebitda=m, ev_to_revenue=m / 4, price_to_earnings=m * 2) for at, m in enumerate(multiples)),
                       ebitda=D(1000), revenue=D(5000), net_income=D(400), net_debt=D(600), non_controlling_interests=D(0), redeemable_interests=D(0),
                       preferred_shares=D(0), share_count=D(100))


def test_peer_bars_run_between_the_quartiles_and_with_fewer_than_four_peers_from_lowest_to_highest() -> None:
    five = bars(lab_of("MSFT", ("views",), peers=peers_of(5)))["peers_ev_to_ebitda"]
    assert five["figures"]["range"] == "quartiles" and "quartile" in five["how"]
    # quartiles of 8 10 13 17 22: 10, 13, 17; a share is (multiple x 1,000 - 600) / 100
    assert [five[key].text for key in ("low", "middle", "high")] == ["94.00", "124.00", "164.00"]
    three = bars(lab_of("MSFT", ("views",), peers=peers_of(3)))
    bar = three["peers_ev_to_ebitda"]
    assert bar["figures"]["range"] == "lowest to highest" and "fewer than four" in bar["how"]
    assert [bar[key].text for key in ("low", "middle", "high")] == ["74.00", "94.00", "124.00"]  # at 8, 10 and 13
    assert [bar["figures"][key].text for key in ("multiple_low", "multiple_middle", "multiple_high")] == ["8.00", "10.00", "13.00"]
    assert [three["peers_price_to_earnings"][key].text for key in ("low", "middle", "high")] == ["64.00", "80.00", "104.00"]  # 16, 20, 26 times 4 a share
    two = bars(lab_of("MSFT", ("views",), peers=peers_of(2)))["peers_ev_to_ebitda"]
    assert two["low"] is None and two["reason"]


# -------------------------------------------------------------------------------------------------- f. sensitivity
def test_every_tables_middle_is_base() -> None:
    got = lab_of()
    base = got.cases["base"]
    assert got.sensitivity.rows[2][0].value.text == base.per_share_price_day.text  # the table of §4g: Base's cost, Base's growth for ever
    assert got.sensitivity.rows[2][0].cost_of_capital.exact == base.cost_of_capital.wacc.exact
    assert got.lab["growth_by_margin"]["rows"][2][2]["value"].exact == shown(base)
    assert bars(got)["dcf_cost_and_growth"]["middle"].exact == shown(base) and got.lab["one_at_a_time"]["base"].exact == shown(base)


def test_one_input_at_a_time_is_sorted_by_its_effect_and_each_end_is_a_whole_valuation() -> None:
    got = lab_of("MSFT", ("one_at_a_time",))
    lines, base = got.lab["one_at_a_time"]["lines"], shown(got.cases["base"])
    assert {line["id"] for line in lines} == {"growth", "margin", "sales_to_capital", "wacc", "growth_forever"}

    def size(line: Any) -> Decimal:
        return max((abs(end["value"].exact - base) for end in (line["low"], line["high"]) if end["value"] is not None), default=D(-1))

    assert [size(line) for line in lines] == sorted((size(line) for line in lines), reverse=True) and lines[0]["id"] == "wacc"
    by_id = {line["id"]: line for line in lines}
    for driver in ("growth", "margin"):
        for end, case in (("low", "bear"), ("high", "bull")):
            one = by_id[driver][end]
            assert one["to"].exact == got.cases[case].inputs[driver].used.exact
            again = with_mine("MSFT", {"base": {driver: str(one["to"].exact)}}).cases["base"]
            assert abs(one["value"].exact - shown(again)) < APART and as_number(one["dollars"].text) == as_number(one["value"].text) - as_number("249.28")
    # the cost of capital and growth for ever by half a point, as the table of §4g moves them
    table = got.sensitivity
    assert [by_id["wacc"][end]["value"].text for end in ("low", "high")] == [table.rows[1][0].value.text, table.rows[3][0].value.text]
    assert by_id["growth_forever"]["low"]["value"].text == table.rows[2][1].value.text and by_id["growth_forever"]["high"]["to"].text == "3.50"
    # an input the rules move nowhere has no value and says why
    still = by_id["sales_to_capital"]
    assert still["low"]["value"] is None and still["low"]["reason"] and lines[-1] is still


def test_growth_against_margin_is_five_by_five_whole_valuations_around_base() -> None:
    got = lab_of("MSFT", ("growth_by_margin",))
    table, base = got.lab["growth_by_margin"], got.cases["base"]
    assert [one.text for one in table["growth_rates"]] == ["11.7", "13.7", "15.7", "17.7", "19.7"] and table["growth_rates"][2].exact == base.inputs["growth"].used.exact
    assert [len(row) for row in table["rows"]] == [5] * 5 and table["margins"][2].exact == base.inputs["margin"].used.exact
    for r, c in ((0, 0), (4, 4), (2, 4), (0, 2)):
        cell = table["rows"][r][c]
        again = with_mine("MSFT", {"base": {"growth": str(cell["growth"].exact), "margin": str(cell["margin"].exact)}}).cases["base"]
        assert abs(cell["value"].exact - shown(again)) < APART and cell["reason"] is None


def test_a_cell_without_a_value_has_its_reason_and_typed_years_are_said() -> None:
    fell = lab_of("MSFT", ("growth_by_margin",), document={"base": {"growth": "-97"}})  # two steps below: growth of -101%
    cell = fell.lab["growth_by_margin"]["rows"][0][2]
    assert cell["value"] is None and cell["reason"] and fell.lab["growth_by_margin"]["rows"][2][2]["value"] is not None
    typed = lab_of("MSFT", ("growth_by_margin", "one_at_a_time"), document={"base": {"years": {"growth": {"3": "20"}}}})
    assert typed.lab["growth_by_margin"]["rows"] == [] and "typed" in typed.lab["growth_by_margin"]["reason"]
    growth = next(line for line in typed.lab["one_at_a_time"]["lines"] if line["id"] == "growth")
    assert growth["low"]["value"] is None and "typed" in growth["low"]["reason"]


# --------------------------------------------------------------------------------------------------- the service
def asked_of(ticker: str, settings: dict[str, Any], mine: Any = None) -> Any:
    return service_answer({**SAMPLE[ticker]["request"], "settings": settings, **({"values": mine} if mine else {})}, KNOWN)


def test_the_service_hands_the_lab_out_beside_the_answer_and_only_when_asked() -> None:
    plain = asked_of("ZZFORG", {"searches": False})
    assert "lab" not in plain and "lab" not in plain["answer"]
    got = asked_of("ZZFORG", {"searches": False, "lab": ["views"]})
    assert got["answer"] == plain["answer"] and set(got["lab"]) == {"parts", "views"}
    assert set(got["lab"]["views"]) == {"return_on_capital_basis", "cases", "scenarios", "football_field", "history"}
    json.dumps(got)  # plain all the way down
    alone = asked_of("ZZFORG", {"searches": False, "lab": ["one_at_a_time", "growth_by_margin"]})
    assert set(alone["lab"]) == {"parts", "one_at_a_time", "growth_by_margin"}
    refused = asked_of("ZZFORG", {"lab": ["everything"]})
    assert "lab" not in refused and refused["answer"]["refusals"][0]["id"] == "lab"
    assert "lab" not in asked_of("BANK", {"lab": ["views"]})  # no method fits: no lab either


def test_five_years_of_history_stand_on_the_forecasts_lines_and_an_empty_cell_says_why() -> None:
    got = asked_of("ZZFORG", {"searches": False, "lab": ["views"]})["lab"]["views"]
    years = got["history"]["years"]
    stored = from_document(SAMPLE["ZZFORG"]["request"]["document"])
    assert [year["fiscal_year"] for year in years] == [2021, 2022, 2023, 2024, 2025]
    with rules.exact():
        for at, year in zip(range(1, 6), years):
            assert D(year["return_on_capital"]["exact"]) == rules.return_on_capital_of(stored, at)  # on average capital, as the forecast's
            assert D(year["free_cash_flow"]["exact"]) == D(year["nopat"]["exact"]) - D(year["reinvestment"]["exact"])
    assert years[-1]["revenue"]["text"] == "7,610" and years[-1]["margin"]["text"] == "17.8" and years[-1]["growth"]["text"] == "9.0"
    forecast = got["cases"]["base"]["forecast"]["years"]
    assert set(years[0]) - {"fiscal_year", "end"} >= {key for key in forecast[0] if not key.endswith(("_origin", "_reason")) and key not in ("year", "tax")}
    short = asked_of("NOCAPITAL", {"searches": False, "lab": ["views"]})
    assert "lab" not in short  # nothing to start from: no forecast, so no lab
    document = json.loads(json.dumps(SAMPLE["ZZFORG"]["request"]["document"]))
    document["years"] = document["years"][-5:]
    first = service_answer({"document": document, "market": SAMPLE["ZZFORG"]["request"]["market"], "settings": {"searches": False, "lab": ["views"]}}, KNOWN)
    first = first["lab"]["views"]["history"]["years"][0]
    assert first["growth"] is None and "year before" in first["growth_reason"] and first["return_on_capital"] is None and first["revenue"] is not None


def test_typed_years_pass_the_service_for_one_case_with_the_engines_own_checks() -> None:
    got = asked_of("ZZFORG", {"searches": False, "lab": ["views"]}, {"base": {"years": {"growth": {"3": "20"}, "margin": {"10": "19"}}}})
    years = got["lab"]["views"]["cases"]["base"]["forecast"]["years"]
    assert years[2]["growth"]["text"] == "20.0" and years[2]["growth_origin"] == "mine" and years[1]["growth_origin"] == "suggestion"
    assert years[9]["margin"]["text"] == "19.0" and got["lab"]["views"]["cases"]["bull"]["forecast"]["years"][2]["growth_origin"] == "suggestion"
    assert {change["id"] for change in got["lab"]["views"]["scenarios"]["mine"]["changes"]} == {"growth_years", "margin_years"}
    for wrong in ({"base": {"years": {"growth": {"11": "20"}}}}, {"base": {"years": {"growth": {"3": "-100"}}}}, {"base": {"years": {"cash": {"3": "5"}}}},
                  {"shared": {"years": {"growth": {"3": "20"}}}}, {"base": {"years": {"growth": {"3": "x"}}}}):
        refused = asked_of("ZZFORG", {"searches": False}, wrong)
        assert refused["answer"]["refusals"] and refused["answer"]["cases"]["base"]["per_share_price_day"] is None, wrong


# ------------------------------------------------------------------------------------------- an amount has its unit
BARE = re.compile(r"(?<![\d.,])\d{1,3}(,\d{3})+(?! million| \u00d7|[\d.,])")


def test_an_amount_in_a_sentence_of_the_rules_names_its_unit() -> None:
    """The live page said "Equity-method investments of 12,000". Every warning and reason of the rules that names an amount of four
    digits or more says "million dollars" (a share count says "million")."""
    seen = 0
    for ticker, company in SAMPLE.items():
        found = asked_of(ticker, {"searches": False})
        for sentence in [note["text"] for note in found["answer"]["notes"]] + [one["why"] for one in found["suggestions"]]:
            bare = BARE.search(sentence)
            seen += "million dollars" in sentence
            assert bare is None or "million" in sentence[bare.end():bare.end() + 24], (ticker, sentence)
    assert seen > 10


def test_the_sites_sample_of_the_lab_is_the_calculations_own() -> None:
    with localcontext(Context()):  # as the command writes it: in Python's own arithmetic, not in this file's
        assert lab_sample.OUT.read_text(encoding="utf-8") == lab_sample.made(), "out of date: run  python -m tests.valuation_lab_sample"
