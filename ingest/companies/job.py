"""The job of Companies (SPEC-0026 REQ-2602, REQ-2603, REQ-2622, REQ-2625; ADR-0119; PLAN-0017 T4): python -m ingest.companies.job

It takes the companies the owner asked for that have no finished reading, the tickers given by hand at the start of the run in
GitHub (at most ten; they are read from the file GitHub names in GITHUB_EVENT_PATH, never from a setting GitHub prints) and, when
COMPANIES_REFRESH is "true", also those already on the site. For each it asks the SEC two things, the company's record and its figures, and stores the figures, the audit
checks, the measures and the proposed playbook in ONE transaction: a company is stored whole or not at all. How it went is a row of
companies.readings, in a plain sentence the owner reads on the site. A reading needs a wish or a company: a ticker given by hand that
is unknown, already on the site, held back by the day's limit or not readable is only counted in the log, and nothing is written. One
already on the site is read again only with the refresh, as one of the companies on the site: the same company is never asked twice in a run.

A refusal or silence of the SEC ends the asking, not the run: the companies left are marked "could not be refreshed", and the
exit code is 0. One company's bad data ends only that company's reading. The exit code is 1 when a setting is missing, a
definition changed without a new version, or this code or the database failed.

With the word "check" (python -m ingest.companies.job check; once a day, .github/workflows/companies.yml) it does something else, and only
that (D-758 A6): for each company on the owner's list it asks for ONE thing, the company's record, and reads the company as above only when
the record names a report the stored reading does not rest on (ingest/companies/daily.py). When the figures do not hold that report yet,
nothing is read, and the next day's check asks again. An answered check is a row of companies.report_checks; a failed one leaves none, so
the day of the last check stays. Wishes, tickers by hand and the list for the search are left to the other mode.

THE LOG IS PUBLIC: fixed words, counts and the kind of a fault; never a company, a ticker, a figure or the text of an error.
"""

from __future__ import annotations

import contextlib
import datetime as dt
import hashlib
import json
import logging
import os
import re
import sys
import uuid
from collections import Counter
from collections.abc import Callable, Sequence
from typing import Any
from zoneinfo import ZoneInfo

from ingest.companies import (
    audit, daily, door, figures, foreign, industries, kinds, listings, measures, own_file, peers, playbooks, quarters, registry, sec, segments)
from ingest.companies.figures import (
    CORE, Column, Document, Figure, Figures, TooMuch, TwoValues, accounting_rules, from_sec, is_stand_in, is_weak, numbers_in, until)
from ingest.companies.prove import MAX_SEGMENT_BYTES, annuals, data_file
from ingest.companies.prove import names as names_only
from ingest.companies.store import Asked, Row, Store
from ingest.valuation_inputs import document as inputs_document
from ingest.valuation_inputs import rules as inputs_rules
from ingest.valuation_inputs import stored as inputs_stored

# companies added (REQ-2602), for the list, for a comparison and by hand together; a new reading of one that is there does not count. The site
# has the same number (web/lib/companies/ask.ts); web/tests/companies-add.test.ts holds the two together
MOST_A_DAY = 20
MOST_BY_HAND = 10  # tickers in one start
# The only companies a start by hand may add: the first ten, named by the owner (PLAN-0017 T10; his order of 2026-12-29). Any other
# company needs his press on the site, so whoever else could start the run cannot choose what is stored.
NAMED = ("MSFT", "WMT", "BA", "AAPL", "GOOGL", "AMZN", "META", "NVDA", "TSLA", "PG")
MOST_CHECKS = 5_000  # of one reading: eight kinds over at most four periods of some 30 reports are about 1,000
HISTORY = dt.timedelta(days=7 * 366)  # reports filed longer ago are not read: five years, and the years their growth needs
TBILISI = ZoneInfo("Asia/Tbilisi")
CURRENCY = figures.UNITS["money"]
STORED, UNKNOWN, ALREADY, LIMIT, NOT_REFRESHED, FAILED = (
    "stored", "unknown ticker", "already on the site", "day limit reached", "could not be refreshed", "failed")
CHECKED = "checked"  # in the log of the daily check, for every good end
NOT_CHECKED = "could not be checked"  # in the log only: nothing is written, so the day of the last check stays
FISCAL_YEAR, TWELVE_MONTHS = "fiscal year", "last twelve months"
# By segment (PLAN-0017, the owner's yes of 2026-12-30): what a line of the report's own data file is → our line. Another profit of a segment
# has no line of ours and is not stored. The measures are those of the block Business and the operating income itself, by fiscal year.
SEGMENT_LINES = {"revenue": "revenue", "operating income": "operating_income", "earnings before tax": "pretax_income", "gross profit": "gross_profit"}
SEGMENT_MEASURES = ("revenue_shown", "revenue_growth", "operating_income_shown", "operating_margin")
NOT_NOW = "not in the segments as the company's newest annual reports give them"  # a segment's year of an older cut; the reason is NO_SEGMENTS
READ, THERE, NOT_READ = "read from the reports' own files", "already stored for the newest annual report", "not read"


class Enough(Exception):
    """The reports' own files of one start have reached their size together (MAX_SEGMENT_BYTES): no further one is asked for."""
# Only the newest closing price is stored: it is set against the newest quarter alone, never against an earlier one
PRICE_OF_TODAY = "only the newest closing price is stored, and it is not set against an earlier quarter"
QUARTERS_NOT_MADE = "The figures are stored, but the quarters could not be made from them through a fault of the site ({kind})."
NAMES_FAULT = "the everyday names of the measures, {kind}"
QUARTERS_FAULT = "the quarters, {kind}"  # the kind of a fault in the log: fixed words and the name of the error's class
ABSENT = ("the period {start} to {end} before this quarter is no quarter here: no stored report gives it by itself, and the year-to-date "
          "figures around it are not both stored")
SAME_AS_YEAR = "the same as the fiscal year: no quarterly report has followed it yet"

