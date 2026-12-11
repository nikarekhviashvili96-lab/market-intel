"""SPEC-0008 AC-801: the digest's facts — moves and their texts, a notable move, releases since the last digest, the
20 newest headlines — and that the builder never reads or names a portfolio, a watchlist or an owner-only ticker.
No database: a stand-in connection answers the builder's own queries."""

from __future__ import annotations

import datetime as dt
import json
import math
import re

from ingest import digest_facts as F

TODAY = dt.date(2026, 12, 10)
NOW = dt.datetime(2026, 12, 11, 3, 0, tzinfo=dt.timezone.utc)


def weekdays(n: int, end: dt.date = TODAY) -> list[dt.date]:
    out, d = [], end
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d)
        d -= dt.timedelta(days=1)
    return out[::-1]


def wiggle(n: int, start: float, step: float, last: float | None = None) -> list[F.Point]:
    days = weekdays(n)
    pts = [(d, start + step * math.sin(i)) for i, d in enumerate(days)]
    if last is not None:
        pts[-1] = (days[-1], last)
    return pts


def inputs(**over: object) -> F.Inputs:
    history = {
        "SPY": wiggle(300, 600, 1.0, last=620.0),  # a jump far beyond its usual ±1 → notable
        "DGS10": wiggle(300, 4.2, 0.01, last=4.31),
        "DGS2": wiggle(300, 3.6, 0.01, last=3.59),
        "VIXCLS": wiggle(300, 16, 0.3),
        "NBGGELUSD": wiggle(300, 2.70, 0.002),
        "UNRATE": [(dt.date(2026, m, 1), v) for m, v in ((9, 4.3), (10, 4.4), (11, 4.5))],
        "PAYEMS": [(dt.date(2026, m, 1), v) for m, v in ((9, 159_000), (10, 159_100), (11, 159_219))],
        "CPIAUCSL": [(dt.date(2025, 11, 1), 320.0), (dt.date(2026, 10, 1), 328.0), (dt.date(2026, 11, 1), 329.6)],
    }
    base = dict(
        today=TODAY,
        since=NOW - dt.timedelta(days=1),
        names={"SPY": "S&P 500 (SPY)", "DGS10": "US 10-Year Treasury Yield", "UNRATE": "US Unemployment Rate"},
        history=history,
        released={"UNRATE", "PAYEMS", "CPIAUCSL"},
        news=[{"link": f"https://n.test/{i}", "title": f"Headline {i}", "publisher": "Wire", "category": "general"}
              for i in range(30)],
        radar=[{"link": "https://bis.test/1", "title": "BIS speech", "publisher": "BIS", "category": "speech"}],
    )
    base.update(over)
    return F.Inputs(**base)  # type: ignore[arg-type]


def by_id(facts: dict, sid: str) -> dict:
    return next(s for s in facts["series"] if s["id"] == sid)


def test_moves_are_computed_and_written_per_kind() -> None:
    facts = F.build(inputs())
    spy = by_id(facts, "SPY")
    spy_prev = inputs().history["SPY"][-2][1]
    assert spy["level_text"] == "620.00"
    assert spy["moves"]["1D"]["text"] == F.signed((620 / spy_prev - 1) * 100, 2, "%")
    assert set(spy["moves"]) == {"1D", "1W", "1M", "YTD"}
    year_end = F.on_or_before(sorted(inputs().history["SPY"]), dt.date(2025, 12, 31))
    assert spy["moves"]["YTD"]["from"] == year_end[0].isoformat()
    ten = by_id(facts, "DGS10")
    assert ten["level_text"] == "4.31%"
    assert re.fullmatch(r"[+-]?\d+ bp", ten["moves"]["1D"]["text"])
    spread = by_id(facts, "2s10s")
    assert spread["level_text"] == "72 bp"  # (4.31 − 3.59) × 100
    assert by_id(facts, "NBGGELUSD")["level_text"].count(".") == 1
    assert len(by_id(facts, "NBGGELUSD")["level_text"].split(".")[1]) == 4


def test_formatting() -> None:
    assert F.signed(1.234, 2, "%") == "+1.23%"
    assert F.signed(-23, 0, " bp") == "-23 bp"
    assert F.signed(0.001, 2, "%") == "0.00%"  # rounds to zero: no sign
    assert F.fmt_move("rate", 4.31, 4.08) == (23, "+23 bp")


