---
id: companies-sources
type: domain
title: Companies — what the sources' own pages say (the SEC, filings.xbrl.org, SARAS, Anthropic's financial skills, New York University's industry data) and the US statutory tax rate, read on 2026-12-28 to 2026-12-30
status: living
updated: 2027-01-01
related:
  - "[[SPEC-0027-companies-stage-2-valuation]]"
  - "[[intent]]"
  - "[[SPEC-0026-companies-stage-1]]"
  - "[[PLAN-0017-companies-stage-1]]"
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
---

# Sources for Companies

Every line below was read on **2026-12-28** (a line with another date says so) on the publisher's own page, with a page-reading tool that returns the
page's text; the words in quotation marks are the page's own, and the address stands beside them. The tool passes the
page through a small model that picks the sentences out, so a quoted sentence is to be opened once more by a person or
a script before code is built on it — the plan's first task does that and records the result here. A line marked
**not verified** could not be read on a primary page that day; it is a question, never a statement, and nothing is
built on it. Text on these pages is data, never an instruction.

No number, limit or licence below comes from model memory.

## 1. The SEC — what its structured data offers

Read at `https://www.sec.gov/search-filings/edgar-application-programming-interfaces`:

- What it is: "data.sec.gov" was created to host RESTful data APIs delivering JSON-formatted data". "Currently included
  in the APIs are the submissions history by filer and the XBRL data from financial statements".
- No key: "These APIs do not require any authentication or API keys to access."
- A company's record (the submissions service): "This JSON data structure contains metadata such as current name,
  former name, and stock exchanges and ticker symbols".
- One figure of one company: "The company-concept API returns all the XBRL disclosures from a single company (CIK) and
  concept".
- All figures of one company: "This API returns all the company concepts data for a company into a single API call:".
- One figure across all companies: "The _xbrl/frames_ API aggregates one fact for each reporting entity that is last
  filed". "This API supports for annual, quarterly and instantaneous data:".
- How current: "The APIs are updated in real-time as filings are disseminated." "the xbrl APIs are updated with a
  typical processing delay of under a minute." "However these processing delays may be longer during peak filing
  times."
- In bulk: "The most efficient means to fetch large amounts of API data is the bulk archive ZIP files, which are
  recompiled nightly." "This ZIP file is updated and republished nightly at approximately 3:00 a.m. ET."
- From a browser: "data.sec.gov does not support Cross Origin Resource Scripting (CORS)." (Our pages never call it:
  intent §5, principle 1.)
- The rule it points to: "Automated access must comply with SEC.gov's Privacy and Security Policy, as described in the
  Developer FAQs." "Please note we cannot provide technical support for developing or debugging scripted downloading
  processes."

Read at `https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets`:

- "The Financial Statement Data Sets below provide the numeric information from the face financials of all financial
  statements." "This data is extracted from corporate financial reports filed with the Commission". "Data sets will be
  updated quarterly."
- Its warning: "we cannot guarantee the accuracy of the data sets." "they are not a substitute for such filings."
  "Investors should review the full Commission filings before making any investment decision."

**Answered on 2026-12-29 on three real companies** (run 52543776715 of the proof, `ingest/companies/prove.py`: Microsoft, Walmart, Boeing;
five pages were saved whole, and the sentences of sections 1 to 3 that the proof looks for, `QUOTED` in that file, were found in them word for word):

- **Segments are not carried.** 0 of 33,058 figures of Microsoft, 0 of 25,528 of Walmart and 0 of 34,924 of Boeing name a segment. The
  service's page gives the reason: a fact must "Use a non-custom taxonomy (e.g. us-gaap, ifrs-full, dei, or srt)" and "Apply to the entire filing
  entity". So a figure a company files only under a name of its own, or only for a part of itself, is missing too. The owner's options
  and our recommendation: [[companies-first-comparison]], "Segments"; the report's own data file: section 9. The page of the data sets says of them: "a new field 'segments' has been
  added" (December 2024), and that they hold "the numeric data from the primary financial statements"; the data sets themselves were not opened.