NO_SUCH_TICKER = "The SEC's list has no company with this ticker."
IS_THERE = "This company is already on the site."
ENOUGH_TODAY = f"{MOST_A_DAY} companies were already added today; this one waits for a run on another day."
BANKS = "A financial company: it comes with the banks' method, and no figures are stored."
NOT_COVERED = "Not covered yet: the company does not file annual and quarterly reports under US accounting rules."
NO_LIST = "The SEC's list of tickers could not be used, so the company could not be looked up."
NO_FIGURES = "The SEC has no figures in structured form for this company."
NO_REPORT = "The SEC's figures hold no annual or quarterly report of the last seven years in US dollars."
NOT_ABOUT_IT = "The SEC's answer names another company, or none; nothing of it was used."
TOO_MUCH = "The SEC's figures hold more, or longer numbers, than seven years of a large company's reports can; nothing of them was stored."
CONTRADICTION = "The SEC's figures contradict themselves: one report gives two values for one line and period."
NO_INDUSTRY = "The SEC's record names no industry code, so it cannot be told whether this is a financial company."
NO_YEAR_END = "The SEC's record does not say when the fiscal year ends."
OTHER_SHAPE = "The SEC's figures have another shape than the one expected."
INPUTS_NOT_MADE = "The figures are stored, but the inputs of the valuation could not be made from them through a fault of the site ({kind})."
INPUTS_FAULT = "the inputs of the valuation, {kind}"  # the kind of a fault in the log: fixed words and the name of the error's class
NOTHING_STORED = "Nothing new was read: {why}. What was stored before stays."
NO_REPORTS = "The SEC's record names no annual or quarterly report of the last seven years."
OUR_FAULT = "The reading failed through a fault of the site, not of the company; nothing of it was stored."

DETAILS = ("name", "ticker", "year_end_month", "kind", "financial_kind", "accounting_rules", "industry_code", "business_country",
           "registered_country")
_TICKER = re.compile(r"[A-Z0-9][A-Z0-9.-]{0,14}")  # as the tables take it


class Refused(Exception):
    """This company cannot be read; the text is one of our own sentences, for the owner."""


EVENT = "GITHUB_EVENT_PATH"  # GitHub's name of the file that holds what the run was started with
NO_INPUTS = "what the run was started with could not be read"
NOT_TICKERS = ("the tickers given by hand are not all written as the site takes them: capital letters and digits, a point or a hyphen inside,"
               " at most 15 signs, separated by commas or spaces")
TOO_MANY = f"more than {MOST_BY_HAND} tickers were given by hand"
CHECK = "check"  # the word that starts the daily check
NO_SUCH_MODE = f"the only word this job can be started with is {CHECK}"
NOT_NAMED = "a ticker given by hand is not one of the ten companies the owner named; any other is added on the site"


class Stop(Exception):
    """The run does not go on; the text is one of our own fixed sentences, so the public log may hold it."""


def by_hand(path: str | None) -> list[str]:
    """The tickers the run was started with, each once, in their order. They are checked by the rule of the table of wishes; what is
    not a ticker, or more than ten, or none of the companies the owner named, stops the run before anything is asked. The sentences
    name no ticker: the log is public."""
    if not path:
        return []  # not started by GitHub
    try:
        with open(path, encoding="utf-8") as file:
            event = json.load(file)
        given = (event.get("inputs") or {}).get("tickers")
    except (OSError, ValueError, AttributeError):
        raise Stop(NO_INPUTS) from None
    if given is None:
        return []
    if not isinstance(given, str):
        raise Stop(NO_INPUTS)
    tickers = [ticker for ticker in re.split(r"[,\s]+", given) if ticker]
    if not all(_TICKER.fullmatch(ticker) for ticker in tickers):
        raise Stop(NOT_TICKERS)
    once = list({ticker.replace(".", "-"): ticker for ticker in reversed(tickers)}.values())[::-1]  # the first of each stays
    if len(once) > MOST_BY_HAND:
        raise Stop(TOO_MANY)
    if any(ticker not in NAMED for ticker in once):
        raise Stop(NOT_NAMED)
    return once


def fingerprint(*of: Any) -> str:
    return hashlib.sha256(json.dumps(of, default=str).encode()).hexdigest()


