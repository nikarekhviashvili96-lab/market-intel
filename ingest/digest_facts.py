"""SPEC-0008 REQ-801: the facts the AI Digest may use, built from the database after the daily ingest.

Every number the digest can mention is computed and formatted here (the engine computes; Claude only writes words).
The builder reads a fixed list of public series and `markets.feed_items` — never a portfolio, a watchlist or an
owner-only ticker (`SERIES` below is the whole list; `read_inputs` asks for nothing else).

    python -m ingest.digest_facts facts.json links.json   # INGEST_DATABASE_URL from the environment; counts only

`facts.json` is all Claude reads; `links.json` (headline id → stored link) stays with the guard.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import math
import os
import statistics
import sys
from dataclasses import dataclass, field
from typing import Any

from ingest import cot
from ingest.ai_news import is_ai_headline

# The Overview's series (web/lib/overview.ts) plus the lari: id → how its level and moves are written.
#   pct  — a price: level "123.45", moves in % ("+1.23%")
#   rate — a yield or policy rate in %: level "4.31%", moves in basis points ("+23 bp")
#   pts  — an index level (VIX): level "17.85", moves in points ("+1.20")
#   fx   — an exchange rate: level "2.6912", moves in %
SERIES: dict[str, str] = {
    "SPY": "pct", "QQQ": "pct", "IWM": "pct", "GLD": "pct", "TLT": "pct", "BNO": "pct",
    "VIXCLS": "pts",
    "DFF": "rate", "DGS3MO": "rate", "DGS2": "rate", "DGS10": "rate", "DGS30": "rate",
    "NBGGELUSD": "fx", "NBGGELEUR": "fx",
}
SPREAD_ID = "2s10s"  # DGS10 − DGS2, in bp, derived here
CURVE_PAIR = ("DGS2", "DGS10")  # the spread's two legs: always read on one common date
# Series the evening run expects to hold the market day's own value: the ETF closes and the Treasury yields. One that
# ends on an earlier date than the newest of them is stale (see `series_facts`). VIX, the effective Fed funds rate and
# the lari are published on their own calendars (FRED posts the effective rate a business day late), so they are not
# judged against that day.
SAME_DAY = ("SPY", "QQQ", "IWM", "GLD", "TLT", "BNO", "DGS3MO", "DGS2", "DGS10", "DGS30")
# Macro releases: id → how the release is written
#   yoy    — an index (CPI): year-on-year % from the value 12 months earlier
#   change — a level (payrolls, thousands): the change on the month before, "+119k"
#   level  — a rate in % (unemployment, policy rates, Geostat's CPI YoY): the value and its change in bp
MACRO: dict[str, str] = {
    "CPIAUCSL": "yoy", "PAYEMS": "change", "UNRATE": "level", "DFF": "level",
    "NBGPOLICYRATE": "level", "GEOSTATCPIYOY": "level",
}
NAMES: dict[str, str] = {SPREAD_ID: "US 2s10s Spread (10Y − 2Y)"}
# The Overview's daily tiles (web/lib/overview.ts TILE_GROUPS "Markets" and "Rates"): breadth counts how many rose today
BREADTH = ["SPY", "QQQ", "IWM", "GLD", "TLT", "BNO", "VIXCLS", "DFF", "DGS3MO", "DGS2", "DGS10", "DGS30", SPREAD_ID]
# The macro tiles of the digest card: the latest figure of each, released since the last digest or not
MACRO_TILES = ["CPIAUCSL", "PAYEMS", "UNRATE", "GEOSTATCPIYOY"]
# VIX bands — the project's own convention, labelled as such on the card (web/app/components/DigestCard.tsx draws the
# same edges): calm < 15, normal 15–20, elevated 20–30, stress > 30
HEADLINES = 20
AI_HEADLINES = 15  # SPEC-0013 REQ-1311: News → AI's newest headlines, scored in the same call; not in the market panel
AI_LOOKBACK_DAYS = 3
RADAR = 20
Z_NOTABLE = 2.0
FED_FUNDS_MIN_BP = 5  # the effective rate drifts by a basis point; a release is a move of 5 bp or more
FIRST_LOOKBACK_DAYS = 7  # with no digest before, "since the last digest" means the last week

Point = tuple[dt.date, float]


# ---------------------------------------------------------------- formatting (the guard reads the same texts)

def signed(v: float, digits: int, unit: str = "") -> str:
    t = f"{abs(v):,.{digits}f}"
    if float(t.replace(",", "")) == 0:
        return f"{t}{unit}"
    return f"{'+' if v > 0 else '-'}{t}{unit}"


def fmt_level(kind: str, v: float) -> str:
    if kind == "rate":
        return f"{v:.2f}%"
    if kind == "fx":
        return f"{v:.4f}"
    return f"{v:,.2f}"


def fmt_move(kind: str, now: float, then: float) -> tuple[float, str]:
    """(value, text): % for prices and FX, bp for rates and the spread, points for VIX."""
    if kind in ("rate", "spread"):
        bp = round((now - then) * (1 if kind == "spread" else 100))
        return bp, signed(bp, 0, " bp")
    if kind == "pts":
        return now - then, signed(now - then, 2)
    pct = (now / then - 1) * 100 if then else math.nan
    return pct, signed(pct, 2, "%")


# ---------------------------------------------------------------- computation

def on_or_before(points: list[Point], day: dt.date) -> Point | None:
    best = None
    for p in points:
        if p[0] <= day:
            best = p
        else:
            break
    return best


def ordinal(n: int) -> str:
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def percentile_rank(values: list[float], last: float) -> int:
    """Where `last` sits among the year's levels: the share of them at or below it, 0–100."""
    return round(100 * sum(v <= last for v in values) / len(values)) if values else 0


