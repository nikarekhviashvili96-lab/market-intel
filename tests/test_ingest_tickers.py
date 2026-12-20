"""SPEC-0005 AC-503, AC-507 — which series a daily or a backfill run takes, the 10-year window for tracked tickers,
the FMP cap, the quote fields, and that an owner-only ticker is never named in the (public) job output."""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable
from decimal import Decimal

import httpx
import pytest

from ingest import fmp, prices
from ingest.__main__ import PRIVATE, fmp_comparison_lines, label, needs_history, select_series
from ingest.fred import Observation, ParsedSeries
from ingest.job import history_start, run_start

TODAY = dt.date(2026, 11, 30)
TEN_YEARS = dt.date(2016, 11, 30)

REGISTRY = [
    # (id, source, owner_only, oldest stored date)
    ("AAPL", "yahoo", True, None),  # tracked, just added: no prices yet
    ("DGS10", "fred", False, dt.date(2016, 11, 30)),
    ("GONE", "yahoo", True, dt.date(2016, 12, 1)),  # owner-only, no longer tracked
    ("MSFT", "yahoo", True, dt.date(2016, 12, 1)),  # tracked, has its 10 years
    ("NBG-RATE", "nbg", False, dt.date(2016, 12, 1)),
    ("QQQ", "yahoo", False, dt.date(2025, 10, 30)),  # a Markets ETF, not tracked: 13 months
    ("SPY", "yahoo", False, dt.date(2025, 10, 30)),  # a Markets ETF just added to the watchlist: wants 10 years
]
TRACKED = {"AAPL", "MSFT", "SPY"}


def test_backfill_takes_only_tracked_tickers_without_their_10_years() -> None:
    assert select_series(REGISTRY, TRACKED, True, TODAY) == [("AAPL", "yahoo"), ("SPY", "yahoo")]


def test_the_daily_run_skips_only_untracked_owner_only_tickers() -> None:
    got = [sid for sid, _ in select_series(REGISTRY, TRACKED, False, TODAY)]
    assert got == ["AAPL", "DGS10", "MSFT", "NBG-RATE", "QQQ", "SPY"]


def test_a_tracked_ticker_keeps_10_years_whatever_its_source() -> None:
    assert history_start(TODAY, "Daily", "yahoo") == dt.date(2025, 10, 30)  # the Markets ETFs: 13 months
    assert history_start(TODAY, "Daily", "yahoo", full_history=True) == TEN_YEARS
    assert run_start(TODAY, "Daily", dt.date(2025, 10, 30), "yahoo", True) == TEN_YEARS
    assert run_start(TODAY, "Daily", dt.date(2016, 12, 1), "yahoo", True) == TODAY - dt.timedelta(days=30)


def test_a_young_listing_stored_from_its_first_day_asks_the_recent_window_only() -> None:
    """D-049: a ticker listed 3 years ago can never have 10 years; stored history longer than the 13 months an
    untracked ticker keeps can only come from a full 10-year fetch, so the ticker is complete."""
    young = dt.date(2023, 5, 10)
    recent = TODAY - dt.timedelta(days=30)
    assert run_start(TODAY, "Daily", young, "yahoo", True) == recent
    assert needs_history(TODAY, "yahoo", young) is False
    assert select_series([("NEW", "yahoo", True, young)], {"NEW"}, True, TODAY) == []
    # 13 months stored (a Markets ETF just added) is still incomplete; nothing stored too
    assert needs_history(TODAY, "yahoo", dt.date(2025, 10, 30)) is True
    assert needs_history(TODAY, "yahoo", None) is True


def test_an_owner_only_ticker_is_never_named_in_the_log() -> None:
    assert label("MSFT", {"MSFT"}) == PRIVATE
    assert label("SPY", {"MSFT"}) == "SPY"


