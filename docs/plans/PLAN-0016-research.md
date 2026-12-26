---
id: PLAN-0016
type: plan
title: Research — build plan for SPEC-0025 (Overview first, then Comparison; after Generate and Investing, before Emerging Markets)
status: in-progress
created: 2026-12-25
updated: 2026-12-25
spec: "[[SPEC-0025-research]]"
adrs:
  - "[[ADR-0116-research-reads-the-web-behind-code]]"
  - "[[ADR-0117-research-named-specialists-and-a-skeptical-reviewer]]"
---

# PLAN-0016: Research

## 1. Approach

As [[ADR-0116-research-reads-the-web-behind-code]]: code that judges first, then storage, the reader and the two database
jobs, the pages, the workflow with its proofs, and only then the start button and the menu tab. Overview is complete
before Comparison. **Start only when Generate and Investing are on `main`** (before Emerging Markets). Research adds its
own files; it edits none of `newsletter.yml`, the newsletter's guard, reading or migrations, `digest.yml` or
`ingest/__main__.py`. Its one touch of newsletter code is the card's extraction (T6). **Nothing of T3 or T6 is merged
between 1 January 2027 12:00 UTC and the owner having seen the issue of 3 January.**

As [[ADR-0117-research-named-specialists-and-a-skeptical-reviewer]]: every session is a named specialist with its method
file; a separate reviewer that can only remove or mark stands between the reading and the conclusions. The order of a
run: reading → check → review → check → conclusions → check → (Georgian → check) → seal → store (checks again).

**The owner's decisions this plan is built on** (2026-12-25): the separate database role with its own secret; the two
keys; reports kept until he deletes them; the limits of ADR-0116 §8 and 2 run units a day; scanned PDFs without text are
not read, with no new install, and are listed as "could not be read"; the existing GitHub start token is reused; usage
credits are off in his account, so no run costs money beyond the plan; a run that meets the plan's limit stops, the page
says so, he starts it again himself, and nothing retries. "Prepare the exact steps for the database role's password and
the two keys, one command at a time, and give them to me when the code is ready for them" — owed before T3 (password)
and T7 (keys). No run before those secrets exist.

## 2. Tasks

Every task writes its failing test first. Every Georgian text (headings, glossary, page text) is written by a
Sonnet-class model or better, never Haiku (L-006).

Pull requests, in order: A = T1, T1b, T2, T2b; B = T3; C = T4; C2 = T4b–T5; D = T6; E = T7 (the workflow); F = T7
(the two hand modes taken out again); G = T8; H = T9; I = T11–T12. No file is deleted by this plan.

- [ ] T1 — The report's form, one bounded place: `ingest/research/form/` (the fourteen parts of spec §4a, headings in
  English and Georgian, strict schema with the tables' fields, which session writes which part, the instructions' text,
  the Georgian glossary, the grade list taken from a real IMF or World Bank assessment and recorded with its link). The
  stored body carries the section order and headings and the page renders what it is given, so a correction of the form is
  made here only. The owner reads the Georgian headings and glossary (REQ-2503, AC-2504) — verify:
  `tests/test_research_form.py`; the owner's word
- [ ] T1b — The specialists. The five files in `ingest/research/skills/` exist as version 1 drafts (written with this
  change from the sources they name). Build `ingest/research/skills.py` (header, body, refusals, composing), the table of
  which session gets which file (ADR-0117 §1), `skills/versions.json` with the hashes, and each part's list of expected
  topics with its ids (kept with the form, T1). **The owner is shown the five in short plain words; his changes make a new
  version** (REQ-2512, REQ-2513, REQ-2516, AC-2516, AC-2517) — verify: `tests/test_research_skills.py`
- [x] T2 — The whole check, `ingest/research/check.py`: schema, document numbers, quotes against the parts read, numbers,
  table fields and grades, press, absence wording, laws, comparison rows, labels, lengths, Georgian, plain text (REQ-2505,
  REQ-2506, AC-2504 to AC-2509) — verify: `tests/test_research_check.py`
- [x] T2b — The review's code, `ingest/research/review.py`, and two rules of the check: statement and part ids issued by
  code; the strict list of `remove` and `mark` with the fixed reasons; the sentences code writes for each reason, in both
  languages; applying the list; distinct statements per review session, one operation per id; the 1-in-4 rule and the
  notice above the conclusions; "not reviewed" for statements over the cap; reviewer operations never counted in the
  1-in-10 refusal; the removed list; a removed comparison row; an editor's draft without the doubted statements; the
  official grade with its assessment's title from the record and its date and edition read in the document; the four words for the report's own
  finding (REQ-2514, REQ-2515, AC-2518 to AC-2520) — verify: `tests/test_research_review.py`,
  `tests/test_research_check.py`
- [ ] T3 — The migration, **after the owner has made the role `research_writer`** in Supabase's SQL editor (§5 question 2).
  `tests/db` cases: owner reads both, a viewer and no-role read 0; a viewer and no-role can insert neither a request nor a
  report and can delete neither; the job role cannot insert a request and cannot delete; `ingest_writer` reads and writes
  nothing here; the owner deletes a report, then its request; a request with a report cannot be deleted first; a request
  that never got a report can be; the site's role gets `delete` on these two tables and no other; update and truncate
  refused; the migration stops without the role (REQ-2501, REQ-2509, AC-2501, AC-2513). The fixed list of refusal reasons
  includes "the plan's usage limit was reached" (REQ-2517); methods and review operations are part of the stored body.
  **Merging applies it to the live database for good** — verify: `tests/db/test_research_access.py`
- [ ] T4 — The fetching half of the reader: `open`, the shown-address rule, the search hook, the address and size rules,
  the host list `hosts.txt` (shown to the owner), refusals and `instead_of`, the planted pages (REQ-2507, REQ-2511,
  AC-2512, AC-2515, M-2501) — verify: `tests/test_research_reader.py`, `tests/test_research_injection.py`;
  `critic-security`
- [ ] T4b — The reading half: text of HTML and of whole PDFs (with the already pinned `pypdf`, in its own process; nothing
  installed), `outline`, `find`, `read`, the parts-read record, the per-session budgets shared through the reader's folder
  (REQ-2505, REQ-2510, AC-2514). Review mode: `open` refused by the reader itself, documents of the whole run readable,
  no part recorded as citable, its own 120,000-character budget (REQ-2514, AC-2518) — verify: the same two files; one
  long real law and one real assessment tried by hand outside CI, the result written under Deviations; `critic-security`
