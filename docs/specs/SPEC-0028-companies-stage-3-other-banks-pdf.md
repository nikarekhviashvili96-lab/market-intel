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

**In:** the three parts above; the group filter ("US companies", "Other"); the kind of every company; the banks' page,
measures, valuation, peers and Compare.

**Not in it:** Georgian companies that are listed nowhere, Reportal and SARAS ("not now, perhaps never"; the way stays open:
a company's group is a stored value, a third one needs no new table); insurers' and other financial companies' own pages;
quarterly figures of "Other" companies (the source has annual reports only); a live call to the source from a page; any
agent's text; any trade.

**What this replaces in approved documents,** once it is approved: for banks and for "Other", the sentences "comes with the banks'
method" and "not covered yet" (SPEC-0026 REQ-2622) and "A financial company is offered no method" (SPEC-0027 REQ-2704). The
intent's third way in, Georgian companies from the SARAS forms, is set aside by the owner's order of 30 December 2026; its text is
corrected when the intent is next reopened.

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2801 | **Owner alone.** Every page, address and stored row of stage 3 follows SPEC-0026 REQ-2601: a viewer and a request that is not signed in get "not found" and no figure. | G9 | must |
| REQ-2802 | **Way in (a), structured annual reports.** A job on GitHub reads filings.xbrl.org, stores the figures with the report's address, the source's own name for each line, the period, the currency and "IFRS", and never a page's visitor. It keeps the site's rules: two seconds between requests, the yearly index file instead of page after page, conditional requests, the contact the owner chooses (question 1). When it is refused it stops and tries the next day. | G16 | must |
| REQ-2803 | **The year comes from the facts, not from the source's label.** The label of a report's period was wrong in real examples (Unilever). Of several reports for one year (two countries, two languages, an amended one) one is used by a fixed order, and which one is said. Two that disagree in a figure: the figure is marked, not chosen in silence. | G16 | must |
| REQ-2804 | **Lines by a versioned mapping file for IFRS**, as for the SEC's names (ADR-0119, point 1). A line under a company's own name (Lion: customer loans, cost of risk) is proposed by the name it is anchored to or its label, and used only after the owner confirmed it once for this company (ADR-0121). Until then the place says "waits for your confirmation". A line that is given only in parts (Santander's customer deposits) is the sum of named parts, and the sum says so. | G15, G16 | must |
| REQ-2805 | **The same audit checks** run on every report of "Other": the balance sheet balances, the cash flow ties, subtotals add up; for a bank the checks that fit it (§4b). | G16 | must |
| REQ-2806 | **What a company is, found by rule** (§4a): group, registered country, main country, sector, currency, accounting rules, kind (ordinary, payment network, bank, insurer, other financial). Each value says where it comes from. Clear: it is set. Not clear: proposed, and the owner confirms. He can correct it at any time; a later run never overwrites his choice. No AI model takes part. | G16 | must |
| REQ-2807 | **Suggestions while typing** show name, exchange, country and kind for companies outside the SEC too, and say whether structured figures exist. The list they come from knows only where a company is registered, so before the first confirmation that country stands there, marked "main country to be confirmed". Lion Finance is confirmed beforehand, on this specification's approval: "Georgia". | G17 | must |
| REQ-2808 | **The banks' page**: net interest margin, cost to income, return on tangible equity, cost of risk, CET1, non-performing loans, loans to deposits, growth of loans and deposits, tangible book value per share, each with one definition (§4b). No EBITDA, no free cash flow, no debt ratio of ordinary companies. A figure the report does not give as a number is empty with its reason. | G15, G17 | must |
| REQ-2809 | **The banks' valuation**: residual income on tangible book value (§4c), in the same engine, behind the same signed request as stage 2 (ADR-0120), with Bear, Base and Bull (§4c), the full working, the price beside it, what the price implies, and the warnings. A bank can never get a DCF with WACC, by any address. | G20 | must |
| REQ-2810 | **The country's risk is in the cost of equity**, by where the bank's business is and not by where it is registered (question 3). | G20 | must |
| REQ-2811 | **Compare and Peers**: a bank's peers are banks. Beside an ordinary company only the measures that fit both are shown, and a line says so. Different accounting rules and year ends are said. **Money amounts are shown in one currency** at one named and dated rate (intent §1, §7 question 16); without a rate the place is empty with its reason. Ratios need no conversion. | G17 | must |
| REQ-2812 | **Way in (c), a PDF.** The owner uploads a public annual report, for a listed company the other ways do not cover **or for a figure or a year they do not give** (a bank's CET1, a missing year), up to 50 MB and 600 pages. It lies in private storage. Each figure taken out has its page number and its quote; **code** finds the quote on that page and the number in the quote, runs the audit checks, and only then shows it. A figure that fails is shown as failed and cannot be confirmed without a correction by hand. Nothing counts before the owner confirms. | G15, G16, G19 | must |
| REQ-2813 | **The deletion.** After the confirmation the file is deleted; without one, 30 days after the upload. The figures, pages, short quotes, the file's fingerprint and the address the owner named stay. The deletion job can reach nothing but this one storage place, and is proved to leave every other row and file. | G19 | must |
| REQ-2814 | **The text of a report is data.** Text from a PDF or a structured report is never an instruction, never markup, never a link that was not checked; a hostile PDF costs a failed reading and nothing else. What the public log says of an upload are counts: no company's name, no figure. | G16 | must |
| REQ-2815 | **One list.** Banks and "Other" companies stand in the list of SPEC-0026 with the group filter; a filter with one choice is not shown. | G17 | must |
| REQ-2816 | **Say what is missing.** For every "Other" company the page says once: annual figures only, no last twelve months, and the date of the newest report and of the last reading. | G16 | must |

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
- **AC-2811** (REQ-2811): bank beside ordinary company and IFRS beside US rules have their line; amounts in lari and dollars stand in one currency with rate and date, or are empty; the peers proposed for a bank are banks.
- **AC-2812** (REQ-2812): a quote that is not on its page, a number that is not in its quote, a table read one column off: each is refused by code, on made-up reports.
- **AC-2813** (REQ-2813): after the confirmation, and on day 31 without one, the file is gone; the figures, the other rows and other files are all there (counted before and after).
- **AC-2814** (REQ-2814): a PDF with orders to the reader, hidden text, a script and a thousand nested objects, and a structured report with orders and markup in its texts: no order followed, nothing shown as markup, the log holds counts only.
- **AC-2815** (REQ-2815, REQ-2816): the list filters by group, and a filter with one choice is not there; an "Other" page says "annual figures only".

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
   12 January before it goes live half-tested); what the price implies for banks; the slider for a lasting advantage; peers of
   "Other" companies. **What it costs you:** without the PDF way CET1 and non-performing loans stay empty for Lion and the other
   banks outside the US on 12 January. Never: the comparison with printed figures, the checks, the deletion test.

## 10. What was not verified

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

- 0.1 — 2026-12-31 — draft for the owner; the fourteen points of its review are worked in.
