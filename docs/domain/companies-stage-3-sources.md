---
id: companies-stage-3-sources
type: domain
title: Companies, stage 3 — what may be read for companies outside the SEC and for banks, with real examples
status: living
updated: 2027-01-02
related:
  - "[[SPEC-0028-companies-stage-3-other-banks-pdf]]"
  - "[[companies-sources]]"
---

# Facts for the documents of stage 3 (Other, banks, kinds and countries)

Read in the night of 30 to 31 December 2026, 23:49 to 00:29 local time. **[P]** = read on the publisher's own page or file,
a copy kept outside the repository. **[S]** = a search engine's summary only: a pointer, build nothing on it. **[R]** = this repository's own record.
**[C]** = calculated or reasoned by us. "Not verified" stands where it is so.

## 1. filings.xbrl.org: may we use it? Yes

Run by XBRL International, a not-for-profit consortium. [P]

| Point | Words on the page | Address |
|---|---|---|
| Use | "At present, there are no restrictions on the ways that the data can be used." | https://filings.xbrl.org/docs/about ("Terms of use") |
| Scripts | "The filings in filings.xbrl.org can be accessed via a public API." "Access to the API is provided free of charge, but we reserve the right to alter the API at any time, including applying rate limits or withdrawing it completely." | https://filings.xbrl.org/docs/api |
| Contact | "If you are routinely using the API, please set a user agent that includes a contact email address, or a link to where we can find your contact details." | same |
| Whole list | "There is one index file per year" (`/indexes/filings-{YEAR}.json`); "please download the index files instead of retrieving every page of results"; "please make conditional requests" (If-Modified-Since, 304) | same |
| Crawl rules | All agents: `Crawl-delay: 2`; not allowed: folder listings (`/*/$`, `/*/?`) and `/filing/*/validation`; `/indexes/` allowed | https://filings.xbrl.org/robots.txt |
| Not complete | "Although we aim to include as many filings as possible, the repository is not complete." "These countries include: Germany, Ireland" (no usable source) | docs/about |
| Delay | "there may be a significant delay between a filing being submitted … and it being added to our index" | docs/about |
| Quality | "Many of the filings in the index have validation errors and warnings."; the ESEF Reporting Manual's rules are not checked | docs/about |

- Storing, showing, credit: no separate sentence; covered by "no restrictions". Naming the source is our choice, not their demand.
- "At present" can change: read the page again before building and at intervals.
- The report itself is the company's text. The site's sentence speaks of "the data"; long passages of a report were not looked into.
- https://www.xbrl.org/the-consortium/about/legal/ lists only a cookie, a trademark and similar policies; none of them was opened.
- **Owner's decision needed:** a routine reader is asked to carry a contact address or link. Tonight's few requests carried a generic name.
- The front page counted 27,924 filings (10,134 of them from Ukraine; UK 3,009; no line for Germany, Ireland or Switzerland): https://filings.xbrl.org/ and /source.

**Reliability, seen tonight.** Company queries of the API took up to about a minute. After 1 to 9 answered requests the server refused new
connections ("failed to receive handshake"), and answered again after about five minutes; this happened four times. Whether that is a limit or
a weak server is not known. So: a nightly or on-demand job that stores what it read, never a live call from a page.

