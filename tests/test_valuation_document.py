"""PLAN-0018 T4, the piece between the stored figures and the valuation on the page (SPEC-0027 REQ-2703, REQ-2706, REQ-2707,
REQ-2714; ADR-0120): the document of a company's inputs, the day's market put into it, and the one function the calculation
beside the site calls. Every company here is INVENTED, except the cuts of the SEC's real answers of tests/test_valuation_stored.py,
whose close is invented too."""

from __future__ import annotations

import dataclasses
import datetime as dt
import json
import socket
from decimal import Decimal as D
from decimal import InvalidOperation, Overflow, localcontext
from typing import Any

import pytest

from ingest.companies import audit
from ingest.companies import measures as M
from ingest.companies.figures import Figures, Gap
from ingest.valuation import to_plain, value_of_document
from ingest.valuation_inputs import document, rules, stored
from ingest.valuation_inputs.document import NotADocument, answer, from_document, to_document, with_market, without_market
from ingest.valuation_inputs.rules import Stored, Year
from tests import companies_made_up as made_up
from tests import test_companies_real as three
from tests import test_companies_seven as seven
from tests import test_valuation_rules as invented

TODAY = dt.date(2026, 12, 30)
TEN = ("MSFT", "WMT", "BA", "AAPL", "GOOGL", "AMZN", "META", "NVDA", "TSLA", "PG")


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


def cases() -> list[Stored]:
    """Every invented company the tests of the rules have: the plain one, the one like Boeing, and each change of a warning's test."""
    lists = [mark.args[1] for test in (invented.test_each_warning_stands_with_its_number_and_only_when_its_condition_holds,
                                       invented.test_at_its_limit_a_warning_is_not_yet_given) for mark in test.pytestmark]
    return [invented.company(), invented.boeing_like(), invented.company(financial=True),
            *(invented.company(**row[1]) for rows in lists for row in rows)]


FULL_YEAR = Year(2025, dt.date(2025, 12, 31), D("1610.51"), D("322.102"), D("-9672"), D("0"), D("805.255"), D("36348"), D("12000.5"), D("2900"), D("19.39626598527125242566321549531742"))
FULL = Stored(
    ticker="MADE", years=(Year(2024, dt.date(2024, 12, 31)), FULL_YEAR), financial=True, playbooks=("software", "retail"), filing="10-K filed 2026-02-01, 0000000000-26-000001",
    tax_reason="US statutory tax rate of 21% used, because a named one-off moves the year's rate", interest_expense=D("20"), borrowings=D("500"), borrowings_opening=D("480"),
    cash_and_investments=D("200"), market_value=D("98765.4321"), long_term_investments_note="a stand-in", equity_method_income_inside=D("0"), pension_deficit=D("10"),
    pension_deficit_note="another stand-in", pension_surplus=D("6205"), pension_deficit_current=D("1"), preferred_shares=D("3"), preferred_missing=True,
    preferred_source="typed from print", minority_interests=D("50"), operating_lease_liabilities=D("77"), net_income=D("-200"), cover_shares=D("100"),
    cover_day=dt.date(2026, 1, 20), cover_refused=True, diluted_average=D("102"), basic_average=D("1E+2"), newest_cover=D("101"), newest_cover_day=dt.date(2026, 4, 20),
    price=D("20"), price_day=dt.date(2026, 2, 27), risk_free=D("4.96"), risk_free_day=dt.date(2026, 2, 27),
    failed_checks=(("the balance sheet adds up", dt.date(2023, 12, 31)), ("the cash flows add up", dt.date(2025, 12, 31))), today=dt.date(2026, 3, 2),
    counts=((dt.date(2026, 1, 20), D("100")), (dt.date(2026, 4, 20), D("101.000001"))), counts_refused=(dt.date(2026, 7, 20),))
EMPTY = Stored("MADE", (Year(2025, dt.date(2025, 12, 31)),))


def test_the_two_made_for_this_test_fill_every_field_and_leave_every_optional_one_empty() -> None:
    for kind, full, empty in ((Stored, FULL, EMPTY), (Year, FULL_YEAR, EMPTY.years[0])):
        for field in dataclasses.fields(kind):
            assert not any(getattr(full, field.name) is empty_one for empty_one in (None, False)) and getattr(full, field.name) not in ("", ()), field.name
            assert field.default is dataclasses.MISSING or getattr(empty, field.name) == field.default, field.name


@pytest.mark.parametrize("one", [*cases(), FULL, EMPTY, Stored("BANK", (), financial=True)])
def test_a_company_goes_into_a_document_and_comes_back_equal_in_every_field_but_the_days_market(one: Stored) -> None:
    plain = to_document(one)
    assert json.loads(json.dumps(plain)) == plain  # plain JSON, and nothing a float could change
    back = from_document(json.loads(json.dumps(plain)))
    for field in dataclasses.fields(Stored):
        want = None if field.name in document.MARKET else getattr(one, field.name)
        assert getattr(back, field.name) == want and type(getattr(back, field.name)) is type(want), field.name
    assert back == without_market(one) and to_document(back) == plain


