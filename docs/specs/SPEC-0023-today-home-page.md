---
id: SPEC-0023
type: spec
title: The home page "Today" — nine blocks from stored data, with one main story, the lari cards and "Market mood"
status: approved
created: 2026-12-23
updated: 2026-12-26
intent: "[[intent]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0104-cross-request-data-cache]]"
  - "[[ADR-0106-closes-in-one-answer]]"
  - "[[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]"
related:
  - "[[SPEC-0016-design-batch-warm-desk]]"
  - "[[SPEC-0018-economy-emerging-markets]]"
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[SPEC-0010-multi-currency-and-positioning-fix]]"
  - "[[SPEC-0019-regulatory-newsletter]]"
  - "[[georgia-sources]]"
  - "[[fred]]"
  - "[[us-business-days]]"
  - "[[logos]]"
---

# SPEC-0023: The home page "Today"

The requirement is the owner's fourth message of 2026-12-23, kept word for word in `tasks/todo.md` (task D-128). This
spec adds nothing to it; where the message leaves something undecided, §9 asks it (three questions) and §10 lists the
working assumptions the builder would otherwise have to guess — each holds only until the owner says otherwise.

**From 2026-12-26: [the owner's order of that day](../../design/OWNER-ORDER-2026-12-26.md) ("New design for the whole
site") replaces the layout and look rules of this spec where they differ** — the owner: "This message is my
approval; it replaces the rules of design/DESIGN.md, SPEC-0016, SPEC-0018 (menu order) and SPEC-0023 (REQ-2315) where
they differ." The rows it changes carry the mark "Replaced on 2026-12-26", with the old text kept in front of the
mark: REQ-2301, REQ-2302, REQ-2303, REQ-2310, REQ-2313, REQ-2314, REQ-2315, AC-2301, AC-2302, AC-2305, AC-2306,
AC-2307, AC-2321, AC-2322 (checks added), AC-2323, M-2301 (its timing), assumption A14 and two phrases of §3. What each block shows, where its data comes from, who may see it, the stale marks, "no
AI call and no outside call" and the accessibility scan are unchanged. Wherever §1 to §3 or a criterion not marked
still speaks of "nine blocks in the owner's order", "three lari cards" or "Market mood beside the main story", read
it with REQ-2301's new rows. Points the order does not settle are in §10a.

## 1. Problem and goal

Today's home page ([[SPEC-0016-design-batch-warm-desk]] REQ-1631) is five blocks of equal weight: the digest's three
points, the portfolio's day change, five market tiles, the Radar and quick links. After looking at a test version the
owner decided on a page with one clearly largest element — the day's main story — and around it what a reader in
Tbilisi wants first: the lari, the mood of the markets, the watchlist's movers, how the markets compare, policy rates
and inflation, the newest newsletter and the Radar. Every figure still comes from data the site already stores (G1,
G2), stale data is marked (G4), opening the page calls no outside service and no AI model (G6), it works on a phone
and in both themes (G8), and a viewer sees nothing from a source that is not shared (G9).

## 2. Users and scenarios

- **The owner, morning in Tbilisi.** Opens the site, lands on Today: the date and the three cities' times, the three
  lari cards, the main story with its picture, "Market mood" beside it, the watchlist's biggest rise and fall, four
  digest points, the comparison chart, rates and inflation, the newest newsletter issue and three Radar items.
- **The owner on a phone (375 px).** The same blocks in one column, in the same order; nothing is cut off and nothing
  scrolls sideways.
- **A bad day: the digest has not been written and one source failed.** The main story shows the latest digest and
  says there is none yet today; a lari card whose rate is out of date carries the stale mark; a "Market mood" part
  that has no fresh value is named as missing and is not filled in.
- **A bad day: the cited news item has no picture, or no item is cited.** The main story is a large headline only —
  no stock image, no drawing.
- **A viewer.** Sees only the blocks whose linked page would show them something: no digest, no watchlist, no
  newsletter, nothing from the National Bank of Georgia or another source that is not shared. A block with nothing
  to show is left out.

## 3. Scope

- **In:** the page at `/` — nine blocks in the owner's order (REQ-2302 to REQ-2310); the removal of the portfolio
  block and the quick links; three rules added to `design/DESIGN.md`, applied to Today only for now; the pound's
  official rate from the National Bank of Georgia, the source already used for the dollar and the euro.
- **Out:** any other page's look (the three design rules reach other pages only by a later decision); the digest's
  writer, its prompt and its guard; the newsletter's writer and stored shape; the Radar's sources; any new outside
  source; any AI call at page open; a forecast of any kind — "Market mood" is the site's own yardstick, said so on
  the page; the "Show on Today" column in the database (it stays; nothing is deleted).
- **Replaced on 2026-12-26 by the owner's order — two phrases of this section:** "three rules added to
  `design/DESIGN.md`, applied to Today only for now" (In) and "any other page's look (the three design rules reach
  other pages only by a later decision)" (Out) are the old wording. They now read: Today takes the look of the
  owner's order of 2026-12-26, which is the look of every page; the other pages' look is changed by that order's own
  pull requests and is still not this spec's to define.
