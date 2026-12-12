-- UK Biotech Tracker: the backend foundation.
--
-- Who can do what, in one place:
--   * Every table has row level security (RLS) on. A table with RLS on and no
--     policy for a role is closed to that role.
--   * The browser talks to the database as `anon` (not signed in) or
--     `authenticated` (signed in). It can only:
--       - read its own profile and change its own display name;
--       - read and write its own quiz answers (student_prefs) and its own
--         tracker items (tracker_items);
--       - read the status of its own company claims, corrections and openings;
--       - read the public views (public_intern_openings, public_outcome_summary,
--         public_events, public_stats), which hold only safe columns.
--   * Everything else (forms that need checking, admin review, account export
--     and deletion, emails) goes through the Vercel functions in /api, which use
--     the secret key (`service_role`, which bypasses RLS). That key is never sent
--     to the browser.
--   * Nobody can read emails (subscribers, auth.users) or other people's rows
--     from the browser. Admins review through /api/admin, which checks the role
--     on the server; there are deliberately no admin RLS policies.

------------------------------------------------------------------------------
-- Helpers
------------------------------------------------------------------------------

-- A slug as used in the site's URLs: lower-case letters, digits and hyphens.
create or replace function public.is_slug(value text) returns boolean
language sql immutable as $$
  select value ~ '^[a-z0-9][a-z0-9-]{0,119}$'
$$;

-- An http(s) address of reasonable length.
create or replace function public.is_url(value text) returns boolean
language sql immutable as $$
  select value ~* '^https?://[a-z0-9.-]+\.[a-z]{2,}(:[0-9]+)?(/[^\s<>"]*)?$' and length(value) <= 500
$$;

------------------------------------------------------------------------------
-- profiles: one row per signed-in person. No personal data beyond an optional
-- display name: the email address stays in Supabase Auth (auth.users), which
-- the browser can't query.
------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'student' check (role in ('student', 'founder', 'admin')),
  display_name text check (display_name is null or length(display_name) <= 60),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Read your own profile (to know your role).
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

-- Change your own display name. The column grant below means `role` can't be
-- changed from the browser: only /api functions and SQL can make someone a
-- founder or an admin.
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Every new sign-in gets a profile as a student.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

------------------------------------------------------------------------------
-- student_prefs: the "For you" quiz answers, when the student signs in.
------------------------------------------------------------------------------

create table public.student_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  answers jsonb not null default '{}'::jsonb
    check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 4000),
  updated_at timestamptz not null default now()
);

alter table public.student_prefs enable row level security;

create policy "prefs: read own" on public.student_prefs
  for select to authenticated using (user_id = (select auth.uid()));
create policy "prefs: insert own" on public.student_prefs
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "prefs: update own" on public.student_prefs
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "prefs: delete own" on public.student_prefs
  for delete to authenticated using (user_id = (select auth.uid()));

------------------------------------------------------------------------------
-- tracker_items: the outreach tracker (startups) and saved applications
-- (programmes), when the student signs in.
------------------------------------------------------------------------------

create table public.tracker_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_type text not null check (item_type in ('startup', 'programme')),
  item_id text not null check (public.is_slug(item_id)),
  status text not null check (
    (item_type = 'startup' and status in ('none', 'emailed', 'replied', 'call', 'offer', 'no'))
    or (item_type = 'programme' and status in ('interested', 'applied', 'test', 'interview', 'assessment', 'offer', 'rejected'))
  ),
  starred boolean not null default true,
  status_changed_at date,
  note text not null default '' check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  -- When this row last changed in any browser: the newest change wins when
  -- two devices disagree.
  updated_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

alter table public.tracker_items enable row level security;

create policy "tracker: read own" on public.tracker_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy "tracker: insert own" on public.tracker_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "tracker: update own" on public.tracker_items
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "tracker: delete own" on public.tracker_items
  for delete to authenticated using (user_id = (select auth.uid()));

-- At most 2,000 tracked items per person, so one account can't fill the database.
create or replace function public.limit_tracker_items() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.tracker_items where user_id = new.user_id) >= 2000 then
    raise exception 'Tracker limit reached (2,000 items)';
  end if;
  return new;
end;
$$;

create trigger tracker_items_limit
  before insert on public.tracker_items
  for each row execute function public.limit_tracker_items();

------------------------------------------------------------------------------
-- company_claims: a founder asking to manage a company's page.
-- Written only by /api/founder: auto-verified when the work email's domain is
-- the company's confirmed website domain, otherwise left for an admin.
------------------------------------------------------------------------------

create table public.company_claims (
  id uuid primary key default gen_random_uuid(),
  company_slug text not null check (public.is_slug(company_slug)),
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_email_domain text not null check (work_email_domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected', 'revoked')),
  -- Why it went to manual review, or the admin's reason.
  review_note text check (review_note is null or length(review_note) <= 300),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_slug, user_id)
);

alter table public.company_claims enable row level security;

