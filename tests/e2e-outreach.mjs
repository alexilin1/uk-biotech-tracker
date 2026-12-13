#!/usr/bin/env node
// The Outreach coach in a real browser, at 1440px and 390px, light and dark:
//   - the builder on a company page: prefilled from the profile, the default
//     variant and recipient, building an email end to end, the live checklist
//     (with screen-reader labels), the word meter, and banned phrases
//   - Gmail, Outlook and mailto links carrying the exact subject and body,
//     including £, accents and line breaks
//   - switching variants (keyboard only), and the builder on a programme page
//   - existing tracker data, and the old one-line hook, still working
//   - no console errors, and nothing wider than the screen
//
//   node tests/e2e-outreach.mjs            (E2E_SHOTS=<folder> saves screenshots)

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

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

const { PROGRAMMES } = await import('../programmes.js');
const programme = PROGRAMMES.find(item => item.id === 'jic-undergraduate-summer-school-2027') || PROGRAMMES[0];

let failures = 0;
export const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures += 1;
};

export async function shot(page, name, selector) {
  const dir = process.env.E2E_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.waitForTimeout(300);
  if (selector) await page.locator(selector).first().screenshot({ path: `${dir}/${name}.png` });
  else await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}

const PROFILE = { answers: { course: 'biochem', year: 'second', placement: 'no', skills: ['wet-lab'], interests: ['gene'], places: ['London'], timing: ['summer'], visa: 'no' }, updatedAt: 1 };

async function newPage(browser, width, scheme, storage = {}) {
  const context = await browser.newContext({ viewport: { width, height: width > 600 ? 900 : 844 }, colorScheme: scheme });
  await context.addInitScript(values => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value));
  }, storage);
  const page = await context.newPage();
  const errors = [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, errors };
}

const fitsScreen = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const summary = page => page.textContent('#check-summary');
const failing = page => page.$$eval('#builder-checks .is-fail', items => items.map(item => item.textContent.replace(/\s+/g, ' ').trim()));

