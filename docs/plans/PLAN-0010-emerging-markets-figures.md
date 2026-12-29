---
id: PLAN-0010
type: plan
title: Emerging Markets pages with figures — build plan for SPEC-0018 step B (Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan)
status: in-progress
created: 2026-12-23
updated: 2026-12-25
spec: "[[SPEC-0018-economy-emerging-markets]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0104-cross-request-data-cache]]"
  - "[[ADR-0113-economy-sources-soft-failure-forecast-series-country-list]]"
---

# PLAN-0010: Emerging Markets pages with figures (SPEC-0018 step B)

## 1. Approach

### Which part of the spec this is

[[SPEC-0018-economy-emerging-markets]] is built in steps A, B, B2, C, D (its §3). Step A's parts A1 (the menu) and
A2 (the page order) are [[PLAN-0005-menu-and-page-order]]; part A3 is postponed by the owner. **The next step in the
spec's order is step B — "Emerging Markets pages with figures"**: the tab "Emerging Markets" with its country row,
and five country pages with three key figures (inflation, growth, exchange rate) and "More data". This plan covers
step B and nothing else.

| Part of SPEC-0018 | Where it is planned |
|---|---|
| A1 the menu, A2 the page order | [[PLAN-0005-menu-and-page-order]] |
| **B — Emerging Markets pages with figures** (REQ-1803 its step-B half, REQ-1804, REQ-1805, REQ-1806, REQ-1807 for S1 and S3–S9, REQ-1814; AC-1804 – AC-1808, AC-1826, AC-1814 for the five pages) | **this plan** |
| A3 — a viewer's Georgia page (D-105) | **not planned** — postponed by the owner until viewers are invited |
| B2 — the policy rate from the five central banks' pages (REQ-1820; AC-1824, AC-1825) | **not planned** — the next plan after this one |
| C — country news with the filter (REQ-1808, REQ-1809; AC-1809, AC-1810) | **not planned** |
| D — "What is happening" with Generate (REQ-1810 – REQ-1813; AC-1811 – AC-1813, AC-1815, AC-1816), the task "each feed's terms on AI use", and the spec's ADRs 2, 3 and 4 | **not planned** |