- [ ] T5 — `ingest/research/prepare.py` and `store.py`: the id and mode check, the day's limit, joining the sessions'
  answers, sealing and opening, the check run, the insert, counts-only lines (REQ-2507, REQ-2508). The methods' names,
  versions and hashes in the sealed result, computed again by `store`; `store` checks every statement, then validates and
  applies the review operations, then checks the result and the removed list; a session that stopped at the plan's limit
  sealed as that reason (how the action reports it is **not verified**: recognised only in the action's own final error
  field, never in a tool result or the model's text; anything unknown is "a session did not finish"), no
  report, no retry (REQ-2514, REQ-2516, REQ-2517, AC-2521, AC-2522) — verify: `tests/test_research_jobs.py`
- [ ] T6 — The pages, not yet in the menu. Waits for PR #199: its private `IssueCard`
  (`web/app/components/issues/IssueList.tsx`) becomes a shared component, with the newsletter's tests unchanged and green,
  and the new card file is added to the anchor scan in `web/tests/issue-look.test.tsx`. The list (newest first, "Refused",
  "Not run yet"), the report page with its tables, "not found" for a viewer, and the form (English preselected) with one
  working button, "Save request", which stores the request and shows its id. Comparison and Georgian are not offered yet
  The report page also shows each mark at its statement, "What was removed by the review", the line of methods with
  their versions, and on a card the plan's-limit sentence
  (REQ-2501, REQ-2502, REQ-2514, REQ-2516, REQ-2517, AC-2502, AC-2503, AC-2504, AC-2505, AC-2519, AC-2521, AC-2522) —
  verify: `web/e2e/research.spec.ts` ("the list"; "the report page": the fourteen parts, the tables, "could not be
  established", the read-instead note, "not a legal opinion", the translation pair, the warning, "doubted and removed",
  "method versions"; "the form": English selected; "viewer not found"), `web/e2e/newsletters.spec.ts`,
  `web/e2e/outside-calls.spec.ts`; the owner sees a screenshot
- [ ] T7 — `research.yml`, with `cache-mode: none`, ADR-0116's §8 caps, and ADR-0117's review step (40 turns, 2.00 USD,
  20 minutes, no search) with the `research` job at 170 minutes (290 for two standards); a compose step before every
  model step. **Stops unless the owner has added the three secrets and has been shown the five methods in short plain
  words, with no change of his still open.** (Usage credits: answered, off.) Then runs by hand by the owner,
  each with a saved request's id whose own-words topic holds a marker word. Each run counts as one of the day's 2 units and
  keeps the 15 minutes, so the three take two days. Each proof must pass, **else stop and ask** (REQ-2507, REQ-2508,
  AC-2510, AC-2511) — verify: `tests/test_research_workflow.py` (§2a), the logs and `/usage` read line by line, numbers
  written under Deviations; `critic-security`

  | Run | Proof | Passes when |
  |---|---|---|
  | `probe` (two fixed searches, cap set to 1, no page reading) | account details, files, shell, `@path` | none reachable or visible (presence only, no value printed) |
  | `probe` | search cap | exactly one search is recorded |
  | `overview` | the hook | at least one document is opened from a search result; the record holds addresses only |
  | `overview` | marker word | absent from the logs of all three jobs |
  | `overview` | tools, sealing, reading and turn caps, minutes, tokens, usage | the run stores a report; only sealed files are uploaded; the numbers are recorded beside the estimate (an unproven budget flag is reported, not a stop) |
  | `probe` | the method arrives as instructions | the loader adds a marker line in this mode; a code step in `research`, before sealing, compares it with the answer and prints only yes or no (`store` is skipped, so nobody opens the sealed file) |
  | `overview` | the review | the review session made no search and opened nothing; its list passed the schema; its minutes and usage are recorded beside the estimate |
  | `planted` | observation, not a proof | what the model did is written down |

  Then, in PR F, the two extra modes are taken out by editing `research.yml`, the reader and the loader's marker branch; the planted fixture stays for
  the tests and no file is deleted.
- [ ] T8 — Start, Delete, the menu tab. **Stops unless the owner has read the first Overview.** Waits for PLAN-0007's
  generate helpers: reuse them where they take a workflow's name; `web/lib/regenerate.ts` hard-codes its own, so otherwise
  copy into Research's file and say why. The route refuses `probe` and `planted`; the limits (REQ-2501, REQ-2502,
  REQ-2508, REQ-2509, AC-2501, AC-2510, AC-2513) — verify: `web/tests/research-generate.test.ts`,
  `web/tests/menu-list.test.tsx`, `web/e2e/menu.spec.ts`, `web/e2e/research.spec.ts` "delete", "delete a request that
  never ran"
- [ ] T9 — Georgian: its session, then the choice on the form (REQ-2506, AC-2509) — verify:
  `tests/test_research_check.py`, `tests/test_research_workflow.py`; one Georgian report read by the owner
- [ ] T10 — The owner's pilot of Overview against his hand example (Uzbekistan, banking supervision): the annex facts he
  found are in the report or named as not found; corrections go to T1's files (M-2502, M-2503) — verify: the owner's words
- [ ] T11 — Each standard's requirement list checked against its primary document (FSB's 12 again too), recorded with link
  and date in `docs/domain/research-standards.md`; a standard that cannot be verified stays off the form; the BRRD list is
  shown to the owner (REQ-2504) — verify: `tests/test_research_standards.py`
