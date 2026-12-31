> 2026-12-26 — from 2026-12-26 the owner's order in [OWNER-ORDER-2026-12-26.md](OWNER-ORDER-2026-12-26.md) replaces the rules below where they differ; this file is rewritten with task D-182.

> 2026-12-28 — the owner's order of that day (D-742) for the country pages of Economy, and for no other page: a photo band
> behind the title (200 px high, 120 px on a phone), under a veil of `bg` that keeps the title at 4.5:1 or better on its
> worst pixel; a flag beside the country's name (20 px high in the title, 14 px in a tab, 1 px edge of `ink` at 24 %);
> the countries' row under the band, no longer at the title's right. Never a photo or a flag behind other text, figures,
> tables or charts. In code: `country-band` and `flag-mark` in `web/app/globals.css`.

# Warm Desk: design spec for NR Intelligence OS

> **From 2026-12-26 the owner's order of that day replaces this file's rules where they differ:**
> [OWNER-ORDER-2026-12-26.md](OWNER-ORDER-2026-12-26.md) ("New design for the whole site", word for word; the owner:
> "This message is my approval; it replaces the rules of design/DESIGN.md …"). This file is not rewritten yet: below it
> still reads as it did on 2026-12-25. Until it is rewritten, read every rule below together with the table here, and
> where the two disagree the order wins. A rule the order does not speak of stays as written.
>
> **What the order replaces here**
>
> | Section of this file | Replaced by the order | Stays |
> |---|---|---|
> | Intro; §1 Principles | The intro's "off-white newspaper-style light theme" and "they differ in surfaces, type treatment and accent": both themes now have one typeface and one card look ("LOOK, both themes, same layout"). | The five principles (data first, calm colour, colour follows meaning, same layout in both themes, visible states). The order adds to "calm colour" the rule on the colour of a change, below. |
> | §2 Colour tokens — Dark, Light | Both tables: the order's two sets (page, card, line, soft fill, ink, ink2, ink3, accent with its text colour, up and down each on its own soft ground, three chart lines). Light `rule-strong` (the 3px section rule) goes: "No thick black section lines anywhere." | "Text contrast at least 4.5:1; correct a shade slightly if the scan asks for it." Tokens the order does not name (`hover`, `zebra`, `bar`, `link`, `bar-fill`, `band`, `down-text`) are not given new values by the order. |
> | §2 Allocation | Nothing. | All of it: "Allocation colours stay." |
> | §2 Control colours | The primary fill and its text follow the new accent (light `#2B5A9E` with white text; dark `#E0AC79` with `#141414` text, as before). The selected-tab tint and the focus halo are written here as tints of the old light accent `#3B5C87`; the order gives them no value of their own. | The order names no other control colour (control fill and border, hover, pressed, disabled). |
> | §3 Typography — fonts | Newsreader: "goes out of the site and is no longer loaded"; the font link and the rows "Headings, masthead, KPI values (light) — Newsreader" go. "One typeface: Schibsted Grotesk for everything." | "Red Hat Mono stays for numbers inside dark tables only" (the decision of 2026-12-15). The list of fonts not to use. |
> | §3 Figures | Nothing. | Tabular figures only in tables; the minus sign U+2212; the space before a bracket. |
> | §3 Type scale | Page title 44/600 → 28/700; section title 24/600 with its 3px top rule → card title 16/600, no rule; KPI value 34/600 → big figure 30/600; meta 11–12 → 12; "Headline of Today's main story 34/700"; the page subtitle goes ("No long description under a page title"). The masthead's Newsreader goes with the typeface rule. | Body and table cell 14. The order gives no size for the masthead, the KPI label, the table header or the buttons. |
> | §4 Spacing, radius, borders | Page: max-width 1240 (light) and 1440 (dark), side padding 48 and 20 → "Page width 1200, side padding 40, 16 on a phone", both themes. Gaps 28/40 (light) and 14 (dark) → "Gap between cards 16 px". Panel padding 10px 12px and the panel and KPI-tile radius 10 → card "radius 14, padding 20-22 px". "3px only for light section top rules" goes. | Base unit; table cell padding; the radius of buttons, inputs, tabs, pills, logo tile and the other controls; 1px borders; no shadow on a card (the order: "no shadow"). The order does not speak of the two shadows this section allows on light buttons and the selected tab segment. |
> | §5 Navigation | Main nav order "Markets / Economy / News / Regulatory / Portfolio" → "News, Markets, Economy, Regulatory, Portfolio; the same on the phone bar". "Separate buttons … control fill and a 1px border" → "Section items are plain text; the open one is filled with the accent." Economy's countries: "one row to the right of the page title: Georgia, United States, Euro area, United Kingdom, Japan, Emerging Markets. A country without a page yet is not shown." | "Emerging Markets keeps its second row" (the Country row). No item "Today", the logo opens the home page. The phone bar itself, 44 px targets, the page never scrolls sideways, `aria-current`. Filters. The order does not speak of the other sections' tab rows. |
> | §5 Tables | "Changes … coloured up/down-text": only for "prices of things one can own (stocks, funds, gold, portfolio)"; "Economy figures and exchange rates are neutral grey with their sign". Light "strong 1px underline under header" uses the old `rule-strong`, which goes with the thick lines; the order names one line colour. | Alignment, tabular figures, mono numbers in dark tables, hover, focus, the arrow with the signed value. |
> | §5 KPI tiles | Light "no box, 1px `rule-strong` top line … Newsreader value" and dark "radius 10": a figure stands in a card as every block does (card fill, 1 px line on all four sides, radius 14), big figure 30/600 in Schibsted Grotesk, in both themes. | Label, value, change line; normal (not tabular) figures. |
> | §5 "Today only for now" (2026-12-25; SPEC-0023 REQ-2315) | Rule 1's sizes (30 px phone, 36 px computer) → "Headline of Today's main story 34/700". Rule 2 (flat cards in light too) is now the rule for every block on every page, with radius 14. Rule 3 (body 15 px on Today) → "body 14". The words "for Today and for no other page" end: the order is for the whole site. | Tables at 14 px. |
> | §5 Sparkline, §5 Yield curve | The order names three chart line colours for each theme (light `#2B5A9E`, `#C08A3E`, `#8A93A3`; dark `#8FB4DC`, `#E0AC79`, `#8A93A3`) and does not say which line of which chart takes which: that mapping is a reading, to be written here when this file is rewritten. The sparkline's end dot "coloured up or down" falls under the rule on the colour of a change: up or down only on a price of a thing one can own. | The drawing rules (widths, one y-axis, labels, no red/green line). |
> | §5 Buttons, Inputs, Thinking, Search box, Benchmark mix, Logo tile, 52-week range, Allocation | Only what follows from the tokens above (the accent, the line colour). | Everything else: the order does not speak of them. |
> | §6 Do / don't | "Use the three fonts above" → one typeface, and the mono for numbers in dark tables. | The rest; "panels are flat with 1px borders" and "no drop shadows on cards" are the order's card rule too. |
> | §7 Tokens as CSS variables; Tailwind | The values of the replaced tokens; `--font-serif` and `--rule-strong` go; `--radius-panel` 10 → 14. | The `--cat-*` allocation values. The code's token file is the builder's (pull request 1 of the order); this section is rewritten with the file. |
> | §8 Done checklist | "no font outside the three above" → the one typeface and the mono in dark tables. | Every other line. |

