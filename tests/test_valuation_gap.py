"""Beside the three values (owner, 2026-12-30): Base if new capital kept the return of year 10, the assumptions behind a Base
more than 25% from the price, and a last year's sales to capital far from the median of the five. The figures of Microsoft,
Walmart and Boeing are compared with tests/valuation_control/by_hand.py, which shares no arithmetic with the engine; and nothing
of all this may reach one of the three values."""

from __future__ import annotations

import re
from dataclasses import replace
from decimal import Decimal as D
from typing import Any

import pytest

from ingest.valuation import History, Request, Settings, around, engine, sentences, to_plain, value
from ingest.valuation.numbers import exact
from tests.test_valuation_control import APART, COMPANIES, asked

NEW = ("keeps_return", "gap")
BANNED = re.compile(r"\b(cheap|expensive|undervalued|overvalued|buy|sell|hold|upside|target|fair value|worth|should|wrong|right|correct|mistaken)\b", re.I)


def asked_whole(ticker: str, mine: dict[str, Any] | None = None, searches: bool = True, **figures: Any) -> Request:
    """The control company with what the rules pass beside its figures: the last year's own growth and sales to capital, and
    the five yearly values of sales to capital."""
    company, plain = COMPANIES[ticker], asked(COMPANIES[ticker])
    past = company["history"]
    given = replace(plain.figures, last_growth=D(past["growth"][-1]) * 100, last_sales_to_capital=D(past["sales_to_capital"][-1]), **figures)
    return replace(plain, figures=given, document=mine, settings=Settings(searches=searches),
                   history=replace(plain.history, sales_to_capital_values=tuple(D(one) for one in past["sales_to_capital"])))


def around_of(request: Request) -> around.Around:
    made: list[Any] = []
    with exact():
        engine._value(request, made)
    return made[0]


def control(ticker: str) -> dict[str, Any]:
    return COMPANIES[ticker]["far_from_the_close"]


# ── the control figures ──────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("ticker, keeps, lower, both", [("MSFT", "263.28", "281.02", "301.98"), ("WMT", "44.47", "48.30", "55.50"), ("BA", "64.52", "62.02", "94.55")])
def test_the_control_figures_of_the_three_companies(ticker: str, keeps: str, lower: str, both: str) -> None:
    answer, want = value(asked_whole(ticker)), control(ticker)
    got = answer.keeps_return
    assert got.value.text == keeps and abs(got.value.exact - D(want["keeps_return"])) < APART
    assert abs(got.return_on_capital.exact - D(want["return_year_10"]) * 100) < APART
    assert abs(got.base.exact - D(want["base"])) < APART and got.set_by == ("rule" if ticker == "BA" else "fall")
    assert got.from_base.text == "+" + str(D(keeps) - D(got.base.text)) and got.from_price.text == "\u2212" + str(D(COMPANIES[ticker]["close"]) - D(keeps))
    lines = {line.id: line for line in answer.gap.lines}
    assert lines["wacc_direct"].value.text == lower and abs(lines["wacc_direct"].value.exact - D(want["cost_of_capital_one_point_lower"])) < APART
    assert abs(lines["return_new_capital"].value.exact - D(want["keeps_return"])) < APART
    # the larger first: where the return on new capital starts above its cost (§4d, rule A) what is left of it closes less than the cost of capital
    assert [line.id for line in answer.gap.lines if line.id != "growth"][:2] == (
        ["return_new_capital", "wacc_direct"] if ticker == "BA" else ["wacc_direct", "return_new_capital"])
    assert [line.closes.exact for line in answer.gap.lines] == sorted((line.closes.exact for line in answer.gap.lines), reverse=True)
    assert abs(answer.gap.percent.exact - D(want["base_from_close_percent"])) < APART and answer.gap.direction == "below"
    near = around_of(asked_whole(ticker))
    with exact():
        book = near.put(near.put(near.book, "return_new_capital", got.return_on_capital.exact), "wacc_direct", near.off(near.base.state.cost, D(-1)))
        together = near.run(book, "base")
    assert abs(together - D(want["both"])) < APART and f"{together:.2f}" == both


