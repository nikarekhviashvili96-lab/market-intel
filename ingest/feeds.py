"""News (Finnhub general market news) and the Regulatory Radar (regulators' RSS/Atom feeds) — SPEC-0004 REQ-404–REQ-407.

Only five facts of an item are stored: title, link, source (the publisher), category and date (owner, 2026-11-29);
never a summary, a body or an image. One table, `markets.feed_items`, append-only, one row per link (a link already
stored is skipped). One run record per source in `core.job_runs`.

- Finnhub: `GET https://finnhub.io/api/v1/news?category=general&token=…` → a JSON list of
  `{category, datetime (unix seconds), headline, id, image, related, source, summary, url}`; the token
  (`FINNHUB_API_KEY`) is never printed or stored: error texts are built here and an error body has it replaced.
- Regulators: the feeds in FEEDS (checked 2026-11-29, docs/domain/news-and-radar-sources.md) — RSS 2.0, RSS 1.0
  (RDF, BIS) or Atom. A feed with an entity declaration is refused before parsing (no entity expansion), and so is
  one larger than MAX_BYTES. A regulator with no working feed (the National Bank of Georgia) is not listed.
- SPEC-0013: SRB, FDIC (GovDelivery), ADB (FeedBurner), EIB and AIIB feeds; the World Bank's public search API
  (parse_worldbank); and the AI sources in AI_FEEDS, stored with region 'ai' (docs/domain/radar-sources.md,
  docs/domain/ai-news-sources.md, checked 2026-12-12). IMF, IADI, EBRD, Anthropic and Meta AI have no feed a script
  can read and are not listed.
- SPEC-0021: News → Investing's outlets in INVESTING_FEEDS, region 'investing' (docs/domain/investing-news-sources.md,
  checked 2026-12-22 and 2026-12-25); never given to an AI model. They are asked only after every other source is
  stored, and read more strictly: `_fetch_outlet`, `read_outlet`.
- SPEC-0018 step C: country news for the five Emerging Markets countries, the outlets in COUNTRY_FEEDS, region 'em'
  (docs/domain/economy-central-asia-caucasus-sources.md §4 and §6, checked 2026-12-25). Asked last of all; only items
  whose title names one of the five are stored, with the result of the rule in ingest/country_news.py.
- SPEC-0020: three AI companies' own posts in AI_OUTLETS, region 'ai' (docs/domain/ai-news-sources.md, checked
  2026-12-25), read as Investing's outlets are and after the country news.

News and Radar never fail the daily job: a source that fails is recorded as failed and printed as a note. One thing does:
an error nobody expected (a fault of this code) in a source that is not an outlet of these three groups. Every source
is still stored and printed, and then the job ends red (FeedRun.fault).
"""

from __future__ import annotations

import datetime as dt
import email.utils
import re
import threading
import time
import traceback
import urllib.parse
import uuid
import xml.etree.ElementTree as ET
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import httpx
import psycopg

from ingest import country_news
from ingest.fred import FredParseError
from ingest.job import SourceError

FINNHUB_URL = "https://finnhub.io/api/v1/news"
MAX_BYTES = 5_000_000
MAX_TITLE = 500
USER_AGENT = "market-intel/1.0 (personal dashboard; RSS reader)"


@dataclass(frozen=True)
class Feed:
    label: str  # the category shown when the item carries none of its own
    url: str
    item_category: bool = False  # the feed's own <category> names the topic (the Fed's does)
    only: str | None = None  # keep only items tagged with this <category> (a regional outlet's "Georgia")
    skip: tuple[str, ...] = ()  # drop items tagged with any of these (sponsored or partner content)
    lifestyle: bool = False  # drop lifestyle headlines (D-041), as for Finnhub's news
    newest: int | None = None  # keep only this many of the newest items, so one busy outlet cannot fill the list
    exclude: str | None = None  # drop items whose title matches this pattern (a feed that mixes in jobs or tenders)


# A vacancy, a tender or a procurement notice is not regulatory news (SPEC-0013: the SRB's feed mixes them in).
_NOT_NEWS = (
    r"\b(?:vacanc(?:y|ies)|recruitment|traineeships?|call for (?:tenders?|expressions? of interest|applications)"
    r"|tenders?|procurements?|ex-ante publicity|negotiated procedure|contract notice|award of (?:a )?contract"
    r"|provision of (?:advice|services)|specialist|officer|assistant|job opening|selection procedure)\b"
)
# A title in German on FINMA's English feed (owner, 2026-12-22: the Radar stays English): words no English title has.
_GERMAN_TITLE = r"\b(?:und|für|über|zur|vom|sowie)\b"

# source id (core.sources) → its feeds; the publisher shown is the source's short name
FEEDS: dict[str, tuple[str, tuple[Feed, ...]]] = {
    "bis": ("BIS", (
        Feed("Press release", "https://www.bis.org/doclist/all_pressrels.rss"),
        Feed("Speech", "https://www.bis.org/doclist/mgmtspeeches.rss"),
        Feed("Publication", "https://www.bis.org/doclist/bis_fsi_publs.rss"),
    )),
    "fsb": ("FSB", (Feed("Publication", "https://www.fsb.org/feed/"),)),
    "ecb": ("ECB", (
        Feed("Press release", "https://www.ecb.europa.eu/rss/press.html"),
        Feed("Publication", "https://www.ecb.europa.eu/rss/pub.html"),
    )),
    "eba": ("EBA", (Feed("News", "https://www.eba.europa.eu/news-press/news/rss.xml"),)),
    "fed": ("Federal Reserve", (Feed("Press release", "https://www.federalreserve.gov/feeds/press_all.xml", True),)),
    "boe": ("Bank of England", (
        Feed("News", "https://www.bankofengland.co.uk/rss/news"),
        Feed("Publication", "https://www.bankofengland.co.uk/rss/publications"),
    )),
    # SPEC-0013 (checked 2026-12-12, docs/domain/radar-sources.md): resolution and deposit insurance, then the
    # development banks — news and press releases only. The SRB's one feed mixes in vacancies and tenders; the FDIC's
    # feeds are its own GovDelivery topics (fdic.gov itself refuses automated readers); ADB's is its FeedBurner feed
    # (adb.org refuses automated readers). The World Bank has no feed: its public search API, WORLD_BANK_URL below.
    "srb": ("SRB", (Feed("News", "https://www.srb.europa.eu/en/rss", exclude=_NOT_NEWS),)),
    "fdic": ("FDIC", (
        Feed("Press release", "https://public.govdelivery.com/topics/USFDIC_26/feed.rss"),
        Feed("Speech", "https://public.govdelivery.com/topics/USFDIC_28/feed.rss"),
        Feed("Letter", "https://public.govdelivery.com/topics/USFDIC_19/feed.rss"),
    )),
    "adb": ("ADB", (Feed("Press release", "https://feeds.feedburner.com/adb_news", exclude=_NOT_NEWS),)),
    "eib": ("EIB", (
        Feed("Press release", "https://www.eib.org/en/press/all/index.rss", exclude=_NOT_NEWS),
        Feed("Publication", "https://www.eib.org/en/infocentre/publications/index.rss", exclude=_NOT_NEWS),
    )),
    "aiib": ("AIIB", (Feed("News", "https://www.aiib.org/en/rss/aiib-news-rss.xml", exclude=_NOT_NEWS),)),
    # Owner, 2026-12-22 (checked that day, docs/domain/radar-sources.md). FINMA's English news feed names each item's
    # kind in its <category> and mixes in the Swiss sanction-list notices (German titles, with a feed of their own):
    # those two categories are skipped, and so is the rare speech published with a German title only.
    "finma": ("FINMA", (Feed("News", "https://www.finma.ch/en/rss/news/", item_category=True,
                             skip=("Financial sanction", "International sanction"), exclude=_GERMAN_TITLE),)),
    # The ESRB's own three feeds: press releases and speeches, publications, and its policy acts (opinions, warnings,
    # recommendations, responses). Its fourth feed, national authorities' notifications, is not read.
    "esrb": ("ESRB", (
        Feed("News", "https://www.esrb.europa.eu/rss/press.xml"),
        Feed("Publication", "https://www.esrb.europa.eu/rss/pub.rss"),
        Feed("Policy", "https://www.esrb.europa.eu/rss/esrb_policy.rss"),
    )),
}

