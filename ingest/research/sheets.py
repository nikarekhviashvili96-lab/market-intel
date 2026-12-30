"""The text of a spreadsheet: an .xlsx workbook or a CSV file (the owner's order of 2026-12-30, point 3).

It is outside data like a PDF, so it is taken apart in the same process of its own (extract.py, which loads this file by its
path: it imports the standard library only). A register or a table of statistics becomes lines a session can search and quote:

- Each row is one line, its cells parted by " | " and each with its column's heading before it ("Licence: 12"), so that a
  figure read in the middle still says what it is. The sheet's name and its headings stand again every REPEAT rows.
- Under a heading code counts the filled rows and says so ("rows counted by code: 38"): a session need not read a register of
  thousands to say how many it lists.
- A formula counts by the value stored in the file, never calculated; a date is written as a date. A number is written as the
  sheet shows it: divided by a thousand for every comma behind its last digit place, times a hundred with "%", with the unit
  its form carries ("€", " bn") and the decimals shown. A form that cannot be read makes the cell "unreadable", said.
- Hidden sheets, rows, columns and cells are left out, and the text says how many. A cell that is cut says so, and never
  inside a number.
- The rows are counted without those of a total, a source or a note and a row of column numbers, and the count says so.
- Before anything is unpacked the number of parts and the size they say of themselves are limited, and what is really
  unpacked is counted against the same limit. Only parts under "xl/" are opened. A document type or an entity in the XML, a
  macro, a password and an old .xls are refused, each with its own reason (reader.WHY).

What it does not prove: that the first row that reads as a heading is one. A heading in several rows is put together only
where the file joins cells for it.
"""

from __future__ import annotations

import csv
import datetime as dt
import functools
import io
import re
import zipfile
import zlib
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass, field
from bisect import bisect_right
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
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
    hidden_cells: int = 0
    is_cut: bool = False  # a cell or a row was longer than is read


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
# The forms a file names by number only. Those with the currency of the reader's own country (5 to 8, 42, 44) show the
# number without it: which currency it would be the file does not say.
_BUILT_IN = {0: "General", 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 5: "#,##0;(#,##0)", 6: "#,##0;(#,##0)", 7: "#,##0.00;(#,##0.00)", 8: "#,##0.00;(#,##0.00)", 9: "0%", 10: "0.00%",
             11: "0.00E+00", 12: "# ?/?", 13: "# ??/??", 37: "#,##0;(#,##0)", 38: "#,##0;(#,##0)", 39: "#,##0.00;(#,##0.00)", 40: "#,##0.00;(#,##0.00)", 41: "#,##0;(#,##0)", 42: "#,##0;(#,##0)",
             43: "#,##0.00;(#,##0.00)", 44: "#,##0.00;(#,##0.00)", 48: "##0.0E+0", 49: "General"}
UNREADABLE, NO_DAY, CUT = "unreadable (the form of this number could not be read)", "unreadable (a date outside the calendar)", " [cut here]"
_COLOURS = re.compile(r"black|blue|cyan|green|magenta|red|white|yellow|color\s?\d+", re.IGNORECASE)


def _kind_of(number: int, code: str) -> str:
    """"date", "time" or "" for a number's form."""
    said = _NO_FORM.sub("", code.split(";")[0]).lower()
    if number in _DAYS or re.search(r"[yd]", said) or re.fullmatch(r"m{3,5}", said.strip()):
        return "date"
    if number in _TIMES or re.search(r"[hs]", said):
        return "time"
    return ""


def _amount(value: Decimal) -> str:
    """At most 12 digits that count: a file keeps 0.1 + 0.2 as 0.30000000000000004."""
    if value == 0:
        return "0"
    places = 11 - value.adjusted()
    said = format(round(value, places) if places > 0 else value, "f")
    return said.rstrip("0").rstrip(".") if "." in said else said


@functools.lru_cache(maxsize=1024)
def _parts_of(code: str) -> tuple[str, ...]:
    """The parts of a form, between the ";" that stand in no word and no bracket."""
    parts = [""]
    for piece in re.finditer(r'"[^"]*"|\\.|\[[^\]]*\]|;|.', code, re.DOTALL):
        if piece[0] == ";":
            parts.append("")
        else:
            parts[-1] += piece[0]
    return tuple(parts)


