---
id: four-large-economies-sources
type: domain
title: United States, euro area, United Kingdom and Japan — figures from outside FRED for the text "What is happening"
status: living
updated: 2026-12-28
related:
  - "[[economy-central-asia-caucasus-sources]]"
  - "[[fred]]"
  - "[[fred-replacement]]"
---

# The four large economies, from outside FRED

Every address below was asked on 2026-12-28 and answered; trimmed or whole answers are the test files in
`tests/fixtures/economy/`. The terms of the IMF and the World Bank are in [[economy-central-asia-caucasus-sources]], those
of the ECB's statistics and of the Federal Reserve Board in [[fred-replacement]] (sections 3 and 7).

| Figure | Address | What the answer holds |
|---|---|---|
| Inflation on a year, by month: United States, euro area | `https://api.imf.org/external/sdmx/2.1/data/CPI/USA+G163.CPI+HICP._T.YOY_PCH_PA_PT.M` | United States (index `CPI`) and euro area (`G163`, index `HICP`), both to November 2026. The United States has no value for October 2026 |
| Inflation on a year, by month: United Kingdom, Japan | the request of the pages of 2026-12-26 (`IMFCPIYOYGBR`, `IMFCPIYOYJPN`) | not changed |
| Forecast of growth and of inflation, by year | `…/data/WEO/USA+G163+GBR+JPN.NGDP_RPCH+PCPIPCH.A` | latest actual year 2025 for all four; forecasts to 2031 |
| Growth of real GDP, by year | `https://api.worldbank.org/v2/country/USA;EMU;GBR;JPN/indicator/NY.GDP.MKTP.KD.ZG` | to 2025; the euro area is `EMU` |
| Unemployment, by year (modelled ILO estimate) | `https://api.worldbank.org/v2/country/USA;GBR;JPN/indicator/SL.UEM.TOTL.ZS` | to 2025. The euro area's comes from the ECB (`ECBUNEMPEA`) |
| Policy rate of the ECB (deposit facility) | `https://data-api.ecb.europa.eu/service/data/FM/D.U2.EUR.4F.KR.DFR.LEV?format=csvdata` | one value for every calendar day, percent per annum (`PCPA`) |
| Federal funds effective rate | the Board's H.15 file, series `RIFSPFF_N.D` ([[fred-replacement]] section 7) | every calendar day, percent per annum |

- **The euro area's inflation is the harmonised index.** The IMF gave no national-style index for `G163`.
- **The federal funds rate is the market's rate, not the target range** the Federal Open Market Committee decides.
- **No policy rate for the United Kingdom and Japan.** The project has no reader for the Bank of England's or the Bank of
  Japan's own page, and their terms would be new ones for the owner to accept (the order of 2026-12-28: "no new key and no
  new terms without me"). Their terms were not read.
- **A figure here can differ from the page's own**, which comes from FRED: another publisher, a year instead of a month, or
  an earlier date.
