---
id: georgia-sources
type: domain
title: Georgia data sources — NBG, Geostat, the Pension Fund of Georgia, Georgia news feeds; and the ETF price source check
status: living
updated: 2026-12-25
related:
  - "[[SPEC-0003-georgia-and-etfs]]"
  - "[[SPEC-0012-georgia-section]]"
  - "[[fred]]"
---

# Georgia data sources (and the ETF price source)

Checked 2026-11-29 by fetching each URL below (HTTP status and a sample answer seen). Re-verify before relying on a
fact that has changed hands since.

## National Bank of Georgia (NBG) — official exchange rates

- One date (JSON): `https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/en/json/?currencies=USD&date=YYYY-MM-DD`
  — an array with `{date, currencies: [{code, quantity, rateFormated, diffFormated, rate, name, diff, date,
  validFromDate}]}`. It takes no date range: `start`/`end`, `startDate`/`endDate` and `dateFrom`/`dateTo` all return
  only the latest day.
- A date range (CSV), the export the site's own page uses (found in its scripts as
  `url_monetary_policy_currency_current_export_csv`):
  `https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/export/csv?currencies=USD&start=YYYY-MM-DD&end=YYYY-MM-DD`
  — header `Code,Quantity,Rate,Diff,Name,Date,ValidFromDate`, dates `M/D/YYYY`, newest first, `Name` in Georgian.
  `Date` is the day the rate was set, `ValidFromDate` the day it applies to. 10 years for USD: 3,050 rows in one answer.
- The export repeats a row now and then: USD on 2021-12-17 appears twice, identical. An identical repeat is kept once;
  two different values for one date refuse the answer (ingest/georgia.py).
- Values seen: USD 2.5911 and EUR 2.8406 valid from 2026-11-28.
- **Effective date (checked 2026-12-11, GBP export 2026-11-24 … 2026-12-10).** A rate is set on a business day D
  (`Date`; the JSON's `date` is 2026-12-11T17:01Z, i.e. about 21:00 Tbilisi) and applies from D+1 (`ValidFromDate`).
  Friday's rate (set 12/4/2026) is valid from Saturday 12/5 and stays in force until Monday's rate (set 12/7) applies
  on Tuesday 12/8: there is no row valid from Sunday or Monday. So the rate in force on a date P is the last row with
  `ValidFromDate` ≤ P; ingest stores each rate on its `ValidFromDate` (SPEC-0010 REQ-1013).
- **Currencies (checked 2026-12-11, the JSON without `currencies=`):** 42 — AED/10 AMD/1000 AUD BRL BYN CAD CHF
  CNY/10 CZK/10 DKK/10 EGP/10 EUR GBP HKD/10 HUF/100 ILS/10 INR/100 IRR/10000 ISK/100 JPY/100 KGS/100 KRW/1000 KWD
  KZT/100 MDL/10 NOK/10 NZD PLN/10 QAR/10 RON/10 RSD/100 RUB/100 SEK/10 SGD TJS/10 TMT/10 TRY UAH/10 USD UZS/1000
  ZAR/10 (code/quantity; no quantity = 1). Not published: e.g. MXN, IDR, THB, MYR, PHP, TWD, SAR.

## ECB euro reference rates — the fallback for a currency NBG lacks

- `https://data-api.ecb.europa.eu/service/data/EXR/D.<X>.EUR.SP00.A?startPeriod=YYYY-MM-DD&format=csvdata` — CSV with
  `TIME_PERIOD` (the day it is published for, ~14:15 CET) and `OBS_VALUE` = units of X per one euro. Seen 2026-12-01:
  MXN 21.358 (checked 2026-12-11). USD per X = (USD per EUR) / (X per EUR) on the same date.
- Terms: the ECB's statistics may be reused with the source named (ECB "Copyright and disclaimer"); not re-read in
  this session — re-verify before making it shareable with viewers.

## NBG — monetary policy rate

- `https://nbg.gov.ge/gw/api/ct/MonetaryPolicy/Rates?take=99&skip=N` (found in the site's scripts as
  `url_monetary_policy`) — `{meta: {skip, take, count, total}, data: [{id, date, rate, change, file}]}`, newest first;
  `take` must be below 100 (`less_than.100`). One entry per Monetary Policy Committee decision, unchanged ones
  included: 174 decisions from 2008-01-23; the latest 2026-10-21 at 8.25% (raised by 0.25 on 2026-05-06).
- `.../MonetaryPolicy/Rates/years` lists 2008–2026. `.../MonetaryPolicy/Forecast/PolicyRate` is the projection, not
  history. BIS's policy-rate dataset (WS_CBPOL) has no Georgia series (`M.GE`: "No results for query").

## NBG — the inflation target

Read 2026-12-25.

- **3 %.** "The inflation target is 3%", <https://nbg.gov.ge/en/page/inflation-target>. That page names no price index.
- **Measured on the consumer price index.** The bank's own Monetary Policy Operations Manual (updated 2021-09-24, English PDF on
  nbg.gov.ge, page 8 of the file): "Inflation is measured using the Consumer Price Index (CPI)." and "The inflation target of
  the NBG is 3%." The same page: "From 2018, the inflation target was set at 3%". The text of the PDF was read directly.
