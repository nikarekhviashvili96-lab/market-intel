"""A better choice of peers (SPEC-0026 REQ-2613; D-769 point 4): one score from everything that speaks for a pair, by code, no model and no
list of names by hand. The older rule (peers.propose) ranks by the industry code and the revenue alone; an analyst weighs more.

The score, in points; a pair's score is the sum, and the parts are kept beside it so that a reader sees what spoke:

  part        most  what it is                                                   why this weight
  names it      30  the company names it as a competitor in its annual report    its own word is the best evidence there is, and it is rare
  named by it   20  it names the company as a competitor in its own report       the same fact seen from the other side; less, for a small company names a large one freely
  sells         20  likeness of the two descriptions of the business (Item 1)    what they sell is what an analyst asks first; a count of words, so it never outweighs a naming
  code          10  the SEC's industry code: the same 10, three digits 6, two 3   one code holds makers of very different things, and near things have far codes
  revenue        8  how near the revenues of a year are, 0 beyond NEAR times      size makes two companies comparable, it does not make them rivals
  public float   7  how near the public floats are (the SEC's dei figure)         market value is the second face of size; its day differs from company to company
  margin         3  how near the operating margins are, 0 beyond 25 points        a tie-breaker between two that already fit
  growth         2  how near the growth of revenue is, 0 beyond 25 points         the same

Order: the score, then the nearer revenue, then the SEC's number. Without a naming on either side and without a likeness of the business a
proposal is weak and says "Weak proposal, please check", however well code and size fit. A bank stands only beside banks, one whose industry
is not known nowhere, and size alone proposes only within peers.SIZE_ONLY times, as before. One company is one peer whatever its classes of
shares: peers are told apart by the SEC's number. A company that files no annual report (10-K) with the SEC, such as a foreign one, has no
description here and is found by nothing of this: it is not proposed, and nothing stands in for it.

The description is untrusted text: only its words of plain letters are counted, in a bounded part of it, and only the WORDS rarest and most
used of them are kept, never the text. A word that only one of the read reports uses is shared with nobody and is dropped.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from decimal import Decimal

from ingest.companies import peers
from ingest.companies.peers import NAMED, Filer, Named, Peer

NAMED_BY, SELLS = "named by it", "same business"  # two more words of evidence; the table takes them after migration 20261231000900
POINTS = {"names it": 30, "named by it": 20, "sells": 20, "code": 10, "revenue": 8, "public float": 7, "margin": 3, "growth": 2}
LIKE = Decimal("0.10")  # a likeness below it says nothing: two reports of any trade share some words
FULL = Decimal("0.30")  # a likeness from which the part counts whole: in the first real run two of one trade measured 0.15 to 0.20, and 0.40 was reached by nobody
POINTS_APART = Decimal("0.25")  # of margin or growth: further apart counts nothing
WORDS = 40  # kept of one description
MOST_LETTERS = 120_000  # of one description that are read
SHOWN = 3  # shared words named in a reason
WEAK_WORDS = "Weak proposal, please check: only the industry code and the size speak for it."
WEAK_SIZE = "Weak proposal, please check: only the size speaks for it."
_START = re.compile(r"item\s?1\s?[.:\-\u2013\u2014]{0,2}\s?(?:business)?\.?", re.IGNORECASE)
_END = re.compile(r"item\s?(?:1a|1b|1c|2)\b", re.IGNORECASE)
_WORD = re.compile(r"[a-z]{4,20}")
COMMON = frozenset("that this with from have were which their they also such other than these those will been including through under over more most our company".split())


@dataclass(frozen=True)
class Facts:
    """What is known of a company beyond peers.Filer; everything may be missing."""

    public_float: Decimal | None = None
    margin: Decimal | None = None  # operating income of the year by its revenue
    growth: Decimal | None = None  # revenue of the year by the one before, less one
    words: Mapping[str, int] | None = None  # of its description of the business: word → weight (weights())
    names: tuple[Named, ...] = ()  # the competitors its own report names


@dataclass(frozen=True)
class Scored:
    peer: Peer
    score: Decimal
    parts: dict[str, Decimal] = field(default_factory=dict)
    shared: tuple[str, ...] = ()


# ── what they sell ─────────────────────────────────────────────────────────────────────────────────────────────────
def business(paragraphs: Sequence[str]) -> str:
    """The description of the business of an annual report, Item 1: the longest run of paragraphs between a heading of Item 1 and the next
    item's (the table of contents has both too, with nothing between), cut at MOST_LETTERS. Empty when the report has no such headings."""
    best: list[str] = []
    run: list[str] | None = None
    for text in paragraphs:
        if len(text) <= 80 and _END.match(text):
            if run is not None and sum(map(len, run)) > sum(map(len, best)):
                best = run
            run = None
        elif len(text) <= 40 and _START.fullmatch(text):
            run = run if run else []
        elif run is not None:
            run.append(text)
    return " ".join(best)[:MOST_LETTERS]


def counted(text: str, name: str = "") -> Counter[str]:
    """The words of a description. `name`: the company's own, whose words say who it is and not what it sells; the heaviest words of the
    first real run were such, and another company that uses them names it, which is the evidence of a naming."""
    own = set(_WORD.findall(name.lower()))
    return Counter(word for word in _WORD.findall(text[:MOST_LETTERS].lower()) if word not in COMMON and word not in own)


