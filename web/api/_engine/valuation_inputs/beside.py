"""What stands beside the discounted cash flows in the lab's football field, made from what the site has stored (the owner,
2026-12-31): the lowest and the highest close of 52 weeks, and the value of one share at the confirmed peers' multiples.

The site's server hands over rows as the database stores them, every number a text; everything is calculated here, on exact
decimals. Pure: no database, no network. Each entry is a range with its middle, or a reason that names every missing figure:
whose, which figure, which period. Nothing here reaches a value of the three cases.

Peers, by one rule:
  * a multiple is a peer's own: its enterprise value (or market value) of the day of the price, over its own last twelve months,
    the sum of its four newest stored quarters. Stage 1 stores a peer's enterprise value at one close; where that is not the day
    of the price, its market value is moved to the peer's stored close of that day and the rest of its enterprise value stays;
  * the multiple is applied to the company's own last twelve months, never to a forecast and never to the fiscal year in their
    place; from enterprise value to one share by Base's own bridge and share count, the same as the discounted cash flows';
    not carried, for a multiple of the day of the price gives a value of that day;
  * four peers or more: lower quartile, median, upper quartile; fewer: the lowest, the median and the highest, and said.
"""
from __future__ import annotations

import datetime as dt
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from .document import NotADocument, _day_in, _keys, _number_in
from .rules import exact, in_words

WEEKS = 52
MOST_CLOSES = 1500  # five years of trading days, and room
MOST_PEERS = 6  # the site's own limit of a set
MOST_QUARTER_ROWS = 400  # of one company: six items in a few years of quarters
LONGEST_TEXT = 200
FOUR = 4
MILLION = Decimal(1_000_000)
A_DAY = dt.timedelta(days=1)
# a week or a market holiday at the window's start is no gap in the stored closes
SLACK = dt.timedelta(days=6)
QUARTER, AT_END = "quarter", "at the quarter's end"
LINES = {"revenue": "revenue", "operating_income": "operating income", "depreciation_amortisation": "depreciation and amortisation",
         "net_income": "net income"}
AT_CLOSE = {"enterprise_value": "enterprise value", "market_value": "market value"}
# the entry's id: its name, the lines whose last twelve months it is of, whether it is of the whole enterprise
MULTIPLES: dict[str, tuple[str, tuple[str, ...], bool]] = {
    "ev_to_ebitda": ("EBITDA", ("operating_income", "depreciation_amortisation"), True),
    "ev_to_ebit": ("operating income", ("operating_income",), True),
    "price_to_earnings": ("net income", ("net_income",), False),
    "ev_to_revenue": ("revenue", ("revenue",), True),
}
MULTIPLE_DIGITS, PER_SHARE_DIGITS = 2, 2

HOW_RANGE = ("For orientation only, no valuation: the lowest and the highest closing price of the 52 weeks up to the day of the price; the "
             "middle mark is the price itself. Closing prices as quoted, not the highs and lows within a day and not adjusted for "
             "dividends; a close before a share split is put on the share count of the day of the price.")
HOW_QUARTILES = ("The company's own {figure} of the last twelve months times the confirmed peers' multiple of the same: lower quartile, "
                 "median, upper quartile.")
HOW_ENDS = ("The company's own {figure} of the last twelve months times the confirmed peers' multiple of the same: with fewer than four "
            "peers, the lowest, the median and the highest.")
BASIS_ENTERPRISE = ("Each peer's multiple is its own enterprise value of the day of the price over its own last twelve months. From the "
                    "company's enterprise value to one share by Base's bridge and share count, the same as the discounted cash flows'; "
                    "not carried, because the multiple is of the day of the price.")
BASIS_EQUITY = ("Each peer's multiple is its own market value of the day of the price over its own net income of the last twelve "
                "months. Times the company's own net income of the last twelve months, divided by Base's share count, the same as the "
                "discounted cash flows'.")
NO_PRICE_DAY = "No close is stored for the company, so there is no day of the price."
NO_CLOSES = "No daily closes are stored for {who}."
NOT_HANDED = "The stored daily closes were not handed to the calculation."
CLOSE_MISSING = "{who}: the close of {day} is not among the stored daily closes."
CLOSE_DIFFERS = "{who}: the stored daily close of {day} is {daily}, and the price of the valuation is {price}."
CLOSES_BEGIN = "{who}: the stored daily closes begin on {first}; the closes from {start} to {before} are missing."
NOT_CONFIRMED = "No confirmed peers: the set of peers of this company is not confirmed yet."
PEERS_NOT_HANDED = "The confirmed peers were not handed to the calculation."
NO_BASE = "Base has no value of one share, so there is no bridge and no share count to go by."
NOT_ON_SITE = "{who}: no figures are stored (the company is not on the site)."
LINE_MISSING = "{who}: {name} of the quarter that ends on {day}"
NO_QUARTERS = "{who}: no quarter is stored"
OLDER = ("{who}: the newest stored quarter ends on {day}, before the balance sheet of year 0 ({balance}): the last twelve months "
         "cannot be built from stored quarters")
