-- The credit line under the ten-year Treasury yield, on the owner's word of 2026-12-30: "Yes, correct the credit line under
-- the ten-year yield: the source is now the Federal Reserve Board's file. Change only that text, no figure."
-- One text of one row. No value, date, source, right or other row changes. It still names FRED for the values stored before
-- the move, because they stay in the chart (docs/domain/fred-replacement.md, section 8).
-- The way back is the old text: 'Source: U.S. Treasury via Federal Reserve H.15; retrieved from FRED, Federal Reserve Bank of St. Louis'.

update core.series set
  credit_line = 'Source: Board of Governors of the Federal Reserve System, release H.15 (yields of the U.S. Treasury); values stored before 31 December 2026 were retrieved from FRED, Federal Reserve Bank of St. Louis'
where id = 'DGS10';
