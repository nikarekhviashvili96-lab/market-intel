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
                    "company's enterprise value to one share by Base's own cash, debt and share count, the same as the discounted cash flows'; "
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
# The company's own multiples of its last five fiscal year ends, by one rule:
#   * at each year end the market value is the last stored close on or before it (at most CLOSE_SLACK back) times the stored share count
#     nearest to that close (at most COUNT_SLACK away), put on the share count of the close's day across a split;
#   * the bridge of that year is what stage 1 adds to the market value for its enterprise value of that fiscal year (net debt, and
#     non-controlling interests, redeemable interests and preferred shares where filed): its stored enterprise value less its stored
#     market value of the year, in which the price of today cancels;
#   * the multiple is that enterprise value over the fiscal year's own figure; a year with a missing figure, or a figure not above
#     zero, is left out and named. Fewer than FEWEST_YEARS years: no range;
#   * the lowest, the median and the highest are applied to the last twelve months, then Base's bridge and share count, as for peers.
# P/E is not among them: net income of a fiscal year is stored as a line of the reports only, not as a yearly measure.
# A share count that is not stored (SPEC-0027 §4f; the owner, 2027-01-01: "The diluted average of the same year for a missing share count
# is allowed, because it is the company's own figure"): where no stored count lies within COUNT_SLACK of a year end's close, the diluted
# weighted average number of shares of that same fiscal year stands in. A stored count always wins; each such year carries AVERAGE_YEAR
# and the entry AVERAGE_ENTRY. The average is of the year, but its SHARES are those of the day its report was filed: a report filed after
# a split gives every year in shares of after it, and stage 1 keeps the newest filing's word (the review of 7bc5cb50). So its row carries
# that filing day, and the average is divided by every split after the close up to that day, however far away: COUNT_SLACK is for a count
# of a day, which says how many shares there were near it, and has no meaning for an average of the year itself. An average without
# its filing day is no count.
# Such a year has no bridge of stage 1's either: its `market_value` wants a count too, and its `enterprise_value` with it. Where the
# average stands in and stage 1 stores neither of the two for the year, the bridge is made here by stage 1's own expression
# (ingest/companies/measures.json, `enterprise_value`): its stored `net_debt` of the year, plus non-controlling interests, redeemable
# interests and preferred shares where a report gives them at the year's end. Without net debt the year is left out and named. Where
# one of the two is stored, or a count is, nothing is made: stage 1 then left the other out for a reason of its own.
# Preferred shares that a report shows without their amount (the review of cd9b8eb6): stage 1 gives no enterprise value then, and a
# bridge made here never counts them as nought in silence. For the newest fiscal year the stored document says so (`preferred_missing`,
# handed to `entries` as the end of that year): the year is left out and names the amount. For a past year nothing stored tells "shown
# without an amount" from "none filed": the site keeps figures, not the lines a report left empty. Such a year is used, and the entry
# says that its preferred shares could not be checked (PREFERRED_UNKNOWN).
YEARS, FEWEST_YEARS = 5, 3
CLOSE_SLACK, COUNT_SLACK = dt.timedelta(days=7), dt.timedelta(days=120)
MOST_YEAR_ROWS, MOST_SPLITS = 80, 60
AT_YEAR = {"enterprise_value": "enterprise value", "market_value": "market value"}
NET_DEBT = {"net_debt": "net debt"}  # stage 1's measure of a fiscal year
BRIDGE_LINES = ("non_controlling_interests", "redeemable_interests", "preferred_shares")  # lines of a report, at the year's end
# in the order the entry falls back by: the name, stage 1's yearly measure, the lines of the last twelve months
OWN: dict[str, tuple[str, str, str, tuple[str, ...]]] = {
    "ev_to_ebitda": ("EV/EBITDA", "EBITDA", "ebitda", ("operating_income", "depreciation_amortisation")),
    "ev_to_ebit": ("EV/EBIT", "operating income", "operating_income_shown", ("operating_income",)),
    "ev_to_revenue": ("EV/Sales", "revenue", "revenue_shown", ("revenue",)),
}
HOW_OWN = ("The company's own enterprise value over its own {figure} at each of its last five fiscal year ends: the lowest, the median and "
           "the highest of those multiples, times its {figure} of the last twelve months; to one share by Base's own cash, debt and share "
           "count, the same as the discounted cash flows'. Shown is {label}, the first of EV/EBITDA, EV/EBIT and EV/Sales that has three "
           "years or more.")
