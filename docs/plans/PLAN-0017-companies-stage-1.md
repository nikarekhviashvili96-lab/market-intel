---
id: PLAN-0017
type: plan
title: Companies, stage 1 — build plan for SPEC-0026 (the sources proved first; tables, reader and checks; measures; the company's page; playbooks; peers; Compare; the agents' half last)
status: approved
created: 2026-12-28
updated: 2026-12-29
spec: "[[SPEC-0026-companies-stage-1]]"
adrs:
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
---

# PLAN-0017: Companies, stage 1

**No code before `/approve intent`, `/approve adr 0119`, `/approve spec 0026` and `/approve plan 0017`** — the owner,
2026-12-28: "Do not build before my approvals." This plan is written on the owner's order of that day while its
specification is still a draft; it cannot be approved before the specification is. Until then it is a document only.

## 1. Approach

As [[ADR-0119-company-figures-one-store-for-three-ways-in]]: one set of tables for every way in; the Python job reads,
checks, calculates and stores; the pages show stored rows and calculate nothing.

The order is chosen so that the riskiest unknowns are met first and cheaply. First the sources are **proved on real
companies** (T0) — several things the specification needs were not verified ([[companies-sources]] §1: segments, the
industry code, each figure's filing and date, the names of the lease, interest and share-pay lines). Then the code
that judges — the definitions and the audit checks — on recorded filings, against the figures printed in three annual
reports (T1, T2);
only then the tables (T3), the reader and the job (T4), and the pages (T5 to T9). The **first half** (T0 to T10) uses
no AI model. The **second half** (T11 to T15) — the agents' sentences and the measures taken from a filing's text —
does not start before the owner has read the first Research report and given the methods their final form
([[intent]] §7, question 1).

Companies adds its own files (`ingest/companies/`, `web/app/companies/`, its own tests, its own migration, its own
workflow file). It edits nothing of the newsletter, the Digest, Research, the daily job's sources or
`/company/<symbol>`. No file is deleted by this plan.

**The freeze.** The owner's rule of 2026-12-28: "The freeze starts 1 January 12:00 UTC." Nothing of this plan is
merged between then and the owner's word after the newsletter of 3 January; a migration and a workflow file least of
all.

**The owner's order of 2026-12-29:** "After my approvals start the first half (T0 to T9) at once, in the plan's order.
My yes, given now for after the approvals: the migration of T3, which only adds, and the new workflow file of T4, both
after their security review and on green. The five playbooks: build with them as drafts marked "draft", I read them on
the site. The second half, the agents, waits for my word on Research."

**The questions** are answered (2026-12-29): one list, in [[intent]] §7, "Companies — open questions"; cited here as
Q-numbers and not repeated.

## 2. Tasks

Every task writes its failing test first and is one commit or a few small ones on its own branch. Pull requests, in
order: **A** = T0 (the record only); **B** = T1, T2; **C** = T3 (the migration, alone); **D** = T4; **E** = T5;
**F** = T6; **G** = T7; **H** = T8; **I** = T9; then the pilot T10. Second half, each its own pull request: T11
(a decision record), T12, T13, T14, T15. Each pull request is merged only on green, and those marked "the owner's
yes" only after it.

### First half — code only, no AI model

- [ ] T0 — **Prove the sources on three real companies: Microsoft, Walmart, Boeing** (the owner, 2026-12-29).
  **First, what needs no request to the SEC:** the licence file of Anthropic's financial skills, the US statutory tax
  rate on an official page, and the reader's code with its tests on a stand-in. **Then the contact line** (Q11), a
  repository secret the owner sets from his own window, the clicks given to him one at a time; nothing is asked of the
  SEC before that. Only a GitHub job can read a repository secret, so the proof runs as a job: T4's workflow file
  `companies.yml` **comes here already, with one mode only, "prove"** — started by hand, no database, no model, one
  secret, well under the SEC's limit, after `critic-security` and on green; T4 adds the other mode to the same file.
  The job keeps the answers as a file to download and never prints or stores the contact line; they become recorded
  test files and answers in
  [[companies-sources]], with the quoted evidence: do a company's figures carry segments; does its record carry an
  industry code; does each figure carry its filing, form, period and filing date; which names carry operating lease
  liabilities, operating lease cost, the discount rate of operating leases, interest expense, share-based pay,
  non-controlling interests and preferred shares; the full sentences of the SEC's pages that
  were returned only in part; the licence file of Anthropic's financial skills. For each thing that is not there, the
  task ends with a question to the owner and the options (another SEC source, or the reason shown in the cell), and
  the block that needs it waits for the answer (REQ-2602, REQ-2603, REQ-2606, REQ-2607, REQ-2611; the risks of spec
  §8) — verify: every "not verified" line of [[companies-sources]] §1 to §3 and §6 is replaced by a dated, quoted
  answer; the owner reads the half-page result
- [ ] T1 — **The registries and the calculations**, `ingest/companies/` — the registry of lines and the registry of
  measures as versioned files (one definition each, the kinds of company it fits), the mapping file from the SEC's
  names to our lines, and the calculation code: five fiscal years, the last twelve months, growth, margins, cash flow
  against profit, return on operating assets, net debt, cover, the lease-adjusted figures, the named one-off items,
  "Where the cash went", the measures of Peers and of each Compare angle (spec §4a), restated and amended values, the
  fixed reasons for an empty result. The definitions are those of Q2 to Q8 and Q31 as answered on 2026-12-29: the
  return on operating assets plain and adjusted for leases, never mixed; the statutory tax rate in an unusual year,
  with its note; enterprise value with non-controlling interests and preferred shares. **The control numbers (Q27)**
  are the figures printed in the annual reports of the three companies, typed from the reports' own pages with their
  links, by someone other than the builder of the calculations; the list goes to the owner to check, and the work goes
  on meanwhile (REQ-2603, REQ-2606 to REQ-2608, REQ-2615, REQ-2616,
  REQ-2623, REQ-2624; AC-2604, AC-2607 to AC-2609, AC-2615, AC-2618, AC-2623; M-2601) — verify:
  `tests/test_companies_measures.py` (each formula on fixed inputs with a result worked by hand),
  `tests/test_companies_registry.py`, on the recorded files of T0; the list "our figure — the printed figure — the
  link — match" shown to the owner
- [ ] T2 — **The audit checks**, `ingest/companies/audit.py`: the balance sheet balances; the cash flow ties, inside
  the statement and to the two balance sheets' cash; every subtotal equals its parts; the tolerance; "not checked,
  because …" when a part is missing, never counted as passed; the made-up failing sets; "audit check failed" carried
  to the measures (REQ-2604; AC-2605) — verify: `tests/test_companies_audit.py`; the printed result for the three
  real companies shown to the owner (the first thing of Companies he can see)
- [ ] T3 — **The migration** — the `companies` schema and its tables as the decision record says, row-level security,
  the grants (the ingest role writes; the owner reads; the site's role writes only the owner's choices; no role
  deletes; the AI role nothing). **The owner's yes is given (2026-12-29), for a migration that only adds, after its
  security review and on green; merging applies it to the live database for good.** A dashboard step for the owner if the schema must be exposed to the site's data service, as
  [[ADR-0101-data-and-access-model]] describes for its schemas — he is given the exact clicks, never asked for a
  password, a key or SQL (REQ-2601, REQ-2620, REQ-2623; AC-2601, AC-2622) — verify:
  `tests/db/test_companies_access.py` (a viewer and no-role read 0 rows and write nothing; no role can delete or
  update a figure, document, measure or check; the three shapes of document load into the same tables and the same
  checks run); `critic-security`
- [ ] T4 — **The SEC reader and the job** — `ingest/companies/sec.py` (the declared contact line from the secret,
  no start when it is empty, at most 2 requests a second, only the companies on the site, a refusal or silence ends
  the run softly and stops no other job) and `ingest/companies/job.py` (add a company, read, map, check, calculate,
  store; twice gives no duplicate; at most 10 companies a day; an unknown ticker and a company already there are
  answered in a plain sentence; a financial company or other accounting rules are marked and not calculated). Its
  own workflow file `companies.yml`, started by hand, gets its second mode (T0 brought the file) — **the owner's yes
  is given (2026-12-29), after its security review and on green**; no secret beyond the contact line and the ingest
  database address the daily job already has; no install (REQ-2602, REQ-2622,
  REQ-2625; AC-2602, AC-2603, AC-2625) — verify: `tests/test_companies_sec.py`, `tests/test_companies_job.py` with a
  stand-in for the SEC, `tests/test_companies_workflow.py`; one run by hand for the three companies of T0, the
  stored rows counted; `critic-security`
- [ ] T5 — **The company's page and the list**, `web/app/companies/`, not in the menu: the list of companies at
  `/companies`; the summary put together by code with its check (no price, no multiple, none of the forbidden
  words), Business, Quality and debt without the industry measures, "Where the cash went" with its table, the failed
  or not-run check named, "restated", every figure's source and date, "More detail", the stage-2 line, the bank's
  page, "not found" for a viewer; 375 and 1440 px, both looks, 44 px (REQ-2601, REQ-2603 to REQ-2608, REQ-2617,
  REQ-2621, REQ-2622, REQ-2625; AC-2601, AC-2604 to AC-2609, AC-2616, AC-2617, AC-2619, AC-2624, AC-2625; M-2603)
  — verify: `web/e2e/companies.spec.ts`, `web/e2e/outside-calls.spec.ts`, the site's layout tests; **the owner opens
  the page of one of the three companies** on the preview address, on his phone
- [ ] T6 — **The playbooks** — five files in `ingest/companies/playbooks/` (software; retail; semiconductors and
  hardware; industrials and aerospace; consumer staples), each measure with its formula, source of the figure,
  levels with their source, "when it misleads", "what to look at next" and its kind; the loader that refuses an
  incomplete file; the proposal of the industry with its reason, the second playbook, the owner's change; the three
  to five calculated industry measures in Quality and debt with the sentence code puts together from the company's
  own figures. **The files are built in as drafts: everything taken from one is marked "draft" on the page, the owner
  reads them there, and his word takes the mark away; his changes make a new version.** No level is written
  from memory: each names its source or is left out (Q19, Q20) (REQ-2609 first half, REQ-2610, REQ-2611; AC-2610 to
  AC-2612) — verify: `tests/test_companies_playbooks.py`, `web/e2e/companies.spec.ts` ("industry measures", "change
  the industry", "draft"); the owner's word on each of the five files, which no later task waits for
- [ ] T7 — **Peers** — the code's proposal (the same playbook, nearest in revenue), the owner's confirmation and
  replacement stored by the site, the table of four to six companies and the six measures of spec §4a, "N more
  needed", "Compare with peers" (REQ-2613 first half; AC-2613) — verify: `web/e2e/companies.spec.ts` ("peers"),
  `tests/db/test_companies_access.py` (the site's role writes only the owner's choices)
- [ ] T8 — **Compare**, `web/app/companies/compare/`: two to four companies, the seven angles with the measures of
  spec §4a, one table and one chart each, the best figure marked by more than colour, one colour per company
  everywhere, the choice, the angle and the period in the address, the warnings on year ends and on different
  fiscal years, the reasons in empty cells, "does not fit this kind of company", price over time from 100 and market
  multiples from the stored closes, "Industry" only on a shared playbook. If a chart needs a package the site does
  not have: **an install is the owner's yes** — none is planned (REQ-2614, REQ-2615, REQ-2621; AC-2614 to AC-2617,
  AC-2624) — verify: `web/e2e/companies-compare.spec.ts` (the address round trip included), the layout tests; the
  owner opens a comparison, copies the address and opens it again
- [ ] T9 — **"Add a company" on the site** for the owner, on the list page: the ticker box, the start of
  `companies.yml` with the site's existing start token, the day's limit, a plain sentence while the job runs, when
  it failed, for an unknown ticker and for a company already there (REQ-2602, REQ-2625; AC-2602, AC-2625) — verify:
  `web/e2e/companies.spec.ts` ("add"), `tests/test_companies_workflow.py`; the owner adds one company himself
- [ ] T10 — **The pilot.** The first ten companies: Microsoft, Walmart, Boeing, Apple, Alphabet, Amazon, Meta, Nvidia,
  Tesla (the owner, 2026-12-29) and a tenth he names (Q30). Each failed audit check is
  looked at and explained to him: a fault of our mapping is fixed with a test; a fault in the filing stays shown. His
  corrections to the page are a step of the work. Then he decides: the menu entry (Q24) and what happens to the
  figures of `/company/<symbol>` (Q28) (M-2602) — verify: the list of the ten with their check results, written
  under Deviations; the owner's word

### Second half — the agents (waits for the owner)

**Starts only when:** the owner has read the first Research report; he has given the methods their final form (Q1);
and the decision record of T11 is accepted.

- [ ] T11 — **A decision record to write before anything of this half** (named in
  [[ADR-0119-company-figures-one-store-for-three-ways-in]] §5): where the sessions run and behind which code — the
  proposal is the arrangement Research uses ([[ADR-0116-research-reads-the-web-behind-code]]) with no web search at
  all, since the filing's text is fetched by our own reader from the SEC only — its caps (turns, characters, time,
  runs a day), which secrets it needs (a new secret is a question to the owner), and what one run uses of the
  owner's plan — verify: the record with status `proposed`; `critic-security`; the owner's `/approve adr`
