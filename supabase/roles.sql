-- Local and CI database only: `supabase start` seeds this file before the migrations. It stands in for the live
-- project's `ingest_writer`, which the owner creates with its password in the SQL editor (PLAN-0001 T3). Here it has
-- no login and no password; the tests reach both project roles with SET ROLE from `postgres`. `ai_reader` is created
-- here too so that grant works; on the live project the migration creates it. Never pushed: `db push` runs without
-- --include-roles.
create role ingest_writer nologin;
create role ai_reader nologin;
create role research_writer nologin;  -- the owner's too on the live project, for Research (PLAN-0016 T3)
grant ingest_writer, ai_reader, research_writer to postgres;
