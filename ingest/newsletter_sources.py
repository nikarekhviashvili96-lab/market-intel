"""Reading the newsletter's sources on the day (SPEC-0019 REQ-1907, REQ-1908). Candidates in, plain data out: the text
the writer may be given, and one reading record per source for `markets.issue_sources` (ADR-0108). No database.

- A source whose terms do not allow it (ingest/newsletter_terms.py) is never requested.
- One request at a time, a pause between requests to one site, the job's User-Agent, at most MAX_REQUESTS a run
  (every redirect is one), none begun after READING_SECONDS. Only https addresses on the public internet are asked, and only on the site the source's
  terms were read on (newsletter_terms.covers) — the stored link, a redirect's target and a linked PDF alike.
- The original document is the stored link itself when it is a PDF, otherwise at most one PDF linked from the page's
  main text, chosen by the words it shares with the title (choose_document).
- Whatever goes wrong with one source is its own record's reason; the others are not touched.

Page and PDF text is outside text (ADR-0007): it is data here and for the writer, never an instruction. Nothing is printed.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import ipaddress
import queue
import re
import socket
import threading
import time
from collections import Counter
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from html.parser import HTMLParser
from typing import Any, Generic, Literal, Protocol, TypeVar
from urllib.parse import unquote

import httpx

from ingest import newsletter_terms
from ingest.feeds import USER_AGENT
from ingest.newsletter_pdf import MAX_PAGES, PdfNotRead, pdf_text
from ingest.newsletter_terms import NOT_SUMMARISED

MAX_REQUESTS = 70
READING_SECONDS = 360  # of the whole step, so that the writer's two attempts and the guard fit in the job's 25 minutes
MAX_REDIRECTS = 5
MAX_DOWNLOAD = 10_000_000  # bytes
DOWNLOAD_SECONDS = 30
PAUSE_SECONDS = 2.0
MIN_CHARS = 400
DOCUMENT_CHARS = 12_000  # what the writer may be given: the document and a shorter page, or the page alone
PAGE_CHARS_WITH_DOCUMENT = 4_000
PAGE_CHARS = 8_000
MIN_SHARED_WORDS = 2
MAX_LINKS = 2_000  # a page with more is a list, not an item's page: its document is not looked for

COULD_NOT_BE_READ = "Source could not be read, so it is not summarised"


class Story(Protocol):
    """What the reading step needs of a candidate (ingest.newsletter_select.Candidate has it)."""

    @property
    def source_id(self) -> str: ...
    @property
    def publisher(self) -> str: ...
    @property
    def title(self) -> str: ...
    @property
    def link(self) -> str: ...


class WriterTerms(Protocol):
    """Which sources may be read, and on which site: ingest.newsletter_terms unless a kind of issue brings its own."""

    @property
    def may_give_to_writer(self) -> Callable[[str], bool]: ...
    @property
    def covers(self) -> Callable[[str, str], bool]: ...


C = TypeVar("C", bound=Story)


@dataclass(frozen=True)
class SourceRecord:
    """The reading record of one source, named as the columns of `markets.issue_sources`."""

    item_link: str
    url: str
    source: Literal["page", "document"]
    was_read: bool
    reason: str | None  # why it was not read
    read_at: dt.datetime | None  # None when it was never asked for
    length: int | None  # of exactly the text given to the writer, as is the fingerprint (SHA-256 of its UTF-8)
    fingerprint: str | None


@dataclass(frozen=True)
class Reading(Generic[C]):
    """One candidate after the reading step. The texts are cut: they are exactly what the writer may be given."""

    candidate: C
    records: tuple[SourceRecord, ...]
    page_text: str = ""
    document_text: str = ""
    document_url: str | None = None  # the original document the code chose, read or not; None when there is none
    page_links: tuple[str, ...] = ()  # every web address linked from the page's main text

    @property
    def was_read(self) -> bool:
        return any(r.was_read for r in self.records)

    @property
    def words(self) -> str | None:
        """The fixed words under "Could not be read"; None for a candidate that was read."""
        if self.was_read:
            return None
        return NOT_SUMMARISED if self.records[0].reason == NOT_SUMMARISED else COULD_NOT_BE_READ


@dataclass(frozen=True)
class SourcesRead(Generic[C]):
    read: tuple[Reading[C], ...]  # in the candidates' order; only these may be written for the writer
    not_read: tuple[Reading[C], ...]  # for "Could not be read", in the candidates' order
    requests: int


class NotRead(Exception):
    """Why a source was not read; the text is stored as the record's reason."""


