// One-off conversion, run once in December 2026: data.js used to hold one
// positional array per company (window.TRACKER_DATA). This rewrites it as one
// named object per company and checks that nothing was lost on the way.
//
// Usage: node scripts/convert-data.mjs <old data.js> <new data.js>
//
// The check re-reads the file it has just written and compares every field of
// every row with the original arrays. It exits with an error on any mismatch.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const [oldPath, newPath] = process.argv.slice(2);
if (!oldPath || !newPath) {
  console.error('Usage: node scripts/convert-data.mjs <old data.js> <new data.js>');
  process.exit(1);
}

// Positions in the old arrays, in order.
const FIELDS = [
  'name', 'description', 'field', 'city', 'origin', 'stage', 'latestRound', 'roundDate',
  'investors', 'hiringSignal', 'sourceUrl', 'leaders', 'totalRaised', 'founded', 'teamSize',
];

const HEADER = `// UK Biotech Tracker: company data. app.js imports this file.
// One object per company. Compiled from public funding announcements up to
// December 2026. Keep every value a string; use '' when a fact isn't public.
//
// name          Company name as it trades
// slug          Id used in the company's URL (#/company/<slug>). Don't change
//               it once published, or shared links and shortlists break.
// description   What the company does, in our own words
// field         ther | gene | ai | dx | micro | ind | tools (labels in model.js)
// city          Where the company is based
// origin        University or institute it came from ('' if none)
// stage         Early | Pre-seed | Seed | Series A ('Early' = stage not stated)
// latestRound   Latest round as announced, e.g. "£3.6M seed"
// roundDate     Date of the latest round: YYYY-MM, YYYY or ''
// investors     Comma-separated investors in the latest round
// hiringSignal  Public hiring or team-growth news
// sourceUrl     Where the facts come from
// leaders       Founders and leaders, as published
// totalRaised   Total raised to date, as published
// founded       Year founded
// teamSize      Team size, as published
`;

function toSlug(name) {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function readOldRows(path) {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(path, 'utf8'), sandbox);
  const rows = sandbox.window.TRACKER_DATA;
  if (!Array.isArray(rows)) throw new Error(`${path} does not set window.TRACKER_DATA`);
  return rows;
}

function toObject(row) {
  if (row.length < 14 || row.length > FIELDS.length) {
    throw new Error(`Unexpected row length ${row.length}: ${row[0]}`);
  }
  const company = {};
  FIELDS.forEach((field, position) => {
    const value = row[position] ?? '';
    if (typeof value !== 'string') throw new Error(`${row[0]}: ${field} is not a string`);
    company[field] = value;
    if (field === 'name') company.slug = toSlug(value);
  });
  return company;
}

function serialise(companies) {
  const body = companies.map(company => {
    const lines = Object.entries(company).map(([key, value]) => `    ${key}: ${JSON.stringify(value)},`);
    return `  {\n${lines.join('\n')}\n  },`;
  });
  return `${HEADER}\nexport const COMPANIES = [\n${body.join('\n')}\n];\n`;
}

const oldRows = readOldRows(oldPath);
const companies = oldRows.map(toObject);

const slugs = new Set();
for (const company of companies) {
  if (!company.slug) throw new Error(`Empty slug for ${company.name}`);
  if (slugs.has(company.slug)) throw new Error(`Duplicate slug ${company.slug}`);
  slugs.add(company.slug);
}

writeFileSync(newPath, serialise(companies));

// Check: re-import what was written and compare it with the original arrays.
const { COMPANIES: written } = await import(pathToFileURL(resolve(newPath)).href + `?t=${Date.now()}`);
let problems = 0;
if (written.length !== oldRows.length) {
  console.error(`Row count changed: ${oldRows.length} before, ${written.length} after`);
  problems++;
}
oldRows.forEach((row, index) => {
  const company = written[index];
  FIELDS.forEach((field, position) => {
    const before = row[position] ?? '';
    if (company?.[field] !== before) {
      console.error(`Row ${index} (${row[0]}), ${field}: ${JSON.stringify(before)} became ${JSON.stringify(company?.[field])}`);
      problems++;
    }
  });
  const extra = Object.keys(company ?? {}).filter(key => key !== 'slug' && !FIELDS.includes(key));
  if (extra.length) {
    console.error(`Row ${index} has unexpected fields: ${extra.join(', ')}`);
    problems++;
  }
});

if (problems) {
  console.error(`${problems} problem(s) found`);
  process.exit(1);
}
console.log(`Converted ${written.length} companies; row count and all ${FIELDS.length} fields match.`);
