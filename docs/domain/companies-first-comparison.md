---
id: companies-first-comparison
type: domain
title: Companies — our figures against the printed reports of Microsoft, Walmart and Boeing, and what the SEC's real answers taught us, 2026-12-29
status: living
updated: 2026-12-29
related:
  - "[[PLAN-0017-companies-stage-1]]"
  - "[[companies-sources]]"
  - "[[companies-control-numbers]]"
---

# Our figures against the printed ones

The SEC's answers were read once, by run 52543776715 on 2026-12-29. Our code read them, and every figure was laid beside the
number printed in the company's own report ([[companies-control-numbers]], typed by somebody else before our code saw a real
answer). The printed numbers were not changed, and no code was written to reach a number. The same comparison runs as a test
on small cuts of the SEC's answers (`tests/test_companies_real.py`), so a later change that breaks a figure is seen.

**The result: 189 of 193 printed figures match exactly.** The four that do not are two lines, each with a known cause:

1. **Microsoft, depreciation and amortisation (two years).** Microsoft files its line "Depreciation, amortization, and other"
   under no name of the SEC's standard list. The data holds only the two parts from the notes, rounded: 34,300 of
   depreciation and 4,700 of amortisation. Ours is their sum, 39,000 against 38,534 printed (28,000 against 29,433 the year
   before), and the cell says so. EBITDA is off by the same amount: 0.2% (1% the year before). The other choice is an
   empty cell; then Microsoft has no EBITDA at all.
2. **Boeing, preferred shares (two years).** Boeing owes the holders 5,750. The SEC's data has the dividends on these
   shares, but not the amount, in no field we could find. Our cell stays empty, and so do Boeing's enterprise value and
   the two multiples made from it. Before this test they would have left the 5,750 out with only a small note.

"Not printed" means the pages that were read do not print it; ours is then shown without a verdict.

## Line by line

In millions of dollars. Each cell: our figure / the printed one. Costs and payments are shown without their minus. Words in
brackets: the report prints no such line, and its printed parts were added by hand.

### Microsoft

| Line | year to 2026-06-30 | year to 2025-06-30 | Match |
|---|---:|---:|---|
| Revenue | 331,839 / 331,839 | 281,724 / 281,724 | yes |
| Cost of revenue | 106,374 / 106,374 | 87,831 / 87,831 | yes |
| Operating income | 155,237 / 155,237 | 128,528 / 128,528 | yes |
| Interest expense | 3,051 / 3,051 | 2,385 / 2,385 | yes |
| Income before tax | 165,934 / 165,934 | 123,627 / 123,627 | yes |
| Income tax | 32,185 / 32,185 | 21,795 / 21,795 | yes |
| Net income | 133,749 / 133,749 | 101,832 / 101,832 | yes |
| Depreciation and amortisation | 39,000 / 38,534 | 28,000 / 29,433 | no |
| Share-based pay | 12,405 / 12,405 | 11,974 / 11,974 | yes |
| Operating cash flow | 182,935 / 182,935 | 136,162 / 136,162 | yes |
| Capital expenditure | 115,948 / 115,948 | 64,551 / 64,551 | yes |
| Dividends paid | 26,445 / 26,445 | 24,082 / 24,082 | yes |
| Shares bought back | 22,271 / 22,271 | 18,420 / 18,420 | yes |
| Cash and cash equivalents | 20,935 / 20,935 | 30,242 / 30,242 | yes |
| Cash and short-term investments (cash + short-term investments) | 76,843 / 76,843 | 94,565 / 94,565 | yes |
| Current assets | 207,710 / 207,710 | 191,131 / 191,131 | yes |
| Total assets | 758,376 / 758,376 | 619,003 / 619,003 | yes |
| Borrowings (current portion + long-term debt + finance leases) | 106,888 / 106,888 | 89,323 / 89,323 | yes |
| Operating lease liabilities | 21,925 / 21,925 | 22,861 / 22,861 | yes |
| Operating lease cost | 6,968 / 6,968 | 5,524 / 5,524 | yes |
| Discount rate of operating leases | 3.7% / 3.7% | 3.5% / 3.5% | yes |
| Current liabilities | 168,825 / 168,825 | 141,218 / 141,218 | yes |
| Total liabilities | 315,989 / 315,989 | 275,524 / 275,524 | yes |
| Shareholders' equity | 442,387 / 442,387 | 343,479 / 343,479 | yes |

