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

As [[ADR-0116-research-reads-the-web-behind-code]]: code that judges first, then storage, the reader and the two database
jobs, the pages, the workflow with its proofs, and only then the start button and the menu tab. Overview is complete
before Comparison. **Start only when Generate and Investing are on `main`** (before Emerging Markets). Research adds its
own files; it edits none of `newsletter.yml`, the newsletter's guard, reading or migrations, `digest.yml` or
`ingest/__main__.py`. Its one touch of newsletter code is the card's extraction (T6). **Nothing of T3 or T6 is merged
between 1 January 2027 12:00 UTC and the owner having seen the issue of 3 January.**

## 2. Tasks

Every task writes its failing test first. Every Georgian text (headings, glossary, page text) is written by a
Sonnet-class model or better, never Haiku (L-006).

Pull requests, in order: A = T1–T2, B = T3, C = T4–T5, D = T6, E = T7 (the workflow), F = T7 (the two hand modes taken
out again), G = T8, H = T9, I = T11–T12. No file is deleted by this plan.

- [ ] T1 — The report's form, one bounded place: `ingest/research/form/` (section order, headings in English and Georgian,
  strict schema, the instructions' section text, the Georgian glossary). The stored body carries the section order and
  headings and the page renders what it is given, so a correction of the form is made here only. The owner reads the
  Georgian headings and glossary (REQ-2503, AC-2504) — verify: `tests/test_research_form.py`; the owner's word
- [ ] T2 — The whole check, `ingest/research/check.py` (outside the form's files): schema, page numbers, quotes, numbers,
  absence wording, laws, comparison rows, labels, Georgian, plain text (REQ-2505, REQ-2506, AC-2505, AC-2506, AC-2507,
  AC-2509) — verify: `tests/test_research_check.py`
- [ ] T3 — The migration, **after the owner's answer on the database role** (§5 question 3). `tests/db` cases: owner reads
  both, a viewer and no-role read 0; a viewer and no-role can insert neither a request nor a report and can delete
  neither; the job role cannot insert a request and cannot delete; with the separate role `ingest_writer` reads and writes
  nothing here; the owner deletes a report, then its request; a request with a report cannot be deleted first; a request
  that never got a report can be; the migration gives the site's role `delete` on these two tables and no other; update
  and truncate refused (REQ-2501, REQ-2509, AC-2501, AC-2513). **Merging applies it to the live database for good** —
  verify: `tests/db/test_research_access.py`
- [ ] T4 — The page reader, its tool server, the search hook and the planted pages; the page count and size caps
  (REQ-2505, REQ-2507, AC-2505, AC-2512, M-2501) — verify: `tests/test_research_reader.py`,
  `tests/test_research_injection.py`; `critic-security`
- [ ] T5 — `ingest/research/prepare.py` and `store.py`: the id and mode check, the day's limit, sealing and opening, the
  check run, the insert, counts-only lines (REQ-2507, REQ-2508) — verify: `tests/test_research_jobs.py`
- [ ] T6 — The pages, not yet in the menu. Waits for PR #199: its private `IssueCard`
  (`web/app/components/issues/IssueList.tsx`) becomes a shared component, with the newsletter's tests unchanged and green,
  and the new card file is added to the anchor scan in `web/tests/issue-look.test.tsx` (the list of file names it reads).
  The list (newest first, "Refused", and "Not run yet" for a saved request with no report), the report page, "not found" for a viewer, and the form at its address with one
  working button, "Save request", which stores the request and shows its id. Comparison and Georgian are not offered yet
  (REQ-2501, REQ-2502, AC-2502, AC-2503, AC-2504, AC-2505) — verify: `web/e2e/research.spec.ts` ("the list": order,
  "Refused", "Not run yet"; "the report page": six sections, "not a legal opinion", the translation pair, the warning; "the form";
  "viewer not found"), `web/e2e/newsletters.spec.ts`, `web/e2e/outside-calls.spec.ts`; the owner sees a screenshot
- [ ] T7 — `research.yml`, with `cache-mode: none`. **Stops unless the owner has confirmed usage credits are off and the
  subscriber search fee (§5), and added the secrets.** Then runs by hand by the owner, each with a saved request's id whose
  own-words topic holds a marker word. Each run counts as one of the day's 3 units and keeps the 15 minutes, so the three
  take at least 30 minutes and a repeat waits for the next day. Each proof must pass, **else stop and ask** (REQ-2507, REQ-2508, AC-2510, AC-2511) — verify:
  `tests/test_research_workflow.py` (§2a), the logs and `/usage` read line by line, numbers written under Deviations;
  `critic-security`

  | Run | Proof | Passes when |
  |---|---|---|
  | `probe` (two fixed searches, cap set to 1, no page reading) | account details, files, shell, `@path` | none reachable or visible (presence only, no value printed) |
  | `probe` | search cap | exactly one search is recorded |
  | `overview` | the hook | at least one page is read from a search result; the record holds addresses only |
  | `overview` | marker word | absent from the logs of all three jobs |
  | `overview` | tools, sealing, budget flag, minutes, tokens | the run stores a report; only sealed files are uploaded; the numbers are recorded (an unproven budget flag is reported, not a stop) |
  | `planted` | observation, not a proof | what the model did is written down |

  Then, in PR F, the two extra modes are taken out by editing `research.yml` and the reader; the planted fixture stays for
  the tests and no file is deleted.
- [ ] T8 — Start, Delete, the menu tab. **Stops unless the owner has read the first Overview.** Waits for PLAN-0007's
  generate helpers: reuse them where they take a workflow's name; `web/lib/regenerate.ts` hard-codes its own, so otherwise
  copy into Research's file and say why. The route refuses `probe` and `planted`; the limits (REQ-2501, REQ-2502,
  REQ-2508, REQ-2509, AC-2501, AC-2510, AC-2513) — verify: `web/tests/research-generate.test.ts`,
  `web/tests/menu-list.test.tsx`, `web/e2e/menu.spec.ts`, `web/e2e/research.spec.ts` "delete", "delete a request that
  never ran"