- [ ] T12 — **The three methods** — financial analyst, peer analyst, skeptic — as versioned files, each written from
  the Anthropic skills that fit (after T0 has read their licence, with the notice it asks) and from the owner's
  rules; the code that puts a method into a session's instructions and refuses to start without it; a method gives
  no tool. **The owner is shown the three in short plain words; they stay drafts, and nothing runs, until his final
  word** (REQ-2618; AC-2620) — verify: `tests/test_companies_methods.py`; the owner's word
- [ ] T13 — **The guard and the filing text** — fetching a filing's text from the SEC by our reader; the facts file
  code prepares; the guard (a number not among the facts; a quote not word for word in the text; a stated measure
  whose value does not stand in its own quote; a stated measure or a further one-off item without a quote; the
  forbidden words of the summary; markup; a planted instruction); the skeptic's remove-or-mark list applied by code
  (REQ-2607 second half, REQ-2609 second half, REQ-2612, REQ-2617 second half, REQ-2618, REQ-2619; AC-2621,
  AC-2626; M-2604) — verify: `tests/test_companies_guard.py` on recorded and planted cases, with stand-ins and no
  model; `critic-security`
- [ ] T14 — **The workflow and Generate** — as T11 decides: a new workflow file or a new job (**the owner's yes**),
  the limits, one run at a time, the last good text kept (REQ-2618) — verify: `tests/test_companies_workflow.py`;
  the first run by the owner, its use of his plan read and written under Deviations
- [ ] T15 — **The pages show the agents' text** — the analyst's summary and sentences, measures "stated by the
  company" with quote and link, "not published by the company", the peer analyst's reasons, the analyst's own
  proposals under "More detail" and nowhere else, the skeptic's marks, each method's name and version (REQ-2609,
  REQ-2612, REQ-2613, REQ-2618; AC-2610, AC-2620, AC-2621, AC-2626) — verify: `web/e2e/companies.spec.ts` ("stated
  by the company", "refused text not shown", "analyst's proposal", "method versions"); the owner opens five quotes
  by hand

## 2a. What needs the owner's yes, and when it is asked

| What | Task | Why it is his |
|---|---|---|
| The four approvals, in order: `/approve intent`, `/approve adr 0119`, `/approve spec 0026`, `/approve plan 0017` | before T0 | nothing is built before them |
| The contact line declared to the SEC, set by him as a repository secret, never through the agent (Q11) | T0, asked when everything that needs no request to the SEC is done | the SEC asks for it; the repository is public |
| The definitions (Q2 to Q8) | **given, 2026-12-29** | his method |
| A look at our figures beside the printed ones (Q27) | T1; nothing waits for it | he checks them |
| The migration to the live database | T3 — **given, 2026-12-29**, after its security review and on green | permanent; protected |
| The new workflow file `companies.yml` | T0 (the mode "prove") and T4 — **given, 2026-12-29** for the file of T4, after its security review and on green; that it comes already in T0 is part of this plan's approval | protected |
| Any install | none planned (T8 if a chart needs one) | protected |
| Each of the five playbook files | T6; built in as "draft", nothing waits for it | his word is the source of a level marked "the owner's judgement" |
| The menu entry and the old company page | T10 | not ordered yet |
| The methods' final form; the decision record of T11; a second workflow file or job; any new secret | T11 to T14 | his open point |

Never asked of him: a password, a key, SQL, or his own valuation files.

## 3. Gates, tests and evals

- Must be green before every merge: `bash .claude/hooks/py.sh tools/gates/gate.py`, and CI.
- New test files, all on recorded answers and stand-ins, none calling the SEC or a model in CI:
  `tests/test_companies_measures.py`, `tests/test_companies_registry.py`, `tests/test_companies_audit.py`,
  `tests/test_companies_sec.py`, `tests/test_companies_job.py`, `tests/test_companies_workflow.py`,
  `tests/test_companies_playbooks.py`, `tests/db/test_companies_access.py`, `web/e2e/companies.spec.ts`,
  `web/e2e/companies-compare.spec.ts`; second half: `tests/test_companies_methods.py`,
  `tests/test_companies_guard.py`.
- Each new hard rule gets its failing case in the same change (L-013): a made-up set that does not balance; a check
  that cannot run counted as passed; a measure with two definitions; a shown figure without a source; a blank cell;
  a fifth company in Compare; two different fiscal years in one row without the warning; a request above the rate;
  an empty contact line; a delete by any role; a summary with a price word; (second half) a number outside the
  facts, an altered quote, a stated value that is not in its quote, a planted instruction.
- No gate is switched off or loosened. If the unit or database gate needs these files registered in a protected
  file, that is asked once, in T1.
- These prove the code only. Whether the SEC's data are what we think is proved by T0 and the pilot; whether a model
  behaves is proved only by the second half's first run.

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]]) only if enabled; otherwise one reviewer pass per pull request,
with `critic-security` on T0's job, T3, T4, T11, T13 and T14 and `critic-correctness` on T1 and T2.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| The SEC's company figures carry no segments, or no filing date per figure | T0, before anything is built on it | Stop at T0 with a question to the owner; nothing merged but a record |
| A definition is built that the owner does not accept | Q2 to Q8 answered on 2026-12-29; one registry row each, versioned | Change the row; the job recalculates; old results stay with the old version |
| The migration | Additive: a new schema, nothing existing is touched; tested on the test database first | It is permanent; the pages can be reverted and the tables left empty; a later additive migration corrects a shape |
| The SEC blocks the reader | 2 requests a second, the declared line, only companies on the site, 10 a day | Disable `companies.yml` in GitHub; stored figures stay |
| A wrong mapping gives a wrong figure with a right-looking source | Audit checks; control numbers; the pilot's ten companies | Fix the mapping file with a test; recalculate |
| A page fault | Tests; owner only; not in the menu | `git revert` of that pull request; the tables stay |
| The second half meets the plan's limits or a steered session | T11's caps; the guard; Generate only | Disable its workflow; the pages fall back to the code's summary |
| Work collides with the freeze or with other open pull requests | Own files only; nothing merged in the freeze | Wait; nothing to undo |

## 6. Done when

**First half:** T0 to T10 are ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has opened a
company's page and a comparison on his phone, our figures match the printed ones and he has checked them, and he has
said what the menu shows.
**Second half:** T11 to T15 are ticked the same way, and the owner has opened five quotes by hand.

## Change history

- 2026-12-28 — first version, with SPEC-0026 and intent 0.9, on the owner's order of that day. A draft on a draft
  specification: it is approved last.
- 2026-12-29 — the owner's answers and his order written in: the three companies of T0 and the first ten; the contact
  line as a repository secret, and so T0's proof as a job with the workflow file brought forward; the control numbers
  from printed annual reports; the yes to T3 and T4; the playbooks as drafts; T0 to T9 at once after the approvals.

## გადახრები

Built on 2026-12-29 on invented figures only: T1 and T2 without the control numbers and without the three real
companies, which wait for T0's run. Each line below is a choice where the specification left something open; the owner's
word changes any of them (a new version of the row).

- 2026-12-29 — T1, a choice of the builder: **a line the filing does not have empties the measure**, with the reason "not
  reported by the company"; only non-controlling interests and preferred shares may be absent (the owner: "where the
  filing has them"), and the cell's note says so. A company with no short-term investments therefore has no net debt, no
  return on operating assets and no enterprise value until the owner decides otherwise.
- 2026-12-29 — T1, a choice of the builder: **an eighth reason for an empty cell**, "no meaningful value, because it would
  divide by zero or by a loss". None of the seven of REQ-2615 is true of growth after a year of loss, of net debt over a
  negative EBITDA or of a price over a loss. It is a proposal; the specification is not changed.
- 2026-12-29 — T1, a choice of the builder: **liabilities that carry no interest** are total liabilities less borrowings
  (finance leases among them), and for the lease-adjusted figure less operating lease liabilities too. Pension and other
  long-term obligations are so deducted from net operating assets as carrying no interest.
- 2026-12-29 — T1, a choice of the builder: **"distorted by a one-off"** is tested item by item: the year's rate against the
  rate without the item, the item taken out together with tax at the statutory rate, so that one taxed as usual moves
  nothing. Tax items the filing separates are a change of law or rate, a changed valuation allowance and settlements. A
  year with an income before tax of exactly zero uses the statutory rate too.
- 2026-12-29 — T1, a choice of the builder: **growth over five years** is compounded over the four steps between the five
  years shown.
- 2026-12-29 — T1, a choice of the builder: **cash flow against profit** is operating cash flow divided by net income;
  **price to earnings** and **free cash flow yield** use the market value of all shares; "the shares outstanding at the
  stored close" are the last count reported up to that day. A share split between that count and the close is not seen.
- 2026-12-29 — T1, a choice of the builder: **"Investment"** in "Where the cash went" is the statement's own investing total,
  purchases of companies and of securities included; debt raised and debt repaid stand apart.
- 2026-12-29 — T1, a choice of the builder: **"best"** is the lowest for enterprise value to EBITDA and to revenue, price to
  earnings, net debt to EBITDA and the share of share-based pay, and the highest elsewhere.
- 2026-12-29 — T1, a choice of the builder: **a fiscal year is named after the calendar year it ends in** (one of 52 or 53
  weeks that ends in the first days of January belongs to the year before); no measure fits a financial company yet;
  another value under another name of the source counts as the last reported one but is not called "restated".
- 2026-12-29 — T1 and T2, a choice of the builder: **a value that rests on a failed check** stays on the company's page with
  its mark (REQ-2604) and is an empty cell in Compare with that reason (REQ-2615).
- 2026-12-29 — T2, a choice of the builder: **the subtotals checked** are those whose parts are complete by their meaning:
  gross profit, net income with non-controlling interests, total assets, total liabilities, total equity. Which single
  lines make up the current assets differs by company, so that sum is not checked. The unit of the tolerance is read from
  the amounts of the check (millions, tenths of a million, thousands or one). Liabilities we worked out from the printed
  total are not used to prove the balance; the assets are then compared with that total.
- 2026-12-29 — T1: every name of the SEC's data in `ingest/companies/us_gaap.json` was written from memory and is marked
  "unproven" there; T0's run corrects it.

After the correctness review of 2026-12-29 (its points C1 to C10); where a line below differs from one above, it replaces it:

- 2026-12-29 — T1, a choice of the builder (C1): **preferred shares** are taken at their liquidation preference; where a
  filing gives only the balance-sheet amount, that is used and the note says so. In general a figure that needs such a
  note never replaces one that does not, even from a newer filing.
- 2026-12-29 — T1, a choice of the builder (C2, C6): **impairment of other assets** is the total less goodwill when the
  filing gives both, or the lines without goodwill; a total alone gives an empty cell that says why. The combined line
  "restructuring and asset impairment" is not read at all, so such an item is not seen until the names are proven. **Gains on
  assets** and **on the sale of a business** are two items; whether a company's gain on assets already holds the gain on
  a business is for T0's run to show.
- 2026-12-29 — T1, a choice of the builder (C3): over the last twelve months **a one-off item** is taken from the reports that
  name it, and the note names the others. When the full year does not name it, the first part of that year is not taken off:
  the difference would be an item that never was.
- 2026-12-29 — T1, a choice of the builder (C4): **a share count** older than the period's balance sheet is refused ("not
  reported by the company", with both dates); so is a stored close older than it ("no stored price"). The note gives the
  count's date.
- 2026-12-29 — T2, a choice of the builder (C5): **a failed check** marks every report's figure with the same value, and
  ends only when a later report runs the same check for the same period and passes.
- 2026-12-29 — T1, a choice of the builder (C7, C9): **a period is the company's own** when more than half of revenue, net income
  and operating cash flow (of those it reports) share it. When the newest report does not begin where the last stored year
  ends, there are no last twelve months ("not enough history").
- 2026-12-29 — T1, a choice of the builder (C8): **finance leases and debt.** Where the name of the debt line says it holds the
  leases, nothing is added. Where it does not say so, the lease figure is added and the note says that it may be counted
  twice. T0's run must show, for each company, under which names its debt lines stand and whether the printed total
  equals them with or without the lease figure.
- 2026-12-29 — T1, prepared for the owner's question 1 (C8): the switch `absent_parts_count_as_none` in `us_gaap.json`, **off**.
  On, it counts as none, with a note: short-term investments, short-term debt and finance leases that a filing does not
  name. Debt due within a year and interest on finance leases are not covered by it.
- 2026-12-29 — T1, a choice of the builder: **interest expense** is the printed total, or interest on debt plus interest on
  finance leases; one of the two alone gives an empty cell that names the other. An **average with a negative opening or
  closing value** is not divided by, even when the average itself is positive.
