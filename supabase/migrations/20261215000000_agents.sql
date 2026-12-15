------------------------------------------------------------------------------
-- The placement agents (agents/*.mjs, run daily by .github/workflows/agents.yml).
--
--   * discovered_postings: every internship, placement, year in industry or
--     spring week advert the agents found, with how sure they are and why.
--     Only facts the advert states (never invented), a short summary in our own
--     words, and no personal data (no recruiter names or emails).
--   * agent_runs: one row per agent per run, for the admin page's run history
--     and source health.
--   * agent_flags: the kill switch the admin page can flip. With publishing
--     off, agents still collect, but everything goes to the admin queue.
--   * public_live_postings: the safe columns of published, unexpired postings,
--     which the Placements page layers over programmes.js.
--
-- Same rules as the foundation: RLS on, no policies (the agents and /api use
-- the secret key), and the browser can only read the public view.
------------------------------------------------------------------------------

create table public.discovered_postings (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee', 'teamtailor', 'careers_page', 'reed', 'adzuna', 'submission')),
  source_job_id text not null check (length(source_job_id) between 1 and 200),
  employer text not null check (length(employer) between 1 and 160),
  company_slug text check (company_slug is null or public.is_slug(company_slug)),
  title text not null check (length(title) between 2 and 200),
  type text check (type is null or type in ('Summer internship', 'Year in industry', 'Spring week', 'Insight day', 'Graduate scheme', 'Other')),
  function text check (function is null or function in ('R&D lab', 'Data & computational', 'Clinical', 'Manufacturing & quality', 'Regulatory', 'Commercial & business', 'Other')),
  locations text[] not null default '{}',
  start_date text check (start_date is null or length(start_date) <= 40),
  duration text check (duration is null or length(duration) <= 60),
  opens_date date,
  closes_date date,
  pay text check (pay is null or length(pay) <= 120),
  eligibility_summary text check (eligibility_summary is null or length(eligibility_summary) <= 300),
  apply_url text check (apply_url is null or public.is_url(apply_url)),
  source_url text check (source_url is null or public.is_url(source_url)),
  -- Only for "Seen it on LinkedIn?" submissions: the link people sent. The
  -- agents never open it; the site only links to it.
  submitted_url text check (submitted_url is null or public.is_url(submitted_url)),
  employer_confirmed boolean not null default false,
  confidence smallint not null default 0 check (confidence between 0 and 100),
  confidence_reasons jsonb not null default '[]',
  status text not null default 'new' check (status in ('new', 'auto_published', 'queued', 'approved', 'rejected', 'expired', 'duplicate')),
  -- Set when this advert is a new round of a programme in programmes.js.
  programme_id text check (programme_id is null or public.is_slug(programme_id)),
  review_note text check (review_note is null or length(review_note) <= 300),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  last_checked timestamptz,
  published_at timestamptz,
  expired_at timestamptz,
  content_hash text check (content_hash is null or length(content_hash) <= 80),
  unique (source, source_job_id)
);

create index discovered_postings_status on public.discovered_postings (status);
create index discovered_postings_company on public.discovered_postings (company_slug);

alter table public.discovered_postings enable row level security;
-- No policies: the agents and /api/admin write with the secret key; the
-- public reads public_live_postings.

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  run_id text not null check (length(run_id) between 1 and 80),
  agent text not null check (length(agent) between 1 and 40),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  items_seen int not null default 0,
  items_new int not null default 0,
  items_updated int not null default 0,
  items_expired int not null default 0,
  errors int not null default 0,
  requests int not null default 0,
  -- Per-source counts, e.g. {"greenhouse": {"requests": 12, "errors": 0}}.
  sources jsonb not null default '{}',
  -- Anything else the admin page shows: the "check by hand" list, model
  -- usage and spend, boards found.
  details jsonb not null default '{}',
  notes text check (notes is null or length(notes) <= 4000)
);

create index agent_runs_started on public.agent_runs (started_at desc);

alter table public.agent_runs enable row level security;

create table public.agent_flags (
  key text primary key check (key in ('publishing_enabled')),
  value boolean not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

insert into public.agent_flags (key, value) values ('publishing_enabled', true);

alter table public.agent_flags enable row level security;

-- Published, unexpired postings, safe columns only (no hashes, no reasons, no
-- submitted links). The site shows them in Placements with "Found
-- automatically · checked <date>" and the source's attribution.
create view public.public_live_postings as
  select id, source, employer, company_slug, title, type, function, locations,
         start_date, duration, opens_date, closes_date, pay, eligibility_summary,
         apply_url, source_url, programme_id, employer_confirmed,
         first_seen, last_checked, coalesce(published_at, first_seen) as published_at
  from public.discovered_postings
  where status in ('auto_published', 'approved')
    and (closes_date is null or closes_date >= current_date);

grant select on public.public_live_postings to anon, authenticated;
