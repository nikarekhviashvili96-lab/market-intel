"""Figures by segment out of one annual report's own data file (PLAN-0017, the owner's order of 2026-12-29, point 4): pure functions,
no request, nothing stored. Only the proof uses it (ingest/companies/prove.py).

The file is the XBRL document the SEC takes out of a report ("…_htm.xml"). A figure in it points to a context: the company, a period
and, for a part of the company, one or more axes with a member each. What the axes mean is read in the accounting board's guide
(docs/domain/companies-sources.md §10): a segment stands on the segments axis, alone or beside "operating segments" on the axis of
consolidation items; an elimination, the corporate part or another reconciling item stands on the axis of consolidation items; the
segments and those items together make the company's total, which has no axis. Each comes with its sign and is added as it stands.

The sum is laid beside the total the same file gives, and a difference is said, never spread or hidden.

The file is somebody else's data: a document type is refused, so it can declare no entity, and nothing it names is opened.
"""

from __future__ import annotations

import datetime as dt
import re
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any
from xml.parsers import expat

from ingest.companies import sec

XBRLI, XBRLDI = "http://www.xbrl.org/2003/instance", "http://xbrl.org/2006/xbrldi"
CURRENCY, NIL = "http://www.xbrl.org/2003/iso4217", "http://www.w3.org/2001/XMLSchema-instance nil"
CIK = "http://www.sec.gov/CIK"
STANDARD = re.compile(r"https?://(?:fasb\.org|xbrl\.sec\.gov)/([a-z][a-z-]*)/[0-9]{4}(?:-[0-9]{2}-[0-9]{2})?")
IFRS = re.compile(r"https?://xbrl\.ifrs\.org/taxonomy/[0-9]{4}-[0-9]{2}-[0-9]{2}/(ifrs-full)")  # seen in five reports of 2026
SEGMENTS = "us-gaap:StatementBusinessSegmentsAxis"
ITEMS = ("srt:ConsolidationItemsAxis", "us-gaap:ConsolidationItemsAxis")
OPERATING = ("us-gaap:OperatingSegmentsMember", "srt:OperatingSegmentsMember")
SUBTOTAL = "us-gaap:ReportableSegmentAggregationBeforeOtherOperatingSegmentMember"  # a sum of segments among the segments
# FROM MEMORY of the accounting board's list, not from a page we read: "ReportableSegmentsMember". The three real files of 2026-12-30 showed
# OperatingSegmentsMember and IntersegmentEliminationMember. A name that is wrong here matches nothing; the run on the ten shows what is there.
SUMS = frozenset({*OPERATING, SUBTOTAL, "us-gaap:ReportableSegmentsMember"})  # sums of segments: never added
REVENUE = ("us-gaap:Revenues", "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
           "us-gaap:RevenueFromContractWithCustomerIncludingAssessedTax")  # the first the file gives by segment; as in ingest/companies/us_gaap.json
# No segment, on whichever axis, by what its name says, the list's ("CorporateNonSegmentMember", "IntersegmentEliminationMember") or the company's own:
_OUTSIDE = re.compile(r":(?:\w*(?:Unallocated|Eliminat|Reconcil|NonSegment)\w*|Corporate(?:And(?:Other|Support)\w*)?Member)")
INCOME = "us-gaap:OperatingIncomeLoss"
OWN_NAME, OTHER_NAME = "its own name", "another measure's name"
BEFORE_TAX = re.compile(r"us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxes(?!Domestic|Foreign)\w*")  # the company's earnings before tax
KINDS = ("a profit of the segment", "earnings before tax", "gross profit")  # what another measure is, by its rank
WITH_ITEMS = "exact with the items the file gives segment by segment"
NAMED_YEARS = 2  # a line under another name closes the sum only when one name does so in at least this many years of a file, and in every year that differs
_PROFIT = re.compile("Profit|Income|Earnings")
_NO_PROFIT = re.compile("Revenue|Expense|Cost|Interest|Nonoperating|OtherIncome|Comprehensive|EquityMethod|Investment|PerShare|NetIncome|Deferred|Payable|Paid")
YEAR = (350, 380)  # days; a year of 52 or 53 weeks too
MAX_CONTEXTS = 100_000
MAX_FACTS = 50_000  # of the names asked for
MAX_TEXT = 300  # characters of a number, a date or a name
_NUMBER = re.compile(r"[+-]?(?:[0-9]{1,30}(?:\.[0-9]{0,30})?|\.[0-9]{1,30})")
_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")

