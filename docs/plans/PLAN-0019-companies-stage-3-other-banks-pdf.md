---
id: PLAN-0019
type: plan
title: Companies, stage 3 — build plan for SPEC-0028 (what a company is; companies outside the SEC; banks' measures and page; banks' valuation; Compare; the PDF way last)
status: draft
created: 2026-12-31
updated: 2026-12-31
spec: "[[SPEC-0028-companies-stage-3-other-banks-pdf]]"
adrs:
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
  - "[[ADR-0120-valuation-is-calculated-by-python-beside-the-site]]"
  - "[[ADR-0121-what-the-owner-may-confirm-on-a-company]]"
---

# PLAN-0019: Companies, stage 3 — Other, banks, PDF

**A draft for the owner.** It cannot be approved before `/approve spec 0028`. Nothing is built before `/approve adr 0121` and
`/approve plan 0019`,
and nothing is merged before the owner has seen the newsletter of 3 January 2027.

## 1. Approach

Two proofs come first, because two things are not known: which figures of US banks the SEC's data holds, and whether the
source for "Other" can be read every night without breaking off. Then what every part rests on: the kind and the countries of
a company. Then "Other" and the banks' page, side by side, for they meet in Lion Finance. The banks' valuation is built like
stage 2's: the engine alone first, proved by the equality of dividends and residual income, the page after it. The PDF way is
last, because everything before it is useful without it. The investment memo (T8) comes before it: the owner's word of 31 December
2026 is "if time is short, the PDF upload is cut, not this".

ADR-0119 already holds the ways in, the tables and the one deletion, ADR-0120 where a valuation is calculated. What the owner
may confirm and correct on the site is more than ADR-0119 lists: [[ADR-0121-what-the-owner-may-confirm-on-a-company]] adds it.
The model session that reads a PDF gets its own record before T7, as ADR-0119, point 5 asks. The memo's sessions get one before T8;
it is the same record PLAN-0017 T11 asks for, so it is written once for all agents of Companies.

### What fits, said honestly

The owner's dates: a and b until 7 January, c until the 10th, then checks only. From 4 January his usage is about half.

**What we know from this week.** One task here is one builder's run of 35 to 80 minutes, one or two reviews, usually one
round of repairs, and 22 to 30 minutes of GitHub's check: about three hours until it is merged. Two run side by side. On the
large plan six to eight such pieces went through in a night. How many the smaller plan carries a day was not measured; this
plan reckons with **three a day**. That is an assumption, not a fact.

**What else wants the same days** (all promised for before the 12th): the rest of the valuation's page (PLAN-0018 T5 to T10),
the first Saturday letter (PLAN-0011 T9, T16, T10), the agents of Companies in their smallest form (PLAN-0017 T11 to T15), and
whatever of the orders of 30 and 31 December is not on the site by the freeze.