def test_there_are_at_least_ten_invented_cases() -> None:
    assert len(cases()) >= 10


def test_the_document_holds_no_price_no_rate_no_day_of_today_and_no_market_value() -> None:
    plain = to_document(FULL)
    assert plain["shape"] == 1 and not set(document.MARKET) & set(plain)
    assert set(plain) == {"shape", *(field.name for field in dataclasses.fields(Stored))} - set(document.MARKET)
    assert "98765.4321" not in json.dumps(plain)  # the market value of FULL
    assert plain["years"][1]["tax_rate_used"] == "19.39626598527125242566321549531742" and plain["basic_average"] == "1E+2"
    assert plain["counts"] == [{"day": "2026-01-20", "shares": "100"}, {"day": "2026-04-20", "shares": "101.000001"}]
    assert plain["failed_checks"][0] == {"check": "the balance sheet adds up", "end": "2023-12-31"}


def changed(**change: Any) -> dict[str, Any]:
    return {**to_document(FULL), **change}


def year_changed(**change: Any) -> dict[str, Any]:
    plain = to_document(FULL)
    return {**plain, "years": [plain["years"][0], {**plain["years"][1], **change}]}


@pytest.mark.parametrize(("plain", "says"), [
    (changed(colour="blue"), "The document of the inputs holds 'colour', which is not part of it."),
    (changed(price="20"), "The document of the inputs holds 'price', which is not part of it."),
    ({key: value for key, value in to_document(FULL).items() if key != "borrowings"}, "The document of the inputs has no borrowings."),
    ({key: value for key, value in to_document(FULL).items() if key != "shape"}, "The document of the inputs does not say which shape it has."),
    (changed(shape=2), "The document of the inputs is of shape 2; this code reads shape 1 only."),
    (changed(shape="1"), "The document of the inputs is of shape '1'; this code reads shape 1 only."),
    (changed(shape=True), "The document of the inputs is of shape True; this code reads shape 1 only."),
    (changed(borrowings=500), "borrowings is not a number written as text."),
    (changed(borrowings=500.5), "borrowings is not a number written as text."),
    (changed(borrowings="NaN"), "borrowings is not a number written as text."),
    (changed(borrowings="1,000"), "borrowings is not a number written as text."),
    (changed(financial=0), "financial is not yes or no."),
    (changed(ticker=None), "ticker is not text."),
    (changed(cover_day="Jan 20, 2026"), "cover_day is not a day written as year-month-day."),
    (changed(cover_day="2026-02-30"), "cover_day is not a day written as year-month-day."),
    (changed(playbooks="software"), "playbooks is not a list."),
    (changed(playbooks=["software", 2]), "playbooks, row 2 is not text."),
    (changed(counts=[{"day": "2026-01-20"}]), "counts, row 1 has no shares."),
    (changed(failed_checks=[{"check": "x", "end": "2025-12-31", "more": 1}]), "failed_checks, row 1 holds 'more', which is not part of it."),
    (year_changed(fiscal_year=True), "years, row 2, fiscal_year is not a whole number."),
    (year_changed(end=None), "years, row 2, end is not a day written as year-month-day."),
    (year_changed(ebitda="5"), "years, row 2 holds 'ebitda', which is not part of it."),
    ([], "The document of the inputs does not say which shape it has."),
])
def test_a_document_of_another_shape_is_refused_in_one_sentence_and_nothing_is_guessed(plain: Any, says: str) -> None:
    with pytest.raises(NotADocument) as refused:
        from_document(plain)
    assert str(refused.value) == says


def test_what_cannot_be_written_exactly_is_not_written() -> None:
    for wrong in (dataclasses.replace(FULL, borrowings=D("NaN")), dataclasses.replace(FULL, borrowings=500.5), dataclasses.replace(FULL, cover_day="2026-01-20")):
        with pytest.raises(NotADocument):
            to_document(wrong)


def test_one_document_has_one_fingerprint_whatever_the_order_of_its_keys() -> None:
    plain = to_document(FULL)
    assert document.fingerprint(plain) == document.fingerprint(dict(reversed(plain.items()))) != document.fingerprint(changed(borrowings="501"))
    assert len(document.fingerprint(plain)) == 64


