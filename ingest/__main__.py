"""`python -m ingest` — the daily job (PLAN-0001 T5, SPEC-0002 REQ-103; run by `.github/workflows/ingest.yml`).

Runs every series in the registry of the FRED, NBG, Geostat and price sources (`core.series`), one after another; one
run record per series. FRED series go through ingest/job.py's FRED fetch, the Georgia ones through ingest/georgia.py
(SPEC-0003), the ECB's euro reference rates through ingest/ecb.py (SPEC-0010: the FX fallback for a currency NBG does
not publish), the prices through the price adapter ingest/prices.py (SPEC-0004: Yahoo Finance in one batch, FMP as
fallback; SPEC-0010: in the ticker's own currency, minor units divided to major). Then News (Finnhub) and the Regulatory Radar (regulators' feeds) through ingest/feeds.py, and the CFTC's
weekly Commitments of Traders through ingest/cot.py (SPEC-0009).

`python -m ingest --backfill` (SPEC-0005 REQ-503; the site starts it through `workflow_dispatch` when the owner adds a
ticker): only the tracked tickers (the owner's Watchlist and portfolios, `portfolio.tracked_symbols`) that do not yet
have their 10 years, and their quote fields — no FRED, NBG, Geostat, News or Radar, so the FRED key is not needed.
`python -m ingest --feeds-only` (SPEC-0008 REQ-810, the digest's Regenerate; SPEC-0013: the feeds run every 2 hours):
News (Global, AI, Georgia) and the Regulatory Radar only — no prices, FRED, NBG or Geostat, so the digest is rebuilt
from the latest headlines while prices stay at the last close. `python -m ingest --no-feeds` (SPEC-0013: once a day
after the US close): prices, FRED, NBG, Geostat, the Pension Fund and the CFTC — everything but the feeds.
`python -m ingest --compare-fmp-adjusted` (PLAN-0003 T7, the owner's answer 2): reads only — for each ticker with an FMP
price series, whether Yahoo serves it and how far Yahoo's adjusted closes are from the stored FMP ones; stores nothing.

Tracked tickers keep 10 years in the daily run too and get their quote fields; an owner-only ticker no longer tracked
is not fetched.

Logo profiles (owner, 2026-12-12): every run — the daily one and a backfill — keeps each shown price series' website and
fund family on its registry row (core.series), from this run's quotes and, for a row still without one, from Yahoo
(prices.fill_profiles). The site keeps the profile there at Add itself; this fills the rest and keeps it fresh.

Privacy (REQ-508): this repository is public, so its Actions logs are public. An owner-only ticker is never printed
by name — it appears as "a private ticker" — and the site never sends ticker names to the workflow; yfinance's own
error log is silenced for the same reason.

Environment: `FRED_API_KEY` and `INGEST_DATABASE_URL` (GitHub Secrets; never printed); `FMP_API_KEY` and
`FINNHUB_API_KEY` are optional — without them the FMP fallback, or the News source, is skipped with a note.

Exit 0 when every series' run says `success`, 1 when one says `failed` or the database cannot be reached, 2 when
configuration is missing. Prices that neither Yahoo nor FMP could give, a symbol outside the FMP plan, and every News
or Radar failure are recorded as failed runs and printed as notes, but never make the job exit 1 (owner, 2026-11-29).
"""

from __future__ import annotations

import argparse
import datetime as dt
import logging
import os
import sys
from collections.abc import Callable
from typing import Any

import httpx
import psycopg

from ingest import cot, ecb, feeds, fmp, georgia, prices
from ingest.job import Sourced, SourceError, fred_fetch, history_start, run, run_start

FRED_SOURCES = ("fred", "fred-third-party")
GEORGIA_SOURCES = ("nbg", "geostat", "pfg")  # pfg: the Pension Fund of Georgia (SPEC-0012)
ECB_SOURCES = ("ecb",)  # the euro reference rates: the FX fallback for a currency NBG lacks (SPEC-0010 REQ-1013)
PRICE_SOURCES = ("yahoo", "fmp")
PRIVATE = "a private ticker"

# (id, source, owner_only, oldest stored date)
Row = tuple[str, str, bool, "dt.date | None"]


