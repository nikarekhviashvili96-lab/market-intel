"""ETF end-of-day prices through one adapter (SPEC-0004 REQ-401–REQ-403; owner, 2026-11-29, D-033).

The job asks the adapter for every price series at once; the adapter asks its primary source (Yahoo Finance through
the `yfinance` package: one batch call, retried once for whatever is missing) and then, symbol by symbol, its fallback
(Financial Modeling Prep, ingest/fmp.py — the free plan covers SPY only). A source is a small class with one
`fetch(symbols, start, end)` method, so the primary can be swapped without touching the job.

The stored value is the close adjusted for splits and dividends, in US dollars, rounded to 4 places. Both sources are
personal-use only, so the series are owner-only (`core.sources.shareable = false`).

A symbol neither source could price is a *soft* failure: its run is recorded as failed (the site shows it as stale),
but the job does not exit 1 for it — Yahoo throttles shared runner addresses now and then, and that is no reason for a
daily failure email (owner, 2026-11-29).
"""

from __future__ import annotations

import datetime as dt
import math
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any, Protocol

import httpx

from ingest import fmp
from ingest.fred import Observation, ParsedSeries
from ingest.georgia import GeorgiaParseError, _plain, _series
from ingest.job import SourceError

# An error text that starts with this is recorded as a failed run but never makes the job exit 1.
SOFT_FAIL = "Prices:"
RETRY_PAUSE_SECONDS = 20


class PriceParseError(GeorgiaParseError):
    """A source's answer is not a price list; nothing from it may be stored."""


class PriceSource(Protocol):
    source_id: str

    def fetch(self, symbols: list[str], start: dt.date, end: dt.date) -> dict[str, ParsedSeries]:
        """Prices for the symbols the source could price; a symbol it could not is absent. Raises SourceError when
        the source could not be asked at all."""
        ...


@dataclass(frozen=True)
class PriceResult:
    """One symbol's outcome: its prices and the source they came from, or the reason there are none."""

    series: ParsedSeries | None
    source_id: str | None
    error: str | None


def parse_rows(symbol: str, rows: Iterable[tuple[object, object]], what: str) -> ParsedSeries:
    """(date, close) pairs → a series, oldest first. A missing close (NaN, None) is a day without a price and is
    skipped; a close that is not a positive number refuses the whole answer."""
    out: list[Observation] = []
    for day, close in rows:
        if close is None or (isinstance(close, float) and math.isnan(close)):
            continue
        if isinstance(day, dt.datetime):
            day = day.date()
        elif isinstance(day, str):
            try:
                day = dt.date.fromisoformat(day[:10])
            except ValueError:
                raise PriceParseError(f"{what} {symbol}: invalid date {day[:20]!r}") from None
        if not isinstance(day, dt.date):
            raise PriceParseError(f"{what} {symbol}: a row without a date")
        try:
            price = Decimal(str(close))
        except InvalidOperation:
            raise PriceParseError(f"{what} {symbol}: not a number on {day}") from None
        if not price.is_finite() or price <= 0:
            raise PriceParseError(f"{what} {symbol}: a price that is not positive on {day}")
        out.append(Observation(day, _plain(price.quantize(Decimal("0.0001")))))
    if not out:
        raise PriceParseError(f"{what} {symbol}: no prices")
    return _series(out, f"{what} {symbol}")


def frame_rows(frame: Any, symbol: str) -> list[tuple[object, object]]:
    """The (date, close) pairs of one symbol in a yfinance frame: columns (ticker, field) when several tickers were
    asked for with group_by="ticker", plain fields for one ticker. A symbol not in the frame gives no rows."""
    columns = getattr(frame, "columns", None)
    if columns is None or len(frame) == 0:
        return []
    if getattr(columns, "nlevels", 1) > 1:
        if (symbol, "Close") not in columns:
            return []
        closes = frame[(symbol, "Close")]
    elif "Close" in columns:
        closes = frame["Close"]
    else:
        return []
    return [(index.to_pydatetime() if hasattr(index, "to_pydatetime") else index, value)
            for index, value in closes.items()]