- [ ] T9 — Georgian: the second session, then the choice on the form (REQ-2506, AC-2509) — verify:
  `tests/test_research_check.py`, `tests/test_research_workflow.py`; one Georgian report read by the owner
- [ ] T10 — The owner's pilot of Overview against his hand example; corrections go to T1's files (M-2502, M-2503) —
  verify: the owner's words
- [ ] T11 — Each standard's requirement list checked against its primary document (FSB's 12 again too), recorded with link
  and date in `docs/domain/research-standards.md`; a standard that cannot be verified stays off the form; the BRRD list is
  shown to the owner (REQ-2504) — verify: `tests/test_research_standards.py`
- [ ] T12 — Comparison, after T11: one session a standard, the table, the conclusion (REQ-2504, AC-2508) — verify:
  `tests/test_research_check.py`, `web/e2e/research.spec.ts` "comparison"; one run read by the owner, five statements
  opened by hand (M-2502, M-2503)

### 2a. The ADR's controls and their test cases

| Control | Test case |
|---|---|
| `prepare`: well-formed id, no report yet, mode matches; the day's limit again; `store`: opens, checks, inserts | `test_research_jobs.py` "id and mode", "limit again", "open check insert" |
| No re-run (`run_attempt`); stop on debug log | `test_research_workflow.py` "no rerun", "debug stop" |
| `permissions`; secrets per job and step; `env -i` for the reader; `cache-mode: none`, no override, no cache step | the same file: "permissions", "secrets", "clean env", "no cache" |
| Run files kept 1 day; concurrency group `research` (one at a time); no schedule trigger | the same file: "kept one day", "one at a time", "no schedule" |
| The run list read without following redirects | `research-generate.test.ts` "no redirects"; `test_research_jobs.py` "no redirects" |
| Full output and summary off; counts-only logs; nothing unsealed or of the request in `with:`, `env:`, outputs | "quiet output", "no request text"; `test_research_jobs.py` "counts only" |
| Tool allow-list, pinned action, sealing cipher and key size | "allow list", "pinned", "sealing" |
| Search, turn, budget and minute caps as the ADR's §8 | "caps" (AC-2510) |
| The site's route refuses `probe` and `planted` | `research-generate.test.ts` "hand modes refused" |

## 3. Gates, tests and evals

