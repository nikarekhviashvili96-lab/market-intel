# Stage 3 of Companies: the open questions, for 2 January 2027

Written on 1 January 2027 from SPEC-0028 (the specification of stage 3), PLAN-0019 (its plan) and ADR-0121 (its decision record), and
from what the night changed. Nothing here is built or approved.

**The costs.** *Time* is in pieces: one piece is a builder's run with review and checks, about three hours (the plan's measure; three
a day is its **assumption**). *Usage* is in dollars at list prices; every figure is the specification's **estimate**.

## First: what holds up work

**1. May a saved valuation keep Bear, Base and Bull of its day?** (question A)
Recommendation: **yes.** Then the card on a company's page shows your last valuation without calculating. It replaces one point of an
accepted decision ("nothing of a result is stored").
"Save my case" and "My valuations" are built on a branch, not merged, **without** the three values.
Time: one more change to the database that only adds, about one piece (**assumption**). Usage: none.

**2. May the reading run for the new lists of peers be started again?**
The one run you allowed was green and made no new list: a company needs 25 of its candidates read, and one run reads at most 90 reports
for all ten companies.
Recommendation: **yes, one run at a time, each with your yes.** Two or three more is an **estimate**, not measured.
Time: about four minutes a run (that one: 00:29 to 00:33). Usage: none, no AI takes part.

**3. Do "Other" (companies outside the US regulator) and the banks keep their dates to 10 January, with the rest of the valuation lab
after 12 January?**
Recommendation: **yes.** The upload of a PDF report will not be ready by 12 January; until then two capital figures of a bank outside the
US stay empty, for Lion Finance too.
Already done from the lab's rest: the cash river is live; the money flow of the forecast years and "Save as PDF" are reviewed and wait
to be merged. Still open: "How it works", the view "Multiples", the workings of the other methods.
Costs nothing: it is an order, not a build.

**4. Have you read the first Research report?** Your own condition: no agent of Companies runs before you have. One word from you.

**5. Will you register for Korea's official database (free, an e-mail address)?** It brings Samsung as a peer.
Recommendation: **yes, Korea before Japan.** Time: one piece, after the memo. Usage: none.

**6. About 1,200 foreign companies that report in the US first, or Lion Finance first?**
Recommendation: **the 1,200 first**; it costs Lion about a day. Say "Lion first" and they change places.

## "Deep analysis" and the investment memo

**7. The team: four sessions, and the small form first?** Recommendation: **yes.**
Usage: about $5 for an analysis with its memo in the small form, $7.50 in the whole form.
Time: about two weeks on the smaller plan (**assumption**), after 12 January.

**8. The exam: Microsoft, Walmart and Boeing, each of the six points at 8 or more?** Recommendation: **yes, strict.**
Usage: about $13 an exam in the small form, $21 in the whole; it runs again after every change of a method file. You give 18 points
each time.

**9. Monte Carlo (many random draws of the inputs) only if the hosting does 10,000 draws within 5 seconds?**
Recommendation: **yes, else not at all.** Time: two pieces if built. Usage: none.

## Can be answered together with "as recommended"

**10. Nine points, each as the specification recommends:** the same contact address for the European source as for the US regulator;
the main country by the largest share of assets, confirmed by you once; country risk weighed by assets; a beta (how strongly a share
moves with the market) of 0.76 for every bank; a bank valued in the currency of its accounts; its return falls to the cost of equity
by year ten; US dollars as the one currency in Compare; the memo says "Buy" from 25% below the value; when time runs out the PDF
upload is cut first, then Monte Carlo. Time: inside the plan. Usage: none.

**11. May a model read the figures out of an uploaded PDF, in a closed session, with code checking every number?**
Recommendation: **yes.** Time: three or four pieces, last in the order. Usage for each upload: not measured.

## From tonight, for your eye

**12. The river's label "Costs paid in cash" was not true and now reads "Costs and timing". Agreed?** Recommendation: **yes.**

**13. Does "Where the cash went" stay beside the river?** Recommendation: **keep it** until you have compared the two on a few
companies. Removing it later is a small change.

## New: a smallest distance between Bear, Base and Bull

**14. May Bear and Bull each stand at least one typical yearly move of the company away from Base?**
Recommendation: **yes, for companies with a margin of their own; Boeing stays with Base alone.** The rule never looks at the price.
With it Walmart reads 33.65, 40.18 and 47.57 instead of 39.48, 40.18 and 43.27. The appendix has the rule, the table and the doubts.
Time: one piece (**assumption**), and a change of SPEC-0027 (the specification of the valuation), which still waits for your approval
of another change. Usage: none.

---

## Appendix: the smallest distance between the cases, a proposal for SPEC-0027

