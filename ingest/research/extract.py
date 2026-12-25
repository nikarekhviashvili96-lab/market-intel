"""The text of one document (ADR-0116 §3): cleaned lines, its title, its outline and its links, each with its place.

A page or a PDF is outside data that a large library takes apart, so it is read in a process of its own (copied from
`ingest/newsletter_pdf.py`, which stays as it is): only there can the time limit really stop it and memory be limited.
The process gets the bytes and nothing else, no secret from the environment. This file is also that process's program
(run by its path), so it imports the standard library and pypdf only.

- Hidden and control characters are taken out here, once: what a session reads, quotes and searches is the same text.
- What a page hides from its reader (`hidden`, `display:none`, a size of zero, scripts, comments) is left out. Text
  hidden in other ways, such as white on white or by a style sheet, is not recognised.
- A PDF with no text at all, with a password or with too many pages is not read; no picture is ever read.
"""

from __future__ import annotations

import io
import json
import os
import re
import subprocess
import sys
import unicodedata
from html.parser import HTMLParser
from typing import Any

MAX_TEXT = 3_000_000  # characters of a document; the rest is cut and the reader says so
MAX_PAGES = 1_500
PDF_SECONDS = 120.0
HTML_SECONDS = 30.0  # plain text too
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
    return PDF_SECONDS if kind == "pdf" else HTML_SECONDS


def extract(data: bytes, kind: str, charset: str | None, seconds: float) -> dict[str, Any]:
    """The document's text as `take_apart` gives it, made in a process of its own."""
    environment = {name: os.environ[name] for name in _KEPT_ENVIRONMENT if name in os.environ}
    command = [sys.executable, "-I", os.path.abspath(__file__), str(MAX_MEMORY), kind, charset or ""]
    try:
        done = subprocess.run(command, input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=environment,
                              timeout=seconds, check=True)
        found = json.loads(done.stdout)
    except subprocess.TimeoutExpired:
        raise TimeOver("time") from None
    except (OSError, subprocess.CalledProcessError, ValueError):
        raise NoText("stopped") from None
    if "reason" in found:
        raise NoText(found["reason"])
    return found


def take_apart(data: bytes, kind: str, charset: str | None) -> dict[str, Any]:
    """{"title", "language", "text", "is_cut", "outline": [[place, words]], "links": [[place, address, words]], "base",
    "empty_pages"}, or {"reason"}."""
    try:
        found = _pdf(data) if kind == "pdf" else _html(_decoded(data, charset)) if kind == "html" else _plain(_decoded(data, charset))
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
              base: str | None = None, is_cut: bool = False, empty_pages: int = 0) -> dict[str, Any]:
    stated = language if isinstance(language, str) and re.fullmatch(r"[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}", language) else None
    return {"title": _spaced(clean(title))[:MAX_TITLE].rstrip(), "language": stated, "text": text, "is_cut": is_cut, "outline": outline,
            "links": links or [], "base": base, "empty_pages": empty_pages}


def _lines(text: str) -> str:
    return "\n".join(line for line in map(_spaced, clean(text).split("\n")) if line)


def _plain(text: str) -> dict[str, Any]:
    lines = _lines(text)
    return _document(lines[:MAX_TEXT], _outline(lines[:MAX_TEXT], set()), is_cut=len(lines) > MAX_TEXT)


# ── a page ─────────────────────────────────────────────────────────────────────────────────────────────────────────
_NEVER_SHOWN = {"script", "style", "template", "noscript", "svg", "iframe", "object", "select", "textarea", "canvas", "audio", "video"}
_VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
_BLOCKS = {"address", "article", "aside", "blockquote", "body", "caption", "center", "dd", "details", "dialog", "dir", "div", "dl", "dt",
           "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "legend", "li",
           "main", "menu", "nav", "ol", "p", "pre", "section", "summary", "table", "tbody", "tfoot", "thead", "tr", "ul", "br"}
