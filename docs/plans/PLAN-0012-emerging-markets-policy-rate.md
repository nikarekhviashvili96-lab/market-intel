---
id: PLAN-0012
type: plan
title: The policy rate from the five central banks' own pages — build plan for SPEC-0018 step B2
status: draft
created: 2026-12-25
updated: 2026-12-25
spec: "[[SPEC-0018-economy-emerging-markets]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0104-cross-request-data-cache]]"
---

# PLAN-0012: the policy rate (SPEC-0018 step B2)

## 1. Approach

The daily run reads each bank's page (P1–P5 of SPEC-0018 §3) once, takes one number and one date, refuses anything it
did not expect, and stores it as an ordinary series. The five country pages get a fourth key figure, "Policy rate",
for the owner only. Covers REQ-1820, REQ-1807 (P1–P5), REQ-1804 (the policy rate joins), REQ-1805, REQ-1806,
REQ-1814; AC-1824, AC-1825, and AC-1814 for these pages.

**Needs step B first** (`PLAN-0010`, on branch `plan-0010-emerging-markets`, not merged when this was written):
`ingest/economy.py`, `ECONOMY_SOURCES`, the "note, not a failure" class of `ADR-0113` and the five country entries
do not exist yet. T1 re-reads the merged code; a difference is a line under `## გადახრები`.

**No new ADR** (the spec fixes the reading method; ADR-0101 and ADR-0113 cover storage and failures). No secret, key,
install, AI call or workflow change.

**How the "last accepted read" is kept, with no new table:** each bank's page is a source of its own, so the newest
successful run of that source (`core.job_runs`, which the owner may read) is its last accepted read. An observation is
stored only when the value or its "in force from" date changes. `ingest/job.py`, `ingest/fred.py` and
`ingest/feeds.py` are not edited.

## 2. Migration

The owner's approval of this plan is the yes to merge it on green. No other write to the live database by an agent.

| File | Adds to the live database, for good |
|---|---|
| `supabase/migrations/<build date>000100_spec0018_policy_rate.sql` | 5 sources `nbkpolicy`, `cbupolicy`, `nbkrpolicy`, `cbapolicy`, `cbarpolicy`, all **not shareable**; 5 series `NBKPOLICYRATE`, `CBUPOLICYRATE`, `NBKRPOLICYRATE`, `CBAPOLICYRATE`, `CBARPOLICYRATE`. No table or column. |

Each series: Percent, `%`, frequency "Per decision", stale rule 3 (the page judges staleness by the last read, not
this number), credit line "Source: <bank>". Then every accepted value is stored in these series, append-only.

**Newsletter of 3 January:** no task touches `newsletter.yml`, its guard, its reading, its migrations,
`ingest/feeds.py`, `job.py`, `fred.py` or stored news and Radar items. No task falls under the 1–3 January rule. A
task that finds it must edit one of these follows the rule: merged before 1 January 2027 12:00 UTC or after the owner
has seen the issue of 3 January, never between.

## 3. Tasks

Branch and pull request per part; each passes CI alone. Commands below: `PY="$(bash scripts/venv_python.sh)"`.

### PR 1 — read and store (`em-policy-rate-ingest`)

- [ ] T1 — **Each site's rules and page, read once.** For the five hosts: `robots.txt` and any automated-use wording;
  then one request per page P1–P5 with the job's user agent. Record, dated, in
  [[economy-central-asia-caucasus-sources]] (new section "Re-checked for PLAN-0012"): what is allowed, the status,
  whether label and number are in the answer without scripts, what was shown. **A bank that forbids it, or whose page
  cannot be read this way, is left out of T2–T4 and the owner is told.** Save each page as
  `tests/fixtures/policy_rate/<bank>.html`, **trimmed to the real markup around the label** (§4; AC-1824).
  Failing test first: `tests/test_policy_rate_pages.py` "the saved pages are there". (REQ-1820) — verify:
  `"$PY" -m pytest -q tests/test_policy_rate_pages.py`; `bash .claude/hooks/py.sh tools/context_graph.py check docs/domain/economy-central-asia-caucasus-sources.md`
- [ ] T2 — **The migration** of §2. Failing test first: `tests/db/test_policy_rate.py` (CI) — five sources not
  shareable; five series; `ingest_writer` inserts; a viewer reads no observation of them; `nbk` and the other step-B
  rows unchanged. (REQ-1820, REQ-1814) — verify: CI `gates`; the `migrate` dry run on the pull request
- [ ] T3 — **The reader.** New `ingest/policy_rate.py`: one entry per bank (address, label, date rule, starting value
  15.75 / 14 / 12.00 / 7.25 / 6.5 dated 2026-12-22) and a pure function page → (rate, date). Refused: label, column or
  number not found; two different values under the label; a value outside 0.5–30; more than 3 points from the
  reference. **Reference:** the newest stored value, or the entry's starting value when nothing is stored or the entry's
  date is later than the last accepted read (this is how a pull request unblocks a real larger move). Date: P2, P3, P5
  the page's "in force from" date; P1, P4 the day this value was first read (an unchanged value returns the stored date,
  so nothing is duplicated). Failing tests first, same file: five banks × six cases of AC-1824 (changed copies made in
  the test) and "the first read is held to the starting value" (19.00 refused, 16.00 kept). (REQ-1820; AC-1824,
  AC-1825) — verify: `"$PY" -m pytest -q tests/test_policy_rate_pages.py`
