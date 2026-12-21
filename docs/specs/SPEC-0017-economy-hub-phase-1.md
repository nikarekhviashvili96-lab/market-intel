---
id: SPEC-0017
type: spec
title: Economy hub, phase 1 — one Economy section and one country template, with no new data
status: approved
created: 2026-12-21
updated: 2026-12-21
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0104-cross-request-data-cache]]"
related:
  - "[[SPEC-0002-overview-and-economy-us]]"
  - "[[SPEC-0012-georgia-section]]"
  - "[[SPEC-0016-design-batch-warm-desk]]"
---

# SPEC-0017: Economy hub, phase 1 — one Economy section and one country template, with no new data

## 1. Problem and goal

Today the economy of the United States and of Georgia are two tabs inside Markets, each built as its own page with its
own layout. The owner wants countries to become a section of their own, "Economy", next to Markets, where every
country is the same page (intent §1 "Economy hub", owner, 2026-12-21). This spec is phase 1 only: the two existing
pages move into the new section on one template, and **no data is added and none is lost** — the same figures,
charts, news and notes, from the same stored data. It serves G10 (one template) and G12 (no data added, none lost),
and keeps G2, G4, G6, G8 and G9 true on the moved pages. New countries, a calendar's data and the AI intro paragraph
(G11) are later phases with their own specs.

## 2. Users and scenarios

1. The owner opens the site on a laptop, sees **Today · Markets · Economy · Portfolio** at the top, clicks Economy and
   lands on the United States; one click on "Georgia" shows the same page shape with Georgia's content.
2. The owner opens an old bookmark, `/markets/georgia`, on a phone: it opens the new Georgia page, and all four
   section names are in the header at phone width.
3. An invited viewer opens Economy → Georgia: every tile that is not shareable shows the same "not available to
   viewers" note as before, and the Georgia news block says what it said before.
4. A bad day: the Pension Fund's figures have not arrived for several days (as now). The Pension Fund tiles show the
   same "stale" badge as on the old page, and the rest of the page is unaffected (G4).
5. A bad day: someone types `/economy/france`. There is no such country: the site answers "not found", not an empty
   template.

## 3. Scope

- **In:** a top-level section "Economy" with one tab per country (United States, Georgia); the addresses
  `/economy/united-states` and `/economy/georgia`; one country template that both pages are built from; redirects
  from the old addresses; "Today" as a named item in the top navigation; Markets keeps Overview, News, Radar and
  Digest; every link inside the site points at the new addresses.
- **Out:** the AI intro paragraph (a later phase with its own cost ceiling — owner, 2026-12-21); any new country
  (phases 2 and 3); any new series, source, table or migration — if one turns out to be needed, the work stops and
  the owner is told why; data for the calendar block; a page comparing countries; any change to the News page, the
  Radar, the Digest, the series pages or the Overview's figures; addresses typed with a trailing slash or capital
  letters (they behave as the framework makes them behave today); the Regulatory Newsletter (intent §4).
