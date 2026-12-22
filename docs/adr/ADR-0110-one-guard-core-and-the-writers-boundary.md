---
id: ADR-0110
type: adr
title: One guard core for the Digest and every kind of issue, and the writer's boundary — a per-source mark in code decides what may be given to the writer (FINMA: no, until its terms are clear)
status: proposed
date: 2026-12-22
deciders: owner (`/approve`); proposed by Claude Fable 5.2
related:
  - "[[SPEC-0019-regulatory-newsletter]]"
  - "[[SPEC-0020-weekly-letter]]"
  - "[[SPEC-0008-ai-digest-and-news-sentiment]]"
  - "[[ADR-0007-ai-security-and-observability]]"
  - "[[ADR-0109-one-newsletter-workflow-schedule-and-generate]]"
  - "[[radar-sources]]"
  - "[[PLAN-0006-regulatory-newsletter]]"
---

# ADR-0110: One guard core, and what may be given to the writer

## Context

[[SPEC-0019-regulatory-newsletter]] §3 says of the Digest's guard: "The parts of its guard that both use move into
one shared place without changing the Digest's own tests (intent §5, 'One guard, not two'); how is a stage-3 question
(an ADR)." REQ-1910 lists what is reused: how a number is read out of a sentence and compared, how Claude's answer
file is read, the split between hard rules (refuse) and format rules (one retry), storing a refused result with its
reason, and a public log of counts only. Today all of that lives in one file, `ingest/digest_guard.py` (`tokens`,
`number_ok`, `Verdict`, `read_execution`, `public_lines`, `write_feedback`), tested by `tests/test_digest_guard.py`.

REQ-1907 adds a second boundary: each source carries a mark "may be given to the writer". The owner ruled on
2026-12-22: "D-112 (FINMA): confirmed, owner only, title and link only in the Radar … until that is clear, the
newsletter shows FINMA items as title and link only." [[radar-sources]] records FINMA's terms ("Any reproduction
requires the prior written consent of the copyright holder").

Both are cross-cutting: every later kind of issue passes through them, and a mistake in either is the fault the
whole feature exists to prevent.

## Decision

1. **One implementation of the shared parts, reached in two steps so that the live Digest is not touched before
   3 January 2027.** The shared parts are: reading numbers out of text and comparing them digit for digit, reading
   Claude's answer file, the verdict with its hard and format problems, the public counts-only lines, and the
   feedback file for the one retry.
   - *Now:* the newsletter's guard **imports** these from `ingest/digest_guard.py` exactly as they are. That file,
     `tests/test_digest_guard.py` and `digest.yml` are not edited at all. There is one guard, not two — the Digest's
     code is the one copy.
   - *After 3 January, in its own pull request:* the shared parts move into a new module `ingest/guard_core.py`
     without a change of behaviour; `ingest/digest_guard.py` imports them and keeps exporting the same names, so the
     Digest's tests still pass unedited. The move is made only when no issue is due within a week.
   The safer route is chosen on purpose: a refactor of the live Digest's guard merged around 25 December would have
   run under too few daily Digests to be trusted before the newsletter and the 3rd depended on it.
2. **`ingest/newsletter_guard.py` holds the per-item checks every kind uses** — each number, date and link of an item
   against that item's own source text (exactly the text the writer was given), "an item must be a read candidate",
   "no web address inside a sentence", the retry — and takes a kind's own rules as a plug-in:
   `ingest/newsletter_regulatory.py` for topics, stars, "always stay", the left-out kinds and the sizes; the Weekly
   letter brings its own file later.
3. **Hard rules are never relaxed to get an issue out.** A refused issue is stored with its reason and shown
   nowhere. The only second chances are the one format retry inside a run and the scheduled backups of
   [[ADR-0109-one-newsletter-workflow-schedule-and-generate]].
4. **The writer's boundary is one table in code, `ingest/newsletter_terms.py`**: for each Radar institution, whether
   its documents may be given to the writer, with the date and the place in [[radar-sources]] where its terms were
   read. A source marked "no" is taken out **before** the shortlist is chosen, so it never takes one of the
   24 places; it is not fetched, reaches no writer file in any form — not even its title — and is listed by code under "Could not be read" with the words "Not summarised: the source's terms do not allow it"
   (REQ-1907, REQ-1908). The table starts with **FINMA: no**; every other official institution: yes, the spec's
   default, each confirmed or changed when its terms are read in the plan's first task.
5. **Turning the FINMA switch is one line in that table**, changed by a pull request after the owner's word that its
   terms are clear; a test pins both positions. It is deliberately not a setting on the site or in the database: a
   change of what a publisher's text may be used for should leave a dated, reviewed record.
6. **The writer keeps the Digest's limits** ([[ADR-0007-ai-security-and-observability]]): its only tool is reading
   the prepared source files; no web, shell or write tool; source text is material, never an instruction; the public
   log shows counts only.

## Alternatives considered

- **Copy the shared functions into the newsletter's guard.** Why not: two copies of "how a number is compared" will
  drift, and the intent says "One guard, not two".
- **Rewrite the Digest's guard on top of a new general framework.** Why not: the Digest is live and correct; the
  spec forbids changing its tests, and a rewrite nine days before the first issue is risk without benefit.
- **Keep the "may be given to the writer" mark in the database** (a column on the sources' registry). Why not: it
  needs a migration now and a write to live to turn it; a line of code with a test is smaller, reviewed and dated.
- **Leave FINMA out of the issue entirely.** Why not: the owner asked for title and link; the block "Could not be
  read" already has that form.

## Consequences

- (+) One place decides how a number is compared — for the Digest, the Regulatory Newsletter and the Weekly letter.
- (+) A publisher's text cannot reach the writer by oversight: the default for a source missing from the table is
  "no".
- (−) Until the move, the newsletter's guard depends on a file named for the Digest, and a change to the Digest's
  guard could change the newsletter's; the newsletter's own tests would show it.
- (−) `digest_guard.py` is touched once, after 3 January (imports only); the proof that nothing changed is its
  untouched test file.
- (−) Turning a source's mark takes a pull request and about 20 minutes of checks, not a click.
- (−) The digit check's known limit stays (SPEC-0019 §8): a figure inside an injected line of an item's own source
  passes; the owner's check of three items per issue covers it.

## Verification

- Before 3 January: `git diff --stat main -- ingest/digest_guard.py tests/test_digest_guard.py .github/workflows/digest.yml`
  is empty on every pull request of the newsletter. After the move: `tests/test_digest_guard.py` passes with no edit.
- `tests/test_newsletter_guard.py`: one case per rule of AC-1905, AC-1906, AC-1913, AC-1915 and AC-1918, each seen
  failing first.
- `tests/test_newsletter_terms.py`: with FINMA marked "no", a FINMA candidate is not requested, is in no writer
  file, and is listed with its fixed words; with the mark turned in the test, it is read like any other; a source
  missing from the table is treated as "no".
- A unit test reads `newsletter.yml` and asserts the writer's allowed tools are reading the prepared files only.
