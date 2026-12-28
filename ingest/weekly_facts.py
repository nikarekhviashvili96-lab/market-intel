"""SPEC-0020 REQ-2003, REQ-2008: the facts of one week for the Weekly letter, built from the database by code.

Every figure the letter may hold is computed and written here, with the Digest's own formatters; the writer copies the
texts and computes nothing. Only the public series the Digest reads are asked for; nothing about the owner's holdings
is read or written (ADR-0107).
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from ingest.digest_facts import (FED_FUNDS_MIN_BP, MACRO, NAMES, SERIES, SPREAD_ID, SQL_HISTORY, Point, fmt_level,
                                 fmt_move, item_id, on_or_before, release_facts, signed, spread_points)

FUNDS = ("SPY", "QQQ", "IWM", "GLD", "TLT", "BNO")
RATES = ("VIXCLS", "DGS2", "DGS10", "DGS30")
READ_SERIES = [*FUNDS, *RATES, *MACRO]
HISTORY_DAYS = 800  # as the Digest reads: "lowest close since" looks back this far, and CPI needs a year-ago value
SINCE_MIN_DAYS = 30  # "lowest close since" is said only of a date at least this long before the week
# The Fridays on which New York is closed (docs/domain/market-hours.md, read 2026-12-25; its table ends with 2028). After
# it, a holiday's week is held for unfinished: the run stops and says so, and no wrong letter is written.
CLOSED_FRIDAYS = frozenset(map(dt.date.fromisoformat, (
    "2026-04-03", "2026-06-19", "2026-07-03", "2026-12-25", "2027-01-01", "2027-03-26", "2027-06-18", "2027-12-24",
    "2028-04-14")))

# The fixed texts of "Not in this issue"; {name} is a public series' name from the registry.
NO_VALUE = "{name}: no value is stored for the week's last trading day."
NO_VALUE_BEFORE = "{name}: no value is stored for the last trading day of the week before."
NO_FUNDS = "The week in the markets: no fund has a stored close at both ends of the week."
NO_POSTS = "AI: none of the week's posts by the companies themselves could be read."
# The same four for a letter over the owner's own dates (PLAN-0011, deviation of 2026-12-28): it is not about a week.
OWN_NO_VALUE = "{name}: no value is stored for the period's last trading day."
OWN_NO_VALUE_BEFORE = "{name}: no value is stored for the last trading day before the period."
OWN_NO_FUNDS = "The markets in this period: no fund has a stored close at both ends of it."
OWN_NO_POSTS = "AI: none of the period's posts by the companies themselves could be read."
OWN_DAYS = (3, 31)  # the shortest and the longest period of the owner's own dates, both ends counted


# ---------------------------------------------------------------- the week

def day_text(day: dt.date) -> str:
    return f"{day:%B} {day.day}"


@dataclass(frozen=True)
class Week:
    """A week named by its Friday. Its news runs from Saturday 00:00 UTC to Friday 24:00 UTC."""

    friday: dt.date

    def __post_init__(self) -> None:
        if self.friday.weekday() != 4:
            raise ValueError(f"{self.friday} is not a Friday")

    @property
    def first(self) -> dt.date:
        return self.friday - dt.timedelta(days=6)

    @property
    def last(self) -> dt.date:
        return self.friday

    @property
    def day_before(self) -> dt.date:
        """The Friday before: the move is counted from the last close on or before it."""
        return self.friday - dt.timedelta(days=7)

    @property
    def start(self) -> dt.datetime:
        return dt.datetime.combine(self.first, dt.time(), dt.UTC)

    @property
    def end(self) -> dt.datetime:
        """The first moment after the week."""
        return self.start + dt.timedelta(days=7)

    @property
    def title(self) -> str:
        day = self.end.date()
        return f"Weekly letter — Saturday, {day_text(day)}, {day.year}"

    @property
    def text(self) -> str:
        return _span_text(self.first, self.last)


def _span_text(first: dt.date, last: dt.date) -> str:
    if first.year != last.year:
        return f"{day_text(first)}, {first.year} – {day_text(last)}, {last.year}"
    return f"{day_text(first)} – {last.day if first.month == last.month else day_text(last)}, {last.year}"


@dataclass(frozen=True)
class OwnDates:
    """A period of the owner's own dates, both days included, read where a `Week` is read. Its news runs from the first
    day 00:00 UTC to the last day 24:00 UTC, its prices from the last close on or before the day before the first day."""

    first: dt.date
    last: dt.date

    def __post_init__(self) -> None:
        least, most = OWN_DAYS
        if not least <= (self.last - self.first).days + 1 <= most:
            raise ValueError(f"{self.first} to {self.last} is not a period of {least} to {most} days")

    @property
    def day_before(self) -> dt.date:
        return self.first - dt.timedelta(days=1)

    @property
    def start(self) -> dt.datetime:
        return dt.datetime.combine(self.first, dt.time(), dt.UTC)

    @property
    def end(self) -> dt.datetime:
        """The first moment after the period."""
        return dt.datetime.combine(self.last + dt.timedelta(days=1), dt.time(), dt.UTC)

    @property
    def title(self) -> str:
        return f"Letter — {self.text}"

    @property
    def text(self) -> str:
        return _span_text(self.first, self.last)


def last_finished_week(now: dt.datetime) -> Week:
    """The newest week whose Friday is over (UTC): its closes are stored from 22:30 UTC that evening. Whether they are is
    asked of the stored prices (closes_are_stored)."""
    day = now.astimezone(dt.UTC).date() - dt.timedelta(days=1)
    return Week(day - dt.timedelta(days=(day.weekday() - 4) % 7))


# ---------------------------------------------------------------- computation

@dataclass(frozen=True)
class Registered:
    name: str
    source: str
    link: str


@dataclass(frozen=True)
class Inputs:
    week: Week | OwnDates
    registry: dict[str, Registered]
    history: dict[str, list[Point]]
    released: dict[str, dt.date]  # macro series whose newest figure was stored during the week → the day


def _point(kind: str, point: Point) -> dict[str, str]:
    day, value = point
    level = f"{round(value):d} bp" if kind == "spread" else fmt_level(kind, value)
    return {"date": day.isoformat(), "date_text": day_text(day), "level_text": level}


def _move(kind: str, now: float, then: float) -> dict[str, str]:
    text = fmt_move(kind, now, then)[1]
    return {"text": text, "abs_text": text.lstrip("+-")}  # abs_text: for "fell 2.93%", the sign is in the verb


def _since_text(word: str, extreme: Point, earlier: list[Point], first_day: dt.date) -> str | None:
    """ "lowest close since October 1, 2026": the last earlier day that closed as low (or as high) as the week did."""
    if not earlier:
        return None
    value = extreme[1]
    reached = [d for d, v in earlier if (v <= value if word == "lowest" else v >= value)]
    day = max(reached, default=earlier[0][0])
    if (first_day - day).days < SINCE_MIN_DAYS:
        return None
    return f"{word} close since {'' if reached else 'at least '}{day_text(day)}, {day.year}"


def _fund_range(points: list[Point], base_day: dt.date) -> dict[str, Any]:
    week, earlier = [p for p in points if p[0] > base_day], [p for p in points if p[0] <= base_day]
    low, high = min(week, key=lambda p: p[1]), max(week, key=lambda p: p[1])
    out: dict[str, Any] = {"low": _point("pct", low), "high": _point("pct", high),
                           "from_low": _move("pct", points[-1][1], low[1])}
    for word, extreme in (("lowest", low), ("highest", high)):
        if text := _since_text(word, extreme, earlier, week[0][0]):
            out[f"{word}_since_text"] = text
    return out


def _last_trading_day(history: dict[str, list[Point]], after: dt.date | None, until: dt.date) -> dt.date | None:
    """The newest day on which any of the funds closed, after one date and up to another."""
    return max((d for sid in FUNDS for d, _ in history.get(sid, []) if d <= until and (after is None or d > after)),
               default=None)


def closes_are_stored(inp: Inputs) -> bool:
    """REQ-2003: a week is finished once its Friday's closes are stored — on a holiday Friday, the Thursday's. False when
    the week has closes of the funds and none is of that day; a week with no close at all is a thin one (REQ-2008).
    The owner's own dates end on any day up to the last one whose closes are stored, a closed one too."""
    week = inp.week
    if isinstance(week, OwnDates):
        stored = _last_trading_day(inp.history, None, dt.date.max)
        return stored is not None and stored >= week.last
    newest = _last_trading_day(inp.history, week.day_before, week.friday)
    last_open = week.friday - dt.timedelta(days=1 if week.friday in CLOSED_FRIDAYS else 0)
    return newest is None or newest >= last_open