def daily_changes(kind: str, points: list[Point]) -> list[float]:
    return [fmt_move(kind, b[1], a[1])[0] for a, b in zip(points, points[1:])]


def market_day(history: dict[str, list[Point]]) -> dt.date | None:
    """The newest date any of the `SAME_DAY` series has a value for: the day the digest describes as "today"."""
    return max((max(d for d, _ in history[sid]) for sid in SAME_DAY if history.get(sid)), default=None)


def on_common_date(history: dict[str, list[Point]]) -> dict[str, list[Point]]:
    """The 2Y and the 10Y cut at the latest date on which both have a value, so the two yields and the spread derived
    from them are always one day's figures — never a new 2Y beside an old 10Y."""
    two, ten = (history.get(sid) or [] for sid in CURVE_PAIR)
    shared = {d for d, _ in two} & {d for d, _ in ten}
    if not shared:
        return history
    day = max(shared)
    return {**history, **{sid: [p for p in history[sid] if p[0] <= day] for sid in CURVE_PAIR}}


Shown = tuple[str, str | None, str | None]  # a tile of the previous digest: level text, 1D change text, `as_of`


def shown_before(engines: Any, close: dt.date | None) -> dict[str, Shown]:
    """Series id → what the last digest of an earlier data date wrote on its tile (`engine.sections`,
    ingest/digest_panel.py). Empty when there is no such digest."""
    engine = earlier_engine(engines, close) or {}
    sections = engine.get("sections")
    out: dict[str, Shown] = {}
    for tiles in (sections.values() if isinstance(sections, dict) else []):
        for t in (tiles if isinstance(tiles, list) else []):
            if isinstance(t, dict) and isinstance(t.get("value"), str):
                out[str(t.get("id"))] = (t["value"], t.get("change"), t.get("as_of"))
    return out


def appeared(shown: Shown | None, level_text: str, change_text: str, date_text: str) -> bool:
    """The previous digest already wrote this very observation: the same level with the same 1D change, or — when it
    was already dated there, so its tile had no change — the same level with the same date."""
    if shown is None or shown[0] != level_text:
        return False
    return shown[1] == change_text if shown[1] is not None else shown[2] == date_text