Members = frozenset[tuple[str, str]]  # (axis, member) pairs; empty for the whole company
Year = tuple[dt.date, dt.date, str]  # its first day, its last, the currency


@dataclass(frozen=True)
class Place:
    """What a figure is about."""

    tag: str
    start: dt.date
    end: dt.date
    currency: str
    members: Members


@dataclass(frozen=True)
class Report:
    figures: dict[Place, Decimal]
    unsure: frozenset[Place]  # given more than once with values that do not agree; they do not stand in `figures`
    exact_to: dict[Place, int] = field(default_factory=dict)  # the file's own word on each figure's rounding: -6 is to the million, 99 exact
    at_a_day: dict[Place, Decimal] = field(default_factory=dict)  # amounts of money that stand at a day (PLAN-0018 T2): `start` and `end` are that day


@dataclass
class Table:
    """One name over one year: the company's total and its parts, each as filed."""

    tag: str
    start: dt.date
    end: dt.date
    currency: str
    total: Decimal | None = None
    segments: dict[str, Decimal] = field(default_factory=dict)
    items: dict[str, Decimal] = field(default_factory=dict)  # eliminations, the corporate part, other reconciling items
    subtotals: dict[str, Decimal] = field(default_factory=dict)  # sums the company gives itself; not added again
    inside: dict[str, Decimal] = field(default_factory=dict)  # items given segment by segment, summed; they stand inside the segments
    unsure: int = 0
    named: dict[str, Decimal] = field(default_factory=dict)  # a line of the company under another name that closes the sum: its name → amount
    total_under: str = ""  # the name of the total, when the file gives it under another of the names of revenue
    rounding: Decimal = Decimal(0)  # how far the sum may lie from the total by the rounding the file states for each amount
    report: int = 0  # which of a company's reports it is from, the newest being 1; set when reports are joined
    filed_as: dict[str, str] = field(default_factory=dict)  # a row's name here → the name its own report gives it, where a newer name was carried back

    @property
    def added(self) -> Decimal:
        return sum((*self.segments.values(), *self.items.values(), *self.named.values()), Decimal(0))

    @property
    def difference(self) -> Decimal | None:
        """The total less its parts; None without a total."""
        return None if self.total is None else self.total - self.added

    @property
    def verdict(self) -> str:
        """Whether the segments with the corporate part, the eliminations and a line the file names are the company's total to the dollar.
        Only a year whose verdict begins with "exact" may be shown; the others say why not."""
        if self.unsure:
            return "not shown: an amount is given with two values"
        if self.total is None:
            return "not shown: the file gives no total of the company beside the segments"
        if self.difference == 0:
            return "exact with a line the file gives under another name" if self.named else "exact"
        if self.inside and self.difference == sum(self.inside.values(), Decimal(0)):
            return WITH_ITEMS
        if abs(self.difference) <= self.rounding:
            return "exact to the rounding the file states"
        if sum(self.segments.values(), Decimal(0)) in self.subtotals.values():
            return "not shown: the segments are the company's own sum of them, but the lines between that sum and the total stand under other names"
        return "not shown: the segments and the other items are not the company's total"

    @property
    def shown(self) -> bool:
        return self.verdict.startswith("exact")

    def rows(self) -> list[tuple[str, str, Decimal]]:
        """What a reader is shown, each under its own name: (name, "segment" | "item" | "line", amount). They add up to the total."""
        within = self.inside if self.verdict == WITH_ITEMS else {}  # only then are they a part of the sum
        return [*((name, "segment", value) for name, value in self.segments.items()),
                *((name, "item", value) for source in (self.items, within) for name, value in source.items()),
                *((name, "line", value) for name, value in self.named.items())]


