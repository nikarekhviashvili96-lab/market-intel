---
id: SPEC-0020
type: spec
title: Weekly letter — a second kind of issue in the Newsletters system (markets and portfolio in figures from the database, AI from the companies' own posts)
status: draft
created: 2026-12-22
updated: 2026-12-22
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0103-scheduler-supabase-pg-cron]]"
related:
  - "[[SPEC-0019-regulatory-newsletter]]"
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[SPEC-0013-news-radar-redesign]]"
  - "[[SPEC-0007-wm-analytics]]"
  - "[[ai-news-sources]]"
  - "[[news-and-radar-sources]]"
---

# SPEC-0020: Weekly letter — a second kind of issue in the Newsletters system

## 1. Problem and goal

On 2026-12-21 the owner approved a trial Weekly letter as a starting point
([the trial issue](../weekly/2026-12-19-trial-issue.md)): two parts — Investment and AI — in a story tone, about 600
words, with a "What is practical" line under each AI item. The trial was written by hand and said itself what was
wrong with it: only one price came from primary data, the portfolio section was empty, the causes rested on market
commentary, and the AI items on news roundups. D-099 asks for the real version: every market figure from the stored
prices; the portfolio section from the database, in percent only; one primary, linked source per cause; AI items
linked to the company's own post; English; and the owner's corrections after the first real issue.

On 2026-12-22 the owner added: "Use the same 'Newsletters' section, storage and Generate mechanism as Phase 5, so
there is one system and not two. Suggest the day and time, with the reason." So this spec builds **no new system**.
The Weekly letter is a second **kind** of issue in the system of [[SPEC-0019-regulatory-newsletter]]: it adds its
own facts, its own rules for the guard, its own form and its own slot in the schedule, and nothing else.

The hard part is the same as everywhere in this product: truth (intent §1, the old Digest whose figures did not
match the table). Three rules stand above the rest: a figure that is not in the database is not written; the AI
computes nothing (intent §5 principle 4); a section with too little material is shortened or left out, never filled.

**Four consequences to know before approving.** (The fourth: **most moves will be told without a cause.** D-099
asks for one *primary* source per cause; the only primary sources stored are the Radar's institutions and the
official release figures. A market headline is a secondary source and is not used as a cause unless the owner says
so — §9, 2.)

1. **The portfolio section is off until the owner answers one question (§9, first).** The owner asked for it "from
   the database, in % only". Whether the writer may be told *which holdings* moved it was never asked of the owner —
   that idea comes from the trial's own text. And today nothing but the owner's own signed-in account can read the
   portfolio — not the daily job, not the AI (ADR-0102 decision 1). So the section is left out of every issue, with
   one plain line, until the owner has answered and a new ADR — a narrow, percent-only reading for the newsletter
   job — is accepted (REQ-2004).
2. **Dropping "The week ahead" is a change from the trial the owner approved as a starting point.** The trial had
   that section, written from secondary sources. No release calendar is stored anywhere in the product
   ([[SPEC-0017-economy-hub-phase-1]] REQ-1705), so it cannot be written from stored data. This spec leaves it out
   and keeps the choice open for the owner (§9).
3. **Two AI companies' own posts are stored today, and Anthropic's are not.** OpenAI's and Google DeepMind's feeds
   are stored; Anthropic publishes no feed (three addresses answered "not found" on 2026-12-22). An Anthropic story
   can be in the letter only when the owner pastes its link into Generate; the scheduled issue has none (§9, §10).

Every measured fact in this spec comes from requests made and code read on 2026-12-22 and recorded in
[the evidence file](evidence/2026-12-22-weekly-letter-probe.md). What was not measured is listed in §10.

## 2. Users and scenarios

1. On Saturday morning the owner opens Markets → Newsletters and finds a new draft, "Weekly letter — Saturday,
   December 19, 2026", kind "Weekly": the week in the markets as a short story with the figures the site itself
   shows, the portfolio against its benchmark in percent, and three AI stories, each linked to the company's own post
   and closed by "What is practical". Nobody else received anything.
2. The owner wants last week's letter again with an Anthropic announcement in it: presses "Generate newsletter",
   chooses "Weekly", keeps the last finished week, pastes the link of the announcement under "Your own links" and
   starts the run. The new draft appears beside the old one.
3. A thin week: Friday was a US holiday, only one AI post could be read, and no stored primary source explains why bonds
   fell. The letter is 300 words: the moves are told without a cause, the AI part has one item, and nothing was
   added to reach 600.
4. A bad day: the writer puts "+3.3%" for SPY and the stored closes give "+3.13%". The guard refuses the issue, the
   run fails, GitHub emails the owner, and the site keeps showing the last good issue.
