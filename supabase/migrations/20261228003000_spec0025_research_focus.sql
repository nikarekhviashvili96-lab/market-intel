-- SPEC-0025, PLAN-0016 (the owner's order of 2026-12-28): the form's one optional field, "What interests me most", one or
-- two sentences. Adds one column that may be empty, and nothing else: every request saved before stays as it is, and the
-- rights and row rules of the table hold for the column too (nobody changes a row; the owner reads and saves his own;
-- the run's job reads).

alter table markets.research_requests
  add column focus text check (length(btrim(focus)) >= 1 and length(focus) <= 400 and focus !~ '[[:cntrl:]]');
