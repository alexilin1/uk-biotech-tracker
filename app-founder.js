// For founders: #/for-founders (what founders can do and how checking works)
// and #/manage/<slug> ("Is this your company? Update it"): claim the company
// with a work email, then say whether you take interns and propose corrections.
// Everything goes through /api/founder; with the backend off the pages say
// it's unavailable and the rest of the site carries on.

import { api, loadConfig, backendState, onBackendChange } from './backend.js';
import { stateArt } from './illustrations.js';
import { FOUNDER_FIELDS } from './company-fields.js';
import { escapeHtml } from './format.js';
import { icon } from './icons.js';
import { siteDomainOf, openingMonth } from './ui.js';
import { celebrate, firstTime, setBusy, shake, toast } from './motion.js';
import { cleanMoneyText, cleanUrl, parseLooseDate } from './forgiving.js';
import { FOUNDER_FIELDS as FIELD_RULES } from './company-fields.js';

const byId = id => document.getElementById(id);
const ROLE_LABELS = { lab: 'Lab', data: 'Data and computational', business: 'Business and market research', other: 'Other' };
const FIELD_KEYS = Object.keys(FOUNDER_FIELDS);
const DAY = 86400000;

let companies = new Map();
let current = null; // slug on the manage page
let mine = null; // GET /api/founder, for the signed-in user
let wired = false;
let rows = 1; // correction rows on screen

export const isoDay = (offset = 0, from = new Date()) => new Date(from.getTime() + offset * DAY).toISOString().slice(0, 10);

// The latest end date allowed: 6 months from today (31 Aug -> 28 Feb).
export function latestEndDate(today = new Date()) {
  const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 6, today.getUTCDate()));
  if (date.getUTCDate() !== today.getUTCDate()) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}

const formatDay = iso => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function setupFounders(list) {
  companies = new Map(list.map(company => [company.slug, company]));
}

/* ---------- #/for-founders ---------- */

export function showForFounders() {
  const datalist = byId('founder-companies');
  if (datalist && !datalist.firstChild) {
    datalist.innerHTML = [...companies.values()].map(company => `<option value="${escapeHtml(company.name)}"></option>`).join('');
    byId('founder-find').addEventListener('submit', event => {
      event.preventDefault();
      const name = byId('founder-company').value.trim().toLowerCase();
      const found = [...companies.values()].find(company => company.name.toLowerCase() === name);
      const status = byId('founder-find-status');
      if (!found) {
        status.textContent = 'Pick your company from the list as you type. Not there? Suggest it with the link below.';
        byId('founder-company').setAttribute('aria-invalid', 'true');
        return;
      }
      byId('founder-company').removeAttribute('aria-invalid');
      location.hash = `#/manage/${found.slug}`;
    });
  }
  return 'For founders';
}

/* ---------- #/manage/<slug> ---------- */

function claimFor(slug) {
  return mine?.claims.find(claim => claim.company_slug === slug) || null;
}

const liveOpening = slug => mine?.openings.find(opening => opening.company_slug === slug && opening.status === 'live') || null;

function renderSignIn(company) {
  const domain = siteDomainOf(company);
  return `<div class="manage-step panel">
    <h2>Sign in with your work email</h2>
    <p>${domain
      ? `Use an address at <strong>${escapeHtml(domain)}</strong>, the domain of ${escapeHtml(company.name)}’s website. Then we can confirm you at once.`
      : `We haven’t confirmed ${escapeHtml(company.name)}’s website yet, so an admin will check your claim by hand. Use your work email.`}</p>
    <p><button class="button primary" type="button" data-founder-sign-in>Sign in</button></p>
    <p class="digest-small">We send a 6-digit code; there’s no password. We store only your email address to sign you in, and the domain of your work email with the claim. <a href="#/privacy">Privacy</a></p>
  </div>`;
}

