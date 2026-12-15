#!/usr/bin/env node
// Builds data/changes.json and feed.xml: what changed on the tracker, week by week.
//
// Every change comes from the repository itself, so nothing is invented:
// - each commit that touched data.js or programmes.js after the launch date is
//   compared with the one before it (new startups, new rounds, hiring news,
//   confirmed websites and careers pages, new programmes, confirmed dates,
//   adverts taken down), dated by the commit (UK time);
// - "Applications opened" comes from each programme's confirmed opening date.
// It keeps the last 26 weeks. Run weekly (.github/workflows/whats-new.yml)
// and after data changes. Needs the full git history (fetch-depth: 0).
//
// Usage: node scripts/build-changes.mjs [--today YYYY-MM-DD]

import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { CHANGE_KINDS, itemHref, groupByWeek, weekLabel, groupSummary } from '../changes-model.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const SITE_URL = 'https://uk-biotech-tracker.vercel.app/';
const KEEP_DAYS = 182;

const git = args => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, TZ: 'Europe/London' } });

export const londonToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);

/* ---------- Loading a version of the data files ---------- */

let scratch = null;
let loads = 0;
async function loadAt(commit, file, name) {
  let text;
  try {
    text = git(['show', `${commit}:${file}`]);
  } catch {
    return [];
  }
  scratch ||= mkdtempSync(join(tmpdir(), 'changes-'));
  const path = join(scratch, `${loads += 1}-${file}`);
  writeFileSync(path, text);
  const module = await import(pathToFileURL(path));
  return module[name] || [];
}

/* ---------- Comparing two versions ---------- */

const dateOrder = value => (value || '').padEnd(10, '-');

export function companyChanges(before, after, date) {
  const items = [];
  const old = new Map(before.map(company => [company.slug, company]));
  for (const company of after) {
    const base = { date, itemType: 'startup', itemId: company.slug, title: company.name };
    const prev = old.get(company.slug);
    if (!prev) {
      items.push({ ...base, kind: 'company-added', detail: company.description, sourceUrl: company.sourceUrl });
      continue;
    }
    if (company.latestRound && company.roundDate && dateOrder(company.roundDate) > dateOrder(prev.roundDate)) {
      items.push({ ...base, kind: 'round', detail: `${company.latestRound} (${company.roundDate})`, sourceUrl: company.sourceUrl });
    }
    if (company.hiringSignal && company.hiringSignal !== prev.hiringSignal) {
      items.push({ ...base, kind: 'hiring', detail: company.hiringSignal, sourceUrl: company.sourceUrl });
    }
    if (company.website && !prev.website) items.push({ ...base, kind: 'website', detail: company.website, sourceUrl: company.websiteSource || company.website });
    if (company.careersUrl && !prev.careersUrl) items.push({ ...base, kind: 'careers', detail: company.careersUrl, sourceUrl: company.careersSource || company.careersUrl });
  }
  return items;
}

const programmeTitle = programme => `${programme.company}: ${programme.programmeName}`;

export function programmeChanges(before, after, date) {
  const items = [];
  const old = new Map(before.map(programme => [programme.id, programme]));
  for (const programme of after) {
    const base = { date, itemType: 'programme', itemId: programme.id, title: programmeTitle(programme), sourceUrl: programme.sourceUrl };
    const prev = old.get(programme.id);
    if (!prev) {
      items.push({ ...base, kind: 'programme-added', detail: [programme.type, programme.cycle].filter(Boolean).join(' · ') });
      continue;
    }
    if (programme.dateStatus === 'confirmed' && prev.dateStatus !== 'confirmed') {
      items.push({ ...base, kind: 'dates-confirmed', detail: [programme.opensDate && `Opens ${programme.opensDate}`, programme.closesDate && `closes ${programme.closesDate}`].filter(Boolean).join(', ') });
    }
    if (programme.sourceRemoved && !prev.sourceRemoved) {
      items.push({ ...base, kind: 'advert-removed', detail: `Found taken down on ${programme.sourceRemoved}` });
    }
  }
  return items;
}

// Confirmed opening dates (full dates only) between `from` and `today`.
export function openedItems(programmes, from, today) {
  return programmes
    .filter(programme => programme.dateStatus === 'confirmed' && /^\d{4}-\d{2}-\d{2}$/.test(programme.opensDate || '')
      && programme.opensDate > from && programme.opensDate <= today)
    .map(programme => ({
      date: programme.opensDate, kind: 'applications-open', itemType: 'programme', itemId: programme.id,
      title: programmeTitle(programme), detail: programme.closesDate ? `Closes ${programme.closesDate}` : 'Closing date not published',
      sourceUrl: programme.sourceUrl,
    }));
}

// The placement agents' finds (data/found-postings.json): each posting when
// it was published, and live ones closing in the next 14 days (dated today).
// A posting attached to a programme we list links to that programme.
export function foundItems(found, today) {
  const items = [];
  const soon = new Date(Date.parse(today) + 14 * 86400000).toISOString().slice(0, 10);
  for (const posting of found?.postings || []) {
    const itemId = posting.programmeId || `found-${posting.id}`;
    const base = { itemType: 'programme', itemId, title: `${posting.employer}: ${posting.title}`, sourceUrl: posting.sourceUrl || posting.applyUrl || '' };
    if (posting.publishedAt && posting.publishedAt <= today) {
      items.push({ ...base, date: posting.publishedAt, kind: 'posting-found', detail: [posting.type, posting.closesDate ? `closes ${posting.closesDate}` : ''].filter(Boolean).join(' · ') });
    }
    if (posting.status === 'live' && posting.closesDate && posting.closesDate >= today && posting.closesDate <= soon) {
      items.push({ ...base, date: today, kind: 'closing-soon', detail: `Closes ${posting.closesDate}` });
    }
  }
  return items;
}

