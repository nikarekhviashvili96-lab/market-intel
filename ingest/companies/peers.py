"""Peers proposed for every company on the site, from all companies that report to the SEC (SPEC-0026 REQ-2613; D-761 point 3): by code, no
model. The order of evidence: a competitor the company names itself, with the quote; the same industry code; a similar size. Each peer has one
short reason, and a weak match is marked weak, never hidden.

What is known of the others stands in companies.filers, one row whenever something changed:
  the size      the revenue of a year, from the SEC's "frames" service: one question gives a figure for every company, six questions a run;
  the industry  the code of the SEC's record, one question a company. No file read here gives the codes of all at once, so only companies of
                a similar size are asked, the nearest first, until each company on the site has enough good peers, at most MOST_CODES a day.
  the names     the competitors a company on the site names in its newest annual report (ingest/companies/competitors.py), looked for once a report.
                Few name anybody: of the ten looked at on 2026-12-31 Boeing, Meta and Nvidia did.

The better choice (ingest/companies/peer_score.py; D-769 point 4) takes over company by company, and only where migration 20261231000900 is
applied; without it one line says so and everything is as before. What it needs more:
  the facts     public float, margin and growth of every company, from twelve more frames a run: of the last calendar year and of the one
                before, for in January the frames of the year just ended are nearly empty; the newer year wins, company by company;
  the reading   the newest annual report of other companies, each once in YEAR days: the words of its description of the business with their
                counts (never the text; all of them, up to MOST_WORDS: see `bag`) and the competitors it names with their passages. First the companies on the site
                and those they name, then the candidates of each company on the site in turn (the same wide industry group, the nearest code
                and then the nearest size first), then the largest. At most MOST_READS reports a run and READ_SECONDS seconds, whichever
                comes first; what is read is stored report by report, and the next run goes on. Two questions a report at the reader's pace
                and some megabytes of text each: run 52960103375 read 50 in about 200 seconds. A report is remembered as tried BEFORE it is asked and parsed, so that
                one that ends the run is not the first of the next; one that cannot be read, or whose reading ends in any fault, is asked
                again after RETRY_DAYS days, and the reading goes on with the next.
  the turn      a company gets the new rule's list when ENOUGH_READ of its candidates (or all there are) and its own report were tried and the
                new list has a whole set (GOOD_SET) of proposals that are not weak, or as many as the older rule's; else the older rule's
                list stays, row for row as before. More is not asked: the older rule calls every company of the same code good, and that
                was its fault. A fault of the new part leaves the list a company has (the new rule's as it is stored, or else the older
                rule's), and is told at the end of the run. A company that has the
                new rule's list (its stored rows carry a score) is not asked again whether enough is read, and leaves the new rule only
                when its list has more than STAYS good proposals fewer than the turn asks in two runs in a row on different days: the
                first such run stores the new rule's list as it is, the weak ones marked weak, and that stored list with its day is the
                memory of it (lasting). A run that ends in a fault of the new rule in between is no run of the two and breaks no row.
  a failure     the SEC's refusal or silence is no attempt: the report it ended at is asked in the next run. A NEW annual report of a company
                on the site that cannot be had or read leaves the names of the older one, with the older report's link, and is asked again
                after RETRY_DAYS (names); a report in which no description is found, where an older one had it, leaves the older words and
                names and is asked again after RETRY_DAYS too (report_of). Both are counted in the run's lines.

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
from collections import Counter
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
INCOME = ("OperatingIncomeLoss", "NetIncomeLoss")  # the first a company states is its margin
MOST_READS = 90  # annual reports of other companies read in a run
READ_SECONDS = 240.0  # of a run for them: the job has thirty minutes and took seven before this; the last report begun may take one more
YEAR = 365  # days after which a company's newest annual report is read again
RETRY_DAYS = 7  # days after which a report that could not be read is asked again
ENOUGH_READ = 25  # candidates of a company whose reports were tried before the new rule may take over; fewer when it has fewer
GOOD_SET = 4  # proposals that are not weak: a set to compare with
STAYS = 1  # good proposals fewer than the turn asks with which a company that has the new rule's list keeps it: one at the border changes no rule
MOST_WORDS = 2000  # words kept of one description with their counts: all it has, as a rule (the ten of run 52967965137 had 485 to 1,287)
WORDS_LETTERS = 30_000  # of them as the table takes them (the longest of those ten: 19,124)
MOST_NAMED = 60  # competitors kept of one report, the most named first
NAMES_LETTERS = 90_000  # of them as the table takes them: its check stops at 100,000
LEAST = Decimal(1)  # dollar: a smaller amount in a frame is no figure of a company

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
    public_float: Decimal | None = None  # what follows is of the better choice (peer_score.py) and empty without its migration
    margin: Decimal | None = None
    growth: Decimal | None = None
    words: dict[str, int] | None = None  # of its description of the business: word → how often; empty: read, and none found; None: not read
    read_on: dt.date | None = None  # the day its annual report last gave the words and the names
    tried_on: dt.date | None = None  # the day that was last tried, whatever came: set before the report is asked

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
        if not 0 < row["cik"] < 10**10 or not (-most if signed else 0) < value <= most or abs(value) < LEAST or not re.fullmatch(r"20[0-9]{2}-[0-9]{2}-[0-9]{2}", row["end"]):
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


def revenues(reader: sec.Reader, today: dt.date) -> list[dict[str, tuple[Decimal, dt.date]]]:
    """Each company's revenue (largest) of the last calendar year, of the one before and of the one before that: in January hardly anybody
    has reported the year just ended, and the growth of the year before it needs a third."""
    found = []
    for year in (today.year - 1, today.year - 2, today.year - 3):
        frames = []
        for tag in REVENUE:
            try:
                frames.append(of_frame(sec.parsed(reader.get(sec.frame(tag, year)))))
            except sec.NotRead:
                continue
        found.append(largest(frames))
    return found


def sizes(reader: sec.Reader, today: dt.date) -> dict[str, tuple[Decimal, dt.date]]:
    """Each company's revenue of the newest calendar year that has one (largest). A year not all have reported yet, or one whose figures
    are not believed, gives way, company by company, to the one before."""
    return newest(revenues(reader, today))


def newest(years: Sequence[dict[str, tuple[Decimal, dt.date]]]) -> dict[str, tuple[Decimal, dt.date]]:
    """Of several years, the newest first, each company's newest figure."""
    found: dict[str, tuple[Decimal, dt.date]] = {}
    for year in reversed(years):
        found |= year
    return found


