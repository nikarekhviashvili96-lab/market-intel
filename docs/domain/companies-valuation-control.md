---
id: companies-valuation-control
type: domain
title: Companies — the control calculations of the valuation for Microsoft, Walmart and Boeing, worked by hand on 2026-12-30
status: living
updated: 2026-12-31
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
| Return on new capital after year 10 (`return_new_capital`) | the cost of capital | §4d |
| Timing (`timing`) | middle of the year | §4e |
| Spread of the cost of debt (`debt_spread`) | 0.40% for interest cover above 8.5 (Aaa/AAA); 1.11% for Baa2/BBB | Damodaran's table for large non-financial firms, January 2026 ([[companies-sources]] §9) |
| Beta without debt (`beta_unlevered`) | Software (System & Application) 1.25 (309 firms); Retail (General) 0.78 (23 firms); Aerospace/Defense 0.87 (79 firms) | "Betas by Sector (US)", column "Unlevered beta corrected for cash", data as of January 2026, `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/Betas.html`, read again 2026-12-30. The groups are the owner's choice of 2026-12-30 |

The closes are not the site's stored closes: no stored close existed for the builder to read. When the site stores the
close of 29 December 2026 the two must be equal; if they are not, the stored one decides and this document is
recalculated. The same holds for the risk-free rate: the specification takes the stored series from the Board's file.

## The rules, in one place

For each company the history of five years gives five values of each driver. Sorted, the second lowest is Bear, the
third (the median) is Base, the second highest is Bull (§4b, the row for five values).

- **Revenue** grows at the rule's rate in years 1 to 5; in years 6 to 10 the rate moves in five equal steps to the
  growth for ever, which it reaches in year 10.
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

**Base, the ten years** (millions of dollars; growth 15.67% in years 1 to 5, margin from 46.78% to 44.64% in year 5, sales to capital 1.2060, tax from 19.40% to 21.00%, cost of capital 10.7857%).

| Year | Growth | Revenue | Margin | Operating income | Losses used | Tax rate | Tax | Reinvestment | Free cash flow | Discount factor | Present value |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 15.67% | 383,838 | 46.35% | 177,922 | 0 | 19.40% | 34,510 | 43,116 | 100,296 | 0.950075 | 95,289 |
| 2 | 15.67% | 443,985 | 45.93% | 203,906 | 0 | 19.57% | 39,913 | 49,872 | 114,120 | 0.857579 | 97,867 |
| 3 | 15.67% | 513,558 | 45.50% | 233,663 | 0 | 19.75% | 46,155 | 57,687 | 129,821 | 0.774088 | 100,493 |
| 4 | 15.67% | 594,032 | 45.07% | 267,740 | 0 | 19.93% | 53,363 | 66,727 | 147,650 | 0.698726 | 103,167 |
| 5 | 15.67% | 687,117 | 44.64% | 306,758 | 0 | 20.11% | 61,686 | 77,183 | 167,889 | 0.630700 | 105,888 |
| 6 | 13.14% | 777,376 | 44.64% | 347,054 | 0 | 20.29% | 70,408 | 74,840 | 201,806 | 0.569297 | 114,888 |
| 7 | 10.60% | 859,793 | 44.64% | 383,849 | 0 | 20.47% | 78,556 | 68,338 | 236,955 | 0.513873 | 121,764 |
| 8 | 8.07% | 929,161 | 44.64% | 414,817 | 0 | 20.64% | 85,633 | 57,518 | 271,666 | 0.463844 | 126,011 |
| 9 | 5.53% | 980,581 | 44.64% | 437,773 | 0 | 20.82% | 91,152 | 42,636 | 303,985 | 0.418685 | 127,274 |
| 10 | 3.00% | 1,009,998 | 44.64% | 450,907 | 0 | 21.00% | 94,690 | 24,392 | 331,824 | 0.377924 | 125,404 |

Sum of the ten present values: **1,118,045.284**. Invested capital at the end of year 9: 974,000; return on it in year 10, after tax: 36.57%. Losses still carried after year 10: 0.

**The terminal value.**

- Profit after tax of year 11: 450,906.654 × 1.03 × (1 − 0.21) = 366,902.744
- Free cash flow of year 11: 366,902.744 × (1 − 3.00% ÷ 10.7857%) = 264,850.364
- Terminal value at the end of year 10: 264,850.364 ÷ (10.7857% − 3.00%) = 3,401,746.007
- Its present value: × 0.377924 (9.5 years) = **1,285,600.376**
- Value of the operating assets: 1,118,045.284 + 1,285,600.376 = **2,403,645.661**; the terminal value is **53.5%** of it.

