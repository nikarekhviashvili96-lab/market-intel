---
id: companies-valuation-control
type: domain
title: Companies — the control calculations of the valuation for Microsoft, Walmart and Boeing, worked by hand on 2026-12-30, with the rules of 2027-01-01
status: living
updated: 2027-01-02
related:
  - "[[SPEC-0027-companies-stage-2-valuation]]"
  - "[[PLAN-0018-companies-stage-2-valuation]]"
  - "[[companies-control-numbers]]"
  - "[[companies-valuation-inputs]]"
  - "[[companies-sources]]"
---

# The valuation, calculated by hand for three companies (PLAN-0018 T3, SPEC-0027 §4k)

This document is for a reader who knows finance and does not read code. For Microsoft, Walmart and Boeing it writes out
the valuation of [[SPEC-0027-companies-stage-2-valuation]] step by step: every input with its filing, then the
arithmetic of §4b to §4f, so that each line can be followed with a calculator. It was made by a builder who did not see
the engine that the site will use, from the specification alone. A test (`tests/test_valuation_control.py`) puts the inputs of this document into the
engine: on 30 December both gave the same value per share in all seven cases, far beyond the cent. If they ever differ,
one of the two is wrong and has to be found.

**Recalculated on 2 January 2027** for two rules of the owner of 2027-01-01: growth fades from its start each year
(§4b, "The path of growth"), and a proven return on new capital falls slowly to its cost (§4d, rule A). The calculation
by hand got its own code for both, written from the specification and checked on the specification's own examples; whoever
wrote it had seen the engine, so for these two rules it is no longer blind. Both again give the same value in all seven
cases. Base before and after: Microsoft 340.76 and 249.28, Walmart 40.18 and 40.39, Boeing 57.03 and 44.33.

**These are values under the stated assumptions, on one day, by one fixed rule. They are not advice and not a forecast
of a price.** Every assumption below is an assumption; the rule that made it is named beside it.

## How to read the numbers

- Money is in millions of US dollars, share counts in millions, value per share in dollars.
- **Shown rounded, calculated with full precision.** Every table shows rounded figures; the calculation behind them
  never rounds before the last step (decimal arithmetic with 50 significant digits). Adding the rounded figures of a
  table can therefore differ from the printed sum by one unit of the last digit. The value per share is given to the
  cent and, in brackets, with six decimals. Rounding is half away from zero.
- The calculation is the script `tests/valuation_control/by_hand.py`; it prints every table below and reads nothing
  from the engine. All inputs and results stand at full precision in `tests/fixtures/valuation_control.json`, named
  by the ids of the specification's §4m.
- Year 0 is the last fiscal year with an annual report. Years 1 to 10 are the forecast, year 11 the terminal year.

## The day, the price and the rates: the same for all three

| Input (id of §4m) | Value | Source, and the day it was read |
|---|---:|---|
| Day of the price | 29 December 2026 | the last full trading day before this document was written |
| Close, Microsoft | 461.84 | two sources agree: `https://query1.finance.yahoo.com/v8/finance/chart/MSFT` (daily close of 2026-12-29) and CNBC's quote service `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=MSFT|WMT|BA` ("last" of 12/29/26, read before the market opened on the 30th); read 2026-12-30 |
| Close, Walmart | 124.61 | the same two sources |
| Close, Boeing | 160.87 | the same two sources |
| Risk-free rate (`risk_free`) | 5.07% | 10-year Treasury yield at constant maturity of 2026-12-29, the U.S. Treasury's own table, `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=202612`, read 2026-12-30. The Federal Reserve Board's H.15 file ended at 2026-12-28 with 5.04% when it was read; both sources give 5.04% for the 28th |
| Equity risk premium (`equity_premium`) | 4.62% | Damodaran, implied premium of 1 December 2026, solved against a Treasury rate of 4.96% ([[companies-sources]] §9). Today's rate differs from 4.96% by 0.11 point: below the 0.50 point of the warning |
| Tax rate in the cost of capital (`tax_capital`) and tax rate of year 10 and after (`tax_end`) | 21% | the US federal rate ([[companies-sources]] §7) |
| Growth for ever (`growth_forever`) | 3.00% | the lower of the risk-free rate (5.07%) and 3% (§4d) |
| Return on new capital after year 10 (`return_new_capital`) | with five own returns whose middle is above the cost of capital: it starts at the lowest of that middle, the return of year 10 and 30%, and the part above the cost halves every five years; otherwise the cost of capital | §4d, rule A |
| Timing (`timing`) | middle of the year | §4e |
| Spread of the cost of debt (`debt_spread`) | 0.40% for interest cover above 8.5 (Aaa/AAA); 1.11% for Baa2/BBB | Damodaran's table for large non-financial firms, January 2026 ([[companies-sources]] §9) |
| Beta without debt (`beta_unlevered`) | Software (System & Application) 1.25 (309 firms); Retail (General) 0.78 (23 firms); Aerospace/Defense 0.87 (79 firms) | "Betas by Sector (US)", column "Unlevered beta corrected for cash", data as of January 2026, `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/Betas.html`, read again 2026-12-30. The groups are the owner's choice of 2026-12-30 |

The closes are not the site's stored closes: no stored close existed for the builder to read. When the site stores the
close of 29 December 2026 the two must be equal; if they are not, the stored one decides and this document is
recalculated. The same holds for the risk-free rate: the specification takes the stored series from the Board's file.

## The rules, in one place

For each company the history of five years gives five values of each driver. Sorted, the second lowest is Bear, the
third (the median) is Base, the second highest is Bull (§4b, the row for five values).

- **Revenue**: the rule's rate is the start of a path and no year's growth itself. Each year keeps seven tenths of the
  distance to the growth for ever: growth of year t = 3% + (start − 3%) × 0.7^t. Year 11 grows at 3% exactly.
- **Operating margin** moves in five equal steps from the margin of year 0 to the rule's margin in year 5, and stays.
- **Tax on operating income**: the rate of year 1 is stage 1's "tax rate used" of year 0; it moves in nine equal steps
  to 21% in year 10. A forecast loss pays no tax and is carried against later operating income.
- **Reinvestment** of a year = the rise of revenue ÷ sales to capital. **Free cash flow** = operating income − tax −
  reinvestment.
- **Invested capital** is stage 1's net operating assets (total assets − cash and short-term investments − liabilities
  other than borrowings), less the long-term investments that the bridge adds as a line of its own, in every year used.
