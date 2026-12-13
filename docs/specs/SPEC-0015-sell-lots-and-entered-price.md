---
id: SPEC-0015
type: spec
title: Sell lots and the entered price — realised P&L, withdrawals in TWR and MWR, lots that start at the price the owner paid
status: draft
created: 2026-12-13
updated: 2026-12-13
intent: "[[intent]]"
adrs:
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
related:
  - "[[SPEC-0005-portfolio-and-watchlist]]"
  - "[[SPEC-0007-wm-analytics]]"
  - "[[SPEC-0010-multi-currency-and-positioning-fix]]"
  - "[[SPEC-0014-analytics-batch2]]"
---

# SPEC-0015: Sell lots and the entered price (D-071, D-072)

## 1. Problem and goal

Today the portfolio records buys only. A sold lot can only be deleted, so it vanishes from history: the realised gain
is lost, and TWR, MWR, contributions and Brinson treat every lot as still held ([[SPEC-0014-analytics-batch2]], known
limits). Also, Analytics starts a lot at its buy day's close, not the price the owner entered, so Analytics and
Portfolios show different returns for the same lot. The goal is that every portfolio number is computed from what the
owner really did and agrees across tabs (G1: each number matches its source or its stated formula; G9: the records stay
owner-only; G8: the forms work on a phone, light and dark).

## 2. Users and scenarios

The only user is the owner (role `owner`); a viewer never sees portfolio records ([[ADR-0101-data-and-access-model]]).

1. The owner bought 10 shares, sells 4, and wants the realised gain and the remaining 6 shown, and the return to be
   right.
2. The owner sells a whole position; the holding leaves "Holdings" but its history and realised gain stay.
3. The owner entered a buy at 98 and that day's close was 100: the lot's own return from 98 shows the same on
   Portfolios and Analytics.
4. Bad day: the owner types a sale larger than the quantity held on that date, or a sale dated before the first buy, or
   a typo in the price. The form refuses with a plain message; nothing is saved.
5. Bad day: a sale of a non-USD lot on a day NBG published no rate: the rate in force that day is used (the last
   set-on rate, valid from the next day), as for buys ([[SPEC-0010-multi-currency-and-positioning-fix]], REQ-1013); a
   sale dated before the first stored rate has no USD value and the form refuses it with a plain message.
6. Bad day: a sale on a Sunday, or after the ticker's last stored close: see REQ-1512.

## 3. Scope

- **In:** recording sales; realised and unrealised P&L; sale proceeds as dated withdrawals in TWR and MWR; effect on
  contributions, Brinson weights and the Portfolios tab; the buy-day start at the entered price; migration of existing
  lots; FX at the sale date.
- **Out:** dividends and interest as cash flows (total return from adjusted closes stays, as in
  [[SPEC-0014-analytics-batch2]]); tax lots and tax reporting; short sales; fees and commissions; cash balances;
  importing broker statements; editing history of past analytics snapshots.

## 4. Requirements

Schema options for sales (REQ-1501):

| Option | What changes | For | Against |
|---|---|---|---|
| A. `side` column on `portfolio.lots` | rows `buy` or `sell`; `buy_price` / `buy_date` become price / date | one table, one policy | misleading column names; every existing reader must filter `side = 'buy'` or silently count a sale as a buy |
| B. New table `portfolio.sales` | `id, portfolio_id, user_id, symbol, quantity, sale_price, sale_date, created_at` | `portfolio.lots` and its readers stay unchanged; migration is "create table"; rollback is "drop table" | a second table, a second policy, and a join in code |

**Recommendation: B.** It cannot break any existing reader of `portfolio.lots`, and the migration moves no row. This is
a recommendation, not a decision: it depends on the owner's answers to open questions 1 to 3 and 5, and it changes the
data model of [[ADR-0101-data-and-access-model]] and [[ADR-0102-portfolio-records-and-dispatch-token]]. **Dependency:
an ADR for the data-model change must be proposed and accepted before the plan is written** (this spec does not write
it).

