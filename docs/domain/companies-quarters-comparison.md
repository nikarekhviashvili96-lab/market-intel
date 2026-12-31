---
id: companies-quarters-comparison
type: domain
title: Companies — how the quarters are laid beside the printed reports of three companies before they go live (done 2026-12-31: 208 of 208 printed figures agree)
status: living
updated: 2026-12-31
related:
  - "[[PLAN-0017-companies-stage-1]]"
  - "[[companies-first-comparison]]"
  - "[[companies-control-numbers]]"
  - "[[companies-sources]]"
---

# The quarters against the printed reports

## The result, 2026-12-31: 208 printed figures, 208 agree

Our side: run 52877886940 of the workflow `companies` in the mode `prove`, and `ingest.companies.quarters_table` on its answers. The
printed side was typed by somebody else, who had not seen ours, from the companies' own results releases (Microsoft's and Boeing's
investor pages, Walmart's releases as PDF, and for Walmart's three-month depreciation and capital expenditure its quarterly reports
on its own site). Eight quarters each: Microsoft December 2024 to September 2026, Walmart January 2025 to October 2026, Boeing
December 2024 to September 2026.

| Company | Lines laid side by side | Agree | Differ | Printed nowhere for the three months | Our quarters add up to the printed year to date |
|---|---|---|---|---|---|
| Microsoft | revenue, cost of revenue, operating income, net income, operating cash flow, capital expenditure, cash and short-term investments, total assets, equity | 72 | 0 | 0 | not needed: three months are printed |
| Walmart | the same, and depreciation | 70 | 0 | 10 | 21 of 21 |
| Boeing | the same without cash, and depreciation | 66 | 0 | 6 | 7 of 7 |

- **The calculated ones are among them:** both fourth quarters of Microsoft and Walmart, Boeing's of 2024 and 2025, and the cash flow
  quarters: Microsoft and Boeing print those three months, and ours, made by subtraction, are the printed ones.
- **Microsoft's depreciation is not in the count.** It prints one line "Depreciation, amortization, and other" (9,198 for December
  2025), in two versions for the year before; ours is depreciation and amortisation of its notes (9,100), as for the years
  ([[companies-first-comparison]]). Its notes round to tenths of a billion, and our check of the sums took that for an error;
  the unit of rounding is now read from the amounts themselves.
- **No quarter of these three, nor of Apple's, was left empty for a restatement.** So the case "restated, therefore empty" is proven on
  invented reports only.
- Not laid side by side: cost of revenue under Boeing's own two lines (their sum was), borrowings, share counts, growth and the ratios
  (made of the amounts above). The printed figures were read once; 62 of 63 sums of typed figures match printed totals, the other is
  Microsoft's own rounding.

# How it was prepared

The owner's order of 2026-12-31 (D-761 point 2): "Compare three companies' quarters with their printed reports before it goes
live." This is how, in the way the years were done ([[companies-first-comparison]]); written before it was done.

## What our side is

`python -m ingest.companies.quarters_table <saved company facts .json> <the SEC's number>` prints one company's last eight
quarters as our code reads them: twelve lines and five measures, "(c)" beside every amount that no report gives and that was
made from year-to-date figures, and the reason in every cell without an amount. It asks nobody anything. It needs the SEC's
whole answer for the company; the cuts in `tests/fixtures/` hold only the newest reports and give two to four quarters.

## What must be run, and by whom

1. On GitHub, the workflow `companies` in the mode `prove` (it stores nothing on the site): it saves the SEC's answers for
   the first ten companies as the file to download `companies-proof`. Not started by the builder of this code.
2. On a machine, not in a public log: the command above for Microsoft (789019), Walmart (104169) and Boeing (12927).
3. Somebody else types the printed numbers from the documents below, before looking at our table, into a table of the form
   of [[companies-control-numbers]]; then the two are laid side by side, cell by cell, and every difference gets its cause.
4. The database tests of the new table (`tests/db/test_companies_access.py`, `tests/db/test_companies_job.py`) run on GitHub
   only; they were changed with this work and have not run yet.

## Which quarters, and from which official documents

| Company | Why this one | Quarters | Printed in |
|---|---|---|---|
| Microsoft | fiscal year ends 30 June, not in December | the last eight; among them the fourth quarter (April to June), which is calculated | each quarterly report (Form 10-Q): the columns "three months ended"; the fourth quarter: the company's own results release for that quarter (filed with the SEC as an exhibit of a Form 8-K), which prints the three months |
| Walmart | fiscal year ends 31 January; quarters end in April, July, October | the last eight; the fourth (November to January), calculated; the cash flow of a second and a third quarter, calculated | Form 10-Q for the three months; the fourth quarter's results release; the cash flow is printed only for the year to date, so the printed six and nine months are compared, and the quarter is their difference by hand |
| Boeing | fiscal year is the calendar year; a year with large one-off items | the last eight; the fourth quarter of 2025, calculated | Form 10-Q; the fourth-quarter 2025 results release, which [[companies-control-numbers]] already names (BA-PR25, unaudited) |

A fourth company is worth adding: Apple, whose year has 52 or 53 weeks, so its quarters end on a Saturday near the month's end.

**A quarter with a restatement:** none is known to the writer of this page for these three, and none is invented. Our table
names every quarter it left empty because the year or the earlier part of the year was restated ("not calculated: … was
restated"). Take one such cell from the real output and check in the later report that it really prints another number
for the same period than the earlier report did. If the output has none, say so here.

## What to look at beside the amounts

- a quarter of the income statement is the three months, never the six or nine months of the same report;
- the fourth quarter equals the printed year less the printed nine months, and the results release prints the same;
- growth is against the same quarter of the year before (the release prints both columns);
- net debt to EBITDA and the returns say "last twelve months" and are not a quarter's figure;
- the lines per share are not in the table: our lines hold no figure per share, and a count of shares is given only where
  a report gives it for the three months.

## What the figures cannot tell

A calculated quarter is the difference of two reports' amounts, and it is right only when both are of one version. The code
sees a new version in one way: the report that gives the larger amount gives the same line of the year before with another
amount than an earlier report did (an operation set aside, a new standard); then the quarter is empty. **Where that report
repeats no amount of the year before that an earlier stored report gave — above all in the company's first stored year —
this cannot be found out, and the figure's own note says so.** An item the reports name only for the year to date (an
impairment) is taken as the quarter's when a stored report covers the earlier part of the year and names none; that the
earlier report held it under another name cannot be found out either, and the figure's note says how it was taken.

## Not verified

- The other seven of the ten companies, and a real company with a restated quarter.
