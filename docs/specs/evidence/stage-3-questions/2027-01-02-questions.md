# Stage 3 of Companies: the open questions, for 2 January 2027

From the documents of stage 3 and from what the night of 1 January changed. Nothing here is built or approved.

*Time* is in pieces: one piece is a builder's run with review and checks, about three hours. *Usage* is in dollars at list prices,
each figure the specification's **estimate**.

## First: what holds up work

**1. May a saved valuation keep Bear, Base and Bull of its day?**
Recommendation: **yes.** The card on a company's page then shows your last valuation without calculating. It replaces one point of an
accepted decision ("nothing of a result is stored").
Time: two pieces in the plan. Most is built on a branch, without the three values; they need one more change to the database that
only adds. Usage: none.

**2. May the reading run for the new lists of peers be started again?**
The one run was green and made no new list: a company needs 25 of its candidates read, and a run reads at most 90 reports for all ten.
Recommendation: **yes, one at a time, each with your yes.** Two or three more is an **estimate**.
Time: about four minutes a run. Usage: none, no AI takes part.

**3. Do "Other" (companies outside the US regulator) and the banks keep their dates to 10 January, with the lab's rest after
12 January?**
Recommendation: **yes.** The PDF upload will not be ready by 12 January; until then two capital figures of a bank outside the US stay
empty, for Lion Finance too.
Done: the cash river is live; the forecast's money flow and "Save as PDF" wait to be merged. Open in the lab: "How it works", the
view "Multiples", the other methods' workings.

**4. Have you read the first Research report?** No agent of Companies runs before you have.

**5. Will you register for Korea's official database (free, an e-mail address)?** It brings Samsung as a peer.
Recommendation: **yes.** Time: one piece, after the memo. Usage: none.

**6. About 1,200 foreign companies that report in the US before Lion Finance?**
Recommendation: **yes**; it costs Lion about a day.

## "Deep analysis" and the investment memo

**7. A team of four sessions?** Recommendation: **yes.** Time: about two weeks with the memo (**assumption**), after 12 January.

**8. The small form first?** Recommendation: **yes.** Usage: about $5 for an analysis with its memo, $7.50 in the whole form.

**9. The exam on Microsoft, Walmart and Boeing?** Recommendation: **yes.** You give 18 points each time.

**10. The exam's bar strict, each of the six points at 8 or more?** Recommendation: **yes.**
Usage: about $13 an exam, $21 in the whole form, again after every change of a method file.

**11. Monte Carlo (many random draws of the inputs) only if the hosting does 10,000 draws within 5 seconds?**
Recommendation: **yes, else not at all.** Time: two pieces if built. Usage: none.

## Can be answered together with "as recommended"

**12. Nine points:** the same contact address for the European source as for the US regulator; the main country by the largest share
of assets, confirmed by you once; country risk weighed by assets; a beta (how strongly a share moves with the market) of 0.76 for
every bank; a bank valued in its accounts' currency; its return falls to the cost of equity by year ten; US dollars in Compare;
"Buy" from 25% below the value; the PDF upload is cut first, then Monte Carlo. Usage: none.

**13. May a model read the figures out of an uploaded PDF, in a closed session, with code checking every number?**
Recommendation: **yes.** Time: three or four pieces, last. Usage for each upload: not measured.

**Approving SPEC-0028 also accepts, without a question here:** points (c), (d) and (h) to (k) of its sections 9 and 9a; the Saturday
letter before the PDF upload; the memo before the other agents of Companies; and that peers from the whole world may slip behind
12 January.

## From tonight

**14. The river's label "Costs paid in cash" was not true and now reads "Costs and timing". Agreed?** Recommendation: **yes.**

**15. Does "Where the cash went" stay beside the river?** Recommendation: **keep it** until you have compared the two.

## New: a smallest distance between Bear, Base and Bull

**16. Shall the rule of the appendix be built now?**
Recommendation: **not yet: first the table for all ten companies.** The rule: Bear and Bull stand at least one typical yearly move of
the company away from Base, never beyond its lowest and highest stored year, never looking at the price. Walmart: 33.65, 40.18, 45.92
(today 39.48, 40.18, 43.27). Microsoft: 247.74, 340.76, 387.62 (today 310.09, 340.76, 383.86); its Bear rests on one slow year.
Time: the table needs one reading of the other seven's stored figures, with your yes; building then one piece (**assumption**).
Usage: none.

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
4. **Never beyond the stored years:** Bear is not below the lowest of the yearly values, Bull not above the highest.
5. The limits of section 4b hold as before: a growth made by the rule stays within −5% and +25%.
6. Where the margin target is not the company's own (the industry's margin stands in), no Bear and no Bull are made, as today.

**The reason.** The simplest forecast of next year is "the same as this year", and its error is the change from one year to the next.
A case that stands closer to Base than the company's own typical yearly change says less than that simplest forecast would. The
rule holds no number that anybody chose: the distance comes from the company's own stored years alone.

**Why point 4, which the first draft of this page did not have.** Without it the rule can ask for more than the company ever showed.
Microsoft's Bull growth became 21.49% a year for five years, above every stored year (the highest is 17.96%); Walmart's Bull margin
became 4.67%, held for good, above its highest (4.53%). A yearly move measures how far one year lies from the last; it gives no ground
for a rate or a margin outside everything that was seen. Point 4 follows from that and not from the width it gives: by its making the
rule now lies between today's rule and "the lowest and the highest of five", never narrower than the first, never wider than the second.