HOW_OWN_NONE = "The company's own enterprise value over its own profit at each of its last five fiscal year ends, applied to the last twelve months."
OWN_WEAKNESS = ("Known weakness: the share count of a year end is the stored count nearest to it, from the cover or the balance sheet of a "
                "report, a few days or weeks away from the close it is multiplied with; both days are given for each year. The debt and "
                "cash of a year are those the site counts in its stored enterprise value of that fiscal year.")
# The same, said year by year where the years do not all have a stored count and a stored enterprise value (the review of cd9b8eb6):
# each sentence names the fiscal years it is true of, and only those.
COUNT_STORED = ("for fiscal year {years} the share count of the year end is the stored count nearest to it, from the cover or the balance "
                "sheet of a report, a few days or weeks away from the close it is multiplied with; both days are given for each year.")
COUNT_AVERAGE = ("for fiscal year {years} the share count is the diluted average of that whole year, not a count of a day, so it is "
                 "not the number of shares on the day of the close it is multiplied with.")
BRIDGE_STORED = "The debt and cash of fiscal year {years} are those the site counts in its stored enterprise value of that fiscal year."
BRIDGE_LINES_SAID = ("The debt and cash of fiscal year {years} are the stored net debt of that year plus the non-controlling interests, "
                     "redeemable interests and preferred shares that a report gives at the year's end: the site stores no enterprise "
                     "value of a year without a share count.")
PREFERRED_UNKNOWN = ("For fiscal year {years} no amount of preferred shares is stored and none is counted: what is stored does not tell a "
                     "report that shows preferred shares without their amount from a report that has none.")
PREFERRED_MISSING_YEAR = "the amount of the preferred shares of fiscal year {year}: the report shows preferred shares and not their amount"
AVERAGE = "weighted_shares_diluted"  # the line of stage 1, of a fiscal year, in shares; handed among the years' rows, with "filed"
AVERAGE_YEAR = "No share count is stored for fiscal year {year}; this is the diluted average of that year, the company's own figure."
AVERAGE_ENTRY = ("No share count is stored for fiscal year {years}; there the diluted average number of shares of that same year is "
                 "used, the company's own figure.")
OWN_NOT_HANDED = "The company's yearly figures and year-end closes were not handed to the calculation."
NO_YEARS = "{who}: no fiscal year is stored."
ONLY_YEARS = "{who}: only {count} fiscal {years} stored, and the rule needs three."
YEAR_MISSING = "{name} of fiscal year {year}"
YEAR_CLOSE = "a stored close on {day} or in the seven days before it (fiscal year {year})"
YEAR_COUNT = "a stored share count within 120 days of {day} (fiscal year {year})"
YEAR_NOT_ABOVE_ZERO = "{name} of fiscal year {year} is not above zero, so a multiple of it says nothing"
FEW_YEARS = "{label}: fewer than three fiscal years have it. {what}."
# Last twelve months that are no longer the last (the review of 2026-12-31). A quarter is filed within about 45 days of its end and a
# fiscal year within about 90, a late filer some 15 days more; so on the day before a new report the newest stored quarter ended at
# most 92 + 90 + 15 = 197 days ago. Beyond 200 days the stored quarters are those of a company that stopped filing or that the site
# stopped fetching, and four of them are not the twelve months before the day of the price.
MOST_DAYS_OLD = 200
TOO_OLD = ("{who}: its newest stored quarter ends on {day}, more than {days} days before the day of the price ({price_day}): its last "
           "twelve months are too old {to_what}.")
