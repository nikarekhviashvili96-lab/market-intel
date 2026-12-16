---
id: SPEC-0015
type: spec
title: Sell lots and the entered price — realised P&L, withdrawals in TWR and MWR, lots that start at the price the owner paid, entered prices put on the adjusted basis
status: approved
created: 2026-12-13
updated: 2026-12-16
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

A third problem sits under both. We store only closes adjusted for dividends and splits, but the owner enters the real,
unadjusted price paid or received. Comparing the two gives false returns. An old lot bought at 100 whose adjusted close
that day is 85 shows -15 % on day one and loses its dividends. A 2:1 split since the buy shows -50 %. The adjusted
history also changes with every new dividend, so the gap moves over time. The goal here is that every entered buy or
sale price and quantity is put on the adjusted basis, with the raw close and the split factor stored next to the adjusted
close, so Portfolios and Analytics both show the total return and agree.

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
7. The owner bought 10 shares at 200, the stock split 2:1, and the owner now sells 5 of the 20 shares. The form accepts
   it, and the lot shows +5 %, not -47.5 %.
8. A dividend-paying fund bought at 100 years ago, adjusted close that day 85 today: the return is 110 / 85 - 1 on both
   tabs, not +10 %.
9. Bad day: a ticker has no raw close stored for a lot's date: the lot is named as "adjusted basis unavailable" and is
   not given a made-up return (REQ-1516).

## 3. Scope

- **In:** recording sales; realised and unrealised P&L; sale proceeds as dated withdrawals in TWR and MWR; effect on
  contributions, Brinson weights and the Portfolios tab; the buy-day start at the entered price; migration of existing
  lots; FX at the sale date; storing the raw close and split factor beside the adjusted close, with a backfill; putting
  entered prices and quantities on the adjusted basis in Analytics and Portfolios.
- **Out (owner, 2026-12-13):** dividends and interest as cash flows (total return from adjusted closes stays, as in
  [[SPEC-0014-analytics-batch2]]); short sales; tax lots and tax reporting; fees and commissions; cash balances;
  importing broker statements; editing history of past analytics snapshots; a per-lot "specific lot" or average-cost
  method.

## 4. Requirements

Schema options for sales (REQ-1501):

| Option | What changes | For | Against |
|---|---|---|---|
| A. `side` column on `portfolio.lots` | rows `buy` or `sell`; `buy_price` / `buy_date` become price / date | one table, one policy | misleading column names; every existing reader must filter `side = 'buy'` or silently count a sale as a buy |
| B. New table `portfolio.sales` | `id, portfolio_id, user_id, symbol, quantity, sale_price, sale_date, created_at` | `portfolio.lots` and its readers stay unchanged; migration is "create table"; rollback is "drop table" | a second table, a second policy, and a join in code |

**Option B is the proposed schema** (it cannot break any existing reader of `portfolio.lots`, and the migration moves no
row). The owner's decisions of 2026-12-13 that bear on it are firm: FIFO, proceeds leave the portfolio, no short sales,
sales editable and deletable. The schema itself stays dependent on an ADR: it changes the data model of
[[ADR-0101-data-and-access-model]] and [[ADR-0102-portfolio-records-and-dispatch-token]]. **Dependency: an ADR for the
data-model change must be proposed and accepted before the plan is written** (this spec does not write it). That ADR
covers both the new table `portfolio.sales` and where the raw close and the split factor of REQ-1513 are stored (a
sibling series per ticker in `markets.observations`, or new columns; the table has one `value` per series, date and
vintage today, so a column needs a migration of an append-only table).

Cost basis for partial sales (REQ-1503), computed in code from lots and sales, never stored. **Decided: FIFO** (owner,
2026-12-13); the other two rows are listed only as the options that were not chosen:

| Method | Rule | Note |
|---|---|---|
| FIFO | a sale consumes the oldest buys of that symbol first | deterministic, no extra input |
| Average cost | basis = quantity-weighted mean buy price of what is held | simple, hides which lot was sold |
| Specific lot | the owner picks the lot on the sell form | most control, one more field, can be left empty |