# ── the day's market put in: exactly what `from_company` gives with the same close and rate ─────────────────────────────────────
def invented_company(refused: str | None = None) -> tuple[list[Any], list[Gap]]:
    """The invented five years, with a count on the cover of the annual report (Jan 20, 2026), one on a quarterly report after it
    (Apr 20, 2026) and one before the balance sheet (Oct 20, 2025)."""
    annual, quarter, before = made_up.document("annual-2025", "2026-02-01"), made_up.document("quarter-2026", "2026-05-01", "quarterly"), made_up.document("quarter-2025", "2025-11-01", "quarterly")
    found = made_up.five_years({"weighted_shares_diluted": 102, "weighted_shares_basic": 100})
    for of, day, count in ((annual, "2026-01-20", 100), (quarter, "2026-04-20", "97.5"), (before, "2025-10-20", 103)):
        found += made_up.figures(of, day, day, {"shares_outstanding": count})
    gaps = [Gap("shares_outstanding", None, made_up.day(refused), quarter, ("a class",))] if refused else []
    return found, gaps


CLOSES = [None, (dt.date(2026, 12, 29), D("483.1234")), (dt.date(2026, 3, 2), D("20")),  # the second is older than the newest cover count
          (dt.date(2026, 1, 10), D("20")), (dt.date(2025, 11, 28), D("20")), (dt.date(2025, 10, 1), D("20"))]  # before any count of the new year; before the balance sheet


def same_as_stage_one(figures: Figures, ticker: str, close: tuple[dt.date, D] | None, today: dt.date | None, kind: str = "ordinary") -> Stored:
    failed = audit.failed(audit.run(figures, three.REGISTRY.lines))
    rate = (D("5.07"), dt.date(2026, 12, 29)) if close else (None, None)
    direct = stored.from_company(three.REGISTRY, M.Company(kind, figures, M.Close(*close) if close else None, failed), ticker, ("software",), *rate, today)
    bare = stored.from_company(three.REGISTRY, M.Company(kind, figures, None, failed), ticker, ("software",), None, None, None)
    plain = json.loads(json.dumps(to_document(bare)))
    again = with_market(from_document(plain), close and close[1], close and close[0], *rate, today)
    for field in dataclasses.fields(Stored):
        assert getattr(again, field.name) == getattr(direct, field.name), (ticker, close, field.name)
    assert again == direct
    return direct


@pytest.mark.parametrize("close", CLOSES)
@pytest.mark.parametrize("refused", [None, "2026-02-20", "2026-06-20", "2025-09-20"])
@pytest.mark.parametrize("today", [TODAY, None, dt.date(2026, 2, 1)])
def test_the_market_put_into_a_document_is_what_stage_one_gives_with_the_same_close(close: tuple[dt.date, D] | None, refused: str | None, today: dt.date | None) -> None:
    found, gaps = invented_company(refused)
    same_as_stage_one(Figures(found, gaps), "MADE", close, today)


def test_the_cases_of_the_market_are_all_met_by_the_invented_company() -> None:
    found, _ = invented_company()
    newest = same_as_stage_one(Figures(found), "MADE", CLOSES[1], TODAY)
    assert (newest.market_value, newest.newest_cover, newest.newest_cover_day) == (D("97.5") * D("483.1234"), D("97.5"), dt.date(2026, 4, 20))
    older = same_as_stage_one(Figures(found), "MADE", CLOSES[2], TODAY)  # the close is older than the newest cover count: the count of its own day
    assert (older.market_value, older.newest_cover, older.newest_cover_day) == (D(2000), D(100), dt.date(2026, 1, 20))
    assert same_as_stage_one(Figures(found), "MADE", CLOSES[3], TODAY).market_value is None  # the last count up to the close is older than the balance sheet
    assert same_as_stage_one(Figures(found), "MADE", CLOSES[5], TODAY).market_value is None  # the close itself is
    none = same_as_stage_one(Figures(found), "MADE", None, dt.date(2026, 2, 1))  # without a close the newest count is the one up to today
    assert (none.market_value, none.price, none.newest_cover_day) == (None, None, dt.date(2026, 1, 20))
    found, gaps = invented_company("2026-06-20")  # a newer count was given and not taken: an older one does not stand in its place
    assert same_as_stage_one(Figures(found, gaps), "MADE", CLOSES[1], TODAY).market_value is None
    assert same_as_stage_one(Figures(found, gaps), "MADE", CLOSES[2], TODAY).market_value == D(2000)


def test_a_financial_company_says_financial_and_nothing_else() -> None:
    found, _ = invented_company()
    bank = same_as_stage_one(Figures(found), "BANK", CLOSES[1], TODAY, kind="financial")
    assert bank == Stored("BANK", (), financial=True, playbooks=("software",), today=TODAY)
    plain = to_document(Stored("BANK", (), financial=True))
    assert {key: value for key, value in plain.items() if value not in (None, "", [], False)} == {"shape": 1, "ticker": "BANK", "financial": True}


