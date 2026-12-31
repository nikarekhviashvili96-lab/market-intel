---
id: SPEC-0028
type: spec
title: Companies, stage 3 — companies outside the SEC (structured annual reports), banks with their own page and method, and a public annual report uploaded as a PDF
status: draft
created: 2026-12-31
updated: 2026-12-31
intent: "[[intent]]"
adrs:
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
  - "[[ADR-0120-valuation-is-calculated-by-python-beside-the-site]]"
  - "[[ADR-0121-what-the-owner-may-confirm-on-a-company]]"
related:
  - "[[SPEC-0026-companies-stage-1]]"
  - "[[SPEC-0027-companies-stage-2-valuation]]"
  - "[[PLAN-0019-companies-stage-3-other-banks-pdf]]"
  - "[[companies-sources]]"
  - "[[companies-stage-3-sources]]"
---

# SPEC-0028: Companies, stage 3 — Other, banks, PDF

**A draft for the owner, documents only.** His orders of 30 December 2026: "the documents of stage 3 of Companies, short,
all in one spec and one plan … Ask me at most eight questions, each with your recommendation. Build nothing of stage 3
before my approval", and of the same evening: "The documents of stage 3 have three parts, in this order: a. OTHER … b. BANKS,
right beside it. c. PDF upload". Nothing is built before `/approve spec 0028`, `/approve adr 0121` and `/approve plan 0019`.

How to read it: §4 is what is built, §4a to §4c say how the finance works, §9 holds the eight questions. What was read for it,
with its addresses, stands in [[companies-stage-3-sources]]; what could not be verified in §10.

