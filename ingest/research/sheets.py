"""The text of a spreadsheet: an .xlsx workbook or a CSV file (the owner's order of 2026-12-30, point 3).

It is outside data like a PDF, so it is taken apart in the same process of its own (extract.py, which loads this file by its
path: it imports the standard library only). A register or a table of statistics becomes lines a session can search and quote:

- Each row is one line, its cells parted by " | " and each with its column's heading before it ("Licence: 12"), so that a
  figure read in the middle still says what it is. The sheet's name and its headings stand again every REPEAT rows.
- Under a heading code counts the filled rows and says so ("rows counted by code: 38"): a session need not read a register of
  thousands to say how many it lists.
- A formula counts by the value stored in the file, never calculated; a date is written as a date, a per cent as one.
- Hidden sheets, rows and columns are left out, and the text says how many.
- Before anything is unpacked the number of parts and the size they say of themselves are limited, and what is really
  unpacked is counted against the same limit. Only parts under "xl/" are opened. A document type or an entity in the XML, a
  macro, a password and an old .xls are refused, each with its own reason (reader.WHY).

What it does not prove: that the first row that reads as a heading is one. A heading in several rows is put together only
where the file joins cells for it.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import re
import zipfile
import zlib
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Any
from xml.parsers import expat

MAX_PARTS = 5_000  # entries of the zip file
MAX_UNPACKED = 300_000_000  # bytes, of all parts together as the file says, and again of those really read
MAX_CELLS = 1_500_000
MAX_CELL = 2_000  # characters of a cell
MAX_HEADING = 60  # characters of a heading before a value
MAX_COLUMN, MAX_ROW = 16_384, 1_048_576
REPEAT = 25  # rows after which the sheet's name and its headings stand again
_SEARCHED = 40  # rows in which the first heading is looked for
_CHUNK = 1 << 16

OLD, MACROS, LOCKED, LARGE, BROKEN, OTHER = "sheet_old", "sheet_macros", "sheet_locked", "sheet_large", "sheet_broken", "type"
OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


class NotRead(Exception):
    """No text; the words are one of the reasons above."""


@dataclass
class Row:
    number: int
    cells: dict[int, tuple[str, bool]]  # column → what it shows, and whether that is an amount


@dataclass
class Sheet:
    name: str
    rows: list[Row] = field(default_factory=list)
    joined: list[tuple[int, int, int, int]] = field(default_factory=list)  # first row, last row, first column, last column
    hidden_rows: int = 0
    hidden_columns: int = 0


# ── the zip file ───────────────────────────────────────────────────────────────────────────────────────────────────
class _Parts:
    """The parts of a workbook, each opened by its name under "xl/" and within one limit for all."""

    def __init__(self, data: bytes) -> None:
        if data.startswith(OLE):  # the shape of an old .xls, and of a new one behind a password
            raise NotRead(LOCKED if "EncryptedPackage".encode("utf-16-le") in data else OLD)
        try:
            self._zip = zipfile.ZipFile(io.BytesIO(data))
            known = self._zip.infolist()
        except (zipfile.BadZipFile, ValueError, NotImplementedError):
            raise NotRead(BROKEN) from None
        names = [part.filename for part in known]
        if len(known) > MAX_PARTS or sum(part.file_size for part in known) > MAX_UNPACKED:
            raise NotRead(LARGE)
        if any(part.flag_bits & 1 for part in known):
            raise NotRead(LOCKED)
        if any(re.search(r"vbaproject|macrosheets", name, re.IGNORECASE) for name in names):
            raise NotRead(MACROS)
        if "xl/workbook.xml" not in names:
            raise NotRead(OTHER)  # a zip file of something else
        if len(set(names)) != len(names) or any(part.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) for part in known):
            raise NotRead(BROKEN)
        self._names, self._left = set(names), MAX_UNPACKED

    def has(self, name: str) -> bool:
        return name in self._names

    def read(self, name: str, start: Callable[[str, dict[str, str]], None], end: Callable[[str], None], data: Callable[[str], None]) -> None:
        """One part through an XML parser that knows no document type and no entity but the five of XML itself."""
        if not name.startswith("xl/") or ".." in name.split("/") or name not in self._names:
            raise NotRead(BROKEN)

        def refuse(*_: Any) -> None:
            raise NotRead(BROKEN)

        parser = expat.ParserCreate(namespace_separator=" ")
        parser.buffer_text = True
        parser.StartDoctypeDeclHandler = parser.EntityDeclHandler = parser.ExternalEntityRefHandler = refuse
        parser.StartElementHandler = lambda tag, given: start(tag.rpartition(" ")[2], {key.rpartition(" ")[2]: value for key, value in given.items()})
        parser.EndElementHandler = lambda tag: end(tag.rpartition(" ")[2])
        parser.CharacterDataHandler = data
        try:
            with self._zip.open(name) as part:
                while piece := part.read(_CHUNK):
                    self._left -= len(piece)
                    if self._left < 0:
                        raise NotRead(LARGE)
                    parser.Parse(piece, False)
            parser.Parse(b"", True)
        except (expat.ExpatError, zipfile.BadZipFile, zlib.error, EOFError, OSError, ValueError, RuntimeError, NotImplementedError) as exc:
            raise NotRead(BROKEN) from exc


def _nothing(*_: Any) -> None:
    pass


# ── what a cell shows ──────────────────────────────────────────────────────────────────────────────────────────────
_NO_FORM = re.compile(r'"[^"]*"|\\.|_.|\*.|\[[^\]]*\]')  # words, spaces and colours in a number's form
_DAYS, _TIMES = {*range(14, 18), 22, *range(27, 37), *range(50, 59)}, {*range(18, 22), 45, 46, 47}


def _kind_of(number: int, code: str) -> str:
    """"date", "time", "percent" or "" for a number's form."""
    said = _NO_FORM.sub("", code.split(";")[0]).lower()
    if number in _DAYS or re.search(r"[yd]", said) or re.fullmatch(r"m{3,5}", said.strip()):
        return "date"
    if number in _TIMES or re.search(r"[hs]", said):
        return "time"
    return "percent" if number in (9, 10) or "%" in said else ""


