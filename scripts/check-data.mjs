#!/usr/bin/env node
// Checks data.js and prints a report. Exits with 1 when something needs fixing.
//
//   node scripts/check-data.mjs                  everything, including links
//   node scripts/check-data.mjs --no-links       fields and duplicates only (no network)
//   node scripts/check-data.mjs --report out.md  also write the report as Markdown
//
// Checks:
//   1. Required fields are present and well-formed (dates, field and stage values, URLs).
//   2. No two companies share a slug, a name or a website domain.
//   3. Every sourceUrl, moreSources link, website, LinkedIn and careers link still loads.
//   4. With COMPANIES_HOUSE_API_KEY set, every company with a companyNumber is "active"
//      on Companies House. The key is read from the environment only (a repository
//      secret in the weekly GitHub Action) and never printed.

import { writeFileSync } from 'node:fs';
import { COMPANIES } from '../data.js';
import { FIELDS } from '../model.js';

const args = process.argv.slice(2);
const checkLinks = !args.includes('--no-links');
const reportPath = args.includes('--report') ? args[args.indexOf('--report') + 1] : null;

const STAGES = ['Pre-seed', 'Seed', 'Series A', 'Grant', 'Early'];
const REQUIRED = ['name', 'slug', 'description', 'field', 'stage', 'sourceUrl', 'lastVerified', 'dateAdded'];
const LINK_FIELDS = ['sourceUrl', 'website', 'websiteSource', 'linkedin', 'linkedinSource', 'careersUrl', 'careersSource'];
const TIMEOUT_MS = 20000;
const CONCURRENCY = 8;
const USER_AGENT = 'Mozilla/5.0 (compatible; uk-biotech-tracker-data-check/1.0)';

const errors = [];    // Must be fixed: the check fails.
const warnings = [];  // Worth a look: reported, but the check still passes.
const error = (company, message) => errors.push(`**${company?.name ?? 'data.js'}**: ${message}`);
const warn = (company, message) => warnings.push(`**${company?.name ?? 'data.js'}**: ${message}`);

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

function checkDuplicates(companies) {
  const seen = { slug: new Map(), name: new Map(), domain: new Map() };
  for (const company of companies) {
    const keys = { slug: company.slug, name: normaliseName(company.name || ''), domain: company.website ? domain(company.website) : '' };
    for (const [kind, key] of Object.entries(keys)) {
      if (!key) continue;
      const other = seen[kind].get(key);
      if (other) error(company, `same ${kind} as ${other.name} (\`${key}\`)`);
      else seen[kind].set(key, company);
    }
  }
}

/* ---------- 3. Links ---------- */

async function fetchStatus(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const response = await fetch(url, {
        method,
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,*/*' },
      });
      response.body?.cancel();
      // Some servers refuse HEAD but answer GET.
      if (method === 'HEAD' && [403, 405, 501].includes(response.status)) continue;
      return { status: response.status };
    } catch (problem) {
      if (method === 'GET') return { status: 0, reason: problem.cause?.code || problem.name || 'network error' };
    }
  }
  return { status: 0, reason: 'no answer' };
}

// Runs fn over items, a few at a time.
async function inBatches(items, fn, size = CONCURRENCY) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  }));
  return results;
}

async function checkAllLinks(companies) {
  const links = [];
  for (const company of companies) {
    for (const key of LINK_FIELDS) if (company[key]) links.push({ company, key, url: company[key] });
    for (const url of company.moreSources || []) links.push({ company, key: 'moreSources', url });
  }
  // Each address is fetched once, however many companies share it.
  const unique = [...new Set(links.map(link => link.url))];
  const statuses = new Map(unique.map((url, i) => [url, i]));
  const results = await inBatches(unique, fetchStatus);
  let broken = 0;
  for (const link of links) {
    const { status, reason } = results[statuses.get(link.url)];
    const where = `\`${link.key}\` ${link.url}`;
    if (status >= 200 && status < 400) continue;
    if ([401, 403, 429, 999].includes(status)) {
      // Sites such as LinkedIn refuse automated visits: worth a manual look, not a failure.
      warn(link.company, `${where} refused an automated visit (HTTP ${status})`);
    } else {
      broken += 1;
      error(link.company, `${where} does not load (${status ? `HTTP ${status}` : reason})`);
    }
  }
  return { checked: unique.length, broken };
}

/* ---------- 4. Companies House status ---------- */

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

const list = items => (items.length ? items.map(item => `- ${item}`).join('\n') : '- None');

async function main() {
  const started = new Date();
  const summary = [`Companies: ${COMPANIES.length}`];
  COMPANIES.forEach(checkFields);
  checkDuplicates(COMPANIES);

  if (checkLinks) {
    const { checked, broken } = await checkAllLinks(COMPANIES);
    summary.push(`Links checked: ${checked} (${broken} broken)`);
  } else {
    summary.push('Links: skipped (--no-links)');
  }

  const key = process.env.COMPANIES_HOUSE_API_KEY;
  if (key) {
    try {
      const { checked, inactive } = await checkCompaniesHouse(COMPANIES, key);
      summary.push(`Companies House: ${checked} checked (${inactive} not active)`);
    } catch (problem) {
      errors.push(`**Companies House**: ${problem.message}`);
    }
  } else {
    summary.push('Companies House: skipped (set COMPANIES_HOUSE_API_KEY to check)');
  }

  const report = `# Data check, ${started.toISOString().slice(0, 10)}

${summary.map(line => `- ${line}`).join('\n')}

## Problems to fix (${errors.length})

${list(errors)}

## Worth a look (${warnings.length})

${list(warnings)}
`;
  console.log(report);
  // GitHub issues hold at most 65,536 characters.
  if (reportPath) writeFileSync(reportPath, report.length > 60000 ? `${report.slice(0, 60000)}\n\n…report cut short; run the script locally for the rest.\n` : report);
  process.exitCode = errors.length ? 1 : 0;
}

await main();