- **A company's record carries an industry code**: the fields `sic` and `sicDescription`. Microsoft 7372, Walmart 5331, Boeing 3721.
- **Each figure carries its filing, form, period and filing date.** Its fields are `accn` (the filing's number), `form`, `start` and `end`
  (only `end` for an amount at a day), `filed`, `fy`, `fp`, `frame` and `val`.
- **The company's number, `cik`**, stands in both answers: as text with leading zeros in the record ("0000789019"), as a number in the figures (789019).
- **The names for leases, interest and share-based pay**, seen at these companies in annual or quarterly reports: `OperatingLeaseLiability` with its parts
  `…Current` and `…Noncurrent`; `OperatingLeaseCost`; `OperatingLeaseWeightedAverageDiscountRatePercent`; `ShareBasedCompensation`; interest expense
  under a different name at each: `InterestExpenseNonoperating` (Microsoft), `InterestExpenseDebt` (Walmart, on debt only), `InterestAndDebtExpense`
  (Boeing). Which company files which of our names: `proven` in `ingest/companies/us_gaap.json`.

**Not verified:**

- How many companies report each name: three were read.
- The accounting standard's own text on leases (what an operating lease liability and an operating lease cost are)
  was not read; the lease adjustment in intent §7 question 5 is a proposal, not a recorded fact.

## 2. The SEC — rules for automated reading

Read at `https://www.sec.gov/about/developer-resources`:

- "To ensure that everyone has equitable access to SEC EDGAR content, please use efficient scripting, downloading only
  what you need and please moderate requests to minimize server load."
- "Current guidelines limit each user to a total of no more than 10 requests per second, regardless of the number of
  machines used to submit requests."
- "To ensure that SEC.gov remains available to all users, we reserve the right to block IP addresses that submit
  excessive requests."
- "The SEC does not allow "unclassified" bots or automated tools to crawl the site."

Read at `https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data`:

- "Current max request rate: 10 requests/second."
- "Please declare your user agent in request headers:" — and the sample the page gives: "Sample Company Name
  AdminContact@<sample company domain>.com", with "Accept-Encoding: gzip, deflate".
- "SEC reserves the right to limit request rates to preserve fair access for all users."

Read at `https://www.sec.gov/about/webmaster-frequently-asked-questions`:

- "Please declare your **user agent** in request headers:" (the same sample). "Note that our current maximum access
  rate is 10 requests per second." "This is carefully monitored to preserve equitable access for all users."

Read at `https://www.sec.gov/privacy` (the part "Internet Security Policy"):

- "limit users to a total of no more than 10 requests per second" … "regardless of the number of machines used to
  submit requests". "We reserve the right to block IP addresses that submit excessive requests."
- After a block: "Once the rate of requests has dropped below the threshold for 10 minutes" (the sentence was returned
  in part).
- "this policy may change as the SEC manages SEC.gov".

**Still open, 2026-12-29: how access resumes after a block.** The page has moved: run 52543776715 did not get it at the address above, and the
other five pages link to `https://www.sec.gov/about/privacy-information`. That address now stands in the code and has not been read. None of the five
saved pages has the sentence, in these words or in others; for an "Access Denied" message the webmaster's page says to write to the SEC, with
"the text of the error message" and the "IP address". Our reader does not depend on the answer: when it is refused it asks nothing more in that run.

What follows for us — a decision of the specification, not a fact: the reader declares a name and a contact address in
every request, stays far below 10 requests a second, and asks only for what it needs. **Which contact line the site
declares is the owner's to decide** (intent §7, question 11); no address is written here or anywhere in the
repository.

## 3. The SEC — may its content be shown and reused

Read at `https://www.sec.gov/about/webmaster-frequently-asked-questions`:

- "All Government-created content on sec.gov and EDGAR public filing content are free to access and reuse. See Website Dissemination for our
  permissions policy." To "Is any of the content not free to reuse?" the page answers: "Very little. Examples include stock art photos used to
  illustrate various sec.gov pages." (both read whole in the page saved on 2026-12-29)

Read at `https://www.sec.gov/privacy` (the part "Website Dissemination"):

- "is considered public information and may be copied or further distributed by users of the web site without the
  SEC's permission". "Please consider appropriate citation to the SEC as the source."

**What is public information, 2026-12-29:** answered in other words by the webmaster's page above: the government's own content and "EDGAR public filing
content", which is what our figures are.

**Not verified:** the beginning of the older sentence — what exactly "is considered public information" — since the page has moved
(section 2). A company's own text inside a filing (its descriptions, its wording)
is the company's writing: the FAQ's sentence covers "EDGAR public filing content", but whether long passages may be
shown to others was not looked into. The specification quotes short passages only and shows the pages to the owner
alone.

## 4. filings.xbrl.org (way in (b), not built in stage 1)

**Not verified.** The site did not answer on 2026-12-28: four addresses were tried (`https://filings.xbrl.org/`,
`https://filings.xbrl.org/about`, `https://filings.xbrl.org/docs/api`, and `https://filings.xbrl.org/docs/about`), each
ended without data after 30 seconds. Nothing of its terms was read on its own page.

Secondary only, and old: a web search's summary of the page `https://filings.xbrl.org/docs/about` (a copy the search
engine dated as roughly five years old) gave the words "At present, there are no restrictions on the ways that the data
can be used", that the filings are "sourced from the relevant data collection authority", and that the site "cannot
provide a completely comprehensive listing of all ESEF reports". This is a search engine's copy, not the page: it is
recorded so that the next reader knows where to look, and **nothing is decided on it**.

Questions it leaves open, to be read on the site itself before way (b) is specified: who runs it; its terms of use
today; whether it has a service for scripts and under which limits; which countries and years it holds; whether United
Kingdom reports are there; what it says about the correctness of the filings it holds.

## 5. SARAS and its reporting portal (way in (c), not built in stage 1)

Read at `https://saras.gov.ge/en`:

- The site names itself "Service for Accounting, Reporting and Auditing Supervision". It carries a banner "Reporting
  Portal" that links to `https://reportal.ge/`. The page states no terms of use; its footer reads "© Service for
  Accounting, Reporting and Auditing Supervision 2026".

Read at `https://reportal.ge/en`:

- "The first public information source in Georgia comprising financial statements and management reports." The page
  states no terms of use; its footer reads "© Service for Accounting, Reporting and Auditing Supervision. 2021".

**Not verified:** neither page mentions digital forms, a file format, a service for scripts or a download of data. What
"the SARAS digital forms" are, in which form they can be had, and on what terms, was not found on these two pages. The
owner's words are "if I get access": the question is the owner's to ask SARAS, and nothing of way (c) is specified
before the answer. Until then a Georgian company comes in by an uploaded PDF, as the owner said.