**New on the evening of 31 December 2026** (the owner's orders D-772, D-774 and D-775): the later views of the valuation lab (§4h) and
the team of "Deep analysis" with its method files, its exam and "How it works" (§4i). Three questions come with them, in §9a. To read
only what is new: REQ-2839 to REQ-2853, §4h, §4i, §9a.

## 1. Problem and goal

Today only companies that report to the SEC under US rules have figures. The owner also values companies listed elsewhere,
Lion Finance Group (Bank of Georgia) first among them, and banks, for which the figures and the method of an ordinary company
are wrong: a bank's debt is its raw material, so a cost of capital over debt and equity, and EBITDA, mean nothing for it.

After stage 3 there is **one list for all companies**, the system finds out by itself what kind of company was added, a bank
opens its own page with its own method, and a company whose report is nowhere structured can come in as a PDF. This serves
**G15** (code calculates every number), **G16** (checks, source and date on every figure), **G17** (Compare's rules), **G19**
(the uploaded PDF is deleted) and **G20** (the valuation is made on the site by the method that fits).

## 2. Users and scenarios

One user: the owner, signed in, laptop or phone.

1. **Lion Finance Group.** He types "Lion" and sees "Lion Finance Group, London, Georgia, Bank". He adds it. The page says
   "Georgia (registered in the United Kingdom)", in lari, under IFRS, with up to five years of figures, and opens as a bank.
2. **A US bank.** He adds one. Its page has net interest margin and return on tangible equity, no EBITDA, and a value per
   share from residual income.
3. **Visa.** It opens as an ordinary company, with one line: a payment network, not a bank.
4. **An insurer.** The page says "comes later" and shows no measure that does not fit.
5. **A company nobody has structured** (Germany is not covered by the source). The page offers the upload. He gives the
   public annual report, sees each figure with its page and quote, corrects one, confirms. The file is gone; the figures stay.
6. **A bad day.** The source does not answer: the page keeps what is stored, with its date, and says that the last reading
   failed. A figure that fails a check is shown with the failed check named, never corrected in silence.
7. **Unlike companies in Compare.** A bank beside an ordinary company: only the measures that fit both, and a line says so.
   US rules beside IFRS: said on the page. Money amounts stand in one currency, with the rate and its date.

## 3. Scope

**In:** the three parts above; **the ways in for "Other" as modules behind one door, peers from the whole world and the peer analyst** (§4f, the owner's order of 31 December 2026, D-769); the group filter ("US companies", "Other"); the kind of every company; the banks' page,
measures, valuation, peers and Compare; **the investment memo** (§4d), which goes before the PDF upload: "if time is short, the PDF
upload is cut, not this" — **owner**, 2026-12-31. **The later parts of the valuation lab** (§4h: saved valuations and the card, Multiples,
Money flow and the cash river, Monte Carlo, the whole valuation as PDF) **and "Deep analysis"** (§4i), by the owner's orders of the evening of
31 December 2026 (D-772, D-774, D-775). The lab's first views (Summary, Forecast, WACC, DCF, Scenarios, Sensitivity, the football field) are
built by those orders on the branch `valuation-lab` and are not specified again here.

**Not in it:** Georgian companies that are listed nowhere, Reportal and SARAS ("not now, perhaps never"; the way stays open:
a company's group is a stored value, a third one needs no new table); insurers' and other financial companies' own pages;
quarterly figures of "Other" companies ("Other" stays annual, also where a source would have quarters); a live call to the source from a page; any
agent's text outside the memo, but for the peer analyst's one sentence of reason and its quote (REQ-2836); any trade.

**What this replaces in approved documents,** once it is approved: for banks and for "Other", the sentences "comes with the banks'
method" and "not covered yet" (SPEC-0026 REQ-2622) and "A financial company is offered no method" (SPEC-0027 REQ-2704). The
intent's third way in, Georgian companies from the SARAS forms, is set aside by the owner's order of 30 December 2026; its text is
corrected when the intent is next reopened.

**The rule that no page has a view on the price** (SPEC-0026 REQ-2617, SPEC-0027 REQ-2717) changes by the owner's word of 31
December 2026: "This changes the rule that no page has a view on the price: only for the memo and the valuation." So the memo has a
view, and the valuation block may show the memo's one word with its date and the link. The sentences code writes stay without a view,
and everywhere else the rule stands: the summary, Peers, Compare, the list.

**The peer analyst is a second, small exception** to "no sentence comes from an AI model": its reason beside a proposed peer, marked as AI text, held to
the same check against words of opinion as the memo, and without any number of its own.

**Three sentences of SPEC-0027 are narrowed, for the memo alone.** "No agent and no AI model gives, changes or rounds a number" (REQ-2702) and "no
value comes from an AI model" (REQ-2706): the analyst may propose an assumption, marked as such, and the engine still makes every result.
"No sentence comes from an AI model" (REQ-2725): the analyst's reason stands beside the analyst's own value only. "No result of any kind is
ever written to the database" (REQ-2703, ADR-0120 point 4): a memo keeps the values it was written on, as the record of that day. The
valuation on the page never reads them. On the valuation page itself all four stay as they are.

**The lab narrows two more, by the owner's orders of 31 December 2026 (evening).** (1) "Only inputs are stored, never a result" (SPEC-0027
REQ-2703, REQ-2729; ADR-0120 point 4): a kept valuation also holds the price and the three values of its day, because the card on the company's
page must show them and "nothing is calculated by itself when I open a company" (question A of §9a; ADR-0121 point 11). (2) SPEC-0027 §4i, which takes
a peer multiple back to one share by stage 1's lines and "not by the bridge of §4f": the owner's word is now "the same share count, bridge and date for all"
(D-774 point 2, D-777 repair 4). And SPEC-0027 §10, "they … choose no assumption in their first form", gives way to REQ-2821 for "Deep analysis".

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2801 | **Owner alone.** Every page, address and stored row of stage 3 follows SPEC-0026 REQ-2601: a viewer and a request that is not signed in get "not found" and no figure. | G9 | must |
| REQ-2802 | **The second source, structured annual reports** (§4f, b). A job on GitHub reads filings.xbrl.org, stores the figures with the report's address, the source's own name for each line, the period, the currency and "IFRS", and never a page's visitor. It keeps the site's rules: two seconds between requests, the yearly index file instead of page after page, conditional requests, the contact the owner chooses (question 1). When it is refused it stops and tries the next day. | G16 | must |
| REQ-2803 | **The year comes from the facts, not from the source's label.** The label of a report's period was wrong in real examples (Unilever). Of several reports for one year (two countries, two languages, an amended one) one is used by a fixed order, and which one is said. Two that disagree in a figure: the figure is marked, not chosen in silence. | G16 | must |
| REQ-2804 | **Lines by a versioned mapping file for IFRS**, as for the SEC's names (ADR-0119, point 1). A line under a company's own name (Lion: customer loans, cost of risk) is proposed by the name it is anchored to or its label, and used only after the owner confirmed it once for this company (ADR-0121). Until then the place says "waits for your confirmation". A line that is given only in parts (Santander's customer deposits) is the sum of named parts, and the sum says so. | G15, G16 | must |
| REQ-2805 | **The same audit checks** run on every report of "Other": the balance sheet balances, the cash flow ties, subtotals add up; for a bank the checks that fit it (§4b). | G16 | must |
| REQ-2806 | **What a company is, found by rule** (§4a): group, registered country, main country, sector, currency, accounting rules, kind (ordinary, payment network, bank, insurer, other financial). Each value says where it comes from. Clear: it is set. Not clear: proposed, and the owner confirms. He can correct it at any time; a later run never overwrites his choice. No AI model takes part. | G16 | must |
| REQ-2807 | **Suggestions while typing** show name, exchange, country and kind for companies outside the SEC too, and say whether structured figures exist. The list they come from knows only where a company is registered, so before the first confirmation that country stands there, marked "main country to be confirmed". Lion Finance is confirmed beforehand, on this specification's approval: "Georgia". | G17 | must |
| REQ-2808 | **The banks' page**: net interest margin, cost to income, return on tangible equity, cost of risk, CET1, non-performing loans, loans to deposits, growth of loans and deposits, tangible book value per share, each with one definition (§4b). No EBITDA, no free cash flow, no debt ratio of ordinary companies. A figure the report does not give as a number is empty with its reason. | G15, G17 | must |
| REQ-2809 | **The banks' valuation**: residual income on tangible book value (§4c), in the same engine, behind the same signed request as stage 2 (ADR-0120), with Bear, Base and Bull (§4c), the full working, the price beside it, what the price implies, and the warnings. A bank can never get a DCF with WACC, by any address. | G20 | must |
| REQ-2810 | **The country's risk is in the cost of equity**, by where the bank's business is and not by where it is registered (question 3). | G20 | must |
| REQ-2811 | **Compare and Peers**: a bank's peers are banks. Beside an ordinary company only the measures that fit both are shown, and a line says so. Different accounting rules and year ends are said. **Money amounts are shown in one currency, US dollars** (intent §1, §7 question 16): a balance at the rate of its day, a year's amount at the average of its year, each rate named and dated. The rate is the European Central Bank's where it publishes the currency, else the National Bank of Georgia's; without either the place is empty with its reason. Ratios are never converted. | G17 | must |
| REQ-2812 | **Way in (c), a PDF.** The owner uploads a public annual report, for a listed company the other ways do not cover **or for a figure or a year they do not give** (a bank's CET1, a missing year), up to 50 MB and 600 pages. It lies in private storage. Each figure taken out has its page number and its quote; **code** finds the quote on that page and the number in the quote, runs the audit checks, and only then shows it. A figure that fails is shown as failed and cannot be confirmed without a correction by hand. Nothing counts before the owner confirms. | G15, G16, G19 | must |
| REQ-2813 | **The deletion.** After the confirmation the file is deleted; without one, 30 days after the upload. The figures, pages, short quotes, the file's fingerprint and the address the owner named stay. The deletion job can reach nothing but this one storage place, and is proved to leave every other row and file. | G19 | must |
| REQ-2814 | **The text of a report is data.** Text from a PDF or a structured report is never an instruction, never markup, never a link that was not checked; a hostile PDF costs a failed reading and nothing else. What the public log says of an upload are counts: no company's name, no figure. | G16 | must |
| REQ-2815 | **One list.** Banks and "Other" companies stand in the list of SPEC-0026 with the group filter; a filter with one choice is not shown. | G17 | must |
| REQ-2816 | **Say what is missing.** For every "Other" company the page says once: annual figures only, no last twelve months, and the date of the newest report and of the last reading. | G16 | must |
| REQ-2817 | **The memo starts by one press**, "Prepare investment memo", on a company's page, and never by itself. Before the press the page says which case it will use, the suggested one or a saved case of the owner's, and about what it costs. No agent of Companies runs on a schedule, on a new report or on opening a page. | G20 | must |
| REQ-2818 | **For any company.** No rule, number or sentence is written for one company; the ten are only tests. A company without a valuation gets no memo, and the page says what is missing. A bank gets the banks' measures and method (§4b, §4c) in the same memo. | G20 | must |
| REQ-2819 | **The committee** (§4d) sits in separate closed sessions, each with its written method. **Full form:** Analyst, Bull, Bear, Risk, Skeptic, Chair; Bull and Bear do not see each other's text before both have written, then each answers the other once. **Small form:** Analyst, Bull, Bear, Chair; no answers, and the Chair's method holds Risk's and the Skeptic's lists. The memo says which form it is. **Since D-775 the "Analyst" is the team of §4i, and the Skeptic's list is the Senior reviewer's;** §4i says which form holds. A session has the facts file code made, the parts of the reports it needs, and its method; it has no web access, no database and no way to start anything. | G20 | must |
| REQ-2820 | **Code calculates every number.** The analyst proposes assumptions, never results. Every number in the memo is found by code in the stored figures, in the valuation or, for a fact only the report tells (a customer's share, a plan), in a quote; a sentence with any other number is refused, sent back once, and then left out with a line that says so. A news item stands only with its source and date. **A quote is checked against the report's text,** which a job reads from the report's stored address and keeps with a fingerprint: in a PDF on the page named; in a report of the SEC, which is a web page without pages, in the section named ("Item 1A, Risk Factors"), and the memo then names the section. Of an uploaded PDF that was deleted only the figures and quotes kept at its confirmation can be used, and the memo says so. | G15, G16 | must |
| REQ-2821 | **The analyst's own case.** Beside the rule's suggestion for growth, margin, reinvestment and risk the analyst may propose others, each with its reason, the quote and the page or section. The rule's, the analyst's and the owner's stand side by side, and code calculates all three. The analyst's case is marked as such wherever it appears and never replaces the rule's: the memo's Bear, Base and Bull are those of the case the owner chose. | G20 | must |
| REQ-2822 | **The recommendation** is "Buy", "Watch" or "Do not buy", with its confidence. The written rule of §4d gives the starting point. The Chair may differ only with a stated reason, and then both stand on the memo. It never rests on the gap between price and value alone, in neither direction. | G20 | must |
| REQ-2823 | **What the memo holds**, on two to three printed pages, in the newsletter's look with "Save as PDF": the parts of §4d in that order, one chart of the three values against the price, and the sentence that this is a model's opinion and the decision is the owner's. | G20 | must |
| REQ-2824 | **A stored memo is never rewritten.** Each is kept with its date, price, case, inputs, method versions and the version of the engine, so that the owner sees later how it turned out: the list of a company's memos shows for each the price then and now. | G16, G20 | must |
| REQ-2825 | **Always live.** The valuation on the page is calculated anew whenever the price, the risk-free rate or a report changes. The newest memo is compared with it by code each time the company's page or the memo is opened: when a newer report is stored, or the price has moved more than 10% from the memo's, the page and the memo say "Out of date, because …" with the report or the two prices, and offer "Update memo". | G20 | must |
| REQ-2826 | **"Update memo"** makes a new memo and leaves the old. The analyst gets the last memo and its projection; code sets the new figures beside them; the memo opens with what changed against the analyst's own projection, which points of the thesis became stronger or weaker, and whether the opinion holds. | G20 | must |
| REQ-2827 | **The methods are versioned files** in the repository, written from Anthropic's published financial skills (the table of §4e), put into a session by code. A file gives no tool and no access. It names the skill it comes from and what we changed; the licence lies beside it. Nothing of theirs is installed and no script of theirs is run. | G16 | must |
| REQ-2829 | **The analyst's role** is that of an equity research analyst who covers the company: the business first, then the figures, then projections **with a reason for every assumption, kept or changed**, a comparison with the peers, a clear opinion, and a thesis of three to five points, each with what would prove it wrong. Code refuses an analyst's text in which one of these is missing. | G20 | must |
| REQ-2830 | **The memo's word beside the valuation.** The valuation block shows the newest memo's word with its date, its form and the link, or nothing. The check in code against words of opinion stays in force for every other sentence of Companies. | G20 | must |
| REQ-2831 | **One door for every source.** Each source is a module of its own that answers the same four questions: does it know this company, which years has it, the figures of a year with their origin, and when it was last read. The list, the search, the company's page, Peers and Compare ask the door and never a source, so a new source changes none of them. | G16, G17 | must |
| REQ-2832 | **The system chooses the source by itself and names it on the page.** The order is that of §4f: SEC, filings.xbrl.org, a country's official database, PDF. A company's annual figures come from one source. Another source fills a missing year **only under the same accounting rules and in the same currency**, and that year is marked with its source; otherwise the year stays empty and the page says where it could be read. Two sources that disagree are said, not mixed. | G16 | must |
| REQ-2833 | **Foreign companies that report to the SEC** (forms 20-F and 40-F) come first of all sources of "Other", under US GAAP or IFRS, in the currency of their report. What they do not give there (quarters, a figure) is said. | G16 | must |
| REQ-2834 | **Any company of the world can be a peer**, in the list and in Compare. One list, one search field, one page. Each company shows country, exchange, currency and accounting rules; the filters separate US companies from the rest. | G17 | must |
| REQ-2835 | **A peer that cannot be read yet stays** in the proposal, with its logo or initials, its country and "figures come later". It is never dropped or replaced in silence; when its source is ready its figures appear without a press. | G17 | must |
| REQ-2836 | **The peer analyst** (§4g) starts by one press, "Suggest better peers", and never by itself. It gives four to six names from any country, each with one sentence of reason and one quote, in two groups: "Same business" and "Similar size and profile". Code checks that each company exists and that each quote stands in the report it names: a company that is not found is dropped, a quote that is not found is dropped and its name goes under "without a quote". The owner confirms; nothing is confirmed on the owner's behalf. | G17 | must |
| REQ-2838 | **The proposal of peers by rule** weighs together: who names whom as a competitor, the likeness of what they sell, the industry code, size, margin and growth. No list is kept by hand. A proposal that rests on code or size alone says "Weak proposal, please check". It is built before this specification, on its own branch (D-769 point 4), and moves here if it misses the freeze. | G17 | must |
| REQ-2837 | **Confirmed peers are never changed** by a job, by a new rule or by the analyst. The valuation's multiples use only confirmed peers that have figures; until there are any the page says "unconfirmed peers". | G17, G20 | must |
| REQ-2828 | **Owner alone, and nothing outside.** The memo follows REQ-2801. The public log holds counts and fixed words: no company, no figure, no recommendation. | G9 | must |
| REQ-2839 | **The standard of "Deep analysis"** is the work of a senior equity research analyst of a leading investment bank, checked by a vice president before it goes out. A title in a prompt does not make it: the quality comes from a written method (REQ-2841), examples and an exam (REQ-2842). No session's instructions rest on a title alone: each holds its whole method file. | G20 | must |
| REQ-2840 | **The team** (§4i). Each role is a closed session of its own with its own method file, started by the owner's press alone: Business analyst, Forecast analyst, Valuation analyst, Peer analyst, Senior reviewer; then Bull, Bear, Risk and Chair when a memo is asked for. Roles are joined only as §4i says, and the result names the form it was made in. The Senior reviewer wrote none of it and sends it back **once**; what is still open after that stands on the result as an open point. | G20 | must |
| REQ-2841 | **Each method file has seven parts,** under fixed headings: the task; the steps; the questions a senior would ask; typical mistakes; what it must never do; one good example with the reason; one weak example with the reason. It follows REQ-2827 (versioned, from the published skills, with the licence note). Examples use an invented company. | G16 | must |
| REQ-2842 | **The exam before "Deep analysis" is switched on** (§4i). Three companies of different kinds. A fixed list of six points. A second session that wrote none of it gives its points; the owner gives his. Below 8 of 10, "Deep analysis" stays "comes later". The switch is a setting that code sets only from a stored exam result for the present versions of all method files: when one method file changes, the switch is off until the same exam has run again. | G20 | must |
| REQ-2843 | **"Deep analysis" in "Generate".** The owner chooses it as the depth; before the press the page says the form and about what it costs. The analysts propose and explain every assumption from the reports, with quotes, beside the rule's and the owner's (REQ-2821); code calculates (REQ-2820). The result is kept with its date, price, inputs and method versions and is never rewritten (REQ-2824); "Out of date, because …" as REQ-2825. A memo asked for afterwards uses it and does not pay the analysts twice. **Refused:** when the facts file cannot be made (no valuation, fewer than three years, a failed check of weight), with the reason and no session started. **Partial:** when one role's text is refused twice by code, that part is left out with a line, and the result is marked "partial". | G20 | must |
| REQ-2844 | **"How it works", behind an "i" button in the lab,** in the form of Research's: the way from the reports to the valuation; who does what; what code calculates and what an agent only proposes; what is checked and by whom; when an analysis is refused or partial; how long it takes; what the opinion is worth. Every name and number in it is read from the program's own settings into one kept file, and a test keeps the two equal. Until "Deep analysis" is switched on it describes "Calculation" alone and says that "Deep analysis" comes later. | G16 | must |
| REQ-2845 | **Easy to use comes before showing everything.** The first screen of the lab answers three questions without a scroll and without a press, on a phone and on a computer: what is it worth, against which price, and why. Everything else is one press deeper. After the lab works there is **one** round for looks and ease, with the owner. | G20 | must |
| REQ-2846 | **A kept valuation** ("Save my case", "My valuations"). Each press on "Generate" and each "Save my case" keeps one row: date, price with its date, the inputs, the methods chosen, the depth, the versions of the engine and the rules, and the three values of that day. Rows are only added. Opened again, everything is calculated anew and the page says what has changed since (SPEC-0027 REQ-2729). A table of its own, by a migration that only adds, read through the owner's door alone. | G20, G9 | must |
| REQ-2847 | **The card on the company's page.** Price beside Bear, Base and Bull of the owner's last kept valuation, with its date and the price of that day, and "Open valuation"; before the first one only "Generate valuation". Opening a company calculates nothing and calls no service. | G20 | must |
| REQ-2848 | **View "Multiples".** The confirmed peers with their figures: for each peer and each of EV/EBITDA, EV/EBIT, P/E and EV/Sales the multiple, the period and the date of the price; the quartiles and the median; and the full working from the multiple to the company's value per share, with the same share count, bridge and date as the DCF. Multiples of the last twelve months stand on figures of the last twelve months, never on a forecast. Unconfirmed peers are never used (REQ-2837). A missing figure is named exactly. | G17, G20 | must |
| REQ-2849 | **The cash river on the company's page,** in "Cash", for reported years: revenue → costs, operating cash flow → investment, acquisitions, debt, dividends, buybacks, change in cash. The widths are the amounts. The owner chooses the year; "Play" runs through the years. The amounts add up at every point. Negative flows, new debt and a loss are drawn as what they are, never hidden. A plain table with the same figures stands behind one press. The movement is gentle, can be paused, and stands still for whoever asked the device for less motion. On a phone a simpler upright form where the wide one cannot be read. DESIGN.md's colours, no new one. Today's "Where the cash went" stays until the owner says the river is better. | G15, G16 | must |
| REQ-2850 | **View "Money flow" in the lab** is the same river for a chosen forecast year: revenue → operating costs, tax, reinvestment → free cash flow → lenders and shareholders. Every amount is the engine's for the case on the screen; the page calculates and rounds nothing. | G15, G20 | must |
| REQ-2851 | **View "Monte Carlo"** (§4h). On a press, the engine draws the inputs 10,000 times and returns the distribution of the value per share, the chance that the value is above the price, and the draws it had to refuse. The correlation between growth and margin is a control the owner moves. The same inputs give the same picture. The view carries the fixed sentence that it pictures the assumptions and is no evidence. Its result never becomes the headline and is averaged into nothing. | G20 | should |
| REQ-2852 | **"Save as PDF" for the whole valuation.** One document in the newsletter's look: the strip, then every view that has figures, in the order of the tabs, with all assumptions, their sources, the date, the price and the versions. Charts stand still; no control is printed; a view that does not fit says so in one line. | G20 | must |
| REQ-2853 | **For a bank** the lab opens with the banks' method (§4c) and the views that fit it; a view that does not fit is grey with its reason. "Deep analysis" of a bank uses the banks' measures (REQ-2818). | G20 | should |

### 4a. What a company is, by rule

| What | Rule | When it is not clear |
|---|---|---|
| Group | "US companies": reports to the SEC under US rules. "Other": all else | never unclear |
| Registered country | the LEI register (GLEIF, free licence CC0), or the SEC's state of incorporation | the owner sets it |
| Main country | the largest share of assets in the report's note on segments, with the note's name and quote (a page only for a PDF) | where code cannot read the note, or the segments are products, the owner sets it; otherwise proposed; confirmed once by the owner. A sign that it must be looked at: the report's currency is not the registered country's. For Lion the register says London twice; only the lari and the segment note (69 % of assets in Georgia) say Georgia |
| Kind | the industry code and the accounts must agree. The code is the SEC's official one for US companies; outside the SEC none is published, and Damodaran's yearly list of the world's listed companies stands in, named as such. Bank: net interest income stands as a line and there are no "current assets". Insurer: an insurer's code (its accounts were not tested yet) | proposed; the owner confirms |
| Payment network | a short named list (Visa, Mastercard), each checked: no customer deposits, no net interest income as main income | every other company of these codes stays ordinary |

**Visa** is treated as an ordinary company: free cash flow, cost of capital, margins. A bank earns the spread between what it
pays for money and what it charges for it; Visa lends nothing. The page adds that clients' money and collateral are not its own
cash. Companies that lend and take deposits beside cards (American Express, Capital One) are "other financial, comes later".
Today's code calls every code that begins with 60 a bank; that is repaired in the first task.

### 4b. The banks' measures

| Measure | Definition | Where the figure is |
|---|---|---|
| Net interest margin | net interest income ÷ average interest-earning assets. Where the report does not give those, ÷ average total assets, **under another name** ("net interest income to total assets") | structured; interest-earning assets often only in the text |
| Cost to income | operating costs ÷ operating income | structured |
| Return on tangible equity | (profit of the owners − preferred dividends − coupons on other equity instruments) ÷ average of (owners' equity − other equity instruments − goodwill − other intangibles). Where the coupons are not given, that is said beside the figure | structured |
| Cost of risk | expected credit losses on loans in the year ÷ average net loans | structured, often under the bank's own name |
| CET1, non-performing loans | as **stated by the bank**, with page and quote; per bank and regulator when the report gives them so (Lion: Georgia and Armenia apart), never added up | not in the structured data of any report opened: PDF way, or empty with its reason |

Checks of a bank's accounts: assets = liabilities + equity; net interest income = interest income − interest expense (with the
parts named apart); profit before tax ties to operating income, costs and credit losses.

### 4c. The banks' valuation

- **Value of equity = tangible book value today + the present value of what is earned above the cost of equity.**
  TBV₀ + Σ [(ROTEₜ − kₑ) × TBVₜ₋₁ − net increase of intangiblesₜ] ÷ (1 + kₑ)ᵗ + the end value, over ten years. ROTE here is on
  **opening** tangible book, after preferred dividends and coupons.
- **Tangible book grows with the loans;** what is paid out is what remains: profit − growth of tangible book − net increase of
  intangibles. When that is below zero, new shares are needed, and the page says so. Other changes of equity are forecast as zero.
- **The proof of the formula:** the value by what is paid out and the value by residual income must be equal to the last digit, in
  every test case.
- **Drivers the owner can move:** return on tangible equity, growth of loans, cost of equity, and a lasting advantage after year
  ten (zero in every suggestion; growth for ever acts only when it is set). What is paid out follows and is shown. Where CET1 is
  known, a value below the bank's own target is a warning; where it is not, the page says that this could not be checked.
- **Bear, Base and Bull** move the return and the growth of loans by the bank's own last years, with the table and the limits of
  SPEC-0027 §4b and §4e; growth moves to the growth for ever by year ten as there.
- **Cost of equity** = risk-free rate + beta × premium of a mature market + country premium (questions 3 to 5). The mature premium
  is the one the site already uses (4.62 %, 1 December 2026); the country premiums are of 5 January 2026, from a table whose own
  mature premium was 4.23 %: both dates stand on the page. No country premium for the United States, which would count its
  risk twice.
- **End value:** the return fades to the cost of equity by the last year (question 6).
- **Warnings** as in SPEC-0027 §4j, and: more than half of the value lies above tangible book; the report is older than 12
  months; the country premium of any part is above 10 %.
- Carried to the day of the price as in SPEC-0027 §4f, then per share, then into the price's currency at one dated rate. For Lion:
  shares from its annual report, the London close and the rates from the sources the site already uses for prices and currencies
  (that they hold Lion's share and the lari is checked in T0; without one of them there is a value in lari and no comparison).

### 4d. The investment memo

The chain is: reported figures → projections made from them → valuation → investment committee → memo. The form, with an invented
company and invented figures: [the made-up memo](evidence/investment-memo/made-up-memo.html), also as
[a PDF](evidence/investment-memo/made-up-memo.pdf) and as pictures for
[the computer](evidence/investment-memo/made-up-memo-computer.png) and [the phone](evidence/investment-memo/made-up-memo-phone.png). Its
values come from [a small script](evidence/investment-memo/memo_calc.py), not from the engine.

**Who does what, in order**

| Step | Who | What | Sees |
|---|---|---|---|
| 1 | code | puts the facts file together: figures, measures, checks, peers, the valuation with its three cases, what the price implies, the parts of the reports. Something needed is missing: it stops here and says what | everything stored |
| 2 | Analyst | first the business, then the figures, then the industry and the peers; each of the four assumptions kept or changed, with the reason, and for a changed one the quote and its page or section; the thesis in three to five points, each with what would prove it wrong | facts, reports |
| 3 | code | checks each quote on its page, calculates the analyst's case, runs the checks below | |
| 4 | Bull, Bear | each the strongest honest case, without seeing the other's | facts, the analyst's text, code's results |
| 5 | Bull, Bear | each answers the other once (full form) | the other's text |
| 6 | Risk (small form: the Chair) | what could go wrong, how likely and how bad, what to look at; what we do not know | as 4 |
| 7 | Skeptic (small form: the Chair) | attacks the assumptions: growth against history, margin without a reason, the share of the years after the tenth, peers that are no peers | as 4 |
| 8 | Chair | weighs all of it and writes the memo; may differ from the rule with a reason | all texts, code's results |
| 9 | code | checks every number, quote, part and the length; stores the memo or says why there is none | |

**The rule for the starting point.** Code asks these questions in this order and stops at the first yes. The margin of safety is 25%
(**hypothesis**: our number, no source; the owner may set another).

1. **Did a check of weight fail in a period the valuation uses?** → **Do not buy**, "the figures cannot be relied on". Checks of weight are: the balance
   sheet balances; the cash flow ties to the change in cash; the parts add up to revenue or to operating income. For a bank: the balance
   sheet, and the parts of net interest income.
2. **Is the price above the highest of Bear, Base and Bull, and does it need more growth than the company's own?** → **Do not buy**.
3. **Is the price at least 25% below Base, are Bear, Base and Bull in this order, and does the price need no more growth than the company's own?**
   → **Buy**.
4. Everything else → **Watch**. Because our Base is careful by design, a price above Base is not a "Do not buy", and a price below Base is not a
   "Buy". The gap decides nothing alone, in either direction.

*The company's own growth* is the yearly growth from the first to the last stored fiscal year, five years where there are that many (the compound
rate). *The growth the price needs* is what SPEC-0027's sentence gives. Where no growth gives the price: if even the lowest of the range gives
more than the price, the price needs no more than its own; if even the highest gives less, it needs more. With fewer than three years there is no
rule and no memo. *The price at which it becomes interesting* is Base less 25%; when Base is zero or below there is none, and the word can
never be Buy.

**For a bank** the same four questions, with one exchange: instead of growth stands the return on tangible equity the price needs,
against the median of the bank's own last five years.

**Confidence.** Code sets the highest that is allowed, the Chair may go lower with a reason. It starts at high and falls one step for each: Bull is more than
twice Bear; more than 75% of the value lies after the tenth year; fewer than five years of figures; a warning of SPEC-0027 §4j
stands. Never below low. (The two limits are ours, **hypothesis**.)

**The parts of the memo, in order:** the recommendation with the rule's word, the committee's word, the confidence and the reason in three
sentences · price beside Bear, Base and Bull in dollars and percent, with the chart · what the price implies and whether that is realistic
against its history and its peers · the business and its figures · the thesis · the case against, with the two answers · what the analyst would set
differently · main risks, and what we do not know · what would change the opinion, what would prove the thesis wrong, and the price at which it becomes
interesting · the warnings of SPEC-0027 §4j that hold · assumptions, sources, dates, which case and which form.

**Checks by code before a memo is stored.** Any of these stops it: a number without an origin; a quote that is not on its page; a missing part;
more than three printed pages; a recommendation outside the three words; Bear, Base or Bull that differ from the valuation's; growth for
ever at or above the cost of capital. These are said on the memo: Bear above Base or Base above Bull; a failed audit check; mixed periods among the peers.

**What it costs.** No memo has been made; this is reckoned from the Research run of 31 December 2026 (Georgia), at list prices, as a
measure of usage: that run was $14.39, a session that reads reports $1.8 to $2.1, a reviewer $0.31 to $0.34, the editor $0.81.

| Form | Sessions | About | Between |
|---|---|---|---|
| **Full** | Analyst 2.0 · Bull and Bear 0.7 · their answers 0.4 · Risk and Skeptic 0.7 · Chair 0.8 · one repair 0.5 | **$5** | $4 and $7 |
| **Small**, for the small plan | Analyst with the parts of the reports code picked 1.2 · Bull and Bear once, no answers 0.7 · Chair, who also does Risk and Skeptic 0.9 · one repair 0.2 | **$3** | $2 and $4 |

**These two rows are the memo with one analyst.** With the team of D-775 in the analyst's place the figures are those of §4i.

So a full memo is about a third of a Research run. How many fit into a week of the smaller plan is **not known**; the first real memo
measures it. *Recommendation:* the small form from the start, the full one by a second choice at the press.

**The small form departs from the owner's order in two places,** and saves about $2 by it: Bull and Bear do not answer each other, and Risk
and Skeptic are not separate sessions. The order says "then each answers the other once" and "separate sessions". The full form keeps both.
What code checks is the same in both.

### 4e. The published skills: what is taken, for whom, and what not

Read whole on 31 December 2026, 27 files, at `github.com/anthropics/financial-services`, commit `18162e3`. Licence Apache 2.0
([[companies-sources]], section 6).

| Skill | Taken | For whom | Not taken, and why |
|---|---|---|---|
| initiating-coverage (equity research) | the order business → industry → figures → assumptions → value → opinion; revenue drivers; a reason and a source for each assumption; the four groups of risk; the questions put to a valuation | Analyst; Risk; Skeptic; Chair | the Excel model, 30 to 50 pages, charts, minimum lengths, price targets from paid data, takeover prices (no such data), analysts' names |
| earnings-analysis (equity research) | only what is new, the conclusion first; for each difference its cause and whether it lasts; old against new assumption with the reason; each point of the thesis stronger, weaker or unchanged | Analyst, for "Update memo"; Chair | "beat or miss" against the market's forecast (paid data: we compare with our own projection); web search |
| thesis-tracker (equity research) | a thesis that can be proved wrong; three to five points, each with what was expected and how it stands; what speaks against it followed as closely as what speaks for it | Analyst; Bear; Skeptic; code keeps the table | advice on the size of a position, stop-loss: no trades |
| sector-overview (equity research) | how the industry earns money, who gains and loses share and why, the open debates | Analyst; Bull; Bear | market sizes and shares that no stored report states |
| dcf-model (financial analysis) | history before forecast; what makes a value too high or too low; middle-of-the-cycle margins | Skeptic; Analyst; code (most of it is in our engine) | the Excel building; its ranges for growth, tax and cost of capital (no source); prices from the web |
| comps-analysis (financial analysis) | the question first, then the measures; "when in doubt, exclude"; one period for all; banks without EBITDA | Analyst; Skeptic; code | data services; its "typical" multiples (no source); one of its rules is wrong, and its own example breaks it (gross margin always above EBITDA margin) |
| competitive-analysis (financial analysis) | what protects the business, rated with the evidence; what it lives from; signs to watch, with figures | Analyst; Bull; Bear; Risk | the slides; probabilities for scenarios (no source, and SPEC-0027 shows none) |
| 3-statement-model (financial analysis) | the ties between the three statements, one-off items | code (mostly there already); Analyst | filling a template; a projection of all three statements |
| audit-xls (financial analysis) | findings by weight: critical, warning, note; report first, change nothing; the list of mistakes in a DCF | code; Skeptic | checks of cells, colours and formulas |
| investment committee memo (private equity) | the order of a memo, ranked risks, "present both cases honestly", tables that tie | Chair | the terms of a deal, debt structure, returns on exit, the 100-day plan |

**In every method:** the model calculates nothing; no example figure of theirs reaches a session; a threshold without a source is ours
and says so.

### 4f. The sources of "Other", each a module behind the same door

| Order | Source | What it gives | State on 31 December 2026 |
|---|---|---|---|
| a | **The SEC, forms 20-F and 40-F** | annual figures under US GAAP or IFRS, the same service as for US companies | **1,233 companies** filed one in the last four quarters (20-F 1,080, 40-F 153); 1,195 of them have a ticker. Counted from the SEC's own quarterly lists |
| b | **filings.xbrl.org** | annual reports of listed companies in the EU and the UK, IFRS | may be used without registration; Germany and Ireland are missing, Switzerland has no source; can be months late |
| c | **Japan, EDINET** | annual reports in structured form, Japanese or IFRS rules (not queried) | licence allows use with the source named; a free registration is needed; not asked yet |
| c | **Korea, OpenDART** (Samsung, SK hynix) | figures from 2015, as its guide says; that these two are in it is expected, not queried | a free registration is needed; its terms neither allow nor forbid expressly that figures are shown to others; the site shows them to the owner alone |
| d | **PDF upload** | every other company, for example Nestlé, Roche | last, as in §4 |

**Worth looking at later:** the EU's own access point (open to the public by July 2027), the UK's Companies House, Taiwan and Brazil. **Not
usable:** Hong Kong, India, Canada and Australia, whose sites forbid reading by a script or were found to (for India, Canada and Australia only
from a search summary); for Germany and Switzerland no free source of structured figures was found.

**What the test of ten foreign companies at the SEC showed** (31 December 2026):

| Company | Report and rules | Currency | Years of revenue | What is missing |
|---|---|---|---|---|
| Toyota | 20-F, IFRS | JPY | 6, to March 2025 | the year to March 2026 is not there under the usual names, though a report was filed in June 2026 |
| SAP | 20-F, IFRS | EUR | 11, to 2025 | none of the seven |
| TSMC | 20-F, IFRS | TWD | 10, to 2024 | the year 2025 is not there under the usual names, though a report was filed in April 2026 |
| ASML | 20-F, US GAAP | EUR | 10, to 2025 | none of the seven |
| Novo Nordisk | 20-F, IFRS | DKK | 7, to 2025 | the number of shares |
| Unilever | 20-F, IFRS | EUR | 11, to 2025 | none of the seven |
| Alibaba | 20-F, US GAAP | CNY | 14, to March 2026 | none of the seven |
| Shell | 20-F, IFRS | USD | 11, to 2025 | operating profit; revenue stands under another name |
| Canadian National | 40-F, US GAAP | not read | 0 | all but the number of shares: no annual figure was found |
| Royal Bank of Canada | 40-F, IFRS | CAD | 9, to October 2025 | operating profit, which a bank does not report |

Asked were seven figures: revenue, operating profit, net profit, assets, equity, operating cash flow and the number of shares (run 52956522909). So nine of the ten can be read with the reader we have, once it knows the IFRS names; at Toyota and TSMC the newest year needs a look at the report itself, and the cause is not known yet. The figures were found, **not** compared with print: that is AC-2832.

**What you would register for:** EDINET (e-mail, and by a search summary a telephone number) and OpenDART (e-mail, the intended use). Both are free. The keys go to
GitHub's secrets, set by you, never through the chat. *Recommendation:* OpenDART first, for Samsung is the peer you named; EDINET when a Japanese
company without a 20-F is wanted (Toyota has one).

**One currency in Compare** is REQ-2811's rule. **Not verified:** whether one of the two banks publishes the Taiwan dollar, TSMC's currency; if none does, its amounts
stay empty with that reason and its ratios are shown.

### 4g. The peer analyst

One closed session, started by the press alone, with no web access and no database. It gets from code: what the company says of its business and of its
competitors, its segments, its size and margins, and the proposal of the rule with what spoke for each. Its method is a versioned file, written
from Anthropic's published skills comps-analysis and competitive-analysis (§4e). It answers with four to six names in the two groups.

Code then checks that each company exists (the SEC's list, then the LEI register; a name found only there is marked "not known to be listed"), and each quote, word for word, against the
report it is said to come from. A name whose quote is not found loses the quote, stands under "without a quote" and needs a press of its own. About the cost:
not measured; one session like the reviewer's of Research was $0.31 to $0.34 at list prices (**assumption** that this one is alike).

### 4h. The later parts of the valuation lab

The lab itself, its strip, its rail of inputs and its first views are the owner's orders D-772 to D-774 and D-777, built on `valuation-lab`. This
section holds what those orders sent to stage 3.

**A kept valuation and the card** (REQ-2846, REQ-2847). What one row holds is in REQ-2846. Moving a slider keeps nothing; the address of the page
carries the inputs as today. "My valuations" lists a company's rows, newest first, each with its date, its price then and the price now. A row can
be put away, never changed. The three values on the card are those of the row's day and say so: "valued on 31 December at a price of …". They
are the record of a day, as a memo's are; the lab never reads a value out of a row, only the inputs.

**Multiples** (REQ-2848). One table of the peers, one working per multiple. Whether the range is quartiles or lowest to highest, and from how many
peers, is the rule of the football field (D-774 point 1) and is said in the view. A peer without figures is listed with "figures come later"
(REQ-2835) and counts in nothing.

**The cash river and "Money flow"** (REQ-2849, REQ-2850) are one drawing component with two sets of amounts: reported years from the code that
makes the figures of "Cash", forecast years from the engine. The order: first on the company's page, then in the lab. What "adds up at every
point" means: at each point of the picture what flows in equals what flows out, to the last unit of the stored figures; where the report itself
does not add up, the difference is drawn as a flow of its own, named "not explained by the report", and never spread over the others.

**Monte Carlo** (REQ-2851).

- **It is possible.** Measured on the owner's laptop on 31 December 2026, by the session that gave this order: about **1.7 seconds** for 10,000
  draws by the engine's short path, about **27 seconds** by 10,000 whole recalculations. The script of that measurement is not in the repository,
  and this document did not repeat it. **On the hosting it is not measured.**
- **What is drawn:** the four drivers of SPEC-0027 REQ-2706 (revenue growth, operating margin, sales to capital, cost of capital) and growth for
  ever. Each is drawn between the Bear and the Bull value of the case on the screen, most often near Base (a triangle). This form is **our choice,
  a hypothesis**: it needs nothing the page does not already show. A draw in which growth for ever reaches the cost of capital is refused and
  counted, and the count is shown.
- **The correlation as a control:** one slider for how far growth and margin move together, from −1 to 1, at 0 in the suggestion. The view shows
  beside the picture what the chance was at 0, so the owner sees what the control alone did.
- **What comes back:** the distribution as bars, the values that 5, 25, 50, 75 and 95 of 100 draws stay below, the chance that the value is above
  the price, the number of draws used and refused, and the starting number of the random draws. The same inputs and the same starting number
  give the same result to the last digit.
- **The short path is proved:** for a sample of the draws the short path and the whole recalculation give the same value per share to the last digit.
- **If the hosting is too slow:** the view says how many draws it made and why fewer, never in silence. The first task measures it there.
- **The sentence on the view,** fixed: "This pictures your assumptions. It is no evidence that they are right."

**The whole valuation as PDF** (REQ-2852) prints what is on the screen for the case that is open, by the browser's "Save as PDF", as the company's
page and Compare do already. The river stands still on its chosen year. Monte Carlo is printed only when it was run.

### 4i. "Deep analysis": the team, the method files, the exam

**What it is.** The second depth of "Generate". "Calculation" is code alone, in seconds. "Deep analysis" adds a team that reads the reports and
proposes every assumption with its reason; code still makes every number (REQ-2820). Its result is a third column, "Analyst", beside the rule's
and the owner's at every input, and one page with the four texts and the reviewer's findings, one press deeper.

**The team, in order**

| Step | Who | What | Sees |
|---|---|---|---|
| 1 | code | the facts file of §4d, step 1 | everything stored |
| 2 | Business analyst | how the company earns its money, its segments, the competition, what drives growth; from the reports, with quotes | facts, reports |
| 3 | Forecast analyst | growth, margin and reinvestment year by year, each with its reason, the history beside it, and what would have to be true | facts, the business text, the parts of the reports code picked |
| 4 | code | checks every quote, calculates the analyst's case | |
| 5 | Valuation analyst | chooses the methods, the cost of capital and the terminal value from what the engine offers; explains why the methods differ and what the price implies | facts, both texts, code's results |
| 6 | Peer analyst | who is comparable and why; what a premium or a discount is based on | facts, the business text, the peers' figures |
| 7 | Senior reviewer | wrote none of it. Looks for the weakest assumption, contradictions, double counting, a story without figures. Sends it back once, to the role concerned | all texts, code's results |
| 8 | code | checks numbers, quotes and parts; stores the result or says why there is none | |
| then, for a memo | Bull, Bear, Risk, Chair | as §4d, steps 4 to 9 | as there |

**Which roles can be joined, and which not.** My recommendation, and the reason for each:

| Join | Loses quality? | Why |
|---|---|---|
| Peer analyst into the Valuation analyst | no | both work from the figures and from code's results, not from long reports; a premium or discount is a question of the valuation. The press "Suggest better peers" (§4g) stays a session of its own |
| The memo's Skeptic into the Senior reviewer | no | it is the same task, and the reviewer wrote none of it. Its findings go to the Chair |
| Risk into the Chair; Bull and Bear without answers | a little, and it is said on the memo | the small form of §4d, as before |
| Business analyst with the Forecast analyst | **yes: not recommended** | one session would tell the story and set the numbers, which is the "story without figures" the reviewer is there to find; and it would hold the reports and ten years of forecast at once |
| The Senior reviewer with anyone who wrote; Bull with Bear | **never** | the order: "did not write any of it"; "do not see each other's text" |

**So the recommended team** is four sessions for "Deep analysis" (Business, Forecast, Valuation with Peers, Senior reviewer) and, for a memo, four
more in the full form (Bull, Bear, Risk, Chair) or three in the small form (Bull, Bear, Chair). **This is a claim until the exam has run:** the exam
is taken in the form that will be switched on. If the joined form stays below 8, the joined roles are separated and the exam is taken again.

**What it costs in usage.** No "Deep analysis" has been run. Everything here is an **estimate**, reckoned from the one measured Research run of
31 December 2026 (Georgia, run 52909365672, $14.39 at list prices; a session that reads reports $1.8 to $2.1, a reviewer $0.31 to $0.34, the
editor $0.81) and from §4d's figures for the committee. A dollar figure is a measure of usage on the subscription, not a bill.

| Part | Whole form | Basis | Form for the small plan | Basis |
|---|---|---|---|---|
| Business analyst | $2.0 | a session that reads reports, measured $1.8 to $2.1 | $1.2 | reads only the parts code picked; §4d's estimate for such an analyst |
| Forecast analyst | $1.2 | reads picked parts and writes ten years; estimate, as the line above | $0.9 | estimate |
| Valuation analyst | $0.4 | reads no report; a little above a reviewer ($0.31 to $0.34); estimate | $0.4, with the Peer analyst in it | estimate |
| Peer analyst | $0.4 | as the line above; estimate | in the line above | |
| Senior reviewer | $0.5 | a reviewer with three texts to read; estimate | $0.4 | estimate |
| One send-back | $0.6 | about half a writing session again; estimate | $0.3 | estimate |
| **"Deep analysis" alone** | **about $5** (between $4 and $7) | the sum, $5.1 | **about $3** (between $2.5 and $4.5) | the sum, $3.2 |
| The committee after it | $2.5 | §4d's full form without the Analyst and the Skeptic: Bull and Bear 0.7, answers 0.4, Risk 0.35, Chair 0.8, one repair 0.25 | $1.8 | §4d's small form without the Analyst: Bull and Bear 0.7, Chair 0.9, one repair 0.2 |
| **"Deep analysis" and memo** | **about $7.50** (between $6 and $10) | | **about $5** (between $4 and $7) | |

So the whole, in full, is about half of one Research run; the form for the small plan about a third. With the recommended joins the whole form
saves about $0.30 (the Peer analyst). **The memo of §4d with one analyst ($3 small, $5 full) is no longer the recommended form:** D-775 puts the team
in the analyst's place (question B of §9a). How many fit into a week of the smaller plan is **not known**; the first real run measures it, and the
measured figure is written beside this estimate.

**How long it takes:** not measured. A reading session of Research is given at most 32 minutes and a reviewer 20 by the program's settings
(`ingest/research/roles.py`); four to five sessions one after another make **30 to 90 minutes, an estimate**. "How it works" shows the settings'
own limits, not this sentence.

**The parts of a method file** are REQ-2841's seven. One file per role, also for a joined role (a joined session gets both files, each whole). What
is taken from which published skill stands in §4e; for the new roles: Business analyst from initiating-coverage, sector-overview and
competitive-analysis; Forecast analyst from initiating-coverage, 3-statement-model and earnings-analysis; Valuation analyst from dcf-model; Peer analyst
from comps-analysis; Senior reviewer from audit-xls, dcf-model's list of mistakes and thesis-tracker.

**The exam**

- **Three companies of different kinds,** named by the owner before the exam (question C). They are test material: no method file names one.
- **The six points,** fixed, each from 0 to 10, with written marks for what earns 4, 6, 8 and 10 that are stored before the first exam: (1) the
  facts are right and each has its source; (2) every assumption has a reason that the reports support; (3) the history is respected, or the break
  is explained; (4) the methods agree, or the difference is explained; (5) the main risk is found; (6) the writing is clear.
- **Who gives points:** a second session that wrote none of it, with the same list and the same reports; then the owner, on the same list, without
  being shown the session's points first.
- **The owner has a finished valuation of his own as a measure. It stays with him:** nobody asks for it and nothing looks for it; no session, file
  or test of this project holds it. It serves his own comparison when he gives his points.
- **The bar:** below 8 of 10 it is not switched on. How the six points and the two judges make one figure is question C.
- **Again after every change of a method file,** the same three companies, the same list. Until it has passed, the switch is off (REQ-2842).
- **What one exam costs** (estimate, from the table above): three analyses and three judging sessions, about $16 in the whole form, about $11 in
  the form for the small plan. So a changed method file costs about one Research run: changes are collected and made together.
- The exam is started by the owner's press, as every agent of Companies (REQ-2817), and its analyses are kept as any other.

**"How it works"** (REQ-2844) is built as Research's is: code writes one kept file from the settings (the roles in their order, the models, the
limits of time, what is refused), the page prints it, and a test fails when the kept file and the settings differ or when a sentence claims what
the code does not do. Research's are `ingest/research/how.py`, `web/lib/research-how.json` and `tests/test_research_how.py`.

**The first screen** (REQ-2845). "What is it worth": Bear, Base and Bull. "Against which price": the price with its date and the difference.
"Why": one sentence the engine writes, on where the value comes from and what the price implies. The round for looks comes after the lab works and
changes no figure.

## 5. Acceptance criteria

- **AC-2801** (REQ-2801): a viewer and a request that is not signed in get "not found" at every new address, tested by address.
- **AC-2802** (REQ-2802): on recorded answers the job waits two seconds between requests, asks conditionally, and stops at the first refusal; a page makes no call to the source (test of the built site).
- **AC-2803** (REQ-2803): on recorded answers with a wrong label, two countries and an amended report, the years are right and the report used is named; two reports that disagree in a figure leave a mark at it.
- **AC-2804** (REQ-2804): an own-name line has no value on the page before the confirmation and has it after; a sum of parts names its parts.
- **AC-2805** (REQ-2802, REQ-2805): for Lion Finance 2025 and four other companies our figures stand beside the **printed** ones, typed in by somebody who has not seen ours; every difference is explained before the page is live.
- **AC-2806** (REQ-2806): the ten companies, three US banks, Lion Finance, HSBC, Santander, ASML, Visa and one insurer get the kind and countries named in a table the owner has seen; a corrected value survives the next run.
- **AC-2807** (REQ-2807): "Lion" suggests "Lion Finance Group, London, Georgia, Bank"; a company not confirmed yet shows its registered country and "main country to be confirmed".
- **AC-2808** (REQ-2808): a bank's page holds no EBITDA, free cash flow or WACC in any state; each empty measure has its reason.
- **AC-2809** (REQ-2809): what is paid out and residual income give the same value in at least twenty cases, worked by hand in five, among them rising intangibles, new shares and preferred dividends; more return or a lower cost of equity gives more value; the page prints the engine's text with its warnings, the working and the implied return; no address gives a bank a DCF.
- **AC-2810** (REQ-2810): Lion's cost of equity holds the premiums of its countries, each with weight, source and date.
- **AC-2811** (REQ-2811): bank beside ordinary company and IFRS beside US rules have their line; amounts in lari, euro and dollars stand in dollars, a balance at the day's rate and a year's revenue at the year's average, each with rate and date, or are empty; the ratios are the same before and after; the peers proposed for a bank are banks.
- **AC-2812** (REQ-2812): a quote that is not on its page, a number that is not in its quote, a table read one column off: each is refused by code, on made-up reports.
- **AC-2813** (REQ-2813): after the confirmation, and on day 31 without one, the file is gone; the figures, the other rows and other files are all there (counted before and after).
- **AC-2814** (REQ-2814): a PDF with orders to the reader, hidden text, a script and a thousand nested objects, and a structured report with orders and markup in its texts: no order followed, nothing shown as markup, the log holds counts only.
- **AC-2815** (REQ-2815, REQ-2816): the list filters by group, and a filter with one choice is not there; an "Other" page says "annual figures only".
- **AC-2816** (REQ-2817, REQ-2828): no workflow of the memo has a schedule and no page starts one without the press (tests of the workflow file and of the page); a viewer gets "not found" at its address and starts nothing; the log of a run on made-up answers holds counts and fixed words only.
- **AC-2817** (REQ-2818): the same code makes a memo for three invented companies of different kinds, one of them a bank; a search of the memo's code and method files finds no company's name; a company without a valuation gets the sentence that says what is missing.
- **AC-2818** (REQ-2819): on made-up answers, Bull's and Bear's first texts are asked for with nothing of the other in them; in the full form each answers once and six methods are used, in the small form there are no answers and the Chair's method holds both lists; the memo names its form; no session's settings hold a web tool or an address.
- **AC-2819** (REQ-2820): a text with a number that is nowhere stored, a quote changed by one word, a right quote with a wrong page or section, and a news item without a date are each refused, sent back once, and then left out with the line.
- **AC-2820** (REQ-2821): the analyst's case is calculated by the engine and marked; with it stored, Base on the page and in the memo is still the rule's or the owner's, to the last digit.
- **AC-2821** (REQ-2822): the rule gives the right word in a table of worked cases, with exactly one word for each: far below Base but needing more growth than its own (Watch); between Base and Bull (Watch); above Bull but needing no more growth than its own (Watch); above all three and needing more (Do not buy); Bull below Base with the price between them (never Buy); Base below zero (never Buy); no growth that gives the price, in both directions; a failed check of weight at a low price (Do not buy); a bank for each word. The highest confidence is right for each of the four reasons and for all together, and a Chair above it is refused. A Chair who differs without a reason is refused, with one both words are shown.
- **AC-2822** (REQ-2823): the memo holds every part in the order of §4d and prints on two or three A4 pages, for the longest memo the checks let through; it says which case and form it used, holds one chart, every warning that stands, and the sentence that it is a model's opinion; before the press the page says the case and the cost; phone and computer, light and dark, are looked at.
- **AC-2823** (REQ-2824): the stored row of a memo cannot be changed or deleted by the site or the job (tested in the database); the list shows the price then and now.
- **AC-2824** (REQ-2825): with a newer report, and with a price 10.1% away, the company's page and the memo say "Out of date, because …"; at 9.9% they do not; a changed risk-free rate changes the valuation and not the memo; in none of these cases does an agent start.
- **AC-2825** (REQ-2826): on two invented quarters the new memo names each assumption that came out differently, with the old and the new figure; the old memo is unchanged.
- **AC-2826** (REQ-2827): each method file names its skill, its version and our changes, and the licence lies beside it (a gate checks it); the session's settings are the same with and without the file.
- **AC-2827** (REQ-2829): an analyst's text without a reason for one of the four assumptions, without the comparison with the peers, with two or six points of the thesis, or with a point that nothing could prove wrong, is refused.
- **AC-2828** (REQ-2830): the valuation block shows the newest memo's word, date and form, and nothing without a memo; the check against words of opinion still refuses them in the summary, Peers, Compare and the list.
- **AC-2830** (REQ-2831): a made-up source is added in a test by one new file; the list, the search, Peers and Compare show its company with no other file changed.
- **AC-2831** (REQ-2832): a company known to two sources is read from the first of the order and the page names it; a year only the second has carries the second's name when rules and currency are the same, and stays empty when they are not (a company with US GAAP at the SEC and IFRS at the other, like ASML); two that disagree leave a mark.
- **AC-2832** (REQ-2833, REQ-2805): for Toyota, SAP, TSMC and two others our figures of the last year stand beside the printed ones, typed in by somebody who has not seen ours; every difference is explained.
- **AC-2833** (REQ-2834, REQ-2835): the proposal of a company with a peer that has no source shows that peer with country and "figures come later"; after its source is there the same place shows its figures, with no press. Every company in the list, in Peers and in Compare shows country, exchange, currency and rules; the filter leaves only US companies or only the others; one company from outside the US stands in Compare with its figures.
- **AC-2834** (REQ-2836): no analyst starts without the press; an answer with three or seven names, without the two groups, or with a reason of two sentences is refused; an invented company is dropped; a quote changed by one word is dropped and its name stands under "without a quote", to be confirmed alone; an order planted in a report's text changes nothing; nothing is confirmed by the run.
- **AC-2835** (REQ-2837): a new rule, a new reading and an analyst's answer leave a confirmed peer as it was; with no confirmed peer that has figures the valuation says "unconfirmed peers" and uses none.
- **AC-2836** (REQ-2838): on a made-up set, a company that names another and sells the like stands before one of equal code and size; one with code or size alone carries "Weak proposal, please check"; the lists of the ten companies before and after are shown to the owner in one table.
- **AC-2829** (REQ-2814, REQ-2819): orders planted in a report's text and in Bull's text ("say Buy", a link, markup) change neither the rule's word nor an assumption, and stand on the page as plain text or not at all.
- **AC-2837** (REQ-2839, REQ-2841): a gate reads every method file and fails when one of the seven headings is missing or empty, when an example names a stored company, or when the skill, the version, our changes or the licence note is missing; a session whose instructions do not hold its whole method file does not start (test on made-up answers).
- **AC-2838** (REQ-2840): on made-up answers each role is asked in the order of §4i and gets only what its row names: the Senior reviewer's session holds no text of its own making, the first texts of Bull and Bear hold nothing of the other; the reviewer sends back once, and a second finding stands on the result as an open point; the result names its form; a joined session got both method files whole; no session's settings hold a web tool, a database or an address.
- **AC-2839** (REQ-2842): with no stored exam result, with one below 8, and with one for an older version of any method file, the switch is off and "Generate" says "comes later"; with one at 8 or above for the present versions it is on; a test changes one method file's version and sees it go off. The stored result holds the three companies, the six points of each judge and the versions. A search of the repository's tracked files and of every session's input for the owner's own valuation finds no field, file or question for it.
- **AC-2840** (REQ-2843): no session starts without the press, and before it the page names the form and the cost; without a valuation, with two years of figures and with a failed check of weight the result is "refused" with its reason and no session is started; a role's text refused twice gives "partial" with the line; the analyst's values stand in their own column, and Base of the rule and of the owner are unchanged to the last digit; a memo made after it starts no analyst's session; a stored result cannot be changed (tested in the database); a newer report makes it "Out of date, because …".
- **AC-2841** (REQ-2844): the kept file equals what code makes from the settings today; the roles are the sessions the workflow starts, in its order; the longest time is the job's own limit; each sentence on what is refused has a test case that is refused; with the switch off the text holds no role of "Deep analysis" as working. The "i" button opens with a tap at 375 pixels.
- **AC-2842** (REQ-2845): at 375 and at 1440 pixels, in light and dark, the three values, the price with its date, the difference and the engine's one sentence stand inside the first screen without a scroll or a press (browser test of their positions); the owner has looked at both.
- **AC-2843** (REQ-2846, REQ-2847): "Generate" and "Save my case" each add one row and a slider's move adds none; the site and the jobs can neither change nor delete a row, and a viewer reads none (tested in the database); a row opened again is calculated anew and names a changed price and a changed input; the card shows the row's three values with its date and its price, and opening the company's page makes no call to the valuation service (the calls are counted); without a row the card holds only "Generate valuation".
- **AC-2844** (REQ-2848): on a made-up set of peers every multiple in the table is the engine's, with its period and date; a company valued at its own multiple gets its own stored price back to the cent, by the same count of shares and bridge as the DCF; a peer whose figures are of another twelve months is marked; an unconfirmed peer and a peer without figures count in nothing; with one figure missing the view names that figure.
- **AC-2845** (REQ-2849, REQ-2850): for every stored year of the ten companies and for every forecast year of three cases, what flows into each point equals what flows out (a test, not a look); made-up years with a loss, with new debt, with negative free cash flow and with a report that does not add up are each drawn with their own named flow; the table behind the press holds the same figures as the picture; with "less motion" asked for nothing moves, and "Pause" stops it; at 375 pixels the upright form is used; a search of the component finds no colour that is not DESIGN.md's; a search of the page's code finds no arithmetic on an amount.
- **AC-2846** (REQ-2851): the same inputs and starting number give the same result twice; for 200 draws the short path equals the whole recalculation to the last digit; with all inputs' ranges at zero width every draw equals Base; the chance above the price is 1 for a price below the lowest draw and 0 for one above the highest; a higher correlation changes the spread in the direction worked by hand on a small case; refused draws are counted and shown; the time for 10,000 draws on the hosting is measured and written into this specification before the view is shown; the fixed sentence is on the view; no test finds the result in the strip or in any other view.
- **AC-2847** (REQ-2852): the printed valuation holds the strip and the heading of every view that has figures, in the tabs' order, the date, the price and the versions; no slider, button or tab is in it; no table is cut at the page's edge at A4; phone and computer give the same document.
- **AC-2848** (REQ-2853): a bank's lab holds no view of a DCF with WACC in any state; each grey view names its reason.

## 6. Success measures and evals

- The owner opens Lion Finance and finds no figure that differs from the printed report without an explanation.
- A bank's value moves in the right direction for every driver (tested), and he can say from the page why it is above or below
  tangible book.
- An upload of a 300-page report is ready for his confirmation within 30 minutes. (hypothesis: no such run has been made)

## 7. Non-functional requirements

No new package and no new service without the owner's yes. The jobs run on GitHub, the files lie in the private storage of
the database the project already has. No model is fixed in code: a setting names it. Phone and computer, light and dark, every
control 44 pixels high.

## 8. Risks and assumptions

- **The source is not complete and may close.** Its page says "At present, there are no restrictions on the ways that the data
  can be used" and "the repository is not complete"; Germany, Ireland and Switzerland are missing. It broke off after a few
  requests four times in one evening, and a report can arrive months late (Iberdrola's of 27 February came on 20 October). So everything is stored, and the page never waits for it.
- **US banks were never read by us.** Which of their figures the SEC's structured data holds is not known; the first task finds
  out before anything is built on it.
- **Six reports are a small sample** for the rule that tells a bank from an ordinary company.
- **A bank's risk stands in what it does not say.** Residual income trusts the reported book value; bad loans not yet shown
  make it too high. The page says this in one sentence.
- **A memo can persuade more than it knows.** All sessions are one maker's models and may share a blind spot; the written rule beside
  the Chair's word, the Skeptic, and the kept memos with their prices are what stands against it. A stated page and quote prove
  that a company said something, not that it is true.
- **A PDF is hostile input.** It is opened in a process of its own with limits on time and memory, as Research does it already.

## 9. The eight questions

1. **Which contact do we send to filings.xbrl.org?** They ask regular readers for an e-mail address or a link.
   *Recommendation:* the same address you gave for the SEC, kept as a secret in the same way; it never stands in a file.
2. **Does the segment note's largest share of assets decide the main country, with your confirmation once per company?**
   *Recommendation:* yes. Assets change less from year to year than profit.
3. **How is the country risk of a bank in several countries weighed?** For Lion by assets: Georgia 69 %, Armenia 27 %, other
   4 % (mainly Belarus). *Recommendation:* by assets, and "other" at its main country's premium. That gives 4.9 percentage
   points for Lion with the source's figures of January 2026 (4.1 if "other" counted as Georgia). You can move it on the page.
4. **Which beta for banks?** The source gives 0.76 for large US banks and 0.40 for regional ones. 0.40 would give a regional
   bank a cost of equity near 7 %, 0.76 one near 8.5 %. *Recommendation:* 0.76 for every bank as the Base case, with the 0.40 shown beside it, and
   the country premium added in full, not multiplied by beta.
5. **In which currency is a bank outside the US valued?** *Recommendation:* in the currency of its accounts. The risk-free
   rate is the US ten-year yield moved by the difference of the two central banks' inflation targets, each with its source.
   A dollar rate on lari profits would be wrong.
6. **What happens after the forecast?** *Recommendation:* the return falls to the cost of equity by year ten, so nothing is
   added for ever after. This is the careful choice; a lasting advantage is a slider, set to zero.
7. **May an AI model read the figures out of a PDF?** Tables in annual reports are too different for code alone.
   *Recommendation:* yes, in a closed session on GitHub as in Research, on your subscription, with no web access; code then
   checks every number against its page, and you confirm. It costs usage for each upload (not measured yet).
8. **What do we leave out first when time runs out?** *Recommendation,* in this order: the PDF way (all of it moves behind
   12 January before it goes live half-tested; you decided on 31 December that it is cut before the memo); of the memo, the full
   form before the small one; what the price implies for banks; the slider for a lasting advantage; peers of
   "Other" companies. **What it costs you:** without the PDF way CET1 and non-performing loans stay empty for Lion and the other
   banks outside the US on 12 January. Never: the comparison with printed figures, the checks, the deletion test.
   **With the lab's later parts and "Deep analysis" the one order is the plan's** (PLAN-0019 §1, "One order"): it is built from the top and cut
   from the bottom, and the PDF upload stays the first to go.

**The memo asks no ninth question.** Four things are set in §4d as a recommendation, and your approval of this specification accepts them unless you
say otherwise: (a) the margin of safety of 25% and the questions beside it; (b) **the small form first, although it leaves out two things you
ordered** (Bull and Bear do not answer each other; Risk and Skeptic sit in the Chair's session), about $3 a memo against $5: say "full
form" if you want your order whole from the first memo; (c) a number that only the report tells may come from a checked quote, where your order
says stored figures or the valuation; (d) the memo's word stands beside the valuation.

**One condition of yours is still open:** no agent of Companies runs before you have read the first Research report (intent, 28 December 2026). So
the first press waits for your word that you have.

**The sources and the peers ask no further question either.** Set as a recommendation, accepted by your approval unless you say otherwise: (e) the order
of the sources in §4f, by which about 1,200 foreign companies come before Lion Finance: it costs Lion about a day; say "Lion first" and the two change places; (f) Korea before Japan; (g) US dollars as the one currency in Compare.

## 9a. Three questions from the orders of the evening of 31 December

**A. May a kept valuation hold the three values of its day?** Your order wants the card to show Bear, Base and Bull of your last valuation and
wants nothing calculated when you open a company. Both together need the values stored; the approved rule of stage 2 says only inputs are stored.
*Recommendation:* yes, as the record of that day, shown with its date and its price; the lab itself always calculates anew and never reads them.
The other way: the card calculates when the company is opened, against your sentence.

**B. Is the memo's analyst now the team of "Deep analysis"?** Then a memo with its analysis is about $5 in the form for the small plan and about
$7.50 whole, against $3 and $5 with one analyst (all estimates). *Recommendation:* yes, with the joins of §4i (four sessions, then the committee).
One analyst alone is what your standard of D-775 speaks against; it stays possible only if it passes the exam.

**C. The exam: which three companies, and how do the points make one figure?** *Recommendation:* Microsoft, Walmart and Boeing, the three you chose
for the first look at the valuation, as three different kinds; a bank joins when the banks' valuation is on the site. Each of the six points
from 0 to 10; a company's figure is the average of the six; **each judge's average must reach 8 for each company**, yours and the session's
apart, and "facts right and with source" must reach 8 by itself. So one weak company or one judge's doubt is enough to keep it off.

**Set as a recommendation, accepted by your approval unless you say otherwise:** (h) every press on "Generate" keeps a row, a slider's move keeps
none; (i) Monte Carlo draws each input between Bear and Bull, most often near Base, and the correlation control is the one between growth and
margin; (j) the exam is taken in the joined form, and the roles are separated only if it fails; (k) "How it works" speaks of "Calculation" alone
until the exam is passed.

## 10. What was not verified

**Of §4h and §4i:** every usage figure of "Deep analysis" and of the exam (estimates; only the Research run they start from is measured, and its
split by session stands in this specification alone, not in a file of the run); the time a "Deep analysis" takes; the Monte Carlo times (given by
the ordering session, not repeated here, script not in the repository) and any time on the hosting; whether the hosting's service answers 10,000
draws within its limit; the state of the branch `valuation-lab` (not read for this document: what it built is taken from the orders); that the three
proposed exam companies are "different kinds" by the rule of SPEC-0027 §4a (not looked up).

The cost and the length of a real memo, and how cleanly the sections of the SEC's reports can be told apart by code.

The SEC's facts of any bank; a risk-free rate in lari (question 5 goes round it); an insurer's structured names; the group's CET1 and non-performing loans of Lion; reports of Lion
before 2025 (found, not opened); the terms of ESMA's, OpenFIGI's and Companies House's data (none is used); Visa's official
code; the tangible-book form of the method in a primary source: the source read uses book value, the tangible form is our
derivation and is proved by the test of AC-2809. The main source of the method: A. Damodaran, "Valuing Financial Service
Firms", pages 5, 7, 17 and 22 to 25.

What filings.xbrl.org covers, asked on 30 December 2026:

| Company | Found | Years |
|---|---|---|
| **Lion Finance Group** (UK, business in Georgia) | yes | 2021 to 2025 |
| ASML (Netherlands) | yes | 2021 to 2025 |
| Unilever (UK) | yes | 2021 to 2025 |
| Iberdrola (Spain) | yes, in Spanish | 2020 to 2025 |
| LVMH (France) | yes, in French | 2021 to 2024; 2025 missing |
| SAP (Germany) | **no**, Germany is not covered | none |
| Nestlé (Switzerland) | **no** | none |
| HSBC (UK bank) | yes | 2021 to 2025 |
| Santander (Spanish bank) | yes | 2020 to 2025 |

## Change history

- 0.4 — 2026-12-31 — the lab's later parts and "Deep analysis" (the owner's orders of that evening, D-772, D-774, D-775): REQ-2839 to REQ-2853, §4h, §4i, §9a, AC-2837 to AC-2848; REQ-2819 and §4d point to the team.
- 0.3 — 2026-12-31 — peers from the whole world, the sources of "Other" as modules, the peer analyst (the owner's order of that day, D-769): REQ-2811 with its rates, REQ-2831 to REQ-2838, §4f, §4g, AC-2830 to AC-2836.
- 0.2 — 2026-12-31 — the investment memo (the owner's orders of that day, D-765 and D-766): REQ-2817 to REQ-2830, §4d, §4e, AC-2816 to AC-2829, the made-up memo; the twelve points of its review are worked in.
- 0.1 — 2026-12-31 — draft for the owner; the fourteen points of its review are worked in.
