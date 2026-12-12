// Talking to Supabase from the server: the REST API (PostgREST) and the Auth
// admin API, with the secret key. Only /api functions import this.

import { settings } from './env.js';
import { HttpError } from './http.js';

const TIMEOUT_MS = 8000;

function keyHeaders(key) {
  // New-style keys (sb_publishable_…, sb_secret_…) go in `apikey` only; legacy
  // JWT keys also go in Authorization.
  return key.startsWith('sb_') ? { apikey: key } : { apikey: key, authorization: `Bearer ${key}` };
}

async function call(path, { method = 'GET', body, headers = {}, key } = {}) {
  const s = settings();
  let response;
  try {
    response = await fetch(`${s.supabaseUrl}${path}`, {
      method,
      headers: { ...keyHeaders(key || s.secretKey), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new HttpError(503, 'This part of the site is unavailable right now.', { code: 'database_unreachable' });
  }
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const error = new HttpError(response.status >= 500 ? 503 : 400, 'The database refused that request.');
    error.detail = data;
    console.error('Supabase error', response.status, path.split('?')[0], data?.code, data?.message);
    throw error;
  }
  return { data, headers: response.headers };
}

const enc = encodeURIComponent;

// select('events', 'id,title', { status: 'eq.published' }, { order: 'start_date.asc', limit: 50 })
export async function select(table, columns = '*', filters = {}, { order, limit, count } = {}) {
  const params = new URLSearchParams({ select: columns, ...filters });
  if (order) params.set('order', order);
  if (limit) params.set('limit', String(limit));
  const { data, headers } = await call(`/rest/v1/${table}?${params}`, { headers: count ? { prefer: 'count=exact' } : {} });
  if (count) return { rows: data, total: Number((headers.get('content-range') || '').split('/')[1] || 0) };
  return data;
}

export async function insert(table, rows, { upsert = false, onConflict } = {}) {
  const params = onConflict ? `?on_conflict=${enc(onConflict)}` : '';
  const prefer = ['return=representation', upsert ? 'resolution=merge-duplicates' : ''].filter(Boolean).join(',');
  const { data } = await call(`/rest/v1/${table}${params}`, { method: 'POST', body: rows, headers: { prefer } });
  return data;
}

export async function update(table, filters, values) {
  const params = new URLSearchParams(filters);
  const { data } = await call(`/rest/v1/${table}?${params}`, { method: 'PATCH', body: values, headers: { prefer: 'return=representation' } });
  return data;
}

export async function remove(table, filters) {
  const params = new URLSearchParams(filters);
  const { data } = await call(`/rest/v1/${table}?${params}`, { method: 'DELETE', headers: { prefer: 'return=representation' } });
  return data;
}

export async function rpc(name, args) {
  const { data } = await call(`/rest/v1/rpc/${name}`, { method: 'POST', body: args });
  return data;
}

// The signed-in user behind a browser's access token, checked by Supabase Auth
// itself (so revoked sessions and deleted accounts fail too). null if invalid.
export async function userFromToken(token) {
  if (!token || token.length > 4096) return null;
  const s = settings();
  try {
    const response = await fetch(`${s.supabaseUrl}/auth/v1/user`, {
      headers: { apikey: s.publishableKey, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new Error(`auth ${response.status}`);
    const user = await response.json();
    return user?.id ? { id: user.id, email: String(user.email || '').toLowerCase() } : null;
  } catch {
    throw new HttpError(503, 'Sign-in is unavailable right now.', { code: 'auth_unreachable' });
  }
}

// Deletes a Supabase Auth user. Their profile and everything keyed to it go
// with it (on delete cascade).
export async function deleteAuthUser(id) {
  await call(`/auth/v1/admin/users/${enc(id)}`, { method: 'DELETE' });
}

export const eq = value => `eq.${value}`;
export const inList = values => `in.(${values.map(value => `"${String(value).replace(/"/g, '')}"`).join(',')})`;
