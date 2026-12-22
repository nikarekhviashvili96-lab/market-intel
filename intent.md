---
id: intent
type: intent
title: განზრახვა — რას ვაშენებთ, ვისთვის და რატომ
status: accepted
version: "0.8"
updated: 2026-12-22
kind: website
related:
  - "[[plan]]"
  - "[[ADR-0001-foundation-and-sdlc-loop]]"
---

# განზრახვა (intent)

ეს ფაილი შენი იდეაა, სტრუქტურირებულად. მასზე დგას ყველაფერი დანარჩენი: სპეციფიკაცია (spec) ვერ დამტკიცდება, სანამ ეს ფაილი არ იქნება `accepted`, ხოლო გეგმა (plan) — სანამ მისი სპეციფიკაცია არ დამტკიცდება. ფაილს Claude ავსებს `/intent`-ით, შენთან საუბრით; დამტკიცება მხოლოდ შენი ბრძანებაა: `/approve intent`.

თითოეულ პუნქტს აწერია წყარო: **მფლობელი** — შენ თქვი ან გადაწყვიტე (თარიღით); **ჰიპოთეზა** — Claude-ის ვარაუდია და შენ უნდა დაადასტურო.

## 1. ხედვა

პირადი Market & Company Research პლატფორმა, რომელიც ჩემს არსებულ dashboard-ს (repo `lbs-wm-dashboard`) ნულიდან, პროფესიონალურად ანაცვლებს და შემდეგ კომპანიების ანალიზით, შეფასებით და Investment Committee-ით ფართოვდება. ძველი ცოცხალი რჩება, სანამ ახალი თითოეულ ნაწილს არ ჩაანაცვლებს. პროექტის ტიპი: website (AI ნაწილები შემდეგ ფაზებში, ცალკე spec-ით და evals-ით). — **მფლობელი**, 2026-11-14

არქიტექტურა ისე უნდა დაპროექტდეს, რომ შემდეგი ფაზების მოდულები მოგვიანებით გადაკეთების გარეშე დაემატოს (მაგ. ცალკე schema/მოდული თითო დომენზე: markets, companies, valuation, portfolio, journal). — **მფლობელი**, 2026-11-14

### v1-ის ფარგლები (მხოლოდ ეს შენდება ახლა) — **მფლობელი**, 2026-11-14

- **Data ფენა** — მონაცემების ჩამოტვირთვა, შენახვა, განრიგი.
- **Overview** — 6 ETF (SPY, QQQ, IWM, GLD, TLT, BNO): ფასი, დღიური ცვლილება, sparkline; US Treasury yield curve (11 ვადა, DGS1MO…DGS30) — დღეს vs 1 თვის vs 1 წლის წინ.
- **Economy (US)** — Fed Funds, headline CPI (CPIAUCSL, YoY), core CPI (CPILFESL, YoY), ევროზონის CPI, უმუშევრობა, რეალური GDP ზრდა (GDPC1), 10Y, 2Y, 2s10s, VIX; გრაფიკები: ინფლაცია vs Fed Funds, payrolls + უმუშევრობა.
- **Economy (Georgia)** — NBG-ის მონეტარული პოლიტიკის განაკვეთი, ოფიციალური GEL/USD და GEL/EUR (NBG), CPI (Geostat). ეტაპობრივად დაემატება სხვა სერიები.
- **News** — ორი ნაკადი: Markets და Georgia. Georgia-ში მხოლოდ ეკონომიკა/ფინანსები (NBG, ბანკები, ლარი, ბიუჯეტი, ინფლაცია); რეკლამა, ძველი და არარელევანტური ამბები გაიფილტროს. ყოველ ამბავს ნამდვილი წყარო და თარიღი.

### ძველი ვერსიის ხარვეზები, რომლებიც არ უნდა განმეორდეს — **მფლობელი**, 2026-11-14

- AI Digest-ის ციფრები არ ემთხვეოდა ცხრილს (სხვადასხვა/ძველი მონაცემი).
- „core CPI" ეწერა headline სერიაზე; ნომინალური GDP ეჩვენებოდა როგორც ზრდა.
- Georgia news-ში რეკლამა, ძველი სტატიები, არასწორი კატეგორიები; 20-დან 14 ამბავი „Global"-ში.
- წყაროდ „Finnhub" ეწერა, ბმული Google News-ზე მიდიოდა.
- ჩატვირთვისას არასწორი მნიშვნელობები (−100%), ტაბის სათაური „Create Next App".
- correlation matrix არადამაჯერებლად დაბალი (სავარაუდოდ თარიღები არ ემთხვეოდა); Monte Carlo „Prob. of 2×: 100%".

### Economy hub (the next scope) — **owner**, 2026-12-21

Written in English: since the owner's language decision of 2026-11-15 new text is English; the older sections keep the Georgian the owner approved.

- **One Economy section.** US Economy and Georgia — today two pages under Markets — become one section, "Economy", that stands next to Markets in the top navigation. — **owner**, 2026-12-21
- **One country template.** Every country page is the same page in the same order: "What is happening" (a short AI analysis with a Generate button), three or four key figures in one line, important news, and everything else folded under "More data" — no pages full of raw numbers. — **owner**, 2026-12-22 (replaces the line of 2026-12-21: "the same four blocks: indicators, calendar, news, and an intro paragraph")
- **"What is happening".** About 120–150 words of plain English (the length — **hypothesis**, SPEC-0018), written by AI only when the owner presses Generate, never on a schedule, from the country's stored figures and stored news items, checked by a guard before it is shown, the way the Digest is; it is stored and shown with its date until the owner presses again. The AI computes no number (§5, principle 4). — **owner**, 2026-12-22 (replaces "The intro paragraph", 2026-12-21: 3–5 sentences written from numbers only)
- **Generate on a country page:** at most 10 runs a day, one at a time, 5 minutes between runs, counted separately from the Digest. — **owner**, 2026-12-22
- **News on a country page:** only items that matter for the economy, financial stability, the financial sector or central banking. Georgia's country page shows the topics "Economy & finance" and "Banking" only. — **owner**, 2026-12-22
- **Three phases** — **owner**, 2026-12-21; the order of phases 2 and 3 — **owner**, 2026-12-22 (the five countries come before the Euro area, the United Kingdom and Japan); each gets its own spec:
  1. **Re-layout, no new data.** The United States and Georgia move into the Economy section on the one template, with what is stored today.
  2. **Emerging Markets: Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan** — one tab, "Emerging Markets", with its own country filter inside; a country appears only when it has a page, no empty entries. Indicators from the IMF's data service, the World Bank API and the five national banks — their exchange-rate files and, for the policy rate, their official pages (§5, "Economy hub — sources"); a monthly or daily official figure is preferred over an annual one. English-language news by the allowlist of outlets in its spec, some of it for the owner only. — **owner**, 2026-12-22 (replaces the line of 2026-12-21: "indicators from the IMF DataMapper / the World Bank API (annual or quarterly is enough), plus English-language news by an allowlist of outlets (Eurasianet, bne IntelliNews, Civil.ge and similar)")
  3. **Euro area, United Kingdom, Japan** — from FRED; they join the Economy tabs when they have pages.
