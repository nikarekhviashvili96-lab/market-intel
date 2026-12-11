"""The digest card's numbers (SPEC-0008 REQ-805, the 2026-12-11 redesign): built by the engine from `facts.json`, the
headline links and the guard-passed judgements, and stored with the digest under `engine`, so each archived digest
shows the figures of its own day. Claude writes none of this; apart from the sentiment labels, every number here is the
engine's.

- sections: 2–4 mini tiles per box (Equities, Rates & FX, Commodities, Macro) — value, day change, direction, and the
  "unusual move" flag (a daily change beyond two standard deviations of the year's);
- vix: the level and its band (our convention: calm < 15, normal 15–20, elevated 20–30, stress > 30);
- breadth: how many of the Overview's daily tiles rose;
- sentiment: counts of the AI-scored headlines, the net score, the three most confident bullish and bearish headlines;
- causes: the headline each section cites as its cause, with its link.
"""

from __future__ import annotations

from typing import Any

SECTIONS: dict[str, list[str]] = {
    "equities": ["SPY", "QQQ", "IWM"],
    "rates_fx": ["DGS2", "DGS10", "2s10s", "NBGGELUSD"],
    "commodities": ["GLD", "BNO"],
}
SECTION_KEYS = ("equities", "rates_fx", "commodities", "macro")
TOP = 3


def direction(value: float) -> str:
    return "up" if value > 0 else "down" if value < 0 else "flat"


def series_tile(s: dict[str, Any]) -> dict[str, Any]:
    day = s["moves"].get("1D")
    return {
        "id": s["id"],
        "name": s["name"],
        "value": s["level_text"],
        "change": None if day is None else day["text"],
        "direction": None if day is None else direction(day["value"]),
        "unusual": bool(s.get("notable")),
    }


def macro_tile(m: dict[str, Any]) -> dict[str, Any]:
    change = m.get("change_text")
    return {
        "id": m["id"],
        "name": m["name"],
        "value": m["value_text"],
        "change": change,
        "previous": m.get("previous_text"),
        # the engine writes a sign on every non-zero change ("+10 bp", "-25 bp", "0 bp")
        "direction": None if change is None else "up" if change.startswith("+") else "down" if change.startswith("-") else "flat",
        "period": m["period"],
        "new": bool(m.get("new")),
    }


def sentiment_summary(facts: dict[str, Any], links: dict[str, str], judgements: list[dict[str, Any]]) -> dict[str, Any]:
    """Counts by label, net score = (bullish − bearish) / judged × 100, and the most confident three of each side."""
    titles = {h["id"]: h["title"] for h in facts.get("headlines", [])}
    order = {h["id"]: i for i, h in enumerate(facts.get("headlines", []))}
    counts = {label: sum(j["label"] == label for j in judgements) for label in ("Bullish", "Neutral", "Bearish")}
    total = sum(counts.values())
    net = round((counts["Bullish"] - counts["Bearish"]) / total * 100) if total else 0

    def top(label: str) -> list[dict[str, Any]]:
        side = sorted((j for j in judgements if j["label"] == label), key=lambda j: (-j["confidence"], order.get(j["id"], 0)))
        return [{"title": titles[j["id"]], "link": links[j["id"]], "confidence": j["confidence"]} for j in side[:TOP]]

    return {"counts": counts, "total": total, "net": net, "top_bullish": top("Bullish"), "top_bearish": top("Bearish")}


def build(facts: dict[str, Any], links: dict[str, str], digest: dict[str, Any]) -> dict[str, Any]:
    by_id = {s["id"]: s for s in facts.get("series", [])}
    sections: dict[str, list[dict[str, Any]]] = {
        key: [series_tile(by_id[i]) for i in ids if i in by_id] for key, ids in SECTIONS.items()
    }
    sections["macro"] = [macro_tile(m) for m in facts.get("macro", [])]
    titles = {h["id"]: h["title"] for h in facts.get("headlines", [])}
    causes = {}
    for key in SECTION_KEYS:
        cid = (digest.get("sections", {}).get(key) or {}).get("cause_id")
        if cid:
            causes[cid] = {"title": titles[cid], "link": links[cid]}
    return {
        "close_date": facts.get("close_date"),
        "sections": sections,
        "vix": facts.get("vix"),
        "breadth": facts.get("breadth"),
        "sentiment": sentiment_summary(facts, links, digest.get("sentiment", [])),
        "causes": causes,
    }