class Job:
    """One run. Only the tests give another clock."""

    def __init__(self, store: Store, reader: sec.Reader, found: registry.Registry, names: registry.Mapping,
                 now: Callable[[], dt.datetime] = lambda: dt.datetime.now(dt.UTC)) -> None:
        self.store, self.reader, self.registry, self.names, self.now = store, reader, found, names, now
        self.us_names, self.ifrs_names = names, registry.mapping(found.lines, registry.FOLDER / "ifrs.json")  # `names`: of the company being read
        self.currency = CURRENCY  # of the reports of the company being read
        self.foreign: foreign.Report | None = None  # the newest annual report of the company being read, where it is not one a US company files
        self.what: tuple[kinds.Trait, ...] = ()  # what the company being read is
        self.industries = industries.load(found)  # a playbook that is not whole stops the run before the SEC is asked
        self.numbers: dict[str, int] | None = None  # ticker → the SEC's number, asked once in a run
        self.listed: Any = None  # the answer they are from
        self.faults: Counter[str] = Counter()  # the kinds of our own failures
        self.by_segment: Counter[str] = Counter()  # how the reading of the segments ended, company by company
        self.segment_bytes = 0  # of the reports' own files read in this start
        self.own: list[Figure] = []  # what the files of the company being read give beside its segments
        self.about: measures.Company | None = None  # the company being read as it is stored, for the inputs of the valuation

    def run(self, refresh: bool, hand: Sequence[str] = ()) -> int:
        self.definitions()
        self.everyday()
        waiting, there = self.store.waiting(), self.store.on_the_site() if refresh else []
        given = [Asked(ticker) for ticker in hand]  # after the wishes: one that is both is stored under its wish
        print(f"companies: asked for {len(waiting)}, given by hand {len(given)}, to be read again {len(there)}", flush=True)
        ends: Counter[str] = Counter()
        silent = ""  # why the SEC is asked nothing more
        for one in [*waiting, *given, *there]:
            end, silent = self.turn(one, silent)
            ends[end] += 1
        return self.told(ends, silent)

    def daily(self) -> int:
        """The daily check: one question for each company on the list, and a reading only of those with a new report. The peers are not
        proposed anew here, not even after a new annual report: the mode "read" does that.
        The company at which the SEC refused or did not answer gets a line, so that it is the last one asked the next day: were it the
        first again, one address that fails every day would keep every other company from being checked.
        The log is public and runs on known days: how many companies had a new report would, beside the SEC's public list of the day, tell
        over time which companies are on the owner's list. So the good ends are one count, and nothing is said of the segments."""
        self.definitions()
        there = self.store.on_the_list()
        print(f"companies: to be checked {len(there)}", flush=True)
        ends: Counter[str] = Counter()
        silent = ""
        for one in there:
            watch, end, started = None, NOT_CHECKED, self.now()
            try:
                if not silent:
                    watch = self.look(one)
                    if not watch.new:
                        self.checked(one, watch, end := daily.NOTHING_NEW)
            except sec.Stopped as exc:
                silent = str(exc)
                self.say(one, started, NOT_REFRESHED, NOTHING_STORED.format(why=silent))
            except (Refused, sec.NotRead):
                pass  # it is counted, and asked again the next day
            except Exception as exc:  # noqa: BLE001 — the next company is still checked; its text could hold anything
                end = NOT_CHECKED
                self.faults[type(exc).__name__] += 1
            if watch and watch.new:
                end, silent = self.turn(one, silent, watch)
            ends[CHECKED if end in (daily.NOTHING_NEW, daily.NOT_THERE, STORED) else end] += 1
        self.by_segment.clear()
        return self.told(ends, silent)

    def look(self, one: Asked) -> daily.Watch:
        """The company's record, and what is new in it."""
        assert one.cik is not None and one.company is not None
        about = sec.parsed(self.reader.get(sec.submissions(one.cik)))
        if not sec.is_about(about, one.cik):
            raise Refused(NOT_ABOUT_IT)
        today = self.now().date()
        found = daily.reports(about, today - HISTORY, today + dt.timedelta(days=1))  # the days a reading takes reports of
        if not found:
            raise Refused(NO_REPORTS)
        return daily.Watch(about, found[0], daily.unread(found, self.store.reports_read(one.company), today))

    def checked(self, one: Asked, watch: daily.Watch, outcome: str, read: Sequence[daily.Report] = ()) -> None:
        self.store.add("report_checks", [{"company_id": one.company, **watch.row(outcome, read)}])

    def turn(self, one: Asked, silent: str, watch: daily.Watch | None = None) -> tuple[str, str]:
        """One company's turn: how it ended, and why the SEC is asked nothing more, when that is so."""
        started = self.now()
        try:
            if silent:
                raise sec.Stopped(silent)
            end = self.read(one, started, watch)
        except sec.Stopped as exc:
            silent, end = str(exc), NOT_REFRESHED
            self.say(one, started, end, NOTHING_STORED.format(why=exc))
        except Enough:  # only of the daily check; the next company may have its file already
            end = NOT_REFRESHED
            self.say(one, started, end, NOTHING_STORED.format(why="the reports' own files of this run have reached their size together"))
        except (Refused, sec.NotRead) as exc:
            end = FAILED
            self.say(one, started, end, str(exc) if isinstance(exc, Refused) else f"The SEC's answer could not be used: {exc}.")
        except Exception as exc:  # noqa: BLE001 — the next company is still read; its text could hold anything
            end = FAILED
            self.faults[type(exc).__name__] += 1
            self.say(one, started, end, OUR_FAULT)
        return end, silent

    def told(self, ends: Counter[str], silent: str) -> int:
        """The end of the log, in fixed words and counts, and the exit code."""
        for end, count in sorted(ends.items()):
            print(f"companies: {end}: {count}")
        for end, count in sorted(self.by_segment.items()):
            print(f"companies: figures by segment {end}: {count}")
        if silent:
            print(f"companies: the SEC was asked nothing more: {silent}")
        for kind, count in sorted(self.faults.items()):
            print(f"companies: a fault of this code or of the database ({kind}): {count}")
        return 1 if self.faults else 0

    def say(self, one: Asked, started: dt.datetime, outcome: str, detail: str | None = None, company: uuid.UUID | None = None) -> None:
        if not (one.addition or company or one.company):
            return  # a ticker given by hand that became no company: a reading needs a wish or a company, so it is only counted
        self.store.add("readings", [{"addition_id": one.addition, "company_id": company or one.company, "started_at": started,
                                     "ended_at": max(self.now(), started), "outcome": outcome, "detail": detail[:1000] if detail else None}])

    # ── the registries ──
    def definitions(self) -> None:
        """Every line and measure of the files, each version once. A row that says something else under the same version stops the
        run: one version would then have two definitions (REQ-2616)."""
        version = self.registry.version[0]
        lines = [{"id": line.id, "version": version, "name": line.name, "meaning": line.meaning, "unit": line.unit, "statement": line.statement,
                  "period": line.period, "one_off": line.one_off} for line in self.registry.lines.values()]
        rows = [{"id": one.id, "version": one.version, "label": one.label, "words": one.words, "expression": one.expression, "unit": one.unit,
                 "fits": list(one.fits), "places": list(one.places), "better": one.better, "source": one.source,
                 "fingerprint": self.registry.fingerprint(one.id)} for one in self.registry.measures.values()]
        with self.store.transaction():
            for table, wanted in (("lines", lines), ("measure_definitions", rows)):
                self.store.add(table, wanted, once=True)
                stored = [row for number in {row["version"] for row in wanted} for row in self.store.rows(table, list(wanted[0]), "version", number)]
                if any(row not in stored for row in wanted):
                    raise Stop("a line or a measure changed without a new version")

    def everyday(self) -> None:
        """The everyday name of each measure and its sentence, where the newest stored ones differ: no part of a definition, so a changed
        one is a new row, and no figure is calculated again. A failure here costs no company anything: the log counts it, the run ends red."""
        try:
            with self.store.transaction():
                there = self.store.names()
                self.store.add("measure_names", [{"measure_id": one.id, "short": one.short, "tells": one.tells} for one in self.registry.measures.values()
                                                 if there.get(one.id) != (one.short, one.tells)])
        except Exception as exc:  # noqa: BLE001 — the site then shows the exact names; the text of the error could hold anything
            self.faults[NAMES_FAULT.format(kind=type(exc).__name__)] += 1

    # ── one company ──
    def read(self, one: Asked, started: dt.datetime, watch: daily.Watch | None = None) -> str:
        """Reads and stores one company and says how it ended; what is refused or fails is raised, and nothing of it is stored.
        `watch`: it is read because the daily check found new reports. When the figures hold none of them yet, only the check is stored."""
        ticker, cik = one.ticker.replace(".", "-"), one.cik  # the SEC and the stored prices write BRK-B
        if cik is None:
            cik = self.number(ticker)
            there = self.store.company_of(cik) if cik else None
            midnight = self.now().astimezone(TBILISI).replace(hour=0, minute=0, second=0, microsecond=0)
            if cik is None or there:
                end, detail = (ALREADY, IS_THERE) if there else (UNKNOWN, NO_SUCH_TICKER)
                self.say(one, started, end, detail, there if one.addition else None)  # by hand: the company gets no line for it
                return end
            if self.store.added_since(midnight) >= MOST_A_DAY:
                if one.addition and not self.store.refused_since(one.addition, midnight):
                    self.say(one, started, LIMIT, ENOUGH_TODAY)
                return LIMIT
        about = watch.about if watch else sec.parsed(self.reader.get(sec.submissions(cik)))
        if not sec.is_about(about, cik):
            raise Refused(NOT_ABOUT_IT)
        record = sec.record_of(about)
        try:
            body = self.reader.get(sec.company_facts(cik))
        except sec.NotThere:
            raise Refused(NO_FIGURES) from None
        facts = sec.parsed(body)
        if not sec.is_about(facts, cik):
            raise Refused(NOT_ABOUT_IT)
        arrived: list[daily.Report] = []
        if watch:
            try:
                numbers = numbers_in(facts)
            except (KeyError, TypeError, AttributeError):
                raise Refused(OTHER_SHAPE) from None
            # an annual report from another country is read from its own file where the collected figures lack it
            arrived = [report for report in watch.new if report.number in numbers or report.form in figures.FOREIGN_FORMS]
            if not arrived:
                self.checked(one, watch, daily.NOT_THERE)
                return daily.NOT_THERE
        details, found, late = self.understood(record, about, facts, cik, ticker, one)
        parts = None  # before the transaction: it asks the SEC. Not for a company from another country: the yearly totals alone are read there
        self.own = []
        if found and not self.foreign:
            parts = self.segments(one.company, cik, about, found, needed=watch is not None)
        with self.store.transaction():
            company = one.company
            if company is None:
                # "US" is the register that gave the number, not where the company sits
                [(company,)] = self.store.add("companies", [{"addition_id": one.addition, "country": "US", "cik": str(cik)}], "id")
            if self.store.details(company, DETAILS) != details:
                self.store.add("company_details", [{"company_id": company, **details}])
            self.traits(company)
            if self.foreign and self.store.has_foreign():
                row = self.foreign.row()
                if next((held for held in self.store.foreign(company) if held["report_id"] == row["report_id"]), None) != row:
                    self.store.add("foreign_reports", [{"company_id": company, **row}])
            self.about = None
            detail = self.figures(company, found, hashlib.sha256(body).hexdigest(), details["ticker"], parts) if found else (
                BANKS if details["kind"] == "financial" else NOT_COVERED)
            self.propose(company, details, found)
            no_inputs = self.inputs(company, details)  # after the playbooks: the document names them
            self.say(one, started, STORED, " ".join(filter(None, (detail, left_out(late), no_inputs))) or None, company)
            if watch:
                self.checked(one, watch, daily.NEW_READ, arrived)
        return STORED

    def traits(self, company: uuid.UUID) -> None:
        """Stores what the rule finds the company to be, where it says something new. The owner's word stands in rows of its own, which the site
        shows before these whatever is written here (SPEC-0028 REQ-2806)."""
        if not self.store.has_traits():
            return
        there = self.store.traits(company)
        self.store.add("traits", [{"company_id": company, "trait": one.name, "value": one.value, "standing": one.standing, "source": one.source}
                                  for one in self.what if there.get(one.name) != (one.value, one.standing, one.source)])

    def inputs(self, company: uuid.UUID, details: Row) -> str | None:
        """Stores the ONE document of the company's inputs of the valuation (SPEC-0027 REQ-2703; ingest/valuation_inputs/document.py) when
        the newest stored one says something else: the figures, notes, sources and failed checks as they are stored, and nothing of a
        day (no close, no rate) and no result. A financial company's says "financial" and nothing else; one that is not covered has none,
        and one that was covered and is no longer gets a document without a fiscal year, so that its old figures are not valued on.
        A new mapping with the same figures is a new row: the mapping is part of the comparison, not of the document.
        A failure here costs the company nothing that is stored: its own transaction inside the company's is taken back alone, the
        reading says so on the site, the log counts the kind of the fault, and the run ends red."""
        try:
            with self.store.transaction():
                ticker = details["ticker"] or ""
                if details["kind"] == "financial":
                    held = inputs_rules.Stored(ticker, (), financial=True)
                elif self.about is None:  # not covered
                    if self.store.inputs_newest(company) is None:
                        return None
                    held = inputs_rules.Stored(ticker, ())  # it was covered once: the old document must not stay the newest, so one without a year
                else:
                    industry = self.store.industry(company)
                    books = tuple(book for book in (industry.playbook, industry.second) if book and book != playbooks.NONE) if industry else ()
                    held = inputs_stored.from_company(self.registry, self.about, ticker, books)
                plain = inputs_document.to_document(held)
                print_ = inputs_document.fingerprint(plain)
                if self.store.inputs_newest(company) != (print_, self.names.version):  # the newest row names the mapping it was read under
                    self.store.add_inputs(company, inputs_document.SHAPE, self.names.version, print_, plain)
        except Exception as exc:  # noqa: BLE001 — the company stays stored; the text of the error could hold anything
            self.faults[INPUTS_FAULT.format(kind=type(exc).__name__)] += 1
            return INPUTS_NOT_MADE.format(kind=type(exc).__name__)
        return None

    def propose(self, company: uuid.UUID, details: Row, found: Figures | None) -> None:
        """Stores the proposal of a playbook when it says something new (REQ-2611). "None fits" is a proposal too: it takes an older one
        back, for no row can be deleted. Where the owner has chosen, nothing is written."""
        there = self.store.industry(company)
        financial = details["kind"] == "financial"
        if there and there.by_owner or financial and there is None:
            return
        one = industries.Proposal(playbooks.NONE, None, industries.BANKS) if financial else self.industries.propose(details["industry_code"], found)
        if there is None or (there.playbook, there.second, there.reason) != (one.playbook, one.second, one.reason):
            self.store.add("industries", [{"company_id": company, "playbook": one.playbook, "second_playbook": one.second, "reason": one.reason}])

    def number(self, ticker: str) -> int | None:
        if self.numbers is None:
            self.numbers = {}
            self.listed = sec.parsed(self.reader.get(sec.TICKERS))
            self.numbers = sec.ticker_numbers(self.listed)
        if not self.numbers:
            raise Refused(NO_LIST)
        return self.numbers.get(ticker)

    def abroad(self, about: Any, facts: Any, cik: int, record: sec.Record, ticker: str, company: uuid.UUID | None) -> tuple[Any, str | None]:
        """Reads the newest annual report of a company from another country (foreign.py) into `self.foreign`. Gives the collected figures with those of
        the report's own file where they lack them, and the country of incorporation on its cover. What of the report cannot be read is said on the
        page and costs nothing else; a refusal or silence of the SEC ends the reading, as everywhere."""
        newest = foreign.newest(about)
        if newest is None:
            return facts, None
        before = self.store.foreign(company) if company and self.store.has_foreign() else []
        ratio = next((row["shares_in_one"] for row in before if row["report_id"] != newest.number and row["report_filed"] <= newest.filed
                      and row["shares_in_one"] is not None), None)
        self.foreign, facts = foreign.read(
            newest, facts, cik, record.name, ticker, ratio, {*self.ifrs_names.tags_of_all, *self.us_names.tags_of_all},
            lambda: self.data_file(cik, newest.number, newest.document), lambda: self.reader.get(sec.report_file(cik, newest.number, newest.document)))
        return facts, sec.country_on_cover(self.foreign.country_code)

    def understood(self, record: sec.Record, about: Any, facts: Any, cik: int, ticker: str, one: Asked) -> tuple[Row, Figures | None, int]:
        """What the company is, its figures where stage 1 calculates with them (REQ-2622), and how many reports were left out for their date."""
        if not record.industry_code:
            raise Refused(NO_INDUSTRY)
        today = self.now().date()  # in UTC; no place where a report is filed or read is more than a day ahead of it
        found = None
        try:
            facts, late = until(facts, today + dt.timedelta(days=1))
            rules = accounting_rules(facts)
            us = kinds.of_the_us(facts)
            self.names, self.currency, self.foreign, cover = self.us_names, CURRENCY, None, None
            if not us:
                facts, cover = self.abroad(about, facts, cik, record, ticker, one.company)
            if rules is None and not self.foreign:
                raise Refused(" ".join(filter(None, (NO_REPORT, left_out(late)))))
            accounts = kinds.accounts_of(facts)
            self.what = kinds.traits_of(record, str(cik), accounts, us, cover=cover)
            chosen = self.store.owners_kind(one.company) if one.company and self.store.has_traits() else None
            financial = kinds.financial_of(next(trait.value for trait in self.what if trait.name == "kind"), record.industry_code, chosen)
            if us and not financial:
                found = from_sec(facts, cik, self.registry.lines, self.names, today - HISTORY)
            elif self.foreign:
                # "us_gaap" in the company's details means the group: one that reports under US rules on another form is "other" there, as it always
                # was; its own rules stand among its traits and with each of its reports
                rules = "ifrs" if accounts and accounts.rules == "ifrs" else "other"
                self.names = self.us_names if accounts and accounts.rules == "us_gaap" else self.ifrs_names
                if accounts and not financial:
                    self.currency = accounts.currency
                    found = self.foreign.with_count(door.read(door.Company(
                        cik, record.name, record.year_end_month or self.foreign.end_month, accounts.rules, self.currency, facts, self.registry.lines, self.names,
                        today - HISTORY, self.store.last_read(one.company) if one.company else {})))
        except (KeyError, TypeError, AttributeError):
            raise Refused(OTHER_SHAPE) from None
        except TwoValues as exc:  # which is right cannot be told
            raise Refused(contradiction(exc.name)) from None
        except TooMuch:
            raise Refused(TOO_MUCH) from None
        if found is not None and self.foreign and not found.years:
            found = None  # nothing of a whole year: the page says why (foreign_reports), and what was stored before stays
        if found is not None and not any(self.registry.lines[figure.line].unit == "money" for figure in found.all):
            raise Refused(NO_REPORT)
        if found is not None and len(audit.run(found, self.registry.lines)) > MOST_CHECKS:
            raise Refused(TOO_MUCH)
        month = record.year_end_month or (found.years[-1].end_month if found and found.years else None)
        if month is None:
            raise Refused(NO_YEAR_END)
        if one.company and ticker not in record.tickers:  # it was renamed; a ticker the owner has just typed is his word
            ticker = next((name for name in record.tickers if _TICKER.fullmatch(name)), ticker)
        return dict(zip(DETAILS, (record.name, ticker or None, month, "financial" if financial else "ordinary", financial, rules, record.industry_code,
                                  record.business_country, record.registered_country),
                        strict=True)), found, late

    # ── its segments ──
    def segments(self, company: uuid.UUID | None, cik: int, about: Any, found: Figures, needed: bool = False) -> list[tuple[str, segments.Kept]] | None:
        """Revenue and the profit line by segment out of the own data files of the three newest annual reports: (the report's number, the
        amount) for every year that adds up to the company's total, in the file and in the figures read above. Nothing is asked when the
        newest annual report has its segments stored: a new file comes once a year. WHATEVER FAILS HERE COSTS THE COMPANY NOTHING ELSE: its
        other figures are stored all the same, and the end is counted in the log.
        `needed` is the one exception, for the daily check: when the SEC refuses or does not answer, or the files' size is reached, that is
        raised and nothing of the company is stored. Stored without its segments, the report would count as read, and the new year would
        stand beside last year's segments until the next report. The next day tries again.
        A list is the series as the newest reports give it, and what is shown by segment follows it alone; None says that nothing was read
        anew (stored already, or a failure), and then nothing that stands by segment changes.
        The same files give what stage 2 reads beside the segments (`own_file`; PLAN-0018 T2): kept in `self.own` for `figures`. So a report
        stored under an older mapping is read anew: the newer mapping may read more from its file."""
        self.own = []
        try:
            documents = {document.id: document for document in {figure.document for figure in found.all} if document.form == "10-K"}
            wanted = annuals(about, {number: str(document.filed) for number, document in documents.items()})
            there = self.store.documents(company).get(wanted[0][0]) if company else None
            if there and there.mapping_version >= self.names.version and wanted[0][0] in {row[1] for row in self.store.figures(company) if row[11] is not None}:
                self.by_segment[THERE] += 1
                return None
            files = [segments.read(self.data_file(cik, number, document), cik, None) for number, document in wanted]
            reports = [segments.by_name(file) for file in files]
            try:  # a fault in what is read beside the segments never costs the segments
                own = [figure for (number, _), file in zip(wanted, files, strict=True) for figure in own_file.figures(
                    file, documents[number], self.names, {figure.end for figure in found.all if figure.document.id == number and figure.start is None})]
            except Exception as exc:  # noqa: BLE001 — its text could hold anything
                own = []
                self.faults[type(exc).__name__] += 1
            rows = []
            for row in segments.kept(segments.series(reports)):
                line = SEGMENT_LINES.get(row.line)
                whole = found.get(line, row.start, row.end) if line else None
                if whole is not None and whole.last.value == row.total and row.currency == CURRENCY:  # the same company total as the SEC's collected figures
                    rows.append((wanted[row.report - 1][0], row))
            self.by_segment[READ] += 1
            self.own = own
            return rows
        except (sec.Stopped, Enough):  # after a refusal the next company's own reading says so
            self.by_segment[NOT_READ] += 1
            if needed:
                raise
        except sec.NotRead:
            self.by_segment[NOT_READ] += 1
        except Exception as exc:  # noqa: BLE001 — its text could hold anything; the company's other figures are still stored
            self.by_segment[NOT_READ] += 1
            self.faults[type(exc).__name__] += 1
        return None

    def data_file(self, cik: int, number: str, document: str | None) -> bytes:
        """One annual report's own data file: under the name that follows from the record, or under the one the folder's list gives. Only
        the addresses the reader allows, its size limit for one answer and its pace, and a limit for all the files of one start together;
        the file is parsed with no document type and so no entity."""
        if self.segment_bytes >= MAX_SEGMENT_BYTES:
            raise Enough
        body = None
        if document is not None:
            with contextlib.suppress(sec.NotThere):
                body = self.reader.get(sec.report_file(cik, number, re.sub(r"\.htm$", "_htm.xml", document)))
        if body is None:
            body = self.reader.get(sec.report_file(cik, number, data_file(sec.parsed(self.reader.get(sec.report_file(cik, number, "index.json"))))))
        self.segment_bytes += len(body)
        return body

    # ── its figures ──
    def figures(self, company: uuid.UUID, found: Figures, print_: str, ticker: str | None,
                parts: Sequence[tuple[str, segments.Kept]] | None = None) -> str | None:
        """Stores what is new, then checks and calculates on the figures as they are stored. Gives back what the owner must know.
        By segment the figures are append-only too, so the rows of an older cut of the segments stay; the measures are calculated only on
        the rows of the series read now (`parts`), never across two cuts."""
        of: dict[Document, list[Figure]] = {}
        for figure in found.all:
            of.setdefault(figure.document, []).append(figure)
        stored, version = self.store.documents(company), self.names.version
        new = sorted((document for document in of if document.id not in stored), key=lambda document: (document.filed, document.id))
        ids = dict(self.store.add("documents", [self.document(company, document, of[document], print_) for document in new], "source_id, id"))
        ids |= {number: document.id for number, document in stored.items() if document.mapping_version < version}  # read under an older mapping
        self.store.add("figures", [{
            "company_id": company, "document_id": ids[figure.document.id], "way": "sec", "mapping_version": version, "line_id": figure.line,
            "line_version": self.registry.version[0], "segment": figure.segment, "period_start": figure.start, "period_end": figure.end, "value": figure.value,
            "unit": (unit := self.registry.lines[figure.line].unit), "currency": self.currency if unit == "money" else None, "kind": "structured",
            "place": figure.place, "note": figure.note or None} for figure in found.all if figure.document.id in ids])
        there = self.store.documents(company)  # by segment: under the report it was read from, at that report's mapping; a row that is there stays
        self.store.add("figures", [{
            "company_id": company, "document_id": there[number].id, "way": "sec", "mapping_version": there[number].mapping_version,
            "line_id": SEGMENT_LINES[part.line], "line_version": self.registry.version[0], "segment": part.name, "period_start": part.start,
            "period_end": part.end, "value": part.value, "unit": "money", "currency": CURRENCY, "kind": "structured", "place": part.place[:1000],
            "note": part.note or None} for number, part in parts or () if number in there], once=True)
        # from the reports' own files beside the segments. A row that is there stays, so an amount the collected figures of that report give for the
        # same line and day, stored just above, is never replaced by the file's: one report has one row for it under one mapping
        self.store.add("figures", [{
            "company_id": company, "document_id": there[figure.document.id].id, "way": "sec", "mapping_version": there[figure.document.id].mapping_version,
            "line_id": figure.line, "line_version": self.registry.version[0], "segment": None, "period_start": figure.start, "period_end": figure.end,
            "value": figure.value, "unit": "money", "currency": CURRENCY, "kind": "structured", "place": figure.place[:1000], "note": figure.note}
            for figure in self.own if figure.document.id in there], once=True)
        series = {(number, SEGMENT_LINES[part.line], part.name, part.start, part.end) for number, part in parts or ()}

        numbers, kept = {}, {}
        named = {(figure.document.id, figure.line, figure.segment, figure.start, figure.end, figure.value, figure.place): figure.named for figure in found.all}
        for number, source, kind, filed, link, amends, form, line, value, start, end, segment, place, note in self.store.figures(company):
            document = Document(source, kind, filed, link, amends, form=form)
            figure = Figure(line, value, end, document, place, start, segment, note or "", is_stand_in(place, note or "", self.names), is_weak(note or "", self.names),
                            # the amounts under each name are not stored: they are those of the answer just read, where it gives this very figure (§4o)
                            named=named.get((source, line, segment, start, end, value, place), ()))
            if segment is not None and (source, line, segment, start, end) not in series:
                continue  # of an older cut, or nothing was read anew
            numbers[figure] = number
            if segment is None and own_file.FROM_FILE not in (note or ""):  # what comes from the reports' own files is not in the answer the stored figures are held against
                kept.setdefault(source, set()).add(figure)
        differ = sum(kept.get(document.id) != set(read) for document, read in of.items())
        whole = Figures(numbers, [gap for gap in found.gaps if gap.document.id in kept])
        checks = self.check(company, whole)
        self.about = measures.Company("ordinary", whole, None, audit.failed(checks))  # without a close: the document holds nothing of a day
        if self.foreign:  # the valuation reckons in dollars a share and knows no depositary share yet: it gets no inputs of this company
            self.about, close = None, self.store.close(ticker) if ticker else None
            self.measure(company, measures.Company("ordinary", whole, close, audit.failed(checks), self.foreign.price_of(
                self.currency, self.store.rate(self.currency, close.day) if close else None, close.day if close else None)), numbers)
            return f"The SEC now gives other figures for {differ} of the reports already stored; the figures stored first were kept." if differ else None
        self.measure(company, measures.Company("ordinary", whole, self.store.close(ticker) if ticker else None, audit.failed(checks)), numbers,
                     None if parts is None else min((part.start for _, part in parts), default=dt.date.max))
        no_quarters = None
        try:  # a fault here costs the company nothing else: its own transaction is taken back alone, the reading says so, the run ends red
            with self.store.transaction():
                self.quarters(company, measures.Company("ordinary", whole, self.store.close(ticker) if ticker else None, audit.failed(checks)), numbers)
        except Exception as exc:  # noqa: BLE001 — the company stays stored; the text of the error could hold anything
            self.faults[QUARTERS_FAULT.format(kind=type(exc).__name__)] += 1
            no_quarters = QUARTERS_NOT_MADE.format(kind=type(exc).__name__)
        told = f"The SEC now gives other figures for {differ} of the reports already stored; the figures stored first were kept." if differ else None
        return " ".join(filter(None, (told, no_quarters))) or None

    def document(self, company: uuid.UUID, document: Document, found: Sequence[Figure], print_: str) -> Row:
        start, end = own_period(found)
        return {"company_id": company, "way": document.way, "source_id": document.id, "link": document.link, "form": document.form, "kind": document.kind,
                "is_amendment": document.amends, "period_start": start, "period_end": end, "filed": document.filed,
                "accounting_rules": "us_gaap" if self.names.space == "us-gaap" else "ifrs", "currency": self.currency, "fingerprint": print_}

    def check(self, company: uuid.UUID, figures: Figures) -> list[audit.Check]:
        checks, stored = audit.run(figures, self.registry.lines), self.store.documents(company)
        self.store.add("checks", [{
            "company_id": company, "document_id": stored[check.document.id].id, "mapping_version": stored[check.document.id].mapping_version,
            "rules_version": audit.RULES_VERSION, "name": check.name, "period_start": check.start, "period_end": check.end, "status": check.status,
            "difference": check.difference, "because": check.because if check.status == audit.NOT_CHECKED else None}  # the table keeps a reason only there
            for check in checks], once=True)
        return checks

    def measure(self, company: uuid.UUID, about: measures.Company, numbers: dict[Figure, int], since: dt.date | None = None) -> None:
        """Every measure for five fiscal years and the last twelve months. A result that says what the newest stored one says is
        not stored again; its fingerprint holds the one before it, so that a result that comes back is the newest again.
        By segment: the measures of SEGMENT_MEASURES for the fiscal years (a report's file gives no quarter by segment here); for a row
        outside the segments only its amount. A segment's year without a value gets no row of its own.
        `since` is the first day of the series by segment read now, None when none was read: then `about` holds no figure by segment and
        nothing by segment is stored. With a series, EVERY result by segment that stands and that the series does not give is followed by
        one without a value: the company has cut its segments anew or restated them, and a year of the old cut must not be shown beside
        the new one, nor a growth be worked out across the two."""
        twelve = about.figures.last_twelve_months()
        years = [(FISCAL_YEAR, year) for year in about.figures.years[-5:]]
        columns: list[tuple[str, Column | None]] = [*years, (TWELVE_MONTHS, twelve)]
        wanted: list[tuple[str, Column | None, str, str | None]] = [(basis, column, name, None) for basis, column in columns for name in self.registry.measures]
        wanted += [(basis, year, name, segment) for segment in about.figures.segments for basis, year in years for name in SEGMENT_MEASURES
                   if name in self.registry.measures and (name == "revenue_shown" or not segment.startswith(segments.OUTSIDE))]
        before = self.store.results(company)
        rows, rests = [], {}
        given: set[tuple[str, str, int | None, str | None]] = set()
        for basis, column, name, segment in wanted:
            one = self.registry.measures[name]
            result = measures.calculate(self.registry, about, one.id, column, segment)
            if segment and result.value is None:
                continue  # what stood for it from before is followed below by a result without a value
            given.add((name, basis, column.fiscal_year if column else None, segment))
            used = sorted({numbers[reported.last.read_from or reported.last] for reported in result.figures})
            row = {"measure_id": one.id, "measure_version": one.version, "unit": one.unit, "basis": basis,
                   "fiscal_year": column.fiscal_year if column else None, "period_start": first_day(column), "period_end": column.at if column else None,
                   "value": result.value, "currency": (result.currency or self.currency) if one.unit == "money" and result.value is not None else None,
                   "reason": result.reason or None, "detail": result.detail or None, "restated": result.restated,
                   "notes": [*result.notes, *([SAME_AS_YEAR] if column and basis == TWELVE_MONTHS and not column.is_last_twelve_months else [])],
                   "failed_checks": list(dict.fromkeys(check.name for check in result.failed_checks))}
            close = about.close if result.value is not None and self.uses_close(one.id) else None
            row |= {"close_day": close.day if close else None, "close_price": close.value if close else None}
            chain = before.get((one.id, basis, row["fiscal_year"] if basis == FISCAL_YEAR else None, segment), [])
            said = row | {"segment": segment} if segment else row  # the company's own results keep the fingerprints they have
            if chain and chain[-1] == fingerprint(said, used, chain[-2:-1]):
                continue
            row["fingerprint"] = fingerprint(said, used, chain[-1:])
            rows.append({"company_id": company, "segment": segment, **row})
            rests[row["fingerprint"]] = used
        for key, chain in before.items() if since is not None else ():
            name, basis, year, segment = key
            if segment is None or key in given or name not in self.registry.measures:
                continue
            one = self.registry.measures[name]
            row = {"measure_id": name, "measure_version": one.version, "unit": one.unit, "basis": basis, "fiscal_year": year, "period_start": None,
                   "period_end": None, "value": None, "currency": None, "reason": measures.NO_SEGMENTS,
                   "detail": NOT_NOW + (f"; comparable from {since}" if since != dt.date.max else ""), "restated": False, "notes": [], "failed_checks": [],
                   "close_day": None, "close_price": None}
            said = row | {"segment": segment}
            if chain[-1] != fingerprint(said, [], chain[-2:-1]):
                row["fingerprint"] = fingerprint(said, [], chain[-1:])
                rows.append({"company_id": company, "segment": segment, **row})
                rests[row["fingerprint"]] = []
        stored = self.store.add("measures", rows, "id, fingerprint")
        self.store.add("measure_figures", [{"measure_id": measure, "figure_id": figure, "company_id": company}
                                           for measure, print_ in stored for figure in rests[print_]])

    def quarters(self, company: uuid.UUID, about: measures.Company, numbers: dict[Figure, int]) -> None:
        """Every measure and every line the reports give for the company's last eight quarters (SPEC-0026, D-761 point 2), each with what it
        is calculated over: the quarter, the last twelve months to its end, or the day it ends (Registry.over_a_quarter). A line that
        has neither a value nor a reason of its own in any of the quarters is not stored. A measure that uses the closing price stands
        only at the newest quarter. As with the yearly results, one that says what the newest stored one says is not stored again.
        Not by segment: a report's file gives no quarter by segment here."""
        found = quarters.last(about.figures)
        before, rows = self.store.quarter_results(company), []
        absent = {found[place].end: [ABSENT.format(start=gap[0], end=gap[1])] for place in range(len(found)) if (gap := quarters.gap_before(found, place))}
        results: list[tuple[str, str, measures.Result]] = []
        for line in self.registry.lines.values():
            of_line = [measures.line_of_quarter(self.registry, about, line.id, quarter) for quarter in found]
            if any(result.value is not None or result.reason == measures.NOT_PUBLISHED for result in of_line):
                results += [("line", line.unit, result) for result in of_line]
        for one in self.registry.measures.values():
            for quarter in found:
                result = measures.calculate(self.registry, about, one.id, quarter)
                if quarter != found[-1] and self.uses_close(one.id):
                    result = measures.Result(one.id, one.version, quarter, None, measures.NO_PRICE, PRICE_OF_TODAY, basis=result.basis)
                results.append(("measure", one.unit, result))
        for kind, unit, result in results:
            quarter, over = result.column, result.over
            assert isinstance(quarter, quarters.Quarter)
            close = about.close if kind == "measure" and result.value is not None and self.uses_close(result.measure) else None
            row = {"kind": kind, "item_id": result.measure, "item_version": result.version, "unit": unit, "fiscal_year": quarter.fiscal_year,
                   "quarter": quarter.number, "quarter_start": quarter.start, "quarter_end": quarter.end, "basis": result.basis,
                   "period_start": None if over is None or result.basis == registry.AT_END else first_day(over) if isinstance(over, Column) else over.start,
                   "period_end": over.at if over else None, "value": result.value,
                   "currency": CURRENCY if unit == "money" and result.value is not None else None,
                   "calculated": "; ".join(result.calculated) or None if result.value is not None else None,
                   "reason": result.reason or None, "detail": result.detail or None, "notes": [*result.notes, *absent.get(quarter.end, ())],
                   "restated": result.restated,
                   "failed_checks": list(dict.fromkeys(check.name for check in result.failed_checks)),
                   # an amount read again under fewer names (quarters.py, §4o) is of the stored figure it is read from
                   "figure_ids": sorted({numbers[reported.last.read_from or reported.last] for reported in result.figures}) if result.value is not None else [],
                   "close_day": close.day if close else None, "close_price": close.value if close else None}
            chain = before.get((kind, result.measure, quarter.end), [])
            if chain and chain[-1] == fingerprint(row, chain[-2:-1]):
                continue
            rows.append({"company_id": company, **row, "fingerprint": fingerprint(row, chain[-1:])})
        self.store.add("quarters", rows)

    def uses_close(self, measure: str) -> bool:
        tree = self.registry.measures[measure].tree
        return registry.calls(tree, "close") or any(self.uses_close(name) for name in registry.names_in(tree) if name in self.registry.measures)


