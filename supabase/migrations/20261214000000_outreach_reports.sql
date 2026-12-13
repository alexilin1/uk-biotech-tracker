------------------------------------------------------------------------------
-- The Outreach coach in outcome reports, opt-in only: when a student reports
-- what happened, they can tick a box to add how they wrote the email (the
-- situation, its word count and how many follow-ups went first). Nothing
-- about who they are or who they wrote to.
--
-- public_outreach_results shows these only as totals, only once 30 approved
-- reports carry them, and only for groups of 5 or more, so no one report (and
-- no one person) can be picked out.
------------------------------------------------------------------------------

alter table public.outcome_reports
  add column variant text check (variant is null or variant in ('founder', 'spinout', 'bigco', 'advice', 'event', 'reply')),
  add column word_count smallint check (word_count is null or word_count between 1 and 1000),
  add column follow_up smallint check (follow_up is null or follow_up between 0 and 2);

create view public.public_outreach_results as
  with shared as (
    select variant, word_count, follow_up, outcome
    from public.outcome_reports
    where status = 'approved' and variant is not null
  ),
  enough as (
    select count(*) >= 30 as ok from shared
  ),
  grouped as (
    select 'variant'::text as dimension, variant as value, outcome from shared
    union all
    select 'length', case
        when word_count is null then 'unknown'
        when word_count <= 120 then 'up_to_120'
        when word_count <= 150 then '121_to_150'
        else 'over_150' end, outcome
      from shared
    union all
    select 'follow_up', coalesce(follow_up::text, 'unknown'), outcome from shared
  )
  select dimension, value,
         count(*)::int as reports,
         count(*) filter (where outcome <> 'no_reply')::int as replies,
         count(*) filter (where outcome in ('call', 'internship'))::int as calls
  from grouped
  where (select ok from enough)
  group by dimension, value
  having count(*) >= 5;

grant select on public.public_outreach_results to anon, authenticated;