def _yfinance_download(symbols: list[str], start: dt.date, end: dt.date) -> Any:
    import yfinance  # imported here: the rest of the job (and its tests) never needs pandas

    return yfinance.download(
        symbols,
        start=start.isoformat(),
        end=(end + dt.timedelta(days=1)).isoformat(),  # yfinance's end is exclusive
        auto_adjust=True,
        actions=False,
        group_by="ticker",
        threads=False,
        progress=False,
    )


class YahooSource:
    """Yahoo Finance via yfinance: one batch call for every symbol, then one retry for the symbols still missing."""

    source_id = "yahoo"

    def __init__(
        self,
        download: Callable[[list[str], dt.date, dt.date], Any] = _yfinance_download,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._download = download
        self._sleep = sleep

    def _once(self, symbols: list[str], start: dt.date, end: dt.date) -> tuple[dict[str, ParsedSeries], str | None]:
        try:
            frame = self._download(symbols, start, end)
        except Exception as exc:  # noqa: BLE001 — a library error of any kind means "no answer"; never its text
            return {}, f"Yahoo request failed: {type(exc).__name__}"
        got: dict[str, ParsedSeries] = {}
        for symbol in symbols:
            rows = frame_rows(frame, symbol)
            if rows:
                try:
                    got[symbol] = parse_rows(symbol, rows, "Yahoo")
                except GeorgiaParseError:  # PriceParseError and the shared checks (two values for one date)
                    continue  # an empty or broken column: the symbol counts as missing and is retried
        return got, None

    def fetch(self, symbols: list[str], start: dt.date, end: dt.date) -> dict[str, ParsedSeries]:
        got, error = self._once(symbols, start, end)
        missing = [s for s in symbols if s not in got]
        if missing:
            self._sleep(RETRY_PAUSE_SECONDS)
            more, error = self._once(missing, start, end)
            got.update(more)
        if not got and error:
            raise SourceError(error)
        return got


class FmpSource:
    """Financial Modeling Prep, one request per symbol (ingest/fmp.py); a symbol outside the plan is missing."""

    source_id = "fmp"

    def __init__(self, client: httpx.Client, api_key: str) -> None:
        self._client = client
        self._key = api_key
        self.notes: dict[str, str] = {}

    def fetch(self, symbols: list[str], start: dt.date, end: dt.date) -> dict[str, ParsedSeries]:
        got: dict[str, ParsedSeries] = {}
        for symbol in symbols:
            try:
                got[symbol] = fmp.fmp_fetch(self._client, self._key, symbol)(start, end)
            except (SourceError, GeorgiaParseError) as exc:
                self.notes[symbol] = str(exc)[:160]
        return got


def fetch_prices(
    symbols: list[str], start: dt.date, end: dt.date, primary: PriceSource, fallback: PriceSource | None
) -> dict[str, PriceResult]:
    """Every symbol's prices: the primary's batch first, the fallback for what it lacked, a soft failure for the rest."""
    try:
        got = primary.fetch(symbols, start, end)
        primary_note = "no prices for it"
    except SourceError as exc:
        got, primary_note = {}, str(exc)
    results = {s: PriceResult(got[s], primary.source_id, None) for s in symbols if s in got}
    missing = [s for s in symbols if s not in got]
    if missing and fallback is not None:
        try:
            more = fallback.fetch(missing, start, end)
        except SourceError:
            more = {}
        results.update({s: PriceResult(more[s], fallback.source_id, None) for s in missing if s in more})
    for symbol in symbols:
        if symbol not in results:
            tail = "" if fallback is None else f"; {fallback.source_id}: {getattr(fallback, 'notes', {}).get(symbol, 'no prices')}"
            results[symbol] = PriceResult(None, None, f"{SOFT_FAIL} {symbol}: {primary.source_id}: {primary_note}{tail}")
    return results