def _amount(value: Decimal) -> str:
    """At most 12 digits that count: a file keeps 0.1 + 0.2 as 0.30000000000000004."""
    if value == 0:
        return "0"
    places = 11 - value.adjusted()
    said = format(round(value, places) if places > 0 else value, "f")
    return said.rstrip("0").rstrip(".") if "." in said else said


def _shown(stored: str, kind: str, is_1904: bool) -> tuple[str, bool]:
    """A stored number as a reader of the sheet sees it, and whether it is an amount."""
    try:
        value = Decimal(stored)
        if not value.is_finite() or abs(value.adjusted()) > 30:
            return stored, True
    except InvalidOperation:
        return stored, False
    if kind in ("date", "time") and 0 <= value < 2_958_466:  # the year 9999
        days = int(value)
        moment = dt.timedelta(minutes=round(float(value - days) * 1_440))
        clock = f"{moment.days * 24 + moment.seconds // 3600:02}:{moment.seconds % 3600 // 60:02}"
        if kind == "time" and days == 0:
            return clock, False
        start = dt.date(1904, 1, 1) if is_1904 else dt.date(1899, 12, 30) if days >= 60 else dt.date(1899, 12, 31)  # Excel has a 29 February 1900
        return (start + dt.timedelta(days)).isoformat() + (f" {clock}" if moment else ""), False
    if kind == "percent":
        return f"{_amount(value * 100)}%", True
    return _amount(value), True


def _column(place: str) -> int:
    n = 0
    for c in place:
        if not "A" <= c <= "Z":
            break
        n = n * 26 + ord(c) - 64
        if n > MAX_COLUMN:
            raise NotRead(BROKEN)
    return n


def _whole(said: str | None, most: int) -> int:
    if said is None or not said.isascii() or not said.isdecimal() or len(said) > 9 or int(said) > most:
        raise NotRead(BROKEN)
    return int(said)


