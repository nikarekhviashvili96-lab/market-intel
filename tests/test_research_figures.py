"""A figure stands when only its way of writing differs from the source's (the owner's order of 2026-12-30, point 3), and not
when its number, its scale, its unit, its period or its thing does. Each line is one way a session may write it."""

from __future__ import annotations

from pathlib import Path

import pytest

from ingest.research import figures
from ingest.research import text as t
from tests import research_answers as a
from tests.test_research_general_rules import figure, found
from tests.test_research_rounds import folder, statement  # noqa: F401 — `folder` is a fixture


def stands(value: str, source: str, quoted: str | None = None) -> bool:
    folded = t.fold(source)
    quoted = t.flat(t.fold(quoted or source))
    at = t.flat(folded).index(quoted)
    return figures.stands(value, folded, at, at + len(quoted))


@pytest.mark.parametrize(("value", "source"), [
    ("USD 1,000 per month", "A client may invest up to 1 000 US dollars a month."), ("up to USD 1,000 a month", "The monthly amount is not more than US$1,000."),
    ("12 companies", "The register holds twelve licensed companies."), ("12 licensed companies", "Licensed companies: 12"), ("12 licences", "Number of licences | 12"),
    ("4%", "The rate is 4 per cent of deposits."), ("4 per cent", "The rate is 4% of deposits."), ("4% of deposits", "It is 4 percent of all insured deposits."), ("4 percent", "Ставка составляет 4 процента."),
    ("1,500,000 lari", "It was 1 500 000 lari."), ("1,500,000 lari", "It was 1\u2009500\u2009000 lari."), ("1,500,000 lari", "It was 1\u202f500\u202f000 GEL."), ("1 500 000 lari", "It was 1.500.000 lari."),
    ("KZT 500 million", "The capital is 500 mln tenge."), ("500 million tenge", "The capital is KZT 500 million."), ("KZT 500 million", "Капитал составляет 500 млн тенге."),
    ("KZT 500 million", "The capital is 500,000,000 tenge."), ("EUR 2.5 billion", "It held €2.5bn."), ("$5 million", "It paid USD 5m."), ("250 billion", "Assets were 250 billion lari."),
    ("5% to 10%", "The rate lies between 5 and 10 per cent."), ("5-10%", "The rate is from 5% to 10% a year."), ("USD 5 to 10 million", "It takes 5 million to 10 million US dollars."),
    ("30 days", "It may be appealed within 30 days."), ("0.5%", "The fee is 0,5 % of assets."), ("at least 15%", "The ratio shall be no less than 15%."),
    ("5 billion soms", "5 миллиардов сомов"), ("100 percentage points", "It rose by 100 percentage points."),
])
def test_only_the_way_of_writing_differs(value: str, source: str) -> None:
    assert stands(value, source)


@pytest.mark.parametrize(("value", "source"), [
    ("USD 1,000 per month", "A client may invest up to 1 000 US dollars a year."), ("USD 1,000 per year", "It is USD 1,000 a month, and per year USD 9,000."), ("USD 1,000 per month", "It is USD 1,000."),
    ("KZT 500 million", "The capital is 500 bln tenge."), ("KZT 500 million", "The capital is 500 tenge."), ("KZT 500", "The capital is KZT 500 million."), ("KZT 500 million", "The capital is USD 500 million."),
    ("USD 1,000", "It is $1,000."), ("USD 1,000", "It is 1,000 dollars."), ("USD 1,000", "It is 1,000."), ("KGS 5 billion", "It is 5 billion som."), ("USD 5", "It is 5 Canadian dollars."),
    ("4% of deposits", "It is 4% of loans; deposits grew."), ("4%", "It is 4 percentage points."), ("4%", "It is 4."), ("4 percentage points", "It is 4%."), ("4%", "It is 14%."), ("4%", "It is 0.4%."),
    ("12 companies", "It licensed 12 banks and 3 companies."), ("12 companies", "In 12 months the companies grew."), ("12 companies", "There were 13 companies on 12 May 2025."), ("12 companies", "Article 12. Companies"),
    ("12 companies", "Companies held 12% of assets."), ("30 days", "It takes 30 months, and an appeal some days."), ("at least 15%", "It is up to 15% of assets."), ("up to 15%", "It shall be at least 15%."),
    ("500 lari", "The result was -500 lari."), ("5-10%", "It is 5%."), ("5-10%", "It is 10%, or 5 lari."), ("1,500 lari", "It was 1.5 lari."), ("1 company", "Tier 1 capital of a company"),
    ("200 firms", "It lists 1 200 firms."), ("a great deal of lari", "It is 500 lari."),
])
def test_another_number_scale_unit_period_or_thing_does_not_stand(value: str, source: str) -> None:
    assert not stands(value, source)


