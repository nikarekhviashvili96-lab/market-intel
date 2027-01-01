---
id: PLAN-0018
type: plan
title: Companies, stage 2 — build plan for SPEC-0027 (the proofs first; the engine with its hand checks; the inputs and the control calculations on three companies; the block with three values; sliders; the full working; what the price implies and the sensitivity table; the checks beside; the ten companies; block 1 and Compare last)
status: approved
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
[[ADR-0119-company-figures-one-store-for-three-ways-in]]; one new table is added, for the owner's saved cases (A9),
with his yes after the security review.

### What fits by 12 January, said honestly

The dates (owner, 2026-12-30): the large plan until 4 January, half of it until 12 January, and beside this work the
agents, the Saturday letter and the measurement of the runs. The building can start on 3 or 4 January, so the large
plan covers one or two days of it.

(The table is the plan as it stood before the owner's nine points on inputs; the count that stands, task by task
with the nine points, is in the section after it.)

| When | What | Depends on | Confidence |
|---|---|---|---|
| 3–4 January, large plan | T0 (the proofs), T1 (the engine and its checks), the start of T2 | the three approvals on the 2nd (the owner's answers to the eleven questions are in, 2026-12-30) | fits if the approvals are there on the 2nd |
| 5–8 January, half plan | T2, T3 (the control calculations, the owner reads them), T4 (three values on the page), T5 (sliders) | **stage 1 live with the ten companies** (its page is where the block goes, its figures are the inputs); **one run of the nightly job after T2's new lines are merged**, before T3 can use them; **a second builder for T3**, who has not seen T1's code; T0's proof for T4 | fits if stage 1 is live by the 4th; each day stage 1 is late moves T3 and T4 by a day |
| 9–11 January | T6 (the full working), T7 (implied, sensitivity), T9 (the ten companies, pictures) | T4 and T5; the owner's confirmed industry group for each of the ten (T0) | fits if T0 held; tight if the fallback of ADR-0120 is needed |
| if time is left | T8 (the page of the peer check and of economic profit), T10 (block 1's line, Compare) | the confirmed peers of stage 1 for T8; stage 1's Compare for T10 | T8 probably; T10 probably not |

**What falls first, in this order,** when time runs out — scope only: (1) T10, Compare's angle; (2) T10, block 1's
number line; (3) T8, the economic-profit reading on the page (its identity test stays in T1); (4) T8, peer multiples
as a choosable headline, then as a check on the page (the engine's function and its tests stay in T1); (5) T7, the
choice of margin as the implied driver; (6) T6's charts, the tables stay. **Dropping the peer check from the page
leaves one method only.** The owner's words are "other methods stand beside it as a check", so that is a deviation
from the specification, not a matter of order: it is asked of the owner and written under `## გადახრები` before it
is done, never decided by the builder. **What never falls:** every identity and hand example of T1, the proof of each new line in T2, the control
calculations of T3, the test that the page shows only the engine's text (T4), the warnings (T4), the access test.
If the fallback of ADR-0120 is needed (the formulas a second time in the browser's language), T5 grows by about two
days and everything from T8 on falls.

After 12 January, on the small plan, this feature costs no tokens to run: no AI model is in it.

### The owner's nine points of 2026-12-30: what they cost, and whether 12 January holds

"Every input has a default that the system worked out and explains, and I can change every one of them … If this
moves the date of 12 January, tell me what you would leave out; my order of importance: 1, 5, 2, 6, 3, 9, 4, 8."
(SPEC-0027 §4m, REQ-2721 to REQ-2729.)

The first count of this section was in "days of one builder" (about 16 against nine) and said the date moves. The
independent review counted again in the unit the work is really done in — one **spell** is one builder's run of at
most 90 minutes (CLAUDE.md, the hard limit) — and task by task. That count stands here; it replaces the first.

| Task | Spells of 90 minutes |
|---|---|
| T0, the proofs | 1.5 |
| T1, the engine with the whole interface of §4m | 5 |
| T2, the inputs from the stored figures | 3 |
| T3, the control calculations | 2 |
| T4, three values on the page | 2 |
| T5, sliders | 1 |
| A1, point 1: the cost of capital part by part | 1 |
| A5 with A3, points 5 and 3: "Assumptions" and the terminal value's two inputs | 2 |
| A2, point 2: year by year | 1 |
| A6, point 6: every input for one case alone (larger since the review: the choice "for all three · only for this case" beside every field) | 1.5 |
| T6, the working | 1 |
| T7, implied and sensitivity | 1 |
| A9, point 9: "Save my case" | 2 |
| A4, point 4: the bridge's amounts | 1 |
| A8, point 8: what each change did | 1 |
| T8, the checks beside the headline | 1 |
| T9, the ten companies | 1.5 |
| T10, block 1's line and Compare | 1 |
| **Together** | **about 30** |

**What truly limits the date** is not the number of days but four things: (1) the three approvals — nothing is built
before them; (2) merges are frozen from 1 January 12:00 UTC until the owner has seen the issue of 3 January — branches
may be built in that time, nothing is merged; (3) half the usage from 4 January, shared with the agents, the Saturday
letter and the measurement of the runs; (4) the owner's own readings, each of which a task waits for: the industry
group of beta for each of the ten (T0), the control document (T3), the ten companies (T9).

**The days: 2 to 12 January, two builders.** From the approval on, T1 (the engine) is built beside T2's proof of the
new lines, on two branches: neither needs the other's code. On 2 and 3 January, on the large plan, about six spells
(T0, most of T1, the start of T2). From 4 to 12 January, nine days.

**The date sentence: all nine points fit by 12 January — about 30 spells against about 33 — on one condition:
three spells a day for the valuation from 4 January, every day, beside the other work.** The margin is three
spells; a spell that has to be done twice, or a late reading by the owner, uses it. The spells do not count each task's
review and GitHub's check of 22 minutes. That the half-size plan gives three spells a day is **not measured**; it is
checked on the evening of 4 January against that day's real count, and the owner is told.

**If the condition fails** (two spells a day give about 24), scope goes in this order and nothing else does: first
T10 (block 1's line, Compare's angle), then the other extras — the economic-profit reading on the page, peer
multiples as a headline to choose (the check itself stays on the page: dropping it needs the owner's yes), the
margin as the implied driver, T6's charts; then, in the owner's order from the end, **8** (what each change did),
**4** (the bridge's amounts), **9** ("Save my case"). Points 1, 5, 2, 6 and 3 do not go. The engine answers for 8, 4
and 9 from T1 on (SPEC-0027 §4m, "The engine's interface"), so each is later a piece of page, and for 9 one table;
none needs a formula changed. What was left out is written under `## გადახრები` with the date and told to the owner
the same evening.

Never left out, as before: every identity and hand example, the examples of §4m by hand (a to f), the control
calculations, the test that the page shows only the engine's text, the refusals in words, the access tests.

## 2. Tasks

Every task writes its failing test first and is one pull request, merged only on green. No task installs a package.
None changes the live database except T2, and only if its note says so, and A9, whose one table is the owner's yes
after the security review.

- [ ] T0 — **The proofs, before anything is built on them.** (a) A ten-line Python calculation beside the site on a
  preview deployment, called by the site's server; measured twenty times warm and three times after a pause; the
  signed request of ADR-0120 point 2 proved with four refusals (no signature, a wrong one, a right one over another
  body, one older than 60 seconds); which server-only value both sides already hold is named from the list of names
  alone, no value is ever read; it qualifies only as a random secret of at least 32 bytes that the platform does not
  set by itself and that is not public, otherwise the owner adds one; the comparison is constant-time. The result and the times are written under `## გადახრები`; if it cannot be done or a
  warm answer is over one second, stop and ask the owner (ADR-0120, point 5). If a new value in the hosting account
  is needed after all, the owner is told so first and makes it himself, click by click. (b) The pages of
  [[companies-sources]] §9 opened once more; for each of the ten companies **one** industry group of the beta table
  proposed, written into that file with the reason, for the owner to confirm (a company's code may fit several
  groups: no Base beta without his choice); the heading of the operating-margin column of the margins page read and
  named there. (c) Done on 2026-12-30: the owner's answers to the eleven questions stand in SPEC-0027 §9. (d) That
  the 10-year yield's stored row is read from the Federal Reserve Board's own file (the owner's answer 6; its own
  task, branch `ten-year-yield-board`): looked up, not built here; until it is, the page shows no value.
  (REQ-2702, REQ-2707; AC-2707) — verify: the measured times in this file; `bash .claude/hooks/py.sh tools/gates/gate.py --only graph`
- [x] T1 — **The engine, alone.** A pure Python package: the forecast, the tax with losses carried, the discounting
  with both timings, the terminal value with its limits, the bridge, Bear, Base and Bull given their drivers, the
  economic-profit form, the residual income on equity and the dividend discount value for the invented company of
  identity 2, the search for the implied driver with its three outcomes, the sensitivity table, the share count of the
  balance-sheet day with the split refusal, the growth for ever at the lower of the risk-free rate and 3%, **the
  test for a last year far outside the history and the "as if the last year held" value** (REQ-2720, AC-2720: 39.60,
  33.31 and 64.92 against 20.56; the sentence itself is T4's), **the peer-multiple value by stage 1's own lines** (the function and its
  tests are here, so that AC-2705 and identity 9 are proved even if T8's page falls), the one rule that makes the text
  of a shown number, the refusal of a DCF for a financial company, and **the whole interface of SPEC-0027 §4m**:
  every input of its table accepted from the first version **for all three cases and for each case alone**, which
  value wins (rules 1 to 8: a case's own value, else the value for all, else the suggestion), typed years, the effect
  of each change, every refusal in its own words (the owner's three, and the values with no formula result) and every
  warning — so that a part of the page left out now comes later without a new design; the one rounding rule of
  REQ-2702; the carrying to the price day at the cost of capital when that is set directly. The hand examples (a) to
  (f) of §4m are tests here (9.581% and 18.45; 25.33 and 25.98; 19.02 and 22.27; 28.98 +8.42, 17.15 −3.41, 24.02
  +3.46; 21.56, 18.69, 19.60; 14.18 with the gain taken out). Tests first: identities 1 to 12 of SPEC-0027
  §4k (identity 13, the proof of a request, is T4's) and the hand examples (1,500.00 and 1,573.21; 2,304.319,
  2,405.780, 20.56, 21.21; the third, with its loss carried and used: 1,338.969 and 1,404.323; the cost of capital
  8.42%). At the end a command prints the whole valuation of the invented company as a table. (REQ-2702, REQ-2704,
  REQ-2705, REQ-2708 to REQ-2711, REQ-2713, REQ-2715, the engine part of REQ-2718, the engine part of REQ-2720 to
  REQ-2729; AC-2704, AC-2705, AC-2708 to AC-2711, AC-2713, AC-2715, the engine part of AC-2718 and of AC-2720 to
  AC-2728) — verify:
  `python -m pytest tests/test_valuation_engine.py`; the printed table in the pull request
- [x] T2 — **The inputs from the stored figures.** The new lines of SPEC-0027 §4h (basic and diluted weighted shares
  as two lines; long-term investments outside operations; pension and retirement deficits), each proven on the stored
  filings of Microsoft, Walmart and Boeing and compared with the printed reports in
  [[companies-first-comparison]], as stage 1's lines were. The rules for the kind of company, the Base, Bear and Bull
  drivers by the number of values (series of five, four, three and two), the cost of capital with its floor, and every
  warning of §4j, one invented case each. The versioned file with the equity risk premium (its day, the rate it was
  solved against, which basis), the beta table's rows used and the spread table, each with its date, address and day
  read, and a test that every source in it is named in `docs/domain/`. Boeing's preferred amount is read from its
  annual report's own data file by the reader of `ingest/companies/segments.py` (the owner's answer 5), proved against
  the printed 5,750; "typed from print" is built only as the marked fallback. Preferred shares inside equity
  (Alphabet, Procter & Gamble) proved against print. **The tax rate of year 1** is stage 1's `tax_rate_used`, with no
  new rule: what it gives for Alphabet and Amazon in the year of their gains outside the business is proved here and
  written into the control document, with the reason the page shows. **A gain on disposals inside operating income**
  (SPEC-0027 §4b): whether stage 1's line stands inside operating income is read from the filing's own sum, proved on
  Boeing 2025 (9,672), and operating income without it feeds the margin of year 0, the margin series, the kind test,
  the interest cover and the return on invested capital; one invented case with the gain inside (example f: 14.18)
  and one with it outside. **Note:** the new lines are rows of the mapping file and the
  registry, read by the nightly job; if a row must be added to a live table, that one step is the owner's yes, asked
  then. (REQ-2706, REQ-2707, REQ-2709, REQ-2714; AC-2706, AC-2707, AC-2714) — verify:
  `python -m pytest tests/test_valuation_inputs.py tests/test_companies_registry.py`
- [x] T3 — **The control calculations: Microsoft, Walmart, Boeing.** A builder who did not write T1 writes
  `docs/domain/companies-valuation-control.md` from the specification alone: for each company one fiscal year and one
  day's close, every input with its filing, every step as arithmetic. A test holds those inputs and expects the
  engine's value per share to the cent. Boeing is worked by hand with the gain of 9,672 taken out of
  operating income, the reported figure beside it. A difference is settled by finding which is wrong, never by loosening the
  test. **The owner reads the document: this is the first thing he sees.** (REQ-2715; AC-2706, AC-2715) — verify:
  `python -m pytest tests/test_valuation_control.py`; the owner's word on the document
- [ ] T4 — **Three values on the page.** The calculation service of ADR-0120 around the engine; the Valuation block
  on the company's page with the recommended method and its sentence, Bear, Base and Bull, the stored close with its
  date, the differences, the warnings; the one sentence on a last year far outside the company's history, in its three
  forms (REQ-2720, AC-2720); a financial company's line and the methods not in this stage, each with its
  reason; nothing stored. The test that every shown figure is the engine's text and that the block imports no number
  formatter; the access test with the four refused requests (identity 13); the stored inputs read through
  `ownerOnly()` and no answer kept between requests; the banned-words test extended.
  (REQ-2701 to REQ-2705, REQ-2714, REQ-2716, REQ-2717; AC-2701 to AC-2704, AC-2714, AC-2716, AC-2717) — verify: the
  web unit suite and `web/e2e/companies-valuation.spec.ts`; pictures of Microsoft and Boeing, laptop and phone, to the
  owner
- [ ] T5 — **Sliders.** Four sliders with the suggestion marked on each and a number field each; the assumptions in
  the address; one call when the slider is let go; the waiting state, the failed state, "back to the suggestion";
  at most three warning lines with "N more"; the button "Assumptions". (REQ-2703,
  REQ-2712; AC-2703, AC-2712) — verify: the browser test with a slowed and a failed calculation; the database row
  counts before and after
**The owner's nine points, in his order of importance (1, 5, 2, 6, 3, 9, 4, 8).** They are built after T5 in this
order, except that A3 is built with A5 (it is two rows of A5's list). Each is page work on an engine that already
answers for it (T1); each leaves the page whole.

- [ ] A1 — **Point 1: the cost of capital, part by part.** The fields for the risk-free rate, beta without debt, the
  debt weight for beta, the premium, the spread or the cost of debt, the tax rate, the two weights; the cost of equity
  and WACC shown as calculated; the line when WACC is set directly; the lines for two debt weights and two tax rates.
  (REQ-2721, REQ-2727; AC-2721, AC-2727) — verify: engine tests of §4m's examples (a) and (b); page test of the lines
- [ ] A5 — **Point 5: "Assumptions".** One press opens every input of §4m's table in its groups, each with the
  suggested value, the sentence why, source and date, and mine; "back to the suggestion" and "return all" (every
  value of mine in all three cases, the cost of capital set directly included); the list at 375 and at 1280 points
  wide; before the press nothing but the case switch and the four sliders can be changed. It takes the place of T6's
  separate cost-of-capital and terminal tables. (REQ-2725, REQ-2716; AC-2725, AC-2716) — verify: the test over every
  id (no empty slot); the browser test at 375 and 1280 points that counts the controls before the press and finds
  every id after it; pictures to the owner
- [ ] A2 — **Point 2: year by year.** Inside "Assumptions", under the heading "More detail", ten years of growth, margin and sales to capital for the
  chosen case; a typed year marked and kept; clearing one year; the slider's label "{n} years set by me".
  (REQ-2722; AC-2722) — verify: engine tests of example (c) and of the path formula; page test
- [ ] A6 — **Point 6: Bear, Base and Bull, each by itself — every input.** The switch on the main view and on top
  of "Assumptions"; the three drivers belong to the chosen case; beside every other field the choice "for all three ·
  only for this case", a case's own value marked "changed by me, {case} only" and beating the value for all; the
  fourth slider marked as set for all three; the table, the implied assumption and §4l's sentence marked "Base".
  (REQ-2726; AC-2726) — verify: engine and page tests
- [ ] A3 — **Point 3: the terminal value's two inputs**, as two rows of A5's list, with their refusals and warnings.
  (REQ-2723, REQ-2708; AC-2723) — verify: engine tests of each refusal; page test
- [ ] A9 — **Point 9: "Save my case".** First the security review of the table and its access rules
  (`critic-security`); the owner's yes to the table is given already, "after the security review" (2026-12-30), so
  he is told the review's result in plain words and the migration follows, alone in its pull request: one table that
  adds only; the owner reads and adds, nobody updates or deletes, a viewer and nobody read 0 rows. Then saving, the
  list, earlier versions, putting away and bringing back (which work at any count; the limits count saved rows
  only), opening beside today's suggestion with "Since you saved this …", a renamed input, a new version of the
  rules. A row holds the owner's values, the stored figures and held source values with document and date, the close
  and the versions — no number the engine made by a rule. Saved cases are kept until the owner says otherwise; one is
  removed for good at his request by a migration he sees. The engine reads no database: the site's server reads the
  row, only through `ownerOnly()` and never kept between requests, and sends the inputs (ADR-0120). (REQ-2729,
  REQ-2703; AC-2729) — verify: `tests/db/test_valuation_cases_access.py`; the test that builds a row from an engine
  answer and fails on any key or number beyond the allowed ones; the cache test with the saved case in it; page tests
- [ ] A4 — **Point 4: the bridge's amounts.** Fields for cash, long-term investments, debt, the pension deficit,
  preferred shares, minority interests and the share count, each marked "changed by me" where it feeds; the line when
  the bridge's debt and the weights' debt differ. (REQ-2724; AC-2724) — verify: engine tests (debt 400: 21.56; 110 shares alone:
  18.69; both: 19.60; a negative amount used with its warning); the row
  counts of figures and measures before and after
- [ ] A8 — **Point 8: what each change did.** The list of single effects, the line "All my changes together", the
  fixed line that they need not add up. (REQ-2728; AC-2728) — verify: engine test of example (d): +8.42, −3.41,
  +3.46, each equal to the difference of the two shown values

- [ ] T6 — **The full working under "Assumptions"**, after the inputs. The forecast year by year, each driver with its rule and the five
  years behind it, the cost of capital line by line with sources and dates, the terminal value with its share, the
  bridge with the line on operating leases, the value per share and its carrying to the day of the price; the
  sentence on a gain inside operating income. The fields themselves are A5's. (REQ-2706 to REQ-2709, REQ-2716; AC-2706 to AC-2709) —
  verify: page tests; pictures to the owner
- [ ] T7 — **What the price implies, and the sensitivity table.** The fixed sentence, the choice of driver, the
  no-solution wording; the five-by-five table with the nearest cell marked. (REQ-2711, REQ-2713; AC-2711, AC-2713) —
  verify: page tests on recorded engine answers
- [ ] T8 — **The checks beside the headline, on the page.** The engine's peer-multiple value (built and tested in
  T1) shown at the confirmed peers' median with the peers named, choosable as the headline; the economic-profit
  reading; the fixed sentences on why they differ. (The methods not in this stage are named with their reasons in T4
  already.) If this task falls, one method is left: a deviation the owner must agree to first (§1). (REQ-2705,
  REQ-2718; AC-2718) — verify: page tests
- [ ] T9 — **The ten companies.** Each opened on the live site; for each, the value or the named missing input, every
  warning, the share count of Alphabet and Meta checked by hand against their filings' covers, Amazon's and Apple's
  long-term investments against print; the slider's time measured (M-2704). A list in this file; pictures to the
  owner. (REQ-2714, REQ-2715; M-2704, M-2705) — verify: the list, with the date
- [ ] T10 — **Block 1's number line and Compare's angle** "our value against the price". (REQ-2719; AC-2719) —
  verify: page tests

## 2a. What needs the owner's yes, and when it is asked

- Before anything: `/approve spec 0027`, `/approve adr 0120`, `/approve plan 0018`; his answers to the eleven questions
  are given (SPEC-0027 §9).
- T0: his confirmation of one industry group for each of the ten; a value in the hosting account, only if the two
  sides hold no common one; the fallback, if the proof fails.
- Whenever T8's peer check would fall: his yes to a block with one method.
- T2: a row in a live table, only if the new lines need one.
- T3: his reading of the control calculations.
- A9: his yes to the one new table is given, "after the security review" (2026-12-30): he gets the review's result
  in plain words before the migration, and a finding of the review stops it until he has decided; a migration to the
  live database is not undone by a revert.
- Before any of points 9, 4 or 8 is left out for the date: his word, with what was left out written under
  `## გადახრები`.
- T9: his reading of the ten companies' warnings.

## 3. Gates, tests and evals

- Must be green before every merge: `bash .claude/hooks/py.sh tools/gates/gate.py`, and CI.
- New test files, none calling an outside service or a model: `tests/test_valuation_engine.py`,
  `tests/test_valuation_inputs.py`, `tests/test_valuation_control.py`, `tests/test_valuation_service.py`,
  `web/e2e/companies-valuation.spec.ts`, and unit tests beside the block's components.
- Each new hard rule gets its failing case in the same change (L-013): a growth for ever at or above the cost of
  capital (one above the risk-free rate is allowed, with its warning, and has its own case); weights that do not add
  up; a beta below zero; a saved row that holds a number made by a rule; a gain on a disposal left inside the margin;
  a DCF asked for a bank; a headline that moves when the peers change; a bridge that does not add up; operating leases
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
- 2026-12-30 — after the review: the peer-multiple function and identity 9 moved into T1, only its page stays in T8;
  dropping the peer check is a deviation for the owner; "depends on" beside the dates; T0 proves the signed request
  and proposes one beta group per company; T2 holds the premium's day and rate and the amount typed from print.
- 2026-12-30 — the owner's answers to the eleven questions (T0, T1, T2, T4), and his nine points on inputs: the
  engine's whole interface in T1; tasks A1, A5, A2, A6, A3, A9, A4, A8 in his order; what they cost (about 16 days
  against nine), what holds for 12 January (points 1, 5, 3, 2), what is left out first (8, 4, 9, then 6) and what
  goes before them; one new table, with his yes after the security review.
- 2026-12-30 — after the independent review of the nine points: the count redone in spells of 90 minutes, task by
  task (about 30 against about 33, two builders, 2 to 12 January): all nine points fit on the condition of three
  spells a day from the 4th; if it fails, T10 and the extras go first, then 8, 4, 9. T1 holds every input for each
  case alone, the rounding rule and examples (a) to (f); T2 the tax rate without a new rule and the gain inside
  operating income (Boeing); T5, T6, A5: "Assumptions" and "back to the suggestion"; A9: what a row holds, how long
  it is kept, `ownerOnly()`; §3's list of hard rules corrected.

## გადახრები

(Deviations — added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)

- 2026-12-30 — T1 is done in three pull requests, #376 (c949aea) and #380 (d207b78), its tests in three files (`tests/test_valuation_engine.py`, `_second.py`, `_third.py`) because one file grew too long. Beyond the text: peers left out are named, the quartile rule is said, and a caller may leave the slow searches out (`searches: false`), so that a slider answers in 0.03 s.
- 2026-12-30 — A request that arrives as a document cannot set the number of years, the years of growth or the hand examples' return on new capital: they would give a value that is not the ten-year valuation without saying so.
- 2026-12-30 — T2 is done in #373 (83cf784) and #378 (960f885). What stage 1's tax rate gives for Alphabet (16.78%) and Amazon (19.61%) stands in `docs/domain/companies-valuation-inputs.md`, not in the control document, which treats Microsoft, Walmart and Boeing only.
- 2026-12-30 — Boeing gets Base alone: its five margins are all negative and the specification says nothing of a Bear or Bull without a margin. Chosen for the owner until they decide (D-755).
- 2026-12-30 — T3 is written and merged (#379, d9aa161): the engine and our inputs give the control's value in all seven cases. The box stays open until the owner has read the document.
- 2026-12-30 — A piece the plan did not name: the site must read the inputs from somewhere. The Companies job now stores one document of inputs per company in `companies.valuation_inputs` (#382, b6fd3b2; the migration only adds), and one function, `ingest/valuation_inputs/document.py` `answer`, takes it with the day's close and rate. ADR-0120 point 2 speaks of "the stored inputs"; this is where they are.
- 2026-12-30 — The trial of T0 (a) also loads the real calculation, from `ingest/` and from a copy under `web/api/_engine`, because the host's packing decides where the code must lie.
- 2026-12-30 — The owner has read and accepted the control calculations ("The rules stay; do not tune them to the price"), so T3 is closed; Boeing stays Base alone, and the page says why.
- 2026-12-30 — Two additions by the owner's order (D-756, point 3), beyond SPEC-0027: a line under the three values with what Base would be if new capital after year 10 went on earning what it earns in year 10 (Microsoft 390.15), and, when Base is more than 25% from the price, the two or three assumptions that explain most of the gap; and the sentence of §4l also for sales to capital, when the last year is the lowest or highest of the five and more than a quarter from the median (Microsoft 0.8745 against 1.2060: 321.73 instead of 340.76). The specification stays as approved; this line is the record.
- 2026-12-30 — T0 (b) waits for the owner's six steps on the hosting service; T4 and T5 are built on the branch `valuation-page` with sample data and are not merged before it (the owner's order D-755, point 3).
- 2026-12-31 — T0 (b): the owner's trial on the hosting service passed. The host does not pack `ingest/` with the function, so a copy travels with it: `web/api/_engine`, written by `tests/valuation_engine_copy.py`, held to its sources by `tests/test_valuation_engine_copy.py`.
- 2026-12-31 — T4, T5, A1, A3, A5 and T7 stand together on the company's page "B" (branch `valuation-page-0101`; the owner's order D-771). One change asks once: what the price implies and what alone would give the price come in the same request (0.3 to 0.7 s on the builder's machine) and no longer in a second, later one. A drag asks when it is let go; a key on the slider a quarter of a second after the last one, a typed number at Enter, on leaving its field, or 0.7 s after the last key. The first slider is named "Future revenue growth": "Revenue growth" is the name of the measure of past years, held by one definition.
- 2026-12-31 — Of T7 the choice of the driver (growth or margin) is not built: the engine has the fixed sentence for growth alone, and this plan names it among the first to be left out. Of A6 only the three sliders belong to one case; the other inputs count for all three. A2, A4, A8, A9, T6, T8 to T10 are not built.
- 2026-12-31 — **One rule for the cost of capital, by the owner's order (D-778):** wherever it is moved (the slider, the sensitivity table, the football field, one input at a time, what alone would give the price, why Base stands below the price), it counts as set directly. The return on new capital after year 10 follows it, unless the owner has set that return. The rate that carries the value to the day of the price did make a difference: Base used the cost of equity (Microsoft 10.99%) and the slider its own cost, so the slider standing exactly at Base's cost gave 340.45 and not 340.76. Now the value is always carried at the cost of equity of the parts; the cost set directly carries it only where a part is missing. Hidden digits made a second difference (the row shown as 10.29% was calculated at 10.2857…%): a cost of capital or a growth for ever moved away from Base is now rounded to the two digits shown and calculated at exactly that, and a typed cost equal to Base's as shown is Base. Bear, Base and Bull keep every value. Microsoft's table at Base's growth for ever, 9.79% to 11.79%: 384.99, 361.63, 340.76, 321.56, 304.28 (before: 394.15, 365.62, 340.76, 318.93, 299.59); the football field 318.49 to 365.36 (before: 316.49 to 370.40); one point lower 384.99 (before: 383.12). SPEC-0027 says otherwise in REQ-2721, §4f step 12, §4g, §4m rule 2 with its example (b), and AC-2721 (25.98 becomes 26.13, also in T1 above): its new text stands on the branch `spec-0027-one-rule` and waits for the owner's approval, because a reopened specification stops every merge while this plan runs on it.
- 2027-01-01 — **The valuation is a main page of Companies, by the owner's order (D-782).** A third tab "Valuation" at `/companies/valuation` chooses a company with the site's search field and opens its lab; inside the lab another company can be chosen, and it opens fresh. A company's page has the button "Valuation" at the top on Annual, Quarterly and the last twelve months. For the owner the lab's address never answers "not found" for a company he named: it says in one sentence why there is no valuation (not on the site, not read yet, not switched on, no figures under US rules), and a missing input leads to its slider by one press. Not done in this change: the old block at the bottom of the company's page still stands and still calculates on Annual; the small card of D-772 point 1 replaces it in a change of its own, because the browser tests of the old block (`web/e2e/companies-valuation.spec.ts`) have to move to the lab first.
- 2027-01-01 — **The small card stands in place of the old block, by the owner's order (D-782 point 3, D-772 point 1).** At the bottom of a company's page, on Annual, Quarterly and the last twelve months, it shows the newest stored close with its currency and day, or the one sentence on a missing price, and the button "Generate valuation"; opening the page calculates nothing. The old block's browser tests drive the lab now. Its table "Why Base stands below the price" and its list of other methods have no place in the lab, so no page shows them; their code and unit tests stay, because no file is deleted without the owner's yes.
