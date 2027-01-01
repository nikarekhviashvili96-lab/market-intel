"""The owner's test for the repair of the price (2027-01-01, D-783): Alphabet. "Today it shows no price, no weight of debt, no WACC, no
value and no multiples. After the repair all of these must be there." Its state on the site: read before a close was stored, so no
stored measure of it carries one, while its daily closes are stored. The site now hands the calculation the newest stored close of the
ticker (web/lib/companies/newest-close.ts; tests/companies-valuation-service.test.ts proves which close goes into the request). Here
the other half: the SEC's real cut of Alphabet, stored without a close, answered first without a price and then with one.

The cut holds the newest annual report alone (tests/fixtures/companies_valuation_inputs.json), so it has too few years for the rules'
own growth and sales to capital and no dated count of shares: those two sliders are set here, and said so. The close is invented."""

from __future__ import annotations

import datetime as dt
import socket
from decimal import Decimal as D
from typing import Any

import pytest

from ingest.companies import audit
from ingest.companies import measures as M
from ingest.valuation_inputs import stored
from ingest.valuation_inputs.document import answer, to_document
from tests import test_companies_real as three
from tests import test_companies_seven as seven

TODAY = dt.date(2026, 12, 30)
NO_PRICE = {"close": None, "close_day": None, "risk_free": "4.31", "risk_free_day": "2026-12-29", "today": "2026-12-30"}
NEWEST = {**NO_PRICE, "close": "190.5000", "close_day": "2026-12-29"}  # as the view of the daily closes writes a close
# the cut's history is too short for these two: every other input is the rules' own
SET = {"bear": {"growth": "6", "sales_to_capital": "1.5"}, "base": {"growth": "10", "sales_to_capital": "1.5"}, "bull": {"growth": "14", "sales_to_capital": "1.5"}}


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


def document() -> dict[str, Any]:
    """Alphabet as the site stores it today: read when no close was stored."""
    figures = seven.real("GOOGL")
    company = M.Company("ordinary", figures, None, audit.failed(audit.run(figures, three.REGISTRY.lines)))
    return to_document(stored.from_company(three.REGISTRY, company, "GOOGL", (), None, None, TODAY))


def refused(got: dict[str, Any]) -> set[str]:
    return {one["id"] for one in got["answer"]["refusals"]}


def test_the_document_names_the_ticker_its_closes_are_read_under_and_carries_no_price_of_its_own() -> None:
    plain = document()
    assert plain["ticker"] == "GOOGL"  # the site reads the closes of exactly this text
    assert "close" not in plain and "price" not in plain and "market_value" not in plain


def test_without_a_close_alphabet_has_no_price_no_weight_of_debt_and_no_value_as_the_owner_saw_it() -> None:
    got = answer({"document": document(), "market": NO_PRICE, "values": SET})
    assert got["answer"]["price"] is None and got["price_day"] is None
    assert refused(got) == {"debt_weight"}
    assert "the market value of the shares is missing: no count of the whole company's shares at a stored close" in got["missing"]
    assert all(case is None or case["per_share_price_day"] is None for case in got["answer"]["cases"].values())


def test_with_the_newest_stored_close_alphabet_has_its_price_its_weight_of_debt_its_wacc_and_three_values() -> None:
    got = answer({"document": document(), "market": NEWEST, "values": SET})
    assert got["answer"]["price"] == {"exact": "190.5000", "text": "190.50"} and got["price_day"] == "Dec 29, 2026"
    assert refused(got) == set() and not any("market value" in one or "weight" in one for one in got["missing"])
    weight = next(one for one in got["suggestions"] if one["id"] == "debt_weight")
    # both classes of shares: the report's diluted average of 12,230 million, not one class's cover count
    assert weight["why"] == "Debt of 51,043 million dollars at book value and shares worth 2,329,815 million dollars at the close of Dec 29, 2026."
    assert D(2_329_815) == D(12_230) * D("190.5")
    assert round(D(weight["value"]), 4) == round(100 * D(51_043) / (D(51_043) + D(2_329_815)), 4)
    for name in ("bear", "base", "bull"):
        case = got["answer"]["cases"][name]
        assert case["cost_of_capital"]["wacc"]["text"] == "8.99", name
        assert D(case["per_share_price_day"]["exact"]) > 0 and case["difference"] is not None, name


def test_the_price_alone_is_what_was_missing_the_two_sliders_of_the_short_cut_stand_on_its_industry_marked_weak() -> None:
    before, after = (answer({"document": document(), "market": market}) for market in (NO_PRICE, NEWEST))
    assert refused(before) - refused(after) == {"debt_weight"} and refused(after) == set()
    # the cut's history is too short for the rules' own growth and sales to capital: the industry's figures stand in, and say so
    assert {one["id"] for one in after["weak"]["base"]} == {"growth", "sales_to_capital"}
