"""`python -m ingest` — the daily job (PLAN-0001 T5, SPEC-0002 REQ-103; run by `.github/workflows/ingest.yml`).

Runs every series in the registry of the FRED, NBG, Geostat and price sources (`core.series`), one after another; one
run record per series. FRED series go through ingest/job.py's FRED fetch, the Georgia ones through ingest/georgia.py
(SPEC-0003), the ECB's euro reference rates through ingest/ecb.py (SPEC-0010: the FX fallback for a currency NBG does
not publish) and its euro-area unemployment rate too (SPEC-0024), the prices through the price adapter ingest/prices.py (SPEC-0004: Yahoo Finance in one batch, FMP as
fallback; SPEC-0010: in the ticker's own currency, minor units divided to major). Then News (Finnhub) and the Regulatory Radar (regulators' feeds) through ingest/feeds.py, and the CFTC's
weekly Commitments of Traders through ingest/cot.py (SPEC-0009). After every other series come the soft sources, whose
failure is a note and not a red run: the Emerging Markets figures (ingest/economy.py: the IMF, the World Bank's data and
the national banks, and the policy rate on the five banks' own pages, ingest/policy_rate.py; SPEC-0018 REQ-1807, REQ-1820,
ADR-0113; with them the 10-year Treasury yield, DGS10, from the Federal Reserve Board's own file: READ_FROM) and the
Pension Fund of Georgia (ingest/georgia.py PensionFund; D-133).

`python -m ingest --backfill` (SPEC-0005 REQ-503; the site starts it through `workflow_dispatch` when the owner adds a
ticker): only the tracked tickers (the owner's Watchlist and portfolios, `portfolio.tracked_symbols`, and the companies of the page Companies) that do not yet
have their 10 years, and their quote fields — no FRED, NBG, Geostat, News or Radar, so the FRED key is not needed.
`python -m ingest --feeds-only` (SPEC-0008 REQ-810, the digest's Regenerate; SPEC-0013: the feeds run every 2 hours):
News (Global, AI, Georgia) and the Regulatory Radar only — no prices, FRED, NBG or Geostat, so the digest is rebuilt
from the latest headlines while prices stay at the last close. `python -m ingest --no-feeds` (SPEC-0013: once a day
after the US close): prices, FRED, NBG, Geostat and the CFTC — everything but the feeds.
`python -m ingest --basis-backfill` (SPEC-0015 REQ-1514 a, ADR-0105 "the backfill"; PLAN-0003 T11; started by hand
with the workflow's `basis_backfill` input, no ticker is sent): one full-history download per price series the daily
run fetches — tracked or not, each over the dates the job keeps for it — from Yahoo alone; one transaction and one run
record per ticker, inserts only: the raw close, split ratio and dividend of every date, and a new adjusted close only
where the stored one is beyond ADR-0105's tolerance. A second run writes no price-basis row: the row of a date whose
session may still be open is not stored yet (`prices.settled_through` — a US listing's from 22:00 UTC, a London one's
from 17:30 UTC, any other ticker's once the date is over in UTC), in this mode and in every other run; the adjusted
close of an open day is stored as before and follows the price. When Yahoo answers another raw close for a date already
stored, the new version is stored and counted in one line of the log (`raw_changed_line`). No FRED, NBG, Geostat,
quotes, News, Radar or CFTC. Exit 1 when any ticker is left without its history (start it again: a failed ticker stored nothing).
In a daily prices run the same full pass is the weekly full check (ADR-0105 decision 4), when the last full pass
succeeded 7 days ago or more — see `weekly_check_line` for when it does not run.
`python -m ingest --compare-fmp-adjusted` (PLAN-0003 T7, the owner's answer 2): reads only — for each ticker with an FMP
price series, whether Yahoo serves it and how far Yahoo's adjusted closes are from the stored FMP ones; stores nothing.

Tracked tickers keep 10 years in the daily run too and get their quote fields; an owner-only ticker no longer tracked
is not fetched — but for the seven companies of the page Today (ALWAYS_FETCHED) and every company of the page Companies
(company_symbols), which every run counts as tracked.

Logo profiles (owner, 2026-12-12): every run — the daily one and a backfill — keeps each shown price series' website and
fund family on its registry row (core.series), from this run's quotes and, for a row still without one, from Yahoo
(prices.fill_profiles). The site keeps the profile there at Add itself; this fills the rest and keeps it fresh.

Privacy (REQ-508): this repository is public, so its Actions logs are public. An owner-only ticker is never printed
by name — it appears as "a private ticker" — and the site never sends ticker names to the workflow; yfinance's own
error log is silenced for the same reason. The count lines (SPEC-0015 REQ-1514 a, ADR-0105; PLAN-0003 T10): a public
ticker's run prints "raw closes stored: N, splits stored: M"; owner-only tickers get one total between them, each
one's own counts go to its run record (core.job_runs, which only the owner reads), and an owner-only ticker gets no
line of its own unless its run failed.

Environment: `FRED_API_KEY` and `INGEST_DATABASE_URL` (GitHub Secrets; never printed); `FMP_API_KEY` and
`FINNHUB_API_KEY` are optional — without them the FMP fallback, or the News source, is skipped with a note.

Exit 0 when every series' run says `success`, 1 when one says `failed` or the database cannot be reached, 2 when
configuration is missing. Prices that neither Yahoo nor FMP could give, a symbol outside the FMP plan, and every News
or Radar failure are recorded as failed runs and printed as notes, but never make the job exit 1 (owner, 2026-11-29).
The same holds for a soft source that could not be reached or whose answer was refused — but a database error while
storing one of its series still makes the job exit 1 (ADR-0113 decision 1), and so does an error nobody expected in a
reader of ingest/economy.py or ingest/policy_rate.py: everything else is stored and printed first.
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

from ingest import cot, economy, ecb, feeds, fmp, georgia, policy_rate, prices
from ingest.job import (
    KIND_BASIS_BACKFILL,
    KIND_FULL_CHECK,
    KIND_FULL_SERIES,
    READER_ERROR,
    RunResult,
    Sourced,
    SourceError,
    count_text,
    fred_fetch,
    full_check_due,
    history_start,
    is_database_error,
    is_reader_error,
    last_full_pass,
    record_pass,
    run,
    run_start,
)

FRED_SOURCES = ("fred", "fred-third-party")
GEORGIA_SOURCES = ("nbg", "geostat")
PENSION_FUND = "pfg"  # out and back on the owner's word of 2026-12-25 (D-096, D-133), with a soft failure
ECONOMY_SOURCES = tuple(economy.SOURCES)
ECB_DATA = "ecbdata"  # the ECB Data Portal's statistics (SPEC-0024): apart from the Radar's `ecb` status
# a failure of one of these is a note, not a reason to exit 1 (ADR-0113 decision 1): a fixed list, changed by review only.
# `ecbdata` joined on the owner's word of 2026-12-26 (PLAN-0015, deviations); the euro reference rates (`ecb`) did not.
SOFT_SOURCES = (*ECONOMY_SOURCES, PENSION_FUND, ECB_DATA)
ECB_SOURCES = ("ecb",)  # the euro reference rates: the FX fallback for a currency NBG lacks (SPEC-0010 REQ-1013)
PRICE_SOURCES = ("yahoo", "fmp")
# A series read from another source than its registry row names: FRED is not asked for it any more, and the row, the id
# and what is stored stay as they are (the owner's word of 2026-12-30 on D-703, for this one series; docs/domain/
# fred-replacement.md §8). Its failure still makes the job exit 1. The source's own row: migration 20261230120000.
READ_FROM = {economy.BOARD_TEN_YEAR: "frbh15"}
PRIVATE = "a private ticker"

# (id, source, owner_only, oldest stored date)
Row = tuple[str, str, bool, "dt.date | None"]


# "Magnificent 7" on the page Today (the owner's order of 2026-12-28; PLAN-0008's deviation of that day): fetched like a
# tracked ticker whether or not a watchlist or a portfolio holds them; their registry rows are in the migration
# 20261228000100. A public list: it says nothing about what the owner watches or holds.
ALWAYS_FETCHED = frozenset({"AAPL", "MSFT", "GOOGL", "AMZN", "META", "NVDA", "TSLA"})


def tracked_symbols(conn: psycopg.Connection) -> set[str]:
    """The tickers in the owner's Watchlist and portfolios — names only (portfolio.tracked_symbols) — and the seven of
    ALWAYS_FETCHED."""
    return {r[0] for r in conn.execute("select symbol from portfolio.tracked_symbols").fetchall()} | ALWAYS_FETCHED


def company_symbols(conn: Any) -> set[str]:
    """The tickers of the page Companies, each with its registry row (migration 20261231000750; the owner's order of
    2026-12-31, "the list with daily prices"). A fault is one line of the log and no reason for a failed run: the rest is
    fetched as before. The log gets a count, no ticker."""
    try:
        found = {r[0] for r in conn.execute("select * from companies.track_prices()").fetchall()}
    except psycopg.Error as exc:
        print(f"companies: their tickers could not be read, so no price is fetched for them alone ({type(exc).__name__})")
        return set()
    print(f"companies: a daily close is asked for {len(found)} tickers")
    return found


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


SQL_KNOWN_SOURCES = "select id from core.sources where id = any(%s)"


def read_from(conn: Any, rows: list[tuple[str, str]]) -> list[tuple[str, str]]:
    """The run's series with READ_FROM's source in place of the registry's. Until that source has its row (the migration
    did not go through) nothing could be stored under its name: the series is then read as before, and the log says so."""
    moved = sorted({READ_FROM[sid] for sid, _ in rows if sid in READ_FROM})
    known = {r[0] for r in conn.execute(SQL_KNOWN_SOURCES, (moved,)).fetchall()} if moved else set()
    for source in moved:
        if source not in known:
            print(f"{source}: not in core.sources yet (its migration is not applied): its series are read as before")
    return [(sid, READ_FROM[sid] if READ_FROM.get(sid) in known else source) for sid, source in rows]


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


def count_lines(results: list[tuple[str, RunResult]], owner_only: set[str]) -> list[str]:
    """The count lines of the public log (SPEC-0015 REQ-1514 a; ADR-0105 "the count line and private tickers").
    `results`: each price series that got a price basis in this run, with its run. A public ticker gets its own line.
    Owner-only tickers get one total between them — a ticker's own N and M would name it to anyone with public data;
    each one's counts are in its run record (core.job_runs), which only the owner reads."""
    lines = [f"{sid}: {count_text(r.basis_added, r.splits_added)}" for sid, r in results if sid not in owner_only]
    private = [r for sid, r in results if sid in owner_only]
    if private:
        total = count_text(sum(r.basis_added for r in private), sum(r.splits_added for r in private))
        lines.append(f"private tickers ({len(private)}): {total} in all; each one's own counts are in its run record")
    return lines