### Walmart

| Line | year to 2026-01-31 | year to 2025-01-31 | Match |
|---|---:|---:|---|
| Revenue | 713,163 / 713,163 | 680,985 / 680,985 | yes |
| Cost of revenue | 535,395 / 535,395 | 511,753 / 511,753 | yes |
| Operating income | 29,825 / 29,825 | 29,348 / 29,348 | yes |
| Interest expense (interest on debt + on finance leases) | 2,799 / 2,799 | 2,728 / 2,728 | yes |
| Income before tax | 29,469 / 29,469 | 26,309 / 26,309 | yes |
| Income tax | 7,199 / 7,199 | 6,152 / 6,152 | yes |
| Net income including non-controlling interests | 22,270 / 22,270 | 20,157 / 20,157 | yes |
| Net income | 21,893 / 21,893 | 19,436 / 19,436 | yes |
| Net income of non-controlling interests | 377 / 377 | 721 / 721 | yes |
| Depreciation and amortisation | 14,203 / 14,203 | 12,973 / 12,973 | yes |
| Share-based pay | 3,603 / 3,603 | 2,769 / 2,769 | yes |
| Operating cash flow | 41,565 / 41,565 | 36,443 / 36,443 | yes |
| Capital expenditure | 26,642 / 26,642 | 23,783 / 23,783 | yes |
| Dividends paid | 7,507 / 7,507 | 6,688 / 6,688 | yes |
| Shares bought back | 8,088 / 8,088 | 4,494 / 4,494 | yes |
| Cash and cash equivalents | 10,727 / 10,727 | 9,037 / 9,037 | yes |
| Cash and short-term investments (cash; no short-term investments are printed) | 10,727 / 10,727 | 9,037 / 9,037 | yes |
| Current assets | 84,874 / 84,874 | 79,458 / 79,458 | yes |
| Total assets | 284,668 / 284,668 | 260,823 / 260,823 | yes |
| Borrowings (short-term borrowings + long-term debt, both parts + finance leases, both parts) | 51,523 / 51,523 | 45,790 / 45,790 | yes |
| Operating lease liabilities (both parts) | 15,572 / 15,572 | 14,324 / 14,324 | yes |
| Operating lease cost | 2,434 / 2,434 | 2,347 / 2,347 | yes |
| Discount rate of operating leases | 6.7% / 6.7% | 6.5% / 6.5% | yes |
| Current liabilities | 107,469 / 107,469 | 96,584 / 96,584 | yes |
| Total liabilities (total assets - total equity - redeemable interest) | 178,488 / 178,488 | 163,131 / 163,131 | yes |
| Non-controlling interests | 6,270 / 6,270 | 6,408 / 6,408 | yes |
| Redeemable non-controlling interests | 293 / 293 | 271 / 271 | yes |
| Shareholders' equity | 99,617 / 99,617 | 91,013 / 91,013 | yes |
| Total equity | 105,887 / 105,887 | 97,421 / 97,421 | yes |
| Cash of the cash flow statement | 11,321 / 11,321 | 9,536 / 9,536 | yes |

### Boeing