OLD_PEER, OLD_OWN = "to compare", "for a multiple of them"
# An optional part that cannot be read costs its own entries only, never the valuation (the review of 2026-12-31).
NOT_READ = "{what} handed to the calculation could not be read: {why}"
PARTS_SAID = {"prices": "The stored daily closes", "peers": "The confirmed peers", "own": "The company's yearly figures and year-end closes"}
PEER_NOT_READ = "{who}: what was handed over could not be read: {why}"
# The enterprise values of the peers and of the company's own past years are stage 1's: market value plus net debt and the interests
# of others. Base's bridge, which the owner ordered for the way to one share, also adds long-term investments and takes off a pension
# deficit. Where Base counts either, every value here carries that amount, and the entry says it in dollars a share.
BEYOND_STAGE_1 = {"long_term_investments": "long-term investments", "pension_deficit": "the pension deficit"}
BRIDGE_APART = ("Base also {lines}, which the enterprise values behind these multiples do not count, neither the site's stored ones nor any made here "
                "from stored net debt and the lines of the reports: that {does} "
                "{amount} dollars a share {side} each value here.")
BRIDGE_DOES = {"+": "adds {name}", "-": "takes off {name}"}
OWN_FIGURE = "{label}: {what}"
# SPEC-0027 §4o: the mark of a quarter made from amounts a later report gives differently, as stage 1 writes it (ingest/companies/
# quarters.py, ASSUMES), and what an entry says where its twelve months hold such a quarter
ASSUMES = "assumes no second change within the year"
ASSUMED = ("{who}: the last twelve months hold a figure that {mark}: {what}. The company's quarters table says from which amounts it is made.")
# The same section, AC-2734: a quarter whose report names depreciation alone lacks the amortisation of intangible assets, and every
# twelve months and every multiple built on it says so
NARROW = ("{who}: the last twelve months hold depreciation alone where the report does not name the amortisation of intangible assets ({what}). "
          "The twelve months lack that amortisation.")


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
    assumes: bool = False  # stage 1 made it on the assumption that nothing was changed twice within a year (SPEC-0027 §4o)
    narrow: bool = False  # depreciation alone: its report does not name the amortisation of intangible assets (AC-2734)


@dataclass(frozen=True)
class Peer:
    name: str
    quarters: tuple[Row, ...] | None  # None: the company is not on the site
    closes: tuple[Close, ...]
    fault: str | None = None  # why what was handed over of this peer could not be read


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
        marked, narrow = (isinstance(one, dict) and mark in one for mark in ("assumes", "narrow"))  # only a row that carries a mark names it
        _keys(one, ("item", "basis", "quarter_start", "quarter_end", "value", "close_day", "close", *(("assumes",) if marked else ()),
                    *(("narrow",) if narrow else ())), here)
        if marked and one["assumes"] is not True:
            raise NotADocument(f"{here}: the mark of an assumption is there or it is not.")
        if narrow and (one["narrow"] is not True or one["item"] != "depreciation_amortisation"):
            raise NotADocument(f"{here}: only depreciation can stand without the amortisation, and then it says so.")
        if one["item"] not in LINES and one["item"] not in AT_CLOSE:
            raise NotADocument(f"{here} is of {one['item']!r}, which is not asked for.")
        if (one["close_day"] is None) != (one["close"] is None):
            raise NotADocument(f"{here}: a close and its day come together.")
        row = Row(one["item"], _text(one["basis"], here), _day_in(one["quarter_start"], here), _day_in(one["quarter_end"], here),
                  None if one["value"] is None else _number_in(one["value"], here),
                  None if one["close_day"] is None else _day_in(one["close_day"], here),
                  None if one["close"] is None else _above_zero(one["close"], here), marked, narrow)
        if row.start > row.end:
            raise NotADocument(f"{here} ends before it starts.")
        out.append(row)
    if len({(row.item, row.basis, row.end) for row in out}) != len(out):
        raise NotADocument(f"{where} holds one figure of one quarter twice.")
    return tuple(out)


@dataclass(frozen=True)
class Own:
    """The company's own past: stage 1's yearly measures, the closes at the year ends, every split, and its quarters."""

    # measure, fiscal year, the year's end, the value in dollars (the average: in shares), and of the average the day its report was filed
    years: tuple[tuple[str, int, dt.date, Decimal | None, dt.date | None], ...]
    closes: tuple[Close, ...]
    splits: tuple[tuple[dt.date, Decimal], ...]
    quarters: tuple[Row, ...]


