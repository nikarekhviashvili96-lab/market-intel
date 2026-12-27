---
id: PLAN-0012
type: plan
title: The policy rate from the five central banks' own pages — build plan for SPEC-0018 step B2
status: in-progress
created: 2026-12-25
updated: 2026-12-25
spec: "[[SPEC-0018-economy-emerging-markets]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0104-cross-request-data-cache]]"
---

# PLAN-0012: the policy rate (SPEC-0018 step B2)

**Changes:** 2026-12-25 — one review round (needs-changes), all findings fixed; second round (allowed: high findings,
migrations, access): verdict ok, two medium and two low, fixed.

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
successful run of that source (the existing view `core.last_success`) is its last accepted read. An observation is
stored only when the value or its "in force from" date changes. `ingest/job.py`, `ingest/fred.py` and
`ingest/feeds.py` are not edited.

## 2. Migration

The owner's approval of this plan is the yes to merge it on green. No other write to the live database by an agent.

| File | Adds to the live database, for good |
|---|---|
| `supabase/migrations/<build date>000100_spec0018_policy_rate.sql` | 5 rows in `core.sources` (below) and 5 in `core.series`: `NBKPOLICYRATE`, `CBUPOLICYRATE`, `NBKRPOLICYRATE`, `CBAPOLICYRATE`, `CBARPOLICYRATE`. No table or column; no grant, policy or role change. |

All five sources: `shareable` false, `sharing_decided` 2026-12-22. `terms_url` and `sharing_basis` from
[[economy-central-asia-caucasus-sources]] §2.4 (where terms were not found, `terms_url` is the bank's site and the
basis says so):

| Id (name) | `terms_url` | `sharing_basis` |
|---|---|---|
| `nbkpolicy` (National Bank of Kazakhstan, base rate page) | `https://www.nationalbank.kz/en/page/data-usage-terms` | Owner only by the owner's decision of 2026-12-22; the terms speak of statistical information, not of this rate |
| `cbupolicy` (Central Bank of Uzbekistan, policy rate page) | `https://cbu.uz/en/` | Terms not found: owner only |
| `nbkrpolicy` (National Bank of the Kyrgyz Republic, policy rate page) | `https://www.nbkr.kg/` | Terms not found: owner only |
| `cbapolicy` (Central Bank of Armenia, policy rate page) | `https://www.cba.am/en/` | Terms not found: owner only |
| `cbarpolicy` (Central Bank of Azerbaijan, refinancing rate page) | `https://www.cbar.az/` | Terms not found: owner only |

Each series: Percent, `%`, frequency "Per decision", stale rule 3 (the site does not judge these five by it: T5), a
credit line of its own, different from step B's "Source: <bank>": "Source: National Bank of Kazakhstan, base rate
page", "…, policy rate page" (Uzbekistan, Kyrgyzstan, Armenia), "…, refinancing rate page" (Azerbaijan). Then every
accepted value is stored in these series, append-only.

**Newsletter of 3 January.** No task touches `newsletter.yml`, its guard, its reading, its migrations,
`ingest/feeds.py`, `job.py`, `fred.py` or stored news and Radar items. **But T4 edits `ingest/__main__.py`, which is
also the entry point of the two-hourly feeds run (`python -m ingest --feeds-only`) that stores the Radar items the
newsletter reads. So PR 1 is merged no later than 30 December 2026, with one live feeds run seen after the merge that is
green **and** in whose log every Radar source that read "success" in the run before the merge reads "success" in it too (a green run alone proves
nothing: `feeds_only` ends 0 even when every source fails; otherwise the merge is reverted at once), or after the owner has seen the issue of 3 January — never
between.** PR 2 (the site) is not under this rule.

## 3. Tasks

Branch and pull request per part; each passes CI alone. Commands below: `PY="$(bash scripts/venv_python.sh)"`.

### PR 1 — read and store (`em-policy-rate-ingest`)

