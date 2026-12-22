-- Owner, 2026-12-22 — two more Radar institutions: FINMA (Swiss Financial Market Supervisory Authority) and the ESRB
-- (European Systemic Risk Board). Two new source rows, nothing else: their items go into markets.feed_items as Radar
-- items through the existing grants and policies (ADR-0101), like the institutions of SPEC-0013.
-- No new table, column, role, grant or policy; no existing row is changed or removed.
-- Feeds and terms: docs/domain/radar-sources.md (checked 2026-12-22).
--
-- Both owner-only (shareable = false, D-026). FINMA's terms: "Any reproduction requires the prior written consent of
-- the copyright holder" — nothing but the title, link, category and date of each item is stored, for the owner alone.
-- The ESRB's terms allow free use when the ESRB is cited as the source; the flag still starts owner-only until the
-- owner decides otherwise.
--
-- No down script: undoing this is removing the two rows (and the items stored under them), which is the owner's
-- decision to take with a later migration, as for the source rows of SPEC-0013 and SPEC-0016.
insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('finma', 'Swiss Financial Market Supervisory Authority', 'https://www.finma.ch/en/terms-and-conditions/', false,
   'Owner-only (D-026): the terms require written consent for any reproduction; only title, link, category and date of each publication are stored (owner, 2026-12-22)',
   date '2026-12-22'),
  ('esrb', 'European Systemic Risk Board', 'https://www.esrb.europa.eu/services/disclaimer/html/index.en.html', false,
   'Owner-only by default (D-026); the terms allow free use with the ESRB cited as the source; only title, link, category and date of each publication are stored (owner, 2026-12-22)',
   date '2026-12-22');
