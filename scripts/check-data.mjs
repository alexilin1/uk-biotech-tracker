#!/usr/bin/env node
// Checks data.js and programmes.js and prints a report. Exits with 1 when something needs fixing.
//
//   node scripts/check-data.mjs                  everything, including links
//   node scripts/check-data.mjs --no-links       fields and duplicates only (no network)
//   node scripts/check-data.mjs --report out.md  also write the report as Markdown
//
// Checks:
//   1. Required fields are present and well-formed (dates, field and stage values, URLs).
//      Every website, LinkedIn and careers link has its source, and LinkedIn links are
//      LinkedIn company pages.
//   2. No two companies share a slug, a name or a website domain (a shared domain
//      usually means one of them was matched to the wrong site).
//   3. Links (scripts/link-check.mjs opens each one with a plain GET):
//      - every company sourceUrl, moreSources, website, websiteSource, linkedinSource,
//        careersUrl and careersSource, and every programme applyUrl, sourceUrl,
//        moreSources, careersHubUrl and careersHubSource;
//      - problems: dead links (4xx, 5xx, DNS failure), parked or for-sale domains,
//        "page not found" pages, adverts that say the job has gone or that now
//        redirect to a job search, and websites that redirect to another site
//        (unless the company's statusNote names that site);
//      - worth a look: other links that redirect to another site, careers pages
//        that say no jobs are open, programme pages that say applications are
//        closed while the site shows the programme as open, sites that refuse
//        automated visits (403, 429, bot checks), and adverts marked sourceRemoved
//        that load again.
//      LinkedIn pages refuse automated visits, so only their address format is checked.
//   4. With COMPANIES_HOUSE_API_KEY set, every company with a companyNumber is "active"
//      on Companies House. The key is read from the environment only (a repository
//      secret in the weekly GitHub Action) and never printed.
//   5. Programmes (programmes.js): required fields and allowed values, dates in the
//      right format, closesDate not before opensDate, lastVerified within 60 days
//      and not before sourceRemoved,
//      the application cycle not already over, and an early-careers page
//      (careersHubUrl) with its source for every employer.
//   6. Events (data/events.json): required fields, known types, dates in order, a
//      reason for the "student-friendly" label, known company slugs, unique ids; past
//      events are reported as worth a look (the site hides them automatically). Their
//      sourceUrl and registrationUrl are link-checked with everything else.

import { readFileSync, writeFileSync } from 'node:fs';
import { COMPANIES } from '../data.js';
import { FIELDS } from '../model.js';
import { PROGRAMMES, PROGRAMME_SECTORS, PROGRAMME_TYPES, PROGRAMME_FUNCTIONS } from '../programmes.js';
import { programmeStatus } from '../programmes-model.js';
import { inspectLink, isJobSystem, siteOf } from './link-check.mjs';
import { EVENT_TYPES } from '../events-model.js';

const EVENTS = JSON.parse(readFileSync(new URL('../data/events.json', import.meta.url), 'utf8')).events;

const args = process.argv.slice(2);
// --today YYYY-MM-DD checks dates as if it were that day (used by the tests).
const todayArg = args.includes('--today') ? args[args.indexOf('--today') + 1] : null;
const TODAY = todayArg ? new Date(`${todayArg}T00:00:00Z`) : new Date();
const checkLinks = !args.includes('--no-links');
const reportPath = args.includes('--report') ? args[args.indexOf('--report') + 1] : null;

const STAGES = ['Pre-seed', 'Seed', 'Series A', 'Grant', 'Early'];
const REQUIRED = ['name', 'slug', 'description', 'field', 'stage', 'sourceUrl', 'lastVerified', 'dateAdded'];
const LINK_FIELDS = ['sourceUrl', 'website', 'websiteSource', 'linkedin', 'linkedinSource', 'careersUrl', 'careersSource'];
const TIMEOUT_MS = 20000;
const CONCURRENCY = 12;
const PER_HOST = 2;
const LINKEDIN_PAGE = /^https:\/\/(www\.|[a-z]{2}\.)?linkedin\.com\/(company|school|showcase)\/[^/?#]+\/?$/i;
const isLinkedIn = url => /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\//i.test(url);

// Each problem goes under a heading in the report. Errors must be fixed (the check
// fails); warnings are worth a look (reported, but the check still passes).
const GROUPS = {
  data: 'Data',
  dead: 'Dead links (4xx, 5xx or no answer)',
  parked: 'Parked or for-sale domains',
  gone: 'Pages that say the page or job has gone',
  redirect: 'Redirects to another site',
  closed: 'Pages that say applications are closed',
  refused: 'Refused automated visits',
  back: 'Taken-down adverts that load again',
};
const errors = [];
const warnings = [];
const label = company => `**${company?.name ?? 'data.js'}**`;
const error = (company, message, group = 'data') => errors.push({ group, text: `${label(company)}: ${message}` });
const warn = (company, message, group = 'data') => warnings.push({ group, text: `${label(company)}: ${message}` });

const isIsoDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value));
const isUrl = value => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

