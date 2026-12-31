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
    ("USD 1,500 per quarter", "A bank may charge up to 1 500 US dollars a quarter."), ("up to USD 1,500 a quarter", "The quarterly fee is not more than US$1,500."),
    ("12 branches", "The bank holds twelve rural branches."), ("12 rural branches", "Rural branches: 12"), ("12 vessels", "Number of vessels | 12"),
    ("4%", "The rate is 4 per cent of deposits."), ("4 per cent", "The rate is 4% of deposits."), ("4% of deposits", "It is 4 percent of all insured deposits."), ("4 percent", "Ставка составляет 4 процента."),
    ("1,500,000 lari", "It was 1 500 000 lari."), ("1,500,000 lari", "It was 1\u2009500\u2009000 lari."), ("1,500,000 lari", "It was 1\u202f500\u202f000 GEL."), ("1 500 000 lari", "It was 1.500.000 lari."),
    ("KZT 500 million", "The capital is 500 mln tenge."), ("500 million tenge", "The capital is KZT 500 million."), ("KZT 500 million", "Капитал составляет 500 млн тенге."),
    ("KZT 500 million", "The capital is 500,000,000 tenge."), ("EUR 2.5 billion", "It held €2.5bn."), ("USD 5 million", "It paid USD 5m."), ("250 billion", "Assets were 250 billion lari."),
    ("5% to 10%", "The rate lies between 5 and 10 per cent."), ("5-10%", "The rate is from 5% to 10% a year."), ("USD 5 to 10 million", "It takes 5 million to 10 million US dollars."),
    ("30 days", "It may be appealed within 30 days."), ("0.5%", "The fee is 0,5 % of assets."), ("at least 15%", "The ratio shall be no less than 15%."),
    ("5 billion soms", "5 миллиардов сомов"), ("100 percentage points", "It rose by 100 percentage points."),
])
def test_only_the_way_of_writing_differs(value: str, source: str) -> None:
    assert stands(value, source)


@pytest.mark.parametrize(("value", "source"), [
    ("USD 1,500 per quarter", "A bank may charge up to 1 500 US dollars a year."), ("USD 1,500 per year", "It is USD 1,500 a quarter, and per year USD 9,000."), ("USD 1,500 per quarter", "It is USD 1,500."),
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
    ("Total assets were 250 billion lari.", "Total assets were GEL 250 bn at the end of 2025.", "250 billion lari"), ("On 1 May 2025 the bank had 12 rural branches.", "Twelve rural branches stood in it.", "12 rural branches"),
    ("The fund is 4% of insured deposits.", "It is 4 per cent of insured deposits.", "4% of insured deposits"), ("The fee is USD 1,500 per quarter.", "It is 1,500 US dollars a quarter.", "USD 1,500 per quarter"),
    ("The fund is 4% of insured deposits.", "It is 4 per cent of loans.", None), ("It rose from 200 to 250 billion lari.", "It rose from 200 to 250 billion lari.", None), ("It has 12 banks and 3 firms.", "It has 12 banks and 3 firms.", None),
    ("The fee is USD 1,500 per quarter.", "It is 1,500 US dollars a year.", None), ("It is 250 million lari.", "It is 250 billion lari.", None), ("It grew.", "It grew by 4%.", None), ("Article 12 applies.", "Article 12 applies.", None)])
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