- Not read: parliament's decree on the main directions of monetary policy, which sets the target formally.

## Geostat — consumer price index, year on year

- `https://www.geostat.ge/media/<id>/consumer-price-index-to-the-same-month-of-previous-year.xlsx`, linked from
  `https://www.geostat.ge/en/modules/categories/26/consumer-price-index-inflation` (the page's CSV links are
  `javascript:void`, unusable). The media id changes with each monthly upload (83814 in November 2026, 84610 on
  2026-12-08; the old id answers 404), so ingest reads the link off the category page on every run (checked 2026-12-08).
- Sheet `Georgia` (then Tbilisi, Kutaisi, Batumi, Gori, Telavi, Zugdidi): row 3 `Level | Code | Groups | 2004 …` with
  the year only at each January column, row 4 the months `I … XII`, row 5 `Total` = the index with the same month of
  the previous year = 100. Annual inflation = Total − 100. Unpublished months hold `...`. From January 2004.
- Latest seen: November 2026, 5.8525% (checked 2026-12-08); earlier October 2026, 105.8512 (5.85%); NBG's own headline (`.../MonetaryPolicy/AnnualInflation`) says 5.9.

## Terms

- **Geostat** (`https://www.geostat.ge/en/page/monacemta-gamoyenebis-pirobebi`): users may "download, use, adapt,
  modify, create derivative works of, disseminate, copy, and share" statistical data "for any purpose, including
  commercial and non-commercial use, without restriction"; "Users should indicate Geostat as a source of
  information when using data of GEOSTAT." → source `geostat` is shareable, the credit line names Geostat.