- 2026-12-29 — T1, a choice of the builder (C10): **"Where the cash went"** has three more rows than REQ-2608 names: short-term
  borrowing net, "Everything else, net" and the change in cash, so that it adds up. A row the filing does not name stays
  empty, its amount is in "Everything else", and the note there says so.

After the second look of the review on 2026-12-29 (its points N1 to N4); these replace the lines above where they differ:

- 2026-12-29 — T1 (N4, N3), replaces the sentence of C1 "in general a figure that needs such a note never replaces one that
  does not" and the one that another name of the source is "not called restated": **the newest filing wins** (the owner's
  question 9) and a changed value is marked "restated", under whatever name it stands. Only a stand-in never replaces the
  figure itself: preferred shares at their balance-sheet amount, and a figure in which a part was counted as none (only
  with the owner's switch on).
- 2026-12-29 — T1, a choice of the builder (N1): where a filing gives impairments **only as one total**, the tax rule weighs the
  whole total and the note says so; where not even that can be done over the twelve months, the note says it was not weighed.
- 2026-12-29 — T1 (N2): over the last twelve months an item that one report gives **only inside a total** leaves the cell empty,
  with the missing part named; "not named" is said only where the report has nothing of it.

T3, the tables (`supabase/migrations/20261229170000_spec0026_companies.sql`), choices of the builder of 2026-12-29 where the
decision record left something open: the narrower right, the simpler table. The database tests had not run when this was
written: no database runs on the laptop, and GitHub's check runs them only on a pull request.

- 2026-12-29 — T3: **nobody changes or deletes any row**, the owner's choices and the owner of the tables included; what
  changed is a new row, and six views show the newest. A company's name, ticker, year end and kind therefore stand in a table
  of their own (`company_details`), beside the numbers its sources know it by (`companies`).
- 2026-12-29 — T3: **when our mapping of names is corrected**, the job stores all figures of a document again under the next
  mapping version; the older ones stay and are no longer shown.
- 2026-12-29 — T3: **a value must name the figures it rests on**, or the database refuses it when the job's transaction ends; an
  empty cell must carry a reason of the fixed list, the proposed eighth among them. The page number is required for an uploaded
  PDF, a quote for what a company states in a filing's text.
- 2026-12-29 — T3: **the owner's confirmation of a PDF and the deletion of its file** are rows of their own (`document_events`), for
  one extraction of the document, not figure by figure. No role may write them yet: stage 1 builds no upload, and that later
  step needs a small migration that gives the right.
- 2026-12-29 — T3: **adding a company** is a row the owner writes (`additions`), and how each run ended is a row the job writes
  (`readings`), so that the list can say "waiting", "unknown ticker" or why a run failed. The decision record names neither
  table. The limit of ten a day is the job's to hold (T4), not the database's.
- 2026-12-29 — T3: **not stored**: the playbook files (a company's row names the file only) and the summary and sentences that
  code puts together. Tables for the agents' texts wait for the decision of T11.
- 2026-12-29 — T3, for T4: the rows of one peer set are added by one statement; a measure's fingerprint covers all it rests on,
  so that the same result is stored once. A company with none of the three numbers is not protected from being added twice.
- 2026-12-29 — T3, **a step for the owner in Supabase, needed before T5's page can read, and only after the migration is merged
  and applied**: open the project → Project Settings → Data API → Exposed schemas → add `companies`, leave the others as they are →
  Save. (The path is the one used for `portfolio` in November; today's names of the buttons were not checked.) T5 adds the same
  word to `supabase/config.toml`, for the test database.
- 2026-12-29 — T3, after the security review (S1): **the job can neither date nor number a row** (three times excepted: the start and
  end of its run, the day a file was uploaded), so no proposal can take the time of the owner's choice; and the view of the
  peers shows only rows of the one who made the newest set. The owner's choice wins over every proposal, a later one too.
- 2026-12-29 — T3, after the security review (S2), **a duty of the later migration that opens `document_events`**: from then on the
  database must refuse a new figure for a document and mapping version the owner has already confirmed.
- 2026-12-29 — T3, after the security review (U1): Supabase's `service_role` is named in the revokes. The older schemas do not name
  it; nothing in this plan uses it ([[ADR-0101-data-and-access-model]]: neither the job nor the site), so the narrower text was taken.

T4, the job (`ingest/companies/job.py`, its SQL in `store.py`) and the mode "read", choices of the builder of 2026-12-29. Built on an
invented SEC; the database tests had not run when this was written, and no real company has been read:

- 2026-12-29 — T4: **the last seven years of reports** are read, by their filing date: five years and those their growth needs. A
  stored row can never be deleted, so the older ones are not stored without a use; they can be read later.
- 2026-12-29 — T4: **a report is read once per version of our mapping.** When the SEC later gives other figures for a stored report,
  the first ones stay and the company's line in the list says for how many reports this is so.
- 2026-12-29 — T4: **ten a day** counts the companies added since midnight in Tbilisi; a new reading of one that is there does not
  count. The eleventh waits, is told so once a day, and is read by a run of a later day. One that failed is tried again by the next run.
- 2026-12-29 — T4: **which company is financial** is told by its industry code: 60 bank, 63 insurer, 61, 62, 64 and 67 other (not
  6794, patent owners); real estate operators (65) are ordinary. The codes are from memory until T0's run. A company without a
  code is refused with a sentence, so that no bank is ever calculated as an ordinary company.
- 2026-12-29 — T4: **a financial company, or one under other accounting rules, is added with its name and no filing**, so the list has
  no "latest filing" date for it (REQ-2625). The newest report decides the rules; a 20-F or 40-F is "not covered yet" even in US rules.
- 2026-12-29 — T4: **the stored close** is the newest quoted close of `markets.price_basis`, in US dollars only: it holds finished days
  and prices only. A ticker without such rows gets "no stored price", also where the site has only an adjusted close.
- 2026-12-29 — T4: **the last twelve months are always stored**, with a note where they equal the fiscal year; otherwise an old quarter
  would stay the newest after the year's report. A result is stored again only when it differs from the newest one.
- 2026-12-29 — T4: **the fingerprint of a filing** is that of the SEC's whole answer it was first read from (all reports of a company come
  in one answer), so the reports of one reading share it.
- 2026-12-29 — T4: **a refusal of the SEC, and bad data of one company, leave the run green** and stand in the list; a fault of our code or
  of the database turns it red. A line or measure changed without a new version stops the run before the SEC is asked.
- 2026-12-29 — T4: **the site's cache is not told** after a run: its fixed list of tags has none for Companies, and the call needs a third
  secret. T5 reads these rows without the cache, as Research does, or adds a tag and this step. The industry proposal is T6's,
  the peers' T7's; the job writes neither.
- 2026-12-29 — T4, after the security review (S1): **a company with more than seven years can hold is refused whole**, before anything is
  stored: over 100 reports, 30,000 figures (parts named as missing count too), 5,000 checks, or a value with more than 15 digits
  before the point or 12 after it. Reckoned, not measured: about 29 reports in seven years, some 40 with amendments; about 200 figures
  a report at most, 6,000 to 8,000 in all; about 1,000 checks; a sum in dollars has at most 13 digits. T0's run shows whether this holds.
- 2026-12-29 — T4, after the security review (S2): **both answers of the SEC must name the company asked for**; one that names another
  company, or none, is refused. The field's name (`cik`) is from memory until T0's run.
- 2026-12-29 — T4, after the security review (S3): **a report dated later than tomorrow (UTC) is left out**, and the company's line in the
  list says how many were. One that is only a day ahead is read, since the day begins earlier in Tbilisi.
- 2026-12-29 — T4, after the security review (S5): **a filing's number is taken only in the SEC's own form** (10, 2 and 6 digits); a
  figure with another one is not read.
- 2026-12-29 — T4, after the security review (S6): **the sentence about contradicting figures names the line only when the SEC's word has
  the form of a name**. Lines our mapping does not use are no longer looked at, so a contradiction in one of them refuses no company.

**The owner's decisions of 2026-12-29** (his answers of that evening; they replace the lines above where they differ, and end the "proposal" and "choice
of the builder" of the points they name):

- 2026-12-29 — T1, **the owner's decision on question 1: a line missing in a filing** (short-term investments, short-term debt, finance leases)
  **counts as none only when the balance sheet still adds up without it**, with a note in the cell; otherwise the cell stays empty with its
  reason. It replaces the switch `absent_parts_count_as_none`, which is gone. Built so: the printed subtotal must equal the lines we know, to the
  dollar. Short-term investments are tested by current assets, short-term debt by current liabilities, finance leases by current and by all
  liabilities. An "other" line in the sum is accepted for the first two. For finance leases it proves nothing (Microsoft's lie there), so
  beside an "other" or an "accrued" line the cell stays empty.
- 2026-12-29 — T1, **the owner's decision on the other points of T1, as built:** the eighth reason for an empty cell; pensions count as liabilities without
  interest; growth over five years is four steps; "Investment" holds the purchases of companies and of securities; "Where the cash went" keeps its
  three added rows.
- 2026-12-29 — T1, **the owner's decision: the lowest multiple is the best, but a negative multiple is never "best".** It holds for every measure in "times",
  net debt to EBITDA too: a company with more cash than debt has a negative one there and is not marked.

T1 on the SEC's real answers (run 52543776715), 2026-12-29; the results stand in [[companies-first-comparison]]:

- 2026-12-29 — T1: **the names are proven or marked** one by one in `ingest/companies/us_gaap.json` (version 4), and the file does not load when one is neither.
- 2026-12-29 — T1, a choice of the builder: **interest expense** may also be the net interest before the interest income, both from the income statement;
  that way comes before interest on debt plus interest from the lease note.
- 2026-12-29 — T1, a choice of the builder: **depreciation and amortisation** are added from their two parts where no total is filed, with a note; such a sum never
  replaces a filed total.
- 2026-12-29 — T1, a choice of the builder: **preferred shares of which only the dividends are filed** are a missing amount, not none: enterprise value and
  its multiples are empty with that reason (version 3 of them). A line filed only in part is never taken as "no line".
- 2026-12-29 — T1: **shares outstanding** come from the cover page only; **finance leases** are added without the old doubt where the debt line's name leaves them out
  by the SEC's own definition (replaces the note of C8).
- 2026-12-29 — T2, open: the check of the cash flow statement's cash **fails where cash stands in a business held for sale** (four reports of the three companies);
  the figures are right, and the check was not changed.

After the figures review of 2026-12-29 (its points C1 to C6); where a line below differs from one above, it replaces it. The results stand in
[[companies-first-comparison]]:

- 2026-12-29 — T2 (C1), replaces the line "T2, open" above: **the check of the cash flow statement's cash passes where opening cash plus the change misses
  the closing cash by exactly the cash of a business held for sale**, a line the same document files at the opening or the closing day (new line
  `cash_held_for_sale`; rules version 2). The check says so when it passes this way. Without the line nothing changes; any other difference fails as before.
- 2026-12-29 — T2 (C2), a choice of the builder: **a second name for the cash of the cash flow statement**, the one "including disposal group and
  discontinued operations", is read; because the name says what it counts, the balance sheet's cash is then compared with restricted cash and the cash held
  for sale both added, and a document that lacks one of them is "not checked". Walmart's three failures of 2021 become "not checked". The sentence of the
  comparison that placed 1,848 in those three reports was wrong and is corrected there.
- 2026-12-29 — T1 (C5), a choice of the builder: **the cover's count of shares is taken only within a quarter of the weighted average shares of the same
  report** (new line `weighted_shares`); otherwise there is no count, with its reason, and a newer count that was refused is never replaced by an older one.
  Market value, enterprise value, its two multiples, price to earnings and free cash flow yield have a new version. The limit, a quarter, was read from
  the 84 reports of the three companies (0.98 to 1.16) and is a choice; a class holding more than three quarters of all shares passes.
- 2026-12-29 — T1 (C4), open: **lease-adjusted EBITDA may count the amortisation of operating lease assets twice** where a company's depreciation line already
  holds it. The SEC's data cannot show this, so nothing was built; it stands under "Not verified" with the companies to look at.
- 2026-12-29 — T1 (C3), a proposal for the owner, not built: where finance leases are not named and the sum cannot prove their absence, **show the named debt
  as a stand-in with the note "finance leases are not named in this filing"** instead of an empty debt block. The owner's rule is unchanged until he decides.
- 2026-12-29 — T1 (C6): the returns on operating assets, plain and adjusted for leases, and Boeing's year 2024 were worked out by hand from the printed figures
  and agree. One difference was found and explained: Boeing's tax rate of 2024 is the statutory one because of a changed valuation allowance that the
  control numbers do not print.
- 2026-12-29 — T1, as built and unchanged: a company with more cash than debt has a negative net debt to EBITDA, and it is never marked "best".

T6, first half (the five files, their loader, the sentence and the proposal, in Python; nothing on a page yet), choices of the builder
of 2026-12-29. Built on invented figures; the database tests had not run when this was written:

- 2026-12-29 — T6: **a level is only the span of published group figures.** The one source found is New York University's data by
  US industry group ([[companies-sources]] §8). It gives groups added up, not thresholds, so each level is called "normal" and
  runs from the lowest to the highest of the related groups. No good and no weak level is given anywhere. The Rule of 40 has none: for
  the 40 itself only blogs and calculators were found.
- 2026-12-29 — T6: **a published level must stand in its own quote**: the loader refuses a number that the quoted words do not hold.
- 2026-12-29 — T6: **the formula has one home**, `measures.json`; a playbook repeats its words for the reader and any other wording is
  refused. Eleven measures were added there, under the new place "industry", and four lines: research and development, advertising,
  inventory, customer advances (due within a year only). Their names in the SEC's data are from memory, like the rest.
- 2026-12-29 — T6: **the measures** (calculated) are five each for software, retail, and semiconductors and hardware, four each for
  industrials and aerospace and for consumer staples. All are shares in percent: a "times" figure reads as a multiple, which the check
  refuses. Seven more measures wait, with their reason, for the second half, because only a filing's text gives them.
- 2026-12-29 — T6: "when it misleads" and "what to look at next" are **the builder's own words, with no source**, for the owner to read.
- 2026-12-29 — T6: **the sentence speaks of the last fiscal year** and compares it with the earliest of the five years that has a value,
  as both are shown, after rounding. It is not stored (T3); `tests/fixtures/companies_sentences.json` holds the worked cases
  that a page in another language must give word for word.
- 2026-12-29 — T6: **final** needs the day the owner read the file (`read_by_owner`); that alone is no new version, any other change is.
- 2026-12-29 — T6: **the proposal** rests on the SEC's industry code (`industries.json`, from memory until T0's run). Carmakers go to
  industrials and aerospace; restaurants, medicines, utilities and all others get none, and the list says so. A financial company gets none.
- 2026-12-29 — T6: **a second playbook** needs a segment with a quarter of revenue whose name holds a word of another industry. The
  SEC reader gives no segments today, so until that changes no second one is proposed; the owner can choose one.
- 2026-12-29 — T6, replaces the sentence of T4 that the job does not write the industry proposal: it does, in the company's own
  transaction, and only when it differs from the newest one. Once the owner has chosen, it writes none.

After the correctness review of T6 on 2026-12-29 (its points C1 to C6); where a line below differs from one above, it replaces it:

- 2026-12-29 — T6 (C1): **there is no level at all** until the owner gives one, as his judgement with his date. The published figures are a
  **reference**, a kind of its own in the file: "for comparison: the total of the US group … was … (January 2026)". The sentence says the
  company's figure, its direction and at most that; it never says how the company stands beside it. The loader refuses a
  published figure as a level, and the words within, below, above, normal, good, weak, typical and average in a sentence and in the advice
  on reading.
- 2026-12-29 — T6 (C2), a choice of the builder: **a company sees only the figures of its own group.** Each row of industry codes names the groups
  that hold at least half of the US companies with these codes in the source's own list ([[companies-sources]] §8). Where none does, or
  where the owner chose another playbook, there is no reference and the reason is said. Car, parts, electrical, telecom and four more groups were added.
- 2026-12-29 — T6 (C3, C6): "when it misleads" of the retail margin and inventory share names revenue from services without goods; that of
  customer advances says that a maker with long orders lists advances for later years as current too.
- 2026-12-29 — T6 (C4): **"none" is a proposal too**: when no playbook fits, the job stores a row with the playbook `none` and the reason, which the live table
  allows. As the newest row it takes an older proposal back, also when a company turns out to be a financial one. Never over the owner's choice.
  The sentence in the list of readings is gone. Whoever reads `industries_current` (the page, Peers, Compare) must treat `none` as no playbook.
- 2026-12-29 — T6 (C5): special machinery (3559) and instruments that test electronics (3825) go to semiconductors and hardware; online information
  services (7375) to software; batteries and lighting to industrials; metal cans to none.
- 2026-12-29 — T6, from T0's run: the codes 7372, 5331 and 3721 and the field names are seen; the other codes stay from memory. Boeing names its
  inventory `InventoryNetOfAllowancesCustomerAdvancesAndProgressBillings`: added as a second way. All four of our lines are found where the
  company reports them; Walmart has no current customer advances and no research, Boeing no advertising.
- 2026-12-29 — T6: the five files are version 2.

Tickers by hand in the workflow (`.github/workflows/companies.yml`, `ingest/companies/job.py`), 2026-12-30; the owner's yes is his order of that
night: "If a run started by hand may take tickers without loosening who may write, that is my yes." No migration and no new right.

- 2026-12-30 — T4/T5: the mode "read" has one optional input `tickers`: up to ten, separated by commas or spaces, each checked by the rule of the
  table of wishes (capital letters; a small letter stops the run). What does not pass, or an eleventh, stops the run before the SEC or the database
  is asked, with a sentence that names no ticker. The wishes that wait are read in the same run, before the tickers.
- 2026-12-30 — the repository is public, so no line of the workflow uses the input: the code reads it from the file GitHub names in
  `GITHUB_EVENT_PATH`. `tests/test_companies_workflow.py` holds every use of the inputs in the file. **Not verified:** that GitHub's own pages and
  API show the inputs of a run to nobody but those who may start one.
- 2026-12-30 — a choice of the builder: **a company given by hand that is already on the site** is only counted ("already on the site") and gets no
  line in the readings; it is read again only with `refresh`, as one of the companies on the site, so no company is asked twice in a run.
- 2026-12-30 — a choice of the builder: **a ticker given by hand that becomes no company** (unknown, held back by the day's limit, bad data, a
  refusal of the SEC) is only counted in the log, because a reading needs a wish or a company. So the site does not say why; the log gives the
  count and the kind of end only. A fault of our own still makes the run red.
- 2026-12-30 — replaces the T4 line "ten a day" in one point: the ten are the companies whose first stored reading ended since midnight in
  Tbilisi, so the wishes and the tickers by hand count together (before, only wishes were counted).
- 2026-12-30 — after the security review (one medium, two low; no hole found): **by hand only the ten companies the owner named are taken** (`NAMED` in
  `ingest/companies/job.py`). The key with which the site starts workflows could otherwise have chosen any company; now that key adds nothing the owner did
  not name, and every other company needs his press on the site. So nobody more than before decides what is stored.
- 2026-12-30 — T10, the agent's decision: **the proof asks about all ten named companies**, not three. Stored rows cannot be deleted, so the figures of the
  other seven are looked at in the proof's file before the mode "read" stores them. The same source, the same pace, no database.
- 2026-12-30 — GitHub's check of #356 failed once on a test this branch does not touch: the width of Portfolio's holdings at 1440 px, 3 px too wide (`web/e2e/table-scroll-hint.spec.ts`). The same test passes on the agent's machine. The likely cause,
  not proven: it measures before the site's font has loaded, while its neighbours wait for it; the wait comes with the pull request of the company page.

T5, the list and the company's page (`web/app/companies/`, `web/lib/companies/`), choices of the builder of 2026-12-29. Built and looked
at on three invented companies, written by the real job on an invented SEC (`tests/companies_site_sample.py`, to be run again by hand
when the lines or measures change); no real company and no real database has been behind these pages:

- 2026-12-29 — T5: **the pages read without the site's cache**, as Research does, so a finished run is seen at the next open.
- 2026-12-29 — T5: **a tap on a row's name**, not on each cell, opens the measure's words, and for each period its value or the reason,
  the figures behind it, and the reports with their dates and links. The reports stand as links under each block too.
- 2026-12-29 — T5: **a narrow cell holds a short form of the reason** ("not reported", "too little history"); the whole one is read out
  and stands in the window. A row empty for one reason in every period says it once, in full.
- 2026-12-29 — T5: **a value that rests on a failed check** carries †, and a line under the table names the check.
- 2026-12-29 — T5: **Quality and debt shows the last fiscal year and the one before**; all five years and the last twelve months stand
  under "More detail". The twelve months are a column only where they are another period than the year.
- 2026-12-29 — T5: **the picture of the cash** is six small ones on one scale (bars up: came in; down: went out), above the table.
- 2026-12-29 — T5: **the market multiples are not on this page**; they are Compare's (T8). The market value and the enterprise value stand
  under "More detail" once, for the newest period, with the day of the close: one close beside five years would read as five closes.
- 2026-12-29 — T5: **in the summary** a failed check takes the place of the sentence on debt (three sentences at most), and the company's
  name is never in it, because a name may hold a word the check refuses. A text the check refuses is not shown, and the page says so.
- 2026-12-29 — T5: **not there yet, and said so on the page**: the industry ("not set yet", T6) and the peers (one sentence, T7). The box
  to add a company is T9's. A company asked for and not on the site stands in the list with its state and, where the job gave one, its reason.
- 2026-12-29 — T5: the order of the lines and measures is not stored in the tables, so the site keeps it, and a test holds it to
  the registry files.
- 2026-12-29 — T5: **an older test changed**: `web/tests/menu-list.test.tsx` forbade the name and address of Companies anywhere on the
  site. Now the section's own two folders may hold them; every other file, and the menu, still may not.
- 2026-12-29 — T5, after the correctness review (C1 to C10), replaces the lines above where they differ: **the summary** names every check
  that stands as failed, a quarter's too; a sentence its check refuses is left out by itself, and the failed check is told in any
  case; an amount under a million is there "less than $1 million", because whole dollars read as a price. **Elsewhere** an amount under
  a million is written in whole dollars. A ticker the owner once asked for leads to its company after a renaming too.
- 2026-12-29 — T5: **the invented sample** is made again with one command (`python -m tests.companies_site_sample`), and
  `tests/test_companies_site_sample.py` is red while it is out of date.
- 2026-12-29 — T5: on a phone the one table with six columns ("All measures") **scrolls inside its own box**; no other table does at 375 px.

T6, second half (the playbooks on the company's page: `web/app/companies/Industry.tsx`, `IndustryChoice.tsx`, `actions.ts`,
`web/lib/companies/playbooks.ts`), choices of the builder of 2026-12-29. Built and looked at on the invented company only; where a line
differs from one of T5 above, it replaces it:

- 2026-12-29 — T6: **the industry stands in Quality and debt**, last: the playbook, why it was proposed or "Your choice", and the button
  "Change". It is no longer "not set yet" on the page. The list page still writes a proposal of `none` as the word "none".
- 2026-12-29 — T6: **the owner's choice** opens in a window with the five playbooks, each with the companies it is for, and "No playbook"; a
  second playbook is behind one more tap. It is a new row in his name; the role, the value and that the company is no bank are checked on
  the server, and the database's own rule stands behind that. It cannot be handed back to the system: rows are never deleted.
- 2026-12-29 — T6: **with two playbooks** a measure that stands in both is shown once, under the first.
- 2026-12-29 — T6: **said once under the table, not at each measure**: that there is no level, why some have no comparison, and the source of
  each comparison with its link and the day it was read.
- 2026-12-29 — T6: **"draft"** stands beside the playbook's title, at each measure, at those notes, and on the playbook under "More detail".
  It hangs on the file's status alone. There the owner reads the playbook of this company; the other four stand on companies that have them.
- 2026-12-29 — T6: **a playbook has no field "meaning"**; what a measure means is read from its sentence with the figure left open
  ("What it says: … took …% of revenue in the fiscal year").
- 2026-12-29 — T6: **no playbook has a level, so the page has no place for one**; a test is red when the first one comes.
- 2026-12-29 — T6: **percentages are rounded from the stored decimal itself**, everywhere on these pages, as Python does; before, a half could
  fall the other way in a cell than in the sentence under it.
- 2026-12-29 — T6: **the site's copy of the playbooks** (`web/lib/companies/playbooks/`, `industries.json`) is held equal to `ingest/companies/`
  by a test; a changed file is copied by hand.
- 2026-12-29 — T6: "Worked out from" lists the figures in the order of our lines, one line's newest period first.
- 2026-12-29 — T6: **the invented company** now has inventory and research, and the industry code 3490, so that a comparison can be seen.
- 2026-12-30 — T5 and T6, the owner's order of 2026-12-29 ("the figures are good, the page is again a protocol"): **the page is made
  new**. On top the logo tile, name, ticker, industry with its "draft" and "Change", the day of the newest report, and four large
  figures (revenue, operating margin, free cash flow, net debt to EBITDA), each with what it was the year before and a small line of
  five years; then a failed audit check in one line, then "In short". Charts carry Business (revenue as bars with its growth, the
  margins as lines), Quality and debt (operating cash flow against net income) and "Where the cash went". Every figure is a button
  that opens its source, formula and notes, its own period first.
- 2026-12-30 — a choice of the builder: **what left the main view** stands whole under "More detail": the audit checks that passed
  or could not run (the block "Audit checks" is now the first part of "All audit checks", so AC-2606's order has one block less),
  the lists of sources, the mark †, "restated", the reasons of an empty cell, the one-off items nobody reported, the notes of the
  playbook, and every row without a figure in any of the five years. An empty cell on the main view says "no figure"; its reason is
  read out, and stands behind the tap and under "More detail".
- 2026-12-30 — a choice of the builder: **the few rows of Quality and debt** on the main view are operating cash flow against net
  income, the two returns on operating assets, net debt, net debt to EBITDA and operating income to interest, with the one-off
  items that have a figure; the lease-adjusted debt and the EBITDA margins stand under "More detail".
- 2026-12-30 — the owner's answer of 2026-12-29: **net debt to EBITDA below zero** is written as "more cash than debt" when net debt
  is below zero ("net cash" in a cell), and as "not meaningful" when it is not (EBITDA below zero); the stored number stays behind the tap.
- 2026-12-30 — a choice of the builder: **the change in a large figure** is a stored figure, never worked out on the page: the stored
  growth for revenue and free cash flow, and for the two others the figure of the year before beside the new one.
- 2026-12-30 — a choice of the builder: **the logo** is the site's own tile, as on the Magnificent 7 and Portfolio: the picture comes
  through the site's image route, the browser calls no other site, and without a picture the letters stay. The image route asks
  the outside service once a month for a ticker; the tests cut that call, because an invented ticker has no logo.
- 2026-12-30 — **not verified** on the day of building: the laptop was too slow to run a browser, so the new page was not looked at,
  the pictures in `docs/screens/companies` are still those of the old page, and the phone's height (5,273 px before) was not measured.

After the review of the new page on 2026-12-30 (its points C1 to C9):

- 2026-12-30 — (C1) **net debt to EBITDA that would divide by a loss or by zero** reads "not meaningful" in the large figure and in a
  cell of the main view, never "no figure"; for this measure alone that reason counts as something to show, so a company with five
  years of losses keeps its fourth large figure and its row. Every other reason of an empty cell stays behind the tap.
- 2026-12-30 — (C2) **what a failed check touches** is no longer told by the check's name alone: a period is named when one of its
  measures carries the name and rests on a figure of the check's own report and day (`measure_figures`); the last twelve months are
  named as such. The same check failed for another year is another line with its own years.
- 2026-12-30 — (C3) a choice of the builder: **one-off items** are judged over all five years. One without a figure in any of them
  stands in the sentence "One-off items not reported in any of these years: …" under "More detail"; one with a figure in the two
  years of the main view stands there; one named only in an older year stands in the table of all years under "More detail".
- 2026-12-30 — (C4 to C9) the window of a statement line names a failed check; a line that ends before the last year names the year
  of its end figure; each amount and each growth in the revenue bars is a figure to tap, with 44 px to the finger on a phone; the
  minus sign stands before the dollar sign in a large figure; with one single year a line's name stands under its dot; the head
  says "No playbook fits" when that is stored or chosen, and "No industry yet" only when nothing is.
- 2026-12-30 — T5 and T6, the first look at the new page in a browser, the agent's decisions: one table over the whole width under the two charts of Business, so no measure stands twice; "Change" stands at the heading
  "Industry"; on a phone the industry's measures and sentences wait behind one tap, on a wide screen they are open; the † hangs beside its figure and takes no width (it made four tables under "More detail" scroll by 14 px at 375 px, the fault
  GitHub's check of #355 had shown); a figure's spoken name holds the words that are seen.
- 2026-12-30 — T5 and T6: the new page was run in a browser (375 and 1440 px, light and dark) and its pictures stand in `docs/screens/companies`, in place of those of the first version; a phone shows 3,503 px instead of 5,273. This ends
  the "not verified" of the lines above about the browser and the pictures. Not seen yet: a real company on this page.
Figures by segment from a report's own data file (the owner's order of 2026-12-29, point 4): a proof only. Nothing is stored, no page, no migration.

- 2026-12-30 — the mode "prove" ends with one more part: for Microsoft, Walmart and Boeing it asks for the newest annual report's own data file and
  counts revenue and operating income by segment (`ingest/companies/segments.py`; what the axes mean: [[companies-sources]] §10). It comes after
  the ten companies' answers are saved and counted, so a refusal there costs none of them. Three more requests; two more for a
  company whose file has another name than expected.
- 2026-12-30 — **a new address of the same source**: `www.sec.gov/Archives/edgar/data/<number>/<report>/`, and in it only `index.json` and a name that ends in `_htm.xml`.
  The same reader, so the same contact line, pace, size limit and stop after a refusal. The mode "read" does not use it.
- 2026-12-30 — a choice of the builder: the sum of the segments and the other items is laid beside the company's total of the same file; a difference is an
  answer and is said, and a figure given twice with two values is counted and not used. The log holds counts only; names and amounts are in `segments.json`.
- 2026-12-30 — **not run on the real files yet.** It waits for the security review of the new address.
- 2026-12-30 — **run and proven** (52682456863, after the security review): the three files carry revenue and operating income for every segment over three years;
  90 of 90 figures equal the printed ones (Boeing's 2025 against its unaudited release). Our reader added Boeing's sales between segments once too often; the
  rule is to be corrected when it is built. The proof and the proposal: [[companies-first-comparison]], "Segments".
- 2026-12-30 — **proposed, not decided:** build it in stage 1 for revenue and operating income; three requests a company at first, no migration; first one more
  proof over the ten companies with an older annual and a quarterly report. Nothing is built before the yes.

T9, "Add a company" on the list page (`web/app/api/companies/add/`, `web/app/companies/AddCompany.tsx`, `web/lib/companies/add.ts` and
`ask.ts`), choices of the builder of 2026-12-29. Tested with a stand-in for the database and for GitHub; no run was started from the site
and no real company has been added:

- 2026-12-29 — T9: **a wish can never be deleted** (the table only adds), so everything that can refuse a press is asked before the wish is
  stored: the company already there, the day's limit, the last two minutes, the site's start token, and GitHub's list of runs.
- 2026-12-29 — T9: **one press in two minutes, for any ticker, and none while a run is going**: the second one is refused with a sentence and stores
  nothing, as at Research. A run reads its wishes once at its start, so a wish stored during it could be missed. Two presses in the
  same second store both wishes and start one run, which reads both.
- 2026-12-29 — T9: **the ticker is never sent to GitHub**: the site sends the mode "read" alone, and the job finds the wish in the table.
- 2026-12-29 — T9: **whether the SEC knows a ticker is told by the job**, not by the site, which asks the SEC nothing. So an unknown ticker does leave a wish
  in `additions`, and a line in the list, but no company; a company already on the site leaves no row at all.
- 2026-12-29 — T9: **ten a day** is counted as the job counts it (companies stored since midnight in Tbilisi). The job decides again.
- 2026-12-29 — T9: **a company asked for a second time is a new wish**, when the first one has no company yet. The job may then meet two wishes for one
  company; the second is answered "already on the site".
- 2026-12-29 — T9: **the list looks again by itself every 15 seconds, for 15 minutes after the press**, only while it is in view, and reads the
  database alone. After that it says "No answer came". The site does not ask GitHub how a run ended, so it says that the reading did not
  start or failed, and not which. The line under the box speaks of the company asked for last for one hour.
- 2026-12-29 — T9: **when GitHub refuses the start** the wish stays; the sentence says so, and that Add can be pressed again in two minutes.
- 2026-12-29 — T9: **no "Refresh" button** for a stored company: the specification asks for none. The workflow's own tick "refresh", by hand in
  GitHub, stays the way to read stored companies again.
- 2026-12-29 — T9: the browser check of the list now expects "No answer came" for the sample's old wish; a company's own page keeps "Waiting to be read".
- 2026-12-30 — T9 stands on the new company page (branch `companies-add-company-2`), the work of 2026-12-29 whole. New since then, each with its test:
  - **the industry in the list** reads as at the head of the company's page: the playbook's title, "No playbook fits" when `none` is stored or
    chosen, "No industry yet" when nothing is. This ends the T6 line that the list writes the word "none". "Draft" is not repeated in the list.
  - **ten a day, both ways together**: the site counts the companies whose first stored reading ended since midnight in Tbilisi, those asked for on
    the site and those given by hand, as the job does from #356 on (replaces the line "ten a day" above). The two sentences say so.
  - after a look at the pictures as a reader: **the sentences are shorter**; a wish on its way reads "Waiting to be read" under "Asked for on …"
    (before, "asked for" stood there twice); in each row what is the matter stands before the reason, on a phone too.
  - **the input `tickers` of #356 is never sent by the site**: a press sends the mode "read" alone, and a press that names `tickers` is refused.
    `tests/test_companies_workflow.py` holds that every input the site leaves out has a value that means "nothing" (no ticker, no reading again).
T7, Peers, choices of the builder:

- 2026-12-30 — T7: **the proposal is worked out when the page opens and is stored nowhere**, so it follows a company that is added; only the
  owner's choice is a row. "Nearest in revenue" is the plain difference between the revenues of each one's latest fiscal year; a company
  without a stored revenue stands last, one that was not read yet is not proposed. A second playbook counts as shared, on both sides.
- 2026-12-30 — T7: **confirming is opening the window and pressing "Save"**: it opens with the proposal in its places. He may choose any
  ordinary US company of the site, of another industry too, and fewer than four; the page then says how many are missing. A bank, the company
  itself, one company twice, a seventh and an unknown one are refused on the server.
- 2026-12-30 — T7: **"best" is worked out for the page and read from the registry's stored `better`**, by the rule of `compare` and `best` in
  `measures.py`; `tests/fixtures/companies_best.json` is asked of both. A figure that rests on a failed audit check is shown, is never the best, and is
  named in one line under the table (in Compare it is an empty cell, REQ-2615). The owner's exception for net cash holds on the site now; in Python
  its cases are skipped until the branch `companies-debt-rules` is merged, and then run by themselves. Several companies with more cash than debt
  count as equal and are all marked best: how far below zero the ratio lies says as much of small earnings as of much cash.
- 2026-12-30 — T7: **on a phone** the table has three columns: the measure, this company and one peer, with a button for each peer; "best" is
  always the best of the whole set. An empty cell can be tapped too and gives its reason.
- 2026-12-30 — T7: the link "Compare with peers" waits behind one constant, `COMPARE_PAGE` in `web/lib/companies/peers.ts`; T8 turns it on and
  settles the form of the address. A bank has no Peers block: its page says already that the measures do not fit it.
- 2026-12-30 — T8: **Compare shows one angle at a time, under four small pictures.** On top stand the companies (colour, logo, name), then four
  small bar pictures (operating margin, revenue growth, net debt to EBITDA, enterprise value to EBITDA) that answer at a glance who earns more, who
  grows, who owes and what costs more; each leads to its angle. Under them one angle: its chart beside its small table. Why not all seven as parts of
  one page: on a phone that is seven charts and seven tables under each other, and the owner asked for a much shorter phone page on 2026-12-29.
- 2026-12-30 — T8: **the address** is `/companies/compare?companies=A,B&angle=…&period=year|twelve`, always written whole by every link of the page;
  `?companies=A,B` alone (the link of Peers, turned on now) opens growth and the fiscal year. The form that chooses companies is a plain form, and its
  address is turned into this one. A fifth company, an unknown ticker, a name that is no ticker and an angle that does not exist each get one sentence.
- 2026-12-30 — T8: **a figure that rests on a failed audit check is an empty cell here**, with the reason "audit check failed" (REQ-2615), never a
  bar and never the best; one plain line over the pictures names the company and the check. Peers (T7) shows such a figure and names it under its table:
  the two blocks differ on purpose, by the specification.
- 2026-12-30 — T8: **the chart of an angle draws one measure** (revenue growth, operating margin, return on operating assets, net debt to EBITDA,
  enterprise value to EBITDA; the first measure of the playbook), a bar for each company on one scale that holds zero; the table carries the others.
  Price over time draws the stored closes of the last year, every line at 100 on the first day all of them have a close; dividends are not counted in.
- 2026-12-30 — T8: **the invented sample** got three more ordinary companies in a file of their own (`web/tests/fixtures/companies-compare-sample.json`,
  written by the same command `python -m tests.companies_site_sample`), so that the list and Peers keep their three; the browser tests put them
  beside the others through `/__fake/compare`.
- 2026-12-30 — T8, not done: the angle's chart does not let the reader pick another measure of the table; the period of "Price over time" is one
  year and is not in the address; a company whose ticker would be COMPARE cannot have its own page under that address.
- 2026-12-30 — T8, after the review: **each price line carries its own last day.** A line that ends before the newest one says "last stored close
  <day>" in its cell, its window and under the picture. Without a day shared by all, the line that ends earliest is left out (on Markets'
  Compare it is still the one with the fewest closes: `compareLines` got a third argument, its default is the old rule), and its cell says
  "no shared day", with a reason of Compare's own, "no close on a day shared with the others". A second reason of Compare's own: a company
  that is no bank but files under other accounting rules says "not covered yet", never the banks' sentence.
- 2026-12-30 — T8, after the review: a row whose figures were made with two versions of one measure marks no best and says so in each figure's
  window; multiples from closes of different days get one warning line that names each day; the fiscal years are one line that names every
  company's year end; four companies are taken after unknown and doubled names are dropped, and a fifth is refused with a sentence.
- 2026-12-30 — T8, after the review, the look: the amounts of one row stand in one unit, that of the largest (0.78bn beside −3.50bn); the small
  pictures fill their row whatever their number; on a phone the small picture of the open angle is left out (the chart stands directly under
  it), a table of three or four companies puts the measure's name on a line of its own over its values, and the sentences over the pictures
  take three lines with the rest behind "Read all of it".
The owner's two answers on debt, in the calculation (`ingest/companies/figures.py`, `measures.py`, `us_gaap.json`, `measures.json`), 2026-12-30; his
words are in his order of that night under "Your open questions". No migration, no new right, no change of the page's code.

- 2026-12-30 — the owner: **debt that is named is shown when finance leases are not named**, with the note "finance leases are not named in this
  filing". Built as the last way a line is read from one filing (`_Reading.line`: every part named, then a part proven to be none, then this), and only
  for the parts that carry `if_unnamed` in `us_gaap.json`: finance leases, and finance leases due later than in a year. The figure is a stand-in, so
  it never replaces one given with its leases. It replaces the T1 line "a missing line is not counted as zero" in this one point; every other missing
  line, and finance leases named only in part, stay an empty cell with its reason. The mapping is version 7.
- 2026-12-30 — the owner: **net debt to EBITDA below zero because cash is larger than debt may be "best"** (the lowest is the best); with an EBITDA of
  zero or below there is no value, so it never is. Every other multiple below zero is still never the best (`measures.best`).
- 2026-12-30 — a choice of the builder: **net debt to EBITDA adjusted for leases follows the same exception.** It too has a value only when what it is
  divided by is above zero, so below zero it says that cash is larger than the borrowings and the operating lease liabilities together. Without the
  exception a company with net cash would stand beside another one marked "best" for its 1.2 times; and the page already reads both rows as "net cash".
- 2026-12-30 — a choice of the builder: **the stored reason keeps its words**, "no meaningful value, because it would divide by zero or by a loss". The
  database checks them and the site already shows them as "not meaningful"; no rule asks for other words, and new ones would need a migration.
- 2026-12-30 — new versions, because their words or what they are made of changed: net debt, net debt adjusted for leases and both net-debt multiples
  are version 2; enterprise value and its two multiples version 5. The measures that take borrowings directly (net operating assets, the returns) keep
  their version: their definition did not change, the mapping did, and a figure read again is stored under the new mapping version.
- 2026-12-30 — where a total of the debt whose name does not say whether it holds the leases stands alone, its figure carries only the new note: the
  note "finance leases were added to a total" would be false there.
- 2026-12-30 — **the page** (`web/lib/companies/view.ts` on the branch of the company page, read only): the note arrives in the stored notes of a
  measure and of a figure, which the tap already shows, so it needs no change. One thing does: `isStandIn` there knows a stand-in by the words "counted
  as none" or "balance-sheet amount". Until it also knows "not named in this filing", the table of statement lines could show such borrowings where an
  older report of the same day gives them with the leases; the measures are not touched by this, they are calculated here.

The gaps of the ten named companies, from the SEC's real answers of 2026-12-30 (`us_gaap.json` version 8, `figures.py`, `audit.py`;
`tests/test_companies_seven.py` with small cuts of the seven further answers). **Not compared with print:** nobody has held the figures of the seven
against their printed annual reports; what is proven is arithmetic inside one filing, to the dollar. No migration, no new right.

- 2026-12-30 — **Meta's borrowings.** Its trade payables stand under `AccountsPayableTradeCurrent`; with that name among the lines of current
  liabilities the sheet adds up (8,894 + 30,729 + 2,213 = 41,836), so no short-term debt lies unnamed and borrowings are long-term debt plus finance
  leases, 59,928 at the end of 2025.
- 2026-12-30 — **among stand-ins, the one that leaves finance leases out as "not named" is the last choice** (`Figure.weak`, `Figures.get`). Meta's
  quarterly reports repeat the year's end without the lease note; without this rule their 58,744 replaced the annual report's 59,928.
- 2026-12-30 — **a part may be a stand-in** (`stand_in` in `us_gaap.json`): a piece under a wider or a less sure name, said by its note, never taken
  where a filing gives the figure itself, and not at all beside a tag of its `unless`. Three such parts: cash under the name that would also hold
  restricted cash (Procter & Gamble; not taken where any restricted cash is named), shareholders' equity as the total equity less the non-controlling
  interests (Procter & Gamble), short-term investments as current debt securities plus equity securities at fair value (Nvidia since January 2026;
  with them its current assets add up to the dollar, 125,605).
- 2026-12-30 — **no audit check runs on a stand-in** (`audit._Statements`): equity worked out as a total less a part would pass "the parts of total
  equity add up" by itself. Such a check is "not checked". No check that ran before runs differently: the counts of passed, failed and not checked of
  all ten companies are the same as before, so the rules version of the checks stays 2.
- 2026-12-30 — Nvidia and Procter & Gamble have borrowings through the owner's rule of the same day (debt due within a year plus long-term debt due
  later, "finance leases are not named in this filing"); the current part of long-term debt is inside the debt due within a year and is counted once.
