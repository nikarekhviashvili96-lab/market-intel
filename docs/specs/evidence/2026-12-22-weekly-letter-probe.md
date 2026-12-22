# Evidence for SPEC-0020 — what was requested and read on 2026-12-22

Everything below was fetched or read in one session on 2026-12-22, between about 06:09 and 06:25 UTC, from the
owner's own machine (not from a GitHub runner), with `curl` and a generic User-Agent
(`feed-reader/1.0 (personal RSS reader)`), one request at a time with a pause. Nothing was installed and no database
was read. A figure that is not in this file was not measured.

## 1. Feeds of AI companies' own posts — which addresses answered

"Trial week" is 2026-12-12 00:00 UTC to 2026-12-18 24:00 UTC, the week of the trial issue.

| Company | Address requested | Answer | Items | In the trial week | Stored by the product today |
|---|---|---|---|---|---|
| OpenAI | `https://openai.com/news/rss.xml` | 200, RSS | 1,487 (oldest 2015-12-11, newest 2026-12-21) | 22 | **yes** (`ingest/feeds.py` `AI_FEEDS`, newest 20 per run) |
| Google DeepMind | `https://deepmind.google/blog/rss.xml` | 200, RSS (the answer is compressed) | 100 (oldest 2026-03-25) | 5 | **yes** (`AI_FEEDS`, newest 20 per run) |
| Google (the company blog's AI section) | `https://blog.google/technology/ai/rss/` → redirects to `https://blog.google/innovation-and-ai/technology/ai/rss/` | 200, RSS | 20 (oldest 2026-12-03) | 9 | no |
| Mistral | `https://mistral.ai/rss.xml` → redirects to `https://mistral.ai/news/rss` | 200, RSS (served as `text/plain`) | 100 (oldest 2023-09-27) | 1 | no |
| NVIDIA | `https://blogs.nvidia.com/feed/` | 200, RSS | 18 (oldest 2026-12-01) | 2 | no |
| Hugging Face | `https://huggingface.co/blog/feed.xml` | 200, RSS | 100 (oldest 2026-08-21) | 11 | no |
| Amazon Web Services (machine learning blog) | `https://aws.amazon.com/blogs/machine-learning/feed/` | 200, RSS | 20 | not counted | no |
| GitHub (AI and ML) | `https://github.blog/ai-and-ml/feed/` → redirects to `https://blog.github.com/feed/` (the whole blog, not the AI section) | 200, RSS | 10 | not counted | no |
| Anthropic | `https://www.anthropic.com/rss.xml`, `/news/rss.xml`, `/feed.xml` | **404 on all three** | — | — | no — no feed |
| Anthropic (the news page itself) | `https://www.anthropic.com/news` | 200, a web page; 28 different links to `/news/…` posts; it names no feed | — | — | no — a page, not a feed |
| Microsoft (AI blog) | `https://blogs.microsoft.com/ai/feed/` | **410** | — | — | no |
| Meta AI | `https://ai.meta.com/blog/rss/` | 200, but a web page (redirects to the home page), no items | — | — | no |
| Meta (newsroom, AI category) | `https://about.fb.com/news/category/technology/ai/feed/` | **404** | — | — | no |
| xAI | `https://x.ai/news/rss.xml` | **404** (after a redirect to another domain) | — | — | no |

The stored AI sources besides the two companies are three outlets — MIT Technology Review, Ars Technica, The Verge
(`AI_FEEDS`) — and the Finnhub market headlines that match the AI keyword rule (`ingest/ai_news.py`). They are news
about the companies, not the companies' own posts.

## 2. Can a company's post be read by a script

The newest post of each feed was fetched once and its main text measured roughly (scripts, styles, menus, header and
footer removed; the `article` or `main` part when the page has one). The measure is rough: it was made with a small
pattern, not with the project's reader of SPEC-0019, and it may count some page furniture.

| Company | Post fetched | Answer | Main text, characters (rough) |
|---|---|---|---|
| OpenAI | `https://openai.com/index/voyager` | 200 | 26,538 |
| Google DeepMind | `https://deepmind.google/blog/introducing-gemini-live-duplex-1-and-gemini-live-1/` | 200 | 11,883 |
| Google | `https://blog.google/innovation-and-ai/technology/ai/google-ai-tips-2026/` | 200 | 28,999 |
| Mistral | `https://mistral.ai/news/mistral-5/` | 200 | 14,203 |
| NVIDIA | `https://blogs.nvidia.com/blog/developers-simulation-frontier-ai-agents/` | 200 | 31,099 |
| Hugging Face | `https://huggingface.co/blog/LiquidAI/lfm3-dflash2` | 200 | 6,359 |

All six answered a script. One post per company is not proof that every post does, and none was requested from a
GitHub runner. No single Anthropic post was fetched.

## 3. A title rule cannot pick the week's important AI posts

A simple rule was tried on the 27 own posts of the trial week (OpenAI 22, DeepMind 5): 3 points for a launch word or
a product name in the title, 2 for a policy or safety word, 0 for a customer story, 1 otherwise.

- Of the five OpenAI posts that got 3 points, **four were customer stories** ("How teams across MIXI build software
  with Codex", "At CodeRabbit, a designer turns ideas into software with Codex", "Ollive AI keeps agents in check with
  the Decisions API and Codex", "How a small wealth firm puts ChatGPT, Codex, and dots to work") — the product name in
  the title gave them the points — and one was a launch ("Introducing GPT-Live-1.2 with full-duplex video").
- 12 of OpenAI's 22 items carry a category in the feed (Release 1, Product 2, Research 2, Company 2, Intelligence Age
  2, Global Affairs 1, Engineering 1, Startup 1); 10 carry none, and most of those are customer stories. Whether the product stores that category for OpenAI was not checked in the database.
- DeepMind's five posts of the week were all product or research posts; four got 3 points.

Two of the trial issue's four AI stories have a matching own post in these two feeds ("Introducing GPT-Live-1.2 with
full-duplex video", "Pushing the frontier of natural conversations with Gemini Live 1 and Gemini Live Duplex 1");
the Google Workspace agent and the two Anthropic stories have none in the stored feeds.

## 4. What the repository says about the data the letter needs

Read in the code and the migrations on 2026-12-22 (branch `spec-0020-weekly-letter`), not in the database.

- **Stored market series the Digest already reads** (`ingest/digest_facts.py` `SERIES`): SPY, QQQ, IWM, GLD, TLT, BNO
  (prices), VIXCLS (VIX), DFF, DGS3MO, DGS2, DGS10, DGS30 (rates), NBGGELUSD, NBGGELEUR (the lari); the 2s10s spread
  is derived. Monthly releases (`MACRO`): CPIAUCSL, PAYEMS, UNRATE, DFF, NBGPOLICYRATE, GEOSTATCPIYOY. All in
  `markets.observations`, read through `markets.observations_latest`.
- **Not stored:** the level of the S&P 500 index or of any index except VIX, the price of gold or oil themselves
  (only the funds GLD and BNO), sector returns, and any release calendar (SPEC-0017 REQ-1705: "No release calendar is
  stored for any country today").
- **News and Radar** are one table, `markets.feed_items` (title, link, publisher, category, published date, kind
  `news` or `radar`, region): market headlines are kind `news`, region `global` (Finnhub); AI items are region `ai`;
  the Radar is kind `radar`. No text is stored.
- **The portfolio** (`portfolio.portfolios`, `portfolio.lots`, `portfolio.sales`) is readable by the owner's own
  account only; "no other role — viewers, accounts without a role, `anon`, `ai_reader`, `ingest_writer` — has any
  grant on these tables. The daily job reads only the view `portfolio.tracked_symbols` (ticker names, nothing else)"
  (ADR-0102, decision 1). The portfolio's time-weighted return is computed on the site, in `web/lib/portfolio-math.ts`
  (`portfolioLine`, `lineFromSteps`), and the blended benchmark in `web/lib/wm/analytics.ts`
  (`benchmarkComposition`, from the eight funds of `markets.benchmark_etfs`: SPY, AGG, HYG, IEUR, IEMG, EMB, GLD,
  BIL). The owner can flag one portfolio "Show on Today" (`portfolio.portfolios.show_on_today`).
- **Schedules** (Supabase's scheduler, `supabase/migrations/20261217000100_spec0013_radar_ai_schedule.sql`; the
  backups in `.github/workflows/`): feeds at minute 5 of every even hour UTC (backup at minute 45); prices and macro
  at 22:30 UTC **every day**, not only on trading days (backup 23:10); the Digest at 03:30 UTC every day (backup
  04:10). A US ticker's close of the day may be stored once it is 22:00 UTC (`ingest/prices.py`: the session ends at
  21:00 UTC, plus 60 minutes), so the 22:30 run on a Friday stores Friday's closes. The weekly full check has no
  fixed weekday: a prices run becomes one when the last full pass is 7 days old or more (`ingest/job.py`
  `full_check_due`).
- **Regenerate's limits today** (`web/lib/regenerate.ts`): 6 runs a Tbilisi day, 15 minutes apart. SPEC-0019's
  Generate: 3 a day, 30 minutes apart (REQ-1914).
- **The 3rd of a month is a Saturday** on 3 April 2027, 3 July 2027 and 3 June 2028, and a Sunday on 3 January 2027
  and 3 October 2027 (computed).

## 5. Not measured

- Anything in the database: how many market headlines, Radar items and AI items a week holds; since when AI items
  are stored; whether Friday's VIX and Treasury yields are stored by Saturday morning.
- Whether the addresses of §1 and §2 answer GitHub's runners as they answered here.
- The terms of use of Hugging Face and Amazon's blog (not read). Those of Google, Mistral, NVIDIA and OpenAI were
  read in a second session — §6.
- When FRED posts a Friday's VIX and Treasury yields.

## 6. Second session, 2026-12-22 about 07:28–07:31 UTC — the three feeds again, and the terms

The owner decided: "AI feeds: add Google's AI blog, Mistral and NVIDIA after reading their terms." Requested from the
owner's machine with `curl` and the same generic User-Agent, one request at a time with a pause; at most seven
requests to one site. Nothing was installed. The pages were read by a small pattern that removes scripts and tags;
a clause that is on a page but was not searched for may have been missed, and no lawyer read any of this.

**The three feeds answered again:**

| Feed | Address that answered | Items | Newest item |
|---|---|---|---|
| Google, the blog's AI section | `https://blog.google/technology/ai/rss/` → `https://blog.google/innovation-and-ai/technology/ai/rss/` (200) | 20 | 2026-12-21 16:00 UTC |
| Mistral | `https://mistral.ai/rss.xml` → `https://mistral.ai/news/rss` (200) | 100 | 2026-12-17 12:00 GMT |
| NVIDIA | `https://blogs.nvidia.com/feed/` (200) | 18 | 2026-12-17 17:00 UTC |

**The terms.** Two points per site: (i) storing a title and a link and showing them with a link; (ii) giving a
post's text, fetched by a script, to an AI writer that summarises it in its own words for one private reader.

| Site | Terms page that answered | Wording that matters | Machine-readable instructions | (i) | (ii) |
|---|---|---|---|---|---|
| Google (blog.google) | `https://policies.google.com/terms` — "Google Terms of Service", "Effective July 30, 2026"; blog.google's own pages link to this address | Not allowed: "using automated means to access content from any of our services in violation of the machine-readable instructions on our web pages (for example, robots.txt files that disallow crawling, training, or other activities)"; "using AI-generated content from our services to develop machine learning models or related AI technology". And: "You may use Google's content as allowed by these terms and any service-specific additional terms, but we retain any intellectual property rights that we have in our content." | `https://blog.google/robots.txt`: for every agent, only the search addresses are disallowed (`/search/?`, `/search?` and their `/intl/*/` forms) | not forbidden | not named; automated access is forbidden only against the robots file, and the robots file does not disallow the posts |
| Google DeepMind (deepmind.google) — already stored | the same `https://policies.google.com/terms` (the address the domain file records for it; no link to a terms page was found in the blog page's HTML by the pattern) | as above | `https://deepmind.google/robots.txt`: "User-agent: *", "Allow: /" | not forbidden | as for Google |
| Mistral (mistral.ai) | `https://mistral.ai/legal/` — "Legal notice": the publisher, the publication director and the host of the website, nothing on using its content. `https://mistral.ai/terms` → `https://legal.mistral.ai/terms/get-started/` — a "Legal Center" that lists terms for consumers and commercial customers of the products, a usage policy, a privacy policy and a licence notice; none of the listed documents is a terms of use for the website's content (the documents themselves were not opened) | none found on either point | `https://mistral.ai/robots.txt`: "User-agent: *", "Allow: /" | silent | silent |
| NVIDIA (blogs.nvidia.com) | `https://www.nvidia.com/en-us/about-nvidia/terms-of-service/` (200; the address `/terms-of-use/` answered 404). No date was found on the page by the pattern, and whether it names blogs.nvidia.com as part of "the Site" was not found | Section 3.2, "you may not (a) modify the Site or use it for any commercial purpose, or any public display, performance, sale or rental; … (f) use any robot, spider, scraper, crawler, data mining tool, data gathering or extraction tool, or any other automatic device, program, algorithm or methodology, or any similar or equivalent manual process, to access, acquire, copy or monitor any portion of the Site, or in any way reproduce or circumvent the navigational structure or presentation of the Site, to obtain or attempt to obtain any materials, documents or information through any means not purposely made available through the Site" | `https://blogs.nvidia.com/robots.txt`: "User-Agent: *", "Content-Signal: ai-train=yes, search=yes, ai-input=yes", "Allow: /"; it lists `https://blogs.nvidia.com/feed/` | not forbidden — the feed is made available by the site itself; the use is personal, not commercial | **two readings.** Clause (f) can be read to forbid any script reading a post page; the blog's own robots file says "ai-input=yes" for every agent. Not settled here |
| OpenAI (openai.com) — already stored | `https://openai.com/policies/terms-of-use/` — "Terms of Use", "Effective: January 1, 2026" | "These Terms of Use apply to your use of ChatGPT, DALL·E, and OpenAI's other services for individuals, along with any associated software applications and websites (all together, "Services")." Under "What you cannot do": "Automatically or programmatically extract data or Output (defined below)." | `https://openai.com/robots.txt`: "User-agent: *", "Allow: /", one path disallowed (`/microsoft-for-startups/`) | not named; the news feed is published by OpenAI for feed readers, and reading it is what the product does since SPEC-0013 | **the wording can be read to forbid it**: a post page fetched by a script is data extracted programmatically from a website the terms count among the "Services". The robots file allows every agent. Not settled here |

Not read in this session: Hugging Face's and Amazon's terms; the documents inside Mistral's Legal Center; NVIDIA's
terms beyond the clauses found by the pattern; the terms of the three outlets (MIT Technology Review, Ars Technica,
The Verge), which are never given to the writer.
