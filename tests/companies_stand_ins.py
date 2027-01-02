"""Stand-ins for the tests of the Companies job (PLAN-0017 T4): an SEC that answers with INVENTED companies and filings in the shape we
expect of it, and a database kept in memory. No company, number or figure here is a real one."""

from __future__ import annotations

import contextlib
import copy
import datetime as dt
import itertools
import json
import uuid
from collections.abc import Iterator, Sequence
from decimal import Decimal
from typing import Any

import httpx

from ingest.companies import registry, sec
from ingest.companies.measures import Close
from ingest.companies.store import FINISHED, Asked, Industry, Row, Store, Stored
from tests.companies_made_up import MILLION, REGISTRY, Y2024, Y2025

CONTACT = "Invented Reader robot@invented.example"  # nobody's
NAMES = registry.mapping(REGISTRY.lines)
NOW = dt.datetime(2026, 6, 1, 12, tzinfo=dt.UTC)
# our line → the one tag this SEC gives it under
TAGS = {line: next(way[0][1] for way in ways if len(way) == 1 and way[0][1] not in NAMES.parts) for line, ways in NAMES.ways.items()
        if any(len(way) == 1 and way[0][1] not in NAMES.parts for way in ways)}
# since mapping version 10 this line is read through a part, which refuses an amount below one of its own named parts
TAGS["non_current_liabilities"] = NAMES.parts["later_liabilities"].ways[0][0][1]
QUARTER = {"revenue": 250, "net_income": 30, "operating_cash_flow": 50, "operating_income": 52}
QUARTER_BEFORE = {"revenue": 200, "net_income": 25, "operating_cash_flow": 40, "operating_income": 41}

Facts = dict[str, Any]


def put(facts: Facts, values: dict[str, Any], start: str, end: str, number: str, filed: str, form: str) -> None:
    """The lines of one period in one filing, in millions."""
    for line, value in values.items():
        about = REGISTRY.lines[line]
        space, _, tag = TAGS[line].rpartition(":")
        unit = {"money": "USD", "shares": "shares", "rate": "pure"}[about.unit]
        amount = Decimal(str(value)) if about.unit == "rate" else int(value * MILLION)
        row = {"end": end, "val": float(amount) if about.unit == "rate" else amount, "accn": number, "form": form, "filed": filed}
        rows = facts["facts"].setdefault(space or "us-gaap", {}).setdefault(tag, {"label": tag, "units": {}})["units"].setdefault(unit, [])
        rows.append(row | ({"start": start} if about.period == "flow" else {}))


def filings(quarter: bool = True, **changed: Any) -> Facts:
    """Two annual reports, the second repeating the balance sheet of the first, and one quarterly report."""
    facts: Facts = {"entityName": "Invented", "facts": {}}  # Sec.company() gives it the number of its company
    put(facts, Y2024, "2024-01-01", "2024-12-31", "0000000001-25-000001", "2025-02-01", "10-K")
    put(facts, {**Y2025, **changed}, "2025-01-01", "2025-12-31", "0000000001-26-000001", "2026-02-01", "10-K")
    before = {line: value for line, value in Y2024.items() if REGISTRY.lines[line].period == "date"}
    put(facts, before, "", "2024-12-31", "0000000001-26-000001", "2026-02-01", "10-K")
    put(facts, {"shares_outstanding": 10}, "", "2026-01-25", "0000000001-26-000001", "2026-02-01", "10-K")
    put(facts, {"weighted_shares": 10}, "2025-01-01", "2025-12-31", "0000000001-26-000001", "2026-02-01", "10-K")  # the cover's count is held against it
    if quarter:
        later = ("0000000001-26-000002", "2026-05-01", "10-Q")
        put(facts, {**QUARTER, "weighted_shares": 10}, "2026-01-01", "2026-03-31", *later)
        put(facts, QUARTER_BEFORE, "2025-01-01", "2025-03-31", *later)
        put(facts, {"total_assets": 1600, "shares_outstanding": 10}, "", "2026-03-31", *later)
    return facts


def bank_filings() -> Facts:
    """The same with a bank's accounts: net interest income and deposits, no current assets."""
    facts = filings()
    gaap = facts["facts"]["us-gaap"]
    gaap.pop("AssetsCurrent")
    gaap["InterestIncomeExpenseNet"] = gaap["Deposits"] = {"units": {"USD": [
        {"start": "2025-01-01", "end": "2025-12-31", "val": 5, "accn": "0000000001-26-000001", "form": "10-K", "filed": "2026-02-01"}]}}
    return facts


