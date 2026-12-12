"""SPEC-0008 REQ-803, REQ-804: check Claude's digest against the facts, then store it.

- Every number in the digest's text (headline, sections, watch next, each reason) must equal a number written in
  `facts.json` (`1.23%`, `23 bp`, `4.31`): the same digits, the same unit when the digest writes one, the same sign when
  it writes one. Nothing is recomputed or rounded here — the digest copies the engine's texts or it is rejected.
- The shape must hold: a headline of at most 12 words; four sections (equities, rates_fx, commodities, macro), each one
  or two sentences with a `cause_id`; one "watch next" line; and for every headline id in the facts exactly one
  judgement (Bullish / Neutral / Bearish, confidence 0–1, assets, a label per tracked asset it bears on, a one-line
  reason).
- The full digest (`full`, for /markets/digest): four sections of 3–5 sentences, "Our read" of 3–5 sentences, and 2–3
  risks, each risk naming a number from the facts or citing a headline.
- No invented causes: a section may explain a move only by citing a headline of the facts in its `cause_id`; an
  unknown id is rejected, and so is causal wording ("because", "amid", "dented", …) in a section without one or in the
  headline. Pattern words ("risk-off", "flight to safety", "de-risking") are allowed only in "Our read"; outside events,
  policies and people ("Fed", "tariffs", "hawkish") need a cited headline in every block, "Our read" and risks too. No double sign ("fell -2.93%"): after a direction verb the number is written without its sign. No jargon:
  "z-score", "sigma" and "standard deviation" never appear — the layout flags an unusual move.
- Hard rules reject: an invented number, an uncited cause or outside event, a pattern word outside Our read, a broken
  shape. Format rules (length, sentence count, double sign, jargon — `FORMAT_RULES`) do not: the writer gets the list
  and one second attempt in the same run (`--feedback`); if only format problems remain, the digest is stored with
  `warnings` (SPEC-0008 REQ-812).
- One digest per data date (REQ-811): a good digest replaces that day's in place, with its judgements; a rejected one
  is stored beside it with `status = rejected` and the reason, the site keeps showing the good one, and the command
  exits 1 so the run fails and GitHub emails the owner.
- The Overview's "Market read" (`market_read`, 2–3 sentences) is a short Our read, under Our read's rules.
- The log is public: it shows counts and which rule failed, never a number, a headline or a word of the digest.

    python -m ingest.digest_guard facts.json links.json <claude execution file>
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
import time
from dataclasses import dataclass, field
from typing import Any

from ingest import digest_panel
from ingest.digest_facts import facts_hash

LABELS = ("Bullish", "Neutral", "Bearish")
MAX_HEADLINE_WORDS = 12
SECTIONS = ("equities", "rates_fx", "commodities", "macro")
MAX_SENTENCES = 2
MAX_LINE = 320
FULL_SENTENCES = (3, 5)  # a full section and "Our read"
MAX_FULL = 1200
RISKS = (2, 3)
MARKET_READ = (2, 3)  # the Overview's short "Market read"
MAX_REASON = 200
MAX_ASSETS = 8
TONE_ASSETS = ("SPX", "NDX", "GOLD", "UST", "USD", "OIL", "BTC")  # ingest/digest_panel.py ASSETS

# A number as written: optional sign (only when it does not continue a word or a date), digits with optional thousands
# commas and decimals, then an optional unit. "DGS10" and ids like "n3f2a9c10" yield nothing; "2026-12-10" yields
# 2026, 12 and 10, unsigned.
NUMBER = re.compile(
    r"(?<![\w.,])([+\-−]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?:\s?(%|bps?\b|k\b))?",
)


# Causal connectors: explaining a move. In the headline never; in a section only with a cited headline; in "Our read"
# and in a risk they may connect our own series ("gold rose while stocks fell").
CONNECTORS = re.compile(
    r"\b(because|due to|driven by|thanks to|amid|on (?:fears?|hopes?|worries|concerns|expectations)|as (?:investors|traders)"
    r"|weigh(?:ed|s|ing)? on|dent(?:ed|s)?|fu(?:el|ell)ed|spark(?:ed|s)|trigger(?:ed|s)|on the back of|in response to"
    r"|(?:boosted|lifted|pressured|hit|spurred|buoyed|dragged) by)\b",
    re.IGNORECASE,
)
# Outside events, policies and people: never without a cited headline, in any block ("Fed funds" is our series' name).
OUTSIDE = re.compile(
    r"\b(hawkish|dovish|fed(?!\s+funds)|federal reserve|fomc|powell|ecb|bank of japan|boj|opec\+?|tariffs?|trade war"
    r"|elections?|war|shutdown|congress|white house|president|trump|sanctions?|geopolitic\w*|ceasefire|stimulus"
    r"|central bank|rate (?:cut|hike)s?)\b",
    re.IGNORECASE,
)
# Market-pattern words: an interpretation of our own series, allowed only in "Our read".
PATTERN = re.compile(
    r"\b(risk[- ]off|risk[- ]on|flight to (?:safety|quality)|safe[- ]haven|de-?risking|risk appetite|rotation"
    r"|reach for yield|defensive positioning)\b",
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
# a sentence ends at . ! ? before a space or the end — not after a lone capital ("U.S.", "Q. ")
SENTENCE_END = re.compile(r"(?<!\b[A-Z])[.!?](?:\s|$)")
# abbreviations whose full stop ends no sentence ("vs. last week", "e.g. gold", "since Dec. 1")
ABBREVIATION = re.compile(
    r"\b(vs|e\.g|i\.e|approx|etc|incl|Inc|Corp|Co|Ltd|Jr|Sr|Mr|Mrs|Ms|Dr|St|No"
    r"|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.",
    re.IGNORECASE,
)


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


# Format rules (SPEC-0008 REQ-812): length, sentence count, wording style. They never reject a digest on their own:
# the writer gets the list and one second attempt; if only these still fail, the digest is stored with a warning.
# Every other rule rejects — invented numbers and causes (`numbers`, `cause`) and a shape the page cannot show.
FORMAT_RULES = frozenset({"headline", "sections", "watch_next", "our_read", "risks", "market_read", "double sign",
                          "jargon"})


@dataclass
class Verdict:
    problems: list[str] = field(default_factory=list)  # stored for the owner; may quote the digest
    rules: list[str] = field(default_factory=list)  # printed to the public log: rule names only
    counts: list[str] = field(default_factory=list)  # printed too: where and how many, never a word of the digest

    def fail(self, rule: str, detail: str) -> None:
        self.problems.append(f"{rule}: {detail}")
        if rule not in self.rules:
            self.rules.append(rule)

    @property
    def ok(self) -> bool:
        return not self.problems

    @property
    def rejects(self) -> bool:
        """A hard problem: an invented number or cause, a pattern word outside Our read, or a broken shape."""
        return any(r not in FORMAT_RULES for r in self.rules)

    @property
    def rank(self) -> int:
        """0 clean, 1 format problems only (stored with a warning), 2 rejected."""
        return 0 if self.ok else 2 if self.rejects else 1


def one_line(v: Any, limit: int) -> bool:
    return isinstance(v, str) and 0 < len(v.strip()) <= limit and "\n" not in v


def sentences(text: str) -> int:
    """Sentences in one line: each end mark followed by a space or the end (decimals like 2.93 are not ends)."""
    return max(1, len(SENTENCE_END.findall(ABBREVIATION.sub(lambda m: m.group(1), text.strip()))))


def block(v: Verdict, where: str, item: Any, known: list[str], sizes: tuple[int, int], limit: int, kind: str,
          texts: list[str]) -> dict[str, Any] | None:
    """One `{text, cause_id}` block: its shape, its cited headline and its causal wording by kind —
    "section" (a cause needs a cited headline; pattern words never), "read" (Our read, a risk: pattern words and
    connectors allowed; an outside event, policy or person needs a cited headline)."""
    if not isinstance(item, dict) or not isinstance(item.get("text"), str) or not item["text"].strip():
        v.fail("shape", f"{where}: must be an object with a text and a cause_id")
        return None
    text, cause = item.get("text"), item.get("cause_id")
    lo, hi = sizes
    if not one_line(text, limit) or not lo <= sentences(text) <= hi:
        # a format problem: recorded, and the text is still checked for numbers and causes below
        v.fail("sections" if kind == "section" else where.split(" ")[0],
               f"{where}: must be {lo}–{hi} sentences on one line of at most {limit} characters")
        lines = text.count("\n") + 1
        v.counts.append(f"{where}: {sentences(text)} sentences, {len(text)} characters, {lines} line(s)")
    texts.append(text)
    if cause is not None and cause not in known:
        v.fail("cause", f"{where}: cause_id {cause!r} is not a headline id in the facts")
        return item
    if kind == "section" and PATTERN.search(text):
        v.fail("cause", f"{where}: pattern words ({PATTERN.search(text).group(0)!r}) belong only in Our read")
    if cause is None:
        m = OUTSIDE.search(text) or (CONNECTORS.search(text) if kind == "section" else None)
        if m:
            v.fail("cause", f"{where}: explains a move ({m.group(0)!r}) without citing a headline")
    return item


def check(digest: Any, facts: dict[str, Any]) -> Verdict:
    v = Verdict()
    if not isinstance(digest, dict):
        v.fail("shape", "the answer is not a JSON object")
        return v
    headline, sections, watch, sentiment, full = (
        digest.get(k) for k in ("headline", "sections", "watch_next", "sentiment", "full"))
    if not isinstance(headline, str) or not headline.strip() or not isinstance(watch, str) or not watch.strip():
        v.fail("shape", "headline and watch_next must be texts")
    elif not one_line(headline, MAX_LINE) or len(str(headline).split()) > MAX_HEADLINE_WORDS:
        v.fail("headline", f"must be one line of 1–{MAX_HEADLINE_WORDS} words")
    known = [h["id"] for h in facts.get("headlines", [])]  # the headlines a text may cite as its cause
    # every headline the writer scores: the market's and News → AI's (SPEC-0013 REQ-1311; never a cause)
    scored = known + [h["id"] for h in facts.get("ai_headlines", [])]
    texts: list[str] = []

    # the short digest (the Overview card)
    if not isinstance(sections, dict) or set(sections) != set(SECTIONS):
        v.fail("shape", f"sections must be exactly {', '.join(SECTIONS)}")
        sections = sections if isinstance(sections, dict) else {}
    for key in SECTIONS:
        if key in sections:
            block(v, key, sections[key], known, (1, MAX_SENTENCES), MAX_LINE, "section", texts)
    if isinstance(watch, str) and watch.strip() and not one_line(watch, MAX_LINE):
        v.fail("watch_next", "must be one line")
    # the Overview's "Market read": a short Our read, under Our read's rules
    block(v, "market_read", digest.get("market_read"), known, MARKET_READ, MAX_LINE, "read", texts)
    if isinstance(headline, str):
        m = CONNECTORS.search(headline) or OUTSIDE.search(headline) or PATTERN.search(headline)
        if m:
            v.fail("cause", f"headline: explains a move ({m.group(0)!r}); the headline cites no source")

    # the full digest (/markets/digest)
    if not isinstance(full, dict):
        v.fail("shape", "full must be an object with sections, our_read and risks")
        full = {}
    fsec = full.get("sections")
    if not isinstance(fsec, dict) or set(fsec) != set(SECTIONS):
        v.fail("shape", f"full.sections must be exactly {', '.join(SECTIONS)}")
        fsec = fsec if isinstance(fsec, dict) else {}
    for key in SECTIONS:
        if key in fsec:
            block(v, f"full {key}", fsec[key], known, FULL_SENTENCES, MAX_FULL, "section", texts)
    if full:
        block(v, "our_read", full.get("our_read"), known, FULL_SENTENCES, MAX_FULL, "read", texts)
    risks = full.get("risks")
    if not isinstance(risks, list):
        v.fail("shape", "full.risks must be a list")
        risks = []
    elif not RISKS[0] <= len(risks) <= RISKS[1]:
        v.fail("risks", f"must be {RISKS[0]}–{RISKS[1]} items")
    for i, r in enumerate(risks):
        item = block(v, f"risks {i + 1}", r, known, (1, MAX_SENTENCES), MAX_LINE, "read", texts)
        if item is not None and item.get("cause_id") is None and not tokens(item["text"]):
            v.fail("risks", f"risk {i + 1} names no number from the facts and cites no headline")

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
        if sid not in scored:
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
        t = s.get("tones")
        if (not isinstance(t, list) or not all(isinstance(x, dict) and x.get("asset") in TONE_ASSETS
                                                and x.get("label") in LABELS for x in t)
                or len({x["asset"] for x in t}) != len(t)):
            v.fail("sentiment", f"{sid!r}: tones must name each of {', '.join(TONE_ASSETS)} at most once, with a label")
        if not one_line(s.get("reason"), MAX_REASON):
            v.fail("sentiment", f"{sid!r}: reason must be one line of at most {MAX_REASON} characters")
        else:
            reasons.append(s["reason"])
    missing = [k for k in scored if k not in seen]
    if missing:
        v.fail("sentiment ids", f"{len(missing)} headline(s) without a judgement: {', '.join(missing)}")

    ok = allowed(facts)
    for text in [t for t in [headline, *texts, watch, *reasons] if isinstance(t, str)]:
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

# One digest per data date (SPEC-0008 REQ-811): a Regenerate replaces that day's digest in place and its written time
# becomes now; a rejected attempt is kept beside it (one per date) until a good one replaces it.
SQL_DIGEST = (
    "insert into markets.digests (digest_date, status, reason, model, facts_hash, body)"
    " values (%s, %s, %s, %s, %s, %s)"
    " on conflict (digest_date, status) do update set created_at = now(), reason = excluded.reason,"
    " model = excluded.model, facts_hash = excluded.facts_hash, body = excluded.body"
    " returning id"
)
SQL_CLEAR_SENTIMENT = "delete from markets.news_sentiment where digest_id = %s"
SQL_CLEAR_REJECTED = "delete from markets.digests where digest_date = %s and status = 'rejected'"
SQL_SENTIMENT = (
    "insert into markets.news_sentiment (item_link, digest_id, label, confidence, assets, reason)"
    " values (%s, %s, %s, %s, %s, %s)"
)


def data_date(facts: dict[str, Any]) -> dt.date:
    """The market day the digest is about (the newest close); the run's date only if no close is known."""
    return dt.date.fromisoformat(facts.get("close_date") or facts["as_of"])