| When | Stage 3 | Beside it | Confidence |
|---|---|---|---|
| 3 to 4 January, after the newsletter is seen | T0 (two proofs), T1 (kind and countries) | what waits on branches from the freeze is merged first, one by one | fits |
| 5 to 7 January | T2a (foreign companies at the SEC), T2 (Other), T3 (banks' measures and page), T4 (the banks' engine) | the valuation's sliders | **very tight.** T2a and T2 fit; T3 and T4 probably end on the 8th or 9th |
| 8 to 10 January | T5 (the banks' valuation on the page), T6 (Compare, peers, list) | **Saturday the 9th: the first Weekly**, started by hand, facts only, no automatic start | T5 fits, T6 fits in its small form |
| 10 to 12 January | checks and repairs only | the ten companies and Lion once more against print | must stay free |
| from 12 January | **T6a (peers from the whole world) first, if it did not fit before the 10th;** then T9 and T13 (kept valuations and the card; "How it works"), then T10 to T12 (the cash river, "Multiples" and "Money flow", the methods' own workings, the valuation as PDF) | | about a week on the smaller plan (**assumption**) |
| after them | **"Deep analysis" and the investment memo, small form first:** T8a, T8b, T15, the exam, then T8c, T8d | they take the place of the agents of Companies: one team that reads the reports serves both | about two weeks on the smaller plan (**assumption**); the exam waits for the owner's points |
| after the memo | T2b (Korea's database, when the owner has the key) and T6b (the press "Suggest better peers", which needs T8a's decision record); T16 (the round for looks); T14 (Monte Carlo, if the hosting is fast enough); then **T7, the PDF way** | the rest of the agents of Companies, where the memo leaves something to do | not dated |

This table follows the one order below, place by place.

**The sum.** In pieces of about three hours: T0 one, T1 two, T2 three (the reader; the mapping with the confirmation; five printed
reports typed by hand), T3 two, T4 two, T5 two, T6 one: 13. Beside them: the rest of the valuation six, the Saturday letter three,
branches waiting from the freeze about four: 26 in all, against about 24 that seven days carry. The PDF way (three or four) and the
agents (five) are not in that sum, and neither is the memo: T8a one, T8b two, T8c two, T8d one, together six.

**What D-769 adds:** T2a two pieces, T6a one, T2b one, T6b two: six more, three of them before 12 January (T2a, T6a). **So 29 pieces stand against about 24.** Nothing is cut for that: what does not fit
before the 10th is built later, in the places of the one order below. The first to move behind 12 January is T6a (peers from the whole world, place 3), because it is the last
place of that window: the order D-769 gives it no date and puts it into these documents, while the dates of "Other" and the banks are the owner's of 30 December. If that is not
enough, the banks' extras in T5 follow (the parts named under "Inside a place that stays"), then T6. T2a takes the first place among the sources, because its reader exists and it opens the most
companies for the least work; filings.xbrl.org moves behind it, and Lion Finance with it, unless the owner wants Lion first. T2b and T6b do not fit
before 12 January.

**The memo does not fit before 12 January.** It rests on the valuation's page (PLAN-0018 T4 to T7), and that is not finished. What can be
ready by the 12th without risk is its form (shown already) and the decision record. *Recommendation:* the memo takes the
place of the agents of Companies, for one team that reads the reports is what both need. If the owner wants the memo
sooner, T5 and T6 (the banks' valuation on the page, Compare for unlike companies) wait for it.

**My honest view:** a and b fit by the 10th, not by the 7th, and only if T6a moves behind the 12th, where it is built first. **The PDF way does not fit before the 12th together with the
Saturday letter and the agents.** One of the three has room. *Recommendation:* the Saturday letter, for it is almost built. If
the owner wants the PDF way first, the Saturday letter starts on the 16th and the agents later. **Without the PDF way, CET1 and
non-performing loans stay empty for Lion and the other banks outside the US on 12 January.**

**The smallest useful forms.** *Saturday Weekly:* the facts and tables, one letter started by hand on Saturday 9 January; the
automatic start only after he has read that one. *The memo:* the small form of the specification's §4d and §4i, about $5 of usage at list prices for the analysis
with its memo, against $7.50 (estimates). *Agents of Companies:* one text, "What changed since the last report", made on
a press for one company from the figures code gives it, with every number checked by code; no reading of filings, no other
agent. It needs its decision record (PLAN-0017 T11) and comes after the 12th.

**What is built first and what falls first** stands in one place: "One order", below.

### The lab's later parts and "Deep analysis" (the owner's orders of the evening of 31 December, D-772, D-774, D-775)

**The short answer: none of it is promised before 12 January.** The sum above already stands at 29 pieces against about 24. What is added
here is about 19 more (T9 two, T10 two, T11 three, T12 one, T13 one, T14 two, T15 seven, T16 one): **an estimate** by this week's measure of three
hours a piece. The owner's dates for "Other" and the banks are older and are promises, and his orders of the evening give the lab's later parts no
date: so the banks keep their place. If he wants the lab first, T9 and T13 are the two small ones to take, and T5 and T6 move by about two days.

**"Deep analysis" and the memo are one piece of work now.** The team of the specification's §4i stands where the morning's draft had a single analyst's session, so
T15 comes before T8c, and T8a's decision record and method files are written once for both. T8 loses its analyst's session and gains nothing.

### One order

This is the only order in this plan: the dated table above follows it. **Built from the top. Cut from the bottom:** when time is short, the lowest
place that is not yet built falls first, whole. What the lab builds before the freeze (its first views and the football field) is not in it.

| Place | What | Task | Why here |
|---|---|---|---|
| 1 | The two proofs; what a company is | T0, T1 | everything else rests on them |
| 2 | "Other" and the banks, to the banks' valuation on the page and Compare | T2a, T2, T3, T4, T5, T6 | the owner's dates of 30 December |
| 3 | Peers from the whole world | T6a | after the door of T2a and after T6. The order D-769 gives it no date, so it is the first to move behind 12 January when the window is full; it is not cut before anything below it |
| 4 | Kept valuations, "My valuations", the card | T9 | the lab's own rest; the card and the memo need it |
| 5 | "How it works", for "Calculation" | T13 | small, and it keeps the page honest |
| 6 | The cash river on the company's page | T10 | the order: "first on the company's page" |
| 7 | "Multiples", "Money flow", the methods' own workings | T11 | the river's second use; the engine's figures are there |
| 8 | The whole valuation as PDF | T12 | after the views it prints |
| 9 | "Deep analysis": method files, exam, team | T8a, T8b, T15 | the memo is written from it |
| 10 | The memo's committee and page | T8c, T8d | |
| 11 | Korea's database; the press "Suggest better peers" | T2b, T6b | wait for the owner's key and for T8a's decision record |
| 12 | The round for looks, with the owner | T16 | the order: "after the lab works, one round only" |
| 13 | Monte Carlo | T14 | the order: "only if the engine does it fast enough"; nothing rests on it |
| 14 | The PDF upload | T7 | the order of 31 December: it is cut before the memo |

**Inside a place that stays, these parts go before the place itself does,** in this order: the whole forms of the memo and of "Deep analysis" (the
small forms stay); the river's movement and "Play" (the still picture and the table stay); in T11, "Money flow"; in T5, what the price implies for banks, then the slider for a lasting advantage; in T2, the companies beyond Lion and four large ones.

**Never cut:** the comparison with printed figures; the audit checks; the equality tests of the engines; both reviews; the test of the deletion; the
check of every number and quote; the exam and its bar; the test that the river adds up at every point; the test that keeps "How it works" true;
the equality of Monte Carlo's short path with the whole recalculation; the tests that a kept row cannot be changed.

**Moving is not cutting.** A place that does not fit into its dated window is built later, in its rank; T6a is the first such. Only what the
list above names is cut, and only from the bottom.

## 2. Tasks

Each task writes its failing test first, is one pull request, is merged on green after its review. No task installs a package.
Everything that calculates or maps is built and reviewed by the strongest model, the rest by the second.

- [ ] T0 — **Two proofs, on GitHub.** (a) Two or three US banks from the SEC (one large, one regional): which names exist for
  net interest income, interest-earning assets, deposits, loans, credit losses, CET1 and non-accrual loans, in the figures
  service and in the report's own data file. (b) Do the site's present sources hold Lion's London close and the lari's rate?
  (c) Lion Finance and four other companies from filings.xbrl.org at the site's
  own pace: does the job get through? Lion's reports of 2021 to 2024 are opened too. The findings go into `docs/domain/`. If (a) finds no loans or no deposits, the banks'
  page starts with "Other" and the owner is told. (REQ-2802, REQ-2808) — verify: the two logs, the domain note
- [ ] T1 — **What a company is.** Group, both countries, sector, currency, rules, kind; the evidence beside each; confirm and
  correct; the repair of "every code with 60 is a bank"; Visa as a payment network; insurers "comes later"; the suggestions.
  A migration that only adds. (REQ-2801, REQ-2806, REQ-2807, REQ-2815; AC-2801, AC-2806, AC-2807, AC-2815) — verify: `tests/test_companies_kind.py`, the
  table of AC-2806 seen by the owner
- [ ] T2 — **The second source, filings.xbrl.org.** After T2a. The reader, the choice among several reports, the IFRS mapping file, the owner's
  confirmation of own-name lines, the checks, the page's sentence on what is missing. (REQ-2802 to REQ-2805, REQ-2814,
  REQ-2816; AC-2802 to AC-2805, AC-2814) — verify: `tests/test_companies_other.py`; the comparison with five printed reports
- [ ] T2a — **The door and the first module: foreign companies at the SEC** (20-F, 40-F), before the reader of filings.xbrl.org, which is then the second
  module. The SEC's reader is there already; new are the IFRS names, the currencies and annual figures only. After T1. The part of AC-2830 on Peers and Compare is T6a's. (REQ-2831 to REQ-2833; AC-2830 to AC-2832) —
  verify: `tests/test_companies_door.py`, `tests/test_companies_foreign.py`; Toyota, SAP, TSMC and two others against print
- [ ] T2b — **A country's official database**: Korea first, when the owner has the key. One module, no change elsewhere. (REQ-2831, REQ-2832) — verify:
  `tests/test_companies_korea.py`; Samsung against print
- [ ] T3 — **The banks' measures and page**, US and Other. (REQ-2808; AC-2808) — verify: `tests/test_companies_banks.py`; hand-worked cases;
  one US bank and Lion against print
- [ ] T4 — **The banks' engine, alone.** Residual income, dividends beside it, cost of equity with the countries' risk, fade,
  Bear, Base and Bull, warnings. Its formulas are worked a second time by somebody who has not seen the code. (REQ-2809,
  REQ-2810; AC-2809, AC-2810) — verify: `tests/test_valuation_banks.py`
- [ ] T5 — **The banks' valuation on the page**, with the working and the sliders. Waits for PLAN-0018 T4 and T5, whose page and
  service it uses. (REQ-2809, REQ-2810; AC-2809) — verify:
  `web/e2e/companies-banks.spec.ts`; the owner reads Lion and one US bank before it is called finished
- [ ] T6 — **Compare and peers.** Banks with banks; the line for unlike rules, currencies and kinds; the group filter.
  (REQ-2811; AC-2811) — verify: `web/tests/companies-compare-kinds.test.tsx`
- [ ] T6a — **Peers from the whole world**: country, exchange, currency and rules at each; "figures come later"; one currency in Compare; confirmed peers stay. After T2a and T6; the rule of REQ-2838 too, if its branch missed the freeze.
  (REQ-2811, REQ-2834, REQ-2835, REQ-2837, REQ-2838; AC-2811, AC-2830, AC-2833, AC-2835, AC-2836) — verify: `web/tests/companies-peers-world.test.tsx`, `tests/db/test_companies_peers.py`
- [ ] T6b — **The peer analyst**, by one press. Uses the closed session and the decision record of T8a, so it comes after it. Security review.
  (REQ-2836; AC-2834) — verify: `tests/test_companies_peer_analyst.py`; the owner reads the first answer
- [ ] T8 — **The investment memo**, before T7, after PLAN-0018 T4 to T7; four pull requests. (REQ-2817 to REQ-2830; AC-2816 to AC-2829)
  - T8a — the decision record on the closed sessions, for the owner's approval; the method files with their licence.
  - T8b — everything code does, without any model: the text of the reports by page or section, the facts file, the rule for the starting point, the highest confidence, the check of numbers
    and quotes, the tables that only take new rows, "Out of date, because …". A migration that only adds.
  - T8c — the committee's sessions in the small form (the analyst's place is taken by T15's team), on made-up answers first; the workflow, started by the press alone. Security review.
  - T8d — the memo's page and its print, the list of memos, "Update memo", the memo's word beside the valuation. The whole form comes here if there is time, after its own exam.

  The first real memo is the owner's press, and it cannot be pressed before the exam of T15 is passed for the same form (the specification's
  REQ-2817); its usage is measured and written beside the estimate. — verify:
  `tests/test_companies_memo.py`, `tests/db/test_companies_memo_access.py`, `web/e2e/companies-memo.spec.ts`; the owner reads the first memo
- [ ] T7 — **Way in (c), the PDF.** The decision record on the closed session that reads it first, for the owner's approval; private storage; the reading with page and quote; the checks by code; the confirmation page; the deletion.
  Security review before anything is uploaded; the first upload is the owner's. (REQ-2812 to REQ-2814; AC-2812 to AC-2814) —
  verify: `tests/test_companies_pdf.py`, `tests/db/test_companies_upload_deletion.py`
- [ ] T9 — **Kept valuations and the card.** The table with its access tests, by a migration that only adds; a row at "Generate" and at "Save my case";
  "My valuations"; the card on the company's page, which calls no service. Security review. Waits for question A. (REQ-2846, REQ-2847; AC-2843) —
  verify: `tests/db/test_companies_kept_valuations.py`, `web/tests/companies-valuation-card.test.tsx`
- [ ] T10 — **The cash river on the company's page.** The amounts and their sums in code first, with the test of every point; then the drawing, the
  table, "Play" and pause, less motion, the upright form for a phone. "Where the cash went" stays. (REQ-2849; AC-2845) — verify:
  `tests/test_companies_cash_river.py`, `web/e2e/companies-cash-river.spec.ts`; pictures, computer and phone, for the owner
- [ ] T11 — **"Multiples", "Money flow" and the methods' own workings in the lab;** three pull requests. (a) The view "Multiples" from what the
  engine gives already (`ingest/valuation_inputs/beside.py`), the company's own multiples of five years among it: they were built with the lab on
  31 December (REQ-2855), so only their table in this view is left. (b) Economic profit and "what the price implies" each with a working of
  their own. (c) "Money flow", the river's component a second time, after T10. The correctness review by a session that did not write it. (REQ-2848,
  REQ-2850, REQ-2854, REQ-2855; AC-2844, AC-2845, AC-2849, AC-2850) — verify: `tests/test_valuation_multiples_view.py`, `tests/test_valuation_beside.py`,
  `web/e2e/companies-lab-views.spec.ts`
