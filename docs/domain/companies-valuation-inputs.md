---
id: companies-valuation-inputs
type: domain
title: Companies — the new lines the valuation needs, proven on the SEC's stored answers of the ten companies, 2026-12-30
status: living
updated: 2026-12-30
related:
  - "[[PLAN-0018-companies-stage-2-valuation]]"
  - "[[SPEC-0027-companies-stage-2-valuation]]"
  - "[[companies-first-comparison]]"
  - "[[companies-control-numbers]]"
  - "[[companies-sources]]"
  - "[[companies-valuation-control]]"
---

# The new lines of the valuation, and how each was proven

PLAN-0018, task T2, first part. The source is the SEC's answers for the ten named companies as they were stored on 2026-12-30
(the collected figures, the record, and the own data files of the three newest annual reports of each). Nothing was asked of the
SEC for this work. Amounts are in millions of dollars; share counts in millions of shares. The lines are version 6 of
`ingest/companies/lines.json`, their names in the SEC's data version 12 of `ingest/companies/us_gaap.json`. The tests are in
`tests/test_valuation_inputs.py`; they run on a cut of the real answers (`tests/fixtures/companies_valuation_inputs.json`: the
newest annual report of each company, the names of the new lines only) and, for what is read from a report's own data file, on
made-up files that carry the real amounts.

**Read by hand, not by a test in the repository:** the tables below for all years, and everything said of the real data files.
The whole answers and the files are not in the repository; the commands that printed these tables ran in the building session
(`table.py`, `try_files.py` in its scratchpad) and their output is copied here.

## 1. Basic and diluted weighted average shares: two new lines

`weighted_shares_basic` and `weighted_shares_diluted`. Stage 1's line `weighted_shares` (the basic count first, then the one
name for both, then the diluted one) stays exactly as it was: the cover's count of shares is still held against it. No measure
names a new line.

- Basic: `WeightedAverageNumberOfSharesOutstandingBasic`, else `WeightedAverageNumberOfShareOutstandingBasicAndDiluted`.
- Diluted: `WeightedAverageNumberOfDilutedSharesOutstanding`, else `WeightedAverageNumberOfShareOutstandingBasicAndDiluted`.
- The basic count alone is never a diluted count, and the other way round: then the line is empty.

| Company | Fiscal years with both lines | Newest year: basic / diluted | Printed diluted count |
|---|---|---|---|
| Microsoft | 9 (2018–2026) | 7,429 / 7,453 | 7,453 and 7,465 the year before: equal |
| Walmart | 9 (2018–2026) | 7,983 / 8,022 | 8,022 and 8,081: equal |
| Boeing | 9 (2017–2025) | 759.8 / 762.3 | 762.3 and 646.9: equal |
| Apple | 9 (2018–2026) | 14,661.9 / 14,720.3 | not at hand |
| Alphabet | 4 (2022–2025) | 12,116 / 12,230 | not at hand |
| Amazon | 9 (2017–2025) | 10,656 / 10,827 | not at hand |
| Meta | 9 (2017–2025) | 2,521 / 2,574 | not at hand |
| Nvidia | 9 (2018–2026) | 24,359 / 24,514 | not at hand |
| Tesla | 9 (2017–2025) | 3,225 / 3,528 | not at hand |
| Procter & Gamble | 9 (2018–2026) | 2,333.7 / 2,422.5 | not at hand |

Alphabet has four years because its older reports file the counts by class of share, which the collected figures do not carry.
After a share split a later report gives the older years again in the new count (Walmart, Amazon, Nvidia, Tesla): the newest
filing wins, as for every figure. The job keeps reports of seven years, so it stores fewer years than the table counts.

## 2. Long-term investments