## 6. Anthropic's published financial skills

Read at `https://github.com/anthropics/financial-services-plugins` (the page that answered names the repository
`anthropics/financial-services`):

- What it is, in its own words: "Reference agents, skills, and data connectors for the financial-services workflows we
  see most — investment banking, equity research, private equity, and wealth management."
- Licence, as the page shows it: "Apache-2.0 license", with the link "Apache License 2.0" to the file `LICENSE` of the
  repository.
- Skills the page lists that touch stage 1's work: in "financial-analysis" — comps-analysis, 3-statement-model,
  audit-xls, competitive-analysis (also dcf-model and lbo-model, for stage 2 at the earliest); in "equity-research" —
  initiating-coverage, earnings-analysis, sector-overview, thesis-tracker.
- The page also says that nothing in the repository is investment, legal, tax or accounting advice (the tool's
  summary of the README; the exact sentence was not returned).

**The licence file itself**, opened as plain text on **2026-12-29** at
`https://raw.githubusercontent.com/anthropics/financial-services/main/LICENSE` (the file, not a tool's summary). It is
the "Apache License Version 2.0, January 2004", with its copyright line left as the unfilled form "Copyright [yyyy]
[name of copyright owner]". The repository has no `NOTICE` file (the address `…/main/NOTICE` answered 404, and the
repository's list of files names none). Five parts carry a licence file of their own — four under
`plugins/partner-built/spglobal/`, one in `financial-analysis/skills/skill-creator/` — which were not opened; none of
them is a skill named for stage 1.

- What it allows (section 2): "a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright
  license to reproduce, prepare Derivative Works of, publicly display, publicly perform, sublicense, and distribute the
  Work and such Derivative Works in Source or Object form."
- What it asks of whoever passes a copy or a changed version on (section 4): "(a) You must give any other recipients of
  the Work or Derivative Works a copy of this License; and (b) You must cause any modified files to carry prominent
  notices stating that You changed the files; and (c) You must retain, in the Source form of any Derivative Works that
  You distribute, all copyright, patent, trademark, and attribution notices from the Source form of the Work". Point (d)
  asks for the text of a "NOTICE" file "If the Work includes" one; here it does not.
- What it does not give (section 6): "This License does not grant permission to use the trade names, trademarks, service
  marks, or product names of the Licensor, except as required for reasonable and customary use in describing the origin
  of the Work". Section 7: the work comes "on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND".
- The README's sentence in full (`…/main/README.md`, read the same day): "Nothing in this repository constitutes
  investment, legal, tax, or accounting advice."

What follows for us: our repository is public, so a method file of ours that is written from one of these skills is
passed on. Such a file says at its top from which skill it comes and that we changed it, and a copy of the licence
lies beside it.

**The single skills were read on 2026-12-31**, whole, 27 files at commit `18162e3e891fc005e5e44523e392e73a1a202da8`: the ten that
touch the investment memo, with their reference files. What is taken from each, for whom, and what not:
[[SPEC-0028-companies-stage-3-other-banks-pdf]], §4e. Three things found while reading them, so that nobody copies them: they give
many ranges as rules without a source (growth for ever, cost of capital, multiples, the share of the end value); their examples hold
invented figures beside names of real companies; and comps-analysis calls "Gross margin > EBITDA margin" "always true by
definition", which its own example breaks.

## 7. The US federal statutory tax rate for corporations

Read on **2026-12-29** at the U.S. Government Publishing Office, United States Code, 2024 Edition, title 26, section 11
(`https://www.govinfo.gov/content/pkg/USCODE-2024-title26/html/USCODE-2024-title26-subtitleA-chap1-subchapA-partII-sec11.htm`):

- "(a) Corporations in general A tax is hereby imposed for each taxable year on the taxable income of every
  corporation. (b) Amount of tax The amount of the tax imposed by subsection (a) shall be 21 percent of taxable
  income."
- Since when (the note "Effective Date of 2017 Amendment" on the same page, Pub. L. 115–97, section 12001(c)): the
  amendments "shall apply to taxable years beginning after December 31, 2017."

Read the same day at the Internal Revenue Service, Publication 542 (01/2024)
(`https://www.irs.gov/publications/p542`): "Corporations, including qualified personal service corporations, figure
their tax by multiplying taxable income by 21% (0.21)."

**Not verified:** a change of the law after these two editions. The 2025 edition was not there on 2026-12-29, and the
current text at `uscode.house.gov` answered 404 to our two tries. The rate is the federal one only: state taxes are
not in it.

## 8. Figures by industry: Aswath Damodaran, New York University, Stern School of Business

Read on **2026-12-29** as the pages themselves, not through a tool's summary; the source of every reference (a
figure shown for comparison only) in the five industry playbooks (`ingest/companies/playbooks/`).

- The pages: `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/margin.html` and `…/datafile/wcdata.html`. Each
  says "Data used is as of January 2026"; the first is titled "Margins by Sector (US)". A row is an industry group with its
  number of firms.
- May it be quoted: yes, with the source named. `…/New_Home_Page/guide.html`: "This is an open site with very few rules."
  He asks "that you do not try to commercially exploit the data on this site by turning around and selling it" and "that
  you acknowledge the parentage when you used the data from this site". His post of January 2026
  (`https://aswathdamodaran.blogspot.com/2026/01/data-update-1-for-2026-push-and-pull-of.html`): "If you use my data, and
  acknowledge me as a source, I thank you, but you do not need to explicitly ask me for permission. The data is in the
  public domain to be used".