# The World Bank (SPEC-0013): no RSS or Atom feed answers on worldbank.org; its public search API's news collection
# does. Press releases and statements, and flagship reports by name — never a project, procurement or other document.
WORLD_BANK_URL = "https://search.worldbank.org/api/v2/news"
WORLD_BANK_PARAMS = {
    "format": "json", "rows": "60", "lang_exact": "English", "srt": "lnchdt", "order": "desc",
    "fl": "title,url,lnchdt,displayconttype",
}
_WB_TYPES = {"Press Release": "Press release", "Statement": "Statement"}
_FLAGSHIP = re.compile(
    r"\b(?:global economic prospects|world development report|commodity markets outlook|international debt report"
    r"|business ready|global findex|poverty, prosperity,? and planet|economic update|world bank annual report)\b",
    re.IGNORECASE,
)

# SPEC-0013: News → AI. The free official feeds of AI labs and the AI sections of three outlets (checked 2026-12-12,
# docs/domain/ai-news-sources.md); Anthropic and Meta AI publish no feed. Stored as News with region "ai"; owner-only.
AI_FEEDS: dict[str, tuple[str, tuple[Feed, ...]]] = {
    "openai": ("OpenAI", (Feed("News", "https://openai.com/news/rss.xml", newest=20),)),  # the feed holds every post
    "deepmind": ("Google DeepMind", (Feed("News", "https://deepmind.google/blog/rss.xml", newest=20),)),
    "mittr": ("MIT Technology Review", (
        Feed("News", "https://www.technologyreview.com/topic/artificial-intelligence/feed"),)),
    "arstechnica": ("Ars Technica", (Feed("News", "https://arstechnica.com/ai/feed/"),)),
    "theverge": ("The Verge", (Feed("News", "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml"),)),
}

# SPEC-0012: Georgia news — free RSS from outlets with different editorial lines (checked 2026-12-12 and 2026-12-13,
# docs/domain/georgia-sources.md "Georgia news"), stored as News with region "georgia". English first; Georgian where
# an outlet's line is otherwise missing. Each source is owner-only (no outlet's terms found allow sharing).
GEORGIA_FEEDS: dict[str, tuple[str, tuple[Feed, ...]]] = {
    # 1TV removed (owner, 2026-12-13): its feed answers HTTP 403 to GitHub's runners; its past items stay stored, unshown
    "ocmedia": ("OC Media", (Feed("News", "https://oc-media.org/feed/", only="Georgia",
                                  skip=("#paid-content", "#main-paid-content"), lifestyle=True),)),
    "jamnews": ("JAMnews", (Feed("News", "https://jam-news.net/feed/", only="Georgia", lifestyle=True),)),
    # ~30 items a day against the others' ~5–10: its 10 newest per run, so one outlet's line does not fill the page
    "netgazeti": ("Netgazeti", (Feed("News", "https://netgazeti.ge/feed/", lifestyle=True, newest=10),)),
    "forbesge": ("Forbes Georgia", (Feed("News", "https://forbes.ge/feed/", skip=("პარტნიორის კონტენტი",),
                                         lifestyle=True),)),
}


@dataclass(frozen=True)
class Outlet:
    publisher: str
    url: str
    site: str  # its own site: the feed is read from it, and an item is kept only when its link is on it
    only: str | None = None  # as in Feed
    newest: int | None = None  # as in Feed


# SPEC-0021 REQ-2103: News → Investing. Feeds the owner said yes to on 2026-12-22 (§4.1), one source per outlet,
# owner-only, title and link only. No headline is dropped here by its title: the site decides what it shows
# (web/lib/news-investing.ts). Private Equity Wire's and Hedgeweek's feeds hold 100 items each: their ten newest a run.
# CNBC's two feeds are not read: a link is one row, under the source that stores it first, so a CNBC article stored here
# would never be Finnhub's, and would be missing from Global, the AI tab, the Overview and the Digest (PLAN-0009, deviations).
INVESTING_FEEDS: dict[str, Outlet] = {
    "semafor": Outlet("Semafor", "https://www.semafor.com/rss.xml", "semafor.com", only="Business"),
    "pewire": Outlet("Private Equity Wire", "https://privateequitywire.com/feed/", "privateequitywire.com", newest=10),
    "hedgeweek": Outlet("Hedgeweek", "https://hedgeweek.com/feed/", "hedgeweek.com", newest=10),
    "altcredit": Outlet("Alternative Credit Investor", "https://alternativecreditinvestor.com/feed/",
                        "alternativecreditinvestor.com"),
}
# SPEC-0018 REQ-1808: country news for Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan, region 'em'. Groups N1
# (Eurasianet: shareable), N2 and N3 (owner-only; The Times of Central Asia and 24.kg never shared). No title of an N3
# outlet is ever written to a log, a fixture or a file (D-106). APA, RFE/RL and Azatutyun are left out by the owner's
# decision of 2026-12-25 and are not to be read in any other way.
COUNTRY_FEEDS: dict[str, tuple[Outlet, ...]] = {
    "eurasianet": (Outlet("Eurasianet", "https://eurasianet.org/rss", "eurasianet.org"),),
    "astanatimes": (Outlet("The Astana Times", "https://astanatimes.com/feed/", "astanatimes.com"),),
    "kursiv": (Outlet("Kursiv Media", "https://kz.kursiv.media/en/feed/", "kursiv.media"),),
    "cbunews": (Outlet("Central Bank of Uzbekistan", "https://cbu.uz/en/press_center/releases/rss/", "cbu.uz"),
                Outlet("Central Bank of Uzbekistan", "https://cbu.uz/en/press_center/news/rss/", "cbu.uz")),
    "newsam": (Outlet("News.am", "https://news.am/eng/rss/", "news.am"),),
    "bne": (Outlet("bne IntelliNews", "https://www.intellinews.com/feed", "intellinews.com"),),
    "timesca": (Outlet("The Times of Central Asia", "https://timesca.com/feed/", "timesca.com"),),
    "kg24": (Outlet("24.kg", "https://24.kg/english/rss/", "24.kg"),),
}
# SPEC-0020 REQ-2011 (owner, 2026-12-22): three more AI companies' own posts, region 'ai', owner-only. NVIDIA's feed is
# its whole blog: News → AI shows only its items that pass the AI keyword rule (web/lib/ai-news.ts onAiTab).
AI_OUTLETS: dict[str, Outlet] = {
    "googleai": Outlet("Google", "https://blog.google/technology/ai/rss/", "blog.google", newest=20),
    "mistral": Outlet("Mistral", "https://mistral.ai/rss.xml", "mistral.ai", newest=20),
    "nvidia": Outlet("NVIDIA", "https://blogs.nvidia.com/feed/", "blogs.nvidia.com", newest=20),
}
OUTLET_SECONDS = 60  # one outlet's whole answer, redirects included
OUTLETS_WAIT = 75.0  # all of them together (they are asked at the same time)
_clock = time.monotonic