# ── one address ────────────────────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class _Answer:
    url: str  # where the answer came from, after any redirect
    content_type: str
    charset: str | None
    body: bytes

    @property
    def is_pdf(self) -> bool:
        return self.content_type == "application/pdf" or self.body.startswith(b"%PDF-")


def system_resolve(host: str) -> list[str]:
    """The addresses a host name stands for; none when it does not exist."""
    try:
        return [str(found[4][0]) for found in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)]
    except (OSError, UnicodeError):
        return []


def _is_public(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_global and not ip.is_multicast


# A site's name: labels of plain letters, digits and hyphens, the last one beginning with a letter — so no address in
# figures, whatever its spelling (127.0.0.1, 2130706433, 0177.0.0.1, 0x7f.1), and no name without a dot.
_HOST_NAME = re.compile(r"(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*")


def _host(url: httpx.URL) -> str:
    """The name as the connection uses it (url.host may show other letters)."""
    return url.raw_host.decode("ascii")


def _site(url: httpx.URL) -> str:
    return _host(url).removeprefix("www.")


_TOO_SLOW = "the answer took longer than {} seconds"


class _Connection:
    """The network connection of one request, so that another thread can end it."""

    def __init__(self) -> None:
        self._socket: socket.socket | None = None
        self.is_shut = False

    def follow(self, event: str, info: dict[str, Any]) -> None:
        """httpx's "trace" hook: remember the socket when it is opened, and again when TLS wraps it."""
        if event in ("connection.connect_tcp.complete", "connection.start_tls.complete"):
            self._socket = info["return_value"].get_extra_info("socket")
            if self.is_shut:
                self.shut()

    def shut(self) -> None:
        self.is_shut = True
        if self._socket is not None:
            try:
                self._socket.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass  # already closed


def open_client() -> httpx.Client:
    """The client for real runs: certificates checked, no proxy or other setting taken from the environment, and no
    redirect followed by itself — each one is checked first (_Fetcher.get)."""
    return httpx.Client(verify=True, trust_env=False, follow_redirects=False)


class _Fetcher:
    def __init__(self, client: httpx.Client, resolve: Callable[[str], list[str]], sleep: Callable[[float], None],
                 clock: Callable[[], float], terms: WriterTerms = newsletter_terms) -> None:
        self._client, self._resolve, self._sleep, self._clock = client, resolve, sleep, clock
        self._terms = terms
        self._last: dict[str, float] = {}  # site → when its last request ended
        self._started = clock()
        self.requests = 0

    def get(self, address: str, source_id: str) -> _Answer:
        """The answer "200 OK" at the address, or NotRead."""
        url = self._checked(address, source_id)
        for _ in range(MAX_REDIRECTS + 1):
            answer = self._ask(url)
            if isinstance(answer, _Answer):
                return answer
            url = self._checked(answer, source_id)
        raise NotRead("sent on too many times")

    def _checked(self, address: str, source_id: str) -> httpx.URL:
        """The address, if it may be asked. The name is looked up again for the connection itself; a name that turned
        private in between would still have to show a valid certificate for that name."""
        if self._clock() - self._started > READING_SECONDS:
            raise NotRead(f"the run's {READING_SECONDS // 60} minutes for reading were over")
        try:
            url = httpx.URL(address)
        except httpx.InvalidURL:
            raise NotRead("not a plain https address") from None
        host = _host(url)
        if url.scheme != "https" or url.port is not None or url.userinfo or not _HOST_NAME.fullmatch(host):
            raise NotRead("not a plain https address")
        if not self._terms.covers(source_id, host):
            raise NotRead("the link is on a site whose terms were not read")
        addresses = self._resolve(host)
        if not addresses:
            raise NotRead("the site's name was not found")
        if not all(map(_is_public, addresses)):
            raise NotRead("the address is not on the public internet")
        return url

    def _ask(self, url: httpx.URL) -> _Answer | str:
        """One request: the answer, or the address it sends on to."""
        if self.requests >= MAX_REQUESTS:
            raise NotRead(f"the run's limit of {MAX_REQUESTS} requests was reached")
        site = _site(url)
        if site in self._last:
            wait = self._last[site] + PAUSE_SECONDS - self._clock()
            if wait > 0:
                self._sleep(wait)
        self.requests += 1
        try:
            return self._within_limit(url)
        except httpx.HTTPError as exc:
            raise NotRead(f"the request failed: {type(exc).__name__}") from None
        finally:
            self._last[site] = self._clock()

    def _within_limit(self, url: httpx.URL) -> _Answer | str:
        """One request within DOWNLOAD_SECONDS from its start to its last byte. httpx limits each read, not their
        sum, so the request runs in a thread and this one waits: at the limit the connection is shut, which ends the
        thread's read, and the run goes on whatever the thread does."""
        done: queue.SimpleQueue[_Answer | str | BaseException] = queue.SimpleQueue()
        connection = _Connection()

        def work() -> None:
            try:
                done.put(self._stream(url, connection))
            except BaseException as exc:  # noqa: BLE001 — raised again below, in the thread that waits
                done.put(exc)

        thread = threading.Thread(target=work, daemon=True)
        thread.start()
        try:
            result = done.get(timeout=DOWNLOAD_SECONDS)
        except queue.Empty:
            connection.shut()
            thread.join(1)  # so that the next request does not overlap this one
            raise NotRead(_TOO_SLOW.format(DOWNLOAD_SECONDS)) from None
        if isinstance(result, BaseException):
            raise result
        return result

    def _stream(self, url: httpx.URL, connection: _Connection) -> _Answer | str:
        started = self._clock()
        with self._client.stream("GET", url, timeout=DOWNLOAD_SECONDS, follow_redirects=False,
                                 headers={"User-Agent": USER_AGENT, "Accept-Encoding": "identity",
                                          "Connection": "close"},
                                 extensions={"trace": connection.follow}) as response:
            if response.has_redirect_location:
                try:
                    return str(url.join(response.headers["Location"]))
                except httpx.InvalidURL:
                    raise NotRead("sent on to an address that is not one") from None
            if response.status_code != 200:
                raise NotRead(f"answered HTTP {response.status_code}")
            if response.headers.get("Content-Encoding", "identity").strip().lower() not in ("", "identity"):
                # a few kilobytes can unpack to gigabytes, and httpx unpacks before a size can be counted
                raise NotRead("the answer came compressed, which was not asked for")
            too_large = NotRead(f"larger than {MAX_DOWNLOAD // 1_000_000} MB")
            declared = response.headers.get("Content-Length", "")
            if declared.isdecimal() and int(declared) > MAX_DOWNLOAD:
                raise too_large
            body = bytearray()
            for chunk in response.stream:  # the bytes as sent; unlike iter_raw it also shows empty pieces
                body += chunk
                if len(body) > MAX_DOWNLOAD:
                    raise too_large
                if connection.is_shut or self._clock() - started > DOWNLOAD_SECONDS:
                    raise NotRead(_TOO_SLOW.format(DOWNLOAD_SECONDS))
            content_type = response.headers.get("Content-Type", "").partition(";")[0].strip().lower()
            return _Answer(str(url), content_type, response.charset_encoding, bytes(body))


# ── a page's main text ─────────────────────────────────────────────────────────────────────────────────────────────
# Characters a reader never sees: controls, zero-width and direction marks, soft hyphens, tag characters, and halves
# of a pair, which cannot be written as UTF-8.
_UNSEEN = re.compile("[\x00-\x08\x0e-\x1b\x7f-\x84\x86-\x9f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff"
                     "\ud800-\udfff\U000e0000-\U000e007f]")


def clean_text(text: str) -> str:
    """One line per block, single spaces, no empty lines, no unseen characters."""
    lines = (" ".join(line.split()) for line in _UNSEEN.sub("", text).splitlines())
    return "\n".join(line for line in lines if line)


_VOID = frozenset("area base br col embed hr img input link meta param source track wbr".split())
_LEFT_OUT = frozenset("script style nav header footer title noscript template svg".split())
_LEFT_OUT_ROLES = frozenset(("navigation", "banner", "contentinfo"))
_INLINE = frozenset("a abbr b bdi bdo cite code data dfn em font i ins kbd mark q s small span strong time u var wbr"
                    .split())
_SAME_LINE = frozenset(("sub", "sup", "td", "th"))  # set apart by a space, so that two figures never become one


@dataclass(frozen=True)
class Page:
    text: str
    links: tuple[tuple[str, str], ...]  # (address, link text) from the main text
    all_links: frozenset[str]  # from the whole page, menus and footer included
    has_too_many_links: bool  # more than MAX_LINKS on the whole page; only the first ones are kept


class _PageParser(HTMLParser):
    """Collects the text and links of <main>, of <article> and of the whole body, each without the left-out parts."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: dict[str, list[str]] = {"main": [], "article": [], "body": []}
        self.links: dict[str, list[tuple[str, list[str]]]] = {"main": [], "article": [], "body": []}
        self.hrefs: list[str] = []  # at most MAX_LINKS, and so are the links of each region
        self.link_count = 0
        self._open: list[tuple[str, str | None]] = []  # the open elements: tag, and "left out", "main" or "article"
        self._tags: Counter[str] = Counter()
        self._marks: Counter[str | None] = Counter()
        self._link_text: list[str] | None = None

    def _regions(self) -> list[str]:
        if self._marks["left out"]:
            return []
        return [r for r in ("main", "article") if self._marks[r]] + ["body"]

    def _add(self, text: str) -> None:
        for region in self._regions():
            self.parts[region].append(text)

    def _gap(self, tag: str) -> None:
        if tag not in _INLINE:
            self._add(" " if tag in _SAME_LINE else "\n")

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._gap(tag)
        if tag == "a":
            href = (dict(attrs).get("href") or "").strip()
            self._link_text = []
            self.link_count += bool(href)
            if href and self.link_count <= MAX_LINKS:
                self.hrefs.append(href)
                for region in self._regions():
                    self.links[region].append((href, self._link_text))
        if tag in _VOID:
            return
        mark = "left out" if tag in _LEFT_OUT or dict(attrs).get("role") in _LEFT_OUT_ROLES else (
            tag if tag in ("main", "article") else None)
        self._open.append((tag, mark))
        self._tags[tag] += 1
        self._marks[mark] += 1

    def handle_endtag(self, tag: str) -> None:
        if tag == "a":
            self._link_text = None
        self._gap(tag)
        if self._tags[tag]:  # everything opened inside it ends with it, closed or not
            while True:
                last, mark = self._open.pop()
                self._tags[last] -= 1
                self._marks[mark] -= 1
                if last == tag:
                    break
        self._gap(tag)  # again: the text that follows may be in another region

    def handle_data(self, data: str) -> None:
        self._add(data)
        if self._link_text is not None and not self._marks["left out"]:
            self._link_text.append(data)


def _join(base: httpx.URL, href: str) -> str | None:
    try:
        url = base.join(href)
    except httpx.InvalidURL:
        return None
    return str(url) if url.scheme in ("http", "https") and url.host else None


def parse_page(markup: str, address: str) -> Page:
    """The text of <main>, or of the <article>s, or of the body — without scripts, styles, menus, header and footer."""
    parser = _PageParser()
    parser.feed(markup)
    parser.close()
    region = next((r for r in ("main", "article") if parser.parts[r]), "body")
    base = httpx.URL(address)
    links = [(_join(base, href), clean_text("".join(text))) for href, text in parser.links[region]]
    return Page(clean_text("".join(parser.parts[region])), tuple((url, text) for url, text in links if url),
                frozenset(url for url in (_join(base, href) for href in parser.hrefs) if url),
                parser.link_count > MAX_LINKS)


_META_CHARSET = re.compile(rb"<meta[^>]{0,200}?charset\s*=\s*[\"']?([A-Za-z0-9_-]{1,40})", re.IGNORECASE)


def _markup(answer: _Answer) -> str:
    named = _META_CHARSET.search(answer.body[:4096])
    for charset in (answer.charset, named and named.group(1).decode("ascii")):
        if charset:
            try:
                return answer.body.decode(charset, errors="replace")
            except LookupError:
                continue  # a character set Python does not know
    return answer.body.decode("utf-8", errors="replace")


# ── the original document ──────────────────────────────────────────────────────────────────────────────────────────
# Words that say nothing about which document it is: grammar, kinds of paper, file words, months.
COMMON_WORDS = frozenset("""
a an and are as at be by for from has in into is it its of on or that the their this to under was will with
annex announcement appendix article bulletin consultation document download english en file final full guidance
guidelines letter media new news note paper pdf press publication publishes published read release report reports
speech statement summary text update version view
january february march april may june july august september october november december
""".split())
# An institution's own name is on all of its files (core.sources has the same names).
INSTITUTIONS = {
    "bis": "Bank for International Settlements BIS",
    "fsb": "Financial Stability Board FSB",
    "ecb": "European Central Bank ECB",
    "eba": "European Banking Authority EBA",
    "fed": "Board of Governors of the Federal Reserve System",
    "esrb": "European Systemic Risk Board ESRB",
    "boe": "Bank of England BoE",
    "srb": "Single Resolution Board SRB",
    "fdic": "Federal Deposit Insurance Corporation FDIC",
    "adb": "Asian Development Bank ADB",
    "eib": "European Investment Bank EIB",
    "aiib": "Asian Infrastructure Investment Bank AIIB",
    "worldbank": "World Bank",
    "finma": "Swiss Financial Market Supervisory Authority FINMA",
}


def _words(text: str) -> set[str]:
    """Lower-case words of two letters or more; figures are not words (a shared year says nothing)."""
    return set(re.findall(r"[^\W\d_]{2,}", text.lower()))


def _file(address: str) -> str:
    """The address without its query and fragment: one file, however it is linked."""
    return address.partition("#")[0].partition("?")[0]


def _is_pdf_link(address: str) -> bool:
    return _file(address).lower().endswith(".pdf")


def choose_document(story: Story, page: Page, site_wide: frozenset[str],
                    terms: WriterTerms = newsletter_terms) -> str | None:
    """The one PDF linked from the page's main text whose link text and file name share the most words with the
    title, at least MIN_SHARED_WORDS, common words and the institution's name not counted. Between equals the one
    with the fewest other words ("Annex to …" loses); still equal, none — a place on the page never decides. Not
    taken: a file another candidate's page links too, and a file on a site whose terms were not read."""
    if page.has_too_many_links:
        return None
    own_name = _words(f"{INSTITUTIONS.get(story.source_id, '')} {story.publisher}")
    title = _words(story.title) - COMMON_WORDS - own_name
    best: dict[str, tuple[int, int]] = {}  # file address → (shared words, minus the other words)
    addresses: dict[str, str] = {}  # file address → the address as linked
    for address, link_text in page.links:
        file = _file(address)
        if (not _is_pdf_link(address) or file in site_wide
                or not terms.covers(story.source_id, _host(httpx.URL(address)))):
            continue
        name = _words(f"{link_text} {unquote(file.rpartition('/')[2])}")
        shared = name & title
        if len(shared) >= MIN_SHARED_WORDS:
            score = (len(shared), -len(name - title - COMMON_WORDS - own_name))
            best[file] = max(score, best.get(file, score))
            addresses.setdefault(file, address.partition("#")[0])
    highest = max(best.values(), default=None)
    top = [file for file, score in best.items() if score == highest]
    return addresses[top[0]] if len(top) == 1 else None


# ── the reading step ───────────────────────────────────────────────────────────────────────────────────────────────
def _long_enough(text: str, where: str) -> str:
    if len(text) < MIN_CHARS:
        raise NotRead(f"{where} has {len(text)} characters of text, fewer than {MIN_CHARS}")
    return text


def _cut(text: str, size: int) -> str:
    """The start of the text, at most `size` characters, ending with a whole word: "14.35" cut to "14.3" would be a
    figure the source does not hold, and the guard compares with the cut text."""
    cut = text[:size]
    if len(text) > size and not text[size].isspace():
        cut = re.sub(r"\S+\Z", "", cut) or cut
    return cut.rstrip()


def _document(answer: _Answer) -> str:
    return _long_enough(clean_text(pdf_text(answer.body)), f"the PDF, in its first {MAX_PAGES} pages,")


def _reason(exc: Exception) -> str:
    return str(exc) if isinstance(exc, (NotRead, PdfNotRead)) else f"the reading step failed: {type(exc).__name__}"


class _Reader(Generic[C]):
    """One candidate on its way through the step: its stored link first, then its original document."""

    def __init__(self, candidate: C, terms: WriterTerms = newsletter_terms) -> None:
        self.candidate, self._terms = candidate, terms
        self.page: Page | None = None
        self.page_url = ""  # where the page answered
        self.document_url: str | None = None
        self.page_text = self.document_text = ""  # not yet cut
        self._reasons: dict[str, str] = {}  # "page" or "document" → why it was not read
        self._asked_at: dict[str, dt.datetime] = {}

    def read_link(self, fetcher: _Fetcher, now: Callable[[], dt.datetime]) -> None:
        """Ask for the stored link, once: a page, or the original document itself."""
        if not self._terms.may_give_to_writer(self.candidate.source_id):
            self._reasons["page"] = NOT_SUMMARISED
            return
        kind = "document" if _is_pdf_link(self.candidate.link) else "page"  # what it is when nothing comes back
        asked = fetcher.requests
        try:
            answer = fetcher.get(self.candidate.link, self.candidate.source_id)
            kind = "document" if answer.is_pdf else "page"
            if answer.is_pdf:
                self.document_text = _document(answer)
            elif answer.content_type in ("", "text/html", "application/xhtml+xml"):
                self.page, self.page_url = parse_page(_markup(answer), answer.url), answer.url
                self.page_text = _long_enough(self.page.text, "the page")
            else:
                raise NotRead("neither a web page nor a PDF")
        except Exception as exc:  # noqa: BLE001 — a fault with one source must not reach the others
            self._reasons[kind] = _reason(exc)
        if fetcher.requests > asked:
            self._asked_at[kind] = now()
        if kind == "document":
            self.document_url = self.candidate.link

    def read_document(self, fetcher: _Fetcher, now: Callable[[], dt.datetime], site_wide: frozenset[str]) -> None:
        """Ask for the one PDF the page links as its original document, if there is one."""
        if self.page is None:
            return
        self.document_url = choose_document(self.candidate, self.page, site_wide, self._terms)
        if self.document_url is None:
            return
        asked = fetcher.requests
        try:
            answer = fetcher.get(self.document_url, self.candidate.source_id)
            if not answer.is_pdf:
                raise NotRead("not a PDF")
            self.document_text = _document(answer)
        except Exception as exc:  # noqa: BLE001 — as above
            self._reasons["document"] = _reason(exc)
        if fetcher.requests > asked:
            self._asked_at["document"] = now()

    def result(self) -> Reading[C]:
        link = self.candidate.link
        document = _cut(self.document_text, DOCUMENT_CHARS)
        page = _cut(self.page_text, PAGE_CHARS_WITH_DOCUMENT if document else PAGE_CHARS)
        records: list[SourceRecord] = []
        if self.document_url != link:
            records.append(self._record(link, "page", page))
        if self.document_url is not None:
            records.append(self._record(self.document_url, "document", document))
        return Reading(self.candidate, tuple(records), page, document, self.document_url,
                       tuple(url for url, _ in self.page.links) if self.page else ())

    def _record(self, url: str, source: Literal["page", "document"], text: str) -> SourceRecord:
        item_link, read_at = self.candidate.link, self._asked_at.get(source)
        if source in self._reasons:
            return SourceRecord(item_link, url, source, False, self._reasons[source], read_at, None, None)
        return SourceRecord(item_link, url, source, True, None, read_at, len(text),
                            hashlib.sha256(text.encode()).hexdigest())


def _site_wide(readers: Iterable[_Reader[C]]) -> frozenset[str]:
    """The PDFs that two or more candidates' pages of one site link, anywhere on the page: no item's own document."""
    pages: dict[tuple[str, str], set[str]] = {}
    for reader in readers:
        if reader.page:
            for address in reader.page.all_links:
                if _is_pdf_link(address):
                    pages.setdefault((_site(httpx.URL(reader.page_url)), _file(address)), set()).add(reader.page_url)
    return frozenset(file for (_, file), linked_from in pages.items() if len(linked_from) > 1)


def _utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def read_sources(candidates: Iterable[C], client: httpx.Client | None = None, *,
                 now: Callable[[], dt.datetime] = _utc_now,
                 resolve: Callable[[str], list[str]] = system_resolve,
                 sleep: Callable[[float], None] = time.sleep,
                 clock: Callable[[], float] = time.monotonic,
                 terms: WriterTerms = newsletter_terms) -> SourcesRead[C]:
    """Read every candidate's stored link, then every original document, one after another. Never raises for a
    source's fault. A real run gives no `client`; tests give one that answers without a network."""
    if client is None:
        with open_client() as real:
            return read_sources(candidates, real, now=now, resolve=resolve, sleep=sleep, clock=clock, terms=terms)
    fetcher = _Fetcher(client, resolve, sleep, clock, terms)
    readers = [_Reader(c, terms) for c in candidates]
    for reader in readers:
        reader.read_link(fetcher, now)
    site_wide = _site_wide(readers)
    for reader in readers:
        reader.read_document(fetcher, now, site_wide)
    results = [reader.result() for reader in readers]
    return SourcesRead(tuple(r for r in results if r.was_read), tuple(r for r in results if not r.was_read),
                       fetcher.requests)