| Line | year to 2025-12-31 | year to 2024-12-31 | year to 2023-12-31 | Match |
|---|---:|---:|---:|---|
| Revenue | 89,463 / 89,463 | 66,517 / 66,517 | 77,794 / 77,794 | yes |
| Cost of revenue | 85,174 / 85,174 | 68,508 / 68,508 | 70,070 / 70,070 | yes |
| Operating income | 4,281 / 4,281 | -10,707 / -10,707 | -773 / -773 | yes |
| Interest expense | 2,771 / 2,771 | 2,725 / 2,725 | 2,459 / 2,459 | yes |
| Income before tax | 2,635 / 2,635 | -12,210 / -12,210 | -2,005 / -2,005 | yes |
| Income tax | 397 / 397 | -381 / -381 | 237 / 237 | yes |
| Net income including non-controlling interests | 2,238 / 2,238 | -11,829 / -11,829 | -2,242 / -2,242 | yes |
| Net income | 2,235 / 2,235 | -11,817 / -11,817 | -2,222 / -2,222 | yes |
| Net income of non-controlling interests | 3 / 3 | -12 / -12 | -20 / -20 | yes |
| Depreciation and amortisation | 1,953 / 1,953 | 1,836 / 1,836 | 1,861 / 1,861 | yes |
| Share-based pay | 426 / 426 | 407 / 407 | 690 / 690 | yes |
| Operating cash flow | 1,065 / 1,065 | -12,080 / -12,080 | 5,960 / 5,960 | yes |
| Capital expenditure | 2,942 / 2,942 | 2,230 / 2,230 | 1,527 / 1,527 | yes |
| Dividends paid | 331 / 331 | empty / not printed | empty / not printed | yes |
| Cash and cash equivalents | 10,921 / 10,921 | 13,801 / 13,801 | 12,691 / 12,691 | yes |
| Cash and short-term investments (cash + short-term and other investments) | 29,400 / 29,400 | 26,282 / 26,282 | 15,965 / 15,965 | yes |
| Current assets | 128,459 / 128,459 | 127,998 / 127,998 | 109,275 / 109,275 | yes |
| Total assets | 168,235 / 168,235 | 156,363 / 156,363 | 137,012 / 137,012 | yes |
| Borrowings (2025: the two printed debt lines; 2024 and 2023: Total debt) | 54,098 / 54,098 | 53,864 / 53,864 | 52,307 / 52,307 | yes |
| Operating lease liabilities | 2,267 / not printed | 2,094 / 2,094 | 1,814 / 1,814 | yes |
| Operating lease cost | 601 / not printed | 530 / 530 | 457 / 457 | yes |
| Discount rate of operating leases | 3.97% / not printed | 3.43% / 3.43% | 3.21% / 3.21% | yes |
| Current liabilities | 108,115 / 108,115 | 97,078 / 97,078 | 95,827 / 95,827 | yes |
| Total liabilities | 162,778 / 162,778 | 160,277 / 160,277 | 154,240 / 154,240 | yes |
| Non-controlling interests | 3 / 3 | -6 / -6 | 5 / 5 | yes |
| Preferred shares | empty / 5,750 | empty / 5,750 | empty / not printed | no |
| Shareholders' equity | 5,454 / 5,454 | -3,908 / -3,908 | -17,233 / -17,233 | yes |
| Total equity | 5,457 / 5,457 | -3,914 / -3,914 | -17,228 / -17,228 | yes |
| Gain or loss on disposals of assets | 9,672 / 9,672 | 46 / not printed | 2 / not printed | yes |
| Cash of the cash flow statement | 11,663 / 11,663 | 13,822 / 13,822 | 12,713 / 12,713 | yes |
| Restricted cash | 742 / 742 | 21 / 21 | 22 / 22 | yes |

Printed numbers without a line of ours: the diluted shares, the segments (below), the pension lines, and the single
parts of the debt and of the leases, which stand inside our totals.

## Measure by measure

The newest year. Each cell: ours / the same measure worked out from the printed figures alone, by a second formula in the test.
47 of 51 agree. Three of the others follow from Microsoft's depreciation. The fourth is Boeing's growth of operating income:
from a loss there is no meaningful growth, and our cell says that.

