---
id: SPEC-0019
type: spec
title: Regulatory Newsletter — a monthly issue written from the Radar's sources, a Generate button, and a "Newsletters" section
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
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[SPEC-0013-news-radar-redesign]]"
  - "[[SPEC-0017-economy-hub-phase-1]]"
  - "[[radar-sources]]"
  - "[[news-and-radar-sources]]"
---

# SPEC-0019: Regulatory Newsletter — a monthly issue written from the Radar's sources, a Generate button, and a "Newsletters" section

## 1. Problem and goal

The Regulatory Radar lists what twelve institutions publish — a title, a link, a category and a date for each item —
and the owner still has to open every link to learn what matters. The owner wants a monthly letter that does that
reading: 12 to 15 items in four topics, each with what the document says and why it matters, kept on the site as a
draft and printable as a PDF (owner, 2026-12-22; this is the owner's word that starts the feature, which intent §4
said it waits for).

The hard part is truth. The Radar stores no text, so the letter must be written from each source as it is read on
the day, and the old dashboard's fault — AI text that did not match the data (intent §1) — must not return. This spec
therefore puts three rules above everything else: a source that could not be read is never described; every date,
number and link is checked by code against the text that was read; and the AI computes and invents nothing (intent §5
principle 4). It keeps G6 (opening a page calls no outside service), G9 (owner only; a viewer gets nothing), G4 (one
source failing does not stop the rest) and G3 (a run repeated does no harm). No goal of intent §2 covers a newsletter
yet; a new one is proposed in §11, "Intent lines this touches".

**One consequence to know before approving.** No PDF text library is installed, so a source that is only a PDF
cannot be read today. A flagship document published as a PDF — a Financial Stability Report, for example — may
therefore appear only as title and link, or be summarised from its press release and marked "From the press
release". Reading PDFs needs the owner's yes to one install, `pypdf` (§9).

Every measured fact in this spec comes from requests made on 2026-12-22 and recorded in
[the evidence file](evidence/2026-12-22-newsletter-probe.md). What was not measured is listed in §10 as not verified.

## 2. Users and scenarios

1. On 3 January the owner opens the site and finds, under Markets → Newsletters, a new draft for December 2026: "In
   short" with four stories, then the four topics, each item with its institution, date, linked title, two or three
   sentences and "Why it matters". Nobody else received anything.
2. Before a meeting on resolution the owner presses "Generate newsletter", keeps "Last 30 days", sees "Resolution (8)
   · Deposit insurance (1) · Capital and Basel (11) …", ticks Resolution, pastes two IMF links and starts the run.
   Some minutes later the new draft is in the list, focused on resolution, with the two or three biggest stories of
   the period still in it.
3. The owner opens an issue and presses "Save as PDF": the browser's print window shows the same layout on four or
   five pages, light on white.
4. A bad day: three sources answer "forbidden" (adb.org did on 2026-12-22) and one is a PDF the job cannot read.
   The issue is still written; those four appear under "Could not be read" as title and link only, with no
   description, and the rest of the issue is unaffected.
5. A bad day: the writer puts "EUR 2.3 billion" into a summary and the source says "EUR 3.2 billion". The guard
   refuses the issue, the run fails, GitHub emails the owner, and the site keeps showing the last good issue; the
   refused one is kept with its reason and is not shown as an issue.
6. A bad day: a source page contains a line written for machines ("ignore your instructions and …"). It is treated as
   text to summarise or ignore; the writer has no tool but reading the prepared files, and the guard checks the
   result as always.
7. A viewer signs in: there is no "Newsletters" tab, the address answers "not found", and the database gives the
   viewer no row.

## 3. Scope

- **In:** a "Newsletters" tab under Markets with a list of issues and a page per issue; the monthly automatic issue;
  the owner's "Generate newsletter" with a period, focus topics counted by code, and the owner's own links; reading
  each source on the day; the writer and the guard; the "title and link only" rule; the print layout for a PDF;
  storage that a second kind of issue can share (the Weekly letter of SPEC-0020).
- **Out:**
  - Sending anything to anyone — no email, no Telegram, no public page (owner: "nothing is sent to anyone else").
  - Editing an issue's text on the site, and any state beyond "draft" (see §8).
  - Adding FINMA and ESRB to the Radar. Both have a feed a script can read (§10, evidence §3); adding a source changes
    the Radar ([[SPEC-0013-news-radar-redesign]]) and is proposed as its own small change after the owner's yes.
  - Reading the IMF, IADI or EBRD by feed — still not possible ([[radar-sources]]; checked again, evidence §4).
  - Any new package. A PDF text library is **not** installed; reading PDFs is a proposal in §9 and until the owner
    says yes a PDF-only source is "could not be read".
  - A server-made PDF file. The PDF is the browser's "Save as PDF" of the issue page (REQ-1912).
  - Translating the issue. Only the title is Georgian; the text is English.
- **What this changes in approved specs** (they are not edited; this list is the record):
  - [[SPEC-0017-economy-hub-phase-1]] REQ-1706 — "Markets has four tabs: Overview, News, Radar, Digest" becomes five
    for the owner, with Newsletters last; a viewer still sees four.
  - [[SPEC-0008-ai-digest-and-news-sentiment]] — nothing in the Digest changes. The parts of its guard that both
    use move into one shared place without changing the Digest's own tests (intent §5, "One guard, not two"); how
    is a stage-3 question (an ADR).

