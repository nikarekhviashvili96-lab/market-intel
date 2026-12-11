"""The digest card's engine numbers (ingest/digest_panel.py): tiles per section with the unusual-move flag, the
sentiment counts, net score and top headlines, and the cited causes with their links — all from the facts, never from
Claude's text."""

from __future__ import annotations

from ingest import digest_panel as P
from tests.test_digest_guard import FACTS, GOOD, LINKS


def test_tiles_per_section() -> None:
    panel = P.build(FACTS, LINKS, GOOD)
    eq = panel["sections"]["equities"]
    assert eq == [{"context": "1W -0.40% · 1M +3.10%", "id": "SPY", "name": "S&P 500 (SPY)", "value": "620.00",
                   "change": "+1.23%", "direction": "up", "unusual": True}]
    assert [t["id"] for t in panel["sections"]["rates_fx"]] == ["DGS10", "2s10s"]
    assert panel["sections"]["rates_fx"][1]["change"] is None  # no day move → no change shown
    assert panel["sections"]["commodities"][0]["direction"] == "down"
    assert panel["sections"]["macro"][0]["value"] == "+119k" and panel["sections"]["macro"][0]["new"] is True
    assert panel["vix"] == FACTS["vix"] and panel["breadth"]["text"] == "2 of 3 up"
    assert panel["close_date"] == "2026-12-10"


def test_sentiment_counts_net_and_top() -> None:
    judged = [
        {"id": "a", "label": "Bullish", "confidence": 0.5}, {"id": "b", "label": "Bullish", "confidence": 0.9},
        {"id": "c", "label": "Bearish", "confidence": 0.7}, {"id": "d", "label": "Neutral", "confidence": 0.4},
        {"id": "e", "label": "Bullish", "confidence": 0.6}, {"id": "f", "label": "Bullish", "confidence": 0.8},
    ]
    facts = {"headlines": [{"id": j["id"], "title": j["id"].upper()} for j in judged]}
    links = {j["id"]: f"https://n.test/{j['id']}" for j in judged}
    s = P.sentiment_summary(facts, links, judged)
    assert s["counts"] == {"Bullish": 4, "Neutral": 1, "Bearish": 1} and s["total"] == 6
    assert s["net"] == 50  # (4 − 1) / 6 × 100
    assert [t["title"] for t in s["top_bullish"]] == ["B", "F", "E"]  # most confident three
    assert s["top_bearish"] == [{"title": "C", "link": "https://n.test/c", "confidence": 0.7}]
    assert P.sentiment_summary({"headlines": []}, {}, [])["net"] == 0


def test_cited_causes_link_to_their_headline() -> None:
    assert P.build(FACTS, LINKS, GOOD)["causes"] == {"n0000bbbb": {"title": "Oil slips on supply glut", "link": "https://n.test/b"}}
    no_cause = {**GOOD, "sections": {k: {**v, "cause_id": None} for k, v in GOOD["sections"].items()}, "full": {}}
    assert P.build(FACTS, LINKS, no_cause)["causes"] == {}


def test_context_line_and_changes_since_the_last_digest() -> None:
    s = {"moves": {"1W": {"text": "+0.40%"}, "YTD": {"text": "+15.20%"}},
         "range_1y": {"percentile_text": "85th percentile", "low_text": "480.10", "high_text": "620.00"}}
    assert P.context(s) == "1W +0.40% · YTD +15.20% · 85th percentile of 1Y range (480.10–620.00)"
    assert P.build(FACTS, LINKS, GOOD)["changes"] is None  # no earlier digest
    facts = {**FACTS, "previous": {"close_date": "2026-12-09", "net": -20, "vix_band": "elevated", "vix_level_text": "21.40",
                                   "breadth_text": "1 of 3 up"}}
    ch = P.build(facts, LINKS, GOOD)["changes"]
    assert ch["net"] == {"now": -50, "prev": -20, "delta": -30}  # GOOD: one Neutral, one Bearish of two
    assert ch["vix_band"]["now"] == "normal" and ch["vix_band"]["prev"] == "elevated"
    assert ch["breadth"] == {"now": "2 of 3 up", "prev": "1 of 3 up"}


def test_causes_from_every_block() -> None:
    assert P.cited(GOOD) == ["n0000bbbb"]
    d = {**GOOD, "full": {**GOOD["full"], "our_read": {"text": "x", "cause_id": "n0000aaaa"}}}
    assert set(P.build(FACTS, LINKS, d)["causes"]) == {"n0000aaaa", "n0000bbbb"}