@pytest.mark.parametrize("ticker", TEN)
def test_the_real_ten_come_out_of_a_document_as_stage_one_gives_them(ticker: str) -> None:
    figures = (three if ticker in ("MSFT", "WMT", "BA") else seven).real(ticker)
    for close in (None, (dt.date(2026, 12, 29), D("100")), (dt.date(2026, 2, 2), D("100")), (dt.date(2025, 3, 3), D("100"))):
        same_as_stage_one(figures, ticker, close, TODAY)


def test_a_close_without_its_day_is_refused() -> None:
    with pytest.raises(NotADocument):
        with_market(EMPTY, D(20), None)


# ── the one function of the service ───────────────────────────────────────────────────────────────────────────────────────────
MARKET = {"close": "20", "close_day": "2026-02-27", "risk_free": "4.96", "risk_free_day": "2026-02-27", "today": "2026-03-02"}


def held_company(**changes: Any) -> Stored:
    """The invented company of the rules' tests, with the counts its market value of 2,000 is made from."""
    return invented.company(counts=((dt.date(2026, 1, 20), D(100)),), **changes)


def asked(one: Stored | None = None, **more: Any) -> dict[str, Any]:
    return answer({"document": to_document(one or held_company()), "market": MARKET, **more}, invented.CONFIRMED)


def test_the_answer_is_the_engines_own_for_the_rules_inputs_of_the_same_company() -> None:
    found = rules.inputs(held_company(), invented.CONFIRMED)
    assert with_market(from_document(to_document(held_company())), D(20), dt.date(2026, 2, 27), D("4.96"), dt.date(2026, 2, 27), dt.date(2026, 3, 2)) == held_company()
    direct = to_plain(value_of_document(to_plain(found.request())))
    got = asked()
    assert got["answer"]["price"] == direct["price"] and got["answer"]["refusals"] == [] and list(got["answer"]["cases"]) == ["bear", "base", "bull"]
    for case, theirs in direct["cases"].items():
        ours = got["answer"]["cases"][case]
        assert {key: ours[key] for key in ours if key != "warnings"} == {key: theirs[key] for key in theirs if key != "warnings"}, case
    assert got["answer"]["cases"]["base"]["per_share_price_day"]["text"]
    assert got["kind"] == {"name": "steady", "recommended": rules.DCF, "sentence": found.kind.sentence, "reasons": list(found.kind.reasons), "warned": False}
    assert got["missing"] == list(found.missing) and got["price_day"] == "Feb 27, 2026" and got["growth_cut"] is False
    assert [(one["id"], one["case"], one["value"], one["why"]) for one in got["suggestions"]] == [(s.id, s.case, str(s.value), s.why) for s in found.suggestions]
    assert [(one["id"], one["case"], one["why"]) for one in got["reasons"]] == [(r.id, r.case, r.why) for r in found.reasons] and got["reasons"]
    assert json.loads(json.dumps(got)) == got


def test_the_owners_own_values_and_the_engines_settings_go_through() -> None:
    plain, mine = asked(), asked(values={"base": {"growth": "12"}, "shared": {"wacc_direct": "9"}}, settings={"searches": False})
    assert mine["answer"]["cases"]["base"]["inputs"]["growth"]["origin"] == "mine" and plain["answer"]["cases"]["base"]["inputs"]["growth"]["origin"] == "suggestion"
    assert mine["answer"]["cases"]["base"]["per_share_price_day"] != plain["answer"]["cases"]["base"]["per_share_price_day"]
    assert mine["suggestions"] == plain["suggestions"]  # what the rules suggest does not move with the owner's values
    wrong = asked(values={"base": {"colour": "12"}})
    assert wrong["answer"]["cases"]["base"]["per_share_price_day"] is None and "colour is not an input." in [one["sentence"] for one in wrong["answer"]["refusals"]]


def test_the_rules_warnings_stand_in_the_answers_notes_and_one_matter_is_said_once() -> None:
    loss = held_company(years=invented.years(invented.STEADY, ["20", "20", "20", "20", "20", "-1"]), pension_deficit=None)
    found, got = rules.inputs(loss, invented.CONFIRMED), asked(loss)
    notes, theirs = got["answer"]["notes"], got["answer"]["warnings"]
    assert found.warned("margin_below_zero") and found.warned("pension_not_counted") and found.warned("investments_not_counted")
    margin = [line for line in [*(n["text"] for n in notes), *(w["sentence"] for w in theirs)] if line.startswith("The operating margin of year 0")]
    assert len(margin) == 1 and [w["id"] for w in theirs if w["sentence"] in margin] == ["margin_year_0"]
    for id_, words in (("long_term_investments", "long-term investments are not counted"), ("pension_deficit", "pension and other retirement deficits are not taken off")):
        said = [line for line in [*(n["text"] for n in notes), *(w["sentence"] for w in theirs)] if words in line]
        assert len(said) == 1 and [n["id"] for n in notes if n["text"] in said] == [id_]
    kept = {n["text"] for n in notes}
    assert all(w.sentence in kept for w in found.warnings if w.id not in ("margin_below_zero",)) and len(notes) == len(kept)
    no_price = answer({"document": to_document(held_company()), "market": {**MARKET, "close": None, "close_day": None}}, invented.CONFIRMED)
    lines = [*(n["text"] for n in no_price["answer"]["notes"]), *(w["sentence"] for w in no_price["answer"]["warnings"])]
    assert len([line for line in lines if line.startswith("no stored price")]) == 1 and no_price["price_day"] is None


