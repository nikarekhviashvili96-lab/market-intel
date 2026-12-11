"""SPEC-0008 REQ-803, REQ-804: check Claude's digest against the facts, then store it.

- Every number in the digest's text (headline, sections, watch next, each reason) must equal a number written in
  `facts.json` (`1.23%`, `23 bp`, `4.31`): the same digits, the same unit when the digest writes one, the same sign when
  it writes one. Nothing is recomputed or rounded here — the digest copies the engine's texts or it is rejected.
- The shape must hold: a headline of at most 12 words; four sections (equities, rates_fx, commodities, macro), each one
  or two sentences with a `cause_id`; one "watch next" line; and for every headline id in the facts exactly one
  judgement (Bullish / Neutral / Bearish, confidence 0–1, assets, a one-line reason).
- No invented causes: a section may explain a move only by citing a headline of the facts in its `cause_id`; an
  unknown id is rejected, and so is causal wording ("because", "amid", "dented", …) in a section without one or in the
  headline. No double sign ("fell -2.93%"): after a direction verb the number is written without its sign. No jargon:
  "z-score", "sigma" and "standard deviation" never appear — the layout flags an unusual move.
- A good digest is stored with its judgements; a rejected one is stored with `status = rejected` and the reason, the
  site keeps showing the last good one, and the command exits 1 so the run fails and GitHub emails the owner.
- The log is public: it shows counts and which rule failed, never a number, a headline or a word of the digest.

    python -m ingest.digest_guard facts.json links.json <claude execution file>
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
from dataclasses import dataclass, field
from typing import Any

from ingest import digest_panel
from ingest.digest_facts import facts_hash

LABELS = ("Bullish", "Neutral", "Bearish")
MAX_HEADLINE_WORDS = 12
SECTIONS = ("equities", "rates_fx", "commodities", "macro")
MAX_SENTENCES = 2
MAX_LINE = 320
MAX_REASON = 200
MAX_ASSETS = 8

# A number as written: optional sign (only when it does not continue a word or a date), digits with optional thousands
# commas and decimals, then an optional unit. "DGS10" and ids like "n3f2a9c10" yield nothing; "2026-12-10" yields
# 2026, 12 and 10, unsigned.
NUMBER = re.compile(
    r"(?<![\w.,])([+\-−]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?:\s?(%|bps?\b|k\b))?",
)


# Wording that explains a move. Allowed in a section only with a cited headline; never in the headline line.
CAUSAL = re.compile(
    r"\b(because|due to|driven by|thanks to|amid|on (?:fears?|hopes?|worries|concerns|expectations)|as (?:investors|traders)"
    r"|weigh(?:ed|s|ing)? on|dent(?:ed|s)?|fu(?:el|ell)ed|spark(?:ed|s)|trigger(?:ed|s)|on the back of|in response to"
    r"|(?:boosted|lifted|pressured|hit|spurred|buoyed|dragged) by|hawkish|dovish)\b",
    re.IGNORECASE,
)
# A direction verb followed by a signed number: the sign is said twice ("fell -2.93%", "rose +23 bp")
DOUBLE_SIGN = re.compile(
    r"\b(?:fell|falls?|rose|rises?|dropped|drops?|declined|declines?|slipped|slips?|slid|sank|lost|loses?|gained|gains?"
    r"|climbed|climbs?|jumped|jumps?|added|adds?|rallied|rall(?:y|ies)|eased|eases?|edged (?:up|down|higher|lower)"
    r"|up|down|higher|lower)\s+(?:by\s+)?[+\-−]\d",
    re.IGNORECASE,
)
JARGON = re.compile(r"\bz[\s-]?scores?\b|\bsigma\b|\bstandard deviations?\b", re.IGNORECASE)
SENTENCE_END = re.compile(r"[.!?](?:\s|$)")


@dataclass(frozen=True)
class Token:
    sign: str  # "+", "-" or ""
    digits: str  # "1.23", "1234" (commas dropped)
    unit: str  # "%", "bp", "k" or ""


def tokens(text: str) -> list[Token]:
    out = []
    for sign, whole, frac, unit in NUMBER.findall(text):
        sign = "-" if sign == "−" else sign
        unit = "bp" if unit.startswith("bp") else unit
        out.append(Token(sign, whole.replace(",", "") + (f".{frac}" if frac else ""), unit))
    return out


def strings(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        return [s for v in value.values() for s in strings(v)]
    if isinstance(value, list):
        return [s for v in value for s in strings(v)]
    return []


def allowed(facts: dict[str, Any]) -> set[Token]:
    """Every number the facts write, with and without its sign."""
    out: set[Token] = set()
    for s in strings(facts):
        for t in tokens(s):
            out.add(t)
            out.add(Token("", t.digits, t.unit))
    return out


def number_ok(t: Token, ok: set[Token]) -> bool:
    if t.unit:
        return t in ok or (not t.sign and any(a.digits == t.digits and a.unit == t.unit for a in ok))
    return any(a.digits == t.digits and (not t.sign or a.sign == t.sign) for a in ok)


@dataclass
class Verdict:
    problems: list[str] = field(default_factory=list)  # stored for the owner; may quote the digest
    rules: list[str] = field(default_factory=list)  # printed to the public log: rule names only

    def fail(self, rule: str, detail: str) -> None:
        self.problems.append(f"{rule}: {detail}")
        if rule not in self.rules:
            self.rules.append(rule)

    @property
    def ok(self) -> bool:
        return not self.problems


def one_line(v: Any, limit: int) -> bool:
    return isinstance(v, str) and 0 < len(v.strip()) <= limit and "\n" not in v


def sentences(text: str) -> int:
    """Sentences in one line: each end mark followed by a space or the end (decimals like 2.93 are not ends)."""
    return max(1, len(SENTENCE_END.findall(text.strip())))


def check(digest: Any, facts: dict[str, Any]) -> Verdict:
    v = Verdict()
    if not isinstance(digest, dict):
        v.fail("shape", "the answer is not a JSON object")
        return v
    headline, sections, watch, sentiment = (digest.get(k) for k in ("headline", "sections", "watch_next", "sentiment"))
    if not one_line(headline, MAX_LINE) or len(str(headline).split()) > MAX_HEADLINE_WORDS:
        v.fail("headline", f"must be one line of 1–{MAX_HEADLINE_WORDS} words")
    known = [h["id"] for h in facts.get("headlines", [])]
    texts: list[str] = []
    if not isinstance(sections, dict) or set(sections) != set(SECTIONS):
        v.fail("sections", f"must be exactly {', '.join(SECTIONS)}")
        sections = sections if isinstance(sections, dict) else {}
    for key in SECTIONS:
        sec = sections.get(key)
        if not isinstance(sec, dict):
            continue
        text, cause = sec.get("text"), sec.get("cause_id")
        if not one_line(text, MAX_LINE) or sentences(text) > MAX_SENTENCES:
            v.fail("sections", f"{key}: must be one or two sentences on one line of at most {MAX_LINE} characters")
            continue
        texts.append(text)
        if cause is not None and cause not in known:
            v.fail("cause", f"{key}: cause_id {cause!r} is not a headline id in the facts")
        elif cause is None and CAUSAL.search(text):
            v.fail("cause", f"{key}: explains a move ({CAUSAL.search(text).group(0)!r}) without citing a headline")
    if not one_line(watch, MAX_LINE):
        v.fail("watch_next", "must be one line")
    if isinstance(headline, str) and CAUSAL.search(headline):
        v.fail("cause", f"headline: explains a move ({CAUSAL.search(headline).group(0)!r}); the headline cites no source")

    known = [h["id"] for h in facts.get("headlines", [])]
    seen: list[str] = []
    reasons: list[str] = []
    if not isinstance(sentiment, list):
        v.fail("sentiment", "must be a list")
        sentiment = []
    for i, s in enumerate(sentiment):
        if not isinstance(s, dict):
            v.fail("sentiment", f"item {i + 1} is not an object")
            continue
        sid = s.get("id")
        if sid not in known:
            v.fail("sentiment ids", f"{sid!r} is not a headline id in the facts")
        elif sid in seen:
            v.fail("sentiment ids", f"{sid!r} is judged twice")
        else:
            seen.append(sid)
        if s.get("label") not in LABELS:
            v.fail("sentiment", f"{sid!r}: label must be one of {', '.join(LABELS)}")
        c = s.get("confidence")
        if isinstance(c, bool) or not isinstance(c, (int, float)) or not 0 <= c <= 1:
            v.fail("sentiment", f"{sid!r}: confidence must be a number from 0 to 1")
        a = s.get("assets")
        if not isinstance(a, list) or len(a) > MAX_ASSETS or not all(isinstance(x, str) and 0 < len(x) <= 20 for x in a):
            v.fail("sentiment", f"{sid!r}: assets must be a list of at most {MAX_ASSETS} short names")
        if not one_line(s.get("reason"), MAX_REASON):
            v.fail("sentiment", f"{sid!r}: reason must be one line of at most {MAX_REASON} characters")
        else:
            reasons.append(s["reason"])
    missing = [k for k in known if k not in seen]
    if missing:
        v.fail("sentiment ids", f"{len(missing)} headline(s) without a judgement: {', '.join(missing)}")

    ok = allowed(facts)
    texts = [t for t in [headline, *texts, watch, *reasons] if isinstance(t, str)]
    for text in texts:
        m = DOUBLE_SIGN.search(text)
        if m:
            v.fail("double sign", f"{m.group(0)!r}: a direction word and a signed number say the sign twice")
        m = JARGON.search(text)
        if m:
            v.fail("jargon", f"{m.group(0)!r}: unusual moves are flagged by the layout, not described with statistics")
        for t in tokens(text):
            if not number_ok(t, ok):
                v.fail("numbers", f"{t.sign}{t.digits}{t.unit} is not a number in the facts")
    return v


# ---------------------------------------------------------------- Claude's execution file

def read_execution(path: str) -> tuple[Any, str]:
    """(digest or None, model) from claude-code-action's execution file (a JSON list of messages)."""
    model = "unknown"
    try:
        with open(path, encoding="utf-8") as f:
            messages = json.load(f)
    except (OSError, ValueError):
        return None, model
    if not isinstance(messages, list):
        return None, model
    for m in messages:
        if isinstance(m, dict) and m.get("type") == "system" and m.get("subtype") == "init" and m.get("model"):
            model = str(m["model"])
    results = [m for m in messages if isinstance(m, dict) and m.get("type") == "result"]
    if not results:
        return None, model
    last = results[-1]
    if isinstance(last.get("structured_output"), dict):
        return last["structured_output"], model
    text = last.get("result")
    if isinstance(text, str):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip())
        try:
            return json.loads(text), model
        except ValueError:
            return None, model
    return None, model


