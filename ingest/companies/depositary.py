"""What one security the page's price is of stands for, and how many shares there are (SPEC-0028 REQ-2863; the owner, D-808: "ONE SECURITY IS NOT
ALWAYS ONE SHARE"; docs/domain/companies-stage-3-sources.md section 7a). Pure functions over a report's cover, its statements and its text.

THE RATIO IS READ, NEVER ASSUMED, ALSO NOT AS 1. It comes from the newest annual report with its quote and place. The cover comes first. A sentence
of the text counts only for the company itself: one that names the company, or says "our" or "the registrant", or says "the Company" of the very shares
its cover lists (Santander's report calls its former subsidiary in Mexico "the Company" too, and speaks of other shares there). Two places that disagree,
or none: no ratio, and the reason. A ratio that differs from the report read before it is taken only when the filing states the change with its date, or
when the next report says it again. TSMC shows why an ordinary share on the cover
proves nothing: its cover lists "Common Shares" under the ticker of its depositary shares, and only the text says that one stands for five. So an
ordinary share counts as one only when the whole text was read and speaks of no depositary shares.

THE COUNT OF SHARES is the cover's when it agrees with the count of the statements within a tenth; Alibaba's own data file says a tenth of what its
cover prints. If it does not, the statements' count is taken and the page says so; where there is none, there is no count. Shares the company owns
itself are taken out where the report shows that the count holds them.
"""

from __future__ import annotations

import codecs
import datetime as dt
import html
import itertools
import re
from collections.abc import Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from decimal import Decimal

from ingest.companies import sec
from ingest.companies.filed import COUNT, PIECE, Filed, Members

WITHIN = Decimal("0.1")  # the cover's count against the statements'
MOST_IN_ONE = 1000  # ordinary shares in one depositary share; more is another sentence
QUOTE = 300  # characters of a quote that is kept
ON_COVER, IN_TEXT = "the cover of the annual report", "the text of the annual report"
NOT_FOUND = "The annual report does not say how many ordinary shares one depositary share stands for"
TWO_PLACES = "Two places of the annual report say different numbers of ordinary shares for one depositary share"
TWO_FILINGS = "Two annual reports say different numbers of ordinary shares for one depositary share"
NOT_LISTED = "The cover of the annual report lists no security under this ticker"
NO_TEXT = "The text of the annual report could not be read, so it is not known whether the ticker is of a depositary share"
NO_COUNT = "no count of its shares that the cover and the statements agree on"

_WORDS = ("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty").split()
NUMBERS: dict[str, Decimal] = {word: Decimal(n) for n, word in enumerate(_WORDS, 1)} | {
    "twenty-five": Decimal(25), "thirty": Decimal(30), "forty": Decimal(40), "fifty": Decimal(50), "one hundred": Decimal(100), "two hundred": Decimal(200),
    "one-half": Decimal("0.5"), "one half": Decimal("0.5"), "half": Decimal("0.5"), "one-quarter": Decimal("0.25"), "one-fourth": Decimal("0.25"),
    "one quarter": Decimal("0.25"), "one-fifth": Decimal("0.2"), "one fifth": Decimal("0.2"), "one-tenth": Decimal("0.1"), "one tenth": Decimal("0.1"),
    "one-twentieth": Decimal("0.05"), "one-hundredth": Decimal("0.01"), "two-thirds": Decimal(2) / 3, "one-third": Decimal(1) / 3}
_NUM = "|".join(sorted(map(re.escape, NUMBERS), key=len, reverse=True)) + r"|[0-9]{1,4}(?:\.[0-9]{1,6})?(?:/[0-9]{1,4})?"
_SECURITY = r"(?:(?i:american\s+depositary\s+(?:shares?|receipts?))|ADSs?|ADRs?)"
IS_ONE = re.compile(rf"{_SECURITY}\b")
_STANDS_FOR = re.compile(
    rf"\b(?i:represent(?:s|ing)?|equals?|equal\s+to|equivalent\s+to|corresponds?\s+to)\s+(?i:the\s+(?:right|ownership|beneficial)\s+(?:to\s+(?:receive\s+)?|of\s+))?(?i:a\s+)?"
    rf"(?P<n>(?i:{_NUM}))(?:\s+\([0-9]+\))?(?:\s+(?i:of\s+(?:one|a|an)))?(?P<of>(?:\s+[^\s.;,()]+){{0,6}}?)\s+(?i:shares?|stock)\b")
