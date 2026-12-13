// The account menu in the header: sign in with an emailed code (no
// passwords), sync status, "Download my data" and "Delete my account and data".
// Signing in is optional; everything on the site works without it.

import {
  backendState, onBackendChange, sendSignInEmail, verifyCode, signOut, api, getClient,
} from './backend.js';
import { mountCaptcha } from './captcha.js';
import { escapeHtml } from './format.js';
import { setBusy, shake } from './motion.js';

const byId = id => document.getElementById(id);

// Other modules (tracker sync) report their status here.
let syncText = 'Your lists are saved in this browser.';
export function setSyncStatus(text) {
  syncText = text;
  const element = byId('account-sync');
  if (element) element.textContent = text;
}

// Everything this browser keeps (all bt-* keys), for "Download my data".
export function localData() {
  const data = {};
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith('bt-') || key === 'bt-live-cache') continue;
      try {
        data[key] = JSON.parse(localStorage.getItem(key));
      } catch {
        data[key] = localStorage.getItem(key);
      }
    }
  } catch {
    // No storage.
  }
  return data;
}

function downloadJson(name, value) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

let step = 'email';
let pendingEmail = '';
let captcha = null;

function message(text, kind = '') {
  const element = byId('account-message');
  element.textContent = text;
  element.dataset.kind = kind;
}

function renderSignedOut() {
  if (step === 'code') {
    return `
      <h2 class="sheet-title" id="account-title">Check your email</h2>
      <p>We sent a 6-digit code to <strong>${escapeHtml(pendingEmail)}</strong>. Type it here, or open the link in the email in this browser.</p>
      <form class="sheet-form" id="code-form">
        <label for="account-code">Code</label>
        <input class="input code-input" id="account-code" inputmode="numeric" autocomplete="one-time-code" maxlength="9" required>
        <div class="form-actions">
          <button class="button primary" type="submit">Sign in</button>
          <button class="button" type="button" data-account-restart>Use another email</button>
        </div>
      </form>`;
  }
  return `
    <h2 class="sheet-title" id="account-title">Sign in (optional)</h2>
    <p>Everything works without an account. Signing in keeps your list, applications and “For you” answers in step on your other devices. We’ll email you a code: no passwords.</p>
    <form class="sheet-form" id="email-form">
      <label for="account-email">Email address</label>
      <input class="input" id="account-email" type="text" inputmode="email" data-clean="email" spellcheck="false" autocapitalize="off" autocomplete="email" maxlength="254" required>
      <div class="captcha" id="account-captcha" hidden></div>
      <div class="form-actions">
        <button class="button primary" type="submit">Email me a code</button>
      </div>
    </form>
    <p class="sheet-small">We store your email address to sign you in, and nothing else about you. <a href="#/privacy">Privacy</a></p>
    <p class="sheet-small"><button class="text-button" type="button" data-download-local>Download what this browser holds (JSON)</button></p>`;
}

function renderSignedIn({ user, role }) {
  return `
    <h2 class="sheet-title" id="account-title">Your account</h2>
    <p class="account-email">${escapeHtml(user.email)}${role && role !== 'student' ? ` <span class="role-chip">${escapeHtml(role === 'admin' ? 'Admin' : 'Founder')}</span>` : ''}</p>
    <p class="account-sync" id="account-sync">${escapeHtml(syncText)}</p>
    <ul class="account-actions">
      ${role === 'admin' ? '<li><a class="button" href="#/admin" data-close-account>Admin: review queues</a></li>' : ''}
      <li><button class="button" type="button" data-download-data>Download my data (JSON)</button></li>
      <li><button class="button" type="button" data-sign-out>Sign out</button></li>
    </ul>
    <details class="danger-zone">
      <summary>Delete my account and data</summary>
      <p>This deletes your account and everything stored with it: synced list and applications, “For you” answers, company claims, updates and openings, and your outcome reports. It can’t be undone. What’s saved in this browser stays until you clear it.</p>
      <form class="sheet-form" id="delete-form">
        <label for="delete-confirm">Type <strong>delete my account</strong> to confirm</label>
        <input class="input" id="delete-confirm" autocomplete="off" required>
        <div class="form-actions"><button class="button danger" type="submit">Delete everything</button></div>
      </form>
    </details>
    <p class="sheet-small"><a href="#/privacy" data-close-account>What we store and why</a></p>`;
}

function renderUnavailable() {
  return `
    <h2 class="sheet-title" id="account-title">Accounts are unavailable right now</h2>
    <p>Signing in is optional, and everything else works as normal: your list, applications and answers are saved in this browser.</p>
    <p class="sheet-small"><button class="text-button" type="button" data-download-local>Download what this browser holds (JSON)</button></p>`;
}

