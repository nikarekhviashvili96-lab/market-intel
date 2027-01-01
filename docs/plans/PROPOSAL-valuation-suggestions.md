# Proposal: every input of the valuation has a suggestion

**Status: a proposal for the owner, 2027-01-01. Nothing here is approved and nothing is live.** It changes rules of
[[SPEC-0027-companies-stage-2-valuation]] (§4b, §4c, §4m, decision 10), whose approved text is untouched; after the owner's yes
the specification is reopened and these rules are written into it. The code is on the branch `valuation-suggestions`.

The owner's order (2027-01-01): "EVERY input has a suggestion by itself, for every company, so that "Generate" always gives
Bear, Base and Bull. I change a number only if I want to. An empty field or "No value" is a fault, not a normal state. The one
exception is a bank, whose method comes later. … a fallback in a fixed order: the company's own figures; if they give nothing
usable, the industry's average from the source we already use; if that is missing too, the market's average. … Never fitted to
the price."

The source, its pages, the day read and how its figures differ from ours: [[companies-sources]] §11 (and §8, §9).

## 1. The order, the same for every company

1. **Own.** The approved rule of the specification, unchanged: the newest yearly values, at most five.
2. **Industry.** The row of the company's confirmed industry group in Damodaran's table for that input.
3. **Market.** The row "Total Market (without financials)" of the same table.

A stand-in carries one sentence, beside the field and at the result of every case that uses it:
"Weak: the company's own figures give no usable value, so this is the average of its industry." Where the market's row was
taken: "Weak: the company's own figures give no usable value and its industry gives none either, so this is the average of the
market." A figure the owner sets himself takes the sentence away, for the case he set it in.

## 2. The rule for each input

| Input | Step 1 gives nothing usable when | Step 2 and 3 take | Bear and Bull | What the rule gets wrong |
|---|---|---|---|---|
| Revenue growth | the history gives fewer than three yearly growth rates | "CAGR in Revenues- Last 5 years" of the group, else of the market (13.75%); held at the approved limits of −5% and 25% | around the stand-in, see §3 | An industry's past five years are not this company's next ten. How the page makes a group's rate is not said. |
| Operating margin reached | fewer than three yearly margins, or their Base is not above zero (approved) | "Pre-tax Unadjusted Operating Margin" of the group (as approved for Base), else of the market (13.14%). A row that is not above zero is no usable value | around the stand-in, see §3 | The group's figure is the whole group added up: a few very large companies weigh most. A company in losses may never reach it. |
| Sales to capital | fewer than three yearly values, or their Base is not above zero. **Above 10 is no such case (the owner, 2027-01-01):** the company's own Base above 10 takes 10, the limit itself, in all three cases, so that 10.1 does not fall below 9.9. It is not a stand-in and not "Weak"; its sentence is that of SPEC-0027 §4b: "This company's own sales to capital is {x}, above the rule's limit of 10; 10 is used." | "Sales/ Invested Capital (LTM)" of the group, else of the market (1.43). A row not above zero is no usable value | the same value in all three, as the approved rule has it for a company's own | His capital keeps long-term investments and ours takes them out; his is added up over the group. For a company whose own capital is near zero or negative (it needs almost no capital) an industry's figure asks for far more reinvestment than the company has ever needed, so its value comes out too low. |
| Beta without debt | never from the company's own figures (approved); usable when the owner has confirmed a group | with no confirmed group: "Unlevered beta corrected for cash" of the market (0.90). Sentence: "Weak: no industry is confirmed for this company, so this is the average of the market." | the same in all three | The market's beta says nothing of this company's business. A proposed, unconfirmed group is still never used. |
| Tax rate of year 1 | the stored figures give no tax rate for year 0 | the US statutory rate, 21%. Sentence: "Weak: the company's own figures give no usable value, so this is the US statutory rate." No industry's rate is read: the rate ends at the statutory one anyway | the same in all three | A company that pays little tax is valued as if it paid the full rate from year 1. |
| Spread of the cost of debt | no interest expense, or no operating profit | approved already: the spread of the floor rating, or the effective rate | the same in all three | unchanged |

