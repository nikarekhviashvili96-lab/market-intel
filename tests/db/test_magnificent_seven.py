"""The owner's order of 2026-12-28, "Magnificent 7", point 5 (CI database): the seven companies are in the registry as the
site itself would have added them, for the owner alone, and in nobody's watchlist or portfolio."""

from __future__ import annotations

from ingest.__main__ import ALWAYS_FETCHED

SEVEN = sorted(ALWAYS_FETCHED)
COLUMNS = ("source_id, definition, units, unit_symbol, frequency, transformation, stale_after_business_days, credit_line,"
           " replace(source_url, id, '*'), owner_only, quote_currency, currency, instrument_type")


def test_each_of_the_seven_is_registered_as_a_ticker_the_owner_adds(s) -> None:
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    s.conn.execute("select portfolio.track_symbol('TESTSEVEN', 'A share', 'USD', 'NasdaqGS', 'EQUITY')")
    s.admin()
    added = s.rows(f"select {COLUMNS} from core.series where id = 'TESTSEVEN'")
    got = s.rows(f"select id, short_title, {COLUMNS} from core.series where id = any(%s) order by id", (SEVEN,))
    assert [row[0] for row in got] == SEVEN and len(SEVEN) == 7
    for row in got:
        assert row[0] == row[1] and tuple(row[2:]) == tuple(added[0]), row[0]


def test_none_of_them_is_in_a_watchlist_or_a_portfolio_by_itself(s) -> None:
    s.admin()
    assert not {r[0] for r in s.rows("select symbol from portfolio.tracked_symbols")} & set(SEVEN)


def test_a_viewer_does_not_see_them(s) -> None:
    s.user(s.new_account())
    assert s.rows("select id from core.series where id = any(%s)", (SEVEN,)) == []
