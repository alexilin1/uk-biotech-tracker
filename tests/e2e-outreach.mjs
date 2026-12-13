#!/usr/bin/env node
// The Outreach coach in a real browser, at 1440px and 390px, light and dark:
//   - the builder on a company page: prefilled from the profile, the default
//     variant and recipient, building an email end to end, the live checklist
//     (with screen-reader labels), the word meter, and banned phrases
//   - Gmail, Outlook and mailto links carrying the exact subject and body,
//     including £, accents and line breaks
//   - switching variants (keyboard only), and the builder on a programme page
//   - existing tracker data, and the old one-line hook, still working
//   - marking as sent, "Follow-ups due" with drafts in the same thread, the
//     calendar reminders, the LinkedIn note, closing, and a reply stopping it
//   - the weekly plan: goal, streak, funnel and reply rates (5+ of a kind)
//   - the guide at #/outreach: sections, examples, sources, deep links, and links to it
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

  // The recommended situation comes first (Hick's law), labelled.
  const order = await page.$$eval('input[name="builder-variant"]', inputs => inputs.map(input => input.value));
  check(`${tag}: the recommended situation is first and labelled`, order[0] === 'spinout'
    && /Recommended/.test(await page.textContent('label.choice-chip:has(input[value="spinout"])')), order.join());
  // Keyboard only: arrow keys move between variants (spinout, founder, bigco…).
  await page.focus('input[name="builder-variant"][value="founder"]');
  await page.keyboard.press('ArrowRight');
  check(`${tag}: the keyboard switches variant`, await page.isChecked('input[name="builder-variant"][value="bigco"]'));
  check(`${tag}: big company shows its own fields`, await page.isVisible('#builder-programme') && !(await page.isVisible('#builder-noticed')));
  await page.fill('#builder-programme', 'Summer Research Programme');
  await page.fill('#builder-applied', '2026-12-02');
  await page.fill('#builder-question', 'does the summer programme include any time with the clinical team');
  const bigco = await page.inputValue('#email-draft');
  check(`${tag}: big company: applied first, one specific question`, /I applied for the Summer Research Programme on 2 Dec 2026 and have one quick question: does the summer programme include any time with the clinical team\?/.test(bigco));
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

// Step 2: marking as sent, the follow-ups due list, reminders, reply and close.
const at = iso => new Date(`${iso}T10:00:00`);
const stored = (page, key) => page.evaluate(name => JSON.parse(localStorage.getItem(name) || 'null'), key);