- **NBG**: no reuse terms found. `https://nbg.gov.ge/en/user-policy` covers personal data only;
  `/en/page/terms-of-use` answered HTTP 500 and `/en/page/api` HTTP 500. → source `nbg` is not shareable with
  viewers until the owner decides (the same default as FRED's third-party series).

## Geostat — unemployment rate and real GDP growth (checked 2026-12-12, SPEC-0012)

- Unemployment: `https://www.geostat.ge/media/<id>/01-Labour-Force-Indicators.xlsx`, linked from
  `https://www.geostat.ge/en/modules/categories/683/Employment-Unemployment` (media 78735 on 2026-12-12). Sheet `1`:
  a row of years 1998 … 2025 (annual only), "Thousand persons", and the row `Unemployment rate, percentage` — 2025:
  13.8814627, 2024: 13.9312277.
- Real GDP growth: `https://www.geostat.ge/media/<id>/06_Real-GDP-Growth.xlsx`, linked from
  `https://www.geostat.ge/en/modules/categories/23/gross-domestic-product-gdp` (media 84073). Sheet `Real GDP Growth`:
  header `I 11, II 11, III 11, IV 11, 2011, I 12 …` (quarters with the year after each fourth), preliminary quarters
  marked `*` (`I 26*`, `II 26*`), and the row `(=) GDP at market prices` = the same period of the previous year = 100;
  II 26*: 106.704674. "Last update: 13.11.2026" in the sheet. Both links change like the CPI's, so the job reads them
  off the category pages. Terms: Geostat's, above.

## Pension Fund of Georgia (checked 2026-12-12, SPEC-0012)

**2026-12-25, the owner's decision (D-096):** these series are no longer fetched or shown; the stored rows and the
registry entries stay in the database, unused. The facts below are the record of the source as it was checked.

**2026-12-25, later the same day, the owner changed that decision (D-133):** the series are shown again on the Georgia
page and at their own addresses, from the stored rows, each with its date; they are still not fetched.

**2026-12-25, with PLAN-0010 T4:** the daily job asks the fund again. All seven series together may hold the run at most
6 seconds, and their failure is a note, not a red run. A later run reads the four newest monthly items only. Asked once
from the build machine that day, all seven answered in 2.7 s; from GitHub's runner the fund's servers have not accepted a
connection since 2026-12-18.

pensions.ge is a JavaScript app; opened headless (Playwright), its pages call two public JSON hosts, no key or login:

- `GET https://api7.pensions.ge/api/v2/contributions/navs` — a list, newest first, of `{date, nav}`: the fund's total
  net assets in GEL each business day, 1,975 entries from `2019-01-07T04:03:00Z` (nav 0, the launch) to
  `2026-12-11T08:08:47Z` (10,364,909,364.89). The timestamps are about noon Tbilisi time; ingest stores the Tbilisi date.
- `POST https://api7.pensions.ge/api/v2/contributions/nav-asset-value-portfolios` with `{"portfolioIds":[1,2,3]}` — per
  portfolio `{portfolioId, netAssetValue: [{navDate, closingNav, closingUnits, closingUnitPrice}]}`; a GET answers 405.
  Portfolio 1 (Conservative, ticker PA-L1): 1,975 prices from 10.0 on 2019-01-07 to 21.2892 on 2026-12-11; 2 (Balanced,
  PA-M1) and 3 (Dynamic, PA-H1): 832 each from 10.0 on 2023-08-07 (14.2718 and 14.3317 on 2026-12-11). Names and
  tickers: `GET https://api7.pensions.ge/api/v1/fbo/navs/am-list`. No date repeats with different values.
- `GET https://site-api.pensions.ge/api/v1/news/get-all?currentPage=1&pageSize=N` (282 items) and
  `.../news/get?slug=<slug>` — the fund's news, in Georgian whichever language the site shows. Each month (about the
  10th) a "statistical data" item states, as of the previous month's end: participants ("1 მილიონ 797 ათასი", rounded
  to thousands), people paid a funded pension (39 208) and the total paid out (209 079 350.37 GEL), plus net assets and
  "total investment income" only rounded ("10.4 / 3.0 billion"). The wording, separators and units change from month
  to month (`7095`, `13.270`, `31, 286`; `209 079 350.37`, `201,645,743.53`, `137,2 მილიონი`, `42,3 მლნ`); since
  October 2023 every item has all three figures (37 months read on 2026-12-12). Older items (2020–2023) use other
  wordings and are not read.
- Returns: the fund's monthly, YTD and since-inception returns (nominal and real) appear only in prose news items and
  per-portfolio monthly PDF reports (`.../special/investment-reports/get-all`). Worked out from the daily unit price
  they differ by up to a few tenths of a point: November 2026 YTD, published 8.70 / 7.39 / 5.87 % (Conservative /
  Balanced / Dynamic) against 8.43 / 6.84 / 5.05 % from the prices of 2025-12-31 and 2026-11-30; no pair of dates
  reproduces all three, so the fund's figures rest on a valuation that is not in the daily list. The site shows the
  price-based figures, labelled as such.