TABLE = """Balance of the sector, million tenge
Item | Banks, number | Assets | Growth, % | Paid, USD
Large | 12 | 500 | 7 | 40
Small companies | 31 | 90 | 3 | 1 | 2
"""


@pytest.mark.parametrize(("value", "is_there"), [
    ("12 banks", True), ("KZT 500 million", True), ("500 million tenge", True), ("7%", True), ("USD 40", True), ("12%", False), ("KZT 500 billion", False), ("USD 500 million", False), ("USD 500", False),
    ("500 banks", False), ("USD 40 million", False), ("7 banks", False)])
def test_the_unit_of_a_cell_may_stand_in_its_heading(value: str, is_there: bool) -> None:
    assert stands(value, TABLE, "Large | 12 | 500 | 7 | 40") is is_there


def test_the_unit_must_stand_in_the_quotation_or_its_heading_not_behind_it() -> None:
    source = "The capital of a bank is 500 million tenge from 2025."
    assert not stands("500 million tenge", source, "The capital of a bank is 500") and not stands("KZT 500", source, "The capital of a bank is 500")
    assert not stands("KZT 500", "A | B, tenge\nOne | 500 dollars", "One | 500 dollars")  # its own unit counts, not the heading's


@pytest.mark.parametrize(("sentence", "source", "want"), [
    ("Total assets were 250 billion lari.", "Total assets were GEL 250 bn at the end of 2025.", "250 billion lari"), ("On 1 May 2025 the register listed 12 licensed companies.", "Twelve licensed companies stood in it.", "12 licensed companies"),
    ("The fund is 4% of insured deposits.", "It is 4 per cent of insured deposits.", "4% of insured deposits"), ("The limit is USD 1,000 per month.", "It is 1,000 US dollars a month.", "USD 1,000 per month"),
    ("The fund is 4% of insured deposits.", "It is 4 per cent of loans.", None), ("It rose from 200 to 250 billion lari.", "It rose from 200 to 250 billion lari.", None), ("It has 12 banks and 3 firms.", "It has 12 banks and 3 firms.", None),
    ("The limit is USD 1,000 per month.", "It is 1,000 US dollars a year.", None), ("It is 250 million lari.", "It is 250 billion lari.", None), ("It grew.", "It grew by 4%.", None), ("Article 12 applies.", "Article 12 applies.", None)])
def test_the_one_amount_of_the_sentence_is_the_figure_when_the_field_fails(sentence: str, source: str, want: str | None) -> None:
    folded = t.fold(source)
    assert figures.of_the_sentence(sentence, [(folded, 0, len(folded))]) == want


def test_a_statement_keeps_its_figure_through_the_check(folder: Path) -> None:  # noqa: F811
    """The whole way: written otherwise, taken from the sentence when the field is wrong, and gone when neither holds."""
    def kept(given: dict) -> object:
        said = found(folder, given).statements[0]["figure"]
        return said and said["value"]

    assert kept(figure("GEL 250 bn")) == "GEL 250 bn" and kept(figure("about a quarter of a trillion")) == "250 billion lari"
    assert kept(figure("250 million lari")) == "250 billion lari"
    vague = {**statement("q1", "Total assets were large.", 3, a.Q_FIGURE), "figure": {"value": "250 million lari", "date": "December 2025", "applies": "now"}}
    assert kept(vague) is None


@pytest.mark.parametrize(("sentence", "stands_there"), [
    ("Total assets were 250,000 million lari.", True), ("Total assets were 250,000,000,000 lari.", True), ("Total assets were 251,000 million lari.", False),
    ("Total assets were 250,000 billion lari.", False), ("Total assets were 250,000 million euros.", False)])
def test_a_number_the_source_writes_otherwise_costs_no_statement(folder: Path, sentence: str, stands_there: bool) -> None:  # noqa: F811
    got = found(folder, {**figure(), "text": sentence, "figure": None})
    assert (got.failed == 0) is stands_there and got.rules == ({} if stands_there else {"numbers": 1})
