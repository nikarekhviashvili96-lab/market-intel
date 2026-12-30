"""The text of one document (ADR-0116 §3): cleaned lines, its title, its outline and its links, each with its place.

A page or a PDF is outside data that a large library takes apart, so it is read in a process of its own (copied from
`ingest/newsletter_pdf.py`, which stays as it is): only there can the time limit really stop it and memory be limited.
The process gets the bytes and nothing else, no secret from the environment. This file is also that process's program
(run by its path), so it imports the standard library and pypdf only, and sheets.py beside it for a spreadsheet.

- Hidden and control characters are taken out here, once: what a session reads, quotes and searches is the same text.
- What a page hides from its reader (`hidden`, `display:none`, a size of zero, scripts, comments) is left out. Text
  hidden in other ways, such as white on white or by a style sheet, is not recognised.
- A PDF's text comes without its layout, so a grid's cells cannot be told apart: such stretches are marked
  (`table_stretches`), the reader says so and the check lets no quotation rest on one. A page's table is legible (its
  cells are parted by " | ") and is not marked.
- A PDF with no text at all, with a password or with too many pages is not read; no picture is ever read, and no other
  program is started for one.
- The memory limit exists on Linux only, where CI and the real runs are. On Windows and macOS only the time limit and
  pypdf's own limits on a stream's size hold.
"""

from __future__ import annotations

import bisect
import io
import json
import os
import re
import signal
import subprocess
import sys
import unicodedata
from html.parser import HTMLParser
from typing import Any

MAX_TEXT = 3_000_000  # characters of a document; the rest is cut and the reader says so
MAX_PAGES = 1_500
PDF_SECONDS = 300.0  # the owner's order of 2026-12-27; the reader gives no more than its session has left (reader._taken_apart)
HTML_SECONDS = 30.0  # plain text too
SHEET_SECONDS = 120.0  # an .xlsx workbook or a CSV file
MAX_MEMORY = 1_500_000_000  # bytes of address space of the reading process; on Linux, where the run is
MAX_TITLE = 200
MAX_ENTRY = 100  # characters of an outline entry and of a link's words
MAX_ENTRIES = 20_000  # of the outline, and of the links
_PATTERN_LINE = 300  # characters of a line the heading patterns see
_MAX_ADDRESS = 1_000

_KEPT_ENVIRONMENT = ("SYSTEMROOT", "PATH", "LD_LIBRARY_PATH")  # what Python itself needs to start


class NoText(Exception):
    """The document could not be read. The text of this error is one of our own words, never one of the document."""


class TimeOver(NoText):
    pass


def seconds_for(kind: str) -> float:
    return PDF_SECONDS if kind == "pdf" else SHEET_SECONDS if kind in ("xlsx", "csv") else HTML_SECONDS


def _run(command: list[str], data: bytes, environment: dict[str, str], seconds: float) -> bytes:
    """The program's answer. At the time limit it is killed: on Linux and macOS with everything it started, which stands in
    a group of its own; on Windows only the process itself (it starts no other: see `_pdf`)."""
    with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=environment,
                          start_new_session=sys.platform != "win32") as process:
        try:
            answer, _ = process.communicate(data, timeout=seconds)
        except BaseException:
            if sys.platform != "win32":
                os.killpg(process.pid, signal.SIGKILL)
            process.kill()
            raise
    if process.returncode:
        raise subprocess.CalledProcessError(process.returncode, command[0])
    return answer


def extract(data: bytes, kind: str, charset: str | None, seconds: float) -> dict[str, Any]:
    """The document's text as `take_apart` gives it, made in a process of its own."""
    environment = {name: os.environ[name] for name in _KEPT_ENVIRONMENT if name in os.environ}
    command = [sys.executable, "-I", os.path.abspath(__file__), str(MAX_MEMORY), kind, charset or ""]
    try:
        found = json.loads(_run(command, data, environment, seconds))
    except subprocess.TimeoutExpired:
        raise TimeOver("time") from None
    except (OSError, subprocess.CalledProcessError, ValueError):
        raise NoText("stopped") from None
    if "reason" in found:
        raise NoText(found["reason"])
    return found


