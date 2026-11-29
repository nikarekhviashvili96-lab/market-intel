---
id: SPEC-0002
type: spec
title: Overview and Economy (US) pages — the v1 FRED series on the DGS10 pipeline
status: approved
created: 2026-11-28
updated: 2026-11-29
intent: "[[intent]]"
adrs: []
related:
  - "[[SPEC-0001-foundation-walking-skeleton]]"
  - "[[fred]]"
  - "[[us-business-days]]"
  - "[[plan]]"
---

# SPEC-0002: Overview and Economy (US) pages

Written and built in one go at the owner's instruction of 2026-11-28 ("visible breadth on the live site, fast";
no stop for confirmations). It waits for `/approve spec 0002`; until then it records what was built and why.

## 1. Problem and goal

SPEC-0001 proved the path FRED → job → database → chart on one series. The intent's v1 pages need the rest of the
US FRED series and two pages that read them. The pipeline is reused as configuration: a new series is one registry
row (`core.series`) and nothing else; derived figures are computed on the page from stored raw values, never
stored. No new architecture, no new source, no new role.

Out of scope: ETFs (needs a price source that is not FRED — a proposal goes in the session report), Georgia / NBG,
News, design work (plain styling stays).

## 2. Series (REQ-101)

All from FRED; titles, units and copyright tags checked on FRED's series pages on 2026-11-28 ([[fred]] "SPEC-0002
series"). US-government series sit on source `fred` (shareable). VIXCLS (Cboe) and the euro area HICP (Eurostat) are
tagged "copyrighted: citation required", so they sit on a new source `fred-third-party`, **not shareable** until
the owner decides: the owner sees them, a viewer's tile says the data is not available to viewers.

| Group | FRED ids | Frequency |
|---|---|---|
| Treasury curve (11) | DGS1MO, DGS3MO, DGS6MO, DGS1, DGS2, DGS3, DGS5, DGS7, DGS10, DGS20, DGS30 | daily |
| Policy rate | DFF | daily (7-day) |
| Volatility | VIXCLS | daily |
| Prices | CPIAUCSL, CPILFESL, CP0000EZ19M086NEST (euro area HICP) | monthly |
| Labour | UNRATE, PAYEMS | monthly |
| Output | GDPC1 | quarterly |

Stale thresholds (US business days, [[us-business-days]]): daily 2, monthly 60, quarterly 160 — a monthly figure
is about six weeks old when published and up to ~11 weeks before the next one; GDP up to ~7 months.

## 3. Derived figures (REQ-102) — computed on the page, unit-tested

- **2s10s** = DGS10 − DGS2 on dates where both exist, in percentage points (shown in bp).
- **YoY %** for CPIAUCSL, CPILFESL, HICP: value / value 12 months earlier − 1; a month without its year-ago value
  has no YoY.
- **GDP growth** = quarter-on-quarter, annualised: (q / q₋₁)⁴ − 1.
- **Payrolls change** = PAYEMS month-on-month difference, thousands.
- **Changes on a tile:** 1D = latest − the previous observation; 1Y = latest − the last observation on or before
  the same day one year earlier. Yields and rates in bp, other values in their own unit.

## 4. Ingest (REQ-103)

- The job reads the list of series from the registry and runs each one; one run record per series.
- First run of a series: 10 years. Later runs: daily series 30 days back; monthly and quarterly 400 days back,
  so revisions to earlier months and quarters are stored as new rows (point in time, ADR-0101).
- One series failing does not stop the others; the command exits 1 when any failed (failure email, SPEC-0001).
- The backfill is the job itself run once by hand: it is idempotent (a second run adds 0 rows).

## 5. Pages (REQ-104 — REQ-106)

- **Navigation** on every logged-in page: Overview · Economy (US) · 10Y chart.
- **Overview (`/`):** the Treasury yield curve — 11 tenors on the x-axis, three lines: latest date, about 1 month
  earlier, about 1 year earlier (each the last date on or before the target that has all tenors); then a tile grid
  — one tile per series or derived figure: title, latest value and date, 1D and 1Y change, a 1-year sparkline;
  a stale tile shows "stale".
- **Economy (US) (`/economy`):** chart 1 — CPI YoY, core CPI YoY and the Fed funds rate (monthly average of DFF),
  10 years; chart 2 — monthly payrolls change (bars) and the unemployment rate (line), 5 years (10 would include
  April 2020's −20 million, which flattens every other bar).
- **10Y chart (`/series/DGS10`):** the SPEC-0001 page, unchanged.
- Every label and credit line comes from the registry; the FRED notice stays in the footer; RLS unchanged.

## 6. Acceptance criteria

- **AC-101** After the backfill each of the 18 series has rows; a second run adds 0 (job output).
- **AC-102** Unit tests: YoY, 2s10s, GDP growth, payroll change, 1D/1Y change, curve dates — each with a known value
  and a gap case.
- **AC-103** The live site shows the Overview curve and tiles and the Economy page's two charts for the owner.
- **AC-104** `gates` green on every PR.
