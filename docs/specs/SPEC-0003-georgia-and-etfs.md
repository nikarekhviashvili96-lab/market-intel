---
id: SPEC-0003
type: spec
title: Economy (Georgia) page from NBG and Geostat; ETF tiles from FMP, owner-only
status: approved
created: 2026-11-29
updated: 2026-11-29
intent: "[[intent]]"
adrs: []
related:
  - "[[SPEC-0002-overview-and-economy-us]]"
  - "[[georgia-sources]]"
  - "[[fred]]"
---

# SPEC-0003: Economy (Georgia), and ETF tiles

One page, written and built in one go at the owner's instruction of 2026-11-29 (maximum autonomy, no stop for
confirmations). It waits for `/approve spec 0003`. Intent: v1 pages "Economy (Georgia)" and the Overview's six ETFs;
goals G1, G2, G4, G9.

## 1. Economy (Georgia) — built

- **REQ-301 Sources as configuration.** Two sources and four registry rows (`core.sources`, `core.series`), no new
  table, role or policy: `nbg` — `NBGPOLICYRATE` (per decision), `NBGGELUSD`, `NBGGELEUR` (daily, GEL per unit);
  `geostat` — `GEOSTATCPIYOY` (monthly, % against the same month a year earlier). Endpoints, layouts and terms:
  [[georgia-sources]].
- **REQ-302 Fetchers.** One module, `ingest/georgia.py`, one fetcher per endpoint (NBG CSV export, NBG decisions
  list, Geostat XLSX read with the standard library). The daily job runs them with the FRED series through the same
  `run()`: same window rules, same append-only rows, one run record per series; any unexpected answer refuses the
  whole answer and keeps earlier data (G4).
- **REQ-303 Sharing.** `geostat` shareable (its terms allow reuse with Geostat named); `nbg` not shareable until the
  owner decides (no reuse terms found) — a viewer's NBG tiles say the data is not available to viewers (G9).
- **REQ-304 Page `/georgia`** (nav "Economy (Georgia)"): four tiles — policy rate, CPI YoY, GEL/USD, GEL/EUR —
  each with value, date, change against the prior observation and a year earlier, and a 1-year sparkline; exchange
  rates with 4 decimals. One chart over 10 years: CPI YoY against the policy rate, the rate drawn as steps (the rate
  in force at each month's end), never as a slope between decisions. Credit lines from the registry.

## 2. ETF tiles — FMP, owner-only (owner, 2026-11-29)

- **REQ-305** Overview tiles for SPY, QQQ, IWM, GLD, TLT, BNO: dividend-adjusted close in dollars, 1D % and 1Y %, a
  1-year sparkline. Source Financial Modeling Prep (`ingest/fmp.py`, one fetcher; key `FMP_API_KEY`): Tiingo free
  forbids storage, Stooq blocks scripts, Alpha Vantage free has no adjusted prices and only 100 days
  ([[georgia-sources]] "ETF prices"). FMP's licence is personal, so source `fmp` is never shareable — a viewer's ETF
  tiles say the data is not available to viewers. Without the key the job skips the ETFs with a note.
- **REQ-306** Y-axis step per series (owner, 2026-11-29): an exchange rate 0.05, rates and percent 0.25 (D-016's
  0.25 / 0.5 / 1 unchanged for them).

## 3. Acceptance criteria

| AC | Given / When / Then | Proved by |
|---|---|---|
| AC-301 | NBG CSV, NBG decisions and Geostat XLSX shaped like the real answers → parsed oldest first; an identical repeated row kept once; a changed layout, a non-number, two values for one date → refused | `tests/test_georgia_parse.py` (`unit`) |
| AC-302 | decisions on irregular dates → a monthly step series, the rate in force at each month's end, never interpolated | `web/tests/transforms.test.ts` (`unit`) |
| AC-303 | the owner opens `/georgia` → four tiles and the chart from stored rows; no outside API is called from the page (G6) | the owner's look after the first ingest run |
| AC-305 | FMP's adjusted EOD list → adjClose by date, oldest first; an error body, another symbol, a non-price, two values for one date → refused; 1D % and 1Y % against the close before and the last close on or before a year earlier | `tests/test_fmp_parse.py`, `web/tests/transforms.test.ts` (`unit`) |
| AC-306 | an exchange-rate range 2.585–2.75 → ticks every 0.05; a rate keeps 0.25 | `web/tests/chart-math.test.ts` (`unit`) |
| AC-304 | a viewer opens `/georgia` → Geostat CPI shown, NBG tiles say not available to viewers | the RLS tests in `tests/db/test_access.py` (source flag), and the owner's look |

## 4. Open

- The owner's decision on sharing `nbg` with viewers; FMP's storage clause read in a browser (§2).
