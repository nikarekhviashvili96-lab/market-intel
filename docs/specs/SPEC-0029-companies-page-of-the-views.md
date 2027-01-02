---
id: SPEC-0029
type: spec
title: Companies — the page of the views, one calculation with the future seen from history, by analysts and by the owner, side by side, never averaged and never fitted to the price
status: approved
created: 2027-01-02
updated: 2027-01-02
intent: "[[intent]]"
adrs:
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
related:
  - "[[SPEC-0027-companies-stage-2-valuation]]"
  - "[[SPEC-0028-companies-stage-3-other-banks-pdf]]"
  - "[[SPEC-0026-companies-stage-1]]"
  - "[[companies-sources]]"
---

# SPEC-0029: Companies, the page of the views

**A text only.** Nothing of it is built before the owner approves it.

## 1. Problem and goal

The valuation of SPEC-0027 continues a company's own past. It cannot see what is changing now, and its one value reads
like the site's best estimate. "A valuation needs a view of the future, with reasons" (**owner**, 2027-01-01, D-794). This
page puts three views of the future side by side: **From history**, **Analysts' forecast** and **My judgement**. All
three run through the one engine of SPEC-0027; only what they assume differs. They are never averaged and never
fitted to the price. It serves G20 (the headline is one method's output and nothing is averaged into it) and G15 (code
calculates every number).

## 2. Users and scenarios

The owner alone, signed in, as on every Companies page.

1. They open a company that has a kept valuation and see at once how far each view lies from the price, and why.
2. They read analysts' figures elsewhere, type them once with the source and its date, and see the value that follows.
3. They copy the numbers from history, change growth, write why, and keep the valuation. A month later both are there.
4. *Bad day:* they typed only revenue, or a new annual report has passed the first typed year. The page says what it
   took instead and never fills a gap silently.
5. *Bad day:* they copied the numbers from history and were called away. The page does not show a copy as their judgement.

## 3. Scope

- **In:** the three views, their names and sentences, the picture with the price, the typed analysts' figures, the
  sentence of reason, what each view keeps and prints, the phone. The path of growth of SPEC-0027 §4b goes live
  together with this page, and not before (D-801).
- **Out:** reading analysts' figures automatically (no free source was found that gives revenue and operating income and clearly allows storing
  them, [[companies-sources]] §14); "Deep analysis" (not approved; decided separately); banks (their method is
  SPEC-0028's); an average, a weight or a "best" view, for ever; the views in the Excel file (after the owner has seen that file).

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2901 | **Three views, one engine** (§4a). Each view gives three values a share from the same engine, the same stored figures, the same day and price. Only the inputs named in §4a differ. No number on the page is an average of views, and no view's input reads the price, a multiple of it or another view's value. Two exceptions: the copy the owner asks for (REQ-2905), and the weights of debt and equity, which SPEC-0027 makes from the market value of the shares, with what follows from them (the debt weight for beta, the cost of capital, the return on new capital) | G15, G20 | must |
| REQ-2902 | **No view is "the" value** (§4b). Wherever a value a share, a range or a difference to the price is shown, the name of its view stands with it, first of all at the figures at the top of the lab | G20 | must |
| REQ-2903 | **From history** is always the engine's own suggestion, unchanged by the owner (§4c). To change a number means to work in "My judgement" | G20 | must |
| REQ-2904 | **Analysts' forecast** is made from figures the owner types, marked "my source" (§4d). Without them the view shows what to type and nothing else | G15 | must |
| REQ-2905 | **My judgement** starts empty: "Not filled in yet", with one button that copies the numbers from history. An untouched copy is never shown as a judgement (§4e) | G20 | must |
| REQ-2906 | **One sentence of reason** beside growth, margin and the return after year 10 in "My judgement" (§4e), kept with the valuation and printed | G20 | must |
| REQ-2907 | **"Deep analysis" is one grey line** under the views: "Deep analysis: comes later." No card, no row in the picture, no button, until the owner has decided | G20 | must |
| REQ-2908 | **Keeping, opening again and printing** treat all filled views as one valuation (§4f) | G20 | must |
| REQ-2909 | **On the phone** the picture with the price comes first, then the views one below the other in the order of §4a, then the grey line (§4g) | G20 | must |
| REQ-2910 | **One switch.** The path of growth of SPEC-0027 §4b and this page are switched on together, by one and the same switch; neither can be live without the other (D-801) | G20 | must |

### 4a. What differs between the views

| | From history | Analysts' forecast | My judgement |
|---|---|---|---|
| The sentence under the name | "If the company goes on from its last five years and its growth slows year by year. Not a forecast, and not our best estimate." | "If the analysts' average comes true. After their last year growth slows as in "From history"." | "Your own numbers, each with your reason." |
| Growth | SPEC-0027 §4b | as typed for the analysts' years, then §4d | the owner's, else as in "From history" |
| Operating margin | SPEC-0027 §4b | as typed for the analysts' years, then §4d | the owner's, else as in "From history" |
| Every other input | SPEC-0027's suggestion, by case | SPEC-0027's suggestion for the case Base, in all three values | the owner's, else as in "From history" |
| Its three values | Bear, Base, Bull | Lowest, Average, Highest | Bear, Base, Bull |
| The mark on the card | "calculated" | "my source" | "changed by me" at each changed number |

*Every other input* is the input, not its result. Where an input's suggestion is made from the forecast itself (the
start of the return after year 10, SPEC-0027 §4d), the same rule is applied to this view's own forecast. A fact that
SPEC-0027 §4n leaves for the owner to type because the reports give none, and the industry and the peers the owner has
confirmed, are facts about the company: they count in all three views, with their mark.