def store(conn: Any, facts: dict[str, Any], links: dict[str, str], digest: Any, model: str, verdict: Verdict) -> int:
    """A digest with no hard problem is stored with the engine's card numbers (`engine`, ingest/digest_panel.py) and its
    judgements; one that passed only after format problems carries their rule names in `warnings`."""
    good = verdict.rank < 2
    if good:
        digest = {**digest, "engine": digest_panel.build(facts, links, digest)}
        if verdict.rules:
            digest["warnings"] = list(verdict.rules)
    body = json.dumps(digest if digest is not None else {}, ensure_ascii=False)
    status = "ok" if good else "rejected"
    reason = None if good else "; ".join(verdict.problems)[:4000]
    day = data_date(facts)
    with conn.transaction():
        digest_id = conn.execute(SQL_DIGEST, (day, status, reason, model, facts_hash(facts), body)).fetchone()[0]
        if good:
            conn.execute(SQL_CLEAR_SENTIMENT, (digest_id,))
            conn.execute(SQL_CLEAR_REJECTED, (day,))
            for s in digest["sentiment"]:
                conn.execute(
                    SQL_SENTIMENT,
                    (links[s["id"]], digest_id, s["label"], s["confidence"], s["assets"], s["reason"].strip()),
                )
    return digest_id