def test_a_note_about_one_input_carries_that_inputs_id_so_that_the_page_shows_it_under_its_row() -> None:
    two = asked(held_company(playbooks=("retail", "software"), pension_deficit=None))
    by_id = {note["id"]: note["text"] for note in two["answer"]["notes"]}
    assert by_id["beta_unlevered"].startswith("The company has two playbooks (retail and software): the beta is that of the group of the first")
    assert by_id["pension_deficit"].startswith("pension and other retirement deficits are not taken off")
    assert by_id["long_term_investments"].startswith("long-term investments are not counted")
    assert not {"two_playbooks", "pension_not_counted", "investments_not_counted"} & set(by_id)
    assert {"beta_unlevered", "pension_deficit", "long_term_investments"} <= set(two["answer"]["cases"]["base"]["inputs"])


def test_a_financial_company_is_refused_in_the_engines_words() -> None:
    got = asked(Stored("BANK", (), financial=True))
    assert got["kind"]["name"] == "financial" and got["kind"]["recommended"] is None and got["answer"]["cases"] == {}
    assert "comes with the banks' method" in got["answer"]["refusals"][0]["sentence"] and got["suggestions"] == []


@pytest.mark.parametrize(("plain", "says"), [
    ("text", "The request is not a set of named values."),
    ({"document": to_document(EMPTY)}, "The request has no market."),
    ({"market": MARKET}, "The request has no document."),
    ({"document": to_document(EMPTY), "market": MARKET, "company": "MADE"}, "The request holds 'company', which is not part of it."),
    ({"document": {**to_document(EMPTY), "shape": 7}, "market": MARKET}, "The document of the inputs is of shape 7; this code reads shape 1 only."),
    ({"document": to_document(EMPTY), "market": {**MARKET, "close": 20}}, "The market, close is not a number written as text."),
    ({"document": to_document(EMPTY), "market": {**MARKET, "close_day": None}}, "The market: close and close_day come together."),
    ({"document": to_document(EMPTY), "market": {key: value for key, value in MARKET.items() if key != "today"}}, "The market has no today."),
    ({"document": to_document(EMPTY), "market": {**MARKET, "yield": "5"}}, "The market holds 'yield', which is not part of it."),
])
def test_what_cannot_be_read_is_refused_in_words_in_the_shape_of_an_answer(plain: Any, says: str) -> None:
    got = answer(plain, invented.CONFIRMED)
    assert got["answer"]["refusals"] == [{"id": "request", "case": "all three", "sentence": says}] and got["answer"]["cases"] == {}
    assert got["kind"]["sentence"] == says and set(got) == set(asked()) and set(got["answer"]) == set(asked()["answer"])


def test_the_growth_cut_by_the_limit_names_its_case() -> None:
    fast = held_company(years=invented.years(["100", "150", "260", "400", "640", "1100", "2000"]))
    found, got = rules.inputs(fast, invented.CONFIRMED), asked(fast)
    far = next(one for one in found.far_outside if one.driver == "growth")
    assert far.cut_by_limit and far.cut_cases and set(far.cut_cases) <= {"bear", "bull"}
    assert got["growth_cut"] is True and got["growth_cut_cases"] == list(far.cut_cases) and got["far_outside"][0]["cut_cases"] == list(far.cut_cases)


# ── the points of the two reviews of 2026-12-30 ───────────────────────────────────────────────────────────────────────────────
BALANCE = dt.date(2025, 12, 31)  # the balance-sheet day of the invented company


def edge_company(*counts: tuple[str, Any], refused: str | None = None) -> Figures:
    """The invented five years with the counts given, each in a report of its own, and a count that was not taken."""
    found = made_up.five_years({"weighted_shares_diluted": 102, "weighted_shares_basic": 100})
    for at, (day, count) in enumerate(counts):
        found += made_up.figures(made_up.document(f"count-{at}", "2026-05-01", "quarterly"), day, day, {"shares_outstanding": count})
    gaps = [Gap("shares_outstanding", None, made_up.day(refused), made_up.document("refused", "2026-05-01", "quarterly"), ("a class",))] if refused else []
    return Figures(found, gaps)


