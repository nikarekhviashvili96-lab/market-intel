-- SPEC-0023 REQ-2303 and §4.6, PLAN-0008 T5 (approved by the owner, 2026-12-25): the official rate of the National Bank
-- of Georgia for the pound, for the third lari card of the home page. The project's own function (migration
-- 20261213000100) adds one row to core.series, `NBGGELGBP`, if it is not there yet; a second run changes nothing.
-- The rates themselves come with the next daily run of the ingest job: ingest/georgia.py loads every NBGGEL… row of
-- the registry from the service it already uses for the dollar and the euro. No new source, no new right.
-- Undo: nothing needs undoing — without the card the row is one more stored rate.

select core.register_fx('GBP');