async function followUps(browser, width, scheme) {
  const tag = `${width} ${scheme}: follow-ups`;
  const { context, page, errors } = await newPage(browser, width, scheme, {
    'bt-profile': PROFILE,
    'bt-me': { name: 'Zoë', course: 'Biochemistry', year: 'second', uni: 'UCL', proof: 'I ran Western blots in my summer project', proofLink: 'https://github.com/zoe/blots', offer: 'lab', timing: 'summer' },
    'bt-stars': ['helical', 'tolemy-bio', 'cambiotics'],
    'bt-tracker': {
      helical: { status: 'emailed', changed: '2026-12-01', note: 'Wrote to the CSO' },
      'tolemy-bio': { status: 'emailed', changed: '2026-11-20', note: '', outreach: { sentOn: '2026-11-20', name: 'Dr Example Founder', role: 'CEO', variant: 'founder', subject: 'Tolemy Bio + a biochemistry student', subjectStyle: 'intro', words: 96, tone: 'warm', followUps: ['2026-11-27', '2026-12-11'] } },
    },
    'bt-outreach': { drafts: { 'company:epilepsygtx': { variant: 'spinout', recipient: '1', to: 'd.kullmann@example.org', inputs: { noticed: 'Your Series A and the move into Phase 1/2a trials caught my eye', group: 'the Kullmann lab at UCL' } } } },
  });
  await page.clock.setFixedTime(at('2026-12-13'));

  // Mark as sent from the builder.
  await page.goto(`${base}#/company/epilepsygtx`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#builder-mark-sent');
  check(`${tag}: the builder offers “Mark as sent”, dated today`, await page.inputValue('#builder-sent-on') === '2026-12-13');
  await page.click('#builder-mark-sent');
  const sentText = await page.textContent('#builder-sent');
  check(`${tag}: marking it sent says when follow-up #1 is due`, /Sent 13 Dec 2026 to Prof Dimitri Kullmann/.test(sentText) && /Follow-up #1 is due 20 Dec 2026/.test(sentText), sentText.replace(/\s+/g, " ").trim());
  const record = (await stored(page, 'bt-tracker')).epilepsygtx;
  check(`${tag}: it records the date, role, variant, subject style and word count`, record.status === 'emailed' && record.outreach.sentOn === '2026-12-13'
    && record.outreach.role === 'scientific founder and CSO' && record.outreach.variant === 'spinout' && record.outreach.subjectStyle === 'intro'
    && record.outreach.words > 40 && /^EpilepsyGTx \+ a/.test(record.outreach.subject), JSON.stringify(record.outreach));
  check(`${tag}: the email address is never part of the record`, !JSON.stringify(record).includes('example.org'));
  check(`${tag}: it stars the company`, (await stored(page, 'bt-stars')).includes('epilepsygtx'));
  await shot(page, `sent-${width}-${scheme}`, '.builder-preview');

  // A week later: the follow-ups due list.
  await page.clock.setFixedTime(at('2026-12-21'));
  await page.goto(`${base}#/tracker`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#follow-ups .follow-up-card');
  check(`${tag}: “Follow-ups due” sits at the top of My list`, await page.isVisible('#follow-ups-title')
    && await page.evaluate(() => document.getElementById('follow-ups').compareDocumentPosition(document.getElementById('tracker-content')) & Node.DOCUMENT_POSITION_FOLLOWING));
  check(`${tag}: two things are due`, (await page.textContent('#follow-ups-title')).replace(/\s+/g, ' ').trim() === 'Follow-ups due 2');
  const card = page.locator('[data-follow-up="company:epilepsygtx"]');
  check(`${tag}: follow-up #1 is due, with when`, /Follow-up #1 of 2/.test(await card.textContent()) && /due 20 Dec 2026 \(yesterday\)/.test(await card.textContent()));
  const subject = await card.locator('[data-fu-subject]').inputValue();
  const body = await card.locator('[data-fu-body]').inputValue();
  check(`${tag}: the follow-up stays in the thread with “Re:”`, subject === `Re: ${record.outreach.subject}`);
  check(`${tag}: same voice: greeting and sign-off`, body.startsWith('Hi Dimitri,') && body.endsWith('Best wishes,\nZoë'));
  check(`${tag}: a new angle the student fills in`, /\[One concrete idea/.test(body) && /replace the \[bracketed\] part/.test(await card.locator('.follow-up-words').textContent()));
  await card.locator('label.choice-chip:has(input[value="update"])').click();
  const update = await card.locator('[data-fu-body]').inputValue();
  check(`${tag}: switching angle redrafts it`, /\[Something you’ve done since/.test(update));
  const own = 'Hi Dimitri,\n\nA quick follow-up with one new thing: I wrote up my £0 Western blot protocol for the café-lab society (https://github.com/zoe/blots).\n\nI’d still love to help in the lab this summer.\n\nBest wishes,\nZoë';
  await card.locator('[data-fu-body]').fill(own);
  const words = await card.locator('.follow-up-words').textContent();
  check(`${tag}: the word counter keeps it under 60`, /words · short enough/.test(words) && await card.locator('.follow-up-words').getAttribute('data-band') === 'green', words);
  const gmail = new URL(await card.locator('[data-fu-send="gmail"]').getAttribute('href'));
  const outlook = new URL(await card.locator('[data-fu-send="outlook"]').getAttribute('href'));
  const mailto = await card.locator('[data-fu-send="mailto"]').getAttribute('href');
  check(`${tag}: Gmail gets the address, “Re:” subject and the edited body`, gmail.searchParams.get('to') === 'd.kullmann@example.org' && gmail.searchParams.get('su') === subject && gmail.searchParams.get('body') === own);
  check(`${tag}: Outlook gets them too`, outlook.searchParams.get('subject') === subject && outlook.searchParams.get('body') === own);
  check(`${tag}: mailto encodes £, accents and line breaks`, mailto.includes('%C2%A3') && mailto.includes('caf%C3%A9') && decodeURIComponent(mailto.split('body=')[1]) === own.replace(/\n/g, '\r\n'));
  check(`${tag}: the tracker row says it’s due`, /follow-up #1 due now/.test(await page.textContent('[data-tracker-row="epilepsygtx"]')));
  check(`${tag}: earlier tracker data still works`, await page.inputValue('[data-status="helical"]') === 'emailed' && (await page.inputValue('[data-note="helical"]')) === 'Wrote to the CSO');
  await shot(page, `tracker-follow-ups-${width}-${scheme}`, '#follow-ups');

  // Calendar reminders.
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#follow-ups-ics')]);
  const { readFileSync } = await import('node:fs');
  const ics = readFileSync(await download.path(), 'utf8').replace(/\r\n /g, '');
  check(`${tag}: .ics has one reminder per follow-up still to send`, (ics.match(/BEGIN:VEVENT/g) || []).length === 2
    && /DTSTART;VALUE=DATE:20261220/.test(ics) && /DTSTART;VALUE=DATE:20270103/.test(ics) && /SUMMARY:Follow up #2: EpilepsyGTx/.test(ics) && !/Tolemy/.test(ics), download.suggestedFilename());
  check(`${tag}: .ics uses CRLF line endings`, /\r\n/.test(readFileSync(await download.path(), 'utf8')) && !/[^\r]\n/.test(readFileSync(await download.path(), 'utf8')));

  // After two follow-ups: LinkedIn and events, then close.
  const tolemy = page.locator('[data-follow-up="company:tolemy-bio"]');
  check(`${tag}: after #2 with no reply: another channel`, /Try another channel/.test(await tolemy.textContent()) && await tolemy.locator('[data-fu-sent]').count() === 0);
  const note = await tolemy.locator('.linkedin-note').inputValue();
  const counter = await tolemy.locator('.linkedin-note + .word-count').textContent();
  check(`${tag}: the LinkedIn note fits 300 characters, with a counter`, [...note].length <= 300 && counter.startsWith(`${[...note].length}/300`));
  await tolemy.locator('.linkedin-note').fill('x'.repeat(301));
  check(`${tag}: the counter warns over 300`, /301\/300 characters: too long/.test(await tolemy.locator('.linkedin-note + .word-count').textContent())
    && await tolemy.locator('.linkedin-note + .word-count').getAttribute('data-band') === 'red');
  await tolemy.locator('.follow-up-events li').first().waitFor();
  check(`${tag}: matching events are suggested`, await tolemy.locator('.follow-up-events li').count() >= 1);
  check(`${tag}: LinkedIn is a search, not a guessed profile`, (await tolemy.locator('a:has-text("Find them on LinkedIn")').getAttribute('href')).startsWith('https://www.linkedin.com/search/results/people/?keywords='));
  await tolemy.locator('[data-fu-close]').click();
  check(`${tag}: “Closed: no reply” in one click`, await page.inputValue('[data-status="tolemy-bio"]') === 'no' && (await stored(page, 'bt-tracker'))['tolemy-bio'].outreach.closedOn === '2026-12-21');
  check(`${tag}: closing feeds the outcome report`, await page.locator('#tracker-message a[href="#/company/tolemy-bio?report=no_reply"]').count() === 1);

  // Sent #1: it moves to "coming up".
  await page.locator('[data-follow-up="company:epilepsygtx"] [data-fu-sent]').click();
  check(`${tag}: follow-up #1 marked sent; #2 is two weeks later`, /follow-up #2 is due 4 Jan 2027/i.test(await page.textContent('#tracker-message'))
    && /Nothing due today/.test(await page.textContent('#follow-ups')) && /follow-up #2 on 4 Jan 2027/.test(await page.textContent('.follow-ups-upcoming')));

  // Setting "Emailed" in the tracker records it too.
  await page.selectOption('[data-status="cambiotics"]', 'emailed');
  const cambiotics = (await stored(page, 'bt-tracker')).cambiotics;
  check(`${tag}: “Emailed” in the tracker records the send`, cambiotics.outreach?.sentOn === '2026-12-21' && cambiotics.outreach.followUps.length === 0);

  // Two weeks later: they replied. Keyboard only.
  await page.clock.setFixedTime(at('2027-01-05'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('[data-follow-up="company:epilepsygtx"]');
  await page.focus('[data-follow-up="company:epilepsygtx"] [data-fu-replied]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#reply-company-epilepsygtx');
  check(`${tag}: “They replied” asks what they said, focus on the choices`, await page.waitForFunction(() => document.activeElement?.name === 'reply-company-epilepsygtx', null, { timeout: 2000 }).then(() => true, () => false));
  await page.keyboard.press('ArrowDown');
  check(`${tag}: outcomes are a labelled radio group`, await page.isChecked('input[name="reply-company-epilepsygtx"][value="offer"]') && /What did they say\?/.test(await page.textContent('#reply-company-epilepsygtx legend')));
  await page.keyboard.press('ArrowUp');
  await page.focus('[data-reply-save="company:epilepsygtx"]');
  await page.keyboard.press('Enter');
  const stopped = (await stored(page, 'bt-tracker')).epilepsygtx;
  check(`${tag}: a reply stops the sequence and sets the status`, stopped.outreach.repliedOn === '2027-01-05' && stopped.outreach.outcome === 'call' && stopped.status === 'call');
  check(`${tag}: no more follow-ups for it`, await page.locator('[data-follow-up="company:epilepsygtx"]').count() === 0);
  await page.click('#tracker-message a:has-text("Draft your reply")');
  await page.waitForSelector('#outreach-builder');
  check(`${tag}: → the reply-to-reply draft, in the same thread`, await page.isChecked('input[name="builder-variant"][value="reply"]')
    && await page.inputValue('#builder-subject') === `Re: ${record.outreach.subject}` && (await page.inputValue('#email-draft')).startsWith('Hi Dimitri,\n\nThank you for getting back to me'));
  check(`${tag}: the builder says they replied`, /They replied, so the follow-ups have stopped/.test(await page.textContent('#builder-sent')));

  // A programme: marking sent saves it, and it joins the list.
  await page.goto(`${base}#/programmes/${programme.id}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#builder-mark-sent');
  await page.click('#builder-mark-sent');
  const application = (await stored(page, 'bt-applications'))[programme.id];
  check(`${tag}: a programme email is recorded on the saved application`, application?.outreach?.variant === 'bigco' && application.outreach.role === 'early careers team');

  check(`${tag}: fits the screen`, await fitsScreen(page));
  check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

// Step 3: the weekly plan, streak, funnel and reply rates.
async function plan(browser, width, scheme) {
  const tag = `${width} ${scheme}: plan`;
  const record = (sentOn, extra = {}) => ({ sentOn, role: 'CEO', name: '', variant: 'founder', subject: 'x + a student', subjectStyle: 'intro', words: 100, tone: 'warm', followUps: [], ...extra });
  const slugs = ['helical', 'tolemy-bio', 'cambiotics', 'outsee', 'kiin-bio', 'sable-bio', 'octopath-ai', 'epilepsygtx'];
  const tracker = {
    helical: { status: 'replied', changed: '2026-12-05', note: '', outreach: record('2026-12-01', { repliedOn: '2026-12-05', outcome: 'more' }) },
    'tolemy-bio': { status: 'call', changed: '2026-12-06', note: '', outreach: record('2026-12-02', { followUps: ['2026-12-09'], repliedOn: '2026-12-10', outcome: 'call' }) },
    cambiotics: { status: 'emailed', changed: '2026-12-09', note: '', outreach: record('2026-12-09') },
    outsee: { status: 'emailed', changed: '2026-12-08', note: '', outreach: record('2026-12-08', { subjectStyle: 'question' }) },
    'kiin-bio': { status: 'emailed', changed: '2026-12-14', note: '', outreach: record('2026-12-14') },
    'sable-bio': { status: 'emailed', changed: '2026-12-15', note: '', outreach: record('2026-12-15', { variant: 'spinout' }) },
    'octopath-ai': { status: 'emailed', changed: '2026-11-20', note: '' },
  };
  const { context, page, errors } = await newPage(browser, width, scheme, { 'bt-profile': PROFILE, 'bt-stars': slugs, 'bt-tracker': tracker });
  await page.clock.setFixedTime(at('2026-12-16'));
  await page.goto(`${base}#/tracker`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#plan-title');
  const panel = page.locator('#outreach-plan');
  check(`${tag}: this week against the default goal of 5`, /2 of 5 new emails this week/.test((await panel.locator('.plan-big').textContent()).replace(/\s+/g, ' '))
    && /3 more emails by 20 Dec 2026/.test(await panel.textContent()));
  check(`${tag}: the progress bar speaks to screen readers`, await panel.locator('[role="progressbar"]').getAttribute('aria-valuetext') === '2 of 5' && await panel.locator('[role="progressbar"]').getAttribute('aria-label') === 'New emails this week');
  const funnelText = (await panel.locator('.funnel').textContent()).replace(/\s+/g, ' ');
  check(`${tag}: the funnel counts each stage`, /Researched: 8/.test(funnelText) && /Emailed: 7/.test(funnelText) && /Followed up: 1/.test(funnelText) && /Replies: 2/.test(funnelText) && /Calls: 1/.test(funnelText) && /Offers: 0/.test(funnelText), funnelText);
  check(`${tag}: no streak yet at 5 a week`, /Meet your goal this week to start a streak/.test(await panel.textContent()));
  await panel.locator('.plan-stats summary').click();
  const stats = await panel.locator('.plan-stats').textContent();
  check(`${tag}: reply rates appear for 5+ of a kind, labelled noisy`, /Noisy/.test(stats) && /Startup founder\s*5\s*2\s*40%/.test(stats) && !/Academic spinout/.test(stats) && /Introduction/.test(stats), stats.replace(/\s+/g, ' '));
  check(`${tag}: the tables have captions and headers`, await panel.locator('table caption').count() === 2 && await panel.locator('th[scope="row"]').count() >= 2);
  await shot(page, `plan-${width}-${scheme}`, '#outreach-plan');

  // Keyboard: lower the goal to 2.
  await page.focus('#plan-goal');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('2');
  await page.keyboard.press('Tab');
  check(`${tag}: the goal is saved`, (await stored(page, 'bt-outreach')).plan.goal === 2);
  check(`${tag}: met this week, and a 3-week streak`, /Goal met for this week/.test(await panel.textContent()) && /3 weeks in a row/.test((await panel.locator('#plan-streak').textContent()).replace(/\s+/g, ' ')), (await panel.locator('#plan-streak').textContent()));
  await page.reload({ waitUntil: 'networkidle' });
  check(`${tag}: the goal survives a reload`, await page.inputValue('#plan-goal') === '2');
  check(`${tag}: fits the screen`, await fitsScreen(page));
  check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

// Step 4: the guide at #/outreach, and the links to it.
async function guide(browser, width, scheme) {
  const tag = `${width} ${scheme}: guide`;
  const { context, page, errors } = await newPage(browser, width, scheme, {
    'bt-stars': ['epilepsygtx'],
    'bt-tracker': { epilepsygtx: { status: 'emailed', changed: '2026-12-01', note: '', outreach: { sentOn: '2026-12-01', variant: 'spinout', subject: 'EpilepsyGTx + a student', subjectStyle: 'intro', words: 93, tone: 'warm', followUps: [] } } },
  });
  await page.clock.setFixedTime(at('2026-12-13'));
  await page.goto(`${base}#/outreach`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#outreach-who');
  const ids = await page.$$eval('.guide-section h2', headings => headings.map(heading => heading.id));
  check(`${tag}: every section is there`, ['who', 'structure', 'subject', 'follow-ups', 'channels', 'expect', 'not-now', 'pay', 'professional', 'results', 'sources'].every(id => ids.includes(`outreach-${id}`)), ids.join());
  const good = await page.textContent('.annotated.is-good');
  check(`${tag}: the good example is built from our data and passes every check`, /Hi Dimitri,/.test(good) && /\$33M Series A/.test(good) && /(\d+)\/\1 checks/.test(good) && /made-up student/.test(good));
  check(`${tag}: the bad example is annotated`, /Dear Sir\/Madam/.test(await page.textContent('.annotated.is-bad')) && await page.locator('.annotated.is-bad .annotated-note:not(:empty)').count() >= 4);
  const sources = await page.$$eval('#outreach-content .source-list a', links => links.map(link => link.href));
  check(`${tag}: sources cited, all https`, sources.length === 9 && sources.every(url => url.startsWith('https://')) && ['gong.io', 'reply.io', 'hunter.io', 'belkins.io', 'simplify.jobs', 'dormroomfund.com', 'gov.uk'].every(host => sources.some(url => url.includes(host))));
  const cites = await page.$$eval('.cite a', links => links.map(link => link.getAttribute('aria-label')));
  check(`${tag}: citations have accessible names`, cites.length >= 10 && cites.every(label => /^Source \d: /.test(label)));
  check(`${tag}: pay quotes the April 2026 minimum wage`, /£12\.71/.test(await page.textContent('#outreach-pay + p, .guide-section:has(#outreach-pay)')));
  check(`${tag}: student results wait for the backend`, /30 reports/.test(await page.textContent('.guide-section:has(#outreach-results)')));
  await shot(page, `guide-${width}-${scheme}`);

  // Deep link to a section, by keyboard from the contents.
  await page.goto(`${base}#/outreach/follow-ups`, { waitUntil: 'networkidle' });
  check(`${tag}: a section link scrolls to it`, await page.evaluate(() => { const top = document.getElementById('outreach-follow-ups').getBoundingClientRect().top; return top >= 0 && top < innerHeight / 2; }));

  // Linked from the builder, My list and the follow-ups.
  await page.goto(`${base}#/company/epilepsygtx`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#outreach-builder');
  check(`${tag}: linked from the company page's builder`, await page.locator('#outreach-builder a[href="#/outreach"]').count() === 1);
  await page.goto(`${base}#/tracker`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#follow-ups .follow-up-card');
  check(`${tag}: linked from My list and its follow-ups`, await page.locator('[data-view="tracker"] .page-intro a[href="#/outreach"]').count() === 1 && await page.locator('#follow-ups a[href="#/outreach/follow-ups"]').count() === 1);
  check(`${tag}: fits the screen`, await fitsScreen(page));
  check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

export async function runAll(browser, flows) {
  for (const width of [1440, 390]) for (const scheme of ['light', 'dark']) for (const flow of flows) await flow(browser, width, scheme);
}

const browser = await chromium.launch();
await runAll(browser, [builder, followUps, plan, guide]);
await browser.close();
server.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exitCode = failures ? 1 : 0;
