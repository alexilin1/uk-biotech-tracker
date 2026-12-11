#!/usr/bin/env node
// Tests for scripts/link-check.mjs against a local server (no internet needed):
//
//   node tests/link-check.mjs
//
// Each case serves a small page or redirect and checks what inspectLink reports:
// parked domains, adverts that say the job has gone, "page not found" pages
// (by title or by redirect), bot checks, redirects to a job search or to another
// site, and plain 404s.

import http from 'node:http';
import { inspectLink } from '../scripts/link-check.mjs';
const pages = {
  '/ok': [200, '<title>Acme Bio</title><p>We make proteins.</p>'],
  '/parked': [200, '<title>acme.bio</title><p>This domain is for sale! Buy this domain today.</p>'],
  '/gone': [200, '<title>Job</title><p>Sorry, this position has been filled.</p>'],
  '/expired': [200, '<title>Job</title><p>The job you are looking for is no longer available.</p>'],
  '/soft404': [200, '<title>Page not found | Acme</title><p>Oops</p>'],
  '/closed': [200, '<title>Programme</title><p>Applications are now closed.</p>'],
  '/challenge': [200, '<html><head><META NAME="robots" CONTENT="noindex,nofollow"><script src="/_Incapsula_Resource?x=1"></script></head><body></body></html>'],
  '/protected': [200, '<title>Real page</title><script src="/_Incapsula_Resource?x=1"></script><p>Short real page.</p>'],
  '/search-results': [200, '<title>Search jobs</title><p>Find a job</p>'],
  '/not-found-page': [200, '<title>Acme</title><p>Nothing here</p>'],
};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/job/123456') { res.writeHead(302, { location: '/search-results' }); return res.end(); }
  if (url.pathname === '/job/777777') { res.writeHead(302, { location: '/job/777777-acme-placement' }); return res.end(); }
  if (url.pathname === '/job/777777-acme-placement') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<title>Placement</title>'); }
  if (url.pathname === '/moved') { res.writeHead(301, { location: '/en-GB/page-not-found?x=1' }); return res.end(); }
  if (url.pathname.startsWith('/en-GB/page-not-found')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<title>Smith</title><p>x</p>'); }
  if (url.pathname === '/away') { res.writeHead(301, { location: `http://127.0.0.1:${server.address().port}/ok` }); return res.end(); }
  const page = pages[url.pathname];
  if (!page) { res.writeHead(404, { 'content-type': 'text/html' }); return res.end('<title>404</title>'); }
  res.writeHead(page[0], { 'content-type': 'text/html' }); res.end(page[1]);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://localhost:${server.address().port}`;
const expect = {
  '/ok': r => r.status === 200 && !r.parked && !r.jobGone && !r.notFound && !r.blocked,
  '/parked': r => r.parked,
  '/gone': r => r.jobGone,
  '/expired': r => r.jobGone,
  '/soft404': r => r.notFound,
  '/closed': r => r.closedText && !r.jobGone,
  '/challenge': r => r.blocked && !r.parked,
  '/protected': r => !r.blocked,
  '/job/123456': r => r.movedAway,
  '/job/777777': r => !r.movedAway,
  '/moved': r => r.notFound,
  '/away': r => r.crossSite,
  '/missing': r => r.status === 404,
};
let failed = 0;
// localhost and 127.0.0.1 count as two different sites, which the redirect case relies on.
for (const [path, ok] of Object.entries(expect)) {
  const r = await inspectLink(base + path);
  const pass = Boolean(ok(r));
  if (!pass) failed++;
  console.log(pass ? 'pass' : 'FAIL', path, JSON.stringify({ status: r.status, parked: r.parked, jobGone: r.jobGone, notFound: r.notFound, blocked: r.blocked, movedAway: r.movedAway, crossSite: r.crossSite, closedText: r.closedText }));
}
server.close();
process.exitCode = failed ? 1 : 0;