def test_a_jump_beyond_two_sigma_is_notable_and_a_normal_day_is_not() -> None:
    facts = F.build(inputs())
    assert by_id(facts, "SPY")["notable"] is True
    assert "z_1d" not in by_id(facts, "SPY") and "z_text" not in by_id(facts, "SPY")  # the statistic is never written
    assert facts["notable"][0]["abs_text"] == by_id(facts, "SPY")["moves"]["1D"]["text"].lstrip("+-")
    assert by_id(facts, "VIXCLS")["notable"] is False
    assert [n["id"] for n in facts["notable"]][0] == "SPY"


def test_unsigned_texts_breadth_vix_band_close_date_and_macro_tiles() -> None:
    facts = F.build(inputs())
    ten = by_id(facts, "DGS10")["moves"]["1D"]
    assert ten["abs_text"] == ten["text"].lstrip("+-") and not ten["abs_text"].startswith(("+", "-"))
    b = facts["breadth"]
    assert b["total"] == b["up"] + b["down"] + b["flat"] == 5  # SPY, DGS10, DGS2, VIXCLS, 2s10s; the lari is no tile
    assert b["text"] == f"{b['up']} of 5 up"
    assert facts["vix"]["band"] == F.vix_band(by_id(facts, "VIXCLS")["level"])
    assert [F.vix_band(x) for x in (14.99, 15, 19.99, 20, 30, 30.01)] == ["calm", "normal", "normal", "elevated", "elevated", "stress"]
    assert facts["close_date"] == "2026-12-10" and facts["close_text"] == "Dec 10"
    assert [(m["id"], m["new"]) for m in facts["macro"]] == [("CPIAUCSL", True), ("PAYEMS", True), ("UNRATE", True)]
    assert [m["new"] for m in F.build(inputs(released=set()))["macro"]] == [False, False, False]


