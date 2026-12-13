// Merging this browser's lists with the account's tracker_items rows. Pure
// functions only (sync.js does the storage and network), so tests run them in Node.
//
// Local state: the shortlist (bt-stars), the startup tracker (bt-tracker), saved
// programmes (bt-applications) and, per item, when it last changed here
// (bt-sync-meta: { 'startup:slug': { at, deleted, synced } }, where `synced` is
// when it last matched the account). Remote rows carry updated_at.
// For each item the newest change wins; notes are never lost. An item that was
// synced before and is now missing from the account was removed on another
// device, unless it changed here since.

import { cleanEntry } from './tracker.js';
import { cleanApplication } from './applications.js';
import { cleanSent, sameSent } from './outreach-followups.js';

export const itemKey = (type, id) => `${type}:${id}`;
export const splitKey = key => {
  const at = key.indexOf(':');
  return [key.slice(0, at), key.slice(at + 1)];
};

// Both notes survive: the newer first, the older below it unless it's already there.
export function mergeNotes(newer = '', older = '') {
  const a = newer.trim();
  const b = older.trim();
  if (!b || a.includes(b)) return newer;
  if (!a || b.includes(a)) return older;
  return `${a}\n\n${b}`.slice(0, 2000);
}

const dateOrEmpty = value => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '');

// A local item as a tracker_items row (without user_id). null means "not tracked here".
export function localItem(key, { shortlist, tracker, applications }) {
  const [type, id] = splitKey(key);
  if (type === 'startup') {
    const entry = tracker[id];
    const starred = shortlist.has(id);
    if (!entry && !starred) return null;
    const clean = cleanEntry(entry);
    return { item_type: 'startup', item_id: id, status: clean.status, starred, status_changed_at: clean.changed || null, note: clean.note, outreach: clean.outreach || null };
  }
  if (type === 'programme') {
    const entry = applications[id];
    if (!entry) return null;
    const clean = cleanApplication(entry);
    return { item_type: 'programme', item_id: id, status: clean.stage, starred: true, status_changed_at: clean.changed || null, note: clean.note, outreach: clean.outreach || null, added: clean.added };
  }
  return null;
}

// The Outreach coach's record on a row. A row without the field at all (an
// account database from before it existed) keeps the one in this browser.
const rowOutreach = (row, previous) => (row.outreach === undefined ? previous?.outreach : cleanSent(row.outreach));

// Writes a row into the local state (mutating it).
function applyRow(row, state) {
  const id = row.item_id;
  if (row.item_type === 'startup') {
    state.tracker[id] = cleanEntry({ status: row.status, changed: dateOrEmpty(row.status_changed_at), note: row.note, outreach: rowOutreach(row, state.tracker[id]) });
    if (row.starred) state.shortlist.add(id);
    else state.shortlist.delete(id);
  } else {
    const previous = state.applications[id];
    state.applications[id] = cleanApplication({
      stage: row.status, changed: dateOrEmpty(row.status_changed_at), note: row.note,
      added: previous?.added || row.added || dateOrEmpty(row.created_at), outreach: rowOutreach(row, previous),
    });
  }
}

function removeLocal(key, state) {
  const [type, id] = splitKey(key);
  if (type === 'programme') delete state.applications[id];
  else {
    delete state.tracker[id];
    state.shortlist.delete(id);
  }
}

const sameRow = (a, b) => a && b && a.status === b.status && Boolean(a.starred) === Boolean(b.starred)
  && (dateOrEmpty(a.status_changed_at) || null) === (dateOrEmpty(b.status_changed_at) || null) && (a.note || '') === (b.note || '')
  && (a.outreach === undefined || b.outreach === undefined || sameSent(a.outreach, b.outreach));

// Merges remote rows into the local state (mutated in place). Returns the keys
// to send to the account (upserts) and to delete there, and the new meta.
export function mergeTracker(state, meta, remoteRows, now = Date.now()) {
  const remote = new Map(remoteRows.map(row => [itemKey(row.item_type, row.item_id), row]));
  const keys = new Set([
    ...[...state.shortlist].map(id => itemKey('startup', id)),
    ...Object.keys(state.tracker).map(id => itemKey('startup', id)),
    ...Object.keys(state.applications).map(id => itemKey('programme', id)),
    ...Object.keys(meta),
    ...remote.keys(),
  ]);
  const push = new Set();
  const remove = new Set();
  const nextMeta = {};
  for (const key of keys) {
    const local = localItem(key, state);
    const localAt = meta[key]?.at || 0;
    const deletedHere = Boolean(meta[key]?.deleted) && !local;
    const row = remote.get(key);
    const remoteAt = row ? Date.parse(row.updated_at) || 0 : 0;

    if (!row) {
      const synced = meta[key]?.synced || 0;
      if (local && synced && localAt <= synced) removeLocal(key, state);
      else if (local) {
        push.add(key);
        nextMeta[key] = { at: localAt || now };
      }
      continue;
    }
    if (deletedHere) {
      if (localAt > remoteAt) {
        remove.add(key);
        nextMeta[key] = { at: localAt, deleted: true };
      } else {
        applyRow(row, state);
        nextMeta[key] = { at: remoteAt, synced: now };
      }
      continue;
    }
    if (!local) {
      applyRow(row, state);
      nextMeta[key] = { at: remoteAt, synced: now };
      continue;
    }
    const localWins = localAt > remoteAt;
    const [winner, loser] = localWins ? [local, row] : [row, local];
    // The newer side's sent record, or the other side's if only it has one.
    const merged = { ...winner, note: mergeNotes(winner.note || '', loser.note || ''), outreach: winner.outreach || loser.outreach || winner.outreach };
    applyRow({ ...merged, item_type: row.item_type, item_id: row.item_id, created_at: row.created_at }, state);
    if (sameRow(merged, row)) nextMeta[key] = { at: Math.max(localAt, remoteAt), synced: now };
    else {
      push.add(key);
      // The merged notes are a new change: stamp it so it wins next time too.
      nextMeta[key] = { at: Math.max(localAt, remoteAt, now) };
    }
  }
  return { push, remove, meta: nextMeta };
}

// What changed between two snapshots of the local state, as item keys.
export function changedKeys(before, after) {
  const keys = new Set();
  const all = (state, type) => (type === 'startup'
    ? [...state.shortlist, ...Object.keys(state.tracker)]
    : Object.keys(state.applications)).map(id => itemKey(type, id));
  for (const type of ['startup', 'programme']) {
    for (const key of new Set([...all(before, type), ...all(after, type)])) {
      const a = localItem(key, before);
      const b = localItem(key, after);
      if (!a !== !b || (a && !sameRow(a, b))) keys.add(key);
    }
  }
  return keys;
}
