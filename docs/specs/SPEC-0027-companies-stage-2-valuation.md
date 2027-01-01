---
id: SPEC-0027
type: spec
title: Companies, stage 2 — the valuation of ordinary (non-financial) US companies, made when the page is opened — the method recommended by the kind of company, the full working, Bear, Base and Bull beside today's price, what the price implies, sliders and a sensitivity table
status: approved
created: 2026-12-30
updated: 2027-01-01
intent: "[[intent]]"
adrs:
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
  - "[[ADR-0120-valuation-is-calculated-by-python-beside-the-site]]"
related:
  - "[[SPEC-0026-companies-stage-1]]"
  - "[[PLAN-0018-companies-stage-2-valuation]]"
  - "[[companies-sources]]"
  - "[[companies-control-numbers]]"
  - "[[companies-first-comparison]]"
  - "[[fred]]"
  - "[[fred-replacement]]"
  - "[[yahoo-company-data]]"
  - "[[vercel-hobby]]"
---

# SPEC-0027: Companies, stage 2 — the valuation

**A draft for the owner, documents only.** The owner, 2026-12-30: "the specification and the plan of stage 2, the
valuation of ordinary (non-financial) US companies, from the approved intent and my words on valuation there: the
method recommended by the kind of company, the full working, Bear, Base and Bull, today's price beside them, what the
price implies, sliders. Code calculates every number. I want to approve it by 2 January, so that the building starts on
the 3rd or 4th. Give me your open questions with a recommendation each." Nothing is built before `/approve spec 0027`,
`/approve adr 0120` and `/approve plan 0018`.

How to read it: §4 is the list of requirements; §4a to §4j are the finance, one formula at a time, each with its
definition, unit, sign, timing, the source and date of every input and what happens when an input is missing or makes
no sense; §9 holds the owner's answers of 2026-12-30 to the eleven questions, and below them the questions as they
were put. Where a line of §4 still says "question N", it means the owner's answer N of §9.

