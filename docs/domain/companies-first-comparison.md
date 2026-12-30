---
id: companies-first-comparison
type: domain
title: Companies — our figures against the printed reports of Microsoft, Walmart and Boeing, and what the SEC's real answers taught us, 2026-12-29
status: living
updated: 2026-12-30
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

### The returns on operating assets, and Boeing's second year, by hand

Added on 29 December (the figures review, point C6). Each cell: ours / worked out by hand from the printed figures, once by a second formula in the
test and once on a calculator. Net operating assets are total assets less cash and short-term investments, less the liabilities that carry no interest.

| | Microsoft, year to 2026-06-30 | Walmart, year to 2026-01-31 | Boeing, year to 2025-12-31 | Boeing, year to 2024-12-31 |
|---|---:|---:|---:|---:|
| Net operating assets, opening and closing | 338,237 and 472,432 | 134,445 and 146,976 | 23,668 and 30,155 | 19,114 and 23,668 |
| Tax rate used | 19.40% / 19.40% (32,185 of 165,934) | 24.43% / 24.43% (7,199 of 29,469) | 21% / 21% | 21% / 3.12% at first, see below |
| Return on operating assets, plain | 30.87% / 30.87% | 16.02% / 16.02% | 12.57% / 12.57% | -39.54% / -39.54% |
| Average operating lease liability, and its rate | 22,393 at 3.7% | 14,948 at 6.7% | not printed | 1,954 at 3.43% |
| Return on operating assets, adjusted for leases | 29.41% / 29.41% | 14.97% / 14.97% | 11.86% / not printed | -36.01% / -36.01% |
| Revenue growth over one year | 17.8% / 17.8% | 4.7% / 4.7% | 34.5% / 34.5% | -14.5% / -14.5% |

- **Boeing 2025, the tax rate.** 397 of tax on 2,635 is 15.1%. Without the gain of 9,672 on disposals, taxed at 21%, it would be 23.2%: the gain
  moves the rate by more than five points, so the rule takes the statutory 21%. The hand calculation follows the same rule and agrees.
- **Boeing 2024, the tax rate: a difference, explained and not tuned away.** By hand from the printed figures the rate is 381 of 12,210, or 3.12%,
  and the plain return would be -48.5% (adjusted -44.2%). Ours uses 21%. The cause: the SEC's data holds 3,145 for a changed valuation allowance,
  from Boeing's tax note, which the control numbers do not print. Without it the rate is 28.9%, more than five points away, so the rule takes 21%.
  The rule worked as written; the hand calculation lacked a figure. With 21% the two agree.
- **Boeing 2024 over 2023, the other measures:** 13 of the 18 agree with the second formula. Three are empty on purpose where the formula gives a
  number: growth of operating income (from a loss), cash flow against a net loss, and net debt to a negative EBITDA. Two are not printed
  (dividends and buybacks).
- **The last twelve months could not be checked against print:** the control numbers hold no quarterly report.

## The checks of the audit

On all reports filed since 29 December 2019 (28 of each company). Each cell: passed / failed / could not be made, because the
document lacks a line that the check needs.

| Check | Microsoft | Walmart | Boeing |
|---|---|---|---|
| the balance sheet balances | 56 / 0 / 0 | 77 / 0 / 7 | 56 / 0 / 0 |
| the cash flows add up to the change in cash | 91 / 0 / 0 | 62 / 0 / 1 | 61 / 0 / 2 |
| the cash of the cash flow statement is the cash of the balance sheets | 28 / 0 / 63 | 0 / 0 / 63 | 34 / 0 / 29 |
| the parts of gross profit add up | 91 / 0 / 8 | 0 / 0 / 28 | 91 / 0 / 0 |
| the parts of net income including non-controlling interests add up | 0 / 0 / 28 | 91 / 0 / 35 | 75 / 0 / 16 |
| the parts of total assets add up | 0 / 0 / 56 | 0 / 0 / 84 | 0 / 0 / 56 |
| the parts of total liabilities add up | 0 / 0 / 56 | 0 / 0 / 77 | 0 / 0 / 56 |
| the parts of total equity add up | 0 / 0 / 28 | 77 / 0 / 77 | 54 / 0 / 88 |
| all | 266 / 0 / 239 | 307 / 0 / 372 | 371 / 0 / 247 |