def test_walmart_names_two_and_boeing_its_last_year_of_growth_too_and_the_line_of_all_together_is_the_controls() -> None:
    gap = value(asked_whole("WMT")).gap
    assert len(gap.lines) == 2 and gap.together.text == "55.50" and gap.together_line == "All of these together: $55.50 a share."
    assert abs(gap.together.exact - D(control("WMT")["both"])) < APART
    boeing = value(asked_whole("BA")).gap  # a start of 34.5%, by hand: 91.54 alone, 178.95 with the other two
    assert [(line.id, line.value.text) for line in boeing.lines] == [("growth", "91.54"), ("return_new_capital", "64.52"), ("wacc_direct", "62.02")]
    assert boeing.together.text == "178.95"


@pytest.mark.parametrize("ticker, rid, figure, key", [("MSFT", "growth", "14.6", "growth_alone_on_average"), ("WMT", "margin", "11.8", "margin_alone"),
                                                      ("BA", "margin", "17.0", "margin_alone")])
def test_the_one_assumption_that_alone_gives_the_price(ticker: str, rid: str, figure: str, key: str) -> None:
    reach, want = value(asked_whole(ticker)).gap.reach, control(ticker)
    assert (reach.outcome, reach.id, reach.figure.text) == ("one", rid, figure)
    assert abs(reach.figure.exact - D(want[key]) * 100) < D("0.001")  # a search: to a thousandth of a point
    if rid == "margin":  # the cost of capital was searched first and gave none
        assert want["cost_of_capital_alone"] is None
    if rid == "growth":  # the margin too; a path is named by the average of its ten years
        assert want["cost_of_capital_alone"] is None and want["margin_alone"] is None
        assert reach.sentence == ("Revenue growth of about 14.6% a year on average over ten years alone would give the price of $461.84; Base gives 5.8%.")
        return
    assert reach.sentence.endswith(f"of about {figure}% alone would give the price of ${COMPANIES[ticker]['close']}; Base uses {reach.used.text}%.")


def test_microsoft_s_last_year_of_sales_to_capital_and_no_sentence_for_the_other_two() -> None:
    answer, want = value(asked_whole("MSFT")), control("MSFT")["sales_to_capital"]
    far = answer.as_if.sales_to_capital
    assert (far.last.text, far.median.text, far.direction, far.percent.text, far.value.text) == ("0.87", "1.21", "below", "\u221227.5", "241.45")
    assert abs(far.value.exact - D(want["value_if_the_last_year_stood"])) < APART and abs(far.percent.exact - D(want["from_median_percent"])) < APART
    assert far.sentence == ("Last year's sales to capital of 0.87 is the lowest of this company's five years, 27.5% below their median of 1.21, which the rule "
                            "takes; if 0.87 stood in every forecast year, Base would be $241.45 instead of $249.28 \u2014 an \u201cas if\u201d figure, not a forecast.")
    for ticker in ("WMT", "BA"):
        assert control(ticker)["sales_to_capital"]["far"] is False and value(asked_whole(ticker)).as_if.sales_to_capital is None


