"""The policy rate on five central banks' own web pages (SPEC-0018 REQ-1820; PLAN-0012 T3): one entry per bank and a pure
function, a page's bytes in, one rate with one date out. The request, its limits and the log are ingest/economy.py's.
Where each number stands: docs/domain/economy-central-asia-caucasus-sources.md, "Re-checked for PLAN-0012".

Refused, so nothing is stored and the run says so in a note:
- the label, the table's column or the date is not where the entry says, or a number is not in the expected form;
- two different rates (or dates) under the one label, or the label more than MOST_LABELS times;
- a rate outside 0.5 % to 30 %, or more than 3 percentage points from the last accepted one - both the owner's numbers of
  2026-12-22. A central bank moves its rate by a fraction of a point or a few points at one meeting; the faults these are
  for - a lost decimal mark, the inflation or the lending rate read instead - are mostly larger. A real larger move stays
  refused, by name in every run's log, until a person has looked and given the entry a new `seen` and `seen_on`.
- a date before 2015 or more than 90 days ahead.
A refusal never quotes the page: the job's log is public and the rates are owner only.

The date is the page's own "in force from" (Uzbekistan, Kyrgyzstan, Azerbaijan) or, where the page gives none
(Kazakhstan, Armenia), the day this value was first read. A rate announced for a day still to come is read without a
note, but the job stores nothing dated after today: the rate in force stays until that day."""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal

from ingest.fred import FredParseError, Observation, ParsedSeries

LOWEST, HIGHEST = Decimal("0.5"), Decimal("30")
LARGEST_MOVE = Decimal("3")
SINCE = dt.date(2015, 1, 1)
DAYS_AHEAD = 90
# Each of the five pages holds its label once in its own place (2026-12-25). A site may draw the same box again for a phone
# or a banner; more than ten is not a page a bank made.
MOST_LABELS = 10


class PolicyRateError(FredParseError):
    """The page is not what this code knows, or its number cannot be right; nothing from it may be stored."""

    def __init__(self, why: str) -> None:
        super().__init__(f"refused: {why}")


@dataclass(frozen=True)
class Stored:
    """The newest stored row of a series: its date, its value and when it was read."""

    day: dt.date
    value: Decimal
    as_of: dt.datetime


# ── the page as texts ───────────────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Text:
    """One piece of visible text and the tag that was opened just before it."""

    tag: str
    classes: tuple[str, ...]
    text: str


_TAG_NAME = re.compile(r"/?([A-Za-z][A-Za-z0-9]*)")
_CLASS = re.compile(r"""\sclass=(?:"([^"]*)"|'([^']*)')""")
_CODE_ENDS = {name: re.compile(f"</{name}", re.IGNORECASE) for name in ("script", "style")}


def _texts(body: bytes) -> list[Text]:
    """The page's visible texts in their order. Not html.parser: a page of unclosed tags holds that one for minutes in a
    single step, which no deadline can stop. Here every step moves forward and a piece that never closes ends the reading,
    so this step's time grows with the page's length and not with its square. The finders below go through the texts
    forward too (tests/test_policy_rate_pages.py counts their steps), and ingest/economy.py puts the whole reading under a
    limit on the clock."""
    try:
        page = body.decode("utf-8")
    except UnicodeDecodeError:
        raise PolicyRateError("the page is not UTF-8 text") from None
    out: list[Text] = []
    tag, classes, parts, at = "", (), [], 0  # type: tuple[str, tuple[str, ...], list[str], int]

    def keep() -> None:
        text = " ".join("".join(parts).replace("&nbsp;", " ").split())
        if text:
            out.append(Text(tag, classes, text))
        parts.clear()

    while (opens := page.find("<", at)) >= 0:
        parts.append(page[at:opens])
        if page.startswith("<!--", opens):
            closes = page.find("-->", opens + 4)
            if closes < 0:
                break
            at = closes + 3
            continue
        name = _TAG_NAME.match(page, opens + 1)
        if name is None and page[opens + 1:opens + 2] not in ("!", "?"):
            parts.append("<")  # a "less than" sign in the text
            at = opens + 1
            continue
        closes = page.find(">", opens)
        if closes < 0:
            break
        at = closes + 1
        if name is None:
            continue
        keep()
        tag, classes = "", ()
        if page[opens + 1] == "/":
            continue
        tag = name.group(1).lower()
        css = _CLASS.search(page, opens, closes)
        classes = tuple((css.group(1) or css.group(2) or "").split()) if css else ()
        if tag in _CODE_ENDS:
            end = _CODE_ENDS[tag].search(page, at)
            if end is None:
                break
            at = end.start()
    else:
        parts.append(page[at:])
        keep()
    return out