_NO_COUNT = re.compile(r"\b(?:hundreds?|thousands?|dozens?|millions?|billions?|trillions?|m|mn|bn|per\s?cent|percentage|pct)\b|%", re.I)  # after the number: it counts no shares
_EACH = re.compile(rf"\b(?i:each|every)\b|\b(?i:one)\s+(?i:of\s+(?:our|the)\s+)?(?:[^\s.;,()]+\s+)?{_SECURITY}|\b(?P<many>(?i:{_NUM}))\s+(?:of\s+our\s+)?{_SECURITY}")
_INCLUDING = re.compile(r"\b(?i:includ(?:ing|es))\s+([0-9]{1,3}(?:,[0-9]{3})+)\s+(?i:treasury\s+shares|own\s+shares|shares\s+held\s+in\s+treasury)")
_IN_CAPITAL = re.compile(r"\b(?i:divided\s+into|represented\s+by|consist(?:s|ing|ed)\s+of)\s+([0-9]{1,3}(?:,[0-9]{3})+)\b")
_OUR = re.compile(r"\b(?i:our|we|the\s+registrant)\b")
_THE_COMPANY = re.compile(r"\b(?i:the)\s+Company\b")
_CHANGED, _RATIO = re.compile(r"\b(?:chang|adjust|revis)\w*", re.I), re.compile(r"\bratio\b", re.I)
_MONTHS = ("january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december")
_A_DATE = re.compile(rf"\b(?:(?P<m>{'|'.join(_MONTHS)})\s+(?P<d>[0-9]{{1,2}}),?|(?P<d2>[0-9]{{1,2}})\s+(?P<m2>{'|'.join(_MONTHS)}),?)\s+(?P<y>[0-9]{{4}})\b", re.I)
_BLOCK = re.compile(r"</?(?:p|div|tr|td|th|br|li|h[1-6]|table)\b[^>]*>", re.I)
_TAG = re.compile(r"<[^>]*>")
_HEAD, _HEAD_ENDS = re.compile(r"<ix:header\b", re.I), re.compile(r"</ix:header\s*>", re.I)
_BACK, _ON = 130, 90  # characters of the sentence looked at before and after a number
COVER_LETTERS = 15_000  # the first of a report's own text: its cover, which has no mark of its own
_TAIL = 400  # carried from one piece of text to the next, so that no sentence is cut
_COMMON = {"inc", "corp", "corporation", "company", "group", "holdings", "holding", "limited", "ltd", "plc", "the", "and", "national", "international", "motor",
           "bank", "banco", "new", "global", "co", "sa", "ag", "nv", "se", "china", "american", "united", "royal", "general"}


@dataclass(frozen=True)
class Said:
    """One place that gives the number."""

    shares: Decimal
    quote: str
    place: str
    own: bool = True  # it speaks of the company itself
    of: str = ""  # where it says "the Company" and nothing surer: the shares it speaks of ("common shares")


@dataclass(frozen=True)
class Change:
    """A sentence of the company that says its ratio was changed, from what, to what and when."""

    before: Decimal
    after: Decimal
    day: dt.date


@dataclass(frozen=True)
class Text:
    """What the whole text of one annual report says."""

    said: tuple[Said, ...] = ()
    speaks_of_depositary: bool = False
    own_in_cover: Decimal | None = None  # "Including 60,945,184 treasury shares", on the cover
    in_capital: frozenset[Decimal] = frozenset()  # counts the capital is divided into: they hold the company's own shares
    changes: tuple[Change, ...] = ()


@dataclass(frozen=True)
class Security:
    """What the page's price is of. `shares`: ordinary shares in one; None: not known, and `why` says so in words."""

    shares: Decimal | None
    depositary: bool | None
    quote: str = ""
    place: str = ""
    why: str = ""
    read: Decimal | None = None  # what the report says, where that was not accepted

    @property
    def line(self) -> str:
        """The one line of the page."""
        if self.shares is None:
            return f"{self.why}."
        return f"1 ADS = {plain(self.shares)} share{'' if self.shares == 1 else 's'}" if self.depositary else "The price is of one ordinary share."


@dataclass(frozen=True)
class Count:
    """Ordinary shares that exist without the company's own; None: not known, and `why` says so."""

    value: Decimal | None
    day: dt.date | None
    place: str = ""
    notes: tuple[str, ...] = field(default=())
    why: str = ""


def plain(number: Decimal) -> str:
    return f"{number.normalize():f}"


