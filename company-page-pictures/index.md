# The company's page: two looks, with the formula panel

Pictures only (D-759 point 4, D-762). Branch `company-page-pictures`; nothing here is merged, and the live page is unchanged.
You choose a look; then it is built for real.

## The pictures

Each name is `<look>-<what>-<width>-<theme>.png`: look `a` or `b`; `page` (the whole page), `top` (the first screen), `panel` (the
formula open on return on capital), `panel-part` (the same with one part opened to its source); width `1440` (computer) or `375`
(phone); `light` or `dark`. For example `a-page-1440-light.png`, `b-panel-375-dark.png`. 32 pictures.

## Look A: "the report"

One sentence: **one calm column on a single sheet, read from top to bottom like a report.**

1. Everything stands on one sheet, 760 px wide, in the middle of the screen.
2. The summary sentence comes first; under it the five key figures as a short list, one line each.
3. Every chart takes the full width of the column, one under another.
4. On a phone it is the same sheet, so the phone and the computer read alike.
5. The formula opens over the middle of the list, left of the figure; it covers the ends of some names and figures there.

## Look B: "the dashboard"

One sentence: **the full width of the screen; figures as tiles and charts side by side, each in its own card.**

1. The five key figures are tiles in one row, each with its small five-year line.
2. Charts stand in pairs: revenue beside margins, cash against profit beside the table of quality and debt.
3. The whole page is shorter on a computer (about 3,300 px against 3,900), and more is seen without scrolling.
4. On a phone the tiles stand two by two and the charts follow one card after another.
5. The formula opens as a panel to the right of the tile, over the neighbouring tiles.

## The same in both

- The line of sections stays on top while the page scrolls: Summary, Business, Quality and debt, Cash, Peers. The one you are in
  stands in bold over a thin line. "Valuation" is not in the line, because the valuation is not live; it joins the line when it is.
- The switch Annual / Quarterly / Last 12 months stays. The pictures show Annual; the other two open the page as it is today.
- The tables under the charts (business by year, cash by year) are gone from the main view; they stand under "More detail", where
  they already were. No new colour and no new font.
- The industry block is still long in both. It could go behind "More detail" too: your call.

## The formula panel

Opened by the name or the figure of the ratio (one button); a small sign of three short lines shows that it can be opened. On a
computer it is a panel beside the figure; on a phone a sheet from below. It closes with Esc, a press outside, "Close", or a swipe
down on the sheet's handle. The page does not move. From top to bottom, as you ordered:

1. the name, the result large, the period;
2. the formula as a real fraction in words;
3. the same fraction with Microsoft's figures and units, then "= 30.9%";
4. the parts: pressing one shows its line in the report, its period and the link to the filing;
5. one sentence on what the ratio tells, and "Higher is better";
6. the last five years as a small line with each year's figure;
7. the notes, only because this figure has two.

**Where the formula comes from.** From the program's own definition: the `expression` in `ingest/companies/measures.json`, which is
the text the job calculates with (`operating_income * (1 - tax_rate()) / average(net_operating_assets)`). The panel reads that text
and draws it; no formula is written a second time. A test (`web/tests/companies-formula.test.ts`) puts the shown figures into the
shown formula and gets the shown result, and fails when one figure is changed by 2 percent.

**What must be added when it is built for real**

- The stored table `companies.measure_definitions` does not hold the `expression` today; it needs that column. For the pictures the
  test data carries it.
- The registry has no sentence on what a ratio *tells* (its words say how it is calculated). The one sentence in the pictures was
  written by hand for this example; each ratio needs such a sentence in the registry.
- The name on the panel is the registry's: "Return on operating assets, plain". If it should read "Return on capital", that is a
  change of the registry's label.
- The drawing knows plain arithmetic, the tax rate and an average of one item. Formulas with growth over several years or with "the
  year before" are not drawn yet (the panel then says so and shows nothing).
- Only the parts list can be pressed, not the figures inside the fraction (on a phone they are too small for a finger).
- "Quarterly" with eight quarters, and Compare with the companies under one another, are not in these pictures.

## Where the figures come from

Every figure is Microsoft's, as the real job made it from the SEC's real answers of run 52877886940 (kept outside the repository:
`figures-MSFT.json`, `record-MSFT.json`, and the data files of its three newest annual reports). `make_fixture.py` in this folder runs
the job on them and writes `web/tests/fixtures/companies-msft-sample.json`; no figure was typed or remembered.

Left out, because it is not stored: the logo (the letter tile stands in its place, since the test browser asks no outside
service), any price and everything that rests on one, and peers (no other software company is in the test data).

## How to see them live, and why they cannot reach the real site

The address `/companies/MSFT/look/a` (or `/look/b`) answers only when the server is started with `E2E_COMPANY_LOOKS=1`, which only a
local test run sets; everywhere else it is "not found". The live page's file changed in one way only: three of its parts can now be
used from another file. Not verified in a browser: that the address answers "not found" without the setting (it is one line of code,
read but not run).

## Recommendation: B, the dashboard

You open a company's page to judge it quickly, and B shows the five key figures with their trends and the first two charts on the
first screen of a computer, where A shows the summary and the list only. The formula panel also sits better in B: it opens beside
a tile and covers neighbours, not the text you are reading. A is the better choice if you mostly read on the phone or want the page
to read like a written note; on a phone the two are close.