def take_apart(data: bytes, kind: str, charset: str | None) -> dict[str, Any]:
    """{"title", "language", "text", "is_cut", "outline": [[place, words]], "links": [[place, address, words]], "base",
    "empty_pages", "tables": [[from, to]]}, or {"reason"}."""
    try:
        found = _sheets(data, kind, charset) if kind in ("xlsx", "csv") else _pdf(data) if kind == "pdf" else _html(_decoded(data, charset)) if kind == "html" else _plain(_decoded(data, charset))
    except NoText as exc:
        return {"reason": str(exc)}
    except Exception as exc:  # noqa: BLE001 — a broken file can make a parser raise anything
        return {"reason": type(exc).__name__}
    if not any(c.isalnum() for c in found["text"]):
        return {"reason": "no text"}
    return found


# ── characters ─────────────────────────────────────────────────────────────────────────────────────────────────────
_LINE_ENDS = dict.fromkeys("\n\r\x0b\x0c\x85\u2028\u2029", "\n")
# Seen as nothing, though Unicode does not call them format characters
_BLANK = frozenset("\u034f\u115f\u1160\u17b4\u17b5\u2800\u3164\uffa0")


def _kept(c: str) -> str:
    if c in _LINE_ENDS:
        return "\n"
    if c.isspace():
        return " "
    if unicodedata.category(c) in ("Cc", "Cf", "Cs", "Co", "Cn") or c in _BLANK:
        return ""  # zero-width, direction marks, tags, soft hyphens, private letters
    return "" if "\ufe00" <= c <= "\ufe0f" or "\U000e0100" <= c <= "\U000e01ef" else c  # variation selectors


def clean(text: str) -> str:
    """The text without hidden and control characters, letters with their marks in one form. Line ends stay."""
    text = text.replace("\r\n", "\n")
    text = text.translate({ord(c): _kept(c) for c in set(text)})
    marks = "".join(c for c in set(text) if unicodedata.combining(c))
    if marks:  # a letter under thousands of marks takes hours to bring into one form
        text = re.sub(f"([{marks}]{{8}})[{marks}]+", r"\1", text)
    return unicodedata.normalize("NFC", text)


def _spaced(text: str) -> str:
    return " ".join(text.split())


_CHARSET = re.compile(r"utf-?(?:8|16|32)(?:-?[lb]e)?|(?:iso-?)?8859-?\d{1,2}|(?:windows|cp|ibm)-?\d{3,4}|koi8-[rut]|latin-?\d|(?:us-)?ascii"
                      r"|gb(?:2312|k|18030)|big5|euc-(?:jp|kr)|shift_jis|tis-620|mac-cyrillic")
_NAMED = re.compile(rb"<meta[^>]{0,300}?charset\s{0,5}=\s{0,5}[\"']?\s{0,5}([a-zA-Z0-9_-]{1,40})", re.IGNORECASE)
_MARKS = ((b"\xef\xbb\xbf", "utf-8"), (b"\xff\xfe\x00\x00", "utf-32"), (b"\x00\x00\xfe\xff", "utf-32"), (b"\xff\xfe", "utf-16"),
          (b"\xfe\xff", "utf-16"))


def _decoded(data: bytes, charset: str | None) -> str:
    """By the mark at the start, the site's word, the page's own word, else UTF-8. Only ordinary letter tables: Python
    also knows some that run through escapes."""
    marked = next((name for mark, name in _MARKS if data.startswith(mark)), None)
    named = _NAMED.search(data[:4_096])
    for name in (marked, charset, named and named[1].decode("ascii"), "utf-8"):
        if name and _CHARSET.fullmatch(name.lower()):
            try:
                return data.decode(name, errors="replace")
            except LookupError:
                continue
    raise NoText("letters")


# ── the outline ────────────────────────────────────────────────────────────────────────────────────────────────────
_WORDS = (
    # English, French, German, Spanish, Portuguese, Italian, Romanian
    "article|art\\.|section|sec\\.|chapter|part|title|annex|appendix|schedule|principle|chapitre|annexe|titre|artikel|kapitel|abschnitt|anhang"
    "|artículo|capítulo|sección|título|anexo|artigo|secção|seção|articolo|capo|sezione|titolo|allegato|articolul|capitolul|secțiunea|titlul|anexa"
    # South Slavic, Albanian, Turkish, Azerbaijani, Indonesian
    "|članak|član|poglavlje|prilog|neni|kreu|shtojca|madde|bölüm|kısım|ek|maddə|fəsil|bölmə|əlavə|pasal|bab|lampiran"
    # Russian, Ukrainian, Kyrgyz, Tajik, Georgian, Armenian
    "|статья|ст\\.|глава|раздел|часть|приложение|стаття|розділ|додаток|берене|бөлүм|тиркеме|моддаи|боби|замимаи"
    "|მუხლი|თავი|კარი|ნაწილი|დანართი|հոդված|գլուխ|բաժին|հավելված")
