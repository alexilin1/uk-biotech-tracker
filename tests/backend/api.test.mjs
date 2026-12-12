// /api functions against a local Supabase: every function, the happy path and
// malicious input (HTML and scripts, huge text, wrong types, unknown fields,
// links in text fields, replayed captchas, rate limits, missing or wrong auth).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi, captcha } from './api-harness.mjs';
import { makeUser, setRole, rest, uid } from './helpers.mjs';

let api, student, other, admin;

before(async () => {
  api = await startApi();
  [student, other, admin] = await Promise.all([makeUser('api-student'), makeUser('api-other'), makeUser('api-admin')]);
  await setRole(admin, 'admin');
});
after(() => api.close());

const startup = (extra = {}) => ({ form: 'startup', name: 'Example Bio', what: 'Enzymes for recycling', where: 'Leeds', sourceUrl: 'https://example.org/news', captchaToken: captcha(), ...extra });

/* ---------- /api/config ---------- */

test('config gives the public settings only', async () => {
  const { status, data } = await api.call('/api/config');
  assert.equal(status, 200);
  assert.equal(data.configured, true);
  assert.ok(data.publishableKey && data.supabaseUrl);
  assert.ok(!JSON.stringify(data).includes(process.env.SUPABASE_SECRET_KEY));
  assert.ok(!JSON.stringify(data).includes(process.env.HASH_SALT));
});

/* ---------- /api/submit ---------- */

test('a valid suggestion is saved for review', async () => {
  const { status, data } = await api.call('/api/submit', { method: 'POST', body: startup() });
  assert.equal(status, 201, JSON.stringify(data));
  const saved = await rest('service', `suggestions?id=eq.${data.id}&select=type,payload,status`);
  assert.equal(saved.data[0].status, 'pending');
  assert.equal(saved.data[0].payload.name, 'Example Bio');
});

test('HTML and scripts are stripped from text', async () => {
  const { status, data } = await api.call('/api/submit', { method: 'POST', body: startup({ name: '<b>Bold</b> Bio<script>alert(1)</script>', what: '<img src=x onerror=alert(1)>Proteins' }) });
  assert.equal(status, 201, JSON.stringify(data));
  const saved = await rest('service', `suggestions?id=eq.${data.id}&select=payload`);
  assert.equal(saved.data[0].payload.name, 'Bold Bio');
  assert.equal(saved.data[0].payload.what, 'Proteins');
});

test('links are refused outside link fields, and bad links in link fields', async () => {
  let result = await api.call('/api/submit', { method: 'POST', body: startup({ what: 'Visit https://spam.example now' }) });
  assert.equal(result.status, 422);
  assert.match(result.data.fields.what, /Links/);
  result = await api.call('/api/submit', { method: 'POST', body: startup({ what: 'cheap pills at pills.xyz' }) });
  assert.equal(result.status, 422);
  for (const bad of ['javascript:alert(1)', 'ftp://example.org', 'not a link', 'https://user:pw@example.org/', `https://example.org/${'a'.repeat(600)}`]) {
    result = await api.call('/api/submit', { method: 'POST', body: startup({ sourceUrl: bad }) });
    assert.equal(result.status, 422, bad);
  }
});

test('huge text, wrong types and unknown fields are refused', async () => {
  let result = await api.call('/api/submit', { method: 'POST', body: startup({ name: 'x'.repeat(5000) }) });
  assert.equal(result.status, 422);
  result = await api.call('/api/submit', { method: 'POST', body: startup({ name: 42 }) });
  assert.equal(result.status, 422);
  result = await api.call('/api/submit', { method: 'POST', body: startup({ name: ['a'] }) });
  assert.equal(result.status, 422);
  result = await api.call('/api/submit', { method: 'POST', body: startup({ isAdmin: true }) });
  assert.equal(result.status, 422);
  assert.equal(result.data.fields.isAdmin, 'Unexpected field.');
  result = await api.call('/api/submit', { method: 'POST', raw: JSON.stringify({ ...startup(), what: 'y'.repeat(20000) }) });
  assert.equal(result.status, 413);
  result = await api.call('/api/submit', { method: 'POST', raw: '{not json' });
  assert.equal(result.status, 400);
  result = await api.call('/api/submit', { method: 'POST', raw: '[1,2]' });
  assert.equal(result.status, 400);
  result = await api.call('/api/submit', { method: 'POST', body: startup({ form: 'constructor' }) });
  assert.equal(result.status, 400);
  result = await api.call('/api/submit', { method: 'POST', body: startup({ form: '__proto__' }) });
  assert.equal(result.status, 400);
});