def test_the_sentences_word_for_word_on_microsoft() -> None:
    answer = value(asked_whole("MSFT"))
    assert answer.keeps_return.sentence == (
        "If new capital after year 10 kept earning the 32.7% that year 10 earns on the capital at its start instead of starting at 30.00% and "
        "falling to its cost, Base would be $263.28 (+$14.00).")  # the lab's chart shows 32.3% for that year, on its average capital: the sentence names its own basis
    # what the short line leaves out stands beside it, as figures
    assert (answer.keeps_return.base.text, answer.keeps_return.from_base.text, answer.keeps_return.from_price.text) == ("249.28", "+14.00", "\u2212198.56")
    gap = answer.gap
    assert gap.head == "Why Base stands 46.0% below the price" and gap.price.text == "461.84"
    assert gap.how == "Each assumption is changed alone, the others as Base uses them. The one that closes most of the distance stands first."
    assert [line.id for line in gap.lines] == ["wacc_direct", "return_new_capital", "margin"]
    assert [line.sentence for line in gap.lines] == [
        "The cost of capital: Base uses 10.79%; with 9.79%, one point lower, set directly, the value would be 281.02 dollars a share, 31.74 dollars more.",
        "The return on new capital after year 10: Base starts at 30.00% and lets the part above its cost halve every 5 years; with 32.7% held for ever, what capital "
        "earns in year 10 of Base, the value would be 263.28 dollars a share, 14.00 dollars more.",
        "The operating margin reached: Base uses 44.6%; with 46.8%, the last fiscal year's own margin, in every year from now on, the value would be 260.36 dollars "
        "a share, 11.08 dollars more."]
    assert gap.overlap == "The single effects overlap, because the assumptions work on each other: they do not add up."
    assert gap.reach.sentence == "Revenue growth of about 14.6% a year on average over ten years alone would give the price of $461.84; Base gives 5.8%."
    first = gap.lines[0]
    assert (first.name, first.unit, first.used.text, first.changed_to.text, first.dollars.text, first.closes.text) == ("The cost of capital", "%", "10.79", "9.79", "+31.74", "31.74")
    assert gap.dollars.text == "+212.56"  # 461.84 less 249.28, as the two stand on the page


# ── no way into the headline ─────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("ticker", COMPANIES)
def test_nothing_of_it_reaches_the_three_values_or_any_figure_that_stood_before(ticker: str) -> None:
    before, after = to_plain(value(asked(COMPANIES[ticker]))), to_plain(value(asked_whole(ticker)))
    for key in before:
        if key in NEW:
            continue
        if key == "as_if":  # the growth of the last year is now given: only the place of sales to capital may differ from a request with it
            with_growth = to_plain(value(replace(asked(COMPANIES[ticker]), figures=asked_whole(ticker).figures)))["as_if"]
            assert {k: v for k, v in after[key].items() if k != "sales_to_capital"} == {k: v for k, v in with_growth.items() if k != "sales_to_capital"}
        else:
            assert before[key] == after[key], key
    assert set(after) - set(before) == set() and set(NEW) <= set(after)


def test_the_searches_left_out_change_no_figure_and_the_one_assumption_is_not_asked() -> None:
    slow, fast = value(asked_whole("MSFT")), value(asked_whole("MSFT", searches=False))
    assert fast.gap.reach == around.GapReach("not asked") and fast.gap.reach.sentence is None
    assert replace(fast.gap, reach=slow.gap.reach) == slow.gap and fast.keeps_return == slow.keeps_return and fast.cases == slow.cases


# ── when there is a list, and what stands in it ──────────────────────────────────────────────────────────────────────
def test_more_than_25_percent_is_far_and_exactly_25_percent_is_not() -> None:
    assert not around.far_from_price(D(75), D(100)) and not around.far_from_price(D(125), D(100))
    assert around.far_from_price(D("74.99"), D(100)) and around.far_from_price(D("125.01"), D(100))
    assert not around.far_from_price(D(100), D(100))
    assert value(asked_whole("MSFT", price=D("300"))).gap is None  # 16.9% below
    assert value(asked_whole("MSFT", price=D("332.36"))).gap is None and value(asked_whole("MSFT", price=D("332.37"))).gap is not None  # 249.276 / 0.75 = 332.368


def test_no_price_no_list_and_the_line_under_the_values_speaks_of_base_alone() -> None:
    answer = value(asked_whole("MSFT", price=None, price_day=None))
    assert answer.gap is None
    keeps = answer.keeps_return
    assert keeps.from_price is None and keeps.value is not None and "price" not in keeps.sentence and keeps.sentence.endswith(f"Base would be ${keeps.value.text} (+$13.30).")
    assert abs(keeps.value.exact - keeps.base.exact - keeps.from_base.exact) < APART and keeps.from_base.text == "+13.30"  # 249.95 less 236.65


