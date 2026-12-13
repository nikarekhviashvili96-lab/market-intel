# Speed after Phase 0 — 2026-12-13

SPEC-0016 REQ-1601, REQ-1602 / AC-1601, AC-1602, AC-1606. The same script as
[the before-table](2026-12-13-speed-before.md), run on the branch `design-p0-speed` after the fixes. **Nothing here is
deployed**: the live site still runs the code from before, so there is no live after-number. The lab numbers come from
the production build on this machine against the fake Supabase (40 ms per call, Yahoo stand-in 300 ms more).

## What Phase 0 changed (no cache between requests — that waits for [ADR-0104](../adr/ADR-0104-cross-request-data-cache.md))

- **The frame first.** Every main page sends its title and description in the first bytes; each data block has a grey
  skeleton until it arrives (`web/app/components/Skeleton.tsx`). Proven by `web/e2e/skeleton.spec.ts` with a slowed
  fake Supabase on 12 pages.
- **Less first-load JavaScript.** Recharts and the Supabase browser client left every page's first load.
- **Fewer and less serial reads.** The role is read once per request; a few reads that waited on each other now run
  side by side.
- **Link prefetch** was already on (Next.js prefetches links in view); it is now covered by a test.

## Before → after, lab

```bash
cd web
SPEED=1 SPEED_LABEL=after FAKE_LATENCY_MS=40 FAKE_YAHOO_MS=300 npx playwright test speed
node scripts/speed-table.mjs ../docs/perf/data/speed-before.json ../docs/perf/data/speed-after.json
```

### phone-4g-cpu4x (warm visit; before → after)

| Page | TTFB, ms | LCP, ms | Data on screen, ms | INP, ms | JS loaded, KB gzip | Supabase data calls / request | Outside calls / request (first open) |
|---|---|---|---|---|---|---|---|
| Login | 152 → 151 | 232 → 228 | 339 → 357 | 88 → 48 | 204.4 → 138.4 | 0 → 0 | 0 → 0 (— → —) |
| Overview | 151 → 151 | 760 → 776 | 1058 → 955 | 32 → 32 | 449.1 → 230.9 | 35 → 34 | 0 → 0 (0 → 0) |
| US Economy | 151 → 151 | 308 → 288 | 370 → 372 | 24 → 24 | 441 → 228.5 | 8 → 8 | 0 → 0 (0 → 0) |
| Georgia | 151 → 151 | 636 → 352 | 1092 → 1084 | 24 → 32 | 451.4 → 361.1 | 23 → 22 | 0 → 0 (0 → 0) |
| News | 151 → 151 | 652 → 276 | 757 → 632 | 24 → 32 | 439.8 → 227.3 | 15 → 14 | 0 → 0 (0 → 0) |
| Radar | 151 → 151 | 628 → 320 | 670 → 686 | 32 → 24 | 439.8 → 227.3 | 5 → 5 | 0 → 0 (0 → 0) |
| Digest | 151 → 151 | 580 → 244 | 645 → 688 | 24 → 24 | 449.1 → 369.4 | 2 → 2 | 0 → 0 (0 → 0) |
| Company (MSFT) | 151 → 151 | 908 → 896 | 1014 → 1020 | 96 → 104 | 413.1 → 347.7 | 24 → 23 | 0 → 0 (10 → 10) |
| Series (DGS10) | 151 → 151 | 652 → 664 | 848 → 745 | 96 → 152 | 397 → 327.7 | 7 → 7 | 0 → 0 (0 → 0) |
| Watchlist | 151 → 151 | 620 → 300 | 753 → 697 | 32 → 40 | 456.1 → 227.8 | 15 → 15 | 0 → 0 (0 → 0) |
| Portfolios | 151 → 151 | 2396 → 2396 | 2430 → 2465 | 32 → 32 | 439.1 → 344 | 54 → 54 | 0 → 0 (0 → 0) |
| Analytics | 151 → 151 | 1232 → 1748 | 1351 → 1909 | 24 → 32 | 441.1 → 342.3 | 60 → 60 | 0 → 0 (0 → 0) |
| Factsheet | 151 → 151 | 1200 → 1484 | 1270 → 1605 | 24 → 24 | 441.1 → 219.6 | 60 → 60 | 0 → 0 (0 → 0) |

### desktop-1440 (warm visit; before → after)

