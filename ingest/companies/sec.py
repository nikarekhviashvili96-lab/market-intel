"""The SEC reader (SPEC-0026 REQ-2602; PLAN-0017 T0; docs/domain/companies-sources.md §1 and §2).

The SEC asks a script to declare who it is in its User-Agent and allows 10 requests a second. This reader declares the
line of the environment variable SEC_CONTACT, starts nothing without it and makes at most 2 requests in any one second.
The repository, its logs and its artifacts are public, so the line itself appears in no message, log or file: every
error here is one of a few fixed sentences, and what httpx says of a failure is dropped, not passed on.

It asks only for the addresses of ALLOWED and follows no redirect. "Not there" (404) concerns one address; a refusal,
a server's failure or silence stops this reader for good: every later question raises the same Stopped and sends nothing.

FROM MEMORY, NOT FROM A PAGE WE READ: the addresses of the ticker list and of the two data services, and the names of the
fields in their answers: of the ticker list and of a company's record in the last part of this file, of the figures in
ingest/companies/figures.py; the proof's own questions are in ingest/companies/prove.py. Its first run shows whether they are right.
The folder of a report and its list `index.json` are described on the SEC's page "accessing EDGAR data"; that the data file is named
after the report ("x.htm" → "x_htm.xml") is seen in such folders and written on no page we read (docs/domain/companies-sources.md §10).
"""

from __future__ import annotations

import base64
import html
import json
import os
import re
import time
import zlib
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal
from http.cookiejar import CookieJar, DefaultCookiePolicy
from typing import Any
from urllib.parse import unquote

import httpx

from ingest.bounded import DeadlinePassed, within

VARIABLE = "SEC_CONTACT"
MAX_CONTACT = 200  # characters
PAUSE = 0.6  # seconds between the starts of two requests: at most 2 in any one second
SECONDS = 60.0  # one request, from its start to its last byte
MAX_BYTES = 60_000_000  # one answer, unpacked

TICKERS = "https://www.sec.gov/files/company_tickers.json"
EXCHANGES = "https://www.sec.gov/files/company_tickers_exchange.json"  # the same tickers with their exchange (ingest/companies/listings.py)
PAGES = {  # the pages the domain note quotes
    "services": "https://www.sec.gov/search-filings/edgar-application-programming-interfaces",
    "data-sets": "https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets",
    "developers": "https://www.sec.gov/about/developer-resources",
    "access": "https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data",
    "questions": "https://www.sec.gov/about/webmaster-frequently-asked-questions",
    "privacy": "https://www.sec.gov/about/privacy-information",  # where the five other pages link to; the older address did not answer on 2026-12-29
}
ALLOWED = tuple(map(re.compile, (
    *map(re.escape, (TICKERS, EXCHANGES, *PAGES.values())),
    r"https://data\.sec\.gov/submissions/CIK[0-9]{10}\.json",
    r"https://data\.sec\.gov/api/xbrl/companyfacts/CIK[0-9]{10}\.json",
    r"https://data\.sec\.gov/api/xbrl/frames/us-gaap/[A-Za-z]{1,200}/USD/CY20[0-9]{2}\.json",  # one figure of a year for every company (peers.py)
    # one report's folder: the list of its files, and the data file the SEC takes out of the report; no other file of it
    r"https://www\.sec\.gov/Archives/edgar/data/[1-9][0-9]{0,9}/[0-9]{18}/(?:index\.json|[a-z0-9][a-z0-9_-]{0,59}_htm\.xml)",
)))
_EMAIL = re.compile(r"[^\s@<>()\[\],;:\"']+@[^\s@<>()\[\],;:\"']+")
_ESCAPED = re.compile(r"(?<!\\)\\+(?:u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|[nrt])")
_ROUNDS = 6  # an escape inside an escape inside an escape …
_LONG_WORD = 8  # a single word of the line is looked for from this length on
_LONG_NAME = 5  # a name of several words, with its spaces
_ON_ANY_PAGE = {"webmaster", "postmaster", "administrator", "research", "information", "companies", "investor", "investors", "financial",
                "securities", "analysis", "analytics", "developer", "developers", "technical", "business", "marketing", "education"}