def test_base_above_the_price_the_cost_of_capital_goes_up_and_only_what_lowers_the_value_is_named() -> None:
    gap = value(asked_whole("MSFT", price=D("150"))).gap
    assert gap.direction == "above" and gap.percent.text == "+66.2" and gap.dollars.text == "\u221299.28"
    assert gap.head == "Why Base stands 66.2% above the price"
    ids = [line.id for line in gap.lines]
    # growth and the return of year 10 would raise the value, away from the price: neither is named
    assert ids == ["wacc_direct", "sales_to_capital"] and "growth" not in ids and "return_new_capital" not in ids
    cost = gap.lines[0]
    assert (cost.used.text, cost.changed_to.text) == ("10.79", "11.79") and "one point higher, set directly" in cost.sentence and cost.sentence.endswith("dollars less.")
    assert all(line.value.exact < gap.base.exact and line.dollars.exact < 0 and line.closes.exact > 0 for line in gap.lines)
    assert gap.lines[1].sentence == ("Sales to capital: Base uses 1.21; with 0.87, the last fiscal year's own figure, the value would be 241.45 dollars a share, "
                                     "7.83 dollars less.")
    assert gap.together.exact < min(line.value.exact for line in gap.lines)


def test_a_candidate_that_moves_the_value_away_from_the_price_is_not_named() -> None:
    below = value(asked_whole("MSFT")).gap  # sales to capital of the last year lowers the value; the price is above
    assert "sales_to_capital" not in [line.id for line in below.lines]
    near = around_of(asked_whole("MSFT"))
    with exact():
        assert near.run(near.put(near.book, "sales_to_capital", near.facts.last_sales), "base") < near.cases["base"].per_share_price_day.exact


def with_effects(monkeypatch: pytest.MonkeyPatch, effects: dict[str, str]) -> Any:
    """Microsoft, with each candidate's value made up: Base plus the dollars given for its id."""
    plain = around.Around.run

    def run(self: Any, book: Any, name: str) -> Any:
        changed = [key[0] for key in book.mine if key not in self.book.mine]
        if len(changed) != 1:
            return plain(self, book, name)
        return self.cases["base"].per_share_price_day.exact + D(effects.get(changed[0], "-1"))

    monkeypatch.setattr(around.Around, "run", run)
    return value(asked_whole("MSFT", searches=False)).gap


def test_three_identical_effects_are_all_named_in_the_order_of_the_list(monkeypatch: pytest.MonkeyPatch) -> None:
    gap = with_effects(monkeypatch, dict.fromkeys(("return_new_capital", "wacc_direct", "growth", "margin", "sales_to_capital"), "10"))
    assert [line.id for line in gap.lines] == ["return_new_capital", "wacc_direct", "growth"]
    assert {line.closes.text for line in gap.lines} == {"10.00"}


def test_the_third_is_left_out_when_it_closes_less_than_a_tenth_of_the_first(monkeypatch: pytest.MonkeyPatch) -> None:
    assert [line.id for line in with_effects(monkeypatch, {"margin": "100", "growth": "50", "wacc_direct": "9.99"}).lines] == ["margin", "growth"]
    assert [line.id for line in with_effects(monkeypatch, {"margin": "100", "growth": "50", "wacc_direct": "10"}).lines] == ["margin", "growth", "wacc_direct"]
    assert [line.id for line in with_effects(monkeypatch, {"margin": "100", "growth": "5"}).lines] == ["margin", "growth"]  # the tenth is asked of a third only
    one = with_effects(monkeypatch, {"growth": "50"})
    assert len(one.lines) == 1 and one.together is None and one.together_line is None  # one alone is its own line already
    over = with_effects(monkeypatch, {"margin": "450", "growth": "50"})  # past the price by more than it was short of it: no nearer
    assert [line.id for line in over.lines] == ["growth"]
    none = with_effects(monkeypatch, {})
    assert none.lines == () and none.together is None and none.together_line is None and none.how == "None of the assumptions measured, changed alone, brings the value nearer the price."