def _is(texts: list[Text], at: int, tag: str, css: str = "") -> bool:
    return 0 <= at < len(texts) and texts[at].tag == tag and (not css or css in texts[at].classes)


def _labels(texts: list[Text], tag: str, css: str, label: str) -> list[int]:
    """Where the label stands in its own place: the same words in a menu or a headline are not it."""
    found = [at for at, t in enumerate(texts) if _is(texts, at, tag, css) and t.text == label]
    if not found:
        raise PolicyRateError("the label is not where it was on the page")
    if len(found) > MOST_LABELS:
        raise PolicyRateError("the label stands too many times on the page")
    return found


def _rate(text: str, unit: str = "%") -> Decimal:
    if not re.fullmatch(rf"[0-9]{{1,3}}(\.[0-9]{{1,2}})?{unit}", text):
        raise PolicyRateError("no number in the expected form beside the label")
    return Decimal(text.removesuffix("%"))


def _date(text: str) -> dt.date:
    try:
        if not re.fullmatch(r"[0-9]{2}\.[0-9]{2}\.[0-9]{4}", text):
            raise ValueError
        return dt.datetime.strptime(text, "%d.%m.%Y").date()
    except ValueError:
        raise PolicyRateError("no date in the expected form") from None


# ── one finder per page: every (rate, date) under the label ─────────────────────────────────────────────────────────
Found = list[tuple[Decimal, "dt.date | None"]]


def _kazakhstan(texts: list[Text]) -> Found:
    out: Found = []
    for at in _labels(texts, "p", "stats__label", "Base rate"):
        out.append((_rate(texts[at - 1].text if _is(texts, at - 1, "p", "stats__number") else ""), None))
    return out


def _uzbekistan(texts: list[Text]) -> Found:
    out: Found = []
    for at in _labels(texts, "div", "dashboard__informer_title", "Policy rate"):
        rate = _rate(texts[at + 1].text if _is(texts, at + 1, "span") else "")
        since = texts[at + 2].text if _is(texts, at + 2, "small") else ""
        out.append((rate, _date(since.removeprefix("from "))))
    return out


_COLUMNS = ("Date", "Policy rate, %", "Overnight credit, %", "Overnight deposit, %")


def _kyrgyzstan(texts: list[Text]) -> Found:
    """The newest dated row of the table; every row must be whole, or the columns may not be what the header says."""
    rows: list[tuple[Decimal, dt.date]] = []
    for at in _labels(texts, "td", "informer_header_large", _COLUMNS[1]):
        if tuple(t.text for t in texts[max(at - 1, 0):at + 3] if "informer_header_large" in t.classes) != _COLUMNS:
            raise PolicyRateError("the table's columns are not the ones known")
        at += 3
        while _is(texts, at, "td", "stat-center"):
            if not all(_is(texts, at + n, "td", "stat-right") for n in (1, 2, 3)):
                raise PolicyRateError("a row of the table is not in the expected form")
            rows.append((_rate(texts[at + 1].text, ""), _date(texts[at].text)))
            at += 4
    if not rows:
        raise PolicyRateError("no row in the expected form under the table's label")
    newest = max(day for _, day in rows)
    return [(rate, day) for rate, day in rows if day == newest]


def _armenia(texts: list[Text]) -> Found:
    out: Found = []
    for at in _labels(texts, "div", "statistic-list__title", "Policy Rate"):
        out.append((_rate(texts[at - 1].text if _is(texts, at - 1, "span", "statistic-list__percent") else ""), None))
    return out