- **Discounting**: the cash flow of year t is divided by (1 + cost of capital)^(t − 0.5); the terminal value by
  (1 + cost of capital)^9.5.
- **Carrying to the day of the price**: value per share at the balance-sheet day × (1 + cost of equity)^(days ÷ 365).
  Dividends paid in between are not taken off (a stated limit of §4f).

## Microsoft: the inputs

Kind: "Steady" (§4a). Year 0: fiscal year 2026, ended 30 June 2026. Industry group: Software (System & Application).
Filings: the annual report, Form 10-K filed 2026-07-29 (SEC number 0001193125-26-323660), and the quarterly report filed
2026-10-28 (0001193125-26-436133), which repeats the balance sheet of 30 June 2026 and carries the newest count of
shares. Older years come from the annual reports filed 2025-07-30 (0000950170-25-100235), 2024-07-30
(0000950170-24-087843), 2023-07-27 (0000950170-23-035122) and 2022-07-28 (0001564590-22-026876).

| Input | Amount | Line of the filing |
|---|---:|---|
| Revenue, year 0 | 331,839 | "Total revenue", income statement |
| Operating income, year 0 | 155,237 | "Operating income"; no gain on disposals is named inside it |
| Interest expense | 3,051 | "Interest expense", Note 3 |
| Income tax ÷ income before tax | 32,185 ÷ 165,934 = 19.40% | "Provision for income taxes", "Income before income taxes": stage 1's tax rate used, the year's own rate (`tax_start`) |
| Total assets | 758,376 | balance sheet |
| Total liabilities | 315,989 | balance sheet |
| Cash and short-term investments (`cash`) | 76,843 | 20,935 + 55,908 |
| Borrowings with finance leases (`debt`) | 106,888 | current portion of long-term debt 9,227 + long-term debt 31,067 + finance lease liabilities 66,594 (Note 13) |
| Net operating assets, plain | 472,432 | 758,376 − 76,843 − (315,989 − 106,888) |
| Long-term investments (`long_term_investments`) | 36,348 | "Equity and other investments", balance sheet. Added whole: their income stands outside operating income ("Other income (expense), net") |
| Invested capital, year 0 | 436,084 | 472,432 − 36,348 |
| Pension deficit, preferred shares, non-controlling interests | none | no such line in the filing |
| Shares on the cover of the annual report | 7,425.545491 | cover, as of 23 July 2026 |
| Weighted average shares, basic and diluted | 7,429 and 7,453 | income statement |
| Diluted shares (`share_count`) | 7,449.534331 | 7,425.545491 × 7,453 ÷ 7,429 |
| Newest count of shares | 7,426.194552 | cover of the quarterly report, as of 22 October 2026; 0.01% from the count above |
| Days from the balance sheet to the price | 182 | 30 June to 29 December 2026 |

## Microsoft: the calculation (fiscal year 2026, ended 2026-06-30)

**The history behind the rules** (millions of dollars).

| Year | Revenue | Growth | Operating income used | Margin | Invested capital, year end | Sales to capital | Return after tax |
|---|---:|---:|---:|---:|---:|---:|---:|
| 2021 | 168,088 |  | 69,916 |  | 76,357 |  |  |
| 2022 | 198,270 | 17.96% | 83,383 | 42.06% | 119,577 | 2.024 | 73.95% |
| 2023 | 211,915 | 6.88% | 88,523 | 41.77% | 149,386 | 1.576 | 53.33% |
| 2024 | 245,122 | 15.67% | 109,433 | 44.64% | 257,109 | 1.206 | 44.03% |
| 2025 | 281,724 | 14.93% | 128,528 | 45.62% | 322,832 | 0.972 | 36.51% |
| 2026 | 331,839 | 17.79% | 155,237 | 46.78% | 436,084 | 0.875 | 32.98% |

**The cost of capital.**

| Line | How | Value |
|---|---:|---:|
| Market value of the shares, E | 461.84 × 7,426.194552 | 3,429,713.692 |
| Borrowings with finance leases, D | balance sheet of year 0 | 106,888 |
| Weight of debt, D ÷ (D + E) |  | 3.0223% |
| Weight of equity |  | 96.9777% |
| Beta | 1.25 × (1 + 0.79 × D ÷ E) | 1.280776 |
| Cost of equity | 5.07% + beta × 4.62% | 10.9872% |
| Interest cover | 155,237 ÷ 3,051 | 50.88 |
| Spread of the cost of debt | interest cover above 8.5: Aaa/AAA | 0.4000% |
| Cost of debt before tax | risk-free rate + spread | 5.4700% |
| Cost of capital (WACC) | weight of equity × cost of equity + weight of debt × cost of debt × 0.79 | 10.7857% |

**Base, the ten years** (millions of dollars; growth 15.67% at the start, which keeps seven tenths of its distance to 3.00% each year, margin from 46.78% to 44.64% in year 5, sales to capital 1.2060, tax from 19.40% to 21.00%, cost of capital 10.7857%).

| Year | Growth | Revenue | Margin | Operating income | Losses used | Tax rate | Tax | Reinvestment | Free cash flow | Discount factor | Present value |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 11.87% | 371,225 | 46.35% | 172,076 | 0 | 19.40% | 33,376 | 32,658 | 106,042 | 0.950075 | 100,748 |
| 2 | 9.21% | 405,408 | 45.93% | 186,189 | 0 | 19.57% | 36,445 | 28,344 | 121,399 | 0.857579 | 104,110 |
| 3 | 7.35% | 435,189 | 45.50% | 198,006 | 0 | 19.75% | 39,111 | 24,693 | 134,202 | 0.774088 | 103,884 |
| 4 | 6.04% | 461,483 | 45.07% | 207,998 | 0 | 19.93% | 41,456 | 21,802 | 144,740 | 0.698726 | 101,133 |
| 5 | 5.13% | 485,155 | 44.64% | 216,594 | 0 | 20.11% | 43,555 | 19,628 | 153,411 | 0.630700 | 96,757 |
| 6 | 4.49% | 506,941 | 44.64% | 226,320 | 0 | 20.29% | 45,914 | 18,065 | 162,342 | 0.569297 | 92,421 |
| 7 | 4.04% | 527,439 | 44.64% | 235,471 | 0 | 20.47% | 48,190 | 16,996 | 170,285 | 0.513873 | 87,505 |
| 8 | 3.73% | 547,114 | 44.64% | 244,255 | 0 | 20.64% | 50,423 | 16,314 | 177,518 | 0.463844 | 82,341 |
| 9 | 3.51% | 566,325 | 44.64% | 252,832 | 0 | 20.82% | 52,644 | 15,929 | 184,259 | 0.418685 | 77,146 |
| 10 | 3.36% | 585,342 | 44.64% | 261,322 | 0 | 21.00% | 54,878 | 15,768 | 190,676 | 0.377924 | 72,061 |