def test_the_fmp_comparison_reports_each_ticker_and_never_names_a_private_one() -> None:
    """PLAN-0003 T7 (the owner's answer 2): Yahoo's adjusted closes against the stored FMP ones — a gap beyond the
    tolerance is reported with its size; a ticker Yahoo does not serve is listed; a private ticker has no name and
    no date."""
    d1, d2 = dt.date(2026, 11, 25), dt.date(2026, 11, 27)

    def yahoo(a: str, b: str) -> ParsedSeries:
        return ParsedSeries((Observation(d1, Decimal(a)), Observation(d2, Decimal(b))), ())

    stored = {
        "SPY": {d1: Decimal("716.7"), d2: Decimal("728.32")},
        "FAR": {d1: Decimal("100"), d2: Decimal("100")},
        "HIDDEN": {d1: Decimal("50"), d2: Decimal("50")},
        "NOYAHOO": {d1: Decimal("9")},
        "EMPTY": {},
    }
    answers = {"SPY": yahoo("716.7001", "728.32"), "FAR": yahoo("100", "101"), "HIDDEN": yahoo("50", "51"),
               "EMPTY": yahoo("1", "2")}
    lines = fmp_comparison_lines(stored, answers, {"HIDDEN"})
    by_name = {line.split(":", 1)[0]: line for line in lines}
    assert set(by_name) == {"SPY", "FAR", PRIVATE, "NOYAHOO", "EMPTY"}
    assert "2 dates compared" in by_name["SPY"] and by_name["SPY"].endswith("within the tolerance")
    assert "largest difference 1 % on 2026-11-27" in by_name["FAR"] and "BEYOND the tolerance on 1 dates" in by_name["FAR"]
    assert "BEYOND" in by_name[PRIVATE] and "2026" not in by_name[PRIVATE]
    assert "Yahoo does not serve it" in by_name["NOYAHOO"]
    assert "nothing compared" in by_name["EMPTY"]
    assert not any("HIDDEN" in line for line in lines)


def test_the_fmp_fallback_never_asks_for_more_than_13_months(monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[tuple[dt.date, dt.date]] = []

    def fake_fetch(client: object, key: str, symbol: str) -> Callable[[dt.date, dt.date], ParsedSeries]:
        def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
            asked.append((start, end))
            return ParsedSeries((Observation(end, Decimal("1")),), ())

        return fetch

    monkeypatch.setattr(fmp, "fmp_fetch", fake_fetch)
    with httpx.Client() as client:
        prices.FmpSource(client, "k").fetch(["AAPL"], TEN_YEARS, TODAY)
    assert asked == [(dt.date(2025, 10, 30), TODAY)]


def test_quote_fields_are_read_and_bad_numbers_dropped() -> None:
    q = prices.parse_quote(
        {"longName": " Microsoft Corporation ", "currency": "USD", "quoteType": "EQUITY", "marketCap": 3.66e12,
         "fiftyTwoWeekLow": 349.2, "fiftyTwoWeekHigh": "559.15"}
    )
    assert q == prices.Quote("Microsoft Corporation", "USD", "EQUITY", Decimal("3.66E+12"), Decimal("349.2"),
                             Decimal("559.15"))
    etf = prices.parse_quote({"shortName": "SPDR S&P 500", "quoteType": "ETF", "marketCap": None,
                              "fiftyTwoWeekLow": -1, "fiftyTwoWeekHigh": float("nan")})
    assert etf is not None and etf.name == "SPDR S&P 500" and etf.market_cap is None
    assert etf.low_52w is None and etf.high_52w is None
    assert prices.parse_quote({}) is None
    assert prices.parse_quote("<html>") is None


def test_the_fund_category_is_kept_for_the_default_asset_class() -> None:
    """SPEC-0007 AC-703: Yahoo's fund category (an ETF's) is stored with the quote fields; a stock has none."""
    etf = prices.parse_quote({"shortName": "iShares Core US Aggregate Bond", "quoteType": "ETF",
                              "category": " Intermediate Core Bond "})
    assert etf is not None and etf.category == "Intermediate Core Bond"
    stock = prices.parse_quote({"longName": "Alphabet Inc.", "quoteType": "EQUITY", "category": None})
    assert stock is not None and stock.category is None
    assert prices.parse_quote({"category": 7}) is None  # not text: no field at all


def test_a_ticker_yahoo_does_not_answer_is_left_out() -> None:
    def info(symbol: str) -> object:
        if symbol == "BAD":
            raise RuntimeError("blocked")
        return {"currency": "USD", "fiftyTwoWeekLow": 1, "fiftyTwoWeekHigh": 2}

    assert set(prices.fetch_quotes(["OK", "BAD"], info)) == {"OK"}
