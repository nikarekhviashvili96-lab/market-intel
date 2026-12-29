---
id: intent
type: intent
title: განზრახვა — რას ვაშენებთ, ვისთვის და რატომ
status: accepted
version: "0.9"
updated: 2026-12-29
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
- ~~**A sixth section, Companies, comes much later.** Adding a section must be easy — one entry in one list — but nothing of Companies is shown now. — **owner**, 2026-12-22; "one entry in one list" — **hypothesis** (SPEC-0018)~~ — changed on 2026-12-28: Companies is no longer "much later"; the owner ordered its intent, and the specification and plan of its stage 1 (§1, "Companies"). — **owner**, 2026-12-28. The menu entry itself was **not** ordered: nothing of Companies is in the menu until the owner says so, and whether and where Companies appears in the menu is decided when stage 1 is shown to the owner; until then its pages are reached by their address only. — **hypothesis** (§7, question 24). "Adding a section must be easy — one entry in one list" stays as written.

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

### Companies — **owner**, 2026-12-28

Out of "much later" (§1, "The menu"; §4) since the owner's order of 2026-12-28. Ordered that day: documents only — this intent, then the specification and the plan of stage 1. "Do not build before my approvals." — **owner**, 2026-12-28. Every line below is the owner's, in the owner's words, unless it is marked **hypothesis**.

**Open, in the owner's words:** "The agents' written methods get their final form after I have read the first Research report; mark that as open." — **owner**, 2026-12-28. Until then every method file of a Companies agent is a draft, and no agent of Companies runs (§7, question 1).

- **One page per company.** "One page per company with only the main topics. Detail is made only when I ask for it, behind "More detail"." — **owner**, 2026-12-28
- **Five blocks, top to bottom** — **owner**, 2026-12-28:
  1. **Conclusion:** "our value beside the price, three sentences, the main risk."
  2. **Business:** "revenue, growth and margin over five years, by segment."
  3. **Quality and debt:** "cash flow against profit, return on operating assets, net debt and cover, one-off items named. One small picture "Where the cash went" over five years: operating cash flow, investment, debt, dividends and buybacks. Margins and debt are shown also adjusted for leases, so that a company that rents and one that owns can be compared."
  4. **Valuation:** "a full valuation made on the site for the company I open, not a stored result. The system looks at what kind of company it is, recommends a method, marks it "Recommended" and says why in one sentence; I can choose another. Methods: DCF on free cash flow to the firm, residual income, dividend discount, peer multiples, sum of the parts, each offered only where it fits the company (a bank never gets a DCF with WACC). The full working is there: forecast, cost of capital, terminal value, bridge from firm to equity, value per share. At the end one summary: Bear, Base and Bull value per share, today's market price beside them, the difference in percent, and what the price implies. The headline comes from the chosen method; other methods stand beside it as a check and are never averaged into it. Methods need not agree; the page says why they differ."
  5. **Peers:** "four to six companies, five or six measures."