| Page | TTFB, ms | LCP, ms | Data on screen, ms | INP, ms | JS loaded, KB gzip | Supabase data calls / request | Outside calls / request (first open) |
|---|---|---|---|---|---|---|---|
| Login | 5 → 5 | 24 → 24 | 42 → 51 | 16 → 16 | 204.4 → 138.4 | 0 → 0 | 0 → 0 (— → —) |
| Overview | 60 → 56 | 524 → 652 | 528 → 674 | 16 → 16 | 449.1 → 230.9 | 35 → 34 | 0 → 0 (0 → 0) |
| US Economy | 61 → 60 | 396 → 404 | 424 → 450 | 16 → 16 | 450.3 → 232.1 | 8 → 8 | 0 → 0 (0 → 0) |
| Georgia | 59 → 62 | 464 → 88 | 514 → 683 | 16 → 16 | 460.7 → 364.7 | 23 → 22 | 0 → 0 (0 → 0) |
| News | 63 → 60 | 416 → 412 | 427 → 413 | 16 → 16 | 460.7 → 237.7 | 15 → 14 | 0 → 0 (0 → 0) |
| Radar | 59 → 62 | 404 → 92 | 405 → 425 | 16 → 16 | 449.1 → 230.9 | 5 → 5 | 0 → 0 (0 → 0) |
| Digest | 61 → 65 | 416 → 420 | 472 → 482 | 16 → 16 | 449.1 → 369.4 | 2 → 2 | 0 → 0 (0 → 0) |
| Company (MSFT) | 60 → 57 | 780 → 708 | 841 → 781 | 16 → 16 | 413.1 → 347.7 | 24 → 23 | 0 → 0 (0 → 0) |
| Series (DGS10) | 61 → 60 | 404 → 404 | 428 → 459 | 24 → 40 | 398.2 → 328.9 | 7 → 7 | 0 → 0 (0 → 0) |
| Watchlist | 59 → 60 | 428 → 84 | 437 → 527 | 24 → 24 | 457.3 → 229 | 15 → 15 | 0 → 0 (0 → 0) |
| Portfolios | 62 → 58 | 1328 → 1288 | 1396 → 1387 | 24 → 24 | 456.1 → 354.1 | 54 → 54 | 0 → 0 (0 → 0) |
| Analytics | 60 → 61 | 1168 → 1340 | 1176 → 1398 | 16 → 16 | 441.1 → 344.3 | 60 → 60 | 0 → 0 (0 → 0) |
| Factsheet | 62 → 59 | 1184 → 1232 | 1188 → 1243 | 16 → 16 | 441.1 → 219.6 | 60 → 60 | 0 → 0 (0 → 0) |

### Server-action buttons (before → after)

| Profile | Button | INP, ms | Tap → result on screen, ms |
|---|---|---|---|
| phone-4g-cpu4x | Watchlist: Add AAPL | 72 → 136 | 152 → 265 |
| phone-4g-cpu4x | Watchlist: Remove JNJ | 24 → 72 | — → — |
| desktop-1440 | Watchlist: Add AAPL | 24 → 24 | 39 → 58 |
| desktop-1440 | Watchlist: Remove JNJ | 16 → 16 | — → — |

### Misses against the budget (lab, warm visit)

- Portfolios, phone-4g-cpu4x: LCP 2396 ms (budget < 2000)

The script's own list above checks only TTFB, LCP and INP. The full, honest list is in "Misses" below.

### How much is noise

The after-run was repeated ([data/speed-after-run2.json](data/speed-after-run2.json)); the before-run was made three
times (the first two with a narrower script, numbers in the session's log only). Between two runs of the same code a
page's "data on screen" moved by up to about 250 ms on the phone profile (Analytics: 1351–1621 before, 1491–1909
after). Differences smaller than that say nothing.

| Page, phone, warm | LCP before | LCP after (run 1 / run 2) | Data on screen before | Data on screen after (run 1 / run 2) |
|---|---|---|---|---|
| Georgia | 636 | 352 / 300 | 1092 | 1084 / 892 |
| News | 652 | 276 / 288 | 757 | 632 / 649 |
| Radar | 628 | 320 / 268 | 670 | 686 / 666 |
| Digest | 580 | 244 / 284 | 645 | 688 / 681 |
| Watchlist | 620 | 300 / 292 | 753 | 697 / 777 |
| Overview | 760 | 776 / 844 | 1058 | 955 / 1040 |
| Portfolios | 2396 | 2396 / 2384 | 2430 | 2465 / 2441 |
| Analytics | 1232 | 1748 / 1380 | 1351 | 1909 / 1491 |
| Factsheet | 1200 | 1484 / 1452 | 1270 | 1605 / 1549 |

What the numbers say, plainly:

- **The frame arrives first now** — that is what the owner sees: title and skeleton at the first byte instead of
  "Loading…". On five pages the largest paint is now the frame and LCP roughly halved.
- **The data itself does not arrive sooner.** The reads per request are almost the same (one fewer where the role was
  asked twice); the time until the figures show is unchanged within noise. Only a cache between requests
  (ADR-0104) or fewer, larger reads can change that.
- **Analytics and Factsheet were 0.1–0.6 s slower to show their data in both after-runs** than in the saved
  before-run (on the phone and, less, on the desktop). Analytics is inside the spread of the before-runs; Factsheet is
  slightly above it. **The cause is not established**; it may be noise, or the browser doing the frame's work while
  the data streams in. Not reported as an improvement.
- **The Watchlist's Add** answered in 136 / 104 ms on the phone (72 before) and showed its row after 265 / 217 ms
  (152 before): slower, still inside the budget; cause not established.

## Page JavaScript (M-1602)

