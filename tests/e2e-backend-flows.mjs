// The flows tests/e2e-backend.mjs runs, in each mode ('off', 'mock', 'local').
// Each feature adds its checks to FLOWS below.

import { readFile } from 'node:fs/promises';

/* ---------- Test plumbing ---------- */

// Cloudflare's script, replaced by one that passes at once with a unique token.
const TURNSTILE_STUB = `(() => {
  const widgets = [];
  const issue = opts => setTimeout(() => opts.callback('pass-' + Date.now() + '-' + Math.random().toString(36).slice(2)), 20);
  window.turnstile = {
    render(el, opts) { widgets.push(opts); issue(opts); return widgets.length - 1; },
    reset(id) { if (widgets[id]) issue(widgets[id]); },
  };
})();`;

// The /api functions, answered in the browser for the mocked mode.
function mockApi(env, state) {
  const roleOf = request => {
    const token = /^Bearer (.+)$/.exec(request.headers().authorization || '')?.[1];
    const id = token && env.fake.users && [...env.fake.users.values()].find(user => env.fake.tables.profiles.some(p => p.id === user.id) && tokenOwner(token) === user.id);
    return id || null;
  };
  const tokenOwner = token => {
    try {
      return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub;
    } catch {
      return null;
    }
  };
  return async route => {
    const request = route.request();
    const url = new URL(request.url());
    const name = url.pathname.replace('/api/', '');
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const user = roleOf(request);
    const body = request.postData() ? JSON.parse(request.postData()) : null;
    state.calls.push({ name, method: request.method(), body });
    if (name === 'config') return json(200, { configured: true, supabaseUrl: env.fake.url, publishableKey: 'sb_publishable_fake', turnstileSiteKey: '1x-test-site-key' });
    if (name === 'live') return json(200, state.live);
    if (name === 'submit') {
      state.sent = (state.sent || 0) + 1;
      if (state.sent > 10) return json(429, { error: 'Too many requests. Please wait an hour and try again.', code: 'rate_limited' });
      if (!body.captchaToken?.startsWith('pass-')) return json(400, { error: 'The robot check failed or expired. Please try again.', code: 'captcha_failed' });
      const handler = state.forms?.[body.form];
      if (handler) return handler(body, user, json);
      if (!/^https?:\/\//.test(body.sourceUrl || '')) return json(422, { error: 'Please check the form.', fields: { sourceUrl: 'Enter a full link starting with https://' } });
      const row = { id: `s${state.suggestions.length + 1}`, type: body.form, payload: body, status: 'pending', created_at: new Date().toISOString() };
      state.suggestions.push(row);
      return json(201, { ok: true, id: row.id });
    }
    if (name === 'admin') {
      if (!user) return json(401, { error: 'Please sign in first.' });
      if (user.role !== 'admin') return json(403, { error: 'Admins only.' });
      if (request.method() === 'GET') {
        const queue = url.searchParams.get('queue');
        if (queue === 'counts') return json(200, { counts: { suggestions: state.suggestions.filter(row => row.status === 'pending').length } });
        if (queue === 'audit') return json(200, { rows: state.audit });
        if (queue === 'agents') return json(200, state.agents || { publishingEnabled: true, runs: [], sources: {}, checkByHand: [] });
        const rows = queue === 'suggestions' ? state.suggestions.filter(row => url.searchParams.get('show') === 'all' || row.status === 'pending') : (state.queues?.[queue] || []);
        return json(200, { rows });
      }
      if (body.queue === 'agents') {
        state.agents.publishingEnabled = body.value;
        return json(200, { ok: true, publishingEnabled: body.value });
      }
      const row = [...state.suggestions, ...Object.values(state.queues || {}).flat()].find(item => item.id === body.id);
      row.status = { approve: 'approved', merge: 'approved', expire: 'expired' }[body.decision] || 'rejected';
      if (body.programmeId) row.programme_id = body.programmeId;
      state.audit.unshift({ id: state.audit.length + 1, at: new Date().toISOString(), action: `${body.queue}.${body.decision}`, target_table: body.queue, target_id: body.id, details: { note: body.note } });
      return json(200, { ok: true, row });
    }
    if (name === 'account') {
      if (!user) return json(401, { error: 'Please sign in first.' });
      if (request.method() === 'GET') {
        const own = table => env.fake.tables[table].filter(row => row.user_id === user.id);
        return json(200, { exportedAt: new Date().toISOString(), account: { email: user.email, role: user.role }, forYouAnswers: own('student_prefs')[0] || null, tracker: own('tracker_items') });
      }
      if (body?.confirm !== 'delete my account') return json(400, { error: 'Type "delete my account" to confirm.' });
      env.fake.users.delete(user.email);
      for (const table of ['student_prefs', 'tracker_items']) env.fake.tables[table] = env.fake.tables[table].filter(row => row.user_id !== user.id);
      env.fake.tables.profiles = env.fake.tables.profiles.filter(row => row.id !== user.id);
      return json(200, { ok: true, deleted: true });
    }
    if (state.extra?.[name]) return state.extra[name](request, user, body, json, url);
    return json(404, { error: 'Not found.' });
  };
}

export async function newPage(browser, env, { width = 1280, scheme = 'light', state, storage, reducedMotion } = {}) {
  const context = await browser.newContext({
    viewport: { width, height: width > 600 ? 900 : 844 }, colorScheme: scheme, acceptDownloads: true,
    reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
  });
  await context.route('https://challenges.cloudflare.com/**', route => route.fulfill({ contentType: 'text/javascript', body: TURNSTILE_STUB }));
  if (env.mode === 'mock') await context.route(/\/api\/[a-z-]+(\?.*)?$/, mockApi(env, state));
  if (storage) await context.addInitScript(values => { for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value)); }, storage);
  const page = await context.newPage();
  const errors = [];
  page.on('console', message => {
    if (message.type() !== 'error' && message.type() !== 'warning') return;
    // Expected HTTP refusals the tests provoke on purpose (401/403/422/429).
    if (/Failed to load resource: the server responded with a status of (4\d\d)/.test(message.text())) return;
    errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(String(error)));
  return { context, page, errors };
}

export const freshState = () => ({ calls: [], suggestions: [], audit: [], live: { openings: [], outcomes: [], events: [], stats: {} } });

let emailCounter = 0;
export const testEmail = prefix => `${prefix}-${Date.now()}-${emailCounter++}@example.test`;

// The sign-in code: always 123456 in the mock; from the email catcher locally.
async function codeFor(env, email) {
  if (env.mode !== 'local') return '123456';
  for (let i = 0; i < 40; i += 1) {
    const list = await (await fetch(`${env.mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    const message = list.messages?.[0];
    if (message) {
      const full = await (await fetch(`${env.mailpit}/api/v1/message/${message.ID}`)).json();
      return /(\d{6})/.exec(full.Text)[1];
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`No sign-in email for ${email}`);
}

export async function signIn(page, env, email) {
  await page.click('#account-button');
  await page.fill('#account-email', email);
  await page.click('#email-form button[type="submit"]');
  await page.waitForSelector('#account-code');
  await page.fill('#account-code', await codeFor(env, email));
  await page.click('#code-form button[type="submit"]');
  await page.waitForSelector('.account-email');
  await page.keyboard.press('Escape');
}

// A local user's id by email. The admin list comes 50 to a page.
async function localUserId(email) {
  for (let page = 1; page < 200; page += 1) {
    const { users } = await (await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=50`, { headers: { apikey: process.env.SUPABASE_SECRET_KEY } })).json();
    const user = users.find(item => item.email === email);
    if (user) return user.id;
    if (users.length < 50) break;
  }
  throw new Error(`No local user ${email}`);
}

export async function makeAdmin(env, email) {
  if (env.mode === 'mock') return env.fake.setRole(email, 'admin');
  const { rest } = await import('./backend/helpers.mjs');
  await rest('service', `profiles?id=eq.${await localUserId(email)}`, { method: 'PATCH', body: { role: 'admin' } });
}

// E2E_SHOTS=dir saves full-page screenshots of the new pages (for reviews and the README).
export async function shot(page, name) {
  const dir = process.env.E2E_SHOTS;
  if (!dir) return;
  const { mkdirSync } = await import('node:fs');
  mkdirSync(dir, { recursive: true });
  // From the top, so the sticky header isn't drawn mid-page in the full-page shot.
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}

export const fitsScreen = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

/* ---------- Step 0: the backend foundation ---------- */

