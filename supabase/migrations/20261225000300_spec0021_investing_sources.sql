-- SPEC-0021 REQ-2103, REQ-2107 (PLAN-0009 T4) — the five outlets of News → Investing. Five new source rows, nothing
-- else: their headlines go into markets.feed_items as News with region 'investing' through the existing grants and
-- policies (ADR-0101), so a viewer reads none of them while a source is not shareable.
-- No new table, column, role, grant or policy; no existing row is changed or removed.
-- Feeds and terms: docs/domain/investing-news-sources.md (checked 2026-12-22). CNBC's two feeds are one outlet, one row.
--
-- All owner-only (owner, 2026-12-22: "yes to rows 1 to 6"). For Semafor and Alternative Credit Investor no terms page
-- was found: the outlet's home page stands as the address and the record says so.
--
-- It must be on the live database before the job reads the feeds: a run record points at its source row.
--
-- No down script: undoing this is removing the five rows (and the items stored under them), which is the owner's
-- decision to take with a later migration, as for the source rows of SPEC-0013 and SPEC-0016.
insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('cnbc', 'CNBC', 'https://www.cnbc.com/terms/', false,
   'Owner-only; title and link only; never given to an AI model (SPEC-0021 §4.1, owner 2026-12-22)',
   date '2026-12-22'),
  ('semafor', 'Semafor', 'https://www.semafor.com/', false,
   'Owner-only; title and link only; never given to an AI model (SPEC-0021 §4.1, owner 2026-12-22); terms not found on 2026-12-22; owner-only by the owner''s decision of that day',
   date '2026-12-22'),
  ('pewire', 'Private Equity Wire', 'https://privateequitywire.com/terms-conditions', false,
   'Owner-only; title and link only; never given to an AI model (SPEC-0021 §4.1, owner 2026-12-22); the terms allow personal use only',
   date '2026-12-22'),
  ('hedgeweek', 'Hedgeweek', 'https://hedgeweek.com/terms-conditions', false,
   'Owner-only; title and link only; never given to an AI model (SPEC-0021 §4.1, owner 2026-12-22); the terms allow personal use only',
   date '2026-12-22'),
  ('altcredit', 'Alternative Credit Investor', 'https://alternativecreditinvestor.com/', false,
   'Owner-only; title and link only; never given to an AI model (SPEC-0021 §4.1, owner 2026-12-22); terms not found on 2026-12-22; owner-only by the owner''s decision of that day',
   date '2026-12-22');
