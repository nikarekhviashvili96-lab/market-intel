---
id: PLAN-0019
type: plan
title: Companies, stage 3 — build plan for SPEC-0028 (what a company is; companies outside the SEC; banks' measures and page; banks' valuation; Compare; the PDF way last)
status: draft
created: 2026-12-31
updated: 2027-01-02
spec: "[[SPEC-0028-companies-stage-3-other-banks-pdf]]"
adrs:
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
  - "[[ADR-0120-valuation-is-calculated-by-python-beside-the-site]]"
  - "[[ADR-0121-what-the-owner-may-confirm-on-a-company]]"
---

# PLAN-0019: Companies, stage 3 — Other, banks, PDF

**A draft for the owner.** It cannot be approved before `/approve spec 0028`. Nothing is built before `/approve adr 0121` and
`/approve plan 0019`.

**The owner, 1 January 2027, about 14:00:** "STAGE 3 STARTS TODAY, not on 4 January." And: "After my approval build on branches
at once, also during the freeze. Nothing is merged before I have seen the issue of 3 January; then one by one, in an order you
prepare so that the branches do not collide." So, from the hour of his three approvals: every step is built on a branch of its
own, also during the freeze; nothing of this plan is merged, and no migration of it is applied anywhere, before he has seen the
newsletter of 3 January 2027; after that the branches are merged one by one in the order of §1, "One order".

**No branch of any kind is merged after 16:00 Tbilisi time on 1 January 2027 before he has seen the issue of 3 January:** not of
this plan, and not of the work that stands before it.

**The order of building** (his order of 1 January, 14:00, with D-785, D-786 and D-788): the fallbacks; the kept valuations; the
moving river; the fresh look at the ten companies with the eight other companies; then stage 3 from the top of "One order". A
step that waits for him does not hold up the next one.

**"Deep analysis" and the investment memo are built on branches since his decision of 2 January (D-807);** their tasks and their place, between the page of the views and T4, stand in §2b.
**Monte Carlo and the peer analyst are not:** they stand there too, marked "not approved, decided separately"; no task of the order waits for one of them.

**The owner, 2 January 2027 (D-804), changes the order:** what a company is, then foreign companies at the SEC; then US banks: the engine, the
page, the valuation; then Europe and the UK, with Lion Finance and TBC Bank at their end; then the rest as before, Korea and the PDF upload
last. Nothing waits for Lion Finance any more. His words, the test companies and what replaces Lion Finance in each check stand in the
specification, "What the owner changed on 2 January 2027". Before T1 and T2a are built, the figures of the eight test companies are
compared with their printed reports (T0, part d) and the differences are shown to him.

## 1. Approach

Kept valuations come first, by the owner's order of 1 January 2027 (D-788): "ORDER: right after the fallbacks, before the moving
river." Then two proofs, because two things are not known: which figures of US banks the SEC's data holds, and whether the
source for "Other" can be read every night without breaking off. Then what every part rests on: the kind and the countries of
a company. Then the sources in his order (answer 1): "the foreign companies that report to the SEC first, then Europe and the UK
with Lion Finance, then the rest. Korea: yes, later." Since 2 January the US banks come between the two: their figures come from the SEC as
well, so nothing of them waits for filings.xbrl.org. The banks' valuation is built like stage 2's: the engine alone first, proved by the equality of dividends and residual income, the
page after it. "The PDF upload comes last" (answer 6).

ADR-0119 already holds the ways in, the tables and the one deletion, ADR-0120 where a valuation is calculated. What the owner
may confirm and correct on the site is more than ADR-0119 lists: [[ADR-0121-what-the-owner-may-confirm-on-a-company]] adds it.
The model session that reads a PDF gets its own record before T7, as ADR-0119, point 5 asks.

### What today changed beside this plan (1 January 2027)

