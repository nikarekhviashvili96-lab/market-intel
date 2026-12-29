---
id: PLAN-0015
type: plan
title: "Economy — Euro area, United Kingdom and Japan"
status: approved
created: 2026-12-25
updated: 2026-12-25
spec: "[[SPEC-0024-economy-euro-area-uk-japan]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
---

# PLAN-0015: Economy — Euro area, United Kingdom and Japan

2026-12-25 — one review round of the plan (needs-changes: 3 high, 7 medium, 1 low), all fixed.

## 1. Approach

Registry rows first (FRED series are fetched by the daily run with no new code), then three country entries on the
existing template, then the two readers FRED cannot replace (the ECB's unemployment rate; the IMF's CPI for GBR and
JPN). **One new source row**, `ecbdata` (the ECB Data Portal's statistics, owner-only): not the existing `ecb` row,
which is the Radar's feed — the daily run's status is kept per source id (`core.run_status`), so a shared id would
hide or fake the Radar's "last update failed" line. No new table, policy, key or package. No ADR: a registry row is
not a hard-to-reverse decision that [[ADR-0101-data-and-access-model]] does not cover.

**Before T1.** Read the merged code of pull request #188 (page order) and of PLAN-0010 first. T1 and T4 depend on
neither. T2 and T3 wait for PLAN-0010's T7 (the template's "a missing figure is left out"); T5 waits for PLAN-0010's
`imf` source row and IMF reader. A waiting task is recorded in `tasks/todo.md` and the rest goes on.

**Build rules.** Tests first; one task per commit; small pull requests, each green alone. Full checks run in CI only;
locally only the task's own test files. One review round per pull request, a second only for a high finding or for
access rights, migrations or secrets. No `npx`, no new install. Pictures only for a page whose look changed, one per
width and theme. A blocked task never stops the rest.

**The newsletter of 3 January.** Nothing here touches `newsletter.yml`, its guard, its reading or its migrations. A
pull request that touches `ingest/__main__.py` or `ingest/feeds.py` is merged no later than **30 December 2026** and
counts only when a live feeds run after it is green **and** its Radar sources' log lines read "success" as before;
if it cannot be merged by then, it waits until the owner has seen the issue of 3 January. A **red** live feeds run
after such a merge is reverted at once, in the way §5 gives. **Claude's recommendation, taken on the owner's word of
2026-12-25:** nothing of this plan is merged between 1 January 12:00 UTC and that moment; why: the safer reading of
"protect above everything"; undo: merge sooner on the owner's word.

| Task | Touches `ingest/__main__.py` or `ingest/feeds.py`? |
|---|---|
| T1, T2, T3, T6 | no |
| T4, T5 | **yes** (`__main__.py`); `feeds.py` no |

## 2. Tasks

### PR 1 — the FRED rows

- [x] T1 — Migration of the 15 FRED rows (§3 table), with a failing `tests/db` test first
  (`tests/db/test_spec0024_series.py`): the rows exist with their source, unit, frequency and stale threshold; a viewer
  reads observations of **none** of them (REQ-2404, REQ-2405, REQ-2407; AC-2405) — verify: that test file alone with
  the database tests' runner, then CI "gates" and the `migrate` dry run.

### PR 2 — the three pages (the owner can see them)

- [x] T2 — **Stop condition: PLAN-0010's T7 is on `main`; if not, this task and T3 wait.** Failing tests first, then:
  - three entries `web/lib/economy/euro-area.ts`, `united-kingdom.ts`, `japan.ts`, listed in `countries.ts`, with the
    labels of REQ-2402, "change on a year" for quarterly GDP (a unit test on quarterly input first) and the
    one-decimal list of `web/lib/headline.ts`;
  - each entry carries PLAN-0010's mark "leave out what the reader may not see", so a series with nothing stored is not
    drawn as an empty tile (a failing case in `web/tests/economy-template.test.tsx` first; AC-2404);
  - **the viewer's "not found"**: a new field `ownerOnly` on the country entry. `web/app/economy/[country]/page.tsx`
    asks the role (`roleAnswer`, `web/lib/role.ts`, one read per request) for such an entry **before** the frame is
    sent and answers `notFound()` for anyone but the owner. Hiding the tab alone protects nothing;
  - failing e2e cases in `web/e2e/economy.spec.ts`: for **each** of the three typed addresses a viewer gets "not found"
    with no country heading, figure or credit line, and a signed-out visitor gets the login page (AC-2405); "the four
    key figures, with periods and labels" (AC-2401); "More data holds the exchange rate, the yield or core inflation,
    the chart and the credit lines" (AC-2402);
  - demo data gains the series.

  (REQ-2401–REQ-2405; AC-2401, AC-2402, AC-2404, AC-2405) — verify: `web/tests/economy-template.test.tsx` and the
  entries' unit files locally; CI "gates".
