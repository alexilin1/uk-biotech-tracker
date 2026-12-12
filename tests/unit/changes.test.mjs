// "What's new": detecting changes between two versions of the data, grouping by
// week, the RSS feed and the digest email.

import test from 'node:test';
import assert from 'node:assert/strict';
import { companyChanges, programmeChanges, openedItems, buildFeed } from '../../scripts/build-changes.mjs';
import { weekOf, weekLabel, groupByWeek, recentItems, groupSummary } from '../../changes-model.js';
import { digestWeek, buildDigest } from '../../api/_lib/digest.js';

const company = (overrides = {}) => ({ slug: 'example-bio', name: 'Example Bio', description: 'Enzymes', sourceUrl: 'https://example.org/news', latestRound: '£1M seed', roundDate: '2026-06', hiringSignal: '', website: '', careersUrl: '', ...overrides });
const programme = (overrides = {}) => ({ id: 'example-summer-2027', company: 'Example Pharma', programmeName: 'Summer internship', type: 'Summer internship', cycle: '2027', dateStatus: 'expected', opensDate: '', closesDate: '', sourceUrl: 'https://example.org/jobs', sourceRemoved: '', ...overrides });

test('company changes: added, new round, hiring news, website and careers page', () => {
  const kinds = (before, after) => companyChanges(before, after, '2026-12-11').map(item => item.kind);
  assert.deepEqual(kinds([], [company()]), ['company-added']);
  assert.deepEqual(kinds([company()], [company({ latestRound: '£5M Series A', roundDate: '2026-11' })]), ['round']);
  assert.deepEqual(kinds([company()], [company({ roundDate: '2025-01' })]), [], 'an older date is a correction, not a new round');
  assert.deepEqual(kinds([company()], [company({ hiringSignal: 'Hiring a lab intern' })]), ['hiring']);
  assert.deepEqual(kinds([company()], [company({ website: 'https://example.bio', careersUrl: 'https://example.bio/jobs' })]), ['website', 'careers']);
  assert.deepEqual(kinds([company()], [company({ skills: ['wet-lab'], description: 'Better words' })]), [], 'edits that are not news are ignored');
  assert.equal(companyChanges([], [company()], '2026-12-11')[0].sourceUrl, 'https://example.org/news');
});

test('programme changes: added, dates confirmed, advert taken down, applications opened', () => {
  assert.equal(programmeChanges([], [programme()], '2026-12-11')[0].kind, 'programme-added');
  assert.equal(programmeChanges([programme()], [programme({ dateStatus: 'confirmed', opensDate: '2027-01-05', closesDate: '2027-02-01' })], '2026-12-11')[0].kind, 'dates-confirmed');
  assert.equal(programmeChanges([programme()], [programme({ sourceRemoved: '2026-12-11' })], '2026-12-11')[0].kind, 'advert-removed');
  const opened = openedItems([
    programme({ dateStatus: 'confirmed', opensDate: '2026-12-11' }),
    programme({ id: 'future', dateStatus: 'confirmed', opensDate: '2027-01-05' }),
    programme({ id: 'month-only', dateStatus: 'confirmed', opensDate: '2026-12' }),
    programme({ id: 'expected', dateStatus: 'expected', opensDate: '2026-12-11' }),
  ], '2026-12-10', '2026-12-12');
  assert.deepEqual(opened.map(item => item.itemId), ['example-summer-2027']);
  assert.equal(opened[0].date, '2026-12-11');
});

test('weeks start on Monday and group by kind', () => {
  assert.equal(weekOf('2026-12-13'), '2026-12-07');
  assert.equal(weekOf('2026-12-14'), '2026-12-14');
  assert.equal(weekLabel('2026-12-07'), 'Week of 7 Dec 2026');
  const items = [
    { date: '2026-12-15', kind: 'website', title: 'B' },
    { date: '2026-12-11', kind: 'website', title: 'A' },
    { date: '2026-12-11', kind: 'applications-open', title: 'C' },
  ];
  const weeks = groupByWeek(items);
  assert.deepEqual(weeks.map(week => week.week), ['2026-12-14', '2026-12-07']);
  assert.deepEqual(weeks[1].groups.map(group => group.kind), ['applications-open', 'website']);
  assert.equal(recentItems(items, '2026-12-13', 7).length, 2);
  assert.equal(groupSummary({ label: 'Websites confirmed', items: Array.from({ length: 7 }, (_, i) => ({ title: `Co ${i}` })) }, 5), 'Websites confirmed: Co 0, Co 1, Co 2, Co 3, Co 4 and 2 more');
});

test('the feed is RSS 2.0 with escaped text and one item per week and kind', () => {
  const xml = buildFeed({ generated: '2026-12-12', items: [
    { date: '2026-12-11', kind: 'company-added', itemType: 'startup', itemId: 'a-b', title: 'A & B <Bio>', detail: '"Quotes"' },
    { date: '2026-12-11', kind: 'company-added', itemType: 'startup', itemId: 'c', title: 'C', detail: '' },
  ] }, 'https://example.org/');
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0"/);
  assert.equal((xml.match(/<item>/g) || []).length, 1);
  assert.ok(!xml.includes('<Bio>'));
  assert.ok(xml.includes('A &amp;amp; B &amp;lt;Bio&amp;gt;'), 'HTML inside the description is escaped again for XML');
  assert.match(xml, /<pubDate>Fri, 11 Dec 2026 12:00:00 GMT<\/pubDate>/);
});

test('the digest goes Monday to Wednesday, for the week before', () => {
  assert.deepEqual(digestWeek('2026-12-14'), { sendWeek: '2026-12-14', from: '2026-12-07', to: '2026-12-13' });
  assert.equal(digestWeek('2026-12-16')?.sendWeek, '2026-12-14');
  assert.equal(digestWeek('2026-12-17'), null);
  const email = buildDigest([{ date: '2026-12-11', kind: 'website', itemType: 'startup', itemId: 'x', title: '<b>X</b>', detail: 'x.bio' }], digestWeek('2026-12-14'), 'https://example.org', 'https://example.org/api/subscribe?unsubscribe=t');
  assert.match(email.subject, /week of 7 Dec 2026/);
  assert.ok(email.html.includes('&lt;b&gt;X&lt;/b&gt;') && !email.html.includes('<b>X</b>'));
  assert.ok(email.text.includes('https://example.org/#/company/x'));
  assert.ok(email.text.includes('unsubscribe=t') && email.html.includes('unsubscribe=t'));
});