# ── the file ───────────────────────────────────────────────────────────────────────────────────────────────────────
class _Reader:
    """The handlers of one file. Depth 1 is the document, depth 2 its contexts, units and figures."""

    def __init__(self, tags: frozenset[str] | None) -> None:
        self.tags = tags
        self.spaces: dict[str, list[str]] = defaultdict(list)  # prefix → the addresses it stands for, the innermost last
        self.contexts: dict[str, dict[str, Any]] = {}
        self.units: dict[str, str] = {}  # a currency, or nothing for every other unit
        self.facts: list[tuple[str, dict[str, str], str]] = []
        self.depth = 0
        self.context: dict[str, Any] | None = None
        self.unit: list[str] | None = None
        self.unit_id = ""
        self.text: str | None = None  # being collected, for `sink`, until the element at depth `until` ends
        self.sink: Callable[[str], Any] = str
        self.until = 0

    def space(self, prefix: str | None, uri: str | None) -> None:
        if len(uri or "") > MAX_TEXT:  # it becomes part of the name of every element that uses it
            raise sec.NotRead("the file has a number, a date or a name that is too long")
        self.spaces[prefix or ""].append(uri or "")

    def space_ends(self, prefix: str | None) -> None:
        self.spaces[prefix or ""].pop()

    def resolved(self, name: str) -> str:
        prefix, colon, local = name.strip().partition(":")
        if not (colon and local and self.spaces.get(prefix)):
            raise sec.NotRead("the file uses a name it does not declare")
        return named(self.spaces[prefix][-1], local)

    def collect(self, sink: Callable[[str], Any]) -> None:
        self.text, self.sink, self.until = "", sink, self.depth

    def start(self, tag: str, attrs: dict[str, str]) -> None:
        self.depth += 1
        space, _, local = tag.rpartition(" ")
        if self.depth == 1:
            if (space, local) != (XBRLI, "xbrl"):
                raise sec.NotRead("the file is no XBRL document")
        elif self.depth == 2:
            self.top(space, local, attrs)
        elif self.context is not None:
            self.inside(self.context, space, local, attrs)
        elif self.unit is not None and space == XBRLI:
            if local == "measure":
                self.collect(self.measure)
            else:  # a unit made of others, as dollars per share
                self.unit.append("")

    def top(self, space: str, local: str, attrs: dict[str, str]) -> None:
        name = named(space, local)
        if space == XBRLI and local == "context":
            if len(self.contexts) >= MAX_CONTEXTS or attrs.get("id", "") in self.contexts:
                raise sec.NotRead("the file has too many contexts, or one twice")
            self.context = self.contexts[attrs.get("id", "")] = {"members": {}}
        elif space == XBRLI and local == "unit":
            self.unit, self.unit_id = [], attrs.get("id", "")
        elif (name in self.tags if self.tags is not None else "unitRef" in attrs) and attrs.get(NIL) not in ("true", "1"):
            if len(self.facts) >= MAX_FACTS:
                raise sec.NotRead("the file has more figures than this reader takes")
            self.collect(lambda text: self.facts.append((name, attrs, text)))

    def inside(self, context: dict[str, Any], space: str, local: str, attrs: dict[str, str]) -> None:
        if space == XBRLDI and local in ("explicitMember", "typedMember"):
            axis, members = self.resolved(attrs.get("dimension", "")), context["members"]
            if axis in members:
                raise sec.NotRead("a context names one axis twice")
            members[axis] = "typed"
            if local == "explicitMember":
                self.collect(lambda text: members.update({axis: self.resolved(text)}))
        elif space == XBRLI and local == "identifier":
            self.collect(lambda text: context.update(who=(attrs.get("scheme"), text.strip())))
        elif space == XBRLI and local in ("startDate", "endDate", "instant"):
            self.collect(lambda text: context.update({local: text.strip()}))

    def measure(self, text: str) -> None:
        prefix, _, code = text.strip().partition(":")
        known = self.spaces.get(prefix)
        if self.unit is not None:
            self.unit.append(code if known and known[-1] == CURRENCY and re.fullmatch("[A-Z]{3}", code) else "")

    def data(self, text: str) -> None:
        if self.text is not None:
            self.text += text
            if len(self.text) > MAX_TEXT:
                raise sec.NotRead("the file has a number, a date or a name that is too long")

    def end(self, _: str) -> None:
        if self.text is not None and self.depth == self.until:
            text, self.text = self.text, None
            self.sink(text)
        if self.depth == 2:
            if self.unit is not None:
                self.units[self.unit_id] = self.unit[0] if len(self.unit) == 1 else ""
            self.context = self.unit = None
        self.depth -= 1

    def refuse(self, *_: Any) -> None:
        raise sec.NotRead("the file declares a document type")


