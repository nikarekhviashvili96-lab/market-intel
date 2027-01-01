"""SPEC-0027 §4g, REQ-2734, AC-2736: the margin half way to the newest year is one line under the table, and no rule."""
from __future__ import annotations

import json
from dataclasses import replace

from ingest.valuation import History, Request, Settings, sentences, value
from ingest.valuation.around import Around
from tests.test_valuation_engine import E2_DRIVERS, E2_SHARED, base, e2_figures, mine, suggestions

OWN = Settings(years=3, growth_years=3, growth_held=3, money_digits=3)
START = "With a margin half way to the newest year: "
# margins of 5, 2, 6, 11 and 11%, oldest first: the middle is 6, the newest 11, half way 8.5
PER_CASE = {"bear": {"margin": "5"}, "base": {"margin": "6"}, "bull": {"margin": "11"}}


def asked(*changes, margin_0="11", history=None, per_case=PER_CASE, **figures):
    values = suggestions(E2_SHARED, E2_DRIVERS, per_case) + mine(*changes)
    return Request(figures=e2_figures(operating_margin=margin_0, price="12", **figures), values=tuple(values), settings=OWN, history=history)


def test_the_line_by_hand_and_the_value_is_a_separate_run_with_that_margin_typed():
    answer = value(asked())
    typed = base(value(asked(("margin", "8.50", "base")))).per_share_price_day
    own = base(answer).per_share_price_day
    assert answer.margin_line.startswith(START + "8.50% in place of 6.00%, Base would be " + typed.text + " dollars a share (")
    assert answer.margin_line.endswith("% against Base). Not our rule: in a test it was nearer for the first years only.")
    assert typed.exact > own.exact and "(+" in answer.margin_line
    assert sentences.MARGIN_HALF.startswith(START) and sentences.MARGIN_HALF_NONE.startswith(START) and sentences.MARGIN_HALF_SAME.startswith(START)


def test_it_changes_nothing_else_of_the_answer(monkeypatch):
    answer = value(asked())
    assert answer.margin_line is not None
    monkeypatch.setattr(Around, "margin_half_way", lambda self: None)  # an engine that never makes the line, nor the run behind it
    without = value(asked())
    assert without.margin_line is None and replace(answer, margin_line=None) == without
    c = base(answer)
    assert (c.inputs["margin"].suggestion.text, c.inputs["margin"].used.text) == ("6.0", "6.0")
    assert answer.sensitivity.rows[2][0].value.text == c.per_share_price_day.text


def test_the_page_sample_is_what_an_engine_without_the_line_gives_but_for_the_line(monkeypatch):
    """The site's test (web/tests/companies-valuation-under-table.test.tsx) reads this sample with the line and with the line deleted. That
    proves nothing of the engine by itself: here the sample is made again by an engine that never makes the line."""
    from tests import valuation_page_sample as sample

    def less_the_line(node):
        if isinstance(node, dict):
            return {key: None if key == "margin_line" else less_the_line(one) for key, one in node.items()}
        return [less_the_line(one) for one in node] if isinstance(node, list) else node

    stored = json.loads(sample.OUT.read_text(encoding="utf-8"))
    assert stored != less_the_line(stored)  # the sample does hold the line
    monkeypatch.setattr(Around, "margin_half_way", lambda self: None)
    assert json.loads(sample.made()) == less_the_line(stored)


def test_everything_else_is_as_base_uses_it_the_owners_own_values_included():
    answer = value(asked(("growth", "15", "base"), ("margin", "7", "base", 3)))
    typed = base(value(asked(("growth", "15", "base"), ("margin", "7", "base", 3), ("margin", "8.50", "base")))).per_share_price_day
    assert f"Base would be {typed.text} dollars a share" in answer.margin_line
    mine_margin = value(asked(("margin", "9", "base")))  # in place of the margin Base uses, which is his
    assert mine_margin.margin_line.startswith(START + "8.50% in place of 9.00%")


def test_no_usable_margin_of_its_own_or_no_value_of_base_not_available_with_the_reason():
    stand_in = value(asked(history=History(stand_ins=["margin"])))
    assert stand_in.margin_line == sentences.MARGIN_HALF_NONE.format(why=sentences.MARGIN_HALF_NO_OWN)
    assert stand_in.margin_line.startswith(START + "not available (")
    none = value(asked(per_case={}, margin_0="20"))  # every case takes one margin, and the rule's own is not told apart from it
    assert none.margin_line is not None
    no_base = value(asked(("growth", "-100", "base")))
    assert no_base.margin_line == sentences.MARGIN_HALF_NONE.format(why=sentences.MARGIN_HALF_NO_BASE)
    assert sentences.MARGIN_HALF_NO_BASE == "Base has no value"


def test_the_same_margin_to_the_two_digits_shown_nothing_changes():
    same = value(asked(margin_0="6"))
    assert same.margin_line == START + "6.00%, the same as Base's; nothing changes."


def test_a_margin_at_or_below_zero_is_still_calculated():
    low = value(asked(margin_0="-8"))  # (6 - 8) / 2 = -1
    typed = base(value(asked(("margin", "-1.00", "base"), margin_0="-8"))).per_share_price_day
    assert low.margin_line.startswith(START + "\u22121.00% in place of 6.00%, Base would be " + typed.text + " dollars a share (")


# ------------------------------------------------------------------ through the rules and the site's own answer
def test_margins_of_5_2_6_11_and_11_give_8_50_in_place_of_6_00_through_the_real_rules():
    from ingest.valuation_inputs import document
    from tests import valuation_page_sample as sample

    stored = sample._stored("ZZFORG", "5120 5530 5890 6450 6980 7610", "3 5 2 6 11 11", "2.1")
    got = document.answer(sample.request(sample.asked_of(stored), {}), sample.held())
    line = got["answer"]["margin_line"]
    assert line.startswith(START + "8.50% in place of 6.00%, Base would be ") and "Not our rule" in line
    typed = document.answer(sample.request(sample.asked_of(stored), {"base": {"margin": "8.50"}}), sample.held())
    assert f"Base would be {typed['answer']['cases']['base']['per_share_price_day']['text']} dollars a share" in line
    # the three values, the table's cells and the suggestion of the margin are the same with and without the line
    assert [s for s in got["suggestions"] if s["id"] == "margin" and s["case"] == "base"][0]["value"].startswith("6")


def test_the_premium_under_our_own_rules_is_one_line_that_says_what_is_missing_and_changes_nothing():
    from ingest.valuation_inputs import document
    from tests import valuation_page_sample as sample

    known, found = sample.held(), sample.companies()
    got = document.answer(sample.request(sample.asked_of(found["ZZFORG"][0]), {}), known)
    assert got["premium_line"] == ("With a premium worked out under our own rules: not available (the source's inputs of the month are not "
                                   "stored: the level of the S&P 500, its dividends and buybacks of the last twelve months, the earnings of "
                                   "the base year, the expected growth of earnings, and the ten-year average return on equity).")
    assert next(s for s in got["suggestions"] if s["id"] == "equity_premium")["value"] == "4.62"  # the source's, as before
    bank = document.answer(sample.request(sample.asked_of(found["BANK"][0]), {}), known)
    assert bank["premium_line"] is None and bank["answer"]["margin_line"] is None  # no table to stand under
    refused = document.answer({"document": 1}, known)
    assert refused["premium_line"] is None and refused["answer"]["margin_line"] is None
