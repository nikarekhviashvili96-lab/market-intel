"""The SEC's list of tickers for the site's own search (SPEC-0026 REQ-2602; the owner's order of 2026-12-30): the table companies.listings.

At the end of a `read` run the job hands over the list it reads anyway (sec.TICKERS); this file asks for its sister list with the exchanges
and stores what changed: a new or changed ticker is a new row, one that left the list a row that says so. All rows of a run are ONE
transaction. A list that is odd, or much shorter than the stored one, changes nothing: a damaged answer must not empty the search.

FROM MEMORY, NOT FROM A PAGE WE READ: the address of the sister list and its shape ({"fields": ["cik", "name", "ticker", "exchange"],
"data": [[…], …]}), and that both lists are in the order of the companies' size. So both are read and what stands is taken: without the
sister list a ticker keeps the exchange stored before, or has none; without the first list the sister list alone is enough.

The log is public: counts and fixed words only.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, replace
from typing import Any

from ingest.companies import kinds, sec
from ingest.companies.store import Store

SOURCE = "sec"
FEWEST = 1_000  # tickers; the SEC's list holds about ten times as many
SHORTEST = 0.9  # of the stored list, and of the first list for the second one
MOST_ODD = 0.05  # of the rows of an answer that are no ticker with a number and a name
MOST_MOVED = 0.5  # of the stored tickers that suddenly belong to another number
MOST_RECORDS = 150  # companies of the list whose record is asked in a run, for the country and the kind beside a suggestion
RECORD_SECONDS = 120.0  # of a run for them, whichever ends first: the peers come after, and the job has thirty minutes
_TICKER = re.compile(r"[A-Z0-9][A-Z0-9.-]{0,14}")  # as the table takes it


@dataclass(frozen=True)
class Listing:
    ticker: str
    cik: str
    name: str
    exchange: str | None


class Odd(Exception):
    """The list is not used; the text is one of our own fixed sentences."""


def _listing(ticker: Any, cik: Any, name: Any, exchange: Any = None) -> Listing | None:
    if not isinstance(ticker, str) or not _TICKER.fullmatch(ticker) or type(cik) is not int or not 0 < cik < 10**10 or not isinstance(name, str):
        return None
    named, place = sec.plain(name)[:300].strip(), sec.plain(exchange)[:40].strip() if isinstance(exchange, str) else ""
    return Listing(ticker, str(cik), named, place or None) if re.search(r"[A-Za-z0-9]", named) else None


def _whole(rows: list[Listing | None]) -> list[Listing]:
    """The rows that can be used, each ticker once; nothing when too many cannot."""
    good = [row for row in rows if row]
    if len(rows) - len(good) > MOST_ODD * len(rows):
        return []
    return list({row.ticker: row for row in reversed(good)}.values())[::-1]  # the first of each stays, in the order of the list


def of_tickers(answer: Any) -> list[Listing]:
    rows = answer.values() if isinstance(answer, dict) else answer if isinstance(answer, list) else ()
    return _whole([_listing(row.get("ticker"), row.get("cik_str"), row.get("title")) if isinstance(row, dict) else None for row in rows])


def of_exchanges(answer: Any) -> list[Listing]:
    fields, rows = (answer.get("fields"), answer.get("data")) if isinstance(answer, dict) else (None, None)
    if not isinstance(fields, list) or not isinstance(rows, list) or not {"cik", "name", "ticker", "exchange"} <= {name for name in fields if isinstance(name, str)}:
        return []
    at = [fields.index(name) for name in ("ticker", "cik", "name", "exchange")]
    return _whole([_listing(*(row[i] for i in at)) if isinstance(row, list) and len(row) == len(fields) else None for row in rows])


def joined(tickers: list[Listing], exchanges: list[Listing], before: dict[str, Listing]) -> list[Listing]:
    """The list as it is to be stored: the first list's rows with the exchange the second gives the same ticker and number."""
    if not exchanges:  # what was known of an exchange stays while the same company has the ticker
        return [replace(row, exchange=was.exchange) if (was := before.get(row.ticker)) and was.cik == row.cik else row for row in tickers]
    if not tickers:
        return exchanges
    # a ticker the second list passes over keeps what was known of it
    where = {(row.ticker, row.cik): row.exchange for row in (*before.values(), *exchanges)}
    return [replace(row, exchange=where.get((row.ticker, row.cik))) for row in tickers]