- **What this changes in approved specs** (they are not edited; this list is the record, and approving this spec
  approves these changes):
  - [[SPEC-0016-design-batch-warm-desk]] — the header's sections were two buttons, Markets and Portfolio (the
    owner's design decision of 2026-12-15); they become four: Today, Markets, Economy, Portfolio. REQ-1631's "quick
    links to every section" on Today now list United States and Georgia under Economy. The look of the buttons and
    of the section tabs is unchanged.
  - [[SPEC-0002-overview-and-economy-us]] — the US Economy page moves from the Markets tab `/markets/us-economy` to
    `/economy/united-states`; its content is unchanged.
  - [[SPEC-0012-georgia-section]] — the Georgia page moves from the Markets tab `/markets/georgia` to
    `/economy/georgia`; its content is unchanged; News → Georgia stays where it is.

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-1701 | **Top navigation.** The header shows four section items in this order: Today, Markets, Economy, Portfolio (the logo keeps its link to Today). Which one is marked as current: Today only on `/`; Economy on every `/economy/…` address; Markets and Portfolio as today — a series page (`/series/…`) stays under Markets, also when it was opened from a country page. At 375 px width all four items are inside the header with none cut off, and the page never scrolls sideways. | G8, G10 | must |
| REQ-1702 | **Addresses.** The countries are `/economy/united-states` and `/economy/georgia`, shown as tabs "United States" and "Georgia" inside the section. `/economy` leads to the United States with a temporary redirect, so that it can become a page of its own later. The old addresses lead to the new pages for good, in one step and keeping anything after `?`: `/markets/us-economy` → `/economy/united-states`; `/markets/georgia` and the older `/georgia` → `/economy/georgia`. An address of a country that is not in the list answers "not found". | G12 | must |
| REQ-1703 | **One country template.** Both pages are produced by one page from one entry per country. The entry is data only: the country's name, address and description line; its indicator groups (which stored series are tiles, with which of the existing tile kinds, and which charts); which stored news it shows; and what goes into "More for this country". The template has G10's four blocks — the **intro paragraph** (its place is reserved; phase 1 shows nothing there), **Indicators** (tiles and their charts), **Calendar** and **News** — and one optional area, **More for this country**, for what a country has beyond them (intent §5, question 2). The order is the same for every country: intro, Indicators, More for this country, Calendar, News. The template holds no branch on a country's name; adding a country later means adding an entry and registry rows, not page code. | G10 | must |
| REQ-1704 | **No data lost, none added.** United States shows what `/markets/us-economy` shows today: the four key figures (CPI year-on-year, Fed funds rate, unemployment rate, payrolls monthly change), the charts "Inflation vs the Fed funds rate" and "Payrolls and unemployment" with their captions, and the sources footer with the FRED notice. Georgia shows what `/markets/georgia` shows today: the National Bank of Georgia tiles (policy rate, GEL/USD, GEL/EUR), the Geostat tiles (CPI, unemployment, GDP), the chart "Inflation vs the policy rate", the Pension Fund of Georgia's five tiles and the chart of the three pension portfolios (as "More for this country"), the five latest Georgia headlines of the four topics with the link "All Georgia news", and the sources footer. Every value, label, unit, "stale" badge, viewer note, empty-state sentence and link to a series page is the same as before, and a series that fails or is late affects only its own tile (G4); labels and units still come from the registry. The only things on the new pages that the old pages did not have are: the block headings, the two lines of REQ-1705 with their one link, and the country tabs. | G12, G2, G4 | must |
| REQ-1705 | **A block with nothing stored says so.** No release calendar is stored for any country today, so the Calendar block of both countries shows one line, "No calendar yet". No news list is shown on the old United States page, so its News block shows one line, "No country news yet", with a link to Markets → News. The United States has nothing for "More for this country", so that area is left out there. Nothing is invented to fill a block. | G10, G12 | must |
| REQ-1706 | **Markets and Today after the move.** Markets has four tabs: Overview, News, Radar, Digest. The Overview's "US Economy" and "Georgia" blocks stay, with the same figures, and open the new pages; Today's quick links list United States and Georgia under their new addresses. Nothing in the site's own code — a link, a tab, a button, a test — names an old address, except the redirect list and its test. | G12 | must |
| REQ-1707 | **Same access, same rules.** The Economy section is for signed-in people only (intent §3): signed out → the login page; an account without a role → "no access"; a viewer sees exactly what a viewer saw on the old pages. Opening a page calls no outside service (G6) and makes no more database reads than the old page did. No migration, no new series, no new source. What is kept between requests (ADR-0104) is keyed by series and news source and by the reader's role, never by address, and stays as it is. | G6, G9 | must |

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-1701 | Given a signed-in owner at 1440 px and at 375 px, When any page is open, Then the header's section navigation lists Today, Markets, Economy, Portfolio in that order; at 375 px each item's box lies wholly inside the screen and the page has no sideways scroll; the current item is Today on `/`, Economy on `/economy/georgia`, Markets on a series page opened from a Georgia tile. | You open the site on your phone and see the four names at the top; Economy is highlighted when you read a country. | e2e `web/e2e/economy.spec.ts` "four sections, also on a phone"; screenshots at 375 and 1440 px, light and dark |
| AC-1702 | Given the addresses of REQ-1702, When each old one is requested (also with `?x=1` added), Then the first answer is a permanent redirect straight to the new address with the same `?x=1`, with no second redirect; `/economy` answers with a temporary redirect to `/economy/united-states`; `/economy/france` answers "not found". | You open an old bookmark and arrive on the new page. | e2e `economy.spec.ts` "old addresses lead to the new pages in one step"; unit test of the redirect list in `web/next.config.ts` |
| AC-1703 | Given a record of `/markets/us-economy` and `/markets/georgia` taken before any page is moved — every figure with its label, value and note, every chart's title, caption and plotted series, every headline with its topic, every credit line and every link to a series page; taken as owner and as viewer; from demo data that includes a stale Pension Fund tile, a tile hidden from viewers and the empty Georgia news state; and checked item by item against the list of blocks read from the old pages' code — When the two new pages are opened in the same four states, Then every recorded item is on the new page with the same text and value. | You compare a new page with the old one: the same numbers, charts and headlines. | e2e `economy.spec.ts` "nothing lost" against the fixture `web/tests/fixtures/economy-before.json`; the plan's first task records it and lists the blocks from the code |
| AC-1704 | Given the same record, When the new pages are opened, Then they hold no figure, chart, headline, credit line or link to a series page that is not in the record; the only other texts are the block headings, the country tabs and the lines of REQ-1705. | You see nothing new on the pages except the two plain lines and the headings. | e2e `economy.spec.ts` "nothing added" |
| AC-1705 | Given the list of countries, When the pages are built, Then both countries are rendered by the same page file from their entries with the blocks in the same order, the page code names no country, and a third, test-only entry — made of series, news and a "More" group that are already stored — renders all of its blocks with no change to page code. | Not visible on screen — a test proves it. | unit `web/tests/economy-template.test.tsx` "one template for every country" (the test entry has indicators, news and a "More" group; a search asserts no country name in the template's code) |
| AC-1706 | Given no stored calendar and no United States news list, When either country is opened, Then the Calendar block reads "No calendar yet"; the United States News block reads "No country news yet" with a link to `/markets/news`; the United States page has no "More for this country" area; no intro paragraph is shown on either page. | You see the two plain lines instead of empty boxes. | e2e `economy.spec.ts` "an empty block says so" |
| AC-1707 | Given a signed-out visitor, an account without a role and a viewer, When each opens `/economy/georgia`, Then the visitor is sent to the login page, the account without a role sees "no access", and the viewer gets no row of a source that is not shareable, in either order of visits (owner first, viewer first). | Not visible to you as owner — a test proves it. | e2e `economy.spec.ts` "who sees what"; the existing `web/e2e/cache.spec.ts` (a viewer never gets an owner's kept rows) run on the new addresses; unit `web/tests/cached.test.ts` (no key holds an address) |
| AC-1708 | Given the site's code and its pages, When the header, the Markets tabs, the Overview blocks and Today's quick links are read, Then Markets has exactly the tabs Overview, News, Radar, Digest; Overview's two blocks and Today's two links open the new addresses; and a search of `web/app`, `web/lib`, `web/e2e` and `web/tests` finds `/markets/us-economy`, `/markets/georgia` and the old `/georgia` only in the redirect list and its test. | You click "US Economy" on the Overview and land in the Economy section. | e2e `economy.spec.ts` "the links lead to Economy"; unit test `web/tests/no-old-address.test.ts` (the search) |
| AC-1709 | Given the demo data and a cold start, When each country page is opened, Then the page calls no outside address, the number of database reads is not higher than the number the existing tests record for the old page, and the `e2e` gate's page JavaScript budget is unchanged. | Not visible on screen — a test proves it. | e2e `outside-calls.spec.ts` and `closes-calls.spec.ts` (their per-page counts for the old pages become the limits for the new ones); the `e2e` gate's budget check |

## 6. Success measures and evals

The owner was not asked "how will we know it works?" in the chat (the owner asked for no questions on this batch);
the measures below are Claude's proposal (**hypothesis**) and are approved or changed with the spec.

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-001 | Items of the "before" record (figures, charts, headlines, notes, credit lines, series links) present on the new pages | 100 %, and 0 items that are not in the record | e2e AC-1703, AC-1704 in the `e2e` gate | Every change |
| M-002 | Places in the site's code that still name an old address, outside the redirect list and its test | 0 | unit AC-1708 in the `unit` gate | Every change |
| M-003 | Database reads of a country page on a cold start | not above the old page's count | e2e AC-1709 in the `e2e` gate | Every change |
| M-004 | Page JavaScript budget of the `e2e` gate | not raised | the `e2e` gate's budget check (AC-1709) | Every change |

No AI writes or judges anything in this phase, so no eval set is needed.

## 7. Non-functional requirements

- **Speed:** a country page is not slower to open than the page it replaces; what is kept between requests
  (ADR-0104) keeps working because its keys do not hold addresses. The page JavaScript budget is not raised (M-004).
- **Cost:** none — no new service, no AI call.
- **Security:** access is decided on the server exactly as today (ADR-0101; REQ-1707). The country in the address is
  matched against the fixed list only; anything else is "not found" and never reaches a database read.
- **Accessibility and phone:** the four section items and the country tabs are at least 44 px high on a phone, the
  current item is marked for screen readers as today, and light and dark themes both work (G8).
- **Language:** every text is English, en-US formats (intent §3).

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| A block, note or state is silently dropped while two layouts become one | The owner loses something without noticing | The "before" record is taken first, in four states, and is itself checked against the blocks listed from the old pages' code (AC-1703); AC-1704 checks the other direction |
| The demo data does not produce a state the live pages have (a stale tile, an empty news list) | That state's loss would pass the test | AC-1703 names the states the demo data must contain; the plan adds them to the demo data before the record is taken |
| Four section names do not fit a 375 px header | The phone header cuts an item off | AC-1701 measures each item's box at 375 px; the plan tightens spacing first and asks the owner before shortening any name |
| The one template is one in name only (country-specific branches inside it) | Phase 2 needs page code for each country, G10 fails | AC-1705 renders a third, test-only country from an entry alone and searches the template for country names |
| The Pension Fund tiles are computed (a portfolio's return this year from unit prices), not plain series tiles | "Data only" entries cannot describe them | The entry names a tile kind from the existing, country-neutral set of tile kinds; a kind is code, a country is data (REQ-1703) |
| Assumption: no stored release calendar exists anywhere in the product | If one existed, "No calendar yet" would hide data | Checked in the code on 2026-12-21: none in `web/` or `ingest/`; only one company's earnings date on the company page, which is not a country calendar |
| Assumption: the existing tests already count database reads per page for the two old pages | AC-1709 would have nothing to compare with | `web/e2e/closes-calls.spec.ts` and `cache.spec.ts` name both pages today (read 2026-12-21); if a count is missing, the plan's first task records it before the move |
| Decided by Claude after the builder check (**hypothesis**): the demo data of the browser tests may gain the states AC-1703 needs, as additions that leave every existing test's assertions as they are | A changed shared fixture could move another test's counts | The whole browser suite must be green with the same assertions; an existing test is moved to a new address, never loosened |
| Decided by Claude (**hypothesis**): a country's news is described in its entry by the stored news sources, how many headlines to show, and the name of one of the existing topic filters; the Calendar block is plain text until a later phase gives it data | A wrong guess costs a small rework in phase 2 or 3 | Both are inside the template and its entry, so changing them later touches no country page |
| Decided by Claude (**hypothesis**): the old addresses' redirects are the site's ordinary redirect list (they are answered before the sign-in check; a signed-out visitor then meets the login page at the new address) | If the sign-in check ran first, a signed-out old bookmark would lose its target | AC-1702 requests the old addresses signed out as well as signed in |

## 9. Open questions

- **If four names do not fit a 375 px header.** The default, so the build does not have to stop: spacing is
  tightened first; if "Today · Markets · Economy · Portfolio" still does not fit, at phone width the item "Today" is
  shown by the logo alone (which already leads to Today) and the three other names stay whole. No name is shortened.
  The final report says which of the two happened, with a screenshot.

- **"Today" as a named item.** Today the way to the Today page is the logo at the left of the header; there is no
  item called "Today". This spec adds one, as the owner's list says (Today · Markets · Economy · Portfolio), and keeps
  the logo link. If the owner meant the logo to count as "Today", REQ-1701 becomes three named items.
- **News on the United States page.** Nothing is shown there today, so phase 1 shows "No country news yet" with a
  link to Markets → News (REQ-1705). Showing the stored Global headlines there instead would add content the old
  page did not have, which G12 forbids in this phase; it can be decided in phase 2.

## Change history

- 2026-12-21 — first version, from intent 0.7 §1 "Economy hub", G10–G12 and the recommendations of §5 "Economy hub —
  to be settled in its specs" (1–5 taken as written; 6–15 belong to later phases). After the spec review of the same
  day: the "before" record covers four states and is checked against the code; the allowed additions are a closed
  list; "More for this country" is an optional area beside G10's four blocks and comes before Calendar and News, so
  Georgia keeps its order; redirects in one step, `/economy` temporary; the changes to SPEC-0002, SPEC-0012 and
  SPEC-0016 are listed in §3.
