// Founders: who is verified at once, the 6-month limit, and the +30 factor.

import test from 'node:test';
import assert from 'node:assert/strict';
import { claimDecision, latestValidUntil, FREE_EMAIL_DOMAINS } from '../../api/_lib/claims.js';
import { estimate, typicalRaisedByStage, isOpenToInterns, INTERN_MAX, CONFIRMED_OPEN_POINTS } from '../../model.js';
import { SORTS, QUICK_FILTERS } from '../../filters.js';
import { COMPANIES } from '../../data.js';

const company = { slug: 'example-bio', website: 'https://www.example.bio/about', websiteSource: 'https://news.example.org/x' };

test('claims: verified only for the confirmed website domain or a subdomain', () => {
  assert.equal(claimDecision('jo@example.bio', company).status, 'verified');
  assert.equal(claimDecision('jo@lab.example.bio', company).status, 'verified');
  for (const email of ['jo@notexample.bio', 'jo@example.bio.evil.com', 'jo@example.com', 'jo@gmail.com', '']) {
    const decision = claimDecision(email, company);
    assert.equal(decision.status, 'pending', email);
    assert.match(decision.note, /^Manual check needed/);
  }
  assert.ok(FREE_EMAIL_DOMAINS.has('outlook.com'));
});

test('claims: no auto-verify without a confirmed website, on shared domains, or a domain two companies use', () => {
  assert.equal(claimDecision('jo@example.bio', { ...company, websiteSource: '' }).status, 'pending');
  assert.equal(claimDecision('jo@ox.ac.uk', { ...company, website: 'https://www.ox.ac.uk/lab' }).status, 'pending');
  assert.equal(claimDecision('jo@x.github.io', { ...company, website: 'https://x.github.io' }).status, 'pending');
  assert.equal(claimDecision('jo@example.bio', company, [company, { slug: 'other', website: 'https://example.bio' }]).status, 'pending');
});

test('valid until: 6 months at most, end of month handled', () => {
  assert.equal(latestValidUntil(new Date('2026-12-12T10:00:00Z')), '2027-06-12');
  assert.equal(latestValidUntil(new Date('2026-08-31T10:00:00Z')), '2027-02-28');
});

test('model: +30 for a live "yes", capped; "no" and expired answers change nothing', () => {
  const typical = typicalRaisedByStage(COMPANIES);
  const today = '2026-12-12';
  for (const item of COMPANIES.slice(0, 40)) {
    const base = estimate(item, typical);
    const open = estimate(item, typical, { opening: { open: true, valid_until: '2027-03-01' }, today });
    assert.equal(open.internChance, Math.min(INTERN_MAX, Math.max(5, base.internTotal + CONFIRMED_OPEN_POINTS)));
    assert.ok(open.internFactors.some(factor => factor.key === 'open' && factor.points === 30));
    assert.equal(open.confirmedOpen, true);
    assert.equal(estimate(item, typical, { opening: { open: false, valid_until: '2027-03-01' }, today }).internChance, base.internChance);
    assert.equal(estimate(item, typical, { opening: { open: true, valid_until: '2026-12-11' }, today }).internChance, base.internChance);
  }
  assert.equal(isOpenToInterns(undefined), false);
});

test('filters: the quick filter and "open first" sort', () => {
  const rows = [
    { name: 'A', estimate: { internChance: 60, confirmedOpen: false } },
    { name: 'B', estimate: { internChance: 20, confirmedOpen: true } },
    { name: 'C', estimate: { internChance: 40, confirmedOpen: false } },
  ];
  assert.deepEqual([...rows].sort(SORTS.open).map(row => row.name), ['B', 'A', 'C']);
  assert.deepEqual(rows.filter(row => QUICK_FILTERS.open.test(row)).map(row => row.name), ['B']);
});