- What a figure is: the whole group added up, not a typical company. The same post: "to compute aggregated values of
  variable, and use these aggregated values to compute the representative statistics". A few very large companies
  therefore weigh most.
- What it is not: a level. The two pages name no good, normal or weak one, so the playbooks use the figures as a reference
  only. A level read out of them would be the owner's judgement, with his date.
- In the playbooks each figure stands with its column's heading, its group's name and number of firms, as printed.
- Which companies are in a group: the page links a list, `https://pages.stern.nyu.edu/~adamodar/pc/datasets/indname.xlsx`
  (downloaded the same day, not kept in the repository), with a "SIC Code" and an "Industry Group" for each of 5,994 US
  companies. By it a row of industry codes in `ingest/companies/industries.json` names the groups that hold at least half of
  its US companies: 7372 "Software (System & Application)" (116 of 173), 5331 and the codes beside it "Retail (General)" (11 of
  13), 3711 and beside it "Auto & Truck" (22 of 30), 3720 to 3729 "Aerospace/Defense" (27 of 33). Fewer than half, and the row names none: 3559
  (special machinery) has 10 of 21 in "Semiconductor Equip". A few rows rest on very few companies (3715 on one).
- Left out on purpose: capital expenditure against depreciation (`…/datafile/capex.html` gives a negative amount for one
  group of retailers, so it is not the figure we calculate) and "Lease Expense/Sales" (which leases it holds is not said).

**Not verified:** that the codes of his list are always those of the SEC's records (Applied Materials stands there under 3559);
that his R&D, inventory and share-based pay hold exactly what our lines hold; his raw data come from
commercial data services.

## 9. Inputs for a cost of capital: Damodaran's pages on the equity risk premium, betas and default spreads

Read on **2026-12-30** for [[SPEC-0027-companies-stage-2-valuation]]: each page fetched once by a plain request with a
generic client name, saved, its tags stripped by a script and the text read directly, not through a tool's summary.
The terms are those of §8 (the same site: "an open site", the source named, not sold). Nothing is built on these
figures before the owner's answers to questions 5 to 7 of that specification; no figure below is stored anywhere yet.

- **Equity risk premium.** `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/home.htm`: "Implied ERP on December 1,
  2026 = 4.62% (Trailing 12 month, with adjusted payout); 3.97% (Trailing 12 month cash yield); 6.08% (Average CF yield
  last 10 years); 3.58% (Net cash yield); 3.55% (Normalized Earnings & Payout) (with the US treasury rate of 4.96% used
  as the riskfree rate in US dollars; increase each of the premiums by the default spread (0.22%)for the US, if you are
  netting that out of the treasury to get to an adjusted dollar riskfree rate of 4.74%)". The page links a file of the
  premium by month, `…/pc/implprem/ERPbymonth.xlsx` (not opened). The yearly table,
  `…/New_Home_Page/datafile/histimpl.html` ("Date : January 2026"), ends with the row for 2025: T.Bond rate 4.18%,
  "Implied ERP (FCFE)" 4.23%.
- **Betas by industry.** `…/New_Home_Page/datafile/Betas.html`, "Betas by Sector (US)", "Data used is as of January
  2026", "Data Used : Multiple data services". Columns: "Industry Name", "Number of firms", "Beta", "D/E Ratio",
  "Effective Tax rate", "Unlevered beta", "Cash/Firm value", "Unlevered beta corrected for cash", "HiLo Risk",
  "Standard deviation of equity", "Standard deviation in operating income (last 10 years)". Two rows as printed:
  "Aerospace/Defense 79 0.95 15.56% 11.58% 0.85 2.61% 0.87"; "Software (System & Application) 309 1.28 5.58% 5.51% 1.23
  1.83% 1.25". The number of firms differs from the list of §8 (5,994 US companies; there Software has 173 under one
  code): the rows are groups, not industry codes.
- **Default spreads by interest cover.** `…/New_Home_Page/datafile/ratings.html`, "Ratings, Interest Coverage Ratios
  and Default Spread", "Data used is as of January 2026": "This is a table that relates the interest coverage ratio of
  a firm to a "synthetic" rating and a default spread that goes with that rating … Adding that number to a riskfree
  rate should yield the pre-tax cost of borrowing for a firm." The part "For large non-financial service firms", cover
  above → rating, spread: 8.50 → Aaa/AAA 0.40%; 6.5 → Aa2/AA 0.55%; 5.5 → A1/A+ 0.70%; 4.25 → A2/A 0.78%; 3 → A3/A-
  0.89%; 2.5 → Baa2/BBB 1.11%; 2.25 → Ba1/BB+ 1.38%; 2 → Ba2/BB 1.84%; 1.75 → B1/B+ 2.75%; 1.5 → B2/B 3.21%; 1.25 →
  B3/B- 5.09%; 0.8 → Caa/CCC 8.85%; 0.65 → Ca2/CC 12.61%; 0.2 → C2/C 16.00%; below 0.2 → D2/D 19.00%. A second part
  is "For financial service firms". The page's own bounds, read again from the saved copy on 2026-12-30: the columns
  are headed "If interest coverage ratio is > … ≤ to", and the rows are printed as "-100000 0.199999 D2/D", "0.2 0.649999
  C2/C", "0.65 0.799999 Ca2/CC" … "6.5 8.499999 Aa2/AA", "8.5 100000 Aaa/AAA": each row ends just under the next bound,
  so the heading and the numbers disagree about a cover exactly at a bound. Our rule follows the numbers: the bound
  itself belongs to the row that starts there.