/* ---------- 1. Required fields ---------- */

function checkFields(company) {
  for (const key of REQUIRED) {
    if (typeof company[key] !== 'string' || !company[key].trim()) error(company, `missing \`${key}\``);
  }
  if (company.slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(company.slug)) error(company, `slug \`${company.slug}\` should be lower-case words joined by hyphens`);
  if (company.field && !FIELDS[company.field]) error(company, `unknown field \`${company.field}\``);
  if (company.stage && !STAGES.includes(company.stage)) error(company, `unknown stage \`${company.stage}\``);
  for (const key of ['lastVerified', 'dateAdded']) {
    if (company[key] && !isIsoDate(company[key])) error(company, `\`${key}\` should be YYYY-MM-DD, not \`${company[key]}\``);
  }
  if (company.roundDate && !/^\d{4}(-\d{2})?$/.test(company.roundDate)) error(company, `\`roundDate\` should be YYYY-MM or YYYY`);
  for (const key of LINK_FIELDS) {
    if (company[key] && !isUrl(company[key])) error(company, `\`${key}\` is not a web address`);
  }
  for (const [link, source] of [['website', 'websiteSource'], ['linkedin', 'linkedinSource'], ['careersUrl', 'careersSource']]) {
    if (company[link] && !company[source]) error(company, `\`${link}\` needs \`${source}\`: every link needs a public source`);
  }
  if (company.linkedin && !LINKEDIN_PAGE.test(company.linkedin)) error(company, '`linkedin` should be a LinkedIn company page (https://www.linkedin.com/company/…)');
  if (company.website && isLinkedIn(company.website)) error(company, '`website` is a LinkedIn page: put it in `linkedin`');
  if (company.moreSources && !Array.isArray(company.moreSources)) error(company, '`moreSources` should be a list');
  if (isIsoDate(company.lastVerified)) {
    const ageDays = (Date.now() - Date.parse(company.lastVerified)) / 86400000;
    if (ageDays > 365) warn(company, `last verified ${company.lastVerified}, over a year ago`);
  }
}

/* ---------- 2. Duplicates ---------- */

const normaliseName = name => name.toLowerCase()
  .replace(/\b(ltd|limited|plc|the)\b/g, '')
  .replace(/[^a-z0-9]/g, '');

const domain = url => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

// Skill tags (scripts/tag-skills.mjs) must come from data/skill-keywords.json.
const SKILL_KEYS = Object.keys(JSON.parse(readFileSync(new URL('../data/skill-keywords.json', import.meta.url), 'utf8')).skills);
function checkSkills(owner, skills) {
  if (skills === undefined) return;
  if (!Array.isArray(skills) || skills.some(skill => !SKILL_KEYS.includes(skill))) error(owner, '`skills` should be a list of keys from data/skill-keywords.json: run `node scripts/tag-skills.mjs`');
}

function checkDuplicates(companies) {
  for (const company of companies) checkSkills(company, company.skills);
  const seen = { slug: new Map(), name: new Map(), domain: new Map() };
  for (const company of companies) {
    const keys = { slug: company.slug, name: normaliseName(company.name || ''), domain: company.website ? domain(company.website) : '' };
    for (const [kind, key] of Object.entries(keys)) {
      if (!key) continue;
      const other = seen[kind].get(key);
      if (other) error(company, `same ${kind} as ${other.name} (\`${key}\`)${kind === 'domain' ? ': one of them is probably the wrong match' : ''}`);
      else seen[kind].set(key, company);
    }
  }
}

/* ---------- 3. Links ---------- */

const hostOf = url => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

