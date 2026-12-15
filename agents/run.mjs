#!/usr/bin/env node
// The placement agents, in order: 1 → 2 → 3 → 4 → 5 → 6.
//
//   1  ATS collector       agents/detect-boards.mjs (weekly) + collect-ats.mjs
//   2  Careers pages       agents/collect-careers.mjs
//   3  Job boards          agents/collect-jobboards.mjs (Reed, Adzuna; discovery only)
//   4  Classify + verify   agents/verify.mjs (rules, optional model, dedupe, score)
//   5  Submissions         agents/submissions.mjs ("Seen it on LinkedIn?")
//   6  Expiry              agents/expire.mjs
//
// Usage:
//   node agents/run.mjs --dry-run          print adds / updates / expiries, write nothing
//   node agents/run.mjs                    the daily run (needs SUPABASE_URL, SUPABASE_SECRET_KEY)
//   options: --detect (re-detect boards now), --save-boards (write boards.json
//   in a dry run too), --limit N (first N employers when detecting), --only 1,2,4
//
// Settings: agents/config.json. Secrets come from the environment only.

import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createHttp } from './lib/http.mjs';
import { employers, employerIndex as makeIndex, PROGRAMMES } from './lib/sites.mjs';
import { supabaseStore, memoryStore, readOnlyStore, hasSupabase } from './lib/store.mjs';
import { createClassifier } from './lib/llm.mjs';
import { detectAll } from './detect-boards.mjs';
import { collectAts } from './collect-ats.mjs';
import { collectCareers } from './collect-careers.mjs';
import { collectJobBoards } from './collect-jobboards.mjs';
import { createVerifier } from './verify.mjs';
import { processSubmissions } from './submissions.mjs';
import { expirePostings } from './expire.mjs';
import { healthReport, reportIssue } from './lib/health.mjs';
import { snapshot } from './lib/snapshot.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const CACHE = join(HERE, '.cache');

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const option = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };

const readJson = (path, fallback) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; } };