# ── the workbook ───────────────────────────────────────────────────────────────────────────────────────────────────
class _Texts:
    """The strings of a part whose entries are `entry`: what stands in their `t`, without the reading aid of East Asian text."""

    def __init__(self) -> None:
        self.found: list[str] = []
        self._pieces: list[str] = []
        self._is_text = False
        self._aside = 0

    def start(self, tag: str, _: dict[str, str]) -> None:
        self._aside += tag == "rPh"
        self._is_text = tag == "t" and not self._aside

    def end(self, tag: str) -> None:
        self._aside -= tag == "rPh"
        if tag == "si":
            self.found.append("".join(self._pieces)[:MAX_CELL])
            self._pieces = []
        self._is_text = False

    def data(self, said: str) -> None:
        if self._is_text:
            self._pieces.append(said)


class _Rows:
    """One sheet's rows, read as they come."""

    def __init__(self, sheet: Sheet, texts: Sequence[str], forms: Sequence[str], is_1904: bool, room: int) -> None:
        self.sheet, self._texts, self._forms, self._is_1904, self.room = sheet, texts, forms, is_1904, room
        self._hidden: list[tuple[int, int]] = []
        self._met: set[tuple[int, int]] = set()  # the hidden columns that hold something
        self._row = self._at = 0
        self._cells: dict[int, tuple[str, bool]] | None = None
        self._given: dict[str, str] = {}
        self._pieces: list[str] = []
        self._takes = ""  # "v" or "t" while its text comes
        self._aside = 0

    def start(self, tag: str, given: dict[str, str]) -> None:
        if tag == "col" and (_is_on(given.get("hidden")) or _is_zero(given.get("width"))):
            self._hidden.append((_whole(given.get("min"), MAX_ROW), _whole(given.get("max"), MAX_ROW)))
        elif tag == "row":
            self._row = _whole(given["r"], MAX_ROW) if "r" in given else self._row + 1
            self._at = 0
            is_hidden = _is_on(given.get("hidden")) or _is_zero(given.get("ht"))
            self.sheet.hidden_rows += is_hidden
            self._cells = None if is_hidden else {}
        elif tag == "c":
            self._at = _column(given["r"]) if "r" in given else self._at + 1
            self._given, self._pieces = given, []
        elif tag == "rPh":
            self._aside += 1
        elif tag in ("v", "t") and not self._aside:
            self._takes = tag
        elif tag == "mergeCell":
            if found := re.fullmatch(r"([A-Z]{1,3})(\d{1,7}):([A-Z]{1,3})(\d{1,7})", given.get("ref", "")):
                if len(self.sheet.joined) < MAX_PARTS:
                    self.sheet.joined.append((int(found[2]), int(found[4]), _column(found[1]), _column(found[3])))

    def data(self, said: str) -> None:
        if self._takes:
            self._pieces.append(said)

    def end(self, tag: str) -> None:
        if tag == self._takes:
            self._takes = ""
        elif tag == "rPh":
            self._aside -= 1
        elif tag == "c":
            self._cell("".join(self._pieces))
        elif tag == "row" and self._cells:
            self.sheet.rows.append(Row(self._row, self._cells))
            self._cells = None

    def _cell(self, stored: str) -> None:
        if self._cells is None or not stored.strip() or self._at < 1:
            return
        if hidden := next((span for span in self._hidden if span[0] <= self._at <= span[1]), None):
            self._met.add((self._at, 0))
            self.sheet.hidden_columns = len(self._met)
            return
        self.room -= 1
        if self.room < 0:
            raise NotRead(LARGE)
        kind = self._given.get("t", "n")
        if kind == "s":
            at = _whole(stored.strip(), 100_000_000)
            if at >= len(self._texts):
                raise NotRead(BROKEN)
            shown = self._texts[at], False
        elif kind == "b":
            shown = ("TRUE" if stored.strip() == "1" else "FALSE"), False
        elif kind == "n":
            style = _whole(self._given.get("s", "0"), 100_000_000)
            shown = _shown(stored.strip(), self._forms[style] if style < len(self._forms) else "", self._is_1904)
        else:  # a formula's text, a text in its cell, an error, a date in letters
            shown = stored[:MAX_CELL], False
        if shown[0].strip():
            self._cells[self._at] = shown