class NoContact(Exception):
    """The contact line is missing or cannot be sent; no request was made."""


class NotRead(Exception):
    """This one address gave nothing to use; the others may be asked."""


class NotThere(NotRead):
    """404."""


class Stopped(Exception):
    """The SEC refused, failed or was silent: nothing more is asked in this run."""


# ── the contact line ───────────────────────────────────────────────────────────────────────────────────────────────
def contact_line() -> str:
    return checked(os.environ.get(VARIABLE, ""))


def checked(line: str) -> str:
    """The line as it is, or NoContact with a reason that does not repeat it."""
    if not line.strip():
        raise NoContact(f"{VARIABLE} is empty")
    if not (line.isascii() and line.isprintable()):
        raise NoContact(f"{VARIABLE} holds a line break or a character that is not plain ASCII")
    if not _EMAIL.search(line):
        raise NoContact(f"{VARIABLE} holds no email address")
    if len(line) > MAX_CONTACT:
        raise NoContact(f"{VARIABLE} is longer than {MAX_CONTACT} characters")
    return line


# ── the addresses ──────────────────────────────────────────────────────────────────────────────────────────────────
def submissions(cik: int) -> str:
    return f"https://data.sec.gov/submissions/CIK{cik:010d}.json"


def company_facts(cik: int) -> str:
    return f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json"


def report_file(cik: int, accession: str, name: str) -> str:
    """A file in the folder of one report; `accession` is the report's number as the SEC writes it, 0000000011-26-000001. The number
    and the name come from an answer: what has another form makes an address the reader refuses."""
    return f"https://www.sec.gov/Archives/edgar/data/{cik}/{accession.replace('-', '')}/{name}"


def frame(tag: str, year: int) -> str:
    """One figure of a calendar year for every company that files it: the "frames" service of the page PAGES["services"]. FROM MEMORY: the
    form of the address and of its answer (ingest/companies/peers.py reads it with care)."""
    return f"https://data.sec.gov/api/xbrl/frames/us-gaap/{tag}/USD/CY{year}.json"


