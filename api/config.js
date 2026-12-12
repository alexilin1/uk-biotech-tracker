// GET /api/config: what the browser needs to use the backend, all of it public:
// the Supabase project URL, its publishable key and the Turnstile site key.
// { configured: false } until the backend is set up (SETUP.md).

import { isConfigured, settings } from './_lib/env.js';
import { handler, send } from './_lib/http.js';

export default handler(['GET'], async (req, res) => {
  const s = settings();
  const body = isConfigured(s)
    ? { configured: true, supabaseUrl: s.supabaseUrl, publishableKey: s.publishableKey, turnstileSiteKey: s.turnstileSiteKey || null }
    : { configured: false };
  send(res, 200, body, { 'cache-control': 'public, max-age=60, s-maxage=600' });
}, { needsDatabase: false });
