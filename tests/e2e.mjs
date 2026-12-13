#!/usr/bin/env node
// End-to-end checks in a real browser, at 1440px and 390px, in light and dark.
//
//   npm install --no-save playwright && npx playwright install chromium
//   node tests/e2e.mjs
//
// Serves the site itself on a free port, then checks:
//   - the hero search filters the list and scrolls to it
//   - tracker statuses and notes survive a reload
//   - "Export my list" and "Import" round-trip the tracker through CSV
//   - a shared filtered URL shows the same list in a fresh browser
//   - "Suggest on GitHub" pre-fills a new issue
//   - company pages link the website, careers page and LinkedIn we confirmed,
//     list rows carry a website icon, and "Has website" / "Has careers page"
//     filter the list
//   - internships & placements: filters kept in a shared URL, status badges
//     against a fixed date, the timeline, saved applications surviving a
//     reload, the .ics calendar and the applications CSV, and taken-down adverts
//     falling back to a live careers page
//   - no console errors or warnings on any page
//
// To test against another server, e.g. `python3 -m http.server 8000`:
//   E2E_BASE=http://localhost:8000/ node tests/e2e.mjs

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// "More filters" holds the filters past the first four (Hick's law): open it first.
async function openMoreFilters(page) {
  if (await page.getAttribute('#more-filters', 'aria-expanded') !== 'true') await page.click('#more-filters');
}


const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml' };

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
}