function renderClaimStatus(claim) {
  if (claim.status === 'pending') {
    return `<div class="manage-status is-pending" role="status">
      <p class="manage-status-title">${icon('clock')}Manual check needed</p>
      <p>${escapeHtml((claim.review_note || 'An admin will check that you work at the company.').replace(/^Manual check needed: /, '').replace(/^./, char => char.toUpperCase()))}</p>
      <p>An admin checks by hand, usually within a few days, for example against the company’s website or Companies House. Come back to this page to see the result.</p>
    </div>`;
  }
  if (claim.status === 'rejected' || claim.status === 'revoked') {
    return `<div class="manage-status is-refused" role="status">
      <p class="manage-status-title">${claim.status === 'revoked' ? 'Your claim was revoked' : 'We couldn’t confirm your claim'}</p>
      ${claim.review_note ? `<p>${escapeHtml(claim.review_note)}</p>` : ''}
      <p>If this is wrong, sign in with an email at the company’s website domain, or use “Suggest a correction” on the company page with a source.</p>
    </div>`;
  }
  return `<div class="manage-status is-verified" role="status">
    <p class="manage-status-title">${icon('check')}You’re a verified founder of this company</p>
    <p>${escapeHtml(claim.review_note || '')}</p>
  </div>`;
}

function renderOpeningForm(company) {
  const live = liveOpening(company.slug);
  const open = live ? live.open : true;
  const roles = new Set(live?.roles || []);
  const paid = live ? (live.paid == null ? '' : String(live.paid)) : '';
  const latest = latestEndDate();
  const until = live?.valid_until && live.valid_until <= latest ? live.valid_until : isoDay(91);
  return `<section class="manage-section panel" aria-labelledby="opening-title">
    <h2 id="opening-title">Open to interns?</h2>
    ${live ? `<p class="manage-current">${icon('check')}Live now: <strong>${live.open ? 'open to interns' : 'not taking interns'}</strong> until ${escapeHtml(formatDay(live.valid_until))}. <button class="text-button" type="button" data-end-opening>End it now</button></p>` : '<p>Not set. Once you save, your answer is live straight away (it can take up to 5 minutes to appear for everyone).</p>'}
    <form id="opening-form" novalidate>
      <fieldset class="choice-row"><legend>Are you open to interns?</legend>
        <label><input type="radio" name="opening-open" value="true"${open ? ' checked' : ''}> Yes</label>
        <label><input type="radio" name="opening-open" value="false"${open ? '' : ' checked'}> Not right now</label>
      </fieldset>
      <div class="opening-details"${open ? '' : ' hidden'}>
        <fieldset class="choice-row" id="opening-roles" aria-describedby="opening-roles-hint"><legend>Kinds of role</legend>
          ${Object.entries(ROLE_LABELS).map(([key, label]) => `<label><input type="checkbox" name="opening-role" value="${key}"${roles.has(key) ? ' checked' : ''}> ${label}</label>`).join('')}
          <p class="digest-small" id="opening-roles-hint">Pick at least one.</p>
        </fieldset>
        <div class="form-grid">
          <label class="wide">Timing<input class="input" id="opening-timing" maxlength="200" placeholder="e.g. Summer 2027, 8–10 weeks; or any time, part-time" value="${escapeHtml(live?.timing || '')}"></label>
          <label class="wide">How to apply<textarea class="input" id="opening-apply" rows="2" maxlength="300" placeholder="e.g. Email careers@yourcompany.com with a CV and two lines on why us">${escapeHtml(live?.how_to_apply || '')}</textarea></label>
        </div>
        <p class="digest-small">Shown publicly. Use a team address or a careers page, not a personal email.</p>
        <fieldset class="choice-row"><legend>Paid?</legend>
          <label><input type="radio" name="opening-paid" value="true"${paid === 'true' ? ' checked' : ''}> Yes</label>
          <label><input type="radio" name="opening-paid" value="false"${paid === 'false' ? ' checked' : ''}> No</label>
          <label><input type="radio" name="opening-paid" value=""${paid === '' ? ' checked' : ''}> Not decided</label>
        </fieldset>
        <details class="wage-note">
          <summary>Do interns have to be paid?</summary>
          <p>Usually, yes. In the UK an intern who counts as a “worker” (set hours, real tasks, promised work) is entitled to at least the National Minimum Wage, whatever they’re called. The main exceptions are placements that are a required part of a UK university or college course (up to a year), and work shadowing where they only watch and do no work. See GOV.UK: <a href="https://www.gov.uk/employment-rights-for-interns" target="_blank" rel="noopener">employment rights and pay for interns</a> and <a href="https://www.gov.uk/national-minimum-wage-rates" target="_blank" rel="noopener">current minimum wage rates</a>.</p>
        </details>
      </div>
      <div class="form-grid">
        <label>Valid until<input class="input" id="opening-until" type="date" min="${isoDay(0)}" max="${latest}" value="${until}" required aria-describedby="opening-until-hint"></label>
      </div>
      <p class="digest-small" id="opening-until-hint">At most 6 months (until ${escapeHtml(formatDay(latest))}). After that the badge disappears until you confirm again.</p>
      <div class="form-actions"><button class="button primary" type="submit">Save and publish</button><p class="form-message" id="opening-status" role="status" aria-live="polite"></p></div>
    </form>
  </section>`;
}

