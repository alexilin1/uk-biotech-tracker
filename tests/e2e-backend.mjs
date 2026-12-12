#!/usr/bin/env node
// Browser tests for everything that uses the backend, in two modes:
//
//   node tests/e2e-backend.mjs
//     The backend is mocked: a fake Supabase (tests/fake-supabase.mjs) for
//     sign-in and own-row data, and /api answered in the browser by the mock
//     below. Needs no database.
//
//   E2E_SUPABASE=1 node tests/e2e-backend.mjs
//     Against a local Supabase (`supabase start`), with the real /api
//     functions. Sign-in codes are read from the local email catcher.
//
// Both modes also check the site with the backend switched off.

import { createRequire } from 'node:module';
import { checks } from './e2e-backend-flows.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
}

const LOCAL = Boolean(process.env.E2E_SUPABASE);
let failures = 0;
export const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures += 1;
};

const setups = [];
// 1. The site with no backend at all (as on Vercel before setup).
setups.push(async () => {
  for (const name of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY', 'HASH_SALT']) delete process.env[name];
  const { createServer } = await import('../scripts/dev-server.mjs');
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { name: 'backend off', base: `http://127.0.0.1:${server.address().port}/`, mode: 'off', close: () => server.close() };
});

// 2. Mocked or local backend.
setups.push(async () => {
  if (LOCAL) {
    const { startApi } = await import('./backend/api-harness.mjs');
    const { MAILPIT, rest } = await import('./backend/helpers.mjs');
    // Repeated runs from 127.0.0.1 would hit the hourly form limit: start clean (local only).
    await rest('service', 'rate_limits?count=gte.0', { method: 'DELETE' });
    const api = await startApi();
    return { name: 'local Supabase', base: `${api.base}/`, mode: 'local', mailpit: MAILPIT, close: () => api.close() };
  }
  const { startFakeSupabase } = await import('./fake-supabase.mjs');
  const { createServer } = await import('../scripts/dev-server.mjs');
  const fake = await startFakeSupabase();
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { name: 'mocked backend', base: `http://127.0.0.1:${server.address().port}/`, mode: 'mock', fake, close: () => { server.close(); fake.close(); } };
});

const browser = await chromium.launch();
for (const setup of setups) {
  const env = await setup();
  console.log(`\n# ${env.name}`);
  try {
    await checks(browser, env, check);
  } catch (error) {
    check(`${env.name}: ran without crashing`, false, error.stack?.split('\n').slice(0, 3).join(' '));
  }
  env.close();
}
await browser.close();
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
