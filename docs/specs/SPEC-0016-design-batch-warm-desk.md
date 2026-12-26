---
id: SPEC-0016
type: spec
title: Design batch — speed, the Warm Desk look, the Signal brand, a Home page, and navigation that works with Back
status: approved
created: 2026-12-13
updated: 2026-12-26
intent: "[[intent]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0103-scheduler-supabase-pg-cron]]"
related:
  - "[[SPEC-0007-wm-analytics]]"
  - "[[SPEC-0011-company-page]]"
  - "[[SPEC-0012-georgia-section]]"
  - "[[SPEC-0013-news-radar-redesign]]"
  - "[[SPEC-0014-analytics-batch2]]"
  - "[[georgia-sources]]"
  - "[[vercel-hobby]]"
  - "[[supabase-free-plan]]"
---

# SPEC-0016: Design batch — speed, Warm Desk, Signal, Home, navigation

At the owner's instruction of 2026-12-13. The owner's list is [design/BRIEF.md](../../design/BRIEF.md); the look is
[design/DESIGN.md](../../design/DESIGN.md) ("Warm Desk", the source of truth) with the four corrections the brief
lists; the brand is [design/brand/README.md](../../design/brand/README.md) ("Signal"). Where this spec and DESIGN.md
disagree on the look, DESIGN.md wins, except where a requirement says it corrects or sharpens it: REQ-1611 … REQ-1614
(the brief's corrections), REQ-1617, REQ-1618, REQ-1641 and REQ-1642.

**From 2026-12-26: [the owner's order of that day](../../design/OWNER-ORDER-2026-12-26.md) ("New design for the whole
site") replaces the look rules of this spec and of DESIGN.md where they differ** — the owner: "This message is my
approval; it replaces the rules of design/DESIGN.md, SPEC-0016, SPEC-0018 (menu order) and SPEC-0023 (REQ-2315) where
they differ." On the look the order now comes first, then DESIGN.md, then this spec. The requirements and criteria it
changes carry the mark "Replaced on 2026-12-26" in their own row, with the old text kept in front of the mark:
REQ-1611, REQ-1612, REQ-1616, REQ-1618, AC-1611 and AC-1612; AC-1616 has checks added under the mark "Added on
2026-12-26", with nothing of it replaced. Everything else in this spec is as approved on
2026-12-13 — speed, the cache, the Signal mark, addresses and Back, tap targets, the Radar and the ride-along fixes
are not touched by the order. (The words "terminal" and "newspaper" for the two themes, in §1 to §3 and AC-1611, are
the old look's; the order gives both themes one layout, one typeface and one card look.)

## 1. Problem and goal

The site feels slow, most of all on a phone; buttons answer late; the browser's Back button loses the tab or filter
the owner was on; some pill rows are cut off with no sign of more; and the look is a generic one with several colours
competing. This batch makes every page fast against a stated budget, gives every page one look in a dark and a light
theme (G8), gives the product its mark and icons, adds a first page that answers "what happened today", and fixes the
small items listed at the end. No number on screen changes (G1): data, calculations and API calls stay as they are,
except where a requirement below says otherwise.

## 2. Users and scenarios

- **Morning on a phone.** The owner opens the site on 4G. The frame of the page is there at once, the Today page
  shows the digest's three points, the portfolio's day change and five markets, and one tap leads to any section.
- **Back.** The owner filters Radar to two themes, goes to page 3, opens an item's source, and presses Back (or swipes
  on the phone): the same themes and page 3 are there.
- **A tap.** The owner taps "Add lot" on a phone: the button shows it was pressed at once and the Signal mark runs
  until the answer arrives.
- **A viewer.** An invited viewer opens the Today page: no portfolio block and nothing from a source that is not
  shareable ([[ADR-0101-data-and-access-model]], G9), cached or not.
- **Bad day.** The prices job failed last night and the digest is missing. Pages still open within the budget from
  the last stored data, the stale badge shows the last update (G4), and the Today page says "No digest yet today"
  instead of an empty box. Google News returns only US-state stories: none is stored.

## 3. Scope

- **In:** speed (measure, fix, measure); Warm Desk tokens, fonts and components on every page in both themes; the
  Signal mark, favicons and web manifest; a Home page; collapsible US Economy and Georgia blocks on Overview; URL
  state and "← Back" links; pressed and pending states and 44 px tap targets; one rule for overflowing pill and tab
  rows; the Radar issues; the ride-along fixes (Google News feed for Georgia, TBCG.L and BGEO.L, both returns on the
  Brinson card, D-050 and D-012 if small).
- **Out:** new data, new calculations, new pages other than Home; the scheduler, pg_cron jobs and Vault
  ([[ADR-0103-scheduler-supabase-pg-cron]]) — not touched; sell lots (SPEC-0015); a Georgian interface (the
  interface stays English — intent §3; Georgian appears only in news headlines); an offline or installable app
  beyond the icons and the manifest; changing the product's name.

## 4. Requirements

Pages, for "every page" below: Home, Overview, US Economy, Georgia, News, Radar, Digest, the company page, the series
page, Watchlist, Portfolios, Analytics, the factsheet, login and the password page.

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-1601 | **Measure first.** Before any fix, every main page is measured on live production in a phone mode (375 px, 4G throttling) and a desktop mode: time to first byte (TTFB), largest paint (LCP), response to a tap (INP), page JavaScript (gzip), and per request the number of Supabase queries and outside calls (Yahoo, Finnhub). The table is saved in the repository; the same measurement runs again at the end and both tables go into the PR. | G8 | must |
| REQ-1602 | **Budget.** TTFB < 400 ms, LCP < 2.0 s on phone 4G, INP < 200 ms, page JavaScript < 200 KB gzip, on every main page with a warm function. A page that misses is named in the after-table with the reason; it is not reported as passing. | G8 | must |
| REQ-1603 | **Stored data is cached between requests.** Data that changes only when a job runs is read from a cache that survives a cold start, and is refreshed after each ingest run or, failing that, by age (at most the ingest interval). The stale badge and "Updated … Tbilisi" keep telling the truth. | G4, G8 | must |
| REQ-1604 | **The cache never widens access.** A cached answer is served only to a reader who could have read it from the database: nothing from a non-shareable source reaches a viewer, and portfolio or other owner-only data is never stored in a cache entry shared between users — a rule of its own, not only a matter of cache keys. A cached read uses the reader's own database rights; a read that goes around them (a server key) is not allowed without an accepted ADR. **A cache that lives across requests is built only after the owner accepts an ADR** that Phase 0 proposes with its measurements: where the cache lives, its keys (role, user), which database client reads, how an ingest refreshes it, and the fallback by age. Until then Phase 0 ships the fixes that need no such cache (REQ-1606, fewer queries per request) and the batch goes on. | G9 | must |
| REQ-1605 | **Outside calls.** The company page is the one approved exception to G6: it reads Yahoo and Finnhub when it opens, owner only, kept 15 minutes ([[SPEC-0011-company-page]] REQ-1110, REQ-1119). This batch keeps that exception and adds no other: its answers stay cached (and survive a cold start once REQ-1604's ADR allows), a viewer causes no outside call, and no other page — Home included — calls an outside API when it opens. | G6 | must |
| REQ-1606 | **The frame shows at once.** Header, navigation and page title render before the data; data blocks arrive after with a skeleton in their place. In-app links are prefetched. Client JavaScript is cut where a server component can do the work. The function region and the Supabase region are confirmed to be on the same continent and the finding is written down. | G8 | must |
| REQ-1611 | **Tokens.** DESIGN.md §2 and §7 become CSS variables for both themes; components use only them. Correction: light `ink3` is `#6E6E73` (the listed `#737378` is 4.36:1 on `bg`). **Replaced on 2026-12-26 by the owner's order:** the token values are the order's two sets — "Light: page #F4F5F7, card #FFFFFF, line #E3E6EB, soft fill #F0F2F5, ink #15181E, ink2 #525966, ink3 #666D7A, accent #2B5A9E with white text, up #1A6B40 on #E5F3EB, down #A23D2F on #FAEAE7, chart lines #2B5A9E, #C08A3E, #8A93A3" and "Dark: page #121315, card #1B1D20, line #2E3136, soft fill #222529, ink #ECEDEF, ink2 #B0B4BB, ink3 #8F949D, accent #E0AC79 with #141414 text, up #74C695 on #1D3327, down #E59A8D on #3A2320, chart lines #8FB4DC, #E0AC79, #8A93A3". They are CSS variables for both themes and components use only them, as before. The old correction of light `ink3` ends with the old value; in its place: "Text contrast at least 4.5:1; correct a shade slightly if the scan asks for it." "Allocation colours stay" (DESIGN.md §2 "Allocation"). Two things follow from the order's own words and are part of this requirement: (a) the order's "down" (`#A23D2F` light, `#E59A8D` dark) is the colour of a loss as text, and "up" of a gain — the old separate `down-text` value ends; (b) every token DESIGN.md builds from the old accent — the tint and its border, the focus halo, the yield curve's band, the single-series bar fill, the accent's hover and pressed shades and the like — is derived from the new accent of its theme, because the order asks "that no old look is left". A token the order neither names nor implies in this way is §9a's point "Tokens the order does not name". | G8 | must |
| REQ-1612 | **Fonts.** Schibsted Grotesk, Newsreader and Red Hat Mono, self-hosted at build time (no request to Google from a visitor); Noto Sans Georgian follows the sans and the mono stacks and Noto Serif Georgian the serif stack, so a Georgian headline never falls to a system font of another shape. IBM Plex and Source Serif are removed. **Replaced on 2026-12-26 by the owner's order:** "One typeface: Schibsted Grotesk for everything. Newsreader goes out of the site and is no longer loaded. Red Hat Mono stays for numbers inside dark tables only." So two families are self-hosted at build time, Schibsted Grotesk and Red Hat Mono, still with no request to Google from a visitor; Noto Sans Georgian still follows the sans and the mono stacks. The serif stack goes with Newsreader; what becomes of Noto Serif Georgian, which followed only that stack, follows from "One typeface": no text is set in a serif any more, so Noto Serif Georgian is no longer loaded either. | G8 | must |
| REQ-1613 | **Theme switch.** One control in the header switches light and dark; the choice is remembered on the device and applied before the first paint (no flash), as the present script does. A first visit follows the device setting. | G8 | must |
| REQ-1614 | **Signal mark.** `SignalMark` in the header and as the section marker of the six Markets sections; the lit cell has its own class so the Digest marker (centre cell) is amber; `thinking` runs the animation, and with reduced motion the home cell breathes instead. Colours and geometry as in the brand README; the mark keeps its dark tile in both themes. | G8 | must |
| REQ-1615 | **Icons.** `favicon.ico`, the SVG icon, the Apple touch icon and a web manifest with the 192, 512 and maskable icons, from `design/brand/`. | G8 | should |
| REQ-1616 | **Every page restyled** to DESIGN.md §3–§5 in both themes: type scale, spacing, buttons, inputs, navigation, tables, KPI tiles, logo tiles (two-letter fallback), sparklines, 52-week range, yield curve, allocation. DESIGN.md §8's checklist holds per page. The factsheet still prints on white paper whatever the theme. **Replaced on 2026-12-26 by the owner's order where DESIGN.md §3–§5 differ from it:** every page is restyled to the order's look in both themes, "same layout" — "No thick black section lines anywhere. Every block is a card: card fill, 1 px line on all four sides, radius 14, padding 20-22 px, no shadow. Gap between cards 16 px. Rows inside a card are parted by a 1 px line."; "Page title 28/700, card title 16/600, big figure 30/600, body 14, meta 12. Headline of Today's main story 34/700. No long description under a page title; sources go in one small line at the end of the page."; "Page width 1200, side padding 40, 16 on a phone." It is done in the order's three pull requests, "so that no old look is left". Where the order is silent (buttons, inputs, tables, logo tiles, sparklines, 52-week range, yield curve, allocation) DESIGN.md §3–§5 still hold, with the new tokens — except the points of §9a, which this requirement does not answer (the height of a control in the two themes among them). The menu's order and look are SPEC-0018's, as reopened on 2026-12-26. DESIGN.md §8's checklist holds per page with two lines reread: "no font outside the three above" as the order's one typeface plus the mono for numbers in dark tables, and "No colour outside this file" as REQ-1618's new first point. The factsheet's white paper is unchanged. | G8 | must |
| REQ-1617 | **Tables hold in both themes.** Mono (dark) and grotesk (light) differ in width: no table overflows its panel or wraps a number at 375 px or 1440 px in either theme; numbers are right-aligned tabular figures. | G1, G8 | must |
| REQ-1618 | **One accent, colour by meaning.** No colour outside DESIGN.md. Charts with more series than the five allocation slots (portfolio lines, Radar themes, News topics, analysts' ratings) are re-mapped to DESIGN.md colours with a direct label on every series; nothing is told apart by colour alone. **Replaced on 2026-12-26 by the owner's order in two points; the rest stands:** (1) "no colour outside DESIGN.md" now reads: no colour outside the order's tokens, the allocation colours, the DESIGN.md tokens the order leaves in place and the Signal mark's brand colours (REQ-1614); the order names three chart line colours for each theme, and a chart with more series than that is §9a's point "Charts with more than three lines". (2) A new rule on the colour of a change, for every page: "green and red only for prices of things one can own (stocks, funds, gold, portfolio). Economy figures and exchange rates are neutral grey with their sign, because higher is not better there." The direct label on every series and "nothing is told apart by colour alone" are unchanged. | G8 | must |
| REQ-1621 | **URL state.** Every tab, filter, range, period, sort and pager that changes what a page shows is in the address: Radar, News, Digest (already), and the chart ranges on the series and company pages, the Portfolios period and view, Analytics tabs and benchmark, the holdings sort. Tabs, filters and pagers add a history entry, so Back and a phone's swipe-back return to the previous state; chart ranges and table sorts replace the current entry (Back leaves the page, and coming back restores them). A copied address opens the same view. The plan lists every control with its file and its address key before the build, and the tests run over that list. A wrong value in the address falls back to the default, never an error. Typed form drafts (planner inputs, shocks, a half-filled lot) are not URL state. | G8 | must |
| REQ-1622 | **"← Back" link** at the top of the company page and the factsheet: it returns to the page the reader came from, with its state; opened directly or from another site, it leads to Watchlist (company) or Analytics (factsheet). | G8 | must |
| REQ-1623 | **Instant response.** Every button and link shows a pressed state on touch; an action that waits for the server shows a pending state at once (disabled, with the Signal thinking mark and a text status) and cannot be sent twice. The response is measured before and after on a phone viewport. Hydration is checked: no page logs a hydration error, and a control works as soon as it is visible. | G8 | must |
| REQ-1624 | **Tap targets.** On a phone every control is at least 44 × 44 px to the finger, whatever its drawn size; a text link inside a sentence is exempt (WCAG 2.5.8). | G8 | must |
| REQ-1625 | **Overflowing pill and tab rows — one rule everywhere** (section tabs, News topics and regions, Radar themes, period pickers): desktop wraps onto a second line; a phone scrolls sideways with a fade at the cut edge and an arrow that scrolls the row; the fade and arrow show only on a side that has more. The selected pill is scrolled into view. | G8 | must |
| REQ-1631 | **Home page "Today"** at `/` (the redirect from `/` to Markets is removed; login lands here): the latest digest's top three points with a link to the Digest; the portfolio's day change; five markets from Overview's tiles with their day change; Radar items published today or yesterday, Tbilisi time; quick links to every section. A reader sees in each block only what they may read on the page it links to — for a viewer that means no portfolio block and nothing from a non-shareable source; a block with nothing readable is left out. Built from the same stored data and components as the pages it links to — no new number and no new source. Each block has an honest empty or stale state. | G1, G4, G9 | must |
| REQ-1632 | **Overview blocks.** US Economy and Georgia appear on Overview as collapsible blocks: three or four key numbers each, from the registry like the full pages (G2), and a "Full page →" link. Open or closed is remembered on the device and applied before the first paint, with no jump. The full pages stay. | G2, G8 | must |
| REQ-1641 | **Radar themes.** Theme pills and tags use neutral icons in the text colour; the active pill is the accent tint; no sparkle icon; no per-theme colour. The donut follows REQ-1618. This replaces SPEC-0013 REQ-1304's "icon, colour" wording. | G8 | must |
| REQ-1642 | **Radar labels.** The group reads "IFIs" (not "IFIS"). Rule for the whole site: uppercase styling never changes a mixed-case abbreviation — such labels are shown as written, also in the dark theme, whose headings DESIGN.md sets in capitals. | G8 | must |
| REQ-1643 | **Radar logos.** An institution without a real logo shows two letters (SRB "SR", FDIC "FD", World Bank "WB"), or its real logo where the logo rules already allow one. | G8 | should |
| REQ-1644 | **Radar order.** Institutions with no feed (IMF, IADI, EBRD) come last, inside "More", each marked "no feed" — EBRD too. | G4 | must |
| REQ-1651 | **Georgia news from Google News.** A probe from a GitHub runner comes first; the feed is added only if the probe returns items. English feed, query `Tbilisi OR "Georgian Dream" OR "Georgia's"` with `when:2d` and `hl=en-US&gl=US&ceid=US:en`; never the bare word "Georgia". Items about the US state are dropped by title and publisher rules (Atlanta, Savannah, Georgia Tech, Bulldogs, Kemp and the like). The publisher's name from the feed's `<source>` is stored and shown; an item whose title equals one already stored from another outlet is dropped — compared in lower case, without punctuation, extra spaces and a trailing "- Publisher". The source row is owner-only until its terms are recorded in [[georgia-sources]]. No government-leaning outlet and no Alia (D-069). | G3, G4, G9 | must |
| REQ-1652 | **TBCG.L and BGEO.L** are emerging-market equity by default; the owner's own class for a ticker still wins. | G1 | must |
| REQ-1653 | **Brinson card shows both returns.** When a class is left out for want of an ETF return, the card shows the Brinson portfolio return and the time-weighted return side by side, each named, with the reason for the gap. | G1 | must |
| REQ-1654 | **D-050 and D-012** are closed if what remains is small; otherwise the todo says what remains. | G1 | could |

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-1601 | Given live production before any fix, When the measurement runs, Then a table with every main page × phone/desktop × TTFB, LCP, INP, JS size, Supabase queries and outside calls is in the repository; and again after the fixes. | You read the before/after table in the speed PR and in the closing note. | The saved tables; the measuring script in the repository so the run can be repeated. |
| AC-1602 | Given the fixes are live, When each main page is measured warm on phone 4G, Then it meets REQ-1602 or is listed as a miss with its reason. | You open the site on your phone on mobile data: header and title appear first, grey placeholders stand where the data will come. | The after-table (lab numbers from the script, warm and cold listed apart); a JS-size check in the build that fails above 200 KB gzip per page. |
| AC-1603 | Given a viewer and an owner request the same page one after the other, When the answer comes from the cache, Then the viewer's page holds no row from a non-shareable source and no portfolio data. | Not visible on screen — a test proves it. | Test: cache keys carry the role (and the user for portfolio data); e2e with the fake Supabase in both roles, in both orders. |
| AC-1604 | Given a page opens, When its requests are counted, Then every page except the company page makes 0 outside calls; the company page makes its Yahoo/Finnhub reads at most once per symbol per cache window, and none for a viewer. | Not visible on screen — a test proves it. | The existing build scan and timing e2e, extended to Home; a test counting the company page's fetches on a second open. |
| AC-1605 | Given an ingest run stored new data (or the fallback age passed), When a page is opened, Then it shows the new data and "Updated … Tbilisi"; given a failed source, the stale badge still shows its last update. | After the morning run the pages show the new time; a failed source still carries its "stale" badge. | Test on the refresh path with the fake Supabase: before → refresh → after; the existing stale tests. |
| AC-1606 | Given a slowed database, When a page is requested, Then header, navigation and title are in the first bytes and each data block has a skeleton until it arrives; in-app links are prefetched; the function and Supabase regions are written in the speed PR. | You see the page's frame before its numbers. | e2e with a delayed fake Supabase: the title is visible while a skeleton is; the regions noted in the PR. |
| AC-1611 | Given any page in either theme, When its styles are scanned, Then every colour is a DESIGN.md token and every font is one of the three (plus the Georgian fallbacks). | You switch the theme on any page: charcoal terminal look in dark, off-white newspaper look in light, the same layout. | Test: a scan of the app's styles for colour values outside the token file and for other font names; axe contrast run on every page in both themes (4.5:1 text). **Replaced on 2026-12-26 by the owner's order:** "every colour is a DESIGN.md token and every font is one of the three" now reads: every colour is one of the order's tokens, an allocation colour, a DESIGN.md token the order leaves in place or a brand colour of the Signal mark (REQ-1614), and every font is Schibsted Grotesk, or Red Hat Mono on a number inside a table in the dark theme (plus the Georgian fallback); Newsreader is in no style and is not loaded. The cell "What you will see or do" of this row ("charcoal terminal look in dark, off-white newspaper look in light") is the old one; it now reads: you switch the theme on any page and see the same cards and the same layout in both — a light grey page with white cards, a dark page with dark cards — and no thick black line above a section. The proof is the same scan, moved to the new rules ("Update the design tests to the new rules"), with two additions. (1) Thick lines: no section, block or card has a border wider than 1 px on any side, nor a border in the ink colour; a keyboard focus ring is exempt. (2) The colour of a change: on a change — a figure's rise or fall — an up or down colour, or its soft ground, stands only on a price of a thing one can own. The test checks, on the sample data: a key figure's change and an exchange rate's change on a country page, the lari rows and the policy-rate and inflation cards on Today (all neutral grey with their sign, in both themes), and the watchlist's movers and a holding's day change on Portfolio (up or down colour allowed). A colour that is not a change — a Delete button's red, an error text — is not judged by this rule. The axe contrast run on every page in both themes stays as it is (4.5:1 text); "loosen no accessibility, viewer or data check". |
| AC-1612 | Given a Georgian headline in News, When it renders in each theme, Then its glyphs come from Noto Sans/Serif Georgian. | You open Georgia news and see Georgian headlines in a clean, even letterform in both themes. | e2e: the font the browser really used for a Georgian headline (the rendered-fonts read, not the declared family); a screenshot in both themes. **Replaced on 2026-12-26 by the owner's order:** as a consequence of "One typeface" there is no serif headline left and Noto Serif Georgian is not loaded (REQ-1612), so the glyphs of a Georgian headline come from Noto Sans Georgian in both themes; the test and the screenshots are otherwise the same. |
| AC-1613 | Given the theme was set to dark, When the site is reopened, Then it paints dark from the first frame. | You pick dark, close the tab, come back: dark, with no white flash. | e2e: `data-theme` is set before first paint with a stored choice. |
| AC-1614 | Given the Digest section marker, When it renders, Then its centre cell is amber; and with `thinking` the amber cell travels, or breathes under reduced motion. | You see the small 3 × 3 mark next to each Markets section with the lit square in a different place; on Digest it is the middle one. | Unit test on `SignalMark` for all six sections and the thinking state. |
| AC-1615 | Given the site in a browser tab and saved to a phone's home screen, Then the Signal icon shows. | You see the mark in the browser tab; "Add to Home Screen" shows the same icon. | e2e: the icon links and the manifest answer 200 with the right sizes. |
| AC-1616 | Given every page at 375 px and 1440 px in light and dark, Then nothing overflows sideways, no number wraps, and DESIGN.md §8's checklist holds. | You look through the screenshots the agent saved for each page — four per page. | Screenshots at both widths and themes saved per phase; e2e: no horizontal overflow of the page or of a table's panel, on every page in both themes. **Added on 2026-12-26 by the owner's order; nothing above is loosened:** the page's content is at most 1200 px wide with 40 px side padding on a computer and 16 px on a phone; every block is a card (1 px line on all four sides, radius 14, no shadow) with 16 px between cards; on a phone there is "one column in the same order, key figures two by two, no sideways scroll of the page, targets at least 44 px". The pictures: "Pictures of each changed page, computer and phone, light and dark, in docs/screens." Proof: the design tests updated to these rules, beside the overflow check, which stays. They read computed values on each page: the width of the content's widest box (at most 1200 px, the side padding outside it — §9a, "Which box is 1200"), the side padding (40 px, 16 px on a phone); a card's border (1 px on all four sides), radius (14), padding (20 to 22 px), no shadow, and 16 px between cards; rows inside a card parted by a 1 px line; the type sizes and weights — page title 28/700, card title 16/600, big figure 30/600, body 14, meta 12; no long description under a page title; and the sources in one small line at the end of the page. |
| AC-1621 | Given Radar with two themes on page 3 (and likewise each control named in REQ-1621), When the reader follows a link and presses Back, Then the same themes and page 3 show; and the address alone reproduces the view in a new tab. | You change a tab or filter, go somewhere else, press Back (or swipe back on the phone): you are where you were. | e2e per control in the plan's list: change → navigate → `goBack()` → same state; open the copied address → same state; a nonsense value → the default view, HTTP 200. |
| AC-1622 | Given the company page opened from Watchlist with a filter set, When "← Back" is pressed, Then Watchlist shows with that state; opened directly, it leads to Watchlist. Same for the factsheet and Analytics. | You open a company, tap "← Back", and land where you came from. | e2e for both pages, both entries. |
| AC-1623 | Given a phone viewport and a slowed server, When a server action's button is tapped, Then within 100 ms it is disabled and shows the thinking mark and a status text, and a second tap sends nothing. | You tap "Add lot" on your phone: it reacts under your finger and the little mark runs. | e2e with a delayed action: pending state within 100 ms, one request only; the INP before/after table; e2e: no hydration error in the console on any page. |
| AC-1624 | Given a 375 px viewport, When every link, button, pill and input is measured, Then its tap area is at least 44 × 44 px (text links inside a sentence excepted). | Not easy to judge by eye — a test proves it; you can check that small pills are easy to hit. | e2e: tap-area measurement over every page at 375 px. |
| AC-1625 | Given a pill row wider than the screen, Then at 1440 px it wraps and every pill is visible; at 375 px it scrolls sideways with a fade and an arrow on each side that has more, and none when it fits. | On Radar on your phone you see the themes fade out at the right edge with an arrow; on the desktop they wrap to a second line. | e2e on Radar themes, News topics and the section tabs at both widths; screenshots. |
| AC-1631 | Given the owner signs in, Then `/` shows Today with the five blocks of REQ-1631, each number equal to the one on the page it links to; a viewer sees no portfolio block and no item from a non-shareable source in any block; with no digest today the block says so; `/` no longer redirects to Markets. | You sign in and land on Today; each figure matches the page behind its link. | e2e in both roles, with and without a digest; a test that Today's numbers come from the same functions as the source pages. |
| AC-1632 | Given Overview, When a block is collapsed and the page is reopened, Then it is still collapsed; "Full page →" opens the full page. | You fold "Georgia" on Overview, come back later, and it is still folded. | e2e: toggle → reload → state kept; the block's numbers equal the full page's. |
| AC-1641 | Given Radar, Then no theme pill or tag has its own colour or a sparkle icon, the active pill is the accent tint, the group reads "IFIs", SRB, FDIC and World Bank show two letters or a logo, and IMF, IADI and EBRD are last, under "More", marked "no feed". | You open Radar and see grey icons, one accent colour, "IFIs", two-letter tiles, and the three feedless institutions at the end. | e2e on the Radar page (labels, order, classes, "no feed" on all three); a test that no uppercase style sits on a mixed-case label; the colour scan of AC-1611; a test that every chart series carries a text label (REQ-1618). |
| AC-1651 | Given saved real Google News responses, When the parser and filter run, Then Georgia-the-country items are kept with their publisher, US-state items and duplicates of stored outlet items are dropped, and a second run stores nothing new. | You open Georgia news and see items with the publisher's name ("Reuters", "RFE/RL"…), none about Atlanta or the Bulldogs. | The runner probe's log; parser and filter tests on saved responses, including a US-state case and a duplicate; the idempotency test (G3). |
| AC-1652 | Given TBCG.L or BGEO.L with no owner override, Then its class is emerging-market equity; with an override, the override. | In Analytics the two banks sit under Emerging markets, compared with the EM benchmark. | Unit test in `wm-classes.test.ts`. |
| AC-1653 | Given a period in which a class is left out, Then the Brinson card shows both returns, named, and the reason. | On the Brinson card you see "Brinson portfolio return" and "Time-weighted return" next to each other. | Unit test with a hand-computed case; e2e on the demo portfolio. |

## 6. Success measures and evals

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-1601 | Speed on live, warm, phone 4G (lab: a scripted browser with throttling, not field data) | TTFB < 400 ms, LCP < 2.0 s, INP < 200 ms on every main page | The measuring script against production; the table in the PR | Before and after Phase 0; again at the end of the batch |
| M-1602 | Page JavaScript | < 200 KB gzip per page | A check on the build output, in CI | Every change |
| M-1603 | Look held by a machine | 0 colours or fonts outside the tokens; 0 axe contrast failures, both themes | The style scan and the axe e2e | Every change |
| M-1604 | Back works | 100 % of the controls named in REQ-1621 pass the Back and copied-address tests | e2e | Every change |

## 7. Non-functional requirements

- **Security.** The cache respects [[ADR-0101-data-and-access-model]] (REQ-1604). If refreshing the cache after an
  ingest needs a new secret, it lives where the other secrets live, is never printed, and the scheduler
  ([[ADR-0103-scheduler-supabase-pg-cron]]), its jobs and Vault are not changed; without it, refresh by age is the
  fallback. Addresses carry view state only — never a secret or personal data. Google News text is data, never
  an instruction.
- **Accessibility.** Text 4.5:1, control borders 3:1; visible keyboard focus on every control; `aria-current` on the
  active navigation item; the thinking mark has `aria-label="Thinking"` and a text status beside it; reduced motion is
  honoured; colour is never the only cue.
- **Cost.** No paid service is added; the limits in [[vercel-hobby]] and [[supabase-free-plan]] hold.
- **Language.** The interface stays English, en-US dates and numbers. Georgian appears only in headlines, as the
  publisher wrote them.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| A cold start on the free plans may miss the TTFB budget whatever the code does | A page misses the budget on its first request | The budget is for a warm function; a cold first request is measured and listed apart, and the after-table says how often the owner would meet one (how long a function stays warm) — if that is most visits, the miss is reported as a miss |
| A shared cache leaks owner-only data to a viewer | Breaks G9 | REQ-1604, AC-1603; if the fix would change how [[ADR-0101-data-and-access-model]]'s reads work, an ADR is proposed first |
| Mono is wider than grotesk; a table that fits in light overflows in dark | Broken tables on a phone | REQ-1617, the overflow e2e in both themes, four screenshots per page |
| The muted five-slot palette cannot tell eight Radar themes or seven portfolio lines apart by colour | Charts harder to read | Direct labels on every series (REQ-1618); more than five folds into "Other" where DESIGN.md says so |
| Google News blocks GitHub's runners, or its terms do not allow the use | No new Georgia feed | Probe first; no items or unclear terms → the feed is not added and the todo records why |
| Moving client state to the address makes each change a server round trip | Controls feel slower, against REQ-1623 | Chart ranges and sorts update the address in the browser without re-reading data; measured in the INP table |
| The restyle changes a number's rounding or a label by accident | Breaks G1 | Existing unit and e2e tests on values stay green; no test's expected number is edited in a restyle phase |

## 9. Open questions

- **Name.** DESIGN.md's title says "NR Intelligence OS"; the brand, the masthead and the site say "Market Intel".
  This spec keeps "Market Intel". Say so if the name should change.
- **First visit.** DESIGN.md says themes are chosen, not auto-inverted. This spec reads that as: the saved choice
  always wins, and only a first visit follows the device. The alternative is always dark (or light) on a first visit.
- **Chart colours.** REQ-1618 follows from DESIGN.md (no colour outside it), not from the brief: charts that use eight
  colours today (Radar themes, News topics, portfolio lines, analysts' ratings) get DESIGN.md's muted colours plus a
  label on every series. Say so if those charts should keep their own palette. **Since 2026-12-26** the chart
  colours are REQ-1618's new first point (the order's three chart lines for each theme), and what a fourth line takes
  is §9a's point "Charts with more than three lines".

## 9a. Points the owner's order of 2026-12-26 does not settle — nothing is decided here

The spec check allows three open questions in §9, and §9 holds three; these are put to the owner in the report
instead, as SPEC-0023 §10 does. Each row is a point where the order's words and this spec meet without the order
deciding it. The "recommended reading" is Claude's proposal, not a decision: it holds only until the owner says
otherwise, and an answer replaces the row.

| Point | What the order says, and what it leaves open | Recommended reading |
|---|---|---|
| Charts with more than three lines | The order names three chart line colours for each theme. Some charts draw more: Today's "How the markets compare" has four lines (SPEC-0023 REQ-2308), and REQ-1618 names charts of five to eight series. The order does not say what colour a fourth line takes. | The first three series take the order's three colours in their order; further series take the allocation colours, which the order keeps, and every series keeps its direct label (REQ-1618), so no line is told apart by colour alone. |
| Tokens the order does not name | After REQ-1611's two consequences (the loss text colour; everything built from the accent), DESIGN.md still has tokens the order gives no value for: row hover, zebra rows, the dark `bar`, `link`, and the neutral control colours (fill, border, hover, pressed, disabled). | The order's "soft fill" stands for row hover and for the track of a segmented control; every other unnamed token keeps its DESIGN.md value unless the contrast scan asks for a shade to be corrected. |
| Which box is 1200 | "Page width 1200, side padding 40, 16 on a phone." The order does not say whether the 1200 px include the side padding. | 1200 px is the content's widest box and the side padding lies outside it (so the page's frame is at most 1280 px wide on a computer); AC-1616's test measures that box. |
| The two theme sizes of a control | DESIGN.md §5 gives buttons and inputs different heights in light and dark (40 / 36). The order says "both themes, same layout" and gives no control size. | One size in both themes, the light theme's (40, small 34), because "same layout" is the order's heading for the look; nothing below 44 px to the finger on a phone either way (REQ-1624). |

## Change history

- 2026-12-26 — reopened after approval for the owner's order of that day (new design,
  [design/OWNER-ORDER-2026-12-26.md](../../design/OWNER-ORDER-2026-12-26.md)); only the look rules change: REQ-1611
  (the two new token sets; the old `ink3` correction ends), REQ-1612 (Newsreader out, one typeface, the mono for
  numbers in dark tables), REQ-1616 (cards, the new type scale, page width 1200), REQ-1618 (colours outside the new
  tokens; green and red only for prices of things one can own), AC-1611, AC-1612, AC-1616, and the paragraph on which
  document wins, under the title. The old text of each stays in its row in front of the mark "Replaced on
  2026-12-26". Nothing was deleted or renumbered; no speed, cache, access, address, accessibility or data requirement
  changed. §9a lists the points the order does not settle. (AC-1616 is added to, not replaced.)
- 2026-12-26 — after one round of the spec reviewer (needs changes), settled from the order's own words, not by a
  new decision of the owner: "down" is the loss text colour and every token built from the old accent follows the
  new one (REQ-1611); Noto Serif Georgian is no longer loaded (REQ-1612, AC-1612); REQ-1616 defers to §9a and to
  SPEC-0018 for the menu; the Signal mark's brand colours are allowed colours (REQ-1618, AC-1611); AC-1611's rule on
  thick lines and on the colour of a change made exact; AC-1616 names the computed sizes it reads. §9a keeps four
  points: charts with more than three lines, tokens the order does not name, which box is 1200, the two theme sizes
  of a control.

- 2026-12-13 — first version, from the owner's brief of 2026-12-13; spec-reviewer round 1 (needs-changes, 3 high): the
  cache waits for an ADR, G6's company-page exception stated, the viewer's Today page defined; criteria sharpened.
