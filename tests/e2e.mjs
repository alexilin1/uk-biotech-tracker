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
//   - no console errors or warnings on any page

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml' };

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
}

// A tiny static server. The analytics script Vercel serves is stubbed out.
const server = http.createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  if (path === '/_vercel/insights/script.js') {
    response.writeHead(200, { 'content-type': 'text/javascript' }).end('');
    return;
  }
  const file = normalize(join(root, path === '/' ? 'index.html' : path));
  if (!file.startsWith(root)) return response.writeHead(403).end();
  try {
    response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(await readFile(file));
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, resolve));
const base = `http://localhost:${server.address().port}/`;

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
  const rows = () => page.locator('.company-row').count();

  // Hero search.
  await page.goto(base, { waitUntil: 'networkidle' });
  const total = await rows();
  await page.fill('#search', 'oxford');
  await page.press('#search', 'Enter');
  await page.waitForFunction(() => location.hash.includes('q=oxford'));
  await page.waitForTimeout(500);
  const top = await page.evaluate(() => document.querySelector('#companies').getBoundingClientRect().top);
  check(`${tag}: hero search filters and scrolls to the list`, (await rows()) < total && top < 250, `${await rows()} rows, list at ${Math.round(top)}px`);

  // Tracker statuses survive a reload.
  await page.goto(`${base}#/company/helical`, { waitUntil: 'networkidle' });
  await page.click('.company-head .star-button');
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
  await page.selectOption('#filter-origin', 'cambridge');
  await page.click('[data-quick=spinout]');
  await page.selectOption('#sort', 'intern');
  const shared = page.url();
  const list = await page.$$eval('.company-open', links => links.map(link => link.textContent));
  const fresh = await (await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme })).newPage();
  await fresh.goto(shared, { waitUntil: 'networkidle' });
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

  // Every page, for console errors and sideways scrolling.
  for (const hash of ['#/', '#/company/octopath-ai', '#/fields', '#/investors', '#/tracker', '#/method']) {
    await page.goto(base + hash, { waitUntil: 'networkidle' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (overflow) check(`${tag}: ${hash} fits the screen`, false);
  }
  check(`${tag}: no console errors or warnings`, errors.length === 0, errors.join(' | '));
  await context.close();
}

for (const width of [1440, 390]) for (const scheme of ['light', 'dark']) await run(width, scheme);
await browser.close();
server.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exitCode = failures ? 1 : 0;