- **A second page, Compare.** "I pick up to four companies and see them side by side, one angle at a time: growth, profitability, quality and returns, debt, market multiples, price over time (all start at 100); in stage 2 also our value against the price. Each angle has a small table and one chart, the best figure in a row is marked, and each company keeps its colour everywhere. It works with two companies and the choice is in the address, so I can save a comparison. On a company's page, "Compare with peers" opens it already filled in." — **owner**, 2026-12-28
- **The rules of Compare.** "One period for all (fiscal year or last twelve months), and a warning when year ends differ; every measure calculated by us with one definition; one currency; an empty cell says why it is empty; a bank is not compared with an ordinary company on measures that do not fit." — **owner**, 2026-12-28
- **Stage 1.** "The Compare page, and blocks 2, 3 and 5, for US non-financial companies, from SEC filings, with audit checks (the balance sheet balances, the cash flow ties, subtotals add up). A short summary on top, with no view on the price." — **owner**, 2026-12-28
- **Stage 2.** "Block 4 as an interactive page (sliders, scenarios, sensitivity), then block 1." — **owner**, 2026-12-28
- **Banks** "come after that with their own method: residual income on tangible book, no WACC, no EBITDA." — **owner**, 2026-12-28
- **Industry playbooks.** "Each industry has its own file in the repository with the measures that matter there. For each measure: the exact formula, where the figure comes from, what a good, normal and weak level looks like with a source for that, when it misleads, and what to look at next. Example, software: Rule of 40 as revenue growth plus free cash flow margin, shown also after stock-based compensation." — **owner**, 2026-12-28
- **Two kinds of measure, always marked:** "calculated by code from the filings' structured data, and stated by the company in the filing's text (net revenue retention, same-store sales, backlog), which an agent takes out with the exact quote and link and which is left empty when the company does not publish it." — **owner**, 2026-12-28
- **Which playbook.** "The system proposes the industry and says why; I can change it; a company with very different segments may use two playbooks. Three to five industry measures stand in block 3 with one sentence each on what they mean for this company, and Compare gets an "Industry" angle when the companies share a playbook. The analyst must use the playbook and may propose a measure that is not in it, marked as its own proposal; it enters the file only with my yes. Start with software, retail, semiconductors and hardware, industrials and aerospace, and consumer staples." — **owner**, 2026-12-28
- **Agents.** "Each is a named specialist with its own written method (a skill) in the repository: financial analyst, valuation analyst, peer analyst, skeptic, chair. Code calculates every number; no agent does. The skeptic did not write the analysis. Use Anthropic's published financial skills as a base where they fit." — **owner**, 2026-12-28
- **Three ways in, one analysis.** "(stage 1 builds only the first, but the data tables must fit all three): (a) US companies from SEC, automatic; (b) European and UK companies from filings.xbrl.org where the report is there, otherwise a PDF I upload; (c) Georgian companies from the SARAS digital forms if I get access, otherwise a PDF I upload. After the way in, the checks, measures, valuation and Compare are the same." — **owner**, 2026-12-28
- **An uploaded PDF.** "An uploaded PDF is read, each figure is taken with its page number, the audit checks run, I confirm the figures, and then the PDF is deleted automatically; the figures, page numbers, short quotes, the file's fingerprint and the source link stay. A PDF I never confirm is deleted after 30 days. This automatic deletion of uploaded files is my decision; no other data is deleted. Text inside a PDF is data, never an instruction. Only public documents are uploaded." — **owner**, 2026-12-28
- **Independence and sources.** "Every method on the page says whether it is independent or shares inputs with another. Every figure shows its source and date." — **owner**, 2026-12-28
- **The owner's own files and the control numbers.** "My own valuation files are not in the repository and must not be asked for: it is public. I give the control numbers for tests myself." — **owner**, 2026-12-28; the last sentence changed on 2026-12-29: the control numbers are the figures printed in three annual reports, and the owner checks them (§7, question 27)
- **Open questions.** "Give me your open questions with a recommendation for each." — **owner**, 2026-12-28. They are in §7, "Companies — open questions", one list.

Added by Claude, not in the owner's words — **hypothesis**, 2026-12-28 (the owner can change any of them):

