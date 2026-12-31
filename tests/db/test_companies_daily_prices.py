"""D-771 point 5 (CI database): every company on the site is registered for a daily close as a share the owner adds, and the job alone may ask."""

from __future__ import annotations

import datetime as dt

from ingest.__main__ import company_symbols
from tests.db.test_companies_job import JOB
from tests.db.test_magnificent_seven import COLUMNS

ASK = "select * from companies.track_prices()"


def company(s, cik: str | None, *tickers: str | None) -> None:
    """A company with one row of details for each ticker it had, the newest last."""
    s.admin()
    [(it,)] = s.rows("insert into companies.companies (country, cik) values ('US', %s) returning id", (cik,))
    for at, ticker in enumerate(tickers):
        s.conn.execute("insert into companies.company_details (company_id, as_of, name, ticker, year_end_month, kind, accounting_rules)"
                       " values (%s, %s, 'Invented Works Inc.', %s, 12, 'ordinary', 'us_gaap')",
                       (it, dt.datetime(2026, 1, 1 + at, tzinfo=dt.timezone.utc), ticker))


def test_each_company_is_registered_as_a_share_the_owner_adds_and_no_row_twice(s) -> None:
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    s.conn.execute("select portfolio.track_symbol('TESTSHARE', 'A share', 'USD', 'NasdaqGS', 'EQUITY')")
    company(s, "9000001", "TESTOLD", "TESTNEW")
    company(s, "9000002", None)  # no ticker
    company(s, None, "TESTNOSEC")  # not from the SEC: its ticker is no US exchange's
    s.role(JOB)
    assert company_symbols(s.conn) == {"TESTNEW"}
    assert company_symbols(s.conn) == {"TESTNEW"}
    s.admin()
    [added] = s.rows(f"select {COLUMNS} from core.series where id = 'TESTSHARE'")
    assert s.rows(f"select {COLUMNS} from core.series where id = 'TESTNEW'") == [added]
    assert s.rows("select id from core.series where id in ('TESTOLD', 'TESTNOSEC')") == []
    assert not s.rows("select symbol from portfolio.tracked_symbols where symbol = 'TESTNEW'")


def test_a_row_that_is_there_stays_and_what_is_no_dollar_price_is_not_fetched(s) -> None:
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    s.conn.execute("select portfolio.track_symbol('TESTHIS', 'The name he saw', 'USD', 'NYQ', 'EQUITY')")
    s.conn.execute("select portfolio.track_symbol('TESTEUR', 'In euros', 'EUR', 'GER', 'EQUITY')")
    company(s, "9000003", "TESTHIS")
    company(s, "9000004", "TESTEUR")
    company(s, "9000005", "DGS10")  # the id of an economic series
    company(s, "9000006", "NBGGELQQQ")  # an id kept for an exchange rate that is not registered yet
    s.role(JOB)
    assert company_symbols(s.conn) == {"TESTHIS"}
    s.admin()
    assert s.rows("select title, exchange from core.series where id = 'TESTHIS'") == [("The name he saw", "NYQ")]
    assert s.rows("select source_id from core.series where id = 'DGS10'") != [("yahoo",)]
    assert s.rows("select id from core.series where id = 'NBGGELQQQ'") == []


def test_nobody_but_the_job_may_ask(s) -> None:
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    s.refused(ASK)
    s.user(s.new_account())
    s.refused(ASK)
