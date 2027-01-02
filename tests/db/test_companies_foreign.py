"""SPEC-0028 REQ-2863, REQ-2864 (CI database): companies.foreign_reports and the rate a price in dollars meets figures in another currency with. The rights
are held with those of the sister tables in tests/db/test_companies_access.py. INVENTED companies."""

from __future__ import annotations

import datetime as dt
import uuid
from decimal import Decimal
from typing import Any

import psycopg
import pytest

from ingest.companies.store import Store
from tests.db.test_companies_access import JOB, become, insert, new_company, put

E = psycopg.errors
day = dt.date.fromisoformat


def read(company: uuid.UUID, **changed: Any) -> dict[str, Any]:
    return {"company_id": company, "report_id": "0000000011-26-000020", "report_form": "20-F", "report_filed": day("2026-03-01"), "report_end": day("2025-12-31"),
            "figures_read": True, "figures_why": None, "ticker": "INV", "depositary": True, "shares_in_one": Decimal(5), "shares_read": Decimal(5), "line": "1 ADS = 5 shares",
            "quote": "each representing five shares", "place": "the cover of the annual report", "shares": Decimal(100), "shares_day": day("2025-12-31"),
            "shares_place": "dei:X", "shares_notes": []} | changed


def test_the_newest_reading_of_the_newest_report_stands(s) -> None:
    s.role(JOB)
    company = new_company(s)
    store = Store(s.conn)
    assert store.has_foreign() and store.foreign(company) == []
    put(s, "foreign_reports", read(company, report_id="0000000011-25-000001", report_filed=day("2025-03-01"), report_end=day("2024-12-31")))
    put(s, "foreign_reports", read(company, figures_read=False, figures_why="Not yet."))
    put(s, "foreign_reports", read(company))
    newest, older = store.foreign(company)
    assert (newest["report_id"], newest["figures_read"], older["report_end"]) == ("0000000011-26-000020", True, day("2024-12-31"))
    assert newest == {name: value for name, value in read(company).items() if name != "company_id"}  # as the job holds it, so an equal one is not written again
    owner = become(s, "owner")
    s.user(owner)
    assert s.rows("select report_id, figures_read from companies.foreign_reports_current where company_id = %s", (company,)) == [("0000000011-26-000020", True)]


def test_a_refused_ratio_keeps_what_was_read(s) -> None:
    s.role(JOB)
    company = new_company(s)
    put(s, "foreign_reports", read(company, shares_in_one=None, shares_read=Decimal(10), line="Two annual reports disagree."))
    [row] = Store(s.conn).foreign(company)
    assert (row["shares_in_one"], row["shares_read"]) == (None, 10)


@pytest.mark.parametrize("changed", [
    {"report_id": "x"}, {"report_form": "10-K"}, {"figures_read": False}, {"figures_why": "Why."}, {"shares_in_one": 0}, {"shares_in_one": 1001}, {"shares_read": None}, {"shares_read": 6}, {"shares_read": 0}, {"quote": None}, {"depositary": None},
    {"shares": 0}, {"shares_day": None}, {"line": " "}, {"report_end": day("2026-03-02")}])
def test_the_table_refuses_a_row_that_contradicts_itself(s, changed: dict[str, Any]) -> None:
    s.role(JOB)
    s.refused(*insert("foreign_reports", read(new_company(s), **changed)), error=E.CheckViolation)


def test_the_rate_is_the_official_one_in_force_on_the_day(s) -> None:
    s.admin()
    for series, value, of in (("NBGGELJPY", "0.018", "2030-01-04"), ("NBGGELUSD", "2.7", "2030-01-03"), ("NBGGELJPY", "0.02", "2030-01-08")):
        s.conn.execute("insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
                       " select id, %s, %s, now(), source_id, gen_random_uuid() from core.series where id = %s",
                       (day(of), Decimal(value), series))
    s.role(JOB)
    store = Store(s.conn)
    assert store.rate("JPY", day("2030-01-05")) == (Decimal("0.018") / Decimal("2.7"), day("2030-01-03"))  # a day later's rate is not of this day
    assert store.rate("JPY", day("2030-03-01")) is None and store.rate("TWD", day("2030-01-05")) is None  # too old; none at all
    assert store.rate("USD", day("2030-01-05")) == (1, day("2030-01-05"))