export function readFound(root = ROOT) {
  const path = join(root, 'data/found-postings.json');
  if (!existsSync(path)) return null;
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; }
}

/* ---------- Building ---------- */

export async function buildChanges({ today = londonToday() } = {}) {
  const { LAUNCH_DATE } = await import(pathToFileURL(join(ROOT, 'data.js')));
  const log = git(['log', '--reverse', '--date=format-local:%Y-%m-%d', '--format=%H %ad', '--', 'data.js', 'programmes.js'])
    .trim().split('\n').filter(Boolean).map(line => {
      const [commit, date] = line.split(' ');
      return { commit, date };
    });
  if (!log.length) throw new Error('No git history for data.js. Run with the full history (fetch-depth: 0).');
  const baseline = [...log].reverse().find(entry => entry.date <= LAUNCH_DATE) || log[0];
  const later = log.slice(log.indexOf(baseline) + 1).filter(entry => entry.date <= today);

  let companies = await loadAt(baseline.commit, 'data.js', 'COMPANIES');
  let programmes = await loadAt(baseline.commit, 'programmes.js', 'PROGRAMMES');
  const items = [];
  for (const { commit, date } of later) {
    const nextCompanies = await loadAt(commit, 'data.js', 'COMPANIES');
    const nextProgrammes = await loadAt(commit, 'programmes.js', 'PROGRAMMES');
    items.push(...companyChanges(companies, nextCompanies, date), ...programmeChanges(programmes, nextProgrammes, date));
    companies = nextCompanies;
    programmes = nextProgrammes;
  }
  items.push(...openedItems(programmes, LAUNCH_DATE, today));
  items.push(...foundItems(readFound(), today));

  const from = new Date(Date.parse(today) - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  const seen = new Set();
  const kept = items
    .filter(item => item.date >= from && CHANGE_KINDS[item.kind])
    .sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title))
    .filter(item => {
      // The same change made twice in one day (a fix-up commit) counts once.
      const id = `${item.kind}:${item.itemId}:${item.date}`;
      if (seen.has(id)) return false;
      seen.add(id);
      item.id = id;
      return true;
    })
    .map(({ id, date, kind, itemType, itemId, title, detail, sourceUrl }) => ({ id, date, kind, itemType, itemId, title, detail: detail || '', sourceUrl: sourceUrl || '' }));
  return { generated: today, since: LAUNCH_DATE, items: kept };
}

/* ---------- RSS 2.0 ---------- */

const xml = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rfc822 = iso => new Date(`${iso}T12:00:00Z`).toUTCString();

// One feed item per week and kind (a week can confirm 300 websites; one item says so).
export function buildFeed(changes, site = SITE_URL) {
  const entries = [];
  for (const { week, groups } of groupByWeek(changes.items)) {
    for (const group of groups) {
      const latest = group.items[0].date;
      const list = group.items.slice(0, 25).map(item => `<li><a href="${xml(site + itemHref(item))}">${xml(item.title)}</a>${item.detail ? ` – ${xml(item.detail)}` : ''}</li>`).join('');
      const more = group.items.length > 25 ? `<p>And ${group.items.length - 25} more on the site.</p>` : '';
      entries.push(`    <item>
      <title>${xml(`${weekLabel(week)}: ${group.label} (${group.items.length})`)}</title>
      <link>${xml(`${site}#/new`)}</link>
      <guid isPermaLink="false">${xml(`uk-biotech-tracker:${week}:${group.kind}:${group.items.length}`)}</guid>
      <pubDate>${rfc822(latest)}</pubDate>
      <description>${xml(`<p>${groupSummary(group)}</p><ul>${list}</ul>${more}`)}</description>
    </item>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>UK Biotech Tracker: what’s new</title>
    <link>${xml(`${site}#/new`)}</link>
    <atom:link href="${xml(`${site}feed.xml`)}" rel="self" type="application/rss+xml" />
    <description>New UK biotech startups, funding rounds, internships and placements, week by week.</description>
    <language>en-gb</language>
    <lastBuildDate>${rfc822(changes.generated)}</lastBuildDate>
${entries.join('\n')}
  </channel>
</rss>
`;
}

/* ---------- Command line ---------- */

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--today');
  const today = at > 0 ? process.argv[at + 1] : londonToday();
  try {
    const changes = await buildChanges({ today });
    mkdirSync(join(ROOT, 'data'), { recursive: true });
    writeFileSync(join(ROOT, 'data/changes.json'), `${JSON.stringify(changes, null, 1)}\n`);
    writeFileSync(join(ROOT, 'feed.xml'), buildFeed(changes));
    const counts = {};
    for (const item of changes.items) counts[item.kind] = (counts[item.kind] || 0) + 1;
    console.log(`data/changes.json: ${changes.items.length} changes since ${changes.since}`, counts);
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
}
