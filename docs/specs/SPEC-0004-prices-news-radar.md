---
id: SPEC-0004
type: spec
title: Markets section — ETF prices from Yahoo Finance, News from Finnhub, Regulatory Radar from regulators' feeds
status: approved
created: 2026-11-29
updated: 2026-11-29
intent: "[[intent]]"
adrs: []
related:
  - "[[SPEC-0003-georgia-and-etfs]]"
  - "[[news-and-radar-sources]]"
---

# SPEC-0004: Markets section, Yahoo prices, News, Radar

New sources only; the navigation and the page layout are the owner's decisions of 2026-11-29 and are recorded here
in one line each. Written and built in one go at the owner's instruction (one PR). It waits for `/approve spec 0004`.
Sources, endpoints and terms: [[news-and-radar-sources]].

## 1. Requirements

- **REQ-400 Navigation (owner).** Top nav = sections (today only Markets); Markets has sub-tabs Overview · US Economy
  · Georgia · News · Radar, each its own route under `/markets/…`; `/`, `/economy`, `/georgia` redirect there;
  `/series/<id>` unchanged.
- **REQ-401 One price adapter (D-033).** `ingest/prices.py`: a `PriceSource` interface; Yahoo Finance (`yfinance`) is
  the primary — every symbol in one batch call, one retry for what is missing; FMP is the fallback per symbol. Rows
  keep the source they came from.
- **REQ-402 Prices never fail the job.** A symbol neither source gave is recorded as a failed run with a note
  (`Prices:`), and the job still exits 0.
- **REQ-403 Six ETF tiles.** SPY, QQQ, IWM, GLD, TLT, BNO back on Overview (price, 1D %, 1Y %, 1-year sparkline);
  13 months of history (as SPEC-0003's FMP rule). Source `yahoo`, owner-only, personal use.
- **REQ-404 Five facts only.** News and Radar store title, link, source, category and date — never a summary, body or
  image — in `markets.feed_items` (append-only, one row per link, RLS as observations). Every new source owner-only
  (D-026).
- **REQ-405 Feeds are data.** RSS 2.0, RSS 1.0 and Atom are parsed without entity expansion (a feed declaring
  entities is refused); only http(s) links are kept; no scraping.
- **REQ-406 News.** Finnhub general market news (free tier, `FINNHUB_API_KEY`; without it News is skipped with a
  note): headline link, source, category pill, time ago, newest first.
- **REQ-407 Radar.** BIS, FSB, ECB, EBA, Fed, Bank of England from their own feeds; filter by regulator; newest first;
  a regulator whose last update failed is named under the filter. The National Bank of Georgia publishes no feed
  (checked 2026-11-29) and is left out. A failed feed never fails the job.
- **REQ-408 Small fix (owner).** On a phone the policy-rate change reads "vs prior: 0 bp".

## 2. Acceptance criteria

| AC | Given → then | Verified by |
|---|---|---|
| AC-401 | Yahoo misses a symbol → one retry for it only; Yahoo down → FMP per symbol; neither → a `Prices:` note, not a failure; a frame column → adjusted closes by date, NaN skipped, non-positive refused | `tests/test_prices.py` (`unit`) |
| AC-404 | RSS 2.0 (CDATA, byte-order mark, "Z" zone), RSS 1.0, Atom → title, link, date in UTC; an item without one skipped; HTML, garbage, an entity declaration, no items → refused | `tests/test_feeds_parse.py` (`unit`) |
| AC-406 | Finnhub list → five facts; an error object or an unusable list → refused; an empty list → no news | `tests/test_feeds_parse.py` (`unit`) |
| AC-400 | `/`, `/economy`, `/georgia` → redirected; sub-tabs on one line, scrolling sideways at 375 px | the local build (2026-11-29) and the owner's look |
| AC-407 | the owner opens News and Radar after the first run → items from stored rows; no outside call from the page | the owner's look after the first ingest run |

## 3. Known limits

- Yahoo Finance has no public API terms for this use: personal use only; if it throttles the runner, FMP covers SPY
  only (D-032's plan) and the other tiles go stale with a note.
- Adjusted closes older than the re-fetch window are not re-adjusted after a dividend (append-only rows).