def read_own(raw: Any) -> Own | None:
    """`own` of a request: null, or {"years": [{"measure", "fiscal_year", "period_end", "value"}], "closes": rows, "splits": [[day,
    ratio]], "quarters": rows}. A row of the diluted average carries "filed" too: the filing day of the report it was read from, or null."""
    if raw is None:
        return None
    where = "The company's own years"
    _keys(raw, ("years", "closes", "splits", "quarters"), where)
    years = []
    for at, one in enumerate(_listed(raw["years"], MOST_YEAR_ROWS, where), 1):
        here = f"{where}, row {at}"
        averaged = isinstance(one, dict) and one.get("measure") == AVERAGE
        _keys(one, ("measure", "fiscal_year", "period_end", "value", *(("filed",) if averaged else ())), here)
        if one["measure"] not in (*AT_YEAR, AVERAGE, *NET_DEBT, *BRIDGE_LINES) and one["measure"] not in {measure for _, _, measure, _ in OWN.values()}:
            raise NotADocument(f"{here} is of {one['measure']!r}, which is not asked for.")
        if type(one["fiscal_year"]) is not int or not 1900 <= one["fiscal_year"] <= 2200:
            raise NotADocument(f"{here} names no fiscal year.")
        end, filed = _day_in(one["period_end"], here), _day_in(one["filed"], here) if averaged and one["filed"] is not None else None
        if filed is not None and filed < end:
            raise NotADocument(f"{here} was filed before its year ended.")
        years.append((one["measure"], one["fiscal_year"], end, None if one["value"] is None else _number_in(one["value"], here), filed))
    if len({(measure, year) for measure, year, *_ in years}) != len(years):
        raise NotADocument(f"{where} hold one figure of one year twice.")
    splits = []
    for at, one in enumerate(_listed(raw["splits"], MOST_SPLITS, f"{where}, splits"), 1):
        here = f"{where}, split {at}"
        if not isinstance(one, list) or len(one) != 2:
            raise NotADocument(f"{here} is not a day and a ratio.")
        splits.append((_day_in(one[0], here), _above_zero(one[1], here)))
        if len(splits) > 1 and splits[-1][0] <= splits[-2][0]:
            raise NotADocument(f"{here} is not after the row before it.")
    return Own(tuple(years), read_closes(raw["closes"], f"{where}, closes"), tuple(splits), read_quarters(raw["quarters"], f"{where}, quarters"))


def read_peers(raw: Any) -> Peers | None:
    """`peers` of a request: null, or {"confirmed": yes or no, "own": the company's own quarter rows, "peers": [{"name", "quarters":
    rows or null, "closes": rows}]}. Only a confirmed set is handed over; a set that is not confirmed has no peers. A peer that cannot
    be read stays a peer, with its fault; two peers of one name stay two (two companies of the SEC's list may carry one ticker), the
    later ones numbered. The site tells them apart by their SEC number before it hands them over (web/lib/companies/valuation-inputs.ts)."""
    if raw is None:
        return None
    where = "The peers"
    _keys(raw, ("confirmed", "own", "peers"), where)
    if type(raw["confirmed"]) is not bool:
        raise NotADocument(f"{where}, confirmed is not yes or no.")
    peers: list[Peer] = []
    named: dict[str, int] = {}
    for at, one in enumerate(_listed(raw["peers"], MOST_PEERS, where), 1):
        here = f"{where}, peer {at}"
        name = one.get("name") if isinstance(one, dict) else None
        name = name if isinstance(name, str) and name.strip() and len(name) <= LONGEST_TEXT else f"Peer {at}"
        named[name] = named.get(name, 0) + 1
        name = name if named[name] == 1 else f"{name} ({named[name]})"
        try:
            _keys(one, ("name", "quarters", "closes"), here)
            _text(one["name"], here)
            peers.append(Peer(name, None if one["quarters"] is None else read_quarters(one["quarters"], here), read_closes(one["closes"], f"{here}, closes")))
        except NotADocument as error:
            peers.append(Peer(name, None, (), str(error)))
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