function renderChangeRow(index) {
  return `<div class="change-row" data-change="${index}">
    <label>What to change<select class="input" data-change-field>${FIELD_KEYS.map(key => `<option value="${key}">${escapeHtml(FOUNDER_FIELDS[key].label)}</option>`).join('')}</select></label>
    <label>New value<input class="input" data-change-to maxlength="500"></label>
    <label>Source (a public link that shows it)<input class="input" data-change-source type="text" inputmode="url" data-clean="url" maxlength="500" placeholder="https://"></label>
  </div>`;
}

const UPDATE_STATUS = { pending: 'Waiting for review', approved: 'Approved: goes live once the pull request is merged', rejected: 'Not accepted' };

function renderCorrections(company) {
  const sent = (mine?.updates || []).filter(row => row.company_slug === company.slug);
  return `<section class="manage-section panel" aria-labelledby="corrections-title">
    <h2 id="corrections-title">Correct the company’s page</h2>
    <p>Each change needs a public source (your website, a press release, Companies House). An admin checks it; approved changes go into the site’s data through a pull request, so they appear once it’s merged.</p>
    <form id="corrections-form" novalidate>
      <div id="change-rows">${Array.from({ length: rows }, (_, index) => renderChangeRow(index)).join('')}</div>
      <p><button class="text-button" type="button" data-add-change>+ Add another change</button></p>
      <div class="form-actions"><button class="button primary" type="submit">Send for review</button><p class="form-message" id="corrections-status" role="status" aria-live="polite"></p></div>
    </form>
    ${sent.length ? `<h3>Sent</h3><ul class="manage-sent">${sent.map(row => `<li><span class="sent-status is-${escapeHtml(row.status)}">${escapeHtml(UPDATE_STATUS[row.status] || row.status)}</span> ${row.changes.map(change => `${escapeHtml(FOUNDER_FIELDS[change.field]?.label || change.field)} → “${escapeHtml(change.to)}”`).join('; ')} <span class="muted">· ${escapeHtml(formatDay(row.created_at))}</span>${row.review_note ? ` <span class="muted">· ${escapeHtml(row.review_note)}</span>` : ''}${row.applied_ref ? ` · <a href="${escapeHtml(row.applied_ref)}" target="_blank" rel="noopener">pull request</a>` : ''}</li>`).join('')}</ul>` : ''}
  </section>`;
}

