-- SPEC-0018 step C, REQ-1808, REQ-1814 (PLAN-0013 T2) — country news for Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia
-- and Azerbaijan. Eleven source rows, two columns, one check. The headlines go into markets.feed_items as News with
-- region 'em' through the existing grants and policies (ADR-0101): a viewer reads those of the two shareable outlets
-- only. No new table, role, grant or policy; no existing row is changed or removed.
-- Feeds and terms: docs/domain/economy-central-asia-caucasus-sources.md (§4.1–4.2 of 2026-12-22, §6 of 2026-12-25).
--
-- It must be on the live database before the job reads the feeds: a run record points at its source row.
--
-- No down script: the rows and columns stay for good (append-only); undoing them is the owner's decision to take with a
-- later migration.
insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  -- N1: the terms allow reuse with credit and a link
  ('eurasianet', 'Eurasianet', 'https://eurasianet.org/about/republishing', true,
   'CC BY-ND 4.0: reuse with credit and a link; only title, link, outlet, category and date are stored',
   date '2026-12-22'),
  ('rferl', 'RFE/RL', 'https://about.rferl.org/use-our-content/', true,
   'Reuse of text welcomed with credit and a link; sale and AI training prohibited; only title, link, outlet, category and date are stored',
   date '2026-12-22'),
  -- N2: terms not found, or they ask for attribution only — owner only until recorded
  ('astanatimes', 'The Astana Times', 'https://astanatimes.com/', false,
   'Terms not found on 2026-12-22: owner only; only title, link, outlet, category and date are stored',
   date '2026-12-22'),
  ('kursiv', 'Kursiv Media', 'https://kz.kursiv.media/en/', false,
   'Terms not found on 2026-12-22: owner only; only title, link, outlet, category and date are stored',
   date '2026-12-22'),
  ('cbunews', 'Central Bank of Uzbekistan (news)', 'https://cbu.uz/en/', false,
   'Terms not found on 2026-12-22: owner only; only title, link, outlet, category and date are stored',
   date '2026-12-22'),
  ('azatutyun', 'Azatutyun', 'https://www.azatutyun.am/', false,
   'Terms not verified for this site: owner only; only title, link, outlet, category and date are stored',
   date '2026-12-22'),
  ('newsam', 'News.am', 'https://news.am/eng/', false,
   'Not to be republished "without proper attribution": owner only until recorded; only title, link, outlet, category and date are stored',
   date '2026-12-22'),
  ('apaaz', 'APA', 'https://en.apa.az/', false,
   'Asks for a link: owner only until recorded; only title, link, outlet, category and date are stored',
   date '2026-12-22'),
  ('bne', 'bne IntelliNews', 'https://www.intellinews.com/terms/', false,
   'Nothing found on headline reuse: owner only; only title, link, outlet, category and date are stored',
   date '2026-12-22'),
  -- N3: personal use only — never shared (the check below)
  ('timesca', 'The Times of Central Asia', 'https://timesca.com/contact-us/terms-of-service/', false,
   'Personal, non-commercial use: the owner''s own use only (owner, 2026-12-22); only title, link, outlet, category and date are stored',
   date '2026-12-22'),
  ('kg24', '24.kg', 'https://24.kg/english/', false,
   'Personal use only: the owner''s own use only (owner, 2026-12-22); only title, link, outlet, category and date are stored',
   date '2026-12-22');

-- "Never shared with a viewer" does not rest on one flag: the database refuses to set it. Dropped only by a later
-- migration, with the outlet's written permission.
alter table core.sources
  add constraint sources_personal_use_never_shared check (not (shareable and id in ('timesca', 'kg24')));

-- The result of REQ-1809's rule, written once when a country item is stored (ingest/country_news.py): the countries its
-- title names and whether it passes the topic rule. Null for every existing item and for every item of other news.
alter table markets.feed_items
  add column countries text[] check (countries <@ array['kz', 'uz', 'kg', 'am', 'az']),
  add column topic_pass boolean;