def assumed(rows: tuple[Row, ...], lines: tuple[str, ...], who: str) -> str | None:
    """The sentence for twelve months that hold a quarter stage 1 made on the assumption that nothing was changed twice within a year
    (SPEC-0027 §4o): a sum built on a marked figure carries the mark, and so does a multiple of it. Also the sentence for a quarter of
    depreciation alone (AC-2734). The same four quarters as `twelve_months`. None: none of them is marked."""
    of_quarter = [row for row in rows if row.item in LINES and row.basis == QUARTER]
    starts = {row.end: row.start for row in of_quarter}
    end, marked, narrow = max(starts, default=None), [], []
    for _ in range(4):
        if end is None or end not in starts:
            break
        marked += [(end, LINES[row.item]) for row in of_quarter if row.end == end and row.item in lines and row.assumes]
        narrow += [end for row in of_quarter if row.end == end and row.item in lines and row.narrow]
        end = starts[end] - A_DAY
    told = []
    if marked:
        told.append(ASSUMED.format(who=who, mark=ASSUMES, what="; ".join(f"{name} of the quarter ended {in_words(day)}" for day, name in sorted(marked))))
    if narrow:
        told.append(NARROW.format(who=who, what="; ".join(f"the quarter ended {in_words(day)}" for day in sorted(narrow))))
    return " ".join(told) or None


def too_old(end: dt.date | None, price_day: dt.date) -> bool:
    """Whether the newest stored quarter ended too long before the day of the price for four quarters to be its last twelve months."""
    return end is not None and (price_day - end).days > MOST_DAYS_OLD


def at_close(rows: tuple[Row, ...], item: str, end: dt.date) -> Row | None:
    return next((row for row in rows if row.item == item and row.end == end and row.value is not None and row.close_day is not None), None)


def peer_multiples(peer: Peer, price_day: dt.date) -> dict[str, tuple[Decimal | None, str | None]]:
    """Each multiple of one peer on the day of the price, or why it has none. Also "twelve_months_to" and "stored_close"."""
    who = peer.name
    if peer.fault is not None:
        return {multiple: (None, PEER_NOT_READ.format(who=who, why=peer.fault)) for multiple in MULTIPLES}
    if peer.quarters is None:
        return {multiple: (None, NOT_ON_SITE.format(who=who)) for multiple in MULTIPLES}
    out: dict[str, tuple[Decimal | None, str | None]] = {}
    for multiple, (name, lines, enterprise) in MULTIPLES.items():
        figure, end, missing = twelve_months(peer.quarters, lines, who)
        if too_old(end, price_day):
            out[multiple] = (None, TOO_OLD.format(who=who, day=in_words(end), days=MOST_DAYS_OLD, price_day=in_words(price_day), to_what=OLD_PEER))
            continue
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
    elif too_old(end, price_day):
        return {"reason": TOO_OLD.format(who=who, day=in_words(end), days=MOST_DAYS_OLD, price_day=in_words(price_day), to_what=OLD_OWN)}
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
    marks = [said for said in (assumed(given.own, lines, who), *(assumed(peer.quarters, lines, peer.name) for peer in given.peers if peer.name in periods)) if said]
    return {"low": each[0], "middle": each[1], "high": each[2], "few": few, "points": points, "peers": used, "left_out": left_out,
            "figure": figure, "figure_name": name, "twelve_months_to": end, "enterprise": enterprise, "periods": periods, "assumes": marks}


# ------------------------------------------------------------------------------------- the company's own five years
def count_near(counts: tuple[tuple[dt.date, Decimal], ...], splits: tuple[tuple[dt.date, Decimal], ...], day: dt.date) -> tuple[dt.date, Decimal] | None:
    """The stored share count nearest to a day (the earlier of two equally near), as shares are counted on that day."""
    near = min(counts, key=lambda one: (abs((one[0] - day).days), one[0]), default=None)
    if near is None or abs(near[0] - day) > COUNT_SLACK:
        return None
    counted, count = near
    for split, ratio in splits:
        if counted < split <= day:
            count *= ratio
        elif day < split <= counted:
            count /= ratio
    return counted, count


def average_at(average: Decimal, filed: dt.date, splits: tuple[tuple[dt.date, Decimal], ...], day: dt.date) -> Decimal:
    """A diluted average, in the shares of the day its report was filed, as shares were counted on an earlier day: divided by every
    split after that day up to the filing."""
    for split, ratio in splits:
        if day < split <= filed:
            average /= ratio
    return average