def series_facts(sid: str, kind: str, points: list[Point], name: str, day: dt.date | None = None,
                 shown: Shown | None = None) -> dict[str, Any] | None:
    """Level, 1D / 1W / 1M moves, and `notable` when the latest daily change lies more than two standard deviations from
    the year's daily changes before it. The z-score itself stays here: the digest flags an unusual move in its layout and
    never writes the statistic (the guard rejects the word).

    The one stale rule. A series is `stale` when its latest date is before `day` (the market day, given for the series
    that should have that day's value), or when its level and 1D change are exactly what the previous digest already
    wrote (`shown`, given for the series whose own calendar makes their date no evidence). A stale series carries its
    date (`date_text`, `dated_text`) and no moves at all, so nothing can present an earlier day's change as today's."""
    points = sorted(points)
    if len(points) < 2:
        return None
    last_date, last = points[-1]
    level_text = f"{round(last):d} bp" if kind == "spread" else fmt_level(kind, last)
    date_text = f"{last_date:%b} {last_date.day}"
    stale = (day is not None and last_date < day) or appeared(
        shown, level_text, fmt_move(kind, last, points[-2][1])[1], date_text)
    moves: dict[str, dict[str, Any]] = {}
    year_end = on_or_before(points, dt.date(last_date.year - 1, 12, 31))
    for label, ref in (("1D", points[-2]), ("1W", on_or_before(points, last_date - dt.timedelta(days=7))),
                       ("1M", on_or_before(points, last_date - dt.timedelta(days=30))), ("YTD", year_end)):
        if ref is None or stale:
            continue
        value, text = fmt_move(kind, last, ref[1])
        # abs_text: the same move without its sign, for "fell 2.93%" (the sign is in the verb, never twice)
        moves[label] = {"from": ref[0].isoformat(), "value": round(value, 6), "text": text, "abs_text": text.lstrip("+-")}
    year = [p for p in points if p[0] > last_date - dt.timedelta(days=365)]
    levels = [v for _, v in year]
    rank = percentile_rank(levels, last)
    fmt = (lambda v: f"{round(v):d} bp") if kind == "spread" else (lambda v: fmt_level(kind, v))
    history = daily_changes(kind, year[:-1])  # the year's daily changes before the latest one
    z = None
    if len(history) >= 20 and "1D" in moves:
        sd = statistics.pstdev(history)
        if sd > 0:
            z = (moves["1D"]["value"] - statistics.fmean(history)) / sd
    return {
        "id": sid,
        "name": name,
        "date": last_date.isoformat(),
        "stale": stale,
        **({"date_text": date_text, "dated_text": f"{level_text} (as of {date_text})"} if stale else {}),
        "level": round(last, 6),
        "level_text": level_text,
        "moves": moves,
        "notable": z is not None and abs(z) > Z_NOTABLE,
        # where the level sits in its own past year (REQ-808 context): engine numbers the writer may quote
        "range_1y": {
            "low_text": fmt(min(levels)), "high_text": fmt(max(levels)),
            "percentile": rank, "percentile_text": f"{ordinal(rank)} percentile",
        },
    }


def spread_points(history: dict[str, list[Point]]) -> list[Point]:
    two = dict(history.get("DGS2", []))
    return [(d, (v - two[d]) * 100) for d, v in sorted(history.get("DGS10", [])) if d in two]


