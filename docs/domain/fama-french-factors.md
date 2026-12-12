---
id: fama-french-factors
type: domain
title: Kenneth R. French Data Library — the Fama–French factors, files, format and terms
status: living
updated: 2026-12-12
related:
  - "[[SPEC-0014-analytics-batch2]]"
  - "[[SPEC-0007-wm-analytics]]"
---

# Kenneth R. French Data Library — Fama–French factors

Checked 2026-12-12 against the library's page and the two files themselves (downloaded and read that day). Re-verify
before the factor exposure panel changes its source, its files or how it shows the data.

## Where and what

Source: <https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html> (Tuck School of Business,
Dartmouth). The site uses two files, both monthly, US research returns:

| File | Columns (monthly table) | First month |
|---|---|---|
| `ftp/F-F_Research_Data_Factors_CSV.zip` | Mkt-RF, SMB, HML, RF | 1926-07 |
| `ftp/F-F_Research_Data_5_Factors_2x3_CSV.zip` | Mkt-RF, SMB, HML, RMW, CMA, RF | 1963-07 |

- Each zip holds one CSV (12–13 KB zipped, ~51 KB unzipped, 2026-12-12). Text lines first ("This file was created using
  the 202610 CRSP database."), then a header line `,Mkt-RF,SMB,…`, then rows `YYYYMM, value, …` in **percent**, then a
  blank line and a second table "Annual Factors: January-December" with `YYYY` rows. The site reads the monthly table only
  (lib/wm/factors.ts `parseFrenchCsv`).
- The library writes −99.99 (or −999) for a missing value; such a row is dropped.
- **Lag:** on 2026-12-12 the newest month was 2026-10 (built from the 202610 CRSP database), so the latest one or two
  months of a window have no factor values yet; the regression uses only months both have and names its first and last.
- RF is the one-month Treasury bill (Ibbotson until 2024-05, ICE BofA US 1-Month Treasury Bill Index from 2024-06, as
  the file's own header says).
- The 3-factor file's SMB differs slightly from the 5-factor file's SMB (different sorts); each model uses its own file.

## Factors (definitions as the library gives them)

- **Mkt-RF** — the value-weighted return of US firms on CRSP minus the one-month T-bill rate.
- **SMB** (small minus big) — small-cap minus large-cap portfolios' return.
- **HML** (high minus low) — high book-to-market (value) minus low (growth).
- **RMW** (robust minus weak) — high minus low operating profitability (5-factor model only).
- **CMA** (conservative minus aggressive) — low minus high investment (5-factor model only).

## Terms

The library page carries only "Copyright Eugene F. Fama and Kenneth R. French" (the CSV ends "Copyright 2026 Eugene F.
Fama and Kenneth R. French"); no licence, no terms of use and no restriction on use is stated on the page (checked
2026-12-12). The library is offered for public download and is the standard academic source.

How the site uses it, kept narrow because no licence grants redistribution: the files are fetched on the server when the
owner opens the Performance tab and kept **in memory for a day** (lib/wm/french.ts) — never stored in the database, never
shown as a table, never published to viewers or a public page. The owner-only Analytics tab shows only the portfolio's
own regression results (loadings, t-statistics, R², α) and credits the library and its copyright holders by name with
a link. If the authors publish terms that forbid this, the panel is removed.
