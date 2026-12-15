// "Seen it on LinkedIn?": a placement someone saw advertised elsewhere (on
// LinkedIn, say). It goes through the normal form pipeline (robot check, rate
// limit) to /api/submit as form 'posting'. The placement agents never open the
// link: they look for the same role on the employer's own job board or
// careers page, and an admin checks anything they can't find. Shown on
// Placements and in My applications, only when the backend is set up.

import { loadConfig } from './backend.js';
import { mountCaptcha } from './captcha.js';
import { submitForm, failureText, showFieldErrors } from './forms.js';
import { setBusy, shake, toast } from './motion.js';

export function renderSeenItForm(key) {
  const id = name => `seen-${key}-${name}`;
  return `<form class="seen-it" id="${id('form')}" novalidate>
    <h2>Seen a placement on LinkedIn?</h2>
    <p>Send us the link and we’ll look for it on the employer’s own site. We never copy the post: if we can’t find it there, someone checks it by hand.</p>
    <div class="seen-it-fields">
      <label for="${id('url')}">Link to the advert<input id="${id('url')}" type="url" inputmode="url" autocomplete="off" required placeholder="https://"></label>
      <label for="${id('employer')}">Employer<input id="${id('employer')}" type="text" maxlength="120" autocomplete="organization" required></label>
      <label for="${id('title')}">Role title<input id="${id('title')}" type="text" maxlength="160" autocomplete="off" required></label>
      <label for="${id('closes')}">Closing date, if you know it<input id="${id('closes')}" type="date"></label>
    </div>
    <div class="seen-it-captcha" id="${id('captcha')}"></div>
    <div class="form-actions">
      <button class="button primary" type="submit" id="${id('send')}">Send</button>
      <p class="form-status" id="${id('status')}" role="status"></p>
    </div>
  </form>`;
}

function wire(slot) {
  const key = slot.dataset.seenIt;
  const byId = name => document.getElementById(`seen-${key}-${name}`);
  let captcha = null;
  const ensureCaptcha = async () => { captcha ||= await mountCaptcha(byId('captcha')); };
  byId('form').addEventListener('focusin', ensureCaptcha, { once: true });
  byId('form').addEventListener('submit', async event => {
    event.preventDefault();
    const ids = { url: `seen-${key}-url`, employer: `seen-${key}-employer`, title: `seen-${key}-title`, closesDate: `seen-${key}-closes` };
    const fields = Object.fromEntries(Object.entries(ids).map(([field, id]) => [field, document.getElementById(id).value.trim()]));
    if (!fields.closesDate) delete fields.closesDate;
    const missing = ['url', 'employer', 'title'].find(field => !fields[field]);
    if (missing) {
      byId('status').textContent = 'Add the link, the employer and the role.';
      shake(document.getElementById(ids[missing]));
      return;
    }
    await ensureCaptcha();
    const button = byId('send');
    setBusy(button, true);
    byId('status').textContent = 'Sending…';
    const result = await submitForm('posting', fields, captcha, button);
    setBusy(button, false);
    showFieldErrors(result, ids);
    if (!result.ok) {
      byId('status').textContent = failureText(result);
      return;
    }
    byId('status').textContent = `Thanks. We’ll look for ${fields.title} on ${fields.employer}’s own site.`;
    toast('Sent');
    byId('form').reset();
  });
}

export async function setupSeenIt() {
  const config = await loadConfig();
  if (!config.configured) return;
  for (const slot of document.querySelectorAll('[data-seen-it]')) {
    if (slot.dataset.ready) continue;
    slot.innerHTML = renderSeenItForm(slot.dataset.seenIt);
    slot.dataset.ready = '1';
    wire(slot);
  }
}
