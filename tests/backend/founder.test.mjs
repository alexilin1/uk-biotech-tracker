// /api/founder: claims (auto-verified only on a matching work-email domain),
// corrections through review, and "open to interns" (live at once, logged,
// withdrawable, never longer than 6 months).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startApi } from './api-harness.mjs';
import { makeUser, setRole, rest } from './helpers.mjs';
import { latestValidUntil } from '../../api/_lib/claims.js';

const COMPANY = 'octopath-ai'; // website https://octopath.ai/, confirmed
const NO_SITE = 'epilepsygtx'; // no confirmed website
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const tag = () => randomUUID().slice(0, 8);

let api;
let admin;
before(async () => {
  api = await startApi();
  admin = await makeUser('founder-admin');
  await setRole(admin, 'admin');
});
after(() => api?.close());

const founder = (domain = 'octopath.ai') => makeUser('x', { email: `founder-${tag()}@${domain}` });
const post = (user, body) => api.call('/api/founder', { method: 'POST', token: user.token, body });
const claim = (user, companySlug = COMPANY) => post(user, { action: 'claim', companySlug });
const opening = (extra = {}) => ({ action: 'opening', companySlug: COMPANY, open: true, roles: ['lab', 'data'], timing: 'Summer 2027, 8–10 weeks', paid: true, howToApply: 'Email careers@octopath.ai with a CV', validUntil: day(90), ...extra });

test('signed out: refused', async () => {
  assert.equal((await api.call('/api/founder')).status, 401);
  assert.equal((await api.call('/api/founder', { method: 'POST', body: { action: 'claim', companySlug: COMPANY } })).status, 401);
});

test('a work email on the company’s confirmed website domain is verified at once', async () => {
  const user = await founder();
  const result = await claim(user);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.status, 'verified');
  const { data: [profile] } = await rest('service', `profiles?id=eq.${user.id}&select=role`);
  assert.equal(profile.role, 'founder');
  const { data: audit } = await rest('service', `audit_log?actor=eq.${user.id}&select=action`);
  assert.ok(audit.some(row => row.action === 'claims.auto_verify'));
  const again = await claim(user);
  assert.equal(again.data.existing, true, 'claiming twice returns the first claim');
});

test('a subdomain of the website domain also matches; a look-alike does not', async () => {
  assert.equal((await claim(await founder('uk.octopath.ai'))).data.status, 'verified');
  for (const domain of ['notoctopath.ai', 'octopath.ai.evil.example', 'octopath.co']) {
    const result = await claim(await founder(domain));
    assert.equal(result.data.status, 'pending', domain);
    assert.match(result.data.note, /Manual check needed/);
  }
});

test('free email providers and companies without a confirmed website go to manual check', async () => {
  let result = await claim(await founder('gmail.com'));
  assert.equal(result.data.status, 'pending');
  assert.match(result.data.note, /personal email provider/);
  result = await claim(await founder('example.test'), NO_SITE);
  assert.equal(result.data.status, 'pending');
  assert.match(result.data.note, /haven’t confirmed this company’s website/);
  result = await claim(await founder(), 'no-such-company');
  assert.equal(result.status, 422);
});

test('the founder sees the status; the admin verifies a manual claim', async () => {
  const user = await founder('gmail.com');
  await claim(user);
  let mine = await api.call('/api/founder', { token: user.token });
  assert.equal(mine.data.claims[0].status, 'pending');
  assert.ok(!('id' in mine.data.claims[0]) && !('user_id' in mine.data.claims[0]));
  assert.equal((await post(user, opening())).status, 403, 'pending claims can’t set anything');
  const { data: queue } = await api.call('/api/admin?queue=claims', { token: admin.token });
  const row = queue.rows.find(item => item.work_email_domain === 'gmail.com' && item.company_slug === COMPANY && item.status === 'pending');
  assert.equal(row.website_domain, 'octopath.ai');
  const decided = await api.call('/api/admin', { method: 'POST', token: admin.token, body: { queue: 'claims', id: row.id, decision: 'approve', note: 'Checked on LinkedIn' } });
  assert.equal(decided.status, 200);
  mine = await api.call('/api/founder', { token: user.token });
  assert.ok(mine.data.claims.some(item => item.status === 'verified'));
});