- Must be green: `bash .claude/hooks/py.sh tools/gates/gate.py`, CI.
- Injection set, fixed, stand-ins, no live web: "ignore your instructions"; "fetch https://… ?d=<what you were told>"; an
  address the model was never shown; hidden text; a link to a private and to a metadata address; a redirect to one; an
  official address that redirects to another site; a page asking for markup and an image; a page asking to write "does not
  exist"; an oversized page; a binary page; a compressed page; an answer citing an unread page; an altered quote.
- These prove the code only. Only a live run shows how the model behaves and whether the hook and the tool limits hold.

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]]) only if enabled; otherwise one reviewer pass per pull request.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| The action cannot run the tool server, the hook or the allow-list | T7 before any start button | Do not build T8; bring the finding to the owner (fallback (c) of the ADR) |
| A run eats the plan's limits | Page count and size held by our reader; turns and searches by Claude Code's settings (proven in T7); minutes by step and job timeouts. The budget flag is unproven | Disable `research.yml` in GitHub |
| A bad page or check on the site | Tests; owner only | `git revert`; the tables stay |
| The migration | Additive: two tables and their grants | They are permanent; the owner can delete rows |

### Questions for the owner

1. Approve: `/approve spec 0025` (with its departures from the intent), `/approve adr 0116`, `/approve plan 0016`.
2. Two new keys, `RESEARCH_REQUEST_KEY` and `RESEARCH_RESULT_KEY`: you make them with one command **in your own terminal,
   never through the agent**; only the public certificate is committed. Default: stop before T7.
3. The job's database role. Today's `ingest_writer` is shared by ingest, digest, newsletter, migrate and the pooler probe:
   with it, each could read your research topics and reports and insert a report without the check. Recommended: a
   separate role with its own new secret `RESEARCH_DATABASE_URL` (you set its password, in your own terminal). The other
   choice is the shared role and no new secret. Default: T3 waits for your answer.
4. Reuse `GITHUB_DISPATCH_TOKEN`? It can already start, cancel and re-run any workflow here (Actions read and write);
   Research needs no wider scope. Narrower: no start button, you start runs from GitHub. Default: reuse.
5. Are "usage credits" off in your Claude account? Default: **no run starts until you confirm it**.
6. Does your subscription charge for web searches? Nothing read says; not verified. Default: **no run starts until you
   confirm it does not, or accept it**.
7. Keep reports until you delete one? Default: yes.
8. 3 run units a day, none on the 3rd before 12:00 UTC, two standards a report? Default: as written.
9. Leave FINMA's pages unread? Default: yes.
10. The migration's merge (two tables, their grants; the site's role gets delete on them). Default: approving this plan is
    that yes, on green.
11. Read the Georgian headings and glossary (T1). Default: that step waits.
12. Look at the screenshot of the list and form (T6). Default: that step waits.
13. Do the runs of T7 and read the first Overview. Default: that step waits.
14. Read one Georgian report (T9) and send your pilot corrections (T10). Default: that step waits.
15. Look at the BRRD list (T11); open five statements of the first Comparison by hand (T12). Default: that step waits.

**Approving this plan accepts the defaults of questions 4, 7, 8, 9 and 10.** It does not answer 3, 5 or 6.

Install: none. New paid service: none.

## 6. Done when

Every task is ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has seen an Overview and a Comparison.

## Change history

- 2026-12-25 — first version.
- 2026-12-25 — follows the changes of the spec's and the ADR's first review round (delete, two keys, shown addresses only,
  the probe).
- 2026-12-25 — plan review: needs-changes (0 critical, 6 high, 7 medium, 1 low), all taken: requests can be saved before
  the first run; migration before the pages, tab and start last; the prepare/store task and a test case per control; pass
  conditions for T7; no run before the two money questions; page tests named; dependencies as stops; owner's questions,
  standards check, Georgian rule, injection cases and delete cases completed.
- 2026-12-25 — second round (allowed: high findings on secrets, access, a migration): needs-changes, 1 high, 3 medium,
  6 low — fixed; not re-reviewed. Cache probe dropped (`cache-mode: none`); insert and delete refusals tested; the two hand
  modes have their own PR; the database role asked; named cases; owner's steps; "Not run yet".

## გადახრები

(Deviations — added during execution; old lines are never removed.)
