---
id: SPEC-0027
type: spec
title: Companies, stage 2 — the valuation of ordinary (non-financial) US companies, made when the page is opened — the method recommended by the kind of company, the full working, Bear, Base and Bull beside today's price, what the price implies, sliders and a sensitivity table
status: draft
created: 2026-12-30
updated: 2026-12-30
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
no sense; §9 holds the ten questions that are the owner's to decide, each with a recommendation. Wherever §4a to §4j
say "Base", "rule" or a number of years, the value is an assumption of this draft that the owner can change in §9.

## 1. Problem and goal

Stage 1 gives the owner a company's figures he can trust. It carries "no view on the price". The owner values
companies for a living and wants, for the company he opens, "a full valuation made on the site … not a stored result":
the method recommended for that kind of company with one sentence of reason, the whole working open to him, three
values per share beside today's price, and what the price itself assumes. He wants to move the main assumptions and
see the value change at once. Every number is calculated by code from the stored figures; no agent calculates one, and
no other method is averaged into the headline (G20; intent §1 "Valuation", §4 "Never, in any stage of Companies").

This specification serves **G20**, and keeps **G16** (every figure shows its source and date), **G17** (one
definition for a measure) and **G9** (the owner alone) as stage 1 set them.

## 2. Users and scenarios

One user: the owner, signed in, on a laptop or a phone.

1. **A steady company.** He opens Microsoft. The Valuation block says "Recommended: DCF on free cash flow to the firm"
   and why, shows Bear, Base and Bull per share, the stored close with its date, the difference in percent, and one
   sentence on what the price implies. He opens "More detail" and reads the forecast, the cost of capital, the terminal
   value, the bridge and the value per share, each input with its source and date.
2. **He disagrees with an assumption.** He moves the operating margin from 44% to 40%. The three values, the difference
   and the sensitivity table change within about a second. He reloads the page: the 40% is still there, because it is
   in the address. He presses "Back to Base": the rule's values return. Nothing was stored.
3. **A company on weak ground (a bad day for the method).** He opens Boeing: losses in most of the last five years,
   negative book equity. The page still values it, but says in plain words what it stands on: "The margin target is
   not from this company's own history", "The terminal value is 86% of the value", "The synthetic rating is not used:
   operating income is negative". No warning is hidden and no number is dressed up.
4. **The data is missing or stale (a bad day for the data).** The stored close is nine days old, or the 10-year yield
   was not refreshed, or an audit check of the last annual report failed. The page says which, with the date; where an
   input is missing altogether, the value is not shown and the page says which input is missing. It never fills a gap
   with a guess.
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
  last and first to fall (PLAN-0018).
