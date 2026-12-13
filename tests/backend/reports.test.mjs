// /api/reports: outcome reports. Login required, stored without the user id,
// moderated, deletable by their author, public only as counts from 3 approved
// reports, and predicted-vs-reported only from 30.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './api-harness.mjs';
import { makeUser, setRole, rest } from './helpers.mjs';
import { reportMonths } from '../../outcomes-model.js';

const COMPANY = 'cambiotics';
const MONTH = reportMonths()[1];
let api;
let admin;
before(async () => {
  api = await startApi();
  admin = await makeUser('reports-admin');
  await setRole(admin, 'admin');
  await rest('service', `outcome_reports?company_slug=eq.${COMPANY}`, { method: 'DELETE' });
});
after(() => api?.close());

const report = (extra = {}) => ({ companySlug: COMPANY, outcome: 'call', month: MONTH, contactMethod: 'email', yearBucket: 'second', ...extra });
const send = (user, body, method = 'POST') => api.call('/api/reports', { method, token: user?.token, body });
const approve = (id, tipDecision) => api.call('/api/admin', { method: 'POST', token: admin.token, body: { queue: 'outcomes', id, decision: 'approve', ...(tipDecision ? { tipDecision } : {}) } });

test('signed out: refused', async () => {
  assert.equal((await send(null, report())).status, 401);
  assert.equal((await api.call('/api/reports')).status, 401);
});

test('a report is stored without the user id, waits for review, and is listed for its author only', async () => {
  const user = await makeUser('reporter');
  const result = await send(user, report({ tip: 'Mention their enzyme paper' }));
  assert.equal(result.status, 201, JSON.stringify(result.data));
  const { data: [row] } = await rest('service', `outcome_reports?id=eq.${result.data.id}`);
  assert.equal(row.status, 'pending');
  assert.equal(row.tip_status, 'pending');
  assert.match(row.reporter_hash, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(row).includes(user.id), 'no user id anywhere in the row');
  const { data: audit } = await rest('service', `audit_log?target_id=eq.${result.data.id}`);
  assert.equal(audit[0].actor, null, 'the audit log doesn’t name the reporter either');
  const mine = await api.call(`/api/reports?company=${COMPANY}`, { token: user.token });
  assert.equal(mine.data.reports.length, 1);
  const other = await makeUser('reporter-other');
  assert.equal((await api.call('/api/reports', { token: other.token })).data.reports.length, 0);
});

test('bad input is refused; one report per company and month', async () => {
  const user = await makeUser('reporter');
  const fields = async extra => (await send(user, report(extra))).data.fields || {};
  assert.ok((await fields({ outcome: 'offer' })).outcome);
  assert.ok((await fields({ month: '2019-01' })).month, 'older than two years');
  assert.ok((await fields({ month: '2099-01' })).month, 'in the future');
  assert.ok((await fields({ contactMethod: 'phone' })).contactMethod);
  assert.ok((await fields({ yearBucket: 'fourth' })).yearBucket);
  assert.ok((await fields({ companySlug: 'no-such-company' })).companySlug);
  assert.ok((await fields({ tip: 'x'.repeat(141) })).tip);
  assert.ok((await fields({ tip: 'See https://spam.example' })).tip, 'no links in tips');
  assert.ok((await fields({ reporterHash: 'f'.repeat(64) })).reporterHash, 'unknown fields are refused');
  // Each try counts towards the hourly limit (10): a fresh student for the rest.
  assert.equal((await send(user, report())).status, 201, 'the 10th send this hour is fine');
  assert.equal((await send(user, report({ month: reportMonths()[3] }))).status, 429, 'the 11th is rate limited');
  const fresh = await makeUser('reporter');
  assert.equal((await send(fresh, report())).status, 201);
  const again = await send(fresh, report({ outcome: 'internship' }));
  assert.equal(again.status, 409);
});

test('the author can delete their report; nobody else can', async () => {
  const user = await makeUser('reporter');
  const { data } = await send(user, report({ month: reportMonths()[2] }));
  const other = await makeUser('reporter-other');
  assert.equal((await send(other, { id: data.id }, 'DELETE')).status, 404);
  assert.equal((await send(user, { id: data.id }, 'DELETE')).status, 200);
  const { data: rows } = await rest('service', `outcome_reports?id=eq.${data.id}`);
  assert.equal(rows.length, 0);
});

test('nobody can read or write reports from the browser', async () => {
  const user = await makeUser('reporter');
  const read = await rest(user, 'outcome_reports?select=*');
  assert.ok([401, 403].includes(read.status) || read.data.length === 0);
  const write = await rest(user, 'outcome_reports', { method: 'POST', body: { company_slug: COMPANY, outcome: 'internship', month: MONTH, contact_method: 'email', year_bucket: 'first', status: 'approved', reporter_hash: 'a'.repeat(64) } });
  assert.ok([401, 403].includes(write.status));
});

test('the summary appears only with 3 approved reports, tips only once approved', async () => {
  await rest('service', `outcome_reports?company_slug=eq.${COMPANY}`, { method: 'DELETE' });
  const ids = [];
  for (const [outcome, tip] of [['no_reply'], ['call', 'Be specific about the lab skills you have'], ['internship', 'A secret tip that gets rejected']]) {
    const user = await makeUser('reporter');
    ids.push((await send(user, report({ outcome, tip }))).data.id);
  }
  await approve(ids[0]);
  await approve(ids[1], 'approve');
  let live = await api.call('/api/live');
  assert.ok(!live.data.outcomes.some(row => row.company_slug === COMPANY), 'hidden with 2 approved');
  await approve(ids[2], 'reject');
  live = await api.call('/api/live');
  const summary = live.data.outcomes.find(row => row.company_slug === COMPANY);
  assert.equal(summary.reports, 3);
  assert.equal(summary.call, 1);
  assert.deepEqual(summary.tips, ['Be specific about the lab skills you have']);
  assert.ok(!JSON.stringify(live.data).includes('reporter_hash'));
});

