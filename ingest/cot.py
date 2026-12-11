"""SPEC-0009 REQ-901: CFTC Commitments of Traders — what speculators hold in the futures of seven assets.

The CFTC publishes positions as of each Tuesday, generally on Friday at 3:30 pm Eastern, through its Public Reporting
Environment (a Socrata API; no key — docs/domain/sentiment-sources.md). The CFTC's web policy puts its information in
the public domain and asks for acknowledgement; published reports are not revised.

One contract per asset, and the trader group that stands for speculators in that report:
- financial futures (Traders in Financial Futures, `gpe5-46if`): leveraged funds;
- gold and crude oil (Legacy, `6dca-aqww`): non-commercial traders.

The daily `ingest` run asks for the last 3 years and 2 months of every contract (seven small requests) and stores the
reports it has not seen; nothing is ever updated. One run record (`cftc`) for all seven.
"""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

URL = "https://publicreporting.cftc.gov/resource/{dataset}.json"
HISTORY_DAYS = 3 * 365 + 60  # three years of weeks for the percentile, and a margin


@dataclass(frozen=True)
class Dataset:
    id: str
    group: str  # the trader group that stands for speculators
    long_field: str
    short_field: str


TFF = Dataset("gpe5-46if", "leveraged funds", "lev_money_positions_long", "lev_money_positions_short")
LEGACY = Dataset("6dca-aqww", "non-commercial", "noncomm_positions_long_all", "noncomm_positions_short_all")


@dataclass(frozen=True)
class Contract:
    asset: str  # the name on the page
    code: str  # cftc_contract_market_code
    dataset: Dataset
    market: str  # the contract, as the CFTC names it


# asset id → contract (each code checked against the API on 2026-12-11: docs/domain/sentiment-sources.md)
CONTRACTS: dict[str, Contract] = {
    "SPX": Contract("S&P 500", "13874A", TFF, "E-mini S&P 500, CME"),
    "NDX": Contract("Nasdaq-100", "209742", TFF, "Nasdaq Mini, CME"),
    "GOLD": Contract("Gold", "088691", LEGACY, "Gold, COMEX"),
    "UST": Contract("US Treasuries", "043602", TFF, "10-Year T-Note, CBOT"),
    "USD": Contract("US Dollar", "098662", TFF, "US Dollar Index, ICE Futures U.S."),
    "OIL": Contract("Oil", "067651", LEGACY, "WTI crude oil (physical), NYMEX"),
    "BTC": Contract("Bitcoin", "133741", TFF, "Bitcoin, CME"),
}


@dataclass(frozen=True)
class Report:
    report_date: dt.date
    long: int
    short: int


class CotError(Exception):
    pass


def params(contract: Contract, since: dt.date) -> dict[str, str]:
    d = contract.dataset
    return {
        "$select": f"report_date_as_yyyy_mm_dd,cftc_contract_market_code,{d.long_field},{d.short_field}",
        "$where": f"cftc_contract_market_code='{contract.code}' AND report_date_as_yyyy_mm_dd >= '{since.isoformat()}'",
        "$order": "report_date_as_yyyy_mm_dd",
        "$limit": "1000",
    }


def parse(rows: Any, contract: Contract) -> list[Report]:
    """The API's JSON rows → one report per Tuesday, oldest first. A row of another contract or with a field missing
    is an error, not a skip: a changed API must fail loudly."""
    if not isinstance(rows, list):
        raise CotError("the answer is not a list")
    d = contract.dataset
    out: dict[dt.date, Report] = {}
    for r in rows:
        try:
            if r["cftc_contract_market_code"].strip() != contract.code:
                raise CotError("a row of another contract")
            day = dt.date.fromisoformat(r["report_date_as_yyyy_mm_dd"][:10])
            out[day] = Report(day, int(r[d.long_field]), int(r[d.short_field]))
        except (KeyError, TypeError, ValueError, AttributeError) as exc:
            raise CotError(f"unexpected row: {type(exc).__name__}") from exc
    return [out[k] for k in sorted(out)]


def fetch(client: Any, contract: Contract, since: dt.date) -> list[Report]:
    resp = client.get(URL.format(dataset=contract.dataset.id), params=params(contract, since), timeout=30)
    if resp.status_code != 200:
        raise CotError(f"HTTP {resp.status_code}")
    return parse(resp.json(), contract)


SQL_STORE = (
    "insert into markets.cot_positions (contract_code, report_date, trader_group, long_positions, short_positions,"
    " as_of, run_id) values (%s, %s, %s, %s, %s, %s, %s) on conflict (contract_code, report_date) do nothing"
)


def run(conn: Any, client: Any, now: Callable[[], dt.datetime]) -> tuple[str, int, str | None]:
    """All seven contracts in one run record: (result, reports added, error)."""
    started = now()
    run_id = uuid.uuid4()
    since = started.date() - dt.timedelta(days=HISTORY_DAYS)
    added, error = 0, None
    try:
        fetched = [(c, fetch(client, c, since)) for c in CONTRACTS.values()]
        with conn.transaction():  # the run record last: job_runs is append-only; the reference to it is deferred
            for c, reports in fetched:
                for r in reports:
                    cur = conn.execute(SQL_STORE, (c.code, r.report_date, c.dataset.group, r.long, r.short, started, run_id))
                    added += max(cur.rowcount or 0, 0)
            conn.execute(
                "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
                " values (%s, 'cftc', %s, %s, 'success', %s)",
                (run_id, started, now(), added),
            )
        return "success", added, None
    except Exception as exc:  # noqa: BLE001 — any failure is one failed run record, never a crash of the daily job
        error = f"{type(exc).__name__}: {exc}"[:500]
        with conn.transaction():
            conn.execute(
                "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
                " values (%s, 'cftc', %s, %s, 'failed', 0, %s)",
                (uuid.uuid4(), started, now(), error),
            )
        return "failed", 0, error
