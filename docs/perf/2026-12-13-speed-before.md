# Speed before Phase 0 — 2026-12-13

SPEC-0016 REQ-1601 / AC-1601. Measured on 2026-12-13 from the owner's machine (Tbilisi), before any change to the
app's code (branch `design-p0-speed`, app code as on `main` at 31bcb52). The after-table is
[2026-12-13-speed-after.md](2026-12-13-speed-after.md).

## What was measured, and what was not

| Part | Measured? | How |
|---|---|---|
| Live site, login page: TTFB, LCP, JavaScript as sent | yes | `node web/scripts/measure-live.mjs https://market-intel-gold.vercel.app` |
| Live site, each main page **without a session**: the redirect to `/login` and its TTFB | yes | the same script |
| Live site, the pages **behind the login** (Overview … Factsheet) | **NO** | They need the owner's session. The builder has no credentials and does not read `.env` or any secret, so no script can open them. REQ-1601's "on live production" is therefore met only for the login page and the redirects; everything else below is a lab stand-in. |
| Every main page, logged in, on the **local production build** against the fake Supabase with latency | yes | `web/e2e/speed.spec.ts` (below) |
| Field data (real phones) | no | Nothing collects it. |

To measure the live pages behind the login, the owner can run the lab script's browser part against production while
logged in; that is not built here (it would need the owner's password typed into a script).

## Regions (REQ-1606)

- **Vercel:** every live answer carried `x-vercel-id: fra1::…` — the Frankfurt edge answered. A redirect or the static
  login page names only the edge; the function's own region shows in that header only on a function answer, which
  needs a session. The project's functions are set to `fra1` according to design/BRIEF.md; not re-confirmed from a
  header.
- **Supabase:** **eu-central-1 (Frankfurt)**. Found without any secret: the project's public address is in the login
  page's JavaScript (it is the public "anon" address, meant for the browser); its database host
  `db.<project-ref>.supabase.co` has one IPv6 address in `2a05:d014::/35`, which Amazon's published list
  (<https://ip-ranges.amazonaws.com/ip-ranges.json>, dated 2026-12-13) gives as `eu-central-1`, service EC2. The
  project ref is not written here.
- **Finding:** the function region and the database region are the same city (Frankfurt), so the round trip between
  them is short; the region is not a cause of the slowness. The lab stand-in for that round trip is 40 ms per call,
  which is on the high side for one city.

## Live production, without a login

Phone = 375 px, 4G-like throttle (150 ms round trip, 1.6 Mbit/s down, 750 kbit/s up), 4× slower CPU. Desktop = 1440 px,
no throttle. "First" = browser cache cleared; "second" = the visit right after. Four runs; the script was started by
hand, so the gaps between runs differ.

| Run (local time) | Profile | Visit | TTFB, ms | LCP, ms | Load, ms | JS as sent, KB |
|---|---|---|---|---|---|---|
| 1 (after the site sat idle) | phone | first | 7561 | 8440 | 9825 | 209.2 |
| 1 | phone | second | 152 | 340 | 342 | 209.2 |
| 1 | desktop | first | 191 | 388 | 627 | 209.2 |
| 1 | desktop | second | 62 | 144 | 137 | 209.2 |
| 2 (right after run 1) | phone | first | 287 | 864 | 2240 | 209.2 |
| 2 | phone | second | 153 | 252 | 363 | 209.2 |
| 2 | desktop | first | 190 | 456 | 664 | 209.2 |
| 2 | desktop | second | 63 | 128 | 121 | 209.2 |
| 3 (right after run 2) | phone | first | 281 | 924 | 2247 | 209.2 |
| 3 | phone | second | 152 | 244 | 333 | 209.2 |
| 3 | desktop | first | 191 | 396 | 596 | 209.2 |
| 3 | desktop | second | 63 | 136 | 124 | 209.2 |
| 4 (about 25 minutes later) | phone | first | 7666 | 10840 | 24253 | 209.2 |
| 4 | phone | second | 171 | 3884 | 4024 | 209.2 |
| 4 | desktop | first | 4996 | 5848 | 7911 | 209.2 |
| 4 | desktop | second | 117 | 1052 | 1113 | 209.2 |

- Runs 1 and 4 each began after the site had not been asked for a while, and each began with a first byte after 5–7.7
  seconds. Runs 2 and 3, started right after, did not. That pattern fits a cold start of the function that runs before
  every page (`web/proxy.ts`), but the cause is **not proven**: this machine's own network at that moment was not
  measured apart. Run 4 was also slow on its second visits (LCP 3.9 s on the phone), which a cold start alone does not
  explain.
- The login page sends 209.2 KB of JavaScript in 9 files — above the 200 KB budget before any page content. (The
  bytes are as sent by Vercel; the build's own gzip sizes are in the last table.)
- Raw numbers of run 4: [data/live-before.json](data/live-before.json). Runs 1–3 were read from the script's output;
  their files were removed by the next test run (Playwright empties `web/test-results/`), which is why the script now
  writes where it is told to.

Redirect to `/login` for a visitor without a session (plain requests, no throttle; status 307 on every page):

| | First request, ms | Second request, ms |
|---|---|---|
| Runs 1–3, the 12 main pages | 76 – 272 (median 87–88) | 78 – 212 |
| Run 4: `/markets` | 1031 | 278 |
| Run 4: `/company/MSFT` | 192 | 94 |
| Run 4: the other 10 pages | 85 – 95 | 83 – 103 |

## Every main page, logged in — local production build, fake Supabase

`web/e2e/speed.spec.ts`: the production build (`next build`, `next start`) on this machine, logged in as the owner of
the fake Supabase (`web/e2e/fake-supabase.ts`, sample data), each answer of the fake delayed by 40 ms (a stand-in for
the network between Vercel and Supabase) and each Yahoo stand-in answer by 300 ms more.

```bash
cd web
SPEED=1 SPEED_LABEL=before FAKE_LATENCY_MS=40 FAKE_YAHOO_MS=300 npx playwright test speed
node scripts/speed-table.mjs test-results/speed-before.json
```

How to read it:

- **TTFB** — time to the first byte of the page. On the phone profile 150 ms of it is the throttle's own round trip.
- **LCP** — the largest paint. Here it is the moment the data block lands, because before the fixes a page shows only
  "Loading…" until all of its data has arrived.
- **Data on screen** — when the page's main data block became visible on the warm visit.
- **INP** — the longest event caused by one tap (named in brackets); the browser reports nothing shorter than 16 ms,
  shown as 16.
- **JS loaded** — every script the browser downloaded for the page, as sent (gzip), lazy pieces and prefetched pieces
  included.
- **Supabase data calls / request** — calls to the data API while one request for the page is answered. **Auth
  calls** — the session check in `web/proxy.ts`, one per request (and one per link prefetch, not counted here).
- **Outside calls** — calls to the Yahoo/Finnhub, NBG and French stand-ins: per request once the answers are kept in
  memory, and in brackets over the page's first open in the browser. The phone profile runs first, so only its
  bracket is a true first open; by the desktop run the company page's answers were already kept (15 minutes).
- "First" visit = the first time the run opens the page; "warm" = the second. Locally there is no function cold
  start, so "first" here is **not** a Vercel cold start.

### phone-4g-cpu4x

| Page | TTFB first / warm, ms | LCP first / warm, ms | Data on screen, warm, ms | INP, ms (tap) | JS loaded, KB gzip | Supabase data calls / request | Auth calls / request | Outside calls / request (first open) |
|---|---|---|---|---|---|---|---|---|
| Login | 155 / 152 | 708 / 232 | 339 | 88 (Log in button) | 204.4 | 0 | 0 | 0 |
| Overview | 151 / 151 | 1008 / 760 | 1058 | 32 (tab /markets/us-economy) | 449.1 | 35 | 1 | 0 (0) |
| US Economy | 151 / 151 | 576 / 308 | 370 | 24 (tab /markets/georgia) | 441 | 8 | 1 | 0 (0) |
| Georgia | 151 / 151 | 636 / 636 | 1092 | 24 (tab /markets/news) | 451.4 | 23 | 1 | 0 (0) |
| News | 151 / 151 | 596 / 652 | 757 | 24 (region filter) | 439.8 | 15 | 1 | 0 (0) |
| Radar | 151 / 151 | 632 / 628 | 670 | 32 (theme filter) | 439.8 | 5 | 1 | 0 (0) |
| Digest | 151 / 151 | 628 / 580 | 645 | 24 (archive day) | 449.1 | 2 | 1 | 0 (0) |
| Company (MSFT) | 151 / 151 | 1892 / 908 | 1014 | 96 (chart range) | 413.1 | 24 | 1 | 0 (10) |
| Series (DGS10) | 151 / 151 | 616 / 652 | 848 | 96 (chart range) | 397 | 7 | 1 | 0 (0) |
| Watchlist | 151 / 151 | 692 / 620 | 753 | 32 (list button) | 456.1 | 15 | 1 | 0 (0) |
| Portfolios | 151 / 151 | 2388 / 2396 | 2430 | 32 (portfolio button) | 439.1 | 54 | 1 | 0 (0) |
| Analytics | 151 / 151 | 1196 / 1232 | 1351 | 24 (analytics tab) | 441.1 | 60 | 1 | 0 (0) |
| Factsheet | 151 / 151 | 1236 / 1200 | 1270 | 24 (print button) | 441.1 | 60 | 1 | 0 (0) |

### desktop-1440

| Page | TTFB first / warm, ms | LCP first / warm, ms | Data on screen, warm, ms | INP, ms (tap) | JS loaded, KB gzip | Supabase data calls / request | Auth calls / request | Outside calls / request (first open) |
|---|---|---|---|---|---|---|---|---|
| Login | 6 / 5 | 48 / 24 | 42 | 16 (Log in button) | 204.4 | 0 | 0 | 0 |
| Overview | 60 / 60 | 520 / 524 | 528 | 16 (tab /markets/us-economy) | 449.1 | 35 | 1 | 0 (0) |
| US Economy | 59 / 61 | 376 / 396 | 424 | 16 (tab /markets/georgia) | 450.3 | 8 | 1 | 0 (0) |
| Georgia | 63 / 59 | 452 / 464 | 514 | 16 (tab /markets/news) | 460.7 | 23 | 1 | 0 (0) |
| News | 49 / 63 | 388 / 416 | 427 | 16 (region filter) | 460.7 | 15 | 1 | 0 (0) |
| Radar | 50 / 59 | 400 / 404 | 405 | 16 (theme filter) | 449.1 | 5 | 1 | 0 (0) |
| Digest | 50 / 61 | 396 / 416 | 472 | 16 (archive day) | 449.1 | 2 | 1 | 0 (0) |
| Company (MSFT) | 61 / 60 | 780 / 780 | 841 | 16 (chart range) | 413.1 | 24 | 1 | 0 (0) |
| Series (DGS10) | 62 / 61 | 404 / 404 | 428 | 24 (chart range) | 398.2 | 7 | 1 | 0 (0) |
| Watchlist | 49 / 59 | 432 / 428 | 437 | 24 (list button) | 457.3 | 15 | 1 | 0 (0) |
| Portfolios | 53 / 62 | 1240 / 1328 | 1396 | 24 (portfolio button) | 456.1 | 54 | 1 | 0 (0) |
| Analytics | 48 / 60 | 1132 / 1168 | 1176 | 16 (analytics tab) | 441.1 | 60 | 1 | 0 (0) |
| Factsheet | 56 / 62 | 1160 / 1184 | 1188 | 16 (print button) | 441.1 | 60 | 1 | 0 (0) |

### Server-action buttons

| Profile | Button | INP, ms | Tap → result on screen, ms |
|---|---|---|---|
| phone-4g-cpu4x | Watchlist: Add AAPL | 72 | 152 |
| phone-4g-cpu4x | Watchlist: Remove JNJ | 24 | — |
| desktop-1440 | Watchlist: Add AAPL | 24 | 39 |
| desktop-1440 | Watchlist: Remove JNJ | 16 | — |

"Remove JNJ" has no result time: the fake Supabase does not answer deletes, so the row never goes; its INP is real.

### What the lab numbers do not show

- The fake Supabase holds about 100,000 sample rows in memory and scans them for every call. On the three portfolio
  pages (54–60 calls each) part of the time is the fake's own work, not the network; the real database answers an
  indexed read faster. The call counts are exact; the times of those pages are an upper stand-in.
- A function cold start on Vercel, and the in-memory answers (`makeCache`) lost with it.
- The real size of the owner's data.
- One outside call the counts above miss: the Watchlist and Portfolios pages start a Yahoo session when they open
  (`warmYahooSession`, so that Add finds it ready). In the run the company page had already opened that session, so
  the count shows 0; opened first, either page makes 2 calls to Yahoo. REQ-1605 allows outside calls on the company
  page only — this is written down for the owner, not changed in Phase 0.

## Page JavaScript in the build (first load, gzip)

First-load JavaScript per page, from the build output (`.next`): what every page loads plus the page's own and its
layouts' pieces, each file counted once, gzip, 1 KB = 1000 bytes. Budget: 200 KB. Next.js 16.4 with Turbopack no
longer prints this table itself, so `web/e2e/js-budget.ts` computes it.

| Page | First-load JS, KB gzip | Over 200? |
|---|---|---|
| `/account/password` | 209.3 | **yes** |
| `/auth/confirm` | 208.9 | **yes** |
| `/company/[symbol]` | 367.4 | **yes** |
| `/login` | 209.2 | **yes** |
| `/markets/digest` | 359.5 | **yes** |
| `/markets/georgia` | 373.7 | **yes** |
| `/markets/news` | 244.7 | **yes** |
| `/markets` | 375.3 | **yes** |
| `/markets/radar` | 246.4 | **yes** |
| `/markets/us-economy` | 358.2 | **yes** |
| `/portfolio/analytics/factsheet` | 219.1 | **yes** |
| `/portfolio/analytics` | 403.6 | **yes** |
| `/portfolio` | 236.2 | **yes** |
| `/portfolio/portfolios` | 363.8 | **yes** |
| `/series/[id]` | 350.8 | **yes** |

- Every page is over the budget. What every page loads is 131.8 KB (React and Next.js itself). On top of it the root
  layout adds 68.0 KB — almost all of it the Supabase browser client, pulled in by the "Sign out" button on every
  page — and every page with a chart adds Recharts, 121.9 KB.

## Likely causes, from these numbers

1. **Nothing shows until everything has arrived.** Each page is one block behind one "Loading…": title, tabs' content
   and every figure wait for the slowest read (2.4 s on Portfolios, phone).
2. **Too much JavaScript on a phone**: 400–460 KB downloaded per page at 1.6 Mbit/s, with the Supabase client and
   Recharts on pages that need neither at first paint.
3. **Many calls per request**: 35 on Overview, 54–60 on the portfolio pages (one call per series, long series in pages
   of 1000 rows fetched one after another), and the role asked more than once in one request.
4. **Nothing is kept between requests** for stored data that changes only when a job runs; only the company page keeps
   its outside answers, in the memory of one function instance.
5. **Possible cold starts** of the function in front of every page (runs 1 and 4 above) — not proven.
