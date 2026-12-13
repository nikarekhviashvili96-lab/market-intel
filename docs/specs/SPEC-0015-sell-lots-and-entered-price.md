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
5. Bad day: a sale of a non-USD lot on a date with no stored NBG rate: the last earlier rate is used and the page names
   it, as for buys ([[SPEC-0010-multi-currency-and-positioning-fix]]).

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

**Recommendation: B.** It cannot break any existing reader of `portfolio.lots`, and the migration moves no row.

Cost basis for partial sales (REQ-1503), computed in code from lots and sales, never stored:

| Method | Rule | Note |
|---|---|---|
| FIFO | a sale consumes the oldest buys of that symbol first | deterministic, no extra input |
| Average cost | basis = quantity-weighted mean buy price of what is held | simple, hides which lot was sold |
| Specific lot | the owner picks the lot on the sell form | most control, one more field, can be left empty |

**Recommendation: FIFO**, with specific lot as a possible later addition (open question 1).

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-1501 | New table `portfolio.sales` (option B) with owner-only row-level security like `portfolio.lots`: `core.app_role() = 'owner'`, `user_id = auth.uid()`, the portfolio is the owner's, `sale_date <= current_date`, not an index. `quantity > 0`, `sale_price > 0`. A trigger refuses a sale whose quantity exceeds the quantity held for that symbol on its date (buys on or before it, minus earlier sales), and refuses any change or delete of a buy or sale that would make a later sale exceed the holding. No short sales. | G9 | must |
| REQ-1502 | Migration: existing lots are all buys and stay in `portfolio.lots` untouched; the migration only adds the table, its policy, grants and trigger. Reversible: a down script drops `portfolio.sales`. No data is lost either way. | G1 | must |
| REQ-1503 | Realised P&L per sale = (sale price − matched cost) × quantity under the chosen cost basis method, in US dollars: the sale proceeds at the sale date's NBG rate, the matched cost at each matched lot's buy-date rate. Unrealised P&L per holding = market value − cost of the lots still held. Realised plus unrealised equals total gain. | G1 | must |
| REQ-1504 | Holdings after sales: quantity held = buys − sales per symbol (by FIFO, per lot). A position sold in full leaves the holdings table; its realised gain stays in a "Closed positions" block of the Portfolios tab. | G1 | must |
| REQ-1505 | TWR: a sale is money leaving the portfolio. On the sale date the book's flow is minus the proceeds (quantity × entered sale price, in USD); the value is the remaining quantity × that day's close. Daily return = (V(i) − F(i)) / V(i−1) − 1, as [[SPEC-0014-analytics-batch2]] already defines, with F negative for a sale. | G1 | must |
| REQ-1506 | MWR (XIRR, act/365): each sale is a positive cash flow dated the sale date, amount = proceeds in USD; buys stay negative; the end value is the remaining holdings. "Money taken out" in the performance table is the sum of proceeds, no longer 0, and the note "withdrawals are 0" is removed. | G1 | must |
| REQ-1507 | Contributions and Brinson: weights each day use the remaining holdings; a sold holding contributes up to its sale date and nothing after; a sale's own gap between sale price and close counts to that holding on the sale date. Brinson effects still add up to the active return (residual shown, as now). | G1 | must |
| REQ-1508 | Entered price (D-072): on the lot's entry day (its first close on or after the buy date) the book's flow is quantity × the entered buy price in USD (buy-date NBG rate), and the value is quantity × that day's close. The lot's own return on day one is therefore close / entered price − 1, in TWR, contributions and the Portfolios tab alike. Analytics and Portfolios give the same return for one lot. | G1 | must |
| REQ-1509 | FX: a non-USD buy or sale price is in the instrument's quote currency and is converted to USD at the official NBG rate on its own date (the last earlier rate when there is none; ECB where NBG publishes none), exactly as buys are converted today. Realised P&L therefore includes the currency effect, split as in the Portfolios tab: price return, FX return, together the USD return. | G1 | must |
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
- Day-one example for D-072: buy 10 at 98 with that day's close 100: day-0 flow +980, value 1 000, the lot's day-0 own
  return (1 000 − 980) / 980 = **+2.0408 %**; on Portfolios the lot shows the same +2.0408 % at that close.

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-1501 | Given the example above, when the book is built, then TWR is +15.414 %, the flows are −1 000 / +448 / +690, money out is 448, gain is 138 | Performance table: money taken out 448, TWR 15.41 %, no "withdrawals are 0" note | Unit test in `web/tests/` (new file for this spec) against these hand values; a sign flipped on the sale flow turns it red |
| AC-1502 | Given the example, when P&L is computed, then realised is +48, unrealised is +90 and their sum is the total gain | Portfolios tab: realised +48, unrealised +90, "Closed positions" empty | Unit test, same file |
| AC-1503 | Given a lot bought at 98 whose entry-day close is 100, when Analytics and Portfolios are built from the same lot, then both give +2.0408 % for that day and the same return since | Open both tabs on the demo portfolio: the lot's return is the same figure | Unit test comparing `buildBook` and the holdings return on one lot; e2e with the demo portfolio (`web/e2e/fake-supabase.ts`) |
| AC-1504 | Given a position sold in full, when the pages load, then it leaves Holdings, its realised gain appears under Closed positions, its contribution stops after the sale date, and Brinson effects still add up to the active return | Holdings has no row for it; Closed positions shows it | Unit test (sold-in-full book; Brinson sum check); e2e |
| AC-1505 | Given a sale larger than the holding on its date, or dated before the first buy, or a later change that would make a sale exceed the holding, when saved, then the database refuses | The form shows "You hold N on that date"; nothing is saved | Database test in `tests/db/test_portfolio_access.py` |
| AC-1506 | Given another user (role viewer, or another owner), when they read or write `portfolio.sales`, then 0 rows are read and 0 written; the anonymous role gets nothing | Not visible on screen — a test proves it | Database test in `tests/db/test_portfolio_access.py` |
| AC-1507 | Given the migration is applied to a database holding lots, then the lot count and every lot row are unchanged; the down script restores the previous state | Not visible on screen — a test proves it | Database test: row counts and checksums before and after, up and down |
| AC-1508 | Given a euro lot bought at 1.00 EUR when EUR/USD (NBG) was 1.10 and sold at 1.20 EUR when it was 1.20, when P&L is computed, then proceeds and cost are converted at their own dates' rates and the price and FX parts add up to the USD return | The sale row shows USD proceeds and a price / FX split | Unit test with fixed rates; the "last earlier rate" case with a rate missing on the sale date |
| AC-1509 | Given the sell form, when used at 375 px and 1440 px, light and dark, then the held quantity, the refusal message and the sale row show | You open Portfolios on your phone, add a sale, and see it in the Sales list | Screenshots in `web/e2e/portfolio.spec.ts` |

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