# ── the text ───────────────────────────────────────────────────────────────────────────────────────────────────────
def passages(body: bytes | Iterable[bytes]) -> Iterator[str]:
    """The text a reader sees, piece by piece and without its tags: a report may have sixty million letters and is never held whole as text. The hidden
    head of its data is passed over. A word cut by a tag stays one word, a cell or a paragraph is parted by a space."""
    decoder, rest, hidden = codecs.getincrementaldecoder("utf-8")("replace"), "", False
    pieces = (body[at:at + PIECE] for at in range(0, len(body), PIECE)) if isinstance(body, bytes) else iter(body)
    for piece in _and_none(pieces):
        rest += decoder.decode(piece or b"", final=piece is None)
        cut = len(rest) if piece is None else rest.rfind(">") + 1
        if not cut and len(rest) > 4 * PIECE:
            raise sec.NotRead("the report is no page this reader knows")
        ready, rest = rest[:cut], rest[cut:]
        seen = []
        while ready:
            mark = (_HEAD_ENDS if hidden else _HEAD).search(ready)
            if not hidden:
                seen.append(ready[:mark.start()] if mark else ready)
            if mark is None:
                break
            ready, hidden = ready[mark.end():], not hidden
        text = " ".join(html.unescape(_TAG.sub("", _BLOCK.sub(" ", "".join(seen)))).split())
        if text:
            yield text


def _and_none(pieces: Iterable[bytes]) -> Iterator[bytes | None]:
    yield from pieces
    yield None


def read_text(body: bytes | Iterable[bytes], name: str) -> Text:
    """Every sentence of a report that says what a depositary share stands for. `name`: the company's, to tell its own sentences from another's."""
    own = [re.compile(rf"\b{re.escape(word)}\b", re.I) for word in re.findall(r"[^\W\d_]{3,}", name) if word.casefold() not in _COMMON]
    said: dict[tuple[Decimal, str], Said] = {}
    changes: dict[Change, None] = {}
    speaks, including, capital = False, None, set()
    before, at = "", 0  # the letters before `before`
    for piece in passages(body):
        text = f"{before} {piece}" if before else piece
        speaks = speaks or IS_ONE.search(text) is not None
        numbers = list(_STANDS_FOR.finditer(text))
        told = set()  # the numbers inside a statement of a change: neither is a statement of the ratio
        for first, second in itertools.pairwise(numbers):
            if change := _change(text, first, second, own):
                changes[change] = None
                told |= {first.start(), second.start()}
        for found in numbers:
            one = None if found.start() in told else _said(text, found, own, ON_COVER if at + found.start() < COVER_LETTERS else IN_TEXT)
            if one:
                said.setdefault((one.shares, one.quote[:60]), one)
        if at < COVER_LETTERS and including is None and (mark := _INCLUDING.search(text[:COVER_LETTERS - at])):
            including = _number(mark[1])
        capital |= {_number(mark[1]) for mark in _IN_CAPITAL.finditer(text)}
        before, at = text[-_TAIL:], at + max(0, len(text) - _TAIL)
    return Text(tuple(said.values()), speaks, including, frozenset(capital), tuple(changes))


def _number(text: str) -> Decimal:
    return Decimal(text.replace(",", ""))


def _change(text: str, first: re.Match[str], second: re.Match[str], own: Sequence[re.Pattern[str]]) -> Change | None:
    """"On this day the ratio of our ADSs was changed from one ADS representing five shares to one ADS representing ten": the whole of it in one sentence."""
    back, between = re.split(r"[.;]\s", text[max(0, first.start() - _TAIL):first.start()])[-1], text[first.end():second.start()]
    if re.search(r"[.;]\s", between) or not re.search(r"\bfrom\b", back, re.I) or not re.match(r"[^.;]{0,40}?\bto\b", between, re.I):
        return None
    sentence = f"{back}{text[first.start():second.end()]}{re.split(r'[.;] ', text[second.end():second.end() + _ON])[0]}"
    days = {(int(one["y"]), _MONTHS.index((one["m"] or one["m2"]).casefold()) + 1, int(one["d"] or one["d2"])) for one in _A_DATE.finditer(sentence)}
    before, after = (_said(text, one, own, IN_TEXT) for one in (first, second))
    if not (_CHANGED.search(back) and _RATIO.search(sentence) and len(days) == 1 and before and after and (_OUR.search(sentence) or any(word.search(sentence) for word in own))):
        return None
    try:
        return Change(before.shares, after.shares, dt.date(*days.pop()))
    except ValueError:  # no day of the calendar
        return None


