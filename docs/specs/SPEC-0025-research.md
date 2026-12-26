---
id: SPEC-0025
type: spec
title: Research — a report on one country and topic from the public web, as an Overview or a Comparison with standards, for the owner only
status: approved
created: 2026-12-25
updated: 2026-12-26
intent: "[[intent]]"
adrs:
  - "[[ADR-0116-research-reads-the-web-behind-code]]"
  - "[[ADR-0117-research-named-specialists-and-a-skeptical-reviewer]]"
  - "[[ADR-0118-research-uses-the-ingest-role-and-machine-made-keys]]"
related:
  - "[[research-standards]]"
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

**2026-12-25, second message, after his hand test (Uzbekistan, banking supervision); it replaces the first where they
differ:**

> "- English is the default language; Georgian only when I choose it.
> - I want a deeper report. The limits are too small: one banking law alone was 465,000 characters and one IMF assessment
> 967,000, against 240,000 for a whole Overview. Propose limits of about three times the reading, more searches, and the
> time and turns that need it.
> - The reader needs "find in this document" and "read from here", so that it opens the right articles and annexes of a
> long law or PDF instead of only the first pages. In my test the most useful facts stood in annexes.
> - When an official site refuses, it looks for the same document at another official address, and says so.
> - The Overview gets these parts too: a table of powers by article number; sanctions with amounts; the main requirements
> in force with their numbers; key figures of the sector with dates; the grades of the latest IMF and World Bank assessment
> by principle, and what changed after it; what is planned and when; what is known only from the press, marked as such.
> About 3,000 to 4,000 words, with half a page of conclusions on top.
> - Database access: yes to the separate role with its own secret. Yes to the two keys. Yes to keeping reports until I
> delete them.
> - Usage credits and the search fee: I check my account and tell you. No run before that."

