// Opens one link the way a careful reader would and says what it found: whether
// it loads, where it ends up, and whether the page is parked, a "not found" page
// or an advert that says the job has gone. scripts/check-data.mjs uses it for
// every link in data.js and programmes.js.
//
//   import { inspectLink, siteOf } from './link-check.mjs';
//   const result = await inspectLink('https://example.com/');
//   // { url, status, finalUrl, crossSite, movedAway, parked, blocked, jobGone, notFound, closedText, reason }

import { execFile } from 'node:child_process';

// A plain client name: no project or personal details in requests to other sites.
export const USER_AGENT = 'Mozilla/5.0 (compatible; link-check/1.0)';
const TIMEOUT_MS = 20000;
const MAX_BODY = 512 * 1024;

// Two-part endings that are not a site on their own (example.co.uk is the site).
const SECOND_LEVEL = new Set(['co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk', 'nhs.uk', 'net.uk',
  'com.au', 'co.nz', 'co.jp', 'com.cn', 'com.br', 'co.in', 'com.sg', 'co.za', 'com.hk']);

// The site a host belongs to: jobs.gsk.com and www.gsk.com are both gsk.com.
export function siteOf(urlOrHost) {
  let host = urlOrHost;
  try {
    host = new URL(urlOrHost).hostname;
  } catch {
    // Already a host name.
  }
  const labels = host.toLowerCase().replace(/\.$/, '').split('.');
  const lastTwo = labels.slice(-2).join('.');
  return labels.length > 2 && SECOND_LEVEL.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo;
}