def left_out(late: int) -> str:
    return f"Reports left out because their filing date is still to come: {late}." if late else ""


def contradiction(name: str) -> str:
    """The source's word for the line only in the form of a name: it comes from outside and is shown to the owner."""
    return f"{CONTRADICTION.removesuffix('.')} ({name})." if names_only([name]) else CONTRADICTION


def first_day(column: Column | None) -> dt.date | None:
    """Of the twelve months themselves, not of the fiscal year they are worked out from."""
    if column is None:
        return None
    return column.before + dt.timedelta(days=1) if column.to_date and column.before else column.start


def own_period(found: Sequence[Figure]) -> tuple[dt.date | None, dt.date]:
    """The period one report is about: the longest that ends last among its main flows; without any, among what it has."""
    within = [figure for figure in found if figure.end <= figure.document.filed]
    flows = [figure for figure in within if figure.start]
    chosen = [figure for figure in flows if figure.line in CORE] or flows or [figure for figure in within if figure.line != "shares_outstanding"] or within
    if not chosen:
        raise Refused("One of the reports holds only figures of days after it was filed.")
    end = max(figure.end for figure in chosen)
    return min((figure.start for figure in chosen if figure.start and figure.end == end), default=None), end


# ── the start ──────────────────────────────────────────────────────────────────────────────────────────────────────
def connect(url: str) -> Any:
    import psycopg

    return psycopg.connect(url, autocommit=True, connect_timeout=20)


