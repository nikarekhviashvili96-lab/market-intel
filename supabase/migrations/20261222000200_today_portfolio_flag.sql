-- "Show on Today" (owner, 2026-12-20; PLAN-0003 T4 — a deviation from SPEC-0016 recorded in the plan): the owner
-- flags at most one of their portfolios, and the Today page shows that one's day change.
-- Every existing portfolio gets false: nothing is flagged by this migration (the owner's answer 1 in the plan).
-- No new reader: the column is covered by the existing owner-only policy and grants of portfolio.portfolios.
-- Undo: supabase/down/20261222000200_today_portfolio_flag.down.sql (merged as a later migration).

alter table portfolio.portfolios add column show_on_today boolean not null default false;

-- at most one flagged portfolio per account
create unique index portfolios_one_on_today on portfolio.portfolios (user_id) where show_on_today;

-- Moves the flag in a single step: the caller's flagged portfolio (if any) loses it and p_portfolio gets it; NULL only
-- clears it. Two statements in one call, because a unique index is checked row by row — one UPDATE flipping both
-- rows could meet two flagged rows for a moment and fail. It runs with the caller's own rights (no SECURITY
-- DEFINER): row-level security lets only the owner change their own portfolios, so for anyone else it changes
-- nothing and reports that the portfolio is not theirs. A refusal undoes the whole call, the cleared flag included.
create function portfolio.set_today_portfolio(p_portfolio uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  update portfolio.portfolios p set show_on_today = false
    where p.user_id = auth.uid() and p.show_on_today and p.id is distinct from p_portfolio;
  if p_portfolio is null then
    return;
  end if;
  update portfolio.portfolios p set show_on_today = true
    where p.id = p_portfolio and p.user_id = auth.uid();
  if not found then
    raise exception 'not one of your portfolios' using errcode = '22023';
  end if;
end
$$;
revoke all on function portfolio.set_today_portfolio(uuid) from public, anon;
grant execute on function portfolio.set_today_portfolio(uuid) to authenticated;