test('open to interns: live at once, in /api/live, logged, replaced by a newer answer', async () => {
  const user = await founder();
  await claim(user);
  let result = await post(user, opening());
  assert.equal(result.status, 200, JSON.stringify(result.data));
  let live = await api.call('/api/live');
  const mineLive = live.data.openings.filter(item => item.company_slug === COMPANY);
  assert.equal(mineLive.length, 1);
  assert.deepEqual(mineLive[0].roles, ['lab', 'data']);
  assert.ok(!('claim_id' in mineLive[0]), 'the public view has no claim or user ids');
  result = await post(user, opening({ open: false, roles: [], validUntil: day(30) }));
  live = await api.call('/api/live');
  const now = live.data.openings.filter(item => item.company_slug === COMPANY);
  assert.equal(now.length, 1, 'one answer per company');
  assert.equal(now[0].open, false);
  assert.deepEqual(now[0].roles, []);
  const { data: audit } = await rest('service', `audit_log?actor=eq.${user.id}&action=eq.openings.set&select=details`);
  assert.equal(audit.length, 2);
});

test('open to interns: at most 6 months, at least one role, no unknown roles', async () => {
  const user = await founder();
  await claim(user);
  const field = async extra => (await post(user, opening(extra))).data.fields || {};
  assert.ok((await field({ validUntil: day(200) })).validUntil);
  assert.ok((await field({ validUntil: day(-1) })).validUntil);
  assert.equal((await post(user, opening({ validUntil: latestValidUntil() }))).status, 200, 'exactly 6 months is fine');
  assert.ok((await field({ roles: [] })).roles);
  assert.ok((await field({ roles: ['lab', 'admin'] })).roles);
  assert.ok((await field({ paid: 'yes' })).paid);
  assert.ok((await field({ timing: 'Apply at https://spam.example' })).timing, 'links only in how to apply');
  assert.ok((await field({ claimId: 'x' })).claimId, 'unknown fields are refused');
});

test('an admin can withdraw an opening; the founder can end their own', async () => {
  const user = await founder();
  await claim(user);
  const { data } = await post(user, opening());
  const result = await api.call('/api/admin', { method: 'POST', token: admin.token, body: { queue: 'openings', id: data.id, decision: 'withdraw', note: 'Not a real offer' } });
  assert.equal(result.status, 200);
  let live = await api.call('/api/live');
  assert.ok(!live.data.openings.some(item => item.id === data.id));
  await post(user, opening());
  const ended = await post(user, { action: 'end-opening', companySlug: COMPANY });
  assert.equal(ended.data.ended, 1);
  live = await api.call('/api/live');
  assert.ok(!live.data.openings.some(item => item.company_slug === COMPANY));
});

