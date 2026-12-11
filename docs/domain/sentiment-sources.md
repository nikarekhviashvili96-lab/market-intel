---
id: sentiment-sources
type: domain
title: Sentiment gauges — can AAII, CNN Fear & Greed and Cboe put/call be read by a script for free?
status: living
updated: 2026-12-11
related:
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[SPEC-0009-per-asset-sentiment-and-positioning]]"
  - "[[news-and-radar-sources]]"
---

# Sentiment gauges — availability (SPEC-0008 REQ-806)

Availability only, nothing built (owner, 2026-12-11). VIX stays the site's fear gauge (FRED `VIXCLS`). Checked
2026-12-11 by web search. Where a source's terms text was **not** read, this says so: no conclusion below rests on terms
that were not read (L-012).

| Gauge | Free for a script? | Terms | Verdict |
|---|---|---|---|
| AAII Investor Sentiment Survey (weekly bull / neutral / bear %) | **No** for the history: AAII's page says the full weekly history since 1987 is for members (membership about $198–199 a year, two AAII pages disagree). The latest week is shown on the public page, as HTML, with no documented feed. | AAII's terms of use **not read**; the members' history is a paid product. | Not without a membership. Third parties (YCharts) republish it, under their own paid terms (not read). |
| CNN Fear & Greed Index (0–100) | Technically yes: the page loads JSON from an **undocumented** endpoint (`production.dataviz.cnn.io/index/fearandgreed/graphdata`) that third-party tools call, which reportedly refuses requests without browser-like headers. | No API, no published licence for the feed; CNN's site terms **not read**. Scraper vendors put compliance on the user. | Not a source this project can rely on: undocumented, may change or block without notice, and no terms that allow it. |
| Cboe put/call ratios (total, index, equity; daily) | **Yes** for history: Cboe's "Historical Options Data Download" page offers free archives (total from 1995, index and equity from 2003; a volume + put/call archive 2006-11-01 → 2019-10-04). Current days are on the Daily Market Statistics page (HTML). Custom history is Cboe DataShop (paid). | Use is "subject to the Terms and Conditions of Cboe Websites", data given without responsibility for accuracy. The terms (read 2026-12-11, "Last Updated: November 16, 2022") allow viewing, printing and downloading "one copy … for your personal non-commercial use"; otherwise "You may not … copy, reproduce, alter, store … in an electronic retrieval system … display … publish … distribute … without Cboe's prior written consent"; "Use of Cboe Content" adds: "In order to use any Cboe … data … you must receive approval in advance from Cboe." No clause on scripts or scraping. | **Not built** (2026-12-11): a daily script that stores the ratio and shows it on the site needs Cboe's written consent. To use it, the owner would submit Cboe's "Request to Use Cboe Content". |

## CFTC Commitments of Traders (SPEC-0009, built)

Checked 2026-12-11. The CFTC's web policy (<https://www.cftc.gov/webpolicy/index.htm>, read 2026-12-11): "Government
information at the CFTC website is in the public domain"; it "may be freely distributed and copied", and the CFTC asks
for "appropriate acknowledgement". It "does not analyze the data nor make recommendations on it" (COT FAQ). The COT
page (<https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm>): reports are "generally published each
Friday at 3:30 pm Eastern Time (US), using the data from the immediately preceding Tuesday"; holidays can move the
release; "historical data is not updated once published"; API tokens: "Currently, we are not providing tokens to use the
Public Reporting APIs … you should be able to use the API without a token." No numeric rate limit was published; no
separate API terms page was found. The release-schedule page was not read.

API: Socrata, `https://publicreporting.cftc.gov/resource/<dataset>.json`; Traders in Financial Futures — Futures Only
`gpe5-46if`, Legacy — Futures Only `6dca-aqww`. Each code below was queried on 2026-12-11 and returned its market with
a report of 2026-12-01; the S&P 500 contract had 157 weekly reports since 2023-12-01.

| Asset | Contract (CFTC name) | Code | Dataset | Speculators = |
|---|---|---|---|---|
| S&P 500 | E-MINI S&P 500 — CME | 13874A | TFF | leveraged funds |
| Nasdaq-100 | NASDAQ MINI — CME | 209742 | TFF | leveraged funds |
| Gold | GOLD — COMEX | 088691 | Legacy | non-commercial |
| US Treasuries | UST 10Y NOTE — CBOT | 043602 | TFF | leveraged funds |
| US Dollar | USD INDEX — ICE Futures U.S. | 098662 | TFF | leveraged funds |
| Oil | WTI-PHYSICAL — NYMEX | 067651 | Legacy | non-commercial |
| Bitcoin | BITCOIN — CME | 133741 | TFF | leveraged funds |

Caveats: leveraged funds hold large structural shorts in Treasury futures (the cash–futures basis trade), so "net short"
there is not a plain bearish bet; WTI-physical is one of several crude contracts. The site shows the group and contract.

## Prediction markets (SPEC-0009 REQ-905, not built)

Checked 2026-12-11. **Polymarket** terms (<https://polymarket.com/tos>, "Effective as of August 11, 2026", first two
thirds read): users may not "Use any data mining tools, robots, crawlers, or similar data gathering and extraction tools
to scrape" or "Harvest or otherwise collect information … for any unauthorized purpose"; the licence is "personal,
limited, revocable"; access is restricted for residents of listed jurisdictions. The market-data API needs no key
(`gamma-api.polymarket.com`). **Kalshi**: the docs say API use binds to its Developer Agreement; the terms page answered
HTTP 429 and the Developer Agreement was not read; market data needs no key per the docs. Verdict: unclear or not
allowed for a script that stores and shows prices — left out.

## Sources

- AAII, "Investor Sentiment Survey": <https://www.aaii.com/sentimentsurvey>, <https://www.aaii.com/sentiment-survey>
- CNN, "Fear & Greed Index": <https://money.cnn.com/data/fear-and-greed/> (secondary: <https://apify.com/hipersoft/cnn-fear-greed-scraper>, <https://glama.ai/mcp/servers/@ycjcl868/mcp-server-fear-greed/tools/get_fear_greed_index> — tools that call the endpoint)
- Cboe, "Terms and Conditions for Use of Cboe Websites": <https://www.cboe.com/terms>; "Use of Cboe Content": <https://www.cboe.com/use-of-content> (both read 2026-12-11)
- Cboe, "Historical Options Data Download": <https://www.cboe.com/us/options/market_statistics/historical_data/>; "Daily Market Statistics": <https://www.cboe.com/markets/us/options/market-statistics/daily/>
- Secondary: YCharts' republished series (<https://ycharts.com/indicators/cboe_equity_put_call_ratio>, <https://ycharts.com/indicators/investor_sentiment_bullish>)
