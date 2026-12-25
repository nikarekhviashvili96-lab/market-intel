---
id: ADR-0114
type: adr
title: The country analysis is stored in two append-only tables of its own — the text apart from the facts given to the writer; who reads the text is decided by the database from the sources of everything the writer was given
status: accepted
date: 2026-12-25
deciders: owner (`/approve`); proposed by Claude
related:
  - "[[SPEC-0018-economy-emerging-markets]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]]"
  - "[[ADR-0110-one-guard-core-and-the-writers-boundary]]"
---

# ADR-0114: Where a country analysis is stored, and who reads it

## Context

[[SPEC-0018-economy-emerging-markets]] REQ-1813: every good text is kept, with the country, the time, the model, the
facts given and the sources it cites; the owner reads it always, a viewer only when every source in that list may be
shared, decided on the server. The issue tables of [[ADR-0108-issue-storage-one-set-of-tables-for-every-kind]] are
owner-only by design and their `kind` is `regulatory` or `weekly`; the Digest's table is one per date and owner-only.
The facts hold owner-only figures and may hold owner-only headlines, so whoever may read the text must not thereby
read the facts — and a text can speak of a figure without naming it ("the currency weakened").

## Decision

1. **Two tables in the schema `markets`, exactly** (the pattern of `20261224000100_spec0019_issues.sql`):

   | Table | Columns and constraints |
   |---|---|
   | `markets.country_analyses` | `id bigint generated always as identity primary key`; `country text not null check (country in ('kz','uz','kg','am','az','ge','us'))`; `created_at timestamptz not null default now()`; `model text not null check (length(model) between 1 and 100)`; `body jsonb not null` (the sentences with their item and figure ids, and the linked items); `figures jsonb not null default '[]'` (series, period and value of each figure the text names); `sources text[] not null check (cardinality(sources) >= 1 and array_position(sources, null) is null)`. Index on `(country, created_at desc)` |
   | `markets.country_analysis_facts` | `analysis_id bigint primary key references markets.country_analyses (id)`; `facts jsonb not null` (all that the writer was given) |

2. **Access, exactly.** Row-level security enabled on both. On each table, triggers calling `core.refuse_change()`
   before update or delete (per row) and before truncate (per statement). `revoke all` on both from `public`, `anon`,
   `authenticated`, `ai_reader`; `grant select` on both to `authenticated` and `ingest_writer`; `grant insert` on both
   to `ingest_writer` only. Six policies: for each table, `select` to `authenticated` using
   `core.app_role() = 'owner'`; `select` to `ingest_writer` using `true`; `insert` to `ingest_writer` with check
   `true`. No existing table, grant or policy changes.
3. **Only good texts are stored.** A refused text is stored nowhere; the run fails and its log names the rule.
4. **`sources` holds the source of every figure and every news item GIVEN to the writer**, whether or not the text
   names or links it. This is stricter than the spec's "the sources it cites".
5. **The viewer's rule is a policy of its own, in a second migration**, on `country_analyses` only:
   `for select to authenticated using (core.app_role() = 'viewer' and not exists (select 1 from unnest(sources) s(id)
   left join core.sources c on c.id = s.id where c.shareable is not true))`. An unknown source hides the row;
   unsharing a source later hides the texts that rest on it. A viewer never has a policy on the facts table. Until the
   owner says viewers are to read analyses, this migration is not merged
   ([[PLAN-0014-emerging-markets-analysis]]).
6. **The marks are in code with their tests**, as [[ADR-0110-one-guard-core-and-the-writers-boundary]] decided for
   Radar sources: the feeds that may be given to the writer are a set in the job's code (record: section 5 of
   [[economy-central-asia-caucasus-sources]]; a feed not in the set is "no"); the figure sources withheld from the
   writer are a short list in one JSON file that the job and the site both read.

## Alternatives considered

- **The issue tables of ADR-0108.** Why not: their access rule is per table and owner-only; a viewer's rule would
  widen access to every issue's table, and a third kind needs a migration anyway.
- **One table with the facts in a column.** Why not: a row rule hides rows, not columns; a viewer allowed the text
  would receive the facts.
- **`sources` = only what the text names or links.** Why not: a text written from an owner-only figure without naming
  it would be shown to a viewer.
- **The page decides who sees it.** Why not: [[ADR-0101-data-and-access-model]] puts access in the database.
- **The mark as a column of `core.sources`.** Why not: a change of what a publisher's words may be used for should
  leave a dated, reviewed line.

## Consequences

- (+) A viewer cannot be sent a text or a fact by a mistake in page code.
- (−) A viewer sees very few texts: any owner-only figure or headline given makes the text the owner's alone (for
  Kazakhstan from step B2, its policy rate is such a figure).
- (−) Append-only: a poor text stays stored; the newer good one is shown.
- (−) Turning a mark takes a pull request.

## Verification

`tests/db/test_country_analysis.py` (CI): owner reads both tables; a viewer reads no facts row ever, and a text row
only after the second migration and only when all its sources are shareable — including the case of a text that does
not name the owner-only figure it was given; no role updates, deletes or truncates; only `ingest_writer` inserts.

## Change history

- 2026-12-25 — one review round (needs-changes: 4 high, 5 medium, 2 low), all fixed.
- 2026-12-25 — second round (allowed: high findings, access, a migration, a guard): verdict ok, three medium and two
  low, fixed.
