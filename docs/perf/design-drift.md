# Design drift — live code against design/DESIGN.md (2026-12-16)

50 differences are listed below (50 table rows; several rows cover more than one place, about 150 lines of code in all). 3 are large, 16 medium, 31 small.
The largest: the page width and side padding, the Allocation donut where DESIGN.md asks for one stacked bar, and the stored digest text that still reaches the page with a hyphen-minus.

Read-only review: nothing was changed, built, run or opened in a browser. Paths are relative to `web/`. "Rule" = a rule in `app/globals.css`.
Sizes assume Tailwind's defaults with this project's `--radius: 0.625rem` (`rounded-sm` 6 px, `rounded-md` 8 px, `rounded-lg` 10 px, `rounded-xl` 14 px).

## The five suspects, answered first

| Suspect | Answer | Where |
|---|---|---|
| (a) "% positive months" column not in Red Hat Mono in dark | **Not confirmed in code.** All seven number columns are drawn by one loop with the same classes (`py-1.5 pr-1 text-right`), and the dark mono rule matches every `td.text-right` in a table. The only thing special about that column is its format, `pct(v, 0)` — whole percentages with no decimal point. Needs a browser to settle. | app/portfolio/analytics/HoldingsStats.tsx:71–75, :18; app/globals.css:313 |
| (b) Digest still shows a stored hyphen-minus | **Confirmed**, in two kinds: numbers the page formats itself (rows 37–41) and stored text shown as it is (rows 42–43). Only the digest tiles go through `trueMinus`. | see "Minus sign" |
| (c) Dead `uppercase` / `tracking-*` / `tabular-nums` classes | **Confirmed** (rows 46–49). | see "Dead classes" |
| (d) RegionToggle and chart period pickers | **DESIGN.md does not mention RegionToggle at all.** For a chart's period picker it gives only radii (§4: track 11 px, segments 8 px) — nothing on fill, selected look or height. Code has four different looks (rows 22–23). | see "Navigation and pickers" |
| (e) Watchlist and the other Analytics tabs for hyphen-minus | **Watchlist: clear** (every figure goes through `localMoney`, `signedLocalMoney`, `signedPct`, `money`, `compactMoney`, or writes "−" itself at :208). **Analytics: clear in what was read** — `fmt.ts` (`pct`, `pp`, `num`), Performance, Exposures, HoldingsStats, Correlation, Histogram, KpiStrip, RiskTiles, Shocks (one input default, row 45), plus the single lines found by search in Rebalancer :67, StressTests :8, Decomposition :29/:31. Not read line by line: see "Not checked". | app/portfolio/WatchlistTable.tsx:182–239; app/portfolio/analytics/fmt.ts:6–25 |

## Shared frame, tokens and tables