`long_term_investments`: the one line of the balance sheet whose name says that the investments are held for longer than a year.
The first name that stands in a filing is taken, in this order: `LongTermInvestments`, `OtherLongTermInvestments`,
`MarketableSecuritiesNoncurrent`, `EquitySecuritiesFVNINoncurrent`. A name that does not say "long-term" is never read, and
nothing is added up. A figure taken from one of the last three names is marked as a stand-in and says: "long-term investments
are taken from a name of one kind of them; investments of another kind, and those the company holds inside another line of its
balance sheet, are not in it" (Apple, Alphabet, Nvidia).

| Company | Years | Newest year | Name, and what the company calls it | Print |
|---|---|---|---|---|
| Microsoft | 8 (2019–2026) | 36,348 | `LongTermInvestments`, "Equity and other investments" | not at hand |
| Boeing | 8 (2018–2025) | 1,048 | `LongTermInvestments`, "Investments" | not at hand |
| Apple | 8 (2019–2026) | 80,213 | `MarketableSecuritiesNoncurrent` | 80,213 and 77,723 the year before: equal |
| Alphabet | 4 (2022–2025) | 68,687 | `OtherLongTermInvestments`, "Non-marketable securities" | not at hand |
| Nvidia | 7 (2020–2026) | 22,251 | `EquitySecuritiesFVNINoncurrent`; `OtherLongTermInvestments` until 2024 | not at hand |
| Walmart, Amazon, Meta, Tesla, Procter & Gamble | 0 | empty | no such name stands in their filings | — |

**Empty is not nothing.** Print (the reading of 2026-12-30) shows investments that our line does not hold:

