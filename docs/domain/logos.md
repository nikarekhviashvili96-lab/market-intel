---
id: logos
type: domain
title: Ticker logos — Hunter's logo API, FMP's ticker logos, Yahoo's search endpoint, and what ties a logo to a company
status: living
updated: 2026-12-31
related:
  - "[[SPEC-0010-multi-currency-and-positioning-fix]]"
  - "[[vercel-hobby]]"
---

# Ticker logos and ticker search

Checked 2026-12-11 against the pages linked under each fact, and by requests from the author's machine. Re-verify
before a new logo source is added, before the image route's host list changes, or if logos stop loading.

## The rule (owner, 2026-12-11)

A logo is shown only when it can be tied to the company. In order (`web/lib/logos.ts` `logoSources`):

1. the logo of the company's own website domain (Yahoo's profile field `website`, kept on the ticker's registry row);
2. for a fund, the logo of its issuer's domain (Yahoo's `fundFamily`, e.g. "Vanguard Group (Ireland) Limited" →
   vanguard.com; a fixed list of issuers in `logos.ts`; an issuer not on it gets none);
3. FMP's logo by ticker, for a US listing only (no exchange suffix);
4. otherwise a badge with two initials.

How a loaded picture stands on its tile is decided by its own pixels (owner, 2026-12-31, D-764; `web/lib/logo-look.ts`), not by a
list. Measured that day on 56 pictures in use: FMP's Amazon, Boeing, Caterpillar, IBM, Nike, Visa and Invesco (QQQ) are white marks
on nothing and need the dark tile; Hunter's abc.xyz is an empty 16×16 picture and counts as failed. The image route is asked for one
width (256) for every place, so a logo costs one transformation a month, not one a size.