def _is_on(said: str | None) -> bool:
    return said in ("1", "true")


def _is_zero(said: str | None) -> bool:
    return said is not None and bool(re.fullmatch(r"0+(?:\.0+)?", said))


def workbook(data: bytes) -> tuple[list[Sheet], int]:
    """The sheets a reader of the file sees, and how many it hides."""
    parts = _Parts(data)
    listed: list[dict[str, str]] = []
    about = {"1904": False}

    def in_the_book(tag: str, given: dict[str, str]) -> None:
        if tag == "sheet":
            listed.append(given)
        elif tag == "workbookPr":
            about["1904"] = _is_on(given.get("date1904"))

    parts.read("xl/workbook.xml", in_the_book, _nothing, _nothing)
    places: dict[str, str] = {}

    def in_the_links(tag: str, given: dict[str, str]) -> None:
        if tag == "Relationship" and given.get("TargetMode") != "External" and given.get("Type", "").endswith("/worksheet"):
            target = given.get("Target", "")
            places[given.get("Id", "")] = target.removeprefix("/") if target.startswith("/") else f"xl/{target}"

    parts.read("xl/_rels/workbook.xml.rels", in_the_links, _nothing, _nothing)
    texts = _Texts()
    if parts.has("xl/sharedStrings.xml"):
        parts.read("xl/sharedStrings.xml", texts.start, texts.end, texts.data)
    forms = _forms(parts) if parts.has("xl/styles.xml") else []
    sheets, hidden, room = [], 0, MAX_CELLS
    for given in listed:
        if given.get("state", "visible") != "visible":
            hidden += 1
        elif given.get("id") in places:  # a sheet that is one chart has no rows
            rows = _Rows(Sheet(given.get("name", "")), texts.found, forms, about["1904"], room)
            parts.read(places[given["id"]], rows.start, rows.end, rows.data)
            sheets.append(rows.sheet)
            room = rows.room
    return sheets, hidden


def _forms(parts: _Parts) -> list[str]:
    """What kind of number each style of a cell shows."""
    codes: dict[int, str] = {}
    styles: list[int] = []
    inside = [False]

    def start(tag: str, given: dict[str, str]) -> None:
        if tag == "numFmt":
            codes[_whole(given.get("numFmtId"), 100_000)] = given.get("formatCode", "")[:200]
        elif tag == "cellXfs":
            inside[0] = True
        elif tag == "xf" and inside[0]:
            styles.append(_whole(given.get("numFmtId", "0"), 100_000))

    def end(tag: str) -> None:
        if tag == "cellXfs":
            inside[0] = False

    parts.read("xl/styles.xml", start, end, _nothing)
    return [_kind_of(n, codes.get(n, "")) for n in styles]


# ── a CSV file ─────────────────────────────────────────────────────────────────────────────────────────────────────
_AN_AMOUNT = re.compile(r"[-+(]?\s?\d[\d\s.,']*\)?\s?%?")
_A_DAY = re.compile(r"\d{1,4}([./-])\d{1,2}\1\d{1,4}")


def table(text: str) -> Sheet:
    """The rows of a CSV file; the mark between its cells is the one that stands most evenly in its first lines."""
    first = [line for line in text.split("\n")[:50] if line.strip()][:20]
    mark = max(",;\t|", key=lambda c: (min((line.count(c) for line in first), default=0) > 0, sum(line.count(c) for line in first)))
    csv.field_size_limit(1_000_000)
    sheet, room = Sheet("Table"), MAX_CELLS
    try:
        for n, given in enumerate(csv.reader(io.StringIO(text, newline=""), delimiter=mark), 1):
            cells = {at: (said[:MAX_CELL], bool(_AN_AMOUNT.fullmatch(said.strip())) and not _A_DAY.fullmatch(said.strip()))
                     for at, said in enumerate(given[:MAX_COLUMN], 1) if said.strip()}
            room -= len(cells)
            if room < 0:
                raise NotRead(LARGE)
            if cells:
                sheet.rows.append(Row(n, cells))
    except csv.Error:
        raise NotRead(BROKEN) from None
    return sheet