### Alternatives (not needed as a replacement, but for the gaps)
- **UK, National Storage Mechanism (FCA).** "You may use the material and documents contained in the NSM for any lawful purpose not otherwise
  excluded by these terms and conditions or the Acceptable Use Policy." [P] https://data.fca.org.uk/artefacts/NSM_Terms_of_Use.pdf. But its
  robots.txt [P] (https://data.fca.org.uk/robots.txt) says `Allow: /` for general agents with "search=yes, ai-train=no, use=reference", and
  `Disallow: /` for ClaudeBot, Claude-Web, anthropic-ai and others. That PDF was fetched in the same command as
  robots.txt, before its rules had been read; one document, nothing more was asked. No automatic reading there without a separate decision. The Acceptable Use Policy was not read.
- **ESAP (the EU's single access point):** collection since July 2026, open to the public by July 2027, free, with an API. [S, ESMA's pages]
  So not usable for January 2027. Its re-use terms: not verified.
- **Companies House, Germany's and Switzerland's registers:** terms not verified.
- **The SEC for foreign companies:** some large European companies file 20-F there with IFRS tags. The code already knows the forms 20-F and
  40-F and answers "not covered yet" (`ingest/companies/figures.py`, FOREIGN_FORMS) [R]. It would be a second way for SAP. Which of the companies below have IFRS facts there: not verified (no request to the SEC tonight).

## 2. What it covers: real examples

Identifiers from GLEIF (section 3). Asked: `/api/filings?filter=[entity.identifier = LEI]`. [P] All filings found: 0 errors, xBRL-JSON and a package offered.

| Company | LEI | Found | Years (end of year) | Report opened: language, taxonomy | Warnings of the newest |
|---|---|---|---|---|---|
| **Lion Finance Group PLC** (GB) | 213800XKDG12NQG8VC53 | yes | 2021, 2022, 2023, 2024, 2025 | 2025: English, IFRS 2024 | 0 |
| SAP SE (DE) | 529900D6BF99LW9R2E68 | **no** (0) | none: Germany is not covered | | |
| LVMH (FR) | IOG4E947OATN0KJYSD45 | yes | 2021 to 2024; **2025 is missing** | 2024: **French**, IFRS 2022 | 0 |
| Nestlé S.A. (CH) | KY37LUS27QQX7BB93L28 | **no** (0) | none: no Swiss source | | |
| ASML Holding N.V. (NL) | 724500Y6DUVHQD6OXN27 | yes | 2021 to 2025 | 2025: English, IFRS 2024 | 6 |
| Unilever PLC (GB) | 549300MKFYEKVRWML317 | yes, each year twice (GB and NL) | 2021 to 2025 | not opened, server refused | 15 |
| Iberdrola, S.A. (ES) | 5QK37QC7NWOJ8D7WVQ45 | yes | 2020 to 2025 | 2025: **Spanish**, IFRS 2024 | 0 |
| **HSBC Holdings plc** (UK bank) | MLU0ZO3ML4LN2LL2TL39 | yes | 2021 to 2025 | 2025: English, IFRS 2024 | 3 |
| **Banco Santander, S.A.** (euro-area bank) | 5493006QMFDDMYWIAM13 | yes, 15 filings (ES in Spanish and English, GB in English) | 2020 to 2025 | 2025 (GB): English, IFRS 2024 | 6 (the GB one); 0 (the Spanish one) |

TBC Bank Group (LEI 213800T6NS9N2WQ3B328), Shell and Enel: not answered or not asked; not verified.

**Traps for the builder (all seen in the answers):**
1. `period_end` can be wrong: Unilever's reports for 2022 to 2025 stand under 2023-02-09, 2024-02-08, 2025-02-13 and 2026-02-12. Take the year from the facts' periods.
2. One year can come several times (country, language, amended). The site does not say how they relate.
3. A day's amount "at 31 December 2025" is written `2026-01-01T00:00:00`, a year as `2025-01-01/2026-01-01`.
4. The delay is real: Iberdrola's 2025 report, published 27 February 2026, was added on 20 October 2026.
5. `published` is often empty.
6. Annual reports only in these examples; no quarterly figures. The last twelve months cannot be made from this source. [C]
7. The package is a .zip or .xbri. No package was opened. The site offers messages only as counts in this answer; the messages themselves were not read.
8. Figures come rounded as printed: thousands (Lion), millions (HSBC, Santander, LVMH, Iberdrola), hundred thousands (ASML).

**How deep the tagging goes.** In all six opened reports the lines of the primary statements (income, balance sheet, cash flow, changes in equity)
are single tagged numbers: Lion 949 facts with 150 number names, HSBC 1,052, Santander 1,952, ASML 734, LVMH 678, Iberdrola 869. **The notes are
whole blocks of text**: their numbers are not separate facts. Whether every single line is tagged was not compared with the printed report.
Many lines carry the company's **own** name (Lion: 203 of 949 facts), for example Lion's customer loans and cost of risk.
Each needs an anchor or a mapping confirmed once by the owner.

### Lion Finance Group, year 2025, thousand GEL: what a bank's page needs
Source: https://filings.xbrl.org/213800XKDG12NQG8VC53/2025-12-31/ESEF/GB/0/213800XKDG12NQG8VC53-2025-12-31-T01.json [P]

| Figure | Tagged as a number? | Name | Value |
|---|---|---|---|
| Net interest income | yes | ifrs-full:InterestRevenueExpense | 2,971,741 |
| Interest income / expense | yes | RevenueFromInterest / InterestExpense | 5,371,115 / 2,351,767 (deposit insurance 47,607 stands apart, own name) |
| Net fees | yes | FeeAndCommissionIncomeExpense | 657,487 |
| Operating income | yes | RevenueAndOperatingIncome | 4,303,256 |
| Operating costs | yes | OperatingExpense | 1,556,087 |
| Expected credit losses on loans | yes, **own names** | …ExpectedCreditLossOnLoansToCustomersAndFactoringReceivables, …OnFinanceLeaseReceivables | 143,434 and 2,506 |
| Cost of risk, all | yes, **own name** | …CostOfRisk | 169,497 |
| Customer loans (net) | yes, **own name** | …LoansToCustomersFactoringAndFinanceLeaseReceivables | 40,065,664 |
| Customer deposits | yes | DepositsFromCustomers | 38,629,974 |
| Equity of the owners | yes | EquityAttributableToOwnersOfParent | 8,420,184 |
| Goodwill / other intangibles | yes | Goodwill / IntangibleAssetsOtherThanGoodwill | 41,253 / 376,402 |
| Profit of the owners | yes | ProfitLossAttributableToOwnersOfParent | 2,161,329 |
| Risk-weighted assets | **no**, text block "capital adequacy" (own name) | in the words of the block | JSC Bank of Georgia 32,187,358; Ameriabank 15,054,624 |
| Tier 1 ratio | **no**, same block | | JSC Bank of Georgia 20.5%; Ameriabank 14.4% |
| **CET1** | **no**; the words do not appear in any block | | for the group: not found in this file |
| **NPL ratio** | **no**; only a definition and Stage 3 tables inside blocks | | not found in this file |

Capital is given **per bank under two regulators' rules**, never for the whole group: the page must say so and must not add them up.
HSBC and Santander: likewise no single fact for CET1, risk-weighted assets or NPL; "CET1" stands only in text blocks. So the regulatory figures come from the PDF way (part c: page, quote, the owner's confirmation).

Calculated from these figures [C], a check that the page is possible: tangible equity 8,002,529 (2024: 6,624,908); return on average tangible equity
29.6%; cost to income 36.2%; cost of risk on average net loans 0.40% (a search summary gives 0.4% as the group's own [S]); net interest income on average **total** assets 5.3%.
A true NIM divides by interest-earning assets, whose average is not tagged: our own definition must be written on the page and will differ from the company's.

**Santander is built differently:** loans and deposits have no plain total. They stand by class (customer deposits: 979,150 million EUR at amortised cost, 25,930 designated at fair value, 36,120 held for trading). The mapping must be able to add such parts. HSBC: customer loans 988,399, deposits 1,786,828 million USD, both plain.

## 3. Kind, country and listing by rule

**GLEIF** [P]. Terms (https://www.gleif.org/en/meta/lei-data-terms-of-use): "provided under the CC0 licence"; "provided for free"; no impression that GLEIF supports
the site; its logo only on request. API https://api.gleif.org/api/v1/lei-records, robots.txt allows everything; the golden copy was of the same day. Gives: name, former names, legal address, headquarters, legal form,
status, ISIN of a share (Lion: GB00BF4HYT85). It gives **no industry and no ticker**. A search by name also returns subsidiaries and US "ADRhedged" funds: the owner chooses.

**GLEIF does not find Georgia.** For Lion Finance the legal address and the headquarters are both 29 Farm Street, London, GB; former names "Bank of Georgia Group PLC". TBC Bank Group: both London too.

**What does say Georgia** (all in the 2025 report of section 2) [P]:
- `CountryOfIncorporation` "England and Wales"; registered office London. **`PrincipalPlaceOfBusiness` is not tagged at all.** (Where it is tagged it is free text: HSBC and ASML an address, Iberdrola a sentence naming five countries. So never rely on it alone.)
- All amounts are in GEL. The accounting policies say: the functional currency of Lion Finance Group PLC and of JSC Bank of Georgia is the Georgian lari.
- The segment note (a text block, not facts), 2025, of the group's total: Georgian Financial Services 69.2% of assets and 70.7% of operating income; Armenian 27.2% and 25.3%; other businesses (mainly the bank in Belarus) 3.6% and 3.9%. [C from the note]

Proposed rule [C]: (1) registered country = GLEIF; (2) if the reporting currency is not that country's currency, mark "differs: look"; (3) main country = the largest share of assets or income in the segment note, with page and quote, **confirmed by the owner once**; (4) show both, "Georgia (registered in the United Kingdom)". Currency alone is a hint, not proof: HSBC and many others report in USD.

**Kind of company.** GLEIF, filings.xbrl.org and the ESEF reports opened give no industry code. Ways:
- *From the accounts (tested on six reports, no more):* the three banks all have `InterestRevenueExpense` and none has `CurrentAssets`; the three ordinary companies are exactly the reverse. `DepositsFromCustomers` alone fails (Santander lacks it). `InsuranceRevenue` alone does not mean insurer: HSBC has it. No insurer's report was opened, so the insurer's rule is **not verified**.
- *An industry code:* Damodaran's company list `indname.xlsx`, saved copy of 30 December [P, source in [[companies-sources]] §8]: about 48,000 companies of the world with exchange and ticker, industry group, SIC code, country. Lion: "LSE:BGEO, Bank (Money Center), 6020, **United Kingdom**"; TBC likewise. So right on the kind, not on the main country. Use allowed with the source named, not for resale. Its codes are not the SEC's official ones; it is a yearly list.
- The two together agree: kind set. They disagree or one is missing: propose, the owner confirms.

**Weak spot in today's code** (`ingest/companies/job.py`, `financial_kind`): every code beginning with 60 is "bank". Damodaran's list gives **Visa 6099**, which would make it a bank; Mastercard, PayPal and Fiserv 7389 (ordinary); American Express, Capital One and SoFi 6141 ("other"), though they take deposits. The SEC's own code for Visa: not verified. Decide 6099 and 61xx by the accounts (deposits and net interest income), and test it.

**Tickers and listings for the suggestions:**
- Legal today: the SEC's list (US, in use) and Damodaran's list (world, exchange and ticker). The second is enough to type "Lion" and see "London, Bank"; the main country must come from our own confirmed record.
- filings.xbrl.org's yearly index: names and LEI of everyone with a report; tells at once whether figures exist.
- ESMA's instrument register (ISIN, trading place, LEI of the issuer) and OpenFIGI (ISIN to ticker, free, limited rate): terms **not verified** [S].

## 4. US banks

**What the repository knows [R]:** very little. The proofs read ordinary companies only (Microsoft, Walmart, Boeing; later the ten). **No bank's facts were ever read**, so which bank figures exist in the SEC's data is **not verified**, neither net interest income, deposits, loans and provisions nor CET1 and NPL.
Two recorded limits matter ([[companies-sources]] §1): the service carries only facts that "use a non-custom taxonomy" and "apply to the entire filing entity". So a figure under a bank's own name, or for one part or class (often the case for capital per bank and for credit quality by loan class [C, expectation]), is missing there. The report's own data file (already read for segments) may hold it.
**First task of the build:** one proof run on two or three banks (for example JPMorgan and a regional one) listing which names exist, CET1 and non-accrual loans included.

**FDIC and FFIEC:**
- FDIC in `ingest/newsletter_terms.py`: **"no"**; `docs/domain/radar-sources.md`: the terms page answered 403 on 23 December 2026, so they were never read. That "no" is about news texts, and means "not read", not "forbidden".
- FFIEC: **not mentioned** in `docs/domain` or that file.
- FDIC's data service (BankFind, api.fdic.gov) is listed on data.gov as public domain, without a key [S]. It speaks of the insured bank, not of the listed holding company, so its CET1 is not the group's. Terms and fields: not verified; no request was made.

## 5. The method for a bank

Main source [P]: A. Damodaran, "Valuing Financial Service Firms", https://pages.stern.nyu.edu/~adamodar/pdfiles/papers/finfirm09.pdf (pages of the PDF).
- Why no WACC and no EBITDA: "Debt is raw material, not capital" (p. 7); "the notion of cost of capital and enterprise value may be meaningless" (p. 5).
- The model: "Value of Equity = Equity Capital invested currently + Present Value of Expected Excess Returns to Equity investors" (p. 22); "Excess Equity return = (Return on equity – Cost of equity) (Equity capital invested)" (p. 23).
- End value: (net income − cost of equity × book equity) ÷ (cost of equity − growth) in the year after the forecast (p. 25). In his example the end return is set equal to the cost of equity, so the end value is 0.
- He uses **book** equity. **Tangible** book is the owner's choice; no primary source for it was read.

**Formula on tangible book [C, our derivation; to be checked in the engine's test].**
TBV = equity of the owners − preferred and other equity instruments (AT1) − goodwill − other intangibles.
Value = TBV₀ + Σ (ROTEₜ − kₑ) × TBVₜ₋₁ ÷ (1+kₑ)ᵗ + [(ROTEₙ₊₁ − kₑ) × TBVₙ ÷ (kₑ − g)] ÷ (1+kₑ)ⁿ, with ROTE on **opening** TBV.
TBVₜ = TBVₜ₋₁ + profit − dividends − buybacks + new shares − increase of intangibles.
Two conditions, or the sum is wrong: (a) every change of equity runs through that line; (b) **money put into new intangibles beyond their amortisation must be taken off the excess return**, for it lowers TBV without being paid to the owners. The test: value by dividends = value by residual income, to the last digit.
Per share: divide by shares, then change the currency (Lion: accounts in GEL, share in pence).

**Inputs:** three to five years of profit, equity, AT1, intangibles, dividends, buybacks, shares; forecast of ROTE, growth of loans or risk-weighted assets, payout; the CET1 target (payout may not push CET1 below it); kₑ; g below the risk-free rate and an end ROTE that fades towards kₑ unless the owner says otherwise (the last three are proposals [C]).

**Cost of equity with country risk:** kₑ = risk-free + beta × premium of a mature market + country premium.
- Beta: for financial firms "we would skip this step" of unlevering; "we will use the average levered beta for comparable firms" (p. 17). So **not** the column "Unlevered beta corrected for cash" the site uses for ordinary companies. US, January 2026: Bank (Money Center) **0.76**, 15 firms; Banks (Regional) **0.40**, 568 firms (`…/datafile/Betas.html`, saved copy) [P]. 0.40 gives a very low cost of equity: the owner should see it before it is used.
- Country premiums, "Last updated: January 5, 2026", https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/ctryprem.html [P]:

| Country | Moody's | Default spread | Country premium | Total equity premium |
|---|---|---|---|---|
| Georgia | Ba2 | 2.56% | 3.90% | 8.13% |
| Armenia | Ba3 | 3.06% | 4.66% | 8.89% |
| Belarus | C | 17.50% | 26.66% | 30.89% |
| United Kingdom | Aa3 | 0.51% | 0.78% | 5.01% |
| Spain | A3 | 1.02% | 1.55% | 5.78% |
| United States | Aa1 | 0.23% | 0.23% | 4.46% |

- Mature premium in that table: 4.23% (8.13 − 3.90). The site uses 4.62% of 1 December 2026: **do not mix the two dates** without saying so.
- Lion needs the countries weighed, not the UK's 0.78%. By assets of 2025: 4.1% if "other businesses" are counted as Georgia, 4.9% if all of them as Belarus [C]. Who weighs, and by what: the owner's choice. Whether beta also multiplies the country premium: his page names no single rule for a company; not verified.
- Currency: kₑ, forecast and g in **one** currency. A dollar kₑ on lari profits is wrong. Either a lari risk-free rate, or dollar kₑ changed by the difference in inflation. A lari source: not chosen, not verified.
- Yardstick, January 2026: price to book and return on equity of US banks: Money Center 1.62 and 12.86%, Regional 1.14 and 9.75% (`…/datafile/pbvdata.html`) [P].

**Visa and other payment companies.** Proposed: **"Payment network", handled as an ordinary company** (free cash flow, WACC, margins), marked in the sector as Financials, never beside banks for NIM or CET1.
Reason: a bank earns the spread between what it pays for funds and what it charges borrowers (Damodaran, p. 2 [P]); Visa in its own words "is not a bank and does not issue cards, extend credit or set rates and fees for account holders" (annual report 2014, https://www.sec.gov/Archives/edgar/data/1403161/000140316114000017/v09301410-k.htm; read only through a search summary [S], open it before quoting). So its debt is financing, not raw material.
Say beside it: client money and collateral are not its own cash; it guarantees settlement between its clients.
By rule: no customer deposits and no net interest income as the main income → ordinary method. American Express and Capital One do lend and take deposits: "other financial, comes later" [C; their accounts were not read].

## 7. The eight test companies: the SEC's data beside the printed report (2 January 2027)

Our side: the SEC's figures service (`companyfacts`), read on 2 January 2027. The printed side was typed by a session that had not seen ours, from
the PDF on the company's own site [P]; for M&T from a third-party copy of its 10-K, because the two first-hand sites refuse automated reading, not compared with
the original. Millions of the report's currency. "Equal" = every figure compared is the same to the last digit.

| Company | Year | Compared | Result |
|---|---|---|---|
| Toyota | to March 2025 | revenue, operating profit, net profit, assets | equal |
| Toyota | to March 2026 | revenue 50,684,952; operating profit 3,766,216; net profit 3,985,761; assets 105,522,331 (print) | **missing in the service.** It holds only the cover of the 20-F filed on 2026-06-10; the figures are in the report's own data file |
| TSMC | 2024 | revenue, operating profit, net profit | equal |
| TSMC | 2025 | revenue 3,809,054.3; operating profit 1,936,091.7; net profit 1,695,124.9; assets 7,932,842.5 (print) | **missing in the service,** as Toyota's (20-F filed on 2026-04-16) |
| Novo Nordisk | 2025 | revenue, operating profit, net profit, assets, equity, operating cash flow, shares | equal; 4,444 million shares are those without the company's own, the cover prints 4,465 |
| Alibaba | to March 2026 | the same seven | equal, but for one: the service's share count from the cover is 1,858.0 million, **ten times too small**; print and balance sheet say 18,580.4 |
| SAP | 2025 | ours: revenue 36,800; operating profit 9,617; net profit 7,326; assets 70,362; equity 45,073; operating cash flow 9,156 | **print not read:** the company's site refuses automated reading |
| Canadian National | 2025 | ours: revenue 17,304; operating income 6,587; net income 4,720; assets 58,555; equity 21,568; operating cash flow 7,049 | **print not read,** as SAP |
| JPMorgan Chase | 2025 | net interest income, other income, revenue, expense, provision, both net incomes, assets, allowance, deposits, equity, goodwill | equal |
| JPMorgan Chase | 2025 | loans: ours 1,408,905, print 1,493,429 | **differs:** ours is the loans kept to maturity ("retained"); 84,524 held for sale or at fair value are not in it. Loans after the allowance (1,467,664) plus the allowance (25,765) give the printed figure |
| JPMorgan Chase | 2025 | other intangible assets: ours 1,300, print 2,560 | **differs:** the service has two parts of 1,300 each, rounded to hundreds; one alone is half |
| M&T Bank | 2025 | net interest income, other income, expense, both net incomes, assets, loans, allowance, deposits, equity, preferred shares, goodwill, other intangibles, non-accrual loans | equal |
| M&T Bank | 2025 | provision for credit losses: ours 485, print 505 | **differs:** 485 is for loans; 20 for promised, undrawn loans come on top |

**Missing in the service for both banks,** under any name: CET1 capital, risk-weighted assets, average interest-earning assets. For JPMorgan also non-accrual
loans (print 9,857) and preferred shares at the year's end (20,045); for M&T the number of shares at the year's end (issued less the bank's own, from print: 151.8 million).
In print: CET1 ratio 14.6% at JPMorgan, 10.84% at M&T.

**What the reader must do because of this** (T2a, T3): (1) where the service has only the cover of the newest report, read the report's own data file,
and until then say "The report of {day} is filed; its figures are not read yet"; (2) never take a share count from the cover when it
is ten times away from the balance sheet's; (3) Canadian National's figures stand under form 6-K as well as 40-F, which is why none was found on 31 December: an annual
figure is known by its period, not by the form alone; (4) Alibaba's US dollar figures beside the yuan are a convenience and are never mixed in;
(5) a bank's loans are "after allowance" plus the allowance when the plain line is only the retained loans; (6) the provision
is the whole one, and where only the part for loans exists the page says so; (7) the two kinds of intangibles are added, since tangible book value rests on them.

### 7a. The filed documents, read on 2 January 2027 (they replace "print not read" above)

The Companies job on GitHub read the newest annual report of ten companies as filed with the SEC (run 53270373394; nothing stored on the site). The printed side was typed again by a session that had not seen ours [P].

| Company | Year | Compared | Result |
|---|---|---|---|
| SAP | 2025 | revenue, operating profit, net profit, assets, equity, operating cash flow | equal |
| M&T Bank | 2025 | the figures of the table above, now from its own 10-K | equal; provision 505 = 485 for loans + 20 for undrawn commitments, both printed |
| Toyota | to March 2026 | revenue, operating profit, both net profits, assets | the report's data file equals print. 3,985,761 is the profit with the minority owners, 3,848,098 that of Toyota's shareholders |
| TSMC | 2025 | operating profit, both net profits, assets | the report's data file equals print. 1,695,124.9 with the minority owners, 1,697,604.0 of the shareholders |
| Canadian National | 2025 | – | **still open:** its 40-F holds no statements; they were filed the same day, 2026-02-04, in a 6-K (0000016868-26-000011) |

**The banks' capital is in the report's own data file,** so FR Y-9C is not needed for it. Millions of dollars, end of 2025:

| | CET1 | Risk-weighted assets | Ratio | Requirement |
|---|---|---|---|---|
| JPMorgan Chase, the holding company | 288,469 | 1,981,692 standardized; 2,045,249 advanced | 14.6%; 14.1% | 11.5% |
| its bank | 294,804 | 1,928,039; 1,864,923 | 15.3%; 15.8% | 7.0% |
| M&T, the holding company | 17,551 | 161,892 | 10.84% | 7.2% |
| its main bank | 19,542 | 161,143 | 12.13% | 4.5% minimum, 2.5% buffer; no sum printed |

JPMorgan marks the two with `ParentCompanyMember` and `JpmorganChaseBankNAMember`; its figure without any mark does not exist, so a reader that takes only unmarked figures finds nothing. HSBC: CET1 132,593 (US dollars), 14.9%.
Santander: 94,383 of 629,430 (euros). Both are in their data files.
JPMorgan's total of non-accrual loans (9,857) is only in the text, its parts are in the data file. Its other intangible assets stand there as two parts of 1,300, rounded; exact is the balance sheet's line less goodwill less
mortgage servicing rights: 64,458 − 52,731 − 9,167 = 2,560, the printed figure.

**Shares in one depositary share, from the filings:**

| Company | Ordinary shares in one | The sentence | Ordinary shares on the cover |
|---|---|---|---|
| Toyota | 10 | "Each American Depositary Share representing ten shares of the registrant’s Common Stock." | 13,033,931,974 (2026-03-31) |
| TSMC | 5 | "(each ADS represents five (5) common shares)"; not on the cover | 25,932,524,521 (2025-12-31) |
| Alibaba | 8 | "each representing eight Ordinary Shares" | 18,580,374,278 (2026-03-31) |
| Novo Nordisk | 1 B share | "each representing one B Share" | A 1,074,872,000 and B 3,390,128,000 |
| SAP | 1 | "each Representing one Ordinary Share" | 1,228,504,232, of them 60,945,184 its own |
| HSBC | 5 | "American Depositary Shares, each representing 5 Ordinary Shares" | not typed |
| Santander | 1 | "American Depositary Shares, each representing the right to receive one Share"; also a figure in the data file | not typed |

**Traps.** (1) Santander's report also holds the sentence "each representing five series 'B' shares": that is its former Mexican subsidiary's. The cover comes first, and a sentence counts only for the company itself. (2) Toyota bought back
1,192,330,962 shares from March 31 to April 27, 2026, about 9% of all: the cover's count is from before it. (3) SAP's cover counts its own shares in; for the market value they are taken out. (4) Alibaba's
wrong count, 1,858,037,427, stands in the company's own data file, not only in the SEC's service; the printed cover says 18,580,374,278. A cover's count is checked against the statements.

**How the report's own data file is reached:** `www.sec.gov` refuses a reader who names no contact ("Undeclared Automated Tool", 2 January). The site's job names it, from its
secret; a script on the laptop does not, and did not try to look like a browser.

## 8. The public regulatory reports of US bank holding companies, FR Y-9C (read 2 January 2027)

**May a job read them? Not now: unclear.** The reports are public, but the one place with the current files, the FFIEC's "Financial Data Download"
(https://www.ffiec.gov/npw/FinancialReport/FinancialDataDownload), answered an automated reader with HTTP 403, its robots.txt too. Its terms could not be read. It was not
worked around. A person can download the quarterly file in a browser. The Chicago Fed's files end with the first quarter of 2021 [P].

**The requirement can be read** [P]: the Federal Reserve's list, last update June 24, 2026 (https://www.federalreserve.gov/publications/files/large-bank-capital-requirements-20260624.pdf);
"information on Board's website is in the public domain", with the Board named as the source.

| Holding company | Minimum | Stress buffer | Surcharge for the largest | CET1 requirement |
|---|---|---|---|---|
| JPMorgan Chase & Co. | 4.5% | 2.5% | 4.5% | 11.5% |
| M&T Bank Corporation | 4.5% | 2.7% | – | 7.2% |

**Never mixed** [P, FDIC's service, records of September 30, 2026]: the holding company's number at the Federal Reserve is 1039502 (JPMorgan Chase & Co.) and 1037003 (M&T Bank Corporation);
the main bank's is 852218 and 501105. FR Y-9C is filed by the top holding company alone; a bank files a Call Report.

**Field names, if the way opens** [P, the form]: CET1 BHCAP859, for the largest banks BHCWP859; risk-weighted assets standardized BHCAA223, advanced BHCWA223; non-accrual loans BHCK1403; loans
held for sale BHCK5369, for investment BHCKB528, together BHCK2122. Average interest-earning assets have no line of their own.

## 6. Not verified, in one list
SAP's and Canadian National's figures against print (section 7); IFRS facts at the SEC for European companies; an insurer's tags; the group CET1 and NPL of Lion; the opening of a report package; Unilever's report; Lion's reports of 2021 to 2024 (found, not opened, so names may have changed between years);
terms of ESMA, OpenFIGI, Companies House, FFIEC, FDIC's data service; the FCA's Acceptable Use Policy; the tangible-book version in a primary source; a lari risk-free rate; Visa's official code and its current wording.
