---
id: SPEC-0026
type: spec
title: Companies, stage 1 — a company's page with Business, Quality and debt and Peers, and the Compare page, for US non-financial companies from SEC filings, with audit checks, industry playbooks and a summary with no view on the price
status: approved
created: 2026-12-28
updated: 2026-12-29
intent: "[[intent]]"
adrs:
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
related:
  - "[[companies-sources]]"
  - "[[PLAN-0017-companies-stage-1]]"
  - "[[SPEC-0016-design-batch-warm-desk]]"
  - "[[SPEC-0011-company-page]]"
  - "[[SPEC-0025-research]]"
  - "[[ADR-0101-data-and-access-model]]"
---

# SPEC-0026: Companies, stage 1

**Documents only.** The owner, 2026-12-28: "write the intent, then the spec and the plan for stage 1. Do not build
before my approvals." Nothing of this is built before `/approve intent`, `/approve adr 0119`, `/approve spec 0026` and
`/approve plan 0017`. This specification is written while the intent is a draft, on the owner's order; it cannot be
approved before the intent is.

## 1. Problem and goal

The owner values companies for a living and wants one page per company that shows only the main topics, with figures
he can trust because code calculated each of them from the filings, each shows where it came from, and the statements
were checked the way an auditor checks them. Stage 1 is the part that needs no valuation: what the business is
(block 2), how good its profit and how heavy its debt are (block 3), who its peers are (block 5), and a Compare page
for up to four companies. It serves G15 (code calculates every number), G16 (audit checks, source and date), G17
(the rules of Compare), G18 (measures stated by the company), G9 (owner only) and G6 (opening a page calls no outside
service).

**The owner's words (2026-12-28) are quoted in full in [[intent]] §1, "Companies"** — they are the source of every
requirement below and are not repeated here. The sentence that defines this stage: "Stage 1: the Compare page, and
blocks 2, 3 and 5, for US non-financial companies, from SEC filings, with audit checks (the balance sheet balances, the
cash flow ties, subtotals add up). A short summary on top, with no view on the price."

**Open, the owner's own point:** "The agents' written methods get their final form after I have read the first Research
report." Stage 1 is therefore specified in **two halves**. The first half is everything code does, with no AI model:
REQ-2601 to REQ-2617 and REQ-2620 to REQ-2624. The second half is what an agent writes or takes out of a filing's
text: REQ-2618 and REQ-2619, and the parts of REQ-2609, REQ-2613 and REQ-2617 that say "second half". The second half
is not built until the owner has read the first Research report, has given the methods their final form, and a
decision record says where those sessions run ([[ADR-0119-company-figures-one-store-for-three-ways-in]] §5).

**The thirty-one questions are answered** (the owner, 2026-12-29): every recommendation is accepted, with changes to
Q2, Q11 and Q27, an addition on enterprise value (Q31), and the first companies named (Q30). Questions and answers are
in [[intent]] §7, "Companies — open questions" — one list, not repeated here. A requirement that rests on one names it
("Q2"). Where a requirement below still says "hypothesis" beside such a question number, the owner's answer has
settled it.

**Added by Claude, not in the owner's words** (**hypothesis**; change any of them): the two halves; the owner alone
sees the pages (Q10); the addresses under `/companies` (Q28); at most 2 requests a second to the SEC and at most 10
companies added a day; the tolerance of the audit checks (REQ-2604); "Compare with peers" fills in the company and its
first three peers; a quiet line where blocks 1 and 4 will stand; what "More detail" is in stage 1 (Q29); the fixed
list of reasons for an empty cell (REQ-2615); the list page `/companies` (REQ-2625); which measures stand in Peers
and in each angle of Compare (§4a, Q31); the first half's sentence made by code (REQ-2609); "not checked" (REQ-2604).

## 2. Users and scenarios

The owner only.

1. He adds a software company by its ticker. Some minutes later its page shows five years of revenue, growth and margin
   by segment, cash flow against profit, net debt and cover with and without leases, "Where the cash went", and three
   to five software measures — the Rule of 40 also after stock-based compensation — each with its source and date.
2. He presses "Compare with peers" and sees the company beside three peers, one angle at a time; he sends himself the
   address and opens the same comparison a week later.
3. He compares a retailer that rents its shops with one that owns them, on debt adjusted for leases.
4. A bad day: the latest annual report does not balance in our reading. The page shows the figures with the failed
   check named and the difference, and does not hide or repair anything.
