---
id: ADR-0117
type: adr
title: Research — every session is a named specialist with a versioned method file, and a separate reviewer that can only remove or mark a statement
status: accepted
date: 2026-12-25
deciders: owner (`/approve`); proposed by Claude
related:
  - "[[ADR-0116-research-reads-the-web-behind-code]]"
  - "[[SPEC-0025-research]]"
  - "[[PLAN-0016-research]]"
  - "[[research-standards]]"
---

# ADR-0117: Named specialists and a skeptical reviewer

## Context

[[ADR-0116-research-reads-the-web-behind-code]] reads a report in several model sessions with fixed limits and checks the
answer by code. It does not say who a session is. The owner (2026-12-25, quoted in [[SPEC-0025-research]] §1) wants each
session to be a named specialist with its own written method kept in the repository, and a separate reviewer that did
not write the report. The code check proves that a link, a document and a quote are real; it cannot see that a sentence
says more than its quote, that a law is an old version or that two sections disagree.

This ADR **adds** to ADR-0116, which stays in force. It has no `supersedes` field, because that would retire ADR-0116
whole. It changes exactly two things in it, both from §8: the `research` job's timeout becomes **170 minutes** (was 140)
for an Overview or one standard and **290** (was 240) for two standards; and §2's sessions gain the review between the
reading and the conclusions. Every other decision of ADR-0116 stands as written.

## Options considered

1. **A method written into each session's prompt inside the workflow or code.** Rejected: the owner cannot read it, and
   a report cannot name which method made it.
2. **Claude Code's own Skills (`.claude/skills`, the Skill tool).** Rejected: it adds a tool to the allow-list, the model
   decides whether to load one, a skill there can name tools of its own, and ADR-0116 loads only user settings.
3. **Plain files in the repository, put into the session's instructions by our code.** Chosen.
4. **The reviewer as a second pass of the writing sessions.** Rejected: the writer judges its own text.
5. **A reviewer that may search the web.** Rejected: it gives the judging session a way to send data out and to bring in
   new claims, and costs a second set of searches.
6. **A reviewer that sees only the statements and quotes.** Rejected: an exception left out of a quote or a later
   amendment stands outside the quote.
7. **A reviewer that reads the documents this run already stored, and nothing else.** Chosen.

## Decision

### 1. Five roles, five files

`ingest/research/skills/`: `legal-analyst.md`, `standards-assessor.md`, `sector-analyst.md`, `skeptical-reviewer.md`,
`editor.md`. A header (name, version, date, status, sessions, sources with links and the date read) and a body of
instructions. They are public, like the repository, and hold nothing of the owner's.

Which session gets which file is one table in code. The content of each Overview session is as ADR-0116 §2 has it.

| Session | Files |
|---|---|
| Overview 1, law and powers (parts 2, 3, 4, 6) | legal analyst |
| Overview 2, requirements, figures, practice, plans, press (parts 5, 7, 8, 11, 12) | sector analyst, and the legal analyst's as its rules for reading a law |
| Overview 3, international assessments (parts 9, 10) | standards assessor |
| Comparison, one standard: 3 reading sessions, one per group of requirements | standards assessor and legal analyst |
| Comparison, two standards: 6 reading sessions, 1–3 the first standard's groups, 4–6 the second's | the same |
| Comparison against general good practice (counts as a standard) | the same |
| Review | skeptical reviewer |
| Conclusions; the Georgian pass | editor |

Parts 13 and 14 are joined by code from all reading sessions. Which part a session writes stays in the form files.

### 2. How a method reaches a session

- `ingest/research/skills.py` reads the header and body, refuses an unknown header key, a missing file, a body holding
  `@` (Claude Code can read `@path` as "load this file"), and joins the fixed task text with the body. A code step before
  each model step writes the result to a file in the runner's temporary folder.