export async function run({ dryRun = flag('--dry-run'), detect = flag('--detect'), saveBoards = flag('--save-boards'), limit = Number(option('--limit')) || 0, only = option('--only'), config = readJson(join(HERE, 'config.json')), fetchImpl, boardsData = null, cacheDir = CACHE, wait, employerList = null, programmes = PROGRAMMES, store: givenStore, log = console.log, env = process.env, now = new Date() } = {}) {
  const started = now.toISOString();
  const runId = `${started.slice(0, 10)}-${randomUUID().slice(0, 8)}`;
  const steps = new Set((only || '1,2,3,4,5,6').split(',').map(s => s.trim()));
  const lines = [];
  const say = text => { lines.push(text); log(text); };

  // Where postings live.
  let store = givenStore;
  if (!store) {
    if (hasSupabase()) store = dryRun ? readOnlyStore(supabaseStore()) : supabaseStore();
    else {
      if (!dryRun) say('No SUPABASE_URL / SUPABASE_SECRET_KEY: running as a dry run.');
      dryRun = true;
      store = memoryStore();
    }
  }
  const kill = config.enabled === false;
  const flagOn = await store.publishingEnabled().catch(() => true);
  const publishingEnabled = !kill && flagOn;
  say(`# Placement agents ${dryRun ? '(dry run)' : ''}\n\nRun ${runId}. Publishing ${publishingEnabled ? 'on' : `off (${kill ? 'config.enabled is false' : 'switched off on the admin page'}); everything goes to the queue`}.`);

  mkdirSync(cacheDir, { recursive: true });
  const state = readJson(join(cacheDir, 'state.json'), {});
  const http = createHttp({ config, fetchImpl, cacheFile: join(cacheDir, 'http.json'), log, wait });
  const agentRuns = [];
  const timeAgent = async (agent, fn) => {
    const before = JSON.parse(JSON.stringify(http.stats));
    const at = new Date().toISOString();
    const result = await fn();
    const sources = {};
    for (const [source, s] of Object.entries(http.stats)) {
      const b = before[source] || { requests: 0, errors: 0 };
      if (s.requests - b.requests || s.errors - b.errors) sources[source] = { requests: s.requests - b.requests, errors: s.errors - b.errors, blockedByRobots: s.blockedByRobots - (b.blockedByRobots || 0) };
    }
    agentRuns.push({ run_id: runId, agent, started_at: at, finished_at: new Date().toISOString(), sources, requests: Object.values(sources).reduce((n, s) => n + s.requests, 0), errors: Object.values(sources).reduce((n, s) => n + s.errors, 0), ...(result?.run || {}) });
    return result;
  };

  // 1. Boards: detect weekly (or when asked), then read every board.
  const boardsFile = join(HERE, 'boards.json');
  let boards = boardsData || readJson(boardsFile, null);
  const ageDays = boards ? (now - Date.parse(boards.generated)) / 86400000 : Infinity;
  const all = employerList || employers();
  const list = limit ? all.slice(0, limit) : all;
  if (steps.has('1') && !boardsData && (detect || !boards || ageDays >= config.schedule.detectBoardsEveryDays)) {
    say('\n## 1. Detecting job boards');
    boards = await timeAgent('detect-boards', async () => {
      const found = await detectAll({ http, config, list, log });
      return { ...found, run: { items_seen: list.length, items_new: found.boards.length, details: { boards: found.boards.length, employersWithBoard: new Set(found.boards.map(b => b.slug)).size, withoutBoard: found.none.length } } };
    });
    delete boards.run;
    if (!dryRun || saveBoards) writeFileSync(boardsFile, `${JSON.stringify(boards, null, 1)}\n`);
  }
  boards ||= { boards: [], none: list.map(e => ({ slug: e.slug, name: e.name, kind: e.kind, checked: [], reason: 'not checked yet', careersHub: e.careersHub })) };

  const empty = { candidates: [], index: new Map(), boardsOk: new Set(), checkByHand: [], pages: {} };
  say('\n## 1. Job boards (ATS)');
  const ats = steps.has('1') ? await timeAgent('ats', async () => { const r = await collectAts({ http, config, boards: boards.boards, log }); return { ...r, run: { items_seen: r.candidates.length, details: { failedBoards: r.failed } } }; }) : empty;
  say('\n## 2. Careers pages');
  const careers = steps.has('2') ? await timeAgent('careers', async () => { const r = await collectCareers({ http, config, none: boards.none, state, log }); return { ...r, run: { items_seen: r.candidates.length, details: { checkByHand: r.checkByHand } } }; }) : empty;
  say('\n## 3. Job boards (Reed, Adzuna)');
  const jobBoards = steps.has('3') ? await timeAgent('jobboards', async () => { const r = await collectJobBoards({ http, config, env, log }); return { ...r, run: { items_seen: r.candidates.length, notes: r.skipped.length ? `Skipped: ${r.skipped.join('; ')}` : null } }; }) : { candidates: [] };

  // 4. Classify, verify, dedupe, score.
  let rows = await store.postings();
  const results = [];
  const spent = await monthSpend(store, now);
  const classifier = createClassifier({ config, apiKey: env.ANTHROPIC_API_KEY, spentThisMonthUsd: spent, log });
  const verifier = createVerifier({ http, config, programmes, employerIndex: makeIndex(all), atsIndex: ats.index, careersPages: careers.pages, classifier, publishingEnabled, log, now: now.toISOString() });
  if (steps.has('4')) {
    say('\n## 4. Classify, verify, dedupe, score');
    await timeAgent('verify', async () => {
      const all = [...ats.candidates, ...careers.candidates, ...jobBoards.candidates].slice(0, config.caps.maxNewPerDay * 3);
      for (const candidate of all) {
        const outcome = await verifier.process(candidate, rows);
        if (outcome.row) {
          results.push(outcome);
          rows = applyLocal(rows, outcome.row);
        }
        if (outcome.replaced) { results.push({ action: 'update', row: outcome.replaced, note: 'replaced by employer copy' }); rows = applyLocal(rows, outcome.replaced); }
      }
      say(`  ${JSON.stringify(verifier.counts)}`);
      return { run: { items_seen: all.length, details: { counts: verifier.counts, llm: classifier.usage } } };
    });
  }

  // 5. Submissions.
  if (steps.has('5')) {
    say('\n## 5. "Seen it on LinkedIn?" submissions');
    await timeAgent('submissions', async () => {
      const { results: r, counts } = await processSubmissions({ rows, verifier, now: now.toISOString(), log });
      for (const outcome of r) { results.push(outcome); rows = applyLocal(rows, outcome.row); }
      return { run: { items_seen: counts.submissions, details: counts } };
    });
  }

  // 6. Expiry, last.
  if (steps.has('6')) {
    say('\n## 6. Expiry and freshness');
    await timeAgent('expire', async () => {
      const { results: r, counts } = await expirePostings({ rows, http, config, atsIndex: ats.index, boardsOk: ats.boardsOk, boards: boards.boards, now: now.toISOString(), log });
      for (const outcome of r) { results.push(outcome); rows = applyLocal(rows, outcome.row); }
      return { run: { items_seen: counts.checked, items_expired: counts.expired } };
    });
  }

  // Write (or, in a dry run, only print).
  const summary = summarise(results);
  if (!dryRun) {
    for (const outcome of results) await store.save(outcome.row);
  }
  for (const agentRun of agentRuns) {
    agentRun.items_new ??= summary.byAgent[agentRun.agent]?.new || 0;
    agentRun.items_updated ??= summary.byAgent[agentRun.agent]?.updated || 0;
    if (!dryRun) await store.logRun({ ...agentRun, notes: agentRun.notes || null, details: agentRun.details || {} }).catch(error => log(`  could not log run: ${error.message}`));
  }
  http.saveCache();
  // A dry run leaves no trace: the next real run sees the same pages as new.
  if (!dryRun) writeFileSync(join(cacheDir, 'state.json'), JSON.stringify(state));

  say('\n## Results');
  say(`New: ${summary.inserted.length} (auto-published ${summary.published.length}, queued ${summary.queued.length}, duplicates ${summary.duplicates.length}) · Updated: ${summary.updated.length} · Expired: ${summary.expired.length}`);
  for (const [label, items] of [['Would auto-publish', summary.published], ['Would queue', summary.queued], ['Would expire', summary.expired]]) {
    if (!items.length) continue;
    say(`\n### ${label}`);
    for (const row of items.slice(0, 60)) say(`- ${row.employer || row.before?.employer || ''}: ${row.title || row.before?.title || ''}${row.type ? ` (${row.type})` : ''}${row.confidence != null ? ` · ${row.confidence}` : ''}${row.closes_date ? ` · closes ${row.closes_date}` : ''}${row.source ? ` · ${row.source}` : ''}${row.why ? ` · ${row.why}` : ''}`);
    if (items.length > 60) say(`- … and ${items.length - 60} more`);
  }
  if (careers.checkByHand.length) {
    say(`\n### Check by hand (${careers.checkByHand.length})`);
    for (const item of careers.checkByHand.slice(0, 80)) say(`- ${item.name}: ${item.reason}${item.url ? ` (${item.url})` : ''}`);
  }
  if (boards.none.length) say(`\n${boards.none.length} employers have no detectable public job board (see agents/boards.json).`);
  if (classifier.enabled) say(`\nModel: ${classifier.usage.calls} calls, about $${classifier.usage.usd.toFixed(4)} today.`);

  // Health: one GitHub issue when a source keeps failing.
  const health = healthReport({ agentRuns, recent: await store.recentRuns(7).catch(() => []), config });
  if (health.problems.length) {
    say(`\n### Needs attention\n${health.problems.map(p => `- ${p}`).join('\n')}`);
    if (!dryRun) await reportIssue({ problems: health.problems, config, env, log });
  }

  // The static copy the site falls back on, and What's new reads.
  const snap = snapshot(rows, now);
  if (!dryRun) writeFileSync(join(ROOT, 'data/found-postings.json'), `${JSON.stringify(snap, null, 1)}\n`);
  else say(`\nThe site would list ${snap.postings.filter(p => p.status === 'live').length} live found postings.`);

  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  return { results, summary, boards, checkByHand: careers.checkByHand, agentRuns, rows, snapshot: snap, stats: http.stats, health };
}