def soft_lines(asked: list[str], errors: dict[str, list[str]]) -> list[str]:
    """The soft sources in the public log (ADR-0113 decision 1, D-133): one line per failed source with how many of its
    series were not stored and the kind of each different error — host and error type, never an address with a query or a
    word of the answer — and the counts. "Unreachable" is a source with nothing stored; one with some of its series stored,
    and one whose reader has a fault of this code, are named apart.
    `asked`: the source of every series of the run; `errors`: the failed series' errors per source."""
    lines = [f"{economy.SOURCES[source]}: {len(errors[source])} of {asked.count(source)} series not stored:"
             f" {'; '.join(dict.fromkeys(errors[source]))}" for source in ECONOMY_SOURCES if source in errors]
    used = [source for source in ECONOMY_SOURCES if source in asked]
    if used:
        bad = [source for source in used if source in errors]
        faults = {source: next((e for e in errors[source] if is_reader_error(e)), "") for source in bad}
        down = [economy.SOURCES[s] for s in bad if not faults[s] and len(errors[s]) == asked.count(s)]
        partly = [economy.SOURCES[s] for s in bad if not faults[s] and len(errors[s]) < asked.count(s)]
        broken = [f"{economy.SOURCES[s]} ({faults[s].removeprefix(READER_ERROR).strip()})" for s in bad if faults[s]]
        lines.append(f"economy sources: {len(used) - len(bad)} ok, {len(down)} unreachable{': ' + ', '.join(down) if down else ''}"
                     f"{'; partly stored: ' + ', '.join(partly) if partly else ''}"
                     f"{'; reader error: ' + ', '.join(broken) if broken else ''}")
    if PENSION_FUND in asked:
        failed = errors.get(PENSION_FUND, [])
        lines.append(f"Pension Fund of Georgia: {len(failed)} of {asked.count(PENSION_FUND)} series failed (a note, not a job"
                     f" failure): {'; '.join(dict.fromkeys(failed))}" if failed else "Pension Fund of Georgia: ok")
    if ECB_DATA in asked:
        failed = errors.get(ECB_DATA, [])
        lines.append(f"ECB Data Portal: {len(failed)} of {asked.count(ECB_DATA)} series failed (a note, not a job"
                     f" failure): {'; '.join(dict.fromkeys(failed))}" if failed else "ECB Data Portal: ok")
    return lines