- The session receives it **as instructions** (its system prompt: `--append-system-prompt-file` with a fixed path in the
  workflow; whether the pinned action passes it through is **not verified** and is proven in the first run; the fallback
  is the step's `prompt` input, through a step output with a random delimiter, new each run, used in `prompt:` only; this
  is the single exception to section 3, and a test holds the output to that one use). It never comes
  back through a reader tool, and no tool can read the skills folder. Page text still arrives only as fenced data.
- If the file cannot be composed, the step fails and the session does not start.
- **A report names its method.** For each session the sealed result carries the skills' names, versions and SHA-256
  (line endings normalised); `store` computes them again from its own checkout of the same commit and refuses a
  difference. The report page shows name and version; the hash is in the stored body.
- **A skill is reviewed like code.** A change is a pull request. `skills/versions.json` holds each file's version and
  hash, and a test fails when a body changes without a new version.

### 3. A skill gives no new tool, access or network

A session's tools, permissions, settings, network rules, secrets, caps and model are literals of `research.yml` and the
reader, exactly as ADR-0116 has them, and are the same with any skill text. The loader returns text and nothing else:
nothing of a skill file reaches `claude_args`, a `run:` line, an environment variable or a permission. A test builds
every session's configuration with the real skills and with skills that hold tool-like directives ("allow Bash",
"open this address", a header naming tools) and asserts that the configurations are identical, the header refused and
the body only ever instructions.

### 4. The skeptical reviewer

- **A new session**, with no memory of the writing sessions. It gets the statements that survived the check, each with a
  statement id issued by code, its quotes, document numbers, part, and the list of expected topics of each part.
- **Tools: `read_draft`, `outline`, `find`, `read`.** No WebSearch, no `open`; the reader in review mode refuses `open`
  itself. So it reads only documents already fetched in this run and has no way to send anything out. What it reads
  there creates no part that a statement can cite. Its document numbers are those of the whole run.
- **Its answer is a list of operations and nothing else**: `remove(id, reason)` or `mark(id, reason)`. The reason is one
  of a fixed list: claim stronger than its source; quote does not support; law version not in force; contradicts (with
  the other id); official grade without its assessment; absence wording; press not marked; missing topic (with the
  topic's id from the list; only as a mark on a part's id). Code writes the sentence the reader sees: "The reviewer
  doubts this: …". **No free text**, so the reviewer cannot add a claim, a number or a link.
- **Validated by code** with a strict schema and no extra properties: an unknown id, reason or field, or two operations
  on one id, refuses the report, as does a session with no answer.
- **Nothing passes unreviewed in silence.** A statement that did not fit in the 120,000 characters handed to the
  reviewer is marked by code "not reviewed" (a reason only code uses), shown so, and barred from the conclusions.
- **Nothing vanishes silently.** Removed statements stand in "What was removed by the review", each with its text and
  reason. A removed row of a Comparison stays in its table as "could not be established" (every requirement still
  appears once). A missing topic is shown under its part.