def _said(text: str, found: re.Match[str], own: Sequence[re.Pattern[str]], place: str) -> Said | None:
    """The sentence around "represents ten shares", when it is about a depositary share and one of them, or a number of them, is meant."""
    start = max(0, found.start() - _BACK)
    back = text[start:found.start()]
    cut = max((mark.end() for mark in re.finditer(r"[.;]\s|\bCDIs?\b", back)), default=0)
    back = back[cut:]
    if not IS_ONE.search(back) or _NO_COUNT.search(found["of"]):
        return None
    each = None
    for each in _EACH.finditer(back):  # the nearest one before the number
        pass
    if each is None:
        return None
    shares = _value(found["n"])
    if each["many"]:
        many = _value(each["many"])
        shares = shares / many if shares and many else None
    if shares is None or not 0 < shares <= MOST_IN_ONE:
        return None
    after = re.split(r"[.;]\s", text[found.end():found.end() + _ON])[0]
    sentence = f"{back}{found[0]}{after}"
    mine = bool(_OUR.search(sentence)) or any(word.search(sentence) for word in own)
    whole = back if start == 0 or cut else back.partition(" ")[2]  # never from the middle of a word
    of = " ".join(found[0][found.start("of") - found.start():].casefold().split()) if not mine and _THE_COMPANY.search(sentence) else ""
    return Said(Decimal(plain(shares.quantize(Decimal("1e-12")))), sec.plain(f"{whole}{found[0]}")[-QUOTE:], place, mine, of)


def _value(text: str) -> Decimal | None:
    text = " ".join(text.casefold().split())
    if text in NUMBERS:
        return NUMBERS[text]
    first, _, second = text.partition("/")
    return None if second and not int(second) else Decimal(first) / (int(second) if second else 1)


# ── the ratio ──────────────────────────────────────────────────────────────────────────────────────────────────────
def security_of(filed: Filed, text: Text | None, ticker: str) -> Security:
    """What one security of this ticker stands for, by one annual report. `text`: None when it could not be read."""
    wanted = _letters(ticker)
    titles = [title for members, title in filed.of_class("Security12bTitle").items() if _letters(filed.of_class("TradingSymbol").get(members, "")) == wanted]
    if not titles:
        return Security(None, None, why=NOT_LISTED)
    cover = [one for title in titles for found in _STANDS_FOR.finditer(title) if (one := _said(title, found, (), ON_COVER))]
    cover = [Said(one.shares, title[:QUOTE], ON_COVER) for one in cover for title in titles if one.quote[-40:] in title]
    listed = [" ".join(title.casefold().split()) for title in filed.of_class("Security12bTitle").values()]
    printed = [one for one in text.said if one.own or " " in one.of and any(one.of in title for title in listed)] if text else []
    first = [*cover, *(one for one in printed if one.place == ON_COVER)]
    said = [*first, *(one for one in printed if one.place == IN_TEXT)]
    if said:
        if len({one.shares for one in said}) > 1:
            other = next(one for one in said if one.shares != said[0].shares)
            return Security(None, True, why=f"{TWO_PLACES}: “{said[0].quote}” and “{other.quote}”"[:900])
        return Security(said[0].shares, True, said[0].quote, said[0].place)
    if any(IS_ONE.search(title) for title in titles):
        return Security(None, True, why=NOT_FOUND)
    if text is None:
        return Security(None, None, why=NO_TEXT)
    if text.speaks_of_depositary:  # it has some, or speaks of another's: which of the two cannot be told
        return Security(None, None, why=NOT_FOUND)
    return Security(Decimal(1), False, titles[0][:QUOTE], ON_COVER)


def across(newest: Security, before: Decimal | None, changes: Sequence[Change] = (), filed_on: dt.date | None = None) -> Security:
    """The newest report's ratio beside what the report read before it says, accepted or not: two filings that disagree give none, unless the newest states
    that very change, in force when it was filed. So a real change closes the market value until the next report at the longest."""
    if newest.shares is None or before is None or newest.shares == before:
        return newest
    if filed_on and any((one.before, one.after) == (before, newest.shares) and one.day <= filed_on for one in changes):
        return newest
    return Security(None, newest.depositary, newest.quote, newest.place, f"{TWO_FILINGS}: {plain(newest.shares)} in the newest, {plain(before)} in the one before",
                    newest.shares)