def named(space: str, local: str) -> str:
    """A name with its list: "us-gaap:Revenues" whatever the year of the list and the prefix in the file; "own:…" for every other."""
    standard = STANDARD.fullmatch(space) or IFRS.fullmatch(space)
    return f"{standard[1] if standard else 'own'}:{local}"


def read(body: bytes, cik: int, tags: Iterable[str] | None) -> Report:
    """The amounts of money over a period that this file gives under these names for this company; without names, under every name
    (every figure with a unit: a text has none). NotRead, with a fixed sentence that repeats nothing of the file, when it is not what was
    expected."""
    reader = _Reader(None if tags is None else frozenset(tags))
    parser = expat.ParserCreate("utf-8", " ")  # read as UTF-8 whatever the file's first line names
    parser.buffer_text = True
    parser.StartElementHandler, parser.EndElementHandler, parser.CharacterDataHandler = reader.start, reader.end, reader.data
    parser.StartNamespaceDeclHandler, parser.EndNamespaceDeclHandler = reader.space, reader.space_ends
    parser.StartDoctypeDeclHandler = parser.EntityDeclHandler = reader.refuse  # so no entity: it cannot grow, nor name another file
    parser.SetParamEntityParsing(expat.XML_PARAM_ENTITY_PARSING_NEVER)
    try:
        parser.Parse(body, True)
    except (expat.ExpatError, LookupError, ValueError):
        raise sec.NotRead("the file is not well-formed XML") from None
    ours = {name for name, context in reader.contexts.items() if _is(context.get("who"), cik)}
    if not ours:
        raise sec.NotRead("the file is not about this company")
    given: dict[Place, list[tuple[int, Decimal]]] = defaultdict(list)
    standing: dict[Place, list[tuple[int, Decimal]]] = defaultdict(list)
    for tag, attrs, text in reader.facts:
        context, unit = attrs.get("contextRef", ""), attrs.get("unitRef", "")
        if context not in reader.contexts or unit not in reader.units:
            raise sec.NotRead("a figure points to a context or a unit that is not there")
        about = reader.contexts[context]
        start, end, day = _day(about.get("startDate")), _day(about.get("endDate")), _day(about.get("instant"))
        if context in ours and reader.units[unit] and day is not None and start is None and end is None and _NUMBER.fullmatch(text.strip()):
            # an amount at a day: kept apart, and one that is no number is left out, so that nothing the segments are read by changes
            standing[Place(tag, day, day, reader.units[unit], frozenset(about["members"].items()))].append((_decimals(attrs.get("decimals")), Decimal(text.strip())))
            continue
        if context not in ours or not reader.units[unit] or start is None or end is None:
            continue  # another company's, no money, or an amount at a day
        if not _NUMBER.fullmatch(text.strip()):
            raise sec.NotRead("a figure is no number")
        place = Place(tag, start, end, reader.units[unit], frozenset(about["members"].items()))
        given[place].append((_decimals(attrs.get("decimals")), Decimal(text.strip())))
    agreed = {place: _agreed(values) for place, values in given.items()}
    at_a_day = {place: value for place, values in standing.items() if (value := _agreed(values)) is not None}  # told twice with two values: left out
    return Report({place: value for place, value in agreed.items() if value is not None},
                  frozenset(place for place, value in agreed.items() if value is None), {place: max(values)[0] for place, values in given.items()}, at_a_day)


def _is(who: Any, cik: int) -> bool:
    return bool(who and who[0] == CIK and re.fullmatch("[0-9]{1,10}", who[1]) and int(who[1]) == cik)


def _day(text: Any) -> dt.date | None:
    try:
        return dt.date.fromisoformat(text) if isinstance(text, str) and _DATE.fullmatch(text) else None
    except ValueError:
        return None


