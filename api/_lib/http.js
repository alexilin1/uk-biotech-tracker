// Request and response helpers for the /api functions (plain Node, no framework).

import { isConfigured, settings } from './env.js';

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const MAX_BODY_BYTES = 16 * 1024;

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('x-content-type-options', 'nosniff');
  if (!headers['cache-control']) res.setHeader('cache-control', 'no-store');
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(JSON.stringify(body));
}

// The JSON body, at most 16 KB. Vercel may already have parsed it into req.body.
export async function readJson(req) {
  const type = String(req.headers['content-type'] || '');
  if (!type.startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
  if (req.body !== undefined && typeof req.body !== 'string' && !Buffer.isBuffer(req.body)) {
    if (JSON.stringify(req.body).length > MAX_BODY_BYTES) throw new HttpError(413, 'That is too long.');
    return req.body;
  }
  let raw = '';
  if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) raw = String(req.body);
  else {
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > MAX_BODY_BYTES) throw new HttpError(413, 'That is too long.');
    }
  }
  if (raw.length > MAX_BODY_BYTES) throw new HttpError(413, 'That is too long.');
  try {
    return JSON.parse(raw || 'null');
  } catch {
    throw new HttpError(400, 'That request was not valid JSON.');
  }
}

export const query = req => new URL(req.url, 'http://localhost').searchParams;

// The caller's IP, as Vercel reports it. Used only hashed, for rate limits.
export function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || String(req.headers['x-real-ip'] || '') || req.socket?.remoteAddress || 'unknown';
}

export const bearer = req => {
  const match = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
  return match ? match[1].trim() : '';
};

// Wraps a handler: 503 until the backend is set up, the allowed methods only,
// and errors turned into { error } JSON without internals.
export function handler(methods, fn, { needsDatabase = true } = {}) {
  return async (req, res) => {
    try {
      if (!methods.includes(req.method)) {
        res.setHeader('allow', methods.join(', '));
        throw new HttpError(405, 'Method not allowed.');
      }
      // Writes must come from this site (or a tool sending no Origin at all, like the tests and cron).
      if (req.method !== 'GET' && req.headers.origin) {
        const allowed = [settings().siteUrl, `http://${req.headers.host}`, `https://${req.headers.host}`];
        if (!allowed.includes(req.headers.origin)) throw new HttpError(403, 'Requests must come from the site itself.');
      }
      if (needsDatabase && !isConfigured()) throw new HttpError(503, 'This part of the site is unavailable right now.', { code: 'not_configured' });
      await fn(req, res);
    } catch (error) {
      if (error instanceof HttpError) {
        send(res, error.status, { error: error.message, ...error.extra });
        return;
      }
      console.error(error);
      send(res, 500, { error: 'Something went wrong on our side. Please try again later.' });
    }
  };
}