@functools.lru_cache(maxsize=1024)
def _hides(code: str) -> bool:
    return len(parts := _parts_of(code)) >= 3 and not any(part.strip() for part in parts)


def _formed(value: Decimal, code: str) -> str | None:
    """A number as its form shows it, without the marks between thousands; None for a form that cannot be read."""
    parts = _parts_of(code)
    part, is_second = parts[0], False
    if len(parts) > 1 and value < 0:
        part, value, is_second = parts[1], -value, True
    elif len(parts) > 2 and value == 0:
        part = parts[2]
    if part.strip().lower() in ("general", "@", ""):  # "@": a number in a cell for text shows as it was typed
        return _amount(-value if is_second else value) if part.strip() or len(parts) == 1 else None
    before, digits, after, at, percents = "", "", "", 0, 0
    part = re.sub(r"(?<=[#0?])(?:\\?[ \u00a0\u202f]|\" \")(?=[#0?])", "", part)  # a space between digits parts thousands
    while at < len(part):
        c = part[at]
        said, step = "", 1
        if c == '"':
            end = part.find('"', at + 1)
            if end < 0:
                return None
            said, step = part[at + 1:end], end - at + 1
        elif c == "\\":
            said, step = part[at + 1:at + 2], 2
        elif c in "_*":
            step = 2
        elif c == "[":
            end = part.find("]", at)
            inner = part[at + 1:end] if end > 0 else ""
            if end < 0 or not (inner.startswith("$") or _COLOURS.fullmatch(inner.strip())):
                return None  # a condition ("[>100]") chooses a part by rules of its own
            said, step = inner[1:].split("-")[0] if inner.startswith("$") else "", end - at + 1
        elif c in "0#?.,":
            if after:
                return None  # digits in two places
            digits += c
        elif c in "% -+()$:" or not c.isascii() and not c.isalnum():
            said = c
            percents += c == "%"
        else:
            return None  # "E+00", "?/?", "@", letters without quotation marks
        if digits and c not in "0#?.,":
            after += said
        else:
            before += said
        at += step
    if value == 0 and not re.search(r"[0#]", digits):
        return (before + after).strip()  # "-" for a zero
    if not re.search(r"[0#?]", digits) or digits.count(".") > 1:
        return None
    thousands = len(digits) - len(digits.rstrip(","))
    whole, _, decimals = digits.rstrip(",").partition(".")
    value = value * 100 ** percents / 1000 ** thousands
    places, forced = len(re.sub(r"[^0#?]", "", decimals)), len(re.sub(r"[^0#?]", "", decimals).rstrip("#?"))
    said = format(value.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP), "f")
    if places > forced:
        said = said[:len(said) - places + forced] + said[len(said) - places + forced:].rstrip("0")
    said = said.rstrip(".")
    if is_second and not re.search(r"[-(]", before):
        said = "-" + said  # red alone is no sign a text can show
    return (before + said + after).strip()


def _shown(stored: str, form: tuple[str, str], is_1904: bool) -> tuple[str, bool]:
    """A stored number as a reader of the sheet sees it, and whether it is an amount."""
    kind, code = form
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
        try:
            return (start + dt.timedelta(days)).isoformat() + (f" {clock}" if moment else ""), False
        except OverflowError:
            return NO_DAY, False  # the last days of the year 9999, counted from 1904
    try:
        said = _formed(value, code)
    except (InvalidOperation, ArithmeticError):
        said = None
    return (UNREADABLE, False) if said is None else (said, True)


def _cut(said: str) -> tuple[str, bool]:
    """A cell within its limit. Where it is cut it says so, and a number that stands at the cut goes whole: its other digits
    may stand behind it."""
    if len(said) <= MAX_CELL:
        return said, False
    kept = said[:MAX_CELL]
    if not said[MAX_CELL].isspace() and not kept[-1].isspace():
        kept = re.sub(r"\S+$", "", kept)
    return re.sub(r"(?:[-+(]?\d[\d.,']*\s*)+$", "", kept.rstrip()).rstrip() + CUT, True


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
            self.found.append("".join(self._pieces)[:MAX_CELL + 1])  # one more: the cell that uses it says that it is cut
            self._pieces = []
        self._is_text = False

    def data(self, said: str) -> None:
        if self._is_text:
            self._pieces.append(said)