# SPEC-0016 REQ-1651: Georgia news from Google News' RSS search — English, the last two days, never the bare word
# "Georgia" (the US state fills such a search). The publisher of each item is the feed's own <source>. The query still
# returns many US-state items ("Georgia's …"): an item is kept only when is_country() lets it in (its title names the
# country, or its publisher is a Georgian or regional outlet), and is_us_state() still drops by title and publisher.
GOOGLE_NEWS_ID = "googlenews"
GOOGLE_NEWS_GEORGIA_URL = (
    "https://news.google.com/rss/search?q=Tbilisi%20OR%20%22Georgian%20Dream%22%20OR%20%22Georgia%27s%22%20when%3A2d"
    "&hl=en-US&gl=US&ceid=US:en"
)

_ATOM = "{http://www.w3.org/2005/Atom}"
_RSS1 = "{http://purl.org/rss/1.0/}"
_DC = "{http://purl.org/dc/elements/1.1/}"
_ENTITY = re.compile(rb"<!ENTITY", re.I)


class FeedParseError(FredParseError):
    """The answer is not a feed (or a news list); nothing from it may be stored."""


@dataclass(frozen=True)
class FeedItem:
    title: str
    link: str
    publisher: str
    category: str
    published_at: dt.datetime  # timezone-aware, UTC
    image_url: str | None = None  # Finnhub's picture (owner, 2026-12-08); https only, the site shows it via its image route


def _clean(text: str | None) -> str:
    return " ".join((text or "").split())


def _link_ok(link: str) -> bool:
    return bool(re.fullmatch(r"https?://[^\s\"'<>]{3,2000}", link))


def _parse_date(text: str) -> dt.datetime | None:
    text = text.strip()
    if not text:
        return None
    try:
        stamp = dt.datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        try:
            stamp = email.utils.parsedate_to_datetime(text)
        except (TypeError, ValueError, IndexError, OverflowError):  # the last: a time zone of a million hours
            try:
                stamp = dt.datetime.strptime(text, "%B %d, %Y")  # AIIB's "December 08, 2026" (SPEC-0013)
            except ValueError:
                return None
    if stamp is None:
        return None
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=dt.timezone.utc)
    try:
        return stamp.astimezone(dt.timezone.utc)
    except OverflowError:  # the last day of year 9999, west of Greenwich: no usable date
        return None


# D-108: a CDATA section (left as it is), or an "&" that does not begin a reference ("&amp;", "&#38;", "&#x26;",
# "&name;"). The ECB's publications feed sent "R&D" inside a <description> from 2026-12-18 on.
_AMPERSAND = re.compile(rb"&(?![A-Za-z_][A-Za-z0-9._-]*;|#[0-9]+;|#x[0-9A-Fa-f]+;)")
_BARE_AMPERSAND = re.compile(rb"<!\[CDATA\[.*?\]\]>|" + _AMPERSAND.pattern, re.DOTALL)


def _repair_ampersands(data: bytes) -> bytes:
    """Every bare "&" outside CDATA as "&amp;". After the last "]]>" no section can close, so there the openings are not
    looked for: a file full of them would be searched to its end once per opening (minutes, for one of 5 MB)."""
    def amp(m: re.Match[bytes]) -> bytes:
        return b"&amp;" if m.group() == b"&" else m.group()

    last = data.rfind(b"]]>") + 3 if b"]]>" in data else 0
    return _BARE_AMPERSAND.sub(amp, data[:last]) + _AMPERSAND.sub(b"&amp;", data[last:])


def _parse_xml(data: bytes, label: str) -> ET.Element:
    """The document's root. Refused: one larger than MAX_BYTES, one that declares entities, one that is not
    well-formed. One fault is repaired, and only after the document as sent has failed to parse: an "&" that begins no
    reference is read as the character "&" (D-108). Any other fault — an unclosed tag, a stray "<", an entity XML does
    not define — still refuses the whole feed."""
    if len(data) > MAX_BYTES:
        raise FeedParseError(f"{label}: the feed is larger than {MAX_BYTES} bytes")
    if _ENTITY.search(data):
        raise FeedParseError(f"{label}: the feed declares XML entities; refused")
    try:
        return ET.fromstring(data)
    except ET.ParseError:
        repaired = _repair_ampersands(data)
        if repaired != data:
            try:
                return ET.fromstring(repaired)
            except ET.ParseError:
                pass
        raise FeedParseError(f"{label}: the feed is not well-formed XML") from None


def parse_feed(data: bytes, publisher: str, feed: Feed) -> list[FeedItem]:
    """An RSS 2.0, RSS 1.0 (RDF) or Atom document → its items with a title, an http(s) link and a date."""
    root = _parse_xml(data, publisher)

    entries: list[tuple[str, str, str, str]] = []  # title, link, date text, own category
    tags: list[set[str]] = []  # every <category> of each entry (RSS 2.0 only), for Feed.only and Feed.skip
    if root.tag == "rss":
        for item in root.iter("item"):
            entries.append((
                item.findtext("title") or "",
                (item.findtext("link") or "").strip(),
                item.findtext("pubDate") or item.findtext(f"{_DC}date") or "",
                item.findtext("category") or "",
            ))
            tags.append({_clean(c.text).lower() for c in item.findall("category")})
    elif root.tag.endswith("RDF"):
        for item in root.iter(f"{_RSS1}item"):
            entries.append((
                item.findtext(f"{_RSS1}title") or item.findtext(f"{_DC}title") or "",
                (item.findtext(f"{_RSS1}link") or "").strip(),
                item.findtext(f"{_DC}date") or "",
                "",
            ))
    elif root.tag == f"{_ATOM}feed":
        for entry in root.iter(f"{_ATOM}entry"):
            link = ""
            for el in entry.findall(f"{_ATOM}link"):
                if el.get("rel", "alternate") == "alternate" and el.get("href"):
                    link = el.get("href", "").strip()
                    break
            entries.append((
                entry.findtext(f"{_ATOM}title") or "",
                link,
                entry.findtext(f"{_ATOM}published") or entry.findtext(f"{_ATOM}updated") or "",
                "",
            ))
    else:
        raise FeedParseError(f"{publisher}: not an RSS or Atom feed")

    items: list[FeedItem] = []
    readable = 0
    for i, (title, link, date_text, own_category) in enumerate(entries):
        title = _clean(title)[:MAX_TITLE]
        when = _parse_date(date_text)
        if not title or not _link_ok(link) or when is None:
            continue  # an item without a title, a usable link or a date is not shown
        readable += 1
        have = tags[i] if i < len(tags) else set()
        if feed.only and feed.only.lower() not in have:
            continue  # SPEC-0012: a regional outlet's item about another country
        if any(s.lower() in have for s in feed.skip):
            continue  # sponsored or partner content
        if feed.lifestyle and is_lifestyle(title):
            continue  # D-041's filter, the same for Georgia news (SPEC-0012 REQ-1206)
        if feed.exclude and re.search(feed.exclude, title, re.IGNORECASE):
            continue  # a vacancy, a tender or a procurement notice (SPEC-0013)
        category = _clean(own_category)[:60] if feed.item_category and _clean(own_category) else feed.label
        items.append(FeedItem(title, link, publisher, category, when))
    if not readable:  # a filtered feed may have nothing about Georgia today; a feed with no readable item is broken
        raise FeedParseError(f"{publisher}: the feed has no item with a title, a link and a date")
    if feed.newest is not None:
        items = sorted(items, key=lambda it: it.published_at, reverse=True)[: feed.newest]
    return items


