---
id: SPEC-0024
type: spec
title: "Economy — Euro area, United Kingdom and Japan"
status: approved
created: 2026-12-25
updated: 2026-12-25
intent: "[[intent]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
related:
  - "[[SPEC-0017-economy-hub-phase-1]]"
  - "[[SPEC-0018-economy-emerging-markets]]"
  - "[[fred]]"
---

# SPEC-0024: Economy — Euro area, United Kingdom and Japan

## 1. Problem and goal

Phase 3 of the Economy hub (intent §1): three more country pages on the one country template (G10), with every
figure from a registry row (G2) that matches its source (G1), read from the database only (G6). The intent says
phase 3 is "from FRED". **Finding for the owner:** FRED has no current UK or Japan inflation and no current
euro-area unemployment rate (checked 2026-12-25, [[fred]]), so §9 question 1 asks for two other sources.

## 2. Users and scenarios

- The owner opens Economy → Euro area and reads four key figures, each with its date, without leaving the site.
- The owner compares inflation with the interest rate on a chart under "More data" for each of the three.
- **Bad day:** a source stops updating or cannot be reached. The figure keeps its last value and date with the
  "stale" mark; the other figures and pages are unaffected (G4).
- An invited viewer (none today) sees no tab and no page for these three: see REQ-2405.

## 3. Scope

- **In:** three pages — `/economy/euro-area`, `/economy/united-kingdom`, `/economy/japan` — and their tabs.
- **Out:** country news for these three; the AI analysis ("What is happening"); reading a policy rate from a central
  bank's own page; a release calendar; payrolls (no like figure was looked for — the US page's labour chart has no
  twin here); a euro-area 10-year yield (FRED's series stops at January 2026); anything about Companies.

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2401 | **The one template.** Each of the three is one country entry drawn by the existing country page in the page order of SPEC-0018 REQ-1801 (key figures, Important news, More data); no page code names a country. "Important news" shows the line the template shows for a country with no news. | G10 | must |
| REQ-2402 | **Key figures.** For each page, in this order: inflation (year on year), interest rate, unemployment rate, real GDP growth (year on year); the fifth candidate, the currency against the US dollar, sits under "More data". The series are those of §4.1. The interest rate is labelled as what it is: the ECB deposit facility rate; SONIA, the sterling overnight rate (not Bank Rate); Japan's call money rate (not the Bank of Japan's target). | G1, G2 | must |
| REQ-2403 | **More data.** Per page: the currency against the US dollar; the 10-year government yield (United Kingdom, Japan); core inflation (euro area); and one chart, inflation against the interest rate, over up to 10 years. | G2 | must |
| REQ-2404 | **Existing rules, by reference.** The stale mark, one source credit line per source with FRED's notice where FRED is used, no outside call at page open, and the period shown with each figure follow SPEC-0017 REQ-1703 and REQ-1707 and SPEC-0018 REQ-1805 and REQ-1806. A series whose newest value is too old when it is added is not added. | G4, G6 | must |
| REQ-2405 | **Who sees what.** A figure's source decides, as ADR-0101 says (§4.1, last column). With today's marks a viewer would see at most one figure on any of the three pages, under the three-figure rule of SPEC-0018 REQ-1803, so the three tabs and pages are **the owner's only**: a viewer sees no tab, and a typed address answers "not found". No viewer receives a row of a source that is not shareable. | G9 | must |
| REQ-2406 | **Tabs.** Economy's tabs read Georgia, United States, Emerging Markets, Euro area, United Kingdom, Japan (each only once its page exists). At 375 px nothing is cut off and the page does not scroll sideways. | G8 | must |
| REQ-2407 | **Stored like every series.** Fetched by the daily run, append-only with `as_of`; one source failing does not stop the others, and the newsletter's feeds, guard and reading are unchanged. | G3, G4 | must |

### 4.1 The series

Checked 2026-12-25; titles, units, frequency, last observation and copyright notes are in [[fred]] "SPEC-0024
series". "Owner" = the source's row is not shareable. A FRED series tagged "copyrighted" is owner-only.