- **The newest stored close is one function,** `web/lib/companies/newest-close.ts`, on main since today (#434). The library of
  kept valuations (T9c), the banks' valuation on the page (T5) and Compare (T6) read "today's price" through it and nowhere else.
- **Every input of the valuation gets a suggestion** (D-785, on a branch, waits for the owner's yes), with the exception of a
  bank, "whose method comes later". Stage 3 is that method: T4 gives each input of a bank its suggestion, and closes the gaps
  that the specification's §4c names, in D-785's fixed order and with its sentence beside the field. D-785's branch touches
  the rules of the suggestions and their settings; T4 and T9b are merged after it, or after the owner has said no to it.
- **The branch `saved-valuations` exists** (commit 4e803957), ten commits ahead of main. Checked with git on 1 January 2027: its
  first five (the cash river on the company's page, "Money flow", "Save as PDF" and their repairs: 4cbb5c8b, d7423930, 475361f7,
  1cd59215, aaf02695) are **on main already by content**, through #424, #426 and #427; of their files only
  `web/lib/companies/cash-river.ts` and `web/e2e/companies-lab-print.spec.ts` still differ from main, by a few lines that main
  has changed since. Its last five (fad470f3, d8724c2e, c51a012d, 354a55f0, 4e803957) are "Save my case" with inputs only and
  a migration that is applied nowhere; none of that is on main. **So the kept valuations are carried alone onto a fresh branch
  from main:** the files of those five commits, nothing of the river or the print, and the old branch is left as it is. The
  owner named the branch `saved-valuations`; the fresh one takes that name only if he says the old one may go, else a name
  beside it, and he is told which.

### What fits, said honestly

**The dates of the draft no longer frame this plan.** The draft of 31 December reckoned with a start on 3 to 4 January and with
the owner's dates of 30 December (a and b until 7 January, c until the 10th, checks until the 12th). His answer moves the start
to the day of his approval, adds the kept valuations in front and sets the three parts of §2b aside. He has named no new dates,
and this plan invents none. What it can say:

**What we know from last week.** One piece is one builder's run of 35 to 80 minutes, one or two reviews, usually one round of
repairs, and 22 to 30 minutes of GitHub's check: about three hours until it could be merged. Two run side by side. How many the
smaller plan carries a day was not measured; this plan reckons with **three a day**. That is an assumption, not a fact.

**The sum of what is approved with this plan,** in such pieces: T9 four, T0 one, T1 two, T2a two, T2 three, T3 two, T4 two,
T5 two, T6 one, T6a one, T13 one, T10 two, T11 three, T12 one, T2b one, T16 one, T7 three or four: **32 or 33 pieces,** so about
eleven days of building at three a day (**assumption**). Until the issue of 3 January is seen, all of it waits on branches; the
merging afterwards is one by one, each with GitHub's check of 22 to 30 minutes and a look at the site, so a day merges fewer
than it builds. Not in the sum: §2b (about 21 pieces by the draft's estimate), the fallbacks and the moving river of today's
orders, the first Saturday letter (PLAN-0011).

**What stays empty until the last place is built:** CET1 and non-performing loans of Lion Finance and of the other banks outside the
US, and any company that no source covers.

### One order

This is the only order in this plan. **Built from the top; merged in this order, one by one,** and none before the owner has
seen the issue of 3 January. A place may be *built* before the place above it is merged, on a branch of its own, unless the
last column says that it must wait. **Nothing the owner ordered is cut without his word** ("If time is short", below).

The list begins with the work that stands before this plan. The rows A, C and D are not this plan's tasks; they are here
because their branches touch the same files and are merged in the same row of merges.

| Place | Task | What | Files it touches | Stands on | Must wait for a merge? |
|---|---|---|---|---|---|
| A | D-785 | The fallbacks: a suggestion for every input of the valuation. **Waits for the owner's yes to its rules** | `ingest/valuation_inputs/rules.py`, `settings.json`, the request's fields, `web/lib/companies/valuation-inputs.ts` | main | no; it is the first merge, or none if he says no |
| 1 | T9a | Kept valuations (D-788): the tables, the access, the deletion | `supabase/migrations/…_saved_valuations.sql` (carried onto the fresh branch and rewritten there, applied nowhere), `tests/db/test_companies_kept_valuations.py` | main | no. A fresh branch from main |
| 2 | T9b | Keeping the whole result at "Generate" and "Save my case"; "the same"; the form's version | `web/lib/companies/saved-valuations.ts`, `saved-load.ts`, `web/app/companies/saved-actions.ts`, `web/app/api/companies/valuation/route.ts`, `ingest/valuation/lab.py` | T9a | same branch; **merged after row A,** which changes what a request holds |
| 3 | T9c | The library, the opened kept valuation, the card, the print of a kept one, rename and delete | the Valuation tab's page and `web/app/companies/lab/`, `CompanyView.tsx`, `web/lib/companies/lab-paper.ts`, `list.ts` | T9b | same branch |
| 4 | T9d | "Renew" and the comparison | `ingest/valuation/lab.py`, `ingest/valuation/engine.py`, `web/app/companies/lab/`, `tests/test_valuation_renew.py` | T9b, T9c | same branch |
| C | D-783 C | The moving river | `web/lib/companies/cash-river.ts`, `web/app/companies/CashRiver.tsx`, `web/app/globals.css` | main | no |
| D | D-784, D-786 | The fresh look at the ten companies, with the eight other companies by the proof way that stores nothing: a table of faults by cause. Repairs that follow from it are branches of their own | none by itself; its repairs are named when the table is there | rows A and C | **yes, row A** (it tests the fallbacks) |
| 5 | T0 | The proofs: (a) US banks before place 8; (c) the source of Europe and the UK before place 11; (b) the exchange rates, before place 12; (d) the eight test companies against print, before place 6 | one new workflow file, `docs/domain/` | main | no; part (c) waits for the secret |
| 6 | T1 | What a company is | a migration, `ingest/companies/industries.py`, `registry.py`, `listings.py`, `web/lib/companies/search.ts`, `list.ts`, `CompanyList.tsx`, `AddCompany.tsx` | main | `list.ts`: **after place 3** |
| 7 | T2a | The door and foreign companies at the SEC | `ingest/companies/sec.py`, `figures.py`, `store.py`, a new folder for the sources, a new IFRS mapping file beside `us_gaap.json`, `web/lib/companies/load.ts` | T1 | **yes, T1** (the kind and the countries are columns it writes) |
| 8 | T4 | The banks' engine, alone | a new module in `ingest/valuation/`, the bank's rules in `ingest/valuation_inputs/` (`rules.py`, `settings.json`), `tests/test_valuation_banks.py` | main | **after row A** (`rules.py`, `settings.json`), and after the owner's yes to the rules for a bank's return and growth of loans when its own years give nothing (the table below); built meanwhile |
| 9 | T3 | The banks' measures and page, proved on JPMorgan Chase and M&T Bank | `ingest/companies/measures.py`, `measures.json`, `playbooks/`, `web/lib/companies/playbooks`, `CompanyView.tsx` | T1, T0 (a) | **yes, place 6**; `CompanyView.tsx`: after place 3 |
| 10 | T5 | The banks' valuation on the page | `web/app/companies/lab/`, `web/lib/companies/valuation.ts`, `valuation-inputs.ts`, `valuation-service.ts`, the valuation's route | T3, T4, T9 | **yes: places 4, 8 and 9** |
| 11 | T2 | filings.xbrl.org: Europe and the UK, proved on four large companies and one large European bank; then Lion Finance and TBC Bank | a new module behind the door, the IFRS mapping file, `.github/workflows/companies.yml`, a migration for the confirmed own-name lines | T2a, T3, T5 | **yes, place 7** (the door and the mapping file), **place 9** (a bank's page) **and place 10** (BNP Paribas's valuation) |
| 12 | T6 | Compare and peers for unlike companies | `web/lib/companies/compare.ts`, `peers.ts`, `web/app/companies/compare/`, the rates (`ingest/ecb.py`; a migration only if T0 (b) finds no stored rates) | T3, T2 | yes, places 9 and 11 |
| 13 | T6a | Peers from the whole world | `web/lib/companies/peers.ts`, `peer-set.ts`, `ingest/companies/peer_score.py`, `tests/db/test_companies_peers.py` | T2a, T6 | **yes, place 12** (`peers.ts`) |
| 14 | T13 | "How it works", for "Calculation" | a new module beside `ingest/valuation/`, one kept file in `web/lib/`, `web/app/companies/lab/` | main | after place 10 (the lab's files) |
| 15 | T10 | The cash river on the company's page: only what the river on main (#424 to #427) and row C leave of REQ-2849; if they leave nothing, this place is ticked with that finding and no branch | `web/lib/companies/cash-river.ts`, `web/app/companies/CashRiver.tsx` | row C | **yes, row C** (the same two files) |
| 16 | T11 | "Multiples", "Money flow", the methods' own workings | `ingest/valuation_inputs/beside.py`, `web/app/companies/lab/` | T10 | yes, places 14 and 15 |
| 17 | T12 | The whole valuation as PDF | `web/lib/companies/lab-paper.ts`, `web/app/companies/lab/on-paper.ts` | T11, T9c | yes, place 16 |
| 18 | T2b | Korea's database | one new module behind the door | T2a | no; waits for the owner's key |
| 19 | T16 | The round for looks, with the owner | `web/app/companies/lab/`, `web/app/globals.css` | everything of the lab above | yes, all lab places |
| 20 | T7 | The PDF upload | a migration, a new workflow file, a new module behind the door, a private storage place | T2a, its decision record | **yes: the owner's approval of that record** |

The files are named from what lies in the repository on 1 January 2027; a builder's first act in each task is to list the
files it will change, and a task that finds a file of an unmerged earlier place among them stops and says so.

**The order of building** is the table's, from the top: row A, places 1 to 4, row C, row D, then place 5 and on. Two builders
work at one time at most. Beside the place whose turn it is, a second builder may take the next place that touches none of its
files and waits for no merge: T0, T1 and T4 are such places. T2a, T3, T5 and T2 are built on branches that start from the branch of
the place they stand on, and are merged after it.

**If time is short: the one list of what could be left out.** This is the only such list; the specification points here.
**Nothing the owner ordered is cut without his word.** When a place cannot be finished, it is not dropped: he is told what is
missing and what it costs, and asked. The order in which he would be asked, first to last:

1. the PDF upload (place 20), whole: "The PDF upload comes last";
2. the round for looks (place 19);
3. Korea's database (place 18): "Korea: yes, later";
4. inside T11, "Money flow" in the lab;
5. inside T5, what the price implies for banks, then the slider for a lasting advantage;
6. inside T2, the companies beyond the five of its proof, Lion Finance and TBC Bank;
7. inside T10, the river's movement and "Play" (the still picture and the table stay).

Never asked for, because never left out: anything of T9 (his order names each of its six points); the comparison with printed
figures; the audit checks; the equality tests of the engines; both reviews; the test of the deletion of an uploaded PDF; the
check of every number and quote; the test that the river adds up at every point; the test that keeps "How it works" true; the
tests that a kept valuation cannot be changed and that the parts of a comparison add up exactly; a suggestion for every input
of a bank.

**Moving is not cutting.** A place that is not ready when its turn to merge comes is merged later, in its rank among what is
ready.

### The migrations, in their order

Each only adds. **None is applied to any database before its branch is merged,** and then by the workflow that applies
migrations from main, as today; a branch proves its migration on the test database of GitHub's check alone.

| Order | Task | What it adds | Note |
|---|---|---|---|
| 1 | T9a | the kept valuations, their names, the function that deletes one | the old branch's file `20270101000100_spec0027_saved_valuations.sql` was applied nowhere; it is carried onto the fresh branch and rewritten there. The new table asks for the owner's yes after the security review (SPEC-0027 REQ-2729) |
| 2 | T1 | kind, registered and main country, with the owner's confirmations | before every other of stage 3 |
| 3 | T2 | the owner's confirmation of a company's own-name lines | after 2 |
| 4 | T6 | stored exchange rates, **only if** the proof T0 (b) finds none | after 2 |
| 5 | T7 | the uploads and what was read from them | last |

A migration's file is named with the time at which its branch is made ready to merge, so that the names sort in the order of
merging; if two were named out of that order, the later one is renamed before its merge, not after.

### What waits for the owner, when exactly, and what goes on meanwhile

| What he does | The exact moment | What goes on meanwhile |
|---|---|---|
| `/approve spec 0028`, `/approve adr 0121`, `/approve plan 0019` | now; nothing is built before | the fallbacks and the moving river of today's orders, which are not this plan's |
| He looks at the issue of 3 January | before the first merge of any branch after 16:00 of 1 January | every row and place is built and reviewed on its branch |
| His yes to the rules of the fallbacks (D-785), with the table of the ten companies | before row A is merged | places 1 to 4 are built from main; T9b and T4 are merged after row A |
| **His yes to two rules that D-785 must give for a bank:** what stands in for the return on tangible equity, and what for the growth of loans, when the bank's own years give nothing usable (the industry's average, then the market's, each marked "Weak"), and whether Bear and Bull are then made around the stand-in | before T4 is merged (place 8). The rules are proposed to him in one table with D-785's, or in one of their own when T4's engine stands | T4 is built and reviewed meanwhile with the gaps named on the page; T0, T1, T2a, T3 and T2 go on |
| The contact address for filings.xbrl.org as a secret (answer 2), **if** the SEC's job does not hold it in a form the new job can use; set by him on GitHub, never in the chat | before T0 (c), the first request of a job to that source | T0 (a) and (b), T1, T2a, T4, T9 |
| His yes to the new table of kept valuations, after its security review | before T9's branch is merged | T0, T1, T4 |
| His confirmation of a company's main country (answer 3: "confirmed by me once"), on the company's page | in T1, when the table of AC-2806 is shown to him; for each company once, when it is added. Lion Finance alone is confirmed by his approval of the specification (REQ-2807) | nothing is held up: until his press the proposed country is shown and used, marked "not confirmed yet" at the field and at a bank's value (AC-2859) |
| **His yes to the test companies** and to the differences from their printed reports (D-804, point 4) | before T1 and T2a are built | the page of the views; T4 |
| His confirmation of own-name lines (BNP Paribas, then Lion Finance: customer loans, cost of risk) | in T2, when the figures stand beside the printed ones | everything that does not need the line |
| His choice of 0.76 or 1.0 as the Base of a bank outside the US: **set aside** (D-804) | when he wishes; until then 0.76 is Base and 1.0 stands beside it | everything; his choice is one setting changed afterwards |
| A source for the rates of the lari | before Lion Finance and TBC Bank get a value; until then the page says so | everything |
| The key of Korea's OpenDART, registered by him and set as a secret | before T2b | every place above and below it |
| The round for looks | in T16 | T7's decision record |
| A decision record on the session that reads PDFs; a private storage place; the first automatic deletion; his word whether that session waits for his reading of the first Research report | before T7 | nothing: it is the last place |
| The intent, when it is next reopened: its line "any deletion of data other than the automatic deletion of uploaded PDFs" gets the owner's own deletion of a kept valuation beside it (D-788 point 5; the specification's §3 and ADR-0121 point 11 carry the difference until then); the SARAS way in; for §2b, the committee and a view on the price | not urgent; he knows of the deletion before he approves (the head of the specification) | everything |

## 2. Tasks

Each task writes its failing test first, is one pull request, is merged on green after its review and in its place of the one
order. No task installs a package. Everything that calculates or maps is built and reviewed by the strongest model, the rest by
the second.

- [ ] T9 — **Kept valuations: a dated library** (the owner's order D-788 and his answer 7). One branch, fresh from main, onto
  which the "Save my case" files of the old branch `saved-valuations` are carried alone (§1); four steps, each reviewed before
  the next, merged after he has seen the issue of 3 January and has said yes to the table. (REQ-2846, REQ-2847, REQ-2856 to
  REQ-2862; AC-2843, AC-2852 to AC-2858)
  - T9a — the tables by a migration that only adds: the result's row that nobody can change; the names apart; the one
    function by which the owner deletes his own; the fingerprint that refuses "the same" twice. No limit on how many are kept.
    Security review.
  - T9b — a row at "Generate" and at "Save my case" with a name; nothing at a slider's move; nothing when "Generate" fails;
    the whole result with the request and the version of its form; a kept sample of the form with the test that guards it.
    The size of the first real rows is measured in the database and written into the specification's §4j.
  - T9c — the library on the Valuation tab and the same list in a company's lab, with the space the kept valuations take and
    the warning from the stated level of the database's limit; the opened kept valuation with its line of two dates, which
    calls no service; the card; rename; delete with one question; "Save as PDF" of a kept one; the shown fault when a
    valuation could not be kept.
  - T9d — "Renew" and the comparison: the engine's path of five steps (rules; price; report; rates and market tables; his
    inputs), the list that gives every field of the request one step, the peers beside the sum, and the exact sum, by the strongest model, with a
    correctness review by a session that did not write it; a typed value that no longer fits.

  — verify: `tests/db/test_companies_kept_valuations.py`, `tests/test_valuation_renew.py`,
  `web/tests/companies-valuation-card.test.tsx`, `web/tests/companies-valuation-library.test.tsx`,
  `web/tests/companies-valuation-kept.test.tsx`, `web/e2e/companies-valuation-library.spec.ts`,
  `web/e2e/companies-valuation-kept.spec.ts`, `web/e2e/companies-valuation-renew.spec.ts`; the owner opens a kept valuation
  after the price has changed
- [ ] T0 — **The proofs.** (a) Two or three US banks from the SEC (one large, one regional): which names exist for
  net interest income, interest-earning assets, deposits, loans, credit losses, CET1 and non-accrual loans, in the figures
  service and in the report's own data file. The two are JPMorgan Chase and M&T Bank. The same is asked of HSBC and Santander, and
  whether their assets by country are there. (b) Are the exchange rates that Compare needs stored already: yen, Taiwan dollar, krone, yuan,
  Canadian dollar, euro, pound? The lari's interest rate is **set aside on 2 January 2027**; Lion's London close is looked up in T2.
  (c) LVMH, Inditex, Volvo, Tesco and BNP Paribas from filings.xbrl.org at the site's own pace, with the contact address from the
  secret: does the job get through? Lion Finance and TBC Bank are opened with them. (d) The eight test
  companies' last year as the SEC's data gives it, read by a script that stores nothing on the site, beside the printed reports typed in by
  somebody who has not seen our side; the table of differences goes to the owner. Toyota's year to March 2026 and TSMC's 2025 are not in the
  SEC's figures service, only in the data file of the report itself, and that server answers only a reader who names a contact: the job on
  GitHub reads them, with the contact from its secret. The findings go into `docs/domain/`. If (a)
  finds no loans or no deposits, the owner is told before T3 is begun. (REQ-2802, REQ-2808) — verify: the
  two logs, the domain note
- [ ] T1 — **What a company is.** Group, both countries, sector, currency, rules, kind; the evidence beside each; confirm and
  correct; the main country by the largest share of assets, confirmed by the owner once; the repair of "every code with 60 is
  a bank"; Visa as a payment network; insurers "comes later"; the suggestions.
  A migration that only adds. (REQ-2801, REQ-2806, REQ-2807, REQ-2815; AC-2801, AC-2806, AC-2807, AC-2815) — verify: `tests/test_companies_kind.py`, the
  table of AC-2806 seen by the owner
- [ ] T2a — **The door and the first module: foreign companies at the SEC** (20-F, 40-F), the first source of "Other" by the
  owner's answer 1. The SEC's reader is there already; new are the IFRS names, the currencies and annual figures only. After T1. The part of AC-2830 on Peers and Compare is T6a's. With it: how many shares one depositary share stands for, read from the filing (D-808), and the newest year
  from the report's own data file where the service has only its cover. (REQ-2831 to REQ-2833, REQ-2863, REQ-2864; AC-2830 to AC-2832, AC-2860, AC-2861) —
  verify: `tests/test_companies_door.py`, `tests/test_companies_foreign.py`; Toyota, SAP, TSMC, Novo Nordisk, Alibaba and Canadian National against print, every difference explained
- [ ] T2 — **The second source, filings.xbrl.org: Europe and the UK; then Lion Finance and TBC Bank.** After T2a and the US banks. The reader with the contact
  address from the secret, the choice among several reports, the IFRS mapping file, the owner's
  confirmation of own-name lines, the checks, the page's sentence on what is missing. The pound's inflation target is read with its source; BNP
  Paribas is valued, with the value at a beta of 1.0 beside Base (AC-2809). (REQ-2802 to REQ-2805, REQ-2814,
  REQ-2816; AC-2802 to AC-2805, AC-2814) — verify: `tests/test_companies_other.py`; the comparison with five printed reports (LVMH, Inditex, Volvo, Tesco, BNP Paribas); Lion Finance and TBC Bank with figures, page and the sentence that there is no valuation yet
- [ ] T2b — **A country's official database**: Korea first ("Korea: yes, later"), when the owner has the key. One module, no change elsewhere. (REQ-2831, REQ-2832) — verify:
  `tests/test_companies_korea.py`; Samsung against print
- [ ] T3 — **The banks' measures and page**, US banks first. After T1 and T0 (a); it does not wait for T2. CET1, risk-weighted assets and the requirement from the report's data file, then FR Y-9C if a job may read it; loans with their parts; the full provision; both kinds of intangibles (D-808). (REQ-2808, REQ-2865; AC-2808, AC-2862) — verify: `tests/test_companies_banks.py`; hand-worked cases;
  JPMorgan Chase and M&T Bank against print
- [ ] T4 — **The banks' engine, alone.** Residual income in the currency of the bank's accounts, dividends beside it, the
  return falling to the cost of equity by year ten; the cost of equity with beta 0.76 as Base and as a driver, the second value
  at a beta of 1.0 for a bank outside the US, the countries' risk weighed by assets with "other" at the main country's premium;
  Bear, Base and Bull; warnings; no value where the currency's interest rate has no source (the lari). The euro's inflation target is read with its
  source here, for Santander's check. **A suggestion for every input,** from where the specification's §4c says, and a written rule
  for each gap named there before the task is called finished. Its formulas are worked a second time by somebody who has not
  seen the code. (REQ-2809, REQ-2810; AC-2809, AC-2810) — verify: `tests/test_valuation_banks.py`
- [ ] T5 — **The banks' valuation on the page**, with the working and the sliders, beta among them, and for a bank outside the
  US the value at 1.0 beside Base with what it does to the value; an unconfirmed main country marked at the field and at the value. Waits for T3, T4 and T9. (REQ-2806, REQ-2809, REQ-2810, REQ-2853; AC-2809, AC-2848, AC-2859) — verify:
  `web/e2e/companies-banks.spec.ts`; the owner reads JPMorgan Chase and M&T Bank before it is called finished; BNP Paribas follows in T2
- [ ] T6 — **Compare and peers.** Banks with banks; the line for unlike rules, currencies and kinds; money amounts in US
  dollars; the group filter. (REQ-2811; AC-2811) — verify: `web/tests/companies-compare-kinds.test.tsx`
- [ ] T6a — **Peers from the whole world**: country, exchange, currency and rules at each; "figures come later"; one currency in Compare; confirmed peers stay. After T2a and T6; the rule of REQ-2838 too, if its branch missed the freeze.
  (REQ-2811, REQ-2834, REQ-2835, REQ-2837, REQ-2838; AC-2811, AC-2830, AC-2833, AC-2835, AC-2836) — verify: `web/tests/companies-peers-world.test.tsx`, `tests/db/test_companies_peers.py`
- [ ] T7 — **Way in (c), the PDF, last.** The decision record on the closed session that reads it first, for the owner's approval; private storage; the reading with page and quote in a closed session; the checks by code of every number; the confirmation page; the deletion.
  Security review before anything is uploaded; the first upload is the owner's. (REQ-2812 to REQ-2814; AC-2812 to AC-2814) —
  verify: `tests/test_companies_pdf.py`, `tests/db/test_companies_upload_deletion.py`
- [ ] T10 — **The cash river on the company's page:** what is left after the river that is live and today's "moving river".
  The amounts and their sums in code, with the test of every point; the drawing, the table, "Play" and pause, less motion, the
  upright form for a phone. The label "Costs and timing"; "Where the cash went" stays (answer 9). (REQ-2849; AC-2845) — verify:
  `tests/test_companies_cash_river.py`, `web/e2e/companies-cash-river.spec.ts`; pictures, computer and phone, for the owner
- [ ] T11 — **"Multiples", "Money flow" and the methods' own workings in the lab;** three pull requests. (a) The view "Multiples" from what the
  engine gives already (`ingest/valuation_inputs/beside.py`), the company's own multiples of five years among it: they were built with the lab on
  31 December (REQ-2855), so only their table in this view is left. (b) Economic profit and "what the price implies" each with a working of
  their own. (c) "Money flow", the river's component a second time, after T10. The correctness review by a session that did not write it. (REQ-2848,
  REQ-2850, REQ-2854, REQ-2855; AC-2844, AC-2845, AC-2849, AC-2850) — verify: `tests/test_valuation_multiples_view.py`, `tests/test_valuation_beside.py`,
  `web/e2e/companies-lab-views.spec.ts`
- [ ] T12 — **The whole valuation as PDF.** The print form of the lab, as the company's page has it; what the branch
  `saved-valuations` holds of it already is taken over. After T11. (REQ-2852; AC-2847) — verify:
  `web/e2e/companies-lab-print.spec.ts`; the owner opens one PDF
- [ ] T13 — **"How it works" in the lab, for "Calculation".** The kept file made by code from the settings, the "i" button, the test that keeps them equal. It says that "Deep analysis" comes later. (REQ-2844; AC-2841) — verify: `tests/test_valuation_how.py`,
  `web/tests/valuation-how.test.tsx`
- [ ] T16 — **One round for looks and ease, with the owner,** after the lab works: the first screen's three answers at both sizes, then what the
  owner names. No figure changes. For a bank the lab's grey views come with T5. (REQ-2845, REQ-2853; AC-2842, AC-2848) — verify: pictures before and
  after, computer and phone; `web/e2e/companies-lab-first-screen.spec.ts`

## 2b. "Deep analysis" and the memo: to be built; Monte Carlo and the peer analyst: not yet

**The owner, 2 January 2027 (D-807):** "I decide now: YES, build both, on branches. Monte Carlo stays later. They start only when I press, and the
exam comes first, as written." And the place: "building B after the page of the views, before the bank engine."

**So T8 and T15 stand between the page of the views (SPEC-0029) and T4 (place 8), in this order:** T8a, T8b, T15a, T15b, T15c, T15d, then one trial on one company and after it the exam, each by his press, then T8c, T8d. What does not need the exam's
result is built before it, on made-up answers. The rule's cases for a bank (AC-2821) wait for the banks' engine, T4. **Building starts no agent,** and the first press waits for his word that he has read the first Research report.
T14 and T6b stay "not approved, decided separately": nothing of them is built.

- [ ] T6b — **[not approved, decided separately] The peer analyst**, by one press. Uses the closed session and the decision record of T8a, so it comes after it. Security review.
  (REQ-2836; AC-2834) — verify: `tests/test_companies_peer_analyst.py`; the owner reads the first answer
- [ ] T8 — **The investment memo, one page**, after PLAN-0018 T4 to T7; four pull requests. (REQ-2817 to REQ-2830; AC-2816 to AC-2829)
  - T8a — the decision record on the closed sessions, for the owner's approval; the method files with their licence.
  - T8b — everything code does, without any model: the text of the reports by page or section, the facts file, the rule for the starting point, the highest confidence, the check of numbers
    and quotes, the tables that only take new rows, "Out of date, because …". A migration that only adds.
  - T8c — the committee's sessions in the small form (the analyst's place is taken by T15's team), on made-up answers first; the workflow, started by the press alone. Security review.
  - T8d — the memo's page and its print, the list of memos, "Update memo", the memo's word beside the valuation. The whole form comes here if there is time, after its own exam.

  The first real memo is the owner's press, and it cannot be pressed before the exam of T15 is passed for the same form (the specification's
  REQ-2817); its usage is measured and written beside the estimate. — verify:
  `tests/test_companies_memo.py`, `tests/db/test_companies_memo_access.py`, `web/e2e/companies-memo.spec.ts`; the owner reads the first memo
- [ ] T14 — **[not approved, decided separately] Monte Carlo.** First the time for 10,000 draws on the hosting, the slowest of twenty calls, written here under "გადახრები" with its
  date. **At most 5 seconds: it is built,** the engine's part with its proofs, then the view. **Slower: it is not built,** and the same line says
  what it would need (a faster short path, or a calculation that runs beside the request). No form with fewer draws. On the laptop it was about
  1.7 seconds (the ordering session's measurement of 31 December 2026, not repeated). The correctness review by a session that did not write it. (REQ-2851; AC-2846) — verify:
  `tests/test_valuation_monte_carlo.py`; the measured time
- [ ] T15 — **"Deep analysis".** After T8a and T8b, before T8c; four pull requests.
  - T15a — the method files of the Source finder, the four analysts and the Senior reviewer, seven parts each, and the gate that reads them. The owner reads them
    before anything runs.
  - T15b — the exam: the list of six points with its written marks, the judge's method, where the result is stored, the switch that code sets
    from it. On made-up answers.
  - T15c — the filings with their exhibits by code; the Source finder with its checks of quotes; the sessions and the workflow, started by the press alone; refused and partial; the result kept. Security review.
  - T15d — the result in the lab: the column "Analysts", the page with the texts and the reviewer's findings, "Out of date, because …".

  Then **one trial** in the small form, by the owner's press, on the one company he names (about $6, an estimate): he reads the quality, the real cost is written here, and the exam's cost is reckoned again and told to him.

  Then the exam itself, in the small form first: the owner's press, three companies, the session's points and the owner's. One point below 8
  and nothing is switched on, and the plan says so here with the date. The usage of the first real analysis and of the exam is written here
  beside the estimates ($6 and $22.50). (REQ-2839 to REQ-2843; AC-2837 to AC-2840, AC-2851) — verify: `tests/test_companies_method_files.py`,
  `tests/test_companies_deep_analysis.py`, `tests/test_companies_exam.py`, `web/e2e/companies-deep-analysis.spec.ts`; the stored exam result

**What the draft reckoned for them** (estimates of 31 December; the costs are those of 2 January, and the place is the one above): T8a one piece, T8b two, T8c two,
T8d one; T15 seven; T14 two; T6b two. "Deep analysis" and the memo are one piece of work: the team of the specification's §4i
stands where the first draft had a single analyst's session, so T15 comes before T8c, and T8a's decision record and method files
are written once for both. The smallest form of the memo: the small form of the specification's §4d and §4i, about $7.50 of usage
at list prices for the analysis with its memo, against $11 (estimates). T6b and T14, if he decides for them, come behind place 19 and before the PDF upload; the owner's
condition of the intent (28 December 2026) holds for them: no agent of Companies runs before he has read the first Research report.

## 3. Gates, tests and evals

- Green before every merge: `bash .claude/hooks/py.sh tools/gates/gate.py`, and CI.
- Each hard rule gets its failing case in the same change (L-013): a bank asked for a DCF; EBITDA on a bank's page; an own-name
  line without confirmation; a year taken from the source's label; capital ratios of two banks added up; a dollar rate on lari
  profits; a bank's input without a suggestion; a quote that is not on its page; a deletion that reaches a second file; a kept
  valuation that is changed; a kept valuation that calls the service when it is opened; a second row for the same valuation; a
  row after a failed "Generate"; a comparison whose parts do not add up; a typed value cut to a limit in silence; a card that
  calls the service; a river whose point does not add up. (For §2b, when it is decided: a number in a memo that is nowhere
  stored; a memo that starts by itself; a memo that is changed; an analyst's case in the place of the rule's; "Buy" from the
  gap alone; "Deep analysis" switched on without a passed exam, or after a changed method file; a reviewer that sees a text of
  its own; a Monte Carlo result in the strip.)
- No test calls an outside service or a model. No gate is loosened.

## 4. Orchestration

One builder and one other reviewer for each task; two builders at most at one time, 90 minutes at most each. The correctness
review of T1 to T5 and of T9d by the strongest model, by a session that did not write the code (the owner's order D-776); the
security review of T2, T7, T9a and T9c always. For §2b, when it is decided: T8b, T14 and the method files and the exam of T15 by
the strongest model; the security review of T8b, T8c and T15c always.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| The source breaks off or closes | stored figures; a slow job; T0 first | the page keeps what is stored; the PDF way is the substitute |
| A US bank's figures are missing at the SEC | T0 first; the report's own data file | the place is empty with its reason |
| A wrong mapping gives a right-looking figure | printed figures typed in by another; checks; own names confirmed by the owner | the line's mapping gets a new version; old rows stay |
| The rule calls a company a bank that is none | code and accounts must agree; otherwise the owner confirms | he corrects it on the page |
| Two branches change one file | the one order names the files and the merges to wait for; a builder lists its files first | the later branch is brought up to main before its merge, by its own builder, and reviewed again |
| Kept valuations fill the free database | the measured size; the space shown in the library; the warning from the stated level; no limit that stops the keeping | the owner deletes; nothing is deleted for him; a valuation that could not be kept is shown as a fault |
| An old kept valuation no longer opens after a change of the page | the version of the form, a kept sample of each, the test that guards them | the change of the page is taken back; no kept row is touched |
| A bank's input has no suggestion | the table of the specification's §4c; the test that three made-up banks get their three values untouched | the page names the input; no value is shown |
| Time | the one order | the owner is asked, in the order of "If time is short"; nothing he ordered falls without his word, and no check falls |
| The river draws a sum that is not the report's | the test of every point, for every stored year | "Where the cash went" stays in its place |

## 6. Done when

Every task of §2 is ticked, but for what the owner himself took out, which is named below with the date and his words; every gate is green; the owner has
opened the eight test companies and the five of T2 on the site and found no unexplained difference from the printed reports, and has opened a
kept valuation after a change of the price and found it as it was on its day. §2b is no part of "done".

## გადახრები

(none yet)

## Change history

- 0.9 — 2027-01-02 — the owner's order D-804: US banks (T4, T3, T5) before filings.xbrl.org (T2); nothing waits for Lion Finance; the test companies; his choice at Lion and the lari's rates set aside. Status back to draft for this change.
- 0.8 — 2027-01-01 — after the spec reviewer's one look (not looked at again): T2 (Lion) before T3, T5 waits for both; the list of merges begins with the work before this plan (the fallbacks, the moving river, the fresh look) and no branch merges after 16:00 of 1 January before the issue of 3 January is seen; the order of building; the kept valuations carried alone onto a fresh branch, the river's and the print's commits being on main already; one list of what could be left out, and nothing cut without the owner's word; no limit on kept valuations; the owner's table names the fallbacks for a bank's return and growth of loans, the intent's line on deletion, and the mark "not confirmed yet".
- 0.7 — 2027-01-01 — the owner's answers of that day: stage 3 starts with his approval, built on branches during the freeze, nothing merged before the issue of 3 January; the one order with the files of each place, what it stands on and the merges it waits for; the migrations' order; what waits for the owner, when, and what goes on meanwhile; the sources in his order; beta as a driver with 1.0 beside it; a suggestion for every input of a bank; the PDF upload last; T8, T15, T14 and T6b moved to §2b, "not approved, decided separately"; T9 rewritten as the dated library of kept valuations in four steps (D-788), first in the order; the draft's dated table is gone. Not reviewed yet.
- 0.6 — 2026-12-31 — after the second review: T6a has one rank (place 3; it moves behind 12 January first and is not cut); T2b and T6b stand after the memo in the dated table; no memo before the passed exam.
- 0.5 — 2026-12-31 — after the review of 0.4: one order only, the dated table follows it; T11 with the methods' own workings and the own multiples; Monte Carlo's one number and one fallback; the exam in the small form first.
- 0.4 — 2026-12-31 — T9 to T16: the lab's later parts, "Deep analysis" with its exam, "How it works", the round for looks; the one order of building and cutting (D-772, D-774, D-775).
- 0.3 — 2026-12-31 — T2a, T2b, T6a, T6b: the sources as modules, peers from the whole world, the peer analyst (D-769).
- 0.2 — 2026-12-31 — T8, the investment memo, before T7 (D-765, D-766).
- 0.1 — 2026-12-31 — draft for the owner; the points of the specification's review are worked in.