# ── News → Investing's outlets (SPEC-0021): their own site, in plain UTF-8, dated by now ─────────────────────────────
_XML_ENCODING = re.compile(rb"^\s*<\?xml[^>]*?encoding\s*=\s*[\"']([^\"'>]*)", re.I)


def _on_site(url: str, site: str) -> bool:
    """An https address on `site` or a subdomain of it, with no user name and no port of its own."""
    try:
        parts = urllib.parse.urlsplit(url)
        host = (parts.hostname or "").lower()
        # a host of plain letters only: a browser ends the host at a backslash, urllib does not
        return (parts.scheme == "https" and parts.netloc.lower() == host and re.fullmatch(r"[a-z0-9.-]+", host) is not None
                and (host == site or host.endswith("." + site)))
    except ValueError:
        return False


def _refuse_not_utf8(data: bytes, outlet: Outlet) -> None:
    encoding = _XML_ENCODING.search(data)
    if b"\0" in data or data.startswith((b"\xff\xfe", b"\xfe\xff")) or (encoding and encoding[1].lower() != b"utf-8"):
        raise FeedParseError(f"{outlet.publisher}: the feed is not UTF-8 text; refused")  # _ENTITY reads UTF-8 only


def read_outlet(data: bytes, outlet: Outlet, now: dt.datetime) -> tuple[list[FeedItem], int]:
    """(the outlet's items, how many were dropped because their link is not on its own site or their date is more than a
    day ahead). An outlet's feed can so never store a regulator's address, nor stand first in the list for years."""
    _refuse_not_utf8(data, outlet)
    found = unique(parse_feed(data, outlet.publisher, Feed("News", outlet.url, only=outlet.only)))
    items = [it for it in found if _on_site(it.link, outlet.site) and it.published_at <= now + dt.timedelta(days=1)]
    newest = sorted(items, key=lambda it: it.published_at, reverse=True)[: outlet.newest] if outlet.newest else items
    return newest, len(found) - len(items)


_RSS2 = "{http://backend.userland.com/rss2}"  # the Central Bank of Uzbekistan writes its RSS 2.0 inside this namespace


def _as_plain_feed(data: bytes, outlet: Outlet) -> bytes:
    """A country outlet's feed in the form `parse_feed` reads: the namespace above taken off, and Eurasianet's date
    "Dec 21, 2026" written as 2026-12-21. Done here, for these outlets alone: what the shared readers accept from the
    Radar and the other feeds does not change."""
    _refuse_not_utf8(data, outlet)
    root = _parse_xml(data, outlet.publisher)
    for el in root.iter():
        if isinstance(el.tag, str):
            el.tag = el.tag.removeprefix(_RSS2)
        if el.tag == "pubDate":
            try:
                el.text = dt.datetime.strptime((el.text or "").strip(), "%b %d, %Y").date().isoformat()
            except ValueError:
                pass  # any other form is left to _parse_date
    return ET.tostring(root, encoding="utf-8")


# ── Google News: Georgia the country, not the US state (SPEC-0016 REQ-1651) ────────────────────────────────────────
# Plain keyword rules, no model (as D-041's): a false drop costs one headline, a miss shows one off-topic item.
# Title rules: the state's places, politicians, institutions and — the bulk of the misses — its college and
# professional sport. Built from the answer saved on 2026-12-14 (tests/fixtures/georgia/google_news_georgia.xml).
_US_STATE_TITLE = re.compile(
    r"\b(?:"
    r"atlanta|savannah|augusta|macon|marietta|alpharetta|valdosta|ocmulgee|okefenokee|chattahoochee|stone mountain"
    r"|fulton county|cobb county|dekalb county|gwinnett|hartsfield|peach state|state of georgia"
    r"|mountain park|southern pine|healthcare portal|evening news"
    r"|georgia tech|georgia state|georgia southern|georgia power|georgia bulldogs?|university of georgia"
    r"|university system|bulldogs?|dawgs?|uga|yellow jackets|falcons|braves|kirby smart"
    r"|kemp|ossoff|warnock|raffensperger|marjorie taylor greene|stacey abrams|fani willis|perdue|trump(?:'s|’s)? desk"
    r"|medicaid|general assembly|state (?:senate|house|capitol|lawmakers?|legislat\w+)|legislative (?:building|office)"
    r"|capitol|governor|gov\.|gop|republicans?|democrats?|senate|congress(?:man|woman|ional)?|county|sheriff"
    r"|sec championship|all-sec|\bsec\b|cfp|ncaa|nfl|nba|mlb|college football|national championship|recruiting"
    r"|heisman|bednarik|butkus|quarterback|cornerback|linebacker|touchdown"
    r"|alabama|tennessee|florida|carolina|kentucky|mississippi|ole miss|lsu|auburn|clemson|texas"
    r")\b",
    re.IGNORECASE,
)
# A title that names the country outright is kept even when a word above also appears ("Tbilisi court … Senate").
# Since 2026-12-20 it is also one of the two ways INTO the section (is_country below), so no marker here may fit the
# US state: never the bare "Georgia", "Georgia's" or "Georgian" (the state's people are Georgians too) — "Georgian"
# and "Georgia's" count only with a noun the state does not have (a parliament, a prime minister, the lari …).
_COUNTRY_TITLE = re.compile(
    r"\b(?:tbilisi|georgian dream|batumi|kutaisi|rustavi|zugdidi|adjara|abkhazia|south ossetia|tskhinvali|caucasus"
    r"|kakheti|svaneti|telavi|anaklia"
    r"|kobakhidze|ivanishvili|kavelashvili|zourabichvili|papuashvili|saakashvili|lari\b|\bnbg\b|tbc bank"
    r"|national bank of georgia|(?:parliament|government|president|prime minister) of georgia\b"
    r"|georgian (?:government|parliament|president|prime minister|pm|ex-pm|foreign minist\w+|opposition|lari|wine"
    r"|orthodox church|central bank|national bank|authorities|ruling party|capital)\b"
    r"|georgia(?:'|’)s (?:\w+ )?(?:prime minister|pm|ex-pm|parliament|economy minister|foreign minist\w+"
    r"|finance minist\w+|ruling party|central bank|national bank|breakaway|occupied|lari"
    r"|eu (?:accession|candidacy|membership|bid|path|integration))\b"
    r"|council of europe|venice commission)",
    re.IGNORECASE,
)
# The other way in: the item's publisher is a Georgian outlet or a regional one that covers the country. THE one
# list (owner, 2026-12-20) — each entry is a regular expression tried, without regard to case, on the publisher's name
# and on its site address as Google News gives them in <source>. Outlets the owner does not carry (_NOT_CARRIED
# below: 1TV, Rustavi 2, Imedi …) are dropped before this list is read, so they are not named here.
GEORGIA_PUBLISHERS: tuple[str, ...] = (
    r"civil georgia", r"civil\.ge",
    r"inter ?press ?news", r"\bipn\b",
    r"agenda\.ge",
    r"georgia today", r"georgiatoday",
    r"\bbm\.ge\b", r"business media georgia",
    r"bne intellinews", r"intellinews\.com",
    r"eurasianet",
    r"\brfe/?rl\b", r"radio free europe", r"radio liberty", r"rferl\.org",
    r"\boc media\b", r"oc-media\.org",
    r"\bjam-?news\b", r"jam-news\.net",
    r"netgazeti",
    r"forbes georgia", r"forbes\.ge",
    r"commersant",
    r"caucasus watch", r"caucasian knot", r"kavkaz-uzel",
    r"^sova$", r"sovanews\.tv",
    r"\bdfwatch\b", r"democracy (?:&|and) freedom watch",
    r"georgian journal", r"\bfinchannel\b", r"caucasus business week", r"\bcbw\.ge\b",
    r"\.ge(?:/|$)",  # any site under Georgia's own top-level domain (bm.ge, georgiaonline.ge, frontnews.ge …)
)
_GEORGIA_PUBLISHER = re.compile("|".join(f"(?:{p})" for p in GEORGIA_PUBLISHERS), re.IGNORECASE)
# Publisher rules: the state's newspapers, broadcasters (by call sign) and team sites, and US sport desks.
_US_STATE_PUBLISHER = re.compile(
    r"(?:atlanta|savannah|augusta|macon|athens banner|rome news|northwest georgia|georgia recorder"
    r"|georgia public broadcasting|\bgpb\b|georgia outdoor news|georgia trend|georgia sun|capitol beat"
    r"|journal-constitution|\bajc\b|11alive|41nbc|fox 5|red & black|red and black|dawg|bulldawg|uga"
    r"|\bon3\b|247sports|yardbarker|yahoo sports|cbs sports|espn|sports illustrated|bleacher report|heavy\.com"
    r"|newsbreak|wisevoter|tribune|griffin daily news"
    r"|\b\d{0,2}w(?:sb|maz|rdw|toc|alb|jcl|sav|gxa|tvm|rbl|jbf|abe|xia|aga|anf|uga|fxl)\b)",
    re.IGNORECASE,
)
# The owner's decision of 2026-12-13 (D-069, docs/domain/georgia-sources.md): no government-leaning outlet and no
# Alia. Google News can return them, so they are dropped by the publisher's name or site.
_NOT_CARRIED = re.compile(
    r"(?:\balia\b|alia\.ge|\bimedi|rustavi ?2|\bpos ?tv\b|postv|\b1tv\b|georgian public broadcaster|first channel)",
    re.IGNORECASE,
)
# A match page of a score service is not news ("… live score and H2H results", "Line-ups …").
_MATCH_PAGE = re.compile(
    r"\b(?:live score|h2h|line-?ups?|corners and cards|highlights|vs\.? .* live|prediction|odds)\b", re.IGNORECASE)