def _decimals(text: str | None) -> int:
    """To which place a figure is exact: -6 is to the million. One that does not say counts as exact."""
    return int(text) if text and re.fullmatch("-?[0-9]{1,2}", text) else 99


def _agreed(values: list[tuple[int, Decimal]]) -> Decimal | None:
    """One figure told several times, once in millions and once in a sentence in billions: the most exact, when the others are it, rounded."""
    finest, exact = max(values)
    for place, value in values:
        if abs(value - exact) > (Decimal(0) if place == finest else Decimal(5).scaleb(-place - 1)):
            return None
    return exact


# ── the segments ───────────────────────────────────────────────────────────────────────────────────────────────────
class Names(dict[str, list[Table]]):
    """Every name a file gives by segment → its years, the newest first; and the company's own totals, for what is judged against them."""

    whole: dict[tuple[str, Year], Decimal]

    def __init__(self, *given: Any) -> None:
        super().__init__(*given)
        self.whole = {}


def by_name(report: Report) -> Names:
    """Every name the file gives by segment → its years, the newest first. A member is judged by its name, on whichever of the two axes it
    stands: a sum of segments is never added, a corporate part or an elimination is an item and no segment."""
    years: dict[tuple[str, Year], Table] = {}
    plain: dict[tuple[str, Year], dict[str, Decimal]] = defaultdict(dict)
    lone: dict[Year, list[tuple[str, Decimal]]] = defaultdict(list)  # the company's own lines: on no axis, or an item of the company
    halves: dict[tuple[str, Year], Decimal] = defaultdict(Decimal)
    found = Names()
    for place in (*report.figures, *report.unsure):
        members = dict(place.members)
        segment, items = members.pop(SEGMENTS, None), [members.pop(axis) for axis in ITEMS if axis in members]
        if members or len(items) > 1 or not YEAR[0] <= (place.end - place.start).days + 1 <= YEAR[1]:
            continue  # a figure with a further axis (a product, a country) is a part of a part: only the segments themselves are read
        key = (place.tag, (place.start, place.end, place.currency))
        table = years.setdefault(key, Table(place.tag, *key[1]))
        if place in report.unsure:
            table.unsure += 1
            continue
        value, item = report.figures[place], items[0] if items else None
        half = _half(report.exact_to.get(place, 99))
        if segment is None and item not in SUMS:
            lone[key[1]].append((place.tag, value))
        if segment is None and item is None:
            table.total, found.whole[key] = value, value
            halves[key] += half
        elif segment in SUMS or (segment is None and item in SUMS):
            table.subtotals[segment or item or ""] = value
        elif segment is None and item is not None:
            table.items[item] = value
            halves[key] += half
        elif _OUTSIDE.search(segment or "") and (item is None or item in SUMS):
            table.items[segment or ""] = value
            halves[key] += half
        elif item is None:
            plain[key][segment or ""] = value
            halves[key] += half
        elif item in SUMS:
            table.segments[segment or ""] = value
            halves[key] += half
        else:  # an item of one segment, as its sales to the other segments: it stands inside the segment's own figure
            table.inside[item] = table.inside.get(item, Decimal(0)) + value
    for key, table in years.items():
        table.segments = plain[key] | table.segments  # with "operating segments" it is the value before the items, the one to add them to
        if not table.segments:
            continue
        table.rounding = halves[key]  # when a segment is given both ways the bound is wider than need be, never narrower
        own_sum = sum(table.segments.values(), Decimal(0))
        for name in [name for name, value in table.items.items() if value == own_sum and value in table.subtotals.values()]:
            table.subtotals[name] = table.items.pop(name)  # the company's own sum of its segments, told once more under an item's name
        if table.total is None and table.tag in REVENUE:  # the company's revenue under another of its names
            for other in REVENUE:
                if (other, key[1]) in found.whole:
                    table.total, table.total_under = found.whole[other, key[1]], other
                    break
        found.setdefault(key[0], []).append(table)
    for tag, tables in found.items():
        tables.sort(key=lambda table: (table.end, table.start, table.currency), reverse=True)
        _name_the_line(tables, lone)
    return found


