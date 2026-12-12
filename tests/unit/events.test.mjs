// Events: normalising both sources, filters, past events, months, dates and the .ics file.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normaliseEvent, mergeEvents, filterEvents, isPast, isFree, groupByMonth, eventDateText, eventIcs, eventsForCompany, EMPTY_EVENT_FILTERS, EVENT_TYPES } from '../../events-model.js';

const raw = (overrides = {}) => ({
  id: 'example-fair-2027', title: 'Example careers fair', organiser: 'Example Uni', type: 'Careers fair',
  startDate: '2027-02-10', endDate: '', time: '10:00–14:00', city: 'Leeds', venue: 'Great Hall', online: false,
  cost: 'Free', studentFriendly: true, studentFriendlyWhy: 'Open to all students', registrationUrl: 'https://example.org/register',
  sourceUrl: 'https://example.org/fair', lastVerified: '2026-12-12', notes: '', companySlugs: [], ...overrides,
});

test('normalise: camelCase file rows and snake_case database rows give the same event', () => {
  const fromFile = normaliseEvent(raw());
  const fromDb = normaliseEvent({ id: 'example-fair-2027', title: 'Example careers fair', organiser: 'Example Uni', type: 'Careers fair', start_date: '2027-02-10', end_date: null, time: '10:00–14:00', city: 'Leeds', venue: 'Great Hall', online: false, cost: 'Free', student_friendly: true, student_friendly_why: 'Open to all students', registration_url: 'https://example.org/register', source_url: 'https://example.org/fair', last_verified: '2026-12-12', notes: '', company_slugs: [] });
  assert.deepEqual(fromDb, fromFile);
});

test('normalise: refuses rows without a source or a date, and cleans bad values', () => {
  assert.equal(normaliseEvent(raw({ sourceUrl: '' })), null);
  assert.equal(normaliseEvent(raw({ sourceUrl: 'javascript:alert(1)' })), null);
  assert.equal(normaliseEvent(raw({ startDate: 'next week' })), null);
  const cleaned = normaliseEvent(raw({ endDate: '2027-01-01', registrationUrl: 'javascript:alert(1)', type: 'Party', companySlugs: ['a', 3] }));
  assert.equal(cleaned.endDate, '', 'an end before the start is dropped');
  assert.equal(cleaned.registrationUrl, '');
  assert.equal(cleaned.type, 'Talk');
  assert.deepEqual(cleaned.companySlugs, ['a']);
});

test('merge: sorted by date, one copy per id', () => {
  const merged = mergeEvents([raw({ id: 'b', startDate: '2027-03-01' }), raw({ id: 'a' })], [raw({ id: 'a', title: 'Approved copy' }), raw({ id: 'c', startDate: '2027-01-05' })]);
  assert.deepEqual(merged.map(event => event.id), ['c', 'a', 'b']);
  assert.equal(merged.find(event => event.id === 'a').title, 'Example careers fair', 'the researched row wins');
});

test('past events are hidden unless asked for; filters combine', () => {
  const events = mergeEvents([
    raw({ id: 'past', startDate: '2026-11-01' }),
    raw({ id: 'multi', startDate: '2026-12-10', endDate: '2026-12-14', cost: '£20', type: 'Conference', city: 'London' }),
    raw({ id: 'online', online: true, city: '', cost: 'Free (registration needed)', studentFriendly: false }),
  ]);
  const today = '2026-12-12';
  assert.equal(isPast(events.find(e => e.id === 'multi'), today), false, 'a multi-day event is not past until its last day');
  assert.equal(isPast(events.find(e => e.id === 'multi'), '2026-12-15'), true);
  const ids = filters => filterEvents(events, { ...EMPTY_EVENT_FILTERS, ...filters }, today).map(e => e.id);
  assert.deepEqual(ids({}), ['multi', 'online']);
  assert.deepEqual(ids({ past: true }), ['past', 'multi', 'online']);
  assert.deepEqual(ids({ free: true }), ['online']);
  assert.deepEqual(ids({ online: true }), ['online']);
  assert.deepEqual(ids({ city: 'London' }), ['multi']);
  assert.deepEqual(ids({ type: 'Careers fair' }), ['online']);
  assert.deepEqual(ids({ students: true }), ['multi']);
  assert.equal(isFree({ cost: 'Freedom pass' }), false);
  assert.equal(isFree({ cost: '' }), false, 'an unknown cost is not free');
});

test('months and dates read naturally', () => {
  const groups = groupByMonth(mergeEvents([raw({ id: 'a', startDate: '2027-01-06' }), raw({ id: 'b', startDate: '2027-01-27' }), raw({ id: 'c', startDate: '2027-03-08' })]));
  assert.deepEqual(groups.map(g => [g.label, g.events.length]), [['January 2027', 2], ['March 2027', 1]]);
  assert.equal(eventDateText({ startDate: '2027-01-27', endDate: '' }), 'Wed, 27 Jan 2027');
  assert.equal(eventDateText({ startDate: '2027-01-27', endDate: '2027-01-28' }), '27–28 Jan 2027');
  assert.equal(eventDateText({ startDate: '2027-01-30', endDate: '2027-02-02' }), '30 Jan–2 Feb 2027');
  assert.equal(eventDateText({ startDate: '2027-12-30', endDate: '2028-01-02' }), '30 Dec 2027–2 Jan 2028');
});

test('.ics: all-day events end the day after the last day, text is escaped and lines folded', () => {
  const event = normaliseEvent(raw({ endDate: '2027-02-11', title: 'Fair; with, commas', notes: 'A '.repeat(80) }));
  const ics = eventIcs([event], new Date('2026-12-12T10:00:00Z'));
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270210\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20270212\r\n/);
  assert.match(ics, /SUMMARY:Fair\\; with\\, commas\r\n/);
  assert.match(ics, /LOCATION:Great Hall\\, Leeds\r\n/);
  assert.match(ics, /URL:https:\/\/example\.org\/register\r\n/);
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, `line too long: ${line}`);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
});

test('startup pages only get events whose source names them', () => {
  const events = mergeEvents([raw({ id: 'a', companySlugs: ['example-bio'] }), raw({ id: 'b' }), raw({ id: 'c', startDate: '2026-01-01', companySlugs: ['example-bio'] })]);
  assert.deepEqual(eventsForCompany(events, 'example-bio', '2026-12-12').map(e => e.id), ['a']);
});

test('the researched file is well-formed', () => {
  const file = JSON.parse(readFileSync(new URL('../../data/events.json', import.meta.url), 'utf8'));
  for (const event of file.events) {
    assert.ok(normaliseEvent(event), `${event.id} does not normalise`);
    assert.ok(EVENT_TYPES.includes(event.type), `${event.id} type`);
  }
  assert.equal(new Set(file.events.map(e => e.id)).size, file.events.length);
});
