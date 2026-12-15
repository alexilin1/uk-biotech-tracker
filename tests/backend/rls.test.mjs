// Row level security proof: what anonymous visitors, a student, another
// student, a founder and an admin can and can't do straight from the browser
// (with the publishable key and their own session), against a local Supabase.

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { rest, makeUser, setRole, ALL_TABLES, PUBLIC_VIEWS, reporterHash, uid } from './helpers.mjs';

let alice, bob, founder, admin;
let aliceClaim, founderClaim, otherClaim, founderOpening;

const denied = result => result.status === 401 || result.status === 403 || (result.status === 200 && Array.isArray(result.data) && result.data.length === 0);
const refused = result => result.status >= 400;

before(async () => {
  [alice, bob, founder, admin] = await Promise.all([makeUser('alice'), makeUser('bob'), makeUser('founder'), makeUser('admin')]);
  await setRole(founder, 'founder');
  await setRole(admin, 'admin');
  // Rows only the server can create, made here with the secret key.
  const claims = await rest('service', 'company_claims', {
    method: 'POST', prefer: 'return=representation',
    body: [
      { company_slug: 'octopath-ai', user_id: founder.id, work_email_domain: 'octopath.ai', status: 'verified', verified_at: new Date().toISOString() },
      { company_slug: 'helical', user_id: alice.id, work_email_domain: 'gmail.com', status: 'pending', verified_at: null },
      { company_slug: 'tagomics', user_id: bob.id, work_email_domain: 'tagomics.com', status: 'verified', verified_at: new Date().toISOString() },
    ],
  });
  [founderClaim, aliceClaim, otherClaim] = claims.data;
  const validUntil = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const openings = await rest('service', 'intern_openings', {
    method: 'POST', prefer: 'return=representation',
    body: [
      { company_slug: 'octopath-ai', claim_id: founderClaim.id, open: true, roles: ['data'], timing: 'Summer 2027', paid: true, how_to_apply: 'Email via the careers page', valid_until: validUntil },
      { company_slug: 'tagomics', claim_id: otherClaim.id, open: true, roles: ['lab'], timing: 'Any time', paid: true, how_to_apply: 'Careers page', valid_until: validUntil },
    ],
  });
  founderOpening = openings.data[0];
  await rest('service', 'company_updates', {
    method: 'POST',
    body: [{ company_slug: 'tagomics', claim_id: otherClaim.id, changes: [{ field: 'teamSize', to: '12', sourceUrl: 'https://example.org/a' }] }],
  });
  await rest('service', 'subscribers', { method: 'POST', body: { email: `someone-${uid()}@example.test`, confirmed: true } });
  await rest('service', 'audit_log', { method: 'POST', body: { action: 'test.seed' } });
  await rest('service', 'suggestions', { method: 'POST', body: { type: 'startup', payload: { name: 'X' } } });
});

test('anonymous visitors can read no table at all', async () => {
  for (const table of ALL_TABLES) {
    const result = await rest('anon', `${table}?select=*`);
    assert.ok(denied(result), `${table}: ${result.status} ${JSON.stringify(result.data).slice(0, 120)}`);
  }
});

test('anonymous visitors can write to no table', async () => {
  for (const table of ALL_TABLES) {
    const result = await rest('anon', table, { method: 'POST', body: {} });
    assert.ok(refused(result), `${table}: ${result.status}`);
  }
});

test('anonymous visitors can read the public views', async () => {
  for (const view of PUBLIC_VIEWS) {
    const result = await rest('anon', `${view}?select=*`);
    assert.equal(result.status, 200, view);
  }
});

test('the public views carry no user ids, claim ids, hashes or emails', async () => {
  const forbidden = ['user_id', 'claim_id', 'reporter_hash', 'email', 'submitted_by', 'reviewed_by', 'work_email_domain'];
  for (const view of PUBLIC_VIEWS) {
    const { data } = await rest('anon', `${view}?select=*&limit=1`);
    for (const row of data) for (const column of forbidden) assert.ok(!(column in row), `${view} exposes ${column}`);
  }
  // Selecting a hidden column by name fails too.
  const result = await rest('anon', 'public_intern_openings?select=claim_id');
  assert.ok(refused(result));
});

