-- SPEC-0020 REQ-2004 / ADR-0107 decisions 2 and 3 — the saved weekly returns (PLAN-0011 T7, migration M2).
-- Adds one empty table: per week the flagged portfolio's return and its benchmark's, in percent, and when they were
-- computed. No portfolio, ticker, weight, quantity, price or amount. The site writes it in the owner's own session; the
-- job, the AI's role, viewers and visitors have no grant. The first row of a week stays: nobody updates or deletes one.
-- Nothing that exists is changed. The live site does not use the table yet (PLAN-0011 T8).
-- The account's id is not a foreign key: no row can be deleted, so a key would stop an account from ever being removed.
-- The rows of a removed account stay (an id, two percentages, a time); erasing them too needs a migration.

create table portfolio.weekly_returns (
  user_id uuid not null default auth.uid(),
  -- the week's Friday
  week date not null check (extract(isodow from week) = 5),
  -- percent; "< Infinity" also refuses NaN, which PostgreSQL sorts above it
  portfolio_pct numeric not null check (portfolio_pct >= -100 and portfolio_pct < 'Infinity'),
  benchmark_pct numeric not null check (benchmark_pct >= -100 and benchmark_pct < 'Infinity'),
  computed_at timestamptz not null default now(),
  primary key (user_id, week)
);

alter table portfolio.weekly_returns enable row level security;

create trigger weekly_returns_append_only before update or delete on portfolio.weekly_returns
  for each row execute function core.refuse_change();
create trigger weekly_returns_no_truncate before truncate on portfolio.weekly_returns
  for each statement execute function core.refuse_change();

-- the account and the time are the database's to fill in, so they are not among the columns the site may write
revoke all on portfolio.weekly_returns from public, anon, authenticated;
grant select, insert (week, portfolio_pct, benchmark_pct) on portfolio.weekly_returns to authenticated;

create policy weekly_returns_read_owner on portfolio.weekly_returns for select to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid());
-- a week is saved from the day after its Friday: on the Friday itself its closes may not be stored yet
create policy weekly_returns_insert_owner on portfolio.weekly_returns for insert to authenticated
  with check (core.app_role() = 'owner' and user_id = auth.uid() and week < current_date);
