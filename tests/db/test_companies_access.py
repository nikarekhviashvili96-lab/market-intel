"""PLAN-0017 T3; SPEC-0026 REQ-2601, REQ-2603, REQ-2620, REQ-2623, AC-2601, AC-2622; ADR-0119 (CI database): the `companies` schema. The
job adds rows; the owner reads all and adds only his own choices; a viewer and an account without a role read 0 rows; `anon`
and `ai_reader` have no right; nobody changes or deletes. A US filing, a European report and an uploaded PDF go through the same
tables, the same checks and the same measures, and reading one twice adds nothing."""

from __future__ import annotations

import datetime as dt
import hashlib
import uuid
from decimal import Decimal
from typing import Any

import psycopg
import pytest
from psycopg.types.json import Jsonb

from ingest.companies import audit
from ingest.companies import measures as M
from ingest.companies.figures import Column, Document, Figure, Figures
from ingest.valuation_inputs import document as inputs_document
from ingest.valuation_inputs.rules import Stored
from tests.companies_made_up import REGISTRY, Y2024, Y2025, day, document, opening, year

E = psycopg.errors
JOB = "ingest_writer"
OUTSIDERS = ["viewer", "no role", "anon", "ai_reader"]
NO_GRANT = ("anon", "ai_reader")
# every table → a column that can be written (an identity column cannot)
TABLES = {
    "additions": "ticker", "companies": "country", "company_details": "name", "readings": "outcome", "lines": "name", "measure_definitions": "label",
    "documents": "form", "figures": "value", "document_events": "event", "checks": "status", "measures": "value", "measure_figures": "company_id",
    "industries": "playbook", "peers": "place", "valuation_inputs": "fingerprint", "listings": "name", "list_marks": "company_id",
    "quarters": "value", "filers": "name", "peer_proposals": "name", "peer_choices": "choice", "report_checks": "outcome",
    "measure_names": "short", "kept_valuations": "base", "kept_valuation_names": "name",
    "traits": "value", "listing_records": "kind", "foreign_reports": "line",
}
VIEWS = ("company_list", "figures_current", "checks_current", "measures_current", "industries_current", "peers_current", "valuation_inputs_current", "listings_current", "list_measures",
         "quarters_current", "peer_proposals_current", "peer_choices_current", "measure_names_current", "kept_valuations_list", "kept_valuations_space",
         "kept_valuations_by_company", "traits_current", "listing_records_current", "foreign_reports_current")
JOB_ADDS = set(TABLES) - {"additions", "document_events", "list_marks", "peer_choices", "kept_valuations", "kept_valuation_names"}
CHOICES = {"additions": {"ticker", "created_by", "for_comparison"}, "industries": {"company_id", "created_by", "playbook", "second_playbook"},
           "peers": {"company_id", "created_by", "place", "peer_id"}, "list_marks": {"company_id", "created_by"},
           "peer_choices": {"company_id", "created_by", "peer_cik", "choice"},
           "kept_valuations": {"company_id", "created_by", "fingerprint", "currency", "price", "price_day", "bear", "base", "bull", "difference", "methods", "depth",
                               "report_source_id", "report_filed", "form_version", "engine_version", "rules_version", "site_version", "request", "result", "beside", "renewed_from", "comparison"},
           "kept_valuation_names": {"valuation_id", "created_by", "name"}, "traits": {"company_id", "created_by", "trait", "value"}}
# what the database gives a row itself, so that no writer can date or name it: its number and its time, and who chose
OWN = {"companies": {"id", "added_at"}, "company_details": {"id", "as_of"}, "readings": {"id"}, "documents": {"id", "read_at"},
       "figures": {"id", "as_of", "period"}, "checks": {"id", "checked_at"}, "measures": {"id", "calculated_at"},
       "industries": {"id", "created_at", "created_by"}, "peers": {"id", "created_at", "created_by"}, "valuation_inputs": {"id", "made_at"}, "listings": {"id", "as_of", "words"},
       "quarters": {"id", "calculated_at"}, "report_checks": {"id", "checked_at"}, "measure_names": {"id", "given_at"},
       "filers": {"id", "as_of"}, "peer_proposals": {"id", "created_at"},
       "traits": {"id", "created_at", "created_by"}, "listing_records": {"id", "as_of"}, "foreign_reports": {"id", "read_at"}}
LINES, MAPPING, RULES = REGISTRY.version[0], 1, 1
NOW = dt.datetime(2026, 12, 29, 12, tzinfo=dt.UTC)
WAYS = ("sec", "xbrl_org", "pdf")


def sha(*of: object) -> str:
    return hashlib.sha256(repr(of).encode()).hexdigest()


# ---------------------------------------------------------------- writing a row


def insert(table: str, *rows: dict[str, Any], more: str = "") -> tuple[str, tuple]:
    """One statement, whatever the number of rows."""
    one = "(" + ", ".join(["%s"] * len(rows[0])) + ")"
    return (f"insert into companies.{table} ({', '.join(rows[0])}) values {', '.join([one] * len(rows))} {more}",
            tuple(value for row in rows for value in row.values()))


def put(s, table: str, *rows: dict[str, Any], more: str = "returning *") -> dict[str, Any]:
    """Adds the rows and gives the first back; nothing when it was there already."""
    cursor = s.conn.execute(*insert(table, *rows, more=more))
    found = cursor.fetchone()
    return dict(zip([column.name for column in cursor.description], found, strict=True)) if found else {}


def become(s, who: str) -> uuid.UUID | None:
    if who == "anon":
        s.anon()
    elif who in ("ai_reader", JOB):
        s.role(who)
    else:
        uid = s.new_account()
        if who == "owner":
            s.make_owner(uid)
        elif who == "no role":
            s.admin()
            s.conn.execute("delete from core.user_roles where user_id = %s", (uid,))
        s.user(uid)
        return uid
    return None


def registries(s) -> None:
    """What the job does first: the rows of its files, each version once."""
    for line in REGISTRY.lines.values():
        put(s, "lines", {"id": line.id, "version": LINES, "name": line.name, "meaning": line.meaning, "unit": line.unit, "statement": line.statement,
                         "period": line.period, "one_off": line.one_off}, more="on conflict do nothing returning *")
    for one in REGISTRY.measures.values():
        put(s, "measure_definitions", {
            "id": one.id, "version": one.version, "label": one.label, "words": one.words, "expression": one.expression, "unit": one.unit,
            "fits": list(one.fits), "places": list(one.places), "better": one.better, "source": one.source,
            "fingerprint": REGISTRY.fingerprint(one.id)}, more="on conflict do nothing returning *")