| # | DESIGN.md says (section) | Code does | File:line | Size |
|---|---|---|---|---|
| 1 | Page max-width 1240 px (light) / 1440 px (dark); side padding 48 / 20 px (§4) | `max-w-6xl` (1152 px) with `px-4 sm:px-6` (16 / 24 px), the same in both themes, for the header and the page | app/layout.tsx:64, :85 | large |
| 2 | No glassmorphism (§6) | The sticky header is see-through with `backdrop-blur` | app/layout.tsx:63 | small |
| 3 | Masthead "Market Intel": Newsreader 38/700, −0.02em (§3 type scale) | `font-serif text-lg font-semibold tracking-tight` — 18 px, weight 600 | app/components/AppNav.tsx:25 | medium |
| 4 | Dark: tickers and links in `link` #ABC0D7 (§2) | `--link` is defined but no `.ts`/`.tsx` file uses it: ticker links take the text colour, other links `text-primary` (amber in dark) | app/globals.css:144 (defined); app/portfolio/WatchlistTable.tsx:190; app/portfolio/portfolios/HoldingsTable.tsx:114; app/components/DigestCard.tsx:69 | medium |
| 5 | Light `ink3` and "Other" grey #737378 (§2, §7) | #6E6E73, on purpose (the comment at :8–9 gives the contrast reason); DESIGN.md was not updated to match | app/globals.css:33, :67 | small |
| 6 | Table header: light 11/600 capitals, 0.06em, ink2; dark 11/500, ink3 (§3) | `text-xs text-muted-foreground` + `font-medium` — 12 px, weight 500, ink2, no capitals, in both themes | app/portfolio/WatchlistTable.tsx:148; app/portfolio/portfolios/HoldingsTable.tsx:89, :35; app/portfolio/analytics/HoldingsStats.tsx:59; app/portfolio/analytics/Performance.tsx:35, :11; app/portfolio/analytics/Exposures.tsx:58 | medium |
| 7 | Row hover = `hover` (§5 Tables) | Rows carry no hover class and globals.css has no row-hover rule | app/portfolio/WatchlistTable.tsx:185; app/portfolio/portfolios/HoldingsTable.tsx:108; app/portfolio/analytics/HoldingsStats.tsx:67 | medium |
| 8 | Table cells: light 9–10 px × 10 px, dark 6 px × 10 px (§4) | `px-3 py-3` (12 px each way) in both themes | app/portfolio/WatchlistTable.tsx:199; app/portfolio/portfolios/HoldingsTable.tsx:36 | small |
| 9 | Numbers in tables right-aligned; in dark in Red Hat Mono (§5 Tables) | The mono rule catches only right-aligned or marked cells; these number cells are centred or left, so in dark they stay in Schibsted | app/portfolio/analytics/Correlation.tsx:36; app/portfolio/analytics/Performance.tsx:259, :264; app/components/DigestTrends.tsx:105, :118–120; rule at app/globals.css:313 | small |
| 10 | Mono only for numbers (§3) | The rule sets the whole cell in mono, so words and dates inside a number cell are mono too ("index", "cost …", "in USD", the price date) | app/globals.css:313; app/portfolio/WatchlistTable.tsx:202, :215; app/portfolio/portfolios/HoldingsTable.tsx:159, :162 | small |
| 11 | Only two shadows: light buttons and the selected section tab (§4) | Five other shadows: chart tooltip `shadow-lg`; pill-row arrow `shadow-xs`; digest trend tooltip `shadow-sm`; ticker search list `shadow-lg`; RegionToggle's selected segment `shadow-xs` | components/ui/chart.tsx:71; app/components/PillRow.tsx:98; app/components/DigestTrends.tsx:25; app/portfolio/TickerSearch.tsx:197; app/components/RegionToggle.tsx:20 | small |
| 12 | Radius list (§4) has no 14 px | `rounded-xl` on skeleton blocks and the "not shared" box | app/components/Skeleton.tsx:26, :37; app/components/NotShared.tsx:14 | small |
| 13 | Legend swatches 2 px (§4) | `rounded-sm` (6 px) on 10 px swatches | app/portfolio/analytics/CompositionBar.tsx:24; app/portfolio/analytics/Performance.tsx:200, :201 | small |

## Buttons and inputs

| # | DESIGN.md says (section) | Code does | File:line | Size |
|---|---|---|---|---|
| 14 | Button height 40 (light) / 36 (dark) (§5) | `h-[var(--ctl-h)]` together with `min-h-11` and no `sm:` reset, so the button is 44 px at every width | app/portfolio/ui.tsx:19; app/login/page.tsx:56; app/account/password/page.tsx:58 | medium |
| 15 | Buttons Schibsted 13/600 (§3) | `text-sm` (14 px) | app/portfolio/ui.tsx:19; app/login/page.tsx:56 | small |
| 16 | Disabled: the disabled fill / border / text tokens, `cursor: not-allowed` (§5) | `disabled:pointer-events-none disabled:opacity-50` (login: `opacity-60`) | app/portfolio/ui.tsx:19; app/login/page.tsx:56 | small |
| 17 | Label above an input: 12/600, 6 px gap (§5) | 12/500 with a 4 px gap; login 14/400; lot editor 12/400 | app/portfolio/ui.tsx:27; app/portfolio/analytics/Controls.tsx:29; app/portfolio/analytics/Shocks.tsx:86; app/login/page.tsx:43, :47; app/portfolio/portfolios/HoldingsTable.tsx:186, :190, :194 | small |
| 18 | Remove ×: 32×32 icon button, radius 8, hover red-tinted (§5) | The "ghost" button: control height (min 44), radius 9, grey hover | app/portfolio/WatchlistTable.tsx:259; app/portfolio/ui.tsx:13 | small |
| 19 | Theme toggle is a secondary button, 40 / 36 high (§5) | `size-11` (44 px) at every width | app/components/ThemeToggle.tsx:38 | small |
| 20 | Inputs: same height as buttons (§5) | `h-9` (36 px) in both themes | app/portfolio/analytics/Controls.tsx:85; app/portfolio/analytics/Shocks.tsx:51 | small |
| 21 | Buttons: control fill, 3:1 border, radius 9 (§5); error states are part of every page | "Try again" is `rounded-md border-input bg-card`, weight 500 — not the shared button | app/error.tsx:8 | small |

