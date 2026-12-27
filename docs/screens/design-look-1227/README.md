# One look over the whole site in the new design, 2026-12-27 (D-714)

Drawn on the production build against the browser tests' sample data (`web/e2e/fake-supabase.ts`), never the live
site. The picture script is `web/e2e/design-look-shots.spec.ts`; it runs only on request, one group at a time:
`LOOK=1 ./node_modules/.bin/playwright test design-look-shots -g "group A"` from `web/` (groups A to F). It draws
every page at 375 and 1440 px, light and dark, whole page, and measures each picture by code. Only the pictures that
prove a repair or show a listed point are kept here; they are cut and made smaller from the full pictures.

## What was looked at

38 pages, each in four pictures (152 pictures): the sign-in page; 27 pages as the owner — change password, Today,
Markets (Overview, Digest, Weekly), Economy (Georgia, United States, Kazakhstan), a series page, two company pages,
News (global, Georgia, AI), Regulatory (Radar, Newsletter, Research), Watchlist, Portfolios, Analytics (Overview,
Performance, Risk, Exposures, Scenarios, Planning) and the factsheet; 10 pages as a viewer — Today, Markets, Digest,
Economy, a series page, News, Radar, the portfolio and the newsletter's address, which a viewer may not open.

Read by eye: every page at 1440 px in one theme (the other theme where a page differs), and on the phone Today,
Markets, Georgia, Portfolios, Watchlist, Analytics → Performance and the page that is not found. The other phone
pictures and the viewer's Markets, Digest, Economy, News, Radar and series pages were measured by code only.

## The rules checked against

From `design/OWNER-ORDER-2026-12-26.md`, `design/DESIGN.md`, SPEC-0016 and the tokens in `web/app/globals.css`:

1. One typeface, Schibsted Grotesk; Red Hat Mono only for numbers inside dark tables.
2. Cards: the card fill, a 1 px line, radius 14, padding 20 to 22, no shadow, 16 between cards.
3. Sizes: page title 28/700, card title 16/600, big figure 30/600, body 14, meta 12.
4. Page width 1200, side padding 40, 16 on a phone.
5. The light and dark colour tokens; green and red only for prices of things one can own.
6. Menu order: News, Markets, Economy, Regulatory, Portfolio.
7. "A figure appears once on a page. No large empty areas."
8. Phone: one column, no sideways scroll, targets of at least 44 px.
9. No old look left: no old colour, no serif face, no shadow on a card.

## What the measurements showed (all 152 pictures)

- Sideways scroll of the page: none.
- Typefaces drawn: Schibsted Grotesk everywhere; Red Hat Mono only in dark tables.
- Lines thicker than 1 px: none. Raw colours in the code of `web/app`: only the Signal mark's own.
- Text cut with three dots: the names listed under repair 3, the one-line source links of the digest (left: they are
  links to a headline, one line by design), and names in the Holdings and Watchlist tables (point 3 of the list).

## What was repaired

Each repair is held by a check in `web/e2e/design-look.spec.ts`, which failed before the repair.

| # | Page | What was wrong | Repair | Before | After |
|---|---|---|---|---|---|
| 1 | Any address that is not found, or that the reader may not open | The framework's own page: white in both themes, in dark with a broken header | The site's own card with the same sentence and a link back to Today; the theme is put back when the page loses it | `fix-1-not-found-before-1440-dark.png`, `fix-1-not-found-before-375-dark.png` | `fix-1-not-found-after-1440-dark.png`, `fix-1-not-found-after-375-dark.png` |
| 2 | Today, 1440 px | The dates under "Inflation in the United States" lay over each other | A chart that shares its row gets a phone's number of date labels | `fix-2-today-dates-before-1440-light.png` | `fix-2-today-dates-after-1440-light.png` |
| 3 | Markets and Digest, phone | "US Unemployment…" in a digest tile and "US Nonfarm Payrolls, …" in a key figure were cut | The name takes a second line | `fix-3-markets-names-before-375-light.png` | `fix-3-markets-names-after-375-light.png` |
| 4 | Analytics → Performance, phone | A period's start date broke at its hyphens into three lines | The date stays on one line (the table already scrolls inside its card) | `fix-4-performance-date-before-375-light.png` | `fix-4-performance-date-after-375-light.png` |
| 5 | Analytics, "Risk vs return" | The name above the highest point was cut by the chart's top edge | More room above the chart's area | `fix-5-risk-return-before-1440-light.png` | `fix-5-risk-return-after-1440-light.png` |

