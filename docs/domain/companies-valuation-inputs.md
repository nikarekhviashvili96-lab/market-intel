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
nothing is added up.

| Company | Years | Newest year | Name, and what the company calls it | Print |
|---|---|---|---|---|
| Microsoft | 8 (2019–2026) | 36,348 | `LongTermInvestments`, "Equity and other investments" | not at hand |
| Boeing | 8 (2018–2025) | 1,048 | `LongTermInvestments`, "Investments" | not at hand |
| Apple | 8 (2019–2026) | 80,213 | `MarketableSecuritiesNoncurrent` | 80,213 and 77,723 the year before: equal |
| Alphabet | 4 (2022–2025) | 68,687 | `OtherLongTermInvestments`, "Non-marketable securities" | not at hand |
| Nvidia | 7 (2020–2026) | 22,251 | `EquitySecuritiesFVNINoncurrent`; `OtherLongTermInvestments` until 2024 | not at hand |
| Walmart, Amazon, Meta, Tesla, Procter & Gamble | 0 | empty | no such name stands in their filings | — |

**Empty is not nothing.** Amazon and Meta do hold such investments, inside "Other assets" or under a name of a note that does not
say where on the balance sheet it stands (`EquitySecuritiesWithoutReadilyDeterminableFairValueAmount`: Meta 20,076, Amazon 16,200
at the end of 2025). They are not read: the amount cannot be proven to be a line outside operations. For these five the bridge
says "long-term investments are not counted".

**Not verified:**
- Whether Boeing's 1,048 lies outside its operations. 997 of it are investments counted by the equity method, and their income
  (25 in 2025) stands inside Boeing's operating income; counting the investment in the bridge as well would count it twice. The
  name alone cannot tell, and no rule was built for it.
- Alphabet also names 266 of long-term marketable securities at the end of 2024 (and up to 1,400 in the years before) beside its
  37,982; they are not added, because nothing proves that they are not inside another line. If they are a line of their own, our
  figure is too low by that much.
- Microsoft's, Alphabet's and Nvidia's amounts against print.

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

The part due within a year is not in the line (Boeing: 139 of pensions inside its accrued liabilities, [[companies-control-numbers]]).
An empty cell says that the filing names no such line; it is never a nought.

## 4. Preferred shares, read from the annual report's own data file

The SEC's collected figures leave out an amount that a report gives by class of share. So `preferred_shares` is also read from
the own data files of the three newest annual reports (the files the segments are read from; the reader of
`ingest/companies/segments.py` now keeps amounts at a day too, apart from the amounts over a period). The rule, in
`ingest/companies/own_file.py`: the line's plain names in the mapping's order (the liquidation preference first); under a name,
the amount of the whole company, or, where the file gives the name only by the members of one single axis, the sum over them; an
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

- the gain stands **inside** where operating income equals revenue less the costs of one way plus the gain, to the dollar, alone
  or with exactly one more line under the company's own name, and does not add up without the gain;
- **nothing** of it stands inside where operating income adds up from revenue and those costs without a line for the gain. The
  figure is a nought and says: "a gain netted inside one of those costs would not be seen";
- otherwise **no figure**: the sum does not tell, and the valuation must say so.

A way is made of single costs only (cost of revenue; selling, general and administrative costs or general and administrative
costs; research and development or not): a total of costs could hold the gain unseen. Two gains are tried each alone and together;
two answers that differ, two own lines that would close the sum, or an own line that closes it without the gain give no figure.

| Company | From the real files | Print |
|---|---|---|
| Boeing | inside: 9,672 (2025), 46 (2024), 2 (2023), 6 (2022). 2025: 89,463 − 85,174 − 6,090 − 3,615 + 9,672 + 25 = 4,281; the 25 is "income from operating investments" under Boeing's own name | "Gain on dispositions, net" 9,672 inside the operating income of 2025: equal |
| Procter & Gamble | nothing inside: 2026 (gain 351), 2025 (−755), 2023, 2022. 2026: 87,032 − 43,362 − 23,922 = 19,748. **2024: no figure** — the sum does not close | operating income 19,748 printed; where the 351 is printed: not at hand |
| Walmart | nothing inside in the year to January 2022 (loss of 433 on the sale of businesses) | not at hand |
| the other seven | no gain is named in the years of their files | — |

**Not verified:** that Procter & Gamble's and Walmart's gains are printed outside operating income (the sum says only that no
line of operating income is the gain); why Procter & Gamble's sum of 2024 does not close (its report of that year would say:
probably a written-down intangible asset inside operating income); years older than the three newest reports' files, for which
nothing is read.

## 6. What the live tables need

Nothing beyond what the nightly job writes itself. The job stores every line under the new version of the lines before any figure
(`companies.lines`: unit, period and one-off are the same kinds as before), and the figures of a line are tied to that row. After
the merge the first run reads every stored report again under mapping 12, which adds the new lines' figures to the reports
already stored, and reads the data files again in the same run. No migration, no permission.

## 7. For the reader of the printed reports

Not at hand, each for the newest fiscal year and the one before:

1. Diluted and basic weighted average shares of Apple, Alphabet, Amazon, Meta, Nvidia, Tesla and Procter & Gamble; the basic count of Microsoft, Walmart and Boeing.
2. Microsoft, "Equity and other investments" (ours 36,348); Alphabet, "Non-marketable securities" (68,687), and whether it prints long-term marketable securities as a line of their own; Nvidia's long-term equity investments (22,251); Boeing, "Investments" (1,048), and what they are.
3. Amazon and Meta: on which line of the balance sheet their long-term investments stand, and the amount.
4. Procter & Gamble: its pension and other retiree lines of the balance sheet (ours 2,204 + 736), and its preferred shares at June 2024 and 2023 (798, 819).
5. Apple, Alphabet, Amazon, Meta, Nvidia, Tesla: whether the balance sheet prints any pension or retirement obligation.
6. Procter & Gamble 2026 and 2025, Walmart in the year to January 2022: on which line of the income statement the gain or loss on disposals is printed, above or below operating income; Procter & Gamble 2024: which lines stand between gross profit and operating income.
7. Boeing 2024, 2023 and 2022: that "Gain on dispositions, net" (46, 2, 6) stands inside the operating income.