def build(inp: Inputs, *, whole_section_or_none: bool = True) -> dict[str, Any]:
    """The facts, as stored with the issue. A series is given only with a value for the last trading day at both ends
    of the week; any other is named in `not_in_this_issue`. For a letter the section is left out as a whole when no
    fund has both closes; a facts-only record (PLAN-0011 T16) asks with `whole_section_or_none=False` and keeps every
    series with a value and the name of every series without one."""
    week = inp.week
    own = isinstance(week, OwnDates)
    history = {sid: [p for p in sorted(points) if p[0] <= week.last] for sid, points in inp.history.items()}
    history[SPREAD_ID] = spread_points(history)
    names = {**{sid: r.name for sid, r in inp.registry.items()}, **NAMES}
    last_day = _last_trading_day(history, week.day_before, week.last)
    day_before = _last_trading_day(history, None, week.day_before)
    series: list[dict[str, Any]] = []
    missing: list[str] = []
    for sid in (*FUNDS, *RATES, SPREAD_ID):
        kind = "spread" if sid == SPREAD_ID else SERIES[sid]
        points = history.get(sid, [])
        now, before = (points[-1] if points else None), on_or_before(points, week.day_before)
        name = names.get(sid, sid)
        if last_day is None or now is None or now[0] < last_day:
            missing.append((OWN_NO_VALUE if own else NO_VALUE).format(name=name))
        elif day_before is None or before is None or before[0] < day_before:
            missing.append((OWN_NO_VALUE_BEFORE if own else NO_VALUE_BEFORE).format(name=name))
        else:
            series.append({"id": sid, "name": name, **_point(kind, now), "before": _point(kind, before),
                           "move" if own else "week": _move(kind, now[1], before[1]),
                           **(_fund_range(points, before[0]) if sid in FUNDS else {})})
    if whole_section_or_none and not any(s["id"] in FUNDS for s in series):
        series, missing = [], []  # the section is left out as a whole, with NO_FUNDS as its one line
    # a record over the owner's own dates holds no key "week": that word is what tells the two apart (is_own_dates)
    named = ({"from": week.first.isoformat(), "to": week.last.isoformat(), "period_text": week.text}
             if isinstance(week, OwnDates) else {"week": week.friday.isoformat(), "week_text": week.text})
    return {**named, "series": series,
            "releases": _releases(inp, names), "not_in_this_issue": missing}


