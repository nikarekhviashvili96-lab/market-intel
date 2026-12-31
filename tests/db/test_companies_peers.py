"""SPEC-0026 REQ-2613, D-761 point 3 (CI database): the peers in a real database — the job's SQL runs with its own rights alone, a set is one
statement and the newest one counts, the owner's newest word on a peer counts, and the tables refuse what the code never writes. The rights of the
tables are held with those of their sisters in tests/db/test_companies_access.py. INVENTED companies."""

from __future__ import annotations

import datetime as dt
import types
import uuid
from decimal import Decimal
from typing import Any

import psycopg
import pytest

from ingest.companies import peers, sec
from ingest.companies.store import Store
from tests.companies_stand_ins import Sec, record
from tests.db.test_companies_access import JOB, insert, measure_row, new_company, put, registries
from tests.test_companies_peer_reading import GADGETS, TRACTORS, report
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


LINK = "https://www.sec.gov/Archives/edgar/data/1/000000000126000001/inv-1.htm"


@pytest.mark.parametrize("wrong", [
    {"evidence": "size"}, {"evidence": "named"}, {"evidence": "guess"}, {"quote": "We compete."}, {"place": 0}, {"place": 13}, {"reason": " "}, {"peer_cik": "010"},
    {"evidence": "named", "quote": "We compete.", "link": "https://elsewhere.example/a.htm"}, {"evidence": "named", "quote": "We compete."},
    # the better choice (20261231000900): a naming and a likeness are never weak, a naming by third companies has its quote, a likeness has none, and a score has its parts
    {"evidence": "named", "weak": True, "quote": "We compete.", "link": LINK}, {"evidence": "named together"}, {"evidence": "named by it"}, {"evidence": "same business", "weak": True},
    {"evidence": "named together", "weak": True, "quote": "We compete.", "link": LINK}, {"evidence": "same business", "quote": "We compete.", "link": LINK},
    {"score": 5}, {"parts": "{}"}, {"score": 116, "parts": "{}"}, {"score": -1, "parts": "{}"}, {"score": 5, "parts": "[]"}, {"score": 5, "parts": '{"sells": "' + "1" * 1000 + '"}'},
])
def test_a_proposal_the_code_never_writes_is_refused(s, wrong: dict[str, Any]) -> None:
    _, company = world(s)
    good = {"company_id": company, "place": 1, "peer_cik": "10", "ticker": "T10", "name": "Invented", "evidence": "same code", "weak": False, "reason": "x", "quote": None, "link": None}
    s.refused(*insert("peer_proposals", good | wrong), error=E.CheckViolation)
    put(s, "peer_proposals", good)
    put(s, "peer_proposals", good | {"evidence": "named", "quote": "We compete.", "link": LINK})


def test_the_job_may_write_the_words_and_the_score_of_the_better_choice(s) -> None:
    """NOT RUN on the author's machine: it needs the database of GitHub."""
    _, company = world(s)
    good = {"company_id": company, "place": 1, "peer_cik": "10", "ticker": "T10", "name": "Invented", "evidence": "same code", "weak": False, "reason": "x", "quote": None, "link": None}
    for more in ({"weak": True}, {"evidence": "related code", "weak": True}, {"evidence": "named by it", "quote": "Invented 1 is a competitor.", "link": LINK},
                 {"evidence": "named together", "quote": "We compete with Invented 10.", "link": LINK}, {"evidence": "same business"},
                 {"score": Decimal("26.7"), "parts": '{"sells": "20.0", "revenue": "6.7"}'}, {"evidence": "named", "quote": "We compete.", "link": LINK, "score": 115, "parts": "{}"}):
        put(s, "peer_proposals", good | more)
    put(s, "filers", {"cik": "10", "name": "Invented", "public_float": 5 * BN, "margin": Decimal("-0.2"), "growth": Decimal("0.1"), "words": '{"gadgets": 900, "widgets": 700}', "read_on": TODAY, "tried_on": TODAY})
    s.admin()
    assert s.rows("select evidence, score, parts from companies.peer_proposals_current where company_id = %s", (company,)) == [("named", Decimal(115), "{}")], "the view shows the two new columns"


def test_the_checks_of_the_better_choice_carry_their_names_and_the_three_older_ones_are_gone(s) -> None:
    """Migration 20261231000900 drops three checks by the names PostgreSQL gave them in 20261231000500; with other names it would not have been
    applied at all. NOT RUN on the author's machine."""
    s.admin()
    names = {name for (name,) in s.rows("select conname from pg_constraint where conrelid = 'companies.peer_proposals'::regclass and contype = 'c'")}
    assert {"peer_proposals_evidence_check", "peer_proposals_weak_check", "peer_proposals_quote_check", "peer_proposals_quote_evidence_check", "peer_proposals_score_check", "peer_proposals_parts_check",
            "peer_proposals_score_parts_check"} <= names and not {"peer_proposals_check", "peer_proposals_check1"} & names
    columns = {(table, column) for table, column in s.rows("select table_name, column_name from information_schema.columns where table_schema = 'companies'"
                                                           " and table_name in ('filers', 'peer_proposals', 'peer_proposals_current')")}
    assert {("peer_proposals", "score"), ("peer_proposals", "parts"), ("peer_proposals_current", "score"), ("peer_proposals_current", "parts"),
            ("filers", "public_float"), ("filers", "margin"), ("filers", "growth"), ("filers", "words"), ("filers", "read_on"), ("filers", "tried_on")} <= columns