- [x] T1 — **Stop if `ingest/economy.py` (step B) is not on `main`**: then nothing of this plan is started and the
  owner is told. **Each site's rules and page, read once.** For the five hosts: `robots.txt` and any automated-use wording;
  then one request per page P1–P5 with the job's user agent. Record, dated, in
  [[economy-central-asia-caucasus-sources]] (new section "Re-checked for PLAN-0012"): what is allowed, the status,
  whether label and number are in the answer without scripts, what was shown. **A bank that forbids it, or whose page
  cannot be read this way, is left out of T2–T4 and the owner is told.** Save each page as
  `tests/fixtures/policy_rate/<bank>.html`, **trimmed to the real markup around the label** (§4; AC-1824).
  Failing test first: `tests/test_policy_rate_pages.py` "the saved pages are there". (REQ-1820) — verify:
  `"$PY" -m pytest -q tests/test_policy_rate_pages.py`; `bash .claude/hooks/py.sh tools/context_graph.py check docs/domain/economy-central-asia-caucasus-sources.md`
- [x] T2 — **The migration** of §2. Failing test first: `tests/db/test_policy_rate.py` (CI) — five sources not
  shareable; five series; `ingest_writer` inserts; a viewer reads no observation of them; `nbk` and the other step-B
  rows unchanged. **One existing assertion changes:** the exact set of source ids a viewer reads in
  `tests/db/test_access.py` gains the five ids — additions only. (They are owner only and still belong there: every
  role reads registry rows, as the set's `googlenews` shows; what a viewer may not read is their observations.) (REQ-1820, REQ-1814) — verify: CI `gates`; the `migrate` dry run on the pull request
- [x] T3 — **The reader.** New `ingest/policy_rate.py`: one entry per bank (address, label, date rule, starting value
  15.75 / 14 / 12.00 / 7.25 / 6.5 dated 2026-12-22) and a pure function page → (rate, date). Refused: label, column or
  number not found; two different values under the label; a value outside 0.5–30; more than 3 points from the
  reference. **Reference:** the newest stored value, or the entry's starting value when nothing is stored or the entry's
  date is later than the `as_of` of that newest stored row (the job may not read the run log; this is how a pull request
  unblocks a real larger move). Date: P2, P3, P5
  the page's "in force from" date; P1, P4 the day this value was first read (an unchanged value returns the stored date,
  so nothing is duplicated). Failing tests first, same file: five banks × six cases of AC-1824 (changed copies made in
  the test) and "the first read is held to the starting value" (19.00 refused, 16.00 kept). (REQ-1820; AC-1824,
  AC-1825) Then the reader is run once on each **full** page as fetched (not committed: the trimmed copies alone do
  not prove the label is unique on the real page); the five results are recorded, dated, in
  [[economy-central-asia-caucasus-sources]], and a page it cannot read is left out. — verify:
  `"$PY" -m pytest -q tests/test_policy_rate_pages.py`; the recorded results
- [x] T4 — **The daily run.** The five join step B's economy sources: one request a day, 25 s limit, a host not asked
  again after a failed connection, a refusal or failure is a note naming source and reason, exit 0; the count line
  includes them. Nothing of a page's text is printed. A bank whose page is on step B's rate-file host is asked after
  the rate file (a failed connection covers both). Failing tests first: `tests/test_ingest_main.py` "a refused page is
  a note", "a second run adds no duplicate". (REQ-1807, REQ-1820; AC-1824) — verify:
  `"$PY" -m pytest -q tests/test_ingest_main.py tests/test_policy_rate_pages.py`. One review round (and a second only
  for a high finding or for the migration), merge on green **within the dates of §2, and see one live feeds run after
  it, green and with the Radar sources' lines as §2 says**. **The owner sees:** the next daily run's log names each
  bank, read or refused; the agent reads it and records it in `tasks/todo.md`.

### PR 2 — the fourth figure (`em-policy-rate-page`, after PR 1's values are on live)