// Runs fn over items, a few at a time and at most PER_HOST at once on any one site,
// so a site with many links (a grant database, a job board) isn't hammered.
async function inBatches(items, fn, size = CONCURRENCY, perHost = Infinity, hostKey = () => '') {
  const results = new Array(items.length);
  const waiting = items.map((item, index) => index);
  const busy = new Map();
  await Promise.all(Array.from({ length: size }, async () => {
    while (waiting.length) {
      const at = waiting.findIndex(index => (busy.get(hostKey(items[index])) || 0) < perHost);
      if (at === -1) {
        await new Promise(resolve => setTimeout(resolve, 100));
        continue;
      }
      const [index] = waiting.splice(at, 1);
      const host = hostKey(items[index]);
      busy.set(host, (busy.get(host) || 0) + 1);
      try {
        results[index] = await fn(items[index]);
      } finally {
        busy.set(host, busy.get(host) - 1);
      }
    }
  }));
  return results;
}

// Every link worth opening, with what kind of link it is: that decides how it is judged.
//   website   a company's own site          advert    a programme's live advert
//   careers   a company's careers page      hub       an employer's early-careers page
//   source    any page cited as a source    removed   an advert marked sourceRemoved
function collectLinks(companies, programmes, events = []) {
  const links = [];
  let linkedin = 0;
  for (const company of companies) {
    for (const key of LINK_FIELDS) {
      const url = company[key];
      if (!url) continue;
      // LinkedIn refuses automated visits (HTTP 999); its address format is checked above.
      if (isLinkedIn(url)) {
        linkedin += 1;
        continue;
      }
      const kind = key === 'website' ? 'website' : key === 'careersUrl' ? 'careers' : 'source';
      links.push({ owner: company, key, url, kind, note: company.statusNote || '' });
    }
    for (const url of company.moreSources || []) links.push({ owner: company, key: 'moreSources', url, kind: 'source' });
  }
  for (const programme of programmes) {
    const owner = { name: programmeName(programme) };
    // A taken-down advert is opened only to see whether it has come back.
    if (programme.sourceUrl) links.push({ owner, key: 'sourceUrl', url: programme.sourceUrl, kind: programme.sourceRemoved ? 'removed' : 'advert', programme });
    // An applyUrl that differs from the advert is a careers page or application portal.
    if (programme.applyUrl && programme.applyUrl !== programme.sourceUrl) links.push({ owner, key: 'applyUrl', url: programme.applyUrl, kind: 'source' });
    for (const url of programme.moreSources || []) links.push({ owner, key: 'moreSources', url, kind: 'source' });
    // One early-careers page serves every programme of an employer: report it once.
    const employer = { name: `${programme.company} (early-careers page)` };
    if (programme.careersHubUrl) links.push({ owner: employer, key: 'careersHubUrl', url: programme.careersHubUrl, kind: 'hub' });
    if (programme.careersHubSource && programme.careersHubSource !== programme.careersHubUrl) {
      links.push({ owner: employer, key: 'careersHubSource', url: programme.careersHubSource, kind: 'source' });
    }
  }
  for (const event of events) {
    const owner = { name: `Event: ${event.title}` };
    if (event.sourceUrl) links.push({ owner, key: 'sourceUrl', url: event.sourceUrl, kind: 'source' });
    if (event.registrationUrl && event.registrationUrl !== event.sourceUrl) links.push({ owner, key: 'registrationUrl', url: event.registrationUrl, kind: 'source' });
  }
  return { links, linkedin };
}

