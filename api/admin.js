// /api/admin: review queues and decisions. Admins only: the role is checked on
// the server for every request (profiles.role = 'admin').
//
//   GET  /api/admin?queue=claims|updates|openings|outcomes|events|suggestions|discovered|audit
//   GET  /api/admin?queue=agents   run history, source health, "check by hand", the kill switch
//   POST /api/admin { queue, id, decision, note?, tipDecision?, programmeId? }
//   POST /api/admin { queue: 'agents', decision: 'publishing', value: true|false }
//
// Every decision is written to audit_log.

import { handler, readJson, send, query, HttpError } from './_lib/http.js';
import { requireAdmin, rateLimit, audit } from './_lib/guard.js';
import { select, update, eq } from './_lib/db.js';
import { validate } from './_lib/validate.js';
import { companyBySlug, siteDomain, PROGRAMME_IDS, PROGRAMMES } from './_lib/site-data.js';
import { settings } from './_lib/env.js';

const QUEUES = {
  claims: { table: 'company_claims', columns: 'id,company_slug,work_email_domain,status,review_note,verified_at,created_at', decisions: ['approve', 'reject', 'revoke'] },
  updates: { table: 'company_updates', columns: 'id,company_slug,changes,status,review_note,reviewed_at,applied_at,applied_ref,created_at', decisions: ['approve', 'reject'] },
  openings: { table: 'intern_openings', columns: 'id,company_slug,open,roles,timing,paid,how_to_apply,valid_until,status,withdrawn_reason,created_at', decisions: ['withdraw'] },
  outcomes: { table: 'outcome_reports', columns: 'id,company_slug,outcome,month,contact_method,year_bucket,tip,tip_status,variant,word_count,follow_up,status,created_at', decisions: ['approve', 'reject'] },
  events: { table: 'events', columns: 'id,title,organiser,type,start_date,end_date,time,city,venue,online,cost,student_friendly,student_friendly_why,registration_url,source_url,notes,source,status,created_at', decisions: ['approve', 'reject'] },
  suggestions: { table: 'suggestions', columns: 'id,type,payload,status,reviewed_at,created_at', decisions: ['approve', 'reject'] },
  // What the placement agents found but didn't publish (and, with show=all,
  // what they did). "merge" attaches a posting to a programme in programmes.js.
  discovered: { table: 'discovered_postings', columns: 'id,source,employer,company_slug,title,type,function,locations,start_date,duration,opens_date,closes_date,pay,eligibility_summary,apply_url,source_url,submitted_url,employer_confirmed,confidence,confidence_reasons,status,programme_id,review_note,first_seen,last_checked', decisions: ['approve', 'reject', 'merge', 'expire'], order: 'first_seen.desc' },
};

const PENDING = { claims: 'pending', updates: 'pending', openings: 'live', outcomes: 'pending', events: 'pending', suggestions: 'pending', discovered: 'queued' };

async function list(queue, which) {
  const { table, columns } = QUEUES[queue];
  const filters = which === 'open' ? { status: eq(PENDING[queue]) } : {};
  const rows = await select(table, columns, filters, { order: QUEUES[queue].order || 'created_at.desc', limit: 200 });
  if (queue === 'claims') {
    // Show the company's confirmed website domain next to the claimed email domain.
    for (const row of rows) {
      const company = companyBySlug(row.company_slug);
      row.company_name = company?.name || '';
      row.website_domain = siteDomain(company?.website || '');
    }
  } else {
    for (const row of rows) if (row.company_slug) row.company_name = companyBySlug(row.company_slug)?.name || '';
  }
  if (queue === 'discovered') {
    // The programmes a posting could be merged into: that employer's first.
    for (const row of rows) {
      row.programmes = PROGRAMMES.filter(programme => programme.companySlug === row.company_slug).map(programme => ({ id: programme.id, name: programme.programmeName, cycle: programme.cycle }));
    }
  }
  return rows;
}