- [x] T3 — The three tabs in `web/lib/menu.json` after Emerging Markets, `"sees": "owner"`, `"why": "page"`; the three
  addresses added to `web/e2e/outside-calls.spec.ts`; the existing test "a search finds no country's name in the
  template's files" (`web/tests/economy-template.test.tsx`) stays unchanged and now covers the new names
  (REQ-2405, REQ-2406; AC-2405, AC-2406, AC-2407) — verify: `web/tests/menu-list.test.tsx` and
  `economy-template.test.tsx` locally; CI "gates"; pictures of the three pages at 375 px and 1440 px, light and dark.
  **The owner sees:** the three tabs on the live site (UK and Japan without inflation until T5, the euro area without
  unemployment until T4).

### PR 3 — euro-area unemployment

- [x] T4 — Record one answer of the ECB request as a fixture; failing tests first; a reader for it in `ingest/ecb.py`
  (its own series id shape, so the exchange-rate reader is unchanged); `ecbdata` routed to it in `ingest/__main__.py`;
  **in the same pull request** the migration of the source row and `ECBUNEMPEA` (a row without its reader would fail
  the daily run); `tests/db` for the job with a second-run and a revised-value case; `ecbdata` added to the exact set
  in `tests/db/test_access.py`; the existing newsletter and Radar tests pass unchanged (REQ-2402, REQ-2407; AC-2403,
  AC-2408) — verify: the reader and job test files; CI "gates"; after the merge a live feeds run green with the Radar
  lines "success", then the daily run's log shows the series with rows.

### PR 4 — UK and Japan inflation

- [x] T5 — **Stop condition: the `imf` source row (PLAN-0010) is on live and its reader on `main`; if not, this task
  waits.** A fixture and failing tests first; GBR and JPN are asked in **a request of their own**, not added to
  PLAN-0010's request (its reader refuses a whole answer on anything unexpected, which would drop the five Emerging
  Markets countries); a test that a fault in the GBR+JPN answer leaves the five stored; the routing in
  `ingest/__main__.py`; in the same pull request the migration of the two rows (REQ-2402, REQ-2407; AC-2403,
  AC-2408) — verify: as T4.

### Close

- [ ] T6 — `verifier`, tick the boxes, record in `tasks/todo.md` and `progress.md` inside the last pull request
  (M-2403) — verify: `bash .claude/hooks/py.sh tools/context_graph.py check docs/plans/PLAN-0015-economy-euro-area-uk-japan.md`.

## 3. Gates, tests and evals

### Migrations — the approval of this plan is the yes to merge them on green

