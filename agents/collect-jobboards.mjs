// Agent 3 (daily): the Reed Jobseeker API and the Adzuna API, UK only, with
// the keyword searches in config.jobBoardSearches.
//
// DISCOVERY ONLY. Nothing found here goes live on its own: agent 4 must find
// the same role on the employer's own board or careers page first, and then
// the employer's link is what we publish. A role found only here goes to the
// admin queue, marked as such. We keep only the minimum (title, employer,
// location, dates, pay if stated, the link back), as both APIs' terms ask,
// and show their attribution wherever their link appears.
//
// Keys: REED_API_KEY, ADZUNA_APP_ID, ADZUNA_APP_KEY (GitHub Actions secrets).
// Without a key, that source is skipped and the run says so.

import { htmlToText, parseDate } from './lib/text.mjs';
import { classify } from './lib/rules.mjs';

const ukDate = value => (/^\d{2}\/\d{2}\/\d{4}$/.test(value || '') ? `${value.slice(6)}-${value.slice(3, 5)}-${value.slice(0, 2)}` : parseDate(value || ''));
const money = n => `£${Math.round(n).toLocaleString('en-GB')}`;

export function parseReed(data) {
  return (data?.results || []).map(job => ({
    source: 'reed', sourceJobId: String(job.jobId),
    employer: String(job.employerName || '').trim(),
    title: String(job.jobTitle || '').trim(),
    locations: [job.locationName].filter(Boolean),
    country: 'United Kingdom',
    text: htmlToText(job.jobDescription || ''),
    closesDate: ukDate(job.expirationDate),
    pay: job.minimumSalary ? (job.maximumSalary && job.maximumSalary !== job.minimumSalary ? `${money(job.minimumSalary)}–${money(job.maximumSalary)} a year` : `${money(job.minimumSalary)} a year`) : '',
    applyUrl: '', sourceUrl: job.jobUrl || `https://www.reed.co.uk/jobs/${job.jobId}`,
    employerConfirmed: false,
  }));
}

export function parseAdzuna(data) {
  return (data?.results || []).map(job => ({
    source: 'adzuna', sourceJobId: String(job.id),
    employer: String(job.company?.display_name || '').trim(),
    title: htmlToText(job.title || ''),
    locations: [job.location?.display_name].filter(Boolean),
    country: 'United Kingdom',
    text: htmlToText(job.description || ''),
    // Adzuna estimates salaries it isn't given; only stated ones are kept.
    pay: job.salary_is_predicted === '0' && job.salary_min ? (job.salary_max && job.salary_max !== job.salary_min ? `${money(job.salary_min)}–${money(job.salary_max)} a year` : `${money(job.salary_min)} a year`) : '',
    applyUrl: '', sourceUrl: job.redirect_url || '',
    employerConfirmed: false,
  }));
}

function splitSearch(search) {
  const phrase = (search.match(/"([^"]+)"/) || [])[1] || '';
  const rest = search.replace(/"[^"]*"/g, ' ').trim();
  return { phrase, rest };
}

export async function collectJobBoards({ http, config, env = process.env, log = () => {} }) {
  const found = new Map();
  const skipped = [];
  const reedKey = env.REED_API_KEY;
  const adzunaId = env.ADZUNA_APP_ID;
  const adzunaKey = env.ADZUNA_APP_KEY;

  if (config.sources.reed.enabled && reedKey) {
    const auth = `Basic ${Buffer.from(`${reedKey}:`).toString('base64')}`;
    for (const search of config.jobBoardSearches) {
      const url = `https://www.reed.co.uk/api/1.0/search?${new URLSearchParams({ keywords: search.replace(/"/g, ''), resultsToTake: String(config.sources.reed.resultsPerSearch) })}`;
      const response = await http.get(url, { source: 'reed', type: 'json', useCache: false, checkRobots: !config.sources.reed.ignoreRobots, headers: { authorization: auth } });
      if (response.ok) for (const job of parseReed(response.data)) found.set(`reed:${job.sourceJobId}`, job);
    }
  } else skipped.push(config.sources.reed.enabled ? 'Reed (no REED_API_KEY)' : 'Reed (switched off)');

  if (config.sources.adzuna.enabled && adzunaId && adzunaKey) {
    for (const search of config.jobBoardSearches) {
      const { phrase, rest } = splitSearch(search);
      const params = new URLSearchParams({ app_id: adzunaId, app_key: adzunaKey, results_per_page: String(config.sources.adzuna.resultsPerSearch), 'content-type': 'application/json' });
      if (phrase) params.set('what_phrase', phrase);
      if (rest) params.set('what', rest);
      const response = await http.get(`https://api.adzuna.com/v1/api/jobs/gb/search/1?${params}`, { source: 'adzuna', type: 'json', useCache: false, checkRobots: !config.sources.adzuna.ignoreRobots });
      if (response.ok) for (const job of parseAdzuna(response.data)) found.set(`adzuna:${job.sourceJobId}`, job);
    }
  } else skipped.push(config.sources.adzuna.enabled ? 'Adzuna (no ADZUNA_APP_ID / ADZUNA_APP_KEY)' : 'Adzuna (switched off)');

  const candidates = [...found.values()].filter(job => job.employer && classify(job, config).verdict !== 'not_student');
  log(`  job boards: ${found.size} results, ${candidates.length} possible student roles${skipped.length ? `; skipped ${skipped.join(', ')}` : ''}`);
  return { candidates, skipped };
}
