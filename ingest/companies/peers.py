"""Peers proposed for every company on the site, from all companies that report to the SEC (SPEC-0026 REQ-2613; D-761 point 3): by code, no
model. The order of evidence: a competitor the company names itself, with the quote; the same industry code; a similar size. Each peer has one
short reason, and a weak match is marked weak, never hidden.

What is known of the others stands in companies.filers, one row whenever something changed:
  the size      the revenue of a year, from the SEC's "frames" service: one question gives a figure for every company, six questions a run;
  the industry  the code of the SEC's record, one question a company. No file read here gives the codes of all at once, so only companies of
                a similar size are asked, the nearest first, until each company on the site has enough good peers, at most MOST_CODES a day.
  the names     the competitors a company on the site names in its newest annual report (ingest/companies/competitors.py), looked for once a report.
                Few name anybody: of the ten looked at on 2026-12-31 Boeing, Meta and Nvidia did.

A bank stands only beside banks, and one whose industry is not known is never proposed. The owner's own choices are rows the job does not read:
the site lays them over the proposal, so no run can bring back what he removed (web/lib/companies/peer-set.ts).

The form of a frame was seen in run 52882865846 (2026-12-31: 2,280, 2,734 and 668 companies). A frame that is odd is not used, what is stored
stays, and a run in which no frame can be used ends as a fault. The log is public: counts and fixed words only.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from decimal import Decimal
from typing import Any

from ingest.companies import competitors, listings, sec
from ingest.companies.industries import financial_kind
from ingest.companies.prove import newest_annual
from ingest.companies.store import Store

# the report itself, one file of its folder, as the company's record names it: given to the job's reader and the proof's, no other may ask it
REPORT = re.compile(r"https://www\.sec\.gov/Archives/edgar/data/[1-9][0-9]{0,9}/[0-9]{18}/[A-Za-z0-9][A-Za-z0-9_-]{0,79}\.htm")
REVENUE = ("Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax")
FEWEST_IN_FRAME = 100  # companies; a frame of a whole year holds thousands
MOST_REVENUE = Decimal("1.5e12")  # dollars a year; above it somebody filed in the wrong unit
MOST_FLOAT = Decimal("2e13")  # dollars of a public float; the largest of 2026 are near 4e12
# the public float of a quarter's day, for this job's reader and the proof's: no other may ask it
FLOAT = re.compile(r"https://data\.sec\.gov/api/xbrl/frames/dei/EntityPublicFloat/USD/CY20[0-9]{2}Q[1-4]I\.json")
NEAR = 25  # times as large or as small: still a similar size. The largest companies have few of their own size
SIZE_ONLY = 3  # times, when nothing but the size speaks for it
ENOUGH = 8  # good peers of a company after which no more industries are asked for it: six to show and two in place of removed ones
KEPT = 12  # peers stored for a company: the site shows six of them, and the next one when the owner removes one
MOST_CODES = 1_500  # industries asked in a day: fifteen minutes at the reader's pace. About 1,300 companies are near one of the ten in size: one run asks them all
BATCH = 40  # industries asked between two looks at who still needs peers; each batch is stored at once

NAMED, SAME, NEXT, FAR, BROAD, SIZE = "named", "same code", "related code", "same code, other size", "broad code", "size"
EVIDENCE = (NAMED, SAME, NEXT, FAR, BROAD, SIZE)  # the order in which they are proposed
WEAK = (FAR, BROAD, SIZE)


@dataclass(frozen=True)
class Named:
    """A competitor the company names itself (competitors.py): the quote stands in the report word for word."""

    cik: str
    quote: str
    link: str
    places: tuple[int, ...] = ()  # the passages of the report that name it (competitors.Found.places); the job does not store them yet


@dataclass(frozen=True)
class Filer:
    """What is known of a company of the SEC's list; `cik` as the tables write it."""

    cik: str
    name: str
    ticker: str
    revenue: Decimal | None = None
    revenue_end: dt.date | None = None
    industry_code: str | None = None
    industry: str | None = None  # the SEC's words for the code
    code_read_on: dt.date | None = None  # the day its record was asked, whatever it said
    report: str | None = None  # of a company on the site: its annual report that was looked through for names
    finder: int = 0  # the version of the rules that did it
    named: tuple[Named, ...] = ()

    @property
    def group(self) -> str | None:
        """What it may stand beside: companies with this word only."""
        return (financial_kind(self.industry_code) or "ordinary") if self.industry_code else None