def record(name: str = "Invented Company", cik: int = 11, tickers: Sequence[str] = ("INV",), **more: Any) -> dict[str, Any]:
    return {"cik": f"{cik:010d}", "name": name, "tickers": list(tickers), "sic": "7372", "fiscalYearEnd": "1231", **more}


def filed(*reports: tuple[str, str, str]) -> dict[str, Any]:
    """The part of a company's record that lists its filings: (form, day, number), the newest first as the SEC does; a press release stands among them."""
    rows = sorted([*reports, ("8-K", "2026-05-20", "0000000001-26-000900")], key=lambda row: row[1], reverse=True)
    return {"filings": {"recent": {"form": [row[0] for row in rows], "filingDate": [row[1] for row in rows], "accessionNumber": [row[2] for row in rows],
                                   "primaryDocument": ["" for _ in rows]}}}


# what filings() holds figures of
IN_FIGURES = (("10-K", "2025-02-01", "0000000001-25-000001"), ("10-K", "2026-02-01", "0000000001-26-000001"), ("10-Q", "2026-05-01", "0000000001-26-000002"))


class Sec:
    """The stand-in: `listed` is its ticker list, `answers` address → JSON, bytes or a status. It keeps what was asked."""

    def __init__(self) -> None:
        self.listed: dict[str, int] = {}
        self.answers: dict[str, Any] = {}
        self.asked: list[str] = []
        self.clock = 0.0

    def company(self, cik: int, ticker: str = "INV", facts: Any = None, **more: Any) -> None:
        self.listed[ticker] = cik
        self.answers[sec.submissions(cik)] = record(**{"cik": cik, "tickers": (ticker,), **more})
        usual = bank_filings if str(more.get("sic", "")).startswith("60") else filings  # the code and the accounts agree
        self.answers[sec.company_facts(cik)] = {**usual(), "cik": cik} if facts is None else {"cik": cik, **facts} if isinstance(facts, dict) else facts

    def reader(self, *also: Any) -> sec.Reader:
        def sleep(seconds: float) -> None:
            self.clock += seconds

        return sec.Reader(CONTACT, also=also, transport=httpx.MockTransport(self._answer), clock=lambda: self.clock, sleep=sleep)

    def _answer(self, request: httpx.Request) -> httpx.Response:
        address = str(request.url)
        self.asked.append(address)
        listed = {str(n): {"cik_str": cik, "ticker": ticker, "title": "Invented"} for n, (ticker, cik) in enumerate(self.listed.items())}
        answer = self.answers.get(address, listed if address == sec.TICKERS else 404)
        if isinstance(answer, int):
            return httpx.Response(answer, content=iter([b""]))
        body = httpx.Response(200, json=answer).content if isinstance(answer, dict | list) else answer
        return httpx.Response(200, content=iter([body]))


class DatabaseRefuses(Exception):
    """What a real database would raise."""


UNIQUE = {
    "companies": ("cik",), "documents": ("company_id", "way", "source_id"),
    "figures": ("document_id", "mapping_version", "line_id", "segment", "period_start", "period_end"), "lines": ("id", "version"),
    "measure_definitions": ("id", "version"), "checks": ("document_id", "mapping_version", "rules_version", "name", "period_start", "period_end"),
    "measures": ("company_id", "measure_id", "basis", "fiscal_year", "segment", "fingerprint"), "measure_figures": ("measure_id", "figure_id"),
    "quarters": ("company_id", "kind", "item_id", "quarter_end", "fingerprint"),
}


