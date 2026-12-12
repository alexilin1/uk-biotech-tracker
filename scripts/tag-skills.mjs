#!/usr/bin/env node
// Tags every startup (data.js) and programme (programmes.js) with the skills a
// student could bring, from one keyword map: data/skill-keywords.json. The
// tags are written into the data files as `skills: [...]`, and every match is
// listed in research/skills/skill-tags-review.csv so a person can check why
// each tag was given.
//
//   node scripts/tag-skills.mjs            # write tags and the review CSV
//   node scripts/tag-skills.mjs --check    # only report records whose tags are out of date
//
// A tag is a guide for the "For you" match, not a claim about the company.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toCsv } from '../csv.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const MAP = JSON.parse(readFileSync(`${root}data/skill-keywords.json`, 'utf8')).skills;
export const SKILL_KEYS = Object.keys(MAP);

const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = Object.fromEntries(Object.entries(MAP).map(([key, rule]) => [key,
  rule.keywords.map(word => [word, new RegExp(`(^|[^a-z0-9])${escapeRegex(word.toLowerCase())}($|[^a-z0-9])`)])]));

// Which skills a text matches, with the reasons: { skill: ['keyword', 'field ai'] }.
export function matchSkills(text, { field, func } = {}) {
  const lower = ` ${String(text).toLowerCase()} `;
  const found = {};
  for (const [key, rule] of Object.entries(MAP)) {
    const why = [];
    if (field && rule.fields.includes(field)) why.push(`field ${field}`);
    if (func && rule.functions.includes(func)) why.push(`function ${func}`);
    for (const [word, pattern] of PATTERNS[key]) if (pattern.test(lower)) why.push(word);
    if (why.length) found[key] = why;
  }
  return found;
}

export const companyText = company => [company.description, company.latestRound, company.hiringSignal, company.statusNote].filter(Boolean).join(' ');
export const programmeText = programme => [programme.programmeName, programme.function, programme.eligibility?.subjects, programme.notes].filter(Boolean).join(' ');

export const companySkills = company => matchSkills(companyText(company), { field: company.field });
export const programmeSkills = programme => matchSkills(programmeText(programme), { func: programme.function });

const order = skills => SKILL_KEYS.filter(key => skills.includes(key));

// Writes `skills: [...]` right after the record's id line (slug in data.js,
// id in programmes.js), replacing any old one.
function writeTags(text, idLine, tags, quote) {
  const at = text.indexOf(idLine);
  if (at < 0) throw new Error(`Not found: ${idLine.trim()}`);
  const after = at + idLine.length;
  const line = `    skills: [${tags.map(quote).join(', ')}],\n`;
  const existing = /^    skills: \[[^\]]*\],\n/.exec(text.slice(after));
  return text.slice(0, after) + line + text.slice(after + (existing ? existing[0].length : 0));
}

async function main() {
  const check = process.argv.includes('--check');
  const { COMPANIES } = await import(`${root}data.js?${Date.now()}`);
  const { PROGRAMMES } = await import(`${root}programmes.js?${Date.now()}`);
  const rows = [['type', 'id', 'name', 'skills', 'why']];
  let dataText = readFileSync(`${root}data.js`, 'utf8');
  let programmesText = readFileSync(`${root}programmes.js`, 'utf8');
  const stale = [];
  for (const company of COMPANIES) {
    const found = companySkills(company);
    const tags = order(Object.keys(found));
    if (JSON.stringify(tags) !== JSON.stringify(company.skills || [])) stale.push(company.slug);
    dataText = writeTags(dataText, `    slug: ${JSON.stringify(company.slug)},\n`, tags, tag => JSON.stringify(tag));
    rows.push(['startup', company.slug, company.name, tags.join(' '), Object.entries(found).map(([key, why]) => `${key}: ${why.join(', ')}`).join('; ')]);
  }
  for (const programme of PROGRAMMES) {
    const found = programmeSkills(programme);
    const tags = order(Object.keys(found));
    if (JSON.stringify(tags) !== JSON.stringify(programme.skills || [])) stale.push(programme.id);
    programmesText = writeTags(programmesText, `    id: '${programme.id}',\n`, tags, tag => `'${tag}'`);
    rows.push(['programme', programme.id, `${programme.company}: ${programme.programmeName}`, tags.join(' '), Object.entries(found).map(([key, why]) => `${key}: ${why.join(', ')}`).join('; ')]);
  }
  if (check) {
    console.log(stale.length ? `Skill tags out of date for ${stale.length}: ${stale.slice(0, 20).join(', ')}` : 'Skill tags are up to date.');
    process.exit(stale.length ? 1 : 0);
  }
  writeFileSync(`${root}data.js`, dataText);
  writeFileSync(`${root}programmes.js`, programmesText);
  mkdirSync(`${root}research/skills`, { recursive: true });
  writeFileSync(`${root}research/skills/skill-tags-review.csv`, toCsv(rows));
  const counts = Object.fromEntries(SKILL_KEYS.map(key => [key, rows.filter(row => row[3].split(' ').includes(key)).length]));
  console.log(`Tagged ${COMPANIES.length} startups and ${PROGRAMMES.length} programmes.`, counts);
  console.log(`${rows.filter(row => row[0] !== 'type' && !row[3]).length} records have no tag.`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