// Turns what one link check found into report entries. Returns the problem found, if any.
function judge(link, result) {
  const where = `\`${link.key}\` ${link.url}`;
  const { status } = result;
  if (link.kind === 'removed') {
    const fine = status >= 200 && status < 300 && !result.notFound && !result.jobGone && !result.movedAway && !result.blocked && !result.parked;
    if (fine) warn(link.owner, `${where} was marked taken down on ${link.programme.sourceRemoved} but loads again: if the advert is back, remove \`sourceRemoved\``, 'back');
    return fine ? 'back' : null;
  }
  if (status === 0) {
    error(link.owner, `${where} does not load (${result.reason || 'no answer'})`, 'dead');
    return 'dead';
  }
  if ([401, 403, 429, 999].includes(status) || result.blocked) {
    warn(link.owner, `${where} refused an automated visit (${result.blocked ? 'a bot check' : `HTTP ${status}`}): check it by hand`, 'refused');
    return 'refused';
  }
  if (status >= 400) {
    error(link.owner, `${where} does not load (HTTP ${status})`, 'dead');
    return 'dead';
  }
  if (result.parked) {
    error(link.owner, `${where} looks like a parked or for-sale domain${result.finalUrl !== link.url ? ` (${result.finalUrl})` : ''}`, 'parked');
    return 'parked';
  }
  if (result.notFound) {
    error(link.owner, `${where} shows a "page not found" page${result.finalUrl !== link.url ? ` (${result.finalUrl})` : ''}`, 'gone');
    return 'gone';
  }
  if (link.kind === 'advert' && result.jobGone) {
    error(link.owner, `${where} says "${result.jobGone}": mark the record \`sourceRemoved\` (see README)`, 'gone');
    return 'gone';
  }
  if (link.kind === 'advert' && result.movedAway && !result.crossSite) {
    error(link.owner, `${where} now redirects to ${result.finalUrl}, so the advert has probably been taken down`, 'gone');
    return 'gone';
  }
  if (link.kind === 'careers' && result.jobGone) warn(link.owner, `${where} says "${result.jobGone}"`, 'gone');
  if (link.kind === 'advert' && result.closedText && link.programme.applicationState !== 'closed') {
    const shown = programmeStatus(link.programme, TODAY);
    if (shown.group === 'open' || shown.group === 'closing') {
      warn(link.owner, `${where} says "${result.closedText}", but the site shows it as ${shown.label.toLowerCase()}: check \`applicationState\``, 'closed');
    }
  }
  if (result.crossSite && !isJobSystem(result.finalUrl)) {
    const target = siteOf(result.finalUrl);
    // A statusNote that names the new site ("…redirects to steadystate.bio") explains it.
    if (link.note && link.note.toLowerCase().includes(target)) return null;
    if (link.kind === 'website') {
      error(link.owner, `${where} redirects to another site, ${result.finalUrl}: renamed, acquired or the wrong match? Update \`website\` or explain it in \`statusNote\``, 'redirect');
    } else {
      warn(link.owner, `${where} redirects to another site, ${result.finalUrl}`, 'redirect');
    }
    return 'redirect';
  }
  return null;
}

