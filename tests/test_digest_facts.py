"""SPEC-0008 AC-801: the digest's facts — moves and their texts, a notable move, releases since the last digest, the
20 newest headlines — and that the builder never reads or names a portfolio, a watchlist or an owner-only ticker.
No database: a stand-in connection answers the builder's own queries."""

from __future__ import annotations

import ast
import datetime as dt
import json
import math
import re
import sqlite3
from pathlib import Path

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


# ---- the 2026-12-16 digest (owner's report): DGS10 failed in the 22:30 UTC run, DGS2 arrived. The digest wrote the 10Y
# as "4.88%, -5 bp" (the day before's level and move) next to the new 2Y, and a 2s10s of "14 bp" from the old day.

DEC16 = dt.date(2026, 12, 16)


def flat(days: list[dt.date], level: float, tail: list[float]) -> list[F.Point]:
    """`level` on every day, except the last len(tail) days, which take `tail`."""
    values = [level] * (len(days) - len(tail)) + tail
    return list(zip(days, values))


def dec16(ten_arrived: bool = False) -> F.Inputs:
    days = weekdays(300, DEC16)
    ten = flat(days[:-1], 4.90, [4.93, 4.88])  # Dec 14: 4.93, Dec 15: 4.88 — its own move that day is -5 bp
    if ten_arrived:
        ten.append((DEC16, 4.91))
    history = {
        "SPY": flat(days, 600.0, [601.0, 603.0]),
        "DGS2": flat(days, 4.70, [4.74, 4.72]),  # Dec 15: 4.74, Dec 16: 4.72 (new)
        "DGS10": ten,
    }
    return inputs(today=DEC16, history=history)


def test_2026_12_16_a_lagging_10y_is_dated_and_has_no_move() -> None:
    facts = F.build(dec16())
    ten = by_id(facts, "DGS10")
    assert ten["date"] == "2026-12-15" and ten["level_text"] == "4.88%"
    assert ten["stale"] is True
    assert ten["date_text"] == "Dec 15" and ten["dated_text"] == "4.88% (as of Dec 15)"
    assert ten["moves"] == {}  # no 1D, and no 1W / 1M / YTD measured to a day that is not the market day
    assert ten["notable"] is False
    spy = by_id(facts, "SPY")  # a series that has the market day's value is untouched
    assert spy["date"] == "2026-12-16" and spy["stale"] is False and "1D" in spy["moves"]
    assert "date_text" not in spy and "dated_text" not in spy


def test_2026_12_16_2y_10y_and_the_spread_come_from_one_common_date() -> None:
    facts = F.build(dec16())
    two, ten, spread = (by_id(facts, i) for i in ("DGS2", "DGS10", "2s10s"))
    assert two["date"] == ten["date"] == spread["date"] == "2026-12-15"  # the latest day both yields have a value
    assert two["level_text"] == "4.74%"  # the 2Y of that day, not the new 4.72 beside an old 10Y
    assert spread["level"] == round((ten["level"] - two["level"]) * 100, 6)
    assert spread["level_text"] == "14 bp" and spread["dated_text"] == "14 bp (as of Dec 15)"
    for s in (two, ten, spread):
        assert s["stale"] is True and s["moves"] == {} and s["notable"] is False, s["id"]
    # the old day's moves are written nowhere in the facts, so the guard rejects a digest that writes one
    from ingest import digest_guard as G
    ok = G.allowed(facts)
    assert not G.number_ok(G.tokens("-5 bp")[0], ok)
    assert G.number_ok(G.tokens("as of Dec 15")[0], ok)
    assert not {n["id"] for n in facts["notable"]} & {"DGS2", "DGS10", "2s10s"}
    assert facts["breadth"]["total"] == 1  # SPY only: a dated series did not rise or fall today
    assert facts["close_date"] == "2026-12-16"


def test_2026_12_16_the_panel_tile_has_a_date_and_no_change() -> None:
    from ingest import digest_panel as P
    facts = F.build(dec16())
    tile = P.series_tile(by_id(facts, "DGS10"))
    assert tile["value"] == "4.88%" and tile["change"] is None and tile["direction"] is None
    assert tile["as_of"] == "Dec 15" and tile["context"].startswith("as of Dec 15")
    fresh = P.series_tile(by_id(facts, "SPY"))
    assert "as_of" not in fresh and fresh["change"] is not None and not fresh["context"].startswith("as of")