# ── the repairs of the two reviews of 2026-12-30: a wrong figure never stands ────────────────────────────────────────
@pytest.mark.parametrize(("value", "source"), [
    # one mark with three digits behind it, and the two sides use different marks: 1,234 is not 1.234
    ("1,234 million tenge", "assets of 1.234 million tenge"), ("USD 1,250 million", "a fund of USD 1.250 million"), ("4,125%", "the rate is 4.125%"), ("12,345%", "rate 12.345%"),
    ("1.234 million tenge", "assets of 1,234 million tenge"), ("1234 million tenge", "assets of 1.234 million tenge"), ("1.234 million tenge", "assets of 1234 million tenge"),
    ("1,234 million tenge", "Bank: X | Assets, million tenge: 1.234"),
    # a scale the number carries
    ("USD 100", "The fee is USD 100k for each branch."), ("USD 100", "USD 100K"), ("USD 100", "USD 100 lakh"), ("USD 100", "USD 100 crore"), ("USD 100", "USD 100 hundred thousand"), ("EUR 5", "EUR 5 hundred"),
    ("USD 3", "USD 3 zillion"), ("USD 2 million", "The hall is USD 2 m wide"), ("UZS 5 million", "5 ming so'm"),
    # numbers in words, fractions
    ("5 banks", "twenty five banks"), ("20 banks", "twenty-five banks"), ("20 banks", "twenty five banks"), ("2 banks", "1/2 of banks"), ("1 bank", "1/2 of banks"),
    # a bound binds the number it stands with
    ("at least 5%", "at least 3% and 5%"), ("up to 5%", "up to 3% and 5%"), ("at least 15%", "at most 15%, at least 10%"), ("at least 10%", "at least 15%, and 10% for others"),
    ("up to 10%", "10% is due and up to 15% later"),
    # the words that say which one, in the clause of the number
    ("USD 1,000 for small firms", "USD 1,000 for large firms; small firms: USD 100"), ("USD 1,000 for small firms", "Large firms: USD 1,000 | Small firms: USD 100"),
    ("12 licensed banks", "12 banks lost; none licensed"), ("12 banks", "12 non-bank lenders"), ("12 banks", "12 nonbank lenders"),
    ("12 banks", "12 bank branches"), ("12 banks", "12 foreign bank branches"), ("12 banks", "12 applications by banks"), ("12 banks", "12 branches of banks"), ("12 banks", "12 banks' employees"),
    # two figures of two years are no range, and one end of a range is not the figure
    ("8-12%", "8% in 2020 and 12% in 2024"), ("8% to 12%", "12% to 8%"), ("USD 5", "USD 5-10"), ("10 million tenge", "5-10 million tenge"),
    # the period and the thing after "per"
    ("USD 30 per branch", "USD 30 per account"), ("USD 30 per month", "USD 30 per branch"),
    ("4% of insured deposits", "4% of insured loans and deposits"),
    # "AT1" is a name, and its "1" no amount
    ("1 bank", "The AT1 capital of a bank rose."), ("2 banks", "AT2 and AT-2 instruments of banks"),
])
def test_a_wrong_figure_never_stands(value: str, source: str) -> None:
    assert not stands(value, source)


@pytest.mark.parametrize(("value", "source"), [
    ("1,234 million tenge", "assets of 1,234 million tenge"), ("1.234 million tenge", "assets of 1.234 million tenge"), ("1,234 million tenge", "assets of 1234 million tenge"),
    ("1,234 million tenge", "assets of 1 234 million tenge"), ("1234 tonnes", "It carried 1,234 tonnes."),
    # the document itself shows that its point parts thousands
    ("EUR 100,000", "The fund pays 100.000 € for a deposit; in all it holds 1.234.567,89 €."),
    ("USD 100 thousand", "USD 100k"), ("EUR 100,000", "€100k"), ("EUR 1.5 million", "1.5m euros"), ("USD 1.5 million", "USD 1.5M"), ("USD 10 million", "USD 100 lakh"), ("EUR 500", "EUR 5 hundred"),
    ("25 banks", "twenty-five banks"), ("25 banks", "twenty five banks"), ("at least 5%", "at least 5% and 3%"), ("minimum 10.5%", "at least 10.5%"), ("15% minimum", "It is 15% minimum."),
    ("12 banks", "12 commercial banks"), ("12 licensed banks", "12 banks are licensed"), ("30 days", "30 calendar days"), ("8% to 12%", "from 8 to 12 percent"), ("8-12%", "8 % - 12 %"),
    ("USD 1,000 per branch", "USD 1,000 per branch"), ("USD 1,000 per branch", "USD 1,000 for each branch"),
    ("3.1%", "The ratio stood at 3.1% of assets."), ("3 banks", "The count stood at 3 banks."),
])
def test_a_right_figure_still_stands_beside_them(value: str, source: str) -> None:
    assert stands(value, source)


def test_the_sentence_gives_no_figure_whose_mark_differs() -> None:
    folded = t.fold("the fund holds USD 1.250 million")
    assert figures.of_the_sentence("The fund holds USD 1,250 million.", [(folded, 0, len(folded))]) is None
    assert figures.proved_otherwise("The fund holds USD 1,250 million.", [(folded, 0, len(folded))]) == set()


def test_a_cell_with_a_heading_of_its_own_never_takes_a_neighbours() -> None:
    sheet = "Bank: A | Assets, million euros: 5\nBank: B | Branches: 7"
    assert not stands("EUR 7 million", sheet, "Bank: B | Branches: 7") and stands("7 branches", sheet, "Bank: B | Branches: 7")
    row = "Bank: A | Capital, thousand euros: 5 | Share: 3"
    assert not stands("EUR 3 thousand", row) and stands("EUR 5 thousand", row)