test('the rate limit function is server-only', async () => {
  for (const who of ['anon', alice]) {
    const result = await rest(who, 'rpc/hit_rate_limit', { method: 'POST', body: { p_key: 'x', p_max: 1, p_window_seconds: 60 } });
    assert.ok(refused(result));
  }
});

test('a student reads and writes only their own quiz answers', async () => {
  let result = await rest(alice, 'student_prefs', { method: 'POST', body: { user_id: alice.id, answers: { skills: ['wet-lab'] } } });
  assert.equal(result.status, 201);
  result = await rest(alice, 'student_prefs?select=*');
  assert.equal(result.data.length, 1);
  // Bob can't see Alice's answers, write them, or write some for Alice.
  result = await rest(bob, `student_prefs?select=*&user_id=eq.${alice.id}`);
  assert.equal(result.data.length, 0);
  result = await rest(bob, `student_prefs?user_id=eq.${alice.id}`, { method: 'PATCH', body: { answers: {} }, prefer: 'return=representation' });
  assert.ok(denied(result));
  result = await rest(bob, 'student_prefs', { method: 'POST', body: { user_id: alice.id, answers: {} } });
  assert.ok(refused(result));
  result = await rest(bob, `student_prefs?user_id=eq.${alice.id}`, { method: 'DELETE', prefer: 'return=representation' });
  assert.ok(denied(result));
  result = await rest(alice, 'student_prefs?select=answers');
  assert.deepEqual(result.data[0].answers, { skills: ['wet-lab'] });
});

test('a student reads and writes only their own tracker', async () => {
  let result = await rest(alice, 'tracker_items', { method: 'POST', body: { user_id: alice.id, item_type: 'startup', item_id: 'octopath-ai', status: 'emailed', note: 'Wrote to the CEO' } });
  assert.equal(result.status, 201);
  result = await rest(bob, 'tracker_items?select=*');
  assert.equal(result.data.length, 0);
  result = await rest(bob, 'tracker_items', { method: 'POST', body: { user_id: alice.id, item_type: 'startup', item_id: 'helical', status: 'none' } });
  assert.ok(refused(result));
  result = await rest(bob, `tracker_items?user_id=eq.${alice.id}`, { method: 'PATCH', body: { note: 'hacked' }, prefer: 'return=representation' });
  assert.ok(denied(result));
  result = await rest(bob, `tracker_items?user_id=eq.${alice.id}`, { method: 'DELETE', prefer: 'return=representation' });
  assert.ok(denied(result));
  result = await rest(alice, 'tracker_items?select=note');
  assert.equal(result.data[0].note, 'Wrote to the CEO');
});

test('tracker rows are checked: bad ids, statuses and huge notes are refused', async () => {
  const bad = [
    { item_type: 'startup', item_id: '<script>', status: 'none' },
    { item_type: 'startup', item_id: 'ok-slug', status: 'interview' },
    { item_type: 'thing', item_id: 'ok-slug', status: 'none' },
    { item_type: 'startup', item_id: 'ok-slug', status: 'none', note: 'x'.repeat(2001) },
  ];
  for (const row of bad) {
    const result = await rest(alice, 'tracker_items', { method: 'POST', body: { user_id: alice.id, ...row } });
    assert.ok(refused(result), JSON.stringify(row).slice(0, 80));
  }
});

