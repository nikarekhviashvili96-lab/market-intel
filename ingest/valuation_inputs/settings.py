"""The one versioned file of the held sources (SPEC-0027 REQ-2703, §4c), read and checked.

`settings.json` beside this module holds the equity risk premium with its day, the rate it was solved against and
its basis, the rows of the beta table, of the margin table, of the tables of sales to capital and of growth, the market's row of
each, and the spread table, each with its address, the date
of its data and the day read. Nothing here asks the network for anything.
"""
from __future__ import annotations

import datetime as dt
import json
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

FILE = Path(__file__).resolve().parent / "settings.json"
SOURCES = ("equity_premium", "betas", "margins", "spreads", "statutory_tax", "sales_to_capital", "growth")  # each has an address and a day read
PROPOSED = "the industry group {group} is proposed for {ticker} and not confirmed by the owner"
NO_GROUP = "no industry group is named for {ticker}"
MARKET_ROWS = ("beta", "margin", "sales_to_capital", "growth")  # the market's row of each table that can stand in


MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def in_words(day: dt.date | None) -> str:
    """A day as the page writes it, in a sentence and in a source: Feb 27, 2026. The `date` of a suggestion stays in the ISO form: it is data."""
    return "no day" if day is None else f"{MONTHS[day.month - 1]} {day.day}, {day.year}"


class SettingsError(ValueError):
    """The settings file is not what the rules may rest on."""


@dataclass(frozen=True)
class Source:
    name: str
    address: str
    read: dt.date
    data_as_of: str
    domain: str

    @property
    def words(self) -> str:
        return f"{self.name}, {self.data_as_of}, {self.address}, read {in_words(self.read)}"


@dataclass(frozen=True)
class Premium:
    value: Decimal
    day: dt.date
    solved_against: Decimal
    basis: str
    implied_return: Decimal
    oldest_days: int
    apart_points: Decimal
    source: Source


@dataclass(frozen=True)
class GroupRow:
    group: str
    firms: int
    value: Decimal


@dataclass(frozen=True)
class SpreadRow:
    above: Decimal | None  # the cover must be above it; None is the last row, for every cover below the others
    rating: str
    spread: Decimal


@dataclass(frozen=True)
class AlikeRow:
    """One row of the two tables behind the line "two in three" (SPEC-0027 §4e; docs/domain/companies-sources.md, section 13)."""

    span_over: Decimal | None  # how steady: the span of the own yearly values is over this and up to the next; None: no such end
    span_to: Decimal | None
    middle_from: Decimal | None  # how high or how fast: the own middle is at or above this and under the next; None: no such end
    middle_under: Decimal | None
    lower: Decimal | None  # the points added to the own middle; None: too few companies, and no line
    upper: Decimal | None
    companies: int

    def holds(self, span: Decimal, middle: Decimal) -> bool:
        return ((self.span_over is None or span > self.span_over) and (self.span_to is None or span <= self.span_to)
                and (self.middle_from is None or middle >= self.middle_from) and (self.middle_under is None or middle < self.middle_under))


@dataclass(frozen=True)
class Group:
    group: str
    confirmed: bool
    confirmed_on: str = ""
    beside_group: str = ""  # a second group shown for comparison only; it never enters a calculation
    beside_sentence: str = ""


@dataclass(frozen=True)
class Refused:
    """Why a company has no group the rules may use; `proposed` names the proposal, if there is one."""

    reason: str
    proposed: str | None = None


