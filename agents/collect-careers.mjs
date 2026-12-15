// Agent 2 (daily): careers pages of employers whose board isn't one of the
// public ATS feeds (Workday, SuccessFactors, Eightfold, custom sites).
//
// Fetch the careersHubUrl politely and compare a hash of its text with the
// last run. If robots.txt disallows it or it only renders with JavaScript,
// skip it and put it on the weekly "check by hand" list on the admin page.
// When the page changed, the links on it whose text reads like a student role
// become candidates (on the employer's own site, so employer-confirmed).

import { sha } from './lib/http.mjs';
import { htmlToText, decodeEntities } from './lib/text.mjs';
import { studentSignals } from './lib/rules.mjs';

const NEEDS_JS = /enable javascript|requires javascript|you need to enable javascript|<noscript>[^<]*javascript|myworkdayjobs\.com\/wday|id=["'](root|app|__next)["']\s*>\s*<\/div>/i;

// Plural or generic link text is a section of the site, not a role.
const CATEGORY = /\b(internships|placements|opportunities|programmes|programs|schemes|toolkit|page|students and graduates|early careers|find out more|learn more|read more|apply now|explore|discover)\b|^(our |the )?(internship|placement|work experience|industrial placement|year in industry|summer internship)s?\.?$/i;

export function studentLinks(html, base, config) {
  const links = [];
  for (const [, href, inner] of String(html || '').matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]{0,400}?)<\/a>/gi)) {
    const title = htmlToText(inner).replace(/\s+/g, ' ').trim();
    if (title.length < 6 || title.length > 140) continue;
    const signals = studentSignals({ title, text: '' }, config);
    if (!signals.inTitle.length || signals.excluded.length) continue;
    // A section of the site ("Internships", "Industry placements", "Work
    // experience toolkit"), not one role.
    if (CATEGORY.test(title)) continue;
    let url;
    try { url = new URL(decodeEntities(href), base); } catch { continue; }
    if (!/^https?:$/.test(url.protocol)) continue;
    if (url.href.replace(/[#?].*$/, '').replace(/\/$/, '') === String(base).replace(/[#?].*$/, '').replace(/\/$/, '')) continue;
    links.push({ title, url: url.href });
  }
  const seen = new Set();
  return links.filter(link => !seen.has(link.url) && seen.add(link.url));
}

export async function collectCareers({ http, config, none, state, log = () => {} }) {
  const candidates = [];
  const checkByHand = [];
  const pages = {}; // slug -> { url, text } for agents 3 and 5 to search
  const targets = none.filter(employer => employer.careersHub).slice(0, config.caps.maxCareersPagesPerRun);
  let changed = 0;
  for (const employer of targets) {
    const url = employer.careersHub;
    const response = await http.get(url, { source: 'careers_page' });
    if (response.blockedByRobots) { checkByHand.push({ slug: employer.slug, name: employer.name, url, reason: 'robots.txt disallows automated access' }); continue; }
    if (!response.ok) { checkByHand.push({ slug: employer.slug, name: employer.name, url, reason: `page answered ${response.status || response.error || 'nothing'}` }); continue; }
    const text = htmlToText(response.body);
    if (text.length < 400 || NEEDS_JS.test(response.body)) {
      checkByHand.push({ slug: employer.slug, name: employer.name, url, reason: 'needs JavaScript to show its jobs' });
      continue;
    }
    pages[employer.slug] = { url: response.url || url, html: response.body, text };
    const hash = sha(text);
    const before = state.pageHashes?.[url];
    state.pageHashes = { ...(state.pageHashes || {}), [url]: hash };
    // Links are read every day, changed or not: verify.mjs skips postings
    // whose content hasn't changed, and the page itself comes from the cache.
    const isChanged = !response.notModified && before !== hash;
    if (isChanged) changed += 1;
    const links = studentLinks(response.body, response.url || url, config);
    for (const link of links) {
      candidates.push({
        source: 'careers_page', sourceJobId: `${employer.slug}:${sha(link.url).slice(0, 16)}`,
        employer: employer.name, companySlug: employer.slug, title: link.title, locations: [], text: '',
        applyUrl: link.url, sourceUrl: link.url, employerConfirmed: true, needsPage: true,
      });
    }
    if (isChanged && before && !links.length) checkByHand.push({ slug: employer.slug, name: employer.name, url, reason: 'page changed, but no student role link found on it' });
  }
  // Employers with no board and no careers hub: on the list too, so a person can look.
  for (const employer of none.filter(e => !e.careersHub && e.kind === 'programme')) checkByHand.push({ slug: employer.slug, name: employer.name, url: employer.checked[0] || '', reason: employer.reason });
  log(`  careers pages: ${targets.length} checked, ${changed} changed, ${candidates.length} student-role links, ${checkByHand.length} to check by hand`);
  return { candidates, checkByHand, pages };
}