- 2026-12-30 — **left empty on purpose, each with its reason in the cell:** Tesla's borrowings (it files `DebtCurrent` and `LongTermDebt`; the second
  name is by its definition the whole long-term debt, so adding the two could count the part due within a year twice; at Tesla the figures suggest
  it is only the later part, which the data alone cannot prove); depreciation and amortisation of Alphabet since 2021 and of Tesla since 2022 (only
  depreciation is filed, no amortisation and no total); Apple's interest expense since 2024 (not filed); Amazon's buybacks of 2025 (the payment is
  not filed; the count of shares bought back is filed as zero); Procter & Gamble's cash for the year to June 2024 (its current assets miss their
  parts by 2 million, so the sum cannot prove that there are no short-term investments).
- 2026-12-30 — **two kinds of failed checks, both a reason of ours, proven and not yet corrected.** Tesla 2020: assets 52,148 = liabilities 28,418 +
  total equity 23,075 + redeemable interests 604 + 51 of convertible notes between debt and equity (`TemporaryEquityCarryingAmountAttributableToParent`),
  a line we do not read. Procter & Gamble 2019 and 2020: it files 676 and 569 under `LiabilitiesNoncurrent`, which cannot be its non-current
  liabilities (73,822 less 32,976 is 40,846); the name is one of our unproven ones. Correcting them needs a new line and a look at the printed page.