Version 1.0, Dec 11 2026. Design canvas: https://claude.ai/artifact/PDJhU6NJbjwAkeKSGXZCAf (page "K · Warm Desk").

Warm Desk keeps the app's existing layout and data. It changes only the look: a charcoal terminal-style **dark** theme and an off-white newspaper-style **light** theme. The two themes share the same layout, tokens and component rules; they differ in surfaces, type treatment and accent.

This file is the source of truth. If the canvas and this file disagree, follow this file.

---

## 1. Principles

1. Data first. Numbers, tickers and changes carry the page; decoration stays quiet.
2. Calm colour. Neutral grey surfaces, one accent per theme, muted up/down colours. No purple, pink or neon.
3. Colour follows meaning, never rank. A ticker keeps its allocation colour when weights change.
4. Same layout in both themes. Themes are chosen, not auto-inverted.
5. Every clickable thing looks clickable, and every state (hover, pressed, focus, disabled) is visible.

---

## 2. Colour tokens

### Dark (terminal)

| Token | Hex | Use |
|---|---|---|
| `bg` | `#131313` | Page background |
| `panel` | `#1A1A1A` | Panels, table rows |
| `bar` | `#242424` | Panel headers, status bar, segmented control track |
| `zebra` | `#161616` | Alternate table rows |
| `hover` | `#222222` | Row hover |
| `rule` | `#313131` | Dividers, panel borders |
| `ink` | `#E6E6E6` | Main text |
| `ink2` | `#ABABAB` | Secondary text |
| `ink3` | `#878787` | Meta text, axis labels, Other |
| `accent` (amb) | `#E0AC79` | Primary buttons, titles, active tab, focus ring |
| `link` | `#ABC0D7` | Tickers, links |
| `line-2` | `#7FA3C2` | Second chart line (e.g. curve 1M ago) |
| `bar-fill` | `#6F8FBE` | Single-series bars |
| `up` | `#5FAD7E` | Gains (marks and text) |
| `down` | `#B95A4F` | Losses (marks) |
| `down-text` | `#D28378` | Losses (text) |

