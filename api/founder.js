// /api/founder: "Is this your company?" for founders, signed in with their work email.
//
//   GET  /api/founder                     your claims, corrections and "open to interns" answers
//   POST { action: 'claim', companySlug }  claim a company (verified at once only when the
//                                          email domain is the company's confirmed website domain)
//   POST { action: 'correction', companySlug, changes: [{ field, to, sourceUrl }] }
//                                          propose corrections; an admin reviews, then a pull request
//   POST { action: 'opening', companySlug, open, roles, timing, paid, howToApply, validUntil }
//                                          "open to interns": live at once, logged, withdrawable
//   POST { action: 'end-opening', companySlug }
//
// Every write needs a verified claim for that company (except the claim itself)
// and is written to audit_log.

import { handler, readJson, send, HttpError } from './_lib/http.js';
import { requireUser, rateLimit, audit } from './_lib/guard.js';
import { select, insert, update, eq, inList } from './_lib/db.js';
import { validate } from './_lib/validate.js';
import { COMPANIES, COMPANY_SLUGS, companyBySlug } from './_lib/site-data.js';
import { claimDecision, emailDomain, latestValidUntil } from './_lib/claims.js';
import { FOUNDER_FIELDS } from '../company-fields.js';

const LIMITS = { user: 30, ip: 60 };
const ROLES = ['lab', 'data', 'business', 'other'];
const MAX_CHANGES = 8;

const SCHEMAS = {
  claim: { action: { type: 'enum', values: ['claim'] }, companySlug: { type: 'slug', required: true } },
  correction: {
    action: { type: 'enum', values: ['correction'] },
    companySlug: { type: 'slug', required: true },
  },
  opening: {
    action: { type: 'enum', values: ['opening'] },
    companySlug: { type: 'slug', required: true },
    open: { type: 'bool', required: true },
    roles: { type: 'list', values: ROLES },
    timing: { type: 'text', max: 200 },
    paid: { type: 'bool' },
    howToApply: { type: 'text', max: 300, allowLinks: true },
    validUntil: { type: 'date', required: true },
  },
  'end-opening': { action: { type: 'enum', values: ['end-opening'] }, companySlug: { type: 'slug', required: true } },
};

const CHANGE_SCHEMA = field => ({
  field: { type: 'enum', values: Object.keys(FOUNDER_FIELDS), required: true },
  to: FOUNDER_FIELDS[field]?.url ? { type: 'url', required: true } : { type: 'text', max: FOUNDER_FIELDS[field]?.max || 200, required: true },
  sourceUrl: { type: 'url', required: true },
});

const knownCompany = slug => {
  if (!COMPANY_SLUGS.has(slug)) throw new HttpError(422, 'Please check the form.', { fields: { companySlug: 'Not a company on this site.' } });
  return companyBySlug(slug);
};

async function verifiedClaim(user, slug) {
  const [claim] = await select('company_claims', 'id,status', { company_slug: eq(slug), user_id: eq(user.id) });
  if (claim?.status !== 'verified') throw new HttpError(403, 'Only a verified founder of this company can do that.', { code: 'not_verified' });
  return claim;
}

async function mine(user) {
  const claims = await select('company_claims', 'id,company_slug,work_email_domain,status,review_note,verified_at,created_at', { user_id: eq(user.id) }, { order: 'created_at.desc' });
  const ids = claims.map(claim => claim.id);
  const [updates, openings] = ids.length ? await Promise.all([
    select('company_updates', 'id,claim_id,company_slug,changes,status,review_note,reviewed_at,applied_ref,created_at', { claim_id: inList(ids) }, { order: 'created_at.desc', limit: 50 }),
    select('intern_openings', 'id,claim_id,company_slug,open,roles,timing,paid,how_to_apply,valid_until,status,withdrawn_reason,created_at', { claim_id: inList(ids) }, { order: 'created_at.desc', limit: 50 }),
  ]) : [[], []];
  const strip = ({ id, claim_id: claimId, ...rest }) => rest;
  return {
    email: user.email,
    emailDomain: emailDomain(user.email),
    claims: claims.map(({ id, ...rest }) => ({ ...rest, company_name: companyBySlug(rest.company_slug)?.name || rest.company_slug })),
    updates: updates.map(strip),
    openings: openings.map(strip),
  };
}

async function claim(user, values) {
  const company = knownCompany(values.companySlug);
  const [existing] = await select('company_claims', 'id,status,review_note', { company_slug: eq(company.slug), user_id: eq(user.id) });
  if (existing) return { status: existing.status, note: existing.review_note, existing: true };
  const decision = claimDecision(user.email, company, COMPANIES);
  const now = new Date().toISOString();
  const [row] = await insert('company_claims', {
    company_slug: company.slug, user_id: user.id, work_email_domain: emailDomain(user.email),
    status: decision.status, review_note: decision.note, verified_at: decision.status === 'verified' ? now : null,
  });
  if (decision.status === 'verified') await update('profiles', { id: eq(user.id), role: 'eq.student' }, { role: 'founder' });
  await audit(user.id, decision.status === 'verified' ? 'claims.auto_verify' : 'claims.create', 'company_claims', row.id, { company: company.slug });
  return { status: decision.status, note: decision.note };
}