async function foundationOff(browser, env, check) {
  for (const width of [1280, 390]) {
    const { page, errors, context } = await newPage(browser, env, { width, state: freshState() });
    await page.goto(env.base);
    await page.waitForTimeout(400);
    await page.click('#account-button');
    check(`${width} off: account menu says accounts are unavailable`, /unavailable right now/.test(await page.textContent('#account-body')));
    await page.keyboard.press('Escape');
    check(`${width} off: no "Send to us" without a backend`, await page.locator('#suggest-direct').isHidden());
    await page.goto(`${env.base}#/admin`);
    await page.waitForTimeout(300);
    check(`${width} off: admin page shows the unavailable state`, /unavailable/.test(await page.textContent('#admin-content')));
    await page.goto(`${env.base}#/privacy`);
    await page.waitForTimeout(300);
    check(`${width} off: privacy page fits the screen`, await fitsScreen(page));
    await shot(page, `privacy-${width}-light`);
    // The tracker still works in localStorage.
    await page.goto(`${env.base}#/`);
    await page.locator('.company-row .star-button').first().click();
    await page.reload();
    check(`${width} off: shortlist still saved in this browser`, (await page.textContent('[data-shortlist-count]')).trim() === '1');
    check(`${width} off: no console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
}

async function foundationOn(browser, env, check) {
  const state = freshState();
  const { page, errors, context } = await newPage(browser, env, { state });
  await page.goto(env.base);
  await page.waitForTimeout(400);

  // Signing in: a wrong code, then the right one.
  const email = testEmail('student');
  await page.click('#account-button');
  check(`${env.mode}: account menu offers optional sign-in`, /Sign in \(optional\)/.test(await page.textContent('#account-body')));
  await page.fill('#account-email', email);
  await page.click('#email-form button[type="submit"]');
  await page.waitForSelector('#account-code');
  await page.fill('#account-code', '000000');
  await page.click('#code-form button[type="submit"]');
  await page.waitForFunction(() => /wrong|expired/.test(document.getElementById('account-message').textContent));
  check(`${env.mode}: a wrong code is refused with a clear message`, true);
  await page.fill('#account-code', await codeFor(env, email));
  await page.click('#code-form button[type="submit"]');
  await page.waitForSelector('.account-email');
  check(`${env.mode}: signed in with the emailed code`, (await page.textContent('.account-email')).includes(email));
  await page.keyboard.press('Escape');
  check(`${env.mode}: header shows the signed-in dot`, await page.locator('#account-button.is-signed-in').count() === 1);

  // Session survives a reload.
  await page.reload();
  await page.waitForSelector('#account-button.is-signed-in', { timeout: 5000 }).catch(() => {});
  check(`${env.mode}: still signed in after a reload`, await page.locator('#account-button.is-signed-in').count() === 1);

  // Not an admin yet.
  await page.goto(`${env.base}#/admin`);
  await page.waitForFunction(() => /admin/i.test(document.getElementById('admin-content').textContent));
  check(`${env.mode}: a student can't see the admin queues`, /isn’t an admin/.test(await page.textContent('#admin-content')));

  // Suggest a startup: field error, then success.
  await page.goto(`${env.base}#/method/suggest`);
  await page.waitForSelector('#suggest-direct:not([hidden])');
  const name = `E2E Bio ${Date.now()}`;
  await page.fill('#suggest-name', name);
  await page.fill('#suggest-link', 'not-a-link');
  await page.click('#suggest-send');
  await page.waitForFunction(() => /sourceUrl|link/.test(document.getElementById('suggest-status').textContent) && !/Sending/.test(document.getElementById('suggest-status').textContent));
  check(`${env.mode}: a bad source link is flagged on its field`, await page.getAttribute('#suggest-link', 'aria-invalid') === 'true');
  await page.fill('#suggest-link', 'https://example.org/news/e2e-bio');
  await page.click('#suggest-send');
  await page.waitForFunction(() => /Thanks/.test(document.getElementById('suggest-status').textContent));
  check(`${env.mode}: suggestion sent`, true);

  // Admin: approve it, see it in the audit log.
  await makeAdmin(env, email);
  await page.reload();
  await page.goto(`${env.base}#/admin`);
  await page.waitForSelector('[data-queue="suggestions"]');
  await page.click('[data-queue="suggestions"]');
  const item = page.locator('.admin-item', { hasText: name });
  await item.waitFor();
  await item.locator('input').fill('Checked the source');
  await item.locator('[data-decide="approve"]').click();
  await page.waitForFunction(() => /Saved/.test(document.getElementById('admin-message')?.textContent || ''));
  check(`${env.mode}: admin approved the suggestion`, await page.locator('.admin-item', { hasText: name }).count() === 0);
  await page.click('[data-queue="audit"]');
  await page.waitForSelector('.audit-table');
  check(`${env.mode}: the decision is in the audit log`, /suggestions\.approve/.test(await page.textContent('.audit-table')));

  // Download my data, then delete the account.
  await page.click('#account-button');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-download-data]')]);
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  check(`${env.mode}: "Download my data" has the account and this browser's data`, exported.account?.email === email && typeof exported.thisBrowser === 'object');
  await page.click('.danger-zone summary');
  await page.fill('#delete-confirm', 'nope');
  await page.click('#delete-form button[type="submit"]');
  check(`${env.mode}: deleting needs the exact phrase`, /Type/.test(await page.textContent('#account-message')));
  await page.fill('#delete-confirm', 'delete my account');
  await page.click('#delete-form button[type="submit"]');
  await page.waitForFunction(() => /deleted/.test(document.getElementById('account-message').textContent));
  check(`${env.mode}: account deleted and signed out`, await page.locator('#account-button.is-signed-in').count() === 0);
  check(`${env.mode}: no console errors`, errors.length === 0, errors.join(' | '));
  await context.close();

  // Keyboard only: open the menu, move through it, close with Escape.
  const keyboard = await newPage(browser, env, { state: freshState() });
  await keyboard.page.goto(env.base);
  await keyboard.page.focus('#account-button');
  await keyboard.page.keyboard.press('Enter');
  const focused = await keyboard.page.evaluate(() => document.activeElement?.id);
  check(`${env.mode}: keyboard: the menu opens with focus inside`, focused === 'account-email', focused);
  await keyboard.page.keyboard.press('Escape');
  check(`${env.mode}: keyboard: Escape closes it and focus returns`, await keyboard.page.evaluate(() => document.activeElement?.id) === 'account-button');
  await keyboard.context.close();

  if (env.mode === 'mock') {
    // Rate limit and a captcha failure, as the user sees them.
    const limited = freshState();
    limited.sent = 10;
    const { page: p2, context: c2 } = await newPage(browser, env, { state: limited });
    await p2.goto(`${env.base}#/method/suggest`);
    await p2.waitForSelector('#suggest-direct:not([hidden])');
    await p2.fill('#suggest-name', 'Limit Bio');
    await p2.fill('#suggest-link', 'https://example.org/x');
    await p2.click('#suggest-send');
    await p2.waitForFunction(() => /Too many/.test(document.getElementById('suggest-status').textContent));
    check('mock: the rate limit message is shown', true);
    await c2.close();
  }
}

/* ---------- Step 1: "For you" ---------- */

const QUIZ_PICKS = [['course', 'biochem'], ['year', 'first'], ['skills', 'cell-culture'], ['interests', 'gene'], ['places', 'London'], ['timing', 'summer'], ['visa', 'no']];

// The quiz shows one question at a time: step forward to each one, then pick.
async function answerQuiz(page) {
  for (const [question, answer] of QUIZ_PICKS) {
    while (!(await page.locator(`[data-question="${question}"]`).isVisible())) await page.click('[data-quiz-next]');
    await page.click(`[data-question="${question}"] [data-answer="${answer}"]`);
  }
  await page.click('#quiz-form button[type="submit"]');
  await page.waitForSelector('.match-row');
}

// Everything works without a backend: the quiz, results, toggle, stars, Clear.
async function forYouOff(browser, env, check) {
  for (const [width, scheme] of [[1280, 'light'], [390, 'dark']]) {
    const tag = `${width} off: for you`;
    const { page, errors, context } = await newPage(browser, env, { width, scheme, state: freshState(), reducedMotion: width < 600 });
    await page.goto(env.base);
    await page.click('.hero-for-you');
    await page.waitForSelector('#quiz-form');
    check(`${tag}: the hero link opens the quiz`, page.url().endsWith('#/for-you'));
    check(`${tag}: the quiz shows one question at a time`, await page.locator('[data-question]:visible').count() === 1
      && /Question 1 of 8/.test(await page.textContent('#quiz-position')));
    await page.click('#quiz-form button[type="submit"]');
    check(`${tag}: submitting with nothing picked says what to do`, /Pick at least one answer/.test(await page.textContent('#quiz-message'))
      && await page.locator('.match-row').count() === 0);
    await page.click('[data-quiz-next]');
    await page.click('[data-quiz-back]');
    check(`${tag}: Back returns to the first question`, await page.locator('[data-question="course"]').isVisible());
    const started = Date.now();
    await answerQuiz(page);
    await shot(page, `for-you-${width}-${scheme}`);
    check(`${tag}: answered in well under 30 seconds of clicks`, Date.now() - started < 30000);
    check(`${tag}: results say why each one matches`, /Why it matches:/.test(await page.textContent('.match-row')));
    const kinds = await page.evaluate(() => [...document.querySelectorAll('.match-row .match-kind')].map(el => (/^Startup/.test(el.textContent.trim()) ? 'startup' : 'programme')));
    check(`${tag}: one mixed list of startups and programmes`, kinds.includes('startup') && kinds.includes('programme'), kinds.slice(0, 10).join());
    const muted = () => page.locator('.match-row.is-muted').count();
    check(`${tag}: closed and not-eligible are hidden by default`, await muted() === 0);
    await page.click('[data-show-all]');
    check(`${tag}: the toggle shows them, with the reason`, await page.locator('[data-show-all][aria-pressed="true"]').count() === 1
      && (await muted() > 0 ? /Not for you right now/.test(await page.locator('.match-row.is-muted').first().textContent()) : true));
    await page.click('[data-show-all]');
    await page.locator('.match-row .star-button').first().click();
    check(`${tag}: a result can be starred`, (await page.textContent('[data-shortlist-count]')).trim() === '1');
    await page.reload();
    await page.waitForSelector('.match-row');
    check(`${tag}: answers kept in this browser`, /1st year/.test(await page.textContent('.for-you-summary')));
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('bt-profile')));
    check(`${tag}: stored under bt-profile`, stored?.answers?.course === 'biochem' && stored.updatedAt > 0);
    await page.click('[data-quiz-edit]');
    check(`${tag}: "Edit my answers" keeps the picks`, await page.locator('[data-question="course"] [data-answer="biochem"][aria-pressed="true"]').count() === 1);
    await page.click('[data-quiz-cancel]');
    await page.click('[data-quiz-clear]');
    check(`${tag}: Clear empties the answers`, await page.locator('#quiz-form').count() === 1 && await page.evaluate(() => !localStorage.getItem('bt-profile')));
    check(`${tag}: fits the screen`, await fitsScreen(page));
    check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // Keyboard only.
  const { page, context } = await newPage(browser, env, { state: freshState() });
  await page.goto(`${env.base}#/for-you`);
  await page.waitForSelector('#quiz-form');
  await page.focus('[data-question="course"] [data-answer="biology"]');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  const pressed = await page.locator('[data-question="course"] [aria-pressed="true"]').count();
  check('off: for you: keyboard picks one answer per single question', pressed === 1);
  await page.focus('#quiz-form button[type="submit"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.match-row');
  check('off: for you: keyboard submits and focus moves to the heading', await page.evaluate(() => document.activeElement?.id) === 'for-you-title');
  await context.close();
}

