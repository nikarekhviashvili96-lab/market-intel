---
id: SPEC-0009
type: spec
title: What the market thinks — per-asset news tone and CFTC positioning
status: approved
created: 2026-12-11
updated: 2026-12-11
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
related:
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[sentiment-sources]]"
---

# SPEC-0009: What the market thinks (per-asset sentiment)

At the owner's instruction of 2026-12-11 ("one short SPEC for the new sources (CFTC, prediction markets)"). It adds one
public data source, the CFTC's Commitments of Traders, and decides against prediction markets. Every number is the
engine's; no model asserts a crowd mood. Built in the same PR; it waits for `/approve spec 0009`.

## 1. Requirements

- **REQ-901 CFTC Commitments of Traders.** The daily `ingest` run (`ingest/cot.py`) reads the CFTC Public Reporting
  API (no key) for one contract per asset and stores each weekly report it has not seen in `markets.cot_positions`
  (long and short of the trader group that stands for speculators; append-only; written and read by `ingest_writer`
  only, so the site shows it only through the owner-only digest). One run record, source `cftc`. A failure is a note,
  never a failed job. Contracts and groups: [[sentiment-sources]].
- **REQ-902 Positioning, by the engine.** For each asset the digest's facts carry the net position (long − short), its
  percentile among the last 156 weekly reports (3 years), the change from the week before and the report date
  (`ingest/digest_facts.py` `positioning`). The writer may use these numbers in Our read and the risks, naming the date;
  the guard checks them like every other number.
- **REQ-903 News tone per asset, no extra Claude call.** From the day's AI-scored headlines (SPEC-0008's judgements),
  a headline counts for an asset when its title matches the asset's keyword rule or the judgement lists one of its
  tickers (`ingest/digest_panel.py` `ASSETS`). Tone: net = (bullish − bearish) / tagged × 100; Bullish at +20 or more,
  Bearish at −20 or less, otherwise Neutral; "—" under 3 tagged headlines. Overall: ▲ when the tone is Bullish and
  speculators are net long, ▼ when Bearish and net short, "Mixed" when both exist and disagree, "—" when one is missing.
- **REQ-904 Display.** /markets/digest: seven cards (S&P 500, Nasdaq-100, Gold, US Treasuries, US Dollar, Oil,
  Bitcoin) with news tone and count, "Speculators net long/short N contracts", the percentile over 3 years, the change
  from last week and "as of" the report date, the trader group and contract, and the overall. The Overview: one compact
  strip of the seven overall signals. Each card says the tone is labelled for US markets as a whole, not for the asset.
- **REQ-905 Prediction markets: not built.** Polymarket's terms (effective 2026-08-11) forbid "data mining tools,
  robots, crawlers, or similar data gathering and extraction tools" and harvesting "for any unauthorized purpose", and
  restrict use from some jurisdictions; Kalshi's terms and Developer Agreement could not be read (HTTP 429). The terms
  are unclear or do not allow it, so no "Crowd odds" box (the owner's rule for this case).

## 2. Acceptance criteria

- **AC-901** (REQ-901) Parser tests on rows copied from a live answer: both datasets parse; another contract's row, a
  missing field and a non-number fail loudly; the query names one contract and a start date; seven contracts in two
  datasets; a run stores every contract, then one run record. Database test (CI): the job inserts and reads, nobody
  updates or deletes, `anon`, `authenticated` and `ai_reader` read nothing.
- **AC-902** (REQ-902) Facts tests: net, side, percentile over 156 weeks, weekly change and texts; one report gives
  none; the numbers reach the facts and the guard accepts them.
- **AC-903** (REQ-903) Panel tests: tagging by title and by ticker; "—" under 3; the overall arrow only on agreement.
- **AC-904** (REQ-904) Playwright at 375 and 1440 px, light and dark, made-up samples: seven cards on the page with
  positioning text; the strip on the Overview with ▲, ▼, Mixed and —.

## 3. Out of scope

Per-asset labels from Claude (the tone uses the US-market label of each headline); disaggregated "managed money"
categories; Cboe put/call (written consent needed, [[sentiment-sources]]); prediction markets (REQ-905).