# ── where the line under the values has no figure ────────────────────────────────────────────────────────────────────
def test_a_company_at_a_loss_gets_the_reason_in_words_and_no_figure() -> None:
    loss = value(asked_whole("BA", mine={"base": {"margin": "-5"}}))
    keeps = loss.keeps_return
    assert keeps.value is None and keeps.sentence is None and keeps.from_base is None
    assert keeps.reason == f"Capital earns {keeps.return_on_capital.text}% in year 10 of Base: not above zero, so this figure is not made."
    assert keeps.return_on_capital.exact < 0 and keeps.base is not None
    assert loss.gap is not None and "return_new_capital" not in [line.id for line in loss.gap.lines]
    thin = value(asked_whole("WMT", mine={"base": {"margin": "0.4"}})).keeps_return
    assert 0 < thin.return_on_capital.exact <= 3 and thin.value is None
    assert thin.reason == (f"Capital earns {thin.return_on_capital.text}% in year 10 of Base, at or below the growth for ever of 3.00%: such a return does not pay for "
                           "that growth, so this figure is not made.")


@pytest.mark.parametrize("margin", ["-10", "10"])
def test_capital_below_zero_shows_no_return_neither_from_a_loss_nor_from_a_profit(margin: str) -> None:
    """A loss on capital below zero divides to a plus: the page would call it a return (the review of 2026-12-31, C1)."""
    asked = asked_whole("BA", mine={"base": {"margin": margin}}, invested_capital=D("-500000"))
    keeps = value(asked).keeps_return
    assert keeps.base is not None and keeps.return_on_capital is None and keeps.value is None and keeps.sentence is None
    assert keeps.reason == "Year 10 of Base opens with invested capital at or below zero, so it shows no return to carry on."


def test_a_value_below_zero_has_its_sign_before_the_dollar() -> None:
    assert around.in_dollars("\u221212.30") == "\u2212$12.30" and around.in_dollars("12.30") == "$12.30"
    for name in ("KEEPS_RETURN", "GAP_TOGETHER", "SALES_FAR"):
        assert "$" not in getattr(sentences, name), name  # its figures come with their dollar


def test_boeing_at_a_loss_in_its_first_years_still_gets_its_line_and_its_list() -> None:
    answer = value(asked_whole("BA"))
    assert answer.keeps_return.value.text == "64.52" and [line.id for line in answer.gap.lines] == ["growth", "return_new_capital", "wacc_direct"]


def test_no_base_and_a_financial_company_say_why() -> None:
    plain = asked_whole("MSFT")
    none = value(replace(plain, values=[one for one in plain.values if one.id != "risk_free"]))
    assert none.cases["base"].per_share_price_day is None and none.gap is None
    assert none.keeps_return == around.KeepsReturn(reason="Base has no value per share, so there is nothing to compare this figure with.")
    bank = value(replace(plain, figures=replace(plain.figures, financial=True)))
    assert bank.cases == {} and bank.gap is None
    assert bank.keeps_return == around.KeepsReturn(reason="A bank or an insurer is not valued by this method, so this figure is not made.")


def test_where_the_owner_set_the_return_himself_the_line_says_what_is_compared() -> None:
    keeps = value(asked_whole("MSFT", mine={"base": {"return_new_capital": "15"}})).keeps_return
    assert keeps.set_by == "mine" and keeps.return_used.text == "15.00" and "instead of the 15.00% you set, Base would be $263.28" in keeps.sentence
    assert keeps.value.text == "263.28" and keeps.base.text == "247.47"  # the figure is the same; Base, with 15% for ever, is another
    shared = value(asked_whole("MSFT", mine={"shared": {"return_new_capital": "15"}})).keeps_return
    assert shared == keeps


def test_the_fast_way_with_the_cost_of_capital_set_directly_is_a_whole_run_of_the_engine() -> None:
    for mine in (None, {"base": {"return_new_capital": "15"}}, {"shared": {"wacc_direct": "9"}}):
        near = around_of(asked_whole("MSFT", mine=mine))
        with exact():
            for cost in (D("8.4"), D("12.25")):
                whole = near.run(near.put(near.book, "wacc_direct", cost), "base")
                assert abs(near.again(cost=cost) - whole) < APART, (mine, cost)