def _letters(ticker: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", ticker.upper())


# ── the count of shares ────────────────────────────────────────────────────────────────────────────────────────────
# The statements' counts in the order they are believed. A count by a member is taken only for these members, by their names alone: at TSMC the member
# "ordinary shares" stands for the shares inside the depositary shares, so it comes last.
_OUTSTANDING = ("ifrs-full:NumberOfSharesOutstanding", "us-gaap:CommonStockSharesOutstanding")
_ISSUED = ("ifrs-full:NumberOfSharesIssued", "ifrs-full:NumberOfSharesIssuedAndFullyPaid", "us-gaap:CommonStockSharesIssued")
_IN_ISSUE = "ifrs-full:IssuedCapitalMember"
_MEMBERS = ("", "ifrs-full:IssuedCapitalMember", "ifrs-full:OrdinarySharesMember")
_OWN_MEMBER, _OWN_TAGS = "ifrs-full:TreasurySharesMember", ("ifrs-full:NumberOfTreasurySharesHeld", "us-gaap:TreasuryStockCommonShares")
Beside = Mapping[str, Mapping[dt.date, Decimal]]  # the whole company's counts in the SEC's collected figures: name → day → shares


def count_of(filed: Filed, text: Text | None, beside: Beside | None = None) -> Count:
    """`beside`: where the statements stand in another filing than the cover (Canadian National's, in a 6-K)."""
    cover, day = _cover(filed)
    issued, outstanding = _stated(filed, beside or {}, day, _ISSUED), _stated(filed, beside or {}, day, _OUTSTANDING)
    stated = outstanding or issued
    if stated is None:
        return Count(None, day, why=NO_COUNT)
    value, tag, of_day = stated
    own = _own(filed, day)
    if stated is issued and cover is not None and own and abs(cover - (value - own)) <= WITHIN * (value - own) < abs(value - cover):
        return Count(cover, day, COUNT)  # the cover's count is already without them
    if cover is not None and abs(cover - value) <= WITHIN * value:
        return _without_own(cover, day, f"{COUNT}", (), filed, text, issued)
    said = (f"the cover’s count, {cover:,f}, does not agree with the statements’, {value:,f}, within a tenth: the statements’ is used" if cover is not None
            else "the cover gives no count of shares: the statements’ is used")
    if stated is issued:
        return _without_own(value, of_day, tag, (said,), filed, text, issued)
    return Count(value, of_day, tag, (said,))


def _cover(filed: Filed) -> tuple[Decimal | None, dt.date | None]:
    """The cover's count and its day: of the whole company, or added over its classes of shares (Novo Nordisk's A and B)."""
    given = filed.counts(COUNT)
    if not given:
        return None, _day(filed.word("DocumentPeriodEndDate"))
    day = max(end for end, _ in given)
    of = {members: value for (end, members), value in given.items() if end == day}
    if frozenset() in of:
        return of[frozenset()], day
    if all(len(members) == 1 for members in of) and len({axis for members in of for axis, _ in members}) == 1:
        return sum(of.values(), Decimal(0)), day
    return None, day


def _stated(filed: Filed, beside: Beside, day: dt.date | None, tags: Sequence[str]) -> tuple[Decimal, str, dt.date] | None:
    """The statements' newest count up to the cover's day, and not older than a year before it."""
    for tag in tags:
        given = {end: value for end, value in beside.get(tag, {}).items()}
        for member in _MEMBERS:
            found = {end: value for (end, members), value in filed.counts(tag).items()
                     if (not members if not member else len(members) == 1 and next(iter(members))[1] == member)} or (given if not member else {})
            near = [end for end in found if day is None or dt.timedelta(0) <= day - end <= dt.timedelta(days=200)]
            if near and found[max(near)] > 0:
                return found[max(near)], tag, max(near)
    return None


def _without_own(value: Decimal, day: dt.date | None, place: str, notes: tuple[str, ...], filed: Filed, text: Text | None,
                 issued: tuple[Decimal, str, dt.date] | None) -> Count:
    """The count without the shares the company owns itself, where the report shows that it holds them: the cover says "including", or the count is the
    number issued and not the number issued less them, or the capital is divided into exactly that many."""
    own = text.own_in_cover if text else None
    shown = own is not None
    if own is None:
        own = _own(filed, day)
        whole = issued[0] if issued else next((number for (end, members), number in filed.counts(_OUTSTANDING[0]).items()
                                               if end == day and {member for _, member in members} == {_IN_ISSUE}), None)
        shown = own is not None and (whole is not None and abs(value - whole) < abs(value - (whole - own)) or bool(text and value in text.in_capital))
    if not own or not shown or own >= value:
        return Count(value, day, place, notes)
    return Count(value - own, day, place, (*notes, f"{own:,f} shares the company owns itself were taken out of {value:,f}"))


def _own(filed: Filed, day: dt.date | None) -> Decimal | None:
    for tag in (*_OWN_TAGS, *_OUTSTANDING):
        for (end, members), value in sorted(filed.counts(tag).items(), key=lambda row: len(row[0][1])):  # the whole before a part of it
            if end == day and value > 0 and (any(member == _OWN_MEMBER for _, member in members) or tag in _OWN_TAGS and not members):
                return value
    return None


def _day(text: str | None) -> dt.date | None:
    try:
        return dt.date.fromisoformat(text) if text else None
    except ValueError:
        return None