- [ ] T12 — **The whole valuation as PDF.** The print form of the lab, as the company's page has it. After T11. (REQ-2852; AC-2847) — verify:
  `web/e2e/companies-lab-print.spec.ts`; the owner opens one PDF
- [ ] T13 — **"How it works" in the lab.** The kept file made by code from the settings, the "i" button, the test that keeps them equal; for
  "Calculation" first, and for "Deep analysis" in the same change that switches it on. (REQ-2844; AC-2841) — verify: `tests/test_valuation_how.py`,
  `web/tests/valuation-how.test.tsx`
- [ ] T14 — **Monte Carlo.** First the time for 10,000 draws on the hosting, the slowest of twenty calls, written here under "გადახრები" with its
  date. **At most 5 seconds: it is built,** the engine's part with its proofs, then the view. **Slower: it is not built,** and the same line says
  what it would need (a faster short path, or a calculation that runs beside the request). No form with fewer draws. On the laptop it was about
  1.7 seconds (the ordering session's measurement of 31 December 2026, not repeated). The correctness review by a session that did not write it. (REQ-2851; AC-2846) — verify:
  `tests/test_valuation_monte_carlo.py`; the measured time
- [ ] T15 — **"Deep analysis".** After T8a and T8b, before T8c; four pull requests.
  - T15a — the method files of the four analysts and the Senior reviewer, seven parts each, and the gate that reads them. The owner reads them
    before anything runs.
  - T15b — the exam: the list of six points with its written marks, the judge's method, where the result is stored, the switch that code sets
    from it. On made-up answers.
  - T15c — the sessions and the workflow, started by the press alone; refused and partial; the result kept. Security review.
  - T15d — the result in the lab: the column "Analysts", the page with the texts and the reviewer's findings, "Out of date, because …".

  Then the exam itself, in the small form first: the owner's press, three companies, the session's points and the owner's. One point below 8
  and nothing is switched on, and the plan says so here with the date. The usage of the first real analysis and of the exam is written here
  beside the estimates ($3 and $13). (REQ-2839 to REQ-2843; AC-2837 to AC-2840, AC-2851) — verify: `tests/test_companies_method_files.py`,
  `tests/test_companies_deep_analysis.py`, `tests/test_companies_exam.py`, `web/e2e/companies-deep-analysis.spec.ts`; the stored exam result
- [ ] T16 — **One round for looks and ease, with the owner,** after the lab works: the first screen's three answers at both sizes, then what the
  owner names. No figure changes. For a bank the lab's grey views come with T5. (REQ-2845, REQ-2853; AC-2842, AC-2848) — verify: pictures before and
  after, computer and phone; `web/e2e/companies-lab-first-screen.spec.ts`

## 2a. What needs the owner's yes, and when it is asked

| What | When |
|---|---|
| `/approve spec 0028`, `/approve adr 0121`, `/approve plan 0019`, the eight answers | 2 January, evening |
| The contact line for filings.xbrl.org as a secret, set by the owner, never in the chat | before T0 (c) |
| Lion's main country, and its own-name lines (customer loans, cost of risk) | in T1 and T2, on the page |
| The beta and the country weights, seen on Lion and one US bank | in T5 |
| The form of the memo, on the made-up one; the margin of safety (25% proposed); small form or full | with the approval of the specification |
| The key of Korea's OpenDART (later Japan's EDINET), registered by the owner and set as a secret | before T2b |
| A decision record on the memo's sessions; the new workflow file; the first press | in T8 |
| The owner's word that he has read the first Research report: until then no agent of Companies runs (intent, 28 December 2026) | before the first press |
| The intent, when it is next reopened: the committee is in version 1 now, and pages may hold a view on the price in two places | not urgent |
| A decision record on the session that reads PDFs; a private storage place; the first automatic deletion | before T7 |
| The two answers of the specification's §9a (stored values of a kept valuation; the exam's companies and its bar), and its six choices if the owner wants one otherwise | 2 January, evening |
| The new table of kept valuations (SPEC-0027 REQ-2729 asks for the owner's yes after the security review) | in T9 |
| The method files, read by the owner before a session runs; then the press for the exam, and the owner's own points | in T15 |
| The measured time of Monte Carlo on the hosting: build the view or not | in T14 |
| The round for looks | in T16 |

## 3. Gates, tests and evals

- Green before every merge: `bash .claude/hooks/py.sh tools/gates/gate.py`, and CI.
- Each hard rule gets its failing case in the same change (L-013): a bank asked for a DCF; EBITDA on a bank's page; an own-name
  line without confirmation; a year taken from the source's label; capital ratios of two banks added up; a dollar rate on lari
  profits; a quote that is not on its page; a deletion that reaches a second file; a number in a memo that is nowhere stored; a
  memo that starts by itself; a memo that is changed; an analyst's case in the place of the rule's; "Buy" from the gap alone;
  "Deep analysis" switched on without a passed exam, or after a changed method file; a reviewer that sees a text of its own; a kept row that is
  changed; a card that calls the service; a river whose point does not add up; a Monte Carlo result in the strip.
- No test calls an outside service or a model. No gate is loosened.

## 4. Orchestration

One builder and one other reviewer for each task; two builders at most at one time, 90 minutes at most each. The correctness
review of T1 to T5 and T8b by the strongest model, the security review of T2, T7, T8b and T8c always. Of the new tasks: the engine's parts of T11
and T14, the method files and the exam of T15 by the strongest model, with a correctness review by a session that did not write them (the owner's
order D-776); the security review of T9 and T15c always.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| The source breaks off or closes | stored figures; a slow job; T0 first | the page keeps what is stored; the PDF way is the substitute |
| A US bank's figures are missing at the SEC | T0 first; the report's own data file | the place is empty with its reason |
| A wrong mapping gives a right-looking figure | printed figures typed in by another; checks; own names confirmed by the owner | the line's mapping gets a new version; old rows stay |
| The rule calls a company a bank that is none | code and accounts must agree; otherwise the owner confirms | he corrects it on the page |
| Time | the order of section 1 | scope falls in that order; no check falls |
| "Deep analysis" reads well and is wrong | the exam with two judges before it is switched on, and again after each change of a method file | the switch goes off by itself; "Calculation" works without it |
| Monte Carlo is too slow on the hosting (more than 5 seconds for 10,000 draws) | measured first in T14 | the view is not built, and this plan says what it would need |
| The river draws a sum that is not the report's | the test of every point, for every stored year | "Where the cash went" stays in its place |

## 6. Done when

Every task that did not fall is ticked and the fallen ones are named below with the date; every gate is green; the owner has
opened Lion Finance and one US bank on the site and found no unexplained difference from the printed reports.

## გადახრები

(none yet)

## Change history

- 0.6 — 2026-12-31 — after the second review: T6a has one rank (place 3; it moves behind 12 January first and is not cut); T2b and T6b stand after the memo in the dated table; no memo before the passed exam.
- 0.5 — 2026-12-31 — after the review of 0.4: one order only, the dated table follows it; T11 with the methods' own workings and the own multiples; Monte Carlo's one number and one fallback; the exam in the small form first.
- 0.4 — 2026-12-31 — T9 to T16: the lab's later parts, "Deep analysis" with its exam, "How it works", the round for looks; the one order of building and cutting (D-772, D-774, D-775).
- 0.3 — 2026-12-31 — T2a, T2b, T6a, T6b: the sources as modules, peers from the whole world, the peer analyst (D-769).
- 0.2 — 2026-12-31 — T8, the investment memo, before T7 (D-765, D-766).
- 0.1 — 2026-12-31 — draft for the owner; the points of the specification's review are worked in.
