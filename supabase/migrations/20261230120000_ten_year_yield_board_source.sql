-- D-703, the owner's word of 2026-12-30, for this one series only: "Move this one series, the 10-year yield, to the
-- Board's own file now." The daily job reads DGS10 from the Federal Reserve Board's release H.15 (ingest/board.py) and no
-- longer asks FRED for it; every other FRED series stays as it is. Terms and proof: docs/domain/fred-replacement.md §7, §8.
-- One source row, an insert only: no table, column, role, grant or policy changes and no existing row changes. The series
-- keeps its id, its registry row and every stored value; a new value names this source.
-- Shareable, because who may read a value follows its source: the owner decided on 2026-11-15 that viewers may read this
-- series, on the Board's terms, and nothing about that changes. The Board's other data ('frbdata') stays owner only.

insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values
  ('frbh15', 'Board of Governors of the Federal Reserve System, release H.15 (10-year Treasury yield)',
   'https://www.federalreserve.gov/disclaimer.htm', true,
   'Owner''s explicit decision of 2026-11-15 for the series DGS10 (docs/domain/fred.md), carried over when its reading moved from FRED to the Board on the owner''s word of 2026-12-30; for that series only. The Board: public domain, "Please cite to the Board as the source of the information" (docs/domain/fred-replacement.md, section 7.1)', date '2026-11-15');
