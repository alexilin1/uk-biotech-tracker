// The outreach guide: its worked example passes the checklist it teaches,
// and every source is a unique https link.
import test from 'node:test';
import assert from 'node:assert/strict';
import { goodExample, SOURCES, renderOutreachResults } from '../../views-outreach-guide.js';
import { lengthBand } from '../../outreach.js';

test('the good example is built from our data and passes every check', () => {
  const example = goodExample();
  assert.equal(example.company.slug, 'epilepsygtx');
  assert.ok(example.checks.every(check => check.pass), example.checks.filter(check => !check.pass).map(check => check.label).join(', '));
  assert.equal(lengthBand(example.words), 'green');
  assert.match(example.body, /^Hi Dimitri,/);
});

test('sources: unique https links with a publisher', () => {
  assert.equal(new Set(SOURCES.map(source => source.url)).size, SOURCES.length);
  for (const source of SOURCES) {
    assert.match(source.url, /^https:\/\//);
    assert.ok(source.publisher && source.title);
  }
});

test('student results: nothing before the view returns rows', () => {
  assert.match(renderOutreachResults(null), /Unavailable/);
  assert.match(renderOutreachResults({ outreach: [] }), /Not enough reports yet/);
  assert.match(renderOutreachResults({ outreach: [{ dimension: 'length', value: 'up_to_120', reports: 10, replies: 3, calls: 1 }] }), /Up to 120 words<\/th><td>10<\/td><td>30%<\/td><td>10%/);
});