-- A founder can see the status of their own claims. Nothing else.
create policy "claims: read own" on public.company_claims
  for select to authenticated using (user_id = (select auth.uid()));

------------------------------------------------------------------------------
-- company_updates: corrections a verified founder proposes. Each changed fact
-- carries a source link. An admin approves; a GitHub Action then opens a pull
-- request that changes data.js, which stays the source of truth.
------------------------------------------------------------------------------

create table public.company_updates (
  id uuid primary key default gen_random_uuid(),
  company_slug text not null check (public.is_slug(company_slug)),
  claim_id uuid not null references public.company_claims (id) on delete cascade,
  -- [{ "field": "description", "from": "...", "to": "...", "sourceUrl": "https://..." }]
  changes jsonb not null check (jsonb_typeof(changes) = 'array' and pg_column_size(changes) <= 8000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 300),
  -- Filled in by the GitHub Action once a pull request carries the change.
  applied_at timestamptz,
  applied_ref text check (applied_ref is null or length(applied_ref) <= 300),
  created_at timestamptz not null default now()
);

alter table public.company_updates enable row level security;

create policy "updates: read own" on public.company_updates
  for select to authenticated using (
    exists (select 1 from public.company_claims c where c.id = claim_id and c.user_id = (select auth.uid()))
  );

------------------------------------------------------------------------------
-- intern_openings: "Open to interns", set by a verified founder. Live at once
-- (logged in audit_log); an admin can withdraw it. Never valid for more than
-- 6 months.
------------------------------------------------------------------------------

create table public.intern_openings (
  id uuid primary key default gen_random_uuid(),
  company_slug text not null check (public.is_slug(company_slug)),
  claim_id uuid not null references public.company_claims (id) on delete cascade,
  open boolean not null,
  roles text[] not null default '{}' check (roles <@ array['lab', 'data', 'business', 'other']::text[]),
  timing text not null default '' check (length(timing) <= 200),
  paid boolean,
  how_to_apply text not null default '' check (length(how_to_apply) <= 300),
  valid_until date not null,
  status text not null default 'live' check (status in ('pending', 'live', 'expired', 'withdrawn')),
  withdrawn_reason text check (withdrawn_reason is null or length(withdrawn_reason) <= 300),
  created_at timestamptz not null default now(),
  check (valid_until <= (created_at at time zone 'utc')::date + interval '6 months')
);

alter table public.intern_openings enable row level security;

create policy "openings: read own" on public.intern_openings
  for select to authenticated using (
    exists (select 1 from public.company_claims c where c.id = claim_id and c.user_id = (select auth.uid()))
  );

------------------------------------------------------------------------------
-- outcome_reports: what happened when a student wrote to a company. Stored
-- without the user id: reporter_hash is a salted hash of it (the salt is a
-- Vercel environment variable), so a report can be deleted by its author but
-- can't be joined back to a person from the database alone.
------------------------------------------------------------------------------

