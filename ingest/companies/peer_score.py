"""A better choice of peers (SPEC-0026 REQ-2613; D-769 point 4): one score from everything that speaks for a pair, by code, no model and no
list of names by hand. The older rule (peers.propose) ranks by the industry code and the revenue alone; an analyst weighs more.

The score, in points; a pair's score is the sum, and the parts are kept beside it so that a reader sees what spoke:

  part        most  what it is                                                   why this weight
  names it      30  the company names it as a competitor in its annual report    its own word is the best evidence there is, and it is rare
  named by it   20  it names the company as a competitor in its own report       the same fact seen from the other side; less, for a small company names a large one freely:
                    whole up to LEAGUE times smaller than the company, then falling evenly with the distance in revenue to LEAST of it at FAR times;
                    and in a passage that names more than LIST companies, LIST by their number of it: such a list names customers and suppliers too;
                    and OUTSIDE of it when the one that names is of another trade (neither the same nor a neighbouring code, no likeness of the descriptions
                    that counts): companies of one trade named the largest of another in their reports and stood above its rivals (run 52963185887)
  named together 15 other companies name both as competitors in one passage      a third company's word that the two sell in one market, and the only word there is of two that
                    of their reports: 3.8 a report, four or more 15; a passage    name nobody; one report alone is little, for one list may hold a supplier beside a rival,
                    that names more than LIST companies counts LIST by their      and a long list holds several markets (one of seventeen named chip makers beside their
                    number                                                        customers in run 52960103375)
  sells         20  likeness of the two descriptions of the business (Item 1)    what they sell is what an analyst asks first; a count of words, so it never outweighs a naming
                    and nothing with fewer than MIN_SHARED different shared words,
                    a word and its plural being one word (singular)
  code          10  the SEC's industry code: the same 10, three digits 6, two 3   one code holds makers of very different things, and near things have far codes
  revenue        8  how near the revenues of a year are, 0 beyond NEAR times      size makes two companies comparable, it does not make them rivals
  public float   7  how near the public floats are (the SEC's dei figure)         market value is the second face of size; its day differs from company to company
  margin         3  how near the operating margins are, 0 beyond 25 points        a tie-breaker between two that already fit
  growth         2  how near the growth of revenue is, 0 beyond 25 points         the same

The most is 115. Order: the score, then the nearer revenue, then the SEC's number. Without a naming on either side, or by two other reports
together or more, and without a likeness of the business a proposal is weak (a naming by a company of another trade is by itself no such
evidence: it then stands only where code or size propose it too, as a weak proposal) and says "Weak proposal, please check", however well code and size fit. A bank stands only beside banks, one whose industry
is not known nowhere, and size alone proposes only within peers.SIZE_ONLY times, as before: one for which the size alone speaks comes after
all others, and only fills a list: the page shows weak proposals as far as four (web/lib/companies/peer-set.ts), so none of them is seen
while four others are there. They are stored all the same, up to peers.KEPT with the others: every peer of the older rule's list is then in
this one too, and when the owner removes some, never fewer are left to show than the older rule would leave. One company is one peer whatever its classes of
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

NAMED_BY, TOGETHER, SELLS = "named by it", "named together", "same business"  # three more words of evidence; the table takes them after migration 20261231000900
STRONG = (NAMED, NAMED_BY, TOGETHER, SELLS)  # never weak
POINTS = {"names it": 30, "named by it": 20, "named together": 15, "sells": 20, "code": 10, "revenue": 8, "public float": 7, "margin": 3, "growth": 2}
MIN_SHARED = 3  # different words two descriptions share, below which their likeness says nothing. In the proof of run 53003968987 every pair
# of one trade showed three (vehicle makers, warehouse clubs, chip makers, aircraft makers), and the pairs with two were a marketplace and
# a payments company ("sellers, seller"), and a software company and two makers of servers ("server, cloud"; "server, computing")
# For singular(). They only look like a plural, or without the -s they are another word:
UNCHANGED = frozenset("series species always perhaps whereas overseas sometimes besides towards afterwards thanks goods customs means savings earnings proceeds premises "
                      "headquarters clothes chaos atlas canvas corps logistics economics physics mathematics electronics analytics robotics genetics diagnostics "
                      "therapeutics athletics politics ethics graphics".split())
# their singular ends in -e where the rule takes -es away ("caches" is "cache", not "cach"; "movies" is "movie", not "movy"):
KEEPS_E = frozenset("caches niches aches headaches avalanches movies cookies calories zombies selfies rookies brownies smoothies hoodies shoes horseshoes canoes "
                    "excuses abuses refuses fuses accuses reuses misuses".split())
PLURAL_IN_IS = frozenset("taxis emojis safaris alibis kiwis".split())  # a plural in -is; every other word in -is is left ("analysis", "basis")
ODD = {"analyses": "analysis", "crises": "crisis", "theses": "thesis", "diagnoses": "diagnosis", "axes": "axis", "lenses": "lens", "gases": "gas", "biases": "bias"}
LIKE = Decimal("0.10")  # a likeness below it says nothing: two reports of any trade share some words
FULL = Decimal("0.30")  # a likeness from which the part counts whole: in the first real run two of one trade measured 0.15 to 0.20, and 0.40 was reached by nobody
POINTS_APART = Decimal("0.25")  # of margin or growth: further apart counts nothing
WORDS = 40  # kept of one description
MOST_LETTERS = 120_000  # of one description that are read
SHOWN = 3  # shared words named in a reason
WEAK_WORDS = "Weak proposal, please check: only the industry code and the size speak for it."
WEAK_CODE = "Weak proposal, please check: only the industry code speaks for it."
WEAK_NOTHING = "Weak proposal, please check."
WEAK_SIZE = "Weak proposal, please check: only the size speaks for it."
WEAK_TRADE = "Weak proposal, please check: it names the company, but is of another trade."
OUTSIDE = Decimal("0.5")  # of its weight keeps a naming by a company of another trade
NEIGHBOUR = Decimal("0.6")  # of the points of the code for a neighbouring one (three digits the same); from it on two companies are of one trade
WEAK_ONE = "Weak proposal, please check: other reports name both only once, or in long lists."
ENOUGH_TOGETHER = 4  # reports that name both, from which the part counts whole; from two on it is evidence that is not weak
LIST = 6  # companies named in one passage up to which a report counts as one; a longer list counts LIST by their number: it holds several markets
LEAGUE, FAR, LEAST = 3, 100, Decimal("0.25")  # a naming by a company up to LEAGUE times smaller counts whole, from FAR times on LEAST of it
MANY = ("One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine")
_START = re.compile(r"item\s?1\s?[.:\-\u2013\u2014]{0,2}\s?(?:business(?:\soverview)?)?\.?", re.IGNORECASE)
_END = re.compile(r"item\s?(?:1a|1b|1c|2)\b", re.IGNORECASE)
_WORD = re.compile(r"[a-z]{4,20}")
_SMALL = re.compile(r"(?<![A-Za-z])[a-z]{4,20}(?![A-Za-z])")  # a word as it stands in small letters
COMMON = frozenset("that this with from have were which their they also such other than these those will been including through under over more most our company".split())
# the words of the list of the officers, which many reports carry inside Item 1: they say who leads it, not what it sells. In run 52960103375
# a retailer and a maker of printers were "the same business" by "chief, officer"
OFFICES = frozenset("chief officer officers president vice executive executives senior director directors chair chairman served since joined appointed position positions".split())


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
    most = letters = 0  # of `best` and of `run`: counted as they grow, so that a report of nothing but headings costs no more than its length
    for text in paragraphs:
        if len(text) <= 80 and _END.match(text):
            if run is not None and letters > most:
                best, most = run, letters
            run = None
        elif len(text) <= 40 and _START.fullmatch(text):
            if not run:
                run, letters = [], 0
        elif run is not None and letters <= MOST_LETTERS:
            run.append(text)
            letters += len(text)
    return " ".join(best)[:MOST_LETTERS]


def singular(word: str) -> str:
    """A word in the form it is counted under, so that a word and its plural are one word, and that word is the singular as a reader
    writes it, for it is shown in the reason: "sellers" as "seller", "companies" as "company", "businesses" as "business", "caches" as
    "cache", "viruses" as "virus". By the letters and the short lists above, no package. Words of fewer than five letters stay as they
    are, and so do those that end in -ss, -us or -is and those of UNCHANGED: a word that only looks like a plural, or whose form without
    the -s is another word ("goods", "customs"). Where the rule cannot tell, the two forms stay two words, as before; two different
    words are never made one on purpose. In run 53003968987 "associates, associate" and "sellers, seller" each counted as two shared
    words."""
    if word in ODD:
        return ODD[word]
    if len(word) < 5 or word in UNCHANGED or not word.endswith("s"):
        return word
    if word in KEEPS_E or word.endswith("is") and word in PLURAL_IN_IS:
        return word[:-1]
    if word.endswith(("ss", "us", "is")):
        return word
    if word.endswith("ies"):
        return word[:-3] + "y"
    if word.endswith(("sses", "shes", "ches", "xes", "oes")):
        return word[:-2]
    if word.endswith("uses") and word[-5] not in "ao" and word != "uses":
        return word[:-2]  # "viruses", "campuses", "buses"; not "houses", "causes"
    return word[:-1]


def counted(text: str, name: str = "") -> Counter[str]:
    """The words of a description. `name`: the company's own, whose words say who it is and not what it sells; the heaviest words of the
    first real run were such, and another company that uses them names it, which is the evidence of a naming. A word that the description
    never writes in small letters is a name too, of a product, a person or an office ("President", in the list of the officers), and is not
    counted: in the ten reports of run 52956696085 such words were the heaviest of most descriptions and were shared with nobody, or wrongly
    (two retailers were 0.39 alike by the titles of their officers; without them 0.16, and two that sell advertising rose from 0.07 to 0.13)."""
    left_out = COMMON | OFFICES | frozenset(_WORD.findall(name.lower()))
    left_out |= {singular(word) for word in left_out}  # a word is left out as it is written and in the form it is counted under
    small = frozenset(_SMALL.findall(text[:MOST_LETTERS]))
    return Counter(singular(word) for word in _WORD.findall(text[:MOST_LETTERS].lower()) if word in small and word not in left_out and singular(word) not in left_out)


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


def by_a_smaller(named: Decimal | None, namer: Decimal | None) -> Decimal:
    """The share of its weight that a naming keeps when the one that names is smaller than the one named: 1 up to LEAGUE times, LEAST from
    FAR times on, evenly between by the distance; a half when the two cannot be compared."""
    if not named or not namer or named <= 0 or namer <= 0:
        return Decimal("0.5")
    apart = named / namer
    if apart <= LEAGUE:
        return Decimal(1)
    return max(LEAST, 1 - (1 - LEAST) * (apart / LEAGUE).ln() / (Decimal(FAR) / LEAGUE).ln())


def witnesses(own: str, facts: Mapping[str, Facts]) -> dict[str, list[tuple[str, Named, Decimal]]]:
    """The SEC's number of another company → the third companies whose report names it and `own` as competitors in one passage, each with
    its naming of the other and what its word counts: 1, or less when the passage names more than LIST companies (the shortest such
    passage counts)."""
    found: dict[str, list[tuple[str, Named, Decimal]]] = {}
    for third, its in facts.items():
        mine = next((one for one in its.names if one.cik == own), None) if third != own else None
        if mine is None or not mine.places:
            continue
        for one in its.names:
            if one.cik not in (own, third) and (both := set(one.places) & set(mine.places)):
                found.setdefault(one.cik, []).append((third, one, in_a_list(its.names, both)))
    return found


def in_a_list(names: Sequence[Named], places: Iterable[int]) -> Decimal:
    """What a naming in one of these passages of a report counts: 1, or LIST by the number of companies the shortest of them names when
    that is more; 1 when the passages are not known."""
    many = Counter(place for one in names for place in set(one.places))
    least = min((many[place] for place in places), default=0)
    return min(Decimal(1), Decimal(LIST) / least) if least else Decimal(1)


def parts(own: Filer, other: Filer, mine: Facts, its: Facts, together: Decimal = Decimal(0)) -> tuple[dict[str, Decimal], tuple[str, ...]]:
    """The points of each part that speaks for the pair, and the words both descriptions share. `together`: how many reports of other
    companies name both in one passage, a long list counting as a part of one (witnesses)."""
    like, shared = likeness(mine.words, its.words)
    if sum(word in its.words for word in mine.words or ()) < MIN_SHARED if its.words else True:
        like, shared = Decimal(0), ()  # too few different words in common to say what the two sell
    a, b = (own.industry_code or "").zfill(4), (other.industry_code or "").zfill(4)
    code = Decimal(1) if a == b else NEIGHBOUR if a[:3] == b[:3] else Decimal("0.3") if a[:2] == b[:2] else Decimal(0)
    by_it = next((one for one in its.names if one.cik == own.cik), None)
    share = {"names it": Decimal(any(one.cik == other.cik for one in mine.names)),
             "named by it": by_a_smaller(own.revenue, other.revenue) * in_a_list(its.names, by_it.places) * (1 if code >= NEIGHBOUR or like >= LIKE else OUTSIDE) if by_it else Decimal(0),
             "named together": min(Decimal(1), together / ENOUGH_TOGETHER),
             "sells": min(Decimal(1), like / FULL) if like >= LIKE else Decimal(0), "code": code, "revenue": near(own.revenue, other.revenue),
             "public float": near(mine.public_float, its.public_float), "margin": close(mine.margin, its.margin), "growth": close(mine.growth, its.growth)}
    return {name: (POINTS[name] * part).quantize(Decimal("0.1")) for name, part in share.items() if part > 0}, shared if like >= LIKE else ()


def reason(own: Filer, other: Filer, its: Facts, found: Mapping[str, Decimal], shared: Sequence[str], weak: bool, together: int = 0, example: str = "") -> str:
    sized = "revenue" in found or "public float" in found  # the size is named only where it gave points
    said = [WEAK_TRADE if "named by it" in found else WEAK_ONE if together else (WEAK_WORDS if sized else WEAK_CODE) if "code" in found else WEAK_SIZE if sized else WEAK_NOTHING] if weak else []
    if "names it" in found:
        said.append("The company names it as a competitor in its annual report.")
    if "named by it" in found:
        said.append("It names the company as a competitor in its own annual report.")
    if together:
        count = MANY[together - 1] if together <= len(MANY) else str(together)
        said.append(f"{count} other {'company names' if together == 1 else 'companies name'} both as competitors{(': ' if together == 1 else ', for example ') + example if example else ''}.")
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
    """At most peers.KEPT peers of `own`, the highest score first and those last for which the size alone speaks. `facts`: the SEC's number →
    what is known beyond the Filer."""
    mine, ranked = facts.get(own.cik, Facts()), []
    known = {one.cik: one for one in others if one.ticker}
    seen = witnesses(own.cik, facts)
    for other in known.values():
        if other.cik == own.cik or own.group is None or other.group != own.group:
            continue
        its = facts.get(other.cik, Facts())
        # the one a reader knows best is the example: the largest, then the smaller number
        by = sorted(seen.get(other.cik, ()), key=lambda one: (-(known[one[0]].revenue or 0) if one[0] in known else 0, int(one[0])))
        counted_as = sum((one[2] for one in by), Decimal(0))
        found, shared = parts(own, other, mine, its, counted_as)
        old = peers.evidence(own, other)
        what = NAMED if "names it" in found else NAMED_BY if "named by it" in found and (found.get("code", 0) >= POINTS["code"] * NEIGHBOUR or "sells" in found) else TOGETHER if counted_as >= 2 else SELLS if "sells" in found else old
        if what is None:
            continue  # nothing but a far size, a far code, a single other report or a naming from another trade speaks for it
        weak = what not in STRONG
        said = (next((one for one in mine.names if one.cik == other.cik), None) or next((one for one in its.names if one.cik == own.cik), None) or by[0][1]) if what in STRONG[:3] else None
        example = known[by[0][0]].name if by and by[0][0] in known else ""
        peer = Peer(other.cik, other.ticker, other.name, what, reason(own, other, its, found, shared, weak, len(by), example), said.quote if said else None, said.link if said else None)
        apart = peers.times(own.revenue, other.revenue)
        alone = what == peers.SIZE and not by  # the size alone speaks for it
        ranked.append(((alone, -sum(found.values(), Decimal(0)), apart if apart is not None else Decimal("Infinity"), int(other.cik)), Scored(peer, sum(found.values(), Decimal(0)), found, shared)))
    ranked.sort(key=lambda row: row[0])
    return [one for _, one in ranked[:peers.KEPT]]


def is_weak(one: Scored) -> bool:
    return one.peer.evidence not in STRONG