### Light (newspaper)

| Token | Hex | Use |
|---|---|---|
| `bg` | `#F6F6F4` | Page background |
| `panel` | `#FBFBFA` | Cards, inputs on bg |
| `hover` | `#EEEEEB` | Row hover |
| `rule` | `#DCDCD8` | Dividers |
| `rule-strong` | `#1F1F22` | Section top rules (3px), table header underline |
| `ink` | `#1F1F22` | Main text |
| `ink2` | `#55555A` | Secondary text |
| `ink3` | `#737378` | Meta text, axis labels, Other |
| `accent` | `#3B5C87` | Primary buttons, active tab, links on hover, focus ring |
| `band` | `rgba(59,92,135,0.08)` | Yield-curve change band |
| `up` | `#1B683E` | Gains |
| `down` | `#CB6854` | Losses (marks) |
| `down-text` | `#9C4438` | Losses (text) |

### Allocation (categorical, fixed order, never cycled)

| Slot | Dark | Light | Name |
|---|---|---|---|
| 1 | `#5F8BB1` | `#426D91` | grey-blue |
| 2 | `#AB9B61` | `#C1B176` | soft gold |
| 3 | `#516389` | `#415277` | slate |
| 4 | `#85A67D` | `#8EB086` | sage |
| 5 | `#287070` | `#287070` | teal |
| Other | `ink3` | `ink3` | grey |

Rules: at most 5 coloured slices plus Other. A 6th position folds into Other. Every slice is labelled with ticker and %, so colour is never the only cue. These colours are muted on purpose; they pass colour-blind separation and lightness checks but fall below a saturation floor, which is why labels are required.

### Control colours

| | Dark | Light |
|---|---|---|
| Control fill | `#262626` | `#FFFFFF` |
| Control border (3:1 contrast) | `#686868` | `#8F8F8A` |
| Hover fill / border | `#303030` / `#808080` | `#F1F1EE` / `#6F6F6A` |
| Pressed fill | `#1E1E1E` | `#E6E6E2` |
| Primary fill / hover / pressed | `#E0AC79` / `#EAC096` / `#CC9764` | `#3B5C87` / `#32507A` / `#2A4466` |
| Primary text | `#141414` | `#FFFFFF` |
| Disabled fill / border / text | `#1F1F1F` / `#333333` / `#6A6A6A` | `#F1F1EE` / `#D6D6D2` / `#A3A3A0` |
| Selected tab tint / border | `rgba(224,172,121,0.14)` / `0.50` | `rgba(59,92,135,0.10)` / `0.40` |
| Input focus halo | `rgba(224,172,121,0.30)` | `rgba(59,92,135,0.20)` |

---

## 3. Typography

All three are free, open licence, on Google Fonts:

```html
<link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700&family=Newsreader:opsz,wght@6..72,400;6..72,600;6..72,700&family=Red+Hat+Mono:wght@400;500;700&display=swap" rel="stylesheet">
```

| Role | Font | Notes |
|---|---|---|
| Text, tables, figures, UI (light) | **Schibsted Grotesk** | `font-variant-numeric: tabular-nums` only in tables (see "Figures" below) |
| Headings, masthead, KPI values (light) | **Newsreader** | Serif |
| Text, headings, large figures, UI (dark) | **Schibsted Grotesk** | The light theme's sizes; sentence case, no added letter-spacing |
| Numbers inside tables (dark) | **Red Hat Mono** | Nothing else in the product uses the mono font |

