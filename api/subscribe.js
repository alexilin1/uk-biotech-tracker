// /api/subscribe: the weekly "What's new" email, with double opt-in.
//
// POST JSON { email, captchaToken }: rate limit, check, captcha, then email a
//   confirmation link. The answer is the same whether or not the address was
//   already subscribed, so nobody can find out who is.
// GET ?confirm=<token> or ?unsubscribe=<token>: a small page with a button.
//   Mail scanners open links, so a GET never changes anything; the button POSTs.
// POST form (action, token), or RFC 8058 one-click unsubscribe
//   (List-Unsubscribe=One-Click with ?unsubscribe=<token>): does it.
// Unsubscribing deletes the address.

import { handler, send, readJson, query, HttpError } from './_lib/http.js';
import { settings } from './_lib/env.js';
import { select, insert, update, remove, eq } from './_lib/db.js';
import { rateLimit, verifyCaptcha } from './_lib/guard.js';
import { validate } from './_lib/validate.js';
import { sendEmail, emailReady, layout, escapeHtml } from './_lib/email.js';

const TOKEN = /^[0-9a-f]{48}$/;
const MAX_FORM_BYTES = 2048;

function html(res, status, title, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin'); // not no-referrer: Chrome would then send Origin: null with the button's POST
  res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  res.end(layout(title, body));
}

const redirect = (res, notice) => {
  res.statusCode = 303;
  res.setHeader('location', `${settings().siteUrl}/#/new?email=${notice}`);
  res.setHeader('cache-control', 'no-store');
  res.end();
};

async function readForm(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return new URLSearchParams(Object.entries(req.body).map(([k, v]) => [k, String(v)]));
  let raw = typeof req.body === 'string' || Buffer.isBuffer(req.body) ? String(req.body) : '';
  if (!raw) {
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > MAX_FORM_BYTES) throw new HttpError(413, 'That is too long.');
    }
  }
  return new URLSearchParams(raw.slice(0, MAX_FORM_BYTES));
}

export const confirmUrl = token => `${settings().siteUrl}/api/subscribe?confirm=${token}`;
export const unsubscribeUrl = token => `${settings().siteUrl}/api/subscribe?unsubscribe=${token}`;

async function signUp(req, res) {
  await rateLimit(req, 'subscribe', null);
  const body = await readJson(req);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Send an email address.');
  const { captchaToken, ...fields } = body;
  const { email } = validate({ email: { type: 'email', required: true } }, fields);
  await verifyCaptcha(captchaToken, req);
  if (!emailReady()) throw new HttpError(503, 'Email updates are unavailable right now.', { code: 'email_not_configured' });

  const [existing] = await select('subscribers', 'id,confirmed,confirm_token', { email: eq(email) });
  if (existing?.confirmed) return send(res, 200, { ok: true });
  let row = existing;
  let created = false;
  if (!row) {
    [row] = await insert('subscribers', { email }, { returning: 'id,confirmed,confirm_token' });
    created = true;
  }
  const link = confirmUrl(row.confirm_token);
  try {
    await sendEmail({
      to: email,
      subject: 'Confirm your weekly UK Biotech Tracker email',
      text: `Please confirm you'd like the weekly "What's new" email from UK Biotech Tracker:\n\n${link}\n\nIf you didn't ask for this, ignore this email: we'll delete your address in 7 days and send nothing else.`,
      html: layout('Confirm your weekly email', `<p>Please confirm you’d like the weekly “What’s new” email from UK Biotech Tracker.</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#5b21b6;color:#ffffff;text-decoration:none;font-weight:600">Confirm my subscription</a></p>
<p style="font-size:13px;color:#55556a">If you didn’t ask for this, ignore this email: we’ll delete your address in 7 days and send nothing else.</p>`),
    });
  } catch (error) {
    if (created) await remove('subscribers', { id: eq(row.id) });
    throw error;
  }
  send(res, 200, { ok: true });
}

function page(res, action, token) {
  if (!TOKEN.test(token)) return html(res, 400, 'That link isn’t valid', '<p>The link looks incomplete. Please copy the whole link from the email.</p>');
  const [title, text, button] = action === 'confirm'
    ? ['Confirm your weekly email', 'One more click and you’ll get the “What’s new” email on Mondays, only in weeks with something new.', 'Confirm my subscription']
    : ['Unsubscribe', 'Stop the weekly “What’s new” email and delete your address?', 'Unsubscribe and delete my address'];
  html(res, 200, title, `<p>${text}</p>
<form method="post" action="/api/subscribe"><input type="hidden" name="action" value="${action}"><input type="hidden" name="token" value="${escapeHtml(token)}">
<button type="submit" style="padding:10px 18px;border:0;border-radius:8px;background:#5b21b6;color:#ffffff;font-weight:600;font-size:15px;cursor:pointer">${button}</button></form>`);
}

async function act(req, res) {
  const form = await readForm(req);
  const oneClick = form.get('List-Unsubscribe') === 'One-Click';
  const action = oneClick ? 'unsubscribe' : form.get('action');
  const token = oneClick ? query(req).get('unsubscribe') || '' : form.get('token') || '';
  if (!['confirm', 'unsubscribe'].includes(action) || !TOKEN.test(token)) throw new HttpError(400, 'That link isn’t valid.');
  await rateLimit(req, 'subscribe', null, { ip: 30 });
  if (action === 'confirm') {
    const rows = await update('subscribers', { confirm_token: eq(token), confirmed: 'is.false' }, { confirmed: true, confirmed_at: new Date().toISOString() });
    return redirect(res, rows.length ? 'confirmed' : 'invalid');
  }
  const rows = await remove('subscribers', { unsubscribe_token: eq(token) });
  if (oneClick) return send(res, 200, { ok: true });
  return redirect(res, rows.length ? 'unsubscribed' : 'invalid');
}

export default handler(['GET', 'POST'], async (req, res) => {
  if (req.method === 'GET') {
    const params = query(req);
    if (params.has('confirm')) return page(res, 'confirm', params.get('confirm'));
    if (params.has('unsubscribe')) return page(res, 'unsubscribe', params.get('unsubscribe'));
    throw new HttpError(404, 'Not found.');
  }
  const type = String(req.headers['content-type'] || '');
  if (type.startsWith('application/x-www-form-urlencoded') || type.startsWith('multipart/form-data')) return act(req, res);
  return signUp(req, res);
});