def shows_run_line(series_id: str, owner_only: set[str]) -> bool:
    """Whether the public log gets this series' own line (window, rows added, dates stored). An owner-only ticker gets
    none: a restatement on a known date would name it by its ex-date and a full history by its listing date (ADR-0105);
    and the lines stand in the order of the tickers, so among the seven names of ALWAYS_FETCHED, which anyone can read
    here, a line's place and size would say which of them the owner held before. The totals stay (`count_lines`), and a
    failure is still reported, without details."""
    return series_id not in owner_only


def raw_changed_line(results: list[tuple[str, RunResult]]) -> str | None:
    """One line of the public log when the source answered another raw close for dates that already had one stored
    (ADR-0105 decision 3: compared exactly, a correction is a new version). Totals only — no ticker and no date, so
    an owner-only ticker is not named; each ticker's own count is in its run record. None when there was none."""
    changed = [r.raw_changed for _, r in results if r.raw_changed]
    if not changed:
        return None
    return (f"raw closes changed on dates already stored: {sum(changed)} in {len(changed)} price series — the source"
            " restated a past day's price; each is stored as a new version beside the earlier one, and each ticker's"
            " own count is in its run record")


def utc_now() -> dt.datetime:
    """The job's clock (a test replaces it)."""
    return dt.datetime.now(dt.timezone.utc)