async function prefsRow(env, email) {
  if (env.mode === 'mock') {
    const user = env.fake.users.get(email);
    return env.fake.tables.student_prefs.find(row => row.user_id === user.id) || null;
  }
  const { rest } = await import('./backend/helpers.mjs');
  const { data } = await rest('service', `student_prefs?user_id=eq.${await localUserId(email)}`);
  return data[0] || null;
}

// Signed in: answers sync to student_prefs and follow the student to a new browser.
async function forYouOn(browser, env, check) {
  const email = testEmail('foryou');
  const first = await newPage(browser, env, { state: freshState() });
  await first.page.goto(env.base);
  await signIn(first.page, env, email);
  await first.page.goto(`${env.base}#/for-you`);
  await first.page.waitForSelector('#quiz-form');
  check(`${env.mode}: for you: the quiz says answers also go to the account`, /and your account/.test(await first.page.textContent('#quiz-form')));
  await answerQuiz(first.page);
  let row = null;
  for (let i = 0; i < 20 && !row; i++) {
    row = await prefsRow(env, email);
    if (!row) await first.page.waitForTimeout(150);
  }
  check(`${env.mode}: for you: answers saved to student_prefs`, row?.answers?.course === 'biochem');

  // A new browser with nothing stored gets the answers after signing in.
  const second = await newPage(browser, env, { state: freshState() });
  await second.page.goto(`${env.base}#/for-you`);
  await second.page.waitForSelector('#quiz-form');
  await signIn(second.page, env, email);
  await second.page.waitForSelector('.for-you-summary', { timeout: 5000 }).catch(() => {});
  check(`${env.mode}: for you: answers follow the student to another browser`, /1st year/.test(await second.page.textContent('#for-you-content')));

  // Clear removes them from the account too.
  await second.page.click('[data-quiz-clear]');
  let gone = false;
  for (let i = 0; i < 20 && !gone; i++) {
    gone = !(await prefsRow(env, email));
    if (!gone) await second.page.waitForTimeout(150);
  }
  check(`${env.mode}: for you: Clear deletes them from the account`, gone);
  check(`${env.mode}: for you: no console errors`, first.errors.length + second.errors.length === 0, [...first.errors, ...second.errors].join(' | '));
  await first.context.close();
  await second.context.close();
}

/* ---------- Step 2: tracker sync ---------- */

const SYNC_A = 'octopath-ai';
const SYNC_B = 'epilepsygtx';

async function trackCompany(page, env, slug, status, note) {
  await page.goto(`${env.base}#/company/${slug}`);
  const star = page.locator(`[data-view="company"] [data-star="${slug}"]`).first();
  await star.waitFor();
  if (await star.getAttribute('aria-pressed') !== 'true') await star.click();
  await page.goto(`${env.base}#/tracker`);
  await page.selectOption(`[data-view="tracker"] [data-status="${slug}"]`, status);
  if (note != null) await page.fill(`[data-view="tracker"] [data-note="${slug}"]`, note);
  await page.waitForTimeout(400);
}

async function remoteTracker(env, email) {
  if (env.mode === 'mock') {
    const user = env.fake.users.get(email);
    return env.fake.tables.tracker_items.filter(row => row.user_id === user.id);
  }
  const { rest } = await import('./backend/helpers.mjs');
  return (await rest('service', `tracker_items?user_id=eq.${await localUserId(email)}`)).data;
}

async function waitFor(test, page, tries = 30) {
  for (let i = 0; i < tries; i += 1) {
    const value = await test();
    if (value) return value;
    await page.waitForTimeout(150);
  }
  return null;
}

const syncText = page => page.evaluate(() => document.getElementById('account-sync')?.textContent || '');