def test_the_four_boundaries_of_the_market_value_are_stage_ones() -> None:
    # a close on the balance-sheet day itself, and a count on that day: both are in time
    on_the_day = same_as_stage_one(edge_company(("2025-12-31", 100)), "MADE", (BALANCE, D(20)), TODAY)
    assert (on_the_day.market_value, on_the_day.newest_cover_day) == (D(2000), BALANCE)
    later = same_as_stage_one(edge_company(("2025-12-31", 100)), "MADE", (dt.date(2026, 3, 2), D(20)), TODAY)
    assert later.market_value == D(2000)  # the count on the balance-sheet day is not older than the balance sheet
    assert same_as_stage_one(edge_company(("2025-12-30", 100)), "MADE", (dt.date(2026, 3, 2), D(20)), TODAY).market_value is None  # one day older is
    # a count that was not taken, of the same day as the count that was: not newer, so the count stands
    same_day = same_as_stage_one(edge_company(("2026-01-20", 100), refused="2026-01-20"), "MADE", (dt.date(2026, 3, 2), D(20)), TODAY)
    assert same_day.market_value == D(2000)
    # one not taken on the day of the close itself is up to the close and newer than the count: no value; a day later it is not yet known
    assert same_as_stage_one(edge_company(("2026-01-20", 100), refused="2026-03-02"), "MADE", (dt.date(2026, 3, 2), D(20)), TODAY).market_value is None
    assert same_as_stage_one(edge_company(("2026-01-20", 100), refused="2026-03-03"), "MADE", (dt.date(2026, 3, 2), D(20)), TODAY).market_value == D(2000)


def test_a_count_of_the_closes_own_day_is_the_one_taken() -> None:
    found = same_as_stage_one(edge_company(("2026-01-20", 100), ("2026-03-02", 90)), "MADE", (dt.date(2026, 3, 2), D(20)), TODAY)
    assert (found.market_value, found.newest_cover, found.newest_cover_day) == (D(1800), D(90), dt.date(2026, 3, 2))
    before = same_as_stage_one(edge_company(("2026-01-20", 100), ("2026-03-02", 90)), "MADE", (dt.date(2026, 3, 1), D(20)), TODAY)
    assert (before.market_value, before.newest_cover_day) == (D(2000), dt.date(2026, 1, 20))


def test_the_market_value_is_made_with_stage_ones_34_digits_no_more_and_no_fewer() -> None:
    close = D("483.123456789012345678901234567891")  # 33 digits: times a count of 9 digits it is longer than 34
    found = same_as_stage_one(edge_company(("2026-01-20", "97.654321")), "MADE", (dt.date(2026, 3, 2), close), TODAY)
    with localcontext(prec=60):
        exact = D("97.654321") * close
    with localcontext(prec=34):
        want = +exact
    with localcontext(prec=28):
        fewer = +exact
    assert found.market_value == want and want not in (exact, fewer) and len(want.as_tuple().digits) == 34


def test_a_company_without_a_fiscal_year_gets_no_market_whatever_its_counts() -> None:
    bare = Stored("MADE", (), counts=((dt.date(2026, 1, 20), D(100)),))
    got = with_market(from_document(to_document(bare)), D(20), dt.date(2026, 3, 2), D("4.96"), dt.date(2026, 3, 2), TODAY)
    assert got == dataclasses.replace(bare, today=TODAY) and (got.price, got.market_value, got.newest_cover, got.risk_free) == (None, None, None, None)
    assert asked(bare)["missing"] == ["the figures of a fiscal year are missing"] and asked(bare)["answer"]["refusals"]


@pytest.mark.parametrize("error", [InvalidOperation, Overflow, ZeroDivisionError])
def test_a_calculation_of_the_rules_that_has_no_result_is_refused_in_words(monkeypatch: pytest.MonkeyPatch, error: type[Exception]) -> None:
    def fails(*_: object) -> None:
        raise error

    monkeypatch.setattr(document.rules, "inputs", fails)
    got = asked()
    assert got["answer"]["refusals"] == [{"id": "calculation", "case": "all three", "sentence": "The rules have no result for these stored figures."}]
    assert got["answer"]["cases"] == {} and set(got) == {"kind", "missing", "price_day", "growth_cut", "growth_cut_cases", "suggestions", "reasons", "far_outside", "weak", "answer", "premium_line", "two_in_three"}


HUGE = "1E+9999999999999999999999"


