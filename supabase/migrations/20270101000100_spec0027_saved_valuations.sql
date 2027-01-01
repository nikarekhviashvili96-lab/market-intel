-- SPEC-0027 REQ-2703, REQ-2729 (approved); the owner's orders of 2026-12-31 (D-772 point 2) and of the night of 2027-01-01 (D-779): "Save my
-- case" and "My valuations" — the owner's own inputs of a valuation, under a name of his, with the day, the price and the figures they stood on.
--
-- NOT A RESULT: no value per share, no scenario, no suggestion, no weight and no cost of capital has a column here, `figures` takes the
-- fifteen named amounts of the filings only, and the premium, the beta and the spread are rows of the held sources as they
-- stand there (section 4m, c), never what a rule made of them (REQ-2703, ADR-0120 point 4). Whether the three values of the day may be kept
-- is a question the owner has not answered; a yes would be a later migration that only adds columns.
--
-- Only adds: one table, one index and one function with its trigger, in the schema `companies`. No existing table, role, right, policy or
-- function is touched. The owner alone reads and adds, and only rows of his own account; a viewer and an account without a role read 0 rows;
-- `anon`, `ai_reader`, `ingest_writer` (the job) and `service_role` have no right at all; nobody, the owner of the table included, changes or
-- deletes a row. "Put away" and "brought back" are rows of their own with the name alone: the newest row of a name says whether it is listed.
--
-- Undo: a later migration that drops the table and then the function companies.saved_valuation_fits(). Nothing else refers to them; the page
-- then says that saving comes with a change of the database. His saved cases would be lost.

create table companies.saved_valuations (
  id uuid not null default gen_random_uuid() constraint saved_valuations_pkey primary key,  -- random: it stands in the page's address and says nothing
  company_id uuid not null constraint saved_valuations_company_id_fkey references companies.companies (id),
  created_at timestamptz not null default clock_timestamp(),  -- set again by the trigger below, once the row's turn has come
  created_by uuid not null,
  name text not null constraint saved_valuations_name_check check (name = btrim(name) and name <> '' and length(name) <= 60 and name !~ '[[:cntrl:]]'),
  state text not null constraint saved_valuations_state_check check (state in ('saved', 'put away', 'brought back')),
  -- his inputs exactly as the page's address carries them ("growth_base=12&wacc_direct=8.5"); empty: every suggestion as it was
  inputs text constraint saved_valuations_inputs_check check (length(inputs) <= 2000 and inputs ~ '^([a-z][a-z0-9_]*=[a-z0-9.-]+(&[a-z][a-z0-9_]*=[a-z0-9.-]+)*)?$'),
  methods text[] constraint saved_valuations_methods_check check (cardinality(methods) between 1 and 4 and methods <@ array['dcf', 'economic_profit', 'implied', 'peers']),
  depth text constraint saved_valuations_depth_check check (depth in ('calculation', 'deep')),
  rules_version integer constraint saved_valuations_rules_version_check check (rules_version >= 1),  -- of ingest/valuation_inputs/settings.json
  site_version text constraint saved_valuations_site_version_check check (site_version ~ '^[0-9a-f]{7,40}$'),  -- the site's code, the engine with it; empty: not known
  price numeric constraint saved_valuations_price_check check (price > 0 and price < 'infinity'),  -- the stored close, in dollars
  price_day date,
  risk_free numeric constraint saved_valuations_risk_free_check check (risk_free > -100 and risk_free < 100),  -- the stored ten-year yield, percent
  risk_free_day date,
  report text constraint saved_valuations_report_check check (btrim(report) <> '' and length(report) <= 200),  -- the annual report the figures are from
  report_end date,
  -- the held source values a suggestion simply is, as ingest/valuation_inputs/settings.json has them, each with its day or its table's date:
  -- the equity risk premium in percent; the beta without debt of the company's industry group; the spread table's row, in percent
  equity_premium numeric constraint saved_valuations_equity_premium_check check (equity_premium > -100 and equity_premium < 100),
  equity_premium_day date,
  beta_unlevered numeric constraint saved_valuations_beta_unlevered_check check (beta_unlevered >= 0 and beta_unlevered < 100),
  beta_group text constraint saved_valuations_beta_group_check check (btrim(beta_group) <> '' and length(beta_group) <= 100),
  beta_of text constraint saved_valuations_beta_of_check check (btrim(beta_of) <> '' and length(beta_of) <= 100),
  debt_spread numeric constraint saved_valuations_debt_spread_check check (debt_spread >= 0 and debt_spread < 100),
  debt_rating text constraint saved_valuations_debt_rating_check check (btrim(debt_rating) <> '' and length(debt_rating) <= 100),
  debt_spread_of text constraint saved_valuations_debt_spread_of_check check (btrim(debt_spread_of) <> '' and length(debt_spread_of) <= 100),
  -- SHA-256 of every stored amount of the company's filings by its value, with its name and its period; no note, no check, no playbook and no empty
  -- field is in it, and it is not the fingerprint of companies.valuation_inputs, which is of the whole document. Another print on another day says
  -- that a stored amount, perhaps one without a name below, is different; it does not say which
  figures_print text constraint saved_valuations_figures_print_check check (figures_print ~ '^[0-9a-f]{64}$'),
  -- the stored amounts a suggestion is, or is made of by the bridge, the share count and the cost of debt, in millions, each a number written as
  -- text (tests/test_valuation_saved_row.py holds the list to what the rules read). `strict`: a list is refused as a list and not looked into; `true`: what is no object is left to the first line
  figures jsonb constraint saved_valuations_figures_check check (
    jsonb_typeof(figures) = 'object' and length(figures::text) <= 2000
    and figures - array['cash', 'long_term_investments', 'equity_method_investments', 'unlisted_equity_investments', 'equity_method_income_inside', 'debt', 'borrowings_opening',
      'interest_expense', 'pension_deficit', 'pension_deficit_current', 'preferred_shares', 'minority_interests', 'cover_shares', 'diluted_average', 'basic_average'] = '{}'::jsonb
    and not jsonb_path_exists(figures, 'strict $.* ? (@.type() != "string" || !(@ like_regex "^-?[0-9]+([.][0-9]+)?(E[+-]?[0-9]+)?$"))', '{}', true)),
  constraint saved_valuations_price_and_day_check check ((price is null) = (price_day is null)),
  constraint saved_valuations_rate_and_day_check check ((risk_free is null) = (risk_free_day is null)),
  constraint saved_valuations_premium_and_day_check check ((equity_premium is null) = (equity_premium_day is null)),
  constraint saved_valuations_beta_and_source_check check (num_nulls(beta_unlevered, beta_group, beta_of) in (0, 3)),
  constraint saved_valuations_spread_and_source_check check (num_nulls(debt_spread, debt_rating, debt_spread_of) in (0, 3)),
  -- a saved case is whole; a row that puts a name away or brings it back holds the name and nothing else
  constraint saved_valuations_whole_check check (case when state = 'saved' then num_nulls(inputs, methods, depth, rules_version, figures) = 0
    else num_nonnulls(inputs, methods, depth, rules_version, site_version, price, price_day, risk_free, risk_free_day, report, report_end, figures,
      equity_premium, equity_premium_day, beta_unlevered, beta_group, beta_of, debt_spread, debt_rating, debt_spread_of, figures_print) = 0 end)
);
create index saved_valuations_newest on companies.saved_valuations (company_id, created_at desc);

