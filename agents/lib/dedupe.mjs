// Agent 4, part 2: is this posting already known?
//
//   matchProgramme: a new advert for a programme already in programmes.js
//     (same employer, same type, similar name). The posting then carries the
//     programme's id and the site shows its dates and link on that programme
//     instead of adding a second card.
//   matchPosting: the same role found again through another source (an ATS
//     board and Reed, say). Employer + normalised title + cycle, plus a fuzzy
//     title match.

import { titleSimilarity, normaliseTitle, normaliseEmployer } from './text.mjs';

// The year a posting's round starts, when the advert lets us tell: the start
// date's year, else the year after a closing date in Sep–Dec, else the
// closing date's year. '' when nothing is stated.
export function cycleYear(posting) {
  const start = String(posting.startDate || posting.start_date || '').match(/20\d\d/);
  if (start) return start[0];
  const closes = posting.closesDate || posting.closes_date || '';
  if (/^20\d\d-\d\d/.test(closes)) {
    const year = Number(closes.slice(0, 4));
    return String(Number(closes.slice(5, 7)) >= 9 ? year + 1 : year);
  }
  return '';
}

const programmeYear = programme => (String(programme.cycle || '').match(/20\d\d/) || [''])[0];

export function matchProgramme(posting, programmes) {
  const slug = posting.companySlug || posting.company_slug;
  if (!slug) return null;
  let best = null;
  for (const programme of programmes) {
    if (programme.companySlug !== slug) continue;
    const similarity = Math.max(titleSimilarity(posting.title, programme.programmeName), titleSimilarity(posting.title, `${programme.function} ${programme.type}`));
    const sameType = posting.type && posting.type === programme.type;
    const ok = (sameType && similarity >= 0.45) || similarity >= 0.72;
    if (ok && (!best || similarity > best.similarity)) best = { programme, similarity };
  }
  if (!best) return null;
  const year = cycleYear(posting);
  return { id: best.programme.id, similarity: best.similarity, newCycle: Boolean(year && programmeYear(best.programme) && year !== programmeYear(best.programme)) };
}

export function sameEmployer(a, b) {
  const slugA = a.companySlug || a.company_slug;
  const slugB = b.companySlug || b.company_slug;
  if (slugA && slugB) return slugA === slugB;
  return normaliseEmployer(a.employer) === normaliseEmployer(b.employer);
}

// The best earlier posting for the same role from a different source (or a
// different job id), ignoring rejected ones.
export function matchPosting(posting, rows) {
  let best = null;
  const year = cycleYear(posting);
  for (const row of rows) {
    if (row.status === 'rejected' || row.status === 'duplicate') continue;
    if (row.source === posting.source && row.source_job_id === posting.sourceJobId) continue;
    if (!sameEmployer(posting, row)) continue;
    const rowYear = cycleYear(row);
    if (year && rowYear && year !== rowYear) continue;
    const exact = normaliseTitle(posting.title) === normaliseTitle(row.title);
    const similarity = exact ? 1 : titleSimilarity(posting.title, row.title);
    if (similarity >= 0.85 && (!best || similarity > best.similarity)) best = { row, similarity };
  }
  return best;
}

// The same role on the employer's own board (agent 1's index), for job-board
// finds (agent 3) and "Seen it on LinkedIn?" submissions (agent 5).
export function findOnBoard(title, jobs = [], threshold = 0.7) {
  let best = null;
  for (const job of jobs) {
    const similarity = titleSimilarity(title, job.title);
    if (similarity >= threshold && (!best || similarity > best.similarity)) best = { job, similarity };
  }
  return best;
}

// The same role among the student-role links on the employer's careers page.
export function findOnPage(title, links = [], threshold = 0.7) {
  return findOnBoard(title, links.map(link => ({ title: link.title, applyUrl: link.url, sourceUrl: link.url })), threshold);
}
