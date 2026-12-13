-- D-069 — a sixth Georgia news outlet, Alia (https://alia.ge/feed), beside 1TV, whose feed answers HTTP 403 to GitHub's
-- runners. Checked 2026-12-13: docs/domain/georgia-sources.md. No reuse terms found, so owner-only like the others
-- (D-026); only title, link, outlet, category and date of each item are stored.
insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('alia', 'Alia', 'https://alia.ge/', false,
   'Owner-only by default (D-026); only title, link, outlet, category and date of each item are stored (SPEC-0012)',
   date '2026-12-13');