-- How many: 20 names in the list of a company, 50 saved versions of a name. One save at a time for one company of one account, so that two at
-- once cannot both be the twentieth. Putting away and bringing back always work, but only for a name that has a saved case; bringing back may
-- so make 21 or more, and a name that is in the list is saved again however many there are. It runs with the rights of the one who saves, and so
-- counts his own rows alone.
create function companies.saved_valuation_fits() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('companies.saved_valuations ' || new.created_by::text || ' ' || new.company_id::text, 0));
  new.created_at := pg_catalog.clock_timestamp();
  if new.state <> 'saved' then
    if not exists (select 1 from companies.saved_valuations v
                   where v.company_id = new.company_id and v.created_by = new.created_by and v.name = new.name and v.state = 'saved') then
      raise exception 'no case is saved under this name' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if (select count(*) from companies.saved_valuations v
      where v.company_id = new.company_id and v.created_by = new.created_by and v.name = new.name and v.state = 'saved') >= 50 then
    raise exception 'this name has 50 versions' using errcode = 'check_violation';
  end if;
  -- the newest row of this name: with it in the list the list grows by nothing
  if (select v.state from companies.saved_valuations v
      where v.company_id = new.company_id and v.created_by = new.created_by and v.name = new.name
      order by v.created_at desc, v.id desc limit 1) in ('saved', 'brought back') then
    return new;
  end if;
  if (select count(*) from (
        select distinct on (v.name) v.name, v.state from companies.saved_valuations v
        where v.company_id = new.company_id and v.created_by = new.created_by and v.name <> new.name
        order by v.name, v.created_at desc, v.id desc) newest
      where newest.state <> 'put away') >= 20 then
    raise exception 'the list holds 20 names' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
revoke all on function companies.saved_valuation_fits() from public, anon, authenticated, service_role, ai_reader, ingest_writer;
create trigger saved_valuation_fits before insert on companies.saved_valuations for each row execute function companies.saved_valuation_fits();

-- ---------------------------------------------------------------- append-only, row-level security and the owner's reading

alter table companies.saved_valuations enable row level security;
create trigger append_only before update or delete on companies.saved_valuations for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.saved_valuations for each statement execute function core.refuse_change();
create policy read_owner on companies.saved_valuations for select to authenticated
  using ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));
create policy insert_owner on companies.saved_valuations for insert to authenticated
  with check ((select core.app_role()) = 'owner' and created_by = (select auth.uid()));

-- ---------------------------------------------------------------- rights: first everything off, then the named ones only

revoke all on companies.saved_valuations from public, anon, authenticated, service_role, ai_reader, ingest_writer;
grant select on companies.saved_valuations to authenticated;  -- the row rule lets only the owner through, to his own rows
-- none on `id` or `created_at`: the database names and dates a row
grant insert (company_id, created_by, name, state, inputs, methods, depth, rules_version, site_version, price, price_day, risk_free, risk_free_day,
              report, report_end, figures, equity_premium, equity_premium_day, beta_unlevered, beta_group, beta_of, debt_spread, debt_rating, debt_spread_of, figures_print)
  on companies.saved_valuations to authenticated;