def new_company(s, name: str = "Invented", **ids: Any) -> uuid.UUID:
    cid = put(s, "companies", {"country": "US", **ids})["id"]
    put(s, "company_details", {"company_id": cid, "name": name, "ticker": "INV", "year_end_month": 12, "kind": "ordinary", "accounting_rules": "us_gaap"})
    return cid


def document_row(company: uuid.UUID, way: str = "sec", name: str = "annual-2025", **changed: Any) -> dict[str, Any]:
    pdf, print_ = way == "pdf", sha(way, name)
    return {
        "company_id": company, "way": way, "source_id": print_ if pdf else name, "form": "10-K" if way == "sec" else "annual report", "kind": "annual",
        "link": {"sec": f"https://www.sec.gov/Archives/{name}/", "pdf": None}.get(way, f"https://invented.example/{name}"),
        "period_start": day("2025-01-01"), "period_end": day("2025-12-31"), "filed": day("2026-02-01"), "currency": "USD" if way == "sec" else "EUR",
        "accounting_rules": "us_gaap" if way == "sec" else "ifrs", "fingerprint": print_, "file_name": "report.pdf" if pdf else None,
        "uploaded_at": NOW if pdf else None} | changed


def figure_row(company: uuid.UUID, document_id: uuid.UUID, way: str = "sec", /, **changed: Any) -> dict[str, Any]:
    pdf = way == "pdf"
    return {
        "company_id": company, "document_id": document_id, "way": way, "mapping_version": MAPPING, "line_id": "revenue", "line_version": LINES,
        "period_start": day("2025-01-01"), "period_end": day("2025-12-31"), "value": Decimal(1000), "unit": "money", "currency": "USD",
        "kind": "stated" if pdf else "structured", "place": "Revenue", "page": 41 if pdf else None, "quote": "Revenue 1,000" if pdf else None} | changed


# ---------------------------------------------------------------- the job of T4, in small


def store(s, company: uuid.UUID, way: str) -> Figures:
    """Two annual reports of the invented company through one way in: documents, figures, checks and measures. Gives back the
    figures as they were READ from the tables; what is calculated is calculated from those."""
    again = "on conflict do nothing returning *"
    of_2024 = document("annual-2024", "2025-02-01", way=way)
    of_2025 = document("annual-2025", "2026-02-01", way=way)
    for of, start, found in ((of_2024, "2024-01-01", year(2024, Y2024, of_2024)),
                             (of_2025, "2025-01-01", [*year(2025, Y2025, of_2025), *opening(2025, Y2024, of_2025)])):
        row = document_row(company, way, of.id, period_start=day(start), period_end=day(start.replace("01-01", "12-31")), filed=of.filed)
        put(s, "documents", row, more=again)
        [(document_id,)] = s.rows("select id from companies.documents where company_id = %s and source_id = %s", (company, row["source_id"]))
        for figure in found:
            unit = REGISTRY.lines[figure.line].unit
            put(s, "figures", figure_row(company, document_id, way, line_id=figure.line, period_start=figure.start, period_end=figure.end, value=figure.value,
                                         unit=unit, currency=row["currency"] if unit == "money" else None, place=figure.place), more=again)
    figures, ids = load(s, company)
    checks = audit.run(figures, REGISTRY.lines)
    for check in checks:
        put(s, "checks", {
            "company_id": company, "document_id": uuid.UUID(check.document.id), "mapping_version": MAPPING, "rules_version": RULES, "name": check.name,
            "period_start": check.start, "period_end": check.end, "status": check.status, "difference": check.difference,
            "because": check.because or None}, more=again)
    about = M.Company("ordinary", figures, failed=audit.failed(checks))
    for column in figures.columns():
        for one in REGISTRY.measures:
            keep(s, company, M.calculate(REGISTRY, about, one, column), column, ids, "USD" if way == "sec" else "EUR")
    s.conn.execute("set constraints all immediate")  # as at the end of the job's transaction
    s.conn.execute("set constraints all deferred")
    return figures


def keep(s, company: uuid.UUID, result: M.Result, column: Column, ids: dict[Figure, int], currency: str) -> None:
    unit = REGISTRY.measures[result.measure].unit
    used = [ids[reported.last] for reported in result.figures]
    row = put(s, "measures", {
        "company_id": company, "measure_id": result.measure, "measure_version": result.version, "unit": unit, "basis": "fiscal year",
        "fiscal_year": column.fiscal_year, "period_start": column.start, "period_end": column.end, "value": result.value,
        "currency": currency if unit == "money" and result.value is not None else None, "reason": result.reason or None, "detail": result.detail or None,
        "notes": list(result.notes), "restated": result.restated, "failed_checks": [check.name for check in result.failed_checks],
        "fingerprint": sha(result.measure, result.version, str(result.value), result.reason, used)}, more="on conflict do nothing returning *")
    if row and used:
        put(s, "measure_figures", *({"measure_id": row["id"], "figure_id": figure, "company_id": company} for figure in used))


def shown(s, sql: str, params: tuple) -> list[tuple]:
    """What a "newest rows" view shows. The job has no right on the views (it reads the tables), so the tables' owner looks;
    afterwards the job goes on."""
    s.refused(sql, params)
    s.admin()
    found = s.rows(sql, params)
    s.role(JOB)
    return found


def load(s, company: uuid.UUID) -> tuple[Figures, dict[Figure, int]]:
    ids = {}
    for number, line, value, end, start, segment, place, note, *of in s.rows(
            "select f.id, f.line_id, f.value, f.period_end, f.period_start, f.segment, f.place, f.note, d.id::text, d.kind, d.filed, d.link, d.is_amendment,"
            " d.way from companies.figures f join companies.documents d on d.id = f.document_id where f.company_id = %s and f.mapping_version = %s"
            " order by f.id", (company, MAPPING)):
        ids[Figure(line, value, end, Document(*of), place, start, segment, note or "")] = number
    return Figures(ids), ids


def counts(s) -> dict[str, int]:
    s.admin()
    return {table: s.rows(f"select count(*) from companies.{table}")[0][0] for table in TABLES}


