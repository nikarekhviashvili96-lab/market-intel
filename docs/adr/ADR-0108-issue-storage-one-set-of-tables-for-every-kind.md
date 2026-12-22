---
id: ADR-0108
type: adr
title: Issue storage — one set of three append-only tables in `markets` carries every kind of issue (regulatory, weekly); the job writes, the owner reads, nobody else gets a row, nothing is ever deleted
status: proposed
date: 2026-12-22
deciders: owner (`/approve`); proposed by Claude Fable 5.2
related:
  - "[[SPEC-0019-regulatory-newsletter]]"
  - "[[SPEC-0020-weekly-letter]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[ADR-0107-percent-only-weekly-portfolio-return]]"
  - "[[PLAN-0006-regulatory-newsletter]]"
---

# ADR-0108: Issue storage — one set of tables for every kind of issue

## Context

[[SPEC-0019-regulatory-newsletter]] REQ-1902 says what is kept for every run and leaves the tables to this ADR ("the
data model itself is an ADR at stage 3"). The owner's words for it: "Storage must carry both kinds of issue from the
start" (2026-12-22) and, for the Weekly letter ([[SPEC-0020-weekly-letter]]), "Same storage … as SPEC-0019 … Two
places on the site, one system." Links, pasted texts and reading records are "kept with their issue".

What exists (read in `supabase/migrations/` on 2026-12-22, not in the database):

- The Digest's table `markets.digests` (`20261211000200_spec0008_digests.sql`) is the model: append-only (the trigger
  `core.refuse_change()` refuses update, delete and truncate for every role), status `ok` or `rejected` with a
  reason, read by the owner only (`core.app_role() = 'owner'`), written only by the job's role `ingest_writer`.
- The schema `markets` is already among the schemas the site's data API serves (`supabase/config.toml`:
  `core`, `markets`, `portfolio`), so a table there needs no click in Supabase.
- The repository and its run pages are public, so the owner's choices and pasted texts must reach the job through the
  database, by a reference (REQ-1904).

## Decision

1. **Three tables in the schema `markets`, each with a `kind`-free access rule** (rules are per table, not per kind):

   | Table | One row is | Main columns |
   |---|---|---|
   | `markets.issue_requests` | one start of a run — the choices the job works from | `id` (random UUID — the only thing passed to the workflow), `kind` (`regulatory` or `weekly`), `period_start`, `period_end`, `origin` (`scheduled` or `generated`), `focus` (text array), `links` (JSON list of at most 5: address, optional title, optional pasted text), `created_at`, `created_by` |
   | `markets.issues` | one written result, good or refused | `id`, `request_id` → `issue_requests`, `kind`, `period_start`, `period_end`, `origin`, `created_at`, `status` (`ok` or `rejected`), `reason` (set exactly when rejected), `model`, `title`, `body` (JSON, its shape set per kind), `shortlist` (JSON: the candidates with their points and flags), `facts` and `facts_hash` (empty for a kind without figures; the Weekly letter's facts go here), `usage` (JSON: counts of pages, documents, characters, writer steps, retry, tokens when known) |
   | `markets.issue_sources` | one source of one issue's candidate — the reading record | `issue_id` → `issues`, `position`, `item_link` (the stored `markets.feed_items` link — a Radar item or a News item — empty for an owner's link), `url`, `source` (`page`, `document` or `pasted`), `was_read`, `reason` (why not), `read_at`, `length`, `fingerprint` (SHA-256 of the text given to the writer), `used` |

   The fetched text of a page or a PDF is **not** stored (only its length and fingerprint); pasted text **is**, inside
   its request row, because it cannot be fetched again (SPEC-0019 §8).
2. **Append-only, like the Digest.** All three tables carry the `core.refuse_change()` triggers for update, delete and
   truncate. A new issue for the same kind and period is a new row; nothing replaces or hides another (REQ-1902).
   "Being written" is not a stored state — it is read from the workflow's run list
   ([[ADR-0109-one-newsletter-workflow-schedule-and-generate]]).