- **Depends on:** the new menu and addresses of [[SPEC-0018-economy-emerging-markets]]
  ([[PLAN-0005-menu-and-page-order]], pull request #176, not merged when this was written): this spec links to
  `/news/global`, `/regulatory/radar` and `/regulatory/newsletter`; `/markets/digest`, `/portfolio`, the company
  pages under `/company/`, the series pages under `/series/`, `/economy/georgia` and `/economy/united-states` are
  unchanged.

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2301 | **The page.** `/` shows, top to bottom, the nine blocks of REQ-2302 to REQ-2310 and nothing else: the portfolio block, the quick links and the five market tiles of the present page are gone (the tiles are not in the owner's list of nine — §10 A1). The main story (REQ-2304) is the one main element: clearly larger than every other block at 1440 px and at 375 px. At 1440 px "Market mood" stands beside the main story; at 375 px everything is one column in the owner's order. **Replaced on 2026-12-26 by the owner's order — the place of the blocks; which blocks there are is unchanged:** on a computer, under the title (REQ-2302), "Row 1: main story two thirds, the lari one third, as three rows (name, change in words, small line, rate). Row 2: watchlist's movers one third, how the markets compare two thirds. Row 3: new from regulators, two columns. The blocks of the second pull request follow in the same card style." So the order of the blocks is: the head (REQ-2302); the main story (REQ-2304) with the lari (REQ-2303) beside it; the movers (REQ-2306) with the comparison chart (REQ-2308) beside them; new from regulators — the newest Radar items of REQ-2310, in two columns; then, as cards of the same style, the blocks of the second pull request: "From the digest" (REQ-2307), policy rates and inflation (REQ-2309) and the newsletter card of REQ-2310. Every block is a card (1 px line on all four sides, radius 14, no shadow, 16 px between cards). On a phone: "one column in the same order, key figures two by two, no sideways scroll of the page, targets at least 44 px". The main story is still the one main element (REQ-2315). "Market mood" (REQ-2305) no longer stands beside the main story — the lari does; the order says only: "'Market mood' still waits" (§10a, "Where Market mood stands"). The portfolio block, the quick links and the five market tiles stay gone. | G8 | must |
| REQ-2302 | **Block 1 — the head.** "Today" and the date (Tbilisi's calendar day). Beside it one quiet line: the time now in Tbilisi, London and New York. The words "open" or "closed" for a stock market appear only when they come from a defined, maintained calendar that knows that market's holidays and early closes for the current date; for a market or a date the calendar does not cover the word is left out and only the time is shown (§4.1, §9 Q1). A wrong "open" is never shown in place of no word. **Replaced on 2026-12-26 by the owner's order — the head's form only:** "Title: the date; the three cities' times on the right." The page title is the date (Tbilisi's calendar day), 28/700 like every page title; the times of Tbilisi, London and New York stand on the right of the title's line. The rule on the words "open" and "closed" is unchanged. Whether the word "Today" still stands in the head is §10a's point "The word Today". | G1 | must |
| REQ-2303 | **Block 2 — three lari cards.** US dollar, euro and pound: the official rate of the National Bank of Georgia in force today (lari per one unit), the change against the rate in force before it, and a line of the past year. No green and no red anywhere on these cards, the line included: the change reads "Lari stronger by" (fewer lari per unit than before) or "Lari weaker by" (more), with the amount in lari and in percent; an unchanged rate reads "Unchanged". Each card names its source and the date the rate applies from, and links to that rate's series page. **Replaced on 2026-12-26 by the owner's order — the form only:** the three currencies are no longer three cards above the main story but one card, one third wide, beside the main story, "as three rows (name, change in words, small line, rate)", the rows parted by a 1 px line. Everything else stands: the rate in force today, the change in the words "Lari stronger by" / "Lari weaker by" / "Unchanged" with the amount in lari and in percent, the line of the past year, no green and no red — now also the site's rule: "Economy figures and exchange rates are neutral grey with their sign" — the date the rate applies from and the link to the rate's series page in each row, and the stale mark. The source's name no longer stands in each row: "sources go in one small line at the end of the page" — Today's source names stand in one small line at the end of the page, and that line is built for the reader, naming only the sources of what that reader is shown, so a viewer's page still holds no credit line of a source that is not shared (AC-2319, unchanged). | G1, G2 | must |
| REQ-2304 | **Block 3 — the main story.** The latest good digest's headline, two sentences — the first two whole sentences of its stored "Market read" (§10 A2) — and a link "Full digest" to `/markets/digest`. The picture is the one stored with the news item the digest cites as the cause (§4.2), shown through the site's existing image route. No stored picture, or no cited item: a large headline only — never a stock image, a drawing or a generated picture. When the digest was not written today the block says so and shows the latest one with its date, as today. | G1, G4 | must |
| REQ-2305 | **Block 4 — "Market mood".** One number from 0 (fear) to 100 (greed): the plain average of five parts defined in §4.3 — the VIX, US stocks against their own average, stocks against bonds, gold, the yield curve — each worked out by code from stored series. A control "How it is worked out" shows each part: its input values, its own 0–100 score and its date. A part that cannot be worked out is named as missing, with the reason, and is never filled in, carried forward beyond its stale limit or estimated. The block says it is the site's own yardstick and not a forecast. **It is built only after the owner has seen the test on stored history and said yes (§4.3, §6 M-2304).** | G1, G4 | must |
| REQ-2306 | **Block 5 — the watchlist's movers.** The biggest rise and the biggest fall of the day among the tickers of the owner's watchlists, by the same day change the Watchlist page shows, counting only tickers whose latest stored close is not stale, each with its close date and a link to its company page. Under each, one real stored headline about that company with its publisher, date and link to the publisher's page — or nothing when none is stored (§4.4). No sentence explaining the move is written by an AI model or by code. | G1 | must |
| REQ-2307 | **Block 6 — "From the digest".** The digest's four short points (Equities, Rates and FX, Commodities, Macro) in the digest's own words, each with its news tone (§9 Q3), and the digest's "Watch next" line. | G1 | must |
| REQ-2308 | **Block 7 — the chart "How the markets compare".** US stocks, gold, bonds and oil as four lines, each starting at 100 on the first day of the chosen period; the periods 1M, 3M and 1Y. Each line is named in words with the fund that stands for it, from the registry. Changing the period reads nothing new from the database. A line without data for the period is left out and named. | G1, G2 | must |
| REQ-2309 | **Block 8 — policy rates and inflation.** The policy rates of Georgia and the United States as one step chart; and for each country, inflation against its central bank's target. Every line is labelled with the exact measure shown. The United States: the Federal Reserve's 2 % goal is for PCE inflation, not CPI (§4.7), so a 2 % target line is drawn only against PCE inflation; while only CPI is stored the page shows headline CPI year on year (`CPIAUCSL`, the Overview's "US CPI"; not core), says "CPI" in the label and says in words that the 2 % goal is defined on another measure (§4.5, §9 Q2). Georgia: Geostat's consumer prices year on year, with a 3 % line labelled "NBG's inflation target, 3 %"; the line is drawn once the target is recorded in `docs/domain/` from the bank's own page, and if that record cannot name the index the target is defined on, a note under the chart says so in words. | G1, G2 | must |
| REQ-2310 | **Block 9 — newsletter and Radar.** The latest stored newsletter issue as a card (its title, period and a link to it under `/regulatory/newsletter`), and the three newest Radar items with a link to the Radar at `/regulatory/radar`. **Replaced on 2026-12-26 by the owner's order — the place and form only:** "Row 3: new from regulators, two columns." This requirement's two parts now stand apart. The Radar items — the regulators' new publications — are the third row of the page, a card in two columns, with the link to the Radar. The newsletter card is one of "the blocks of the second pull request" that "follow in the same card style", below row 3. What each shows is unchanged. The owner's drawing was not opened; this rests on the order's words alone (§10a, "New from regulators"). | G1 | should |
| REQ-2311 | **Each block keeps today's rules.** (a) A reader sees in a block only what the page it links to would show that reader: everything is read as the signed-in user through row-level security, and data kept between requests goes only through the role-keyed cache of [[ADR-0104-cross-request-data-cache]]. (b) A block with nothing to show that reader is left out, with no empty frame; the owner's existing "nothing yet" sentences stay where today's page has them. (c) Data older than its registry stale limit is marked stale with its date. | G4, G9 | must |
| REQ-2312 | **No AI call and no outside call when the page opens.** Every text and figure is read from the database; no model is called and no outside service is asked. No new outside source is added, except the pound's rate from the National Bank of Georgia's rates service already used for the dollar and the euro (§4.6). Pictures come only through the existing image route and its list of allowed hosts. | G6 | must |
| REQ-2313 | **No slower than today.** The page is measured before the first change and after each of the two pull requests, with the project's own speed test, and is not slower (§6 M-2301, M-2302). **Replaced on 2026-12-26 by the owner's order — when the second measurement is taken:** "Work on #229 joins this one: stop looking for the cause of its slow line, rebuild it in this layout and measure speed once on the result." The second pull request of this spec's plan (#229) is not finished and measured by itself: its blocks are rebuilt in the new layout inside the order's pull request 2, and the page is measured once, on that result, against the same "before" record. The rule itself — not slower — and its thresholds are not changed by the order (§10a, "Measure speed once"). | G6 | must |
| REQ-2314 | **375 px, both themes, accessible.** Every block works at 375 px and at 1440 px, in the light and the dark theme, with the colours and fonts of `design/DESIGN.md` unchanged; the accessibility scan of the page finds nothing; the mood number, the chart lines and the lari wording never rely on colour alone. **Replaced on 2026-12-26 by the owner's order in one clause:** "with the colours and fonts of `design/DESIGN.md` unchanged" now reads: with the colours and the one typeface of the owner's order (Schibsted Grotesk; DESIGN.md where the order is silent). A change is green or red only on a price of a thing one can own — on Today the watchlist's movers; the lari rows, policy rates and inflation are neutral grey with their sign. Everything else stands, and nothing is loosened: 375 px and 1440 px, both themes, the accessibility scan finds nothing, text contrast at least 4.5:1, targets at least 44 px on a phone, nothing relies on colour alone. | G8 | must |
| REQ-2315 | **Three rules added to `design/DESIGN.md`, applied to Today only for now:** one main element per page, clearly larger than the rest; key figures stand in flat cards in the light theme too; body text is 15 px, tables stay at 14 px. The file says in the same place that the rules apply to Today only until the owner extends them. **Replaced on 2026-12-26 by the owner's order, which names this requirement:** (1) One main element: "Headline of Today's main story 34/700" — the old sizes of 30 px on a phone and 36 px on a computer end; the headline is 34/700 at every width, and no other text of the page is as large (page title 28/700, big figure 30/600), which is what "clearly larger" now means — assumption A14's "1.2 times" is replaced by the order's numbers. (2) Flat cards: no longer a rule for Today's key figures alone — on every page "Every block is a card: card fill, 1 px line on all four sides, radius 14, padding 20-22 px, no shadow", in both themes. (3) Text size: "body 14, meta 12" on Today as everywhere; the 15 px body of Today ends; tables stay at 14 px. The words "Today only for now" end: the order is for the whole site, and `design/DESIGN.md` says so at its top. The rest of the order's look holds on Today as on every page: "No thick black section lines anywhere"; each card has the card fill; "Page width 1200, side padding 40, 16 on a phone"; "No long description under a page title"; "card title 16/600, big figure 30/600". | G8 | must |

### 4.1 Market hours — what is known and what is not

- The project holds one calendar today: US **federal** holidays, computed in `web/lib/business-days.ts` and checked
  against the Office of Personnel Management's list ([[us-business-days]]). It serves the stale rule. It is not a
  stock-exchange calendar: §4.7 shows the New York Stock Exchange closed on Good Friday, which is no federal
  holiday, and the federal list holds Columbus Day and Veterans Day, which are not in the exchange's list; it knows
  no early close. Verified by reading the code and the domain file on 2026-12-23.
- No calendar and no trading hours of the New York, London or Georgian stock exchange are recorded in
  `docs/domain/`. What was read from the exchanges' own pages for this spec is in §4.7; what is not listed there is
  not verified.
- A calendar that answers "open or closed" must therefore be a new, small, dated table kept in the repository, one
  per exchange and year, copied from the exchange's own published calendar and recorded in a new domain file — no
  outside call at page open, and the word is left out for any date the table does not cover. That is the "defined,
  maintained source"; the other choice the owner allowed is to leave the word out. §9 Q1 asks which.

### 4.2 Which news item is "the cause", and its picture

Verified in the code on 2026-12-23 (`web/lib/load-digest.ts`, `ingest/digest_panel.py`, `ingest/digest_guard.py`,
`ingest/feeds.py`, migration `20261208000100_spec0006_watchlists_news_images.sql`):

- The digest's **headline has no cited item of its own.** A cited item (`cause_id`) belongs to a text block: each of
  the four short sections, the "Market read", "Our read" and each risk. A block's `cause_id` may be empty ("the move
  is described, not explained"). The guard refuses a cited id that is not a headline of the facts.
- The cited items are stored with the digest as title and link (`body.engine.causes`). A picture is **not** stored
  with the digest. It is stored with the news item: `markets.feed_items.image_url`, filled only for the news
  provider's headlines (Finnhub) since 2026-12-08, `https` only; Radar items and older rows have none.
- **The rule this spec sets (§10 A3):** the main story's item is the one the "Market read" cites; if it cites none,
  the first of the four sections, in the digest's order, that cites one; if none does, there is no item and no
  picture. The picture is that item's `image_url`, looked up by the item's link, and is shown only when the image
  route accepts its host. The item's title and publisher stand under the picture as a link, so the reader sees whose
  picture it is.

### 4.3 "Market mood" — each part exactly

All five parts are read from series the registry already holds. What is stored was verified in the migrations and
the job's code on 2026-12-23; **what the live database actually holds was not read** (no database access in this
session).

| Part | Stored series (source) | History the job keeps | The measure x on day D | Higher x means |
|---|---|---|---|---|
| 1. The VIX | `VIXCLS` (FRED, third-party, owner-only) | 10 years | the VIX close | fear |
| 2. US stocks against their own average | `SPY` (Yahoo; a benchmark fund) | 10 years | SPY's adjusted close divided by the plain average of its last 125 closes, minus 1 | greed |
| 3. Stocks against bonds | `SPY` and `AGG` (Yahoo; both benchmark funds) | 10 years | SPY's change over 20 trading days minus AGG's change over the same days, in percentage points | greed |
| 4. Gold | `GLD` and `SPY` (Yahoo; both benchmark funds) | 10 years | GLD's change over 20 trading days minus SPY's change over the same days, in percentage points | fear |
| 5. The yield curve | `DGS10` and `DGS2` (FRED) | 10 years | the 10-year Treasury yield minus the 2-year yield, in percentage points — the Overview's "2s10s" | greed |

- **Why AGG and not TLT for bonds.** The job keeps 10 years only for a ticker that is a benchmark fund or in the
  owner's watchlist or a portfolio; any other Yahoo ticker keeps 13 months (`ingest/job.py`
  `HISTORY_MONTHS_BY_SOURCE`, the view `portfolio.tracked_symbols`). SPY, AGG and GLD are benchmark funds
  (`markets.benchmark_etfs`); TLT is not, so 13 months of TLT cannot carry a score that looks back two years.
- **A part's own days.** Each part has its own list of x values: one for every date on which **all** of that
  part's input series hold a stored value (part 3: dates with both an SPY and an AGG close; part 5: dates with both
  yields), in date order. Every count of days in this section counts places in that list, not calendar days and
  not another series' days: "its last 125 closes" is SPY's last 125 stored closes up to and including that date;
  "the change over 20 trading days" compares the value on a date of the part's list with the value 20 places
  earlier in the same list. A date at the start of the list that does not have enough earlier values has no x.
- **The day.** D is the latest date with a stored SPY close. A part's value "on D" is its latest x dated on or
  before D. If that x is dated more than 4 calendar days before D, the part is missing, and the page says which
  part and since which date (§10 A11).
- **From x to a 0–100 score.** Take the part's last 504 x values ending with the one used for D (that one
  included). The score is 100 times the number of those values that are less than or equal to it (itself
  included, ties counted), divided by the number of values in the window. For a part where higher means fear (1
  and 4) the score is 100 minus that result. A part with fewer than 252 x values in the window is missing. Part
  scores are not rounded before averaging; on screen each is shown as a whole number.
- **The number.** The plain average of the parts present, rounded to a whole number (a half rounds up), shown with
  its date D and "5 of 5 parts" or the count present and the names of the missing ones. With fewer than three
  parts no number is shown — only the parts (§10 A4). If D itself is stale by SPY's registry stale rule, the
  number carries the stale mark with D. Words for the number: 0–24 "Extreme fear", 25–44 "Fear", 45–55 "Neutral",
  56–75 "Greed", 76–100 "Extreme greed"; the word always stands beside the number, never colour alone.
- **Who sees it.** The block is drawn only for the owner. A viewer cannot read the VIX or the price source, and a
  yardstick shown with one part of five would mislead; the block has no page of its own whose rules could decide
  it, so the rule is stated here (§10 A12) and tested in AC-2319.
- **Where its labels come from (G2).** The mood is worked out from registry series and has no registry row of its
  own — as the Overview's "2s10s" figure has none. Each part's row in "How it is worked out" names its input
  series by their registry titles and credit lines; the block's own name and the five band words are the page's
  text. If the owner wants the number stored day by day (a registry row and a daily calculation in the job), that
  is a later decision with its own migration (§10 A13).

**The test on stored history — not run. This is the honest state.** The owner asked that the yardstick be tested
on our stored history and that the spec say whether it tells anything useful. The stored history is in the live
database only: the repository holds no copy of it (the only recorded market series is
`tests/fixtures/fred_dgs10.json`, one of the six inputs), and this session had no database access and may not read
the secrets that would give it. So **no result exists and none is claimed here.** The test is the first task of the
plan's second pull request, with a full stop for the owner's word before the block is built. It will report, from
stored data only:

1. how many days of history each part and the average really have;
2. the share of days in each of the five word bands;
3. SPY's change over the next 20 and the next 60 trading days, by band, with the number of days in each band and
   the plain statement that neighbouring days overlap, so the independent cases are few;
4. what the number read on the ten worst 20-day falls of SPY in the stored history, and on the ten best rises;
5. how closely the average follows the VIX part alone — whether the other four parts add anything;
6. how often each part pulls against the other four.

What can be said before any test, as doubts and not as results: the yield curve moves over months and is a measure
of the business cycle more than of mood; gold can rise together with stocks, so "gold beats stocks" is the weakest
sign of fear of the five; parts 2, 3 and 4 all contain SPY, so they are not independent; and ten years of daily
data, less the two years each score looks back, is one or two market cycles — too few to prove a yardstick, enough
to show whether it is plainly useless. The owner sees the numbers and decides: build as defined, change a part, or
drop the block.

### 4.4 The movers' headline

Verified in the code on 2026-12-23: the company page's news is fetched from outside services when that page opens
(`web/lib/company/fetch.ts`) and is **not stored**; Today may not make that call (REQ-2312). What is stored is
`markets.feed_items` — title, link, publisher, category, date and picture of each headline. So "one real linked
headline about that company if we have one" means: the newest stored headline of the last three days whose title
names the company. The company page's own rule (`web/lib/company/parse.ts` `aboutTicker`) is too loose for this:
it ignores case, so a ticker such as ON, ALL or IT would match an ordinary word. The rule here is narrower:

- the company's stored short name (the registry's name without its legal ending) as whole words, case ignored; or
- the ticker's base symbol (without an exchange ending), in capitals exactly, as a whole word, and only when it
  stands in brackets, after a dollar sign or after an exchange's name and a colon — "(MSFT)", "$MSFT",
  "NASDAQ: MSFT". A bare capital word is not enough;