test('the Outreach coach record: own row only, an object with a send date, and small', async () => {
  const outreach = { sentOn: '2026-12-13', role: 'CEO', name: 'Dr Example', variant: 'founder', subject: 'Octopath + a student', subjectStyle: 'intro', words: 98, tone: 'warm', followUps: ['2026-12-20'], repliedOn: '', outcome: '', closedOn: '' };
  let result = await rest(alice, 'tracker_items', { method: 'POST', body: { user_id: alice.id, item_type: 'startup', item_id: 'kiin-bio', status: 'emailed', outreach } });
  assert.equal(result.status, 201);
  result = await rest(alice, 'tracker_items?select=outreach&item_id=eq.kiin-bio');
  assert.deepEqual(result.data[0].outreach, outreach);
  result = await rest(bob, 'tracker_items?select=outreach&item_id=eq.kiin-bio');
  assert.equal(result.data.length, 0);
  result = await rest(bob, `tracker_items?user_id=eq.${alice.id}&item_id=eq.kiin-bio`, { method: 'PATCH', body: { outreach: { sentOn: '2020-01-01' } }, prefer: 'return=representation' });
  assert.ok(denied(result));
  const bad = [['a list'], 'text', { variant: 'founder' }, { sentOn: 'soon' }, { sentOn: '2026-12-13', subject: 'x'.repeat(3000) }];
  for (const value of bad) {
    result = await rest(alice, 'tracker_items', { method: 'POST', body: { user_id: alice.id, item_type: 'startup', item_id: 'sable-bio', status: 'emailed', outreach: value } });
    assert.ok(refused(result), JSON.stringify(value).slice(0, 60));
  }
});

test('nobody can make themselves an admin or a founder', async () => {
  let result = await rest(alice, `profiles?id=eq.${alice.id}`, { method: 'PATCH', body: { role: 'admin' } });
  assert.ok(refused(result));
  result = await rest(alice, `profiles?id=eq.${alice.id}`, { method: 'PATCH', body: { display_name: 'Alice' }, prefer: 'return=representation' });
  assert.equal(result.status, 200);
  result = await rest(alice, 'profiles?select=role');
  assert.deepEqual(result.data, [{ role: 'student' }]);
  result = await rest(bob, `profiles?select=*&id=eq.${alice.id}`);
  assert.equal(result.data.length, 0);
});

test('a student sees only their own claim, and can create none', async () => {
  let result = await rest(alice, 'company_claims?select=id,status');
  assert.deepEqual(result.data.map(row => row.id), [aliceClaim.id]);
  result = await rest(alice, 'company_claims', { method: 'POST', body: { company_slug: 'kiin-bio', user_id: alice.id, work_email_domain: 'kiin.bio', status: 'verified' } });
  assert.ok(refused(result));
  result = await rest(alice, `company_claims?id=eq.${aliceClaim.id}`, { method: 'PATCH', body: { status: 'verified' } });
  assert.ok(refused(result));
});

test('a founder sees their own claim and openings, not another founder\'s', async () => {
  let result = await rest(founder, 'company_claims?select=company_slug');
  assert.deepEqual(result.data, [{ company_slug: 'octopath-ai' }]);
  result = await rest(founder, 'intern_openings?select=company_slug');
  assert.deepEqual(result.data, [{ company_slug: 'octopath-ai' }]);
  result = await rest(founder, 'company_updates?select=*');
  assert.equal(result.data.length, 0);
  // Openings and corrections go through /api/founder, never straight in.
  result = await rest(founder, 'intern_openings', { method: 'POST', body: { company_slug: 'octopath-ai', claim_id: founderClaim.id, open: true, valid_until: '2027-02-01' } });
  assert.ok(refused(result));
  result = await rest(founder, 'company_updates', { method: 'POST', body: { company_slug: 'octopath-ai', claim_id: founderClaim.id, changes: [] } });
  assert.ok(refused(result));
});

test('signed-in people (even admins) can\'t read emails, reports, suggestions, events or the audit log from the browser', async () => {
  for (const who of [alice, founder, admin]) {
    for (const table of ['subscribers', 'outcome_reports', 'suggestions', 'events', 'audit_log', 'rate_limits']) {
      const result = await rest(who, `${table}?select=*`);
      assert.ok(denied(result), `${table}: ${result.status}`);
    }
  }
});

test('an admin has no extra rights from the browser: other people\'s rows stay hidden', async () => {
  let result = await rest(admin, 'tracker_items?select=*');
  assert.equal(result.data.length, 0);
  result = await rest(admin, 'student_prefs?select=*');
  assert.equal(result.data.length, 0);
  result = await rest(admin, 'company_claims?select=*');
  assert.equal(result.data.length, 0);
  result = await rest(admin, `intern_openings?id=eq.${founderClaim.id}`, { method: 'PATCH', body: { status: 'withdrawn' } });
  assert.ok(refused(result));
});