def weekly_check_line(readable: bool, last: dt.datetime | None, due: bool) -> str:
    """One line of the public log on the weekly full check (ADR-0105 decision 4): why this run is or is not one."""
    if not readable:
        return ("weekly full check: not run — the database did not say when the last one succeeded: the function"
                " core.last_full_check() is missing (migration 20261223000100 not applied yet) or the call failed;"
                " the job does not guess, and the daily run goes on")
    if last is None:
        return "weekly full check: not run — no full pass yet; the first one is the basis_backfill run"
    if due:
        return f"weekly full check: due (the last full pass succeeded {last:%Y-%m-%d}): every price series in full"
    return f"weekly full check: not due (the last full pass succeeded {last:%Y-%m-%d})"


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
    parser.add_argument("--basis-backfill", action="store_true",
                        help="one full-history download per price series: raw close, split ratio and dividend, and"
                             " the adjusted closes beyond the tolerance (PLAN-0003 T11); inserts only, safe to repeat")
    args = parser.parse_args(argv)
    if args.compare_fmp_adjusted:
        return compare_fmp_adjusted(os.environ.get("INGEST_DATABASE_URL", "").strip())
    if args.basis_backfill and (args.backfill or args.feeds_only):
        print("--basis-backfill runs alone: not with --backfill or --feeds-only", file=sys.stderr)
        return 2
    basis_only = args.basis_backfill  # prices only: no FRED, NBG, Geostat, quotes, News, Radar or CFTC
    backfill = args.backfill
    api_key = os.environ.get("FRED_API_KEY", "").strip()
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    fmp_key = os.environ.get("FMP_API_KEY", "").strip()
    finnhub_key = os.environ.get("FINNHUB_API_KEY", "").strip()
    if args.feeds_only:
        return feeds_only(url, finnhub_key, args.fresh_minutes)
    needed = [("INGEST_DATABASE_URL", url)]
    if not backfill and not basis_only:
        needed.insert(0, ("FRED_API_KEY", api_key))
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
    now = utc_now
    # a price-basis row is stored only for a date whose session has closed by now (prices.settled_through): a second
    # run on a trading day writes none for today
    run_began = now()
    failed: list[str] = []
    notes: list[str] = []
    faults: list[str] = []  # feeds and economy sources whose reading hit an error nobody expected: the run ends red
    with conn, httpx.Client() as client:
        of_companies = company_symbols(conn)  # before the registry is read: it may add rows
        registry: list[Row] = conn.execute(
            "select s.id, s.source_id, s.owner_only,"
            " (select min(o.observation_date) from markets.observations o where o.series_id = s.id)"
            " from core.series s where s.source_id = any(%s) order by s.id",
            (list(FRED_SOURCES + GEORGIA_SOURCES + ECB_SOURCES + PRICE_SOURCES + SOFT_SOURCES),),
        ).fetchall()
        # Yahoo's quote currency per ticker: a minor unit (GBp, ZAc, ILA) is divided by 100 before storing (REQ-1012)
        quoted_in = dict(conn.execute(
            "select id, quote_currency from core.series where quote_currency is not null").fetchall())
        owner_only = {sid for sid, _, private, _ in registry if private}
        oldest_of = {sid: oldest for sid, _, _, oldest in registry}
        followed = tracked_symbols(conn)
        tracked = followed | of_companies
        today = now().date()
        rows = select_series(registry, tracked, backfill, today)
        if basis_only:  # every price series the daily run fetches — tracked or not (ADR-0105 "the backfill")
            rows = [(sid, source) for sid, source in rows if source in PRICE_SOURCES]
        rows = read_from(conn, rows)
        # the soft sources last: a slow one holds up nothing else; a bank's page after its rate file, for they share a
        # host; then what was added later, in that order, so that a fault there costs nothing older (Economy.asked_last)
        rows.sort(key=lambda r: (r[1] in SOFT_SOURCES, max(economy.Economy.asked_last(r[0]) - 1, 0),
                                 r[1] in policy_rate.SOURCES,
                                 economy.Economy.asked_last(r[0]) if r[1] in SOFT_SOURCES else 0))
        series_ids = [r[0] for r in rows]
        if backfill and not series_ids:
            print("nothing to backfill")
            logo_profiles(conn, tracked, {})
            return 0
        price_ids = [sid for sid, source in rows if source in PRICE_SOURCES]

        # A full pass asks every price series for its full history: the manual backfill, or — in a daily prices run —
        # the weekly full check when the last full pass succeeded 7 days ago or more (ADR-0105 decision 4)
        full, pass_kind, pass_started = basis_only, KIND_BASIS_BACKFILL, now()
        if not basis_only and not backfill and price_ids:
            readable, last = last_full_pass(conn)
            full, pass_kind = full_check_due(readable, last, now()), KIND_FULL_CHECK
            print(weekly_check_line(readable, last, full))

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
        asked_from: dict[str, dt.date] = {}
        for sid, source in rows:
            if source in PRICE_SOURCES:
                if full:
                    start = history_start(today, "Daily", source, sid in tracked)
                else:
                    start = run_start(today, "Daily", oldest_of[sid], source, sid in tracked, newest_of.get(sid))
                starts.setdefault(start, []).append(sid)
                asked_from[sid] = start
        price_results: dict[str, prices.PriceResult] = {}
        if starts:
            if basis_only:
                fallback = None  # the price basis comes from Yahoo alone; FMP's closes are not part of a backfill
            else:
                if not fmp_key:
                    print("FMP_API_KEY not set: no FMP fallback for prices")
                fallback = prices.FmpSource(client, fmp_key) if fmp_key else None
            for start, symbols in sorted(starts.items()):
                price_results.update(prices.fetch_prices(symbols, start, today, prices.YahooSource(), fallback))
            for sid, res in price_results.items():
                price_results[sid] = _in_major(res, quoted_in.get(sid))

        def full_history_of(sid: str) -> Callable[[dt.date, dt.date], prices.PriceResult]:
            """One more download for one ticker — its full history, when its run met a new dividend or split."""
            def again(start: dt.date, end: dt.date) -> prices.PriceResult:
                got = prices.fetch_prices([sid], start, end, prices.YahooSource(), None)[sid]
                return _in_major(got, quoted_in.get(sid))

            return again

        with_basis: list[tuple[str, RunResult]] = []  # the price series that got a price basis, for the count lines
        pass_failed = 0
        rates = [sid for sid, source in rows if source in ECONOMY_SOURCES and source not in policy_rate.SOURCES]
        last_rates = dict(conn.execute(SQL_LAST_RATES, (rates,)).fetchall()) if rates else {}
        pages = [sid for sid, source in rows if source in policy_rate.SOURCES]
        last_policy = {sid: policy_rate.Stored(*newest) for sid, *newest in
                       conn.execute(SQL_LAST_POLICY_RATES, (pages,)).fetchall()} if pages else {}
        em, fund = economy.Economy(client, last_rates=last_rates, last_policy=last_policy), georgia.PensionFund(client)
        portal = ecb.DataPortal(client)
        soft_errors: dict[str, list[str]] = {}  # soft source → its failed series' errors, in the run's order
        for series_id, source_id in rows:
            is_price = source_id in PRICE_SOURCES
            span = None
            if source_id in FRED_SOURCES:
                fetch = fred_fetch(client, api_key, series_id)
            elif is_price:
                fetch = _price_fetch(price_results[series_id], asked_from[series_id], full_history_of(series_id))
            elif source_id in ECB_SOURCES:
                fetch = ecb.fetch_for(client, series_id)
            elif source_id == ECB_DATA:
                fetch = portal.fetch_for(series_id)
            elif source_id in ECONOMY_SOURCES:
                fetch = em.fetch_for(series_id)
                span = None if series_id in READ_FROM else em.span(series_id, now())  # None: the window it had at FRED
            elif source_id == PENSION_FUND:
                fetch = fund.fetch_for(series_id)
            else:
                fetch = georgia.fetch_for(client, series_id)
            in_pass = full and is_price
            result = run(conn, fetch, now, series_id, series_id in tracked, in_pass, KIND_FULL_SERIES if in_pass else None,
                         prices.settled_through(series_id, run_began) if is_price else None, span,
                         source_id if series_id in READ_FROM else None)
            count, newest = conn.execute(
                "select count(*), max(observation_date) from markets.observations_latest where series_id = %s",
                (series_id,),
            ).fetchone()
            start, end = result.window
            via = ""
            if is_price and price_results[series_id].source_id:
                via = f" via {price_results[series_id].source_id}"
            name = label(series_id, owner_only)
            if shows_run_line(series_id, owner_only):
                print(
                    f"{name}: {result.result}{via}, window {start} .. {end}, rows added {result.rows_added};"
                    f" {count} dates stored, newest {newest}"
                )
            if is_price and result.result == "success" and price_results[series_id].source_id == "yahoo":
                with_basis.append((series_id, result))
            # A company that was bought or delisted keeps its last ticker, and Yahoo may have no price for it any more. Counted
            # here it would make every day's run a full check; its own run record says that it failed.
            gone = series_id not in followed and series_id in of_companies and (result.error or "").startswith(prices.SOFT_FAIL)
            if in_pass and result.result != "success" and not gone:
                pass_failed += 1
            if result.result != "success":
                error = result.error or ""
                # a reader's own fault is named per economy source; any other soft source's would be a plain failure
                ours = is_reader_error(error) and source_id not in economy.SOURCES
                # a series that moved is no soft one: it ends the run red as it did at FRED, so the backup run asks again
                if (source_id in SOFT_SOURCES and series_id not in READ_FROM and not is_database_error(error)
                        and not ours):
                    soft_errors.setdefault(source_id, []).append(error)
                    if not is_reader_error(error):
                        notes.append(name)
                    elif economy.SOURCES[source_id] not in faults:
                        faults.append(economy.SOURCES[source_id])
                    continue
                # a price error names its symbol: an owner-only one is kept to the database's run record
                shown = error if series_id not in owner_only else error.split(":", 1)[0] + ": (details in the run record)"
                print(f"{name} error: {shown}", file=sys.stderr)
                if error.startswith((fmp.PLAN_LIMIT, prices.SOFT_FAIL)):
                    notes.append(name)  # recorded as failed in core.job_runs; not a reason to exit 1
                else:
                    failed.append(name)

        for line in soft_lines([source_id for sid, source_id in rows if sid not in READ_FROM], soft_errors):
            print(line)
        for line in count_lines(with_basis, owner_only):
            print(line)
        changed_line = raw_changed_line(with_basis)
        if changed_line:
            print(changed_line)
        pass_result = "success"
        if full:
            # the pass as its own run (ADR-0105 decision 4): a check that failed for any ticker is not a success, so
            # tomorrow's run is due again
            pass_result = record_pass(conn, pass_kind, pass_started, now(), len(price_ids), pass_failed)
            what = "basis backfill" if basis_only else "weekly full check"
            print(f"{what}: {pass_result}; {len(price_ids)} price series, {pass_failed} failed")
            if pass_result != "success" and not basis_only:
                notes.append("weekly full check")

        # Quote fields for this run's tracked tickers (soft: a ticker Yahoo did not answer keeps its last stored ones)
        quoted = sorted(sid for sid, source in rows if source in PRICE_SOURCES and sid in tracked and not basis_only)
        quotes: dict[str, prices.Quote] = {}
        if quoted:
            quotes = prices.fetch_quotes(quoted)
            written = prices.store_quotes(conn, quotes, now())
            print(f"quotes: {written} of {len(quoted)} tickers")
            if written < len(quoted):
                notes.append("quotes")
        if not basis_only:
            logo_profiles(conn, tracked, quotes)

        # a backfill run has no News and no Radar; --no-feeds neither
        if not backfill and not basis_only and not args.no_feeds:
            if not finnhub_key:
                print("FINNHUB_API_KEY not set: News is skipped")
            for fr in feeds.run_all(conn, client, finnhub_key, now):
                print(fr.line())
                if fr.result != "success":
                    print(f"{fr.source_id} note: {fr.error}")
                    (faults if fr.fault else notes).append(fr.source_id)
        if not backfill and not basis_only:
            # CFTC Commitments of Traders (SPEC-0009): weekly, public; a failure is a note like a feed's
            result, added, error = cot.run(conn, client, now)
            print(f"cftc: {result}, reports added {added}")
            if result != "success":
                print(f"cftc note: {error}")
                notes.append("cftc")

    print(f"{len(series_ids)} series, {len(failed)} failed{': ' + ', '.join(failed) if failed else ''}")
    if notes:
        print(f"{len(notes)} with a note (recorded as failed, not a job failure): {', '.join(notes)}")
    if faults:
        print(f"JOB FAILURE: an unexpected error in {', '.join(faults)} (its note above)")
    if basis_only and pass_result != "success":
        return 1  # a backfill started by hand must show red when a ticker is left without its history: start it again
    return 1 if failed or faults or not series_ids else 0