@dataclass(frozen=True)
class Settings:
    version: int
    premium: Premium
    betas: dict[str, GroupRow]
    betas_source: Source
    betas_column: str
    margins: dict[str, GroupRow]
    margins_source: Source
    spreads: tuple[SpreadRow, ...]
    spreads_source: Source
    spreads_part: str
    floor_rating: str
    statutory_tax: Decimal
    statutory_source: Source
    risk_free_credit: str
    risk_free_oldest_days: int
    groups: dict[str, Group]
    typed_from_print: tuple[dict[str, Any], ...]
    # What stands in where a company's own figures give nothing usable: the industry's row of each table, and the market's row of the
    # same table where the industry gives none (`market`, by the input's name: beta, margin, sales_to_capital, growth).
    sales_to_capital: dict[str, GroupRow]
    sales_to_capital_source: Source
    growth: dict[str, GroupRow]
    growth_source: Source
    market: dict[str, GroupRow]
    alike_margin: tuple[AlikeRow, ...]
    alike_growth: tuple[AlikeRow, ...]

    def group_of(self, ticker: str, use_proposed: bool = False) -> Group | Refused:
        """The company's one industry group. A group the owner has not confirmed is refused (the plan's rule: no
        Base beta without a confirmed group); `use_proposed` is for a preliminary table for our own eyes only, and
        whoever sets it must mark every result as preliminary."""
        found = self.groups.get(ticker)
        if found is None:
            return Refused(NO_GROUP.format(ticker=ticker))
        if not found.confirmed and not use_proposed:
            return Refused(PROPOSED.format(group=found.group, ticker=ticker), found.group)
        return found

    def spread_of(self, cover: Decimal) -> SpreadRow:
        """The row of the synthetic rating: the first whose lower bound the cover reaches. The page's heading says "greater than", and it
        prints each row up to just under the next bound (6.5 to 8.499999), so the bound itself belongs to the row that starts there."""
        return next(row for row in self.spreads if row.above is None or cover >= row.above)

    @property
    def floor(self) -> SpreadRow:
        return next(row for row in self.spreads if row.rating == self.floor_rating)


def _number(text: Any, where: str) -> Decimal:
    if not isinstance(text, str):
        raise SettingsError(f"{where}: a number is written as text, so that it is exact")
    try:
        return Decimal(text)
    except InvalidOperation as error:
        raise SettingsError(f"{where}: {text!r} is not a number") from error


def _day(text: Any, where: str) -> dt.date:
    try:
        return dt.date.fromisoformat(text)
    except (TypeError, ValueError) as error:
        raise SettingsError(f"{where}: {text!r} is not a day") from error


def _source(row: dict[str, Any], where: str, data_as_of: str | None = None) -> Source:
    for key in ("source", "address", "read", "domain"):
        if not row.get(key):
            raise SettingsError(f"{where}: no {key}")
    if not row["address"].startswith("https://"):
        raise SettingsError(f"{where}: the address is not an https address")
    return Source(row["source"], row["address"], _day(row["read"], where), data_as_of or row.get("data_as_of") or "", row["domain"])


def _groups(rows: Any, key: str, where: str) -> dict[str, GroupRow]:
    found: dict[str, GroupRow] = {}
    for row in rows:
        if row["group"] in found:
            raise SettingsError(f"{where}: {row['group']} stands twice")
        found[row["group"]] = GroupRow(row["group"], int(row["firms"]), _number(row[key], f"{where}, {row['group']}"))
    return found


def _alike(raw: dict[str, Any], key: str) -> tuple[AlikeRow, ...]:
    where = f"two_in_three, {key}"
    for name in ("source", "read", "domain", "section"):
        if not raw.get(name):
            raise SettingsError(f"{where}: no {name}")
    _day(raw["read"], where)

    def maybe(text: Any) -> Decimal | None:
        return None if text is None else _number(text, where)

    rows = tuple(AlikeRow(maybe(row["span_over"]), maybe(row["span_to"]), maybe(row["middle_from"]), maybe(row["middle_under"]), maybe(row["lower"]),
                          maybe(row["upper"]), int(row["companies"])) for row in raw[key])
    if any((row.lower is None) != (row.upper is None) for row in rows):
        raise SettingsError(f"{where}: a row has one point of two")
    # at each end of a row and just beyond it exactly one row holds: no gap, and no company in two rows
    spans = sorted({end for row in rows for end in (row.span_over, row.span_to) if end is not None})
    middles = sorted({end for row in rows for end in (row.middle_from, row.middle_under) if end is not None})
    for span in (each + by for each in spans for by in (0, 1)):
        for middle in (each - by for each in middles for by in (0, 1)):
            if sum(row.holds(span, middle) for row in rows) != 1:
                raise SettingsError(f"{where}: not exactly one row for a span of {span} and a middle of {middle}")
    return rows


