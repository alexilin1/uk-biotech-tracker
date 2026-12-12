// GET /api/cron: daily housekeeping, run by Vercel Cron (vercel.json). Vercel
// sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
// It also keeps the free Supabase project from pausing after a quiet week.

import { handler, send, bearer, HttpError } from './_lib/http.js';
import { settings } from './_lib/env.js';
import { remove, update } from './_lib/db.js';
import { sameSecret } from './_lib/guard.js';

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