def _half(exact_to: int) -> Decimal:
    """Half a unit of the place a figure is rounded to: 500,000 for one given to the million; nothing for an exact one."""
    return Decimal(0) if exact_to >= 99 else Decimal(5).scaleb(-exact_to - 1)


def _name_the_line(tables: list[Table], lone: dict[Year, list[tuple[str, Decimal]]]) -> None:
    """A year whose sum is not the total, by more than the rounding: when the file itself gives, as a line of the company under ONE other
    name, the missing amount to the dollar and with its sign, in every such year and in at least NAMED_YEARS of them, that line closes the
    sum and stands as its own row under its own name. One year, or a name that fits one year and not the next, proves nothing: among the
    thousand figures of a file some amount is always the difference by chance."""
    open_years = [table for table in tables if not table.shown and table.total is not None and not table.unsure]
    if len(open_years) < NAMED_YEARS:
        return
    family = REVENUE if tables[0].tag in REVENUE else (tables[0].tag,)
    names: set[str] | None = None
    for table in open_years:
        fit = {tag for tag, value in lone[table.start, table.end, table.currency] if value == table.difference and tag not in family}
        names = fit if names is None else names & fit
    if names:
        for table in open_years:
            table.named[min(names)] = table.difference or Decimal(0)


def tables(report: Report, tag: str) -> list[Table]:
    """The years for which this name is given by segment, the newest first."""
    return by_name(report).get(tag, [])


def axes(report: Report) -> Counter[tuple[str, ...]]:
    """Which axes stand beside the figures, and how often."""
    return Counter(tuple(sorted(axis for axis, _ in place.members)) for place in report.figures)


def elsewhere(found: dict[str, list[Table]], table: Table) -> list[str]:
    """When a year's sum is not the total: the other names under which the file gives, for the same year and as an item of the company, an
    amount that is the difference to the dollar, with either sign. A hint for a reader of the proof; it changes no verdict."""
    wanted = {table.difference, -table.difference} if table.difference else set()
    return sorted(tag for tag, others in found.items() for other in others
                  if tag != table.tag and (other.start, other.end, other.currency) == (table.start, table.end, table.currency)
                  and wanted & set(other.items.values()))


def chosen(found: dict[str, list[Table]]) -> dict[str, tuple[str, str]]:
    """Our line → the name it has in this file, and how it was found. Operating income by segment may stand under another measure's name
    ("segment profit", earnings before tax, gross profit): then that name is taken and SAID, and it is never called operating income."""
    lines: dict[str, tuple[str, str]] = {}
    for tag in REVENUE:
        if tag in found:
            lines.setdefault("revenue", (tag, OWN_NAME))
    if INCOME in found:
        lines["operating income"] = (INCOME, OWN_NAME)
    else:
        others = sorted((rank, -len(found[tag]), tag) for tag in found if (rank := _profit_rank(tag, found)) is not None)
        if others:
            lines["operating income"] = (others[0][2], OTHER_NAME)
    return lines


def kind(tag: str, found: dict[str, list[Table]]) -> str:
    """What the profit line of a file is, in plain words: "operating income" only under that very name."""
    rank = _profit_rank(tag, found)
    return "operating income" if tag == INCOME else KINDS[rank] if rank is not None else "another measure"


def _profit_rank(tag: str, found: dict[str, list[Table]]) -> int | None:
    """How near to operating income a name by segment is: 0 a profit of the segment or of operations, 1 before tax, 2 gross; None for the rest.
    Before tax is known by the list's name, or by the file: a name whose company total is, in every year, the company's earnings before tax."""
    space, _, local = tag.partition(":")
    whole = getattr(found, "whole", {})
    before_tax = {(other, year): value for (other, year), value in whole.items() if BEFORE_TAX.fullmatch(other)}
    totals = [(table.start, table.end, table.currency, table.total) for table in found.get(tag, []) if table.total is not None]
    if BEFORE_TAX.fullmatch(tag) or (totals and all(any(value == total and year == (start, end, currency) for (_, year), value in before_tax.items())
                                                    for start, end, currency, total in totals)):
        return 1  # the long name ends in words the next line refuses
    if not _PROFIT.search(local) or _NO_PROFIT.search(local):
        return None
    if re.search("Segment|Operating", local):
        return 0
    return 2 if tag == "us-gaap:GrossProfit" else None