Sum of the ten present values: **918,104.826**. Invested capital at the end of year 9: 630,513; return on it in year 10, after tax: 32.74%. Losses still carried after year 10: 0.

**The terminal value.**

- Profit after tax of year 11: 261,321.707 × 1.03 × (1 − 0.21) = 212,637.473
- Return on new capital (§4d, rule A): five own returns, their middle 44.03% is above the cost of capital of 10.7857%; the start is the lowest of 44.03%, the 32.74% of year 10 and 30%: 30.0000% in year 11, 20.3929% in year 16, and so on
- Free cash flow of year 11: 212,637.473 × (1 − 3.00% ÷ 30.0000%) = 191,373.725
- Terminal value at the end of year 10: 200 years one by one, each with its own return, and the rest at the cost of capital = 2,218,763.733
- Its present value: × 0.377924 (9.5 years) = **838,523.359**
- Value of the operating assets: 918,104.826 + 838,523.359 = **1,756,628.186**; the terminal value is **47.7%** of it.

**The bridge to one share** (millions of dollars, at the balance-sheet day 2026-06-30).

| Step | Line | Sign | Amount |
|---|---:|---:|---:|
| 1 | Value of the operating assets | + | 1,756,628.186 |
| 2 | Cash and short-term investments | + | 76,843.000 |
| 3 | Long-term investments outside the operations | + | 36,348.000 |
| 4 | Borrowings with finance leases | − | 106,888.000 |
| 5 | Operating lease liabilities | not taken off | — |
| 6 | Pension and other retirement deficits | − | 0.000 |
| 7 | Preferred shares | − | 0.000 |
| 8 | Non-controlling interests, redeemable ones too | − | 0.000 |
| 9 | Value of the equity of the common shareholders | = | 1,762,931.186 |
| 10 | Diluted shares: 7,425.545491 × 7453 ÷ 7429 | ÷ | 7,449.534331 |
| 11 | Value per share at the balance-sheet day | = | **236.65** (236.649851) |
| 12 | Value per share on 2026-12-29: × (1 + 10.9872%)^(182 ÷ 365) | = | **249.28** (249.276095) |

Close of 2026-12-29: 461.84 dollars. Difference from the price: (249.276095 ÷ 461.84 − 1) × 100 = **−46.0%**.

