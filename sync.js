// Tracker sync: copies the shortlist, outreach tracker and saved programmes to
// the account (tracker_items) when the student signs in, and keeps them in step.
//
// - Every change made here is stamped (bt-sync-meta) and queued (bt-sync-queue),
//   signed in or not, so nothing is lost while offline or signed out.
// - On sign-in, this browser and the account are merged (tracker-sync.js): the
//   newest change to each item wins and notes are kept. Then the queue is sent.
// - Signing out keeps the copy in this browser.

import { readLists, saveShortlist, saveTracker, saveApplications, onListsSaved } from './storage.js';
import { mergeTracker, changedKeys, localItem, splitKey } from './tracker-sync.js';
import { backendState, onBackendChange, getClient } from './backend.js';
import { setSyncStatus } from './account.js';
import { plural } from './format.js';

const META_KEY = 'bt-sync-meta';
const QUEUE_KEY = 'bt-sync-queue';
const BASE_COLUMNS = 'item_type,item_id,status,starred,status_changed_at,note,created_at,updated_at';
// The Outreach coach's record (migration 20261213000000_outreach.sql). If the
// account database doesn't have the column yet, sync carries on without it.
let outreachColumn = true;
const columns = () => (outreachColumn ? `${BASE_COLUMNS},outreach` : BASE_COLUMNS);
const missingOutreachColumn = error => Boolean(error) && outreachColumn && /outreach/.test(`${error.message || ''} ${error.details || ''}`) && ['42703', 'PGRST204'].includes(error.code);
const PAGE = 1000;
const RETRY_MS = 30000;

const read = (key, fallback) => {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value && typeof value === 'object' ? value : fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the account copy still works for this visit.
  }
};
const loadMeta = () => read(META_KEY, {});
const loadQueue = () => new Set(Array.isArray(read(QUEUE_KEY, [])) ? read(QUEUE_KEY, []) : []);
const saveQueue = queue => write(QUEUE_KEY, [...queue]);

let snapshot = null;
let quiet = false;
let onMerged = () => {};
let flushTimer = 0;
let retryTimer = 0;
let busy = Promise.resolve();
let lastPull = 0;
let mergedFor = null;

/* ---------- Local changes ---------- */

function noteLocalChanges() {
  if (quiet) return;
  const now = readLists();
  const keys = changedKeys(snapshot, now);
  snapshot = now;
  if (!keys.size) return;
  const meta = loadMeta();
  const queue = loadQueue();
  const at = Date.now();
  for (const key of keys) {
    const exists = Boolean(localItem(key, now));
    meta[key] = exists ? { ...meta[key], at } : { ...meta[key], at, deleted: true };
    queue.add(key);
  }
  write(META_KEY, meta);
  saveQueue(queue);
  if (backendState().user) scheduleFlush();
}

/* ---------- Status ---------- */

function showStatus(kind) {
  const waiting = loadQueue().size;
  const changes = plural(waiting, 'change', 'changes');
  if (!backendState().user) {
    setSyncStatus('Your lists are saved in this browser.');
  } else if (kind === 'syncing') {
    setSyncStatus('Syncing your lists…');
  } else if (!navigator.onLine) {
    setSyncStatus(waiting ? `You’re offline. ${changes} will sync when you’re back online.` : 'You’re offline. Your lists are saved in this browser.');
  } else if (kind === 'error') {
    setSyncStatus(`Couldn’t sync just now. ${changes} waiting; we’ll try again.`);
  } else {
    setSyncStatus(waiting ? `${changes} waiting to sync.` : 'Your lists are synced with your account.');
  }
}

/* ---------- Network ---------- */

const run = task => {
  busy = busy.then(task, task);
  return busy;
};

async function fetchRemote(client, userId) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client.from('tracker_items').select(columns()).eq('user_id', userId).order('item_type').order('item_id').range(from, from + PAGE - 1);
    if (missingOutreachColumn(error)) {
      outreachColumn = false;
      return fetchRemote(client, userId);
    }
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