def load(path: Path = FILE) -> Settings:
    raw = json.loads(path.read_text(encoding="utf-8"))
    try:
        premium, spreads, market = raw["equity_premium"], raw["spreads"], raw["market"]
        day = _day(premium["day"], "equity_premium.day")
        rows = tuple(SpreadRow(None if row["above"] is None else _number(row["above"], "spreads"), row["rating"], _number(row["spread"], "spreads"))
                     for row in spreads["rows"])
        floors = [row.above for row in rows[:-1]]
        if rows[-1].above is not None or None in floors or floors != sorted(floors, reverse=True):
            raise SettingsError("spreads: the rows go from the highest cover down, and the last has no floor")
        if spreads["floor_rating"] not in [row.rating for row in rows]:
            raise SettingsError("spreads: the floor's rating is not a row of the table")
        betas, margins = _groups(raw["betas"]["rows"], "beta", "betas"), _groups(raw["margins"]["rows"], "margin", "margins")
        groups = {ticker: Group(row["group"], row["confirmed"] is True, row.get("confirmed_on", ""), row.get("beside", {}).get("group", ""),
                                row.get("beside", {}).get("sentence", "")) for ticker, row in raw["groups"].items()}
        for ticker, group in groups.items():
            if group.group not in betas or (group.beside_group and group.beside_group not in betas):
                raise SettingsError(f"groups: {ticker} names a group that is not a row of the beta table")
            if group.confirmed and (raw["groups"][ticker].get("by") != "owner" or _day(group.confirmed_on, f"groups, {ticker}") is None):
                raise SettingsError(f"groups: {ticker} is confirmed without the owner and the day")
            if bool(group.beside_group) != bool(group.beside_sentence):
                raise SettingsError(f"groups: {ticker} names a group for comparison without its sentence, or the sentence without the group")
        return Settings(
            int(raw["version"]),
            Premium(_number(premium["value"], "equity_premium.value"), day, _number(premium["solved_against"], "equity_premium.solved_against"),
                    premium["basis"], _number(premium["implied_return"], "equity_premium.implied_return"), int(premium["oldest_days"]),
                    _number(premium["apart_points"], "equity_premium.apart_points"), _source(premium, "equity_premium", day.isoformat())),
            betas, _source(raw["betas"], "betas"), raw["betas"]["column"], margins, _source(raw["margins"], "margins"),
            rows, _source(spreads, "spreads"), spreads["part"], spreads["floor_rating"],
            _number(raw["statutory_tax"]["value"], "statutory_tax"), _source(raw["statutory_tax"], "statutory_tax"),
            raw["risk_free"]["credit"], int(raw["risk_free"]["oldest_days"]), groups, tuple(raw.get("typed_from_print", ())),
            _groups(raw["sales_to_capital"]["rows"], "sales_to_capital", "sales_to_capital"), _source(raw["sales_to_capital"], "sales_to_capital"),
            _groups(raw["growth"]["rows"], "growth", "growth"), _source(raw["growth"], "growth"),
            {name: GroupRow(market["group"], int(market["firms"]), _number(market[name], f"market, {name}")) for name in MARKET_ROWS},
            _alike(raw["two_in_three"], "margin"), _alike(raw["two_in_three"], "growth"),
        )
    except KeyError as error:
        raise SettingsError(f"the settings file has no {error}") from error