Do not use Inter, Geist, IBM Plex, Space Grotesk, JetBrains Mono, DM Sans or Roboto.

> **Owner's decision, 2026-12-15** (after looking at the live site; it replaces the earlier "everything in dark is Red
> Hat Mono, headings in capitals" and overrides SPEC-0016 where they differ): the dark theme is set in Schibsted Grotesk
> at the light theme's text sizes, with no capitals on headings, labels or buttons and no added letter-spacing; Red Hat
> Mono stays only for numbers inside tables. The amber accent and the dark surfaces stay. The light theme's fonts did
> not change. In code: `web/app/globals.css` (the dark tokens and the dark-scoped rules under `.keep-case`), checked
> by `web/e2e/typography.spec.ts`.

### Figures (both themes; owner's decision, 2026-12-15)

- **Tabular figures only in tables.** A figure on a card, a tile or a pill uses the font's normal (proportional) figures.
- **One minus sign: U+2212 "−"**, never the hyphen "-" before a number shown to the user. Every formatter goes through
  `trueMinus` / `MINUS` in `web/lib/format.ts`.
- **A clear space before a bracket:** `−$7.86 (−1.11%)` (`withBracket` in `web/lib/format.ts`, `signedMoneyPct` in
  `web/lib/money-format.ts`).

### Type scale

| Element | Light | Dark |
|---|---|---|
| Masthead "Market Intel" | Newsreader 38/700, -0.02em | Schibsted, the light size, sentence case |
| Page title (h1) | Newsreader 44/600, -0.015em | Schibsted 44/600, amber |
| Page subtitle | Newsreader 19/400, ink2 | Schibsted 19/400, ink2 |
| Section title (h2) | Newsreader 24/600, 3px `rule-strong` top rule, 8px above | Schibsted 24/600, amber, no top rule |
| KPI value | Newsreader 34/600 | Schibsted 34/600 |
| KPI label | Schibsted 12/600, ink2 | Schibsted 12/600, ink3 |
| Body / table cell | Schibsted 14 | Schibsted 14; a number cell in Red Hat Mono 14 |
| Table header | 11/600 caps, 0.06em, ink2 | 11/500, ink3, sentence case |
| Meta, source lines, axis | 11–12, ink3 | 11–12, ink3 |
| Buttons | Schibsted 13/600 | Schibsted 13/600, sentence case |

---

## 4. Spacing, radius, borders

- Base unit 4px. Common steps: 4, 6, 8, 10, 12, 14, 16, 20, 28, 32, 40, 48.
- **Light page**: max-width 1240px, side padding 48px, vertical gap between blocks 28px, gap between side-by-side sections 40px.
- **Dark page**: max-width 1440px, side padding 20px, gap 14px, panel inner padding 10px 12px.
- **Table cells**: light 9–10px 10px (first/last column flush); dark 6px 10px.
- **Radius**: buttons and inputs 9px; main nav buttons 8px; section tabs' track 10px, its segments 7px; a chart's period picker track 11px, segments 8px; filter pills 999px; icon button 8px; search box 10px; dark panels and KPI tiles 10px; status bar 8px; logo tile 6px; allocation bar ends 4px; legend swatches 2px.
- **Borders**: 1px everywhere; 3px only for light section top rules.
- **Shadows**: light buttons, `0 1px 2px rgba(0,0,0,0.06)`, and the selected segment of a section's tabs in light, `0 1px 2px rgba(0,0,0,0.14)`. No other shadows, no glows.

---

## 5. Components

### Buttons
- Height 40 (light) / 36 (dark); small 34 / 30. Padding 0 16px (small 0 12px). Radius 9px.
- **Primary** (Add, Add lot): accent fill. One per area.
- **Secondary** (New, Rename, theme toggle): control fill + 3:1 border.
- **Delete**: no fill, no border, `down-text` colour; hover shows a faint red tint.
- **Remove ×** in lists: 32×32 icon button, radius 8, ink2; hover turns red-tinted. Needs `aria-label="Remove TICKER"`.
- States: hover changes fill and border; pressed darkens and moves down 1px; keyboard focus = 2px gap + 2px accent ring (`box-shadow: 0 0 0 2px <bg>, 0 0 0 4px <accent>`); disabled greys out with `cursor: not-allowed`.