**Which of SPEC-0027's sentences stand where.** The line "two in three" (REQ-2736) and the line for a steady company
(REQ-2758) stand only at "From history": they were counted on what history gives. The sentence on the range (REQ-2735) stands at
"From history" and at "My judgement", there in its form "Part of this range is your own figures. …" where growth or margin of Bear
or Bull was changed. The sentence beside a number outside the range of similar companies (REQ-2737, §9c, 10: "my own number or the
analysts'") stands at every such growth or margin in "From history" and "My judgement", and in "Analysts' forecast" at
growth and margin where five years are typed, as SPEC-0027 §4e says; with fewer years nothing is compared there.

### 4b. The name stands with the value

- Above the lab stand three buttons, "From history", "Analysts' forecast", "My judgement": they choose which view the
  lab shows. The line of the top figures begins with the view's name: "From history · Base 80.00 · Bear 70.00 · Bull
  92.00". Every tab of the lab (Forecast, WACC, DCF, Scenarios, Sensitivity, Multiples, Money flow) belongs to the
  view chosen and carries its name in its heading.
- Three things are not shown for "Analysts' forecast", each with "Not worked out for typed figures.": what the price implies (SPEC-0027 §4g;
  its search moves the start of the path, and here the years are typed), the sentence and the value "if the last year held" (§4l), and the line with a
  margin half way to the newest year (§4g). Wherever else SPEC-0027 says Base, this view uses its Average.
- Peer multiples do not depend on a view. They stay a check beside it, under their own name.
- Outside the lab the same holds: the company's card, the library, the list of older valuations, the line "Price
  then, price now", the PDF and its file name. A value without its view's name is a fault.
- A view that has no value is not put in the place of another. When the page opens on a view without a value (an old
  link), the lab says why and shows no figure.
- The first opening shows "From history", the only view that needs nothing from the owner. The page does not call it recommended.

**Before the first "Generate"** nothing is calculated (SPEC-0027 §4p, point 8, stays): the page shows the names of the views
and their sentences, no value and no picture, and "Generate". It calculates and keeps "From history", because nothing else can be filled yet. After it,
"Type the figures" and "Copy the numbers from history" can be pressed. A change in one view calculates that view, and keeps
nothing until "Save my case". A later "Generate" calculates and keeps every filled view.

**A missing fact.** Where SPEC-0027 §4n gives no value because a fact is missing (borrowings, for example), no view has a
value and each names the fact. One field for it stands above the three views, the same whichever is chosen. The
amount typed there counts in all three, is marked "changed by me", and by itself does not fill "My judgement".

**The picture.** One row for each view that has a value: a bar from its lowest to its highest value, a dark mark at
Base or Average, the figures at both ends, all rows on one scale, and today's price with its day as one dashed line
through all rows. All bars have the same colour: no view is made to look better. A view without a value has no
row. A case without a value says "no value" with its reason, and the bar spans the cases that have one; a
view without its Base or Average has no row. Where no close is stored there is no line, and the words "No price is stored." stand in its place. Under the picture: "One
calculation, three views of the future. Each stands for itself: they are never averaged and never fitted to the price."

### 4c. From history

SPEC-0027 as approved, with the path of growth of its §4b, from that day on. In this view the sliders and fields show
their values and do not move; one line stands beside them: "These numbers are calculated from the company's own
history. To change one, use "My judgement"." The line is a link to that view. The same inputs and the same rules
give the same three values to the cent as SPEC-0027's engine gives without any value of the owner's.

An address or a saved case made before this page opens as "My judgement" if it carries a changed input, and as "From history" if it
carries none or only a typed missing fact. Where it was made under the earlier path of growth, the sentence of SPEC-0027 §4m stands above it. A kept valuation from before this page is shown as it was kept (SPEC-0027 §4p, point 3), with the
words "Kept before the views existed"; its name is "From history" when no number was changed and "My judgement" when
one was.

### 4d. Analysts' forecast

**What is typed.** Once for the view: the name of the source and the day of the figures. For each fiscal year, from the first one after
the last stored annual report, without a gap, at least one and at most five years:

| Figure | Needed | Unit |
|---|---|---|
| Revenue: average | yes | million US dollars |
| Revenue: lowest, highest, number of analysts | no | million US dollars; a whole number |
| Operating income, or operating margin: average | no | million US dollars, or % of revenue: one of the two for the whole form |
| Operating income or margin: lowest, highest, number of analysts | no | as above; a whole number |

Profit per share is not asked for and is never turned into a margin: it also holds tax, interest and share buybacks.

**Without typed figures** the card holds the name, "Nothing typed yet. To see this view, type:", the list "source and
its date; revenue for each coming year; operating income or margin, if you find it; lowest, highest and number of
analysts, if they are given", and the button "Type the figures". No value, no bar, no number from elsewhere.

**How it is calculated,** for the years t = 1 to n that are typed:

- growth(t) = revenue(t) ÷ revenue(t−1) − 1, with revenue(0) the last reported year. So the revenue of a typed year is
  the typed figure itself.
- After the last typed year, with G the growth for ever: **growth(y) = G + (growth(n) − G) × 0.7^(y − n)**, for y =
  n+1 to 10. It "slows from their last year's figure by the same 0.7 rule" (**owner**, 2027-01-01, D-802).
- The margin of a typed year is the typed margin, or the typed operating income ÷ the **average** revenue of that year.
  After the last typed year it stays at that year's margin (§9, question 1).
- Where one typed year has no margin, the margins of the whole view are those of "From history". The card says "No margin
  typed: the margin is the one from history." or, where some years have one, "No margin typed for fiscal year {year}: the margins of all years are
  the ones from history, and those you typed are not used."
- *Lowest* takes the lowest revenue of each year and *Highest* the highest; each slows from its own last growth. They are shown
  only when both are typed for every typed year; otherwise the view has one value, its Average, with a mark and no bar, and
  says "No range typed."
- The lowest and the highest margin are those typed, or the lowest and the highest operating income, **each ÷ the average revenue** of
  that year: over its own revenue the lowest case could get the best margin. The margin has a range only when both are
  typed for every typed year; otherwise the average margin is used in all three values, and the card says so.

*By hand:* last reported revenue 1,000; typed averages 1,100, 1,210 and 1,306.8; G 3%. Growth is 10%, 10% and 8%, then
3 + 5 × 0.7 = 6.5% in year 4, 5.45% in year 5, 4.715% in year 6 and 3.41% in year 10.

*By hand, one typed year with a range:* last revenue 1,000, G 3%; revenue 1,050 / 1,100 / 1,150; operating income 198 / 220 / 242. Growth
in year 1 is 5 / 10 / 15%, in year 2 it is 4.4 / 7.9 / 11.4%. The margin is 18 / 20 / 22%, each over 1,100.

**What the card says.** "Typed by you from {source}, figures of {day}." The number of analysts and the range beside each figure, or "number of
analysts not typed". Then, always: "Analysts' forecasts have on average been too high, and few of them reach beyond
three years." ([[companies-sources]] §14; the second half is the owner's statement and was not measured.)

**Refused, in these words, with the figures before it still shown:** no source or no day ("Name the source and the day
of its figures."); a day in the future; a gap between years ("Type the years without a gap, from fiscal year {year}
on."); a figure that is not a number; revenue at or below zero; an average outside its lowest and highest ("The average must lie between the
lowest and the highest."); only one of lowest and highest. **Allowed with a warning:** growth or a margin outside the sensible range of
SPEC-0027 §4m; revenue in the first typed year more than twice or less than half the last reported one ("Is this in
millions of dollars?").

**When time passes.** The typed figures belong to fiscal years, not to positions. When a new annual report is stored,
the years it covers no longer count: "Fiscal year {year} has been reported; its typed figure is no longer used." When
no typed year is left, the view is empty again and says "All typed years have been reported. Type newer figures." When an
annual or quarterly report was filed after the day of the figures, one line says so with its date. Nothing typed is changed, and typed figures are kept with the valuation also when none of them counts any more, marked "not used".

### 4e. My judgement

**Empty.** The card holds the name, "Not filled in yet", and one button: "Copy the numbers from history, so that I can
change them". No value, no bar.

**Copied and untouched.** The button opens the fields with the numbers from history in Bear, Base and Bull. Until one
differs, the card says "Copied from history. Nothing is changed yet, so this is not your judgement." It shows no value,
has no row in the picture, is not printed, and is kept as empty. A reason written without a changed number does not
make it a judgement either.

**Filled.** From the first number that is changed, the view has its values. *Whether a number is changed is decided when the
owner sets it.* Set equal to history's number as the field shows it, it is not a change, and history's exact number is used. Put every number
back, and the view is "nothing is changed yet" again. A number once changed **stays the owner's** until they put it back or clear
it, also when a later report moves history to the same number; the card then says "History now gives the same number." A number that was not
changed follows history when a new report moves it.

Every input of SPEC-0027 §4m can be changed here, by its rules. Each changed number carries "changed by me" with history's
number beside it ("history: 9.0%"). If the very first change is refused, the view stays "nothing is changed yet", with the refusal at the field.

**The reason.** Beside growth at the start, the margin and the return after year 10 stands one field: "Why?", at most
300 characters, one line. It belongs to the changed number, one for all three cases. Left empty, the card says "No
reason written." in grey; the valuation is made all the same. A reason is the owner's text: shown and printed as plain
text with quotation marks, never read by the calculation, never sent to an AI service, never in a log or an address. When
its number returns to history's, the reason stays in the form and is kept with the next kept valuation, marked "not used"; it is not shown on the card.

"Clear my judgement" empties the view after one question, "Clear your numbers and reasons? Kept valuations stay." It touches nothing else.

### 4f. Keeping, opening, printing

- **One valuation, all filled views.** "Generate" and "Save my case" (SPEC-0027 §4p) keep, in one row, every view that
  has a value: inputs, results, the typed figures with source and day, and the reasons. The three values in the row's own
  columns stay those of "From history"; the others stand in the row's record of what the engine was given and
  answered. No new table is expected; should one be needed, the owner is asked before it is made.
- **A reason alone is a change worth keeping.** The reasons, the source, its day and the numbers of analysts belong to what
  makes two valuations the same (the fingerprint of SPEC-0028 §4j). A change of one of them alone makes a new kept row; the old one stays as it was.
- **Nothing is lost silently.** Before it is kept, a typed figure or a reason exists only in the open page. From the first change the page says
  "Not kept: you changed it. "Save my case" keeps it.", and leaving asks once. Reasons and typed figures are not put in the
  address; the address of the page carries the view chosen and the numbers SPEC-0027 §4m puts there.
- **Opened again,** a kept valuation shows all its views as they were on that day. "Renew" starts from its typed
  figures, changed numbers and reasons, by the rules of §4d ("When time passes") and §4e.
- **The comparison after "Renew"** (SPEC-0028 REQ-2860) is made for each view that has a value in both valuations, on its Base or
  Average, under the view's name. For "From history" the part "my inputs" holds only a typed missing fact; for "Analysts' forecast" it is the
  typed figures. A view with a value in only one of the two says so and has no parts.
- **The library and the card** show one line for each view that was kept: its name, its three values (the one value where no range is typed) and the
  difference of its Base or Average to the price of that day; the date and "Open" stand once. No
  line is an average, and none is marked as the main one.
- **The PDF** prints the picture with the price, every filled view with its numbers, source and day, "my source", and the
  reasons in full; then the working of the view that was chosen. A view without a value is one line: "My judgement: not filled in."

### 4g. On the phone, and for everybody's eyes

At 375 wide: the picture with the price first, its row names above the bars; then the cards one below the other, each
as wide as the screen; then the grey line. Nothing is scrolled sideways. Every button and field is at least 44 points high. The forms of §4d
show one fiscal year at a time. On a wide screen (1280) the three cards stand side by side under the picture.

The picture has a table with the same figures for a screen reader. A bar, a mark and a line differ in shape, not only in colour. Light
and dark follow DESIGN.md; no new colour.

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2901 | Given a company with all three views filled / When one view's input changes / Then the two other views' values do not change by a cent, no shown number equals an average made by the page, and with a price of half or twice the size no input of any view changes except the weights of debt and equity and what REQ-2901 names as following from them | You change your growth; only your own bar moves | Test: `tests/test_valuation_views.py`; `web/tests/companies-views.test.tsx` |
| AC-2902 | Given each of the three views chosen in turn / When the lab, every tab, the card, the library and the PDF are drawn / Then every value a share stands with its view's name | You read "From history · Base …" at the top; press another view and the name changes with the figures | Test: `web/tests/companies-views.test.tsx`, `web/e2e/companies-views.spec.ts` |
| AC-2903 | Given the recorded figures of the ten companies / When "From history" is made / Then its values equal SPEC-0027's engine without any value of the owner's to the cent, and its sliders do not move; an old address with a changed number opens as "My judgement" with the same typed numbers, and with SPEC-0027 §4m's sentence where it was made under the earlier path | In "From history" nothing can be moved, and one line says where to change a number | Test: `tests/test_valuation_views.py`, `web/e2e/companies-views.spec.ts` |
| AC-2904 | Given last revenue 1,000, typed averages 1,100, 1,210 and 1,306.8 and growth for ever 3% / When the view is made / Then revenue of years 1 to 3 is the typed figures, and growth is 6.5% in year 4, 5.45% in year 5 and 3.41% in year 10; with only revenue typed the margins equal history's; and for one typed year with a range, growth of 5 / 10 / 15% and margins of 18 / 20 / 22% | You type three years and see them in the forecast table, and the slowing after them | Test: `tests/test_valuation_views.py`, with the figures worked out by hand in §4d |
| AC-2905 | Given no typed figures / When the page is drawn / Then the card shows the list of what to type and the button, and no number; given each fault of "Refused" / When it is typed / Then its sentence appears and the values before it stay | The empty card tells you what to type; no value and no bar | Test: `web/tests/companies-views.test.tsx` |
| AC-2906 | Given typed fiscal years 2027 to 2029 / When the annual report of 2027 is stored / Then 2028 is year 1, the page names 2027 as no longer used, and the typed figures are unchanged | After a new annual report one line says which typed year no longer counts | Test: `tests/test_valuation_views.py` |
| AC-2907 | Given an empty judgement / When the numbers are copied / Then there is no value, no row in the picture, nothing printed and nothing kept as a judgement, also with a reason written; When one number is changed / Then the values appear; When it is put back / Then they disappear; given growth changed to 9.0% and kept, when a new report moves history to 9.0% and it is renewed, then the view still has its value and says so | You press the button: "Nothing is changed yet, so this is not your judgement." Change growth, and your bar appears | Test: `web/tests/companies-views.test.tsx`, `web/e2e/companies-views.spec.ts` |
| AC-2908 | Given a changed growth with the reason `<b>New plant</b>` / When it is kept, opened again and printed / Then the reason is there letter for letter as plain text; given the same numbers kept without a reason, when a reason is added and saved the same day, then a new row holds it and the old row is unchanged; it is in no address, no log and no call to another service | Your sentence stands beside your number, after a reload and in the PDF | Test: `web/tests/companies-views.test.tsx`, `tests/db/test_companies_kept_valuations.py`, `web/e2e/companies-lab-print.spec.ts` |
| AC-2909 | Given the page with one, two and three filled views / When it is drawn at 375 and 1280 wide, light and dark / Then at 375 the picture is above the cards and the cards stand one below the other without sideways scrolling; "Deep analysis: comes later." is one grey line; the price is one line through every row | On your phone: first the picture with the price, then the views | Test: `web/e2e/companies-views.spec.ts`, with pictures for the owner |
| AC-2910 | Given typed figures with source, day, range and number of analysts / When the card is drawn / Then source, day, range, number of analysts and "my source" stand there and the sentence "Analysts' forecasts have on average been too high, and few of them reach beyond three years." letter for letter; given five typed years with growth above the range of similar companies, then REQ-2737's sentence stands beside it, and with three typed years it does not | The card names your source and its day, and always carries the warning | Test: `web/tests/companies-views.test.tsx` |
| AC-2911 | Given the switch off / When a company is valued / Then the path is today's and no view is named; given it on / Then the new path and the views are both there | Not visible as such: both come on the same day | Test: `tests/test_valuation_views.py`, `web/e2e/companies-views.spec.ts` |
| AC-2912 | Given a judgement and typed figures kept, and then a new price and report / When "Renew" is pressed / Then each view has its own comparison whose parts add up to the move of its own Base or Average, and the old row is unchanged | After "Renew": one comparison under each view's name | Test: `tests/test_valuation_renew.py` |

## 6. Success measures and evals

No AI writes or reads anything here, so there is no eval set.

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-2901 | Values shown without the name of their view | 0 | `web/tests/companies-views.test.tsx`, over every place of §4b | Every change |
| M-2902 | "From history" against SPEC-0027's engine, the ten companies | difference 0.00 in all three values | `tests/test_valuation_views.py` | Every change |
| M-2903 | The analysts' path against the numbers worked out by hand | every figure equal at the decimals of §4d | `tests/test_valuation_views.py` | Every change |

## 7. Non-functional requirements

- *Speed:* the three views come from one request; the answer takes no longer than three single valuations do today. Changing one view calculates that view alone.
- *Cost:* none. No new source, no AI call, no new package.
- *Security:* the owner alone reads and writes, by the rules of the kept valuations. Typed text is data: plain text
  everywhere, length held on the server too. The repository is public: no typed figure, reason or source of the owner's goes into code, tests, pictures or logs; the examples are invented.
- *Terms of the source:* typing by hand does not end a site's terms. The form says "A few figures for yourself, with the source named. Do not copy whole tables."

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| Analysts are on average too high | The view looks like the truth because others made it | The fixed sentence, the range, the number of analysts, the same colour as the others |
| The lowest figures of several years may come from different analysts | "Lowest" is a path nobody forecast | The form says "the lowest of each year"; the values are called Lowest and Highest, not Bear and Bull |
| The margin stays at the analysts' last year for ever | A high margin is carried on | Question 1; the forecast table shows every year's margin |
| "On average too high" is not true everywhere | One year ahead 53.3% of the largest fifth of companies did better than the sales forecast | The sentence is the owner's order; the studies support it for smaller companies and, unreviewed, for three years ahead ([[companies-sources]] §14) |
| "Few reach beyond three years" was not measured | A sentence on the page without a measured source | It is the owner's own statement and marked so here |
| The sliders no longer move in "From history" | One press more than today | The line beside them leads straight to "My judgement" |

**Where this text changes an approved one.** From the day this page is live it counts at these points, and nowhere else; the
approved texts are not edited.

| Approved | It says | Here |
|---|---|---|
| SPEC-0027 REQ-2735, REQ-2736, REQ-2758 | the sentences stand beside Bear, Base and Bull | §4a says at which view |
| SPEC-0027 §4m, §4p point 8 | the sliders move in the lab after "Generate" | they move in "My judgement" (§4c) |
| SPEC-0027 §4g, §4l | shown for the valuation | not for "Analysts' forecast" (§4b) |
| SPEC-0027 REQ-2742, §4p point 11; SPEC-0028 REQ-2847, REQ-2857 | the card and the library show one set of Bear, Base and Bull | one line for each kept view (§4f) |
| SPEC-0028 REQ-2846, §4j | one result in a kept row; what makes two rows the same | all filled views; reasons and sources count too (§4f) |
| SPEC-0028 REQ-2860 | the comparison moves one Base | one comparison for each view (§4f) |

The rules of SPEC-0028 named here are in its approved version, which waits as a pull request (#436) and goes live before this page is built.

## 9. Open questions

1. **The margin after the analysts' last year.** The owner decided growth and not the margin. *Written here and
   recommended:* it stays at their last year's margin, as SPEC-0027 holds the margin it has reached. *Other way:* it
   returns in equal steps to the middle of the company's own five years; that mixes two views, and would pull the value back towards "From history".
2. **Sliders only in "My judgement".** *Written here and recommended,* so that "From history" always means the same thing. *Other way:* they
   move everywhere, and the first move changes the name at the top to "My judgement".

## Change history

- 2027-01-02 — first version, on the owner's order of 2027-01-01 (D-794, D-801, D-802).
- 2027-01-02 — one review by a session that did not write it: needs-changes, 8 high and 4 medium findings. All taken: what is kept and compared for each
  view, a judgement that stays when history moves to it, the margin of Lowest and Highest, the missing fact, the state before "Generate", which
  sentence stands where, the table of changed points, one switch, three more criteria. The repaired text was not reviewed a second time (the owner, D-803: no second reading).