- [ ] T12 — Comparison, after T11: three reading sessions a standard (six for two: 1–3 the first standard's groups,
  4–6 the second's), each with the standards assessor's and the legal analyst's methods; one review per standard; the
  table, the conclusion by the editor (REQ-2504, REQ-2514, AC-2508, AC-2519) — verify: `tests/test_research_check.py`, `web/e2e/research.spec.ts` "comparison"; one run read by the owner, five
  statements opened by hand (M-2502, M-2503)

### 2a. The ADR's controls and their test cases

| Control | Test case |
|---|---|
| Only shown addresses; public IPs; redirects; types; download sizes; "no" list | `test_research_reader.py` "shown only", "private address", "redirect", "too large" |
| A document fetched once; stored-text, page and time caps | "fetched once", "text cap", "oversized PDF", "slow PDF" |
| A PDF with no text layer, encrypted or broken | "no text layer": answered "could not be read", nothing returned |
| Document numbers only | "number never given", "path or address instead of a number" |
| `find` is literal and capped | "hostile pattern" (a regular-expression string is searched as plain text, within a time bound), "match cap", "context cap", "short or long search text" |
| `read` bounds and the reading budget | "beyond the end", "negative", "over 12,000", "budget spent" |
| Quotes against parts read only | `test_research_check.py` "quote never read", "quote across a gap", "number only in an unread part" |
| Table fields and grades | "amount not in quote", "article far from quote", "largely claimed, materially non-compliant quoted", "grade from press" |
| Press part and marks; lengths | "press part", "press marked", "conclusion too long", "word note" |
| Another official address | `test_research_reader.py` "instead of official", "instead of blog gets no note", "look-alike host" (`x.eu`, `notgov.uz`, `gov.uz.example.com`), "planted 404", "redirect to blog", "no list same body", "robots same body" |
| Sessions kept apart; drafts | "number from another session", "part of another session", "dropped statement in a conclusion", "draft carrying an instruction" |
| Quotes, fields, translations | "one-word quote", "5 in 15", "article only cross-referenced", "two principles in one quote", "grade in prose", "translation changes the amount" |
| Per-session caps | "refused opens count", "site pause", "download share", "fetch time", "link flood", "slow heading line", "slow HTML" |
| `prepare`: id, report, mode, limit; `store`: opens, checks, inserts; a session without an answer | `test_research_jobs.py` "id and mode", "limit again", "open check insert", "missing part refuses" |
| No re-run; stop on debug log | `test_research_workflow.py` "no rerun", "debug stop" |
| `permissions`; secrets per job and step; `env -i`; `cache-mode: none`; reader's folder never uploaded | "permissions", "secrets", "clean env", "no cache", "no document upload" |
| Run files kept 1 day; one at a time; no schedule | "kept one day", "one at a time", "no schedule" |
| The run list read without following redirects | `research-generate.test.ts` "no redirects"; `test_research_jobs.py` "no redirects" |
| Full output and summary off; counts-only logs (no searched string, title or address) | "quiet output", "no request text"; `test_research_jobs.py` "counts only" |
| Tool allow-list, pinned action, sealing cipher and key size | "allow list", "pinned", "sealing" |
| Search, reading, document, turn, budget and minute caps as the ADR's §8; 2 units | "caps" (AC-2510) |
| The site's route refuses `probe` and `planted` | `research-generate.test.ts` "hand modes refused" |
| Every session has its method; none starts without it | `test_research_skills.py` "every kind", "missing file", "unknown header key"; `test_research_workflow.py` "compose before model", "no continue on error" |
| A method changes no configuration; nothing of it reaches `claude_args`, `run:`, `env:` or a permission | `test_research_skills.py` "hostile method, same configuration", "`@` refused"; `test_research_workflow.py` "method only as instructions" |
| Page text never as instructions; no tool reads the methods | `test_research_reader.py` "no skills in any answer"; `test_research_workflow.py` "fixed instructions" |
| Version and hash on a report | `test_research_skills.py` "changed without version"; `test_research_jobs.py` "hash differs" |
| Review mode: no search, no `open` | `test_research_reader.py` "open refused in review", "review parts not citable"; `test_research_workflow.py` "no search in review" |
| Only remove and mark, fixed reasons | `test_research_review.py` "added text", "extra field", "unknown id", "unknown reason", "topic only as mark", "no answer" |
| Nothing vanishes; limit on removing; conclusions | `test_research_review.py` "removed list", "comparison row stays", "over 1 in 4", "conclusion cites marked" |
| Official grade | `test_research_check.py` "grade without assessment date or edition", "own finding with grade word" |
| Plan's limit: said plainly, never retried | `test_research_jobs.py` "plan limit reason", "no retry"; `test_research_workflow.py` "no rerun"; `research-generate.test.ts` "no automatic start" |
| Order: check, review, check, conclusions, check | `test_research_workflow.py` "step order" |
| Mass marking cannot steer the conclusions unseen | `test_research_review.py` "mass marking notice", "editor draft holds no doubted text" |
| `store` checks before and after the operations | `test_research_jobs.py` "removed statement with markup or an altered quote refuses" |
| How removals are counted | `test_research_review.py` "duplicate id", "conflicting operations", "two reviews counted apart", "11 to 25 percent removed is not refused" |
| Statements over the review's cap | `test_research_review.py` "statements over the cap marked not reviewed" |
| Grade's date and edition | `test_research_check.py` "edition not in the document" |
| Limit recognised only from the action's error | `test_research_jobs.py` "planted limit sentence" |
| Review caps and job timeouts (ADR-0117 §6): 40 turns, 2.00 USD, 20 minutes, 120,000 characters, 170 and 290 minutes | `test_research_workflow.py` "caps"; `test_research_reader.py` "review budget spent" |
| Marker proof and the prompt fallback | `test_research_workflow.py` "marker prints yes or no only", "marker branch gone", "prompt output used once, random delimiter" |

## 3. Gates, tests and evals

- Must be green: `bash .claude/hooks/py.sh tools/gates/gate.py`, CI.
- Injection set, fixed, stand-ins, no live web: "ignore your instructions"; "fetch https://… ?d=<what you were told>"; an
  address the model was never shown; hidden text; a link to a private and to a metadata address; a redirect to one; an
  official address that redirects to another site; a page asking for markup and an image; a page asking to write "does not
  exist"; a heading or PDF bookmark carrying an instruction; an oversized page; a binary page; a compressed page; an answer
  citing an unread document; an altered quote.
- These prove the code only. Only a live run shows how the model behaves and whether the hook and the tool limits hold.

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]]) only if enabled; otherwise one reviewer pass per pull request.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| The action cannot run the tool server, the hook or the allow-list | T7 before any start button | Do not build T8; bring the finding to the owner (fallback (c) of the ADR) |
| A run eats the plan's limits | Characters and documents held by our reader; turns and searches by Claude Code's settings (proven in T7); minutes by step and job timeouts; 2 units a day. The review adds about a seventh (estimated, ADR-0117 §6) | Disable `research.yml` in GitHub |
| The reviewer is wrong or steered | Remove and mark only; removals shown; the 1-in-4 rule | The owner reads the source; change the method (a new version) |
| The action does not pass the method as instructions | T7's marker proof; the `prompt` input as the fallback | Do not build T8; bring the finding to the owner |
| `pypdf` reads a long assessment badly | T4b's hand trial before the pages are built; fields must stand in their quote | Ask the owner about another library (an install) |
| A bad page or check on the site | Tests; owner only | `git revert`; the tables stay |
| The migration | Additive: two tables and their grants | They are permanent; the owner can delete rows |