def share(one: Decimal | None, of: Decimal | None) -> Decimal | None:
    """`one` by `of` in ten-thousandths; None when either is missing or the result is no number that can be written so."""
    try:
        return (one / of).quantize(Decimal("0.0001")) if one is not None and of else None
    except ArithmeticError:
        return None


def fitting(found: Sequence[Named]) -> tuple[Named, ...]:
    """The competitors of one report that are kept: the first MOST_NAMED, and fewer when their quotes are longer than the table takes."""
    kept = list(found[:MOST_NAMED])
    while kept and len(json.dumps([[one.cik, one.quote, list(one.places)] for one in kept], ensure_ascii=False)) > NAMES_LETTERS:
        kept.pop()
    return tuple(kept)


def bag(counts: Counter[str]) -> dict[str, int]:
    """The words of a description with their counts: all of them, and of one longer than MOST_WORDS or than the table takes the most used.
    The likeness weighs a word by its rarity among all descriptions read, which is not known when one is read, and the rare words are the
    ones used once or twice: run 52967965137 kept the 150 most used only, and trades that have nothing in common became "the same
    business" by words of every report. Measured on its ten reports: of the 40 words that weigh, 6 stayed the same with 150 kept, 22 with
    600, 36 with 1,000, and all with the whole."""
    kept = dict(sorted(counts.items(), key=lambda one: (-one[1], one[0]))[:MOST_WORDS])
    while len(json.dumps(kept)) > WORDS_LETTERS:
        kept.popitem()
    return kept