AT_CLOSE_MISSING = "{who}: {name} at a stored close, for the quarter that ends on {day}"
SPLIT_BETWEEN = "{who}: a share split on {split} lies between its stored close of {stored} and {day}"
NOT_ABOVE_ZERO = "{who}: {name} of the last twelve months is not above zero, so a multiple of it says nothing"
OWN_NOT_ABOVE_ZERO = "The company's own {name} of the last twelve months is not above zero: a multiple of it gives no value."
MISSING = "Missing: {what}."
NONE_LEFT = "No confirmed peer has this multiple. {what}."
OWN_MULTIPLES = ("Not calculated. A multiple of a past day needs that day's close, share count, bridge and profit, and the calculation "
                 "is handed the closes of 52 weeks and the bridge and profit of year 0 only. Missing for each fiscal year before "
                 "year 0: borrowings, cash and investments, non-controlling interests and preferred shares at the year's end, and "
                 "EBITDA and net income of the year; and the daily closes of the four years before the 52 weeks.")


# ---------------------------------------------------------------------------------------------- what is handed over
@dataclass(frozen=True)
class Close:
    day: dt.date
    close: Decimal  # as quoted on the day
    split: Decimal  # the ratio of a split on this day; 1 on any other


@dataclass(frozen=True)
class Row:
    """One line or one measure of one quarter, as stage 1 stores it (companies.quarters_current)."""

    item: str
    basis: str
    start: dt.date
    end: dt.date
    value: Decimal | None
    close_day: dt.date | None
    close: Decimal | None


@dataclass(frozen=True)
class Peer:
    name: str
    quarters: tuple[Row, ...] | None  # None: the company is not on the site
    closes: tuple[Close, ...]


@dataclass(frozen=True)
class Peers:
    confirmed: bool
    own: tuple[Row, ...]
    peers: tuple[Peer, ...]


def _text(raw: Any, where: str) -> str:
    if not isinstance(raw, str) or not raw.strip() or len(raw) > LONGEST_TEXT:
        raise NotADocument(f"{where} is not a short text.")
    return raw


def _listed(raw: Any, most: int, where: str) -> list[Any]:
    if not isinstance(raw, list) or len(raw) > most:
        raise NotADocument(f"{where} is not a list of at most {most} rows.")
    return raw


def _above_zero(raw: Any, where: str) -> Decimal:
    worth = _number_in(raw, where)
    if worth <= 0:
        raise NotADocument(f"{where} is not above zero.")
    return worth


def read_closes(raw: Any, where: str) -> tuple[Close, ...]:
    """Rows of [day, close, split], oldest first, no day twice."""
    out: list[Close] = []
    for at, one in enumerate(_listed(raw, MOST_CLOSES, where), 1):
        here = f"{where}, row {at}"
        if not isinstance(one, list) or len(one) != 3:
            raise NotADocument(f"{here} is not a day, a close and a split.")
        row = Close(_day_in(one[0], here), _above_zero(one[1], here), _above_zero(one[2], here))
        if out and row.day <= out[-1].day:
            raise NotADocument(f"{here} is not after the row before it.")
        out.append(row)
    return tuple(out)


def read_prices(raw: Any) -> tuple[Close, ...] | None:
    """`prices` of a request: null, or {"closes": rows}."""
    if raw is None:
        return None
    _keys(raw, ("closes",), "The prices")
    return read_closes(raw["closes"], "The prices")