create table public.outcome_reports (
  id uuid primary key default gen_random_uuid(),
  company_slug text not null check (public.is_slug(company_slug)),
  outcome text not null check (outcome in ('no_reply', 'not_now', 'call', 'internship')),
  month text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  contact_method text not null check (contact_method in ('email', 'linkedin', 'event', 'careers_page')),
  year_bucket text not null check (year_bucket in ('first', 'second', 'final', 'masters', 'phd', 'graduate')),
  tip text check (tip is null or length(tip) <= 140),
  tip_status text check (tip_status is null or tip_status in ('pending', 'approved', 'rejected')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reporter_hash text not null check (reporter_hash ~ '^[0-9a-f]{64}$'),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.outcome_reports enable row level security;
-- No policies: reports are written, listed and deleted only through /api.

create index outcome_reports_company on public.outcome_reports (company_slug) where status = 'approved';
create index outcome_reports_reporter on public.outcome_reports (reporter_hash);

------------------------------------------------------------------------------
-- events: researched events (source 'research', confirmed on the organiser's
-- page) and events people suggest (source 'submitted', published only after
-- review).
------------------------------------------------------------------------------

create table public.events (
  id text primary key check (public.is_slug(id)),
  title text not null check (length(title) between 3 and 160),
  organiser text not null check (length(organiser) between 2 and 120),
  type text not null check (type in ('Networking', 'Careers fair', 'Talk', 'Hackathon', 'Demo day', 'Open day', 'Conference')),
  start_date date not null,
  end_date date,
  time text check (time is null or length(time) <= 40),
  city text check (city is null or length(city) <= 60),
  venue text check (venue is null or length(venue) <= 160),
  online boolean not null default false,
  cost text check (cost is null or length(cost) <= 80),
  student_friendly boolean,
  student_friendly_why text check (student_friendly_why is null or length(student_friendly_why) <= 300),
  registration_url text check (registration_url is null or public.is_url(registration_url)),
  source_url text not null check (public.is_url(source_url)),
  last_verified date,
  notes text check (notes is null or length(notes) <= 500),
  -- Startups (data.js slugs) the source says are involved, or based at the venue's campus.
  company_slugs text[] not null default '{}',
  source text not null check (source in ('research', 'submitted')),
  status text not null default 'pending' check (status in ('pending', 'published', 'rejected')),
  submitted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);

alter table public.events enable row level security;
-- No policies: the public reads public_events; writes go through /api.

------------------------------------------------------------------------------
-- suggestions: "Suggest a startup", "Suggest an event" and corrections from
-- anyone, for an admin to review.
------------------------------------------------------------------------------

create table public.suggestions (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('startup', 'event', 'correction')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 6000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_by uuid references public.profiles (id) on delete set null,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.suggestions enable row level security;
-- No policies.

------------------------------------------------------------------------------
-- subscribers: the weekly email digest. Double opt-in: an address gets no
-- digest until its owner clicks the link in the confirmation email. Every
-- digest carries an unsubscribe link; unsubscribing deletes the row.
------------------------------------------------------------------------------

create table public.subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  confirmed boolean not null default false,
  confirm_token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  unsubscribe_token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  last_sent_at timestamptz
);

alter table public.subscribers enable row level security;
-- No policies: nobody reads addresses from the browser.

------------------------------------------------------------------------------
-- audit_log: every admin decision, claim, opening and account deletion.
-- Holds ids, never email addresses.
------------------------------------------------------------------------------

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null check (length(action) <= 60),
  target_table text check (target_table is null or length(target_table) <= 40),
  target_id text check (target_id is null or length(target_id) <= 120),
  details jsonb not null default '{}'::jsonb check (pg_column_size(details) <= 8000)
);

alter table public.audit_log enable row level security;
-- No policies.

------------------------------------------------------------------------------
-- rate_limits: request counts per key (an IP hash or a user id) per window,
-- for /api. Old windows are cleared by the daily cron.
------------------------------------------------------------------------------

create table public.rate_limits (
  key text not null check (length(key) <= 120),
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

alter table public.rate_limits enable row level security;
-- No policies.

-- Counts one request against `key` and says whether it's still within `max_count`
-- per `window_seconds`. Only the server (service_role) may call it.
create or replace function public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = r.count + 1
  returning r.count into v_count;
  return v_count <= p_max;
end;
$$;

------------------------------------------------------------------------------
-- Public views: the only way anonymous visitors read live data. They run with
-- the view owner's rights (so RLS on the tables doesn't hide the rows), and
-- each one picks safe columns only: no user ids, claim ids, hashes or emails.
------------------------------------------------------------------------------

-- Live "open to interns" confirmations from verified founders, until they expire.
create view public.public_intern_openings as
  select o.id, o.company_slug, o.open, o.roles, o.timing, o.paid, o.how_to_apply, o.valid_until,
         o.created_at as confirmed_at
  from public.intern_openings o
  join public.company_claims c on c.id = o.claim_id
  where o.status = 'live' and c.status = 'verified' and o.valid_until >= current_date;

-- Outcome reports, as counts only, for companies with at least 3 approved
-- reports. Tips appear only once approved, without dates or who wrote them.
create view public.public_outcome_summary as
  select company_slug,
         count(*)::int as reports,
         count(*) filter (where outcome = 'no_reply')::int as no_reply,
         count(*) filter (where outcome = 'not_now')::int as not_now,
         count(*) filter (where outcome = 'call')::int as call,
         count(*) filter (where outcome = 'internship')::int as internship,
         min(month) as first_month,
         max(month) as last_month,
         coalesce(array_agg(tip order by random()) filter (where tip_status = 'approved' and tip is not null), '{}') as tips
  from public.outcome_reports
  where status = 'approved'
  group by company_slug
  having count(*) >= 3;

-- Published events (past ones included, so the site can show them on request).
create view public.public_events as
  select id, title, organiser, type, start_date, end_date, time, city, venue, online, cost,
         student_friendly, student_friendly_why, registration_url, source_url, last_verified, notes,
         company_slugs, source
  from public.events
  where status = 'published';

-- Site-wide counts.
create view public.public_stats as
  select (select count(*) from public.subscribers where confirmed)::int as subscribers,
         (select count(*) from public.outcome_reports where status = 'approved')::int as approved_reports;

------------------------------------------------------------------------------
-- Grants. Start from nothing, then open exactly what the policies above allow.
------------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;

grant usage on schema public to anon, authenticated;

grant select, update (display_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.student_prefs to authenticated;
grant select, insert, update, delete on public.tracker_items to authenticated;
grant select on public.company_claims, public.company_updates, public.intern_openings to authenticated;

grant select on public.public_intern_openings, public.public_outcome_summary, public.public_events, public.public_stats
  to anon, authenticated;

-- Helpers used inside table checks need to be callable by the roles that write those tables.
grant execute on function public.is_slug(text), public.is_url(text) to anon, authenticated;

-- The server (service_role) keeps full access, as Supabase grants by default.
grant all on all tables in schema public to service_role;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;

-- New tables in later migrations aren't opened to the browser by default.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