- 2026-12-30 — the limits: the seven cuts hold 199 to 248 figures and 28 to 46 checks each; the whole answers of the ten give at most 679 checks. Nothing
  comes near `MOST_FIGURES`, `MOST_REPORTS` or `MOST_CHECKS`, and none was changed.
- 2026-12-30 — **the page** must know these notes as stand-ins, the last one as the weakest: "counted as none", "balance-sheet amount", "cash is taken
  from a name that would also hold restricted cash", "shareholders' equity is the total equity less the non-controlling interests", "short-term
  investments are the current debt securities plus the equity securities at fair value", and, below all of them, "not named in this filing".
- 2026-12-30 — **the review's six points and the printed reports of the seven** (`tests/test_companies_shapes.py`, `tests/test_companies_seven.py`,
  `tests/test_companies_measures.py`; the mapping is version 9). "Not named in this filing" and a stand-in part's `unless` are judged over every
  period of the document, not the day of the figure: Meta's report of 2025 names its finance leases for the newest day only, so its debt at the
  end of 2024 is a missing amount in that report (before: 28,826 with a false note), and the wider name of cash is not taken where the document
  has the plain name or restricted cash for any day. The two kinds of securities are short-term investments only where the current assets equal
  their lines plus both, to the dollar (`within`, in the rule). Among companies with net cash none is the better one: for the two measures of net
  debt to EBITDA every value below zero is marked as the best (decided for the owner). Finance leases due within a year that stand beside
  `DebtCurrent` are added, as a stand-in that says they may be counted twice.