**Equity-method investments not reported in every year (the owner, 2027-01-01):** "where the equity-method amount is not
reported in every year, it is taken out in no year, so that all years are measured alike. The value of these investments
is still added in the bridge, once." Every year means the balance sheets in use: back from year 0 while net
operating assets and long-term investments are stored, at most six; an amount reported as zero is reported. The whole line of long-term
investments then leaves invested capital in every year and is added whole in the bridge, and a note says so and says
that the income of these investments is counted a second time if it stands inside operating income. Where the amount is
reported in all of them, nothing changes.

**Not inputs that an average can stand in for** (they are amounts of the company itself; the proposal leaves them as faults
that are named, and does not build a stand-in): the amount of borrowings, cash, the number of shares, revenue and operating
income of year 0, the amount of preferred shares where the filing shows them without an amount, the risk-free rate, the price.
For borrowings one could take the industry's ratio of debt to equity from the beta table; it is not built, and is a question
for the owner. A bank gets no input at all and says that its method comes later.

## 3. Bear and Bull around a stand-in

One rule for every company and for growth and the margin alike, decided before any value per share was looked at, and made
from measured figures only:

- **Three or more own yearly values:** Bear lies as far below the stand-in, and Bull as far above it, as the company's own Bear
  and Bull lie from its own Base. These are measured by the approved table (with five values: the second lowest, the middle, the
  second highest). The level comes from the industry; the width stays the company's own.
- **Two own values:** half their distance on either side.
- **Fewer than two:** no spread can be measured, so Bear and Bull hold the same value as Base, and the sentence says so.
- **A limit, for the margin only:** Bear and Bull lie no further from the stand-in than half of it. **This "half" is a
  judgement, not a measurement**, and the one number in this proposal that is: without it, a spread measured in years of
  heavy losses puts the Bear of the margin below zero. Growth is held by the approved limits of −5% and 25% instead.

What it gets wrong: the spread of a company's loss years says little about its spread around a healthy margin, and can come
out narrow (Boeing: 0.7 points on either side). The honest spread would be how far the companies of one industry lie from
their average; the tables do not print it. The beta table prints a "Standard deviation in operating income" for each group,
which the page does not define, so it is not used. For a company with one or two years of history all three drivers can hold
one value each: the three cases then differ little or not at all, and every one of them carries the sentence.

## 4. The ten, untouched, before and after

Run through the real rules and the real engine from the SEC's cuts in `tests/fixtures/` (test:
`tests/test_valuation_suggestions.py`). **No value per share is given here.** A cut holds no price, and the earlier table
of this section was made with an invented close of 100.00 dollars for every company: its values were no values of
these companies, so it is taken out. What the run does show without a price: which companies had three values before
and after, and which inputs are stand-ins. The cuts of seven companies hold three fiscal years only, so their growth is a
stand-in here; on the site, where more years are stored, it is their own. Boeing's cut lacks its preferred shares (5,750)
and the gain inside its operating income (9,672), which the site reads from the report's own data file; both are put in
for this run.

| Company | Three values before | Three values after | Stand-ins after (from the test cuts) |
|---|---|---|---|
| Microsoft | yes | yes, the same to the last digit | none |
| Walmart | yes | yes, the same to the last digit | none |
| Boeing | none | yes | margin (industry): 7.91% · 8.65% · 9.33% |
| Apple | none | yes | growth, sales to capital (industry) |
| Alphabet | none | yes | growth, sales to capital (industry) |
| Amazon | none | yes | growth, sales to capital (industry) |
| Meta | none | yes | growth, sales to capital (industry) |
| Nvidia | none | yes | growth, sales to capital (industry) |
| Tesla | none | yes | growth, sales to capital (industry) |
| Procter & Gamble | none | yes | growth, sales to capital (industry) |

This table is of the first run of the proposal, before the two rules of the owner of 2027-01-01 (the limit of 10 itself;
the equity-method amount taken out in no year); it was not made again after them. By the first of the two Apple's sales
to capital is 10, the limit, and no longer the industry's (the draft of SPEC-0027 §4n).

## 5. Not done, not verified

- The page: the sentence beside the field and at the result (strip, cases table, Scenarios, the PDF) is not built. The answer of
  the calculation carries it already (`weak` on a suggestion; `weak` by case at the result).
- The figures were read at one source and compared with no second one; what is not verified about the pages stands in
  [[companies-sources]] §11.
- The ten were run from the test cuts, not from the site's stored documents, and without a real price: no value per share
  of them is known from this work.