def seed(s) -> tuple[uuid.UUID, uuid.UUID]:
    """At least one row in every table and every view; the owner and the company."""
    owner = become(s, "owner")
    addition = put(s, "additions", {"ticker": "INV", "created_by": owner})["id"]
    s.role(JOB)
    registries(s)
    company, peer = new_company(s, addition_id=addition), new_company(s, "Peer")
    paper = put(s, "documents", document_row(company, "pdf"))["id"]
    figure = put(s, "figures", figure_row(company, paper, "pdf"))["id"]
    put(s, "checks", {"company_id": company, "document_id": paper, "mapping_version": 1, "rules_version": 1, "name": audit.BALANCE,
                      "period_end": day("2025-12-31"), "status": "passed", "difference": 0})
    measure = put(s, "measures", measure_row(company))["id"]
    put(s, "measure_figures", {"measure_id": measure, "figure_id": figure, "company_id": company})
    put(s, "industries", {"company_id": company, "playbook": "software", "reason": "Its industry code is that of software."})
    put(s, "peers", {"company_id": company, "place": 1, "peer_id": peer})
    put(s, "valuation_inputs", inputs_row(company))
    put(s, "listings", {"source": "sec", "ticker": "INV", "cik": "11", "name": "Invented", "list_order": 1, "listed": True})
    put(s, "measure_names", {"measure_id": "net_debt", "short": "Net debt", "tells": "What it would still owe."})
    put(s, "quarters", {"company_id": company, "kind": "measure", "item_id": "net_debt", "item_version": 1, "unit": "money", "fiscal_year": 2025, "quarter": 4,
                        "quarter_start": day("2025-10-01"), "quarter_end": day("2025-12-31"), "basis": "at the quarter's end",
                        "reason": "not enough history", "fingerprint": sha("quarter")})
    put(s, "filers", {"cik": "11", "name": "Invented"})
    put(s, "traits", {"company_id": company, "trait": "main_country", "value": "GB", "standing": "stands in", "source": "Invented."})
    put(s, "listing_records", {"cik": "11", "registered_country": "GB", "kind": "bank", "annual_form": "20-F", "structured": True})
    put(s, "foreign_reports", {"company_id": company, "report_id": "0000000011-26-000020", "report_form": "20-F", "report_filed": day("2026-03-01"), "figures_read": True,
                               "ticker": "INV", "line": "Not known."})
    put(s, "peer_proposals", {"company_id": company, "place": 1, "peer_cik": "12", "ticker": "PEER", "name": "Peer", "evidence": "same code", "weak": False, "reason": "Invented."})
    put(s, "readings", {"addition_id": addition, "company_id": company, "started_at": NOW, "ended_at": NOW, "outcome": "stored"})
    put(s, "report_checks", {"company_id": company, "outcome": "nothing new", "newest_id": "0000000001-26-000001", "newest_form": "10-K",
                             "newest_filed": day("2026-02-01")})
    s.admin()
    put(s, "peer_choices", {"company_id": company, "created_by": owner, "peer_cik": "12", "choice": "confirmed"})
    put(s, "document_events", {"company_id": company, "document_id": paper, "event": "confirmed", "mapping_version": 1, "created_by": owner})
    put(s, "list_marks", {"company_id": company, "created_by": owner})
    valuation = put(s, "kept_valuations", kept_row(company, owner))["id"]
    put(s, "kept_valuation_names", {"valuation_id": valuation, "created_by": owner, "name": "My case"})
    s.conn.execute("set constraints all immediate")
    s.conn.execute("set constraints all deferred")
    return owner, company


def kept_row(company: uuid.UUID, owner: uuid.UUID | None, print_: str = "first") -> dict[str, Any]:
    """A kept valuation of the owner's (SPEC-0028 section 4j), as the site writes it."""
    return {"company_id": company, "created_by": owner, "fingerprint": sha(print_), "currency": "USD", "base": 1, "methods": ["dcf"], "depth": "calculation",
            "form_version": 1, "engine_version": "1", "rules_version": 2, "request": "{}", "result": "{}", "beside": "{}",
            "report_source_id": "INV-10K", "report_filed": dt.date(2026, 7, 30)}


def inputs_row(company: uuid.UUID, **changed: Any) -> dict[str, Any]:
    """The document of an invented company's inputs of the valuation, as the job writes it (PLAN-0018 T4)."""
    plain = inputs_document.to_document(Stored("INV", (), financial=True)) | changed.pop("document", {})
    return {"company_id": company, "shape_version": plain["shape"], "mapping_version": MAPPING, "fingerprint": inputs_document.fingerprint(plain),
            "document": Jsonb(plain)} | changed


def measure_row(company: uuid.UUID, **changed: Any) -> dict[str, Any]:
    return {"company_id": company, "measure_id": "revenue_shown", "measure_version": REGISTRY.measures["revenue_shown"].version, "unit": "money",
            "basis": "fiscal year", "fiscal_year": 2025, "period_start": day("2025-01-01"), "period_end": day("2025-12-31"), "value": Decimal(1000),
            "currency": "USD", "reason": None, "fingerprint": sha("one")} | changed


# ---------------------------------------------------------------- each role against each table


def test_the_owner_reads_every_table_and_view(s) -> None:
    owner, _ = seed(s)
    s.user(owner)
    for name in (*TABLES, *VIEWS):
        assert s.rows(f"select * from companies.{name}") != [], name


@pytest.mark.parametrize("who", OUTSIDERS)
def test_an_outsider_reads_no_row_and_writes_nothing(s, who: str) -> None:
    owner, company = seed(s)
    before = counts(s)
    uid = become(s, who)
    for name in (*TABLES, *VIEWS):
        if who in NO_GRANT:
            s.refused(f"select * from companies.{name}")
        else:
            assert s.rows(f"select * from companies.{name}") == [], name
    for table in set(TABLES) - set(CHOICES):
        s.refused(f"insert into companies.{table} default values")
    for named in (uid or owner, owner, None):
        s.refused(*insert("additions", {"ticker": "NEW", "created_by": named}))
        s.refused(*insert("additions", {"ticker": "NEW", "created_by": named, "for_comparison": True}))
        s.refused(*insert("list_marks", {"company_id": company, "created_by": named}))
        s.refused(*insert("industries", {"company_id": company, "created_by": named, "playbook": "retail"}))
        s.refused(*insert("peers", {"company_id": company, "created_by": named, "place": 2, "peer_id": uuid.uuid4()}))
        s.refused(*insert("peer_choices", {"company_id": company, "created_by": named, "peer_cik": "12", "choice": "removed"}))
        s.refused(*insert("traits", {"company_id": company, "created_by": named, "trait": "kind", "value": "bank"}))
    assert counts(s) == before