- **A limit on removing, and a notice.** A planted sentence could tell the reviewer to delete or to doubt the truth.
  Counted per review session, on distinct statements it was given: if it removes more than 1 in 4, nothing is removed and
  all of those become marks; and if more than 1 in 4 are removed or marked, code writes a notice **above the
  conclusions**: how many were doubted, and that the conclusions rest only on the rest. What the reviewer removes or
  marks never counts toward the 1-in-10 refusal of ADR-0116 §5 (that counts only the code check's failures).
- **The editor** is not given the removed or marked statements at all (`read_draft` holds neither their text nor their
  quotes, only a count); a conclusion cites only ids it was given, and code checks them. Code cannot prove that the
  editor's words come from the ids it cites.
- One review session for an Overview; one per standard for a Comparison.

**Order:** reading sessions → check by code → reviewer → check by code → editor → check by code → (Georgian pass →
check) → seal → `store`, which checks **every** statement first, removed ones included, then validates and applies the
operations, then checks the result, the removed list included. All model sessions stay in the one
`research` job; `store` still holds no model token and `research` no database key.

### 5. The official-grade rule

A grade appears only as found in a named assessment, with its title, date and the edition of the standard
([[research-standards]]). The title comes from the reader's record of the document; the date and the edition must stand
in a part read of that document; otherwise the row is "could not be established". The report's own finding is one of "in place",
"partly", "not in place", "could not be established" and is never called a grade or a rating.

### 6. Limits of the review, and what it adds (all estimated, nothing measured)

| Per review session | |
|---|---|
| Search calls; new documents | 0; 0 |
| Document text read back (characters); statements given | 120,000; at most 120,000 |
| Model turns | 40 |
| Token ceiling (`--max-budget-usd`, list price) | 2.00 |
| Step timeout | 20 minutes |

**The arithmetic.** The statements and quotes are about 80,000 characters (20,000 tokens), the passages read back 120,000
(30,000 tokens), instructions and tools 8,000 tokens: a context ending near 70,000 tokens, 45,000 on average, over about
30 model calls ≈ 1.4 million tokens read, 1.3 million of them from cache, 70,000 written to cache, 10,000 written by the
model. At the list prices ADR-0116 §8 uses (2 / 10 / 0.20 cache read / 2.50 cache write per million): 0.26 + 0.18 + 0.10
+ 0.10 uncached ≈ **0.60 USD, 5 to 10 minutes**, per review session. The method files add about 1,000 to 2,000 tokens to
every other session's context: about 0.10 USD a report.

| Per report | Overview | Comparison, 1 standard | Comparison, 2 standards |
|---|---|---|---|
| Review sessions | 1 | 1 | 2 |
| List-price use of the plan (before → with the review) | 4.60 → 5.30 | 4.60 → 5.30 | 9.20 → 10.60 |
| Tokens read | 13.5 → 15 million | 13.5 → 15 million | 27 → 30 million |
| Usual added time | 5–10 min | 5–10 min | 10–20 min |
| Longest model time, with Georgian (before → now) | 120 → 140 min | 120 → 140 min | 210 → 250 min |
| `research` job timeout | 170 min | 170 min | 290 min |

Sources in other scripts: about 6.50 → 7.20 an Overview. The Georgian pass still adds about 1.00. Each job stays under
GitHub's 6 hours. **2 run units a day still hold**: the unit counts reports, not sessions; a day now uses at most about
10.60 USD at list price of the plan where it used 9.20. Money charged: none (usage credits are off, owner 2026-12-25). A
run that meets the plan's limit, in any session, stops and is refused with that reason; nothing starts again by itself.

## Consequences

- (+) The owner can read how each part is researched, and each report says which version made it.
- (+) Overstatement, old versions and contradictions get a second reader that cannot write.
- (−) More of the plan's limits and more minutes; one more session that can fail and lose a run.
- (−) The reviewer is the same model family and reads the same planted pages: it can be steered to mark or to remove, or
  to stay silent. It cannot add, and removals are shown.
- (−) A method file is a new thing to keep right when a standard changes.
- (−) Not verified: the system-prompt file flag through the action; how often the reviewer is right.

## Verification

`tests/test_research_skills.py` (header, hashes and versions, no `@`, every session kind has its files, configuration
independent of skill text, no tool reads the folder), `tests/test_research_review.py` (operations schema, unknown id,
extra field, the 1-in-4 rule, removed list, editor cites no marked id), `tests/test_research_workflow.py` (the order of
steps, review mode, no search in it, caps, timeouts), `tests/test_research_reader.py` ("open refused in review").
The cases are listed in [[PLAN-0016-research]] §2a.

## Change history

- 2026-12-25 — first version.
- 2026-12-25 — critic-security, one round: 0 critical, 0 high, 6 medium, 4 low, inconclusive on whether the action passes
  the method and whether it prints answers (both proven only by the first runs). All ten taken: a notice for mass
  marking; `store` checks before and after the operations; how removals are counted; the editor is not given doubted
  statements; statements over the cap are marked; the grade's date and edition read from the document; the prompt
  fallback named; and in the plan the marker proof, the limit message and the caps. Not re-reviewed.
