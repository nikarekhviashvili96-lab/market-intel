# Design leftovers, 2026-12-27 (D-697)

Measured on the production build against the browser tests' sample data (`web/e2e/fake-supabase.ts`), never the live
site. The measuring script is `web/e2e/design-leftovers-shots.spec.ts`; it runs only on request:
`LEFTOVERS=1 ./node_modules/.bin/playwright test design-leftovers-shots` from `web/`.

## 1. The heights of the controls — measured, nothing changed

The owner decides whether the controls change; this pull request changes none of them. The heights are the box of the
control itself (the link, button or field), in px, over 14 pages: Today, Markets, Georgia, News, Radar, Newsletter,
Watchlist, Portfolios, Analytics (Overview, Scenarios, Planning), a series page, a company page and the password page.

| Kind of control | 1440 px | 375 px (phone) | Under 44 px on the phone |
|---|---|---|---|
| Menu item (News, Markets, Economy, Regulatory, Portfolio) | 38 | 44 | no |
| Tab — a section's row (Overview / Digest / Weekly; the countries; Watchlist / Portfolios / Analytics; Radar / Newsletter; News regions) | 36 | 44 | no |
| Tab — the Analytics views and the 1Y / 3Y / 5Y window | 36 | 44 | no |
| Chip — News categories, Radar themes, the Category / Sentiment switch | 32 | 44 | no |
| Chip — the period and view pickers of a chart (1M … 10Y; Tickers / All / Portfolio) | 36 | 44 | no |
| Radar's institution tiles | 64–81.5 | 64–81.5 | no |
| Page numbers of a list | 36 | 44 | no |
| Button (New, Rename, Add, Add lot, Sell, Generate, Factsheet, the theme switch …) | 32–44 (most 40 or 44; two of 20.8 px were not identified) | 44 | no |
| Button — the tone label beside a headline that opens its reason ("Bullish: …", "Bearish: …", "Neutral: …") | 20 | 20 | **yes** — 3 seen (Today, News) |
| Button — the round "i" beside Alpha, Beta, Tracking error, Information ratio | 24 | 24 | **yes** — 4 (Analytics) |
| Input (text, number, date) | 36–40 | 44 | no |
| Select | 34–40 | 44 | no |
| Footer links (Change password, Sign out) | 44 | 44 | no |

Also under 44 px on the phone are links that stand inside a line of text or a row, where the box measured is the
text's own and the row around it may be taller (not measured as a tap target here):

- a headline in a list (News, Radar, Georgia's news, Markets' latest headlines): 38.5–42 px;
- a ticker in the Watchlist and Holdings tables (VOO, MSFT …): 20 px;
- "See the limits" in the Analytics warning line: 18 px; a company's website on its page: 18 px; the digest's
  "Source: …" link on Markets: 24 px.

At 1440 px nothing is held to 44 px by the design order ("targets at least 44 px" is its rule for the phone).

## 2. Skeletons against loaded pages — measured, nothing changed

The height of `<main>` in px while the first skeleton shows (database slowed by 1.2 s per read) and once the data is in.
A page's skeleton is a rough stand-in of about one screen, so every page grows when its data arrives; the footer under
it moves by the difference. Matching each block's placeholder to its card is a piece of work of its own, block by
block, and was not started in this pull request.

| Page | 375: skeleton | 375: data | 1440: skeleton | 1440: data |
|---|---|---|---|---|
| Today | 2268 | 4097 | 1542 | 2348 |
| Markets | 2546 | 8729 | 930 | 4028 |
| United States | 1362 | 1271 | 928 | 787 |
| Georgia | 2250 | 3799 | 1432 | 2098 |
| News | 794 | 2289 | 750 | 1301 |
| Radar | 1602 | 2486 | 790 | 1614 |
| Digest | 1058 | 7595 | 1058 | 3489 |
| Watchlist | 510 | 1002 | 510 | 843 |
| Portfolios | 1278 | 3559 | 894 | 2877 |
| Analytics | 1002 | 3707 | 574 | 2492 |
| Factsheet | 1278 | 2020 | 894 | 1494 |
| A series page | 434 | 999 | 436 | 825 |
| A company page | 1534 | 4126 | 768 | 2184 |

The United States page is the only one whose skeleton is taller than its data (with the sample data, which has few US
series). The largest gaps are Markets, Digest, Analytics, Portfolios and the company page.

## 3. Tables on a phone

Stress tests (both of its tables), custom shocks, the factsheet's Performance table, the Watchlist and Holdings now
show a narrow fade on the card's right edge while more of the table lies to the right; it goes away at the end of the
scroll (`web/app/components/ScrollHint.tsx`, checked by `web/e2e/table-scroll-hint.spec.ts`).
Other tables that scroll inside their card and have no such sign yet: the factsheet's monthly returns, the Sales list
and Closed positions, and the Analytics tables (correlation, decomposition, drawdowns, exposures, fee impact,
holdings over the window, IPS, performance, planner, rebalancer, what-if).