# ── the reader ─────────────────────────────────────────────────────────────────────────────────────────────────────
class Reader:
    """One for a run. Only the tests give a transport, a clock, a sleep or another time limit. `also`: one more form of address, the annual
    report itself (peers.REPORT), for the job and the proof of the peers; every other reader refuses it."""

    def __init__(self, contact: str, *, also: tuple[re.Pattern[str], ...] = (), transport: httpx.BaseTransport | None = None, clock: Callable[[], float] = time.monotonic,
                 sleep: Callable[[float], None] = time.sleep, seconds: float = SECONDS) -> None:
        self._contact = checked(contact)
        self._allowed = (*ALLOWED, *also)
        self._words, self._packed = _looks(self._contact)
        self._clock, self._sleep, self._seconds = clock, sleep, seconds
        self._last: float | None = None  # when the last request started
        self._stopped: str | None = None
        self._client = httpx.Client(headers={"User-Agent": self._contact, "Accept-Encoding": "gzip"}, timeout=seconds, verify=True,
                                    trust_env=False, follow_redirects=False, cookies=CookieJar(DefaultCookiePolicy(allowed_domains=[])),
                                    transport=transport)

    def get(self, address: str) -> bytes:
        """The answer's bytes, unpacked."""
        if not any(form.fullmatch(address) for form in self._allowed):
            raise NotRead("the address is not one this reader may ask")
        if self._stopped:
            raise Stopped(self._stopped)
        self._wait()
        failure: Exception
        try:
            return within(self._seconds, lambda: self._ask(address))
        except (NotRead, Stopped) as exc:
            failure = exc
        except (DeadlinePassed, httpx.TimeoutException):
            failure = Stopped("the SEC did not answer in time")
        except Exception:  # noqa: BLE001 — its text could repeat what was sent
            failure = Stopped("the connection to the SEC failed")
        if isinstance(failure, Stopped):
            self._stopped = str(failure)
        raise failure  # outside the `except`, so that the first error does not travel with it

    def now(self) -> float:
        """The reader's clock, in seconds: what a budget of time inside a run is measured by (peers.Peers.reading)."""
        return self._clock()

    def holds_contact(self, data: bytes) -> bool:
        """Whether the line's email address, its name, or the part before the "@" stands in `data`, also when written with
        escapes or in base64. What cannot be judged — no plain text, or escapes without an end — counts as holding it."""
        try:
            text = text_of(data)
        except NotRead:
            return True
        for _ in range(_ROUNDS):
            folded = text.casefold()
            if any(word.search(folded) for word in self._words) or any(form in text for form in self._packed):
                return True
            opened = unquote(html.unescape(_ESCAPED.sub(_letter, text)))
            if opened == text:
                return False
            text = opened
        return True

    def _wait(self) -> None:
        if self._last is not None:
            while (left := self._last + PAUSE - self._clock()) > 1e-6:
                self._sleep(left)
        self._last = self._clock()

    def _ask(self, address: str) -> bytes:
        with self._client.stream("GET", address) as response:
            status = response.status_code
            if status == 404:
                raise NotThere("the SEC has nothing at this address")
            if status in (401, 403, 429):
                raise Stopped(f"the SEC refused the request (HTTP {status})")
            if 300 <= status < 400:
                raise NotRead("the address has moved, and no redirect is followed")
            if status != 200:
                raise Stopped(f"the SEC's server failed (HTTP {status})")
            return _unpacked(response)


def _letter(escape: re.Match[str]) -> str:
    code = escape[1] or escape[2]
    return chr(int(code, 16)) if code else " "  # \n, \r and \t


