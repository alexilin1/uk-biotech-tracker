// Agent 1, part 1 (weekly): find each employer's public job board.
//
// For every data.js startup and programmes.js employer, fetch its careers
// page (careersUrl, careersHubUrl, then its website) politely and look for
// links to Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee or
// Teamtailor. A board counts only when its public endpoint answers. When a
// homepage has no board, follow one "careers"/"jobs" link on the same site.
// Writes agents/boards.json: the boards, and the employers with none (with
// why), which the careers-page collector (agent 2) then covers.

import { detectBoards, boardEndpoint, boardType } from './lib/ats.mjs';
import { employers } from './lib/sites.mjs';
import { decodeEntities } from './lib/text.mjs';

const CAREERS_LINK = /href\s*=\s*["']([^"'#]+)["'][^>]*>([^<]{0,80})</gi;
const CAREERS_WORDS = /\b(careers?|jobs|vacancies|join us|work with us|opportunities|join our team)\b/i;

function careersLinks(html, base) {
  const out = [];
  for (const [, href, text] of String(html || '').matchAll(CAREERS_LINK)) {
    if (!CAREERS_WORDS.test(`${href} ${decodeEntities(text)}`)) continue;
    try {
      const url = new URL(decodeEntities(href), base);
      if (url.hostname.replace(/^www\./, '') === new URL(base).hostname.replace(/^www\./, '') && /^https?:$/.test(url.protocol)) out.push(url.href.replace(/#.*$/, ''));
    } catch { /* not a URL */ }
  }
  return [...new Set(out)].slice(0, 2);
}

export async function detectAll({ http, config, list = employers(), log = () => {}, concurrency = 8 }) {
  const boards = [];
  const none = [];
  const queue = [...list];
  const validated = new Map();

  async function boardWorks(board) {
    const key = `${board.ats}:${board.token}`;
    if (!validated.has(key)) {
      validated.set(key, (async () => {
        if (config.sources[board.ats]?.enabled === false) return false;
        const response = await http.get(boardEndpoint(board), { source: board.ats, type: boardType(board.ats), useCache: false, checkRobots: !config.sources[board.ats]?.ignoreRobots });
        if (!response.ok) return false;
        if (board.ats === 'teamtailor') return /<rss|<channel/i.test(response.body || '');
        return response.data !== null && typeof response.data === 'object';
      })());
    }
    return validated.get(key);
  }

  async function one(employer) {
    const checked = [];
    let reason = employer.pages.length ? 'no job board linked' : 'no careers page or website on file';
    const tried = new Set();
    const pages = [...employer.pages];
    for (let i = 0; i < pages.length && i < 4; i += 1) {
      const url = pages[i];
      if (tried.has(url)) continue;
      tried.add(url);
      const response = await http.get(url, { source: 'careers_page' });
      checked.push(url);
      if (response.blockedByRobots) { reason = 'robots.txt disallows the careers page'; continue; }
      if (!response.ok) { reason = `careers page answered ${response.status || 'nothing'}`; continue; }
      const found = detectBoards(response.body, response.url || url);
      const working = [];
      for (const board of found) if (await boardWorks(board)) working.push(board);
      if (working.length) {
        for (const board of working) boards.push({ slug: employer.slug, name: employer.name, ...board, foundOn: url });
        return;
      }
      if (found.length) reason = `board link found (${found.map(b => b.ats).join(', ')}) but its public endpoint didn't answer`;
      else if (/myworkdayjobs\.com|successfactors|eightfold|taleo|icims|oraclecloud|phenom|avature|jobvite|tal\.net|smartrecruiters\.com\/oneclick/i.test(response.body || '')) reason = 'uses an ATS without a public feed (Workday, SuccessFactors, Eightfold, iCIMS, Taleo …)';
      // Follow a careers link from a homepage, once.
      if (pages.length < 4) for (const link of careersLinks(response.body, response.url || url)) if (!tried.has(link)) pages.push(link);
    }
    none.push({ slug: employer.slug, name: employer.name, kind: employer.kind, checked, reason, careersHub: employer.careersHub || '' });
  }

  async function worker() {
    while (queue.length) {
      const employer = queue.shift();
      try { await one(employer); } catch (error) { if (error.name === 'BlockedHostError') throw error; none.push({ slug: employer.slug, name: employer.name, kind: employer.kind, checked: [], reason: `error: ${error.message}`, careersHub: employer.careersHub || '' }); }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  log(`  boards: ${boards.length} for ${new Set(boards.map(b => b.slug)).size} employers; ${none.length} employers have none`);
  boards.sort((a, b) => a.slug.localeCompare(b.slug));
  none.sort((a, b) => a.slug.localeCompare(b.slug));
  return { generated: new Date().toISOString(), boards, none };
}