**Reopened on 2027-01-01 for the rules the owner approved that day** (§9c holds the owner's words): a suggestion for every
input (§4n), the return on new capital after year 10 that falls slowly (§4d, "rule A"), the premium that stays the
source's (§4c, §4g), a figure that a later report gives differently (§4o), and the equity-method investments in
invested capital (§4b). Where §9c and an older line of §9 differ, §9c holds. The text is a draft until
`/approve spec 0027`; by the owner's word nothing of it goes live before he has seen the issue of 3 January.

## 1. Problem and goal

Stage 1 gives the owner a company's figures he can trust. It carries "no view on the price". The owner values
companies for a living and wants, for the company he opens, "a full valuation made on the site … not a stored result":
the method recommended for that kind of company with one sentence of reason, the whole working open to him, three
values per share beside today's price, and what the price itself assumes. He wants to move the main assumptions and
see the value change at once. Every number is calculated by code from the stored figures; no agent calculates one, and
no other method is averaged into the headline (G20; intent §1 "Valuation", §4 "Never, in any stage of Companies").

This specification serves **G20**, and keeps **G15** (code calculates every number; no agent does), **G16** (every
figure shows its source and date) and **G9** (the owner alone) as stage 1 set them; the Compare angle of REQ-2719
falls under **G17** (Compare's rules).

## 2. Users and scenarios

One user: the owner, signed in, on a laptop or a phone.

1. **A steady company.** He opens Microsoft. The Valuation block says "Recommended: DCF on free cash flow to the firm"
   and why, shows Bear, Base and Bull per share, the stored close with its date, the difference in percent, and one
   sentence on what the price implies. He opens "Assumptions" and reads the forecast, the cost of capital, the terminal
   value, the bridge and the value per share, each input with its source and date.
2. **He disagrees with an assumption.** He moves the operating margin from 44% to 40%. The three values, the difference
   and the sensitivity table change within about a second. He reloads the page: the 40% is still there, because it is
   in the address. He presses "back to the suggestion": the rule's values return. Nothing was stored.
3. **A company on weak ground (a bad day for the method).** He opens Boeing: losses in most of the last five years,
   negative book equity. The page still values it, but says in plain words what it stands on: "The margin target is
   not from this company's own history", "The terminal value is 86% of the value", "The synthetic rating is not used:
   operating income is negative". No warning is hidden and no number is dressed up.
4. **The data is missing or stale (a bad day for the data).** The stored close is nine days old, or the 10-year yield
   was not refreshed, or an audit check of the last annual report failed. The page says which, with the date; where a
   fact of the company is missing altogether (its borrowings, its cash), the value is not shown and the page says
   which is missing. An assumption that the company's own history cannot give is the industry's average, marked
   "Weak:" (§4n); a fact is never filled with an average.
5. **A bank.** He opens a bank added in stage 1. No valuation is offered: "comes with the banks' method". A DCF with
   WACC cannot be chosen, by any address.
6. **The calculation cannot be reached.** The connection drops while he moves a slider. The old values are taken away
   and the page says "could not calculate, try again"; an old number is never left standing beside a new assumption.

## 3. Scope

- **In:** the valuation block of a company's page for ordinary US companies that file under US accounting rules
  (stage 1's "ordinary" kind), the ten named ones first; the engine in Python with its checks; the inputs taken from
  the stored figures by written rules; the method recommended by the kind of company; DCF on free cash flow to the
  firm as the headline; peer multiples and the economic-profit reading beside it as checks; Bear, Base and Bull;
  today's stored price, the difference, what the price implies; four sliders; a sensitivity table; warnings; the
  number line of block 1 ("our value beside the price") and the Compare angle "our value against the price", both
  last and first to fall (PLAN-0018). Since 2027-01-01 also: a stand-in for every assumption the company's own
  history cannot give (§4n), and one rule of the reading of quarters, a figure that a later report gives
  differently (§4o), which belongs to stage 1's figures and stands here because the owner approved it with the
  valuation's rules and the valuation's multiples use what it fills.
- **Out, with the reason:**
  - banks, insurers and other financial companies — after stage 2, "with their own method: residual income on tangible
    book, no WACC, no EBITDA" (owner, 2026-12-28);
  - European, UK and Georgian companies and uploaded PDFs — after 12 January (owner, 2026-12-30);
  - residual income on equity and the dividend discount model as methods to choose, and the sum of the parts — named on
    the page as "not in this stage", each with its reason (§4a; question 2);
  - a lease-adjusted valuation (leases as debt) — the plain basis is complete and consistent; a second basis is a
    second valuation to check (§4f; question 4);
  - research and development treated as an investment, a starting stock of tax losses read from the filing, the market
    value of debt, country risk for revenue earned abroad — each named in §4 as a stated limit, none silently assumed;
  - the three sentences and the main risk of block 1, and any text by an AI model — the agents' own small task after
    this one (§10); until then every sentence in the block is a fixed form filled by code;
  - any stored result of a valuation, any probability for a scenario, any average of methods, any advice.

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2701 | The valuation is for the owner alone, as every Companies page (SPEC-0026 REQ-2601): a viewer and a request that is not signed in get "not found" and no number. The calculation reads no database, no figure of a company and no address, and makes no outside call: it is given its inputs and returns its outputs. It answers only a request that carries a fresh proof made by the site's server after the owner check (the mechanism: [[ADR-0120-valuation-is-calculated-by-python-beside-the-site]], point 2); a request with no proof, a wrong one or an old one gets no number. The stored inputs are read through `ownerOnly()` ([[REVIEW]]), and an answer of the calculation is not kept between requests. | G9 | must |
| REQ-2702 | **Code calculates every number.** One engine in Python, with tests, makes every number of the valuation: the base assumptions from the stored figures, the forecast, the cost of capital, the terminal value, the bridge, the values per share, the differences, the implied assumption and the sensitivity table. The site's own code does no arithmetic on a valuation number and does not round one: it prints the text the engine returned. There is one rounding rule, in the engine: the exact decimal value is rounded half away from zero to the digits shown (dollars a share to the cent, percentages to one decimal unless a section says otherwise); a difference or an effect is calculated on the exact values and rounded once, never made from two rounded figures ([[ADR-0120-valuation-is-calculated-by-python-beside-the-site]]). No agent and no AI model gives, changes or rounds a number. | G15, G20 | must |
| REQ-2703 | **Not a stored result.** The valuation is calculated when the owner opens the block and again whenever he changes an assumption. No value per share, no scenario and no result of any kind is ever written to the database; the owner's own inputs are written only when he presses "Save my case", and then the inputs alone (REQ-2729). What is stored otherwise is only what stage 1 stores (figures, measures, closes) plus the new lines of §4h; the sources of the cost of capital that are not ours are kept in one versioned file in the repository with their date and address. The owner's changed assumptions live in the page's address, so a reload or a saved link gives the same values. | G20 | must |
| REQ-2704 | **The kind of company decides the recommended method.** Code puts the company into one kind by the written rule of §4a, marks one method "Recommended" and shows one fixed sentence of reason for that kind. A method is offered only where §4a says it fits; a method that does not fit, or is not built in this stage, is named with its reason and cannot be chosen. A financial company is offered no method in this stage, and a DCF with WACC is refused for it in the engine itself, whatever is asked. | G20 | must |
| REQ-2705 | **The headline comes from the chosen method alone.** Bear, Base and Bull are the output of the one method that is chosen (the recommended one until the owner chooses another). Other methods stand beside it under their own name, each marked "independent" or "shares inputs with …", and are never averaged, weighted or blended into the headline. Where two methods differ, a fixed sentence says from what the difference comes (§4i). | G20 | must |
| REQ-2706 | **The forecast** rests on four drivers the owner knows: revenue growth, operating margin, sales to capital, cost of capital (§4b). Each driver's Base value is made from the company's own stored history by a written rule and is shown with that rule, the years it used and their values. Where the history gives no usable value, a stand-in takes its place by the fixed order of §4n, and the page says so at the field and at the result (REQ-2730); no value comes from an AI model, and no company's price enters a rule. | G20, G15 | must |
| REQ-2707 | **The cost of capital** is built from the risk-free rate, the equity risk premium, beta, the cost of debt, the tax rate and the weights exactly as §4c defines them, and the page shows each of the six with its source, the date of the figure and the date we read it. A source whose terms are not recorded in `docs/domain/` is not used. | G20, G16 | must |
| REQ-2708 | **The terminal value** follows §4d: the suggested growth for ever is the lower of the risk-free rate and 3% (owner, 2026-12-30), and the reinvestment it needs follows from the return on new capital. Its suggestion is the cost of capital, except for a company with at least five yearly returns of its own whose middle is above that cost: there it starts higher and the part above the cost halves every 5 years, with the exceptions §4d names (§4d, rule A; owner, 2027-01-01). The owner can change both (REQ-2723); a growth for ever at or above the cost of capital is refused in words, and one above the lower of the risk-free rate and 3% is allowed with a warning (§4m). The share of the firm's value that the terminal value makes up is shown beside the value, always. | G20 | must |
| REQ-2709 | **The bridge** from the value of the firm to the value of one share follows §4f and is shown line by line with each amount's source and date: non-operating assets added; borrowings with finance leases, preferred shares and non-controlling interests taken off; operating leases counted once; the diluted number of shares with its date; several classes of shares named. The lines add up to the cent. | G20, G16 | must |
| REQ-2710 | **Bear, Base and Bull** follow the rule of §4e: each driver's Bear and Bull value comes from the company's own history by a rule that is shown, or, around a stand-in, by §4n; the owner can change each of the three by itself (REQ-2726). No probability is shown or used, no expected value is made, and the three are shown under their own names whatever order their values come out in (Bull below Base, Bear above Base, any other), with one line of reason chosen by code (§4e). | G20 | must |
| REQ-2711 | **The price and what it implies.** Beside the three values stand the latest stored close with its date and source, and for each value the difference in percent (§4g). One sentence in a fixed form says which value of one driver, the others held at Base, makes our value equal the price; the owner can choose which driver. Where no value of that driver gives the price, the page says so and shows the values at both ends of the range. | G20 | must |
| REQ-2712 | **Sliders.** Revenue growth, operating margin, sales to capital and cost of capital each have a slider on the main view, with the suggestion marked on it and a switch Bear · Base · Bull that says whose sliders they are (§4m, rule 8); every other input is changed under "Assumptions" (REQ-2721 to REQ-2725). After a change every shown number comes from one new calculation; while it runs the old numbers are visibly not current, and when it fails they are removed with one line of reason. | G20 | must |
| REQ-2713 | **Sensitivity.** A table of the Base value per share for five costs of capital against five terminal growth rates (§4g), from the same engine in the same call; the cell nearest the price is marked. | G20 | should |
| REQ-2714 | **Weak ground is shown, never hidden.** Each condition of §4j that holds puts one plain line above the values, with the number that caused it: the share of the terminal value, a negative margin, a short history, a failed audit check of a period the valuation uses, a stand-in for a missing input, an old price or rate, a share count that may be one class of several. A missing input that has no stand-in means no value, with the name of the input. | G20, G16 | must |
| REQ-2715 | **The engine proves itself.** The identities of §4k hold in tests; the worked examples with invented numbers, calculated by hand in this specification, are reproduced to the last shown digit; and for Microsoft, Walmart and Boeing a control calculation, written out step by step from the stored figures by someone who did not write the engine, agrees with the engine to the cent per share. The owner checks the control calculations as he checks the control numbers of stage 1. | G15, G20 | must |
| REQ-2716 | **The page** shows first only: the method with its reason, the three values, the price with its date, the differences, the sentence on what the price implies, the warnings and the four sliders ("The main view stays simple: the four sliders and the three values" — owner, 2026-12-30). At most three lines of warnings stand there, with "N more" for the rest; nothing but the case switch and the four sliders can be changed before "Assumptions" is pressed. Every input with its suggestion, and the whole working (forecast, cost of capital, terminal value, bridge, value per share, sensitivity, the other methods), opens with that one press (§4m, "The main view"), at 375 and at 1280 points wide. It keeps the style of the stage 1 company page and reads on a phone without sideways scrolling of the page. | G20 | must |
| REQ-2717 | **No advice, and no word of a model as a fact.** The block never says cheap, expensive, undervalued, overvalued, buy, sell, hold, upside or target (stage 1's check in code, applied here), every assumption is labelled as an assumption with its rule, and a value is always named "value under these assumptions", never "fair value" or "worth". | G20 | must |
| REQ-2718 | **Peer multiples beside the headline** (§4i): the company's value per share at the median multiple of its confirmed peers, as a check that is independent of the forecast, with the peers and the multiple named. The owner can choose it as the headline; then Bear, Base and Bull are the lower quartile, the median and the upper quartile of the peers' multiple. | G20 | should |
| REQ-2719 | **Block 1's number line and Compare.** Block 1 shows "our value beside the price" as the Base value of the recommended method at the rule's values, calculated on opening; Compare gains the angle "our value against the price" for up to four companies. Both use the same engine and store nothing. | G20, G17 | could |
| REQ-2720 | **A last year far outside the company's own history** (owner, 2026-12-30). When the last fiscal year's revenue growth or operating margin lies far outside what the rule takes from the company's own years — "far outside" exactly as §4l defines it — one fixed sentence above the values says that the rule brings it back to its history and what the value per share would be if the last year held, calculated by the engine as §4l defines "held". The sentence says in words that this is an "as if" figure and not a forecast; the figure is never a scenario and never the headline. | G20, G15 | must |
| REQ-2721 | **(Owner's point 1) The cost of capital, part by part.** Under "Assumptions" the owner can change each part: the risk-free rate, the beta without debt and the debt weight used to put debt back into it, the equity risk premium, the cost of debt or its spread, the tax rate, the weights of debt and equity. Beta, the cost of equity and WACC follow by calculation and cannot be typed. If he sets WACC directly instead — by the main view's slider or its field — that value is used, the parts stay visible, and the page says in the words of §4m (rule 2) that the parts are not used for the cost of capital and what they would give; the value is still carried to the day of the price at the cost of equity of the parts, as Base's is (owner, 2026-12-31). Which value wins in every other case is §4m, rules 1 to 6. | G20, G15 | must |
| REQ-2722 | **(Point 2) The forecast, by slider and year by year.** Growth, margin and sales to capital by slider on the main view, and, inside "Assumptions" under the heading "More detail", a value for each of the ten years of each. A year the owner typed stays as typed when he moves the slider, and is marked "changed by me"; the years around it follow the slider's path as if no year were typed (§4m, rule 7). One year can be cleared by itself. | G20 | must |
| REQ-2723 | **(Point 3) The terminal value:** growth for ever and the return on new capital can each be changed under "Assumptions" (§4d, §4m). | G20 | must |
| REQ-2724 | **(Point 4) The bridge:** cash, long-term investments, debt, the pension deficit, preferred shares, minority interests and the share count can each be replaced by the owner's own amount, marked "changed by me" in the bridge and wherever it feeds. Such an amount changes the bridge only: it is never stored as a figure, never moves the weights of the cost of capital, and never reaches stage 1's pages or the peer check; where it differs from the filing's figure used elsewhere, one line says so (§4m). | G20, G16 | should |
| REQ-2725 | **(Point 5) Beside every input** of §4m's table stand: the suggested value; one short fixed sentence why, filled by code; its source and date; and the owner's own value once he has changed it. One press returns one input to its suggestion; another returns all. No sentence comes from an AI model. | G20, G16 | must |
| REQ-2726 | **(Point 6) Bear, Base and Bull, each by itself.** Every input of §4m's table can be set for one case alone, without touching the other two. Growth, margin and sales to capital, by slider and by year, always belong to one case; every other input is set "for all three" by default or "only for this case", and a case's own value beats the value for all (§4m, rule 8). The engine's interface is so from its first version. The sensitivity table, the implied assumption and the sentence of §4l are those of Base and say so. | G20 | must |
| REQ-2727 | **(Point 7) What the owner cannot do is said at once, in words.** Refused are only the owner's three — growth for ever at or above the cost of capital, weights that do not add up, a beta below zero — and the values for which a formula has no result: sales to capital, the share count or the cost of capital at or below zero, growth at or below −100%, a debt weight for beta of 100% or more, a return on new capital of exactly zero with growth for ever not zero. Each has its own sentence at the input, before any value changes. Everything else is accepted with a warning: a value outside its sensible range, a negative amount in the bridge, a negative spread, a tax rate below zero, a margin at or above 100%, a return on new capital below growth for ever. Nothing is corrected silently or moved to an edge. | G20 | must |
| REQ-2728 | **(Point 8) What each change did.** For every change the page shows what that change alone did to the value per share, in dollars and in percent, against the value at all suggestions; one line for all changes together; and the fixed line that the single effects need not add up (§4m). Every figure is the engine's. | G20, G15 | should |
| REQ-2729 | **(Point 9) "Save my case".** The owner saves his inputs for a company under a name and a date; several for one company; private to him; opened again later and shown beside today's suggestion. Only inputs are stored, never a result; on opening everything is calculated anew with the figures of the day, and the page says which inputs' figures, which price and which rules have changed since. Rows are added, never changed or deleted by the site; a case can be put away; saved cases are kept until the owner says otherwise. A saved case is read only through `ownerOnly()` and never kept between requests. The table is §4m's and is made only with the owner's yes after the security review. | G20, G9 | should |
| REQ-2730 | **A suggestion for every input** (owner, 2027-01-01). For every ordinary company each input of §4m's table has a suggestion, so that Bear, Base and Bull always come out: the company's own figures; where they give no usable value, the row of its confirmed industry group in the source's table; where that is missing, the row of the whole market without financial companies (§4n, with the exact condition for each input). A stand-in carries one fixed sentence that begins "Weak:", at the field and at the result of every case that uses it. Where the company's own sales to capital is above 10, the limit itself, 10, is used with one sentence; that is the company's own figure held at a limit, not a stand-in. A financial company gets no suggestion. A **fact** of the company (borrowings, cash, the share count and the others §4n lists) never gets a stand-in: the field stays empty and says what is missing; the one exception is a missing share count, for which the diluted average of the same fiscal year is used and marked. | G20, G15, G16 | must |
| REQ-2731 | **The premium stays the source's** (owner, 2027-01-01). The equity risk premium in every value is the one the source publishes (§4c). A premium worked out under our own rules is shown only as one line under the sensitivity table, in the form "With a premium worked out under our own rules: …" (§4g); it is never the suggestion, never a slider mark and never in the headline. | G20, G16 | must |
| REQ-2732 | **A figure that a later report gives differently** (owner, 2027-01-01). A quarter that no report gives alone is made by subtraction only when both amounts are read under the same names and come from one generation of reports (§4o). A figure that rests on the assumption that nothing was changed twice within a year is marked so; where only one of the two amounts was changed, the place stays empty and the reason names both amounts. | G15, G16 | must |
| REQ-2733 | **Equity-method investments, every year alike** (owner, 2027-01-01). Where the equity-method amount is not reported in every year the valuation uses, it is taken out of the long-term investments in no year, so that invested capital is measured alike in all years; the value of these investments is still added in the bridge, once (§4b, §4f step 3). | G20, G15 | must |
| REQ-2734 | **The margin half way to the newest year is one line, not a rule** (owner, 2027-01-01). Under the sensitivity table stands one line in the form "With a margin half way to the newest year: …" (§4g); it is never the suggestion, never a slider mark and never in the headline. | G20, G16 | must |
| REQ-2735 | **The page says what its range is worth** (owner, 2027-01-01). Beside Bear, Base and Bull stands one sentence: "The range from Bear to Bull comes from the company's own past, and in most cases it has been too narrow." It stands on the page, on its phone view and in the PDF, wherever the three cases stand together. Where Base's growth or margin is a stand-in (§4n) that sentence would be untrue, and this one stands instead: "Part of this range comes from the industry or the market, not from the company's own past. Ranges made from companies' own past have been too narrow in most cases." Where the growth or the margin of Bear or Bull, a typed year included, is the owner's own, this one stands instead of both: "Part of this range is your own figures. Ranges made from companies' own past have been too narrow in most cases." Where the three values are equal to the cent, no sentence stands. In the first study on the companies of §4b the range held the margin of the next three years in about 25% of the cases; a second session has not yet repeated that one number. It stays until the owner approves another rule for the range (studied since 2027-01-01). | G20, G16 | must |

### 4a. The kind of company and the method

Code decides the kind from stored figures alone, in this order; the first rule that holds wins.

| Kind | The rule | Recommended | The one sentence shown |
|---|---|---|---|
| Financial | stage 1's flag: bank, insurer, other financial | none in this stage | "A bank's debt is its raw material, not its financing, so a cost of all capital has no meaning here; it comes with the banks' method." |
| Short history | fewer than three fiscal years stored | DCF on free cash flow to the firm, with a warning | "There are only N years of figures, so the assumptions below rest on little and should be set by you." |
| Losses or a turn-round | operating income below zero in the last fiscal year, or in two or more of the last five | DCF on free cash flow to the firm | "It earns too little today for a multiple of profit to mean anything; its value rests on the margin it returns to, and only a forecast shows that." |
| Several very different businesses | stage 1 gave it two playbooks (a second business with a quarter of revenue or more) | DCF on free cash flow to the firm, with a warning | "It is valued as one firm; its businesses differ, and the filings' structured data give no figures by segment to value each apart." |
| Steady | everything else | DCF on free cash flow to the firm | "Its value comes from the cash its operations produce for lenders and shareholders together, so that cash is discounted at the cost of all its capital." |

Which methods stand where, in this stage:

| Method | Ordinary company | Why |
|---|---|---|
| DCF on free cash flow to the firm | built; recommended for every ordinary kind | The four drivers describe an ordinary company whatever its debt, and the result does not depend on a dividend policy. |
| Peer multiples | built as a check beside the headline; can be chosen as the headline where at least three confirmed peers have the multiple; a multiple of profit is refused for the kind "Losses" | It is the one check that does not share the forecast. |
| Economic profit (residual income of the whole firm) | built as a reading of the DCF, not a second opinion | On one forecast it must give the DCF's value to the cent (§4k); it shows how much of the value is capital already invested and how much is return above the cost of capital. |
| Residual income on equity | not in this stage; named "comes with the banks' method" | With its own inputs it needs a forecast of debt and of book equity; for several of the ten, book equity is negative or tiny after buybacks (Boeing, Apple), which makes it hard to read. It is the banks' main method and is built for them. The engine's test of it on an invented company is in this stage (§4k). |
| Dividend discount | not in this stage; named with the reason | Most of the ten return cash by buybacks, so dividends alone understate them. It fits a company that pays out nearly all it can as a dividend, and banks; it is built with the banks. |
| Sum of the parts | not in this stage; named with the reason | The SEC's service "carries no figure by segment" ([[companies-first-comparison]], "Segments"). It needs the reader of the filing's own data file, a task of its own. |
| DCF with WACC for a financial company | refused in the engine | The owner's rule: "a bank never gets a DCF with WACC". |

### 4b. The forecast: four drivers, ten years

**Units and periods.** Money is in US dollars as filed, shown in millions; rates are in percent a year. Year 0 is the
last fiscal year stored (question 3); years 1 to 10 are the company's next ten fiscal years; year 11 is the terminal
year.

| Line | Definition | Sign | Inputs and their source |
|---|---|---|---|
| Revenue | Revenue(t) = Revenue(t−1) × (1 + g(t)) | positive | Revenue(0): the stored line `revenue` of year 0, with its filing and date |
| Operating income | EBIT(t) = Revenue(t) × m(t) | may be negative | m(0): stage 1's operating margin of year 0, on operating income as reported: after the whole operating lease cost and after share-based pay, which is never added back |
| Tax on operating income | Tax(t) = max(0, EBIT(t) − losses carried) × τ(t) | positive or zero | τ(1): stage 1's `tax_rate_used` of year 0 (where none is stored: the statutory 21%, marked "Weak:", §4n); it moves in equal steps to the US statutory rate, 21% ([[companies-sources]] §7), in year 10. A forecast loss pays no tax and is carried forward against later operating income |
| Reinvestment | Reinv(t) = (Revenue(t) − Revenue(t−1)) ÷ S | positive when revenue grows; negative when it shrinks (capital is released) | S: sales to capital, below |
| Free cash flow to the firm | FCFF(t) = EBIT(t) − Tax(t) − Reinv(t) | positive = cash left for lenders and shareholders together | — |
| Invested capital | IC(t) = IC(t−1) + Reinv(t) | — | IC(0): stage 1's net operating assets, the plain figure, at the end of year 0, less the long-term investments that the bridge adds as its own line (§4f, step 3), so that they are not both capital of the operations and an asset beside them; the same in every year used for sales to capital. How the equity-method investments inside that line are treated: "Equity-method investments", below |

The four drivers and their Base rule (questions 9 and 10):

**How many values a rule has.** Every rule below takes the newest values of one yearly series, at most five, and
says what it does by the **number of values**, n. Five fiscal years of revenue give only four growth rates, and five
balance sheets only four averages of capital; a fifth needs a sixth year. The job reads the reports of seven years
("five years, and the years their growth needs", `ingest/companies/job.py`), so the sixth year is normally stored,
but that was **not verified** company by company, and a young company has fewer. So:

| n | Bear | Base | Bull |
|---|---|---|---|
| 5 | the second lowest | the median (the third) | the second highest |
| 4 | the lowest | the median (the mean of the two middle values) | the highest |
| 3 | the lowest | the median (the second) | the highest |
| 2 or fewer | none of its own | none of its own: a stand-in takes its place (§4n; owner, 2027-01-01). Until that day: "the owner sets the slider" | none of its own |

The page says which row was used, with the years and their values.

**The middle of five years was tested and stays** for growth, margin and sales to capital (owner, 2027-01-01, §9c, 7).
*The test:* 1,823 US companies, a random draw by a written rule from the SEC's data, without banks, insurers and real
estate trusts; 833 of them have no ticker today; 11,603 standing points from 2011 to 2024. At each point the middle
of five, the newest year, the average of three and the point half way between middle and newest were held against what
the company then did. A second session repeated it with its own
program, got the same numbers, and added the rows for year 7, year 10 and years 6 to 10.
*The result,* as the mean distance from the later figure, in points for the margin:

| Ahead | Middle of five | Half way | Newest year |
|---|---|---|---|
| Margin, average of the next 3 years | 8.21 | 7.56 | 8.34 |
| Margin, year 5 | 10.68 | 10.58 | 11.32 |
| Margin, year 7 | 10.96 | 11.00 | 11.73 |
| Margin, year 10 (1,658 early cases) | 9.44 | 9.53 | 10.30 |
| Margin, average of years 6 to 10 | 8.33 | 8.31 | 9.06 |

Half way is nearer for the margin in the first years, and hardly at all from year 5 on, and a value hangs on those
later years: over five to ten years no rule that looks back was nearer by more than 0.15 of a point. For growth, which
is held for five years, the middle is clearly the nearest over the next three years (10.28 points, against 10.86 for
the average of three, 11.13 half way and 11.99 for the newest year); further out no rule was nearer than the
middle by more than about 0.3 of a point, and the newest year was farther. For sales to capital the
newest year was nearer up to year 5 (0.86 against 0.96) and no longer at year 10 (1.08 against 1.08), but the test had
to use a simpler figure of capital than this specification does (only 15 of 40 yearly values of ten companies lay
within 20% of ours), so it cannot carry a rule. *Limits:* the SEC's service gives each year as last filed, not as
first filed; the cases for year 10 are few and early. What half way would give is shown as one line in Sensitivity (§4g).

- **Revenue growth, g.** The series: the yearly growth rates of revenue. Base, Bear and Bull for years 1 to 5 by the
  table; a value **made by the rule** is held within −5% and +25%, and when the limit was used a warning names the
  history's own value. Years 6 to 10: equal steps from that value to the terminal growth of §4d. When Bear, Base and
  Bull all stand at the same limit, one warning says that the three scenarios do not differ in growth.
- **Operating margin, m.** The series: the yearly operating margins. The target is the Base of the table; the margin
  moves in equal steps from m(0) to the target in year 5 and stays there. If the Base is zero or below, the company's
  own history gives no target. Decided by the owner (2026-12-30, answer 10): the operating
  margin before tax of its industry group, from the page of [[companies-sources]] §8, stands in, with its group,
  number of firms and date and the warning "The margin target is not from this company's own history". That page gives
  a reference, "not a level" (§8): it is the whole group added up. Which of the page's columns is the operating margin
  before tax, not adjusted for research or leases, is read and named in PLAN-0018 T0 — **not verified** today, when
  only the gross-margin column is used by the playbooks. With fewer than three yearly margins, with no group confirmed,
  or with a group whose row is not above zero, the next step of §4n's order stands in (owner, 2027-01-01; until then
  the owner set the slider).
- **Sales to capital, S.** The series: revenue ÷ the average of opening and closing invested capital of the year
  (net operating assets, plain, as in the table above). It says how many dollars of new revenue one dollar of new
  capital brings. **Decided by the owner on 2027-01-01, in place of answer 10** (which showed no value and let the
  owner set the slider, "because no such table has been read"; the table has been read since): (1) fewer than three
  yearly values, or a Base at or below zero (invested capital negative, as where customers pay in advance): the
  industry's figure stands in by §4n; (2) a Base **above 10**: the limit itself, 10, is used in Bear, Base and Bull,
  with the sentence "This company's own sales to capital is {x}, above the rule's limit of 10; 10 is used." It is
  the company's own figure held at a limit, not a stand-in, and carries no "Weak:". The owner's reason: "otherwise 9.9
  keeps 9.9 and 10.1 falls to 3.62". By hand: own yearly values 1,104.56, 52.03, 39.13, 16.98 and 9.78 have the
  middle 39.13, so 10 is used; own values 9.1, 9.9 and 12.0 have the middle 9.9, which is used as it is. The return on
  invested capital this implies in year 10, EBIT(10) × (1 − τ(10)) ÷ IC(9), is shown beside the forecast so that an S
  that is too kind is seen.
- **Cost of capital.** §4c. One rate for all years and for the terminal value.

**The limits bind only the rule.** −5% to +25% is where a value made by the rule is held. What the owner may set by a
slider, a number field or the address has its own, wider range: growth −20% to +60%; target margin −30% to +70%;
sales to capital 0.2 to 20; cost of capital 3% to 20%; terminal growth and the return on new capital within the
limits of §4d. These are the **sensible ranges** of §4m: by the owner's
word of 2026-12-30 a value outside one is allowed, with a warning, and only the hard refusals of §4m refuse; nothing
is ever moved to an edge.

**Gains outside the business** (Alphabet and Amazon in 2026: income before tax far above operating income, from
unrealised gains on shares of private companies; the comparison with print of 2026-12-30). Checked driver by driver,
so that a gain that will not repeat is never valued as profit: (1) the margin is on operating income, which holds
none of these gains at Alphabet and Amazon — **but a gain can stand inside operating income**: Boeing's operating
income of 2025 includes "Gain on dispositions, net" of 9,672 ([[companies-control-numbers]], Boeing, "Oddities").
So, always and whatever its size: where stage 1 holds a gain or loss on disposals (its lines for a gain on assets
and on a business) and the filing's own sum shows it as a part of operating income, the valuation uses **operating
income without it** in five places — the margin of year 0, the series of yearly margins behind Bear, Base and Bull,
the test of the kind "Losses" (§4a), the interest cover of §4c, and the return on invested capital shown beside the
forecast. One sentence above the forecast says so with the amount: "Operating income of {year} holds a gain of
{amount} on disposals; the valuation uses {x} without it." The reported figure stays shown beside it, with its
filing. Whether the line is inside operating income is read from the filing's sum by PLAN-0018 T2 and proved on
Boeing; where it cannot be told, the reported figure is used and a warning names the gain; (2) invested capital and sales to capital leave the investments themselves out, and the
bridge adds them once, at the amount on the balance sheet (§4f, step 3) — where that line is not proven they stay in
capital and are not added, with the warning of step 3; (3) the tax rate is the one driver they could reach, because
the year's effective rate is tax on all profit ÷ all profit. No new rule is made for it: τ(1) stays stage 1's
`tax_rate_used`, whose own rule takes the statutory 21% when a named one-off moves the year's rate by more than five
points, and the page shows that rule's reason beside the rate. What it gives for Alphabet and Amazon is proved in
PLAN-0018 T2 and written into the control document; (4) of the checks beside the headline, price to earnings is on
net income and does hold such gains: where stage 1 names a one-off for the year, the line of that check names it
with its amount, and the two enterprise-value multiples are not touched.

**Equity-method investments** (shares in companies that the company does not control and counts at its part of
their profit). They stand inside the long-term investments. Where their income stands inside operating income, or
the filing's sum does not tell, the rule so far kept them in invested capital and let the bridge add the long-term
investments without them; where the income is proven outside operating income, the whole line leaves capital and
is added in the bridge. The first way needs their amount at every balance sheet in use. **The owner, 2027-01-01:
"where the equity-method amount is not reported in every year, it is taken out in no year, so that all years are
measured alike. The value of these investments is still added in the bridge, once."** So, for every company:

- *"Every year"* means the balance sheets in use: those behind the newest five yearly values of sales to capital
  and of the return on capital (§4d), which are the five fiscal years and the one before them, six balance sheets;
  fewer where fewer are stored.
- *The amount is reported in every one of them:* nothing changes, in either of the two earlier cases. Where the
  income is **proven outside** operating income, the whole line still leaves capital in every year and is still
  added in the bridge. Where it is inside or cannot be told, in each year invested capital = net operating assets
  − (long-term investments − equity-method investments), and step 3 of the bridge adds year 0's long-term
  investments less its equity-method investments. The owner's rule concerns only years that are not reported.
- *When the rule switches back:* as soon as every balance sheet in use has the amount. A company that begins to
  report it in one year returns to the earlier measure when the sixth balance sheet with an amount is stored
  (Microsoft, whose first is of fiscal 2024: with the report of fiscal 2029); its sales to capital then moves once,
  and the sentence on the page leaves.
- *The amount is missing in any of them:* it is separated in **none**, year 0 and the bridge included. In every
  year in use invested capital = net operating assets − the whole line of long-term investments, and step 3 adds
  the whole line of year 0, once, the equity-method investments inside it included. One sentence stands at sales
  to capital and at step 3: "Equity-method investments are not reported for {years}, so no year separates them:
  they are outside invested capital in every year and inside the long-term investments that the bridge adds." A
  missing amount is never read as nil.
- **Two things this rule does not know, said on the page under "Assumptions".** (1) A company that truly held
  none in a year looks the same as one that did not report the amount, and is treated the same; for its years with
  an amount, sales to capital then comes out a little higher than with the amount left in. (2) The SEC's answer
  does not prove that the income from these investments lies outside operating income. If it lies inside, the
  forecast values that income and the bridge adds the investment: the amount of year 0 is counted twice. The
  sentence above then goes on: "Whether their income is inside operating income cannot be told; if it is, {amount}
  is counted twice, about {x} dollars a share."

*Microsoft, from the SEC's answers of 31 December 2026* (a worked example; the control document repeats it from
the stored figures). The equity-method amount is given for fiscal 2024, 2025 and 2026 only (6,000, 6,000 and
12,000 million dollars), so it is missing in three of the six balance sheets and is separated in none. Yearly
sales to capital, fiscal 2022 to 2026: 2.02, 1.58, 1.21, 0.97, 0.87; Bear, Base and Bull all use the middle, 1.21.
Before this rule only two years could be made alike (0.95 and 0.85) and the industry's 1.54 stood in. The bridge
adds the whole 36,348 million in place of 24,348; if the income were inside operating income, the 12,000 would be
counted twice, about 1.70 dollars a share. Microsoft now has five yearly returns on capital (74.0, 53.3, 44.0,
36.5 and 33.0%), so rule A of §4d can be asked of it.

By hand, invented: net operating assets 900, 1,000 and 1,100 at three year ends, long-term investments 200, 220 and
240, revenue 1,500 and 1,650 in the two later years. With equity-method amounts of 40, 50 and 60 reported: capital
740, 830 and 920; sales to capital 1,500 ÷ 785 = 1.91 and 1,650 ÷ 875 = 1.89; the bridge adds 240 − 60 = 180. With
the first year's amount not reported: capital 700, 780 and 860; sales to capital 1,500 ÷ 740 = 2.03 and 1,650 ÷ 820
= 2.01; the bridge adds 240. Mixing the two (700, then 830 and 920) would give 1.96 and 1.89 and is what the rule
forbids.

**Stated limits, shown with the working under "Assumptions":** research and development stays an expense; losses carried forward at
the start are taken as zero because no stored line gives them, and the 80% limit of US law on their use is not
modelled (not read); the forecast is in nominal dollars.

### 4c. The cost of capital

WACC = E ÷ (D + E) × kₑ + D ÷ (D + E) × k_d × (1 − τ_m), in percent a year, for cash flows after tax in nominal
dollars.

| Input | Definition | Source, with its terms | When missing or meaningless |
|---|---|---|---|
| Risk-free rate, r_f | The yield of the 10-year US Treasury note at constant maturity, the latest stored value on or before the day of the price | **Decided by the owner, 2026-12-30 (answer 6):** "Move this one series, the 10-year yield, to the Board's own file now. This is my word on D-703 for this series only." The source is the Federal Reserve Board's own file of its H.15 release ([[fred-replacement]] §7: the Board's terms allow copying with the Board cited; the yields themselves are the U.S. Treasury's). The stored series keeps its id, `DGS10`, so the valuation reads it through the registry as before and asks FRED for nothing. The move itself is a task of its own (branch `ten-year-yield-board`), not of this specification; the valuation is not shown with this rate before the stored row's source is the Board. The page credits "Source: U.S. Treasury via Federal Reserve H.15" | Older than seven days: a warning with its date. No stored value: no valuation, "the risk-free rate is missing"; the owner may type one, marked "typed by you" |
| Equity risk premium, ERP | The implied premium of US shares over the Treasury rate | **Decided by the owner, 2026-12-30 (answer 7).** Aswath Damodaran's implied premium ("Trailing 12 month, with adjusted payout"), printed on his home page; on 2026-12-30 it read "Implied ERP on December 1, 2026 = 4.62 %", solved "with the US treasury rate of 4.96% used as the riskfree rate". A premium is only meaningful with the rate it was solved against, so the versioned file of REQ-2703 keeps five things: the premium, **its day** (1 December), **the rate it was solved against** (4.96%), **which of the source's two bases** it is (the Treasury rate as it stands, 4.62% over 4.96%; or his rate net of the US default spread, 4.84% over 4.74% — we use the first, because our risk-free rate is the Treasury yield as it stands), and the address and day read. Both add up to the same implied return on shares, 9.58%. The page shows the premium with its day and its rate beside today's risk-free rate. His terms ([[companies-sources]] §8 and §9): an open site, the source named, not sold. Changed by a pull request, at most monthly | Today's risk-free rate differs from the premium's own rate by more than 0.50 percentage point: a warning with both rates and with the cost of equity as it would be if the implied return of 9.58% were held instead. Older than 45 days: a warning. Absent: no valuation |
| Beta, β | β = β_u × (1 + (1 − τ_m) × D ÷ E), where β_u is the unlevered beta of the company's industry group | **Decided by the owner (answer 8):** "Betas by Sector (US)", column "Unlevered beta corrected for cash", data "as of January 2026" ([[companies-sources]] §9), by the one group the owner has confirmed for the company. Code proposes the group that `ingest/companies/industries.json` names for the company's industry code; PLAN-0018 T0 records a proposal for each of the ten, which the owner confirms or changes | No group, or several groups, named for the company's code and none confirmed: the beta of the whole market without financial companies, from the same table (0.90 in January 2026), with "Weak: no industry is confirmed for this company, so this is the average of the market." (§4n; owner, 2027-01-01. Until then: no valuation.) A group that is proposed and not confirmed is still never used. The owner can pick a group on the page or type a beta. Two playbooks: the confirmed group of the first, with a warning |
| Cost of equity, kₑ | kₑ = r_f + β × ERP | from the three above | — |
| Cost of debt before tax, k_d | k_d = r_f + the default spread of the synthetic rating that the table gives for the company's interest cover (operating income ÷ interest expense of year 0, stage 1's `cover`) | **Decided by the owner (answer 8):** the table "Ratings, Interest Coverage Ratios and Default Spread", part "For large non-financial service firms", data "as of January 2026" ([[companies-sources]] §9); for example a cover above 8.5 gives Aaa/AAA and 0.40%. Where "large" ends the page does not say (**not verified**); the page names which part was used | Operating income zero or below: the table would say "D" for a company that is merely in a bad year, so it is not used. The stand-in is the **higher** of (a) the effective rate, interest expense ÷ average borrowings of year 0, and (b) the risk-free rate plus the table's spread for Baa2/BBB (1.11% in January 2026): old cheap debt can make (a) fall below the risk-free rate, and no company borrows below it. The page says which of the two was used. Borrowings but no stored interest line: (b), with a warning. No borrowings: D = 0 and k_d is not needed |
| Tax rate for the interest shield, τ_m | The US statutory rate, 21% | [[companies-sources]] §7, read 2026-12-29; federal only, state taxes are not in it | — |
| E | The market value of the shares: stage 1's `market_value` (the stored close × the count of shares, with stage 1's rule against one class passing for the whole company) | Closes: the site's stored closes ([[yahoo-company-data]]: an unofficial service, personal use; the page is the owner's alone). Shares: the filing's cover | Empty market value: the diluted weighted average shares of the latest report × the close stands in, with the warning of §4f. On purpose the **newest** report and not year 0's: E is the market value on the day of the price, while step 10 of §4f divides the equity of the balance-sheet day and takes year 0's count; the two are kept apart |
| D | Borrowings with finance leases at the end of year 0, at book value (stage 1's `borrowings`) | the stored line, with its filing | Book value stands for market value: a stated limit. Operating lease liabilities are **not** in D (§4f) |

**The premium stays the source's** (owner, 2027-01-01: "The premium of the source stays. With B our values would
follow the index, and that is fitting to the market's price."). The source solves its premium with assumptions of
its own about the return on new money, which are not those of §4d; a premium solved under our rules is therefore
shown, as one line under the sensitivity table and nowhere else (§4g). It is no rule and enters no value.

A cost of capital at or below the growth for ever is refused in words; within one percentage point of it, a warning
(§4m). Preferred shares and non-controlling interests are not in the weights; they are in the bridge.

A hand example with invented numbers: r_f 4.50%, ERP 4.60%, β_u 0.90, D ÷ E 0.25, τ_m 21%, spread 0.89%. Then
β = 0.90 × (1 + 0.79 × 0.25) = 1.0778; kₑ = 4.50% + 1.0778 × 4.60% = 9.46%; k_d = 5.39%; E ÷ (D + E) = 0.80;
WACC = 0.80 × 9.458% + 0.20 × 5.39% × 0.79 = 8.42%.

### 4d. The terminal value

At the end of year 10 the firm is taken to grow for ever at g_T, investing what that growth needs at a return R on
new capital:

- NOPAT(11) = EBIT(10) × (1 + g_T) × (1 − τ_T), where τ_T is the tax rate of the terminal year: the US statutory
  rate, 21%, in a real valuation (the rate year 10 has reached); the hand examples of §4k name their own τ_T. Losses
  still carried at the end of year 10 are not used in the terminal year: a stated limit, with a warning when any are
  left.
- FCFF(11) = NOPAT(11) × (1 − g_T ÷ R)
- TV(10) = FCFF(11) ÷ (WACC − g_T), in dollars at the end of year 10.

**Base (the owner, 2026-12-30: "growth for ever is the lower of the risk-free rate and 3%, not the risk-free rate
itself; new investment earns the cost of capital"):** g_T = the lower of the risk-free rate of §4c and 3.00%; R =
WACC, which says that new investment after year 10 earns exactly its cost — since 2027-01-01 for every company
that rule A, below, does not reach; what this paragraph says of R = WACC holds for those. By hand: a risk-free rate of 4.96% gives
g_T = 3.00%; one of 2.40% gives g_T = 2.40%, and then one line under the terminal value says "Growth for ever is held
at the risk-free rate, 2.40%, which is below 3%". The same g_T is where the growth of years 6 to 10 steps to (§4b),
where the field under "Assumptions" stands until the owner moves it, and the highest column of the sensitivity table
(§4g). Then the formula becomes exactly TV(10) = EBIT(10) × (1 + g_T) × (1 − τ_T) ÷ WACC: growth
after year 11 adds and destroys nothing. The Base value still moves a little with g_T, in two ways that are not
value from growth: year 11's profit is (1 + g_T) times year 10's, and the growth of years 6 to 10 steps toward g_T.
**Limits.** By the owner's word of 2026-12-30 ("What I cannot do is said at once … A value outside a sensible range
is allowed, with a warning") the limits of this paragraph bind the **suggestion** and are the sensible range of the
owner's own value; what is refused outright is only what §4m lists: growth for ever at or above the cost of capital,
and a return on new capital of exactly zero while growth for ever is not zero (g ÷ R has no result). In the
suggestion: g_T is the lower of the risk-free rate and 3%; R is the cost of capital. The sensible range of g_T is
−2% to the lower of the risk-free rate and 3%. A value of the owner's with WACC − g_T under one percentage point,
with g_T outside that range, or with R below g_T, gets its warning; nothing is silently moved.

**Rule A: a proven return falls slowly** (owner, 2027-01-01: "A: YES, with at least five years of own returns and
an upper limit", and "YES: 30 % as the upper limit for A"). A company that has earned more than its cost of capital
for years does not lose that on one day. So, in the suggestion:

1. *The yearly return on capital* of a past fiscal year = operating income as the valuation uses it (§4b, without
   a gain on disposals) × (1 − that year's `tax_rate_used`) ÷ the average of opening and closing invested capital
   (§4b). A year has no value where a part is missing or that average is at or below zero. The series is the
   newest unbroken run of such values, at most five.
2. *Who qualifies,* case by case: the series has **five** values, and their middle (the third) is above the cost
   of capital in use in that case, and growth for ever in that case is not below zero. With four values or fewer,
   or a middle at or below the cost, or growth for ever below zero: R = the cost of capital, exactly as before.
   (With growth for ever below zero the firm takes capital out, and a higher return on it would *lower* the value;
   the rule is about new investment, so it is not used there. §9a, point 3.) **A jump by design:** a company with
   four returns gets nothing of the rule and with its fifth gets all of it; in the study of 2027-01-01 the rule was
   worth about 6% to a company like Walmart (its Base about 40.25 without and 42.77 with). The page says how many
   returns a company has (§4m).
3. *The start,* R₀ = the lowest of three: that middle; the return the forecast itself shows in year 10, EBIT(10) ×
   (1 − τ(10)) ÷ IC(9), of that case; and **30%**. Where IC(9), the capital at the start of year 10, is at or
   below zero, that return does not exist and is left out: R₀ is the lower of the other two, and the field's
   sentence says so. If R₀ comes out at or below the cost of capital (the forecast's year 10 earns no more than its
   cost), the rule is not used and R = the cost of capital: a return never starts below its cost and rises.
4. *The fall.* In year 10 + k (k = 1, 2, 3, …) new capital earns R(k) = WACC + (R₀ − WACC) × 0.5^((k − 1) ÷ 5).
   In words: year 11, the first year after the forecast, earns R₀ itself; year 16 earns the cost plus half of the
   part above it; year 21 the cost plus a quarter; and so on, the part above the cost halving every 5 years.
5. *The terminal value.* Profit still grows at g_T for ever: NOPAT(10 + k) = NOPAT(11) × (1 + g_T)^(k − 1), and
   FCFF(10 + k) = NOPAT(10 + k) × (1 − g_T ÷ R(k)). No closed form exists, so it is a sum:
   TV(10) = Σ, k = 1 to 200, of FCFF(10 + k) ÷ (1 + WACC)^k, plus the rest after year 210, where the return is
   taken as the cost itself: NOPAT(11) × (1 + g_T)^200 ÷ WACC ÷ (1 + WACC)^200. (After 200 years the part above the
   cost is one part in a million million of what it was.) TV(10) is then discounted as before (§4e). Growth for ever, its
   suggestion, its refusal at or above the cost of capital and its warnings are unchanged; R(k) is always above the
   cost and so above g_T. The same sum with R₀ = WACC gives NOPAT(11) ÷ WACC exactly (identity 14).

**Three judgements, not measurements:** the 5 years of the halving, the 30%, and the five years of history asked
for. What was read, with address and page, stands in [[companies-sources]] §12. In short: two texts of the
premium's own source say that a return above the cost fades slowly and not on one day, and neither names a speed,
so the 5 years are ours. One working paper finds that the best tenth of US companies earn about 30% on capital
when bought businesses are counted at their full price; we take that as a limit because we judge that a higher
measured return mostly shows a company that holds almost no capital; no source read names the highest return a
large company kept for ten years. In the study of 2027-01-01 the limit moved a value by 1 to 2% between 25% and
40%, and the halving time by about 3% either way between 2 and 10 years.

**How it goes with everything else.**

- *The owner's own "Return on new capital"* (`return_new_capital`, §4m): once he sets it, his value is R in every
  year after year 10, for ever, by the formula at the top of this section; nothing falls. The field's suggestion is
  R₀, with its sentence (§4m).
- *Bear, Base and Bull:* each case has its own cost of capital in use and its own forecast, so each has its own
  test, its own R₀ and its own terminal value. One case can qualify and another not; the page says so per case.
- *The cost of capital set directly* (§4m, rule 2) is "the cost of capital in use" in points 2 to 5.
- *The sensitivity table* (§4g): **each cell is a whole run of its own**, with that cell's cost set directly and
  that cell's growth for ever; the test, R₀ (the forecast's year 10 moves with the growth of years 6 to 10) and the
  fall are made anew in each. So typing a cell's cost and growth gives the cell's value to the cent, and the cell
  at Base's cost and Base's growth is the Base value.
- *What the price implies* (§4g) and *the "as if" runs* (§4l): each tried value is one whole run, with R₀ made anew
  from that run's year 10. The implied driver put back gives the price (identity 7).
- *Economic profit* (§4i): the terminal part is TV(10) − IC(10), with this TV(10); the two methods agree as before
  (identity 2).
- *A sentence that says new investment earns only its cost,* wherever the page has one (the field's "why", a line
  that calls Base careful for that reason), is shown only for a case in which that is so.

**By hand,** on the second example of §4k (three forecast years; WACC 9%, g_T 3%, NOPAT of the terminal year
205.6395; the forecast's last year earns 199.65 ÷ 605 = 33.0%):

- *(A1) five own returns of 12, 18, 21, 24 and 40%:* the middle, 21%, is above 9%; R₀ = the lowest of 21%, 33.0%
  and 30% = 21%. The first year after the forecast earns R(1) = 21%; R(2) = 9% + 12% × 0.870551 = 19.4466%;
  R(3) = 9% + 12% × 0.757858 = 18.0943%. Those three years: NOPAT 205.640, 211.809, 218.163; reinvestment 29.377,
  32.675, 36.171; free cash flow 176.262, 179.133, 181.992; present values 161.709, 150.773, 140.531. The 200 years
  add up to 2,555.665 and the rest is 0.028: TV = **2,555.693**, present value 1,973.464; value of the operating
  assets 2,292.890 at year end and 2,393.848 mid-year; **20.44** a share. By economic profit: 500 + 333.315 (the
  present value of 120.0, 132.0 and 145.2) + (2,555.693 − 665.5) × 0.772183 = 2,292.890.
- *(A2) the middle is 52%:* R₀ = 30%, the limit; R(1) = 30%, R(2) = 27.2816%, R(3) = 24.9150%. TV =
  **2,653.355**; **21.23** a share.
- *(A3) the middle is 8%, or only four returns exist:* the rule is not used; R = 9%; TV = 205.6395 ÷ 9% =
  **2,284.883**; **18.26** a share.
- *(A4) the owner types a return of 12%:* the example as it stands in §4k, TV 2,570.494 and **20.56**, whatever the
  history; typed 21% it is 2,937.707 and **23.52**, against 20.44 when 21% is only the start.

**The share shown:** PV(TV) ÷ the value of the operating assets, in percent, beside the value. Above 75% it is a
warning (§4j).

### 4e. Discounting, and Bear, Base and Bull

**Timing (question 3).** Cash flows arrive through the year, so each is discounted from the middle of its year, and
everything is first valued at the balance-sheet day of year 0:

- PV of FCFF(t) = FCFF(t) ÷ (1 + WACC)^(t − 0.5), t = 1 … 10
- PV of TV = TV(10) ÷ (1 + WACC)^(10 − 0.5) (the terminal cash flows also arrive mid-year, so the same half year)
- Value of the operating assets at the balance-sheet day = the sum of both.

With year-end timing instead (a setting, not the Base) the exponents are t and 10. The two differ by exactly the
factor (1 + WACC)^0.5 (§4k).

**Bear, Base and Bull** move two drivers, by the company's own history:

| Driver | Bear | Base | Bull |
|---|---|---|---|
| Revenue growth, years 1 to 5 | by the table of §4b, on the yearly growth rates | its Base | its Bull |
| Target operating margin | by the table of §4b, on the yearly margins | its Base | its Bull |
| Sales to capital, cost of capital, terminal growth | as Base | the rules above | as Base |
| Return on new capital after year 10 | the rule of §4d asked of Bear's own forecast and cost | §4d | the rule of §4d asked of Bull's own forecast and cost |

Around a **stand-in** (§4n) Bear and Bull cannot come from the table of §4b; §4n says where they lie.

Which values Bear and Bull take depends on the number of values, exactly as the table of §4b says (five: second
lowest and second highest; three or four: lowest and highest; fewer: none of its own, and the stand-in of §4n with its sentence). The limits of §4b
apply to all three. In the suggestion the cost of capital is not moved between scenarios (the owner may set any input
for one case alone: §4m, rule 8): the scenarios are about the business, and the
effect of the rate is what the sensitivity table shows. **No probability** is attached to a scenario and no weighted
or expected value is made.

**When the values do not come out in the order Bear, Base, Bull** — Bull below Base, Bear above Base, or any other
order — they are shown under their own names, never sorted, with one line of reason that code chooses by a test, in
this order: (1) the margin is below zero in one of years 1 to 5 of the scenario with more growth: "More revenue at a
loss costs cash, so faster growth lowers the value here"; (2) the return on new capital in the growth years, S × m ×
(1 − τ) with that scenario's target margin, is below the cost of capital: "Each new dollar of capital earns X%
against a cost of Y%, so faster growth lowers the value here"; (3) neither: "The values follow the assumptions above;
the forecast under Assumptions shows year by year where they part." (REQ-2710)

### 4f. The bridge: from the firm to one share

All amounts at the balance-sheet day of year 0, in dollars; each line shows its stored source and date.

| Step | Line | Sign | Source and rule |
|---|---|---|---|
| 1 | Value of the operating assets | + | §4e |
| 2 | Cash and short-term investments | + | stage 1's `cash_and_investments` |
| 3 | Long-term marketable securities and other investments that are not part of operations | + | **a new line** (§4h). Not proven for a company: counted as nothing, with the warning "long-term investments are not counted". With or without the equity-method investments inside the line: §4b, "Equity-method investments" — where their amount is missing in any year in use, the whole line is added, once |
| 4 | Borrowings with finance leases | − | stage 1's `borrowings`, at book value |
| 5 | Operating lease liabilities | **not taken off** | Under US rules the whole operating lease cost is inside operating expenses, so the cash flows of §4b have already paid the leases; taking the liability off as debt too would count it twice. The line is shown with its amount and these words. This is the "plain" basis of the owner's rule of 2026-12-29 ("Never mix the two"): operating income after the full lease cost, lease liabilities out of invested capital, out of D and out of the bridge. Finance leases are debt in all three places (question 4) |
| 6 | Pension and other retirement deficits | − | **a new line** (§4h), at the amount on the balance sheet, no tax effect taken. Not proven: not taken off, with a warning |
| 7 | Preferred shares | − | at their liquidation preference where the filing gives it, else at their carrying amount; preferred shares that stand **inside** the equity are taken off as well (Alphabet's convertible preferred shares of 18,023 million at 30 September 2026, Procter & Gamble's 756: the comparison with print of 2026-12-30); a conversion into common shares is not modelled (a stated limit). **Where the SEC's service gives no amount** — Boeing's case: it owes the holders 5,750 million and the service carries only the dividends — the amount is read, in this order (owner, 2026-12-30, answer 5): (1) from the annual report's own data file, which carries Boeing's 5,750 under the standard name `PreferredStockLiquidationPreferenceValue` ([[companies-first-comparison]], "The proof of 2026-12-30"; the reader is `ingest/companies/segments.py`), shown with that file as its source like any figure; (2) only if that file has no such amount, typed from the printed report into the versioned file of REQ-2703 with the report, its page and the day read, shown as "typed from print"; (3) neither: no value per share, "the amount of the preferred shares is missing" (stage 1's rule for enterprise value) |
| 8 | Non-controlling interests, redeemable ones too | − | at book value, because their market value is not known: a stated limit |
| 9 | **Value of the equity of the common shareholders, at the balance-sheet day** | = | the lines above add up to the cent |
| 10 | Diluted shares **of the balance-sheet day** | ÷ | The count of shares outstanding on the cover of the annual report of year 0 — the count nearest the balance-sheet day, by stage 1's rule against one class passing for all — × (diluted weighted average ÷ basic weighted average of that same report). **Not the newest count:** the equity of step 9 is the equity of that day, and shares bought back since were paid for with cash that step 2 still holds, so dividing by a later, smaller count would count the buyback twice (equity 1,000 and 100 shares; 5 shares bought later at 10 for 50: the right value is 950 ÷ 95 = 10.00 = 1,000 ÷ 100, and 1,000 ÷ 95 = 10.53 is wrong; identity 11 of §4k). **Two new lines** (§4h): today's line takes the basic average first. This takes the company's own count of the effect of options and share awards; share-based pay stays a cost in the margin for awards still to come, and is never added back, so existing awards (through the count) and future awards (through the cost) are each counted once. In a year of loss a company reports no dilution: a warning. The date of the count is shown |
| 11 | Value per share at the balance-sheet day | = | step 9 ÷ step 10 |
| 12 | **Value per share on the day of the price** | = | step 11 × (1 + kₑ)^(days ÷ 365), days = from the balance-sheet day to the day of the stored close; kₑ is the cost of equity of the parts also when the owner has set the cost of capital directly (§4m, rule 2; owner, 2026-12-31); only where a part is missing, so that there is no kₑ, does the rate set directly stand in its place. Dividends paid in between are not taken off, which leaves the value too high by about those dividends per share: a stated limit, and the line shows year 0's dividends per share so that its size can be judged. **A share split after the balance-sheet day:** the price is after the split and the count of step 10 is before it. Small splits must be caught too (3-for-2 is 1.5, and 1.47 after buybacks; 5-for-4 is 1.25). So: when the newest cover count differs from the count of step 10 by more than 5% either way, a warning shows both counts and their days; when it is more than 1.2 times that count, or less than that count ÷ 1.2, no value per share is shown: "the number of shares changed by a factor of N after the balance-sheet day (a split, or a very large issue)", with both counts and their days, until the owner sets the share count himself (`share_count` of §4m, marked "changed by me") or the next annual report arrives |

**Several classes of shares** (Alphabet, Meta). The value per share is the equity value divided by the shares of all
classes together, which is right only where every class has the same right to profits; the page names the class
whose price it shows. Stage 1's rule refuses a cover count that may be one class; then the diluted weighted average of
year 0's annual report stands in, with the warning "the share count is an average of the period, not the count of a day".
Neither company has been loaded yet: **not verified** ([[companies-first-comparison]]).

**A share count that is not stored** (owner, 2027-01-01: "The diluted average of the same year for a missing share
count is allowed, because it is the company's own figure"). Where no count of the cover, and no other dated count,
is stored for a fiscal year — not only where stage 1 refused one — the diluted weighted average number of shares
of **that same fiscal year** is used in its place: in step 10, for year 0 (with no further dilution ratio, it is
diluted already), and in the company's own multiples of each past year. E of §4c keeps its own rule, the newest
report's diluted average, because it is of the day of the price. It is put across a later split as every
count is. Each place says so in one sentence: "No share count is stored for {year}; this is the diluted average
of that year, the company's own figure." A stored count always wins, and the two are never mixed without the
mark. Where the diluted average is missing too, the place stays empty (§4n, "Facts"). By hand: equity 1,000 at the
balance-sheet day, no count on the cover, a diluted average of 102 for the year: 1,000 ÷ 102 = 9.80 a share, marked;
with a cover count of 100 and a ratio of 1.02 stored it would be the same 102 and carry no mark.

### 4g. The price, what it implies, and the sensitivity table

- **The price:** the latest stored close of the company's ticker, with its date and source. Older than five business
  days: a warning. No stored close: the values are shown without a price, and the differences and the implied
  assumption say "no stored price".
- **The difference:** (value per share ÷ price − 1) × 100, in percent with one decimal, for each of Bear, Base and
  Bull; a positive sign means our value is above the price. It is named "difference from the price".
- **What the price implies:** the engine looks for the value of one driver — revenue growth of years 1 to 5 (the
  default) or the target margin — that makes the Base value per share equal the price, every other driver at Base.
  It searches the whole range the owner himself may set (§4b: growth −20% to +60%, margin −30% to +70%; the rule's
  own limits of −5% and +25% do not bind the search), in steps of a tenth of a point and then to within half a cent of
  the price. Three fixed forms, one for each outcome. **One solution:** "At 412.30 dollars the price equals our value
  if revenue grows 14.2% a year for five years, the other assumptions unchanged; the Base assumption is 11.0%."
  **None:** "No growth rate between −20% and +60% gives today's price with the other assumptions at Base", with the
  values per share at both ends. **More than one:** "Two growth rates give today's price with the other assumptions at
  Base: 3.1% and 41.0%. Between them our value is above (or below) the price", every solution named, lowest first,
  none preferred.
- **The sensitivity table:** the Base value per share for WACC at −1, −0.5, 0, +0.5 and +1 percentage point against
  terminal growth at the Base (the lower of the risk-free rate and 3%) and four steps of half a point below it — with a
  risk-free rate of 4.96%: 3.0%, 2.5%, 2.0%, 1.5%, 1.0%; with one of 2.40%: 2.4%, 1.9%, 1.4%, 0.9%, 0.4% — so that no
  column is above the Base. **Each row counts as the slider counts** (owner, 2026-12-31): its cost of capital is one set
  directly (§4m, rule 2), and the return on new capital is made anew by §4d against that cost (until 2027-01-01:
  "follows it"), unless the owner has set that return; then the owner's stays. A cost or a growth for ever beside Base's is rounded to the two digits shown and calculated at exactly
  that, so that typing the number of a row gives the row's value; the row of Base keeps all its digits. On the page a cost
  typed, or reached with the slider, that equals the parts' cost as shown is not taken as the owner's own: it is Base. **Each cell is a whole run of its own** (2027-01-01, in place of "in the columns of a row the return
  stays the row's"): the cell's cost set directly, the cell's growth for ever, and the return on new capital made
  anew by §4d for exactly that run; so a cost and a growth typed by the owner give the cell's value to the cent.
  Where rule A is not used the return is the cell's cost, and growth after year 10 then matters only through year
  11's profit and the path of years 6 to 10 (§4d). The bar of the cost of capital and growth for ever in the football field, "one input at a time" and every
  other place that moves the cost of capital follow the same rule: the same assumptions give the same value everywhere,
  to the cent.
  Base growth stands at the edge of the table, not in its middle, because the table shows no growth above the Base:
  the cell at Base WACC and Base growth is the Base value. A cell that breaks a limit of §4d is empty with its reason.
- **One line under the table: the premium under our own rules** (owner, 2027-01-01: "Show B only as one line in
  Sensitivity: "With a premium worked out under our own rules: ..."."). **It is no rule:** it changes no
  suggestion, no case, no slider mark and no other number on the page, and it is stored nowhere.
  *How it is made.* The source publishes each month the file behind its premium. From it the versioned file of
  REQ-2703 keeps, with the file's address and the day read: the level of the S&P 500, the dividends and buybacks
  of the last twelve months, the earnings of the base year, the expected growth of earnings in years 1 to 5, the
  Treasury rate the source solved against, and its ten-year average return on equity. The engine values the index
  as §4b and §4d value a company: the source's growth for five years; in years 6 to 10 growth steps to the lower of
  that Treasury rate and 3%; over the ten years the share of earnings paid out moves in equal steps from the
  source's share of the base year to 1 − growth for ever ÷ cost of equity, which is what that growth needs at the
  cost (rule A changes no company's years 1 to 10, so it changes none of the index's); cash flows are timed as the
  source times them, so that the two premiums can be set side by side; after year 10 new
  money earns as §4d says: rule A asked of the index, with the source's ten-year average return on equity in place
  of a middle of five, the cost of equity in place of the cost of capital, no "year 10" test, and **the same limit
  of 30%** (the average was 19.4% in December 2026, so the limit did not bind); see §9a, point 1. The premium is the one that makes this value equal the
  index's level, found to a hundredth of a point; it is a premium over the Treasury rate it was solved against,
  as the source's own is. Base is then calculated once more with this premium in place of the source's, everything else
  as Base.
  *The line.* "With a premium worked out under our own rules: {p}% in place of the source's {s}%, Base would be
  {v} dollars a share ({d}% against Base). Not our rule: such a premium follows the index's price." Where an
  input of the month is missing or older than 45 days: "With a premium worked out under our own rules: not
  available ({what is missing})."
  *For size only, from the study of 2027-01-01, not from the engine:* on the source's file of 1 December 2026 the
  premium came out at 3.61% with the slow fall, which is what the line shows, and at 3.07% with new money at its
  cost, against the source's 4.62%. The range of about 0.9% to 3.1% belongs to the variant **without** the slow
  fall: it is how far that 3.07% moves with the way the source's five years of growth are laid onto our ten; the
  same range with the slow fall was not worked out. A second calculation with the formula of §4d, point 4, gives
  the same 3.61%. With the payout moved to what year 11 needs under rule A it would be 3.95%, and with our own
  mid-year timing 3.57%.
  Where Base has no value: "With a premium worked out under our own rules: not available (Base has no value)." {s} stays
  the source's premium and {d} is against Base as used, also when the owner has set a premium of their own.
- **A second line under the table: the margin half way to the newest year** (owner, 2027-01-01: "YES: one line in
  Sensitivity, "With a margin half way to the newest year: ..."."). **It is no rule** either: it changes no suggestion,
  no case, no slider mark and no other number on the page, and it is stored nowhere.
  *How it is made.* The margin is (the middle of the company's own yearly margins, as §4b makes it + the margin of year
  0) ÷ 2, both by §4b's definition of operating income. Base is calculated once more with this margin in place of Base's
  target margin; everything else is as Base, the owner's own values included.
  *The line.* "With a margin half way to the newest year: {m}% in place of {b}%, Base would be {v} dollars a share
  ({d}% against Base). Not our rule: in a test it was nearer for the first years only." By hand: margins of 5, 2, 6, 11 and
  11%, oldest first, have the middle 6; half way to the newest is (6 + 11) ÷ 2 = 8.5%.
  Where the company has no usable margin of its own (§4n) or Base has no value: "With a margin half way to the newest
  year: not available ({why})." Where the two margins are the same to the two digits shown: "With a
  margin half way to the newest year: {m}%, the same as Base's; nothing changes." Where {m} is zero or below, Base is
  still calculated with it.

### 4h. Inputs that stage 1 does not yet store

Each is a new line of the registry, proven on the real filings before it is used, as stage 1's lines were; none
needs a new table ([[ADR-0119-company-figures-one-store-for-three-ways-in]]).

| New line | Needed for | If it cannot be proven for a company |
|---|---|---|
| Basic and diluted weighted average shares, as two lines | step 10 of the bridge | the basic count is used, with a warning |
| Long-term marketable securities and other non-operating investments | step 3 | not counted, with a warning; it matters for Apple, Alphabet and Microsoft |
| Pension and other retirement deficits | step 6 | not taken off, with a warning; it matters for Boeing |

The base assumptions of §4b, the kind of §4a and the inputs of §4c are calculated by the same engine when the block
is opened, from stored figures and measures; they are not new stored measures.

### 4i. The other methods beside the headline

- **Peer multiples** (independent of the forecast; shares only the company's own figures of the period). For each of
  EV to EBITDA, EV to revenue and price to earnings — stage 1's measures, at the stored closes — the median of the
  confirmed peers' multiple × the company's own figure of the same period. From enterprise value to one share it goes
  back **by exactly the lines stage 1 used to build enterprise value**, not by the bridge of §4f: enterprise value −
  net debt − non-controlling interests − redeemable interests − preferred shares, ÷ the same count of shares that
  stage 1's market value used (the newest count at the stored close). No long-term investments, no pension deficit, no
  dilution ratio and no carrying forward of step 12: a multiple is of today's prices already. For price to earnings:
  × net income ÷ that same count. The test: a company valued at its own multiple gets its own stored price back to the
  cent (identity 12). Shown: the value per share, the peers used, their multiples, and one line that this check and
  the DCF count the bridge differently and why. Fewer than three peers with the multiple: not shown, with the reason.
  A multiple of a negative figure: not shown. **An amount read from the report's own data file, or typed from print as the fallback** (Boeing's preferred
  shares, §4f step 7) feeds this check too, as the preferred shares taken off enterprise value, with the same source
  or the same mark; it does not change stage 1's stored enterprise value. Without it (the owner's answer (b), or a company in the
  same case): the two enterprise-value multiples give no value per share, "the amount of the preferred shares is
  missing", and such a company is also left out of its peers' medians for those two multiples, because its own
  enterprise value is empty by stage 1's rule; price to earnings needs no enterprise value and is shown where net
  income is positive.
- **Economic profit** (shares every input with the DCF; a reading, not a check of the assumptions). The value of the
  operating assets = IC(0) + the present value of each year's NOPAT(t) − WACC × IC(t−1), terminal year included
  (the terminal part is TV(10) − IC(10), also where rule A of §4d makes TV(10) by its sum). The
  page shows the two parts: "capital already invested" and "value of returns above the cost of capital".
- **Why they differ**, in fixed forms filled by code: against peer multiples — "The peers' multiple values this
  year's profit; the DCF values ten years of forecast. At the peers' median multiple the price of this company would
  imply revenue growth of X% (Base: Y%)." The economic-profit reading never differs.

### 4j. Warnings

One line each, above the values, with the number: terminal value above 75% of the value of the operating assets ·
operating margin of year 0 below zero · fewer than five values behind a driver (the row of §4b's table that was
used) · Bear, Base and Bull all at the same limit of growth · today's risk-free rate more than 0.50 point from the
rate the premium was solved against · an amount typed from print or typed by the owner · losses still carried after
year 10 · the number of shares changed by a large factor after the balance-sheet day · an audit check of stage 1 failed for a
period the valuation uses (the check and the period named) · growth or margin held at a limit · the margin target
not from the company's history · sales to capital, beta or the cost of debt set by a stand-in or by hand · the return
on invested capital of year 10 more than twice the company's five-year median · long-term investments or pension
deficits not counted · the share count is a period's average, or the year was a loss so no dilution is reported ·
preferred shares above 5% of the capital · the last annual report is more than 14 months old · the price, the
risk-free rate or the equity risk premium older than its limit · the company has two playbooks · each stand-in of
§4n, in its sentence "Weak: …" · sales to capital held at 10 · a share count that is the diluted average of the
year · equity-method investments not separated in any year (§4b) · a quarter made on the assumption that nothing
was changed twice within a year (§4o). A warning never removes a value; only a missing **fact** does (§4n,
"Facts"): then the place is empty and names what is missing.

### 4l. A last year far outside the company's own history (owner, 2026-12-30)

"When growth or margin of the last year lies far outside the company's own five years, as with Nvidia, the page says
in one sentence that the rule brings it back to its history and what the value would be if the last year held."

**"Far outside", exactly.** For each of the two series (yearly revenue growth; yearly operating margin), take the
value of the last fiscal year, L, and the Bear and Bull values **as the rule uses them**, after its limits (§4b). L
is far outside when it is more than 5 percentage points above that Bull or more than 5 below that Bear. By the number
of values: with five, Bear and Bull are the second lowest and second highest, so a last year that is the highest or
lowest of the five can be far outside; with three or four, Bear and Bull are the lowest and highest and contain the
last year, so it can be far outside only where the limit of −5% or +25% cut them; with two or fewer there is no rule
value and no sentence. Nvidia, with the five growth rates given to this draft (65.5%, 114.2%, 125.9%, 0.2%, 61.4%):
sorted 0.2, 61.4, 65.5, 114.2, 125.9; Bear, Base and Bull are 61.4, 65.5 and 114.2 and the limit makes all three
25.0%; the last year is 65.5% or 61.4%, whichever end of the list is the newest, and either is more than 5 points
above 25.0%: far above. Its margins (60.4, 62.4, 54.1, 15.7, 37.3): Bear 37.3, Base 54.1, Bull 60.4; a last year of
60.4% or 37.3% is not beyond them: not far outside. So for Nvidia the sentence speaks of growth only.

**"If the last year held", exactly.** One more run of the engine at Base, with one driver replaced and nothing else
changed:

- *growth:* years 1 to 5 grow at L; years 6 to 10 step from L to g_T as in §4b;
- *margin:* the margin is L in every year from 1 to 10 and in the terminal year (it already is L in year 0);
- *both far outside:* three runs — growth alone, margin alone, both together.

It is an "as if" value, not a value made by the rule, so the limits of −5% and +25% do not bind it; it has its own
range, growth −50% to +150% and margin −50% to +90%, and outside that no "as if" value is made and the sentence ends
"… is too far from any history to carry forward". It is shown only in this sentence: it is not a fourth scenario, has
no slider mark, and is never the headline.

**The fixed sentence, with its slots** (driver · L · above/below · the Base the rule uses · why, when a limit cut
it · the "as if" value · the Base value):

- *one driver:* "Last year's **revenue growth** of **65.5%** is far **above** the **25.0%** the rule takes from this
  company's own five years (**the rule's upper limit**), so the rule brings it back; if **65.5%** held for five more
  years, every other assumption unchanged, the value would be **412.30** dollars a share instead of **131.20** — an
  "as if" figure, not a forecast." For the margin: "… if **37.3%** held in every year from now on …". "Below" in place of "above" where
  L is below the Bear; the "as if" value is then usually the lower one, and the sentence is the same.
- *both:* "Last year's revenue growth of **X%** and operating margin of **Y%** are both far from what the rule takes
  from this company's own five years (**A%** and **B%**), so the rule brings them back; if both held, the value would
  be **V** dollars a share instead of **W** (growth alone **V₁**, margin alone **V₂**) — "as if" figures, not a
  forecast." One may be above and the other below; the sentence names each with its own figures and does not say
  "above" or "below" for the pair.

The dollar figures in the first sentence are invented, to show the form. **By hand**, on the second example of §4k
(three forecast years; Base growth 10%, margin 20%, value 20.56 a share at the balance-sheet day): if a last year's
growth of 40% held for the three years, revenue is 1,400, 1,960, 2,744, free cash flow 10.0, 14.0, 19.6, the terminal
value 5,299.350, the value of the operating assets 4,128.163 at year end and 4,309.929 mid-year, and the value
**39.60** a share; if a margin of 30% held, **33.31**; if both held, **64.92**.

### 4k. The checks of the engine

**Identities**, each a test that fails when the formula is wrong:

1. **A flat perpetuity by hand.** Revenue 1,000 for ever, margin 20%, tax 25%, no growth, WACC 10%: NOPAT 150, value
   1,500.00 with year-end timing and 1,573.21 with mid-year timing (1,500 × 1.10^0.5).
2. **DCF and residual income agree.** For any inputs, the DCF's value of the operating assets equals the
   economic-profit form of §4i to one part in a billion, with year-end timing. On an invented company with no debt
   and no cash, where free cash flow is paid out as the dividend, the DCF, the residual income on equity and the
   dividend discount value are the same number.
3. **Mid-year against year-end:** the ratio is exactly (1 + WACC)^0.5.
4. **The bridge adds up** to the cent, and value per share × diluted shares gives the equity value back.
5. **Zero growth:** with g = 0 in every year, reinvestment is zero and the value does not depend on sales to capital
   or on the return on new capital.
6. **Return on new capital equal to WACC** (every case that rule A of §4d does not reach, and a return the owner
   set at the cost): TV(10) = EBIT(10) × (1 + g_T) × (1 − τ_T) ÷ WACC exactly; so, with years
   1 to 10 held fixed, TV(10) ÷ (1 + g_T) is the same number for every g_T. (The terminal value itself does move
   with g_T, through the factor (1 + g_T); in the third example below, 2,266.526 at 0%, 2,311.856 at 2% and 2,334.522
   at 3%, each 2,266.526 after the division.)
7. **The implied driver put back** gives the price to within half a cent.
8. **Direction:** a higher WACC lowers the value when every cash flow is positive; a higher margin raises it.
9. **The headline is one method's output:** changing the peers changes the peer-multiple line and nothing in the
   headline; a financial company's request for a DCF is refused (G20's measure).
10. **Nothing is tidied:** Bear, Base and Bull are returned under their own names, never sorted; one invented case
    for each of the three reasons of §4e (a loss in the growth years; a return on new capital below its cost; neither),
    and one where Bear comes out above Base.
11. **A buyback after the balance-sheet day is not counted twice:** equity 1,000 and 100 shares at the balance-sheet
    day, a newest cover count of 95: the value per share at that day is 10.00, not 10.53. A newest count of 150
    against 100 (a 3-for-2 split) or of 200 gives no value per share and names both counts; a newest count of 94 (6%
    fewer) gives 10.00 with the warning of step 12; a newest count of 96 gives 10.00 with no warning.
12. **A company valued at its own multiple gets its own price back** to the cent, for each of the three multiples
    (§4i).
13. **The proof of a request:** the calculation service answers the same inputs with the same numbers as the engine
    called directly, and gives no number to a request with no proof, a wrong proof or one older than its limit.
14. **Rule A at its edges** (§4d). With R₀ equal to the cost of capital the sum gives EBIT(10) × (1 + g_T) ×
    (1 − τ_T) ÷ WACC, identity 6's value, to one part in a billion; the first year after the forecast earns R₀
    itself, and the sixth exactly half way between R₀ and the cost; with growth for ever of zero the terminal value
    does not depend on R₀; with growth for ever below zero the rule is not used; a higher R₀ never lowers the value
    when g_T is above zero; the value lies between the value at R = WACC and the value at R = R₀ held for ever
    (18.26 and 23.52 around 20.44 in example A1); DCF and economic profit agree as in identity 2.
15. **A stand-in never enters silently** (§4n): in every answer of the engine, each input whose value came from
    step 2 or 3 of the order carries its sentence "Weak: …", and so does every case that uses it; an input from the
    company's own figures carries none; a financial company's answer holds no suggestion at all.

**Worked example by hand, invented numbers** (three forecast years instead of ten, to fit a page; the engine takes
the number of years as a setting for this test). Revenue(0) 1,000; growth 10%; margin 20%; tax 25%; sales to capital
2.0; IC(0) 500; WACC 9%; g_T 3%; R 12%.

| Year | Revenue | EBIT | NOPAT | Reinvestment | FCFF | Factor (year end) | PV |
|---|---|---|---|---|---|---|---|
| 1 | 1,100.00 | 220.00 | 165.00 | 50.00 | 115.00 | 0.917431 | 105.505 |
| 2 | 1,210.00 | 242.00 | 181.50 | 55.00 | 126.50 | 0.841680 | 106.473 |
| 3 | 1,331.00 | 266.20 | 199.65 | 60.50 | 139.15 | 0.772183 | 107.449 |

Terminal year: NOPAT 205.6395; reinvestment 205.6395 × 3% ÷ 12% = 51.4099; FCFF 154.2296; TV = 154.2296 ÷ 6% =
2,570.494; PV 1,984.893. Value of the operating assets, year-end timing: 319.426 + 1,984.893 = **2,304.319**; the
terminal value is 86.1% of it. By economic profit: 500 + PV of (120.0, 132.0, 145.2) + PV of (2,570.494 − 665.5) =
**2,304.319**. Mid-year timing: 2,304.319 × 1.09^0.5 = **2,405.780**. Bridge: + cash 200 − borrowings 500 −
non-controlling interests 50 = equity 2,055.780; ÷ 100 diluted shares = **20.56** a share at the balance-sheet day;
120 days later at a cost of equity of 10%: 20.5578 × 1.10^(120 ÷ 365) = **21.21**.

**A third example by hand, invented numbers: a loss carried and used, the tax rate moving, growth fading** (five
forecast years; for this test the engine takes each year's growth and tax rate as given). Revenue(0) 1,000;
margin(0) −10%, moving in equal steps to +15% in year 5; sales to capital 2.0;
IC(0) 400; WACC 10%; g_T 3%; R = WACC = 10%; τ_T 21%.

| Year | Growth | Revenue | Margin | EBIT | Loss carried, opening | Taxed profit | Tax rate | Tax | Reinvestment | FCFF | Factor (year end) | PV |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 20% | 1,200.00 | −5% | −60.000 | 0 | 0 | 15.0% | 0 | 100.00 | −160.000 | 0.909091 | −145.455 |
| 2 | 20% | 1,440.00 | 0% | 0.000 | 60 | 0 | 16.5% | 0 | 120.00 | −120.000 | 0.826446 | −99.174 |
| 3 | 15% | 1,656.00 | 5% | 82.800 | 60 | 22.800 | 18.0% | 4.104 | 108.00 | −29.304 | 0.751315 | −22.017 |
| 4 | 10% | 1,821.60 | 10% | 182.160 | 0 | 182.160 | 19.5% | 35.521 | 82.80 | 63.839 | 0.683013 | 43.603 |
| 5 | 5% | 1,912.68 | 15% | 286.902 | 0 | 286.902 | 21.0% | 60.249 | 45.54 | 181.113 | 0.620921 | 112.457 |

The loss of 60 in year 1 pays no tax and is carried; year 3 uses it, so only 22.8 of its 82.8 is taxed. Terminal
year: NOPAT 286.902 × 1.03 × 0.79 = 233.452; reinvestment at R = WACC takes 3% ÷ 10% of it; FCFF 163.417; TV =
163.417 ÷ 7% = 2,334.522, which is 233.452 ÷ 10% as identity 6 says; PV 1,449.554. Value of the operating assets,
year-end timing: −110.585 + 1,449.554 = **1,338.969**; by economic profit, 400 + PV of (−100.000, −50.000, 16.696,
73.839, 145.573) + PV of (2,334.522 − 856.34) = **1,338.969**; mid-year timing **1,404.323**. The terminal value is
108.3% of the value, because the first three years cost cash: the warning of §4j stands above it.

**Control calculations on real companies.** For Microsoft, Walmart and Boeing — the three of the control numbers
([[companies-control-numbers]]) — a document `docs/domain/companies-valuation-control.md` writes out the Base
valuation step by step from the stored figures of one named fiscal year and one named day's close: every input with
its filing, every line of §4b to §4f as arithmetic a reader can follow with a calculator. It is made by a builder who
did not write the engine, from this specification alone; a test holds its inputs and expects the engine's value per
share to agree to the cent. The owner checks it. Boeing is there on purpose: losses, negative book equity, a pension
deficit, new shares sold late in 2024, preferred shares whose amount the SEC's service does not carry. By the owner's
answer 5 the amount is read from the report's own data file (§4f, step 7), so Boeing is the third control company;
the case "no amount anywhere: no value per share" is tested on an invented company.

### 4m. Every input: its suggestion, and the owner's own value (owner, 2026-12-30)

"Every input has a default that the system worked out and explains, and I can change every one of them. … The main
view stays simple: the four sliders and the three values. All the rest opens with one press, "Assumptions"." —
**owner**, 2026-12-30. This section is the one place that says what an input is; REQ-2721 to REQ-2729 and every other
section refer to it. Where an earlier section says a value outside a range "is refused" or "no valuation", this
section now decides: only the **hard refusals** below refuse; everything else is allowed with a warning.

**Words.** *Suggestion*: the value the engine makes by the rules of §4b to §4f. *Mine*: a value the owner set, by a
slider, a number field or the address; on the page it is marked **"changed by me"**, in every place it feeds (the
input's row, the working under "Assumptions", the bridge, the list of changes). A value of mine is never a figure of
a filing: it is never written to the tables of figures or measures, and stage 1's pages and the peer check never see
it. Where an earlier section says "typed by you", the mark on the page is this same "changed by me". *Used*: mine
where there is one, else the suggestion. "Base", in the sections before this one, is the suggestion for the case
Base. The figures of year 0 themselves (revenue, operating
income, invested capital) are figures, not inputs: they are shown with their filing and cannot be changed; the
bridge's amounts are the exception the owner named (point 4).

**The table of all inputs.** "Where": M = the main view; A = "Assumptions"; Y = year by year, under "More detail".
"Own" = the input always belongs to one case: each of Bear, Base and Bull has its own suggestion and its own value.
"Shared" = by suggestion one value for all three; the owner may set it "for all three" or "only for this case", and a
case's own value beats the value for all (rule 8). So **every** input can be set for one case alone. The sentence "why" is a
fixed form; a word in braces is a slot filled by code. Source and date are those of the section named.

| Id | Name on the page | Where | Own or shared | Unit | The suggestion | The sentence why | Hard refusal, in these words | Sensible range; outside it a warning |
|---|---|---|---|---|---|---|---|---|
| `growth` | Revenue growth, years 1 to 5 | M | own | % a year | §4b, by the number of values; Bear and Bull by §4e | "The {middle / second lowest / second highest} of this company's own {n} yearly growth rates ({values}){, held at the rule's limit of {limit}}." or the stand-in's sentence of §4n | at or below −100%: "Revenue cannot fall by 100% or more in a year." | −20% to +60% |
| `margin` | Operating margin reached in year 5 | M | own | % of revenue | §4b; Bear and Bull by §4e | "The {middle / …} of this company's own {n} yearly operating margins ({values})." or the stand-in's sentence of §4n, which names the group, its number of companies and the date (it replaces "This company's own margins give no target; this is the operating margin of {group}, {n} companies, {date}.") | none | −30% to +70%; at or above 100% the warning reads "Operating profit would be the whole of revenue or more." |
| `sales_to_capital` | Sales to capital | M | own | times | §4b | "The middle of {n} years of revenue for each dollar of capital in the business ({values})." or "This company's own sales to capital is {x}, above the rule's limit of 10; 10 is used." or the stand-in's sentence of §4n | at or below 0: "Sales to capital must be above zero." | 0.2 to 20 |
| `growth_year_t`, `margin_year_t`, `sales_to_capital_year_t`, t = 1 … 10 | the same three, one year | Y | own | as above | the path of its slider (below) | "Follows the slider: {formula in words}." | as its driver | as its driver |
| `wacc_direct` | Cost of capital, set directly | M (the fourth slider) and A | shared | % a year | none: empty until the owner sets it; the slider then stands at the WACC of the parts | "Not set: the cost of capital is calculated from its parts, {value}." | at or below 0: "The cost of capital must be above zero."; at or below growth for ever: the refusal of `growth_forever` | 3% to 20% |
| `risk_free` | Risk-free rate | A | shared | % a year | §4c: the 10-year Treasury yield, the latest on or before the day of the price | "The yield of the 10-year US Treasury note on {date}: what lending to the US government for ten years pays." | none | 0% to 10% |
| `beta_unlevered` | Beta without debt | A | shared | number | §4c: the industry group the owner confirmed; with none confirmed, the market's (§4n) | "The average of {n} companies in {group}, their debt taken out, {date}; one company's own measurement is noisy." or "Weak: no industry is confirmed for this company, so this is the average of the market." | below 0: "A beta below zero is not accepted: it would say the shares rise when the market falls, for ever." | 0.3 to 2.0 |
| `relever_debt_weight` | Debt weight used to put debt back into beta | A | shared | % of capital | follows `debt_weight`, whatever that is | "The same debt weight as in the cost of capital, {value}." | 100% or above: "The debt weight for beta must be below 100%: with no equity left, beta has no value." | 0% to 80% |
| `equity_premium` | Equity risk premium | A | shared | % a year | §4c: the premium held, with its day and rate | "The premium implied by US share prices on {day}, solved against a Treasury rate of {rate} (Damodaran)." | none | 2% to 10% |
| `debt_spread` | Spread of the cost of debt over the risk-free rate | A | shared | % a year | §4c: the synthetic rating's spread, or the stand-in | "Interest cover of {cover} gives a rating of {rating} in the table of {date}." or the stand-in's sentence of §4c | none | 0% to 15%; below 0 the warning reads "The company would borrow below the risk-free rate." |
| `cost_of_debt` | Cost of debt before tax | A | shared | % a year | none: follows `risk_free` + `debt_spread` | "The risk-free rate plus the spread." | none (set after `debt_spread`, or before it: the one set later counts, rule 5) | from the risk-free rate to 20% |
| `tax_capital` | Tax rate in the cost of capital | A | shared | % | 21%, the US statutory rate (§4c) | "The US federal rate on one more dollar of profit; interest saves tax at this rate." | none | 0% to 40% |
| `debt_weight`, `equity_weight` | Weight of debt, weight of equity | A | shared | % of capital | §4c: borrowings at book value and the market value of the shares | "Debt of {D} at book value and shares worth {E} at the close of {date}." | both set and not adding to 100.0%: "The weights of debt and equity add up to {sum}%, not 100%." | debt 0% to 80%; a weight below 0 is warned of |
| `tax_start`, `tax_end` | Tax rate on operating profit, year 1; year 10 and after | A | shared | % | §4b: stage 1's `tax_rate_used` of year 0, with that rule's own reason; 21% | "This year's rate of tax on profit ({why})." (none stored: "Weak: the company's own figures give no usable value, so this is the US statutory rate.") / "The US statutory rate, reached in equal steps by year 10." | none | 0% to 40% |
| `growth_forever` | Growth for ever, after year 10 | A | shared | % a year | §4d: the lower of the risk-free rate and 3% | "The lower of the risk-free rate ({rate}) and 3%: no company outgrows the economy for ever." With the cost of capital set directly the sentence goes on: "The risk-free rate still sets this suggestion, although the parts are not used for the cost of capital." | at or above the cost of capital in use: "Growth for ever of {g}% is at or above the cost of capital of {w}%: the value would be without limit. Lower the growth or raise the cost of capital." | −2% to the lower of the risk-free rate and 3%; and a warning when it is within one point of the cost of capital |
| `return_new_capital` | Return on new capital, after year 10 | A | shared | % a year | §4d: the cost of capital in use; for a case that rule A reaches, the start R₀, which year 11 earns, shown with the returns of years 16 and 21 (half and a quarter of the part above the cost). A value of the owner's is held for ever and does not fall | "New investment earns exactly its cost: growth after year 10 adds no value." — only where that is so. Under rule A: "Starts at {r}%, the lowest of this company's own middle return of five years ({m}%), the forecast's year 10 ({y}%) and the limit of 30%; the part above the cost of capital ({w}%) halves every 5 years. The 5 years and the 30% are judgements." With fewer than five returns: "… earns exactly its cost: this company has {n} yearly returns of its own, and the slow fall asks for five." | exactly 0 while growth for ever is not 0: "With a return on new capital of 0% the investment that growth needs has no value: set a return, or a growth for ever of 0%." (the one case where the formula g ÷ R has no result) | from the cost of capital to the larger of twice it and 30% (so that rule A's own suggestion never warns); below the growth for ever the warning reads "A return of {r}% does not pay for growth of {g}%: the firm would invest more than it earns, for ever." |
| `cash`, `long_term_investments`, `debt`, `pension_deficit`, `preferred_shares`, `minority_interests` | the bridge's lines of §4f (steps 2, 3, 4, 6, 7, 8) | A | shared | million dollars | the stored figure of year 0's balance sheet, by §4f | "{Line} in the balance sheet of {date} ({filing})." or "Not counted: the line could not be read." | none | from half to twice the suggestion; below 0 the warning names the line |
| `share_count` | Diluted shares | A | shared | million | §4f, step 10 | "{count} shares on the cover of the report of {date}, times {ratio} for options and awards." | at or below 0: "The number of shares must be above zero." | from 0.8 to 1.2 times the suggestion |
| `timing` | When in the year cash arrives | A | shared | one of two words | middle of the year (§4e) | "Cash comes in through the year, so each year's cash is counted from its middle." | any other word | — |

Every value that is not a number, or an id that is not in this table, is refused: "{id} is not an input." Nothing
is moved to an edge or corrected silently. A refusal is shown at the input, at once, in the words of the table; the
values on the page then stay those of the last accepted state, marked as such. A warning never removes a value.

**Which value wins.**

1. *The cost of capital.* WACC = `equity_weight` × kₑ + `debt_weight` × k_d × (1 − `tax_capital`), with kₑ =
   `risk_free` + β × `equity_premium`, β = `beta_unlevered` × (1 + (1 − `tax_capital`) × w ÷ (1 − w)), w =
   `relever_debt_weight`, and k_d = `cost_of_debt` if the owner set it, else `risk_free` + `debt_spread`. kₑ, β, k_d
   and WACC are calculated and cannot be typed, except through `wacc_direct`.
2. *`wacc_direct` beats the parts.* When it is set — by the fourth slider of the main view or its number field — it
   is the cost of capital in every formula. The parts stay visible with their values, mine or suggested, and one line
   stands above them: "The cost of capital is set directly at {x}%. The parts below do not make it; they would give
   {y}%. Their cost of equity, {k}%, still carries the value from the balance-sheet day to the day of the price, as it
   does when the cost of capital is not set directly." (Owner, 2026-12-31: one rule for the slider, the sensitivity table and the football field, so that a
   cost of capital set exactly at Base's gives Base's value to the cent. Until then the rate set directly carried the
   value, and the slider at Base's own cost gave 340.45 for Microsoft instead of 340.76.) So the parts do two things
   while `wacc_direct` is set: their cost of equity carries the value to the day of the price (step 12), and the
   risk-free rate sets the *suggestion* of growth for ever, as its own sentence says (the table, `growth_forever`). A
   change to a part is kept; it does not move the value at the balance-sheet day, unless a risk-free rate below 3%
   moves the suggested growth for ever, and it moves the value on the day of the price a little, through the carrying
   alone. Where a part is missing, the rate set directly carries the value, and the line says so. The return on new
   capital is made anew by §4d against the rate set directly, unless the owner has set that return. Clearing `wacc_direct` returns to
   the parts.
3. *The weights.* Setting one of the pair makes the other follow as 100% less it, marked "follows". Only when both
   are set by the owner (or stand in an address) must they add to 100.0%, to one decimal; otherwise the refusal of the
   table.
4. *One debt weight or two.* By suggestion one: `relever_debt_weight` follows `debt_weight`, also when the owner
   changes `debt_weight`. Once the owner sets `relever_debt_weight` itself the two are apart, and one line says:
   "Beta is given the debt of a company with {a}% debt; the cost of capital is weighted with {b}% debt. You set them
   apart."
5. *Cost of debt or its spread.* Setting `debt_spread` leaves k_d following the risk-free rate; setting
   `cost_of_debt` fixes k_d, and the spread is then shown as k_d less the risk-free rate, "not used". Both set: the
   one set **later** counts and the other stays shown with its value, marked "not used"; nothing is refused. The
   document of the owner's values carries which of the two is in use (`cost_of_debt_from`: `spread` or `cost`), so an
   address and a saved case say it too; a request with both and no such mark uses `cost_of_debt` and says so.
6. *Two tax rates.* `tax_capital` is used in β and in the interest shield only; `tax_start` and `tax_end` only in the
   forecast and the terminal year (τ_T = `tax_end`). When `tax_capital` and `tax_end` differ, one line says so with
   both.
7. *A typed year beats its slider, and stays.* For each driver the slider gives a path P(t):
   growth, P(t) = `growth` for t ≤ 5 and `growth` + (`growth_forever` − `growth`) × (t − 5) ÷ 5 for t = 6 … 10;
   margin, P(t) = m(0) + (`margin` − m(0)) × t ÷ 5 for t ≤ 5 and `margin` after; sales to capital, P(t) =
   `sales_to_capital`. The value used in year t is the typed year where there is one, else P(t). Moving the slider
   changes P(t) and therefore every year that is not typed; a typed year does not move, and the path does **not**
   bend around it: the year before and the year after stand exactly where they would with no year typed. (Revenue
   itself compounds through a typed growth, so later years' dollars change; their rates do not.) Reinvestment of year
   t uses that year's sales to capital. The terminal year starts from year 10 as used, typed or not. Clearing one
   typed year returns that year to P(t); "back to the suggestion" on a slider returns the slider and leaves typed
   years, and says how many remain; "return all" clears every value of mine in all three cases — typed years, the
   values for all three, each case's own values and `wacc_direct` included. The slider's label shows "{n} years set
   by me".
8. *Bear, Base and Bull: every input can be set for one case alone* (owner's point 6, "I can change each of the
   three by itself"). `growth`, `margin`, `sales_to_capital` and their typed years always belong to one case. Every
   other input of the table has one suggestion for all three, and the owner sets it either **"for all three"** (the
   default of the field) or **"only for this case"**. The value used in a case is: that case's own value of mine; else
   the value of mine for all three; else the suggestion. Rules 1 to 7 are applied inside each case with the values that
   case uses — so `wacc_direct` set only for Bull leaves Bear and Base on the parts, and the weights must add up in
   each case. Clearing a case's own value returns that case to the value for all, and says which. On the page: in
   "Assumptions" the owner first chooses the case, with the same switch Bear · Base · Bull as on the main view; the
   three drivers shown are that case's; beside every other field stands the choice "for all three · only for this
   case", and a value that is a case's own is marked "changed by me, {case} only". On the main view the first three
   sliders show the chosen case; the fourth, the cost of capital, sets `wacc_direct` for all three and is marked so.
   The sensitivity table, the implied assumption (§4g) and the sentence of §4l belong to **Base** — Base as used, its
   own values of mine included — and say so, whichever case the switch shows.

**What each change did (point 8).** One *change* is one input of the table that has a value of mine; all typed years
of one driver in one case count as one change; a value for all three is measured on Base. For each change the engine returns the value per share with **that
change alone** on top of all suggestions, less the value at all suggestions, in dollars and in percent of the value at
all suggestions; then one line "All my changes together" with all of them; then, when there is more than one change,
the fixed line: "The single effects need not add up to the total: the assumptions work on each other." The value is
that of Base; a change that belongs to Bear or Bull alone is measured on that case's value and says so. The order in
which the owner made the changes plays no part.

**The address and a saved case.** The address holds the state of the page that is not saved: the company, the case
switch, and each value of mine as `id=value` (a typed year as `growth_year_3=0`, a case's own input with its case).
It holds numbers and the fixed ids of the table only: no name, no free text, nothing of the owner. A copied link
opened by the owner shows the same page; opened by anyone else, "not found". A saved case appears in the address only
as its row's id, a random identifier that says nothing and opens nothing for anyone but the owner.

**Save my case (point 9).** One new table in the `companies` schema — it adds only, and it is the owner's yes after
the security review (PLAN-0018):

- *A row:* its id; the company; the owner's user id; the name the owner gave (plain text, at most 60 characters,
  shown only as text); the day and time saved; the state, `saved` or `put away`; and one document of **inputs**:
  (a) every value of mine: id, case or "all three", value; (b) the version of this table of inputs and of the rules'
  settings file; (c) for each input whose suggestion **is** a stored figure or a held source value — the bridge's
  lines, the share count on the cover, the risk-free rate, the premium, the industry beta, the spread table's row, the industry's or the market's row behind a stand-in of §4n —
  that figure, its document or source, and its date; and the document and date of the newest annual report the
  company's figures came from; (d) the close and its date. **Nothing the engine calculated by a rule:** no suggested
  growth, margin, sales to capital, WACC or weight, no value per share, no scenario value, no effect of a change, no
  sentence. What a rule would have suggested on the day saved is told by (b) and (c) together, not by a stored
  number. A test builds a row from an engine answer and fails if the row holds any key or any number of that answer
  other than those of (a), (c) and (d).
- *Append-only for every role of the site.* A row is never changed and never deleted by the site. Saving again under
  the same name is a new row with a new date; the list shows the newest row of each name and keeps the older ones
  under "earlier versions". "Put away" is a new row for that name with the state `put away`: the name leaves the list
  and can be brought back the same way. **Saved cases are kept until the owner says otherwise; one is removed for
  good at his request by a migration he sees.**
- *Who.* The owner alone reads and adds rows, by row-level security on his user id; a viewer and a request that is
  not signed in read 0 rows; the AI's role reads and writes nothing; no role may update or delete. At most 20 names in
  the list for one company and 50 saved versions of one name (two choices of the builder, §9b). The limits count
  rows in the state `saved` of names now in the list; at the limit a new save is refused with "Put a case away
  first" or "This name has 50 versions: save under a new name". Putting away and bringing back always work, at any
  count.
- *Opening.* The site's server reads the row — only through `ownerOnly()`, as every stored input ([[REVIEW]]), never
  kept between requests, and the cache test covers this read — and sends its values of mine to the engine as it sends
  an address's; the engine reads no database (ADR-0120). The valuation is calculated anew with today's figures and rules, shown beside
  today's suggestion, and above it stands what has changed since the day saved, by comparing (b), (c) and (d) with
  today: "Since you saved this on {date}: risk-free rate 4.96% → 4.71%; cash 80,021 → 75,300 (a newer report); the
  price 412.30 → 398.10; the rules: version 3 → 4." With nothing changed: "Nothing has changed since {date}."
- *An input that was renamed, a rule with a new version.* The table of inputs keeps the former ids of a renamed
  input, and a saved value under a former id is read as the new one. A saved id that matches nothing is not used and
  is named: "Not used: {id} is no longer an input." A new version of the rules changes the suggestions shown beside
  the case, never the owner's values.

**The engine's interface, so that a part left out can come later without a new design.** One request: the stored
figures and measures; the settings; and one document of the owner's values — `shared: {id: value}` (for all three)
and, for each of `bear`, `base`, `bull`, `{id: value}` with typed years as `{driver: {year: value}}`. From the first
version (PLAN-0018 T1) the engine accepts **every** id of the table in `shared` and in each case alike — the three
drivers in a case only — whether or not the page yet has a field for it. One answer: for every
input its suggestion, the value used, where that came from (`suggestion`, `mine`, `follows`, `not used`), the
sentence why with its slots filled, source and date, any warning; the three cases; the working; the effects of the
changes; the refusals, each with the id it belongs to. A part of the page that is built later — the bridge's fields,
the list of effects, saved cases — adds fields and reads what the answer already holds; it changes no formula and no
shape.

**The main view, and "Assumptions", at 375 and at 1280 points wide.** The main view holds exactly: the method with
its reason; the three values; the one sentence on the range (REQ-2735); the price with its date; the three differences; the sentence on what the price
implies; the switch Bear · Base · Bull; the four sliders; at most three lines of warnings, and when there are more,
"{N} more" that opens the rest; and the button "Assumptions". Nothing but the switch and the four sliders can be
changed before that button is pressed. One press on "Assumptions" opens one list that holds a field for **every** id
of the table, with no further press: the case switch on top, then five groups under their headings — Cost of capital
· Forecast · Terminal value · From the firm to one share · Settings — and after them the working (the forecast year
by year, the bridge, the other methods, the sensitivity table). The thirty year fields stand in the Forecast group
under the sub-heading "More detail", the owner's word for them, as lists of ten rows, not a table to scroll
sideways. Each input is one block: its name; the suggested value; the sentence why; source and date; the field for
mine, with "changed by me" once set; "for all three · only for this case"; "back to the suggestion". At the top of
the list: "Return all to the suggestion" and the list of what each change did. The names on the page are these two:
"Assumptions" for the fold, "back to the suggestion" for the return; where an earlier section says "More detail" for
the fold or "Back to Base", it means these.

**Worked by hand**, on the numbers of §4c and on the second example of §4k (three forecast years, 20.56 a share):

- **(a) Three parts changed.** Suggested parts: risk-free rate 4.50%, premium 4.60%, beta without debt 0.90, debt
  weight 20%, spread 0.89%, tax 21%: β 1.0778, kₑ 9.458%, WACC 8.418%, and at that WACC the example's value is
  **23.12** a share. Mine: beta without debt 1.10, premium 5.00%, debt weight 30% (the weight for beta follows it):
  w ÷ (1 − w) = 0.428571; β = 1.10 × (1 + 0.79 × 0.428571) = 1.4724; kₑ = 4.50% + 1.4724 × 5.00% = 11.862%; k_d
  5.39%; WACC = 0.70 × 11.862% + 0.30 × 5.39% × 0.79 = **9.581%**; value **18.45** a share. Each alone: beta 9.299%,
  premium 8.763%, debt weight 8.307%. With the weight for beta set apart at 20% and the weights at 30%: β stays
  1.0778 and WACC is 7.898%, with the line of rule 4.
- **(b) The cost of capital set directly at 8.00%**, the parts left as suggested: the present values of the three
  years are 106.481, 108.453 and 110.462, the terminal value 3,084.593 and its present value 2,448.649; the value of
  the operating assets 2,774.046 at year end and 2,882.873 mid-year; **25.33** a share at the balance-sheet day.
  The line of rule 2 names 8.00%, and 8.42% for the parts. Carried 120 days to the day of the price at
  the parts' cost of equity, 9.458%: 25.3287 × 1.09458^(120 ÷ 365) = **26.09**. With the second example's own parts (cost
  of equity 10%; the line then names 9.00%) it is 25.3287 × 1.10^(120 ÷ 365) = **26.13**. At the 8.00% set directly both
  would have been 25.98: the rule until 2026-12-31.
- **(c) Year 3 typed, then the slider moved.** Growth 10% by the slider; year 3 typed as 0%: revenue 1,100, 1,210,
  1,210; year 3 needs no reinvestment and its free cash flow is 181.500; value of the operating assets 2,156.576 at
  year end; **19.02** a share. The slider moved to 20%: years 1 and 2 become 20%, year 3 stays 0% and stays marked:
  revenue 1,200, 1,440, 1,440; free cash flow 80.000, 96.000, 216.000; 2,468.430; **22.27** a share. With year 3
  cleared it would be 25.94.
- **(d) What each change did.** Suggestion 20.56. Growth 25% alone: 28.98, **+8.42 dollars, +41.0%**. Cost of
  capital set directly at 10.00% alone: 17.15, **−3.41 dollars, −16.6%**. Both together: 24.02, **+3.46 dollars,
  +16.8%**. The two single effects add up to +5.01, not +3.46: the fixed line says why. (Exact: 20.5578, 28.9815,
  17.1510, 24.0191; effects 8.4237, −3.4068, 3.4613. Each effect is the difference of the exact values, rounded once
  by REQ-2702's rule; the example is chosen so that no figure lies within 0.001 of a half cent, and here each shown
  effect also equals the difference of the two shown values.)
- **(e) The bridge.** Debt set to 400 alone: **21.56**. The share count set to 110 alone, debt still 500: **18.69**.
  Both, debt 400 and 110 shares: **19.60**.
- **(f) A gain inside operating income (§4b).** The second example's company with reported operating income of year
  0 of 200 on revenue of 1,000, of which 50 is a gain on a disposal: the margin of year 0 used is 150 ÷ 1,000 =
  15.0%, not 20.0%. With the margin held at 15.0% the value is **14.18** a share (exact 14.1809) against 20.56 at the
  reported 20.0%; the sentence names the 50, and the reported 200 stays shown.

### 4n. A suggestion for every input, and facts that get none (owner, 2027-01-01)

"EVERY input has a suggestion by itself, for every company, so that "Generate" always gives Bear, Base and Bull. I
change a number only if I want to. An empty field or "No value" is a fault, not a normal state. The one exception
is a bank, whose method comes later. … a fallback in a fixed order: the company's own figures; if they give nothing
usable, the industry's average from the source we already use; if that is missing too, the market's average. …
Never fitted to the price." — **owner**, 2027-01-01. This section replaces answer 10 of §9 where the two differ.

**The order, the same for every ordinary company and every input of the table below.**

1. **Own:** the rule of §4b or §4c on the company's own stored figures, unchanged.
2. **Industry:** the row of the company's **confirmed** industry group in the source's table for that input
   (Aswath Damodaran's tables for US companies, the source of §4c's beta; data "as of January 2026").
3. **Market:** the row "Total Market (without financials)" of the same table.

A row that is absent, or not above zero where the input must be above zero, is "missing" and the next step is
asked. No step ever reads a price of the company, a multiple of it or a value of ours. Each table's page, its
column, its terms and the day read are recorded in [[companies-sources]] before it is used (REQ-2707); they are
written there by the building branch and are **not on the main branch today**.

| Input | Step 1 gives no usable value when | Steps 2 and 3 take | Bear and Bull |
|---|---|---|---|
| Revenue growth, years 1 to 5 | there are fewer than three yearly growth rates | the group's "CAGR in Revenues- Last 5 years", else the market's (13.75%); held within −5% and +25% like any value made by the rule | around the stand-in, below |
| Operating margin reached | there are fewer than three yearly margins, or their Base is at or below zero | the group's "Pre-tax Unadjusted Operating Margin", else the market's (13.14%) | around the stand-in, below |
| Sales to capital | there are fewer than three yearly values, or their Base is at or below zero. (A Base above 10 is **not** this case: 10 itself is used, §4b) | the group's "Sales/ Invested Capital (LTM)", else the market's (1.43) | the same value in all three |
| Beta without debt | no group is confirmed (the company's own figures never give a beta, §4c) | step 2 is the rule itself; step 3: the market's "Unlevered beta corrected for cash" (0.90) | the same in all three |
| Tax rate of year 1 | no `tax_rate_used` is stored for year 0 | the US statutory rate, 21%; no industry's rate is read, the rate ends at 21% anyway | the same in all three |
| Spread of the cost of debt | as §4c: no operating profit, or no interest line | as §4c, unchanged | the same in all three |

**The sentence.** A value from step 2 or 3 carries one fixed sentence, at its field under "Assumptions", at its
slider, and at the result of every case that uses it (the three values of the main view, the table of the cases,
the PDF):

- step 2: "Weak: the company's own figures give no usable value, so this is the average of its industry."
- step 3: "Weak: the company's own figures give no usable value and its industry gives none either, so this is the
  average of the market."
- beta and tax: the two sentences of the table of §4m.

At the field the sentence goes on with the reason and the source: "({reason: the history gives {n} yearly values,
and the rule needs three / the middle of its own {n} margins is {x}%, not above zero}; {group}, {n} companies,
{date})". The sentence leaves a case as soon as the owner sets that input himself in that case. Several stand-ins
in one case give several sentences, never one merged.

**Bear and Bull around a stand-in** (growth and margin; decided before any value per share was looked at):

- *Three or more own yearly values* (the margin's case when its own Base is not above zero): Bear lies as far below
  the stand-in, and Bull as far above it, as the company's own Bear and Bull lie from its own Base by the table of
  §4b. The level is the industry's, the width the company's own.
- *Two own values:* half their distance on either side of the stand-in.
- *One or none:* Bear and Bull equal Base, and the sentence ends "… Bear and Bull cannot be told apart from Base
  for this input."
- *A limit for the margin:* Bear and Bull lie no further from the stand-in than **half of it**. This "half" is a
  judgement, not a measurement; without it a width measured in loss years puts Bear's margin below zero. Growth is
  held by −5% and +25% instead, after the width is applied.

By hand, invented. (a) Own margins −16.1, −6.0, −5.3, −4.6 and −1.0%: own Bear, Base and Bull are −6.0, −5.3 and
−4.6, so 0.7 below and 0.7 above; the group's margin is 8.65%: Bear 7.95%, Base 8.65%, Bull 9.35%. (b) Own margins
−30, −12, −2, 4 and 6%: 10 below and 6 above; the group's margin is 8.0%: Bear would be −2.0% and Bull 14.0%; half
of 8.0% is 4.0%, so Bear 4.0%, Base 8.0%, Bull 12.0%. (c) Own growth rates 4% and 10% only, the market's 13.75%:
Bear 10.75%, Base 13.75%, Bull 16.75%. (d) A group's growth of 31% with own rates 4% and 10%: Base 25.0% (31% held at
the limit), Bear 22.0%, Bull 25.0% (28% held at the limit).

**A financial company** gets no suggestion for any input and no stand-in: "comes with the banks' method" (§4a).

**Facts: no stand-in, ever** (owner, 2027-01-01: "borrowings, cash, share count and the other facts stay empty and
say what is missing"). These are amounts of the company itself or of the day; an average in their place would be an
invented fact: borrowings · cash and short-term investments · the share count · revenue and operating income of
year 0 · the amount of preferred shares that a filing shows without an amount · the risk-free rate · the price.
Where one is missing, its field is empty and says which fact of which period is missing, in one sentence ("No
borrowings are stored for the balance sheet of {date}."); what needs it is empty too and names it (the values per
share: "No value: {fact} is missing."; with no price the values stand and only the differences are empty, §4g). The
owner may type the amount, marked "changed by me" (§4m). **One exception:** a missing share count takes the diluted
average of the same fiscal year, marked (§4f). The risk-free rate, the premium and the price keep their own rules
(§4c, §4g).

**What this does for the ten, from the SEC's answers of 31 December 2026** (which stand-ins remain; no value per
share is given here, because a value needs a stored close): Boeing's margin is the industry's, its own five being
losses; sales to capital is the industry's for Meta and Procter & Gamble, only because balance-sheet figures of
older years are not read yet, and reading them removes the stand-in; Apple's is 10, the limit; Microsoft's is its
own after the rule on equity-method investments (§4b); no company needs the market's row, and none a stand-in for
growth.

### 4o. A figure that a later report gives differently (owner, 2027-01-01)

This is a rule of the reading of quarters (stage 1's figures). It stands here because the valuation's checks use
what it fills: EBITDA of the last twelve months and the multiples on it (§4i).

A quarter that no report gives by itself (the fourth, and any quarter of a line given only for the year to date)
is made by subtraction: the larger period less the earlier part of the year. **Like is held against like:**

1. *Name by name.* Both amounts are read under the same names of the source. Whether a later report changed an
   amount is judged for each name, never total against total: a report that begins to name one more line has
   changed nothing.
2. *One generation.* Both amounts come from the same generation of reports: both as the year's own reports first
   gave them, or both as the next year's reports repeat them.
3. *What is done:*
   - nothing changed under the same names: subtract; no mark;
   - both amounts were changed by later reports: subtract the two later amounts, and say beside the figure what the
     first pair gives;
   - the report of the larger period and the report of the earlier part both already show last year's change:
     subtract, and say so;
   - **only one of the two was changed, or the change lies between the two reports: the place stays empty**, and its
     reason names both amounts and the two answers they would give.
4. *The mark.* A figure made by the second or third way rests on the assumption that the company did not change
   its figures twice within a year. It carries the mark "assumes no second change within the year" wherever it is
   shown, and so does every figure built on it (a twelve-month sum, EBITDA, a multiple); the mark opens the two
   amounts, their names and their generation. If next year's reports show a second change, the rule empties the
   place.
5. A figure that exists before this rule does not change by it: the rule is asked only where the place was empty.

By hand, invented. (a) Depreciation of the year 400 and of nine months 290, both under "Depreciation": the fourth
quarter is 110, no mark. Next year's reports name "Depreciation" 400 and, new, "Amortisation of intangible assets"
25 for that year: under the name "Depreciation" nothing changed, so 110 stands; total against total (425 less 290)
would have given 135 or an empty place, and is not done. (b) Capital expenditure of the year first given as 1,000
and of nine months as 700; next year's reports give 1,040 and 730: the quarter is 1,040 − 730 = 310, marked, with
"the first reports give 300". (c) Net income of the year 2,000; nine months first given as 1,500 and later as
1,560; the year's amount not repeated: the place is empty: "The year is 2,000 (as first reported); nine months are
1,500 as first reported and 1,560 as given later; the quarter would be 500 or 440."

On the real figures (the SEC's answers of 31 December 2026, a proof by a script, not yet the engine): Alphabet's
depreciation of the fourth quarter of 2025 is 21,136 − 15,096 = 6,040 million dollars, both under the name of
depreciation alone, and its EBITDA of the twelve months to 30 September 2026 is 156,976 + 28,915 = 185,891; that
quarter lacks the amortisation of intangible assets, which the annual report does not name (about 0.07% of
EBITDA), and the figure says so. Tesla's net income of the fourth quarter of 2024 stays empty: 2,317 or 2,128.

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2701 | Given a viewer, or nobody signed in, or a request sent straight to the calculation with no proof, with a wrong proof, or with a proof older than its limit / When the valuation's address or its calculation is asked / Then "not found" or a refusal, and no number in any of the five cases; the stored inputs are read only through `ownerOnly()` and no answer is kept between requests | Not visible to you; a test proves it | page test; calculation access test with every bad proof ADR-0120 names (identity 13); the cache test of [[REVIEW]] |
| AC-2702 | Given the valuation block of any company / When its code is read by the test / Then no component of the block does arithmetic on, or formats, a valuation number: each shown figure is the text the engine returned | Not visible on screen; a test proves it | web test over recorded engine answers: every figure's text equals the engine's display text; a test that the block imports no number formatter |
| AC-2703 | Given a company page opened and a slider moved several times / When the database is read afterwards / Then no row was written by any of it; the changed assumptions are in the address and a reload shows the same values | You move a slider, reload, and see the same numbers; you press "back to the suggestion" and see the first ones | database test (row counts before and after); page test of the address |
| AC-2704 | Given one invented company of each kind of §4a / When the engine names the kind / Then the kind, the recommended method and the sentence are those of the table; a financial company gets none and its DCF request is refused; a method marked "not in this stage" cannot be chosen by any address | On Microsoft you read "Recommended" and one sentence of why; on a bank you read "comes with the banks' method" | engine tests, one per kind; page test with a forged address |
| AC-2705 | Given a company with peers / When the peers or their multiples change / Then Bear, Base and Bull of the DCF headline do not change by a cent, and no shown number is an average of methods | You see the peer-multiple value beside the headline under its own name, marked "independent of the forecast" | engine test (identity 9) |
| AC-2706 | Given the stored years of the three control companies, and invented series of five, four, three and two values / When the Base, Bear and Bull drivers are made / Then each equals the row of §4b's table for its number of values (four growth rates: lowest, mean of the two middle, highest), worked by hand in the control document for the real ones; each is shown with the row used and the years; a rule value outside −5% to +25% is held at the limit with its warning, three values at one limit give the warning that the scenarios do not differ in growth, and a value set by the owner inside the wider range is not held; where the rule gives no value of the company's own, the stand-in of §4n is used and named (AC-2730) | Under "More detail" you see, for each driver, the rule, the five years' values and the Base | engine tests on recorded figures; control document |
| AC-2707 | Given the invented inputs of §4c / When the cost of capital is calculated / Then β 1.0778, kₑ 9.46%, WACC 8.42%; each of the six inputs is shown with source, date of the figure and date read; the premium is shown with its day and the rate it was solved against, and a risk-free rate 0.51 point away from that rate gives the warning with both; a loss-making company with an effective rate below the risk-free rate gets the risk-free rate plus the Baa2/BBB spread, named; a company with several beta groups and none confirmed gets the market's beta with its sentence "Weak: no industry is confirmed …" (until 2027-01-01: no value); with no risk-free rate, or one input from an unrecorded source, no value is shown | You see the six inputs with their sources and dates | engine test; page test; a test that every source of the versioned file is named in `docs/domain/` |
| AC-2708 | Given the worked example of §4k / When the engine runs it / Then 2,304.319 (year end), 2,405.780 (mid-year), terminal share 86.1%; the Base growth for ever is 3.00% at a risk-free rate of 4.96% and 2.40% at one of 2.40%, with the line "held at the risk-free rate" only in the second case, and the table's growth columns are 3.0 to 1.0 and 2.4 to 0.4; the third example gives 1,338.969 and 1,404.323 with tax of 0, 0, 4.104, 35.521 and 60.249 and a terminal share of 108.3%; growth for ever at or above the cost of capital, is refused in the words of §4m; a return on new capital below a growth above zero, growth above the lower of the risk-free rate and 3%, or growth within one point of the cost of capital, is accepted with its warning | You see "Terminal value: N% of the value" beside the value | engine tests, limits included |
| AC-2709 | Given the worked example's bridge and an invented company with every bridge line / When the bridge runs / Then 20.56 and 21.21 a share; the lines add up to the cent; operating lease liabilities are shown and not taken off; the share count is that of the balance-sheet day (equity 1,000, 100 shares then and 95 on the newest cover: 10.00, not 10.53); a newest count more than 1.2 times the old one or less than the old one ÷ 1.2 (150 against 100, a 3-for-2 split) gives no value per share and names both counts, and any change above 5% gives the warning with both counts; preferred shares with no amount in the data give no value per share, or the amount "typed from print" with its page, as question 5 is answered | You see the bridge line by line, with the line on operating leases and its reason | engine tests (identity 4); page test |
| AC-2710 | Given five years of history / When Bear, Base and Bull are made / Then growth and margin follow the table of §4b, the other drivers are equal in all three as long as the owner has set none of them for one case alone, no probability or weighted value exists in the answer, and values in any other order than Bear, Base, Bull (a Bull below Base; a Bear above Base) are returned unsorted, each with the reason its test chose: a loss in the growth years, a return on new capital below its cost, or neither | You see three values with their assumptions under each, and no percentage of likelihood anywhere | engine tests (identity 10) |
| AC-2711 | Given a Base valuation and a price / When the implied growth is solved and put back / Then the value equals the price to half a cent; where no solution exists the second fixed sentence says so with both end values; where two exist the third names both, lowest first; the search covers −20% to +60% whatever the rule's limits; the difference is (value ÷ price − 1) with one decimal | You read one sentence on what the price implies, and can switch it from growth to margin | engine tests (identity 7, a no-solution case, a two-solutions case) |
| AC-2712 | Given the page / When a slider is moved / Then all shown numbers come from one new answer; while waiting the old ones are marked not current; when the calculation fails they are removed and one line says so | You move a slider and the three values change within about a second; with the network off you see "could not calculate" | browser test with a slowed and a failed calculation |
| AC-2713 | Given a Base valuation / When the table is made / Then the cell at Base WACC and Base growth (the edge column of growth, not the middle of the table) equals the Base value, each cell equals a single run of the engine with that cost of capital set directly, as the slider sets it, and that growth for ever, so that the table, the football field and the slider give the same value to the cent for the same cost; and a cell that breaks a limit is empty with its reason | You see a five-by-five table with the cell nearest the price marked | engine test |
| AC-2714 | Given one invented case for each warning of §4j / When the block is made / Then exactly that warning stands above the values with its number; a failed audit check of a used period is always among them; a missing input with no stand-in gives no value and names the input | On Boeing you see the warnings above the values | engine tests, one per warning; page test |
| AC-2715 | Given the engine / When the tests run / Then the fifteen identities of §4k hold, the three hand examples and the cost-of-capital example are reproduced to the last shown digit, and the engine's Base value per share for the three control companies equals the control document's to the cent | You read the control document, three companies, and check the arithmetic yourself | engine tests; the control test; the owner's check |
| AC-2716 | Given the page at 375 and at 1280 points wide, for an invented company with five warnings / When it is opened, and then "Assumptions" is pressed once / Then before the press the block holds the method with its reason, the three values, the price and its date, the three differences, the implied sentence, the case switch, the four sliders, three warning lines and "2 more", and no other field, switch or button that changes a value; after the one press a field for every id of §4m's table is on the page, the thirty year fields included, with no further press; the page does not scroll sideways at either width | You open it on your phone and on the laptop; one press shows every assumption | browser test at the two widths that counts the controls before the press and finds every id after it; pictures sent to you |
| AC-2717 | Given every fixed sentence form and label of the block / When the check of banned words runs / Then none of cheap, expensive, undervalued, overvalued, buy, sell, hold, upside, target, fair value, worth appears, and each assumption carries the word "assumption" | You read the block and find no advice | the banned-words test of stage 1, extended |
| AC-2718 | Given a company with four confirmed peers, and one with two / When the peer-multiple check is made / Then the first shows a value per share at the peers' median for each multiple with the peers named, the second says "fewer than three peers"; a multiple of a negative figure is not shown; a company valued at its own multiple gets its own stored price back to the cent, by the lines and the share count of stage 1's enterprise value, with no carrying forward | You see the check beside the headline | engine tests |
| AC-2719 | Given block 1 and Compare / When they are opened / Then their value is the engine's Base value of the recommended method at the rule's values, equal to the block's own to the cent, and nothing was stored | You see "our value beside the price" on top of the page and in Compare | page tests |
| AC-2720 | Given the five growth rates 0.2%, 61.4%, 65.5%, 114.2%, 125.9% and the five margins 15.7%, 37.3%, 54.1%, 60.4%, 62.4%, with a last year of 65.5% and 60.4%; the second hand example with a last year's growth of 40%, of 14%, a margin of 30%, and both; a series of four values; a last year 6 points below the Bear; a last year's growth of 160% / When the engine looks for a last year far outside / Then: growth is far above (65.5% against a rule value of 25.0%) and the margin is not (60.4% is the Bull); the "as if" values are 39.60 (growth 40%), 33.31 (margin 30%) and 64.92 (both) against 20.56; 14% against a Bull of 10% gives no sentence (4 points); the four-value series gives a sentence only where the limit cut the rule's value; the case below gives the same sentence with "below"; 160% gives the sentence that ends "too far from any history to carry forward" and no figure; the sentence always holds the words "not a forecast"; the "as if" value is in no scenario, no slider mark and no headline | On Nvidia you read one sentence above the values, with the rule's 25.0%, last year's growth and the value if it held | engine tests with these numbers; page test of the three sentence forms |
| AC-2721 | Given the parts of §4c's example (4.50%, 4.60%, 0.90, debt weight 20%, spread 0.89%, tax 21%) / When the owner sets the beta without debt to 1.10, the premium to 5.00% and the debt weight to 30%; then each alone; then the weight for beta apart at 20%; then WACC directly at 8.00% / Then β 1.4724, kₑ 11.862%, WACC 9.581% and 18.45 a share against 8.418% and 23.12; alone 9.299%, 8.763%, 8.307%; apart 7.898% with the line that the two weights were set apart; directly 8.00% gives 25.33 at the balance-sheet day and 26.09 on the day of the price 120 days later, carried at the parts' cost of equity of 9.458% (not 25.98, which 8.00% would give); the parts stay shown and the line reads "set directly at 8.00%. The parts below do not make it; they would give 8.42% …"; changing a part then does not move the value at the balance-sheet day by a cent (the risk-free rate from 4.50% to 4.00% moves none); a risk-free rate of 2.50% does move it, because the suggested growth for ever falls to 2.50%, and the sentence of growth for ever says that the risk-free rate still sets its suggestion; a spread typed after a cost of debt counts and the cost of debt is shown "not used", and the other way round; one weight set makes the other follow | Under "Assumptions" you change a part and see the cost of equity and WACC follow; you move the WACC slider and read that the parts are not used | engine tests with these numbers (§4m, examples a and b); page test of the line |
| AC-2722 | Given the second hand example / When year 3's growth is typed as 0%, then the slider is moved from 10% to 20%, then year 3 is cleared / Then 19.02; then 22.27 with years 1 and 2 at 20% and year 3 still 0% and still marked; then 25.94; in the ten-year engine a typed year 7 leaves years 6 and 8 exactly on the slider's path | Under "Assumptions", in "More detail", you type one year, move the slider, and see your year stay and stay marked | engine tests (§4m, example c; the path formula); page test of the mark and of clearing one year |
| AC-2723 | Given a cost of capital of 9% / When growth for ever is set to 2%, to 9%, to 9.5%, to 8.5% and to a value above the risk-free rate, and the return on new capital to 12% and to 0% / Then 2% and 12% are used; 9% and 9.5% are refused with "Growth for ever of 9% is at or above the cost of capital of 9% …" and the last accepted values stay, marked; 8.5% is accepted with the warning "within one point"; a value above the lower of the risk-free rate and 3%, or below −2%, is accepted with its warning; a return of 1% against growth of 2% is accepted with its warning; a return of 0% with growth of 2% is refused in its words | You try a growth above the cost of capital and read at once why it cannot be | engine tests of each refusal and warning |
| AC-2724 | Given the worked example's bridge (cash 200, debt 500, minority interests 50, 100 shares; 20.56 a share) / When the owner sets debt to 400, then, with debt still 400, the share count to 110; and the share count to 110 alone / Then 21.56, then 19.60; alone 18.69; both lines are marked "changed by me"; the weights of the cost of capital do not move and one line says that the bridge's debt is his and the weights rest on the filing's 500; no row of figures or measures was written; an amount below zero is used with a warning that names the line | You change the debt in the bridge and see the value and the mark | engine tests; database row counts; page test |
| AC-2725 | Given the table of §4m / When the page is built for an invented company / Then every id of the table has, beside it, a suggested value, a sentence why with every slot filled, a source and a date; a changed input also shows the owner's value; "back to the suggestion" on one input restores that one alone; "return all" clears every value of mine in all three cases, typed years, a case's own values and the cost of capital set directly included; no sentence contains an empty slot | Under "Assumptions" every line shows the suggestion, why, where from and when; one press brings one back, another brings all back | engine test over every id; page tests |
| AC-2726 | Given the three cases / When the owner changes Bull's growth, types a year of Bear's margin, sets the risk-free rate for all three, then the equity risk premium and the debt in the bridge only for Bull, then clears Bull's premium / Then after each change of one case Base and the other case do not change by a cent; the risk-free rate for all moves all three; Bull's own premium beats the value for all and, cleared, Bull returns to the value for all; the engine accepts every id of the table in each case and for all; the sensitivity table, the implied assumption and the sentence of §4l are calculated on Base and carry the word "Base" | You switch to Bull, move its growth or set its own cost of capital, and see only Bull change | engine tests; page test |
| AC-2727 | Given each hard refusal of §4m's table and each sensible range / When a value on the wrong side is set by field, slider or address / Then each refusal shows its own sentence at the input and no value on the page changes; each out-of-range value is used and shows a warning with the range, and so are a negative bridge amount, a negative spread, a tax rate below zero, a margin of 100% and a return on new capital below growth for ever; weights of 30% and 60% are refused with "add up to 90.0%"; a beta of −0.1 is refused; an unknown id is refused | You type a beta below zero and read why it is not accepted; you type a growth of 70% and get a value with a warning | engine tests, one per row of the table; page test |
| AC-2728 | Given the second hand example / When growth is set to 25% and the cost of capital directly to 10.00% / Then the list shows 28.98 and "+8.42 dollars, +41.0%" for growth alone, 17.15 and "−3.41 dollars, −16.6%" for the cost of capital alone, 24.02 and "+3.46 dollars, +16.8%" together, each shown effect equal to the difference of the two shown values, and the fixed line that the single effects need not add up; with one change the line is absent; the order in which the two were set changes nothing | You see beside each of your changes what it did to the value | engine tests (§4m, example d) |
| AC-2729 | Given the owner, a viewer and nobody signed in / When the owner saves a case, saves it again under the same name, puts it away, and opens the first after the risk-free rate, the cash of a newer report and the rules' version have changed; and the others ask for it / Then two rows exist and none was changed; the list shows the newest; the opened case is calculated anew, beside today's suggestion, with "Since you saved this on …" naming exactly the three things that changed; a row holds the owner's values, the stored figures and held source values with their documents and dates, the close and the versions, and no number the engine calculated by a rule (no suggested growth, margin or WACC, no value per share); the row is read only through `ownerOnly()` and the cache test finds it kept nowhere between requests; at 20 names a new name is refused while putting away and bringing back still work; a saved id that is no longer an input is named and not used; a viewer and nobody read 0 rows; no role can update or delete; the address holds the case's id and no name | You save a case, come back another day, open it and read what has changed since | database access tests; a test that builds a row from an engine answer and fails on any key or number of that answer beyond the allowed ones; the cache test of [[REVIEW]]; page tests |
| AC-2730 | Given invented companies: one with two growth rates; one with five loss margins and a confirmed group (examples a and b of §4n); one with a confirmed group whose row is missing; one with no confirmed group; one with no stored tax rate; one whose own sales to capital has the middle 39.13, one 9.9, one 10.0 and one at or below zero; a bank / When the suggestions are made / Then the first takes the group's growth and the Bear and Bull of example (c) or (d); the second gives margins of 7.95, 8.65 and 9.35%, and 4.0, 8.0 and 12.0% where "half" binds; the third takes the market's row and the sentence of step 3; the fourth a beta of 0.90 and the fifth a tax rate of 21%, each with its own sentence; sales to capital is 10 with the sentence "… above the rule's limit of 10; 10 is used." and no "Weak:", 9.9 and 10.0 as they are with no sentence, and the group's figure with "Weak:" for the last; Bear, Base and Bull come out for every one but the bank, which gets no suggestion at all; each "Weak:" sentence stands at the field and at the result of each case that uses it, and leaves the case in which the owner sets the input; no company's price is an argument of any rule | On Boeing you read "Weak: …" beside the margin and under each of the three values; on Apple you read that 10 is used | engine tests, one per row of §4n's table and per example (identity 15); a test that the functions of the rules take no price; page test of the two places of the sentence |
| AC-2731 | Given invented companies that lack, one each, borrowings, cash, the share count with and without a diluted average of the year, revenue of year 0, an amount of preferred shares / When the valuation is asked / Then each shows an empty field with the sentence that names the fact and its period, and no value per share, with "No value: {fact} is missing."; no average stands in; the company without a count but with the diluted average of the same fiscal year gets its value (1,000 ÷ 102 = 9.80) with the sentence "No share count is stored for {year}; this is the diluted average of that year …", and a stored count beats the average | On Alphabet you read that the share count is the diluted average of the year | engine tests, one per fact; page test |
| AC-2732 | Given the second hand example and the cases A1 to A4 of §4d; R₀ equal to the cost; growth for ever of zero; Bear qualifying and Bull not; a cost set directly above the middle return; a sensitivity table and an implied growth for a qualifying company / When the terminal value is made / Then TV is 2,555.693 (20.44 a share) with a middle of 21%, with R(1) to R(3) of 21.0000, 19.4466 and 18.0943%, the first year after the forecast earning the start itself; 2,653.355 (21.23) at the limit of 30%; 2,284.883 (18.26) with a middle of 8%, with four returns, and with growth for ever below zero; where the capital at the start of year 10 is at or below zero the start is the lower of the middle and 30%; 2,570.494 (20.56) with the owner's 12%, held for ever; identity 14 holds; DCF and economic profit agree; each case carries its own start and its own sentence; with the cost set above the middle the rule is not used; the table's cell at Base's cost and growth equals Base to the cent, and the implied growth put back gives the price to half a cent; the field's sentence names the three candidates, the cost, and the words "are judgements" | Under "Assumptions" you read where the return starts and that it halves every 5 years; you type your own return and it stays for ever | engine tests with these numbers; page test of the sentence |
| AC-2733 | Given a Base valuation and the versioned file with the source's inputs of a month; the same file with one input missing; an invented index whose value under our rules equals its level at a known premium / When the page is made / Then under the sensitivity table stands exactly one line that begins "With a premium worked out under our own rules:", with the premium, the source's premium, the Base value it gives and the words "Not our rule"; the solver returns the known premium of the invented index to a hundredth of a point; the three values, the sliders' marks, the table's cells, the implied assumption and the suggestion of `equity_premium` are the same to the cent with and without the line; with an input missing the line says "not available" and names it | You read one line under the table and nothing else changes | engine tests; page test that compares the page with and without the line |
| AC-2734 | Given the three invented cases (a), (b), (c) of §4o and the recorded SEC answers of Alphabet and Tesla / When the quarters are read / Then (a) gives 110 with no mark, also after the later report names a further line; (b) gives 310 with the mark "assumes no second change within the year" and "the first reports give 300"; (c) is empty and its reason names 2,000, 1,500 and 1,560 and the answers 500 and 440; Alphabet's depreciation of the fourth quarter of 2025 is 6,040 and its twelve-month EBITDA 185,891, marked as lacking the unnamed amortisation; Tesla's net income of the fourth quarter of 2024 is empty and names 2,317 and 2,128; every figure that existed before the rule is unchanged; a figure built on a marked one carries the mark | In the quarters table you press the mark and read the two amounts, their names and their generation | tests of the reading on invented and recorded answers; a test that counts the unchanged figures |
| AC-2735 | Given the invented company of §4b (net operating assets 900, 1,000, 1,100; long-term investments 200, 220, 240) with equity-method amounts in every year, with the first year's missing, and with a year outside the six in use missing; and Microsoft's recorded answers / When invested capital and the bridge are made / Then 1.91 and 1.89 with 180 added in the bridge; 2.03 and 2.01 with 240 added and the sentence that names the years; the year outside the six changes nothing; never 1.96; with the amounts in every year and the income proven outside operating income the whole line leaves capital in every year (2.03 and 2.01) and 240 is added, with no sentence, as before the rule; for Microsoft the five values 2.02, 1.58, 1.21, 0.97 and 0.87, Base 1.21 and no stand-in, the bridge adding 36,348, and the sentence that the income cannot be told with the 12,000 and its amount per share | On Microsoft you read its own sales to capital with the sentence on equity-method investments | engine tests; the control document for Microsoft |
| AC-2736 | Given a company with yearly margins of 5, 2, 6, 11 and 11%; one whose margin is a stand-in; one whose middle and newest margin are equal; one whose Base has no value / When Sensitivity is opened / Then exactly one line begins "With a margin half way to the newest year:", with 8.50% in place of 6.00% and the Base value a separate run with 8.50% typed as the margin gives, to the cent; "not available" with the reason for the second and the fourth; "nothing changes" for the third; and the three values, the sliders' marks, the table's cells and the suggestion of the margin are the same to the cent with and without the line | You read one more line under the table and nothing else changes | engine tests; page test |
| AC-2737 | Given a valuation with Bear, Base and Bull, one from the company's own figures, one whose margin is a stand-in, one whose Bear margin the owner typed, and one whose three values are equal / When the page, its phone view and the PDF are made / Then the sentence of REQ-2735 that fits stands once beside the three cases in each, and none where the three values are equal or there are no three cases | You read how far to trust the range | page test, browser test at 375 and 1440 px |

## 6. Success measures and evals

The owner's measure, in his words: "Code calculates every number", and "If something does not fit, leave out scope,
never checks of figures."

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-2701 | The engine against the hand calculations | 15 of 15 identities; the three worked examples and those of §4d, §4n and §4o to the last shown digit; 3 of 3 control companies to the cent | the engine's tests, in the `unit` gate | every change |
| M-2702 | A number on the page that the engine did not return | 0 | the web test of AC-2702 | every change |
| M-2703 | Rows written by opening or moving | 0 | the database test of AC-2703 | every change |
| M-2704 | Time from letting go of a slider to the new values, on the live site, warm | at most 1.5 seconds in 19 of 20 tries; measured, and written down with the date | a measured run on the ten companies before the show | before the show; then monthly |
| M-2705 | The ten companies | each shows a value or names the missing input; every warning read by the owner once | the pilot's list in PLAN-0018 | at the show |

No AI model writes anything in this specification, so it has no eval set of its own; the agents' task brings its own
(§10).

## 7. Non-functional requirements

- **Cost.** No AI model runs, so no tokens are used by opening or moving. The calculation uses the hosting plan's
  free allowance ([[vercel-hobby]]: 1,000,000 function calls and 4 CPU-hours a month); one call is one valuation with
  its table, and a slider sends one call when it is let go or after a pause of a quarter of a second, never one for
  each step.
- **Speed.** M-2704. The engine uses only Python's standard library.
- **Security.** The calculation takes numbers and a few fixed words (method, driver, timing); every input is checked
  against its type and range and anything else is refused; it reads no file named by the request, no database and no
  address. Text from a filing never reaches it. A viewer cannot reach it (REQ-2701).
- **Accessibility.** Each slider can be moved by keyboard and has a number field beside it; a touch target is at
  least 44 points; no information is given by colour alone.
- **Language.** English, in the owner's plain register; no Georgian text is shown.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| A Python calculation cannot live beside the site on the hosting plan, or is too slow | sliders cannot be built as decided | PLAN-0018 T0 proves it on a preview before anything is built on it; the fallback is named in ADR-0120 and is the owner's choice |
| A rule gives a Base nobody would use (a company that grew 100% a year; a margin from two bad years) | a value that looks precise and is not | limits with a warning naming the history's own value; the rule and the five years are shown; the owner moves the slider |
| A new line (long-term investments, pension deficit, diluted shares) is mapped wrongly | a wrong value with a right-looking source | proof on the real filings and comparison with the printed reports before use, as in stage 1; the control calculations |
| Book values stand for market values of debt and of non-controlling interests | a small error for most of the ten, larger for Boeing | stated on the page as a limit |
| The share count of a company with several classes | value per share wrong by a class | stage 1's refusal rule; the stand-in and its warning; Alphabet and Meta checked by hand in the pilot |
| Lease-adjusted EBITDA may count some lease amortisation twice ([[companies-first-comparison]], "Not verified") | the peer-multiple check on EV to EBITDA | the check uses the plain EBITDA, never the lease-adjusted one |
| The time: nine days beside other work, the last week on a smaller plan | not everything fits | the order of PLAN-0018: checks first, scope last; REQ-2719, then parts of REQ-2718 and REQ-2713 fall first |
| The 10-year yield is not yet read from the Board's file when the page is built | no risk-free rate the valuation may show | the move is a task of its own, started 2026-12-30; until it is merged the engine's tests use a typed rate and the page shows no value |
| Gains outside the business (Alphabet, Amazon: income before tax far above operating income) leak into a driver | profit that will not repeat valued as if it would | §4b, "Gains outside the business": no driver takes them in; a test with an invented company whose other income is ten times its operating income, and one whose gain on a disposal stands inside operating income (Boeing's case), worked by hand in the control document |

## 9. Decided by the owner on 2026-12-30

"THE VALUATION, my answers to the eleven questions: your recommendation on 1, 2, 3, 4, 5, 7, 8, 9 and 10, with these
two changes: 6: (b). Move this one series, the 10-year yield, to the Board's own file now. This is my word on D-703
for this series only. 11: growth for ever is the lower of the risk-free rate and 3%, not the risk-free rate itself;
new investment earns the cost of capital, as you say. And: when growth or margin of the last year lies far outside
the company's own five years, as with Nvidia, the page says in one sentence that the rule brings it back to its
history and what the value would be if the last year held." — **owner**, 2026-12-30. So, one line each:

- **1 — where the value is calculated:** the Python engine answers the page (ADR-0120). Decided.
- **2 — the methods:** DCF as the headline, peer multiples as the check that can be chosen, the economic-profit
  reading; residual income on equity, dividend discount and the sum of the parts are named "not in this stage".
  Decided.
- **3 — the base year and the timing:** the last fiscal year, cash from the middle of each year, the value carried to
  the day of the price at the cost of equity (since 2026-12-31 also when the owner set the cost of capital directly,
  §4m, rule 2); year-end timing is a setting. Decided.
- **4 — leases and pensions:** the plain basis throughout; a pension deficit is taken off where the line is read.
  Decided.
- **5 — Boeing's preferred shares:** the amount is taken off. The question as put recommended (a), "typed from print". The owner
  was told of the better source in the chat at 09:52 on 30 December and answered at about 10:50 "your
  recommendation on 1, 2, 3, 4, 5, …"; the recommendation standing at that hour was the better source: the annual
  report's own data file carries the 5,750 under a standard name ([[companies-first-comparison]], "Segments"). It is read from that file;
  typed from print stays only as the marked fallback (§4f, step 7). Decided.
- **6 — the risk-free rate:** **(b), changed from the recommendation.** The 10-year yield is read from the Federal
  Reserve Board's own file; the stored series keeps its id (§4c). This is the owner's word on D-703 for this one
  series. Decided.
- **7 — the equity risk premium:** Damodaran's implied premium, held, with today's rate added; its own day and rate
  shown, the warning at half a point. Decided.
- **8 — beta and the cost of debt:** the industry's beta adjusted for the company's debt, the group confirmed by the
  owner; the synthetic rating's spread with the floor for a company with losses. Decided.
- **9 — the rules for Base, Bear and Bull:** as §4b and §4e. Decided.
- **10 — when history gives no usable value:** the industry's operating margin stands in, marked; sales to capital
  has no stand-in and the owner sets it. Decided. *Changed by the owner on 2027-01-01 (§9c, 1): every input has a
  stand-in in a fixed order, sales to capital included.*
- **11 — growth for ever:** **changed from the recommendation.** The lower of the risk-free rate and 3%; new
  investment after year 10 earns the cost of capital (§4d). Decided. *Changed in one part on 2027-01-01 (§9c, 2):
  for a company with five yearly returns of its own above its cost, the return starts higher and falls slowly.*
- **Added by the owner:** the sentence on a last year far outside the company's own history, with the value "if the
  last year held" (REQ-2720, §4l).

### The questions as they were put (kept as the record of the options; the answers are above)

**[Changes the building]** marked a question whose other answer changes what is built or how long it takes.

1. **Where the new value is calculated when you move a slider. [Changes the building]** Moving a slider must give
   a new value at once, and something has to calculate it. It can be the one Python engine that also passes all the
   checks, or a second copy of the formulas inside the browser.
   *Options:* (a) the Python engine answers the page over the network: one set of formulas, about a second for an
   answer; (b) the formulas written a second time for the browser and held equal to Python by a test: no waiting, but
   two calculations to keep equal for ever, and about two more days of building.
   *Recommendation:* (a), decision record ADR-0120.
   *If nothing is said:* the first task proves (a) on a test copy of the site, and the engine and its checks are built
   meanwhile; the page itself waits for `/approve adr 0120`.
2. **Which valuation methods this stage offers. [Changes the building]** Your order names five methods, "each
   offered only where it fits". Not all five can be built and checked for ordinary companies in nine days.
   *Options:* (a) the DCF on free cash flow to the firm as the headline; peer multiples beside it as the one check
   that does not share the forecast, which you can also choose as the headline; the economic-profit reading of the
   DCF. Residual income on equity and the dividend discount model come with the banks, the sum of the parts when
   figures by segment can be read; each is named on the page with its reason. (b) Residual income on equity and the
   dividend discount model built now as well: about three more days, because they need a forecast of debt and of
   dividends.
   *Recommendation:* (a).
   *If nothing is said:* (a). If time then runs out, peer multiples are the first method to fall; that would leave one
   method only, so it is not dropped without your yes.
3. **Which year the valuation starts from, and when in the year cash arrives. [Changes the building]** A valuation
   starts from one year's figures and one balance sheet, and discounts each year's cash from some point in that year.
   *Options:* (a) the last full fiscal year, the only periods we have compared with the printed reports; cash from the
   middle of each year; the value carried from the balance-sheet day to the day of the price at the cost of equity.
   (b) The last twelve months with the latest quarter's balance sheet: fresher, but the quarterly figures have not
   been compared with print. (c) As (a), with cash at each year's end.
   *Recommendation:* (a).
   *If nothing is said:* (a), with (c) kept as a setting.
4. **Leases and pension deficits on the way from the value of the firm to one share. [Changes the building]**
   Operating leases can be treated as a running cost or as debt, but never as both; a pension deficit can be taken off
   or left out.
   *Options:* (a) the plain basis throughout: operating leases stay a cost and are not taken off as debt; finance
   leases are debt; a pension deficit is taken off at its balance-sheet amount where the line can be read from the
   filing. (b) Operating leases as debt throughout (the lease-adjusted basis): a second complete valuation to build
   and check.
   *Recommendation:* (a).
   *If nothing is said:* (a).
5. **Boeing's preferred shares, whose amount is only in the printed report. [Changes the third control company]**
   Boeing owes the holders of its preferred shares 5,750 million dollars. The SEC's data do not carry that amount, and
   by stage 1's rule a company with preferred shares of unknown amount gets no value per share.
   *Options:* (a) the amount is typed from the printed report into a file in the repository, with the report, its
   page and the date, and shown on the page as "typed from print"; it is taken off the value, and its conversion into
   common shares is not modelled. (b) Boeing shows "no value: the amount of the preferred shares is missing", and you
   name another loss-making company as the third company for the control calculations.
   *Recommendation:* (a).
   *If nothing is said:* (a), and the control document shows you the amount with its page, to check.
6. **Where the risk-free rate comes from.** Every cost of capital starts from the yield of the 10-year US Treasury
   note. The site already stores that yield every night from FRED, whose terms forbid storing (your open decision
   D-703); the valuation would be a new use of that stored figure.
   *Options:* (a) use the stored figure now, with FRED's credit line; the valuation follows by itself when that series
   moves to the Federal Reserve Board's own file. (b) Move that one series to the Board's own file first; the reader
   is written and not switched on, and it needs your word on D-703 for this series and about half a day. (c) You type
   the rate with its date and change it when you wish.
   *Recommendation:* (a): nothing more is stored than today, no new series is asked of FRED, and only you see the
   page.
   *If nothing is said:* the terms question is not decided for you: the rate is a field you type, as in (c), built so
   that (a) or (b) is switched on by one setting when you say so.
7. **The equity risk premium: whose figure, and how it is joined to today's rate.** The premium is the extra yearly
   return investors ask for shares over Treasury notes; no official figure exists. A published premium is solved
   against the Treasury rate of one day, and we would add it to the rate of another day.
   *Options, the figure:* (a) Aswath Damodaran's implied premium, published monthly: 4.62% on 1 December 2026, solved
   against a Treasury rate of 4.96%; his site allows use with his name. (b) A figure you set yourself.
   *Options, the joining:* (i) hold the premium, 4.62%, and add today's rate; (ii) hold the implied return on shares,
   9.58%, so that the premium is 9.58% less today's rate.
   *Recommendation:* (a) with (i). The premium is the figure the source publishes and renews each month, and with (i)
   a company's cost of equity moves when rates move; with (ii) it would stand still for an average company until the
   next month. The page shows the premium's own day and rate beside today's rate, and warns when the two rates are
   more than half a point apart, with the cost of equity under (ii) beside it.
   *If nothing is said:* (a) with (i), labelled "assumption" with its source.
8. **Beta and the cost of debt.** Beta says how much riskier than the market a company's shares are; the cost of
   debt is what it would pay to borrow today. Neither can be read from a filing.
   *Options, beta:* (a) the average beta of the company's industry from Damodaran's table of January 2026, adjusted
   for the company's own debt; I propose one industry group for each of the ten and you confirm it. (b) A beta
   measured on the company's own share price: one company's measurement is noisy.
   *Options, cost of debt:* (a) the risk-free rate plus the spread that Damodaran's table gives for the company's
   interest cover; for a company with losses, the higher of its own average interest rate and the risk-free rate plus
   the spread of a BBB rating. (b) The company's own average interest rate always.
   *Recommendation:* (a) for both.
   *If nothing is said:* (a) for both; a company whose industry group you have not confirmed shows no value until you
   pick one.
9. **The rules that set Base, Bear and Bull.** Each starting assumption must come from the company's own history by a
   rule you can see, not from a model's opinion.
   *Options:* (a) Base is the median of the company's own last five yearly values, for revenue growth, operating
   margin and sales to capital; Bear and Bull are the second lowest and the second highest, for growth and margin
   only. Growth made by the rule is held between −5% and +25%, runs five years, then moves in five equal steps to the
   long-run growth; the margin reaches its target in year 5. The cost of capital is the same in all three, and no
   probabilities are attached. (b) Another window, other limits or another choice of what moves, named by you.
   *Recommendation:* (a).
   *If nothing is said:* (a); each rule is one line of a settings file, and you can move every value with a slider.
10. **What stands in when the company's own history gives no usable value.** A company with losses has no margin of
    its own to return to, and a company that needs almost no capital (its customers pay in advance) has no meaningful
    sales to capital. Boeing may be both.
    *Options, the margin:* (a) the operating margin of its industry group from Damodaran's page stands in, marked as
    not the company's own; that page calls its figures a reference, not a level. (b) No value until you set the
    margin yourself.
    *Options, sales to capital:* (a) no value until you set it yourself, with the reason shown; (b) I first read an
    industry table of sales to capital, record its terms and definition, and use it as a marked stand-in.
    *Recommendation:* the margin (a); sales to capital (a), because no such table has been read yet.
    *If nothing is said:* so; a company in that case opens with "set sales to capital" in place of a value, and its
    control calculation uses a value you name.
11. **Growth for ever after year 10, and what new investment earns then.** Most of a DCF's value lies after the
    forecast, so these two assumptions weigh most.
    *Options:* (a) growth for ever equals the risk-free rate, which is also its upper limit, and new investment earns
    exactly the cost of capital, so growth after year 10 adds no value; under "More detail" you can raise that return
    for a company you judge will keep its advantage. (b) A lower fixed growth that you name, or a return above the
    cost of capital as the starting assumption.
    *Recommendation:* (a).
    *If nothing is said:* (a).

## 9c. Decided by the owner on 2027-01-01

The owner's words, from the three orders of that day (D-793, D-795, D-796), and where each stands in the text:

1. **Suggestions.** "Suggestions: YES, with one change. Where the company's own sales to capital is above 10, take
   10, the limit itself, not the industry's average; otherwise 9.9 keeps 9.9 and 10.1 falls to 3.62. Mark it in one
   sentence. … where the company has its own value, no stand-in is used." → §4n, §4b, REQ-2730. It replaces answer
   10 of 2026-12-30.
2. **The return after year 10.** "A: YES, with at least five years of own returns and an upper limit." and "YES:
   30 % as the upper limit for A." → §4d, rule A; REQ-2708. It changes answer 11 in one part.
3. **The premium.** "B: NO as the rule. The premium of the source stays. With B our values would follow the index,
   and that is fitting to the market's price. Show B only as one line in Sensitivity: "With a premium worked out
   under our own rules: ..."." → §4c, §4g, REQ-2731. Answer 7 stands.
4. **Restated figures.** "Restated figures: YES. Mark the figures that rest on the assumption that nothing changed
   twice within a year." → §4o, REQ-2732.
5. **Facts.** "YES: borrowings, cash, share count and the other facts stay empty and say what is missing. The
   diluted average of the same year for a missing share count is allowed, because it is the company's own figure."
   → §4n "Facts", §4f.
6. **Equity-method investments.** "YES to way 2 as a general rule, if it means this: where the equity-method amount
   is not reported in every year, it is taken out in no year, so that all years are measured alike. The value of
   these investments is still added in the bridge, once." → §4b, §4f step 3, REQ-2733.
7. **The middle of five years.** First "The rule of the middle stays until the test is done" and "Trend: no rule
   now."; after the test: "YES: the middle of five stays for all three inputs." and "YES: one line in Sensitivity,
   "With a margin half way to the newest year: ..."." → §4b, §4g, REQ-2734.
8. **The range from Bear to Bull** is studied, and nothing of it is a rule yet. "Until then the page says in one
   sentence beside the three cases that the range comes from the company's own past and has been too narrow in most
   cases." → REQ-2735.
9. **When.** "Nothing goes live before I have seen the issue of 3 January."

## 9a. Open questions

Eight points where the owner's words leave something to settle, one sentence and one recommendation each. The text
above is written on the recommendation; a word from the owner changes it before approval.

1. **The premium line:** "our own rules" now hold rule A, and the line can be made with it on the index (3.61% in
   the study) or without it (3.07%). *Recommendation, written so in §4g:* with it.
2. **Equity-method income:** where the whole line is added in the bridge and the income of these investments is
   inside operating income, the amount is counted twice (Microsoft at the worst 12,000 million, about 1.70 dollars
   a share). *Recommendation, written so in §4b:* the owner's wording, with the sentence on the page that says it.
3. **Rule A and growth for ever below zero:** there a higher starting return would lower the value.
   *Recommendation, written so in §4d:* the rule is not used when growth for ever is below zero.
4. **Rule A when the start comes out at or below the cost,** because the forecast's year 10 earns less than the
   history did. *Recommendation, written so:* the rule is not used and the return is the cost.
5. **Rule A and a return the owner types.** *Recommendation, written so:* that number is held for ever and
   does not fall; only the suggestion falls.
6. **Long-term investments and a pension deficit that cannot be proven** count as nothing with a warning, by the
   text approved on 2026-12-30 (§4f steps 3 and 6), while the owner's new word says a missing fact stays empty and gives no
   value. *Recommendation, and not changed here:* keep the two as they are, because leaving out an asset or taking
   off no deficit is said on the page and an empty value for every such company would be the "No value" the owner called
   a fault; only borrowings, cash, the share count and the others of §4n's list leave the value empty.
7. **A missing fact the owner types** (borrowings, cash) is allowed by §4m, marked "changed by me", while the owner's word
   says the field "stays empty". *Recommendation, read so:* empty of any stand-in, open to the owner.
8. **Rule A never starts above the return the forecast itself shows in year 10.** The study of 2027-01-01 had this
   condition, but the paper the owner answered did not show it. On that study's figures it changes none of the ten.
   *Recommendation, written so in §4d:* keep it, so that new money never earns more than the forecast says.

Not in this text, by the owner's word: a rule for a clear trend ("no rule now"); another rule for the range from Bear to Bull
(studied, D-796); and the second, third and fourth view beside
"From history" — analysts' forecast, the owner's own judgement with its reasons, deep analysis — which is studied only
(D-794) and would be a text of its own.

## 9b. Seven choices of the builder, for the owner to know

Seven choices in §4m were made by the builder to settle the owner's nine points exactly; each is small, each is one
rule in one place, and the owner can change any of them by a word before approval:

- a bridge amount of his changes the bridge only, not the weights of the cost of capital (rule under REQ-2724);
- the debt weight that goes into beta follows the weights' debt weight until he sets it apart (rule 4);
- at most 20 names of saved cases for one company and 50 saved versions of one name (§4m, "Save my case");
- a typed year does not bend the slider's path around it (rule 7);
- the sensitivity table, the implied assumption and the sentence of §4l belong to Base, whichever case is shown (rule 8);
- a saved case is never changed: saving again is a new row, and "put away" in place of deleting;
- the figures of year 0 (revenue, operating income, invested capital) are not inputs and cannot be changed.

**Added on 2027-01-01, five more, with the new rules:** the sum of rule A runs over 200 years and the rest is taken
at the cost (§4d, point 5); a yearly return on capital uses that year's own `tax_rate_used` and the series is the
newest unbroken run (§4d, point 1); "every year" for the equity-method amount is the six balance sheets in use
(§4b); the inputs of the premium line may be 45 days old, as the premium itself (§4g); the words of the mark
"assumes no second change within the year" and of the sentences for a missing fact (§4o, §4n).

**Not new: two choices the owner has seen and said yes to,** in the paper "Three rules of the valuation: for
your decision" that he answered on 2027-01-01: Bear and Bull lie as far from a stand-in as the company's own lie
from its own Base; and for a margin never further than half of the stand-in, "a judgement, not a measurement".

The earlier point on the upper limit of growth for ever is settled by the owner's point 7: above the risk-free rate
is allowed with a warning; only at or above the cost of capital is it refused. What is **not verified** is named where it stands (§4b, §4c, §4f, ADR-0120) and is proved by
PLAN-0018 T0 and T2 before anything is built on it.

## 10. What the engine hands to the agents (built after this, in their own small task)

The owner's order of 2026-12-30 names "the agents in the smallest form that is useful (one analyst, one skeptic, one
page of text)". They are not specified here. This stage only makes sure they can be built without touching the
engine. For one company and one set of assumptions the engine returns one document of facts:

- every input with its source, its date and its filing; the kind of company, the recommended method and its sentence;
- the drivers of Bear, Base and Bull with the rule and the years behind each; the forecast year by year; the cost of
  capital line by line; the terminal value and its share; the bridge; the three values per share; the price, the
  differences and the implied assumptions; the peer-multiple check; the sensitivity table; every warning;
- each number once, as the text the page shows, with a name of its own — so that the guard of stage 1's second half
  can refuse any number in an agent's text that is not among them, and any agent's sentence can point to its fact.

The agents get this document and nothing else from the valuation; they calculate nothing, choose no assumption in
their first form, and their text is never needed for the block to work.

## Change history

- 2026-12-30 — first version, a draft for the owner; nothing is built.
- 2026-12-30 — after the review, fourteen points: Boeing's preferred shares (question 5); identity 6 and the terminal
  value with R = WACC said exactly; the share count of the balance-sheet day, splits; the proof a request to the
  calculation must carry; the premium with its own day and rate; rules by the number of values; any order of the three
  values with a reason chosen by code; the stand-ins as the owner's choice (question 10); a floor under the cost of
  debt; τ_T and a third hand example; the peer check by stage 1's own lines; three sentences for the implied
  assumption and the ranges; the risk-free rate as a question (6); the questions rewritten to be read one by one.
- 2026-12-30 — the owner's answers to the eleven questions (§9): the recommendations on 1 to 5 and 7 to 10; 5 from
  the report's own data file; 6 the Board's own file; 11 the lower of the risk-free rate and 3% (§4d, §4g, AC-2708).
  New: REQ-2720, §4l and AC-2720, a last year far outside the company's history and the value "if the last year
  held"; preferred shares inside equity (Alphabet, Procter & Gamble); gains outside the business, driver by driver
  (§4b), with the statutory tax rate when they are large. One small question left (§9a).
- 2026-12-30 — the owner's addition of nine points, "every input has a default … and I can change every one of
  them": §4m (the one table of all inputs, which value wins, typed years, the three cases, what each change did, the
  address, "Save my case", the phone, four examples by hand), REQ-2721 to REQ-2729, AC-2721 to AC-2729. Only the hard
  refusals of §4m refuse; a value outside a sensible range is allowed with a warning (REQ-2708, §4b, §4c, §4d
  follow). REQ-2703 now names the saved case: inputs only, never a result. §9a: nothing open; seven builder's choices
  listed for the owner.
- 2026-12-30 — after the independent review of the nine points, fourteen points: the builder's quarter rule for the
  tax rate is taken out (τ of year 1 stays stage 1's `tax_rate_used`); a gain on disposals inside operating income
  (Boeing 2025: 9,672) is taken out of the margin, the kind test, the interest cover and the return on capital (§4b,
  example f); every input can be set for one case alone (rule 8); refused are only the owner's three and values with
  no formula result, all else warns; cost of debt and spread: the later one counts; WACC set directly also carries
  the value to the price day (25.98); one rounding rule (REQ-2702) and example (d) renewed (25% and 10.00%: +8.42,
  −3.41, +3.46); share count 110 alone 18.69; the main view and "Assumptions" at 375 and 1280 (AC-2716); a saved case
  holds no number made by a rule, is kept until the owner says otherwise, is read through `ownerOnly()`; the range
  of growth for ever; the source of answer 5.
- 2026-12-31 — reopened for one rule, by the owner's order (D-778: "The same assumptions must give the same value
  everywhere on the page"): a cost of capital that is moved counts as set directly wherever it is moved, the return on
  new capital follows it unless the owner has set it, and the value is always carried to the day of the price at the
  cost of equity of the parts. Changed: REQ-2721, §4f step 12, §4g, §4m rule 2 and example (b) (25.98 becomes 26.09),
  §9 question 3, AC-2713 and AC-2721. One consequence the review of the code found, beyond the words of the order: what
  is shown is what is used, so a cost or a growth for ever beside Base's is rounded to the two digits shown (§4g). Bear, Base and Bull keep every value.
- 2027-01-01 — reopened for the rules the owner approved that day (D-793, D-795; his words in §9c). New: §4n, a
  suggestion for every input in the order own, industry, market, with the sentence "Weak: …", Bear and Bull around
  a stand-in, and facts that never get one (REQ-2730, AC-2730, AC-2731); rule A in §4d, the return on new capital
  that starts at the lowest of the company's own middle return, the forecast's year 10 and 30% and whose part above
  the cost halves every 5 years, with its sum, four examples by hand and identity 14 (REQ-2708, AC-2732); the
  premium stays the source's, and one line under the sensitivity table shows it under our own rules (§4c, §4g,
  REQ-2731, AC-2733); §4o, a figure that a later report gives differently (REQ-2732, AC-2734); equity-method
  investments measured alike in every year in use, with Microsoft worked (§4b, §4f step 3, REQ-2733, AC-2735); a
  missing share count takes the diluted average of the same year (§4f). Changed to agree: scenario 4 of §2;
  REQ-2706; §4b (the table by the number of values, the margin, sales to capital above 10 is 10); §4c (beta with no
  confirmed group, the tax rate of year 1); §4e; §4i; §4j; identities 6 and 15; §4m's rows for growth, margin, sales
  to capital, beta, tax and the return on new capital; AC-2706, AC-2707, AC-2715; M-2701; answers 10 and 11 of §9
  keep their record and point to §9c. The middle of five years stays (§4b).
  Points for the owner in §9a. Nothing is built by this text, and nothing goes live before the owner has seen the
  issue of 3 January.
- 2027-01-01 — after a recalculation and the specification review, fifteen points. Rule A: the first year after
  the forecast earns the start itself, R(k) = WACC + (R₀ − WACC) × 0.5^((k − 1) ÷ 5), which is the formula behind
  the values the owner saw; examples A1 and A2 worked again (20.44 and 21.23), identity 14 and AC-2732 with them;
  not used when growth for ever is below zero; a year-10 return that does not exist is left out; the jump from four
  to five returns is named. Each cell of the sensitivity table is a whole run of its own (§4g, §4d), and "the
  return follows" reads "is made anew by §4d" (§4g, §4m rule 2). The premium line: the 30% limit holds for the
  index too, and the range 0.9 to 3.1% belongs to the variant without the slow fall. Equity-method investments:
  amounts reported in every year and income proven outside leave the whole line out as before (§4b, AC-2735), and
  when the rule switches back. The sensible range of the return on new capital reaches 30%. E of §4c keeps the
  newest report's average, apart from step 10. REQ-2710, §3 and §9b follow; the judgements are worded as
  judgements and their sources stand in [[companies-sources]] §12. Seven points for the owner in §9a.
- 2027-01-01 — after the test of the middle of five years on 1,823 companies and its check by a second session (D-796):
  the middle stays for all three inputs, with the result in §4b in place of "under examination"; one more line in
  Sensitivity, the margin half way to the newest year (§4g, REQ-2734, AC-2736); the sentence beside the three cases that
  their range has been too narrow in most cases (REQ-2735, AC-2737). No value changes by this.