def read_quarters(raw: Any, where: str) -> tuple[Row, ...]:
    out = []
    for at, one in enumerate(_listed(raw, MOST_QUARTER_ROWS, where), 1):
        here = f"{where}, row {at}"
        _keys(one, ("item", "basis", "quarter_start", "quarter_end", "value", "close_day", "close"), here)
        if one["item"] not in LINES and one["item"] not in AT_CLOSE:
            raise NotADocument(f"{here} is of {one['item']!r}, which is not asked for.")
        if (one["close_day"] is None) != (one["close"] is None):
            raise NotADocument(f"{here}: a close and its day come together.")
        row = Row(one["item"], _text(one["basis"], here), _day_in(one["quarter_start"], here), _day_in(one["quarter_end"], here),
                  None if one["value"] is None else _number_in(one["value"], here),
                  None if one["close_day"] is None else _day_in(one["close_day"], here),
                  None if one["close"] is None else _above_zero(one["close"], here))
        if row.start > row.end:
            raise NotADocument(f"{here} ends before it starts.")
        out.append(row)
    if len({(row.item, row.basis, row.end) for row in out}) != len(out):
        raise NotADocument(f"{where} holds one figure of one quarter twice.")
    return tuple(out)


def read_peers(raw: Any) -> Peers | None:
    """`peers` of a request: null, or {"confirmed": yes or no, "own": the company's own quarter rows, "peers": [{"name", "quarters":
    rows or null, "closes": rows}]}. Only a confirmed set is handed over; a set that is not confirmed has no peers."""
    if raw is None:
        return None
    where = "The peers"
    _keys(raw, ("confirmed", "own", "peers"), where)
    if type(raw["confirmed"]) is not bool:
        raise NotADocument(f"{where}, confirmed is not yes or no.")
    peers = []
    for at, one in enumerate(_listed(raw["peers"], MOST_PEERS, where), 1):
        here = f"{where}, peer {at}"
        _keys(one, ("name", "quarters", "closes"), here)
        peers.append(Peer(_text(one["name"], here), None if one["quarters"] is None else read_quarters(one["quarters"], here),
                          read_closes(one["closes"], f"{here}, closes")))
    if len({peer.name for peer in peers}) != len(peers):
        raise NotADocument(f"{where} name one peer twice.")  # it would count twice in a median
    if peers and not raw["confirmed"]:
        raise NotADocument(f"{where} are not confirmed, and yet some are named.")
    return Peers(raw["confirmed"], read_quarters(raw["own"], f"{where}, the company's own quarters"), tuple(peers))


# -------------------------------------------------------------------------------------------------------- 52 weeks
def on_todays_count(closes: tuple[Close, ...], upto: dt.date) -> list[tuple[dt.date, Decimal]]:
    """Each close up to a day, divided by every split after it up to that day: a price of one share as shares are counted then."""
    out, later = [], Decimal(1)
    for row in reversed([row for row in closes if row.day <= upto]):
        out.append((row.day, row.close / later))
        later *= row.split
    return out[::-1]


def week_range(closes: tuple[Close, ...] | None, price: Decimal | None, price_day: dt.date | None, who: str) -> dict[str, Any]:
    """{"low", "middle", "high": Decimal, and the figures} or {"reason"}."""
    if price_day is None or price is None:
        return {"reason": NO_PRICE_DAY}
    if closes is None:
        return {"reason": NOT_HANDED}
    if not closes:
        return {"reason": NO_CLOSES.format(who=who)}
    start = price_day - dt.timedelta(weeks=WEEKS)
    last = next((row for row in closes if row.day == price_day), None)
    if last is None:
        return {"reason": MISSING.format(what=CLOSE_MISSING.format(who=who, day=in_words(price_day)).rstrip("."))}
    if last.close != price:
        return {"reason": CLOSE_DIFFERS.format(who=who, day=in_words(price_day), daily=last.close, price=price)}
    if closes[0].day > start + SLACK:
        return {"reason": CLOSES_BEGIN.format(who=who, first=in_words(closes[0].day), start=in_words(start), before=in_words(closes[0].day - A_DAY))}
    window = [(day, close) for day, close in on_todays_count(closes, price_day) if day >= start]
    low, high = min(window, key=lambda one: (one[1], one[0])), max(window, key=lambda one: (one[1], -one[0].toordinal()))
    splits = [row for row in closes if start <= row.day <= price_day and row.split != 1]
    return {"low": low[1], "middle": price, "high": high[1], "low_day": low[0], "high_day": high[0], "from": window[0][0], "to": price_day,
            "closes": len(window), "splits": [{"day": row.day.isoformat(), "ratio": str(row.split)} for row in splits]}