@pytest.mark.parametrize("who", ["owner", JOB, *OUTSIDERS])
def test_no_role_changes_deletes_or_truncates(s, who: str) -> None:
    owner, _ = seed(s)
    before = counts(s)
    s.user(owner) if who == "owner" else become(s, who)
    for table, column in TABLES.items():
        s.refused(f"update companies.{table} set {column} = {column}")
        s.refused(f"delete from companies.{table}")
        s.refused(f"truncate companies.{table} cascade")
    assert counts(s) == before


def test_even_the_tables_owner_cannot_change_delete_or_truncate(s) -> None:
    seed(s)
    s.admin()
    for table, column in TABLES.items():
        s.refused(f"update companies.{table} set {column} = {column}", error=E.RaiseException)  # core.refuse_change()
        s.refused(f"delete from companies.{table}", error=E.RaiseException)
        s.refused(f"truncate companies.{table} cascade", error=E.RaiseException)


def test_the_owner_writes_only_his_choices_and_only_in_his_own_name(s) -> None:
    owner, company = seed(s)
    s.admin()
    [(peer,)] = s.rows("select peer_id from companies.peers")
    s.user(owner)
    [(valuation,)] = s.rows("select id from companies.kept_valuations")
    for table in set(TABLES) - set(CHOICES):
        s.refused(f"insert into companies.{table} default values")
    good = {"additions": {"ticker": "MSFT"}, "industries": {"company_id": company, "playbook": "retail", "second_playbook": "software"},
            "peers": {"company_id": company, "place": 1, "peer_id": peer}, "list_marks": {"company_id": peer},
            "peer_choices": {"company_id": company, "peer_cik": "12", "choice": "removed"},
            "kept_valuations": {key: value for key, value in kept_row(company, None, "second").items() if key != "created_by"},
            "kept_valuation_names": {"valuation_id": valuation, "name": "Other"}, "traits": {"company_id": company, "trait": "main_country", "value": "GE"}}
    for table, row in good.items():
        s.refused(*insert(table, {**row, "created_by": uuid.uuid4()}))
        s.refused(*insert(table, {**row, "created_by": None}))  # not in the system's name either
        s.refused(*insert(table, {**row, "created_by": owner, "created_at": NOW}))  # the time is the database's own
        assert put(s, table, {**row, "created_by": owner})["created_by"] == owner
    s.refused(*insert("industries", {**good["industries"], "created_by": owner, "reason": "x"}))


def test_the_job_reads_what_it_needs_and_makes_no_choice_for_the_owner(s) -> None:
    owner, company = seed(s)
    s.role(JOB)
    for name in JOB_ADDS:
        assert s.rows(f"select * from companies.{name}") != [], name
    assert [ticker for _, ticker in s.rows("select id, ticker from companies.additions")] == ["INV"]
    s.refused("select created_by from companies.additions")
    # the daily check leaves out what was read for a comparison (D-758 A6): the job reads the mark, and not who made it
    assert s.rows("select for_comparison from companies.additions") == [(False,)] and s.rows("select company_id from companies.list_marks") == [(company,)]
    s.refused("select created_by from companies.list_marks")
    s.refused("select * from companies.list_marks")
    s.refused(*insert("list_marks", {"company_id": company, "created_by": owner}))
    s.refused("select * from companies.peer_choices")
    s.refused(*insert("peer_choices", {"company_id": company, "created_by": owner, "peer_cik": "12", "choice": "removed"}))
    s.refused("select * from companies.document_events")
    s.refused("insert into companies.document_events default values")
    s.refused(*insert("additions", {"ticker": "NEW", "created_by": owner}))
    s.refused(*insert("industries", {"company_id": company, "created_by": owner, "playbook": "retail"}))
    s.refused(*insert("peers", {"company_id": company, "created_by": owner, "place": 2, "peer_id": company}))


def test_the_job_cannot_date_a_row_or_give_it_a_number(s) -> None:
    s.role(JOB)
    for table, columns in OWN.items():
        for column in columns:
            s.refused(f"insert into companies.{table} ({column}) values (default)")


# ---------------------------------------------------------------- the rights, exactly, from the catalogue


def test_the_rights_on_the_schema_are_exactly_these(s) -> None:
    s.admin()
    who = "coalesce(r.rolname, 'public'), a.privilege_type"
    given = "cross join lateral aclexplode({}) a left join pg_roles r on r.oid = a.grantee"
    assert set(s.rows(f"select {who} from pg_namespace n {given.format('n.nspacl')} where n.nspname = 'companies' and a.grantee <> n.nspowner")) == {
        ("authenticated", "USAGE"), (JOB, "USAGE")}
    # tables, views and sequences: a sequence with any right would show here
    assert set(s.rows(f"select c.relname, {who} from pg_class c {given.format('c.relacl')}"
                      " where c.relnamespace = 'companies'::regnamespace and a.grantee <> c.relowner")) == {
        *((name, "authenticated", "SELECT") for name in (*TABLES, *VIEWS)), *((name, JOB, "SELECT") for name in JOB_ADDS)}
    columns = set(s.rows("select c.relname, t.attname from pg_class c join pg_attribute t on t.attrelid = c.oid"
                         " where c.relnamespace = 'companies'::regnamespace and c.relkind = 'r' and t.attnum > 0 and not t.attisdropped"))
    assert set(s.rows(f"select c.relname, t.attname, {who} from pg_class c join pg_attribute t on t.attrelid = c.oid {given.format('t.attacl')}"
                      " where c.relnamespace = 'companies'::regnamespace and a.grantee <> c.relowner")) == {
        *((table, column, "authenticated", "INSERT") for table, columns in CHOICES.items() for column in columns),
        *(("additions", column, JOB, "SELECT") for column in ("id", "created_at", "ticker", "for_comparison")), ("list_marks", "company_id", JOB, "SELECT"),
        *((table, column, JOB, "INSERT") for table, column in columns if table in JOB_ADDS and column not in OWN.get(table, set()))}
    assert s.rows("select * from pg_default_acl where defaclnamespace = 'companies'::regnamespace") == []