def judge(found: list[Listing], before: dict[str, Listing]) -> None:
    if len(found) < FEWEST:
        raise Odd("it is too short or has another shape")
    if len(found) < SHORTEST * len(before):
        raise Odd("it is much shorter than the stored one")
    if sum(1 for row in found if row.ticker in before and before[row.ticker].cik != row.cik) > MOST_MOVED * len(before):
        raise Odd("most of its tickers belong to other companies than before")


def store(db: Store, tickers: list[Listing], exchanges: list[Listing]) -> tuple[int, int]:
    """(tickers in the list, rows written), all in one transaction."""
    with db.transaction():
        before = {ticker: Listing(ticker, cik, name, exchange) for ticker, cik, name, exchange in db.listings(SOURCE)}
        found = joined(tickers, exchanges, before)
        judge(found, before)
        now = {row.ticker for row in found}
        rows = [(row, place, True) for place, row in enumerate(found, 1) if before.get(row.ticker) != row]
        rows += [(row, 1, False) for row in before.values() if row.ticker not in now]
        db.add("listings", [{"source": SOURCE, "ticker": row.ticker, "cik": row.cik, "name": row.name, "exchange": row.exchange, "list_order": place,
                             "listed": listed} for row, place, listed in rows])
        return len(found), len(rows)


def refresh(db: Store, reader: sec.Reader, answer: Any = None) -> str | None:
    """Brings the stored list up to date and gives back the kind of a fault of ours, or None. `answer`: the list of tickers when this run
    has read it. A refusal of the SEC or an odd list is no fault: what is stored stays, and the log says so."""
    try:
        tickers = of_tickers(answer if answer is not None else _asked(reader, sec.TICKERS))
        try:
            exchanges = of_exchanges(_asked(reader, sec.EXCHANGES))
        except sec.Stopped:
            if not tickers:
                raise
            exchanges = []  # a refusal of the second list takes nothing from the first
        if len(exchanges) < SHORTEST * len(tickers):
            exchanges = []  # a part of a list would tell no exchange for all the others
        count, written = store(db, tickers, exchanges)
        print(f"companies: the list for the search: {count} tickers, {written} new or changed{'' if exchanges else ', without exchanges'}")
    except sec.Stopped as exc:
        print(f"companies: the list for the search stays as it was: {exc}")
    except Odd as exc:
        print(f"companies: the list for the search stays as it was: {exc}")
    except Exception as exc:  # noqa: BLE001 — its text could hold anything, and the log is public
        return type(exc).__name__
    return None


def records(db: Store, reader: sec.Reader) -> str | None:
    """Reads the SEC's record of the next companies of the list, the largest first, each once: where it is registered, and what its industry code
    says of its kind (SPEC-0028 REQ-2807). The kind is by the code alone, so the site calls it a proposal. What was read is kept when the SEC refuses. Gives back the
    kind of a fault of ours, or None."""
    try:
        if not db.has_traits():
            return None
        until, rows, why = reader.now() + RECORD_SECONDS, [], ""
        for cik in db.without_record(SOURCE, MOST_RECORDS):
            if reader.now() > until:
                break
            try:
                rows.append(_record(reader, cik))
            except sec.Stopped as exc:
                why = f"; {exc}"
                break
        with db.transaction():
            db.add("listing_records", rows)
        print(f"companies: the records for the search: {len(rows)} read{why}")
    except Exception as exc:  # noqa: BLE001 — its text could hold anything, and the log is public
        return type(exc).__name__
    return None


def _record(reader: sec.Reader, cik: str) -> dict[str, Any]:
    """A record that cannot be used is a row without a country or a kind, and without a form: it is asked again after a year."""
    empty = {"cik": cik, "registered_country": None, "business_country": None, "kind": None, "annual_form": None, "structured": False}
    try:
        answer = sec.parsed(reader.get(sec.submissions(int(cik))))
        if not sec.is_about(answer, int(cik)):
            return empty
        said = sec.record_of(answer)
    except sec.NotRead:
        return empty
    return empty | {"registered_country": said.registered_country, "business_country": said.business_country, "annual_form": said.annual_form, "structured": said.structured,
                    "kind": kinds.kind_of(cik, said.name, said.industry_code, None).value if said.industry_code else None}


def _asked(reader: sec.Reader, address: str) -> Any:
    try:
        return sec.parsed(reader.get(address))
    except sec.NotRead:
        return None