3. **Who reads and writes.**
   - `issues`, `issue_sources`: `select` for the owner (`core.app_role() = 'owner'`) and for `ingest_writer`;
     `insert` for `ingest_writer` only.
   - `issue_requests`: `select` for the owner and `ingest_writer`; `insert` for the owner — only rows with
     `origin = 'generated'` and `created_by = auth.uid()` — and for `ingest_writer` — only rows with no focus, no
     links and no creator (`created_by` empty). The job records such a row itself in two cases: a scheduled start,
     and a start by hand from GitHub's "Run workflow" page, which reaches the job with no request id. The second is
     stored truthfully as `origin = 'generated'` with an empty creator — "started by hand from GitHub, with no
     choices" — and is how the first issue is made before the site's button exists. The job can therefore never
     store a focus, a link or a pasted text, and never a row that names a user.
   - This insert by the owner is the **first write by a role of the site in the schema `markets`** (until now only
     the job wrote there; the owner's writes were in `portfolio`). It is limited to this one table, to the owner, to
     their own rows, and the table is append-only.
   - `public`, `anon`, `ai_reader`, a viewer and an account without a role: every right revoked, no policy, no row.
   - No existing grant, policy or table is changed. The job gets nothing in the schema `portfolio`
     ([[ADR-0102-portfolio-records-and-dispatch-token]], [[ADR-0107-percent-only-weekly-portfolio-return]] stay as
     they are).
4. **Retention: for as long as the issue exists, and nothing deletes an issue** (the owner's "kept with their
   issue"). Size is not a concern: an issue with its records is tens of kilobytes; a request with five pasted texts
   at most about 60 kilobytes.
5. **One additive migration**, `supabase/migrations/20261224000100_spec0019_issues.sql`, applied to live only by the
   merge to `main` through `.github/workflows/migrate.yml`, with the owner's yes. It has no down script: undoing it
   is a later migration the owner approves.

## Alternatives considered

- **One table per kind** (`regulatory_issues`, `weekly_letters`). Why not: the owner asked for one storage; the page
  frame, the Generate mechanism and the workflow would each need a second path, and the Weekly letter would need its
  own migration and its own access tests before a line of it could be shown.
- **Reuse `markets.digests` with a kind column.** Why not: the table is append-only, so its `digest_date` and
  one-per-date rules cannot be reshaped without replacing it; and an approved, live feature (SPEC-0008) would be put
  at risk for no gain.
- **A new schema (`letters`).** Why not: a new schema must be added to the data API's exposed schemas — a click in
  Supabase the owner would have to make and that could be forgotten; `markets` is already exposed and its tables are
  each closed by their own rules.
- **Pasted texts in their own table.** Why not: they are read only together with their request, by the same two
  roles; one more table is one more set of rules to get right.

## Consequences

- (+) The Weekly letter's issues need no new issue tables: its kind, facts and reading records have their columns
  from day one. It still brings its own storage work — the table `portfolio.weekly_returns` of
  [[ADR-0107-percent-only-weekly-portfolio-return]] — and a check here may need widening by a later additive
  migration once its plan reads these tables against SPEC-0020.
- (+) Access is proven per table by the same kind of database tests the Digest has; a viewer cannot be given issues
  by a mistake in page code, because the database returns no row.
- (−) A third kind of issue needs a migration that widens the `kind` check.
- (−) Append-only means a poor issue or a mistaken pasted text stays stored (owner-only); the remedy is a new issue,
  as the spec says, or a later migration the owner approves.
- (−) A request whose run never started stays as a row without an issue; it is harmless and is not shown.

## Verification

- `tests/db/test_issue_access.py` (CI, as `tests/db/test_digest_access.py`): owner reads all three tables; viewer,
  no-role account and anonymous read 0 rows of each and cannot insert; `ingest_writer` inserts issues and sources, a
  `scheduled` request and a hand-started `generated` request with no focus, no links and no creator, and is refused
  a request that carries a focus, a link or a creator; the owner inserts only `generated` requests of their own; update, delete and truncate
  are refused for every role; a `weekly` row with facts and a `regulatory` row without both store and read back.
- The existing `tests/db/test_access.py`, `test_digest_access.py` and `test_portfolio_access.py` pass unchanged.
- `migrate.yml`'s dry run on the pull request shows exactly one new migration for this decision.
