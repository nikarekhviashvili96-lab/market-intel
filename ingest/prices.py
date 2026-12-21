"""ETF end-of-day prices through one adapter (SPEC-0004 REQ-401–REQ-403; owner, 2026-11-29, D-033).

The job asks the adapter for every price series at once; the adapter asks its primary source (Yahoo Finance through
the `yfinance` package: one batch call, retried once for whatever is missing) and then, symbol by symbol, its fallback
(Financial Modeling Prep, ingest/fmp.py — the free plan covers SPY only). A source is a small class with one
`fetch(symbols, start, end)` method, so the primary can be swapped without touching the job.

The stored value is the close adjusted for splits and dividends, in the ticker's own currency in major units (SPEC-0010
REQ-1012: Yahoo's pence, South African cents and agorot are divided by 100 — `MINOR_UNITS`), rounded to 4 places. Both sources are
personal-use only, so the series are owner-only (`core.sources.shareable = false`).

A symbol neither source could price is a *soft* failure: its run is recorded as failed (the site shows it as stale),
but the job does not exit 1 for it — Yahoo throttles shared runner addresses now and then, and that is no reason for a
daily failure email (owner, 2026-11-29).
"""

from __future__ import annotations

import datetime as dt
import math
import re
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any, Protocol

import httpx

from ingest import fmp
from ingest.fred import Observation, ParsedSeries
from ingest.georgia import GeorgiaParseError, _plain, _series
from ingest.job import HISTORY_MONTHS_BY_SOURCE, BasisRow, SourceError, beyond_tolerance, months_back

# An error text that starts with this is recorded as a failed run but never makes the job exit 1.
SOFT_FAIL = "Prices:"
RETRY_PAUSE_SECONDS = 20


# Yahoo's minor-unit quote currencies → (major currency, divisor); the same table as web/lib/fx.ts MINOR_UNITS.
MINOR_UNITS: dict[str, tuple[str, int]] = {"GBp": ("GBP", 100), "GBX": ("GBP", 100), "ZAc": ("ZAR", 100),
                                           "ZAC": ("ZAR", 100), "ILA": ("ILS", 100)}


def divisor(quote_currency: str | None) -> int:
    """100 for a minor-unit quote currency (GBp, GBX, ZAc, ILA), else 1."""
    return MINOR_UNITS.get(quote_currency or "", ("", 1))[1]


def to_major(series: ParsedSeries, quote_currency: str | None) -> ParsedSeries:
    """Closes quoted in minor units → major units (12,670 GBX → 126.70 GBP); anything else is returned as it is."""
    d = divisor(quote_currency)
    if d == 1:
        return series
    return ParsedSeries(
        tuple(Observation(o.date, _plain((o.value / d).quantize(Decimal("0.0001")))) for o in series.observations),
        series.missing_dates,
    )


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
    # raw close, split ratio and dividend of the same answer; None when the source gave none (FMP has no such fields)
    basis: tuple[BasisRow, ...] | None = None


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


def frame_rows(frame: Any, symbol: str, field: str = "Close") -> list[tuple[object, object]]:
    """The (date, value) pairs of one symbol's `field` in a yfinance frame: columns (ticker, field) when several
    tickers were asked for with group_by="ticker", plain fields for one ticker. A symbol (or a field) not in the
    frame gives no rows."""
    columns = getattr(frame, "columns", None)
    if columns is None or len(frame) == 0:
        return []
    if getattr(columns, "nlevels", 1) > 1:
        if (symbol, field) not in columns:
            return []
        values = frame[(symbol, field)]
    elif field in columns:
        values = frame[field]
    else:
        return []
    return [(index.to_pydatetime() if hasattr(index, "to_pydatetime") else index, value)
            for index, value in values.items()]


# ------------------------------------------------- the price basis (SPEC-0015 REQ-1513; ADR-0105 decision 3)

BASIS_FIELDS = ("Close", "Adj Close", "Dividends", "Stock Splits")
_FOUR_PLACES = Decimal("0.0001")
_DIVIDEND_PLACES = Decimal("0.000001")
_RATIO_PLACES = Decimal("0.0000000001")


def _absent(value: object) -> bool:
    return value is None or (isinstance(value, float) and math.isnan(value))


def _figure(value: object, what: str) -> Decimal:
    """A frame cell → a finite number that is not negative, or the whole answer is refused."""
    try:
        number = Decimal(str(value))
    except InvalidOperation:
        raise PriceParseError(f"{what}: not a number") from None
    if not number.is_finite() or number < 0:
        raise PriceParseError(f"{what}: not a number that can be stored")
    return number