**Not verified:** how "large" is drawn (the page does not say; a table for smaller firms is not on it); which of the
five premiums he himself uses in a valuation; how the unlevered beta was corrected for cash; that our industry groups
of §8 match the rows of the beta table for each of the ten companies; the monthly file. His raw data come from
commercial data services.

### One group of the beta table for each of the ten companies: confirmed by the owner on 2026-12-30

"I confirm the ten as you propose, with Amazon as Software (System & Application), because the cloud earns much of its profit.
Beside Amazon's beta the page says in one sentence that it is two businesses, and gives the beta of Retail (General) for
comparison." — **owner**, 2026-12-30. The proposal had Amazon under Retail (General), the group of Damodaran's own list of
companies (`https://pages.stern.nyu.edu/~adamodar/pc/datasets/indname.xlsx`, read 2026-12-30 for PLAN-0018 T0); for the other
nine the confirmed group is the group of that list. The figures are the rows of
`https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/Betas.html` ("Data used is as of January 2026"), read again on
2026-12-30, as printed. The valuation takes the column **"Unlevered beta corrected for cash"** (SPEC-0027 §4c); the column
"Unlevered beta" stands beside it here because the two differ. The file in force is `ingest/valuation_inputs/settings.json`
(version 2); a group that is not confirmed there gives no beta.

| Company | Group, as printed | Unlevered beta corrected for cash | Unlevered beta | Number of firms |
|---|---|---|---|---|
| MSFT | Software (System & Application) | 1.25 | 1.23 | 309 |
| WMT | Retail (General) | 0.78 | 0.76 | 23 |
| BA | Aerospace/Defense | 0.87 | 0.85 | 79 |
| AAPL | Computers/Peripherals | 1.32 | 1.31 | 36 |
| GOOGL | Software (Entertainment) | 1.02 | 1.01 | 77 |
| AMZN | Software (System & Application) | 1.25 | 1.23 | 309 |
| META | Software (Entertainment) | 1.02 | 1.01 | 77 |
| NVDA | Semiconductor | 1.50 | 1.49 | 66 |
| TSLA | Auto & Truck | 1.31 | 1.27 | 33 |
| PG | Household Products | 0.74 | 0.72 | 110 |

Amazon's second group, shown beside its beta for comparison and never used in a calculation: Retail (General), 0.78 corrected
for cash (0.76 uncorrected), 23 firms. **Not verified:** the points of the paragraph above this heading; no beta was compared
with a second source.

## 10. A report's own data file (XBRL), and how it writes segments

Read on **2026-12-30**. The question: the SEC's collected figures carry no segments (section 1); does the file of the single report? **By
the guide below it should, when the company prints segments; the guide is a draft and binds nobody.**
**It does, for Microsoft, Walmart and Boeing** (run 52682456863, 2026-12-30): [[companies-first-comparison]], "The proof of 2026-12-30".

**Where the file is.** `https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data` (through the page-reading tool):

- The folder: "All the documents submitted for a given filing will be in this directory:", with "an intermediate accession-number
  directory without dashes". So: `www.sec.gov/Archives/edgar/data/<company's number>/<report's number without dashes>/`.
- Its list: "Directory browsing is allowed for CIK and accession-number directories." Each holds "index.json (a JSON structured
  vision of the same content)". The fields inside `index.json` are from memory (`directory`, `item`, `name`, `size`).
- The rules are those of section 2, word for word the same page: "Current max request rate: 10 requests/second."; "Please declare your
  user agent in request headers:"; "Download only what you need and please moderate requests to minimize server load."

**What it is called.** The SEC's "EDGAR XBRL Guide", November 2026
(`https://www.sec.gov/files/edgar/filer-information/specifications/xbrl-guide.pdf`, read as text, not through a summary):

- The company sends no separate data file: the figures are marked inside the report, and "EDGAR will not accept an Inline XBRL document that
  includes a separate xBRL-XML document in the submission process". The marked documents are read together, "producing a single target
  instance document". This is the file the SEC takes out itself.
- A name of a file sent in has the form `[a-z0-9][a-z0-9\._-]*\.(htm,xml,xsd)` and is "32 characters or fewer".
- **Seen, not written on a page we read:** the file taken out is named after the report, `x.htm` → `x_htm.xml`. Two folders were opened:
  `…/data/1829118/000141057825000850/` (`tuya-20241231x20f.htm` of 4,385,908 bytes, `tuya-20241231x20f_htm.xml` of 3,030,284) and
  `…/data/203596/000095017025067145/` (`wsbc-20250331.htm` of 8,925,953, `wsbc-20250331_htm.xml` of 12,994,996).
- The report's name stands in the company's record that we already ask for (field `primaryDocument`; `msft-20260630.htm`, `wmt-20260131.htm`,
  `ba-20251231.htm` in the answers of 2026-12-29). If the rule holds, one more request a company is enough, without the list.