- never the fund issuer's name.

When no stored title names the company the card shows no headline — this will be the common case for small
companies, and the page does not apologise for it. The three-day window is an assumption (§10 A5).

### 4.5 Rates and inflation — what is stored

Verified in the migrations and `web/lib/overview.ts` on 2026-12-23:

| What | Stored series | Note |
|---|---|---|
| Georgia's policy rate | `NBGPOLICYRATE` (National Bank of Georgia, one row per committee decision; the bank publishes them from 2008, the job keeps about 11 years; owner-only source) | a true step series |
| US policy rate | `DFF` — the federal funds **effective** rate, daily (FRED) | not the Federal Reserve's target range; the target range is not stored |
| Georgia's inflation | `GEOSTATCPIYOY` — consumer prices, year on year (Geostat) | the target's number is verified, its measure is not (§4.7) |
| US inflation | `CPIAUCSL` and `CPILFESL` — CPI, all items and core (FRED), shown year on year | **no PCE series is stored** |

So two labels on the owner's block 8 cannot be honest with what is stored today: "the policy rate of the United
States" (we hold the effective rate, which moves a little every day) and "US inflation against the 2 % target" (we
hold CPI; the goal is for PCE). §9 Q2 asks whether to add the two missing series from FRED — the same source, new
registry rows, one small migration — or to show what is stored under its true name.