async function renderManage() {
  const content = byId('manage-content');
  const company = companies.get(current);
  if (!company) {
    content.innerHTML = '<p class="unavailable">That company isn’t on the site. <a href="#/for-founders">Find your company</a></p>';
    return;
  }
  byId('manage-title').textContent = `Update ${company.name}`;
  byId('manage-back').setAttribute('href', `#/company/${company.slug}`);
  const config = await loadConfig();
  if (!config.configured) {
    content.innerHTML = `<div class="empty-state is-error">${stateArt('offline')}<p class="unavailable">Updating company pages is unavailable right now. Please try again later. You can still <a href="#/method/suggest">suggest a correction</a> on GitHub.</p></div>`;
    return;
  }
  const state = backendState();
  if (state.status === 'down' || state.status === 'off') {
    content.innerHTML = `<div class="empty-state is-error">${stateArt('offline')}<p class="unavailable">Updating company pages is unavailable right now. Please try again later.</p></div>`;
    return;
  }
  if (state.status === 'loading') {
    content.innerHTML = '<p class="empty-state is-loading">Loading…</p>';
    return;
  }
  if (!state.user) {
    content.innerHTML = renderSignIn(company);
    return;
  }
  if (!mine) {
    content.innerHTML = '<p class="empty-state is-loading">Loading…</p>';
    const result = await api('founder');
    if (!result.ok) {
      content.innerHTML = `<p class="unavailable">${escapeHtml(result.status === 0 || result.status >= 500 ? 'Updating company pages is unavailable right now. Please try again later.' : result.data?.error || 'Something went wrong.')}</p>`;
      return;
    }
    mine = result.data;
  }
  const claim = claimFor(company.slug);
  if (!claim) {
    content.innerHTML = `<div class="manage-step panel">
      <h2>Is this your company?</h2>
      <p>You’re signed in as <strong>${escapeHtml(mine.email)}</strong>.</p>
      <p>${siteDomainOf(company) && (mine.emailDomain === siteDomainOf(company) || mine.emailDomain.endsWith(`.${siteDomainOf(company)}`))
        ? 'Your email domain matches the company’s website, so you’ll be confirmed at once.'
        : 'Your email domain doesn’t match the company’s website, so an admin will check your claim by hand first.'}</p>
      <p><button class="button primary" type="button" data-claim>Claim ${escapeHtml(company.name)}</button> <span class="form-message" id="claim-status" role="status" aria-live="polite"></span></p>
    </div>`;
    return;
  }
  content.innerHTML = renderClaimStatus(claim) + (claim.status === 'verified' ? renderOpeningForm(company) + renderCorrections(company) : '');
}

async function refresh() {
  mine = null;
  await renderManage();
}

async function onClick(event) {
  const target = event.target;
  if (target.closest('[data-founder-sign-in]')) {
    byId('account-button').click();
    return;
  }
  if (target.closest('[data-claim]')) {
    // Optimistic: the claim shows as made at once; if the server says no,
    // the button comes back with the reason.
    const button = target.closest('[data-claim]');
    const status = byId('claim-status');
    const label = button.innerHTML;
    button.disabled = true;
    button.textContent = 'Claimed';
    status.textContent = 'Confirming…';
    const result = await api('founder', { method: 'POST', body: { action: 'claim', companySlug: current } });
    if (!result.ok) {
      button.disabled = false;
      button.innerHTML = label;
      status.textContent = `Not claimed: ${result.data?.error || 'unavailable right now. Please try again later.'}`;
      shake(button);
      return;
    }
    await refresh();
    toast('Claim sent');
    byId('manage-content').querySelector('.manage-status')?.focus?.();
    return;
  }
  if (target.closest('[data-add-change]')) {
    if (rows >= 8) return;
    byId('change-rows').insertAdjacentHTML('beforeend', renderChangeRow(rows));
    rows += 1;
    byId('change-rows').lastElementChild.querySelector('select').focus();
    return;
  }
  if (target.closest('[data-end-opening]')) {
    const result = await api('founder', { method: 'POST', body: { action: 'end-opening', companySlug: current } });
    if (result.ok) {
      await refresh();
      byId('opening-status').textContent = 'Ended. The badge comes off the company page within 5 minutes.';
    }
  }
}