_AFTER = "модда|боб|бўлим|илова|бап|тарау|бөлім|қосымша|modda|bob|boʻlim|bo'lim|ilova|зүйл|бүлэг|хавсралт|madde|maddə"
_NUMBER = r"(?:\d{1,4}(?:[-.^]\d{1,3}){0,3}[⁰¹²³⁴-⁹]{0,3}[a-z]?|[ivxlc]{1,8}|[a-zа-яა-ჰ])(?![^\W_])"
_HEADING = re.compile(
    rf"(?:(?:{_WORDS}|§{{1,2}})(?=[\s\d])\s?(?:no\.?\s|№\s?)?{_NUMBER}|{_NUMBER}\s?-?\s?(?:{_AFTER})(?!\w)"
    r"|(?:annex|appendix|приложение|დანართი|додаток)$)"
    r"(?!\s?(?:,|;|\(\d|(?:of|and|or|to|shall|may|is|are|и|или|და|ან)(?!\w)))", re.IGNORECASE)


def is_heading(line: str) -> bool:
    """The line begins as an article, a chapter, an annex or the like, in one of the listed languages. "Article 5 of the
    Law" is a reference."""
    return bool(_HEADING.match(line[:_PATTERN_LINE]))


def _outline(text: str, known: set[int]) -> list[list[Any]]:
    """The lines at the known places and those that read as a heading."""
    found: list[list[Any]] = []
    at = 0
    for line in text.split("\n"):
        if line and (at in known or is_heading(line)):
            found.append([at, line[:MAX_ENTRY]])
            if len(found) >= MAX_ENTRIES:
                break
        at += len(line) + 1
    return found


def _document(text: str, outline: list[list[Any]], *, title: str = "", language: object = None, links: list[list[Any]] | None = None,
              base: str | None = None, is_cut: bool = False, empty_pages: int = 0, tables: list[list[int]] | None = None) -> dict[str, Any]:
    stated = language if isinstance(language, str) and re.fullmatch(r"[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}", language) else None
    return {"title": _spaced(clean(title))[:MAX_TITLE].rstrip(), "language": stated, "text": text, "is_cut": is_cut, "outline": outline,
            "links": links or [], "base": base, "empty_pages": empty_pages, "tables": tables or []}


def _lines(text: str) -> str:
    return "\n".join(line for line in map(_spaced, clean(text).split("\n")) if line)


def _plain(text: str) -> dict[str, Any]:
    lines = _lines(text)
    return _document(lines[:MAX_TEXT], _outline(lines[:MAX_TEXT], set()), is_cut=len(lines) > MAX_TEXT)


# ── a page ─────────────────────────────────────────────────────────────────────────────────────────────────────────
_TO_ITS_END = {"script", "style", "template", "noscript", "iframe", "select", "textarea"}  # hidden to its own end tag
_NEVER_SHOWN = {"object", "svg", "canvas", "audio", "video"}  # hidden like a block with `hidden`
_VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
_BLOCKS = {"address", "article", "aside", "blockquote", "body", "caption", "center", "dd", "details", "dialog", "dir", "div", "dl", "dt",
           "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "legend", "li",
           "main", "menu", "nav", "ol", "p", "pre", "section", "summary", "table", "tbody", "tfoot", "thead", "tr", "ul", "br"}
_HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
# The standard's lists, for `_Open` (HTML, "Parsing HTML documents", 13.2.4.2, 13.2.6.4.7 and 13.2.6.5; written from memory, then
# compared with the parser `parse5` on random pages: PLAN-0016, deviations)
_FORMATTING = {"a", "b", "big", "code", "em", "font", "i", "nobr", "s", "small", "strike", "strong", "tt", "u"}
_CELLS = {"td", "th", "caption"}
_ROWS = ("tbody", "thead", "tfoot")
_TABLE_PARTS = {*_CELLS, *_ROWS, "tr", "colgroup"}
_HTML_AGAIN = ("foreignobject", "desc", "title", "annotation-xml", "mi", "mo", "mn", "ms", "mtext")  # inside a drawing or a formula
_MARKED = {*_CELLS, "object", "marquee", "applet"}  # bold and the like from outside does not go on in these
_SCOPE = ("table", *_MARKED, *_HTML_AGAIN)  # an end tag does not reach over these
_STOPS = (_BLOCKS - {"br"}) | _MARKED | {"button", "colgroup", "hgroup", "search", "listing", "xmp", *_HTML_AGAIN}
_NOT_FOREIGN = {"b", "big", "blockquote", "center", "code", "dd", "div", "dl", "dt", "em", *_HEADINGS, "i", "li", "listing", "menu", "nobr",
                "ol", "p", "pre", "ruby", "s", "small", "span", "strong", "strike", "sub", "sup", "table", "tt", "u", "ul", "var",
                "body", "br", "embed", "head", "hr", "img", "meta"}