| Migration (`supabase/migrations/<build date>…`) | Rows added to the live database for good | Sharing |
|---|---|---|
| `…_spec0024_fred_series.sql` (T1) — inserts into `core.series` only | on `fred-third-party`, 15: `CP0000EZCCM086NEST`, `00XEFDEZCCM086NEST`, `ECBDFR`, `CLVMNACSCAB1GQEA`, `DEXUSEU`, `IUDSOIA`, `LRHUTTTTGBM156S`, `NGDPRSAXDCGBQ`, `DEXUSUK`, `IRLTLT01GBM156N`, `IRSTCI01JPM156N`, `LRHUTTTTJPM156S`, `JPNRGDPEXP`, `DEXJPUS`, `IRLTLT01JPM156N`; none on `fred` | owner-only |
| `…_spec0024_ecb_data.sql` (T4) | one `core.sources` row, `ecbdata` ("European Central Bank — Data Portal statistics", terms: the ECB's usage policy for statistics, basis in [[fred]] "The two figures from outside FRED"); one `core.series` row, `ECBUNEMPEA` | owner-only |
| `…_spec0024_imf_series.sql` (T5) — inserts into `core.series` only | on `imf` (added by PLAN-0010): `IMFCPIYOYGBR`, `IMFCPIYOYJPN` | shareable (the row's mark) |

**1** `core.sources` row and 15 + 1 + 2 = **18** `core.series` rows; no existing row is changed. With their
observations they can never be removed (append-only).

Stale after, in business days (**hypothesis**, from each publisher's rhythm): `ECBDFR` 2; `IUDSOIA` 3; the three
exchange rates 8 (H.10 is published weekly); inflation from FRED and the monthly rates and yields 60; IMF inflation,
`ECBUNEMPEA` and Japan's unemployment 90; the UK's unemployment 130 (newest observation 1 August 2026, updated on
FRED 15 December; its "Next Release Date" reads "Not Available", read 2026-12-25); GDP 190.

### Tests

- Must be green: CI "gates" on every pull request.
- Added: `tests/db/test_spec0024_series.py`; the two readers' tests with recorded answers; the three entries' cases;
  the e2e cases of T2. No new gate.
- Existing tests that change (additions to their expected lists):

| Test | Change | Task |
|---|---|---|
| `web/tests/economy-template.test.tsx` — the list of slugs (`["georgia","united-states"]`) | the three slugs added | T2 |
| `web/tests/economy-template.test.tsx` — the block-order map over every country | three entries added, each in the order the template then draws for a country with no news and no "More for this country" | T2 |
| `web/e2e/economy.spec.ts` — the countries and the Economy tabs | the three added; the new cases | T2, T3 |
| `web/tests/menu-list.test.tsx`, `web/e2e/menu.spec.ts` — the owner's Economy tabs; `web/lib/menu.json` | the three added; a viewer's lists unchanged | T3 |
| `web/e2e/outside-calls.spec.ts` | three addresses | T3 |
| `tests/db/test_access.py` — the exact set of `core.sources` ids | `ecbdata` added | T4 |
| the browser tests' demo data | the new series | T2 |

- **One that is not an addition:** PLAN-0010 makes the rule "every country outside a group, then one tab per group",
  which would put these three before Emerging Markets. The rule becomes "the order of the menu's list", and the test
  says so (REQ-2406; T3). No assertion is dropped.
- Unchanged: `tests/db/test_portfolio_access.py` (it asserts the series on source `ecb`; `ECBUNEMPEA` is on
  `ecbdata`), `tests/db/test_menu_marks.py` (a tab with `"why": "page"`).

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]], stage I): only if `orchestration/config.toml` has
`enabled = true`.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| A wrong or retired series id lands in an append-only registry | Each id was read on its FRED page on 2026-12-25; the `migrate` dry run | Leave the row unused; drop it from the entry |
| A new reader or route fails the daily run: `ecb.fetch_for` raises for an id that is not an exchange rate, outside the run's own error handling | T4 and T5 carry job tests | Revert the routing **and keep a skip for `ECBUNEMPEA`, `IMFCPIYOYGBR` and `IMFCPIYOYJPN`** — the rows stay for good, so a plain `git revert` is not enough. A red live feeds run after the merge is reverted this way at once |
| The pages are wrong or unwanted | Owner-only | `git revert` of PR 2; rows stay, unused |

### Requirements → tasks

| Requirement | Tasks |
|---|---|
| REQ-2401 | T2 |
| REQ-2402 | T2, T4, T5 |
| REQ-2403 | T2 |
| REQ-2404 | T1, T2 |
| REQ-2405 | T1, T2, T3 |
| REQ-2406 | T3 |
| REQ-2407 | T1, T4, T5 |

### Criteria → tasks

| Criterion | Tasks |
|---|---|
| AC-2401, AC-2402, AC-2404 | T2 |
| AC-2403, AC-2408 | T4, T5 |
| AC-2405 | T1, T2, T3 |
| AC-2406, AC-2407 | T3 |

### Steps that need the owner

