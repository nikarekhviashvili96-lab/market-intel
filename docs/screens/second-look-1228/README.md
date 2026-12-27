# A second look over the whole site, 2026-12-28 (D-719)

By a reviewer who built none of it. The first look (`docs/screens/design-look-1227/README.md`) was about how the pages
are drawn; this one is about what they **say** and **do**. Its 13 matters of taste were not touched and are not
repeated here.

Taken on the production build against the browser tests' sample data (`web/e2e/fake-supabase.ts`), never the live
site. The script is `web/e2e/second-look.spec.ts`; it runs only on request, a group at a time:
`LOOK2=1 LOOK2_OUT=<folder> ./node_modules/.bin/playwright test second-look -g "group A"` from `web/` (groups A to F).

## What was looked at

39 pages: the sign-in page; 27 pages as the owner (the list of `web/e2e/tap-targets.spec.ts`); one address that does
not exist; 10 pages as a viewer. Each was opened twice: at 1440 px in the light theme and at 375 px in the dark theme.

| What | How | Result |
|---|---|---|
| The text of every page | saved whole to a file per page and width; the 39 files of the 1440 px pass were read by eye, the long Analytics pages faster than the rest | the points below |
| Every inner link (`a[href]` that starts with `/`) | each distinct address asked for once, signed in as the same reader; it must answer without an error and without the not-found page | 137 distinct addresses over the six groups: **no broken link**. The test's control, an address that does not exist, answered 404 with the not-found page, so the test tells the two apart. One address moves on by design: Economy → "Emerging Markets" opens Kazakhstan, the first country of that group |
| Every outer link | read only (well formed, https); no other site was asked | all https and well formed. Whether the pages behind them exist was **not** checked |
| Every control | its readable name; whether a handler or a form stands behind it (read from the element); at 1440 px every control that is safe to press was pressed and the page watched for a change | **no control without a name**; every pressed control changed the page or the address, except the cases under "Controls" below |
| Never pressed, only read | everything inside a form, every submit, and Generate, Generate newsletter, Sign out, Delete, Sell, Save, Add, Remove, Compare, Screen, Print | each has a handler or stands in a form with a submit |

Not done: the dark theme at 1440 px and the light theme at 375 px (the text does not differ by theme; the first look
drew all four); the phone pass pressed nothing except one sentiment label; pictures were taken only of the repaired
places; `/news/investing`, the issue pages of the newsletter and of the Weekly, and a research report's own page are
not in the page list and were only reached as links (they answered).

## Fixed