// Signed out, changes are stamped and queued for later, and nothing breaks.
async function syncOff(browser, env, check) {
  const { page, errors, context } = await newPage(browser, env, { state: freshState() });
  await page.goto(env.base);
  await trackCompany(page, env, SYNC_A, 'emailed', 'Sent my CV');
  const queued = await page.evaluate(() => JSON.parse(localStorage.getItem('bt-sync-queue') || '[]'));
  check('off: sync: changes are queued in this browser for a later sign-in', queued.includes(`startup:${SYNC_A}`));
  await page.reload();
  check('off: sync: the tracker still works from localStorage', await page.inputValue(`[data-view="tracker"] [data-status="${SYNC_A}"]`) === 'emailed');
  check('off: sync: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

async function syncOn(browser, env, check) {
  const email = testEmail('sync');
  const tag = `${env.mode}: sync`;

  // Browser A: track a company signed out, then sign in.
  const a = await newPage(browser, env, { state: freshState() });
  await a.page.goto(env.base);
  await trackCompany(a.page, env, SYNC_A, 'emailed', 'Sent my CV');
  await signIn(a.page, env, email);
  const first = await waitFor(async () => (await remoteTracker(env, email)).find(row => row.item_id === SYNC_A), a.page);
  check(`${tag}: signing in sends this browser's tracker to the account`, first?.status === 'emailed' && first.note === 'Sent my CV' && first.starred === true);
  check(`${tag}: the Outreach coach's sent record goes too`, /^\d{4}-\d{2}-\d{2}$/.test(first?.outreach?.sentOn || '') && !JSON.stringify(first.outreach).includes('@'), JSON.stringify(first?.outreach));
  await a.page.click('#account-button');
  check(`${tag}: the account menu says the lists are synced`, /synced with your account/.test(await syncText(a.page)), await syncText(a.page));
  await a.page.keyboard.press('Escape');

  // Browser B: its own, newer change to the same company, plus another one.
  const b = await newPage(browser, env, { state: freshState() });
  await b.page.goto(env.base);
  await trackCompany(b.page, env, SYNC_A, 'replied', 'They replied on LinkedIn');
  await trackCompany(b.page, env, SYNC_B, 'none', null);
  await signIn(b.page, env, email);
  await b.page.goto(`${env.base}#/tracker`);
  await b.page.waitForSelector(`[data-view="tracker"] [data-status="${SYNC_A}"]`);
  const merged = await waitFor(async () => (await remoteTracker(env, email)).find(row => row.item_id === SYNC_A && row.status === 'replied'), b.page);
  check(`${tag}: the newest status wins`, merged?.status === 'replied');
  check(`${tag}: the sent record survives a newer change from a browser without it`, Boolean(merged?.outreach?.sentOn) && merged.outreach.repliedOn === '');
  check(`${tag}: both notes are kept`, /They replied on LinkedIn/.test(merged?.note) && /Sent my CV/.test(merged?.note), merged?.note);
  check(`${tag}: this browser shows the merged note`, /Sent my CV/.test(await b.page.inputValue(`[data-view="tracker"] [data-note="${SYNC_A}"]`)));
  check(`${tag}: items from both browsers are in the account`, (await remoteTracker(env, email)).some(row => row.item_id === SYNC_B));

  // Offline: the change waits in a queue and goes when the browser is back online.
  await b.context.setOffline(true);
  await b.page.selectOption(`[data-view="tracker"] [data-status="${SYNC_B}"]`, 'emailed');
  await b.page.waitForTimeout(600);
  await b.page.click('#account-button');
  check(`${tag}: offline, the account menu says the change will sync later`, /offline.*1 change will sync/i.test(await syncText(b.page)), await syncText(b.page));
  await b.page.keyboard.press('Escape');
  await b.context.setOffline(false);
  const sent = await waitFor(async () => (await remoteTracker(env, email)).find(row => row.item_id === SYNC_B && row.status === 'emailed'), b.page);
  check(`${tag}: back online, the queued change is sent`, Boolean(sent));

  // Browser A picks up B's changes when it reloads.
  await a.page.goto(`${env.base}#/tracker`);
  await a.page.reload();
  await waitFor(async () => (await a.page.locator(`[data-view="tracker"] [data-status="${SYNC_B}"]`).count()) > 0, a.page);
  check(`${tag}: the other browser gets the changes`, await a.page.inputValue(`[data-view="tracker"] [data-status="${SYNC_A}"]`) === 'replied'
    && await a.page.inputValue(`[data-view="tracker"] [data-status="${SYNC_B}"]`) === 'emailed');

  // Signing out keeps the local copy.
  await b.page.click('#account-button');
  await b.page.click('[data-sign-out]');
  await b.page.waitForSelector('#account-button:not(.is-signed-in)');
  await b.page.reload();
  check(`${tag}: signing out keeps this browser's copy`, (await b.page.textContent('[data-shortlist-count]')).trim() === '2');
  check(`${tag}: no console errors`, a.errors.length + b.errors.length === 0, [...a.errors, ...b.errors].join(' | '));
  await a.context.close();
  await b.context.close();
}

/* ---------- Step 3: What's new, RSS and the email digest ---------- */

async function newOff(browser, env, check) {
  for (const [width, scheme] of [[1280, 'light'], [390, 'dark']]) {
    const tag = `${width} off: what's new`;
    const { page, errors, context } = await newPage(browser, env, { width, scheme, state: freshState(), reducedMotion: width < 600 });
    await page.goto(`${env.base}#/new`);
    await page.waitForSelector('.new-week');
    await shot(page, `new-${width}-${scheme}`);
    check(`${tag}: changes are grouped by week`, /^Week of \d+ \w+ \d{4}$/.test((await page.textContent('.new-week-title')).trim()));
    check(`${tag}: each change links to its page`, /^#\/(company|programmes)\//.test(await page.getAttribute('.new-title', 'href')));
    const more = page.locator('.new-more summary').first();
    if (await more.count()) {
      await more.click();
      check(`${tag}: "Show more" opens the rest`, await page.locator('.new-more[open]').count() === 1);
    }
    check(`${tag}: the email signup says it's unavailable, with RSS instead`, /unavailable right now/.test(await page.textContent('#digest-content')));
    check(`${tag}: RSS is linked in the head and the footer`, await page.locator('head link[rel="alternate"][type="application/rss+xml"][href="feed.xml"]').count() === 1
      && await page.locator('.site-footer a[href="feed.xml"]').count() === 1);
    check(`${tag}: fits the screen`, await fitsScreen(page));
    check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
  const feed = await fetch(`${env.base}feed.xml`);
  const xml = await feed.text();
  check('off: feed.xml is served as RSS 2.0', feed.ok && /<rss version="2.0"/.test(xml) && (xml.match(/<item>/g) || []).length > 0);
  // The menu link is there and works from the keyboard.
  const { page, context } = await newPage(browser, env, { state: freshState() });
  await page.goto(env.base);
  // "What's new" sits under More: open it from the keyboard, then follow the link.
  await page.focus('#nav-more-button');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-nav="new"]:focus');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.new-week');
  check('off: what\'s new: reached from the menu by keyboard', page.url().endsWith('#/new'));
  await context.close();
}

async function newMock(browser, env, check) {
  const state = freshState();
  const received = [];
  state.extra = {
    subscribe: (request, user, body, json) => {
      received.push(body);
      if (!/@/.test(body.email)) return json(422, { error: 'Please check the form.', fields: { email: 'Enter an email address.' } });
      return json(200, { ok: true });
    },
  };
  const { page, errors, context } = await newPage(browser, env, { state });
  await page.goto(`${env.base}#/new`);
  await page.waitForSelector('#digest-form');
  await page.fill('#digest-email', 'nope');
  await page.click('#digest-form button[type="submit"]');
  check('mock: digest: a bad address is caught before sending', await page.getAttribute('#digest-email', 'aria-invalid') === 'true' && received.length === 0);
  await page.fill('#digest-email', 'student@example.test');
  await page.click('#digest-form button[type="submit"]');
  await page.waitForFunction(() => /Check your inbox/.test(document.getElementById('digest-status').textContent));
  check('mock: digest: signing up asks you to confirm by email', received[0]?.email === 'student@example.test' && received[0]?.captchaToken?.startsWith('pass-'));
  await page.goto(`${env.base}#/new?email=confirmed`);
  await page.waitForSelector('.digest-notice');
  check('mock: digest: the confirmation notice shows after the link', /You’re subscribed/.test(await page.textContent('.digest-notice')));
  check('mock: digest: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

async function newLocal(browser, env, check) {
  const { sentEmails } = await import('./backend/api-harness.mjs');
  const { page, errors, context } = await newPage(browser, env, { state: freshState() });
  const email = testEmail('digest');
  await page.goto(`${env.base}#/new`);
  await page.waitForSelector('#digest-form');
  await page.fill('#digest-email', email);
  await page.click('#digest-form button[type="submit"]');
  await page.waitForFunction(() => /Check your inbox/.test(document.getElementById('digest-status').textContent));
  const mail = sentEmails.find(item => item.to === email);
  check('local: digest: the confirmation email was sent', Boolean(mail));
  const link = /(http\S+confirm=[0-9a-f]+)/.exec(mail?.text || '')?.[1];
  await page.goto(link);
  check('local: digest: the link opens a page with a button (nothing confirmed yet)', await page.locator('button[type="submit"]').count() === 1);
  await page.click('button[type="submit"]');
  await page.waitForSelector('.digest-notice');
  check('local: digest: the button confirms and returns to What\'s new', /You’re subscribed/.test(await page.textContent('.digest-notice')));
  check('local: digest: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

/* ---------- Step 4: events ---------- */

// The researched file plus one event that ended yesterday, so the past toggle has something to show.
async function withPastEvent(context, base) {
  const file = await (await fetch(`${base}data/events.json`)).json();
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  file.events.unshift({ ...file.events[0], id: 'test-past-event', title: 'A test event that has ended', startDate: yesterday, endDate: '', cost: '£10', type: 'Talk', city: 'Leeds' });
  await context.route(/\/data\/events\.json/, route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(file) }));
  return file.events;
}

const readDownload = async download => {
  const stream = await download.createReadStream();
  let text = '';
  for await (const chunk of stream) text += chunk;
  return text;
};

async function eventsOff(browser, env, check) {
  for (const [width, scheme] of [[1280, 'light'], [390, 'dark']]) {
    const tag = `${width} off: events`;
    const { page, errors, context } = await newPage(browser, env, { width, scheme, state: freshState(), reducedMotion: width < 600 });
    const events = await withPastEvent(context, env.base);
    await page.goto(`${env.base}#/events`);
    await page.waitForSelector('.event-card');
    const upcoming = events.length - 1;
    check(`${tag}: every upcoming event is listed, the past one hidden`, await page.locator('.event-card').count() === upcoming && await page.locator('#event-test-past-event').count() === 0);
    check(`${tag}: grouped under month headings`, /^[A-Z][a-z]+ \d{4}$/.test((await page.textContent('.event-month-title')).trim()));
    check(`${tag}: the count says one past event is hidden`, /1 past hidden/.test(await page.textContent('#events-content .result-count')));
    check(`${tag}: each card has register, organiser and calendar links`, await page.locator('.event-card').first().locator('a[href^="http"]').count() >= 1
      && await page.locator('.event-card [data-event-ics]').count() === upcoming);
    await shot(page, `events-${width}-${scheme}`);
    check(`${tag}: suggesting an event is unavailable`, /unavailable right now/.test(await page.textContent('#event-suggest-body')));
    check(`${tag}: fits the screen`, await fitsScreen(page));
    check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  const { page, errors, context } = await newPage(browser, env, { state: freshState() });
  const events = await withPastEvent(context, env.base);
  await page.goto(`${env.base}#/events`);
  await page.waitForSelector('.event-card');
  // Filters go in the URL and survive a reload.
  await page.selectOption('#event-type', 'Careers fair');
  const fairs = events.filter(event => event.type === 'Careers fair' && event.id !== 'test-past-event').length;
  check('off: events: the type filter narrows the list', await page.locator('.event-card').count() === fairs && fairs > 0);
  check('off: events: the type filter is in the URL', /#\/events\?type=Careers(\+|%20)fair/.test(page.url()));
  await page.reload();
  await page.waitForSelector('.event-card');
  check('off: events: filters survive a reload', await page.locator('.event-card').count() === fairs && await page.inputValue('#event-type') === 'Careers fair');
  await page.selectOption('#event-type', '');
  await page.click('[data-event-toggle="online"]');
  const online = events.filter(event => event.online).length;
  check('off: events: online only', await page.locator('.event-card').count() === online && /online=1/.test(page.url()));
  await page.click('[data-event-toggle="online"]');
  await page.click('[data-event-toggle="free"]');
  const free = events.filter(event => /^free\b/i.test(event.cost) && event.id !== 'test-past-event').length;
  check('off: events: free only', await page.locator('.event-card').count() === free && free > 0);
  await page.click('[data-event-toggle="free"]');
  await page.selectOption('#event-city', 'London');
  check('off: events: city filter', (await page.locator('.event-card .event-facts').allTextContents()).every(text => /London/.test(text)));
  await page.selectOption('#event-city', '');
  // Past events come back with the toggle, marked as past; by keyboard.
  await page.focus('[data-event-toggle="past"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#event-test-past-event');
  check('off: events: the past toggle shows ended events, marked Past', /Past/.test(await page.textContent('#event-test-past-event .event-date')) && /past=1/.test(page.url()));
  check('off: events: focus stays on the toggle after it re-renders', await page.evaluate(() => document.activeElement?.dataset.eventToggle) === 'past');
  await page.keyboard.press('Enter');
  // Calendar files.
  let [download] = await Promise.all([page.waitForEvent('download'), page.locator('.event-card [data-event-ics]').first().click()]);
  let ics = await readDownload(download);
  check('off: events: one event downloads as .ics', /\.ics$/.test(download.suggestedFilename()) && (ics.match(/BEGIN:VEVENT/g) || []).length === 1 && /DTSTART;VALUE=DATE:\d{8}/.test(ics));
  await page.click('[data-event-toggle="free"]');
  [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-events-ics]')]);
  ics = await readDownload(download);
  check('off: events: "Add these" downloads only the filtered events', (ics.match(/BEGIN:VEVENT/g) || []).length === free);
  // Reached from the menu.
  await page.goto(env.base);
  await page.focus('[data-nav="events"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.event-card');
  check('off: events: reached from the menu by keyboard', page.url().endsWith('#/events'));
  check('off: events: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

const EVENT_FORM = { title: 'E2E careers evening', organiser: 'Example Society', type: 'Careers fair', city: 'Leeds', source: 'https://example.org/events/e2e' };
const inDays = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

async function fillEventForm(page, title) {
  if (!await page.locator('#event-suggest[open]').count()) await page.click('#event-suggest summary');
  await page.waitForSelector('#event-suggest-form');
  await page.fill('#event-s-title', title);
  await page.fill('#event-s-organiser', EVENT_FORM.organiser);
  await page.selectOption('#event-s-type', EVENT_FORM.type);
  await page.fill('#event-s-start', inDays(40));
  await page.fill('#event-s-city', EVENT_FORM.city);
  await page.fill('#event-s-source', EVENT_FORM.source);
}

async function eventsMock(browser, env, check) {
  const state = freshState();
  state.live.events = [{ id: 'approved-suggestion', title: 'An approved suggestion', organiser: 'Example Society', type: 'Talk', start_date: inDays(20), end_date: null, city: 'Bristol', online: false, source_url: 'https://example.org/talk', company_slugs: [] }];
  const { page, errors, context } = await newPage(browser, env, { width: 390, state });
  await page.goto(`${env.base}#/events`);
  await page.waitForSelector('#event-approved-suggestion');
  check('mock: events: approved suggestions from the backend are listed', /Bristol/.test(await page.textContent('#event-approved-suggestion')));
  await page.click('#event-suggest summary');
  await page.waitForSelector('#event-suggest-form');
  await page.click('#event-suggest-form button[type="submit"]');
  check('mock: events: an empty form is caught before sending', /Add the name/.test(await page.textContent('#event-s-status')) && !state.calls.some(call => call.name === 'submit'));
  await fillEventForm(page, EVENT_FORM.title);
  // Postel: a date typed as "15 jan" and a link without https:// are accepted
  // and shown cleaned.
  await page.fill('#event-s-start', '  15 jan ');
  await page.fill('#event-s-source', 'example.org/events/e2e');
  await page.focus('#event-s-city');
  check('mock: events: "15 jan" is read and shown as a full date', /^15 Jan 20\d\d$/.test(await page.inputValue('#event-s-start')), await page.inputValue('#event-s-start'));
  check('mock: events: a link without https:// gets it', await page.inputValue('#event-s-source') === 'https://example.org/events/e2e');
  await page.fill('#event-s-start', 'next-ish');
  await page.click('#event-suggest-form button[type="submit"]');
  check('mock: events: a date it can’t read is explained, not guessed', /Couldn’t read that date/.test(await page.textContent('#event-s-status')) && !state.suggestions.length);
  await page.fill('#event-s-start', '15 jan');
  await page.fill('#event-s-source', 'not a link');
  await page.click('#event-suggest-form button[type="submit"]');
  await page.waitForFunction(() => document.getElementById('event-s-source').getAttribute('aria-invalid') === 'true');
  check('mock: events: a bad link is marked on the field', true);
  await page.fill('#event-s-source', EVENT_FORM.source);
  await page.click('#event-suggest-form button[type="submit"]');
  await page.waitForFunction(() => /Thanks/.test(document.getElementById('event-s-status').textContent));
  const sent = state.suggestions.at(-1)?.payload;
  check('mock: events: the suggestion is sent with a captcha', sent?.form === 'event' && sent.title === EVENT_FORM.title && sent.captchaToken?.startsWith('pass-') && sent.online === false && !('endDate' in sent));
  check('mock: events: the typed date is sent as an ISO date', /^20\d\d-01-15$/.test(sent?.startDate || ''), sent?.startDate);
  check('mock: events: fits the screen at 390', await fitsScreen(page));
  check('mock: events: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

async function eventsLocal(browser, env, check) {
  const { page, errors, context } = await newPage(browser, env, { state: freshState() });
  const title = `E2E careers evening ${Date.now()}`;
  await page.goto(`${env.base}#/events`);
  await page.waitForSelector('.event-card');
  await fillEventForm(page, title);
  await page.click('#event-suggest-form button[type="submit"]');
  await page.waitForFunction(() => /Thanks/.test(document.getElementById('event-s-status').textContent));
  check('local: events: a signed-out suggestion is accepted', true);
  // An admin approves it and it appears on the page.
  const email = testEmail('events-admin');
  await signIn(page, env, email);
  await makeAdmin(env, email);
  await page.goto(`${env.base}#/admin`);
  await page.reload();
  await page.waitForSelector('[data-queue="events"]');
  await page.click('[data-queue="events"]');
  const item = page.locator('.admin-item', { hasText: title });
  await item.waitFor();
  await item.locator('[data-decide="approve"]').click();
  await page.waitForFunction(() => /Saved/.test(document.getElementById('admin-message')?.textContent || ''));
  await page.goto(`${env.base}#/events`);
  // Live data is cached for five minutes in the tab; a new visit sees it at once.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.waitForSelector('.event-card');
  check('local: events: once approved, the suggestion is listed', await page.locator('.event-card', { hasText: title }).count() === 1);
  check('local: events: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

/* ---------- Step 5: founders ---------- */

const OPEN_SLUG = 'houdini-bio';
const CLAIM_SLUG = 'octopath-ai'; // website octopath.ai, confirmed
const liveOpening = (slug, extra = {}) => ({ id: `opening-${slug}`, company_slug: slug, open: true, roles: ['lab', 'data'], timing: 'Summer 2027, 8–10 weeks', paid: true, how_to_apply: 'Email careers with a CV', valid_until: inDays(60), confirmed_at: '2027-03-04T10:00:00Z', ...extra });

async function founderOff(browser, env, check) {
  for (const [width, scheme] of [[1280, 'light'], [390, 'dark']]) {
    const tag = `${width} off: founders`;
    const { page, errors, context } = await newPage(browser, env, { width, scheme, state: freshState(), reducedMotion: width < 600 });
    await page.goto(`${env.base}#/for-founders`);
    await page.waitForSelector('#founder-find');
    await shot(page, `for-founders-${width}-${scheme}`);
    check(`${tag}: the page explains checking and pay`, /work email/.test(await page.textContent('[data-view="for-founders"]')) && /National Minimum Wage/.test(await page.textContent('[data-view="for-founders"]')));
    check(`${tag}: fits the screen`, await fitsScreen(page));
    await page.fill('#founder-company', 'No Such Company');
    await page.click('#founder-find button[type="submit"]');
    check(`${tag}: an unknown company is caught`, await page.getAttribute('#founder-company', 'aria-invalid') === 'true');
    await page.fill('#founder-company', 'Octopath AI');
    await page.click('#founder-find button[type="submit"]');
    await page.waitForFunction(() => location.hash === '#/manage/octopath-ai');
    await page.waitForFunction(() => /unavailable right now/.test(document.getElementById('manage-content').textContent));
    check(`${tag}: managing a company says it's unavailable`, true);
    check(`${tag}: manage fits the screen`, await fitsScreen(page));
    await page.goto(`${env.base}#/company/${CLAIM_SLUG}`);
    await page.waitForSelector('.claim-link');
    check(`${tag}: the company page links to "Is this your company? Update it"`, await page.getAttribute('.claim-link', 'href') === `#/manage/${CLAIM_SLUG}`);
    check(`${tag}: no open-to-interns badge without the backend`, await page.locator('.open-badge').count() === 0);
    await page.goto(`${env.base}#/`);
    await page.waitForSelector('.company-row');
    check(`${tag}: the "Open to interns" chip is hidden while none are live`, await page.locator('[data-quick="open"]').isHidden());
    check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
}

// A stand-in for /api/founder with the same rules as the real one.
function founderApi(state) {
  const mine = new Map();
  return (request, user, body, json) => {
    if (!user) return json(401, { error: 'Please sign in first.' });
    const domain = user.email.split('@')[1];
    const data = mine.get(user.id) || { email: user.email, emailDomain: domain, claims: [], updates: [], openings: [] };
    mine.set(user.id, data);
    if (request.method() === 'GET') return json(200, data);
    state.founderCalls = [...(state.founderCalls || []), body];
    const claim = data.claims.find(item => item.company_slug === body.companySlug);
    if (body.action === 'claim') {
      if (claim) return json(200, { ok: true, status: claim.status, existing: true });
      const verified = domain === 'octopath.ai' && body.companySlug === CLAIM_SLUG;
      data.claims.push({ company_slug: body.companySlug, company_name: body.companySlug, work_email_domain: domain, status: verified ? 'verified' : 'pending', review_note: verified ? 'Verified automatically: your email domain matches the company website (octopath.ai).' : `Manual check needed: ${domain} is a personal email provider, so it can’t prove you work at the company.`, created_at: new Date().toISOString() });
      return json(200, { ok: true });
    }
    if (claim?.status !== 'verified') return json(403, { error: 'Only a verified founder of this company can do that.' });
    if (body.action === 'opening') {
      if (body.open && !body.roles?.length) return json(422, { error: 'Please check the form.', fields: { roles: 'Pick at least one kind of role.' } });
      data.openings.forEach(item => { item.status = 'expired'; });
      data.openings.unshift({ company_slug: body.companySlug, open: body.open, roles: body.roles || [], timing: body.timing || '', paid: body.paid ?? null, how_to_apply: body.howToApply || '', valid_until: body.validUntil, status: 'live', created_at: new Date().toISOString() });
      return json(200, { ok: true });
    }
    if (body.action === 'end-opening') {
      data.openings.forEach(item => { if (item.status === 'live') item.status = 'withdrawn'; });
      return json(200, { ok: true, ended: 1 });
    }
    if (body.action === 'correction') {
      data.updates.unshift({ company_slug: body.companySlug, changes: body.changes, status: 'pending', created_at: new Date().toISOString() });
      return json(200, { ok: true });
    }
    return json(400, { error: 'Unknown action.' });
  };
}

async function founderMock(browser, env, check) {
  const state = freshState();
  state.live.openings = [liveOpening(OPEN_SLUG), liveOpening('cambiotics', { valid_until: inDays(-1) })];
  state.extra = { founder: founderApi(state) };
  const { page, errors, context } = await newPage(browser, env, { state });
  await page.goto(`${env.base}#/`);
  await page.waitForSelector(`.company-row .open-badge`);
  const badges = await page.locator('.company-row .open-badge').allTextContents();
  check('mock: founders: the badge shows on the confirmed company only (expired ignored)', badges.length === 1 && /Open to interns · confirmed by the founders, Mar 2027/.test(badges[0]), badges.join(' | '));
  await page.click('#more-filters');
  const chip = page.locator('[data-quick="open"]');
  check('mock: founders: the "Open to interns (confirmed)" chip appears with its count', await chip.isVisible() && (await chip.textContent()).includes('1'));
  await chip.click();
  await shot(page, 'list-open-filter-1280-light');
  check('mock: founders: the chip filters the list and goes in the URL', await page.locator('.company-row').count() === 1 && /open=1/.test(page.url()));
  await chip.click();
  await page.selectOption('#sort', 'open');
  await page.waitForFunction(slug => document.querySelector('.company-row .company-open')?.getAttribute('href') === `#/company/${slug}`, OPEN_SLUG);
  check('mock: founders: "Open to interns first" puts it at the top', /sort=open/.test(page.url()));
  // The company page: badge, details and +30 in "Why X%".
  await page.goto(`${env.base}#/company/${OPEN_SLUG}`);
  await page.waitForSelector('.opening-panel');
  const panel = await page.textContent('.opening-panel');
  check('mock: founders: the company page lists roles, timing, pay and how to apply', /Lab, Data and computational/.test(panel) && /Summer 2027/.test(panel) && /Paid\s*Yes/.test(panel) && /Email careers/.test(panel));
  await shot(page, 'company-open-to-interns-1280-light');
  const why = await page.textContent('.estimates-panel');
  check('mock: founders: "Why X%" shows the +30 founders’ factor', /Open to interns, confirmed by the founders\s*\+30/.test(why));

  // Manage: sign in with a work email at the website's domain, claim, answer, correct.
  await page.goto(`${env.base}#/manage/${CLAIM_SLUG}`);
  await page.waitForSelector('[data-founder-sign-in]');
  check('mock: founders: manage asks you to sign in with an address at the website domain', /octopath\.ai/.test(await page.textContent('#manage-content')));
  await signIn(page, env, `founder-${Date.now()}@octopath.ai`);
  await page.waitForSelector('[data-claim]');
  check('mock: founders: it says the domain matches', /matches the company’s website/.test(await page.textContent('#manage-content')));
  await page.click('[data-claim]');
  await page.waitForSelector('#opening-form');
  check('mock: founders: a matching domain is verified at once', /verified founder/.test(await page.textContent('.manage-status')));
  await page.uncheck('[name="opening-role"][value="lab"]').catch(() => {});
  await page.click('#opening-form button[type="submit"]');
  check('mock: founders: at least one role is required', /at least one/.test(await page.textContent('#opening-status')));
  await page.check('[name="opening-role"][value="lab"]');
  await page.fill('#opening-timing', 'Summer 2027');
  await page.fill('#opening-apply', 'Email careers@octopath.ai');
  await page.check('[name="opening-paid"][value="true"]');
  check('mock: founders: valid until is limited to 6 months', (await page.getAttribute('#opening-until', 'max')) <= new Date(Date.now() + 186 * 86400000).toISOString().slice(0, 10));
  await page.click('.wage-note summary');
  check('mock: founders: the minimum-wage note opens and links GOV.UK', await page.locator('.wage-note[open] a[href="https://www.gov.uk/employment-rights-for-interns"]').count() === 1);
  await page.click('#opening-form button[type="submit"]');
  await page.waitForFunction(() => /Saved and live/.test(document.getElementById('opening-status')?.textContent || ''));
  const sent = state.founderCalls.at(-1);
  check('mock: founders: the answer is sent with roles, pay and an end date', sent.action === 'opening' && sent.open === true && sent.roles.join() === 'lab' && sent.paid === true && /^\d{4}-\d{2}-\d{2}$/.test(sent.validUntil));
  check('mock: founders: it shows as live with "End it now"', /Live now/.test(await page.textContent('.manage-current')));
  await page.check('[name="opening-open"][value="false"]');
  check('mock: founders: "Not right now" hides the details', await page.locator('.opening-details').isHidden());
  await page.check('[name="opening-open"][value="true"]');
  // A correction: each change needs a source.
  await page.fill('.change-row [data-change-to]', 'Cambridge');
  await page.selectOption('.change-row [data-change-field]', 'city');
  await page.click('#corrections-form button[type="submit"]');
  check('mock: founders: a correction without a source is caught', await page.getAttribute('.change-row [data-change-source]', 'aria-invalid') === 'true');
  await page.fill('.change-row [data-change-source]', 'https://octopath.ai/about');
  await page.click('#corrections-form button[type="submit"]');
  await page.waitForSelector('.manage-sent');
  await shot(page, 'manage-verified-1280-light');
  check('mock: founders: the correction is listed as waiting for review', /Waiting for review/.test(await page.textContent('.manage-sent')) && /City → “Cambridge”/.test(await page.textContent('.manage-sent')));
  check('mock: founders: fits the screen', await fitsScreen(page));
  check('mock: founders: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();

  // A personal email: manual check, with the status shown.
  const other = await newPage(browser, env, { width: 390, scheme: 'dark', state });
  await other.page.goto(`${env.base}#/manage/${CLAIM_SLUG}`);
  await other.page.waitForSelector('[data-founder-sign-in]');
  await signIn(other.page, env, `someone-${Date.now()}@gmail.com`);
  await other.page.waitForSelector('[data-claim]');
  await other.page.click('[data-claim]');
  await other.page.waitForSelector('.manage-status.is-pending');
  check('mock: founders: a personal email shows "Manual check needed" and why', /Manual check needed/.test(await other.page.textContent('.manage-status')) && /personal email/.test(await other.page.textContent('.manage-status')));
  await shot(other.page, 'manage-pending-390-dark');
  check('mock: founders: no forms until verified', await other.page.locator('#opening-form').count() === 0);
  check('mock: founders: 390 dark fits the screen', await fitsScreen(other.page));
  check('mock: founders: 390 no console errors', other.errors.length === 0, other.errors.join(' | '));
  await other.context.close();
}

async function founderLocal(browser, env, check) {
  const { page, errors, context } = await newPage(browser, env, { state: freshState() });
  await page.goto(`${env.base}#/manage/${CLAIM_SLUG}`);
  await page.waitForSelector('[data-founder-sign-in]');
  await signIn(page, env, testEmail('founder').replace('@example.test', '@octopath.ai'));
  await page.waitForSelector('[data-claim]');
  await page.click('[data-claim]');
  await page.waitForSelector('#opening-form');
  check('local: founders: a work email at the website domain is verified at once', /verified founder/.test(await page.textContent('.manage-status')));
  await page.check('[name="opening-role"][value="data"]');
  await page.fill('#opening-timing', 'Any time, part-time');
  await page.click('#opening-form button[type="submit"]');
  await page.waitForFunction(() => /Saved and live/.test(document.getElementById('opening-status')?.textContent || ''));
  check('local: founders: the answer is live', /Live now/.test(await page.textContent('.manage-current')));
  await page.fill('.change-row [data-change-to]', 'Cambridge');
  await page.selectOption('.change-row [data-change-field]', 'city');
  await page.fill('.change-row [data-change-source]', 'https://octopath.ai/');
  await page.click('#corrections-form button[type="submit"]');
  await page.waitForSelector('.manage-sent');
  check('local: founders: the correction waits for review', /Waiting for review/.test(await page.textContent('.manage-sent')));
  // Students see it straight away on a new visit.
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(`${env.base}#/company/${CLAIM_SLUG}`);
  await page.reload();
  await page.waitForSelector('.company-title .open-badge');
  check('local: founders: the badge and details show on the company page', /Data and computational/.test(await page.textContent('.opening-panel')));
  // End it, so other runs start clean.
  await page.goto(`${env.base}#/manage/${CLAIM_SLUG}`);
  await page.waitForSelector('[data-end-opening]');
  await page.click('[data-end-opening]');
  await page.waitForFunction(() => /Ended/.test(document.getElementById('opening-status')?.textContent || ''));
  check('local: founders: the founder can end it', true);
  check('local: founders: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

/* ---------- Step 6: outcome reports ---------- */

const REPORT_SLUG = 'cambiotics';
const daysAgo = days => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
// A tracker with one company emailed 20 days ago (nudge) and one emailed 3 days ago.
const trackerStorage = () => ({
  'bt-stars': [REPORT_SLUG, 'octopath-ai'],
  'bt-tracker': { [REPORT_SLUG]: { status: 'emailed', changed: daysAgo(20), note: '' }, 'octopath-ai': { status: 'emailed', changed: daysAgo(3), note: '' } },
});
// The same, with the Outreach coach's record of the email to REPORT_SLUG.
const SENT = { sentOn: daysAgo(20), role: 'CEO', name: '', variant: 'founder', subject: 'Cambiotics + a student', subjectStyle: 'intro', words: 104, tone: 'warm', followUps: [daysAgo(13)] };
const trackerWithRecord = () => {
  const storage = trackerStorage();
  storage['bt-tracker'][REPORT_SLUG].outreach = SENT;
  return storage;
};

async function outcomesOff(browser, env, check) {
  for (const [width, scheme] of [[1280, 'light'], [390, 'dark']]) {
    const tag = `${width} off: reports`;
    const { page, errors, context } = await newPage(browser, env, { width, scheme, state: freshState(), storage: trackerStorage(), reducedMotion: width < 600 });
    await page.goto(`${env.base}#/tracker`);
    await page.waitForSelector('[data-view="tracker"] .tracker-row');
    const nudge = page.locator(`[data-tracker-row="${REPORT_SLUG}"] .report-nudge`);
    check(`${tag}: the tracker nudges after 14+ days in Emailed`, await nudge.count() === 1 && await page.locator('[data-tracker-row="octopath-ai"] .report-nudge').count() === 0);
    check(`${tag}: other contacted companies get a plain "Report what happened" link`, await page.locator('[data-tracker-row="octopath-ai"] .tracker-report a').count() === 1);
    await nudge.locator('a').click();
    await page.waitForSelector('#report-details[open]');
    await page.waitForFunction(() => /unavailable right now/.test(document.getElementById('report-body')?.textContent || ''));
    check(`${tag}: the link opens the report form, which says it's unavailable`, true);
    await page.waitForFunction(() => /unavailable/.test(document.getElementById('outcome-summary')?.textContent || ''));
    check(`${tag}: the summary says it's unavailable`, true);
    check(`${tag}: fits the screen`, await fitsScreen(page));
    await page.goto(`${env.base}#/method`);
    await page.waitForFunction(() => /Unavailable right now/.test(document.getElementById('method-calibration-content')?.textContent || ''));
    check(`${tag}: the Method page explains predicted vs reported needs the backend`, true);
    check(`${tag}: no console errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }
}

// A stand-in for /api/reports.
function reportsApi(state) {
  state.reports = [];
  return (request, user, body, json, url) => {
    if (!user) return json(401, { error: 'Please sign in first.' });
    if (request.method() === 'GET') return json(200, { reports: state.reports.filter(row => !url.searchParams.get('company') || row.company_slug === url.searchParams.get('company')) });
    if (request.method() === 'DELETE') {
      state.reports = state.reports.filter(row => row.id !== body.id);
      return json(200, { ok: true, deleted: true });
    }
    if (state.failNextReport) {
      state.failNextReport = false;
      return json(503, { error: 'Unavailable.' });
    }
    if (state.reports.some(row => row.company_slug === body.companySlug && row.month === body.month)) return json(409, { error: 'You’ve already reported this company for that month. Delete that report first to change it.' });
    const row = { id: `00000000-0000-4000-8000-00000000000${state.reports.length}`, company_slug: body.companySlug, outcome: body.outcome, month: body.month, contact_method: body.contactMethod, year_bucket: body.yearBucket, tip: body.tip || null, variant: body.variant ?? null, word_count: body.wordCount ?? null, follow_up: body.followUp ?? null, status: 'pending', created_at: new Date().toISOString() };
    state.reports.push(row);
    state.lastReport = body;
    return json(201, { ok: true, id: row.id, status: 'pending' });
  };
}

async function outcomesMock(browser, env, check) {
  const state = freshState();
  state.live.outcomes = [{ company_slug: REPORT_SLUG, reports: 4, no_reply: 2, not_now: 1, call: 1, internship: 0, first_month: '2026-10', last_month: '2026-12', tips: ['Ask about their fermentation work'] }];
  state.live.stats = { approved_reports: 12 };
  state.extra = { reports: reportsApi(state) };
  const { page, errors, context } = await newPage(browser, env, { state, storage: trackerWithRecord() });
  await page.goto(`${env.base}#/company/${REPORT_SLUG}`);
  await page.waitForSelector('.outcome-bars');
  const summary = await page.textContent('#outcome-summary');
  check('mock: reports: the summary shows counts and shares, anonymously', /4 reports/.test(summary) && /No reply after 2\+ weeks\s*2\s*\(50%\)/.test(summary) && /fermentation/.test(summary));
  await page.goto(`${env.base}#/company/octopath-ai`);
  await page.waitForFunction(() => /Fewer than 3 reports/.test(document.getElementById('outcome-summary')?.textContent || ''));
  check('mock: reports: a company with fewer than 3 shows no figures', await page.locator('.outcome-bars').count() === 0);
  await page.goto(`${env.base}#/company/${REPORT_SLUG}?report=1`);
  await page.waitForSelector('[data-report-sign-in]');
  check('mock: reports: signed out, the form asks you to sign in', /anonymous/.test(await page.textContent('#report-body')));
  await signIn(page, env, testEmail('reporter'));
  await page.waitForSelector('#report-form');
  await page.click('#report-form button[type="submit"]');
  check('mock: reports: outcome and year are required', await page.getAttribute('#report-outcome', 'aria-invalid') === 'true' && !state.lastReport);
  const share = await page.textContent('label:has(#report-share-outreach)');
  check('mock: reports: “how I wrote it” is offered, unticked, saying exactly what it shares', !(await page.isChecked('#report-share-outreach'))
    && /Startup founder/.test(share) && /word count \(104\)/.test(share) && /follow-ups you sent \(1\)/.test(share) && /never per person/.test(share), share.replace(/\s+/g, ' '));
  await page.selectOption('#report-outcome', 'no_reply');
  await page.selectOption('#report-year', 'second');
  await page.selectOption('#report-contact', 'linkedin');
  await page.fill('#report-tip', 'Try LinkedIn after a week');
  // Optimistic, with rollback: the thanks shows at once; when the send fails
  // the form comes back with every answer in place and the reason.
  state.failNextReport = true;
  await page.click('#report-form button[type="submit"]');
  await page.waitForFunction(() => /^Not sent/.test(document.getElementById('report-status')?.textContent || ''));
  check('mock: reports: a failed send rolls back, keeping the answers and saying why', await page.inputValue('#report-outcome') === 'no_reply'
    && await page.inputValue('#report-tip') === 'Try LinkedIn after a week' && !(await page.isDisabled('#report-form button[type="submit"]'))
    && /still here/.test(await page.textContent('#report-status')) && /not sent/i.test(await page.textContent('.toasts')));
  await page.click('#report-form button[type="submit"]');
  await page.waitForSelector('.my-reports');
  check('mock: reports: sent with the fields chosen', state.lastReport.outcome === 'no_reply' && state.lastReport.contactMethod === 'linkedin' && state.lastReport.yearBucket === 'second' && /^\d{4}-\d{2}$/.test(state.lastReport.month));
  check('mock: reports: unticked, nothing about the email is sent', !('variant' in state.lastReport) && !('wordCount' in state.lastReport) && !('followUp' in state.lastReport));
  check('mock: reports: your report is listed as waiting for review', /Waiting for review/.test(await page.textContent('.my-reports')));
  await shot(page, 'company-report-1280-light');
  await page.click('[data-delete-report]');
  await page.waitForFunction(() => /Deleted/.test(document.getElementById('report-status')?.textContent || ''));
  check('mock: reports: the reporter can delete it', state.reports.length === 0 && await page.locator('.my-reports').count() === 0);
  await page.selectOption('#report-outcome', 'no_reply');
  await page.selectOption('#report-year', 'second');
  await page.check('#report-share-outreach');
  await page.click('#report-form button[type="submit"]');
  await page.waitForSelector('.my-reports');
  check('mock: reports: ticked, the situation, word count and follow-up number go with it', state.lastReport.variant === 'founder' && state.lastReport.wordCount === 104 && state.lastReport.followUp === 1
    && !JSON.stringify(state.lastReport).includes('Cambiotics + a student'), JSON.stringify(state.lastReport));
  await page.goto(`${env.base}#/method`);
  await page.waitForFunction(() => /So far: 12/.test(document.getElementById('method-calibration-content')?.textContent || ''));
  check('mock: reports: under 30 reports the Method page says how many so far', true);
  // The one 503 is the failure this test injects to check the rollback.
  const unexpected = errors.filter(error => !/status of 503/.test(error));
  check('mock: reports: no console errors (beyond the injected 503)', unexpected.length === 0 && errors.length - unexpected.length === 1, errors.join(' | '));
  await context.close();

  // The outreach guide: opt-in totals once the view returns them (30+ reports, groups of 5+).
  const shared = freshState();
  shared.live.outreach = [
    { dimension: 'variant', value: 'founder', reports: 20, replies: 9, calls: 4 },
    { dimension: 'variant', value: 'spinout', reports: 12, replies: 6, calls: 3 },
    { dimension: 'follow_up', value: '1', reports: 15, replies: 8, calls: 3 },
  ];
  const guidePage = await newPage(browser, env, { width: 390, scheme: 'light', state: shared });
  await guidePage.page.goto(`${env.base}#/outreach/results`);
  await guidePage.page.waitForSelector('#outreach-results-content table');
  const results = await guidePage.page.textContent('#outreach-results-content');
  check('mock: reports: the outreach guide shows the opt-in totals by situation and follow-ups', /Startup founder\s*20\s*45%\s*20%/.test(results) && /By follow-ups sent first/.test(results) && /One\s*15/.test(results) && !/By length/.test(results), results.replace(/\s+/g, ' ').slice(0, 300));
  check('mock: reports: guide results fit at 390, no console errors', await fitsScreen(guidePage.page) && guidePage.errors.length === 0, guidePage.errors.join(' | '));
  await guidePage.context.close();

  // 30+: the table by band.
  const full = freshState();
  full.live.calibration = { total: 34, bands: [{ band: '5–19%', reports: 12, predicted: 12, reported: 8, replied: 33 }, { band: '20–34%', reports: 19, predicted: 26, reported: 21, replied: 47 }, { band: '35–49%', reports: 'fewer than 3', predicted: null, reported: null, replied: null }, { band: '50–65%', reports: 0, predicted: null, reported: null, replied: null }] };
  const method = await newPage(browser, env, { width: 390, scheme: 'dark', state: full });
  await method.page.goto(`${env.base}#/method`);
  await method.page.waitForSelector('.calibration-table');
  const table = await method.page.textContent('.calibration-table');
  check('mock: reports: from 30 reports the Method page shows predicted vs reported by band', /20–34%\s*19\s*26%\s*21%\s*47%/.test(table) && /fewer than 3/.test(table));
  check('mock: reports: the table fits at 390', await fitsScreen(method.page));
  await shot(method.page, 'method-calibration-390-dark');
  check('mock: reports: 390 no console errors', method.errors.length === 0, method.errors.join(' | '));
  await method.context.close();
}

async function outcomesLocal(browser, env, check) {
  const { page, errors, context } = await newPage(browser, env, { state: freshState(), storage: trackerWithRecord() });
  await page.goto(`${env.base}#/tracker`);
  await page.waitForSelector(`[data-tracker-row="${REPORT_SLUG}"] .report-nudge a`);
  await signIn(page, env, testEmail('reporter'));
  await page.click(`[data-tracker-row="${REPORT_SLUG}"] .report-nudge a`);
  await page.waitForSelector('#report-form');
  await page.selectOption('#report-outcome', 'not_now');
  await page.selectOption('#report-year', 'final');
  await page.selectOption('#report-month', { index: 1 });
  await page.check('#report-share-outreach');
  await page.click('#report-form button[type="submit"]');
  await page.waitForSelector('.my-reports');
  check('local: reports: sent from the tracker nudge and listed', /Replied: not now/.test(await page.textContent('.my-reports')));
  const { rest } = await import('./backend/helpers.mjs');
  const { data: [stored] } = await rest('service', `outcome_reports?company_slug=eq.${REPORT_SLUG}&order=created_at.desc&limit=1`);
  check('local: reports: the opted-in email details are stored with the report', stored?.variant === 'founder' && stored.word_count === 104 && stored.follow_up === 1, JSON.stringify(stored));
  await page.selectOption('#report-outcome', 'call');
  await page.selectOption('#report-year', 'final');
  await page.selectOption('#report-month', { index: 1 });
  await page.click('#report-form button[type="submit"]');
  await page.waitForFunction(() => /already reported/.test(document.getElementById('report-status')?.textContent || ''));
  check('local: reports: a second report for the same month is refused', true);
  await page.click('[data-delete-report]');
  await page.waitForFunction(() => /Deleted/.test(document.getElementById('report-status')?.textContent || ''));
  check('local: reports: deleted by its author', await page.locator('.my-reports').count() === 0);
  check('local: reports: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

/* ---------- Placement agents ---------- */

// Made-up postings in the shape agents/run.mjs writes to data/found-postings.json.
const FOUND = {
  live: { id: 'e2e-live', source: 'greenhouse', employer: 'Example Bio Ltd', companySlug: 'example-bio-e2e', title: 'Summer Intern - Assay Development', type: 'Summer internship', function: 'R&D lab', locations: ['Cambridge'], startDate: '', duration: '10 weeks', opensDate: '', closesDate: inDays(30), pay: '', eligibilitySummary: 'For undergraduates.', applyUrl: 'https://example.org/jobs/1', sourceUrl: 'https://example.org/jobs/1', programmeId: '', employerConfirmed: true, publishedAt: inDays(-2), lastChecked: inDays(0), status: 'live' },
  expired: { id: 'e2e-expired', source: 'lever', employer: 'Example Bio Ltd', companySlug: 'example-bio-e2e', title: 'Spring Week - Old', type: 'Spring week', function: 'Other', locations: ['London'], closesDate: inDays(-3), applyUrl: 'https://example.org/jobs/2', sourceUrl: 'https://example.org/jobs/2', publishedAt: inDays(-40), lastChecked: inDays(-3), status: 'expired' },
};

async function withFoundSnapshot(context, postings) {
  await context.route(/\/data\/found-postings\.json/, route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ generated: new Date().toISOString(), postings }) }));
}

const foundLink = id => `#programme-results a[href="#/programmes/found-${id}"]`;

async function placementsOff(browser, env, check) {
  const { page, errors, context } = await newPage(browser, env, { state: freshState() });
  await withFoundSnapshot(context, [FOUND.live, FOUND.expired]);
  await page.goto(`${env.base}#/programmes`);
  await page.waitForSelector(foundLink('e2e-live'));
  check('off: agents: found postings show from the snapshot without a backend', true);
  check('off: agents: expired postings drop out', await page.locator(foundLink('e2e-expired')).count() === 0);
  const row = await page.$eval(foundLink('e2e-live'), link => link.closest('li').textContent);
  check('off: agents: the row says it was found automatically and is new', /Found automatically · checked/.test(row) && /New/.test(row), row.replace(/\s+/g, ' ').slice(0, 160));
  await page.click(foundLink('e2e-live'));
  await page.waitForSelector('#programme-content .found-callout');
  check('off: agents: the page has the "found automatically" callout', /employer's own site/.test(await page.textContent('#programme-content .found-callout')));
  check('off: agents: Apply goes to the employer', await page.locator('#programme-content a[href="https://example.org/jobs/1"]').count() > 0);
  await page.goto(`${env.base}#/programmes`);
  await page.waitForSelector('#programme-results');
  check('off: agents: no "Seen it on LinkedIn?" form without a backend', await page.locator('.seen-it').count() === 0);
  check('off: agents: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

async function placementsMock(browser, env, check) {
  const state = freshState();
  // The backend says the snapshot's posting has since expired, and has a newer one.
  const newer = { id: 'e2e-api', source: 'reed', employer: 'Example Bio Ltd', company_slug: 'example-bio-e2e', title: 'Industrial Placement - Bioprocess', type: 'Year in industry', function: 'R&D lab', locations: ['Oxford'], closes_date: inDays(60), apply_url: 'https://example.org/jobs/3', source_url: 'https://example.org/jobs/3', employer_confirmed: true, published_at: new Date().toISOString(), last_checked: new Date().toISOString() };
  state.live.postings = [newer];
  const posted = [];
  state.forms = {
    posting: (body, user, json) => {
      posted.push(body);
      return json(201, { ok: true, id: 'p1' });
    },
  };
  const { page, errors, context } = await newPage(browser, env, { state });
  await withFoundSnapshot(context, [FOUND.live]);
  await page.goto(`${env.base}#/programmes`);
  await page.waitForSelector(foundLink('e2e-api'));
  check('mock: agents: live postings from the backend appear', true);
  await page.waitForFunction(sel => !document.querySelector(sel), foundLink('e2e-live'));
  check('mock: agents: a posting the backend no longer lists drops out', true);
  await page.click(foundLink('e2e-api'));
  await page.waitForSelector('#programme-content .found-callout');
  check('mock: agents: Reed postings carry Reed’s attribution link', await page.locator('#programme-content .found-callout a[href="https://www.reed.co.uk/"]').count() === 1);

  // "Seen it on LinkedIn?"
  await page.goto(`${env.base}#/programmes`);
  await page.waitForSelector('#seen-programmes-form');
  check('mock: agents: the form says the link is never opened automatically', /never copy the post/.test(await page.textContent('#seen-programmes-form')));
  await page.click('#seen-programmes-send');
  check('mock: agents: an empty form is caught before sending', /Add the link/.test(await page.textContent('#seen-programmes-status')) && !posted.length);
  await page.fill('#seen-programmes-url', 'https://www.linkedin.com/jobs/view/123');
  await page.fill('#seen-programmes-employer', 'Example Bio Ltd');
  await page.fill('#seen-programmes-title', 'Summer Intern');
  await page.click('#seen-programmes-send');
  await page.waitForFunction(() => /Thanks/.test(document.getElementById('seen-programmes-status').textContent));
  check('mock: agents: the submission is sent as a posting with a captcha', posted[0]?.form === 'posting' && posted[0].url === 'https://www.linkedin.com/jobs/view/123' && posted[0].captchaToken?.startsWith('pass-') && !('closesDate' in posted[0]));
  await page.goto(`${env.base}#/tracker/programmes`);
  await page.waitForSelector('#seen-tracker-form');
  check('mock: agents: the form is in the tracker too', true);

  // Admin: the Discovered queue and the Agents panel.
  state.queues = {
    discovered: [{ id: 'd1', source: 'submission', employer: 'Example Bio Ltd', company_slug: 'astrazeneca', title: 'Summer Intern', type: 'Summer internship', function: 'Other', locations: [], submitted_url: 'https://www.linkedin.com/jobs/view/123', employer_confirmed: false, confidence: 40, confidence_reasons: ['only seen on LinkedIn', 'not found on the employer’s site'], status: 'queued', first_seen: new Date().toISOString(), programmes: [{ id: 'astrazeneca-summer', name: 'Summer internship', cycle: '2027' }] }],
  };
  state.agents = { publishingEnabled: true, runs: [{ id: 1, run_id: 'r1', agent: 'ats', started_at: new Date().toISOString(), items_seen: 26, items_new: 2, items_updated: 0, items_expired: 0, errors: 0, requests: 8, notes: '' }], sources: { greenhouse: { requests: 8, errors: 0, days: { [inDays(0)]: { requests: 8, errors: 0 } } } }, checkByHand: [{ slug: 'bayer', name: 'Bayer', url: 'https://example.org/careers', reason: 'page answered 403' }], checkByHandAt: new Date().toISOString() };
  const email = testEmail('agents-admin');
  await signIn(page, env, email);
  await makeAdmin(env, email);
  await page.goto(`${env.base}#/admin`);
  await page.waitForSelector('[data-queue="discovered"]');
  await page.click('[data-queue="discovered"]');
  const item = page.locator('.admin-item', { hasText: 'Summer Intern' });
  await item.waitFor();
  const text = await item.textContent();
  check('mock: agents: the queue shows source, confidence and reasons', /submission/.test(text) && /40/.test(text) && /only seen on LinkedIn/.test(text));
  check('mock: agents: the original post is a link for the admin, not fetched', await item.locator('a[href="https://www.linkedin.com/jobs/view/123"]').count() === 1);
  await item.locator('[data-decide="merge"]').click();
  check('mock: agents: merge asks for a programme first', /Pick a programme/.test(await page.textContent('#admin-message')));
  await item.locator('[data-merge]').selectOption('astrazeneca-summer');
  await item.locator('[data-decide="merge"]').click();
  await page.waitForFunction(() => /Saved/.test(document.getElementById('admin-message')?.textContent || ''));
  const merged = state.calls.filter(call => call.name === 'admin' && call.method === 'POST').at(-1)?.body;
  check('mock: agents: merge sends the programme', merged?.decision === 'merge' && merged.programmeId === 'astrazeneca-summer');
  await page.click('[data-queue="agents"]');
  await page.waitForSelector('.admin-agents');
  const panel = await page.textContent('.admin-agents');
  check('mock: agents: the panel shows sources, runs and the check-by-hand list', /greenhouse/.test(panel) && /ats/.test(panel) && /Bayer/.test(panel));
  await page.click('[data-publishing="off"]');
  await page.waitForSelector('[data-publishing="on"]');
  check('mock: agents: the kill switch turns automatic publishing off', state.agents.publishingEnabled === false);
  check('mock: agents: fits the screen', await fitsScreen(page));
  check('mock: agents: no console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

export const FLOWS = [
  ['foundation', { off: foundationOff, mock: foundationOn, local: foundationOn }],
  ['for you', { off: forYouOff, mock: forYouOn, local: forYouOn }],
  ['tracker sync', { off: syncOff, mock: syncOn, local: syncOn }],
  ['what\'s new', { off: newOff, mock: newMock, local: newLocal }],
  ['events', { off: eventsOff, mock: eventsMock, local: eventsLocal }],
  ['founders', { off: founderOff, mock: founderMock, local: founderLocal }],
  ['reports', { off: outcomesOff, mock: outcomesMock, local: outcomesLocal }],
  ['placement agents', { off: placementsOff, mock: placementsMock }],
];

export async function checks(browser, env, check) {
  // E2E_ONLY=events runs just the flows whose name contains that text.
  const only = process.env.E2E_ONLY;
  for (const [name, byMode] of FLOWS) {
    if (only && !name.includes(only)) continue;
    const flow = byMode[env.mode];
    if (!flow) continue;
    try {
      await flow(browser, env, check);
    } catch (error) {
      check(`${env.mode}: ${name} flow ran to the end`, false, error.message.split('\n')[0] + ' @ ' + (error.stack.split('\n').find(l => l.includes('flows.mjs')) || ''));
    }
  }
}