test('predicted vs reported appears only from 30 approved reports, by band', async () => {
  const { data: [stats] } = await rest('service', 'public_stats');
  let live = await api.call('/api/live');
  if (stats.approved_reports < 30) assert.equal(live.data.calibration, null);
  // Top up with approved reports straight into the database (spread over companies).
  const { COMPANIES } = await import('../../data.js');
  const rows = COMPANIES.slice(0, 40).map((company, i) => ({ company_slug: company.slug, outcome: ['no_reply', 'not_now', 'call', 'internship'][i % 4], month: MONTH, contact_method: 'email', year_bucket: 'final', status: 'approved', reporter_hash: `${String(i).padStart(4, '0')}${'c'.repeat(60)}` }));
  await rest('service', 'outcome_reports', { method: 'POST', body: rows });
  live = await api.call('/api/live');
  assert.ok(live.data.calibration.total >= 30);
  assert.equal(live.data.calibration.bands.length, 4);
  for (const band of live.data.calibration.bands) {
    if (typeof band.reports === 'number' && band.reports >= 3) assert.equal(typeof band.reported, 'number');
    else assert.equal(band.reported, null, 'small bands show no figures');
  }
  await rest('service', `outcome_reports?reporter_hash=like.*cccccccccc`, { method: 'DELETE' });
});

test('opt-in email details: checked, stored, and never required', async () => {
  const user = await makeUser('reporter');
  const fields = async extra => (await send(user, report({ month: reportMonths()[3], ...extra }))).data.fields || {};
  assert.ok((await fields({ variant: 'mass-mail' })).variant);
  assert.ok((await fields({ variant: 'founder', wordCount: '104' })).wordCount, 'a number, not text');
  assert.ok((await fields({ variant: 'founder', wordCount: 0 })).wordCount);
  assert.ok((await fields({ variant: 'founder', wordCount: 2.5 })).wordCount);
  assert.ok((await fields({ variant: 'founder', followUp: 3 })).followUp, 'never more than 2 follow-ups');
  const result = await send(user, report({ month: reportMonths()[4], variant: 'spinout', wordCount: 98, followUp: 1 }));
  assert.equal(result.status, 201, JSON.stringify(result.data));
  const { data: [row] } = await rest('service', `outcome_reports?id=eq.${result.data.id}`);
  assert.deepEqual([row.variant, row.word_count, row.follow_up], ['spinout', 98, 1]);
  const plain = await send(user, report({ month: reportMonths()[5] }));
  const { data: [none] } = await rest('service', `outcome_reports?id=eq.${plain.data.id}`);
  assert.deepEqual([none.variant, none.word_count, none.follow_up], [null, null, null]);
  const mine = await api.call(`/api/reports?company=${COMPANY}`, { token: user.token });
  assert.ok(mine.data.reports.some(item => item.variant === 'spinout'));
});

test('outreach totals: nothing under 30 shared reports, then only groups of 5+', async () => {
  const hash = i => `${String(i).padStart(4, '0')}${'d'.repeat(60)}`;
  const { COMPANIES } = await import('../../data.js');
  const row = (i, extra) => ({ company_slug: COMPANIES[i % 40].slug, outcome: ['no_reply', 'not_now', 'call', 'internship'][i % 4], month: MONTH, contact_method: 'email', year_bucket: 'final', status: 'approved', reporter_hash: hash(i), ...extra });
  await rest('service', 'outcome_reports?variant=not.is.null', { method: 'DELETE' });
  // 29 shared reports: nothing at all.
  await rest('service', 'outcome_reports', { method: 'POST', body: Array.from({ length: 29 }, (_, i) => row(i, { variant: 'founder', word_count: 90 + i, follow_up: i % 3 })) });
  let live = await api.call('/api/live');
  assert.deepEqual(live.data.outreach, []);
  // Pending reports don't count; the 30th approved one does.
  await rest('service', 'outcome_reports', { method: 'POST', body: [row(100, { variant: 'advice', word_count: 80, follow_up: 0, status: 'pending' })] });
  assert.deepEqual((await api.call('/api/live')).data.outreach, []);
  await rest('service', 'outcome_reports', { method: 'POST', body: [row(101, { variant: 'spinout', word_count: 200, follow_up: 0 })] });
  live = await api.call('/api/live');
  const get = (dimension, value) => live.data.outreach.find(item => item.dimension === dimension && item.value === value);
  assert.equal(get('variant', 'founder').reports, 29);
  assert.equal(get('variant', 'spinout'), undefined, 'a group of 1 is hidden');
  assert.equal(get('length', 'over_150'), undefined);
  assert.equal(get('follow_up', '0').reports, 11);
  assert.ok(get('variant', 'founder').replies <= 29 && get('variant', 'founder').calls <= get('variant', 'founder').replies);
  assert.ok(!JSON.stringify(live.data.outreach).match(/company|reporter|month/), 'totals only');
  await rest('service', 'outcome_reports?reporter_hash=like.*dddddddddd', { method: 'DELETE' });
});
