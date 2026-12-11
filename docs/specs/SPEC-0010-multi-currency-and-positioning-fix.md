---
id: SPEC-0010
type: spec
title: Any market, any currency — tickers in their own currency, official FX to USD; and the positioning fix
status: approved
created: 2026-12-11
updated: 2026-12-11
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
related:
  - "[[SPEC-0005-portfolio-and-watchlist]]"
  - "[[SPEC-0007-wm-analytics]]"
  - "[[SPEC-0009-per-asset-sentiment-and-positioning]]"
  - "[[georgia-sources]]"
---

# SPEC-0010: Any market, any currency (v2.1) — and the positioning fix

At the owner's instruction of 2026-12-11: fix "What the market thinks" first, then accept any Yahoo ticker from any
market (BGEO.L, ASML.AS, 7203.T), show it in its own currency and convert to USD at official rates. SPEC-0009 is
approved and frozen, so its change is written here (§1). Every number is the engine's; no model converts money.

## 1. Positioning and per-asset tone (amends SPEC-0009 REQ-902, REQ-903)

- **REQ-1001 Direction from the percentile.** Positioning's direction is where the net position sits among the last
  156 weekly reports, never its sign: above the 70th percentile "crowded long", below the 30th "crowded short",
  otherwise "neutral" (facts `crowding`, `crowding_text`). Leveraged funds are structurally short Treasury futures (the
  basis trade), so the sign says nothing there. The card still shows the net position as a fact.
- **REQ-1002 News tone per asset, same call.** The scorer that labels each headline (SPEC-0008) also returns, in the
  same call, a label for each tracked asset the headline bears on (`tones`: SPX, NDX, GOLD, UST, USD, OIL, BTC; for
  Treasuries Bullish means prices up, yields down). The asset card counts those labels, not the headline's
  market-wide one; the keyword rule is gone. The guard rejects an unknown asset, a label outside the three, an asset
  named twice, or a judgement without `tones`.
- **REQ-1003 Overall.** ▲ when the asset's tone is Bullish and positioning is crowded long; ▼ when Bearish and crowded
  short; "Neutral" when both are neutral; otherwise "Mixed"; "—" when one is missing.

## 2. Any ticker, its own currency

- **REQ-1011 Tickers.** Stocks, ETFs and mutual funds on any exchange in any currency are accepted; indices (`^FTSE`)
  in the Watchlist only, never in a portfolio; crypto, currency pairs, futures and options are still refused. Each
  ticker's Yahoo quote currency and exchange are stored with it (`core.series.quote_currency`, `currency`,
  `exchange`, `instrument_type`).
- **REQ-1012 Minor units.** Yahoo quotes some markets in minor units: GBp / GBX (pence), ZAc (South African cents), ILA
  (agorot). Prices and the 52-week range are divided by 100 at ingest and stored in major units (GBP, ZAR, ILS);
  market cap is already in major units (seen 2026-12-11: BGEO.L 12,420 GBp close, market cap 5,327,680,512 GBP). The
  site's first-look preview divides the same way.
- **REQ-1013 Official FX.** USD per unit of X = (GEL per X) / (GEL per USD), both from the National Bank of Georgia's
  official rates (`NBGGEL<X>`), one shareable registry series per currency held, 10 years of history, fetched daily.
  NBG sets a rate on day D and it applies from D+1 (`ValidFromDate`; Friday's rate holds over the weekend and Monday
  — [[georgia-sources]]); rates are stored on the day they apply from, and a price on date P is converted at the rate
  in force on P (the last one applying on or before P). A currency NBG does not publish (it lists 42, e.g. no MXN) uses
  the ECB's euro reference rate: USD per X = (USD per EUR) / (X per EUR), dated the day the ECB publishes it.
- **REQ-1014 Watchlist.** Price and day change in the ticker's currency with its code (£126.70, ¥3,365, €1,186.00),
  plus a USD value column; market cap in local currency and in USD.
- **REQ-1015 Portfolios.** A lot is entered in the ticker's currency (the form names it). Cost in USD at the rate in
  force on the buy date; value in USD at the latest rate. Per holding: local return (price), FX return (the
  currency against USD over the same lots) and USD return, with (1 + USD) = (1 + local) × (1 + FX). Portfolio totals,
  day change, weights and the performance line in USD.
- **REQ-1016 Analytics in USD.** Every return is a USD return (local close × the rate in force that day). Dates are
  aligned on the union of trading days, each market's last close carried forward over its own holidays, so a London
  or US holiday drops no day; the page says markets close at different times. New asset classes with USD-listed
  benchmark ETFs: UK equity (EWU), developed ex-US (EFA), Japan (EWJ); Europe (IEUR) and EM (IEMG) stay. The default
  class comes from Yahoo's country, then the exchange; the owner's override still wins. The three ETFs are registered
  and backfilled (10 years).

## 3. Acceptance criteria

- **AC-1001** (REQ-1001–1003) Tests: Treasuries net short at the 50th percentile → "neutral", and with Bearish news →
  "Mixed"; one headline Bullish for stocks and Bearish for bonds counts on each side; the 70 / 30 edges; the guard's
  four rejections. Playwright: "Positioning: Neutral" on a net-short card at the 31st percentile.
- **AC-1011** (REQ-1011) Ticker-check tests: GBp stock, EUR stock, JPY stock accepted with currency and exchange; an
  index accepted for the Watchlist and refused for a lot; crypto refused.
- **AC-1012** (REQ-1012) Tests: BGEO.L at 12,670 GBX stores 126.70 GBP; ZAc and ILA likewise; USD untouched.
- **AC-1013** (REQ-1013) Tests: the GBP→USD cross from two NBG rates; the rate in force on a Monday is Friday's
  set-on rate (valid from Saturday); a price before the first rate has no USD value; the ECB cross for MXN.
- **AC-1014** (REQ-1016) Tests: union alignment keeps a London-holiday date for a US ticker and carries the London
  close forward; the old inner join would have dropped it.
- **AC-1015** (REQ-1014–1016) A mixed USD + GBP demo portfolio checked by hand (written in the PR); Playwright at 375
  and 1440 px with made-up samples: £ prices and the USD column on the Watchlist, local / FX / USD returns on
  Portfolios, the closing-times note on Analytics.

## 4. Out of scope

Intraday FX; hedged returns; dividends in another currency than the price (prices are adjusted closes); crypto;
a currency neither NBG nor the ECB publishes (refused with a plain message).
