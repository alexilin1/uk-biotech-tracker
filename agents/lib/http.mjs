// Polite HTTP for the agents: every request the agents make goes through here.
//
// - Never LinkedIn (or any host in config.http.blockedHosts): those URLs throw
//   before any request is made. LinkedIn only reaches the site through links
//   people submit by hand, and the agents never open them.
// - A clear User-Agent with a contact email from AGENTS_CONTACT_EMAIL.
// - robots.txt is fetched once per host and obeyed (careers pages; the public
//   ATS and job-board APIs are documented endpoints meant for programs, and
//   are still checked against robots.txt when the host serves one).
// - At most one request per second per host, a handful of hosts at once.
// - ETag / Last-Modified caching (agents/.cache, kept between runs by
//   actions/cache), retries with backoff on errors and 429/5xx.
// - Per-source counts of requests and errors for agent_runs and source health.
//
// Tests pass `fetchImpl` (recorded fixtures) so nothing touches the network.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseRobots, robotsAllows } from './robots.mjs';

export class BlockedHostError extends Error {}

export function isBlockedUrl(url, blockedHosts = ['linkedin.com', 'lnkd.in', 'licdn.com']) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return true;
  }
  return blockedHosts.some(blocked => host === blocked || host.endsWith(`.${blocked}`));
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function userAgent(config, email = process.env.AGENTS_CONTACT_EMAIL || '') {
  const base = config.http.userAgent;
  return email ? base.replace(/\)$/, `; contact ${email})`) : base;
}