// Postel: each new value is tidied for its field and shown cleaned: "1.5m"
// becomes "£1.5M", "jan 2026" becomes "2026-01", a bare domain gets https://.
function cleanChange(field, value) {
  const text = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!text) return '';
  if (FIELD_RULES[field]?.url) return cleanUrl(text);
  if (field === 'latestRound' || field === 'totalRaised') return cleanMoneyText(text);
  if (field === 'founded') return text.match(/\b(19|20)\d{2}\b/)?.[0] || text;
  if (field === 'roundDate') {
    if (/^\d{4}-\d{2}$/.test(text)) return text;
    const iso = parseLooseDate(/^\d{4}$/.test(text) ? text : `1 ${text}`, { prefer: 'past' });
    return iso ? iso.slice(0, 7) : text;
  }
  return text;
}

function tidyChange(row) {
  const input = row?.querySelector('[data-change-to]');
  if (!input) return;
  const cleaned = cleanChange(row.querySelector('[data-change-field]').value, input.value);
  if (cleaned !== input.value) input.value = cleaned;
}

function onChange(event) {
  if (event.target.matches?.('[data-change-field]')) tidyChange(event.target.closest('.change-row'));
  if (event.target.name === 'opening-open') {
    const details = byId('manage-content').querySelector('.opening-details');
    details.hidden = event.target.value !== 'true';
  }
}

async function saveOpening(form) {
  const status = byId('opening-status');
  const open = form.querySelector('[name="opening-open"]:checked').value === 'true';
  const roles = [...form.querySelectorAll('[name="opening-role"]:checked')].map(input => input.value);
  const paid = form.querySelector('[name="opening-paid"]:checked')?.value;
  if (open && !roles.length) {
    status.textContent = 'Pick at least one kind of role.';
    byId('opening-roles').setAttribute('aria-invalid', 'true');
    shake(byId('opening-roles'));
    return;
  }
  const body = { action: 'opening', companySlug: current, open, validUntil: byId('opening-until').value };
  if (open) {
    body.roles = roles;
    body.timing = byId('opening-timing').value.trim();
    body.howToApply = byId('opening-apply').value.trim();
    if (paid) body.paid = paid === 'true';
  }
  status.textContent = 'Saving…';
  const submit = form.querySelector('[type="submit"]');
  setBusy(submit, true);
  const result = await api('founder', { method: 'POST', body });
  setBusy(submit, false);
  if (!result.ok) {
    status.textContent = result.data?.fields ? Object.values(result.data.fields).join(' ') : result.data?.error || 'Unavailable right now. Please try again later.';
    shake(submit);
    return;
  }
  await refresh();
  byId('opening-status').textContent = 'Saved and live. It can take up to 5 minutes to show for everyone.';
  // A founder saying "open to interns" is a rare moment: it gets the most motion.
  if (open && firstTime(`open-${current}`)) celebrate(byId('opening-status'), 'Open to interns: live');
  else toast('Saved');
}

