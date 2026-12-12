-- SPEC-0012 — the Georgia section: the Pension Fund of Georgia and two more Geostat series as registry rows, and
-- Georgia news as News items with a region. Sources, endpoints, layouts and terms: docs/domain/georgia-sources.md
-- (checked 2026-12-12). No new role, grant or policy: the rows go through the existing ones (ADR-0101).

-- ── Sources ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- The Pension Fund publishes no terms of use (none on pensions.ge or its API hosts; its "About Issue of Public
-- Information" page says public information is open to everyone). The owner's instruction of 2026-12-12 makes a new
-- data source shareable unless its terms say otherwise. The five news outlets publish no reuse terms that could be
-- found, so they are owner-only, like every other news source (D-026); only title, link, outlet, category and date
-- of each item are stored.
insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('pfg', 'Pension Fund of Georgia', 'https://www.pensions.ge/public-information/terms-and-priorities/issuing-public-information',
   true,
   'Owner''s instruction of 2026-12-12 (shareable unless the terms say otherwise); the fund publishes no terms of use and states that public information is open to everyone (docs/domain/georgia-sources.md)',
   date '2026-12-12'),
  ('1tv', 'Georgian Public Broadcaster (1TV)', 'https://1tv.ge/lang/en/', false,
   'Owner-only by default (D-026); only title, link, outlet, category and date of each item are stored (SPEC-0012)',
   date '2026-12-12'),
  ('ocmedia', 'OC Media', 'https://oc-media.org/', false,
   'Owner-only by default (D-026); only title, link, outlet, category and date of each item are stored (SPEC-0012)',
   date '2026-12-12'),
  ('jamnews', 'JAMnews', 'https://jam-news.net/', false,
   'Owner-only by default (D-026); only title, link, outlet, category and date of each item are stored (SPEC-0012)',
   date '2026-12-12'),
  ('netgazeti', 'Netgazeti', 'https://netgazeti.ge/', false,
   'Owner-only by default (D-026); only title, link, outlet, category and date of each item are stored (SPEC-0012)',
   date '2026-12-12'),
  ('forbesge', 'Forbes Georgia', 'https://forbes.ge/', false,
   'Owner-only by default (D-026); only title, link, outlet, category and date of each item are stored (SPEC-0012)',
   date '2026-12-12');

-- ── Series ────────────────────────────────────────────────────────────────────────────────────────────────────────
insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('GEOSTATUNEMP', 'geostat', 'Unemployment Rate of Georgia', 'Georgia Unemployment',
   'Unemployed persons as a share of the labour force, annual (Labour Force Survey).', 'Percent', '%', 'Annual',
   'none', 400, 'Source: National Statistics Office of Georgia (Geostat)',
   'https://www.geostat.ge/en/modules/categories/683/Employment-Unemployment'),
  ('GEOSTATGDPYOY', 'geostat', 'Real GDP Growth of Georgia, Change to the Same Quarter of the Previous Year',
   'Georgia Real GDP, YoY', 'Real gross domestic product at market prices against the same quarter a year earlier, in percent.',
   'Percent change from a year earlier', '%', 'Quarterly', 'index minus 100 (same period of previous year = 100)', 150,
   'Source: National Statistics Office of Georgia (Geostat)',
   'https://www.geostat.ge/en/modules/categories/23/gross-domestic-product-gdp'),
  ('PFGNAV', 'pfg', 'Net Assets of the Pension Fund of Georgia', 'Pension Fund Net Assets',
   'The value of all three investment portfolios together, in lari, as the fund publishes it each business day.',
   'Georgian lari', '', 'Daily', 'none', 7, 'Source: Pension Fund of Georgia',
   'https://www.pensions.ge/investment-activity/investment-portfolio'),
  ('PFGUNITCONS', 'pfg', 'Unit Price of the Conservative Portfolio, Pension Fund of Georgia', 'Conservative portfolio',
   'The price of one unit of the low-risk portfolio (PA-L1) in lari; 10 at its start on 2019-01-07.',
   'Georgian lari per unit', '', 'Daily', 'none', 7, 'Source: Pension Fund of Georgia',
   'https://www.pensions.ge/investment-activity/investment-portfolio'),
  ('PFGUNITBAL', 'pfg', 'Unit Price of the Balanced Portfolio, Pension Fund of Georgia', 'Balanced portfolio',
   'The price of one unit of the medium-risk portfolio (PA-M1) in lari; 10 at its start on 2023-08-07.',
   'Georgian lari per unit', '', 'Daily', 'none', 7, 'Source: Pension Fund of Georgia',
   'https://www.pensions.ge/investment-activity/investment-portfolio'),
  ('PFGUNITDYN', 'pfg', 'Unit Price of the Dynamic Portfolio, Pension Fund of Georgia', 'Dynamic portfolio',
   'The price of one unit of the high-risk portfolio (PA-H1) in lari; 10 at its start on 2023-08-07.',
   'Georgian lari per unit', '', 'Daily', 'none', 7, 'Source: Pension Fund of Georgia',
   'https://www.pensions.ge/investment-activity/investment-portfolio'),
  ('PFGPARTICIPANTS', 'pfg', 'Participants in the Funded Pension Scheme of Georgia', 'Pension participants',
   'People enrolled in the scheme at the month''s end, as the fund''s monthly statistics state it (rounded to thousands).',
   'Persons', '', 'Monthly', 'none', 60, 'Source: Pension Fund of Georgia (monthly statistics)',
   'https://www.pensions.ge/public-information/news'),
  ('PFGBENEFICIARIES', 'pfg', 'People Paid a Funded Pension, Pension Fund of Georgia', 'Pension beneficiaries',
   'People who have received a funded pension, cumulative, at the month''s end, as the fund''s monthly statistics state it.',
   'Persons', '', 'Monthly', 'none', 60, 'Source: Pension Fund of Georgia (monthly statistics)',
   'https://www.pensions.ge/public-information/news'),
  ('PFGPAIDOUT', 'pfg', 'Funded Pensions Paid Out, Cumulative, Pension Fund of Georgia', 'Pensions paid out',
   'Lari paid out as funded pensions since the scheme began, at the month''s end, as the fund''s monthly statistics state it (some months rounded to 0.1 million).',
   'Georgian lari', '', 'Monthly', 'none', 60, 'Source: Pension Fund of Georgia (monthly statistics)',
   'https://www.pensions.ge/public-information/news');

-- ── News regions ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Which News an item belongs to: 'global' (Finnhub, and the Radar's regulators) or 'georgia'. A lower-case word, so a
-- later region (Phase 4: 'ai') needs no change here. Existing rows take 'global' (a column default is not an update,
-- so the append-only trigger does not fire).
alter table markets.feed_items
  add column region text not null default 'global' check (region ~ '^[a-z]{2,20}$');
create index feed_items_kind_region_published on markets.feed_items (kind, region, published_at desc);