def test_the_jobs_own_question_whether_the_better_choice_is_there_is_no_with_half_its_columns_and_with_none(s) -> None:
    """The real Store.has_peer_score, not its stand-in, asked as the job: all eight columns, then one missing, then those of one table, then
    none. The columns are taken away inside the test's transaction, which is rolled back. NOT RUN on the author's machine."""
    def there() -> bool:
        s.role(JOB)
        return Store(s.conn).has_peer_score()

    assert there()
    s.admin()
    s.conn.execute("alter table companies.filers drop column tried_on")
    assert not there(), "one column of eight is missing"
    s.admin()
    s.conn.execute("alter table companies.peer_proposals drop column score cascade, drop column parts cascade")  # with them goes the view that shows them
    assert not there(), "one table has none of its columns, the other most"
    s.admin()
    s.conn.execute("alter table companies.filers drop column public_float, drop column margin, drop column growth, drop column words, drop column read_on")
    assert not there(), "as before the migration"
    s.role(JOB)
    assert s.rows("select count(*) from companies.filers") == [(0,)], "and the older tables still answer the job"


def test_a_run_with_the_new_rule_writes_with_the_jobs_rights_and_leaves_his_choices_as_they_were(s) -> None:
    """NOT RUN on the author's machine. The job has no right on companies.peer_choices: it can neither read nor change one, so the peer he removed
    may stand in a proposal again, and his newest word, which the site lays over every proposal (web/lib/companies/peer-set.ts), still says removed."""
    others = ((10, GADGETS, "3790"), (11, GADGETS, "3790"), (12, GADGETS, "3790"), (13, TRACTORS, "3790"), (30, TRACTORS, "2000"), (31, TRACTORS, "2000"))
    there, company = world(s, *((cik, code, 80 + cik) for cik, _, code in others))
    for cik, said, code in ((1, GADGETS, "3711"), *others):
        report(types.SimpleNamespace(sec=there), cik, said, code)
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    for cik, choice in (("12", "removed"), ("13", "confirmed"), ("99", "added")):
        put(s, "peer_choices", {"company_id": company, "created_by": owner, "peer_cik": cik, "choice": choice})
    s.admin()
    his = s.rows("select id, company_id, created_at, created_by, peer_cik, choice from companies.peer_choices order by id")
    for day in (TODAY, TODAY + dt.timedelta(days=1)):
        s.role(JOB)
        assert Store(s.conn).has_peer_score()
        assert peers.refresh(Store(s.conn), there.reader(peers.REPORT, peers.FLOAT), day) is None
        s.admin()
        found = s.rows("select peer_cik, evidence, weak, score is not null, parts is not null from companies.peer_proposals_current where company_id = %s order by place", (company,))
        assert found[:3] == [("12", "same business", False, True, True), ("11", "same business", False, True, True), ("10", "same business", False, True, True)]
        assert s.rows("select id, company_id, created_at, created_by, peer_cik, choice from companies.peer_choices order by id") == his, "no row of his is touched or added"
        assert s.rows("select peer_cik, choice from companies.peer_choices_current where company_id = %s order by peer_cik", (company,)) == [("12", "removed"), ("13", "confirmed"), ("99", "added")]
        counts = s.rows("select (select count(*) from companies.filers), (select count(*) from companies.peer_proposals)")
        if day == TODAY:
            first = counts
            assert s.rows("select words::jsonb ->> 'gadgets', read_on, tried_on, report is not null from companies.filers where cik = '10' order by id desc limit 1") == [("2", TODAY, TODAY, True)]
    assert counts == first, "the second run reads no report again and stores nothing"
    s.role(JOB)
    s.refused("select 1 from companies.peer_choices", (), error=E.InsufficientPrivilege)


@pytest.mark.parametrize("wrong", [{"public_float": 0}, {"margin": 100}, {"growth": -1}, {"words": "[]"}, {"words": '{"gadgets": "' + "9" * 30000 + '"}'}])
def test_a_fact_for_the_score_that_cannot_be_is_refused(s, wrong: dict[str, Any]) -> None:
    s.role(JOB)
    s.refused(*insert("filers", {"cik": "10", "name": "Invented", **wrong}), error=E.CheckViolation)


@pytest.mark.parametrize("wrong", [{"revenue": 5}, {"revenue": 0, "revenue_end": TODAY}, {"revenue": "NaN", "revenue_end": TODAY}, {"industry_code": "3711"}, {"industry_code": "x", "code_read_on": TODAY}])
def test_half_a_fact_of_another_company_is_refused(s, wrong: dict[str, Any]) -> None:
    s.role(JOB)
    s.refused(*insert("filers", {"cik": "10", "name": "Invented", **wrong}), error=E.CheckViolation)