def test_when_both_yields_arrive_the_day_is_written_as_before() -> None:
    facts = F.build(dec16(ten_arrived=True))
    two, ten, spread = (by_id(facts, i) for i in ("DGS2", "DGS10", "2s10s"))
    assert two["date"] == ten["date"] == spread["date"] == "2026-12-16"
    assert (two["level_text"], ten["level_text"], spread["level_text"]) == ("4.72%", "4.91%", "19 bp")
    assert (two["moves"]["1D"]["text"], ten["moves"]["1D"]["text"], spread["moves"]["1D"]["text"]) == ("-2 bp", "+3 bp", "+5 bp")
    for s in (two, ten, spread):
        assert s["stale"] is False and set(s["moves"]) == {"1D", "1W", "1M", "YTD"}, s["id"]
    assert facts["breadth"]["total"] == 4


def test_a_lagging_series_outside_the_curve_pair_is_dated_too_and_the_rest_keep_their_moves() -> None:
    inp = dec16(ten_arrived=True)
    inp.history["GLD"] = flat(weekdays(300, DEC16)[:-1], 400.0, [404.0])  # no Dec 16 close stored
    inp.history["VIXCLS"] = flat(weekdays(300, DEC16)[:-1], 16.0, [17.0])  # published on its own calendar: not judged
    facts = F.build(inp)
    gld = by_id(facts, "GLD")
    assert gld["stale"] is True and gld["moves"] == {} and gld["dated_text"] == "404.00 (as of Dec 15)"
    assert by_id(facts, "VIXCLS")["stale"] is False and "1D" in by_id(facts, "VIXCLS")["moves"]
    assert by_id(facts, "DGS10")["stale"] is False


def lari_day(repeat: bool) -> tuple[F.Inputs, dict]:
    """Dec 16: the lari's newest stored rate is Dec 15's (NBG publishes on its own calendar, so its date alone says
    nothing). `repeat`: the last digest, of the Dec 15 close, already wrote that very level and change."""
    inp = dec16(ten_arrived=True)
    inp.history["NBGGELUSD"] = flat(weekdays(300, DEC16)[:-1], 2.7000, [2.7100, 2.6912])
    lari = F.series_facts("NBGGELUSD", "fx", inp.history["NBGGELUSD"], "USD/GEL")
    tile = {"id": "NBGGELUSD", "value": lari["level_text"], "change": lari["moves"]["1D"]["text"] if repeat else "+0.05%"}
    engine = {"close_date": "2026-12-15", "sections": {"rates_fx": [tile, {"id": "DGS10", "value": "4.91%", "change": "+3 bp"}]}}
    return inp, engine


def test_a_value_the_previous_digest_already_wrote_is_dated_and_has_no_move() -> None:
    inp, engine = lari_day(repeat=True)
    lari = by_id(F.build(F.Inputs(**{**inp.__dict__, "previous": [engine]})), "NBGGELUSD")
    assert lari["level_text"] == "2.6912" and lari["date"] == "2026-12-15"
    assert lari["stale"] is True and lari["moves"] == {} and lari["notable"] is False
    assert lari["dated_text"] == "2.6912 (as of Dec 15)"
    # the day after, the digest before it had the value dated (no change on its tile): still the same observation
    from ingest import digest_panel as P
    dated = {"close_date": "2026-12-15", "sections": {"rates_fx": [P.series_tile(lari)]}}
    assert dated["sections"]["rates_fx"][0]["change"] is None
    third = by_id(F.build(F.Inputs(**{**inp.__dict__, "previous": [dated]})), "NBGGELUSD")
    assert third["stale"] is True and third["moves"] == {}
    # a digest of the same data date is a regeneration, not "the previous digest"
    same_day = {**engine, "close_date": "2026-12-16"}
    again = by_id(F.build(F.Inputs(**{**inp.__dict__, "previous": [same_day]})), "NBGGELUSD")
    assert again["stale"] is False and "1D" in again["moves"]


def test_a_new_value_or_no_previous_digest_keeps_its_move() -> None:
    inp, engine = lari_day(repeat=False)  # the same level with another change is another day's figure
    for previous in ([engine], [], [{"close_date": "2026-12-15"}], [{"close_date": "2026-12-15", "sections": "?"}]):
        facts = F.build(F.Inputs(**{**inp.__dict__, "previous": previous}))
        lari = by_id(facts, "NBGGELUSD")
        assert lari["stale"] is False and set(lari["moves"]) == {"1D", "1W", "1M", "YTD"}, previous
        # a yield that has the market day's value is fresh by its date, whatever an earlier digest wrote
        assert by_id(facts, "DGS10")["stale"] is False