| Page | Figure | Series (source row) | Newest seen | Who |
|---|---|---|---|---|
| Euro area | inflation | `CP0000EZCCM086NEST`, change on a year (`fred-third-party`) | Nov 2026 | owner |
| Euro area | core inflation | `00XEFDEZCCM086NEST`, change on a year (`fred-third-party`) | Nov 2026 | owner |
| Euro area | interest rate | `ECBDFR` (`fred-third-party`) | 23 Dec 2026 | owner |
| Euro area | unemployment | ECB Data Portal `LFSI.M.U2.S.UNEHRT.TOTAL0.15_74.T` (`ecbdata`, a new row) | Oct 2026 | owner |
| Euro area | GDP growth | `CLVMNACSCAB1GQEA`, change on a year (`fred-third-party`) | Q3 2026 | owner |
| Euro area | USD per euro | `DEXUSEU` (`fred-third-party`) | 18 Dec 2026 | owner |
| United Kingdom | inflation | IMF `CPI`, GBR, year on year (`imf`) | Nov 2026 | owner and viewer data |
| United Kingdom | interest rate (SONIA) | `IUDSOIA` (`fred-third-party`) | 22 Dec 2026 | owner |
| United Kingdom | unemployment | `LRHUTTTTGBM156S` (`fred-third-party`) | Aug 2026 | owner |
| United Kingdom | GDP growth | `NGDPRSAXDCGBQ`, change on a year (`fred-third-party`) | Q3 2026 | owner |
| United Kingdom | USD per pound | `DEXUSUK` (`fred-third-party`) | 18 Dec 2026 | owner |
| United Kingdom | 10-year yield | `IRLTLT01GBM156N` (`fred-third-party`) | Nov 2026 | owner |
| Japan | inflation | IMF `CPI`, JPN, year on year (`imf`) | Nov 2026 | owner and viewer data |
| Japan | interest rate (call money) | `IRSTCI01JPM156N` (`fred-third-party`) | Nov 2026 | owner |
| Japan | unemployment | `LRHUTTTTJPM156S` (`fred-third-party`) | Oct 2026 | owner |
| Japan | GDP growth | `JPNRGDPEXP`, change on a year (`fred-third-party`) | Q3 2026 | owner |
| Japan | yen per USD | `DEXJPUS` (`fred-third-party`) | 18 Dec 2026 | owner |
| Japan | 10-year yield | `IRLTLT01JPM156N` (`fred-third-party`) | Nov 2026 | owner |

"Owner and viewer data" means the database would let a viewer read the rows; the pages themselves stay the owner's
(REQ-2405). The three exchange rates are owner-only by default: no recorded owner decision covers them. Left out as too old: `GBRCPIALLMINMEI` and `CPALTT01GBM659N` (March 2025), `GBRCPALTT01IXNBM`
(November 2023), `JPNCPIALLMINMEI`, `CPALTT01JPM659N`, `JPNCPIALLQINMEI` (mid 2021), `BOERUKM` (January 2017),
`IRSTCB01JPM156N` (December 2023), `LRHUTTTTEZM156S` (January 2023), `IRLTLT01EZM156N` (January 2026).

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2401 | Given demo data for every series of §4.1, When the owner opens each page at 1440 px and 375 px, Then the blocks come in the order of REQ-2401 and the key line holds inflation, interest rate, unemployment, GDP growth, each with its period; the interest rate carries the label of REQ-2402. | You open the three tabs and see four figures with dates on each. | e2e `economy.spec.ts` in the `e2e` gate; unit on the entries |
| AC-2402 | Given each page, When "More data" is opened, Then it holds the items of REQ-2403, the chart and the credit lines, with FRED's notice. | You open "More data" and see the chart, the exchange rate and the sources at the bottom. | e2e `economy.spec.ts` |
| AC-2403 | Given the recorded answers of the ECB and IMF requests, When the daily run reads them, Then each value is stored with its period; a wrong or empty answer stores nothing and the other series are still stored. | Not visible on screen — a test proves it. | unit tests of the readers; `tests/db` job test |
| AC-2404 | Given a value older than its series' stale rule, When the page is opened, Then it carries the "stale" mark and its date; a series with nothing stored is not drawn. | A figure that stops updating says "stale" with its last date. | unit on `buildTile`; e2e demo data |
| AC-2405 | Given a viewer and a signed-out visitor, When each asks for the three addresses, Then the visitor gets the login page, the viewer gets "not found" and no tab, and the database gives the viewer no row of a source that is not shareable. | Not visible to you unless you sign in as a viewer. | e2e `economy.spec.ts`, `menu.spec.ts`; `tests/db` |
| AC-2406 | Given the owner's menu at 1440 px and 375 px, When Economy is open, Then the tabs read in the order of REQ-2406 and nothing is cut off. | You see the new tabs on your phone and computer. | unit `menu-list.test.tsx`; e2e `menu.spec.ts` |
| AC-2407 | Given the three pages, When opened, Then no outside address is called and no page code names a country. | Not visible on screen — a test proves it. | e2e `outside-calls.spec.ts`; the existing template test |
| AC-2408 | Given the same recorded answers read twice and then one value revised, When the daily run reads them, Then the second run adds no row and the revision adds a new row with a new `as_of`, keeping the old one; after the change the existing newsletter and Radar feed tests pass unchanged, and the first live feeds run shows the Radar sources as "success". | Not visible on screen — a test and the run's log prove it. | `tests/db` job test; the existing newsletter tests; the live feeds run's log |