export function createHttp({ config, fetchImpl = globalThis.fetch, cacheFile = null, now = () => Date.now(), wait = sleep, log = () => {} } = {}) {
  const opts = config.http;
  const ua = userAgent(config);
  const lastAt = new Map(); // host -> time of the last request
  const hostQueues = new Map(); // host -> promise chain (one request at a time per host)
  const robots = new Map(); // origin -> parsed robots (or null when none)
  const stats = {}; // source -> { requests, errors, notModified, blockedByRobots }
  let cache = {};
  if (cacheFile && existsSync(cacheFile)) {
    try { cache = JSON.parse(readFileSync(cacheFile, 'utf8')); } catch { cache = {}; }
  }
  let active = 0;
  const waiting = [];

  const stat = source => (stats[source] ||= { requests: 0, errors: 0, notModified: 0, blockedByRobots: 0, skipped: 0 });

  async function slot() {
    if (active < opts.concurrentHosts) { active += 1; return; }
    await new Promise(resolve => waiting.push(resolve));
    active += 1;
  }
  function release() {
    active -= 1;
    waiting.shift()?.();
  }

  // Serialise requests per host and keep them at least minIntervalMsPerHost apart.
  function onHost(host, task) {
    const previous = hostQueues.get(host) || Promise.resolve();
    const run = previous.catch(() => {}).then(async () => {
      const gap = opts.minIntervalMsPerHost - (now() - (lastAt.get(host) || 0));
      if (gap > 0) await wait(gap);
      lastAt.set(host, now());
      return task();
    });
    hostQueues.set(host, run);
    return run;
  }

  async function rawFetch(url, { headers = {}, method = 'GET', body } = {}) {
    if (isBlockedUrl(url, opts.blockedHosts)) throw new BlockedHostError(`Refusing to request ${new URL(url).hostname}: blocked host.`);
    return fetchImpl(url, {
      method,
      body,
      headers: { 'user-agent': ua, accept: headers.accept || '*/*', ...headers },
      redirect: 'follow',
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
  }

  async function robotsFor(url, source) {
    const { origin, host } = new URL(url);
    if (robots.has(origin)) return robots.get(origin);
    let parsed = null;
    try {
      const response = await onHost(host, () => rawFetch(`${origin}/robots.txt`, { headers: { accept: 'text/plain' } }));
      stat(source).requests += 1;
      // RFC 9309: a 4xx means there are no rules (allowed); a server error
      // or no answer means "assume everything is disallowed" for now.
      if (response.ok) parsed = parseRobots(await response.text());
      else if (response.status >= 500) parsed = { disallowAll: true, unreachable: true };
    } catch (error) {
      if (error instanceof BlockedHostError) throw error;
      parsed = { disallowAll: true, unreachable: true };
    }
    robots.set(origin, parsed);
    return parsed;
  }

  // get(url, { source, accept, type: 'json'|'text', useCache, checkRobots })
  // -> { ok, status, url, body, data, notModified, error, blockedByRobots }
  async function get(url, { source = 'other', accept, type = 'text', useCache = true, checkRobots = true, method = 'GET', body, headers = {} } = {}) {
    if (isBlockedUrl(url, opts.blockedHosts)) throw new BlockedHostError(`Refusing to request ${url}: LinkedIn and other blocked hosts are never fetched.`);
    const s = stat(source);
    if (checkRobots) {
      const rules = await robotsFor(url, source);
      if (rules && !robotsAllows(rules, url, opts.userAgent.split('/')[0])) {
        s.blockedByRobots += 1;
        return { ok: false, status: 0, url, blockedByRobots: true };
      }
    }
    const cached = useCache && method === 'GET' ? cache[url] : null;
    const conditional = {};
    if (cached?.etag) conditional['if-none-match'] = cached.etag;
    if (cached?.lastModified) conditional['if-modified-since'] = cached.lastModified;
    const { host } = new URL(url);

    await slot();
    try {
      for (let attempt = 0; ; attempt += 1) {
        try {
          s.requests += 1;
          const response = await onHost(host, () => rawFetch(url, { method, body, headers: { accept: accept || (type === 'json' ? 'application/json' : 'text/html,*/*'), ...conditional, ...headers } }));
          if (response.status === 304 && cached) {
            s.notModified += 1;
            return { ok: true, status: 304, url, notModified: true, body: cached.body, data: type === 'json' && cached.body ? JSON.parse(cached.body) : undefined };
          }
          if ((response.status === 429 || response.status >= 500) && attempt < opts.retries) {
            const after = Number(response.headers.get('retry-after')) * 1000;
            await wait(Math.min(Number.isFinite(after) && after > 0 ? after : opts.backoffMs * 2 ** attempt, 30000));
            continue;
          }
          const text = await readCapped(response, opts.maxBytes);
          if (!response.ok) {
            if (response.status !== 404 && response.status !== 410) s.errors += 1;
            return { ok: false, status: response.status, url: response.url || url, body: text };
          }
          let data;
          if (type === 'json') {
            try { data = JSON.parse(text); } catch { s.errors += 1; return { ok: false, status: response.status, url, error: 'Not JSON' }; }
          }
          if (useCache && method === 'GET') {
            const etag = response.headers.get('etag');
            const lastModified = response.headers.get('last-modified');
            // Only bodies small enough are cached, and only with a validator.
            if ((etag || lastModified) && text.length < 400000) cache[url] = { etag, lastModified, body: text, at: new Date(now()).toISOString() };
          }
          return { ok: true, status: response.status, url: response.url || url, body: text, data };
        } catch (error) {
          if (error instanceof BlockedHostError) throw error;
          if (attempt < opts.retries) { await wait(opts.backoffMs * 2 ** attempt); continue; }
          s.errors += 1;
          log(`  ${source}: ${redact(url)} failed: ${error.message}`);
          return { ok: false, status: 0, url, error: error.message };
        }
      }
    } finally {
      release();
    }
  }

  function saveCache() {
    if (!cacheFile) return;
    mkdirSync(dirname(cacheFile), { recursive: true });
    // Drop entries older than 30 days so the cache doesn't grow forever.
    const cutoff = now() - 30 * 86400000;
    for (const [key, entry] of Object.entries(cache)) if (Date.parse(entry.at) < cutoff) delete cache[key];
    writeFileSync(cacheFile, JSON.stringify(cache));
  }

  return { get, stats, saveCache, robotsFor, userAgent: ua };
}

async function readCapped(response, maxBytes) {
  const text = await response.text();
  return text.length > maxBytes ? text.slice(0, maxBytes) : text;
}

// Never log keys that some APIs take in the query string.
export const redact = url => String(url).replace(/(app_key|app_id|api_key|key|token)=[^&]+/gi, '$1=…');

export const sha = text => createHash('sha256').update(text).digest('hex').slice(0, 40);