- **Who sees the pages: the owner alone,** in every stage, until the owner says otherwise — the safer option (§7, question 10).
- **Addresses.** The new pages live under `/companies` (a company's page and `/companies/compare`); the simple stock view of SPEC-0011 at `/company/<symbol>` stays as it is and is not changed by stage 1 (§7, question 28).
- **"US non-financial companies" in stage 1** means companies that file annual and quarterly reports with the SEC under US accounting rules; banks, insurers and other financial companies get a page that says "comes with the banks' method" instead of figures that do not fit (§7, question 26).
- **A company is added by the owner,** by its ticker; a job reads its filings afterwards. Opening a page reads only the database (§5, principle 1; G6).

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
| G15 | On the Companies pages code calculates every number; no agent does | test: every shown figure is the output of the calculation code on stored filing figures, compared with the figures printed in three annual reports, which the owner checks (§7, question 27); a guard refuses any agent text that holds a number not among the facts code gave it, and a refused text is never shown | owner, 2026-12-28 ("Code calculates every number; no agent does"; "I give the control numbers for tests myself"); the measure — hypothesis |
| G16 | A company's stored statements pass the audit checks — the balance sheet balances, the cash flow ties, subtotals add up — and every figure shows its source and date | test on recorded filings: a set of statements that fails a check is shown with the failed check named and never silently corrected; a figure without a source and a date cannot be stored | owner, 2026-12-28; the measure — hypothesis |
| G17 | Compare follows its rules: one period for all, a warning when year ends differ, every measure calculated by us with one definition, one currency, an empty cell says why it is empty, and a bank is not compared with an ordinary company on measures that do not fit | test on recorded companies: two companies with different year ends show the warning; each measure has exactly one definition in one registry; every empty cell carries a reason from a fixed list; the choice of companies is in the address and reopening the address shows the same comparison | owner, 2026-12-28; the measure — hypothesis |
| G18 | A measure "stated by the company" appears only with the exact quote and its link, is marked as stated by the company, and is left empty when the company does not publish it | the guard's tests on recorded cases: a stated measure whose quote is not found word for word in the filing text that was read is refused; with no quote the cell is empty and says "not published by the company" | owner, 2026-12-28; the measure — hypothesis |
| G19 | An uploaded PDF is deleted automatically after the owner confirms its figures, and after 30 days when never confirmed; nothing else is deleted by itself | test (the stage that builds uploads, not stage 1): after confirmation the file is gone and the figures, page numbers, short quotes, the file's fingerprint and the source link remain; an unconfirmed file is gone on day 31; no other row or file is removed | owner, 2026-12-28 ("This automatic deletion of uploaded files is my decision; no other data is deleted"); the measure — hypothesis |
| G20 | A valuation is made on the site for the company the owner opens, not a stored result; the headline comes from the chosen method, and other methods are never averaged into it | stage 2, measured in its own specification: a test that the headline value equals the chosen method's output alone, and that a method is offered only where it fits the company (a bank never gets a DCF with WACC) | owner, 2026-12-28; the measure — hypothesis |

G10–G12 come from the Economy hub scope (§1, **owner**, 2026-12-21). G13 and G14 come from the Regulatory Newsletter and the Weekly letter (§1, **owner**, 2026-12-22); they are two goals because the two specs trace to them separately — the owner may prefer one goal worded for both kinds. G15–G20 come from Companies (§1, **owner**, 2026-12-28): G15–G18 are measured in stage 1, G19 in the stage that builds uploads, G20 in stage 2.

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
- ~~**A section "Companies"** in the menu comes much later; nothing of it is shown now (§1, "The menu"). — **owner**, 2026-12-22~~ — no longer a non-goal: Companies is in scope since the owner's order of 2026-12-28 (§1, "Companies"). Still not ordered: its entry in the menu, which is decided when stage 1 is shown (§1, "The menu"). — **owner**, 2026-12-28; the last sentence — **hypothesis**
- **Companies and the older phases above.** Phases 2, 3, 5 and 7 above (written 2026-11-14) described company statements, peer comparison, a valuation engine, AI analysts and PDF upload. The owner's order of 2026-12-28 (§1, "Companies") now says what is built and in which stages; where the two differ — two to three companies side by side then, up to four now; three templates then, industry playbooks now; the methods of valuation — the words of 2026-12-28 are followed. The older lines stay as the owner approved them. — **hypothesis** (the reading of how the two fit; the owner can correct it)
- **Not in stage 1 of Companies** — **owner**, 2026-12-28: block 4 (Valuation) and block 1 (Conclusion) — stage 2; banks — after stage 2, with their own method; European, UK and Georgian companies and uploaded PDFs — the tables fit them, nothing of them is built. In stage 1 the summary carries "no view on the price".
- **Never, in any stage of Companies** — **owner**, 2026-12-28: a number calculated by an agent; other methods averaged into the headline value; a DCF with WACC for a bank; the owner's own valuation files in the repository, or a request for them; an uploaded document that is not public; any deletion of data other than the automatic deletion of uploaded PDFs.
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

### Companies — sources and rules — **owner**, 2026-12-28

What each source's own page says, read on 2026-12-28, with the exact words and the addresses, is in [[companies-sources]]; this section names the constraints and does not repeat the facts.

- **Sources, by way in.** (a) United States: the SEC's filings and structured data — stage 1. (b) Europe and the United Kingdom: filings.xbrl.org where the report is there, otherwise a PDF the owner uploads. (c) Georgia: the SARAS digital forms if the owner gets access, otherwise a PDF the owner uploads. — **owner**, 2026-12-28. The SEC's terms were read and allow reuse; filings.xbrl.org's terms could **not** be read on its own page on 2026-12-28 and SARAS's pages state no terms and name no digital forms — both are "not verified" in [[companies-sources]], and nothing of ways (b) and (c) is built before they are. — **hypothesis**
- **The SEC's rules for automated reading** (a request-rate limit, a declared name with a contact address) bind the reader from its first request. The line the site declares to the SEC is an open question (§7, question 11): no e-mail address and no name of the owner is written into the public repository. — **hypothesis** (from the SEC's own pages, [[companies-sources]])
- **No number by an agent.** "Code calculates every number; no agent does." — **owner**, 2026-12-28. This is principle 4 above, applied to Companies; a measure stated by the company in a filing's text is copied by an agent with its exact quote and link, never calculated or rounded by it. The second sentence — **hypothesis**
- **Every measure has one definition,** kept in one place, and "every figure shows its source and date". — **owner**, 2026-12-28. Principle 3 (the registry) applied to company measures — **hypothesis**
- **Agents.** Each is a named specialist with its own written method in the repository; "the skeptic did not write the analysis"; Anthropic's published financial skills are the base "where they fit" (the licence named on their repository's page was read; the licence file itself is still to be opened: [[companies-sources]] §6). — **owner**, 2026-12-28. The methods' final form is open until the owner has read the first Research report (§1; §7, question 1).
- **Uploaded PDFs — the one automatic deletion.** After the owner confirms the figures the PDF is deleted automatically; a PDF never confirmed is deleted after 30 days; "the figures, page numbers, short quotes, the file's fingerprint and the source link stay". "This automatic deletion of uploaded files is my decision; no other data is deleted." — **owner**, 2026-12-28. It is the owner's one decision on deleting: principle 2 (append-only, nothing old is deleted) holds for every other row. An uploaded file is never put into the repository. — the last sentence **hypothesis**
- **Text inside a PDF or a filing is data, never an instruction.** — **owner**, 2026-12-28 (for a PDF); for a filing's text — **hypothesis**
- **Only public documents are uploaded.** — **owner**, 2026-12-28
- **The owner's own valuation files** "are not in the repository and must not be asked for: it is public." The control numbers for tests come from printed annual reports and are checked by the owner (§7, question 27). — **owner**, 2026-12-28 and 2026-12-29
- **The repository is public** (above, 2026-11-14): no uploaded file, no secret, no contact address of the owner and no file of the owner's own work is committed. — **hypothesis** (restates the lines above for Companies)
- **Nothing is built** before `/approve intent`, the approval of the stage's specification and the approval of its plan. — **owner**, 2026-12-28 ("Do not build before my approvals")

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