### Inputs and selects
- Same height and radius as buttons, padding 0 12px, control fill, 3:1 border.
- Focus: border turns accent + 3px soft halo. Label above, 12/600 in both themes (no capitals), 6px gap.

### Navigation
Owner's decision, 2026-12-15: navigation is visible buttons, not underlined text.
- **Main nav** (five sections, in this order: Markets / Economy / News / Regulatory / Portfolio; SPEC-0018, 2026-12-23): separate buttons, 38px high, radius 8, weight 500, in the header from 640px up. The open section is filled with the accent (`on-accent` text); the others have the control fill and a 1px `ctl-border` border. There is no item "Today": the logo opens the home page. A reader sees only the sections that have a tab for them.
- **Phone bar** (below 640px): the same sections are a bar fixed at the bottom of the screen instead of in the header — a 56px row with a 1px top line on the page background, buttons of equal widths, 44px high, radius 8, 12px text, weight 500, no name shortened; the open one is filled with the accent as in the header. The bar sits above the phone's own area (`--safe-bottom`), and the page keeps that much room free after its last line. Not printed.
- **Section tabs** (each section's row of pages, the Analytics tabs): a section with one tab shows no row. One joined segmented control. Track = `--seg-track` (`#EAEAE6` light, `#242424` dark), 4px padding, radius 10. Segments are 36px high, radius 7, ink2 text. The selected segment is raised — `--seg-on`: `#FFFFFF` with the shadow `0 1px 2px rgba(0,0,0,0.14)` in light, `#3A3A3A` and no shadow in dark — in ink, weight 600.
- **Country row** (SPEC-0018 REQ-1803, 2026-12-25): a tab that is several countries (Economy → Emerging Markets) has a second row under the section tabs, in the same segmented look, with the reader's countries in the list's order; the tab above stays marked. A reader with one country gets no second row.
- **Filters** (News categories, Radar themes): smaller pills, so they do not read as page navigation — height 32, radius 999, text 13px. News: selected = accent fill. Radar: selected = accent tint fill + tinted border.
- **Phone**: every navigation target is at least 44px high; a row wider than the screen scrolls sideways inside itself (a fade and an arrow on the side that has more), the page never does.
- Use `aria-current="page"` on the active item.

### Thinking (the header's mark; owner's decision, 2026-12-15)
- The Signal mark in the header runs the brand's thinking animation (design/brand/README.md) whenever the page is loading: a browser refresh, a move between pages, tabs or filters, the automatic refresh, a form being saved.
- It starts about 150 ms after the wait began, so a fast answer never makes it flicker, and it always stops when the wait ends — with the data, with an error page, or with a refused action.
- On a refresh it needs no script: a loading skeleton on the page (`[data-skeleton]`) turns it on through CSS.
- With `prefers-reduced-motion: reduce` the amber cell does not travel; the home cell breathes. While the script knows of a wait the mark's label is "Thinking" and a hidden status says "Loading…"; each skeleton has its own "Loading …" status.
- The section mark beside a page's title never animates. Skeletons and a pending button's own mark are unchanged.

### Search / command box (dark)
Radius 10, control fill and border, `>` prompt in amber, "ENTER" hint in ink3. Focus-within shows accent border + halo.

### Tables
- Numbers right-aligned, tabular figures (tables are the only place with tabular figures); in dark the numbers are in Red Hat Mono. Text left-aligned.
- Row hover = `hover`. Clickable rows get `cursor: pointer` and a visible keyboard focus outline.
- Dark: zebra rows, header on `panel`. Light: no zebra, strong 1px underline under header.
- Changes show an arrow (▲/▼ at 0.75em) plus signed value, coloured up/down-text. Zero is ink2.

### KPI tiles
Light: no box, 1px `rule-strong` top line, label then Newsreader value then change line. Dark: 1px `rule` box, radius 10, label (sentence case) then Schibsted value then change. The value uses normal figures, not tabular ones.

### Benchmark mix (Analytics Overview; owner's decision, 2026-12-15)
One stacked bar labelled "Benchmark mix". A segment's colour comes from its place in the bar, a distinct colour for each of the first five; anything after the fifth is one grey "Other" segment whose legend names its ETFs. The Risk block below it does not repeat a figure of the top row (Sharpe, Volatility, Max drawdown, VaR 95%): their details — risk-free rate, drawdown dates, VaR in dollars — sit in the top tiles.

### Today only for now (owner's decision, 2026-12-25; SPEC-0023 REQ-2315)

Three rules that hold for the home page Today and for no other page until the owner extends them:

1. One main element per page, clearly larger than the rest: the main story's headline (30 px on a phone, 36 px on a
   computer), below the page's title and at least 1.2 times the largest text of any other block.