| Measure | Microsoft | Walmart | Boeing |
|---|---:|---:|---:|
| Revenue growth over one year | 17.8% / 17.8% | 4.7% / 4.7% | 34.5% / 34.5% |
| Growth of operating income | 20.8% / 20.8% | 1.6% / 1.6% | empty / no meaning (from a loss) |
| Gross margin | 67.9% / 67.9% | 24.9% / 24.9% | 4.8% / 4.8% |
| Operating margin | 46.8% / 46.8% | 4.2% / 4.2% | 4.8% / 4.8% |
| Net margin | 40.3% / 40.3% | 3.1% / 3.1% | 2.5% / 2.5% |
| EBITDA | 194,237 / 193,771 (no) | 44,028 / 44,028 | 6,234 / 6,234 |
| EBITDA, adjusted for leases | 201,205 / 200,739 (no) | 46,462 / 46,462 | 6,835 / not printed |
| Operating cash flow against net income | 1.37 / 1.37 | 1.90 / 1.90 | 0.48 / 0.48 |
| Free cash flow | 66,987 / 66,987 | 14,923 / 14,923 | -1,877 / -1,877 |
| Free cash flow margin | 20.2% / 20.2% | 2.1% / 2.1% | -2.1% / -2.1% |
| Share-based pay as a share of revenue | 3.7% / 3.7% | 0.5% / 0.5% | 0.5% / 0.5% |
| Net operating assets, plain | 472,432 / 472,432 | 146,976 / 146,976 | 30,155 / 30,155 |
| Net debt | 30,045 / 30,045 | 40,796 / 40,796 | 24,698 / 24,698 |
| Net debt, adjusted for leases | 51,970 / 51,970 | 56,368 / 56,368 | 26,965 / not printed |
| Net debt to EBITDA | 0.15 / 0.16 (no) | 0.93 / 0.93 | 3.96 / 3.96 |
| Operating income to interest expense | 50.88 / 50.88 | 10.66 / 10.66 | 1.54 / 1.54 |
| Dividends | -26,445 / -26,445 | -7,507 / -7,507 | -331 / -331 |
| Buybacks | -22,271 / -22,271 | -8,088 / -8,088 | empty / not printed |

The market measures (market value, enterprise value and its multiples, price to earnings, free cash flow yield) need a stored price and were not compared.

## The checks of the audit

On all reports filed since 29 December 2019 (28 of each company). Each cell: passed / failed / could not be made, because the
document lacks a line that the check needs.

| Check | Microsoft | Walmart | Boeing |
|---|---|---|---|
| the balance sheet balances | 56 / 0 / 0 | 77 / 0 / 7 | 56 / 0 / 0 |
| the cash flows add up to the change in cash | 91 / 0 / 0 | 62 / 0 / 1 | 61 / 0 / 2 |
| the cash of the cash flow statement is the cash of the balance sheets | 28 / 0 / 63 | 0 / 3 / 60 | 33 / 1 / 29 |
| the parts of gross profit add up | 91 / 0 / 8 | 0 / 0 / 28 | 91 / 0 / 0 |
| the parts of net income including non-controlling interests add up | 0 / 0 / 28 | 91 / 0 / 35 | 75 / 0 / 16 |
| the parts of total assets add up | 0 / 0 / 56 | 0 / 0 / 84 | 0 / 0 / 56 |
| the parts of total liabilities add up | 0 / 0 / 56 | 0 / 0 / 77 | 0 / 0 / 56 |
| the parts of total equity add up | 0 / 0 / 28 | 77 / 0 / 77 | 54 / 0 / 88 |
| all | 266 / 0 / 239 | 307 / 3 / 369 | 370 / 1 / 247 |

**Four checks fail, all four for one cause.** They compare the cash of the cash flow statement with that of the balance sheet. When
a company is selling a business, that business's cash stands on a line of its own. The amounts are in the data under that
name: 1,848 million at Walmart on 31 January 2021 (three quarterly reports of 2021), 41 million at Boeing (its report of
27 October 2026). The figures themselves are right. The check was left as it is; the repair, if wanted, is to let it read that line.

**What is rarely checked:** the parts of total assets and of total liabilities. None of the three files a total of its non-current assets or
non-current liabilities under the names we know.

## A line the filing does not name

The owner's rule of 29 December: such a line counts as none only when the balance sheet still adds up without it, with a note
in the cell; otherwise the cell stays empty with its reason. The code adds the lines it knows and compares them with the
printed subtotal, to the dollar. A line filed under an unusual name leaves the sum short, and the cell stays empty.

| Missing line | Company | What the sum shows | Result |
|---|---|---|---|
| Short-term debt | Microsoft, 30 June 2026 | 9,227 + 42,416 + 14,945 + 2,534 + 72,965 + 26,738 = 168,825, the printed current liabilities | none; borrowings 106,888 |
| Short-term investments | Walmart, 31 January 2026 | 10,727 + 11,172 + 58,851 + 4,124 = 84,874, the printed current assets | none; net debt 40,796 |
| (nothing missing) | Boeing | files its short-term investments, and its debt in two lines that hold the leases | the rule is not needed |

- **What the sum proves:** that no line of the balance sheet is unknown to us. **What it cannot prove:** that nothing lies inside a line
  called "other". For short-term debt and investments we accept that, and the note stands in the cell.