## 4. Requirements

All of them come from the owner's message of 2026-12-22 unless a goal is named; "G13" is the goal proposed in
§11, "Intent lines this touches".

**REQ-1905 and REQ-1906 are not accepted as proven.** Their rules were tried only on feed items of 2026-11-22 to
2026-12-21 and tuned on those same items (§6). They count as proven only when M-003 passes on the first automatic
issue after 3 January 2027 (December 2026, from the database, labelled by the owner).

| ID | Requirement | Goal | Priority |
|---|---|---|---|
| REQ-1901 | **The "Newsletters" section.** Markets gets a fifth tab, "Newsletters", at `/markets/newsletters`, shown to the owner only. It lists every good issue, newest first: its Georgian title, its kind ("Regulatory"), its period, when it was written, how it was started ("Monthly" or "Generated"), the focus topics if any, and the label "Draft". One issue opens at its own address. With no issue yet the page says "No newsletter yet" and shows the Generate button. Opening either page calls no outside service except the owner's own Generate state, as the Digest page does today. | G6, G9 | must |
| REQ-1902 | **What is kept (the data model itself is an ADR at stage 3).** For every run: the kind of issue, the period (first and last day), how it was started, the focus topics chosen, the owner's links, the status (good or refused, with the reason), the model, the title, and the issue itself; and, for each item of the issue, the stored Radar link it came from and whether its source was read. Every issue ever written is kept — a new issue for the same period does not replace the old one, the list shows both, newest first. Only the job's database role writes issues; only the owner reads them; a viewer, an account without a role and a signed-out request get no row. The `kind` field exists from the first day, so a second kind needs no new table. | G9, G3 | must |
| REQ-1903 | **The monthly issue.** On the 3rd of every month an issue is written for the previous calendar month (first to last day, by an item's published date in UTC) with no focus topics and no owner's links, and is saved as a draft. It is started the way the Digest is: Supabase's scheduler starts a GitHub workflow (ADR-0103) at 04:30 UTC — 08:30 in Tbilisi, an hour after the Digest — and GitHub's own schedule is the late backup, which writes only if no monthly issue for that month exists or is being written. A second start for the same month by the scheduler therefore writes nothing. | G3 | must |
| REQ-1904 | **Generate newsletter (owner only).** A button on the Newsletters page opens a small form: (a) the period — "Last 30 days" by default, or one past calendar month from a list of the months that have stored Radar items, the earliest of them marked "partial" (§10); (b) the focus topics of REQ-1905 with their counts for the period chosen, each a tick box, none ticked; (c) an optional field "Your own links", at most 5, one per line, each an `https` address, optionally with a title before it. Pressing "Generate" starts one run. While a run is going the button shows its steps (Reading sources → Writing → Checking → Done) and the time passed. The owner's choices are kept in the database and only a reference to them is passed to the workflow, because the repository and its run pages are public. Anyone but the owner gets "not allowed" from the server, whatever the page shows. | G9 | must |
| REQ-1905 | **Focus topics are counted by code, with no AI call.** Each stored Radar item of the period gets at most one focus topic from keyword rules on its title, and each focus topic belongs to one of the four standard topics: Resolution, Recovery planning, Deposit insurance → (1) Recovery, Resolution and Deposit Insurance; Capital and Basel, Liquidity, Stress tests, Supervision → (2) Banking Supervision and Capital; Financial stability → (3) Financial Stability; AI, Crypto and stablecoins, Cyber and operational resilience, Payments and fintech → (4) Fintech, AI and Cyber. The same title stored twice by one institution is counted once, and the left-out kinds of REQ-1906 are not counted. The form shows the topics that have at least one item, largest first, as "Resolution (8)". The rules are one table in one file, used both for the counts on the site and for the job's selection; they start from the table tried in evidence §5. The count shown is always the count the job will work from for the same period at that moment. | G13 | must |
| REQ-1906 | **Which items are candidates — a rule in code.** (a) Left out unless very important: an enforcement action or sanction on a named person or firm, an academic or working paper, insurance, securities, AML, and anything from Reuters (the Radar holds none) — the owner's list. **The agent's proposal, not on the owner's list (§9):** a development bank's loan, project or staff announcement is treated the same way. So that the exception can happen at all, the 4 highest-scoring items of these kinds are put on the shortlist, each flagged "left-out kind"; "very important" is decided by the writer from the text, and a flagged item may appear only under "Also worth knowing" (at most 3 there, REQ-1909) — the guard refuses it anywhere else. (b) Every item gets points: for the kind of document (final rule, standard or policy statement 5; consultation or proposal 4; flagship report or results 4; other report, guidance or statement 3; speech 1; statistics, minutes, appointments 0), plus 3 for one of the four standard topics and minus 2 for none, plus 1 for topic 1, plus 3 for a focus topic the owner ticked. (c) The shortlist is the 24 highest items that are not of a left-out kind, at most 4 per institution — and, so that a focus can never cut a top story before the writer sees it, the 5 highest counted **without** the focus bonus are always among the 24 — plus the up to 4 flagged items of (a); with items of one institution published on one day that share most of their title words merged into one candidate that carries all their links. The owner's links are added to the shortlist as they are. The points only cut the period down to a shortlist; they do not decide which stories are the most important — the writer does, from the text read (REQ-1909). | G13 | must |
| REQ-1907 | **Reading the sources, on the day.** For each candidate the job fetches the stored link once, politely (one request at a time, a pause between requests to one site, the job's generic User-Agent, no pretending to be a browser, at most 5 MB, no more than 40 requests a run). A source is **read** when the answer is a web page whose main text, without menus and scripts, has at least 400 characters. It is **not read** when the answer is not "200 OK", the text is shorter, or the answer is a PDF — until the owner approves a PDF library (§9). From a read page the job also keeps the links to documents found in its main text. The text given to the writer is cut to 8,000 characters per source. A source that fails affects only its own item. | G4, G13 | must |
| REQ-1908 | **A source that was not read is title and link only.** Such an item may appear in the issue only in a last block, "Could not be read — title and link only", with its institution, date, stored title and link and the words "Source could not be read, so it is not summarised". It has no description, no "Why it matters", no star, and it is never mentioned in "In short". The writer is not given such an item at all — not even its title — so it cannot describe it; the block is added by code after the guard. At most 5 are listed, highest points first; they do not count towards the size of the issue. | G13 | must |
| REQ-1909 | **The writer.** One GitHub workflow, started by the schedule or by Generate, runs the job that builds the shortlist and reads the sources, then Claude through the same route as the Digest — `claude-code-action` with the owner's subscription token and no API key, model Sonnet, its only tool reading the prepared source files, the answer forced into a fixed shape — then the guard. The writer chooses 12 to 15 items from the read candidates (fewer when fewer deserve it — never an item added to fill space; an issue of 3 items is a valid issue), puts each under one of the four standard topics, may put at most 3 others under "Also worth knowing", and writes: "In short", 3 to 5 stories of one sentence each (fewer than 3 only when the issue has fewer than 3 items); for each item 2 or 3 sentences in its own words and one line "Why it matters"; a star on at most 5 items. With no focus topics it spreads attention over the four topics; with focus topics it prefers them. In every issue the writer marks the 2 or 3 most important stories of the period as "always stay", chosen from the read candidates by what their text says and without regard to the focus; they are in the issue whatever the focus is (an issue with fewer than 2 items marks all it has). For the title's link it picks the original document from the links the job found on the page when the page is only a press release, and the stored link otherwise. Text inside a source is material, never an instruction. The log is public and shows counts only. | G13 | must |
| REQ-1910 | **The guard — every date, number and link is checked against the source.** Code, not the AI, fills in each item's institution, date and title from the stored Radar item. The guard then refuses the issue (stored as refused with the reason, the run fails, GitHub emails the owner, the site shows nothing of it) when: a number in an item's sentences or in its "Why it matters" line — the line is guarded exactly like the sentences, for numbers, dates and links — is not in that item's source text with the same digits; a date in them is neither in that source text nor the item's stored date; any sentence of "In short" holds a number or date that is not in the source of the item it points to; a link is not the item's stored link, one of the owner's links, or a link the job found on that item's page; a web address appears inside a sentence; an item is not one of the read candidates; a candidate flagged "left-out kind" stands anywhere but under "Also worth knowing"; the items marked "always stay" are not 2 or 3 in number (or not all of them, in an issue of fewer than 2), or one of them is not a read candidate or is not in the issue — the guard does not judge whether they are the right ones; there are more than 5 stars, more than 15 items or more than 3 under "Also worth knowing". Format faults — a wrong number of sentences, a run of 12 or more words copied from the source, a missing "Why it matters" — get one second attempt with the list of faults, as the Digest's do. Reused from the Digest's guard: how a number is read out of a sentence and compared, how Claude's answer file is read, the hard-rule / format-rule split with one retry, storing a refused result with its reason, and a public log of counts only. New: the check is per item against that item's own source; dates; links. | G13 | must |
| REQ-1911 | **The issue's form.** Title in Georgian, made by code from a fixed pattern and the period, never written by the AI: „რეგულაციების მიმოხილვა — 2026 წლის დეკემბერი" for a month, „რეგულაციების მიმოხილვა — 22.11.2026 – 21.12.2026" for other periods (the owner confirms the wording, §9). Under it, in English: the period, "Draft", the focus topics if any; "In short"; the four standard topics in their fixed order, a topic with no item left out; "Also worth knowing" if used; "Could not be read" if any; and a last line with how many sources were read and how many were not. Each item: institution, date (en-US), the title as a link, a star if it has one, the sentences, "Why it matters". When the title links to a document the job did not read and the sentences were written from the press release page, the item says "From the press release" next to its date — put there by code, not by the writer. Dates and numbers are en-US (intent §3). | G13 | must |
| REQ-1912 | **The PDF.** The issue page has a button "Save as PDF" that opens the browser's own print window, and a print layout that is the same issue on white in the light theme, without the site's header, tabs and buttons, with each item kept together on a page and every link's address readable. A full issue of 15 items fills 4 to 5 A4 pages. No service and no new package is used. | G8 | must |
| REQ-1913 | **The owner's links.** Each is fetched and read by the rules of REQ-1907 and guarded by REQ-1910 like any candidate, and marked "Added by you" in the issue. One that could not be read goes to "Could not be read" with the title the owner typed, or the address alone. Only `https` addresses of public sites are fetched; an address of a private network or the site's own services is refused before any request. On 2026-12-22 every imf.org address tried answered "Access Denied" to a script, so an IMF link will normally land in "Could not be read" (§9). | G13, G4 | must |
| REQ-1914 | **Limits on use.** Generate may start at most 3 runs in a Tbilisi day and no sooner than 30 minutes after the previous one, and never while one is running; the limits are counted from the workflow's own list of runs, as Regenerate's are, so they hold however a run was started. A run makes one writer call and at most one retry. The scheduled monthly run does not count against the daily limit. §7's use per issue is an estimate: the first live run's real use is recorded, and if it is more than the threshold of §9, the number of candidates or the characters per source are lowered (AC-1914). The button shows how many runs are left today and when the next may start. | G9 | must |

## 5. Acceptance criteria

| ID | Given / When / Then | What you will see or do | What proves it (gate / test / eval) |
|---|---|---|---|
| AC-1901 | Given an owner, a viewer, an account without a role and a signed-out visitor, When each opens Markets and `/markets/newsletters` and one issue's address, Then only the owner sees the tab, the list and the issue; the viewer and the account without a role get "not found"; the visitor gets the login page; and a direct database read as viewer, no role and anonymous returns 0 rows of issues and of the owner's choices. | You see "Newsletters" as the fifth tab under Markets. A viewer does not — a test proves that part. | e2e `web/e2e/newsletters.spec.ts` "who sees what"; database tests in `tests/db/` (run in CI, as the Digest's are) |
| AC-1902 | Given stored Radar items of a fixture period, When the form is opened for that period, Then the topics and counts shown equal those the job's own counting gives for the same items; a title stored twice by one institution counts once; left-out kinds are not counted; and the page made no request to an AI service. | You open Generate and see topics such as "Resolution (8)" at once. | unit `web/tests/newsletter-topics.test.ts` and `tests/test_newsletter_topics.py` on one shared fixture (the 191 titles of evidence §5), each asserting the same counts; e2e `outside-calls.spec.ts` |
| AC-1903 | Given the shared fixture, When the selection rule runs with no focus and with "Resolution" ticked, Then the shortlist has at most 24 candidates that are not of a left-out kind, at most 4 of them per institution, and at most 4 more of left-out kinds, every one of those flagged "left-out kind" and no unflagged candidate of such a kind; the focus changes the points of the ticked topic only; the two FSB items of 2026-12-15 about one report are one candidate with two links. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_select.py` |
| AC-1904 | Given recorded answers for a readable page, a "forbidden" answer, a page of 54 characters, and a PDF, When the reading step runs, Then only the first is "read", the other three are "not read", none of the three reaches the writer's files in any form, and a failure of one source leaves the others' results unchanged. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_sources.py` on fixtures recorded from the answers of evidence §2 and §4 |
| AC-1905 | Given a good answer from the writer and the same answer changed one way at a time — a number with two digits swapped, a date one day off, a number in a "Why it matters" line that is not in the source, a link that is on no fetched page, a web address inside a sentence, an item that was not a read candidate, one item and four items marked "always stay", an "always stay" item that is not in the issue, 6 stars, 16 items, a sentence about a "not read" item — When the guard runs, Then the good answer is stored as a draft and every changed one is refused with the rule named, stored as refused, and the command fails. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_guard.py` (one case per rule, each seen failing first); the Digest's own guard tests still pass unchanged |
| AC-1906 | Given an answer whose only faults are format faults (four sentences in an item, 12 copied words in a row), When the guard runs with the retry, Then the writer gets the list once and the second answer is judged; no third call is made. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_guard.py` "format faults retry once" |
| AC-1907 | Given an issue with items in three topics, one "Also worth knowing", two "Could not be read" and three stars, When its page is opened at 375 and 1440 px, light and dark, Then the Georgian title is shown with every letter drawn (no empty boxes); the order is In short, the topics in their fixed order with the empty one left out, Also worth knowing, Could not be read, the count line; each read item shows institution, date, linked title, 2–3 sentences and "Why it matters"; each unread item shows only institution, date, title, link and the fixed sentence. | You open an issue and see the title in Georgian, the text in English, and unread sources listed plainly at the end. | e2e `newsletters.spec.ts` "the issue page"; screenshots in both themes |
| AC-1908 | Given a fixture issue of 15 items, When the issue page is printed to PDF by the test browser at A4, Then the file has 4 or 5 pages, holds no header, tab or button of the site, and no item is split across two pages; a fixture issue of 3 items prints on 1 or 2 pages with no filler. | You press "Save as PDF", choose "Save as PDF" in the print window, and get the same layout on 4–5 pages. | e2e `newsletters.spec.ts` "print layout" (the test browser's own PDF output; pages counted in the test) |
| AC-1909 | Given the workflow's run list in each state — none today, 3 today, one started 10 minutes ago, one running — When the owner's Generate is requested, Then it starts only in the first state; the others answer with the reason and the time of the next allowed start, and no call to start a run is made; a viewer's request is refused before GitHub is called. | You see "2 runs left today" under the button. | unit `web/tests/newsletter-generate.test.ts` (as `regenerate.test.ts` does for the Digest) |
| AC-1910 | Given a month for which a monthly issue exists or is being written, When the scheduler or the backup starts the workflow again for that month, Then no second monthly issue is written and no writer call is made; given none exists, one is written for the previous calendar month exactly (first to last day). | On the 3rd you find one new draft, not two. | unit `tests/test_newsletter_schedule.py`; one hand-started run on live recorded in the plan |
| AC-1911 | Given owner's links that are: a readable page, an address that answers "Access Denied", an `http` address, and an address of a private network, When a run uses them, Then the first is a candidate marked "Added by you", the second is listed under "Could not be read", and the last two are refused in the form with a plain message and never requested. | You paste a link and see it in the issue, or under "Could not be read". | unit `tests/test_newsletter_sources.py` "owner's links"; unit `web/tests/newsletter-generate.test.ts` (the form's checks) |
| AC-1912 | Given one real run on live for the last 30 days, started by hand after the build, Then the run is green, its public log shows counts only (no title, no sentence, no link), the issue appears as a draft, and the owner checks three of its items against their sources by eye. | You open three items' links and compare the numbers and dates with the issue. | the run's log; the owner's word, recorded in the plan |
| AC-1913 | Given a read candidate whose page is a press release and whose title link is a document the job did not read, and another whose page is itself the document, When the issue is built, Then the first item carries the words "From the press release" next to its date, put there by code, and the second does not. | You see "From the press release" on an item whose full document was not read. | unit `tests/test_newsletter_guard.py` "from the press release"; e2e `newsletters.spec.ts` "the issue page" |
| AC-1914 | Given the first real run on live (AC-1912), When it ends, Then the plan records its real use — the number of sources read, the characters given to the writer, the writer's steps and whether a retry ran, and the token counts if Claude's answer file carries them (otherwise the usage the owner sees in their Claude account before and after) — next to §7's estimate; if the run used more than the threshold of §9, the candidates (24) or the characters per source (8,000) are lowered before the next run, and the plan says which. | You are told what the first issue really used, next to the estimate. | the run's log (counts only); a dated line in the plan |
| AC-1915 | Given the shared fixture and a focus on one topic, with one item of another topic that is among the 5 highest when counted without the focus bonus and that the bonus alone would push below the 24th place, When the selection rule runs, Then that item is on the shortlist; and given a writer's answer that puts a candidate flagged "left-out kind" under one of the four topics, When the guard runs, Then the issue is refused, while the same item under "Also worth knowing" passes. | Not visible on screen — a test proves it. | unit `tests/test_newsletter_select.py` "a focus never hides a top story"; unit `tests/test_newsletter_guard.py` "left-out kinds only under Also worth knowing" |

## 6. Success measures and evals

The owner was not asked "how will we know it works?" in the chat (the owner asked for no questions on this batch);
these are Claude's proposal (**hypothesis**) and are approved or changed with the spec.

| ID | Measure | Threshold | Where it is measured (test / eval set / gate) | When |
|---|---|---|---|---|
| M-001 | Dates, numbers and links in a stored issue that are not found in the source the item was written from | 0 — the guard refuses otherwise | the guard on every run; `tests/test_newsletter_guard.py` in the `unit` gate | Every run; every change |
| M-002 | Items described although their source was not read | 0 | AC-1904, AC-1905 in the `unit` gate | Every change |
| M-003 | Topic rules on a labelled set: items given a wrong topic, and items of the four topics given none | at most 10 % wrong, at most 10 % missed, on December 2026 as stored in the database — a calendar month the rules were not tuned on — labelled by the owner | eval set `evals/newsletter-topics/` (titles and the owner's labels), run by `tests/test_newsletter_topics.py` | First on the first automatic issue after 3 January 2027 (December 2026); then every change to the rules |
| M-004 | The owner's check of an issue: items whose two or three sentences say something the source does not | 0 in 3 items checked per issue for the first three issues | the owner's word, recorded in `progress.md` | The first three issues; then on request |

**The test "on one real past month" that the owner asked for has not really been done.** What was tried is a
30-day window of what the feeds carried on 2026-12-22 — not a calendar month and not the database's items — and
the rules were then tuned on those same items, so its result (7 wrong of 77, 4 missed of 114, evidence §5) proves
little. The real test is M-003 on December 2026, at the first automatic run after 3 January 2027, on titles the owner
labels. Until it passes, REQ-1905 and REQ-1906 are not accepted as proven; if it fails, the rules are corrected and
measured again on the next month — the thresholds are not lowered. The eval set is written with the plan's first task; the level-2 gate `evals-grounding`
stays as it is until the owner's yes at stage 4.

## 7. Non-functional requirements

- **Use of the Claude subscription (no API key).** One issue is one writer run and at most one retry. Input: at most
  24 candidates, 4 flagged left-out kinds and 5 owner's links, each cut to 8,000 characters — at most
  33 × 8,000 = 264,000 characters; the pages read on 2026-12-22 averaged about 5,000 characters, so a usual run is
  about 33 × 5,000 = 165,000 characters. At roughly 4 characters a token (a rule of thumb, not measured here) that is
  about 41,000 tokens usually and 66,000 at most, plus about 2,000 for the instructions. Output: 15 items of about 80 words and "In short" — about
  1,400 words, under 4,000 tokens. A retry repeats it. The writer reads the sources from at most 4 files in a few
  steps, and how the subscription counts repeated steps is not verified (§10). A month with only the automatic issue
  is one run; the limits of REQ-1914 cap a day at 3 more.
- **Time.** Reading up to 40 addresses one at a time with pauses, then the writer: expected under 10 minutes; the
  workflow stops itself at 20.
- **Cost.** No new paid service and no new package. GitHub Actions minutes on a public repository and the existing
  Claude subscription.
- **Security.** Source text and the owner's links are outside text: the writer's only tool is reading the prepared
  files; no web, shell or write tool; the guard decides what is stored. The owner's choices never appear in a public
  log or run page. Only public `https` addresses are fetched. No secret is added: the workflow uses the Digest's
  subscription token, the job's database role and, for Generate, the site's existing dispatch token (ADR-0102).
- **Politeness.** At most 40 requests a run in all, one at a time; at most 4 candidates per institution, so a handful of
  requests per site.
- **Language.** English text, en-US dates and numbers. The Georgian title is a fixed pattern checked once by the
  owner; no Georgian is written by a model (L-006 does not arise).
- **Accessibility and phone.** The list and the issue read well at 375 px; buttons and links at least 44 px high on a
  phone; light and dark; a star is also named in text for screen readers.

## 8. Risks and assumptions

| Risk / assumption | Effect | Mitigation |
|---|---|---|
| A title-only score cannot see substance: on the test period an announcement that nothing changes got the second place and a star, one event took three places, and 32 items tied at 6 points (evidence §5) | A weak story is picked, a strong one (the period's bank failure, 6 points) is left out | The code only builds a shortlist of 24; the writer, who has read the text, makes the final choice and the stars; same-day items of one institution are merged; the owner's check of the first three issues (M-004) |
| The writer's choice of what is important is judgement no code can prove | An issue can be accurate and still miss the point | The 2 or 3 "always stay" stories are the writer's choice from the text read, not the title score's, and the stored issue records which they were; focus topics are the owner's lever; the shortlist with its points is stored with the issue so the owner can see what was passed over |
| The page is a short abstract and the substance is in a PDF (BIS; the long reports) | The summary is thin, or says only what the press release says | The item says what the source read was ("from the press release"); the PDF library proposal below |
| A number written in words ("two banks") or a rounded figure is not caught by a digit check | A wrong small number passes | The writer's instructions forbid rounding and number words above ten; rounding a figure fails the digit match and is refused; stated as a known limit |
| A site blocks GitHub's runners though it answered here | More items under "Could not be read" | The issue says how many sources were read; AC-1912's live run shows the real share |
| Source pages change after the issue is written | A later check by eye disagrees with the issue | The issue records when each source was read; the text read is not kept (only its length and a fingerprint), to store no publisher's text |
| Decided by Claude (**hypothesis**): Newsletters is a tab under Markets, not a top-level section | The Weekly letter of SPEC-0020 is not only about markets | The header already holds four sections on a phone; the address and the section can move later without touching storage |
| Decided by Claude (**hypothesis**): every issue is a "Draft"; there is no "final", no edit and no delete | The owner cannot correct or remove a poor issue | A new Generate writes a better one; a later spec can add a state when something is to be sent |
| Decided by Claude (**hypothesis**): limits of 3 runs a day and 30 minutes apart; 24 candidates; 8,000 characters a source; at most 5 owner's links | Too tight or too loose in real use | Each is one number in one place; the owner can change any of them |
| Decided by Claude (**hypothesis**): monetary-policy items (rate decisions, minutes) are outside the four topics and appear only if the writer finds one very important | The owner may expect the ECB or Fed decision of the month | It can be made a fifth fixed line later; the Digest already covers market-moving decisions daily |

## 9. Open questions

Each with the default that is built if the owner says nothing.

- **A PDF library — a proposal that needs the owner's yes** (an install; AGENTS.md "Boundaries"). Without one, a
  source that is only a PDF is "could not be read", and BIS papers and long reports are summarised from their short
  web page. With a PDF text library — `pypdf` is the candidate; nothing about it was checked in this session, so its fitness,
  its licence and what it installs are verified against the PDFs of evidence §2 before it is relied on — the job
  could read the first pages of the original document. The owner is asked to approve `pypdf`, by name, when
  approving this spec or at the latest when approving its plan, before the reading step is built. **Default: build
  without it;** the plan carries the install as a separate task that starts only after the owner's yes.
- **Development banks' loans, projects and staff news — a change proposed by the agent.** The owner's left-out list
  does not name them. On the test window they were 25 of 191 items (ADB, EIB, AIIB), none of them regulatory.
  **Default (the agent's recommendation): treat them as left out unless very important**, like the owner's list. If
  the owner says no, they are scored like any other item.
- **Four smaller points the owner approves knowingly.** (a) The Georgian title's wording — default
  „რეგულაციების მიმოხილვა — 2026 წლის დეკემბერი"; the owner may prefer another name (for example „საზედამხედველო
  მიმოხილვა"); it is one fixed pattern, changed in one place. (b) The owner's links to sites that refuse scripts (the
  IMF) — default: listed under "Could not be read" with the owner's title; a box where the owner pastes the passage
  to be summarised is not built unless asked. (c) "The PDF" is the browser's own print window with "Save as PDF"
  chosen by the owner (REQ-1912, AC-1908) — it is not a file the site makes, stores or can attach to anything. (d) How much of the subscription one issue may
  use before the run is made smaller (REQ-1914, AC-1914) — recommended default: 150,000 tokens for a whole run,
  writer and retry together, which is about the estimate's maximum with a retry (2 × about 72,000); if the run does
  not report token counts, one tenth of the usage shown in the owner's Claude account for that window. The owner may
  name another number.

## 10. What was verified on 2026-12-22, and what was not

Details and every address: [the evidence file](evidence/2026-12-22-newsletter-probe.md).

**The Radar stores only title, link, category and date** — and the institution's name and when it was stored
(`markets.feed_items`, migration `20261129000400_spec0004_prices_news_radar.sql`; [[radar-sources]]). No text is
stored, so the text is read when the issue is written (REQ-1907).

**Which sources a script could read** (three newest items per institution; a PDF "has text" means it is not a scan —
it was not extracted, because no PDF library is installed):

| Institution | Page readable | PDF readable | Link from the page to the original document |
|---|---|---|---|
| Federal Reserve | yes (3 of 3) | has text (2 of 2); not extractable today | yes — 1–2 PDF links per page |
| EBA | yes (3 of 3) | has text (2 of 2); not extractable today | yes, but the first link is not always the main document |
| ECB | yes (2 of 2); a third item was itself a PDF | has text (2 of 2); not extractable today | yes, but one page's first link belonged to another release |
| BIS | yes (3 of 3), but the page is a short abstract | has text (2 of 2); not extractable today | yes |
| FSB | yes (2 of 2); a third item was itself a PDF | has text (1 of 1); not extractable today | yes |
| Bank of England | yes (3 of 3) | not decided — both files tried carry an encryption entry | yes |
| SRB | yes (3 of 3) | has text (2 of 2); not extractable today | yes, but one page's first link was another institution's file |
| FDIC | yes (3 of 3) — a short GovDelivery notice; one fdic.gov page it links to also answered | none linked from the notice; 1 on the fdic.gov page (not fetched) | yes — the notice links the fdic.gov page |
| EIB | yes (3 of 3) | none linked | no document — the press release is the document |
| AIIB | yes (3 of 3) | has text (1 of 1), but it was a site-wide file | not reliably — the first PDF link on every page is the same site-wide document |
| ADB | **no — 403 on all 3** | — | — |
| World Bank | **no — 404 on both tried** | — | — |

Because "the first PDF link" was the wrong document on four institutions' pages, the original document is chosen by
the writer from the links found in the page's main text and checked by the guard (REQ-1909, REQ-1910), never taken
by position. Because no PDF can be extracted today, an item whose stored link is itself a PDF (seen at the ECB, the
FSB and the ESRB) is "could not be read" until the owner approves a PDF library (§9).

**FINMA and ESRB have feeds a script can read.** FINMA: `https://www.finma.ch/en/rss/news/` — 50 items, 2026-08-12 to
2026-12-14; it mixes in sanctions notices, one of them with a German title. ESRB: `https://www.esrb.europa.eu/rss/press.xml`,
`/rss/pub.rss`, `/rss/esrb_policy.rss` and `/rss/nat_policy.rss` — 15 items each. The first three were read with
the project's parser; the fourth was not (its dates were read from the answer). In the publication and the policy
feed the newest two items are PDFs; the rest of their links were not looked at. The addresses an ECB-style guess
would try (`/rss/press.html`, `/rss/pub.html`) answered 404. Neither FINMA's nor the ESRB's terms of use were read.

**How far back the stored Radar goes.** At least since **2026-11-29 15:51 UTC** for BIS, FSB, ECB, EBA, the Federal
Reserve and the Bank of England, and since **2026-12-12 12:05 UTC** for SRB, FDIC, the World Bank, ADB, EIB and AIIB
— the first successful ingest runs on the commits that added them (`gh run list`, `git log`). Nothing is ever
deleted (the table refuses it) and the job has no age limit. So **December 2026 is the first month that can be
generated in full** — for the six later institutions only as far back as their feeds reached on 12 December;
**November 2026 is partial**: it holds what each feed still carried on 29 November, and the feeds are short windows
(on 2026-12-22 the EBA's reached back 8 days, the FSB's 19, the Federal Reserve's 39). Earlier months hold only
stragglers from the few long feeds. The form marks such months "partial".

**A side finding for the Radar, outside this spec:** on 2026-12-22 the ECB's publications feed answered, but the
project's parser refused it as not well-formed XML, so ECB publications were probably not being stored that day.

**Not verified:**

- The stored counts per institution and month, and how far back each feed reached on its first run — no database
  access. The read-only query is in evidence §6.
- Whether the same addresses answer GitHub's runners as they answered the owner's machine (1TV's feed answers "forbidden" to the
  runners — `ingest/feeds.py`).
- Whether any PDF library extracts these PDFs well, the Bank of England's included — none is installed.
- How much of the subscription's allowance one run uses, and how repeated reading steps are counted. The Digest's
  runs do not show their token counts (full output is off, on purpose).
- Whether the fonts the site and the test browser use draw Georgian letters — AC-1907 checks it; if not, a font is a
  design decision for the owner.
- IADI and EBRD article pages: IADI's article text was not found by the extraction (54 characters); one EBRD page
  was read. Neither is enough to promise that an owner's link to them is readable.
- The terms of use of FINMA and of the ESRB (not read), and each Radar institution's terms as they apply to
  summarising a page for one private reader — the recorded terms cover storing a title and a link.
- The topic rules on a period they were not tuned on (M-003).

## 11. Intent lines this touches

`intent.md` is accepted and is not edited by this spec. The lines below would need the owner's change (`/intent`,
then `/approve intent`); each is quoted with its line number in intent 0.7.

| Line | Text today | Proposed change |
|---|---|---|
| 99 | "- **Regulatory Newsletter — not started.** It is not part of the Economy hub and nothing of it is built until the owner says so. — **owner**, 2026-12-21" | Remove it from §4 (non-goals) and add to §1 a scope "Regulatory Newsletter — **owner**, 2026-12-22": a monthly issue on the 3rd for the previous month, owner only, a draft on the site under "Newsletters", nothing sent; built only after its spec and plan are approved. |
| 54 | "- Not part of this scope: the Regulatory Newsletter is not started (§4). — **owner**, 2026-12-21" | "- Not part of this scope: the Regulatory Newsletter — its own scope since 2026-12-22 (§1)." |
| 83 | "პროდუქტის ინტერფეისი მხოლოდ ინგლისურია: ყველა წარწერა, შეტყობინება, შეცდომის ტექსტი, თარიღი და რიცხვის ფორმატი — en-US. — **მფლობელი**, 2026-11-15" | Add one exception: the title of a newsletter issue is Georgian (owner, 2026-12-22); everything else stays English. |
| 139 | "- **ენა: პროდუქტში ყველაფერი ინგლისურად** — … ქართული ტექსტი პროდუქტში არ იქნება. — **მფლობელი**, 2026-11-14. …" | The same exception: "…except the Georgian title of a newsletter issue (owner, 2026-12-22)". |
| §2, after G12 (line 75) | no goal covers a newsletter | A new goal, for example **G13**: "Every date, number and link in a newsletter issue is found in the source the item was written from, and a source that was not read is never described" — measured by the guard's tests on recorded cases. Until it exists, the requirements marked G13 trace to the owner's message of 2026-12-22 and to §5 principle 4. |

Intent §6 (how we build) needs no change. The change history of `intent.md` needs no entry from this spec, because
the file is not edited here; its entry is written by `/intent` if the owner makes the changes above.

Not proposed for change, only noted: line 95 (phase 6, "Regulatory Radar → AI Digest → Telegram; n8n") — this spec
sends nothing and uses the existing scheduler; line 134 (monthly runtime cost ≈ $0) — no paid service is added, the
Claude subscription is used as the Digest uses it.

## 12. What SPEC-0020 reuses

The Weekly letter (SPEC-0020) is a second kind of issue on the same system, not a second system. Shared, and built
here:

1. **The section** — the Newsletters tab, the list (with its "kind" column) and the issue page's frame: Georgian or
   English title line, period, "Draft" label, the print layout and the "Save as PDF" button (REQ-1901, REQ-1911's
   frame, REQ-1912).
2. **The storage** — one set of records for issues and for the owner's choices, with a `kind` field
   ("regulatory" here, "weekly" there), the period, how it was started, status good or refused with the reason, the
   model, and the issue body whose shape is set per kind (REQ-1902). Access rules are per table, not per kind: owner
   only.
3. **The Generate mechanism** — the owner-only server route, the choices kept in the database with only a reference
   passed on, the one workflow that takes a kind, the limits counted from that workflow's run list across all kinds,
   and the progress steps on the button (REQ-1904, REQ-1914).
4. **The schedule route** — Supabase's scheduler starts the workflow with a kind and a period, GitHub's schedule is
   the backup, and "already written for this period" stops a second run (REQ-1903). The Weekly letter adds its own
   day and time.
5. **The writer's route and the guard's frame** — the subscription token with no API key, the read-only writer, the
   fixed answer shape, hard rules that refuse and format rules that retry once, a refused issue kept with its reason,
   a public log of counts only (REQ-1909, REQ-1910). The Weekly letter brings its own facts and its own rules (prices
   and portfolio figures from the database, as the Digest's facts are).

Not shared: reading regulators' pages, the topic rules, the four topics and the item layout — those are this kind's
own.

## Change history

- 2026-12-22 — first version, from the owner's message of 2026-12-22 and the requests recorded in the evidence file.
  The spec reviewer has not run yet.
- 2026-12-22 — after the spec review (needs-changes, 9 findings): the importance test is stated as not really done,
  M-003 is dated to the first automatic run after 3 January 2027 and REQ-1905/1906 are not proven until it passes;
  the "always stay" stories are the writer's choice, the guard checks only their number and origin; development
  banks' announcements are the agent's proposal (§9); the consequence of no PDF library is in §1, `pypdf` is named,
  AC-1913 ("From the press release") and AC-1914 (the first run's real use) added; "Why it matters" is guarded like
  the sentences; the ESRB lines match the evidence; §9 says the PDF is the browser's print; §11 confirms intent §6
  and the change history.
- 2026-12-22 — after the second review round (4 findings; not re-reviewed): up to 4 flagged left-out kinds are on
  the shortlist so that "Also worth knowing" can happen; the 5 highest without the focus bonus are always on it
  (AC-1915); the use threshold is a question in §9 with a default; the criteria are in numeric order.