def test_every_table_has_its_row_rules_and_no_view_goes_around_them(s) -> None:
    s.admin()
    assert dict(s.rows("select relname, relrowsecurity from pg_class where relnamespace = 'companies'::regnamespace and relkind in ('r', 'p')")) == {
        table: True for table in TABLES}
    assert dict(s.rows("select relname, reloptions from pg_class where relnamespace = 'companies'::regnamespace and relkind in ('v', 'm')")) == {
        view: ["security_invoker=true"] for view in VIEWS}
    assert set(s.rows("select tablename, cmd, roles::text[]::text from pg_policies where schemaname = 'companies'")) == {
        *((table, "SELECT", "{authenticated}") for table in TABLES), *((table, "INSERT", "{authenticated}") for table in CHOICES),
        *((table, "SELECT", f"{{{JOB}}}") for table in JOB_ADDS | {"additions", "list_marks"}), *((table, "INSERT", f"{{{JOB}}}") for table in JOB_ADDS)}


def test_the_functions_run_with_no_more_than_the_callers_rights_but_two_and_each_may_be_called_by_one_role_at_most(s) -> None:
    """Two run with their owner's rights. `delete_kept_valuation` deletes one kept valuation of the calling owner (tests/db/test_companies_kept_valuations.py).
    `track_prices` adds registry rows for the companies on the site, takes no argument, and spares the
    job the right to add rows to core.series (migration 20261231000750). Only the job may call it."""
    s.admin()
    found = s.rows("select p.oid, p.proname, p.prosecdef, p.proconfig from pg_proc p where p.pronamespace = 'companies'::regnamespace order by p.proname")
    assert [(name, definer, settings) for _, name, definer, settings in found] == [
        ("delete_kept_valuation", True, ['search_path=""']), ("measure_has_its_figures", False, ['search_path=""']), ("refuse_other_delete", False, ['search_path=""']), ("search_companies", False, ['search_path=""']), ("search_listings", False, ['search_path=""']), ("track_prices", True, ['search_path=""'])]
    for number, name, *_ in found:
        for role in ("anon", "authenticated", "ai_reader", "service_role", JOB):
            may = (name, role) in {("search_companies", "authenticated"), ("search_listings", "authenticated"), ("delete_kept_valuation", "authenticated"), ("track_prices", JOB)}
            assert s.rows("select has_function_privilege(%s, %s::oid, 'EXECUTE')", (role, number)) == [(may,)], (name, role)
    assert s.rows("select pronargs from pg_proc where oid = 'companies.track_prices()'::regprocedure") == [(0,)]
    assert s.rows("select has_any_column_privilege(%s, 'core.series', 'INSERT')", (JOB,)) == [(False,)]


# ---------------------------------------------------------------- the three shapes of document


def test_three_ways_in_give_the_same_checks_and_the_same_measures(s) -> None:
    s.role(JOB)
    registries(s)
    checked, calculated = {}, {}
    for way in WAYS:
        company = new_company(s)
        store(s, company, way)
        checked[way] = shown(s, "select name, period_end, status, difference from companies.checks_current where company_id = %s order by 1, 2, 3, 4", (company,))
        calculated[way] = shown(s, "select measure_id, fiscal_year, value, reason from companies.measures_current where company_id = %s order by 1, 2",
                                (company,))
    assert checked["sec"] == checked["xbrl_org"] == checked["pdf"] and calculated["sec"] == calculated["xbrl_org"] == calculated["pdf"]
    assert len(calculated["sec"]) == 2 * len(REGISTRY.measures)
    of_2025 = {name: value for name, fiscal_year, value, _ in calculated["sec"] if fiscal_year == 2025}
    assert of_2025["revenue_growth"] == Decimal("0.25") and of_2025["net_debt"] == 200_000_000  # 1000 / 800 - 1; 400 - 200
    assert ("the balance sheet balances", day("2025-12-31"), "passed", 0) in checked["sec"]


@pytest.mark.parametrize("way", WAYS)
def test_a_second_reading_adds_nothing(s, way: str) -> None:
    s.role(JOB)
    registries(s)
    company = new_company(s)
    first = store(s, company, way)
    before = counts(s)
    assert before["documents"] == 2 and min(before[table] for table in ("figures", "checks", "measures", "measure_figures")) > 0
    s.role(JOB)
    registries(s)
    assert store(s, company, way).all == first.all
    assert counts(s) == before


def test_a_company_is_there_once(s) -> None:
    s.role(JOB)
    new_company(s, cik="999999901", lei="INVENTED000000000001", registry_number="1")
    for again in ({"cik": "999999901"}, {"lei": "INVENTED000000000001"}, {"registry_number": "1"}):
        s.refused(*insert("companies", {"country": "US", **again}), error=E.UniqueViolation)
    put(s, "companies", {"country": "GE", "registry_number": "1"})  # another country's register


def test_a_corrected_mapping_is_a_new_set_of_figures_beside_the_old_one(s) -> None:
    s.role(JOB)
    registries(s)
    company = new_company(s)
    of = put(s, "documents", document_row(company))["id"]
    put(s, "figures", figure_row(company, of), figure_row(company, of, line_id="net_income"))
    s.refused(*insert("figures", figure_row(company, of, value=Decimal(999))), error=E.UniqueViolation)  # one value per document and mapping
    put(s, "figures", figure_row(company, of, mapping_version=2, value=Decimal(999)))
    assert shown(s, "select line_id, value from companies.figures_current where company_id = %s", (company,)) == [("revenue", 999)]
    assert s.rows("select count(*) from companies.figures where company_id = %s", (company,)) == [(3,)]


def test_only_an_uploaded_file_waits_for_the_owners_word(s) -> None:
    owner = become(s, "owner")
    s.role(JOB)
    registries(s)
    company = new_company(s)
    paper, filing = (put(s, "documents", document_row(company, way))["id"] for way in ("pdf", "sec"))
    put(s, "figures", figure_row(company, paper, "pdf"), figure_row(company, filing))
    confirmed = "select way, confirmed from companies.figures_current order by way"
    s.user(owner)
    assert s.rows(confirmed) == [("pdf", False), ("sec", None)]
    s.admin()
    event = {"company_id": company, "document_id": paper, "event": "confirmed", "mapping_version": 1, "created_by": owner}
    for wrong in ({"created_by": None}, {"mapping_version": None}, {"event": "file deleted"}, {"event": "file deleted", "mapping_version": None}):
        s.refused(*insert("document_events", {**event, **wrong}), error=E.CheckViolation)
    s.refused(*insert("document_events", {**event, "document_id": filing}), error=E.ForeignKeyViolation)  # a filing has no file of ours
    put(s, "document_events", event)
    put(s, "document_events", {"company_id": company, "document_id": paper, "event": "file deleted", "reason": "confirmed by the owner"})
    s.user(owner)
    assert s.rows(confirmed) == [("pdf", True), ("sec", None)]