### 4.6 The pound's rate — verified

- The National Bank of Georgia publishes the pound in the same official-rates service as the dollar and the euro:
  GBP is one of its 42 currencies, and a GBP export was read on 2026-12-11 ([[georgia-sources]], "Effective date"
  and "Currencies"). The site's own code already knows it (`web/lib/fx.ts` `NBG_CURRENCIES`, the table
  `markets.fx_currencies`).
- The registry row `NBGGELGBP` is **not** created by any migration. It appears only when a ticker priced in pounds
  is first tracked (`core.register_fx`, [[SPEC-0010-multi-currency-and-positioning-fix]]). Whether it exists on live
  today was not checked (no database access). The plan therefore carries one small migration that registers it if
  it is absent; the daily job then loads its history by itself (`ingest/georgia.py` `FX_ID`), and until the first
  load the pound card is left out.
- The source `nbg` is not shared with viewers ([[georgia-sources]], "Terms"), so a viewer sees no lari card.

### 4.7 Facts read from the institutions' own pages for this spec

Read on 2026-12-23 by a helper agent through a page-to-text tool, so each quote is the tool's reading of the page:
**before any of it is built on, the plan's task re-reads the page and records the fact in `docs/domain/`.** Nothing
here comes from model memory; a line marked "not verified" was not found on a primary page.

- **The Federal Reserve's 2 % goal is defined on PCE.** "Statement on Longer-Run Goals and Monetary Policy
  Strategy", federalreserve.gov
  (`/monetarypolicy/monetary-policy-strategy-tools-and-communications-statement-on-longer-run-goals-monetary-policy-strategy-2025.htm`):
  inflation of 2 percent "as measured by the annual change in the price index for personal consumption expenditures".
- **The PCE series on FRED.** `PCEPI`, "Personal Consumption Expenditures: Chain-type Price Index", monthly, index
  2017=100, seasonally adjusted (fred.stlouisfed.org/series/PCEPI). The page carries both "Public Domain: Citation
  Requested" and a general line that data in the graph are copyrighted: whether it may be shared with viewers is
  decided the way [[fred]] decides each series, before it is marked shareable. The id of a target-rate series was
  not looked up — not verified.
- **The National Bank of Georgia's inflation target is 3 %** (nbg.gov.ge/en/page/inflation-target: "The inflation
  target is 3%"). **Which price index the target is defined on is not verified:** that page names none. REQ-2309
  holds the one rule that follows from this.
- **New York Stock Exchange** (nyse.com/markets/hours-calendars): "Core Trading Session: 9:30 a.m. to 4:00 p.m. ET".
  Closed in 2026: 1 Jan, 19 Jan, 16 Feb, 3 Apr (Good Friday), 25 May, 19 Jun, 3 Jul, 7 Sep, 26 Nov, 25 Dec. Closed
  in 2027: 1 Jan, 18 Jan, 15 Feb, 26 Mar, 31 May, 18 Jun, 5 Jul, 6 Sep, 25 Nov, 24 Dec. Early close at 1:00 p.m.:
  27 Nov 2026, 24 Dec 2026, 26 Nov 2027.