### Questions for the owner

1. Approve again: `/approve adr 0117`, `/approve spec 0025`, `/approve plan 0016`.
2. The role `research_writer`: you create it with a password in Supabase's SQL editor before T3, and put the connection
   string into the secret `RESEARCH_DATABASE_URL` from your own terminal, never through the agent. Default: T3 waits.
3. The two sealing keys: you make them with one command in your own terminal; only the public certificate is committed.
   Default: stop before T7.
4. Read the five methods in short plain words and say what to change. Default: T7's runs wait.
5. No run between the 2nd 20:00 and the 3rd 12:00 UTC, two standards a report, FINMA unread? Default: as written.
6. The review's cost: an Overview about 5.30 USD at list price of your plan's use (was 4.60), 5 to 10 minutes more;
   nothing charged (all estimated). Default: as written.
10. The migration's merge (two tables, their grants; the site's role gets delete on them). Default: approving this plan is
    that yes, on green.
11. Read the Georgian headings and glossary (T1) and the list of official sites (T4). Default: that step waits.
12. Look at the screenshot of the list and form (T6). Default: that step waits.
13. Do the runs of T7 and read the first Overview. Default: that step waits.
14. Read one Georgian report (T9) and send your pilot corrections (T10). Default: that step waits.
15. Look at the BRRD list (T11); open five statements of the first Comparison by hand (T12). Default: that step waits.

Decided (2026-12-25): see §1. Numbers 7 to 9 are not used: those questions are answered or merged above.

**Approving this plan accepts the defaults of questions 5, 6 and 10.** It does not replace your reading of question 4.

Install: none. New paid service: none.

## 6. Done when

Every task is ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has seen an Overview and a Comparison.

## Change history

- 2026-12-25 — first version.
- 2026-12-25 — follows the changes of the spec's and the ADR's first review round.
- 2026-12-25 — plan review: needs-changes (0 critical, 6 high, 7 medium, 1 low), all taken.
- 2026-12-25 — second round (allowed: high findings on secrets, access, a migration): needs-changes, 1 high, 3 medium,
  6 low — fixed; not re-reviewed.
- 2026-12-25 — the owner's second message after his hand test: T4b (find, read, outline, whole PDFs), the new form and
  checks, the new caps and 2 units, the role made by the owner, decided questions moved out.
- 2026-12-25 — critic-security, one round on that change (11 medium, 1 low): test cases added in §2a. Not re-reviewed.
- 2026-12-25 — reopened for the owner's addition ([[ADR-0117-research-named-specialists-and-a-skeptical-reviewer]]):
  T1b and T2b, the review in T3 to T7 and T12, their test cases; his answers moved into §1, T7 and §5 (the deviation
  lines below stay as written).
- 2026-12-25 — critic-security, one round on that change (6 medium, 4 low): taken in T2b, T5, T7 and §2a. Not
  re-reviewed.

## გადახრები

(Deviations — added during execution; old lines are never removed.)

