---
id: PLAN-0015
type: plan
title: "Economy — Euro area, United Kingdom and Japan"
status: draft
created: 2026-12-25
updated: 2026-12-25
spec: "[[SPEC-0024-economy-euro-area-uk-japan]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
---

# PLAN-0015: Economy — Euro area, United Kingdom and Japan

## 1. Approach

Registry rows first (FRED series are fetched by the daily run with no new code), then three country entries on the
existing template, then the two readers FRED cannot replace (the ECB's unemployment rate; the IMF's CPI for GBR and
JPN). No new source row, no new table, policy, key or package. No ADR: a registry row is not a hard-to-reverse
decision that [[ADR-0101-data-and-access-model]] does not cover.

**Before T1.** `main` holds pull request #188 (page order) and PLAN-0010's work: the `imf` source row and reader,
and the template's "a missing figure is left out" and period-with-frequency. Read the merged code first. If PLAN-0010
is not merged, T1–T3 are still built (with the template as it is then) and T4 waits; record it in `tasks/todo.md`.

**Build rules.** Tests first; one task per commit; small pull requests, each green alone. Full checks run in CI only;
locally only the task's own test files. One review round per pull request, a second only for a high finding or for
access rights, migrations or secrets. No `npx`, no new install. Pictures only for a page whose look changed, one per
width and theme. A blocked task never stops the rest.

**The newsletter of 3 January.** Nothing here touches `newsletter.yml`, its guard, its reading or its migrations. A
pull request that touches `ingest/__main__.py` or `ingest/feeds.py` is merged no later than **30 December 2026** and
counts only when a live feeds run after it is green **and** its Radar sources' log lines read "success" as before;
otherwise it waits until the owner has seen the issue of 3 January. **Claude's recommendation, taken on the owner's
word of 2026-12-25:** nothing of this plan is merged between 1 January 12:00 UTC and that moment; why: the safer
reading of "protect above everything"; undo: merge sooner on the owner's word.

| Task | Touches `ingest/__main__.py` or `ingest/feeds.py`? |
|---|---|
| T1, T2, T3, T5 | no |
| T4 | **yes** (`__main__.py`); `feeds.py` no |

## 2. Tasks

### PR 1 — the FRED rows

- [ ] T1 — Migration of the 15 FRED rows (§3 table), with a failing `tests/db` test first: the rows exist with their
  source, unit, frequency and stale threshold; a viewer reads observations of the three `DEXUS…`/`DEXJPUS` rows only
  (REQ-2404, REQ-2405, REQ-2407; AC-2405) — verify: the new test file alone with the database tests' runner, then
  CI "gates" and the `migrate` dry run.

### PR 2 — the three pages (the owner can see them)

- [ ] T2 — Three entries `web/lib/economy/euro-area.ts`, `united-kingdom.ts`, `japan.ts`, listed in `countries.ts`,
  owner-only (not found for a viewer), with the labels of REQ-2402, "change on a year" for quarterly GDP (a failing
  unit test on quarterly input first) and the one-decimal list of `web/lib/headline.ts` for the percentages published
  to one decimal; demo data gains the series (REQ-2401–REQ-2405; AC-2401, AC-2402, AC-2404, AC-2405) — verify: the
  unit test files of the entries, `buildTile` and the template; CI "gates".
- [ ] T3 — The three tabs in `web/lib/menu.json` after Emerging Markets, `"sees": "owner"`, `"why": "page"`
  (REQ-2405, REQ-2406; AC-2405, AC-2406, AC-2407) — verify: `web/tests/menu-list.test.tsx` locally; CI "gates";
  pictures of the three pages at 375 px and 1440 px, light and dark. **The owner sees:** the three tabs on the live
  site (UK and Japan without inflation and the euro area without unemployment until T4).

### PR 3 — the two other sources

- [ ] T4 — Record one answer of each request as a fixture; failing tests first; the ECB unemployment reader in
  `ingest/ecb.py` (its own series id shape, so the exchange-rate reader is unchanged), GBR and JPN added to the IMF
  CPI request, the routing in `ingest/__main__.py`, **and in the same pull request** the migration of the 3 rows —
  a row without its reader would break the daily run; `tests/db` for the job, with a second-run and a revised-value case; the existing newsletter and Radar tests pass
  unchanged (REQ-2402, REQ-2407; AC-2403, AC-2408) — verify:
  the reader and job test files; CI "gates"; after the merge a live feeds run green with the Radar lines "success",
  then the daily run's log shows the three series with rows.

### Close

- [ ] T5 — `verifier`, tick the boxes, record in `tasks/todo.md` and `progress.md` inside the last pull request
  (M-2403) — verify: `bash .claude/hooks/py.sh tools/context_graph.py check docs/plans/PLAN-0015-economy-euro-area-uk-japan.md`.