@pytest.mark.parametrize("text", [HUGE, "1E+100", "1E-100", "1E+00099", "9" * 81, "1" + "0" * 80, "１２", "١٢", "12\n", " 12", "12abc", "1e5", "+5", ".5", "5.", "0x10", "1_000"])
def test_a_number_out_of_bounds_or_not_wholly_a_number_is_refused_in_the_document_and_in_the_market(text: str) -> None:
    with pytest.raises(NotADocument, match="borrowings is not a number written as text."):
        from_document(changed(borrowings=text))
    for name in ("close", "risk_free"):
        got = answer({"document": to_document(held_company()), "market": {**MARKET, name: text}}, invented.CONFIRMED)
        assert got["answer"]["refusals"] == [{"id": "request", "case": "all three", "sentence": f"The market, {name} is not a number written as text."}]


def test_the_largest_numbers_the_bounds_allow_are_read_and_written() -> None:
    for text in ("1E+99", "-1E-99", "9" * 80, "0.000001", "1E+2"):
        assert from_document(changed(borrowings=text)).borrowings == D(text)
        assert to_document(dataclasses.replace(FULL, borrowings=D(text)))["borrowings"] == text
    for wrong in (D("1E+100"), D("1E-100"), D("1" + "0" * 80), D("Infinity")):
        with pytest.raises(NotADocument):
            to_document(dataclasses.replace(FULL, borrowings=wrong))


@pytest.mark.parametrize("text", ["2026-01-20T00:00:00", "2026-01-20 ", "2026-01-20\n", "x2026-01-20", "２０２６-01-20", "٢٠٢٦-٠١-٢٠", "20260120", "2026-1-20", "2026-W04-2"])
def test_a_day_is_the_whole_text_in_the_digits_0_to_9(text: str) -> None:
    with pytest.raises(NotADocument, match="cover_day is not a day written as year-month-day."):
        from_document(changed(cover_day=text))
    got = answer({"document": to_document(held_company()), "market": {**MARKET, "today": text}}, invented.CONFIRMED)
    assert got["answer"]["refusals"][0]["sentence"] == "The market, today is not a day written as year-month-day."


def test_a_moment_is_not_a_day() -> None:
    moment = dt.datetime(2026, 1, 20, 12, 30)
    for wrong in (dataclasses.replace(FULL, cover_day=moment), dataclasses.replace(FULL, counts=((moment, D(100)),)),
                  dataclasses.replace(FULL, years=(dataclasses.replace(FULL_YEAR, end=moment),))):
        with pytest.raises(NotADocument, match="is not a day."):
            to_document(wrong)


def two_years(first: Year, second: Year) -> dict[str, Any]:
    plain = to_document(FULL)
    return {**plain, "years": [to_document(dataclasses.replace(FULL, years=(one,)))["years"][0] for one in (first, second)]}


@pytest.mark.parametrize(("first", "second"), [
    (FULL_YEAR, Year(2024, dt.date(2024, 12, 31))),  # the newest first
    (FULL_YEAR, FULL_YEAR),  # one year twice
    (Year(2024, dt.date(2024, 12, 31)), Year(2024, dt.date(2025, 12, 31))),  # one fiscal year with two ends
    (Year(2024, dt.date(2025, 12, 31)), Year(2025, dt.date(2025, 12, 31))),  # two fiscal years with one end
    (Year(2024, dt.date(2025, 12, 31)), Year(2025, dt.date(2024, 12, 31))),  # the ends the other way round
])
def test_years_that_are_not_in_order_or_stand_twice_are_refused_both_ways(first: Year, second: Year) -> None:
    with pytest.raises(NotADocument, match="years are not in order, the oldest first and each once."):
        from_document(two_years(first, second))
    with pytest.raises(NotADocument, match="years are not in order, the oldest first and each once."):
        to_document(dataclasses.replace(FULL, years=(first, second)))


@pytest.mark.parametrize("row", [(dt.date(2026, 1, 20),), (dt.date(2026, 1, 20), D(100), D(5)), [dt.date(2026, 1, 20), D(100)], "ab"])
def test_a_row_of_counts_that_is_not_exactly_a_day_and_a_count_is_refused(row: Any) -> None:
    with pytest.raises(NotADocument, match="counts, row 1 is not a pair of day and shares."):
        to_document(dataclasses.replace(FULL, counts=(row,)))
    with pytest.raises(NotADocument, match="failed_checks, row 1 is not a pair of check and end."):
        to_document(dataclasses.replace(FULL, failed_checks=(("a check",),)))
    for wrong in ({"day": "2026-01-20", "shares": "100", "more": "5"}, {"day": "2026-01-20"}, ["2026-01-20", "100"]):
        with pytest.raises(NotADocument):
            from_document(changed(counts=[wrong]))


def test_the_engines_settings_of_the_request_reach_the_engine() -> None:
    assert "colour is not an input." in [one["sentence"] for one in asked(settings={"colour": 1})["answer"]["refusals"]]
    fast, whole = asked(settings={"searches": False}), asked()
    assert fast["answer"]["implied"] != whole["answer"]["implied"] and fast["answer"]["implied"]["outcome"] == "not asked"
    assert fast["answer"]["cases"]["base"]["per_share_price_day"] == whole["answer"]["cases"]["base"]["per_share_price_day"]


