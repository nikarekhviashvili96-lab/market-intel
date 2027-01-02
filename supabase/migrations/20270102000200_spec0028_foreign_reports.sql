-- SPEC-0028 REQ-2831 to REQ-2833, REQ-2863, REQ-2864 and section 4f; PLAN-0019 T2a; the owner's yes of 2027-01-02 (D-808) —
-- what was read of the newest annual report of a company outside the group "US companies": how many ordinary shares one security of its ticker
-- stands for, with the quote and the place, how many shares there are and of which day, and whether the report's figures could be read.
--
-- `foreign_reports` is only added to: a later reading of the same report is a new row, and the newest row of a report stands. A RATIO IS NEVER
-- ASSUMED: `shares_in_one` is empty where the report does not say it, and `line` then says so in words. The view shows the newest report's row.
--
-- It also registers the official exchange rates of the yen, the yuan, the Danish krone and the Canadian dollar (core.register_fx, as migration
-- 20261225000500 did for the pound): a price in US dollars meets figures in these currencies. The Taiwan dollar has no such rate: neither the National
-- Bank of Georgia nor the European Central Bank publishes one.
--
-- Only adds: one table, one index, one view, and rows of core.series that are not there. No existing table, view, role, right, policy or function
-- is touched. Rights as the sister tables have them: the owner alone reads; `ingest_writer` (the job) reads and adds; a viewer and an account
-- without a role read 0 rows; `anon`, `ai_reader` and `service_role` have no right; nobody changes or deletes a row.
--
-- Undo: a later migration that drops the view, then the table. Nothing else refers to them; the next reading makes the rows again.

create table companies.foreign_reports (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies.companies (id),
  read_at timestamptz not null default statement_timestamp(),
  report_id text not null check (report_id ~ '^[0-9]{10}-[0-9]{2}-[0-9]{6}$'),  -- the SEC's number of the report
  report_form text not null check (report_form in ('20-F', '20-F/A', '40-F', '40-F/A')),
  report_filed date not null,
  report_end date,  -- the last day of its year, as the report or the SEC's record says; empty: not known
  figures_read boolean not null,
  figures_why text check (btrim(figures_why) <> '' and length(figures_why) <= 1000),  -- why they could not be read
  ticker text not null check (btrim(ticker) <> '' and length(ticker) <= 20),
  depositary boolean,  -- whether the ticker is of a depositary share; empty: not known
  shares_in_one numeric check (shares_in_one > 0 and shares_in_one <= 1000),  -- ordinary shares in one security; empty: not known, never assumed
  shares_read numeric check (shares_read > 0 and shares_read <= 1000),  -- what the report says, also where it was not accepted beside the report before it
  line text not null check (btrim(line) <> '' and length(line) <= 1000),  -- "1 ADS = 8 shares", or why it is not known
  quote text check (btrim(quote) <> '' and length(quote) <= 1000),
  place text check (btrim(place) <> '' and length(place) <= 200),
  shares numeric check (shares > 0 and shares not in ('NaN', 'Infinity')),  -- ordinary shares without the company's own; empty: not known
  shares_day date,
  shares_place text check (btrim(shares_place) <> '' and length(shares_place) <= 200),
  shares_notes text[] not null default '{}' check (array_position(shares_notes, null) is null),
  check (figures_read = (figures_why is null)),
  check (shares_in_one is null or (depositary is not null and quote is not null and place is not null)),
  check (shares_in_one is null or (shares_read is not null and shares_read = shares_in_one)),
  check (report_end <= report_filed),
  check (shares is null or shares_day is not null)
);
create index foreign_reports_newest on companies.foreign_reports (company_id, report_filed desc, report_id desc, read_at desc, id desc);

create view companies.foreign_reports_current with (security_invoker = true) as
select distinct on (x.company_id) x.* from companies.foreign_reports x
order by x.company_id, x.report_filed desc, x.report_id desc, x.read_at desc, x.id desc;

alter table companies.foreign_reports enable row level security;
create trigger append_only before update or delete on companies.foreign_reports
  for each row execute function core.refuse_change();
create trigger no_truncate before truncate on companies.foreign_reports
  for each statement execute function core.refuse_change();
create policy read_owner on companies.foreign_reports for select to authenticated
  using ((select core.app_role()) = 'owner');

revoke all on companies.foreign_reports from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on companies.foreign_reports_current from public, anon, authenticated, service_role, ai_reader, ingest_writer;
revoke all on sequence companies.foreign_reports_id_seq from public, anon, authenticated, service_role, ai_reader, ingest_writer;

grant select on companies.foreign_reports to authenticated;  -- the row rule lets only the owner through
grant select on companies.foreign_reports_current to authenticated;

-- The job: no right on the view, none on a number or a time.
grant select on companies.foreign_reports to ingest_writer;
grant insert (company_id, report_id, report_form, report_filed, report_end, figures_read, figures_why, ticker, depositary, shares_in_one, shares_read, line, quote, place,
              shares, shares_day, shares_place, shares_notes) on companies.foreign_reports to ingest_writer;
create policy read_job on companies.foreign_reports for select to ingest_writer using (true);
create policy insert_job on companies.foreign_reports for insert to ingest_writer with check (true);

select core.register_fx('JPY');
select core.register_fx('CNY');
select core.register_fx('DKK');
select core.register_fx('CAD');