## 6. Success measures and evals

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-2401 | Figures on a page equal the stored values they come from | 100 % on demo data | unit and e2e | Every change |
| M-2402 | Key figures shown to the owner per page | 4 of 4 | the owner's look at the live pages; e2e on demo data | At the show; weekly at stage 6 |
| M-2403 | Series of §4.1 with a stored value inside their stale rule after the first live run | all 18 | the job's log | After the merge; weekly at stage 6 |

## 7. Non-functional requirements

No cost: FRED, the ECB and the IMF are free; no new key. No AI. No new package. Security: the sharing marks of §4.1
are enforced by the database; a viewer's pages are refused on the server. Page weight and database reads stay inside
the existing `e2e` budgets.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| OECD-sourced series on FRED have stopped without notice before (table above) | A figure freezes | The stale mark; M-2403 weekly |
| FRED's GDP and inflation titles for the euro area end at "EA20-2023" | The figures may not include a member that joined in 2026 (not verified) | The page shows the registry title; flagged here |
| The stale thresholds are estimates from the publishing rhythm (**hypothesis**, plan §4) | A false or a late "stale" mark | One registry value per series |
| Depends on the step B work of SPEC-0018 (PLAN-0010): the IMF reader and source row, "a missing figure is left out" | UK and Japan inflation and the key line wait for it | Built after it, as the owner ordered; the FRED rows do not wait |
| Working assumption (Claude's recommendation, taken on the owner's word of 2026-12-25): euro-area figures use the changing-composition series, not the existing 19-country HICP row; why: it follows the euro area as it was at each date; undo: change the series id in one entry | The Euro area page and the Markets Overview's "Euro Area HICP" (19 countries) can differ slightly | Named on the page by the registry title |
| Working assumption (same): the three pages are the owner's only (REQ-2405); why: a viewer would see at most one figure; undo: share rows and change the tab's mark | A viewer sees nothing of them | — |
| Working assumption (same): the tabs stand after Emerging Markets; why: intent §1's order; undo: reorder one list | — | — |

## 9. Open questions

- **1. May two figures come from outside FRED?** Recommendation (Claude's recommendation, taken on the owner's word
  of 2026-12-25): yes — UK and Japan inflation from the IMF's data service (terms allow publishing with attribution;
  the reader is built for Emerging Markets), euro-area unemployment from the ECB's data portal (the ECB is already a
  source here; the figure gets its own owner-only row `ecbdata`). Why: otherwise three pages lack one of four key figures. Undo: remove the three rows from
  the entries. Approving this spec is the yes.
- **2. UK and Japan have no current policy rate on FRED.** Recommendation (same mark): show the market overnight rate,
  labelled as such, and read no central-bank page. Why: honest and no new source. Undo: a later spec reads the two
  banks' own pages.
- **3. May a viewer see the copyrighted FRED series?** Recommendation (same mark): no — they stay owner-only, as VIX
  and the euro-area HICP do (**owner**, 2026-11-29, D-026). Why: the pages say "review the copyright information
  before sharing". Undo: the `shareable` flag is per source row, so sharing some of these needs a row of their own; the owner's decision
  alone.

## Change history

- 2026-12-25 — first version.
- 2026-12-25 — after the plan's review round: the three H.10 exchange rates are owner-only by default (no recorded
  owner decision covers them); euro-area unemployment has its own source row `ecbdata`, so the Radar's ECB status is
  untouched.