def is_us_state(title: str, publisher: str, publisher_url: str = "") -> bool:
    """True when a Google News item is about the US state of Georgia: its publisher is one of the state's outlets or
    a US sport desk, or its title carries one of the state's words and does not name the country outright."""
    if _US_STATE_PUBLISHER.search(publisher) or _US_STATE_PUBLISHER.search(publisher_url):
        return True
    return bool(_US_STATE_TITLE.search(title)) and not _COUNTRY_TITLE.search(title)


def is_country(title: str, publisher: str, publisher_url: str = "") -> bool:
    """True when a Google News item may enter the Georgia section (owner, 2026-12-20): its title names the country
    outright, or its publisher is a Georgian or regional outlet (GEORGIA_PUBLISHERS). An item with neither is not
    stored — the query's "Georgia's" brings far more of the US state than a denylist can name."""
    if _COUNTRY_TITLE.search(title):
        return True
    return bool(_GEORGIA_PUBLISHER.search(publisher) or _GEORGIA_PUBLISHER.search(publisher_url.strip()))


_NOT_WORD = re.compile(r"[^\w\s]|_")


def strip_publisher(title: str, publisher: str) -> str:
    """Google News titles end with " - Publisher": the title without it (unchanged when it does not end so)."""
    title = _clean(title)
    for dash in (" - ", " – ", " — ", " | "):
        if publisher and title.lower().endswith(f"{dash}{publisher}".lower()):
            return title[: -len(dash) - len(publisher)].rstrip()
    return title


def normalise_title(title: str, publisher: str = "") -> str:
    """The form two titles are compared in: lower case, without a trailing "- Publisher", punctuation or extra
    spaces. "Georgia’s Opposition  Alliance Ceases to Exist - Civil Georgia" → "georgia s opposition alliance ceases
    to exist"."""
    return " ".join(_NOT_WORD.sub(" ", strip_publisher(title, publisher).lower()).split())


def drop_duplicate_titles(items: list[FeedItem], stored_titles: Iterable[str] = ()) -> list[FeedItem]:
    """Items whose normalised title is neither among `stored_titles` (titles already stored from the outlets) nor
    the title of an earlier item in the list. The first of two equal titles is kept."""
    seen = {normalise_title(t) for t in stored_titles}
    out: list[FeedItem] = []
    for it in items:
        key = normalise_title(it.title, it.publisher)
        if key and key not in seen:
            seen.add(key)
            out.append(it)
    return out


@dataclass(frozen=True)
class GoogleNewsAnswer:
    items: list[FeedItem]  # kept: about the country, from a carried publisher, a headline
    readable: int  # items with a title, a link, a date and a publisher, before any rule
    us_state: int  # dropped by is_us_state
    not_carried: int  # dropped by the owner's outlet decision (D-069)
    match_pages: int  # dropped as a score service's match page or a lifestyle headline
    not_country: int = 0  # dropped by is_country: neither a title that names the country nor a listed publisher


def parse_google_news(data: bytes) -> GoogleNewsAnswer:
    """Google News' RSS search answer → items with the title (without " - Publisher"), the link, the date and the
    publisher named in the item's <source>. Kept: an item that names the country in its title or comes from a listed
    Georgian or regional publisher (is_country) and that the US-state rules (is_us_state) do not catch. US-state
    items, items that do not show the country, outlets the owner does not carry, match pages and lifestyle headlines
    are dropped and counted; an item without a <source> is not readable (no publisher to show)."""
    label = "Google News"
    root = _parse_xml(data, label)
    if root.tag != "rss":
        raise FeedParseError(f"{label}: not an RSS feed")
    items: list[FeedItem] = []
    readable = us_state = not_carried = match_pages = not_country = 0
    for item in root.iter("item"):
        source = item.find("source")
        source_url = (source.get("url") or "").strip() if source is not None else ""
        publisher = _clean(source.text if source is not None else "")
        raw_title = _clean(item.findtext("title"))
        title = strip_publisher(raw_title, publisher)[:MAX_TITLE]
        if re.match(r"https?://", publisher):  # a few items name the site's address as the source: show its host
            publisher = (httpx.URL(publisher).host or "").removeprefix("www.")
        publisher = publisher[:80]
        link = (item.findtext("link") or "").strip()
        when = _parse_date(item.findtext("pubDate") or "")
        if not title or not publisher or not _link_ok(link) or when is None:
            continue
        readable += 1
        if _NOT_CARRIED.search(publisher) or _NOT_CARRIED.search(source_url):
            not_carried += 1
        elif is_us_state(title, publisher, source_url):
            us_state += 1  # the denylist stays as a second layer: it also drops an item the allowlist would pass
        elif not is_country(title, publisher, source_url):
            not_country += 1
        elif _MATCH_PAGE.search(title) or is_lifestyle(title):
            match_pages += 1
        else:
            items.append(FeedItem(title, link, publisher, "News", when))
    if not readable:
        raise FeedParseError(f"{label}: the feed has no item with a title, a link, a date and a publisher")
    return GoogleNewsAnswer(drop_duplicate_titles(items), readable, us_state, not_carried, match_pages, not_country)


