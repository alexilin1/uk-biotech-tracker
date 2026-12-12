// GET /api/live: the live data the site layers over its static files: "open to
// interns" confirmations, outcome summaries (3+ approved reports), published
// events and site counts. Read from the public views only, cached for 5 minutes.

import { handler, send } from './_lib/http.js';
import { select } from './_lib/db.js';

export async function liveData() {
  const [openings, outcomes, events, stats] = await Promise.all([
    select('public_intern_openings', '*', {}, { order: 'confirmed_at.desc', limit: 1000 }),
    select('public_outcome_summary', '*', {}, { limit: 1000 }),
    select('public_events', '*', {}, { order: 'start_date.asc', limit: 1000 }),
    select('public_stats', '*'),
  ]);
  return { generatedAt: new Date().toISOString(), openings, outcomes, events, stats: stats?.[0] || {} };
}

export default handler(['GET'], async (req, res) => {
  send(res, 200, await liveData(), { 'cache-control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' });
});
