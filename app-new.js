// "What's new" (#/new): data/changes.json grouped by week, the RSS feed and the
// weekly email digest signup. The list is a static file, so it works with the
// backend off; only the email signup needs /api/subscribe.

import { stateArt } from './illustrations.js';
import { groupByWeek, weekLabel, itemHref, CHANGE_KINDS } from './changes-model.js';
import { escapeHtml, plural } from './format.js';
import { formatDay } from './tracker.js';
import { loadConfig, api } from './backend.js';
import { mountCaptcha } from './captcha.js';
import { setBusy, shake, toast } from './motion.js';

const byId = id => document.getElementById(id);
const SHOWN = 6;
let changes = null;
let loading = null;
let captcha = null;

function loadChanges() {
  loading ||= fetch('data/changes.json', { cache: 'no-cache' })
    .then(response => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
    .then(data => {
      changes = data;
      return data;
    })
    .catch(() => {
      loading = null;
      return null;
    });
  return loading;
}

function renderItem(item) {
  const source = item.sourceUrl ? ` <a class="new-source" href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener">Source</a>` : '';
  return `<li class="new-item">
    <a class="new-title" href="${itemHref(item)}">${escapeHtml(item.title)}</a>
    <span class="new-detail">${escapeHtml(item.detail)}${source}</span>
    <span class="new-date">${escapeHtml(formatDay(item.date))}</span>
  </li>`;
}

function renderGroup(group) {
  const kind = CHANGE_KINDS[group.kind];
  const first = group.items.slice(0, SHOWN).map(renderItem).join('');
  const rest = group.items.slice(SHOWN);
  return `<section class="new-group new-${kind.type}">
    <h3 class="new-group-title">${escapeHtml(group.label)} <span class="count-pill">${group.items.length}</span></h3>
    <ul class="new-list">${first}</ul>
    ${rest.length ? `<details class="new-more"><summary>Show ${plural(rest.length, 'more', 'more')}</summary><ul class="new-list">${rest.map(renderItem).join('')}</ul></details>` : ''}
  </section>`;
}

function renderWeeks() {
  if (!changes) return `<div class="empty-state is-error">${stateArt('offline')}<h3>The list of changes couldn’t load</h3><p>The rest of the site still works. Try again in a minute, or follow the <a href="feed.xml">RSS feed</a>.</p><button class="button" type="button" data-reload>Try again</button></div>`;
  const weeks = groupByWeek(changes.items);
  if (!weeks.length) return '<p class="empty-state">Nothing new yet. Check back next week.</p>';
  return weeks.map(({ week, groups }) => `
    <section class="new-week" aria-labelledby="week-${week}">
      <h2 class="new-week-title" id="week-${week}">${escapeHtml(weekLabel(week))}</h2>
      ${groups.map(renderGroup).join('')}
    </section>`).join('');
}

const NOTICES = {
  confirmed: 'You’re subscribed. The digest comes on Mondays, only in weeks with something new.',
  unsubscribed: 'You’re unsubscribed and your email address has been deleted.',
  invalid: 'That link has expired or was already used.',
};

function renderDigest(available, notice) {
  const message = notice && NOTICES[notice] ? `<p class="digest-notice" role="status">${escapeHtml(NOTICES[notice])}</p>` : '';
  if (!available) {
    return `${message}<p class="digest-off">Email updates are unavailable right now. The <a href="feed.xml">RSS feed</a> has the same news.</p>`;
  }
  return `${message}<form class="digest-form" id="digest-form" novalidate>
      <label for="digest-email">Email address</label>
      <div class="digest-row">
        <input class="input" id="digest-email" name="email" type="text" inputmode="email" data-clean="email" spellcheck="false" autocapitalize="off" autocomplete="email" maxlength="254" required>
        <button class="button primary" type="submit">Subscribe</button>
      </div>
      <div class="captcha-slot" id="digest-captcha" hidden></div>
      <p class="form-message" id="digest-status" role="status" aria-live="polite"></p>
      <p class="digest-small">We’ll email you a link to confirm. Nothing is sent until you click it. One email a week at most, with an unsubscribe link in every one. <a href="#/privacy">Privacy</a></p>
    </form>`;
}

async function onDigestSubmit(event) {
  event.preventDefault();
  const status = byId('digest-status');
  const input = byId('digest-email');
  const email = input.value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    input.setAttribute('aria-invalid', 'true');
    status.textContent = 'That doesn’t look like an email address: it needs an @ and a domain, like ada@lab.ac.uk.';
    input.focus();
    shake(input);
    return;
  }
  input.removeAttribute('aria-invalid');
  const button = event.target.querySelector('button[type="submit"]');
  setBusy(button, true);
  status.textContent = 'Sending…';
  captcha ||= await mountCaptcha(byId('digest-captcha'));
  const captchaToken = await captcha.token();
  const result = await api('subscribe', { method: 'POST', signedIn: false, body: { email, captchaToken } });
  captcha.reset();
  setBusy(button, false);
  if (result.ok) {
    status.textContent = 'Check your inbox: we’ve sent a link to confirm.';
    toast('Check your inbox');
    event.target.reset();
  } else if (result.status === 429) {
    status.textContent = 'Too many tries from here. Please wait an hour.';
  } else if (result.status === 0 || result.status === 503) {
    status.textContent = 'Email updates are unavailable right now. Please try the RSS feed.';
  } else {
    if (result.data?.fields?.email) input.setAttribute('aria-invalid', 'true');
    status.textContent = result.data?.fields?.email || result.data?.error || 'That didn’t work. Please try again.';
  }
}

let wired = false;
export function showNew({ notice } = {}) {
  const content = byId('new-content');
  const digest = byId('digest-content');
  if (!wired) {
    wired = true;
    digest.addEventListener('submit', onDigestSubmit);
    digest.addEventListener('focusin', async () => {
      if (byId('digest-captcha') && !captcha) captcha = await mountCaptcha(byId('digest-captcha'));
    }, { once: true });
  }
  captcha = null;
  digest.innerHTML = renderDigest(false, notice);
  loadConfig().then(config => {
    if (config.configured) digest.innerHTML = renderDigest(true, notice);
  });
  if (changes) content.innerHTML = renderWeeks();
  else {
    content.innerHTML = '<p class="empty-state is-loading">Loading…</p>';
    loadChanges().then(() => {
      content.innerHTML = renderWeeks();
    });
  }
  return 'What’s new';
}
