-- Undo of supabase/migrations/20261222000200_today_portfolio_flag.sql (PLAN-0003 T4). The `migrate` workflow never
-- reads this folder: on the live database this text is merged as a new, later migration, with the owner present.
-- It removes the flag and nothing else: every portfolio row stays, with its lots.

drop function if exists portfolio.set_today_portfolio(uuid);
drop index if exists portfolio.portfolios_one_on_today;
alter table portfolio.portfolios drop column if exists show_on_today;