- The other files of a folder: `Financial_Report.xlsx` (the tables as sheets, 188,529 and 200,958 bytes) and `FilingSummary.xml`. No page we read describes
  them, and a sheet holds labels, not axes. Not used.

**How segments are written.** The accounting board's guide "Segment Reporting (After Adoption of Accounting Standards Update 2023-07)", version 1.0
of January 27, 2025 (`https://xbrl.fasb.org/impguidance/SG1_TIG/segmentreporting.pdf`, read as text). It is a **draft for comment** and says of itself that it "is
not authoritative"; whether a final version exists was not found (the board's page `https://www.fasb.org/segmentreporting_1` refused, 403, and was not asked again).

- The segments axis is `StatementBusinessSegmentsAxis`. The members for a company's own segments are its own: "Extension member elements are entity specific".
- "When there are no reconciling items between the segment amounts and consolidated totals, only the "Segments [Axis]" is intended to be used."
- Otherwise two axes: the segment, and beside it `OperatingSegmentsMember` on `ConsolidationItemsAxis`.
- Eliminations: `IntersegmentEliminationMember` on `ConsolidationItemsAxis`; "Generally, the value to be entered for the line-item element used with this member is a
  negative value."
- Corporate: `CorporateNonSegmentMember` on `ConsolidationItemsAxis`, "when corporate is not considered a segment. Values could be entered as positive or
  negative values in XBRL." When corporate is a segment, it is a member of the segments axis.
- Any other item: "extension member elements on the "Consolidation Items [Axis]" are intended to be used".
- `OperatingSegmentsMember` alone "communicates the total segment amount": a subtotal, not one more part.
- The check we use: "the "sum" of the values tagged with members on the "Consolidation Items [Axis]" should equal the consolidated total for that line-item element".
- But: "Different line-item elements may be used for tagging the segment and consolidated amounts reported, and the reconciling items". So a profit by
  segment can stand under another name than the company's operating income, and then our sum differs, which the reader says.
- Products and countries have axes of their own (`ProductOrServiceAxis`, `StatementGeographicalAxis`, both seen with the prefix `srt` in filings a search showed).
- A total has no axis at all: "The default member of a dimension MUST NOT appear in a <context>."
  (`https://www.xbrl.org/specification/dimensions/rec-2012-01-25/dimensions-rec-2006-09-18+corrected-errata-2012-01-25-clean.html`, through the page-reading tool)

**The other way, in bulk:** the SEC's "Financial Statement and Notes" data sets
(`https://www.sec.gov/data-research/sec-markets-data/financial-statement-notes-data-sets`) hold "the text and detailed numeric information from all financial statements and
their notes". "These data sets will be updated monthly." One month is large: 317.4 MB for November 2026, 53.48 MB for September. For a few
companies the single file is the smaller load and comes the same day.

**Seen in the run of 2026-12-30:** the three files stood under the expected names (10.9, 1.9 and 3.8 MB). Microsoft uses the segments axis alone, Walmart
and Boeing both axes. For the part outside the segments both use a member of their own, not one of the list. Boeing puts the sales between
segments on `IntersegmentEliminationMember` beside the segment, as a positive number: they are no elimination to add.

**Not verified:** quarterly files, older reports, and any other company.

## 11. Stand-ins for a missing input of the valuation: sales to capital and growth by industry, and the rows of the whole market