def test_the_prompt_tells_the_writer_how_to_word_a_dated_value() -> None:
    from pathlib import Path
    prompt = (Path(__file__).resolve().parents[1] / "ingest/digest_prompt.md").read_text(encoding="utf-8")
    assert "`stale`" in prompt and "`dated_text`" in prompt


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


# ---- SPEC-0021 REQ-2108 / AC-2110: no headline of News → Investing's feeds reaches an AI model

class NewsTable(StandIn):
    """The builder's three headline queries run for real, on a small table with one item of every region."""

    ROWS = [("investing", "news", "cnbc", "INVESTED: AI lender Alpha agrees merger"),
            ("global", "news", "finnhub", "Fed holds"), ("ai", "news", "openai", "A new AI model"),
            ("georgia", "news", "ocmedia", "TBILISI budget"), ("global", "radar", "bis", "Basel text")]

    def __init__(self) -> None:
        super().__init__()
        self.table = sqlite3.connect(":memory:")
        self.table.execute("attach ':memory:' as markets")
        self.table.execute("create table markets.feed_items (region, kind, source_id, title, link, publisher, category,"
                           " published_at, as_of)")
        for i, (region, kind, source_id, title) in enumerate(self.ROWS):
            at = (NOW - dt.timedelta(hours=i + 1)).isoformat()
            self.table.execute("insert into markets.feed_items values (?, ?, ?, ?, ?, 'Sample', 'News', ?, ?)",
                               (region, kind, source_id, title, f"https://n.test/{i}", at, at))

    def execute(self, sql: str, params: tuple = ()):
        if "markets.feed_items" not in sql:
            return super().execute(sql, params)
        asked = tuple(p.isoformat() if isinstance(p, dt.datetime) else p for p in params)
        rows = self.table.execute(sql.replace("%s", "?"), asked).fetchall()
        when = re.search(r"published_at", sql.split(" from ")[0]) is not None
        return Rows([(*r[:4], dt.datetime.fromisoformat(r[4]), *r[5:]) if when else r for r in rows])


def test_no_investing_headline_is_in_the_text_given_to_the_model() -> None:
    text = json.dumps(F.build(F.read_inputs(NewsTable(), NOW)), default=str)
    assert "Fed holds" in text and "A new AI model" in text  # the table was read
    assert "INVESTED" not in text and "TBILISI" not in text


def _feed_queries() -> list[tuple[str, str]]:
    """(file, text) of every string in ingest/ that reads the feed table, joined as Python joins it."""
    found = []
    for path in sorted((Path(__file__).resolve().parents[1] / "ingest").rglob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Constant) and isinstance(node.value, str) and re.search(
                    r"\bselect\b.*\bfrom\s+markets\.feed_items", node.value, re.I | re.S):
                found.append((path.name, node.value))
    return found


def _names_what_it_reads(sql: str) -> bool:
    """The query reads the Radar alone, one source by name, or News of regions it names — never Investing's."""
    if re.search(r"\bkind = 'radar'", sql) or re.search(r"\bsource_id = 'finnhub'", sql):
        return True
    region = re.search(r"\bregion (?:= '(\w+)'|in \(([^)]*)\))", sql)
    return region is not None and "investing" not in region.group(0)


def test_every_query_of_news_names_the_regions_it_reads() -> None:
    queries = _feed_queries()
    assert {name for name, _ in queries} >= {"digest_facts.py", "newsletter.py", "feeds.py", "__main__.py"}
    assert len(queries) >= 6
    assert [(name, sql) for name, sql in queries if not _names_what_it_reads(sql)] == []


def test_the_check_of_the_queries_sees_a_query_without_a_region() -> None:
    start = "select title from markets.feed_items where kind = 'news'"
    assert not _names_what_it_reads(start)
    assert not _names_what_it_reads(f"{start} and region = 'investing'")
    assert not _names_what_it_reads(f"{start} and region in ('global', 'investing')")
    assert _names_what_it_reads(f"{start} and region in ('ai', 'global')")