- **A viewer's country page shows nothing of a source that is not shareable** — no empty tile, no link to its series, no credit line: the three empty National Bank of Georgia tiles are hidden from a viewer. — **owner**, 2026-12-22 (D-105)
- Not part of this scope: the Regulatory Newsletter — its own scope since 2026-12-22 (below). — **owner**, 2026-12-22 (until then: "the Regulatory Newsletter is not started (§4)", 2026-12-21)

What is still open about it is listed in §5, "Economy hub — to be settled in its specs".

### The menu — **owner**, 2026-12-22

- **Five sections:** Markets, Economy, News, Regulatory, Portfolio — at the top of a computer screen and, on a phone, as a bar at the bottom of the screen. — **owner**, 2026-12-22
- **No "Today" item.** The Market Intel logo opens the home page, and the home page shows "Today" and the date at its top. — **owner**, 2026-12-22
- **The tabs.** Markets: Overview, Digest, Weekly. Economy: Georgia, United States, Emerging Markets; the Euro area, the United Kingdom and Japan join when they have pages. News: Global, Investing, AI, Georgia. Regulatory: Radar, Newsletter. Portfolio: Watchlist, Portfolios, Analytics. A tab is shown once its page exists (Weekly, Investing and Newsletter arrive with their own specs). — **owner**, 2026-12-22; the last sentence — **hypothesis**
- **Old addresses redirect** to the new ones. — **owner**, 2026-12-22
- **A viewer** does not see the Portfolio button, nor any tab that is empty for them. This is what the menu shows, not the protection: what a viewer may read is decided on the server (§5, principle 8; G9). — **owner**, 2026-12-22; the second sentence restates principle 8
- **A sixth section, Companies, comes much later.** Adding a section must be easy — one entry in one list — but nothing of Companies is shown now. — **owner**, 2026-12-22; "one entry in one list" — **hypothesis** (SPEC-0018)

### News → Investing — **owner**, 2026-12-22

- **What it is.** Financial Times type stories: deals, M&A and IPOs; banks, private equity, private credit and hedge funds; markets and why they move; large companies' main stories. — **owner**, 2026-12-22
- **What is left out.** No "buy these stocks" articles and no ETF tips. Only free outlets whose articles open without a subscription: no FT, Bloomberg or WSJ. — **owner**, 2026-12-22
- **Nothing appears twice.** The Markets and Companies topics move from Global to Investing; Global keeps the world economy, central banks, trade and geopolitics; no headline is in both Global and Investing. — **owner**, 2026-12-22
- The rule is tested on real titles, but those titles are not put in the public repository. — **owner**, 2026-12-22

### Regulatory Newsletter — **owner**, 2026-12-22

Out of the non-goals (§4) since the owner's word of 2026-12-22; shown at Regulatory → Newsletter; built only after its spec (SPEC-0019) and plan are approved.

