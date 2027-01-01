"""SPEC-0027 REQ-2735, AC-2737: the one sentence beside Bear, Base and Bull that says what their range is worth."""
from __future__ import annotations

from ingest.valuation import History, Request, sentences, to_plain, value
from tests.test_valuation_engine import E2_DRIVERS, E2_SETTINGS, E2_SHARED, e2, e2_figures, mine, suggestions

APART = {"bear": {"growth": "5", "margin": "15"}, "bull": {"growth": "15", "margin": "22"}}


def test_the_three_wordings_are_the_specifications():
    assert sentences.RANGE_OWN_PAST == "The range from Bear to Bull comes from the company's own past, and in most cases it has been too narrow."
    assert sentences.RANGE_STAND_IN == ("Part of this range comes from the industry or the market, not from the company's own past. "
                                        "Ranges made from companies' own past have been too narrow in most cases.")
    assert sentences.RANGE_MINE == "Part of this range is your own figures. Ranges made from companies' own past have been too narrow in most cases."


def test_a_range_from_the_companys_own_years():
    answer = e2(per_case=APART)
    assert answer.range_line == sentences.RANGE_OWN_PAST
    assert to_plain(answer)["range_line"] == sentences.RANGE_OWN_PAST
    assert e2(("growth", "12", "base"), per_case=APART).range_line == sentences.RANGE_OWN_PAST  # Base is not an end of the range


def test_a_stand_in_for_growth_or_margin():
    for driver in ("growth", "margin"):
        request = Request(figures=e2_figures(), values=tuple(suggestions(E2_SHARED, E2_DRIVERS, APART)), settings=E2_SETTINGS,
                          history=History(stand_ins=[driver]))
        assert value(request).range_line == sentences.RANGE_STAND_IN


def test_a_figure_of_the_owners_in_bear_or_bull_a_typed_year_included_stands_instead_of_both():
    assert e2(("margin", "14", "bear"), per_case=APART).range_line == sentences.RANGE_MINE
    assert e2(("growth", "3", "bull", 2), per_case=APART).range_line == sentences.RANGE_MINE
    values = tuple(suggestions(E2_SHARED, E2_DRIVERS, APART) + mine(("growth", "18", "bull")))
    request = Request(figures=e2_figures(), values=values, settings=E2_SETTINGS, history=History(stand_ins=["margin"]))
    assert value(request).range_line == sentences.RANGE_MINE


def test_no_sentence_where_the_three_are_equal_to_the_cent_or_there_are_no_three():
    assert e2().range_line is None
    assert e2(("growth", "-100", "bull"), per_case=APART).range_line is None
    assert e2(figures=e2_figures(financial=True)).range_line is None
