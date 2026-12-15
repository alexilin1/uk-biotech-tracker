// Shared helpers for the backend tests. They run against a local Supabase
// (`supabase start`), never a real project:
//
//   supabase start && supabase db reset
//   node --test tests/backend/
//
// The URL and keys come from the environment (SUPABASE_URL,
// SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY) or from `supabase status`.

import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

function localStatus() {
  try {
    const out = execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return JSON.parse(out.slice(out.indexOf('{')));
  } catch {
    return {};
  }
}

const status = process.env.SUPABASE_URL ? {} : localStatus();
export const URL_ = process.env.SUPABASE_URL || status.API_URL;
export const PUBLISHABLE = process.env.SUPABASE_PUBLISHABLE_KEY || status.PUBLISHABLE_KEY || status.ANON_KEY;
export const SECRET = process.env.SUPABASE_SECRET_KEY || status.SECRET_KEY || status.SERVICE_ROLE_KEY;
export const MAILPIT = process.env.MAILPIT_URL || status.MAILPIT_URL || status.INBUCKET_URL || 'http://127.0.0.1:54324';

if (!URL_ || !PUBLISHABLE || !SECRET) {
  throw new Error('No local Supabase found. Run `supabase start` first, or set SUPABASE_URL and the keys.');
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_)) {
  throw new Error(`Refusing to run the backend tests against ${URL_}: local Supabase only.`);
}

const keyHeaders = key => (key.startsWith('sb_') ? { apikey: key } : { apikey: key, authorization: `Bearer ${key}` });

// A REST call as someone: 'anon', 'service', or a signed-in user ({ token }).
export async function rest(as, path, { method = 'GET', body, prefer } = {}) {
  const headers = as === 'service' ? keyHeaders(SECRET)
    : as === 'anon' ? keyHeaders(PUBLISHABLE)
    : { apikey: PUBLISHABLE, authorization: `Bearer ${as.token}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (prefer) headers.prefer = prefer;
  const response = await fetch(`${URL_}/rest/v1/${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: response.status, data };
}

// A throwaway confirmed user, signed in. Returns { id, email, token }.
export async function makeUser(prefix = 'student', { email } = {}) {
  email = email || `${prefix}-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const created = await fetch(`${URL_}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { ...keyHeaders(SECRET), 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const user = await created.json();
  if (!created.ok) throw new Error(`Could not create ${email}: ${JSON.stringify(user)}`);
  const signedIn = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const session = await signedIn.json();
  if (!signedIn.ok) throw new Error(`Could not sign in ${email}: ${JSON.stringify(session)}`);
  return { id: user.id, email, token: session.access_token };
}

export async function setRole(user, role) {
  const result = await rest('service', `profiles?id=eq.${user.id}`, { method: 'PATCH', body: { role } });
  if (result.status >= 300) throw new Error(`setRole failed: ${JSON.stringify(result.data)}`);
}

export const ALL_TABLES = [
  'profiles', 'student_prefs', 'tracker_items', 'company_claims', 'company_updates', 'intern_openings',
  'outcome_reports', 'events', 'suggestions', 'subscribers', 'audit_log', 'rate_limits',
  'discovered_postings', 'agent_runs', 'agent_flags',
];
export const PUBLIC_VIEWS = ['public_intern_openings', 'public_outcome_summary', 'public_events', 'public_stats', 'public_outreach_results', 'public_live_postings'];

export const reporterHash = () => randomUUID().replace(/-/g, '').padEnd(64, '0');
export const uid = () => randomUUID().slice(0, 8);