_HIDDEN_STYLE = re.compile(r"(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|opacity\s*:\s*0?\.?0*\s*(?:!|;|$)"
                           r"|font-size\s*:\s*0*\.?0*\s*(?:px|pt|r?em|%)?\s*(?:!|;|$))", re.IGNORECASE)
_COMMENT_AT_ONCE, _COMMENT_END = re.compile(r"<!---?>"), re.compile(r"--!?>")
_TAG_IN_IT = re.compile(r"</?[a-zA-Z]")
_STANDARD =re.compile(r"""doctype\s+html\s*$|doctype\s+html\s+public\s+["']-//w3c//dtd x?html (?:4\.01|1\.[01]).*w3\.org/tr/""", re.IGNORECASE | re.DOTALL)
_RAISED = str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")


class _Enough(Exception):
    pass


class _Open:
    """The tags that are open, and which of them are hidden. An end tag, or a start tag before which a page may leave an
    end out, closes what a browser would close by the HTML standard's rules, so that a stray or a missing end does not show
    what the page hides. Not every detail of the rules is here (a drawing with broken tags inside, for one); on random
    broken pages far more is hidden by mistake than shown."""

    def __init__(self) -> None:
        self._names: list[str] = []
        self._places: dict[str, list[int]] = {}  # name → where it stands; "*" → the blocks
        self.hidden: set[int] = set()
        self._later: list[tuple[str, bool]] = []  # bold and the like that was cut off, with "is hidden": goes on with the next text
        self._outside: dict[int, list[tuple[str, bool]]] = {}  # place of a table's cell → what `_later` held before it
        self.is_standard = False  # by the page's first line; in an old page a table stands inside its paragraph

    def last(self, *names: str) -> int:
        return max((self._places[name][-1] for name in names if self._places.get(name)), default=-1)

    def is_foreign(self) -> bool:
        """In a drawing or a formula, not in a part of it that holds a page's text."""
        return self.last("svg", "math") > self.last(*_HTML_AGAIN)

    def add(self, tag: str, is_hidden: bool) -> None:
        if tag in _HTML_AGAIN and self.last("svg", "math") < 0:
            tag = f"html:{tag}"  # an unknown word there, with no rule of its own
        at = len(self._names)
        self._names.append(tag)
        for name in (tag, "*") if tag in _STOPS else (tag,):
            self._places.setdefault(name, []).append(at)
        if is_hidden:
            self.hidden.add(at)
        if tag in _MARKED:
            self._outside[at], self._later = self._later, []

    def _cut(self, at: int, closed: int = -1) -> None:
        """Everything from this place on ends. Bold text and the like goes on behind the end of its paragraph, to its own
        end or to that of a table's cell."""
        again: list[tuple[str, bool]] = []
        for place, name in enumerate(self._names[at:], at):
            if place in self._outside:
                self._later = self._outside[place]
                break
            if name in _FORMATTING and place != closed:
                again.append((name, place in self.hidden))
        self._later = again + self._later
        if not self.hidden and not any(is_hidden for _, is_hidden in self._later):
            self._later = self._later[-20:]  # nothing hidden depends on the older ones, and some pages never close one
        while len(self._names) > at:
            name, place = self._names.pop(), len(self._names)
            self.hidden.discard(place)
            self._outside.pop(place, None)
            for key in (name, "*"):
                if self._places.get(key) and self._places[key][-1] >= place:
                    self._places[key].pop()

    def go_on(self) -> None:
        """Before a text and before a tag that is no block: what was cut off is open again."""
        later, self._later = self._later, []
        for name, is_hidden in later:
            self.add(name, is_hidden)

    def _leave_drawing(self) -> None:
        """A tag that has no place in a drawing or a formula ends it, up to a part of it that holds a page's text."""
        if self.is_foreign():
            self._cut(self._drawing())

    def _drawing(self) -> int:
        around = self.last(*_HTML_AGAIN)
        return min(at for name in ("svg", "math") for at in self._places.get(name, []) if at > around)

    def start(self, tag: str) -> bool:
        """What ends before this start tag; whether the tag counts at all."""
        if self.is_foreign():
            if tag not in _NOT_FOREIGN:
                return True
            self._leave_drawing()
        if tag in ("head", "body") or tag in _VOID and tag != "hr":
            return True
        table = self.last("table")
        if tag in _TABLE_PARTS:
            if table < 0:
                return False
            around = () if tag in ("tbody", "thead", "tfoot", "caption", "colgroup") else _ROWS if tag == "tr" else (*_ROWS, "tr")
            self._cut(max(table, self.last(*around)) + 1)
            if tag in ("tr", "td", "th") and self.last(*_ROWS) < table:
                self.add("tbody", False)  # what the page left out stands there all the same
            if tag in ("td", "th") and self.last("tr") < table:
                self.add("tr", False)
            return True
        if tag == "table" and table > self.last(*_CELLS):
            self._cut(table)  # a table stands in another one only in a cell of it
        if tag in ("li", "dt", "dd"):
            same = self.last("li") if tag == "li" else self.last("dt", "dd")
            if same >= 0 and all(name in ("address", "div", "p") or name not in _STOPS for name in self._names[same + 1:]):
                self._cut(same)
        if tag in _BLOCKS and tag != "br" and (tag != "table" or self.is_standard) and (at := self.last("p")) > self.last(*_SCOPE, "button"):
            self._cut(at)
        if tag in _HEADINGS and self._names and self._names[-1] in _HEADINGS:
            self._cut(len(self._names) - 1)
        if tag in ("a", "button", "nobr"):
            self.end(tag)
        if tag not in _STOPS or tag == "button" or tag in _MARKED:
            self.go_on()
        return True

    def end(self, tag: str) -> None:
        if tag in ("p", "br"):
            self._leave_drawing()
        if tag in _HTML_AGAIN and self.last(tag) < 0:
            tag = f"html:{tag}"
        if self.is_foreign() and self.last(tag) >= self._drawing():
            self._cut(self.last(tag))  # there every end tag reaches over everything
            return
        for n in range(len(self._later) - 1, -1, -1):
            if self._later[n][0] == tag:
                del self._later[n]
                return
        at = self.last(*_HEADINGS) if tag in _HEADINGS else self.last(tag)
        if at < 0:
            return  # it ends nothing
        if tag in _TABLE_PARTS or tag == "table":
            if at >= self.last("table"):
                self._cut(at)
            return
        if at < self.last(*_SCOPE, *{"p": ("button",), "li": ("ol", "ul")}.get(tag, ())):
            return
        blocks = self._places.get("*", [])
        inside = len(blocks) - bisect.bisect_right(blocks, at)
        if tag == "form" and at < len(self._names) - 1:
            self._drop(tag, at)
            if at in self.hidden:  # what stands in it stays in it
                self.hidden.remove(at)
                self.hidden.add(at + 1)
        elif tag in _BLOCKS or tag in _MARKED or tag == "button" or not inside:
            self._cut(at, closed=at)
        elif tag in _FORMATTING and inside <= 6:  # a browser gives up at eight blocks
            self._drop(tag, at)
            self.hidden.discard(at)

    def _drop(self, tag: str, at: int) -> None:
        self._names[at] = ""
        self._places[tag].pop()


