#!/usr/bin/env node
// Motion and feedback in a real browser, at 1440px and 390px, light and dark
// (the 12 principles of animation and the laws of UX; see motion.js):
//   - starring a company: the star squashes, a star flies in an arc to
//     "My list" and the count bumps; unstarring stays quiet
//   - reduced motion: none of it, and the star still works
//   - small icons have hit areas of about 44px (the star, the website icon, the figures),
//     and a scan of ten pages finds no control under 44 x 44 px
//   - "/" jumps to the search, Escape clears it (shortcuts people know)
//   - forgiving search: any case, accents, "&" or "and", words in any order
//   - the email builder tidies a pasted "Name <address>" and a link without https://
//   - a deep link to a guide section draws the eye to it
//   - feedback: a wrong field shakes and says why; exports tick; the first
//     email sent and an offer get the biggest moments; with reduced motion the
//     toast still lands, without moving
//   - the home page doesn't jump as it loads (CLS < 0.1), and the gel fits its space
//   - no console errors, and nothing wider than the screen
//
//   node tests/e2e-motion.mjs

import { createRequire } from 'node:module';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
}

for (const name of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'HASH_SALT']) delete process.env[name];
const { createServer } = await import('../scripts/dev-server.mjs');
const server = createServer();
await new Promise(resolve => server.listen(0, resolve));
const base = `http://localhost:${server.address().port}/`;

let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures += 1;
};

async function newPage(browser, width, scheme, { reducedMotion = 'no-preference' } = {}) {
  const mobile = width < 600;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, colorScheme: scheme, reducedMotion, hasTouch: mobile, isMobile: mobile });
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, errors };
}

const fitsScreen = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const rowCount = async page => {
  await page.waitForFunction(() => !document.querySelector('#company-list[aria-busy="true"]'));
  return page.locator('#company-list .company-row').count();
};

// The size of the area that answers a tap, probed from the element's centre outwards.
const hitSize = (page, selector) => page.evaluate(sel => {
  const element = document.querySelector(sel);
  element.scrollIntoView({ block: 'center', behavior: 'instant' });
  const box = element.getBoundingClientRect();
  const hits = (x, y) => {
    const found = document.elementFromPoint(x, y);
    return found === element || element.contains(found);
  };
  const reach = (dx, dy) => {
    let n = 0;
    while (n < 24 && hits(box.left + box.width / 2 + dx * (box.width / 2 + n + 1), box.top + box.height / 2 + dy * (box.height / 2 + n + 1))) n += 1;
    return n;
  };
  return { width: Math.round(box.width + reach(-1, 0) + reach(1, 0)), height: Math.round(box.height + reach(0, -1) + reach(0, 1)) };
}, selector);

