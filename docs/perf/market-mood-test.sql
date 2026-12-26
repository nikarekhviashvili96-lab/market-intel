-- "Market mood": the test on our own stored history (SPEC-0023 section 4.3, PLAN-0008 T11).
--
-- For the owner: Supabase - SQL Editor - New query - paste this whole file - Run. It is one SELECT: it only reads, it
-- changes nothing, and it holds no secret. It may take up to a minute. Then "Export" - "Copy as CSV", and paste the
-- answer into the chat.
--
-- The rules are the spec's, the same as web/lib/mood.ts; tests/db/test_mood_query.py compares this query with a second,
-- separate calculation on made-up prices. Nothing here is a forecast.
with
obs as (
  select series_id, observation_date as d, value as v
  from markets.observations_latest
  where series_id in ('VIXCLS', 'SPY', 'AGG', 'GLD', 'DGS10', 'DGS2')
),
spy as (select d, v, row_number() over (order by d) as place from obs where series_id = 'SPY'),
-- each part's own list of days and its measure x
trend as (
  select d, v, avg(v) over (order by d rows between 124 preceding and current row) as mean, place from spy
),
bonds as (
  select s.d, s.v as a, o.v as b,
         lag(s.v, 20) over (order by s.d) as a20, lag(o.v, 20) over (order by s.d) as b20
  from spy s join obs o on o.series_id = 'AGG' and o.d = s.d
),
gold as (
  select s.d, o.v as a, s.v as b,
         lag(o.v, 20) over (order by s.d) as a20, lag(s.v, 20) over (order by s.d) as b20
  from spy s join obs o on o.series_id = 'GLD' and o.d = s.d
),
xs as (
  select 1 as part, d, round(v, 10) as x from obs where series_id = 'VIXCLS'
  union all select 2, d, round(v / mean - 1, 10) from trend where place >= 125
  union all select 3, d, round((a / a20 - b / b20) * 100, 10) from bonds where a20 is not null
  union all select 4, d, round((a / a20 - b / b20) * 100, 10) from gold where a20 is not null
  union all select 5, t.d, round(t.v - u.v, 10)
    from obs t join obs u on u.series_id = 'DGS2' and u.d = t.d where t.series_id = 'DGS10'
),
listed as (select part, d, x, row_number() over (partition by part order by d) as place from xs),
-- the place of x among its last 504 values, itself included; higher means fear for the VIX and for gold
scored as (
  select n.part, n.place,
         case when n.part in (1, 4) then 100 - 100.0 * sum(case when w.x <= n.x then 1 else 0 end) / count(*)
              else 100.0 * sum(case when w.x <= n.x then 1 else 0 end) / count(*) end as score
  from listed n
  join listed w on w.part = n.part and w.place between n.place - 503 and n.place
  group by n.part, n.place
  having count(*) >= 252
),
-- on every SPY day: each part's latest value, at most 4 calendar days old
latest as (
  select s.d, n.part, max(n.place) as place
  from spy s join listed n on n.d between s.d - 4 and s.d
  group by s.d, n.part
),
parts as (
  select l.d, l.part, c.score from latest l join scored c on c.part = l.part and c.place = l.place
),
wide as (
  select d, count(*) as present, avg(score) as average, sum(score) as total,
         max(case when part = 1 then score end) as p1, max(case when part = 2 then score end) as p2,
         max(case when part = 3 then score end) as p3, max(case when part = 4 then score end) as p4,
         max(case when part = 5 then score end) as p5
  from parts group by d
),
moves as (
  select d, place, v,
         (lead(v, 20) over (order by d) / v - 1) * 100 as next20,
         (lead(v, 60) over (order by d) / v - 1) * 100 as next60,
         (v / lag(v, 20) over (order by d) - 1) * 100 as last20,
         lag(d, 20) over (order by d) as began
  from spy
),
mood as (
  select w.*, floor(w.average + 0.5) as number, m.next20, m.next60,
         case when floor(w.average + 0.5) <= 24 then 1 when floor(w.average + 0.5) <= 44 then 2
              when floor(w.average + 0.5) <= 55 then 3 when floor(w.average + 0.5) <= 75 then 4 else 5 end as band
  from wide w join moves m on m.d = w.d
  where w.present >= 3
),
part_names as (
  select 1 as part, 'the VIX' as name union all select 2, 'US stocks against their average'
  union all select 3, 'stocks against bonds' union all select 4, 'gold' union all select 5, 'the yield curve'
),
band_names as (
  select 1 as band, 'Extreme fear (0-24)' as name union all select 2, 'Fear (25-44)'
  union all select 3, 'Neutral (45-55)' union all select 4, 'Greed (56-75)' union all select 5, 'Extreme greed (76-100)'
),
-- a 20-day move that is the largest of its neighbourhood (20 days each way), so one fall is not counted ten times
turns as (
  select m.*, min(last20) over (order by d rows between 20 preceding and 20 following) as lowest,
         max(last20) over (order by d rows between 20 preceding and 20 following) as highest
  from moves m where last20 is not null
),
covered as (
  select t.*, a.number as at_end, b.number as at_start
  from turns t join mood a on a.d = t.d left join mood b on b.d = t.began
),
falls as (select c.*, row_number() over (order by last20, d) as nth from covered c where last20 = lowest and last20 < 0),
rises as (select c.*, row_number() over (order by last20 desc, d) as nth from covered c where last20 = highest and last20 > 0),
others as (
  select m.d, p.part, p.score, (m.total - p.score) / (m.present - 1) as rest
  from mood m join parts p on p.d = m.d
),
report as (
  select 0 as section, 1 as line, 'Newest day' as what,
         cast(d as text) || ': ' || cast(cast(number as integer) as text) || ', ' || cast(present as text) || ' of 5 parts' as answer
  from mood where d = (select max(d) from mood)
  union all
  select 0, 1 + n.part, 'Newest day, ' || n.name, coalesce(cast(round(p.score, 1) as text), 'missing')
  from part_names n left join parts p on p.part = n.part and p.d = (select max(d) from mood)

  union all
  select 1, 0, 'Days with a number', cast(count(*) as text) || ' (with all 5 parts: ' || cast(sum(case when present = 5 then 1 else 0 end) as text)
         || '), ' || cast(min(d) as text) || ' to ' || cast(max(d) as text) from mood
  union all
  select 1, n.part, 'Days, ' || n.name,
         cast(count(l.d) as text) || ' stored values from ' || coalesce(cast(min(l.d) as text), 'none') || '; '
         || cast(count(c.place) as text) || ' with a score'
  from part_names n left join listed l on l.part = n.part left join scored c on c.part = l.part and c.place = l.place
  group by n.part, n.name

  union all
  select 2, b.band, 'Share of days, ' || b.name,
         cast(count(m.d) as text) || ' days, ' || cast(round(100.0 * count(m.d) / (select count(*) from mood), 1) as text) || ' %'
  from band_names b left join mood m on m.band = b.band group by b.band, b.name

  union all
  select 3, 10 + b.band, 'SPY over the next 20 days, ' || b.name,
         cast(count(m.next20) as text) || ' days, average ' || coalesce(cast(round(avg(m.next20), 2) as text), '-') || ' %, rose in '
         || coalesce(cast(round(100.0 * sum(case when m.next20 > 0 then 1 else 0 end) / nullif(count(m.next20), 0), 0) as text), '-') || ' % of them'
  from band_names b left join mood m on m.band = b.band group by b.band, b.name
  union all
  select 3, 19, 'SPY over the next 20 days, all days', cast(count(next20) as text) || ' days, average ' || cast(round(avg(next20), 2) as text)
         || ' %, rose in ' || cast(round(100.0 * sum(case when next20 > 0 then 1 else 0 end) / count(next20), 0) as text) || ' % of them' from mood
  union all
  select 3, 20 + b.band, 'SPY over the next 60 days, ' || b.name,
         cast(count(m.next60) as text) || ' days, average ' || coalesce(cast(round(avg(m.next60), 2) as text), '-') || ' %, rose in '
         || coalesce(cast(round(100.0 * sum(case when m.next60 > 0 then 1 else 0 end) / nullif(count(m.next60), 0), 0) as text), '-') || ' % of them'
  from band_names b left join mood m on m.band = b.band group by b.band, b.name
  union all
  select 3, 29, 'SPY over the next 60 days, all days', cast(count(next60) as text) || ' days, average ' || cast(round(avg(next60), 2) as text)
         || ' %, rose in ' || cast(round(100.0 * sum(case when next60 > 0 then 1 else 0 end) / count(next60), 0) as text) || ' % of them' from mood
  union all
  select 3, 30, 'Please note', 'Neighbouring days overlap: about ' || cast(count(*) / 20 as text) || ' separate 20-day periods and '
         || cast(count(*) / 60 as text) || ' separate 60-day periods in all' from mood

  union all
  select 4, nth, 'Worst 20-day falls, number ' || cast(nth as text),
         cast(began as text) || ' to ' || cast(d as text) || ': ' || cast(round(last20, 1) as text) || ' %, the number was '
         || coalesce(cast(cast(at_start as integer) as text), 'not there') || ' at the start and ' || cast(cast(at_end as integer) as text) || ' at the end'
  from falls where nth <= 10
  union all
  select 4, 10 + nth, 'Best 20-day rises, number ' || cast(nth as text),
         cast(began as text) || ' to ' || cast(d as text) || ': ' || cast(round(last20, 1) as text) || ' %, the number was '
         || coalesce(cast(cast(at_start as integer) as text), 'not there') || ' at the start and ' || cast(cast(at_end as integer) as text) || ' at the end'
  from rises where nth <= 10

  union all
  select 5, 1, 'The average and the VIX part alone', 'they move together ' || cast(round(cast(corr(average, p1) as numeric), 2) as text)
         || ' (1 = always, 0 = not at all); ' || cast(round(avg(abs(average - p1)), 1) as text) || ' points apart on average'
  from mood where p1 is not null
  union all
  select 5, 2, 'The other parts and the VIX part', 'they move together ' || cast(round(cast(corr(rest, score) as numeric), 2) as text)
  from others where part = 1

  union all
  select 6, n.part, 'Against the others, ' || n.name,
         'on the other side of 50 on ' || cast(round(100.0 * sum(case when (o.score - 50) * (o.rest - 50) < 0 then 1 else 0 end) / count(*), 0) as text)
         || ' % of days; moves together with the others ' || coalesce(cast(round(cast(corr(o.score, o.rest) as numeric), 2) as text), '-')
  from others o join part_names n on n.part = o.part group by n.part, n.name
)
select section, line, what, answer from report order by section, line;
