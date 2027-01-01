"""`python -m ingest.fx_history backfill --country kazakhstan --days 365 [--write]` — a one-time reading of past
official exchange rates for an Emerging Markets country (D-712; the owner, 2026-12-27). Started by hand only: no workflow
and no schedule runs it, and the daily job (`python -m ingest`) never calls it.

Which banks: docs/domain/economy-central-asia-caucasus-sources.md, "Re-checked for D-712" (2026-12-27). Only the
National Bank of Kazakhstan both publishes its past rates at an official address and allows their reuse in its terms;
its robots.txt does not name the address. The four other banks are not read here at all (NOT_READ says why), and no
other address of theirs is tried.

DRY BY DEFAULT. Without `--write` it reads the bank, prints how many days it read and their range, opens no database
and writes nothing. With `--write` it needs `INGEST_DATABASE_URL` (never printed) and stores the days through the daily
job's own storing code (ingest/job.py `run`): a date already stored with the same value gets no new row, so a second run
adds nothing; the run is recorded in core.job_runs like a daily one.

Politeness, as the daily reader of the same bank (ingest/economy.py `Economy._ask`): one request at a time, at most
25 s each, the job's ordinary user agent, a redirect followed only on the bank's own site — and here a pause of
PAUSE_SECONDS between two requests. The first refusal ends the reading: an answer that is not HTTP 200, no connection,
an answer in another form, a day other than the one asked for, or a rate that cannot be right. Nothing is asked after
it and the refused day is not asked again. The days read before it (the newest ones: the reading goes from yesterday
backwards) are kept, and with `--write` stored; the command then ends with exit 1. Before anything is stored the
newest day read is held against the newest stored rate, as the daily job holds a new rate; beyond its limit nothing
is stored.

It prints counts, dates and the kind of a refusal — never a rate and never a word of an answer (the job's log is public).
Exit 0: every day asked for was read. 1: the reading was stopped, or the database failed. 2: started wrongly.
"""

from __future__ import annotations

import argparse
import datetime as dt
import os
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

import httpx
import psycopg
from psycopg.conninfo import conninfo_to_dict

from ingest import economy
from ingest.fred import FredParseError, Observation, ParsedSeries
from ingest.job import RunResult, SourceError, run

MAX_DAYS = 366  # a year; a longer reading is another decision
PAUSE_SECONDS = 2.0
RANGE = 3  # a rate lies within three times the recorded one: far above a year's move, far below a factor of ten
# the newest stored rate of the series: with --write the newest day read is held against it before anything is stored
SQL_LAST_STORED = ("select value from markets.observations_latest where series_id = %s"
                   " order by observation_date desc limit 1")
NBK_DATED = "https://nationalbank.kz/rss/get_rates.cfm"  # ?fdate=DD.MM.YYYY: every currency of that one day


@dataclass(frozen=True)
class Bank:
    series_id: str
    name: str


BANKS = {"kazakhstan": Bank("NBKKZTUSD", "National Bank of Kazakhstan")}
# asked for by name, answered with the reason and exit 2; nothing of theirs is requested
NOT_READ = {
    "uzbekistan": "the Central Bank of Uzbekistan's site did not connect on 2026-12-27 and no terms of use were found",
    "kyrgyzstan": "the National Bank of the Kyrgyz Republic publishes no robots.txt and no terms of use were found",
    "armenia": "the Central Bank of Armenia's terms are silent on automated reading and its rates service did not connect",
    "azerbaijan": "the Central Bank of Azerbaijan publishes no robots.txt and no terms of use were found",
}
FACTS = "docs/domain/economy-central-asia-caucasus-sources.md"


@dataclass(frozen=True)
class Reading:
    """What one reading brought: the days read (None when none was), their range, and why it stopped early if it did."""

    bank: Bank
    series: ParsedSeries | None
    first: dt.date | None
    last: dt.date | None
    asked: int
    refusal: str | None


class StoreRefused(RuntimeError):
    """The days read do not fit what is stored; nothing was written."""


