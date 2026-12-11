-- SPEC-0008 REQ-804: the AI Digest and the news sentiment it judged. Written only by the daily job's role after the
-- guard (ingest/digest_guard.py) has checked every number; read only by the owner. Append-only, like feed_items:
-- a rejected digest stays on record with its reason, and the site shows the newest good one.

create table markets.digests (
  id bigint generated always as identity primary key,
  digest_date date not null,
  created_at timestamptz not null default now(),
  status text not null check (status in ('ok', 'rejected')),
  reason text check ((status = 'rejected') = (reason is not null)),
  model text not null check (length(model) between 1 and 100),
  facts_hash text not null check (facts_hash ~ '^[0-9a-f]{64}$'),
  body jsonb not null
);
create index digests_ok_newest on markets.digests (created_at desc) where status = 'ok';

create table markets.news_sentiment (
  item_link text not null references markets.feed_items (link),
  digest_id bigint not null references markets.digests (id),
  label text not null check (label in ('Bullish', 'Neutral', 'Bearish')),
  confidence numeric not null check (confidence between 0 and 1),
  assets text[] not null default '{}' check (cardinality(assets) <= 8),
  reason text not null check (length(reason) between 1 and 200),
  primary key (item_link, digest_id)
);
create index news_sentiment_digest on markets.news_sentiment (digest_id);

alter table markets.digests enable row level security;
alter table markets.news_sentiment enable row level security;

create trigger digests_append_only before update or delete on markets.digests
  for each row execute function core.refuse_change();
create trigger digests_no_truncate before truncate on markets.digests
  for each statement execute function core.refuse_change();
create trigger news_sentiment_append_only before update or delete on markets.news_sentiment
  for each row execute function core.refuse_change();
create trigger news_sentiment_no_truncate before truncate on markets.news_sentiment
  for each statement execute function core.refuse_change();

-- the AI role gets nothing here (intent G9: it writes nothing; the digest is written by the job after the guard)
revoke all on markets.digests, markets.news_sentiment from public, anon, authenticated, ai_reader;
grant select on markets.digests, markets.news_sentiment to authenticated, ingest_writer;
grant insert on markets.digests, markets.news_sentiment to ingest_writer;

create policy digests_read_owner on markets.digests for select to authenticated
  using (core.app_role() = 'owner');
create policy digests_read_ingest on markets.digests for select to ingest_writer using (true);
create policy digests_insert_ingest on markets.digests for insert to ingest_writer with check (true);

create policy news_sentiment_read_owner on markets.news_sentiment for select to authenticated
  using (core.app_role() = 'owner');
create policy news_sentiment_read_ingest on markets.news_sentiment for select to ingest_writer using (true);
create policy news_sentiment_insert_ingest on markets.news_sentiment for insert to ingest_writer with check (true);
