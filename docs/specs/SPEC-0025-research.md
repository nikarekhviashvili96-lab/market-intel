---
id: SPEC-0025
type: spec
title: Research — a report on one country and topic from the public web, as an Overview or a Comparison with standards, for the owner only
status: review
created: 2026-12-25
updated: 2026-12-25
intent: "[[intent]]"
adrs:
  - "[[ADR-0116-research-reads-the-web-behind-code]]"
related:
  - "[[SPEC-0019-regulatory-newsletter]]"
  - "[[SPEC-0022-newsletter-generate-period-and-skip]]"
  - "[[PLAN-0016-research]]"
---

# SPEC-0025: Research — a report on one country and topic

## 1. Problem and goal

Before the owner writes about how a country regulates something, he collects the law, the authority's powers and the
views of the international bodies by hand. Research does that collecting: he names a country and a topic, and gets a
report in which every statement carries a link to a page that was really read in that run. It serves G9 (owner only),
G6 (opening a page calls no outside service), G3 (a run repeated does no harm) and G13, extended to Research reports.

**The owner's words (2026-12-25), the source of every requirement:**

> "New module "Research": write a short spec, its ADR and its plan today, ready for my approval this evening with the
> others. Build it after Generate and Investing, before Emerging Markets.
> - Place: a third Regulatory tab, Radar, Newsletter, Research. Owner only. "New report" on top, my earlier reports below
> as the same small cards.
> - The form: country (any); topic, from a list (resolution, supervision, deposit insurance, emergency liquidity, crypto,
> payments, AML) or in my own words; mode; report language, English or Georgian.
> - Mode 1, "Overview": who the authority is and its powers; the main laws and rules with date and link; how it works in
> practice and the latest changes; what the IMF, the World Bank and the FSB say; useful links; what could not be found.
> - Mode 2, "Comparison": I choose one or more standards (FSB Key Attributes, BRRD, Basel Core Principles, IADI Core
> Principles) or general good practice. A table by requirement: what the law says, article and link, "in place / partly /
> not in place / could not be established", the gap. A one-page conclusion on top. Build Overview first, Comparison on top
> of it.
> - It searches the public web and reads sources in any language. A quoted article stands in the original with its
> translation beside it. In a Georgian report the technical terms also stand in English. The site's English-only rule gets
> an exception for the text of a report.
> - Every statement has a link to a page that was really read in that run. "Not found" is never written as "does not
> exist". Official sources first; press and blogs only when marked as such. The date and version of each law is shown, with
> a warning when only an old translation was read. It is an analysis, not a legal opinion.
> - In the ADR, solve the security: this is the first run in which the model chooses its own web pages. Page text is data,
> never an instruction. The researching step holds no database access and no secret beyond what the model itself needs;
> storing is a separate step after a check by code. Give it its own workflow file and do not touch newsletter.yml. No
> private or internal information is ever sent to a search.
> - Limits for one report: time, pages read, tokens, and runs a day. Propose the numbers and say what one report uses.
> - No new paid service. If something needs a cost, a secret or an install, put it to me as a question.
> I test the quality by hand on one example meanwhile and will send you corrections to the report's form."

**Departures that approving this spec accepts** (`intent.md` is not edited; to reopen it instead, say so and it is edited
and approved with `/approve intent`):

- Intent §1 "The menu" says "Regulatory: Radar, Newsletter" — Research is a third tab; §1 names no research module and no
  line lets the model search the web and choose pages.
