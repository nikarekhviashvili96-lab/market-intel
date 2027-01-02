"""The `companies` tables as the job uses them (ADR-0119; supabase/migrations/20261229170000_spec0026_companies.sql; PLAN-0017 T4):
all SQL of the job stands here, and nothing is decided here. It only adds rows and reads tables: the job has no right on the
views of that schema, and none to change, delete, date or number a row.
"""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import Sequence
from contextlib import AbstractContextManager
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from ingest.companies.measures import Close

FINISHED = ("stored", "unknown ticker", "already on the site")  # after any other end a company asked for is tried again
_ROWS = 500  # in one statement
RATE_DAYS = dt.timedelta(days=14)  # an official rate holds over a weekend and a row of holidays; one older than this is no rate of that day
Row = dict[str, Any]


@dataclass(frozen=True)
class Asked:
    """A company to read: one the owner asked for (`addition`), one already on the site (`company`, `cik`), or with neither a
    ticker given by hand at the start of the run."""

    ticker: str
    addition: uuid.UUID | None = None
    company: uuid.UUID | None = None
    cik: int | None = None


@dataclass(frozen=True)
class Stored:
    """A document that is stored, and the newest mapping its figures were read under."""

    id: uuid.UUID
    mapping_version: int


@dataclass(frozen=True)
class Industry:
    """The playbooks of a company as they stand: the owner's choice, or the code's proposal with its reason."""

    playbook: str
    second: str | None
    reason: str | None
    by_owner: bool


