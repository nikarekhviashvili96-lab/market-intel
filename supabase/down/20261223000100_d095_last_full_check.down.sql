-- Undo of supabase/migrations/20261223000100_d095_last_full_check.sql (D-095). The `migrate` workflow never reads this
-- folder: on the live database this text is merged as a new, later migration, with the owner present.
-- It removes the function and nothing else: every row of core.job_runs stays, and so does every grant on the table.
-- After it the ingest job prints "weekly full check: not run" again and the daily run goes on (ingest/job.py).

drop function if exists core.last_full_check();