test('missing, failed and replayed captchas are refused', async () => {
  let result = await api.call('/api/submit', { method: 'POST', body: startup({ captchaToken: undefined }) });
  assert.equal(result.status, 400);
  assert.equal(result.data.code, 'captcha_missing');
  result = await api.call('/api/submit', { method: 'POST', body: startup({ captchaToken: 'fail-123' }) });
  assert.equal(result.data.code, 'captcha_failed');
  const token = captcha();
  result = await api.call('/api/submit', { method: 'POST', body: startup({ captchaToken: token }) });
  assert.equal(result.status, 201);
  result = await api.call('/api/submit', { method: 'POST', body: startup({ captchaToken: token }) });
  assert.equal(result.status, 400);
  assert.equal(result.data.code, 'captcha_failed');
});

test('forms are rate limited per IP', async () => {
  const ip = `192.0.2.${Math.floor(Math.random() * 200) + 1}`;
  const statuses = [];
  for (let i = 0; i < 11; i += 1) {
    const result = await api.call('/api/submit', { method: 'POST', body: startup(), headers: { 'x-forwarded-for': ip } });
    statuses.push(result.status);
  }
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(201));
  assert.equal(statuses[10], 429);
});

test('forms are rate limited per signed-in user, whatever their IP', async () => {
  const user = await makeUser('busy');
  const statuses = [];
  for (let i = 0; i < 21; i += 1) {
    const result = await api.call('/api/submit', { method: 'POST', token: user.token, body: startup() });
    statuses.push(result.status);
  }
  assert.equal(statuses.filter(code => code === 201).length, 20);
  assert.equal(statuses[20], 429);
});

test('a correction must name a company on the site', async () => {
  let result = await api.call('/api/submit', { method: 'POST', body: { form: 'correction', companySlug: 'no-such-company', what: 'Moved to Leeds', sourceUrl: 'https://example.org/a', captchaToken: captcha() } });
  assert.equal(result.status, 422);
  result = await api.call('/api/submit', { method: 'POST', body: { form: 'correction', companySlug: 'octopath-ai', what: 'They moved to a new lab', sourceUrl: 'https://example.org/a', captchaToken: captcha() } });
  assert.equal(result.status, 201);
});

test('writes from another website are refused', async () => {
  const result = await api.call('/api/submit', { method: 'POST', body: startup(), headers: { origin: 'https://evil.example' } });
  assert.equal(result.status, 403);
});

test('wrong methods are refused', async () => {
  assert.equal((await api.call('/api/submit')).status, 405);
  assert.equal((await api.call('/api/config', { method: 'POST', body: {} })).status, 405);
});

/* ---------- /api/admin ---------- */