@dataclass(frozen=True)
class Peer:
    cik: str
    ticker: str
    name: str
    evidence: str
    reason: str
    quote: str | None = None
    link: str | None = None

    @property
    def weak(self) -> bool:
        return self.evidence in WEAK


# ── the proposal ───────────────────────────────────────────────────────────────────────────────────────────────────
def times(one: Decimal | None, other: Decimal | None) -> Decimal | None:
    """How many times as large the larger of the two is; None when it cannot be said."""
    return max(one, other) / min(one, other) if one and other and one > 0 and other > 0 else None


def evidence(own: Filer, other: Filer) -> str | None:
    """What code and size say for this pair; None: nothing does, or it must not stand beside it."""
    if other.cik == own.cik or own.group is None or other.group != own.group:
        return None
    mine, its, apart = (own.industry_code or "").zfill(4), (other.industry_code or "").zfill(4), times(own.revenue, other.revenue)
    near = apart is not None and apart <= NEAR
    if mine == its:
        return SAME if near else FAR
    if not near or apart is None:
        return None
    return NEXT if mine[:3] == its[:3] else BROAD if mine[:2] == its[:2] else SIZE if apart <= SIZE_ONLY else None


def amount(value: Decimal) -> str:
    for size, word in ((Decimal(10**9), "bn"), (Decimal(10**6), "m")):
        if value >= size:
            many = value / size
            return f"${many:,.0f}{word}" if many >= 100 else f"${many:.1f}{word}"
    return "under $1m"


def reason(own: Filer, other: Filer, found: str) -> str:
    size = f"revenue {amount(other.revenue)}{f' in the year to {other.revenue_end:%b %Y}' if other.revenue_end else ''}" if other.revenue and other.revenue > 0 else "its revenue is not known"
    industry = other.industry or f"code {other.industry_code}"
    if found == NAMED:
        return "The company names it as a competitor in its annual report."
    if found == SAME:
        return f"The same industry at the SEC: {industry}; {size}."
    if found == NEXT:
        return f"A neighbouring industry at the SEC: {industry}; {size}."
    if found == FAR:
        if times(own.revenue, other.revenue) is None:
            return f"The same industry at the SEC: {industry}; {size}, so the sizes cannot be compared."
        return f"The same industry at the SEC: {industry}; but far {'larger' if (other.revenue or 0) > (own.revenue or 0) else 'smaller'}: {size}."
    if found == BROAD:
        return f"Only the wide industry group is the same: {industry}; {size}."
    return f"Only the size is similar: {size}; its industry is {industry}."


def propose(own: Filer, others: Iterable[Filer], named: Sequence[Named] = ()) -> list[Peer]:
    """At most KEPT peers, the best evidence first and then the nearest in size; each company once."""
    known = {other.cik: other for other in others if other.ticker}
    found = []
    for one in named:  # in the order the report gives them
        other = known.pop(one.cik, None)
        if other and other.cik != own.cik and other.group is not None and other.group == own.group:
            found.append(Peer(other.cik, other.ticker, other.name, NAMED, reason(own, other, NAMED), one.quote, one.link))
    ranked = []
    for other in known.values():
        if (what := evidence(own, other)) is not None:
            apart = times(own.revenue, other.revenue)
            # without a size of its own the largest stand first: they are the ones a reader knows
            ranked.append(((EVIDENCE.index(what), apart if apart is not None else Decimal("Infinity"), -(other.revenue or 0), other.ticker), what, other))
    found += [Peer(other.cik, other.ticker, other.name, what, reason(own, other, what)) for _, what, other in sorted(ranked, key=lambda row: row[0])]
    return found[:KEPT]


