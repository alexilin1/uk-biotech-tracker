#!/usr/bin/env node
// Screenshots of every page at 1440px and 390px, light and dark, for design
// reviews (design/before-after/). Serves the site itself with no backend.
//   node scripts/shoot-pages.mjs <out-folder> [page-name ...]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
}
for (const name of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY']) delete process.env[name];
const { createServer } = await import('./dev-server.mjs');

const out = process.argv[2] || 'design/before-after/after';
const only = process.argv.slice(3);
mkdirSync(out, { recursive: true });

export const PAGES = [
  ['home', '#/'],
  ['company', '#/company/epilepsygtx'],
  ['for-you', '#/for-you'],
  ['new', '#/new'],
  ['events', '#/events'],
  ['placements', '#/programmes'],
  ['placements-timeline', '#/programmes?view=timeline'],
  ['placement', '#/programmes/jic-undergraduate-summer-school-2027'],
  ['placement-company', '#/programmes/company/john-innes-centre'],
  ['placements-guide', '#/programmes/guide'],
  ['my-list', '#/tracker'],
  ['my-list-placements', '#/tracker/programmes'],
  ['fields', '#/fields'],
  ['investors', '#/investors'],
  ['method', '#/method'],
  ['outreach-guide', '#/outreach'],
  ['for-founders', '#/for-founders'],
  ['privacy', '#/privacy'],
  ['not-found', '#/company/no-such-company'],
];

// A student part-way through: starred companies, one emailed with a follow-up due, saved placements.
const today = new Date();
const iso = days => new Date(today.getTime() - days * 864e5).toISOString().slice(0, 10);
const STORAGE = {
  'bt-stars': ['epilepsygtx', 'cellvoyant', 'neela-biotech'],
  'bt-tracker': {
    epilepsygtx: { status: 'emailed', changed: iso(9), note: 'Wrote to the CSO', outreach: { sentOn: iso(9), role: 'CSO', name: 'Dimitri Kullmann', variant: 'spinout', subject: 'EpilepsyGTx + a biochemistry student', subjectStyle: 'intro', words: 93, tone: 'formal', followUps: [], repliedOn: '', outcome: '', closedOn: '' } },
    cellvoyant: { status: 'replied', changed: iso(3), note: '' },
    'neela-biotech': { status: 'none', changed: iso(1), note: '' },
  },
  'bt-applications': {
    'jic-undergraduate-summer-school-2027': { stage: 'applied', changed: iso(2), note: 'Chose plant pathology projects', added: iso(6) },
    'immunocore-yii-infectious-diseases-research-2027': { stage: 'interested', changed: iso(1), note: '', added: iso(1) },
  },
};

const server = createServer();
await new Promise(resolve => server.listen(0, resolve));
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
for (const [width, scheme] of [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']]) {
  const mobile = width < 600;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, colorScheme: scheme, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' });
  await context.addInitScript(values => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value));
  }, STORAGE);
  const page = await context.newPage();
  for (const [name, hash] of PAGES) {
    if (only.length && !only.includes(name)) continue;
    await page.goto(base + hash, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    const height = Math.min(await page.evaluate(() => document.documentElement.scrollHeight), mobile ? 3200 : 2600);
    await page.screenshot({ path: `${out}/${name}-${width}-${scheme}.jpg`, type: 'jpeg', quality: 72, clip: { x: 0, y: 0, width, height } , fullPage: true });
  }
  await context.close();
}
await browser.close();
server.close();
console.log(`Saved to ${out}`);
