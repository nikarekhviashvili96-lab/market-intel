---
id: SPEC-0008
type: spec
title: AI Digest and news sentiment — Claude writes the words, the engine every number
status: draft
created: 2026-12-11
updated: 2026-12-11
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
related:
  - "[[SPEC-0002-overview-and-economy-us]]"
  - "[[SPEC-0004-prices-news-radar]]"
---

# SPEC-0008: AI Digest and news sentiment (v6a)

At the owner's instruction of 2026-12-11 ("v6a AI Digest + news sentiment; new tables and a new workflow → one short
SPEC, then one PR"). It brings forward one piece of intent §5 phase 6 (AI Digest) and holds to intent §6 principle 4:
**the engine computes every number; Claude only writes the words around them.** Built in the same PR as the spec; it
waits for `/approve spec 0008`.

## 1. Requirements

- **REQ-801 Facts.** `ingest/digest_facts.py` (Python, tested) builds `facts.json` from the database after the daily
  ingest: the 1D / 1W / 1M moves of every Overview series (the six ETFs and VIX; Fed funds, 3M, 2Y, 10Y, 30Y and the
  2s10s spread; GEL per USD and per EUR), each with its formatted text (`1.23%`, `23 bp`, `4.31`); notable moves
  (|z| > 2 of the latest daily change against the last year's daily changes); macro releases stored since the last
  digest (US CPI, payrolls, unemployment, Fed funds, NBG policy rate, Geostat CPI); the 20 newest News headlines (id,
  title, source, category) and the Radar items stored since the last digest. It reads only a fixed list of public
  series and `markets.feed_items` — never a portfolio, watchlist or owner-only ticker.
- **REQ-802 Writer.** `.github/workflows/digest.yml` runs after a successful `ingest` run (`workflow_run`) and on
  manual dispatch, with `anthropics/claude-code-action` (pinned by commit) and the secret `CLAUDE_CODE_OAUTH_TOKEN`
  (the owner's subscription, no API key). Claude's only tool is reading `facts.json`; its answer is structured output
  (JSON schema): a headline (≤ 12 words); four sections — equities, rates_fx, commodities, macro — each one or two
  sentences with a `cause_id` (the id of the facts headline that states the cause, or null); one "watch next" line;
  and for each headline id: Bullish / Neutral / Bearish, confidence 0–1, affected assets, a one-line reason (redesign,
  owner 2026-12-11; it replaced the 4–6 bullets). The repository and its logs are public: full output and the step
  summary stay off; the log shows counts only.
- **REQ-807 Content rules** (owner, 2026-12-11, after the first live digest explained a move with "a hawkish Fed
  outlook dented its appeal" and no source). No invented causes: a section explains a move only by citing a facts
  headline in `cause_id`; otherwise it describes the move. No double sign: the facts carry unsigned `abs_text` beside
  each signed move, and the writer writes "fell 2.93%" or "−2.93%", never both. No statistics jargon ("z-score",
  "sigma", "standard deviation"): an unusual move is flagged by the layout. The facts carry the data date
  (`close_date`, the newest ETF close), breadth (how many of the Overview's daily tiles rose) and the VIX band.
- **REQ-803 Guard.** `ingest/digest_guard.py` (Python, tested): every number in the digest's text must equal a number
  in `facts.json` after formatting (`1.23%`, `23 bp`, `4.31`; an explicit sign must match too); the JSON must validate
  (lengths, labels, confidence range); every headline id must exist and be judged once; a `cause_id` must be a
  headline id; causal wording without a cited headline, a direction word before a signed number, and statistics
  jargon are each rejected (REQ-807). A good digest is stored with the engine's card numbers under `body.engine`
  (`ingest/digest_panel.py`). On failure: the digest is
  stored with `status = rejected` and the reason, the site keeps the last good digest, and the run fails (GitHub
  emails the owner).
- **REQ-804 Storage.** `markets.digests (id, digest_date, created_at, status ok | rejected, reason, model, facts_hash,
  body jsonb)` and `markets.news_sentiment (item_link → feed_items, digest_id → digests, label, confidence, assets,
  reason)`. Append-only; row-level security: the owner reads (a viewer, no role and `anon` get nothing), the job role
  (`ingest_writer`) inserts and reads, the AI role reads nothing and writes nothing.
- **REQ-805 UI.** Overview top, and the same on `/markets/digest` (the good digests by date, newest first): the
  headline, "Close of <date> · written <time> Tbilisi", a link to the archive; four boxes (Equities · Rates & FX ·
  Commodities · Macro, 2×2 on a desktop, one column on a phone), each with 2–4 engine mini tiles (value, day change
  with an arrow, an "Unusual move" badge) and the AI's sentences, a cited cause as a small link to its headline; a
  full-width market sentiment box — VIX on a band gauge (calm < 15, normal 15–20, elevated 20–30, stress > 30, labelled
  as our convention), the AI-scored headlines' Bullish / Neutral / Bearish bar with counts and net score (engine) and
  the top three bullish and bearish headlines, breadth ("7 of 13 up"); "watch next" as a callout; light and dark. The
  Cboe put/call ratio is left out: Cboe's terms ask for prior written consent to store or display its data
  ([[sentiment-sources]]). News: each card
  with a sentiment has a chip (Bullish / Neutral / Bearish) whose hover / focus shows the reason; the donut switches
  between category and sentiment (`?d=sentiment`).
- **REQ-806 Sentiment gauges** — availability only, no build: whether the AAII survey, CNN Fear & Greed and the CBOE
  put/call ratio can be read by a script for free and on what terms, in `docs/domain/sentiment-sources.md`. VIX stays.

## 2. Acceptance criteria

- **AC-801** (REQ-801) Unit tests on a fixture database answer: moves and their texts, a |z| > 2 move flagged, a
  release found since the last digest, 20 headlines; a test that the facts never name a portfolio, watchlist or
  owner-only ticker and that the builder's SQL reads none of those tables.
- **AC-802** (REQ-803) Unit tests: a good digest passes; a made-up number is rejected with its token named; a wrong
  sign, an unknown headline id, a missing judgement, 13 words and a missing section are each rejected; so are an
  unknown `cause_id`, a cause without a cited headline, a double sign ("fell -2.93%") and "z-score" (REQ-807).
- **AC-803** (REQ-804) Database tests (CI): the owner reads both tables; a viewer, no role, `anon` and `ai_reader`
  read 0 rows and cannot write; `ingest_writer` inserts; nobody updates or deletes.
- **AC-804** (REQ-802, REQ-803) One manual dispatch on live: the run is green, its log shows counts only, and the
  Overview card shows the stored digest.
- **AC-805** (REQ-805) Playwright at 375 and 1440 px with made-up sample data: the digest card, the archive, a
  sentiment chip with its reason, the donut in both modes; no sideways scroll.

## 3. Out of scope

Portfolio-aware text; Telegram; building the sentiment gauges; any number written by the model.