# ------------------------------------------------------------------------------------------- the last twelve months
def twelve_months(rows: tuple[Row, ...], lines: tuple[str, ...], who: str) -> tuple[Decimal | None, dt.date | None, list[str]]:
    """The sum of the four newest stored quarters of each line, in millions; the day they end; and what is missing. The four are
    the same for every line: the newest quarter any line has, and the three before it, each ending the day before the next starts."""
    of_quarter = [row for row in rows if row.item in LINES and row.basis == QUARTER]
    if not of_quarter:
        return None, None, [NO_QUARTERS.format(who=who)]
    starts = {row.end: row.start for row in of_quarter}
    newest = end = max(starts)
    total, missing = Decimal(0), []
    for _ in range(4):
        for line in lines:
            found = next((row.value for row in of_quarter if row.item == line and row.end == end), None)
            if found is None:
                missing.append(LINE_MISSING.format(who=who, name=LINES[line], day=in_words(end)))
            else:
                total += found
        if end not in starts:
            break  # the quarter itself is not stored: what is before it cannot be named
        end = starts[end] - A_DAY
    return (None if missing else total / MILLION), newest, missing


def at_close(rows: tuple[Row, ...], item: str, end: dt.date) -> Row | None:
    return next((row for row in rows if row.item == item and row.end == end and row.value is not None and row.close_day is not None), None)


def peer_multiples(peer: Peer, price_day: dt.date) -> dict[str, tuple[Decimal | None, str | None]]:
    """Each multiple of one peer on the day of the price, or why it has none. Also "twelve_months_to" and "stored_close"."""
    who = peer.name
    if peer.quarters is None:
        return {multiple: (None, NOT_ON_SITE.format(who=who)) for multiple in MULTIPLES}
    out: dict[str, tuple[Decimal | None, str | None]] = {}
    for multiple, (name, lines, enterprise) in MULTIPLES.items():
        figure, end, missing = twelve_months(peer.quarters, lines, who)
        if end is not None:
            market = at_close(peer.quarters, "market_value", end)
            whole = at_close(peer.quarters, "enterprise_value", end) if enterprise else market
            for item, row in (("market_value", market), ("enterprise_value", whole)):
                if row is None and (enterprise or item == "market_value"):
                    missing.append(AT_CLOSE_MISSING.format(who=who, name=AT_CLOSE[item], day=in_words(end)))
        if missing:
            out[multiple] = (None, MISSING.format(what="; ".join(dict.fromkeys(missing))))
            continue
        stored = market.close_day
        moved = market.value
        if stored != price_day:
            there = next((row for row in peer.closes if row.day == price_day), None)
            if there is None:
                out[multiple] = (None, MISSING.format(what=CLOSE_MISSING.format(who=who, day=in_words(price_day)).rstrip(".")))
                continue
            first, second = min(stored, price_day), max(stored, price_day)
            split = next((row for row in peer.closes if first < row.day <= second and row.split != 1), None)
            if split is not None:
                out[multiple] = (None, SPLIT_BETWEEN.format(who=who, split=in_words(split.day), stored=in_words(stored), day=in_words(price_day)) + ".")
                continue
            moved = market.value * there.close / market.close
        worth = (whole.value - market.value + moved) / MILLION
        if figure <= 0:
            out[multiple] = (None, NOT_ABOVE_ZERO.format(who=who, name=name) + ".")
        else:
            out[multiple] = (worth / figure, None)
    return out


def quartile(ordered: list[Decimal], quarter: int) -> Decimal:
    """By a straight line between its two neighbours, as the engine's own (ingest/valuation/peers.py)."""
    place = Decimal(len(ordered) - 1) * quarter / 4
    below = int(place)
    above = min(below + 1, len(ordered) - 1)
    return ordered[below] + (ordered[above] - ordered[below]) * (place - below)


