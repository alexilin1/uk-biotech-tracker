// Starts the /api functions on a local port against the local Supabase, with a
// fake Turnstile (tokens "pass-<anything>" pass once; a reused token fails, as
// Cloudflare's does) and a fake email provider that records what was sent.

import http from 'node:http';
import { URL_, PUBLISHABLE, SECRET } from './helpers.mjs';

const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));

export const sentEmails = [];
const usedTokens = new Set();

async function readBody(request) {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return raw;
}

export async function startApi(extraEnv = {}) {
  const turnstile = http.createServer(async (request, response) => {
    const body = JSON.parse(await readBody(request) || '{}');
    const token = String(body.response || '');
    let result = { success: false, 'error-codes': ['invalid-input-response'] };
    if (body.secret !== 'test-turnstile-secret') result = { success: false, 'error-codes': ['invalid-input-secret'] };
    else if (usedTokens.has(token)) result = { success: false, 'error-codes': ['timeout-or-duplicate'] };
    else if (token.startsWith('pass-')) {
      usedTokens.add(token);
      result = { success: true };
    }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
  });
  const mail = http.createServer(async (request, response) => {
    sentEmails.push(JSON.parse(await readBody(request) || '{}'));
    response.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
  });
  const turnstileUrl = await listen(turnstile);
  const mailUrl = await listen(mail);
  Object.assign(process.env, {
    SUPABASE_URL: URL_,
    SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE,
    SUPABASE_SECRET_KEY: SECRET,
    HASH_SALT: 'test-salt-not-secret',
    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
    TURNSTILE_VERIFY_URL: turnstileUrl,
    EMAIL_PROVIDER: 'test',
    EMAIL_TEST_URL: mailUrl,
    EMAIL_FROM: 'UK Biotech Tracker <digest@example.test>',
    CRON_SECRET: 'test-cron-secret-0123456789',
    UPDATES_TOKEN: 'test-updates-token-0123456789',
    SITE_URL: 'http://127.0.0.1:3000',
    VERCEL_ENV: 'development',
    ...extraEnv,
  });
  const { createServer } = await import('../../scripts/dev-server.mjs');
  const site = createServer();
  const base = await listen(site);
  // Links in emails and redirects point back at this server.
  if (!extraEnv.SITE_URL) process.env.SITE_URL = base;
  return {
    base,
    async call(path, { method = 'GET', body, token, headers = {}, raw } = {}) {
      const response = await fetch(`${base}${path}`, {
        method,
        redirect: 'manual',
        headers: {
          ...(body !== undefined || raw !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          // A distinct IP per test file run, so rate limits don't leak between runs.
          'x-forwarded-for': headers['x-forwarded-for'] || `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
          ...headers,
        },
        body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await response.text();
      let data;
      try { data = JSON.parse(text); } catch { data = text; }
      return { status: response.status, data, headers: response.headers };
    },
    close() {
      for (const server of [turnstile, mail, site]) server.close();
    },
  };
}

let counter = 0;
export const captcha = () => `pass-${Date.now()}-${counter++}`;