- **Out, with the reason:**
  - banks, insurers and other financial companies — after stage 2, "with their own method: residual income on tangible
    book, no WACC, no EBITDA" (owner, 2026-12-28);
  - European, UK and Georgian companies and uploaded PDFs — after 12 January (owner, 2026-12-30);
  - residual income on equity and the dividend discount model as methods to choose, and the sum of the parts — named on
    the page as "not in this stage", each with its reason (§4a; question 2);
  - a lease-adjusted valuation (leases as debt) — the plain basis is complete and consistent; a second basis is a
    second valuation to check (§4f; question 9);
  - research and development treated as an investment, a starting stock of tax losses read from the filing, the market
    value of debt, country risk for revenue earned abroad — each named in §4 as a stated limit, none silently assumed;
  - the three sentences and the main risk of block 1, and any text by an AI model — the agents' own small task after
    this one (§10); until then every sentence in the block is a fixed form filled by code;
  - any stored result of a valuation, any probability for a scenario, any average of methods, any advice.

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2701 | The valuation is for the owner alone, as every Companies page (SPEC-0026 REQ-2601): a viewer and a request that is not signed in get "not found" and no number. The calculation holds no secret, reads no database and makes no outside call: it is given its inputs and returns its outputs. | G9 | must |
| REQ-2702 | **Code calculates every number.** One engine in Python, with tests, makes every number of the valuation: the base assumptions from the stored figures, the forecast, the cost of capital, the terminal value, the bridge, the values per share, the differences, the implied assumption and the sensitivity table. The site's own code does no arithmetic on a valuation number and does not round one: it prints the text the engine returned ([[ADR-0120-valuation-is-calculated-by-python-beside-the-site]]). No agent and no AI model gives, changes or rounds a number. | G20 | must |
| REQ-2703 | **Not a stored result.** The valuation is calculated when the owner opens the block and again whenever he changes an assumption. No value per share, no scenario and no slider position is written to the database. What is stored is only what stage 1 stores (figures, measures, closes) plus the new lines of §4h; the sources of the cost of capital that are not ours are kept in one versioned file in the repository with their date and address. The owner's changed assumptions live in the page's address, so a reload or a saved link gives the same values. | G20 | must |
| REQ-2704 | **The kind of company decides the recommended method.** Code puts the company into one kind by the written rule of §4a, marks one method "Recommended" and shows one fixed sentence of reason for that kind. A method is offered only where §4a says it fits; a method that does not fit, or is not built in this stage, is named with its reason and cannot be chosen. A financial company is offered no method in this stage, and a DCF with WACC is refused for it in the engine itself, whatever is asked. | G20 | must |
| REQ-2705 | **The headline comes from the chosen method alone.** Bear, Base and Bull are the output of the one method that is chosen (the recommended one until the owner chooses another). Other methods stand beside it under their own name, each marked "independent" or "shares inputs with …", and are never averaged, weighted or blended into the headline. Where two methods differ, a fixed sentence says from what the difference comes (§4i). | G20 | must |
| REQ-2706 | **The forecast** rests on four drivers the owner knows: revenue growth, operating margin, sales to capital, cost of capital (§4b). Each driver's Base value is made from the company's own stored history by a written rule and is shown with that rule, the years it used and their values. Where the history gives no usable value, the page says so and names what stands in its place (§4b); no value comes from an AI model. | G20, G17 | must |
| REQ-2707 | **The cost of capital** is built from the risk-free rate, the equity risk premium, beta, the cost of debt, the tax rate and the weights exactly as §4c defines them, and the page shows each of the six with its source, the date of the figure and the date we read it. A source whose terms are not recorded in `docs/domain/` is not used. | G20, G16 | must |
| REQ-2708 | **The terminal value** follows §4d, with its two limits enforced in the engine: growth for ever is never above the risk-free rate, and the reinvestment it needs follows from the return on new capital. The share of the firm's value that the terminal value makes up is shown beside the value, always. | G20 | must |
| REQ-2709 | **The bridge** from the value of the firm to the value of one share follows §4f and is shown line by line with each amount's source and date: non-operating assets added; borrowings with finance leases, preferred shares and non-controlling interests taken off; operating leases counted once; the diluted number of shares with its date; several classes of shares named. The lines add up to the cent. | G20, G16 | must |
| REQ-2710 | **Bear, Base and Bull** follow the rule of §4e: each driver's Bear and Bull value comes from the company's own history by a rule that is shown and can be changed with the sliders. No probability is shown or used, no expected value is made, and the three are shown in the order of their assumptions even where Bull comes out below Base. | G20 | must |
| REQ-2711 | **The price and what it implies.** Beside the three values stand the latest stored close with its date and source, and for each value the difference in percent (§4g). One sentence in a fixed form says which value of one driver, the others held at Base, makes our value equal the price; the owner can choose which driver. Where no value of that driver gives the price, the page says so and shows the values at both ends of the range. | G20 | must |
| REQ-2712 | **Sliders.** Revenue growth, operating margin, sales to capital and cost of capital each have a slider with its Base, Bear and Bull marks; terminal growth and the return on new capital can be changed under "More detail". After a change every shown number comes from one new calculation; while it runs the old numbers are visibly not current, and when it fails they are removed with one line of reason. "Back to Base" restores the rule's values. | G20 | must |
| REQ-2713 | **Sensitivity.** A table of the Base value per share for five costs of capital against five terminal growth rates (§4g), from the same engine in the same call; the cell nearest the price is marked. | G20 | should |
| REQ-2714 | **Weak ground is shown, never hidden.** Each condition of §4j that holds puts one plain line above the values, with the number that caused it: the share of the terminal value, a negative margin, a short history, a failed audit check of a period the valuation uses, a stand-in for a missing input, an old price or rate, a share count that may be one class of several. A missing input that has no stand-in means no value, with the name of the input. | G20, G16 | must |
| REQ-2715 | **The engine proves itself.** The identities of §4k hold in tests; two worked examples with invented numbers, calculated by hand in this specification, are reproduced to the last shown digit; and for Microsoft, Walmart and Boeing a control calculation, written out step by step from the stored figures by someone who did not write the engine, agrees with the engine to the cent per share. The owner checks the control calculations as he checks the control numbers of stage 1. | G20, G18 | must |
| REQ-2716 | **The page** shows first only: the method with its reason, the three values, the price with its date, the differences, the sentence on what the price implies, the warnings and the four sliders. The whole working waits behind "More detail": forecast, cost of capital, terminal value, bridge, value per share, sensitivity, the other methods. It keeps the style of the stage 1 company page and reads on a phone without sideways scrolling of the page. | G20 | must |
| REQ-2717 | **No advice, and no word of a model as a fact.** The block never says cheap, expensive, undervalued, overvalued, buy, sell, hold, upside or target (stage 1's check in code, applied here), every assumption is labelled as an assumption with its rule, and a value is always named "value under these assumptions", never "fair value" or "worth". | G20 | must |
| REQ-2718 | **Peer multiples beside the headline** (§4i): the company's value per share at the median multiple of its confirmed peers, as a check that is independent of the forecast, with the peers and the multiple named. The owner can choose it as the headline; then Bear, Base and Bull are the lower quartile, the median and the upper quartile of the peers' multiple. | G20 | should |
| REQ-2719 | **Block 1's number line and Compare.** Block 1 shows "our value beside the price" as the Base value of the recommended method at the rule's values, calculated on opening; Compare gains the angle "our value against the price" for up to four companies. Both use the same engine and store nothing. | G20 | could |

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
| Tax on operating income | Tax(t) = max(0, EBIT(t) − losses carried) × τ(t) | positive or zero | τ(1): stage 1's `tax_rate_used` of year 0; it moves in equal steps to the US statutory rate, 21% ([[companies-sources]] §7), in year 10. A forecast loss pays no tax and is carried forward against later operating income |
| Reinvestment | Reinv(t) = (Revenue(t) − Revenue(t−1)) ÷ S | positive when revenue grows; negative when it shrinks (capital is released) | S: sales to capital, below |
| Free cash flow to the firm | FCFF(t) = EBIT(t) − Tax(t) − Reinv(t) | positive = cash left for lenders and shareholders together | — |
| Invested capital | IC(t) = IC(t−1) + Reinv(t) | — | IC(0): stage 1's net operating assets, the plain figure, at the end of year 0, less the long-term investments that the bridge adds as its own line (§4f, step 3), so that they are not both capital of the operations and an asset beside them; the same in every year used for sales to capital |

The four drivers and their Base rule (question 4):

- **Revenue growth, g.** Base for years 1 to 5: the median of the yearly growth rates of revenue over the last five
  fiscal years (as many as are stored, at least two rates), held within −5% and +25%. Years 6 to 10: equal steps from
  that value down or up to the terminal growth of §4d. Outside the limits, the limit is used and a warning names the
  history's own value. With fewer than two rates there is no Base: the owner sets the slider.
- **Operating margin, m.** The target is the median operating margin of the last five fiscal years. The margin moves
  in equal steps from m(0) to the target in year 5 and stays there. If the median is zero or below, the company's own
  history gives no target: the reference margin of its industry group stands in (the figure of
  [[companies-sources]] §8, with its group, number of firms and date), with the warning "The margin target is not from
  this company's own history"; with no group named, there is no Base and the owner sets the slider.
- **Sales to capital, S.** The median over the last five fiscal years of revenue ÷ the average of opening and closing
  net operating assets (plain). It says how many dollars of new revenue one dollar of new capital brings. If it is zero
  or below, or above 10 (net operating assets near zero or negative, as where customers pay in advance), it has no
  meaning: there is no Base, the owner sets the slider, and the page says why. The return on invested capital this
  implies in year 10, EBIT(10) × (1 − τ(10)) ÷ IC(9), is shown beside the forecast so that an S that is too kind is
  seen.
- **Cost of capital.** §4c. One rate for all years and for the terminal value.

**Stated limits, shown under "More detail":** research and development stays an expense; losses carried forward at
the start are taken as zero because no stored line gives them, and the 80% limit of US law on their use is not
modelled (not read); the forecast is in nominal dollars.

### 4c. The cost of capital

WACC = E ÷ (D + E) × kₑ + D ÷ (D + E) × k_d × (1 − τ_m), in percent a year, for cash flows after tax in nominal
dollars.

| Input | Definition | Source, with its terms | When missing or meaningless |
|---|---|---|---|
| Risk-free rate, r_f | The yield of the 10-year US Treasury note at constant maturity, the latest stored value on or before the day of the price | The series the site already stores, `DGS10`, read through the registry ([[fred]]). **What D-703 means here:** FRED's terms forbid storing its content and the owner has ordered "no new FRED series" and a plan to read the original publishers ([[fred-replacement]]). The valuation adds no FRED series and asks FRED for nothing; it reads the one stored row like every other page. When the owner moves that series to the Federal Reserve Board's own file ([[fred-replacement]] §7), the valuation follows with no change. The page carries the credit the stored series requires. | Older than seven days: a warning with its date. No stored value: no valuation, "the risk-free rate is missing"; the owner may type one, marked "typed by you" |
| Equity risk premium, ERP | The implied premium of US shares over the Treasury rate | **Not in `docs/domain/` before this draft: question 5.** Recommended: Aswath Damodaran's implied premium ("Trailing 12 month, with adjusted payout"), printed on his home page; on 2026-12-30 it read "Implied ERP on December 1, 2026 = 4.62 %". His terms ([[companies-sources]] §8 and §9): an open site, the source named, not sold. Kept in the versioned file of REQ-2703 with value, month, address and the day read; changed by a pull request, at most monthly | Older than 45 days: a warning. Absent: no valuation |
| Beta, β | β = β_u × (1 + (1 − τ_m) × D ÷ E), where β_u is the unlevered beta of the company's industry group | **Question 6.** Recommended: "Betas by Sector (US)", column "Unlevered beta corrected for cash", data "as of January 2026" ([[companies-sources]] §9), by the group that `ingest/companies/industries.json` names for the company's industry code | No group named for the company: the owner picks a group on the page or types a beta; until then no valuation. Two playbooks: the first playbook's group, with a warning |
| Cost of equity, kₑ | kₑ = r_f + β × ERP | from the three above | — |
| Cost of debt before tax, k_d | k_d = r_f + the default spread of the synthetic rating that the table gives for the company's interest cover (operating income ÷ interest expense of year 0, stage 1's `cover`) | **Question 7.** Recommended: the table "Ratings, Interest Coverage Ratios and Default Spread", part "For large non-financial service firms", data "as of January 2026" ([[companies-sources]] §9); for example a cover above 8.5 gives Aaa/AAA and 0.40% | Operating income zero or below: the table would say "D" for a company that is merely in a bad year, so it is not used; the effective rate stands in (interest expense ÷ average borrowings of year 0) with a warning. No borrowings: D = 0 and k_d is not needed. Market value under 5 billion dollars: a warning, because the table for smaller firms was not read |
| Tax rate for the interest shield, τ_m | The US statutory rate, 21% | [[companies-sources]] §7, read 2026-12-29; federal only, state taxes are not in it | — |
| E | The market value of the shares: stage 1's `market_value` (the stored close × the count of shares, with stage 1's rule against one class passing for the whole company) | Closes: the site's stored closes ([[yahoo-company-data]]: an unofficial service, personal use; the page is the owner's alone). Shares: the filing's cover | Empty market value: the diluted weighted average shares of the latest report × the close stands in, with the warning of §4f |
| D | Borrowings with finance leases at the end of year 0, at book value (stage 1's `borrowings`) | the stored line, with its filing | Book value stands for market value: a stated limit. Operating lease liabilities are **not** in D (§4f) |

Limits enforced: WACC must be above the terminal growth by at least one percentage point, or no value is shown and
the page says why. Preferred shares and non-controlling interests are not in the weights; they are in the bridge.

A hand example with invented numbers: r_f 4.50%, ERP 4.60%, β_u 0.90, D ÷ E 0.25, τ_m 21%, spread 0.89%. Then
β = 0.90 × (1 + 0.79 × 0.25) = 1.0778; kₑ = 4.50% + 1.0778 × 4.60% = 9.46%; k_d = 5.39%; E ÷ (D + E) = 0.80;
WACC = 0.80 × 9.458% + 0.20 × 5.39% × 0.79 = 8.42%.

### 4d. The terminal value

At the end of year 10 the firm is taken to grow for ever at g_T, investing what that growth needs at a return R on
new capital:

- NOPAT(11) = EBIT(10) × (1 + g_T) × (1 − 21%)
- FCFF(11) = NOPAT(11) × (1 − g_T ÷ R)
- TV(10) = FCFF(11) ÷ (WACC − g_T), in dollars at the end of year 10.

**Base (question 8):** g_T = the risk-free rate of §4c; R = WACC, which says that new investment after year 10 earns
exactly its cost, so growth after year 10 neither adds nor destroys value and the terminal value is NOPAT(11) ÷ WACC
whatever g_T is. **Limits in the engine:** g_T is never above the risk-free rate and never below −2%; R is never
below g_T (the firm cannot reinvest more than it earns); WACC − g_T is at least one percentage point. A request outside
a limit is refused with the limit named, not silently moved.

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
| Revenue growth, years 1 to 5 | the second lowest of the last five yearly growth rates | their median | the second highest |
| Target operating margin | the second lowest of the last five yearly margins | their median | the second highest |
| Sales to capital, cost of capital, terminal growth, return on new capital | as Base | the rules above | as Base |

With three or four years stored, the lowest and the highest stand for the second lowest and second highest, and the
page says so; with fewer, Bear and Bull are not made and the page says why. The limits of §4b apply to all three.
The cost of capital is not moved between scenarios: the scenarios are about the business, and the effect of the rate
is what the sensitivity table shows. **No probability** is attached to a scenario and no weighted or expected value is
made. If growth destroys value (the return on new capital is below its cost), Bull can come out below Base; it is
shown as it is, with one line saying why (REQ-2710).

### 4f. The bridge: from the firm to one share

All amounts at the balance-sheet day of year 0, in dollars; each line shows its stored source and date.

| Step | Line | Sign | Source and rule |
|---|---|---|---|
| 1 | Value of the operating assets | + | §4e |
| 2 | Cash and short-term investments | + | stage 1's `cash_and_investments` |
| 3 | Long-term marketable securities and other investments that are not part of operations | + | **a new line** (§4h). Not proven for a company: counted as nothing, with the warning "long-term investments are not counted" |
| 4 | Borrowings with finance leases | − | stage 1's `borrowings`, at book value |
| 5 | Operating lease liabilities | **not taken off** | Under US rules the whole operating lease cost is inside operating expenses, so the cash flows of §4b have already paid the leases; taking the liability off as debt too would count it twice. The line is shown with its amount and these words. This is the "plain" basis of the owner's rule of 2026-12-29 ("Never mix the two"): operating income after the full lease cost, lease liabilities out of invested capital, out of D and out of the bridge. Finance leases are debt in all three places (question 9) |
| 6 | Pension and other retirement deficits | − | **a new line** (§4h), at the amount on the balance sheet, no tax effect taken. Not proven: not taken off, with a warning |
| 7 | Preferred shares | − | at their liquidation preference where the filing gives it, else at their carrying amount; where the filing shows there are preferred shares and no amount, no value per share is made (stage 1's rule for enterprise value) |
| 8 | Non-controlling interests, redeemable ones too | − | at book value, because their market value is not known: a stated limit |
| 9 | **Value of the equity of the common shareholders, at the balance-sheet day** | = | the lines above add up to the cent |
| 10 | Diluted shares | ÷ | The newest count of shares outstanding from a filing's cover (stage 1's rule) × (diluted weighted average ÷ basic weighted average of the latest report). **Two new lines** (§4h): today's line takes the basic average first. This takes the company's own count of the effect of options and share awards; share-based pay stays a cost in the margin for awards still to come, and is never added back, so existing awards (through the count) and future awards (through the cost) are each counted once. In a year of loss a company reports no dilution: a warning. The date of the count is shown |
| 11 | Value per share at the balance-sheet day | = | step 9 ÷ step 10 |
| 12 | **Value per share on the day of the price** | = | step 11 × (1 + kₑ)^(days ÷ 365), days = from the balance-sheet day to the day of the stored close. Dividends paid in between are not taken off: a stated limit |

**Several classes of shares** (Alphabet, Meta). The value per share is the equity value divided by the shares of all
classes together, which is right only where every class has the same right to profits; the page names the class
whose price it shows. Stage 1's rule refuses a cover count that may be one class; then the diluted weighted average of
the latest report stands in, with the warning "the share count is an average of the period, not the count of a day".
Neither company has been loaded yet: **not verified** ([[companies-first-comparison]]).

### 4g. The price, what it implies, and the sensitivity table

- **The price:** the latest stored close of the company's ticker, with its date and source. Older than five business
  days: a warning. No stored close: the values are shown without a price, and the differences and the implied
  assumption say "no stored price".
- **The difference:** (value per share ÷ price − 1) × 100, in percent with one decimal, for each of Bear, Base and
  Bull; a positive sign means our value is above the price. It is named "difference from the price".
- **What the price implies:** the engine looks for the value of one driver — revenue growth of years 1 to 5 (the
  default) or the target margin — that makes the Base value per share equal the price, every other driver at Base.
  It searches growth between −20% and +60% and margin between −20% and +60%, to within half a cent of the price. The
  sentence, in a fixed form: "At 412.30 dollars the price equals our value if revenue grows 14.2% a year for five
  years, the other assumptions unchanged; the Base assumption is 11.0%." If the value does not cross the price in the
  range, or crosses it more than once: "No growth rate between −20% and +60% gives today's price with the other
  assumptions at Base", with the values per share at both ends.
- **The sensitivity table:** the Base value per share for WACC at −1, −0.5, 0, +0.5 and +1 percentage point against
  terminal growth at the Base and four steps of half a point below it (growth is never above the risk-free rate); the
  return on new capital is held at the Base **WACC of the middle column**, so that growth matters in the table. A cell
  that breaks a limit of §4d is empty with its reason.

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

- **Peer multiples** (independent of the forecast; shares year 0's figures and the bridge). For each of EV to EBITDA,
  EV to revenue and price to earnings — stage 1's measures, at the stored closes — the median of the confirmed peers'
  multiple × the company's own figure of year 0, then the bridge of §4f from enterprise value down (for price to
  earnings: × net income, ÷ diluted shares). Shown: the value per share, the peers used, their multiples. Fewer than
  three peers with the multiple: not shown, with the reason. A multiple of a negative figure: not shown.
- **Economic profit** (shares every input with the DCF; a reading, not a check of the assumptions). The value of the
  operating assets = IC(0) + the present value of each year's NOPAT(t) − WACC × IC(t−1), terminal year included. The
  page shows the two parts: "capital already invested" and "value of returns above the cost of capital".
- **Why they differ**, in fixed forms filled by code: against peer multiples — "The peers' multiple values this
  year's profit; the DCF values ten years of forecast. At the peers' median multiple the price of this company would
  imply revenue growth of X% (Base: Y%)." The economic-profit reading never differs.

### 4j. Warnings

One line each, above the values, with the number: terminal value above 75% of the value of the operating assets ·
operating margin of year 0 below zero · fewer than five fiscal years stored · an audit check of stage 1 failed for a
period the valuation uses (the check and the period named) · growth or margin held at a limit · the margin target
not from the company's history · sales to capital, beta or the cost of debt set by a stand-in or by hand · the return
on invested capital of year 10 more than twice the company's five-year median · long-term investments or pension
deficits not counted · the share count is a period's average, or the year was a loss so no dilution is reported ·
preferred shares above 5% of the capital · the last annual report is more than 14 months old · the price, the
risk-free rate or the equity risk premium older than its limit · the company has two playbooks. A warning never
removes a value; only a missing input with no stand-in does.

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
6. **Return on new capital equal to WACC:** the terminal value does not depend on terminal growth.
7. **The implied driver put back** gives the price to within half a cent.
8. **Direction:** a higher WACC lowers the value when every cash flow is positive; a higher margin raises it.
9. **The headline is one method's output:** changing the peers changes the peer-multiple line and nothing in the
   headline; a financial company's request for a DCF is refused (G20's measure).
