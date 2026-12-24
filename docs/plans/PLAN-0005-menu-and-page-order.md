---
id: PLAN-0005
type: plan
title: The new menu, then the new country page order — build plan for SPEC-0018 step A, parts A1 and A2
status: approved
created: 2026-12-22
updated: 2026-12-23
spec: "[[SPEC-0018-economy-emerging-markets]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0104-cross-request-data-cache]]"
---

# PLAN-0005: The new menu, then the new country page order

## 1. Approach

This plan builds **only parts A1 and A2 of step A** of [[SPEC-0018-economy-emerging-markets]], as **two pull
requests, A1 first**. Each is small, passes every gate by itself and is visible on live by itself:

- **PR 1 — A1, the menu** (branch `menu-a1`, tasks T1–T7; T3 and T4 are three commits each, T3a–T3c and T4a–T4c). Five sections — Markets, Economy, News, Regulatory,
  Portfolio — in the header of a computer and as a bar at the bottom of a phone; no "Today" item (the logo opens the
  home page); News and the Radar at new addresses, the old ones redirected; a viewer's menu without what is empty for
  them. After it the new menu works with the pages exactly as they are today.
- **PR 2 — A2, the page order** (branch `page-order-a2`, tasks T8–T11). United States and Georgia read from the top:
  key figures in one line, "Important news", then a closed "More data" that holds every other block shown today.

**No new ADR is needed.** The stack ([[ADR-0100-stack-and-hosting]]), who may read what
([[ADR-0101-data-and-access-model]]), the owner-only pages ([[ADR-0102-portfolio-records-and-dispatch-token]]) and
what is kept between requests ([[ADR-0104-cross-request-data-cache]]) stay as they are. The four ADRs that SPEC-0018
§3 asks of "the plan" belong to steps B and D, which are later plans. **No migration, no new source, no new secret,
no install, no AI call, no write to any database.** If a task finds it needs one of these, it stops and the owner is
told why.

**Viewer accounts are postponed (owner, 2026-12-22).** The only viewer work here is what is part of the menu itself:
the menu hides from a viewer the Portfolio button and every tab that is empty for them (REQ-1818), with its tests.
Nothing else is done for viewers, and nothing becomes less protected — see §4.

What the code looks like today (read on 2026-12-22, commit d85b477), so that the tasks name real files:

- `web/lib/nav.ts` holds `SECTIONS` (Today, Markets, Economy, Portfolio), `MARKETS_TABS` (Overview, News, Radar,
  Digest) and `PORTFOLIO_TABS`; `web/app/components/AppNav.tsx` (browser code) draws the header's buttons and the tab
  rows from them; `web/app/layout.tsx` puts the header on every page; `web/app/page.tsx` builds the home page's quick
  links from the same lists, with its own small owner-only set.
- The header does not know the reader's role today. Pages ask it once per request through `web/lib/role.ts`
  (`roleAnswer`), on the one database client per request of `web/lib/supabase/server.ts`.
- News is one page, `web/app/markets/news/page.tsx`, with `?region=` and the switch
  `web/app/components/RegionToggle.tsx`; its regions are `web/lib/news-regions.ts`. The Radar is
  `web/app/markets/radar/page.tsx`. Redirects are the list in `web/next.config.ts`, answered before the sign-in
  check of `web/proxy.ts`.
- A country page is `web/app/economy/[country]/page.tsx`, drawn by `web/app/economy/CountryView.tsx` from an entry
  of `web/lib/economy/countries.ts` (`united-states.ts`, `georgia.ts`); the list's order is United States, Georgia.
- The yardsticks already exist: the "before" record `web/tests/fixtures/economy-before.json`, `web/e2e/economy.spec.ts`,
  `web/e2e/economy-numbers.spec.ts`, `web/tests/economy-template.test.tsx`, `web/tests/no-old-address.test.ts`,
  `web/e2e/closes-calls.spec.ts`, `web/e2e/outside-calls.spec.ts`, and the database tests in `tests/db/`.

Choices this plan makes where the spec leaves the "how" open are marked **hypothesis** in the task that makes them;
each is checked by that task's test and can be changed without changing what the owner sees.

## 2. Steps that need the owner by hand

All of them are here, in the order they come. **This plan needs no secret and no click in Vercel or GitHub**: there
is no migration (the `migrate` workflow is not run), no new environment variable, no setting to change; a merge to
`main` is deployed by Vercel by itself, as every merge is.

| # | When | Where, exactly | What |
|---|---|---|---|
| H1 | once, before T1 — can be done today | Supabase dashboard → the project of this site → **SQL Editor** → "New query" | Paste `select id, shareable from core.sources order by id;`, press **Run**, copy the result table into the chat. It only reads: it changes nothing and shows no secret (ids and true/false). Why: SPEC-0018 makes "read the live sharing flags" the first task of A1, and the agent has no access to the live database. If a flag differs from the migrations', T1 says what happens: the marks stay with the migrations, the difference is written down and the owner is asked. |
| H2 | after PR 1 is merged and deployed | the live site, on a computer | Signed in as the owner: the header reads **Markets · Economy · News · Regulatory · Portfolio**, no "Today"; the logo opens the home page, whose top reads "Today" and the date; Economy's tabs read Georgia · United States; News has the tabs Global · AI · Georgia; Regulatory opens the Radar with no tab row; an old bookmark such as `/markets/radar` or `/markets/news?region=ai` lands on the new page. |
| H3 | same moment | the live site, on a phone | The five buttons are a bar at the bottom of the screen, each name whole; the header has only the logo and the theme switch; the section's tabs are at the top; scrolled to the end, the page's last line is above the bar; nothing scrolls sideways. |
| H4 | after PR 2 is merged and deployed | the live site, on a computer and on a phone | `/economy/united-states` and `/economy/georgia` read: key figures in one line (two rows at most on a phone), "Important news", a closed "More data". Opening "More data" shows every chart and tile the page had before. The sources line is visible without opening it. |

