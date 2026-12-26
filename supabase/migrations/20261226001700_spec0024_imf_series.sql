-- SPEC-0024 section 4.1 (REQ-2402), PLAN-0015 T5 - inflation in the United Kingdom and Japan from the IMF: two series rows
-- on the existing source 'imf' (migration 20261225000400). Inserts into core.series only; no existing row changes.
-- The rows are shareable because the source is; the pages that show them are the owner's only (REQ-2405).
-- Address and terms: docs/domain/fred.md "The two figures from outside FRED" (checked 2026-12-25).

insert into core.series (
  id, source_id, title, short_title, definition, units, unit_symbol, frequency, transformation,
  stale_after_business_days, credit_line, source_url
) values
  ('IMFCPIYOYGBR', 'imf', 'Consumer Price Index of the United Kingdom, Change to the Same Month of the Previous Year', 'UK CPI, YoY',
   'Headline inflation: the all-items consumer price index against the same month a year earlier, in percent.',
   'Percent change from a year earlier', '%', 'Monthly', 'none', 90,
   'Source: International Monetary Fund, Consumer Price Index', 'https://data.imf.org/en/datasets/IMF.STA:CPI'),
  ('IMFCPIYOYJPN', 'imf', 'Consumer Price Index of Japan, Change to the Same Month of the Previous Year', 'Japan CPI, YoY',
   'Headline inflation: the all-items consumer price index against the same month a year earlier, in percent.',
   'Percent change from a year earlier', '%', 'Monthly', 'none', 90,
   'Source: International Monetary Fund, Consumer Price Index', 'https://data.imf.org/en/datasets/IMF.STA:CPI');
