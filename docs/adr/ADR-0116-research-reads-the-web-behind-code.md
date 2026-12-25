---
id: ADR-0116
type: adr
title: Research — the provider's search, our own page reader, its own workflow that seals what it passes on, and a check by code before anything is stored
status: proposed
date: 2026-12-25
deciders: owner (`/approve`); proposed by Claude
related:
  - "[[SPEC-0025-research]]"
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0109-one-newsletter-workflow-schedule-and-generate]]"
  - "[[ADR-0110-one-guard-core-and-the-writers-boundary]]"
  - "[[PLAN-0016-research]]"
---

# ADR-0116: Research reads the web behind code

## Context

[[SPEC-0025-research]] asks for a run in which the model picks its own web pages. Every AI run so far (Digest,
newsletter) reads files that code prepared and has no web tool. Read on 2026-12-25:

- The project calls the model through `claude-code-action` with the owner's subscription token
  (`CLAUDE_CODE_OAUTH_TOKEN`), not an API key (`.github/workflows/newsletter.yml`).
- Claude Code's WebSearch returns result titles and addresses from Anthropic's search; its WebFetch gives the model, for
  most pages, a separate small model's answer about the page and not the page's text
  (<https://code.claude.com/docs/en/tools-reference>).
- The same tools on the API cost 10 USD per 1,000 searches plus tokens; the API's fetch has no fee beyond tokens
  (<https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool>, `…/web-fetch-tool`). The API needs a
  key, which the project does not have.
- This repository is public. Run files (artifacts) can be downloaded by anyone with read access
  (<https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts>), logs are public, and a
  step's inputs are printed in them.
- Caches, read 2026-12-25. "Workflow runs can restore caches created in either the current branch or the default branch
  (usually main)" and "Workflow runs cannot restore caches created for child branches or sibling branches"; a
  `workflow_dispatch` run on `main` may write caches there
  (<https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching>). `newsletter.yml` restores a
  `.venv` cache in jobs that hold the database key. The workflow key `cache-mode` limits this: "Access is enforced with
  scoped cache tokens, so a job cannot restore or save caches beyond the mode it is granted", with the value `none`
  meaning neither (<https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax>).

## Decision

### 1. Search by the provider, reading by our own code

- **Model:** `claude-code-action` (pinned as the newsletter pins it), `--model sonnet`, subscription token. No Haiku
  writes anything a person reads.
- **Search:** Claude Code's built-in WebSearch, capped by `CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION`.
- **Reading:** a small local tool server of our own (MCP, standard input and output), `ingest/research/reader.py`,
  written on the standard library plus the already pinned `httpx`, `beautifulsoup4` and `pypdf`. **No install.** WebFetch
  is denied.
- **Allow-list, not a deny-list:** built-in tools limited to WebSearch; the only other tools are the server's
  `read_request`, `read_page` and `read_draft`. No shell, no file reading or writing, no sub-agent, no other server; only
  user settings are loaded.

Why our reader: the code then holds the exact text the model saw, so a quote can be checked word for word, the list of
pages read is written by code and not by the model, and every address rule is ours to test.

### 2. The workflow `.github/workflows/research.yml`

Started only by hand or by the site (`workflow_dispatch`, two inputs: the request's id and the mode word; the run's name
is "research overview" or "research comparison"). No schedule, concurrency group `research`. `newsletter.yml` and every
newsletter file are not touched; Research lives in `ingest/research/` (a new top-level folder would force an edit of the
newsletter's deny list), and `ingest/__main__.py` is not changed.

| Job | Secrets it holds | What leaves it |
|---|---|---|
| `prepare` | `RESEARCH_DATABASE_URL` (section 6), `RESEARCH_REQUEST_KEY` (seals) | the form's fields, sealed |
| `research` | `CLAUDE_CODE_OAUTH_TOKEN` (model step); `RESEARCH_REQUEST_KEY` (first step only, before any outside page) | one JSON file (the answer in a strict schema, the reader's page log with page text, the search records), sealed with a **public** certificate kept in the repository |
| `store` | `RESEARCH_DATABASE_URL`, `RESEARCH_RESULT_KEY` (the private half) | a row in the database |

So: no database key on the machine that reads the web, no model token on the machine that writes the database, and while
outside pages are being read the only secret a later step still uses is the model's.

- **Two new secrets**, both made by one command the owner runs: a random 32-byte request key and an RSA key pair. Sealing
  uses `openssl` (`enc -aes-256-cbc -pbkdf2` with `-pass env:` for the request; `cms -encrypt -aes-256-cbc` with a certificate of an
  RSA key of at least 3072 bits for the result; the workflow test asserts both). It gives secrecy only, not proof of origin; run files are kept 1 day, but a copy made in that day can be kept,
  which is why the keys are machine-made and never chosen passwords. **Without the owner's yes to the secrets, Research is
  not built past this point**; there is no one-machine fallback, because a broken research step could then reach the
  database key.
- **Nothing of the request or the report in a step's input, output, environment listing or log.** The prompt is a fixed
  public text; the model gets the form through `read_request` and, for the Georgian pass, the draft through `read_draft`.
  Full output and the step summary are off; the job stops when GitHub's debug log is on (as `newsletter.yml` does); logs
  show counts only.
- **Permissions:** `research` has `permissions: {}`; `store` `contents: read`; `prepare` `contents: read` and
  `actions: read` (to count the day's runs). No write anywhere.
- **No cache, enforced by GitHub:** `cache-mode: none` at the top of `research.yml`, and no job overrides it, so no job
  of this workflow can read or write a cache, with or without a cache step — a broken research job cannot plant one for
  the newsletter or the daily job. Dependencies are installed from the pinned requirements each time. A dedicated branch
  for the research run (its caches are not restorable from `main`) would also do this; it was not taken, because the
  branch would have to be kept equal to `main` by hand.
- The reader starts with an empty environment (`env -i` plus PATH), so it holds no key. It does not run as another user:
  a flaw that lets a page run code in the reader could, on a GitHub runner, reach the model token and the request key. It
  could not reach the database. What limits this first: the model has no shell, file or code tool, so it takes a flaw in
  our reader or in the runner's own software, triggered by a page.
- `prepare` accepts only a well-formed id (read through `env:`) of a request that has no report yet, whose mode matches,
  and re-applies the day's limit from the run list, so a start from GitHub's page is bounded like the site's. **No
  re-runs:** the first step of each of the three jobs stops when `github.run_attempt` is not 1 (a re-run is not a new
  entry in the run list and could reuse the sealed request).
- **Two check modes, by hand only, until the first proof is done:** extra values of the mode word that the site's route
  refuses to send, each used with a saved request's id. `probe` (two fixed searches with the search cap set to 1, no
  page reading) and `planted` (a planted text from the repository is added as one more page inside the reader, every
  address rule still on). `store` is skipped in both. Each counts as one unit of the day's 3 and keeps the 15 minutes,
  like an Overview. After the plan's T7 both values are taken out by editing `research.yml` and the reader; no file is
  deleted.

### 3. What the reader enforces (code, tested)

- GET only; `https` only; default port; a host name, never a bare address; no user name in the address.
- **Only an address the run has been shown:** a result of this run's searches (recorded by a hook on WebSearch into a file
  the reader reads), a link found on a page already read, or the front page of a listed official or international host.
  An address the model composes itself is refused. The hook takes **only the address field of each structured result
  entry** — never the query, a title or free text — and records nothing on a shape it does not know. If the hook proves unworkable in the first run, the build stops and
  the owner is asked.
- Every address a name resolves to must be public (no private, loopback, link-local, metadata, multicast or mapped
  address); the connection goes to the checked address. Redirects: at most 5, each checked anew. The page log keeps the
  address asked and the address that answered; **the label, the link and the "no" list use the address that answered**.
- 10 MB and 30 seconds per page; only HTML, plain text and PDF; no compressed answers; `robots.txt` honoured.
- An address over 500 characters, a query part over 200, or one holding `@` is refused.
- A host whose recorded terms forbid AI use (the newsletter's "no" list, read not edited) is refused.
- Hidden and control characters removed; at most 12,000 characters a call; the text is handed over between markers with a
  random word per run, after the sentence that it is data and never an instruction.

The newsletter's fetcher (`ingest/newsletter_sources.py`) already has most of these rules. The reader **copies** them with
their tests instead of importing: its rules differ (any public site) and a change for Research must not reach the
newsletter's reading.

**What we cannot check:** what the provider's search does with a query and which results it returns. The form's fields are
the only thing of the owner's in the run, and the research job has no database to read — that is why nothing private can
be searched for. The owner's own words in the topic box go to the search as typed; the form says so.

### 4. Page text is data

The model can do two things with what it reads: quote it and cite it. It can send nothing except a search and a read-only
request for an address it was shown. Whatever a page says, the worst outcomes are a slanted or false statement with a
real link (including a planted sentence quoted word for word), and information leaking slowly through the choice among
shown links or through a search query. The run holds nothing private to leak; whether Claude Code puts account details
into the model's context is **not verified**. It is probed first, with a fixed test topic and no page reading; if it does,
the build stops and asks. The same if a file, a shell or an `@path` turns out to be reachable.

### 5. The check before storing (`ingest/research/check.py`, run by `store`)

1. The answer matches the strict schema. The model names pages by their log number, never by address; the site builds
   every link from the log.
2. Every statement has at least one page number, and that page was read.
3. Every quoted passage is found word for word (spaces and letter forms normalised) in that page's text, and has a
   translation when its language differs from the report's.
4. Every number of two or more digits in a statement appears in a cited page. A sentence with an absence form ("does not
   exist", "there is no law", „არ არსებობს“ and the listed others) outside a quoted passage is never shown, quote or no
   quote. A failing statement is left out and counted; more than 1 in 10 left out refuses the report. The word list is a
   brake, not a proof.
5. Each law has date, version and which text was read (original, official or unofficial translation) with that text's date;
   the warning is shown unless "original".
6. A comparison has each requirement of the stored list exactly once; a mark without an official or international page and
   a checked quote is set by code to "could not be established" (never the other way).
7. Source labels come from code: international bodies from a list; official = government and EU host endings plus a list of
   central banks and authorities; everything else "Press, blog or other".
8. Georgian: most letters of each statement are Georgian; glossary terms carry the English in brackets. The Georgian pass
   is a second short session whose only tool is `read_draft` (the draft, fenced as data); it returns replacement prose by
   statement number and nothing else — quotes, page numbers, marks and laws stay from the first answer. Headings and
   "This is an analysis, not a legal opinion." are written by code.
9. Plain text only: markup, web addresses and images in the model's strings are refused. The page renders text, no image
   from outside, links `rel="noopener noreferrer"`; the browser test `web/e2e/outside-calls.spec.ts` gains the pages.

**Refused:** a row with status `refused` and one reason from a fixed list; no body. The run counts against the day.

The check does not prove that a page supports a sentence, that a translation is right or that the search was complete, and
it cannot detect a research machine that was itself broken into; it proves the model did not invent a link, a page or a
quote.

### 6. Starting from the site, storage, secrets

- The same way as the newsletter's Generate ([[SPEC-0022-newsletter-generate-period-and-skip]]): an owner-only route
  checks `core.app_role()`, reads this workflow's run list without following redirects (D-131), applies the limits,
  stores the request under the owner's session and dispatches. A second press while a run waits or runs is refused.
- **Reused:** `CLAUDE_CODE_OAUTH_TOKEN` and `GITHUB_DISPATCH_TOKEN`. The latter already has Actions read and write on
  this repository ([[ADR-0102-portfolio-records-and-dispatch-token]]): it can start, cancel and re-run any workflow here.
  Research needs no wider scope. The narrower option is no start button on the site: the owner starts runs from GitHub.
- **The job's database role.** `ingest_writer` is one role shared by every workflow that holds `INGEST_DATABASE_URL`
  (ingest, digest, newsletter, migrate, the pooler probe): with grants to it, each of them could read the owner's research
  topics and reports and insert a report that skipped the check. Recommended instead: a role `research_writer` that holds
  these grants only, with its own secret `RESEARCH_DATABASE_URL`, its password set by the owner. The owner decides before
  the migration is written; the rest of this ADR names the recommended form.
- **New:** `RESEARCH_REQUEST_KEY`, `RESEARCH_RESULT_KEY`, `RESEARCH_DATABASE_URL`. No wider token.
- **One migration** (`…_spec0025_research.sql`): `markets.research_requests` (the form's fields) and
  `markets.research_reports` (request, status, reason, model, body, pages: address, title, time, label, language — **no
  page text**; searches). Row rules on; the owner reads both, inserts requests and may delete his own report and request;
  `research_writer` reads requests, reads and inserts reports and cannot delete; no viewer rule; `core.refuse_change()`
  refuses update and truncate. Nothing is deleted by itself.

### 7. Standards for Comparison

Requirement lists are reviewed files in `ingest/research/standards/`: number, a short title in our own words, the official
link, the version date; the standard's text is not copied. FSB Key Attributes, 25 April 2024, 12 (FSB page); IADI Core
Principles, September 2025 (IADI page), 18 (BIS summary, seen through a search result only); Basel Core Principles, 25 April
2024, 29 (**not verified**); BRRD: a chosen list of about 20 themes with article numbers, **not verified**, shown to the
owner before use. "General good practice" has no list: the model names the requirements and each is marked "chosen by the
AI".

Quoting (read 2026-12-25): FSB allows non-commercial reproduction with the source, translations labelled unofficial; BIS a
limited extract (up to 400 words, 10%), translations labelled; IADI non-commercial reproduction, translations labelled;
EUR-Lex legal texts may be re-used. Terms of national laws and sites: **not verified**. Reports are the owner's own, quotes
are short, translations are labelled "unofficial translation by AI".

### 8. Limits and what one report uses

| Per model session | Overview | Comparison, per standard (at most 2) | Georgian pass (one, Georgian reports only) |
|---|---|---|---|
| Search calls | 12 | 12 | 0 |
| Page reads (12,000 characters each) | 20 | 25 | 0 |
| Model turns | 60 | 70 | 15 |
| Token ceiling (`--max-budget-usd`, at list price) | 2.00 | 3.00 | 1.00 |
| Step timeout | 25 min | 25 min | 10 min |

| Per report | Overview | Comparison |
|---|---|---|
| Job timeouts: prepare / research / store | 5 / 40 / 5 min | 5 / 70 / 5 min |
| Longest possible model time, two standards and Georgian | 35 min | 60 min |
| Run units a day (limit 3) | 1 | 2 |

Whether the budget flag stops a subscription run is **not verified**; the first run proves it. Without it the bounds are
the turns, the page count and size (at most 240,000 characters of page text an Overview) and the timeouts.

**One Overview, estimated, not measured:** 20 pages × about 3,000 tokens (Latin script) = 60k, plus search results and
instructions = about 80k tokens of context; about 35 turns at 45k on average = about 1.6M tokens read, 1.5M of them from
cache; 20k written. At the list price of Sonnet 5 in `tools/model_prices.toml` (2 / 10 / 0.20 cache read / 1.25× cache
write): 0.20 + 0.30 + 0.20 = **about 0.70 USD equivalent** in English; the Georgian pass adds about 0.35, and sources in
other scripts can double the page tokens. A Comparison: about 1.20 USD equivalent a standard (2.40 for two, about 2.90 in
Georgian). **Money charged: none** — it counts against the subscription's usage limits, like the
newsletter. No page read states a separate search fee for subscribers (**not verified**); if "usage credits" are switched on
in the account, use beyond the plan is billed, so the owner keeps them off.

Month ceiling: 3 units × 31 = 93 units. Actions minutes: standard runners are free in a public repository
(<https://docs.github.com/en/billing/concepts/product-billing/github-actions>); an Overview is expected to take 10–20.

## Alternatives considered

- **(a) The provider's server-side search and fetch through the API.** Page text, allow lists, `max_uses` and address rules
  come ready. Why not: a new secret (an API key) and pay-per-use money (searches 0.01 USD each plus all tokens at list
  price, roughly 1 to 3 USD a report) — the owner said no new paid service without asking.
- **(a2) Claude Code's WebSearch and WebFetch.** No code of ours to read pages. Why not: WebFetch hands the model a small
  model's answer, so no quote can be checked and the pages-read list rests on it.
- **(b′) Our code also does the search.** Why not: a free search source without a key, whose terms allow this, was not
  found or verified; a paid one needs a cost and a secret.
- **(c) No search: a fixed list of official sites per topic, following links.** Safest and needs nothing. Why not as the
  main way: "country (any)" cannot be listed. **It is the fallback** if WebSearch turns out unusable in the run:
  international bodies' sites plus addresses the owner types in.
- **One job, the database key only in the first and last step.** Why not: one machine; a broken reader could reach the key.
- **One sealing key for both directions.** Why not: the research machine could then open stored run files.
- **Send the topic as a run input or in the prompt.** Why not: visible to the public.

## Consequences

- (+) Every link, page and quote on the site is checked against what code read.
- (+) Nothing new is paid or installed; the newsletter is untouched.
- (−) Our reader is new code facing hostile pages, on a machine that holds the model token (section 2).
- (−) Pages needing a browser are not read. Only addresses the run was shown can be read.
- (−) **Not verified, proven by the first run:** the action with a local tool server, the hook on WebSearch and an
  allow-list of tools; that no tool can read a file, run a shell or load an `@path` from text; `openssl` on the runner.

## Verification

`tests/test_research_reader.py` (address and size rules on stand-ins), `tests/test_research_check.py`,
`tests/test_research_injection.py`, `tests/test_research_workflow.py` (reads `research.yml`: secrets per job and per step,
the tool allow-list, the pinned action, `cache-mode: none` with no override and no cache step, nothing uploaded unsealed,
run files kept 1 day, concurrency `research`, no schedule trigger, no request or report text in a `with:`, `env:` or
output; `permissions`, the reader's empty environment, the no-re-run and debug-log stops, quiet output, the sealing cipher
and the caps), `tests/test_research_jobs.py` (`prepare` and `store`: id and mode, the limit again,
open, check, insert, counts-only lines), `tests/test_research_form.py`, `tests/test_research_standards.py`,
`tests/db/test_research_access.py`, `web/tests/research-generate.test.ts` (the route, the hand modes refused) and
`web/e2e/research.spec.ts`. No live web in CI. The cases are listed one by one in [[PLAN-0016-research]] §2a.

## Change history

- 2026-12-25 — first version.
- 2026-12-25 — critic-security, first round: FAIL (1 high, 7 medium, 1 low, 2 unresolved). Fixed: the topic and report no
  longer pass through the prompt; no one-job fallback; two keys, the result sealed with a public certificate, empty
  environment and no cache in `research`; labels use the answering address; the Georgian session is fenced and returns
  prose only; only shown addresses are read; machine-made keys; `prepare` re-checks the id and the limit. The planted-page
  claim is narrowed to what code proves. The two unresolved points are probes in the plan's first run.
- 2026-12-25 — second round: 0 critical, 0 high, 3 medium, 1 low; inconclusive only on the two things the first run must
  prove (cache reach; account details and reachable tools). Fixed in the text: the hook takes address fields only; no
  re-runs; the two check modes described; the sealing cipher and key size named; the cache probe added.
- 2026-12-25 — after the plan's review: the test list completed; the probe makes two searches under a cap of 1 and uses a
  temporary workflow for the cache proof.
- 2026-12-25 — second round (allowed: high findings on secrets, access, a migration): needs-changes, 1 high, 3 medium,
  6 low — fixed; not re-reviewed. The cache question is decided from GitHub's documentation (`cache-mode: none`), the
  cache probe and temporary workflow are dropped; a separate database role is recommended; the Georgian pass has its own
  caps and the job timeouts cover the sum.
