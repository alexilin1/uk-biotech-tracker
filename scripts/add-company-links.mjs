// Copies the confirmed company links from research/websites/work/websites.json
// into data.js: website, linkedin and careersUrl, each with its source, plus a
// statusNote (e.g. "site now redirects to the acquirer") and an internship note
// in hiringSignal when the careers page lists internships or placements.
//
// Usage: node scripts/add-company-links.mjs [--upto N] [--dry-run]
//
// - Only links rated "high" or "medium" by research/websites/scripts/decide.py
//   are in websites.json; weaker matches stay in research/websites/review.csv.
// - --upto N limits the update to the first N companies in data order, so the
//   research can be committed batch by batch.
// - Every other field and line of data.js is left exactly as it is. A link
//   already in data.js is replaced only when the research has one for it.
// - Running it again changes nothing.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const uptoAt = args.indexOf('--upto');
const UPTO = uptoAt >= 0 ? Number(args[uptoAt + 1]) : Infinity;

const links = JSON.parse(readFileSync(join(ROOT, 'research/websites/work/websites.json'), 'utf8'));
let source = readFileSync(join(ROOT, 'data.js'), 'utf8');

const LINK_FIELDS = ['website', 'websiteSource', 'linkedin', 'linkedinSource', 'careersUrl', 'careersSource'];
const PAIRS = [['website', 'websiteSource'], ['linkedin', 'linkedinSource'], ['careersUrl', 'careersSource']];
const line = (key, value) => `    ${key}: ${JSON.stringify(value)},`;

const start = source.indexOf('export const COMPANIES = [');
const head = source.slice(0, start);
let body = source.slice(start);
const blocks = body.split(/\n  \{\n/);  // blocks[0] is the opening line
let changed = 0;
const counts = { website: 0, linkedin: 0, careersUrl: 0, statusNote: 0, interns: 0 };

for (let i = 1; i < blocks.length && i <= UPTO; i++) {
  const lines = blocks[i].split('\n');
  const slug = (lines.find(l => l.startsWith('    slug: ')) || '').match(/"(.*)"/)?.[1];
  const found = links[slug];
  if (!found) continue;
  const value = key => {
    const l = lines.find(x => x.startsWith(`    ${key}: `));
    return l ? JSON.parse(l.slice(`    ${key}: `.length).replace(/,$/, '')) : undefined;
  };
  const current = Object.fromEntries(LINK_FIELDS.map(k => [k, value(k)]));
  const next = { ...current };
  for (const [url, src] of PAIRS) {
    if (found[url] && found[src]) { next[url] = found[url]; next[src] = found[src]; }
  }
  const before = lines.join('\n');
  // Rewrite the link lines in one place: just before `leaders`.
  let kept = lines.filter(l => !LINK_FIELDS.some(k => l.startsWith(`    ${k}: `)));
  const at = kept.findIndex(l => l.startsWith('    leaders: '));
  const linkLines = LINK_FIELDS.filter(k => next[k]).map(k => line(k, next[k]));
  kept.splice(at >= 0 ? at : kept.length - 1, 0, ...linkLines);

  if (found.interns) {
    const interns = found.interns[0].toUpperCase() + found.interns.slice(1);
    const hiring = kept.findIndex(l => l.startsWith('    hiringSignal: '));
    const old = hiring >= 0 ? JSON.parse(kept[hiring].slice('    hiringSignal: '.length).replace(/,$/, '')) : '';
    if (!old.includes(interns)) {
      const text = old ? `${old.replace(/\.$/, '')}. ${interns}` : interns;
      if (hiring >= 0) kept[hiring] = line('hiringSignal', text);
      counts.interns++;
    }
  }
  if (found.statusNote) {
    const note = kept.findIndex(l => l.startsWith('    statusNote: '));
    const old = note >= 0 ? JSON.parse(kept[note].slice('    statusNote: '.length).replace(/,$/, '')) : '';
    if (!old.includes(found.statusNote)) {
      const text = old ? `${old} ${found.statusNote}` : found.statusNote;
      if (note >= 0) kept[note] = line('statusNote', text);
      else kept.splice(kept.length - 1, 0, line('statusNote', text));
      counts.statusNote++;
    }
  }
  for (const [url] of PAIRS) if (next[url]) counts[url]++;
  const after = kept.join('\n');
  if (after !== before) { blocks[i] = after; changed++; }
}

body = blocks.join('\n  {\n');
const output = head + body;
// Check the result still loads and still has every company.
const check = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
const original = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
if (check.COMPANIES.length !== original.COMPANIES.length) throw new Error('company count changed');
for (const company of check.COMPANIES) {
  for (const [url, src] of PAIRS) {
    if (company[url] && !company[src]) throw new Error(`${company.slug}: ${url} without ${src}`);
    if (company[url] && !/^https:\/\/[^\s]+$/.test(company[url]) && !/^http:\/\//.test(company[url])) throw new Error(`${company.slug}: bad ${url}`);
  }
}
if (!DRY_RUN) writeFileSync(join(ROOT, 'data.js'), output);
const scope = Number.isFinite(UPTO) ? `first ${UPTO} companies` : 'all companies';
console.log(`${DRY_RUN ? '[dry run] ' : ''}${changed} companies updated (${scope}). In those: ${counts.website} websites, ${counts.linkedin} LinkedIn pages, ${counts.careersUrl} careers pages; ${counts.statusNote} status notes and ${counts.interns} internship notes added.`);
