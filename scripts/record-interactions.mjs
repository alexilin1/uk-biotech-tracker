#!/usr/bin/env node
// Short videos of key interactions (filtering, opening a company, starring,
// the Outreach coach, the hero), at 1440 and 390, for design reviews.
//   node scripts/record-interactions.mjs <out-folder>
import { createRequire } from 'node:module';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
for (const name of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY']) delete process.env[name];
const { createServer } = await import('./dev-server.mjs');

const out = process.argv[2] || 'design/after/videos';
mkdirSync(out, { recursive: true });
const server = createServer();
await new Promise(r => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const pause = (page, ms = 700) => page.waitForTimeout(ms);

const SCENES = {
  async hero(page) { await page.goto(base + '#/', { waitUntil: 'load' }); await pause(page, 2500); await page.mouse.wheel(0, 900); await pause(page, 1500); },
  async filtering(page) {
    await page.goto(base + '#/', { waitUntil: 'networkidle' }); await pause(page);
    await page.locator('#search').scrollIntoViewIfNeeded();
    await page.locator('#search').pressSequentially('oxford', { delay: 90 }); await pause(page, 900);
    await page.fill('#search', ''); await pause(page, 500);
    await page.locator('[data-quick=spinout]').scrollIntoViewIfNeeded(); await pause(page, 400);
    await page.click('[data-quick=spinout]'); await pause(page, 900);
    await page.click('[data-quick=spinout]'); await pause(page, 900);
  },
  async opencompany(page) {
    await page.goto(base + '#/', { waitUntil: 'networkidle' }); await pause(page);
    const row = page.locator('.company-row a').first();
    await row.scrollIntoViewIfNeeded(); await pause(page, 500);
    await row.click(); await pause(page, 1200);
    await page.goBack(); await pause(page, 1200);
  },
  async starring(page) {
    await page.goto(base + '#/', { waitUntil: 'networkidle' }); await pause(page);
    const star = page.locator('[data-star]:visible').first();
    await star.scrollIntoViewIfNeeded(); await pause(page, 500);
    await star.click(); await pause(page, 1400);
    await star.click(); await pause(page, 900);
  },
  async outreach(page) {
    await page.goto(base + '#/company/epilepsygtx', { waitUntil: 'networkidle' }); await pause(page);
    await page.locator('#outreach-builder').scrollIntoViewIfNeeded(); await pause(page, 600);
    await page.click('[data-use-example]'); await pause(page, 900);
    await page.locator('#builder-group').pressSequentially('the Kullmann lab at UCL', { delay: 40 }); await pause(page, 600);
    await page.click('label.choice-chip:has(input[name="builder-offer"][value="lab"])'); await pause(page, 1200);
  },
};

for (const [width, height] of [[1440, 900], [390, 844]]) {
  const mobile = width < 600;
  for (const [name, scene] of Object.entries(SCENES)) {
    const dir = `${out}/.tmp-${name}-${width}`;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, recordVideo: { dir, size: { width: Math.min(width, 1280), height: Math.round(height * Math.min(width, 1280) / width) } } });
    const page = await context.newPage();
    try { await scene(page); } catch (err) { console.warn(`${name} ${width}: ${err.message.split('\n')[0]}`); }
    const video = page.video();
    await context.close();
    renameSync(await video.path(), `${out}/${name}-${width}.webm`);
    rmSync(dir, { recursive: true, force: true });
  }
}
await browser.close(); server.close();
console.log(`Saved to ${out}`);