- `/approve spec 0024`, then `/approve plan 0015` (the yes to the three migrations).
- The intent says phase 3 is "from FRED"; UK and Japan inflation come from the IMF and euro-area unemployment from
  the ECB's data portal. Approving accepts that.
- `DEXUSEU`, `DEXUSUK`, `DEXJPUS` shareable? Default: owner-only. (A "yes" must come before T1 is merged: the three
  then go on `fred`.)
- A look at the three pages after PR 2 and after PR 3 and PR 4.

### Not verified

- No series was requested through FRED's API (the key is not on this computer); each was read on its public page.
  The ECB and IMF requests were answered on 2026-12-25 from this computer, not from GitHub's runners.
- That the route can answer status 404 before the frame with `cacheComponents` on (`web/next.config.ts`). T2's e2e
  case decides; if it cannot without breaking the build, the whole page, header included, is drawn behind the role
  check and shows "not found" to others, recorded under deviations and told to the owner.
- Whether the euro-area series include a member that joined in 2026.
- PLAN-0010 and #188 are not on `main` yet; file names and rules taken from their branches may change.
- The stale thresholds; that `yoy` in `web/lib/transforms.ts` works on quarterly points (T2's first test).
- The live database's sharing marks.

## 6. Done when

Every task is ticked; CI "gates" green; `verifier` → `VERDICT: pass`; the owner has seen the three pages; every
series of the migration table has a stored value on live.

## გადახრები

(Deviations — added during execution; old lines are never removed.)

- 2026-12-25 — page order, the owner's word: there is no "More data" fold; what this plan puts under "More data" stands open in the page's data, between the key figures and the news. The owner's words are in the deviations of [[PLAN-0005-menu-and-page-order]].
- 2026-12-26 — T1, T4 and T5 are built on the branch `three-economies`, in one draft pull request instead of three (PR 1, PR 3, PR 4 of §2); T4 and T5 are one commit, because their tests share one file and one daily run. Why: one builder's night, nothing is merged before the owner is back. Undo: take T1's commit into a pull request of its own. The three migrations are `20261226001500` (T1), `20261226001600` (T4) and `20261226001700` (T5). No box is ticked: CI, the merge and the live runs are not seen yet.
- 2026-12-26 — T2 and T3 wait, by T2's stop condition: PLAN-0010's T7 is on the open pull request #215, not on `main`.
- 2026-12-26 — T4: a failure of the ECB's data portal makes the daily run red, as for FRED and the ECB's exchange rates; it is not added to the soft sources, because ADR-0113 keeps that list fixed and the plan does not name it. The other series are stored all the same. Undo: add `ecbdata` to `SOFT_SOURCES` in `ingest/__main__.py` after a word of the owner.
- 2026-12-26 — T5: the request for the United Kingdom and Japan is asked after every other request to the IMF. Why: a host that does not answer in time is not asked again in the same run, so asked in the order of the ids a slow answer here would have cost the five Emerging Markets countries their IMF forecasts. A test holds it.
- 2026-12-26 — one existing test changes that §3 does not list: `tests/db/test_emerging_markets.py` holds the exact list of series on the source `imf`; the two new ones are added, no assertion is dropped.
- 2026-12-26 — the titles of the new rows are written from [[fred]] "SPEC-0024 series", which keeps short titles, not FRED's full ones; the inflation rows name Eurostat as the existing euro-area row does. They stay for good once merged, so read them before the merge.
- 2026-12-26 — after the correctness review of #240: **the daily run's existing FRED path changes** (`ingest/job.py`, `fred_fetch`), which no task names. After the first FRED request that times out, connecting or reading, the other FRED series of that run fail at once with the same reason. Why: each series waited up to 30 seconds or more; with the 15 new ones that is about 17 minutes, and the workflow stops the job after 15, so everything sorted later would not have been stored. Each series is still recorded as failed and the run still ends red; any other error stays one series' own. Not covered: a FRED that sends its answer very slowly without ever timing out. Undo: take the check out of `fred_fetch`.
- 2026-12-26 — after the same review: the ECB reader also refuses a row whose unit is not percent (`UNIT` `PC`, `UNIT_MULT` `0`).
- 2026-12-26 — merge order: the open pull request #233 holds an older migration number (20261225001200). #233 merges first, or its migration is renumbered above 20261226001700 before it merges.
- 2026-12-26 — the two recorded answers were asked from January 2026 on, from this computer; the IMF's file is cut in its dataset description only.
- 2026-12-26 — owner, 2026-12-26: "First check the 15 series' titles, units and frequency against FRED itself, because the rows are permanent." Done the same day on each series' own page; the table is in [[fred]] "SPEC-0024 series against FRED's pages". No series is discontinued, no unit kind or frequency differed. 14 titles were shortened or reworded and the three exchange rates' units were reworded: the migration `20261226001500` now holds FRED's full titles and units (this replaces the line above on short titles), held by `tests/test_spec0024_fred_rows.py`. The short titles the pages show are unchanged. Undo: put the earlier titles back before the merge; after it the rows stay.
- 2026-12-26 — owner, 2026-12-26: an ECB data portal failure is a note, not a red run; ecbdata joins SOFT_SOURCES - this reverses the decision taken for the owner in the night of 25-26 December (the T4 line above). The owner's words: "Make a failure of the ECB data portal a note, not a red run: add ecbdata to SOFT_SOURCES; this is my word for it, record it." What it does: the failure is written to the run record and to the log as "ECB Data Portal: 1 of 1 series failed (a note, not a job failure): …", the run ends green, no email is sent, what was stored stays; a database error on its series still ends the run red, and so does a failure of FRED or of the ECB's exchange rates (source `ecb`), which did not join the list. As a soft source it may hold a run at most 20 seconds in all (`DATA_SECONDS`, `ingest/ecb.py`; the builder's number, the 60-second request limit stood before). [[ADR-0113-economy-sources-soft-failure-forecast-series-country-list]] decision 1 says "the ECB keep today's behaviour"; it is accepted and is not edited — this line is the record, as D-133 is for the Pension Fund. The test "an ECB failure stores nothing of it and everything else" (`tests/test_three_economies.py`), which asserted the red run, is replaced by cases that assert the note. Undo: take `ECB_DATA` out of `SOFT_SOURCES` in `ingest/__main__.py`.
- 2026-12-26 — owner, 2026-12-26: "That a viewer may read UK and Japan inflation is fine." The two IMF rows stay on the shareable source `imf`; no access rule is changed, and the pages that show them stay the owner's only (REQ-2405).
- 2026-12-26 — **the owner's order "New design for the whole site" changes the page and the place of this plan's three countries** ([the order, word for word](../../design/OWNER-ORDER-2026-12-26.md); "Record it there and in the plans that rely on them."): "Pull request 1: the tokens, the shared card, title and figure components, the font, the menu order. Do this before the three new country pages are built, so that they are born in the new look." Their place: "Economy's countries stand in one row to the right of the page title: Georgia, United States, Euro area, United Kingdom, Japan, Emerging Markets. A country without a page yet is not shown." Their page: "COUNTRY PAGES, one template - Row 1: four key figures side by side, small line beside the figure, the change in one line of words. - Row 2: the main chart two thirds, exchange rates in one card one third. - Then the rest of the data in the same cards, then news, then sources. - Nothing the pages show today may be lost: … A figure appears once on a page. No large empty areas." And: "Economy figures and exchange rates are neutral grey with their sign". This plan's sources and figures are not changed. The order's three pull requests are tasks D-179, D-180 and D-181 in `tasks/todo.md`; the template with all its countries is the second. This plan's own spec (SPEC-0024) is not reopened; the template's rules are SPEC-0018's, reopened the same day and waiting for the owner's approval. No box of this plan is ticked or unticked by this line.
- 2026-12-27 — **T2 and T3 are built in the order's new look and merged** (pull request #259, merge 7d8290d, `gates` green; the owner's night order of 2026-12-26, item 3), not as this plan's old page: there is no "More data" fold, and the tabs stand in the country row in the order's own order — Georgia, United States, Euro area, United Kingdom, Japan, Emerging Markets. Who sees them is unchanged (`"sees": "owner"`, `"why": "page"`; a viewer and an account without a role get "not found"). No box is ticked by this line: the owner's look, signed in, is not seen yet. The choices taken, each with its undo:
  - **Key figures, all three:** inflation on a year, the interest rate, the unemployment rate, real GDP growth on a year (REQ-2402's four, in its order). Undo: reorder `key` in `web/lib/economy/advanced-economy.ts`.
  - **Main chart, all three:** inflation against the interest rate over 10 years (REQ-2403's one chart); the euro area's also draws core inflation. The daily rates (the ECB's deposit facility rate, SONIA) are drawn as each month's average, Japan's monthly call money rate as stored. Undo: the `lines` of the same file.
  - **Exchange-rate card:** US dollars per euro (`DEXUSEU`), US dollars per pound (`DEXUSUK`), yen per US dollar (`DEXJPUS`, two decimals; the other two have four). The rate is no key figure and stands in no group: a figure appears once on a page.
  - **The rest of the data** — euro-area core inflation; the UK's and Japan's 10-year yield — is one card, "Inflation and interest rates". The template changes for it (`web/app/economy/CountryView.tsx`): where a page has an exchange-rate card, the figure cards of groups with no chart left stand under that card, in the same third beside the main chart. Georgia, the United States and the Emerging Markets pages draw as before (their tests are unchanged). Undo: take the `main && side` branch out of `DataRows`.
  - **Unemployment to one decimal, changing in percentage points:** said by the entry (`oneDecimal`, a new optional field of a tile in `web/lib/overview.ts`), not by the one-decimal list of `web/lib/headline.ts` that T2 names — that file is sent to the browser and may not name a series of a source that is not shareable. On the series' own page these three unemployment rates still show two decimals. Undo: drop the field from the three entries.
  - **The review's one point, fixed before the merge:** the monthly 10-year yields were read too few months back, so their small chart could be one point; they are now read 36 months back, with a test.
  - **The analysis cross-check of PLAN-0014** (`web/tests/country-analysis-figures.test.ts`) names these three pages as the ones without an analysis list and fails if a fourth appears. Undo: add their entries to `web/lib/economy/analysis.json`.
  - **The one existing check that is not an addition:** `web/e2e/menu.spec.ts` no longer lists "Euro area", "United Kingdom" and "Japan" among the entries without a page.
- 2026-12-27 (night, D-713; the owner's order: "Open boxes … Tick only what is really there, with its proof") — **T1 to T5 ticked after a read-only check against `main`.** T1: migration `20261226001500_spec0024_fred_series.sql` (#252), `tests/db/test_spec0024_series.py`, the daily run of 26 December stored all 15 series. T2: the three entries under `web/lib/economy/`, the owner-only rule in the page, `web/e2e/three-economies.spec.ts` (a viewer and a person with no role get "not found") and `web/tests/three-economies.test.tsx` (#259); its departures are in the line of 2026-12-27 above. T3: the three tabs in `web/lib/menu.json`, the three addresses in `web/e2e/outside-calls.spec.ts`, pictures in `docs/screens/new-look-2/`. T4: the ECB fixture, reader and migration `20261226001600_spec0024_ecb_data.sql`; T5: the IMF fixture, `tests/test_three_economies.py` and migration `20261226001700_spec0024_imf_series.sql`; the feeds run after the merge (51919353353) lost no source. **Still owed:** the owner's look at the three pages, signed in (§6 "Done when"), and T6 (the verifier on the plan, then the records).
- 2026-12-28 — **the owner's order of that day gives every country page a face (D-742): a photo band behind the title and a small flag beside the name.** It changes the country template this plan relies on, for all ten pages: the band is 200 px high from 640 px of width up and 120 px on a phone, and starts right under the header; the countries' row stands under the band at every width, no longer at the title's right as the order of 2026-12-26 had it, because the new order says "Never a photo or a flag behind figures, tables, charts or text". Flags stand in the title, in Economy's tabs (none on Emerging Markets) and in the row under Emerging Markets. Files, licences and checksums: [[country-photos-and-flags]]; checks: `web/tests/country-faces.test.tsx`, `web/e2e/country-faces.spec.ts`; pictures: `docs/screens/country-faces/`. Two existing checks follow the new place of the row (`web/e2e/country-template.spec.ts`, `web/e2e/menu.spec.ts`) and one counts the photo's credit line (`web/e2e/three-economies.spec.ts`).