# ── the lines ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _reads_as_heading(row: Row, below: Sequence[Row]) -> bool:
    """Two cells or more, none an amount (a year is none), and as wide as half of what stands below it."""
    if len(row.cells) < 2 or any(is_amount and not re.fullmatch(r"(?:19|20)\d\d", said) for said, is_amount in row.cells.values()):
        return False
    return 2 * len(row.cells) >= max((len(other.cells) for other in below), default=0) and bool(below)


def _headings(sheet: Sheet, at: int) -> tuple[dict[int, str], int]:
    """Column → its heading, from the row `at` and those under it that the file's joined cells make a part of it; and how
    many rows that are."""
    top = sheet.rows[at]
    across = [(a, c, d) for a, _, c, d in sheet.joined if d > c]
    depth = 1
    while any(a == sheet.rows[at + depth - 1].number for a, _, _ in across) and at + depth < len(sheet.rows) - 1 and _reads_as_heading(sheet.rows[at + depth], sheet.rows[at + depth + 1:at + depth + 4]):
        depth += 1
    found: dict[int, list[str]] = {}
    for row in sheet.rows[at:at + depth]:
        shown = {column: said for column, (said, _) in row.cells.items()}
        for a, first, last in across:
            if a == row.number and first in shown:
                shown |= {column: shown[first] for column in range(first, min(last, first + 200) + 1)}
        for column, said in shown.items():
            found.setdefault(column, []).append(said)
    return {column: ", ".join(dict.fromkeys(said)) for column, said in found.items()}, depth if top.cells else 1


def lines(sheets: Sequence[Sheet], hidden: int, tidy: Callable[[str], str]) -> Iterator[tuple[str, bool]]:
    """The text, line by line, and whether a line begins a sheet. `tidy` takes hidden characters and line ends out."""
    if hidden:
        yield f"Left out because the file hides them: {hidden} sheet{'s' if hidden > 1 else ''}.", False
    for sheet in sheets:
        name = tidy(sheet.name) or "without a name"
        left = [f"{n} {word}{'s' if n > 1 else ''}" for n, word in ((sheet.hidden_rows, "row"), (sheet.hidden_columns, "column")) if n]
        yield f"Sheet: {name}" + (f" (left out because the file hides them: {' and '.join(left)})" if left else ""), True
        starts = _starts(sheet)
        headings: dict[int, str] = {}
        since, again, skip = 0, "", 0
        for at, row in enumerate(sheet.rows):
            if at in starts:
                found, skip = _headings(sheet, at)
                headings = {column: tidy(said) for column, said in found.items()}
                again, since = f"Sheet: {name}. Columns: {' | '.join(headings[c] for c in sorted(headings))}", 0
                yield again, False
                following = next((n for n in sorted(starts) if n > at), len(sheet.rows))
                yield f"Sheet: {name}, rows counted by code: {following - at - skip} filled rows under the heading \"{next(iter(headings[c] for c in sorted(headings)))}\"", False
            if skip:
                skip -= 1
                continue
            if again and since and since % REPEAT == 0:
                yield again, False
            since += 1
            said = [(headings.get(column, "")[:MAX_HEADING].rstrip(), tidy(value)) for column, (value, _) in sorted(row.cells.items())]
            yield " | ".join(f"{heading}: {value}" if heading else value for heading, value in said if value), False


def _starts(sheet: Sheet) -> set[int]:
    """The rows at which a heading begins: the first that reads as one, and one behind an empty row with amounts under it."""
    rows, found, last = sheet.rows, set(), -1
    for n, row in enumerate(rows):
        below = rows[n + 1:n + 21]
        if not found:
            if n < _SEARCHED and _reads_as_heading(row, below):
                found.add(n)
                last = n
        elif row.number > rows[n - 1].number + 1 and n > last + 1 and _reads_as_heading(row, below[:3]) and any(is_amount for other in below[:3] for _, is_amount in other.cells.values()):
            found.add(n)
            last = n
    return found