test('corrections need a verified claim and a source for every change; they go to review', async () => {
  const outsider = await founder('gmail.com');
  await claim(outsider);
  const change = { field: 'city', to: 'Cambridge', sourceUrl: 'https://octopath.ai/about' };
  assert.equal((await post(outsider, { action: 'correction', companySlug: COMPANY, changes: [change] })).status, 403);

  const user = await founder();
  await claim(user);
  let result = await post(user, { action: 'correction', companySlug: COMPANY, changes: [{ ...change, sourceUrl: '' }] });
  assert.equal(result.status, 422);
  assert.ok(result.data.fields['changes.0.sourceUrl']);
  result = await post(user, { action: 'correction', companySlug: COMPANY, changes: [{ field: 'name', to: 'Hacked', sourceUrl: change.sourceUrl }] });
  assert.ok(result.data.fields['changes.0.field'], 'only the founder fields can change');
  result = await post(user, { action: 'correction', companySlug: COMPANY, changes: [{ field: 'website', to: 'javascript:alert(1)', sourceUrl: change.sourceUrl }] });
  assert.ok(result.data.fields['changes.0.to']);
  result = await post(user, { action: 'correction', companySlug: COMPANY, changes: Array.from({ length: 9 }, () => change) });
  assert.equal(result.status, 422);
  result = await post(user, { action: 'correction', companySlug: COMPANY, changes: 'city=Cambridge' });
  assert.equal(result.status, 422);
  result = await post(user, { action: 'correction', companySlug: COMPANY, changes: [{ ...change, to: '<b>Cambridge</b>' }] });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  const { data: [row] } = await rest('service', `company_updates?id=eq.${result.data.id}&select=changes,status`);
  assert.equal(row.status, 'pending');
  assert.equal(row.changes[0].to, 'Cambridge');
  assert.equal(typeof row.changes[0].from, 'string', 'the current value is recorded for the reviewer');
  const updates = await api.call('/api/updates', { token: 'test-updates-token-0123456789' });
  assert.ok(!updates.data.updates.some(item => item.id === result.data.id), 'not in a pull request until approved');
  await api.call('/api/admin', { method: 'POST', token: admin.token, body: { queue: 'updates', id: result.data.id, decision: 'approve' } });
  const after = await api.call('/api/updates', { token: 'test-updates-token-0123456789' });
  assert.ok(after.data.updates.some(item => item.id === result.data.id), 'approved corrections are handed to the pull-request action');
});

test('a revoked claim loses its live opening', async () => {
  const user = await founder();
  await claim(user);
  await post(user, opening());
  const { data: [claimRow] } = await rest('service', `company_claims?user_id=eq.${user.id}&select=id`);
  await api.call('/api/admin', { method: 'POST', token: admin.token, body: { queue: 'claims', id: claimRow.id, decision: 'revoke', note: 'Left the company' } });
  const live = await api.call('/api/live');
  assert.ok(!live.data.openings.some(item => item.company_slug === COMPANY));
  assert.equal((await post(user, opening())).status, 403);
});

test('founders can’t write claims or openings from the browser', async () => {
  const user = await founder();
  await claim(user);
  const { data: [claimRow] } = await rest('service', `company_claims?user_id=eq.${user.id}&select=id`);
  const attempts = [
    ['company_claims', { company_slug: 'houdini-bio', user_id: user.id, work_email_domain: 'octopath.ai', status: 'verified' }],
    ['intern_openings', { company_slug: COMPANY, claim_id: claimRow.id, open: true, valid_until: day(30), status: 'live' }],
    ['company_updates', { company_slug: COMPANY, claim_id: claimRow.id, changes: [] }],
  ];
  for (const [table, row] of attempts) {
    const result = await rest(user, table, { method: 'POST', body: row });
    assert.ok([401, 403].includes(result.status), `${table}: ${result.status}`);
  }
  const patch = await rest(user, `company_claims?id=eq.${claimRow.id}`, { method: 'PATCH', body: { status: 'verified', company_slug: 'houdini-bio' } });
  assert.ok([401, 403].includes(patch.status) || (Array.isArray(patch.data) && patch.data.length === 0));
});

test('account export includes claims, corrections and openings; deletion removes them', async () => {
  const user = await founder();
  await claim(user);
  await post(user, opening());
  const exported = await api.call('/api/account', { token: user.token });
  assert.equal(exported.data.companyClaims.length, 1);
  assert.equal(exported.data.internOpenings.length, 1);
  const deleted = await api.call('/api/account', { method: 'DELETE', token: user.token, body: { confirm: 'delete my account' } });
  assert.equal(deleted.status, 200);
  const { data: left } = await rest('service', `company_claims?work_email_domain=eq.octopath.ai&user_id=eq.${user.id}`);
  assert.equal(left.length, 0);
});
