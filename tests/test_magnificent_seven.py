"""The owner's order of 2026-12-28, "Magnificent 7", point 5: the seven companies are fetched every day, with their history,
whether or not a watchlist or a portfolio holds them — and the public log still names none of them."""

from __future__ import annotations

import datetime as dt
import re
from pathlib import Path

from ingest.__main__ import ALWAYS_FETCHED, select_series, shows_run_line, tracked_symbols
from ingest.job import run_start

MIGRATION = Path(__file__).parents[1] / "supabase" / "migrations" / "20261228000100_spec0023_magnificent_seven.sql"
SEVEN = {"AAPL", "MSFT", "GOOGL", "AMZN", "META", "NVDA", "TSLA"}
TODAY = dt.date(2026, 12, 28)


class Watchlist:
    """The one question `tracked_symbols` asks."""

    def __init__(self, *symbols: str) -> None:
        self.symbols = symbols

    def execute(self, sql: str) -> Watchlist:
        assert sql == "select symbol from portfolio.tracked_symbols"
        return self

    def fetchall(self) -> list[tuple[str]]:
        return [(s,) for s in self.symbols]


def fetched(*watched: str) -> list[str]:
    rows = [(sid, "yahoo", True, None) for sid in sorted(SEVEN | {"GONE", "BGEO.L"})]
    return [sid for sid, _ in select_series(rows, tracked_symbols(Watchlist(*watched)), False, TODAY)]


def test_the_seven_are_fetched_with_no_watchlist_at_all() -> None:
    assert ALWAYS_FETCHED == SEVEN
    assert fetched() == sorted(SEVEN)


def test_taking_one_out_of_a_watchlist_stops_only_a_ticker_that_is_not_one_of_them() -> None:
    assert fetched("AAPL", "BGEO.L") == sorted(SEVEN | {"BGEO.L"})
    assert fetched("BGEO.L") == sorted(SEVEN | {"BGEO.L"})
    assert fetched("AAPL") == sorted(SEVEN), "a ticker nobody holds any more is not fetched, as before"


def test_a_new_one_gets_more_than_a_month_of_history_at_its_first_daily_run() -> None:
    tracked = tracked_symbols(Watchlist())
    for sid in SEVEN:
        assert run_start(TODAY, "Daily", None, "yahoo", sid in tracked) == dt.date(2016, 12, 28)


def test_the_registry_rows_are_the_same_seven_for_the_owner_alone_and_nothing_else_is_written() -> None:
    sql = re.sub(r"--.*", "", MIGRATION.read_text(encoding="utf-8"))
    assert set(re.findall(r"\('([A-Z]+)', '[^']+'\)", sql)) == SEVEN
    assert [s for s in sql.split(";") if s.strip()] == [sql.rstrip().removesuffix(";")], "one statement"
    assert sql.strip().startswith("insert into core.series (") and sql.strip().endswith("on conflict (id) do nothing;")
    assert "portfolio" not in sql


def test_the_public_log_cannot_show_which_of_the_seven_were_held_before() -> None:
    """New ones would print ten years, old ones thirty days, in the order of the alphabet: so none prints a line."""
    assert not any(shows_run_line(sid, SEVEN) for sid in SEVEN)
