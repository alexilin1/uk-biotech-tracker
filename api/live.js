// GET /api/live: the live data the site layers over its static files: "open to
// interns" confirmations, outcome summaries (3+ approved reports), published
// events, site counts, the opt-in Outreach coach totals (30+ reports) and the
// placements the agents found (public_live_postings).
// Read from the public views only, cached for 5 minutes.

import { handler, send } from './_lib/http.js';
import { select } from './_lib/db.js';
import { COMPANIES } from './_lib/site-data.js';
import { estimate, typicalRaisedByStage } from '../model.js';
import { calibrationBands } from '../outcomes-model.js';

// Each company's internship chance from public data alone (without founders'
// answers), as the Method page shows it.
let chances = null;
function chanceOf(slug) {
  if (!chances) {
    const typical = typicalRaisedByStage(COMPANIES);
    chances = new Map(COMPANIES.map(company => [company.slug, estimate(company, typical).internChance]));
  }
  return chances.get(slug) ?? null;
}

// Predicted vs reported, by band: computed here so no company's own reports
// (below the 3-report threshold) ever leave the server.
async function calibration(approved) {
  if (approved < 30) return null;
  const reports = await select('outcome_reports', 'company_slug,outcome', { status: 'eq.approved' }, { limit: 20000 });
  return calibrationBands(reports, chanceOf);
}

export async function liveData() {
  const [openings, outcomes, events, stats, outreach, postings] = await Promise.all([
    select('public_intern_openings', '*', {}, { order: 'confirmed_at.desc', limit: 1000 }),
    select('public_outcome_summary', '*', {}, { limit: 1000 }),
    select('public_events', '*', {}, { order: 'start_date.asc', limit: 1000 }),
    select('public_stats', '*'),
    // Opt-in Outreach coach totals: empty until 30 approved reports carry them.
    select('public_outreach_results', '*', {}, { limit: 100 }).catch(() => []),
    // Placements the agents found and checked (or an admin approved).
    select('public_live_postings', '*', {}, { order: 'published_at.desc', limit: 500 }).catch(() => []),
  ]);
  const counts = stats?.[0] || {};
  return { generatedAt: new Date().toISOString(), openings, outcomes, events, stats: counts, calibration: await calibration(counts.approved_reports || 0), outreach, postings };
}

export default handler(['GET'], async (req, res) => {
  send(res, 200, await liveData(), { 'cache-control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' });
});