Cost basis for partial sales (REQ-1503), computed in code from lots and sales, never stored:

| Method | Rule | Note |
|---|---|---|
| FIFO | a sale consumes the oldest buys of that symbol first | deterministic, no extra input |
| Average cost | basis = quantity-weighted mean buy price of what is held | simple, hides which lot was sold |
| Specific lot | the owner picks the lot on the sell form | most control, one more field, can be left empty |

**Recommendation: FIFO**, with specific lot as a possible later addition. Conditional on open question 1: if the owner
picks another method, REQ-1503, REQ-1504 and the numbers of AC-1502 change.

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-1501 | (Recommendation, conditional on open questions 1–3 and 5 and on the ADR above.) New table `portfolio.sales` (option B) with owner-only row-level security like `portfolio.lots`: `core.app_role() = 'owner'`, `user_id = auth.uid()`, the portfolio is the owner's, `sale_date <= current_date`, not an index. `quantity > 0`, `sale_price > 0`. A trigger refuses a sale whose quantity exceeds the quantity held for that symbol on its date (buys on or before it, minus earlier sales), and refuses any change or delete of a buy or sale that would make a later sale exceed the holding. No short sales. | G9 | must |
| REQ-1502 | Migration: existing lots are all buys and stay in `portfolio.lots` untouched; the migration only adds the table, its policy, grants and trigger. Reversible: a down script drops `portfolio.sales`. No data is lost either way. | G1 | must |
| REQ-1503 | (Recommendation: FIFO, conditional on open question 1.) Realised P&L per sale = (sale price − matched cost) × quantity under the chosen cost basis method, in US dollars: the sale proceeds at the sale date's NBG rate, the matched cost at each matched lot's buy-date rate. Unrealised P&L per holding = market value − cost of the lots still held. In USD, realised plus unrealised equals the total gain since inception of the Portfolios tab: every flow is converted at its own date's rate and the held quantity is valued at today's rate. The Analytics gain since inception is the same figure (end value at today's rate − money put in at buy-date rates + money taken out at sale-date rates); for a shorter window Analytics' gain starts from the window's start value and is not expected to equal realised + unrealised. Analytics values a held non-USD lot at the daily rate on the way, Portfolios at buy-date cost and today's rate; the two agree at the end date and differ only on the path. | G1 | must |
| REQ-1504 | Holdings after sales: quantity held = buys − sales per symbol (by FIFO, per lot). A position sold in full leaves the holdings table; its realised gain stays in a "Closed positions" block of the Portfolios tab. | G1 | must |
| REQ-1505 | TWR: a sale is money leaving the portfolio. On the sale date the book's flow is minus the proceeds (quantity × entered sale price, in USD); the value is the remaining quantity × that day's close. Daily return = (V(i) − F(i)) / V(i−1) − 1, as [[SPEC-0014-analytics-batch2]] already defines, with F negative for a sale. | G1 | must |
| REQ-1506 | MWR (XIRR, act/365): each sale is a positive cash flow dated the sale date, amount = proceeds in USD; buys stay negative; the end value is the remaining holdings. "Money taken out" in the performance table is the sum of proceeds, no longer 0, and the note "withdrawals are 0" is removed. | G1 | must |
| REQ-1507 | Contributions and Brinson: weights each day use the remaining holdings; a sold holding contributes up to its sale date and nothing after; a sale's own gap between sale price and close counts to that holding on the sale date. Brinson effects still add up to the active return (residual shown, as now). | G1 | must |
| REQ-1508 | Entered price (D-072): on the lot's entry day (its first close on or after the buy date) the book's flow is F = quantity × the entered buy price in USD (buy-date NBG rate) and the value is V = quantity × that day's close. How the gain between entered price and close enters each measure: **(a) First lot, or a lot bought when nothing was held the day before (V(i−1) = 0):** the flow is the start. TWR's first return is V / F − 1 (not 0 as now); MWR's first cash flow is −F dated the entry day (not −V); "value at start" and the start of the gain are F, so the gain includes V − F. **(b) A later lot, bought while something is held:** the day's return is (V − F) / V(i−1) − 1 with F at the entered price; the lot's own gain V_lot − F_lot therefore lands in that one day's return, diluted by the whole book's prior value (the rule is the same, so it is smaller than the lot's own return; this is the honest effect, shown in AC-1503b). MWR's flow on that date is −F (the entered amount). Contributions count F, not V. **(c)** Portfolios shows for the lot close / entered price − 1 (local, FX and USD parts as in SPEC-0010), the same as the book's own return of that lot. | G1 | must |
| REQ-1511 | Code changes the sales need in `web/lib/wm/performance.ts`, `attribution.ts`, `batch2.ts` (all currently assume flows ≥ 0 and withdrawals = 0): (1) `buildBook` keeps a day on which a position is sold in full on the same day it was bought or held (it must not skip `held === 0` when that day's flow is not 0); (2) the book carries inflow and outflow separately (flow = inflow − outflow), so a buy and a sale on one day are not netted away; (3) `periodPerformance` MWR adds every nonzero flow, a sale as a positive amount for the investor and a buy as a negative one (today only `flow > 0`); (4) contributions = sum of inflows after the start, withdrawals = sum of outflows, and gain = end value − start value − contributions + withdrawals (today withdrawals are hard-coded 0 and ignored); (5) `contributionsByYear` counts inflows only and a matching "taken out by year" counts outflows; (6) Brinson's per-key flows (`part.flow`) are signed, a key sold in full keeps its flows and its value 0 afterwards, and the effects still add up to the active return; (7) `twrDaily` returns V/F − 1 on the first day after a day with nothing held (REQ-1508 a) instead of 0. | G1 | must |
| REQ-1512 | Dates. A sale enters the book by the rule buys use: at its ticker's first stored close on or after the sale date (a sale on a Sunday lands on Monday's close; a sale dated before the ticker's first stored close lands on that first close, as a buy does). A sale dated after the ticker's last stored close has no close to land on: the book leaves it out and lists the symbol as "sale pending", as it does a buy; it is applied when the next close arrives. The database trigger checks the held quantity on calendar dates (buys dated on or before the sale date, less earlier sales); the book maps buys and sales with the same function, which never moves a sale before a buy dated on or before it, so the two agree and a sale can never exceed the quantity the book holds. | G1 | must |
| REQ-1509 | FX: a non-USD buy or sale price is in the instrument's quote currency and is converted to USD at the rate in force on its own date, exactly as buys are converted today ([[SPEC-0010-multi-currency-and-positioning-fix]], REQ-1013: NBG's last set-on rate, valid from the next day; ECB cross where NBG publishes none; a date before the first rate has no USD value and a sale on it is refused). Realised P&L therefore includes the currency effect, split as in the Portfolios tab: price return, FX return, together the USD return. | G1 | must |
| REQ-1510 | Sell form on the Portfolios tab beside the add-lot form: symbol (a held one), quantity, sale price, sale date; the form shows the quantity held on that date and refuses a larger one. A sale appears in a "Sales" list with realised P&L per row; a sale can be deleted or edited (open question 5). Usable at 375 px width, light and dark. | G8 | must |

