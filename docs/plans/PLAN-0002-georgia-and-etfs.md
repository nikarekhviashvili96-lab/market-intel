---
id: PLAN-0002
type: plan
title: Economy (Georgia) and ETF tiles — build plan for SPEC-0003
status: approved
created: 2026-11-29
updated: 2026-12-11
spec: "[[SPEC-0003-georgia-and-etfs]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
---

# PLAN-0002: Economy (Georgia) and ETF tiles

## 1. Approach

SPEC-0003 was built and shipped before this plan was written, in the owner's one-PR-per-batch working mode
(2026-11-29): PR #34 (Georgia), #35 (ETFs, y-axis step) and #36 (FMP plan limit). This plan records those slices as
tasks, each with the check that proves it, so the spec has the usual spec → plan → done trail; the one open task is
the owner's look. Everything stays on the accepted stack and data model ([[ADR-0100-stack-and-hosting]],
[[ADR-0101-data-and-access-model]]): new sources are registry rows, new fetchers sit beside FRED's in the same daily
job, and who sees what is the existing `shareable` flag under row-level security — no new table, role or policy.

## 2. Tasks

- [x] T1 — NBG and Geostat parsers and fetchers, test first (REQ-302, AC-301) — PR #34 — verify: `tests/test_georgia_parse.py` green
- [x] T2 — registry rows: sources `nbg` (not shareable) and `geostat` (shareable), four series (REQ-301, REQ-303, AC-304) — PR #34 — verify: `tests/db/test_access.py` green in CI; ingest run 46250196833 loaded the four series, rerun 46250319957 added 0
- [x] T3 — page `/georgia`: four tiles and CPI against the policy rate as a monthly step (REQ-304, AC-302, AC-303) — PR #34 — verify: `web/tests/transforms.test.ts` (`monthlyStep`) green; the page renders on the live site
- [x] T4 — FMP fetcher, source `fmp` (never shareable) and six ETF rows; a symbol outside the FMP plan does not fail the job (REQ-305, AC-305) — PR #35, #36 — verify: `tests/test_fmp_parse.py` green; ingest run 46255678117 green with SPY stored
- [x] T5 — ETF tiles on the Overview: price, 1D %, 1Y %, 1-year sparkline (REQ-305, AC-305) — PR #35 — verify: `web/tests/transforms.test.ts` (`percentChanges`) green
- [x] T6 — y-axis minimum step per series: exchange rates 0.05, rates and percent 0.25 (REQ-306, AC-306) — PR #35 — verify: `web/tests/chart-math.test.ts` green
- [x] T7 — the owner opens `/`, `/georgia` logged in and as a viewer (AC-303, AC-304) — verify: the owner's word

## 3. Gates, tests and evals

- Must be green: `bash .claude/hooks/py.sh tools/gates/gate.py` (lint, unit, graph, tasks, secrets) and CI `gates`
  with the database tests.
- Added: unit tests only (parsers, transforms, the tick helper — owner, 2026-11-29); no new gate, so no drill case.

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]], stage I): Sonnet 5.5 writes the code, Opus 5.5 checks it, at
most 2 rounds per task — only if `orchestration/config.toml` has `enabled = true`. It is not; the tasks were checked
by their tests and CI.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| NBG or Geostat change a layout | the parsers refuse an unknown shape; the run is recorded as failed, nothing stored | fix the parser; stored rows stay valid |
| FMP's terms forbid storage (secondary source only) | source `fmp` owner-only; the owner reads the terms in a browser | a migration that drops the six rows from the registry |
| The FMP plan covers SPY only | a 402 is recorded but does not fail the job (D-032) | — |
| A bad change on the site | each slice is one squash commit | `git revert` of that PR |

## 6. Done when

Every task is ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has seen the result with their own eyes.

## გადახრები

(Deviations — the heading stays in Georgian: the guard allows edits of an approved plan under it. Added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)

- 2026-11-29 — the plan was written after the build: the owner's working mode for this session was one PR per batch with the spec self-approved, so T1–T6 shipped in PR #34–#36 first.
- 2026-11-29 — T1–T6 ticked on their PRs (#34, #35, #36) and green CI; T7 ticked on the owner's word: they checked `/` and `/georgia` as owner and they are fine; the viewer check is moot — there are no viewers yet and every non-shareable source stays owner-only (D-026).
- 2026-11-29 — owner's decision D-032: SPY only (the five other ETFs removed from the registry and the job), FMP history kept to 13 months.