- Meta prints a balance-sheet line of its own, "Non-marketable equity investments", 27,524 at the end of 2025 and 6,070 the year
  before. No standard name gives it (the file has it under Meta's own name). Its two parts do have standard names and are
  stored on the two lines below: 20,076 + 7,448 = 27,524 and 6,018 + 52 = 6,070. `long_term_investments` stays empty for Meta.
- Amazon holds about 65.4 billion inside its other assets; standard names give 16,200 (shares without a market price) and 659
  (equity method) of it, the rest (notes and warrants) has no amount under a standard name.
- Nvidia holds 4,840 and Walmart 5,675 inside other assets beside what we read; no standard name gives either amount.

For Walmart, Amazon, Meta, Tesla and Procter & Gamble the bridge says "long-term investments are not counted", and for Amazon
and Meta it can name the amounts of the two lines below.

### Two amounts stored beside the line, so that one asset stands in one place (review of 2026-12-30)

| Line | Name | Newest year end / the one before |
|---|---|---|
| `equity_method_investments` | `EquityMethodInvestments` | Boeing 997 / 948; Microsoft 12,000 / 6,000; Meta 7,448 / 52; Amazon 659 / 1,200; Alphabet 2,000 at the end of 2024, nothing filed for 2025 (print: "about 2.5 billion" in words) |
| `unlisted_equity_investments` | `EquitySecuritiesWithoutReadilyDeterminableFairValueAmount` | Microsoft 12,400 / 2,900; Alphabet 64,094 / 35,218; Amazon 16,200 / 989; Meta 20,076 / 6,018; Nvidia 22,251 / 3,387 |
| `equity_method_income` | `IncomeLossFromEquityMethodInvestments` | Boeing 33 / 104; Amazon −554 / −101; the others file no amount |

Both amounts at a day are amounts of a note: the name does not say on which line of the balance sheet they stand. They are
**never added to `long_term_investments`**: at Microsoft, Alphabet, Nvidia and Boeing they are a part of that line (Boeing 997
of 1,048; Microsoft 12,000 of 36,348; Nvidia's 22,251 is the whole line).

`equity_method_income_inside` says how much of that income stands inside operating income, by the rule of section 5. At the ten
the rule gives **no figure**: Boeing's 33 stands inside its own line "Income from operating investments, net" (25 in 2025, 71 in
2024; the 25 is the whole line, the share of equity-method income is 33) together with other income, so the sum cannot tell
it; Amazon's way of costs is not one of ours; the others file no amount. Print says: inside at Boeing; outside at Microsoft,
Alphabet, Nvidia, Amazon, Meta and Walmart.

**The rule for the bridge** (built in `ingest/valuation_inputs/rules.py`; changed after the second review of 2026-12-30, the
coordinating session's reading of "one asset in one place", **for the owner to know**): the whole line is added only where the
income is proven outside operating income (`equity_method_income_inside` is a nought); where it is inside **or cannot be told**,
step 3 adds long-term investments less the equity-method amount, and a warning names the amount left out and why (Boeing 51 of
1,048). `unlisted_equity_investments` is a
part of the line at Nvidia, Alphabet and Microsoft and is never added to it; it counts only where the line is empty (Meta 20,076,
Amazon 16,200), and the equity-method amount beside it follows the same rule (Amazon's 659 is left out; Meta's 7,448 is added).
Whatever the bridge adds leaves invested capital and whatever it leaves out stays in it, in every year used for sales to capital.

**When the income counts as outside (mapping 14, 2026-12-30).** The sum shows that no line of operating income is theirs; an amount netted
inside a cost would not be seen, and the valuation says so as a warning. A company that names equity-method investments at a year's end
(`EquityMethodInvestments`, without members, in the same data file) and names no income from them over that year has put that
income into a line we do not know. Where its operating income adds up from revenue and single named costs with nothing left,
no such line stands inside it: `equity_method_income_inside` is a nought, with the same warning as for the gains (an amount
netted inside one of those costs would not be seen). For this, one more way of single costs is read: cost of revenue, research
and development, selling and marketing, general and administrative (`SellingAndMarketingExpense`), the layout of Microsoft,
Alphabet and Meta. Read from the thirty real data files of the ten (three annual reports each):

| Company | Years told "nothing inside" | Print |
|---|---|---|
| Microsoft | fiscal 2024, 2025, 2026 (it holds 6,000, 6,000 and 12,000) | outside, "Other income (expense), net" (Notes 1 and 3) |
| Alphabet | 2022, 2023, 2024 (1,500, 1,700, 2,000); 2025 names no amount, so nothing is told and nothing is taken off | outside, other income (expense), net (p. 37) |
| Meta | 2022 to 2025 (17, 58, 52, 7,448) | outside, interest and other income, net (p. 78, 108) |
| Boeing | not told: it names the income (33), and its sum closes only with a line under its own name (25) | inside, "Income from operating investments, net" |
| Amazon | not told: its sum does not close with any way | outside, on its own line after tax |
| the other five | they name no equity-method investments | — |

So Microsoft's whole 36,348 is added and its five yearly values of sales to capital come back (2022 2.02, 2023 1.58, 2024 1.21,
2025 0.97, 2026 0.87; Base 1.21), and Meta's 27,524 is added (20,076 + 7,448). No other figure of the ten moves. The chance
test of the review (every other standard amount of a file passed off as the amount, 2,930 names over the thirty files, both
rules): the new path gives a nought only, so it cannot make a false amount inside; the one chance closing it prints, at Boeing
in 2022 for minus 10, comes from the older path of a line under the company's own name, which this change does not touch.

**Amazon, for the owner to know.** Its operating income adds up as cost of sales + fulfillment + technology and infrastructure
+ sales and marketing + general and administrative + "other operating expense (income), net", in all five years. That is not
taken as a way: the layout is one company's, and its last line is a net line of several things, in which an investment's income
could stand unseen. Its 659 stays in the capital of the operations, with the warning. A way that is general and not taken
either, because nothing needs it: cost of revenue + research and development + selling, general and administrative closes for
Apple (every year), Nvidia (all but the year to January 2023) and Tesla (2023 only); none of them names equity-method
investments or a gain on disposals.

**Not verified:**
- Alphabet also names 266 of long-term marketable securities at the end of 2024 (and up to 1,400 in the years before) beside its
  37,982; they are not added, because nothing proves that they are not inside another line. If they are a line of their own, our
  figure is too low by that much.
- Amazon's about 65.4 billion and Nvidia's and Walmart's amounts inside other assets are from the print notes of the
  coordinating session, not from a figure we store.

## 3. Pension and other retirement deficits

`pension_deficit`: the lines of the balance sheet due later than in a year. One name for both
(`PensionAndOtherPostretirementDefinedBenefitPlansLiabilitiesNoncurrent`, seen at none of the ten) is taken first; else the
pension line plus the retirees' line (`DefinedBenefitPensionPlanLiabilitiesNoncurrent` +
`OtherPostretirementDefinedBenefitPlanLiabilitiesNoncurrent`); else the one of the two that stands.

