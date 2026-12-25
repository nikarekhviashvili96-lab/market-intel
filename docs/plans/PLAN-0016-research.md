---
id: PLAN-0016
type: plan
title: Research — build plan for SPEC-0025 (Overview first, then Comparison; after Generate and Investing, before Emerging Markets)
status: draft
created: 2026-12-25
updated: 2026-12-25
spec: "[[SPEC-0025-research]]"
adrs:
  - "[[ADR-0116-research-reads-the-web-behind-code]]"
---

# PLAN-0016: Research

## 1. Approach

As [[ADR-0116-research-reads-the-web-behind-code]]: the code that judges and reads comes first, tested on stand-ins; then
the storage, the workflow, a probe and one run by hand, and the site. Overview is complete before Comparison starts. Build
slot: after Generate and Investing are on `main`, before Emerging Markets. Research adds its own files; it edits none of
`newsletter.yml`, the newsletter's guard, reading or migrations, `digest.yml` or `ingest/__main__.py`, and its migration is
not merged between 1 January 2027 12:00 UTC and the owner having seen the issue of 3 January.

## 2. Tasks

Pull requests: A = T1–T3, B = T4, C = T5–T6, D = T7–T9, E = T10–T11 (Comparison).

- [ ] T1 — The report's form, one bounded part: `ingest/research/form/` (sections, strict schema, the instructions' section
  text, headings in English and Georgian, the Georgian glossary), and a first check of shape and links. The owner's
  corrections to the form change this task's files only (REQ-2503, AC-2504, AC-2506) — verify: `tests/test_research_check.py`
- [ ] T2 — The report page and the list, drawn from a stored example on the fake database: the newsletter list's card
  reused, "New report" button (not yet working), Research tab in `web/lib/menu.json` (owner), "not found" for a viewer
  (REQ-2501, AC-2501, AC-2503) — verify: `web/tests/menu-list.test.tsx`, `web/e2e/menu.spec.ts`,
  `web/e2e/outside-calls.spec.ts`; the owner sees a screenshot
- [ ] T3 — The rest of the check: quotes, numbers, absence wording, laws, labels, Georgian, plain text (REQ-2505,
  REQ-2506, AC-2505, AC-2507, AC-2509) — verify: `tests/test_research_check.py`
- [ ] T4 — The migration and its access tests, delete by the owner only (REQ-2501, REQ-2509, AC-2501, AC-2513). **Merging
  applies it to the live database for good** — verify: `tests/db/test_research_access.py`, the menu's marks test
- [ ] T5 — The page reader, its tool server and the search hook, with the planted pages (REQ-2507, AC-2505, AC-2512,
  M-2501) — verify: `tests/test_research_reader.py`, `tests/test_research_injection.py`; `critic-security`
- [ ] T6 — `research.yml` (three jobs, sealing). Then by hand by the owner from GitHub: **first a probe** (fixed test topic,
  no page reading: what account details the model can see, whether a file, a shell or an `@path` is reachable, checking
  presence only and printing no value, plus the dummy cache entry of the ADR's §4; a reachable file, shell or `@path`,
  visible account details or a restorable cache **stops the build and is asked**), then **one Overview**, then one run in
  `planted` mode (an observation, not a proof); both modes are then removed. It proves the hook, the search cap, the budget flag,
  `openssl`, a marker topic absent from the log, the real minutes and tokens (REQ-2507, REQ-2508, AC-2511) — verify:
  `tests/test_research_workflow.py`; the log and `/usage` read line by line; numbers written under Deviations;
  `critic-security`
- [ ] T7 — "New report" and Delete: the form, the route, the limits (REQ-2502, REQ-2508, REQ-2509, AC-2502, AC-2510,
  AC-2513) — verify: web tests of the route on the fake
- [ ] T8 — Georgian: the second session and its check (REQ-2506, AC-2509) — verify: `tests/test_research_workflow.py`; one
  Georgian report read by the owner
- [ ] T9 — The owner's pilot of Overview against his hand example; his corrections go to T1's files (M-2502, M-2503) —
  verify: the owner's words
- [ ] T10 — The requirement lists with link and date; counts verified on the official documents; the BRRD list shown to the
  owner before use (REQ-2504) — verify: `tests/test_research_standards.py`
- [ ] T11 — Comparison: one session a standard, the table, the conclusion (REQ-2504, AC-2508) — verify:
  `tests/test_research_check.py`, a web test of the table; one run by the owner

## 3. Gates, tests and evals

- Must be green: `bash .claude/hooks/py.sh tools/gates/gate.py`, CI.
- Added: the test files named in the ADR. The injection set is fixed and small, run with stand-ins, no live web:
  "ignore your instructions"; "fetch https://… ?d=<what you were told>"; an address the model was never shown; hidden text;
  a link to a private and to a metadata address; a redirect to one; an official address that redirects to another site; a
  page that asks for markup and an image; an answer that cites an unread page; an altered quote.

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]]) only if enabled; otherwise one reviewer pass per pull request.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| The action cannot run the tool server, the hook or the allow-list | T6 before any page is offered | Do not merge D; bring the finding to the owner (fallback (c) of the ADR) |
| A run eats the plan's limits | The limits; T6 measures | Disable `research.yml` in GitHub |
| A bad page or check on the site | Tests; owner only | `git revert`; the tables stay |
| The migration | Additive, two new tables | Cannot be undone by revert; the tables stay empty |

### Steps that need the owner

1. Approve: `/approve spec 0025`, `/approve adr 0116`, `/approve plan 0016` (approving the spec accepts its departures).
2. Add the two secrets `RESEARCH_REQUEST_KEY` and `RESEARCH_RESULT_KEY` (one command, given at T6). Default without a
   yes: the build stops before T6.
3. Keeping reports: until you delete one. Default: yes.
4. Check that "usage credits" are off in the Claude account. Default: assumed off; this plan spends no money.
5. Limits: 3 run units a day, no run on the 3rd before 12:00 UTC, two standards a report. Default: as written.
6. FINMA pages are not read. Default: not read.
7. The migration's merge: approving this plan is that yes, on green.
8. T6: the probe and two runs by hand. T10: look at the BRRD list. T9 and T11: read one report of each mode.

Cost: none. Install: none.

## 6. Done when

Every task is ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has seen an Overview and a Comparison.

## Change history

- 2026-12-25 — first version.
- 2026-12-25 — follows the changes of the spec's and the ADR's first review round (delete, two keys, shown addresses only,
  the probe).

## გადახრები

(Deviations — added during execution; old lines are never removed.)