# ---------------------------------------------------------------- what a row may hold


@pytest.mark.parametrize("way, wrong, error", [
    ("sec", {"document_id": None}, E.NotNullViolation), ("sec", {"document_id": uuid.uuid4()}, E.ForeignKeyViolation),
    ("sec", {"place": None}, E.NotNullViolation), ("sec", {"place": " "}, E.CheckViolation),
    ("sec", {"period_end": None}, E.NotNullViolation), ("sec", {"period_start": day("2026-01-01")}, E.CheckViolation),
    ("sec", {"period_start": None}, E.ForeignKeyViolation),  # revenue runs over a period
    ("sec", {"line_id": "total_assets"}, E.ForeignKeyViolation),  # and total assets stand at a day
    ("sec", {"line_id": "no_such_line"}, E.ForeignKeyViolation), ("sec", {"unit": "shares", "currency": None}, E.ForeignKeyViolation),
    ("sec", {"currency": None}, E.CheckViolation), ("sec", {"value": None}, E.NotNullViolation), ("sec", {"value": Decimal("NaN")}, E.CheckViolation),
    ("sec", {"value": Decimal("Infinity")}, E.CheckViolation), ("sec", {"kind": "stated"}, E.CheckViolation),  # stated in the text, without a quote
    ("sec", {"way": "pdf", "kind": "stated", "page": 1}, E.ForeignKeyViolation),  # another way in than its document's
    ("pdf", {"page": None}, E.CheckViolation), ("pdf", {"page": 0}, E.CheckViolation), ("pdf", {"kind": "structured"}, E.CheckViolation),
    ("pdf", {"quote": "x" * 501}, E.CheckViolation),
], ids=str)
def test_a_figure_without_its_source_is_refused(s, way: str, wrong: dict[str, Any], error: type[Exception]) -> None:
    s.role(JOB)
    registries(s)
    company, other = new_company(s), new_company(s)
    of = put(s, "documents", document_row(company, way))["id"]
    s.refused(*insert("figures", figure_row(company, of, way, **wrong)), error=error)
    s.refused(*insert("figures", figure_row(other, of, way)), error=E.ForeignKeyViolation)  # another company's document
    put(s, "figures", figure_row(company, of, way))


@pytest.mark.parametrize("way, wrong, error", [
    ("sec", {"link": None}, E.CheckViolation), ("sec", {"link": "https://invented.example/a"}, E.CheckViolation),
    ("xbrl_org", {"link": "http://invented.example/a"}, E.CheckViolation), ("xbrl_org", {"link": "javascript:alert(1)"}, E.CheckViolation),
    ("xbrl_org", {"link": None}, E.CheckViolation), ("sec", {"filed": None}, E.NotNullViolation), ("sec", {"filed": day("2025-06-01")}, E.CheckViolation),
    ("sec", {"form": None}, E.NotNullViolation), ("sec", {"fingerprint": None}, E.NotNullViolation), ("sec", {"fingerprint": "abc"}, E.CheckViolation),
    ("sec", {"uploaded_at": NOW}, E.CheckViolation), ("pdf", {"uploaded_at": None}, E.CheckViolation), ("pdf", {"file_name": None}, E.CheckViolation),
    ("pdf", {"source_id": "another"}, E.CheckViolation), ("fax", {}, E.CheckViolation), ("sec", {"company_id": uuid.uuid4()}, E.ForeignKeyViolation),
], ids=str)
def test_a_document_that_cannot_be_traced_is_refused(s, way: str, wrong: dict[str, Any], error: type[Exception]) -> None:
    s.role(JOB)
    company = new_company(s)
    s.refused(*insert("documents", document_row(company, way, **wrong)), error=error)


def test_an_amendment_names_a_document_of_the_same_company(s) -> None:
    s.role(JOB)
    company, other = new_company(s), new_company(s)
    first = put(s, "documents", document_row(company))["id"]
    amended = {"name": "amended", "form": "10-K/A", "amends_id": first}
    s.refused(*insert("documents", document_row(company, **amended)), error=E.CheckViolation)  # not marked as an amendment
    s.refused(*insert("documents", document_row(other, is_amendment=True, **amended)), error=E.ForeignKeyViolation)
    put(s, "documents", document_row(company, is_amendment=True, **amended))
    put(s, "documents", document_row(company, name="unnamed", is_amendment=True))  # the source does not say which


@pytest.mark.parametrize("wrong, error", [
    ({"value": None, "currency": None}, E.CheckViolation), ({"reason": "not enough history"}, E.CheckViolation),
    ({"value": None, "currency": None, "reason": "no idea"}, E.CheckViolation), ({"period_end": None}, E.CheckViolation),
    ({"fiscal_year": None}, E.CheckViolation), ({"currency": None}, E.CheckViolation), ({"value": Decimal("NaN")}, E.CheckViolation),
    ({"unit": "percent", "currency": None}, E.ForeignKeyViolation), ({"measure_version": 99}, E.ForeignKeyViolation),
    ({"close_day": day("2026-03-02")}, E.CheckViolation),
], ids=str)
def test_a_measure_has_a_value_or_a_reason_and_one_definition(s, wrong: dict[str, Any], error: type[Exception]) -> None:
    s.role(JOB)
    registries(s)
    s.refused(*insert("measures", measure_row(new_company(s), **wrong)), error=error)


def test_a_value_that_names_no_figure_is_refused_at_the_end_of_the_transaction(s) -> None:
    s.role(JOB)
    registries(s)
    company = new_company(s)
    with pytest.raises(E.CheckViolation, match="names no figure"), s.conn.transaction():
        put(s, "measures", measure_row(company))
        s.conn.execute("set constraints all immediate")
    put(s, "measures", measure_row(company, value=None, currency=None, fiscal_year=None, period_start=None, period_end=None, reason="not enough history"))
    s.conn.execute("set constraints all immediate")  # an empty cell needs none


