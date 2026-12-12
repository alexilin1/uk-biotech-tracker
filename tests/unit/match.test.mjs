// The "For you" scoring in match.js: answers are cleaned, reasons are shown,
// ineligible programmes go to the bottom, and confirmed openings rank higher.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanAnswers, hasAnswers, scoreStartup, scoreProgramme, rankMatches, programmeRegions } from '../../match.js';

const NOW = new Date('2026-12-12T12:00:00Z');

const company = (overrides = {}) => ({
  slug: 'example-bio', name: 'Example Bio', field: 'gene', region: 'East of England', city: 'Cambridge',
  stage: 'Seed', roundDate: '2026-09-01', skills: ['wet-lab', 'cell-culture'], estimate: { internChance: 43 }, ...overrides,
});

const programme = (overrides = {}) => ({
  id: 'example-summer-2027', company: 'Example Pharma', programmeName: 'Summer internship', type: 'Summer internship',
  cycle: '2027', locations: ['London'], skills: ['chemistry'], eligibility: { yearGroups: ['penultimate'] },
  internationalEligible: 'yes', applicationStatus: 'open', opensDate: '2026-10-01', closesDate: '2027-01-31', ...overrides,
});

test('cleanAnswers keeps only known values', () => {
  const answers = cleanAnswers({ course: 'biochem', year: 'tenth', skills: ['cell-culture', 'juggling', 'cell-culture'], places: 'London', extra: 1 });
  assert.equal(answers.course, 'biochem');
  assert.equal(answers.year, '');
  assert.deepEqual(answers.skills, ['cell-culture']);
  assert.deepEqual(answers.places, []);
  assert.equal('extra' in answers, false);
  assert.equal(hasAnswers({}), false);
  assert.equal(hasAnswers(null), false);
  assert.equal(hasAnswers({ timing: ['summer'] }), true);
});

test('a startup lists the reasons it matches, ending with the internship chance', () => {
  const answers = cleanAnswers({ skills: ['cell-culture'], interests: ['gene'], places: ['East of England'] });
  const result = scoreStartup(company(), answers, { now: NOW });
  assert.deepEqual(result.reasons, ['Cell culture', 'Gene & cell therapy', 'Cambridge', 'Seed-funded in the last 6 months', 'Internship chance 43%']);
  assert.equal(result.available, true);
});

test('funding older than 6 months, or with only a year, is not called recent', () => {
  const answers = cleanAnswers({});
  assert.ok(!scoreStartup(company({ roundDate: '2025-01-01' }), answers, { now: NOW }).reasons.some(r => /last 6 months/.test(r)));
  assert.ok(!scoreStartup(company({ roundDate: '2026' }), answers, { now: NOW }).reasons.some(r => /last 6 months/.test(r)));
});

test('a place the student did not pick lowers the score', () => {
  const near = scoreStartup(company(), cleanAnswers({ places: ['East of England'] }), { now: NOW });
  const far = scoreStartup(company(), cleanAnswers({ places: ['Scotland'] }), { now: NOW });
  assert.ok(near.score > far.score);
});

test('a confirmed opening adds a boost and a badge', () => {
  const answers = cleanAnswers({ interests: ['gene'] });
  const plain = scoreStartup(company(), answers, { now: NOW });
  const open = scoreStartup(company(), answers, { now: NOW, opening: { open: true } });
  assert.ok(open.score > plain.score);
  assert.equal(open.openToInterns, true);
  assert.match(open.reasons[0], /Open to interns/);
});

test('programmes: not-eligible reasons come from what the employer publishes', () => {
  const ok = scoreProgramme(programme(), cleanAnswers({ year: 'second', timing: ['summer'] }), { now: NOW });
  assert.equal(ok.available, true, ok.why);
  assert.ok(ok.reasons.includes('Summer internship'));

  const wrongYear = scoreProgramme(programme(), cleanAnswers({ year: 'first' }), { now: NOW });
  assert.equal(wrongYear.available, false);
  assert.match(wrongYear.why, /year group/);

  const visa = scoreProgramme(programme({ internationalEligible: 'no' }), cleanAnswers({ visa: 'yes' }), { now: NOW });
  assert.match(visa.why, /visa/);

  const placement = scoreProgramme(programme({ type: 'Year in industry', eligibility: { placementDegree: 'required' } }), cleanAnswers({ placement: 'no' }), { now: NOW });
  assert.match(placement.why, /placement year/);
});

test('programme sites map to regions, and remote counts when picked', () => {
  const { regions } = programmeRegions({ locations: ['Stevenage', 'Macclesfield'] });
  assert.deepEqual([...regions].sort(), ['East of England', 'North West']);
  const remote = scoreProgramme(programme({ locations: ['Remote'] }), cleanAnswers({ places: ['remote'] }), { now: NOW });
  assert.ok(remote.reasons.includes('Remote'));
});

test('rankMatches puts available results first, then by score', () => {
  const answers = { year: 'first', interests: ['gene'] };
  const companies = [company({ slug: 'a', name: 'A', field: 'diagnostics' }), company({ slug: 'b', name: 'B' })];
  const results = rankMatches(companies, [programme()], answers, { now: NOW, openings: new Map([['a', { open: true }]]) });
  assert.equal(results.at(-1).kind, 'programme');
  assert.equal(results.at(-1).available, false);
  assert.ok(results[0].score >= results[1].score);
  for (const result of results.filter(r => r.kind === 'startup')) assert.ok(result.reasons.length > 0);
});