# ── what is known of the others ────────────────────────────────────────────────────────────────────────────────────
def float_frame(year: int, quarter: int) -> str:
    """The public float every company states for one day of a quarter (peer_score.py). FROM MEMORY: the form of the address; the proof shows it."""
    return f"https://data.sec.gov/api/xbrl/frames/dei/EntityPublicFloat/USD/CY{year}Q{quarter}I.json"


def of_frame(answer: Any, *, most: Decimal = MOST_REVENUE, signed: bool = False) -> dict[str, tuple[Decimal, dt.date]]:
    """The SEC's number → (amount, last day); nothing when the answer has another shape or is too short to be a year of everybody. `signed`:
    a loss is an amount too (an income); `most`: the largest amount believed."""
    rows = answer.get("data") if isinstance(answer, dict) else None
    found: dict[str, tuple[Decimal, dt.date]] = {}
    for row in rows if isinstance(rows, list) else ():
        if not isinstance(row, dict) or type(row.get("cik")) is not int or type(row.get("val")) not in (int, Decimal) or not isinstance(row.get("end"), str):
            continue
        value = Decimal(row["val"])
        if not 0 < row["cik"] < 10**10 or not (-most if signed else 0) < value <= most or value == 0 or not re.fullmatch(r"20[0-9]{2}-[0-9]{2}-[0-9]{2}", row["end"]):
            continue
        try:
            found[str(row["cik"])] = (value, dt.date.fromisoformat(row["end"]))
        except ValueError:
            continue
    return found if len(found) >= FEWEST_IN_FRAME else {}


UNIT_SLIP = 100  # times: two names of one year's revenue that far apart are a slip of the unit, and neither is believed


def largest(frames: Iterable[dict[str, tuple[Decimal, dt.date]]]) -> dict[str, tuple[Decimal, dt.date]]:
    """Each company's revenue of one year, the largest of the names it may stand under: a part of the revenue is never larger than the
    whole. A company whose figures lie UNIT_SLIP times apart or more is left out: in run 52960103375 one of $104m stood under another name
    as $104bn, and became the nearest in size to a company a thousand times as large."""
    found: dict[str, tuple[Decimal, dt.date]] = {}
    doubted: set[str] = set()
    for frame in frames:
        for cik, one in frame.items():
            there = found.get(cik, one)
            if max(there[0], one[0]) >= UNIT_SLIP * min(there[0], one[0]):
                doubted.add(cik)
            found[cik] = max(there, one)
    return {cik: one for cik, one in found.items() if cik not in doubted}


def sizes(reader: sec.Reader, today: dt.date) -> dict[str, tuple[Decimal, dt.date]]:
    """Each company's revenue of the newest calendar year that has one (largest). A year not all have reported yet, or one whose figures
    are not believed, gives way, company by company, to the one before."""
    found: dict[str, tuple[Decimal, dt.date]] = {}
    for year in (today.year - 1, today.year - 2):
        frames = []
        for tag in REVENUE:
            try:
                frames.append(of_frame(sec.parsed(reader.get(sec.frame(tag, year)))))
            except sec.NotRead:
                continue
        found = largest(frames) | found
    return found


def ticker_of(tickers: Iterable[str]) -> str:
    """One company's ordinary share, as far as the names tell: the shortest ticker, and one without a hyphen before one with it."""
    return min(tickers, key=lambda ticker: ("-" in ticker, len(ticker), ticker))


def listed(db: Store, stored: dict[str, Filer]) -> dict[str, Filer]:
    """Every company of the stored SEC list, with what is known of it."""
    tickers: dict[str, list[str]] = {}
    names: dict[str, str] = {}
    for ticker, cik, name, _ in db.listings(listings.SOURCE):
        tickers.setdefault(cik, []).append(ticker)
        names.setdefault(cik, name)
    return {cik: replace(stored.get(cik, Filer(cik, names[cik], "")), name=names[cik], ticker=ticker_of(its)) for cik, its in tickers.items()}


