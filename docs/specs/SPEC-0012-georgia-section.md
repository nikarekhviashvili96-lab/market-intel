---
id: SPEC-0012
type: spec
title: Georgia section — Pension Fund of Georgia, Geostat unemployment and GDP, Georgia news by region
status: approved
created: 2026-12-12
updated: 2026-12-12
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
related:
  - "[[SPEC-0003-georgia-and-etfs]]"
  - "[[SPEC-0004-prices-news-radar]]"
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[georgia-sources]]"
---

# SPEC-0012: Georgia section

At the owner's instruction of 2026-12-12 (batch Phase 3): the Pension Fund of Georgia's figures, two more Geostat
series, Georgia news from several outlets, and one Georgia page that brings them together. Sources, endpoints, layouts
and terms: [[georgia-sources]] (checked 2026-12-12). Every number is a source's published figure or plain arithmetic
on it in code; no model produces a number; anything missing shows "—" or a note.

## 1. Data

- **REQ-1201 Pension Fund — daily.** The fund's public JSON API behind pensions.ge: total net assets (GEL, from
  2019-01-08; the launch day's 0 left out) and each portfolio's unit price (Conservative from 2019-01-07, Balanced and
  Dynamic from 2023-08-07), by the Tbilisi date. Registry rows `PFGNAV`, `PFGUNITCONS`, `PFGUNITBAL`, `PFGUNITDYN`.
- **REQ-1202 Pension Fund — monthly.** Participants, beneficiaries and pensions paid out (cumulative, GEL), read with
  plain patterns from the fund's monthly Georgian "statistical data" news items — the only place they are published;
  history from October 2023 (37 months on 2026-12-12). An item without the participants sentence is not a statistics
  item; if the newest candidate stops reading as one, the run fails. Registry rows `PFGPARTICIPANTS`,
  `PFGBENEFICIARIES`, `PFGPAIDOUT`.
- **Not ingested (no machine-readable figure):** the fund's cumulative investment income (published only rounded in
  prose: "approached 3.0 billion"), and its own monthly, YTD and since-inception returns, nominal and real (prose only,
  wording changes month to month; monthly PDF reports per portfolio, which would need a PDF library). The page works
  returns out from the unit price instead (REQ-1208).
- **REQ-1203 Geostat.** The annual unemployment rate (Labour Force Indicators XLSX, 1998–2025) and quarterly real GDP
  growth year on year (Real GDP Growth XLSX, 2011 Q1 onward, index − 100); each link read off its category page.
  Registry rows `GEOSTATUNEMP` (frequency `Annual`), `GEOSTATGDPYOY` (`Quarterly`).
- **REQ-1204 Access.** Source `pfg` is shareable (the owner's instruction: shareable unless the terms say otherwise;
  the fund publishes none). The five news outlets are owner-only (D-026). No new role, grant or policy; the job writes
  as `ingest_writer` through the existing grants (ADR-0101).

## 2. Georgia news

- **REQ-1205 Sources and storage.** Free RSS from 1TV (English), OC Media and JAMnews (English, items tagged
  "Georgia" only), Netgazeti (Georgian, its 10 newest per run) and Forbes Georgia (Georgian; partner content
  dropped), stored in `markets.feed_items` as `kind = 'news'` with a new column `region` = `georgia` (existing rows and
  Finnhub `global`). The column takes any lower-case word, so a later region needs no migration. The AI digest keeps
  reading global news only.
- **REQ-1206 Topics and filter.** Keyword rules, no model, English and Georgian stems: Economy & finance, Banking,
  Politics, Business, Other (first match wins). The lifestyle filter of D-041 drops the same headlines as for Finnhub.
- **REQ-1207 News page.** A region switch at the top — Global, Georgia — in the address (`?region=georgia`; Global is
  the bare `/markets/news`); category chips and the donut keep it. Georgia shows the same cards, chips and donut, and
  the count per outlet where Global shows the Market Snapshot.

## 3. Georgia page

- **REQ-1208** `/markets/georgia`, in order: NBG (policy rate, GEL/USD, GEL/EUR) → Geostat (CPI YoY, unemployment, real
  GDP YoY, and the inflation-vs-policy-rate chart) → Pension Fund (net assets; each portfolio's YTD return, its last
  month and its yearly rate since start, worked out from the unit price; participants; one chart of the three unit
  prices, weekly) → the latest five Georgia headlines, linking to News → Georgia. The Overview's tile style.

## 4. Acceptance

| AC | Given / When / Then | Proven by |
|---|---|---|
| AC-1201 | Each new source's saved real answer parses to the expected values; a changed answer is refused | `tests/test_georgia_section_parse.py`, `tests/test_georgia_feeds_parse.py` |
| AC-1202 | Georgia items are stored with region `georgia`; a region that is not a lower-case word is refused; the registry rows and sharing flags are as above | `tests/db/test_georgia_section.py` (CI) |
| AC-1203 | The Georgia page shows its six sections in order, 3 + 3 + 5 tiles, a 3-line pension chart and 5 headlines, at 375 and 1440 px, light and dark, without sideways scroll or axe violations | `web/e2e/georgia.spec.ts` |
| AC-1204 | News → Georgia: the switch marks Georgia, the chips keep the region, Global returns the market news | `web/e2e/georgia.spec.ts`; `web/tests/georgia-section.test.ts` |
| AC-1205 | Topics, region addresses and the tile arithmetic (YTD, 1M, since start p.a., lari and people formats) | `web/tests/georgia-section.test.ts` |

## Open

- The editorial balance: only one outlet with a working feed (1TV, the public broadcaster) is seen as close to the
  government; Imedi, POSTV, Rustavi 2, Interpressnews and Agenda.ge publish no working feed, and Civil.ge's robots.txt
  disallows every crawler but a few named ones ([[georgia-sources]]). The owner may name another outlet.
