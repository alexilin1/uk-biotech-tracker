// Outcome reports: months, the tracker nudge, summaries, predicted vs reported, calibrate.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { reportMonths, needsReportNudge, canReport, summaryParts, calibrationBands, isSuccess } from '../../outcomes-model.js';
import { suggestWeights, buildExamples, featuresOf, FEATURES } from '../../scripts/calibrate.mjs';
import { COMPANIES } from '../../data.js';

test('months: the last two years, newest first', () => {
  const months = reportMonths(new Date('2027-01-15T12:00:00Z'));
  assert.equal(months.length, 24);
  assert.deepEqual(months.slice(0, 2), ['2027-01', '2026-12']);
  assert.equal(months.at(-1), '2025-02');
});

test('tracker: report from "Emailed" on; nudge after 14 days in Emailed', () => {
  const now = new Date('2027-01-20T12:00:00');
  assert.equal(canReport({ status: 'none' }), false);
  assert.equal(canReport({ status: 'emailed' }), true);
  assert.equal(needsReportNudge({ status: 'emailed', changed: '2027-01-06' }, now), true);
  assert.equal(needsReportNudge({ status: 'emailed', changed: '2027-01-07' }, now), false);
  assert.equal(needsReportNudge({ status: 'replied', changed: '2026-12-01' }, now), false);
  assert.equal(needsReportNudge({ status: 'emailed', changed: '' }, now), false);
});

test('summaries need 3 reports', () => {
  assert.equal(summaryParts({ reports: 2, no_reply: 2 }), null);
  const parts = summaryParts({ reports: 4, no_reply: 2, not_now: 1, call: 1, internship: 0 });
  assert.deepEqual(parts.map(part => part.share), [50, 25, 25, 0]);
});

test('predicted vs reported: only from 30, small bands hidden', () => {
  const reports = Array.from({ length: 29 }, (_, i) => ({ company_slug: `c${i}`, outcome: 'call' }));
  assert.equal(calibrationBands(reports, () => 25), null);
  reports.push({ company_slug: 'x', outcome: 'no_reply' }, { company_slug: 'y', outcome: 'internship' });
  const chance = slug => (slug === 'x' || slug === 'y' ? 55 : 25);
  const result = calibrationBands(reports, chance);
  assert.equal(result.total, 31);
  const mid = result.bands.find(band => band.band === '20–34%');
  assert.equal(mid.reports, 29);
  assert.equal(mid.reported, 100);
  const high = result.bands.find(band => band.band === '50–65%');
  assert.equal(high.reported, null, 'two reports: no figures');
  assert.equal(isSuccess('not_now'), false);
});

test('calibrate: with no reports, suggestions are today’s weights; evidence moves them', () => {
  assert.deepEqual(suggestWeights([]).map(row => row.suggested), FEATURES.map(feature => feature.current));
  const hiring = FEATURES.findIndex(feature => feature.key === 'hiring');
  const team = FEATURES.findIndex(feature => feature.key === 'team10');
  const examples = Array.from({ length: 200 }, (_, i) => {
    const features = FEATURES.map(() => 0);
    features[team] = 1;
    features[hiring] = i % 2;
    return { features, target: i % 2 ? 80 : 10 };
  });
  const rows = suggestWeights(examples);
  assert.ok(rows[hiring].suggested > 50, `hiring ${rows[hiring].suggested}`);
  assert.ok(Math.abs(rows[team].suggested - 10) <= 5, `team ${rows[team].suggested}`);
});

test('calibrate: features follow the model', () => {
  const examples = buildExamples([{ company_slug: COMPANIES[0].slug, outcome: 'internship' }, { company_slug: 'gone', outcome: 'call' }]);
  assert.equal(examples.length, 1);
  assert.equal(examples[0].target, 100);
  assert.equal(examples[0].features.slice(0, 4).reduce((a, b) => a + b, 0), 1, 'exactly one team band');
  assert.equal(featuresOf({ internFactors: [{ key: 'team', points: 28 }, { key: 'open', points: 30 }] }).join(''), '00100000');
});