5. Another bad day: the SEC does not answer, or blocks the reader. The pages keep showing what is stored, marked with
   its date; nothing else on the site is affected.
6. He compares a company whose year ends in September with one whose year ends in December and sees the warning.
7. He adds a bank. Its page says that banks come with their own method, and Compare refuses to set it beside an
   ordinary company on measures that do not fit.

## 3. Scope

- **In:** adding a US company; reading its annual and quarterly filings' structured data from the SEC; the audit
  checks; the registry of lines and of measures; the company's page with the summary and blocks 2, 3 and 5; "Where the
  cash went"; the lease-adjusted figures; five industry playbooks and the industry measures; the peer set; the Compare
  page with its angles and rules; tables that fit all three ways in; (second half) the financial analyst, the peer
  analyst and the skeptic.
- **Out — stage 2:** block 4 (Valuation, as an interactive page with sliders, scenarios and sensitivity), then block 1
  (Conclusion); the valuation analyst and the chair; "our value against the price" in Compare. *What stage 1 leaves
  ready:* the stored figures and measures are the valuation's inputs; each measure says which kinds of company it
  fits; the page keeps the places of blocks 1 and 4.
- **Out — banks,** after stage 2, "with their own method: residual income on tangible book, no WACC, no EBITDA". *What
  stage 1 leaves ready:* a company is marked financial or not when it is added, and every measure names the kinds of
  company it fits, so a bank is never given a measure that does not fit.