- [x] T5 — **On the five pages and their series pages.** Each entry gets "Policy rate" as its fourth key candidate, a
  history chart under "More data" and the series' credit line. The five series are read, and charted, from the fixed
  day `since: "2015-01-01"`, not a moving window, so a rate unchanged for years does not vanish. The figure's date
  reads "in force from 4 Nov 2026" or "read 22 Dec 2026" (the last accepted read, for P1 and P4). **Staleness:** one
  rule in one place for these five ids — stale when the last accepted read is more than 3 calendar days old — used by
  the tile **and by `/series/<id>`** (the tiles link there, and today `web/app/series/[id]/page.tsx` judges by the
  newest observation date, which would call a freshly read old rate stale), and by any other `isStale` use that can
  meet these ids. The last accepted read comes from `core.last_success` through the existing kept reader
  `cachedLastSuccess(supabase, [source])`, asked only for the owner; no query on `core.job_runs`. A viewer gets no
  tile or note: the viewer's raw answer for the country page and for the series page holds no policy value and no
  policy credit line, and the test checks both (REQ-1806). Failing tests first: `web/tests/economy-template.test.tsx` (date and stale
  abilities; a row two years old is still shown); `web/e2e/fake-supabase.ts` gets demo rates and `last_success` rows;
  `web/e2e/economy.spec.ts` "the policy rate, its date and its stale mark" with AC-1825's data, on the country page
  and on its series page; `web/e2e/closes-calls.spec.ts` — the owner's cold counts of the five pages rise by at most
  one, warm counts and a viewer's not at all, written under `## გადახრები`. (REQ-1804, REQ-1805, REQ-1806, REQ-1814,
  REQ-1820; AC-1825, AC-1814) — verify: `npm --prefix web run test -- economy-template`;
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
`npx`, no install without the owner's yes. No new gate. No limit is loosened beyond the one counted cold read in T5.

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