Decisions of the owner, 2026-12-13 (all recorded here, none open): (1) cost basis FIFO; (2) sale proceeds leave the
portfolio, a withdrawal; (3) no short sales; (4) dividends as cash flows out of scope; (5) sales can be edited and
deleted freely, re-checked by the trigger; (6) a "Sell" button on each holding row, pre-filled with the symbol and the
held quantity.

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-1501 | (Firm; the table's final shape depends on the data-model ADR above, which must be accepted before the plan.) New table `portfolio.sales` (option B) with owner-only row-level security like `portfolio.lots`: `core.app_role() = 'owner'`, `user_id = auth.uid()`, the portfolio is the owner's, `sale_date <= current_date`, not an index. `quantity > 0`, `sale_price > 0`. A trigger refuses a sale whose quantity exceeds the quantity held for that symbol on its date, and refuses any change or delete of a buy or sale that would make a later sale exceed the holding. No short sales (owner, 2026-12-13). The held quantity is counted in the share basis of the sale date: each buy dated on or before the sale is multiplied by the product of the split ratios with an ex-date after the buy date and on or before the sale date (the same rule as S(d) in REQ-1515: an entry dated on the ex-date is already in post-split shares, S = 1; the book, the trigger and the form use this one rule), so a sale of 15 shares after a 2:1 split of 10 bought shares (20 held) is accepted and a sale of 25 is refused. | G9 | must |
| REQ-1502 | Migration: existing lots are all buys and stay in `portfolio.lots` untouched; the migration only adds the table, its policy, grants and trigger, plus whatever the data-model ADR decides for the raw close and split ratio storage (REQ-1513), filled by the backfill of REQ-1514, not by the migration. Reversible: a down script drops `portfolio.sales` and the added storage. No lot row and no stored adjusted close is changed or lost either way. | G1 | must |
| REQ-1503 | (FIFO, owner 2026-12-13; the matching code needs no ADR, but it reads the data the ADR defines.) Realised P&L per sale = (sale price − matched cost) × quantity under FIFO, computed on the adjusted basis of REQ-1515 and shown as price gain on the cost paid plus the separate adjustment line (REQ-1517; the sum is a return measure, not cash received), in US dollars: the sale proceeds at the sale date's NBG rate, the matched cost at each matched lot's buy-date rate. Unrealised P&L per holding = market value − cost of the lots still held. In USD, realised plus unrealised equals the total gain since inception of the Portfolios tab: every flow is converted at its own date's rate and the held quantity is valued at today's rate. The Analytics gain since inception is the same figure (end value at today's rate − money put in at buy-date rates + money taken out at sale-date rates); for a shorter window Analytics' gain starts from the window's start value and is not expected to equal realised + unrealised. Analytics values a held non-USD lot at the daily rate on the way, Portfolios at buy-date cost and today's rate; the two agree at the end date and differ only on the path. | G1 | must |
| REQ-1504 | Holdings after sales: quantity held = buys − sales per symbol (by FIFO, per lot). A position sold in full leaves the holdings table; its realised gain stays in a "Closed positions" block of the Portfolios tab. | G1 | must |
| REQ-1505 | TWR: a sale is money leaving the portfolio (owner, 2026-12-13). On the sale date the book's flow is minus the proceeds (adjusted quantity × adjusted sale price, REQ-1515, in USD); the value is the remaining quantity × that day's close. Daily return = (V(i) − F(i)) / V(i−1) − 1, as [[SPEC-0014-analytics-batch2]] already defines, with F negative for a sale. | G1 | must |
| REQ-1506 | MWR (XIRR, act/365): each sale is a positive cash flow dated the sale date, amount = proceeds in USD; buys stay negative; the end value is the remaining holdings. "Money taken out" in the performance table is the sum of proceeds, no longer 0, and the note "withdrawals are 0" is removed. | G1 | must |
| REQ-1507 | Contributions and Brinson (on the adjusted basis of REQ-1515): weights each day use the remaining holdings; a sold holding contributes up to its sale date and nothing after; a sale's own gap between sale price and close counts to that holding on the sale date. Brinson effects still add up to the active return (residual shown, as now). | G1 | must |
| REQ-1508 | Entered price (D-072): on the lot's entry day (its first close on or after the buy date) the book's flow is F = adjusted quantity × the adjusted entry price in USD (REQ-1515, buy-date NBG rate) and the value is V = adjusted quantity × that day's adjusted close. The first-day gap is therefore measured on the adjusted basis: V / F = raw close(d) / entered price, so a dividend-adjusted history never shows a false -15 % or +x % on day one; only the real gap between the entered price and that day's raw close remains. How the gain between entered price and close enters each measure: **(a) First lot, or a lot bought when nothing was held the day before (V(i−1) = 0):** the flow is the start. TWR's first return is V / F − 1 (not 0 as now); MWR's first cash flow is −F dated the entry day (not −V); "value at start" and the start of the gain are F, so the gain includes V − F. **(b) A later lot, bought while something is held:** the day's return is (V − F) / V(i−1) − 1 with F at the entered price; the lot's own gain V_lot − F_lot therefore lands in that one day's return, diluted by the whole book's prior value (the rule is the same, so it is smaller than the lot's own return; this is the honest effect, shown in AC-1503b). MWR's flow on that date is −F (the entered amount). Contributions count F, not V. **(c)** Portfolios shows for the lot close / adjusted entry price − 1 (adjusted close ÷ the adjusted entry price of REQ-1515; with raw = adjusted this is close / entered price − 1) (local, FX and USD parts as in SPEC-0010), the same as the book's own return of that lot. | G1 | must |
| REQ-1511 | Code changes the sales need in `web/lib/wm/performance.ts`, `attribution.ts`, `batch2.ts` (all currently assume flows ≥ 0 and withdrawals = 0): (1) `buildBook` keeps a day on which a position is sold in full on the same day it was bought or held (it must not skip `held === 0` when that day's flow is not 0); (2) the book carries inflow and outflow separately (flow = inflow − outflow), so a buy and a sale on one day are not netted away; (3) `periodPerformance` MWR adds every nonzero flow, a sale as a positive amount for the investor and a buy as a negative one (today only `flow > 0`); (4) contributions = sum of inflows after the start, withdrawals = sum of outflows, and gain = end value − start value − contributions + withdrawals (today withdrawals are hard-coded 0 and ignored); (5) `contributionsByYear` counts inflows only and a matching "taken out by year" counts outflows; (6) Brinson's per-key flows (`part.flow`) are signed, a key sold in full keeps its flows and its value 0 afterwards, and the effects still add up to the active return; (7) `twrDaily` returns V/F − 1 on the first day after a day with nothing held (REQ-1508 a) instead of 0. | G1 | must |
| REQ-1512 | Dates. A sale enters the book by the rule buys use: at its ticker's first stored close on or after the sale date (a sale on a Sunday lands on Monday's close; a sale dated before the ticker's first stored close lands on that first close, as a buy does). A sale dated after the ticker's last stored close has no close to land on: the book leaves it out and lists the symbol as "sale pending", as it does a buy; it is applied when the next close arrives. The database trigger checks the held quantity on calendar dates (buys dated on or before the sale date, less earlier sales); the book maps buys and sales with the same function, which never moves a sale before a buy dated on or before it, so the two agree and a sale can never exceed the quantity the book holds. | G1 | must |
| REQ-1509 | FX: a non-USD buy or sale price is in the instrument's quote currency and is converted to USD at the rate in force on its own date, exactly as buys are converted today ([[SPEC-0010-multi-currency-and-positioning-fix]], REQ-1013: NBG's last set-on rate, valid from the next day; ECB cross where NBG publishes none; a date before the first rate has no USD value and a sale on it is refused). Realised P&L therefore includes the currency effect, split as in the Portfolios tab: price return, FX return, together the USD return. | G1 | must |
| REQ-1510 | Sell form on the Portfolios tab beside the add-lot form: symbol (a held one), quantity, sale price, sale date; the form shows the quantity held on that date and refuses a larger one. A sale appears in a "Sales" list with realised P&L per row; a sale can be edited or deleted freely, and the trigger re-checks the holding (owner, 2026-12-13). Each holding row has a "Sell" button that opens the form pre-filled with the symbol and the held quantity (owner, 2026-12-13); there is no separate second form to find. Usable at 375 px width, light and dark. | G8 | must |
| REQ-1513 | Ingest stores, next to the adjusted close of each date, the raw close and the split factor. **Yahoo (yfinance):** the download asks for the unadjusted fields, `auto_adjust=False` and `actions=True`, and reads `Adj Close` (stored as today's value; it equals what `auto_adjust=True` gives, dividend- and split-adjusted), `Close` and `Stock Splits`. Yahoo's `Close` with `auto_adjust=False` is split-adjusted but not dividend-adjusted, so the raw close actually quoted on date d is `Close(d)` × S(d), where S(d) is the product of the `Stock Splits` ratios (2.0 for a 2:1 split) with an ex-date after d, taken from the same full-history download. **Chosen storage: the raw close is the price quoted on that day**; it is computed once at ingest as above and never rewritten, because a later split halves Yahoo's `Close` of old dates and doubles S(d) in the same step, leaving the product unchanged (a new vintage is written only if the source corrects a day, as `_changed` does for any value). The split ratio is stored per ex-date (1 on other dates). The cumulative factor S(d) used for quantities is computed at read time from the stored ratios, not stored. Currency handling is the same as for the adjusted close (minor units divided as in `MINOR_UNITS`). **FMP (SPY only):** the stored adjusted value is `adjClose` of the dividend-adjusted endpoint, which returns no raw close. FMP lists a non-adjusted historical endpoint; that it exists on the free plan and what it returns is **not verified** here (no source in the code or the docs; to check in the plan). Until verified, a series from FMP has no raw close and REQ-1516 applies to its lots. SPY has had no split in the stored history, but that too is not verified from a source. Where and how the two extra values are stored is decided by the data-model ADR. | G1 | must |
| REQ-1514 | Backfill and restatement. (a) A one-time backfill fills the raw close and the split ratio for the whole existing history of every price series Yahoo serves, from one full-history download per ticker, run by the ingest job in a manual mode; it records a run and is safe to repeat. The job counts, per ticker, the raw closes and the split ex-dates it stored, in the backfill and in the daily run. For a public ticker it prints one line "raw closes stored: N, splits stored: M" (N dates with a raw close, M split ex-dates). For an owner-only ticker the two counts are written to the run's record in `core.job_runs`, which only the owner reads, and the public log prints one total over all owner-only tickers: N and M together would identify a private ticker in the public log ([[ADR-0105-sales-table-and-raw-close-storage]]; owner, 2026-12-15). (b) The adjusted close of old dates is restated by the source with every new dividend or split, so the ratio adjusted ÷ raw is **not stored**: it is computed at read time from the latest stored adjusted close and the stored raw close of the same date; the raw close and the split ratios do not change with a dividend or a new split (REQ-1513). (c) (Owner, 2026-12-15.) The daily run downloads a recent window, with the dividends and splits of that window. The full history of a ticker is downloaded, and its adjusted closes restated, only when the answer shows a dividend or split that is not stored yet — a new ex-date, or a changed amount on a stored one — in the manual backfill of (a), and in the periodic full check that catches a dividend the window missed or the source reported late ([[ADR-0105-sales-table-and-raw-close-storage]] sets the window, the check and its period). To tell, the dividend of each ex-date is stored beside the raw close and the split ratio, compared exactly; no return is computed from it (§3). A restated adjusted close is written as a new vintage only when it differs from the latest stored one by more than the tolerance that ADR sets, so that noise in the source's figure is never stored; the raw close and the split ratio are compared exactly. A run whose answer lacks raw close, splits or dividends for a date that had them stores nothing for that ticker and is recorded as failed, so history is never half restated. | G1 | must |
| REQ-1515 | Conversion at computation time, for every entered buy and every entered sale, with d the date the book lands the entry on (REQ-1508, REQ-1512), A(d) the latest stored adjusted close, R(d) the stored raw close and S(d) the cumulative split factor = the product of the split ratios with an ex-date after d (an entry on the ex-date itself is already in post-split terms, so S = 1): **adjusted price = entered price × A(d) ÷ R(d)**; **adjusted quantity = entered quantity × S(d)**. So a buy of 10 at 200 before a 2:1 split is 20 shares at 100 today. The dividend part of A(d) ÷ R(d) is applied once, inside A(d); the split part appears in A(d) ÷ R(d) as 1/S(d), which is why the adjusted price × adjusted quantity differs from the entered price × entered quantity only by the dividend effect, never by a split. Total value uses adjusted quantity × adjusted close, flows use adjusted quantity × adjusted price (buys positive, sales negative), cost basis for FIFO uses adjusted quantities and prices, and the result flows through TWR, MWR (flows and end value), contributions and Brinson exactly as REQ-1505 to REQ-1508 define, on this basis. Nothing about the owner's form changes: the owner keeps entering real prices and quantities, and the records are never rewritten. | G1 | must |
| REQ-1516 | A lot or sale whose date has no stored raw close (an older series before the backfill, an FMP series, a missing day) is **refused, not guessed**: Analytics leaves it out of the book and lists the symbol and date as "adjusted basis unavailable"; Portfolios shows "—" for its return and the same note. A ratio is never taken as 1 silently. Chosen over a fallback to the entered price at the adjusted close, because that fallback reproduces exactly the false -15 % or -50 % the owner is removing, and a missing number is visible while a wrong one is not (G1). The trigger of REQ-1501 reads the stored split ratios; for a ticker with no stored split data at all (no backfill yet) the sale is refused with the plain message "split data for this ticker is not loaded yet", never counted as split factor 1. | G1 | must |
| REQ-1517 | Portfolios uses the same rule of REQ-1515 through the same function as Analytics, so both tabs show the total return of a lot and agree. Owner's decision, 2026-12-13: every return percentage (TWR, MWR, per-lot return, Brinson, contributions) uses the conversion rule and is labelled "Total return, dividends reinvested". Money amounts shown to the owner use the cost actually paid, never the adjusted cost. Per holding (and per sale) the row shows, one meaning each: **Cost paid** = entered quantity × entered price, unchanged (1 000 in the dividend case); **Market value** = actual quantity held today × latest close (1 100); **Price gain** = market value − cost paid (100); **Dividends and adjustments (approx.)** = cost paid − adjusted cost (150), the amount the price adjustment removes, an approximation and not cash dividends received; **Total gain** = market value + that line − cost paid (250). The "adjusted cost" (quantity × adjusted price, 850) is internal and is not shown. The two views reconcile: market value − adjusted cost = 1 100 − 850 = 250 = 1 100 + 150 − 1 000. The total gain is a return measure with dividends reinvested through the adjustment, not cash received. Realised P&L uses the same split: proceeds − cost paid (FIFO) is the price gain of the sold part, plus the adjustment line for the sold part (its share of the cost-paid-minus-adjusted-cost gap, by FIFO quantity). Money figures on Analytics (money put in, start value, gain) are likewise cost-paid based, with the adjustment as its own line; only the percentages come from the adjusted-basis flows. Quantity: the row shows the quantity held today, in today's (post-split) shares, what the broker shows, with the entered figures ("bought 10 at 200") in the row's detail. The "Sell" button pre-fills that quantity held today in today's shares; a sale dated before a split is entered in the shares of its own date (REQ-1501 counts and refuses in that basis), and the form shows the held quantity for the chosen date in that basis. | G1 | must |

## 5. Acceptance criteria

Hand-computed example used by AC-1501 to AC-1504. One US-dollar stock, no fees. Day 0: buy 10 at 100, close 100.
Day 1: close 110. Day 2: close 111, sell 4 at 112. Day 3: close 115. Flows follow REQ-1505 and REQ-1508. In this example and in D-072 examples A and B below raw close = adjusted close on
every day (no dividend, no split), so the adjusted basis of REQ-1515 changes nothing; the two cases after them add the
dividend and the split.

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
- Dividend case (REQ-1515). The owner bought 10 shares at an entered price of 100 on day d. That day's raw close was 100.
  Because of dividends paid since, today's stored adjusted close for day d is 85 (ratio A ÷ R = 85 / 100 = 0.85). Today
  the raw close is 110 and the adjusted close is 110 (the latest day is not changed by later dividends). Step by step:
  adjusted entry price = 100 × 85 / 100 = **85**; adjusted quantity = 10 × 1 = 10 (no split); adjusted cost = 10 × 85 =
  850; value = 10 × 110 = 1 100; **total return = 110 / 85 − 1 = +29.4118 %**; gain 1 100 − 850 = **+250**. The false
  numbers: comparing the entered 100 with today's close gives 110 / 100 − 1 = **+10.0000 %** (the dividends are lost), and
  on day d itself the old Analytics start (close 85 against entered 100) shows 85 / 100 − 1 = **−15 %**. On the new basis
  the day-d gap is V / F − 1 = (10 × 85) / (10 × 85) − 1 = 0 %, because the entered price equals the raw close.
  Portfolios shows (owner's decision, 2026-12-13): Cost paid 1 000, Market value 1 100, Price gain 1 100 − 1 000 = +100,
  Dividends and adjustments (approx.) 1 000 − 850 = +150, Total gain 1 100 + 150 − 1 000 = **+250**; the return is
  +29.41 %, "Total return, dividends reinvested". Both views reconcile: 10 × 110 − 850 = 250 = 1 100 + 150 − 1 000.
  Internally the MWR flows are −850 on day d and +1 100 at the end (adjusted, not shown as money in); TWR since the
  entry day +29.4118 %.
- Split case (REQ-1515). Buy 10 at an entered price of 200 on day d, raw close that day 200. A 2:1 split follows
  (Yahoo ratio 2.0, ex-date after d), so the stored adjusted (split-adjusted, no dividends) close for day d is 100 and
  S(d) = 2. Today the raw and adjusted close are both 105. Adjusted quantity = 10 × 2 = **20**; adjusted entry price =
  200 × 100 / 200 = **100**; adjusted cost = 20 × 100 = 2 000 (equal to the entered 10 × 200 = 2 000, a split changes
  no money); value = 20 × 105 = 2 100; **return = 105 / 100 − 1 = +5.0000 %**; gain **+100**. The false number: comparing
  the entered 200 with today's close gives 105 / 200 − 1 = **−47.5 %**; with the split-adjusted close of day d (100) as the start and
  the entered price of 200 as the entered amount, a day-one comparison shows 100 / 200 − 1 = −50 %.
- Sale after the split (continues the split case). The owner sells 5 of the 20 shares at an entered price of 105 on a
  day when the raw and adjusted close are 105 (S = 1, ratio 1): adjusted sale price 105, quantity 5, proceeds 525.
  FIFO matched cost = 5 × 100 = 500, **realised +25**. Held 15 shares: value 15 × 105 = 1 575, cost 15 × 100 = 1 500,
  **unrealised +75**; realised + unrealised = **100**, equal to the total gain above. On the displayed split: cost paid
  of the sold part = 5 / 20 × 2 000 = 500, proceeds 525, price gain 25, adjustment 0 (no dividend), realised **25**.
  The trigger check: shares held on
  the sale date in that day's basis = 10 × 2 = 20 ≥ 5, accepted; a sale of 25 is refused with "You hold 20 on that
  date".
- Combined case (REQ-1515): see AC-1518; its steps are: adjusted entry 200 × 90 / 200 = 90; quantity 10 × 2 = 20;
  adjusted cost (internal) 1 800 against cost paid 2 000; value 2 100; return 105 / 90 − 1 = +16.6667 %. Displayed: price
  gain 2 100 − 2 000 = +100, dividends and adjustments (approx.) 2 000 − 1 800 = +200, total gain 2 100 + 200 − 2 000 =
  **+300** = 20 × 105 − 1 800.
- Realised in the dividend case (sell 4 of the 10 at an entered 110 on a day with raw = adjusted = 110): cost paid
  4 × 100 = 400, proceeds 440, price gain +40, adjustment 4 / 10 × 150 = +60, realised **+100**; on the adjusted
  basis 4 × (110 − 85) = 100, the same. Remaining 6: market value 660, cost paid 600, price gain +60, adjustment 90, total
  gain +150; 100 + 150 = 250, the total above.
- Examples A and B and the first example (AC-1501 to AC-1503b) have raw close = adjusted close on every day and no
  split, so the adjusted basis of REQ-1515 equals the entered one and every flow, gain and return in them is unchanged;
  there the cost paid equals the adjusted cost and the adjustment line is 0.

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-1501 | Given the example above, when the book is built, then TWR is +15.414 %, the flows are −1 000 / +448 / +690, money out is 448, gain is 138 | Performance table: money taken out 448, TWR 15.41 %, no "withdrawals are 0" note | Unit test in `web/tests/` (new file for this spec) against these hand values; a sign flipped on the sale flow turns it red |
| AC-1502 | Given the example, when P&L is computed, then realised is +48, unrealised is +90 and their sum is the total gain | Portfolios tab: realised +48, unrealised +90, "Closed positions" empty | Unit test, same file |
| AC-1503a | Given example A (first lot 10 entered at 98, close 100, next close 102), when the book is built, then the first TWR return is +2.0408 %, TWR is +4.0816 %, the MWR flows are −980 and +1 020, start value 980, gain 40, and the Portfolios return for the lot is +4.0816 % | The lot shows +4.08 % on Portfolios and the Analytics since-inception TWR shows the same +4.08 % | Unit test in the new file in `web/tests/` on `buildBook` / `periodPerformance` and the holdings return; e2e on the demo portfolio (`web/e2e/fake-supabase.ts`) |
| AC-1503b | Given example B (continue A; day 2 close 105, 5 more entered at 104), when the book is built, then that day's return is +3.4314 % (not +2.9412 %), TWR through day 2 is +7.6531 %, the MWR flows are −980, −520, +1 575 and the gain is 75 | Analytics performance table: money put in 520 after the start (adjusted), gain 75 (adjusted) | Unit test, same file; setting F to quantity × close instead of × entered price turns it red || AC-1504 | Given the full-sale example (A sold in full at 112 on day 2, B held), when the book is built, then A leaves Holdings and appears under Closed positions with realised +120, A's contribution is 0 on day 3 and the contributions add up (Cariño-linked) to the TWR of +8.0 %, the MWR flows are −1 500, +1 120, +500, and the Brinson effects add up to the active return with residual 0 (to 1e-9) | Holdings has no row for A; Closed positions shows it | Unit test (this book, Brinson sum check, same-day buy-and-full-sale book keeps its flow per REQ-1511 (1)); e2e |
| AC-1505 | Given a sale larger than the holding on its date, or dated before the first buy, or a later edit or delete of a buy that would make a sale exceed the holding, when saved, then the database refuses | Nothing is saved; the sell form shows "You hold N on that date" (N is the held quantity) | Database test in `tests/db/test_portfolio_access.py` for the refusal; Playwright check in `web/e2e/portfolio.spec.ts` that the message text appears and the Sales list is unchanged |
| AC-1506 | Given the roles owner, another owner, viewer, anon and `ingest_writer`, when each tries select, insert, update and delete on `portfolio.sales`, then: the owner succeeds on rows of their own portfolios only; another owner and a viewer read 0 rows and write 0 (an insert into someone else's portfolio is refused); anon and `ingest_writer` get permission denied on all four | Not visible on screen — a test proves it | Database test in `tests/db/test_portfolio_access.py`, one assertion per role and operation |
| AC-1507 | Given the migration is applied to a database holding lots, then the lot count and every lot row are unchanged; the down script restores the previous state | Not visible on screen — a test proves it | Database test: row counts and checksums before and after, up and down |
| AC-1508 | Given one euro share bought at 1.00 EUR when EUR/USD was 1.10 and sold at 1.20 EUR when it was 1.20, when P&L is computed, then cost is 1.10 USD, proceeds 1.44 USD, realised +0.34 USD; price return +20 %, FX return 1.20 / 1.10 − 1 = +9.09 %, USD return 1.44 / 1.10 − 1 = +30.91 % (1.20 × 1.0909 − 1); and for a euro share still held at today's rate 1.25 after a 1.00 EUR buy at 1.10, unrealised in USD = 1.25 − 1.10 = 0.15 and the Analytics since-inception gain is the same 0.15 | The sale row shows USD cost, proceeds, and the price / FX split | Unit test with fixed rates; a rate missing on the sale date uses the rate in force (REQ-1509); a date before the first rate is refused |
| AC-1509 | Given the sell form, when used at 375 px and 1440 px, light and dark, then these are present: the held quantity for the chosen date, the refusal message after an oversized sale, and the saved sale in the Sales list with its realised P&L | You open Portfolios on your phone, add a sale, and see it in the Sales list | Screenshots and assertions in `web/e2e/portfolio.spec.ts` on the test ids `sell-form`, `sale-held-qty`, `sale-error`, `sales-list`, `closed-positions` (final ids fixed in the plan) |
| AC-1510 | Given a sale on a Sunday, and a sale dated after the ticker's last stored close, when the book is built, then the first lands on Monday's close and the second is listed as "sale pending" with the holding unchanged; trigger and book agree on the held quantity | The pending sale is named in a note under the Sales list | Unit test on `buildBook`; database test that the trigger uses calendar dates (REQ-1512) |

| AC-1511 | Given the dividend case (entered 100, raw 100, adjusted that day 85, today raw = adjusted = 110, 10 shares), when the book is built and the lot is valued, then adjusted entry price is 85, adjusted cost 850 (internal), return +29.4118 %, internal MWR flows −850 and +1 100, and the day-d first return is 0 % (not −15 %); Portfolios shows Cost paid 1 000, Market value 1 100, Price gain +100, Dividends and adjustments (approx.) +150, Total gain +250 (= 10 × 110 − 850 = 1 100 + 150 − 1 000) and +29.41 % "Total return, dividends reinvested" | The lot shows +29.41 % on Portfolios and the same +29.41 % as since-inception TWR on Analytics | Unit test in the new file in `web/tests/` against these hand values, one function used by both tabs; a ratio taken as 1 turns it red (+10 %) |
| AC-1512 | Given the split case (buy 10 at 200, raw 200, adjusted 100, 2:1 split after, today 105), when valued, then adjusted quantity is 20, adjusted entry 100, cost 2 000, return +5.0000 %, gain +100 on both tabs, and Portfolios shows 20 shares with "bought 10 at 200" in the detail | Portfolios shows +5.00 % (not −47.50 %) and 20 shares | Unit test, same file; a missing quantity factor turns it red (gain 10 × 105 − 2 000 = −950 against the cost paid, or return −47.5 %) |
| AC-1513 | Given the split case and a sale of 5 shares at 105 after the split, when P&L is computed, then adjusted sale quantity 5, FIFO cost 5 × 100 = 500, realised +25 (cost paid 5 / 20 × 2 000 = 500, proceeds 525, price gain 25, adjustment 0), unrealised +75, sum +100 and internal MWR flows −2 000, +525, +1 575; given a sale of 25, then the trigger refuses it with "You hold 20 on that date" and a sale of 20 is accepted | The sale of 5 appears in the Sales list with realised +25; the 25 is refused with the message | Unit test (P&L and flows), database test in `tests/db/test_portfolio_access.py` (trigger counts shares in the sale date's basis), Playwright check of the message in `web/e2e/portfolio.spec.ts` |
| AC-1514 | Given a yfinance frame fetched with `auto_adjust=False, actions=True` holding `Close`, `Adj Close` and `Stock Splits` for one ticker with a 2:1 split, when parsed, then the stored adjusted close is `Adj Close`, the stored raw close is `Close` × the product of later split ratios (200 for a day whose frame `Close` is 100 before the split), the split ratio 2.0 is stored on its ex-date and 1 elsewhere, the frame's `Dividends` amount is stored on its ex-date and 0 elsewhere, and pence-quoted tickers are divided by 100 as before | Not visible on screen — a test proves it | Unit test in `tests/` on the parser with a fixture frame (the existing price-adapter tests' pattern); one manual run of the real Yahoo download after the build (L-009): `python -m ingest` prices run for one public ticker whose log shows "raw closes stored: N, splits stored: M" with N equal to the stored adjusted dates and M matching the ticker's known splits; a unit test that an owner-only ticker's counts appear in the run record and not in the printed lines, which carry one total |
| AC-1515 | Given stored history before the backfill, when the backfill runs twice, then raw close and split ratio exist for every stored date, the second run writes nothing, and the adjusted closes are unchanged; given a new dividend that restates the adjusted history, when the daily run executes, then the new adjusted closes are stored as a new vintage, the raw closes are not rewritten, and the ratio read for an old date is the new one; given an answer lacking raw closes, then nothing is stored for that ticker and the run is recorded as failed | Not visible on screen — a test proves it | Database-backed ingest test with a fake download, same pattern as the existing job tests; the first real backfill is run by hand once and its row counts are checked |
| AC-1517 | Given the dividend case, when the Portfolios row and the lot detail are rendered, then the labels and values are exactly Cost paid 1 000, Market value 1 100, Price gain +100, Dividends and adjustments (approx.) +150, Total gain +250, and the return reads "+29.41 % Total return, dividends reinvested", with the note that the adjustment line is not cash dividends and the total gain is not cash received; "Adjusted cost" and 850 appear nowhere on screen; the Analytics performance table shows money put in as cost paid with the adjustment as its own line, and every return percentage carries the "dividends reinvested" label | The row reads Cost paid, Market value, Price gain, Dividends and adjustments (approx.), Total gain, and the note is under the row's detail | Playwright check of the label texts and values in `web/e2e/portfolio.spec.ts` on the demo portfolio (test ids fixed in the plan) and a unit test of the label function |
| AC-1518 | Given the combined case: buy 10 at an entered 200 (raw 200) on day d; later a 2:1 split and dividends, so today's stored adjusted close for day d is 90 (the split-adjusted 100 × 0.9); today raw = adjusted = 105; then adjusted quantity 20, adjusted entry price 200 × 90 / 200 = 90, internal adjusted cost 20 × 90 = 1 800; displayed Cost paid 2 000, Market value 20 × 105 = 2 100, Price gain +100, Dividends and adjustments (approx.) +200, Total gain +300 (= 20 × 105 − 1 800 = 2 100 + 200 − 2 000), return +16.6667 % (105 / 90 − 1), the day-d first return is 0 %, and the false comparisons are 105 / 200 − 1 = −47.5 % (price only) and 90 / 200 − 1 = −55 % (adjusted close against entered price) | Portfolios and Analytics both show +16.67 % | Unit test, same file; dropping either the split factor or the ratio turns it red |
| AC-1519 | Given a split with ex-date x (S = 2 for entries dated before x, S = 1 for entries dated on or after x, one rule in the book, the trigger and the form), when 10 shares are bought on the day before x and 10 more on x at the post-split price 100, then the first is 20 adjusted shares and the second 10; a sale of 30 on x is accepted and a sale of 31 on x is refused with "You hold 30 on that date"; a sale of 4 shares dated before x counts as 8 adjusted shares and is entered in that date's shares; the Sell button pre-fills the quantity held today in today's shares (30, or the remainder after sales) | The form shows "You hold 30 on that date" for the date x and the pre-filled quantity from the button | Unit test of the conversion function and the held-quantity function, database test of the trigger with the same cases in `tests/db/test_portfolio_access.py`, Playwright check of the pre-fill |
| AC-1520 | Given the dividend case and a sale of 4 of the 10 shares at an entered 110 (raw = adjusted = 110), when the sale is shown, then cost paid is 400, proceeds 440, price gain +40, dividends and adjustments (approx.) 4 / 10 × 150 = +60, realised +100, equal to 4 × (110 − 85) = 100 on the adjusted basis; and in the split-only case a sale of 5 shares at 105 shows cost paid 5 / 20 × 2 000 = 500, proceeds 525, price gain +25, adjustment 0, realised +25 | The Sales list row shows cost paid, proceeds, price gain, the adjustment line and realised | Unit test, same file, one assertion per figure and the reconciliation of both views |
| AC-1516 | Given a lot whose date has no raw close, when the book is built, then the lot is left out of Analytics and named "adjusted basis unavailable" with its date, Portfolios shows "—" for its return with the same note, and no number is computed with a ratio of 1 | The note is visible under the Holdings and Analytics tables | Unit test on the conversion function and a Playwright check in `web/e2e/portfolio.spec.ts` |

## 6. Success measures and evals

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-001 | Hand-computed example reproduced | exact to 4 decimals (TWR, flows, P&L) | AC-1501, AC-1502 unit tests | Every change |
| M-002 | Analytics and Portfolios return for the same lot | difference 0 (within rounding to 4 decimals) on the demo portfolio | AC-1503 test | Every change |
| M-003 | No data lost by the migration | 0 changed or missing lot rows | AC-1507 database test | Every change to the migration; before it is applied |
| M-004 | The two hand cases (dividend, split) reproduced | exact to 4 decimals (+29.4118 %, +5.0000 %, realised +25) | AC-1511 to AC-1513 unit tests | Every change |
| M-005 | Series with the raw close and split ratio stored after the backfill | every Yahoo-sourced price series, every stored date | AC-1515 test, then the backfill run's per-ticker counts "raw closes stored: N, splits stored: M" — for a public ticker from the log line, for an owner-only ticker from the run's record in `core.job_runs` — compared with the adjusted date count of the same ticker (a count query on `markets.observations`, run by hand once); the daily run records the same counts | After the backfill, then weekly at stage 6 |

## 7. Non-functional requirements

- Security: `portfolio.sales` is owner-only exactly like lots ([[ADR-0101-data-and-access-model]], G9); the trigger and
  the policy are tested by a role that is not the owner. No secret or token is involved.
- Speed: the position and FIFO matching are computed in code from a handful of rows; no new external call (G6).
- Accessibility and layout: the same pattern as the add-lot form; text in English, as the existing Portfolio pages.
- Method note: the methodology drawer of Analytics states the sale flow convention, the FIFO cost basis, and that
  entered prices and quantities are put on the adjusted basis (price × adjusted ÷ raw, quantity × split factor).
- Source terms: raw closes come from the same personal-use sources as the adjusted ones; the series stay owner-only
  (`core.sources.shareable = false`), so the new values are not shown to a viewer.
- Speed: the backfill is one download per ticker, once; the daily run reads a recent window and downloads a full
  history only as REQ-1514 (c) says.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| Sale price differs from that day's close | the sale's gap counts as a gain or loss on the sale day, not on the next day | stated in REQ-1505 and REQ-1507; shown in the example |
| Editing or deleting an old buy breaks a later sale | holdings go negative | the trigger of REQ-1501 refuses it; the message names the sale |
| XIRR over very short histories is meaningless | page would show a huge number | "—" outside the solver's bound, as today |
| Old analytics numbers change after the entered-price rule | owner sees different returns than last week | stated in the change note of the PR; the new numbers match Portfolios |
| Cost basis method differs from what the owner's tax view needs | realised P&L differs from a tax statement | this is performance reporting, not tax; FIFO is the owner's decision |
| Yahoo restates history (a data correction, or a split that changes `Close` of old dates) | a stored raw close is wrong for old dates | the raw close is stored as quoted on the day and never recomputed by later splits (REQ-1513); only a source correction of that day writes a new vintage, and the full-history download keeps S(d) complete |
| Yahoo's split ratio for an exotic action (reverse split, spin-off) is wrong or missing | quantity factor off | a reverse split (ratio 0.5) uses the same product rule and gets a case in the AC-1514 test; spin-offs are out of scope and show as a gap the owner sees |
| FMP raw close not available (unverified, REQ-1513) | SPY lots show "adjusted basis unavailable" | refuse-not-guess (REQ-1516); the plan verifies the endpoint |
| Returns change for old dividend-paying lots (up) and split lots (back to normal) | the owner sees different numbers than last week | stated in the change note of the PR; hand cases show why |
| Adjusted history changes with every dividend | the ratio for an old date moves | ratio computed at read time from the latest stored adjusted and the stored raw (REQ-1514 b) |
| Assumption: a sale's price is entered in the instrument's quote currency | wrong FX if entered in USD for a non-USD lot | the form labels the currency, as the add-lot form does |

## 9. Open questions

None for the owner. All six earlier questions are decided (owner, 2026-12-13): cost basis FIFO; sale proceeds leave the
portfolio (a withdrawal); no short sales; dividends as cash flows out of scope; sales editable and deletable freely,
re-checked by the trigger; a "Sell" button on each holding row, pre-filled with the symbol and the held quantity.

One fact is not verified and is checked in the plan, not asked of the owner (L-012): whether FMP's non-adjusted
endpoint exists on the free plan and what it returns (REQ-1513). (The second one of the first version — whether the
daily job's start date reaches a series' first stored date — no longer arises: the daily run reads a recent window,
REQ-1514 c.)

## Change history

- 2026-12-13 — first version (draft), covering D-071 and D-072.
- 2026-12-13 — review round 1: D-072 convention made exact (REQ-1508, examples A and B); code changes named (REQ-1511);
  dates (REQ-1512); FX and gain conventions narrowed (REQ-1503, REQ-1509, AC-1508); REQ-1501 and REQ-1503 marked as
  recommendations with the ADR dependency; ACs made precise.
- 2026-12-13 — the owner's six decisions recorded as decided (open questions closed); adjusted vs raw prices added:
  REQ-1513 to REQ-1517, AC-1511 to AC-1516, M-004, M-005; REQ-1501, REQ-1502, REQ-1505, REQ-1507, REQ-1508, REQ-1510
  amended; the data-model ADR now also covers where the raw close and split ratio are stored.
- 2026-12-13 — review fixes: owner's decision on money labels (cost paid, market value, price gain, "Dividends and
  adjustments (approx.)", total gain; returns labelled "dividends reinvested"; adjusted cost internal only) and the
  "not cash" statement (REQ-1517, AC-1517, AC-1520); one ex-date rule S(d) for book, trigger and form (REQ-1501, AC-1519); combined
  split and dividend example (AC-1518); raw close stored as quoted and never rewritten, REQ-1514 (b) and (c) reconciled;
  REQ-1508 (c) on the adjusted entry price; named log line for the live run and M-005; Sell pre-fill basis.
- 2026-12-15 — reopened for a narrow change the owner agreed to with [[ADR-0105-sales-table-and-raw-close-storage]]
  (owner, 2026-12-15): REQ-1514 (a), AC-1514 and M-005 — an owner-only ticker's counts go to the owner-only run
  record, the public log carries one total; REQ-1514 (c) — the daily run reads a recent window, and a full history is
  downloaded only on a new dividend or split ex-date, in the manual backfill and in the periodic full check, with a
  tolerance for restated adjusted closes. Two lines that referred to the old (c) follow it (§7 speed, §9). Nothing
  else changed. Needs the owner's `/approve spec 0015` again.