class _Page(HTMLParser):
    """Reads tags one after another and builds no tree, so that no nesting is too deep for it."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.title, self.language, self.base = "", None, None
        self.pieces: list[str] = []
        self.size = 0
        self.headings: set[int] = set()
        self.links: list[list[Any]] = []
        self._open = _Open()
        self._until: list[str] = []  # the tags of _TO_ITS_END we are in; "" has no end: the rest of the page is left out
        self._line_is_empty, self._space = True, False
        self._in_title = self._has_title = False
        self._link: list[Any] | None = None

    # what is written
    def _write(self, text: str) -> None:
        if self.size + len(text) > MAX_TEXT:
            self.pieces.append(text[:MAX_TEXT - self.size])
            raise _Enough
        self.pieces.append(text)
        self.size += len(text)

    def _new_line(self) -> None:
        if not self._line_is_empty:
            self._write("\n")
        self._line_is_empty, self._space = True, False

    def _say(self, raw: str) -> None:
        said = _spaced(raw)
        if said:
            if not self._line_is_empty and (self._space or raw[0].isspace()):
                self._write(" ")
            if self._link is not None and self._link[0] is None:
                self._link[0] = self.size
            if self._open.last("sup") >= 0 and said.isdecimal() and said.isascii():
                said = said.translate(_RAISED)  # article 15¹ is not article 151
            self._write(said)
            self._line_is_empty = False
            if self._link is not None and len(self._link[2]) < MAX_ENTRY:
                self._link[2] = f"{self._link[2]} {said}".strip()[:MAX_ENTRY]
        self._space = raw[-1].isspace() if said else self._space or bool(raw)

    # what is read
    def handle_decl(self, decl: str) -> None:
        self._open.is_standard = self._open.is_standard or not self.pieces and bool(_STANDARD.match(decl))

    def parse_comment(self, i: int, report: int = 1) -> int:
        """As a browser reads it: "--!>" ends a comment too, and one without an end goes on to the end of the page."""
        end = _COMMENT_AT_ONCE.match(self.rawdata, i) or _COMMENT_END.search(self.rawdata, i + 4)
        return end.end() if end else len(self.rawdata)

    def parse_endtag(self, i: int) -> int:
        """"</ div>" ends nothing: a browser takes it for a comment, in a script for a part of it."""
        after = self.rawdata[i + 2:i + 3]
        if after.isascii() and after.isalpha() or not after:
            return super().parse_endtag(i)
        if self.cdata_elem:
            return i + 2
        return self.rawdata.find(">", i) + 1 or len(self.rawdata)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        """"<div/>" opens a div: a browser does not see the slash, but in a drawing or a formula."""
        if tag in ("svg", "math") or self._open.last("svg", "math") >= 0 and tag in ("style", "script", "title"):
            return
        self.handle_starttag(tag, attrs)
        if tag in self.CDATA_CONTENT_ELEMENTS:
            self.set_cdata_mode(tag)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self._until:
            if self._until[-1] in ("select", "template") and (tag in _TO_ITS_END and tag != "select" or tag == "title"):
                self._until.append(tag)
            return
        if self._in_title:
            return
        counts = tag == "html" or self._open.start(tag)
        given = {name: value or "" for name, value in reversed(attrs)}
        is_drawn = self._open.last("svg", "math") >= 0
        if tag == "title" and not is_drawn:
            if self._has_title or self._open.hidden:
                self._until = [tag]
            else:
                self._in_title = self._has_title = True
            return
        if tag in _TO_ITS_END and (tag in ("script", "style") or not self._open.is_foreign()):
            self._until = [tag]
            return
        if tag not in _VOID and tag not in ("html", "head", "body") and counts:
            was_hidden = bool(self._open.hidden)
            is_hidden = (tag in _NEVER_SHOWN or tag in _TO_ITS_END or tag == "title" or "hidden" in given
                         or bool(_HIDDEN_STYLE.search(given.get("style", "")[:2_000])))
            self._open.add(tag, is_hidden)
            if is_hidden and not was_hidden and tag in _BLOCKS:
                self._new_line()
        if self._open.hidden:
            return
        if tag == "html":
            self.language = given.get("lang") or given.get("xml:lang")
        if tag == "base" and self.base is None and "href" in given:
            self.base = given["href"][:_MAX_ADDRESS]
        if tag in _BLOCKS:
            self._new_line()
        if tag in ("td", "th") and not self._line_is_empty:
            self._write(" | ")  # "12" and "500" in two cells are not the number 12 500
            self._space = False
        if tag in _HEADINGS:
            self.headings.add(self.size)
        if tag == "a":
            self._end_link()
            if 0 < len(given.get("href", "")) <= _MAX_ADDRESS:
                self._link = [None, given["href"], ""]

    def _end_link(self) -> None:
        if self._link is not None and self._link[0] is not None and len(self.links) < MAX_ENTRIES:
            self.links.append(self._link)
        self._link = None

    def handle_endtag(self, tag: str) -> None:
        if self._until:
            if tag == self._until[-1]:
                self._until.pop()
            return
        if self._in_title:
            self._in_title = tag != "title"
            return
        if tag in _VOID and tag != "br" or tag in ("html", "head", "body"):
            return  # what stands behind the end of the body still stands in what is open
        self._open.end(tag)
        if tag == "a" and self._open.last("a") < 0:
            self._end_link()
        if tag in _BLOCKS and not self._open.hidden:
            self._new_line()

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data[:2_000] if len(self.title) < 2_000 else ""
            return
        if self._until and self._until[-1] in ("script", "style") and self._open.last("svg", "math") >= 0 and _TAG_IN_IT.search(data):
            self._until = [""]  # in a drawing a browser reads this as tags and we cannot
        if not self._until:
            self._open.go_on()
        if self._until or self._open.hidden:
            return
        said = clean(data)
        if not said:
            return
        if self._open.last("pre") < 0:
            self._say(said)
            return
        for n, line in enumerate(said.split("\n")):
            if n:
                self._new_line()
            if line:
                self._say(line)


def _html(text: str) -> dict[str, Any]:
    page = _Page()
    is_cut = False
    try:
        page.feed(text)
        page.close()
    except _Enough:
        is_cut = True
    page._end_link()
    written = "".join(page.pieces)
    return _document(written.rstrip(), _outline(written, page.headings), title=page.title, language=page.language, links=page.links,
                     base=page.base, is_cut=is_cut)


# ── a PDF ──────────────────────────────────────────────────────────────────────────────────────────────────────────
_CELL_WORDS = frozenset(("yes", "no", "n/a", "na", "nil", "x"))
TABLE_LINES = 3  # lines of cells that make a table stretch
TABLE_GAP = 2  # other lines that may stand between two lines of cells of one stretch: a cell broken over lines


def _is_mark_word(token: str) -> bool:
    """Yes, no, n/a, na, nil or x, whatever stands before its first letter and after its last one: brackets, a full
    stop, a star, a dagger or a glued footnote figure ("X2", "[X]", "(x)", "Yes¹", "n/a(3)")."""
    letters = [i for i, c in enumerate(token) if c.isalpha()]
    return bool(letters) and token[letters[0]:letters[-1] + 1].lower() in _CELL_WORDS


def _is_cell(token: str) -> bool:
    """A figure or a mark: a token with a digit, one with at most one letter, or yes, no, n/a, na, nil, x."""
    return any(c.isdigit() for c in token) or sum(c.isalpha() for c in token) <= 1 or _is_mark_word(token)


def _is_bare_mark(token: str) -> bool:
    """A mark that stands alone in a cell: a token without any letter (a figure, a per cent, a dash, a tick), or yes, no,
    n/a, na, nil, x with at most brackets, punctuation and a footnote figure around it."""
    return not any(c.isalpha() for c in token) or _is_mark_word(token)


def is_cell_line(line: str) -> bool:
    """The line has at least two tokens, parted by spaces, and either more than half of them are figures or marks, or
    its last one is a bare mark ("Argentina X": nobody can tell which column the one mark stands in)."""
    tokens = line.split()
    return len(tokens) >= 2 and (2 * sum(map(_is_cell, tokens)) > len(tokens) or _is_bare_mark(tokens[-1]))


def table_stretches(text: str, most: int = MAX_ENTRIES) -> list[list[int]]:
    """The stretches [from, to) of a PDF's text that are a table nobody can vouch for: from the first to the last of at
    least TABLE_LINES lines of cells with at most TABLE_GAP other lines between any two that follow one another. It errs
    on the side of marking: a list of dates, a table of contents with its dot leaders, a legible table of figures or
    short lines of prose that end in a number are marked too. Rows of words that end in a word are not. Past `most`
    stretches the last one kept runs to the end of the text, so that nothing behind the cap is left unmarked."""
    found: list[list[int]] = []
    first = last = -1  # of the stretch in hand: where its first line of cells starts and its last one ends
    count = gap = at = 0
    for line in text.split("\n"):
        if is_cell_line(line):
            if not count:
                first = at
            count, gap, last = count + 1, 0, at + len(line)
        elif count:
            gap += 1
            if gap > TABLE_GAP:
                if count >= TABLE_LINES:
                    found.append([first, last])
                count = 0
        at += len(line) + 1
    if count >= TABLE_LINES:
        found.append([first, last])
    if len(found) > most:
        found = found[:most]
        found[-1][1] = len(text)
    return found


def _bookmarks(reader: Any) -> dict[int, list[str]]:
    """Page → the words of the bookmarks that lead to it. A list inside a list is a level down."""
    found: dict[int, list[str]] = {}
    waiting, count = [iter(reader.outline)], 0
    while waiting and count < MAX_ENTRIES:
        entry = next(waiting[-1], None)
        if entry is None:
            waiting.pop()
        elif isinstance(entry, list):
            waiting.append(iter(entry))
        else:
            count += 1
            page = reader.get_destination_page_number(entry)
            words = _spaced(clean(str(entry.title)))[:MAX_ENTRY]
            if page is not None and page >= 0 and words:
                found.setdefault(page, []).append(words)
    return found


def _pdf(data: bytes) -> dict[str, Any]:
    from pypdf import apply_configuration

    with apply_configuration(jbig2dec_binary=None):  # else it starts that program, with no time limit, for a /JBIG2Decode stream
        return _pdf_text(data)


def _pdf_text(data: bytes) -> dict[str, Any]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted:
        raise NoText("encrypted")
    count = len(reader.pages)
    if count > MAX_PAGES:
        raise NoText("too many pages")
    try:
        bookmarks = _bookmarks(reader)
    except Exception:  # noqa: BLE001 — a document with broken bookmarks still has its text
        bookmarks = {}
    pieces: list[str] = []
    marked: list[list[Any]] = []
    size = empty_pages = 0
    for n in range(count):
        try:
            text = _lines(reader.pages[n].extract_text())
        except MemoryError:
            raise
        except Exception:  # noqa: BLE001 — one broken page is counted, not guessed
            text = ""
        if not any(c.isalnum() for c in text):
            empty_pages += 1
            continue
        for words in bookmarks.get(n, ()):
            marked.append([size + max(0, text.find(words)), words])
        pieces.append(text)
        size += len(text) + 1
        if size > MAX_TEXT:
            break
    whole = "\n".join(pieces)
    text = whole[:MAX_TEXT]
    known = {(at, words) for at, words in marked}
    outline = sorted([*(m for m in marked if m[0] < len(text)), *(e for e in _outline(text, set()) if tuple(e) not in known)],
                     key=lambda entry: entry[0])[:MAX_ENTRIES]
    try:
        title, language = str((reader.metadata or {}).get("/Title") or ""), reader.root_object.get("/Lang")
    except Exception:  # noqa: BLE001 — nor does a broken title take the text away
        title, language = "", None
    return _document(text, outline, title=title, language=str(language) if language else None, is_cut=size > MAX_TEXT + 1,
                     empty_pages=empty_pages, tables=table_stretches(text))


# ── a spreadsheet ──────────────────────────────────────────────────────────────────────────────────────────────────
def _sheets(data: bytes, kind: str, charset: str | None) -> dict[str, Any]:
    """The rows of a workbook or a CSV file as lines (sheets.py): each sheet is an entry of the outline. No stretch is marked
    as an unsafe table, as in a PDF, for here each value stands with its own row and heading. The file beside this one is loaded by its path, for this process sees no other module of ours."""
    import importlib.util

    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sheets.py")
    spec = importlib.util.spec_from_file_location("research_sheets", path)
    assert spec and spec.loader
    sheets = importlib.util.module_from_spec(spec)
    sys.modules["research_sheets"] = sheets  # a dataclass looks for its own module
    spec.loader.exec_module(sheets)
    lines: list[str] = []
    outline: list[list[Any]] = []
    size, is_cut = 0, False
    try:
        found, hidden = sheets.workbook(data) if kind == "xlsx" else ([sheets.table(_decoded(data, charset))], 0)
        for line, is_start in sheets.lines(found, hidden, lambda said: _spaced(clean(said).replace("\n", " "))):
            if not line:
                continue
            if size + len(line) > MAX_TEXT:
                is_cut = True
                break
            if is_start and len(outline) < MAX_ENTRIES:
                outline.append([size, line[:MAX_ENTRY]])
            lines.append(line)
            size += len(line) + 1
    except sheets.NotRead as exc:
        raise NoText(str(exc)) from None
    text = "\n".join(lines)
    return _document(text, outline, is_cut=is_cut or any(sheet.is_cut for sheet in found))


# ── the process ────────────────────────────────────────────────────────────────────────────────────────────────────
def _limit_memory(size: int) -> None:
    """Linux only: past the limit Python gets no memory and the document is not read. Windows has no such call; there
    (the owner's computer, tests) only the time limit and pypdf's own limits on a stream's size hold."""
    if sys.platform == "linux":
        import resource

        resource.setrlimit(resource.RLIMIT_AS, (size, size))


if __name__ == "__main__":
    _limit_memory(int(sys.argv[1]))
    sys.stdout.write(json.dumps(take_apart(sys.stdin.buffer.read(), sys.argv[2], sys.argv[3] or None)))  # ASCII only
