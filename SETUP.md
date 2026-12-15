# Setting up the backend

The site works without any of this: curated data comes from the repository, and accounts, live data and forms show "unavailable right now" until the steps below are done. Everything here uses free plans. No secret ever goes in the repository: each one is pasted into Supabase, Vercel or GitHub settings.

You'll need about an hour. Do the steps in order.

## 1. Create the Supabase project

1. Sign up at [supabase.com](https://supabase.com) (the Free plan is enough) and click **New project**.
2. Name: `uk-biotech-tracker`. Set a strong database password and keep it in your password manager.
3. **Region: West EU (London)**, `eu-west-2`. The privacy page says data is stored in London, so pick this one.
4. When it's ready, open **Project Settings → API Keys** and note:
   - the **Project URL** (`https://<ref>.supabase.co`),
   - the **publishable key** (`sb_publishable_…`): public, the browser uses it,
   - the **secret key** (`sb_secret_…`): private, only Vercel gets it. (Older projects show `anon` and `service_role` instead; those work too.)

## 2. Create the tables (run the migrations)

With the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) (`npx supabase@3` works without installing):

```bash
npx supabase@3 login
```

```bash
npx supabase@3 link --project-ref <ref>
```

```bash
npx supabase@3 db push
```

This runs every file in `supabase/migrations/` in order. (Without the CLI: open **SQL Editor** in the dashboard and run each migration file's contents, oldest first.)

Check: **Table Editor** lists `profiles`, `tracker_items`, `events` and the rest, each marked "RLS enabled".

When an update adds a migration (for example `20261213000000_outreach.sql`, the Outreach coach's follow-up record on `tracker_items`, and `20261214000000_outreach_reports.sql`, its opt-in fields on outcome reports), run `npx supabase@3 db push` again: it runs only the new files. Until then the site keeps working, and tracker sync carries on without the new column.

## 3. Create the robot check (Cloudflare Turnstile)

1. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com) (free) and open **Turnstile → Add widget**.
2. Name: `UK Biotech Tracker`. Hostnames: `uk-biotech-tracker.vercel.app` (add your own domain too if you use one). Widget mode: **Managed**.
3. Note the **site key** (public) and the **secret key** (private).

## 4. Set up sending email (Brevo)

Sign-in codes and the weekly digest need an email sender. Supabase's built-in sender only reaches your own team's addresses, 2 per hour, so it can't be used for real sign-ins.

1. Sign up at [brevo.com](https://www.brevo.com) (Free plan: 300 emails a day).
2. **Senders, domains & dedicated IPs → Senders → Add a sender**: use an address you own and confirm it from the email Brevo sends. If you own a domain, authenticate it under **Domains** too (better delivery; strongly recommended).
3. **SMTP & API → SMTP**: note the SMTP server (`smtp-relay.brevo.com`, port `587`), your SMTP login, and **generate an SMTP key**. Supabase uses these for sign-in codes.
4. **SMTP & API → API keys → Generate a new API key**. The digest uses it.

(Alternative: [Resend](https://resend.com), 3,000 emails a month and 100 a day free, but it needs a domain you own. Use its SMTP settings in step 5 and set `EMAIL_PROVIDER=resend` in step 6.)

## 5. Configure sign-in in Supabase

In the Supabase dashboard:

1. **Authentication → URL Configuration**
   - Site URL: `https://uk-biotech-tracker.vercel.app`
   - Redirect URLs: `https://uk-biotech-tracker.vercel.app/` (and `http://127.0.0.1:3000/` for local testing)
2. **Authentication → Sign In / Providers → Email**: keep Email enabled. Nothing else to change: sign-in is by emailed code only, and the site never asks for a password.
3. **Authentication → Emails → SMTP Settings → Enable custom SMTP**: host `smtp-relay.brevo.com`, port `587`, username = your Brevo SMTP login, password = the SMTP key, sender email = the sender you confirmed, sender name `UK Biotech Tracker`.
4. **Authentication → Emails → Templates → Magic link** (and **Confirm signup**): subject `Your UK Biotech Tracker sign-in code`; paste the body of `supabase/templates/magic_link.html`. It contains the 6-digit code (`{{ .Token }}`) as well as the link.
5. **Authentication → Rate Limits**: emails sent per hour: 30 is fine to start (each sign-in is one email; Brevo's 300/day is shared with the digest).
6. **Authentication → Attack Protection → Enable CAPTCHA protection**: provider **Turnstile**, paste the Turnstile **secret key**.

## 6. Set the Vercel environment variables

In Vercel: your project → **Settings → Environment Variables**. Add each for **Production** (and Preview if you use previews):

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | the Project URL from step 1 |
| `SUPABASE_PUBLISHABLE_KEY` | the publishable key |
| `SUPABASE_SECRET_KEY` | the secret key (keep it secret: it bypasses row level security) |
| `HASH_SALT` | a long random string, e.g. from `openssl rand -hex 32`. Never change it: outcome reports are found by it |
| `TURNSTILE_SITE_KEY` | the Turnstile site key |
| `TURNSTILE_SECRET_KEY` | the Turnstile secret key |
| `EMAIL_PROVIDER` | `brevo` (or `resend`) |
| `EMAIL_API_KEY` | the Brevo API key (or Resend API key) |
| `EMAIL_FROM` | `UK Biotech Tracker <the-sender-you-confirmed@…>` |
| `SITE_URL` | `https://uk-biotech-tracker.vercel.app` |
| `CRON_SECRET` | a long random string. Vercel sends it to `/api/cron` every day |
| `UPDATES_TOKEN` | a long random string. The GitHub Action uses it to fetch approved corrections |
| `GITHUB_DISPATCH_TOKEN` | optional: a fine-grained GitHub token for this repository only, with **Contents: read and write**, so an approval starts the pull request at once. Without it, the Action runs daily |

Then **Deployments → … → Redeploy** so the functions pick them up.

Check: `https://uk-biotech-tracker.vercel.app/api/config` shows `"configured": true`.

## 7. Set up the GitHub Actions (corrections and What’s new)

In GitHub: the repository → **Settings**:

1. **Secrets and variables → Actions → New repository secret**:
   - `SITE_URL` = `https://uk-biotech-tracker.vercel.app`
   - `UPDATES_TOKEN` = the same value as in Vercel
2. **Actions → General → Workflow permissions**: choose **Read and write permissions** and tick **Allow GitHub Actions to create and approve pull requests**.
   - `apply-updates.yml` opens a pull request with approved corrections.
   - `whats-new.yml` rebuilds `data/changes.json` and `feed.xml` on Mondays (04:47 UTC, before the digest) and after data changes, and pushes them to `main` (only those two files). If `main` is protected, allow GitHub Actions to push to it, or let it open a pull request instead.
3. Run **Actions → What's new → Run workflow** once to check it works.

## 8. Make yourself an admin

1. On the live site, click the person icon (top right), sign in with your email and the code you're sent.
2. In Supabase: **SQL Editor**, run (with your address):

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@example.com');
   ```

3. Reload the site. The account menu now has **Admin: review queues** (`#/admin`).
4. What waits for you there:
   - **Company claims** marked “Manual check needed” (the founder’s email domain didn’t match the company’s confirmed website, or it was a personal address). Check the person on the company’s website, LinkedIn or Companies House, then **Verify** or **Reject** with a short reason; the founder sees it. **Revoke** a verified claim if someone leaves; it also withdraws their live “open to interns” answer.
   - **Corrections** from verified founders. **Approve** sends them to the “Apply company updates” action, which opens a pull request changing `data.js`; merge it to publish.
   - **Open to interns**: answers go live at once; **Withdraw** one that looks wrong. Every decision is in the **Audit log**.
   - **Outcome reports**: approve or reject each report; a tip needs its own yes or no (approve "report and tip" or "report, not tip"). Reject tips that name people, include contact details or are unkind.
5. Once there are 30 or more approved reports, run `node scripts/calibrate.mjs` on your own computer with `SUPABASE_URL` and `SUPABASE_SECRET_KEY` set in the shell (never in a file in the repo) to see suggested model weights. Change `model.js` by hand only if you agree, and say so on the Method page.

Nobody can make themselves an admin from the site: the role column can't be changed from the browser.

## 9. Load the researched events

The daily cron copies `data/events.json` into the database. To do it at once, open **Vercel → your project → Settings → Cron Jobs** and click **Run** next to `/api/cron`.

- The events page reads `data/events.json` directly, so researched events show even before this step, or if the backend is down. The database copy is for the admin queue and for approved suggestions.
- To change or remove a researched event (for example, it was cancelled), edit `data/events.json` and run `node scripts/check-data.mjs --no-links`. The site shows the change as soon as Vercel deploys it; the database copy is unpublished at the next cron run. Rejecting a researched event in **Admin** changes only the database copy, not the page.
- Suggested events wait in **Admin → Events** until you check the organiser's page and approve them.

## 10. Set up the placement agents

The agents (README → "The placement agents") run as a GitHub Action and write to Supabase with the secret key.

1. Run the newest migration, `supabase/migrations/20261215000000_agents.sql`, the same way as in step 2. It adds `discovered_postings`, `agent_runs`, `agent_flags` and the public view `public_live_postings`.
2. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**:
   - `SUPABASE_URL`: the same as in Vercel.
   - `SUPABASE_SECRET_KEY`: the same as in Vercel. This key bypasses row level security, so it now lives in two places (Vercel and GitHub); rotate it in both if it leaks.
   - `AGENTS_CONTACT_EMAIL`: an address site owners can write to about the bot. It goes in the User-Agent of every request, so use one you're happy to be public.
   - Optional: `ANTHROPIC_API_KEY` for the Haiku check of unclear postings (capped; see README → Cost). Without it the rules decide alone.
   - Optional, and only with the provider's written permission (their robots.txt disallows bots today): `REED_API_KEY`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`.
3. **Actions → Placement agents → Run workflow** with **dry run** ticked. Read the job summary: what it found, what it would publish, what it would queue.
4. Run it again without dry run. After that it runs daily at 04:40 UTC.
5. To stop automatic publishing at any time: `#/admin` → Agents → **Turn automatic publishing off**.

## 11. Check it all

- `/api/config` says `"configured": true`.
- Signing in emails you a code, and the account menu shows your email.
- **Download my data** gives a JSON file; **Delete my account and data** removes it (try with a second address).
- **Method → Suggest a startup → Send to us** arrives in `#/admin`.
- **Placements → Seen a placement on LinkedIn? → Send** arrives in `#/admin` → Discovered after the next agents run.

## Keeping it free

- Supabase pauses a Free project after a week with no activity. The daily cron (`/api/cron`) queries the database, which counts as activity.
- See README → "Free tiers and limits" for each service's limits and when we'd reach them.

## Local development

```bash
npx supabase@3 start
```

```bash
cp .env.example .env.local
```

Fill `.env.local` from `npx supabase@3 status` (the publishable and secret keys), then:

```bash
node scripts/dev-server.mjs
```

The site is at `http://127.0.0.1:3000/` with the functions on `/api`. Sign-in emails land in the local email catcher at `http://127.0.0.1:54324`. Without a Turnstile key, local forms skip the robot check (it can't be skipped in production).

Tests:

```bash
node --test --test-concurrency=1 tests/backend/*.test.mjs
```

```bash
E2E_SUPABASE=1 node tests/e2e-backend.mjs
```
