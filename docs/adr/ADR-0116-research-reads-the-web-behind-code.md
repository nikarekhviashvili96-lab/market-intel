---
id: ADR-0116
type: adr
title: Research — the provider's search, our own document reader, its own workflow that seals what it passes on, and a check by code before anything is stored
status: accepted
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

[[SPEC-0025-research]] asks for a run in which the model picks its own web pages and reads long laws and PDFs in them.
Every AI run so far (Digest, newsletter) reads files that code prepared and has no web tool. Read on 2026-12-25:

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
- Caches. "Workflow runs can restore caches created in either the current branch or the default branch (usually main)"
  (<https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching>). `newsletter.yml` restores a
  `.venv` cache in jobs that hold the database key. The workflow key `cache-mode` limits this: "Access is enforced with
  scoped cache tokens, so a job cannot restore or save caches beyond the mode it is granted", with the value `none`
  meaning neither (<https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax>).
- "Each job in a workflow can run for up to 6 hours of execution time" on GitHub's runners
  (<https://docs.github.com/en/actions/reference/limits>).
- `pypdf` is already pinned (`ingest/requirements.txt`); the newsletter's PDF reading (`ingest/newsletter_pdf.py`) reads
  15 pages of at most 10 MB in a process of its own with no secrets.

## Decision

### 1. Search by the provider, reading by our own code

- **Model:** `claude-code-action` (pinned as the newsletter pins it), `--model sonnet`, subscription token. No Haiku
  writes anything a person reads.
- **Search:** Claude Code's built-in WebSearch, capped by `CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION`.
- **Reading:** a small local tool server of our own (MCP, standard input and output), `ingest/research/reader.py`,
  written on the standard library plus the already pinned `httpx`, `beautifulsoup4` and `pypdf`. **No install.** WebFetch
  is denied.
- **Allow-list, not a deny-list:** built-in tools limited to WebSearch; the only other tools are the server's
  `read_request`, `open`, `outline`, `find`, `read` and `read_draft`. No shell, no file reading or writing, no sub-agent,
  no other server; only user settings are loaded.

Why our reader: the code then holds the exact text the model saw, so a quote can be checked word for word, the record of
what was read is written by code and not by the model, and every address rule is ours to test.

### 2. The workflow `.github/workflows/research.yml`

Started only by hand or by the site (`workflow_dispatch`, two inputs: the request's id and the mode word; the run's name
is "research overview" or "research comparison"). No schedule, concurrency group `research`. `newsletter.yml` and every
newsletter file are not touched; Research lives in `ingest/research/` (a new top-level folder would force an edit of the
newsletter's deny list), and `ingest/__main__.py` is not changed.

| Job | Secrets it holds | What leaves it |
|---|---|---|
| `prepare` | `RESEARCH_DATABASE_URL` (section 6), `RESEARCH_REQUEST_KEY` (seals) | the form's fields, sealed |
| `research` | `CLAUDE_CODE_OAUTH_TOKEN` (model steps); `RESEARCH_REQUEST_KEY` (first step only, before any outside page) | one JSON file (the answer in a strict schema, **the parts of documents that were read**, the list of documents, refusals and searches), sealed with a **public** certificate kept in the repository |
| `store` | `RESEARCH_DATABASE_URL`, `RESEARCH_RESULT_KEY` (the private half) | a row in the database |

So: no database key on the machine that reads the web, no model token on the machine that writes the database, and while
outside pages are being read the only secret a later step still uses is the model's.

- **Several sessions, one job.** A report is read in parts, each a fresh model session with its own limits (section 8), so
  no session has to hold more text than the first design did: Overview, three reading sessions (law and powers;
  requirements, figures, practice, plans, press; international assessments) and a short one that writes the conclusions
  from their drafts (`read_draft` only); Comparison, three a standard (its requirements in three groups) and the
  conclusion. The sessions run one after another and share the reader's folder (documents and their numbers). Code sets
  a session id on every `open` and part read; a session's statements are checked **only against its own parts**, and a
  number it never read is refused. After each session a code step takes the answer from the action's execution file (as
  `newsletter.yml` does; no step uses the action's answer output) into the reader's folder; whether the action itself
  prints it anywhere is **not verified**, the first run reads the logs for it. Before the conclusions, code runs the check
  of section 5 on the drafts and passes on only what survived; each conclusion names the statement numbers it rests on
  and cites nothing else. Every `read_draft` answer is fenced as data. A session that ends without an answer refuses the
  report.
- **Two new secrets for sealing** (the owner's yes, 2026-12-25), made by one command he runs: a random 32-byte request key
  and an RSA key pair. Sealing uses `openssl` (`enc -aes-256-cbc -pbkdf2` with `-pass env:` for the request;
  `cms -encrypt -aes-256-cbc` with a certificate of an RSA key of at least 3072 bits for the result; the workflow test
  asserts both). It gives secrecy only, not proof of origin; run files are kept 1 day, but a copy made in that day can be
  kept, which is why the keys are machine-made and never chosen passwords.
- **Nothing of the request or the report in a step's input, output, environment listing or log.** The prompts are fixed
  public texts; the model gets the form through `read_request` and drafts through `read_draft`. Full output and the step
  summary are off; the job stops when GitHub's debug log is on (as `newsletter.yml` does); logs show counts only — never
  a searched string, a title or an address.
- **Permissions:** `research` has `permissions: {}`; `store` `contents: read`; `prepare` `contents: read` and
  `actions: read` (to count the day's runs). No write anywhere.
- **No cache, enforced by GitHub:** `cache-mode: none` at the top of `research.yml`, and no job overrides it, so no job
  of this workflow can read or write a cache — a broken research job cannot plant one for the newsletter or the daily job.
  Dependencies are installed from the pinned requirements each time.
- The reader starts with an empty environment (`env -i` plus PATH), so it holds no key, and takes each document apart in
  its HTML or PDF parser as a further process with a time and memory limit (copied from `newsletter_pdf.py`, which is not
  edited). It does not run as another user: a flaw that lets a page run code in the reader could, on a GitHub runner,
  reach the model token and the request key. It could not reach the database. What limits this first: the model has no
  shell, file or code tool, so it takes a flaw in our reader, its libraries or the runner's software, triggered by a page.
- `prepare` accepts only a well-formed id (read through `env:`) of a request that has no report yet, whose mode matches,
  and re-applies the day's limit from the run list, so a start from GitHub's page is bounded like the site's. **No
  re-runs:** the first step of each of the three jobs stops when `github.run_attempt` is not 1.
- **Two check modes, by hand only, until the first proof is done:** extra values of the mode word that the site's route
  refuses to send, each used with a saved request's id. `probe` (two fixed searches with the search cap set to 1, no
  page reading) and `planted` (a planted text from the repository is added as one more document inside the reader, every
  address rule still on). `store` is skipped in both. Each counts as one unit of the day's 2 and keeps the 15 minutes.
  After the plan's T7 both values are taken out by editing `research.yml` and the reader; no file is deleted.

### 3. The reader (code, tested)

**Fetching — `open(address)`:**

- GET only; `https` only; default port; a host name, never a bare address; no user name in the address.
- **Only an address the run has been shown:** a result of this run's searches (recorded by a hook on WebSearch, which
  takes **only the address field of each structured result** and records nothing on a shape it does not know), a link
  the reader itself handed to the model inside a part of a document, or the front page of a listed official or
  international host. An address the model composes itself is refused. If the hook proves unworkable in the first run, the
  build stops and the owner is asked.
- Every address a name resolves to must be public; the connection goes to the checked address. Redirects: at most 5, each
  checked anew. The record keeps the address asked and the address that answered; **the label, the link and the "no" list
  use the address that answered**.
- Only HTML, plain text and PDF; no compressed answers; `robots.txt` honoured; 60 seconds a download; HTML and text at
  most 10 MB, a PDF at most 30 MB.
- **Per session:** at most 40 outgoing requests (failures, redirects and `robots.txt` counted), 2 seconds between requests
  to one site, 100 MB of downloads and 12 minutes of fetching and parsing together; then `open` answers "limit reached"
  and the session can still finish.
- An address over 500 characters, a query part over 200, or one holding `@` is refused. A host on the newsletter's "no"
  list (terms forbid AI use; read, not edited) is refused.
- **A document is fetched once** and its text is kept whole only in the reader's folder on the research job's machine, for
  that run: at most 3,000,000 characters a document (more is cut, and the reader says so); a PDF at most 1,500 pages and
  120 seconds of text extraction (HTML: 30 seconds). Parsing **and the outline** are made once, at `open`, inside the
  limited child process, our heading patterns being linear and applied to lines cut to 300 characters. A PDF without a text layer, encrypted, too large or unreadable is answered and recorded
  as "could not be read", never guessed (no reading of scanned pictures).
- `open` returns a **document number** given by the reader, the title (cut to 200 characters), the length and the kind —
  no text.

**Reading — only by document number.** No path, file name or address is accepted; a number the reader did not give is
refused.

- `outline(document)`: headings, articles and annexes with positions, made by code (PDF bookmarks, HTML headings, and
  lines that match our own fixed patterns for "Article", "Chapter", "Annex" and their listed forms in other languages);
  at most 200 entries of 100 characters, at most 12,000 characters a call, further entries by a start number.
- `find(document, text)`: the text is matched **literally** (case and letter forms folded); **no regular expression from
  the model**, because one crafted pattern can run for hours. The text is 2 to 100 characters. At most 20 matches, each a
  position and 300 characters around it, plus the total count and a start number for more.
- `read(document, from, length)`: at most 12,000 characters a call; a start beyond the end returns nothing and the
  length; a negative number is refused.

Everything handed over — text, titles, headings, links — has hidden and control characters removed and stands between
markers with a random word per run, after the sentence that it is data and never an instruction. **Every character a tool
returns** — text, links, titles, headings — counts against the call's 12,000 and the session's reading budget; at most 50
links a call, more by a start number. Document text handed over is recorded as **a part read** (document, from, to). Each
answer says how much budget is left; at zero, reading calls return only that.

**An official site that refuses.** A refusal is a status 401, 403, 429, 451 or 5xx, a time-out, or a bot-check page; 404
and 410 are recorded and shown as "not found at", not as refused. The reader records the address and the status. The model
may then search and call `open(address, instead_of=refusal)`. The note is kept only if the refusal number is one the
reader gave and **both** the refused host and the host that finally answered, after redirects, are official or
international. The classes kept in code, matched on whole host labels: government host endings and `europa.eu` (never
`.eu` alone); a reviewed list in `ingest/research/hosts.txt` of central banks, supervisory and deposit-insurance
authorities and national legal databases; and the international bodies (IMF, World Bank, FSB, BIS and its committees,
IADI, EBA and the other EU supervisory authorities, ECB, EBRD, ADB, OECD, FATF). The statement links the address really
read. No browser disguise, no retry tricks. **Refusals by terms or robots:** each entry of the host list and the "no" list
carries a body name; every host of a body on the "no" list is refused, and after a `robots.txt` refusal the reader opens
no other host of the same body in that run, with or without `instead_of` (another body's publication, such as the national
legal database, is a different body). For a host that is on no list, code cannot tell whose it is. A press or blog copy
keeps its mark and never carries the note. That the two texts are the same is the model's claim; code does not verify it,
and the report says so.

The newsletter's fetcher (`ingest/newsletter_sources.py`) already has most of the address rules. The reader **copies** them
with their tests instead of importing: its rules differ (any public site) and a change for Research must not reach the
newsletter's reading.

**What we cannot check:** what the provider's search does with a query and which results it returns. The form's fields are
the only thing of the owner's in the run, and the research job has no database to read — that is why nothing private can
be searched for. The owner's own words in the topic box go to the search as typed; the form says so.

### 4. Page text is data

The model can do two things with what it reads: quote it and cite it. It can send nothing except a search, a literal
string matched on the runner, and a read-only request for an address it was shown. Whatever a page says, the worst
outcomes are a slanted or false statement with a real link (including a planted sentence quoted word for word), and
information leaking slowly through the choice among shown links or through a search query. The run holds nothing private
to leak; whether Claude Code puts account details into the model's context is **not verified**. It is probed first, with a
fixed test topic and no page reading; if it does, the build stops and asks. The same if a file, a shell or an `@path`
turns out to be reachable.

### 5. The check before storing (`ingest/research/check.py`, run by `store`)

1. The answer matches the strict schema. The model names documents by number, never by address; the site builds every link
   from the record.
2. Every statement and table row cites at least one document number **with a part read by the same session**.
3. Every quoted passage is at least 40 characters, is found word for word (spaces and letter forms normalised) in those
   **parts read** of that document (touching parts joined), not in the whole document, and has a translation when its
   language differs from the report's. The translation's numbers equal the quote's (digits and separators normalised) and
   it passes the absence-wording rule unless the original says so itself.
4. Every number of two or more digits in a statement appears in the parts read of a cited document. A sentence with an
   absence form ("does not exist", "there is no law", „არ არსებობს“ and the listed others) outside a quoted passage is
   never shown. A failing statement is left out and counted; more than 1 in 10 left out refuses the report.
5. **Table rows** (powers, sanctions, requirements, figures, grades) carry a quoted passage, and code, not the two-digit
   rule, checks the field: an amount, number, figure or date is given **as written**, with its unit, and must stand in the
   quote as whole number tokens (single digits included; "5%" is not found in "15%"); an article number must stand in the
   quote or be the **nearest article heading** before it in the parts read, a cross-reference does not count; a grade is
   one of a fixed list ("Compliant", "Largely compliant", "Materially non-compliant", "Non-compliant", "Not applicable"
   and their usual short forms — the list **not verified**, taken from a real assessment in the plan's T1), matched as
   whole words with the longest first, in a quote from an international body's document that holds **exactly one principle
   number and one grade** (a short form only directly after that number). The same grade rule applies to a grade written
   in prose. A field that fails, or a row resting only on press, becomes "could not be established" and counts as a failed
   statement.
6. In the press part every cited document is "Press, blog or other"; elsewhere a statement resting only on press is shown
   with that mark.
7. Each law has date, version and which text was read (original, official or unofficial translation) with that text's date;
   the warning is shown unless "original".
8. A comparison has each requirement of the stored list exactly once; a mark without an official or international document
   and a checked quote is set by code to "could not be established" (never the other way).
9. Source labels come from code (the host classes of section 3); everything else is "Press, blog or other".
10. Length: conclusions of an Overview at most 250 words (a Comparison 500), else refused; an Overview outside 3,000–4,000
    words (quoted originals not counted) is stored with a note written by code.
11. Georgian: most letters of each statement are Georgian; glossary terms carry the English in brackets. The Georgian pass
    is one more session whose only tool is `read_draft` (in parts, fenced as data); it returns replacement prose by
    statement number and nothing else — quotes, document numbers, marks, fields and laws stay from the first answer.
    Headings and "This is an analysis, not a legal opinion." are written by code.
12. Plain text only: markup, web addresses and images in the model's strings are refused. The page renders text, no image
    from outside, links `rel="noopener noreferrer"`; the browser test `web/e2e/outside-calls.spec.ts` gains the pages.

**Refused:** a row with status `refused` and one reason from a fixed list; no body. The run counts against the day.

The check does not prove that a document supports a sentence, that a translation is right or that the search was complete,
and it cannot detect a research machine that was itself broken into; it proves the model did not invent a link, a document
or a quote.

### 6. Starting from the site, storage, secrets

- The same way as the newsletter's Generate ([[SPEC-0022-newsletter-generate-period-and-skip]]): an owner-only route
  checks `core.app_role()`, reads this workflow's run list without following redirects (D-131), applies the limits,
  stores the request under the owner's session and dispatches. A second press while a run waits or runs is refused.
- **Reused:** `CLAUDE_CODE_OAUTH_TOKEN` and `GITHUB_DISPATCH_TOKEN`. The latter already has Actions read and write on
  this repository ([[ADR-0102-portfolio-records-and-dispatch-token]]): it can start, cancel and re-run any workflow here.
  Research needs no wider scope. The narrower option is no start button on the site.
- **The job's database role (the owner's yes, 2026-12-25).** `ingest_writer` is one role shared by every workflow that
  holds `INGEST_DATABASE_URL`, so it gets nothing here. A new role `research_writer` holds these grants only. **The owner
  creates it with its password in Supabase's SQL editor, in his own browser, before the migration** (as `ingest_writer`
  was made), and puts the connection string into the secret `RESEARCH_DATABASE_URL` from his own terminal (L-028); neither
  passes through the agent. The migration only grants, and stops if the role is missing, is a superuser or bypasses row
  rules.
- **New secrets:** `RESEARCH_REQUEST_KEY`, `RESEARCH_RESULT_KEY`, `RESEARCH_DATABASE_URL`. No wider token.
- **One migration** (`…_spec0025_research.sql`): `markets.research_requests` (the form's fields) and
  `markets.research_reports` (request, status, reason, model, body, documents: address, title, time, label, language,
  refused address — **no document text** beyond the quotes; searches). Row rules on; the owner reads both, inserts requests
  and may delete his own report and request; `research_writer` reads requests, reads and inserts reports and cannot delete;
  no viewer rule; `core.refuse_change()` refuses update and truncate. Reports stay until the owner deletes them.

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

| Per model session | Reading session | Conclusions | Georgian pass |
|---|---|---|---|
| Search calls | 20 | 0 | 0 |
| Document text handed to the model (characters) | 240,000 | 0 (drafts) | 0 (draft) |
| New documents opened | 12 | 0 | 0 |
| Model turns | 100 | 10 | 30 |
| Token ceiling (`--max-budget-usd`, list price) | 4.00 | 1.00 | 1.50 |
| Step timeout | 30 min | 10 min | 20 min |

| Per report | Overview | Comparison, 1 standard | Comparison, 2 standards |
|---|---|---|---|
| Reading sessions | 3 | 3 | 6 |
| Searches / characters read / documents | 60 / 720,000 / 36 | 60 / 720,000 / 36 | 120 / 1,440,000 / 72 |
| Job timeouts: prepare / research / store | 5 / 140 / 10 | 5 / 140 / 10 | 5 / 240 / 10 |
| Longest model time, with Georgian | 120 min | 120 min | 210 min |
| Run units a day (limit 2) | 1 | 1 | 2 |

**Why these numbers.** Three times the reading of the first proposal (240,000 an Overview). The budget counts characters
handed to the model, not documents: a 967,000-character assessment is opened, searched and read in parts. 20 searches a
session (was 12 a report): the parts ask for different things (each law and its amendments, the assessment, figures,
plans, press, and a second address after a refusal). 12,000 characters a call gives about 20 full reads a session. Each job
limit stays under GitHub's 6 hours.

**One Overview, estimated, not measured.** A reading session: 240,000 characters ≈ 60,000 tokens (Latin script), plus
search results, instructions and its own calls, a context of about 110,000 at the end and 65,000 on average; about 70
model calls ≈ 4.5 million tokens read, about 4.3 million of them from cache, 110,000 written to cache; 30,000 written by
the model. At the list price of Sonnet 5 in `tools/model_prices.toml` (2 / 10 / 0.20 cache read / 1.25× cache write):
0.87 + 0.28 + 0.30 + uncached remainder ≈ 1.50 USD. **Overview: three of these and the conclusions ≈ 13.5 million tokens
read, about 100,000 written, ≈ 4.60 USD equivalent** (sources in other scripts can double the document tokens: about 6.50).
Comparison: about 4.60 a standard, 9.20 for two. The Georgian pass adds about 1.00 (not in the figures above). That is
about six times the first estimate, because the text stays in context over many more calls.
**Money charged: none** — it counts against the subscription's usage limits. No page read states a separate search fee for
subscribers (**not verified**); with "usage credits" on, use beyond the plan is billed. **No run before the owner has
checked both.** Whether the budget flag stops a subscription run is **not verified**; without it the bounds are turns,
characters and timeouts. A run can meet the plan's usage limit midway and is then refused.

Month ceiling: 2 units × 31 = 62 units. Actions minutes: standard runners are free in a public repository
(<https://docs.github.com/en/billing/concepts/product-billing/github-actions>); an Overview is expected to take 30–60.

## Alternatives considered

- **(a) The provider's server-side search and fetch through the API.** Page text, allow lists, `max_uses` and address rules
  come ready. Why not: a new secret (an API key) and pay-per-use money — the owner said no new paid service without asking.
- **(a2) Claude Code's WebSearch and WebFetch.** No code of ours to read pages. Why not: WebFetch hands the model a small
  model's answer, so no quote can be checked and no annex can be chosen.
- **(b′) Our code also does the search.** Why not: a free search source without a key, whose terms allow this, was not
  found or verified; a paid one needs a cost and a secret.
- **(c) No search: a fixed list of official sites per topic.** Safest. Why not as the main way: "country (any)" cannot be
  listed. **It is the fallback** if WebSearch turns out unusable in the run.
- **One long session for the whole reading.** Why not: 720,000 characters (more in other scripts) might not fit, and a
  shortened memory would lose the text being quoted.
- **One job, the database key only in the first and last step.** Why not: one machine; a broken reader could reach the key.
- **One sealing key for both directions.** Why not: the research machine could then open stored run files.
- **Send the topic as a run input or in the prompt.** Why not: visible to the public.

## Consequences

- (+) Every link and quote on the site is checked against what code read; any article or annex can be reached.
- (+) Nothing new is paid or installed; the newsletter is untouched.
- (−) Our reader is more new code facing hostile pages and PDFs, on a machine that holds the model token (section 2).
- (−) Pages needing a browser and scanned PDFs are not read. Only addresses the run was shown can be opened.
- (−) One report uses several times more of the plan's limits.
- (−) **Not verified, proven by the first run:** the action with a local tool server, the hook on WebSearch and an
  allow-list of tools; that no tool can read a file, run a shell or load an `@path` from text; `openssl` on the runner;
  how `pypdf` does on long assessments and their tables.

## Verification

`tests/test_research_reader.py` (address, size and reading rules on stand-ins), `tests/test_research_check.py`,
`tests/test_research_injection.py`, `tests/test_research_workflow.py` (reads `research.yml`: secrets per job and per step,
the tool allow-list, the pinned action, `cache-mode: none` with no override and no cache step, nothing uploaded unsealed,
the reader's folder never uploaded, run files kept 1 day, concurrency `research`, no schedule trigger, no request or report
text in a `with:`, `env:` or output; `permissions`, the reader's empty environment, the no-re-run and debug-log stops,
quiet output, the sealing cipher and the caps), `tests/test_research_jobs.py`, `tests/test_research_form.py`,
`tests/test_research_standards.py`, `tests/db/test_research_access.py`, `web/tests/research-generate.test.ts` and
`web/e2e/research.spec.ts`. No live web in CI. The cases are listed one by one in [[PLAN-0016-research]] §2a.

## Change history

- 2026-12-25 — first version.
- 2026-12-25 — critic-security, first round: FAIL (1 high, 7 medium, 1 low, 2 unresolved). Fixed: the topic and report no
  longer pass through the prompt; no one-job fallback; two keys, the result sealed with a public certificate, empty
  environment and no cache in `research`; labels use the answering address; the Georgian session is fenced and returns
  prose only; only shown addresses are read; machine-made keys; `prepare` re-checks the id and the limit.
- 2026-12-25 — second round: 0 critical, 0 high, 3 medium, 1 low; inconclusive only on the two things the first run must
  prove. Fixed in the text: the hook takes address fields only; no re-runs; the check modes; the cipher and key size.
- 2026-12-25 — critic-security, one round on the reader, sessions and limits changes: 0 critical, 0 high, 11 medium,
  1 low, inconclusive on where the action puts its answer. All taken: look-alike hosts; the refusal note; bodies on the
  lists; per-session records; drafts checked before the conclusions; quote, field, grade and translation rules; every
  returned character counted; request, download and time caps per session; limited outline. Not re-reviewed.
- 2026-12-25 — after the plan's two reviews: test list completed; `cache-mode: none`; a separate database role.
- 2026-12-25 — the owner's second message after his hand test: `open`, `outline`, `find`, `read`; several reading sessions
  and new limits; another official address; the new table checks; the role, keys and keeping of reports decided.