- **A monthly issue.** On the 3rd of every month an issue is written for the previous calendar month and kept on the site as a draft, for the owner only. Nothing is sent to anyone else. — **owner**, 2026-12-22
- **Generate newsletter.** The owner can also start an issue: a period, focus topics (counted by code, with no AI call), and the owner's own links. Next to each link is an optional box where the owner pastes the text (the IMF refuses scripts); pasted text is a source like any other, guarded the same way, and marked "Text pasted by you". — **owner**, 2026-12-22
- **Four standard topics:** (1) Recovery, Resolution and Deposit Insurance; (2) Banking Supervision and Capital; (3) Financial Stability; (4) Fintech, AI and Cyber. — **owner**, 2026-12-22
- **Left out unless very important:** enforcement actions or sanctions on a named person or firm, academic and working papers, insurance, securities, AML, anything from Reuters, and development banks' loans, projects and staff news. — **owner**, 2026-12-22
- **Size and form.** 12 to 15 items, fewer when fewer deserve it; "In short" at the top; each item with its institution, date, linked title, two or three sentences and "Why it matters"; a star on the most important items; a page on the site and a PDF of four or five pages (the browser's "Save as PDF"). — **owner**, 2026-12-22
- **The source is read on the day.** The original document is read when it can be read — a PDF included — not only the press release; the PDF reader `pypdf` is accepted for this (licence and dependencies checked, version pinned, tested on real PDFs). A source that could not be read is never described: it appears as title and link only. A source whose terms forbid AI use is withheld from the writer. — **owner**, 2026-12-22 (D-109)
- **The guard.** Every date, number and link in an issue is checked by code against the text that was read; a refused issue is not shown (G13). — **owner**, 2026-12-22
- **The title is Georgian** — the one exception to the English-only product (§3, §5): „საერთაშორისო რეგულირების მიმოხილვა — 2026 წლის დეკემბერი“, the same pattern for other periods. Everything else in an issue is English. — **owner**, 2026-12-22
- **How much a run may use.** The use threshold may be raised if reading PDFs needs it; the number is proposed in the spec. — **owner**, 2026-12-22
- **The Radar's sources** gain FINMA and the ESRB, after their terms were read; the ECB publications feed is repaired. — **owner**, 2026-12-22

### Weekly letter — **owner**, 2026-12-21 and 2026-12-22

Out of "later" (§4, "weekly brief"); shown at Markets → Weekly; built only after its spec (SPEC-0020) and plan are approved.

- **Two parts** — Investment and AI — in a story tone, about 600 words, with a "What is practical" line under each AI item; English. A thin week gives a shorter letter, never a filled one. — **owner**, 2026-12-21 (the trial format, approved as a starting point); the last sentence — **hypothesis** (SPEC-0020)
- **One system, two places.** The same storage, workflow, guard and Generate mechanism as the Regulatory Newsletter, shown at Markets → Weekly; the system carries both kinds of issue from the start. — **owner**, 2026-12-22
- **When.** Every Saturday at 09:30 Tbilisi time, for the week before; a draft on the site for the owner only; nothing is sent. — **owner**, 2026-12-22
- **Figures.** Every market figure comes from the stored prices; a figure that is not stored is not written (G14). — **owner**, 2026-12-21
- **The portfolio.** Only the owner's portfolio's and the benchmark's return in percent; no holding is named and no amount of money appears. — **owner**, 2026-12-22 ("answer (a). The writer gets only my portfolio's and the benchmark's return in percent; no holding is named."). **Open — the owner's choice:** ADR-0107 (proposed) recommends something narrower than these words — the two percentages are computed in the owner's own session and shown by code, and the writer is given nothing of the portfolio — because a scheduled letter has no session to compute them in. The owner decides by accepting or rejecting ADR-0107; until then this line does not say which, and the section is not built.
- **Causes.** A primary source first. Where none exists, one stored market headline may be cited, worded as that publisher's account and labelled "secondary source". With neither, the move is told without a cause. — **owner**, 2026-12-22; the last sentence — **hypothesis** (SPEC-0020)
- **AI items** link to the company's own post. The AI feeds gain Google's AI blog, Mistral and NVIDIA, after their terms are read; a feed whose terms forbid it is withheld from the writer. — **owner**, 2026-12-21 and 2026-12-22
- **"The week ahead"** is left out for now. — **owner**, 2026-12-22
- The owner's corrections after the first real issue are a step of the work. — **owner**, 2026-12-21

## 2. მიზნები

ყოველი მიზანი შენი წარმატების კრიტერიუმიდან მოდის (**მფლობელი**, 2026-11-14); „როგორ გავზომავთ" სვეტის ფორმულირება — **ჰიპოთეზა**, სანამ არ დაადასტურებ.

| ID | მიზანი | როგორ გავზომავთ | წყარო |
|---|---|---|---|
| G1 | ეკრანზე ყოველი ციფრი წყაროს მნიშვნელობას ემთხვევა | ავტომატური test ჩაწერილ fixture-ებზე: მოცემული `as_of` თარიღისთვის ეკრანის მნიშვნელობა = FRED/NBG/Geostat/Alpha Vantage-ის მნიშვნელობა | მფლობელი, 2026-11-14 |
| G2 | ყოველ ეკრანულ მაჩვენებელს აქვს რეესტრის ჩანაწერი; label და ერთეული რეესტრიდან მოდის | test: ეკრანზე არ არსებობს მაჩვენებელი რეესტრის ჩანაწერის გარეშე; label/ერთეული კოდში ხელით არ წერია | მფლობელი, 2026-11-14 |
| G3 | ყოველდღიური job idempotent-ია | test: ერთი და იმავე გაშვების ორჯერ შესრულება ბაზაში დუბლიკატს არ ქმნის | მფლობელი, 2026-11-14 |
| G4 | ერთი წყაროს მარცხი სხვებს არ აჩერებს; ეკრანზე ჩანს „stale, ბოლო განახლება: თარიღი" | test: ერთი წყარო იმიტირებულად გათიშულია → დანარჩენი ჩაიწერა, გათიშულს stale სტატუსი აქვს | მფლობელი, 2026-11-14 |
| ~~G5~~ | ~~Georgia news ფილტრი ზუსტია~~ — **v1-იდან ამოღებულია, გადატანილია roadmap-ში (v2, §4)**: v1-ის დასრულება ერთი კვირის ნაკადსა და ხელით მონიშვნას არ უნდა დაელოდოს | ~~~50 მონიშნულ ამბავზე precision ≥80%~~ | მფლობელი, 2026-11-14 |
| G6 | გვერდის გახსნა გარე API-ს არ იძახებს | test CI-ში | მფლობელი, 2026-11-14 |
| G7 | CI (build + tests + gitleaks) მწვანეა ყოველ PR-ზე; main დაცულია branch protection-ით | GitHub-ის PR-ის სტატუსი; main-ზე პირდაპირი push უარყოფილია | მფლობელი, 2026-11-14 |
| G8 | მობილურზე და light/dark რეჟიმში მუშაობს | ეკრანის შემოწმება ტელეფონის სიგანეზე, ორივე რეჟიმში (ხელით + screenshot) | მფლობელი, 2026-11-14 |
| G9 | ავტორიზაციის გარეშე მოთხოვნა (UI-ს გვერდის ავლით, პირდაპირ Supabase API-ზე) მონაცემს ვერ კითხულობს და ვერ წერს; მნახველი (`viewer`) ვერასდროს იღებს იმ წყაროს მონაცემს, რომელიც გასაზიარებლად მონიშნული არ არის; AI-ის ბაზის როლი ვერაფერს წერს | test: ავტორიზაციის გარეშე — 0 წაკითხული/ჩაწერილი სტრიქონი; viewer-თან — 0 სტრიქონი გაუზიარებელი წყაროდან; AI როლი — 0 ჩანაწერი | მფლობელი, 2026-11-14; გაფართოვდა 2026-11-15 |
| G10 | Every country page of the Economy section is built by one template | test: every country in the country list is rendered by the same page code with the same blocks in the same order; adding a country adds data (registry rows and one country entry) and no page code | owner, 2026-12-21; "the same blocks in the same order" instead of "the same four blocks" — owner, 2026-12-22; the measure — hypothesis |
| G11 | Every number in a country's "What is happening" analysis (until 2026-12-22: "intro paragraph") equals the stored number it was written from | the guard refuses a text that holds a number not among the facts the code gave the AI; a refused text is never shown — the owner still sees the Generate button and the last good text with its date; with no good text yet the block holds no analysis; tested on recorded cases, as the Digest's guard is | owner, 2026-12-21; changed 2026-12-22 (Generate, the last good text stays); the measure — hypothesis |
| G12 | Phase 1 of the Economy hub adds no data and loses none | test: the series, calendar items and news shown on Economy → United States and Economy → Georgia are exactly those the two pages show before the change; the old addresses lead to the new pages | owner, 2026-12-21 ("re-layout with no new data"); the measure — hypothesis |
| G13 | Every date, number and link in a newsletter issue is found in the source the item was written from, and a source that was not read is never described | the guard's tests on recorded cases: an issue with a number, date or link that is not in its item's source text is refused and not shown; an unread source appears as title and link only | owner, 2026-12-22 (the three rules of the Regulatory Newsletter); the wording and the measure — hypothesis (SPEC-0019) |
| G14 | Every figure in a Weekly letter equals the stored figure it was written from; no holding and no amount of money about the owner's portfolio appears in it, and no holding is given to the AI; every cause links to a stored source, a secondary one labelled as such; every AI item links to the company's own post | the guard's tests on recorded cases; a test that the files given to the writer hold no holding | owner, 2026-12-21 and 2026-12-22; the wording and the measure — hypothesis (SPEC-0020) |

G10–G12 come from the Economy hub scope (§1, **owner**, 2026-12-21). G13 and G14 come from the Regulatory Newsletter and the Weekly letter (§1, **owner**, 2026-12-22); they are two goals because the two specs trace to them separately — the owner may prefer one goal worded for both kinds.

## 3. ვისთვის

მე (მფლობელი) და ჩემ მიერ მოწვეული მნახველები, მხოლოდ კითხვის უფლებით. წვდომა Supabase Auth-ით: მხოლოდ მოწვევით, email + პაროლი; როლები `owner` / `viewer`. მნახველი ხედავს მხოლოდ იმ წყაროების მონაცემს, რომელთა პირობებიც გაზიარების უფლებას იძლევა (გადამოწმებულია `docs/domain/`-ში, ან მფლობელის აშკარა გადაწყვეტილებით, რომელიც იქვე, დასაბუთებით წერია). საჯარო გამოყენება, თავისუფალი რეგისტრაცია და გაყიდვა არ იგეგმება. — **მფლობელი**, 2026-11-15 (ცვლის 2026-11-14-ის „მხოლოდ მე"-ს)

პროდუქტის ინტერფეისი მხოლოდ ინგლისურია: ყველა წარწერა, შეტყობინება, შეცდომის ტექსტი, თარიღი და რიცხვის ფორმატი — en-US. — **მფლობელი**, 2026-11-15

One exception: the title of a Regulatory Newsletter issue is Georgian (§1, "Regulatory Newsletter"). Everything else stays English and en-US. — **owner**, 2026-12-22. Still open, for the owner to confirm in SPEC-0019: the twelve Georgian month names, and the form of the title when the period is not a calendar month (the spec's default writes the two dates day first, DD.MM.YYYY, which would be a second exception to en-US).

მომხმარებელი ფინანსისტია (ცენტრალური ბანკი, აუდიტი, valuation) და არა პროგრამისტი: კოდს არ კითხულობს, ყოველი ცვლილების შემდეგ იღებს მოკლე შეჯამებას (რა შეიცვალა, რატომ, რა ტესტმა გაიარა) და ერთ რამეს, რაც ეკრანზე უნდა შეამოწმოს. — **მფლობელი**, 2026-11-14

## 4. რას არ ვაკეთებთ (non-goals)

v1-ში არ შედის (roadmap — არქიტექტურა ამას უნდა იტევდეს). — **მფლობელი**, 2026-11-14

- **ფაზა 2:** Watchlist + კომპანიების ფინანსური ანგარიშგება (SEC EDGAR) + Peer Comparison (2–3 კომპანია გვერდიგვერდ, შაბლონები: General / Bank / Insurance; ერთი პერიოდი ყველასთვის — სხვადასხვა წლის გვერდიგვერდ ჩვენება = flag; „Adj." მაჩვენებლებს ჩვენ ვითვლით raw statements-იდან ერთი განმარტებით; ერთი ვალუტა, კურსი ჩანს; N/A ახსნილია).
- **ფაზა 3:** Valuation Engine — Damodaran-ის სტილის DCF (4 driver: revenue growth, operating margin, cost of capital, sales-to-capital), multiples, reverse DCF, sensitivity, bear/base/bull; Damodaran-ის საჯარო datasets (ERP, industry betas, country risk premium). Boeing-ის LBS მოდელი = eval.
- **ფაზა 4:** Decision Journal + Portfolio/WM Analytics (Sharpe, beta, VaR, correlation, Monte Carlo, blended benchmark).
- **ფაზა 5:** AI Valuation Analyst (story → driver-ები დასაბუთებით, Writer + Critic; report writer read-only) → Investment Committee (bull / bear / risk / chair agent-ები, საბოლოო memo, ჩანაწერი Decision Journal-ში). AI ციფრს არ ითვლის, მხოლოდ Engine-ის შედეგებს იყენებს. გრძელი გაშვებები GitHub Actions-ზე, არა Vercel-ზე.
- **ფაზა 6:** Regulatory Radar (FSB/BIS/SRB/EBA/IMF) → AI Digest → Telegram; n8n ორკესტრაცია (არსებული VPS).
- **ფაზა 7:** PDF ატვირთვა (Lion Finance, ქართული კომპანიები reportal.ge-დან) → extraction გვერდის მითითებით → აუდიტორის შემოწმებები → ქართული peer comparison → Excel export.
- **v2 — Georgia news ფილტრის სიზუსტე (ყოფილი G5):** მფლობელის მიერ მონიშნულ ~50 ამბავზე precision ≥80% (ნაჩვენები ამბებიდან ≥80% რელევანტურია); მონიშვნა ტესტის fixture ხდება; AI ფილტრი — მხოლოდ თუ წესები 80%-ს ვერ მიაღწევს, ცალკე spec-ით. — **მფლობელი**, 2026-11-14
- **შემდეგ:** challenger benchmarks (TradingAgents, AI Hedge Fund, damodaranbot.com — forward-only შედარება), ETF Lens, Georgia მოდული, ქართული ბანკების peer პანელი, ~~weekly brief~~, stress tests.
  - "weekly brief" is no longer "later": it is the Weekly letter, in scope since 2026-12-22 (§1, "Weekly letter"). — **owner**, 2026-12-22
- ~~**Regulatory Newsletter — not started.** It is not part of the Economy hub and nothing of it is built until the owner says so. — **owner**, 2026-12-21~~ — no longer a non-goal: the owner said so on 2026-12-22; it is in scope (§1, "Regulatory Newsletter"). Still not done: sending an issue to anyone (email, Telegram, a public page). — **owner**, 2026-12-22
- **A section "Companies"** in the menu comes much later; nothing of it is shown now (§1, "The menu"). — **owner**, 2026-12-22
- **"The week ahead"** in the Weekly letter — left out for now. — **owner**, 2026-12-22
- **News outlets left out:** the Financial Times, Bloomberg, The Wall Street Journal and any outlet behind a subscription (News → Investing); Trend (country news). — **owner**, 2026-12-22

სხვა:
- საჯარო გამოყენება, თავისუფალი რეგისტრაცია, გაყიდვა — **მფლობელი**, 2026-11-14; 2026-11-15-იდან მოწვეული მნახველები (`viewer`, მხოლოდ კითხვა) დაშვებულია (§3). — **მფლობელი**, 2026-11-15
- სამსახურის (NBG) შიდა მასალა — მხოლოდ საჯარო მონაცემები. — **მფლობელი**, 2026-11-14

## 5. შეზღუდვები, რომლებსაც ვერ ავცდებით

### არქიტექტურის პრინციპები (სავალდებულო) — **მფლობელი**, 2026-11-14

1. **4 ფენა: Data → Engine → AI → UI.** UI მხოლოდ კითხულობს ბაზიდან; გვერდის გახსნისას გარე API არასდროს გამოიძახება.
2. **Point-in-time მონაცემები:** append-only, ყოველ ჩანაწერს `as_of` და წყარო; ძველი მნიშვნელობა არ იშლება.
3. **სერიების რეესტრი:** ყოველ სერიას — ID, წყარო, ზუსტი განმარტება, ერთეული, სიხშირე, ტრანსფორმაცია (მაგ. YoY). ეკრანზე label რეესტრიდან მოდის.
4. **გამოთვლები deterministic Python-ში, tests-ით.** LLM ციფრს არასდროს ითვლის.
5. **წყაროს მარცხი იზოლირებულია:** ერთი წყაროს შეცდომა სხვებს არ აჩერებს; ეკრანზე ჩანს „stale, ბოლო განახლება: თარიღი".
6. **Secrets მხოლოდ env-ში** (`.env`, GitHub Secrets, Vercel env), არასდროს რეპოში ან ჩატში. API-ებზე spend limit პირველივე დღიდან.
7. **გარანტიები კოდით, არა ტექსტით.** ყოველი „არასდროს/ყოველთვის" წესი, სადაც შესაძლებელია, hook-ით ან CI-ით მოწმდება: secrets (gitleaks pre-commit + იგივე CI-ში), ტესტები სამუშაოს დასრულებამდე (stop hook), main-ზე პირდაპირ push-ის აკრძალვა (branch protection), „გვერდი გარე API-ს არ იძახებს" (test CI-ში). ადგილობრივი hook გვერდს ავლის `--no-verify`-ით, ამიტომ კრიტიკული შემოწმება CI-შიც მეორდება. hook-ებისა და `.claude/settings`-ის შეცვლა მხოლოდ მფლობელის თანხმობით. თუ რომელიმე წესის hook-ად ქცევა შეუძლებელია — ეს მფლობელს ეცნობება.
8. **უფლებები სერვერის მხარეს.** ყველა Supabase ცხრილზე RLS ჩართულია; ჩაწერა მხოლოდ ingestion-ის service role-ით, კითხვა მხოლოდ ავტორიზებული მომხმარებლით. UI-ში ელემენტის დამალვა დაცვად არ ითვლება.
9. **ტესტები ცოცხალ API-ზე არ არის დამოკიდებული.** წყაროების პასუხები ერთხელ ჩაიწერება fixture-ებად; ტესტები მათზე ეშვება. ცოცხალი API-ს შემოწმება ცალკე, ყოველდღიური smoke test-ია.

### Stack — მფლობელის ნაგულისხმევი არჩევანი (საბოლოოდ ეტაპ 3-ის ADR-ით) — **მფლობელი**, 2026-11-14

Next.js + Tailwind (UI); Supabase Postgres (data, auth; free tier — მეორე პროექტი ჩაეტევა; 7 დღის უმოქმედობაზე pause — ყოველდღიური job ამას აგვაცილებს); Vercel Hobby (UI hosting, პირადი გამოყენება; function ≤300 წმ); Python (ingestion + გამოთვლები + tests); GitHub Actions (CI + ყოველდღიური cron; მოგვიანებით გრძელი AI გაშვებებიც). ფაზა 6-დან განრიგი n8n-ზე გადადის — ერთ დროს მხოლოდ ერთი scheduler. Railway/Oracle არ გვჭირდება, თუ მუდმივი backend სერვერი არ დაგვჭირდა. tier-ების ზღვრები (pause, 300 წმ, მოთხოვნების ლიმიტები) — **ჰიპოთეზა**, ეტაპ 2–3-ზე ოფიციალურ წყაროში გადამოწმდება და `docs/domain/`-ში ჩაიწერება.

### მონაცემთა წყაროები — **მფლობელი**, 2026-11-14

- FRED (უფასო): yield curve, მაკრო სერიები.
- Alpha Vantage free (25 req/დღე): ETF quotes; Yahoo მხოლოდ ისტორიისთვის, fallback-ით. Yahoo რჩება — მფლობელი მას სხვა პროექტში წარმატებით იყენებდა (**მფლობელი**, 2026-11-14). გზა: Yahoo ოფიციალური API არ აქვს, ამიტომ ის ცალკე, იზოლირებული წყაროა — დღეში ერთი ჯგუფური მოთხოვნა 6 ETF-ზე, მარცხი = stale და არა შეცდომა სხვაგან, ტესტები მხოლოდ fixture-ებზე, ბიბლიოთეკის ვერსია დაფიქსირებული; Yahoo-ს წესების (ToS) ტექსტი ეტაპ 2-ზე გადამოწმდება და `docs/domain/`-ში ჩაიწერება (**ჰიპოთეზა**, 2026-11-14).
- NBG: განაკვეთი, ოფიციალური კურსები; Geostat: CPI.
- News — Markets: Finnhub. Georgia: პირდაპირი RSS ქართული ეკონომიკური გამოცემების ინგლისურენოვანი ვერსიებიდან და NBG-ის ინგლისურენოვანი პრეს-რელიზებიდან (ზუსტი სია და თითოს ToS — ეტაპ 2-ზე); Google News RSS — მხოლოდ თუ პირდაპირი წყარო არ არსებობს და ბმული ნამდვილ სტატიამდე იხსნება. ყოველ ამბავს წყაროდ ის გამოცემა აწერია, რომლის ბმულიც არის. (**მფლობელი (დაეთანხმა რეკომენდაციას)**, 2026-11-14)
- News — the tabs since 2026-12-22 (the line above stays as approved; "Markets" in it is the tab now called Global): Global — Finnhub's headlines on the world economy, central banks, trade and geopolitics. Investing — Finnhub's headlines on markets and companies, and free feeds whose articles open without a subscription, each accepted by the owner feed by feed in SPEC-0021, knowing its terms; no FT, Bloomberg or WSJ. — **owner**, 2026-12-22. Each new Investing feed is owner-only, title and link only, and never given to an AI model — **hypothesis** (SPEC-0021's proposal; the owner's precedent of 2026-12-22 for country news: owner only where terms are not found or say personal use).
- News — AI: the AI companies' own posts; Google's AI blog, Mistral and NVIDIA are added after their terms are read. — **owner**, 2026-12-22
- Regulatory Radar: FINMA and the ESRB are added after their terms were read. — **owner**, 2026-12-22
- Newsletters (the Regulatory Newsletter and the Weekly letter): the stored Radar and News items, each source read on the day; the owner's own links, with text the owner pastes; `pypdf` to read PDFs — the one package the owner accepted for this (2026-12-22, D-109). — **owner**, 2026-12-22
- (ფაზა 2+) SEC EDGAR (User-Agent email-ით); Damodaran-ის datasets.
- API keys (FRED, Alpha Vantage, Finnhub) ჯერ არ მაქვს — როცა დასჭირდება, Claude მეტყვის სად ავიღო და რომელ ფაილში ჩავწერო ხელით.

### სხვა შეზღუდვები — **მფლობელი**, 2026-11-14

- თვიური runtime ხარჯი v1-ში ≈ $0 (უფასო tier-ები).
- Claude Pro ლიმიტი: v1 პატარა ნაბიჯებად; Sonnet ნაგულისხმევად, Opus — გეგმასა და დიაგნოზზე.
- Windows + Git Bash; `gate.py` ~4.5 წთ ჩუმად მუშაობს — ნორმაა.
- მხოლოდ საჯარო მონაცემები.
- ძველი dashboard (`lbs-wm-dashboard`) ცოცხალი რჩება, სანამ ახალი თითოეულ ნაწილს არ ჩაანაცვლებს.
- **ენა: პროდუქტში ყველაფერი ინგლისურად** — UI, label-ები, რეესტრი, ამბები (Georgia ნაკადიც ინგლისურენოვანი წყაროებიდან); ქართული ტექსტი პროდუქტში არ იქნება. — **მფლობელი**, 2026-11-14. პროექტის დოკუმენტები (intent, spec, ADR) ძრავის წესით ქართულად რჩება, რადგან მათ მფლობელი კითხულობს — **ჰიპოთეზა**.
  - One exception since 2026-12-22: the Georgian title of a Regulatory Newsletter issue (§1, §3). — **owner**, 2026-12-22
- **Repo public-ია** — branch protection და CI უფასოა; secrets რეპოში არ ხვდება (gitleaks ლოკალურად და CI-ში). — **მფლობელი**, 2026-11-14
- ევროზონის CPI „Economy (US)" გვერდზე რჩება შედარების ხაზად, მკაფიო label-ით. — **მფლობელი (დაეთანხმა რეკომენდაციას)**, 2026-11-14

### Claude-ის გადაწყვეტილებები მშენებლის შემოწმების შემდეგ — **ჰიპოთეზა**, 2026-11-14 (შეგიძლია შეცვალო)

- **ახალი, სუფთა Supabase პროექტი;** ძველი dashboard-იდან მონაცემი, schema ან auth არ გადმოდის — ძველი უბრალოდ ცოცხალი რჩება.
- **რევიზიები (point-in-time):** ყოველ ჩანაწერს აქვს დაკვირვების თარიღი, `as_of` (როდის მივიღეთ) და წყარო; თუ წყარომ ძველი მნიშვნელობა გადახედა (მაგ. GDP, payrolls), ახალი სტრიქონი ემატება, ძველი არ იშლება; ეკრანი უახლეს ვერსიას აჩვენებს.
- **ETF ფასის განმარტება:** ფასი და დღიური ცვლილება — Alpha Vantage-ის close; sparkline — Yahoo-ს ისტორია. ერთი ციფრი = ერთი წყარო, ეკრანზე წყარო ჩანს; Yahoo ფასს აჩვენებს მხოლოდ მაშინ, როცა Alpha Vantage ჩავარდა, და ეს ეკრანზე წერია.
- **განახლების რიტმი:** ერთი ყოველდღიური გაშვება დილით თბილისის დროით (აშშ-ის ბაზრის დახურვის შემდეგ); stale ზღვარი თითო სერიას სიხშირის მიხედვით აქვს (დღიური, თვიური, კვარტალური), რეესტრში; შაბათ-კვირა და დღესასწაული stale-ად არ ითვლება.
- **ისტორიის სიღრმე პირველ დღეს:** მაკრო (FRED, NBG, Geostat) — 10 წელი; ETF — 1 წელი. — **მფლობელი (დაეთანხმა რეკომენდაციას)**, 2026-11-14
- **Georgia news ფილტრი v1-ში — წესებით, AI-ის გარეშე:** წყაროების თეთრი სია + საკვანძო სიტყვები (NBG, bank, lari, budget, inflation…) + რეკლამისა და 7 დღეზე ძველის აკრძალვა. — **მფლობელი (დაეთანხმა რეკომენდაციას)**, 2026-11-14. Georgia news ნაკადი v1-ში რჩება ამ წესებით; სიზუსტის გაზომვა (ყოფილი G5) — v2 (§4). — **მფლობელი**, 2026-11-14

### v1-ის ფარგლებში გადასაწყვეტი (ეტაპ 2-ზე, spec-ში) — **მფლობელი**, 2026-11-14

ეს საკითხები intent-ს არ აჩერებს; თითოეული v1-ის spec-ში გადაწყდება ან ოფიციალურ წყაროში გადამოწმდება და `docs/domain/`-ში ჩაიწერება, სანამ spec დამტკიცდება. ფრჩხილებში — Claude-ის რეკომენდაცია (**ჰიპოთეზა**).

1. „რეალური GDP-ის ზრდის" განმარტება (რეკ.: QoQ SAAR, როგორც BEA აქვეყნებს, label-ში ეწერება).
2. სერიების ზუსტი ID-ები: payrolls, ევროზონის CPI, უმუშევრობა, VIX (რეკ.: PAYEMS, UNRATE, VIXCLS; ევროზონის HICP — FRED-ზე არსებული სერია, გადასამოწმებელი).
3. ერთეულები: 2s10s (რეკ.: bp), ETF-ის დღიური ცვლილება (რეკ.: % წინა close-იდან).
4. „spend limit პირველი დღიდან"-ის მნიშვნელობა (რეკ.: v1-ში არცერთ სერვისს ბარათი არ ებმება; ფასიანი API გამოჩნდება — ჯერ limit, მერე გასაღები).
5. ძველი dashboard-ის ნაწილის ჩანაცვლების კრიტერიუმი (რეკ.: ახალი გვერდი 7 დღე მწვანეა G1–G4-ზე და მფლობელმა ეკრანზე შეადარა).
6. გადაუმოწმებელი ფაქტები: Yahoo-ს ToS და ბიბლიოთეკის მდგრადობა; Alpha Vantage-ის ლიმიტი და უფასო endpoint-ები; Supabase-ის pause; Vercel-ის 300 წმ; NBG/Geostat-ის მანქანური წყარო; ინგლისურენოვანი ქართული ეკონომიკური წყაროების საკმარისობა.
7. „ტესტები დასრულებამდე" — Stop hook-ის გაფართოება პროექტის ტესტებზე (harness-ის ცვლილება — მხოლოდ მფლობელის თანხმობით, ეტაპ 3–4-ზე).
8. main-ის დაცვის პრაქტიკული შემოწმება: PR-ზე `gates` მწვანეა და მის გარეშე merge იბლოკება.
- **NBG / Geostat:** ავტომატურად, ოფიციალური მანქანურად წასაკითხი წყაროდან (API ან ოფიციალური ფაილი); რომელი არსებობს — ეტაპ 2-ზე გადამოწმდება. ხელით შეყვანა მხოლოდ უკანასკნელ გამოსავლად და შენი თანხმობით.

### Economy hub — sources — **owner**, 2026-12-21

- Phase 3 (Euro area, United Kingdom, Japan): FRED. — **owner**, 2026-12-21 (phase 2 until 2026-12-22)
- Phase 2 (Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan) — **owner**, 2026-12-22 (replaces the line of 2026-12-21: "the IMF DataMapper / the World Bank API for indicators; English-language news from an allowlist of outlets (Eurasianet, bne IntelliNews, Civil.ge and similar)"):
  - **Indicators:** the IMF's data service (SDMX, in place of the DataMapper, which refuses scripts and does not mark forecasts), the World Bank API, and the five national banks' exchange-rate files. A monthly or daily official figure is preferred over an annual one. The sources one by one, each with its terms, are the rows of SPEC-0018.
  - **The policy rate** is read from the official page of each of the five central banks, as its own step after the figures. A value outside a plausible range, or a page whose shape changed, is refused; the figure shows its date; it is marked stale when it cannot be read; it is owner only where the bank's terms are not found. Until that step is built, any policy rate known to be behind the bank's own page is left out, Armenia's included.
  - **News:** an allowlist of feeds verified for a feed and its terms in SPEC-0018 — shareable where the terms allow reuse, owner only where terms are not found. The Times of Central Asia and 24.kg are owner-only headlines with a link, for the owner's personal use, never shared with a viewer. Trend stays out. Civil.ge stays Georgia's. Only title, link, outlet and date are stored.
  - **Before the analysis is built,** each feed's terms on AI use are read, and a feed is withheld from the writer if its terms forbid it.
  - **No title of an outlet whose terms say personal use or forbid reuse** is written into the public repository — only counts (D-106).
- Not verified, and nothing is built on it before it is: which series each source really carries for each country and how current they are; each source's terms (may an invited viewer see the data — §3); request limits; whether each outlet offers a feed and what its terms allow. Each is read in the source's own documentation at the spec of its phase and recorded, dated, in `docs/domain/`. — **hypothesis**, 2026-12-21
- The principles above hold unchanged: pages read only the database (1), append-only with `as_of` (2), every shown figure has a registry row (3), the AI computes no number (4), one source failing does not stop the others (5).

### Economy hub — to be settled in its specs — **owner**, 2026-12-21 (the owner asked for every open question to be written here instead of asked)

These do not hold up the intent. Each is settled in the spec of the phase named, where the owner approves it; in brackets is Claude's recommendation (**hypothesis**).

1. **Phase 1 — what stays under Markets.** (Rec.: Overview, News, the Regulatory Radar and the Digest stay under Markets unchanged; only US Economy and Georgia move.) **Answered — owner, 2026-12-22:** Markets keeps Overview and Digest, and gains Weekly; News and Regulatory are sections of their own, and the Radar is Regulatory → Radar (§1, "The menu"). The recommendation held for phase 1 only.
2. **Phase 1 — Georgia's blocks beyond the four.** The Georgia section today shows more than indicators, calendar and news. (Rec.: phase 1 keeps every block shown today — G12; what does not fit the four blocks goes into one "More for this country" area of the same template, filled from data, so the page code still has no country-specific branch — G10.)
3. **Phase 1 — the calendar block for a country with no stored calendar.** (Rec.: the block shows only release dates that are stored; with none stored it says "No calendar yet" rather than being invented or hidden silently.)
4. **Phase 1 — addresses and the first page.** (Rec.: `/economy/united-states`, `/economy/georgia`; the old `/markets/us-economy` and `/markets/georgia` addresses redirect; "Economy" opens on the United States; no cross-country comparison page in phase 1.) **Changed — owner, 2026-12-22:** Economy's tabs start with Georgia, and old addresses redirect; that "Economy" therefore opens on Georgia, its first tab — **hypothesis** (SPEC-0018). The addresses of the new News and Regulatory pages are still open (SPEC-0018 §9).
5. **Phase 1 — the order in the top navigation, also on a phone.** (Rec.: Today · Markets · Economy · Portfolio.) **Answered — owner, 2026-12-22:** Markets · Economy · News · Regulatory · Portfolio; on a phone a bar at the bottom of the screen; no "Today" item — Today is the home page behind the logo (§1, "The menu").
6. **All phases — the common indicator list.** (Rec.: one list for every country — policy rate, inflation (headline and, where published, core), unemployment, real GDP growth, a 10-year government yield where one exists, the exchange rate against the US dollar; a country shows the ones it has, a missing one is left out with no empty tile.) **Answered in part — owner, 2026-12-22:** a country page shows three or four key figures in one line and everything else under "More data" (§1); "no empty tile" now also holds for a viewer (D-105). Which figures are the key ones for each country is settled in SPEC-0018.
7. **The intro paragraph — when it is rewritten, by which model, at what cost.** (Rec.: rewritten only when a number it cites changes, at most once a day, in the existing Digest workflow; the same model class as the Digest; a monthly cost ceiling stated in the spec and enforced in code; §5 "runtime cost ≈ $0" is already exceeded by the Digest, so the ceiling is the owner's number.) **Answered — owner, 2026-12-22:** written only when the owner presses Generate, never on a schedule and not when a number changes; at most 10 runs a day, one at a time, 5 minutes between runs, counted separately from the Digest (§1). The model is left to SPEC-0018 (its proposal: the Digest's model class, on the owner's subscription, so the ceiling is the number of runs, not a sum of money).
8. **The intro paragraph — which numbers it may cite, and who sees it.** (Rec.: only the country's own indicators shown on the same page, each with its date; a viewer sees the paragraph only when every source it cites may be shared.) **Widened — owner, 2026-12-22:** the analysis is also built from the country's stored news items (§1); the rest of the recommendation is followed by SPEC-0018.
9. **Phase 3 (the Euro area, the United Kingdom, Japan; phase 2 until 2026-12-22) — "from FRED" where FRED's copy is late or discontinued.** FRED republishes other agencies' series, some with a long delay. (Rec.: a series is used only if FRED's copy is current by the registry's stale rule; otherwise that indicator is left out for that country and named in the spec, not replaced by a second source without the owner's yes.)
10. **Phase 2 (the five countries; phase 3 until 2026-12-22) — annual and quarterly figures, and forecasts.** The IMF DataMapper mixes actual figures with forecasts. (Rec.: every figure shows its period, e.g. "2025, annual"; a forecast is shown only if labelled "IMF forecast", never as an actual.)
11. **Phase 2 (the five countries) — the news allowlist.** Which outlets exactly, how an item is assigned to a country, and whether Civil.ge — a Georgian outlet — belongs to Georgia's news rather than to the five countries'. (Rec.: an outlet list per phase-3 spec, each verified for a feed and its terms; an item is assigned by a country word list, as Georgia's Google News allowlist does; Civil.ge feeds Georgia only.) **Answered — owner, 2026-12-22:** the allowlist is SPEC-0018's; The Times of Central Asia and 24.kg are added as owner-only headlines with a link, for the owner's personal use; Trend stays out; Civil.ge feeds Georgia only (§5, "Economy hub — sources").
12. **Phase 2 (the five countries) — one page per country, or one regional page.** (Rec.: one page per country on the one template — G10; a regional comparison table can follow as its own spec.) **Answered — owner, 2026-12-22:** one tab, "Emerging Markets", with a country filter inside; each country has its own page on the one template, and appears only when it has a page.
13. **Order of work.** (Rec.: phase 1 is specified and built first; phases 2 and 3 are specified only after phase 1 is live, each after its sources are verified.) **Answered — owner, 2026-12-22:** Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia and Azerbaijan come before the Euro area, the United Kingdom and Japan (§1, phases 2 and 3). Inside the five countries' spec the owner accepted the steps in this order: the new menu and the new page order on the two existing pages; the five pages with figures; the policy rate from the central banks' pages; country news; the analysis with Generate.
14. **When a country has little data.** A country of the five (phase 2) may have a few annual figures and no calendar. (Rec.: a country is shown once it has at least three indicators of the common list; a block with nothing stored says so in one line — "No calendar yet" — and is never filled with something else; the page is still the one template.)
15. **The intro paragraph on old or annual figures.** G11 checks that numbers match, not that they are recent. (Rec.: the paragraph names the period of every figure it cites; when a country's newest figure is older than 18 months no paragraph is written and the block is left out.)

Who sees the Economy section is already settled by §3: the owner and invited viewers, signed in; nothing is public. — **owner**, 2026-11-15

Decided by Claude after the builder check — **hypothesis**, 2026-12-21 (the owner can change any of them):

- **The inventory of Georgia's blocks** is taken from the live Georgia page when the phase-1 spec is written, and every block on it is kept (question 2, G12).
- **Where a country lives.** Its series are registry rows added by a migration, as every series is today; the country itself (name, address, which registry rows, which news) is one entry in a list in the code. Whether that list should be a table is a stage-3 question (an ADR).
- **One guard, not two.** The intro paragraph uses the Digest's guard code rather than a copy; how that is done without weakening the Digest's own tests is a stage-3 question (an ADR).

## 6. როგორ ვაშენებთ

ძრავის სამუშაო წესები ([[docs/adr/README]], `scope: engine`) პროექტს ნაკრებთან ერთად მოჰყვება და შენგან დამტკიცებას არ ელოდება. პროექტის საკუთარი პრინციპები — §5-ის „არქიტექტურის პრინციპები".

- main-ზე პირდაპირ არაფერი: ყოველი სამუშაო ცალკე branch-ზე და PR-ით. — **მფლობელი**, 2026-11-14
- გადაწყვეტილებები Claude-ს შემოაქვს არგუმენტით და ერთი რეკომენდაციით, არა ვარიანტების სიით. — **მფლობელი**, 2026-11-14
- ინტერვიუ ჯგუფებად, მაქსიმუმ 5 კითხვა ერთ ჯერზე, თითოს რეკომენდებული პასუხით. — **მფლობელი**, 2026-11-14

## 7. ღია კითხვები — ინტერვიუ, რაუნდი 1

რაუნდი 1-ის ხუთივე კითხვას მფლობელმა უპასუხა 2026-11-14; პასუხები თავის ადგილასაა (§2, §5). მშენებლის შემოწმების ორ კითხვასაც მფლობელმა უპასუხა 2026-11-14 (§5). ღია კითხვა აღარ არის.

Economy hub (2026-12-21): the owner asked for every open question to be written into the document instead of asked. They are in §5, "Economy hub — to be settled in its specs" (15, each with a recommendation), and none of them holds up the intent.

The menu, the newsletters and News → Investing (2026-12-22): the owner's decisions of that day are written where they belong (§1, §2, §4, §5), and the answered questions of §5 carry their answer and its date. What is still open is not written here as decided; each is asked in the spec named, with a default, and none of them holds up the intent:

SPEC-0018 §9 — Azerbaijan's policy rate before the central banks' pages are read; whether Kazakhstan's policy rate is shared with viewers; the policy-rate reader's three numbers (the plausible range, the largest jump, the days until "stale"); whether a feed whose terms cannot be found may be given to the writer; the addresses of the new News and Regulatory pages; a viewer's key figures on Georgia's page after D-105.

SPEC-0019 §9 — the use threshold (the number the owner asked to be proposed); the twelve Georgian month names and the title's form for a period that is not a calendar month; how long the owner's links and pasted texts are kept.

SPEC-0020 §9 and ADR-0107 — the portfolio section: the owner's words (the writer gets the two percentages) or ADR-0107's recommendation (shown by code, nothing to the writer); the marks of OpenAI's and NVIDIA's posts; one count of Generate runs for both kinds of issue or one each; the use threshold of a weekly run.

SPEC-0021 §9 — whether a Finnhub headline about AI shows in the AI tab only; one yes or no for each proposed Investing feed.

## 8. წყაროები

- მფლობელის იდეა და მოთხოვნები — სესიის პირველი შეტყობინება, 2026-11-14.
- ძრავი და მისი გადაწყვეტილებები: `README.md`, [[docs/adr/README]].
- ტიპის სახელმძღვანელო: `docs/guides/website.md`.
- The owner's decisions of 2026-12-22 — two messages: the first is recorded in `tasks/todo.md`, D-103; the second (the menu, SPEC-0018 to SPEC-0020, D-105, D-106, D-109, the Investing tab) is quoted in the specs that carry it: SPEC-0018 (the menu, the country page, Emerging Markets), SPEC-0019 (Regulatory Newsletter), SPEC-0020 with ADR-0107 (Weekly letter), SPEC-0021 (News → Investing). They are named without links because they are drafts not yet merged.

## ცვლილებების ისტორია

- 0.8 — 2026-12-22 — Reopened (draft) on the owner's word: the new menu and the four specs SPEC-0018 to SPEC-0021, so that the intent and the specs agree. §1 — the country page's new order and "What is happening" on Generate only (replace the four blocks and the intro paragraph), Generate's limits, country news, the five countries before the Euro area, the United Kingdom and Japan, a viewer sees no empty tile (D-105); new scopes: the menu (five sections, no Today item, a bottom bar on a phone, Companies much later), News → Investing, the Regulatory Newsletter (out of the non-goals), the Weekly letter (out of "later"). §2 — G10 and G11 reworded, G13 and G14 added. §3, §5 — one exception to English-only: the newsletter's Georgian title. §4 — the newsletter and the weekly brief struck from the non-goals; Companies, "the week ahead" and the left-out outlets added. §5 — sources: the IMF's data service, the national banks' files and official pages for the policy rate, the news allowlist, the Investing and AI feeds, FINMA and the ESRB, `pypdf`; questions 1, 4–8 and 11–13 carry the owner's answers, 9–12 and 14 the new phase numbers. §7 — what is still open, by spec. Not decided here: ADR-0107 against the owner's words on the portfolio. Re-approval: `/approve intent`.

- 0.7 — 2026-12-21 — Builder check: 7 questions — 1 already answered, 3 decided myself (hypothesis), 3 asked the person
- 0.7 — 2026-12-21 — Reopened (draft) on the owner's word: the Economy hub. §1 — the new scope (one Economy section next to Markets, one country template with indicators, calendar, news and a guarded AI intro paragraph, three phases); §2 — G10–G12; §4 — the Regulatory Newsletter is not started; §5 — its sources (not verified yet) and 15 questions to be settled in its specs, each with a recommendation, written here instead of asked, as the owner asked. Nothing older was changed. Re-approval: `/approve intent`.
- 0.6 — 2026-11-15 — ხელახლა გაიხსნა (draft) მფლობელის გადაწყვეტილებით: §3 — მფლობელი + მოწვეული მნახველები (მხოლოდ კითხვა, როლები owner/viewer, გაზიარება მხოლოდ გადამოწმებული პირობების მქონე წყაროებზე); §4 — non-goal რჩება საჯარო გამოყენება, თავისუფალი რეგისტრაცია და გაყიდვა; §2 — G9 გაფართოვდა: მნახველი გაუზიარებელი წყაროს მონაცემს ვერ იღებს, AI-ის ბაზის როლი ვერაფერს წერს; §3 — ინტერფეისი მხოლოდ ინგლისურად, თარიღი და რიცხვი en-US ფორმატით. ხელახალი დამტკიცება: `/approve intent`.
- 0.5 — 2026-11-14 — G5 v1-იდან ამოღებულია და roadmap-ში (v2) გადატანილია; Georgia news ნაკადი v1-ში რჩება წესებით. დარჩენილი ღია საკითხები (8) — §5 „v1-ის ფარგლებში გადასაწყვეტი", ეტაპ 2-ზე.
- 0.4 — 2026-11-14 — მშენებლის შემოწმების ორი პასუხი: ისტორია 10 წ. (მაკრო) / 1 წ. (ETF); Georgia news ფილტრი წესებით, AI-ის გარეშე. repo public-ია. §7 ცარიელია.
- 0.3 — 2026-11-14 — რაუნდი 1-ის პასუხები: Yahoo რჩება (იზოლირებული წყარო), Georgia news პირდაპირი წყაროებიდან, repo public, G5 = precision ≥80%, პროდუქტი მთლიანად ინგლისურად.
- 0.3 — 2026-11-14 — მშენებლის შემოწმება: 7 კითხვა — 1 უკვე ნაპასუხები, 4 თავად გადავწყვიტე (ჰიპოთეზა), 2 ადამიანს ვკითხე
- 0.2 — 2026-11-14 — §1-ში მფლობელის იდეა მისივე სიტყვებით; v1-ის ფარგლები, roadmap (§4), პრინციპები, stack და წყაროები (§5), წარმატების კრიტერიუმები → G1–G9 (§2); §7 — ინტერვიუს პირველი რაუნდი (5 კითხვა). `kind: website`.
- 0.1 — 2026-10-11 — ცარიელი ჩონჩხი ძრავის ნაკრებიდან: §1-ში შენი იდეა ჩაიწერება, დანარჩენს `/intent`-ის ინტერვიუ ავსებს.
