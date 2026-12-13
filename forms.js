// Sending checked forms to /api/submit: the robot check, field errors shown
// next to their fields, and a clear message when the backend is unavailable.

import { api, loadConfig } from './backend.js';
import { mountCaptcha } from './captcha.js';
import { progress, setBusy, shake, toast } from './motion.js';

const byId = id => document.getElementById(id);

// Sends { form, ...fields } with a fresh captcha token. Returns the API result.
// With `button`, a bar along its foot shows the two real steps: the robot
// check, then the send.
export async function submitForm(form, fields, captcha, button) {
  if (button) progress(button, 0.1);
  const captchaToken = captcha ? await captcha.token() : '';
  if (button) progress(button, 0.5);
  const result = await api('submit', { method: 'POST', body: { form, ...fields, ...(captchaToken ? { captchaToken } : {}) } });
  if (button) progress(button, 1);
  captcha?.reset();
  return result;
}

// A one-line explanation of a failed send.
export function failureText(result) {
  if (result.status === 0 || result.status === 503) return 'Sending is unavailable right now. Please try again later.';
  if (result.status === 429) return 'Too many sends from here. Please wait an hour and try again.';
  if (result.data?.fields) {
    return Object.entries(result.data.fields).map(([field, text]) => `${field}: ${text}`).join(' ');
  }
  return result.data?.error || 'That didn’t send. Please try again.';
}

// Marks fields named in a 422 as invalid. `ids` maps API field names to input ids.
export function showFieldErrors(result, ids) {
  for (const id of Object.values(ids)) byId(id)?.removeAttribute('aria-invalid');
  for (const field of Object.keys(result.data?.fields || {})) {
    byId(ids[field])?.setAttribute('aria-invalid', 'true');
    shake(byId(ids[field]));
  }
  if (result.status === 0 || result.status >= 500) toast(failureText(result), { kind: 'error' });
}

// "Suggest a startup": GitHub stays the main route; "Send to us" appears when
// the backend is set up.
export async function setupSuggestionSend() {
  const config = await loadConfig();
  if (!config.configured) return;
  byId('suggest-direct').hidden = false;
  let captcha = null;
  const ensureCaptcha = async () => {
    captcha ||= await mountCaptcha(byId('suggest-captcha'));
  };
  byId('suggest-form').addEventListener('focusin', ensureCaptcha, { once: true });
  byId('suggest-send').addEventListener('click', async () => {
    const status = byId('suggest-status');
    const ids = { name: 'suggest-name', what: 'suggest-what', where: 'suggest-where', sourceUrl: 'suggest-link' };
    const fields = Object.fromEntries(Object.entries(ids).map(([field, id]) => [field, byId(id).value.trim()]));
    if (!fields.name || !fields.sourceUrl) {
      status.textContent = 'Add at least the company name and a public source.';
      shake(byId(fields.name ? 'suggest-link' : 'suggest-name'));
      return;
    }
    await ensureCaptcha();
    const button = byId('suggest-send');
    setBusy(button, true);
    status.textContent = 'Sending…';
    const result = await submitForm('startup', fields, captcha, button);
    setBusy(button, false);
    showFieldErrors(result, ids);
    if (!result.ok) {
      status.textContent = failureText(result);
      return;
    }
    status.textContent = 'Thanks: sent. An admin will check the source before adding it.';
    toast('Suggestion sent');
    byId('suggest-form').reset();
  });
}