def listed(years: list[int]) -> str:
    """2021, 2022 and 2023."""
    return " and ".join(filter(None, (", ".join(map(str, years[:-1])), str(years[-1]))))


def own_weakness(made: dict[str, dict[str, Any]]) -> str:
    """What is weak in the years the multiples are made of, each sentence for the fiscal years it is true of. Where every year has a
    stored count and stage 1's enterprise value (or no year is used at all), it is OWN_WEAKNESS as it stands."""
    years = {one["fiscal_year"]: one for got in made.values() for one in got["years"]}
    averaged = sorted(year for year, one in years.items() if one["count_note"])
    by_lines = sorted(year for year, one in years.items() if one["by_lines"])
    if not averaged and not by_lines:
        return OWN_WEAKNESS
    counted, stored = sorted(set(years) - set(averaged)), sorted(set(years) - set(by_lines))
    unknown = sorted(year for year in by_lines if not years[year]["preferred_stored"])
    said = [COUNT_STORED.format(years=listed(counted))] if counted else []
    said.append(COUNT_AVERAGE.format(years=listed(averaged)))
    said = ["Known weakness: " + said[0], *(one[0].upper() + one[1:] for one in said[1:])]
    said += [BRIDGE_STORED.format(years=listed(stored))] if stored else []
    said += [BRIDGE_LINES_SAID.format(years=listed(by_lines))] if by_lines else []
    said += [PREFERRED_UNKNOWN.format(years=listed(unknown))] if unknown else []
    return " ".join(said)


def own_multiple(own: Own, counts: tuple[tuple[dt.date, Decimal], ...], multiple: str, balance_day: dt.date | None, bridge: Decimal,
                 shares: Decimal, who: str, preferred_missing: dt.date | None = None) -> dict[str, Any]:
    """One multiple over the last five fiscal years: {"low", "middle", "high", "points", "years", "left_out", ...} or {"reason", ...}.
    `preferred_missing`: the end of the fiscal year whose report shows preferred shares without their amount, as the stored document says."""
    label, name, measure, lines = OWN[multiple]
    ends = {year: end for of, year, end, *_ in own.years if of != AVERAGE}  # an average alone makes no fiscal year of the measures
    value = {(of, year): worth for of, year, _, worth, _ in own.years}
    filed = {year: day for of, year, _, _, day in own.years if of == AVERAGE}
    used, left = [], []
    for year in sorted(ends, reverse=True)[:YEARS]:
        end = ends[year]
        close = max((row for row in own.closes if end - CLOSE_SLACK <= row.day <= end), key=lambda row: row.day, default=None)
        count = None if close is None else count_near(counts, own.splits, close.day)
        average = value.get((AVERAGE, year))
        stands_in = close is not None and count is None and average is not None and average > 0 and filed.get(year) is not None
        if stands_in:  # the year's own diluted average: of the year, in the shares of its filing day
            count = (end, average_at(average / MILLION, filed[year], own.splits, close.day))
        # no count and so no market value and no enterprise value of stage 1's: the year's bridge by stage 1's own expression
        by_lines = stands_in and all(value.get((of, year)) is None for of in AT_YEAR)
        missing = [YEAR_MISSING.format(name=said, year=year) for of, said in (*(NET_DEBT if by_lines else AT_YEAR).items(), (measure, name)) if value.get((of, year)) is None]
        if by_lines and end == preferred_missing and value.get(("preferred_shares", year)) is None:  # never a silent nought
            missing.append(PREFERRED_MISSING_YEAR.format(year=year))
        if close is None:
            missing.append(YEAR_CLOSE.format(day=in_words(end), year=year))
        elif count is None:
            missing.append(YEAR_COUNT.format(day=in_words(close.day), year=year))
        if missing:
            left.append({"fiscal_year": year, "reason": MISSING.format(what="; ".join(missing))})
            continue
        figure = value[(measure, year)] / MILLION
        if figure <= 0:
            left.append({"fiscal_year": year, "reason": YEAR_NOT_ABOVE_ZERO.format(name=name, year=year) + "."})
            continue
        if by_lines:
            of_year = sum((worth for line in BRIDGE_LINES if (worth := value.get((line, year))) is not None), value[("net_debt", year)]) / MILLION
        else:
            of_year = (value[("enterprise_value", year)] - value[("market_value", year)]) / MILLION
        market = close.close * count[1]
        used.append({"fiscal_year": year, "year_end": end, "close_day": close.day, "close": close.close, "count_day": count[0], "count": count[1],
                     "count_note": AVERAGE_YEAR.format(year=year) if stands_in else None, "by_lines": by_lines,
                     "preferred_stored": value.get(("preferred_shares", year)) is not None, "market_value": market, "bridge": of_year, "figure": figure, "multiple": (market + of_year) / figure})
    out: dict[str, Any] = {"label": label, "figure_name": name, "years": used, "left_out": left}
    if len(used) < FEWEST_YEARS:
        few = [ONLY_YEARS.format(who=who, count=len(ends), years="year is" if len(ends) == 1 else "years are")] if 0 < len(ends) < FEWEST_YEARS else []
        what = " ".join([*few, *(one["reason"] for one in left)]).rstrip(".") or NO_YEARS.format(who=who).rstrip(".")
        return out | {"reason": FEW_YEARS.format(label=label, what=what)}
    figure, end, missing = twelve_months(own.quarters, lines, who)
    if end is not None and balance_day is not None and end < balance_day:
        missing = [OLDER.format(who=who, day=in_words(end), balance=in_words(balance_day))]
    if missing:
        return out | {"reason": OWN_FIGURE.format(label=label, what=MISSING.format(what="; ".join(missing)))}
    if figure <= 0:
        return out | {"reason": OWN_FIGURE.format(label=label, what=OWN_NOT_ABOVE_ZERO.format(name=name))}
    ordered = sorted(one["multiple"] for one in used)
    points = [ordered[0], quartile(ordered, 2), ordered[-1]]
    each = [(point * figure + bridge) / shares for point in points]
    return out | {"low": each[0], "middle": each[1], "high": each[2], "points": points, "figure": figure, "twelve_months_to": end}