Read on **2027-01-01** for the proposal [[PROPOSAL-valuation-suggestions]] (the owner's order of that day: every input of the
valuation has a suggestion; a company's own figures first, then its industry's average "from the source we already use", then
the market's). Each page was fetched once by a plain request with a generic client name, saved, its tags stripped by a script
and the rows read directly, not through a tool's summary. The terms are those of §8 (the same site). The figures in force
are in `ingest/valuation_inputs/settings.json` (version 3); nothing of this is live before the owner's yes.

- **Sales to capital by industry.** `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/capex.html`, "Capital
  Expenditures by Sector (US)", "Data Used : Multiple data services", "Data used is as of January 2026". Columns: "Industry
  Name", "Number of Firms", "Capital Expenditures (US $ millions)", "Depreciation & Amort ((US $ millions)", "Cap
  Ex/Deprecn", "Acquisitions (US $ millions)", "Net R&D (US $ millions)", "Net Cap Ex/Sales", "Net Cap Ex/ EBIT (1-t)",
  **"Sales/ Invested Capital (LTM)"**. 96 rows carry a number in the last column, from 0.07 (Financial Svcs. (Non-bank &
  Insurance)) to 11.75 (Healthcare Support Services). §8 left this page out for its capital expenditure against
  depreciation; only its last column is taken here.
- **What his invested capital is.** `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/variable.htm`: "Invested
  Capital: Book value of equity + Book value of debt - Cash". For a sector: "We use the cumulated values for both
  variables" (said there of the return on capital, which divides by the same invested capital). **How it differs from
  ours** (SPEC-0027 §4b: revenue on the average of the opening and the closing net operating assets, less the long-term
  investments that the bridge adds): (1) his capital keeps long-term investments, ours takes them out, so for a group
  that holds many his figure is lower than ours would be; (2) his is the whole group added up, so a few very large
  companies weigh most; (3) "LTM" is the last twelve months of sales; whether the capital is that of one day or an average
  the page does not say; (4) his starts from the financing side and ours from the assets: the two agree where a balance
  sheet holds nothing else, and differ by what is neither (pension deficits, deferred taxes, non-controlling interests).
  Near enough for a stand-in that is marked as weak; not the same figure.
- **Growth of revenue by industry.** `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/histgr.html`,
  "Historical (Compounded Annual) Growth Rates by Sector", "Data used is as of January 2026". Columns: "Industry Name",
  "Number of Firms", "CAGR in Net Income- Last 5 years", **"CAGR in Revenues- Last 5 years"**, "Expected Growth in
  Revenues - Next 2 years", "Expected Growth in Revenues - Next 5 years", "Expected Growth in EPS - Next 5 years". The
  column taken is the one of history, as the rules' own growth is; the expected ones are analysts' estimates.
- **The rows, as printed** (sales to invested capital; growth of revenue over five years), and the rows of the market in
  the four tables. "Total Market (without financials)", 4822 firms, is the row taken: the valuation leaves banks out, and
  the row with them reads 0.82 for sales to capital because a bank's capital is its raw material.

| Group, as printed | Number of firms | Sales/ Invested Capital (LTM) | CAGR in Revenues- Last 5 years |
|---|---|---|---|
| Aerospace/Defense | 79 | 2.74 | 11.10% |
| Auto & Truck | 33 | 1.08 | 8.64% |
| Computers/Peripherals | 36 | 3.62 | 6.71% |
| Household Products | 110 | 2.21 | 8.09% |
| Retail (General) | 23 | 3.51 | 9.92% |
| Semiconductor | 66 | 1.21 | 11.18% |
| Software (Entertainment) | 77 | 1.34 | 16.72% |
| Software (System & Application) | 309 | 1.54 | 19.56% |
| Total Market | 5994 | 0.82 | 12.77% |
| Total Market (without financials) | 4822 | 1.43 | 13.75% |

  "Total Market (without financials)" in the two tables of §8 and §9, read again the same day: "Pre-tax Unadjusted Operating
  Margin" 13.14% (`…/datafile/margin.html`; "Total Market" 12.82%); "Unlevered beta corrected for cash" 0.90
  (`…/datafile/Betas.html`; "Total Market" 0.76).

**Two rules that decide when a row of these tables is asked at all** (the owner, 2027-01-01; SPEC-0027 §4b and §4n;
`ingest/valuation_inputs/rules.py`):

- *The limit of 10.* A company's own sales to capital above 10 takes 10, the limit itself, in all three cases; the
  industry's row is not asked, so that 10.1 does not fall below 9.9. The row stands in only where the own figures give
  fewer than three yearly values or a Base not above zero.
- *Equity-method investments.* Where their amount is not reported for every balance sheet in use (back from year 0 while
  net operating assets and long-term investments are stored, at most six), it is taken out of invested capital in no
  year and the whole line of long-term investments is added in the bridge, once. All years are then measured alike, and
  no year of sales to capital is lost that would have sent the company to the industry's row.

**Not verified:** how the five-year growth of a group is made (of the added-up revenue, or an average of the companies' own
rates: `variable.htm` defines a historical growth rate for earnings per share only); whether the capital under "Sales/
Invested Capital" is of one day or an average; that the groups' rows hold the same companies as in §9; the figures were not
compared with a second source. The betas table also prints a "Standard deviation in operating income (last 10 years)" for
each group; `variable.htm` does not define it, so it is not used as a spread.

## 13. What similar US companies did in the next five years: the tables behind the line "two in three" (2027-01-01)

This is the one place of the two tables that [[SPEC-0027-companies-stage-2-valuation]] §4e uses (REQ-2736,
REQ-2737). The group rule, the words on the page and which companies get no line are the specification's; the
points, the counts and the limits of the evidence are here.

**What it is, and its source.** Our own count, not an outside publication: two sessions on 1 January 2027, each
with its own program, on the yearly figures the SEC's service gives for US companies (§1 to §3 of this file),
standing years 2011 to 2020, each company weighing once within a row and once in a total, without banks, insurers, real estate trusts and companies
with revenue under 50 million dollars. The first session made the tables; the second rebuilt every row and found
every count equal, and its corrections are written in below. The programs and the samples lay in the sessions' working
folders and are **not in the repository**; a builder who needs them again must run the count again.

**How a point is read.** A row's lower and upper point are added to the company's own middle of five years (for
growth after it is held within −5% and +25%), and the sum is rounded to a whole percent, a half away from zero.
Margin: points of operating margin, for the level around year 5 (the average of years 4 to 6). Growth: points a
year, for the compounded average growth of the next five years. The points are those of both samples together
(1,031 + 901 companies for the margin, 1,043 + 913 for growth).

**Margin** (how steady = highest less lowest of five yearly margins, in points; how high = their middle, in %)

| How steady | How high | Lower / upper point | Companies |
|---|---|---|---|
| at most 4 | below 0 | no line | 37 |
| at most 4 | 0 to under 5 | −4 / +4 | 197 |
| at most 4 | 5 to under 10 | −6 / +4 | 265 |
| at most 4 | 10 to under 20 | −9 / +4 | 273 |
| at most 4 | 20 and above | −10 / +3 | 99 |
| over 4 to 9 | below 0 | −6 / +9 | 81 |
| over 4 to 9 | 0 to under 5 | −6 / +5 | 228 |
| over 4 to 9 | 5 to under 10 | −9 / +5 | 322 |
| over 4 to 9 | 10 to under 20 | −13 / +4 | 397 |
| over 4 to 9 | 20 and above | −16 / +4 | 187 |
| over 9 to 21 | below 0 | −9 / +16 | 210 |
| over 9 to 21 | 0 to under 5 | −7 / +7 | 254 |
| over 9 to 21 | 5 to under 10 | −11 / +6 | 296 |
| over 9 to 21 | 10 to under 20 | −14 / +6 | 307 |
| over 9 to 21 | 20 and above | −28 / +3 | 189 |
| over 21 | below 0 | −10 / +29 | 318 |
| over 21 | 0 to under 5 | −11 / +12 | 160 |
| over 21 | 5 to under 10 | −13 / +9 | 183 |
| over 21 | 10 to under 20 | −21 / +8 | 198 |
| over 21 | 20 and above | −47 / +5 | 145 |

The three rows "below 0" with points are counted **without** the 101 companies whose middle margin was below
−50%; a company below −50% gets no margin line (before that cut the rows held 85, 214 and 370 companies and the
points −6 / +10, −9 / +16 and −8 / +40). The row "at most 4, below 0" has too few companies, and of its 37 only 46%
were inside the points it would have borrowed: no line.

**Growth** (how fast = the middle of five yearly growth rates, held within −5% and +25%, in %; how steady = highest
less lowest of those rates, each first held within −50% and +100%, in points)

| How fast | How steady | Lower / upper point | Companies |
|---|---|---|---|
| below 0 | at most 15 | −3 / +9 | 193 |
| below 0 | over 15 to 28 | −1 / +13 | 270 |
| below 0 | over 28 to 55 | −2 / +17 | 306 |
| below 0 | over 55 | −2 / +20 | 242 |
| 0 to under 5 | at most 15 | −4 / +7 | 412 |
| 0 to under 5 | over 15 to 28 | −5 / +7 | 384 |
| 0 to under 5 | over 28 to 55 | −7 / +8 | 330 |
| 0 to under 5 | over 55 | −9 / +14 | 214 |
| 5 to under 10 | at most 15 | −8 / +3 | 327 |
| 5 to under 10 | over 15 to 28 | −8 / +4 | 372 |
| 5 to under 10 | over 28 to 55 | −10 / +5 | 328 |
| 5 to under 10 | over 55 | −12 / +7 | 181 |
| 10 and above | at most 15 | −13 / +2 | 226 |
| 10 and above | over 15 to 28 | −17 / +1 | 365 |
| 10 and above | over 28 to 55 | −22 / 0 | 486 |
| 10 and above | over 55 | −30 / 0 | 493 |

In both tables the rows' counts, as the first session's table gives them, add up to more than the companies (4,406
against 1,932 for the margin before the cut at −50%, 5,129 against 1,956 for growth). Rows add up to more than the
companies because one company's years may fall into different groups: it is counted in each such row, once in that
row. In the totals each company weighs once. Confirmed from the data: 1,244 of the 1,932 companies stand in
several rows for the margin, and 1,345 of the 1,956 for growth. The second session found each row's count equal to
the first's.

**What was counted inside, below and above.**

- With the number compared rounded to a whole percent first, as the limit is: margin 69.3% inside, 15.5% below,
  15.2% above; growth 68.8 / 15.9 / 15.3; both ranges at once 51%. Row by row 67 to 74% inside and 10 to 17% on a
  side. Without that rounding: 67.1 / 16.2 / 16.7 and 66.1 / 17.4 / 16.5, both at once 47.7% (55.7% above 5 billion).
- The points of the first sample held 65.8% (margin) and 65.9% (growth) of the second sample; points made on nine
  tenths of the companies held 66.6 to 66.9% and 66.2 to 66.3% of the other tenth.
- Growth held at the limit of 25% (415 companies): 59% inside, 26% below, 15% above, counted without the rounding
  of the compared number. So "at most about one in six
  did worse" is untrue there, and the page says "about one in four".
- Above 5 billion dollars: margin 72% inside, 9% below, 19% above; growth 74 / 16 / 10. With margins of 20% and
  above (105 companies): 24% above the upper limit, 22% with the rounding; redrawn, 18 to 31%. So among large
  companies with high margins about one in four did better, not one in six.
- One company's own middle is the engine's figure, without a gain on a disposal: Boeing −5.3%, against −4.6% as
  filed, which is how the samples were counted. The row and the limits are the same.

**Limits of the evidence.**

- One decade, and only companies that still reported five years later (about two in five had stopped by year 5).
- The three corrections of the second session (rounding before comparing; the cut at −50%, chosen after looking;
  the words "of all sizes") come from the same companies as the tables. All US filers of the samples are used: no
  untouched sample is left to confirm them.
- A point is less exact than it looks: with another draw of companies, 95 of 100 draws put a growth point within a
  span of 1 to 6 points and a margin point within 1 to 15 (those spans were not rebuilt by the second session).
- The samples' margins are as filed, and the site's leave out gains on disposals.
- The groups do not ask for size or industry. In the study of the range industry added nothing and size little.

## What this file does not hold

The definitions of our measures (intent §7; the specification), the decision where figures are stored
([[ADR-0119-company-figures-one-store-for-three-ways-in]]), and the terms of the price sources the site already uses
([[yahoo-company-data]], [[fmp]]).