async function builder(browser, width, scheme) {
  const tag = `${width} ${scheme}: builder`;
  const { context, page, errors } = await newPage(browser, width, scheme, {
    'bt-profile': PROFILE,
    'bt-me': { name: 'Zoë', hook: 'I ran Western blots in my summer project' },
    'bt-stars': ['helical'],
    'bt-tracker': { helical: { status: 'emailed', changed: '2026-12-01', note: 'Wrote to the CSO' } },
  });
  await page.goto(`${base}#/company/epilepsygtx`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#outreach-builder');

  check(`${tag}: a UCL spinout starts on the spinout variant`, await page.isChecked('input[name="builder-variant"][value="spinout"]'));
  check(`${tag}: course and year come from the For you profile`, await page.inputValue('#builder-course') === 'Biochemistry' && await page.inputValue('#builder-year') === 'second');
  check(`${tag}: the old one-line hook becomes the proof point`, await page.inputValue('#builder-proof') === 'I ran Western blots in my summer project');
  check(`${tag}: lab work suggests the CSO from our data`, (await page.locator('#builder-recipient option:checked').textContent()).includes('Kullmann'));
  check(`${tag}: the recipient has role guidance`, /founder or CEO, or to the CSO/.test(await page.textContent('#builder-recipient-hint')));
  check(`${tag}: no email addresses are guessed`, await page.locator('#outreach-builder a[href^="mailto:"]:not(#send-mailto)').count() === 0
    && /never guess/i.test(await page.textContent('#outreach-builder')));
  check(`${tag}: placeholders fail until filled`, /placeholders/i.test((await failing(page)).join(' ')));

  // Build it: use the example from our data, then make it the student's own.
  await page.click('[data-use-example]');
  check(`${tag}: “Use it as a start” fills in a real fact`, /\$33M Series A/.test(await page.inputValue('#builder-noticed')));
  await page.fill('#builder-noticed', 'Your £25M-plus Series A and the move into Phase 1/2a trials caught my eye: a one-off treatment for focal epilepsy is a big step');
  await page.fill('#builder-group', 'the Kullmann lab at UCL');
  await page.fill('#builder-uni', 'UCL');
  await page.fill('#builder-proof-link', 'https://github.com/zoe/western-blots');
  await page.click('label.choice-chip:has(input[name="builder-offer"][value="lab"])');
  const body = await page.inputValue('#email-draft');
  check(`${tag}: the email greets the person in our data`, body.startsWith('Hi Dimitri,\n\nYour £25M-plus Series A'));
  check(`${tag}: it says who the student is in one line`, body.includes("I'm Zoë, a 2nd-year Biochemistry student at UCL, and I've followed the research from the Kullmann lab at UCL"));
  check(`${tag}: one question, no call request, CV offered not attached`, (body.match(/\?/g) || []).length === 1 && /Happy to send my CV/.test(body) && !/call/i.test(body));
  const all = await summary(page);
  check(`${tag}: every check passes`, /^(\d+)\/\1 checks passed$/.test(all), `${all}: ${(await failing(page)).join(' | ')}`);
  check(`${tag}: the word meter is green`, await page.getAttribute('#word-meter', 'data-band') === 'green' && /good length/.test(await page.textContent('#email-words')));
  check(`${tag}: the checklist speaks to screen readers`, await page.getAttribute('#check-summary', 'role') === 'status'
    && /^Passed: /.test((await page.locator('#builder-checks li .visually-hidden').first().textContent())));
  await shot(page, `builder-${width}-${scheme}`, '#outreach-builder');

  // The send links carry exactly what's on screen.
  await page.fill('#builder-to', 'founder@example.com');
  await page.click('label.choice-chip:has(input[name="builder-subject-choice"][value="1"])');
  const subject = await page.inputValue('#builder-subject');
  const shown = await page.inputValue('#email-draft');
  const gmail = new URL(await page.getAttribute('#send-gmail', 'href'));
  const outlook = new URL(await page.getAttribute('#send-outlook', 'href'));
  const mailto = await page.getAttribute('#send-mailto', 'href');
  check(`${tag}: Gmail gets the subject, body and address`, gmail.searchParams.get('su') === subject && gmail.searchParams.get('body') === shown && gmail.searchParams.get('to') === 'founder@example.com');
  check(`${tag}: Outlook gets the subject and body`, outlook.searchParams.get('subject') === subject && outlook.searchParams.get('body') === shown);
  check(`${tag}: mailto encodes £, accents and line breaks`, mailto.includes('%C2%A3') && mailto.includes('Zo%C3%AB') && mailto.includes('%0D%0A%0D%0A')
    && decodeURIComponent(mailto.split('body=')[1]) === shown.replace(/\n/g, '\r\n'));
  check(`${tag}: the send links open in a new tab and nothing is sent by us`, await page.getAttribute('#send-gmail', 'target') === '_blank' && /Nothing is sent from this site/.test(await page.textContent('.send-note')));

  // Editing by hand: a banned phrase fails, with a tip, and "Rebuild" comes back.
  await page.fill('#email-draft', `Dear Sir or Madam,\n\nI am writing to ask about internships. ${shown}`);
  const tips = (await failing(page)).join(' ');
  check(`${tag}: banned phrases fail with a tip`, /No banned phrases/.test(tips) && /Use their name/.test(tips));
  check(`${tag}: hand edits are kept and can be rebuilt`, await page.isVisible('#builder-edited'));
  await page.click('#builder-rebuild');
  check(`${tag}: “Rebuild from the form” restores it`, (await page.inputValue('#email-draft')).startsWith('Hi Dimitri,'));

  // Keyboard only: arrow keys move between variants.
  await page.focus('input[name="builder-variant"][value="spinout"]');
  await page.keyboard.press('ArrowRight');
  check(`${tag}: the keyboard switches variant`, await page.isChecked('input[name="builder-variant"][value="bigco"]'));
  check(`${tag}: big company shows its own fields`, await page.isVisible('#builder-programme') && !(await page.isVisible('#builder-noticed')));
  await page.fill('#builder-programme', 'Summer Research Programme');
  await page.fill('#builder-applied', '2026-12-02');
  await page.fill('#builder-question', 'does the summer programme include any time with the clinical team');
  const bigco = await page.inputValue('#email-draft');
  check(`${tag}: big company: applied first, one specific question`, /I applied for the Summer Research Programme on 2 Dec 2026 and have one quick question: Does the summer programme include any time with the clinical team\?/.test(bigco));
  await page.click('label.choice-chip:has(input[name="builder-variant"][value="reply"])');
  check(`${tag}: reply-to-reply keeps the thread with “Re:”`, (await page.inputValue('#builder-subject')).startsWith('Re: '));
  check(`${tag}: the reply may mention the CV`, /I've attached my CV/.test(await page.inputValue('#email-draft')) && !(await failing(page)).join(' ').includes('attachment'));
  await page.click('label.choice-chip:has(input[name="builder-variant"][value="founder"])');

  // Saved in this browser.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('#outreach-builder');
  check(`${tag}: answers survive a reload`, await page.isChecked('input[name="builder-variant"][value="founder"]') && (await page.inputValue('#builder-noticed')).startsWith('Your £25M'));

  // A programme page: the big-company variants only.
  await page.goto(`${base}#/programmes/${programme.id}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#outreach-builder');
  const variants = await page.$$eval('input[name="builder-variant"]', inputs => inputs.map(input => input.value));
  check(`${tag}: a programme page starts on “Big company (after applying)”`, await page.isChecked('input[name="builder-variant"][value="bigco"]') && variants.join() === 'bigco,advice,event,reply');
  check(`${tag}: a programme page links to the guide`, await page.locator('#outreach-builder a[href="#/outreach"]').count() === 1);

  // Existing data still works.
  await page.goto(`${base}#/tracker`, { waitUntil: 'networkidle' });
  check(`${tag}: the tracker still shows earlier entries`, await page.inputValue('[data-status="helical"]') === 'emailed' && (await page.inputValue('[data-note="helical"]')) === 'Wrote to the CSO');

  check(`${tag}: fits the screen`, await fitsScreen(page));
  check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

export async function runAll(browser, flows) {
  for (const width of [1440, 390]) for (const scheme of ['light', 'dark']) for (const flow of flows) await flow(browser, width, scheme);
}

const browser = await chromium.launch();
await runAll(browser, [builder]);
await browser.close();
server.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exitCode = failures ? 1 : 0;