# D-041 (owner, 2026-11-29): Finnhub's "general" list mixes in lifestyle and personal-finance pieces (CNBC Make It,
# Select and the like) that say nothing about markets. A headline matching any of these patterns is dropped before it
# is stored. Plain keyword rules, no model: a false drop costs one headline, a miss shows one off-topic item.
_LIFESTYLE = re.compile(
    r"\b(?:"
    r"retire(?:d|e|es|ment)? (?:at|early|with|on)|millionaires? (?:share|say|reveal)|self-made|side hustles?"
    r"|happiest|happiness|psychologist|parenting|my (?:parents|kids|husband|wife|boss|mom|dad)"
    r"|i (?:quit|retired|moved|tried|spent|paid|earn|make|live|asked)|i'm \d\d|gen z(?:ers)?|boomers?"
    r"|dating|wedding|divorce|vacation|travel(?:ers|ing)? tips?|best (?:credit cards?|savings accounts?|travel)"
    r"|credit card (?:offer|deal|bonus)|(?:money|career|habit|productivity) (?:tips?|mistakes?|advice)"
    r"|frugal|budget(?:ing)? tips?|how to (?:save|budget|negotiate|retire|get rich)|net worth of"
    r"|morning routine|work[- ]life balance|introverts?|extroverts?|harvard (?:study|researcher)"
    r")\b",
    re.IGNORECASE,
)


def is_lifestyle(headline: str) -> bool:
    """True when a Finnhub headline is a lifestyle or personal-finance piece rather than market news (D-041)."""
    return _LIFESTYLE.search(headline) is not None


def _image(value: object) -> str | None:
    """An https picture URL of sane length, or nothing (the database checks the same)."""
    url = str(value or "").strip()
    return url if url.startswith("https://") and len(url) <= 2000 and not any(c.isspace() for c in url) else None


def parse_finnhub(payload: object) -> list[FeedItem]:
    """Finnhub's general news list → items; the publisher is the article's own source (Reuters, CNBC, …)."""
    if isinstance(payload, dict):
        raise FeedParseError(f"Finnhub: {str(payload.get('error') or 'an object, not a news list')[:200]}")
    if not isinstance(payload, list):
        raise FeedParseError("Finnhub: the answer is not a list")
    items: list[FeedItem] = []
    for rec in payload:
        if not isinstance(rec, dict):
            raise FeedParseError("Finnhub: an entry that is not an object")
        title = _clean(str(rec.get("headline") or ""))[:MAX_TITLE]
        link = str(rec.get("url") or "").strip()
        stamp = rec.get("datetime")
        if not title or not _link_ok(link) or not isinstance(stamp, int) or isinstance(stamp, bool) or stamp <= 0:
            continue
        if is_lifestyle(title):
            continue  # D-041: not market news
        items.append(FeedItem(
            title,
            link,
            _clean(str(rec.get("source") or ""))[:80] or "Unknown",
            _clean(str(rec.get("category") or ""))[:60] or "general",
            dt.datetime.fromtimestamp(stamp, dt.timezone.utc),
            _image(rec.get("image")),
        ))
    if payload and not items and not any(isinstance(r, dict) and is_lifestyle(str(r.get("headline") or "")) for r in payload):
        raise FeedParseError("Finnhub: no entry has a headline, a link and a date")
    return items


def parse_worldbank(payload: object, now: dt.datetime | None = None) -> list[FeedItem]:
    """The World Bank search API's news answer → press releases, statements and flagship reports (SPEC-0013).
    `documents` is an object of id → document; a document's title is `{"cdata!": text}` or a plain text. A document
    dated more than a day after `now` (the index holds a few with a future launch date) is not published yet."""
    latest = (now or dt.datetime.now(dt.timezone.utc)) + dt.timedelta(days=1)
    if not isinstance(payload, dict) or not isinstance(payload.get("documents"), dict):
        raise FeedParseError("World Bank: the answer has no documents")
    items: list[FeedItem] = []
    readable = 0
    for doc in payload["documents"].values():
        if not isinstance(doc, dict) or "title" not in doc:
            continue  # the API adds a facets entry beside the documents
        raw = doc.get("title")
        title = _clean(str(raw.get("cdata!") if isinstance(raw, dict) else raw or ""))[:MAX_TITLE]
        link = str(doc.get("url") or "").strip().replace("http://www.worldbank.org/", "https://www.worldbank.org/", 1)
        when = _parse_date(str(doc.get("lnchdt") or ""))
        if not title or not _link_ok(link) or when is None:
            continue
        readable += 1
        if when > latest:
            continue
        kind = str(doc.get("displayconttype") or "")
        if kind in _WB_TYPES:
            items.append(FeedItem(title, link, "World Bank", _WB_TYPES[kind], when))
        elif kind == "Publication" and _FLAGSHIP.search(title):
            items.append(FeedItem(title, link, "World Bank", "Publication", when))
    if not readable:
        raise FeedParseError("World Bank: no document has a title, a link and a date")
    return items


def fetch_json(client: httpx.Client, url: str, params: dict[str, str]) -> object:
    host = httpx.URL(url).host
    try:
        response = client.get(url, params=params, timeout=30, headers={"User-Agent": USER_AGENT})
    except httpx.HTTPError as exc:
        raise SourceError(f"request to {host} failed: {type(exc).__name__}") from None
    if response.status_code != 200:
        raise SourceError(f"{host} answered HTTP {response.status_code}")
    if len(response.content) > MAX_BYTES:
        raise SourceError(f"{host}: the answer is larger than {MAX_BYTES} bytes")
    try:
        return response.json()
    except ValueError:
        raise SourceError(f"{host} answered with a body that is not JSON") from None


# ── fetching and storing ───────────────────────────────────────────────────────────────────────────────────────────
def fetch_feed(client: httpx.Client, url: str) -> bytes:
    outlets = [*INVESTING_FEEDS.values(), *AI_OUTLETS.values(), *(o for group in COUNTRY_FEEDS.values() for o in group)]
    outlet = next((o for o in outlets if o.url == url), None)
    if outlet is not None:
        return _fetch_outlet(client, outlet)
    host = httpx.URL(url).host
    try:
        response = client.get(url, timeout=30, follow_redirects=True, headers={"User-Agent": USER_AGENT})
    except httpx.HTTPError as exc:
        raise SourceError(f"request to {host} failed: {type(exc).__name__}") from None
    if response.status_code != 200:
        raise SourceError(f"{host} answered HTTP {response.status_code}")
    return response.content


def _fetch_outlet(client: httpx.Client, outlet: Outlet) -> bytes:
    """An Investing or a country outlet's feed, read in pieces: at most MAX_BYTES, at most OUTLET_SECONDS, and from its
    own site alone, every redirect on the way included."""
    url, host = outlet.url, httpx.URL(outlet.url).host
    headers = {"User-Agent": USER_AGENT, "Accept-Encoding": "identity"}  # a packed answer can unpack to gigabytes
    end = _clock() + OUTLET_SECONDS
    try:
        for _hop in range(5):
            with client.stream("GET", url, timeout=15, follow_redirects=False, headers=headers) as response:
                if response.next_request is not None:
                    url = str(response.next_request.url)
                    if not _on_site(url, outlet.site):
                        raise SourceError(f"{host} redirects to another site; not followed")
                    continue
                if response.status_code != 200:
                    raise SourceError(f"{host} answered HTTP {response.status_code}")
                if response.headers.get("content-encoding", "identity").strip().lower() != "identity":
                    raise SourceError(f"{host} answered with a packed body; not unpacked")
                body = bytearray()
                for piece in response.iter_raw():
                    body += piece
                    if len(body) > MAX_BYTES:
                        raise SourceError(f"{host}: the answer is larger than {MAX_BYTES} bytes")
                    if _clock() > end:
                        raise SourceError(f"{host} gave no whole answer in {OUTLET_SECONDS} s")
                return bytes(body)
        raise SourceError(f"{host}: too many redirects")
    except httpx.HTTPError as exc:
        raise SourceError(f"request to {host} failed: {type(exc).__name__}") from None