def release_facts(sid: str, kind: str, points: list[Point], name: str) -> dict[str, Any] | None:
    points = sorted(points)
    if len(points) < 2:
        return None
    (prev_date, prev), (date, value) = points[-2], points[-1]
    out: dict[str, Any] = {"id": sid, "name": name, "period": date.isoformat()}
    if kind == "yoy":
        ago = on_or_before(points, date.replace(year=date.year - 1))
        if ago is None or ago[0] < date.replace(year=date.year - 1) - dt.timedelta(days=20):
            return None
        out["value_text"] = f"{(value / ago[1] - 1) * 100:.1f}% YoY"
        prev_ago = on_or_before(points, prev_date.replace(year=prev_date.year - 1))
        if prev_ago:
            out["previous_text"] = f"{(prev / prev_ago[1] - 1) * 100:.1f}% YoY"
    elif kind == "change":
        out["value_text"] = signed(value - prev, 0, "k")
        if len(points) >= 3:
            out["previous_text"] = signed(prev - points[-3][1], 0, "k")
    else:
        out["value_text"] = f"{value:.2f}%"
        out["previous_text"] = f"{prev:.2f}%"
        out["change_text"] = signed(round((value - prev) * 100), 0, " bp")
    return out


def vix_band(level: float) -> str:
    if level < 15:
        return "calm"
    if level < 20:
        return "normal"
    return "elevated" if level <= 30 else "stress"


def breadth(series: list[dict[str, Any]]) -> dict[str, Any]:
    """How many of the Overview's daily tiles rose on the day (a flat one counts in the total only)."""
    days = [s["moves"]["1D"]["value"] for s in series if s["id"] in BREADTH and "1D" in s["moves"]]
    up, down = sum(v > 0 for v in days), sum(v < 0 for v in days)
    return {"up": up, "down": down, "flat": len(days) - up - down, "total": len(days), "text": f"{up} of {len(days)} up"}


def close_date(series: list[dict[str, Any]]) -> dt.date | None:
    """The data date: the newest ETF close (the market day the digest is about)."""
    days = [dt.date.fromisoformat(s["date"]) for s in series if SERIES.get(s["id"]) == "pct"]
    return max(days) if days else None


def earlier_engine(engines: Any, close: dt.date | None) -> dict[str, Any] | None:
    """The stored card numbers of the last good digest of an earlier data date (a regenerated version of the same date
    is not "the last digest"); `engines` is newest first."""
    for e in engines or []:
        if not isinstance(e, dict) or not e.get("close_date"):
            continue
        if close is not None and dt.date.fromisoformat(e["close_date"]) >= close:
            continue
        return e
    return None


def previous_digest(engines: Any, close: dt.date | None) -> dict[str, Any] | None:
    """The last digest's net news sentiment, VIX band and breadth, for "what changed since the last digest"."""
    e = earlier_engine(engines, close)
    if e is None:
        return None
    d = dt.date.fromisoformat(e["close_date"])
    sent, vix, breadth = e.get("sentiment") or {}, e.get("vix") or {}, e.get("breadth") or {}
    net = sent.get("net")
    return {
        "close_date": e["close_date"],
        "close_text": f"{d:%b} {d.day}",
        "net": net,
        "net_text": None if net is None else signed(net, 0) if net else "0",
        "vix_band": vix.get("band"),
        "vix_level_text": vix.get("level_text"),
        "breadth_text": breadth.get("text"),
    }


COT_WEEKS = 156  # the percentile's window: three years of weekly reports
CROWDED_LONG, CROWDED_SHORT = 70, 30  # percentile above / below: crowded long / short; between: neutral


def crowding(pct: int) -> str:
    """SPEC-0010 REQ-1001: the positioning's direction from where the net sits in its own 3-year range, never from its sign: some groups
    are structurally net short (leveraged funds in Treasury futures, the basis trade)."""
    return "long" if pct > CROWDED_LONG else "short" if pct < CROWDED_SHORT else "neutral"


def thousands(v: int, sign: bool = False) -> str:
    return f"{v:+,}" if sign and v else f"{v:,}"


