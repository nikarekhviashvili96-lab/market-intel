"""The digest card's numbers (SPEC-0008 REQ-805, the 2026-12-11 redesign): built by the engine from `facts.json`, the
headline links and the guard-passed judgements, and stored with the digest under `engine`, so each archived digest
shows the figures of its own day. Claude writes none of this; apart from the sentiment labels, every number here is the
engine's.

- sections: 2–4 mini tiles per box (Equities, Rates & FX, Commodities, Macro) — value, day change, direction, and the
  "unusual move" flag (a daily change beyond two standard deviations of the year's);
- vix: the level and its band (our convention: calm < 15, normal 15–20, elevated 20–30, stress > 30);
- breadth: how many of the Overview's daily tiles rose;
- sentiment: counts of the AI-scored headlines, the net score, the three most confident bullish and bearish headlines;
- causes: the headline each section (short or full), "Our read" or a risk cites as its cause, with its link;
- context per tile (full page): the 1W / 1M / YTD moves and where the level sits in its 1-year range;
- changes: net news sentiment, VIX band and breadth against the last digest of an earlier data date;
- news_to: the newest headline's time (prices stay at the close; a Regenerate brings newer news);
- assets ("What the market thinks", SPEC-0009 REQ-903): per asset, the news tone from the labels the writer gave that
  asset in the same scoring call (`tones`; "—" under 3 headlines), speculators' positioning from the CFTC (facts.json
  `positioning`, its direction from the 3-year percentile), and an overall arrow only when the two agree — otherwise
  "Mixed".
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
MIN_HEADLINES = 3  # fewer tagged headlines than this: no tone ("—")
TONE_EDGE = 20  # net score (bullish − bearish) / tagged × 100 at or beyond ±20 is Bullish / Bearish


# asset id (as in ingest/cot.py) → name. The writer labels each headline per asset it bears on (`tones`, SPEC-0010
# REQ-1002): the card uses that label, not the headline's market-wide one.
ASSETS: dict[str, str] = {
    "SPX": "S&P 500", "NDX": "Nasdaq-100", "GOLD": "Gold", "UST": "US Treasuries", "USD": "US Dollar", "OIL": "Oil",
    "BTC": "Bitcoin",
}


def asset_labels(asset: str, judgements: list[dict[str, Any]]) -> list[str]:
    """The labels the writer gave this asset, one per headline that bears on it."""
    out = []
    for j in judgements:
        for t in j.get("tones") or []:
            if isinstance(t, dict) and t.get("asset") == asset:
                out.append(t.get("label"))
                break
    return out


def tone(labels: list[str]) -> dict[str, Any]:
    counts = {label: sum(x == label for x in labels) for label in ("Bullish", "Neutral", "Bearish")}
    n = len(labels)
    if n < MIN_HEADLINES:
        return {"label": None, "count": n, "counts": counts, "net": None}
    net = round((counts["Bullish"] - counts["Bearish"]) / n * 100)
    label = "Bullish" if net >= TONE_EDGE else "Bearish" if net <= -TONE_EDGE else "Neutral"
    return {"label": label, "count": n, "counts": counts, "net": net}


def overall(news: dict[str, Any], pos: dict[str, Any] | None) -> str | None:
    """Compares the news tone with the positioning's percentile direction (`crowding`, not the sign of the net: leveraged
    funds are structurally short Treasury futures for the basis trade). "up" / "down" / "neutral" only when the two
    agree; "mixed" when both exist and do not; None when either is missing."""
    if news["label"] is None or pos is None or pos.get("crowding") is None:
        return None
    pair = (news["label"], pos["crowding"])
    return {("Bullish", "long"): "up", ("Bearish", "short"): "down", ("Neutral", "neutral"): "neutral"}.get(pair, "mixed")


def asset_views(facts: dict[str, Any], judgements: list[dict[str, Any]]) -> list[dict[str, Any]]:
    positions = facts.get("positioning") or {}
    out = []
    for aid, name in ASSETS.items():
        news = tone(asset_labels(aid, judgements))
        pos = positions.get(aid)
        out.append({"id": aid, "name": name, "news": news, "positioning": pos, "overall": overall(news, pos)})
    return out


def direction(value: float) -> str:
    return "up" if value > 0 else "down" if value < 0 else "flat"


def context(s: dict[str, Any]) -> str | None:
    """"1W +0.40% · 1M +2.10% · YTD +15.20% · 85th percentile of 1Y range (480.10–620.00)" — engine texts only."""
    parts = [f"as of {s['date_text']}"] if s.get("stale") else []  # a dated series has no moves (digest_facts)
    parts += [f"{k} {s['moves'][k]['text']}" for k in ("1W", "1M", "YTD") if k in s["moves"]]
    r = s.get("range_1y")
    if r:
        parts.append(f"{r['percentile_text']} of 1Y range ({r['low_text']}–{r['high_text']})")
    return " · ".join(parts) or None


def series_tile(s: dict[str, Any]) -> dict[str, Any]:
    day = s["moves"].get("1D")
    return {
        "context": context(s),
        "id": s["id"],
        "name": s["name"],
        "value": s["level_text"],
        "change": None if day is None else day["text"],
        "direction": None if day is None else direction(day["value"]),
        "unusual": bool(s.get("notable")),
        # only on a dated series ("Dec 15"): its value is not the market day's, and it has no change
        **({"as_of": s["date_text"]} if s.get("stale") else {}),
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
    causes = {cid: {"title": titles[cid], "link": links[cid]} for cid in cited(digest) if cid in titles and cid in links}
    # the market panel counts the market headlines only; News → AI's scores are shown on the AI tab (SPEC-0013)
    market = [j for j in digest.get("sentiment", []) if j.get("id") in titles]
    sentiment = sentiment_summary(facts, links, market)
    return {
        "close_date": facts.get("close_date"),
        "news_to": facts.get("news_to"),
        "changes": changes(facts, sentiment),
        "sections": sections,
        "vix": facts.get("vix"),
        "breadth": facts.get("breadth"),
        "sentiment": sentiment,
        "causes": causes,
        "assets": asset_views(facts, market),
    }


def cited(digest: dict[str, Any]) -> list[str]:
    """Every cause_id the digest cites: short and full sections, Market read, Our read, the risks."""
    full = digest.get("full") or {}
    blocks = [*(digest.get("sections") or {}).values(), digest.get("market_read"),
              *(full.get("sections") or {}).values(), full.get("our_read"), *(full.get("risks") or [])]
    return list(dict.fromkeys(b["cause_id"] for b in blocks if isinstance(b, dict) and b.get("cause_id")))


def changes(facts: dict[str, Any], sentiment: dict[str, Any]) -> dict[str, Any] | None:
    """What changed since the last digest of an earlier data date — engine numbers on both sides."""
    prev = facts.get("previous")
    if not prev:
        return None
    vix, breadth = facts.get("vix") or {}, facts.get("breadth") or {}
    net_delta = None if prev.get("net") is None else sentiment["net"] - prev["net"]
    return {
        "since_close_date": prev["close_date"],
        "net": {"now": sentiment["net"], "prev": prev.get("net"), "delta": net_delta},
        "vix_band": {"now": vix.get("band"), "prev": prev.get("vix_band"), "now_level": vix.get("level_text"),
                     "prev_level": prev.get("vix_level_text")},
        "breadth": {"now": breadth.get("text"), "prev": prev.get("breadth_text")},
    }