async function sendCorrections(form) {
  const status = byId('corrections-status');
  // Postel: a source typed as "example.com/news" becomes https://example.com/news,
  // and the field shows the cleaned link so the founder sees what is sent.
  form.querySelectorAll('[data-change-source]').forEach(input => {
    const cleaned = cleanUrl(input.value);
    if (cleaned && cleaned !== input.value) input.value = cleaned;
  });
  form.querySelectorAll('.change-row').forEach(tidyChange);
  const changes = [...form.querySelectorAll('.change-row')].map(row => ({
    field: row.querySelector('[data-change-field]').value,
    to: row.querySelector('[data-change-to]').value.trim().replace(/\s+/g, ' '),
    sourceUrl: row.querySelector('[data-change-source]').value.trim(),
  })).filter(change => change.to || change.sourceUrl);
  form.querySelectorAll('[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
  const missing = changes.findIndex(change => !change.to || !/^https?:\/\//.test(change.sourceUrl));
  if (!changes.length || missing >= 0) {
    status.textContent = changes.length ? 'Each change needs a new value and a source link starting with https://' : 'Add a change and its source.';
    const bad = missing >= 0 ? form.querySelectorAll('.change-row')[missing].querySelector(changes[missing].to ? '[data-change-source]' : '[data-change-to]') : form.querySelector('[data-change-to]');
    bad?.setAttribute('aria-invalid', 'true');
    shake(bad);
    return;
  }
  status.textContent = 'Sending…';
  const result = await api('founder', { method: 'POST', body: { action: 'correction', companySlug: current, changes } });
  if (!result.ok) {
    const fields = result.data?.fields || {};
    for (const key of Object.keys(fields)) {
      const [, index, field] = /^changes\.(\d+)\.(\w+)$/.exec(key) || [];
      if (index) form.querySelectorAll('.change-row')[index]?.querySelector({ to: '[data-change-to]', sourceUrl: '[data-change-source]', field: '[data-change-field]' }[field] || 'input')?.setAttribute('aria-invalid', 'true');
    }
    status.textContent = Object.keys(fields).length ? Object.values(fields).join(' ') : result.data?.error || 'Unavailable right now. Please try again later.';
    return;
  }
  rows = 1;
  await refresh();
  byId('corrections-status').textContent = 'Sent for review. You’ll see its status below.';
  toast('Sent for review');
}

function onSubmit(event) {
  event.preventDefault();
  if (event.target.id === 'opening-form') saveOpening(event.target);
  if (event.target.id === 'corrections-form') sendCorrections(event.target);
}

export function showManage({ slug }) {
  current = slug;
  rows = 1;
  if (!wired) {
    wired = true;
    const content = byId('manage-content');
    content.addEventListener('click', onClick);
    content.addEventListener('change', onChange);
    content.addEventListener('focusout', event => {
      if (event.target.matches?.('[data-change-to]')) tidyChange(event.target.closest('.change-row'));
    });
    content.addEventListener('submit', onSubmit);
    let last = '';
    onBackendChange(state => {
      const key = `${state.status}:${state.user?.id || ''}`;
      if (key === last) return;
      if (key.split(':')[1] !== last.split(':')[1]) mine = null;
      last = key;
      if (document.querySelector('[data-view="manage"]:not([hidden])')) renderManage();
    });
  }
  renderManage();
  const company = companies.get(slug);
  return company ? `Update ${company.name}` : 'Company not found';
}

// Shown on a company page: the founders' live answer.
export function renderOpeningDetails(company) {
  const opening = company.opening;
  if (!opening) return '';
  const month = openingMonth(opening);
  if (!company.estimate.confirmedOpen) {
    return opening.open ? '' : `<p class="opening-note">${icon('info')}Not taking interns right now · confirmed by the founders, ${escapeHtml(month)}</p>`;
  }
  return `<section class="panel opening-panel" aria-labelledby="opening-panel-title">
    <h2 id="opening-panel-title">Open to interns</h2>
    <p class="muted">Confirmed by the founders, ${escapeHtml(month)}. Valid until ${escapeHtml(formatDay(opening.valid_until))}.</p>
    <dl class="opening-facts">
      ${opening.roles?.length ? `<div><dt>Roles</dt><dd>${opening.roles.map(role => escapeHtml(ROLE_LABELS[role] || role)).join(', ')}</dd></div>` : ''}
      ${opening.timing ? `<div><dt>Timing</dt><dd>${escapeHtml(opening.timing)}</dd></div>` : ''}
      <div><dt>Paid</dt><dd>${opening.paid == null ? 'Not decided yet' : opening.paid ? 'Yes' : 'No'}</dd></div>
      ${opening.how_to_apply ? `<div><dt>How to apply</dt><dd>${escapeHtml(opening.how_to_apply)}</dd></div>` : ''}
    </dl>
  </section>`;
}
