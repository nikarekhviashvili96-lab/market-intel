-- Owner, 2026-11-29 (D-032): keep SPY only; FMP's terms restrict storing and accumulating its data, so keep only the
-- last 13 months of SPY. The ingest job looks back 13 months for source fmp (ingest/job.py HISTORY_MONTHS_BY_SOURCE).

-- The five symbols the owner's FMP plan does not cover: no observations were ever stored for them.
delete from core.series where source_id = 'fmp' and id in ('QQQ', 'IWM', 'GLD', 'TLT', 'BNO');

-- A one-off deletion the owner ordered: markets.observations is append-only (ADR-0101), so the guard trigger is
-- switched off for this statement alone, inside this migration's transaction, and switched back on at once.
alter table markets.observations disable trigger observations_append_only;
delete from markets.observations
  where source_id = 'fmp' and observation_date < (current_date - interval '13 months')::date;
alter table markets.observations enable trigger observations_append_only;