def nearness(own: Filer, other: Filer) -> tuple[int, Decimal, int]:
    """How far a company's trade and size are from another's: the code first (0 the same … 3 another wide group), then the revenue."""
    a, b = (own.industry_code or "").zfill(4), (other.industry_code or "").zfill(4)
    apart = times(own.revenue, other.revenue)
    return (0 if a == b else 1 if a[:3] == b[:3] else 2 if a[:2] == b[:2] else 3, apart if apart is not None else Decimal("Infinity"), int(other.cik))


def candidates(own: Filer, filers: Iterable[Filer]) -> list[str]:
    """The companies whose reports the new rule wants read for `own`: those of its wide industry group that may stand beside it, the nearest first."""
    ranked = sorted((far, other.cik) for other in filers if other.cik != own.cik and other.ticker and own.group is not None and other.group == own.group
                    and (far := nearness(own, other))[0] <= 2)
    return [cik for _, cik in ranked]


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


def takes_over(new: int, old: int, has_it: bool = False) -> bool:
    """Whether a list with `new` proposals that are not weak replaces the older rule's with `old` of them. `has_it`: the company's stored
    list is the new rule's already; it then leaves only by more than STAYS, so that one proposal whose likeness lies at the border, good one
    night and weak the next, does not change the rule night by night. The way in always needs the whole."""
    return new + (STAYS if has_it else 0) >= min(GOOD_SET, old)


def lasting(stored_good: int, stored_on: dt.date | None, old: int, today: dt.date) -> bool:
    """Whether a company that has the new rule's list, and whose list of this run has too few good proposals to stay (takes_over), fell
    short in the run before too: the list stored for it has too few as well, and was stored on an earlier day. Only then it goes back
    to the older rule's list. So two proposals at the border at once, good one run and weak the next, do not send the company from one
    rule to the other run by run, and a real loss costs one run more. A second run on the same day says nothing new, and neither does a
    list whose day is not known. The stored list is held against the older rule's list of THIS run: how many good ones that had on the
    day it was stored is kept nowhere; it changes only when a company comes to the SEC's list or its code changes."""
    return stored_on is not None and stored_on < today and not takes_over(stored_good, old, True)