- robots.txt: `www.pensions.ge/robots.txt` answers the app's HTML (no rules); `api7…` and `site-api…` answer 404 (none).
- Terms: no terms of use on the site or the API hosts (`static-page/get?slug=terms-of-use` and `terms`: "record not
  found"). "About Issue of Public Information"
  (`https://www.pensions.ge/public-information/terms-and-priorities/issuing-public-information`): "საჯარო ინფორმაცია
  ღიაა და ყველას აქვს უფლება, გაეცნოს…" (public information is open and everyone has the right to see it). → source `pfg`
  is shareable under the owner's instruction of 2026-12-12 (shareable unless the terms say otherwise).

## Georgia news — RSS feeds (checked 2026-12-12 and 2026-12-13, SPEC-0012, D-069)

Fetched with the job's generic user agent; only title, link, outlet, category and date are stored. Editorial notes are
the general reputation of each outlet, not a measurement.

| Source id | Feed | Language | Editorial line | Items in the fetch | Kept |
|---|---|---|---|---|---|
| `1tv` | `https://1tv.ge/lang/en/feed/?post_type=news` | English | Georgian Public Broadcaster, state-funded; critics see it as close to the government | 10 | **removed 2026-12-13** (owner): HTTP 403 to GitHub's runners |
| `ocmedia` | `https://oc-media.org/feed/` | English | independent, Caucasus-wide, critical of the government | 16 | 4 tagged "Georgia", paid content dropped |
| `jamnews` | `https://jam-news.net/feed/` | English | independent, regional (South Caucasus) | 10 | 4 tagged "Georgia" |
| `netgazeti` | `https://netgazeti.ge/feed/` | Georgian | independent, critical of the government | 32 | its 10 newest per run |
| `alia` | `https://alia.ge/feed` | Georgian | nationalist daily; "xenophobic and homophobic editorial policy … anti-Western attitudes" ([Media Meter profile, undated, secondary source](https://www.mediameter.ge/en/node/340)); owner Giorgi Bregvadze (same page); its stance toward the government is not stated there | 24 | **not used** — the owner's decision, 2026-12-13 |
| `forbesge` | `https://forbes.ge/feed/` | Georgian | business and economy (Forbes licence, Media Partners JSC) | 4 | 2 ("პარტნიორის კონტენტი" = partner content dropped) |

- robots.txt: 1tv.ge none (404); oc-media.org disallows `/ghost/`, `/p/`, `/?*` … not `/feed/`; jam-news.net only
  `/wp/wp-admin/`; netgazeti.ge, forbes.ge and alia.ge `Disallow:` (nothing).
- Terms: none found that address reuse (alia.ge: none found 2026-12-13; oc-media.org, jam-news.net, 1tv.ge terms pages answer 404; netgazeti.ge links a
  "rule for reprinting Netgazeti's material"; forbes.ge © notice only). All four ingested outlets are owner-only.
- Checked and not used: **Civil.ge** (`/feed` works, but robots.txt says `User-agent: * Disallow: /` apart from named
  social and Google bots); **Interpressnews** (`/en/rss`, `/rss`: 404), **Agenda.ge** (`/en/rss`: the site's HTML;
  `/rss`: 410), **BM.ge** (404), **Georgia Today** (`/feed/`: HTTP 500), **Rustavi 2** (`/en/rss`: HTTP 500 with an
  empty body), **Imedi** (`/en/rss`: HTML), **Formula** (404); 1TV's plain `/lang/en/feed/` holds stale items from
  2017–2025. RFE/RL's Georgian service (`https://www.radiotavisupleba.ge/api/`, 20 items) and Tabula / Publika
  (Georgian) work but were not added, to keep the critical outlets from outnumbering the rest further.

### Re-check 2026-12-13 (D-069): a government-leaning outlet to balance 1TV

1TV's feed answers HTTP 403 to GitHub's runners (it works from a home connection). Candidates, fetched with the job's
user agent on 2026-12-13:

- **Not added: Alia** (above) — feed 200, 24 items, robots `Disallow:` (nothing). Not government-leaning as far as
  a source says; the only description found calls its editorial policy xenophobic and anti-Western.
- **No feed that answers XML** (the URL tried returns the site's HTML, 404, 410 or 500): Interpressnews (Next.js site;
  `/en/rss` 404, `/en/feed` HTML; robots allow all but name no feed), Agenda.ge (state-funded agency; `/en/rss`, `/rss`:
  410; `/en/feed`: HTML; no robots.txt), Imedi (`/rss`, `/feed`, `/en/rss`: HTML; robots allow all but `/api/`),
  Rustavi 2 (`/en/rss`, `/ka/rss`: HTTP 500 with an RSS content type), POSTV (host did not answer), Georgia Today
  (`/feed/`: HTTP 500 "No feed available"; robots disallow named AI crawlers), Business Media Georgia (bm.ge: 404 on
  every path tried). Imedi, Rustavi 2 and POSTV are the government-leaning broadcasters: Transparency International
  Georgia's 2024–2025 advertising report calls them pro-government and propagandistic
  (`https://www.transparency.ge/sites/default/files/tv_advertising_market_report_2024-2025.pdf`, seen as a search
  result, not read in full — secondary source); DFRLab found identical captions on the three
  (`https://dfrlab.org/2024/11/04/how-mainstream-georgian-media-shaped-perceptions-of-the-foreign-agent-law-protests/`,
  same status). No feed of theirs is readable, so none could be added.
- **Civil.ge**: `/feed` and `/ka/feed` answer 200 (10 items), but robots.txt says `User-agent: * Disallow: /` — re-read
  2026-12-13, unchanged; not used.
- **Rejected for the line or the source**: Georgia Online (`georgiaonline.ge/feed`, 10 items) — its "About" text reads like
  the US state of Georgia, owner and line not found; BPI (`bpi.ge/feed`, Georgian business and ministry news) — owner and
  line not found; Sputnik Georgia (Russian state media, not a Georgian line); newsgeorgia.ge (Russian-language, owner
  not found); Tabula (`/rss`, 20 items, robots allow) and Publika (`/feed`, 10 items) — work, but are critical outlets
  (RSF reports prosecutions of their journalists: https://rsf.org/en/country/georgia), already well covered.
- **Owner's decision, final (2026-12-13):** no government-leaning outlet and no Alia; 1TV removed from
  `GEORGIA_FEEDS` (blocked on GitHub's runners anyway). Georgia news is OC Media, JAMnews, Netgazeti and Forbes
  Georgia. 1TV's past items stay stored but are no longer shown (`web/lib/news-regions.ts`).
- GitHub runner result (`feeds-probe` on PR #96, run 49081951202, 2026-12-13): `1tv` "1tv.ge answered HTTP 403", 0
  items; `ocmedia` 200, 4; `jamnews` 200, 4; `netgazeti` 200, 10; `forbesge` 200, 2; candidate `alia` 200, 10.

### Google News — RSS search for Georgia (fetched 2026-12-14, SPEC-0016 REQ-1651)

- Source id `googlenews`. URL (English, the last two days, never the bare word "Georgia"):
  `https://news.google.com/rss/search?q=Tbilisi%20OR%20%22Georgian%20Dream%22%20OR%20%22Georgia%27s%22%20when%3A2d&hl=en-US&gl=US&ceid=US:en`
- **Terms: not yet recorded — owner-only.** Google's terms of service for this feed have not been read and are not
  summarised here; until they are, the source row stays `shareable = false`
  (`supabase/migrations/20261220000100_spec0016_google_news_georgia.sql`) and viewers do not read its items.
- The one thing seen first-hand: the feed's own `<copyright>` element, quoted as sent on 2026-12-14 — "Copyright ©
  2026 Google. All rights reserved. This XML feed is made available solely for the purpose of rendering Google News
  results within a personal feed reader for personal, non-commercial use. Any other use of the feed is expressly
  prohibited. By accessing this feed or using these results in any manner whatsoever, you agree to be bound by the
  foregoing restrictions." Whether storing title, link, publisher and date for the owner's own dashboard is within
  that sentence is the owner's call; nothing here decides it.
- One fetch from a home connection, 2026-12-14, with the job's user agent: HTTP 200, RSS 2.0, 75 items; each item has
  `title` ("Headline - Publisher"), `link` (a `news.google.com/rss/articles/…` redirect address, not the publisher's
  own), `pubDate`, `description` (not stored) and `<source url="…">Publisher</source>`. 15 of the 75 are saved as sent
  in `tests/fixtures/georgia/google_news_georgia.xml`. Whether a GitHub runner gets the same answer is what the
  `feeds-probe` workflow prints; its result is not recorded here yet.
- Stored: title without the trailing " - Publisher", the Google News link, the publisher from `<source>`, category
  "News", the date. Not stored: the description, and any item (a) about the US state — most of the answer, because of
  the possessive "Georgia's" — dropped by keyword rules on the title and the publisher (`ingest/feeds.py`
  `is_us_state`; of the 75, the rules kept 22, one of them off-topic: a keyword list misses some), (b) from an outlet
  the owner does not carry (decision of 2026-12-13 above: no government-leaning outlet, no Alia), (c) a score
  service's match page, or (d) whose title — lower case, without punctuation, extra spaces and the trailing
  "- Publisher" — equals one already stored for Georgia.
- 2026-12-20 (owner's decision; source: one fetch of the URL above from a home connection that evening, the whole
  answer saved as sent in `tests/fixtures/georgia/google_news_georgia_2026-12-20.xml`): 100 items, each read and
  labelled by hand in `tests/test_google_news_allowlist.py` — 23 country news, 47 US state, 30 listing pages (flight
  timetables, club pages, designer profiles). The keyword denylist alone let 14 of the 47 US-state items through. Since
  that day an item is stored only if its title names the country (`_COUNTRY_TITLE`) or its publisher is a Georgian or
  regional outlet (`GEORGIA_PUBLISHERS`, the one list) — `ingest/feeds.py` `is_country` — and the denylist still
  applies after it. On the saved answer: 0 US-state items kept, 17 of the 23 country items kept, 6 given up.
- Not checked: robots.txt of news.google.com for this path; the publishers that reach the page only through Google
  News (the saved answer includes Civil.ge, whose own feed is not used because of its robots.txt — above).

### May the titles be given to an AI writer?

Read on 2026-12-25 for all five Georgian feeds; the one record is section 5 of
[[economy-central-asia-caucasus-sources]] (of the five, only OC Media is "yes").

## ETF prices — Tiingo checked, not used

Read 2026-11-29 on `https://www.tiingo.com/about/pricing`, `https://www.tiingo.com/documentation/end-of-day` and
`https://www.tiingo.com/tos` (the `/about/terms` address answers 404).

- Free "Starter" plan: 50 requests an hour, 1,000 a day, 500 unique symbols a month, 30+ years of history; EOD rows
  carry `adjClose` (adjusted). URL form `https://api.tiingo.com/tiingo/daily/<ticker>/prices?startDate=…`; a token
  is required.
- Licence on the pricing table: "Internal Use Only" — "you may only use the data for your own personal use and you
  may not display or share the data with another person or organization". Terms §1.6(a) for Starter/Trial: "you may
  not write, save, archive, back up, or otherwise retain Tiingo Data in any persistent or durable storage."
  §1.6(c) prohibits "dashboards, charts, downloads, or query tools that display, deliver, or permit extraction of
  Tiingo Data". The paid "Power" plan is also "Internal Use Only"; redistribution is a separate arrangement.
- Consequence: this project stores every value in its database and shows it on charts, so the free plan is ruled out
  even for an owner-only, non-shareable source (§1.6(a) forbids the storage itself). The owner decides the next step
  (SPEC-0003 "Open").
- Part of the `/tos` page was read through a summary, not verbatim; the three quotes above are verbatim.

### The other three, checked 2026-11-29 (owner: pick the first that allows storage + charts for a single-user app)

- **Stooq** — not usable: `https://stooq.com/q/d/l/?s=spy.us&i=d` answers a script with an HTML "This site requires
  JavaScript to verify your browser" challenge, not the CSV; no terms page could be read. Getting past a bot check is
  not something the job does.
- **Alpha Vantage free** — not usable for the tiles: `https://www.alphavantage.co/documentation/` marks
  TIME_SERIES_DAILY_ADJUSTED "premium API function", and for TIME_SERIES_DAILY "The "compact" outputsize is available
  to both free and premium API keys. The "full" outputsize is available to premium keys" (compact = the latest 100
  points, too short for a 1Y change); free limit "25 API requests per day" (`/support/`). Its terms are a PDF this
  check could not decode.
- **Financial Modeling Prep (FMP)** — chosen, owner-only. Its pricing and terms pages answer a script with HTTP 403,
  so the terms below come from search-result summaries — **secondary source**: the licence is personal to the
  customer; integrating the data into tools third parties can access, and reselling or distributing data derived
  from it, are barred; displaying or redistributing to others needs FMP's Data Display and Licensing Agreement; no
  clear clause on storage was found. Hence source `fmp` is never shareable with viewers. Endpoint (seen through the
  owner's FMP connection for SPY): `https://financialmodelingprep.com/stable/historical-price-eod/dividend-adjusted?symbol=SPY&from=…&to=…&apikey=…`
  → a list, newest first, of `{symbol, date, adjOpen, adjHigh, adjLow, adjClose, volume}`; SPY adjClose 728.32 on
  2026-11-27. The key is the GitHub secret `FMP_API_KEY` (added by the owner 2026-11-29).
- **The owner's FMP plan covers SPY only** (live run 46255196706, 2026-11-29): SPY loaded 2,513 days over 10 years;
  QQQ, IWM, GLD, TLT and BNO answered HTTP 402 on the same endpoint and window — a symbol limit of the plan, not a
  history or endpoint limit. The job records them as failed runs but does not exit 1 for them; they load once the
  plan covers them.
- **Owner's decision, 2026-11-29 (D-032):** SPY only, no FMP upgrade; the five other rows are removed from the
  registry. FMP's terms restrict storing and accumulating its data, so SPY is kept for the last 13 months only:
  older rows were deleted once (migration `20261129000300_fmp_spy_only_13_months.sql`) and the job looks back 13
  months for source `fmp`. Later runs append new days, so the stored span slowly grows past 13 months again;
  trimming it each day would need a standing exception to the append-only rule ([[ADR-0101-data-and-access-model]]).
- To re-verify by hand: read FMP's terms in a browser (`/terms-of-service`, `/pricing-plans`) for a storage clause.
- Whether FMP has a non-adjusted (raw close) price endpoint: [[fmp]] — not read as of 2026-12-20.