function render() {
  const s = backendState();
  const body = byId('account-body');
  if (s.status === 'off' || s.status === 'down') body.innerHTML = renderUnavailable();
  else if (s.user) body.innerHTML = renderSignedIn(s);
  else body.innerHTML = renderSignedOut();
  message('');
  captcha = null;
  if (!s.user && step === 'email' && (s.status === 'ready' || s.status === 'loading') && byId('account-captcha')) {
    // In the background: the dialog is usable while the check loads.
    const container = byId('account-captcha');
    captchaReady = mountCaptcha(container).then(handle => {
      if (container.isConnected) captcha = handle;
      return handle;
    });
  } else {
    captchaReady = Promise.resolve(null);
  }
}

let captchaReady = Promise.resolve(null);

function updateButton() {
  const s = backendState();
  const button = byId('account-button');
  const signedIn = Boolean(s.user);
  button.classList.toggle('is-signed-in', signedIn);
  button.setAttribute('aria-label', signedIn ? 'Your account' : 'Sign in');
  button.title = signedIn ? `Signed in as ${s.user.email}` : 'Sign in (optional)';
  document.documentElement.classList.toggle('is-admin', s.role === 'admin');
}

async function onSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const button = form.querySelector('[type="submit"]');
  setBusy(button, true);
  try {
    if (form.id === 'email-form') {
      const email = byId('account-email').value.trim().toLowerCase();
      message('Sending…');
      // Make sure supabase-js is loaded before waiting on the captcha.
      await getClient();
      const handle = captcha || await captchaReady;
      const token = handle ? await handle.token() : '';
      const result = await sendSignInEmail(email, token);
      handle?.reset();
      if (result.error) {
        shake(byId('account-email'));
        return message(result.error, 'error');
      }
      pendingEmail = email;
      step = 'code';
      render();
      byId('account-code')?.focus();
    } else if (form.id === 'code-form') {
      // Postel: "123 456" and "123-456" are the same code.
      const code = byId('account-code').value.replace(/[\s-]+/g, '');
      if (!/^\d{6}$/.test(code)) {
        shake(byId('account-code'));
        return message('The code is 6 digits.', 'error');
      }
      message('Checking…');
      const result = await verifyCode(pendingEmail, code);
      if (result.error) return message(result.error, 'error');
      step = 'email';
      render();
      message('Signed in.', 'ok');
    } else if (form.id === 'delete-form') {
      if (byId('delete-confirm').value.trim().toLowerCase() !== 'delete my account') {
        shake(byId('delete-confirm'));
        return message('Type “delete my account” to confirm.', 'error');
      }
      message('Deleting…');
      const result = await api('account', { method: 'DELETE', body: { confirm: 'delete my account' } });
      if (!result.ok) return message(result.data?.error || 'Could not delete right now. Please try again later.', 'error');
      await signOut();
      render();
      message('Your account and its data have been deleted.', 'ok');
    }
  } finally {
    setBusy(button, false);
  }
}

async function onClick(event) {
  const target = event.target.closest('button, a');
  if (!target) return;
  if (target.matches('[data-close-account]')) byId('account-dialog').close();
  if (target.matches('[data-account-restart]')) {
    step = 'email';
    render();
  }
  if (target.matches('[data-sign-out]')) {
    await signOut();
    render();
    message('Signed out. Your lists stay in this browser.', 'ok');
  }
  if (target.matches('[data-download-local]')) {
    downloadJson('uk-biotech-tracker-this-browser.json', { exportedAt: new Date().toISOString(), thisBrowser: localData() });
  }
  if (target.matches('[data-download-data]')) {
    setBusy(target, true);
    const result = await api('account');
    setBusy(target, false);
    if (!result.ok) return message(result.data?.error || 'Could not download right now. Please try again later.', 'error');
    downloadJson('uk-biotech-tracker-my-data.json', { ...result.data, thisBrowser: localData() });
    message('Downloaded.', 'ok');
  }
  if (target.matches('[data-close-sheet]')) byId('account-dialog').close();
}

export function setupAccount() {
  const dialog = byId('account-dialog');
  byId('account-button').addEventListener('click', () => {
    render();
    dialog.showModal();
    dialog.querySelector('input, button:not([data-close-sheet])')?.focus();
  });
  dialog.addEventListener('submit', onSubmit);
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close(); // Click on the backdrop.
    else onClick(event);
  });
  onBackendChange(() => {
    updateButton();
    if (dialog.open && step !== 'code') render();
  });
  updateButton();
}
