-- SPEC-0022 REQ-2204, REQ-2206, ADR-0111: the tick box "Skip what I already have" of the site's Generate form, on the
-- request row the job works from. Only adds: one column and one check. Rows stored before it, and every row the job
-- stores itself, read false; no policy, grant, trigger, index or existing check is touched. There is no down script:
-- undoing it is leaving the column unused.
alter table markets.issue_requests
  add column skip_covered boolean not null default false,
  -- only a request the owner stored from the site: never a scheduled one, never a start by hand from GitHub's page
  add constraint issue_requests_skip_only_from_the_site
    check (not skip_covered or (origin = 'generated' and created_by is not null));