def main(words: Sequence[str] = ()) -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # type: ignore[union-attr]  # L-001
    logging.getLogger("psycopg").setLevel(logging.CRITICAL + 1)  # it writes the text of a failed rollback to stderr by itself
    try:
        if [*words] not in ([], [CHECK]):
            raise Stop(NO_SUCH_MODE)
        hand = [] if words else by_hand(os.environ.get(EVENT))
        reader = sec.Reader(sec.contact_line(), also=(peers.REPORT, peers.FLOAT))  # the annual reports, for the competitors they name; the public floats, for the better choice of peers
        url = os.environ.get("INGEST_DATABASE_URL", "").strip()
        if not url:
            raise Stop("INGEST_DATABASE_URL is not set")
        found = registry.load()
        names = registry.mapping(found.lines)
        with connect(url) as conn:
            store = Store(conn)
            one = Job(store, reader, found, names)
            if words:
                return one.daily()
            code = one.run(os.environ.get("COMPANIES_REFRESH") == "true", hand)
            fault = listings.refresh(store, reader, one.listed)  # last: a refusal here takes nothing from the companies
            fault = listings.records(store, reader) or fault
            if fault:
                print(f"companies: a fault of this code or of the database (the list for the search, {fault}): 1")
            unpeered = peers.refresh(store, reader, dt.datetime.now(dt.UTC).date())  # after the list: a peer is one of its companies
            if unpeered:
                print(f"companies: a fault of this code or of the database (the peers, {unpeered}): 1")
            return 1 if fault or unpeered else code
    except (sec.NoContact, Stop) as exc:
        print(f"companies: stopped, nothing was read: {exc}")
    except Exception as exc:  # noqa: BLE001 — its text could hold the database's address, and the log is public
        print(f"companies: stopped by a fault of this code or of the database ({type(exc).__name__})")
    return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
