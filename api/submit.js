// POST /api/submit: every public form. Body: { form, captchaToken, ...fields }.
// Captcha, rate limit (per IP and per user), schema check, then save for review.

import { handler, readJson, send, HttpError } from './_lib/http.js';
import { validate } from './_lib/validate.js';
import { verifyCaptcha, rateLimit, optionalUser, requireUser } from './_lib/guard.js';
import { FORMS } from './_lib/forms.js';

export default handler(['POST'], async (req, res) => {
  const body = await readJson(req);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Send the form as an object.');
  const { form: name, captchaToken, ...fields } = body;
  const form = typeof name === 'string' && Object.hasOwn(FORMS, name) ? FORMS[name] : null;
  if (!form) throw new HttpError(400, 'Unknown form.');
  const user = form.signIn ? await requireUser(req) : await optionalUser(req);
  await rateLimit(req, 'form', user);
  const values = validate(form.schema, fields);
  if (form.captcha !== false) await verifyCaptcha(captchaToken, req);
  const result = await form.save(values, user, req);
  send(res, 201, { ok: true, ...result });
});