## Navigation and pickers

| # | DESIGN.md says (section) | Code does | File:line | Size |
|---|---|---|---|---|
| 22 | A joined segmented control: `--seg-track`, radius 10, segments radius 7, selected `--seg-on` with `--seg-shadow` (§5 Navigation). RegionToggle itself is not named in DESIGN.md | RegionToggle kept the old look: bordered `bg-muted` track, `rounded-md` (8 px) segments, selected `bg-card` + `shadow-xs` | app/components/RegionToggle.tsx:11, :19–20 | medium |
| 23 | A chart's period picker: track 11 px, segments 8 px (§4) — nothing more is specified | Four looks: Portfolios matches (11 / 8, `--seg-track`, selected = accent); series page 10 / 9 on `bg-muted`; Analytics window switch 10 / 9 on `bg-muted`; company price chart has no track, 9 px, selected = hover fill; its currency switch 9 / 4 px | app/portfolio/portfolios/PerformanceChart.tsx:22, :26 (matches); app/components/SeriesView.tsx:79, :86; app/portfolio/analytics/Controls.tsx:46, :54; app/company/[symbol]/PriceChart.tsx:70, :82, :93, :100 | medium |
| 24 | `aria-current="page"` on the active item (§5 Navigation) | Radar filters use `aria-current="true"` | app/components/RadarFilters.tsx:45, :102, :164, :178 | small |

## Charts and data marks

| # | DESIGN.md says (section) | Code does | File:line | Size |
|---|---|---|---|---|
| 25 | Allocation: one stacked bar, 24 px tall, 2 px gaps, 4 px ends, then the labelled list (§5) | A donut (SVG circles) beside the list; the list itself matches (2 px swatch, 4 px bars, "Other" sentence) | app/portfolio/portfolios/Allocation.tsx:22–39 | large |
| 26 | Yield curve: latest 2 px in `ink`; 1M ago `line-2` (dark) / accent (light); 1Y ago `ink3` dashed; light shades the gap with `band` (§5) | Latest `--chart-1` (grey-blue), 1M ago `--chart-2` (soft gold), 1Y ago `--muted-foreground` (ink2) dashed; no band. `--line-2` and `--band` are not used by any `.ts`/`.tsx` file | app/markets/page.tsx:182, :184, :187 | medium |
| 27 | Single-series bars in `bar-fill` (§2) | `--chart-1`; `--bar-fill` is not used by any `.ts`/`.tsx` file | app/company/[symbol]/FinancialBars.tsx:15; app/portfolio/analytics/Histogram.tsx:9; app/components/DigestTrends.tsx:18, :97; app/markets/us-economy/page.tsx:111 | small |
| 28 | 52-week range: 2 px track in `rule`; 10 px accent dot ringed with the surface; labels 11 px ink3 (§5) | 4 px track in `bg-muted`; 8 px dot, no ring; labels 12 px ink2 | app/portfolio/WatchlistTable.tsx:276–283 | medium |
| 29 | Sparkline end dot r = 3, ring in the surface colour (§5) | 9 px dot (r = 4.5); the ring is always `--panel`, also on the light tile that sits on `--bg` | app/components/Sparkline.tsx:37 | small |

## Type and tiles

