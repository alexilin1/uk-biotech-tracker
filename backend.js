// The optional backend: Supabase (sign-in and your own synced data) plus the
// /api functions (checked forms, live data, admin). The site never depends on
// it: if /api/config says it isn't set up, or anything times out, callers get
// a clear "unavailable" state and the curated data and localStorage keep
// working.
//
// supabase-js is loaded from /vendor only when it's needed: when someone signs
// in, or already has a session in this browser.

const CONFIG_TIMEOUT_MS = 4000;
const LIVE_KEY = 'bt-live-cache';
const LIVE_MAX_AGE_MS = 5 * 60 * 1000;
const SESSION_HINT = /^sb-.*-auth-token$/;

let configPromise = null;
let clientPromise = null;
const listeners = new Set();
let state = { status: 'loading', user: null, role: null };

export const backendState = () => state;

function setState(changes) {
  state = { ...state, ...changes };
  for (const listener of listeners) listener(state);
}

// Calls `listener(state)` on every change; returns an unsubscribe function.
export function onBackendChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function fetchJson(url, options = {}, timeout = CONFIG_TIMEOUT_MS) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { ok: response.ok, status: response.status, data };
}

// { configured, supabaseUrl, publishableKey, turnstileSiteKey } or { configured: false }.
export function loadConfig() {
  configPromise ||= fetchJson('/api/config')
    .then(({ ok, data }) => (ok && data?.configured ? data : { configured: false }))
    .catch(() => ({ configured: false }));
  return configPromise;
}

const hasStoredSession = () => {
  try {
    return Object.keys(localStorage).some(key => SESSION_HINT.test(key));
  } catch {
    return false;
  }
};

// The Supabase client, or null when the backend isn't available.
export function getClient() {
  clientPromise ||= (async () => {
    const config = await loadConfig();
    if (!config.configured) return null;
    try {
      const { createClient } = await import('./vendor/supabase-js.mjs');
      const client = createClient(config.supabaseUrl, config.publishableKey, {
        auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
      client.auth.onAuthStateChange((_event, session) => {
        // Defer: Supabase asks callbacks not to await its own calls.
        setTimeout(() => applySession(client, session), 0);
      });
      return client;
    } catch {
      return null;
    }
  })();
  return clientPromise;
}

async function applySession(client, session) {
  if (!session?.user) {
    setState({ status: 'ready', user: null, role: null });
    return;
  }
  const user = { id: session.user.id, email: session.user.email || '' };
  let role = state.user?.id === user.id ? state.role : null;
  if (!role) {
    const { data } = await client.from('profiles').select('role').eq('id', user.id).maybeSingle();
    role = data?.role || 'student';
  }
  setState({ status: 'ready', user, role });
}

// Called once at start-up. Loads supabase-js only if a session (or a sign-in
// link's ?code=) is already here, so most visits never download it.
export async function startBackend() {
  const config = await loadConfig();
  if (!config.configured) {
    setState({ status: 'off' });
    return;
  }
  const returning = new URLSearchParams(location.search).has('code');
  if (!hasStoredSession() && !returning) {
    setState({ status: 'ready' });
    return;
  }
  const client = await getClient();
  if (!client) {
    setState({ status: 'down' });
    return;
  }
  const { data } = await client.auth.getSession();
  if (returning) history.replaceState(null, '', location.pathname + location.hash);
  await applySession(client, data.session);
}

export async function accessToken() {
  const client = await getClient();
  if (!client) return '';
  const { data } = await client.auth.getSession();
  return data.session?.access_token || '';
}

/* ---------- Signing in ---------- */

// Sends the email with a 6-digit code and a link. Returns { ok } or { error }.
export async function sendSignInEmail(email, captchaToken) {
  const client = await getClient();
  if (!client) return { error: 'Sign-in is unavailable right now.' };
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: `${location.origin}/`, captchaToken: captchaToken || undefined },
  });
  return error ? { error: friendlyAuthError(error) } : { ok: true };
}

export async function verifyCode(email, code) {
  const client = await getClient();
  if (!client) return { error: 'Sign-in is unavailable right now.' };
  const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'email' });
  if (error) return { error: friendlyAuthError(error) };
  await applySession(client, data.session);
  return { ok: true };
}

export async function signOut() {
  const client = await getClient();
  if (client) await client.auth.signOut({ scope: 'local' });
  setState({ user: null, role: null, status: state.status === 'off' ? 'off' : 'ready' });
}

function friendlyAuthError(error) {
  const message = String(error?.message || '');
  if (/rate limit|too many|seconds/i.test(message)) return 'Too many tries. Please wait a minute and try again.';
  if (/expired|invalid/i.test(message)) return 'That code is wrong or has expired. Ask for a new one.';
  if (/captcha/i.test(message)) return 'The robot check failed. Please try again.';
  return 'Sign-in is unavailable right now. Please try again later.';
}

/* ---------- /api calls ---------- */

// Calls one of our functions. Returns { ok, status, data } and never throws:
// a network failure comes back as status 0.
export async function api(path, { method = 'GET', body, signedIn = true, timeout = 10000 } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (signedIn) {
    const token = await accessToken();
    if (token) headers.authorization = `Bearer ${token}`;
  }
  try {
    return await fetchJson(`/api/${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }, timeout);
  } catch {
    return { ok: false, status: 0, data: { error: 'Unavailable right now. Check your connection and try again.' } };
  }
}

/* ---------- Live data ---------- */

// Openings, outcome summaries, events and counts, cached in this tab for 5
// minutes. null when the backend is off or unreachable.
// One request at a time: a prefetch on hover and the page that follows share it.
let liveInFlight = null;
export function loadLive(options = {}) {
  if (options.fresh) return fetchLive(options);
  liveInFlight ||= fetchLive(options).finally(() => { liveInFlight = null; });
  return liveInFlight;
}

async function fetchLive({ fresh = false } = {}) {
  const config = await loadConfig();
  if (!config.configured) return null;
  if (!fresh) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(LIVE_KEY) || 'null');
      if (cached && Date.now() - cached.at < LIVE_MAX_AGE_MS) return cached.data;
    } catch {
      // Ignore a broken cache.
    }
  }
  const result = await api('live', { signedIn: false, timeout: 6000 });
  if (!result.ok || !result.data) return null;
  try {
    sessionStorage.setItem(LIVE_KEY, JSON.stringify({ at: Date.now(), data: result.data }));
  } catch {
    // Storage full: just don't cache.
  }
  return result.data;
}