// The site and its /api functions, as scripts/dev-server.mjs serves them. With
// no Supabase settings in the environment, the backend reports "not set up",
// as it would on Vercel before setup: these tests check the site without it.
for (const name of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'HASH_SALT']) delete process.env[name];
const { createServer } = await import('../scripts/dev-server.mjs');
const server = createServer();
let base = process.env.E2E_BASE;
if (base) server.close();
else {
  await new Promise(resolve => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}/`;
}

// Companies to test the link row with, picked from the data so the test survives edits.
const { COMPANIES } = await import('../data.js');
const { parseCsvRecords } = await import('../csv.js');
const linked = COMPANIES.find(company => company.website && company.careersUrl && company.linkedin);
const unlinked = COMPANIES.find(company => !company.website && !company.careersUrl && !company.linkedin);
const withBoth = COMPANIES.filter(company => company.website && company.careersUrl).length;

let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures += 1;
};

const browser = await chromium.launch();

async function run(width, scheme) {
  const tag = `${width} ${scheme}`;
  const context = await browser.newContext({ viewport: { width, height: width > 600 ? 900 : 844 }, colorScheme: scheme, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  // Long lists are drawn in pieces (aria-busy until done): count once complete.
  const rows = async () => {
    await page.waitForFunction(() => !document.querySelector('#company-list[aria-busy="true"]'));
    return page.locator('.company-row').count();
  };

  // Hero search.
  await page.goto(base, { waitUntil: 'networkidle' });
  // The first screen of rows is drawn at once, the rest just after.
  await page.waitForFunction(() => document.querySelectorAll('.company-row').length === Number.parseInt(document.querySelector('#result-count').textContent, 10));
  const total = await rows();
  const groupsOk = await page.evaluate(() => [...document.querySelectorAll('.list-group')]
    .every(group => group.querySelectorAll('.company-row').length === Number(group.querySelector('.count').textContent)));
  check(`${tag}: the whole list is drawn, every group complete`, total > 300 && groupsOk, `${total} rows`);
  await page.fill('#search', 'oxford');
  await page.press('#search', 'Enter');
  await page.waitForFunction(() => location.hash.includes('q=oxford'));
  await page.waitForTimeout(500);
  const top = await page.evaluate(() => document.querySelector('#companies').getBoundingClientRect().top);
  check(`${tag}: hero search filters and scrolls to the list`, (await rows()) < total && top < 250, `${await rows()} rows, list at ${Math.round(top)}px`);

  // Tracker statuses survive a reload.
  await page.goto(`${base}#/company/helical`, { waitUntil: 'networkidle' });
  // On a phone, Shortlist lives in the bottom action bar (Fitts); on a desktop, in the header.
  await page.locator('[data-star="helical"]:visible').first().click();
  await page.selectOption('#company-outreach [data-status]', 'emailed');
  await page.goto(`${base}#/tracker`, { waitUntil: 'networkidle' });
  await page.fill('[data-note="helical"]', 'Wrote to the CSO, "send CV", =1+1');
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  check(`${tag}: status and note survive a reload`,
    (await page.inputValue('[data-status="helical"]')) === 'emailed' && (await page.inputValue('[data-note="helical"]')).startsWith('Wrote to the CSO'));

  // CSV export, clear, import.
  const before = await page.evaluate(() => localStorage.getItem('bt-tracker'));
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export-tracker')]);
  const csvPath = await download.path();
  await page.evaluate(() => { localStorage.removeItem('bt-stars'); localStorage.removeItem('bt-tracker'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('#import-tracker', csvPath);
  await page.waitForSelector('[data-tracker-row="helical"]');
  const after = await page.evaluate(() => localStorage.getItem('bt-tracker'));
  check(`${tag}: CSV export and import round-trip`, JSON.parse(after).helical.note === JSON.parse(before).helical.note
    && JSON.parse(after).helical.status === 'emailed' && JSON.parse(after).helical.changed === JSON.parse(before).helical.changed);

  // Shared filtered URL.
  await page.goto(base, { waitUntil: 'networkidle' });
  await openMoreFilters(page);
  await page.selectOption('#filter-origin', 'cambridge');
  await page.click('[data-quick=spinout]');
  await page.selectOption('#sort', 'intern');
  const shared = page.url();
  await rows();
  const list = await page.$$eval('.company-open', links => links.map(link => link.textContent));
  const fresh = await (await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme })).newPage();
  await fresh.goto(shared, { waitUntil: 'networkidle' });
  await fresh.waitForFunction(() => !document.querySelector('#company-list[aria-busy="true"]'));
  const freshList = await fresh.$$eval('.company-open', links => links.map(link => link.textContent));
  check(`${tag}: shared filtered URL shows the same list`, list.length > 0 && JSON.stringify(list) === JSON.stringify(freshList), `${list.length} companies`);
  await fresh.context().close();

  // Pre-filled GitHub issue.
  await page.goto(`${base}#/method/suggest`, { waitUntil: 'networkidle' });
  await page.fill('#suggest-name', 'Example Bio');
  await page.fill('#suggest-link', 'https://example.org/news');
  const issue = new URL(await page.getAttribute('#suggest-issue', 'href'));
  check(`${tag}: suggestion opens a pre-filled issue`, issue.href.startsWith('https://github.com/alexilin1/uk-biotech-tracker/issues/new?')
    && issue.searchParams.get('title') === 'Suggestion: Example Bio' && issue.searchParams.get('labels') === 'suggestion'
    && issue.searchParams.get('body').includes('https://example.org/news'));

  // Website, Careers and LinkedIn on a company page, only where we have them.
  await page.goto(`${base}#/company/${linked.slug}`, { waitUntil: 'networkidle' });
  const chips = await page.$$eval('.company-head .company-links a.link-chip', links => links.map(link => ({
    label: link.textContent.trim(), href: link.getAttribute('href'), external: link.target === '_blank' && link.rel.includes('noopener'),
  })));
  await page.goto(`${base}#/company/${unlinked.slug}`, { waitUntil: 'networkidle' });
  const noChips = await page.locator('.company-links').count();
  check(`${tag}: company page links its website, careers page and LinkedIn`,
    chips.map(chip => chip.label).join() === 'Website,Careers,LinkedIn'
    && chips.map(chip => chip.href).join() === [linked.website, linked.careersUrl, linked.linkedin].join()
    && chips.every(chip => chip.external) && noChips === 0, `${linked.slug}: ${JSON.stringify(chips)}; ${unlinked.slug}: ${noChips}`);

  // "Has website" and "Has careers page", and the website icon in each row.
  await page.goto(base, { waitUntil: 'networkidle' });
  await openMoreFilters(page);
  await page.click('[data-quick=website]');
  await page.waitForFunction(() => location.hash.includes('website=1'));
  await rows();
  const siteRows = await page.$$eval('.company-row', all => all.map(row => row.querySelector('.row-website')?.getAttribute('href') || ''));
  const siteCount = Number(await page.textContent('[data-quick=website] .chip-count'));
  const iconOnTop = await page.evaluate(() => {
    const link = document.querySelector('.company-row .row-website');
    link.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = link.getBoundingClientRect();
    return link.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  });
  await page.click('[data-quick=careers]');
  await page.waitForFunction(() => location.hash.includes('careers=1'));
  const bothRows = await rows();
  await page.reload({ waitUntil: 'networkidle' });
  await openMoreFilters(page);
  const kept = await page.getAttribute('[data-quick=website]', 'aria-pressed') === 'true'
    && await page.getAttribute('[data-quick=careers]', 'aria-pressed') === 'true' && (await rows()) === bothRows;
  check(`${tag}: "Has website" and "Has careers page" filter the list`, siteRows.length > 0 && siteRows.length === siteCount
    && siteRows.every(href => href.startsWith('https://')) && iconOnTop && bothRows === withBoth && kept,
  `${siteRows.length} with a website (chip says ${siteCount}), ${bothRows} with both, icon clickable ${iconOnTop}`);
  // "Export view" carries the same links.
  const [viewCsv] = await Promise.all([page.waitForEvent('download'), page.click('#export-view')]);
  const exported = parseCsvRecords(await readFile(await viewCsv.path(), 'utf8'));
  const bySlug = new Map(COMPANIES.map(company => [company.slug, company]));
  const matches = exported.filter(row => {
    const company = bySlug.get(row.profile.split('#/company/')[1]);
    return company && row.website === company.website && row.careers_page === company.careersUrl && row.linkedin === (company.linkedin || '');
  }).length;
  check(`${tag}: "Export view" includes website, careers page and LinkedIn`, exported.length === bothRows && matches === bothRows,
    `${matches} of ${exported.length} rows match the data`);

  await programmeChecks(context, page, tag, width, scheme);

  // Every page, for console errors and sideways scrolling.
  for (const hash of ['#/', '#/company/octopath-ai', '#/fields', '#/investors', '#/tracker', '#/method',
    '#/programmes', '#/programmes?view=timeline', '#/programmes/jic-undergraduate-summer-school-2027',
    '#/programmes/company/gsk', '#/programmes/guide', '#/programmes/guide/ucl', '#/programmes/guide/timeline',
    '#/programmes/guide/stages', '#/programmes/guide/visas', '#/tracker/programmes']) {
    await page.goto(base + hash, { waitUntil: 'networkidle' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (overflow) check(`${tag}: ${hash} fits the screen`, false);
  }
  check(`${tag}: no console errors or warnings`, errors.length === 0, errors.join(' | '));
  await context.close();
}

/* ---------- Internships & placements ---------- */

// Badges are worked out from today's date, so these checks fix the clock.
// On 5 January 2027: the John Innes summer school closes on 15 January (10 days),
// Carpmaels opens "January 2027" (month only), the Crick sandwich placement closed
// on 6 October 2026 and AstraZeneca's summer internships are only expected.
const FIXED_DAY = new Date('2027-01-05T10:00:00Z');
const JIC = 'jic-undergraduate-summer-school-2027';

async function programmeChecks(context, page, tag, width, scheme) {
  await page.clock.setFixedTime(FIXED_DAY);
  const badge = id => page.textContent(`[data-programme-row="${id}"] .deadline`);
  await page.goto(`${base}#/programmes`, { waitUntil: 'networkidle' });
  const first = await page.getAttribute('.programme-row', 'data-programme-row');
  // Immunocore's placements close on 11 Jan 2027, before the JIC summer school (15 Jan).
  check(`${tag}: programme badges follow today's date`, first.startsWith('immunocore-yii-')
    && (await badge(first)) === 'Closing in 6 days'
    && (await badge(JIC)) === 'Closing in 10 days'
    && (await badge('carpmaels-spring-open-day-2027')) === 'Opens Jan 2027'
    && (await badge('crick-sandwich-students-2027')) === 'Closed'
    && (await badge('astrazeneca-uk-summer-internships-2027')) === 'Expected (not confirmed)'
    && (await badge('bayer-year-in-industry-2027')) === 'Dates not published'
    && (await badge('sanofi-supply-chain-placement-2027')) === 'Advert taken down'
    && (await badge('pfizer-summer-student-2027')) === 'Opens soon',
  `first row ${first}, JIC "${await badge(JIC)}"`);
  // A taken-down advert never gets a dead Apply link: it points at the live careers
  // page we found for it, else at the employer's early-careers page.
  if (width === 1440 && scheme === 'light') {
    const applyLinks = async id => {
      await page.goto(`${base}#/programmes/${id}`, { waitUntil: 'networkidle' });
      return page.$$eval('.programme-actions a.button', links => links.map(link => link.href));
    };
    const sanofi = await applyLinks('sanofi-supply-chain-placement-2027');
    const gsk = await applyLinks('gsk-clinical-operations-placement-2027');
    const gskHub = 'https://www.gsk.com/en-gb/careers/early-careers/internships-and-placements/';
    const hubNote = await page.$$eval('.detail-note a', links => links.map(link => link.href));
    check(`${tag}: taken-down adverts have no dead Apply link`,
      sanofi.length === 1 && sanofi[0] === 'https://jobs.sanofi.com/en/early-careers-uk'
      && gsk.length === 1 && gsk[0] === gskHub && hubNote.includes(gskHub), `${sanofi} | ${gsk} | ${hubNote}`);
    // A closed round shows the expected next round, worked out from its real dates.
    await page.goto(`${base}#/programmes/pharmaron-synthetic-chemistry-placement-2027`, { waitUntil: 'networkidle' });
    const facts = await page.$$eval('.fact', items => items.map(item => item.textContent.replace(/\s+/g, ' ').trim()));
    const next = facts.find(text => text.startsWith('Next round')) || '';
    check(`${tag}: closed programmes show the expected next round`,
      next.includes('Expected: opens Sept 2027, closes Oct 2027') && next.includes('Not confirmed'), next);
    await page.goto(`${base}#/programmes`, { waitUntil: 'networkidle' });
  }
  check(`${tag}: closed programmes come last`, await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.programme-row')];
    const firstClosed = rows.findIndex(row => row.classList.contains('tone-closed'));
    return firstClosed > 0 && rows.slice(firstClosed).every(row => row.classList.contains('tone-closed'));
  }));

  // Filters go into the URL, and the URL brings them back in a fresh browser.
  await page.selectOption('#prog-type', 'Year in industry');
  await page.click('[data-prog-toggle="paid"]');
  await page.fill('#prog-search', 'gsk');
  await page.waitForFunction(() => location.hash.includes('q=gsk'));
  await page.waitForTimeout(300);
  const shared = page.url();
  const ids = await page.$$eval('.programme-row', rows => rows.map(row => row.dataset.programmeRow));
  const freshContext = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
  const fresh = await freshContext.newPage();
  await fresh.clock.setFixedTime(FIXED_DAY);
  await fresh.goto(shared, { waitUntil: 'networkidle' });
  const freshIds = await fresh.$$eval('.programme-row', rows => rows.map(row => row.dataset.programmeRow));
  const restored = await fresh.inputValue('#prog-type') === 'Year in industry'
    && await fresh.getAttribute('[data-prog-toggle="paid"]', 'aria-pressed') === 'true';
  check(`${tag}: programme filters live in a shared URL`, shared.includes('paid=1') && ids.length > 0
    && ids.every(id => id.startsWith('gsk-')) && JSON.stringify(ids) === JSON.stringify(freshIds) && restored, `${ids.length} programmes`);
  await fresh.context().close();

  // Timeline.
  await page.goto(`${base}#/programmes`, { waitUntil: 'networkidle' });
  await page.click('[data-prog-view="timeline"]');
  await page.waitForFunction(() => location.hash.includes('view=timeline'));
  const timeline = await page.evaluate(id => ({
    months: document.querySelectorAll('.tl-month').length,
    now: document.querySelector('.tl-month[aria-current="date"]')?.textContent,
    jic: !!document.querySelector(`[data-timeline-row="${id}"] .tl-close`),
    expected: document.querySelectorAll('[data-timeline-row="astrazeneca-uk-summer-internships-2027"] .is-expected').length,
  }), JIC);
  check(`${tag}: timeline shows 12 months with confirmed and expected windows`, timeline.months === 12 && timeline.now?.startsWith('Jan')
    && timeline.jic && timeline.expected > 0, JSON.stringify(timeline));

  // Add to my applications, set a stage and a note, reload.
  const trackerBefore = await page.evaluate(() => localStorage.getItem('bt-tracker'));
  await page.click('[data-prog-view="list"]');
  await page.click(`[data-programme-row="${JIC}"] [data-save-programme]`);
  await page.goto(`${base}#/programmes/${JIC}`, { waitUntil: 'networkidle' });
  check(`${tag}: programme page shows it saved`, await page.getAttribute('.save-button.labelled', 'aria-pressed') === 'true');
  await page.selectOption(`[data-stage="${JIC}"]`, 'interview');
  await page.goto(`${base}#/tracker/programmes`, { waitUntil: 'networkidle' });
  await page.fill(`[data-application-note="${JIC}"]`, 'Interview 12 Jan, "bring notes", =1+1');
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  check(`${tag}: saved programme, stage and note survive a reload`,
    await page.inputValue(`#applications-content [data-stage="${JIC}"]`) === 'interview'
    && (await page.inputValue(`[data-application-note="${JIC}"]`)).startsWith('Interview 12 Jan')
    && await page.textContent('.tabs [data-applications-count]') === '1');
  check(`${tag}: startup tracker data untouched by applications`, await page.evaluate(() => localStorage.getItem('bt-tracker')) === trackerBefore);
  check(`${tag}: startup tab still shows starred companies`, await (async () => {
    await page.click('[data-tab-link="startups"]');
    await page.waitForSelector('[data-tracker-row="helical"]');
    return !(await page.isHidden('#export-tracker')) && await page.isHidden('#applications-content');
  })());

  // CSV export of applications.
  await page.goto(`${base}#/tracker/programmes`, { waitUntil: 'networkidle' });
  const [csvDownload] = await Promise.all([page.waitForEvent('download'), page.click('#export-applications')]);
  const csv = await readFile(await csvDownload.path(), 'utf8');
  check(`${tag}: applications CSV export`, csv.replace(/^\uFEFF/, '').startsWith('id,company,programme,type,cycle,stage') && csv.includes(JIC) && csv.includes('Interview'), JSON.stringify(csv.slice(0, 80)));

  // Calendar: all saved, then one programme.
  const [allIcs] = await Promise.all([page.waitForEvent('download'), page.click('#applications-ics')]);
  const all = await readFile(await allIcs.path(), 'utf8');
  await page.goto(`${base}#/programmes/${JIC}`, { waitUntil: 'networkidle' });
  const [oneIcs] = await Promise.all([page.waitForEvent('download'), page.click(`[data-programme-ics="${JIC}"]`)]);
  const one = await readFile(await oneIcs.path(), 'utf8');
  const valid = text => text.startsWith('BEGIN:VCALENDAR\r\n') && text.trimEnd().endsWith('END:VCALENDAR')
    && text.includes('DTSTART;VALUE=DATE:20270115') && text.includes('SUMMARY:Deadline: John Innes Centre')
    && text.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75);
  check(`${tag}: .ics downloads hold the confirmed deadline`, valid(all) && valid(one) && oneIcs.suggestedFilename() === `${JIC}.ics`);
  // Expected dates never go in a calendar.
  await page.goto(`${base}#/programmes/astrazeneca-uk-summer-internships-2027`, { waitUntil: 'networkidle' });
  check(`${tag}: expected dates are not offered as calendar events`, await page.locator('[data-programme-ics]').count() === 0
    && (await page.textContent('.calendar-note')).includes('Only confirmed dates'));

  // Cross-links both ways.
  await page.goto(base, { waitUntil: 'networkidle' });
  const toProgrammes = await page.locator('.crosslink a[href="#/programmes"]').count();
  await page.goto(`${base}#/programmes`, { waitUntil: 'networkidle' });
  const toStartups = await page.locator('.crosslink a[href="#/"]').count();
  check(`${tag}: cross-links between startups and programmes`, toProgrammes === 1 && toStartups === 1);

  // Illustrations: each drawing is inlined (so it follows the theme), decorative
  // ones are hidden from screen readers, and arriving drawings move nothing.
  await page.goto(`${base}#/programmes`, { waitUntil: 'networkidle' });
  const plate = page.locator('[data-art="plate-placements"]');
  await plate.locator('svg').waitFor({ timeout: 5000 }).catch(() => {});
  const drawn = await plate.evaluate(el => ({
    svg: !!el.querySelector('svg path'), hidden: el.getAttribute('aria-hidden') === 'true',
    ink: getComputedStyle(el.querySelector('svg') || el).fill, colour: getComputedStyle(el).color,
    caption: el.parentElement.querySelector('figcaption')?.textContent,
  }));
  check(`${tag}: the page plate is drawn inline in the theme's ink`, drawn.svg && drawn.hidden && drawn.ink === drawn.colour
    && drawn.caption === 'Pl. 2 · Lab notebook and calendar', JSON.stringify(drawn));
  await page.goto(`${base}#/company/no-such-company`, { waitUntil: 'networkidle' });
  const art = page.locator('.view:not([hidden]) .state-art');
  const before = await art.boundingBox();
  await art.locator('svg').waitFor({ timeout: 5000 }).catch(() => {});
  const after = await art.boundingBox();
  check(`${tag}: the 404 drawing loads without moving the page`, await art.locator('svg').count() === 1 && before && after
    && Math.abs(before.height - after.height) < 1 && Math.abs(before.width - after.width) < 1, JSON.stringify({ before, after }));
}

for (const width of [1440, 390]) for (const scheme of ['light', 'dark']) await run(width, scheme);
await browser.close();
server.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exitCode = failures ? 1 : 0;