- **Finance leases are different.** Microsoft keeps 66,594 million of them inside its "other" liabilities. So beside an "other" or an "accrued" line
  the sum proves nothing about finance leases, and the cell stays empty. All three companies name their finance leases, so no cell is empty for this.
- **The rule on every balance sheet of the test files**, with the company's own short-term debt or investments hidden: the sum was short every
  time there was something to find, for example by the 6,693 of Microsoft's commercial paper on 30 June 2024.
- **It is careful to a fault.** Boeing has a line for customer financing that is not on our list. If Boeing did not name its short-term
  investments, 7 of its 10 sheets would not add up and the cell would stay empty.

## Segments

**The SEC's service carries no figure by segment:** 0 of 33,058 figures of Microsoft, 0 of 25,528 of Walmart and 0 of 34,924 of Boeing. This is by
design: its page says a fact must "Apply to the entire filing entity". Three ways are open to the owner:

1. The reason in the cell ("the source has no figures by segment"), which is built. Nothing more to do.
2. The SEC's quarterly data sets of the financial statements, which have had a field "segments" since December 2024. They hold only what stands on the
   main statements, and segment revenue stands in a note, so they would probably not help. Not tried.
3. The filing's own data file. It holds everything the company tagged, segments too, and probably also the three amounts missing above
   (Microsoft's depreciation line, Walmart's lease interest, Boeing's preferred shares). It is a new reader with a new proof. Not tried.

**Recommendation:** 1 for stage 1, and 3 as a task of its own afterwards, because it would close the other gaps too.

## What was corrected in the list of names

Of the 134 names in `ingest/companies/us_gaap.json`, 111 were seen in the reports of at least one of the three and are marked with the day and the
companies; 23 are marked unproven and stay only because another company may use them. Corrected, each for a reason that holds for any company:

| What | Why |
|---|---|
| Shares outstanding come only from the cover page | Boeing files its issued shares (1,012 million) under the other name; 228 million of them it holds itself |
| Interest expense may be the net interest before the interest income | Walmart prints 481 for finance leases, and the data has only the note's 383. Net 2,431 plus income 368 is 2,799, the printed total. Before: 2,701 |
| Exchange-rate effect: a second name | Microsoft uses the longer one; its cash flows are now checked, and add up |
| Restricted cash: the name Boeing uses | 742, 21 and 22, as printed |
| Gain on disposals: the name without a "1" | Boeing's 9,672 |
| Preferred shares shown only by their dividends are a missing amount, not none | Boeing, above |
| Depreciation plus amortisation where no total is filed, with a note | Microsoft, above |
| Finance leases: the doubt in the note is gone | by the SEC's own definition the names of the long-term debt lines "Excludes capital lease obligations" |
| Dropped: `SalesRevenueNet` | none of the three has filed it since December 2019 |

## The questions left from the reviews

- **Do the debt names already hold the finance leases?** At Boeing yes: its names are "debt and lease obligation", and 54,098 is the printed total. At Microsoft and Walmart no; they are added.
- **The liquidation preference of Boeing's preferred shares** is not in the data.
- **Does the gain on assets hold the gain on a business?** At Boeing yes. The SEC defines that name as a gain on property, plant and equipment, yet Boeing's 9,672 stands beside
  10,585 of proceeds from selling businesses, and no separate gain on a business is filed. The measure now says that some companies do this. Where a company files both names, both are shown; whether one holds the other cannot be told.
- **Are the job's ceilings right?** Yes, with much room: 28 reports of 100, at most 3,003 figures of 30,000, at most 679 checks of 5,000.
- **The field `cik`** is in both answers. In a company's record it is text with leading zeros ("0000789019"), in the figures a number (789019). The code reads both.
- **The industry codes:** Microsoft 7372, Walmart 5331, Boeing 3721. All three are ordinary companies for our rule. The codes of banks and insurers were not seen.

## Not verified

- Boeing's year 2025 against its annual report: the printed numbers come from its results release. Its operating leases of 2025 (2,267, cost 601, rate 3.97%) are not printed there.
- The last twelve months, and the quarterly reports, against print. Only fiscal years were compared.
- The 23 unproven names, and any company but these three.