def positioning(reports: list[tuple[dt.date, int, int]], contract: "cot.Contract") -> dict[str, Any] | None:
    """Speculators' net position in one contract (long − short of leveraged funds or non-commercial traders), where it
    sits among the last three years of weekly reports, and its change from the week before (SPEC-0009 REQ-902)."""
    reports = sorted(reports)
    if len(reports) < 2:
        return None
    nets = [lo - sh for _, lo, sh in reports]
    last, prev = nets[-1], nets[-2]
    day = reports[-1][0]
    pct = percentile_rank(nets[-COT_WEEKS:], last)
    side = "long" if last > 0 else "short" if last < 0 else "flat"
    return {
        "asset": contract.asset,
        "market": contract.market,
        "group": contract.dataset.group,
        "report_date": day.isoformat(),
        "report_text": f"{day:%b} {day.day}",
        "net": last,
        "side": side,
        "net_text": f"{thousands(abs(last))} contracts",
        "percentile": pct,
        "percentile_text": f"{ordinal(pct)} percentile",
        "crowding": crowding(pct),
        "crowding_text": {"long": "crowded long", "short": "crowded short", "neutral": "neutral"}[crowding(pct)],
        "weeks": len(nets[-COT_WEEKS:]),
        "change": last - prev,
        "change_text": thousands(last - prev, sign=True) if last != prev else "0",
    }


def item_id(prefix: str, link: str) -> str:
    return prefix + hashlib.sha256(link.encode()).hexdigest()[:8]


@dataclass(frozen=True)
class Inputs:
    today: dt.date
    since: dt.datetime
    names: dict[str, str]
    history: dict[str, list[Point]]
    released: set[str]  # macro series with a row stored since the last digest
    news: list[dict[str, str]]  # newest first: link, title, publisher, category
    radar: list[dict[str, str]]  # stored since the last digest, newest first
    previous: list[dict[str, Any]] = ()  # type: ignore[assignment]  # recent good digests' `engine`, newest first
    cot: dict[str, list[tuple[dt.date, int, int]]] = field(default_factory=dict)  # contract → (Tuesday, long, short)
    ai_news: list[dict[str, str]] = field(default_factory=list)  # News → AI, newest first (SPEC-0013)


def build(inp: Inputs) -> dict[str, Any]:
    day = market_day(inp.history)  # from every series as stored, before the curve pair is cut to its common date
    history = on_common_date(inp.history)

    def facts_of(sid: str, shown: Shown | None = None) -> dict[str, Any] | None:
        return series_facts(sid, SERIES[sid], history.get(sid, []), inp.names.get(sid, sid),
                            day if sid in SAME_DAY else None, shown)

    # the series judged by their date first: the data date comes from them, and it says which digest was "the previous"
    by_sid = {sid: facts_of(sid) for sid in SERIES if sid in SAME_DAY}
    shown = shown_before(inp.previous, close_date([f for f in by_sid.values() if f]))
    by_sid.update({sid: facts_of(sid, shown.get(sid)) for sid in SERIES if sid not in SAME_DAY})
    series = [f for sid in SERIES if (f := by_sid[sid])]
    spread = series_facts(SPREAD_ID, "spread", spread_points(history), NAMES[SPREAD_ID], day)
    if spread:
        series.append(spread)
    releases = []
    for sid, kind in MACRO.items():
        if sid not in inp.released:
            continue
        r = release_facts(sid, kind, inp.history.get(sid, []), inp.names.get(sid, sid))
        if r is None:
            continue
        if sid == "DFF":  # the daily effective rate: only a real move since the last digest counts
            # the value known at the last digest: FRED publishes the effective rate a business day late
            ref = on_or_before(sorted(inp.history[sid]), inp.since.date() - dt.timedelta(days=1))
            last = sorted(inp.history[sid])[-1][1]
            if ref is None or abs(round((last - ref[1]) * 100)) < FED_FUNDS_MIN_BP:
                continue
            r["change_text"] = signed(round((last - ref[1]) * 100), 0, " bp")
            r["previous_text"] = f"{ref[1]:.2f}%"
        releases.append(r)
    macro = []
    for sid in MACRO_TILES:
        r = release_facts(sid, MACRO[sid], inp.history.get(sid, []), inp.names.get(sid, sid))
        if r:
            macro.append({**r, "new": sid in inp.released})
    close = close_date(series)
    vix = next((s for s in series if s["id"] == "VIXCLS"), None)
    news_to = max((n["published_at"] for n in inp.news[:HEADLINES] if n.get("published_at")), default=None)
    return {
        "as_of": inp.today.isoformat(),
        "since": inp.since.isoformat(timespec="seconds"),
        "close_date": None if close is None else close.isoformat(),
        "close_text": None if close is None else f"{close:%b} {close.day}",
        "news_to": news_to,
        "previous": previous_digest(inp.previous, close),
        "series": series,
        "notable": [
            {"id": s["id"], "name": s["name"], "move_text": s["moves"]["1D"]["text"],
             "abs_text": s["moves"]["1D"]["abs_text"]}
            for s in series if s["notable"]
        ],
        "breadth": breadth(series),
        "positioning": {aid: p for aid, c in cot.CONTRACTS.items() if (p := positioning(inp.cot.get(c.code, []), c))},
        "vix": None if vix is None else {"level_text": vix["level_text"], "band": vix_band(vix["level"])},
        "releases": releases,
        "macro": macro,
        "headlines": [
            {"id": item_id("n", n["link"]), "title": n["title"], "source": n["publisher"], "category": n["category"]}
            for n in inp.news[:HEADLINES]
        ],
        "radar": [
            {"id": item_id("r", r["link"]), "title": r["title"], "source": r["publisher"], "category": r["category"]}
            for r in inp.radar[:RADAR]
        ],
        # SPEC-0013 REQ-1311: scored with the same per-asset sentiment, never cited as a cause, not in the panel's counts
        "ai_headlines": [
            {"id": item_id("a", n["link"]), "title": n["title"], "source": n["publisher"], "category": n["category"]}
            for n in ai_only(inp)
        ],
    }