## 5. Acceptance criteria

Hand-computed example used by AC-1501 to AC-1504. One US-dollar stock, no fees. Day 0: buy 10 at 100, close 100.
Day 1: close 110. Day 2: close 111, sell 4 at 112. Day 3: close 115. Flows follow REQ-1505 and REQ-1508.

| Day | Value V | Flow F | Daily return (V − F) / V(prev) − 1 |
|---|---|---|---|
| 0 | 10 × 100 = 1 000 | +1 000 (buy) | start |
| 1 | 10 × 110 = 1 100 | 0 | 1 100 / 1 000 − 1 = +10.0000 % |
| 2 | 6 × 111 = 666 | −448 (4 × 112 sold) | (666 + 448) / 1 100 − 1 = 1 114 / 1 100 − 1 = +1.2727 % |
| 3 | 6 × 115 = 690 | 0 | 690 / 666 − 1 = +3.6036 % |

- TWR = 1.10 × (1 114 / 1 100) × (690 / 666) − 1 = 1.114 × 1.036036 − 1 = **+15.414 %** (1.154144 − 1).
- MWR cash flows, investor's side: day 0 **−1 000**; day 2 **+448**; day 3 **+690** (the end value). Money put in 1 000,
  money taken out 448. Total gain = 448 + 690 − 1 000 = **+138**. Over three days the annualised XIRR is astronomically
  large (the root of 690 y³ + 448 y² − 1 000 = 0 is y ≈ 0.9515 per day), outside the solver's bound, so the page shows
  "—" for it and the test asserts the flows and the gain, not a rate.
