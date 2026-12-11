---
id: sentiment-sources
type: domain
title: Sentiment gauges — can AAII, CNN Fear & Greed and Cboe put/call be read by a script for free?
status: living
updated: 2026-12-11
related:
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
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

## Sources

- AAII, "Investor Sentiment Survey": <https://www.aaii.com/sentimentsurvey>, <https://www.aaii.com/sentiment-survey>
- CNN, "Fear & Greed Index": <https://money.cnn.com/data/fear-and-greed/> (secondary: <https://apify.com/hipersoft/cnn-fear-greed-scraper>, <https://glama.ai/mcp/servers/@ycjcl868/mcp-server-fear-greed/tools/get_fear_greed_index> — tools that call the endpoint)
- Cboe, "Terms and Conditions for Use of Cboe Websites": <https://www.cboe.com/terms>; "Use of Cboe Content": <https://www.cboe.com/use-of-content> (both read 2026-12-11)
- Cboe, "Historical Options Data Download": <https://www.cboe.com/us/options/market_statistics/historical_data/>; "Daily Market Statistics": <https://www.cboe.com/markets/us/options/market-statistics/daily/>
- Secondary: YCharts' republished series (<https://ycharts.com/indicators/cboe_equity_put_call_ratio>, <https://ycharts.com/indicators/investor_sentiment_bullish>)