# when News was last stored: the job's role reads markets.feed_items, not the run log (least privilege). A fetch that
# added nothing leaves this older, so the next Regenerate fetches again — never fresher than the truth.
SQL_LAST_NEWS = "select max(as_of) from markets.feed_items where source_id = 'finnhub'"


# the last stored value of each series: a bank's new rate is held against it (ingest/economy.py _plausible)
SQL_LAST_RATES = ("select distinct on (series_id) series_id, value from markets.observations_latest"
                  " where series_id = any(%s) order by series_id, observation_date desc")
# the newest stored row of each policy rate: the next read is held against it (ingest/policy_rate.py read)
SQL_LAST_POLICY_RATES = ("select distinct on (series_id) series_id, observation_date, value, as_of"
                         " from markets.observations_latest"
                         " where series_id = any(%s) order by series_id, observation_date desc")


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
    """News and the Radar, nothing else. A feed failure is a note, as in the daily run; only a missing database fails,
    and an error nobody expected in a source other than Investing's (FeedRun.fault), after every line is printed.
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
    notes, faults = 0, []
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
            print(fr.line())
            if fr.result != "success":
                print(f"{fr.source_id} note: {fr.error}")
                if fr.fault:
                    faults.append(fr.source_id)
                else:
                    notes += 1
    took = (now() - started).total_seconds()
    print(f"feeds only: {notes} with a note (recorded as failed, not a job failure); {took:.1f} s")
    if faults:
        print(f"JOB FAILURE: an unexpected error in {', '.join(faults)} (its note above)")
    return 1 if faults else 0


def _in_major(res: prices.PriceResult, quote_currency: str | None) -> prices.PriceResult:
    """Yahoo's closes, raw closes and dividends in major units (REQ-1012); an FMP answer is in them already (its free
    plan has US tickers only)."""
    if res.series is None or res.source_id != "yahoo":
        return res
    return prices.PriceResult(
        prices.to_major(res.series, quote_currency), res.source_id, res.error,
        None if res.basis is None else prices.basis_to_major(res.basis, quote_currency))


def _price_fetch(
    result: prices.PriceResult,
    asked_from: dt.date | None = None,
    again: Callable[[dt.date, dt.date], prices.PriceResult] | None = None,
) -> Callable[[dt.date, dt.date], Sourced]:
    """The batch's answer for one symbol, handed to ingest/job.py's run like any other fetch. When the run asks for
    dates before the batch's own start (`asked_from`) — the full history, after a new dividend or split in the window
    (ADR-0105 decision 4) — `again` downloads them for this one symbol."""

    def fetch(start: dt.date, end: dt.date) -> Sourced:
        got = result
        if again is not None and asked_from is not None and start < asked_from:
            got = again(start, end)
        if got.series is None or got.source_id is None:
            raise SourceError(got.error or f"{prices.SOFT_FAIL} no prices")
        return Sourced(got.series, got.source_id, got.basis)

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
