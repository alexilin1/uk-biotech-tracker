// Cloudflare Turnstile, the robot check on forms and sign-in. Cloudflare's
// script is loaded only when a form that needs it is opened (Cloudflare
// requires it to come from their servers). Without a site key (local
// development) there is no check and the token is ''.

import { loadConfig } from './backend.js';

let scriptPromise = null;

function loadScript() {
  scriptPromise ||= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile')));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('turnstile blocked'));
    };
    document.head.append(script);
  });
  return scriptPromise;
}

const isDark = () => document.documentElement.dataset.theme === 'dark'
  || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);

// Puts a check in `container` and returns { token(): Promise<string>, reset() }.
// token() waits until the check is done.
export async function mountCaptcha(container) {
  const { turnstileSiteKey } = await loadConfig();
  if (!turnstileSiteKey) {
    container.hidden = true;
    return { token: async () => '', reset() {} };
  }
  let current = '';
  let waiting = [];
  const settle = value => {
    current = value;
    if (value) {
      waiting.forEach(resolve => resolve(value));
      waiting = [];
    }
  };
  let widget = null;
  try {
    const turnstile = await loadScript();
    container.hidden = false;
    widget = turnstile.render(container, {
      sitekey: turnstileSiteKey,
      theme: isDark() ? 'dark' : 'light',
      size: 'flexible',
      callback: settle,
      'expired-callback': () => settle(''),
      'error-callback': () => settle(''),
    });
  } catch {
    container.hidden = false;
    container.textContent = 'The robot check could not load (a blocker or no connection?), so this form can’t be sent right now.';
    return { token: async () => '', reset() {}, failed: true };
  }
  return {
    token: () => (current ? Promise.resolve(current) : new Promise(resolve => waiting.push(resolve))),
    // A token works once: get a fresh one after each send.
    reset() {
      current = '';
      if (widget !== null) window.turnstile?.reset(widget);
    },
  };
}
