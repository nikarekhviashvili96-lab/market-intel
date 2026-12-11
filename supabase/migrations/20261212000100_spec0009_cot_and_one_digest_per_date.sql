-- SPEC-0009 REQ-901: CFTC Commitments of Traders, the positioning half of "What the market thinks".
-- SPEC-0008 REQ-811: one digest per data date — a Regenerate replaces that day's digest in place.

-- ---------------------------------------------------------------- CFTC positions

insert into core.sources (id, name, terms_url, shareable, sharing_basis, sharing_decided) values (
  'cftc',
  'U.S. Commodity Futures Trading Commission — Commitments of Traders',
  'https://www.cftc.gov/webpolicy/index.htm',
  false,
  'Agent''s default of 2026-12-11 pending the owner''s decision: the CFTC web policy puts its information in the public domain and asks for acknowledgement (docs/domain/sentiment-sources.md); shown to the owner only',
  date '2026-12-11'
);

create table markets.cot_positions (
  contract_code text not null check (contract_code ~ '^[0-9A-Z]{6}$'),
  report_date date not null,
  trader_group text not null check (trader_group in ('leveraged funds', 'non-commercial')),
  long_positions bigint not null check (long_positions >= 0),
  short_positions bigint not null check (short_positions >= 0),
  as_of timestamptz not null,
  -- the run record is written last in the same transaction (job_runs is append-only), so the check waits for commit
  run_id uuid not null references core.job_runs (run_id) deferrable initially deferred,
  primary key (contract_code, report_date)
);

alter table markets.cot_positions enable row level security;
create trigger cot_positions_append_only before update or delete on markets.cot_positions
  for each row execute function core.refuse_change();
create trigger cot_positions_no_truncate before truncate on markets.cot_positions
  for each statement execute function core.refuse_change();

-- read and written by the job only: the site shows positioning through the owner-only digest (markets.digests)
revoke all on markets.cot_positions from public, anon, authenticated, ai_reader;
grant select, insert on markets.cot_positions to ingest_writer;
create policy cot_positions_read_ingest on markets.cot_positions for select to ingest_writer using (true);
create policy cot_positions_insert_ingest on markets.cot_positions for insert to ingest_writer with check (true);

-- ---------------------------------------------------------------- one digest per data date

drop trigger digests_append_only on markets.digests;
drop trigger news_sentiment_append_only on markets.news_sentiment;

-- the data date is the newest close the digest is about (body.engine.close_date); older digests keep their run date
update markets.digests
set digest_date = (body -> 'engine' ->> 'close_date')::date
where body -> 'engine' ->> 'close_date' is not null;

-- keep only the newest digest of each data date (and the newest rejected attempt); their judgements go with them
create temporary table digests_superseded as
select id from (
  select id, row_number() over (partition by digest_date, status order by created_at desc, id desc) as n
  from markets.digests
) ranked
where n > 1;
delete from markets.news_sentiment where digest_id in (select id from digests_superseded);
delete from markets.digests where id in (select id from digests_superseded);
drop table digests_superseded;

create unique index digests_one_per_date on markets.digests (digest_date, status);

-- the job replaces a day's digest: update it, clear its old judgements, drop a rejected attempt
grant update, delete on markets.digests to ingest_writer;
grant delete on markets.news_sentiment to ingest_writer;
create policy digests_update_ingest on markets.digests for update to ingest_writer using (true) with check (true);
create policy digests_delete_ingest on markets.digests for delete to ingest_writer using (true);
create policy news_sentiment_delete_ingest on markets.news_sentiment for delete to ingest_writer using (true);