## 3. Gates, tests and evals

### Migrations — the approval of this plan is the yes to merge them on green

| Migration (`supabase/migrations/<build date>…`) | Rows added to the live database for good | Sharing |
|---|---|---|
| `…_spec0024_fred_series.sql` (T1) — inserts into `core.series` only | on `fred`: `DEXUSEU`, `DEXUSUK`, `DEXJPUS` | shareable (the row's existing mark) |
| | on `fred-third-party`: `CP0000EZCCM086NEST`, `00XEFDEZCCM086NEST`, `ECBDFR`, `CLVMNACSCAB1GQEA`, `IUDSOIA`, `LRHUTTTTGBM156S`, `NGDPRSAXDCGBQ`, `IRLTLT01GBM156N`, `IRSTCI01JPM156N`, `LRHUTTTTJPM156S`, `JPNRGDPEXP`, `IRLTLT01JPM156N` | owner-only |
| `…_spec0024_ecb_imf_series.sql` (T4) — inserts into `core.series` only | on `imf` (added by PLAN-0010): `IMFCPIYOYGBR`, `IMFCPIYOYJPN` | shareable (the row's mark) |
| | on `ecb`: `ECBUNEMPEA` | owner-only |

No `core.sources` row is added or changed. 15 + 3 = 18 `core.series` rows; with their observations they can never be
removed (append-only).

Stale after, in business days (**hypothesis**, from each publisher's rhythm): `ECBDFR` 2; `IUDSOIA` 3; the three
exchange rates 8 (H.10 is published weekly); inflation from FRED and the monthly rates and yields 60; IMF inflation,
`ECBUNEMPEA` and Japan's unemployment 90; the UK's unemployment 110; GDP 190.

### Tests

- Must be green: CI "gates" on every pull request.
- Added: the `tests/db` file for the rows; the two readers' tests with recorded answers; the three entries' cases.
  No new gate.
- Existing tests that change, as additions only: `web/tests/menu-list.test.tsx` (the owner's Economy tabs),
  `web/e2e/menu.spec.ts` (the same list), `web/e2e/economy.spec.ts` (the countries), `web/lib/menu.json`,
  `web/e2e/outside-calls.spec.ts` (three addresses), the browser tests' demo data.
- **One that is not an addition:** PLAN-0010 makes the rule "every country outside a group, then one tab per group",
  which would put these three before Emerging Markets. The rule becomes "the order of the menu's list", and the test
  says so (REQ-2406). No assertion is dropped.
- `tests/db/test_access.py` asserts the exact `core.sources` ids: unchanged, no source is added.
  `tests/db/test_menu_marks.py`: unchanged (a tab with `"why": "page"`).

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]], stage I): only if `orchestration/config.toml` has
`enabled = true`.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| A wrong or retired series id lands in an append-only registry | Each id was read on its FRED page on 2026-12-25; the `migrate` dry run | Leave the row unused; drop it from the entry |
| A new series fails the daily run | The existing one-failure-does-not-stop-the-others rule; the run's log after the merge | `git revert` the code; a FRED row can stay, the ECB row's reader must stay or the fetch lists skip it |
| The pages are wrong or unwanted | Owner-only | `git revert` of PR 2; rows stay, unused |

### Requirements → tasks

| Requirement | Tasks |
|---|---|
| REQ-2401 | T2 |
| REQ-2402 | T2, T4 |
| REQ-2403 | T2 |
| REQ-2404 | T1, T2 |
| REQ-2405 | T1, T2, T3 |
| REQ-2406 | T3 |
| REQ-2407 | T1, T4 |

### Criteria → tasks

| Criterion | Tasks |
|---|---|
| AC-2401, AC-2402, AC-2404 | T2 |
| AC-2403, AC-2408 | T4 |
| AC-2405 | T1, T2, T3 |
| AC-2406, AC-2407 | T3 |

### Steps that need the owner

`/approve spec 0024`, then `/approve plan 0015` (the yes to both migrations); a look at the three pages after PR 2 and
after PR 3.

### Not verified

- No series was requested through FRED's API (the key is not on this computer); each was read on its public page.
  The ECB and IMF requests were answered on 2026-12-25 from this computer, not from GitHub's runners.
- Whether the euro-area series include a member that joined in 2026.
- PLAN-0010 and #188 are not on `main` yet; file names and rules taken from their branches may change.
- The stale thresholds; that `yoy` in `web/lib/transforms.ts` works on quarterly points (T2's first test).
- The live database's sharing marks.

## 6. Done when

Every task is ticked; CI "gates" green; `verifier` → `VERDICT: pass`; the owner has seen the three pages; every
series of the migration table has a stored value on live.

## გადახრები

(Deviations — added during execution; old lines are never removed.)