def test_a_measure_rests_on_figures_of_its_own_company(s) -> None:
    s.role(JOB)
    registries(s)
    company, other = new_company(s), new_company(s)
    figure = put(s, "figures", figure_row(other, put(s, "documents", document_row(other))["id"]))["id"]
    measure = put(s, "measures", measure_row(company))["id"]
    for named in (company, other):
        s.refused(*insert("measure_figures", {"measure_id": measure, "figure_id": figure, "company_id": named}), error=E.ForeignKeyViolation)


@pytest.mark.parametrize("wrong", [
    {"status": "not checked"}, {"status": "not checked", "difference": None}, {"status": "passed", "difference": None},
    {"status": "failed", "because": "x"}, {"status": "fine"},
], ids=str)
def test_a_check_that_did_not_run_is_never_a_passed_one(s, wrong: dict[str, Any]) -> None:
    s.role(JOB)
    company = new_company(s)
    of = put(s, "documents", document_row(company))["id"]
    row = {"company_id": company, "document_id": of, "mapping_version": 1, "rules_version": 1, "name": audit.BALANCE, "period_end": day("2025-12-31"),
           "status": "passed", "difference": Decimal(0), "because": None}
    s.refused(*insert("checks", {**row, **wrong}), error=E.CheckViolation)
    put(s, "checks", row)


# ---------------------------------------------------------------- the newest of each


def test_the_newest_result_and_the_newest_details_are_shown(s) -> None:
    s.role(JOB)
    registries(s)
    company = new_company(s, "Old name")
    put(s, "company_details", {"company_id": company, "name": "New name", "year_end_month": 6, "kind": "financial",
                               "financial_kind": "bank", "accounting_rules": "ifrs"})
    put(s, "documents", document_row(company))
    assert shown(s, "select name, year_end_month, financial_kind, latest_filed from companies.company_list where id = %s", (company,)) == [
        ("New name", 6, "bank", day("2026-02-01"))]
    assert shown(s, "select business_country, registered_country from companies.company_list where id = %s", (company,)) == [(None, None)]
    put(s, "company_details", {"company_id": company, "name": "New name", "year_end_month": 6, "kind": "financial", "financial_kind": "bank",
                               "accounting_rules": "ifrs", "business_country": "IE", "registered_country": "BM"})
    assert shown(s, "select business_country, registered_country from companies.company_list where id = %s", (company,)) == [("IE", "BM")]
    s.refused(*insert("company_details", {"company_id": company, "name": "x", "year_end_month": 6, "kind": "ordinary", "accounting_rules": "ifrs",
                                          "business_country": "ie"}), error=E.CheckViolation)
    twelve = {"basis": "last twelve months"}
    for number, changed in enumerate(({}, {"value": Decimal(1001)}, {**twelve, "period_end": day("2026-03-31")}, {**twelve, "period_end": day("2026-06-30")},
                                      {"fiscal_year": 2024})):
        put(s, "measures", measure_row(company, fingerprint=sha(number), **changed))
    assert shown(s, "select basis, fiscal_year, value, period_end from companies.measures_current where company_id = %s order by 1, 2", (company,)) == [
        ("fiscal year", 2024, 1000, day("2025-12-31")), ("fiscal year", 2025, 1001, day("2025-12-31")),
        ("last twelve months", 2025, 1000, day("2026-06-30"))]


def test_a_company_read_for_a_comparison_is_off_the_list_until_he_marks_it_or_asks_for_it(s) -> None:
    owner = become(s, "owner")

    def wish(ticker: str, **kind: Any) -> uuid.UUID:
        s.user(owner)
        return put(s, "additions", {"ticker": ticker, "created_by": owner, **kind})["id"]

    def answered(addition: uuid.UUID, company: uuid.UUID, outcome: str) -> None:
        s.role(JOB)
        put(s, "readings", {"addition_id": addition, "company_id": company, "started_at": NOW, "ended_at": NOW, "outcome": outcome})

    def off_the_list() -> list[str]:
        s.user(owner)
        return [name for name, in s.rows("select name from companies.company_list where for_comparison order by name")]

    normal, first, second = wish("AAA"), wish("BBB", for_comparison=True), wish("CCC", for_comparison=True)
    s.role(JOB)
    ids = {name: new_company(s, name, **more) for name, more in (("A", {"addition_id": normal}), ("B", {"addition_id": first}), ("C", {"addition_id": second}), ("D", {}))}
    for addition, name in ((normal, "A"), (first, "B"), (second, "C")):
        answered(addition, ids[name], "stored")
    assert off_the_list() == ["B", "C"]  # one that was there before, and one given by hand, are on the list
    answered(wish("BBB", for_comparison=True), ids["B"], "already on the site")
    assert off_the_list() == ["B", "C"]  # asked for again for a comparison
    put(s, "list_marks", {"company_id": ids["B"], "created_by": owner})
    s.refused(*insert("list_marks", {"company_id": ids["B"], "created_by": owner}), error=E.UniqueViolation)
    assert off_the_list() == ["C"]
    answered(wish("CCC"), ids["C"], "already on the site")
    assert off_the_list() == []


def test_the_owners_choice_wins_over_a_later_proposal(s) -> None:
    owner, company = seed(s)
    s.role(JOB)
    others = [new_company(s, f"Peer {n}") for n in range(3)]
    s.user(owner)
    put(s, "industries", {"company_id": company, "created_by": owner, "playbook": "retail", "second_playbook": None})
    put(s, "peers", *({"company_id": company, "created_by": owner, "place": n + 1, "peer_id": peer} for n, peer in enumerate(others)))
    s.role(JOB)
    put(s, "industries", {"company_id": company, "playbook": "software", "reason": "Again."})
    put(s, "peers", {"company_id": company, "place": 1, "peer_id": others[2]})
    s.user(owner)
    assert s.rows("select playbook, created_by from companies.industries_current where company_id = %s", (company,)) == [("retail", owner)]
    peers = "select peer_id from companies.peers_current where company_id = %s order by place"
    assert [peer for peer, in s.rows(peers, (company,))] == others
    put(s, "peers", {"company_id": company, "created_by": owner, "place": 1, "peer_id": others[1]})  # a new set replaces the whole
    assert s.rows(peers, (company,)) == [(others[1],)]