def fetch_finnhub(client: httpx.Client, token: str) -> object:
    try:
        response = client.get(FINNHUB_URL, params={"category": "general", "token": token}, timeout=30)
    except httpx.HTTPError as exc:
        raise SourceError(f"Finnhub request failed: {type(exc).__name__}") from None
    if response.status_code != 200:
        reason = " ".join(response.text.replace(token, "[key]").split())[:160]
        raise SourceError(f"Finnhub answered HTTP {response.status_code}: {reason}")
    try:
        return response.json()
    except ValueError:
        raise SourceError("Finnhub answered with a body that is not JSON") from None


@dataclass(frozen=True)
class FeedRun:
    source_id: str
    result: str
    rows_added: int
    error: str | None
    dropped: int = 0  # an Investing or a country outlet's items that read_outlet refused
    fault: bool = False  # an unexpected error in an older source (not Investing's, not a country outlet): the job ends red

    def line(self) -> str:
        """The run's line in the public log."""
        dropped = f", dropped {self.dropped} (not on its own site, or dated ahead)" if self.dropped else ""
        return f"{self.source_id}: {self.result}, items added {self.rows_added}{dropped}"


SQL_INSERT = (
    "insert into markets.feed_items"
    " (link, source_id, kind, region, title, publisher, category, published_at, as_of, run_id, image_url)"
    " select u.link, %s, %s, %s, u.title, u.publisher, u.category, u.published_at, %s, %s, u.image_url"
    " from unnest(%s::text[], %s::text[], %s::text[], %s::text[], %s::timestamptz[], %s::text[])"
    " as u(link, title, publisher, category, published_at, image_url)"
    " on conflict (link) do nothing"
)


def store(
    conn: psycopg.Connection,
    source_id: str,
    kind: str,
    load: Callable[[], list[FeedItem]],
    now: Callable[[], dt.datetime],
    region: str = "global",
    dropped: int = 0,
) -> FeedRun:
    """One source's run: load its items, insert those whose link is new, write one run record. `region` (SPEC-0012):
    "global" for Finnhub and the Radar, "georgia" for the Georgia outlets, "investing" for Investing's (SPEC-0021)."""
    run_id = uuid.uuid4()
    started = now()
    try:
        items = load()
        as_of = now()
        with conn.transaction():
            # one statement per source (a round trip per item made the Regenerate's news step take ~55 s)
            cur = conn.execute(SQL_INSERT, (
                source_id, kind, region, as_of, run_id,
                [it.link for it in items], [it.title for it in items], [it.publisher for it in items],
                [it.category for it in items], [it.published_at for it in items], [it.image_url for it in items],
            ))
            added = max(cur.rowcount or 0, 0)
            _record(conn, run_id, source_id, started, now(), "success", added, None)
        return FeedRun(source_id, "success", added, None, dropped)
    except (SourceError, FredParseError, psycopg.Error) as exc:
        error = f"database error: {type(exc).__name__}" if isinstance(exc, psycopg.Error) else str(exc)
        fault = False
    except Exception as exc:  # noqa: BLE001 — a fault of this code: the other sources are stored first, then the job is red
        error, fault = _unexpected(exc), region != "investing" and source_id not in AI_OUTLETS
    _record(conn, run_id, source_id, started, now(), "failed", 0, error)
    return FeedRun(source_id, "failed", 0, error, fault=fault)


def _unexpected(exc: Exception) -> str:
    """The error's type and the last line of ingest/ it passed; never its text, which could hold what an answer said."""
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if Path(f.filename).parent == Path(__file__).parent]
    at = f" at ingest/{Path(frames[-1].filename).name}:{frames[-1].lineno}" if frames else ""
    return f"unexpected {type(exc).__name__}{at}"


def _record(conn: psycopg.Connection, run_id: uuid.UUID, source_id: str, started: dt.datetime, ended: dt.datetime,
            result: str, rows_added: int, error: str | None) -> None:
    with conn.transaction():
        conn.execute(
            "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
            " values (%s, %s, %s, %s, %s, %s, %s)",
            (run_id, source_id, started, ended, result, rows_added, error),
        )


def run_all(
    conn: psycopg.Connection, client: httpx.Client, finnhub_key: str, now: Callable[[], dt.datetime]
) -> list[FeedRun]:
    """Finnhub (when its key is set), every regulator in FEEDS, then every Georgia outlet in GEORGIA_FEEDS (SPEC-0012),
    the AI sources, the World Bank and Google News for Georgia (SPEC-0016); each source is its own run. The sources
    are fetched at the same time (threads; the database writes stay one after another). Investing's outlets (SPEC-0021)
    are asked only when all of these are stored, so nothing they answer can cost the Radar a row; the country outlets
    (SPEC-0018 step C) only when Investing's are stored too, and the three AI companies' (SPEC-0020) last of all."""
    jobs: list[tuple[str, str, str, Callable[[], list[FeedItem]]]] = []
    if finnhub_key:
        jobs.append(("finnhub", "news", "global", lambda: parse_finnhub(fetch_finnhub(client, finnhub_key))))
    for kind, region, registry in (("radar", "global", FEEDS), ("news", "georgia", GEORGIA_FEEDS),
                                   ("news", "ai", AI_FEEDS)):
        for source_id, (publisher, feeds) in registry.items():
            def load(publisher: str = publisher, feeds: tuple[Feed, ...] = feeds) -> list[FeedItem]:
                items: list[FeedItem] = []
                for feed in feeds:
                    items += parse_feed(fetch_feed(client, feed.url), publisher, feed)
                return unique(items)

            jobs.append((source_id, kind, region, load))
    jobs.append(("worldbank", "radar", "global",
                 lambda: parse_worldbank(fetch_json(client, WORLD_BANK_URL, WORLD_BANK_PARAMS))))
    # SPEC-0016 REQ-1651: Google News for Georgia, after the outlets — their items of this run are stored first, so a
    # headline an outlet's own feed gave is not stored again from Google News
    jobs.append((GOOGLE_NEWS_ID, "news", "georgia",
                 lambda: parse_google_news(fetch_feed(client, GOOGLE_NEWS_GEORGIA_URL)).items))
    with ThreadPoolExecutor(max_workers=8) as pool:
        fetched = [(sid, kind, region, pool.submit(_settle, load)) for sid, kind, region, load in jobs]
    runs: list[FeedRun] = []
    for sid, kind, region, f in fetched:
        load = f.result()
        if sid == GOOGLE_NEWS_ID:
            load = _without_stored_titles(conn, load, now)
        runs.append(store(conn, sid, kind, load, now, region))
    runs += _run_outlets(conn, client, now, INVESTING_FEEDS, "investing")
    runs += _run_country(conn, client, now)
    return runs + _run_outlets(conn, client, now, AI_OUTLETS, "ai")