async function home(browser, width, scheme) {
  const tag = `${width} ${scheme}: motion`;
  const { context, page, errors } = await newPage(browser, width, scheme);
  await context.addInitScript(() => {
    window.shifts = 0;
    new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.shifts += entry.value; })
      .observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto(`${base}#/`);
  await page.waitForSelector('#company-list .company-row');
  await page.waitForTimeout(300);

  // Doherty / CLS: the gel's space is held before it is drawn, so nothing jumps;
  // and its key sits clear of the caption below.
  const shift = await page.evaluate(() => window.shifts);
  check(`${tag}: the page doesn't jump as it loads (CLS < 0.1)`, shift < 0.1, shift.toFixed(3));
  const clear = await page.evaluate(() => {
    const key = document.querySelector('#gel .gel-key').getBoundingClientRect();
    return key.bottom <= document.getElementById('gel-result').getBoundingClientRect().top + 1;
  });
  check(`${tag}: the gel's key doesn't overlap the text below`, clear);

  // Starring: squash, the arc to "My list", the count bump.
  const star = page.locator('#company-list .company-row .star-button').first();
  await star.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    window.bumped = false;
    new MutationObserver(() => { if (document.querySelector('.is-bumped')) window.bumped = true; })
      .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  await star.click();
  check(`${tag}: starring squashes the star`, await star.evaluate(button => button.classList.contains('is-starring')));
  check(`${tag}: a star flies to My list`, await page.locator('.flying-dot').count() === 1);
  await page.waitForFunction(() => !document.querySelector('.flying-dot'), null, { timeout: 2000 });
  check(`${tag}: …and lands, bumping the count (or the menu button on a phone)`, await page.evaluate(() => window.bumped));
  check(`${tag}: the star is pressed`, await star.getAttribute('aria-pressed') === 'true');
  await page.waitForTimeout(400);
  await star.click();
  check(`${tag}: unstarring stays quiet`, await page.locator('.flying-dot').count() === 0 && await star.getAttribute('aria-pressed') === 'false');

  // Hit areas.
  const starHit = await hitSize(page, '#company-list .company-row .star-button');
  check(`${tag}: the star's hit area is about a fingertip`, starHit.height >= 42 && starHit.width >= 40, JSON.stringify(starHit));
  const siteHit = await hitSize(page, '#company-list .row-website');
  check(`${tag}: the website icon's hit area is larger than it looks`, siteHit.width >= 36 && siteHit.height >= 36, JSON.stringify(siteHit));
  const figureHit = await hitSize(page, '#company-list .company-row .why-button');
  check(`${tag}: the figures' hit area is 44px tall`, figureHit.height >= 42, JSON.stringify(figureHit));

  // "/" jumps to the search; Escape clears it.
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('/');
  check(`${tag}: "/" jumps to the search`, await page.evaluate(() => document.activeElement?.id === 'search'));
  const all = await rowCount(page);

  // Forgiving search.
  await page.keyboard.type('OXFORD');
  await page.waitForTimeout(400);
  const oxford = await rowCount(page);
  check(`${tag}: search ignores case`, oxford > 0 && oxford < all, `${oxford} of ${all}`);
  check(`${tag}: typing doesn't animate the rows (used most, animated least)`, await page.locator('#company-list .company-row.is-arriving').count() === 0);
  await page.fill('#search', 'therapy gene');
  await page.waitForTimeout(400);
  const swapped = await rowCount(page);
  await page.fill('#search', 'gene therapy');
  await page.waitForTimeout(400);
  check(`${tag}: words in any order`, swapped >= await rowCount(page) && swapped > 0, `${swapped}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check(`${tag}: Escape clears the search`, await page.inputValue('#search') === '' && await rowCount(page) === all);

  check(`${tag}: fits the screen`, await fitsScreen(page));
  check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

async function reduced(browser, width, scheme) {
  const tag = `${width} ${scheme}: reduced motion`;
  const { context, page, errors } = await newPage(browser, width, scheme, { reducedMotion: 'reduce' });
  await page.goto(`${base}#/`);
  await page.waitForSelector('#company-list .company-row');
  const star = page.locator('#company-list .company-row .star-button').first();
  await star.click();
  check(`${tag}: the star works with no motion`, await star.getAttribute('aria-pressed') === 'true' && await page.locator('.flying-dot, .is-starring').count() === 0);
  check(`${tag}: the feedback still lands: the toast says so`, /Added to My list/.test(await page.locator('.toasts').textContent()));
  const moving = await page.evaluate(() => [...document.querySelectorAll('.toast, .toast *')]
    .some(element => element.getAnimations().some(animation => animation.playState === 'running' && animation.effect?.getTiming().duration > 1)));
  check(`${tag}: nothing in it moves`, !moving);
  check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

async function builderAndGuide(browser, width, scheme) {
  const tag = `${width} ${scheme}: tidy input`;
  const { context, page, errors } = await newPage(browser, width, scheme);
  await page.goto(`${base}#/company/epilepsygtx`);
  await page.waitForSelector('#builder-to');
  await page.fill('#builder-to', 'Dr Ada Lovelace <ada@lab.ac.uk>');
  await page.fill('#builder-proof-link', 'github.com/ada/engine');
  await page.focus('#builder-noticed');
  check(`${tag}: a pasted "Name <address>" becomes the address`, await page.inputValue('#builder-to') === 'ada@lab.ac.uk');
  check(`${tag}: a link gets its https://`, await page.inputValue('#builder-proof-link') === 'https://github.com/ada/engine');
  check(`${tag}: the Gmail link is addressed to it`, (await page.getAttribute('#send-gmail', 'href')).includes('to=ada%40lab.ac.uk'));
  check(`${tag}: the email carries the full link`, /https:\/\/github\.com\/ada\/engine/.test(await page.inputValue('#email-draft')));

  await page.goto(`${base}#/outreach/follow-ups`);
  await page.waitForSelector('#outreach-follow-ups');
  check(`${tag}: a deep link to a guide section draws the eye to it`, await page.evaluate(() => Boolean(document.getElementById('outreach-follow-ups').closest('section')?.classList.contains('is-spotlit'))));
  check(`${tag}: fits the screen`, await fitsScreen(page));
  check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

// The feedback moments: a wrong address shakes and says why; an export ticks
// and toasts; the first email sent and an offer get the most motion on the site.
async function feedback(browser, width, scheme) {
  const tag = `${width} ${scheme}: feedback`;
  const { context, page, errors } = await newPage(browser, width, scheme);
  await page.goto(`${base}#/company/epilepsygtx`);
  await page.waitForSelector('#builder-to');
  await page.fill('#builder-to', 'ada at lab');
  await page.focus('#builder-noticed');
  check(`${tag}: a wrong email address is flagged, shaken and explained`, await page.getAttribute('#builder-to', 'aria-invalid') !== null
    && await page.locator('#builder-to[data-error-flash]').count() === 1 && /needs a name, an @/.test(await page.textContent('#builder-to-hint')));
  await page.fill('#builder-to', 'ada@lab.ac.uk');
  await page.focus('#builder-noticed');
  check(`${tag}: …and cleared once it is right`, await page.getAttribute('#builder-to', 'aria-invalid') === null);

  await page.locator('#builder-mark-sent').scrollIntoViewIfNeeded();
  await page.click('#builder-mark-sent');
  check(`${tag}: the first email sent is celebrated`, await page.locator('.burst').count() === 1 && /first email/.test(await page.textContent('.toasts')));
  await page.selectOption('#company-outreach [data-status]', 'offer');
  check(`${tag}: an offer gets the biggest moment`, await page.locator('.burst').count() >= 1 && /An offer from EpilepsyGTx/.test(await page.textContent('.toasts')));

  await page.goto(`${base}#/`);
  await page.waitForSelector('#company-list .company-row');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export-view')]);
  check(`${tag}: the export downloads, ticks and says so`, Boolean(download) && await page.locator('#export-view .tick-mark').count() === 1
    && /Exported \d+ companies/.test(await page.textContent('.toasts')));
  check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

// Fitts: every control answers a 44 x 44 px tap, on a phone and a desktop.
// Two documented exceptions: the gel's lanes (tall but narrow on a phone; every
// field is also a 44px chip under More filters) and the Fields page's name
// lists (24px rows, the WCAG AA minimum, so 370 names stay scannable).
const { smallTargets } = await import('./lib/hit-targets.mjs');
async function hitAreas(browser, width, scheme) {
  if (scheme === 'dark') return;
  const { context, page, errors } = await newPage(browser, width, scheme);
  for (const hash of ['#/', '#/company/epilepsygtx', '#/programmes', '#/programmes/jic-undergraduate-summer-school-2027', '#/events', '#/tracker', '#/for-you', '#/fields', '#/investors', '#/new']) {
    await page.goto(`${base}${hash}`);
    await page.waitForTimeout(600);
    const targets = await page.evaluate(`(${smallTargets})()`);
    const small = targets.filter(target => {
      if (/gel-lane/.test(target.kind)) return target.height < 44 || target.width < 24;
      if (/name-link/.test(target.kind)) return target.height < 24;
      return target.height < 44 || target.width < 44;
    });
    check(`${width}: hit areas on ${hash} are at least 44px`, small.length === 0, small.map(t => `${t.kind} ${t.width}x${t.height} "${t.label}"`).join('; '));
  }
  check(`${width}: hit areas: no console errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

const browser = await chromium.launch();
for (const width of [1440, 390]) for (const scheme of ['light', 'dark']) for (const flow of [home, reduced, builderAndGuide, feedback, hitAreas]) await flow(browser, width, scheme);
await browser.close();
server.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exitCode = failures ? 1 : 0;
