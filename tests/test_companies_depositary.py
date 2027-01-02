"""SPEC-0028 REQ-2863, AC-2860: one security is not always one share. The number of ordinary shares in one depositary share is read from the filing with its
quote and place, never assumed, and the market value, the multiples and the currency follow it. The expected amounts are worked out by hand in the table."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Any

import pytest

from ingest.companies import depositary, filed, foreign, job, measures, peers, sec
from ingest.companies.figures import Document, Figure, Figures
from ingest.companies.measures import Close, PriceOf
from tests.companies_foreign_made_up import ADS, COVERS, NUMBER, collected, cover, data_file, page, put, words, year_facts
from tests.companies_foreign_made_up import shares as count_of_shares
from tests.companies_made_up import REGISTRY
from tests.companies_stand_ins import NAMES, Memory, Sec

D, day = Decimal, dt.date.fromisoformat
CLOSE = day("2026-12-31")


def read(ticker: str) -> tuple[depositary.Security, depositary.Count]:
    name, facts, text = COVERS[ticker]
    own, said = filed.read(data_file(facts), 11, ()), depositary.read_text(text, name)
    return depositary.security_of(own, said, ticker), depositary.count_of(own, said)


# By hand: market value = price × (shares ÷ shares in one); price to earnings = market value ÷ (net income × rate). Net income as printed in the reports of
# 2026, in millions; the prices and rates are invented round numbers.
HAND = [  # ticker, in one, quote, shares, price, currency, rate, net income, market value, price to earnings
    ("TM", "10", "representing ten shares", 13033931974, "200", "JPY", "0.0064", 3848098, "260678639480", "10.5847"),
    ("TSM", "5", "each ADS represents five (5) common shares", 25932524521, "300", "TWD", "0.032", 1697604, "1555951471260", "28.6424"),
    ("BABA", "8", "each representing eight Ordinary Shares", 18580374278, "150", "CNY", "0.14", 103592, "348382017712.5", "24.0216"),
    ("NVO", "1", "each representing one B Share", 4444000000, "60", "DKK", "0.157", 102434, "266640000000", "16.5799"),
    ("SAP", "1", "each Representing one Ordinary Share", 1167559048, "250", "EUR", "1.17", 7161, "291889762000", "34.8385"),
    ("HSBC", "5", "each representing 5 Ordinary Shares", 17139885525, "80", "USD", "1", 20000, "274238168400", "13.7119"),  # the net income of the two banks is a round number: no figure of a bank is read yet
    ("SAN", "1", "each representing the right to receive one Share", 14678242211, "11", "EUR", "1.17", 14000, "161460664321", "9.8572"),
]


@pytest.mark.parametrize("ticker, one, quote, shares, price, currency, rate, income, worth, multiple", HAND, ids=[row[0] for row in HAND])
def test_the_ratio_is_read_with_its_quote_and_the_market_value_and_a_multiple_equal_the_hand_worked(
        ticker: str, one: str, quote: str, shares: int, price: str, currency: str, rate: str, income: int, worth: str, multiple: str) -> None:
    security, count = read(ticker)
    assert security.shares == D(one) and quote in security.quote and security.depositary and security.place in (depositary.ON_COVER, depositary.IN_TEXT)
    assert count.value == shares and count.day is not None
    about = company(D(income) * 10**6, count.value, currency, PriceOf(security.shares, currency, D(rate), CLOSE, True), D(price))
    value, result = (measures.calculate(REGISTRY, about, name, about.figures.years[-1]) for name in ("market_value", "price_to_earnings"))
    assert (value.value, value.currency) == (D(worth), "USD")
    assert result.value is not None and round(result.value, 4) == D(multiple) and result.currency == ""
    assert f"1 ADS = {one} share{'' if one == '1' else 's'}" in value.notes
    assert any(f"{rate} US dollars for 1 {currency}, the stored rate of 2026-12-31" in note for note in value.notes)


def company(income: Decimal, shares: Decimal, currency: str, price_of: PriceOf, price: Decimal = D(20)) -> measures.Company:
    of = Document("a", "annual", day("2026-03-01"), "https://invented.example/a")
    rows = [Figure("net_income", income, day("2025-12-31"), of, "X", day("2025-01-01")), Figure("revenue", income * 10, day("2025-12-31"), of, "Y", day("2025-01-01")),
            Figure("total_assets", income * 20, day("2025-12-31"), of, "Z"), Figure("shares_outstanding", shares, day("2025-12-31"), of, "C")]
    return measures.Company("ordinary", Figures(rows), Close(CLOSE, price), {}, price_of)


@pytest.mark.parametrize("one, worth", [("1", "2000"), ("5", "400"), ("8", "250"), ("10", "200"), ("0.5", "4000")])
def test_an_invented_company_with_one_five_eight_ten_and_half_a_share(one: str, worth: str) -> None:
    about = company(D(100), D(100), "EUR", PriceOf(D(one), "EUR", D("1.25"), CLOSE, True))  # 100 shares at 20 dollars a security
    assert measures.calculate(REGISTRY, about, "market_value", about.figures.years[-1]).value == D(worth)
    assert measures.calculate(REGISTRY, about, "price_to_earnings", about.figures.years[-1]).value == D(worth) / 125


@pytest.mark.parametrize("sentence, shares", [
    ("Each ADS represents one-half of one ordinary share.", "0.5"), ("Two ADSs represent one ordinary share.", "0.5"), ("Each American depositary share represents 0.5 ordinary shares.", "0.5"),
    ("Each ADS represents 1/5 of an ordinary share.", "0.2"), ("each ADR equal to twenty ordinary shares", "20"), ("Every American Depositary Receipt represents 25 shares.", "25")])
def test_the_number_is_read_in_words_digits_and_fractions(sentence: str, shares: str) -> None:
    assert {one.shares for one in depositary.read_text(page(sentence), "Invented").said} == {D(shares)}


@pytest.mark.parametrize("sentence", [
    "Shareholders representing 5 percent of our ADSs may call a meeting.", "There were 10 common shares, represented by 2 ADSs.", "Each CDI represents one share.",
    "Each ordinary share represents one vote.", "ADSs are deposited. Each unit represents five shares.", "Holders of ADSs representing 1% of the shares"])
def test_other_sentences_give_no_number(sentence: str) -> None:
    assert depositary.read_text(page(sentence), "Invented").said == ()


def security(facts: list[Any], *sentences: str, **more: Any) -> depositary.Security:
    return depositary.security_of(filed.read(data_file(facts), 11, ()), depositary.read_text(page(*sentences, **more), "Invented Works"), "INV")


def test_without_a_number_there_is_none_and_the_sentence_says_so() -> None:
    found = security(cover(ADS))
    assert (found.shares, found.depositary) == (None, True) and found.line == f"{depositary.NOT_FOUND}."
    # an ordinary share on the cover proves nothing where the text speaks of depositary shares: TSMC's cover
    assert security(cover("Common Shares"), "Our ADSs are listed in New York.").shares is None
    assert depositary.security_of(filed.read(data_file(cover("Common Shares")), 11, ()), None, "INV").why == depositary.NO_TEXT
    assert security(cover(ticker="OTHER")).why == depositary.NOT_LISTED


def test_two_places_that_disagree_give_none_and_another_companys_sentence_does_not_count() -> None:
    both = security(cover(), "Each of our ADSs represents ten ordinary shares.")
    assert both.shares is None and depositary.TWO_PLACES in both.why and "five" in both.why and "ten" in both.why
    assert security(cover(), "The ADSs of Elsewhere (each ADS represents ten shares) were sold.").shares == 5


def test_two_filings_that_disagree_give_none() -> None:
    newest = security(cover())
    assert depositary.across(newest, D(5)) == newest == depositary.across(newest, None)
    found = depositary.across(newest, D(10))
    assert found.shares is None and found.line == f"{depositary.TWO_FILINGS}: 5 in the newest, 10 in the one before."


def test_a_listed_ordinary_share_is_read_as_one_and_not_as_a_depositary_share() -> None:
    found, count = read("CNI")
    assert (found.shares, found.depositary, found.quote, found.place) == (1, False, "Common shares", depositary.ON_COVER)
    assert found.line == "The price is of one ordinary share."
    assert count.value is None and count.why == depositary.NO_COUNT  # its 40-F holds no statements: the count beside it decides
    own = filed.read(data_file(COVERS["CNI"][1]), 11, ())
    assert depositary.count_of(own, None, {"us-gaap:CommonStockSharesOutstanding": {day("2025-12-31"): D(613300000)}}).value == 614433951


def test_the_cover_count_is_used_only_within_a_tenth_of_the_statements() -> None:
    def count(on_cover: str, stated: str) -> depositary.Count:
        facts = [count_of_shares("dei:EntityCommonStockSharesOutstanding", on_cover), count_of_shares("ifrs-full:NumberOfSharesOutstanding", stated)]
        return depositary.count_of(filed.read(data_file(facts), 11, ()), None)

    assert (count("110", "100").value, count("110", "100").notes) == (110, ())
    other = count("111", "100")
    assert other.value == 100 and "does not agree with the statements" in other.notes[0]


# ── through the job ────────────────────────────────────────────────────────────────────────────────────────────────
class World:
    def __init__(self, facts: list[Any], *sentences: str, rate: bool = True, **more: Any) -> None:
        self.db, self.sec = Memory(), Sec()
        put(self.sec, data=data_file([*facts, *year_facts()]), text=page(*sentences), facts=collected(facts[-2:]), **more)
        self.db.closes["INV"] = Close(day("2026-12-28"), D(20))
        if rate:
            self.db.rates["EUR"] = (D("1.25"), day("2026-12-28"))
        self.db.ask("INV")

    def run(self, refresh: bool = False) -> None:
        assert job.Job(self.db, self.sec.reader(peers.REPORT), REGISTRY, NAMES, now=lambda: dt.datetime(2026, 12, 29, 12, tzinfo=dt.UTC)).run(refresh) == 0, self.db.ends()

    def result(self, name: str) -> dict[str, Any]:
        return [row for row in self.db.tables["measures"] if row["measure_id"] == name and row["basis"] == job.FISCAL_YEAR and row["fiscal_year"] == 2025][-1]


def test_the_job_stores_the_ratio_and_values_the_security_in_the_currency_of_its_price() -> None:
    world = World(cover())
    world.run()
    [row] = world.db.tables["foreign_reports"]
    assert (row["shares_in_one"], row["line"], row["shares"], row["shares_day"], row["figures_read"]) == (5, "1 ADS = 5 shares", 100000000, day("2025-12-31"), True)
    worth, profit = world.result("market_value"), world.result("operating_income_shown")
    assert (worth["value"], worth["currency"], worth["close_price"]) == (400000000, "USD", 20)  # 20 × 100 million ÷ 5
    assert (profit["value"], profit["currency"]) == (200000000, "EUR")
    assert world.result("price_to_earnings")["value"] == D(400) / D("162.5") or round(world.result("price_to_earnings")["value"], 10) == round(D(400) / D("162.5"), 10)
    world.run(refresh=True)
    assert len(world.db.tables["foreign_reports"]) == 1  # nothing new, no new row


@pytest.mark.parametrize("facts, sentences, rate, reason, words_", [
    (cover(ADS), (), True, measures.NOT_REPORTED, depositary.NOT_FOUND), (cover(), ("Each of our ADSs represents ten ordinary shares.",), True, measures.NOT_REPORTED, depositary.TWO_PLACES),
    (cover(), (), False, measures.NO_PRICE, "no exchange rate of EUR to the US dollar is stored for 2026-12-28")])
def test_without_the_ratio_or_the_rate_nothing_is_made_with_the_price_and_its_own_figures_stay(facts: list[Any], sentences: tuple[str, ...], rate: bool, reason: str, words_: str) -> None:
    world = World(facts, *sentences, rate=rate)
    world.run()
    for name in ("market_value", "price_to_earnings", "ev_to_revenue", "enterprise_value", "free_cash_flow_yield"):
        row = world.result(name)
        assert row["value"] is None and (name == "free_cash_flow_yield" or (row["reason"], words_ in row["detail"]) == (reason, True)), name
    assert world.result("revenue_shown")["value"] == 1000000000 and world.result("revenue_shown")["currency"] == "EUR"


def test_a_newer_report_with_another_ratio_gives_none() -> None:
    world = World(cover())
    world.run()
    [stored] = world.db.tables["companies"]
    newer = "0000000011-26-000077"
    put(world.sec, data=data_file([*cover(f"{ADS}, each representing ten ordinary shares"), *year_facts()]), text=page(), facts=collected(cover()[-2:]), number=newer, filed="2026-06-01")
    world.run(refresh=True)
    row = world.db.foreign(stored["id"])[0]
    assert row["report_id"] == newer != NUMBER and row["shares_in_one"] is None and depositary.TWO_FILINGS in row["line"]
    assert world.result("market_value")["value"] is None


def test_before_the_table_is_there_the_company_is_read_all_the_same() -> None:
    world = World(cover())
    world.db.with_foreign = False
    world.run()
    assert world.db.tables["foreign_reports"] == [] and world.result("market_value")["value"] == 400000000


def test_the_hidden_head_and_a_damaged_page_say_nothing() -> None:
    assert depositary.read_text(page(), "Invented") == depositary.Text()
    with pytest.raises(sec.NotRead):
        depositary.read_text(b"x" * (5 * filed.PIECE), "Invented")
    assert foreign.newest({}) is None and words("TradingSymbol", "INV")[1] == "INV"