**No check fails now.** In the first run four failed (Walmart 307 / 3 / 369, Boeing 370 / 1 / 247), all four in the check that compares the
cash of the cash flow statement with that of the balance sheet, and all four because a business was being sold: its cash stands
on a line of its own. The figures themselves were right. Two rules were added on 29 December (the figures review, points C1 and C2); each
holds for any company:

- **Boeing, the report of 27 October 2026 (0001628280-26-067508).** Opening cash 11,663 and closing cash 9,541 both equal the balance
  sheet's cash plus restricted cash. But 11,663 plus the change of -2,081 misses 9,541 by 41, and the same report files exactly 41 as
  "cash of a business held for sale" on 31 December 2025. The rule: where opening cash plus the change misses the closing cash by
  exactly that line, at the opening or the closing day and in the same document, the check passes and says so. Without such a line nothing
  changes, and a difference of 40 beside a line of 41 still fails. Before this rule the failure emptied every last-twelve-months cell of
  Boeing in Compare.
- **Walmart, the three quarterly reports of 2021 (0000104169-21-000042, -000058, -000072).** A sentence here said that 1,848 stands in these
  three reports under the name of that line. That was wrong. Walmart's file has no such name at all. The 1,848 stands once, on 31 January
  2021, in the annual report 0000104169-21-000033, under a second name for the statement's cash: the cash "including disposal group and
  discontinued operations". In the three quarterly reports that second name carries the statement's whole cash (17,788 at the opening, against
  17,741 on the balance sheet), and the usual name is absent. Our code did not know the second name, took the balance sheet's cash in its
  place, and then compared it with a change in cash that counts restricted cash as well: two unlike things, 1,847, 1,845 and 1,840 apart.
  The rule: the second name is read as the statement's cash; because it says that it counts restricted cash and the cash of a business
  held for sale, the balance sheet's cash is compared with both added. Walmart files no amount of restricted cash, so the three checks are
  now "could not be made", like Walmart's 60 others of this kind, and no longer "failed". **This check has never been made for Walmart:**
  0 of 63.
- **What the three failures touched:** one cell. Walmart's revenue growth over five years in the last-twelve-months column goes back to the
  first nine months of fiscal 2022, a figure of the third of these reports, and Compare would have shown it empty. No other shown column rested
  on them. It is not touched now.
- Walmart's cut in the tests holds no report of 2021, so the second name is tested on invented figures and was run once on the SEC's whole
  answer; Boeing's 41 is in the cut and in the test.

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

### Which company will show an empty debt block

The rule is the owner's and was not changed. In plain words, borrowings, net debt, both net-debt multiples, net operating assets, the returns
on them and enterprise value are all empty for a company of which all three are true:

