# The owner's order of 2026-12-26: new design for the whole site

This is the owner's message of 2026-12-26, word for word. It is the owner's approval, and it replaces the rules of design/DESIGN.md, SPEC-0016, SPEC-0018 (menu order) and SPEC-0023 (REQ-2315) where they differ.

---

New design for the whole site. This message is my approval; it replaces the rules of design/DESIGN.md, SPEC-0016, SPEC-0018 (menu order) and SPEC-0023 (REQ-2315) where they differ. Record it there and in the plans that rely on them. If a document needs my /approve, prepare them all and give me the commands once; do not stop building for it.

My drawing: https://claude.ai/artifact/S2HFYFRZLuFHYn8ZZcoFuP (Today and Georgia, light and dark). If you cannot open it, the rules below are enough. Its chart lines and headlines are samples; never copy them as data.

LOOK, both themes, same layout
- No thick black section lines anywhere. Every block is a card: card fill, 1 px line on all four sides, radius 14, padding 20-22 px, no shadow. Gap between cards 16 px. Rows inside a card are parted by a 1 px line.
- One typeface: Schibsted Grotesk for everything. Newsreader goes out of the site and is no longer loaded. Red Hat Mono stays for numbers inside dark tables only.
- Page title 28/700, card title 16/600, big figure 30/600, body 14, meta 12. Headline of Today's main story 34/700. No long description under a page title; sources go in one small line at the end of the page.
- Page width 1200, side padding 40, 16 on a phone.
- Light: page #F4F5F7, card #FFFFFF, line #E3E6EB, soft fill #F0F2F5, ink #15181E, ink2 #525966, ink3 #666D7A, accent #2B5A9E with white text, up #1A6B40 on #E5F3EB, down #A23D2F on #FAEAE7, chart lines #2B5A9E, #C08A3E, #8A93A3.
- Dark: page #121315, card #1B1D20, line #2E3136, soft fill #222529, ink #ECEDEF, ink2 #B0B4BB, ink3 #8F949D, accent #E0AC79 with #141414 text, up #74C695 on #1D3327, down #E59A8D on #3A2320, chart lines #8FB4DC, #E0AC79, #8A93A3.
- Text contrast at least 4.5:1; correct a shade slightly if the scan asks for it. Allocation colours stay.
- Colour of a change: green and red only for prices of things one can own (stocks, funds, gold, portfolio). Economy figures and exchange rates are neutral grey with their sign, because higher is not better there.

MENU
- Order: News, Markets, Economy, Regulatory, Portfolio; the same on the phone bar. Section items are plain text; the open one is filled with the accent. Addresses do not change.
- Economy's countries stand in one row to the right of the page title: Georgia, United States, Euro area, United Kingdom, Japan, Emerging Markets. A country without a page yet is not shown. Emerging Markets keeps its second row.

TODAY (computer)
- Title: the date; the three cities' times on the right.
- Row 1: main story two thirds, the lari one third, as three rows (name, change in words, small line, rate).
- Row 2: watchlist's movers one third, how the markets compare two thirds.
- Row 3: new from regulators, two columns. The blocks of the second pull request follow in the same card style.

COUNTRY PAGES, one template
- Row 1: four key figures side by side, small line beside the figure, the change in one line of words. Georgia: policy rate, inflation, real GDP growth, unemployment.
- Row 2: the main chart two thirds, exchange rates in one card one third (Georgia: dollar, euro, pound).
- Then the rest of the data in the same cards, then news, then sources. Georgia: the Pension Fund's figures one third and its unit-price chart two thirds, then the news.
- Nothing the pages show today may be lost: every figure, chart, date, "stale" mark, link to the series page and source stays. A figure appears once on a page. No large empty areas.

PHONE: one column in the same order, key figures two by two, no sideways scroll of the page, targets at least 44 px.

HOW
1. Pull request 1: the tokens, the shared card, title and figure components, the font, the menu order. Do this before the three new country pages are built, so that they are born in the new look.
2. Pull request 2: Today and the country template with all its countries. Work on #229 joins this one: stop looking for the cause of its slow line, rebuild it in this layout and measure speed once on the result. "Market mood" still waits.
3. Pull request 3: every other page (News, Markets, Regulatory, Portfolio, company, login), so that no old look is left. Only how the newsletter's pages look may change, nothing of its workflow, guard, reading or stored text.
Update the design tests to the new rules; loosen no accessibility, viewer or data check. Pictures of each changed page, computer and phone, light and dark, in docs/screens. Merge each on green without waiting for me; I look on live. All three by 31 December; what is not finished then waits until I have seen the issue of 3 January. Two builders at most, all other rules stay.

Tell me when pull request 2 is live.

---

## Corrections made while building (the order's own rule: "Text contrast at least 4.5:1; correct a shade slightly if the scan asks for it")

Each line: the owner's value -> the value used, where, and the measured ratio. The list is kept by the pull requests that build the design.

Pull request 1 (the tokens, 2026-12-26): no correction was needed. Every text pair the order creates was measured with the WCAG formula (`web/tests/design-tokens.test.ts` repeats the measurement on every run): ink, ink2, ink3, accent, up and down on page, card and soft fill, the accent's text on the accent, up and down on their own fills, in both themes. The lowest are light ink3 on soft fill, 4.64:1, and light ink3 on page, 4.77:1.

Pull request 2 (Today, 2026-12-26, its review's point C6): the comparison chart's fourth line was the allocation colour #287070, which is 2.93:1 on the dark card #1B1D20, under the 3:1 a chart line needs. The allocation colour itself is not changed ("Allocation colours stay"): the chart has a token of its own, `--line-d`, #287070 in light (5.77:1 on the white card) and the lighter #2F8080 in dark (3.64:1 on the dark card). `web/tests/design-tokens.test.ts` repeats the measurement for the chart's four lines on every run.

## Shades the order does not name, derived from its colours

The order names no hover or pressed shade of the light accent and no transparent tint of it; the old ones were made from the old accent #3B5C87. They are remade from the order's accent #2B5A9E in the same way, so that a pressed button and a selected chip are not left in the old blue:

- light accent, hover: #244D88 (white text on it 8.43:1); pressed: #1E4072 (10.34:1)
- light accent as a tint: rgba(43, 90, 158, 0.08) (a chart's band), rgba(43, 90, 158, 0.10) (a selected chip), rgba(43, 90, 158, 0.40) (its border), rgba(43, 90, 158, 0.20) (the focus halo)

Everything else the order does not name keeps the value of design/DESIGN.md: the controls' fills and borders, the dark link colour, the dark zebra row, the raised segment of a tab row, and the allocation colours with their "Other" grey ("Allocation colours stay").