def is_own_dates(facts: Mapping[str, Any]) -> bool:
    return "week" not in facts


def _cite(sid: str) -> str:
    return item_id("f", sid)


def _releases(inp: Inputs, names: dict[str, str]) -> list[dict[str, Any]]:
    out = []
    for sid, kind in MACRO.items():
        day = inp.released.get(sid)
        points = sorted(inp.history.get(sid, []))
        fact = release_facts(sid, kind, points, names.get(sid, sid)) if day else None
        if day is None or fact is None:
            continue
        if sid == "DFF":  # a daily rate: only a real move over the week is a release; FRED posts it a day late
            before = on_or_before(points, inp.week.day_before - dt.timedelta(days=1))
            change = round((points[-1][1] - before[1]) * 100) if before else 0
            if before is None or abs(change) < FED_FUNDS_MIN_BP:
                continue
            fact.update(change_text=signed(change, 0, " bp"), previous_text=fmt_level("rate", before[1]))
        out.append({**fact, "cite": _cite(sid), "source": inp.registry[sid].source, "date": day.isoformat(),
                    "date_text": day_text(day)})
    return out


def release_links(inp: Inputs) -> dict[str, str]:
    """The id a cause cites → the series' page; kept from the writer, for the source line put in by code."""
    return {_cite(sid): inp.registry[sid].link for sid in inp.released}


# ---------------------------------------------------------------- too little material (REQ-2008)

def left_out(facts: dict[str, Any], posts_read: int) -> list[str]:
    """One fixed line for each section the letter is written without."""
    no_funds, no_posts = (OWN_NO_FUNDS, OWN_NO_POSTS) if is_own_dates(facts) else (NO_FUNDS, NO_POSTS)
    return [*([] if facts["series"] else [no_funds]), *([] if posts_read else [no_posts])]


def has_material(facts: dict[str, Any], posts_read: int) -> bool:
    return bool(facts["series"]) or posts_read > 0


# ---------------------------------------------------------------- database (read only, fixed public list)

SQL_REGISTRY = ("select s.id, s.short_title, o.name, s.source_url from core.series s"
                " join core.sources o on o.id = s.source_id where s.id = any(%s) and not s.owner_only")
# The monthly figures as they were known when the week ended, so that a letter for a past week holds no later one
SQL_MACRO = ("select distinct on (series_id, observation_date) series_id, observation_date, value"
             " from markets.observations where series_id = any(%s) and observation_date >= %s and as_of < %s"
             " order by series_id, observation_date, as_of desc")
# A figure is released when it is first stored; the week is asked of that day, or a restatement would count as a release
SQL_RELEASED = ("select series_id, observation_date, min(as_of) from markets.observations"
                " where series_id = any(%s) group by series_id, observation_date"
                " having min(as_of) >= %s and min(as_of) < %s")


def read_inputs(conn: Any, week: Week | OwnDates) -> Inputs:
    registry = {sid: Registered(name, source, link)
                for sid, name, source, link in conn.execute(SQL_REGISTRY, (READ_SERIES,)).fetchall()}
    since = week.last - dt.timedelta(days=HISTORY_DAYS)
    macro = [s for s in MACRO if s in registry]
    history: dict[str, list[Point]] = {}
    for rows in (conn.execute(SQL_HISTORY, ([s for s in (*FUNDS, *RATES) if s in registry], since)).fetchall(),
                 conn.execute(SQL_MACRO, (macro, since, week.end)).fetchall()):
        for sid, day, value in rows:
            history.setdefault(sid, []).append((day, float(value)))
    newest = {sid: max(points)[0] for sid, points in history.items()}
    released = {sid: as_of.astimezone(dt.UTC).date()
                for sid, day, as_of in conn.execute(SQL_RELEASED, (macro, week.start, week.end)).fetchall()
                if newest.get(sid) == day}  # a revision of an older month is not the week's figure
    return Inputs(week, registry, history, released)
