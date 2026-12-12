"""Logos at Add (owner, 2026-12-12): the daily job and a backfill keep every shown price series' logo profile (website,
fund family) on its registry row — from this run's quotes, then from Yahoo for a row still without one — and never ask
Yahoo for an index or an owner-only ticker no longer tracked. No network, no database: a small in-memory registry
stands in for core.series and the Yahoo `info` call is a dict. The SQL itself runs against the real database in
tests/db/test_portfolio_access.py (grants) and in CI's ingest run."""

from __future__ import annotations

from contextlib import contextmanager
from typing import Any, Iterator

from ingest.prices import Quote, fill_profiles, missing_profiles, store_profiles

SOURCES = ("yahoo", "fmp")


class Registry:
    """core.series with the columns these functions read: id → (source_id, owner_only, instrument_type, website, family)."""

    def __init__(self, rows: dict[str, tuple[str, bool, str | None, str | None, str | None]]) -> None:
        self.rows = {k: list(v) for k, v in rows.items()}
        self.rowcount = 0

    # conn.execute(select …).fetchall()
    def execute(self, sql: str, params: tuple) -> "Registry":
        assert sql.startswith("select id, owner_only from core.series")
        sources = params[0]
        self._result = [
            (sid, r[1]) for sid, r in sorted(self.rows.items())
            if r[0] in sources and r[3] is None and r[4] is None and (r[2] or "") != "INDEX" and not sid.startswith("^")
        ]
        return self

    def fetchall(self) -> list[tuple[str, bool]]:
        return self._result

    @contextmanager
    def transaction(self) -> Iterator[None]:
        yield

    @contextmanager
    def cursor(self) -> Iterator["Registry"]:
        yield self

    # cur.execute(update …): coalesce(new, old), only when something changes
    def cur_execute(self, sql: str, params: tuple) -> None:
        website, family, sid = params[0], params[1], params[2]
        self.rowcount = 0
        row = self.rows.get(sid)
        if row is None:
            return
        new = (website if website is not None else row[3], family if family is not None else row[4])
        if (row[3], row[4]) != new:
            row[3], row[4] = new
            self.rowcount = 1


class Conn(Registry):
    def execute(self, sql: str, params: tuple) -> Any:  # type: ignore[override]
        if sql.startswith("update core.series"):
            self.cur_execute(sql, params)
            return self
        return super().execute(sql, params)


def registry() -> Conn:
    return Conn({
        "SPY": ("fmp", False, "ETF", None, None),            # shared, no profile: asked
        "VWRA.L": ("yahoo", True, "ETF", None, None),        # tracked, its quote this run gives the family
        "BGEO.L": ("yahoo", True, "EQUITY", "https://lionfinancegroup.uk", None),  # already has one: not asked
        "OLD.L": ("yahoo", True, "EQUITY", None, None),      # owner-only, no longer tracked: never asked
        "^GSPC": ("yahoo", False, "INDEX", None, None),      # an index: never asked
        "DGS10": ("fred", False, None, None, None),          # not a price series
        "NOPE": ("yahoo", False, "EQUITY", None, None),      # Yahoo gives nothing: stays without one
    })


def test_missing_profiles_are_the_shown_price_series_without_one() -> None:
    assert missing_profiles(registry(), SOURCES, tracked={"VWRA.L", "BGEO.L"}) == ["NOPE", "SPY", "VWRA.L"]


def test_fill_keeps_the_quotes_profiles_and_asks_yahoo_for_the_rest_only() -> None:
    conn = registry()
    asked: list[str] = []

    def info(symbol: str) -> object:
        asked.append(symbol)
        return {"SPY": {"fundFamily": "State Street Investment Management", "quoteType": "ETF"}}.get(symbol, {})

    quotes = {"VWRA.L": Quote(None, "USD", "ETF", None, None, None, fund_family="Vanguard Group (Ireland) Limited")}
    changed, left = fill_profiles(conn, SOURCES, {"VWRA.L", "BGEO.L"}, quotes, info)
    assert asked == ["NOPE", "SPY"]  # not VWRA.L (its quote gave it), not BGEO.L (has one), not ^GSPC, not OLD.L
    assert conn.rows["VWRA.L"][4] == "Vanguard Group (Ireland) Limited"
    assert conn.rows["SPY"][4] == "State Street Investment Management"
    assert (changed, left) == (2, 1)  # NOPE still without one: its logo is FMP's (a US ticker)


def test_a_value_yahoo_did_not_give_keeps_the_stored_one_and_a_bad_website_is_dropped() -> None:
    conn = registry()
    assert store_profiles(conn, {"BGEO.L": (None, None)}) == 0
    assert store_profiles(conn, {"BGEO.L": ("javascript:alert(1)", None)}) == 0
    assert conn.rows["BGEO.L"][3] == "https://lionfinancegroup.uk"
    assert store_profiles(conn, {"BGEO.L": ("https://lionfinancegroup.uk", None)}) == 0  # unchanged: no write counted
    assert store_profiles(conn, {"BGEO.L": ("https://www.lionfinancegroup.uk", None)}) == 1
