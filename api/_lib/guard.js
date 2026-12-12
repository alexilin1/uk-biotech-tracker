// The checks every write goes through: captcha, rate limits and who is asking.

import { createHash, timingSafeEqual } from 'node:crypto';
import { settings } from './env.js';
import { HttpError, bearer, clientIp } from './http.js';
import { rpc, select, userFromToken, insert, eq } from './db.js';

// A salted SHA-256. Used for IP addresses (rate limits) and for user ids on
// outcome reports, so neither is stored in the clear.
export const saltedHash = (kind, value) => createHash('sha256').update(`${settings().hashSalt}:${kind}:${value}`).digest('hex');

// Cloudflare Turnstile, checked on the server. Turnstile refuses a token that
// has been used before, so a replayed captcha fails here.
export async function verifyCaptcha(token, req) {
  const s = settings();
  if (!s.turnstileSecret) {
    if (s.production) throw new HttpError(503, 'Forms are unavailable right now.', { code: 'captcha_not_configured' });
    return; // Local development without a captcha key.
  }
  if (typeof token !== 'string' || !token || token.length > 2048) throw new HttpError(400, 'Please complete the check that you are not a robot.', { code: 'captcha_missing' });
  let result;
  try {
    const response = await fetch(s.turnstileVerifyUrl || 'https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: s.turnstileSecret, response: token, remoteip: clientIp(req) }),
      signal: AbortSignal.timeout(8000),
    });
    result = await response.json();
  } catch {
    throw new HttpError(503, 'The robot check is unavailable right now. Please try again later.', { code: 'captcha_unreachable' });
  }
  if (!result?.success) throw new HttpError(400, 'The robot check failed or expired. Please try again.', { code: 'captcha_failed' });
}

// Default limits: per IP and per signed-in user, per hour.
export const LIMITS = {
  form: { ip: 10, user: 20 },
  subscribe: { ip: 5 },
  account: { ip: 20, user: 10 },
  admin: { user: 300 },
  read: { ip: 120, user: 120 },
};

// Counts this request and refuses it (429) if it goes over the limit.
export async function rateLimit(req, bucket, user, limits = LIMITS[bucket]) {
  const keys = [];
  if (limits.ip) keys.push([`${bucket}:ip:${saltedHash('ip', clientIp(req)).slice(0, 32)}`, limits.ip]);
  if (limits.user && user) keys.push([`${bucket}:user:${user.id}`, limits.user]);
  for (const [key, max] of keys) {
    const ok = await rpc('hit_rate_limit', { p_key: key, p_max: max, p_window_seconds: 3600 });
    if (!ok) throw new HttpError(429, 'Too many requests. Please wait an hour and try again.', { code: 'rate_limited' });
  }
}

// The signed-in user with their role, or a 401.
export async function requireUser(req) {
  const user = await userFromToken(bearer(req));
  if (!user) throw new HttpError(401, 'Please sign in first.', { code: 'signed_out' });
  const [profile] = await select('profiles', 'role', { id: eq(user.id) });
  return { ...user, role: profile?.role || 'student' };
}

export async function optionalUser(req) {
  return bearer(req) ? requireUser(req) : null;
}

// Admins only: the role is read from the database on every request.
export async function requireAdmin(req) {
  const user = await requireUser(req);
  if (user.role !== 'admin') throw new HttpError(403, 'Admins only.', { code: 'not_admin' });
  return user;
}

export async function audit(actor, action, targetTable, targetId, details = {}) {
  await insert('audit_log', { actor: actor || null, action, target_table: targetTable, target_id: targetId ? String(targetId) : null, details });
}

// Compares a bearer token with a configured secret in constant time. An unset
// secret never matches.
export function sameSecret(given, expected) {
  if (!expected || !given || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
