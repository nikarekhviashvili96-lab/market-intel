---
id: PLAN-0018
type: plan
title: Companies, stage 2 — build plan for SPEC-0027 (the proofs first; the engine with its hand checks; the inputs and the control calculations on three companies; the block with three values; sliders; the full working; what the price implies and the sensitivity table; the checks beside; the ten companies; block 1 and Compare last)
status: draft
created: 2026-12-30
updated: 2026-12-30
spec: "[[SPEC-0027-companies-stage-2-valuation]]"
adrs:
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
  - "[[ADR-0120-valuation-is-calculated-by-python-beside-the-site]]"
---

# PLAN-0018: Companies, stage 2 — the valuation

**A draft for the owner, written with the specification on his order of 2026-12-30** ("the specification and the plan
of stage 2 … I want to approve it by 2 January, so that the building starts on the 3rd or 4th"). It cannot be approved
before `/approve spec 0027`; nothing is built before that, `/approve adr 0120` (for T4 onward) and
`/approve plan 0018`.

## 1. Approach

The engine comes first and alone: plain Python with no database and no page, proved by identities and by examples
worked by hand, so that every later task stands on numbers already checked. Then the inputs from the stored figures
and the control calculations on Microsoft, Walmart and Boeing, which the owner reads. Only then the page, in slices
that each leave something whole: three values beside the price; then sliders; then the full working; then what the
price implies and the sensitivity table; then the checks beside the headline; then the ten companies; block 1's line
and Compare last. Where the calculation runs is [[ADR-0120-valuation-is-calculated-by-python-beside-the-site]], proved
in T0 before anything rests on it. Tables are those of
[[ADR-0119-company-figures-one-store-for-three-ways-in]]; no new table is expected.

### What fits by 12 January, said honestly

The dates (owner, 2026-12-30): the large plan until 4 January, half of it until 12 January, and beside this work the
agents, the Saturday letter and the measurement of the runs. The building can start on 3 or 4 January, so the large
plan covers one or two days of it.

| When | What | Confidence |
|---|---|---|
| 3–4 January, large plan | T0 (the proofs), T1 (the engine and its checks), the start of T2 | fits if the approvals are there on the 2nd |
| 5–8 January, half plan | T2, T3 (the control calculations, the owner reads them), T4 (three values on the page), T5 (sliders) | fits |
| 9–11 January | T6 (the full working), T7 (implied, sensitivity), T9 (the ten companies, pictures) | fits if T0 held; tight if the fallback of ADR-0120 is needed |
| if time is left | T8 (peer multiples, economic profit), T10 (block 1's line, Compare) | T8 probably; T10 probably not |

**What falls first, in this order,** when time runs out — scope only: (1) T10, Compare's angle; (2) T10, block 1's
number line; (3) T8, the economic-profit reading on the page (its identity test stays in T1); (4) T8, peer multiples
as a choosable headline, then as a check; (5) T7, the choice of margin as the implied driver; (6) T6's charts, the
tables stay. **What never falls:** every identity and hand example of T1, the proof of each new line in T2, the control
calculations of T3, the test that the page shows only the engine's text (T4), the warnings (T4), the access test.
If the fallback of ADR-0120 is needed (the formulas a second time in the browser's language), T5 grows by about two
days and everything from T8 on falls.

After 12 January, on the small plan, this feature costs no tokens to run: no AI model is in it.

## 2. Tasks

Every task writes its failing test first and is one pull request, merged only on green. No task installs a package.
None changes the live database except T2, and only if its note says so.

- [ ] T0 — **The proofs, before anything is built on them.** (a) A ten-line Python calculation beside the site on a
  preview deployment, called by the site's server; measured twenty times warm and three times after a pause; refused
  when called from outside. The result and the times are written under `## გადახრები`; if it cannot be done or a warm
  answer is over one second, stop and ask the owner (ADR-0120, point 5). Whether this needs a setting in the hosting
  account is said to the owner first, click by click. (b) The pages of [[companies-sources]] §9 opened once more and
  each of the ten companies' industry group matched to a row of the beta table by hand, the result in that file.
  (c) The owner's answers to the ten questions of SPEC-0027 §9 written into the specification before it is approved.
  (REQ-2702, REQ-2707; AC-2707) — verify: the measured times in this file; `bash .claude/hooks/py.sh tools/gates/gate.py --only graph`
- [ ] T1 — **The engine, alone.** A pure Python package: the forecast, the tax with losses carried, the discounting
  with both timings, the terminal value with its limits, the bridge, Bear, Base and Bull given their drivers, the
  economic-profit form, the residual income on equity and the dividend discount value for the invented company of
  identity 2, the search for the implied driver, the sensitivity table, the one rule that makes the text of a shown
  number, and the refusal of a DCF for a financial company. Tests first: the ten identities of SPEC-0027 §4k and both
  hand examples (1,500.00 and 1,573.21; 2,304.319, 2,405.780, 20.56, 21.21; the cost of capital 8.42%). At the end a
  command prints the whole valuation of the invented company as a table. (REQ-2702, REQ-2704, REQ-2705, REQ-2708 to
  REQ-2711, REQ-2713, REQ-2715; AC-2704, AC-2705, AC-2708 to AC-2711, AC-2713, AC-2715) — verify:
  `python -m pytest tests/test_valuation_engine.py`; the printed table in the pull request
- [ ] T2 — **The inputs from the stored figures.** The new lines of SPEC-0027 §4h (basic and diluted weighted shares
  as two lines; long-term investments outside operations; pension and retirement deficits), each proven on the stored
  filings of Microsoft, Walmart and Boeing and compared with the printed reports in
  [[companies-first-comparison]], as stage 1's lines were. The rules for the kind of company, the Base, Bear and Bull
  drivers, the cost of capital and every warning of §4j, one invented case each. The versioned file with the equity
  risk premium, the beta table's rows used and the spread table, each with its date, address and day read, and a test
  that every source in it is named in `docs/domain/`. **Note:** the new lines are rows of the mapping file and the
  registry, read by the nightly job; if a row must be added to a live table, that one step is the owner's yes, asked
  then. (REQ-2706, REQ-2707, REQ-2709, REQ-2714; AC-2706, AC-2707, AC-2714) — verify:
  `python -m pytest tests/test_valuation_inputs.py tests/test_companies_registry.py`
- [ ] T3 — **The control calculations: Microsoft, Walmart, Boeing.** A builder who did not write T1 writes
  `docs/domain/companies-valuation-control.md` from the specification alone: for each company one fiscal year and one
  day's close, every input with its filing, every step as arithmetic. A test holds those inputs and expects the
  engine's value per share to the cent. A difference is settled by finding which is wrong, never by loosening the
  test. **The owner reads the document: this is the first thing he sees.** (REQ-2715; AC-2706, AC-2715) — verify:
  `python -m pytest tests/test_valuation_control.py`; the owner's word on the document
- [ ] T4 — **Three values on the page.** The calculation service of ADR-0120 around the engine; the Valuation block
  on the company's page with the recommended method and its sentence, Bear, Base and Bull, the stored close with its
  date, the differences, the warnings; a financial company's line; nothing stored. The test that every shown figure is
  the engine's text and that the block imports no number formatter; the access test; the banned-words test extended.
  (REQ-2701 to REQ-2705, REQ-2714, REQ-2716, REQ-2717; AC-2701 to AC-2704, AC-2714, AC-2716, AC-2717) — verify: the
  web unit suite and `web/e2e/companies-valuation.spec.ts`; pictures of Microsoft and Boeing, laptop and phone, to the
  owner
- [ ] T5 — **Sliders.** Four sliders with their Base, Bear and Bull marks and a number field each; the assumptions in
  the address; one call when the slider is let go; the waiting state, the failed state, "Back to Base". (REQ-2703,
  REQ-2712; AC-2703, AC-2712) — verify: the browser test with a slowed and a failed calculation; the database row
  counts before and after
- [ ] T6 — **The full working under "More detail".** The forecast year by year, each driver with its rule and the five
  years behind it, the cost of capital line by line with sources and dates, the terminal value with its share, the
  bridge with the line on operating leases, the value per share and its carrying to the day of the price; terminal
  growth and the return on new capital can be changed here. (REQ-2706 to REQ-2709, REQ-2716; AC-2706 to AC-2709) —
  verify: page tests; pictures to the owner
- [ ] T7 — **What the price implies, and the sensitivity table.** The fixed sentence, the choice of driver, the
  no-solution wording; the five-by-five table with the nearest cell marked. (REQ-2711, REQ-2713; AC-2711, AC-2713) —
  verify: page tests on recorded engine answers
- [ ] T8 — **The checks beside the headline.** Peer multiples at the confirmed peers' median with the peers named,
  choosable as the headline; the economic-profit reading; the fixed sentences on why they differ; the methods not in
  this stage named with their reasons. (REQ-2704, REQ-2705, REQ-2718; AC-2705, AC-2718) — verify: engine and page
  tests
- [ ] T9 — **The ten companies.** Each opened on the live site; for each, the value or the named missing input, every
  warning, the share count of Alphabet and Meta checked by hand against their filings' covers, Amazon's and Apple's
  long-term investments against print; the slider's time measured (M-2704). A list in this file; pictures to the
  owner. (REQ-2714, REQ-2715; M-2704, M-2705) — verify: the list, with the date
- [ ] T10 — **Block 1's number line and Compare's angle** "our value against the price". (REQ-2719; AC-2719) —
  verify: page tests

## 2a. What needs the owner's yes, and when it is asked

- Before anything: `/approve spec 0027`, `/approve adr 0120`, `/approve plan 0018`; his answers to the ten questions,
  or his silence, which SPEC-0027 §9 answers for each.
- T0: a setting in the hosting account, if the proof needs one; the fallback, if the proof fails.
- T2: a row in a live table, only if the new lines need one.
- T3: his reading of the control calculations.
- T9: his reading of the ten companies' warnings.

## 3. Gates, tests and evals

- Must be green before every merge: `bash .claude/hooks/py.sh tools/gates/gate.py`, and CI.
- New test files, none calling an outside service or a model: `tests/test_valuation_engine.py`,
  `tests/test_valuation_inputs.py`, `tests/test_valuation_control.py`, `tests/test_valuation_service.py`,
  `web/e2e/companies-valuation.spec.ts`, and unit tests beside the block's components.
- Each new hard rule gets its failing case in the same change (L-013): a terminal growth above the risk-free rate; a
  DCF asked for a bank; a headline that moves when the peers change; a bridge that does not add up; operating leases
  taken off as debt; a shown figure that is not the engine's text; a row written by a slider; a missing input filled
  silently; a source that is not in `docs/domain/`; a scenario with a probability; a banned word.
- No gate is switched off or loosened. If the unit gate needs the new files registered in a protected file, that is
  asked once, in T1.
- These prove the arithmetic and the rules. Whether a rule's Base is sensible for a company is the owner's judgement
  in T3 and T9; no test claims it.

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]]) only if enabled; otherwise one reviewer pass per pull request,
with `critic-correctness` on T1, T2 and T3 and `critic-security` on T0 and T4.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| The calculation service cannot be deployed beside the site, or is slow | T0 proves it first | the owner chooses the fallback of ADR-0120; T1 to T3 are unaffected |
| A new line is mapped wrongly | proof on the filings and against print in T2; the control calculations | the line's row is corrected with a new version; the bridge shows "not counted" meanwhile |
| The control document and the engine disagree | the difference is traced to the formula or the input | none needed: nothing is shown before they agree |
| A rule gives a Base nobody would use | limits, warnings, the rule shown, the slider | a line of the settings file |
| Time | the order of §1 | scope falls in the order written there; no check falls |
| The block breaks the stage 1 page | the block is one component behind the stage 1 line "comes in stage 2" | revert the pull request of T4; nothing is stored, so nothing is left behind |

## 6. Done when

Every task that did not fall is ticked and those that fell are named under `## გადახრები` with the date; every gate
is green; `verifier` → `VERDICT: pass`; the owner has read the control calculations and seen the ten companies on the
site, on a laptop and on his phone.

## Change history

- 2026-12-30 — first version, a draft for the owner; nothing is built.

## გადახრები

(Deviations — added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)