def tracked_symbols(conn: psycopg.Connection) -> set[str]:
    """The tickers in the owner's Watchlist and portfolios — names only (portfolio.tracked_symbols)."""
    return {r[0] for r in conn.execute("select symbol from portfolio.tracked_symbols").fetchall()}


def needs_history(today: dt.date, source: str, oldest: dt.date | None) -> bool:
    """A tracked ticker without its 10 years: nothing stored, or (a Markets ETF just added) only 13 months."""
    return run_start(today, "Daily", oldest, source, True) == history_start(today, "Daily", source, True)


def select_series(rows: list[Row], tracked: set[str], backfill: bool, today: dt.date) -> list[tuple[str, str]]:
    """Which registry rows this run fetches. Daily run: every row except an owner-only ticker no longer tracked.
    Backfill run: only tracked price series that do not yet have their 10 years, and the exchange-rate series a new
    currency brought that have nothing stored yet (SPEC-0010 REQ-1013)."""
    if not backfill:
        return [(sid, src) for sid, src, owner_only, _ in rows if not owner_only or sid in tracked]
    return [
        (sid, src)
        for sid, src, _, oldest in rows
        if (src in PRICE_SOURCES and sid in tracked and needs_history(today, src, oldest))
        or (oldest is None and (georgia.FX_ID.match(sid) or ecb.SERIES_ID.match(sid)))
    ]


def logo_profiles(conn: Any, tracked: set[str], quotes: dict[str, prices.Quote]) -> None:
    """The logo profiles on the registry rows (owner, 2026-12-12): this run's quotes, then Yahoo for every shown price
    series still without one. Counts only in the public log (REQ-508); never a reason to exit 1."""
    try:
        changed, left = prices.fill_profiles(conn, PRICE_SOURCES, tracked, quotes)
    except Exception as exc:  # noqa: BLE001 — a logo is never worth a failed run; the type only, never the text
        print(f"logo profiles: skipped ({type(exc).__name__})")
        return
    print(f"logo profiles: {changed} rows changed; {left} price series still without one (their logo: FMP or initials)")


