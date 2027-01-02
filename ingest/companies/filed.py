"""A report's own data file ("…_htm.xml") read whole for the company itself: its cover, its counts of shares and its amounts (SPEC-0028
REQ-2863, REQ-2864; PLAN-0019 T2a). `segments.read` reads the same file for the amounts by segment and keeps money alone; this one also keeps
shares and rates, and the words of the cover. The reader, its limits and its refusals are the same: no document type, so no entity and no other
file, a limit on the contexts, the figures and the length of a text. The file is parsed piece by piece and never built up as a tree.

What it gives is either asked by name (`count`, `words`) or handed on in the shape of the SEC's collected figures (`as_facts`), so that a year
read here passes the very same checks as one read there.
"""

from __future__ import annotations

import datetime as dt
from collections import defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from decimal import Decimal
from typing import Any
from xml.parsers import expat

from ingest.companies import sec, segments

Members = segments.Members
COVER = ("TradingSymbol", "Security12bTitle", "DocumentType", "DocumentPeriodEndDate", "EntityIncorporationStateCountryCode", "AmendmentFlag")
COUNT = "dei:EntityCommonStockSharesOutstanding"
# The counts of shares a report's statements give, under either rules
COUNTS = ("ifrs-full:NumberOfSharesOutstanding", "ifrs-full:NumberOfSharesIssued", "ifrs-full:NumberOfSharesIssuedAndFullyPaid", "ifrs-full:NumberOfTreasurySharesHeld",
          "us-gaap:CommonStockSharesOutstanding", "us-gaap:CommonStockSharesIssued", "us-gaap:TreasuryStockCommonShares")
SHARES, PURE = "shares", "pure"
PIECE = 1 << 20  # bytes parsed at a time


@dataclass(frozen=True)
class Place:
    tag: str  # with its list: "ifrs-full:Assets"
    start: dt.date | None  # none for what stands at a day
    end: dt.date
    unit: str  # a currency, "shares" or "pure"
    members: Members


@dataclass(frozen=True)
class Filed:
    figures: dict[Place, Decimal]
    words: dict[tuple[str, Members], str]  # of the cover: (the name without its list, for which class of security) → the text

    def word(self, name: str) -> str | None:
        """A word of the cover that stands for the whole report."""
        return self.words.get((name, frozenset()))

    def of_class(self, name: str) -> dict[Members, str]:
        return {members: text for (one, members), text in self.words.items() if one == name}

    def counts(self, tag: str) -> dict[tuple[dt.date, Members], Decimal]:
        return {(place.end, place.members): value for place, value in self.figures.items() if place.tag == tag and place.unit == SHARES and place.start is None}


class _Reader(segments._Reader):
    def measure(self, text: str) -> None:
        prefix, _, local = text.strip().rpartition(":")
        if self.unit is not None and local in (SHARES, PURE) and (self.spaces.get(prefix) or [""])[-1] == segments.XBRLI:
            self.unit.append(local)
        else:
            super().measure(text)

    def data(self, text: str) -> None:
        """A long title of a security is cut, not refused: the notes a bank lists on its cover are none of our business."""
        if self.text is not None and self.facts_text and len(self.text) + len(text) > segments.MAX_TEXT:
            self.text = (self.text + text)[:segments.MAX_TEXT]
            return
        super().data(text)

    facts_text = False

    def top(self, space: str, local: str, attrs: dict[str, str]) -> None:
        self.facts_text = "unitRef" not in attrs and local in COVER
        super().top(space, local, attrs)


def read(body: bytes | Iterable[bytes], cik: int, names: Iterable[str]) -> Filed:
    """What the file gives for this company under these names, and its cover. `names` with their list. NotRead, with a fixed sentence that repeats
    nothing of the file, when it is not what was expected. A figure told twice with values that do not agree by their own rounding is left out."""
    reader = _Reader(frozenset({*names, COUNT, *COUNTS, *(f"dei:{name}" for name in COVER)}))
    parser = expat.ParserCreate("utf-8", " ")
    parser.buffer_text = True
    parser.StartElementHandler, parser.EndElementHandler, parser.CharacterDataHandler = reader.start, reader.end, reader.data
    parser.StartNamespaceDeclHandler, parser.EndNamespaceDeclHandler = reader.space, reader.space_ends
    parser.StartDoctypeDeclHandler = parser.EntityDeclHandler = reader.refuse
    parser.SetParamEntityParsing(expat.XML_PARAM_ENTITY_PARSING_NEVER)
    size = 0
    try:
        for piece in _pieces(body):
            size += len(piece)
            if size > sec.MAX_BYTES:
                raise sec.NotRead("the file is larger than this reader takes")
            parser.Parse(piece, False)
        parser.Parse(b"", True)
    except (expat.ExpatError, LookupError, ValueError):
        raise sec.NotRead("the file is not well-formed XML") from None
    ours = {name for name, context in reader.contexts.items() if segments._is(context.get("who"), cik)}
    if not ours:
        raise sec.NotRead("the file is not about this company")
    given: dict[Place, list[tuple[int, Decimal]]] = defaultdict(list)
    words: dict[tuple[str, Members], str] = {}
    for tag, attrs, text in reader.facts:
        context = attrs.get("contextRef", "")
        if context not in reader.contexts:
            raise sec.NotRead("a figure points to a context that is not there")
        if context not in ours:
            continue
        about = reader.contexts[context]
        members: Members = frozenset(about["members"].items())
        if "unitRef" not in attrs:
            if tag.startswith("dei:"):
                words.setdefault((tag.removeprefix("dei:"), members), sec.plain(text))
            continue
        unit = reader.units.get(attrs["unitRef"])
        start, end, day = (segments._day(about.get(name)) for name in ("startDate", "endDate", "instant"))
        end = end or day
        if unit is None:
            raise sec.NotRead("a figure points to a unit that is not there")
        if not unit or end is None or (day is None and start is None):
            continue
        if not segments._NUMBER.fullmatch(text.strip()):
            raise sec.NotRead("a figure is no number")
        given[Place(tag, start, end, unit, members)].append((segments._decimals(attrs.get("decimals")), Decimal(text.strip())))
    return Filed({place: value for place, values in given.items() if (value := segments._agreed(values)) is not None}, words)


def _pieces(body: bytes | Iterable[bytes]) -> Iterator[bytes]:
    if isinstance(body, bytes):
        view = memoryview(body)
        yield from (bytes(view[at:at + PIECE]) for at in range(0, len(view), PIECE))
    else:
        yield from body


def as_facts(filed: Filed, number: str, form: str, day: dt.date) -> dict[str, Any]:
    """The file's amounts of the whole company in the shape of the SEC's collected figures, as they would stand there. A count of shares on the
    cover is not among them: it is judged by itself (depositary.py)."""
    spaces: dict[str, dict[str, Any]] = {}
    for place, value in filed.figures.items():
        space, _, tag = place.tag.partition(":")
        if place.members or place.tag == COUNT:
            continue
        row = {"end": place.end.isoformat(), "val": value, "accn": number, "form": form, "filed": day.isoformat()}
        if place.start:
            row["start"] = place.start.isoformat()
        spaces.setdefault(space, {}).setdefault(tag, {"units": {}})["units"].setdefault(place.unit, []).append(row)
    return {"facts": spaces}