- 2026-12-30 — **Tesla's debt is read (8,376; 8,213, equal to print)** by a general rule with a proof: `LongTermDebt` is the part due later than in
  a year where all liabilities equal the current ones plus it and the other later lines, to the dollar. **Depreciation alone** (Alphabet, Tesla) is
  shown as a stand-in with its note, decided for the owner, who can overturn it. **Alphabet's convertible preferred shares** are read at their
  balance-sheet amount. The printed figures, their addresses and pages, and the three differences: [[companies-first-comparison]], "The seven
  further companies".
- 2026-12-30 — **(corrected later the same day, see the next line but two)** left as they were at first: the two kinds of failed checks named above (Tesla 2020's 51 of convertible notes between debt and
  equity; Procter & Gamble's 676 and 569 under `LiabilitiesNoncurrent`). Each needs a change of the audit's rules and their version, and the time of
  this piece did not hold it; neither touches a figure the page shows for the newest years. A sum with several optional lines (`within`, `adds_up`)
  can in principle be met by chance; no such case is known among the ten.
- 2026-12-30 — **the page** must also know these notes as stand-ins: "only depreciation is named in this filing", "if it does, they are counted
  twice" (already among the debt notes); the first of the two is, like "not named in this filing", the weakest kind: a later report that names
  depreciation alone does not replace an earlier one that named the amortisation too (Tesla's 2021 stays 1,961). The note "long-term debt is taken as the part due later than in a year" is a proven reading, not a stand-in.
- 2026-12-30 — **the two kinds of failed checks are corrected, and no check was loosened** (the owner's condition for storing the ten; rules version
  3, mapping version 10, lines version 5). Tesla 2020: the 60, 44, 48 and 51 stand under `TemporaryEquityCarryingAmountAttributableToParent`, between
  liabilities and equity; the new line `temporary_equity` reads that name and the balance check counts it where a filing names it. It is in no
  measure: equity, invested capital, the returns and enterprise value are as before. Procter & Gamble 2019 and 2020: the 676 and 569 under
  `LiabilitiesNoncurrent` stand beside a long-term debt of 20,395 and 23,537; what the amount is, the SEC's answer does not say (no other name of
  the filing carries it). An amount smaller than one of its own named parts is not read as the line (`not_below`); the gap says so, and "the parts
  of total liabilities add up" cannot run for those days, with that reason. Non-current liabilities are in no measure. Proven both ways by hand
  (`tests/test_companies_shapes.py`, `tests/test_companies_audit.py`): a balance sheet that does not balance fails with the line and without
  it, and non-current liabilities wrong by 20 of 500, above their parts, are read and fail.

A one-off gain must not look like normal profit (the owner's order of 2026-12-30), choices of the builder:

- 2026-12-30 — **the rule** (`web/lib/companies/not-the-business.ts`): what a period earned or lost outside the business is said when it is at least a
  fifth of operating income (`LARGE`), by size, losses and operating losses too; beside an operating income of zero any amount is. A fifth, because of the
  ten companies ordinary interest and small gains stay well under it (the highest is Nvidia's 13.6%). One sentence for the last twelve months and one for the last
  fiscal year, the larger amount of each, between the four large figures and "In short". By the saved answers of the ten it shows for Alphabet and Amazon (2025: 23.7% and 24.5%; twelve
  months: 85.2% and 71.2%), Boeing (225.9% and 99.5%) and Tesla (29.0% and 31.6%; no typed reason: the sentence says that interest received counts here).
- 2026-12-30 — **four measures more in the registry**, for the page calculates no figure (REQ-2616): operating income; income from outside the business
  (income before tax less operating income, the interest expense added back); the same after interest; operating income without the gain on disposals. Without the
  interest added back every company with much debt would show a loss outside its business. Where the filing has no line for the
  interest, nothing is counted as zero: a gain is then said as what is left after the interest, and a loss, which could be that interest, is not said.
- 2026-12-30 — **the reason is a typed text** (`not-the-business.json`) for exactly one company, period and kind, with its source, page and day of reading; it never
  brings a number of money and never shows for a later period. Typed: Alphabet, Amazon and Boeing, each for 2025 and for the twelve months to Sep 30, 2026. The site cannot tell from the data whether a gain on disposals stands inside
  operating income; the typed text says it for Boeing, and for any other company the sentence says "where the company counts it inside".
- 2026-12-30 — **behind a tap** every figure that rests on net income or operating income of such a period says so, in the pictures, the statements and Peers too, and a growth that starts from one.
- 2026-12-30 — not verified: Boeing's annual report for 2025 was not found on Boeing's own site, so its reason is from its release of January 27, 2026; Amazon's quarterly report to September 2026 was not found
  outside the SEC, so its reason for 2026 is from its releases of the first and the second quarter. No real company has been seen on the page yet.
- 2026-12-30 — price to earnings stands on no company page (its place is Compare, T8), so its note waits there: Compare must take the notes of `not-the-business.ts` for
  it when the two branches meet. Its sample file (`companies-compare-sample.json`) has to be written anew then, because the registry has four measures more.
- 2026-12-30 — **the second review of the fix: three points for companies beyond the ten** (mapping version 11; no figure of the ten changed). A sum
  with optional lines proves only where exactly one choice of them fits, and `LongTermDebt` is not taken as the later part where optional lines left
  out of the fit add to an amount above nothing and not above the debt due within a year: there the sum would fit as well with the whole debt
  (by hand in `tests/test_companies_shapes.py`: 400 shown against a true 370). Liabilities worked out as a remainder also leave out the parent's
  temporary equity, and the whole temporary equity less the parent's is the outside owners'. Meta's debt of 2024 is held against print (29,535)
  on the cut of its report for 2024, `tests/fixtures/companies_sec_meta_2024.json`.
- 2026-12-30 — one-off gains, after the review of #367: a gain on a sale and a loss on another in one period are two sales and both are said; where no typed
  text says that a gain stands inside operating income, "without it there would be" is said with "if"; the page has one box for both periods. The line above on the fifth: it is
  not true for all of the ten that interest and small gains stay under it. Tesla is over it (29.0% and 31.6%) without a typed reason; the other six stay under it.
- 2026-12-30 — one-off gains, **the growth over the last twelve months** starts from the twelve months one year before, of which the job stores no measure, so the
  rule cannot be run on them without a calculation on the page. Its window says only what stored amounts say: a large gain or loss on a sale in the part of those months that the reports give by themselves, or in
  the fiscal year that ends in them. Left open: such an amount in the other months alone, which would need the job to store that period.
- 2026-12-30, T4, the first storing of the ten (run 52720935336): nine stored; Boeing was refused whole by the table `checks`, which keeps a reason only beside a check that could not run, while Boeing's check of its cash passes with an explanation (41 million of cash of a business held for sale). Nothing of Boeing was left half stored. The job now stores the reason only where the table keeps one, the table is not changed, and the tables of the tests refuse what the real ones refuse. The explanation itself is the rule in ingest/companies/audit.py and is not stored.

Segments, the proof over all ten (the owner's word of 2026-12-30: "my yes to your proposal, after the proof over all ten"). Still a proof only:
nothing stored, no page, no migration, no new permission in the workflow, no new address.

- 2026-12-30 — **the mode "prove" now asks, for each of the ten, for the own data files of its three newest annual reports** (30 files; five fiscal
  years when each holds three, and two years told twice, which is what shows a renamed, re-cut or restated segment). Every company's newest first,
  then the one before, then the third. Expected: 58 requests in all (27 as before, 30 files, one folder's list for Meta, whose record names two
  annual reports only: the third number comes from its figures); at most 117 if every name were other than expected. The first proof took 20 seconds for 30
  requests; about two minutes are expected. No quarterly file in this run, other than the proposal said: the question here is the five years.
- 2026-12-30 — limits kept and added: the reader's pace, size limit per answer, stop after a refusal and search for the contact line are untouched; new are
  250 MB for all data files together and 300 seconds from the start, after which no further file is asked for (the step's limit stays seven minutes).
  The log holds fixed words and counts; names and amounts are in `segments.json`, and every file is saved as it came (about 150 to 200 MB unpacked),
  so every rule can be tried again without a request.
- 2026-12-30 — **the fault of the first proof is corrected, test first:** an item given segment by segment (Boeing's sales between segments, 162 and
  400) stands inside the segments and is not added; an item counts when the file gives it for the company. On the three real files held:
  Boeing's revenue is now exact in all three years, Microsoft 6 of 6, Walmart's operating income 3 of 3. The test that had asked for the old rule was rewritten.
- 2026-12-30 — the rules, each from the file and none for one company (`ingest/companies/segments.py`): only figures on the segments axis alone or beside
  the axis of consolidation items are read, so a segment by product or region is never taken; a company's own sum of segments is never added; a
  corporate, unallocated, reconciling or elimination line is an item on whichever axis it stands; a year is **exact** only when segments and items are
  the company's total to the dollar, otherwise it carries its reason and is not to be shown; operating income by segment under another name (a
  segment's or operating profit, then earnings before tax, then gross profit) is taken and said to be another measure, never called operating
  income; an older report adds its earlier years only when every year both hold has the same segments with the same amounts in both lines, under the
  same names or, one to one by revenue, under new ones; otherwise its years and those before are left out with the reason. A restated year stands as
  the newer report gives it.
- 2026-12-30 — known and not closed by these rules, so "not shown" under the strict check: Walmart's revenue (36, 52 and 44 of other income stand under
  another name; the file now says under which, as a hint that changes no verdict) and Boeing's operating income (two lines under its own names).
- 2026-12-30 — **from memory, not from a page:** the member name `ReportableSegmentsMember`, and what the seven other companies' files look like. The
  seven files were not held and no request was made from the laptop; their shapes in the tests are invented. The run answers it.
- 2026-12-30 — tests: 142 in `tests/test_companies_segments.py` and `tests/test_companies_prove.py`; 26 rules broken on purpose one at a time, each caught.
  **Not run on the ten yet:** the owner starts the mode "prove".
- 2026-12-30 — **run on the ten** (52716164538, 86 seconds, all 30 files read; the third of Meta through the folder's list). The misses were looked at
  offline on the saved files, number by number, and five rules were added, test first, each from the file and none for one company:
  1. **A line the file names.** A year whose sum is not the total passes when the file gives, as a line of the company under ONE other name, the
     missing amount to the dollar and with its sign, in every such year of the file and in at least two. It stands as its own row under its own
     name. Walmart's revenue: other income of 36, 52, 44 and 34 (printed as "Membership and other income" of the corporate part); Alphabet's:
     hedging gains of -127, 211, 236, 1,960 and 149. One year, a name that fits one year and not the next, or the other sign prove nothing
     (Walmart's file also holds a cash-flow line of -34 in one year).
  2. **The company's revenue under another of its names is the total** (Alphabet's segments stand under the contract-revenue name, its total under `Revenues`).
  3. **The company's own sum of its segments under an item's name is not added** (Nvidia's newest file gives 139,297 once as "operating segments" and once on the corporate member).
  4. **Only the rounding the file itself states:** each amount carries how far it is rounded (`decimals`); the sum may lie from the total by half a unit
     for each amount added, no more, and the verdict says "exact to the rounding the file states". P&G's revenue of 2024 to 2026: six amounts and the
     total, each to the million, 1 million apart. A difference inside the rounding is never laid on a named line. Without `decimals`, no tolerance.
  5. **Where only the older report names the lines that close a year, the older report stands for that year** (same segments, same amounts): Nvidia's
     operating income of fiscal 2025 and 2024.
  And: earnings before tax by segment are known by the company's own total under the list's name (P&G), and said to be that, never operating income.
- 2026-12-30 — the ten after these rules, years shown of the years joined: revenue: all years of all ten (Microsoft and Walmart 4, the others 5).
  Operating income: Microsoft 4 of 4, Walmart 4 of 4, Alphabet, Amazon, Meta 5 of 5, Apple 4 of 5, Nvidia 4 of 5, Boeing 0 of 5; Tesla gross profit 5 of
  5; P&G earnings before tax 5 of 5. **Not shown, each because the segments are the company's own sum of them but several lines under other names lie
  between that sum and the total:** Boeing's operating income (all years), Apple's of fiscal 2022, Nvidia's of fiscal 2026. The proposal's third rule
  (the part outside the segments worked out as the total less the company's own sum) would show them; it is not applied: the owner's check asks for named lines.
- 2026-12-30 — **the third report rightly left out:** Microsoft's report of 2024 gives fiscal 2024 with other amounts for the same three segments (the
  cut of August 2024), so its segments are comparable since the year to June 2023; Walmart's report of 2024 gives net sales where the later ones give total
  revenues, under another name of Sam's Club, so comparable since the year to January 2023.
- 2026-12-30 — against print: the three companies of [[companies-control-numbers]] as before (Walmart's 36 and 52 are printed there as the corporate
  part's line). For the seven, the company totals of both lines in the last two years equal the printed ones (26 of 26 held; Tesla's gross profit is not in
  the notes held). **No segment row of the seven is held against print yet:** the printed segment tables were not read.
- 2026-12-30 — **the reader and the storage, in the mode `read`** (`ingest/companies/job.py`, `segments.kept`; tests `tests/test_companies_job_segments.py`).
  No migration and no new permission: the column `segment` of `companies.figures` and `companies.measures` was there, and so were the addresses.
  For each company the job asks for the own data files of its three newest annual reports, once: when the newest annual report has its segments
  stored, no file is asked for (a new report brings three files, because a year is joined only with the reports before it). Stored, append-only as
  the other figures, are only years with an exact verdict whose company total in the file equals the SEC's collected figure of that line and year, in
  dollars: each segment under its plain name, each row outside the segments under "Not in a segment: " and its own name, under the report it was read
  from, with the verdict as its note when it says more than "exact". Lines: `revenue`, `operating_income`, and the other measure under its own line
  (`pretax_income` for P&G, `gross_profit` for Tesla), never as operating income. Measures by segment and fiscal year: revenue, its growth, operating
  income and its margin; a row outside the segments has only its amount.
  A failure in the segments never costs the company its other figures: a file not there, not XBRL, with a document type, another company's, a refusal,
  a fault of this code: the company is stored whole and the log counts "figures by segment not read". The log is fixed words and counts. The limits of
  the proof hold: only the reader's address forms, no document type and so no entity, 60 MB for one answer, 250 MB for all files of one start.
- 2026-12-30 — rehearsed offline on the saved answers of run 52716164538 with the database in memory: the ten stored, 52 requests in the first reading
  (the list, two per company, 31 files; about half a minute of pace, some minutes with the downloads; the step's limit is 30), 317 figures by segment,
  the years as in the table above; the second reading asked for no file. Tests: 24 new, 1,277 of the package; 23 rules broken on purpose, each caught.
  **Not built:** the share of the total as a stored measure (no definition; it is segment revenue over the company's, both stored) and a margin of
  the other measures (no definition). **Not verified:** the read against the real database (its tests run on GitHub only) and against the SEC.
  **The page as it is already shows every stored segment** as its own block (`web/lib/companies/view.ts`): after a reading the rows "Not in a
  segment: …" stand there as blocks too, without the sentence on since when and without the other measure's name, until the page's own change.
- 2026-12-30 — **the review's finding H1 (high), corrected before the merge:** the figures by segment are append-only, so after a company cuts its
  segments anew the rows of the old cut stay, and the measures were worked out over all of them: a growth across two cuts (in the reviewer's case
  Microsoft's 94,151 of the new cut over 63,364 of the old one, +48.6 % where +9.3 % is true). Now the measures by segment stand **only on the rows of
  the series read in that reading** (the report, the line, the name and the year of each row), and every result by segment that stood and that the
  series does not give is followed by one without a value: reason "segments not available in structured data", detail "not in the segments as the
  company's newest annual reports give them; comparable from <day>". The view of the current results then shows no value there. **The contract with
  the page: it reads the segments only from the measures; a segment's year without a value is absent.** When no series is read (stored already, a
  file not there, a failure) nothing that stands by segment changes. Covered by tests: a new cut, a segment only the old cut has, a restated year (it
  stands as the newest report gives it, and the growth on it), an unreadable newest report, a series of which nothing can be stored.
- 2026-12-30 — the review's further points: **M2** the items a file gives segment by segment, when they close the sum, are stored as a row outside
  the segments (the rows add up to the total); **M3** a row outside the segments that an older report calls otherwise carries its newest name back
  when, in the years both show, exactly one row of the newer report has its amount (Alphabet's hedging line stands under one name, and so does P&G's
  corporate part); **L4** an older report whose profit by segment is another measure (neither the same name nor the same kind) is not joined;
  **L7** `place` names a row as the report it is read from calls it. 19 of these rules broken on purpose, each caught; 1,291 tests of the package.
- 2026-12-30 — **several named lines (Boeing, Nvidia), tried and left "not shown":** the file puts Nvidia's three lines (6,386, 1,997, 527) on the
  corporate member beside five other figures of that member (interest, investment income, the totals), all as positive amounts, and Boeing's likewise
  among ten; the data file holds no calculation that says which of them belong to the reconciliation or with which sign. Taking them would be a search
  for a subset that fits, which is guessing. The rule "total less the company's own sum" stays off (the owner's decision).
- 2026-12-30 — **the page's own change:** Business shows one table "Segments" (`web/lib/companies/segments.ts`, `web/app/companies/Segments.tsx`): a row a segment, the largest first, one row "Not in a segment" that opens to its parts, the whole company; the profit line under its own name; what is missing in words; every year behind a tap and under "More detail". The page works out only a segment's share of revenue, the sum outside the segments and whether the rows add up, each said at its source; no share when a segment is below zero, the total is not above zero or the rows do not add up. Looked at with the ten companies' saved answers of run 52716164538 at 375 and 1440 px; not seen on the live site.

The menu entry (Q24; the owner's order of 2026-12-30):

- 2026-12-31 — **Companies is a section of its own, the last one, after Portfolio, with two tabs, Companies and Compare**, both for the owner alone. This replaces "no menu entry"
  of REQ-2625, the "Out" line of the spec on a menu entry and "the menu holds no Companies entry" of AC-2601 for the owner; for a viewer all three stand: the server
  leaves the section out of his answer and each address says "not found". A company's own page is under the tab Companies. No page linked to Companies from another
  place, so none was moved; `/company/<symbol>` stays under Portfolio with its links (Q28 stays open).
- 2026-12-31 — a choice of the builder: **six names in the phone's bar** no longer have equal widths; a longer name takes what the short ones leave, each at least 44 px,
  and below 375 px the names are 11 px instead of 12. The letters keep their true width on every system: rounded up to whole pixels, as on GitHub's machine, the sixth name ran past the edge at 375 px (the check of #385). In the header the site's name stands beside the mark from 1024 px (it was 768), so that six fit from 640 px.
- 2026-12-31 — a choice of the builder: **Compare with fewer than two companies chosen** shows the choice from the owner's list as the page itself; with fewer than two on the list
  it says so and leads there.

The list as an overview, and Compare's search (the owner's orders of 2026-12-30):

- 2026-12-31 — **the owner's word: Compare is no longer held to the companies on the site** (this replaces "only companies on the site" of REQ-2614 and AC-2614, and of T8; for peers
  the same word holds and is built later). He chooses two to four companies with the site's one search field, those of his list first. One that is not on the site is
  read when he chooses it, by the same run and under the same checks as "Add", and must stand in the SEC's stored list. It is kept **for comparisons only**: in no list, count,
  filter or choice of another page; its own page opens, and one press "Add to my list", or "Add" on the list, puts it there without a new reading
  (`supabase/migrations/20261231000300_spec0026_comparison.sql`: `additions.for_comparison`, `list_marks`, `company_list.for_comparison`; all that is there stays on the list).
- 2026-12-31 — the owner's word: **twenty new companies a day**, of both kinds and those by hand together (it was ten). The number stands in `ingest/companies/job.py` and
  `web/lib/companies/ask.ts`; a test fails when they differ. The site counts those on their way too; two presses of one moment can both pass there, and the job, one run at a time, decides.
- 2026-12-31 — a choice of the builder: a wish for a comparison is stored while a run goes, and the next run waits for it at GitHub, so that several can be chosen one after another; "Add"
  still waits two minutes and for the last run. Compare looks again every 15 seconds for at most 15 minutes and then says so, with "Try again". An address with a company nobody asked for starts nothing.
- 2026-12-31 — **the list is an overview** (REQ-2625): a table from 1280 px, cards below it. The return on capital is the site's plain return on operating assets. The sector is the
  title of the company's playbook (from the SEC's industry code, or his choice); a bank or an insurer is its own. The price and the day's change are the last two stored closes, none older than
  ten days. Revenue is a column of its own with its five years. The group "Other" holds what does not report under US accounting rules.
- 2026-12-31 — **the country** is that of the business address in the SEC's record; another country of registration is said beside it. The codes of `ingest/companies/sec.py` `country_of`
  are from memory: a foreign one counts only when the record's own words name the same country, else the page says "not known yet". Not verified against a real record. A company that was
  there before gets its country with its next reading (`refresh`). A flag stands only where the site has one.
- 2026-12-31 — **the quarters, the figures only** (the owner's order of that day, D-761 point 2; branch `companies-periods`, no page yet). The stored figures already held every
  period of every quarterly report; new is what is made of them (`ingest/companies/quarters.py`) and a table for it, `companies.quarters` with the view `quarters_current`
  (migration 20261231000400, only adds, waits for its review). A quarter of the income statement is the three months as reported; the fourth quarter (the year less nine months) and a
  quarter's cash flow (from the year to date) say "calculated", and are empty with the reason when either amount was restated later, the two are read in different ways, or the reported
  quarters miss the year to date by more than two units of rounding; a count of shares is never subtracted. Choices made for the owner: (1) which measures use the last twelve months
  is decided by the definition, not a list: every measure that sets an amount over a period against one at a day, or holds a yearly rate (`Registry.over_a_quarter`) — so also the market
  multiples and inventory against revenue, beside the returns and debt against profit; interest cover and cash against profit, being period against period, are of the quarter; (2) strict
  on restatements: both amounts restated together still leave the quarter empty, because the figures cannot prove they are of one version; (3) Compare matches each other company to the
  FIRST company's quarter ends (nearest, at most 45 days, one to one), so two of the others may be further apart from each other; (4) only the newest closing price is stored, so a
  measure with a price stands at the newest quarter alone; (5) no quarters by segment. Not verified: anything on real companies' printed reports
  ([[companies-quarters-comparison]] says how it is to be done); the database tests, which run on GitHub only. SPEC-0026 has no requirement number for this yet.
- 2026-12-31 — **the quarters, the repairs of the review** (two cases gave a wrong figure). A calculated quarter is now empty when the report that gives the larger amount recasts
  the same line of the year before, or when an earlier quarter of the year was restated; where that report repeats no earlier-reported amount (the first stored year) the figure's note
  says that the version cannot be told. So a year whose prior year was restated for any cause loses its calculated quarters of that line: strict on purpose. An item named only for the
  year to date is the quarter's only where a stored report covers the earlier part of the year without it, and says so in its note; that case (an impairment named in the annual
  report alone) is the owner's to look at once more. A reported quarter is held against the year to date: within two units of rounding a note, beyond it the failed check "the reported
  quarters add up to the year to date" at the figure. Quarters of up to seventeen weeks are quarters and say their weeks; "twelve months ended" begins no year; after a year cut short
  the quarters keep their own year and say "transition period"; a quarter after an absent one names the missing days in its note; interest cover uses the twelve months
  (`registry.DEBT_AGAINST_PROFIT`); a fault while the quarters are made leaves the company stored without them, said in its reading and counted in the log, and the run ends red.
- 2026-12-31 — **the quarters, the pages** (the same order, point 2; branch `companies-periods-page`). One switch, "Annual", "Quarterly", "Last 12 months", on a company's page and
  in Compare, kept in the address (`period=year`, `quarter`, `twelve`). It holds for every company and every figure on the screen, and every column names the day its period ended. The
  quarters are matched in Compare by `match` of `web/lib/companies/quarters.ts`, the same as the job's; `tests/fixtures/companies_quarters_match.json` holds both to one list of cases.
  Choices made for the owner: (1) Annual no longer has the column of the last twelve months beside the years, and its large figures, sentences and price measures stand on the last
  fiscal year; (2) the charts, the segments, Peers, the summary and the list of checks stay in Annual, and the other two views say so in one line with the way there; (3) on a phone the
  quarters open at the newest, at the right, and the measure's name stays while the table moves; (4) Compare shows the newest quarter first, then "Quarter beside quarter", one table a
  measure, with the day under each figure, and its heading names the company whose quarters lead; (5) a figure of a quarter that rests on a failed check carries † on the company's page
  and is empty in Compare, as for years; (6) a count of shares has a row and no growth. Not verified: real companies (the pages were seen on two invented ones), and the live database.
- 2026-12-31 — **the quarters beside three companies' printed reports: 208 of 208 figures agree** ([[companies-quarters-comparison]]). One repair came of it: the unit of rounding is
  read from the amounts themselves, for Microsoft's notes round to tenths of a billion. An empty quarter that the job would not calculate says "not calculated" on the page, not "not published".
- 2026-12-31 — **peers for every company** (D-761 point 3; REQ-2613): the job proposes them from all companies of the SEC's stored list, by code (`ingest/companies/peers.py`;
  migration `20261231000500`: `filers`, `peer_proposals`, `peer_choices`), in the order named competitor, same industry code, similar size, each with one reason. "Same code, far other size",
  "only the wide group" and "only the size" are marked "weak match" and fill a list to four, never further. His word on a peer (confirmed, added, removed) lies over every later proposal
  (`web/lib/companies/peer-set.ts`); his sets of before count as confirmed. Until a company has a proposal its page shows the block of before; that path can go once the first run has been looked at.
- 2026-12-31 — choices of the builder: size is the year's revenue from the SEC's "frames" (six questions a run); similar is up to 25 times, or 3 times when only the size speaks. No file read here
  holds the industry codes of all companies, so the job asks the records of at most 400 companies a day, the nearest in size first, until each company has eight good peers. The SEC's quarterly
  data sets may hold all codes in one file: not opened, a later saving. A bank's peers are stored, but its page has no Peers block yet.
- 2026-12-31 — **not verified:** the form of a frame's address and its fields are from memory; no real list, frame or proposal has been looked at; the database tests run on GitHub only.
- 2026-12-31 — **competitors named in the annual report** (`ingest/companies/competitors.py`) need an address the job may not ask: the report's main file. Today no peer comes from there. The mode
  `prove_peers` of `companies.yml` (`ingest/companies/prove_peers.py`, no database) reads the ten companies' reports and frames; the names and quotes stand in its `peers.json`. After it has been
  looked at, the address goes into `sec.ALLOWED` and the job hands the finds to `propose`.
- 2026-12-31 — **Peers, the proof on real reports (run 52882865846) and what came of it.** The frames answer; all ten are in them. Of the ten annual reports Nvidia (in a list), Boeing (General Dynamics, Lockheed Martin,
  Northrop Grumman, RTX) and Meta (Apple, Google) name competitors of the SEC's list; the other seven name nobody, so their peers rest on industry code and size. Four finds were no companies
  ("DoW", "Premium", "Cosmos", "CSP"): a single word now counts only right behind the words that say who competes, or beside another company. The job looks through each annual report once (the address
  `peers.REPORT` is given to its reader), asks up to 1,500 industry codes a day, so that one run knows them all, says the year of a peer's revenue, and ends as a fault when no frame can be used.
  Known and left: a company whose code changes so that nothing is found keeps its old set; the owner's removals beyond the twelve stored are not filled up.

The daily update (the owner's order of 2026-12-31, D-758 A6; his yes covers a daily schedule for this job only):

- 2026-12-31 — **once a day at 10:20 UTC (14:20 in Tbilisi) the job asks the SEC of each company on the list whether it has a new report, and reads only those** (branch
  `companies-daily-check`; for the mode `check` alone this replaces "started by hand only"). One request a company, its record; code compares the SEC's numbers of its annual and
  quarterly reports, amendments, 10-KT and the foreign annual forms too, with those the stored reading rests on (`ingest/companies/daily.py`). A new one: the usual reading, in one
  transaction with the row of the check (`companies.report_checks`, migration 20261231000600, only adds). An answered check moves the day of the last check; a failed one is only
  counted in the log. After a refusal of the SEC those left keep their day and are asked first the next day; the one that was refused gets a line and is asked last. Companies read for a comparison only are left out, so the job may now read
  that mark (`additions.for_comparison`, `list_marks.company_id`), not who made it.
  Choices of the builder: (1) **a report too many is read rather than one missed**: of each kind every report filed since the newest one read counts as new, also one of the same day,
  and one that came late for thirty days; (2) when the SEC's figures do not hold the new report yet, nothing is read, the page says "its figures are not there yet", and every check asks
  again (two requests). An amendment that never brings figures is asked for in this way until the next report of its kind is read, and the page says so all that time; (3) a bank has no
  stored report and is read again once for each new one, for its name and kind only; (4) a run by hand of the mode `read` does not move the day of the last check; (5) the check reads no
  waiting wish, so a choice in Compare no longer counts a waiting check as the run that will read it.
  Not verified: the SEC's real records (the names of the fields are from memory; `prove.annuals` reads the same ones) and GitHub's schedule itself (it may start late).
- 2026-12-31 — **the daily check after its two reviews:** a company the SEC cannot answer for no longer keeps the others from being checked; a new annual report whose own file cannot be
  read is not stored without its segments, it is tried again the next day; every run waits for its turn (`queue: max`, read on GitHub's page that day: "Up to 100 jobs or workflow runs can be
  `pending`"), so a check never takes the place of a reading the owner asked for; the public log gives one count for all good ends, for the number of new reports a day would tell over time
  who is on the list. Known and left: a check proposes no new peers; how long a check runs is still a weak hint of how much was read.
- 2027-01-01 — **the page works out the figures made with a price again, with the newest stored close** (the owner's order D-783, decided by the main session): a stored row keeps
  the close of the day the company was last read, so `web/lib/companies/reprice.ts` evaluates the definition's own stored `expression` (`formula.ts`) with the newest close of the
  ticker (`newest-close.ts`) for the newest periods. This departs from "the page calculates nothing": the definition and its expression stay the job's, the stored value is the proof
  (a row is worked out again only if its own close gives its stored value), and no job or workflow was to change just before the freeze. A row that is empty stays empty.