def weights(counts: Mapping[str, Mapping[str, int]]) -> dict[str, dict[str, int]]:
    """Each description as its WORDS heaviest words: how often it uses a word (its root, so that a long report weighs no more) times how rare
    the word is among all the descriptions read. Whole numbers; the same descriptions always give the same weights."""
    used = Counter(word for words in counts.values() for word in words)
    rarity = {word: round(1000 * math.log(len(counts) / many)) for word, many in used.items() if many > 1}
    found = {}
    for key, words in counts.items():
        heavy = {word: math.isqrt(times * 10_000) * rarity[word] for word, times in words.items() if rarity.get(word)}
        found[key] = dict(sorted(heavy.items(), key=lambda one: (-one[1], one[0]))[:WORDS])
    return found


def likeness(one: Mapping[str, int] | None, other: Mapping[str, int] | None) -> tuple[Decimal, tuple[str, ...]]:
    """(the cosine of the two, 0 to 1 in thousandths; the shared words that carry it, the heaviest first)."""
    if not one or not other:
        return Decimal(0), ()
    both = sorted(((one[word] * other[word], word) for word in one if word in other), key=lambda pair: (-pair[0], pair[1]))
    long = Decimal(sum(value * value for value in one.values())).sqrt() * Decimal(sum(value * value for value in other.values())).sqrt()
    return (Decimal(sum(value for value, _ in both)) / long).quantize(Decimal("0.001")), tuple(word for _, word in both[:SHOWN])


# ── the score ──────────────────────────────────────────────────────────────────────────────────────────────────────
def near(one: Decimal | None, other: Decimal | None) -> Decimal:
    """1 for the same amount, 0 from peers.NEAR times on, and for what is not known."""
    apart = peers.times(one, other)
    return max(Decimal(0), 1 - apart.ln() / Decimal(peers.NEAR).ln()) if apart is not None else Decimal(0)


def close(one: Decimal | None, other: Decimal | None) -> Decimal:
    return max(Decimal(0), 1 - abs(one - other) / POINTS_APART) if one is not None and other is not None else Decimal(0)


def parts(own: Filer, other: Filer, mine: Facts, its: Facts) -> tuple[dict[str, Decimal], tuple[str, ...]]:
    """The points of each part that speaks for the pair, and the words both descriptions share."""
    like, shared = likeness(mine.words, its.words)
    a, b = (own.industry_code or "").zfill(4), (other.industry_code or "").zfill(4)
    code = Decimal(1) if a == b else Decimal("0.6") if a[:3] == b[:3] else Decimal("0.3") if a[:2] == b[:2] else Decimal(0)
    share = {"names it": Decimal(any(one.cik == other.cik for one in mine.names)), "named by it": Decimal(any(one.cik == own.cik for one in its.names)),
             "sells": min(Decimal(1), like / FULL) if like >= LIKE else Decimal(0), "code": code, "revenue": near(own.revenue, other.revenue),
             "public float": near(mine.public_float, its.public_float), "margin": close(mine.margin, its.margin), "growth": close(mine.growth, its.growth)}
    return {name: (POINTS[name] * part).quantize(Decimal("0.1")) for name, part in share.items() if part > 0}, shared if like >= LIKE else ()


def reason(own: Filer, other: Filer, its: Facts, found: Mapping[str, Decimal], shared: Sequence[str], weak: bool) -> str:
    said = [WEAK_WORDS if "code" in found else WEAK_SIZE] if weak else []
    if "names it" in found:
        said.append("The company names it as a competitor in its annual report.")
    if "named by it" in found:
        said.append("It names the company as a competitor in its own annual report.")
    if shared:
        said.append(f"Both describe {', '.join(shared)}.")
    industry = other.industry or f"code {other.industry_code}"
    code = found.get("code")
    said.append(f"{'The same industry' if code == POINTS['code'] else 'A neighbouring industry' if code and code >= 6 else 'The same wide industry group' if code else 'Another industry'}"
                f" at the SEC: {industry}.")
    size = [f"revenue {peers.amount(other.revenue)}{f' in the year to {other.revenue_end:%b %Y}' if other.revenue_end else ''}"] if other.revenue and other.revenue > 0 else []
    size += [f"public float {peers.amount(its.public_float)}"] if its.public_float and its.public_float > 0 else []
    said.append(f"{size[0][0].upper()}{'; '.join(size)[1:]}." if size else "Its size is not known.")
    return " ".join(said)[:500]


def propose(own: Filer, others: Iterable[Filer], facts: Mapping[str, Facts]) -> list[Scored]:
    """At most peers.KEPT peers of `own`, the highest score first. `facts`: the SEC's number → what is known beyond the Filer."""
    mine, ranked = facts.get(own.cik, Facts()), []
    for other in {one.cik: one for one in others if one.ticker}.values():
        if other.cik == own.cik or own.group is None or other.group != own.group:
            continue
        its = facts.get(other.cik, Facts())
        found, shared = parts(own, other, mine, its)
        old = peers.evidence(own, other)
        what = NAMED if "names it" in found else NAMED_BY if "named by it" in found else SELLS if "sells" in found else old
        if what is None:
            continue  # nothing but a far size, or a far code, speaks for it
        weak = what not in (NAMED, NAMED_BY, SELLS)
        said = next((one for one in mine.names if one.cik == other.cik), None) or next((one for one in its.names if one.cik == own.cik), None)
        peer = Peer(other.cik, other.ticker, other.name, what, reason(own, other, its, found, shared, weak), said.quote if said else None, said.link if said else None)
        apart = peers.times(own.revenue, other.revenue)
        ranked.append(((-sum(found.values(), Decimal(0)), apart if apart is not None else Decimal("Infinity"), int(other.cik)), Scored(peer, sum(found.values(), Decimal(0)), found, shared)))
    return [one for _, one in sorted(ranked, key=lambda row: row[0])][:peers.KEPT]


def is_weak(one: Scored) -> bool:
    return one.peer.evidence not in (NAMED, NAMED_BY, SELLS)