2. Key figures stand in flat cards in the light theme too: the panel colour, a 1 px rule on all four sides, no shadow.
3. Body text is 15 px; tables stay at 14 px.

### Logo tile
- Same tile for every company: 24–30px square, radius 6, 1px `rule` border, neutral fill (`#222222` dark, `#EEEEEB` light).
- A loaded logo stands on a white tile (`--logo-light`), in dark the same; a white or very light mark on a transparent ground gets the dark tile (`--logo-dark`, `#222529`), decided by the picture's own pixels (`web/lib/logo-look.ts`), never by a list. Its empty edge is cut: a square mark covers 74% of the tile's side, a wide one up to 88%; a picture with its own coloured ground fills the tile. No filter in dark (owner, 2026-12-31, D-764).
- Fallback: two letters, 600 weight, ink2, on the neutral fill. They fade out when a logo is shown; an almost empty picture counts as failed.
- Placed left of ticker + company name, 10–12px gap. Tables: 24px; watchlists: 30px; phone list: 30px; dark Overview: 20px.

### Sparkline (1Y)
Line 1.5px in ink2 (not red/green). End dot r=3 coloured up or down by the year's direction, with a 1.5px ring in the surface colour.

### 52-week range
2px track in `rule`; 10px dot in accent at the current price, ringed with the surface colour; low and high labels above, 11px ink3.

### Yield curve
- Latest: 2px line in `ink`. 1M ago: `line-2` (dark) / accent (light). 1Y ago: ink3, dashed.
- Light theme shades the gap between 1Y-ago and latest with `band`.
- Direct end labels when lines sit well apart, otherwise a legend. One y-axis only. Gridlines in `rule`, labels 11px ink3.

### Allocation
One stacked bar, 24px tall, 2px gaps between slices, 4px rounded ends. Below it a labelled list: swatch, ticker, proportional bar, %. "Other" lists its tickers in a sentence underneath.

---

## 6. Do / don't (avoid the "AI-made" look)

Do
- Use the three fonts above, with tabular figures in every number column of a table (and only there).
- Keep surfaces neutral grey; let the one accent mark what is clickable or selected.
- Label chart series directly where possible; keep gridlines faint.
- Write plain labels: "Add lot", "Rename", "Past year".

Don't
- No purple/indigo/violet gradients, glassmorphism, glows, neon, or drop shadows on cards.
- No Inter/Geist/Plex/JetBrains Mono.
- No emoji in UI, no sparkle icons, no "AI-powered" badges.
- No rounded-everything cards with big shadows; panels are flat with 1px borders.
- No red/green sparklines (direction is the end dot only), no rainbow charts, no dual y-axes.
- No colour cycling: a ticker's colour never changes when the list re-sorts.

---

## 7. Tokens as CSS variables