10. **Nothing is tidied:** Bear, Base and Bull are returned in the order of their assumptions, never sorted.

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

**Control calculations on real companies.** For Microsoft, Walmart and Boeing — the three of the control numbers
([[companies-control-numbers]]) — a document `docs/domain/companies-valuation-control.md` writes out the Base
valuation step by step from the stored figures of one named fiscal year and one named day's close: every input with
its filing, every line of §4b to §4f as arithmetic a reader can follow with a calculator. It is made by a builder who
did not write the engine, from this specification alone; a test holds its inputs and expects the engine's value per
share to agree to the cent. The owner checks it. Boeing is there on purpose: losses, negative book equity, a pension
deficit, new shares sold late in 2024.

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2701 | Given a viewer, or nobody signed in / When the valuation's address or its calculation is asked / Then "not found" and no number | Not visible to you; a test proves it | page test; calculation access test |
| AC-2702 | Given the valuation block of any company / When its code is read by the test / Then no component of the block does arithmetic on, or formats, a valuation number: each shown figure is the text the engine returned | Not visible on screen; a test proves it | web test over recorded engine answers: every figure's text equals the engine's display text; a test that the block imports no number formatter |
| AC-2703 | Given a company page opened and a slider moved several times / When the database is read afterwards / Then no row was written by any of it; the changed assumptions are in the address and a reload shows the same values | You move a slider, reload, and see the same numbers; you press "Back to Base" and see the first ones | database test (row counts before and after); page test of the address |
| AC-2704 | Given one invented company of each kind of §4a / When the engine names the kind / Then the kind, the recommended method and the sentence are those of the table; a financial company gets none and its DCF request is refused; a method marked "not in this stage" cannot be chosen by any address | On Microsoft you read "Recommended" and one sentence of why; on a bank you read "comes with the banks' method" | engine tests, one per kind; page test with a forged address |
| AC-2705 | Given a company with peers / When the peers or their multiples change / Then Bear, Base and Bull of the DCF headline do not change by a cent, and no shown number is an average of methods | You see the peer-multiple value beside the headline under its own name, marked "independent of the forecast" | engine test (identity 9) |
| AC-2706 | Given the stored five years of Microsoft, Walmart and Boeing / When the Base drivers are made / Then each equals the rule of §4b worked by hand in the control document, and each is shown with its rule and the years used; where the rule gives no value the page names the stand-in | Under "More detail" you see, for each driver, the rule, the five years' values and the Base | engine tests on recorded figures; control document |
| AC-2707 | Given the invented inputs of §4c / When the cost of capital is calculated / Then β 1.0778, kₑ 9.46%, WACC 8.42%; each of the six inputs is shown with source, date of the figure and date read; with no risk-free rate, or one input from an unrecorded source, no value is shown | You see the six inputs with their sources and dates | engine test; page test; a test that every source of the versioned file is named in `docs/domain/` |
| AC-2708 | Given the worked example of §4k / When the engine runs it / Then 2,304.319 (year end), 2,405.780 (mid-year), terminal share 86.1%; terminal growth above the risk-free rate, a return on new capital below growth, or WACC within one point of growth is refused with the limit named | You see "Terminal value: N% of the value" beside the value | engine tests, limits included |
| AC-2709 | Given the worked example's bridge and an invented company with every bridge line / When the bridge runs / Then 20.56 and 21.21 a share; the lines add up to the cent; operating lease liabilities are shown and not taken off; a company with preferred shares and no amount gets no value per share | You see the bridge line by line, with the line on operating leases and its reason | engine tests (identity 4); page test |
| AC-2710 | Given five years of history / When Bear, Base and Bull are made / Then growth and margin are the second lowest, the median and the second highest, the other drivers are equal in all three, no probability or weighted value exists in the answer, and a Bull below Base is returned unsorted with its line of reason | You see three values with their assumptions under each, and no percentage of likelihood anywhere | engine tests (identity 10) |
| AC-2711 | Given a Base valuation and a price / When the implied growth is solved and put back / Then the value equals the price to half a cent; where no solution exists the fixed sentence says so with both end values; the difference is (value ÷ price − 1) with one decimal | You read one sentence on what the price implies, and can switch it from growth to margin | engine tests (identity 7, a no-solution case, a two-solutions case) |
| AC-2712 | Given the page / When a slider is moved / Then all shown numbers come from one new answer; while waiting the old ones are marked not current; when the calculation fails they are removed and one line says so | You move a slider and the three values change within about a second; with the network off you see "could not calculate" | browser test with a slowed and a failed calculation |
| AC-2713 | Given a Base valuation / When the table is made / Then its middle cell equals the Base value with the return on new capital at the Base WACC, each cell equals a single run of the engine at that cell's inputs, and a cell that breaks a limit is empty with its reason | You see a five-by-five table with the cell nearest the price marked | engine test |
| AC-2714 | Given one invented case for each warning of §4j / When the block is made / Then exactly that warning stands above the values with its number; a failed audit check of a used period is always among them; a missing input with no stand-in gives no value and names the input | On Boeing you see the warnings above the values | engine tests, one per warning; page test |
| AC-2715 | Given the engine / When the tests run / Then the ten identities of §4k hold, both hand examples are reproduced to the last shown digit, and the engine's Base value per share for Microsoft, Walmart and Boeing equals the control document's to the cent | You read the control document, three companies, and check the arithmetic yourself | engine tests; the control test; the owner's check |
| AC-2716 | Given the page on a phone 390 points wide / When it is opened / Then the first screen holds the method, three values, the price and its date, the differences, the implied sentence, the warnings and the sliders; the working is folded under "More detail"; the page does not scroll sideways | You open it on your phone | browser test at two widths; pictures sent to you |
| AC-2717 | Given every fixed sentence form and label of the block / When the check of banned words runs / Then none of cheap, expensive, undervalued, overvalued, buy, sell, hold, upside, target, fair value, worth appears, and each assumption carries the word "assumption" | You read the block and find no advice | the banned-words test of stage 1, extended |
| AC-2718 | Given a company with four confirmed peers, and one with two / When the peer-multiple check is made / Then the first shows a value per share at the peers' median for each multiple with the peers named, the second says "fewer than three peers"; a multiple of a negative figure is not shown | You see the check beside the headline | engine tests |
| AC-2719 | Given block 1 and Compare / When they are opened / Then their value is the engine's Base value of the recommended method at the rule's values, equal to the block's own to the cent, and nothing was stored | You see "our value beside the price" on top of the page and in Compare | page tests |

