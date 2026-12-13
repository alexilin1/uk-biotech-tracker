#!/usr/bin/env node
// Frame strips of the site's motion, for design/principles.md: each clip slows
// every animation to a tenth of its speed (Chrome's animation playback rate),
// takes frames, and lays them side by side with the animation time under each.
// Serves the site itself with no backend.
//   node scripts/record-motion.mjs [out-folder] [clip-name ...]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
}
for (const name of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY']) delete process.env[name];
const { createServer } = await import('./dev-server.mjs');

const out = process.argv[2] || 'design/principles';
const only = process.argv.slice(3);
mkdirSync(out, { recursive: true });

const server = createServer();
await new Promise(resolve => server.listen(0, resolve));
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();

const RATE = 0.1;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function open(hash, { width = 1440, height = 900, scheme = 'light', seed } = {}) {
  const mobile = width < 600;
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile });
  await context.addInitScript(seed => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    for (const [key, value] of Object.entries(seed || {})) localStorage.setItem(key, value);
  }, seed);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Animation.enable');
  if (hash !== null) {
    await page.goto(base + hash);
    await page.waitForTimeout(900);
  }
  return { context, page, slow: () => cdp.send('Animation.setPlaybackRate', { playbackRate: RATE }) };
}

// The union of the boxes of `selectors`, padded and kept on screen.
async function area(page, selectors, pad = 16) {
  return page.evaluate(({ selectors, pad }) => {
    const boxes = selectors.map(sel => document.querySelector(sel)?.getBoundingClientRect()).filter(Boolean);
    const left = Math.max(0, Math.min(...boxes.map(b => b.left)) - pad);
    const top = Math.max(0, Math.min(...boxes.map(b => b.top)) - pad);
    const right = Math.min(innerWidth, Math.max(...boxes.map(b => b.right)) + pad);
    const bottom = Math.min(innerHeight, Math.max(...boxes.map(b => b.bottom)) + pad);
    return { x: left, y: top, width: right - left, height: bottom - top };
  }, { selectors, pad });
}

// Takes `count` frames of `clip`, `every` ms apart (real time), starting right
// after `trigger` (which may resolve before its animation ends).
async function frames(page, clip, trigger, { count = 6, every = 400, first = 0 } = {}) {
  const shots = [];
  const start = Date.now();
  const pending = trigger();
  if (first) await sleep(first);
  for (let i = 0; i < count; i++) {
    const at = Date.now() - start;
    shots.push({ at: Math.round(at * RATE), png: await page.screenshot({ clip }) });
    await sleep(every);
  }
  await pending;
  return shots;
}

// Lays frames out in a row (or a grid), with a caption under each.
async function strip(name, title, shots, { columns = shots.length, caption = shot => `${shot.at} ms` } = {}) {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const cells = shots.map(shot => `<figure><img src="data:image/png;base64,${shot.png.toString('base64')}"><figcaption>${caption(shot)}</figcaption></figure>`).join('');
  await page.setContent(`<!doctype html><style>
    body { margin: 0; background: #f4f1ea; font: 13px/1.4 ui-monospace, monospace; color: #47433a; }
    main { display: inline-grid; grid-template-columns: repeat(${columns}, auto); gap: 14px; padding: 18px; }
    h1 { grid-column: 1 / -1; margin: 0 0 2px; font: 600 15px/1.3 system-ui, sans-serif; color: #17150f; }
    figure { margin: 0; } img { display: block; max-width: ${columns > 3 ? 360 : 560}px; border: 1px solid #8f8778; }
    figcaption { margin-top: 6px; }
  </style><main><h1>${title}</h1>${cells}</main>`);
  await page.waitForFunction(() => [...document.images].every(image => image.complete));
  writeFileSync(join(out, `${name}.png`), await page.locator('main').screenshot());
  await page.close();
  console.log(`Wrote ${name}.png`);
}

const STARS = { 'bt-stars': JSON.stringify(['helical']) };