def judge(digest: Any, facts: dict[str, Any], links: dict[str, str]) -> Verdict:
    verdict = Verdict()
    if digest is None:
        verdict.fail("answer", "no structured answer in Claude's output")
        return verdict
    verdict = check(digest, facts)
    if not verdict.rejects and any(s["id"] not in links for s in digest["sentiment"]):
        verdict.fail("sentiment ids", "a judged headline has no stored link")
    if not verdict.rejects and any(c not in links for c in digest_panel.cited(digest)):
        verdict.fail("cause", "a cited headline has no stored link")
    return verdict


def public_lines(verdict: Verdict) -> list[str]:
    """What the public log may say: rule names, then where and how many — never a word of the digest."""
    return [f"{len(verdict.problems)} problem(s) — {', '.join(verdict.rules)}", *(f"  {c}" for c in verdict.counts)]


def write_feedback(path: str, digest: Any, verdict: Verdict) -> None:
    """For the writer's second attempt (a file on the runner, read by Claude only; never printed or uploaded)."""
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"problems": verdict.problems, "first_answer": digest}, f, ensure_ascii=False, indent=1)


def main(argv: list[str] | None = None) -> int:
    """`facts links exec --feedback FILE`: check the first answer only; on any problem write FILE for the second attempt
    and set the step output `retry=true`. `facts links exec [exec …]`: store the best answer (clean, then format
    problems only — a warning — and the later attempt on a tie) or store it as rejected and exit 1."""
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    args = list(sys.argv[1:] if argv is None else argv)
    feedback = None
    if "--feedback" in args:
        i = args.index("--feedback")
        feedback = args[i + 1] if i + 1 < len(args) else None
        del args[i:i + 2]
    if len(args) < 3 or (feedback is not None and len(args) != 3):
        print("usage: python -m ingest.digest_guard <facts.json> <links.json> <execution file>... [--feedback FILE]")
        return 2
    with open(args[0], encoding="utf-8") as f:
        facts = json.load(f)
    with open(args[1], encoding="utf-8") as f:
        links = json.load(f)
    if feedback is not None:
        digest, _ = read_execution(args[2])
        verdict = judge(digest, facts, links)
        if verdict.ok:
            print("first answer: clean")
            return 0
        write_feedback(feedback, digest, verdict)
        print("first answer: " + "\n".join(public_lines(verdict)) + "\na second attempt gets the list")
        out = os.environ.get("GITHUB_OUTPUT")
        if out:
            with open(out, "a", encoding="utf-8") as f:
                f.write("retry=true\n")
        return 0
    attempts = []
    for n, path in enumerate(args[2:]):
        digest, model = read_execution(path)
        attempts.append((judge(digest, facts, links).rank, -n, digest, model))
    best = min(attempts, key=lambda a: (a[0], a[1]))
    digest, model = best[2], best[3]
    verdict = judge(digest, facts, links)
    url = os.environ.get("INGEST_DATABASE_URL", "").strip()
    if not url:
        print("INGEST_DATABASE_URL is not set")
        return 1
    import psycopg

    with psycopg.connect(url, connect_timeout=20) as conn:
        started = time.monotonic()
        store(conn, facts, links, digest, model, verdict)
        took = time.monotonic() - started
    if verdict.rank < 2:
        cited = len(digest_panel.cited(digest))
        flag = f"; stored with a format warning: {', '.join(verdict.rules)}" if verdict.rules else ""
        print(f"digest stored (attempt {1 - best[1]} of {len(args) - 2}): {len(SECTIONS)} sections,"
              f" {cited} cited causes, {len(digest['sentiment'])} judgements; database write {took:.1f} s{flag}")
        for c in verdict.counts:
            print(f"  {c}")
        return 0
    # rule names and counts only — the problems themselves are stored for the owner
    print("digest rejected and stored as rejected: " + "\n".join(public_lines(verdict)))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
