"""§4i of SPEC-0027: the value per share at the confirmed peers' multiples, beside the headline.

It shares nothing with the forecast: it reads the company's own figures of the period and the peers' multiples, and
goes from enterprise value to one share by the lines stage 1 built the enterprise value with, not by §4f's bridge.
"""
from __future__ import annotations

from decimal import Decimal
from typing import Any

from .model import ALL_THREE, MULTIPLES, Peer, PeerFigures, PeerLine, PeerMultiples, Refusal
from .numbers import num, to_decimal
from .sentences import (
    MISSING,
    NOT_AN_INPUT,
    PEER_NAMES,
    PEERS_FEWER,
    PEERS_NOT_ABOVE_ZERO,
    PEERS_NOTE,
    PEERS_PREFERRED_MISSING,
    PEERS_WHY,
    SHARES_ABOVE_ZERO,
)

FEWEST_PEERS = 3
NUMBER_WORDS = ("one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten")
MULTIPLE_DIGITS = 2
PER_SHARE_DIGITS = 2
FIGURE_OF = {"ev_to_ebitda": "ebitda", "ev_to_revenue": "revenue", "price_to_earnings": "net_income"}
TAKEN_OFF = ("net_debt", "non_controlling_interests", "redeemable_interests", "preferred_shares")


def quartile(ordered: list[Decimal], quarter: int) -> Decimal:
    """The quarter-th quartile of an ordered list, by a straight line between its two neighbours (the median of an
    even number is the mean of the middle two)."""
    place = Decimal(len(ordered) - 1) * quarter / 4
    below = int(place)
    above = min(below + 1, len(ordered) - 1)
    return ordered[below] + (ordered[above] - ordered[below]) * (place - below)


def check(given: Any, growth_at: Any = None) -> PeerMultiples:
    """`growth_at` is the forecast's own search (around.py), or None when the forecast gave no Base: it adds the
    line of "Why they differ" and takes no part in any value here."""
    refusals: list[Refusal] = []

    def refuse(rid: str) -> None:
        refusals.append(Refusal(rid, ALL_THREE, NOT_AN_INPUT.format(id=rid)))

    def empty(reason: str | None = None) -> PeerMultiples:
        return PeerMultiples(tuple(refusals), {m: PeerLine(m, False, reason, (), *[None] * 7) for m in MULTIPLES},
                             PEERS_NOTE)

    if not isinstance(given, PeerFigures):
        refuse("peers")
        return empty()
    own: dict[str, Decimal | None] = {}
    for rid in (*FIGURE_OF.values(), *TAKEN_OFF, "share_count"):
        raw = getattr(given, rid)
        own[rid] = to_decimal(raw)
        if raw is not None and own[rid] is None:
            refuse(rid)
    listed = given.peers if isinstance(given.peers, (list, tuple)) else None
    if listed is None or not all(isinstance(peer, Peer) and isinstance(peer.name, str) for peer in listed):
        refuse("peers")
        listed = ()
    read: dict[str, list[tuple[str, Decimal]]] = {m: [] for m in MULTIPLES}
    for peer in listed:
        for multiple in MULTIPLES:
            raw = getattr(peer, multiple)
            worth = to_decimal(raw)
            if raw is not None and worth is None:
                refuse(f"{multiple} of {peer.name}")
            elif worth is not None and worth > 0:  # a multiple of a negative figure is no multiple (§4i)
                read[multiple].append((peer.name, worth))
    if refusals:
        return empty()

    lines: dict[str, PeerLine] = {}
    count = own["share_count"]
    for multiple in MULTIPLES:
        figure_id = FIGURE_OF[multiple]
        figure, used = own[figure_id], read[multiple]
        needed = () if multiple == "price_to_earnings" else TAKEN_OFF
        reason = None
        if len(used) < FEWEST_PEERS:
            reason = PEERS_FEWER
        elif figure is None:
            reason = MISSING.format(name=PEER_NAMES[figure_id])
        elif figure <= 0:
            reason = PEERS_NOT_ABOVE_ZERO.format(name=PEER_NAMES[figure_id])
        elif "preferred_shares" in needed and own["preferred_shares"] is None:
            reason = PEERS_PREFERRED_MISSING
        elif any(own[rid] is None for rid in needed):
            reason = MISSING.format(name=PEER_NAMES[next(rid for rid in needed if own[rid] is None)])
        elif count is None:
            reason = MISSING.format(name=PEER_NAMES["share_count"])
        elif count <= 0:
            reason = SHARES_ABOVE_ZERO
        shown = tuple((name, num(worth, MULTIPLE_DIGITS)) for name, worth in used)
        if reason is not None:
            lines[multiple] = PeerLine(multiple, False, reason, shown, *[None] * 7)
            continue
        ordered = sorted(worth for _, worth in used)
        points = [quartile(ordered, quarter) for quarter in (1, 2, 3)]
        off = sum((own[rid] for rid in needed), Decimal(0))
        each = [num((point * figure - off) / count, PER_SHARE_DIGITS) for point in points]
        implied = why = None
        if growth_at is not None:
            try:
                rate, base, years = growth_at(each[1].exact)
            except ArithmeticError:
                rate = None
            if rate is not None:
                implied = num(rate, 1)
                why = PEERS_WHY.format(n=NUMBER_WORDS[years - 1] if years <= len(NUMBER_WORDS) else years,
                                       x=implied.text, y=num(base, 1).text)
        lines[multiple] = PeerLine(multiple, True, None, shown, *[num(point, MULTIPLE_DIGITS) for point in points],
                                   num(figure, 0), *each, implied, why)
    return PeerMultiples((), lines, PEERS_NOTE)