| # | Page | Before | After | Held by |
|---|---|---|---|---|
| 1 | Company page, Analysts | the months were named "Nov 26", "Oct 26", "Sep 26" — read as days of the month | "Nov 2026", "Oct 2026", "Sep 2026", as every other month on the site | `web/tests/analyst-trend.test.tsx` (failed before the change) |
| 2 | Markets → Overview, the empty yield curve | "The yield curve has no data for every tenor yet." | "The yield curve cannot be drawn yet: not every maturity has data." (the card's caption already says "maturity") | text only |
| 3 | Today, under the rate and inflation charts | "Five years." | "Each chart covers the last five years." | text only |
| 4 | Analytics → Performance, the periods table | "from 2025-12-25" beside "Dec 25, 2026" in the same card | "from Dec 25, 2025" | `web/tests/performance-table-dates.test.tsx` (fails on the old form) |
| 5 | Regulatory → Radar, the sources line | "No feed a script can read: IADI, IMF, EBRD (docs/domain/radar-sources.md); …" — the path of a project file, shown to the reader | the path is taken out; the sentence stays | text only |

No approved spec and no test quoted any of the five old wordings (searched in `docs/specs`, `web/tests`, `web/e2e`).

## Old words about removed things

None found. "Archive", "earlier digests" and a dated digest link stand nowhere in the pages' text, and in the code of
`web/app` and `web/lib` only in two comments that say the archive is gone. Today and Markets link to
`/markets/digest` only.

## Controls

Nothing is dead, but two kinds of control keep their content behind a pointer:

- **A sentiment label ("Bullish", "Neutral", "Bearish") is a button whose reason shows only under a mouse pointer.**
  Measured on Today: pointed at with a mouse, the reason is shown; tapped with a finger (375 px, a touch screen),
  **nothing is shown**; pressed with a mouse, nothing changes either. The labels stand on Today, News → Global and
  News → AI. The code's own comment promises "hover, keyboard focus or tap". See point 1 below.
- **The four "i" buttons of Analytics → Overview** ("How Alpha is computed", Beta, Tracking error, Information ratio)
  are built the same way; pressed with a mouse nothing changed. Their tap on a phone was not measured.

The rest that "did nothing" when pressed were each the option already chosen (3M, 1Y, 1D, Annual, GBP, "History
(bootstrap)", "Real (today's $)") — rightly so.

## For the owner

Nothing below was changed. Where a page of the newsletter, the Weekly or Research is named, it was not mine to touch;
where a sentence is fixed by an approved spec, it says so.

### Things a reader cannot do or reach

1. **Today, News — the reason behind a sentiment label cannot be read on a phone.** "Bearish" on a phone is a button
   that shows nothing when tapped (measured). Options: open the reason on tap (a small pop-up that stays until the
   next tap); write the reason under the headline on a phone; or leave it as a mouse-only extra.
2. **Analytics → Overview — the "i" beside Alpha, Beta, Tracking error and Information ratio** is the same kind of
   button. Not measured on a phone; if it behaves the same, the explanation is unreachable there. The "Methodology"
   button on the same page does open and holds the same explanations. Options: as point 1; or drop the four "i".
3. **Regulatory → Research is linked from nowhere.** No page of the site links to `/regulatory/research`, and the
   Regulatory row shows only Radar and Newsletter (the first look's point 6 said the same of the tab). It can be
   opened only by typing the address. This may be on purpose until Research is released; if not: add the tab.
4. **"Factsheet (PDF)" opens a page, not a PDF** (Analytics, the row of tabs). The page it opens has a button
   "Print / Save as PDF". Options: name the link "Factsheet"; or leave.

### Units and figures

5. **Markets → Overview and Digest — unemployment moves in "bp" in the digest and in "pp" in the tiles.** Digest:
   "US Unemployment Rate 4.50% +10 bp"; the tile lower on the same page: "US Unemployment Rate 4.1% … +0.2 pp". The
   digest's engine writes every rate's move in basis points, unemployment and Georgia's inflation included
   (`ingest/digest_facts.py`, "level"). Basis points are the custom for yields and policy rates, not for an
   unemployment rate. Options: percentage points for unemployment and inflation in the digest (a change in the job
   that writes it); or leave.
6. **Factsheet — Alpha is "+6.59 pp", Analytics → Overview shows the same figure as "6.59%".** One figure, two
   units. Options: "%" in both (a yearly rate); or "pp" in both.
7. **The percent sign is written two ways, sometimes on one page.** "44.37%" and "+123.74 % Total return" in the same
   Holdings row; "NBG's inflation target, 3 %" beside "3.8%" on Today; "VaR 95 %, 1 day" on the factsheet and
   "VaR 95%, 1 day" on Analytics; "Weights are scaled to 100 %". Options: no space everywhere; or leave.
8. **Billions and the lari are written two ways.** "₾17.27bn" (Georgia, Pension Fund) against "$3.27T", "$331.84B"
   and "GEL 4.3B" (company pages). Options: "B" and "₾" everywhere; or leave (the company figures come as Yahoo
   names the currency).
9. **Company page, Financials — the decimals differ within one row.** "GEL 2B", "GEL 2.53B", "GEL 4.3B" for
   BGEO.L, while MSFT shows "$211.92B". Options: always two decimals; or leave.
10. **Analytics → Planning, Rebalancing trades — units without the thousands comma.** "Sell 1200.00", "Buy 2519.99"
    beside "1,300" and "$1,420,866.81" elsewhere. Options: "1,200.00"; or leave.
11. **Analytics → Performance — three ways to write nothing.** "+0.00 pp", "−0.00 pp" and "0.00 pp" in one Brinson
    table, and "Residual −0.0000 pp" / "+0.000000 pp" with four and six decimals. The long residuals are probably
    meant as proof that the parts add up. Options: one "0.00 pp" without a sign; or leave.
12. **Economy → United States, the payrolls chart — "thousands" twice.** The title says "Payrolls change, thousands"
    and the axis says "−100K … 200K" (and "0K"). The unemployment axis beside it shows "3.50%" where the tile shows
    "4.1%". Options: plain numbers on the axis; one decimal; or leave.

### Dates

13. **Today — a monthly figure carries a day.** "Consumer prices (CPI), year on year: 3.8%, Nov 1, 2026" and
    "3.0%, Nov 1, 2026", where Markets and Economy write the same figures' period as "Nov 2026". Options: "Nov 2026"
    for monthly series (a small change in `web/lib/policy-rates.ts` and its test); or leave.
14. **Analytics → Scenarios — day-first dates beside month-first ones.** "19 Feb – 23 Mar 2020" and
    "31 Dec 2021 – 31 Dec 2022" against "Dec 25, 2023 – Dec 25, 2026" on the same page. SPEC-0007 writes the first
    form itself. Options: "Feb 19 – Mar 23, 2020"; or leave.
15. **Markets → Weekly — "Saturday 9 January 2027", "3 January"**: the third date form of the site (elsewhere
    "Dec 25, 2026"; Today's heading "Monday, December 28"). Not touched (the Weekly). Options: one form; or leave.
16. **Markets → Overview — "Today's digest" above a digest of another day.** The card's title is always "Today's
    digest"; Today's own page says "No digest yet today — the latest one is shown" in that case. On live this shows
    every morning before the digest is written. A browser test reads the title. Options: "Latest digest" when it is
    not today's; or leave.
17. **Today — "No digest yet today. The latest one is shown." stands twice**, in "Main story" and in "From the
    digest", with the same line of dates under each (AC-2309 asks for it per block). Options: once; or leave.

### Unclear English

18. **Digest — the context lines begin with the stored code, not the name.** "DGS2 1W −8 bp · …", "NBGGELUSD 1W
    +0.05% · …", under tiles named "2-Year Treasury" and "GEL per USD". The page prints the series' id
    (`web/app/components/DigestCard.tsx`). Options: the tile's name; or leave ("SPY", "GLD" read well, the others do
    not).
19. **Today, the lari — "Lari for one · applies from Dec 25, 2026".** "For one" what is said only by the card's
    title. Proposed: "Lari per US dollar · in force from Dec 25, 2026" (and "per pound").
20. **"stale"** on a late figure (Markets, Economy, Today, a series page) is the builders' word; the specs quote it.
    Proposed: "old figure" or "not updated" — a spec's wording, so the owner's call.
21. **"IPS"** (Analytics: "⚠ IPS: breach — US IG bonds. See the limits"; "IPS — your limits") is never spelled out.
    Proposed: "Your limits: breach — US IG bonds", or "Investment policy (IPS)" once.
22. **"Add X? — candidate screen"** (Analytics → Planning). Proposed: "What if I add a ticker?".
23. **Economy, every country — "Calendar: No calendar yet".** It promises a thing and says neither what nor when
    (the first look's point 9 was about where it stands). A unit test reads the sentence. Options: take the block out
    until there is a calendar; or say what will stand there.
24. **Economy → United States — "No country news in the last 30 days News".** The link "News" follows the sentence
    with no full stop or word between. SPEC-0018 REQ-1809 fixes the sentence. Proposed: "No country news in the last
    30 days. See News."
25. **Radar — "More: ADB, EIB, AIIB, IMF, IADI, EBRD"** offers six names, and the line at the foot says three of them
    (IADI, IMF, EBRD) have no feed. Only ADB, EIB and AIIB can be chosen. What the opened row shows for the other
    three was not looked at. For screen readers a count reads "1 items".
26. **Economy, "What is happening" — "Written Dec 26, 2026, 14:05 Tbilisi time"** where the digest writes "written
    Nov 30, 16:40 Tbilisi". Options: one form; or leave.

### What a viewer reads

A viewer's menu has only Markets and Economy; the pages below are reached by typing an address.

27. **Markets → Overview as a viewer — "Latest headlines: No headlines have been loaded yet."** The headlines are
    loaded; a viewer may not read them. The same page says it rightly elsewhere: "This data is not available to
    viewers yet". Options: the same sentence; or leave the block out for a viewer.
28. **`/markets/digest` as a viewer — "No digest has been written yet."** Same case; the code's comment says the
    empty note is meant. Options: the not-found page, as for the newsletter; or leave.
29. **`/portfolio` as a viewer** — after "The Portfolio section holds the owner's personal records and is shown only
    to the owner." the Watchlist's own description still follows ("Tickers you follow, on any market: …").
    Options: drop the description there; or leave.

## Looks wrong only in sample data

- "VIXCLS", "DGS3MO", "DGS2", "DGS30", "GDPC1", "CP0000EZ19M086NEST — Not in the registry" on Markets: the sample
  registry is short.
- "Regenerate is not set up on this site." and "Generate is not set up on this site.": the test build has no key for
  it.
- Digest of Nov 28 under "Today", "As of Dec 11 … market closed", "Georgia Real GDP … Q4 2026", figures that disagree
  between pages (SPY 602.15 in the digest and $965.12 in the tiles; BGEO.L £185.98 on the Watchlist and £125.60 on its
  own page; Microsoft's market cap $3.66T and $3.27T; 54 analysts and 58): different sample sets.
- "10 years." above a chart that begins in 2025; "Down capture −48%"; "β 0.06": the sample history.
- Kazakhstan's "What is happening" text with visible markup: the sample is written that way on purpose (a test that
  markup stays text).
- "Sample: …" before sources and headlines everywhere.

## Not checked

- Whether the outer pages exist (FRED's terms, Kenneth French's library, company sites, publishers).
- The pages of one newsletter issue, one Weekly letter and one research report; `/news/investing`.
- Forms were not submitted and nothing that writes was pressed, so the sentences that follow a submit (errors,
  confirmations) were not read, except in the code of the sign-in and password pages.
- No test holds fixes 2, 3 and 5 (they are sentences in pages that are drawn on the server).
- One line of the test server's log during the Portfolio pages' run showed an error with the digest
  "1030991708"; no page of the look showed an error and its cause was not found.