// Job boards and applicant systems that careers links normally hand over to.
const JOB_SYSTEMS = /(^|\.)(myworkdayjobs\.com|myworkdaysite\.com|greenhouse\.io|lever\.co|workable\.com|teamtailor\.com|smartrecruiters\.com|ashbyhq\.com|bamboohr\.com|recruitee\.com|personio\.(de|com)|pinpointhq\.com|applytojob\.com|jobvite\.com|icims\.com|successfactors\.(com|eu)|oraclecloud\.com|taleo\.net|eightfold\.ai|phenompeople\.com|avature\.net|hibob\.com|breezy\.hr|jobs\.ac\.uk|welcometothejungle\.com|occupop\.com|tal\.net|cezanneondemand\.com|webitrent\.com)$/i;
export const isJobSystem = url => {
  try {
    return JOB_SYSTEMS.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

// Domain-for-sale and parking pages.
const PARKED_TEXT = [
  /this domain (name )?(is|may be) for sale/i,
  /\bbuy this domain\b/i,
  /\bdomain (name )?(is )?parked\b/i,
  /\bparked (free|domain|by)\b/i,
  /the domain [\w.-]+ (is|may be) for sale/i,
  /\bthis (web ?)?page is parked\b/i,
  /\bthis domain has expired\b/i,
  /\bdomain (name )?(has )?expired\b.{0,80}\brenew/i,
  /\bmake an offer\b.{0,80}\bdomain\b/i,
];
const PARKED_HOSTS = /(^|\.)(sedoparking\.com|sedo\.com|parkingcrew\.net|bodis\.com|dan\.com|afternic\.com|hugedomains\.com|above\.com|parklogic\.com|undeveloped\.com|domainmarket\.com|buydomains\.com)$/i;
const PARKED_SCRIPTS = /(parkingcrew|sedoparking|bodis\.com|dsparking|parking\.godaddy|afternic)/i;

// Adverts that are still online but say the job has gone.
const JOB_GONE_TEXT = [
  /\b(job|position|vacancy|posting|role|advert|opportunity|requisition)s?\b[^.<]{0,40}\b(is|are|has|have|was) (no longer|not) (available|open|active|accepting|listed)/i,
  /\bno longer (available|accepting applications|open for applications|accepting candidates)\b/i,
  /\b(this|the) (job|position|vacancy|posting|role|advert)( posting)? (has )?(expired|closed|been filled|been removed|been closed)\b/i,
  /\bjob (not found|unavailable|is unavailable)\b/i,
  /\bthe (job|page) you are looking for (is|was|has|could|cannot|can't|does)/i,
];
// Pages that say applications are closed (worth comparing with applicationState).
const CLOSED_TEXT = /\bapplications? (for (this|the) (role|position|job|programme|placement) )?(are|is|have|has) (now )?closed\b|\b(is|are) (now )?closed for applications\b/i;
const NOT_FOUND_TITLE = /<title[^>]*>[^<]{0,120}\b(404|page not found|not found|page cannot be found|no longer exists)\b[^<]{0,120}<\/title>/i;
const NOT_FOUND_PATH = /(page-?not-?found|pagenotfound|\/404(\.html?)?)($|[/?#])/i;
// Bot checks served instead of the page (Incapsula, Cloudflare, Akamai, Imperva, DataDome,
// PerimeterX). The page wasn't seen, so the link can't be judged: like a 403.
const BOT_CHECK_TITLE = /<title[^>]*>\s*(just a moment\.\.\.|attention required! \| cloudflare|access denied|pardon our interruption|request rejected)\s*<\/title>/i;
const BOT_CHECK_SCRIPT = /_Incapsula_Resource|captcha-delivery\.com|px-captcha|cf_chl_opt/i;

const textOf = html => html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&#39;|&rsquo;|&#8217;/g, "'")
  .replace(/\s+/g, ' ');

async function readBody(response) {
  const type = response.headers.get('content-type') || '';
  if (!/html|xml|text/i.test(type) || !response.body) {
    response.body?.cancel();
    return '';
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  while (html.length < MAX_BODY) {
    const { done, value } = await reader.read();
    if (done) break;
    html += decoder.decode(value, { stream: true });
  }
  reader.cancel().catch(() => {});
  return html;
}

async function fetchOnce(url) {
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'accept-language': 'en-GB,en;q=0.8' },
    });
    const html = await readBody(response).catch(() => '');
    return { status: response.status, finalUrl: response.url || url, html };
  } catch (problem) {
    return { status: 0, finalUrl: url, html: '', reason: problem.cause?.code || problem.name || 'network error' };
  }
}

// A second opinion from curl (a different network stack) when fetch got no
// answer or a server error. Same plain client name. Skipped if curl is missing.
function curlStatus(url) {
  return new Promise(resolve => {
    execFile('curl', ['-sS', '-L', '-o', '/dev/null', '-m', String(TIMEOUT_MS / 1000), '-A', USER_AGENT, '-w', '%{http_code} %{url_effective}', url],
      { timeout: TIMEOUT_MS + 5000 }, (problem, stdout) => {
        const [code, effective] = (stdout || '').trim().split(' ');
        resolve(problem && !stdout ? null : { status: Number(code) || 0, finalUrl: effective || url });
      });
  });
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const pathOf = url => {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '';
  }
};

// An advert that now redirects to a job search, or to a page without its job number,
// has usually been taken down.
function redirectedAway(url, finalUrl) {
  if (!finalUrl || finalUrl === url) return false;
  const from = pathOf(url);
  const to = pathOf(finalUrl);
  if (/search|results/i.test(to) && !/search|results/i.test(from)) return true;
  const jobNumber = from.match(/\d{5,}/);
  return Boolean(jobNumber) && !to.includes(jobNumber[0]);
}

export async function inspectLink(url) {
  let result = await fetchOnce(url);
  // Busy servers and dropped connections get one more try.
  if (result.status === 0 || result.status >= 500) {
    await pause(2000);
    const again = await fetchOnce(url);
    if (again.status && (again.status < 500 || result.status === 0)) result = again;
  }
  if (result.status === 0 || result.status >= 500) {
    const curl = await curlStatus(url);
    if (curl && curl.status >= 200 && curl.status < 400) result = { ...curl, html: '', reason: undefined };
  }
  const { status, finalUrl, html, reason } = result;
  const finalHost = (() => {
    try {
      return new URL(finalUrl).hostname;
    } catch {
      return '';
    }
  })();
  const crossSite = Boolean(finalHost) && siteOf(finalHost) !== siteOf(url);
  const text = html ? textOf(html) : '';
  const loaded = status >= 200 && status < 400;
  // A challenge page is small and has no real title; protected sites load the same
  // scripts on their normal pages too.
  const titled = /<title[^>]*>\s*[^<\s][^<]*<\/title>/i.test(html);
  const blocked = loaded && (BOT_CHECK_TITLE.test(html) || (html.length < 8000 && !titled && BOT_CHECK_SCRIPT.test(html)));
  const parked = !blocked && (PARKED_HOSTS.test(finalHost) || PARKED_TEXT.some(pattern => pattern.test(text)) || (text.length < 3000 && PARKED_SCRIPTS.test(html)));
  const jobGone = blocked ? null : JOB_GONE_TEXT.find(pattern => pattern.test(text));
  return {
    url,
    status,
    finalUrl,
    crossSite,
    movedAway: redirectedAway(url, finalUrl),
    parked,
    blocked,
    jobGone: jobGone ? text.match(jobGone)[0] : '',
    closedText: !blocked && CLOSED_TEXT.test(text) ? text.match(CLOSED_TEXT)[0] : '',
    notFound: loaded && !blocked && (NOT_FOUND_TITLE.test(html) || (finalUrl !== url && NOT_FOUND_PATH.test(pathOf(finalUrl)))),
    reason,
  };
}