def parse_nbk_dated(body: bytes, asked: dt.date) -> ParsedSeries:
    """National Bank of Kazakhstan, `get_rates.cfm?fdate=` → tenge per US dollar on the asked day. The day stands once
    at the top of the answer; an answer for another day than the asked one is refused."""
    what = "National Bank of Kazakhstan"
    root = economy._xml(body, what)
    days = root.findall("date")
    if root.tag != "rates" or len(days) != 1:
        raise economy.EconomyParseError(f"{what}: the answer's day is not where it was")
    usd = economy._one([i for i in root.iter("item") if (i.findtext("title") or "").strip() == "USD"], what)
    got = economy._rate(days[0].text or "", usd.findtext("quant"), usd.findtext("description"), what)
    if got.observations[0].date != asked:
        raise economy.EconomyParseError(f"{what}: the answer is for another day than the one asked for")
    return got


def _plausible(series_id: str, rate: Decimal, next_day: Decimal | None) -> None:
    """Refuses a rate that cannot be right. Every day: within RANGE times the rate recorded in December 2026 — the
    fault this is for, a misplaced decimal mark, is a factor of ten, and the first day read has no neighbour to be held
    against. Every day but the first read: the step to the next day's rate is at most the daily job's limit, taken of
    the earlier day's rate as there (ingest/economy.py `_plausible`)."""
    seen = economy._RATE_SEEN[series_id]
    if not seen / RANGE < rate < seen * RANGE:
        raise economy.EconomyParseError("refused: implausible rate (outside the range for this currency)")
    if next_day is not None and abs(next_day - rate) > rate * economy._RATE_STEP:
        raise economy.EconomyParseError(
            f"refused: implausible rate (more than {economy._RATE_STEP:.0%} from the next day's)")


def read_history(client: httpx.Client, country: str, days: int, now: dt.datetime,
                 pause: Callable[[float], Any]) -> Reading:
    """The `days` days before the run day where the bank is, the newest first, one request each. Stops at the first
    refusal and keeps what was read before it."""
    if not 1 <= days <= MAX_DAYS:
        raise ValueError(f"days must be 1 to {MAX_DAYS}")
    bank = BANKS[country]
    today = (now + dt.timedelta(hours=economy._RATE_OFFSETS[bank.series_id])).date()
    source = economy.Economy(client)
    rows: dict[dt.date, Decimal] = {}
    neighbour: Decimal | None = None
    refusal: str | None = None
    asked = 0
    for back in range(1, days + 1):
        day = today - dt.timedelta(days=back)
        if asked:
            pause(PAUSE_SECONDS)
        asked += 1
        try:
            got = parse_nbk_dated(source._ask("GET", NBK_DATED, {"fdate": f"{day:%d.%m.%Y}"}), day)
            rate = got.observations[0].value
            _plausible(bank.series_id, rate, neighbour)
        except (SourceError, FredParseError) as exc:  # their texts never quote the answer
            refusal = str(exc)
            break
        except Exception as exc:  # noqa: BLE001 — a fault of this code: the type only, never the text
            refusal = f"reader error: {type(exc).__name__}"
            break
        rows[day], neighbour = rate, rate
    if not rows:
        return Reading(bank, None, None, None, asked, refusal)
    series = ParsedSeries(tuple(Observation(day, rows[day]) for day in sorted(rows)), ())
    return Reading(bank, series, min(rows), max(rows), asked, refusal)


def store(conn: Any, reading: Reading, now: Callable[[], dt.datetime]) -> RunResult:
    """The days read, through the daily job's own storing code: only a new date or a changed value gets a row. First
    the newest day read is held against the newest stored rate, as the daily job holds a new rate: beyond its limit
    nothing is stored (StoreRefused)."""
    if reading.series is None or reading.first is None or reading.last is None:
        raise ValueError("nothing was read")
    series = reading.series
    stored = conn.execute(SQL_LAST_STORED, (reading.bank.series_id,)).fetchone()
    if stored is not None:
        last, newest = stored[0], series.observations[-1].value
        if abs(newest - last) > last * economy._RATE_STEP:
            raise StoreRefused(f"the newest day read is more than {economy._RATE_STEP:.0%} from the newest stored rate")
    return run(conn, lambda start, end: series, now, reading.bank.series_id, span=(reading.first, reading.last))


