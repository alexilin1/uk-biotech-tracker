// Merging this browser's lists with the account (tracker-sync.js).

import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeTracker, mergeNotes, changedKeys } from '../../tracker-sync.js';

const T = iso => Date.parse(iso);
const lists = ({ shortlist = [], tracker = {}, applications = {} } = {}) => ({ shortlist: new Set(shortlist), tracker, applications });
const row = (overrides = {}) => ({
  item_type: 'startup', item_id: 'example-bio', status: 'none', starred: true, status_changed_at: null, note: '',
  created_at: '2026-11-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...overrides,
});

test('notes from both sides are kept, the newer first', () => {
  assert.equal(mergeNotes('Called Tuesday', 'Met at the fair'), 'Called Tuesday\n\nMet at the fair');
  assert.equal(mergeNotes('Met at the fair, then called', 'Met at the fair'), 'Met at the fair, then called');
  assert.equal(mergeNotes('', 'Old note'), 'Old note');
  assert.equal(mergeNotes('Same', 'Same'), 'Same');
});

test('first sign-in: everything local is sent, everything remote comes in', () => {
  const state = lists({ shortlist: ['local-bio'], tracker: { 'local-bio': { status: 'emailed', changed: '2026-12-01', note: 'hi' } } });
  const { push, remove, meta } = mergeTracker(state, {}, [row({ item_id: 'remote-bio', status: 'replied' })], T('2026-12-12'));
  assert.deepEqual([...push], ['startup:local-bio']);
  assert.equal(remove.size, 0);
  assert.ok(state.shortlist.has('remote-bio'));
  assert.equal(state.tracker['remote-bio'].status, 'replied');
  assert.ok(meta['startup:remote-bio'].synced);
});

test('the newest status wins and the notes are kept', () => {
  // Changed here on 5 Dec, in the account on 1 Dec: this browser wins.
  const state = lists({ shortlist: ['example-bio'], tracker: { 'example-bio': { status: 'call', changed: '2026-12-05', note: 'Interview Friday' } } });
  const meta = { 'startup:example-bio': { at: T('2026-12-05T10:00:00Z') } };
  const { push } = mergeTracker(state, meta, [row({ status: 'emailed', status_changed_at: '2026-11-20', note: 'Sent CV' })], T('2026-12-12'));
  assert.equal(state.tracker['example-bio'].status, 'call');
  assert.equal(state.tracker['example-bio'].note, 'Interview Friday\n\nSent CV');
  assert.ok(push.has('startup:example-bio'));

  // The account changed later: it wins, and this browser's note is kept.
  const older = lists({ shortlist: ['example-bio'], tracker: { 'example-bio': { status: 'emailed', changed: '2026-11-20', note: 'Sent CV' } } });
  mergeTracker(older, { 'startup:example-bio': { at: T('2026-11-20T10:00:00Z') } }, [row({ status: 'offer', status_changed_at: '2026-12-01', note: 'Offer!' })], T('2026-12-12'));
  assert.equal(older.tracker['example-bio'].status, 'offer');
  assert.equal(older.tracker['example-bio'].changed, '2026-12-01');
  assert.equal(older.tracker['example-bio'].note, 'Offer!\n\nSent CV');
});

test('nothing is sent when both sides already agree', () => {
  const state = lists({ shortlist: ['example-bio'], tracker: { 'example-bio': { status: 'none', changed: '', note: '' } } });
  const { push, remove } = mergeTracker(state, {}, [row()], T('2026-12-12'));
  assert.equal(push.size + remove.size, 0);
});

test('a programme removed here after the account last changed is removed there', () => {
  const state = lists();
  const meta = { 'programme:gsk-summer-2027': { at: T('2026-12-10T00:00:00Z'), deleted: true } };
  const { remove } = mergeTracker(state, meta, [row({ item_type: 'programme', item_id: 'gsk-summer-2027', status: 'applied' })], T('2026-12-12'));
  assert.ok(remove.has('programme:gsk-summer-2027'));
  assert.equal(state.applications['gsk-summer-2027'], undefined);
});

test('an item synced before and now gone from the account was removed elsewhere', () => {
  const state = lists({ applications: { 'gsk-summer-2027': { stage: 'applied', changed: '2026-11-01', note: '', added: '2026-11-01' } } });
  const meta = { 'programme:gsk-summer-2027': { at: T('2026-11-01T00:00:00Z'), synced: T('2026-11-02T00:00:00Z') } };
  const { push } = mergeTracker(state, meta, [], T('2026-12-12'));
  assert.equal(push.size, 0);
  assert.equal(state.applications['gsk-summer-2027'], undefined);
});

test('unstarring keeps the entry and syncs starred = false', () => {
  const before = lists({ shortlist: ['example-bio'], tracker: { 'example-bio': { status: 'emailed', changed: '', note: '' } } });
  const after = lists({ shortlist: [], tracker: { 'example-bio': { status: 'emailed', changed: '', note: '' } } });
  assert.deepEqual([...changedKeys(before, after)], ['startup:example-bio']);
  const state = lists({ tracker: { 'example-bio': { status: 'emailed', changed: '', note: '' } } });
  mergeTracker(state, { 'startup:example-bio': { at: T('2026-12-01T00:00:00Z') } }, [row({ status: 'emailed', starred: true, updated_at: '2026-12-05T00:00:00Z' })], T('2026-12-12'));
  assert.ok(state.shortlist.has('example-bio'), 'the newer account copy (starred) wins');
});
