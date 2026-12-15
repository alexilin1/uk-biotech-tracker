// Agent 1, part 2 (daily): read every detected board's public endpoint and
// keep the roles that could be UK student roles. Postings from an employer's
// own board are employer-confirmed by definition.
//
// Returns:
//   candidates  postings for agent 4 to check
//   index       every job on every board that answered, by company slug
//               ({ source, sourceJobId, title, applyUrl, sourceUrl, locations }),
//               so agents 3, 5 and 6 can look a role up on the employer's own board
//   boardsOk    "ats:token" of the boards that answered (agent 6 only expires
//               a posting for vanishing from a board that answered)

import { boardEndpoint, boardType, parseBoard, parseSmartRecruitersDetail } from './lib/ats.mjs';
import { classify } from './lib/rules.mjs';

export async function collectAts({ http, config, boards, log = () => {} }) {
  const candidates = [];
  const index = new Map();
  const boardsOk = new Set();
  const failed = [];
  for (const board of boards) {
    if (config.sources[board.ats]?.enabled === false) continue;
    const response = await http.get(boardEndpoint(board), { source: board.ats, type: boardType(board.ats), checkRobots: !config.sources[board.ats]?.ignoreRobots });
    if (!response.ok) { failed.push(`${board.ats}:${board.token} (${response.blockedByRobots ? 'robots.txt' : response.status || response.error})`); continue; }
    boardsOk.add(`${board.ats}:${board.token}`);
    const jobs = parseBoard(board, board.ats === 'teamtailor' ? response.body : response.data);
    const list = index.get(board.slug) || [];
    for (const job of jobs) {
      list.push({ source: board.ats, sourceJobId: job.sourceJobId, title: job.title, applyUrl: job.applyUrl, sourceUrl: job.sourceUrl, locations: job.locations });
      const posting = { ...job, source: board.ats, employer: board.name, companySlug: board.slug, employerConfirmed: true, board: `${board.ats}:${board.token}` };
      const first = classify(posting, config);
      if (first.verdict === 'not_student') continue;
      if (board.ats === 'smartrecruiters' && job.detailUrl) {
        const detail = await http.get(job.detailUrl, { source: board.ats, type: 'json', checkRobots: !config.sources[board.ats]?.ignoreRobots });
        if (detail.ok) posting.text = [posting.text, parseSmartRecruitersDetail(detail.data)].join('\n');
      }
      delete posting.detailUrl;
      candidates.push(posting);
    }
    index.set(board.slug, list);
  }
  log(`  ATS: ${boardsOk.size}/${boards.length} boards answered, ${[...index.values()].reduce((n, l) => n + l.length, 0)} jobs, ${candidates.length} possible student roles`);
  if (failed.length) log(`  ATS boards that failed: ${failed.slice(0, 15).join(', ')}${failed.length > 15 ? ' …' : ''}`);
  return { candidates, index, boardsOk, failed };
}