def _run_outlets(conn: psycopg.Connection, client: httpx.Client, now: Callable[[], dt.datetime],
                 outlets: dict[str, Outlet], region: str) -> list[FeedRun]:
    """One group's outlets, asked at the same time and waited for OUTLETS_WAIT seconds at most. The threads are daemons: one
    that is still waiting then (a server that never begins its answer) is left behind and does not hold the job. No error
    of an outlet turns the run red."""
    done: dict[str, Callable[[], list[FeedItem]]] = {}
    dropped: dict[str, int] = {}

    def ask(source_id: str, outlet: Outlet) -> None:
        def load() -> list[FeedItem]:
            items, dropped[source_id] = read_outlet(fetch_feed(client, outlet.url), outlet, now())
            return items
        done[source_id] = _settle(load)

    def late() -> list[FeedItem]:
        raise SourceError(f"the outlet did not answer in {OUTLETS_WAIT:.0f} s")

    threads = [threading.Thread(target=ask, args=pair, daemon=True) for pair in outlets.items()]
    end = time.monotonic() + OUTLETS_WAIT
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(max(0.0, end - time.monotonic()))
    runs: list[FeedRun] = []
    for source_id in outlets:
        try:
            runs.append(store(conn, source_id, "news", done.get(source_id, late), now, region, dropped.get(source_id, 0)))
        except psycopg.Error as exc:  # the database is gone: the runs before these are stored, and their lines are printed
            runs.append(FeedRun(source_id, "failed", 0, f"database error: {type(exc).__name__}; this run is not recorded"))
    return runs


# A statement of its own, so the one every other source is stored with stays as it was. `countries` comes as "kz,uz".
SQL_INSERT_COUNTRY = (
    "insert into markets.feed_items"
    " (link, source_id, kind, region, title, publisher, category, published_at, as_of, run_id, countries, topic_pass)"
    " select u.link, %s, 'news', 'em', u.title, u.publisher, u.category, u.published_at, %s, %s,"
    " string_to_array(u.countries, ','), u.topic_pass"
    " from unnest(%s::text[], %s::text[], %s::text[], %s::text[], %s::timestamptz[], %s::text[], %s::boolean[])"
    " as u(link, title, publisher, category, published_at, countries, topic_pass)"
    " on conflict (link) do nothing"
)


def _run_country(conn: psycopg.Connection, client: httpx.Client, now: Callable[[], dt.datetime]) -> list[FeedRun]:
    """The country outlets, asked at the same time and waited for as Investing's are (OUTLETS_WAIT, daemon threads)."""
    done: dict[str, Callable[[], list[FeedItem]]] = {}
    dropped: dict[str, int] = {}

    def ask(source_id: str, outlets: tuple[Outlet, ...]) -> None:
        def load() -> list[FeedItem]:
            items: list[FeedItem] = []
            refused = 0
            for outlet in outlets:
                found, off_site = read_outlet(_as_plain_feed(fetch_feed(client, outlet.url), outlet), outlet, now())
                items += found
                refused += off_site
            dropped[source_id] = refused
            return unique(items)
        done[source_id] = _settle(load)

    def late() -> list[FeedItem]:
        raise SourceError(f"the outlet did not answer in {OUTLETS_WAIT:.0f} s")

    threads = [threading.Thread(target=ask, args=pair, daemon=True) for pair in COUNTRY_FEEDS.items()]
    end = time.monotonic() + OUTLETS_WAIT
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(max(0.0, end - time.monotonic()))
    return [_store_country(conn, i, done.get(i, late), now, dropped.get(i, 0)) for i in COUNTRY_FEEDS]


def _store_country(conn: psycopg.Connection, source_id: str, load: Callable[[], list[FeedItem]],
                   now: Callable[[], dt.datetime], dropped: int) -> FeedRun:
    """One country outlet's run: the items whose title names one of the five countries (ingest/country_news.py), then its
    run record. Whatever goes wrong, the record included, is this source's note; it never ends the run or turns it red."""
    run_id, started = uuid.uuid4(), now()
    try:
        ruled = [(it, *country_news.classify(it.title, source_id)) for it in load()]
        kept = [(it, ",".join(countries), topic) for it, countries, topic in ruled if countries]
        added = 0
        with conn.transaction():
            if kept:
                cur = conn.execute(SQL_INSERT_COUNTRY, (
                    source_id, now(), run_id,
                    [it.link for it, _c, _t in kept], [it.title for it, _c, _t in kept],
                    [it.publisher for it, _c, _t in kept], [it.category for it, _c, _t in kept],
                    [it.published_at for it, _c, _t in kept], [c for _it, c, _t in kept], [t for _it, _c, t in kept],
                ))
                added = max(cur.rowcount or 0, 0)
            _record(conn, run_id, source_id, started, now(), "success", added, None)
        return FeedRun(source_id, "success", added, None, dropped)
    except Exception as exc:  # noqa: BLE001 — PLAN-0013 T4: any error of a country outlet is a note
        error = _note(exc)
    try:
        _record(conn, run_id, source_id, started, now(), "failed", 0, error)
    except Exception as exc:  # noqa: BLE001 — as above: no source row yet, or the database is gone
        error = f"{_note(exc)}; this run is not recorded"
    return FeedRun(source_id, "failed", 0, error)


def _note(exc: Exception) -> str:
    """What the log may say of an error: our own texts, or a type; never a title or the database's text."""
    if isinstance(exc, (SourceError, FredParseError)):
        return str(exc)
    return f"database error: {type(exc).__name__}" if isinstance(exc, psycopg.Error) else _unexpected(exc)


# Titles of the Georgia news stored in the last weeks, whatever the source: an outlet's own item, or the same headline
# Google News gave on an earlier run under another link. A link already stored is left to `on conflict do nothing`.
SQL_STORED_GEORGIA_TITLES = (
    "select title from markets.feed_items"
    " where kind = 'news' and region = 'georgia' and published_at >= %s and link <> all(%s::text[])"
)
STORED_TITLE_DAYS = 30


def _without_stored_titles(
    conn: psycopg.Connection, load: Callable[[], list[FeedItem]], now: Callable[[], dt.datetime]
) -> Callable[[], list[FeedItem]]:
    """A load that drops the items whose title is already stored for Georgia (REQ-1651). It runs inside `store`, so a
    database error here is that source's failed run, like any other."""
    def deduped() -> list[FeedItem]:
        items = load()
        if not items:
            return items
        since = now() - dt.timedelta(days=STORED_TITLE_DAYS)
        rows = conn.execute(SQL_STORED_GEORGIA_TITLES, (since, [it.link for it in items])).fetchall()
        return drop_duplicate_titles(items, [str(r[0]) for r in rows])
    return deduped


def unique(items: list[FeedItem]) -> list[FeedItem]:
    """One item per link, the first kept: the FDIC posts one board meeting to its press, speech and letter topics."""
    seen: set[str] = set()
    out: list[FeedItem] = []
    for it in items:
        if it.link not in seen:
            seen.add(it.link)
            out.append(it)
    return out


def _settle(load: Callable[[], list[FeedItem]]) -> Callable[[], list[FeedItem]]:
    """Run a fetch now; hand `store` a load that returns its items or raises its error, as if it ran there."""
    try:
        items = load()
    except Exception as exc:  # noqa: BLE001 — re-raised inside store, which decides what is a failed run
        # bound as a default: Python deletes `exc` when this block ends, so a plain closure raised NameError
        def fail(error: Exception = exc) -> list[FeedItem]:
            raise error
        return fail
    return lambda: items