## 6. Success measures and evals

The owner's measure, in his words: "Code calculates every number", and "If something does not fit, leave out scope,
never checks of figures."

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-2701 | The engine against the hand calculations | 10 of 10 identities; both worked examples to the last shown digit; 3 of 3 control companies to the cent | the engine's tests, in the `unit` gate | every change |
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
| The owner's answers to §9 arrive after 2 January | the engine waits | every question says what is built if the owner says nothing |

## 9. Open questions

Ten, each the owner's to decide. *If nothing is said* tells what the builder does without an answer.

1. **Where the calculation runs.** *Recommendation:* the Python engine itself answers the page, as a small
   calculation service beside the site (ADR-0120): one engine, so no second truth. The other way — the same formulas
   written again in the browser's language, held equal to Python by a test over many recorded cases — answers faster
   but is two calculations to keep equal for ever. *If nothing is said:* T0 proves the recommended way and the engine
   and its checks are built meanwhile; the page waits for `/approve adr 0120`.
2. **Which methods this stage offers.** *Recommendation:* DCF on free cash flow to the firm as the headline for every
   ordinary company; peer multiples as the independent check, choosable as the headline; the economic-profit reading.
   Residual income on equity and the dividend discount model come with the banks, the sum of the parts with a reader
   of segment figures; each is named on the page with its reason. *If nothing is said:* built so.
