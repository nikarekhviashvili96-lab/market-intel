# Design batch brief (owner, 13 Dec 2026)

Sources in this folder: `DESIGN.md` (Warm Desk, the source of truth for the look) and `brand/` (Signal mark: SVGs, PNG icons, favicon, `code/SignalMark.tsx`, `code/signal-thinking.css`, `README.md`). Data, calculations and API calls do not change unless this brief says so.

## Phase 0: speed, measured first (the owner says the whole site feels slow, most of all on a phone)
- Measure every main page on live production, in mobile (4G throttling) and desktop modes: TTFB, LCP, INP, JS bundle size, and the number of Supabase queries and outside calls (Yahoo, Finnhub) per request. Save the table.
- Budget: TTFB < 400 ms, LCP < 2.0 s on mobile 4G, INP < 200 ms, page JS < 200 KB gzip.
- Likely causes, from the repo: pages are dynamic (auth) and re-read Supabase and Yahoo on every request; the cache is in-memory per instance (`makeCache`) and is lost on a cold start; no Suspense streaming. Functions run in `fra1`: confirm the Supabase region is also in Europe.
- Fix directions: the data changes every 2 hours, so cache it (Next data cache / `unstable_cache` with tags, revalidated after ingest); Suspense streaming so the page shell shows at once; Yahoo and Finnhub calls cached; Link prefetch; less client JS.
- Measure again at the end and put a before/after table in the PR.

## Corrections to DESIGN.md and the brand files (audit, 13 Dec)
1. Georgian text: Red Hat Mono, Schibsted Grotesk and Newsreader have no Georgian glyphs. Add Noto Sans Georgian (with the sans and mono stacks) and Noto Serif Georgian (with the serif stack).
2. `SignalMark.tsx` bug: the Digest marker's lit cell is the centre cell (1,1), which gets class `core`; `.core { fill:#555 }` in the CSS overrides the amber fill, so the Digest marker never lights. Give the lit cell its own class (`lit`, amber in CSS) whatever its position. The static SVGs are correct.
3. Light `ink3` #737378 on `bg` #F6F6F4 is 4.36:1, under 4.5:1. Use #6E6E73.
4. Load fonts with `next/font`, not the Google `<link>`. Mono (dark) and grotesk (light) have different widths: check every table in both themes.

## Owner requests
1. **Home page ("Today")**, the first page after login: the digest's top 3 points, the portfolio's day change, 5 markets, new Radar items, quick links. Not in the design canvas: build it from DESIGN.md tokens and existing components.
2. **Overview**: US Economy and Georgia shown as collapsible summary blocks (3–4 key numbers each and a "Full page →" link). The open/closed state is remembered. The full pages stay as they are.
3. **Back navigation**: every tab, filter and pager goes into the URL (searchParams), so the browser Back button and phone swipe work. A "← Back" link on the company page and the factsheet.
4. **Buttons respond badly, mostly on a phone**: measure first (Playwright, mobile viewport, INP). Then: an instant pressed/pending state (useFormStatus / useTransition, with the Signal thinking animation), Link prefetch, at least 44 px tap targets on phones, check hydration.
5. **Overflowing pill and tab rows**: on Radar the theme pills after "Payments" are cut off with no sign of more. Desktop: wrap. Phone: sideways scroll with an edge fade and an arrow. Same rule for every pill or tab row (News topics, section tabs).

## Live Radar issues (owner's screenshot)
- Theme pills have separate coloured icons (orange, green, pink, a sparkle on AI) and the active pill is bright blue. This breaks DESIGN.md (one accent, no rainbow, no sparkle): neutral icons, active = accent tint.
- Section label "IFIS": CSS uppercase turned "IFIs" into "IFIS". Show "IFIs" without uppercase, or "International financial institutions".
- SRB, FDIC and World Bank show one letter (S, F, W) instead of a logo. DESIGN.md's fallback is two letters: two letters or the real logo.
- IADI and IMF ("no feed") take places in the first rows: move them to "More" or the end. In "More: EBRD…", EBRD has no feed: show that too.

## Small fixes that ride along
- **Georgian news (D-069, owner's final decision)**: no government-leaning outlets, no Alia. Add a **Google News RSS feed in English** about Georgia: query `Tbilisi OR "Georgian Dream" OR "Georgia's"`, `when:2d`, `hl=en-US&gl=US&ceid=US:en`. Never the bare word "Georgia" (it matches the US state). Filter out US-state items by title and source (Atlanta, Savannah, Georgia Tech, Bulldogs, Kemp and similar). Links are news.google redirects: store the publisher's name from `<source>`, and drop duplicates of items already stored from OC Media, JAMnews and others by title. Check it with the runner feed probe first.
- **TBCG.L and BGEO.L asset class**: Yahoo's country "United Kingdom" puts them in UK equity, so Brinson compares Georgian banks with EWU. Add both to the `KNOWN` map as `em_equity`. The owner's override still wins.
- **Brinson card**: when a class is left out for want of an ETF return, the Brinson portfolio return can differ from the TWR. Show both numbers side by side.
- **D-050 and D-012**: not in PR #95. Check whether they are still in the todo and do them if they are small.

## Process
This changes the UI's structure, so write a SPEC first and stop for the owner's `/approve spec N`. Then build.
