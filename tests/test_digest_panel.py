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