# ── the command; the three functions below are what a test replaces ─────────────────────────────────────────────────
def _client() -> httpx.Client:
    return httpx.Client()  # the daily job's client: its ordinary user agent, no cookies kept from elsewhere


def _connect(url: str, **options: Any) -> Any:
    return psycopg.connect(url, **options)


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def _days(text: str) -> int:
    try:
        days = int(text)
    except ValueError:
        raise argparse.ArgumentTypeError("a whole number of days") from None
    if not 1 <= days <= MAX_DAYS:
        raise argparse.ArgumentTypeError(f"1 to {MAX_DAYS} days")
    return days


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # L-001
    parser = argparse.ArgumentParser(prog="python -m ingest.fx_history")
    commands = parser.add_subparsers(dest="command", required=True)
    backfill = commands.add_parser("backfill", help="read the past official rates of one country's central bank, once")
    backfill.add_argument("--country", required=True, choices=sorted({*BANKS, *NOT_READ}))
    backfill.add_argument("--days", type=_days, default=365, help=f"how many days back from the run day (1 to {MAX_DAYS})")
    backfill.add_argument("--write", action="store_true",
                          help="store the days in the database; without it nothing is written (a dry run)")
    args = parser.parse_args(argv)
    if args.country in NOT_READ:
        print(f"{args.country}: no reading — {NOT_READ[args.country]} ({FACTS}, re-checked for D-712)", file=sys.stderr)
        return 2
    url = os.environ.get("INGEST_DATABASE_URL", "").strip() if args.write else ""
    if args.write and not url:
        print("not set: INGEST_DATABASE_URL (needed with --write); nothing was asked and nothing written", file=sys.stderr)
        return 2
    if args.write:
        try:  # before the bank is asked: an address that cannot be read would fail only after the whole reading
            conninfo_to_dict(url)
        except psycopg.Error as exc:
            print(f"INGEST_DATABASE_URL is not a database address ({type(exc).__name__}); nothing was asked and"
                  " nothing written", file=sys.stderr)
            return 2
    with _client() as client:
        reading = read_history(client, args.country, args.days, _now(), lambda seconds: time.sleep(seconds))
    bank = reading.bank
    read = len(reading.series.observations) if reading.series else 0
    span = f", {reading.first} .. {reading.last}" if reading.series else ""
    print(f"{bank.name} ({bank.series_id}): {read} days read{span}; {reading.asked} of {args.days} requests made")
    if reading.refusal:
        print(f"STOPPED at the first refusal, nothing was asked after it: {reading.refusal}")
    if not args.write:
        print("DRY RUN: nothing was written and no database was opened. To store these days, start it again with --write.")
        return 1 if reading.refusal else 0
    if reading.series is None:
        print("nothing was read, so nothing was written")
        return 1
    # any database error: its type only — libpq's own text can quote a part of the address, a row or a rate
    try:
        conn = _connect(url, autocommit=True, connect_timeout=20)
    except psycopg.Error as exc:
        print(f"database connect failed: {type(exc).__name__}; nothing was written", file=sys.stderr)
        return 1
    try:
        with conn:
            result = store(conn, reading, _now)
    except StoreRefused as exc:
        print(f"{bank.series_id}: NOT STORED, nothing was written: {exc}", file=sys.stderr)
        return 1
    except psycopg.Error as exc:
        print(f"database error: {type(exc).__name__}; look at the series' stored days before starting again", file=sys.stderr)
        return 1
    print(f"{bank.series_id}: {result.result}, rows added {result.rows_added} (a date already stored with the same rate"
          " gets no new row)")
    if result.result != "success":
        print(f"{bank.series_id} error: {result.error}", file=sys.stderr)
        return 1
    return 1 if reading.refusal else 0


if __name__ == "__main__":
    sys.exit(main())
