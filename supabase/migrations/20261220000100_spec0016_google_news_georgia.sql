-- SPEC-0016 REQ-1651 — Georgia news from Google News' RSS search: one new source row, nothing else. Its items go into
-- markets.feed_items as News of region 'georgia' through the existing grants and policies (ADR-0101); each item's
-- publisher (the feed's <source>: "Civil Georgia", "Reuters" …) goes into the existing `publisher` column.
-- No new table, column, role, grant or policy; no existing row is changed.
--
-- Owner-only (shareable = false): Google News' terms for this feed are not yet recorded in
-- docs/domain/georgia-sources.md ("Google News", 2026-12-14). Viewers do not read its items until the owner decides.
insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('googlenews', 'Google News', 'https://news.google.com/', false,
   'Owner-only: terms not yet recorded (docs/domain/georgia-sources.md, 2026-12-14); only title, link, publisher, category and date of each item are stored (SPEC-0016 REQ-1651)',
   date '2026-12-14');