def against_the_rules(table: str, row: Row) -> str | None:
    """What the real table's own checks (the migration's `check (...)` lines that hold two columns together, or a length) refuse in a row.
    Boeing was refused on 2026-12-30 by one of them, in the first storing of real companies, because no test here knew it."""
    get = row.get
    start, end = get("period_start"), get("period_end")
    unread, no_value, money = get("status") == "not checked", get("value") is None, get("unit") == "money"
    rules = {
        "documents": {"filed before its period ends": table == "documents" and row["filed"] < end},
        "figures": {"money without a currency": money != (get("currency") is not None), "a place too long": len(str(get("place") or "")) > 1000},
        "checks": {"a difference where nothing was checked, or none where it was": unread != (get("difference") is None),
                   "a reason beside a check that ran, or none beside one that did not": unread != (get("because") is not None)},
        "measures": {"no value and no reason, or both": no_value != (get("reason") is not None),
                     "a value without its period": not no_value and None in (get("fiscal_year"), start, end),
                     "money without a currency ": not no_value and money != (get("currency") is not None),
                     "half a closing price": (get("close_day") is None) != (get("close_price") is None)},
        "company_details": {"a financial kind that does not fit": (get("kind") == "financial") != (get("financial_kind") is not None)},
        "industries": {"the same playbook twice": get("second_playbook") is not None and get("second_playbook") == get("playbook")},
        "quarters": {"no value and no reason, or both ": no_value != (get("reason") is not None),
                     "a value that rests on no figure": not no_value and not get("figure_ids"),
                     "a value without the end of its period": not no_value and end is None,
                     "calculated, and no value": get("calculated") is not None and no_value,
                     "money without a currency  ": not no_value and money != (get("currency") is not None),
                     "a quarter that ends before it starts": table == "quarters" and row["quarter_start"] > row["quarter_end"],
                     "a quarter that is none of the four": table == "quarters" and row["quarter"] not in (1, 2, 3, 4),
                     "half a closing price ": (get("close_day") is None) != (get("close_price") is None)},
        # as migration 20261231000900 widened them: the same or a neighbouring code may be weak, three kinds of naming carry a quote
        "peer_proposals": {"weak without cause, or strong": bool(get("weak") and get("evidence") in ("named", "named by it", "named together", "same business"))
                           or (not get("weak") and get("evidence") in ("same code, other size", "broad code", "size")),
                           "a quote that names no report, or none where one is said":
                               len({get("evidence") in ("named", "named by it", "named together"), get("quote") is not None, get("link") is not None}) > 1,
                           "a score without its parts": (get("score") is None) != (get("parts") is None)},
        "filers": {"a report without its names, or names without it": (get("report") is None) != (get("names") is None),
                   "half a revenue": (get("revenue") is None) != (get("revenue_end") is None),
                   "an industry nobody asked for": get("code_read_on") is None and (get("industry_code") or get("industry")) is not None,
                   "names longer than the table takes": len(get("names") or "") > 100_000},
        "traits": {"a value that was not read, or none that was": (get("value") is None) != (get("standing") == "not read"),
                   "a word of the owner's without him, or his without his name": (get("created_by") is not None) != (get("standing") == "confirmed"),
                   "a main country set by a run": get("trait") == "main_country" and get("standing") == "set",
                   "no source": get("created_by") is None and get("source") is None, "a source too long": len(get("source") or "") > 1000},
        "readings": {"no detail": get("outcome") in ("could not be refreshed", "failed") and get("detail") is None},
        "report_checks": {"half a waiting report": len({get("waiting_id") is None, get("waiting_form") is None, get("waiting_filed") is None}) != 1,
                          "nothing new, and one waits": get("outcome") == "nothing new" and get("waiting_id") is not None,
                          "one is not there, and none waits": get("outcome") == "figures not there yet" and get("waiting_id") is None,
                          "read, and no number, or a number and not read": (get("outcome") == "new report read") != bool(get("read_ids"))},
    }.get(table, {})
    every = {"a period that ends before it starts": bool(start and end and start > end),
             "a blank text": any(isinstance(value, str) and not value.strip() for value in row.values()),
             "not a number": any(isinstance(value, Decimal) and not value.is_finite() for value in row.values())}
    return next((said for said, broken in {**rules, **every}.items() if broken), None)