Two things the owner's approval of this plan covers, so that no extra yes is asked later: (a) updating
`design/DESIGN.md` "Navigation", which still describes two main buttons (SPEC-0018 §3: "step A's plan updates it
with the owner's yes") — T7; (b) moving the two page files of News and the Radar to their new folders with
`git mv` — a rename inside one commit, nothing leaves the history, and a revert puts them back — T3a. If the owner
prefers to say no to (b), T3a leaves the two old files where they are, unreachable behind their redirects, and a dated
line under `## გადახრები` says so.

Not a manual step, said so nobody waits for it: no viewer is invited, so nobody needs to look at the site as a viewer;
the viewer's menu is proved by tests only (§7).

## 3. Tasks

Every task: the failing test first, then the code, one commit. `e2e -- <file>` below means
`cd web && npm run --silent e2e -- <file>` — one file, and never two browser runs at once (§5).

### PR 1 — part A1, the menu (branch `menu-a1`)

- [ ] T1 — **The live sharing flags, recorded.** The owner's result of H1 is written, dated, into `docs/domain/source-sharing-flags.md` (a new domain fact: one table row per source id with its live flag and, beside it, the flag the migrations set). Failing test first: `tests/test_source_sharing_record.py` — it reads that table and fails while the file is missing; then it checks that every id in it is unique, that every id is one the files of `supabase/migrations/` insert into `core.sources` and none of those is missing, and that each flag is `true` or `false`. **If a live flag differs from the migrations':** the marks of T2 still follow the migrations, because T2's database test compares with the migrated test database, as AC-1822 states ("the sharing flags as the migrations leave them"); the difference is written as a dated line under `## გადახრები` and the owner is asked what the flag should be — a change of a live flag or a new migration is the owner's decision and not part of this plan. (REQ-1818; SPEC-0018 §10 "the first task of A1") — verify: `bash scripts/test.sh` (its pytest part runs `tests/test_source_sharing_record.py`); `bash .claude/hooks/py.sh tools/context_graph.py check docs/domain/source-sharing-flags.md`
- [ ] T2 — **The menu is one list.** New `web/lib/menu.json`: the five sections in order, each with its name, address, the addresses that belong to it, and its tabs; every tab with its address, name, who sees it (`everyone` or `owner`), why (`page` — the page is the owner's alone; or `sources`) and the source ids its page reads. `web/lib/nav.ts` reads it and offers pure functions: the menu a role sees (a section with no visible tab is dropped; no role → nothing), the current section of an address (`/series/…` under Markets, `/company/…` under Portfolio, none on `/`), the first visible tab of a section, and "one visible tab → no tab row". Shipped tabs: Markets — Overview, Digest (owner, `page`); Economy — Georgia, United States; News — Global, AI, Georgia (owner, `sources`); Regulatory — Radar (owner, `sources`); Portfolio — Watchlist, Portfolios, Analytics (owner, `page`). **Hypothesis:** the list is a JSON file, not TypeScript, because the database test below is Python and must read the same file — the pattern of `web/lib/ai-news.json`, which `ingest/ai_news.py` reads; and Economy's two tabs are written in the list, with a unit test that they equal `COUNTRIES` of `web/lib/economy/countries.ts` in order (the plan for step B decides how the five new countries join). Failing tests first: `web/tests/menu-list.test.tsx` "a section is an entry" — a test-only sixth section with two tabs added to a copy is returned by every function with no code change, is current on its own addresses only, and its bare address resolves to its first visible tab; the shipped list has exactly five sections; a search of `web/app` and `web/lib` finds no section named Companies; a copy with News → Georgia marked `everyone` gives a viewer Markets, Economy, News with Georgia only; `tests/db/test_menu_marks.py` "the menu's marks match the sources" — on the migrated test database, every tab marked `everyone` has at least one shareable source and no tab marked `owner` for `sources` has one. Nothing on screen changes in this commit. (REQ-1815, REQ-1818; AC-1818, AC-1821 unit part, AC-1822 first half) — verify: `npm --prefix web run test -- menu-list`; `bash scripts/test.sh` locally (the database test runs in CI, where the local Supabase is started)
- [ ] T3a — **News and the Radar at their new addresses.** `git mv` the News page to `web/app/news/[region]/page.tsx` (the three regions of `web/lib/news-regions.ts` as addresses; an unknown one is "not found") and the Radar to `web/app/regulatory/radar/page.tsx`; each new section gets a layout like `web/app/markets/layout.tsx`. `newsHref` (`web/lib/news-regions.ts`), `web/lib/radar-query.ts`, `web/app/components/RadarBar.tsx`, `web/app/markets/page.tsx`, `web/app/page.tsx`, `web/app/economy/CountryView.tsx` and the Markets tab list name the new addresses; `RegionToggle.tsx` stays in use until T4b, with its links at the new addresses. Every browser and unit test that opens an old address opens the new one, assertions unchanged. So that no commit leaves a bookmark dead, this commit also adds the two plain entries `/markets/news` → `/news/global` and `/markets/radar` → `/regulatory/radar` to the list in `web/next.config.ts`; T3b and T3c complete them. Failing test first: `web/tests/no-old-address.test.ts` extended — `/markets/news` and `/markets/radar` are found in `web/app`, `web/lib`, `web/e2e` and `web/tests` only in the redirect list's own tests. (REQ-1817; AC-1820 "a search … finds") — verify: `npm --prefix web run test -- no-old-address`; `e2e -- news-radar.spec.ts`
- [ ] T3b — **The redirect list.** New `web/lib/redirects.ts` is the one list: SPEC-0017's three, `/markets/radar` → `/regulatory/radar`, `/markets/news` → `/news/global`, and `/economy` → the first Economy tab from the menu list (Georgia; `COUNTRIES` of `web/lib/economy/countries.ts` becomes Georgia, United States). `web/next.config.ts` reads its entries from it (permanent, but `/economy`, which stays temporary). New `web/app/news/page.tsx` and `web/app/regulatory/page.tsx`: a temporary redirect to the reader's first visible tab, "not found" for a reader who sees none (role from `web/lib/role.ts`, the tab from T2's function). Failing tests first: `web/tests/no-old-address.test.ts` "the redirect list" — the whole list, every source to its final address in one step, no target that is itself a source; new `web/e2e/menu.spec.ts` "old addresses lead to the new pages in one step", its plain cases — `/markets/news`, `/markets/radar?x=1` with `x=1` kept, SPEC-0017's three, signed in and signed out, the first answer permanent with no second redirect; `/news`, `/regulatory` and `/economy` answer the owner with a temporary redirect to `/news/global`, `/regulatory/radar` and `/economy/georgia`. **The owner can see it** on the pull request's preview: an old Radar bookmark with its filters opens the Radar. (REQ-1817, REQ-1803 "`/economy` leads to Georgia"; AC-1820) — verify: `npm --prefix web run test -- no-old-address`; `e2e -- menu.spec.ts`
- [ ] T3c — **The `region=` bookmarks.** `/markets/news?region=ai` → `/news/ai` and `?region=georgia` → `/news/georgia`, with `region` dropped and every other part after `?` kept; an unknown, empty or repeated `region=` → `/news/global`. The config's own redirects can match one query value (`has: query`), so the plain cases could live there; what is awkward in the config is a repeated or unknown value and dropping `region` from what is passed on. **Hypothesis:** so all of `/markets/news` is answered by one pure function of `web/lib/redirects.ts`, called at the top of `web/proxy.ts` before its sign-in check, with status 308 (T3a's plain entry for `/markets/news` then leaves the config; if the test shows the config alone can do every case, the function is not needed). **No open redirect:** the function's target path is one of three fixed strings — `/news/global`, `/news/ai`, `/news/georgia` — chosen by comparing the `region` value with a fixed list; nothing of the incoming path or of a header is copied into the target; the incoming query string, minus `region`, is appended as a query only; and the answer is built on the request's own origin (`request.nextUrl.clone()`), as the existing login redirect of `web/proxy.ts` is. It only runs for the exact path `/markets/news`. Failing tests first: a unit test of the function in `web/tests/no-old-address.test.ts` — every case of AC-1820 (`?region=ai&c=x&page=2` → `/news/ai?c=x&page=2`; `?region=zz` and `?region=ai&region=georgia` → `/news/global`), and hostile input: a path such as `//evil.example/markets/news`, a `region` value that is a full address or starts with `//`, a query value holding an address, and a foreign `Host` header — in every case the answer is no redirect at all or a target whose origin is the site's own and whose path is one of the three; `menu.spec.ts` "old addresses…" completed — the `region=` cases signed in and signed out, the same hostile requests against the running site, and the signed-out visitor who follows `/markets/radar`, meets the login and signs in as a viewer gets the page a viewer gets there today. (REQ-1817; AC-1820) — verify: `npm --prefix web run test -- no-old-address`; `e2e -- menu.spec.ts`
- [ ] T4a — **Five sections in the header, and a viewer's menu.** New server component `web/app/components/Menu.tsx`, placed in `web/app/layout.tsx` inside the existing `Suspense`: it asks the role once (`roleAnswer` on the request's one client — the same call every page already makes, so no extra database read on a page that asks it), takes the role's menu from T2's function and hands only that to the browser code of `web/app/components/AppNav.tsx`; the placeholder shown before the role arrives holds only what both roles share (Markets, Economy). `NavList` draws the sections it is given, with no "Today" item and no `TODAY_ITEM` rule; the logo stays the link to `/`. The tab rows are not touched in this commit. Failing tests first: `menu.spec.ts` "five sections, the logo is home", its header part (exactly the five names in order, no "Today", the logo a link to `/`, no section current on `/`, the current section on `/news/ai`, `/regulatory/radar` and a series page; 1440 px) and "what a viewer sees of the menu", its header part at 1440 px (exactly Markets and Economy; the raw HTML answer holds no hidden section's name or address; an account without a role has no menu; the owner has all five); `web/e2e/economy.spec.ts` "four sections…" is rewritten to the new list and `web/e2e/nav-look.spec.ts` follows it — each changed assertion is listed in the pull request. **The owner can see it:** the five names on the preview. (REQ-1815, REQ-1818; AC-1817, AC-1821) — verify: `e2e -- menu.spec.ts`; `e2e -- economy.spec.ts`
- [ ] T4b — **The tab rows come from the list.** The tab rows of Markets, Economy, News, Regulatory and Portfolio are one component fed from the role's menu (`web/app/markets/layout.tsx`, `web/app/economy/layout.tsx`, `web/app/portfolio/layout.tsx` and T3a's two new layouts use it); a section with one visible tab draws no row; the News page no longer draws `RegionToggle.tsx` (the file stays — no delete). Failing tests first: `menu.spec.ts` "five sections…", its tab part (Markets: Overview, Digest; Economy: Georgia, United States; News: Global, AI, Georgia; Portfolio: Watchlist, Portfolios, Analytics; Regulatory shows the Radar and no tab row; no text "Weekly", "Newsletter", "Investing" or "Companies" in any menu) and "what a viewer sees…", its tab part (no tab row and no "Digest" under Markets, in the page and in the raw HTML); `economy.spec.ts` "the links lead to Economy: Markets has four tabs…" is rewritten to the new rows. (REQ-1815, REQ-1818, REQ-1803 tab order; AC-1817, AC-1821) — verify: `e2e -- menu.spec.ts`; `e2e -- economy.spec.ts`
- [ ] T4c — **The home page's quick links come from the list.** `web/app/page.tsx`: the quick links list the sections and tabs of the reader's menu (T2's function); the page's own `OWNER_ONLY` set and its use of `MARKETS_TABS`, `PORTFOLIO_TABS` and `COUNTRY_TABS` go. The page's top still reads "Today" and the date. Failing tests first: `web/e2e/today.spec.ts` — the owner's quick links are the five sections with the tabs of T4b, a viewer's are Markets and Economy with theirs, and the top reads "Today" and today's date; `menu.spec.ts` "what a viewer sees…", its quick-links part. (REQ-1815, REQ-1816 "the home page"; AC-1817, AC-1821) — verify: `e2e -- today.spec.ts`; `e2e -- menu.spec.ts`
- [ ] T5 — **The bar at the bottom of a phone.** Below Tailwind's `sm` the same sections are drawn a second time as a fixed bottom bar (a named navigation landmark; equal widths; each button at least 44 × 44 px; `aria-current="page"` on the current one; padded by the safe-area inset) and the header's section buttons are hidden; from `sm` up there is no bar. The page gets bottom padding of the bar's height plus the inset, so its last line scrolls clear. Files: `AppNav.tsx`, `web/lib/nav.ts` (the bar's classes), `web/app/layout.tsx` (the bar, the padding, `viewportFit: "cover"`), `web/app/globals.css` (**hypothesis:** the inset is read through one CSS variable, so the test can set 34 px). No bar where there is no menu (`/login`, `/auth/…`). If "Regulatory" does not fit at 375 px, spacing and type are tightened first; no name is shortened without asking the owner (SPEC-0018 §8). Failing tests first: `menu.spec.ts` "a bar at the bottom of a phone" (AC-1819 in full, owner; and the viewer's two buttons at 375 px for AC-1821); `web/e2e/nav-interaction.spec.ts` tap-area measurement and `web/e2e/nav-look.spec.ts` "navigation on a phone" follow the bar. (REQ-1816; AC-1819, AC-1821) — verify: `e2e -- menu.spec.ts`; `e2e -- nav-interaction.spec.ts`; `e2e -- nav-look.spec.ts`
- [ ] T6 — **Same access, same cost.** No product change expected; this task proves it. `web/e2e/outside-calls.spec.ts` opens every page of the menu at its new address as owner and as viewer (no outside call; signed out → login); `web/e2e/closes-calls.spec.ts` with its page list at the new addresses and **its limits unchanged**, and the printed counts of the pages without a limit compared with a run on `main` — a page that gained a read is fixed or named to the owner, never waved through; `web/e2e/js-budget.spec.ts` unchanged (the budget is not raised); `web/e2e/cache.spec.ts`, `skeleton.spec.ts`, `speed.spec.ts`, `timing.spec.ts`, `url-state.spec.ts`, `shots.spec.ts`, `news-radar.spec.ts`, `georgia.spec.ts`, `markets-restyle.spec.ts`, `digest.spec.ts` green at the new addresses. The access tests of §4 are run untouched. (REQ-1814, REQ-1818; AC-1814 for the menu's pages, AC-1822 second half) — verify: `bash scripts/e2e.sh` (the whole suite, once); `bash .claude/hooks/py.sh tools/gates/gate.py`
- [ ] T7 — **Show it and merge PR 1.** `design/DESIGN.md` "Navigation" is updated (five sections; the bottom bar on a phone; the rest of the look unchanged). Screenshots at 1440 px and 375 px, light and dark, owner and viewer, in the pull request, whose text lists what changed in SPEC-0017, SPEC-0016, SPEC-0013, SPEC-0012 and SPEC-0004 (SPEC-0018 §3), every changed assertion, and what was not verified. `critic-security` on T3a–T4c (redirects, what reaches a viewer's HTML), then `verifier`; merge on green. Then the owner's look, H2 and H3. (every A1 criterion's "what you will see") — verify: `verifier` → `VERDICT: pass`; CI `gates` green on the pull request; the owner's word

### PR 2 — part A2, the page order (branch `page-order-a2`, from `main` after PR 1)

- [ ] T8 — **The entry names its key figures; the template has one order.** `web/lib/economy/countries.ts`: a country entry gets an ordered list of key-figure candidates (`keyFigures`), and its other tile groups, charts, "More for this country" and the calendar line become the content of "More data". United States: CPI year on year, Fed funds rate, unemployment rate, payrolls monthly change (the four it shows today). Georgia: policy rate, CPI, GDP, GEL/USD — **four candidates; the fifth, Geostat's unemployment, is part A3 and is not added**. `web/app/economy/CountryView.tsx` draws, for every entry: the key line (the first four candidates, through the existing `KeyFigures` and `TileCard`), "Important news", "More data", and below it, always visible, the sources and credit lines. **Hypothesis 1:** a figure drawn in the key line is not drawn a second time under "More data" (the record then finds each item once; "nothing added" stays true). **Hypothesis 2, the viewer until A3:** a candidate a viewer may not see keeps today's tile with its "not available to viewers" note in the key line — so a viewer's Georgia page loses nothing of the record, the two-figure state never exists, and the rule "leave out what the reader may not see" (REQ-1806, REQ-1819) arrives with A3 as the spec says. Failing tests first: `web/tests/economy-template.test.tsx` extended — the test-only third country with its own `keyFigures` is drawn in the new order by the same files, a search of the template's files finds no country name and no comparison of a country's address or name; `web/e2e/economy.spec.ts` "nothing lost in the new order" — with "More data" opened, every item of all four states of `web/tests/fixtures/economy-before.json` (untouched) is on the page with the same text and value, and the only additions are the "More data" line and the block headings. (REQ-1801, REQ-1802; AC-1801 without its A3 clause, AC-1803) — verify: `npm --prefix web run test -- economy-template`; `e2e -- economy.spec.ts`
- [ ] T9 — **"More data" is closed and opening it loads nothing.** "More data" is a native closed disclosure whose content is already in the page (works by keyboard and without script, at least 44 px high on a phone); the charts inside draw at their right size when it is opened. Failing tests first: `economy.spec.ts` "one order for every country" — at 1440 px and 375 px, owner and viewer: the blocks come in the order key figures, Important news, More data; the key line has three or four figures, one row at 1440 px and at most two at 375 px; on Georgia the owner's line is exactly policy rate, CPI, GDP, GEL/USD; "More data" is closed on arrival; opening it makes no request and each chart inside has a drawn line; no sideways scroll. `CountrySkeleton` follows the new order. **The owner can see it** on the preview: both pages in the new order. (REQ-1801, REQ-1802 "opening More data loads nothing new"; AC-1802 without its A3 clause) — verify: `e2e -- economy.spec.ts`
- [ ] T10 — **The news block's heading and its empty line.** The block is headed "Important news"; Georgia's block is unchanged in content (the four topics, five headlines, the link to all Georgia news — now `/news/georgia`); a page with no country news reads "No country news in the last 30 days" with its link to News (was "No country news yet", "Markets → News"). **Hypothesis:** the link is drawn only for a reader whose menu has News (the same list as T2), so a viewer is not sent to a section hidden from them; the sentence is shown to both. "No calendar yet" sits under "More data". Failing tests first: `economy.spec.ts` "an empty block says so" rewritten to the new line and places; the record comparison of T8 treats exactly this one text as changed. (REQ-1801, REQ-1809 "in step A"; AC-1801) — verify: `e2e -- economy.spec.ts`; `e2e -- georgia.spec.ts`
- [ ] T11 — **Same access, same cost; show it and merge PR 2.** `web/e2e/economy-numbers.spec.ts` green **with its two allowances unchanged** (the series id inside the empty tile's link; the credit line once in the footer — tightening them is A3); `economy.spec.ts` "who sees what" green unchanged; `closes-calls.spec.ts` limits unchanged (United States 5 then 1, Georgia 16 then 1); `outside-calls.spec.ts`, `cache.spec.ts`, `js-budget.spec.ts` green, the budget not raised — if the charts under "More data" push the first load over it, their drawing is deferred, not their data (SPEC-0018 §8), and the owner is told. Screenshots of both pages at 375 px and 1440 px, light and dark, "More data" closed and open; `critic-correctness` on T8–T10 (the record comparison), then `verifier`; merge on green. Then the owner's look, H4. (REQ-1814; AC-1814 for the country pages; AC-1801, AC-1802 "what you will see") — verify: `bash scripts/e2e.sh`; `bash .claude/hooks/py.sh tools/gates/gate.py`; `verifier` → `VERDICT: pass`; the owner's word

### Trace

Requirements: REQ-1815 → T2, T4a, T4b, T4c · REQ-1816 → T4c, T5 · REQ-1817 → T3a, T3b, T3c · REQ-1818 → T1, T2, T4a,
T4b, T6 · REQ-1803 (the part of step A: tab order Georgia · United States, `/economy` → Georgia) → T3b, T4b · REQ-1801 → T8, T9, T10 ·
REQ-1802 (without the fifth candidate) → T8, T9 · REQ-1809 (its step-A sentences) → T10 · REQ-1814 → T6, T11.

Every acceptance criterion of SPEC-0018, and where it goes:

| Criterion | Where |
|---|---|
| AC-1817 | **PR 1** — T4a (the header), T4b (the tab rows), T4c (the home page) |
| AC-1818 | **PR 1** — T2 |
| AC-1819 | **PR 1** — T5 |
| AC-1820 | **PR 1** — T3a (the search), T3b (the plain addresses), T3c (the `region=` cases) |
| AC-1821 | **PR 1** — T2 (the test copy), T4a, T4b, T4c (1440 px), T5 (375 px) |
| AC-1822 | **PR 1** — T2 (marks against the flags), T6 (read counts) |
| AC-1801 | **PR 2** — T8, T10; its clause marked "A3" is out |
| AC-1802 | **PR 2** — T9; its clause marked "A3" is out |
| AC-1803 | **PR 2** — T8 |
| AC-1814 | both — T6 for the menu's pages, T11 for the two country pages; the five new countries' pages are step B's |
| AC-1823, and the "A3" clauses of AC-1801 and AC-1802 | **out — part A3, postponed** (owner, 2026-12-22): built as its own pull request before the first viewer is invited (D-105) |
| AC-1804, AC-1805, AC-1806, AC-1807, AC-1808, AC-1826 | out — step B, a later plan |
| AC-1824, AC-1825 | out — step B2, a later plan |
| AC-1809, AC-1810 | out — step C, a later plan |
| AC-1811, AC-1812, AC-1813, AC-1815, AC-1816 | out — step D, a later plan |

Measures: M-001 (the record, old addresses in one step) → T3b, T3c, T8. M-002, M-003, M-004 belong to steps C, B2 and D.

### Adding a tab or a section later — one line, and where

Step A shows a tab only once its page exists (REQ-1815, the owner's standing rule), so the shipped list holds no
"Weekly", "Investing", "Newsletter", "Emerging Markets" or "Companies", and AC-1817 checks that none is in any menu.
When a later spec has built its page, the tab is **one line in `web/lib/menu.json`**, in the `tabs` list of its
section, at the place SPEC-0018 fixes:

| Tab | Its spec | The line goes |
|---|---|---|
| Markets → Weekly | SPEC-0020 | in Markets' `tabs`, after Digest |
| News → Investing | SPEC-0021 | in News' `tabs`, between Global and AI |
| Regulatory → Newsletter | SPEC-0019 | in Regulatory's `tabs`, after Radar (the tab row then appears by itself — two visible tabs) |
| Economy → Emerging Markets | SPEC-0018 step B | in Economy's `tabs`, after United States; who sees it follows REQ-1803's three-figure rule, which step B's plan builds |
| a sixth section (Companies) | its own spec, much later | one section entry at the end of the list |

No drawing code changes for any of them: the header, the phone's bar, the tab rows, the quick links and the bare
address's redirect all read the list (T2's sixth-section test is the proof). The new line carries its mark
(`everyone` or `owner`, and why), and T2's database test refuses a mark that disagrees with its sources.

## 4. Access: nothing is loosened

Hiding a menu entry is never the protection (REQ-1818; intent §1 "The menu"). This plan changes **no** database
policy, **no** sharing flag, **no** migration, **no** route guard and **no** server check, and it removes or relaxes
no access test. A viewer who types a hidden tab's address gets exactly what that page gives a viewer today. The
checks that remain and must stay green, untouched:

- **The database's rules** (row-level security, [[ADR-0101-data-and-access-model]]): a viewer receives rows of
  shareable sources only; an account without a role receives nothing — `tests/db/test_access.py`,
  `tests/db/test_digest_access.py`, `tests/db/test_portfolio_access.py`, `tests/db/test_georgia_section.py`,
  `tests/db/test_google_news_georgia.py`, `tests/db/test_radar_ai_schedule.py` (run in CI on the migrated database).
- **The sign-in check** of `web/proxy.ts`: every address but the public ones sends a signed-out visitor to the
  login. T3c adds a redirect in front of it and takes nothing from it; `menu.spec.ts` and `economy.spec.ts` check the
  signed-out cases.
- **The role check on the server**: each page reads as the signed-in user (`web/lib/supabase/server.ts`), and an
  account without a role gets the "no access" body on every page; `/api/digest/regenerate` answers 401 or 403 to
  anyone but the owner before GitHub is called (`web/tests/regenerate.test.ts`); the Portfolio's server actions are
  refused by the database for a viewer.
- **What leaves the server for a viewer**: `web/e2e/economy.spec.ts` "who sees what" and
  `web/e2e/economy-numbers.spec.ts` "a viewer's raw answer" stay as they are — the second keeps its two allowances,
  because A3 is not built.
- **New in this plan, in the same direction:** the hidden entries are not in a viewer's HTML at all (T4a, T4b), and a
  wrong mark can only hide a tab or show an empty one — it cannot widen access (T2's database test catches it).

Not done here, by the owner's word: part A3 (D-105) and the viewer probe D-091 — both wait at the end of the list,
before the first invitation.

## 5. Gates, tests and evals

- Must be green before each merge: `bash .claude/hooks/py.sh tools/gates/gate.py` (graph, json, toml, python, shell,
  eol, secrets, instructions, tasks, budget, lint, unit, e2e) and the pull request's CI `gates`, which also runs the
  database tests and the drill. Each pull request passes them by itself.
- Added: unit and browser tests only — `web/tests/menu-list.test.tsx`, `tests/db/test_menu_marks.py`,
  `web/e2e/menu.spec.ts`, and new cases in `web/tests/no-old-address.test.ts`, `web/tests/economy-template.test.tsx`
  and `web/e2e/economy.spec.ts`. No new gate, so no new drill case. No threshold is lowered and the page JavaScript
  budget is not raised; a limit that does not hold is a question to the owner.
- **Browser tests: one run at a time** on the owner's computer (P-014) — never two at once, by any session.
  `cd web && npm run --silent e2e -- <file>` runs one file and is the working command during a task; the whole suite
  (`bash scripts/e2e.sh`) runs once per pull request, before the merge, and again in CI.
- No install, no `npx` typed by the agent, no database access but the local test database that CI starts. The
  owner's rule "no delete of any kind" holds: files that fall out of use (`RegionToggle.tsx`) stay; the only moves
  are T3a's two renames (§2).

## 6. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]], stage I): Sonnet 5.5 writes the code, Opus 5.5 checks it, at most 2 rounds per task — only if `orchestration/config.toml` has `enabled = true`. Whether or not it is: each pull request is built by a fresh subagent with a 90-minute limit (P-013); PR 1 gets the `critic-security` lens and PR 2 the `critic-correctness` lens before its merge, and the `verifier` runs the gates.

## 7. Risks and rollback

**Rollback, PR 1:** `git revert` of its merge commit — the old header, tabs and addresses are back; no data was
touched. One thing a revert does not undo: a browser remembers a permanent redirect it has followed, so after a
revert that browser would still turn an old News or Radar bookmark into the new address, which would then be "not
found". If A1 is taken back after it was live, the same pull request as the revert therefore adds four entries to
the list in `web/next.config.ts` — `/news/global` → `/markets/news`, `/news/ai` → `/markets/news?region=ai`,
`/news/georgia` → `/markets/news?region=georgia`, `/regulatory/radar` → `/markets/radar` — each with
`permanent: false` (status 307), so they can be dropped again later. **What the spec says about the status:**
REQ-1817 has the old addresses lead to the new ones "for good, in one step" and AC-1820 tests "a permanent
redirect", so this plan ships permanent redirects (308) from the start and does not use temporary ones first —
that would be a change of the approved spec. The owner can look before anything is remembered by a browser for
good: the pull request's preview shows the redirects before the merge (T3b). **Rollback, PR 2:** `git revert` of its merge commit — the two pages are back in the old order;
nothing else depends on it, and PR 1 stays.

| Risk | Mitigation | Rollback |
|---|---|---|
| The header now asks the role, and a page that did not ask it before gains one database read | The role is asked once per request on the request's one client, so a page that already asks it gains nothing; T6 compares every page's count with `main` and the limits of `closes-calls.spec.ts` stay | `git revert` of PR 1 |
| Something a viewer may not see is in the page before the role arrives | The placeholder holds only what both roles share; T4a and T4b search the raw HTML answer | `git revert` of PR 1 |
| An account without a role sees Markets and Economy for a moment before the menu goes | Accepted as today's behaviour of the header's placeholder (it shows every section today); the buttons lead to pages that show "no access" | — |
| Five names do not fit a 375 px bar | T5 measures; spacing and type first, the owner is asked before any name is shortened | `git revert` of PR 1 |
| The bar covers the page's last line, or a phone's home indicator covers a button | T5: bottom padding and the safe-area inset, tested with a 34 px inset | `git revert` of PR 1 |
| A redirect loops, takes two steps or drops a filter | T3b and T3c assert the first answer's status, the target and the kept query, signed in and out; the list test refuses a target that is itself a source | see "Rollback, PR 1" |
| Twenty or so test files name the old addresses; a missed one fails late | `no-old-address.test.ts` finds every one in the fast `unit` gate, before a browser run | — |
| The live flags differ from the migrations' | T1 reads them first; the marks and T2's test stay with the migrations (AC-1822), the difference is a dated line under `## გადახრები` and a question to the owner | — |
| The redirect answered before the sign-in check is used to send a visitor to another site | T3c: the target is one of three fixed paths on the request's own origin, the query is passed on only as a query; tested with hostile paths, values and a foreign `Host` header | see "Rollback, PR 1" |
| A chart inside the closed "More data" is drawn at zero width | T9 asserts a drawn line after opening, at both widths | `git revert` of PR 2 |
| Something of the old page is lost in the new order | The untouched record of SPEC-0017, compared in all four states (T8) | `git revert` of PR 2 |
| The first load grows because the charts sit in the page while closed | The JavaScript budget test is the limit; drawing is deferred if needed, the owner is told | `git revert` of PR 2 |
| A2 is read as building D-105 | T8 and T11 say what is not built; `economy-numbers.spec.ts` keeps its allowances | — |

**Not verified** (said plainly):

- The sharing flags in the live database — until H1 and T1.
- That the header can read the role with no extra database read on every page: read from the code
  (`web/lib/role.ts`, `web/lib/supabase/server.ts`), not measured; T6 measures it.
- That five names fit a 375 px bottom bar at 44 px; whether the `region=` cases are better answered in
  `web/proxy.ts` or in the config alone — both decided by their tests.
- That Vercel deploys a merge to `main` with no click: taken from [[ADR-0100-stack-and-hosting]] and past merges,
  not looked at in Vercel.
- The look on the owner's own phone (H3, H4), and how the hosting answers the redirects compared with the local
  test server.
- No browser test was run while writing this plan; file names and behaviours were read from the code at d85b477.
- A note for the owner, not a question: `web/playwright.config.ts` already calls `npx next build` to start the site
  for the browser tests. That is existing behaviour, not added by this plan — it runs the already installed Next.js
  and downloads nothing — and the owner's "no npx" rule is about the commands the agent types; this plan does not
  change the file.

## 8. Open questions

None. Every choice the spec left to the plan is made above and marked as a hypothesis in its task.

## 9. Done when

Every task is ticked; every gate is green; `verifier` → `VERDICT: pass`; the owner has seen the result with their own eyes.

## გადახრები

(Deviations — the heading stays in Georgian: the guard allows edits of an approved plan under it. Added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)

- 2026-12-23 — T2: the functions that read `web/lib/menu.json` (`menuOf`, `firstTab`) are in the new `web/lib/menu-list.ts`, not in `web/lib/nav.ts`; `nav.ts` keeps `sectionAt`, `tabRow` and the classes. Why: browser code imports `nav.ts`, and a build showed the whole list, with the hidden entries and the source ids, in the browser's JavaScript. `menu-list.test.tsx` checks that no browser file imports the list. Its comparison with `COUNTRIES` became "in order" in T3b, which changes that order.
- 2026-12-23 — T3a: until T4a and T4b, the News and Radar pages keep Markets' tab row and the Markets button as the current one, as before the move. The search of `no-old-address.test.ts` also allows the old News address in the record `economy-before.json`, `economy-record.ts` and `economy-before.test.ts`: the record is never rewritten, so the browser check reads its News link at today's address.
- 2026-12-23 — T3b: `/news` and `/regulatory` are route handlers (`route.ts`), not `page.tsx`. Why: with Cache Components a page's answer starts with status 200 before the role is known; the test measured 200 where REQ-1817 asks for a temporary redirect. A reader who sees no tab gets status 404 with one plain sentence. The country order in `economy.spec.ts`, `today.spec.ts` and `economy-template.test.tsx` changed here, not in T4b.
- 2026-12-23 — T3c: the hypothesis holds. Next.js's own redirect matcher, run on the three cases, keeps `region` in the target and takes the last of a repeated value (`region=ai&region=georgia` → `/news/georgia`), so `proxy.ts` answers with `oldNews()` of `web/lib/redirects.ts`.
- 2026-12-23 — T4a: each section's button leads straight to the first tab the reader sees, not to the bare address (`/news`), which would ask the role again and redirect on every click and prefetch. A page that did not ask the role before now asks it once, for the header: a "not found" country page (its test in `economy.spec.ts` now expects exactly that one read) and `/account/password`.
- 2026-12-23 — T4b: the Overview's link "All news" is drawn only for a reader whose menu has News, because AC-1821 wants nothing hidden in a viewer's HTML. The country pages keep their one link to News for every reader until T10, as planned. A News tab no longer carries the donut's mode (`?d=sentiment`) to the next region, as `RegionToggle.tsx` did.
- 2026-12-23 — T5: the bar's room is an empty block that comes and goes with the bar, not padding of the page frame, so a page without a menu has none. Between 640 and 767 px the logo stands without the name "Market Intel" and the header's buttons are slightly tighter: the five names did not fit a 640 px header.
- 2026-12-23 — Found while checking T5, open: `today.spec.ts`, "the control on the Portfolios tab flags a portfolio", fails now and then (6 of 23 runs). A press before the page's script is ready sends the form the plain way; the change is saved, but Next.js 16.4.6 answers without the start of the page, so the screen is blank until a reload. Its own code (`app-page-runtime.js`) does this for any form on a partly prerendered page, and `main` has the same version and setting; not run on `main`, so whether the new menu makes it more frequent is not known. The test is unchanged. To settle in T6, before the merge.
- 2026-12-23 — T6, a small product change where none was expected: the line above is settled. The test failed in 0 of 15 runs on `main` and 1 of 15 on this branch; with the page's scripts held back, `main` sends the form too early as well, so the fault is older than the menu. A button that saves something (`PendingButton.tsx`, and "Show on Today") now stays disabled until the page's script is ready (`web/lib/script-ready.ts`), with its own test in `today.spec.ts`; the old test is unchanged and passed 15 of 15. `outside-calls.spec.ts` now opens every tab of `menu.json` as owner, as viewer and signed out.
- 2026-12-23 — T1, the owner's decision of 2026-12-23: T1 (the live sharing flags) no longer holds PR 1. The menu's marks follow the migrations either way, so PR 1 is built and merged without it. T1 stays open until the owner sends the result rows.
- 2026-12-23 — T6, the red browser run, open: the failed check is `georgia.spec.ts`, "Georgia page and News → Georgia at 375 px, light" — the accessibility scan of `/news/georgia`, reached by a click from the Georgia page, finds one fault. It is red in CI 3 of 3 finished runs (d881ed2, 0363a0f, 524ed94) and passed here in 16 of 16 runs of that check (4 full runs, 12 repeats); the one red full gate here (d881ed2) named no check. Which accessibility rule and which element is not known yet: the gate showed only the server's error lines. `scripts/e2e.sh` now writes one stream and the check puts the fault into its first line, so the next CI run names it. `main` is green in CI, so this is the menu's, not an old fault. Not fixed.
- 2026-12-23 — T6, a correction of the line above: the check passed here in 11 of 11 runs, not "16 of 16".
- 2026-12-23 — T6, the red browser run, cause found and fixed: CI run 51392325423 (on 1f687e3) named it — rule `color-contrast`, element the section button "News" that had just become the open one (`aria-current="page"`), in the phone's bar (`.h-11`) at 375 px and in the header (`.h-[38px]`) at 1440 px, light. The click from the Georgia page to News → Georgia moves from the Economy section to the News section, and the button's colours faded over 150 ms (`transition-colors`) from dark text on white to white text on the accent. Settled, the contrast is 6.85:1 in light (9.08:1 in dark) and passes; half-way through the fade it is about 1.4:1 (computed), and the scan sometimes fell into that moment. Measured in the page by the new check in `web/e2e/menu.spec.ts` before the fix: at 1440 px, light, 75 ms after the change the closing button "Economy" had text `rgb(99, 99, 101)` on `rgb(195, 205, 218)` (about 3.7:1), with colour transitions running — red at 375 and 1440 px, light and dark (4 of 4). The fix: the two section buttons of `SECTION_LOOK` (`web/lib/nav.ts`) have no `transition-colors`, so the open and the closing button change colour at once, and so does hover. The accessibility check is unchanged. The section tabs (`SEGMENT`) keep their fade: along it the contrast never falls below 6.1:1 in light or 6.7:1 in dark (computed), and the class is the same on `main`. `design/DESIGN.md` section 5 prescribes no fade for these buttons.
- 2026-12-23 — T6, decided for the owner tonight (2026-12-23): the section buttons no longer fade; undo by restoring `transition-colors` in `web/lib/nav.ts` SECTION_LOOK (both buttons) — the new check in `menu.spec.ts` would then be red again, as would, now and then, the accessibility check.
- 2026-12-23 — T7, the security review's one low finding, fixed: the test "no browser file imports the list" (`web/tests/menu-list.test.tsx`) followed direct imports only. It now also follows imports all the way from every file that starts with "use client" (through `import`, `export … from`, `import()`, `require()`, a folder's `index`), stops at a file of server actions, and names the whole way to `lib/menu-list.ts`, `lib/menu.json`, `lib/redirects.ts` or `lib/first-tab.ts`. Proved by cases inside the test and by one temporary import of `first-tab` in `lib/format.ts`: red with it (the old direct check stayed green), green without.
- 2026-12-24 — T8, how the key line is drawn: an entry's `keyFigures` is a label, a look and the ordered candidates; each candidate is a tile one of the entry's groups also names. The United States' line is the short row it had (`KeyFigures`); Georgia's line is its four full tiles (`TileCard`), two by two on a phone and four in a row from 1024 px — because AC-1801 wants every recorded figure "with the same text and value", and a short figure shows one change where the tile shows two and the sparkline. Each tile of the key line carries the name of the group it comes from (`data-group`), and the record's reader (`web/e2e/economy-record.ts` `collect`) reads it, so the record still finds every figure with its group. The headings "Indicators" and "News" are gone ("Important news" is the news block's heading from this task on); "More for this country" and "Calendar" stay, inside "More data". "More data" is already the native closed disclosure here, since the order cannot be drawn without it; T9 adds its checks.
- 2026-12-24 — T8, the record comparison: it is still whole and item by item; the one thing read differently is the order of the figures (`keyFirst` in `economy-record.ts` puts the key line's figures first in the record before comparing), and the key line itself is compared with REQ-1802 in all four states. The record file is untouched.
- 2026-12-24 — T8, tests that changed because the page did (each listed in the pull request): `economy.spec.ts` (the two record checks renamed "… in the new order" and opening "More data"; the block list and the first block in "an empty block says so"; the words searched on a "not found" page), `georgia.spec.ts` (the named parts in the new order, the groups' tile counts 1 and 1 with four in the key line and 11 on the page), `markets-restyle.spec.ts` (opens "More data" before it looks at the pension chart), and the "page is ready" mark of the United States in `cache.spec.ts`, `speed.spec.ts`, `skeleton.spec.ts` and `nav-interaction.spec.ts` (a key figure; it was a chart, which is now inside the closed "More data").
- 2026-12-24 — T8, `economy-numbers.spec.ts`, said plainly because it is an access check and T11 says "unchanged": its two allowances and every assertion are unchanged, but its two helpers that cut "the group's own part" out of the answer (`sectionText`, `streamPart`) now also read the key line's tiles of that group (`data-group`), because two of the National Bank's three tiles moved there; without this the check would have looked only at the one tile left in the group's section. It reads more places than before, never fewer. Decided for the owner tonight (2026-12-24): safer than leaving the check blind to the key line; undo by `git revert` of the T8 commit.
- 2026-12-24 — T8, decided for the owner tonight (2026-12-24): Georgia's key line is full tiles, not the short figures of the United States' line, so the two pages' first lines do not look alike. Why: the record ("same text and value") — the safer reading. Undo by setting `look: "figures"` in `web/lib/economy/georgia.ts` `keyFigures` and accepting, in the record comparison, that those four figures show less.
- 2026-12-24 — T9: the disclosure itself was built in T8 (see above); T9 adds its browser check "one order for every country" (1440 and 375 px, owner and viewer, both countries) and `CountrySkeleton` in the new order (the key line, the news rows, one closed line). Two readings of the task's words, both the narrower one: "opening it makes no request" leaves out one kind of request — the framework's own prefetch of a link that comes on screen (its `next-router-prefetch` headers), which every page of the site makes for its visible links and which is not the page loading its content; any other request fails the check. And the United States' charts get their sample series switched on for this check (`/__fake/economy?us=1`), because without them a chart has no line to draw. The check opens "More data" with the keyboard (focus, Enter), which also proves it needs no script of ours. A viewer's Georgia line is checked as the same four figures as the owner's (T8's hypothesis 2), not "three or four" only.
- 2026-12-24 — T10: the heading "Important news" came with T8 and "No calendar yet" went under "More data" there; T10 is the empty line — "No country news in the last 30 days" — and its link, whose text is now "News" (it was "Markets → News"; News is a section of its own since PR 1) and which leads to the first News tab the reader sees. The hypothesis holds: a viewer reads the sentence without a link, on the page and in the raw answer (`economy.spec.ts` "an empty block says so", `economy-template.test.tsx`). Georgia's link "All Georgia news →" stays for every reader, a viewer included: it is an item of the record's viewer states, which REQ-1802 keeps whole until part A3. `menu.spec.ts` "what a viewer sees of the menu" follows, tighter than before: a viewer's United States answer now names nothing hidden and has no link to News (it had one), and Georgia's allowance is its one link only (the heading "News" is gone). Decided for the owner tonight (2026-12-24): the link's text "News"; undo by changing the one word in `web/app/economy/CountryView.tsx` and in the tests that name it.
- 2026-12-24 — T8 and T10, after the first browser run of this branch here (economy, economy-numbers, georgia: 17 passed, 3 failed, all three in the tests' own reading, none in the page): (1) the record's reader took an element's drawn text, and the browser gives none for what is inside the closed "More data", so `economy.spec.ts` "who sees what" (unchanged) found no note on the viewer's GEL per EUR tile and `economy-numbers.spec.ts` found empty chart captions; `collect` in `economy-record.ts` now falls back to the text the element holds when nothing of it is drawn, so a page is read whole, open or closed — both tests stay unchanged. (2) The allowed new line is written as the comparison reads it, "No country news in the last # days" (a number is masked).
- 2026-12-24 — T8, after the second browser run here (economy, economy-numbers, menu: 30 passed, 2 failed — every economy check green, "who sees what" and the three of `economy-numbers.spec.ts` included): `menu.spec.ts` "a bar at the bottom of a phone" and "a viewer's bar…" measured "the page's last line" on `/economy/georgia` over every element that has a box, and the browser reports a box, far below the page's end, for what stands inside the closed "More data" although it is not drawn and takes no room (the page still scrolled to its real end: the measured bottom, 3163 px, lies beyond an 812 px screen scrolled all the way down). The measurement now also asks the browser whether the element is drawn (`checkVisibility()`); the limit itself — the last drawn line above the bar — is unchanged. Not a loosening for any other page: an element that is drawn is measured as before.
- 2026-12-24 — T8–T10, after the two reviews (security: 1 medium, 2 low; correctness: 1 high, 4 medium), checks that had come to see less, each put back or made exact: (1) `cache.spec.ts` "a viewer never gets an owner's cached data" read a page's drawn text, and what is inside the closed "More data" has none — it now opens "More data" before every read and fails if the text read lacks what stands only inside it ("No calendar yet" on both pages; "Pension participants" and "Georgia Unemployment" on Georgia). (2) The record's reader (`economy-record.ts` `collect`) takes the text an element holds only when the element is inside a closed "More data"; an element hidden any other way reads as empty, as a reader sees it. (3) `menu.spec.ts`: a viewer's Georgia answer may name exactly one News address, `/news/georgia`, and its one link must lead there; the United States' none. (4) `economy.spec.ts` "opening More data makes no request" leaves out only the framework's prefetch of a figure's chart page (`/series/…`); a prefetch of any other address counts, and a red run now names the addresses in its first line.
- 2026-12-24 — T8, decided for the owner tonight (2026-12-24): each tile of Georgia's key line shows the name of its source in a small grey line above it ("National Bank of Georgia", "Geostat"; `text-xs text-ink-3`, the look of a tile's date — no new design token). Why: the old page named the source in a visible heading above each group, and after T8 only an attribute a reader cannot see carried it for the four tiles of the key line, while the record comparison counted it as kept. The record's reader now takes a key-line tile's group from that visible line, never from the attribute, so removing or hiding the line turns "nothing lost" red; "nothing added" allows exactly one such line per tile of the key line, with the name the record has. The United States' key figures are unchanged: the old page named no source above them (their group in the record is the list's label, which is still there). Undo by removing the `tile-source` line in `web/app/economy/CountryView.tsx` and accepting that the four tiles no longer name their source in words (the record comparison would have to read the attribute again, which is the loosening the review found).
- 2026-12-24 — T9, the key line on a phone (the correctness review's high finding): at 375 px each of Georgia's four tiles is about 165 px wide and the date beside the value was cut ("Oct 21, 2026" had 63 px for 69 px of text, "Dec 23, 2026" 50 px for 74 px — measured by the new check before the fix), and a tile with the "stale" mark and two wrapped changes was taller than its fixed height, which cut the 1-year line. A tile of the key line (`TileCard` `roomy`) is now at least the fixed height and grows with its content, the tiles of a row are equally tall, and the date goes under the value when the two do not fit one row. Every other tile on the site keeps its fixed height and one-line date (D-039). New in `economy.spec.ts` "one order for every country", at 1440 and 375 px, light and dark, owner and viewer: no value or date of the key line is cut and nothing passes a tile's bottom or right edge (the end dot of the 1-year line, drawn centred on the line's last point, is the one thing left out of the right-edge rule); and the same for a stale figure in the key line, a state the sample data did not have — the fake database's new switch `/__fake/economy?stalekey=1` makes GEL per USD late for that check only. The same check writes the pictures of T11 to `web/.tmp/page-order/`.
- 2026-12-24 — T9, CI's red run on ea18850 (run 51488770558: "one order for every country", 1440 and 375 px, "Georgia, owner: opening More data asked for" one request), cause found and fixed in the check: the check focused the "More data" line and pressed Enter with the count already running. Focusing the line makes the browser scroll it into view; on Georgia's longer page that brings the account links at the page's end ("Change password") on screen, and the framework fetches that page ahead — two requests marked as prefetch and one script file that carries no mark, which is the one CI counted. Measured here with every request logged: all three came 30–60 ms after the focus and three seconds before Enter, and none after it. The check now focuses the line, waits until the site has been asked for nothing for a full second, starts the count, presses Enter, and also requires that opening does not move the page. Nothing is left out that was counted before; with (4) above it counts more.