| Company | Years | Newest year | Print |
|---|---|---|---|
| Boeing | 8 (2018–2025) | 6,378 = 4,287 + 2,091 | 4,287 and 2,091 (2025), 5,997 and 2,176 (2024): equal |
| Procter & Gamble | 8 (2019–2026) | 2,940 = 2,204 + 736 | not at hand |
| the other eight | 0 | empty | Microsoft and Walmart print no pension obligation ([[companies-control-numbers]]); the other six: not at hand |

Where only one of the two lines stands, the figure is a stand-in and says what it leaves out ("only the pension line is named
in this filing; what it owes for retirees' health care and other benefits, if anything, is not in it", and the other way
round). An empty cell says that the filing names no such line; it is never a nought.

### The plans that are overfunded, and the part due within a year (review of 2026-12-30)

The approved rule takes a deficit off; it says nothing of a plan that holds more than it owes. Procter & Gamble's plans are
together a net **asset** of 3,136 at June 2026, while `pension_deficit` shows 2,940. So two more lines are stored, read from the
annual report's own data file (section 4's rule, added over the kinds of plan of `RetirementPlanTypeAxis` only). The owner
decided on 2026-12-30: a surplus is never added to the value, it is shown as a warning with its amount, the same for every
company. The part due within a year is a liability on the balance sheet like the rest (SPEC-0027 §4f step 6: "the amount on the
balance sheet"), so step 6 takes off both and names both amounts (Boeing 6,378 + 442 = 6,820; Procter & Gamble 2,940 + 130 =
3,070; third review of 2026-12-30):

| Line | Name | From the real files | Print |
|---|---|---|---|
| `pension_surplus` | `DefinedBenefitPlanAssetsForPlanBenefitsNoncurrent` | Procter & Gamble 6,205 = 1,992 + 4,213 (June 2026), 6,744 (2025); Boeing 221 = 145 + 76 (2025), 1,310 (2024) | equal: 1,992 + 4,213, 1,621 + 5,123; 145 + 76, 1,289 + 21 |
| `pension_deficit_current` | `PensionAndOtherPostretirementDefinedBenefitPlansCurrentLiabilities` | Procter & Gamble 130 = 85 + 45, 119 (2025); Boeing 442 = 136 + 306, 452 (2024) | 85 and 136 (the pension parts) equal; 130 equal; Boeing's 306 for retirees not at hand |

Procter & Gamble: 6,205 − 130 − 2,940 = 3,135 against the printed net asset of 3,136 (rounding in the report).
**Only two members are added** (second review of 2026-12-30): `PensionPlansDefinedBenefitMember` and
`OtherPostretirementBenefitPlansDefinedBenefitMember`, named in the mapping; any other member under that axis is passed over,
because it may be a subtotal and would be counted twice. With the real files of Boeing and Procter & Gamble the amounts above are
the same before and after (run of 2026-12-30). **Not verified:** a company that files its plans under other members only: it
then gets no figure, which is an empty cell, not a nought.

## 4. Preferred shares, read from the annual report's own data file

