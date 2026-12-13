// /api/admin: review queues and decisions. Admins only: the role is checked on
// the server for every request (profiles.role = 'admin').
//
//   GET  /api/admin?queue=claims|updates|openings|outcomes|events|suggestions|audit
//   POST /api/admin { queue, id, decision, note?, tipDecision? }
//
// Every decision is written to audit_log.

import { handler, readJson, send, query, HttpError } from './_lib/http.js';
import { requireAdmin, rateLimit, audit } from './_lib/guard.js';
import { select, update, eq } from './_lib/db.js';
import { validate } from './_lib/validate.js';
import { companyBySlug, siteDomain } from './_lib/site-data.js';
import { settings } from './_lib/env.js';

const QUEUES = {
  claims: { table: 'company_claims', columns: 'id,company_slug,work_email_domain,status,review_note,verified_at,created_at', decisions: ['approve', 'reject', 'revoke'] },
  updates: { table: 'company_updates', columns: 'id,company_slug,changes,status,review_note,reviewed_at,applied_at,applied_ref,created_at', decisions: ['approve', 'reject'] },
  openings: { table: 'intern_openings', columns: 'id,company_slug,open,roles,timing,paid,how_to_apply,valid_until,status,withdrawn_reason,created_at', decisions: ['withdraw'] },
  outcomes: { table: 'outcome_reports', columns: 'id,company_slug,outcome,month,contact_method,year_bucket,tip,tip_status,variant,word_count,follow_up,status,created_at', decisions: ['approve', 'reject'] },
  events: { table: 'events', columns: 'id,title,organiser,type,start_date,end_date,time,city,venue,online,cost,student_friendly,student_friendly_why,registration_url,source_url,notes,source,status,created_at', decisions: ['approve', 'reject'] },
  suggestions: { table: 'suggestions', columns: 'id,type,payload,status,reviewed_at,created_at', decisions: ['approve', 'reject'] },
};

const PENDING = { claims: 'pending', updates: 'pending', openings: 'live', outcomes: 'pending', events: 'pending', suggestions: 'pending' };

async function list(queue, which) {
  const { table, columns } = QUEUES[queue];
  const filters = which === 'open' ? { status: eq(PENDING[queue]) } : {};
  const rows = await select(table, columns, filters, { order: 'created_at.desc', limit: 200 });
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

const DECISION_SCHEMA = {
  queue: { type: 'enum', values: Object.keys(QUEUES), required: true },
  id: { type: 'text', max: 120, required: true },
  decision: { type: 'enum', values: ['approve', 'reject', 'revoke', 'withdraw'], required: true },
  tipDecision: { type: 'enum', values: ['approve', 'reject'] },
  note: { type: 'text', max: 300 },
};

async function decide(admin, body) {
  const { queue, id, decision, note, tipDecision } = validate(DECISION_SCHEMA, body);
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
  }
  const [saved] = await update(table, { id: eq(id) }, changes);
  await audit(admin.id, `${queue}.${decision}`, table, id, { note: note || undefined, tipDecision: tipDecision || undefined });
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
  send(res, 200, { ok: true, ...(await decide(admin, await readJson(req))) });
});