class Store:
    def __init__(self, conn: Any) -> None:
        self.conn = conn  # autocommit: every transaction() is one of its own

    def transaction(self) -> AbstractContextManager[Any]:
        return self.conn.transaction()

    def add(self, table: str, rows: Sequence[Row], returning: str = "", once: bool = False) -> list[tuple[Any, ...]]:
        """Adds the rows (all with the same columns); `once` leaves out those that are there. The names come from the job's code only."""
        found: list[tuple[Any, ...]] = []
        for first in range(0, len(rows), _ROWS):
            part = rows[first:first + _ROWS]
            one = "(" + ", ".join(["%s"] * len(part[0])) + ")"
            sql = (f"insert into companies.{table} ({', '.join(part[0])}) values {', '.join([one] * len(part))}"
                   f"{' on conflict do nothing' if once else ''}{f' returning {returning}' if returning else ''}")
            cursor = self.conn.execute(sql, [value for row in part for value in row.values()])
            found += cursor.fetchall() if returning else []
        return found

    def _read(self, sql: str, *given: Any) -> list[tuple[Any, ...]]:
        return self.conn.execute(sql, given).fetchall()

    # ── what is to be read ──
    def waiting(self) -> list[Asked]:
        """The companies the owner asked for that have no finished reading, the oldest wish first."""
        return [Asked(ticker, addition) for addition, ticker in self._read(
            "select a.id, a.ticker from companies.additions a where not exists (select 1 from companies.readings r"
            " where r.addition_id = a.id and r.outcome = any(%s)) order by a.created_at, a.id", list(FINISHED))]

    def on_the_site(self) -> list[Asked]:
        """The companies the SEC knows, the one read longest ago first."""
        return [Asked(ticker or "", None, company, int(cik)) for company, cik, ticker in self._read(
            "select c.id, c.cik, (select d.ticker from companies.company_details d where d.company_id = c.id order by d.as_of desc, d.id desc limit 1)"
            " from companies.companies c where c.cik is not null"
            " order by (select max(r.ended_at) from companies.readings r where r.company_id = c.id) nulls first, c.added_at, c.id")]

    def on_the_list(self) -> list[Asked]:
        """The companies on the owner's list, the one checked or read longest ago first; a reading that failed counts too. So a refusal of the SEC
        does not always leave out the same ones, and a company that is refused every day does not stand before the others every day. One read for a comparison only is not among them: the rule is `for_comparison` of the view company_list, on which the job has no
        right (supabase/migrations/20261231000600_spec0026_report_checks.sql); tests/db/test_companies_daily.py holds the two together."""
        return [Asked(ticker or "", None, company, int(cik)) for company, cik, ticker in self._read(
            "select c.id, c.cik, (select d.ticker from companies.company_details d where d.company_id = c.id order by d.as_of desc, d.id desc limit 1)"
            " from companies.companies c where c.cik is not null"
            " and not (exists (select 1 from companies.additions a where a.id = c.addition_id and a.for_comparison)"
            " and not exists (select 1 from companies.list_marks m where m.company_id = c.id)"
            " and not exists (select 1 from companies.readings r join companies.additions a on a.id = r.addition_id"
            " where r.company_id = c.id and not a.for_comparison))"
            " order by greatest((select max(k.checked_at) from companies.report_checks k where k.company_id = c.id),"
            " (select max(r.ended_at) from companies.readings r where r.company_id = c.id)) nulls first, c.added_at, c.id")]

    def reports_read(self, company: uuid.UUID) -> set[str]:
        """The SEC's numbers of the reports a company's stored reading rests on: those with stored figures, and those a check read that held
        no figure of ours."""
        return {number for number, in self._read("select source_id from companies.documents where company_id = %s and way = 'sec'"
                                                 " union select unnest(read_ids) from companies.report_checks where company_id = %s", company, company)}

    def company_of(self, cik: int) -> uuid.UUID | None:
        return next((company for company, in self._read("select id from companies.companies where cik = %s", str(cik))), None)

    def added_since(self, moment: dt.datetime) -> int:
        """The companies added since then, asked for on the site or given by hand: those whose first stored reading ended since."""
        return self._read("select count(distinct r.company_id) from companies.readings r where r.outcome = 'stored' and r.ended_at >= %s"
                          " and not exists (select 1 from companies.readings o where o.company_id = r.company_id and o.outcome = 'stored'"
                          " and o.ended_at < %s)", moment, moment)[0][0]

    def refused_since(self, addition: uuid.UUID, moment: dt.datetime) -> bool:
        """Whether this wish was already told of the day's limit."""
        return bool(self._read("select 1 from companies.readings where addition_id = %s and outcome = 'day limit reached' and ended_at >= %s limit 1",
                               addition, moment))

    def listings(self, source: str) -> list[tuple[Any, ...]]:
        """The tickers a source's list holds now: (ticker, cik, name, exchange), as the view listings_current shows them."""
        return self._read("select n.ticker, n.cik, n.name, n.exchange from (select distinct on (l.ticker) l.* from companies.listings l where l.source = %s"
                          " order by l.ticker, l.as_of desc, l.id desc) n where n.listed", source)

    # ── the peers (peers.py; supabase/migrations/20261231000500_spec0026_peers.sql) ──
    def filers(self) -> list[tuple[Any, ...]]:
        """What is known of the companies of the SEC's list, the newest row of each."""
        return self._read("select distinct on (f.cik) f.cik, f.name, f.revenue, f.revenue_end, f.industry_code, f.industry, f.code_read_on, f.report, f.names"
                          " from companies.filers f order by f.cik, f.as_of desc, f.id desc")

    SCORE = {"filers": ("public_float", "margin", "growth", "words", "read_on", "tried_on"), "peer_proposals": ("score", "parts")}  # of migration 20261231000900

    def has_peer_score(self) -> bool:
        """Whether the columns of the better choice are there and the job may fill them: the job can run minutes before its migration is applied.
        The catalogue shows a role only the columns it has a right on."""
        found = {(table, column) for table, column in self._read("select table_name, column_name from information_schema.columns where table_schema = 'companies'"
                                                                 " and table_name = any(%s)", list(self.SCORE))}
        return all((table, column) in found for table, columns in self.SCORE.items() for column in columns)

    def filer_facts(self) -> list[tuple[Any, ...]]:
        """What the better choice knows of the companies of the SEC's list, the newest row of each; only after has_peer_score()."""
        return self._read("select distinct on (f.cik) f.cik, f.public_float, f.margin, f.growth, f.words, f.read_on, f.tried_on from companies.filers f order by f.cik, f.as_of desc, f.id desc")

    def for_peers(self) -> list[tuple[Any, ...]]:
        """The companies on the site the SEC knows: (company, its number, name, ticker, industry code, revenue of its latest fiscal year,
        that year's last day, the folder of its newest annual report)."""
        return self._read(
            "select c.id, c.cik, d.name, d.ticker, d.industry_code, m.value, m.period_end, r.link from companies.companies c"
            " join lateral (select * from companies.company_details x where x.company_id = c.id order by x.as_of desc, x.id desc limit 1) d on true"
            " left join lateral (select y.value, y.period_end from companies.measures y where y.company_id = c.id and y.measure_id = 'revenue_shown' and y.segment is null"
            " and y.basis = 'fiscal year' and y.value is not null order by y.fiscal_year desc, y.calculated_at desc, y.id desc limit 1) m on true"
            " left join lateral (select z.link from companies.documents z where z.company_id = c.id and z.way = 'sec' and z.form = '10-K' and not z.is_amendment"
            " order by z.filed desc, z.source_id desc limit 1) r on true"
            " where c.cik is not null order by c.added_at, c.id")

    def proposed(self, company: uuid.UUID, scored: bool = False) -> list[tuple[Any, ...]]:
        """The newest set proposed for a company, in its order. `scored`: with the score and its parts (only after has_peer_score())."""
        return self._read(f"select p.place, p.peer_cik, p.ticker, p.name, p.evidence, p.weak, p.reason, p.quote, p.link{', p.score, p.parts' if scored else ''} from companies.peer_proposals p"
                          " where p.company_id = %s and p.created_at = (select max(n.created_at) from companies.peer_proposals n where n.company_id = p.company_id)"
                          " order by p.place", company)

    def proposed_on(self, company: uuid.UUID) -> dt.date | None:
        """The day (UTC) on which the newest set proposed for a company was stored; None: there is none."""
        [(day,)] = self._read("select (max(created_at) at time zone 'utc')::date from companies.peer_proposals where company_id = %s", company)
        return day

    # ── what a company is (kinds.py; supabase/migrations/20270102000100_spec0028_what_a_company_is.sql) ──
    def has_traits(self) -> bool:
        """Whether its tables are there and the job may use them: the job can run minutes before the migration is applied."""
        return len(self._read("select distinct table_name from information_schema.columns where table_schema = 'companies' and table_name in ('traits', 'listing_records')")) == 2

    def traits(self, company: uuid.UUID) -> dict[str, tuple[str | None, str, str]]:
        """What the rule last found: trait → (value, standing, source). The owner's words are not among them."""
        return {trait: (value, standing, source) for trait, value, standing, source in self._read(
            "select distinct on (trait) trait, value, standing, source from companies.traits where company_id = %s and created_by is null"
            " order by trait, created_at desc, id desc", company)}

    def owners_kind(self, company: uuid.UUID) -> str | None:
        """The kind the owner chose, which goes before every rule; None: he has not spoken."""
        return next((value for value, in self._read("select value from companies.traits where company_id = %s and trait = 'kind' and created_by is not null"
                                                    " order by created_at desc, id desc limit 1", company)), None)

    def without_record(self, source: str, most: int) -> list[str]:
        """The SEC's numbers of its list whose record was never read for the suggestions, or showed no form of an annual report when it was last read, more
        than a year ago (a company just listed has filed none yet); the largest companies first."""
        return [cik for cik, in self._read(
            "select n.cik from (select distinct on (l.ticker) l.* from companies.listings l where l.source = %s order by l.ticker, l.as_of desc, l.id desc) n"
            " where n.listed and not exists (select 1 from companies.listing_records r where r.cik = n.cik"
            " and (r.annual_form is not null or r.as_of > now() - interval '1 year'))"
            " group by n.cik order by min(n.list_order), n.cik limit %s", source, most)]

    # ── what is stored ──
    def rows(self, table: str, columns: Sequence[str], version: str, value: int) -> list[Row]:
        """The rows of one of the two registries."""
        return [dict(zip(columns, row, strict=True)) for row in self._read(f"select {', '.join(columns)} from companies.{table} where {version} = %s", value)]

    def names(self) -> dict[str, tuple[str, str]]:
        """The newest everyday name and sentence of each measure, as the view measure_names_current shows them."""
        return {measure: (short, tells) for measure, short, tells in self._read(
            "select distinct on (measure_id) measure_id, short, tells from companies.measure_names order by measure_id, given_at desc, id desc")}

    def details(self, company: uuid.UUID, columns: Sequence[str]) -> Row | None:
        found = self._read(f"select {', '.join(columns)} from companies.company_details where company_id = %s order by as_of desc, id desc limit 1", company)
        return dict(zip(columns, found[0], strict=True)) if found else None

    def industry(self, company: uuid.UUID) -> Industry | None:
        """In the order of the view industries_current: a choice of the owner wins over every proposal, a later one too."""
        found = self._read("select playbook, second_playbook, reason, created_by is not null from companies.industries where company_id = %s"
                           " order by (created_by is not null) desc, created_at desc, id desc limit 1", company)
        return Industry(*found[0]) if found else None

    def documents(self, company: uuid.UUID) -> dict[str, Stored]:
        """By the SEC's number of the filing."""
        return {number: Stored(document, version) for number, document, version in self._read(
            "select d.source_id, d.id, max(f.mapping_version) from companies.documents d join companies.figures f on f.document_id = d.id"
            " where d.company_id = %s and d.way = 'sec' group by d.source_id, d.id", company)}

    def last_read(self, company: uuid.UUID) -> dict[str, dt.datetime]:
        """The way a report came in by → when the newest one that came by it was read."""
        return dict(self._read("select way, max(read_at) from companies.documents where company_id = %s group by way", company))

    def figures(self, company: uuid.UUID) -> list[tuple[Any, ...]]:
        """Each figure under the newest mapping of its document, as the view figures_current shows them."""
        return self._read(
            "select f.id, d.source_id, d.kind, d.filed, d.link, d.is_amendment, d.form, f.line_id, f.value, f.period_start, f.period_end, f.segment, f.place,"
            " f.note from companies.figures f join companies.documents d on d.id = f.document_id where f.company_id = %s and d.way = 'sec'"
            " and f.mapping_version = (select max(n.mapping_version) from companies.figures n where n.document_id = f.document_id) order by f.id", company)

    def results(self, company: uuid.UUID) -> dict[tuple[str, str, int | None, str | None], list[str]]:
        """(measure, basis, fiscal year, segment) → the fingerprints of its stored results, the newest last, in the order of the view
        measures_current; the last twelve months are one row whatever year they start from; the company itself has no segment."""
        found: dict[tuple[str, str, int | None, str | None], list[str]] = {}
        for measure, basis, year, segment, fingerprint in self._read(
                "select measure_id, basis, case when basis = 'fiscal year' then fiscal_year end, segment, fingerprint from companies.measures"
                " where company_id = %s order by calculated_at, id", company):
            found.setdefault((measure, basis, year, segment), []).append(fingerprint)
        return found

    def quarter_results(self, company: uuid.UUID) -> dict[tuple[str, str, dt.date], list[str]]:
        """(line or measure, its name, the quarter's end) → the fingerprints of its stored results, the newest last, in the order of
        the view quarters_current (supabase/migrations/20261231000400_spec0026_quarters.sql)."""
        found: dict[tuple[str, str, dt.date], list[str]] = {}
        for kind, item, end, fingerprint in self._read(
                "select kind, item_id, quarter_end, fingerprint from companies.quarters where company_id = %s order by calculated_at, id", company):
            found.setdefault((kind, item, end), []).append(fingerprint)
        return found

    # ── the inputs of the valuation (SPEC-0027; supabase/migrations/20261230130000_spec0027_valuation_inputs.sql) ──
    def inputs_newest(self, company: uuid.UUID) -> tuple[str, int] | None:
        """The fingerprint of the newest stored document of a company's inputs and the mapping it was read under, in the order of the
        view valuation_inputs_current."""
        return next(((print_, mapping) for print_, mapping in self._read(
            "select fingerprint, mapping_version from companies.valuation_inputs where company_id = %s order by made_at desc, id desc limit 1",
            company)), None)

    def add_inputs(self, company: uuid.UUID, shape: int, mapping: int, print_: str, document: dict[str, Any]) -> None:
        self.add("valuation_inputs", [{"company_id": company, "shape_version": shape, "mapping_version": mapping, "fingerprint": print_,
                                       "document": self.as_json(document)}])

    def as_json(self, document: dict[str, Any]) -> Any:
        from psycopg.types.json import Jsonb

        return Jsonb(document)

    # ── a foreign company's security and newest report (depositary.py; supabase/migrations/20270102000200_spec0028_foreign_reports.sql) ──
    def has_foreign(self) -> bool:
        """Whether the table is there and the job may use it: the job can run minutes before the migration is applied."""
        return bool(self._read("select 1 from information_schema.columns where table_schema = 'companies' and table_name = 'foreign_reports' limit 1"))

    FOREIGN = ("report_id", "report_form", "report_filed", "report_end", "figures_read", "figures_why", "ticker", "depositary", "shares_in_one", "shares_read", "line", "quote",
               "place", "shares", "shares_day", "shares_place", "shares_notes")

    def foreign(self, company: uuid.UUID) -> list[Row]:
        """What was read of the company's annual reports about its security, the newest report first, the newest row of each."""
        found = self._read(f"select * from (select distinct on (report_id) {', '.join(self.FOREIGN)}, read_at, id from companies.foreign_reports"
                           " where company_id = %s order by report_id, read_at desc, id desc) n order by report_filed desc, report_id desc", company)
        return [dict(zip(self.FOREIGN, row, strict=False)) for row in found]

    def rate(self, currency: str, day: dt.date) -> tuple[Decimal, dt.date] | None:
        """US dollars for one unit of a currency, by the official rates in force on a day, and the older day of the two rates it is made of: lari per
        unit over lari per dollar (National Bank of Georgia), else dollars per euro over units per euro (European Central Bank), as web/lib/fx.ts
        does. None: no such rate is stored, or the last one is older than RATE_DAYS before that day."""
        if currency == "USD":
            return Decimal(1), day
        for over, under in ((f"NBGGEL{currency}", "NBGGELUSD"), ("ECBEURUSD", f"ECBEUR{currency}")):
            found = {series: (Decimal(value), of) for series, value, of in self._read(
                "select distinct on (o.series_id) o.series_id, o.value, o.observation_date from markets.observations_latest o where o.series_id = any(%s)"
                " and o.observation_date <= %s and o.observation_date >= %s order by o.series_id, o.observation_date desc", [over, under], day, day - RATE_DAYS)}
            if len(found) == 2 and all(value > 0 for value, _ in found.values()):
                return found[over][0] / found[under][0], min(of for _, of in found.values())
        return None

    def close(self, ticker: str) -> Close | None:
        """The newest closing price the site stores for a ticker, as quoted, in US dollars. From markets.price_basis: it holds
        only days that are over, and only prices, so no other series can be taken for a ticker."""
        found = self._read("select b.observation_date, b.raw_close from markets.price_basis b join core.series s on s.id = b.series_id"
                           " where b.series_id = %s and s.currency = 'USD' order by b.observation_date desc, b.as_of desc limit 1", ticker)
        return Close(found[0][0], Decimal(found[0][1])) if found else None