# ── the years the owner typed (review of 2026-12-30) ──────────────────────────────────────────────────────────────────
def typed_years(driver: str, worth: str, n: int) -> dict[str, Any]:
    return {"base": {"years": {driver: {str(year): worth for year in range(1, n + 1)}}}}


@pytest.mark.parametrize("driver, worth, n, base", [("growth", "10", 5, "265.65"), ("margin", "40", 10, "219.64")])
def test_a_driver_with_years_he_typed_is_neither_named_nor_searched(driver: str, worth: str, n: int, base: str) -> None:
    gap = value(asked_whole("MSFT", mine=typed_years(driver, worth, n))).gap
    assert gap.base.text == base and driver not in [line.id for line in gap.lines] and [line.id for line in gap.lines][:2] == ["wacc_direct", "return_new_capital"]
    assert gap.typed == "Years you typed are left as they are."
    other = "revenue growth" if driver == "growth" else "operating margin"
    assert gap.reach.id != driver and other not in gap.reach.sentence.lower()
    # another case's years are nothing to Base
    aside = value(asked_whole("MSFT", mine={"bull": typed_years(driver, worth, n)["base"]})).gap
    assert aside == value(asked_whole("MSFT")).gap and aside.typed is None


def test_the_last_year_of_sales_to_capital_replaces_the_years_he_typed_too() -> None:
    typed = value(asked_whole("MSFT", mine=typed_years("sales_to_capital", "1.5", 10)))
    assert typed.cases["base"].per_share_price_day.text == "253.19" and typed.as_if.sales_to_capital.value.text == "241.45"


def test_none_found_names_the_ranges_that_were_searched_and_no_more() -> None:
    reach = value(asked_whole("WMT", price=D("2000"))).gap.reach
    assert reach.outcome == "none" and reach.sentence == (
        "Searched one at a time, every other assumption as in Base, none of these gives the price of $2,000.00: a cost of capital between 5.60% and 11.60% (three "
        "points either side of Base's), an operating margin reached between \u221230% and 70%, average revenue growth over ten years between \u22122.3% and 25.0%. Nothing outside "
        "these ranges was searched.")
    near_the_end = value(asked_whole("WMT", price=D("9000"), mine={"base": {"wacc_direct": "4"}})).gap.reach  # the range ends at 3%, one point below
    assert "between 3.00% and 7.00%, an operating" in near_the_end.sentence


def test_a_change_that_passes_the_price_says_so() -> None:
    lines = {line.id: line for line in value(asked_whole("BA", price=D("70"))).gap.lines}
    assert lines["growth"].value.text == "91.54" and lines["growth"].past and lines["growth"].sentence.endswith("dollars more, past the price.")
    assert not lines["wacc_direct"].past and lines["wacc_direct"].sentence.endswith("dollars more.")


# ── sales to capital: the lowest or highest of five, and more than a quarter of the median away ──────────────────────
def test_exactly_a_quarter_is_not_far_and_fewer_than_five_values_give_none() -> None:
    five = lambda last: tuple(D(one) for one in ("1.2", "1", "0.9", "1.1", last))  # noqa: E731
    assert around.sales_far(five("0.75"), D("0.75")) is None and around.sales_far(five("0.7499"), D("0.7499")) == ("below", D(1))
    high = lambda last: tuple(D(one) for one in ("0.8", "1", "0.9", "1.1", last))  # noqa: E731
    assert around.sales_far(high("1.25"), D("1.25")) is None and around.sales_far(high("1.2501"), D("1.2501")) == ("above", D(1))
    assert around.sales_far(five("0.5")[1:], D("0.5")) is None  # four values
    assert around.sales_far((), D("0.5")) is None and around.sales_far(five("0.5"), None) is None
    second = tuple(D(one) for one in ("0.5", "1", "1.2", "1.3", "0.7"))  # 30% below the median of 1, yet 0.5 is the lowest
    assert around.sales_far(second, D("0.7")) is None
    assert around.sales_far(five("0.5"), D("0.6")) is None  # the last of the five is not the figure given as the last year's