- **London Stock Exchange** (londonstockexchange.com, the FAQ and "Business days" pages): "trading hours are from
  8:00 to 16:30"; on the early-close days the closing process starts "from 12:30 London time" — 24 and 31 Dec in 2026
  and in 2027. Closed: 25 and 28 Dec 2026; in 2027 the page gave 1 Jan, 26 Mar, 29 Mar, 3 May, 31 May, 30 Aug,
  27 Dec. **The 2027 list may be incomplete (28 Dec 2027 was not in what was read) — not verified.**
- **Georgian Stock Exchange** (gse.ge/en): "Trades in GEL: 12:10 - 13:00", "Trades in foreign currency: 11:30 -
  11:40", "Trading occurs on business days". Its calendar page lists "Public Holidays of Georgia" without a year and
  without saying they are non-trading days: **a trading-holiday calendar was not found.**

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2301 | Given the owner is signed in and every block has data, when `/` opens, then the nine blocks stand in the owner's order, and there is no portfolio block, no quick links and no five-tile row. | You open the site: "Today" and the date at the top, the main story largest, the newsletter and the Radar at the bottom; no "Portfolio" day change and no row of link pills. | Browser test `web/e2e/today.spec.ts` (order of the blocks' test ids; the three removed test ids absent). **Replaced on 2026-12-26 by the owner's order:** "the owner's order" of the blocks is REQ-2301's new one — the head, the main story with the lari beside it, the movers with the comparison chart beside them, new from regulators, then the other blocks as cards — and the head's title is the date. Row 3 is the Radar items; the newsletter card is among the cards that follow. The cell "What you will see or do" of this row is the old one; it now reads: you open the site and see the date as the title with three city times on its right, the main story largest with the lari beside it, then the movers and the comparison chart, then the regulators' new publications in two columns, then the other cards, the newsletter's among them; no "Portfolio" day change and no row of link pills. The same test, with its expected order updated to the new rows; the three removed test ids stay absent. |
| AC-2302 | Given 1440 px and 375 px, when the page is drawn, then the main story's headline is the largest text of the page below the page title, at least 1.2 times the largest text of any other block (§10 A14), and at 1440 px the main story with "Market mood" beside it is the first row under the lari cards; at 375 px there is one column and no sideways scroll. | On a computer the main story clearly dominates and "Market mood" stands beside it; on your phone everything is one column. | Browser test `web/e2e/today.spec.ts` (computed font sizes and box sizes; page width equals the window's) and screenshots in the pull request. **Replaced on 2026-12-26 by the owner's order:** at 1440 px the first row under the title is the main story, two thirds wide, with the lari card, one third, beside it; the second row is the movers, one third, with the comparison chart, two thirds; the third row is "new from regulators" — the Radar items — in two columns; the main story's headline is 34 px, weight 700, at 1440 px and at 375 px alike, and no other text of the page is as large. At 375 px there is one column in the same order and no sideways scroll of the page. The clause "at least 1.2 times the largest text of any other block" ends: the order's own sizes (headline 34, big figure 30, page title 28) replace assumption A14's number. Proof: the same test on the new sizes and boxes (two thirds and one third within a few pixels; the headline's computed size and weight; page width equals the window's), and the pictures of the page, computer and phone, light and dark, in `docs/screens`. |
| AC-2303 | Given a fixed clock, when the head is drawn, then it shows that moment's time in Tbilisi, London and New York, across a daylight-saving change too. | Beside the date you read three city times that match your phone's world clock. | Unit test `web/tests/today.test.ts` (fixed moments, both sides of a clock change) |
| AC-2304 | Given the calendar covers the date, when a market is on a holiday, before its open, after its close or after an early close, then the word is "closed", otherwise "open"; given a date or a market the calendar does not cover, then no word is shown for it. | On a US holiday New York reads "closed"; for a year nobody has entered yet you see the times only, with no word. | Unit test `web/tests/market-hours.test.ts` (one case per holiday and early close of the table; a date past the table's end; a market without a table) |
| AC-2305 | Given stored rates for the dollar, the euro and the pound, when the cards are drawn, then each shows the rate in force today, equal to the stored value for the last "applies from" date on or before today in Tbilisi, with that date and the source. | Three cards: "US dollar", "Euro", "Pound", each with a rate that matches the National Bank's page for today. | Browser test `web/e2e/today.spec.ts` against the sample data's exact values; unit test for the rate in force. **Replaced on 2026-12-26 by the owner's order — "cards" reads "rows":** the three currencies are three rows of one card beside the main story, each row with the name, the change in words, the small line and the rate, the date the rate applies from and the link to its series page. The source's name is not in the row: it stands in the one small line of sources at the end of the page, which names, for each reader, only the sources of what that reader is shown — the test finds the National Bank of Georgia's name there for the owner and nowhere in a viewer's answer (AC-2319). The values, the date and the other tests are unchanged. |
| AC-2306 | Given the rate fell, rose or did not change against the rate in force before it, then the card reads "Lari stronger by", "Lari weaker by" or "Unchanged", with the amount in lari and in percent; each card's line shows the stored rates of the 365 days up to today, in a neutral ink and without the coloured end dot the design's sparkline has elsewhere; and no element of the three cards uses the up or down colour. | You never see green or red on the lari cards, only the words and a plain line of the past year. | Unit test (the three wordings, the sign of the amount, the line's first and last day); browser test (the colour, fill and stroke of every element inside the three cards, the line's drawing included, is neither `--up` nor `--down` nor `--down-text`, in both themes). **Replaced on 2026-12-26 by the owner's order — "cards" reads "rows of the lari card":** nothing else changes, and the colour test stays as strict: no element of the lari card, its line's drawing included, uses an up or down colour or their soft grounds, in both themes, whatever the new tokens are named. |
| AC-2307 | Given a rate older than its stale limit, or no stored rate for a currency, then the card carries the stale mark with its date, or is left out. | Before the pound's first load you see two cards, not an empty third one. | Browser test `web/e2e/today.spec.ts` (a stale sample; a currency without rows). **Replaced on 2026-12-26 by the owner's order — "card" reads "row":** a currency with no stored rate has no row (two rows, not an empty third); a stale rate keeps its row with the stale mark and its date. The test is unchanged in what it checks. |
| AC-2308 | Given the latest good digest cites an item whose stored picture's host is allowed, then the main story shows the digest's headline, the first two sentences of its "Market read", the link "Full digest" and that picture with the item's title and publisher as a link; given no cited item, no stored picture or a host that is not allowed, then there is no picture element at all and the headline is shown large. | A day with a picture: a large picture and headline. A day without: a large headline only, never a placeholder image. | Browser test `web/e2e/today.spec.ts` (the four cases); unit tests for "which item is the cause" (§4.2: Market read first, then the sections in order, then none) and for the first two sentences (a third sentence, a decimal number, an abbreviation, one sentence only) |
| AC-2309 | Given the newest digest was not written today, then the block says so and shows the latest one with its date; given no digest at all, the owner reads "No digest yet today" and anyone else sees no block. | In the morning before the digest runs you see yesterday's story, marked as yesterday's. | Browser test `web/e2e/today.spec.ts` (kept from today's test of the same rule) |
| AC-2310 | Given a hand-worked sample of the six input series, when the mood is computed, then each part's x, its 0–100 score and the average equal the hand-worked values of §4.3; the sample holds a date present in one input series and absent in another, a tie in a window, and a FRED value one day behind SPY's; a part with fewer than 252 values, or dated more than 4 calendar days before D, is reported missing with its reason and takes no part in the average; with fewer than three parts there is no number. | Not visible on screen — a test proves it. | Unit test `web/tests/mood.test.ts` (the sample and its worked answers are written into the test before the code) |
| AC-2311 | Given the mood block is shown, when "How it is worked out" is opened, then each of the five parts shows its input values, its date, its score and the words "higher means fear" or "higher means greed", a missing part is named with its reason, the number carries its date D and the stale mark when D is stale, and the block reads "our own yardstick, not a forecast". | You press "How it is worked out" and can follow each part with a calculator. | Browser test `web/e2e/today.spec.ts` (five rows; a sample with one part missing) |
| AC-2312 | Given the test on stored history has been run and shown, then the mood block is built only after the owner's written yes; without it the page ships without the block and with no empty frame. | You receive the test's numbers in plain words and answer yes, change or drop. | The plan's stop: the owner's word recorded in the plan's deviations before the block's first code commit |
| AC-2313 | Given the owner's watchlists hold tickers with at least two stored closes, then the block shows the largest positive and the most negative day change among those whose latest close is not stale by its registry rule — a ticker that stopped trading takes no part — equal to the Watchlist page's figures, each with its close date; with no riser or no faller that card is left out; with no watchlist ticker the block is left out. | The biggest rise and fall of your watchlist, with the same percent as on the Watchlist page. | Browser test `web/e2e/today.spec.ts` (figures compared with `/portfolio` on the same sample data) |
| AC-2314 | Given a stored headline of the last three days whose title names the company by the rule of §4.4, then the newest one is shown under the mover with publisher, date and a link that opens in a new tab with `rel="noopener noreferrer"`; given none, no headline line is shown; and the block holds no other sentence about the move. | Under a mover you see a real headline you can click, or nothing — never an invented reason. | Unit test for the title rule (the name; the ticker in brackets, after a dollar sign and after an exchange's name; tickers that are ordinary words such as ON, ALL and IT standing bare; a ticker inside another word; the fund issuer's name alone); browser test (the block's text is only the ticker, name, figures, date and the stored headline) |
| AC-2315 | Given a digest, then "From the digest" shows its four short points in the digest's order with their tone, and "Watch next", word for word as stored (a hyphen before a number shown as the minus sign, as on the Overview). | Four short points and a "Watch next" line, the same words as on the Digest page. | Browser test `web/e2e/today.spec.ts` (texts equal the Digest page's) |
| AC-2316 | Given stored closes, then the chart shows four lines that each read 100 on the first day of the period, for 1M, 3M and 1Y; changing the period makes no database call; a fund without closes in the period is left out and named under the chart; each line is told apart by a label and not by colour alone. | You switch between 1M, 3M and 1Y and all four lines start from the same point. | Unit test (rebasing on the first common day); browser test (three periods, the fake database's call count unchanged by a switch) |
| AC-2317 | Given the stored series of §4.5, then the rate chart draws each country's rate as steps and labels it with its exact measure; each inflation chart names its measure; a 2 % line for the United States appears only on a PCE line, and while CPI is shown the label says "CPI" and the note says the 2 % goal is defined on PCE; the US CPI line is headline CPI; Georgia's 3 % line is labelled "NBG's inflation target, 3 %", is drawn only when the target is recorded in `docs/domain/` with its source, and carries the note of REQ-2309 while the index it is defined on is not recorded. | You read on the chart itself which inflation measure it is. | Browser test `web/e2e/today.spec.ts` (labels and the note's text; no target line on a CPI line) |
| AC-2318 | Given a stored newsletter issue and Radar items, then the card shows the latest good issue's title and period and links to it, and the three newest Radar items are shown with the Radar's own names and labels and a link to `/regulatory/radar`; with no issue the card is left out. | The newest issue as one card, three Radar lines, each link opens the right page. | Browser test `web/e2e/today.spec.ts` |
| AC-2319 | Given a viewer, then the raw answer for `/` holds no digest text, no watchlist ticker, no newsletter text, no "Market mood" block or part, and no value, series id or credit line of a source that is not shared, and every block with nothing left for the viewer is absent; given an account without a role, then only the no-access sentence. | Signed in as a viewer you see a shorter page and no empty boxes. | Browser tests `web/e2e/today.spec.ts` and `web/e2e/cache.spec.ts` (the viewer's page equals what a viewer reads straight from the database, after the owner's visit has warmed the cache) |
| AC-2320 | Given one request for `/`, then no outside call and no model call is made, and the number of database calls is not above the number recorded before the change, and never above 20. | Not visible on screen — a test proves it. | Browser tests `web/e2e/today.spec.ts` ("few database reads and no outside call") and `web/e2e/outside-calls.spec.ts` |
| AC-2321 | Given the speed test's two profiles, then Today's first and warm largest paint, time to first byte and response to a tap after each pull request are not slower than the "before" record beyond the spread of the before runs (§10 A15); the tap measured, before and after, is the link "Full digest"; and the page's first-load script stays within its budget. | You get a small before-and-after table in each pull request. | `web/e2e/speed.spec.ts` with Today added to its pages, three runs before and three after, written to `docs/perf/`; `web/e2e/js-budget.spec.ts`. **Replaced on 2026-12-26 by the owner's order — when, not how much:** the measurement "after each pull request" was taken after the first (the record of 2026-12-25, with the one line the owner accepted). The second is taken once, on the page as rebuilt in the order's pull request 2 ("measure speed once on the result"), against the same "before" record; the thresholds and the script budget are unchanged (§10a, "Measure speed once"). |
| AC-2322 | Given 375 px and 1440 px, light and dark, then the accessibility scan of `/` finds nothing and nothing overflows. | The page reads well on your phone in both themes. | Browser test `web/e2e/today.spec.ts` (the scan in the four combinations) and the screenshots in the pull request. **Added on 2026-12-26 by the owner's order; nothing above is loosened:** at 375 px every link, button and control of the page is at least 44 px to the finger ("targets at least 44 px"; a text link inside a sentence excepted, as in SPEC-0016 REQ-1624), measured by the existing tap-area test with `/` in its pages; and no element of the policy-rate and inflation cards, nor of the lari card (AC-2306), has an up or down colour or its soft ground, in both themes — "Economy figures and exchange rates are neutral grey with their sign". |
| AC-2323 | Given the first pull request, then `design/DESIGN.md` holds the three rules with the words "Today only for now", Today's body text is 15 px and its tables 14 px, its key figures stand in flat cards in the light theme, and no other page's text size or tiles change. | Today's text is a little larger than elsewhere; the other pages look as before. | Browser test `web/e2e/typography.spec.ts` (Today's sizes; one other page unchanged). **Replaced on 2026-12-26 by the owner's order (it was met on 2026-12-25 as written):** given the order's pull requests, then `design/DESIGN.md` names the order at its top; Today's main headline is 34 px, weight 700; Today's body text is 14 px and its meta text 12 px, as on every page; its blocks are cards with a 1 px line on all four sides and radius 14 in both themes; and Today's sizes no longer differ from the other pages'. What you see: Today's text is the same size as elsewhere and every block sits in a rounded card. Proof: `web/e2e/typography.spec.ts` updated to these sizes ("Update the design tests to the new rules"), and on Today's cards the computed values of the card rule: the gap between cards 16 px, the padding 20 to 22 px, no shadow. |
| AC-2324 | Given stored text from other sites — a headline holding markup, a stored link that is not a whole `https` address (a `javascript:` link among them), a picture address on a host that is not allowed — then the markup is shown as plain text, the title stands without a link, and no picture is requested. | Not visible on screen — a test proves it. | Browser test `web/e2e/today.spec.ts` with such rows in the sample data, for the main story, the movers' headline, the Radar items and the newsletter card |

## 6. Success measures and evals

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-2301 | Today's speed in the lab: time to first byte, largest paint (first and warm visit) and response to a tap, phone and desktop profiles | after each pull request, the median of three runs is not above the "before" median by more than the spread (largest minus smallest) of the three before runs | `web/e2e/speed.spec.ts` with `/` added; the records in `docs/perf/` | before the first change; after each of the two pull requests. **Replaced on 2026-12-26 by the owner's order — the timing only:** after the first pull request (done, 2026-12-25), and once more on the page as rebuilt in the order's pull request 2 ("measure speed once on the result"). The measure and the threshold are the same. |
| M-2302 | Database calls and outside calls for one request of `/` | database calls not above the "before" count and never above 20; outside calls 0; model calls 0 | `web/e2e/today.spec.ts`, `web/e2e/outside-calls.spec.ts` — the `e2e` gate | every change |
| M-2303 | Every figure on Today equals the figure on the page it links to, or the stored value | 0 differences on the sample data | `web/e2e/today.spec.ts` — the `e2e` gate | every change |
| M-2304 | "Market mood" on stored history | no threshold set in advance: the six reports of §4.3 are shown to the owner, who decides whether the block is built | the plan's test task, run on stored data only | once, before the block is built; again if a part's definition changes |

This is not an AI feature: the page calls no model, so the level-2 eval gates do not apply. The texts it shows from
the digest and the newsletter are judged by their own specs' guards.

## 7. Non-functional requirements

- **Speed and cost.** REQ-2313 and M-2301, M-2302. No new paid service, no new scheduled job, no model call. The
  mood and the chart are worked out from series the cache already serves; a period switch reads nothing.
- **Security and access.** Everything is read as the signed-in user through row-level security; cached data only
  through the role-keyed cache ([[ADR-0104-cross-request-data-cache]]); the watchlist and the newsletter are read
  only for the owner. A stored headline, link and picture address are other sites' text: shown as text, a link only
  when it is a whole `https` address, a picture only through the image route and its allowed hosts, every outside
  link with `rel="noopener noreferrer"` in a new tab.
- **Accessibility.** REQ-2314: the scan finds nothing at 375 px and 1440 px in both themes; touch targets of 44 px;
  the chart and the mood number carry text, not colour alone.
- **Language.** English only, dates and numbers in the en-US form, as everywhere on the site.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| The mood yardstick says nothing useful | A number on the home page that misleads | It is not built before the test on stored history and the owner's yes (AC-2312); the page calls it "our own yardstick, not a forecast" |
| The live database holds less history than the code implies (for example GLD or AGG shorter than 10 years) | A part is missing or the test is thin | The test's first report is the real number of days per part; a missing part is shown as missing |
| A hand-kept exchange calendar goes out of date | A wrong "open" | The word is left out for any date past the table's last entered year; a unit test fails in the last quarter of the table's final year so the next year is entered in time |
| The cited news item rarely has a picture | The main story is usually text only | That is the owner's rule ("a large headline only"); the layout is designed for the no-picture case first |
| A picture as the largest element slows the largest paint | REQ-2313 fails | The image route's fixed sizes, a reserved box so nothing jumps; measured in M-2301 before merging |
| The chart adds script to the first load | The script budget fails | Charts load through the existing lazy chart loader; `js-budget.spec.ts` decides |
| A stored title names another company with a similar name | A wrong headline under a mover | The company page's own title rule, whole-word matching, and a unit test with look-alike names |
| The new menu (pull request #176) is not merged when the build starts | Links point at addresses that do not exist yet | The plan's first task checks the addresses on `main`; once the menu is merged the old addresses redirect |
| The pound's registry row and its first load need a migration and a job run | The pound card is missing for a day | The card is left out until data arrives; the migration is asked of the owner when its task starts |
| The quotes of §4.7 were read through a page-to-text tool | A wrong holiday or hour in the table | The plan's task re-reads each page and records it in `docs/domain/` before the table is entered |

## 9. Open questions

**Answered by the owner on 2026-12-25: the recommendation for all three.** Q1 — the open/closed word for New York
and London from a kept calendar, the time only for Tbilisi. Q2 — the two US series are added from FRED (the owner's
approval of [[PLAN-0008-today-home-page]] is the yes to that migration). Q3 — beside each point, the stored tone of
the headline it cites. The questions are kept below as the record of what was offered.

- **Q1 — "open" or "closed" beside the three times: a kept calendar, or no word?** The owner allowed both.
  Recommendation: show the word for New York and London from a small table kept in the repository, copied once a
  year from each exchange's own published calendar (holidays and early closes, §4.7) and recorded with its source
  in a new domain file; show the time only for Tbilisi, because the Georgian Stock Exchange publishes no
  trading-holiday calendar we could copy and trades for under an hour a day; and leave the word out by itself for
  any date the table does not cover. Reason: it needs no outside call and fails safe — the worst case is a missing
  word, never a wrong one. If the owner prefers no yearly upkeep at all: leave the word out everywhere and show the
  three times only.
- **Q2 — two US series we do not store: PCE inflation and the Federal Reserve's target rate.** Recommendation: add
  both from FRED, the source already used for US data (new registry rows, one small migration, loaded by the
  existing daily job), then draw PCE inflation against the 2 % goal and the target rate as true steps. Reason: it
  is the right measure, and FRED is not a new source. Until they are loaded, and if the owner says no: show CPI
  labelled "CPI" with no 2 % line and the sentence that the Fed's goal is defined on PCE, and the effective federal
  funds rate labelled as such.
- **Q3 — which "news tone" stands beside each of the four digest points?** The digest stores a tone per headline
  and a count for the whole day, not a tone per point. Recommendation: beside each point, the stored tone (Bullish,
  Neutral or Bearish) of the headline that point cites as its cause, and no tone when the point cites none. Reason:
  it is a stored judgement about a named, linked headline — nothing is worked out anew and nothing is invented. The
  other choice: the day's overall tone once, above the four points.

## 10. Working assumptions — each holds until the owner says otherwise

These are points the owner's message does not settle. The spec check allows three questions in §9, so these are
asked together in the pull request's text and in the report; an answer replaces the line here before approval, or
arrives later as a dated line in the plan. **The owner accepted all fifteen on 2026-12-25**, and added one rule:
"Market mood" is built only after the owner has seen its test (the plan's stop after T11).

| No. | Assumption | Why this one |
|---|---|---|
| A1 | The five market tiles of today's page go: they are not among the nine blocks, and the chart of block 7 stands in their place. | The owner's list is "the page, from top to bottom" |
| A2 | "Two sentences" of the main story are the first two whole sentences of the digest's stored "Market read", which the writer is asked to keep to two or three (`ingest/digest_guard.py`); a third is not shown here and is on the Digest page. A full stop inside a number or an abbreviation ("4.25%", "U.S.") does not end a sentence; a text the code cannot split with certainty is shown whole. | The owner's word is "two sentences"; the other way — asking the writer for exactly two — changes the writer, which is out of scope |
| A3 | The main story's cited item: "Market read" first, then the four sections in order (§4.2). | The headline itself cites nothing; "Market read" is the text shown beside it |
| A4 | With one or two parts missing the mood number is the average of the rest and says so; with fewer than three parts there is no number. | "If a part is missing, say so; never fill it in" — an average of one or two parts is not the yardstick any more |
| A5 | The movers are taken over all the owner's watchlists together; the day change is the stored closes' — the Watchlist page's own figure; a ticker with a stale close takes no part; a headline counts for three days. | No outside call at page open; an old move or old news is not "of the day" |
| A6 | The comparison chart opens on 3M; "bonds" is the 20+ year Treasury fund and "oil" the Brent fund the Overview already shows; the mood's bond part uses AGG (§4.3). | The Overview's own funds; 13 months of them are stored, enough for 1Y |
| A7 | Rates and inflation charts show five years. | Long enough to show the last rate cycle; all four series hold it |
| A8 | The three city times are right at the moment the page opens and do not tick on their own. | No script on the first load for a clock |
| A9 | The "Show on Today" tick on the Portfolios page is removed with the block; its database column stays. | A control that does nothing misleads; "no delete of any kind" keeps the column |
| A10 | The newsletter card shows the title, the period and the link, no text of the issue; the Radar shows the three newest items whatever their day (today's page shows today's and yesterday's only). | "The latest issue as a card", "the three newest Radar items" |
| A11 | A mood part whose newest value is more than 4 calendar days older than the newest SPY close is missing. | A weekend plus a holiday is 4 days; anything older is a source that stopped |
| A12 | "Market mood" is drawn for the owner only. | A viewer could read one part of five |
| A13 | The mood is worked out when the page is built, from registry series, and is not stored; it has no registry row of its own. | No migration and no new job; the Overview's "2s10s" is made the same way. Stored daily, it would need a registry row and a decision of its own |
| A14 | "Clearly larger": the main story's headline is at least 1.2 times the largest text of any other block. **Replaced on 2026-12-26 by the owner's order:** the owner has now given the numbers — headline 34/700, big figure 30/600, page title 28/700 — so the test asks for 34/700 and that no other text of the page is as large (AC-2302). | The owner gave no number; a test needs one |
| A15 | "No slower": the median of three runs after is not above the median before by more than the spread of the three before runs. | Lab timings differ from run to run; without a stated allowance the check would fail or pass by chance |

## 10a. Points the owner's order of 2026-12-26 does not settle — nothing is decided here

Each row is a place where the order's words meet this spec without deciding it. The "recommended reading" is
Claude's proposal; it holds only until the owner says otherwise, and an answer replaces the row. They are put to the
owner in the report, because §9 may hold three questions.

| Point | What the order says, and what it leaves open | Recommended reading |
|---|---|---|
| The word Today | "Title: the date." REQ-2302 and SPEC-0018 REQ-1816 say the page's top reads "Today" and the date. | The title is the date alone; the word "Today" stays as the name of the page in the browser tab and for screen readers, so the page keeps its name. |
| New from regulators | "Row 3: new from regulators, two columns. The blocks of the second pull request follow in the same card style." The owner's drawing was not opened, so what row 3 holds rests on these words alone. | Row 3 is the regulators' new publications — the Radar items — set in two columns; the newsletter card is one of the blocks that follow (REQ-2301, REQ-2310 as written). If the drawing shows otherwise, the drawing wins. |
| The comparison chart's four lines | The order names three chart line colours; REQ-2308 draws four lines (US stocks, gold, bonds, oil). | As in SPEC-0016 §9a: the first three in the order's colours, the fourth in an allocation colour, each line named in words as REQ-2308 already asks. |
| Where Market mood stands | Row 1 is now the main story and the lari; "'Market mood' still waits." REQ-2301 had it beside the main story. | Nothing is built or placed now. If the owner says yes after its test, the place is asked then; until then it is a card among "the blocks of the second pull request". |
| Measure speed once | "Measure speed once on the result." M-2301 measures three runs and compares medians. | "Once" is one measuring session of M-2301's three runs on the finished page, with no further search for the cause of a slow line. The thresholds are unchanged, and a missed limit blocks the merge until the owner accepts it in words — as on 2026-12-25, when the owner accepted one line over the limit; it is reported as a miss, not hunted and not hidden, and no limit or test is changed. |

## Change history

- 2026-12-26 — reopened after approval for the owner's order of that day (new design,
  [design/OWNER-ORDER-2026-12-26.md](../../design/OWNER-ORDER-2026-12-26.md)); only the layout and the look change:
  REQ-2301 (the rows of the page), REQ-2302 (the title is the date, the times on the right), REQ-2303 (the lari as
  three rows of one card beside the main story), REQ-2310 (the third row, two columns), REQ-2313 and AC-2321 (the
  second speed measurement is taken once, on the rebuilt page), REQ-2314 (the order's colours and one typeface),
  REQ-2315 (headline 34/700, cards everywhere, body 14 — no longer "Today only"), AC-2301, AC-2302, AC-2305, AC-2306,
  AC-2307 and AC-2323. The old text of each stays in its row in front of the mark "Replaced on 2026-12-26". Nothing
  was deleted or renumbered; no block's content, source, access rule, stale rule or accessibility check changed.
  §10a lists the points the order does not settle.
- 2026-12-26 — after one round of the spec reviewer (needs changes), settled from the order's own words, not by a
  new decision of the owner: row 3 is the Radar items in two columns and the newsletter card follows (REQ-2301,
  REQ-2310, AC-2301, AC-2302); the headline is 34/700 at every width and no other text is as large, so assumption
  A14's "1.2 times" is replaced (REQ-2315, AC-2302); source names stand in the page's one line of sources, built for
  the reader (REQ-2303, AC-2305); M-2301's timing; checks added to AC-2322 and AC-2323 (44 px targets, no up or down
  colour on rates and inflation, card gap, padding, no shadow); two phrases of §3 marked. §10a keeps five points.
- 2026-12-25 — the owner's answers recorded: the recommendation for Q1, Q2 and Q3 (§9), the working assumptions
  accepted (§10), "Market mood" built only after the owner has seen its test. No requirement changed.
- 2026-12-23 — first version, from the owner's fourth message of 2026-12-23 (task D-128). The mood yardstick is
  defined but not tested: no stored history could be read in this session.
- 2026-12-23 — one round of the spec reviewer (verdict: needs changes; 6 high and 6 medium findings), all twelve
  answered in the text and not reviewed again: the mood's days, joins, ties, rounding and stale rule written out
  (§4.3); the mood for the owner only; one rule for Georgia's target line and headline CPI named (REQ-2309); "two
  sentences" as the first two whole sentences (A2); the lari line's criterion (AC-2306); a narrower title rule for
  the movers' headline (§4.4); a number for "clearly larger" and the speed allowance as assumptions (A14, A15); the
  newsletter card without issue text (A10); stale tickers out of the movers (AC-2313); the mood's place under G2
  (§4.3, A13); the policy rate's kept history corrected (§4.5); outside text as data (AC-2324).