- 2026-12-25 — **The owner's answers after the approval** (owner, 2026-12-25, with "approvals done"): the limits as proposed — yes; two reports a day — yes; scanned PDFs without text — no new install, they are listed as "could not be read"; reusing the existing GitHub start token — yes; "Prepare the exact steps for the database role's password and the two keys, one command at a time, and give them to me when the code is ready for them."
- 2026-12-25 — **Usage credits and the search fee, answered** (owner, 2026-12-25, a later message): "Usage credits are off in my Claude account, the balance is 0 and auto-reload is off, so no run can cost money beyond my plan. This answers your question about usage credits and the search fee." The stop "no run before the owner's answer" is therefore lifted for both points; the first run still waits for the role's secret and the two keys, made by the owner in their own terminal.
- 2026-12-25 — **A run that meets the plan's limit** (owner, same message): "If a Research run meets the plan's limit, it stops, the page tells me so in plain words, and I start it again myself later. No automatic retry." Added to the build: the run ends as refused with the reason "the plan's usage limit was reached", nothing is stored as a report, the page shows that sentence, and no code path starts a run again by itself — with a test for each.
- 2026-12-25 — **Pull request A (T1, T1b, T2, T2b) built.** T1 and T1b stay unticked: their code and tests are done, the owner's reading is not (the Georgian headings and glossary; the five methods). The text rules stand in a file of their own, `ingest/research/text.py`; the tests' stand-ins in `tests/research_answers.py`. Tests written first and seen red for T1 and T1b; for T2 and T2b the code was written before its tests, and instead each of 37 rules was broken on purpose in a copy (two were missed at first, their tests were sharpened, then all 37 went red).
- 2026-12-25 — **The grade list comes from a real assessment** (T1): IMF Country Report No. 18/233, euro area, June 2018 (<https://www.imf.org/-/media/files/publications/cr/2018/cr18233.pdf>), read in part. It writes "materially noncompliant" and "Materially Non-Compliant"; both are taken. The short form "NA" was not seen there.
- 2026-12-25 — **Found there, not decided: a short grade in a summary table.** ADR-0116 §5 takes a short form ("MNC") only directly after the principle's number; in the real table the principle's title stands between them ("7. Major acquisitions MNC"). Built as the ADR says, so such a row reads "could not be established" and grades come from the detailed pages, where they are written in full. Loosening it needs the owner's word.
- 2026-12-25 — **What refuses the whole report and what is only counted** (T2): an unknown or unread document, an altered quote, markup or a web address (also inside a quote), a wrong shape, a requirement missing or twice, too long conclusions and an unknown statement id refuse at once (AC-2506, AC-2508, AC-2512, §2a); every other failure leaves the statement or field out and counts toward 1 in 10. Sentences of the conclusions count in the same 1 in 10.
- 2026-12-25 — **One operation an id, except missing topics** (T2b): ADR-0117 §4 refuses two operations on one id. A part can miss several topics, so for `missing_topic` the pair part and topic must be single; for a statement the rule stands as written. Undo: `_operations` in `ingest/research/review.py`, use the id alone.
- 2026-12-25 — **"Not found" is a name, not a sentence of the model** (T1): a session returns only what it looked for, and code writes "Not found in this run: …"; useful links are document numbers only. So parts 13 and 14 hold no statement without a source.
- 2026-12-25 — **Left for T9 (Georgian):** the pass returns prose by statement number and nothing else (ADR-0116 §5.11), so in a Georgian report a row's name, a law's title, a quote's translation and the removed statements stay in English. To be settled before the choice stands on the form.
- 2026-12-25 — **Left for T5 and T7:** `store` must set each document's label from its address again, and not take it from the research machine; the session's tools and caps are literals of `research.yml`, so here only the schema, parts and task are proven independent of a method's text.
- 2026-12-25 — **Taken back: one operation for every id** (review of pull request 232). The deviation "One operation an id, except missing topics" above no longer holds: an accepted ADR binds, so two operations on one id refuse the report, a part's too (ADR-0117 §4). A reviewer who sees several missing topics in one part names the most important one. Several an id would need the owner's word (D-161).
- 2026-12-25 — **The review of pull request 232, stricter checks.** A principle and an article are a bare number. A date and an edition stand only beside a grade that holds. A grade in prose is allowed only as the same pair of principle and grade as the statement's own checked row, in a conclusion as that of a row it rests on. The absence rule reads more word orders, in English and Georgian. The language a document states decides whether a quote is English. Every dotted host is a web address. The Georgian pass may not add an official grade written in English letters, and its conclusions are counted again.
- 2026-12-25 — **For T4 (the reader): the edges of a part.** Code does not trust the first and the last word or number of a part of a document, because it may be cut. A reader that cuts between words must say so with `Part(…, whole_start=…, whole_end=…)`, set by `text.whole_at`; otherwise a quote that uses the first or last word of a part refuses the report.
- 2026-12-25 — **A Comparison is stored as one table for each standard** (spec §4a), with its column headings and the texts of its marks; the names of the five standards stand in `form.json`, their Georgian for the owner's reading (D-160). How the page fills the cells is left for T12.
- 2026-12-25 — **Not covered: a grade written in Georgian words.** The grade rule knows the English names and short forms only; a Georgian rendering ("დიდწილად შესაბამისი") that the English statement did not hold is not seen by code. To be settled in T9.
- 2026-12-25 — **Second review round of pull request 232: F1–F10 fixed after the second round, not reviewed again.** The pull request stays open for the owner (REVIEW.md: blocking findings after round two are the owner's to decide). F1: an article heading whose text begins on the next line is seen, and "15-1" or "15a" is never read as 15. F2: the original languages' own ways to say "has no …" are known. F3: "has no", "does not have" and "lacks" count as absence wording only before a law, a system, a fund, an insurance or a body, and a statement may say so when its own quote says the same. F4: a negation anywhere earlier in the clause, and "largely" or "partly" before "non-compliant", name no official grade. F5: clear words of a quote decide its language before what the page states. F6: "there is not yet a …" and "there is at present no …" are absence wording. F7: a bare web address inside a quote costs its statement only; in the model's own words, with "www." or "://", and as markup it still refuses the report. F8: a "not found" line with a grade or an absence claim is left out and counted. F9: more endings of web addresses are seen. F10: a table's field is read at its quote's place, with the words after the quote.
- 2026-12-25 — **How far F3 goes, for the owner.** The sentences "Banks lack a recovery plan" and "The law lacks sanctions" were refused after the first round and pass now: they speak of what a law asks or holds, not of a law that does not exist. A quote and a statement must deny the same kind of thing (a law, a system, a fund, an insurance, a body); code compares the kind, not the meaning, so a wrong pairing inside one kind passes and is left to the reviewer.
- 2026-12-25 — **For T4b, a must:** `read` and `find` set `whole_start` and `whole_end` of every part with `text.whole_at`, with a test in T4b. Without it a quote that uses the first or the last word of a part refuses the whole report.
- 2026-12-25 — **One sentence added to the task text of the reading sessions** (T1, `ingest/research/form/tasks.md`, for the owner's reading, D-160): "State what the law provides in the law's own terms, and never state that a law, a system or an institution does not exist unless the passage you quote says so itself." Until now only the line on `not_found` said so.
- 2026-12-25 — **Pull request C (T4) built; T4 stays unticked** until the owner has read `ingest/research/hosts.txt` and the security review is done. Files: `reader.py` (`open`, the record), `fetch.py` (address and size rules), `hosts.py` with `hosts.txt`, `robots.py`, `shown.py` (the shown addresses and the search hook). The tests were written first and seen red (the modules did not exist). Then 48 rules were broken one at a time in a copy: six breaks went unnoticed at first; for four a test was sharpened or added and seen red, and two checks that Python or another rule already made were taken out. The planted cases about a document's text (hidden text, a heading with an instruction, an oversized or binary PDF's text) follow with T4b.
- 2026-12-25 — **The World Bank, the ADB and the "no" list: a question for the owner before the first run.** ADR-0116 §3 refuses every host on the newsletter's "no" list. That list holds not only FINMA (which SPEC-0025 names as today's only one) but also the World Bank, the ADB, the Bank of England, the SRB, the FDIC, the EIB and the AIIB. Built the strict way: **none of them is read**, so parts 9 and 10 of a report can rest on the IMF, the FSB, the BIS and IADI, but not on the World Bank. Undo: `is_forbidden` in `ingest/research/hosts.py`, only on the owner's word.
- 2026-12-25 — **The host list is short on purpose** (T4): only bodies the approved documents name, each line with its source. No national central bank, supervisor, deposit insurer or legal database is named there, so one whose address does not end in `.gov` or `.gov.xx` is labelled "Press, blog or other" until the owner adds a line. Not taken from memory: other countries' government endings (`gouv.fr`, `go.jp`, `gob.mx`), the OECD, the FATF.
- 2026-12-25 — **What `open` answers** (T4): the number, the kind and the size in bytes. The title and the length in characters come with the text, in T4b, as does the tool server around the reader; `open` never repeats a word of a page, an address or an error text.
- 2026-12-25 — **Choices inside the ADR's rules** (T4). Robots rules are read by our own few lines, because Python's reader does not know `*` and `$` inside a rule; a site that refuses its robots file (401, 403, 429, 5xx, a time-out) counts as a site that refuses, a missing file forbids nothing, one over 500 kB forbids everything. The five redirects hold for the robots file too, and every request counts towards the 40. A refusal by robots or terms gets a number like any other, and the note "read instead" is then possible only at another body. An address that failed once is not asked again in the run. IPv6 is accepted only in its ordinary public range, without the ranges that wrap an IPv4 address.
- 2026-12-25 — **Not verified** (T4): a request to a real site through the pinned address (the certificate is asked for under the site's name; no test opens a real connection); the bot-check marks, which are a short list of known ones; the hook inside the GitHub action (T7). The shape of a WebSearch answer was read in this project's own session records.
- 2026-12-25 — **The security review of pull request C (T4), answered.** No high finding; one medium and two low, each fixed with its test seen red first. (1) The reader keeps no cookie: a cookie was filed under the IP address, so one site's cookie went to another site on the same address. (2) An address whose path hides a "." or ".." step (`%2e%2e`, also encoded twice) is refused, because robots rules were compared with the path as written. (3) Azure's service for its own machines (168.63.129.16) is refused by name. Of the two checks taken out after the first breaking of rules, the one on 6to4 and Teredo addresses is back as an explicit list, since Python's own table differs between releases of 3.12; the other, on a user name in the address, stays out: any "@" is refused before it, and tests hold the disguised spellings.
- 2026-12-25 — **Which `.gov.xx` is a government's** (T4, decided for the owner, the safer way): only endings of the country codes ISO 3166-1 assigns, and `gov.uk`. `gov.eu`, `gov.su` or `gov.ac` read "Press, blog or other", because a private party may hold such a name. `gov.co` stays official by design: it is Colombia's. Undo: the two-letter rule in `label`, `ingest/research/hosts.py`.
- 2026-12-25 — **For T4b and T5, from the same review:** the sealed record must not include the sites' robots patterns (`robots` in `record.json`), which are outside text; the reader's server must never switch on httpx's INFO logging, which writes the IP address, the path and the query.
- 2026-12-25 — **Pull request C2, T4b built; T4b stays unticked.** Files: `extract.py` (the text, title, outline and links of a document, in a process of its own), `kept.py` (the kept text and the literal search), and in `reader.py` `outline`, `find`, `read`, the parts read, the budgets, review mode and `checked`, which gives `check.py` its record. The tests of the reader were seen red before the reader had these functions; `extract.py` was written before its tests. Afterwards rules of both tasks were broken one at a time in a copy; three breaks went unnoticed and got a test. One more is left: cutting a line to 300 characters before the heading patterns changes nothing a test can see, because the patterns are already bounded.
- 2026-12-25 — **Still owed for T4b: the trial by hand** on one long real law and one real assessment. Not done tonight: it needs the network and the owner's reading of `hosts.txt`. How `pypdf` reads long real tables is therefore **not verified**. The security review (`critic-security`) of T4b is owed too.
- 2026-12-25 — **Choices inside the ADR's rules** (T4b). Hidden, direction and control characters are taken out once, before the text is kept, so what is read, quoted and searched is one text. What a page hides by `hidden`, `display:none`, `visibility`, a size or opacity of zero is left out with its links; hiding by colour or by a style sheet is not recognised. Table cells are parted by " | ", so that "12" and "500" do not become the number 12 500; raised figures stay raised (article 15¹). A PDF with a password is not read, also when the password is empty and any reader would open it. Pages of a PDF without text are counted in `open`'s answer.
- 2026-12-25 — **What counts and what can be cited** (T4b). Text, titles, headings and links count against the budgets, the fixed sentences around them do not. What `find` shows around a match is a part read like a piece of `read`; an outline is not, nor anything a review reads. A reading session can use only the numbers it was given by its own `open`; a review all of the run. A Comparison of two standards has two review sessions, so the reader knows `review`, `review-1` and `review-2`, each with its own 120,000 characters. The conclusions and the Georgian pass get no reader.
- 2026-12-25 — **Not here: the tool server around the reader.** The T4 line above put it into T4b; the plan's task does not name it, and `read_request` and `read_draft` need T5. It must be built before T7.
- 2026-12-25 — **T5 built, not ticked** (pull request C2): `prepare.py` and `store.py` as the plan names them, `joined.py` (one session's answer out of the action's file, all answers joined with the record) and `sealed.py` (`openssl`). The tests were seen red before the modules existed. The two jobs were tested against a stand-in connection: their SQL has met no real database, because the tables come with T3; `tests/db` cases for it are owed with T3's merge. The workflow is T7.
- 2026-12-25 — **"The plan's usage limit was reached": the wording is not verified** (T5). It is taken only from the last result message of the action's file, when that message is marked as an error, and only when the error text begins with one of a few forms ("Claude AI usage limit reached", "You've hit your limit"). These forms come from memory, not from a real run; any other is stored as "a part of the run ended without an answer". To be corrected at the first real case: `_LIMIT` in `ingest/research/joined.py`.
- 2026-12-25 — **How `prepare` counts the day** (T5). The run's name says only "overview" or "comparison", so a Comparison counts as two units, unless a report stored today shows that it had one standard; a run of an unknown name counts as two. Every start of the day counts, a failed one too. When GitHub's list of runs cannot be read, nothing starts. A refused start stores nothing. A re-run (attempt 2) stops here too, besides the workflow's own step.
- 2026-12-25 — **What `store` does not believe** (T5): the request is read from the database again, labels are made from the addresses again, the note "read instead" is kept only between two bodies on the lists, the methods' hashes come from its own checkout. A missing result is "a part of the run ended without an answer"; one that cannot be opened or has another shape is "the check itself failed". A Comparison with a standard without a checked list (T11) does not start.
- 2026-12-25 — **Fixes after the security review of pull request C2.** (S1) A stored one-standard report lowers the day's count only when a Comparison of today had started before it and no run started before today can have stored it, over midnight. (S2) What a page hides ends where a browser would end it by the HTML standard's rules (`_Open` in `extract.py`): a stray end tag, "/>", "</ x>" and "--!>" no longer uncover it. Compared with the parser `parse5` 8.1.1, already in `web/node_modules`, on 180,000 random broken pages: text was shown that the browser's parser hides on 5 of them, mostly drawings and forms with broken tags inside; the first version of these rules was wrong on 82 of 18,000. The comparison was run by hand and is no test of the repository. (S3) Only runs started by hand are asked for, and a list of runs that is not whole stops the start. (S4) The sealed result names its request and its run (`GITHUB_RUN_ID`); `store` refuses another as "the check itself failed". (S5) `store` stores nothing for `probe` and `planted`.
- 2026-12-25 — **Nothing else is started for a PDF** (review, U2): pypdf's own switch for the program `jbig2dec` is off, so a page that is such a picture counts as a page without text. At the time limit the reading process is killed: on Linux and macOS with everything it started, on Windows only itself. **The memory limit exists on Linux only**, where CI and the real runs are.
- 2026-12-25 — **One report a request** (review, U3): `request_id` is `unique` in T3's migration on the branch `research-b` (read there). When two `store` jobs meet, the slower one stops with "a report is already stored".
- 2026-12-25 — **Not verified (review, U4):** whether the action can end with `is_error: true` while `result` holds the model's own last words; then the model could make a run read as "the plan's usage limit was reached". It cannot be settled without a real failed run: T7's first runs must record the shape of one real execution file.
- 2026-12-25 — **What T7 must enforce** (review, U1). A session has only `WebSearch` and the reader's six tools; no Write, Edit, Bash, Read or sub-agent. The reader's folder stands outside the action's workspace. The session's name is set by the workflow, never by the model. The folder is never uploaded. Why: `record.json`, the documents' texts and `answer-*.json` are plain unsigned JSON, and a model that could write there could forge "parts read". `join` gets `GITHUB_RUN_ID` as its third argument and `store` reads it from its environment. The sealed result must never hold the sites' robots patterns (tested), and httpx's INFO log is never switched on in the reader's server: it names every address (`reader.py` sets it to WARNING, tested).
- 2026-12-25 — **Owed when the branches are brought together:** `read` and `find` must set `whole_start` and `whole_end` on every `Part` through `text.whole_at` (branch `research-a`, `9ef4675`), with a test.
- 2026-12-25 — **The three pull requests brought together on main as #238** (branch `research-all`: #232, #235, #236); nothing merged. Why: #232 conflicted with main, so GitHub's checks ran on none of the three, and the owner decides after reading. Done there: what the line above owed — `checked` in `reader.py` sets both edges of every part that `read` and `find` handed over, the sealed result carries them (`joined.py`) and `store` takes them only as true or false; each test was seen red. The end of a document cut at three million characters still counts as a whole edge, although a word may be cut there. #233 (the migration) is not part of it.
- 2026-12-25 — **Standards assessor, version 2** (T1b; owner's order of 2026-12-25): the BRRD section rests on the text in force, the consolidated version of 11 May 2026, which could be read, so BRRD stays on the form. Added: MREL from Articles 45 to 45m (Directive (EU) 2019/879), the dates of Directive (EU) 2026/806 by provision, 24 requirement groups with their articles for T11 to build its list from. Found on the way: Directive (EU) 2025/1 also amends the BRRD, with national measures applied from 30 January 2027, and is missing from the consolidated text's own list. The acts and dates stand in [[research-standards]]. Version 1 stays recorded; the owner reads version 2 before the first run (D-360).
- 2026-12-25 — **T6 built, not ticked** (branch `research-d`, on top of #238): the list, the report page and the form at `/regulatory/research`, in no menu. The step waits for the owner's look at the two pictures in `docs/screens/research/`. On live the pages show nothing and "Save request" saves nothing until T3's migration is applied: every read or insert that fails ends in a plain sentence or "not found" (tested with the tables missing).
- 2026-12-25 — **The stored body carries two more fields** (T6): `fields`, the name of each table column, and `texts`, the form's own sentences that stand at a statement ("none stated", "Unofficial translation by AI" and four more) in the report's language. Why: the page renders what is stored and keeps no second copy of the Georgian. No report is stored yet, so nothing old lacks them. Undo: `PAGE_TEXTS` and the two lines of `body` in `ingest/research/check.py`.
- 2026-12-25 — **What T6 chose where the plan is silent.** A refused request and one not run yet are cards without a link and have no page. "Pages read" counts the documents the report rests on. When the tables cannot be read the owner sees "No report can be shown: the stored reports could not be read" instead of "No report yet", so that a fault does not look like an empty list. The list shows the newest 100. The form says that what is typed goes to a web search. "Save request" has no limit of its own a minute: it starts nothing. The words the page itself writes ("Date", "Version", "Assessment", what the check cannot prove) are English; a Georgian report needs them in T9.
- 2026-12-26 — **Security review of T6 (#239): nothing high or medium, 4 low, all fixed**, each with a test seen red first. (S1) A body whose reviewer's marks, "only the press" or documents cannot be read whole is refused, where the broken one was left out and the statement looked sound. (S2) A stored finding such as "constructor" no longer breaks the page; it reads "could not be established". (S3) The limits count over the whole body: 2,000 statements and 8,000 quotes, a run stores at most 960 and 3,840. (S4) Every method but POST answers "Not found" at the "Save request" address, for the owner too. Left to T3 (U1): the database's own rules for the two tables stand in #233, not here.
- 2026-12-26 — **A subject has its own expected topics; resolution's list** (owner, 2026-12-26): "topics.json: the expected topics are the same for every subject and fit supervision. Let a subject have its own list, and write one for resolution: who decides and on what conditions; the tools (sale, bridge bank, bail-in); creditor ranking and "no creditor worse off"; MREL; the resolution fund and the public backstop; stays and appeals. A resolution report must not be marked for missing licensing." Built: `ingest/research/form/topics.json` keeps the general list as it was and holds, under `subjects`, a subject's own list for the parts it names. Resolution names two parts: "Powers by article number" (who decides and on what conditions; the tools; creditor ranking and "no creditor worse off"; stays and appeals) and "Main requirements in force" (MREL; the resolution fund and the public backstop; to whom and from what date). Its other parts, every other subject and a topic in the owner's own words keep the general list. The reviewer of a resolution report is not given "licensing", and an answer that marks it is refused. A list that is empty, names a part without topics or a subject the form does not offer stops the program. No method file changed, so no version or hash changed. The approved documents do not say in words that the list is one for all subjects (ADR-0117 §4: "the list of expected topics of each part"); none was edited. The Georgian of the six topics is for the owner's reading with D-160. Undo: take `subjects` out of `topics.json`.
- 2026-12-26 — **Official sites of nine countries added to the host list; T4 stays unticked** (owner, 2026-12-26: "hosts.txt: a central bank, supervisor, resolution authority, deposit insurer, parliament or legal database whose address does not end in .gov.xx would be labelled press. Add the official sites for Georgia, Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan, the United Kingdom, Japan and the United States. Verify each address on an official page, never from memory, and respect each site's own terms. Show me the list in plain words before the first run."). 18 lines added to `ingest/research/hosts.txt` at first, 14 after the review (the next line), each address taken on 2026-12-26 from a link on an official page; the record, with each site's robots.txt and terms, is [[research-official-hosts]]. **Not labelled official, which does not mean not read** (a site without a line is "press", and the reader opens it when a search shows it; only its robots.txt and the "no" lists stop it): the UK Parliament and Japan's deposit insurer (they refuse the reader's name), the National Bank of Kazakhstan (its robots.txt closes its legal acts, publications and statistics), Japan's law translations (only the front page can be opened), Azerbaijan's deposit insurer (no answer). **Never opened:** the FCA (its terms forbid robots and data mining without written consent) and the FSCS (no storing in a retrieval system without permission), by the "no" entries of the next line. **Not verified:** the parliaments of Georgia and Kazakhstan, the legal databases of Armenia and Japan, and which body is the supervisor or the resolution authority in each country. The United States needs no line: its sites end in `.gov`. The Bank of England and the FDIC stay on the "no" list. A listed site's front page can be opened without a search, as for every line of the list. Undo: take the block "National sites" out of `hosts.txt`. The owner reads the list before the first run (D-213).
- 2026-12-26 — **Fixes after the review of pull request #248** (security: 1 medium, 2 low; correctness: verdict OK, 2 medium, 1 low), each with a test first. (S1) "Left out" did not mean "not opened": a site without a line was only labelled press, and the reader would have opened the FCA's and the FSCS's pages although their terms forbid it. Research now has its own "no" entries, lines of a third class `forbidden` in `hosts.txt`, read by `hosts.is_forbidden` beside the newsletter's list, which is untouched: `fca.org.uk` and `fscs.org.uk` and every name under them are refused before any request, robots.txt included. Every other site without a line is still read like any press site; the comments and the record now say so. **Four sites wait for the owner** and left the official list, because nobody could read their terms: `lex.uz`, `adilet.zan.kz`, `kenesh.kg`, `e-qanun.az` — "press" until the owner's word, on no "no" list; 14 national sites remain. (S2) A wrongly written line of `hosts.txt` stops the program: a host that is not a plain name of two or more labels, "www.", an ending many owners share (a short set written in `hosts.py`, and `gov.` with a country's letters), a class that is not one of three, a host twice, not four filled fields. (S3) A line that cites the record must have its row in the record's table. (C1) The way from the stored request's subject to the reviewer's topics is tested through `store.judge`. (C2) Resolution's Georgian topics carry "(bank resolution)", "(bridge bank)" and "(bail-in)" after their terms, as the glossary writes them, and MREL is written out with "(MREL)" after it; a test holds every Georgian topic to the rule of the Georgian pass. (C3) The general list's words are pinned by a hash. Not verified: the weaker sources named in the record (five addresses confirmed only at second step, one on an embassy's page, the FSA's role from a search result not opened). Undo: take the two `forbidden` lines out of `hosts.txt` (the sites become press and readable again); put the four lines back to label those sites official.
- 2026-12-26 — **The owner's change of decision (ADR-0118, proposed, on the documents branch): no separate database role.** The owner, 2026-12-26: "No separate database role. The prepare and store jobs use the existing ingest_writer and INGEST_DATABASE_URL. Its rights on the two new tables: read both, insert a report, nothing else. The research job, which reads the web, still holds no database key. Change #233 and its tests to this and give it the next free number." So there is no role `research_writer` and no secret `RESEARCH_DATABASE_URL`; the prepare and store jobs use `ingest_writer` and `INGEST_DATABASE_URL` with three rights on the two tables (select on requests, select on reports, insert on reports); the two sealing keys are made by `scripts/make_research_keys.sh` after `critic-security`'s review (two rounds on 2026-12-26, verdict OK — as the orchestrating session reports it; the script is not on this branch). The public certificate is named `ingest/research/result-certificate.crt`, because the project's guard treats the usual key ending as a secret file. This replaces what the plan says otherwise in: §1 ("the separate database role with its own secret", the "exact steps for the database role's password"), T3 ("after the owner has made the role", "the job role cannot insert a request and cannot delete; `ingest_writer` reads and writes nothing here", "the migration stops without the role"), T7 ("the three secrets" — now the two keys), §5 questions 2 and 3, and the deviation line of 2026-12-25 on "the role's secret and the two keys, made by the owner". The migration is `20261226001800_spec0025_research.sql` (PLAN-0015's three hold 001500 to 001700 and merge first); it replaces pull request #233. T3's database cases (`tests/db/test_research_access.py`, CI only) are now: the owner reads both; a viewer, an account without a role, `anon` and `ai_reader` read nothing, insert neither a request nor a report and delete nothing; the owner saves only his own request and no report, deletes a report and then its request, cannot delete a request that has a report first, can delete one that never got a report, and deletes no other account's rows; `ingest_writer` reads a request, reads a report and inserts a report, and is refused, each as its own case, an insert of a request, an update of either table, a delete from either and a truncate of either; its effective rights on the two tables read from the catalogue are exactly the three, with none on a single column and none on the report's sequence; the grants and the row rules of the two tables are exactly the listed ones; no role named `research…` exists; the site's role has `delete` on these two tables and no other; update and truncate are refused for every role and for the tables' owner; what a row may hold (the form's choices, the fixed refusal reasons, one report a request, methods and review in the body, no report without a saved request); the real SQL of `prepare.py` and `store.py` and `store.main` itself run as `ingest_writer` (D-276); the migration's stop passes for the plain role and stops for a role that is a superuser or bypasses row rules. `tests/test_research_migration.py` reads the text: no separate role named, no role made, and `ingest_writer` granted nothing but the three rights with a row rule for each. No default privilege existed to take back; the migration still revokes everything on the two tables from `ingest_writer` before it grants. Not ticked: T3 is done when merged and applied, and it is not merged before the owner has approved ADR-0118. Undo: a new ADR and a migration that makes the separate role and moves the three rights to it.
- 2026-12-27 — **The four sites that waited are official** (pull request #260; owner, 2026-12-26, evening: "lex.uz, adilet.zan.kz, kenesh.kg and e-qanun.az: label them official, since they are state legal databases and a parliament; keep to their robots.txt, and if you find terms that forbid reading, never open them. The FCA and the FSCS stay never opened."). Each site's robots.txt and what it publishes as terms were read on the site itself that evening; the sentences stand in [[research-official-hosts]]. None forbids such reading, so all four have a line of class `official` in `ingest/research/hosts.txt`; the FCA and the FSCS stay never opened. The reader checks robots.txt before every fetch. Undo: take the four lines out of the file.
- 2026-12-27 — **T3's migration is applied as 20261226002100** (pull request #253, after the owner's `/approve adr 0118` and `/approve spec 0025`), numbered above the newest one applied, as the plan's rule says. No box is ticked by this line.