class _Rows:
    """One sheet's rows, read as they come."""

    def __init__(self, sheet: Sheet, texts: Sequence[str], forms: Sequence[tuple[str, str]], is_1904: bool, room: int) -> None:
        self.sheet, self._texts, self._forms, self._is_1904, self.room = sheet, texts, forms, is_1904, room
        self._is_closed = False  # the sheet shows no row that does not say its own height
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
        elif tag == "sheetFormatPr":
            self._is_closed = _is_on(given.get("zeroHeight"))
        elif tag == "row":
            self._row = _whole(given["r"], MAX_ROW) if "r" in given else self._row + 1
            self._at = 0
            is_hidden = _is_on(given.get("hidden")) or _is_zero(given.get("ht")) or self._is_closed and "ht" not in given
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
        kind, style = self._given.get("t", "n"), _whole(self._given.get("s", "0"), 100_000_000)
        form = self._forms[style] if style < len(self._forms) else ("", "General")
        if _hides(form[1]):  # ";;;": the cell shows nothing
            self.sheet.hidden_cells += 1
            return
        if kind == "s":
            at = _whole(stored.strip(), 100_000_000)
            if at >= len(self._texts):
                raise NotRead(BROKEN)
            shown = self._texts[at], False
        elif kind == "b":
            shown = ("TRUE" if stored.strip() == "1" else "FALSE"), False
        elif kind == "n":
            shown = _shown(stored.strip(), form, self._is_1904)
        else:  # a formula's text, a text in its cell, an error, a date in letters
            shown = stored, False
        said, is_cut = _cut(shown[0])
        self.sheet.is_cut |= is_cut
        if said.strip():
            self._cells[self._at] = said, shown[1] and not is_cut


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


def _forms(parts: _Parts) -> list[tuple[str, str]]:
    """What each style of a cell shows a number as: "date", "time" or "", and the form itself."""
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
    return [(_kind_of(n, codes.get(n, "")), codes.get(n) or _BUILT_IN.get(n, "General")) for n in styles]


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
        # strict: a quotation mark that is never closed would take every row behind it into one cell
        for n, given in enumerate(csv.reader(io.StringIO(text, newline=""), delimiter=mark, strict=True), 1):
            cells = {}
            for at, said in enumerate(given[:MAX_COLUMN], 1):
                if said.strip():
                    kept, is_cut = _cut(said)
                    sheet.is_cut |= is_cut
                    cells[at] = kept, not is_cut and bool(_AN_AMOUNT.fullmatch(said.strip())) and not _A_DAY.fullmatch(said.strip())
            sheet.is_cut |= len(given) > MAX_COLUMN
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


# A total is a cell of that word alone ("Total", "Итого:"): "Sum Bank" is a bank. A source or a note begins with its word and ":"
_TOTAL = re.compile(r"(?:(?:sub|grand\s+)?totals?|sum|in\s+total|итого|всего|барлығы|jami|жами|სულ|ჯამი)\s*:?\s*", re.IGNORECASE)
_NOTE = re.compile(r"\*|(?:sources?|notes?|footnotes?|источники?|примечани[ея]|дереккөз|manba|წყარო|შენიშვნა)\s*(?::|$)", re.IGNORECASE)
_LISTED = 40  # headings a count names


def _short(heading: str) -> str:
    """A heading before a value, within MAX_HEADING; where it is cut, the unit at its end stays ("…, thousand euros")."""
    if len(heading) <= MAX_HEADING:
        return heading
    unit = found[0] if (found := re.search(r"[,(][^,(]{1,30}$", heading)) else ""
    return heading[:MAX_HEADING - len(unit) - 1].rstrip(" ,(") + "…" + unit


def _not_counted(rows: Sequence[Row], width: int) -> list[tuple[int, str]]:
    """The rows under a heading that are none of the list: the numbers of its columns, a total, a source or a note."""
    found = {"row{s} of column numbers": 0, "row{s} of a total": 0, "row{s} of a source or a note": 0}
    for n, row in enumerate(rows):
        said = [value.strip() for _, (value, _) in sorted(row.cells.items())]
        if n == 0 and width >= 3 and len(said) == width and said == [str(i) for i in range(1, width + 1)]:
            found["row{s} of column numbers"] += 1
        elif _TOTAL.fullmatch(said[0]):
            found["row{s} of a total"] += 1
        elif _NOTE.match(said[0]) and len(said) <= 2:
            found["row{s} of a source or a note"] += 1
    return [(n, what.format(s="s" if n > 1 else "")) for what, n in found.items() if n]