- **Out — ways in (b) and (c)** (filings.xbrl.org, the SARAS digital forms, an uploaded PDF, the confirmation of a
  PDF's figures and the automatic deletion). *What stage 1 leaves ready:* the tables carry the page number, the short
  quote, the file's fingerprint, the source link, "confirmed by the owner" and the deletion record
  ([[ADR-0119-company-figures-one-store-for-three-ways-in]]); a test proves it with made-up documents.
- **Out:** a menu entry (decided when stage 1 is shown); viewer access; any change to `/company/<symbol>`
  ([[SPEC-0011-company-page]]); a new price source; companies under other accounting rules; export; alerts; a schedule
  that adds companies by itself; any view on the price; the owner's own valuation files.

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2601 | The Companies pages are for the owner alone: a viewer sees no link to them, every Companies address answers "not found" to a viewer, and the database returns a viewer and a request that is not signed in no row of the `companies` schema. Nothing of Companies is in the menu. (Q10, Q24 — hypothesis) | G9 | must |
| REQ-2602 | The owner adds a company by its ticker. A job, not the page, then reads the company's record and its filings' structured data from the SEC; a second run of the same job adds no duplicate. Opening any Companies page reads only the database and starts nothing. The reader declares the contact line of a setting kept outside the repository and does not start when it is empty; it makes at most 2 requests a second and asks only for the companies on the site. When the SEC does not answer or refuses, the stored figures stay and the page shows their date and "could not be refreshed"; no other job stops. At most 10 companies are added a day. (Q11, Q30; the limits — hypothesis; the SEC's rules — [[companies-sources]] §2) | G3, G6 | must |
| REQ-2603 | Every stored figure carries its document, the document's link at the SEC, the date it was filed, the period it covers and its place in the document, and every figure on a page shows its source and date. A figure a later filing changed is shown as last reported and marked "restated"; the first-reported value is kept and shown under "More detail". An amended filing replaces only the figures it carries and is named with its date. Nothing is deleted. (Q9, Q13) | G16 | must |
| REQ-2604 | Three audit checks run on every annual and quarterly set of statements: the balance sheet balances (assets equal liabilities plus equity); the cash flow ties — the three cash flows and the exchange-rate effect equal the change in cash, and the opening and closing cash of the cash flow statement equal the cash on the two balance sheets (restricted cash counted the way the company's own cash flow statement counts it); each subtotal equals the sum of its stored parts. A check passes when the difference is no more than the rounding of the filing (one unit of the amounts as reported). A failed check is shown on the page with its name and the difference; no figure is corrected or hidden; a measure that rests on a failed period is marked "audit check failed". A check that cannot run because a line or a part is missing or not mapped is shown as "not checked, because …" with the missing line named; it never counts as passed. (the tolerance, the treatment of restricted cash and "not checked" — hypothesis) | G16 | must |
| REQ-2605 | A company's page shows, top to bottom: the short summary; Business; Quality and debt; Peers. It shows only the main topics; everything else is behind "More detail", which in stage 1 unfolds what is already stored (the full statements, each figure's source, restated values, the definitions, failed checks) and starts no work. Where the Conclusion and the Valuation will stand, one quiet line says "Conclusion and valuation come in stage 2". (Q29; the quiet line — hypothesis) | G15 | must |
| REQ-2606 | **Business:** revenue, its growth and the margin over the last five fiscal years, by segment, as a small table and one chart; the last twelve months as a sixth column when it differs from the last year. Where a company's segments cannot be read by code, the company's total is shown with the words "segments not available in structured data". (Q6, Q8, Q14) | G15 | must |
| REQ-2607 | **Quality and debt:** cash flow against profit; return on operating assets; net debt and cover; the one-off items, each named; and the margins and the debt shown also adjusted for leases, beside the unadjusted figures and marked "adjusted for leases". Each of these is a measure of the registry with one definition: the one of Q2 to Q5 and Q7 as the owner answered them on 2026-12-29 — the formulas are written out there and in §4a. Return on operating assets has two figures that are never mixed: **plain** — operating lease liabilities are deducted from net operating assets, because operating profit already bears the full operating lease cost; **adjusted for leases** — operating lease liabilities stay in net operating assets and the interest part of the lease cost is added back to operating profit. Wherever one of them stands, the page names which one it is. When the year's effective tax rate is negative, above 35% or distorted by a one-off, the US statutory rate is used and the cell's note says so. Second half: the financial analyst may name a further one-off item only with the exact quote and the link, marked "stated by the company". (Q2 to Q5, Q7) | G15 | must |
| REQ-2608 | One small picture, "Where the cash went", over five years: operating cash flow, investment, debt (raised and repaid), dividends and buybacks — with the same figures as a table for a reader who cannot read the picture. | G15 | must |
| REQ-2609 | Three to five industry measures of the company's playbook stand in Quality and debt, each with one sentence on what it means for this company, and each marked as one of two kinds: "calculated from the filings" or "stated by the company". First half: only the calculated kind, and the sentence is put together by code from this company's own figures — the value, how it moved over the five years and, only where the playbook has a sourced level, where it stands against that level; with no sourced level the sentence names no level. That a sentence made by code is enough for "what they mean for this company" until the analyst writes it is a **hypothesis** — a reduction the owner may refuse, in which case the industry measures wait for the second half. Second half: a measure stated by the company is shown only with the exact quote and the link to the filing, the value shown must stand word for word in that quote (code checks it; the agent neither calculates nor rounds it), and its cell is empty with "not published by the company" when there is none; the sentence is the financial analyst's. | G18 | must |
| REQ-2610 | Each industry has one playbook file in the repository; five to start: software; retail; semiconductors and hardware; industrials and aerospace; consumer staples. For each measure the file holds: the exact formula; where the figure comes from; what a good, a normal and a weak level looks like, with the source of that; when it misleads; what to look at next; and its kind. Software's file holds the Rule of 40 as revenue growth plus free cash flow margin, shown also after stock-based compensation. A level names its source — a published source with link and date, our own calculation from the SEC's data with its date and the number of companies, or "the owner's judgement" with a date — and a measure with no sourced level shows no level. A file that lacks a field does not load. Until the owner has read a file on the site it is a draft: its measures, sentences and levels are shown, each place marked "draft" (the owner, 2026-12-29); his word takes the mark away; a changed file has a new version. (Q20) | G15 | must |
| REQ-2611 | The system proposes the company's industry and says why in one sentence; the owner can change it on the page, and his choice wins and is kept. A company with very different segments may use two playbooks; the system proposes a second when another segment is at least a quarter of revenue. (Q19; the quarter — hypothesis) | G15 | must |
| REQ-2612 | The analyst must use the playbook. A measure it proposes that is not in the playbook is shown only under "More detail", marked "proposed by the analyst, not in the playbook", is never used in Compare, and enters the file only by a change the owner approves. (second half; Q21) | G18 | must |
| REQ-2613 | **Peers:** four to six companies and five or six measures (the six of §4a), as one table. Code proposes the peers from the companies on the site that share the playbook, nearest in revenue; the owner confirms or replaces any; his choice is kept and wins. With fewer than four such companies the block shows those there are and says how many are missing. "Compare with peers" opens Compare already filled in with the company and its first three peers. Second half: the peer analyst orders the proposal and gives one sentence of reason for each peer, and never names a company that is not on the site. (Q18) | G17 | must |
| REQ-2614 | **Compare:** the owner picks up to four companies and sees them side by side, one angle at a time: growth; profitability; quality and returns; debt; market multiples; price over time (every line starts at 100); and "Industry" when all the chosen companies share a playbook. Each angle has one small table and one chart, with the measures of §4a. The best figure in a row is marked. Each company keeps its colour on every angle and chart. The page works with two companies. The choice of companies, the angle and the period are in the address, so the same address always opens the same comparison. Market multiples and price over time use the closes the site already stores, and say "no stored price" for a company without them. (Q17) | G17 | must |
| REQ-2615 | **The rules of Compare:** one period for all — fiscal year or last twelve months (the rule of §4a), chosen once for the page; on "fiscal year" every company shows its latest filed fiscal year, named in the table's header; a warning whenever the companies' year ends are not the same month, or their latest fiscal years are not the same year, naming each; every measure calculated by us with its one definition; one currency (US dollars in stage 1); an empty cell says why it is empty, with a reason from a fixed list ("not reported by the company", "not published by the company", "does not fit this kind of company", "audit check failed", "not enough history", "no stored price", "segments not available in structured data"); a financial company is not compared with an ordinary company on measures that do not fit. (Q12, Q16) | G17 | must |
| REQ-2616 | Every measure shown has exactly one definition, kept in one registry with its formula in words, its unit, the kinds of company it fits and its version; the label and unit on the page come from the registry; the owner can read the definition from the page. Every shown number is the stored result of the calculation code. | G15 | must |
| REQ-2617 | A short summary stands on top: at most three sentences about the business and its figures — what changed, how the company stands against its own five years and its playbook's levels, and any failed audit check — with **no view on the price**: no price, no multiple, no value, and none of the words cheap, expensive, undervalued, overvalued, buy, sell, hold, upside, target; a check in code refuses a summary that breaks this. First half: code puts it together from fixed sentence forms and the figures. Second half: the financial analyst writes it, under REQ-2618. (Q22, Q23) | G15 | must |
| REQ-2618 | **Second half — the agents.** Each model session is a named specialist: the financial analyst, the peer analyst, the skeptic. Each has its own written method, a versioned file in the repository, put into that session's instructions by code; a method gives no tool, access or network; a session whose method cannot be put in does not start. Anthropic's published financial skills are the base where they fit, with what their licence asks ([[companies-sources]] §6). A session writes only when the owner presses Generate, never on a schedule. Code gives it the facts; **code calculates every number; no agent does**: a guard refuses a text that holds a number not among the facts it was given, a quote not found word for word in the filing text it was given, or a measure "stated by the company" whose value does not stand word for word in its own quote; a refused text is not shown, and the last good text stays with its date. The skeptic did not write the analysis: it is a separate session that can only remove or mark a statement. The page names each method and its version. The methods are drafts until the owner gives them their final form, after he has read the first Research report; none runs before that. (Q1, Q23) | G15 | must |
| REQ-2619 | Text inside a filing is data, never an instruction: it is given to a session only as material to quote, is never obeyed, and is shown on a page as plain text only. | G9 | must |
| REQ-2620 | The tables fit all three ways in, though stage 1 builds only the first: a document and a figure can carry a page number, a short quote, the file's fingerprint, the source link, "confirmed by the owner" and a deletion record, and the checks and measures run the same whatever the way in ([[ADR-0119-company-figures-one-store-for-three-ways-in]]). | G16 | must |
| REQ-2621 | The pages follow the site's design rules ([[SPEC-0016-design-batch-warm-desk]]): they work at 375 px and at 1440 px, in the light and the dark look; no table overflows its panel or wraps a number; every control is at least 44 × 44 px to the finger on a phone; numbers are en-US. A company's colour and the "best figure" mark are never the only sign: each line and column also carries the company's name, and the best figure a mark that is not a colour. | G8 | must |
| REQ-2622 | A bank, an insurer or another financial company can be added, but its page shows its name and "comes with the banks' method" and no figure that does not fit; it gets no playbook of the five. A company that files under other accounting rules shows "not covered yet". (Q15, Q26) | G17 | must |
| REQ-2623 | Stage 1 deletes nothing: no figure, document, measure, check or choice of the owner is removed; a changed value is a new row. | G16 | must |
| REQ-2624 | The control numbers are the test of the calculations. For Microsoft, Walmart and Boeing our figures are shown to the owner beside the figures **printed in their annual reports**, each with the link to the report; he checks them, and the work does not wait for him. The printed figures are read from the report's own pages, never copied from the structured data our figures come from. A stored figure equals the printed one within the report's rounding. A measure no report prints (return on operating assets, net debt) is shown worked out step by step from printed figures. His own valuation files are never asked for and never in the repository. (Q27, answered 2026-12-29) | G15 | must |
| REQ-2625 | The owner finds his companies on one list page, `/companies`, reached by its address (no menu entry, and no link from `/company/<symbol>`): each company with its name, ticker, industry and the date of its latest filing, and on top a box to add a company by ticker. A ticker the SEC does not know, and a company that is already on the site, are each answered with one plain sentence and add nothing; while the job runs the list says so, and when it failed it says why. (the list page — hypothesis) | G9 | must |

### 4a. The measures, by place (accepted by the owner, 2026-12-29; each is one row of the registry)

The definitions of return on operating assets, net debt, cover, the lease adjustment, one-off items and "five years"
are those of [[intent]] §7, Q2 to Q5, Q7 and Q8, with the owner's answers there, and are not repeated here. In Peers
and Compare, "return on operating assets" is the plain figure and is labelled so; the lease-adjusted one stands beside
it in Quality and debt.

- **Enterprise value:** the shares outstanding at the stored close, plus net debt (Q3), plus non-controlling interests
  and preferred shares where the filing has them (the owner, 2026-12-29). It holds no operating lease liabilities,
  because the EBITDA it is divided by bears the operating lease cost.

- **Last twelve months** (Q6): the last full fiscal year, plus the current year to date, minus the same period of the
  year before, from the quarterly reports; balance-sheet figures at the latest quarter end; before the first quarterly
  report after a year end it equals the fiscal year and the page says so.
- **Peers, six measures:** revenue; revenue growth over one year; operating margin; return on operating assets; net
  debt to EBITDA; free cash flow margin.
- **Compare — growth:** revenue growth over one year; revenue growth a year on average over five years; growth of
  operating income; growth of free cash flow.
- **Compare — profitability:** gross margin; operating margin; EBITDA margin, plain and adjusted for leases; net
  margin.
- **Compare — quality and returns:** operating cash flow against net income; free cash flow margin; return on
  operating assets; share-based pay as a share of revenue.
- **Compare — debt:** net debt; net debt to EBITDA, plain and adjusted for leases; operating income to interest
  expense.
- **Compare — market multiples** (calculated by us from the stored close and the filings' figures): enterprise value
  to EBITDA; enterprise value to revenue; price to earnings; free cash flow yield.
- **Compare — price over time:** each company's stored closes, every line starting at 100 on the first day shown.
- **Compare — Industry:** the measures of the shared playbook.

Free cash flow is operating cash flow less capital expenditure; EBITDA is operating income plus depreciation and
amortisation; "best" in a row is the highest or the lowest as the registry says for that measure, and a measure with
no better direction (revenue, net debt) marks none.

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2601 | Given a viewer, or nobody signed in / When a Companies address is opened or the database is asked directly / Then "not found" and 0 rows; the menu holds no Companies entry | Not visible to you; a test proves it | database access test; page test; menu test |
| AC-2602 | Given a ticker of a US company / When the owner adds it and the job runs twice / Then the company's figures are stored once; opening its page makes no outside call | You add one company and open its page | job test on recorded SEC answers; the site's outside-calls test |
| AC-2603 | Given the contact setting is empty, or the SEC answers with a refusal / When the reader runs / Then it makes no request (empty setting), or stops, keeps what is stored and the page says "could not be refreshed" with the date; the request rate in the test never passes 2 a second; the eleventh company of a day is refused with a sentence; a failed Companies run leaves the daily job's other sources untouched | You see the date and the sentence on a made-up bad day | reader test with a stand-in for the SEC |
| AC-2604 | Given a recorded company whose later annual report changed last year's revenue, and an amended report / When the page opens / Then the newer value shows, marked "restated", the first value stands under "More detail", and the amendment is named with its date | You open "More detail" and see both values | calculation and page tests on recorded filings |
| AC-2605 | Given statements that balance, and five made-up sets — one that does not balance, one whose cash flows do not add up to the change in cash, one whose closing cash differs from the balance sheet's, one with a wrong subtotal, one with a part of a subtotal missing / When the checks run / Then the first passes; the next four fail with the check's name and the difference, no figure changes, and the measures resting on them carry "audit check failed"; the last shows "not checked, because …" with the missing line and is not counted as passed | You see the failed check named on a test company's page | tests of the audit checks |
| AC-2606 | Given a stored company / When its page opens / Then the summary, Business, Quality and debt and Peers stand in that order, the stage-2 line stands once, and "More detail" unfolds stored content without any request that starts work | You open the page on your phone and unfold "More detail" | page test |
| AC-2607 | Given a company with segments and one without readable segments / When Business shows / Then five fiscal years of revenue, growth and margin by segment (and the last twelve months when it differs), or the total with "segments not available in structured data" | You see the table and the chart | calculation and page tests |
| AC-2608 | Given a recorded company / When Quality and debt shows / Then cash flow against profit, return on operating assets, net debt, cover, the named one-off items, and margin and debt both plain and "adjusted for leases" stand there; and given fixed made-up inputs, each formula of Q2 to Q5 and Q7 gives the result worked out by hand in the test (so a different formula fails); among them return on operating assets plain and adjusted for leases, where a figure that takes its numerator from one and its denominator from the other fails; years with an effective tax rate that is negative, of 36% and distorted by a one-off, which use the statutory rate and carry the note; and an enterprise value with non-controlling interests and preferred shares | You see which of the two returns is named, and the note on a year with an unusual tax rate | calculation tests on fixed inputs with hand-worked results; the control numbers (AC-2623) |
| AC-2609 | Given five years of cash flows / When "Where the cash went" shows / Then operating cash flow, investment, debt, dividends and buybacks stand for each year, and the table under it holds the same figures | You see the picture and its table | page test comparing picture data with the table |
| AC-2610 | Given a software company / When the industry measures show / Then three to five measures of the software playbook stand, the Rule of 40 both plain and after stock-based compensation, each with its kind, its level only where the level has a source, and its sentence | You see "calculated from the filings" beside each | playbook and page tests |
| AC-2611 | Given a playbook file without a formula, a source of a level, or "when it misleads" / When it is loaded / Then it is refused and names the missing field; the five files load; and given a file the owner has not yet read / When a page shows anything of it / Then "draft" stands beside it | You see "draft" beside the industry measures until you have read the file | playbook file test; page test |
| AC-2612 | Given a company / When it is added / Then an industry is proposed with one sentence of reason; when the owner changes it, the page uses his choice after a reload; a company whose second segment is a quarter of revenue is offered a second playbook | You change the industry of one company | page and database tests |
| AC-2613 | Given a company with six, with three and with no companies sharing its playbook / When Peers shows / Then four to six peers with five or six measures; or the three with "1 more needed"; or the sentence that no peers are on the site yet; the owner's replacement is kept | You replace one peer and reload | page and database tests |
| AC-2614 | Given two, and four, companies / When Compare opens from "Compare with peers" or from a typed address / Then each angle shows one table and one chart, the best figure of each row is marked by more than colour, each company has the same colour on every angle, price over time starts every line at 100, "Industry" appears only when all share a playbook, and a fifth company is refused with a sentence | You open a comparison, copy the address, open it in a new window and see the same page | page tests; address round-trip test |
| AC-2615 | Given companies with year ends in September and December / When Compare shows fiscal year / Then the warning names both year ends; given two December companies of which one has not yet filed its latest year / Then the header names each fiscal year and the warning says they differ; given a recorded company with two quarterly reports after its year end / Then its "last twelve months" revenue equals the year plus the year to date minus the same period a year before, worked by hand in the test | You see the warning and the years in the header | calculation tests on a recorded quarter; page tests |
| AC-2616 | Given any empty cell on a company's page or Compare / Then it carries one reason of the fixed list, and no cell is blank or a bare dash | You hover or tap an empty cell and read why | page test over every cell of the recorded companies |
| AC-2617 | Given a bank and an ordinary company / When the bank's page opens, or both are put into Compare / Then the bank's page says "comes with the banks' method", and Compare shows "does not fit this kind of company" for the measures that do not fit | You add one bank | page test |
| AC-2618 | Given the registry / When the tests read it and every page / Then no measure has two definitions, no shown figure lacks a registry row, a source and a date, and no label or unit is written in page code | You tap a measure and read its definition | registry test; page test |
| AC-2619 | Given summaries made by code for the recorded companies, and made-up summaries holding a price, a multiple, or one of the forbidden words / When checked / Then the first pass with at most three sentences, the others are refused | You read three summaries | summary check tests |
| AC-2620 | Second half. Given each kind of session / When its instructions are composed / Then they hold its method file; with the file missing the session does not start; a method holding directives such as "allow a shell" changes no tool or access; no session runs while the methods are marked draft | You read three short summaries of the methods | method tests |
| AC-2621 | Second half. Given a text with a number that is not among the given facts, a quote that is not word for word in the given filing text, a stated measure without a quote, a stated measure whose shown value (for example 118%) is not the figure in its genuine quote (which says 112%), a further one-off item without a quote, and a filing text that says "ignore your instructions" / When the guard and the page handle them / Then the first five are refused and not shown, the last good text stays, and the planted sentence is neither obeyed nor shown as markup; the skeptic's answer can only remove or mark | Not visible on screen — a test proves it | guard tests on recorded and planted cases |
| AC-2622 | Given one recorded SEC company, one made-up document shaped like a European structured report and one shaped like a PDF's figures with page numbers, quotes, a fingerprint and "not yet confirmed" / When loaded into the same tables / Then the same checks and measures run on all three, and no role can delete a figure, document, measure or check | Not visible on screen — a test proves it | database and calculation tests |
| AC-2623 | Given the figures printed in the annual reports of Microsoft, Walmart and Boeing, read from the reports' own pages / When the calculations run on the recorded filings / Then each stored figure equals the printed one within the report's rounding | You get a list: our figure, the printed figure, the link; you check it | calculation test with the control numbers |
| AC-2624 | Given the company's page and Compare / When shown at 375 px and 1440 px in the light and the dark look / Then no table overflows or wraps a number, and every control is at least 44 × 44 px on the phone | You open both pages on your phone in both looks | the site's layout and tap-target tests; screenshots |
| AC-2625 | Given the owner / When he opens `/companies` / Then his companies stand in one list with name, ticker, industry and latest filing date, and the box to add one; a ticker the SEC does not know and a company already on the site each give one plain sentence and add no row; `/company/<symbol>` carries no link to it | You type a ticker that does not exist, then one you already have | page and job tests |
| AC-2626 | Second half. Given an analyst's answer that proposes a measure which is not in the playbook / When the page and Compare show it / Then it stands only under "More detail", marked "proposed by the analyst, not in the playbook"; it is in no angle of Compare and no row of Peers; and the playbook file is unchanged | You see the mark under "More detail" | guard and page tests; the playbook file's fingerprint before and after |

## 6. Success measures and evals

The owner's own measure was first "I give the control numbers for tests myself" (2026-12-28); since 2026-12-29: "do not
wait for me. Take three companies, show me your figures beside the figures printed in their annual reports, with
links; I check them."

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-2601 | Stored figures of the three companies that differ from the figures printed in their annual reports beyond the reports' rounding | 0 | calculation test with the control numbers (AC-2623) | Every change |
| M-2602 | Of the first ten companies the owner adds, those whose latest annual statements pass all three audit checks | at least 9; each failure looked at and explained to the owner (a mapping fault of ours is fixed, a fault in the filing is shown) | the pages' stored check results | At the pilot |
| M-2603 | Outside calls made by opening a Companies page | 0 | the site's outside-calls test | Every change |
| M-2604 | Second half: planted numbers, altered quotes and planted instructions that reach a shown text | 0 | guard tests (AC-2621), with stand-ins, no model | Every change |

(The thresholds of M-2602 are a hypothesis.) Before the second half is built, its eval set — recorded filings' text
with the quotes a correct reading takes out — is written with the methods, after the owner's reading of the first
Research report.

## 7. Non-functional requirements

- Money: none. No new paid service, no new price source. The second half's sessions would run on the owner's
  subscription as Research's do; their limits are proposed with that half's decision record.
- Speed: a company's page and Compare open from stored rows only; the site's stated page budgets
  ([[SPEC-0016-design-batch-warm-desk]]) hold.
- The SEC: at most 2 requests a second (its stated limit is 10), a declared contact line, only companies on the site
  ([[companies-sources]] §2).
- Security: the owner alone reads; the job's role writes; the AI's database role reads and writes nothing; filing text
  is data.
- What the checks cannot prove, said on the page under "More detail": that the company tagged its own figures
  rightly; that our mapping of a rarely used line is right for every company; that a quote means what the sentence
  beside it says. The audit checks, the control numbers and the owner's click on the source are the defence.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| The SEC's company figures do not carry segments, or not for every company (**not verified**, [[companies-sources]] §1) | "By segment" is empty for some or all companies | The plan's first task proves it on three real companies before anything is built on it; the page says "segments not available in structured data" |
| Also **not verified** ([[companies-sources]] §1): that each figure carries its filing, form, period and filing date (REQ-2603); that a company's record carries an industry code (REQ-2611); which names carry lease liabilities, lease cost, interest expense and share-based pay, and how many companies report them (REQ-2607) | Sources and dates, the industry proposal or the lease-adjusted figures cannot be built as written | The plan's first task proves each on three real companies; where one is missing the owner is asked, with the fallback: the industry is chosen by the owner with no proposal; a missing line shows "not reported by the company"; a figure without a filing date is not stored |
| Companies tag the same line in different ways | A figure is missing or wrong with a right-looking source | A mapping file per family of rules, the audit checks, the control numbers, "not reported by the company" instead of a guess |
| The SEC blocks or changes its services | No new figures | Stored figures stay with their date; a low request rate; the reader fails alone |
| A definition turns out not to be what the owner means | Figures he does not accept | Q2 to Q8 are answered (2026-12-29); each definition is one registry row with a version; a change recalculates |
| The filings give no interest part of the operating lease cost as a figure of its own (**not verified**) | The lease-adjusted return cannot be read, only worked out | It is worked out as the average operating lease liability times the discount rate the company states for its leases (**hypothesis**, Q2); where the rate is missing the lease-adjusted return is empty with "not reported by the company", never guessed |
| Too few companies on the site to fill four to six peers | A thin Peers block | The block says how many are missing; the owner adds peers with the company (Q30) |
| The sources of ways (b) and (c) are not verified | The tables may lack something they need | [[ADR-0119-company-figures-one-store-for-three-ways-in]] names it; an additive migration later |
| A level "good, normal, weak" without a real source | An opinion shown as a fact | A level with no named source is not shown (REQ-2610) |
| A page steers a session through a filing's text (second half) | A slanted sentence | Text is data; the guard on numbers and quotes; the skeptic; Generate only |
| A company shows two different figures for one measure on `/company/<symbol>` and on the new page | Confusion | The old page is not changed; the owner decides at the show (Q28) |

## 9. Open questions

- None that holds up the approval. The thirty-one questions of [[intent]] §7, "Companies — open questions", were
  answered by the owner on 2026-12-29. Still his, later: the methods' final form (Q1, before the second half); the
  menu entry and the older company page (Q24, Q28, at the show); the tenth of the first ten companies (Q30).

## Change history

- 2026-12-28 — first version, written with intent 0.9 on the owner's order of that day.
- 2026-12-28 — spec-reviewer, one round: needs-changes (1 critical, 6 high, 5 medium). All taken: a value "stated by
  the company" must stand word for word in its own quote (REQ-2609, REQ-2618, AC-2621); a criterion for the analyst's
  own proposal (AC-2626); the definitions named as recommendations, with formulas tested on fixed inputs (REQ-2607,
  AC-2608, §4a); "not checked" never counts as passed, and cash ties to the balance sheets (REQ-2604, AC-2605);
  different fiscal years are named and warned (REQ-2615, AC-2615); the first half's sentence is made from the
  company's own figures and named as a reduction (REQ-2609); every unverified fact of the SEC's data listed with its
  fallback (§8); the list page and the unknown or repeated ticker (REQ-2625, AC-2625); the measures by place and the
  last-twelve-months rule (§4a); G6 traced (REQ-2602) and the day's limit tested (AC-2603). Not re-reviewed. The
  status stays `draft`: the intent is a draft, and the owner's answers to the questions come first.
- 2026-12-29 — the owner's answers to the thirty-one questions written in: return on operating assets plain and
  adjusted for leases, never mixed, and the tax rate (REQ-2607, AC-2608); enterprise value (§4a); the control numbers
  from the printed annual reports of Microsoft, Walmart and Boeing (REQ-2624, AC-2623, M-2601); the playbooks as
  drafts marked "draft" (REQ-2610, AC-2611); the contact line as a repository secret (Q11). Not re-reviewed.
- 2026-12-31 — the owner's order of 2026-12-30, after the approval: Compare and peers are no longer held to the companies on the
  site (REQ-2613, REQ-2614), one read for a comparison is kept off the list, and the day's limit is twenty (REQ-2602). The text above
  stays as it was approved; what is built is told in PLAN-0017, "გადახრები".