- [ ] T4 — **The daily run.** The five join step B's economy sources: one request a day, 25 s limit, a host not asked
  again after a failed connection, a refusal or failure is a note naming source and reason, exit 0; the count line
  includes them. Nothing of a page's text is printed. A bank whose page is on step B's rate-file host is asked after
  the rate file (a failed connection covers both). Failing tests first: `tests/test_ingest_main.py` "a refused page is
  a note", "a second run adds no duplicate". (REQ-1807, REQ-1820; AC-1824) — verify:
  `"$PY" -m pytest -q tests/test_ingest_main.py tests/test_policy_rate_pages.py`. One review round (and a second only
  for a high finding or for the migration), merge on green. **The owner sees:** the next daily run's log names each
  bank, read or refused; the agent reads it and records it in `tasks/todo.md`.

### PR 2 — the fourth figure (`em-policy-rate-page`, after PR 1's values are on live)

- [ ] T5 — **On the five pages.** Each entry gets "Policy rate" as its fourth key candidate, a history chart under
  "More data" and the bank's credit line. Two abilities of the template, fields of the entry: the figure's date reads
  "in force from 4 Nov 2026" or "read 22 Dec 2026" (the last accepted read, for P1 and P4); "stale" when the last
  accepted read is more than 3 calendar days old (the prices run is daily). The last reads are one query on
  `core.job_runs` for the five source ids, asked only for the owner, kept by role (ADR-0104). A viewer gets no tile,
  note, id or credit line (REQ-1806). Failing tests first: `web/tests/economy-template.test.tsx` (the two abilities);
  `web/e2e/fake-supabase.ts` gets demo rates and runs; `web/e2e/economy.spec.ts` "the policy rate, its date and its
  stale mark" with AC-1825's data; `web/e2e/closes-calls.spec.ts` — the owner's counts of the five pages rise by at
  most one, a viewer's not at all, written under `## გადახრები`. (REQ-1804, REQ-1805, REQ-1806, REQ-1814, REQ-1820;
  AC-1825, AC-1814) — verify: `npm --prefix web run test -- economy-template`;
  `cd web && npm run --silent e2e -- e2e/economy.spec.ts`
- [ ] T6 — **Show it and merge.** Pictures of one country page whose look changed, 375 px and 1440 px, light and dark,
  once each. One review round with the viewer's answer in scope (access: a second round if needed); merge on green.
  `tasks/todo.md` records B2 done. **The owner sees:** four figures on Kazakhstan with the rate and its date.
  (AC-1825) — verify: CI `gates` green; the owner's look

### Trace

| Requirement | Tasks |
|---|---|
| REQ-1820 | T1–T5 |
| REQ-1807 (P1–P5) | T4 |
| REQ-1804, REQ-1805, REQ-1806 | T5 |
| REQ-1814 | T2, T5 |

| Criterion | Tasks |
|---|---|
| AC-1824 | T1, T3, T4 |
| AC-1825 | T3, T5, T6 |
| AC-1814 (these pages) | T5 (CI runs `outside-calls.spec.ts`) |

M-003 (changed copies store a value: 0) is T3; a bad read met on live becomes a new case.

## 4. Choices where the spec leaves the "how" open

Each is Claude's recommendation, taken on the owner's word of 2026-12-25.

| Choice | Why | Undo |
|---|---|---|
| Five new source ids, one per page, not step B's bank ids | Sharing is per source: Kazakhstan's rate is owner only while its exchange rate is shared, and the others stay separate the same way | ids are for ever; to share a rate later, one flag in a migration |
| "3 days" means calendar days | The prices run is every day | one constant |
| Saved bank pages are trimmed to the markup around the label | Public repository, terms not found | replace the fixture file |
| P1/P4 store one row per value, and "read" shows the last accepted read | No duplicate rows (AC-1824) | code change in `ingest/policy_rate.py` |

## 5. Gates, risks, rollback

Full checks run in CI only; locally only the task's own test files. Tests first, one task per commit, small pull
requests, one review round each (a second only for a high finding or for access rights, migrations or secrets). No
`npx`, no install without the owner's yes. No new gate. No limit is loosened beyond the one counted read in T5.

| Risk | Fallback (a blocked task does not stop the rest) |
|---|---|
| P3 or P5 does not answer GitHub's runner (never probed) | That bank's figure is absent, the run names it; the others ship |
| A page needs scripts, or a site forbids automated reading | Bank left out (T1), owner told |
| A wrong number within 3 points passes | Date shown; the case becomes a test; a later read stores the right one (the wrong one stays in history) |
| A redesign stops the reading | Last value kept, "stale" after 3 days, named in every run |
| Step B is not built yet | This plan waits; nothing else depends on it |

**Rollback:** `git revert` of PR 2 removes the figure; of PR 1 stops the reading. The 10 registry rows and stored
values stay for good (append-only).

**Steps that need the owner:** approve the plan; look at the live page.

## 6. Not verified

Nothing was run or requested for this plan. The five pages' markup, `robots.txt`, P3/P5 from the runner and whether
numbers show without scripts are T1's. Names from `PLAN-0010` are that plan's words, not code. Step A's page order is
in pull request #188, not yet on `main`.

## 7. Done when

Every task is ticked; CI green; `verifier` → `VERDICT: pass`; the owner has seen the live page.

## გადახრები