| # | DESIGN.md says (section) | Code does | File:line | Size |
|---|---|---|---|---|
| 30 | KPI value 34/600, Newsreader in light (§3) | 28 px (key figures); 24 px (concentration); 36 px (series page); 30 / 36 px in the body font, so Schibsted in light (company quote); 20 px body font (market shock) | app/components/KeyFigures.tsx:46; app/portfolio/analytics/Exposures.tsx:18; app/components/SeriesView.tsx:65; app/company/[symbol]/page.tsx:189; app/portfolio/analytics/Shocks.tsx:93, :98 | small |
| 31 | KPI tile in light: no box, a 1 px strong top line; label 12/600 (§5) | Boxed in both themes; label 12/500 or 12/400 | app/portfolio/analytics/Exposures.tsx:14–17; app/portfolio/analytics/Shocks.tsx:91, :96 | small |
| 32 | Page title 44/600; amber in dark (§3) | 30 px with no 44 px step: login, company "not found", series "no data"; factsheet and "not shared" titles are 24–36 px and have no `dark:text-accent` | app/login/page.tsx:41; app/company/[symbol]/page.tsx:106; app/series/[id]/page.tsx:83; app/portfolio/analytics/factsheet/page.tsx:38, :122; app/components/NotShared.tsx:11 | small |
| 33 | Page subtitle 19/400 in the heading font, ink2 (§3) | Series page subtitle is `text-sm` (14 px) in the body font | app/components/SeriesView.tsx:57 | small |
| 34 | Dark: no added letter-spacing; light page title −0.015em (§3) | `tracking-tight` (−0.025em) on titles; the dark reset rule covers only the wide classes, so it stays in dark | app/company/[symbol]/page.tsx:74, :169; app/components/SeriesView.tsx:56; app/series/[id]/page.tsx:28; rule at app/globals.css:309 | small |
| 35 | Meta text 11–12 px; body 14 px (§3) | 10 px "1Y" label; 15 px headlines | app/components/TileCard.tsx:89; app/components/FeedCards.tsx:38; app/company/[symbol]/page.tsx:356 | small |
| 36 | Logo tile: tables 24 px, watchlists 30 px, dark Overview 20 px, 24–30 px in general (§5) | 28 px default in the Watchlist and Holdings tables; 20 px on Overview tiles in light too; 52 px on the company page | app/components/Logo.tsx:63; app/portfolio/WatchlistTable.tsx:188; app/portfolio/portfolios/HoldingsTable.tsx:112; app/components/TileCard.tsx:52; app/company/[symbol]/page.tsx:167 | small |

## Minus sign (U+2212 only; §3 "Figures")

| # | DESIGN.md says (section) | Code does | File:line | Size |
|---|---|---|---|---|
| 37 | Never a hyphen before a number shown to the user | Archive chip: `net {net > 0 ? … : net}` prints "net -3" | app/markets/digest/page.tsx:103 | medium |
| 38 | same | `signed()` ends in `String(n)`; shown in the chart tooltip and the "same figures" table | app/components/DigestTrends.tsx:44, :59, :118 | medium |
| 39 | same | The net-sentiment axis has ticks −100 and −50 and no formatter, so Recharts prints "-100", "-50" | app/components/DigestTrends.tsx:57 | small |
| 40 | same | "AI-scored headlines · net": `String(s.net)` | app/components/DigestCard.tsx:302 | medium |
| 41 | same | "What changed": the delta prints the raw number; `signed()` ends in `String(n)` | app/components/DigestFull.tsx:94, :99 | medium |
| 42 | same | Stored digest prose is shown as stored — headline, section text, market read / our read, risks, watch next, and the Today page's digest points; none passes through `trueMinus` | app/components/DigestCard.tsx:63, :101, :123, :176; app/components/DigestFull.tsx:24, :81, :143; app/page.tsx:153, :160 | large |
| 43 | same | Stored figure strings shown as stored: the tile context line, positioning `net_text`, `percentile_text`, `change_text` (the comment at DigestCard.tsx:209 says the engine stores hyphens) | app/components/DigestCard.tsx:171; app/components/AssetViews.tsx:62, :65 | medium |
| 44 | same | Payrolls tooltip: `Math.round(v).toLocaleString("en-US")` + "K" — a month of job losses shows "-12K" | app/components/BarsLineChart.tsx:25 (used at :64) | medium |
| 45 | same | The custom-shock field starts with the text "-20" (the field itself accepts "−" when typed) | app/portfolio/analytics/Shocks.tsx:25 | small |

## Dead classes and stale notes (suspect c)