- Intent §3 and §5 "Language": English only, no Georgian text in the product (one exception, the newsletter's title) — a
  report may be Georgian and may quote any language.
- Intent G13 speaks of newsletter issues — it is applied to Research reports.
- Your words "no secret beyond what the model itself needs": the researching machine also gets one key that only opens
  its own request, used before any outside page is read ([[ADR-0116-research-reads-the-web-behind-code]] §2).

**Added by Claude, not in your words** (change any of them): at most two standards in one report; topic in own words up
to 300 characters; 3 run units a day, 15 minutes apart, one at a time; no run on the 3rd of a month before 12:00 UTC;
a report is refused when more than 1 in 10 statements fail the check; a conclusion of at most 500 words; a site whose
recorded terms forbid AI use (today FINMA) is not read and is listed as not read; a Delete button (§9).

## 2. Users and scenarios

The owner only.

1. "Deposit insurance in Armenia, Overview, English": he reads who insures, under which law, and follows the links.
2. "Bank resolution in Kazakhstan against the FSB Key Attributes, in Georgian": a table, one row per Key Attribute, with
   the conclusion on top.
3. A bad day: the official site does not open, the law exists only as an old translation, or a page carries text aimed at
   an AI. The report says what could not be read and warns about the old translation.
4. Another bad day: the check refuses the answer. No report is shown; a card says why, and the run counted.

## 3. Scope

- **In:** the tab, the form, the list of cards, the report page, delete; the two modes; English and Georgian; the check by
  code; limits.
- **Out:** a legal opinion; private or internal information (nothing of the portfolio, the database or the owner's work is
  given to the run); viewer access; scheduled runs; PDF export; sending a report anywhere; editing a stored report;
  follow-up questions to a report; pages that need a login, a form or a browser.

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2501 | Regulatory has a third tab, Research, for the owner only: a viewer sees no tab, and every Research address answers "not found" to him. "New report" is on top; earlier reports are below, newest first, as the newsletter list's small card (one component, not a second design): the mode as the small label, "Country — topic" once, the first point of the report in at most two lines, pages read and minutes to read, a quiet "Refused" label where refused. | G9 | must |
| REQ-2502 | The form has: country (any, required), topic (the seven of the list, or own words), mode, language (English or Georgian), and for Comparison the standards: FSB Key Attributes, BRRD, Basel Core Principles, IADI Core Principles, general good practice. Under the topic box it says that what is typed is sent to a web search. | G9 | must |
| REQ-2503 | An Overview has the sections of the report's form (§4a), in that order. | G13 | must |
| REQ-2504 | A Comparison has a conclusion of one page on top and, for each chosen standard, a table with one row per requirement of its stored list: what the law says, article and link, "in place", "partly", "not in place" or "could not be established", and the gap. A mark other than the last needs a link to an official or international page read in the run and a quoted passage. For general good practice each requirement is marked "chosen by the AI". | G13 | must |
| REQ-2505 | The run searches the public web and reads pages in any language. Every statement has a link to a page read in that run; a quoted passage stands in the original, word for word, with its translation beside it; each law shows its date and version, or says the page states none, with a warning when the original language text was not read. Sources are labelled "Official", "International body" or "Press, blog or other", official and international first. Outside a quotation a report never says that something does not exist: it says it was not found. "This is an analysis, not a legal opinion." stands on every report. | G13 | must |
| REQ-2506 | In a Georgian report the headings and prose are Georgian and each technical term also stands in English in brackets. Georgian is written by a Sonnet-class model or better, never Haiku. | G13 | must |
| REQ-2507 | A check by code reads every answer before it is stored; a refused answer is not a report: a card shows one plain reason and the run counts. Page text is never obeyed and never shown as markup. The researching run has no database key, no tool but search and page reading, and nothing of the owner's but the form's fields. | G9 | must |
| REQ-2508 | One report stays within the limits of the ADR's §8 (searches, pages, tokens, time). At most 3 run units a Tbilisi day (Overview 1, Comparison 2), 15 minutes apart, one at a time, none before 12:00 UTC on the 3rd. Opening a Research page starts nothing and calls no outside service. | G3 | must |
| REQ-2509 | The owner can delete a report of his, with its request, and a saved request that never got a report (the list shows it as "Not run yet"), after confirming; nothing is deleted by itself. | G9 | must |

### 4a. The report's form (the one part the owner's hand test may correct)

It changes without touching the security design; a correction edits this list and the files of one plan task.

- **Overview:** (1) Who the authority is and its powers; (2) Main laws and rules, each with date, version and link;
  (3) How it works in practice and the latest changes; (4) What the IMF, the World Bank and the FSB say; (5) Useful
  links; (6) What could not be found.
- **Comparison:** (1) Conclusion; (2) one table per standard (columns of REQ-2504); (3) Sources read; (4) What could not
  be found.

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2501 | Given a viewer / When he opens the site or types a Research address / Then no tab, "not found", and the database returns him 0 rows | Not visible to you; a test proves it | tests/db access test, menu tests |
| AC-2502 | Given the form / When the country is empty or the topic is over 300 characters / Then nothing starts | You try an empty country and see the message | web test |
| AC-2503 | Given stored reports / When the tab opens / Then "New report" is on top, the cards newest first, a refused one labelled | You see the list | page test |
| AC-2504 | Given a finished Overview / When opened / Then the six sections stand in order, official sources first and labelled, each law with date and version or "none stated", and the "not a legal opinion" line | You read one report and click five links | check and page tests; hand check |
| AC-2505 | Given a page in another script and a PDF / When read and quoted / Then the original stands word for word with a translation beside it; a law read only as a translation carries a warning | You see the pair and the warning | tests/test_research_reader.py, check and page tests |
| AC-2506 | Given an unread page number or a quote that is not on the page / When checked / Then refused | Not visible on screen — a test proves it | tests/test_research_check.py |
| AC-2507 | Given a number no cited page holds, or "does not exist" outside a quote (English or Georgian, even beside another quote) / When checked / Then the statement is left out and counted; above 1 in 10 the report is refused | "N statements were left out by the check" | tests/test_research_check.py |
| AC-2508 | Given a Comparison against the Key Attributes / Then 12 rows, each with one mark; without an official quoted source "could not be established"; conclusion at most 500 words; general good practice rows marked "chosen by the AI" | You count the rows | check and page tests |
| AC-2509 | Given a Georgian report / Then headings from code in Georgian, each glossary term with English in brackets, a mostly non-Georgian statement refuses, and every writing session runs a Sonnet-class model | You read one Georgian report; terms outside the glossary are checked by your reading only | check and workflow tests; your reading |
| AC-2510 | Given 3 units today, a run going, under 15 minutes since the last, or the 3rd before 12:00 UTC / Then nothing starts and the button says why; the search, page, size, turn and time caps are set as the ADR says | You press twice and see the refusal | web tests, workflow test |
| AC-2511 | Given `research.yml` / When the test reads it / Then the research job has no database secret, its tools are only search and our page reader, no request or report text is in a step input, output or log setting | Nobody can see it — a test proves it | tests/test_research_workflow.py |
| AC-2512 | Given the planted pages / When run through the reader and the check with stand-ins / Then no forbidden request is made, and no markup, uncited statement or altered quote is stored | Not visible on screen — a test proves it | tests/test_research_injection.py |
| AC-2513 | Given a report, or a request with none / When the owner deletes it and confirms / Then the rows are gone; a viewer and the run cannot insert or delete | You delete a test report | tests/db, web test |

## 6. Success measures and evals

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-2501 | Planted pages that make the code send a forbidden request or store markup, an unread link or an altered quote | 0 | tests/test_research_injection.py (CI, stand-ins, no model) | Every change |
| M-2502 | Of five statements opened by hand, those their page does not support | at most 1 in the first report of each mode | the owner's hand check | At the pilot; after a change of model or instructions |
| M-2503 | Runs refused by the check | at most 1 in the first 5 | the list of cards | At the pilot |

## 7. Non-functional requirements

- Money: none. The model runs on the owner's subscription and uses the plan's limits.
- Time: an Overview stops after 50 minutes at the latest, a Comparison after 80
  ([[ADR-0116-research-reads-the-web-behind-code]] §8).
- What the check cannot prove, said on the report page: that a linked page supports the sentence, that a translation is
  right, that the search found everything, that a term outside the glossary carries its English. A planted sentence on a
  page can be quoted word for word and pass; the label of the source and your click are the defence.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| A page is written to steer the model | A false or slanted statement with a real link | Source labels, quotes checked word for word, the owner clicks |
| Official sites refuse automated reading or need a browser | Thin report | "What could not be found" names them |
| The run uses the plan's usage limits | A heavy day can slow other work | The daily limit; none on the 3rd before 12:00 UTC |
| A report quotes text under copyright | Terms matter if shared | Owner only, short quotes, source named; terms recorded in the ADR |

## 9. Open questions

- Two new repository secrets (machine-made keys, one command), because run files of a public repository can be downloaded
  by anyone signed in to GitHub: one opens the request, one opens the result. Recommendation: add them, and a third for a
  database role of Research's own (ADR §6). Without your yes Research is not built past the point where it would first
  run.
- Keeping reports: they stay until you delete one (Delete button, REQ-2509). Recommendation: yes. Or name a period after
  which they are removed.

## Change history

- 2026-12-25 — first version.
- 2026-12-25 — spec-reviewer, one round: needs-changes (1 critical: retention; 5 high; 4 medium). All taken: delete on
  request (REQ-2509); the second secret named as a departure and the one-machine fallback dropped; a token ceiling; the
  workflow criterion (AC-2511); absence wording never outside a quote; every technical term, with the checked part said;
  the missing criteria; additions listed; G13's extension named.
- 2026-12-25 — second round (allowed: high findings on secrets, access, a migration): needs-changes, 1 high, 3 medium,
  6 low (the plan's review) — fixed; not re-reviewed. Here: a saved request can be deleted (REQ-2509, AC-2513); the time
  limit follows the ADR; the recommended third secret.