def _joined_down(sheet: Sheet) -> dict[int, dict[int, tuple[str, bool]]]:
    """Row → column → the cell that the file joins down into it: a name that stands once for several rows."""
    at = {row.number: row for row in sheet.rows}
    found: dict[int, dict[int, tuple[str, bool]]] = {}
    room = 200_000
    for first, last, column, _ in sheet.joined:
        if last > first and first in at and column in at[first].cells:
            for number in range(first + 1, min(last, first + room) + 1):
                room -= 1
                if number in at:
                    found.setdefault(number, {})[column] = at[first].cells[column]
    return found


def lines(sheets: Sequence[Sheet], hidden: int, tidy: Callable[[str], str]) -> Iterator[tuple[str, bool]]:
    """The text, line by line, and whether a line begins a sheet. `tidy` takes hidden characters and line ends out."""
    if hidden:
        yield f"Left out because the file hides them: {hidden} sheet{'s' if hidden > 1 else ''}.", False
    for sheet in sheets:
        name = tidy(sheet.name) or "without a name"
        left = [f"{n} {word}{'s' if n > 1 else ''}" for n, word in ((sheet.hidden_rows, "row"), (sheet.hidden_columns, "column"), (sheet.hidden_cells, "cell")) if n]
        yield f"Sheet: {name}" + (f" (left out because the file hides them: {' and '.join(left)})" if left else ""), True
        starts, down = sorted(_starts(sheet)), _joined_down(sheet)
        begins = set(starts)
        headings: dict[int, str] = {}
        short: dict[int, str] = {}
        since, again, skip = 0, "", 0
        for at, row in enumerate(sheet.rows):
            if at in begins:
                found, skip = _headings(sheet, at)
                headings = {column: tidy(said) for column, said in found.items()}
                short = {column: _short(said) for column, said in headings.items()}
                over = sheet.rows[at - 1] if at and len(sheet.rows[at - 1].cells) == 1 and row.number - sheet.rows[at - 1].number <= 2 else None
                above = tidy(next(iter(over.cells.values()))[0]) if over else ""
                again, since = f"Sheet: {name}. Columns: {' | '.join(headings[c] for c in sorted(headings))}" + (f". Above the table: {above}" if above and len(above) <= 120 else ""), 0
                yield again, False
                place = bisect_right(starts, at)
                following = starts[place] if place < len(starts) else len(sheet.rows)
                out = _not_counted(sheet.rows[at + skip:following], len(headings))
                named = [f'"{headings[c]}"' for c in sorted(headings)]
                yield (f"Sheet: {name}, rows counted by code: {following - at - skip - sum(n for n, _ in out)} filled rows under the heading{'s' if len(named) > 1 else ''} "
                       + ", ".join(named[:_LISTED]) + (f" and {len(named) - _LISTED} more" if len(named) > _LISTED else "")
                       + (f" (not counted: {', '.join(f'{n} {what}' for n, what in out)})" if out else "")), False
            if skip:
                skip -= 1
                continue
            if again and since and since % REPEAT == 0:
                yield again, False
            since += 1
            cells = {**down.get(row.number, {}), **row.cells} if headings else row.cells
            said = [(short.get(column, "") if headings else "", tidy(value)) for column, (value, _) in sorted(cells.items())]
            yield " | ".join(f"{heading}: {value}" if heading else value for heading, value in said if value), False


def _starts(sheet: Sheet) -> set[int]:
    """The rows at which a heading begins: the first that reads as one, and one behind an empty row with amounts under it."""
    rows, found, last = sheet.rows, set(), -1
    for n, row in enumerate(rows):
        below = rows[n + 1:n + 21]
        if not found:
            # a title of two cells over a wider row of headings is no heading, unless the file joins its cells over them
            is_title = n + 1 < len(rows) and len(rows[n + 1].cells) > len(row.cells) and _reads_as_heading(rows[n + 1], rows[n + 2:n + 22]) \
                and not any(a == row.number and d > c for a, _, c, d in sheet.joined)
            if n < _SEARCHED and _reads_as_heading(row, below) and not is_title:
                found.add(n)
                last = n
        elif row.number > rows[n - 1].number + 1 and n > last + 1 and _reads_as_heading(row, below[:3]) and any(is_amount for other in below[:3] for _, is_amount in other.cells.values()):
            found.add(n)
            last = n
    return found
