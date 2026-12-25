---
id: ADR-0114
type: adr
title: The country analysis is stored in two append-only tables of its own — the text apart from the facts given to the writer; who reads the text is decided by the database from the sources it rests on
status: proposed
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
The facts hold headlines, some from owner-only feeds, so whoever may read the text must not thereby read the facts.

## Decision

1. **Two tables in the schema `markets`**, both append-only (`core.refuse_change()` on update, delete and truncate):
   - `markets.country_analyses`: `id`, `country` (`kz uz kg am az ge us`), `created_at`, `model`, `body` (the
     sentences with their item links), `figures` (series, period and value of each figure the text names), `sources`
     (the list of source ids the access rule reads; never empty).
   - `markets.country_analysis_facts`: `analysis_id`, `facts` (all that the writer was given).
2. **Only good texts are stored.** A refused text is stored nowhere; the run fails and its log names the rule.
3. **`sources` holds** the source of every figure named and of every item linked, **and of every owner-only headline
   given to the writer**, linked or not (the spec says so for Georgia; applied to every country as the safer reading).
4. **Who reads and writes.** The job's role `ingest_writer` inserts and reads both. The owner reads both. A viewer
   never reads the facts table. `public`, `anon`, `ai_reader` and an account without a role: nothing.
5. **The viewer's rule is a row rule of its own, in a second migration:** a viewer reads a row of
   `country_analyses` only when every id in `sources` is a known source marked shareable now. So unsharing a source
   later hides the texts that rest on it. Until the owner says viewers are to read analyses, that migration is not
   merged and the table is the owner's alone ([[PLAN-0014-emerging-markets-analysis]]).
6. **The mark "may be given to the writer" for a feed is a set in code with its test**, as
   [[ADR-0110-one-guard-core-and-the-writers-boundary]] decided for Radar sources; its record is section 5 of
   [[economy-central-asia-caucasus-sources]]. A feed not in the set is "no". The same module holds the sources of
   figures that are withheld from the writer.

## Alternatives considered

- **The issue tables of ADR-0108.** Why not: their access rule is per table and owner-only; a viewer's rule would
  widen access to every issue's table, and a third kind needs a migration anyway.
- **One table with the facts in a column.** Why not: a row rule hides rows, not columns; a viewer allowed the text
  would receive the owner-only headlines.
- **The page decides who sees it.** Why not: [[ADR-0101-data-and-access-model]] puts access in the database.
- **The mark as a column of `core.sources`.** Why not: a change of what a publisher's words may be used for should
  leave a dated, reviewed line; ADR-0110 chose the same.

## Consequences

- (+) A viewer cannot be sent a text or a headline by a mistake in page code.
- (−) Append-only: a poor text stays stored; the newer good one is shown.
- (−) Turning a mark takes a pull request.
- (−) With the safer rule of point 3, a viewer sees fewer texts than the spec's "cites" alone would allow.

## Verification

`tests/db/test_country_analysis.py` (CI): owner reads both tables; a viewer reads no facts row ever, and a text row
only after the second migration and only when all its sources are shareable; no role updates or deletes; only
`ingest_writer` inserts.