async function checkAllLinks(companies, programmes, events) {
  const { links, linkedin } = collectLinks(companies, programmes, events);
  // Each address is opened once, however many records share it.
  const unique = [...new Set(links.map(link => link.url))];
  const index = new Map(unique.map((url, i) => [url, i]));
  const results = await inBatches(unique, inspectLink, CONCURRENCY, PER_HOST, hostOf);
  const found = {};
  const seen = new Set();
  for (const link of links) {
    // The same employer page under several programmes, or the same source under one
    // company twice, is reported once.
    const key = `${link.owner.name}|${link.key}|${link.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const problem = judge(link, results[index.get(link.url)]);
    if (problem) found[problem] = (found[problem] || 0) + 1;
  }
  return { checked: unique.length, linkedin, found };
}

/* ---------- 5. Programmes ---------- */

const PROGRAMME_REQUIRED = ['id', 'company', 'companySlug', 'companySector', 'programmeName', 'type', 'function', 'cycle', 'dateStatus', 'applyUrl', 'sourceUrl', 'lastVerified'];
const PROGRAMME_LINKS = ['applyUrl', 'sourceUrl', 'careersHubUrl', 'careersHubSource'];
const DATE_STATUSES = ['confirmed', 'expected', 'rolling', 'unknown'];
const YEAR_GROUPS = ['first', 'second', 'penultimate', 'final', 'graduate'];
const VERIFIED_MAX_DAYS = 60;
const programmeName = programme => `${programme.company || '?'}: ${programme.programmeName || programme.id || '?'}`;
const isProgrammeDate = value => /^\d{4}-\d{2}(-\d{2})?$/.test(value) && !Number.isNaN(Date.parse(value.length === 7 ? `${value}-01` : value));
const isMonth = value => /^\d{4}-\d{2}$/.test(value || '');

// The last moment a date can mean: the end of the month for "YYYY-MM".
function dateEdge(value, edge) {
  if (!value) return null;
  if (value.length === 7) {
    const [year, month] = value.split('-').map(Number);
    return edge === 'end' ? Date.UTC(year, month, 0) : Date.UTC(year, month - 1, 1);
  }
  return Date.parse(`${value}T00:00:00Z`);
}

// When a cycle is over: "Summer 2027" or "Spring 2027" after 30 September 2027;
// "Placement 2027–28" after 30 September 2028. Cycles with no year aren't judged.
function cycleEnd(cycle) {
  const range = cycle.match(/(\d{4})\s*[–-]\s*(\d{2,4})/);
  let year = null;
  if (range) year = range[2].length === 2 ? Number(range[1].slice(0, 2) + range[2]) : Number(range[2]);
  else if (cycle.match(/\d{4}/)) year = Math.max(...cycle.match(/\d{4}/g).map(Number));
  return year ? Date.UTC(year, 8, 30) : null;
}

function checkProgramme(programme) {
  const owner = { name: programmeName(programme) };
  for (const key of PROGRAMME_REQUIRED) {
    if (typeof programme[key] !== 'string' || !programme[key].trim()) error(owner, `missing \`${key}\``);
  }
  checkSkills(owner, programme.skills);
  if (programme.id && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(programme.id)) error(owner, `id \`${programme.id}\` should be lower-case words joined by hyphens`);
  if (programme.companySector && !PROGRAMME_SECTORS.includes(programme.companySector)) error(owner, `unknown companySector \`${programme.companySector}\``);
  if (programme.type && !PROGRAMME_TYPES.includes(programme.type)) error(owner, `unknown type \`${programme.type}\``);
  if (programme.function && !PROGRAMME_FUNCTIONS.includes(programme.function)) error(owner, `unknown function \`${programme.function}\``);
  if (programme.dateStatus && !DATE_STATUSES.includes(programme.dateStatus)) error(owner, `unknown dateStatus \`${programme.dateStatus}\``);
  if (!Array.isArray(programme.locations)) error(owner, '`locations` should be a list');
  if (!Array.isArray(programme.applicationSteps)) error(owner, '`applicationSteps` should be a list');
  if (!Array.isArray(programme.moreSources)) error(owner, '`moreSources` should be a list');
  const years = programme.eligibility?.yearGroups;
  if (!Array.isArray(years) || years.some(year => !YEAR_GROUPS.includes(year))) error(owner, `\`eligibility.yearGroups\` should use ${YEAR_GROUPS.join(', ')}`);
  if (!['required', 'not required', 'not stated'].includes(programme.eligibility?.placementDegree)) error(owner, '`eligibility.placementDegree` should be required, not required or not stated');
  if (!['yes', 'no', 'not stated'].includes(programme.internationalEligible)) error(owner, '`internationalEligible` should be yes, no or not stated');
  for (const key of PROGRAMME_LINKS) {
    if (programme[key] && !isUrl(programme[key])) error(owner, `\`${key}\` is not a web address`);
  }
  if (!programme.careersHubUrl) warn(owner, `no early-careers page: add ${programme.companySlug || 'the employer'} to CAREERS_HUBS in programmes.js`);
  else if (!programme.careersHubSource) error(owner, '`careersHubUrl` needs `careersHubSource`: every link needs a public source');
  for (const key of ['opensDate', 'closesDate']) {
    if (programme[key] && !isProgrammeDate(programme[key])) error(owner, `\`${key}\` should be YYYY-MM-DD or YYYY-MM, not \`${programme[key]}\``);
  }
  // Dates must match how sure we are of them.
  if (programme.dateStatus === 'confirmed' && !programme.opensDate && !programme.closesDate && programme.applicationState !== 'closed') {
    error(owner, '`dateStatus` is confirmed but there is no opensDate or closesDate');
  }
  // expectedWindow: this round's window for an "expected" programme, otherwise the next round's.
  const window = programme.expectedWindow;
  if (programme.dateStatus === 'expected') {
    if (!window || (!window.opens && !window.closes) || !window.basis) error(owner, 'expected dates need `expectedWindow` with opens or closes, and a basis');
    if (programme.opensDate || programme.closesDate) error(owner, 'expected programmes keep their dates in `expectedWindow`, not opensDate/closesDate');
  } else if (window && ((!window.opens && !window.closes) || !window.basis)) {
    error(owner, 'a next-round `expectedWindow` needs opens or closes, and a basis');
  }
  if (window) {
    for (const key of ['opens', 'closes']) if (window[key] && !isMonth(window[key])) error(owner, `\`expectedWindow.${key}\` should be YYYY-MM`);
    if (window.opens && window.closes && window.opens > window.closes) error(owner, '`expectedWindow` opens after it closes');
    const own = programme.dateStatus === 'expected' ? null : (programme.opensDate || programme.closesDate);
    const next = window.opens || window.closes;
    if (own && next && next <= own.slice(0, 7)) error(owner, 'a next-round `expectedWindow` should come after this round\'s dates');
  }
  const opens = dateEdge(programme.opensDate, 'start');
  const closes = dateEdge(programme.closesDate, 'end');
  if (opens != null && closes != null && closes < opens) error(owner, `closesDate ${programme.closesDate} is before opensDate ${programme.opensDate}`);
  if (programme.sourceRemoved && !isIsoDate(programme.sourceRemoved)) error(owner, '`sourceRemoved` should be YYYY-MM-DD');
  else if (programme.sourceRemoved && isIsoDate(programme.lastVerified) && programme.sourceRemoved > programme.lastVerified) {
    error(owner, `\`sourceRemoved\` ${programme.sourceRemoved} is after \`lastVerified\` ${programme.lastVerified}: the check that found the advert gone is the latest check`);
  }
  if (programme.lastVerified && !isIsoDate(programme.lastVerified)) error(owner, `\`lastVerified\` should be YYYY-MM-DD`);
  else if (programme.lastVerified) {
    const age = Math.floor((TODAY - Date.parse(`${programme.lastVerified}T00:00:00Z`)) / 86400000);
    if (age > VERIFIED_MAX_DAYS) warn(owner, `last verified ${programme.lastVerified}, ${age} days ago (check again every ${VERIFIED_MAX_DAYS} days)`);
  }
  const end = programme.cycle ? cycleEnd(programme.cycle) : null;
  if (end != null && end < TODAY) warn(owner, `cycle "${programme.cycle}" is over: update the record for the next cycle (see README)`);
}

