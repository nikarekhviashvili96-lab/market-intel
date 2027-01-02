"""The newest annual report of a company from another country (SPEC-0028 REQ-2833, REQ-2863, REQ-2864; PLAN-0019 T2a): a 20-F or a 40-F.

Its own data file and its text are read for three things: what one security of the ticker stands for and how many shares there are (depositary.py), the
country on its cover, and the figures of its year where the SEC's collected figures carry only the cover. Nothing here asks for anything by itself: the job
gives two functions that do. The report's amounts go through the same rules and checks as the collected ones.
"""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Callable, Collection
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from ingest.companies import depositary, filed, sec
from ingest.companies.figures import COVER, FOREIGN_FORMS, Document, Figure, Figures
from ingest.companies.measures import NO_PRICE, NOT_REPORTED, PriceOf

_NUMBER = re.compile(r"[0-9]{10}-[0-9]{2}-[0-9]{6}")
_MAIN = re.compile(r"[a-z0-9][a-z0-9_-]{0,59}\.htm")
COVER_ONLY = "the SEC's collected figures carry only its cover"
NO_FILE = "the report names no data file"
NO_YEAR = "its data file holds no figures of the whole year for the company"
NO_RATE = "no exchange rate of {currency} to the US dollar is stored for {day}"
SHOWN_BY = ("ifrs-full", "us-gaap")


@dataclass(frozen=True)
class Newest:
    number: str
    form: str
    filed: dt.date
    end: dt.date | None  # the last day of its year, as the record says
    document: str | None


def newest(about: Any) -> Newest | None:
    """The newest annual report the company's record lists, an amendment too only when it is the report with a data file (most correct one page)."""
    try:
        recent = about["filings"]["recent"]
        marks = recent.get("isXBRL") or [1] * len(recent["form"])
        ends = recent.get("reportDate") or [None] * len(recent["form"])
        documents = recent.get("primaryDocument") or [None] * len(recent["form"])
        rows = [row for row in zip(recent["form"], recent["filingDate"], recent["accessionNumber"], ends, documents, marks, strict=True)
                if row[0] in FOREIGN_FORMS and (not row[0].endswith("/A") or row[5] == 1)]
        found = [Newest(number, form, dt.date.fromisoformat(day), _day(end), document if isinstance(document, str) and _MAIN.fullmatch(document) else None)
                 for form, day, number, end, document, _ in rows if isinstance(number, str) and _NUMBER.fullmatch(number)]
    except (KeyError, TypeError, AttributeError, ValueError):
        return None  # the page then says that the company is not covered
    return max(found, key=lambda one: (one.filed, one.number), default=None)


@dataclass(frozen=True)
class Report:
    of: Newest
    ticker: str
    security: depositary.Security
    count: depositary.Count
    country_code: str | None
    document: Document
    why: str  # why its figures could not be read; empty when they were
    year_end: dt.date | None

    @property
    def end_month(self) -> int:
        return (self.year_end - dt.timedelta(days=7)).month if self.year_end else 12

    def row(self) -> dict[str, Any]:
        """The row of companies.foreign_reports, without the company."""
        one, count = self.security, self.count
        return {"report_id": self.of.number, "report_form": self.of.form, "report_filed": self.of.filed,
                "report_end": self.year_end if self.year_end and self.year_end <= self.of.filed else None,
                "figures_read": not self.why, "figures_why": self.why[:1000] or None, "ticker": self.ticker[:20], "depositary": one.depositary,
                "shares_in_one": one.shares, "shares_read": one.read if one.shares is None else one.shares, "line": one.line[:1000], "quote": one.quote or None, "place": one.place or None,
                "shares": count.value if count.day else None, "shares_day": count.day, "shares_place": count.place or None,
                "shares_notes": [*count.notes, *([f"{count.why}"] if count.why else [])]}

    def with_count(self, found: Figures) -> Figures:
        """The company's figures with the one count of its shares that is used. A report whose year could not be read gets none: it is read again once it
        can be, and a report that is stored is not read twice."""
        if self.why or self.count.value is None or self.count.day is None:
            return found
        note = "; ".join((f"ordinary shares as of {self.count.day}", *self.count.notes))
        document = next((figure.document for figure in found.all if figure.document.id == self.document.id), self.document)
        return Figures([*found.all, Figure(COVER, self.count.value, self.count.day, document, self.count.place, note=note)], found.gaps)

    def price_of(self, currency: str, rate: tuple[Decimal, dt.date] | None, day: dt.date | None) -> PriceOf:
        """What the stored close is a price of. Without the ratio, the count or the rate nothing is made with the price."""
        one = self.security
        why, reason = "", NOT_REPORTED
        if one.shares is None:
            why = one.why
        elif self.count.value is None:
            why = self.count.why
        elif rate is None and day is not None:
            why, reason = NO_RATE.format(currency=currency, day=day), NO_PRICE
        return PriceOf(one.shares, currency, rate[0] if rate else None, rate[1] if rate and currency != "USD" else None, bool(one.depositary), why, reason)


