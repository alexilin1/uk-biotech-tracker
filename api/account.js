// /api/account: your own data.
//   GET    /api/account          -> everything stored about you, as JSON ("Download my data")
//   DELETE /api/account { confirm: "delete my account" }
//                                 -> deletes your account and everything linked to it
//
// Outcome reports are stored under a salted hash of your user id, not the id,
// so they're found here by recomputing that hash.

import { handler, readJson, send, HttpError } from './_lib/http.js';
import { requireUser, rateLimit, saltedHash, audit } from './_lib/guard.js';
import { select, remove, deleteAuthUser, eq, inList } from './_lib/db.js';

export async function collectUserData(user) {
  const reporter = saltedHash('reporter', user.id);
  const [profile] = await select('profiles', 'role,display_name,created_at', { id: eq(user.id) });
  const [prefs] = await select('student_prefs', 'answers,updated_at', { user_id: eq(user.id) });
  const tracker = await select('tracker_items', 'item_type,item_id,status,starred,status_changed_at,note,created_at,updated_at', { user_id: eq(user.id) }, { order: 'item_type.asc,item_id.asc' });
  const claims = await select('company_claims', 'id,company_slug,work_email_domain,status,review_note,verified_at,created_at', { user_id: eq(user.id) });
  const claimIds = claims.map(claim => claim.id);
  const updates = claimIds.length ? await select('company_updates', 'company_slug,changes,status,review_note,reviewed_at,applied_ref,created_at', { claim_id: inList(claimIds) }) : [];
  const openings = claimIds.length ? await select('intern_openings', 'company_slug,open,roles,timing,paid,how_to_apply,valid_until,status,created_at', { claim_id: inList(claimIds) }) : [];
  const outcomeReports = await select('outcome_reports', 'id,company_slug,outcome,month,contact_method,year_bucket,tip,tip_status,status,created_at', { reporter_hash: eq(reporter) });
  const suggestions = await select('suggestions', 'type,payload,status,created_at', { submitted_by: eq(user.id) });
  const events = await select('events', 'id,title,status,created_at', { submitted_by: eq(user.id) });
  return {
    exportedAt: new Date().toISOString(),
    account: { email: user.email, ...profile },
    forYouAnswers: prefs || null,
    tracker,
    companyClaims: claims.map(({ id, ...rest }) => rest),
    companyUpdates: updates,
    internOpenings: openings,
    outcomeReports,
    suggestions,
    suggestedEvents: events,
    note: 'Email digest subscriptions are kept apart from accounts: use the unsubscribe link in any digest email to remove your address.',
  };
}

export default handler(['GET', 'DELETE'], async (req, res) => {
  const user = await requireUser(req);
  await rateLimit(req, 'account', user);
  if (req.method === 'GET') {
    send(res, 200, await collectUserData(user), { 'content-disposition': 'attachment; filename="uk-biotech-tracker-my-data.json"' });
    return;
  }
  const body = await readJson(req);
  if (body?.confirm !== 'delete my account') throw new HttpError(400, 'Type "delete my account" to confirm.');
  // Reports are keyed by the hash, so they don't go with the account automatically.
  await remove('outcome_reports', { reporter_hash: eq(saltedHash('reporter', user.id)) });
  await remove('suggestions', { submitted_by: eq(user.id), status: 'eq.pending' });
  await remove('events', { submitted_by: eq(user.id), status: 'eq.pending' });
  // Deleting the Auth user removes the profile, quiz answers, tracker, claims,
  // corrections and openings with it (on delete cascade).
  await deleteAuthUser(user.id);
  await audit(null, 'account.deleted', 'profiles', null, {});
  send(res, 200, { ok: true, deleted: true });
});
