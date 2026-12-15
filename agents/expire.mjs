// Agent 6 (daily, last): freshness.
//
// Re-check every live posting (auto_published or approved) and mark it
// expired when its closing date has passed, it vanished from a board that
// answered today, its page answers 404/410, or the page says it's closed.
// Expired postings are kept (with expired_at) so next year's expected window
// can be worked out from them. Everything checked gets last_checked.
// Queued postings whose closing date has passed are expired too, so the
// admin queue doesn't fill with dead adverts.

import { htmlToText } from './lib/text.mjs';
import { closedNotice } from './lib/rules.mjs';

const ATS_SOURCES = new Set(['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee', 'teamtailor']);

export async function expirePostings({ rows, http, config, atsIndex = new Map(), boardsOk = new Set(), boards = [], now = new Date().toISOString(), log = () => {} }) {
  const today = now.slice(0, 10);
  const results = [];
  const counts = { checked: 0, expired: 0, pagesFetched: 0 };
  const boardOf = new Map(boards.map(board => [`${board.slug}:${board.ats}`, `${board.ats}:${board.token}`]));
  const expire = (row, why) => {
    counts.expired += 1;
    results.push({ action: 'update', note: `expired: ${why}`, before: row, row: { id: row.id, status: 'expired', expired_at: now, last_checked: now, review_note: `Expired: ${why}`.slice(0, 300) } });
  };

  for (const row of rows) {
    if (row.status === 'queued' && row.closes_date && row.closes_date < today) { expire(row, 'closing date passed'); continue; }
    if (!['auto_published', 'approved'].includes(row.status)) continue;
    counts.checked += 1;
    if (row.closes_date && row.closes_date < today) { expire(row, 'closing date passed'); continue; }

    if (ATS_SOURCES.has(row.source)) {
      const board = boardOf.get(`${row.company_slug}:${row.source}`);
      if (board && boardsOk.has(board)) {
        const listed = (atsIndex.get(row.company_slug) || []).some(job => job.sourceJobId === row.source_job_id);
        if (!listed) { expire(row, 'no longer on the employer\'s job board'); continue; }
        results.push({ action: 'update', note: 'still listed', before: row, row: { id: row.id, last_checked: now, last_seen: now } });
        continue;
      }
    }
    // Careers pages, submissions and boards that didn't answer: check the page itself.
    const url = row.source_url || row.apply_url;
    if (!url || counts.pagesFetched >= config.caps.maxExpiryChecksPerRun) continue;
    counts.pagesFetched += 1;
    const response = await http.get(url, { source: row.source === 'submission' ? 'careers_page' : row.source });
    if (response.blockedByRobots) continue;
    if (response.status === 404 || response.status === 410) { expire(row, `page answered ${response.status}`); continue; }
    if (!response.ok) continue; // A failed check is not proof it's gone; try again tomorrow.
    const closed = closedNotice(htmlToText(response.body), config);
    if (closed) { expire(row, `page says "${closed}"`); continue; }
    results.push({ action: 'update', note: 'page still live', before: row, row: { id: row.id, last_checked: now } });
  }
  log(`  expiry: ${counts.checked} live postings checked, ${counts.expired} expired`);
  return { results, counts };
}