1. its debt lines are filed under names that leave finance leases out (the usual "long-term debt" names do, by the SEC's definition);
2. its filing names no finance lease amount at all, under none of the three names we know;
3. its balance sheet has an "other" or an "accrued" line among the liabilities: beside one, the sum cannot prove that no finance lease lies inside.

Almost every balance sheet has such a line, so in practice the first two decide. That is a company with no finance leases, or with ones it does not
name. Microsoft, Walmart and Boeing all name theirs, so none of the three is such a company; how many of the next seven are is not known
until they are loaded.

**A proposal for the owner, not built:** in that case show the debt that IS named, as a stand-in, with the note "finance leases are not named in
this filing" in the cell, instead of an empty cell. A stand-in is already marked as one and is never taken where a filing gives the figure itself.
The other choice stays as it is: the whole block empty with its reason.

**2026-12-30 — the owner decided: yes, and it is built.** His words: "Debt that is named, when finance leases are not named: show it, with the note
behind the tap." Where a filing names no finance lease amount and the sums cannot prove that there are none, borrowings are the debt that is named;
the figure, and every measure that rests on it (net debt, both net-debt multiples, net operating assets, the returns on them, enterprise value and its
multiples), carries the note "finance leases are not named in this filing". It is a stand-in: it is never taken where any filing gives the same day's
figure with its leases. A filing that names its finance leases in part (one of two halves) still gives an empty cell that names them, and so does every
other missing line. So the three conditions above no longer empty the debt block; they put the note beside it. The figures of Microsoft, Walmart and
Boeing in this document did not change: all three name their finance leases (`tests/test_companies_real.py`).

**2026-12-30 — the seven further companies are not in this comparison.** Their figures were read from the SEC's answers of that day and checked
only by arithmetic inside one filing (`tests/test_companies_seven.py`); none was held against a printed report. What was added to the mapping
for them, and what stays empty, is in [[PLAN-0017-companies-stage-1]] under that date.

## The seven further companies

**2026-12-30 — held against print, two fiscal years each.** A reader took the figures from the printed annual reports before seeing ours; the
pages were read as text taken out of the PDF files, not looked at as pictures. `tests/test_companies_seven.py` holds the printed figures
(`FILED`, the newest year; `BEFORE`, the year before) and, in `DIFFERENT`, every place where ours is not the printed figure, with its reason.
This replaces the paragraph of the same date above that says none of the seven was held against print.

| Company | Report | Address | Pages (income, cash flow, balance sheet, notes) |
|---|---|---|---|
| Apple | Form 10-K 2026 | https://s2.q4cdn.com/470004039/files/doc_earnings/2026/q4/filing/10K-Q4-2026-as-filed.pdf | 35, 39, 37, 50 |
| Alphabet | Form 10-K 2025 | https://s206.q4cdn.com/479360582/files/doc_financials/2025/q4/GOOG-10-K-2025.pdf | 50, 53, 49, 70 to 75 |
| Amazon | Annual Report 2025 with the 10-K | https://s2.q4cdn.com/299287126/files/doc_financials/2026/ar/Amazon-2025-Annual-Report.pdf | 48, 47, 50, 66 to 73 |
| Meta | Form 10-K 2025, a copy on a third-party site (secondary source; Meta's own file was not found), and Meta's own release for the three statements | https://fortune.com/company-assets/1548/quartr/annual-report-10-k-b7912-2026-01-29-11-26-03.pdf ; https://s21.q4cdn.com/399680738/files/doc_news/Meta-Reports-Fourth-Quarter-and-Full-Year-2025-Results-2026.pdf | 91, 94, 90, 110, 123; release 6 to 8 |
| Nvidia | Annual Report 2026 with the 10-K | https://s201.q4cdn.com/141608511/files/doc_financials/2026/ar/2026-Annual-Report-Web.pdf | 167, 171, 169, 195 |
| Tesla | Form 10-K 2025 | https://ir.tesla.com/_flysystem/s3/sec/000162828026003952/tsla-20251231-gen.pdf | 53, 56, 52, 76, 80 |
| Procter & Gamble | Form 10-K 2026 | https://s204.q4cdn.com/332108499/files/doc_financials/2026/ar/2026_form_10k.pdf | 39, 42, 40, 64 to 67 |
| Alphabet, quarter | Form 10-Q to 30 September 2026 | https://s206.q4cdn.com/479360582/files/doc_financials/2026/q3/GOOG-10-Q-Q3-2026.pdf | 5 |

Held against print for both years: revenue, operating income, net income, cash from operations, total assets, shareholders' equity, cash,
depreciation and amortisation, and borrowings (the printed debt lines added, finance leases included); for the newest year also capital
expenditure and cash with short-term investments. Everything equals print but these:

- **Tesla, depreciation: 5,030 and 4,120 against the printed 6,148 and 5,368.** Tesla prints one line, "Depreciation, amortization and
  impairment", which the SEC's data does not carry; it carries depreciation alone, 1,118 and 1,248 less. Ours shows that as a stand-in with
  the note "only depreciation is named in this filing; amortisation is not in it", and EBITDA carries the note.
- **Procter & Gamble, borrowings to June 2025: 34,507 against 34,508.** The two printed lines, each rounded, add to 34,508; the names of the
  note, which ours adds, to 34,507.
- **The borrowings of 2024 of Alphabet and Meta, read by a second reader who did not know ours, equal ours.** Alphabet 15,859: commercial
  paper "$2.3 billion", in words only and rounded, so this one rests on a rounded amount; current portion of long-term notes 999; long-term
  debt 10,883; finance leases 235 + 1,442 (https://s206.q4cdn.com/479360582/files/doc_financials/2024/q4/goog-10-k-2024.pdf , p. 52, 73, 74).
  Meta 29,535: long-term debt 28,826, nothing due within a year, finance leases 76 + 633
  (https://s21.q4cdn.com/399680738/files/doc_financials/2024/ar/Meta-12-31-2024-10K-ARS.pdf , p. 88 and printed p. 107); read in the report
  for 2024, not in the column for 2024 of the report for 2025, which gives no finance leases for that day, so ours takes the figure from the
  report of 2024.

What print settled, each as a general rule of the mapping and none for one company:

- **Tesla's debt, 8,376 and 8,213, equals print.** It prints "Debt and finance leases, net of current portion" beside its own current line,
  and files the later part under `LongTermDebt`, a name that by its definition holds the part due within a year too. The proof is in the
  numbers: all liabilities equal the current ones plus that amount and the other later lines to the dollar (54,941 = 31,714 + 6,584 + 152 +
  12,860 + 3,631, and so in every year from 2020), so the amount is not in the current ones. The finance leases due within a year (71) stand
  beside `DebtCurrent` (1,569) and are added; because that name does not say whether it holds them already, the figure is a stand-in whose
  note says that they may be counted twice. For Tesla print shows that they are not.
- **Alphabet's depreciation, 21,136 and 15,311, equals print:** it prints one line, "Depreciation of property and equipment", and no
  amortisation. Decided for the owner on 2026-12-30, they can overturn it: depreciation alone is shown as a stand-in with its note.
- **Alphabet's convertible preferred shares of 2026, 18,023 at 30 September 2026, are read** (`ConvertiblePreferredStockNonredeemableOrRedeemableIssuerOptionValue`)
  at their balance-sheet amount, as a stand-in; before, enterprise value was short by them.
- **Tesla's redeemable interests (58 and 63) are read** beside its non-controlling interests (670 and 704), as printed.
- **Amazon bought back no shares in 2023 to 2025** (said in words, p. 73). Our cell for 2025 stays empty with its reason: no general rule
  turns words into a zero.

## Segments

**The SEC's service carries no figure by segment:** 0 of 33,058 figures of Microsoft, 0 of 25,528 of Walmart and 0 of 34,924 of Boeing. This is by
design: its page says a fact must "Apply to the entire filing entity". Three ways are open to the owner:

1. The reason in the cell ("the source has no figures by segment"), which is built. Nothing more to do.
2. The SEC's quarterly data sets of the financial statements, which have had a field "segments" since December 2024. They hold only what stands on the
   main statements, and segment revenue stands in a note, so they would probably not help. Not tried.
3. The filing's own data file. It holds everything the company tagged, segments too, and probably also the three amounts missing above
   (Microsoft's depreciation line, Walmart's lease interest, Boeing's preferred shares). It is a new reader with a new proof. Not tried.

**Recommendation:** 1 for stage 1, and 3 as a task of its own afterwards, because it would close the other gaps too.

2026-12-30, on the owner's order: way 3 was tried, and it works. The proof and the proposal follow; they replace the recommendation above.

### The proof of 2026-12-30: a report's own data file carries the segments

Run 52682456863 of the mode "prove" asked for the newest annual report's own file of the three companies. Each stood under the name we expected, so it cost one
request a company: 10.9 MB (Microsoft), 1.9 MB (Walmart), 3.8 MB (Boeing). What such a file is: [[companies-sources]] §10.

**Each file holds three fiscal years of revenue and of operating income for every segment, and 90 of 90 figures equal the printed ones** (the
segments, the company's total, and the part outside the segments where the file gives it under the same name). In millions of dollars, the newest year first:

| Company, segment | Revenue | Operating income |
|---|---:|---:|
| **Microsoft**, years to 2026-06-30, 2025, 2024 | | |
| Productivity and Business Processes | 139,996 · 120,810 · 106,820 | 83,879 · 69,773 · 59,661 |
| Intelligent Cloud | 137,791 · 106,265 · 87,464 | 56,972 · 44,589 · 37,813 |
| More Personal Computing | 54,052 · 54,649 · 50,838 | 14,386 · 14,166 · 11,959 |
| Not in a segment | 0 · 0 · 0 | 0 · 0 · 0 |
| Company | 331,839 · 281,724 · 245,122 | 155,237 · 128,528 · 109,433 |
| **Walmart**, years to 2026-01-31, 2025, 2024 | | |
| Walmart U.S. | 485,599 · 465,009 · 443,802 | 25,158 · 23,882 · 22,154 |
| Walmart International | 131,988 · 123,363 · 116,049 | 5,103 · 5,501 · 4,909 |
| Sam's Club U.S. | 95,540 · 92,561 · 88,230 | 2,442 · 2,404 · 2,192 |
| Not in a segment | 36 · 52 · 44 | -2,878 · -2,439 · -2,243 |
| Company | 713,163 · 680,985 · 648,125 | 29,825 · 29,348 · 27,012 |
| **Boeing**, years to 2025-12-31, 2024, 2023 | | |
| Commercial Airplanes | 41,494 · 22,861 · 33,901 | -7,079 · -7,969 · -1,635 |
| Defense, Space & Security | 27,234 · 23,918 · 24,933 | -128 · -5,413 · -1,764 |
| Global Services | 20,923 · 19,954 · 19,127 | 13,474 · 3,618 · 3,329 |
| Not in a segment | -188 · -216 · -167 | -1,986 · -943 · -703 |
| Company | 89,463 · 66,517 · 77,794 | 4,281 · -10,707 · -773 |

"Not in a segment" is the company less its segments. The 90 are the segments and the totals of this table (72), Walmart's net sales (12), and the part
outside the segments where the file names it as we ask: Walmart's operating income (3) and Boeing's revenue (3).

**Against which print.** The reports of [[companies-control-numbers]], from the copies read on 2026-12-29: Microsoft's annual report 2026 (Note 18), Walmart's (PDF page 79),
Boeing's annual report for 2024 (its years 2024 and 2023). **Boeing's 2025 was compared with its unaudited results release** (page 10), because its printed
annual report for 2025 was not read.

**What does not fit, and why.** Our first reader said "the sum differs from the total" three times. In no case is a segment's figure wrong:

1. **Walmart, revenue: 36, 52 and 44 short.** It is the other income of the corporate part. The file has it, under another name (`OtherIncome`).
2. **Boeing, revenue: 562, 521 and 487 too much. This was our reader's rule, not Boeing's figures.** The file gives, segment by segment, the sales between
   segments (2025: 162 and 400). In the report they stand inside a segment's revenue ("Intersegment revenues, eliminated on consolidation"), and their removal is already
   in Boeing's line "Unallocated items, eliminations and other". Our reader added them once more. The rule to correct: an elimination counts only when
   it is given for the company, not for a segment. So the guide describes it for the company's total, and without them Boeing's sum is exact in all three years.
3. **Boeing, operating income: 1,986, 943 and 703.** Two printed lines lie between the segments and the company: the unallocated items (-3,031) and a pension
   adjustment (1,045). The file has both, under Boeing's own names and **with the opposite sign**. So code cannot add up such lines safely for any
   company. The sum of the segments does equal the subtotal Boeing gives itself (6,267; -9,764; -70).

**Do the quarterly reports carry it? By the rules yes; in the files not proven.** The accounting board's change of November 2023 (ASU 2023-07,
`https://storage.fasb.org/ASU%202023-07.pdf`, read as text on 2026-12-30) requires "all annual disclosures about a reportable segment's profit or loss and
assets currently required by Topic 280 in interim periods", for "interim periods within fiscal years beginning after December 15, 2024". Boeing's printed report for the first quarter of 2026 has
the same table for both quarters. No quarterly data file was asked for.

**Also seen in these files: the three amounts the collected figures lack** (above, "The result", and the finance lease interest). Microsoft's line of depreciation stands under
its own name (`DepreciationAmortizationAndOther`; 38,534 and 29,433, the printed ones), Walmart's 481 of lease interest under its own name, and Boeing's 5,750 of
preferred shares as `PreferredStockLiquidationPreferenceValue`. A company's own name cannot be known beforehand, so only Boeing's is easy to take.

**Not verified:** the other seven companies' files; older annual reports; quarterly files; whether a company keeps its segments from one report to the next.

### The proposal

**Recommendation: build it, in stage 1, for revenue and operating income only.** The specification asks for them (REQ-2606), the source is the one we use, and the
figures are exact. It needs no new permission and no migration. It is not built.

| Question | Proposal |
|---|---|
| Requests | **Three for each company at the first reading:** the newest annual report (three years), the annual report two years older (the two years before them), the newest quarterly report (for the last twelve months). Afterwards one for each new report, about four a year. A report already read is not asked for again. For Meta the company's record names only two annual reports, so finding the older one costs a request or two more. |
| Size | About 2 to 11 MB a file, read in memory and not kept. |
| Storage | Per company about 20 figures from each annual report (Microsoft: 3 segments, 2 lines, 3 years = 18), and the measures of Business for each segment: revenue, its growth and the operating margin, for five years and the last twelve months. The growth of the oldest year stays empty: its year before is in neither report. For a report already stored, only the new rows are added; the job skips such reports today, so this is a change of code. |
| Migration | **None.** The tables of figures and of measures have had a column `segment` from the start, and it is part of what makes a row unique. One limit: a report's row has room for one fingerprint (a check number of the bytes read), and it holds that of the collected figures. The segment file's own would not be stored; the link to the report is. |
| What the page shows | In Business, under the company: a row for each segment with revenue, growth and margin, and one row "Not in a segment", so that the table always adds up to the company. A company without segments keeps the sentence it has now. |

The rules the code would follow:

- Only the segments and the company's total are taken from the file. "Not in a segment" is **calculated** as the difference, because of points 1 and 3.
- A difference alone would also hide a mistake. So it counts as confirmed only when it is zero, or equals the item the file gives, or the segments equal
  the company's own subtotal; otherwise the row says "not confirmed by the report". By this rule 15 of the 18 pairs above are confirmed. Walmart's revenue (36 of 713,163) is not.
- The older report joins only when the year both reports hold has the same segments with the same revenue and operating income. Otherwise the
  company changed its segments, and the table begins with the newer report.
- A segment's name is made from the file's ("WalmartInternational" → "Walmart International"). Some will need a hand-made name ("SamsClubUS").

**The first step is one more run of the proof**, storing nothing: for all ten companies the three files named above. It answers what is not verified,
before a row is written that cannot be deleted. If a company's file does not fit, that company keeps the sentence it has now.

**How long:** about an hour of the agent's work for the reader, the storage and their tests, and about as long for the page. This is an estimate from the
proof, whose code took a quarter of an hour; the reviews, GitHub's checks and the runs come on top.

## What was corrected in the list of names

Of the 139 names in `ingest/companies/us_gaap.json` (version 5), 116 were seen in the reports of at least one of the three and are marked with the day and the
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
| New line: cash of a business held for sale, read only by the audit check | Boeing's 41, above |
| A second name for the cash of the cash flow statement | Walmart's three quarterly reports of 2021, above |
| New line: weighted average shares, read only to test the cover's count | below |

## One class of shares must not pass for the whole company

A company with several classes of shares gives the count on its cover class by class, and the SEC's service carries no figure by class. What arrives
under the plain name may then be nothing, an old count, or one class. The rule added on 29 December (point C5): the cover's count is taken only when it
lies between three quarters and five quarters of the weighted average shares of the same report. Outside that, or where the report gives no
weighted average, no figure is made, and market value and what is made of it are empty with the reason "a count of the shares of the whole company",
with both numbers. An older count is never shown in the place of a newer one that was refused.

In the 84 reports of the three companies the cover's count lies between 0.98 and 1.16 of the weighted average, so none is refused. The 1.16 is Boeing's
annual report for 2024: it sold 112.5 million new shares late in that year. Market value and the five measures made of it have a new version.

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
- The last twelve months, and the quarterly reports, against print. Only fiscal years were compared: the control numbers hold no quarterly report.
- The 23 unproven names, and any company but these three.
- **Two limits of the test on the real filings** (`tests/test_companies_real.py`). First: Walmart's "cash and short-term investments" is compared with the
  printed cash alone, because Walmart prints no short-term investments; that our figure counts them as none is the rule being tested, so here the rule is
  compared with itself. Second: the test that hides a company's short-term debt or investments and expects the sum to come out short hides only the
  lines on our own list; a line under a name we do not know is not hidden, and the test says nothing about it.
- **Lease-adjusted EBITDA may count the amortisation of operating lease assets twice** (point C4). It adds the operating lease cost to EBITDA. That is
  right when depreciation and amortisation hold no operating leases, as at these three. Some companies file, under the same standard name, a cash-flow
  line that already includes the amortisation of operating lease assets; Amazon is believed to (from memory, not looked up). Then the lease-adjusted
  figures are too high by that amount. The SEC's data cannot show it: the name is the same, the company's own label for the line is not in this
  service, and none of the three files the amortisation of operating lease assets as a figure of its own (Microsoft and Walmart file only that of
  finance leases: 5,403 and 888). So no rule was built, and no cell carries a note for it. To look at when the pilot's companies are loaded: Amazon
  first, then Apple, Alphabet, Meta and Nvidia, each by reading the label of its depreciation line in the cash flow statement. Until then lease-adjusted
  EBITDA, its margin and net debt to it are unverified for every company but these three.
- **The share rule lets a large class through.** A class that holds more than three quarters of all shares passes for the whole company. And a
  company that sells or buys back more than a quarter of its shares between the period and the cover's day is refused though its count is right.
  No company with several classes was loaded; Alphabet and Meta are the first of the pilot.
- **Walmart's cash of the cash flow statement is never checked** against the balance sheet (0 of 63): it files no amount of restricted cash.
- Boeing's lease-adjusted return for 2025 (11.86%) and the returns of the last twelve months against print.