A picture that fails to load, or is wider or taller than 1.25 : 1 (a photo or a banner, not a mark; `logos.ts`
`isLogoShape`, tightened from 1.6 on 2026-12-12 because Hunter's asml.com answer is a 1024×767 photo), is skipped for
the next one (`web/app/components/Logo.tsx`). Every page draws a ticker's logo with the same component (`TickerLogo`)
from the same profile (`logos.ts` `logoProfileOf`: the registry row's, else the newest quote's) — Watchlist,
Portfolios, Overview and the company page. Every picture goes through the site's own image
route (next/image, cached 31 days; ADR-0102: the browser never calls an outside site).

Why FMP is not enough: its endpoint is keyed by ticker alone, and for some non-US listings it answers with a picture
that is not the company's logo — `image-stock/BGEO.L.png` on 2026-12-11 was a 128×67 banner ("A Leading Universal Bank
in Georgia"), not Lion Finance Group's mark. For VWRA.L it happened to be Vanguard's; it cannot be told apart in code.

## Hunter Logos API — the logo source by domain

- Endpoint: `https://logos.hunter.io/{domain}` — no account, no key. Source: <https://hunter.io/api/logo> and
  <https://hunter.io/changelog/company-logo-api-free>.
- Terms on <https://hunter.io/api/logo> (read 2026-12-11): free to use "including for commercial purposes"; "Caching
  logos locally is encouraged"; no fixed rate limit, but stay under 50,000 requests a day; a link to Hunter Logos is
  asked for above 50,000 a day; the logos are trademarks of their owners. The same site's FAQ also says a backlink
  is required — the two disagree, so the Watchlist and Portfolios footers credit "Hunter (logos.hunter.io)" anyway.
  Hunter's general Terms of Service (<https://hunter.io/terms-of-service>, updated 2024-05-23) grant no trademark
  licence; we show each logo only beside its own company's ticker.
- Answers measured 2026-12-11: 200 with an image (AVIF, PNG or WebP) for lionfinancegroup.uk, microsoft.com,
  tbcbankgroup.com, vanguard.com, ishares.com (BlackRock's mark), invesco.com and the other issuers in `logos.ts`;
  404 (text) for an unknown domain and for lionbanking.ge. jnj.com answered with a 1024×576 photo and ssga.com with a
  1024×557 wordmark — both are skipped by the shape check above.
- Our volume: one request per logo per 31 days per size (the image route's cache), far under 50,000 a day.

Rejected: **Logo.dev** needs a publishable key (`img.logo.dev/{domain}?token=pk_…`), and its docs ask to load images
straight from its CDN "instead of proxying or copying them" (<https://www.logo.dev/pricing>,
<https://www.logo.dev/docs/platform/self-hosting>) — that conflicts with the image route of ADR-0102. Clearbit's logo
API is closed. Google's and DuckDuckGo's favicon services publish no terms for this use.

## FMP's ticker logos

`https://financialmodelingprep.com/image-stock/{ticker}.png`, no key (checked 2026-12-08: 200 for AAPL, MSFT, SPY, GLD,
BRK-B; 404 for an unknown ticker). FMP's terms: see [[georgia-sources]] (FMP section) — owner-only use.

## Yahoo's website and fund family

Where they are kept (2026-12-12, logos at Add): on the ticker's registry row, `core.series.website` / `fund_family`
(migration `20261215000100_logo_profile_on_series.sql`). The site reads them from Yahoo at Add, in the same request,
and keeps them there (`portfolio.set_logo_profile`); every ingest run (the daily one and a backfill) keeps the ones its
quotes gave and asks Yahoo for every shown price series still without one (`ingest/prices.py` `fill_profiles`).

At Add the site calls Yahoo's quoteSummary (`/v10/finance/quoteSummary/{symbol}?modules=assetProfile,fundProfile`),
which, unlike the chart and search calls, answers 401 "Invalid Crumb" without a session (checked 2026-12-12): a cookie
from `https://fc.yahoo.com` (it answers 404 but sets the cookie), then `/v1/test/getcrumb` with that cookie, then the
call with `&crumb=`. Measured from the author's machine 2026-12-12: cookie 0.2–0.7 s, crumb 0.37 s, each quoteSummary
0.14–0.35 s; an index answers 404 "No fundamentals data found". `web/lib/yahoo-summary.ts` keeps the session an hour
per server instance; the search box starts it while the owner types.

Answers 2026-12-12, with the logo each gets (Hunter / FMP fetched and measured the same day): VWRA.L family "Vanguard
Group (Ireland) Limited" → vanguard.com; BGEO.L lionfinancegroup.uk; SAP.DE sap.com; TBCG.L tbcbankgroup.com (512×460);
MSFT microsoft.com; IWDA.AS, CSPX.L, IWM, TLT, AGG, HYG, IEUR, IEMG, EMB, EWU, EFA, EWJ → ishares.com; QQQ invesco.com;
BNO "USCF Investments" → uscfinvestments.com; SPY, GLD, BIL "State Street" → ssga.com is a 1024×557 wordmark, so FMP's;
JNJ jnj.com is a 1024×576 photo, so FMP's; **ASML.AS** asml.com (also www.asml.com, asml.nl) is a 1024×767 photo and
FMP is not used for a non-US listing (its ASML.AS picture is a 128×35 banner), so ASML.AS shows its initials.

yfinance `Ticker.info` (2026-12-11): BGEO.L `website` = https://lionfinancegroup.uk; MSFT https://www.microsoft.com;
TBCG.L https://www.tbcbankgroup.com; ETFs have no `website` but a `fundFamily`: VWRA.L "Vanguard Group (Ireland)
Limited", VOO "Vanguard", SPY and GLD "State Street Investment Management", EWU "iShares", IWDA.AS and CSPX.L
"BlackRock Asset Management Ireland - ETF", QQQ "Invesco". Stored by the daily job in `markets.quotes.website` and
`fund_family` (migration `20261214000100_quote_website_and_fund_family.sql`) — still written with every quote; the
pages read the registry row first.

## Yahoo's search endpoint (the Add box)

`https://query1.finance.yahoo.com/v1/finance/search?q=VWRA&quotesCount=8&newsCount=0&listsCount=0&enableFuzzyQuery=false`
— the same unofficial Yahoo Finance service the ticker check and the daily job use (personal use; terms in
[[news-and-radar-sources]]). On 2026-12-11 it answered `quotes` with `symbol`, `longname`/`shortname`, `exchange`, `exchDisp`
("London"), `quoteType` (EQUITY, ETF, MUTUALFUND, INDEX, CRYPTOCURRENCY, FUTURE …) — but **no currency**: VWRA →
VWRA.L, VWRA.SW, VWRAN.MX, VWRAL.XC, VWRA.AQ, VWRA11.SA. The currency and price of each listing come from one chart
call each (`/v8/finance/chart/{symbol}?range=1d`): VWRA.L is quoted in **USD** on the LSE (177.72, not pence), BGEO.L
in GBp. Round trips measured from the author's machine: search 0.23–0.41 s, chart 0.30–0.41 s; NBG's currencies JSON
0.03–0.05 s.
