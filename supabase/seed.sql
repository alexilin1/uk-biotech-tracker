-- Local development seed, run by `supabase db reset` after the migrations.
--
-- It adds no people, companies, events or reports: the site's curated data
-- lives in data.js, programmes.js and data/events.json, and the tests create
-- their own throwaway accounts. Researched events are loaded into the events
-- table by the daily cron (/api/cron) or by `node scripts/load-events.mjs`.
select 1;