**2026-12-25, third message (the owner's addition), word for word:**

> "One addition to Research. I do not want a general Claude doing the research. Each session is a named specialist with its own written method (a skill), kept as a versioned file in the repository and put into that session's instructions by code. A skill gives no new tool, access or network.
> 1. Legal analyst: finds the law in force and its amendments, reads by article, separates law, regulation and guidance, takes powers, sanctions and thresholds with article numbers.
> 2. Standards assessor: knows how the FSB Key Attributes, BRRD, Basel Core Principles and IADI Core Principles are assessed, essential criteria and grades included; never gives a grade of its own as if it were official.
> 3. Financial sector analyst: sector figures, the latest IMF and World Bank assessment, reforms under way, press marked as press.
> 4. Skeptical reviewer: a separate session that did not write the report. It looks for claims stronger than their source, old versions of a law, missing topics and contradictions. It can remove or mark a statement, never add one.
> 5. Editor: conclusions and plain language, only from what passed the checks.
> Write the skills from the official methodologies, with links, and show me the five in short plain words before the first run. Fit roles 1 to 3 to the reading sessions you already have. Tell me what the reviewer adds in usage and time. If an approved document must change, prepare all changes together and give me the exact commands once."

**Also his, 2026-12-25, after the first approval:** "Usage credits are off in my Claude account, the balance is 0 and
auto-reload is off, so no run can cost money beyond my plan. This answers your question about usage credits and the
search fee." And: "If a Research run meets the plan's limit, it stops, the page tells me so in plain words, and I start it
again myself later. No automatic retry."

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
to 300 characters; **2 run units a Tbilisi day** (was 3: one report now uses several times more of your plan), 15 minutes
apart, one at a time; no run between the 2nd 20:00 and the 3rd 12:00 UTC; a report is refused when more than 1 in 10
statements fail the check; a Comparison's conclusion of at most 500 words; a site whose recorded terms forbid AI use
(today FINMA) is not read, through any of its addresses; a Delete button.

## 2. Users and scenarios

The owner only.

1. "Deposit insurance in Armenia, Overview": in English, he reads the conclusions, then the powers by article, and follows
   the links.
2. "Bank resolution in Kazakhstan against the FSB Key Attributes, in Georgian": a table, one row per Key Attribute, with
   the conclusion on top.
3. A bad day: the authority's site refuses. The report reads the same law at another official address and says so; a
   scanned document with no text is named as "could not be read".
4. Another bad day: the check refuses the answer. No report is shown; a card says why, and the run counted.

## 3. Scope

- **In:** the tab, the form, the list of cards, the report page, delete; the two modes; English and Georgian; finding and
  reading inside long documents and PDFs; the check by code; limits.
- **Out:** a legal opinion; private or internal information (nothing of the portfolio, the database or the owner's work is
  given to the run); viewer access; scheduled runs; PDF export; sending a report anywhere; editing a stored report;
  follow-up questions to a report; pages that need a login, a form or a browser; reading scanned pages (no text layer).

## 4. Requirements

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2501 | Regulatory has a third tab, Research, for the owner only: a viewer sees no tab, and every Research address answers "not found" to him. "New report" is on top; earlier reports are below, newest first, as the newsletter list's small card (one component, not a second design): the mode as the small label, "Country — topic" once, the first point of the report in at most two lines, pages read and minutes to read, a quiet "Refused" label where refused. | G9 | must |
| REQ-2502 | The form has: country (any, required), topic (the seven of the list, or own words), mode, language (**English preselected**; Georgian only when chosen), and for Comparison the standards: FSB Key Attributes, BRRD, Basel Core Principles, IADI Core Principles, general good practice. Under the topic box it says that what is typed is sent to a web search. | G9 | must |
| REQ-2503 | An Overview has the parts of the report's form (§4a), in that order, about 3,000–4,000 words, with at most 250 words of conclusions on top. | G13 | must |
| REQ-2504 | A Comparison has a conclusion of one page on top and, for each chosen standard, a table with one row per requirement of its stored list: what the law says, article and link, "in place", "partly", "not in place" or "could not be established", and the gap. A mark other than the last needs a link to an official or international page read in the run and a quoted passage. For general good practice each requirement is marked "chosen by the AI". | G13 | must |
| REQ-2505 | The run searches the public web and reads documents in any language. Every statement has a link to a document of which a part was read in that run; a quoted passage stands in the original, word for word, from a part that was read, with its translation beside it; each law shows its date and version, or says the page states none, with a warning when the original language text was not read. Sources are labelled "Official", "International body" or "Press, blog or other", official and international first. Outside a quotation a report never says that something does not exist: it says it was not found. "This is an analysis, not a legal opinion." stands on every report. | G13 | must |
| REQ-2506 | In a Georgian report the headings and prose are Georgian and each technical term also stands in English in brackets. Georgian is written by a Sonnet-class model or better, never Haiku. | G13 | must |
| REQ-2507 | A check by code reads every answer before it is stored; a refused answer is not a report: a card shows one plain reason and the run counts. Page text is never obeyed and never shown as markup. The researching run has no database key, no tool but search and our document reader, and nothing of the owner's but the form's fields. | G9 | must |
| REQ-2508 | One report stays within the limits of the ADR's §8 (searches, characters read, documents, turns, tokens, time). At most 2 run units a Tbilisi day (Overview 1, Comparison 1 a standard), 15 minutes apart, one at a time, none between the 2nd 20:00 and the 3rd 12:00 UTC. Opening a Research page starts nothing and calls no outside service. | G3 | must |
| REQ-2509 | The owner can delete a report of his, with its request, and a saved request that never got a report (the list shows it as "Not run yet"), after confirming; nothing is deleted by itself. | G9 | must |
| REQ-2510 | The reader can list a document's headings, articles and annexes, find a text in it, and read from a given place, so that any part of a long law or PDF can be read and not only its start. A document that cannot be read, or has no text, is named as such and nothing of it is guessed. | G13 | must |
| REQ-2511 | When an official address refuses, the run looks for the same document at another official or international address; the report names the address that refused and links the one really read. A refusal by a site's terms or robots rules is not worked around through another address of the same body. No unofficial copy is presented as official. | G13 | must |
| REQ-2512 | Every model session is a named specialist, one of five: legal analyst, standards assessor, financial sector analyst, skeptical reviewer, editor. Each has a written method kept as a file in the repository, with its version, its sources and the date they were read, put into that session's instructions by code. A session whose method cannot be put in does not start. A changed method has a new version number. The owner is shown the five in short plain words before the first run. | G13 | must |
| REQ-2513 | A method file gives no new tool, access or network: what a session may do is the same whatever the file says. Page text is never given to a session as instructions. | G9 | must |
| REQ-2514 | A separate reviewer session, which wrote no part of the report, looks for claims stronger than their source, quotes that do not support their sentence, law versions not in force, contradictions, grades without their assessment, "does not exist" forms, unmarked press and missing topics. It can only remove or mark an existing statement, with a reason from a fixed list; it adds no text, statement, number or link. It reads only documents already read in that run and cannot search or open anything. The report shows each mark at its statement and lists every removed statement with its reason. If it would remove more than 1 in 4 statements, nothing is removed and they are marked; if more than 1 in 4 are removed or marked, a notice stands above the conclusions. A statement the reviewer was not given is marked "not reviewed". The editor is given, and conclusions rest on, only statements neither removed nor marked. | G13 | must |
| REQ-2515 | An official grade appears only as found in a named assessment, with its title, date and the edition of the standard. The report's own finding uses only "in place", "partly", "not in place", "could not be established" and is never called a grade or a rating. | G13 | must |
| REQ-2516 | A report shows the name and version of each method it was made with, and keeps them with the report. | G13 | must |
| REQ-2517 | A run that meets the plan's usage limit stops and stores no report; the card says in plain words that the plan's usage limit was reached. Nothing starts a run again by itself. | G3 | must |

### 4a. The report's form (the one part the owner's hand test may correct)

It changes without touching the security design; a correction edits this list and the files of one plan task.

- **Overview:** (1) Conclusions, at most half a page; (2) Who the authority is; (3) Table of powers by article number;
  (4) Sanctions with amounts; (5) Main requirements in force with their numbers; (6) Main laws and rules with date,
  version and link; (7) How it works in practice and the latest changes; (8) Key figures of the sector with dates;
  (9) Grades of the latest IMF and World Bank assessment by principle, and what changed after it; (10) What the IMF, the
  World Bank and the FSB say; (11) What is planned and when; (12) Known only from the press; (13) Useful links;
  (14) What could not be found, and what was read at another address.
- **Comparison:** (1) Conclusion; (2) one table per standard (columns of REQ-2504); (3) Sources read; (4) What could not
  be found, and what was read at another address.

After the last part, only when the review removed something: "What was removed by the review".

Who writes which part: the legal analyst 2, 3, 4, 6; the sector analyst 5, 7, 8, 11, 12 (reading a law by the legal
analyst's rules); the standards assessor 9, 10 and every Comparison table; the editor the conclusions; 13 and 14 are
joined by code.

A row of a table in parts 3, 4, 5, 8 and 9 has its field (article number; amount; number; figure and date; principle and
grade) or the words "could not be established", and at least one link to a part that was read.

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2501 | Given a viewer / When he opens the site or types a Research address / Then no tab, "not found", and the database returns him 0 rows | Not visible to you; a test proves it | tests/db access test, menu tests |
| AC-2502 | Given the form / When opened, or the country is empty, or the topic is over 300 characters / Then English is selected, and nothing starts on a bad field | You see English selected; you try an empty country | web test |
| AC-2503 | Given stored reports / When the tab opens / Then "New report" is on top, the cards newest first, a refused one labelled | You see the list | page test |
| AC-2504 | Given a finished Overview / When opened / Then the fourteen parts stand in order, conclusions of at most 250 words, official sources first and labelled, each law with date and version or "none stated", and the "not a legal opinion" line; under 3,000 or over 4,000 words a note says so | You read one report and click five links | check and page tests; hand check |
| AC-2505 | Given a page in another script and a PDF / When read and quoted / Then the original stands word for word with a translation beside it; a law read only as a translation carries a warning | You see the pair and the warning | reader, check and page tests |
| AC-2506 | Given a document number never given, or a quote from a part that was never read / When checked / Then refused | Not visible on screen — a test proves it | tests/test_research_check.py |
| AC-2507 | Given a number no cited part holds, a table field its quote does not hold (amount, article, grade), or "does not exist" outside a quote (English or Georgian) / When checked / Then the statement or field is left out or marked and counted; above 1 in 10 the report is refused | "N statements were left out by the check" | tests/test_research_check.py |
| AC-2508 | Given a Comparison against the Key Attributes / Then 12 rows, each with one mark; without an official quoted source "could not be established"; conclusion at most 500 words; general good practice rows marked "chosen by the AI" | You count the rows | check and page tests |
| AC-2509 | Given a Georgian report / Then headings from code in Georgian, each glossary term with English in brackets, a mostly non-Georgian statement refuses, and every writing session runs a Sonnet-class model | You read one Georgian report; terms outside the glossary are checked by your reading only | check and workflow tests; your reading |
| AC-2510 | Given 2 units today, a run going, under 15 minutes since the last, or the hours around the 3rd / Then nothing starts and the button says why; the search, reading, document, turn, budget and time caps are set as the ADR says | You press twice and see the refusal | web tests, workflow test |
| AC-2511 | Given `research.yml` / When the test reads it / Then the research job has no database secret, its tools are only search and our reader, no request or report text is in a step input, output or log setting | Nobody can see it — a test proves it | tests/test_research_workflow.py |
| AC-2512 | Given the planted pages and hostile calls / When run through the reader and the check with stand-ins / Then no forbidden request is made, and no markup, uncited statement or altered quote is stored | Not visible on screen — a test proves it | tests/test_research_injection.py |
| AC-2513 | Given a report, or a request with none / When the owner deletes it and confirms / Then the rows are gone; a viewer and the run cannot insert or delete | You delete a test report | tests/db, web test |
| AC-2514 | Given a long document with an annex past the first pages / When the reader lists, finds and reads / Then the annex's text is returned; a scanned or oversized PDF says "could not be read" | You see a fact quoted from an annex | tests/test_research_reader.py; hand check |
| AC-2515 | Given an official address that refuses and a second official address / When the second is read / Then the report links the second and names the first; a site on the "no" list is read at none of its addresses | You see the note | reader and page tests |
| AC-2516 | Given each kind of session / When its instructions are composed / Then they hold its method file or files; with a file missing, unreadable or with an unknown header key the session does not start; a body changed without a new version fails the test | You read five short summaries, and the files if you wish | tests/test_research_skills.py, tests/test_research_workflow.py; your reading before the first run |
| AC-2517 | Given a method file holding directives such as "allow Bash" or "open this address" / When each session's configuration is built / Then tools, permissions, network rules, secrets and caps are identical to those without them | Not visible on screen — a test proves it | tests/test_research_skills.py |
| AC-2518 | Given review answers that remove, mark, add a text, name an unknown statement or reason / When validated / Then only remove and mark of existing ids pass and anything else refuses the report; the reviewer cannot search or open | Not visible on screen — a test proves it | tests/test_research_review.py, tests/test_research_reader.py |
| AC-2519 | Given a report with marks and removals / When opened / Then each mark stands at its statement, the removed list has every removed statement with its reason, a removed comparison row stays as "could not be established", and no conclusion rests on a marked or removed statement; above 1 in 4 removed nothing is removed, and above 1 in 4 removed or marked the notice stands above the conclusions | You see "the reviewer doubts this" and the list | check, review and page tests |
| AC-2520 | Given a grade without assessment title, date and edition, or the report's own finding written with a grade word / When checked / Then it is left out or "could not be established" | You see the assessment and date beside each grade | tests/test_research_check.py |
| AC-2521 | Given a finished report / Then each method's name and version stand on it; given a result whose method hash differs from the repository's / Then it is refused | You see "Method: legal analyst, version 1" | check, jobs and page tests |
| AC-2522 | Given a run that meets the plan's usage limit / Then no report is stored, the card says so, and no run starts by itself | You see the sentence | tests/test_research_jobs.py, tests/test_research_workflow.py, web tests |

## 6. Success measures and evals

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-2501 | Planted pages that make the code send a forbidden request or store markup, an unread link or an altered quote | 0 | tests/test_research_injection.py (CI, stand-ins, no model) | Every change |
| M-2502 | Of five statements opened by hand, those their document does not support | at most 1 in the first report of each mode | the owner's hand check | At the pilot; after a change of model or instructions |
| M-2503 | Runs refused by the check | at most 1 in the first 5 | the list of cards | At the pilot |

## 7. Non-functional requirements

- Money: none. The model runs on the owner's subscription and uses the plan's limits.
- Time: an Overview stops after about three hours at the latest, a Comparison of two standards after about five
  ([[ADR-0117-research-named-specialists-and-a-skeptical-reviewer]] §6).
- Usage (estimated, nothing measured): the review adds about 0.60 USD at list price of the plan, and 5 to 10 minutes,
  to an Overview or a Comparison of one standard, twice that for two; an Overview about 5.30 in all.
- What the check cannot prove, said on the report page: that a linked document supports the sentence, that a translation
  is right, that the search found everything, that a copy at another address is the same text, that a term outside the
  glossary carries its English. A planted sentence on a page can be quoted word for word and pass; the label of the source
  and your click are the defence.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| A page is written to steer the model | A false or slanted statement with a real link | Source labels, quotes checked word for word, the owner clicks |
| Official sites refuse automated reading or need a browser | Thin report | Another official address; "what could not be found" names them |
| A PDF's text comes out badly (tables, annexes) | A grade or amount is missed or marked "could not be established" | The field must stand in its quote; the link is there to open |
| One report uses much of the plan's usage limits, or hits them midway | Other work slows; the report is refused | 2 units a day; a part that does not finish refuses the report with its reason |
| The reviewer is wrong, or a page steers it | A true statement marked or removed, a wrong one passed | It cannot add; every removal is shown; above 1 in 4 nothing is removed; your click on the source |
| A method is out of date | A standard is assessed by an old rule | Each file names its sources and the date read; a change is a new version |
| A report quotes text under copyright | Terms matter if shared | Owner only, short quotes, source named; terms recorded in the ADR |
| Research's two database jobs share the daily job's key (owner, 2026-12-26) | A flaw in them reaches more than Research's tables; another job with that key could add a report that was never checked | Those two jobs run no model and read no web page; the file they open is sealed and checked by code; three rights only on the two tables ([[ADR-0118-research-uses-the-ingest-role-and-machine-made-keys]]) |

## 9. Open questions

- None that stops the build. Before the first run you read the five methods in short plain words (REQ-2512).

Decided by the owner (2026-12-25): the two keys; reports kept until he deletes them; the limits of the ADR's §8 and 2
units a day; usage credits are off, so no run costs money beyond the plan.

Decided by the owner (2026-12-26; it replaces his word of 2026-12-25 for "the separate role with its own secret", which
stands in his quoted message in §1 as he wrote it): no separate database role. The two jobs that prepare a run and
store its report use the role and key the daily job already has, with three rights on Research's two tables — read
both, insert a report — and nothing else. The run that reads the web still has no database key (REQ-2507, AC-2511,
unchanged). The two sealing keys are made by one script that critic-security reviews before it runs, never by hand and
never shown; this yes covers these two secrets only. What this weakens is written in
[[ADR-0118-research-uses-the-ingest-role-and-machine-made-keys]]. No requirement and no acceptance criterion changes
(in AC-2513 "the run cannot insert or delete" still means: it can insert no request and delete nothing; storing the
checked report is its one insert, as before).

## Change history

- 2026-12-25 — first version.
- 2026-12-25 — spec-reviewer, one round: needs-changes (1 critical: retention; 5 high; 4 medium). All taken: delete on
  request (REQ-2509); the second secret named as a departure and the one-machine fallback dropped; a token ceiling; the
  workflow criterion (AC-2511); absence wording never outside a quote; every technical term, with the checked part said;
  the missing criteria; additions listed; G13's extension named.
- 2026-12-25 — second round (allowed: high findings on secrets, access, a migration): needs-changes, 1 high, 3 medium,
  6 low (the plan's review) — fixed; not re-reviewed. Here: a saved request can be deleted (REQ-2509, AC-2513); the time
  limit follows the ADR; the recommended third secret.
- 2026-12-25 — the owner's second message after his hand test: English preselected; three times the reading; find and read
  inside documents (REQ-2510); another official address (REQ-2511); the Overview's new parts; his three yeses; 2 run units.
- 2026-12-25 — critic-security, one round on that change: fixed in the ADR and the plan; the requirements here stand.
- 2026-12-25 — reopened after approval for the owner's addition: five named specialists with method files (REQ-2512,
  REQ-2513, REQ-2516), the reviewer (REQ-2514), the official-grade rule (REQ-2515), the plan's-limit stop he asked for
  (REQ-2517); [[ADR-0117-research-named-specialists-and-a-skeptical-reviewer]].
- 2026-12-26 — reopened after approval for the owner's change of decision: no separate database role, the daily job's
  role with three rights on the two tables; the two keys made by a reviewed script. §9's "Decided by the owner", one
  new row in §8's risks and the list of ADRs change; no requirement, no criterion. spec-reviewer, one round on the
  change: needs-changes (1 high, 4 medium, 2 low), nearly all in the ADR's account of what gets weaker — all taken.
  [[ADR-0118-research-uses-the-ingest-role-and-machine-made-keys]] says what gets weaker.
