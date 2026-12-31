"""One request of Research's reader (ADR-0116 §3): which address may be asked, and how much of an answer is taken.

The rules of `ingest/newsletter_sources.py` are copied here, not imported: a change for Research must not reach the
newsletter's reading. Different here: any public site, and the connection goes to the address that was checked.

What went wrong is one of a few fixed codes (reader.WHY), never a word of the site.
"""

from __future__ import annotations

import ipaddress
import queue
import re
import socket
import threading
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from http.cookiejar import CookieJar, DefaultCookiePolicy
from typing import Any
from urllib.parse import unquote

import httpx

USER_AGENT = "market-intel/1.0 (personal dashboard; document reader)"
MAX_REDIRECTS = 5
MAX_ADDRESS = 500  # characters
MAX_QUERY = 200
PAGE_BYTES = 10_000_000  # HTML and plain text
PDF_BYTES = 30_000_000
ROBOTS_BYTES = 500_000
DOWNLOAD_SECONDS = 60
PAUSE_SECONDS = 2.0  # between two requests to one site
# for one session
MAX_REQUESTS = 40
MAX_DOCUMENTS = 12
SESSION_BYTES = 100_000_000
SESSION_SECONDS = 720

_PAGES = {"text/html": "html", "application/xhtml+xml": "html", "text/plain": "text"}
_PERHAPS_PDF = ("application/pdf", "application/octet-stream", "")
_SHEETS = ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel", "application/vnd.ms-excel.sheet.macroenabled.12",
           "application/x-excel", "application/excel")
_CSV = ("text/csv", "application/csv", "text/comma-separated-values", "text/tab-separated-values")
_WORKBOOK = (b"PK\x03\x04", b"\xd0\xcf\x11\xe0")  # a new workbook is a zip file; an old one, or one with a password, is not, and sheets.py says which
_CHARSET = re.compile(r"[a-z0-9_-]{1,40}")
_PDF = b"%PDF-"
_WIDE = (b"\xff\xfe", b"\xfe\xff", b"\x00\x00\xfe\xff")  # texts of two or four bytes a letter hold zero bytes


class NotRead(Exception):
    """Nothing was read; `why` is a code of reader.WHY."""

    def __init__(self, why: str) -> None:
        super().__init__(why)
        self.why = why


class Refused(NotRead):
    """The site, its robots file or its terms refuse."""

    def __init__(self, why: str, status: int | None = None) -> None:
        super().__init__(why)
        self.status = status


class LimitReached(Exception):
    """One of the session's limits: nothing more is asked."""


# ── the address ────────────────────────────────────────────────────────────────────────────────────────────────────
# Labels of plain letters, digits and hyphens, the last one beginning with a letter — so no address in figures, whatever
# its spelling (127.0.0.1, 2130706433, 0177.0.0.1, 0x7f.1), no name without a dot and none with a dot at its end.
HOST_NAME = re.compile(r"(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*")
_CLIMBS = re.compile(r"(?:^|[/\\])\.\.?(?:[/\\;]|$)")
# Refused whatever Python says of them: its own table differs between the releases of 3.12.
_NEVER = tuple(map(ipaddress.ip_network, (
    "168.63.129.16/32",  # Azure's service for its own machines, on which GitHub's jobs run
    "2002::/16", "2001::/32",  # 6to4 and Teredo: they wrap an IPv4 address
)))


def host(url: httpx.URL) -> str:
    """The name as the connection uses it (url.host may show other letters)."""
    return url.raw_host.decode("ascii")


def site(url: httpx.URL) -> str:
    return host(url).removeprefix("www.")


def path(url: httpx.URL) -> str:
    return url.raw_path.decode("ascii")


def plain(address: object) -> httpx.URL:
    """The address in one spelling, without its "#" part, when it is a plain https one."""
    if (not isinstance(address, str) or len(address) > MAX_ADDRESS or not address.lower().startswith("https://")
            or "@" in address or "\\" in address or any(c.isspace() or not c.isprintable() for c in address)):
        raise NotRead("address")
    try:
        url = httpx.URL(address)
        if url.port is not None or len(host(url)) > 253 or not HOST_NAME.fullmatch(host(url)):
            raise NotRead("address")
        url = httpx.URL(f"https://{host(url)}{path(url)}")
    except (httpx.InvalidURL, ValueError):
        raise NotRead("address") from None
    if len(str(url)) > MAX_ADDRESS or len(url.query) > MAX_QUERY or _climbs(path(url)):
        raise NotRead("address")
    return url