# ── several reports of one company ─────────────────────────────────────────────────────────────────────────────────
@dataclass
class Series:
    """One company's years out of several annual reports, the newest report first."""

    years: dict[str, list[Table]] = field(default_factory=dict)  # our line → its years, the newest first, each from the newest report that holds it
    names: dict[str, list[str]] = field(default_factory=dict)  # our line → the names it had, report by report
    joined: int = 0  # reports that gave a year
    renamed: dict[str, str] = field(default_factory=dict)  # a segment's older name → its newest
    left_out: list[str] = field(default_factory=list)  # why an older report gave no year
    kinds: dict[str, str] = field(default_factory=dict)  # our line → what it is in the newest report: "operating income", "earnings before tax" …

    @property
    def since(self) -> dt.date | None:
        """The first day from which the segments are comparable: the start of the earliest year joined."""
        return min((table.start for years in self.years.values() for table in years), default=None)


def series(reports: list[dict[str, list[Table]]]) -> Series:
    """Joins the reports. A year stands as its newest report gives it, so a restated year is the restated one. An older report adds its
    earlier years only when every year both hold has the same segments with the same amounts, in revenue and in the profit line: under
    the same names, or under other names one to one (renamed). Otherwise the company cut its segments anew, or restated them, and its
    earlier years are in the old cut: they are left out, and so is every report before it."""
    joined = Series()
    for number, found in enumerate(reports, 1):
        lines = chosen(found)
        for tag, _ in lines.values():
            for table in found[tag]:
                table.report = number
        if number == 1:
            joined.years = {line: list(found[tag]) for line, (tag, _) in lines.items()}
            joined.names = {line: [tag] for line, (tag, _) in lines.items()}
            joined.kinds = {line: "revenue" if line == "revenue" else kind(tag, found) for line, (tag, _) in lines.items()}
            joined.joined = 1 if lines else 0
            continue
        other = any(tag != joined.names[line][0] and kind(tag, found) != joined.kinds[line] for line, (tag, _) in lines.items()
                    if line != "revenue" and line in joined.names)
        why = "it gives another measure by segment" if other else _join(joined, {line: found[tag] for line, (tag, _) in lines.items()})
        if why:
            joined.left_out.append(f"report {number}: {why}")
            joined.left_out += [f"report {later}: the report after it was left out" for later in range(number + 1, len(reports) + 1)]
            break
        joined.joined += 1
        for line, (tag, _) in lines.items():
            joined.names[line].append(tag)
    return joined


def _both(joined: Series, older: dict[str, list[Table]]) -> list[tuple[str, Table, Table]]:
    """The years both hold: the line, the newer report's table, the older one's."""
    have = {(line, table.end, table.currency): table for line, new in joined.years.items() for table in new}
    return [(line, have[line, table.end, table.currency], table) for line in joined.years for table in older[line]
            if (line, table.end, table.currency) in have]


def _join(joined: Series, older: dict[str, list[Table]]) -> str:
    """Adds an older report's earlier years to `joined`, or says in fixed words why not."""
    if not joined.years:
        return "the newest report gives nothing by segment"
    if set(older) != set(joined.years):
        return "it does not give the same lines by segment"
    both = _both(joined, older)
    if not both:
        return "it has no year in common with the newer report"
    names: dict[str, str] = {}
    for line, newer, table in both:  # renamed: in revenue the same amounts under other names; two of one amount fall together and fit nothing
        amounts = sorted(table.segments.values())
        if line == "revenue" and newer.segments != table.segments and amounts == sorted(newer.segments.values()):
            names |= {old: name for old, value in table.segments.items() for name, other in newer.segments.items() if value == other and old != name}

    def renamed(table: Table) -> dict[str, Decimal]:
        return {names.get(name, name): value for name, value in table.segments.items()}

    def carried(line: str, table: Table) -> None:
        """The older report's table under the newest names; what the report itself calls each row is kept beside it."""
        table.filed_as |= {new: old for old in table.segments if (new := names.get(old, old)) != old}
        table.segments = renamed(table)
        for rows in (table.items, table.named, table.inside):
            for old in [name for name in rows if (line, name) in outside]:
                rows[outside[line, old]] = rows.pop(old)
                table.filed_as[outside[line, old]] = old

    for _, newer, table in both:
        if newer.segments != renamed(table):
            same = set(newer.segments) == set(renamed(table))
            return "a year both hold has other amounts for the same segments (restated)" if same else "a year both hold has other segments (cut anew)"
    outside = _outside_renamed(both)
    for line, newer, table in both:  # the same segments and amounts; where only the older report names the lines that close the sum, it stands
        if not newer.shown and table.shown:
            carried(line, table)
            joined.years[line][joined.years[line].index(newer)] = table
    for line, new in joined.years.items():
        have = {(table.end, table.currency) for table in new}
        for table in older[line]:
            if (table.end, table.currency) not in have:
                carried(line, table)
                new.append(table)
        new.sort(key=lambda table: (table.end, table.start, table.currency), reverse=True)
    joined.renamed |= names
    return ""