# ---------------------------------------------------------------- storage

SQL_DIGEST = (
    "insert into markets.digests (digest_date, status, reason, model, facts_hash, body)"
    " values (%s, %s, %s, %s, %s, %s) returning id"
)
SQL_SENTIMENT = (
    "insert into markets.news_sentiment (item_link, digest_id, label, confidence, assets, reason)"
    " values (%s, %s, %s, %s, %s, %s)"
)


def store(conn: Any, facts: dict[str, Any], links: dict[str, str], digest: Any, model: str, verdict: Verdict) -> int:
    """A good digest is stored with the engine's card numbers (`engine`, ingest/digest_panel.py) and its judgements."""
    if verdict.ok:
        digest = {**digest, "engine": digest_panel.build(facts, links, digest)}
    body = json.dumps(digest if digest is not None else {}, ensure_ascii=False)
    status = "ok" if verdict.ok else "rejected"
    reason = None if verdict.ok else "; ".join(verdict.problems)[:4000]
    day = dt.date.fromisoformat(facts["as_of"])
    with conn.transaction():
        digest_id = conn.execute(SQL_DIGEST, (day, status, reason, model, facts_hash(facts), body)).fetchone()[0]
        if verdict.ok:
            for s in digest["sentiment"]:
                conn.execute(
                    SQL_SENTIMENT,
                    (links[s["id"]], digest_id, s["label"], s["confidence"], s["assets"], s["reason"].strip()),
                )
    return digest_id


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 3:
        print("usage: python -m ingest.digest_guard <facts.json> <links.json> <execution file>")
        return 2
    with open(args[0], encoding="utf-8") as f:
        facts = json.load(f)
    with open(args[1], encoding="utf-8") as f:
        links = json.load(f)
    digest, model = read_execution(args[2])
    verdict = Verdict()
    if digest is None:
        verdict.fail("answer", "no structured answer in Claude's output")
    else:
        verdict = check(digest, facts)
    if verdict.ok and any(s["id"] not in links for s in digest["sentiment"]):
        verdict.fail("sentiment ids", "a judged headline has no stored link")
    cited = [digest["sections"][k].get("cause_id") for k in SECTIONS] if verdict.ok else []
    if any(c is not None and c not in links for c in cited):
        verdict.fail("cause", "a cited headline has no stored link")
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    if not url:
        print("INGEST_DATABASE_URL is not set")
        return 1
    import psycopg

    with psycopg.connect(url, connect_timeout=20) as conn:
        store(conn, facts, links, digest, model, verdict)
    if verdict.ok:
        cited = sum(1 for k in SECTIONS if digest["sections"][k].get("cause_id"))
        print(f"digest stored: {len(SECTIONS)} sections, {cited} cited causes, {len(digest['sentiment'])} judgements")
        return 0
    # rule names and counts only — the problems themselves are stored for the owner
    print(f"digest rejected and stored as rejected: {len(verdict.problems)} problem(s) — {', '.join(verdict.rules)}")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