After step B each of the five pages shows **no policy rate** (the owner's decision: none before B2), the line "No
country news in the last 30 days" in its news block (news is step C) and no "What is happening" block (step D).

### What must be true before the first task

1. **[[PLAN-0005-menu-and-page-order]] is finished — both of its pull requests merged.** This plan is written
   against the menu of pull request #176 (branch `menu-a1-2`, not merged when this was written): `web/lib/menu.json`
   is the one list, `web/lib/menu-list.ts` reads it on the server, `web/app/components/Menu.tsx` draws the tab rows,
   `web/lib/redirects.ts` is the redirect list, and `COUNTRIES` is Georgia, United States. It also needs PLAN-0005's
   PR 2 (the page order), which was **not built** when this was written: the entry's ordered list of key-figure
   candidates (`keyFigures`), the closed "More data" and the always-visible sources line are that plan's T8–T10. The
   names used below for those are PLAN-0005's words, not code that exists; T1 re-reads the merged code and a
   difference is a dated line under `## გადახრები`.
2. **[[ADR-0113-economy-sources-soft-failure-forecast-series-country-list]] is accepted** (`/approve adr 0113`) — the
   spec requires that decision "before step B".
3. **This plan is approved** (`/approve plan 0010`).

### How it is built — three pull requests

- **PR 1 — the figures are stored** (branch `em-figures-ingest`, T1–T5): one migration that only inserts registry
  rows, the readers for the eight sources, the "note, not a failure" class. Nothing on the site changes. The owner
  sees it in the daily run's public log.
- **PR 2 — the five pages** (branch `em-pages`, T6–T9), after PR 1's figures are on live: five entries on the one
  template, reachable at their addresses; a country with fewer than three figures the reader may see is "not found".
- **PR 3 — the tab and the country row** (branch `em-tab`, T10–T12): "Emerging Markets" in Economy's tabs, the
  second row with the countries, the two redirects, the one-country case, the access and cost sweep.

**One new ADR, proposed with this plan** ([[ADR-0113-economy-sources-soft-failure-forecast-series-country-list]]):
the soft-failure class, forecasts as series of their own, the country list stays in code. **One migration** (§4).
**No new secret, no key, no registration, no install, no AI call, no new workflow, no change to
`.github/workflows/ingest.yml`** (REQ-1807: "no change … beyond passing nothing new"). If a task finds it needs one
of these, it stops and the owner is told why.

### What the code looks like today

Read on 2026-12-23 at `main` a3696a1, and at `origin/menu-a1-2` for the menu:

- **The daily job.** `ingest/__main__.py` selects the registry rows of `FRED_SOURCES`, `GEORGIA_SOURCES`,
  `ECB_SOURCES` and `PRICE_SOURCES` and runs each through `ingest/job.py` `run`, one run record per series. A failed
  series joins `failed` unless its error starts with `fmp.PLAN_LIMIT` or `prices.SOFT_FAIL`; the last line returns 1
  when `failed` is not empty. Prices are fetched as one batch and handed to each series' run by `_price_fetch` — the
  pattern for a source that answers for five countries in one request. `ingest/georgia.py` `_get` waits 60 s and
  `_connect_guard` stops asking `pensions.ge` after one failed connection. A non-FRED fetcher returns a
  `ParsedSeries` of `Observation(date, value)`; an annual value is dated 1 January of its year and a monthly one the
  first of its month (`ingest/georgia.py` lines 277 and 332). `run` inserts a row only for a new date or a changed
  value, so a second run adds no duplicate.
- **The registry.** `core.sources` (id, name, terms_url, shareable, sharing_basis, sharing_decided) and `core.series`
  (id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url) — `supabase/migrations/20261128000200_core_and_markets.sql`.
  A viewer reads observations of shareable sources only (row-level security); **registry rows themselves are
  readable by every role** (policy `series_read_app`), so a series' credit line reaches a viewer unless the page
  leaves it out. A source id `worldbank` already exists — the World Bank's **Radar feed**, not shareable
  (`20261217000100_spec0013_radar_ai_schedule.sql` line 17) — so the World Bank's data needs an id of its own.
  Sharing is decided per source id, never per series.
- **The country pages.** `web/app/economy/[country]/page.tsx` matches the address against `COUNTRIES` before any
  read, draws the frame, then reads the entry's series with `cachedMany` and draws `CountryView.tsx`. A tile is
  built by `web/lib/overview.ts` `buildTile`: for a viewer and a source that is not shareable it returns an **empty
  tile with the note "This data is not available to viewers yet"**; its date is `formatPeriod(date, frequency)` —
  the period only, with no frequency word; "stale" is `isStale` against `stale_after_business_days`.
- **The menu** (`origin/menu-a1-2`). A tab of `web/lib/menu.json` is `href, name, sees, why, sources`; a tab is
  marked open only when the address **equals** its `href` (`AppNav.tsx`, `path === href`); `tests/db/test_menu_marks.py`
  compares each tab's mark with its sources' sharing flags; `web/tests/menu-list.test.tsx` requires Economy's tabs to
  equal `COUNTRY_TABS`, and `web/tests/economy-template.test.tsx` requires the country list to be exactly Georgia,
  United States. Both assertions change in this plan and are listed in their pull request.
- **Browser tests** run against demo data in `web/e2e/fake-supabase.ts`; `web/e2e/closes-calls.spec.ts` holds the
  limits on database reads (United States 5 cold, 1 warm; Georgia 16 cold, 1 warm).

Choices made where the spec leaves the "how" open are marked **hypothesis** in their task; each is checked by that
task's test. What the spec left open is in §9, with the owner's answers of 2026-12-25.

**The newsletter of 3 January comes first** (owner, 2026-12-25). Nothing may touch `newsletter.yml`, the newsletter's
guard, its reading or its migrations between 1 January 2027 12:00 UTC and the moment the owner has seen the automatic
issue of 3 January. This plan changes none of them. **One file needs care all the same:** T4 edits
`ingest/__main__.py`, which is also the entry point of the two-hourly feeds run (`python -m ingest --feeds-only`)
that stores the Radar items the newsletter reads — a fault at its start would stop those items. So the pull request
that holds T4 is merged no later than 30 December 2026 and counts as done only when a live feeds run after the merge
is seen green (reverted at once if it is not), or it waits until the owner has seen the issue of 3 January — never
between (found by the review of PLAN-0012, 2026-12-25).

## 2. Steps that need the owner by hand

**No secret and no click in Vercel or Supabase.** A merge to `main` deploys the site by itself, and a merged
migration is applied to the live database by the `migrate` workflow by itself (`.github/workflows/migrate.yml`, on a
push to `main` that touches `supabase/migrations/`).

| # | When | Where | What |
|---|---|---|---|
| H1 | before anything is built | the chat | `/approve adr 0113`, then `/approve plan 0010`. The questions of §9 are answered (2026-12-25: the recommendations). |
| H2 | — | — | **No separate step: the approval of this plan is the yes to the migration** (owner, 2026-12-25). Merging PR 1 adds 7 source rows and 30 series rows to the live database. They can never be removed again (the database is append-only and the owner's rule is "no delete"); if the work is taken back they stay, unused and unseen. The pull request shows the exact rows. |
| H3 | the morning after PR 1 is merged | GitHub → Actions → the latest "ingest prices" run → its log | The last lines read "economy sources: N ok, M unreachable" and name any that failed; each new series has a line with "rows added". Nothing to click — the 22:30 UTC run does it. (To see it sooner the owner may start `ingest` by hand with part `prices`; not needed.) The agent reads the same public log and reports it. |
| H4 | after PR 2 is merged and deployed | the live site, typed addresses | `/economy/kazakhstan` (and the four others): three figures in one line — inflation, growth, the currency per US dollar — each with its period and frequency; "No country news in the last 30 days"; a closed "More data" with the charts, unemployment and "IMF forecast" values; the sources line. No policy rate, no empty box. |
| H5 | after PR 3 is merged and deployed | the live site, computer and phone | Economy's tabs read Georgia · United States · Emerging Markets; Emerging Markets opens Kazakhstan with a second row of the five countries; nothing scrolls sideways on the phone. |

The owner's approval of this plan also covers one line in `design/DESIGN.md` "Navigation" describing the country row
(T12), as PLAN-0005's approval covered that section for the menu.

**Migrations of this plan** (all of them; the owner's approval of this plan is the yes to merge them on green):

- `supabase/migrations/<build date>000100_spec0018_emerging_markets_figures.sql` (T2, rows listed in §4) — 7 rows in
  `core.sources` and 30 in `core.series`, merged through the `migrate` workflow.

Not a manual step: no viewer is invited, so what a viewer sees is proved by tests only.

## 3. Tasks

Every task: the failing test first, then the code, one commit. `e2e -- <file>` means
`cd web && npm run --silent e2e -- <file>` — one file; never two browser runs at once (§5).

### PR 1 — the figures are stored (branch `em-figures-ingest`)

- [x] T1 — **Each source read once, its answer kept as a test file, and the three unread things read.** The merged code of PLAN-0005 is re-read first (§1). Then one request to each of S1, S3 – S9 exactly as SPEC-0018 §3 writes the address (S4 twice: `NY.GDP.MKTP.KD.ZG` and `SL.UEM.TOTL.ZS`), from the build machine, no key; each answer is saved under `tests/fixtures/economy/` in the form §9 question 4 settles (recommended: trimmed to the five countries and, for a bank's file, to its US-dollar entry). The spec's "checked first, or left out" items are read here: **the US dollar value in the Central Bank of Azerbaijan's file** (S9) and **S4's unemployment series** — the second also **from GitHub's runner**, which the first live run of T5 shows (a runner probe before that is not added: the failure is soft and the figure is then left out, REQ-1806). Also read and written down, because [[economy-central-asia-caucasus-sources]] does not hold them: how each source is asked for a span of dates (the check used `startPeriod` for the IMF and `mrv=4` for the World Bank); which answers the job's ordinary user agent gets (the check used a generic one; the IMF's *DataMapper* refuses a browser-like agent — it is not used here); the date each bank's file carries on a weekend. Results go, dated, into [[economy-central-asia-caucasus-sources]] (a new section "Re-checked for PLAN-0010"), not into this plan. **A figure whose check fails is left out of T2's rows and the owner is told** — if S9's value cannot be read, Azerbaijan has two key figures and no page until step B2 (SPEC-0018 §8). Failing test first: `tests/test_economy_sources.py` "the recorded answers are there" — fails while a fixture is missing, then checks each holds the five countries (or the US dollar) it should. (REQ-1804; SPEC-0018 §3 "Checked first", §10) — verify: `bash scripts/test.sh`; `bash .claude/hooks/py.sh tools/context_graph.py check docs/domain/economy-central-asia-caucasus-sources.md`
- [x] T2 — **The registry rows — one migration, inserts only.** `supabase/migrations/<build date>000100_spec0018_emerging_markets_figures.sql` (§4 lists every row): 7 sources with the sharing SPEC-0018 §3 proposes and the owner approved with the spec, and 30 series — per country: headline inflation year on year (IMF, monthly), real GDP growth (World Bank, annual), national currency per US dollar (its national bank, daily), unemployment (World Bank, annual, "modelled ILO estimate" in its title), and two IMF forecast series (GDP growth; inflation) as [[ADR-0113-economy-sources-soft-failure-forecast-series-country-list]] decision 4 records. No table, column, role, grant or policy changes. Failing test first: `tests/db/test_emerging_markets.py` (CI, migrated database) — the 7 sources exist with exactly these flags; the 30 series exist, each with a unit, a frequency, a positive stale rule and a credit line; a viewer reads observations of the IMF, the World Bank's data and the National Bank of Kazakhstan and **no row** of the four other banks; `ingest_writer` can insert an observation for each source; the existing `worldbank` Radar source is unchanged. `web/lib/menu.json` is not touched yet. **Merged on green; the plan's approval is the yes (H2).** (REQ-1804, REQ-1814; AC-1805 "source, unit, frequency") — verify: CI `gates` (database tests); the `migrate` workflow's dry run on the pull request
- [x] T3 — **The readers: an answer becomes dated values.** New `ingest/economy.py`, pure functions first, one per shape: the IMF's `CPI` answer (SDMX-ML: the year-on-year series per country); the World Bank's JSON (one indicator, five countries, a missing year skipped); the IMF's `WEO` answer (per country and indicator the flag `LATEST_ACTUAL_ANNUAL_DATA`; **only years after the flag are returned, as forecasts; a year at or before it is dropped** — actual GDP growth comes from the World Bank, SPEC-0018 §8); the five banks' rate files — Kazakhstan's XML, Uzbekistan's JSON, Kyrgyzstan's XML in windows-1251 with a decimal comma, Armenia's SOAP answer, Azerbaijan's XML — each returning the one US-dollar rate with the date the file gives. Anything unexpected refuses the whole answer (a missing country, a value that is not a number, a rate that is not positive, two USD entries), as `ingest/ecb.py` does. Failing tests first: `tests/test_economy_sources.py`, one case per source on T1's fixtures — period, value, and that the registry row of T2 carries the matching unit and frequency; "the Kyrgyz decimal comma" and "the Armenian SOAP answer" by name; "actual or forecast" — every year after the flag is a forecast and none at or before it; one garbage case per reader. (REQ-1804, REQ-1805; AC-1805, AC-1806 unit part) — verify: `bash scripts/test.sh`
- [x] T4 — **The daily run fetches them; a failure is a note.** `ingest/__main__.py`: `ECONOMY_SOURCES` joins the registry query; the IMF's two requests and the World Bank's two are made once per run and each series' run is handed its part (the pattern of `_price_fetch`); each bank is one request. Requests wait at most 25 s (**hypothesis**, the probe's limit; SPEC-0018 §7 leaves it to the plan), and after one failed connection a host is not asked again in the run (`_connect_guard` covers the seven hosts). A failed economy series is a note as [[ADR-0113-economy-sources-soft-failure-forecast-series-country-list]] decisions 1–3 say; the run's last lines add "economy sources: N ok, M unreachable: …". `--backfill`, `--basis-backfill`, `--feeds-only` do not fetch them (they select price series or feeds only — unchanged). The module's opening text is brought up to date. **The banks' rates are stored from the first run forward** (**hypothesis**, pending §9 question 2): a bank's file is asked for its latest day only, one request a day, as SPEC-0018 §7 counts. Failing tests first: new `tests/test_ingest_main.py` "an economy source's failure is a note" — one source cannot connect and one answers garbage: the others' figures are stored, the two are recorded as failed runs, the output names both, the host that could not connect is asked once, exit 0; "the same failure of a FRED series still exits 1"; "a database error on an economy series exits 1"; "a second run adds no duplicate"; "no policy rate is stored" (no series of the run has "policy" in its id or title). (REQ-1807; AC-1805 "no duplicate … no policy rate", AC-1808) — verify: `bash scripts/test.sh`
- [ ] T5 — **Show it and merge PR 1.** `critic-correctness` on T3–T4 (the parsers' refusals, the exit code), `critic-security` on T2 and T4 (what a viewer can read; nothing of an answer's body in the public log), then `verifier`; merge on green (the yes is the plan's approval, H2). The migration is applied by the `migrate` workflow; the next daily run stores the figures. **The owner can see it (H3):** the run's public log — the count line and one line per new series. The agent reads that log and records in `tasks/todo.md` which of the 30 series stored values, **which source the runner could not reach**, and whether World Bank unemployment answered from the runner (SPEC-0018 §10). A series that stored nothing is left out of PR 2's entries, and the owner is told which and why. (AC-1805, AC-1808 "what you will see") — verify: `verifier` → `VERDICT: pass`; CI `gates` green; the run's log lines quoted in the pull request of PR 2

### PR 2 — the five pages (branch `em-pages`, from `main` after PR 1's figures are on live)

- [x] T6 — **Five entries on the one template.** `web/lib/economy/` gets one entry per country (**hypothesis:** one small builder that takes a country's name, address, currency name and its six series ids and returns a `Country`, so the five cannot drift apart; the template still reads an entry and nothing else). Each: key-figure candidates in the spec's order — inflation, GDP growth, the currency per US dollar (the policy rate joins in B2); under "More data" — unemployment, the two "IMF forecast" figures, and one history chart per key figure; `news: null` (the one empty line, as United States has); credits of its own series. `COUNTRIES` becomes Georgia, United States, then Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan, the five marked as members of the group "emerging-markets" (a field of the entry; used by PR 3). Failing tests first: `web/tests/economy-template.test.tsx` — its list assertion becomes the seven in order; every entry is drawn by the same files; **a search of the template's files finds no country name and no comparison of an address or a name** (the five new names are added to the search); every series id of an entry exists in T2's migration text (the test reads the file) and no entry names a series twice. **The owner can see it** on the pull request's preview only with live figures, so the visible proof is T8's. (REQ-1801, REQ-1804; AC-1803 for the new entries) — verify: `npm --prefix web run test -- economy-template`
- [x] T7 — **Period with frequency; a forecast is labelled; a missing figure is left out.** Three abilities of the template, each a field of the entry and no branch on a country: (a) a figure can show its frequency after its period — "Nov 2026, monthly", "2025, annual", "22 Dec 2026, daily" — set for the five new entries (**hypothesis**, pending §9 question 3: United States and Georgia keep their recorded text); (b) a figure of a forecast series reads "IMF forecast 2027" beside its value, can never be a key-figure candidate (a unit test refuses an entry that lists one) and is never a line of a chart that also draws an actual; of a forecast series the page shows the first two years from the current calendar year on (**hypothesis**; the sketch in the spec shows "2026–2027" in December 2026); (c) for an entry marked "leave out what the reader may not see" — the five new ones; Georgia is not marked until part A3 — a figure that is not stored, or whose source is not shareable for a viewer, is **not drawn at all**: no tile, no dash, no note, no `/series/<id>` link, and its credit line is not in the sources line. A stored figure older than its stale rule keeps its place with the "stale" badge. Failing tests first: `web/tests/economy-template.test.tsx` — the three abilities on test-only entries; `web/e2e/fake-supabase.ts` gets demo sources, series and values for the five (with an owner-only exchange rate for Armenia and no fourth figure anywhere); `web/e2e/economy.spec.ts` "every figure has its period" (each figure on the five pages shows a period and a frequency; a forecast carries "IMF forecast", is not in the key line and is on no actual's chart line) and "a missing figure is left out" (Kazakhstan: three figures, no empty tile). (REQ-1805, REQ-1806; AC-1806 page part, AC-1807 first half) — verify: `npm --prefix web run test -- economy-template`; `e2e -- economy.spec.ts`
- [x] T8 — **Three figures or no page.** New `web/lib/economy/listed.ts`: for a reader, the countries of a group that have **at least three key figures stored and visible to that reader**, in the list's order — worked out from the same kept read the pages make (`cachedMany` on the group's key-figure series, kept per role by [[ADR-0104-cross-request-data-cache]]), so a warm visit adds no database read. `web/app/economy/[country]/page.tsx`: an address not in the list is still "not found" before any read (today's test stays); for a country of a group, the listed set is asked before the frame is drawn and a country not in it is "not found" — for the owner when fewer than three key figures are stored, for a viewer also when fewer than three are visible. **Hypothesis, said plainly:** the frame of these five pages therefore waits for one kept read (SPEC-0016 REQ-1606 has the frame first; an address that must answer "not found" cannot send a frame before it knows) — the two existing pages are not touched, and T11 measures it. Failing tests first: `web/e2e/economy.spec.ts` "an entry only when it has a page", its page part — with demo data where Kyrgyzstan has two key figures stored, `/economy/kyrgyzstan` and `/economy/france` answer "not found" (status 404) and the four others open; with Uzbekistan's third figure owner only, the owner's page has three figures and `/economy/uzbekistan` answers a viewer "not found"; every page a viewer can open has at least three key figures; "who sees what" extended — the answer a viewer gets for any of the five addresses (HTML and data stream) holds no value, no series id and no credit line of a source that is not shareable. (REQ-1803, REQ-1806, REQ-1814; AC-1804 page part, AC-1807) — verify: `e2e -- economy.spec.ts`; `e2e -- economy-numbers.spec.ts`
- [ ] T9 — **Show it and merge PR 2.** Screenshots of Kazakhstan and one owner-only-heavy country at 375 px and 1440 px, light and dark, "More data" closed and open; `critic-security` on T7–T8 (what reaches a viewer), `critic-correctness` on T8 (the three-figure count), then `verifier`; merge on green. **The owner can see it (H4)** at the five typed addresses. The pages have no tab yet — one deploy later they get it (PR 3); nothing links to them meanwhile. (AC-1804, AC-1806, AC-1807 "what you will see") — verify: `bash scripts/e2e.sh` (the whole suite, once); `bash .claude/hooks/py.sh tools/gates/gate.py`; `verifier` → `VERDICT: pass`; the owner's word

### PR 3 — the tab and the country row (branch `em-tab`, from `main` after PR 2)

- [x] T10 — **"Emerging Markets" in Economy's tabs.** One entry in `web/lib/menu.json`, in Economy's `tabs` after United States (the place PLAN-0005 names): address `/economy/emerging-markets`, seen by everyone, why `sources`, its sources the seven of T2. A tab entry may now name **the addresses that belong to it** (as a section already does with `owns`), and the tab row marks a tab open on those addresses too — today it is open only where the address equals its own (`AppNav.tsx`). That is a small change to the code that draws the tab row, not only a line in the list: PLAN-0005's "one line" held for a tab that is one page, and this tab is five. Economy's tabs are then "every country outside a group, then one tab per group". Failing tests first: `web/tests/menu-list.test.tsx` — its assertion "Economy's tabs equal the country list" becomes that rule; a test-only tab with two owned addresses is open on both and on no other, in the header's row and with no other drawing code changed; `tests/db/test_menu_marks.py` passes with the new entry (it has shareable sources: the IMF, the World Bank's data, the National Bank of Kazakhstan); `web/e2e/menu.spec.ts` "five sections…" — Economy reads Georgia · United States · Emerging Markets for the owner, with no entry for the Euro area, the United Kingdom or Japan, and the tab is open on `/economy/armenia`. (REQ-1803, REQ-1815; AC-1804 "the tabs are …") — verify: `npm --prefix web run test -- menu-list`; `e2e -- menu.spec.ts`
- [x] T11 — **The country row, the two redirects, one country and no row.** `/economy/emerging-markets` answers with a **temporary** redirect to the reader's first listed country (T8's function) and "not found" for a reader with none; `/economy` still leads to Georgia. On a country of a group the page draws, under Economy's tabs, a second row of the reader's listed countries in the list's order, by the existing tab-row look and overflow rule (SPEC-0016 REQ-1625), each at least 44 px high on a phone, the open one marked; **a reader with exactly one listed country gets no row** and reads the country's name in the page's title. Failing tests first: `web/e2e/economy.spec.ts` "an entry only when it has a page", completed — the row lists the four countries and not Kyrgyzstan; `/economy` and `/economy/emerging-markets` redirect temporarily to Georgia and Kazakhstan; the viewer's row does not list Uzbekistan; "one country, no row" — a viewer whose only country is Kazakhstan lands on Kazakhstan's page with no country row and its name in the title, the owner sees the row of five; at 375 px nothing is cut off and the page does not scroll sideways. (REQ-1803; AC-1804, AC-1826) — verify: `e2e -- economy.spec.ts`
- [ ] T12 — **Same access, same cost; show it and merge PR 3.** `web/e2e/outside-calls.spec.ts` opens the five pages and `/economy/emerging-markets` as owner and as viewer (no outside call; signed out → the login); `web/e2e/closes-calls.spec.ts` gets the five pages with **limits set from the measured counts and written, dated, under `## გადახრები`** — none above Georgia's 16 cold and 1 warm, and the existing pages' limits unchanged; `web/e2e/js-budget.spec.ts` unchanged (the budget is not raised); `cache.spec.ts`, `skeleton.spec.ts`, `nav-look.spec.ts`, `nav-interaction.spec.ts` (tap areas of the country row), `today.spec.ts` (the home page's quick links list the new tab) green. `design/DESIGN.md` "Navigation" gets one line on the country row. `tasks/todo.md` records that step B is done and that B2 is the next plan. Screenshots of the row at 375 px and 1440 px, light and dark; `critic-security`, then `verifier`; merge on green; then the owner's look (H5). (REQ-1814; AC-1814 for the five pages; AC-1804, AC-1826 "what you will see") — verify: `bash scripts/e2e.sh`; `bash .claude/hooks/py.sh tools/gates/gate.py`; `verifier` → `VERDICT: pass`; the owner's word

### Trace

Requirements: REQ-1803 (its step-B half) → T8, T10, T11 · REQ-1804 → T1, T2, T3, T6 · REQ-1805 → T3, T7 · REQ-1806 →
T7, T8 · REQ-1807 (S1, S3–S9) → T4 · REQ-1814 → T2, T8, T12 · REQ-1801 (the one template, for the new entries) → T6 ·
REQ-1815 (the list gains a tab) → T10.

| Criterion | Where |
|---|---|
| AC-1804 | T8 (the pages and "not found"), T10 (the tabs), T11 (the row and the redirects) |
| AC-1805 | T1 (the recorded answers), T2 (the rows), T3 (each source), T4 (no duplicate, no policy rate) |
| AC-1806 | T3 (actual or forecast), T7 (the label, the period and frequency) |
| AC-1807 | T7 (a missing figure is left out), T8 (a viewer's answer) |
| AC-1808 | T4 |
| AC-1826 | T11 |
| AC-1814 | T12, for the five pages and the group's address |
| AC-1803 | T6, for the new entries (the criterion itself is PLAN-0005's) |
| AC-1824, AC-1825 · AC-1809, AC-1810 · AC-1811 – AC-1813, AC-1815, AC-1816 · AC-1823 | out — steps B2, C, D and part A3 |

Measures: none of M-001 – M-004 is first measured in step B; M-001 (the "before" record of the two existing pages)
must stay at 100 % — T7's choice to leave their text alone and T12's full run keep it so.

## 4. The migration (written in T2 — none is written with this plan)

Checked against `supabase/migrations/` on 2026-12-23: the newest file is `20261224000200_spec0019_newsletter_schedule.sql`;
no file there holds a source or a series for any of the five countries, the IMF, or World Bank data. The new file's
date is the build day's and later than every file then on `main` (other open branches may add migrations first).
**Inserts only** into `core.sources` and `core.series`. Ids are for ever — a registry row cannot be removed — so they
are proposed here for the owner to see:

| Source id | Name | Shareable | Basis (SPEC-0018 §3, approved 2026-12-22) |
|---|---|---|---|
| `imf` | International Monetary Fund | yes | S1, S3 — may "publish, distribute, and use Data" with attribution |
| `wbdata` | The World Bank — Open Data | yes | S4 — CC BY 4.0; a new id because `worldbank` is the Radar's feed and is not shareable |
| `nbk` | National Bank of Kazakhstan | yes | S5 — "freely, free of charge … with reference to the source" |
| `cbu` | Central Bank of Uzbekistan | no | S6 — terms not found |
| `nbkr` | National Bank of the Kyrgyz Republic | no | S7 — terms not found |
| `cba` | Central Bank of Armenia | no | S8 — terms not found |
| `cbar` | Central Bank of Azerbaijan | no | S9 — terms not found |

| Series, per country (`KAZ`, `UZB`, `KGZ`, `ARM`, `AZE`) | Source | Frequency | Stale after (business days) |
|---|---|---|---|
| `IMFCPIYOY<ISO>` — headline inflation, year on year | `imf` | Monthly | §9 question 1 (recommended 90) |
| `WBGDPGROWTH<ISO>` — real GDP growth | `wbdata` | Annual | §9 question 1 (recommended 650) |
| `WBUNEMP<ISO>` — unemployment, modelled ILO estimate | `wbdata` | Annual | as GDP growth |
| `IMFWEOGDPF<ISO>` — IMF forecast, real GDP growth | `imf` | Annual | as GDP growth (a forecast is not judged stale by the page) |
| `IMFWEOCPIF<ISO>` — IMF forecast, inflation, period average | `imf` | Annual | as GDP growth |
| `NBKKZTUSD`, `CBUUZSUSD`, `NBKRKGSUSD`, `CBAAMDUSD`, `CBARAZNUSD` — national currency per US dollar | its bank | Daily | 3, as the lari's rate has today |

Credit lines (SPEC-0018 §7): "Source: International Monetary Fund, Consumer Price Index" / "…, World Economic
Outlook"; "Source: The World Bank (CC BY 4.0)"; "Source: <the bank's name>". The exact titles and definitions are
T2's, taken from T1's answers.

**A note for step B2, so it is not met late:** sharing is per source id, and Kazakhstan's policy rate must be owner
only (the owner's decision) while its exchange rate is shareable — so the policy-rate page of the National Bank of
Kazakhstan will need a source id of its own in B2's migration; `nbk` must not be reused for it.

**How it reaches live:** merged to `main`, the `migrate` workflow applies it. No write to the live database is made
by hand or by the agent. **Rollback:** none for the rows (§7).

## 5. Gates, tests and evals

- Must be green before each merge: `bash .claude/hooks/py.sh tools/gates/gate.py` (graph, json, toml, python, shell,
  eol, secrets, instructions, tasks, budget, lint, unit, e2e) and the pull request's CI `gates`, which also runs the
  database tests and the drill; for PR 1 also the `migrate` workflow's dry run. Each pull request passes by itself.
- Added: unit, database and browser tests only — `tests/test_economy_sources.py`, `tests/test_ingest_main.py`,
  `tests/db/test_emerging_markets.py`, and new cases in `web/tests/economy-template.test.tsx`,
  `web/tests/menu-list.test.tsx`, `web/e2e/economy.spec.ts`, `web/e2e/menu.spec.ts`, `web/e2e/closes-calls.spec.ts`,
  `web/e2e/outside-calls.spec.ts`. No new gate, so no new drill case. No threshold is lowered; the page JavaScript
  budget is not raised; a limit that does not hold is a question to the owner.
- Assertions that change, each listed in its pull request: the country list in `economy-template.test.tsx` (two →
  seven); "Economy's tabs equal the country list" in `menu-list.test.tsx`; Economy's tab names in `menu.spec.ts`.
  The "before" record `web/tests/fixtures/economy-before.json` is not touched.
- **Browser tests: one run at a time** on the owner's computer (P-014). One file while working; the whole suite
  once per pull request and again in CI.
- No install, no `npx` typed by the agent, no database access but the local test database CI starts. "No delete of
  any kind" holds: no file and no row is removed by any task.
- The outside requests of T1 are the only ones the agent makes: public addresses, no key, nothing about the owner or
  the project in them.

## 6. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]], stage I): Sonnet 5.5 writes the code, Opus 5.5 checks it, at most 2 rounds per task — only if `orchestration/config.toml` has `enabled = true`. Whether or not it is: each pull request is built by a fresh subagent with a 90-minute limit (P-013); the critic lenses named in T5, T9 and T12 run before each merge, and the `verifier` runs the gates.

## 7. Risks and rollback

**Rollback, PR 3:** `git revert` of its merge — the tab and the row go; the five pages stay reachable by address.
**Rollback, PR 2:** `git revert` — the five addresses are "not found" again; nothing else depends on them.
**Rollback, PR 1:** `git revert` of the code stops the fetching and restores the old exit-code rule. **The migration
cannot be taken back:** its 7 source rows, 30 series rows and every stored value stay in the live database
(append-only, [[ADR-0101-data-and-access-model]]; the owner's "no delete"). They are harmless — no page reads them
after the revert — but they are there for good, which is why H2 says so before the plan is approved.

| Risk | Mitigation | Rollback |
|---|---|---|
| A wrong value is stored (a parser misreads a file) and can never be removed | Parsers refuse anything unexpected (T3); fixtures are real answers; a corrected value is stored as a newer version and is the one shown (`observations_latest`) | a later run stores the right value; the wrong one stays in history |
| A source's bad day goes unnoticed — nobody is emailed | The log's count line names it; the figure turns "stale"; §9 question 5 asks whether a long outage should turn the run red | — |
| Kyrgyzstan's inflation (June 2026 at the source check) and others months old show "stale" on day one | That is the truth of the source; the threshold is §9 question 1; the period is always shown | — |
| Azerbaijan's US-dollar value was never read in the source check | T1 reads it first; if it fails, Azerbaijan has two figures and no page until B2, and the owner is told (SPEC-0018 §8) | — |
| World Bank unemployment was never probed from GitHub's runner; the host timed out on about half the requests from the owner's machine | It is under "More data", not a key figure; a failure is a note; T5 records what the runner got | — |
| The frame of the five pages waits for one read before it is drawn (T8) | A kept read, shared with the page's own; measured in T12; the two existing pages are untouched | `git revert` of PR 2 |
| A viewer receives the id or credit line of an owner-only bank (registry rows are readable by every role) | T7 leaves the figure and its credit out of what is drawn; T8 searches a viewer's raw answer for ids, values and credit lines | `git revert` of PR 2 |
| The menu's mark for the new tab is static ("everyone") while "has a country" depends on stored data | The tab ships only after the figures are on live (PR 3 after PR 1 and PR 2); once stored a figure stays stored; the database test catches a changed sharing flag; a wrong mark can only show a tab that leads to "not found", never widen access | `git revert` of PR 3 |
| The exchange-rate charts are nearly empty at first (values are stored from the first run on) | §9 question 2; the chart's caption names its first date | — |
| A bank's rate file sits in the public repository as a test file though its terms were not found | §9 question 4; recommended: only its US-dollar entry of one day | — |
| A bank objects to a daily scripted read of its rate file | One request a day per bank, no loop, the job's ordinary user agent (SPEC-0018 §7); four of five are owner only; one line in the list removes a source from the run | remove the source from `ECONOMY_SOURCES` |
| PLAN-0005's PR 2 lands with other names than this plan uses | T1 re-reads the merged code first; differences go under `## გადახრები` | — |
| Seven more hosts lengthen the daily run | 25 s per request and one try per host: at most about three minutes on the worst day, within SPEC-0018 §7's "a few minutes" | — |

**Not verified** (said plainly):

- Nothing was run for this plan: no test, no browser test, no request to any source. Statements about the code were
  read from the files at `main` a3696a1 and `origin/menu-a1-2`; statements about a source are those of
  [[economy-central-asia-caucasus-sources]] (checked 2026-12-22) and SPEC-0018 §3, re-read in T1.
- PLAN-0005's PR 2 (the page order) did not exist as code; its shape is taken from that plan's text.
- The US dollar value in the Central Bank of Azerbaijan's file; World Bank unemployment from the runner; how each
  source is asked for a span of dates; what the job's user agent is answered; the publication rhythm of the IMF's
  monthly CPI per country (the source check holds only each country's newest period) — all T1's.
- That an awaited read before the frame still answers a real 404 status in this site's setup — T8's test decides.
- Whether the tab row's look carries a second row at 375 px without crowding — T11 measures.
- The live database's sharing flags and whether the live `core.sources` already holds an id this plan proposes: the
  migrations on `main` hold none of the seven; the `migrate` dry run on the pull request is the check.
- Request limits of the IMF, the World Bank and the banks (not found in the source check).

## 8. Done when

Every task is ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has seen the result with their own eyes.

## 9. The questions put to the owner — answered on 2026-12-25

The owner's words: "Emerging Markets step B: ADR-0113 and PLAN-0010, with your recommended answers." The answers:

1. Stale after: inflation 90 business days, annual figures 650, exchange rates 3.
2. Exchange rates are stored from the first run forward; no history is fetched.
3. The frequency word on the five new pages only; United States and Georgia are unchanged.
4. Test copies of the banks' files keep the real shape with only the US-dollar entry of one day.
5. A failing source is a note only for the first month on live; then the owner decides with the run logs in hand.
6. The source and series names stand as listed in §4.

The questions as they were offered:

1. **When does a figure get the "stale" badge?** The spec says a figure "older than the registry's stale rule" is
   marked, but sets no number for the new sources. At the source check the IMF's monthly inflation was 1 month old
   for Kazakhstan, 3 months for Uzbekistan, Armenia and Azerbaijan, 6 for Kyrgyzstan; the World Bank's newest annual
   value was 2025. *Recommendation:* inflation — stale after about four months (90 business days from the month's
   first day), so the usual three-month lag carries no badge and Kyrgyzstan's six-month-old figure does; annual
   figures — stale when the newest year is more than about two and a half years back (650 business days), so "2025"
   is not stale until mid-2027; exchange rates — 3 business days, as the lari's today. *Why:* with Georgia's own
   numbers (60 and 400) four of five inflation figures and every annual figure would carry the badge on the first
   day, and a badge that is always on says nothing.
2. **The exchange rates' history.** The banks' files give the latest day; older days would need one request per day
   and bank. *Recommendation:* store from the first run on and let the chart grow; its caption says since when.
   *Why:* one request a day per bank is what the spec counts, needs no source the spec does not list, and is the
   gentlest on banks whose terms were not found. The alternatives: fetch about a year back once (some 250 requests
   per bank where the bank allows a date; Kyrgyzstan's file has no date form at all), or use the IMF's monthly
   exchange-rate series as history — a source row SPEC-0018 does not list, so it would be the owner's new yes.
3. **"Nov 2026, monthly" — on the five new pages only, or on United States and Georgia too?** REQ-1805 says "every
   figure on a country page"; AC-1806 tests "the five pages"; and AC-1801 requires the two existing pages' text to
   stay as recorded. *Recommendation:* the five new pages only, now. *Why:* adding the frequency word to the two
   existing pages changes text the approved "before" record holds; it can follow as a small change with the owner's
   yes to a new record.
4. **Test copies of the four banks' rate files in the public repository.** AC-1805 asks for "recorded answers …
   taken once from the real addresses"; the terms of the banks of Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan were
   not found, and the repository is public. *Recommendation:* keep each file's real shape but only its US-dollar
   entry for one day — one published number per bank. *Why:* it still proves the parser on the real format, and
   puts the least of an owner-only source in public. The alternative — made-up numbers in the real shape — is safer
   still but is not "the real answer" the criterion names.
5. **Should a source that has failed many days in a row turn the daily run red?** The spec marks "a failure is a
   note, nobody is emailed" as Claude's hypothesis and says "the owner may prefer a red run after N days".
   *Recommendation:* notes only for the first month on live, then decide with the run logs in hand. *Why:* a red run
   also holds up nothing else, but it emails the owner every day of an outage nobody here can fix; the badge and the
   log line already say it.
6. **The names of the seven sources and thirty series (§4).** They can never be renamed or removed once on live.
   *Recommendation:* as listed. *Why:* they follow the existing pattern (source, what, country code); the owner need
   only object if a name reads wrongly.

## გადახრები

(Deviations — the heading stays in Georgian: the guard allows edits of an approved plan under it. Added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)

- 2026-12-25 — page order, the owner's word: key figures, all the data open, news, sources, the calendar line last; there is no "More data" fold. Wherever this plan says "More data", read "the data, open on the page"; the owner's words are in the deviations of [[PLAN-0005-menu-and-page-order]].
- 2026-12-25 — added to this plan by the owner (D-133): the Pension Fund's daily fetch returns together with the soft failure of [[ADR-0113-economy-sources-soft-failure-forecast-series-country-list]], on the owner's four conditions: "a failure of this one source must not turn the run red, must not send an email, and must cost at most a few seconds. It must still be written in the run's log." And: "A failure of any other source still turns the run red." Until then its page shows the stored rows with their dates, and `pfg` stays out of `GEORGIA_SOURCES`.
- 2026-12-25 — T1: the Central Bank of Armenia did not accept a connection from the build machine (three tries, 21–22 s each), so there is no recorded answer to build a reader on. By this plan's own rule ("a figure whose check fails is left out of T2's rows and the owner is told") the dram's rate is left out: 6 sources and 29 series instead of 7 and 30. Armenia then has two key figures and no page until the rate is added by a later migration.
- 2026-12-25 — T1: the verify command of T1, T3 and T4 is the whole unit suite; the builder ran the task's own test files, and the whole suite runs in the pull request's CI. A box is ticked only after that is green.
- 2026-12-25 — T4: what a run may store is no longer always "up to today (UTC)" for these series. The Kyrgyz file carries the next day's date by the afternoon and the run starts at 22:30 UTC, so the old rule would have dropped that rate on almost every working day without a word; a rate is now kept up to today's date in the bank's own country, and a forecast for the ten years to come. The IMF's and the World Bank's figures are compared over the whole history each run, because a yearly value is dated 1 January and the usual 400-day window would miss one published late.
- 2026-12-25 — T4: the economy sources and the Pension Fund are asked after every other series, so a slow one holds up nothing else. The 25 seconds are a limit on the whole request, not on each read.
- 2026-12-25 — T4, D-133: the Pension Fund's seven series together may hold a run at most 6 seconds; when they are used up the rest fail at once. To fit a healthy answer into that, a later run reads the four newest monthly news items instead of about thirteen (the older months are stored). `tests/test_pension_fund_out.py` changed: "the Fund is never asked" and "no series id leads to the unhooked reader" are replaced by the owner's four conditions; "a failure of any other source still exits 1" stays, with the Fund failing beside it. No workflow file changed.
- 2026-12-25 — for the owner, said plainly: by [[ADR-0113-economy-sources-soft-failure-forecast-series-country-list]] the six new economy sources are soft like the Pension Fund — when one cannot be reached or its answer is refused (a rate more than 30 % from the last stored one included), that is a note in the run's log, the run stays green and no email comes; every OLDER source (National Bank of Georgia, Geostat, FRED, the European Central Bank's rates, prices) keeps its rule: a failure still turns the run red, except the price of a ticker that neither supplier could give, a note since 2026-11-29. A fault in our own code that reads one of the six also turns it red.
- 2026-12-25 — T6: an entry's groups are named by source, as Georgia's are (International Monetary Fund, World Bank, the country's central bank, IMF forecasts), because the key line names each figure's group as its source. The mark beside the title is the overview's: no cell of it belongs to these countries. T6 and the template half of T7 are one commit: the forecast figures cannot be drawn honestly without their label.
- 2026-12-25 — T7: a forecast reads "IMF forecast 2027, annual" and is a tile of its own for this year and for the next, without a change or a 1-year line. The percentages of the IMF and the World Bank are shown to one decimal; the tenge's and the soum's rates to two, as their banks publish them.
- 2026-12-25 — T7, T8: the browser checks of the five pages are in a file of their own, `web/e2e/economy-group.spec.ts` (their demo numbers are switched on for that file alone), so `economy.spec.ts` with its record of the older pages is untouched. In the demo data Armenia is the country with two key figures, as on live; the plan's text had Kyrgyzstan.
- 2026-12-25 — T8: "not found" on these addresses is the site's "not found" page with the request not to be indexed, but the answer's status is 200, not 404: this site sends its frame before a page is known, as `/economy/france` and an unknown `/series/<id>` do today. Section 7's open point is thereby answered.
- 2026-12-25 — T10: the tab's sources are six, not seven: the Central Bank of Armenia is not in the registry (T1). The five addresses the tab owns are in the menu every reader's page holds, a viewer's too; they are names of countries, not figures.
- 2026-12-25 — T11: with today's sharing flags a viewer's only country is Kazakhstan, so "one country, no row" is checked on the demo data as it is. `/economy/emerging-markets` answers a reader without a country with a real 404, as the bare addresses of the sections do.
- 2026-12-25 — T12: database reads per page, measured on the demo data: the first country opened 14 cold (it also reads which countries the reader has), each other 7, every one 1 warm; these are the limits in `web/e2e/closes-calls.spec.ts`. Armenia, which has no page, is not in that list. On a phone Economy's three tabs no longer fit one screen, so the row scrolls sideways with its arrow, by the existing rule.
- 2026-12-26 — the pages (#215) and the tab (#223) are brought together on `main` as #243, with the country news (#231): #215 had come into conflict with `main` and could not be updated, and the other two stood on it. The home page's list of links, which T10 and T11 had extended, is gone since #222, so that part of their tests is not carried over. The scan of the browser's code (D-147) found four fund names in Today's comparison chart, on `main` since #222; no line was added to its list: the names moved to `web/lib/compare-funds.ts`, which only the server reads.
- 2026-12-26 — **the owner's order "New design for the whole site" changes the page this plan's five countries are drawn on** ([the order, word for word](../../design/OWNER-ORDER-2026-12-26.md); "Record it there and in the plans that rely on them."): "COUNTRY PAGES, one template - Row 1: four key figures side by side, small line beside the figure, the change in one line of words. - Row 2: the main chart two thirds, exchange rates in one card one third. - Then the rest of the data in the same cards, then news, then sources. - Nothing the pages show today may be lost: every figure, chart, date, "stale" mark, link to the series page and source stays. A figure appears once on a page. No large empty areas." And the tab's place: "Economy's countries stand in one row to the right of the page title: Georgia, United States, Euro area, United Kingdom, Japan, Emerging Markets. A country without a page yet is not shown. Emerging Markets keeps its second row." And the colour of a change: "Economy figures and exchange rates are neutral grey with their sign". This plan's figures, sources, sharing and the three-figure rule are not changed. The template is rebuilt in the order's pull request 2 (the three are tasks D-179, D-180 and D-181 in `tasks/todo.md`). SPEC-0018 was reopened the same day (REQ-1801, REQ-1802, REQ-1803; its §9a holds the points the order leaves open, among them a country with three key figures) and waits for the owner's approval. No box of this plan is ticked or unticked by this line.
- 2026-12-28 — boxes ticked after the fact, each with its proof on `main` (the owner's order of the day, D-730): T1 to T4 — #214 (f75b62c), Armenia's rate with #265; T6, T7, T8, T10, T11 — #243 (b81798a). Left open: T5 (merged and running, but no review or `verifier` pass is recorded and the result series by series is not written down), T9 and T12 (merged; the owner's look and a `verifier` pass).
- 2026-12-26 — the dram's rate (D-144; the owner, 2026-12-26: "Read it if the bank's own terms and robots.txt allow it, so that the page opens"). The bank publishes no `robots.txt` and its terms of use forbid no reading (quoted in [[economy-central-asia-caucasus-sources]], "Re-checked for D-144"). **The address is not the one of T1:** the bank's rates service (`api.cba.am`) again did not accept a connection from the build machine (two more tries), so there is still no recorded answer of it; the rate is read from the bank's home page, `https://www.cba.am/en/`, which shows the same US-dollar rate with the day it was updated and is already asked once a day for the policy rate (PLAN-0012) — one request serves both. The rows are this plan's own of section 4 (`cba`, owner only; `CBAAMDUSD`, Daily, stale rule 3) in a migration of their own, `20261226002300_spec0018_armenia_rate.sql`: 7 sources and 30 series now. `terms_url` is the terms page, which T2's wording "terms not found" did not know. The tab's sources are seven (T10), Armenia has three key figures and its page (T7, T8), and `web/e2e/closes-calls.spec.ts` holds it to its neighbours' limits (T12: not measured on the build machine, where the browser checks could not run). Undo: `git revert` of the change stops the reading and takes the page away again; the two registry rows and stored values stay (append-only).