def test_one_year_range_and_percentile() -> None:
    assert F.percentile_rank([1, 2, 3, 4], 4) == 100
    assert F.percentile_rank([1, 2, 3, 4], 2) == 50
    assert [F.ordinal(n) for n in (1, 2, 3, 4, 11, 12, 13, 21, 85, 100)] == [
        "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "85th", "100th"]
    spy = by_id(F.build(inputs()), "SPY")["range_1y"]
    assert spy["percentile"] == 100 and spy["percentile_text"] == "100th percentile"  # 620 is the year's high
    assert spy["high_text"] == "620.00"
    assert by_id(F.build(inputs()), "2s10s")["range_1y"]["high_text"].endswith(" bp")


def test_previous_digest_is_the_last_of_an_earlier_data_date() -> None:
    same_day = {"close_date": "2026-12-10", "sentiment": {"net": 40}, "vix": {"band": "calm"}, "breadth": {"text": "9 of 13 up"}}
    earlier = {"close_date": "2026-12-09", "sentiment": {"net": -15}, "vix": {"band": "normal", "level_text": "17.85"},
               "breadth": {"text": "4 of 13 up"}}
    prev = F.build(inputs(previous=[same_day, earlier]))["previous"]
    assert prev == {"close_date": "2026-12-09", "close_text": "Dec 9", "net": -15, "net_text": "-15", "vix_band": "normal",
                    "vix_level_text": "17.85", "breadth_text": "4 of 13 up"}
    assert F.build(inputs(previous=[same_day]))["previous"] is None
    assert F.build(inputs())["previous"] is None


def test_news_cutoff_is_the_newest_headline_time() -> None:
    news = [{"link": f"https://n.test/{i}", "title": "t", "publisher": "W", "category": "g",
             "published_at": f"2026-12-11T1{i}:00:00+00:00"} for i in range(3)]
    assert F.build(inputs(news=news))["news_to"] == "2026-12-11T12:00:00+00:00"


def test_releases_since_the_last_digest() -> None:
    facts = F.build(inputs())
    rel = {r["id"]: r for r in facts["releases"]}
    assert set(rel) == {"UNRATE", "PAYEMS", "CPIAUCSL"}
    assert rel["UNRATE"]["value_text"] == "4.50%" and rel["UNRATE"]["change_text"] == "+10 bp"
    assert rel["PAYEMS"]["value_text"] == "+119k"
    assert rel["CPIAUCSL"]["value_text"] == "3.0% YoY"  # 329.6 / 320 − 1
    assert F.build(inputs(released=set()))["releases"] == []


def test_fed_funds_counts_only_a_real_move() -> None:
    flat = {"DFF": wiggle(60, 3.88, 0.0)}
    assert F.build(inputs(history=flat, released={"DFF"}))["releases"] == []
    cut = {"DFF": wiggle(60, 3.88, 0.0, last=3.63)}
    [r] = F.build(inputs(history=cut, released={"DFF"}))["releases"]
    assert r["change_text"] == "-25 bp"


def test_twenty_newest_headlines_with_stable_ids() -> None:
    inp = inputs()
    facts = F.build(inp)
    assert len(facts["headlines"]) == 20
    assert facts["headlines"][0]["title"] == "Headline 0"
    assert set(facts["headlines"][0]) == {"id", "title", "source", "category"}
    links = F.links_by_id(inp.news)
    assert links[facts["headlines"][0]["id"]] == "https://n.test/0"
    assert F.build(inp)["headlines"] == facts["headlines"]
    assert facts["radar"][0]["title"] == "BIS speech"


class StandIn:
    """Answers the builder's queries from a tiny in-memory database that also holds private data."""

    def __init__(self) -> None:
        self.sql: list[str] = []
        self.params: list[tuple] = []

    def execute(self, sql: str, params: tuple = ()):
        self.sql.append(sql)
        self.params.append(params)
        rows: list[tuple] = []
        if sql == F.SQL_LAST_DIGEST:
            rows = [(None,)]
        elif sql == F.SQL_NAMES:
            # PRIVATE1 is an owner-only ticker: the real query filters `not owner_only`, so it never comes back
            rows = [(i, i) for i in params[0]]
        elif sql == F.SQL_HISTORY:
            rows = [(sid, d, v) for sid in params[0] for d, v in wiggle(30, 10, 0.1)]
        elif sql == F.SQL_NEWS:
            rows = [("https://n.test/1", "Fed holds", "Wire", "general", NOW)]
        return Rows(rows)


class Rows:
    def __init__(self, rows: list[tuple]) -> None:
        self.rows = rows

    def fetchone(self) -> tuple:
        return self.rows[0]

    def fetchall(self) -> list[tuple]:
        return self.rows


def test_no_portfolio_watchlist_or_private_ticker_is_read_or_named() -> None:
    for sql in F.ALL_SQL:
        assert not re.search(r"portfolio|watchlist|lots|tracked_symbols|asset_classes|targets|quotes", sql, re.I), sql
    assert "not owner_only" in F.SQL_NAMES
    conn = StandIn()
    facts = F.build(F.read_inputs(conn, NOW))
    asked = {sid for p in conn.params for arg in p if isinstance(arg, list) for sid in arg}
    cot_codes = {c.code for c in F.cot.CONTRACTS.values()}
    assert asked <= set(F.SERIES) | set(F.MACRO) | cot_codes  # only the fixed public lists are ever asked for
    text = json.dumps(facts)
    for private in ("PRIVATE1", "portfolio", "watchlist", "lots"):
        assert private not in text
    assert {s["id"] for s in facts["series"]} <= set(F.SERIES) | {F.SPREAD_ID}



# ---- SPEC-0009 REQ-902: speculators' positioning from the CFTC reports — engine numbers only

def test_positioning_net_percentile_and_weekly_change() -> None:
    c = F.cot.CONTRACTS["SPX"]
    start = dt.date(2023, 12, 5)
    reports = [(start + dt.timedelta(weeks=i), 100_000 + i * 1_000, 150_000) for i in range(160)]
    p = F.positioning(reports, c)
    last = reports[-1]
    assert p["net"] == last[1] - last[2] == 109_000 and p["side"] == "long"
    assert p["net_text"] == "109,000 contracts" and p["change_text"] == "+1,000"
    assert p["weeks"] == 156 and p["percentile"] == 100 and p["percentile_text"] == "100th percentile"
    assert p["group"] == "leveraged funds" and p["report_date"] == last[0].isoformat()
    short = F.positioning([(start, 10, 50), (start + dt.timedelta(weeks=1), 10, 40)], F.cot.CONTRACTS["GOLD"])
    assert short["side"] == "short" and short["net_text"] == "30 contracts" and short["change_text"] == "+10"
    assert short["group"] == "non-commercial"
    assert F.positioning([(start, 1, 2)], c) is None  # one report has no change


def test_positioning_reaches_the_facts_and_their_numbers_are_allowed() -> None:
    from ingest import digest_guard as G
    day = dt.date(2026, 12, 1)
    inp = F.Inputs(NOW.date(), NOW, {}, {}, set(), [], [], [],
                   {"088691": [(day - dt.timedelta(weeks=1), 200_000, 60_000), (day, 205_002, 53_764)]})
    facts = F.build(inp)
    gold = facts["positioning"]["GOLD"]
    assert gold["net_text"] == "151,238 contracts" and gold["change_text"] == "+11,238"
    assert "SPX" not in facts["positioning"]
    assert G.number_ok(G.tokens("151,238 contracts")[0], G.allowed(facts))