def parse_basis(symbol: str, frame: Any) -> tuple[ParsedSeries, tuple[BasisRow, ...]]:
    """One symbol of a yfinance frame asked with auto_adjust=False, actions=True → its adjusted closes (`Adj Close`,
    what the job has always stored) and, for the same dates, the price basis:

    - raw close: the price quoted on the day. Yahoo's `Close` is already divided by every later split, so it is
      multiplied back by the ratios of the splits after that day (a `Close` of 100 before a 2:1 split is 200);
    - split ratio: `Stock Splits` on the ex-date (2.0 for 2:1, 0.5 for a 1-for-2 reverse split), 1 elsewhere;
    - dividend: `Dividends` on the ex-date as Yahoo gives it, 0 elsewhere.

    A split or dividend dated on a day without a close goes to the next day that has one (several add up: ratios
    multiply, dividends sum); one after the last priced day is not stored yet, but the raw closes before it count it.
    Refused as a whole (PriceParseError — nothing of the ticker may be stored): a missing column, a day with only
    one of the two closes, an event that is not a number or is negative."""
    what = f"Yahoo {symbol}"
    columns = {field: frame_rows(frame, symbol, field) for field in BASIS_FIELDS}
    for field, cells in columns.items():
        if not cells:
            raise PriceParseError(f"{what}: the answer has no {field!r} column")
    days: list[dt.date] = []
    for index, _ in columns["Close"]:
        day = index.date() if isinstance(index, dt.datetime) else index
        if not isinstance(day, dt.date):
            raise PriceParseError(f"{what}: a row without a date")
        days.append(day)
    order = sorted(range(len(days)), key=lambda i: days[i])
    if any(days[a] == days[b] for a, b in zip(order, order[1:])):
        raise PriceParseError(f"{what}: a date appears twice")

    priced: list[tuple[dt.date, Decimal, object, Decimal, Decimal]] = []  # day, Close, Adj Close, ratio, dividend
    ratio, dividend = Decimal(1), Decimal(0)  # events waiting for the next day that has a close
    for i in order:
        close, adjusted, paid, split = (columns[field][i][1] for field in BASIS_FIELDS)
        if _absent(close) != _absent(adjusted):
            raise PriceParseError(f"{what}: only one of the raw and the adjusted close on {days[i]}")
        if _absent(close) and _absent(paid) and _absent(split):
            continue  # a day this exchange was closed, in a batch with other exchanges' tickers
        if _absent(paid) or _absent(split):
            raise PriceParseError(f"{what}: no dividend or split figure on {days[i]}")
        dividend += _figure(paid, f"{what} dividend on {days[i]}")
        factor = _figure(split, f"{what} split on {days[i]}")
        if factor != 0:  # Yahoo writes 0.0 on a day without a split
            ratio *= factor
        if _absent(close):
            continue
        price = _figure(close, f"{what} close on {days[i]}")
        if price <= 0:
            raise PriceParseError(f"{what}: a price that is not positive on {days[i]}")
        priced.append((days[i], price, adjusted, ratio, dividend))
        ratio, dividend = Decimal(1), Decimal(0)

    rows: list[BasisRow] = []
    later = ratio  # the product of every split after the day being written; starts with a split still waiting
    for day, price, _, day_ratio, day_dividend in reversed(priced):
        rows.append(BasisRow(day, _plain((price * later).quantize(_FOUR_PLACES)),
                             _plain(day_ratio.quantize(_RATIO_PLACES)), _plain(day_dividend.quantize(_DIVIDEND_PLACES))))
        later *= day_ratio
    rows.reverse()
    series = parse_rows(symbol, [(day, adjusted) for day, _, adjusted, _, _ in priced], "Yahoo")
    return series, tuple(rows)


def basis_to_major(rows: tuple[BasisRow, ...], quote_currency: str | None) -> tuple[BasisRow, ...]:
    """Raw closes and dividends quoted in minor units → major units, like the adjusted closes (`to_major`); a split
    ratio has no unit. Anything else is returned as it is."""
    d = divisor(quote_currency)
    if d == 1:
        return rows
    return tuple(
        BasisRow(r.observation_date, _plain((r.raw_close / d).quantize(_FOUR_PLACES)), r.split_ratio,
                 _plain((r.dividend / d).quantize(_DIVIDEND_PLACES)))
        for r in rows
    )


# ------------------------------------------------- which dates' sessions have closed (the price basis only)