const CLIPS = {
  async '01-squash'() {
    const { context, page, slow } = await open('#/');
    const star = page.locator('#company-list .company-row .star-button').nth(1);
    await star.scrollIntoViewIfNeeded();
    const box = await star.boundingBox();
    const clip = { x: box.x - 40, y: box.y - 24, width: box.width + 80, height: box.height + 48 };
    await slow();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const shots = await frames(page, clip, async () => {
      await page.mouse.down();
      await sleep(1600);
      await page.mouse.up();
    }, { count: 8, every: 380 });
    await strip('01-squash', '1 · Squash: the star squashes to 0.96 while pressed, then settles (frames at 1/10 speed)', shots, { columns: 4 });
    await context.close();
  },

  async '02-anticipation'() {
    const { context, page, slow } = await open('#/company/epilepsygtx');
    await page.fill('#builder-to', 'ada@lab.ac.uk');
    await page.focus('#builder-noticed');
    const button = page.locator('#builder-mark-sent');
    await button.scrollIntoViewIfNeeded();
    const clip = await area(page, ['#builder-mark-sent'], 20);
    await slow();
    const shots = await frames(page, clip, async () => {
      await button.hover();
      await sleep(900);
      await page.mouse.down();
      await sleep(1200);
    }, { count: 6, every: 380 });
    await page.mouse.up();
    await strip('02-anticipation', '2 · Anticipation: the send icon pulls back on hover, then shoots forward on press', shots);
    await context.close();
    const palette = await open('#/');
    await palette.slow();
    const clip2 = { x: 320, y: 0, width: 800, height: 520 };
    const shots2 = await frames(palette.page, clip2, () => palette.page.keyboard.press('Control+k'), { count: 5, every: 400 });
    await strip('02-anticipation-palette', '2 · Anticipation: the Ctrl K palette scales up from 0.98', shots2);
    await palette.context.close();
  },

  async '03-staging'() {
    const { context, page, slow } = await open(null);
    await slow();
    const shots = await frames(page, { x: 0, y: 0, width: 1440, height: 640 }, () => page.goto(base + '#/'), { count: 6, every: 1500, first: 600 });
    await strip('03-staging', '3 · Staging: on load the gel runs first, then the headline, pitch and search settle in', shots, { columns: 3 });
    await context.close();
    const quiz = await open('#/for-you', { width: 390, height: 844 });
    const q = quiz.page;
    const clip = await area(q, ['.quiz-stage'], 8);
    const before = await q.screenshot({ clip });
    await q.locator('.quiz-question:not([hidden]) [data-answer]').first().click();
    await q.click('[data-quiz-next]');
    await q.waitForTimeout(400);
    const after = await q.screenshot({ clip: await area(q, ['.quiz-stage'], 8) });
    await strip('03-staging-quiz', '3 · Staging: the quiz shows one question at a time', [{ at: 'question 1', png: before }, { at: 'after Next: question 2', png: after }], { caption: shot => shot.at });
    await quiz.context.close();
  },

  async '04-pose-to-pose'() {
    const { context, page, slow } = await open('#/');
    const clip = await area(page, ['#gel .gel-plate'], 10);
    await slow();
    const shots = await frames(page, clip, () => page.click('.gel-lane[data-lane="ai"]'), { count: 6, every: 500 });
    await strip('04-pose-to-pose', '4 · Pose to pose: choosing a lane fades the bands that no longer match and FLIPs the lanes into their new order', shots, { columns: 3 });
    await context.close();
  },

  async '05-follow-through'() {
    const { context, page, slow } = await open('#/', { width: 390, height: 844 });
    const star = page.locator('#company-list .company-row .star-button').first();
    await star.scrollIntoViewIfNeeded();
    await slow();
    const shots = await frames(page, { x: 0, y: 644, width: 390, height: 200 }, () => star.click(), { count: 6, every: 450, first: 300 });
    await strip('05-follow-through', '5 · Follow-through: the toast stops, then its tick settles a beat later', shots);
    await context.close();
  },

  async '07-arcs'() {
    const { context, page, slow } = await open('#/');
    const star = page.locator('#company-list .company-row .star-button').first();
    await page.evaluate(() => scrollTo(0, document.querySelector('#company-list .company-row').getBoundingClientRect().top + scrollY - 420));
    await page.waitForTimeout(300);
    await slow();
    const shots = await frames(page, { x: 600, y: 0, width: 840, height: 640 }, () => star.click(), { count: 6, every: 700 });
    await strip('07-arcs', '7 · Arcs: a dot flies on a curve from the star to My list, and the count ticks up', shots, { columns: 3 });
    await context.close();
  },

  async '08-secondary-action'() {
    const { context, page, slow } = await open('#/company/epilepsygtx');
    await page.fill('#builder-to', 'ada@lab.ac.uk');
    await page.focus('#builder-noticed');
    await page.locator('#copy-email').scrollIntoViewIfNeeded();
    const clip = await area(page, ['#copy-email'], 24);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await slow();
    const shots = await frames(page, clip, () => page.click('#copy-email'), { count: 6, every: 450 });
    await strip('08-secondary-action', '8 · Secondary action: Copy draws a tick and gives one short ring', shots);
    await context.close();
  },

  async '10-exaggeration'() {
    const { context, page, slow } = await open('#/company/epilepsygtx');
    await page.locator('#builder-to').scrollIntoViewIfNeeded();
    await page.fill('#builder-to', 'ada at lab');
    const clip = await area(page, ['#builder-to', '#builder-to-hint'], 16);
    await slow();
    const shots = await frames(page, clip, () => page.focus('#builder-noticed'), { count: 6, every: 400 });
    await strip('10-exaggeration-shake', '10 · Exaggeration: a wrong address shakes once and says why', shots, { columns: 3 });
    await context.close();
    const offer = await open('#/company/epilepsygtx', { seed: { 'bt-stars': JSON.stringify(['epilepsygtx']), 'bt-tracker': JSON.stringify({ epilepsygtx: { status: 'replied', changed: '2026-12-01', note: '' } }) } });
    const select = offer.page.locator('#company-outreach [data-status]');
    await select.scrollIntoViewIfNeeded();
    const clip2 = await area(offer.page, ['#company-outreach'], 40);
    await offer.slow();
    const shots2 = await frames(offer.page, { ...clip2, height: Math.min(clip2.height + 60, 400) }, () => select.selectOption('offer'), { count: 6, every: 500 });
    await strip('10-exaggeration-offer', '10 · Exaggeration: an offer is the biggest moment on the site (burst, tick, message)', shots2, { columns: 3 });
    await offer.context.close();
  },

  async '11-tilt'() {
    const { context, page } = await open('#/company/epilepsygtx');
    const tile = page.locator('.specimen-tile');
    const box = await tile.boundingBox();
    const clip = { x: box.x - 30, y: box.y - 30, width: box.width + 60, height: box.height + 60 };
    const shots = [];
    for (const [fx, fy, label] of [[0.5, 0.5, 'rest'], [0.05, 0.1, 'pointer top left'], [0.95, 0.9, 'pointer bottom right']]) {
      if (label === 'rest') await page.mouse.move(10, 10);
      else await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy, { steps: 6 });
      await page.waitForTimeout(400);
      shots.push({ at: label, png: await page.screenshot({ clip }) });
    }
    await strip('11-tilt', '11 · Depth: the specimen tile tilts up to 4° in perspective under a fine pointer', shots, { caption: shot => shot.at });
    await context.close();
  },

  async '12-appeal'() {
    const { context, page, slow } = await open('#/');
    await page.locator('#export-view').scrollIntoViewIfNeeded();
    const clip = await area(page, ['#export-view'], 20);
    await slow();
    const shots = await frames(page, clip, () => page.click('#export-view'), { count: 5, every: 450 });
    await strip('12-appeal-progress', '12 · Appeal: an export fills its progress bar, then ticks', shots);
    await context.close();
    const states = await open('#/nope');
    const notFound = await states.page.screenshot({ clip: { x: 0, y: 60, width: 1440, height: 520 } });
    await states.page.goto(base + '#/?q=zzzzqq');
    await states.page.waitForTimeout(600);
    await states.page.locator('#company-list').scrollIntoViewIfNeeded();
    const empty = await states.page.screenshot({ clip: await area(states.page, ['#company-list'], 10) });
    await strip('12-appeal-states', '12 · Appeal: designed 404 and empty states (the empty gel)', [{ at: '404', png: notFound }, { at: 'no results', png: empty }], { columns: 1, caption: shot => shot.at });
    await states.context.close();
  },

  async '14-hit-areas'() {
    // Each control's real hit area, found by probing outwards from its centre
    // (as tests/e2e-motion.mjs does), drawn as a dashed box over the page.
    const outline = page => page.evaluate(() => {
      const controls = [...document.querySelectorAll('a[href], button, select, input, summary')]
        .filter(element => { const box = element.getBoundingClientRect(); return box.width && box.height && box.bottom > 0 && box.top < innerHeight; });
      const boxes = controls.map(element => {
        const box = element.getBoundingClientRect();
        const hits = (x, y) => { const found = document.elementFromPoint(x, y); return found === element || element.contains(found); };
        const reach = (dx, dy) => { let n = 0; while (n < 24 && hits(box.left + box.width / 2 + dx * (box.width / 2 + n + 1), box.top + box.height / 2 + dy * (box.height / 2 + n + 1))) n += 1; return n; };
        return { left: box.left - reach(-1, 0), top: box.top - reach(0, -1), right: box.right + reach(1, 0), bottom: box.bottom + reach(0, 1) };
      });
      for (const b of boxes) {
        const mark = document.createElement('div');
        Object.assign(mark.style, { position: 'fixed', left: `${b.left}px`, top: `${b.top}px`, width: `${b.right - b.left}px`, height: `${b.bottom - b.top}px`, outline: '1.5px dashed #ff4f00', outlineOffset: '-1px', background: '#ff4f0014', pointerEvents: 'none', zIndex: 9999 });
        document.body.append(mark);
      }
    });
    const shots = [];
    const desktop = await open('#/');
    await desktop.page.evaluate(() => scrollTo(0, document.querySelector('#company-list .company-row').getBoundingClientRect().top + scrollY - 260));
    await desktop.page.waitForTimeout(300);
    await outline(desktop.page);
    shots.push({ at: '1440: the list (rows, stars, website icons, figures)', png: await desktop.page.screenshot({ clip: { x: 0, y: 60, width: 1440, height: 560 } }) });
    await desktop.context.close();
    const phone = await open('#/company/epilepsygtx', { width: 390, height: 844 });
    await outline(phone.page);
    shots.push({ at: '390: a company page and its action bar', png: await phone.page.screenshot() });
    await phone.context.close();
    await strip('14-hit-areas', '14 · Bigger hit areas: the dashed boxes are what answers a click or tap (44 x 44 px or more)', shots, { caption: shot => shot.at });
  },

  async '18-postel'() {
    const { context, page } = await open('#/company/epilepsygtx');
    await page.locator('#builder-to').scrollIntoViewIfNeeded();
    await page.fill('#builder-to', '  Ada Lovelace <ada@lab.ac.uk> ');
    await page.fill('#builder-proof-link', 'github.com/ada/engine');
    const clip = await area(page, ['#builder-to', '#builder-proof-link'], 30);
    const typed = await page.screenshot({ clip });
    await page.focus('#builder-noticed');
    await page.waitForTimeout(300);
    const cleaned = await page.screenshot({ clip: await area(page, ['#builder-to', '#builder-proof-link'], 30) });
    await strip('18-postel', '18 · Postel: a pasted "Name <address>" and a link without https:// are tidied when you leave the field', [{ at: 'as typed', png: typed }, { at: 'after leaving the field', png: cleaned }], { caption: shot => shot.at });
    await context.close();
  },
};

for (const [name, clip] of Object.entries(CLIPS)) {
  if (only.length && !only.some(part => name.includes(part))) continue;
  try {
    await clip();
  } catch (error) {
    console.error(`${name}: ${error.message.split('\n')[0]}`);
    process.exitCode = 1;
  }
}
await browser.close();
server.close();