function checkProgrammes(programmes) {
  const ids = new Map();
  for (const programme of programmes) {
    checkProgramme(programme);
    if (ids.has(programme.id)) error({ name: programmeName(programme) }, `same id as ${programmeName(ids.get(programme.id))}`);
    else ids.set(programme.id, programme);
  }
}

/* ---------- 4. Companies House ---------- */

async function checkCompaniesHouse(companies, key) {
  const auth = `Basic ${Buffer.from(`${key}:`).toString('base64')}`;
  const withNumber = companies.filter(company => company.companyNumber);
  let inactive = 0;
  // The API allows 600 requests per 5 minutes; 4 at a time stays well inside that.
  await inBatches(withNumber, async company => {
    const url = `https://api.company-information.service.gov.uk/company/${encodeURIComponent(company.companyNumber)}`;
    try {
      const response = await fetch(url, { headers: { authorization: auth }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status === 401) throw new Error('the API key was refused');
      if (response.status === 404) {
        error(company, `Companies House has no company ${company.companyNumber}`);
        return;
      }
      if (!response.ok) {
        warn(company, `Companies House lookup failed (HTTP ${response.status})`);
        return;
      }
      const record = await response.json();
      if (record.company_status !== 'active') {
        inactive += 1;
        error(company, `Companies House status is "${record.company_status}", not "active" (${company.companyNumber})`);
      }
    } catch (problem) {
      if (problem.message === 'the API key was refused') throw problem;
      warn(company, `Companies House lookup failed (${problem.message})`);
    }
  }, 4);
  return { checked: withNumber.length, inactive };
}

/* ---------- Report ---------- */

// One section per group, in the order of GROUPS, each with its own count.
function grouped(items) {
  if (!items.length) return '- None';
  return Object.entries(GROUPS)
    .map(([group, heading]) => {
      const entries = items.filter(item => item.group === group);
      return entries.length ? `### ${heading} (${entries.length})\n\n${entries.map(item => `- ${item.text}`).join('\n')}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

/* ---------- 6. Events ---------- */

const EVENT_REQUIRED = ['id', 'title', 'organiser', 'type', 'startDate', 'sourceUrl', 'lastVerified'];

function checkEvents(events, companies) {
  const slugs = new Set(companies.map(company => company.slug));
  const ids = new Set();
  const today = TODAY.toISOString().slice(0, 10);
  for (const event of events) {
    const owner = { name: `Event: ${event.title || event.id || '?'}` };
    for (const key of EVENT_REQUIRED) {
      if (typeof event[key] !== 'string' || !event[key].trim()) error(owner, `missing \`${key}\``);
    }
    if (!event.online && !event.city?.trim()) error(owner, 'missing `city` (needed unless the event is online)');
    if (event.id) {
      if (ids.has(event.id)) error(owner, `id \`${event.id}\` is used twice`);
      ids.add(event.id);
    }
    if (event.type && !EVENT_TYPES.includes(event.type)) error(owner, `unknown type \`${event.type}\` (use one of ${EVENT_TYPES.join(', ')})`);
    for (const key of ['startDate', 'endDate', 'lastVerified']) {
      if (event[key] && !isIsoDate(event[key])) error(owner, `\`${key}\` should be YYYY-MM-DD, not \`${event[key]}\``);
    }
    if (event.endDate && event.startDate && event.endDate < event.startDate) error(owner, '`endDate` is before `startDate`');
    for (const key of ['sourceUrl', 'registrationUrl']) {
      if (event[key] && !isUrl(event[key])) error(owner, `\`${key}\` is not a web address`);
    }
    if (typeof event.online !== 'boolean') error(owner, '`online` should be true or false');
    if (typeof event.studentFriendly !== 'boolean') error(owner, '`studentFriendly` should be true or false');
    else if (!event.studentFriendlyWhy?.trim()) error(owner, '`studentFriendlyWhy` should say why (or why not), from the organiser’s page');
    if (!Array.isArray(event.companySlugs)) error(owner, '`companySlugs` should be a list');
    for (const slug of event.companySlugs || []) {
      if (!slugs.has(slug)) error(owner, `unknown company slug \`${slug}\``);
    }
    const last = event.endDate || event.startDate;
    if (isIsoDate(last) && last < today) warn(owner, `ended on ${last}: the site hides it; remove it from data/events.json when convenient`);
    if (isIsoDate(event.lastVerified)) {
      const ageDays = (TODAY - Date.parse(event.lastVerified)) / 86400000;
      if (ageDays > VERIFIED_MAX_DAYS && !(isIsoDate(last) && last < today)) warn(owner, `last checked ${event.lastVerified}: check the organiser’s page again`);
    }
  }
}