def label(series_id: str, owner_only: set[str]) -> str:
    """What the public log may say about a series."""
    return PRIVATE if series_id in owner_only else series_id


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # L-001
    logging.getLogger("yfinance").setLevel(logging.CRITICAL + 1)  # its failure lines name tickers (REQ-508)
    parser = argparse.ArgumentParser(prog="python -m ingest")
    parser.add_argument("--backfill", action="store_true", help="only tracked tickers still without their 10 years")
    parser.add_argument("--feeds-only", action="store_true", help="only News and the Radar (the digest's Regenerate)")
    parser.add_argument("--no-feeds", action="store_true",
                        help="prices, macro and the CFTC only — no News, AI or Radar (SPEC-0013: the feeds run every 2 h)")
    parser.add_argument("--fresh-minutes", type=int, default=0,
                        help="with --feeds-only: skip when News was fetched less than this many minutes ago")
    parser.add_argument("--compare-fmp-adjusted", action="store_true",
                        help="read-only: Yahoo's adjusted closes against the stored FMP ones (PLAN-0003 T7)")
    args = parser.parse_args(argv)
    if args.compare_fmp_adjusted:
        return compare_fmp_adjusted(os.environ.get("INGEST_DATABASE_URL", "").strip())
    backfill = args.backfill
    api_key = os.environ.get("FRED_API_KEY", "").strip()
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    fmp_key = os.environ.get("FMP_API_KEY", "").strip()
    finnhub_key = os.environ.get("FINNHUB_API_KEY", "").strip()
    if args.feeds_only:
        return feeds_only(url, finnhub_key, args.fresh_minutes)
    needed = [("INGEST_DATABASE_URL", url)] if backfill else [("FRED_API_KEY", api_key), ("INGEST_DATABASE_URL", url)]
    missing = [name for name, value in needed if not value]
    if missing:
        print(f"not set: {', '.join(missing)}", file=sys.stderr)
        return 2
    try:
        conn = psycopg.connect(url, autocommit=True, connect_timeout=20)
    except psycopg.OperationalError as exc:
        print(f"database connect failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    print_dispatches(conn)
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    failed: list[str] = []
    notes: list[str] = []
    with conn, httpx.Client() as client:
        registry: list[Row] = conn.execute(
            "select s.id, s.source_id, s.owner_only,"
            " (select min(o.observation_date) from markets.observations o where o.series_id = s.id)"
            " from core.series s where s.source_id = any(%s) order by s.id",
            (list(FRED_SOURCES + GEORGIA_SOURCES + ECB_SOURCES + PRICE_SOURCES),),
        ).fetchall()
        # Yahoo's quote currency per ticker: a minor unit (GBp, ZAc, ILA) is divided by 100 before storing (REQ-1012)
        quoted_in = dict(conn.execute(
            "select id, quote_currency from core.series where quote_currency is not null").fetchall())
        owner_only = {sid for sid, _, private, _ in registry if private}
        oldest_of = {sid: oldest for sid, _, _, oldest in registry}
        tracked = tracked_symbols(conn)
        today = now().date()
        rows = select_series(registry, tracked, backfill, today)
        series_ids = [r[0] for r in rows]
        if backfill and not series_ids:
            print("nothing to backfill")
            logo_profiles(conn, tracked, {})
            return 0

        # Prices: one batch per distinct start date — a tracked ticker without its 10 years asks for them, the rest
        # only for the recent window (each series' run then keeps its own window)
        starts: dict[dt.date, list[str]] = {}
        # the same window each series' own run computes (ingest/job.py run): 30 days back, or the ticker's latest
        # stored date when that is earlier (ADR-0105 decision 4: no ex-date falls between two runs after an outage)
        newest_of = dict(conn.execute(
            "select o.series_id, max(o.observation_date) from markets.observations o join core.series s"
            " on s.id = o.series_id where s.source_id = any(%s) group by o.series_id",
            (list(PRICE_SOURCES),),
        ).fetchall())
        for sid, source in rows:
            if source in PRICE_SOURCES:
                start = run_start(today, "Daily", oldest_of[sid], source, sid in tracked, newest_of.get(sid))
                starts.setdefault(start, []).append(sid)
        price_results: dict[str, prices.PriceResult] = {}
        if starts:
            if not fmp_key:
                print("FMP_API_KEY not set: no FMP fallback for prices")
            fallback = prices.FmpSource(client, fmp_key) if fmp_key else None
            for start, symbols in sorted(starts.items()):
                price_results.update(prices.fetch_prices(symbols, start, today, prices.YahooSource(), fallback))
            for sid, res in price_results.items():
                if res.series is not None and res.source_id == "yahoo":  # FMP's free plan has US tickers only
                    price_results[sid] = prices.PriceResult(
                        prices.to_major(res.series, quoted_in.get(sid)), res.source_id, res.error,
                        None if res.basis is None else prices.basis_to_major(res.basis, quoted_in.get(sid)))

        for series_id, source_id in rows:
            if source_id in FRED_SOURCES:
                fetch = fred_fetch(client, api_key, series_id)
            elif source_id in PRICE_SOURCES:
                fetch = _price_fetch(price_results[series_id])
            elif source_id in ECB_SOURCES:
                fetch = ecb.fetch_for(client, series_id)
            else:
                fetch = georgia.fetch_for(client, series_id)
            result = run(conn, fetch, now, series_id, series_id in tracked)
            count, newest = conn.execute(
                "select count(*), max(observation_date) from markets.observations_latest where series_id = %s",
                (series_id,),
            ).fetchone()
            start, end = result.window
            via = ""
            if source_id in PRICE_SOURCES and price_results[series_id].source_id:
                via = f" via {price_results[series_id].source_id}"
            name = label(series_id, owner_only)
            print(
                f"{name}: {result.result}{via}, window {start} .. {end}, rows added {result.rows_added};"
                f" {count} dates stored, newest {newest}"
            )
            if result.result != "success":
                error = result.error or ""
                # a price error names its symbol: an owner-only one is kept to the database's run record
                shown = error if series_id not in owner_only else error.split(":", 1)[0] + ": (details in the run record)"
                print(f"{name} error: {shown}", file=sys.stderr)
                if error.startswith((fmp.PLAN_LIMIT, prices.SOFT_FAIL)):
                    notes.append(name)  # recorded as failed in core.job_runs; not a reason to exit 1
                else:
                    failed.append(name)

        # Quote fields for this run's tracked tickers (soft: a ticker Yahoo did not answer keeps its last stored ones)
        quoted = sorted(sid for sid, source in rows if source in PRICE_SOURCES and sid in tracked)
        quotes: dict[str, prices.Quote] = {}
        if quoted:
            quotes = prices.fetch_quotes(quoted)
            written = prices.store_quotes(conn, quotes, now())
            print(f"quotes: {written} of {len(quoted)} tickers")
            if written < len(quoted):
                notes.append("quotes")
        logo_profiles(conn, tracked, quotes)

        if not backfill and not args.no_feeds:  # a backfill run has no News and no Radar; --no-feeds neither
            if not finnhub_key:
                print("FINNHUB_API_KEY not set: News is skipped")
            for fr in feeds.run_all(conn, client, finnhub_key, now):
                print(f"{fr.source_id}: {fr.result}, items added {fr.rows_added}")
                if fr.result != "success":
                    print(f"{fr.source_id} note: {fr.error}")
                    notes.append(fr.source_id)
        if not backfill:
            # CFTC Commitments of Traders (SPEC-0009): weekly, public; a failure is a note like a feed's
            result, added, error = cot.run(conn, client, now)
            print(f"cftc: {result}, reports added {added}")
            if result != "success":
                print(f"cftc note: {error}")
                notes.append("cftc")

    print(f"{len(series_ids)} series, {len(failed)} failed{': ' + ', '.join(failed) if failed else ''}")
    if notes:
        print(f"{len(notes)} with a note (recorded as failed, not a job failure): {', '.join(notes)}")
    return 1 if failed or not series_ids else 0


# when News was last stored: the job's role reads markets.feed_items, not the run log (least privilege). A fetch that
# added nothing leaves this older, so the next Regenerate fetches again — never fresher than the truth.
SQL_LAST_NEWS = "select max(as_of) from markets.feed_items where source_id = 'finnhub'"


SQL_RECENT_DISPATCHES = "select at, workflow, part, outcome from scheduler.recent_dispatches(6)"


def dispatch_lines(rows: list[tuple[dt.datetime, str, str | None, str]]) -> list[str]:
    """The schedule's last dispatches for the public log (ADR-0103): time, workflow, part and GitHub's answer only."""
    if not rows:
        return ["scheduler: no dispatch logged yet"]
    return [f"scheduler: {at:%Y-%m-%d %H:%M} UTC {workflow}{f' {part}' if part else ''}: {outcome}"
            for at, workflow, part, outcome in rows]


def print_dispatches(conn: psycopg.Connection) -> None:
    """Never fails the run: before the migration lands, or on any database doubt, it says so in one line."""
    try:
        rows = conn.execute(SQL_RECENT_DISPATCHES).fetchall()
    except Exception as exc:  # noqa: BLE001 — a log line about the schedule must never stop the run
        print(f"scheduler: the dispatch log could not be read ({type(exc).__name__})")
        return
    for line in dispatch_lines(rows):
        print(line)


def feeds_only(url: str, finnhub_key: str, fresh_minutes: int = 0) -> int:
    """News and the Radar, nothing else. A feed failure is a note, as in the daily run; only a missing database fails.
    With `fresh_minutes`, a fetch younger than that is reused (SPEC-0008 REQ-813: a Regenerate soon after another)."""
    if not url:
        print("not set: INGEST_DATABASE_URL", file=sys.stderr)
        return 2
    try:
        conn = psycopg.connect(url, autocommit=True, connect_timeout=20)
    except psycopg.OperationalError as exc:
        print(f"database connect failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    print_dispatches(conn)
    if not finnhub_key:
        print("FINNHUB_API_KEY not set: News is skipped")
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    notes = 0
    if fresh_minutes > 0:
        last = conn.execute(SQL_LAST_NEWS).fetchone()[0]
        if last is not None and now() - last < dt.timedelta(minutes=fresh_minutes):
            age = int((now() - last).total_seconds() // 60)
            print(f"feeds only: News was fetched {age} min ago (under {fresh_minutes}): skipped")
            conn.close()
            return 0
    started = now()
    with conn, httpx.Client() as client:
        for fr in feeds.run_all(conn, client, finnhub_key, now):
            print(f"{fr.source_id}: {fr.result}, items added {fr.rows_added}")
            if fr.result != "success":
                print(f"{fr.source_id} note: {fr.error}")
                notes += 1
    took = (now() - started).total_seconds()
    print(f"feeds only: {notes} with a note (recorded as failed, not a job failure); {took:.1f} s")
    return 0


def _price_fetch(result: prices.PriceResult) -> Callable[[dt.date, dt.date], Sourced]:
    """The batch's answer for one symbol, handed to ingest/job.py's run like any other fetch."""

    def fetch(start: dt.date, end: dt.date) -> Sourced:
        if result.series is None or result.source_id is None:
            raise SourceError(result.error or f"{prices.SOFT_FAIL} no prices")
        return Sourced(result.series, result.source_id, result.basis)

    return fetch


# ------------------------------------- Yahoo's adjusted closes against the stored FMP ones (PLAN-0003 T7, answer 2)

SQL_FMP_PRICED = (
    "select s.id, s.owner_only, s.quote_currency from core.series s"
    " where s.source_id = 'fmp'"
    " or exists (select 1 from markets.observations_latest o where o.series_id = s.id and o.source_id = 'fmp')"
    " order by s.id"
)
SQL_FMP_STORED = (
    "select observation_date, value from markets.observations_latest where series_id = %s and source_id = 'fmp'"
)


def fmp_comparison_lines(
    stored: dict[str, dict[dt.date, Any]],
    yahoo: dict[str, Any],
    owner_only: set[str],
) -> list[str]:
    """One line per ticker whose registry source is FMP or whose newest stored adjusted closes came from FMP:
    whether Yahoo serves it and how far Yahoo's adjusted closes are from the stored FMP ones. An owner-only ticker is
    not named and its worst date is left out (REQ-508). `yahoo`: each ticker's adjusted closes, absent when Yahoo
    did not serve it."""
    lines: list[str] = []
    for sid in sorted(stored):
        name = label(sid, owner_only)
        if sid not in yahoo:
            lines.append(f"{name}: Yahoo does not serve it: stays 'adjusted basis unavailable'")
            continue
        got = prices.compare_adjusted(yahoo[sid], stored[sid])
        if not got.compared:
            lines.append(f"{name}: Yahoo serves it; no stored FMP adjusted close on a date Yahoo has: nothing compared")
            continue
        on = "" if sid in owner_only else f" on {got.worst_date}"
        verdict = ("within the tolerance" if got.agrees
                   else f"BEYOND the tolerance on {got.beyond} dates: report to the owner before its lots are shown")
        lines.append(f"{name}: Yahoo serves it; {got.compared} dates compared, largest difference"
                     f" {got.worst_percent} %{on}; {verdict}")
    return lines


def compare_fmp_adjusted(url: str) -> int:
    """`python -m ingest --compare-fmp-adjusted`: the one-time measurement. Reads only — the database and Yahoo; writes
    nothing anywhere. Exit 0 when it could measure, 1 when the database could not be reached, 2 without its address."""
    if not url:
        print("not set: INGEST_DATABASE_URL", file=sys.stderr)
        return 2
    try:
        conn = psycopg.connect(url, autocommit=True, connect_timeout=20)
    except psycopg.OperationalError as exc:
        print(f"database connect failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    with conn:
        conn.execute("set default_transaction_read_only = on")
        registry = conn.execute(SQL_FMP_PRICED).fetchall()
        stored = {sid: dict(conn.execute(SQL_FMP_STORED, (sid,)).fetchall()) for sid, _, _ in registry}
    owner_only = {sid for sid, private, _ in registry if private}
    quoted_in = {sid: currency for sid, _, currency in registry}
    print(f"{len(registry)} tickers with an FMP price series or stored FMP adjusted closes")
    yahoo: dict[str, Any] = {}
    dated = [min(days) for days in stored.values() if days]
    if registry:
        today = dt.datetime.now(dt.timezone.utc).date()
        start = min(dated) if dated else today - dt.timedelta(days=30)
        try:
            got = prices.YahooSource().fetch(sorted(stored), start, today)
        except SourceError as exc:
            print(f"Yahoo could not be asked ({exc}): nothing measured", file=sys.stderr)
            return 1
        yahoo = {sid: prices.to_major(series, quoted_in.get(sid)) for sid, series in got.items()}
    for line in fmp_comparison_lines(stored, yahoo, owner_only):
        print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
