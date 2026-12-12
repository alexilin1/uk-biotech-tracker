// Settings for the /api functions, read from environment variables (set in
// Vercel: SETUP.md, step 4). Nothing secret is ever in the repository.
//
// Files and folders starting with "_" inside /api are not turned into
// functions by Vercel, so this folder is shared code only.

const env = name => (process.env[name] || '').trim();

export const settings = () => ({
  supabaseUrl: env('SUPABASE_URL').replace(/\/+$/, ''),
  // The public key the browser uses (sb_publishable_… or the legacy anon key).
  publishableKey: env('SUPABASE_PUBLISHABLE_KEY') || env('SUPABASE_ANON_KEY'),
  // The secret key (sb_secret_… or the legacy service_role key). Server only.
  secretKey: env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY'),
  turnstileSiteKey: env('TURNSTILE_SITE_KEY'),
  turnstileSecret: env('TURNSTILE_SECRET_KEY'),
  // Salt for hashing user ids on outcome reports and IP addresses in rate limits.
  hashSalt: env('HASH_SALT'),
  siteUrl: (env('SITE_URL') || 'https://uk-biotech-tracker.vercel.app').replace(/\/+$/, ''),
  emailProvider: env('EMAIL_PROVIDER'), // brevo | resend | test
  emailApiKey: env('EMAIL_API_KEY'),
  emailFrom: env('EMAIL_FROM'), // e.g. "UK Biotech Tracker <digest@example.org>"
  cronSecret: env('CRON_SECRET'),
  updatesToken: env('UPDATES_TOKEN'),
  githubDispatchToken: env('GITHUB_DISPATCH_TOKEN'),
  githubRepo: env('GITHUB_REPOSITORY') || 'alexilin1/uk-biotech-tracker',
  production: env('VERCEL_ENV') === 'production',
  // Tests only: where to verify captcha tokens and send emails. Ignored in production.
  turnstileVerifyUrl: env('VERCEL_ENV') === 'production' ? '' : env('TURNSTILE_VERIFY_URL'),
  emailTestUrl: env('VERCEL_ENV') === 'production' ? '' : env('EMAIL_TEST_URL'),
});

// The backend is "set up" once the database is reachable with both keys and
// the hash salt exists. Until then every function answers 503 and the site
// shows its "unavailable right now" state.
export const isConfigured = (s = settings()) => Boolean(s.supabaseUrl && s.publishableKey && s.secretKey && s.hashSalt);