async function main() {
  const started = TODAY;
  const summary = [`Companies: ${COMPANIES.length}`, `Programmes: ${PROGRAMMES.length}`, `Events: ${EVENTS.length}`];
  COMPANIES.forEach(checkFields);
  checkDuplicates(COMPANIES);
  checkProgrammes(PROGRAMMES);
  checkEvents(EVENTS, COMPANIES);

  if (checkLinks) {
    const { checked, linkedin, found } = await checkAllLinks(COMPANIES, PROGRAMMES, EVENTS);
    const counts = [['dead', 'dead'], ['parked', 'parked'], ['gone', 'gone'], ['redirect', 'redirecting to another site'], ['refused', 'refused'], ['back', 'taken-down adverts back online']]
      .map(([key, words]) => `${found[key] || 0} ${words}`).join(', ');
    summary.push(`Links checked: ${checked} (${counts})`);
    summary.push(`LinkedIn pages: ${linkedin}, address format checked only (LinkedIn refuses automated visits)`);
  } else {
    summary.push('Links: skipped (--no-links)');
  }

  const key = process.env.COMPANIES_HOUSE_API_KEY;
  if (key) {
    try {
      const { checked, inactive } = await checkCompaniesHouse(COMPANIES, key);
      summary.push(`Companies House: ${checked} checked (${inactive} not active)`);
    } catch (problem) {
      error({ name: 'Companies House' }, problem.message);
    }
  } else {
    summary.push('Companies House: skipped (set COMPANIES_HOUSE_API_KEY to check)');
  }

  const report = `# Data check, ${started.toISOString().slice(0, 10)}

${summary.map(line => `- ${line}`).join('\n')}

## Problems to fix (${errors.length})

${grouped(errors)}

## Worth a look (${warnings.length})

${grouped(warnings)}
`;
  console.log(report);
  // GitHub issues hold at most 65,536 characters.
  if (reportPath) writeFileSync(reportPath, report.length > 60000 ? `${report.slice(0, 60000)}\n\n…report cut short; run the script locally for the rest.\n` : report);
  process.exitCode = errors.length ? 1 : 0;
}

await main();