### One odd year decides here too

One odd year in the middle of the series makes two of the four changes, and the median of four is the mean of the middle two. So the
odd year sets the distance. Microsoft's changes of growth are 11.07, 8.79, 0.74 and 2.86 points: the first two both come from the one
slow year (6.88%), and the distance, 5.82, is the mean of 2.86 and 8.79.

**Second best:** Bear and Bull at the lowest and the highest of the five years. The first draft turned it down because "one odd year
then decides a case". That reason does not part the two rules: it holds against the typical yearly move as well. Without point 4 the
proposed rule was even wider than the second best on Microsoft's Bull (456.07 against 397.09), so it was not the better of the two.

**What it means for the choice.** With point 4 the rule is the more careful of the two by its making, since the lowest and the highest
year are its outer edge and it reaches them only when the yearly moves are large. What still speaks for the second best is that
anybody can check it at a glance. Three companies cannot settle it; the table of the ten can show how often the two differ at all.

### What it gives

| Company | Today: Bear, Base, Bull | The rule, points 1 to 6 | Without point 4 (first draft) | Second best: lowest and highest of five |
|---|---|---|---|---|
| Microsoft | 310.09, 340.76, 383.86 | 247.74, 340.76, 387.62 | 247.74, 340.76, 456.07 | 216.64, 340.76, 397.09 |
| Walmart | 39.48, 40.18, 43.27 | 33.65, 40.18, 45.92 | 33.65, 40.18, 47.57 | 28.11, 40.18, 47.29 |
| Boeing | none, 57.03, none | none, 57.03, none (point 6) | −43.61, 57.03, 529.18 if point 6 were left out too | not calculated |

Base never moves. The assumptions behind the middle columns:

| Company | Typical yearly move: growth, margin | Bear: growth, margin | Bull: growth, margin |
|---|---|---|---|
| Microsoft | 5.82 points, 1.07 points | 9.85% (today 14.93%), 42.06% (stays) | 17.96%, the highest year (today 17.79%; 21.49% without point 4), 45.71% (today 45.62%) |
| Walmart | 0.83 points, 0.48 points | 4.24% (today 4.73%), 3.70% (today 4.17%) | 6.03% (stays), 4.53%, the highest year (today 4.31%; 4.67% without point 4) |
| Boeing, points 4 and 6 left out | 20.57 points, 7.22 points | −5% (the limit), 1.43% | +25% (the limit), 15.87% around the industry's 8.65% |

Microsoft's Bull is higher with the second best (397.09) than with the rule (387.62), although both take the highest growth, because
the second best also takes the highest margin (46.78%).

### What it does

- **Truly steady years:** the typical yearly move is small, so the cases stay close, and that is right. They can no longer stand
  closer than the company itself moves in a usual year, unless the lowest or the highest year lies closer still.
- **Wild years:** the rule only widens, never narrows. Where the present rule's Bear or Bull lies further out already, it stays
  (Microsoft's Bear margin, Walmart's Bull growth). Point 4 cannot narrow either: today's Bear and Bull are stored years themselves.
- **The order:** in the assumptions Bear is never above Base and Bull never below. They are equal only if every year is the same; the
  present warning covers that. In the **values** the order can still turn, as today, where more growth costs more than it earns; the
  sentences of section 4e stay.
- **Boeing** shows the rule's limit. All five of its margins are negative and its growth ran from −14% to +34%; a range from −43.61 to
  529.18 tells nothing. Point 6 keeps "Base alone" where the margin is a stand-in, which is the choice the control document made
  "until the owner decides".

### Where the evidence is thin

- **Four changes are few,** and one odd year sets the distance (above). Microsoft's Bear, 247.74 instead of 310.09, rests on the one
  slow year; point 4 does not touch it, because 9.85% lies inside the stored years.
- **A one-year error is used for something longer, and it can be wrong in both directions.** Growth of years 1 to 5 is one rate for
  five years: if good and bad years cancel, a whole yearly move is too wide for it; if a change lasts, as a slowdown often does, it is
  too narrow. The margin of year 5 is held for good: a yearly move is too wide if the margin comes back to its usual level, and too
  narrow if the business has changed for good, because then several yearly moves add up. Five stored years cannot show which.
- **The other seven companies could not be calculated.** Their inputs are not in the repository:
  `tests/fixtures/companies_valuation_inputs.json` holds the newest year of a few lines only, and the note of the run over all ten
  says its table "is not in the repository" (`docs/domain/companies-valuation-inputs.md`, section 9). The proof files of the night
  hold lists of peers, no histories. The table needs each company's stored years, close and count of shares: one reading of the
  stored figures, which touches the live database and so needs your yes, or the saved answers of the regulator on a builder's machine.
  One thing is known without it: Nvidia's five growth rates are 61.4%, 0.2%, 125.9%, 114.2% and 65.5%, so all three of its cases stand
  at the limit of 25% under every rule here.
- **Not looked at:** a history of six or seven years (the job reads seven, not verified company by company); the spread inside an
  industry (the source we read gives one total for a group, no spread).