// Asks GitHub to run the "apply company updates" workflow now, if a token is set.
async function dispatchUpdates() {
  const s = settings();
  if (!s.githubDispatchToken) return false;
  try {
    const response = await fetch(`https://api.github.com/repos/${s.githubRepo}/dispatches`, {
      method: 'POST',
      headers: { authorization: `Bearer ${s.githubDispatchToken}`, accept: 'application/vnd.github+json', 'user-agent': 'uk-biotech-tracker' },
      body: JSON.stringify({ event_type: 'company-updates-approved' }),
      signal: AbortSignal.timeout(8000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// The placement agents at a glance: the last 14 days of runs, each source's
// requests and errors, the latest "check by hand" list and the kill switch.
async function agentsOverview() {
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const [runs, flags] = await Promise.all([
    select('agent_runs', 'id,run_id,agent,started_at,finished_at,items_seen,items_new,items_updated,items_expired,errors,requests,sources,details,notes', { started_at: `gte.${since}` }, { order: 'started_at.desc', limit: 300 }),
    select('agent_flags', 'key,value,updated_at', {}),
  ]);
  const sources = {};
  for (const run of runs) {
    for (const [source, s] of Object.entries(run.sources || {})) {
      const day = String(run.started_at).slice(0, 10);
      const entry = (sources[source] ||= { requests: 0, errors: 0, days: {} });
      entry.requests += s.requests || 0;
      entry.errors += s.errors || 0;
      const d = (entry.days[day] ||= { requests: 0, errors: 0 });
      d.requests += s.requests || 0;
      d.errors += s.errors || 0;
    }
  }
  const latestCareers = runs.find(run => run.agent === 'careers');
  return {
    publishingEnabled: flags.find(flag => flag.key === 'publishing_enabled')?.value !== false,
    runs: runs.map(({ details, ...run }) => ({ ...run, counts: details?.counts || null, llm: details?.llm || null })),
    sources,
    checkByHand: latestCareers?.details?.checkByHand || [],
    checkByHandAt: latestCareers?.started_at || null,
  };
}

async function setPublishing(admin, body) {
  const { value } = validate({ queue: { type: 'enum', values: ['agents'], required: true }, decision: { type: 'enum', values: ['publishing'], required: true }, value: { type: 'bool', required: true } }, body);
  await update('agent_flags', { key: eq('publishing_enabled') }, { value: Boolean(value), updated_at: new Date().toISOString(), updated_by: admin.id });
  await audit(admin.id, `agents.publishing.${value ? 'on' : 'off'}`, 'agent_flags', 'publishing_enabled', {});
  return { publishingEnabled: Boolean(value) };
}

const DECISION_SCHEMA = {
  queue: { type: 'enum', values: Object.keys(QUEUES), required: true },
  id: { type: 'text', max: 120, required: true },
  decision: { type: 'enum', values: ['approve', 'reject', 'revoke', 'withdraw', 'merge', 'expire'], required: true },
  programmeId: { type: 'slug' },
  tipDecision: { type: 'enum', values: ['approve', 'reject'] },
  note: { type: 'text', max: 300 },
};

async function decide(admin, body) {
  const { queue, id, decision, note, tipDecision, programmeId } = validate(DECISION_SCHEMA, body);
  const { table, decisions } = QUEUES[queue];
  if (!decisions.includes(decision)) throw new HttpError(422, `You can't ${decision} in this queue.`);
  const now = new Date().toISOString();
  const [row] = await select(table, '*', { id: eq(id) });
  if (!row) throw new HttpError(404, 'Not found. It may have been deleted.');
  let changes;
  let extra = {};

  switch (queue) {
    case 'claims':
      changes = {
        approve: { status: 'verified', verified_at: now, review_note: note || null },
        reject: { status: 'rejected', review_note: note || null },
        revoke: { status: 'revoked', review_note: note || null },
      }[decision];
      if (decision === 'approve') {
        // The claimant becomes a founder (admins stay admins).
        await update('profiles', { id: eq(row.user_id), role: 'eq.student' }, { role: 'founder' });
      }
      if (decision === 'revoke') {
        await update('intern_openings', { claim_id: eq(id), status: 'eq.live' }, { status: 'withdrawn', withdrawn_reason: 'Claim revoked by an admin' });
      }
      break;
    case 'updates':
      changes = { status: decision === 'approve' ? 'approved' : 'rejected', reviewed_by: admin.id, reviewed_at: now, review_note: note || null };
      break;
    case 'openings':
      changes = { status: 'withdrawn', withdrawn_reason: note || 'Withdrawn by an admin' };
      break;
    case 'outcomes':
      changes = { status: decision === 'approve' ? 'approved' : 'rejected', reviewed_at: now };
      if (row.tip) changes.tip_status = decision === 'reject' ? 'rejected' : (tipDecision === 'approve' ? 'approved' : 'rejected');
      break;
    case 'events':
      changes = { status: decision === 'approve' ? 'published' : 'rejected' };
      break;
    case 'suggestions':
      changes = { status: decision === 'approve' ? 'approved' : 'rejected', reviewed_by: admin.id, reviewed_at: now };
      break;
    case 'discovered':
      if (decision === 'approve') {
        if (!row.apply_url && !row.source_url) throw new HttpError(422, "This posting has no employer link yet. Find it on the employer's site first.");
        changes = { status: 'approved', published_at: row.published_at || now, review_note: note || null };
      } else if (decision === 'merge') {
        if (!programmeId || !PROGRAMME_IDS.has(programmeId)) throw new HttpError(422, 'Pick a programme to merge into.');
        changes = { status: 'approved', programme_id: programmeId, published_at: row.published_at || now, review_note: note || `Merged into ${programmeId}` };
      } else if (decision === 'expire') {
        changes = { status: 'expired', expired_at: now, review_note: note || 'Expired by an admin' };
      } else {
        changes = { status: 'rejected', review_note: note || null };
      }
      break;
  }
  const [saved] = await update(table, { id: eq(id) }, changes);
  await audit(admin.id, `${queue}.${decision}`, table, id, { note: note || undefined, tipDecision: tipDecision || undefined, programmeId: programmeId || undefined });
  if (queue === 'updates' && decision === 'approve') extra.dispatched = await dispatchUpdates();
  return { row: saved, ...extra };
}

export default handler(['GET', 'POST'], async (req, res) => {
  const admin = await requireAdmin(req);
  await rateLimit(req, 'admin', admin);
  if (req.method === 'GET') {
    const params = query(req);
    const queue = params.get('queue');
    if (queue === 'audit') {
      const rows = await select('audit_log', 'id,at,actor,action,target_table,target_id,details', {}, { order: 'at.desc', limit: 200 });
      send(res, 200, { rows });
      return;
    }
    if (queue === 'agents') {
      send(res, 200, await agentsOverview());
      return;
    }
    if (queue === 'counts') {
      const counts = {};
      for (const name of Object.keys(QUEUES)) {
        const { total } = await select(QUEUES[name].table, 'id', { status: eq(PENDING[name]) }, { count: true, limit: 1 });
        counts[name] = total;
      }
      send(res, 200, { counts });
      return;
    }
    if (!Object.hasOwn(QUEUES, queue || '')) throw new HttpError(400, 'Unknown queue.');
    send(res, 200, { rows: await list(queue, params.get('show') === 'all' ? 'all' : 'open') });
    return;
  }
  const body = await readJson(req);
  if (body?.queue === 'agents') {
    send(res, 200, { ok: true, ...(await setPublishing(admin, body)) });
    return;
  }
  send(res, 200, { ok: true, ...(await decide(admin, body)) });
});