The SEC's collected figures leave out an amount that a report gives by class of share. So `preferred_shares` is also read from
the own data files of the three newest annual reports (the files the segments are read from; the reader of
`ingest/companies/segments.py` now keeps amounts at a day too, apart from the amounts over a period). The rule, in
`ingest/companies/own_file.py`: the line's plain names in the mapping's order (the liquidation preference first); under a name,
the amount of the whole company, or, where the file gives the name only by the classes of share
(`us-gaap:StatementClassOfStockAxis`, and no other axis), the sum over them; the sum is made only where the name stands for the
same classes as the carrying amount (`PreferredStockValue`) does at that day, so that no class is missing from it; an
amount cut in any other way is passed over; only at a day the report's collected figures stand at. Every such figure says "read
from the annual report's own data file". Where the collected figures of the same report give an amount for the line and the day,
that row stays and the file's is not stored.

| Company | From the real files | Print |
|---|---|---|
| Boeing | 5,750 at the end of 2025 and of 2024, `PreferredStockLiquidationPreferenceValue`, by class | 5,750 and 5,750: equal |
| Procter & Gamble | 756 (June 2026), 777, 798, 819, `PreferredStockValue`, Class A plus Class B (nothing), marked as the balance-sheet amount without a liquidation preference | 756 and 777: equal; the two older years not at hand |
| Alphabet | 18,023 at 30 September 2026 comes from the collected figures of its quarterly report, as in stage 1 (`tests/test_companies_seven.py`); at the ends of 2022 to 2025 a nought is filed | 18,023: equal |
| Amazon, Nvidia, Tesla | nothing, as the filings say (a nought is filed) | "none" printed |
| Microsoft, Walmart, Apple, Meta | empty: no such name in the filings | none printed |

Boeing's file of 2025 gives the liquidation preference for the end of 2025 only and the carrying amount of 6 for the end of 2024;
the report of 2024 gives 5,750 for that day, and a figure that is the amount itself wins over a stand-in, so 2024 shows 5,750.

**What this changes in stage 1's results** once the job has read the files: Boeing's enterprise value, and its two ratios to
EBITDA and to revenue, for 2024 and 2025 were empty ("not reported by the company": the filing showed preferred shares without
their amount) and now have a value that holds the 5,750. Nothing else of stage 1 moves: with the ten companies' answers and
files, every other of the 3,840 results, all 5,205 checks and all 29,235 figures of stage 1's lines are the same before and
after (compared in the building session, with one invented close for all ten so that the measures that need a price are
calculated). Boeing's last twelve months stay empty: the newest quarterly report's file is not read.

## 5. A gain on disposals inside operating income

`disposal_gains_inside` (SPEC-0027 §4b): how much of stage 1's gain on disposals of assets and on the sale of a business stands
inside the operating income the company reports. It is read from the report's own sum, in the annual report's data file, for each
fiscal year of the file in which a gain or loss stands:

- the gain stands **inside** where operating income equals revenue less the costs of one way plus the gain, to the dollar;
- it also stands inside where the sum closes with the gain and **one more line under the company's own name**, but only if the
  SAME name closes, with its sign, every year of the file that names a gain and does not add up otherwise, and there are at
  least two such years. One year alone proves nothing: among some twenty amounts under own names one closes a small sum by
  chance (review of 2026-12-30);
- **nothing** of it stands inside where operating income adds up from revenue and those costs without a line for the gain. The
  figure is a nought and its note says: "an amount netted inside one of those costs would not be seen". **This note is a
  warning the valuation must show** beside the figure;
- otherwise **no figure**: the sum does not tell, and the valuation must say so.