## Matters of taste, for the owner

Nothing below was changed.

1. **Figures in light tables look monospaced** — `taste-1-table-figures-1440-light.png`. Tables use figures of equal
   width, and in this typeface a point, a comma and a currency sign then take a whole figure's room: "BGEO . L",
   "Dec 25 , 2026". Options: equal-width figures only in number columns; or leave. (The cause is read from the
   stylesheet, not proved by a measurement.)
2. **Today, wide screen: "Your watchlist's movers" is stretched to its neighbour's height** and is half empty —
   `taste-2-today-movers-1440-light.png`. Options: let the card be as tall as its content; put something else beside
   the chart; or leave.
3. **Holdings table is cramped** — `taste-3-holdings-table-1440-light.png`. Names are cut at both widths ("Microsoft
   Corpor…"), "Total gain" wraps to four lines, a column title to four. The Watchlist cuts one long fund name too.
   Options: fewer columns by default; names on two lines; or leave.
4. **Markets Overview shows some figures twice and has empty tiles** — `taste-4-markets-overview-1440-light.png`. The
   Fed funds rate, US inflation, unemployment and payrolls stand in the "US Economy" block and again in the Rates and
   Economy tiles; the lari rate in the digest and in the Georgia block. The yield-curve card is large and empty when
   one maturity is missing; "Not in the registry" tiles come from the sample data. Options: drop the tiles the block
   already shows; drop the block; or leave.
5. **One kind of switch, three looks.** Section and country tabs are a raised white piece; period pickers and the
   Analytics window are filled with the accent (`taste-13-targets-toggle-375-light.png`); Today's 1M / 3M / 1Y is soft
   grey (`taste-2-today-movers-1440-light.png`); News has a pill (`taste-10-news-legend-1440-light.png`). Options:
   one look for all; one for moving between pages and one for changing a chart; or leave.
6. **Research has no tab of its own** — `taste-6-research-1440-light.png`. The Regulatory row shows Radar and
   Newsletter, neither selected. The empty-state box here, on Weekly and on Newsletter is a soft fill without the
   card's line. Options: add a Research tab; a card with a line for empty states; or leave.
7. **Analytics Overview shows Sortino twice** — `taste-7-analytics-sortino-1440-light.png`: in the top strip and in
   "Further measures". Options: keep it in one place; or leave.
8. **Where the tabs and the Signal mark stand differs by section.** On Economy the tabs are to the right of the title
   (`taste-9-georgia-top-1440-light.png`), elsewhere above it; the mark stands before some titles (Overview, Digest,
   News, Radar, the countries) and not others (Weekly, Newsletter, Research, Watchlist, Analytics). Options: one
   place for tabs; the mark on every title or on none; or leave.
9. **Country page** — `taste-9-georgia-top-1440-light.png`. The exchange-rate card's lower half is empty beside a
   taller neighbour; Georgia's policy-rate tile shows "1Y" with no line; "Calendar — No calendar yet" stands outside
   a card; the title says "US Economy" where the tab says "United States". Options: each is a small decision of its
   own; or leave.
10. **News, the ring's legend** — `taste-10-news-legend-1440-light.png`. A name that takes two lines pushes its count
    to the far right, while other rows keep the count beside the name. Options: counts in one column; or leave.
11. **"Risk vs return": names of near points lie over each other** ("VOO" and "IEUR") —
    `fix-5-risk-return-after-1440-light.png`. It depends on the data. Options: names only on hover; or leave.
12. **Digest: soft boxes inside a card** — `fix-3-markets-names-after-375-light.png`. The order says a card is the
    only box; the digest's parts are grey boxes inside it. Options: rows parted by a line; or leave.
13. **A switch that wraps on a phone** — `taste-13-targets-toggle-375-light.png`: "Today's mix (hindsight)" falls to a
    second row. Options: shorter names; a scrolling row; or leave.

Not checked: whether the line of a series or company chart is the accent's exact blue (it looks slightly different
in the pictures; the code was not read for it).