# The end of the regular session in UTC at the time of year it is latest (winter time: summer time ends it an hour
# earlier in UTC, a half-day earlier still), by Yahoo symbol form. Read from Yahoo's own chart metadata
# (`currentTradingPeriod.regular.end`) on 2026-12-21: SPY 16:00 America/New_York = 21:00 UTC, VOD.L 16:30
# Europe/London = 16:30 UTC. An exchange is added here only with such a reading; until then it gets the default.
_US_LISTING = re.compile(r"[A-Z]{1,5}")  # no suffix: a US listing. A class share (BRK-B) gets the default below
SESSION_END_UTC: dict[str, dt.time] = {"": dt.time(21, 0), ".L": dt.time(16, 30)}
# the closing auction, Yahoo's delay for an exchange it quotes late and the consolidated US close all fit in it
SETTLE_MARGIN = dt.timedelta(minutes=60)


def settled_through(symbol: str, now: dt.datetime) -> dt.date:
    """The last date whose price-basis row may be stored for `symbol` at `now`: the bar of a later date may still be
    a session in progress, whose `Close` is the price so far and moves from one download to the next.

    Today (the UTC date of `now`) counts once the exchange's regular session has ended and `SETTLE_MARGIN` has
    passed — for the symbol forms in `SESSION_END_UTC`. For every other symbol (another exchange, an index, a
    currency pair, a coin, anything unrecognised) only a date that is over in UTC counts: no regular session of a
    calendar date runs past that date's midnight UTC — the latest, the Americas', end by about 21:00–22:00 UTC, and
    an Asia-Pacific session that opens late in the UTC day carries the next day's date. The cost of the default is
    one day: the row of date D is stored by the first run after D has ended in UTC.

    A holiday has no bar, so nothing is held or stored for it; on a half-day the row is stored at the usual hour."""
    if now.tzinfo is None:
        raise ValueError("settled_through needs a clock with a time zone")
    now = now.astimezone(dt.timezone.utc)
    today = now.date()
    if _US_LISTING.fullmatch(symbol):
        end = SESSION_END_UTC[""]
    else:
        end = SESSION_END_UTC.get(symbol[symbol.rfind("."):]) if "." in symbol else None
    if end is not None and now >= dt.datetime.combine(today, end, dt.timezone.utc) + SETTLE_MARGIN:
        return today
    return today - dt.timedelta(days=1)


@dataclass(frozen=True)
class AdjustedComparison:
    """Yahoo's adjusted closes against the stored ones of another source (FMP), on the dates both have."""

    compared: int
    beyond: int  # dates where the two differ by more than ADR-0105's tolerance
    worst_date: dt.date | None
    worst_percent: Decimal | None  # the largest difference, in percent of the stored figure

    @property
    def agrees(self) -> bool:
        """Only a comparison that saw at least one date and found none beyond the tolerance."""
        return self.compared > 0 and self.beyond == 0


def compare_adjusted(yahoo: ParsedSeries, stored: dict[dt.date, Decimal]) -> AdjustedComparison:
    """The owner's answer 2 (PLAN-0003, 2026-12-20): a ticker whose stored adjusted closes come from FMP gets its raw
    closes from Yahoo, so two sources meet in one formula. This measures how far their adjusted closes are apart; a
    ticker beyond the tolerance is reported with the size of the gap — it decides nothing and changes nothing."""
    compared = beyond = 0
    worst_date: dt.date | None = None
    worst = Decimal(-1)
    for o in yahoo.observations:
        old = stored.get(o.date)
        if old is None or old <= 0:
            continue
        compared += 1
        beyond += beyond_tolerance(old, o.value)
        percent = abs(o.value - old) / old * 100
        if percent > worst:
            worst, worst_date = percent, o.date
    if not compared:
        return AdjustedComparison(0, 0, None, None)
    return AdjustedComparison(compared, beyond, worst_date, _plain(worst.quantize(_DIVIDEND_PLACES)))


def _yfinance_download(symbols: list[str], start: dt.date, end: dt.date) -> Any:
    import yfinance  # imported here: the rest of the job (and its tests) never needs pandas

    return yfinance.download(
        symbols,
        start=start.isoformat(),
        end=(end + dt.timedelta(days=1)).isoformat(),  # yfinance's end is exclusive
        auto_adjust=False,  # `Close` not adjusted for dividends beside `Adj Close` (REQ-1513)
        actions=True,  # the `Dividends` and `Stock Splits` columns
        group_by="ticker",
        threads=False,
        progress=False,
    )