A way is made of single costs only (cost of revenue; selling, general and administrative costs, or general and administrative
costs with or without research and development): a total of costs could hold the gain unseen. No way takes research and
development off beside selling, general and administrative costs, which hold it at Procter & Gamble. Two costs that are a line
of operating income in one year and none in another may be in the sum or not: a written-down intangible asset with no fixed
life (`ImpairmentOfIntangibleAssetsIndefinitelivedExcludingGoodwill`, the standard name of Procter & Gamble's 1,341 of 2024) and
written-down goodwill. Two gains are tried each alone and together; two answers that differ give no figure.

| Company | From the real files | Print |
|---|---|---|
| Boeing | inside: 9,672 (2025), 46 (2024), 2 (2023), 6 (2022), 277 (2021), each in a file whose years all close with the same own line. 2025: 89,463 − 85,174 − 6,090 − 3,615 + 9,672 + 25 = 4,281; 2024: 66,517 − 68,508 − 5,021 − 3,812 + 46 + 71 = −10,707; the 25 and the 71 are "Income from operating investments, net" under Boeing's own name | "Gain on dispositions, net" 9,672 inside the operating income of 2025: equal |
| Procter & Gamble | nothing inside: 2026 (gain 351), 2025 (−755), 2024, 2023, 2022. 2026: 87,032 − 43,362 − 23,922 = 19,748; 2024: 84,039 − 40,848 − 23,305 − 1,341 = 18,545 | operating income 19,748 and 18,545 and the 1,341 printed: equal; where the 351 is printed: not at hand |
| Walmart | nothing inside in the year to January 2022 (loss of 433 on the sale of businesses) | not at hand |
| the other seven | no gain is named in the years of their files | — |

**Not verified:** that Procter & Gamble's and Walmart's gains are printed outside operating income (the sum says only that no
line of operating income is the gain); years older than the three newest reports' files, for which nothing is read.

## 6. What the live tables need

Nothing beyond what the nightly job writes itself. The job stores every line under the new version of the lines before any figure
(`companies.lines`: unit, period and one-off are the same kinds as before), and the figures of a line are tied to that row. After
the merge the first run reads every stored report again under mapping 14 (lines version 7), which adds the new lines' figures to the reports
already stored, and reads the data files again in the same run. No migration, no permission.

## 8. The held sources of the cost of capital: one versioned file (second part of T2)

`ingest/valuation_inputs/settings.json`, version 2, holds what SPEC-0027 §4c takes from outside and nothing else. The terms and
the first reading are in [[companies-sources]] §7 to §9; this section says what was read again on **2026-12-30** for the file,
each page once, by a plain request with a generic client name, saved outside the repository, its rows read by a script, and what
the file holds of it. All four pages of the university answered; none refused automated reading. The tests are in
`tests/test_valuation_rules.py` (every source of the file is named in `docs/domain/`; the rows below are the file's).

| What | Address | Date of the data | Read |
|---|---|---|---|
| Equity risk premium: 4.62% on 1 December 2026 ("Trailing 12 month, with adjusted payout"), solved against a Treasury rate of 4.96%; the basis held is the Treasury rate as it stands (the other, 4.84% over 4.74%, is written beside it and not used); both add up to 9.58% | `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/home.htm` | 1 December 2026 | 2026-12-30 |
| Beta without debt, column "Unlevered beta corrected for cash", table "Betas by Sector (US)" | `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/Betas.html` | "Data used is as of January 2026" | 2026-12-30 |
| Operating margin before tax, column "Pre-tax Unadjusted Operating Margin" (the sixth column; beside it stand a margin before share-based pay, margins after tax and adjusted ones, none of which is used), table "Margins by Sector (US)" | `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/margin.html` | "Data used is as of January 2026" | 2026-12-30 |
| Default spreads by interest cover, part "For large non-financial service firms", the fifteen rows of [[companies-sources]] §9; read again, every row equal | `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/ratings.html` | "Data used is as of January 2026" | 2026-12-30 |
| US statutory tax rate, 21% | `https://www.govinfo.gov/content/pkg/USCODE-2024-title26/html/USCODE-2024-title26-subtitleA-chap1-subchapA-partII-sec11.htm` | 2024 Edition | 2026-12-29 ([[companies-sources]] §7; not read again) |
| Risk-free rate: not in the file; the stored series `DGS10`, credited "Source: U.S. Treasury via Federal Reserve H.15" | [[fred-replacement]] §7 | the stored day | — |

The rows of the two tables that the file holds, as printed (the eight groups of the ten companies):

| Industry group | Number of firms | Unlevered beta corrected for cash | Pre-tax Unadjusted Operating Margin |
|---|---|---|---|
| Aerospace/Defense | 79 | 0.87 | 8.65% |
| Auto & Truck | 33 | 1.31 | 2.32% |
| Computers/Peripherals | 36 | 1.32 | 22.48% |
| Household Products | 110 | 0.74 | 18.62% |
| Retail (General) | 23 | 0.78 | 6.80% |
| Semiconductor | 66 | 1.50 | 35.33% |
| Software (Entertainment) | 77 | 1.02 | 33.85% |
| Software (System & Application) | 309 | 1.25 | 32.98% |

**The industry group of each of the ten was confirmed by the owner on 2026-12-30** ([[companies-sources]] §9, with his words):
the file, version 2, holds each with `"confirmed": true`, the day and `"by": "owner"`; Amazon is Software (System &
Application), with Retail (General) named beside it for comparison only, in one sentence the page shows and no calculation
reads. The code still refuses a group that is not confirmed: no Base beta, no margin stand-in, and the missing input is named
(tested on an invented company). A table for our own eyes may be made with a proposed group; every result then carries the line
"PRELIMINARY".

**The rule on the spread table's edges** (changed after the third review of 2026-12-30). The page's heading says "greater
than" and "≤ to", and it prints each row from its lower bound to just under the next one (`6.5` to `8.499999`, `8.5` to
`100000`; [[companies-sources]] §9). The two do not agree for a cover exactly at a bound; the printed upper bounds are the
table's own numbers, so the bound belongs to the row that starts there: a cover of exactly 8.5 is Aaa/AAA and one of 8.499999
is Aa2/AA, and so at each of the fourteen bounds (one test each). Operating income at or below zero never reaches the table (SPEC-0027
§4c: the higher of the effective rate and the risk-free rate plus the spread of Baa2/BBB, 1.11%).

**Not verified:** the same points as [[companies-sources]] §9 (where "large" ends, how the beta was corrected for cash, his raw
data); that the margin column holds operating income as our lines do; no figure was compared with a second source.

## 9. What the rules give for the ten (second part of T2, 2026-12-30)

Read by hand from one run of the rules over the saved answers and data files of the ten (the table is not in the repository; the
tests on the repository's cuts are in `tests/test_valuation_stored.py`). **No stored close and no stored 10-year yield were at
hand** (no database in this work), so the market value of the shares, the debt weight and the cost of capital were not made, and
the run names them as missing.

- **The tax rate of year 1** is stage 1's `tax_rate_used`, with no new rule (SPEC-0027 §4b). In the year of their gains outside
  the business, fiscal 2025, it gives **Alphabet 16.78% and Amazon 19.61%: the year's own rate** (income tax ÷ income before tax).
  Stage 1's rule takes the statutory 21% only when a *named one-off line* moves the rate by more than five points; the unrealised
  gains on shares of private companies are no such line, so the rule does not see them. The gains are inside income before tax
  and their tax inside income tax, so the rate is the rate on all profit; whether that is the right rate for operating profit
  alone is the owner's to judge. The statutory rate is taken for Boeing 2025 (the gain on disposals), Meta 2025 and Tesla 2025
  (a changed valuation allowance), each with stage 1's reason.
- **Boeing 2025**: operating income 4,281 as reported, −5,391 without the gain of 9,672; margin of year 0 −6.0%; the kind is
  "losses or a turn-round" (below zero in five of the last five years without the gains inside: −3,147, −3,525, −775, −10,753,
  −5,391). Its own Base margin would be −5.3%, so the group's 8.65% stands in, marked. Its own Bear and Bull would be −6.0%
  and −5.1%, a Bull below the Base. The specification is silent, so **decided for the owner until they say otherwise**
  (coordinating session, 2026-12-30): where a company's own margins give no usable target, that holds for all three; Bear and
  Bull get no margin suggestion and show no value until the owner sets one, with the warning "This company's own margins are
  from loss years and give no Bear or Bull; set the margin to see them." No sentence of a last year far outside (§4l) is made
  for such a margin.
- **Sales to capital cannot be made for three of the ten**: Apple (the middle value is 39.13, above 10), Meta and
  Procter & Gamble (stage 1 gives no net operating assets at the end of fiscal 2022 and of fiscal 2024). The page then asks the
  owner to set the slider. **The cause, found on 2026-12-30 and not repaired:** net operating assets are total assets − cash and
  investments − (total liabilities − borrowings), and one piece of one line is not named in those filings. Meta, end of 2020,
  2021 and 2022: `borrowings` is empty, because every way needs an amount of short-term debt (or of long-term debt due within a
  year) and Meta names none; its first bonds are there (`LongTermDebtNoncurrent` 9,923 and finance leases 687 at the end of
  2022). Procter & Gamble, end of fiscal 2021 and 2024: `cash_and_investments` is empty, because the piece "short-term
  investments" is not named in those two years (its borrowings, 32,460, and both totals are stored). The cure would be to count
  a piece that a filing does not name as none; that is a general rule of the mapping which moves figures of other companies and
  years (a piece counted as none makes a stand-in today), so it was not made here. It is a mapping decision of stage 1.
- **Procter & Gamble's convertible preferred shares are counted twice, by about 0.2%: a stated limit.** The diluted weighted
  average already counts them as converted, and the factor diluted ÷ basic carries that into the share count, while the bridge
  takes their 756 off as well. Nothing is changed: the specification's step 7 and step 10 are both followed as written.
- **A company without borrowings** gets a debt weight of nought and a debt of nought, whether or not a price is stored, and no
  spread: the engine then takes the cost of equity as the cost of capital. Run through the engine's files with an invented
  company on 2026-12-30: valued in all three cases, the rows of the spread and the cost of debt shown as missing, no refusal.
- **The request document** carries, beside the figures and the values, `history`: the median return on invested capital and its
  number of years, for §4j's warning of a return in year 10 above twice the median (the engine's side makes the sentence), and
  one sentence when the median is of fewer than five years. The engine's `Request` has no place for it yet.
- **Nvidia**: the five growth rates are 61.4%, 0.2%, 125.9%, 114.2%, 65.5%; Bear, Base and Bull all stand at the limit of 25.0%,
  and the last year is far above it (SPEC-0027 §4l). Its margin is not far outside.
- **The cover's count of shares** is not stored for Alphabet and Meta; the diluted weighted average stands in, with its warning.
- **Apple** stores no interest expense, so its cost of debt is the risk-free rate plus the spread of Baa2/BBB, with a warning.

## 7. For the reader of the printed reports

Not at hand, each for the newest fiscal year and the one before:

1. Diluted and basic weighted average shares of Apple, Alphabet, Amazon, Meta, Nvidia, Tesla and Procter & Gamble; the basic count of Microsoft, Walmart and Boeing.
2. Microsoft, "Equity and other investments" (ours 36,348); Alphabet, "Non-marketable securities" (68,687), and whether it prints long-term marketable securities as a line of their own; Nvidia's long-term equity investments (22,251); Boeing, "Investments" (1,048), and what they are.
3. Amazon and Meta: on which line of the balance sheet their long-term investments stand, and the amount.
4. Procter & Gamble: its pension and other retiree lines of the balance sheet (ours 2,204 + 736), and its preferred shares at June 2024 and 2023 (798, 819).
5. Apple, Alphabet, Amazon, Meta, Nvidia, Tesla: whether the balance sheet prints any pension or retirement obligation.
6. Procter & Gamble 2026 and 2025, Walmart in the year to January 2022: on which line of the income statement the gain or loss on disposals is printed, above or below operating income; Procter & Gamble 2024: which lines stand between gross profit and operating income.
7. Boeing 2024, 2023 and 2022: that "Gain on dispositions, net" (46, 2, 6) stands inside the operating income.
