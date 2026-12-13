// /api/reports: outcome reports ("what happened when you wrote to them").
// Signed-in students only. Reports are stored under a salted hash of the user
// id (never the id), shown only as anonymous counts once a company has 3
// approved reports, and the reporter can delete them at any time.
//
//   GET    /api/reports[?company=slug]   your own reports
//   POST   { companySlug, outcome, month, contactMethod, yearBucket, tip?,
//            variant?, wordCount?, followUp? }   (the last three only if the student opts in)
//   DELETE { id }                        delete one of your reports

import { handler, readJson, send, query, HttpError } from './_lib/http.js';
import { requireUser, rateLimit, audit, saltedHash } from './_lib/guard.js';
import { select, insert, remove, eq } from './_lib/db.js';
import { validate } from './_lib/validate.js';
import { COMPANY_SLUGS } from './_lib/site-data.js';
import { OUTCOMES, CONTACT_METHODS, YEAR_BUCKETS, reportMonths } from '../outcomes-model.js';
import { VARIANTS, FOLLOW_UPS } from '../outreach-rules.js';

const LIMITS = { user: 10, ip: 30 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const COLUMNS = 'id,company_slug,outcome,month,contact_method,year_bucket,tip,tip_status,variant,word_count,follow_up,status,created_at';

const SCHEMA = {
  companySlug: { type: 'slug', required: true },
  outcome: { type: 'enum', values: OUTCOMES.map(item => item.key), required: true },
  month: { type: 'month', required: true },
  contactMethod: { type: 'enum', values: CONTACT_METHODS.map(item => item.key), required: true },
  yearBucket: { type: 'enum', values: YEAR_BUCKETS.map(item => item.key), required: true },
  tip: { type: 'text', max: 140 },
  // How the email was written, shared only if the student ticks the box.
  variant: { type: 'enum', values: Object.keys(VARIANTS) },
  wordCount: { type: 'int', min: 1, max: 1000 },
  followUp: { type: 'int', min: 0, max: FOLLOW_UPS.max },
};

const invalid = fields => new HttpError(422, 'Please check the form.', { fields });

export default handler(['GET', 'POST', 'DELETE'], async (req, res) => {
  const user = await requireUser(req);
  const reporter = saltedHash('reporter', user.id);

  if (req.method === 'GET') {
    await rateLimit(req, 'read', user);
    const company = query(req).get('company');
    const filters = { reporter_hash: eq(reporter) };
    if (company && COMPANY_SLUGS.has(company)) filters.company_slug = eq(company);
    send(res, 200, { reports: await select('outcome_reports', COLUMNS, filters, { order: 'created_at.desc', limit: 200 }) });
    return;
  }

  await rateLimit(req, 'report', user, LIMITS);
  const body = await readJson(req);

  if (req.method === 'DELETE') {
    const id = typeof body?.id === 'string' && UUID.test(body.id) ? body.id : null;
    if (!id) throw new HttpError(400, 'Send the id of the report to delete.');
    const deleted = await remove('outcome_reports', { id: eq(id), reporter_hash: eq(reporter) });
    if (!deleted?.length) throw new HttpError(404, 'Not found. It may already be deleted.');
    send(res, 200, { ok: true, deleted: true });
    return;
  }

  const values = validate(SCHEMA, body);
  if (!COMPANY_SLUGS.has(values.companySlug)) throw invalid({ companySlug: 'Not a company on this site.' });
  if (!reportMonths().includes(values.month)) throw invalid({ month: 'Pick a month in the last two years.' });
  // One report per company and month from each student, so nobody can stack the counts.
  const [existing] = await select('outcome_reports', 'id', { reporter_hash: eq(reporter), company_slug: eq(values.companySlug), month: eq(values.month) });
  if (existing) throw new HttpError(409, 'You’ve already reported this company for that month. Delete that report first to change it.', { code: 'duplicate' });
  const report = {
    company_slug: values.companySlug, outcome: values.outcome, month: values.month,
    contact_method: values.contactMethod, year_bucket: values.yearBucket,
    tip: values.tip || null, tip_status: values.tip ? 'pending' : null, status: 'pending', reporter_hash: reporter,
  };
  const extras = { variant: values.variant ?? null, word_count: values.wordCount ?? null, follow_up: values.followUp ?? null };
  let row;
  try {
    [row] = await insert('outcome_reports', { ...report, ...extras });
  } catch (error) {
    // A database without migration 20261214000000_outreach_reports.sql: keep the report, drop the extras.
    if (!/variant|word_count|follow_up/.test(`${error.detail?.message || ''}`)) throw error;
    [row] = await insert('outcome_reports', report);
  }
  // Logged without the reporter, like the report itself.
  await audit(null, 'outcomes.create', 'outcome_reports', row.id, { company: values.companySlug });
  send(res, 201, { ok: true, id: row.id, status: 'pending' });
});