def _outside_renamed(both: list[tuple[str, Table, Table]]) -> dict[tuple[str, str], str]:
    """(line, a name the older report gives a row outside the segments) → the name the newer report gives it: in every year both show, the
    older name stands with an amount that exactly one row of the newer report has under a name the older report does not use. A name that
    fits two, or that fits in one year and not in another, is carried nowhere; nor one that is zero in every such year, for two zeros say
    nothing about each other."""
    found: dict[tuple[str, str], set[str]] = {}
    told: set[tuple[str, str]] = set()  # not zero in at least one of those years
    for line, newer, table in both:
        if not (newer.shown and table.shown):
            continue
        new, old = [{**one.items, **one.named, **(one.inside if one.verdict == WITH_ITEMS else {})} for one in (newer, table)]
        for name, value in old.items():
            if name not in new:
                fit = {other for other, amount in new.items() if amount == value and other not in old}
                found[line, name] = found[line, name] & fit if (line, name) in found else fit
                told |= {(line, name)} if value else set()
    return {key: next(iter(fit)) for key, fit in found.items() if len(fit) == 1 and key in told}


# ── what is stored ─────────────────────────────────────────────────────────────────────────────────────────────────
OUTSIDE = "Not in a segment: "  # before the name of a row that is no segment: a corporate part, an elimination, a line under another name


@dataclass(frozen=True)
class Kept:
    """One amount to store: a segment's, or a row outside the segments, of one year that adds up."""

    report: int  # which of the company's reports it is from, the newest being 1
    line: str  # what it is: "revenue", "operating income", "earnings before tax", "gross profit" …
    name: str  # the row's name for a reader
    start: dt.date
    end: dt.date
    currency: str
    value: Decimal
    total: Decimal  # the company's total of this line and year in the same file
    place: str  # the file's own names
    note: str  # the verdict, when it says more than "exact"


def plain(name: str) -> str:
    """A reader's name out of the file's: "own:WalmartInternationalSegmentMember" → "Walmart International"."""
    local = name.partition(":")[2] or name
    local = re.sub(r"Member$", "", local) or local
    local = re.sub(r"(?<!Non)Segment$", "", local) or local  # "…SegmentMember" is a segment; "NonSegment" is the part outside them
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", local)[:200]


def kept(joined: Series) -> list[Kept]:
    """The rows of every year that may be shown. A year in which two rows would carry one name is left out whole: one could not be told from
    the other. A row outside the segments that is nothing is left out; the others still add up."""
    rows: list[Kept] = []
    for line, years in joined.years.items():
        for table in years:
            if not table.shown or table.total is None:
                continue
            named = [(plain(name) if what == "segment" else OUTSIDE + plain(name),
                      own if what == "line" else f"{table.tag} [{own}]", what, value)  # the place: as the report it is read from calls it
                     for name, what, value in table.rows() for own in [table.filed_as.get(name, name)]]
            if len({name for name, *_ in named}) != len(named):
                continue
            rows += [Kept(table.report, joined.kinds.get(line, line), name, table.start, table.end, table.currency, value, table.total, place,
                          "" if table.verdict == "exact" else table.verdict)
                     for name, place, what, value in named if what == "segment" or value]
    return rows