def test_the_sentence_on_sales_to_capital_stands_beside_growth_and_margin_and_in_none_of_their_figures() -> None:
    with_it = value(asked_whole("MSFT")).as_if
    whole = asked_whole("MSFT")
    without = value(replace(whole, history=replace(whole.history, sales_to_capital_values=None))).as_if
    assert without.sales_to_capital is None and replace(with_it, sales_to_capital=None) == without
    short = replace(asked_whole("MSFT"), history=History(sales_to_capital_values=("1.2", "0.97", "0.8745")))
    assert value(short).as_if.sales_to_capital is None
    refused = value(replace(asked_whole("MSFT"), history=History(sales_to_capital_values=("1.2", "x"))))
    assert [(r.id, r.sentence) for r in refused.refusals] == [("sales_to_capital_values", "sales_to_capital_values is not an input.")]


def test_the_rules_pass_the_last_year_and_the_service_answers_with_the_sentence_and_both_new_places() -> None:
    from tests import valuation_page_sample as sample
    from ingest.valuation_inputs.document import answer as answered

    known, found = sample.held(), sample.companies()
    slower = answered(sample.request(sample.asked_of(found["SLOWER"][0]), {}), known)["answer"]
    far = slower["as_if"]["sales_to_capital"]
    assert (far["last"]["text"], far["median"]["text"], far["direction"], far["value"]["text"], far["base"]["text"]) == ("1.44", "2.18", "below", "165.13", "172.70")  # since rule A of §4d (2027-01-01): its five returns lie above its cost
    assert slower["as_if"]["growth"] is None and slower["as_if"]["margin"] is None and slower["as_if"]["both"] is None and slower["gap"] is None
    assert slower["keeps_return"]["value"]["text"] == "189.58"
    steady = answered(sample.request(sample.asked_of(found["ZZFORG"][0]), {}), known)["answer"]
    assert steady["as_if"]["sales_to_capital"] is None  # its five values lie within a quarter of their median
    below, above = (answered(sample.request(sample.asked_of(found[ticker][0]), {}), known)["answer"]["gap"] for ticker in ("FARBELOW", "FARABOVE"))
    assert (below["direction"], [line["id"] for line in below["lines"]], below["together"]["text"]) == ("below", ["wacc_direct", "return_new_capital", "margin"], "257.98")
    assert (above["direction"], [line["id"] for line in above["lines"]], above["together"]) == ("above", ["wacc_direct"], None)
    assert (below["reach"]["outcome"], below["reach"]["id"], below["reach"]["figure"]["text"], below["reach"]["used"]["text"]) == ("one", "margin", "39.7", "16.9")
    alone = answered({**sample.request(sample.asked_of(found["FARBELOW"][0]), {}), "settings": {"searches": False}}, known)["answer"]["gap"]
    assert alone["reach"] == {"outcome": "not asked", "id": None, "figure": None, "used": None, "sentence": None}  # whoever leaves the searches out
    bank = answered(sample.request(sample.asked_of(found["BANK"][0]), {}), known)["answer"]
    assert bank["gap"] is None and bank["keeps_return"]["reason"].startswith("A bank or an insurer")
    unread = answered({"document": 1}, known)["answer"]
    assert unread["keeps_return"] is None and unread["gap"] is None


# ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_no_sentence_says_which_of_the_two_figures_is_right_and_none_holds_a_banned_word() -> None:
    fixed: list[str] = []
    for name in dir(sentences):
        if name.startswith(("KEEPS_", "GAP_", "SALES_")):
            worth = getattr(sentences, name)
            fixed.extend(worth.values() if isinstance(worth, dict) else [worth])
    assert len(fixed) > 25
    made = []
    for ticker in COMPANIES:
        for price in (None, D("20")):
            answer = value(asked_whole(ticker) if price is None else asked_whole(ticker, price=price))
            made += [answer.keeps_return.sentence, answer.gap.head, answer.gap.how, answer.gap.overlap, answer.gap.together_line, answer.gap.reach.sentence]
            made += [line.sentence for line in answer.gap.lines]
    for sentence in [*fixed, *filter(None, made)]:
        assert not BANNED.search(sentence), sentence
