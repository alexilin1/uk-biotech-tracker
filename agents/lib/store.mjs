// Where the agents keep postings and run logs.
//
// supabaseStore(): the real database, through the REST API with the secret
//   key (SUPABASE_URL and SUPABASE_SECRET_KEY, GitHub Actions secrets).
// memoryStore(): for --dry-run and tests. Reads can be seeded; every write is
//   recorded in `ops` and printed, nothing leaves the machine.
//
// Postings are kept in the database's column names (snake_case).

import { select, insert, update, eq } from '../../api/_lib/db.js';
import { settings } from '../../api/_lib/env.js';

export const POSTING_COLUMNS = ['source', 'source_job_id', 'employer', 'company_slug', 'title', 'type', 'function', 'locations', 'start_date', 'duration', 'opens_date', 'closes_date', 'pay', 'eligibility_summary', 'apply_url', 'source_url', 'submitted_url', 'employer_confirmed', 'confidence', 'confidence_reasons', 'status', 'programme_id', 'review_note', 'first_seen', 'last_seen', 'last_checked', 'published_at', 'expired_at', 'content_hash'];

const only = row => Object.fromEntries(Object.entries(row).filter(([key]) => POSTING_COLUMNS.includes(key) || key === 'id'));

export const hasSupabase = () => Boolean(settings().supabaseUrl && settings().secretKey);

export function supabaseStore() {
  return {
    kind: 'supabase',
    async postings() {
      const rows = [];
      for (let offset = 0; ; offset += 1000) {
        const page = await select('discovered_postings', '*', { offset: String(offset) }, { order: 'first_seen.asc', limit: 1000 });
        rows.push(...page);
        if (page.length < 1000) return rows;
      }
    },
    async save(row) {
      if (row.id) {
        const { id, ...rest } = only(row);
        const [saved] = await update('discovered_postings', { id: eq(id) }, rest);
        return saved;
      }
      const [saved] = await insert('discovered_postings', only(row), { upsert: true, onConflict: 'source,source_job_id' });
      return saved;
    },
    async publishingEnabled() {
      const rows = await select('agent_flags', 'value', { key: 'eq.publishing_enabled' });
      return rows[0]?.value !== false;
    },
    async logRun(run) {
      await insert('agent_runs', run);
    },
    async recentRuns(days = 7) {
      const since = new Date(Date.now() - days * 86400000).toISOString();
      return select('agent_runs', 'agent,started_at,errors,requests,sources,details', { started_at: `gte.${since}` }, { order: 'started_at.desc', limit: 500 });
    },
  };
}

export function memoryStore({ postings = [], publishing = true, runs = [] } = {}) {
  const rows = postings.map(row => ({ ...row }));
  const ops = [];
  let next = 1;
  return {
    kind: 'memory',
    ops,
    rows,
    async postings() { return rows.map(row => ({ ...row })); },
    async save(row) {
      const clean = only(row);
      if (clean.id) {
        const at = rows.findIndex(existing => existing.id === clean.id);
        const before = at >= 0 ? rows[at] : null;
        const merged = { ...(before || {}), ...clean };
        if (at >= 0) rows[at] = merged; else rows.push(merged);
        ops.push({ op: 'update', row: merged, before });
        return merged;
      }
      const existing = rows.find(r => r.source === clean.source && r.source_job_id === clean.source_job_id);
      if (existing) { Object.assign(existing, clean); ops.push({ op: 'update', row: existing }); return existing; }
      const created = { id: `dry-${next++}`, ...clean };
      rows.push(created);
      ops.push({ op: 'insert', row: created });
      return created;
    },
    async publishingEnabled() { return publishing; },
    async logRun(run) { runs.push(run); ops.push({ op: 'run', row: run }); },
    async recentRuns() { return runs; },
  };
}

// A store that reads from Supabase but never writes (a dry run against the
// real data). Writes are recorded like memoryStore.
export function readOnlyStore(real) {
  let memory = null;
  return {
    kind: 'read-only',
    get ops() { return memory?.ops || []; },
    async postings() {
      if (!memory) memory = memoryStore({ postings: await real.postings(), publishing: await real.publishingEnabled() });
      return memory.postings();
    },
    async save(row) { if (!memory) await this.postings(); return memory.save(row); },
    async publishingEnabled() { return real.publishingEnabled(); },
    async logRun(run) { if (!memory) await this.postings(); return memory.logRun(run); },
    async recentRuns(days) { return real.recentRuns(days); },
  };
}
