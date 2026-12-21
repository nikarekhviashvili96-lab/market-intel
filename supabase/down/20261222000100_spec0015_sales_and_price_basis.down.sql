-- Undo of supabase/migrations/20261222000100_spec0015_sales_and_price_basis.sql (SPEC-0015 REQ-1502, ADR-0105
-- decision 5). The `migrate` workflow never reads this folder: on the live database this text is merged as a new,
-- later migration, with the owner present (PLAN-0003 §5).
-- It drops only what that migration added. No lot row and no adjusted close is touched. Recorded sales are lost with
-- their table, and so are the stored raw closes, split ratios and dividends (the backfill can load those again).

drop trigger if exists lots_holding_check on portfolio.lots;
drop table if exists portfolio.sales;  -- with its policy, index and trigger
drop function if exists portfolio.check_holding();
drop function if exists portfolio.held_on(uuid, text, date);

drop view if exists markets.price_basis_latest;
drop table if exists markets.price_basis;  -- with its policies, index and append-only triggers

alter table core.job_runs drop column if exists kind;