class Memory(Store):
    """The tables as lists of rows, each with a number that grows. A transaction that fails leaves them as they were."""

    def __init__(self) -> None:
        super().__init__(None)
        self.tables: dict[str, list[Row]] = {name: [] for name in (*UNIQUE, "measure_names", "additions", "company_details", "industries", "readings", "valuation_inputs", "listings", "filers", "peer_proposals",
                                                                  "report_checks", "list_marks", "traits", "listing_records", "foreign_reports")}
        self.closes: dict[str, Close] = {}
        self.broken: str | None = None  # a table that refuses every row
        self.with_foreign = True  # whether migration 20270102000200 is applied
        self.rates: dict[str, tuple[Any, dt.date]] = {}  # a currency → US dollars for one of it, and the day of that rate
        self.with_traits = True  # whether migration 20270102000100 is applied
        self.scored = False  # whether migration 20261231000900 is applied: the columns of the better choice of peers
        self.day: dt.date | None = None  # the day the database stamps on a set of proposals; a test that needs it sets it before a run
        self._proposed_on: dict[uuid.UUID, dt.date | None] = {}
        self._numbers = itertools.count(1)
        self._own_numbers = itertools.count(1)  # of the valuation's inputs: the table has its own, as in the database
        self._check_numbers = itertools.count(1)
        self._trait_numbers = itertools.count(1)
        self._turns: dict[tuple[str, int], int] = {}  # the order in which rows of all tables came: the database compares their times
        self._name_numbers = itertools.count(1)
        self._quarter_numbers = itertools.count(1)  # and so have the quarters: the rows of the older tables keep the numbers they had

    def ask(self, *tickers: str) -> None:
        for ticker in tickers:
            self.tables["additions"].append({"id": uuid.uuid4(), "ticker": ticker})

    def ends(self) -> list[tuple[str, str | None]]:
        return [(row["outcome"], row["detail"]) for row in self.tables["readings"]]

    def count(self, *without: str) -> dict[str, int]:
        return {name: len(rows) for name, rows in self.tables.items() if name not in without}

    @contextlib.contextmanager
    def transaction(self) -> Iterator[None]:
        before = {name: copy.copy(rows) for name, rows in self.tables.items()}
        try:
            yield
            named = {row["measure_id"] for row in self.tables["measure_figures"]}
            if any(row["value"] is not None and row["number"] not in named for row in self.tables["measures"]):
                raise DatabaseRefuses("a value names no figure")
        except BaseException:
            self.tables = before
            raise

    def add(self, table: str, rows: Sequence[Row], returning: str = "", once: bool = False) -> list[tuple[Any, ...]]:
        if table == self.broken:
            raise DatabaseRefuses("the address of the database, INV and 1000 stand in this text")
        found = []
        key = UNIQUE.get(table, ())
        there = {tuple(row.get(name) for name in key) for row in self.tables[table]}
        assert len({tuple(row) for row in rows}) <= 1, "the rows of one statement have the same columns"
        for row in rows:
            if against := against_the_rules(table, row):
                raise DatabaseRefuses(f"{table}: {against}")
            mark = tuple(row.get(name) for name in key)
            if key and mark in there:
                if once:
                    continue
                raise DatabaseRefuses(f"{table}: there already")
            there.add(mark)
            number = next(self._own_numbers if table == "valuation_inputs" else self._quarter_numbers if table == "quarters" else self._check_numbers if table == "report_checks" else self._trait_numbers if table in ("traits", "listing_records") else self._name_numbers if table == "measure_names" else self._numbers)
            new = {"id": uuid.uuid4() if table in ("companies", "documents") else number, **row, "number": number}
            self.tables[table].append(new)
            if table == "peer_proposals":
                self._proposed_on[row["company_id"]] = self.day
            self._turns[table, number] = len(self._turns)
            found.append(tuple(new[name] for name in returning.split(", ")) if returning else ())
        return found if returning else []

    def _of(self, table: str, **wanted: Any) -> list[Row]:
        return [row for row in self.tables[table] if all(row.get(name) == value for name, value in wanted.items())]

    def waiting(self) -> list[Asked]:
        done = {row["addition_id"] for row in self.tables["readings"] if row["outcome"] in FINISHED}
        return [Asked(row["ticker"], row["id"]) for row in self.tables["additions"] if row["id"] not in done]

    def on_the_site(self) -> list[Asked]:
        def read(row: Row) -> dt.datetime:
            return max((one["ended_at"] for one in self._of("readings", company_id=row["id"])), default=dt.datetime.min.replace(tzinfo=dt.UTC))

        return [Asked(self.details(row["id"], ["ticker"])["ticker"], None, row["id"], int(row["cik"])) for row in sorted(self.tables["companies"], key=read)]

    def on_the_list(self) -> list[Asked]:
        compared = {row["id"] for row in self.tables["additions"] if row.get("for_comparison")}
        marked = {row["company_id"] for row in self.tables["list_marks"]}
        wanted = {row["company_id"] for row in self.tables["readings"] if row["addition_id"] and row["addition_id"] not in compared}
        on = [row for row in self.tables["companies"] if row["addition_id"] not in compared or row["id"] in marked | wanted]
        last: dict[uuid.UUID, int] = {}
        for table in ("report_checks", "readings"):
            for row in self.tables[table]:
                last[row["company_id"]] = max(last.get(row["company_id"], 0), self._turns[table, row["number"]])
        return [Asked(self.details(row["id"], ["ticker"])["ticker"], None, row["id"], int(row["cik"])) for row in sorted(on, key=lambda row: last.get(row["id"], 0))]

    def reports_read(self, company: uuid.UUID) -> set[str]:
        return {row["source_id"] for row in self._of("documents", company_id=company)} | {
            number for row in self._of("report_checks", company_id=company) for number in row["read_ids"]}

    def company_of(self, cik: int) -> uuid.UUID | None:
        return next((row["id"] for row in self._of("companies", cik=str(cik))), None)

    def added_since(self, moment: dt.datetime) -> int:
        stored = self._of("readings", outcome="stored")
        before = {row["company_id"] for row in stored if row["ended_at"] < moment}
        return len({row["company_id"] for row in stored if row["ended_at"] >= moment} - before)

    def refused_since(self, addition: uuid.UUID, moment: dt.datetime) -> bool:
        return any(row["ended_at"] >= moment for row in self._of("readings", addition_id=addition, outcome="day limit reached"))

    def rows(self, table: str, columns: Sequence[str], version: str, value: int) -> list[Row]:
        return [{name: row[name] for name in columns} for row in self._of(table, **{version: value})]

    def listings(self, source: str) -> list[tuple[Any, ...]]:
        newest = {row["ticker"]: row for row in self._of("listings", source=source)}
        return [tuple(row[name] for name in ("ticker", "cik", "name", "exchange")) for row in newest.values() if row["listed"]]

    def has_foreign(self) -> bool:
        return self.with_foreign

    def foreign(self, company: uuid.UUID) -> list[Row]:
        assert self.with_foreign, "the table is not there"
        newest = {row["report_id"]: row for row in self._of("foreign_reports", company_id=company)}
        return [{name: row[name] for name in self.FOREIGN} for row in sorted(newest.values(), key=lambda row: (row["report_filed"], row["report_id"]), reverse=True)]

    def rate(self, currency: str, day: dt.date) -> tuple[Any, dt.date] | None:
        held = (1, day) if currency == "USD" else self.rates.get(currency)
        return held if held and held[1] <= day else None

    def last_read(self, company: uuid.UUID) -> dict[str, dt.datetime]:
        return {}

    def has_traits(self) -> bool:
        return self.with_traits

    def say(self, company: uuid.UUID, trait: str, value: str) -> None:
        """The owner's word, as the site writes it."""
        self.add("traits", [{"company_id": company, "created_by": uuid.uuid4(), "trait": trait, "value": value, "standing": "confirmed"}])

    def traits(self, company: uuid.UUID) -> dict[str, tuple[str | None, str, str]]:
        return {row["trait"]: (row["value"], row["standing"], row["source"]) for row in self._of("traits", company_id=company) if row.get("created_by") is None}

    def owners_kind(self, company: uuid.UUID) -> str | None:
        return next((row["value"] for row in reversed(self._of("traits", company_id=company, trait="kind")) if row.get("created_by") is not None), None)

    def without_record(self, source: str, most: int) -> list[str]:
        year_ago = dt.datetime.now(dt.UTC) - dt.timedelta(days=365)
        read = {row["cik"] for row in self.tables["listing_records"] if row["annual_form"] is not None or row.get("as_of", dt.datetime.now(dt.UTC)) > year_ago}
        newest = {row["ticker"]: row for row in self._of("listings", source=source)}
        there = [row["cik"] for row in sorted(newest.values(), key=lambda row: row["list_order"]) if row["listed"] and row["cik"] not in read]
        return list(dict.fromkeys(there))[:most]

    def filers(self) -> list[tuple[Any, ...]]:
        newest = {row["cik"]: row for row in self.tables["filers"]}
        return [tuple(row[name] for name in ("cik", "name", "revenue", "revenue_end", "industry_code", "industry", "code_read_on", "report", "names")) for row in newest.values()]

    def has_peer_score(self) -> bool:
        return self.scored

    def filer_facts(self) -> list[tuple[Any, ...]]:
        assert self.scored, "the columns are not there"
        newest = {row["cik"]: row for row in self.tables["filers"]}
        return [tuple(row.get(name) for name in ("cik", "public_float", "margin", "growth", "words", "read_on", "tried_on")) for row in newest.values()]

    def for_peers(self) -> list[tuple[Any, ...]]:
        found = []
        for row in self.tables["companies"]:
            years = [one for one in self._of("measures", company_id=row["id"], measure_id="revenue_shown", basis="fiscal year", segment=None) if one["value"] is not None]
            its = self.details(row["id"], ["name", "ticker", "industry_code"]) or {}
            last = max(years, key=lambda one: (one["fiscal_year"], one["number"])) if years else {}
            annual = max((one for one in self._of("documents", company_id=row["id"], way="sec", form="10-K", is_amendment=False)), key=lambda one: (one["filed"], one["source_id"]), default={})
            found.append((row["id"], row["cik"], *its.values(), last.get("value"), last.get("period_end"), annual.get("link")))
        return found

    def proposed(self, company: uuid.UUID, scored: bool = False) -> list[tuple[Any, ...]]:
        rows = self._of("peer_proposals", company_id=company)
        last = max((at for at, row in enumerate(rows) if row["place"] == 1), default=0)  # one statement is one set, and it begins with the first place
        assert self.scored or not scored and not any("score" in row or "read_on" in row for table in ("peer_proposals", "filers") for row in self.tables[table]), "the columns are not there"
        return [tuple(row.get(name) for name in ("place", "peer_cik", "ticker", "name", "evidence", "weak", "reason", "quote", "link", *(("score", "parts") if scored else ()))) for row in rows[last:]]

    def proposed_on(self, company: uuid.UUID) -> dt.date | None:
        return self._proposed_on.get(company)

    def names(self) -> dict[str, tuple[str, str]]:
        return {row["measure_id"]: (row["short"], row["tells"]) for row in self.tables["measure_names"]}

    def details(self, company: uuid.UUID, columns: Sequence[str]) -> Row | None:
        found = self._of("company_details", company_id=company)
        return {name: found[-1][name] for name in columns} if found else None

    def industry(self, company: uuid.UUID) -> Industry | None:
        found = sorted(self._of("industries", company_id=company), key=lambda row: (row.get("created_by") is not None, row["number"]))
        return Industry(*(found[-1].get(name) for name in ("playbook", "second_playbook", "reason")), found[-1].get("created_by") is not None) if found else None

    def documents(self, company: uuid.UUID) -> dict[str, Stored]:
        return {row["source_id"]: Stored(row["id"], max(one["mapping_version"] for one in self._of("figures", document_id=row["id"])))
                for row in self._of("documents", company_id=company)}

    def figures(self, company: uuid.UUID) -> list[tuple[Any, ...]]:
        newest, of = self.documents(company), {row["id"]: row for row in self._of("documents", company_id=company)}
        found = []
        for row in self._of("figures", company_id=company):
            document = of[row["document_id"]]
            if row["mapping_version"] == newest[document["source_id"]].mapping_version:
                found.append((row["id"], *(document[name] for name in ("source_id", "kind", "filed", "link", "is_amendment", "form")),
                              *(row[name] for name in ("line_id", "value", "period_start", "period_end", "segment", "place", "note"))))
        return found

    def results(self, company: uuid.UUID) -> dict[tuple[str, str, int | None, str | None], list[str]]:
        found: dict[tuple[str, str, int | None, str | None], list[str]] = {}
        for row in self._of("measures", company_id=company):
            key = (row["measure_id"], row["basis"], row["fiscal_year"] if row["basis"] == "fiscal year" else None, row.get("segment"))
            found.setdefault(key, []).append(row["fingerprint"])
        return found

    def quarter_results(self, company: uuid.UUID) -> dict[tuple[str, str, dt.date], list[str]]:
        found: dict[tuple[str, str, dt.date], list[str]] = {}
        for row in self._of("quarters", company_id=company):
            found.setdefault((row["kind"], row["item_id"], row["quarter_end"]), []).append(row["fingerprint"])
        return found

    def close(self, ticker: str) -> Close | None:
        return self.closes.get(ticker)

    def inputs_newest(self, company: uuid.UUID) -> tuple[str, int] | None:
        return next(((row["fingerprint"], row["mapping_version"]) for row in reversed(self._of("valuation_inputs", company_id=company))), None)

    def as_json(self, document: dict[str, Any]) -> Any:
        return json.loads(json.dumps(document))  # what a column of JSON takes, and nothing else
