---
id: SPEC-0020
type: spec
title: Weekly letter — a second kind of issue in the newsletter system, shown at Markets → Weekly (market figures from the database, the portfolio as two percentages, AI from the companies' own posts)
status: draft
created: 2026-12-22
updated: 2026-12-22
intent: "[[intent]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0103-scheduler-supabase-pg-cron]]"
  - "[[ADR-0107-percent-only-weekly-portfolio-return]]"
related:
  - "[[SPEC-0019-regulatory-newsletter]]"
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[SPEC-0013-news-radar-redesign]]"
  - "[[SPEC-0007-wm-analytics]]"
  - "[[ai-news-sources]]"
  - "[[news-and-radar-sources]]"
---

# SPEC-0020: Weekly letter — a second kind of issue in the newsletter system, shown at Markets → Weekly

## 1. Problem and goal

On 2026-12-21 the owner approved a trial Weekly letter as a starting point
([the trial issue](../weekly/2026-12-19-trial-issue.md)): two parts — Investment and AI — in a story tone, about 600
words, with a "What is practical" line under each AI item. The trial was written by hand and said itself what was
wrong with it: only one price came from primary data, the portfolio section was empty, the causes rested on market
commentary, and the AI items on news roundups. D-099 asks for the real version: every market figure from the stored
prices; the portfolio section from the database, in percent only; a linked source per cause; AI items linked to the
company's own post; English; and the owner's corrections after the first real issue.

**One system, two places** (owner, 2026-12-22): "Same storage, workflow, guard and Generate mechanism as SPEC-0019,
but shown at Markets, Weekly. Two places on the site, one system." So this spec builds **no new system**. The Weekly
letter is the kind "weekly" in the system of [[SPEC-0019-regulatory-newsletter]]: it adds its own place, its own
facts, its own rules for the guard, its own form and its own slot in the schedule, and nothing else.

The hard part is the same as everywhere in this product: truth (intent §1, the old Digest whose figures did not
match the table). Three rules stand above the rest: a figure that is not in the database is not written; the AI
computes nothing (intent §5 principle 4); a section with too little material is shortened or left out, never filled.

**Four consequences to know before approving.**

1. **The portfolio section is two percentages in a sentence written by code — the writer is given nothing of the
   portfolio. This departs from the owner's words, and the owner chooses (§9, 1).** The owner decided: "Portfolio:
   answer (a). The writer gets only my portfolio's and the benchmark's return in percent; no holding is named."
   Only the owner's signed-in session can compute those returns, and the scheduled letter is written at 05:30 UTC on
   Saturday with no session. If the writer were to get the two figures, the owner would have to be on the site
   between 02:30 and 09:30 on Saturday morning, Tbilisi time, so **a scheduled letter would almost never have the
   section**; a generated one always could. [[ADR-0107-percent-only-weekly-portfolio-return]] (proposed) therefore
   recommends the other way: the two figures are computed when the owner first opens the issue and shown there by
   code, in every letter, and nothing about the portfolio reaches the job or the writer (REQ-2004). The price: that
   sentence is a plain line, not part of the story. The section is built only after the ADR is decided.
2. **OpenAI's posts are withheld from the writer by default — the agent's reading, for the owner to settle
   (§9, 2). It departs from the trial.** OpenAI's Terms of Use forbid to "Automatically or programmatically extract
   data" from its services, websites included (§10). By the owner's rule — "withhold a feed from the writer if its
   terms forbid it" — an OpenAI post is listed as title and link and is not summarised, unless the owner pastes its
   text or decides otherwise. The trial's AI part had an OpenAI launch among its stories, and OpenAI published 22 of
   the trial week's 27 stored own posts. With OpenAI withheld the scheduled AI part rests on Google DeepMind alone
   until the three new feeds are added, and after that on Google's two sources, Mistral and NVIDIA.
3. **Some moves will still be told without a cause.** A cause cites a primary source first; where none is cited,
   one stored market headline may be, as that publisher's account and labelled "secondary source" (REQ-2005). With
   neither, the move is told plainly.
4. **Anthropic's posts are not stored.** Anthropic publishes no feed (three addresses answered "not found" on
   2026-12-22). An Anthropic story is in a letter only when the owner adds its link in Generate.

Every measured fact in this spec comes from requests made and code read on 2026-12-22 and recorded in
[the evidence file](evidence/2026-12-22-weekly-letter-probe.md). What was not measured is listed in §10.

## 2. Users and scenarios

1. On Saturday morning the owner opens Markets → Weekly and finds a new draft, "Weekly letter — Saturday,
   December 19, 2026": the week in the markets as a short story with the figures the site itself shows, the portfolio
   against its benchmark as two percentages, and three AI stories, each linked to the company's own post and closed
   by "What is practical". Nobody else received anything.
2. The owner wants last week's letter again with an Anthropic announcement in it: opens Markets → Weekly, presses
   "Generate", keeps the last finished week, adds the link of the announcement under "Your own links" and starts
   the run. The new draft appears above the old one.
3. A thin week: Friday was a US holiday, only one AI post could be read, and nothing stored explains why bonds
   fell. The letter is 300 words: the move is told without a cause, the AI part has one item, and nothing was
   added to reach 600.
4. A bad day: the writer puts "+3.3%" for SPY and the stored closes give "+3.13%". The guard refuses the issue, the
   run fails, GitHub emails the owner, and the site keeps showing the last good issue.