// Sends the queued changes. Keeps them queued if anything fails.
async function flush() {
  const { user } = backendState();
  if (!user || !navigator.onLine) return showStatus();
  const queue = loadQueue();
  if (!queue.size) return showStatus();
  const client = await getClient();
  if (!client) return showStatus('error');
  showStatus('syncing');
  const lists = readLists();
  const meta = loadMeta();
  const upserts = [];
  const deletes = { startup: [], programme: [] };
  for (const key of queue) {
    const item = localItem(key, lists);
    if (item) {
      const { added, outreach, ...row } = item;
      if (outreachColumn) row.outreach = outreach;
      upserts.push({ ...row, user_id: user.id, updated_at: new Date(meta[key]?.at || Date.now()).toISOString() });
    } else {
      const [type, id] = splitKey(key);
      if (deletes[type]) deletes[type].push(id);
    }
  }
  // Real progress: how many of the queued changes have gone, as they go.
  const total = upserts.length + deletes.startup.length + deletes.programme.length;
  let done = 0;
  const step = count => {
    done += count;
    if (total > 1) setSyncStatus(`Syncing your lists… ${done} of ${total} changes sent.`);
  };
  try {
    for (let i = 0; i < upserts.length; i += 500) {
      let { error } = await client.from('tracker_items').upsert(upserts.slice(i, i + 500), { onConflict: 'user_id,item_type,item_id' });
      if (missingOutreachColumn(error)) {
        outreachColumn = false;
        upserts.forEach(row => delete row.outreach);
        ({ error } = await client.from('tracker_items').upsert(upserts.slice(i, i + 500), { onConflict: 'user_id,item_type,item_id' }));
      }
      if (error) throw error;
      step(Math.min(500, upserts.length - i));
    }
    for (const [type, ids] of Object.entries(deletes)) {
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await client.from('tracker_items').delete().eq('user_id', user.id).eq('item_type', type).in('item_id', ids.slice(i, i + 100));
        if (error) throw error;
        step(Math.min(100, ids.length - i));
      }
    }
  } catch {
    showStatus('error');
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => run(flush), RETRY_MS);
    return;
  }
  // Only what was sent leaves the queue: changes made meanwhile stay.
  const sent = new Date().getTime();
  const nowQueue = loadQueue();
  const nowMeta = loadMeta();
  for (const key of queue) {
    if ((nowMeta[key]?.at || 0) > (meta[key]?.at || 0)) continue;
    nowQueue.delete(key);
    if (nowMeta[key]?.deleted) delete nowMeta[key];
    else nowMeta[key] = { ...nowMeta[key], synced: sent };
  }
  saveQueue(nowQueue);
  write(META_KEY, nowMeta);
  showStatus();
}

// Merges the account's rows into this browser, then sends what's newer here.
async function pullAndMerge() {
  const { user } = backendState();
  if (!user || !navigator.onLine) return showStatus();
  const client = await getClient();
  if (!client) return showStatus('error');
  showStatus('syncing');
  let remote;
  try {
    remote = await fetchRemote(client, user.id);
  } catch {
    showStatus('error');
    return;
  }
  const lists = readLists();
  const before = JSON.stringify([[...lists.shortlist].sort(), lists.tracker, lists.applications]);
  const queue = loadQueue();
  const { push, remove, meta } = mergeTracker(lists, loadMeta(), remote);
  for (const key of [...push, ...remove]) queue.add(key);
  quiet = true;
  try {
    if (JSON.stringify([[...lists.shortlist].sort(), lists.tracker, lists.applications]) !== before) {
      saveShortlist(lists.shortlist);
      saveTracker(lists.tracker);
      saveApplications(lists.applications);
      onMerged();
    }
  } finally {
    quiet = false;
  }
  snapshot = readLists();
  write(META_KEY, meta);
  saveQueue(queue);
  lastPull = Date.now();
  mergedFor = user.id;
  await flush();
}

function scheduleFlush() {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => run(flush), 400);
}

/* ---------- Setup ---------- */

// onChange runs after the account's changes are written into this browser,
// so the page can reload its lists and redraw.
export function setupTrackerSync({ onChange }) {
  onMerged = onChange;
  snapshot = readLists();
  onListsSaved(noteLocalChanges);
  onBackendChange(state => {
    if (state.user?.id && state.user.id !== mergedFor) run(pullAndMerge);
    if (!state.user) {
      mergedFor = null;
      showStatus();
    }
  });
  addEventListener('online', () => run(mergedFor ? flush : pullAndMerge));
  addEventListener('offline', () => showStatus());
  // Back to the tab after a while: pick up changes made on another device.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && backendState().user && Date.now() - lastPull > 60000) run(pullAndMerge);
  });
  // Another tab of this site changed the lists.
  addEventListener('storage', event => {
    if (['bt-stars', 'bt-tracker', 'bt-applications'].includes(event.key)) {
      snapshot = readLists();
      onMerged();
    }
  });
}

// For tests and the account menu: send now.
export const syncNow = () => run(mergedFor ? flush : pullAndMerge);
