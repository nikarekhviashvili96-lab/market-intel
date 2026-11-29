"""SPEC-0004 REQ-401–REQ-403: the price adapter (ingest/prices.py) — one batch from the primary, one retry for what is
missing, the fallback per symbol, a soft failure for the rest — and its row parser. No network: the sources are
stand-ins; the yfinance frame is a small pandas frame shaped like the one seen on 2026-11-29."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal

import pytest

from ingest.fred import Observation, ParsedSeries
from ingest.job import SourceError
from ingest.prices import (
    SOFT_FAIL,
    PriceParseError,
    YahooSource,
    fetch_prices,
    frame_rows,
    parse_rows,
)

START, END = dt.date(2026, 11, 1), dt.date(2026, 11, 27)


def series(*values: str) -> ParsedSeries:
    days = [dt.date(2026, 11, 25), dt.date(2026, 11, 27)]
    return ParsedSeries(tuple(Observation(d, Decimal(v)) for d, v in zip(days, values)), ())


class Stub:
    """A price source that answers from a dict and records what it was asked."""

    def __init__(self, source_id: str, answers: dict[str, ParsedSeries], fail: bool = False) -> None:
        self.source_id = source_id
        self.answers = answers
        self.fail = fail
        self.asked: list[list[str]] = []
        self.notes: dict[str, str] = {}

    def fetch(self, symbols: list[str], start: dt.date, end: dt.date) -> dict[str, ParsedSeries]:
        self.asked.append(list(symbols))
        if self.fail:
            raise SourceError("Yahoo request failed: HTTPError")
        return {s: self.answers[s] for s in symbols if s in self.answers}


# ── parse_rows ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_rows_become_a_series_oldest_first_rounded_to_four_places() -> None:
    rows = [(dt.datetime(2026, 11, 27), 728.320007), ("2026-11-25", 716.700012)]
    obs = parse_rows("SPY", rows, "Yahoo").observations
    assert [(o.date, o.value) for o in obs] == [
        (dt.date(2026, 11, 25), Decimal("716.7")),
        (dt.date(2026, 11, 27), Decimal("728.32")),
    ]


def test_a_day_without_a_close_is_skipped() -> None:
    obs = parse_rows("SPY", [("2026-11-25", float("nan")), ("2026-11-27", 728.32), ("2026-11-26", None)], "Yahoo")
    assert [o.date for o in obs.observations] == [dt.date(2026, 11, 27)]


@pytest.mark.parametrize("rows", [[("2026-11-27", -1.0)], [("2026-11-27", 0)], [("yesterday", 1.0)], [(None, 1.0)], []])
def test_a_broken_answer_is_refused(rows: list) -> None:
    with pytest.raises(PriceParseError):
        parse_rows("SPY", rows, "Yahoo")


# ── frame_rows (the yfinance frame) ────────────────────────────────────────────────────────────────────────────────
def test_frame_rows_reads_one_ticker_from_a_batch_frame() -> None:
    pd = pytest.importorskip("pandas")
    index = pd.DatetimeIndex(["2026-11-25", "2026-11-27"], name="Date")
    columns = pd.MultiIndex.from_tuples([("SPY", "Close"), ("SPY", "Open"), ("QQQ", "Close"), ("QQQ", "Open")])
    frame = pd.DataFrame([[716.7, 703.2, 600.0, 590.0], [728.32, 725.86, float("nan"), 601.0]], index=index,
                         columns=columns)
    spy = parse_rows("SPY", frame_rows(frame, "SPY"), "Yahoo").observations
    assert [(o.date, o.value) for o in spy] == [
        (dt.date(2026, 11, 25), Decimal("716.7")),
        (dt.date(2026, 11, 27), Decimal("728.32")),
    ]
    assert len(parse_rows("QQQ", frame_rows(frame, "QQQ"), "Yahoo").observations) == 1
    assert frame_rows(frame, "IWM") == []  # not in the frame: missing, not an error
    assert frame_rows(pd.DataFrame(), "SPY") == []


# ── YahooSource: one batch, one retry ──────────────────────────────────────────────────────────────────────────────
def test_yahoo_retries_once_for_the_missing_symbols_only() -> None:
    pd = pytest.importorskip("pandas")
    calls: list[list[str]] = []

    def download(symbols: list[str], start: dt.date, end: dt.date) -> object:
        calls.append(list(symbols))
        have = ["SPY"] if len(calls) == 1 else symbols  # the first batch lacks QQQ
        columns = pd.MultiIndex.from_tuples([(s, "Close") for s in have])
        return pd.DataFrame([[700.0] * len(have)], index=pd.DatetimeIndex(["2026-11-27"]), columns=columns)

    got = YahooSource(download, sleep=lambda s: None).fetch(["SPY", "QQQ"], START, END)
    assert calls == [["SPY", "QQQ"], ["QQQ"]]
    assert set(got) == {"SPY", "QQQ"}


def test_yahoo_that_fails_twice_raises_a_source_error_without_the_library_text() -> None:
    def download(symbols: list[str], start: dt.date, end: dt.date) -> object:
        raise RuntimeError("Too Many Requests. Rate limited. https://query1.finance.yahoo.com/?crumb=secret")

    with pytest.raises(SourceError) as info:
        YahooSource(download, sleep=lambda s: None).fetch(["SPY"], START, END)
    assert "crumb" not in str(info.value) and "RuntimeError" in str(info.value)


# ── fetch_prices: primary, fallback, soft failure ──────────────────────────────────────────────────────────────────
def test_primary_answers_every_symbol_the_fallback_is_not_asked() -> None:
    yahoo = Stub("yahoo", {"SPY": series("1", "2"), "QQQ": series("3", "4")})
    fmp = Stub("fmp", {})
    out = fetch_prices(["SPY", "QQQ"], START, END, yahoo, fmp)
    assert yahoo.asked == [["SPY", "QQQ"]] and fmp.asked == []
    assert {s: r.source_id for s, r in out.items()} == {"SPY": "yahoo", "QQQ": "yahoo"}


def test_the_fallback_fills_what_the_primary_lacked_and_the_rest_fails_softly() -> None:
    yahoo = Stub("yahoo", {"SPY": series("1", "2")})
    fmp = Stub("fmp", {"QQQ": series("3", "4")})
    fmp.notes["IWM"] = "FMP plan: IWM is not in this FMP subscription"
    out = fetch_prices(["SPY", "QQQ", "IWM"], START, END, yahoo, fmp)
    assert fmp.asked == [["QQQ", "IWM"]]
    assert (out["SPY"].source_id, out["QQQ"].source_id, out["IWM"].source_id) == ("yahoo", "fmp", None)
    assert out["IWM"].series is None
    assert out["IWM"].error.startswith(SOFT_FAIL) and "FMP plan" in out["IWM"].error


def test_a_primary_that_cannot_be_reached_hands_every_symbol_to_the_fallback() -> None:
    yahoo = Stub("yahoo", {}, fail=True)
    fmp = Stub("fmp", {"SPY": series("1", "2")})
    out = fetch_prices(["SPY", "TLT"], START, END, yahoo, fmp)
    assert out["SPY"].source_id == "fmp"
    assert out["TLT"].error.startswith(SOFT_FAIL) and "HTTPError" in out["TLT"].error


def test_without_a_fallback_every_missing_symbol_fails_softly() -> None:
    out = fetch_prices(["GLD"], START, END, Stub("yahoo", {}), None)
    assert out["GLD"].series is None and out["GLD"].error.startswith(f"{SOFT_FAIL} GLD: yahoo")