def test_a_set_of_peers_is_one_statement_or_nothing(s) -> None:
    """As the site adds it (web/app/companies/actions.ts choosePeers): six rows, one moment, and the newest set replaces the whole. A
    set with one wrong row leaves the set before it as it was."""
    owner, company = seed(s)
    s.role(JOB)
    others = [new_company(s, f"Peer {n}") for n in range(6)]
    s.user(owner)

    def rows(*peers: uuid.UUID) -> list[dict[str, Any]]:
        return [{"company_id": company, "created_by": owner, "place": n + 1, "peer_id": peer} for n, peer in enumerate(peers)]

    put(s, "peers", *rows(*others))
    current = "select place, peer_id from companies.peers_current where company_id = %s order by place"
    whole = list(enumerate(others, 1))
    assert s.rows(current, (company,)) == whole
    assert s.rows("select count(distinct created_at) from companies.peers where created_by = %s", (owner,)) == [(1,)]
    s.refused(*insert("peers", *rows(others[0], others[1], others[0])), error=E.UniqueViolation)  # one company twice
    s.refused(*insert("peers", *rows(others[0], company)), error=E.CheckViolation)  # its own peer
    s.refused(*insert("peers", *rows(others[0], uuid.uuid4())), error=E.ForeignKeyViolation)  # not on the site
    s.refused(*insert("peers", *rows(*others, uuid.uuid4())), error=E.CheckViolation)  # a seventh place
    assert s.rows(current, (company,)) == whole


def test_nothing_enters_the_owners_set_at_his_own_time(s) -> None:
    """The security review of 2026-12-29 (S1): a proposal with the very time of the owner's choice."""
    owner, company = seed(s)
    s.role(JOB)
    his, other = new_company(s, "His peer"), new_company(s, "Not his peer")
    s.user(owner)
    chosen = put(s, "peers", {"company_id": company, "created_by": owner, "place": 1, "peer_id": his})["created_at"]
    industry = put(s, "industries", {"company_id": company, "created_by": owner, "playbook": "retail"})["created_at"]
    peer = {"company_id": company, "created_at": chosen, "place": 2, "peer_id": other}
    playbook = {"company_id": company, "created_at": industry, "playbook": "software", "reason": "The same moment."}
    s.role(JOB)
    s.refused(*insert("peers", peer))
    s.refused(*insert("industries", playbook))
    s.admin()  # the views hold by themselves, whoever wrote such a row
    put(s, "peers", peer)
    put(s, "industries", playbook)
    later = NOW + dt.timedelta(days=9999)
    put(s, "peers", {**peer, "created_at": later})
    put(s, "industries", {**playbook, "created_at": later})
    s.user(owner)
    assert s.rows("select peer_id, created_by from companies.peers_current where company_id = %s", (company,)) == [(his, owner)]
    assert s.rows("select playbook, created_by from companies.industries_current where company_id = %s", (company,)) == [("retail", owner)]


@pytest.mark.parametrize("table, wrong", [
    ("additions", {"ticker": "not a ticker"}), ("additions", {"ticker": "msft"}), ("industries", {"playbook": "../software"}),
    ("industries", {"second_playbook": "retail"}), ("peers", {"place": 7}), ("peers", {"peer_id": "itself"}),
], ids=str)
def test_a_choice_outside_the_form_is_refused(s, table: str, wrong: dict[str, Any]) -> None:
    owner, company = seed(s)
    s.admin()
    [(peer,)] = s.rows("select peer_id from companies.peers")
    s.user(owner)
    row = {"additions": {"ticker": "MSFT"}, "industries": {"company_id": company, "playbook": "retail", "second_playbook": None},
           "peers": {"company_id": company, "place": 1, "peer_id": peer}}[table]
    changed = {name: company if value == "itself" else value for name, value in wrong.items()}
    s.refused(*insert(table, {**row, **changed, "created_by": owner}), error=E.CheckViolation)


@pytest.mark.parametrize("wrong", [
    {"addition_id": None, "company_id": None}, {"company_id": None}, {"outcome": "failed"}, {"outcome": "could not be refreshed"},
    {"outcome": "something"}, {"ended_at": NOW - dt.timedelta(seconds=1)},
], ids=str)
def test_a_run_says_how_it_ended(s, wrong: dict[str, Any]) -> None:
    owner = become(s, "owner")
    addition = put(s, "additions", {"ticker": "INV", "created_by": owner})["id"]
    s.role(JOB)
    row = {"addition_id": addition, "company_id": new_company(s), "started_at": NOW, "ended_at": NOW, "outcome": "stored"}
    s.refused(*insert("readings", {**row, **wrong}), error=E.CheckViolation)
    put(s, "readings", row)
    put(s, "readings", {**row, "company_id": None, "outcome": "unknown ticker"})


# ---------------------------------------------------------------- the inputs of the valuation (PLAN-0018 T4; SPEC-0027 REQ-2703)


def test_the_newest_document_of_a_companys_inputs_is_the_one_shown_and_the_older_ones_stay(s) -> None:
    owner, company = seed(s)
    s.role(JOB)
    newer = put(s, "valuation_inputs", inputs_row(company, document={"ticker": "INV2"}), more="returning id, fingerprint")
    s.user(owner)
    assert s.rows("select count(*) from companies.valuation_inputs where company_id = %s", (company,)) == [(2,)]
    assert s.rows("select id, fingerprint, document ->> 'ticker', document -> 'financial' from companies.valuation_inputs_current where company_id = %s",
                  (company,)) == [(newer["id"], newer["fingerprint"], "INV2", True)]


@pytest.mark.parametrize("wrong", [
    {"shape_version": 2}, {"shape_version": 0}, {"mapping_version": 0}, {"fingerprint": "abc"}, {"document": [1]}, {"document": "text"},
    {"document": {"ticker": "INV"}}, {"company_id": None},
], ids=str)
def test_a_document_of_inputs_that_does_not_say_what_it_is_is_refused(s, wrong: dict[str, Any]) -> None:
    _, company = seed(s)
    s.role(JOB)
    error = E.NotNullViolation if "company_id" in wrong else E.CheckViolation
    changed = {name: Jsonb(value) if name == "document" else value for name, value in wrong.items()}
    s.refused(*insert("valuation_inputs", {**inputs_row(company), **changed}), error=error)


def test_the_job_has_no_right_on_the_view_of_the_newest_inputs(s) -> None:
    seed(s)
    s.role(JOB)
    s.refused("select * from companies.valuation_inputs_current")