# ---- SPEC-0010 REQ-1001–1003 (amends SPEC-0009 REQ-903): per-asset tone from the writer's per-asset labels, positioning direction
# from the 3-year percentile, an arrow only when the two agree

def j(i: str, label: str, tones: dict[str, str]) -> dict:
    return {"id": i, "label": label, "confidence": 0.5, "assets": [],
            "tones": [{"asset": a, "label": lab} for a, lab in tones.items()]}


def test_news_tone_uses_the_label_given_for_the_asset_and_needs_three() -> None:
    judged = [j("a", "Bullish", {"GOLD": "Bullish"}), j("b", "Bearish", {"GOLD": "Bearish"}),
              j("c", "Bearish", {"GOLD": "Bullish"}), j("d", "Neutral", {"OIL": "Neutral"})]
    views = {v["id"]: v for v in P.asset_views({}, judged)}
    gold = views["GOLD"]["news"]
    # c is market-wide Bearish but Bullish for gold: the card counts gold's own label
    assert gold["count"] == 3 and gold["counts"] == {"Bullish": 2, "Neutral": 0, "Bearish": 1}
    assert gold["net"] == 33 and gold["label"] == "Bullish"
    assert views["OIL"]["news"] == {"label": None, "count": 1, "counts": {"Bullish": 0, "Neutral": 1, "Bearish": 0},
                                    "net": None}  # under 3: "—"
    assert views["BTC"]["overall"] is None and len(views) == 7


def test_one_headline_bullish_for_stocks_bearish_for_bonds() -> None:
    # "Payrolls beat estimates" x3: stocks up, Treasuries down (yields up) — the market-wide label is Bullish
    judged = [j(f"h{k}", "Bullish", {"SPX": "Bullish", "UST": "Bearish"}) for k in range(3)]
    facts = {"positioning": {"SPX": {"crowding": "long"}, "UST": {"crowding": "short"}}}
    views = {v["id"]: v for v in P.asset_views(facts, judged)}
    assert views["SPX"]["news"]["label"] == "Bullish" and views["SPX"]["overall"] == "up"
    assert views["UST"]["news"]["label"] == "Bearish" and views["UST"]["overall"] == "down"
    assert views["GOLD"]["news"]["count"] == 0  # no label for gold: not counted


def test_overall_arrow_only_when_tone_and_percentile_direction_agree() -> None:
    bull, bear, neutral = {"label": "Bullish"}, {"label": "Bearish"}, {"label": "Neutral"}
    assert P.overall(bull, {"crowding": "long"}) == "up"
    assert P.overall(bear, {"crowding": "short"}) == "down"
    assert P.overall(neutral, {"crowding": "neutral"}) == "neutral"
    assert P.overall(bull, {"crowding": "short"}) == "mixed"
    assert P.overall(bull, {"crowding": "neutral"}) == "mixed"
    assert P.overall({"label": None}, {"crowding": "long"}) is None
    assert P.overall(bull, None) is None
    assert P.overall(bull, {"side": "long"}) is None  # an old fact without a percentile direction


def test_treasuries_net_short_at_the_median_are_neutral_not_bearish() -> None:
    from ingest import digest_facts as F
    import datetime as dt
    start = dt.date(2023, 12, 5)
    # leveraged funds always net short (basis trade); the latest week sits in the middle of its 3-year range
    nets = [-(500_000 + ((k * 37) % 156) * 1_000) for k in range(156)]
    nets.append(sorted(nets)[78])
    reports = [(start + dt.timedelta(weeks=i), 100_000, 100_000 - n) for i, n in enumerate(nets)]
    p = F.positioning(reports, F.cot.CONTRACTS["UST"])
    assert p["side"] == "short" and 30 <= p["percentile"] <= 70
    assert p["crowding"] == "neutral" and p["crowding_text"] == "neutral"
    bearish_news = [j(f"h{k}", "Bearish", {"UST": "Bearish"}) for k in range(3)]
    view = {v["id"]: v for v in P.asset_views({"positioning": {"UST": p}}, bearish_news)}["UST"]
    assert view["overall"] == "mixed"  # net short alone no longer reads as agreement with Bearish news


def test_crowding_edges() -> None:
    from ingest import digest_facts as F
    assert [F.crowding(x) for x in (71, 70, 50, 30, 29)] == ["long", "neutral", "neutral", "neutral", "short"]