```css
:root, [data-theme="light"] {
  --bg:#F6F6F4; --panel:#FBFBFA; --hover:#EEEEEB; --rule:#DCDCD8; --rule-strong:#1F1F22;
  --ink:#1F1F22; --ink-2:#55555A; --ink-3:#737378;
  --accent:#3B5C87; --accent-hover:#32507A; --accent-press:#2A4466; --on-accent:#FFFFFF;
  --line-2:#3B5C87; --bar-fill:#3B5C87; --band:rgba(59,92,135,0.08);
  --up:#1B683E; --down:#CB6854; --down-text:#9C4438;
  --ctl:#FFFFFF; --ctl-border:#8F8F8A; --ctl-hover:#F1F1EE; --ctl-border-hover:#6F6F6A; --ctl-press:#E6E6E2;
  --ctl-disabled:#F1F1EE; --ctl-border-disabled:#D6D6D2; --ink-disabled:#A3A3A0;
  --tint:rgba(59,92,135,0.10); --tint-border:rgba(59,92,135,0.40); --halo:rgba(59,92,135,0.20);
  --seg-track:#EAEAE6; --seg-on:#FFFFFF; --seg-shadow:0 1px 2px rgba(0,0,0,0.14); --logo-tile:#EEEEEB;
  --cat-1:#426D91; --cat-2:#C1B176; --cat-3:#415277; --cat-4:#8EB086; --cat-5:#287070; --cat-other:#737378;
  --font-sans:'Schibsted Grotesk','Helvetica Neue',Arial,sans-serif;
  --font-serif:'Newsreader',Georgia,serif;
  --font-mono:'Red Hat Mono',ui-monospace,monospace;
  --radius-ctl:9px; --radius-panel:10px; --radius-tile:6px; --radius-pill:999px;
  --ctl-h:40px; --ctl-h-sm:34px;
}
[data-theme="dark"] {
  --bg:#131313; --panel:#1A1A1A; --bar:#242424; --zebra:#161616; --hover:#222222; --rule:#313131; --rule-strong:#313131;
  --ink:#E6E6E6; --ink-2:#ABABAB; --ink-3:#878787;
  --accent:#E0AC79; --accent-hover:#EAC096; --accent-press:#CC9764; --on-accent:#141414;
  --link:#ABC0D7; --line-2:#7FA3C2; --bar-fill:#6F8FBE;
  --up:#5FAD7E; --down:#B95A4F; --down-text:#D28378;
  --ctl:#262626; --ctl-border:#686868; --ctl-hover:#303030; --ctl-border-hover:#808080; --ctl-press:#1E1E1E;
  --ctl-disabled:#1F1F1F; --ctl-border-disabled:#333333; --ink-disabled:#6A6A6A;
  --tint:rgba(224,172,121,0.14); --tint-border:rgba(224,172,121,0.50); --halo:rgba(224,172,121,0.30);
  --seg-track:#242424; --seg-on:#3A3A3A; --seg-shadow:none; --logo-tile:#222222;
  --cat-1:#5F8BB1; --cat-2:#AB9B61; --cat-3:#516389; --cat-4:#85A67D; --cat-5:#287070; --cat-other:#878787;
  --ctl-h:36px; --ctl-h-sm:30px;
}
table { font-variant-numeric: tabular-nums; } /* tables only (owner's decision, 2026-12-15) */
```

### Tailwind (v3 `theme.extend`, or map the same names in v4 `@theme`)

```js
colors: {
  bg: 'var(--bg)', panel: 'var(--panel)', hover: 'var(--hover)', rule: 'var(--rule)',
  ink: { DEFAULT: 'var(--ink)', 2: 'var(--ink-2)', 3: 'var(--ink-3)' },
  accent: { DEFAULT: 'var(--accent)', hover: 'var(--accent-hover)', press: 'var(--accent-press)', on: 'var(--on-accent)' },
  up: 'var(--up)', down: { DEFAULT: 'var(--down)', text: 'var(--down-text)' },
  ctl: { DEFAULT: 'var(--ctl)', border: 'var(--ctl-border)', hover: 'var(--ctl-hover)', press: 'var(--ctl-press)' },
  cat: { 1: 'var(--cat-1)', 2: 'var(--cat-2)', 3: 'var(--cat-3)', 4: 'var(--cat-4)', 5: 'var(--cat-5)', other: 'var(--cat-other)' },
},
fontFamily: { sans: ['var(--font-sans)'], serif: ['var(--font-serif)'], mono: ['var(--font-mono)'] },
borderRadius: { ctl: 'var(--radius-ctl)', panel: 'var(--radius-panel)', tile: 'var(--radius-tile)' },
```

---

## 8. Done checklist for each page

- Both themes checked side by side.
- Numbers in tables use tabular figures and are right-aligned; figures on cards, tiles and pills use normal figures.
- A negative number shows the minus sign "−" (U+2212), never a hyphen; a bracket has a space before it.
- Dark theme: no capitals on headings, labels or buttons, and the mono font only on numbers inside tables.
- Every button, input, tab and row shows hover, pressed and keyboard-focus states.
- No colour outside this file; no font outside the three above.
- Data, calculations and API calls unchanged.
