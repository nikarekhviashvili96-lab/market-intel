"""Reading the newsletter's sources on the day (SPEC-0019 REQ-1907, REQ-1908). Candidates in, plain data out: the text
the writer may be given, and one reading record per source for `markets.issue_sources` (ADR-0108). No database.

- A source whose terms do not allow it (ingest/newsletter_terms.py) is never requested.
- One request at a time, a pause between requests to one site, the job's User-Agent, at most MAX_REQUESTS a run
  (every redirect is one). Only https addresses on the public internet are asked, a redirect's target included, and
  only on the site the request began at: the terms were read for that site.
- Whatever goes wrong with one source is its own record's reason; the others are not touched.

Page text is outside text (ADR-0007): it is data here and for the writer, never an instruction. Nothing is printed.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import ipaddress
import re
import socket
import time
from collections import Counter
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from html.parser import HTMLParser
from typing import Generic, Literal, Protocol, TypeVar

import httpx

from ingest.feeds import USER_AGENT
from ingest.newsletter_terms import NOT_SUMMARISED, may_give_to_writer

MAX_REQUESTS = 70
MAX_REDIRECTS = 5
MAX_DOWNLOAD = 10_000_000  # bytes
DOWNLOAD_SECONDS = 30
PAUSE_SECONDS = 2.0
MIN_CHARS = 400
PAGE_CHARS = 8_000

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


def _site(url: httpx.URL) -> str:
    return url.host.removeprefix("www.")


def _same_site(first: httpx.URL, other: httpx.URL) -> bool:
    return _site(other) == _site(first) or _site(other).endswith("." + _site(first))


class _Fetcher:
    def __init__(self, client: httpx.Client, resolve: Callable[[str], list[str]], sleep: Callable[[float], None],
                 clock: Callable[[], float]) -> None:
        self._client, self._resolve, self._sleep, self._clock = client, resolve, sleep, clock
        self._last: dict[str, float] = {}  # site → when its last request ended
        self.requests = 0

    def get(self, address: str) -> _Answer:
        """The answer "200 OK" at the address, or NotRead."""
        url = start = self._checked(address)
        for _ in range(MAX_REDIRECTS + 1):
            answer = self._ask(url)
            if isinstance(answer, _Answer):
                return answer
            url = self._checked(answer)
            if not _same_site(start, url):
                raise NotRead("sent on to another site")
        raise NotRead("sent on too many times")

    def _checked(self, address: str) -> httpx.URL:
        """The address, if it may be asked. The name is looked up again for the connection itself; a name that turned
        private in between would still have to show a valid certificate for that name."""
        try:
            url = httpx.URL(address)
        except httpx.InvalidURL:
            raise NotRead("not a plain https address") from None
        if url.scheme != "https" or not url.host or url.userinfo:
            raise NotRead("not a plain https address")
        try:
            addresses = [str(ipaddress.ip_address(url.host))]
        except ValueError:
            addresses = self._resolve(url.host)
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
            return self._stream(url)
        except httpx.HTTPError as exc:
            raise NotRead(f"the request failed: {type(exc).__name__}") from None
        finally:
            self._last[site] = self._clock()

    def _stream(self, url: httpx.URL) -> _Answer | str:
        started = self._clock()
        with self._client.stream("GET", url, timeout=DOWNLOAD_SECONDS, follow_redirects=False,
                                 headers={"User-Agent": USER_AGENT}) as response:
            if response.has_redirect_location:
                try:
                    return str(url.join(response.headers["Location"]))
                except httpx.InvalidURL:
                    raise NotRead("sent on to an address that is not one") from None
            if response.status_code != 200:
                raise NotRead(f"answered HTTP {response.status_code}")
            too_large = NotRead(f"larger than {MAX_DOWNLOAD // 1_000_000} MB")
            declared = response.headers.get("Content-Length", "")
            if declared.isdecimal() and int(declared) > MAX_DOWNLOAD:
                raise too_large
            body = bytearray()
            for chunk in response.iter_bytes():
                body += chunk
                if len(body) > MAX_DOWNLOAD:
                    raise too_large
                if self._clock() - started > DOWNLOAD_SECONDS:
                    raise NotRead(f"the answer took longer than {DOWNLOAD_SECONDS} seconds")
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


class _PageParser(HTMLParser):
    """Collects the text and links of <main>, of <article> and of the whole body, each without the left-out parts."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: dict[str, list[str]] = {"main": [], "article": [], "body": []}
        self.links: dict[str, list[tuple[str, list[str]]]] = {"main": [], "article": [], "body": []}
        self.hrefs: list[str] = []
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
            if href:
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
                frozenset(url for url in (_join(base, href) for href in parser.hrefs) if url))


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


# ── the reading step ───────────────────────────────────────────────────────────────────────────────────────────────
def _reason(exc: Exception) -> str:
    return str(exc) if isinstance(exc, NotRead) else f"the reading step failed: {type(exc).__name__}"


class _Reader(Generic[C]):
    """One candidate on its way through the step."""

    def __init__(self, candidate: C) -> None:
        self.candidate = candidate
        self.page: Page | None = None
        self.page_at: dt.datetime | None = None
        self.page_reason: str | None = None

    def read_link(self, fetcher: _Fetcher, now: Callable[[], dt.datetime]) -> None:
        """Ask for the stored link, once."""
        if not may_give_to_writer(self.candidate.source_id):
            self.page_reason = NOT_SUMMARISED
            return
        asked = fetcher.requests
        try:
            answer = fetcher.get(self.candidate.link)
            if answer.content_type not in ("", "text/html", "application/xhtml+xml"):
                raise NotRead("neither a web page nor a PDF")
            self.page = parse_page(_markup(answer), answer.url)
            if len(self.page.text) < MIN_CHARS:
                raise NotRead(f"the page has {len(self.page.text)} characters of text, fewer than {MIN_CHARS}")
        except Exception as exc:  # noqa: BLE001 — a fault with one source must not reach the others
            self.page_reason = _reason(exc)
        if fetcher.requests > asked:
            self.page_at = now()

    def result(self) -> Reading[C]:
        page_text = self.page.text[:PAGE_CHARS] if self.page and self.page_reason is None else ""
        record = _record(self.candidate.link, self.candidate.link, "page", page_text, self.page_reason, self.page_at)
        return Reading(self.candidate, (record,), page_text,
                       page_links=tuple(url for url, _ in self.page.links) if self.page else ())


def _record(item_link: str, url: str, source: Literal["page", "document"], text: str, reason: str | None,
            read_at: dt.datetime | None) -> SourceRecord:
    if reason is not None:
        return SourceRecord(item_link, url, source, False, reason, read_at, None, None)
    return SourceRecord(item_link, url, source, True, None, read_at, len(text),
                        hashlib.sha256(text.encode()).hexdigest())


def _utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def read_sources(candidates: Iterable[C], client: httpx.Client, *, now: Callable[[], dt.datetime] = _utc_now,
                 resolve: Callable[[str], list[str]] = system_resolve, sleep: Callable[[float], None] = time.sleep,
                 clock: Callable[[], float] = time.monotonic) -> SourcesRead[C]:
    """Read every candidate's stored link, one after another. Never raises for a source's fault."""
    fetcher = _Fetcher(client, resolve, sleep, clock)
    readers = [_Reader(c) for c in candidates]
    for reader in readers:
        reader.read_link(fetcher, now)
    results = [reader.result() for reader in readers]
    return SourcesRead(tuple(r for r in results if r.was_read), tuple(r for r in results if not r.was_read),
                       fetcher.requests)