def peer_range(given: Peers | None, multiple: str, price_day: dt.date | None, balance_day: dt.date | None, bridge: Decimal | None,
               shares: Decimal | None, who: str) -> dict[str, Any]:
    """One entry of the peers: {"low", "middle", "high" and the figures}, or {"reason", "left_out"}."""
    name, lines, enterprise = MULTIPLES[multiple]
    if given is None:
        return {"reason": PEERS_NOT_HANDED}
    if not given.confirmed or not given.peers:
        return {"reason": NOT_CONFIRMED}
    if price_day is None:
        return {"reason": NO_PRICE_DAY}
    if bridge is None or shares is None or shares <= 0:
        return {"reason": NO_BASE}
    figure, end, missing = twelve_months(given.own, lines, who)
    if end is not None and balance_day is not None and end < balance_day:
        missing = [OLDER.format(who=who, day=in_words(end), balance=in_words(balance_day))]
    if missing:
        return {"reason": MISSING.format(what="; ".join(missing))}
    if figure <= 0:
        return {"reason": OWN_NOT_ABOVE_ZERO.format(name=name)}
    used, left, periods = [], [], {}
    for peer in given.peers:
        worth, why = peer_multiples(peer, price_day)[multiple]
        (used if worth is not None else left).append((peer.name, worth if worth is not None else why))
        if worth is not None:  # what the peer's multiple is of: its own twelve months, and the close its stored values stand at
            last = twelve_months(peer.quarters, lines, peer.name)[1]
            periods[peer.name] = (last, at_close(peer.quarters, "market_value", last).close_day)
    left_out = [{"name": peer, "reason": why} for peer, why in left]
    if not used:
        return {"reason": NONE_LEFT.format(what=" ".join(why for _, why in left).rstrip(".")), "left_out": left_out}
    ordered = sorted(worth for _, worth in used)
    few = len(ordered) < FOUR
    points = [ordered[0], quartile(ordered, 2), ordered[-1]] if few else [quartile(ordered, quarter) for quarter in (1, 2, 3)]
    each = [(point * figure + bridge) / shares if enterprise else point * figure / shares for point in points]
    return {"low": each[0], "middle": each[1], "high": each[2], "few": few, "points": points, "peers": used, "left_out": left_out,
            "figure": figure, "figure_name": name, "twelve_months_to": end, "enterprise": enterprise, "periods": periods}


# ------------------------------------------------------------------------------------------------- into the football field
def entries(field: list[dict[str, Any]], result: dict[str, Any], prices: tuple[Close, ...] | None, peers: Peers | None,
            price: Decimal | None, price_day: dt.date | None, balance_day: dt.date | None, who: str, engine: Any) -> None:
    """Puts the entries made here into the football field, each in the place of the entry of the same id."""

    def num(worth: Decimal, digits: int) -> Any:
        return engine.to_plain(engine.numbers.num(worth, digits))

    def put(rid: str, how: str, got: dict[str, Any], **figures: Any) -> None:
        there = next((one for one in field if one["id"] == rid), None)
        if there is None:
            return
        ends = {key: num(got[key], PER_SHARE_DIGITS) if "low" in got else None for key in ("low", "middle", "high")}
        there.update(ends, how=how, reason=got.get("reason"), figures=figures)

    with exact():
        got = week_range(prices, price, price_day, who)
        figures: dict[str, Any] = {}
        if "low" in got:
            figures = {"low_day": got["low_day"].isoformat(), "high_day": got["high_day"].isoformat(), "from": got["from"].isoformat(),
                       "to": got["to"].isoformat(), "closes": got["closes"], "splits": got["splits"], "price": "closing prices as quoted"}
        put("price_range_52_weeks", HOW_RANGE, got, **figures)

        base = (result.get("cases") or {}).get("base") or {}
        bridge = shares = None
        if base.get("per_share_price_day") is not None and base.get("shares") is not None:
            shares = Decimal(base["shares"]["exact"])
            bridge = sum(((1 if line["sign"] == "+" else -1) * Decimal(line["amount"]["exact"])
                          for line in base["bridge"] if line["step"] > 1 and line["sign"] in ("+", "-")), Decimal(0))
        for multiple, (name, _, enterprise) in MULTIPLES.items():
            got = peer_range(peers, multiple, price_day, balance_day, bridge, shares, who)
            figures = {"basis": BASIS_ENTERPRISE if enterprise else BASIS_EQUITY}
            if "left_out" in got:
                figures["left_out"] = got["left_out"]
            how = HOW_QUARTILES
            if "low" in got:
                how = HOW_ENDS if got["few"] else HOW_QUARTILES
                low, middle, high = (num(point, MULTIPLE_DIGITS) for point in got["points"])
                figures |= {"range": "lowest to highest" if got["few"] else "quartiles", "multiple_low": low, "multiple_middle": middle,
                            "multiple_high": high, "peers": [{"name": peer, "multiple": num(worth, MULTIPLE_DIGITS), "twelve_months_to": got["periods"][peer][0].isoformat(),
                                       "stored_close": got["periods"][peer][1].isoformat()} for peer, worth in got["peers"]],
                            "figure": num(got["figure"], 0), "figure_name": name, "twelve_months_to": got["twelve_months_to"].isoformat(),
                            "day": price_day.isoformat(), "shares": base["shares"], **({"bridge": num(bridge, 0)} if enterprise else {})}
            put(f"peers_{multiple}", how.format(figure=name), got, **figures)
        if prices is not None:
            there = next((one for one in field if one["id"] == "own_multiples"), None)
            if there is not None and there["low"] is None:
                there["reason"] = OWN_MULTIPLES