class YahooSource:
    """Yahoo Finance via yfinance: one batch call for every symbol, then one retry for the symbols still missing.
    `fetch` returns the adjusted closes; the price basis of the same answer is kept in `basis`, by symbol."""

    source_id = "yahoo"

    def __init__(
        self,
        download: Callable[[list[str], dt.date, dt.date], Any] = _yfinance_download,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._download = download
        self._sleep = sleep
        self.basis: dict[str, tuple[BasisRow, ...]] = {}

    def _once(self, symbols: list[str], start: dt.date, end: dt.date) -> tuple[dict[str, ParsedSeries], str | None]:
        try:
            frame = self._download(symbols, start, end)
        except Exception as exc:  # noqa: BLE001 — a library error of any kind means "no answer"; never its text
            return {}, f"Yahoo request failed: {type(exc).__name__}"
        got: dict[str, ParsedSeries] = {}
        for symbol in symbols:
            try:
                got[symbol], self.basis[symbol] = parse_basis(symbol, frame)
            except GeorgiaParseError:  # PriceParseError and the shared checks (two values for one date)
                continue  # absent, empty or incomplete: the symbol counts as missing and is retried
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
        # FMP's terms restrict accumulating its data: never more than its 13 months, even for a tracked ticker whose
        # 10 years Yahoo could not give (SPEC-0005; job.HISTORY_MONTHS_BY_SOURCE)
        start = max(start, months_back(end, HISTORY_MONTHS_BY_SOURCE["fmp"]))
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
    # The price basis rides with the primary's (Yahoo's) answer. Every price series is asked there first, whatever its
    # registry source — so a ticker with FMP-supplied adjusted closes (SPY's rows of before 2026-11-29 and of any day
    # Yahoo failed) gets its raw close, split and dividend from Yahoo (PLAN-0003, the owner's answer 2); a ticker only
    # the fallback priced in this run has none.
    basis = getattr(primary, "basis", {})
    results = {s: PriceResult(got[s], primary.source_id, None, basis.get(s)) for s in symbols if s in got}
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


# ---------------------------------------------------------------- quote fields (SPEC-0005 REQ-501, REQ-506)

QUOTE_TYPES = ("EQUITY", "ETF", "MUTUALFUND")


@dataclass(frozen=True)
class Quote:
    """What the adjusted history cannot give: the name, currency and type, market cap and the 52-week range, as
    Yahoo quotes them. A field Yahoo did not give (an ETF has no market cap) is None."""

    name: str | None
    currency: str | None
    quote_type: str | None
    market_cap: Decimal | None
    low_52w: Decimal | None
    high_52w: Decimal | None
    category: str | None = None  # an ETF's fund category ("Intermediate Core Bond"); SPEC-0007's default asset class
    exchange: str | None = None  # "LSE", "JPX" (SPEC-0010 REQ-1011)
    country: str | None = None  # a company's country ("United Kingdom"); the default asset class reads it (REQ-1016)
    website: str | None = None  # a company's own site ("https://lionfinancegroup.uk"): ties its logo to it (docs/domain/logos.md)
    fund_family: str | None = None  # a fund's issuer ("Vanguard Group (Ireland) Limited"): the fund's logo


def _positive(value: object) -> Decimal | None:
    if isinstance(value, bool) or not isinstance(value, (int, float, str, Decimal)):
        return None
    try:
        number = Decimal(str(value))
    except InvalidOperation:
        return None
    return number if number.is_finite() and number > 0 else None


def _text(value: object, limit: int) -> str | None:
    return value.strip()[:limit] or None if isinstance(value, str) else None


def _website(value: object) -> str | None:
    """An http(s) address of at most 200 characters, else None (the column refuses anything else)."""
    text = value.strip() if isinstance(value, str) else ""
    return text if len(text) <= 200 and re.match(r"(?i)^https?://[^\s/]+\.[^\s]+$", text) else None


def parse_quote(info: object) -> Quote | None:
    """A yfinance `Ticker.info` dict → the quote fields; anything that is not a dict with at least one field → None."""
    if not isinstance(info, dict):
        return None
    quote = Quote(
        name=_text(info.get("longName"), 200) or _text(info.get("shortName"), 200),
        currency=_text(info.get("currency"), 8),
        quote_type=_text(info.get("quoteType"), 20),
        market_cap=_positive(info.get("marketCap")),
        low_52w=_positive(info.get("fiftyTwoWeekLow")),
        high_52w=_positive(info.get("fiftyTwoWeekHigh")),
        category=_text(info.get("category"), 80),
        exchange=_text(info.get("exchange"), 20),
        country=_text(info.get("country"), 60),
        website=_website(info.get("website")),
        fund_family=_text(info.get("fundFamily"), 100),
    )
    return quote if any(v is not None for v in vars(quote).values()) else None


def _yfinance_info(symbol: str) -> object:
    import yfinance  # imported here: the rest of the job (and its tests) never needs pandas

    return yfinance.Ticker(symbol).info


def fetch_quotes(symbols: list[str], info: Callable[[str], object] = _yfinance_info) -> dict[str, Quote]:
    """Each symbol's quote fields; a symbol Yahoo did not answer for is left out (the page keeps the last stored ones)."""
    got: dict[str, Quote] = {}
    for symbol in symbols:
        try:
            quote = parse_quote(info(symbol))
        except Exception:  # noqa: BLE001 — a library error of any kind means "no answer"; never its text
            continue
        if quote is not None:
            got[symbol] = quote
    return got


def store_quotes(conn: Any, quotes: dict[str, Quote], as_of: dt.datetime, source_id: str = "yahoo") -> int:
    """One markets.quotes row per symbol (append-only); returns how many were written. The 52-week range is stored in
    major units like the closes (Yahoo gives it in the quote currency); market cap already comes in major units
    (BGEO.L, 2026-12-11: GBp quote, cap 5,327,680,512 GBP)."""

    def major(v: Decimal | None, q: Quote) -> Decimal | None:
        return None if v is None else _plain((v / divisor(q.currency)).quantize(Decimal("0.0001")))

    rows = [
        (symbol, as_of, source_id, q.name, q.currency, q.quote_type, q.market_cap, major(q.low_52w, q),
         major(q.high_52w, q), q.category, q.exchange, q.country, q.website, q.fund_family)
        for symbol, q in sorted(quotes.items())
    ]
    if rows:
        with conn.transaction():
            with conn.cursor() as cur:
                cur.executemany(
                    "insert into markets.quotes (series_id, as_of, source_id, name, currency, quote_type, market_cap,"
                    " low_52w, high_52w, category, exchange, country, website, fund_family)"
                    " values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    rows,
                )
    return len(rows)


# ------------------------------------------------------------------ logo profiles (owner, 2026-12-12: logos at Add)

Profile = tuple[str | None, str | None]  # (website, fund_family)


def profile_of(quote: Quote) -> Profile:
    return (quote.website, quote.fund_family)


def missing_profiles(conn: Any, price_sources: Iterable[str], tracked: set[str]) -> list[str]:
    """The price series with neither a website nor a fund family on their registry row, that a page shows: a shared
    ticker (Overview, Markets) or a tracked owner-only one; never an index (Yahoo has no profile for one)."""
    rows = conn.execute(
        "select id, owner_only from core.series where source_id = any(%s) and website is null and fund_family is null"
        " and coalesce(instrument_type, '') <> 'INDEX' and left(id, 1) <> '^' order by id",
        (list(price_sources),),
    ).fetchall()
    return [sid for sid, owner_only in rows if not owner_only or sid in tracked]


def store_profiles(conn: Any, profiles: dict[str, Profile]) -> int:
    """Each ticker's logo profile on its registry row (core.series.website / fund_family — the only columns the job may
    change there): a value Yahoo gave replaces the stored one, a value it did not give keeps it. Returns how many rows
    changed."""
    changed = 0
    with conn.transaction():
        with conn.cursor() as cur:
            for symbol, (website, family) in sorted(profiles.items()):
                website = _website(website)
                family = _text(family, 100)
                if not website and not family:
                    continue
                cur.execute(
                    "update core.series set website = coalesce(%s, website), fund_family = coalesce(%s, fund_family)"
                    " where id = %s and (website is distinct from coalesce(%s, website)"
                    " or fund_family is distinct from coalesce(%s, fund_family))",
                    (website, family, symbol, website, family),
                )
                changed += max(cur.rowcount, 0)
    return changed


def fill_profiles(
    conn: Any,
    price_sources: Iterable[str],
    tracked: set[str],
    known: dict[str, Quote],
    info: Callable[[str], object] = _yfinance_info,
) -> tuple[int, int]:
    """Keep the profiles this run's quotes gave, and ask Yahoo for every shown price series still without one (the
    backfill: shared tickers never get a quote row). Returns (rows changed, price series still without a profile)."""
    sources = list(price_sources)
    profiles = {sid: profile_of(q) for sid, q in known.items()}
    ask = [sid for sid in missing_profiles(conn, sources, tracked) if sid not in profiles]
    profiles.update({sid: profile_of(q) for sid, q in fetch_quotes(ask, info).items()})
    changed = store_profiles(conn, profiles)
    return changed, len(missing_profiles(conn, sources, tracked))
