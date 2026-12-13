# Warm Desk: design spec for NR Intelligence OS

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
| Text, tables, figures, UI (light) | **Schibsted Grotesk** | Always set `font-variant-numeric: tabular-nums` on numbers and tables |
| Headings, masthead, KPI values (light) | **Newsreader** | Serif, figures are tabular by default |
| Everything in dark theme | **Red Hat Mono** | Monospace terminal look; headings in UPPERCASE, letter-spacing 0.04–0.06em |

Do not use Inter, Geist, IBM Plex, Space Grotesk, JetBrains Mono, DM Sans or Roboto.

### Type scale

| Element | Light | Dark |
|---|---|---|
| Masthead "Market Intel" | Newsreader 38/700, -0.02em | Red Hat Mono 14/700, amber, caps |
| Page title (h1) | Newsreader 44/600, -0.015em | Mono 18/700, amber, caps |
| Page subtitle | Newsreader 19/400, ink2 | Mono 12, ink2 |
| Section title (h2) | Newsreader 24/600, 3px `rule-strong` top rule, 8px above | Mono 12/700, amber, caps, in a `bar` header strip |
| KPI value | Newsreader 34/600 | Mono 22/700 |
| KPI label | Schibsted 12/600, ink2 | Mono 11, ink3, caps |
| Body / table cell | Schibsted 14 | Mono 12 |
| Table header | 11/600 caps, 0.06em, ink2 | 11/500 caps, 0.04em, ink3 |
| Meta, source lines, axis | 11–12, ink3 | 11, ink3 |
| Buttons | Schibsted 13/600 | Mono 12/600 caps, 0.04em |

---

## 4. Spacing, radius, borders

- Base unit 4px. Common steps: 4, 6, 8, 10, 12, 14, 16, 20, 28, 32, 40, 48.
- **Light page**: max-width 1240px, side padding 48px, vertical gap between blocks 28px, gap between side-by-side sections 40px.
- **Dark page**: max-width 1440px, side padding 20px, gap 14px, panel inner padding 10px 12px.
- **Table cells**: light 9–10px 10px (first/last column flush); dark 6px 10px.
- **Radius**: buttons and inputs 9px; segmented track 11px, segments 8px; tab pills 999px; icon button 8px; search box 10px; dark panels and KPI tiles 10px; status bar 8px; logo tile 6px; allocation bar ends 4px; legend swatches 2px.
- **Borders**: 1px everywhere; 3px only for light section top rules.
- **Shadows**: light buttons only, `0 1px 2px rgba(0,0,0,0.06)`. No other shadows, no glows.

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
- Focus: border turns accent + 3px soft halo. Label above, 12/600 (dark 11 caps), 6px gap.

### Navigation
- **Main nav** (Markets / Portfolio): segmented control. Track = `bar` (dark) or `#EAEAE6` (light), 3px padding, radius 11. Active segment filled with accent. Dark segments show F1/F2 hints.
- **Section tabs** (Overview, US Economy, Georgia, News, Radar, Digest; Portfolio, Watchlist): pills, height 32, radius 999. Selected = accent tint fill + tinted border. Dark pills show 1–6 number hints in amber.
- **Topic filters** (News): same pills.
- **Phone**: section pills scroll sideways; bottom bar items show a pill highlight on the active item.
- Use `aria-current="page"` on the active item.

### Search / command box (dark)
Radius 10, control fill and border, `>` prompt in amber, "ENTER" hint in ink3. Focus-within shows accent border + halo.

### Tables
- Numbers right-aligned, tabular figures. Text left-aligned.
- Row hover = `hover`. Clickable rows get `cursor: pointer` and a visible keyboard focus outline.
- Dark: zebra rows, header on `panel`. Light: no zebra, strong 1px underline under header.
- Changes show an arrow (▲/▼ at 0.75em) plus signed value, coloured up/down-text. Zero is ink2.

### KPI tiles
Light: no box, 1px `rule-strong` top line, label then Newsreader value then change line. Dark: 1px `rule` box, radius 10, label caps then value then change.

### Logo tile
- Same tile for every company: 24–30px square, radius 6, 1px `rule` border, neutral fill (`#222222` dark, `#EEEEEB` light).
- Real logo as `<img>` at 70% of the tile, `object-fit: contain`. In dark, `filter: saturate(0.8) brightness(0.95)`.
- Fallback: first two letters of the ticker, 600 weight, ink2.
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
- Use the three fonts above, with tabular figures in every number column.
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
  --seg-track:#EAEAE6; --logo-tile:#EEEEEB;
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
  --seg-track:#242424; --logo-tile:#222222;
  --cat-1:#5F8BB1; --cat-2:#AB9B61; --cat-3:#516389; --cat-4:#85A67D; --cat-5:#287070; --cat-other:#878787;
  --ctl-h:36px; --ctl-h-sm:30px;
}
.num, table { font-variant-numeric: tabular-nums; }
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
- All numbers use tabular figures and are right-aligned.
- Every button, input, tab and row shows hover, pressed and keyboard-focus states.
- No colour outside this file; no font outside the three above.
- Data, calculations and API calls unchanged.