_SIBLINGS = {"li", "dt", "dd", "tr", "td", "th", "option", "p"}  # a page may leave out their end
_HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
_HIDDEN_STYLE = re.compile(r"(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|opacity\s*:\s*0?\.?0*\s*(?:!|;|$)"
                           r"|font-size\s*:\s*0*\.?0*\s*(?:px|pt|r?em|%)?\s*(?:!|;|$))", re.IGNORECASE)
_RAISED = str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")


class _Enough(Exception):
    pass


class _Page(HTMLParser):
    """Reads tags one after another and builds no tree, so that no nesting is too deep for it."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.title, self.language, self.base = "", None, None
        self.pieces: list[str] = []
        self.size = 0
        self.headings: set[int] = set()
        self.links: list[list[Any]] = []
        self._hidden: list[str] = []  # the open tags from the hidden one on
        self._line_is_empty, self._space, self._pre, self._raised = True, False, 0, 0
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
            if self._raised and said.isdecimal() and said.isascii():
                said = said.translate(_RAISED)  # article 15¹ is not article 151
            self._write(said)
            self._line_is_empty = False
            if self._link is not None and len(self._link[2]) < MAX_ENTRY:
                self._link[2] = f"{self._link[2]} {said}".strip()[:MAX_ENTRY]
        self._space = raw[-1].isspace() if said else self._space or bool(raw)

    # what is read
    def _still_hidden(self, tag: str) -> bool:
        """After a start tag inside something hidden: whether it is hidden too."""
        if self._hidden[-1] == "p" and tag in _BLOCKS and tag != "br" or self._hidden == [tag] and tag in _SIBLINGS:
            self._hidden.pop()  # the page left out the end
        if self._hidden and tag not in _VOID:
            self._hidden.append(tag)
        return bool(self._hidden)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self._hidden and self._still_hidden(tag):
            return
        given = {name: value or "" for name, value in reversed(attrs)}
        if tag == "title":
            self._in_title = not self._has_title
            self._has_title = True
            return
        if tag == "html":
            self.language = given.get("lang") or given.get("xml:lang")
        if tag == "base" and self.base is None and "href" in given:
            self.base = given["href"][:_MAX_ADDRESS]
        if tag in _BLOCKS:
            self._new_line()
        if tag in _NEVER_SHOWN or tag not in _VOID and tag not in ("html", "body") and (
                "hidden" in given or _HIDDEN_STYLE.search(given.get("style", "")[:2_000])):
            self._hidden = [tag]
            return
        if tag in ("td", "th") and not self._line_is_empty:
            self._write(" | ")  # "12" and "500" in two cells are not the number 12 500
            self._space = False
        if tag in _HEADINGS:
            self.headings.add(self.size)
        self._pre += tag == "pre"
        self._raised += tag == "sup"
        if tag == "a":
            self._end_link()
            if 0 < len(given.get("href", "")) <= _MAX_ADDRESS:
                self._link = [None, given["href"], ""]

    def _end_link(self) -> None:
        if self._link is not None and self._link[0] is not None and len(self.links) < MAX_ENTRIES:
            self.links.append(self._link)
        self._link = None

    def handle_endtag(self, tag: str) -> None:
        if tag in _VOID:
            return
        if self._hidden:
            while self._hidden and self._hidden[-1] != tag:
                self._hidden.pop()  # inside it something was left open, or the tag closes what stands around it
            if self._hidden:
                self._hidden.pop()
                return
        if tag == "title":
            self._in_title = False
        if tag in _BLOCKS:
            self._new_line()
        self._pre -= tag == "pre" and self._pre > 0
        self._raised -= tag == "sup" and self._raised > 0
        if tag == "a":
            self._end_link()

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data[:2_000] if len(self.title) < 2_000 else ""
            return
        if self._hidden:
            return
        said = clean(data)
        if not said:
            return
        if not self._pre:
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
                     empty_pages=empty_pages)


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
