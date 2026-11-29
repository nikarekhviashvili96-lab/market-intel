"""ETF end-of-day prices from Financial Modeling Prep (SPEC-0003 REQ-305; owner, 2026-11-29), run by the same job as
FRED (ingest/job.py `run`, with a fetch that returns already-parsed observations).

`https://financialmodelingprep.com/stable/historical-price-eod/dividend-adjusted?symbol=SPY&from=…&to=…&apikey=…` →
a JSON list, newest first, of `{symbol, date, adjOpen, adjHigh, adjLow, adjClose, volume}`; the stored value is
`adjClose` (dividend-adjusted close, US dollars). FMP's licence is personal to the account holder, so the source is
owner-only — never shareable with viewers (docs/domain/georgia-sources.md "ETF prices"). The key (`FMP_API_KEY`) is
never printed and never stored: error texts are built here, not taken from the HTTP library (whose messages hold the
request URL with the key), and an error body has the key replaced.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable
from decimal import Decimal

import httpx

from ingest.fred import Observation, ParsedSeries
from ingest.georgia import GeorgiaParseError, _number, _plain, _series
from ingest.job import SourceError

FMP_URL = "https://financialmodelingprep.com/stable/historical-price-eod/dividend-adjusted"
SYMBOLS = ("SPY",)  # registry id = ticker; SPY only (owner, 2026-11-29, D-032); history 13 months (ingest/job.py)
# The error text of a symbol the plan does not cover: the run is recorded as failed (the site shows it), but the job
# does not exit 1 for it — a plan limit is the owner's subscription choice, not a daily breakage to email about.
PLAN_LIMIT = "FMP plan:"

Fetch = Callable[[dt.date, dt.date], ParsedSeries]


class FmpParseError(GeorgiaParseError):
    """The answer is not FMP's price list; nothing from it may be stored."""


def parse_prices(payload: object, symbol: str) -> ParsedSeries:
    """FMP's dividend-adjusted EOD list → adjClose by date, oldest first."""
    if isinstance(payload, dict):
        message = payload.get("Error Message") or payload.get("message") or "an object, not a price list"
        raise FmpParseError(f"FMP {symbol}: {str(message)[:200]}")
    if not isinstance(payload, list):
        raise FmpParseError(f"FMP {symbol}: the answer is not a list")
    rows: list[Observation] = []
    for rec in payload:
        if not isinstance(rec, dict) or rec.get("symbol") != symbol or not isinstance(rec.get("date"), str):
            raise FmpParseError(f"FMP {symbol}: a row without this symbol or a date")
        try:
            day = dt.date.fromisoformat(rec["date"][:10])
        except ValueError:
            raise FmpParseError(f"FMP {symbol}: invalid date {rec['date'][:20]!r}") from None
        price = _number(rec.get("adjClose"), f"FMP {symbol} on {day}")
        if price <= 0:
            raise FmpParseError(f"FMP {symbol}: a price that is not positive on {day}")
        rows.append(Observation(day, _plain(price.quantize(Decimal("0.0001")))))
    return _series(rows, f"FMP {symbol}")


def fmp_fetch(client: httpx.Client, api_key: str, symbol: str) -> Fetch:
    def fetch(start: dt.date, end: dt.date) -> ParsedSeries:
        params = {"symbol": symbol, "from": start.isoformat(), "to": end.isoformat(), "apikey": api_key}
        try:
            response = client.get(FMP_URL, params=params, timeout=60)
        except httpx.HTTPError as exc:
            raise SourceError(f"FMP request failed: {type(exc).__name__}") from None
        if response.status_code == 402:  # a symbol the account's plan does not cover (free: SPY yes, QQQ no — 2026-11-29)
            reason = " ".join(response.text.replace(api_key, "[key]").split())[:200]
            raise SourceError(f"{PLAN_LIMIT} {symbol} is not in this FMP subscription (HTTP 402: {reason})")
        try:
            payload = response.json()
        except ValueError:
            raise SourceError(f"FMP answered HTTP {response.status_code} with a body that is not JSON") from None
        if isinstance(payload, dict):  # an error body: never let the key into the stored error text
            payload = {k: (v.replace(api_key, "[key]") if isinstance(v, str) else v) for k, v in payload.items()}
        elif response.status_code != 200:
            raise SourceError(f"FMP answered HTTP {response.status_code}")
        return parse_prices(payload, symbol)

    return fetch