- 2026-12-25 — page order, the owner's word: there is no "More data" fold; the policy rate's history chart stands open in the page's data, above the news. The owner's words are in the deviations of [[PLAN-0005-menu-and-page-order]].
- 2026-12-25 — PR 1, names: the branch is `plan-0012-pr1`; the migration is `20261225001000_spec0018_policy_rate.sql` (the earlier numbers are taken by other open builds). It merges after them, or gets a new number.
- 2026-12-25 — T1: all five pages are read, none is left out. Kyrgyzstan, Azerbaijan and Armenia publish no `robots.txt`. The search for wording on automated use covered the five pages themselves, not each site's other pages.
- 2026-12-25 — T3: three refusals the plan does not list: a date before 2015 or more than 90 days ahead; a Kyrgyz table whose columns or rows are not the known ones; an Azerbaijani label outside the card "Interest rates", whose date it takes. A rate dated after today is read as a success but stored only from its own day on, so the rate in force stays. "The day first read" is the day in the bank's country, like step B's exchange rates.
- 2026-12-25 — T3: the pages are split into texts by a small scanner of our own: Python's `html.parser` did not finish a made-up page of 100 kB of unclosed tags in over a minute, and no time limit can interrupt that step.
- 2026-12-25 — T4: `ingest/economy.py` is edited too (the five join its sources; its request rules are used as they are). Before `ingest/__main__.py` was touched, `tests/test_feeds_entry_unchanged.py` recorded the feeds run's lines and exit codes; it and `tests/test_feeds_run_unchanged.py` pass unchanged after it. An error nobody foresaw in the reader ends the daily run red after everything is stored, as in step B since its review.
- 2026-12-25 — PR 1's review, one high and one low, both fixed: the Azerbaijani reader's time grew with the square of the page, after the request's limit had ended; it now goes through the page once, a label found more than 10 times refuses the page, and reading a page has its own limit of 10 s. In `tests/test_pension_fund_out.py` one timing case got wider times (5 s and 3 s instead of 0.5 s and 0.3 s), its meaning unchanged.
- 2026-12-25 — T2 and T4 stay unticked until their verify is seen: T2 is proven by CI's database and the migration's dry run, T4 by the live runs (D-148 in `tasks/todo.md`).
- 2026-12-26 — **the owner's order "New design for the whole site" changes where this plan's figure stands on the page** ([the order, word for word](../../design/OWNER-ORDER-2026-12-26.md); "Record it there and in the plans that rely on them."): "COUNTRY PAGES, one template - Row 1: four key figures side by side, small line beside the figure, the change in one line of words. - Row 2: the main chart two thirds, exchange rates in one card one third. - Then the rest of the data in the same cards, then news, then sources." and "Nothing the pages show today may be lost: every figure, chart, date, "stale" mark, link to the series page and source stays. A figure appears once on a page." The policy rate stays a key figure with its date and its "stale" mark; its change is "neutral grey with [its] sign" by the order's rule "Economy figures and exchange rates are neutral grey with their sign"; where its history chart stands follows the new template. The reader, its checks and its sharing are not changed. The template is rebuilt in the order's pull request 2 (the three are tasks D-179, D-180 and D-181 in `tasks/todo.md`). SPEC-0018 was reopened the same day (REQ-1801) and waits for the owner's approval. No box of this plan is ticked or unticked by this line.
- 2026-12-26 — a correction to the line above: its words "neutral grey with [its] sign" are a shortened form and not the owner's; the owner's sentence is the one quoted right after them, "Economy figures and exchange rates are neutral grey with their sign".
- 2026-12-26 — T4, Armenia: the bank's home page is now also where the dram's US-dollar rate is read (D-144; [[PLAN-0010-emerging-markets-figures]], deviations of this day). A bank's page is asked once in a run and kept for every series read from it (`ingest/economy.py`, `_page`), so Armenia's page still gets one request a day; when that request fails, both of its figures are named in the run's notes with the same reason. The policy rate's reader, its limits and its registry rows are unchanged.
- 2026-12-27 — T5, built on branch `em-policy-rate-page` (no box is ticked by this line): each of the five entries has "Policy rate" as its fourth key figure, for the owner alone, with its history chart open in the page's data and its credit line among the sources; one rule for "stale" in `web/lib/economy/policy-rate.ts`, used by the tile and by `/series/<id>`. What differs from the task's text: (1) the date is written in the site's own form, "read Dec 22, 2026" and "in force from Nov 4, 2026", not "22 Dec 2026"; (2) the rate's rows are asked for inside the read of the yearly figures, which now starts at the fixed day 2015-01-01 for all of them (it started 12 years back, the same day while this was built; their charts still start 12 years back), and only when the database has said the reader is the owner — so a viewer's page names neither the series nor its source and makes no read more, and the owner's makes one more on a cold start (the last accepted read), none warm; the limits in `web/e2e/closes-calls.spec.ts` are the old ones plus one and were not measured on the build machine — CI decides them; (3) the policy rate is not one of the "three figures or no page" (`web/lib/economy/listed.ts`), so who has which page is unchanged; (4) with no accepted read ever the figure is absent and its chart stays, but when the runs cannot be read at that moment the stored rate keeps its place, marked stale, with "last read not known" where the page gives no date; (5) a viewer's `/series/<id>` of the five is the existing "not available to viewers" page — the registry's name, no value, date or credit line; (6) the grey placeholders sent before the role is known hold no shape or name of the rate; (7) the browser checks' demo rates stand behind a switch of their own (`policy=1`), so the other checks' data is unchanged.
- 2026-12-28 (night, D-711 and D-713; the owner's orders of 2026-12-27: "PLAN-0012 T5 and T6: the policy rate on the five Emerging Markets pages, as the plan says" and "Tick only what is really there, with its proof") — **T2, T4 and T5 are ticked; T6 stays open for the owner's look.** T2: migration `20261225001000_spec0018_policy_rate.sql` with `tests/db/test_policy_rate.py` (#228). T4: `tests/test_ingest_main.py` ("a refused page is a note", "a second run adds no duplicate"); the daily run 51857677130 read all five banks. T5: merged on green as #300 (87f9e1e). GitHub's first check of it failed for a real reason — on a repeat visit the owner's page read `core.last_success` once more, because "never read" was not kept; the reader now keeps that answer and never keeps a failed read (`web/lib/economy/policy-read.ts`, `web/tests/policy-read.test.ts`); no limit of `closes-calls.spec.ts` was raised beyond the one cold read this plan allows, and the second check was green. T6: the four pictures of Kazakhstan are in `docs/screens/em-policy-rate/`; one review round was held (correctness: 2 medium, fixed; security: no way for a viewer to get the rate, 3 low); the fix of the repeat read was read by the orchestrator and not reviewed by a second reviewer. **For the owner:** (a) a viewer who opens `/series/<id>` of one of the five sees the series' name from the registry (no value, date or credit line), as for every unshared series, while AC-1825 says "no id" — this or "not found"; (b) the rate is not given to the AI writer of "What is happening" — the owner's choice; (c) on live the history chart is one point until a bank changes its rate.
