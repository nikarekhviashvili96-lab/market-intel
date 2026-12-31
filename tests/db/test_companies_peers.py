"""SPEC-0026 REQ-2613, D-761 point 3 (CI database): the peers in a real database — the job's SQL runs with its own rights alone, a set is one
statement and the newest one counts, the owner's newest word on a peer counts, and the tables refuse what the code never writes. The rights of the
tables are held with those of their sisters in tests/db/test_companies_access.py. INVENTED companies."""

from __future__ import annotations

import datetime as dt
import uuid
from decimal import Decimal
from typing import Any

import psycopg
import pytest

from ingest.companies import peers, sec
from ingest.companies.store import Store
from tests.companies_stand_ins import Sec, record
from tests.db.test_companies_access import JOB, insert, measure_row, new_company, put, registries
from tests.test_companies_peers import BN, frame

TODAY = dt.date(2026, 12, 31)
E = psycopg.errors


def world(s, *others: tuple[int, str, float]) -> tuple[Sec, uuid.UUID]:
    """One company on the site, number 1, code 3711, revenue 100 billion, and the others only in the SEC's list."""
    s.role(JOB)
    registries(s)
    [(company,)] = s.rows("insert into companies.companies (country, cik) values ('US', '1') returning id")
    put(s, "company_details", {"company_id": company, "name": "Invented 1", "ticker": "T1", "year_end_month": 12, "kind": "ordinary", "accounting_rules": "us_gaap", "industry_code": "3711"})
    there = Sec()
    for cik, code, _ in ((1, "3711", 100), *others):
        put(s, "listings", {"source": "sec", "ticker": f"T{cik}", "cik": str(cik), "name": f"Invented {cik}", "list_order": 1, "listed": True})
        there.answers[sec.submissions(cik)] = record(cik=cik, sic=code, sicDescription="Invented trade")
    there.answers[sec.frame(peers.REVENUE[0], 2025)] = frame({1: 100 * BN, **{cik: int(size * BN) for cik, _, size in others}})
    return there, company


def refresh(s, there: Sec, today: dt.date = TODAY) -> None:
    s.role(JOB)
    assert peers.refresh(Store(s.conn), there.reader(), today) is None


def shown(s, company: uuid.UUID) -> list[tuple[Any, ...]]:
    s.admin()
    return s.rows("select place, peer_cik, evidence from companies.peer_proposals_current where company_id = %s order by place", (company,))


def test_the_job_proposes_with_its_own_rights_and_a_second_run_adds_nothing(s) -> None:
    there, company = world(s, (10, "3711", 90), (11, "3714", 95), (12, "6021", 99))
    refresh(s, there)
    assert shown(s, company) == [(1, "10", "same code"), (2, "11", "related code")]
    before = s.rows("select (select count(*) from companies.filers), (select count(*) from companies.peer_proposals)")
    refresh(s, there, TODAY + dt.timedelta(days=1))
    s.admin()
    assert s.rows("select (select count(*) from companies.filers), (select count(*) from companies.peer_proposals)") == before


def test_a_later_and_shorter_set_replaces_the_whole_one_before(s) -> None:
    there, company = world(s, (10, "3711", 90), (11, "3711", 95))
    refresh(s, there)
    s.role(JOB)
    put(s, "listings", {"source": "sec", "ticker": "T11", "cik": "11", "name": "Invented 11", "list_order": 1, "listed": False})
    refresh(s, there)
    assert shown(s, company) == [(1, "10", "same code")]


def test_the_revenue_stored_on_the_site_is_the_size_of_its_company(s) -> None:
    there, company = world(s, (10, "3711", 90))
    refresh(s, there)  # by the SEC's list it has 100 billion, so its neighbour is asked for its industry: nobody 25 times as large is
    assert shown(s, company) == [(1, "10", "same code")]
    s.role(JOB)
    [(paper,)] = s.rows("insert into companies.documents (company_id, way, source_id, link, form, kind, is_amendment, period_end, filed, accounting_rules, currency, fingerprint)"
                        " values (%s, 'sec', '0000000001-26-000001', 'https://www.sec.gov/x', '10-K', 'annual', false, '2025-12-31', '2026-02-01', 'us_gaap', 'USD', %s) returning id",
                        (company, "a" * 64))
    [(figure,)] = s.rows("insert into companies.figures (company_id, document_id, way, mapping_version, line_id, line_version, period_start, period_end, value, unit, currency, kind, place)"
                         " select %s, %s, 'sec', 1, 'revenue', max(version), '2025-01-01', '2025-12-31', 2, 'money', 'USD', 'structured', 'x' from companies.lines returning id", (company, paper))
    measure = put(s, "measures", measure_row(company, value=Decimal(2 * BN)))["id"]
    put(s, "measure_figures", {"measure_id": measure, "figure_id": figure, "company_id": company})
    refresh(s, there)
    assert shown(s, company) == [(1, "10", "same code, other size")]


def test_his_newest_word_on_a_peer_counts_and_another_company_has_its_own(s) -> None:
    _, company = world(s)
    other = new_company(s, "Other")
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    for of, choice in ((company, "confirmed"), (company, "removed"), (other, "added"), (company, "added")):
        put(s, "peer_choices", {"company_id": of, "created_by": owner, "peer_cik": "10", "choice": choice})
        assert s.rows("select choice from companies.peer_choices_current where company_id = %s and peer_cik = '10'", (of,)) == [(choice,)]
    assert len(s.rows("select * from companies.peer_choices_current")) == 2
    s.refused(*insert("peer_choices", {"company_id": company, "created_by": owner, "peer_cik": "10", "choice": "perhaps"}), error=E.CheckViolation)


@pytest.mark.parametrize("wrong", [
    {"weak": True}, {"evidence": "size"}, {"evidence": "named"}, {"evidence": "guess"}, {"quote": "We compete."}, {"place": 0}, {"place": 13}, {"reason": " "}, {"peer_cik": "010"},
    {"evidence": "named", "quote": "We compete.", "link": "https://elsewhere.example/a.htm"}, {"evidence": "named", "quote": "We compete."},
])
def test_a_proposal_the_code_never_writes_is_refused(s, wrong: dict[str, Any]) -> None:
    _, company = world(s)
    good = {"company_id": company, "place": 1, "peer_cik": "10", "ticker": "T10", "name": "Invented", "evidence": "same code", "weak": False, "reason": "x", "quote": None, "link": None}
    s.refused(*insert("peer_proposals", good | wrong), error=E.CheckViolation)
    put(s, "peer_proposals", good)
    put(s, "peer_proposals", good | {"evidence": "named", "quote": "We compete.", "link": "https://www.sec.gov/Archives/edgar/data/1/000000000126000001/inv-1.htm"})


@pytest.mark.parametrize("wrong", [{"revenue": 5}, {"revenue": 0, "revenue_end": TODAY}, {"revenue": "NaN", "revenue_end": TODAY}, {"industry_code": "3711"}, {"industry_code": "x", "code_read_on": TODAY}])
def test_half_a_fact_of_another_company_is_refused(s, wrong: dict[str, Any]) -> None:
    s.role(JOB)
    s.refused(*insert("filers", {"cik": "10", "name": "Invented", **wrong}), error=E.CheckViolation)