5. A bad day: the writer, who was given nothing about it, writes a sentence about "your portfolio", or puts a
   dollar amount into the market story. The guard refuses the issue — the portfolio sentence is written by code
   alone, and no amount of money stands in the Investment part. (An AI item may quote an amount that stands in the
   company's own post.)
6. A viewer signs in: Markets shows no Weekly tab, the issue's address answers "not found", the database gives no
   row — as SPEC-0019 REQ-1901 and REQ-1902 say for every kind.

## 3. Scope

- **In:** the "Weekly" tab of the Markets section with the list of weekly issues and a page per issue, on SPEC-0019's
  page frame; the kind "weekly" in SPEC-0019's storage, Generate and workflow; the facts for the week built by code
  from the stored prices, rates and releases; the portfolio's two percentages (ADR-0107); the candidates for causes
  (stored Radar items and release figures first, then stored market headlines) and for the AI part (stored own posts
  of AI companies, read on the day by SPEC-0019's reading step); the Weekly's rules in the guard; the weekly slot in
  the schedule; three more feeds of AI companies; the step that takes in the owner's corrections after the first
  real issue.
- **Out:**
  - A second table, button mechanism, workflow or guard. Everything listed in §12 is used as SPEC-0019 builds it.
  - The menu. The top menu "Markets, Economy, News, Regulatory, Portfolio" with "Markets: Overview, Digest, Weekly"
    (owner, 2026-12-22) is specified in SPEC-0018 step A, and this spec depends on it; if this were built first,
    the page is reached at its final address through an owner-only link on the Digest page until the menu arrives.
  - Sending the letter to anyone — no email, no Telegram, no public page (SPEC-0019 §3).
  - Editing an issue's text on the site; corrections are a step of the work (REQ-2010).
  - "The week ahead" (owner, 2026-12-22: "The week ahead: left out for now"). It is not a section of the letter.
  - Hugging Face's and Amazon's feeds, which also answered; the owner named three (REQ-2011).
  - Reading Anthropic's news page by script — it is a page, not a feed.
  - Any figure that is not stored: the level of the S&P 500 or of any index but VIX, the price of gold or oil
    themselves, sector returns (evidence §4). The letter speaks of the funds that are stored — SPY, QQQ, IWM, GLD,
    TLT, BNO.
  - Anything about a holding: a name, a ticker, a weight, a contribution, a quantity, a price, an amount.
  - Any new package and any new paid service.
  - Advice to buy or sell anywhere; any amount of money in the Investment part.
- **What this changes in approved specs** (they are not edited; this list is the record):
  - [[SPEC-0013-news-radar-redesign]] — News → AI gains three sources of companies' own posts (REQ-2011), owner-only
    like the others; its rules and its page do not change.
  - [[SPEC-0005-portfolio-and-watchlist]] and [[SPEC-0007-wm-analytics]] — nothing changes; their time-weighted
    return and blended benchmark are the code the Weekly page calls (REQ-2004, ADR-0107).
  - [[SPEC-0008-ai-digest-and-news-sentiment]] — nothing changes; the Digest's fact formats and guard rules are
    reused, its own tests stay unchanged.

## 4. Requirements

"G13" is the goal SPEC-0019 proposes (§11 there) and "G14" the one proposed in §11 here; until they exist, the
requirements marked with them trace to D-099 (owner, 2026-12-21), the owner's messages of 2026-12-22 and intent §5
principle 4.

**REQ-2006's shortlist rule is not proven.** A title rule was tried on one real week and failed (evidence §3: four
of its five top OpenAI posts were customer stories). The rule below therefore only removes and caps; the writer
chooses from the text read. It counts as proven only when M-003 passes on the first three real issues.

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-2001 | **One system, shown at Markets → Weekly.** A Weekly letter is an issue of kind "weekly" in SPEC-0019's one storage (REQ-1902). The Markets section has the tabs Overview, Digest and Weekly; the Weekly tab, at `/markets/weekly`, is shown to the owner only — a viewer "does not see … any tab that is empty for them" (owner, 2026-12-22). The page is SPEC-0019's list and issue-page frame mounted for the kind "weekly" (REQ-1901): every good weekly issue, newest first by the time written, with its title, its week, when it was written, how it was started ("Weekly" or "Generated") and the label "Draft"; one issue opens at its own address under it, with the same print layout and "Save as PDF" (REQ-1912); with no issue yet it says "No weekly letter yet" and shows the Generate button. A regulatory issue is never listed here, and no issue replaces or hides another. It is written by the same workflow through the same writer route — `claude-code-action` with the owner's subscription token and no API key, model Sonnet, the writer's only tool reading the prepared files (REQ-1909) — and checked in the same guard frame (REQ-1910). No table for issues, workflow, secret or database role is added for it. A viewer, an account without a role and a signed-out request get nothing. | G9, G6 | must |
| REQ-2002 | **The letter's form.** Title in English, made by code: "Weekly letter — Saturday, December 19, 2026" (the day after the week's Friday). Under it: the week ("December 12 – 18, 2026"), "Draft". Then **Part one — Investment**: "The week in the markets", written by the writer, and "Your portfolio against its benchmark", one sentence put there by code (REQ-2004). Then **Part two — AI**: 1 to 4 items, each a bold opening sentence, 1 to 3 sentences more, and a last line "What is practical". Then, by code: a line "Not in this issue" naming every section or figure left out and why, and "Could not be read" (SPEC-0019 REQ-1908) if any. Story tone: connected paragraphs, not lists; one or two figures a paragraph. About 600 words when every section is present — at most 750 (a format rule); there is **no** lower limit. English, en-US dates and numbers. Every source is shown as a link put there by code at the end of the paragraph or item it supports ("Source: Federal Reserve, December 16"), never as an address typed by the writer. | G14 | must |
| REQ-2003 | **Every market figure comes from the stored prices, computed by code.** A week is named by its Friday. For prices it runs from the last stored close on or before the Friday before to the last stored close on or before its Friday, and it is **finished once that Friday's closes are stored** — the prices run of 22:30 UTC on Friday; ADR-0107 uses the same definition. For news, Radar items and posts it is Saturday 00:00 UTC to Friday 24:00 UTC by published date. For SPY, QQQ, IWM, GLD, TLT and BNO the job computes: the last stored close on or before the Friday and its date, the last stored close on or before the Friday before, the week's move in percent, the week's lowest and highest close with their dates, the move from that low to the last close, and — within the stored history only — "lowest (or highest) close since" a date when the week set one. For VIXCLS: the level and the move in points. For DGS2, DGS10, DGS30 and the 2s10s spread: the level and the move in basis points. For the monthly releases the Digest reads (CPIAUCSL, PAYEMS, UNRATE, DFF, NBGPOLICYRATE, GEOSTATCPIYOY): a figure released during the week, written as the Digest writes it (the last two are Georgia's own stored series, the National Bank's policy rate and Geostat's inflation, which the Digest already reads). All from `markets.observations` through `markets.observations_latest`, the fixed list of public series the Digest's facts use, in the Digest's own formats. A series with no value for the week's last trading day is not given to the writer and is named under "Not in this issue". The writer copies these texts; it rounds, converts and computes nothing. | G1, G14 | must |
| REQ-2004 | **The portfolio section — two percentages, no holding** (owner, 2026-12-22: "The writer gets only my portfolio's and the benchmark's return in percent; no holding is named"). **It depends on [[ADR-0107-percent-only-weekly-portfolio-return]] being accepted; until then nothing of it is built and every issue carries "Portfolio: not in this issue yet".** Once accepted, as the ADR recommends (the owner's choice between it and its first alternative is §9, 1): when the owner opens Markets → Weekly or a weekly issue and the issue's week has no saved figures, the site — never the job — computes, with the code the Portfolio page and Analytics already use ([[SPEC-0007-wm-analytics]]), the time-weighted return of the one portfolio flagged "Show on Today" and its blended benchmark's return over the week of REQ-2003, and saves one owner-only row: the week, the two figures, the time. Nothing is computed or saved for anyone but the owner. The issue page, and its print, then show in "Your portfolio against its benchmark" one sentence built by code from a fixed template — the portfolio's return, the benchmark's return and their difference in percentage points (a subtraction made by code), in the Digest's percent format, with the day they were computed. The first row saved for a week is the one shown from then on. When no portfolio is flagged, or holdings that make up a tenth or more of it have no stored close at either end of the week, nothing is saved and the section shows one fixed line saying which. **The job reads nothing of the portfolio and the writer is given nothing about it — not the two percentages either** — so the writer writes no sentence about the portfolio, and no holding's name, ticker, weight, contribution, quantity, price or amount of money can reach the job's files, the writer, a log or the stored issue. No longer period is shown: the trial's section was empty, so the week is the only one asked for. | G9, G14 | must |
| REQ-2005 | **A cause cites a primary source first; where none is cited, one stored market headline, as that publisher's account, labelled "secondary source"** (owner, 2026-12-22). A sentence may say why something moved only by citing exactly one source of the week. Each candidate is given to the writer with an id made by code, and the answer's fixed shape carries, for every paragraph of "The week in the markets", its text and the one id it cites or none (`{text, cause_id}`, the shape the Digest's guard already checks); the writer types no name, date or link of a source. **Primary:** (a) a Radar item (kind `radar`) — the institution's own release, at most 20 of the week, newest first, known by its title; (b) a stored official release figure of REQ-2003, cited with its series' source from the registry. **Secondary:** (c) a stored market headline (kind `news`, region `global`), at most 40 of the week, newest first, known by its title and its publisher. The writer is told to use a primary source wherever one of the week's supports the cause, and a headline only where none does; code cannot judge that choice, the owner's check does (M-004). What code holds to: one cited source per cause, so at most one headline; a cause that cites a headline is worded as the publisher's account and names the publisher in the sentence ("according to <publisher>", "<publisher> reported that"); and the source line of such a cause is put in by code with the label, never by the writer: "Source: <publisher>, December 16 — secondary source". A headline is given to the writer only if its source carries SPEC-0019's mark "may be given to the writer" (REQ-1907). No source is stored for a single company, and no holding is named anyway. With no source to cite, a move is told without a cause — no causal wording, as in the Digest's guard. | G14 | must |
| REQ-2006 | **The AI part — from the companies' own posts, read on the day.** Candidates are the stored items of the week whose source is an AI company's own feed ([[ai-news-sources]]; REQ-2011); the stored outlets (MIT Technology Review, Ars Technica, The Verge) and Finnhub headlines are never an AI item and never its link. Code removes customer stories by a title rule ("How <a name> …", "At <a name>, …" — the rule's table is tried first on evidence §3's 27 titles), keeps at most 4 per company, newest first, and at most 8 in all; the owner's links from Generate (at most 5, each with its optional pasted text — the shared form of SPEC-0019 REQ-1904 and REQ-1913) are added as they are, marked "Added by you". Each candidate is read by SPEC-0019's reading step with its limits, its bounds on a PDF and its politeness (REQ-1907); one that could not be read is never an item and is listed under "Could not be read", title and link only (REQ-1908). **A source whose terms do not allow it is not fetched for the writer**: it carries SPEC-0019's mark "may be given to the writer" set to no, and its posts appear only as title and link with the words "Not summarised: the source's terms do not allow it" — the marks are in REQ-2011. The writer chooses 1 to 4 items from the read candidates by what their text says — fewer when fewer deserve it, none when none was read — and for each writes what happened and one "What is practical" line: something a reader can try or should keep in mind, drawn from that post, with no advice to buy or sell. The item's link is the stored link or the owner's link. | G13, G14 | must |
| REQ-2007 | **The Weekly's rules in the guard.** Code, not the AI, fills in the title, the week, every source's name, date, link and label. The guard refuses the issue (SPEC-0019 REQ-1910's consequences) when: a number or a date in the writer's Part one is not among the facts of REQ-2003, with the same digits, unit and sign, as the Digest's guard compares them; **the writer's text speaks of the owner's portfolio** — the answer's shape has no portfolio field, and a sentence of Part one with "your portfolio", "your holdings", "your benchmark" or "the portfolio" is refused, since the writer was given nothing to say about it (the guard needs no list of holdings and reads nothing of the portfolio; the refused record's reason is the fixed text "the writer wrote about the portfolio"). A cause breaks REQ-2005: an unknown id; causal wording in a paragraph that cites no item — the causal words are the Digest's own list, the pattern in `ingest/digest_guard.py` ("because", "due to", "driven by", "thanks to", "amid" and the rest), used from there and not copied; a paragraph that cites a headline and does not name its publisher; a cause paragraph with a number or a date that is neither among the code's facts nor written, with the same digits, in the cited item's stored title — a cause is known by its title only. A number or date in an AI item's sentences or in its "What is practical" line is not in that post's text or its stored date (the per-item check of REQ-1910); an AI item is not one of the read candidates, is an outlet's item, or comes from a source marked not to be given to the writer; an AI item carries an amount of money that is not in that post's text with the same digits; a link is not a stored item's link or one of the owner's links; a web address stands inside a sentence; there are more than 4 AI items. **Two word-list rules get one retry and then refuse:** a currency sign or an amount word in Part one, and advice wording to buy or sell in Part one, in an AI item's sentences or in its "What is practical" line (the lists below) — a list of words can hit an innocent sentence, so the writer gets the fault once, and a second answer that still has it is refused. The words are matched as whole words, never inside another ("sell" does not match "sell-off" or "seller", "exit" matches only as a verb form listed, "m" and "k" only directly after a digit). **The "secondary source" label cannot be a writer's fault:** code renders every source line from the cited id — a cited `news` item always gets "— secondary source", a Radar item or a release never does (AC-2018). Format faults — more than 750 words, a missing "What is practical", a wrong number of sentences in an item, a run of 12 or more words copied from a post or a headline, a double sign, jargon — get one second attempt with the list, as the Digest's do. One format fault is not forgiven after the retry: an AI item that still has no "What is practical" line makes the guard **refuse the issue** — the line is the owner's requirement, not a matter of style. **The word lists are data in one file, `ingest/weekly_words.json`, read by the guard and by its tests** (the way `web/lib/ai-news.json` holds the AI keyword rule). They start as: *currency and amounts* — the signs $, €, £, ₾, ¥; the codes USD, EUR, GBP, GEL, JPY, CHF; the words dollar(s), euro(s), pound(s), lari, cent(s), "worth", "valued at", "in value", "gained/lost" followed by a number without "%"; and thousand, million, billion, "k"/"m"/"bn" after a number. *Advice* — buy, sell, "sell-off" excepted, "take profits", "add to", "trim", "exit", "load up", "you should", "investors should", "we recommend", "recommend(s/ed)", "a good time to", "now is the time". A change to either list is a change the owner sees in the plan's deviations. | G1, G13, G14 | must |
| REQ-2008 | **Too little material shortens the letter; nothing fills it.** By code, before the writer runs: with fewer than three of the six funds having both closes, "The week in the markets" tells only those that have them; with none, it is left out. The portfolio section is the page's, not the job's (REQ-2004): until ADR-0107 is decided it shows "Portfolio: not in this issue yet". Part two is left out when no own post was read; with one read post it has one item. Each left-out section is one line under "Not in this issue" with its reason, written by code from a fixed set of texts. An issue with at least one section is a valid issue. With none, nothing is shown: the run stores a refused record with the reason "no material" and fails, so the owner is told. | G4, G14 | must |
| REQ-2009 | **The weekly run and Generate.** A Weekly letter is written automatically every **Saturday at 05:30 UTC — 09:30 in Tbilisi** (owner, 2026-12-22: "Saturday 09:30 Tbilisi: yes") — for the week that ended the day before, with no owner's links, by SPEC-0019's schedule route (REQ-1903): Supabase's scheduler starts the one newsletter workflow with the kind "weekly" and the week; GitHub's backup schedule fires twice, at 07:30 and 09:30 UTC, and each time writes if — and only if — the scheduled weekly issue of that week does not exist and is not being written. Nothing waits in a queue of this spec's making: when the weekly start meets a running writer (the monthly issue started at 04:30 UTC on a 3rd that is a Saturday), GitHub holds it as its one pending run, and if that run is lost a backup writes the issue later. A figure that is not stored when the run reads it — Friday's VIX or yields from FRED — is named under "Not in this issue"; it is not waited for. **Generate** is SPEC-0019's (REQ-1904), opened at Markets → Weekly, which sets the kind — the form does not ask for it: the period is the last finished week by default, or one past week from a list of the weeks that have stored closes and stored own posts, each marked "partial" from the data; no focus topics; and the shared "Your own links", each with its optional pasted text. Its limits are SPEC-0019's, **shared over both kinds** (REQ-1914; §9, 3): 3 runs a Tbilisi day, 30 minutes apart, a scheduled run of either kind outside the count, and a press while a writer run of any kind is running or waiting is refused with the reason, not queued. | G3, G9 | must |
| REQ-2010 | **The owner's corrections after the first real issue.** The plan's last task is not "done" at the first live issue. It is: the first real issue is written on live; the owner reads it and sends corrections in one message; each correction is recorded in the plan with what was changed; the next issue is written with them, and the owner says whether they were taken in. A correction of wording, tone, length, order of sections or the number of AI items is a change of the writer's instructions and of settings kept in one place, recorded under the plan's deviations. A correction that changes a requirement of this spec reopens the spec for the owner's approval. There is no editing of an issue on the site: a corrected letter is a new issue from Generate, and the old one stays in the list. | G14 | must |
| REQ-2011 | **Three more feeds of AI companies' own posts** (owner, 2026-12-22: "AI feeds: add Google's AI blog, Mistral and NVIDIA after reading their terms"). The terms were read on 2026-12-22 (§10, evidence §6). Added to News → AI as the plan's first small task, stored like the others (title, link, source, category, date; owner-only; newest 20 per run): **Google's blog, AI section** (`https://blog.google/technology/ai/rss/`), **Mistral** (`https://mistral.ai/rss.xml`) and **NVIDIA** (`https://blogs.nvidia.com/feed/`). None of the three sites' terms forbids storing a title and a link and showing them with a link. The mark "may be given to the writer", per source — **these are the agent's readings of the terms, proposed as the starting values; none is settled until the owner has chosen (§9, 2)**: **Google and Google DeepMind — yes** (Google's terms forbid automated access only against a site's robots file, and neither robots file disallows the posts; DeepMind's "yes" rests on Google's terms, as no link to a terms page was found on deepmind.google itself); **Mistral — yes** (no terms for the website's content were found and its robots file allows every agent: silent, not forbidden); **NVIDIA — yes, with a doubt** (its terms of service restrict automatic programs on "the Site", while its blog's own robots file says "ai-input=yes" for every agent — §9, 2); **OpenAI — no by default** (its terms forbid to "Automatically or programmatically extract data" from its services, websites included — §9, 2). The marks are one setting per source in one place; a change of one is the owner's. NVIDIA's feed is the whole blog, not only AI: its items pass the stored AI keyword rule before they are candidates. | G13 | must |

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-2001 | Given a good regulatory issue and two good weekly issues in the store, When the owner opens Markets and `/markets/weekly`, Then the Weekly tab is shown, the list holds the two weekly issues only, newest first, each opening on the shared issue page, and `/regulatory/newsletter` holds the regulatory one only; and given a viewer, an account without a role and a signed-out visitor, Then the viewer and the account without a role see no Weekly tab and get "not found" at the list's and an issue's address, the visitor gets the login page, and a direct database read as each returns 0 rows of a weekly issue. No new workflow file or secret exists for the Weekly. | You see "Weekly" next to "Overview" and "Digest" under Markets. A viewer does not — a test proves that part. | e2e `web/e2e/newsletters.spec.ts` "two kinds, two places" and "who sees what" (SPEC-0019's file, extended); database tests in `tests/db/` |
| AC-2002 | Given a **synthetic** fixture week — SPY 705.29 on 2026-12-11, 688.57 on 2026-12-15, 727.39 on 2026-12-18, taken from the trial text and not checked against the database; the expected "+3.13%" and "+5.64%" are arithmetic on those three numbers — When the facts are built, Then SPY's week is "+3.13%", the move from the low is "+5.64%", the low is dated 2026-12-15, and every text equals what the Digest's formatter gives for the same numbers; given a week whose Friday has no close (a holiday), Then the last close on or before it is used with its own date; given VIXCLS with no value for the last trading day, Then it is not in the writer's file and is named under "Not in this issue". | Not visible on screen — a test proves it. | unit `tests/test_weekly_facts.py` on the synthetic fixture (the real week is AC-2014) |
| AC-2003 | (Built only after ADR-0107 is accepted, like AC-2004.) Given a fixture portfolio with lots, a sale inside the week and a holding quoted in another currency, flagged "Show on Today", When the owner opens a weekly issue whose week has no saved row, Then one row is saved whose two figures equal, to two decimals, the time-weighted return the Portfolio page shows and the blended benchmark return Analytics shows for the same week, and the section shows one sentence with those two figures, their difference and the day computed, and no other number; When the issue is opened again after a lot was changed, Then the same figures are shown and no second row is saved; given no flagged portfolio, or holdings of a tenth or more without a close at either end of the week, Then no row is saved and the section shows its fixed line; given a viewer or an account without a role requesting the same address, Then nothing is computed and nothing is saved; and When the job builds the writer's files for any week, Then they hold no word or number about the portfolio. | You open a letter and see your portfolio's and the benchmark's return for that week in one line. | unit `web/tests/weekly-portfolio.test.ts` (the save step against the pages' own functions, one fixture); e2e `newsletters.spec.ts` "the portfolio line"; unit `tests/test_weekly_facts.py` "nothing of the portfolio in the writer's files" |
| AC-2004 | (Built only after ADR-0107 is accepted; before that the issue page shows "Portfolio: not in this issue yet" and the test asserts that line.) Given the roles of the database, When each reads, Then the owner reads and inserts their own rows of the saved weekly returns; the job's role, the AI's database role, a viewer, an account without a role and an anonymous request get no row and cannot insert; an update and a delete are refused for every role, the owner included; the job's role is still refused on lots, sales, portfolios and the watchlist; the table has no column beyond the week, the two figures, the time and the user id; and the run's public log holds no ticker and no figure. | You see either the portfolio's two percentages or the plain line saying why they are not there. | database tests `tests/db/test_weekly_returns_access.py` (the roles, and the columns read from the catalogue); unit `tests/test_weekly_facts.py` "portfolio left out" |
| AC-2005 | Given a good answer from the writer and the same answer changed one way at a time — a figure with two digits swapped, a percent rounded ("+3.1%" for "+3.13%"), a date one day off, a sentence about "your portfolio", "because" and each other word of the Digest's causal list in a paragraph with no cited id, a cause paragraph with a number that is in neither the facts nor the cited title, a cited id that is not among the week's candidates, a paragraph that cites a headline without naming its publisher, an AI item with "$100 million" when the post's text says "$10 million" (while the same item with the post's own amount passes), an AI item that is an outlet's headline, an AI item from a source marked not to be given to the writer, an AI item whose post was not read, a number in "What is practical" that is not in the post, a link that is no stored link, a web address inside a sentence, five AI items — When the guard runs, Then the good answer is stored as a draft — a cause citing one Radar item and another citing one headline with its publisher named both pass, as does an answer with one AI item — and every changed one is refused with the rule named, stored as refused, and the command fails. **The two word lists:** given an answer with a dollar amount in "The week in the markets", each other entry of the amount list once, "a good time to buy" in a "What is practical" line and "investors should buy", Then each gets one retry with the fault named and is refused when the second answer still has it; and given the innocent sentences "a sell-off in bonds", "sellers returned", "the US market", "AI stocks", "an ETF of small companies", "the exit of a chief executive" and "5 minutes", Then none is a fault. | Not visible on screen — a test proves it. | unit `tests/test_weekly_guard.py` (one case per rule, each seen failing first); the Digest's and the Regulatory newsletter's guard tests still pass unchanged |
| AC-2006 | Given an answer whose only faults are format faults (800 words; an AI item without "What is practical"), When the guard runs with the retry, Then the writer gets the list once and the second answer is judged; no third call is made; and when the second answer still has an AI item without "What is practical", the issue is refused and stored as refused. | Not visible on screen — a test proves it. | unit `tests/test_weekly_guard.py` "format faults retry once" and "no What is practical after the retry" |
| AC-2007 | Given facts for four thin weeks — only two funds with both closes; one read post; no read post; nothing at all — When the issue is built, Then the first three are valid issues in which the thin section is shortened or absent, each absence is one line under "Not in this issue" with its reason, and the issue's word count is below 600 with no filler section; the fourth stores a refused record "no material", shows nothing and fails the run. No issue holds a "The week ahead" section or a line about one. | You see a short letter and a line saying what is not in it, never a padded one. | unit `tests/test_weekly_facts.py` "thin weeks"; e2e `newsletters.spec.ts` "a short weekly issue" |
| AC-2008 | Given the 27 own-post titles of evidence §3 and one outlet headline, When the shortlist is built with every source marked "may be given to the writer", Then no title of the customer-story forms is on it, at most 4 are from one company and at most 8 in all, the outlet's headline is not a candidate, and an owner's link is on it marked "Added by you"; given the same titles with OpenAI marked "no", Then no OpenAI post is fetched or reaches a writer's file, and at most 5 of them are listed as title and link with "Not summarised: the source's terms do not allow it"; given an NVIDIA item whose title fails the AI keyword rule, Then it is no candidate; given recorded answers for a readable post, a "forbidden" answer and a page of 54 characters, Then only the first reaches the writer's files and the other two are listed under "Could not be read". | Not visible on screen — a test proves it. | unit `tests/test_weekly_ai.py` on the recorded titles; SPEC-0019's `tests/test_newsletter_sources.py` for the reading step |
| AC-2009 | Given a fixture weekly issue with both parts, three AI items and one "Not in this issue" line, When its page is opened at 375 and 1440 px, light and dark, and printed to PDF at A4 by the test browser, Then the title, the week and "Draft" are shown; Part one precedes Part two; every AI item ends with "What is practical"; every source is a link with its name and date; and the print has 1 or 2 pages with no header, tab or button of the site. | You open the letter, see two parts, and press "Save as PDF". | e2e `newsletters.spec.ts` "the weekly issue page" and "print layout"; screenshots in both themes |
| AC-2010 | Given a week for which a scheduled weekly issue exists or is being written, When the scheduler or a backup starts the workflow again for that week, Then no second issue is written and no writer call is made; given a first weekly start that never wrote (cancelled while pending behind the monthly run on a Saturday the 3rd — next on 2027-04-03 — or failed), When each of the two backup starts runs its check, Then the first backup writes the issue and the second writes nothing, and the monthly issue is untouched; the workflow file holds two backup schedule entries for the kind "weekly" and keeps the writer job of every kind in one concurrency group; given the run list in each state — 3 generated today over both kinds, one generated 10 minutes ago of the other kind, one running, one waiting — When the owner's Generate at Markets → Weekly is requested, Then it is refused with the reason and, where there is one, the next allowed time, and no call to start a run is made. That GitHub holds a second run as pending is its documented behaviour, not tested here. | On Saturday you find one new weekly draft, not two — and still one if the first start was lost; the button shows the runs left today for both kinds together. | unit `tests/test_newsletter_schedule.py`, the unit test that reads the workflow file, and `web/tests/newsletter-generate.test.ts` (SPEC-0019's files, extended) |
| AC-2011 | Given the first real weekly run on live, started by hand after the build, Then the run is green, its public log shows counts only, the issue appears as a draft; the plan records the run's real use next to §7's estimate (as SPEC-0019 AC-1914 does), and if it is over the threshold of §9 the candidates or the characters per post are lowered before the next run; the owner checks every figure of "The week in the markets" against the site's own pages and opens every source link. | You compare the letter's figures with Markets → Overview and open each link. | the run's log; a dated line in the plan; the owner's word |
| AC-2012 | Given the first real issue, When the owner has sent corrections, Then the plan lists each correction with what was changed, a second issue is written, and the owner's word on it is recorded; the plan is not marked done before that. | You send your corrections once and see them in the next letter. | the plan's task list and its deviations; the owner's word, recorded in `progress.md` |
| AC-2013 | Given a database that holds a fixture portfolio, a run that writes a good issue and a run the guard refuses because the writer wrote about "your portfolio", When the issue and the refused record are stored, Then the job made no read of any object in schema `portfolio` but the tracked symbols it reads today; no stored issue, "Not in this issue" line, "Could not be read" line, refused record's reason, writer's file or log line holds a ticker or a holding's name from the fixture or either of its two percentages — each reason is one of a fixed set of texts; and the page's fixed lines for "no flagged portfolio" and "closes missing" name no holding. | You see a plain reason, never one of your holdings, in those lines. | unit `tests/test_weekly_facts.py` "no holding in a reason" (every fixture ticker and name searched for in every stored text and in the captured log); unit `tests/test_weekly_guard.py` "refused record names no holding" |
| AC-2014 | Given the trial's week, 2026-12-12 to 2026-12-18, When the facts are built once from the real stored closes on live after the build, Then the result is recorded in the plan next to the trial's figures — SPY's three closes and the two percentages as stored, and every series named that had no value — and any difference from the trial text is stated, not corrected by hand. | You are shown the trial's figures beside the database's for the same week. | one hand-started run on live (facts only, no writer call); a dated line in the plan; counts only in the public log |
| AC-2015 | Given the three feeds of REQ-2011 as recorded answers, When the feeds job runs, Then their items are stored with region `ai`, owner-only, title, link, source, category and date only, the newest 20 of each; a viewer's read returns none; NVIDIA's items that fail the AI keyword rule are not shown on News → AI; and each of the five companies' sources carries its "may be given to the writer" mark as REQ-2011 states it. After the merge, the next feeds run on live stores items of all three, checked by a read-only count. | You see Google's, Mistral's and NVIDIA's own posts on News → AI. | unit `tests/test_feeds.py` (extended, on recorded feed answers); database tests in `tests/db/`; the feeds run's log (counts only) |
| AC-2016 | SPEC-0019's AC-1918 holds for this kind: given an own post and a pasted text that each hold a line written for machines, and a recorded writer answer that obeys it by adding a link or a figure that stands in no source of that item, When the guard runs, Then the answer is refused with the rule named; a figure that stands in the injected line of that item's own source passes the digit check — the known limit SPEC-0019 §8 states. | Not visible on screen — a test proves it. | unit `tests/test_weekly_guard.py` "an instruction inside a source" |
| AC-2017 | Given the scheduler's entries and the workflow file after the build, Then one scheduler entry starts the newsletter workflow with the kind "weekly" at 05:30 UTC on Saturdays, and the workflow holds backup schedule entries for that kind at 07:30 and 09:30 UTC on Saturdays; and given a fixture week with 30 Radar items, 60 market headlines and 10 own posts of one company, When the candidates are built, Then the writer's files hold the 20 newest Radar titles, the 40 newest headlines whose source may be given to the writer, and 4 posts of that company, each with an id. | On Saturday at 09:30 Tbilisi a new draft is there. | a database test that reads the scheduler's entry; the unit test that reads the workflow file; unit `tests/test_weekly_facts.py` "candidate caps" |
| AC-2018 | Given a stored good issue with one paragraph citing a Radar item, one citing a release figure, one citing a market headline and one citing nothing, When the source lines are rendered — on the page and in the print — Then the headline's line reads "Source: <publisher>, <date> — secondary source" with its link, the Radar item's and the release's lines carry their name, date and link and no label, and the fourth paragraph has no source line; no source line comes from the writer's text. | You see "secondary source" next to a newspaper's headline and never next to an institution's own release. | unit `tests/test_weekly_render.py` "source lines"; e2e `newsletters.spec.ts` "the weekly issue page" |

## 6. Success measures and evals

The owner was not asked "how will we know it works?" in the chat (the owner asked for no questions on this batch);
these are Claude's proposal (**hypothesis**) and are approved or changed with the spec.

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-001 | Figures and dates in a stored weekly issue that are not among the facts the code built, and links that are not a stored item's or the owner's | 0 — the guard refuses otherwise | the guard on every run; `tests/test_weekly_guard.py` in the `unit` gate | Every run; every change |
| M-002 | In a weekly issue, in the writer's file or in a reason line: a holding's name or ticker, or an amount of money, quantity or price about the owner's portfolio; and any amount of money in Part one. (An amount inside an AI item is allowed only when it is in that post's text, and is counted under M-001.) | 0 | AC-2003, AC-2005, AC-2013 in the `unit` gate | Every change |
| M-003 | The owner's check of the AI part: items the owner would not have put in a weekly letter, and items whose "What is practical" line says something the post does not support | at most 1 item in the first three issues together | the owner's word, recorded in `progress.md`; the three issues' shortlists are kept with them | The first three real issues |
| M-004 | The owner's check of the causes: sentences whose cited source, when opened, does not say what the sentence says; and causes that cite a headline although a primary source of the week's candidates supports them | 0 in the first three issues | the owner's word, recorded in `progress.md` | The first three real issues; then on request |

M-003 is where REQ-2006's shortlist rule is proven or corrected; if it fails, the rule or the candidate sources are
changed and it is measured again on the next three issues — the threshold is not lowered. The level-2 gate
`evals-grounding` stays as it is until the owner's yes at stage 4.

## 7. Non-functional requirements

- **The day and the time — Saturday 05:30 UTC, 09:30 in Tbilisi (owner, 2026-12-22). What it rests on, each read in
  the repository:**
  1. *The week's prices are in.* US markets close at 21:00 UTC on Friday; a US ticker's close may be stored from
     22:00 UTC; the prices run starts at 22:30 UTC and its backup at 23:10 (evidence §4). So Friday's closes are
     stored about six hours before the letter is written.
  2. *The week's news is in.* The feeds run at minute 5 of every even hour; the 04:05 UTC run brings the last
     headlines and posts of Friday (US time) before 05:30.
  3. *Other writers.* The Digest runs at 03:30 UTC with its backup at 04:10 (`.github/workflows/digest.yml`, writer
     group `digest-writer`). The monthly Regulatory issue is started at 04:30 UTC on the 3rd (next Saturdays that
     are a 3rd: 3 April and 3 July 2027). SPEC-0019 REQ-1903 puts the newsletter's writer job of every kind in one
     concurrency group "as the Digest's is" and does not say whether it is the Digest's own group; the name is
     SPEC-0019's to settle in its plan. The Weekly's rule holds either way: whichever writer the 05:30 start meets —
     the monthly run, or a late Digest if the group is shared — it is GitHub's one pending run, and a lost start is
     written by the weekly's backups at 07:30 and 09:30 UTC (REQ-2009).
  4. *Friday's VIX and yields come from FRED,* and when FRED posts a Friday's values was not measured (§10). If they
     are not stored at 05:30 UTC the letter says "Not in this issue" for each and is written without them.
- **Use of the Claude subscription (no API key) — an estimate.** One issue is one writer run and at most one retry.
  Input to the writer, a usual scheduled run: 8 own posts, each a page cut to 8,000 characters (five of the six
  posts measured on 2026-12-22 were longer, so the cut is the usual case) — 64,000 characters; 60 titles for causes
  (20 Radar, 40 headlines) at about 150 characters with their names and dates — 9,000; the market facts — about
  4,000; nothing about the portfolio. Together about 77,000 characters; at roughly 4 characters a token (a
  rule of thumb, not measured here) about 19,250 tokens, plus about 2,000 for the instructions and under 1,500 for
  the answer: about **23,000 tokens** for a usual scheduled issue. The most a run can be given: 8 posts and 5
  owner's links, each at SPEC-0019's limit of 16,000 characters for a candidate (REQ-1907 — reached only when a post
  links a document that is read, or text is pasted near its limit) — 13 × 16,000 + 13,000 = 221,000 characters,
  about 55,250 tokens, 58,750 with instructions and answer, and 2 × 58,750 = 117,500 with a retry. A month has 4 or
  5 Saturdays: about 5 × 23,000 = 115,000 tokens a month without retries. The title counts, the size of the facts
  and how the subscription counts repeated reading steps are estimates; the first live run's real use is recorded
  (AC-2011).
- **Limits.** SPEC-0019's, counted over both kinds (REQ-1914); why they are shared, and the owner's point to
  confirm, is §9, 3.
- **Time.** Reading at most 13 posts one at a time with pauses, then the writer: expected under 10 minutes (not
  measured); the stop SPEC-0019 §7 gives its workflow applies to this kind too.
- **Cost.** No new paid service and no new package.
- **Privacy and security.** A weekly issue draws on sources that may not be shared (Yahoo prices, Finnhub
  headlines — [[news-and-radar-sources]]), and its page shows the owner's portfolio as two percentages. It is
  therefore owner-only for good, by SPEC-0019's table rules (REQ-1902), and can never be made visible to a viewer by
  a setting. Nothing about the portfolio — no holding and neither percentage — reaches the job's files, the writer
  (Claude, through the owner's subscription) or the log; the two figures live in an owner-only row and on the
  owner's page (ADR-0107). The writer's files are removed from the runner
  when the run ends, as the Digest's facts are. Text of a post, a headline or a pasted text is outside text:
  material, never an instruction; the writer has no web, shell or write tool (AC-2016). How long the owner's links
  and pasted texts are kept is SPEC-0019's open point (§9 there) and applies to this kind as it is decided there.
- **Politeness.** At most 13 candidates a run, one request at a time, at most 4 per company's site plus the owner's
  links, with the job's generic User-Agent (SPEC-0019 REQ-1907).
- **Language.** English throughout; en-US dates and numbers; no Georgian text is produced (L-006 does not arise).
- **Accessibility and phone.** As SPEC-0019 §7: readable at 375 px, light and dark, links at least 44 px high on a
  phone.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| The portfolio sentence is written by code and the writer knows nothing of the portfolio (ADR-0107) — a departure from the owner's words | The letter cannot relate the week's markets to the portfolio's result | Said in §1 and first in §9; the alternative that gives the writer the two figures is in the ADR with its price: a scheduled letter almost never has the section |
| The two figures are computed when the issue is first opened, not when it is written | A lot corrected in between changes what the letter shows | The day computed is shown; once saved the figures do not change |
| Whether a primary source "exists" for a cause is the writer's judgement; code holds only to one source, the publisher's name and the label | A headline is cited where an institution's own release would have served | The label is always shown; M-004 counts such cases in the first three issues; the writer's instructions put primary sources first |
| A cause rests on a title — a Radar item's or a headline's; the document itself is not read | The sentence can say more than the source does | One cited item per cause, shown with its name and date; a number in the sentence must be in the title or the facts; a headline's cause is worded as the publisher's account; the owner opens the links of the first three issues (M-004) |
| "What is practical" is judgement no code can prove | A line can be accurate and useless, or reach beyond the post | Its numbers and dates are guarded like the sentences; it may hold no advice to buy or sell; M-003; the owner's corrections (REQ-2010) |
| A word list hits an innocent sentence ("the exit of a chief executive", "worth noting") | A good issue is refused | Whole-word matching, one retry before refusing, the innocent cases of AC-2005, and the lists as data the first real issues correct |
| The terms were read by pattern on one day, by an agent and not a lawyer; two of them (OpenAI, NVIDIA) can be read two ways | A source is given to the writer that should not be, or withheld without need | The wording is quoted in the evidence file; the mark is one setting per source; every mark is a proposal until the owner has chosen (§9, 2) |
| With OpenAI withheld, the AI part leans on Google's two sources, Mistral and NVIDIA; Anthropic, Microsoft and Meta have no feed | A thin or one-sided AI part | The owner's links with pasted text; at most 4 candidates per company; the letter says what was not summarised |
| A company's post is its own account of itself | The AI part can read like announcements | The writer's instructions ask for what changed and what to try, not praise; the item says whose account it is by its link |
| A site blocks GitHub's runners though it answered here | More under "Could not be read"; a thin AI part | The issue says what could not be read; AC-2011's live run shows the real share |
| FRED's Friday values of VIX or the yields are not stored by Saturday 05:30 UTC | "Not in this issue: VIX" in every letter | The missing figure is named, never guessed; if it happens every week, moving the slot is the owner's new decision |
| A figure the trial used is not stored (the S&P 500's level, gold and oil prices) | The letter speaks of funds, which reads less naturally | The registry's own names are used ("S&P 500 (SPY)"); adding a series is a separate change |
| Decided by Claude (**hypothesis**): the title is English | The owner asked for a Georgian title on the Regulatory newsletter | D-099 says "English"; the title pattern is set per kind (SPEC-0019 REQ-1911), so a Georgian one is one line to change |
| Decided by Claude (**hypothesis**): at most 8 own posts and 4 per company; 20 Radar and 40 headline titles for causes; 750 words at most; the tenth-of-the-portfolio rule of REQ-2004 | Too tight or too loose in real use | Each is one number in one place; the first live run and the owner's corrections set them |

## 9. Open questions

Each with the default that is built if the owner says nothing.

- **1. The portfolio section: a line by code in every letter, or the two figures to the writer in almost none of
  the scheduled ones.** The owner's words are "the writer gets only my portfolio's and the benchmark's return in
  percent". (i) **Default, recommended by ADR-0107:** the two figures are computed in the owner's session when the
  issue is first opened and shown by code; every letter has the section; the writer and the job get nothing of the
  portfolio; ADR-0102 is untouched. It departs from the owner's words in that the writer does not get the figures.
  (ii) The owner's words exactly: the site saves the figures and the job gives them to the writer — but only the
  owner's session can compute them, so a scheduled letter has the section only if the owner was on the site between
  02:30 and 09:30 on Saturday morning, Tbilisi time, which is almost never; a generated letter always can. It also
  needs a new ADR restating ADR-0102 with the job's one added reading. The owner chooses by accepting ADR-0107 or
  rejecting it with "(ii)".
- **2. The sources' marks — above all OpenAI's and NVIDIA's, whose terms can be read two ways.** Every mark of
  REQ-2011 is the agent's reading and the owner's to set. OpenAI's Terms of Use
  count its websites among its "Services" and forbid to "Automatically or programmatically extract data"; its robots
  file allows every agent. NVIDIA's terms of service forbid automatic programs that obtain material "through any
  means not purposely made available through the Site"; its blog's robots file says "ai-input=yes". **Default:
  OpenAI — not given to the writer** (title and link, "Not summarised: the source's terms do not allow it"; an
  OpenAI story enters a letter when the owner adds its link and pastes its text); **NVIDIA — given to the writer**,
  on the blog's own statement. The owner may set any mark the other way.
- **3. Three presses a day for two kinds.** SPEC-0019 keeps one count over all kinds: 3 generated runs a Tbilisi
  day, 30 minutes apart, scheduled runs outside the count. With a weekly and a monthly kind, a day on which the
  owner regenerates both shares those 3. **Default: shared, as SPEC-0019 says** — both kinds draw on one
  subscription allowance and one workflow, and one count is simpler and safer than two. The owner may ask for a
  separate count per kind; that is a change to SPEC-0019 REQ-1914.
- **4. How much of the subscription one weekly issue may use before the run is made smaller** (AC-2011).
  **Proposed: 120,000 tokens for a whole run**, writer and retry together — the estimate's largest run with a retry,
  117,500 (§7), rounded up; a usual run is about 23,000. As in SPEC-0019 §9, the number sits above the estimated
  maximum on purpose: it triggers only if the estimate is wrong.

## 10. What was verified on 2026-12-22, and what was not

Details and every address: [the evidence file](evidence/2026-12-22-weekly-letter-probe.md).

**Which feeds of AI companies' own posts are stored today: two.** OpenAI and Google DeepMind (`ingest/feeds.py`;
[[ai-news-sources]]). Both answered on 2026-12-22: OpenAI's feed held 22 posts of the trial week, DeepMind's 5. The
other three stored AI sources are outlets.

**The three feeds the owner decided to add answered twice on 2026-12-22** (evidence §1, §6): Google's blog, AI
section — 20 items, newest 2026-12-21, 9 in the trial week; Mistral — 100 items, newest 2026-12-17, 1 in the trial
week; NVIDIA — 18 items, newest 2026-12-17, 2 in the trial week. Hugging Face's and Amazon's feeds also answered and
are not added. Did not answer as a feed: **Anthropic** (three addresses, 404), Microsoft's AI blog (410), Meta AI (a
web page), Meta's newsroom AI category (404), xAI (404).

**The terms, read on 2026-12-22** (evidence §6, with the wording quoted and each page's address):

| Source | Storing a title and a link, shown with a link | Giving a post's text to the AI writer |
|---|---|---|
| Google's blog, Google DeepMind | not forbidden (Google Terms of Service, effective July 30, 2026) | not named; automated access is forbidden only "in violation of the machine-readable instructions", and neither robots file disallows the posts |
| Mistral | silent — no terms for the website's content were found, only a legal notice and the products' terms | silent; the robots file allows every agent |
| NVIDIA | not forbidden — the feed is offered by the site; the use is personal | two readings: section 3.2 (f) of its terms of service restricts automatic programs; the blog's robots file says "ai-input=yes" |
| OpenAI | not named; the feed is published for feed readers | the wording can be read to forbid it: "Automatically or programmatically extract data", with websites among the "Services" |

**A company's post can be read by a script** — the newest post of each of six companies answered 200 with 6,000 to
31,000 characters of main text, measured roughly (evidence §2).

**A title rule does not find the important posts** (evidence §3) — which is why the code only removes and caps and
the writer chooses from the text.

**What is and is not stored** for the market section, the causes and the portfolio, who may read the portfolio
tables, and where the return is computed, was read in the code and the migrations (evidence §4; ADR-0107).

**The schedule facts** behind §7 were read in the migrations, the workflows and `ingest/` (evidence §4).

**Not verified:**

- Anything in the database: how many market headlines, Radar items and own posts a real week holds; since when AI
  items are stored, so which past weeks Generate can offer; whether the stored category of an OpenAI item is its
  feed's own.
- When FRED posts a Friday's VIX and Treasury yields, so whether they are stored by Saturday 05:30 UTC.
- Whether the companies' feeds and posts answer GitHub's runners as they answered the owner's machine.
- Whether SPEC-0019's reading step reads these posts as well as the rough measure suggests — it is not built yet.
- The terms beyond the clauses quoted: no lawyer read them; the documents inside Mistral's Legal Center were not
  opened; whether NVIDIA's terms of service name its blog was not found; which terms page deepmind.google itself
  links was not found (the domain file records Google's). The terms of the publishers behind Finnhub's headlines,
  as they apply to citing a headline in an owner-only letter, were not read here — the Digest already scores those
  headlines ([[news-and-radar-sources]]).
- How many NVIDIA items pass the AI keyword rule.
- The customer-story rule and the "1 to 4 items" choice on any week but the one tried (M-003).
- The size of the market facts and of the cause titles, and the token figures of §7 — estimates.
- That the site's save step gives the pages' own figures (AC-2003) — nothing was computed in this session.
- Which concurrency group SPEC-0019's writer job will use (§7, 3).
- The trial's SPY closes (705.29, 688.57, 727.39) against the database; the percentages in AC-2002 are arithmetic on
  them.
- That GitHub holds a second run of a concurrency group as pending — SPEC-0019 quotes its documentation; not tried.

## 11. Intent lines this touches

`intent.md` is accepted and is not edited by this spec. The lines below would need the owner's change (`/intent`,
then `/approve intent`); each is quoted with its line number in intent 0.7.

| Line | Text today | Proposed change |
|---|---|---|
| 98 | "- **შემდეგ:** challenger benchmarks (TradingAgents, AI Hedge Fund, damodaranbot.com — forward-only შედარება), ETF Lens, Georgia მოდული, ქართული ბანკების peer პანელი, weekly brief, stress tests." | Take "weekly brief" out of this list of later work, and add to §1 a scope "Weekly letter — **owner**, 2026-12-21 and 2026-12-22": a letter every Saturday at 09:30 Tbilisi for the week before, in two parts (Investment, AI), owner only, a draft on the site at Markets → Weekly, nothing sent; the portfolio as two percentages with no holding named; one system with the Regulatory Newsletter; built only after its spec and plan are approved. |
| 176 | "1. **Phase 1 — what stays under Markets.** (Rec.: Overview, News, the Regulatory Radar and the Digest stay under Markets unchanged; only US Economy and Georgia move.)" | Markets has the tabs Overview, Digest and Weekly (owner, 2026-12-22). The menu as a whole is SPEC-0018 step A's change to this line; this spec adds only the Weekly tab. |
| 180 | "5. **Phase 1 — the order in the top navigation, also on a phone.** (Rec.: Today · Markets · Economy · Portfolio.)" | "Markets · Economy · News · Regulatory · Portfolio" (owner, 2026-12-22) — written by SPEC-0018 step A; named here because this spec's place depends on it. |
| §2, after G12 (line 75) | no goal covers a letter's figures | A new goal, for example **G14**: "Every figure in a Weekly letter equals the stored figure it was written from; no holding and no amount of money about the owner's portfolio appears in it; every cause links to a stored source, a secondary one labelled as such; and every AI item links to the company's own post" — measured by the guard's tests on recorded cases. (SPEC-0019 proposes G13 for the Regulatory newsletter; the owner may prefer one goal worded for both kinds.) |

Not proposed for change, only noted: lines 54 and 99 (the Regulatory Newsletter "not started") are SPEC-0019's to
propose, and this spec depends on that change; lines 83 and 139 (the product is English) are kept — the Weekly's
title is English; line 134 (monthly runtime cost ≈ $0) — no paid service is added; line 135 (the Claude Pro limit)
— §7 gives the expected use; line 72 (G9) is kept — a viewer reads nothing of a weekly issue or of the saved
returns. Intent §3 (who sees what) and §6 (how we build) need no change.

Outside intent, an accepted decision this spec touches: **ADR-0102 decision 1** — "The daily job reads only the view
`portfolio.tracked_symbols` (ticker names, nothing else)". As [[ADR-0107-percent-only-weekly-portfolio-return]]
(proposed) recommends, the job gains no reading and ADR-0102 stands unchanged, decision 4 included. Only its first
alternative (§9, 1, (ii)) would supersede decision 1 in part, by a new ADR. REQ-2004 is built only after the owner
decides ADR-0107.

**No intent line on sending portfolio data to an outside model was found.** Searched on 2026-12-22 in `intent.md`
of this branch, case ignored, for "portfolio", "holding" and "პორტფელ": three lines matched — 24 (the architecture
of later phases), 93 (phase 4, Portfolio/WM Analytics) and 180 (the menu order) — and none speaks of it. The rule
"nothing of the portfolio reaches the AI" therefore rests on ADR-0102 and on the goal proposed above, not on a line
of intent today.

## 12. One system, two places — what is reused from SPEC-0019, and what it still must allow

**Reused as SPEC-0019 builds it** (its §12 names the same six): the page frame, mounted here at Markets → Weekly;
the one storage; the Generate mechanism with its shared form, limits and refusal while a run is running or waiting;
the schedule route with two backups per kind; the reading step with its bounds, the "Could not be read" block, the
owner's links with pasted text and the per-source mark "may be given to the writer"; the writer's route and the
guard's frame, with the check of an instruction inside a source (AC-1918).

**What the Weekly adds as its kind's own:** its place (REQ-2001), its form (REQ-2002), its facts (REQ-2003,
REQ-2004), its candidates (REQ-2005, REQ-2006), its rules in the guard (REQ-2007), its thin-week rules (REQ-2008),
its slot (REQ-2009) and three feeds (REQ-2011).

**What SPEC-0019 still must allow: one wording, and one name to settle.** (a) REQ-1908 lists "Could not be read"
entries "highest points first"; points are the regulatory kind's own, so the order must be the kind's — the Weekly
lists them newest first. Until SPEC-0019 says so, this is the first deviation recorded when this spec is planned.
(b) The name of the writer's concurrency group (§7, 3). Everything else is in it: each of the eight changes this section asked for was checked against
SPEC-0019 as rewritten and reviewed on 2026-12-22, and each is in it: the reading step, the "Could not be read"
block, the per-item checks and the owner's links for any kind (REQ-1907, REQ-1908, REQ-1910, REQ-1913); a
scheduled run of any kind outside the count, limits over all kinds, the threshold per kind (REQ-1914); a News item's
link and the facts of a kind with figures in the storage (REQ-1902); "already written" per kind and one writer at a
time (REQ-1903); one "runs left today" number (REQ-1914); the title pattern and its language per kind (REQ-1911);
the print size as the regulatory kind's own (REQ-1912). On the two points SPEC-0019 took differently, this spec
follows it: the place where Generate is opened sets the kind, and each kind is listed at its own place from the one
storage.

## Change history

- 2026-12-22 — first version, from D-099 (owner, 2026-12-21), the trial issue of 2026-12-19, the owner's message of
  2026-12-22 and the requests recorded in the evidence file; then two review rounds (needs-changes; 6 and 5
  findings, fixed, not re-reviewed). What they fixed and still stands: the money rule and M-002; the two word lists
  as data; a number in a cause sentence; an item without "What is practical" after the retry refuses the issue;
  AC-2002's figures labelled synthetic and AC-2014 on the real closes; holdings kept out of every reason line and
  refused record (AC-2013).

### Changes on 2026-12-22 (second round of the owner's decisions)

Not reviewed yet. What each decision replaced was removed, not struck through.

1. **Place.** Markets → Weekly at `/markets/weekly`, owner only (REQ-2001, AC-2001); the menu is SPEC-0018 step A's.
   Removed: the shared "Newsletters" list with a kind column, and the Generate form's choice of kind.
2. **Portfolio: answer (a).** Two percentages and their difference, no holding (REQ-2004, REQ-2007, AC-2003,
   AC-2004, AC-2013); ADR-0107 written (proposed), and after the review it recommends a line by code with nothing
   given to the writer — the owner's choice, §9, 1. Removed: "off until the owner answers", the three answers, the
   top-three contributors and every text that gave the writer a ticker or a name.
3. **Causes.** Primary first; else one stored headline as the publisher's account, labelled "secondary source" by
   code (REQ-2005, REQ-2007, AC-2005, M-004). Removed: the open question and "a headline is never a cause".
4. **The week ahead** is left out by the owner's decision (§3, AC-2007). Removed: the open question and the
   consequence about departing from the trial.
5. **AI feeds.** Google's blog, Mistral and NVIDIA are added; the terms of all five companies' sources were read
   and each source has its "may be given to the writer" mark (REQ-2011, REQ-2006, AC-2008, AC-2015, §10, evidence
   §6). New open question: OpenAI's and NVIDIA's terms (§9, 2). Removed: "a separate small change after the owner's
   yes".
6. **Saturday 09:30 Tbilisi** is decided (REQ-2009, §7). Removed: the Sunday alternative.
7. **Aligned with SPEC-0019 as reviewed** (commit `1dae850`): Generate is refused while a run is running or
   waiting, two backups write a lost scheduled issue, nothing waits in a queue (REQ-2009, AC-2010); the shared form
   with pasted text (REQ-2006, REQ-2009); the injected-instruction check (AC-2016); retention follows SPEC-0019's
   open point (§7). The use estimate follows its 16,000-character limit; proposed threshold 120,000, up from 70,000
   (§7, §9, 4).
8. **§12** — one wording and one name remain for SPEC-0019. **§11** — lines 176 and 180 added; line 98 and the
   goal reworded.

### After the spec review of the rewrite (2026-12-22; one round, 12 findings, not re-reviewed)

The week is finished once Friday's closes are stored, in the spec and the ADR alike (REQ-2003); the portfolio
choice re-weighed — ADR-0107 now recommends a line by code in every letter with nothing given to the writer, names
its departure from the owner's words, keeps the saved-row option with its price, and the choice is first in §1 and
§9 (REQ-2004, AC-2003, AC-2004, AC-2013); with that the job gains no reading, ADR-0102 is untouched and the guard
needs no list of holdings — the claim about registry names is gone (the grant exists:
`supabase/migrations/20261128000200_core_and_markets.sql` lines 174 and 192, no longer relied on); the sources'
marks are worded as the agent's readings, the departure from the trial is in §1, DeepMind's mark says what it
rests on (REQ-2011, §9, 2); the label's rendering is tested, not a writer's fault (AC-2018); the causal list is the
Digest's and a cause is cited by id (REQ-2005, REQ-2007); whole-word matching, innocent cases and one retry for the
two word lists (REQ-2007, AC-2005); the "Could not be read" order and the concurrency group's name (§12, §7); 1 to
4 AI items (REQ-2002, REQ-2006); the 05:30 start entry and the candidate caps (AC-2017); the ADR says a saved row
is never changed or deleted; the two Georgian series named (REQ-2003); the intent search (§11).
