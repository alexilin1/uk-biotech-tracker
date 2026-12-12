// /api/subscribe and the weekly digest against a local Supabase: double opt-in,
// scanner-safe links, no way to learn who is subscribed, one-click unsubscribe,
// malicious input and rate limits.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi, captcha, sentEmails } from './api-harness.mjs';
import { rest } from './helpers.mjs';

let api;
before(async () => {
  api = await startApi();
});
after(() => api.close());

const address = name => `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
const subscriber = async email => (await rest('service', `subscribers?email=eq.${encodeURIComponent(email)}`)).data[0];
const ip = () => `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const form = (fields, path = '/api/subscribe') => api.call(path, {
  method: 'POST', raw: new URLSearchParams(fields).toString(),
  headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': ip() },
});
const signUp = (email, extra = {}) => api.call('/api/subscribe', { method: 'POST', body: { email, captchaToken: captcha(), ...extra }, headers: { 'x-forwarded-for': ip() } });

async function confirmed(email) {
  assert.equal((await signUp(email)).status, 200);
  const row = await subscriber(email);
  assert.equal((await form({ action: 'confirm', token: row.confirm_token })).status, 303);
  return subscriber(email);
}

test('signing up stores an unconfirmed address and emails a confirmation link', async () => {
  const email = address('sub');
  const before = sentEmails.length;
  const { status, data } = await signUp(email);
  assert.equal(status, 200);
  assert.deepEqual(data, { ok: true });
  const row = await subscriber(email);
  assert.equal(row.confirmed, false);
  const sent = sentEmails.slice(before).find(mail => mail.to === email);
  assert.ok(sent, 'confirmation sent');
  assert.match(sent.text, new RegExp(`/api/subscribe\\?confirm=${row.confirm_token}`));
  assert.ok(sent.html.includes(row.confirm_token));
});

test('opening the link (as a mail scanner would) changes nothing; the button confirms', async () => {
  const email = address('scan');
  await signUp(email);
  const row = await subscriber(email);
  const page = await api.call(`/api/subscribe?confirm=${row.confirm_token}`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(page.data, /<form method="post"/);
  assert.equal((await subscriber(email)).confirmed, false);
  const done = await form({ action: 'confirm', token: row.confirm_token });
  assert.equal(done.status, 303);
  assert.match(done.headers.get('location'), /#\/new\?email=confirmed$/);
  assert.equal((await subscriber(email)).confirmed, true);
  // Used twice: says so, changes nothing.
  assert.match((await form({ action: 'confirm', token: row.confirm_token })).headers.get('location'), /email=invalid$/);
});

test('signing up again with a confirmed address answers the same and sends nothing', async () => {
  const email = address('again');
  await confirmed(email);
  const before = sentEmails.length;
  const { status, data } = await signUp(email);
  assert.equal(status, 200);
  assert.deepEqual(data, { ok: true });
  assert.equal(sentEmails.slice(before).filter(mail => mail.to === email).length, 0);
});

test('bad addresses, HTML, extra fields and bad captchas are refused', async () => {
  for (const email of ['not-an-email', '<script>alert(1)</script>@x.io', 'a@b', `${'a'.repeat(250)}@example.org`, 42]) {
    assert.equal((await signUp(email)).status, 422, String(email));
  }
  assert.equal((await signUp(address('extra'), { role: 'admin' })).status, 422);
  assert.equal((await api.call('/api/subscribe', { method: 'POST', body: [1, 2], headers: { 'x-forwarded-for': ip() } })).status, 400);
  assert.equal((await signUp(address('nocap'), { captchaToken: '' })).status, 400);
  const token = captcha();
  assert.equal((await signUp(address('once'), { captchaToken: token })).status, 200);
  assert.equal((await signUp(address('replay'), { captchaToken: token })).status, 400);
  assert.equal((await api.call('/api/subscribe', { method: 'POST', raw: 'email=x', headers: { 'content-type': 'text/plain', 'x-forwarded-for': ip() } })).status, 415);
});

test('bad tokens are refused and other sites cannot post', async () => {
  assert.equal((await api.call('/api/subscribe?confirm=../../etc')).status, 400);
  assert.equal((await form({ action: 'confirm', token: "x' or 1=1" })).status, 400);
  assert.equal((await form({ action: 'delete-everything', token: 'a'.repeat(48) })).status, 400);
  const foreign = await api.call('/api/subscribe', { method: 'POST', body: { email: address('csrf'), captchaToken: captcha() }, headers: { origin: 'https://evil.example', 'x-forwarded-for': ip() } });
  assert.equal(foreign.status, 403);
});

test('sign-ups are rate limited per IP', async () => {
  const from = { 'x-forwarded-for': ip().replace('10.9.', '10.250.') };
  const statuses = [];
  for (let i = 0; i < 6; i += 1) {
    statuses.push((await api.call('/api/subscribe', { method: 'POST', body: { email: address('rate'), captchaToken: captcha() }, headers: from })).status);
  }
  assert.deepEqual(statuses.slice(0, 5), [200, 200, 200, 200, 200]);
  assert.equal(statuses[5], 429);
});

test('unsubscribing: the page changes nothing, the button deletes the address', async () => {
  const email = address('unsub');
  const row = await confirmed(email);
  const page = await api.call(`/api/subscribe?unsubscribe=${row.unsubscribe_token}`);
  assert.equal(page.status, 200);
  assert.ok(await subscriber(email));
  const done = await form({ action: 'unsubscribe', token: row.unsubscribe_token });
  assert.match(done.headers.get('location'), /email=unsubscribed$/);
  assert.equal(await subscriber(email), undefined);
});

test('one-click unsubscribe (RFC 8058) works without a browser', async () => {
  const email = address('oneclick');
  const row = await confirmed(email);
  const done = await form({ 'List-Unsubscribe': 'One-Click' }, `/api/subscribe?unsubscribe=${row.unsubscribe_token}`);
  assert.equal(done.status, 200);
  assert.equal(await subscriber(email), undefined);
});

test('the Monday digest goes once to confirmed subscribers, with HTML, text and unsubscribe headers', async () => {
  const yes = address('digest');
  const row = await confirmed(yes);
  const pending = address('pending');
  await signUp(pending);
  const cron = today => api.call(`/api/cron?today=${today}`, { token: process.env.CRON_SECRET });

  const thursday = await cron('2026-12-17');
  assert.equal(thursday.data.results['weekly digest'], 'not a sending day');

  const before = sentEmails.length;
  const monday = await cron('2026-12-14');
  assert.equal(monday.status, 200);
  assert.match(monday.data.results['weekly digest'], /^sent \d+/);
  const mine = sentEmails.slice(before).filter(mail => mail.to === yes);
  assert.equal(mine.length, 1);
  assert.match(mine[0].subject, /week of 7 Dec 2026/);
  assert.ok(mine[0].html.includes('<ul') && mine[0].text.includes('http'));
  assert.equal(mine[0].headers['List-Unsubscribe'], `<${process.env.SITE_URL}/api/subscribe?unsubscribe=${row.unsubscribe_token}>`);
  assert.equal(mine[0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.equal(sentEmails.slice(before).filter(mail => mail.to === pending).length, 0, 'unconfirmed addresses get nothing');

  // Tuesday: already sent this week.
  const again = sentEmails.length;
  await cron('2026-12-15');
  assert.equal(sentEmails.slice(again).filter(mail => mail.to === yes).length, 0);
});
