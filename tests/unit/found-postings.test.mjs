// Found placements on the site: layering the agents' postings into the
// programmes list, and their What's new items.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fromApi, isLive, isNewPosting, toProgramme, layerFoundPostings } from '../../found-postings.js';
import { foundItems } from '../../scripts/build-changes.mjs';

const TODAY = '2026-12-15';
const posting = (overrides = {}) => ({ id: 'p1', source: 'greenhouse', employer: 'Example Bio Ltd', companySlug: 'example-bio', title: 'Summer Intern - Assay Development', type: 'Summer internship', function: 'R&D lab', locations: ['Cambridge'], closesDate: '2027-01-20', applyUrl: 'https://example.org/jobs/1', sourceUrl: 'https://example.org/jobs/1', programmeId: '', publishedAt: '2026-12-10', lastChecked: '2026-12-15', status: 'live', ...overrides });
const programme = (overrides = {}) => ({ id: 'example-summer-2027', company: 'Example Bio Ltd', companySlug: 'example-bio', programmeName: 'Summer internship', type: 'Summer internship', cycle: '2027', dateStatus: 'expected', opensDate: '', closesDate: '', applyUrl: 'https://example.org/careers', companySector: 'Biotech', ...overrides });

test('fromApi: snake_case rows become the snapshot shape, with attribution for Reed and Adzuna', () => {
  const row = fromApi({ id: 'a', source: 'adzuna', employer: 'X', title: 'Intern', closes_date: '2027-01-01', apply_url: 'https://x.example/1', published_at: '2026-12-14T10:00:00Z', employer_confirmed: true });
  assert.equal(row.closesDate, '2027-01-01');
  assert.equal(row.publishedAt, '2026-12-14');
  assert.equal(row.attribution.text, 'Jobs by Adzuna');
  assert.equal(row.pay, '', 'nothing invented');
  assert.equal(fromApi({ id: 'b', source: 'lever', title: 'x' }).attribution, undefined);
});

test('isLive and isNewPosting', () => {
  assert.ok(isLive(posting(), TODAY));
  assert.ok(!isLive(posting({ closesDate: '2026-12-14' }), TODAY), 'closing date passed');
  assert.ok(!isLive(posting({ status: 'expired' }), TODAY));
  assert.ok(isLive(posting({ closesDate: '' }), TODAY), 'no closing date stays live');
  assert.ok(isNewPosting(posting(), TODAY));
  assert.ok(!isNewPosting(posting({ publishedAt: '2026-11-01' }), TODAY));
});

test('toProgramme: only stated facts, empty otherwise; dates unknown without any', () => {
  const p = toProgramme(posting({ closesDate: '', opensDate: '' }), [programme()], TODAY);
  assert.equal(p.id, 'found-p1');
  assert.equal(p.dateStatus, 'unknown');
  assert.equal(p.cycle, '');
  assert.equal(p.pay, '');
  assert.equal(p.companySector, 'Biotech', 'sector from the employer’s listed programme');
  assert.equal(p.found.checked, '2026-12-15');
  assert.equal(toProgramme(posting(), [], TODAY).dateStatus, 'confirmed');
});

test('layerFoundPostings: adds new ones, overlays listed programmes, and undoes itself', () => {
  const listed = programme();
  const list = [listed];
  const result = layerFoundPostings(list, [posting(), posting({ id: 'p2', programmeId: 'example-summer-2027', closesDate: '2027-02-01', applyUrl: 'https://example.org/jobs/2' }), posting({ id: 'gone', closesDate: '2026-12-01' })], TODAY);
  assert.deepEqual(result.added, ['found-p1']);
  assert.deepEqual(result.updated, ['example-summer-2027']);
  assert.equal(list.length, 2, 'expired one left out');
  assert.equal(listed.closesDate, '2027-02-01');
  assert.equal(listed.dateStatus, 'confirmed');
  assert.equal(listed.applyUrl, 'https://example.org/jobs/2');
  // Again with nothing: back to how it was.
  layerFoundPostings(list, [], TODAY);
  assert.equal(list.length, 1);
  assert.equal(listed.dateStatus, 'expected');
  assert.equal(listed.closesDate, '');
  assert.equal(listed.applyUrl, 'https://example.org/careers');
  assert.ok(!('found' in listed));
});

test('layerFoundPostings: a confirmed later date on the listed programme is kept', () => {
  const listed = programme({ dateStatus: 'confirmed', closesDate: '2027-03-01' });
  layerFoundPostings([listed], [posting({ programmeId: listed.id, closesDate: '2027-02-01' })], TODAY);
  assert.equal(listed.closesDate, '2027-03-01');
  assert.ok(!listed.found);
});

test('foundItems: "new adverts found" and "closing in the next two weeks"', () => {
  const items = foundItems({ postings: [posting({ closesDate: '2026-12-20' }), posting({ id: 'later', publishedAt: '2026-12-16' }), posting({ id: 'x', programmeId: 'example-summer-2027', closesDate: '2027-06-01' })] }, TODAY);
  assert.deepEqual(items.map(item => [item.kind, item.itemId]), [['posting-found', 'found-p1'], ['closing-soon', 'found-p1'], ['posting-found', 'example-summer-2027']]);
  assert.equal(foundItems(null, TODAY).length, 0);
});