class Peers:
    """One look at the peers of all companies on the site."""

    def __init__(self, db: Store, reader: sec.Reader, today: dt.date) -> None:
        self.db, self.reader, self.today = db, reader, today
        self.scored = db.has_peer_score()  # the tables take the better choice (migration 20261231000900)
        self.rules: Counter[str] = Counter()  # how many companies have which rule, and why (write)
        self.new_fault: str | None = None  # the kind of a fault of the new part; the older lists are written all the same
        self.years: list[dict[str, tuple[Decimal, dt.date]]] = [{}, {}, {}]  # the revenues of the last three calendar years, the newest first (measure)
        more = {row[0]: row[1:] for row in db.filer_facts()} if self.scored else {}
        self.stored = {}
        for *known, report, names in db.filers():
            finder, found = json.loads(names or "[0, []]")
            floated, margin, growth, words, read_on, tried_on = more.get(known[0], (None, None, None, None, None, None))
            self.stored[known[0]] = Filer(known[0], known[1], "", *known[2:], report, finder, tuple(Named(one[0], one[1], report, tuple(one[2]) if len(one) > 2 else ()) for one in found),
                                          floated, margin, growth, json.loads(words) if words is not None else None, read_on, tried_on)
        self.filers = listed(db, self.stored)
        self.sites = db.for_peers()  # (company, cik, name, ticker, industry code, revenue, its last day, folder of the newest annual report)
        self.is_blind = False  # no frame could be used
        self.unread = 0  # reports of companies on the site that could not be had or read in this run (names)
        self.counts = [0, 0, 0]  # of the reading of other companies' reports: read, tried without a text, ended by a fault of ours (reading)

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
                                "names": json.dumps([row.finder, [[one.cik, one.quote, *([list(one.places)] if self.scored and one.places else [])] for one in row.named]],
                                                    ensure_ascii=False) if row.report else None,
                                **({"public_float": row.public_float, "margin": row.margin, "growth": row.growth, "read_on": row.read_on, "tried_on": row.tried_on,
                                    "words": json.dumps(row.words, sort_keys=True) if row.words is not None else None} if self.scored else {})} for row in new])
        self.stored |= {row.cik: replace(row, ticker="") for row in new}
        self.filers |= {row.cik: row for row in new}
        return len(new)

    def measure(self) -> int:
        self.years = revenues(self.reader, self.today)
        found = newest(self.years)
        self.is_blind = not found
        with self.db.transaction():
            return self.keep(replace(row, revenue=found[cik][0], revenue_end=found[cik][1]) for cik, row in list(self.filers.items()) if cik in found)

    def names(self) -> int:
        """Looks through each annual report that is new for the competitors it names; one that names nobody is remembered too. How many were asked
        for; `unread` counts those of them that could not be had or read. The attempt is remembered before the report is cut, so one that ends
        the run is not met again in the next. With the tables of the better choice a report that fails changes nothing but the day of the
        attempt: the names of the older report stay, each with that report's link, and it is asked again after RETRY_DAYS; so does a report in
        which nothing is recognised, neither a name nor a description of the business, while one with a description that names nobody ends them. Without them
        (no column for that day) it is remembered as looked through, and names nobody, or whom an older look at the same report found."""
        everyone = [(row.cik, row.name) for row in self.filers.values()]
        read = self.unread = 0
        for _, cik, name, _, _, _, _, folder in self.sites:
            is_listed = cik in self.filers
            known = self.stored.get(cik) or Filer(cik, name, "")
            if not folder or (known.report or "").startswith(folder) and known.finder == competitors.VERSION:
                continue
            if self.scored and known.tried_on is not None and (self.today - known.tried_on).days < RETRY_DAYS:
                continue  # it was tried in the last days
            try:
                address = sec.report_file(int(cik), *newest_annual(sec.parsed(self.reader.get(sec.submissions(int(cik))))))
            except sec.NotRead:
                continue
            if not address.startswith(folder) or not REPORT.fullmatch(address):
                continue  # the record has a newer report than the figures: it is looked through when they are here
            try:
                body = self.reader.get(address)
            except sec.Stopped:
                raise
            except Exception:  # noqa: BLE001 — a report that cannot be had is not asked for again and costs no list
                body = None
            read += 1
            if self.scored:
                # the day of the attempt is remembered, and nothing else changes yet: the names of the older report stay, with that report's link
                tried = replace(known, ticker=self.filers[cik].ticker if is_listed else "", tried_on=self.today)
                with self.db.transaction():
                    self.keep([tried])
                try:
                    if body is None:
                        raise sec.NotRead("the report could not be had")
                    from ingest.companies import peer_score  # it rests on this module

                    paragraphs = competitors.text_paragraphs(sec.text_of(body))
                    found = competitors.find(paragraphs, cik, everyone)
                    if not found and known.named and known.report != address and not peer_score.business(paragraphs):
                        # neither a name nor a description: a form this code does not know, and its silence proves nothing
                        raise sec.NotRead("nothing is recognised in the report, and an older one named somebody")
                    with self.db.transaction():  # read: the day goes back to what it was, for the reading of its words (reading) has its own turn
                        self.keep([replace(tried, report=address, finder=competitors.VERSION, named=fitting([Named(one.cik, one.quote, address, one.places) for one in found]), tried_on=known.tried_on)])
                except Exception:  # noqa: BLE001 — it could hold anything; it is asked again after RETRY_DAYS, and the run's line counts it
                    self.unread += 1
            else:  # no column for the day of an attempt: the report is remembered as looked through, with no names when it fails
                looked = replace(known, ticker=self.filers[cik].ticker if is_listed else "", report=address, finder=competitors.VERSION, named=known.named if known.report == address else ())
                with self.db.transaction():
                    self.keep([looked])
                try:
                    found = competitors.find(sec.text_of(body), cik, everyone) if body is not None else []
                    with self.db.transaction():
                        self.keep([replace(looked, named=fitting([Named(one.cik, one.quote, address, ()) for one in found]))])
                except Exception:  # noqa: BLE001 — nor is one that is no text, or whose reading or storing ends in a fault: it could hold anything
                    self.unread += 1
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

    # ── the better choice (peer_score.py): only when the tables take it ──
    def more(self) -> int:
        """Public float, margin and growth of every company, from the frames; what a frame does not give stays as it is stored. How many changed."""
        year = self.today.year - 1
        incomes: list[dict[str, Decimal]] = [{}, {}]  # of the last year and of the one before, as self.years
        floats: dict[str, tuple[dt.date, Decimal]] = {}
        for back in (0, 1):
            for tag in reversed(INCOME):
                try:
                    incomes[back] |= {cik: one[0] for cik, one in of_frame(sec.parsed(self.reader.get(sec.frame(tag, year - back))), signed=True).items()}
                except sec.NotRead:
                    continue
            for quarter in (1, 2, 3, 4):
                try:
                    found = of_frame(sec.parsed(self.reader.get(float_frame(year - back, quarter))), most=MOST_FLOAT)
                except sec.NotRead:
                    continue
                for cik, (value, day) in found.items():
                    floats[cik] = max(floats.get(cik, (day, value)), (day, value))  # the newest day wins
        rows = []
        for cik in list(self.filers):
            row = self.plain(cik)
            at = next((back for back in (0, 1) if cik in self.years[back]), None)  # its newest year that has a revenue
            now, before = (self.years[at][cik], self.years[at + 1].get(cik)) if at is not None else (None, None)
            margin = share(incomes[at].get(cik), now[0]) if at is not None and now else None
            ratio = share(now[0], before[0]) if now and before else None
            growth = ratio - 1 if ratio is not None else None
            rows.append(replace(row, public_float=floats[cik][1] if cik in floats else row.public_float, margin=margin if margin is not None and abs(margin) < 100 else row.margin,
                                growth=growth if growth is not None and -1 < growth < 1000 else row.growth))
        with self.db.transaction():
            return self.keep(rows)

    def plain(self, cik: str) -> Filer:
        """A company as the list and the frames know it, without what the site's own reading says of it (owns): that is never stored here."""
        row, known = self.filers[cik], self.stored.get(cik)
        return replace(row, revenue=known.revenue, revenue_end=known.revenue_end, industry_code=known.industry_code, industry=known.industry, code_read_on=known.code_read_on) if known else row

    def due(self, one: Filer) -> bool:
        """Whether its annual report is to be asked now: never read or read a year ago, and not tried in the last days, whatever it has from before."""
        return (one.read_on is None or (self.today - one.read_on).days >= YEAR) and (one.tried_on is None or (self.today - one.tried_on).days >= RETRY_DAYS)

    def to_read(self) -> list[str]:
        """Whose annual report to read next, in this order: the companies on the site and those they name; the candidates of each company on
        the site, each in its turn; then the largest whose industry is known."""
        owns = [own for _, own in self.owns()]
        wanted = [own.cik for own in owns] + [one.cik for own in owns for one in own.named]
        turns = [candidates(own, self.filers.values()) for own in owns]
        wanted += [turn[place] for place in range(max(map(len, turns), default=0)) for turn in turns if place < len(turn)]
        wanted += sorted((cik for cik, one in self.filers.items() if one.group is not None and one.revenue), key=lambda cik: (-(self.filers[cik].revenue or 0), int(cik)))
        return [cik for cik in dict.fromkeys(wanted) if cik in self.filers and self.due(self.filers[cik])]

    def report_of(self, one: Filer, everyone: list[tuple[str, str]]) -> Filer:
        """The company with what its newest annual report says: the words of its description of the business and the competitors it names."""
        from ingest.companies import peer_score  # it rests on this module

        record = sec.parsed(self.reader.get(sec.submissions(int(one.cik))))
        if not sec.is_about(record, int(one.cik)):
            raise sec.NotRead("the record is of another company")
        address = sec.report_file(int(one.cik), *newest_annual(record))
        if not REPORT.fullmatch(address):
            raise sec.NotRead("the record names a report in a form this reader may not ask")
        page = sec.text_of(self.reader.get(address))
        paragraphs = competitors.text_paragraphs(page)  # cut once: it is the slow part
        found = competitors.find(paragraphs, one.cik, everyone)
        words = bag(peer_score.counted(peer_score.business(paragraphs), one.name))
        # an older report had a description, and in this one none is found: a heading this code does not know. The same when an older
        # report named somebody and this one gives neither a name nor a description (names): what is stored stays whole
        if not words and (one.words or one.named and not found and one.report != address):
            raise sec.NotRead("no description of the business is found where an older report had one")
        return replace(one, report=address, finder=competitors.VERSION, named=fitting([Named(other.cik, other.quote, address, other.places) for other in found]), words=words, read_on=self.today)

    def reading(self) -> tuple[int, int, int]:
        """Reads annual reports within the run's number and time, and stores each at once. `counts`: those read, those tried that gave no text
        (or no description where an older report had one), those whose reading or storing ended in a fault of ours; they are counted as they
        come, so that a run the SEC ends can still tell them. A report is stored as tried before it is asked, so whatever it does to the run,
        it is not met again for RETRY_DAYS; what an older reading gave stays. Only a refusal of the SEC, or its silence, ends the reading,
        and the report it ended at was not tried: its day goes back to what it was."""
        started, everyone, self.counts = self.reader.now(), [(row.cik, row.name) for row in self.filers.values()], [0, 0, 0]
        for cik in self.to_read():
            if sum(self.counts) >= MOST_READS or self.reader.now() - started > READ_SECONDS:
                break
            before = None
            try:
                before = self.plain(cik)
                one = replace(before, tried_on=self.today)
                with self.db.transaction():
                    self.keep([one])
                new = self.report_of(one, everyone)
                with self.db.transaction():
                    self.keep([new])
                self.counts[0] += 1
            except sec.Stopped:
                if before is not None:
                    with self.db.transaction():
                        self.keep([before])
                raise
            except sec.NotRead:
                self.counts[1] += 1
            except Exception:  # noqa: BLE001 — one report never costs the others; its text could hold anything
                self.counts[2] += 1
        return self.counts[0], self.counts[1], self.counts[2]

    def read_line(self) -> str:
        """What the reading did, for the log: counts only."""
        read, tried, faults = self.counts
        return (f"companies: peers, annual reports of other companies read: {read}, tried without a text: {tried}, still to read: {len(self.to_read())}"
                f", ended by a fault of this code or of the database: {faults}")

    def ready(self, own: Filer) -> bool:
        """Whether enough is read for the new rule to speak of this company: its own report and ENOUGH_READ of its candidates, or all there are."""
        wanted = candidates(own, self.filers.values())
        return own.tried_on is not None and sum(self.filers[cik].tried_on is not None for cik in wanted) >= min(ENOUGH_READ, len(wanted))

    def write(self) -> tuple[int, int, int]:
        """(companies, those with at least four good peers, those whose proposal is new). A set is stored only when it says something new; a
        company for which nothing is found keeps the set it has. The new rule's list is taken for a company that is ready for it (ready) when
        it has enough proposals that are not weak (takes_over); a fault of the new rule leaves the list the company has: the new rule's as
        it is stored, untouched, or else the older rule's. A company whose stored list
        is the new rule's (its rows carry a score) is not asked again whether it is ready, or a company that comes new to the SEC's list
        would send it back for a night; and it leaves the new rule only by a clear margin (takes_over) in two runs in a row on different
        days (lasting)."""
        good = new = 0
        owns = self.owns()
        words = {row.industry_code: row.industry for row in self.filers.values() if row.industry}  # one on the site has its code from its reading, without them
        others = [replace(row, industry=row.industry or words.get(row.industry_code)) for row in self.filers.values()]
        facts = None
        if self.scored:
            try:
                from ingest.companies import peer_score  # it rests on this module

                weights = peer_score.weights({row.cik: row.words for row in (*others, *(own for _, own in owns)) if row.words})
                facts = {row.cik: peer_score.Facts(row.public_float, row.margin, row.growth, weights.get(row.cik) or None, row.named) for row in (*others, *(own for _, own in owns))}
            except Exception as exc:  # noqa: BLE001 — the older rule goes on; the kind is told at the end
                self.new_fault = type(exc).__name__
        for company, own in owns:
            old = propose(own, others, own.named)
            found: list[tuple[Peer, bool, Decimal | None, str | None]] = [(peer, peer.weak, None, None) for peer in old]
            rule = "old, a fault of the new" if self.scored and facts is None else "old"  # the weights failed: no company is scored
            stored = self.db.proposed(company, True) if self.scored else self.db.proposed(company)
            has_it = self.scored and any(row[9] is not None for row in stored)
            is_kept = False  # a fault of the new rule at a company that has its list: the stored list stays, nothing is written
            if facts is None and has_it:
                rule, is_kept = "new kept, a fault of the new", True
            elif facts is not None:
                try:
                    if not has_it and not self.ready(own):
                        rule = "old, not enough read"
                    else:
                        scored = peer_score.propose(own, others, facts)
                        many, older = sum(not peer_score.is_weak(one) for one in scored), sum(not peer.weak for peer in old)
                        is_enough = takes_over(many, older, has_it)
                        # too few for the first time: the new rule's list stays, as it is now; an empty one is nothing to show
                        if scored and (is_enough or has_it and not lasting(sum(not row[5] for row in stored), self.db.proposed_on(company), older, self.today)):
                            found = [(one.peer, peer_score.is_weak(one), one.score, json.dumps({name: str(value) for name, value in one.parts.items()})) for one in scored]
                            rule = "new" if is_enough else "new, fewer good ones in this run only"
                        else:
                            rule = "old, the new has fewer good ones"
                except Exception as exc:  # noqa: BLE001 — this company keeps the list it has: the new rule's, or else the older rule's
                    self.new_fault, rule, is_kept = type(exc).__name__, "new kept, a fault of the new" if has_it else "old, a fault of the new", has_it
            self.rules[rule] += 1
            if is_kept:
                good += sum(not row[5] for row in stored) >= GOOD_SET
                continue
            good += sum(not weak for _, weak, _, _ in found) >= GOOD_SET
            rows = [{"company_id": company, "place": place, "peer_cik": peer.cik, "ticker": peer.ticker, "name": peer.name, "evidence": peer.evidence, "weak": weak,
                     "reason": peer.reason, "quote": peer.quote, "link": peer.link, **({"score": score, "parts": parts} if self.scored else {})}
                    for place, (peer, weak, score, parts) in enumerate(found, 1)]
            if rows and [tuple(row.values())[1:] for row in rows] != stored:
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
            print(f"companies: peers, annual reports looked through for names: {one.names()}, of them not readable: {one.unread}")
            print(f"companies: peers, industries asked: {one.industries()}")
        except sec.Stopped as exc:
            print(f"companies: peers, the SEC was asked nothing more: {exc}")
        if not one.scored:
            print("companies: peers, the tables of the better choice are not there yet (migration 20261231000900): the older rule for every company")
        else:
            try:
                try:
                    print(f"companies: peers, facts for the score new or changed: {one.more()}")
                    one.reading()
                except sec.Stopped as exc:
                    print(f"companies: peers, the SEC was asked nothing more: {exc}")
                print(one.read_line())  # after a refusal too: what was read before it is stored
            except Exception as exc:  # noqa: BLE001 — a fault of the new part never costs the older lists
                one.new_fault = type(exc).__name__
        count, good, new = one.write()
        print(f"companies: peers for {count} companies, {good} with four good ones or more, {new} proposals new or changed")
        if one.scored:
            print(f"companies: peers, the rule of each company: {', '.join(f'{rule}: {many}' for rule, many in sorted(one.rules.items()))}")
    except Exception as exc:  # noqa: BLE001 — its text could hold anything, and the log is public
        return type(exc).__name__
    return "NoFrame" if one.is_blind else f"NewRule{one.new_fault}" if one.new_fault else None