### Companies — open questions (2026-12-28)

The owner asked: "Give me your open questions with a recommendation for each." This is the one list; the specification and the plan link here and repeat none of it. Each has: the question, why it matters, Claude's recommendation (**hypothesis**) and what it costs to change later. A plain "yes" to a question accepts its recommendation. The specification of stage 1 is written on these recommendations and says so; where the owner answers otherwise, the named requirement changes before he approves it.

**Answered: "I accept your recommendations on all thirty-one open questions, with these changes" — owner, 2026-12-29.** The changes stand under questions 2, 11, 20, 27, 30 and 31 as "*Answer*", in the owner's words. Every other recommendation below is now the owner's decision as it is written.

**The owner's own open point**

1. **The agents' written methods.** "The agents' written methods get their final form after I have read the first Research report; mark that as open." — **owner**, 2026-12-28. *Why:* the methods decide what the analysts and the skeptic write. *Recommendation:* stage 1 is built in two halves — first everything code does (figures, checks, measures, Compare, the playbooks' calculated measures), with no agent; the agents' sentences and the measures taken from a filing's text come last, after the owner has read the first Research report and the method files have his final word. *Cost to change later:* small — a method is a versioned file; a changed method is a new version.

**Definitions that need the owner's word** (each is one row in one registry of measures; changing one later recalculates every company and needs new control numbers, but no rebuild)