**The bridge to one share** (millions of dollars, at the balance-sheet day 2026-06-30).

| Step | Line | Sign | Amount |
|---|---:|---:|---:|
| 1 | Value of the operating assets | + | 2,403,645.661 |
| 2 | Cash and short-term investments | + | 76,843.000 |
| 3 | Long-term investments outside the operations | + | 36,348.000 |
| 4 | Borrowings with finance leases | − | 106,888.000 |
| 5 | Operating lease liabilities | not taken off | — |
| 6 | Pension and other retirement deficits | − | 0.000 |
| 7 | Preferred shares | − | 0.000 |
| 8 | Non-controlling interests, redeemable ones too | − | 0.000 |
| 9 | Value of the equity of the common shareholders | = | 2,409,948.661 |
| 10 | Diluted shares: 7,425.545491 × 7453 ÷ 7429 | ÷ | 7,449.534331 |
| 11 | Value per share at the balance-sheet day | = | **323.50** (323.503263) |
| 12 | Value per share on 2026-12-29: × (1 + 10.9872%)^(182 ÷ 365) | = | **340.76** (340.763494) |

Close of 2026-12-29: 461.84 dollars. Difference from the price: (340.763494 ÷ 461.84 − 1) × 100 = **−26.2%**.

**Checked a second and a third way.** By economic profit (capital already invested 436,084 plus the present value of every year's profit after tax less the charge for capital, year-end timing, then × (1 + WACC)^0.5): value of the operating assets 2,403,645.660536 against 2,403,645.660536 above, a difference of 2.0E-43. Recalculated in floating point as a spreadsheet does, in a function of its own: 340.763494 dollars a share against 340.763494.

**Bear, Base and Bull.** Only growth and the margin differ; everything else is as in Base.

| Scenario | Growth, years 1 to 5 | Margin in year 5 | Operating assets | Terminal share | Equity | Per share, balance-sheet day | Per share, 2026-12-29 | Difference from the price |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Bear | 14.93% | 42.06% | 2,186,720 | 52.9% | 2,193,023 | 294.38 (294.383851) | 310.09 (310.090442) | −32.9% |
| Base | 15.67% | 44.64% | 2,403,646 | 53.5% | 2,409,949 | 323.50 (323.503263) | 340.76 (340.763494) | −26.2% |
| Bull | 17.79% | 45.62% | 2,708,408 | 55.2% | 2,714,711 | 364.41 (364.413533) | 383.86 (383.856496) | −16.9% |

**What moves it** (Base; one assumption changed, the others unchanged; dollars a share on 2026-12-29).

| Assumption | Lower | Effect | Higher | Effect |
|---|---:|---:|---:|---:|
| cost of capital, one point (set directly) | 384.99 | 44.23 | 304.28 | -36.48 |
| revenue growth of years 1 to 5, one point | 325.67 | -15.10 | 356.61 | 15.85 |
| operating margin reached in year 5, one point | 332.93 | -7.83 | 348.59 | 7.83 |
| growth for ever, one point lower (2%); the return on new capital stays the cost of capital | 334.09 | -6.67 | 340.76 | 0.00 |
| sales to capital, a tenth of its value | 335.18 | -5.58 | 345.33 | 4.57 |
| tax rate of year 10 and after, one point | 344.38 | 3.62 | 337.14 | -3.62 |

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

**Base, the ten years** (millions of dollars; growth 5.07% in years 1 to 5, margin from 4.18% to 4.18% in year 5, sales to capital 5.0951, tax from 24.43% to 21.00%, cost of capital 8.5989%).

| Year | Growth | Revenue | Margin | Operating income | Losses used | Tax rate | Tax | Reinvestment | Free cash flow | Discount factor | Present value |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 5.07% | 749,320 | 4.18% | 31,337 | 0 | 24.43% | 7,655 | 7,096 | 16,585 | 0.959594 | 15,915 |
| 2 | 5.07% | 787,311 | 4.18% | 32,926 | 0 | 24.05% | 7,918 | 7,456 | 17,552 | 0.883613 | 15,509 |
| 3 | 5.07% | 827,228 | 4.18% | 34,595 | 0 | 23.67% | 8,188 | 7,834 | 18,573 | 0.813648 | 15,112 |
| 4 | 5.07% | 869,168 | 4.18% | 36,349 | 0 | 23.29% | 8,464 | 8,231 | 19,653 | 0.749223 | 14,725 |
| 5 | 5.07% | 913,235 | 4.18% | 38,192 | 0 | 22.91% | 8,748 | 8,649 | 20,795 | 0.689899 | 14,347 |
| 6 | 4.66% | 955,756 | 4.18% | 39,970 | 0 | 22.52% | 9,003 | 8,345 | 22,622 | 0.635273 | 14,371 |
| 7 | 4.24% | 996,299 | 4.18% | 41,666 | 0 | 22.14% | 9,226 | 7,957 | 24,483 | 0.584972 | 14,322 |
| 8 | 3.83% | 1,034,437 | 4.18% | 43,261 | 0 | 21.76% | 9,414 | 7,485 | 26,361 | 0.538654 | 14,200 |
| 9 | 3.41% | 1,069,753 | 4.18% | 44,738 | 0 | 21.38% | 9,565 | 6,931 | 28,241 | 0.496003 | 14,008 |
| 10 | 3.00% | 1,101,845 | 4.18% | 46,080 | 0 | 21.00% | 9,677 | 6,299 | 30,105 | 0.456729 | 13,750 |

Sum of the ten present values: **146,257.492**. Invested capital at the end of year 9: 216,962; return on it in year 10, after tax: 16.78%. Losses still carried after year 10: 0.

**The terminal value.**

- Profit after tax of year 11: 46,079.983 × 1.03 × (1 − 0.21) = 37,495.282
- Free cash flow of year 11: 37,495.282 × (1 − 3.00% ÷ 8.5989%) = 24,413.846
- Terminal value at the end of year 10: 24,413.846 ÷ (8.5989% − 3.00%) = 436,047.857
- Its present value: × 0.456729 (9.5 years) = **199,155.787**
- Value of the operating assets: 146,257.492 + 199,155.787 = **345,413.279**; the terminal value is **57.7%** of it.

**The bridge to one share** (millions of dollars, at the balance-sheet day 2026-01-31).

| Step | Line | Sign | Amount |
|---|---:|---:|---:|
| 1 | Value of the operating assets | + | 345,413.279 |
| 2 | Cash and short-term investments | + | 10,727.000 |
| 3 | Long-term investments outside the operations | + | 0.000 |
| 4 | Borrowings with finance leases | − | 51,523.000 |
| 5 | Operating lease liabilities | not taken off | — |
| 6 | Pension and other retirement deficits | − | 0.000 |
| 7 | Preferred shares | − | 0.000 |
| 8 | Non-controlling interests, redeemable ones too | − | 6,563.000 |
| 9 | Value of the equity of the common shareholders | = | 298,054.279 |
| 10 | Diluted shares: 7,972.402501 × 8022 ÷ 7983 | ÷ | 8,011.350728 |
| 11 | Value per share at the balance-sheet day | = | **37.20** (37.203998) |
| 12 | Value per share on 2026-12-29: × (1 + 8.8223%)^(332 ÷ 365) | = | **40.18** (40.177938) |

Close of 2026-12-29: 124.61 dollars. Difference from the price: (40.177938 ÷ 124.61 − 1) × 100 = **−67.8%**.

**Checked a second and a third way.** By economic profit (capital already invested 146,976 plus the present value of every year's profit after tax less the charge for capital, year-end timing, then × (1 + WACC)^0.5): value of the operating assets 345,413.278950 against 345,413.278950 above, a difference of 3.0E-44. Recalculated in floating point as a spreadsheet does, in a function of its own: 40.177938 dollars a share against 40.177938.

**Bear, Base and Bull.** Only growth and the margin differ; everything else is as in Base.

| Scenario | Growth, years 1 to 5 | Margin in year 5 | Operating assets | Terminal share | Equity | Per share, balance-sheet day | Per share, 2026-12-29 | Difference from the price |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Bear | 4.73% | 4.17% | 340,204 | 57.0% | 292,845 | 36.55 (36.553709) | 39.48 (39.475667) | −68.3% |
| Base | 5.07% | 4.18% | 345,413 | 57.7% | 298,054 | 37.20 (37.203998) | 40.18 (40.177938) | −67.8% |
| Bull | 6.03% | 4.31% | 368,367 | 59.4% | 321,008 | 40.07 (40.069140) | 43.27 (43.272108) | −65.3% |

**What moves it** (Base; one assumption changed, the others unchanged; dollars a share on 2026-12-29).

| Assumption | Lower | Effect | Higher | Effect |
|---|---:|---:|---:|---:|
| operating margin reached in year 5, one point | 28.79 | -11.39 | 51.57 | 11.39 |
| cost of capital, one point (set directly) | 47.41 | 7.23 | 34.51 | -5.66 |
| revenue growth of years 1 to 5, one point | 38.63 | -1.55 | 41.81 | 1.63 |
| sales to capital, a tenth of its value | 39.40 | -0.78 | 40.82 | 0.64 |
| growth for ever, one point lower (2%); the return on new capital stays the cost of capital | 39.42 | -0.75 | 40.18 | 0.00 |
| tax rate of year 10 and after, one point | 40.68 | 0.50 | 39.68 | -0.50 |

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

**Base, the ten years** (millions of dollars; growth 7.10% in years 1 to 5, margin from -6.03% to 8.65% in year 5, sales to capital 3.1183, tax from 21.00% to 21.00%, cost of capital 8.7820%).

| Year | Growth | Revenue | Margin | Operating income | Losses used | Tax rate | Tax | Reinvestment | Free cash flow | Discount factor | Present value |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 7.10% | 95,813 | -3.09% | -2,961 | 0 | 21.00% | 0 | 2,036 | -4,998 | 0.958786 | -4,792 |
| 2 | 7.10% | 102,614 | -0.16% | -160 | 0 | 21.00% | 0 | 2,181 | -2,341 | 0.881383 | -2,063 |
| 3 | 7.10% | 109,897 | 2.78% | 3,055 | 3,055 | 21.00% | 0 | 2,336 | 719 | 0.810229 | 583 |
| 4 | 7.10% | 117,698 | 5.71% | 6,726 | 66 | 21.00% | 1,399 | 2,501 | 2,826 | 0.744819 | 2,105 |
| 5 | 7.10% | 126,052 | 8.65% | 10,903 | 0 | 21.00% | 2,290 | 2,679 | 5,935 | 0.684690 | 4,063 |
| 6 | 6.28% | 133,966 | 8.65% | 11,588 | 0 | 21.00% | 2,433 | 2,538 | 6,617 | 0.629415 | 4,165 |
| 7 | 5.46% | 141,278 | 8.65% | 12,221 | 0 | 21.00% | 2,566 | 2,345 | 7,309 | 0.578602 | 4,229 |
| 8 | 4.64% | 147,832 | 8.65% | 12,788 | 0 | 21.00% | 2,685 | 2,102 | 8,000 | 0.531891 | 4,255 |
| 9 | 3.82% | 153,479 | 8.65% | 13,276 | 0 | 21.00% | 2,788 | 1,811 | 8,677 | 0.488952 | 4,243 |
| 10 | 3.00% | 158,083 | 8.65% | 13,674 | 0 | 21.00% | 2,872 | 1,477 | 9,326 | 0.449479 | 4,192 |

Sum of the ten present values: **20,979.980**. Invested capital at the end of year 9: 50,633; return on it in year 10, after tax: 21.34%. Losses still carried after year 10: 0.

**The terminal value.**

- Profit after tax of year 11: 13,674.218 × 1.03 × (1 − 0.21) = 11,126.711
- Free cash flow of year 11: 11,126.711 × (1 − 3.00% ÷ 8.7820%) = 7,325.728
- Terminal value at the end of year 10: 7,325.728 ÷ (8.7820% − 3.00%) = 126,699.439
- Its present value: × 0.449479 (9.5 years) = **56,948.701**
- Value of the operating assets: 20,979.980 + 56,948.701 = **77,928.681**; the terminal value is **73.1%** of it.

**The bridge to one share** (millions of dollars, at the balance-sheet day 2025-12-31).

| Step | Line | Sign | Amount |
|---|---:|---:|---:|
| 1 | Value of the operating assets | + | 77,928.681 |
| 2 | Cash and short-term investments | + | 29,400.000 |
| 3 | Long-term investments outside the operations | + | 51.000 |
| 4 | Borrowings with finance leases | − | 54,098.000 |
| 5 | Operating lease liabilities | not taken off | — |
| 6 | Pension and other retirement deficits | − | 6,820.000 |
| 7 | Preferred shares | − | 5,750.000 |
| 8 | Non-controlling interests, redeemable ones too | − | 3.000 |
| 9 | Value of the equity of the common shareholders | = | 40,708.681 |
| 10 | Diluted shares: 785.347096 × 762.3 ÷ 759.8 | ÷ | 787.931155 |
| 11 | Value per share at the balance-sheet day | = | **51.67** (51.665276) |
| 12 | Value per share on 2026-12-29: × (1 + 10.4369%)^(363 ÷ 365) | = | **57.03** (57.026491) |

Close of 2026-12-29: 160.87 dollars. Difference from the price: (57.026491 ÷ 160.87 − 1) × 100 = **−64.6%**.

**Checked a second and a third way.** By economic profit (capital already invested 30,104 plus the present value of every year's profit after tax less the charge for capital, year-end timing, then × (1 + WACC)^0.5): value of the operating assets 77,928.680769 against 77,928.680769 above, a difference of 5.0E-45. Recalculated in floating point as a spreadsheet does, in a function of its own: 57.026491 dollars a share against 57.026491.

**What moves it** (Base; one assumption changed, the others unchanged; dollars a share on 2026-12-29).

| Assumption | Lower | Effect | Higher | Effect |
|---|---:|---:|---:|---:|
| cost of capital, one point (set directly) | 77.99 | 20.96 | 40.71 | -16.32 |
| operating margin reached in year 5, one point | 40.51 | -16.51 | 73.52 | 16.49 |
| revenue growth of years 1 to 5, one point | 52.23 | -4.80 | 62.10 | 5.07 |
| growth for ever, one point lower (2%); the return on new capital stays the cost of capital | 54.54 | -2.49 | 57.03 | 0.00 |
| sales to capital, a tenth of its value | 54.68 | -2.35 | 58.95 | 1.92 |
| tax rate of year 10 and after, one point | 58.47 | 1.44 | 55.58 | -1.44 |

## What to notice

**Microsoft.** Base 340.76 dollars a share on 29 December 2026 against a close of 461.84 (−26.2%); Bear 310.09, Bull
383.86.

1. The cost of capital moves it most: one point lower adds 42.35 dollars, one point higher takes 35.25 off. It stands
   at 10.79%, almost all of it cost of equity (beta 1.28 on a premium of 4.62% over 5.07%).
2. Revenue growth of years 1 to 5: one point is about 15 to 16 dollars.
3. The margin reached in year 5: one point is 7.83 dollars. Base takes the margin **down** from 46.78% in year 0 to
   44.64%, the median of five years in which the margin rose every year but one.
- The terminal value is 53.5% of the value of the operating assets: no warning (the limit is 75%).
- Sales to capital of 1.206 is the median of a series that falls every year, from 2.02 to 0.87, as capital spending
  rose. If the last year's 0.87 went on, each dollar of new revenue would need more capital than Base assumes; a tenth
  less sales to capital takes 5.58 dollars off.
- The long-term investments of 36,348 are added at their balance-sheet amount (a stated limit: no market value).
- Warnings of §4j that apply: none of the numeric ones. Two notes of stage 1 travel with the figures: the filing names
  no short-term debt and is counted as none; finance leases were added to the debt lines.

**Walmart.** Base 40.18 dollars a share against a close of 124.61 (−67.8%); Bear 39.48, Bull 43.27.

1. The margin reached in year 5 moves it most: one point (4.18% to 5.18% or 3.18%) is 11.39 dollars, more than a
   quarter of the value. The margin of year 0 happens to be the median, so Base keeps it flat for ten years.
2. The cost of capital: one point lower adds 6.76 dollars, one point higher takes 5.43 off.
3. Revenue growth of years 1 to 5: one point is about 1.6 dollars. Growth adds something because each new dollar of
   capital earns about 16% against a cost of 8.6%; it adds little because one point lasts five years only, the margin is
   thin, and new capital after year 10 earns no more than its cost.
- The terminal value is 57.7% of the value of the operating assets: no warning.
- The three scenarios lie within four dollars of each other, because five years of margins between 3.3% and 4.5% leave
  the rule little room. The distance to the price is far larger than the distance between the scenarios: under this
  rule no scenario comes near the price, and the price implies assumptions outside the company's own five years.
- Warning that applies: "long-term investments are not counted" (the filing names no such line; print shows 5,675
  inside other long-term assets, about 0.71 dollar a share).

**Boeing.** Base alone: 57.03 dollars a share against a close of 160.87 (−64.6%).

1. The cost of capital: one point lower adds 19.05 dollars, one point higher takes 16.59 off.
2. The margin reached in year 5: one point is about 16.5 dollars, more than a quarter of the value. That margin, 8.65%,
   is not Boeing's own: all five of its yearly margins are negative, so the margin of its industry group stands in.
3. Revenue growth of years 1 to 5: one point is about 5 dollars.
- The terminal value is 73.1% of the value of the operating assets, just under the 75% of the warning. The first two
  forecast years cost cash (−4,998 and −2,341).
- Warnings of §4j that apply: operating margin of year 0 below zero (−6.03% without the gain); the margin reached in year 5 is
  not from this company's own history (Aerospace/Defense, 79 firms, January 2026); the cost of debt is set by a
  stand-in (the risk-free rate plus the Baa2/BBB spread, 6.18%, the higher of the two); the gain of 9,672 inside the
  operating income of 2025 is taken out; a pension surplus of 221 is shown and not added; the return on invested
  capital of year 10, 21.34%, against a five-year median that is negative (−10.95%), see "Unclear" 6.
- **A last year far outside the history (§4l).** Revenue grew 34.50% in 2025; the rule takes 7.10% and its Bull would
  be 16.79%, so the last year is more than 5 points above. If 34.50% went on for five more years, every other
  assumption unchanged, the value would be 355.62 dollars a share (355.623723) instead of 57.03: an "as if" figure,
  not a forecast.
- Bear and Bull are not made: with no margin of its own there is no Bear or Bull margin, and the industry page gives
  one figure. The growth rates alone would give 6.94% and 16.79%.

**For all three.** The free cash flow of year 11 is lower than that of year 10 (Microsoft 264,850 after 331,824;
Walmart 24,414 after 30,105; Boeing 7,326 after 9,326). The rule of §4d makes the terminal year reinvest
growth ÷ return = 3% ÷ cost of capital of its profit (28% to 35%), while year 10 reinvests by sales to capital (7% to
17% of its profit after tax). The step is what the specification says; a reader should know it is there, because it
lowers all three values.

## Why all three values stand far below the close

The reviewer of this document looked for an error that would explain it and found none: every table was calculated again
from the text, the inputs from the SEC's answers. The gap comes from the assumptions the specification fixes. Each line
changes only what it names (dollars a share on 29 December 2026).

| | Microsoft | Walmart | Boeing |
|---|---:|---:|---:|
| Close | 461.84 | 124.61 | 160.87 |
| Base | 340.76 | 40.18 | 57.03 |
| New capital after year 10 keeps earning what it earns in year 10 (36.6%, 16.8%, 21.3%), not only its cost | 390.15 | 47.19 | 81.38 |
| Cost of capital one point lower | 384.99 | 47.41 | 77.99 |
| Both together | 455.59 | 59.24 | 117.20 |
| One assumption that alone would give the close | cost of capital 8.5% | margin 11.6% (4.2% today) | margin 14.95% (8.65% used) |

- **The first rule to question** is the return on new capital after year 10: the specification sets it equal to the cost
  of capital for every company. That is the cautious choice, and it is worth 49, 7 and 24 dollars a share here.
- **Then the beta**: 1.25 without debt for all software companies makes Microsoft's cost of capital 10.8%.
- **Then the margin**: a median of five years takes Microsoft's margin below today's (about 17 dollars a share), and an
  industry total stands in for Boeing.
- **Walmart is different**: its price is about 46 times its yearly profit. No ordinary change of these assumptions
  comes near the close.
- Growth for ever, sales to capital and leases matter much less.

Each of these is a value the owner can change on the page; none of them is a mistake in the calculation.

## Where the specification is unclear, and how it was read

1. **The tax rate's path.** "Moves in equal steps to 21% in year 10": read as nine equal steps from year 1 to year 10
   (the third example of §4k does the same over five years).
2. **Growth in years 6 to 10**: five equal steps, year 10 grows at the growth for ever (§4m, rule 7's formula).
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
   by someone who had seen the engine, so in these lines it is no longer blind; a second session checks them.
10. **The pension line.** The specification takes off "pension and other retirement deficits … at the amount on the
    balance sheet"; the stored line is the part due later than a year (6,378). The part due within a year (442) is on
    the balance sheet as well and is taken off too: the builder's reading, about 0.62 dollar a share. A surplus (221)
    is only shown, by the owner's rule of 30 December.
11. **Results a professional may not accept as they stand**, calculated as the specification says: losses carried at
    the start are nought, although Boeing has years of losses behind it; Boeing's margin comes from an industry total
    in which a few large companies weigh most; Microsoft's sales to capital is a median of a falling series; the step
    down in free cash flow at year 11 described above; borrowings at book value.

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
- The table "Why all three values stand far below the close" is the reviewer's calculation, not the script's.
- The second and third way of checking use the same inputs and the same reading of the specification: they prove the
  arithmetic, not the reading. Only the comparison with the engine tests the reading.