| # | DESIGN.md says (section) | Code does | File:line | Size |
|---|---|---|---|---|
| 46 | Dark: no capitals, no added letter-spacing on buttons (§3) | `dark:uppercase dark:tracking-[0.04em]` still in the markup; the dark rules at globals.css:306–311 switch both off, so the classes do nothing | app/portfolio/ui.tsx:19; app/login/page.tsx:56; app/account/password/page.tsx:58; app/portfolio/analytics/page.tsx:190; app/portfolio/analytics/Methodology.tsx:14; app/portfolio/analytics/factsheet/page.tsx:129 | small |
| 47 | Capitals only on light table headers; labels 12/600 with no capitals (§3, §5) | Small labels carry `uppercase` + `tracking-wider` / `tracking-wide`: dead in dark, but still live in light, where they show as spaced capitals | app/components/AssetViews.tsx:34, :79, :88, :100; app/components/DigestCard.tsx:62, :98, :122, :157, :246, :356; app/components/DigestFull.tsx:21, :78, :115, :139; app/components/RadarFilters.tsx:120, :127; app/components/TileCard.tsx:89; app/page.tsx:159, :307; app/portfolio/analytics/Methodology.tsx:35; app/portfolio/analytics/Performance.tsx:75; app/portfolio/analytics/Rebalancer.tsx:97, :101; app/portfolio/analytics/factsheet/page.tsx:64 | medium |
| 48 | Tabular figures only in tables (§3) | `tabular-nums` remains on about 70 elements outside tables; the rule at globals.css:325 switches it off, so the classes do nothing | components/ui/badge.tsx:9; components/ui/chart.tsx:79; app/components/TileCard.tsx:78, :83; app/components/KeyFigures.tsx:46, :54; app/components/SeriesView.tsx:65, :72; app/components/DigestCard.tsx:168, :210, :218, :273, :307, :318, :339, :346; app/components/DigestFull.tsx:92, :122; app/components/AssetViews.tsx:62, :64, :95; app/components/RadarFilters.tsx:56, :107, :167, :189; app/components/Pager.tsx:8, :63; app/components/FeedCards.tsx:85; app/components/Donut.tsx:45; app/components/RegenerateButton.tsx:131, :184; app/page.tsx:197, :203, :272; app/markets/digest/page.tsx:102, :125; app/markets/news/page.tsx:221, :264; app/markets/radar/page.tsx:93; app/company/[symbol]/page.tsx:62, :189, :190, :240, :336; app/company/[symbol]/PriceChart.tsx:87; app/company/[symbol]/AnalystTrend.tsx:30, :46; app/company/[symbol]/FinancialBars.tsx:89; app/portfolio/WatchlistTable.tsx:276; app/portfolio/TickerSearch.tsx:225; app/portfolio/portfolios/page.tsx:177, :181; app/portfolio/portfolios/Allocation.tsx:51; app/portfolio/portfolios/PerformanceChart.tsx:78; app/portfolio/portfolios/BenchmarkChart.tsx:45; app/portfolio/analytics/KpiStrip.tsx:35, :36; RiskTiles.tsx:35, :36; ExtraTiles.tsx:24, :25; Exposures.tsx:18, :36, :50; Histogram.tsx:18, :32; Performance.tsx:76, :172, :196; Planner.tsx:153–168, :183; Shocks.tsx:87–104; WhatIf.tsx:107; factsheet/page.tsx:139 | small |
| 49 | — | Leftover `normal-case tracking-normal` on the "i" button, whose parent no longer has capitals | app/portfolio/analytics/RiskTiles.tsx:28 | small |
| 50 | Dark is Schibsted; mono only for table numbers (§3) | Comments still describe the old design ("dark = Red Hat Mono for all", "a mono value", "the mono face", a green/red sparkline with a fill) — not visible to users, but they mislead the next change | app/globals.css:73, :249; app/components/TileCard.tsx:4–5; app/page.tsx:240; app/components/Sparkline.tsx:1–3 | small |

## Checked and found matching