5. A bad day: the writer mentions what the portfolio is worth in dollars. The guard refuses the issue — an amount of
   money about the owner's portfolio never appears in a Weekly letter, and none at all in the Investment part,
   whatever the writer was given. (An AI item may quote an amount that stands in the company's own post.)
6. A viewer signs in: no Newsletters tab, the issue's address answers "not found", the database gives no row —
   exactly as SPEC-0019 REQ-1901 and REQ-1902 say for every kind.

## 3. Scope

- **In:** the kind "weekly" in SPEC-0019's storage, list, issue page, print layout, Generate and workflow; the
  facts for the week built by code from the stored prices, rates and releases; the portfolio facts in percent; the
  candidates for causes (stored Radar items and stored release figures — primary sources only) and for the AI part (stored own posts of AI
  companies, read on the day by SPEC-0019's reading step); the Weekly's rules in the guard; the weekly slot in the
  schedule; the step that takes in the owner's corrections after the first real issue.
- **Out:**
  - A second section, table, button, workflow or guard. Everything listed in §12 is used as SPEC-0019 builds it.
  - Sending the letter to anyone — no email, no Telegram, no public page (SPEC-0019 §3).
  - Editing an issue's text on the site. SPEC-0019 has no edit feature and this spec adds none; corrections are a
    step of the work (REQ-2010).
  - "The week ahead" (§1, §9).
  - Adding feeds of more AI companies. Four more feeds answered on 2026-12-22 (Google's blog, Mistral, NVIDIA,
    Hugging Face — §10); adding a source changes News → AI ([[SPEC-0013-news-radar-redesign]]) and is **a separate
    small change after the owner's yes**, as SPEC-0019 does for FINMA and the ESRB. Approving this spec does not add
    them. Until then the scheduled letter draws on OpenAI and Google DeepMind only.
  - Reading Anthropic's news page by script — it is a page, not a feed; a page reader for it is not proposed here.
  - Any figure that is not stored: the level of the S&P 500 or of any index but VIX, the price of gold or oil
    themselves, sector returns (evidence §4). The letter speaks of the funds that are stored — SPY, QQQ, IWM, GLD,
    TLT, BNO.
  - Any new package and any new paid service.
  - Advice to buy or sell anywhere; any amount of money about the owner's portfolio or in the Investment part. (An
    AI item may quote an amount that is in the company's post — REQ-2007.)
  - A market headline as the source of a cause (REQ-2005; §9, 2).
- **What this changes in approved specs** (they are not edited; this list is the record): nothing in
  [[SPEC-0008-ai-digest-and-news-sentiment]] — the Digest's fact formats and guard rules are reused, its own tests
  stay unchanged. What SPEC-0019 (a draft) must allow is in §12.

## 4. Requirements

"G13" is the goal SPEC-0019 proposes (§11 there) and "G14" the one proposed in §11 here; until they exist, the
requirements marked with them trace to D-099 (owner, 2026-12-21), the owner's message of 2026-12-22 and intent §5
principle 4.

**REQ-2006's shortlist rule is not proven.** A title rule was tried on one real week and failed (evidence §3: four
of its five top OpenAI posts were customer stories). The rule below therefore only removes and caps; the writer
chooses from the text read. It counts as proven only when M-003 passes on the first three real issues.

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2001 | **One system: the kind "weekly".** A Weekly letter is an issue of kind "weekly" in SPEC-0019's storage (REQ-1902), listed in the same Newsletters list with the kind label "Weekly" (REQ-1901), opened on the same issue page with the same "Draft" label, print layout and "Save as PDF" button (REQ-1912), written by the same workflow through the same writer route — `claude-code-action` with the owner's subscription token and no API key, model Sonnet, the writer's only tool reading the prepared files (REQ-1909) — and checked in the same guard frame: hard rules refuse, format rules get one retry, a refused issue is kept with its reason and never shown, the public log shows counts only (REQ-1910). No table, page, button, workflow, secret or database role is added for it. Only the owner can see or start anything of it; a viewer, an account without a role and a signed-out request get nothing. | G9, G6 | must |
| REQ-2002 | **The letter's form.** Title in English, made by code: "Weekly letter — Saturday, December 19, 2026" (the day after the week's Friday). Under it: the week ("December 12 – 18, 2026"), "Draft". Then **Part one — Investment**: "The week in the markets" and "Your portfolio against its benchmark". Then **Part two — AI**: 2 to 4 items, each a bold opening sentence, 1 to 3 sentences more, and a last line "What is practical". Then, by code: a line "Not in this issue" naming every section or figure left out and why, and "Could not be read" (SPEC-0019 REQ-1908) if any. Story tone: connected paragraphs, not lists; one or two figures a paragraph. About 600 words when every section is present — at most 750 (a format rule); there is **no** lower limit. English, en-US dates and numbers. Every source is shown as a link put there by code at the end of the paragraph or item it supports ("Source: Federal Reserve, December 16"), never as an address typed by the writer. | G14 | must |
| REQ-2003 | **Every market figure comes from the stored prices, computed by code.** The week is Saturday 00:00 UTC to Friday 24:00 UTC, named by its Friday. For SPY, QQQ, IWM, GLD, TLT and BNO the job computes: the last stored close on or before the Friday and its date, the last stored close on or before the Friday before, the week's move in percent, the week's lowest and highest close with their dates, the move from that low to the last close, and — within the stored history only — "lowest (or highest) close since" a date when the week set one. For VIXCLS: the level and the move in points. For DGS2, DGS10, DGS30 and the 2s10s spread: the level and the move in basis points. For the monthly releases the Digest reads (CPIAUCSL, PAYEMS, UNRATE, DFF, NBGPOLICYRATE, GEOSTATCPIYOY): a figure released during the week, written as the Digest writes it. All from `markets.observations` through `markets.observations_latest`, the fixed list of public series the Digest's facts use, in the Digest's own formats. A series with no value for the week's last trading day is not given to the writer and is named under "Not in this issue". The writer copies these texts; it rounds, converts and computes nothing. | G1, G14 | must |
| REQ-2004 | **The portfolio section — off by default; percent only; only after the owner's answer and an ADR.** The section is **not built and not written** until (a) the owner has answered §9's first question and (b) a new ADR is accepted — a named deliverable of the plan, written before any task of this section: "a narrow, percent-only reading of one portfolio for the newsletter job", beside ADR-0102 decision 1, which it does not reopen. Until both, every issue carries the line "Portfolio: not in this issue yet" and nothing of the portfolio is read. Once both exist: the section covers the one portfolio the owner flagged "Show on Today"; with none flagged it is left out. The writer is given, for the week: the portfolio's time-weighted return in percent, its blended benchmark's return in percent and the difference in percentage points — and, **only if the owner's answer allows naming holdings**, for the three holdings with the largest contribution in either direction their ticker, name, move in percent and contribution in percentage points. Whatever the answer, a ticker or a holding's name never stands in a "Not in this issue" line, a "Could not be read" line or a stored refused record's reason — those are written by code from fixed texts. The definitions are the site's own — the time-weighted line of the Portfolio page and the blended benchmark of Analytics ([[SPEC-0007-wm-analytics]]) — and the job's figures equal the site's for the same week. The writer is never given, and the issue never holds, a quantity, a price paid, a value, a gain or any amount of money. How the job reads this without a grant on the portfolio tables is that ADR's to decide. Tickers of the owner's holdings appear in no log, run page or file left on the runner (ADR-0102 decision 4). | G9, G14 | must |
| REQ-2005 | **One primary, linked source per cause — or no cause.** A sentence may say why something moved only by citing exactly one **primary** source of the week, and only two kinds of primary source are stored: (a) a Radar item (kind `radar`) — the institution's own release, at most 20 of the week, newest first, known by its title; its link, the institution's name and the date are shown by code; (b) a stored official release figure of REQ-2003 (a CPI, payrolls, unemployment or policy-rate figure released in the week), cited with its series' source from the registry. A market headline (kind `news` — Finnhub's, an outlet's) is a secondary source: it is **not given to the writer as a cause and is never cited**. No primary source is stored for a single company, so a holding's move is told without a cause. With no primary source to cite, a move is told without a cause — no causal wording, as in the Digest's guard. Whether a market headline may be used, worded as that publisher's account and labelled "secondary source", is the owner's question (§9, 2); it is not built unless the owner says so. | G14 | must |
| REQ-2006 | **The AI part — from the companies' own posts, read on the day.** Candidates are the stored items of the week whose source is an AI company's own feed — today OpenAI and Google DeepMind ([[ai-news-sources]]); the stored outlets (MIT Technology Review, Ars Technica, The Verge) and Finnhub headlines are never an AI item and never its link. Code removes customer stories by a title rule ("How <a name> …", "At <a name>, …" — the rule's table is tried first on evidence §3's 27 titles), keeps at most 4 per company, newest first, and at most 8 in all; the owner's links from Generate (at most 5, SPEC-0019 REQ-1913) are added as they are, marked "Added by you". Each candidate is read by SPEC-0019's reading step with its limits and its politeness (REQ-1907); one that could not be read is never an item and is listed under "Could not be read", title and link only (REQ-1908). The writer chooses 2 to 4 items from the read candidates by what their text says — fewer when fewer deserve it, none when none was read — and for each writes what happened and one "What is practical" line: something a reader can try or should keep in mind, drawn from that post, with no advice to buy or sell. The item's link is the stored link or the owner's link. | G13, G14 | must |
| REQ-2007 | **The Weekly's rules in the guard.** Code, not the AI, fills in the title, the week, every source's name, date and link. The guard refuses the issue (SPEC-0019 REQ-1910's consequences) when: a number or a date in Part one is not among the facts of REQ-2003 and REQ-2004, with the same digits, unit and sign, as the Digest's guard compares them; any part of Part one holds a currency sign or an amount word — so no amount of money about the owner's portfolio, or about anything in the Investment part, can appear — or the portfolio section holds a number that is not one of the portfolio's percent facts (an AI item of Part two may carry an amount of money, such as a funding figure, only when the same amount with the same digits is in that post's text — the per-item check below); a cause breaks REQ-2005 (an unknown item, causal wording without a cited item, a cited item that is not a Radar item or a stored release — a news headline is never a cause); a cause sentence holds a number or a date that is neither among the code's facts nor written, with the same digits, in the cited item's stored title — a cause is known by its title only, so nothing else about it may be stated as a figure; a number or date in an AI item's sentences or in its "What is practical" line is not in that post's text or its stored date (the per-item check of REQ-1910); an AI item is not one of the read candidates or is an outlet's item; a link is not a stored item's link or one of the owner's links; a web address stands inside a sentence; Part one, or an AI item's sentences or its "What is practical" line, holds advice wording to buy or sell (the fixed word list below); there are more than 4 AI items. Format faults — more than 750 words, a missing "What is practical", a wrong number of sentences in an item, a run of 12 or more words copied from a post, a double sign, jargon — get one second attempt with the list, as the Digest's do. One format fault is not forgiven after the retry: an AI item that still has no "What is practical" line makes the guard **refuse the issue** — the line is the owner's requirement, not a matter of style. **The word lists are data in one file, `ingest/weekly_words.json`, read by the guard and by its tests** (the way `web/lib/ai-news.json` holds the AI keyword rule). They start as: *currency and amounts* — the signs $, €, £, ₾, ¥; the codes USD, EUR, GBP, GEL, JPY, CHF; the words dollar(s), euro(s), pound(s), lari, cent(s), "worth", "valued at", "in value", "gained/lost" followed by a number without "%"; and thousand, million, billion, "k"/"m"/"bn" after a number. *Advice* — buy, sell, "sell-off" excepted, "take profits", "add to", "trim", "exit", "load up", "you should", "investors should", "we recommend", "recommend(s/ed)", "a good time to", "now is the time". A change to either list is a change the owner sees in the plan's deviations. | G1, G13, G14 | must |
| REQ-2008 | **Too little material shortens the letter; nothing fills it.** By code, before the writer runs: with fewer than three of the six funds having both closes, "The week in the markets" tells only those that have them; with none, it is left out. The portfolio section is left out when the owner's answer or the ADR of REQ-2004 is missing, when no portfolio is flagged, or when holdings that make up a tenth or more of it have no stored close on either Friday. Part two is left out when no own post was read; with one read post it has one item. Each left-out section is one line under "Not in this issue" with its reason, written by code. An issue with at least one section is a valid issue. With none, nothing is shown: the run stores a refused record with the reason "no material" and fails, so the owner is told. | G4, G14 | must |
| REQ-2009 | **The weekly run and Generate.** A Weekly letter is written automatically every **Saturday at 05:30 UTC — 09:30 in Tbilisi** — for the week that ended the day before, with no owner's links, started as SPEC-0019 REQ-1903 starts the monthly issue: Supabase's scheduler starts the one newsletter workflow with the kind "weekly", GitHub's own schedule is the late backup, and a week that already has a good weekly issue written by the schedule, or one being written, gets no second (§7 gives the reason for the slot and one alternative). The same owner-only Generate (REQ-1904) offers the kind "Weekly": the period is the last finished week by default, or one past week from a list of the weeks that have stored closes and stored own posts, the earliest marked "partial"; no focus topics; "Your own links" as in SPEC-0019. Generate's limits are **shared with the Regulatory newsletter**, not separate: 3 runs a Tbilisi day and 30 minutes apart counted over both kinds, and a scheduled run of either kind does not count against the day's 3 (REQ-1914; the reason is in §7). There are never two writer runs at once: a scheduled weekly run that finds another writer run going — the monthly issue started at 04:30 UTC on the 3rd (SPEC-0019 REQ-1903), or a generated one — waits until it ends and then writes; it is not skipped. | G3, G9 | must |
| REQ-2010 | **The owner's corrections after the first real issue.** The plan's last task is not "done" at the first live issue. It is: the first real issue is written on live; the owner reads it and sends corrections in one message; each correction is recorded in the plan with what was changed; the next issue is written with them, and the owner says whether they were taken in. A correction of wording, tone, length, order of sections or the number of AI items is a change of the writer's instructions and of settings kept in one place, recorded under the plan's deviations. A correction that changes a requirement of this spec reopens the spec for the owner's approval. There is no editing of an issue on the site: a corrected letter is a new issue from Generate, and the old one stays in the list. | G14 | must |

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2001 | Given a good regulatory issue and a good weekly issue in the store, When the owner opens `/markets/newsletters`, Then both are in one list, newest first, with the kind labels "Regulatory" and "Weekly", and each opens on the same issue page; and given a viewer, an account without a role and a signed-out visitor, Then none of them sees the tab, the list or a weekly issue, and a direct database read as each returns 0 rows of a weekly issue. No new table, workflow file or secret exists for the Weekly. | You see both kinds in one list under Newsletters. A viewer does not — a test proves that part. | e2e `web/e2e/newsletters.spec.ts` "two kinds, one list" and "who sees what" (SPEC-0019's file, extended); database tests in `tests/db/` |
| AC-2002 | Given a **synthetic** fixture week — SPY 705.29 on 2026-12-11, 688.57 on 2026-12-15, 727.39 on 2026-12-18, taken from the trial text and not checked against the database; the expected "+3.13%" and "+5.64%" are arithmetic on those three numbers — When the facts are built, Then SPY's week is "+3.13%", the move from the low is "+5.64%", the low is dated 2026-12-15, and every text equals what the Digest's formatter gives for the same numbers; given a week whose Friday has no close (a holiday), Then the last close on or before it is used with its own date; given VIXCLS with no value for the last trading day, Then it is not in the writer's file and is named under "Not in this issue". | Not visible on screen — a test proves it. | unit `tests/test_weekly_facts.py` on the synthetic fixture (the real week is AC-2014) |
| AC-2003 | (Built only after the owner's answer and the ADR of REQ-2004, like AC-2004; before that the portfolio is off and this criterion does not apply.) Given a fixture portfolio with lots, a sale inside the week and a holding quoted in another currency, When the job's percent facts and the site's own figures are computed for the same week, Then the portfolio's return, the benchmark's return and each of the three contributions agree to two decimals; and the writer's file holds no quantity, price paid, value or amount — only tickers, names and figures in % and percentage points. | Not visible on screen — a test proves it. | unit `tests/test_weekly_portfolio.py` and `web/tests/weekly-portfolio.test.ts` on one shared fixture, each asserting the same figures |
| AC-2004 | Given the roles of the database, When each tries to read what the job reads for REQ-2004, Then the job gets percent figures, tickers and names and nothing else; a viewer, an account without a role, an anonymous request and the AI's database role get nothing; and the run's public log holds no ticker and no figure. This criterion is built only after the ADR of REQ-2004 is accepted; before that, a run's issue carries the line "Portfolio: not in this issue yet" and the test asserts that line. | You see either the portfolio section or the plain line saying it is not there yet. | database tests in `tests/db/test_weekly_portfolio_access.py`; unit `tests/test_weekly_facts.py` "portfolio left out" |
| AC-2005 | Given a good answer from the writer and the same answer changed one way at a time — a figure with two digits swapped, a percent rounded ("+3.1%" for "+3.13%"), a date one day off, a dollar amount in the portfolio section, each other entry of the amount list once, a dollar amount in "The week in the markets", "because" with no cited item, a cause sentence with a number that is in neither the facts nor the cited title, a cited item that is not among the week's candidates, a market headline cited as a cause, an AI item with "$100 million" when the post's text says "$10 million" (while the same item with the post's own amount passes), "a good time to buy" in a "What is practical" line, an AI item that is an outlet's headline, an AI item whose post was not read, a number in "What is practical" that is not in the post, a link that is no stored link, a web address inside a sentence, "investors should buy", five AI items — When the guard runs, Then the good answer is stored as a draft and every changed one is refused with the rule named, stored as refused, and the command fails. | Not visible on screen — a test proves it. | unit `tests/test_weekly_guard.py` (one case per rule, each seen failing first); the Digest's and the Regulatory newsletter's guard tests still pass unchanged |
| AC-2006 | Given an answer whose only faults are format faults (800 words; an AI item without "What is practical"), When the guard runs with the retry, Then the writer gets the list once and the second answer is judged; no third call is made; and when the second answer still has an AI item without "What is practical", the issue is refused and stored as refused. | Not visible on screen — a test proves it. | unit `tests/test_weekly_guard.py` "format faults retry once" and "no What is practical after the retry" |
| AC-2007 | Given facts for four thin weeks — only two funds with both closes; no flagged portfolio; no read post; nothing at all — When the issue is built, Then the first three are valid issues in which the thin section is shortened or absent, each absence is one line under "Not in this issue" with its reason, and the issue's word count is below 600 with no filler section; the fourth stores a refused record "no material", shows nothing and fails the run. | You see a short letter and a line saying what is not in it, never a padded one. | unit `tests/test_weekly_facts.py` "thin weeks"; e2e `newsletters.spec.ts` "a short weekly issue" |
| AC-2008 | Given the 27 own-post titles of evidence §3 and one outlet headline, When the shortlist is built, Then no title of the customer-story forms is on it, at most 4 are from one company and at most 8 in all, the outlet's headline is not a candidate, and an owner's link is on it marked "Added by you"; given recorded answers for a readable post, a "forbidden" answer and a page of 54 characters, Then only the first reaches the writer's files and the other two are listed under "Could not be read". | Not visible on screen — a test proves it. | unit `tests/test_weekly_ai.py` on the recorded titles; SPEC-0019's `tests/test_newsletter_sources.py` for the reading step |
| AC-2009 | Given a fixture weekly issue with both parts, three AI items and one "Not in this issue" line, When its page is opened at 375 and 1440 px, light and dark, and printed to PDF at A4 by the test browser, Then the title, the week and "Draft" are shown; Part one precedes Part two; every AI item ends with "What is practical"; every source is a link with its name and date; and the print has 1 or 2 pages with no header, tab or button of the site. | You open the letter, see two parts, and press "Save as PDF". | e2e `newsletters.spec.ts` "the weekly issue page" and "print layout"; screenshots in both themes |
| AC-2010 | Given a week for which a scheduled weekly issue exists or is being written, When the scheduler or the backup starts the workflow again for that week, Then no second issue is written and no writer call is made; given a monthly run in progress when the weekly slot arrives (the 3rd on a Saturday — next on 2027-04-03), Then the weekly run waits and then writes, and neither is lost; given the run list in each state — 3 generated today over both kinds, one generated 10 minutes ago of the other kind, one running — When the owner's Generate for "Weekly" is requested, Then it is refused with the reason and the next allowed time. | On Saturday you find one new weekly draft, not two; the button shows the runs left today for both kinds together. | unit `tests/test_newsletter_schedule.py` and `web/tests/newsletter-generate.test.ts` (SPEC-0019's files, extended) |
| AC-2011 | Given the first real weekly run on live, started by hand after the build, Then the run is green, its public log shows counts only, the issue appears as a draft; the plan records the run's real use next to §7's estimate (as SPEC-0019 AC-1914 does), and if it is over the threshold of §9 the candidates or the characters per post are lowered before the next run; the owner checks every figure of "The week in the markets" against the site's own pages and opens every source link. | You compare the letter's figures with Markets → Overview and open each link. | the run's log; a dated line in the plan; the owner's word |
| AC-2012 | Given the first real issue, When the owner has sent corrections, Then the plan lists each correction with what was changed, a second issue is written, and the owner's word on it is recorded; the plan is not marked done before that. | You send your corrections once and see them in the next letter. | the plan's task list and its deviations; the owner's word, recorded in `progress.md` |
| AC-2013 | Given runs in which the portfolio section is left out for each reason of REQ-2008, a run in which a holding has no stored close, and a run the guard refuses because of the portfolio section, When the issue and the refused record are stored, Then no "Not in this issue" line, no "Could not be read" line and no refused record's reason holds a ticker or a holding's name from the fixture portfolio — each is one of a fixed set of texts; and with the owner's answer or the ADR missing, the job makes no read of the portfolio at all and the issue carries "Portfolio: not in this issue yet". | You see a plain reason, never one of your holdings, in those lines. | unit `tests/test_weekly_facts.py` "no holding in a reason" (every fixture ticker and name searched for in every stored text); unit `tests/test_weekly_guard.py` "refused record names no holding" |
| AC-2014 | Given the trial's week, 2026-12-12 to 2026-12-18, When the facts are built once from the real stored closes on live after the build, Then the result is recorded in the plan next to the trial's figures — SPY's three closes and the two percentages as stored, and every series named that had no value — and any difference from the trial text is stated, not corrected by hand. | You are shown the trial's figures beside the database's for the same week. | one hand-started run on live (facts only, no writer call); a dated line in the plan; counts only in the public log |

## 6. Success measures and evals

The owner was not asked "how will we know it works?" in the chat (the owner asked for no questions on this batch);
these are Claude's proposal (**hypothesis**) and are approved or changed with the spec.

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-001 | Figures and dates in a stored weekly issue that are not among the facts the code built, and links that are not a stored item's or the owner's | 0 — the guard refuses otherwise | the guard on every run; `tests/test_weekly_guard.py` in the `unit` gate | Every run; every change |
| M-002 | Amounts of money, quantities or prices paid about the owner's portfolio — in a weekly issue, in the writer's file, or in a reason line; and any amount of money in Part one. (An amount inside an AI item is allowed only when it is in that post's text, and is counted under M-001.) | 0 | AC-2003, AC-2005 in the `unit` gate | Every change |
| M-003 | The owner's check of the AI part: items the owner would not have put in a weekly letter, and items whose "What is practical" line says something the post does not support | at most 1 item in the first three issues together | the owner's word, recorded in `progress.md`; the three issues' shortlists are kept with them | The first three real issues |
| M-004 | The owner's check of the causes: sentences whose cited source, when opened, does not say what the sentence says | 0 in the first three issues | the owner's word, recorded in `progress.md` | The first three real issues; then on request |

M-003 is where REQ-2006's shortlist rule is proven or corrected; if it fails, the rule or the candidate sources are
changed and it is measured again on the next three issues — the threshold is not lowered. The level-2 gate
`evals-grounding` stays as it is until the owner's yes at stage 4.

## 7. Non-functional requirements

- **The day and the time — Saturday 05:30 UTC (09:30 in Tbilisi). The reasons, each read in the repository:**
  1. *The week's prices are in.* US markets close at 21:00 UTC on Friday; a US ticker's close may be stored from
     22:00 UTC; the prices run starts at 22:30 UTC and its backup at 23:10 (evidence §4). So Friday's closes are
     stored about six hours before the letter is written — and a failed evening run still has its backup.
  2. *The week's news is in.* The feeds run at minute 5 of every even hour; the 04:05 UTC run brings the last
     headlines and posts of Friday (US time) before 05:30.
  3. *No collision.* The Digest runs at 03:30 UTC with its backup at 04:10 (`.github/workflows/digest.yml`). The
     monthly Regulatory issue is started at 04:30 UTC on the 3rd (SPEC-0019 REQ-1903); SPEC-0019 §7, "Time", expects
     it to take under 10 minutes and says "the workflow stops itself at 20" — a draft's figure, not a built one, and
     REQ-1903's GitHub backup has no stated time. So the rule does not rest on the hour between the slots: on a
     Saturday that is the 3rd (next: 3 April and 3 July 2027) **the weekly waits while another writer run is going
     and then writes** (REQ-2009, AC-2010). 05:30 only makes the wait unlikely.
  4. *It is when it is read.* 09:30 on a Saturday morning in Tbilisi, with the US week just closed; the trial issue
     was a Saturday letter too.
  **One alternative: Sunday 05:30 UTC (09:30 in Tbilisi).** It gives one more daily prices run to bring in a figure
  that arrives late — VIX and the Treasury yields come from FRED, and when FRED posts a Friday's values was not
  measured (§10) — at the price of a letter that is a day older. If the first Saturdays show "Not in this issue: VIX"
  every week, the slot is moved to Sunday; it is one line in the scheduler.
- **Use of the Claude subscription (no API key) — an estimate.** One issue is one writer run and at most one retry.
  Input to the writer, scheduled run: 8 own posts, each cut to 8,000 characters (five of the six posts measured on
  2026-12-22 were longer than that, so the cut is the usual case) — 8 × 8,000 = 64,000 characters; up to 60 titles
  for causes at about 150 characters with their names and dates — 9,000 (the larger case, kept on purpose: the
  default of REQ-2005 gives only the 20 Radar titles, about 6,000 characters or 1,500 tokens less; the 40 market
  headlines come only with the alternative of §9, 2); the market facts — about 4,000; the
  portfolio facts — about 1,500. Together about 78,500 characters. A generated run may add 5 owner's links:
  78,500 + 5 × 8,000 = 118,500 characters at most. At roughly 4 characters a token (a rule of thumb, not measured
  here) that is about 20,000 tokens for a scheduled run and 30,000 at most, plus about 2,000 for the instructions.
  Output: about 600 words in a fixed shape — under 1,500 tokens. So about **23,500 tokens** for a scheduled issue,
  33,500 at most, and with a retry at most 2 × 33,500 = 67,000. A month has 4 or 5 Saturdays: about
  5 × 23,500 = 117,500 tokens a month without retries — more than the one monthly Regulatory issue (about 43,000
  usually by SPEC-0019 §7). The title counts, the size of the facts and how the subscription counts repeated reading
  steps are estimates; the first live run's real use is recorded (AC-2011).
- **Shared limits, not separate — the reason.** Both kinds draw on the same subscription allowance, run in the same
  workflow one at a time, and SPEC-0019 counts its limits from that workflow's own run list. Separate limits would
  let a day reach 6 generated runs and would need a second count; one count of 3 a day and 30 minutes apart over
  both kinds is simpler and safer. Scheduled runs of either kind stay outside the count, so a monthly and a weekly
  issue on the same morning never use up the owner's button.
- **Time.** Reading at most 13 posts one at a time with pauses, then the writer: expected under 10 minutes (not
  measured); the stop SPEC-0019 §7 gives its workflow ("the workflow stops itself at 20") applies to this kind too.
- **Cost.** No new paid service and no new package.
- **Privacy and security.** A weekly issue holds the owner's portfolio in percent and the names of holdings, and
  draws on sources that may not be shared (Yahoo prices, Finnhub headlines — [[news-and-radar-sources]]). It is
  therefore owner-only for good, by SPEC-0019's table rules (REQ-1902), and can never be made visible to a viewer by
  a setting. The names of holdings and their percent figures are given to the writer — Claude, through the owner's
  own subscription — and to nothing else; the file is removed from the runner when the run ends, as the Digest's
  facts are, and the repository's public log shows counts only. Text of a post is outside text: material, never an
  instruction; the writer has no web, shell or write tool.
- **Politeness.** At most 13 requests a run for posts, one at a time, at most 4 per company's site plus the owner's
  links, with the job's generic User-Agent (SPEC-0019 REQ-1907).
- **Language.** English throughout; en-US dates and numbers; no Georgian text is produced (L-006 does not arise).
- **Accessibility and phone.** As SPEC-0019 §7: readable at 375 px, light and dark, links at least 44 px high on a
  phone.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| Only primary sources may be a cause, and few are stored (the Radar's institutions and six release series) | Most weeks most moves are told without a cause — plainer than the trial, which explained every move | It is what D-099 asks; the owner can allow labelled secondary sources (§9, 2) |
| A cause rests on a Radar item's title; the document itself is not read | The sentence can say more than the source does | One cited item per cause, shown with the institution's name and date; a number in the sentence must be in the title or the facts; the owner opens the links of the first three issues (M-004) |
| "What is practical" is judgement no code can prove | A line can be accurate and useless, or reach beyond the post | Its numbers and dates are guarded like the sentences; it may hold no advice to buy or sell; the owner's check of the first three issues (M-003); the owner's corrections (REQ-2010) |
| The names of the owner's holdings and their percent moves reach Claude through the subscription | Less private than today, where the AI sees nothing of the portfolio | Percent only, never amounts or quantities; an ADR the owner accepts before anything is built; the alternative in §9 keeps the names from the writer |
| The job computes the portfolio's return a second time, beside the site's own code | Two figures for one thing can drift apart | One shared fixture asserted by both (AC-2003); the ADR decides where the one computation lives |
| Only two companies' own posts are stored, and one company (OpenAI) posted 22 times in the trial week against DeepMind's 5 | The AI part leans on one company; Anthropic, Google's products, Microsoft and Meta are missing unless the owner pastes a link | At most 4 candidates per company; the owner's links; the feeds proposal (§3, §10) |
| A company's post is its own account of itself | The AI part can read like announcements | The writer's instructions ask for what changed and what to try, not praise; the trial's "was reported" wording is no longer needed because the source is the company itself, and the item says so by its link |
| A site blocks GitHub's runners though it answered here | More under "Could not be read"; a thin AI part | The issue says what could not be read; AC-2011's live run shows the real share |
| FRED's Friday values of VIX or the yields are not stored by Saturday 05:30 UTC | "Not in this issue: VIX" in every letter | The Sunday alternative (§7); the missing figure is named, never guessed |
| A figure the trial used is not stored (the S&P 500's level, gold and oil prices) | The letter speaks of funds, which reads less naturally | The registry's own names are used ("S&P 500 (SPY)"); adding a series is a separate change |
| Decided by Claude (**hypothesis**): the title is English | The owner asked for a Georgian title on the Regulatory newsletter | D-099 says "English"; a Georgian pattern is one line to change and would join SPEC-0019's exception in intent |
| Decided by Claude (**hypothesis**): at most 8 own posts and 4 per company; 20 Radar and 40 market titles for causes; 750 words at most; the tenth-of-the-portfolio rule of REQ-2008 | Too tight or too loose in real use | Each is one number in one place; the first live run and the owner's corrections set them |

## 9. Open questions

Each with the default that is built if the owner says nothing.

- **1. The portfolio section — the owner's question, asked first.** The owner asked for the section "from the
  database, in % only". Naming holdings to the writer was not the owner's wish; it comes from the trial's text ("the
  two or three holdings that explain most of the difference"). Three answers are possible: (a) the writer gets only
  the portfolio's and the benchmark's return in percent, no holding named; (b) it also gets the three holdings that
  moved it most, by ticker and name, in percent; (c) no portfolio section. Both (a) and (b) give the job a reading
  ADR-0102 does not allow today and need the new ADR of REQ-2004 first. **Default: the section is off until the
  owner answers** — nothing of it is built, and every issue says "Portfolio: not in this issue yet". No answer is
  recommended as the default; if asked, the agent would suggest (a) for the first issues, because it is the least
  that leaves the owner's account.
- **2. May a market headline be the source of a cause?** D-099 says "one primary, linked source per cause". The
  primary sources stored are the Radar's institutions and the official release figures; a market headline (Finnhub's)
  is a secondary source. **Default, faithful to D-099: primary sources only; otherwise the move is told without a
  cause.** The alternative, built only on the owner's word: a cause may also cite one stored market headline, worded
  as that publisher's account and shown with the label "secondary source" — never where the institution's own Radar
  item exists. It would explain more moves, as the trial did, on weaker ground.
- **3. Two smaller points the owner approves knowingly.** (a) **"The week ahead" — a change from the approved
  trial.** The trial had it; no release calendar is stored, so it cannot be written from stored data. Default: the
  section is left out and named under "Not in this issue"; the alternatives are to store a release calendar first
  (its own change, with its source verified) or for the owner to say the section is not wanted. (b) **How much of
  the subscription one weekly issue may use before the run is made smaller** (AC-2011). Default: 70,000 tokens for a
  whole run, writer and retry together. The reason for the number: it is the estimate's largest run with a retry,
  2 × 33,500 = 67,000, rounded up — so a run over it is using more than the worst case this spec could foresee.
  Measured as SPEC-0019 §9 (d) says. The owner may name another number.

## 10. What was verified on 2026-12-22, and what was not

Details and every address: [the evidence file](evidence/2026-12-22-weekly-letter-probe.md).

**Which feeds of AI companies' own posts exist in the stored data today: two.** OpenAI and Google DeepMind
(`ingest/feeds.py`; [[ai-news-sources]]). Both answered on 2026-12-22: OpenAI's feed held 22 posts of the trial
week, DeepMind's 5. The other three stored AI sources are outlets.

**Candidate feeds requested on 2026-12-22.** Answered with items: Google's blog, AI section
(`https://blog.google/technology/ai/rss/`, 9 posts in the trial week), Mistral (`https://mistral.ai/rss.xml`, 1),
NVIDIA (`https://blogs.nvidia.com/feed/`, 2), Hugging Face (`https://huggingface.co/blog/feed.xml`, 11), Amazon's
machine-learning blog. Did not answer as a feed: **Anthropic** (three addresses, 404; its news page is a page),
Microsoft's AI blog (410), Meta AI (a web page), Meta's newsroom AI category (404), xAI (404). GitHub's AI address
redirects to the whole blog's feed. Adding any of them is the separate change of §3.

**A company's post can be read by a script** — the newest post of each of six companies answered 200 with 6,000 to
31,000 characters of main text, measured roughly (evidence §2).

**A title rule does not find the important posts** (evidence §3) — which is why the code only removes and caps and
the writer chooses from the text.

**What is and is not stored** for the market section, the causes and the portfolio, and how each is reached, was
read in the code and the migrations (evidence §4).

**The schedule facts** behind §7 — the prices run and its backup, the feeds, the Digest, the settle rule, and that
the weekly full check has no fixed weekday — were read in the migrations, the workflows and `ingest/` (evidence §4).

**Not verified:**

- Anything in the database: how many market headlines, Radar items and own posts a real week holds; since when AI
  items are stored, so which past weeks Generate can offer; whether the stored category of an OpenAI item is its
  feed's own.
- When FRED posts a Friday's VIX and Treasury yields, so whether they are stored by Saturday 05:30 UTC.
- Whether the companies' feeds and posts answer GitHub's runners as they answered the owner's machine.
- Whether SPEC-0019's reading step reads these posts as well as the rough measure suggests — it is not built yet.
- A single Anthropic post's readability; the terms of use of Google's blog, Mistral, NVIDIA and Hugging Face; and the
  terms of OpenAI and Google as they apply to summarising a post for one private reader (the recorded terms cover
  storing a title and a link).
- The customer-story rule and the "2 to 4 items" choice on any week but the one tried (M-003).
- The size of the market facts and of the cause titles, and the token figures of §7 — estimates.
- That the job can compute the site's portfolio figures exactly (AC-2003) — nothing was computed in this session.
- The trial's SPY closes (705.29, 688.57, 727.39) against the database; the percentages in AC-2002 are arithmetic on
  them.

## 11. Intent lines this touches

`intent.md` is accepted and is not edited by this spec. The lines below would need the owner's change (`/intent`,
then `/approve intent`); each is quoted with its line number in intent 0.7.

| Line | Text today | Proposed change |
|---|---|---|
| 98 | "- **შემდეგ:** challenger benchmarks (TradingAgents, AI Hedge Fund, damodaranbot.com — forward-only შედარება), ETF Lens, Georgia მოდული, ქართული ბანკების peer პანელი, weekly brief, stress tests." | Take "weekly brief" out of this list of later work, and add to §1 a scope "Weekly letter — **owner**, 2026-12-21 and 2026-12-22": a letter every Saturday for the week before, in two parts (Investment, AI), owner only, a draft on the site under "Newsletters", nothing sent; one system with the Regulatory Newsletter; built only after its spec and plan are approved. |
| §2, after G12 (line 75) | no goal covers a letter's figures | A new goal, for example **G14**: "Every figure in a Weekly letter equals the stored figure it was written from, no amount of money about the owner's portfolio appears in it, every cause links to a stored primary source and every AI item to the company's own post" — measured by the guard's tests on recorded cases. (SPEC-0019 proposes G13 for the Regulatory newsletter; the owner may prefer one goal worded for both kinds.) |

Not proposed for change, only noted: lines 54 and 99 (the Regulatory Newsletter "not started") are SPEC-0019's to
propose, and this spec depends on that change; lines 83 and 139 (the product is English) are kept — the Weekly's
title is English; line 134 (monthly runtime cost ≈ $0) — no paid service is added; line 135 (the Claude Pro limit)
— §7 gives the expected use. Intent §3 (who sees what) and §6 (how we build) need no change.

Outside intent, an accepted decision this spec touches: **ADR-0102 decision 1** — "The daily job reads only the view
`portfolio.tracked_symbols` (ticker names, nothing else)". REQ-2004 needs a new ADR that adds one narrow,
percent-only reading for the newsletter job; ADR-0102 itself is not reopened.

## 12. One system — what is reused from SPEC-0019, and what SPEC-0019 must allow

**Reused unchanged** (SPEC-0019 §12 names the same five):

1. **The "Newsletters" section** — the tab, the list with its kind column, the issue page's frame, the "Draft" label,
   the print layout and "Save as PDF" (REQ-1901, REQ-1911's frame, REQ-1912).
2. **The storage** — one set of records for issues and for the owner's choices, the `kind` field, the period, how it
   was started, good or refused with the reason, the model, the body whose shape is set per kind; owner-only access
   per table (REQ-1902).
3. **The Generate mechanism** — the owner-only server route, the choices kept in the database with only a reference
   passed on, the one workflow that takes a kind, the progress steps, the cooldown and the daily limit counted from
   that workflow's run list across kinds (REQ-1904, REQ-1914).
4. **The schedule route** — Supabase's scheduler starts the workflow with a kind and a period, GitHub's schedule is
   the backup, "already written for this period" stops a second run (REQ-1903).
5. **The writer's route and the guard's frame** — the owner's Claude subscription with no API key, the read-only
   writer, the fixed answer shape, hard rules and format rules with one retry, a refused issue kept with its reason,
   a public log of counts only (REQ-1909, REQ-1910).

**What the Weekly adds as a second kind:** its facts (REQ-2003, REQ-2004), its candidates (REQ-2005, REQ-2006), its
rules in the guard (REQ-2007), its form (REQ-2002), its thin-week rules (REQ-2008) and its slot (REQ-2009).

**What SPEC-0019 must allow.** SPEC-0019 is a draft owned by its own pull request and is not edited here. As
written on 2026-12-22 (after its two review rounds) it needs these changes to carry the Weekly:

| Where in SPEC-0019 | As written | What the Weekly needs |
|---|---|---|
| §12, last paragraph: "Not shared: reading regulators' pages, the topic rules, the four topics and the item layout" | The reading step belongs to the regulatory kind | The reading step (REQ-1907), the "Could not be read" block (REQ-1908), the per-item number, date and link checks (REQ-1910) and the owner's links (REQ-1913) are usable by any kind; only the topic rules, the four topics and the item layout stay the regulatory kind's own. |
| REQ-1904 (the Generate form) | A period, focus topics, own links — no choice of kind | The form first offers the kind ("Regulatory" / "Weekly"); the period options and whether focus topics are shown depend on the kind. |
| REQ-1914 | "The scheduled monthly run does not count against the daily limit" | "A scheduled run of any kind does not count"; the limit and the cooldown are counted over all kinds together; the use threshold of AC-1914 is per kind. |
| REQ-1902 | "for each item of the issue, the stored Radar link it came from" | "the stored item's link it came from" — a Radar item or a News item; and for a kind with figures, the facts the issue was checked against are kept with it, as the Digest keeps its own. |
| REQ-1903 and §12 point 4 | One schedule entry; nothing about two kinds meeting | "Already written for this period" is judged per kind; one writer run at a time over all kinds; a scheduled run that meets a running one waits and then runs, it is not skipped. |
| REQ-1914 and REQ-1901 | "The button shows how many runs are left today and when the next may start"; the list is "newest first" with each issue's kind | "Runs left today" is one number counted across kinds — a generated Weekly lowers what is left for a Regulatory one and the reverse — and the button says so ("2 runs left today, both kinds"). Two issues written the same morning (the monthly and the weekly on a Saturday the 3rd) are two rows of the one list, newest first by the time written, each with its own kind label and period; neither replaces or hides the other. |
| REQ-1901 and REQ-1911 | The list shows each issue's "Georgian title"; the title is one fixed Georgian pattern („რეგულაციების მიმოხილვა — …") | The title pattern and its language are set per kind: the regulatory kind keeps its Georgian pattern, the Weekly's is English ("Weekly letter — Saturday, December 19, 2026"); the list and the page frame show whichever title the issue's kind made. |
| REQ-1912 | "A full issue of 15 items fills 4 to 5 A4 pages" | That size is the regulatory kind's; the print layout itself is per page frame, whatever the kind. |

None of these changes what SPEC-0019 builds for the Regulatory newsletter; each makes a part it already has usable
by a kind. If SPEC-0019 is approved without them, they are the first deviations recorded when this spec is planned.

## Change history

- 2026-12-22 — first version, from D-099 (owner, 2026-12-21), the trial issue of 2026-12-19, the owner's message of
  2026-12-22 and the requests recorded in the evidence file; written on top of SPEC-0019 as it stood after its two
  review rounds. The spec reviewer has not run yet.
- 2026-12-22 — after the spec review (round 1, needs-changes, 6 findings and one from the coordinator; not
  re-reviewed): the no-collision rule rests on the weekly waiting, with SPEC-0019's REQ-1903 and §7 cited; the
  portfolio section is off until the owner answers, the question is first in §9 with no recommended default, the new
  ADR is a named deliverable, and AC-2013 keeps holdings out of every reason line and refused record; AC-2002's
  figures are labelled synthetic and AC-2014 runs the trial week on the real closes; a number in a cause sentence
  and the two word lists are stated (REQ-2007); §12 has a row on "runs left today" and two issues in one morning;
  the 70,000 default has its reason; §1 says openly that dropping "The week ahead" departs from the approved trial.
- 2026-12-22 — after the second review round (5 findings; not re-reviewed — two rounds are the limit): a cause is
  cited only from a primary source (a Radar item or a stored release), a market headline as a labelled secondary
  source is the owner's question (§9, 2) and named in §1; the money rule is exact — none about the portfolio or in
  Part one, an AI item's amount only when it is in the post — and M-002 matches; the advice list covers "What is
  practical"; an item still without "What is practical" after the retry refuses the issue; AC-2003 is conditional;
  §12 has a row on the title per kind; §9 keeps three entries by joining the two smaller points.