# ------------------------------------------------------------------------------------------------- into the football field
def entries(field: list[dict[str, Any]], result: dict[str, Any], prices: tuple[Close, ...] | None, peers: Peers | None,
            price: Decimal | None, price_day: dt.date | None, balance_day: dt.date | None, who: str, engine: Any, own: Own | None = None,
            counts: tuple[tuple[dt.date, Decimal], ...] = (), faults: dict[str, str] | None = None, preferred_missing: bool = False) -> None:
    """Puts the entries made here into the football field, each in the place of the entry of the same id. `faults`: why a part
    (`prices`, `peers`, `own`) could not be read; its entries then say so, and the other parts are made as ever. `preferred_missing`:
    the report of the newest fiscal year (`balance_day`) shows preferred shares without their amount."""
    faults = faults or {}

    def not_read(part: str) -> dict[str, Any]:
        return {"reason": NOT_READ.format(what=PARTS_SAID[part], why=faults[part])}

    def num(worth: Decimal, digits: int) -> Any:
        return engine.to_plain(engine.numbers.num(worth, digits))

    def put(rid: str, how: str, got: dict[str, Any], **figures: Any) -> None:
        there = next((one for one in field if one["id"] == rid), None)
        if there is None:
            return
        ends = {key: num(got[key], PER_SHARE_DIGITS) if "low" in got else None for key in ("low", "middle", "high")}
        there.update(ends, how=how, reason=got.get("reason"), figures=figures)

    with exact():
        got = not_read("prices") if "prices" in faults else week_range(prices, price, price_day, who)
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
        beyond = ""  # what Base's bridge counts and stage 1's enterprise value does not, in dollars a share
        if bridge is not None and shares is not None and shares > 0:
            counted = [line for line in base["bridge"] if line["id"] in BEYOND_STAGE_1 and line["sign"] in BRIDGE_DOES and Decimal(line["amount"]["exact"]) != 0]
            more = sum(((1 if line["sign"] == "+" else -1) * Decimal(line["amount"]["exact"]) for line in counted), Decimal(0)) / shares
            amount = engine.numbers.text(abs(more), PER_SHARE_DIGITS)
            if amount.strip("0.,"):  # the lines Base counts are named, each with what the bridge does with it
                lines = " and ".join(BRIDGE_DOES[line["sign"]].format(name=BEYOND_STAGE_1[line["id"]]) for line in counted)
                beyond = " " + BRIDGE_APART.format(lines=lines, does="adds" if more > 0 else "takes", amount=amount, side="to" if more > 0 else "off")
        for multiple, (name, _, enterprise) in MULTIPLES.items():
            got = not_read("peers") if "peers" in faults else peer_range(peers, multiple, price_day, balance_day, bridge, shares, who)
            figures = {"basis": BASIS_ENTERPRISE + beyond if enterprise else BASIS_EQUITY}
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
                            "day": price_day.isoformat(), "shares": base["shares"], **({"bridge": num(bridge, 0)} if enterprise else {}),
                            **({"assumes": " ".join(got["assumes"])} if got["assumes"] else {})}
            put(f"peers_{multiple}", how.format(figure=name), got, **figures)
        if "own" in faults:
            put("own_multiples", HOW_OWN_NONE, not_read("own"))
            return
        if own is None or bridge is None or shares is None or shares <= 0:
            put("own_multiples", HOW_OWN_NONE, {"reason": OWN_NOT_HANDED if own is None else NO_BASE})
            return
        newest = max((row.end for row in own.quarters if row.item in LINES and row.basis == QUARTER), default=None)
        if price_day is not None and too_old(newest, price_day) and not (balance_day is not None and newest < balance_day):
            put("own_multiples", HOW_OWN_NONE, {"reason": TOO_OLD.format(who=who, day=in_words(newest), days=MOST_DAYS_OLD, price_day=in_words(price_day),
                                                                         to_what=OLD_OWN)})
            return
        made = {multiple: own_multiple(own, counts, multiple, balance_day, bridge, shares, who, balance_day if preferred_missing else None) for multiple in OWN}
        shown = next((multiple for multiple in OWN if "low" in made[multiple]), None)

        def year_out(one: dict[str, Any]) -> dict[str, Any]:
            return {"fiscal_year": one["fiscal_year"], "year_end": one["year_end"].isoformat(), "close_day": one["close_day"].isoformat(),
                    "close": num(one["close"], 2), "count_day": one["count_day"].isoformat(), "count": num(one["count"], 3),
                    "count_note": one["count_note"],
                    "market_value": num(one["market_value"], 0), "bridge": num(one["bridge"], 0), "figure": num(one["figure"], 0),
                    "multiple": num(one["multiple"], MULTIPLE_DIGITS)}

        def multiple_out(got: dict[str, Any]) -> dict[str, Any]:
            out = {"label": got["label"], "figure_name": got["figure_name"], "years": [year_out(one) for one in got["years"]],
                   "left_out": got["left_out"], "reason": got.get("reason")}
            if "low" in got:
                low, middle, high = (num(point, MULTIPLE_DIGITS) for point in got["points"])
                out |= {"multiple_low": low, "multiple_middle": middle, "multiple_high": high, "figure": num(got["figure"], 0),
                        "twelve_months_to": got["twelve_months_to"].isoformat(),
                        **{f"value_{key}": num(got[key], PER_SHARE_DIGITS) for key in ("low", "middle", "high")}}
            return out

        figures = {"shown": shown, "order": list(OWN), "multiples": {multiple: multiple_out(got) for multiple, got in made.items()},
                   "weakness": own_weakness(made) + beyond, "range": "lowest to highest", "shares": base["shares"], "bridge": num(bridge, 0)}
        averaged = sorted({one["fiscal_year"] for got in made.values() for one in got["years"] if one["count_note"]})
        if averaged:  # said once for the entry, beside the sentence of each year
            figures["average_counts"] = AVERAGE_ENTRY.format(years=listed(averaged))
        marked = assumed(own.quarters, OWN[shown][3], who) if shown is not None else None
        if marked:
            figures["assumes"] = marked
        if shown is None:
            put("own_multiples", HOW_OWN_NONE, {"reason": " ".join(got["reason"] for got in made.values())}, **figures)
        else:
            label, name = OWN[shown][0], OWN[shown][1]
            put("own_multiples", HOW_OWN.format(figure=name, label=label), made[shown], **figures)
