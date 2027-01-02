"""SPEC-0028 REQ-2801, REQ-2806, REQ-2807 (CI database): companies.traits and companies.listing_records. The rights are held with those of the sister tables in
tests/db/test_companies_access.py; here: the owner's word stands before every later row of the job, no run sets a main country, and the search gives each
suggestion what the SEC's record says of it. INVENTED companies."""

from __future__ import annotations

import uuid
from typing import Any

import psycopg
import pytest

from ingest.companies import kinds, listings, sec
from ingest.companies.store import Store
from tests.companies_stand_ins import Sec, record
from tests.db.test_companies_access import JOB, become, insert, new_company, put
from tests.test_companies_listings import first, names, second

E = psycopg.errors


def trait(company: uuid.UUID, **changed: Any) -> dict[str, Any]:
    return {"company_id": company, "trait": "main_country", "value": "GB", "standing": "proposed", "source": "Invented."} | changed


def test_the_owners_word_stands_before_every_later_row_of_the_job(s) -> None:
    s.role(JOB)
    company = new_company(s)
    put(s, "traits", trait(company))
    owner = become(s, "owner")
    for value in ("FR", "GE"):
        put(s, "traits", {"company_id": company, "created_by": owner, "trait": "main_country", "value": value})
    s.role(JOB)
    put(s, "traits", trait(company, value="US"))
    store = Store(s.conn)
    assert store.has_traits() and store.traits(company) == {"main_country": ("US", "proposed", "Invented.")} and store.owners_kind(company) is None
    s.user(owner)
    # the rows of one transaction may share a moment: then the later number is the newer one
    assert s.rows("select value, standing from companies.traits_current where company_id = %s", (company,)) == [("GE", "confirmed")]
    put(s, "traits", {"company_id": company, "created_by": owner, "trait": "kind", "value": "bank"})
    s.role(JOB)
    assert store.owners_kind(company) == "bank"


@pytest.mark.parametrize("changed", [
    {"standing": "set"}, {"standing": "confirmed"}, {"value": None}, {"value": "gb"}, {"value": "Georgia"}, {"source": None}, {"source": " "}, {"standing": "sure"},
    {"trait": "kind", "value": "cafe", "standing": "set"}, {"trait": "kind", "value": "bank", "standing": "stands in"}, {"trait": "currency", "value": "US"},
    {"trait": "group", "value": "korea"}, {"trait": "mood", "value": "good"}])
def test_the_table_refuses_what_no_run_may_say(s, changed: dict[str, Any]) -> None:
    s.role(JOB)
    company = new_company(s)
    s.refused(*insert("traits", trait(company, **changed)), error=E.CheckViolation)


def test_the_owner_may_not_say_what_only_the_reports_can(s) -> None:
    s.role(JOB)
    company = new_company(s)
    owner = become(s, "owner")
    for name, value in (("currency", "USD"), ("group", "us"), ("accounting_rules", "ifrs")):
        s.refused(*insert("traits", {"company_id": company, "created_by": owner, "trait": name, "value": value}), error=E.CheckViolation)
    s.refused(*insert("traits", {"company_id": company, "created_by": owner, "trait": "kind", "value": "bank", "standing": "set"}))
    for name, value in (("registered_country", "GB"), ("sector", "Banks"), ("kind", kinds.NETWORK)):
        assert put(s, "traits", {"company_id": company, "created_by": owner, "trait": name, "value": value})["standing"] == "confirmed"


def test_a_suggestion_carries_what_the_secs_record_says(s) -> None:
    some = {"BNKX": (900_001, "INVENTED BANKERS PLC"), "BNKY": (900_002, "INVENTED BANKERS TWO")}
    s.role(JOB)
    there = Sec()
    there.answers |= {sec.TICKERS: first(names(**some)), sec.EXCHANGES: second(names(**some))}
    store = Store(s.conn)
    assert listings.refresh(store, there.reader()) is None
    order = store.without_record("sec", 5_000)
    assert {"900001", "900002"} <= set(order) and len(order) == len(set(order)) and len(store.without_record("sec", 3)) == 3
    there.answers[sec.submissions(900_001)] = record(cik=900_001, sic="6021", stateOfIncorporation="X0", stateOfIncorporationDescription="United Kingdom",
                                                     filings={"recent": {"form": ["20-F"], "filingDate": ["2026-03-01"], "isXBRL": [1]}})
    put(s, "listing_records", listings._record(there.reader(), "900001"))
    assert "900001" not in store.without_record("sec", 5_000)
    s.admin()
    for cik, form, age in (("900001", "20-F", "400 days"), ("900002", None, "400 days")):  # one without an annual report is asked again after a year
        s.conn.execute("insert into companies.listing_records (cik, annual_form, structured, as_of) values (%s, %s, false, now() - %s::interval)", (cik, form, age))
    s.role(JOB)
    assert {"900001", "900002"} & set(store.without_record("sec", 5_000)) == {"900002"}
    become(s, "owner")
    asked = "select ticker, registered_country, business_country, kind, annual_form, structured from companies.search_companies('invented bankers')"
    assert s.rows(asked) == [("BNKX", "GB", None, "bank", "20-F", True), ("BNKY", None, None, None, None, None)]
    assert s.rows("select ticker from companies.search_companies('bnk')") == s.rows("select ticker from companies.search_listings('bnk')")
    become(s, "viewer")
    assert s.rows(asked) == []
