-- SPEC-0015 / ADR-0105 — recorded sales and the raw close beside the adjusted close (PLAN-0003 T2, T3).
-- Adds: portfolio.sales (the owner's own, like portfolio.lots), markets.price_basis (raw close, split ratio and
-- dividend per date; append-only like markets.observations) with its view, and a nullable `kind` on core.job_runs.
-- It moves and changes no existing row: portfolio.lots and markets.observations are not altered (REQ-1502).
-- Undo: supabase/down/20261222000100_spec0015_sales_and_price_basis.down.sql (merged as a later migration).

-- ---------------------------------------------------------------- sales (ADR-0105 decision 1)

create table portfolio.sales (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references portfolio.portfolios (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol text not null references core.series (id),
  quantity numeric not null check (quantity > 0),
  sale_price numeric not null check (sale_price > 0),
  sale_date date not null check (sale_date >= date '1970-01-01'),
  created_at timestamptz not null default now()
);
create index sales_portfolio_symbol on portfolio.sales (portfolio_id, symbol);

alter table portfolio.sales enable row level security;

-- ADR-0102 decision 1, unchanged: only the signed-in owner, and only their own rows. No other role gets a grant.
revoke all on portfolio.sales from public, anon, authenticated;
grant select, insert, update, delete on portfolio.sales to authenticated;

-- a sale belongs to one of the owner's own portfolios, is never dated in the future and is never of an index
create policy sales_owner on portfolio.sales for all to authenticated
  using (core.app_role() = 'owner' and user_id = auth.uid())
  with check (
    core.app_role() = 'owner'
    and user_id = auth.uid()
    and sale_date <= current_date
    and not core.is_index(sales.symbol)
    and exists (select 1 from portfolio.portfolios p where p.id = sales.portfolio_id and p.user_id = auth.uid())
  );

-- ---------------------------------------------------------------- raw close, split ratio, dividend (decision 3)

-- One row per series, date and vintage, as markets.observations: a correction by the source is a new row.
-- raw_close is the price quoted on that day, in the units of the adjusted close; split_ratio is 1 on a day without a
-- split (2 for a 2:1 split on its ex-date); dividend is 0 on a day without one.
create table markets.price_basis (
  series_id text not null references core.series (id),
  observation_date date not null,
  raw_close numeric not null check (raw_close > 0),
  split_ratio numeric not null default 1 check (split_ratio > 0),
  dividend numeric not null default 0 check (dividend >= 0),
  as_of timestamptz not null,
  source_id text not null references core.sources (id),
  -- the run record is written at the end of the same transaction (ADR-0101), so the check waits for the commit
  run_id uuid not null references core.job_runs (run_id) deferrable initially deferred,
  primary key (series_id, observation_date, as_of)
);
-- the split rows are the few the holding check and the site read
create index price_basis_splits on markets.price_basis (series_id, observation_date) where split_ratio <> 1;

alter table markets.price_basis enable row level security;

create trigger price_basis_append_only before update or delete on markets.price_basis
  for each row execute function core.refuse_change();
create trigger price_basis_no_truncate before truncate on markets.price_basis
  for each statement execute function core.refuse_change();

create view markets.price_basis_latest with (security_invoker = true) as
select distinct on (b.series_id, b.observation_date)
  b.series_id, b.observation_date, b.raw_close, b.split_ratio, b.dividend, b.as_of, b.source_id
from markets.price_basis b
order by b.series_id, b.observation_date, b.as_of desc;

revoke all on markets.price_basis, markets.price_basis_latest from public, anon, authenticated;
grant select on markets.price_basis, markets.price_basis_latest to authenticated, ai_reader, ingest_writer;
grant insert on markets.price_basis to ingest_writer;

-- The same readers as the adjusted close of the same series (the text of observations_read_app), so the two can
-- never be shared differently: the owner reads all; a viewer only a shareable source's rows of a ticker that is not
-- owner-only; an account without a role and anon read nothing.
create policy price_basis_read_app on markets.price_basis for select to authenticated
  using (
    core.app_role() = 'owner'
    or (
      core.app_role() = 'viewer'
      and exists (select 1 from core.sources s where s.id = price_basis.source_id and s.shareable)
      and not core.is_owner_only(price_basis.series_id)
    )
  );
create policy price_basis_read_ai on markets.price_basis for select to ai_reader using (true);
create policy price_basis_read_ingest on markets.price_basis for select to ingest_writer using (true);
create policy price_basis_insert_ingest on markets.price_basis for insert to ingest_writer with check (true);

-- ---------------------------------------------------------------- the holding check (decision 2)

-- What a portfolio holds of a symbol at the end of a calendar date, in that date's shares: the buys dated on or
-- before it minus ALL sales dated on or before it, each entry multiplied by the split ratios with an ex-date after
-- the entry's own date and on or before p_date (an entry dated on the ex-date is already in post-split shares:
-- REQ-1501, the rule S(d) of REQ-1515). The ratios are the newest stored vintage of each date.
-- NULL means "cannot be counted": an entry is older than the symbol's earliest price-basis row (or the symbol has
-- none), so a split after it may be unknown — a missing factor is never read as 1 (REQ-1516).
-- Not a way to ask about holdings: it runs with the caller's rights and every role's right to call it is revoked
-- below; only the trigger function, which runs as its owner, calls it.
create function portfolio.held_on(p_portfolio uuid, p_symbol text, p_date date) returns numeric
language plpgsql set search_path = ''
as $$
declare
  first_basis date;
  held numeric := 0;
  factor numeric;
  entry record;
  split record;