function applyLocal(rows, row) {
  if (!row) return rows;
  const at = row.id ? rows.findIndex(r => r.id === row.id) : rows.findIndex(r => r.source === row.source && r.source_job_id === row.source_job_id);
  if (at >= 0) { const copy = rows.slice(); copy[at] = { ...rows[at], ...row }; return copy; }
  return [...rows, { id: row.id || `new-${rows.length + 1}`, ...row }];
}

const AGENT_OF = { ats: 'verify', careers: 'verify' };
function summarise(results) {
  const inserted = results.filter(r => r.action === 'insert').map(r => r.row);
  const updated = results.filter(r => r.action === 'update' && !String(r.note).startsWith('expired') && r.note !== 'seen again' && r.note !== 'still listed' && r.note !== 'page still live');
  const expired = results.filter(r => String(r.note).startsWith('expired')).map(r => ({ ...r.row, employer: r.before?.employer, title: r.before?.title, why: r.note }));
  const byStatus = status => results.filter(r => r.row?.status === status && r.action === 'insert').map(r => r.row);
  const queuedUpdates = results.filter(r => r.action === 'update' && r.row?.status === 'queued').map(r => ({ ...r.before, ...r.row }));
  return {
    inserted, updated, expired,
    published: [...byStatus('auto_published'), ...results.filter(r => r.action === 'update' && r.row?.status === 'auto_published' && r.before?.status !== 'auto_published').map(r => r.row)],
    queued: [...byStatus('queued'), ...queuedUpdates],
    duplicates: byStatus('duplicate'),
    byAgent: { verify: { new: inserted.length, updated: updated.length }, expire: { updated: expired.length } },
    AGENT_OF,
  };
}

async function monthSpend(store, now) {
  const runs = await store.recentRuns(31).catch(() => []);
  const month = now.toISOString().slice(0, 7);
  return runs.filter(r => String(r.started_at).startsWith(month)).reduce((sum, r) => sum + (r.details?.llm?.usd || 0), 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run().catch(error => { console.error(error); process.exit(1); });
}