def _azerbaijan(texts: list[Text]) -> Found:
    """The date is the one of the label's own card, "Interest rates": other cards of the page have dates too."""
    out: Found = []
    labels, card = set(_labels(texts, "span", "", "Refinancing rate")), -1
    for at, text in enumerate(texts):  # one way forward, remembering the last card opened
        if text.tag == "h3":
            card = at
        if at not in labels:
            continue
        rate = _rate(texts[at + 1].text if _is(texts, at + 1, "strong") else "")
        if card < 0 or texts[card].text != "Interest rates" or not _is(texts, card + 1, "p", "card-date"):
            raise PolicyRateError("the date is not where it was on the page")
        out.append((rate, _date(texts[card + 1].text.removeprefix("From "))))
    return out


# ── the five entries ────────────────────────────────────────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class Bank:
    source: str  # registry source id
    name: str  # what the public log calls it
    url: str
    ahead: int  # hours its country's clock is ahead of UTC: the day of a read is the day there
    seen: Decimal  # the starting "last accepted" value, and the day a person saw it on the page
    seen_on: dt.date
    find: Callable[[list[Text]], Found]


_SEEN_ON = dt.date(2026, 12, 22)
BANKS = {
    "NBKPOLICYRATE": Bank("nbkpolicy", "National Bank of Kazakhstan, base rate page", "https://nationalbank.kz/en", 5,
                          Decimal("15.75"), _SEEN_ON, _kazakhstan),
    "CBUPOLICYRATE": Bank("cbupolicy", "Central Bank of Uzbekistan, policy rate page", "https://cbu.uz/en/", 5,
                          Decimal("14"), _SEEN_ON, _uzbekistan),
    "NBKRPOLICYRATE": Bank("nbkrpolicy", "National Bank of the Kyrgyz Republic, policy rate page",
                           "https://www.nbkr.kg/index1.jsp?item=123&lang=ENG", 6, Decimal("12.00"), _SEEN_ON, _kyrgyzstan),
    "CBAPOLICYRATE": Bank("cbapolicy", "Central Bank of Armenia, policy rate page", "https://www.cba.am/en/", 4,
                          Decimal("7.25"), _SEEN_ON, _armenia),
    "CBARPOLICYRATE": Bank("cbarpolicy", "Central Bank of Azerbaijan, refinancing rate page",
                           "https://www.cbar.az/home?language=en", 4, Decimal("6.5"), _SEEN_ON, _azerbaijan),
}
SOURCES = {bank.source: bank.name for bank in BANKS.values()}


def span(series_id: str, now: dt.datetime) -> tuple[dt.date, dt.date]:
    """The dates a run may store: a rate may have been in force for years; up to today where the bank is."""
    return SINCE, (now + dt.timedelta(hours=BANKS[series_id].ahead)).date()


def read(series_id: str, body: bytes, stored: Stored | None, today: dt.date) -> ParsedSeries:
    """The one rate the page shows, with its date. `stored`: the newest stored row; `today`: the day at the bank."""
    bank = BANKS[series_id]
    found = set(bank.find(_texts(body)))
    if len(found) != 1:
        raise PolicyRateError("two different rates or dates under the one label")
    ((rate, day),) = found
    if not LOWEST <= rate <= HIGHEST:
        raise PolicyRateError(f"implausible rate (outside {LOWEST} % to {HIGHEST} %)")
    last = bank.seen if stored is None or bank.seen_on > stored.as_of.date() else stored.value
    if abs(rate - last) > LARGEST_MOVE:
        raise PolicyRateError(f"implausible rate (more than {LARGEST_MOVE} percentage points from the last accepted one)")
    if day is None:
        day = stored.day if stored is not None and stored.value == rate else today
    elif not SINCE <= day <= today + dt.timedelta(days=DAYS_AHEAD):
        raise PolicyRateError("implausible date")
    return ParsedSeries((Observation(day, rate),), ())