def read(of: Newest, facts: Any, cik: int, name: str, ticker: str, before: Decimal | None, tags: Collection[str], data: Callable[[], bytes],
         page: Callable[[], bytes]) -> tuple[Report, Any]:
    """The report, and the collected figures with its own where they lack them. `before`: the ordinary shares in one depositary share that the annual report
    read before it says, also where that was not accepted. What cannot be read is said; only sec.Stopped goes on up."""
    own, text, why = filed.Filed({}, {}), None, ""
    try:
        own = filed.read(data(), cik, tags)
    except sec.NotRead as exc:
        why = NO_FILE if isinstance(exc, sec.NotThere) else str(exc)
    if of.document:
        try:
            text = depositary.read_text(page(), name)
        except sec.NotRead:
            pass  # the ratio then says that the text was not read
    end = _day(own.word("DocumentPeriodEndDate")) or of.end
    if not _year(facts, end, of.number):  # the service has its cover alone, or a part
        facts = _with(facts, filed.as_facts(own, of.number, of.form, of.filed))
    missing = "" if _year(facts, end) else f"{COVER_ONLY}, and {why or NO_YEAR}"
    security = depositary.across(depositary.security_of(own, text, ticker), before, text.changes if text else (), of.filed)
    count = depositary.count_of(own, text, _beside(facts))
    document = Document(of.number, "annual", of.filed, f"https://www.sec.gov/Archives/edgar/data/{cik}/{of.number.replace('-', '')}/", of.form.endswith("/A"), form=of.form)
    return Report(of, ticker, security, count, own.word("EntityIncorporationStateCountryCode"), document, missing, end), facts


def _year(facts: Any, end: dt.date | None, number: str | None = None) -> bool:
    """Whether a flow over the whole year to this day stands in them, whatever the form (Canadian National's stand in a 6-K), or in one report."""
    for space in SHOWN_BY:
        for about in facts["facts"].get(space, {}).values():
            for rows in about["units"].values():
                for row in rows:
                    if number and row.get("accn") != number:
                        continue
                    last, start = _day(row.get("end")), _day(row.get("start"))
                    if last and start and last == end and 350 <= (last - start).days + 1 <= 380:
                        return True
    return False


def _with(facts: Any, more: dict[str, Any]) -> dict[str, Any]:
    joined: dict[str, Any] = {space: {tag: {"units": dict(about["units"])} for tag, about in tags.items()} for space, tags in facts["facts"].items()}
    for space, tags in more["facts"].items():
        for tag, about in tags.items():
            units = joined.setdefault(space, {}).setdefault(tag, {"units": {}})["units"]
            for unit, rows in about["units"].items():
                units[unit] = [*units.get(unit, ()), *rows]
    return {**facts, "facts": joined}


def _beside(facts: Any) -> dict[str, dict[dt.date, Decimal]]:
    """The whole company's counts of shares in the collected figures: where the statements stand in another filing than the cover."""
    found: dict[str, dict[dt.date, Decimal]] = {}
    for tag in filed.COUNTS:
        space, _, name = tag.partition(":")
        rows = facts["facts"].get(space, {}).get(name, {"units": {}})["units"].get("shares", ())
        for row in sorted((row for row in rows if "start" not in row and _day(row.get("end"))), key=lambda row: str(row.get("filed"))):
            if isinstance(row.get("val"), int | Decimal):
                found.setdefault(tag, {})[dt.date.fromisoformat(row["end"])] = Decimal(row["val"])
    return found


def _day(text: Any) -> dt.date | None:
    try:
        return dt.date.fromisoformat(text)
    except (TypeError, ValueError):
        return None