- Realised P&L under FIFO (average cost gives the same here, one lot): 4 × (112 − 100) = **+48**. Unrealised at day 3:
  6 × 115 − 6 × 100 = 690 − 600 = **+90**. Realised + unrealised = **138**, equal to the total gain above.
- D-072 example A, a first lot (REQ-1508 a). Buy 10 entered at 98, entry-day close 100, next close 102. Day 0: F = 980,
  V = 1 000, first return V / F − 1 = **+2.0408 %**; day 1: V = 1 020, return 1 020 / 1 000 − 1 = +2.0000 %. TWR =
  1.020408 × 1.02 − 1 = **+4.0816 %** (= 1 020 / 980 − 1). MWR flows: day 0 **−980**, day 1 **+1 020** (end value);
  start value 980, gain **+40**. Portfolios: 102 / 98 − 1 = +4.0816 %, the same.
- D-072 example B, a second lot (REQ-1508 b). Continue A: on day 2 the close is 105 and the owner adds 5 entered at
  104. V = 15 × 105 = 1 575, F = 5 × 104 = 520. Return = (1 575 − 520) / 1 020 − 1 = 1 055 / 1 020 − 1 =
  **+3.4314 %**; had the lot entered at the close (F = 525) it would be 1 050 / 1 020 − 1 = +2.9412 %, so the lot's own
  gain of 5 adds **0.4902 percentage points** to that one day. TWR through day 2 = 1.040816 × 1.034314 − 1 =
  **+7.6531 %** (= 1 055 / 980 − 1). MWR flows: day 0 **−980**, day 2 **−520** and **+1 575** (end value); gain =
  1 575 − 980 − 520 = **+75** (= 10 × (105 − 98) + 5 × (105 − 104)); contributions after the start 520.
