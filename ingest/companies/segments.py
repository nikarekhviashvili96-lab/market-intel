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
SEGMENTS = "us-gaap:StatementBusinessSegmentsAxis"
ITEMS = ("srt:ConsolidationItemsAxis", "us-gaap:ConsolidationItemsAxis")
OPERATING = ("us-gaap:OperatingSegmentsMember", "srt:OperatingSegmentsMember")
SUBTOTAL = "us-gaap:ReportableSegmentAggregationBeforeOtherOperatingSegmentMember"  # a sum of segments among the segments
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
    unsure: int = 0

    @property
    def added(self) -> Decimal:
        return sum((*self.segments.values(), *self.items.values()), Decimal(0))

    @property
    def difference(self) -> Decimal | None:
        """The total less its parts; None without a total."""
        return None if self.total is None else self.total - self.added


# ── the file ───────────────────────────────────────────────────────────────────────────────────────────────────────
class _Reader:
    """The handlers of one file. Depth 1 is the document, depth 2 its contexts, units and figures."""

    def __init__(self, tags: frozenset[str]) -> None:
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
        elif name in self.tags and attrs.get(NIL) not in ("true", "1"):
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
        elif space == XBRLI and local in ("startDate", "endDate"):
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
    standard = STANDARD.fullmatch(space)
    return f"{standard[1] if standard else 'own'}:{local}"


def read(body: bytes, cik: int, tags: Iterable[str]) -> Report:
    """The amounts of money over a period that this file gives under these names for this company. NotRead, with a fixed sentence that
    repeats nothing of the file, when it is not what was expected."""
    reader = _Reader(frozenset(tags))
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
    for tag, attrs, text in reader.facts:
        context, unit = attrs.get("contextRef", ""), attrs.get("unitRef", "")
        if context not in reader.contexts or unit not in reader.units:
            raise sec.NotRead("a figure points to a context or a unit that is not there")
        about = reader.contexts[context]
        start, end = _day(about.get("startDate")), _day(about.get("endDate"))
        if context not in ours or not reader.units[unit] or start is None or end is None:
            continue  # another company's, no money, or an amount at a day
        if not _NUMBER.fullmatch(text.strip()):
            raise sec.NotRead("a figure is no number")
        place = Place(tag, start, end, reader.units[unit], frozenset(about["members"].items()))
        given[place].append((_decimals(attrs.get("decimals")), Decimal(text.strip())))
    agreed = {place: _agreed(values) for place, values in given.items()}
    return Report({place: value for place, value in agreed.items() if value is not None},
                  frozenset(place for place, value in agreed.items() if value is None))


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
def tables(report: Report, tag: str) -> list[Table]:
    """The years for which this name is given by segment, the newest first."""
    years: dict[Year, Table] = {}
    plain: dict[Year, dict[str, Decimal]] = defaultdict(dict)
    detail: dict[Year, dict[str, list[Decimal]]] = defaultdict(lambda: defaultdict(list))
    for place in (*report.figures, *report.unsure):
        members = dict(place.members)
        segment, items = members.pop(SEGMENTS, None), [members.pop(axis) for axis in ITEMS if axis in members]
        if place.tag != tag or members or len(items) > 1 or not YEAR[0] <= (place.end - place.start).days + 1 <= YEAR[1]:
            continue  # a figure with a further axis (a product, a country) is a part of a part
        year = (place.start, place.end, place.currency)
        table = years.setdefault(year, Table(tag, *year))
        if place in report.unsure:
            table.unsure += 1
            continue
        value, item = report.figures[place], items[0] if items else None
        if segment is None and item is None:
            table.total = value
        elif segment == SUBTOTAL:
            table.subtotals[segment] = value
        elif segment is None and item is not None:
            (table.subtotals if item in OPERATING else table.items)[item] = value
        elif segment is not None and item is None:
            plain[year][segment] = value
        elif segment is not None and item in OPERATING:
            table.segments[segment] = value
        elif item is not None:
            detail[year][item].append(value)
    for year, table in years.items():
        table.segments = plain[year] | table.segments  # with "operating segments" it is the value before the items, the one to add them to
        for item, values in detail[year].items():
            table.items.setdefault(item, sum(values, Decimal(0)))  # an item given only segment by segment
    found = [table for table in years.values() if table.segments]
    return sorted(found, key=lambda table: (table.end, table.start, table.currency), reverse=True)


def axes(report: Report) -> Counter[tuple[str, ...]]:
    """Which axes stand beside the figures, and how often."""
    return Counter(tuple(sorted(axis for axis, _ in place.members)) for place in report.figures)