async function correction(user, values, body) {
  const company = knownCompany(values.companySlug);
  const claimRow = await verifiedClaim(user, company.slug);
  if (!Array.isArray(body.changes) || !body.changes.length || body.changes.length > MAX_CHANGES) {
    throw new HttpError(422, 'Please check the form.', { fields: { changes: `Send between 1 and ${MAX_CHANGES} changes.` } });
  }
  const changes = [];
  const fields = {};
  body.changes.forEach((change, index) => {
    try {
      const clean = validate(CHANGE_SCHEMA(change?.field), change);
      if (changes.some(other => other.field === clean.field)) throw new HttpError(422, 'Please check the form.', { fields: { field: 'Each field once.' } });
      if (clean.field === 'roundDate' && !/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(clean.to)) throw new HttpError(422, 'Please check the form.', { fields: { to: 'Use YYYY-MM.' } });
      if (clean.field === 'founded' && !/^(19|20)\d{2}$/.test(clean.to)) throw new HttpError(422, 'Please check the form.', { fields: { to: 'Use a year like 2021.' } });
      changes.push({ field: clean.field, from: String(company[clean.field] ?? ''), to: clean.to, sourceUrl: clean.sourceUrl });
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      for (const [key, message] of Object.entries(error.extra?.fields || { _: error.message })) fields[`changes.${index}.${key}`] = message;
    }
  });
  if (Object.keys(fields).length) throw new HttpError(422, 'Please check the form.', { fields });
  const unchanged = changes.filter(change => change.from === change.to);
  if (unchanged.length === changes.length) throw new HttpError(422, 'Nothing to change: the new values are the same as the current ones.');
  const [row] = await insert('company_updates', { company_slug: company.slug, claim_id: claimRow.id, changes: changes.filter(change => change.from !== change.to) });
  await audit(user.id, 'updates.create', 'company_updates', row.id, { company: company.slug, fields: changes.map(change => change.field) });
  return { id: row.id, status: 'pending' };
}

async function opening(user, values) {
  const company = knownCompany(values.companySlug);
  const claimRow = await verifiedClaim(user, company.slug);
  const today = new Date().toISOString().slice(0, 10);
  const latest = latestValidUntil();
  if (values.validUntil < today || values.validUntil > latest) {
    throw new HttpError(422, 'Please check the form.', { fields: { validUntil: `Pick a date between today and ${latest} (6 months at most).` } });
  }
  if (values.open && !(values.roles || []).length) throw new HttpError(422, 'Please check the form.', { fields: { roles: 'Pick at least one kind of role.' } });
  // One answer per company at a time: a new one replaces the last.
  await update('intern_openings', { company_slug: eq(company.slug), status: 'eq.live' }, { status: 'expired', withdrawn_reason: 'Replaced by a newer answer' });
  const [row] = await insert('intern_openings', {
    company_slug: company.slug, claim_id: claimRow.id, open: values.open, roles: values.open ? values.roles || [] : [],
    timing: values.open ? values.timing || '' : '', paid: values.open ? values.paid ?? null : null,
    how_to_apply: values.open ? values.howToApply || '' : '', valid_until: values.validUntil, status: 'live',
  });
  await audit(user.id, 'openings.set', 'intern_openings', row.id, { company: company.slug, open: values.open, validUntil: values.validUntil });
  return { id: row.id, status: 'live' };
}

async function endOpening(user, values) {
  const company = knownCompany(values.companySlug);
  const claimRow = await verifiedClaim(user, company.slug);
  const rows = await update('intern_openings', { claim_id: eq(claimRow.id), status: 'eq.live' }, { status: 'withdrawn', withdrawn_reason: 'Ended by the founder' });
  await audit(user.id, 'openings.end', 'intern_openings', null, { company: company.slug, ended: rows.length });
  return { ended: rows.length };
}

const ACTIONS = { claim, correction, opening, 'end-opening': endOpening };

export default handler(['GET', 'POST'], async (req, res) => {
  const user = await requireUser(req);
  await rateLimit(req, 'founder', user, LIMITS);
  if (req.method === 'GET') {
    send(res, 200, await mine(user));
    return;
  }
  const body = await readJson(req);
  const action = body?.action;
  if (typeof action !== 'string' || !Object.hasOwn(ACTIONS, action)) throw new HttpError(400, 'Unknown action.');
  // The changes list is checked item by item in correction().
  const { changes, ...rest } = body && typeof body === 'object' ? body : {};
  const values = validate(SCHEMAS[action], action === 'correction' ? rest : body);
  send(res, 200, { ok: true, ...(await ACTIONS[action](user, values, body)) });
});
