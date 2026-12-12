// /api/updates: for the "Apply company updates" GitHub Action only. It holds
// UPDATES_TOKEN as a repository secret; the database key stays in Vercel.
//   GET  -> approved corrections not yet in a pull request
//   POST { ids: [...], ref: "https://github.com/.../pull/12" } -> marks them applied

import { handler, readJson, send, bearer, HttpError } from './_lib/http.js';
import { settings } from './_lib/env.js';
import { select, update, inList } from './_lib/db.js';
import { audit, sameSecret } from './_lib/guard.js';
import { cleanUrl } from './_lib/validate.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export default handler(['GET', 'POST'], async (req, res) => {
  if (!sameSecret(bearer(req), settings().updatesToken)) throw new HttpError(401, 'Not allowed.');
  if (req.method === 'GET') {
    const rows = await select('company_updates', 'id,company_slug,changes,reviewed_at', { status: 'eq.approved', applied_at: 'is.null' }, { order: 'reviewed_at.asc', limit: 100 });
    send(res, 200, { updates: rows });
    return;
  }
  const body = await readJson(req);
  const ids = Array.isArray(body?.ids) ? body.ids.filter(id => typeof id === 'string' && UUID.test(id)).slice(0, 100) : [];
  const ref = typeof body?.ref === 'string' ? cleanUrl(body.ref) : null;
  if (!ids.length || !ref) throw new HttpError(400, 'Send ids and the pull request link.');
  const rows = await update('company_updates', { id: inList(ids), status: 'eq.approved' }, { applied_at: new Date().toISOString(), applied_ref: ref });
  await audit(null, 'updates.applied', 'company_updates', null, { ids, ref });
  send(res, 200, { ok: true, marked: rows.length });
});
