// Events: "Suggest an event", the admin queue and the daily load of data/events.json.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startApi, captcha } from './api-harness.mjs';
import { makeUser, setRole, rest, uid } from './helpers.mjs';

let api;
let admin;
before(async () => {
  api = await startApi();
  admin = await makeUser('events-admin');
  await setRole(admin, 'admin');
});
after(() => api?.close());

const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const suggestion = (extra = {}) => ({ form: 'event', title: `Test networking evening ${uid()}`, organiser: 'Example Society', type: 'Networking', startDate: day(30), city: 'Leeds', online: false, sourceUrl: 'https://example.org/events/1', captchaToken: captcha(), ...extra });
const RESEARCHED = JSON.parse(readFileSync(new URL('../../data/events.json', import.meta.url), 'utf8')).events;

test('a suggested event waits for an admin and is not public until approved', async () => {
  const { status, data } = await api.call('/api/submit', { method: 'POST', body: suggestion() });
  assert.equal(status, 201, JSON.stringify(data));
  const { data: rows } = await rest('service', `events?id=eq.${data.id}&select=status,source,submitted_by`);
  assert.deepEqual(rows[0], { status: 'pending', source: 'submitted', submitted_by: null });
  const { data: publicRows } = await rest('anon', `public_events?id=eq.${data.id}`);
  assert.equal(publicRows.length, 0);

  let result = await api.call('/api/admin?queue=events', { token: admin.token });
  assert.ok(result.data.rows.some(row => row.id === data.id));
  assert.ok(result.data.rows.every(row => !('submitted_by' in row)), 'admins see the event, not who sent it');
  result = await api.call('/api/admin', { method: 'POST', token: admin.token, body: { queue: 'events', id: data.id, decision: 'approve' } });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  const live = await api.call('/api/live');
  assert.ok(live.data.events.some(event => event.id === data.id));
});

test('a signed-in suggester is recorded, so they can export or delete it', async () => {
  const user = await makeUser('events-student');
  const { data } = await api.call('/api/submit', { method: 'POST', token: user.token, body: suggestion() });
  const { data: rows } = await rest('service', `events?id=eq.${data.id}&select=submitted_by`);
  assert.equal(rows[0].submitted_by, user.id);
});

test('bad dates, types and links are refused; HTML is stripped', async () => {
  const fields = async extra => (await api.call('/api/submit', { method: 'POST', body: suggestion(extra) })).data.fields || {};
  assert.ok((await fields({ startDate: day(-2) })).startDate, 'past start');
  assert.ok((await fields({ startDate: day(500) })).startDate, 'too far ahead');
  assert.ok((await fields({ endDate: day(10) })).endDate, 'ends before it starts');
  assert.ok((await fields({ startDate: '2027-02-30' })).startDate, 'not a date');
  assert.ok((await fields({ type: 'Party' })).type);
  assert.ok((await fields({ sourceUrl: 'javascript:alert(1)' })).sourceUrl);
  assert.ok((await fields({ sourceUrl: 'http://127.0.0.1/admin' })).sourceUrl, 'local addresses are refused');
  let result = await api.call('/api/submit', { method: 'POST', body: suggestion({ registrationUrl: 'https://example.org' }) });
  assert.equal(result.data.fields?.registrationUrl, 'Unexpected field.', 'unknown fields are refused');
  assert.ok((await fields({ online: 'yes' })).online);
  result = await api.call('/api/submit', { method: 'POST', body: suggestion({ title: '<img src=x onerror=alert(1)>Careers <b>evening</b>', captchaToken: captcha() }) });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  const { data: rows } = await rest('service', `events?id=eq.${result.data.id}&select=title`);
  assert.doesNotMatch(rows[0].title, /[<>]/);
});

test('suggestions need a captcha', async () => {
  const result = await api.call('/api/submit', { method: 'POST', body: suggestion({ captchaToken: 'fail-1' }) });
  assert.equal(result.data.code, 'captcha_failed');
});

test('nobody can write events from the browser', async () => {
  const user = await makeUser('events-writer');
  const row = { id: `sneaky-${uid()}`, title: 'Sneaky', organiser: 'Me', type: 'Talk', start_date: day(5), source_url: 'https://example.org', source: 'research', status: 'published' };
  for (const as of ['anon', user]) {
    const result = await rest(as, 'events', { method: 'POST', body: row });
    assert.ok([401, 403].includes(result.status), `insert as ${as === 'anon' ? 'anon' : 'user'}: ${result.status}`);
  }
});

test('the daily job loads data/events.json, keeps rejections and unpublishes removed rows', async () => {
  const stray = `removed-event-${uid()}`;
  await rest('service', 'events', { method: 'POST', body: { id: stray, title: 'An event no longer in the file', organiser: 'Example', type: 'Talk', start_date: day(20), source_url: 'https://example.org/x', source: 'research', status: 'published' } });
  const rejectedId = RESEARCHED[0].id;
  await rest('service', `events?id=eq.${rejectedId}`, { method: 'DELETE' });
  await rest('service', 'events', { method: 'POST', body: { id: rejectedId, title: 'Cancelled', organiser: 'Example', type: 'Talk', start_date: day(20), source_url: 'https://example.org/x', source: 'research', status: 'rejected' } });

  const result = await api.call('/api/cron', { token: 'test-cron-secret-0123456789' });
  assert.equal(result.status, 200);
  assert.match(result.data.results['load researched events'], /^\d+ loaded, \d+ kept rejected, \d+ unpublished$/, result.data.results['load researched events']);

  const { data: published } = await rest('anon', `public_events?select=id&id=in.(${RESEARCHED.map(e => e.id).join(',')})`);
  assert.equal(published.length, RESEARCHED.length - 1);
  const { data: [kept] } = await rest('service', `events?id=eq.${rejectedId}&select=status`);
  assert.equal(kept.status, 'rejected', 'an admin rejection stands');
  const { data: [gone] } = await rest('service', `events?id=eq.${stray}&select=status`);
  assert.equal(gone.status, 'rejected');
  // Put the researched row back for other tests.
  await rest('service', `events?id=eq.${rejectedId}`, { method: 'DELETE' });
  await api.call('/api/cron', { token: 'test-cron-secret-0123456789' });
});
