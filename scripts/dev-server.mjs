#!/usr/bin/env node
// Local development server: serves the site and runs the /api functions the
// way Vercel does, so the whole thing works against a local Supabase.
//
//   supabase start                       # local database, auth and email catcher
//   node scripts/dev-server.mjs          # http://127.0.0.1:3000
//
// Settings come from the environment, or from .env.local (git-ignored), e.g.:
//   SUPABASE_URL=http://127.0.0.1:54321
//   SUPABASE_PUBLISHABLE_KEY=sb_publishable_…   (from `supabase status`)
//   SUPABASE_SECRET_KEY=sb_secret_…
//   HASH_SALT=any-long-random-string
// Without them the site runs with the backend "unavailable", as it would on
// Vercel before setup.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml',
  '.json': 'application/json', '.ics': 'text/calendar',
};

export function loadEnvFile(file = join(root, '.env.local')) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^"(.*)"$/, '$1');
  }
}

const API_NAMES = /^\/api\/([a-z-]+)$/;

// Adds the few helpers Vercel's Node runtime has that our handlers might use.
export function createServer({ apiDir = join(root, 'api') } = {}) {
  return http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const path = decodeURIComponent(url.pathname);
    if (path === '/_vercel/insights/script.js') {
      response.writeHead(200, { 'content-type': 'text/javascript' }).end('');
      return;
    }
    const api = API_NAMES.exec(path);
    if (api) {
      const file = join(apiDir, `${api[1]}.js`);
      if (!existsSync(file)) return response.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"Not found."}');
      try {
        const module = await import(pathToFileURL(file).href);
        await module.default(request, response);
      } catch (error) {
        console.error(error);
        if (!response.headersSent) response.writeHead(500).end();
      }
      return;
    }
    const file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root) || /^[\\/](\.|api[\\/]|supabase[\\/]|node_modules[\\/])|[\\/]\./.test(file.slice(root.length - 1))) return response.writeHead(403).end();
    try {
      response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(await readFile(file));
    } catch {
      response.writeHead(404).end();
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadEnvFile();
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
}
