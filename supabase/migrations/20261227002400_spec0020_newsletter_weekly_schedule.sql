-- SPEC-0020 REQ-2009, AC-2017; PLAN-0011 T10, migration M3: the scheduler starts newsletter.yml every Saturday at
-- 05:30 UTC (09:30 in Tbilisi) for the weekly letter of the week that ended the day before. One entry is added and
-- nothing else: the function scheduler.dispatch (20261224000200) is not changed — it already accepts 'newsletter.yml' —
-- and the monthly entry 'newsletter-regulatory-0830-tbilisi' is not named here. No right is given or taken.
--
-- The week is worked out each time the entry fires and is named by its Friday, the way ingest/weekly_facts.py
-- `last_finished_week` names it: the newest Friday that is over in UTC (day of the week 5; on a Saturday that is the day
-- before). The four names are the inputs of .github/workflows/newsletter.yml; `request` is empty: only the site's
-- Generate has a stored request. cron.schedule with a name replaces an entry of that name, so a second run of this
-- file leaves the one entry as it is.
select cron.schedule('newsletter-weekly-0930-tbilisi', '30 5 * * 6',
  $$select scheduler.dispatch('newsletter.yml', jsonb_build_object(
    'kind', 'weekly',
    'origin', 'scheduled',
    'period', to_char(yesterday.day - ((extract(dow from yesterday.day)::int + 2) % 7), 'YYYY-MM-DD'),
    'request', ''))
  from (select ((now() at time zone 'UTC') - interval '1 day')::date as day) as yesterday$$);