- Colour tokens: every value in §2 / §7 is in `app/globals.css` as written (except row 5). No hard-coded hex or rgb in `app/`, `components/` outside the token file, apart from the mark's fixed brand colours (`SignalMark.tsx:65`, allowed by the brand README) and the PWA background in `manifest.ts:11–12` (= light `bg`).
- Fonts: only Schibsted Grotesk, Newsreader, Red Hat Mono (plus the Georgian Noto faces) are loaded (`layout.tsx:13–17`); dark headings and body use the sans stack.
- Main nav and section tabs: two buttons 38 px, radius 8, weight 500, accent fill when open; segmented control with track radius 10, 4 px padding, segments 36 px, radius 7, `--seg-on` + `--seg-shadow`, weight 600; 44 px on a phone; `aria-current="page"` (`lib/nav.ts:32–40`, `AppNav.tsx`, `analytics/Tabs.tsx`).
- News and Radar filter pills: 32 px, radius 999, 13 px; News selected = accent fill, Radar = tint + tinted border (`FeedCards.tsx:80–81`, `RadarFilters.tsx:155–156`).
- Phone tap targets: the 44 px layer for links and buttons and the 44 px minimum for fields (`globals.css:399–417`); the sideways-scrolling row with fade and arrow (`PillRow.tsx`).
- Skeletons: every skeleton block carries `data-skeleton`, `role="status"` and its own "Loading …" label (`Skeleton.tsx:13`); the pulse stops under reduced motion.
- Thinking mark: 150 ms delay (`lib/busy.ts:7`), `aria-label="Thinking"`, hidden "Loading…" status (`HeaderMark.tsx:56–58`), the CSS-only start on `[data-skeleton]`, reduced motion = no travel and a breathing home cell (`globals.css:341–393`); the section mark beside a title has no animation class.
- Minus sign in the shared formatters: `lib/format.ts`, `lib/money-format.ts`, `lib/fx.ts`, `lib/company/format.ts`, `lib/chart-math.ts:54`, `lib/overview.ts:143`, `lib/pension.ts:142`, `analytics/fmt.ts`; the space before a bracket (`withBracket`, `signedMoneyPct`; `company/[symbol]/page.tsx:145`).
- Tables rule: `table { font-variant-numeric: tabular-nums }`, zebra and header on `panel` in dark, strong underline in light (`globals.css:322, :463–471`).
- KPI tiles on Today, Overview, Portfolios, Analytics top row and Risk: light top rule / dark 1 px box radius 10, label 12/600 ink2 / ink3, value 34/600 in the heading font.
- Benchmark mix: the label, colour by place for the first five, one grey "Other" naming its ETFs (`CompositionBar.tsx`, `fmt.ts:36–42`); the Risk block does not repeat Sharpe, Volatility, Max drawdown, VaR (`RiskTiles.tsx:13–18`), and their details sit in the top tiles (`KpiStrip.tsx:19–25`).
- Sparkline line 1.5 px in ink2 with an up/down end dot; logo tile radius 6, 1 px rule border, neutral fill, picture at 70 %, dark filter, initials in 600 ink2; change badges with ▲/▼ at 0.75em and grey for zero.
- Allocation palette: five slots then grey, never cycled (`portfolios/colors.ts`).

## Not checked

- Anything that needs a browser: suspect (a) as rendered; real pixel sizes, contrast, hover / pressed / focus looks; whether a phone row really is 44 px; side-by-side theme comparison; print of the factsheet; the animation itself.
- Files covered only by the repo-wide searches (hex colours, `uppercase`, `tracking-`, `tabular-nums`, shadows, radius classes, `toFixed` / `toLocaleString`, chart colours) and not read line by line: Analytics `Batch2.tsx`, `Planner.tsx`, `WhatIf.tsx`, `Rebalancer.tsx`, `IpsForm.tsx`, `IpsStatus.tsx`, `StressTests.tsx`, `FeeImpact.tsx`, `Drawdowns.tsx`, `Decomposition.tsx`, `Scatter.tsx`, `RiskCharts.tsx`, `ExtraTiles.tsx`, `Methodology*.tsx`, `TabPanels.tsx`, `page.tsx`, the factsheet body; `PortfolioBar.tsx`, `WatchlistBar.tsx`, `AddLotForm.tsx`, `TickerSearch.tsx`, `portfolio/page.tsx`; Markets `us-economy`, `georgia`, `radar` pages and the top of `news/page.tsx`; `series/[id]/page.tsx`; `account/password`, `auth/confirm`; `LinesChart.tsx`, `FinancialBars.tsx`, `AnalystTrend.tsx`, `Donut.tsx`, `Pager.tsx`, `SentimentChip.tsx`, `StaleBadge.tsx`, `Updated.tsx`, `OverviewBlock.tsx`, `RegenerateButton.tsx`, `RadarBar.tsx`, `BackLink.tsx`, `SignOutButton.tsx`, `WatchButton.tsx`, `PendingButton.tsx`, `ThemeIcon.tsx`. Their empty and error texts, spacing and button looks were not judged.
- `rounded-sm` seen by search at `Donut.tsx:43` and `Rebalancer.tsx:50`: probably legend swatches like row 13, but the lines were not read.
- What the stored digest actually contains (how often a hyphen-minus is in the prose): the database was not read; rows 42–43 say only that the code does not convert it.
- Where DESIGN.md is silent, so no verdict: the Today page's quick-link pills (44 px, radius 999, `app/page.tsx:288`); the height and ends of the Benchmark mix bar (12 px, fully rounded, `CompositionBar.tsx:15` — the 24 px / 4 px rule is written for Allocation); the selected look of a period picker; the gradient fill under the series chart (`SeriesChart.tsx:63–66`); inverted tooltips (`components/ui/tooltip.tsx:36`).
- `design/brand/README.md:62` still says "Red Hat Mono (dark theme)" and :5 points to `../warm-desk/DESIGN.md`; that is a document, not live code.