def missing(owns: Sequence[Filer], filers: dict[str, Filer]) -> list[str]:
    """Whose industry to ask next: of the companies as large as one on the site that still needs peers, the nearest to it first; before
    them the competitors a company names itself, whatever their size: without its industry none of them is proposed."""
    needy = [own for own in owns if own.revenue and sum(evidence(own, other) in (SAME, NEXT) for other in filers.values()) < ENOUGH]
    apart: dict[str, Decimal] = {}
    for other in filers.values():
        if other.code_read_on is None:
            near = [found for own in needy if own.cik != other.cik and (found := times(own.revenue, other.revenue)) is not None and found <= NEAR]
            if near:
                apart[other.cik] = min(near)
    apart |= {one.cik: Decimal(0) for own in owns for one in own.named if one.cik in filers and filers[one.cik].code_read_on is None}
    return sorted(apart, key=lambda cik: (apart[cik], cik))


class Peers:
    """One look at the peers of all companies on the site."""

    def __init__(self, db: Store, reader: sec.Reader, today: dt.date) -> None:
        self.db, self.reader, self.today = db, reader, today
        self.stored = {}
        for *known, report, names in db.filers():
            finder, found = json.loads(names or "[0, []]")
            self.stored[known[0]] = Filer(known[0], known[1], "", *known[2:], report, finder, tuple(Named(*one, report) for one in found))
        self.filers = listed(db, self.stored)
        self.sites = db.for_peers()  # (company, cik, name, ticker, industry code, revenue, its last day, folder of the newest annual report)
        self.is_blind = False  # no frame could be used

    def owns(self) -> list[tuple[uuid.UUID, Filer]]:
        """The companies on the site as their own reading knows them: their code always, their revenue where it is stored."""
        found = []
        for company, cik, name, ticker, code, revenue, end, _ in self.sites:
            known = self.filers.get(cik) or self.stored.get(cik) or Filer(cik, name, ticker or "")
            its = replace(known, industry_code=code or known.industry_code)
            if revenue and revenue > 0:
                its = replace(its, revenue=revenue, revenue_end=end)
            self.filers[cik] = replace(its, code_read_on=known.code_read_on or self.today) if cik in self.filers else its
            found.append((company, its))
        return found

    def keep(self, rows: Iterable[Filer]) -> int:
        """Stores what is new or changed."""
        new = [row for row in rows if self.stored.get(row.cik) != replace(row, ticker="")]
        self.db.add("filers", [{"cik": row.cik, "name": row.name, "revenue": row.revenue, "revenue_end": row.revenue_end, "industry_code": row.industry_code,
                                "industry": row.industry, "code_read_on": row.code_read_on, "report": row.report,
                                "names": json.dumps([row.finder, [[one.cik, one.quote] for one in row.named]], ensure_ascii=False) if row.report else None} for row in new])
        self.stored |= {row.cik: replace(row, ticker="") for row in new}
        self.filers |= {row.cik: row for row in new}
        return len(new)

    def measure(self) -> int:
        found = sizes(self.reader, self.today)
        self.is_blind = not found
        with self.db.transaction():
            return self.keep(replace(row, revenue=found[cik][0], revenue_end=found[cik][1]) for cik, row in list(self.filers.items()) if cik in found)

    def names(self) -> int:
        """Looks through each annual report that is new for the competitors it names; one that names nobody is remembered too. How many were read."""
        everyone = [(row.cik, row.name) for row in self.filers.values()]
        read = 0
        for _, cik, name, _, _, _, _, folder in self.sites:
            is_listed = cik in self.filers
            known = self.stored.get(cik) or Filer(cik, name, "")
            if not folder or (known.report or "").startswith(folder) and known.finder == competitors.VERSION:
                continue
            try:
                address = sec.report_file(int(cik), *newest_annual(sec.parsed(self.reader.get(sec.submissions(int(cik))))))
            except sec.NotRead:
                continue
            if not address.startswith(folder) or not REPORT.fullmatch(address):
                continue  # the record has a newer report than the figures: it is looked through when they are here
            try:
                found = competitors.find(sec.text_of(self.reader.get(address)), cik, everyone)
            except sec.NotRead:
                found = []  # a report nobody can read as text is not asked for again
            read += 1
            with self.db.transaction():
                self.keep([replace(known, ticker=self.filers[cik].ticker if is_listed else "", report=address, finder=competitors.VERSION, named=tuple(Named(one.cik, one.quote, address) for one in found))])
            if not is_listed:
                self.filers.pop(cik)  # it is on the site and no longer in the SEC's list: nobody's peer
        return read

    def industries(self) -> int:
        """Asks the SEC for the industries still needed, a batch at a time, within the day's number. What was asked is kept when the SEC refuses."""
        left = MOST_CODES - sum(row.code_read_on == self.today for row in self.stored.values())
        asked = 0
        owns = [own for _, own in self.owns()]
        while left > 0 and (wanted := missing(owns, self.filers)[:min(BATCH, left)]):
            rows: list[Filer] = []
            try:
                for cik in wanted:
                    rows.append(self.industry(self.filers[cik]))
            finally:
                with self.db.transaction():
                    self.keep(rows)
                asked += len(rows)
            left -= len(rows)
        return asked

    def industry(self, one: Filer) -> Filer:
        try:
            answer = sec.parsed(self.reader.get(sec.submissions(int(one.cik))))
            record = sec.record_of(answer) if sec.is_about(answer, int(one.cik)) else None
        except sec.NotRead:
            record = None  # its record says nothing we can use; it is not asked again
        return replace(one, industry_code=(record.industry_code or None) if record else None, industry=(record.industry or None) if record else None, code_read_on=self.today)

    def write(self) -> tuple[int, int, int]:
        """(companies, those with at least four good peers, those whose proposal is new). A set is stored only when it says something new; a
        company for which nothing is found keeps the set it has."""
        good = new = 0
        owns = self.owns()
        words = {row.industry_code: row.industry for row in self.filers.values() if row.industry}  # one on the site has its code from its reading, without them
        others = [replace(row, industry=row.industry or words.get(row.industry_code)) for row in self.filers.values()]
        for company, own in owns:
            found = propose(own, others, own.named)
            good += sum(not peer.weak for peer in found) >= 4
            rows = [{"company_id": company, "place": place, "peer_cik": peer.cik, "ticker": peer.ticker, "name": peer.name, "evidence": peer.evidence, "weak": peer.weak,
                     "reason": peer.reason, "quote": peer.quote, "link": peer.link} for place, peer in enumerate(found, 1)]
            if rows and [tuple(row.values())[1:] for row in rows] != self.db.proposed(company):
                self.db.add("peer_proposals", rows)
                new += 1
        return len(owns), good, new


def refresh(db: Store, reader: sec.Reader, today: dt.date) -> str | None:
    """Brings the proposals up to date and gives back the kind of a fault of ours, or None. A refusal of the SEC is no fault: the proposals are
    then made from what is stored."""
    try:
        one = Peers(db, reader, today)
        if not one.sites or not one.filers:
            return None
        try:
            print(f"companies: peers, sizes new or changed: {one.measure()}")
            print(f"companies: peers, annual reports looked through for names: {one.names()}")
            print(f"companies: peers, industries asked: {one.industries()}")
        except sec.Stopped as exc:
            print(f"companies: peers, the SEC was asked nothing more: {exc}")
        count, good, new = one.write()
        print(f"companies: peers for {count} companies, {good} with four good ones or more, {new} proposals new or changed")
    except Exception as exc:  # noqa: BLE001 — its text could hold anything, and the log is public
        return type(exc).__name__
    return "NoFrame" if one.is_blind else None