test('admin: signed out, students and forged tokens are refused', async () => {
  assert.equal((await api.call('/api/admin?queue=suggestions')).status, 401);
  assert.equal((await api.call('/api/admin?queue=suggestions', { token: student.token })).status, 403);
  assert.equal((await api.call('/api/admin?queue=suggestions', { token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4Iiwicm9sZSI6ImFkbWluIn0.forged' })).status, 401);
  assert.equal((await api.call('/api/admin', { method: 'POST', token: student.token, body: { queue: 'suggestions', id: 'x', decision: 'approve' } })).status, 403);
});

test('admin: queues, approve and reject, all logged', async () => {
  const { data: created } = await api.call('/api/submit', { method: 'POST', body: startup({ name: `Queue Test ${uid()}` }) });
  let result = await api.call('/api/admin?queue=suggestions', { token: admin.token });
  assert.equal(result.status, 200);
  assert.ok(result.data.rows.some(row => row.id === created.id));
  assert.ok(result.data.rows.every(row => !('submitted_by' in row)));
  result = await api.call('/api/admin', { method: 'POST', token: admin.token, body: { queue: 'suggestions', id: created.id, decision: 'approve', note: 'Added in data.js' } });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.row.status, 'approved');
  result = await api.call('/api/admin', { method: 'POST', token: admin.token, body: { queue: 'suggestions', id: created.id, decision: 'withdraw' } });
  assert.equal(result.status, 422);
  result = await api.call('/api/admin?queue=audit', { token: admin.token });
  assert.ok(result.data.rows.some(row => row.action === 'suggestions.approve' && row.target_id === created.id));
  result = await api.call('/api/admin?queue=counts', { token: admin.token });
  assert.equal(typeof result.data.counts.suggestions, 'number');
  assert.equal((await api.call('/api/admin?queue=subscribers', { token: admin.token })).status, 400);
});

/* ---------- /api/live ---------- */

test('live data reads only the public views, and is cacheable', async () => {
  const result = await api.call('/api/live');
  assert.equal(result.status, 200);
  assert.ok(Array.isArray(result.data.openings) && Array.isArray(result.data.outcomes) && Array.isArray(result.data.events));
  assert.match(result.headers.get('cache-control'), /s-maxage=300/);
  assert.ok(!JSON.stringify(result.data).includes('reporter_hash'));
});

/* ---------- /api/account ---------- */

test('account export holds only your own data', async () => {
  const me = await makeUser('export');
  await rest(me, 'tracker_items', { method: 'POST', body: { user_id: me.id, item_type: 'startup', item_id: 'octopath-ai', status: 'emailed', note: 'mine' } });
  await rest(other, 'tracker_items', { method: 'POST', body: { user_id: other.id, item_type: 'startup', item_id: 'helical', status: 'replied', note: 'not yours' } });
  const result = await api.call('/api/account', { token: me.token });
  assert.equal(result.status, 200);
  assert.equal(result.data.account.email, me.email);
  assert.deepEqual(result.data.tracker.map(row => row.item_id), ['octopath-ai']);
  assert.ok(!JSON.stringify(result.data).includes('not yours'));
  assert.match(result.headers.get('content-disposition'), /attachment/);
  assert.equal((await api.call('/api/account')).status, 401);
});

test('account deletion needs confirming, then removes everything', async () => {
  const me = await makeUser('delete');
  await rest(me, 'tracker_items', { method: 'POST', body: { user_id: me.id, item_type: 'startup', item_id: 'octopath-ai', status: 'emailed' } });
  await rest(me, 'student_prefs', { method: 'POST', body: { user_id: me.id, answers: { year: 'second' } } });
  let result = await api.call('/api/account', { method: 'DELETE', token: me.token, body: {} });
  assert.equal(result.status, 400);
  result = await api.call('/api/account', { method: 'DELETE', token: me.token, body: { confirm: 'delete my account' } });
  assert.equal(result.status, 200);
  for (const table of ['profiles', 'tracker_items', 'student_prefs']) {
    const column = table === 'profiles' ? 'id' : 'user_id';
    const left = await rest('service', `${table}?${column}=eq.${me.id}&select=*`);
    assert.equal(left.data.length, 0, table);
  }
  // The old session no longer works.
  assert.equal((await api.call('/api/account', { token: me.token })).status, 401);
});

/* ---------- /api/cron and /api/updates ---------- */

test('cron and updates need their secrets', async () => {
  assert.equal((await api.call('/api/cron')).status, 401);
  assert.equal((await api.call('/api/cron', { token: 'wrong' })).status, 401);
  assert.equal((await api.call('/api/cron', { token: student.token })).status, 401);
  const result = await api.call('/api/cron', { token: process.env.CRON_SECRET });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal((await api.call('/api/updates')).status, 401);
  assert.equal((await api.call('/api/updates', { token: process.env.CRON_SECRET })).status, 401);
  assert.equal((await api.call('/api/updates', { token: process.env.UPDATES_TOKEN })).status, 200);
});

test('with the backend not set up, functions say so and nothing breaks', async () => {
  const saved = process.env.SUPABASE_SECRET_KEY;
  delete process.env.SUPABASE_SECRET_KEY;
  try {
    const config = await api.call('/api/config');
    assert.deepEqual(config.data, { configured: false });
    const live = await api.call('/api/live');
    assert.equal(live.status, 503);
    assert.equal(live.data.code, 'not_configured');
    assert.equal((await api.call('/api/submit', { method: 'POST', body: startup() })).status, 503);
  } finally {
    process.env.SUPABASE_SECRET_KEY = saved;
  }
});