First-load JavaScript per page from the build output, gzip, 1 KB = 1000 bytes (`web/e2e/js-budget.spec.ts`, part of
`npm run e2e`; it fails when any page is above 200 KB and has no known misses). **It does not run in CI yet**: the
`e2e` gate in `tools/gates/gates.toml` is switched off ("no web surface yet"), and that file is a harness file the
builder may not change without the owner's yes. Until it is switched on, M-1602 is held only where someone runs
the e2e suite:

| Page | Before, KB | After, KB |
|---|---|---|
| `/account/password` | 209.3 | 141.6 |
| `/auth/confirm` | 208.9 | 141.2 |
| `/company/[symbol]` | 367.4 | 159.5 |
| `/login` | 209.2 | 141.5 |
| `/markets` | 375.3 | 180.2 |
| `/markets/digest` | 359.5 | 153.1 |
| `/markets/georgia` | 373.7 | 178.6 |
| `/markets/news` | 244.7 | 177.0 |
| `/markets/radar` | 246.4 | 178.7 |
| `/markets/us-economy` | 358.2 | 142.4 |
| `/portfolio` | 236.2 | 168.3 |
| `/portfolio/analytics` | 403.6 | 181.2 |
| `/portfolio/analytics/factsheet` | 219.1 | 151.4 |
| `/portfolio/portfolios` | 363.8 | 169.4 |
| `/series/[id]` | 350.8 | 156.3 |

"JS loaded" in the big table is a different, stricter number: everything the browser downloaded for the page,
including Recharts (about 118 KB), which now arrives beside the page instead of in front of it, and the pieces of
prefetched pages. By that number pages are at 220–370 KB (440–460 before). In the lab Overview and US Economy show
about 230 KB only because the fake has no data for their charts; with real data they will load Recharts too.

## Misses against the budget (REQ-1602) — not reported as passing

1. **Live production, warm, phone 4G (M-1601): not measured.** The pages need the owner's login. No page can be
   called a pass on M-1601 from this work.
2. **Portfolios, phone: LCP 2.4 s** (budget 2.0 s), unchanged. Reason: 54 reads per request, long price series read
   in pages of 1000 rows one after another; part of the lab time is the fake database's own work. Needs ADR-0104's
   cache or fewer reads.
3. **Total JavaScript downloaded per page is above 200 KB on every page but Login** (220–370 KB). First-load
   JavaScript, the number the build check holds, is 141–181 KB on every page. If the budget means everything a page
   downloads, every chart page misses it by the size of Recharts; getting under it means a lighter chart library or
   drawing simple charts on the server — a new decision (and a package change), not done here.
4. **TTFB on a cold function: possibly 5–7.7 s on live.** In three of five live runs the first request after an idle
   spell took 7.6 s (phone) and once 5.0 s (desktop) to its first byte; runs started right after were at 0.19–0.29 s.
   The after-run of the live script ([data/live-after-same-deploy.json](data/live-after-same-deploy.json) — the same
   deployment as before, nothing new is live) showed it again: 7615 ms. This fits a cold start of the function that
   runs before every page, but is **not proven** and **not fixed** by Phase 0.
5. **Series page, phone: INP 152 / 112 ms** for the chart-range tap (96 before) — inside the 200 ms budget, the
   closest to it. One earlier before-run measured 240 ms on the same tap.
6. **Analytics and Factsheet**: no improvement, possibly slightly slower (above).

Inside the budget in the lab, warm: TTFB on every page (151 ms phone, of which 150 ms is the throttle; 56–65 ms
desktop); INP on every measured tap (16–152 ms); LCP on every page but Portfolios.

## Not done, not verified

- No cache between requests (REQ-1603, AC-1603, AC-1605): waits for the owner's decision on ADR-0104.
- AC-1604's test "the company page makes its outside reads at most once per symbol per cache window" was not added;
  the lab count shows 10 outside calls on a first open and 0 on the next request. The Watchlist and Portfolios pages
  still start a Yahoo session when they open (`warmYahooSession`), which REQ-1605 does not allow — left as it is and
  reported.
- The function's own region was not read from a function answer (needs a session); `fra1` is the edge that answered.
- An account without a role now sees the page's title above "Your account does not have access yet" (the frame is
  sent before the role is known). No data is shown. Not covered by an e2e test (the fake has only an owner).
- The skeleton shapes are plain grey blocks in the current look; the Warm Desk look comes in a later phase.
- No field data from a real phone.

## Real visits: Vercel Speed Insights (owner, 2026-12-13)

The live pages sit behind the owner's login, so the lab cannot measure them. `@vercel/speed-insights` 2.1.1 is now in
the layout (`web/app/components/SpeedInsightsTag.tsx`): once the owner switches Speed Insights on for the project in
Vercel, every real visit reports TTFB, LCP and INP per route, split by phone and desktop. It loads only on Vercel, from
the site's own address, and reports each address without its query string. The live before/after comparison of this
batch comes from that dashboard; the first numbers are the "before the cache" baseline for ADR-0104. Not verified
here: that data arrives — it can only be seen after the switch is on and the owner has opened a few pages.