# one matter, one line: each way a rules' note goes, alone
def note(id_: str, text: str) -> dict[str, str]:
    return {"id": id_, "text": text}


def warning(id_: str, sentence: str) -> dict[str, str]:
    return {"id": id_, "case": "base", "sentence": sentence}


MARGIN = "The operating margin of year 0 is \u22121.0%: below zero."
NO_DILUTION_RULES = "The diluted and basic weighted average shares could not both be read: the basic count is used, without the effect of options and awards."
NO_DILUTION_ENGINE = "The diluted and basic numbers of shares could not both be read: the count on the cover is used without the effect of options and awards."


def test_a_note_goes_only_for_the_engines_own_line_of_that_matter_by_its_id_and_its_words_together() -> None:
    dilution = note("no_dilution_read", NO_DILUTION_RULES)
    assert document.one_line_each([dilution], [warning("share_count", NO_DILUTION_ENGINE)], {}) == []
    # the engine's warning of that id says something else (the count changed after the balance sheet): the note stays
    assert document.one_line_each([dilution], [warning("share_count", "The number of shares on the cover changed by more than 5% after the balance-sheet day")], {}) == [dilution]
    # the engine's words under another id are another matter: the note stays
    assert document.one_line_each([dilution], [warning("growth", NO_DILUTION_ENGINE)], {}) == [dilution]
    assert document.one_line_each([dilution], [], {}) == [dilution]
    margin = note("margin_below_zero", "The operating margin of year 0 is \u22121.0%: below zero, said in the rules' own longer way.")
    assert document.one_line_each([margin], [warning("margin_year_0", MARGIN)], {}) == []
    assert document.one_line_each([margin], [warning("price", MARGIN)], {}) == [margin] and document.one_line_each([margin], [warning("margin_year_0", "Another line.")], {}) == [margin]


def test_a_note_in_the_engines_very_words_or_said_twice_is_one_line() -> None:
    same = note("old_report", "The last annual report is old.")
    assert document.one_line_each([same], [warning("anything", "The last annual report is old.")], {}) == []
    assert document.one_line_each([same, note("other", "The last annual report is old."), note("third", "Another line.")], [], {}) == [same, note("third", "Another line.")]


def test_without_both_averages_the_rules_and_the_engine_say_it_once() -> None:
    found, got = rules.inputs(held_company(diluted_average=None), invented.CONFIRMED), asked(held_company(diluted_average=None))
    assert found.warned("no_dilution_read") == [NO_DILUTION_RULES]
    lines = [*(n["text"] for n in got["answer"]["notes"]), *(w["sentence"] for case in got["answer"]["cases"].values() for w in case["warnings"]),
             *(w["sentence"] for w in got["answer"]["warnings"])]
    assert NO_DILUTION_RULES not in lines and NO_DILUTION_ENGINE in lines and "no_dilution_read" not in [n["id"] for n in got["answer"]["notes"]]
    mine = asked(held_company(diluted_average=None), values={"shared": {"share_count": "100"}})  # the owner's own count: the engine no longer says it, so the rules' line stays
    assert NO_DILUTION_RULES in [n["text"] for n in mine["answer"]["notes"]]


@pytest.mark.parametrize(("id_", "change", "words"), [
    ("pension_deficit", {"pension_deficit": None}, "pension and other retirement deficits are not taken off"),
    ("long_term_investments", {}, "long-term investments are not counted"),
])
def test_a_note_that_an_amount_is_not_counted_goes_when_the_owners_own_amount_is_in_use_in_every_case(id_: str, change: dict[str, Any], words: str) -> None:
    def said(**more: Any) -> list[str]:
        got = asked(held_company(**change), **more)
        lines = [*(n["text"] for n in got["answer"]["notes"]), *(w["sentence"] for w in got["answer"]["warnings"]),
                 *(w["sentence"] for case in got["answer"]["cases"].values() for w in case["warnings"])]
        return [line for line in lines if words in line]

    assert len(said()) == 1
    assert said(values={"shared": {id_: "25"}}) == []  # in every case
    assert said(values={"bear": {id_: "25"}, "base": {id_: "25"}, "bull": {id_: "30"}}) == []  # in every case, each its own
    assert len(said(values={"base": {id_: "25"}})) >= 1  # in one case only: it is still true of the other two


def test_the_module_loads_without_stage_one_and_reaches_nothing() -> None:
    text = (invented.ROOT / "ingest" / "valuation_inputs" / "document.py").read_text(encoding="utf-8")
    for word in ("ingest.companies", "from .stored", "import stored", "psycopg", "urllib", "requests", "socket", "os.environ", "float("):
        assert word not in text, word