begin
  select min(b.observation_date) into first_basis from markets.price_basis b where b.series_id = p_symbol;
  for entry in
    select l.buy_date as entered, l.quantity as quantity
      from portfolio.lots l
      where l.portfolio_id = p_portfolio and l.symbol = p_symbol and l.buy_date <= p_date
    union all
    select x.sale_date, -x.quantity
      from portfolio.sales x
      where x.portfolio_id = p_portfolio and x.symbol = p_symbol and x.sale_date <= p_date
  loop
    if first_basis is null or first_basis > entry.entered then
      return null;
    end if;
    factor := 1;
    for split in
      select (
          select v.split_ratio from markets.price_basis v
          where v.series_id = p_symbol and v.observation_date = d.observation_date
          order by v.as_of desc limit 1
        ) as ratio
      from (
        select distinct b.observation_date from markets.price_basis b
        where b.series_id = p_symbol and b.split_ratio <> 1
          and b.observation_date > entry.entered and b.observation_date <= p_date
      ) d
    loop
      factor := factor * split.ratio;  -- exact: numeric multiplication, never exp(sum(ln()))
    end loop;
    held := held + entry.quantity * factor;
  end loop;
  return held;
end
$$;
revoke all on function portfolio.held_on(uuid, text, date) from public, anon, authenticated, ai_reader, ingest_writer;

-- The check itself. It fires for each changed row at the END OF THE TRANSACTION (the form PLAN-0003 T1 proved to
-- deliver its text through the data API), after row-level security has accepted the row — so the sentence can only
-- describe the caller's own holding — and after a cascade has removed lots and sales together.
-- For the changed row's portfolio and symbol (the old AND the new one when a row moved) and for every date that has a
-- sale there, the holding must be zero or more. It reads the rows as they are when it fires, not as they were when
-- the row changed. Before it reads it takes a transaction-level lock per portfolio and symbol, two keys in a fixed
-- order, so two saves sent at the same moment are checked one after the other (the data API's transactions are
-- READ COMMITTED: the second one sees the first one's committed sale).
-- SECURITY DEFINER (ADR-0105): a cascade started by an account deletion runs as a role with no grant on `markets`.
-- It returns no rows and takes no argument; it only raises, with PLAN-0003 T1's code PF001, which the site shows.
create function portfolio.check_holding() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  old_portfolio uuid;
  old_symbol text;
  new_portfolio uuid;
  new_symbol text;
  own_date date;       -- the changed row's own date and quantity, when it is a sale that is being stored
  own_quantity numeric;
  keys_portfolio uuid[] := '{}';
  keys_symbol text[] := '{}';
  i integer;
  sale record;
  held numeric;
  usable numeric;
begin
  if tg_op <> 'INSERT' then
    old_portfolio := old.portfolio_id;
    old_symbol := old.symbol;
  end if;
  if tg_op <> 'DELETE' then
    new_portfolio := new.portfolio_id;
    new_symbol := new.symbol;
    if tg_table_name = 'sales' then
      own_date := new.sale_date;
      own_quantity := new.quantity;
    end if;
  end if;

  -- the keys to check: one, or two in a fixed order when the row moved to another portfolio or symbol
  if old_portfolio is null then
    keys_portfolio := array[new_portfolio];
    keys_symbol := array[new_symbol];
  elsif new_portfolio is null or (old_portfolio = new_portfolio and old_symbol = new_symbol) then
    keys_portfolio := array[old_portfolio];
    keys_symbol := array[old_symbol];
  elsif (old_portfolio::text, old_symbol) < (new_portfolio::text, new_symbol) then
    keys_portfolio := array[old_portfolio, new_portfolio];
    keys_symbol := array[old_symbol, new_symbol];
  else
    keys_portfolio := array[new_portfolio, old_portfolio];
    keys_symbol := array[new_symbol, old_symbol];
  end if;

  for i in 1 .. cardinality(keys_portfolio) loop
    perform pg_advisory_xact_lock(
      hashtextextended('portfolio.holding ' || keys_portfolio[i]::text || ' ' || keys_symbol[i], 0));
  end loop;

  for i in 1 .. cardinality(keys_portfolio) loop
    for sale in
      select x.sale_date, sum(x.quantity) as sold
      from portfolio.sales x
      where x.portfolio_id = keys_portfolio[i] and x.symbol = keys_symbol[i]
      group by x.sale_date
      order by x.sale_date
    loop
      held := portfolio.held_on(keys_portfolio[i], keys_symbol[i], sale.sale_date);
      if held is null then
        raise exception 'split data for this ticker is not loaded yet' using errcode = 'PF001';
      end if;
      if held < 0 then
        -- N: what could have been sold on that date. For the sale being stored on this very date, the holding
        -- before that sale itself is counted; otherwise (a buy changed, or an earlier sale) the holding on that
        -- date before that date's sales.
        if own_date = sale.sale_date and new_portfolio = keys_portfolio[i] and new_symbol = keys_symbol[i] then
          usable := held + own_quantity;
        else
          usable := held + sale.sold;
        end if;
        raise exception 'You hold % on that date', trim_scale(greatest(usable, 0))::text using errcode = 'PF001';
      end if;
    end loop;
  end loop;
  return null;
end
$$;
revoke all on function portfolio.check_holding() from public, anon, authenticated, ai_reader, ingest_writer;

create constraint trigger sales_holding_check after insert or update or delete on portfolio.sales
  deferrable initially deferred for each row execute function portfolio.check_holding();
-- a new buy can only add to a holding, so an insert of a lot needs no check
create constraint trigger lots_holding_check after update or delete on portfolio.lots
  deferrable initially deferred for each row execute function portfolio.check_holding();

-- ---------------------------------------------------------------- the weekly full check's mark (decision 4)

-- Nullable, no default: existing run records are untouched and stay null. The job writes it for a run that is not an
-- ordinary one (the weekly full check). Adding a column changes no row, so the append-only triggers do not fire.
alter table core.job_runs add column kind text;
