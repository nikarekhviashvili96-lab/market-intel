"""SPEC-0004 REQ-401–REQ-403: the price adapter (ingest/prices.py) — one batch from the primary, one retry for what is
missing, the fallback per symbol, a soft failure for the rest — and its row parser. No network: the sources are
stand-ins; the yfinance frame is a small pandas frame shaped like the one seen on 2026-11-29."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal

import pytest

from ingest.fred import Observation, ParsedSeries
from ingest.job import SourceError
from ingest.job import beyond_tolerance
from ingest.prices import (
    SOFT_FAIL,
    BasisRow,
    PriceParseError,
    YahooSource,
    _yfinance_download,
    basis_to_major,
    compare_adjusted,
    fetch_prices,
    frame_rows,
    parse_basis,
    parse_rows,
    to_major,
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
        columns = pd.MultiIndex.from_tuples([(s, f) for s in have for f in BASIS_FIELDS])
        return pd.DataFrame([[700.0, 690.0, 0.0, 0.0] * len(have)], index=pd.DatetimeIndex(["2026-11-27"]),
                            columns=columns)

    yahoo = YahooSource(download, sleep=lambda s: None)
    got = yahoo.fetch(["SPY", "QQQ"], START, END)
    assert calls == [["SPY", "QQQ"], ["QQQ"]]
    assert set(got) == {"SPY", "QQQ"}
    # the stored value is the adjusted close; the raw close of the same answer rides beside it (REQ-1513)
    assert got["SPY"].observations == (Observation(dt.date(2026, 11, 27), Decimal("690")),)
    assert yahoo.basis["QQQ"] == (BasisRow(dt.date(2026, 11, 27), Decimal("700"), Decimal("1"), Decimal("0")),)


# ── the price basis: raw close, split ratio, dividend (PLAN-0003 T7; REQ-1513, AC-1514) ────────────────────────────
BASIS_FIELDS = ("Close", "Adj Close", "Dividends", "Stock Splits")
NAN = float("nan")


def basis_frame(rows: list[tuple[str, float, float, float, float]], symbol: str = "XYZ", fields=BASIS_FIELDS):
    """A frame shaped like yfinance's with auto_adjust=False, actions=True, group_by="ticker" (seen 2026-12-20 for
    SPY and AAPL: Open, High, Low, Close, Adj Close, Volume, Dividends, Stock Splits per ticker; 0.0 on a day without
    an event). Each row: (date, Close, Adj Close, Dividends, Stock Splits)."""
    pd = pytest.importorskip("pandas")
    index = pd.DatetimeIndex([r[0] for r in rows], name="Date")
    columns = pd.MultiIndex.from_tuples([(symbol, f) for f in BASIS_FIELDS])
    frame = pd.DataFrame([list(r[1:]) for r in rows], index=index, columns=columns)
    return frame[[(symbol, f) for f in fields]]


def day(text: str) -> dt.date:
    return dt.date.fromisoformat(text)


def test_h19_a_frame_close_of_100_before_a_2_for_1_split_is_stored_as_raw_200() -> None:
    """H19: Yahoo's `Close` is already divided by every later split; the stored raw close is the price quoted on the
    day. Ratio 2.0 on the ex-date, 1 elsewhere."""
    frame = basis_frame([
        ("2026-11-23", 99.0, 98.5, 0.0, 0.0),
        ("2026-11-24", 100.0, 99.5, 0.0, 0.0),
        ("2026-11-25", 101.0, 100.5, 0.0, 2.0),  # the ex-date: already quoted in post-split shares
        ("2026-11-27", 102.0, 102.0, 0.0, 0.0),
    ])
    adjusted, rows = parse_basis("XYZ", frame)
    assert rows == (
        BasisRow(day("2026-11-23"), Decimal("198"), Decimal("1"), Decimal("0")),
        BasisRow(day("2026-11-24"), Decimal("200"), Decimal("1"), Decimal("0")),
        BasisRow(day("2026-11-25"), Decimal("101"), Decimal("2"), Decimal("0")),
        BasisRow(day("2026-11-27"), Decimal("102"), Decimal("1"), Decimal("0")),
    )
    # the adjusted close is `Adj Close`, untouched by the split arithmetic
    assert [(o.date, o.value) for o in adjusted.observations] == [
        (day("2026-11-23"), Decimal("98.5")), (day("2026-11-24"), Decimal("99.5")),
        (day("2026-11-25"), Decimal("100.5")), (day("2026-11-27"), Decimal("102")),
    ]


def test_a_reverse_split_has_ratio_one_half_and_two_splits_multiply() -> None:
    frame = basis_frame([
        ("2026-11-23", 40.0, 40.0, 0.0, 0.0),  # before both: 40 × 0.5 × 4 = 80 quoted on the day
        ("2026-11-24", 42.0, 42.0, 0.0, 0.5),  # 1-for-2 reverse split; before the later 4:1: 42 × 4
        ("2026-11-25", 10.0, 10.0, 0.0, 4.0),
    ])
    _, rows = parse_basis("XYZ", frame)
    assert [(r.raw_close, r.split_ratio) for r in rows] == [
        (Decimal("80"), Decimal("1")), (Decimal("168"), Decimal("0.5")), (Decimal("10"), Decimal("4")),
    ]


def test_a_dividend_is_stored_on_its_ex_date_and_zero_elsewhere() -> None:
    frame = basis_frame([
        ("2026-11-24", 50.0, 49.2, 0.0, 0.0),
        ("2026-11-25", 49.5, 49.5, 0.8125, 0.0),
        ("2026-11-27", 49.7, 49.7, 0.0, 0.0),
    ])
    _, rows = parse_basis("XYZ", frame)
    assert [(r.observation_date, r.dividend) for r in rows] == [
        (day("2026-11-24"), Decimal("0")), (day("2026-11-25"), Decimal("0.8125")), (day("2026-11-27"), Decimal("0")),
    ]
    assert all(r.split_ratio == 1 for r in rows)


def test_an_event_on_a_day_without_a_close_goes_to_the_next_day_that_has_one() -> None:
    """A split and a dividend dated on a day the exchange gave no close: both are stored on the next priced day, and
    the days before still carry the split in their raw close. An event after the last priced day is not stored yet
    (the next run's window brings it), but the raw closes before it already count it."""
    frame = basis_frame([
        ("2026-11-24", 100.0, 99.0, 0.0, 0.0),
        ("2026-11-25", NAN, NAN, 0.5, 2.0),
        ("2026-11-26", NAN, NAN, 0.25, 0.0),
        ("2026-11-27", 51.0, 51.0, 0.0, 0.0),
        ("2026-11-28", NAN, NAN, 0.0, 3.0),
    ])
    adjusted, rows = parse_basis("XYZ", frame)
    assert rows == (
        BasisRow(day("2026-11-24"), Decimal("600"), Decimal("1"), Decimal("0")),  # 100 × 2 × 3
        BasisRow(day("2026-11-27"), Decimal("153"), Decimal("2"), Decimal("0.75")),  # 51 × 3
    )
    assert [o.date for o in adjusted.observations] == [day("2026-11-24"), day("2026-11-27")]


def test_a_pence_ticker_is_divided_by_100_in_both_tables_and_the_ratio_is_not() -> None:
    frame = basis_frame([
        ("2026-11-24", 6335.0, 6300.0, 0.0, 0.0),
        ("2026-11-25", 12670.0, 12670.0, 55.5, 0.5),
    ], symbol="BGEO.L")
    adjusted, rows = parse_basis("BGEO.L", frame)
    rows = basis_to_major(rows, "GBp")
    assert rows == (
        BasisRow(day("2026-11-24"), Decimal("31.675"), Decimal("1"), Decimal("0")),  # 6335 × 0.5 / 100
        BasisRow(day("2026-11-25"), Decimal("126.7"), Decimal("0.5"), Decimal("0.555")),
    )
    assert [o.value for o in to_major(adjusted, "GBp").observations] == [Decimal("63"), Decimal("126.7")]
    assert basis_to_major(rows, "USD") is rows


@pytest.mark.parametrize("fields", [
    ("Adj Close", "Dividends", "Stock Splits"),  # no Close: no raw close can be stored
    ("Close", "Dividends", "Stock Splits"),
    ("Close", "Adj Close", "Stock Splits"),
    ("Close", "Adj Close", "Dividends"),
])
def test_an_answer_without_close_or_any_other_basis_column_is_refused(fields: tuple[str, ...]) -> None:
    frame = basis_frame([("2026-11-25", 100.0, 100.0, 0.0, 0.0)], fields=fields)
    with pytest.raises(PriceParseError):
        parse_basis("XYZ", frame)
    # and the source treats the ticker as missing: nothing of it is handed on
    yahoo = YahooSource(lambda symbols, start, end: frame, sleep=lambda s: None)
    assert yahoo.fetch(["XYZ", "SPY"], START, END) == {} and yahoo.basis == {}


@pytest.mark.parametrize("row", [
    ("2026-11-25", NAN, 100.0, 0.0, 0.0),  # an adjusted close without the raw one
    ("2026-11-25", 100.0, NAN, 0.0, 0.0),
    ("2026-11-25", 100.0, 100.0, -0.5, 0.0),
    ("2026-11-25", 100.0, 100.0, 0.0, -2.0),
    ("2026-11-25", 100.0, 100.0, NAN, 0.0),
])
def test_a_day_with_half_an_answer_refuses_the_whole_ticker(row: tuple) -> None:
    with pytest.raises(PriceParseError):
        parse_basis("XYZ", basis_frame([("2026-11-24", 99.0, 99.0, 0.0, 0.0), row]))


def test_the_download_asks_for_unadjusted_closes_with_actions(monkeypatch: pytest.MonkeyPatch) -> None:
    import sys
    import types

    asked: dict = {}
    fake = types.SimpleNamespace(download=lambda symbols, **kw: asked.update(kw, symbols=symbols) or "frame")
    monkeypatch.setitem(sys.modules, "yfinance", fake)
    assert _yfinance_download(["SPY"], START, END) == "frame"
    assert asked["auto_adjust"] is False and asked["actions"] is True and asked["group_by"] == "ticker"
    assert (asked["start"], asked["end"]) == ("2026-11-01", "2026-11-28")


def test_a_ticker_whose_registry_source_is_fmp_gets_its_basis_from_yahoo() -> None:
    """The owner's answer 2 (PLAN-0003): the adapter asks Yahoo for every price series first, whatever source its
    stored adjusted closes came from, so SPY's raw close, split and dividend come from Yahoo; a ticker only FMP
    priced has none."""
    yahoo = Stub("yahoo", {"SPY": series("1", "2")})
    yahoo.basis = {"SPY": (BasisRow(dt.date(2026, 11, 27), Decimal("2"), Decimal("1"), Decimal("0")),)}
    fmp = Stub("fmp", {"ONLYFMP": series("3", "4")})
    out = fetch_prices(["SPY", "ONLYFMP"], START, END, yahoo, fmp)
    assert out["SPY"].basis == yahoo.basis["SPY"]
    assert out["ONLYFMP"].source_id == "fmp" and out["ONLYFMP"].basis is None


# ── Yahoo's adjusted close against the stored FMP one (the owner's answer 2: reported, never used silently) ────────
def test_adjusted_closes_within_the_tolerance_agree_and_a_larger_gap_is_reported_with_its_size() -> None:
    yahoo = ParsedSeries((
        Observation(day("2026-11-23"), Decimal("100.0005")),  # 0.0005 %: inside 0.001 %
        Observation(day("2026-11-24"), Decimal("100.5")),  # 0.5 %: a dividend's worth
        Observation(day("2026-11-25"), Decimal("0.5001")),  # the 0.0001 floor of a small price
        Observation(day("2026-11-27"), Decimal("7")),  # not stored from FMP: not compared
    ), ())
    stored = {day("2026-11-23"): Decimal("100"), day("2026-11-24"): Decimal("100"),
              day("2026-11-25"): Decimal("0.5"), day("2026-11-20"): Decimal("3")}
    got = compare_adjusted(yahoo, stored)
    assert (got.compared, got.beyond) == (3, 1)
    assert got.worst_date == day("2026-11-24") and got.worst_percent == Decimal("0.5")
    assert got.agrees is False
    assert compare_adjusted(yahoo, {day("2026-11-23"): Decimal("100")}).agrees is True
    nothing = compare_adjusted(yahoo, {})
    assert nothing.compared == 0 and nothing.agrees is False  # nothing compared is never "agrees"


@pytest.mark.parametrize("stored, new, differs", [
    ("100", "100.0002", False),  # 0.0002 %: the measured noise
    ("100", "100.002", True),  # 0.002 %
    ("0.5000", "0.5001", False),  # one rounding step of a small price
    ("0.5000", "0.5002", True),
    ("100", "99.998", True),
])
def test_the_tolerance_of_adr_0105(stored: str, new: str, differs: bool) -> None:
    assert beyond_tolerance(Decimal(stored), Decimal(new)) is differs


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