def _climbs(sent: str) -> bool:
    """A "." or ".." step written in disguise (%2e%2e, %252e): the site may walk it, while robots rules are compared with
    the path as it stands. httpx has already walked the open ones."""
    steps = sent.partition("?")[0]
    while (opened := unquote(steps)) != steps:
        steps = opened
    return bool(_CLIMBS.search(steps))


def is_public(address: str) -> bool:
    """On the public internet. Of IPv6 only its ordinary range: outside it an address can wrap a private IPv4 one
    (64:ff9b::7f00:1), which Python calls global."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        elif ip not in ipaddress.ip_network("2000::/3"):
            return False
    return ip.is_global and not ip.is_multicast and not any(ip in network for network in _NEVER)


def system_resolve(name: str) -> list[str]:
    """The addresses a host name stands for; none when it does not exist."""
    try:
        return [str(found[4][0]) for found in socket.getaddrinfo(name, 443, type=socket.SOCK_STREAM)]
    except (OSError, UnicodeError):
        return []


def checked_ip(url: httpx.URL, resolve: Callable[[str], Sequence[str]]) -> str:
    """The address to connect to. Every address of the name must be public; IPv4 first (GitHub's machines have no IPv6)."""
    found = resolve(host(url))
    if not found:
        raise NotRead("no_name")
    if not all(map(is_public, found)):
        raise NotRead("private")
    return min(found, key=lambda ip: ":" in ip)


# ── the request ────────────────────────────────────────────────────────────────────────────────────────────────────
def open_client(transport: httpx.BaseTransport | None = None) -> httpx.Client:
    """Certificates checked, no proxy or other setting from the environment, no redirect followed by itself, no cookie
    kept: they would be filed under the IP address, which many sites can share. Only the tests give a transport."""
    no_cookies = CookieJar(DefaultCookiePolicy(allowed_domains=[]))
    return httpx.Client(verify=True, trust_env=False, follow_redirects=False, cookies=no_cookies, transport=transport)


@dataclass(frozen=True)
class Answer:
    kind: str  # "html", "text", "pdf", "xlsx" or "csv"
    body: bytes
    charset: str | None = None  # as the site names it


@dataclass(frozen=True)
class Redirect:
    address: str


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


def _is_bot_check(headers: httpx.Headers) -> bool:
    return (headers.get("cf-mitigated", "").lower() == "challenge"
            or headers.get("x-amzn-waf-action", "").lower() in ("challenge", "captcha"))


_BOT_CHECK_PAGE = re.compile(rb"<title>\s*(?:Just a moment\.\.\.|Attention Required! \| Cloudflare)|_Incapsula_Resource"
                             rb"|awsWafCookieDomainList", re.IGNORECASE)
_SHORT_PAGE = 50_000  # a bot check is short; a long page that holds such words is a page


class Request:
    """One GET to a checked address. `received` counts the bytes that came, also when the request failed."""

    def __init__(self, client: httpx.Client, url: httpx.URL, ip: str, *, share: int, seconds: float,
                 clock: Callable[[], float], is_robots: bool = False) -> None:
        self._client, self._url, self._ip = client, url, ip
        self._share, self._seconds, self._clock, self._is_robots = share, seconds, clock, is_robots
        self._connection = _Connection()
        self.received = 0

    def answer(self) -> Answer | Redirect:
        """httpx limits each read, not their sum, so the request runs in a thread and this one waits: at the limit the
        connection is shut, which ends the thread's read, and the run goes on whatever the thread does."""
        done: queue.SimpleQueue[Answer | Redirect | BaseException] = queue.SimpleQueue()

        def work() -> None:
            try:
                done.put(self._stream())
            except BaseException as exc:  # noqa: BLE001 — raised again below, in the thread that waits
                done.put(exc)

        thread = threading.Thread(target=work, daemon=True)
        thread.start()
        try:
            result = done.get(timeout=self._seconds)
        except queue.Empty:
            self._connection.shut()
            thread.join(1)  # so that the next request does not overlap this one
            raise Refused("site") from None
        if isinstance(result, (NotRead, LimitReached)):
            raise result
        if isinstance(result, httpx.TimeoutException):
            raise Refused("site") from None
        if isinstance(result, Exception):
            raise NotRead("failed") from None  # its text could hold a word of the site
        if isinstance(result, BaseException):
            raise result
        return result

    def _stream(self) -> Answer | Redirect:
        started = self._clock()
        name = host(self._url)
        target = httpx.URL(scheme="https", host=self._ip, raw_path=self._url.raw_path)
        headers = {"Host": name, "User-Agent": USER_AGENT, "Accept-Encoding": "identity", "Connection": "close"}
        # the certificate is asked for and checked under the site's name, not the address
        with self._client.stream("GET", target, timeout=self._seconds, follow_redirects=False, headers=headers,
                                 extensions={"trace": self._connection.follow, "sni_hostname": name}) as response:
            status = response.status_code
            if _is_bot_check(response.headers) or status in (401, 403, 429, 451) or status >= 500:
                raise Refused("site", status)
            if response.has_redirect_location:
                try:
                    return Redirect(str(self._url.join(response.headers["Location"])))
                except (httpx.InvalidURL, ValueError):
                    raise NotRead("address") from None
            if status in (404, 410):
                raise NotRead("not_found")
            if status != 200:
                raise NotRead("failed")
            if response.headers.get("Content-Encoding", "identity").strip().lower() not in ("", "identity"):
                # a few kilobytes can unpack to gigabytes, and httpx unpacks before a size can be counted
                raise NotRead("compressed")
            content_type = response.headers.get("Content-Type", "").partition(";")[0].strip().lower()
            return self._body(response, content_type, started)

    def _body(self, response: httpx.Response, content_type: str, started: float) -> Answer:
        if self._is_robots:
            most = ROBOTS_BYTES
        elif content_type in _PAGES:
            most = PAGE_BYTES
        elif content_type in _PERHAPS_PDF or content_type in _SHEETS:
            most = PDF_BYTES
        elif content_type in _CSV:
            most = PAGE_BYTES
        else:
            raise NotRead("type")
        declared = response.headers.get("Content-Length", "")
        if declared.isdecimal() and int(declared) > most:
            raise NotRead("too_large")
        body = bytearray()
        for chunk in response.stream:  # the bytes as sent
            body += chunk
            self.received = len(body)
            if len(body) > most:
                raise NotRead("too_large")
            if len(body) > self._share:
                raise LimitReached
            if self._connection.is_shut or self._clock() - started > self._seconds:
                raise Refused("site")
            if not self._is_robots and content_type in _PERHAPS_PDF and not any(body.startswith(first[:len(body)]) for first in (_PDF, *_WORKBOOK)):
                raise NotRead("type")
        if len(body) < _SHORT_PAGE and _BOT_CHECK_PAGE.search(body):
            raise Refused("site", response.status_code)
        if self._is_robots:
            return Answer("text", bytes(body))
        if body.startswith(_PDF):
            return Answer("pdf", bytes(body))
        if body.startswith(_WORKBOOK) and (content_type in _SHEETS or content_type in _PERHAPS_PDF[1:]):
            return Answer("xlsx", bytes(body))
        is_csv = content_type in _CSV or content_type in ("text/plain", "application/vnd.ms-excel") and response.request.url.path.lower().endswith(".csv")
        if is_csv and body and (b"\x00" not in body or body.startswith(_WIDE)):
            charset = (response.charset_encoding or "").lower()
            return Answer("csv", bytes(body), charset if _CHARSET.fullmatch(charset) else None)
        if content_type not in _PAGES or not body or b"\x00" in body and not body.startswith(_WIDE):
            raise NotRead("type")
        charset = (response.charset_encoding or "").lower()
        return Answer(_PAGES[content_type], bytes(body), charset if _CHARSET.fullmatch(charset) else None)