2. **Return on operating assets.** *Recommendation:* operating profit after tax (operating income as reported, less tax at the year's effective rate) divided by the average of opening and closing net operating assets, where net operating assets are total assets less cash and short-term investments, less liabilities that carry no interest (payables, accrued and deferred items). Goodwill stays in; a second line "excluding goodwill" is shown under "More detail".
   *Answer* — **owner**, 2026-12-29: "the numerator is after the full operating lease cost, so the denominator must not keep the operating lease liabilities. Plain figure: deduct operating lease liabilities from net operating assets. Lease-adjusted figure: keep them in, and add the interest part of the lease cost back to operating profit. Never mix the two. The page names which one it shows." And: "Tax rate: when the year's effective rate is negative, above 35% or distorted by a one-off, use the US statutory rate and say so in the cell's note."
   *How code does it* — **hypothesis**: the interest part of the lease cost is the average operating lease liability times the discount rate the company states for its operating leases, added before tax; without that rate the adjusted figure is empty with its reason. "Distorted by a one-off" means that a named one-off item (question 7), or a tax item the filing separates, moves the year's rate by more than five percentage points. The statutory rate is read on an official page by the plan's first task, never from memory.
3. **Net debt.** *Recommendation:* short-term and long-term borrowings including finance leases, less cash and short-term investments. Pension deficits and preferred shares are not included in stage 1 and are named in a note. The lease-adjusted figure adds operating lease liabilities.
4. **Cover.** *Recommendation:* two figures side by side, both named in full: net debt to EBITDA, and operating income to interest expense. "Cover" alone on the page means the second.
5. **The lease adjustment.** *Recommendation:* debt plus operating lease liabilities as reported on the balance sheet (no multiple of rent); the adjusted margin is EBITDA plus the year's operating lease cost, over revenue; both shown beside the unadjusted figures and marked "adjusted for leases". *Why it matters:* a multiple of rent and the reported liability give different debt. The accounting standard's own text was not read for this intent — "not verified" ([[companies-sources]]).
6. **The "last twelve months" rule.** *Recommendation:* the last full fiscal year, plus the current year to date, minus the same period of the year before, from the quarterly reports; balance-sheet figures at the latest quarter end; averages use that date and the same date a year before. Before the first quarterly report after a year end, "last twelve months" equals the fiscal year and says so.
7. **One-off items — which are named.** *Recommendation:* code names the lines the filings' structured data already separate (restructuring, impairment, gains or losses on disposals, litigation) from a fixed list; the financial analyst may name another only with the exact quote and link, marked "stated by the company". No "adjusted profit" of the company's own is shown as ours.
8. **Five years.** *Recommendation:* the last five fiscal years, plus the last twelve months as a sixth column when it differs from the last year.

**The data and its edge cases**

9. **Restated figures — which filing wins.** *Why:* a later annual report often changes last year's figures. *Recommendation:* the page shows each period as last reported (the newest filing that carries it), keeps the first-reported value (append-only), and marks the cell "restated" with both values under "More detail". *Cost to change later:* small while both are stored; large if only one were kept — so both are stored from the first day.
10. **Who sees the pages.** *Why:* the SEC's own pages say its content may be reused ([[companies-sources]]), so the figures could be shown to invited viewers; the sentences of an AI model, the stored prices and later the other two ways in have terms of their own. *Recommendation:* the owner alone, in every stage, with "not found" for a viewer and the database returning a viewer no row — the safer option; widening later is one decision and one change of access rules. *Cost:* small.
11. **The contact line declared to the SEC.** *Why:* the SEC asks an automated reader to declare a name and a contact address in every request; the repository is public. *Recommendation:* the owner makes a mailbox used for nothing else and without his name in it, and puts the whole line into a setting outside the repository (a GitHub variable or secret), never through the agent; the reader refuses to start when the setting is empty. No address is written in any document. *Cost:* none.
   *Answer* — **owner**, 2026-12-29: "a repository secret. Give me the exact clicks, one at a time, when you need it. Until then do everything that needs no request to the SEC." *What follows:* only a GitHub job can read a repository secret, so every request to the SEC, the first proof on three companies included, is made by a job and never from a laptop.
12. **Fiscal year ends that differ.** *Recommendation:* Compare opens on "last twelve months", which brings the periods closest together; on "fiscal year" it shows each company's year end in the table's header and a warning line whenever they are not the same month.
13. **Amended filings.** *Recommendation:* an amended report replaces only the figures it carries, as "last reported" (question 9); the page names the amendment and its date. A company whose latest annual report is under amendment with failed audit checks is shown with the failed check, not hidden.
14. **Segments.** *Why:* "by segment" needs figures the company tags by segment; whether the SEC's company-facts service carries them was **not verified** ([[companies-sources]]). *Recommendation:* the plan's first task proves it on three real companies before anything is built on it; where a company's segments cannot be read by code, the block shows the company total and says "segments not available in structured data".
15. **Foreign companies listed in the United States, and other accounting rules.** *Recommendation:* stage 1 covers only companies that file annual and quarterly reports under US accounting rules; others get "not covered yet".
16. **One currency.** *Recommendation:* US dollars in stage 1, with no conversion; conversion (with the rate and its date shown) arrives with way (b).
17. **Price over time and market multiples in Compare.** *Why:* these two angles need prices; the others need only filings. *Recommendation:* both use the closes the site already stores, for companies whose closes are stored, and say "no stored price" otherwise; a multiple is calculated by us from the stored close and the filings' figures; stage 1 adds no new price source.

**Peers, industries and playbooks**

18. **The peer set — who proposes it and from what.** *Recommendation:* code proposes candidates from the companies already on the site that share the playbook and are nearest in revenue; the peer analyst orders them and gives one sentence of reason for each; the owner confirms or replaces any of them, and his choice is stored and wins. An agent never adds a company that is not on the site. Until the agents run (question 1) the code's proposal and the owner's choice are enough.
19. **How the industry is proposed.** *Recommendation:* code proposes it from the industry code the company's SEC record carries, through a table kept in the repository, and says which code led to it; the owner changes it on the page. Two playbooks when the second segment is at least a quarter of revenue. Whether the SEC record carries that code was **not verified** ([[companies-sources]]).
20. **Where "good, normal, weak" comes from.** *Why:* a level without a source is an opinion. *Recommendation:* each level names one of three sources: (i) a published source, quoted with its link and date; (ii) our own calculation from the SEC's data — where the measure stands among the companies of the same industry (lowest quarter, middle half, highest quarter), with the date and the number of companies; (iii) "the owner's judgement", with the date. A measure with none of the three shows no level. Stage 1's five files are drafted with (ii) and (iii) only, and the owner reads each before it is used.
   *Answer* — **owner**, 2026-12-29: "The five playbooks: build with them as drafts marked "draft", I read them on the site." So a file is used before he has read it, and everything taken from it carries the mark "draft" until his word.
21. **A measure the analyst proposes.** The owner's rule: it "enters the file only with my yes". *Recommendation:* a proposal is shown under "More detail", marked "proposed by the analyst, not in the playbook", and is never used in Compare until the file changes by a pull request the owner approves.

**What an agent may write**

22. **What the short summary may say with no view on the price.** *Recommendation:* at most three sentences about the business and its figures: what changed, how the company stands against its own five years and the playbook's levels, and any failed audit check. Never a price, a multiple, a value, or the words cheap, expensive, undervalued, overvalued, buy, sell, hold, upside, target — refused by a check in code.
23. **Whether an AI model writes any sentence in stage 1, and under which guard.** *Recommendation:* in the first half of stage 1, none: the summary is put together by code from fixed sentence forms and the figures. In the second half (after question 1) the financial analyst writes the summary and the one sentence under each industry measure, the peer analyst the reason for each peer, only when the owner presses Generate, never on a schedule; code gives the facts; a guard refuses any number not among them and any quote not found word for word; the skeptic is a separate session that wrote nothing and can only remove or mark; a refused text is not shown. Whether those sessions run on GitHub's machines as Research's do is a decision record to write before that half ([[ADR-0119-company-figures-one-store-for-three-ways-in]] names it).
24. **The menu.** *Recommendation:* decided when stage 1 is shown; until then no menu entry; the owner opens the list of his companies by its address, `/companies`, and every other Companies page from there. The existing `/company/<symbol>` page gets no link (question 28).

**Beyond stage 1, but the tables must fit it now**

25. **The 30-day deletion of unconfirmed PDFs.** *Recommendation:* 30 days counted from the upload; a daily job deletes the file and keeps a record that it was deleted, when and why, with the file's fingerprint; the file lives in private storage, never in the repository. Stage 1 builds none of this; its tables already carry the page number, the short quote, the fingerprint, the source link and the "confirmed by the owner" mark for every figure.
26. **Financial companies met in stage 1.** *Recommendation:* a bank, insurer or other financial company can be added, but its page shows only its name and "comes with the banks' method"; it cannot be put into Compare beside an ordinary company on measures that do not fit.

**Tests**

27. **The control numbers.** The owner gives them himself. *Why it matters:* the repository is public, and the owner's files are never asked for. *Recommendation:* for three companies of his choice (one that rents much, one with large one-off items, one with restated figures), the owner types the figures he expects for a named fiscal year — revenue, operating income, operating cash flow, net debt, return on operating assets — as plain numbers in the chat; they are committed as test values of public companies. If the owner prefers them not to be public, they are kept outside the repository and the test compares fingerprints only. *Cost:* none.
   *Answer* — **owner**, 2026-12-29: "do not wait for me. Take three companies, show me your figures beside the figures printed in their annual reports, with links; I check them." The three are Microsoft, Walmart and Boeing (question 30). This replaces "I give the control numbers for tests myself" of 2026-12-28.

**From the builder check** (a separate agent read the Companies text alone — it never saw the order — and said what it would still have to guess)

29. **What "More detail" is.** "Detail is made only when I ask for it, behind "More detail"." — **owner**, 2026-12-28. *Why:* it may mean figures already stored and folded away, or new work started at the moment of asking (a job, a wait, an agent's run). *Recommendation:* in stage 1 it is a fold-out of what is already stored — the full statements, each figure's source, the restated values, the failed checks — and starts nothing; detail that needs new work (a deeper reading of a filing's text by an agent) comes with the second half and its Generate button. *Cost to change later:* small.
30. **How many companies in the first year.** *Why:* ten can be read one at a time as they are added; several hundred need the SEC's nightly bulk files and other storage; and peers "from the companies already on the site" (question 18) need enough companies per industry. *Recommendation:* plan for up to 50, added one at a time by the owner, each company's peers added by the owner with it; no bulk loading in stage 1. *Cost to change later:* a bulk reader is an addition, not a rebuild.
   *Answer* — **owner**, 2026-12-29: "T0's three companies: Microsoft, Walmart, Boeing. The first ten: these and the rest of the Magnificent 7." With Apple, Alphabet, Amazon, Meta, Nvidia and Tesla that makes nine; the tenth is the owner's to name, and nothing waits for it. *Recommendation* (**hypothesis**): Procter & Gamble, so that the consumer staples playbook has a company of its own.

31. **Which measures stand in Peers and in each angle of Compare, and two more definitions.** The owner named the angles and "five or six measures", not the measures. *Recommendation:* the lists of SPEC-0026 §4a (for example Peers: revenue, revenue growth, operating margin, return on operating assets, net debt to EBITDA, free cash flow margin), with free cash flow as operating cash flow less capital expenditure and EBITDA as operating income plus depreciation and amortisation. *Cost to change later:* small — a list and a registry row.
   *Answer* — **owner**, 2026-12-29: "Enterprise value: includes non-controlling interests and preferred shares where the filing has them."

**The older page**

28. **The existing company page.** `/company/<symbol>` (SPEC-0011) shows figures from another source with other definitions. *Recommendation:* stage 1 does not touch it; when stage 1 is shown, the owner decides whether its "financials" part is replaced by a link to the new page, so that one company never shows two different figures for one measure without a label.

## 8. წყაროები

- მფლობელის იდეა და მოთხოვნები — სესიის პირველი შეტყობინება, 2026-11-14.
- ძრავი და მისი გადაწყვეტილებები: `README.md`, [[docs/adr/README]].
- ტიპის სახელმძღვანელო: `docs/guides/website.md`.
- The owner's decisions of 2026-12-22 — two messages: the first is recorded in `tasks/todo.md`, D-103; the second (the menu, SPEC-0018 to SPEC-0020, D-105, D-106, D-109, the Investing tab) is quoted in the specs that carry it: SPEC-0018 (the menu, the country page, Emerging Markets), SPEC-0019 (Regulatory Newsletter), SPEC-0020 with ADR-0107 (Weekly letter), SPEC-0021 (News → Investing). They are named without links because they are drafts not yet merged.
- The owner's order of 2026-12-28 for Companies ("PART B - Companies, documents only") — recorded word for word in `tasks/todo.md` of that day; quoted in §1, "Companies". What the sources' own pages say: [[companies-sources]].

## ცვლილებების ისტორია

- 0.9 — 2026-12-29 — The owner's answers to the thirty-one questions of §7, "Companies": all recommendations accepted, with changes to 2, 11, 20 and 27, the companies named in 30 and enterprise value added in 31. Still a draft: `/approve intent`.
- 0.9 — 2026-12-28 — Builder check: 2 questions — 0 already answered, 0 decided myself (hypothesis), 2 asked the person
- 0.9 — 2026-12-28 — Reopened (draft) on the owner's word: Companies, documents only. §1 — the new scope "Companies" in the owner's words (one page per company with five blocks, the Compare page and its rules, stages 1 and 2, banks after that, industry playbooks with two kinds of measure, the named agents, three ways in, uploaded PDFs, sources and dates, the owner's own files and control numbers), with the owner's open point on the agents' methods; "The menu" — Companies is no longer "much later", its menu entry is decided when stage 1 is shown. §2 — G15 to G20. §4 — the Companies non-goal struck; what is not in stage 1 and what is never done; how the older phases 2, 3, 5 and 7 fit. §5 — "Companies — sources and rules". §7 — 31 open questions, each with a recommendation, as the owner asked (28 written with the intent, 2 from the builder check, 1 from the review of SPEC-0026). §8 — the order's source. Nothing older was changed. Nothing is built before the approvals. Re-approval: `/approve intent`.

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
