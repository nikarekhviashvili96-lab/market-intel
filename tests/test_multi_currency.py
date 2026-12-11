"""SPEC-0010 AC-1012, AC-1013 (ingest side): minor units divided to major units at ingest, the quote's exchange and
country, any NBG currency by its registry id, the ECB fallback's parser, and the backfill of a new currency's rates.
The cross rate and the rate in force on a date are computed by the site (web/tests/fx.test.ts)."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Any

import pytest

from ingest import ecb, georgia, prices
from ingest.__main__ import select_series
from ingest.fred import Observation, ParsedSeries
from ingest.georgia import GeorgiaParseError, parse_fx_csv


def closes(*values: str) -> ParsedSeries:
    days = [dt.date(2026, 12, 9), dt.date(2026, 12, 10)]
    return ParsedSeries(tuple(Observation(d, Decimal(v)) for d, v in zip(days, values)), ())


def test_bgeo_pence_become_pounds() -> None:
    # Yahoo quotes BGEO.L in GBX / GBp: ~12,670 pence = £126.70
    for code in ("GBX", "GBp"):
        got = prices.to_major(closes("12670", "12410.5"), code)
        assert [o.value for o in got.observations] == [Decimal("126.7"), Decimal("124.105")]


def test_south_african_cents_and_agorot_and_usd_untouched() -> None:
    assert prices.to_major(closes("66828", "1"), "ZAc").observations[0].value == Decimal("668.28")
    assert prices.to_major(closes("12670", "1"), "ILA").observations[0].value == Decimal("126.7")
    usd = closes("620.1234", "621")
    assert prices.to_major(usd, "USD") is usd and prices.to_major(usd, None) is usd
    assert prices.to_major(usd, "EUR") is usd  # euros are quoted in euros
    assert prices.divisor("GBP") == 1  # a fund quoted in pounds is not divided


class Conn:
    def __init__(self) -> None:
        self.rows: list[tuple[Any, ...]] = []

    def transaction(self) -> "Conn":
        return self

    def cursor(self) -> "Conn":
        return self

    def __enter__(self) -> "Conn":
        return self

    def __exit__(self, *a: object) -> None:
        return None

    def executemany(self, sql: str, rows: list[tuple[Any, ...]]) -> None:
        assert "exchange, country" in sql
        self.rows.extend(rows)


def test_quote_keeps_exchange_and_country_and_stores_the_range_in_pounds() -> None:
    # the fields Yahoo gave for BGEO.L on 2026-12-11
    q = prices.parse_quote({"longName": "Lion Finance Group PLC", "currency": "GBp", "quoteType": "EQUITY",
                            "exchange": "LSE", "country": "United Kingdom", "marketCap": 5327680512,
                            "fiftyTwoWeekLow": 8840.0, "fiftyTwoWeekHigh": 12900.0})
    assert q is not None and q.exchange == "LSE" and q.country == "United Kingdom"
    conn = Conn()
    prices.store_quotes(conn, {"BGEO.L": q}, dt.datetime(2026, 12, 11, tzinfo=dt.timezone.utc))
    row = conn.rows[0]
    assert row[4] == "GBp" and row[6] == Decimal("5327680512")  # market cap already in pounds
    assert row[7] == Decimal("88.4") and row[8] == Decimal("129")  # the 52-week range in pounds
    assert row[10:12] == ("LSE", "United Kingdom")


def test_quote_keeps_what_ties_the_logo_to_the_company() -> None:
    # Yahoo's profile fields on 2026-12-11: BGEO.L has a website; VWRA.L, a fund, has its issuer instead
    bgeo = prices.parse_quote({"longName": "Lion Finance Group PLC", "website": "https://lionfinancegroup.uk"})
    vwra = prices.parse_quote({"longName": "Vanguard FTSE All-World UCITS ETF USD Accumulation", "quoteType": "ETF",
                               "fundFamily": "Vanguard Group (Ireland) Limited"})
    assert bgeo is not None and bgeo.website == "https://lionfinancegroup.uk" and bgeo.fund_family is None
    assert vwra is not None and vwra.website is None and vwra.fund_family == "Vanguard Group (Ireland) Limited"
    for junk in ("javascript:alert(1)", "lionfinancegroup", "ftp://x.example", "https://" + "a" * 200 + ".com", 7):
        assert prices.parse_quote({"longName": "X", "website": junk}).website is None  # type: ignore[union-attr]
    conn = Conn()
    prices.store_quotes(conn, {"BGEO.L": bgeo, "VWRA.L": vwra}, dt.datetime(2026, 12, 11, tzinfo=dt.timezone.utc))
    assert conn.rows[0][12:] == ("https://lionfinancegroup.uk", None)
    assert conn.rows[1][12:] == (None, "Vanguard Group (Ireland) Limited")


def test_any_nbg_currency_by_its_registry_id() -> None:
    assert georgia.FX_ID.match("NBGGELGBP").group(1) == "GBP"
    assert georgia.FX_ID.match("NBGPOLICYRATE") is None
    jpy = ("Code,Quantity,Rate,Diff,Name,Date,ValidFromDate\n"
           "JPY,100,1.6612,0.0010,x,12/10/2026,12/11/2026\n")
    assert parse_fx_csv(jpy, "JPY").observations[0] == Observation(dt.date(2026, 12, 11), Decimal("0.016612"))
    with pytest.raises(KeyError):
        georgia.fetch_for(None, "NBGGELusd")  # type: ignore[arg-type]


ECB_CSV = (
    "KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE,OBS_STATUS\n"
    "EXR.D.MXN.EUR.SP00.A,D,MXN,EUR,SP00,A,2026-12-01,21.358,A\n"
    "EXR.D.MXN.EUR.SP00.A,D,MXN,EUR,SP00,A,2026-12-02,21.2887,A\n"
)


def test_ecb_csv_parses_and_refuses_another_currency() -> None:
    obs = ecb.parse_csv(ECB_CSV, "MXN").observations
    assert obs == (Observation(dt.date(2026, 12, 1), Decimal("21.358")),
                   Observation(dt.date(2026, 12, 2), Decimal("21.2887")))
    with pytest.raises(GeorgiaParseError):
        ecb.parse_csv(ECB_CSV, "USD")
    with pytest.raises(GeorgiaParseError):
        ecb.parse_csv("A,B\n1,2\n", "MXN")
    assert ecb.SERIES_ID.match("ECBEURMXN") and not ecb.SERIES_ID.match("ECBMXN")


def test_backfill_fetches_a_new_currencys_rates_but_not_stored_ones() -> None:
    today = dt.date(2026, 12, 11)
    registry = [("NBGGELGBP", "nbg", False, None), ("NBGGELUSD", "nbg", False, dt.date(2016, 12, 12)),
                ("ECBEURMXN", "ecb", False, None), ("NBGPOLICYRATE", "nbg", False, None)]
    assert select_series(registry, set(), True, today) == [("NBGGELGBP", "nbg"), ("ECBEURMXN", "ecb")]