- Full sale, two holdings (for AC-1504). A: buy 10 at 100 on day 0; B: buy 10 at 50 on day 0 (close stays 50). A's
  closes: day 1 110, day 2 111, sold in full at 112 on day 2, day 3 115 (not held). Values: day 0 1 500; day 1 1 600; day
  2 500 with F = −1 120; day 3 500. Daily returns: +6.6667 %, (500 + 1 120) / 1 600 − 1 = +1.25 %, 0. TWR =
  1.066667 × 1.0125 − 1 = **+8.0 %**. A's daily contributions: day 1 (1 000 / 1 500) × 10 % = 6.6667 %; day 2
  (1 100 / 1 600) × (1 120 / 1 100 − 1) = 1.25 %; day 3 **0** (not held); B contributes 0 throughout. MWR flows: day 0
  −1 500, day 2 **+1 120**, day 3 +500. Realised +120 (10 × (112 − 100)).

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-1501 | Given the example above, when the book is built, then TWR is +15.414 %, the flows are −1 000 / +448 / +690, money out is 448, gain is 138 | Performance table: money taken out 448, TWR 15.41 %, no "withdrawals are 0" note | Unit test in `web/tests/` (new file for this spec) against these hand values; a sign flipped on the sale flow turns it red |
| AC-1502 | Given the example, when P&L is computed, then realised is +48, unrealised is +90 and their sum is the total gain | Portfolios tab: realised +48, unrealised +90, "Closed positions" empty | Unit test, same file |
| AC-1503a | Given example A (first lot 10 entered at 98, close 100, next close 102), when the book is built, then the first TWR return is +2.0408 %, TWR is +4.0816 %, the MWR flows are −980 and +1 020, start value 980, gain 40, and the Portfolios return for the lot is +4.0816 % | The lot shows +4.08 % on Portfolios and the Analytics since-inception TWR shows the same +4.08 % | Unit test in the new file in `web/tests/` on `buildBook` / `periodPerformance` and the holdings return; e2e on the demo portfolio (`web/e2e/fake-supabase.ts`) |
| AC-1503b | Given example B (continue A; day 2 close 105, 5 more entered at 104), when the book is built, then that day's return is +3.4314 % (not +2.9412 %), TWR through day 2 is +7.6531 %, the MWR flows are −980, −520, +1 575 and the gain is 75 | Analytics performance table: money put in 520 after the start, gain 75 | Unit test, same file; setting F to quantity × close instead of × entered price turns it red |
| AC-1504 | Given the full-sale example (A sold in full at 112 on day 2, B held), when the book is built, then A leaves Holdings and appears under Closed positions with realised +120, A's contribution is 0 on day 3 and the contributions add up (Cariño-linked) to the TWR of +8.0 %, the MWR flows are −1 500, +1 120, +500, and the Brinson effects add up to the active return with residual 0 (to 1e-9) | Holdings has no row for A; Closed positions shows it | Unit test (this book, Brinson sum check, same-day buy-and-full-sale book keeps its flow per REQ-1511 (1)); e2e |
| AC-1505 | Given a sale larger than the holding on its date, or dated before the first buy, or a later edit or delete of a buy that would make a sale exceed the holding, when saved, then the database refuses | Nothing is saved; the sell form shows "You hold N on that date" (N is the held quantity) | Database test in `tests/db/test_portfolio_access.py` for the refusal; Playwright check in `web/e2e/portfolio.spec.ts` that the message text appears and the Sales list is unchanged |
| AC-1506 | Given the roles owner, another owner, viewer, anon and `ingest_writer`, when each tries select, insert, update and delete on `portfolio.sales`, then: the owner succeeds on rows of their own portfolios only; another owner and a viewer read 0 rows and write 0 (an insert into someone else's portfolio is refused); anon and `ingest_writer` get permission denied on all four | Not visible on screen — a test proves it | Database test in `tests/db/test_portfolio_access.py`, one assertion per role and operation |
| AC-1507 | Given the migration is applied to a database holding lots, then the lot count and every lot row are unchanged; the down script restores the previous state | Not visible on screen — a test proves it | Database test: row counts and checksums before and after, up and down |
| AC-1508 | Given one euro share bought at 1.00 EUR when EUR/USD was 1.10 and sold at 1.20 EUR when it was 1.20, when P&L is computed, then cost is 1.10 USD, proceeds 1.44 USD, realised +0.34 USD; price return +20 %, FX return 1.20 / 1.10 − 1 = +9.09 %, USD return 1.44 / 1.10 − 1 = +30.91 % (1.20 × 1.0909 − 1); and for a euro share still held at today's rate 1.25 after a 1.00 EUR buy at 1.10, unrealised in USD = 1.25 − 1.10 = 0.15 and the Analytics since-inception gain is the same 0.15 | The sale row shows USD cost, proceeds, and the price / FX split | Unit test with fixed rates; a rate missing on the sale date uses the rate in force (REQ-1509); a date before the first rate is refused |
| AC-1509 | Given the sell form, when used at 375 px and 1440 px, light and dark, then these are present: the held quantity for the chosen date, the refusal message after an oversized sale, and the saved sale in the Sales list with its realised P&L | You open Portfolios on your phone, add a sale, and see it in the Sales list | Screenshots and assertions in `web/e2e/portfolio.spec.ts` on the test ids `sell-form`, `sale-held-qty`, `sale-error`, `sales-list`, `closed-positions` (final ids fixed in the plan) |
| AC-1510 | Given a sale on a Sunday, and a sale dated after the ticker's last stored close, when the book is built, then the first lands on Monday's close and the second is listed as "sale pending" with the holding unchanged; trigger and book agree on the held quantity | The pending sale is named in a note under the Sales list | Unit test on `buildBook`; database test that the trigger uses calendar dates (REQ-1512) |

## 6. Success measures and evals

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-001 | Hand-computed example reproduced | exact to 4 decimals (TWR, flows, P&L) | AC-1501, AC-1502 unit tests | Every change |
| M-002 | Analytics and Portfolios return for the same lot | difference 0 (within rounding to 4 decimals) on the demo portfolio | AC-1503 test | Every change |
| M-003 | No data lost by the migration | 0 changed or missing lot rows | AC-1507 database test | Every change to the migration; before it is applied |

## 7. Non-functional requirements

- Security: `portfolio.sales` is owner-only exactly like lots ([[ADR-0101-data-and-access-model]], G9); the trigger and
  the policy are tested by a role that is not the owner. No secret or token is involved.
- Speed: the position and FIFO matching are computed in code from a handful of rows; no new external call (G6).
- Accessibility and layout: the same pattern as the add-lot form; text in English, as the existing Portfolio pages.
- Method note: the methodology drawer of Analytics states the sale flow convention and the cost basis method.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| Sale price differs from that day's close | the sale's gap counts as a gain or loss on the sale day, not on the next day | stated in REQ-1505 and REQ-1507; shown in the example |
| Editing or deleting an old buy breaks a later sale | holdings go negative | the trigger of REQ-1501 refuses it; the message names the sale |
| XIRR over very short histories is meaningless | page would show a huge number | "—" outside the solver's bound, as today |
| Old analytics numbers change after the entered-price rule | owner sees different returns than last week | stated in the change note of the PR; the new numbers match Portfolios |
| Cost basis method differs from what the owner's tax view needs | realised P&L differs from a tax statement | this is performance reporting, not tax; open question 1 |
| Assumption: a sale's price is entered in the instrument's quote currency | wrong FX if entered in USD for a non-USD lot | the form labels the currency, as the add-lot form does |

## 9. Open questions

1. Cost basis for partial sales: FIFO (recommended), average cost, or specific lot picked on the form?
2. Do sale proceeds stay in the portfolio as cash, or leave it? Recommended: leave it (a withdrawal), as REQ-1505 and
   REQ-1506 assume. Staying as cash would need a cash line and would make a sale a non-event for TWR and MWR.
3. Short sales: disallowed (recommended; REQ-1501 refuses a sale above the holding)?
4. Dividends and interest as cash flows: out of scope here (total return from adjusted closes) — agreed?
5. Editing or deleting a sale: allowed freely (recommended, re-checked by the trigger), or sales are locked once saved
   and only a delete-and-re-enter is possible?
6. How the sell form looks: a second form beside "Add lot", or a "Sell" button on each holding row that opens it
   pre-filled with the symbol and the held quantity (recommended)?

## Change history

- 2026-12-13 — first version (draft), covering D-071 and D-072.
- 2026-12-13 — review round 1: D-072 convention made exact (REQ-1508, examples A and B); code changes named (REQ-1511);
  dates (REQ-1512); FX and gain conventions narrowed (REQ-1503, REQ-1509, AC-1508); REQ-1501 and REQ-1503 marked as
  recommendations with the ADR dependency; ACs made precise.