A proposal only. SPEC-0027 is not touched. The figures come from the engine on `origin/main` (ad467e8f) with the inputs of the control
calculation (`tests/fixtures/valuation_control.json`, price of 29 December 2026); the script is in
[the script file](2027-01-02-distance-script.md). The engine gives 39.48 and 40.18 for Walmart there; your order names 39.49 and 40.19
from the site. The likely cause of the cent is a later price
day on the site, because each day carries the value about a cent further; this was not checked.

### Why Walmart's cases lie so close

Bear, Base and Bull take the second lowest, the middle and the second highest of five yearly values (SPEC-0027 section 4b), and three
of Walmart's five operating margins lie within 0.15 points of each other: 4.17%, 4.18% and 4.31%. So Bear's margin is 4.17% against
Base's 4.18%, and the margin is what moves Walmart most (one point is 11.39 dollars a share).

### The rule

For growth and for the margin, each alone:

1. Take the same yearly values the present rule takes, in the order of the years.
2. The **typical yearly move** is the median of the absolute changes from one year to the next (five values give four changes; the
   median of four is the mean of the two middle ones).
3. Bear is the lower of the present rule's Bear and Base less the typical yearly move. Bull is the higher of the present rule's Bull
   and Base plus it.
4. The limits of section 4b hold as before: a growth made by the rule stays within −5% and +25%.
5. Where the margin target is not the company's own (the industry's margin stands in), no Bear and no Bull are made, as today.

**The reason.** The simplest forecast of next year is "the same as this year", and its error is the change from one year to the next.
A case that stands closer to Base than the company's own typical yearly change says less than that simplest forecast would. The
rule holds no number that anybody chose: the distance comes from the company's own stored years alone.

**Second best, and why not:** Bear and Bull at the lowest and the highest of the five years. It also uses only our data, but one odd
year then decides a case, which is what "second lowest" was written to prevent. It gives Walmart 28.11 and 47.29, and Microsoft 216.64
and 397.09.

### What it gives

| Company | Today: Bear, Base, Bull | Proposed: Bear, Base, Bull | The typical yearly move: growth, margin | What moved |
|---|---|---|---|---|
| Microsoft | 310.09, 340.76, 383.86 | 247.74, 340.76, 456.07 | 5.82 points, 1.07 points | growth of years 1 to 5: 14.93% to 9.85% in Bear, 17.79% to 21.49% in Bull; Bull's margin 45.62% to 45.71%; Bear's margin stays |
| Walmart | 39.48, 40.18, 43.27 | 33.65, 40.18, 47.57 | 0.83 points, 0.48 points | Bear's margin 4.17% to 3.70%, Bull's 4.31% to 4.67%; Bear's growth 4.73% to 4.24%; Bull's growth stays |
| Boeing, by point 5 | none, 57.03, none | none, 57.03, none | 20.57 points, 7.22 points | nothing |
| Boeing, if point 5 were left out | none, 57.03, none | −43.61, 57.03, 529.18 | the same | growth held at −5% and +25%; margin 1.43% and 15.87% around the industry's 8.65% |

Base never moves.

### What it does

- **Truly steady years:** the typical yearly move is small, so the cases stay close, and that is right. They can no longer stand
  closer than the company itself moves in a usual year.
- **Wild years:** the rule only widens, never narrows. Where the present rule's Bear or Bull lies further out already, it stays
  (Microsoft's Bear margin, Walmart's Bull growth).
- **The order:** in the assumptions Bear is never above Base and Bull never below. They are equal only if every year is the same; the
  present warning covers that. In the **values** the order can still turn, as today, where more growth costs more than it earns; the
  sentences of section 4e stay.
- **Boeing** shows the rule's limit. All five of its margins are negative and its growth ran from −14% to +34%; a range from −43.61 to
  529.18 tells nothing. That is why point 5 keeps "Base alone" where the margin is a stand-in. This also settles the open choice of
  the control document ("Boeing's Bear and Bull").

### Where the evidence is thin

- **Four changes are few.** Microsoft's distance in growth, 5.82 points, comes from one slow year (6.88% between 17.96% and 15.67%).
  With that year the range widens from 74 dollars to 208.
- **A yearly move stands in for a five-year rate.** Growth of years 1 to 5 is one rate for five years. If good and bad years cancel,
  a whole yearly move is too wide for it. Our stored years cannot show whether they do.
- **Not looked at:** the other seven companies; a history of six or seven years (the job reads seven, not verified company by
  company); the spread inside an industry (the source we read gives one total for a group, no spread).
- *Before anything is built* the same table can be made for all ten companies with the script, in minutes. If Microsoft's width looks
  wrong to you there, the rule should not be built as it stands.