def _looks(contact: str) -> tuple[list[re.Pattern[str]], set[str]]:
    """What to look for: patterns for a text in small letters, and pieces of base64. A short word, or one any page may
    hold, is left out: it would refuse an answer that has nothing to do with the line."""
    emails = _EMAIL.findall(contact)
    name = re.findall(r"[^\s<>()\[\],;:\"']+", _EMAIL.sub(" ", contact))
    single = [email.partition("@")[0] for email in emails] + (name if len(name) == 1 else [])
    parts = [[word] for word in single if len(word) >= _LONG_WORD and word.casefold() not in _ON_ANY_PAGE]
    if len(name) > 1 and len(" ".join(name)) >= _LONG_NAME:
        parts.append(name)
    words = [re.compile(re.escape(email.casefold())) for email in emails]
    words += [re.compile(r"(?<![a-z0-9])" + r"[\s+_]+".join(re.escape(word.casefold()) for word in part) + r"(?![a-z0-9])") for part in parts]
    packed: set[str] = set()
    for text in {form for found in (*emails, *map(" ".join, parts)) for form in (found, found.lower())}:
        for offset in range(3):  # where it may begin in a group of three bytes; only the letters no neighbour changes
            raw = bytes(offset) + text.encode()
            piece = base64.b64encode(raw).decode()[(0, 2, 3)[offset]:len(raw) * 8 // 6]
            if len(piece) >= _LONG_WORD:
                packed |= {piece, piece.replace("+", "-").replace("/", "_")}
    return words, packed


def text_of(body: bytes) -> str:
    """An answer as text. The SEC's are UTF-8; another encoding or a packed body could hide what is looked for in it."""
    try:
        text = body.decode("utf-8")
    except UnicodeDecodeError:
        text = "\0"
    if "\0" in text:
        raise NotRead("the answer is not plain UTF-8 text")
    return text


def _unpacked(response: httpx.Response) -> bytes:
    """The body, counted while it is unpacked: a few kilobytes can unpack to gigabytes."""
    encoding = response.headers.get("Content-Encoding", "identity").strip().lower()
    if encoding not in ("identity", "gzip"):
        raise NotRead("the answer is packed in a way this reader does not open")
    opener = zlib.decompressobj(wbits=31) if encoding == "gzip" else None
    body = bytearray()
    for chunk in response.iter_raw():
        try:
            body += opener.decompress(chunk, MAX_BYTES + 1 - len(body)) if opener else chunk
        except zlib.error:
            raise NotRead("the packed answer is damaged") from None
        if len(body) > MAX_BYTES:
            raise NotRead("the answer is larger than this reader takes")
    if opener and not opener.eof:
        raise NotRead("the packed answer is cut short")
    return bytes(body)


def parsed(body: bytes) -> Any:
    """The JSON of an answer, numbers with a point as Decimal: a figure stays as it was sent."""
    try:
        return json.loads(body, parse_float=Decimal)
    except (ValueError, RecursionError):
        raise NotRead("the answer is not JSON") from None


# ── what the answers hold: every name of a field here is from memory ────────────────────────────────────────────────
@dataclass(frozen=True)
class Record:
    """What the SEC says of a company itself."""

    name: str
    tickers: tuple[str, ...]
    industry_code: str  # its SIC code; empty when the record carries none
    year_end_month: int | None
    business_country: str | None = None  # of its business address: ISO, two letters; None when it is not known for certain
    registered_country: str | None = None  # of its incorporation
    industry: str = ""  # the SEC's own words for the code
    annual_form: str | None = None  # of its newest annual report: 10-K, 20-F or 40-F; None when the record lists none
    structured: bool = False  # whether that report came with figures a program can read


ANNUAL = ("10-K", "20-F", "40-F")
# The SEC's own two letters of a place, FROM MEMORY and not from a page we read (_SEEN: met in records and covers on 2027-01-02). A state is the United States; any other code is a place abroad, and it counts only when the record's own words beside it
# name the same country.
_STATES = frozenset("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA PR RI SC SD TN"
                    " TX UT VT VA WA WV WI WY".split())
_ABROAD = {**dict.fromkeys(("A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "B0"), ("CA", "canada")),
           "Z4": ("CA", "canada"), "2M": ("DE", "germany"), "C1": ("AR", "argentina"), "C3": ("AU", "australia"), "C9": ("BE", "belgium"), "D0": ("BM", "bermuda"),
           "D5": ("BR", "brazil"), "F3": ("CL", "chile"), "F5": ("TW", "taiwan"), "F8": ("CO", "colombia"), "G7": ("DK", "denmark"), "H9": ("FI", "finland"),
           "I0": ("FR", "france"), "K7": ("IN", "india"), "L6": ("IT", "italy"), "M5": ("KR", "korea"), "O5": ("MX", "mexico"), "Q8": ("NO", "norway"),
           "T3": ("ZA", "south africa"), "U3": ("ES", "spain"), "V7": ("SE", "sweden"), "E9": ("KY", "cayman"), "F4": ("CN", "china"), "K3": ("HK", "hong kong"), "L2": ("IE", "ireland"),
           "L3": ("IL", "israel"), "M0": ("JP", "japan"), "N4": ("LU", "luxembourg"), "P7": ("NL", "netherlands"), "U0": ("SG", "singapore"),
           "V8": ("CH", "switzerland"), "X0": ("GB", "united kingdom")}


_SEEN = frozenset(("2M", "A8", "E9", "F5", "G7", "K3", "M0", "U3", "X0", "Z4"))
NAME_OF = {"US": "the United States", "GB": "the United Kingdom", "NL": "the Netherlands", "KY": "the Cayman Islands", "KR": "South Korea"}  # in words for the owner
NAME_OF = {country: words.title() for country, words in _ABROAD.values()} | NAME_OF


def country_of(code: Any, words: Any) -> str | None:
    """The country a place of the record is in, or None: an unknown place is said to be unknown, never guessed."""
    if not isinstance(code, str):
        return None
    if code in _STATES:
        return "US"
    country, name = _ABROAD.get(code, (None, ""))
    return country if country and isinstance(words, str) and name in words.casefold() else None


def country_on_cover(code: Any) -> str | None:
    """The country of the two letters alone, as a report's own cover gives its place of incorporation (`EntityIncorporationStateCountryCode`): the
    cover prints the words in another place, so here the code stands by itself, and only one we have met counts. None: no code, or another."""
    return "US" if code in _STATES else _ABROAD[code][0] if code in _SEEN else None


def newest_annual(answer: dict[str, Any]) -> tuple[str | None, bool]:
    """The form of the newest annual report the record lists (without an amendment's mark), and whether it holds figures in structured form."""
    try:
        recent = answer["filings"]["recent"]
        forms, days, marks = recent["form"], recent["filingDate"], recent.get("isXBRL") or [0] * len(recent["form"])
        rows = [(day, form.removesuffix("/A").removesuffix("T"), mark == 1) for form, day, mark in zip(forms, days, marks, strict=True)
                if isinstance(form, str) and isinstance(day, str) and form.removesuffix("/A").removesuffix("T") in ANNUAL]
    except (KeyError, TypeError, AttributeError, ValueError):
        return None, False
    return max(rows)[1:] if rows else (None, False)


def ticker_numbers(answer: Any) -> dict[str, int]:
    """Ticker → the SEC's number, from its ticker list; nothing when the list has another shape."""
    rows = answer.values() if isinstance(answer, dict) else answer if isinstance(answer, list) else ()
    return {row["ticker"]: row["cik_str"] for row in rows
            if isinstance(row, dict) and isinstance(row.get("ticker"), str) and type(row.get("cik_str")) is int and 0 < row["cik_str"] < 10**10}


def is_about(answer: Any, cik: int) -> bool:
    """Whether an answer names the number that was asked for; one that names none is about nobody."""
    number = answer.get("cik") if isinstance(answer, dict) else None
    if isinstance(number, str) and re.fullmatch(r"[0-9]{1,10}", number):  # the record writes it as a text, with leading zeros
        number = int(number)
    return type(number) is int and number == cik


def record_of(answer: Any) -> Record:
    if not isinstance(answer, dict) or not isinstance(answer.get("name"), str) or not (name := plain(answer["name"])):
        raise NotRead("the company's record has another shape than the one expected")
    tickers = answer.get("tickers")
    code, words = str(answer.get("sic") or "").strip(), answer.get("sicDescription")
    addresses = answer.get("addresses")
    business = addresses.get("business") if isinstance(addresses, dict) else None
    business = business if isinstance(business, dict) else {}
    annual_form, structured = newest_annual(answer)
    # a place abroad stands in one of two pairs of fields: the older records fill the first, newer ones the second
    return Record(name[:300], tuple(one for one in tickers if isinstance(one, str)) if isinstance(tickers, list) else (),
                  code if re.fullmatch(r"[0-9]{3,4}", code) else "", _year_end(answer.get("fiscalYearEnd")),
                  country_of(business.get("stateOrCountry"), business.get("stateOrCountryDescription")) or country_of(business.get("countryCode"), business.get("country")),
                  country_of(answer.get("stateOfIncorporation"), answer.get("stateOfIncorporationDescription")),
                  plain(words)[:100].strip() if isinstance(words, str) else "", annual_form, structured)


def plain(text: str) -> str:
    return " ".join("".join(letter if letter.isprintable() else " " for letter in text).split())


def _year_end(text: Any) -> int | None:
    """The month of "0630"; a year of 52 or 53 weeks that ends in a month's first seven days belongs to the month before,
    as in figures.Column."""
    if not isinstance(text, str) or not re.fullmatch(r"(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])", text):
        return None
    month = int(text[:2])
    return month if int(text[2:]) > 7 else (month - 2) % 12 + 1