test('outcome summaries appear only from 3 approved reports', async () => {
  const slug = `threshold-${uid()}`;
  const report = status => ({ company_slug: slug, outcome: 'call', month: '2027-01', contact_method: 'email', year_bucket: 'second', status, reporter_hash: reporterHash() });
  await rest('service', 'outcome_reports', { method: 'POST', body: [report('approved'), report('approved'), report('pending'), report('rejected')] });
  let result = await rest('anon', `public_outcome_summary?company_slug=eq.${slug}`);
  assert.equal(result.data.length, 0, '2 approved: hidden');
  await rest('service', 'outcome_reports', { method: 'POST', body: report('approved') });
  result = await rest('anon', `public_outcome_summary?company_slug=eq.${slug}`);
  assert.equal(result.data.length, 1, '3 approved: shown');
  assert.equal(result.data[0].reports, 3);
});

test('openings show publicly only while live, verified and in date', async () => {
  const before = await rest('anon', `public_intern_openings?select=company_slug&id=eq.${founderOpening.id}`);
  assert.equal(before.data.length, 1);
  await rest('service', `company_claims?id=eq.${founderClaim.id}`, { method: 'PATCH', body: { status: 'revoked' } });
  const revoked = await rest('anon', `public_intern_openings?select=company_slug&id=eq.${founderOpening.id}`);
  assert.equal(revoked.data.length, 0);
  await rest('service', `company_claims?id=eq.${founderClaim.id}`, { method: 'PATCH', body: { status: 'verified' } });
  // More than 6 months ahead is refused by the table itself.
  const far = new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10);
  const result = await rest('service', 'intern_openings', { method: 'POST', body: { company_slug: 'octopath-ai', claim_id: founderClaim.id, open: true, valid_until: far } });
  assert.ok(refused(result));
});

test('found postings show publicly only once published and in date, without review fields', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const past = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
  const id = uid();
  const rows = [
    { source: 'greenhouse', source_job_id: `live-${id}`, employer: 'Example Bio', title: 'Summer Intern', status: 'auto_published', employer_confirmed: true, confidence: 90, closes_date: today, apply_url: 'https://example.org/1', published_at: new Date().toISOString() },
    { source: 'greenhouse', source_job_id: `queued-${id}`, employer: 'Example Bio', title: 'Summer Intern 2', status: 'queued', confidence: 60 },
    { source: 'greenhouse', source_job_id: `past-${id}`, employer: 'Example Bio', title: 'Summer Intern 3', status: 'approved', closes_date: past, published_at: new Date().toISOString() },
    { source: 'submission', source_job_id: `sub-${id}`, employer: 'Example Bio', title: 'Summer Intern 4', status: 'approved', submitted_url: 'https://www.linkedin.com/jobs/view/1', apply_url: 'https://example.org/4', published_at: new Date().toISOString() },
  ];
  const created = await rest('service', 'discovered_postings', { method: 'POST', prefer: 'return=representation', body: rows });
  assert.equal(created.status, 201, JSON.stringify(created.data).slice(0, 200));
  const shown = await rest('anon', 'public_live_postings?select=title');
  const titles = shown.data.map(row => row.title);
  assert.ok(titles.includes('Summer Intern'));
  assert.ok(!titles.includes('Summer Intern 2'), 'queued stays hidden');
  assert.ok(!titles.includes('Summer Intern 3'), 'closing date passed');
  for (const column of ['source_job_id', 'submitted_url', 'review_note', 'confidence_reasons', 'content_hash']) {
    assert.ok(refused(await rest('anon', `public_live_postings?select=${column}`)), `${column} must not be public`);
  }
  // Nobody signed in can change them from the browser either.
  for (const who of [alice, admin]) {
    assert.ok(denied(await rest(who, 'discovered_postings?select=*')));
    assert.ok(refused(await rest(who, 'agent_flags', { method: 'POST', body: { key: 'publishing_enabled', value: false } })));
  }
});