def ai_only(inp: Inputs) -> list[dict[str, str]]:
    """News → AI's newest headlines that are not already among the market headlines (those are scored there)."""
    market = {n["link"] for n in inp.news[:HEADLINES]}
    return [n for n in inp.ai_news if n["link"] not in market][:AI_HEADLINES]


def links_by_id(inp_news: list[dict[str, str]], ai_news: list[dict[str, str]] = ()) -> dict[str, str]:  # type: ignore[assignment]
    """Headline id → feed_items.link, to store each judgement against its item."""
    out = {item_id("n", n["link"]): n["link"] for n in inp_news[:HEADLINES]}
    out.update({item_id("a", n["link"]): n["link"] for n in ai_news})
    return out


def facts_hash(facts: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(facts, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


# ---------------------------------------------------------------- database (read only, fixed public list)

READ_SERIES = list(dict.fromkeys([*SERIES, *MACRO]))

# "since the last digest": the last good digest of an earlier data date (a regenerated day keeps its "new" releases)
SQL_LAST_DIGEST = "select max(created_at) from markets.digests where status = 'ok' and digest_date < %s"
SQL_COT = (
    "select contract_code, report_date, long_positions, short_positions from markets.cot_positions"
    " where contract_code = any(%s) and report_date >= %s order by contract_code, report_date"
)
SQL_NAMES = "select id, short_title from core.series where id = any(%s) and not owner_only"
SQL_HISTORY = (
    "select series_id, observation_date, value from markets.observations_latest"
    " where series_id = any(%s) and observation_date >= %s order by series_id, observation_date"
)
SQL_RELEASED = "select distinct series_id from markets.observations where series_id = any(%s) and as_of > %s"
SQL_PREVIOUS = (
    "select body -> 'engine' from markets.digests where status = 'ok' and body ? 'engine'"
    " order by created_at desc limit 10"
)
SQL_NEWS = (
    # the market digest reads the global news only; Georgia's outlets (SPEC-0012) are not market news
    "select link, title, publisher, category, published_at from markets.feed_items"
    " where kind = 'news' and region = 'global' order by published_at desc limit %s"
)
SQL_RADAR = (
    "select link, title, publisher, category from markets.feed_items where kind = 'radar' and as_of > %s"
    " order by published_at desc limit %s"
)
SQL_AI_NEWS = (
    # SPEC-0013: News → AI is the AI outlets' items and the Finnhub headlines the shared keyword rule matches
    "select link, title, publisher, category, published_at, region from markets.feed_items"
    " where kind = 'news' and region in ('ai', 'global') and published_at > %s order by published_at desc limit 400"
)
ALL_SQL = (SQL_LAST_DIGEST, SQL_PREVIOUS, SQL_NAMES, SQL_HISTORY, SQL_RELEASED, SQL_NEWS, SQL_RADAR, SQL_COT,
           SQL_AI_NEWS)


def read_inputs(conn: Any, now: dt.datetime) -> Inputs:
    names = dict(conn.execute(SQL_NAMES, (READ_SERIES,)).fetchall())
    public = [s for s in READ_SERIES if s in names]  # an owner-only id is never read, even if one were listed
    history: dict[str, list[Point]] = {}
    start = now.date() - dt.timedelta(days=800)  # a year of daily changes, and CPI's year-ago value
    for sid, day, value in conn.execute(SQL_HISTORY, (public, start)).fetchall():
        history.setdefault(sid, []).append((day, float(value)))
    close = max((pts[-1][0] for sid, pts in history.items() if SERIES.get(sid) == "pct" and pts), default=now.date())
    last = conn.execute(SQL_LAST_DIGEST, (close,)).fetchone()[0]
    since = last or now - dt.timedelta(days=FIRST_LOOKBACK_DAYS)
    cot_rows: dict[str, list[tuple[dt.date, int, int]]] = {}
    codes = [c.code for c in cot.CONTRACTS.values()]
    for code, day, lo, sh in conn.execute(SQL_COT, (codes, now.date() - dt.timedelta(days=cot.HISTORY_DAYS))).fetchall():
        cot_rows.setdefault(code, []).append((day, int(lo), int(sh)))
    released = {r[0] for r in conn.execute(SQL_RELEASED, ([s for s in MACRO if s in names], since)).fetchall()}
    cols = ("link", "title", "publisher", "category")
    news = []
    for *row, published in conn.execute(SQL_NEWS, (HEADLINES,)).fetchall():
        news.append({**dict(zip(cols, row)), "published_at": published.isoformat() if published else None})
    radar = [dict(zip(cols, r)) for r in conn.execute(SQL_RADAR, (since, RADAR)).fetchall()]
    previous = [r[0] for r in conn.execute(SQL_PREVIOUS).fetchall() if isinstance(r[0], dict)]
    ai_news = [
        dict(zip(cols, row))
        for *row, _, region in conn.execute(SQL_AI_NEWS, (now - dt.timedelta(days=AI_LOOKBACK_DAYS),)).fetchall()
        if region == "ai" or is_ai_headline(row[1])
    ]
    return Inputs(now.date(), since, names, history, released, news, radar, previous, cot_rows, ai_news)


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 2:
        print("usage: python -m ingest.digest_facts <facts.json> <links.json>")
        return 2
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    if not url:
        print("INGEST_DATABASE_URL is not set")
        return 1
    import psycopg

    with psycopg.connect(url, connect_timeout=20) as conn:
        inp = read_inputs(conn, dt.datetime.now(dt.timezone.utc))
    facts = build(inp)
    with open(args[0], "w", encoding="utf-8") as f:
        json.dump(facts, f, ensure_ascii=False, indent=1)
    with open(args[1], "w", encoding="utf-8") as f:
        json.dump(links_by_id(inp.news, ai_only(inp)), f)
    # counts only: the repository's logs are public
    print(
        f"facts: {len(facts['series'])} series, {len(facts['notable'])} notable, {len(facts['releases'])} releases,"
        f" {len(facts['macro'])} macro tiles,"
        f" {len(facts['headlines'])} headlines, {len(facts['ai_headlines'])} AI headlines, {len(facts['radar'])} radar items"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