3. **The base year and the timing.** *Recommendation:* the last fiscal year (the only periods compared with the
   printed reports), cash flows from the middle of each year, the value carried from the balance-sheet day to the day
   of the price at the cost of equity. The alternative is the last twelve months with the latest quarter's balance
   sheet: fresher, but not yet compared with print. *If nothing is said:* the recommendation, with year-end timing as a
   setting.
4. **The rules for the Base drivers.** *Recommendation:* growth = the median of the last five yearly rates, held
   within −5% and +25%, for five years, then five years of equal steps to the terminal growth; margin = the median of
   five years, reached in year 5; sales to capital = the median of five years of revenue over average net operating
   assets, refused outside 0 to 10. *If nothing is said:* built so; each is one line of a settings file and one
   slider.
5. **The equity risk premium.** It has no record in `docs/domain/` before this draft. *Recommendation:* Damodaran's
   implied premium (trailing twelve months, adjusted payout), typed into the versioned file with its month and
   address, changed by a pull request at most monthly; his terms allow use with his name ([[companies-sources]] §8,
   §9). The alternative is a figure the owner sets himself. *If nothing is said:* the recommendation, labelled
   "assumption" with its source.
6. **Beta.** *Recommendation:* the industry's unlevered beta from Damodaran's January 2026 table, relevered with the
   company's own debt to market value; a beta from the company's own share price is not used, because one company's
   regression is noisy. *If nothing is said:* the recommendation; a company whose industry group is not named gets no
   value until the owner picks one.
7. **The cost of debt.** *Recommendation:* the risk-free rate plus the default spread of the synthetic rating by
   interest cover (Damodaran's table for large firms), with the company's effective interest rate standing in when
   operating income is not positive. *If nothing is said:* built so.
8. **Growth for ever and the return on new capital.** *Recommendation:* growth equal to the risk-free rate, as its
   upper limit; new capital after year 10 earns exactly the cost of capital, so growth after year 10 adds no value.
   The owner who believes a company keeps its advantage raises the return on new capital under "More detail".
   *If nothing is said:* built so.
9. **Leases and pensions in the bridge.** *Recommendation:* the plain basis throughout — operating leases stay a
   cost and are not debt; finance leases are debt; a pension deficit is taken off where the line is proven, at the
   balance-sheet amount. A lease-adjusted valuation is left out of this stage. *If nothing is said:* built so.
10. **Bear and Bull.** *Recommendation:* the second lowest and second highest of the company's own five years, for
    growth and for margin only; the cost of capital is the same in all three; no probabilities. *If nothing is said:*
    built so.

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
