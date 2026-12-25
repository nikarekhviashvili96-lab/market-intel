-- SPEC-0020 REQ-2011 (PLAN-0011 T1, migration M1) — three more AI companies whose own posts join News → AI. Three new
-- source rows, nothing else: their items go into markets.feed_items as News with region 'ai' through the existing
-- grants and policies (ADR-0101), so a viewer reads none of them while a source is not shareable.
-- No new table, column, role, grant or policy; no existing row is changed or removed.
-- Feeds and terms: docs/domain/ai-news-sources.md (terms read 2026-12-22, feeds checked again 2026-12-25).
--
-- It must be on the live database before the job reads the feeds: a run record points at its source row.
--
-- No down script: undoing this is removing the three rows (and the items stored under them), which is the owner's
-- decision to take with a later migration, as for the source rows of SPEC-0013, SPEC-0016 and SPEC-0021.
insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('googleai', 'Google', 'https://policies.google.com/terms', false,
   'Owner-only; only title, link, source, category and date of each item are stored (SPEC-0020 REQ-2011, owner 2026-12-22)',
   date '2026-12-22'),
  ('mistral', 'Mistral', 'https://mistral.ai/legal/', false,
   'Owner-only; only title, link, source, category and date of each item are stored (SPEC-0020 REQ-2011, owner 2026-12-22); no terms for the website''s content were found on 2026-12-22',
   date '2026-12-22'),
  ('nvidia', 'NVIDIA', 'https://www.nvidia.com/en-us/about-nvidia/terms-of-service/', false,
   'Owner-only; only title, link, source, category and date of each item are stored (SPEC-0020 REQ-2011, owner 2026-12-22); the terms allow personal use only',
   date '2026-12-22');
