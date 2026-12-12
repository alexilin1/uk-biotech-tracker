// GET /api/cron: daily housekeeping, run by Vercel Cron (vercel.json). Vercel
// sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
// It also keeps the free Supabase project from pausing after a quiet week,
// and sends the weekly email digest on Mondays.

import { handler, send, bearer, HttpError } from './_lib/http.js';
import { settings } from './_lib/env.js';
import { remove, update, insert, select } from './_lib/db.js';
import { sameSecret } from './_lib/guard.js';
import { sendDigest } from './_lib/digest.js';

export const DAILY_TASKS = [
  ['clear old rate limits', async () => {
    const cutoff = new Date(Date.now() - 2 * 86400000).toISOString();
    return (await remove('rate_limits', { window_start: `lt.${cutoff}` })).length;
  }],
  ['delete unconfirmed subscribers after 7 days', async () => {
    const cutoff = new Date(Date.now() - 7 * 86400000).toISOString();
    return (await remove('subscribers', { confirmed: 'is.false', created_at: `lt.${cutoff}` })).length;
  }],
  ['delete audit entries after 2 years', async () => {
    const cutoff = new Date(Date.now() - 730 * 86400000).toISOString();
    return (await remove('audit_log', { at: `lt.${cutoff}` })).length;
  }],
  ['expire openings', async () => {
    const today = new Date().toISOString().slice(0, 10);
    return (await update('intern_openings', { status: 'eq.live', valid_until: `lt.${today}` }, { status: 'expired' })).length;
  }],
  // data/events.json (researched, checked on organisers' pages) into the events
  // table, so admins see one list. Rows that were removed from the file are unpublished.
  ['load researched events', async () => loadResearchedEvents()],
  // Mondays to Wednesdays only (see _lib/digest.js). Tests may set ?today= outside production.
  ['weekly digest', async req => {
    const today = settings().production ? undefined : new URL(req.url, 'http://x').searchParams.get('today') || undefined;
    return sendDigest({ today });
  }],
];

export default handler(['GET'], async (req, res) => {
  if (!sameSecret(bearer(req), settings().cronSecret)) throw new HttpError(401, 'Not allowed.');
  const results = {};
  for (const [name, task] of DAILY_TASKS) {
    try {
      results[name] = await task(req);
    } catch (error) {
      results[name] = `failed: ${error.message}`;
    }
  }
  send(res, 200, { ok: true, results });
});

export async function loadResearchedEvents() {
  const response = await fetch(`${settings().siteUrl}/data/events.json`, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`events.json: ${response.status}`);
  const { events = [] } = await response.json();
  const rows = events.map(event => ({
    id: event.id, title: event.title, organiser: event.organiser, type: event.type,
    start_date: event.startDate, end_date: event.endDate || null, time: event.time || null,
    city: event.city || null, venue: event.venue || null, online: Boolean(event.online), cost: event.cost || null,
    student_friendly: Boolean(event.studentFriendly), student_friendly_why: event.studentFriendlyWhy || null,
    registration_url: event.registrationUrl || null, source_url: event.sourceUrl, last_verified: event.lastVerified || null,
    notes: event.notes || null, company_slugs: event.companySlugs || [], source: 'research', status: 'published',
  }));
  // An admin's rejection stands (for example a cancelled event) until the file changes the id.
  const rejected = new Set((await select('events', 'id', { source: 'eq.research', status: 'eq.rejected' })).map(row => row.id));
  const fresh = rows.filter(row => !rejected.has(row.id));
  if (fresh.length) await insert('events', fresh, { upsert: true, onConflict: 'id' });
  const ids = new Set(rows.map(row => row.id));
  const stale = (await select('events', 'id', { source: 'eq.research', status: 'eq.published' })).filter(row => !ids.has(row.id));
  // (rows removed from the file are unpublished below)
  for (const row of stale) await update('events', { id: `eq.${row.id}` }, { status: 'rejected' });
  return `${fresh.length} loaded, ${rejected.size} kept rejected, ${stale.length} unpublished`;
}