**Checked a second and a third way.** By economic profit (capital already invested 436,084 plus the present value of every year's profit after tax less the charge for capital, year-end timing, then × (1 + WACC)^0.5): value of the operating assets 1,756,628.185713 against 1,756,628.185713 above, a difference of 1.0E-43. Recalculated in floating point as a spreadsheet does, in a function of its own: 249.276095 dollars a share against 249.276095.

**Bear, Base and Bull.** Only growth and the margin differ; everything else is as in Base.

| Scenario | Growth at the start | Margin in year 5 | Operating assets | Terminal share | Equity | Per share, balance-sheet day | Per share, 2026-12-29 | Difference from the price |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Bear | 14.93% | 42.06% | 1,643,093 | 47.3% | 1,649,396 | 221.41 (221.409279) | 233.22 (233.222376) | −49.5% |
| Base | 15.67% | 44.64% | 1,756,628 | 47.7% | 1,762,931 | 236.65 (236.649851) | 249.28 (249.276095) | −46.0% |
| Bull | 17.79% | 45.62% | 1,852,326 | 48.3% | 1,858,629 | 249.50 (249.495939) | 262.81 (262.807575) | −43.1% |

**What moves it** (Base; one assumption changed, the others unchanged; dollars a share on 2026-12-29).

| Assumption | Lower | Effect | Higher | Effect |
|---|---:|---:|---:|---:|
| cost of capital, one point (set directly) | 281.02 | 31.74 | 223.54 | -25.73 |
| growth for ever, one point lower (2%) | 233.46 | -15.82 | 249.28 | 0.00 |
| operating margin reached in year 5, one point | 244.09 | -5.19 | 254.46 | 5.19 |
| revenue growth at the start, one point | 245.47 | -3.80 | 253.14 | 3.86 |
| tax rate of year 10 and after, one point | 251.62 | 2.34 | 246.94 | -2.34 |
| sales to capital, a tenth of its value | 247.06 | -2.22 | 251.09 | 1.82 |

## Walmart: the inputs

Kind: "Steady" (§4a). Year 0: fiscal year 2026, ended 31 January 2026. Industry group: Retail (General).
Filings: the annual report, Form 10-K filed 2026-03-13 (SEC number 0000104169-26-000055), and the quarterly report filed
2026-11-30 (0000104169-26-000174), which repeats the balance sheet of 31 January 2026 and carries the newest count of
shares. Older years come from the annual reports filed in 2025 (0000104169-25-000021), 2024 (0000104169-24-000056),
2023 (0000104169-23-000020) and 2022 (0000104169-22-000012), and the cash of each year end from a quarterly report of
the following year.

| Input | Amount | Line of the filing |
|---|---:|---|
| Revenue, year 0 | 713,163 | "Total revenues" (net sales 706,413 + membership and other income 6,750) |
| Operating income, year 0 | 29,825 | "Operating income"; nothing of a gain on disposals inside it |
| Interest expense | 2,799 | "Interest: Debt" 2,318 + "Interest: Finance lease" 481 |
| Income tax ÷ income before tax | 7,199 ÷ 29,469 = 24.43% | stage 1's tax rate used, the year's own rate (`tax_start`) |
| Total assets | 284,668 | balance sheet |
| Total liabilities | 178,488 | not printed: total assets less total equity 105,887 less the redeemable non-controlling interest 293 |
| Cash and short-term investments (`cash`) | 10,727 | "Cash and cash equivalents"; the filing names no short-term investments |
| Borrowings with finance leases (`debt`) | 51,523 | short-term borrowings 6,596 + long-term debt due within one year 3,542 + long-term debt 34,624 + finance lease obligations 856 + 5,905 |
| Net operating assets, plain | 146,976 | 284,668 − 10,727 − (178,488 − 51,523) |
| Long-term investments (`long_term_investments`) | none counted | no line of the filing names them; print shows 5,675 inside "Other long-term assets". Warning: "long-term investments are not counted" |
| Invested capital, year 0 | 146,976 | the net operating assets |
| Non-controlling interests (`minority_interests`) | 6,563 | "Nonredeemable noncontrolling interest" 6,270 + "Redeemable noncontrolling interest" 293 |
| Pension deficit, preferred shares | none | none issued, no pension line |
| Shares on the cover of the annual report | 7,972.402501 | cover, as of 11 March 2026 |
| Weighted average shares, basic and diluted | 7,983 and 8,022 | income statement |
| Diluted shares (`share_count`) | 8,011.350728 | 7,972.402501 × 8,022 ÷ 7,983 |
| Newest count of shares | 7,918.469898 | cover of the quarterly report, as of 25 November 2026; 0.7% fewer, below the 5% of the warning |
| Days from the balance sheet to the price | 332 | 31 January to 29 December 2026 |

## Walmart: the calculation (fiscal year 2026, ended 2026-01-31)

**The history behind the rules** (millions of dollars).

| Year | Revenue | Growth | Operating income used | Margin | Invested capital, year end | Sales to capital | Return after tax |
|---|---:|---:|---:|---:|---:|---:|---:|
| 2021 | 559,151 |  | 22,548 |  | 118,661 |  |  |
| 2022 | 572,754 | 2.43% | 25,942 | 4.53% | 119,962 | 4.800 | 16.21% |
| 2023 | 611,289 | 6.73% | 20,428 | 3.34% | 119,988 | 5.095 | 11.30% |
| 2024 | 648,125 | 6.03% | 27,012 | 4.17% | 127,595 | 5.236 | 16.25% |
| 2025 | 680,985 | 5.07% | 29,348 | 4.31% | 134,445 | 5.198 | 17.16% |
| 2026 | 713,163 | 4.73% | 29,825 | 4.18% | 146,976 | 5.068 | 16.02% |

**The cost of capital.**

| Line | How | Value |
|---|---:|---:|
| Market value of the shares, E | 124.61 × 7,918.469898 | 986,720.534 |
| Borrowings with finance leases, D | balance sheet of year 0 | 51,523 |
| Weight of debt, D ÷ (D + E) |  | 4.9625% |
| Weight of equity |  | 95.0375% |
| Beta | 0.78 × (1 + 0.79 × D ÷ E) | 0.812176 |
| Cost of equity | 5.07% + beta × 4.62% | 8.8223% |
| Interest cover | 29,825 ÷ 2,799 | 10.66 |
| Spread of the cost of debt | interest cover above 8.5: Aaa/AAA | 0.4000% |
| Cost of debt before tax | risk-free rate + spread | 5.4700% |
| Cost of capital (WACC) | weight of equity × cost of equity + weight of debt × cost of debt × 0.79 | 8.5989% |

**Base, the ten years** (millions of dollars; growth 5.07% at the start, which keeps seven tenths of its distance to 3.00% each year, margin from 4.18% to 4.18% in year 5, sales to capital 5.0951, tax from 24.43% to 21.00%, cost of capital 8.5989%).

| Year | Growth | Revenue | Margin | Operating income | Losses used | Tax rate | Tax | Reinvestment | Free cash flow | Discount factor | Present value |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 4.45% | 744,892 | 4.18% | 31,152 | 0 | 24.43% | 7,610 | 6,227 | 17,315 | 0.959594 | 16,615 |
| 2 | 4.01% | 774,794 | 4.18% | 32,402 | 0 | 24.05% | 7,792 | 5,869 | 18,742 | 0.883613 | 16,560 |
| 3 | 3.71% | 803,539 | 4.18% | 33,605 | 0 | 23.67% | 7,953 | 5,642 | 20,010 | 0.813648 | 16,281 |
| 4 | 3.50% | 831,639 | 4.18% | 34,780 | 0 | 23.29% | 8,099 | 5,515 | 21,166 | 0.749223 | 15,858 |
| 5 | 3.35% | 859,481 | 4.18% | 35,944 | 0 | 22.91% | 8,233 | 5,465 | 22,247 | 0.689899 | 15,348 |
| 6 | 3.24% | 887,359 | 4.18% | 37,110 | 0 | 22.52% | 8,359 | 5,471 | 23,280 | 0.635273 | 14,789 |
| 7 | 3.17% | 915,492 | 4.18% | 38,287 | 0 | 22.14% | 8,478 | 5,522 | 24,287 | 0.584972 | 14,207 |
| 8 | 3.12% | 944,049 | 4.18% | 39,481 | 0 | 21.76% | 8,592 | 5,605 | 25,284 | 0.538654 | 13,619 |
| 9 | 3.08% | 973,160 | 4.18% | 40,698 | 0 | 21.38% | 8,702 | 5,713 | 26,283 | 0.496003 | 13,037 |
| 10 | 3.06% | 1,002,923 | 4.18% | 41,943 | 0 | 21.00% | 8,808 | 5,842 | 27,293 | 0.456729 | 12,466 |

Sum of the ten present values: **148,779.969**. Invested capital at the end of year 9: 198,004; return on it in year 10, after tax: 16.73%. Losses still carried after year 10: 0.

**The terminal value.**

- Profit after tax of year 11: 41,942.990 × 1.03 × (1 − 0.21) = 34,129.011
- Return on new capital (§4d, rule A): five own returns, their middle 16.21% is above the cost of capital of 8.5989%; the start is the lowest of 16.21%, the 16.73% of year 10 and 30%: 16.2119% in year 11, 12.4054% in year 16, and so on
- Free cash flow of year 11: 34,129.011 × (1 − 3.00% ÷ 16.2119%) = 27,813.482
- Terminal value at the end of year 10: 200 years one by one, each with its own return, and the rest at the cost of capital = 433,914.801
- Its present value: × 0.456729 (9.5 years) = **198,181.558**
- Value of the operating assets: 148,779.969 + 198,181.558 = **346,961.527**; the terminal value is **57.1%** of it.

**The bridge to one share** (millions of dollars, at the balance-sheet day 2026-01-31).

| Step | Line | Sign | Amount |
|---|---:|---:|---:|
| 1 | Value of the operating assets | + | 346,961.527 |
| 2 | Cash and short-term investments | + | 10,727.000 |
| 3 | Long-term investments outside the operations | + | 0.000 |
| 4 | Borrowings with finance leases | − | 51,523.000 |
| 5 | Operating lease liabilities | not taken off | — |
| 6 | Pension and other retirement deficits | − | 0.000 |
| 7 | Preferred shares | − | 0.000 |
| 8 | Non-controlling interests, redeemable ones too | − | 6,563.000 |
| 9 | Value of the equity of the common shareholders | = | 299,602.527 |
| 10 | Diluted shares: 7,972.402501 × 8022 ÷ 7983 | ÷ | 8,011.350728 |
| 11 | Value per share at the balance-sheet day | = | **37.40** (37.397255) |
| 12 | Value per share on 2026-12-29: × (1 + 8.8223%)^(332 ÷ 365) | = | **40.39** (40.386643) |

Close of 2026-12-29: 124.61 dollars. Difference from the price: (40.386643 ÷ 124.61 − 1) × 100 = **−67.6%**.

**Checked a second and a third way.** By economic profit (capital already invested 146,976 plus the present value of every year's profit after tax less the charge for capital, year-end timing, then × (1 + WACC)^0.5): value of the operating assets 346,961.526565 against 346,961.526565 above, a difference of 4.0E-44. Recalculated in floating point as a spreadsheet does, in a function of its own: 40.386643 dollars a share against 40.386643.

**Bear, Base and Bull.** Only growth and the margin differ; everything else is as in Base.

| Scenario | Growth at the start | Margin in year 5 | Operating assets | Terminal share | Equity | Per share, balance-sheet day | Per share, 2026-12-29 | Difference from the price |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Bear | 4.73% | 4.17% | 344,365 | 56.9% | 297,006 | 37.07 (37.073139) | 40.04 (40.036618) | −67.9% |
| Base | 5.07% | 4.18% | 346,962 | 57.1% | 299,603 | 37.40 (37.397255) | 40.39 (40.386643) | −67.6% |
| Bull | 6.03% | 4.31% | 361,616 | 57.7% | 314,257 | 39.23 (39.226463) | 42.36 (42.362071) | −66.0% |

**What moves it** (Base; one assumption changed, the others unchanged; dollars a share on 2026-12-29).

| Assumption | Lower | Effect | Higher | Effect |
|---|---:|---:|---:|---:|
| operating margin reached in year 5, one point | 28.72 | -11.67 | 51.42 | 11.04 |
| cost of capital, one point (set directly) | 48.30 | 7.91 | 34.36 | -6.02 |
| growth for ever, one point lower (2%) | 37.83 | -2.56 | 40.39 | 0.00 |
| sales to capital, a tenth of its value | 39.80 | -0.58 | 40.86 | 0.48 |
| revenue growth at the start, one point | 39.83 | -0.56 | 40.95 | 0.56 |
| tax rate of year 10 and after, one point | 40.87 | 0.49 | 39.90 | -0.49 |

## Boeing: the inputs

Kind: "Losses or a turn-round" (§4a): operating income without the gain is below zero in 2025 and in each of the four
years before. Year 0: 2025, ended 31 December 2025. Industry group: Aerospace/Defense.
Filings: the annual report, Form 10-K filed 2026-01-30 (SEC number 0001628280-26-004357), and the quarterly report filed
2026-10-27 (0001628280-26-067508), which repeats the balance sheet of 31 December 2025 and carries the newest count of
shares. Older years come from the annual reports filed in 2025 (0000012927-25-000015), 2024 (0000012927-24-000010), 2023
(0000012927-23-000007) and 2022 (0000012927-22-000010).

**Operating income of 2025 includes a gain of 9,672 on disposals; the valuation uses −5,391 without it.** The reported
figure is 4,281. The same is done in every year of the history (gains of 277, 6, 2 and 46 in 2021 to 2024, and 202 in
2020).

| Input | Amount | Line of the filing |
|---|---:|---|
| Revenue, year 0 | 89,463 | "Total revenues" |
| Operating income, reported | 4,281 | "Earnings from operations" |
| Gain inside it | 9,672 | "Gain on dispositions, net" |
| Operating income used | −5,391 | 4,281 − 9,672; margin of year 0: −5,391 ÷ 89,463 = −6.03% |
| Interest expense | 2,771 | "Interest and debt expense" |
| Tax rate of year 1 (`tax_start`) | 21% | stage 1's tax rate used: the year's own rate (397 ÷ 2,635 = 15.1%) is moved by more than five points by the gain, so the statutory rate stands |
| Total assets | 168,235 | balance sheet |
| Total liabilities | 162,778 | balance sheet |
| Cash and short-term investments (`cash`) | 29,400 | 10,921 + "Short-term and other investments" 18,479 |
| Borrowings with finance leases (`debt`) | 54,098 | short-term debt and current portion 8,461 + long-term debt 45,637; both include finance leases. At the end of 2024: 53,864 |
| Net operating assets, plain | 30,155 | 168,235 − 29,400 − (162,778 − 54,098) |
| Long-term investments (`long_term_investments`) | 51 | "Investments" 1,048 less equity-method investments 997 (Note 13): their income stands inside operating income, so they stay capital of the operations |
| Invested capital, year 0 | 30,104 | 30,155 − 51 |
| Pension and other retirement deficits (`pension_deficit`) | 6,820 | "Accrued pension plan liability, net" 4,287 + "Accrued retiree health care" 2,091 + the part due within a year, 442 (136 + 306, from the annual report's own data file) |
| Pension surplus | 221, not added | overfunded plans inside other assets (145 + 76). Warning only, by the owner's rule for every company |
| Preferred shares (`preferred_shares`) | 5,750 | 6.00% Series A mandatory convertible preferred stock at its liquidation preference, read from the annual report's own data file; the balance sheet carries 6 |
| Non-controlling interests (`minority_interests`) | 3 | "Noncontrolling interests" |
| Shares on the cover of the annual report | 785.347096 | cover, as of 23 January 2026 |
| Weighted average shares, basic and diluted | 759.8 and 762.3 | income statement |
| Diluted shares (`share_count`) | 787.931155 | 785.347096 × 762.3 ÷ 759.8 |
| Newest count of shares | 792.449940 | cover of the quarterly report, as of 20 October 2026; 0.9% more, below the 5% of the warning |
| Margin reached in year 5 (`margin`) | 8.65% | Boeing's own five margins are all negative, so the operating margin before tax of Aerospace/Defense stands in (Damodaran, "Margins by Sector (US)", column "Pre-tax Unadjusted Operating Margin", 79 firms, January 2026) |
| Days from the balance sheet to the price | 363 | 31 December 2025 to 29 December 2026 |

## Boeing: the calculation (fiscal year 2025, ended 2025-12-31)

**The history behind the rules** (millions of dollars).

| Year | Revenue | Growth | Operating income used | Margin | Invested capital, year end | Sales to capital | Return after tax |
|---|---:|---:|---:|---:|---:|---:|---:|
| 2020 | 58,158 |  | -12,969 |  | 19,838 |  |  |
| 2021 | 62,286 | 7.10% | -3,147 | -5.05% | 26,967 | 2.662 | -10.62% |
| 2022 | 66,608 | 6.94% | -3,525 | -5.29% | 23,898 | 2.619 | -10.95% |
| 2023 | 77,794 | 16.79% | -775 | -1.00% | 19,045 | 3.623 | -2.85% |
| 2024 | 66,517 | -14.50% | -10,753 | -16.17% | 23,617 | 3.118 | -39.82% |
| 2025 | 89,463 | 34.50% | -5,391 | -6.03% | 30,104 | 3.331 | -15.86% |

**The cost of capital.**

| Line | How | Value |
|---|---:|---:|
| Market value of the shares, E | 160.87 × 792.449940 | 127,481.422 |
| Borrowings with finance leases, D | balance sheet of year 0 | 54,098 |
| Weight of debt, D ÷ (D + E) |  | 29.7930% |
| Weight of equity |  | 70.2070% |
| Beta | 0.87 × (1 + 0.79 × D ÷ E) | 1.161663 |
| Cost of equity | 5.07% + beta × 4.62% | 10.4369% |
| Effective rate on borrowings | 2,771 ÷ average of 53,864 and 54,098 | 5.1333% |
| Risk-free rate + Baa2/BBB spread | 5.07% + 1.11% | 6.1800% |
| Spread of the cost of debt | operating income is not positive: the higher of the effective rate and the risk-free rate plus the Baa2/BBB spread | 1.1100% |
| Cost of debt before tax | risk-free rate + spread | 6.1800% |
| Cost of capital (WACC) | weight of equity × cost of equity + weight of debt × cost of debt × 0.79 | 8.7820% |

**Base, the ten years** (millions of dollars; growth 7.10% at the start, which keeps seven tenths of its distance to 3.00% each year, margin from -6.03% to 8.65% in year 5, sales to capital 3.1183, tax from 21.00% to 21.00%, cost of capital 8.7820%).

| Year | Growth | Revenue | Margin | Operating income | Losses used | Tax rate | Tax | Reinvestment | Free cash flow | Discount factor | Present value |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 5.87% | 94,713 | -3.09% | -2,927 | 0 | 21.00% | 0 | 1,684 | -4,611 | 0.958786 | -4,421 |
| 2 | 5.01% | 99,456 | -0.16% | -155 | 0 | 21.00% | 0 | 1,521 | -1,676 | 0.881383 | -1,477 |
| 3 | 4.41% | 103,838 | 2.78% | 2,886 | 2,886 | 21.00% | 0 | 1,405 | 1,481 | 0.810229 | 1,200 |
| 4 | 3.98% | 107,975 | 5.71% | 6,171 | 196 | 21.00% | 1,255 | 1,327 | 3,589 | 0.744819 | 2,673 |
| 5 | 3.69% | 111,958 | 8.65% | 9,684 | 0 | 21.00% | 2,034 | 1,277 | 6,373 | 0.684690 | 4,364 |
| 6 | 3.48% | 115,856 | 8.65% | 10,022 | 0 | 21.00% | 2,105 | 1,250 | 6,667 | 0.629415 | 4,196 |
| 7 | 3.34% | 119,723 | 8.65% | 10,356 | 0 | 21.00% | 2,175 | 1,240 | 6,941 | 0.578602 | 4,016 |
| 8 | 3.24% | 123,597 | 8.65% | 10,691 | 0 | 21.00% | 2,245 | 1,242 | 7,204 | 0.531891 | 3,831 |
| 9 | 3.17% | 127,510 | 8.65% | 11,030 | 0 | 21.00% | 2,316 | 1,255 | 7,459 | 0.488952 | 3,647 |
| 10 | 3.12% | 131,483 | 8.65% | 11,373 | 0 | 21.00% | 2,388 | 1,274 | 7,711 | 0.449479 | 3,466 |

Sum of the ten present values: **21,495.982**. Invested capital at the end of year 9: 42,305; return on it in year 10, after tax: 21.24%. Losses still carried after year 10: 0.

**The terminal value.**

- Profit after tax of year 11: 11,373.246 × 1.03 × (1 − 0.21) = 9,254.410
- Free cash flow of year 11: 9,254.410 × (1 − 3.00% ÷ 8.7820%) = 6,093.022
- Terminal value at the end of year 10: 6,093.022 ÷ (8.7820% − 3.00%) = 105,379.621
- Its present value: × 0.449479 (9.5 years) = **47,365.897**
- Value of the operating assets: 21,495.982 + 47,365.897 = **68,861.879**; the terminal value is **68.8%** of it.

**The bridge to one share** (millions of dollars, at the balance-sheet day 2025-12-31).

| Step | Line | Sign | Amount |
|---|---:|---:|---:|
| 1 | Value of the operating assets | + | 68,861.879 |
| 2 | Cash and short-term investments | + | 29,400.000 |
| 3 | Long-term investments outside the operations | + | 51.000 |
| 4 | Borrowings with finance leases | − | 54,098.000 |
| 5 | Operating lease liabilities | not taken off | — |
| 6 | Pension and other retirement deficits | − | 6,820.000 |
| 7 | Preferred shares | − | 5,750.000 |
| 8 | Non-controlling interests, redeemable ones too | − | 3.000 |
| 9 | Value of the equity of the common shareholders | = | 31,641.879 |
| 10 | Diluted shares: 785.347096 × 762.3 ÷ 759.8 | ÷ | 787.931155 |
| 11 | Value per share at the balance-sheet day | = | **40.16** (40.158177) |
| 12 | Value per share on 2026-12-29: × (1 + 10.4369%)^(363 ÷ 365) | = | **44.33** (44.325320) |

Close of 2026-12-29: 160.87 dollars. Difference from the price: (44.325320 ÷ 160.87 − 1) × 100 = **−72.4%**.

**Checked a second and a third way.** By economic profit (capital already invested 30,104 plus the present value of every year's profit after tax less the charge for capital, year-end timing, then × (1 + WACC)^0.5): value of the operating assets 68,861.878839 against 68,861.878839 above, a difference of 2.0E-45. Recalculated in floating point as a spreadsheet does, in a function of its own: 44.325320 dollars a share against 44.325320.

**What moves it** (Base; one assumption changed, the others unchanged; dollars a share on 2026-12-29).

| Assumption | Lower | Effect | Higher | Effect |
|---|---:|---:|---:|---:|
| cost of capital, one point (set directly) | 62.02 | 17.70 | 30.50 | -13.82 |
| operating margin reached in year 5, one point | 30.26 | -14.06 | 58.37 | 14.04 |
| growth for ever, one point lower (2%) | 39.52 | -4.80 | 44.33 | 0.00 |
| sales to capital, a tenth of its value | 42.88 | -1.45 | 45.51 | 1.19 |
| revenue growth at the start, one point | 42.99 | -1.34 | 45.69 | 1.36 |
| tax rate of year 10 and after, one point | 45.53 | 1.21 | 43.12 | -1.21 |

## What to notice

**Microsoft.** Base 249.28 dollars a share on 29 December 2026 against a close of 461.84 (−46.0%); Bear 233.22, Bull
262.81.

1. The cost of capital moves it most: one point lower adds 31.74 dollars, one point higher takes 25.73 off. It stands
   at 10.79%, almost all of it cost of equity (beta 1.28 on a premium of 4.62% over 5.07%).
2. Growth for ever, one point lower, takes 15.82 dollars off: every year of the path moves toward it, and new capital
   earns more than its cost for many years after year 10.
3. The margin reached in year 5: one point is 5.19 dollars. Base takes the margin **down** from 46.78% in year 0 to
   44.64%, the median of five years in which the margin rose every year but one.
4. Revenue growth at the start: one point is about 3.8 dollars, a quarter of what it was while a point lasted five
   years. A start of 15.67% gives 5.84% a year on average over the ten years.
- The terminal value is 47.7% of the value of the operating assets: no warning (the limit is 75%).
- The return on new capital starts at the limit of 30%: the middle of the five own returns is 44.03%, and year 10 earns
  32.74%.
- Sales to capital of 1.206 is the median of a series that falls every year, from 2.02 to 0.87, as capital spending
  rose. If the last year's 0.87 stood in every year, Base would be 241.45.
- The long-term investments of 36,348 are added at their balance-sheet amount (a stated limit: no market value).
- Warnings of §4j that apply: none of the numeric ones. Two notes of stage 1 travel with the figures: the filing names
  no short-term debt and is counted as none; finance leases were added to the debt lines.

**Walmart.** Base 40.39 dollars a share against a close of 124.61 (−67.6%); Bear 40.04, Bull 42.36.

1. The margin reached in year 5 moves it most: one point (4.18% to 5.18% or 3.18%) is about 11 to 12 dollars, more than
   a quarter of the value. The margin of year 0 happens to be the median, so Base keeps it flat for ten years.
2. The cost of capital: one point lower adds 7.91 dollars, one point higher takes 6.02 off.
3. Revenue growth at the start: one point is about 0.6 dollars.
- The terminal value is 57.1% of the value of the operating assets: no warning.
- The return on new capital starts at 16.21%, the middle of its five own returns. The path of growth took about as much
  off as this rule put on, so the value is nearly the one of 30 December.
- **Walmart is a steady company (REQ-2758)**: its five yearly rates, 2.43% to 6.73%, lie within ten points and its start
  is above 3%. With growth that keeps nine tenths of its distance each year Base would be 42.02. The line changes no value.
- The three scenarios lie within three dollars of each other, because five years of margins between 3.3% and 4.5% leave
  the rule little room. The distance to the price is far larger than the distance between the scenarios: under this
  rule no scenario comes near the price, and the price implies assumptions outside the company's own five years.
- Warning that applies: "long-term investments are not counted" (the filing names no such line; print shows 5,675
  inside other long-term assets, about 0.71 dollar a share).

**Boeing.** Base alone: 44.33 dollars a share against a close of 160.87 (−72.4%).

1. The cost of capital: one point lower adds 17.70 dollars, one point higher takes 13.82 off.
2. The margin reached in year 5: one point is about 14 dollars, almost a third of the value. That margin, 8.65%,
   is not Boeing's own: all five of its yearly margins are negative, so the margin of its industry group stands in.
3. Revenue growth at the start: one point is about 1.3 dollars.
- The terminal value is 68.8% of the value of the operating assets. The first two forecast years cost cash (−4,611 and
  −1,676).
- Its five own returns are all negative, so rule A is not used: new capital earns its cost.
- Warnings of §4j that apply: operating margin of year 0 below zero (−6.03% without the gain); the margin reached in year 5 is
  not from this company's own history (Aerospace/Defense, 79 firms, January 2026); the cost of debt is set by a
  stand-in (the risk-free rate plus the Baa2/BBB spread, 6.18%, the higher of the two); the gain of 9,672 inside the
  operating income of 2025 is taken out; a pension surplus of 221 is shown and not added; the return on invested
  capital of year 10, 21.24%, against a five-year median that is negative (−10.95%), see "Unclear" 6.
- **A last year far outside the history (§4l).** Revenue grew 34.50% in 2025; the rule takes 7.10% and its Bull would
  be 16.79%, so the last year is more than 5 points above. If 34.50% held for five more years and then faded, every other
  assumption unchanged, the value would be 349.14 dollars a share (349.135621) instead of 44.33: an "as if" figure,
  not a forecast.
- Bear and Bull are not made: with no margin of its own there is no Bear or Bull margin, and the industry page gives
  one figure. The growth rates alone would give 6.94% and 16.79%.

**The step at year 11.** For Boeing the free cash flow of year 11 is lower than that of year 10 (6,093 after 7,711): the
terminal year reinvests growth ÷ return = 3% ÷ 8.78%, 34% of its profit, while year 10 reinvests by sales to capital, 14%.
Where new capital starts above its cost the step is gone (Microsoft 191,374 after 190,676; Walmart 27,813 after 27,293).

## Why all three values stand far below the close

The reviewer of this document looked for an error that would explain it and found none: every table was calculated again
from the text, the inputs from the SEC's answers. The gap comes from the assumptions the specification fixes. Each line
changes only what it names (dollars a share on 29 December 2026).

| | Microsoft | Walmart | Boeing |
|---|---:|---:|---:|
| Close | 461.84 | 124.61 | 160.87 |
| Base | 249.28 | 40.39 | 44.33 |
| New capital after year 10 keeps earning what it earns in year 10 for ever (32.7%, 16.7%, 21.2%) | 263.28 | 44.47 | 64.52 |
| Cost of capital one point lower | 281.02 | 48.30 | 62.02 |
| Both together | 301.98 | 55.50 | 94.55 |
| One assumption that alone would give the close | growth of 14.6% a year on average over ten years (5.8% in Base) | margin 11.8% (4.2% today) | margin 17.0% (8.65% used) |

- **The first rule to question** is the path of growth: growth loses three tenths of its distance to 3% each year (§4b,
  since 2027-01-01). It is what took Microsoft and Boeing down.
- **Then the beta**: 1.25 without debt for all software companies makes Microsoft's cost of capital 10.8%.
- **Then the margin**: a median of five years takes Microsoft's margin below today's (about 11 dollars a share), and an
  industry total stands in for Boeing.
- **Walmart is different**: its price is about 46 times its yearly profit. No ordinary change of these assumptions
  comes near the close.
- Growth for ever, sales to capital and leases matter much less.

Each of these is a value the owner can change on the page; none of them is a mistake in the calculation.

## Where the specification is unclear, and how it was read

1. **The tax rate's path.** "Moves in equal steps to 21% in year 10": read as nine equal steps from year 1 to year 10
   (the third example of §4k does the same over five years).
2. **Growth**: until 1 January 2027 level for five years and then five equal steps. Since then the path of §4b, whose
   formula leaves nothing to read; year 10 is still a little above the growth for ever.
3. **Which share count for the market value of the shares** in the weights: the newest cover count on or before the day
   of the price (stage 1's rule), while step 10 of the bridge uses the cover count of the annual report. Both as §4c and
   §4f say; the two counts differ by less than 1% at all three.
4. **Invested capital "in every year used"**: the long-term investments were taken out of each year's net operating
   assets with that year's own amount (Microsoft: 5,984 to 36,348; Boeing: the line less its equity-method part, 35 to
   80). Walmart has no such line.
5. **Boeing's Bear and Bull.** The specification gives Bear and Bull for growth whenever there are five values, and
   says nothing of a scenario whose margin has no value. **Chosen for the owner until they decide:** Boeing gets Base
   alone.
6. **"Return on invested capital of year 10 more than twice the company's five-year median".** The specification does
   not say which return makes the median. Read as: operating income used × (1 − tax rate used) ÷ average invested
   capital of each of the five years, shown in each history table. For Boeing the median is negative, and "more than
   twice" a negative number has no plain meaning: the line is shown with both numbers.
7. **"Preferred shares above 5% of the capital."** Read as preferred ÷ (borrowings + market value of the shares +
   preferred): Boeing 5,750 ÷ 187,329 = 3.1%, so no warning. Against book capital it would be far higher.
8. **The spread when the cost of debt is a stand-in** (Boeing): shown as the stand-in less the risk-free rate, 1.11%.
9. **One point of the cost of capital**, in "What to notice": set directly as §4m, rule 2 says, so the return on new
   capital follows it. Since 2026-12-31 (the owner's order D-778) the value is carried to the day of the price at the
   cost of equity of the parts, as Base's is, and no longer at the rate set, and the moved cost
   is rounded to the two digits shown and calculated at exactly that (Microsoft 9.79%, not 9.7857…%); the figures of this line, of "both
   together" and of the cost of capital that alone would give the close were calculated anew that day (before:
   Microsoft 383.12 and 305.52, Walmart 46.93 and 34.74, Boeing 76.08 and 40.44). The calculation by hand was changed
   by someone who had seen the engine, so in these lines it is no longer blind; a second session checks them. All
   figures of this point are those of the rules before 2027-01-01.
10. **The pension line.** The specification takes off "pension and other retirement deficits … at the amount on the
    balance sheet"; the stored line is the part due later than a year (6,378). The part due within a year (442) is on
    the balance sheet as well and is taken off too: the builder's reading, about 0.62 dollar a share. A surplus (221)
    is only shown, by the owner's rule of 30 December.
11. **Results a professional may not accept as they stand**, calculated as the specification says: losses carried at
    the start are nought, although Boeing has years of losses behind it; Boeing's margin comes from an industry total
    in which a few large companies weigh most; Microsoft's sales to capital is a median of a falling series; the step
    down in Boeing's free cash flow at year 11 described above; borrowings at book value.

## What is not verified

- **How the figures were read.** The yearly figures (revenue, operating income, assets, liabilities, borrowings, cash,
  long-term investments, shares, the tax rate used) were taken from the SEC's answers saved on 2026-12-30 by running
  stage 1's own reading code (`ingest/companies`, not the valuation engine) over them, and the year-0 figures were then
  compared by eye with [[companies-control-numbers]] and the printed readings of 2026-12-30: all equal. The older years
  were not compared with print line by line. Nothing was asked of the SEC for this document.
- Boeing's year 0 in [[companies-control-numbers]] is from an unaudited release; the figures here are from the SEC's
  data of the annual report (10-K filed 2026-01-30) and agree with it.
- The closes come from two public services, not from an exchange's own page (the exchange's page refused automated
  reading) and not from the site's stored closes.
- The margin of Aerospace/Defense, 8.65%, is the column "Pre-tax Unadjusted Operating Margin" of
  `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/margin.html` (79 firms, data as of January 2026), read
  2026-12-30. That this is the column PLAN-0018 T0 names was not checked against T0's record.
- That stage 1 gives each of the three one playbook (the kind "several very different businesses" of §4a was not
  tested); the kinds used here are "Steady" for Microsoft and Walmart and "Losses or a turn-round" for Boeing.
- Dividends per share of year 0, which step 12 shows for size, were not read from a filing. Dividends paid ÷ basic
  weighted shares gives about 3.56 dollars for Microsoft (26,445 ÷ 7,429) and 0.94 for Walmart (7,507 ÷ 7,983); Boeing
  paid none on its common shares. The value of step 12 is too high by about the dividends paid since the balance-sheet
  day.
- The table "Why all three values stand far below the close" is printed by the script since 2 January 2027.
- The second and third way of checking use the same inputs and the same reading of the specification: they prove the
  arithmetic, not the reading. Only the comparison with the engine tests the reading.