def test_a_long_table_costs_no_time() -> None:
    """The review's case: one statement, 80 places of a read of 180,000 characters in rows of 60 cells, took 67 seconds."""
    import time
    row = " | ".join(f"H{n}: {n * 7}" for n in range(60))
    folded = t.fold("\n".join([row] * (180_000 // len(row))))
    last = folded.rfind("\n") + 1
    began = time.perf_counter()
    assert figures.of_the_sentence("It has 999 staff members across country offices.", [(folded, last, len(folded))] * 80) is None
    assert figures.of_the_sentence("It has 413 staff members across country offices.", [(folded, last, len(folded))] * 80) is None
    assert time.perf_counter() - began < 3


# ── what still stood after the repairs: a negation, a doubtful bracket, another country's dollar ─────────────────────
@pytest.mark.parametrize(("value", "source"), [
    ("40 banks", "12 of 40 insurers and banks"), ("40 banks", "40 insurers or banks"),
    # a negation is part of the clause of the figure, on either side
    ("not 4%", "The rate is 4%."), ("4%", "the rate is not 4%"), ("4%", "The rate isn't 4%."), ("4%", "The rate was never 4%."), ("4%", "Ставка не 4%."), ("USD 500", "It is not USD 500."),
    # "(4%)" may be a negative amount of an account or an aside: doubtful
    ("4%", "(4%) growth"), ("-4%", "(4%) growth"),
    # "USD" is never read out of another country's dollar, nor a bare "$" out of one
    ("USD 1,000", "The limit is CAD 1,000."), ("USD 1,000", "The limit is HK$1,000."), ("USD 1,000", "The limit is 1,000 Canadian dollars."), ("USD 1,000", "The limit is S$1,000."),
    ("$1,000", "The limit is CAD 1,000."), ("$500", "HK$500"), ("$5 million", "It paid USD 5m."), ("1,000 dollars", "A$1,000"), ("5 billion som", "KGS 5 billion"),
])
def test_a_negation_a_doubtful_bracket_and_another_dollar_do_not_stand(value: str, source: str) -> None:
    assert not stands(value, source)


@pytest.mark.parametrize(("value", "source"), [
    ("not 4%", "The rate is not 4%."), ("at least 15%", "The ratio shall be no less than 15%."), ("up to 15%", "It shall not exceed 15%."), ("up to USD 500", "not more than USD 500"),
    ("-2.5%", "(2.5)%"), ("50 banks", "50 (fifty) banks"), ("GBP 85,000", "£85,000"), ("85,000 pounds", "GBP 85,000"), ("$1,000", "It is 1,000 dollars."),
    # a bracket that says the number again in words, or holds only its currency, is passed over
    ("KZT 500 million", "500 000 000 (five hundred million) tenge"), ("10%", "10 (ten) per cent"), ("30 days", "30 (thirty) days"), ("KZT 1 trillion", "1 trillion (KZT)"),
    ("EUR 100,000", "100,000 (one hundred thousand) euros"), ("USD 50,000", "USD 50,000 (fifty thousand)"), ("50 basis points", "50 bp"), ("50 basis points", "50bps"),
])
def test_a_right_figure_stands_beside_those(value: str, source: str) -> None:
    assert stands(value, source)


# ── the second look: right figures the repairs had lost, and the wrong ones beside them ─────────────────────────────
@pytest.mark.parametrize(("value", "source"), [
    # the new value of a change is no end of a range
    ("14.25%", "The rate was cut from 14.5% to 14.25%."), ("EUR 100,000", "The amount was raised from EUR 50,000 to EUR 100,000."), ("3.1%", "Inflation fell from 4.2% to 3.1%."),
    # a "not" that forbids to pass the number leaves the number
    ("10%", "No person shall hold more than 10% of the shares."), ("8%", "A bank may not operate with a ratio below 8%."), ("5.0%", "The board did not change the rate and kept it at 5.0%."),
    ("4%", "A fee of 4% is charged without delay."), ("at least 15%", "The ratio is 15% or more."), ("up to 15%", "The share is 15% or less."),
    ("50 basis points", "The rate rose by 0.5 percentage points."), ("0.5 percentage points", "The rate rose by 50 basis points."),
    # an aside of a sentence
    ("15%", "The minimum ratio (15%) applies to every bank."), ("2.5%", "A buffer (2.5%) is held."),
])
def test_a_right_figure_the_repairs_had_lost(value: str, source: str) -> None:
    assert stands(value, source)


@pytest.mark.parametrize(("value", "source"), [
    ("14.5%", "The rate was cut from 14.5% to 14.25%."), ("EUR 50,000", "The amount was raised from EUR 50,000 to EUR 100,000."), ("12%", "The ratio is from 8% to 12%."),
    ("4%", "The rate is not 4%."), ("4%", "The rate was not high and is not 4%."), ("4%", "Net margin (4%) was weak."), ("4%", "Growth: (4%)"), ("4%", "The interest rate (4%)"),
    ("at least 5%", "Banks with 3 or more branches hold 5%"), ("at least 5%", "Holders of 10% or more pay 5%"), ("up to 5%", "Firms with 10 or fewer staff pay 5%"),
    ("at least 15%", "The ratio is 15% or less."), ("up to 15%", "The ratio is 15% or more."), ("0.5%", "The rate rose by 50 basis points."), ("50 basis points", "The rate is 0.5%."), ("5 basis points", "It rose by 0.5 percentage points."),
    ("10 active banks", "10 banks, 7 of them active"),
])
def test_the_wrong_ones_beside_them_still_fall(value: str, source: str) -> None:
    assert not stands(value, source)


def test_a_narrower_table_right_under_a_wider_one_keeps_its_own_headings() -> None:
    folded = t.fold("Bank | Assets, million euros | City\nA | 5 | X\nYear | Branches\n2025 | 7")
    first = folded.rfind("2025")
    assert not figures.stands("EUR 7 million", folded, first, len(folded)) and figures.stands("7 branches", folded, first, len(folded))


def as_source(value: str, source: str) -> str | None:
    folded = t.fold(source)
    return figures.as_the_source(value, folded, 0, len(folded))


@pytest.mark.parametrize(("value", "source", "shown"), [
    ("USD 1,000", "The limit is $1,000.", "$1,000"), ("USD 30 per month", "The fee is $30 monthly.", "$30 per month"), ("USD 1,000", "It is 1,000 dollars.", "1,000 dollars"),
    ("$1,000", "The limit is CAD 1,000.", "CAD 1,000"), ("$500", "It costs HK$500.", "HK$500"), ("$5 million", "It paid USD 5m.", "USD 5m"), ("5 billion som", "It is KGS 5 billion.", "KGS 5 billion"),
    # never from another currency, number, scale or period
    ("USD 1,000", "The limit is CAD 1,000.", None), ("USD 1,000", "The limit is HK$1,000.", None), ("USD 1,000", "The limit is $1,000 million.", None), ("USD 1,000", "The limit is $2,000.", None),
    ("USD 30 per month", "The fee is $30 a year.", None), ("USD 1,000", "The limit is not $1,000.", None), ("USD 1,000", "The limit is EUR 1,000.", None), ("USD 1,000", "The limit is USD 1,000.", None),
    ("USD 1,000", "Paid, $ | Fee\n1,000 | 5", None),
])
def test_the_source_s_own_currency_is_the_figure_and_none_is_guessed(value: str, source: str, shown: str | None) -> None:
    assert as_source(value, source) == shown


def checked(text: str, value: str, document: str) -> tuple[list[str], str]:
    """The rules a statement's figure breaks, and the figure it is left with (findings._figure_rules)."""
    from types import SimpleNamespace

    from ingest.research import findings
    folded = t.fold(document)
    run = SimpleNamespace(folded=folded, flat=t.flat(folded))
    read = SimpleNamespace(quote_places=lambda q: [(run, 0, len(folded))], numbers=lambda d: set(t.numbers(document)))
    s = {"text": text, "quotes": [{"document": 1, "text": document, "translation": None}], "documents": [1], "figure": {"value": value, "date": None, "applies": "now"}}
    return findings._figure_rules(s, read), s["figure"]["value"]


@pytest.mark.parametrize(("text", "value", "document", "want"), [
    # the letters stand, the figure does not
    ("The rate is 4%.", "4%", "The rate is not 4%.", (["field value"], "4%")), ("Growth was 4%.", "4%", "(4%) growth", (["field value"], "4%")),
    ("The limit is USD 100.", "USD 100", "The limit is USD 100 lakh.", (["field value"], "USD 100")), ("The rate is 12%.", "12%", "The rate is 8% to 12%.", (["field value"], "12%")),
    # the source's form is shown
    ("The limit is USD 1,000.", "USD 1,000", "The limit is $1,000.", ([], "$1,000")), ("The limit is $500.", "$500", "The limit is HK$500.", ([], "HK$500")),
    ("The limit is USD 1,000.", "about a thousand", "The limit is $1,000.", ([], "$1,000")),
    ("The limit is USD 1,000.", "USD 1,000", "The limit is CAD 1,000.", (["field value"], "USD 1,000")),
    # and what stood before stands
    ("The rate is 4%.", "4%", "The rate is 4%.", ([], "4%")), ("The limit is USD 1,000.", "USD 1,000", "The limit is USD 1,000.", ([], "USD 1,000")),
])
def test_the_letters_alone_do_not_carry_a_figure_through_the_check(text: str, value: str, document: str, want: tuple[list[str], str]) -> None:
    assert checked(text, value, document) == want
