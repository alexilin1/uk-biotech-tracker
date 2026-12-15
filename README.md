# UK Biotech Tracker

A website mapping early-stage UK biotech startups, so students can find early internships and investors can spot companies sooner. Live at https://uk-biotech-tracker.vercel.app.

Company data comes from public funding announcements, university and incubator pages, UKRI's Gateway to Research and Companies House (each company links to its sources). Estimates are a rough published model, not facts about any company and not investment advice.

## Features

- **Companies** (home): a one-line pitch, the live number of startups, search as the main action, and a dot field drawn from the data (one dot per company, grouped by field, sized by internship chance). Below it, "Recently funded" cards, then the full list.
- **The list**: every company with its field, place, latest round, internship chance (with its likely range and a "Why" breakdown), potential and confidence. A small link icon after the name opens the company's website, where one is confirmed.
  - Filters: field, location, university or institute, and stage.
  - Quick chips: "Funded in last 6 months", "Hiring signal", "University spinout", "Internship chance ≥ 30%", "Has website" and "Has careers page".
  - Sorts. Group headings appear when sorted by date, location or field.
  - Comfortable or compact rows.
  - Filters and sort live in the URL (`#/?origin=cambridge&spinout=1&sort=intern`), so a filtered list can be shared.
  - "Export view" downloads the companies on screen as CSV, with their website, careers page and LinkedIn links.
- **Company pages** (`#/company/<slug>`):
  - Website, Careers and LinkedIn buttons under the name, each only where the link is confirmed (see `research/websites/`).
  - Three big figures, then About, Funding, People, Estimates and "Write my email".
  - Each page shows "Updated <month year>". Companies added in the last 30 days get a "New" badge.
- **Write my email**, the Outreach coach (company and programme pages; rules in `outreach-rules.js`):
  - A guided form, prefilled from the For you profile and our data: the situation (startup founder, academic spinout / lab, big company after applying, advice chat, met at an event, reply to their reply), the recipient (picked from the company's leaders, with the CSO suggested for lab work and the CTO for data), "One specific thing I noticed" (with prompts from the company's own data), a proof point and link, what you can offer, when, and the tone.
  - A live preview with three subject options, a word meter (50–120 words green, up to 150 amber, then red) and a checklist that updates as you type: specific opener, one question, length, proof link, no placeholders, no banned phrases (including asking for a call), no attachment mention, the name spelled as in our data, and the subject. Each failed check has a short tip.
  - "Open in Gmail", "Open in Outlook", "Email app" (mailto) and Copy. Nothing is sent from the site, and only to one person at a time.
  - Public places to find the person (website, careers page, LinkedIn, Companies House, the news source) and "How to find the right email". Email addresses are never listed or guessed.
  - "Mark as sent" (with the date) records the email on My list: the date, who it went to (their role), the situation, the subject style and the word count. Never the email address. It stars the company, sets "Emailed" and schedules two follow-ups. Setting "Emailed" on My list records it too, from the saved draft.
- **How to write a cold email that gets replies** (`#/outreach`, `views-outreach-guide.js`), linked from the builder, My list, "Follow-ups due" and the footer: who to email, the five-part structure with a good and a bad example annotated line by line, subject lines, follow-ups and when to stop, switching to LinkedIn or events, what "not now" means, pay and the National Minimum Wage, and staying professional (one person per company at a time). Each claim cites its source (Gong Labs, Reply.io, Hunter, Belkins, Simplify, Dorm Room Fund, GOV.UK) in a numbered list at the end, paraphrased. Once enough people opt in, it also shows anonymous reply rates from outcome reports (`public_outreach_results`).
- **My list** (`#/tracker`), the outreach tracker:
  - Star a company to track it from "Not contacted" to "Emailed", "Replied", "Call / interview", "Offer" or "No", with the date of the last change and a note.
  - **Follow-ups due**, at the top of My list (rules in `outreach-rules.js`, logic in `outreach-followups.js`): follow-up #1 a week after the email and #2 two weeks after that (21 days), never more. Each comes drafted in the same voice, with a "Re:" subject so it stays in the thread, under 60 words with a counter. #1 brings a new angle (a small idea, something new you've done, or the company growing when our data says so). Send it with Gmail, Outlook, your email app or Copy, then "I've sent follow-up #1".
  - "Add reminders to calendar" downloads an `.ics` file with an all-day reminder for each follow-up still to send.
  - A week after #2 with no reply: a LinkedIn note (300-character counter, a LinkedIn people search rather than a guessed profile) and up to three matching upcoming events. Then "Closed: no reply" in one click, which sets "No" and links to the anonymous outcome report with "No reply" picked.
  - "They replied" stops the sequence at once: choose what they said (call, offer, asked for more, not now, no), which sets the status, then "Draft your reply" opens the builder on "Reply to their reply" in the same thread.
  - Dates are calendar days in your own time zone, so clock changes never move a due date. Without a sent record, the old "Follow up" badge still appears after 7 days on "Emailed".
  - **Your outreach plan** (logic in `outreach-stats.js`): a weekly goal of new emails (5 by default, editable; follow-ups don't count), progress for this week (Monday to Sunday) and the streak of weeks at the goal; the funnel from researched to emailed, followed up, replies, calls and offers; and reply rates by situation and by subject style, once 5 or more of a kind are marked as sent, labelled as noisy. It's all worked out in the browser.
  - "Export my list" and "Import" move the list between browsers as CSV.
  - Signed in (optional), the shortlist, tracker and saved programmes sync with the account. On sign-in this browser and the account are merged: for each company or programme the newest change wins, and notes from both sides are kept. Changes made offline wait in a queue and go when the browser is back online. Signing out keeps the copy in this browser. The account menu shows the sync status.
- **For you** (`#/for-you`, linked from the hero and the menu): a quiz that takes under 30 seconds (course, year, placement year, skills, fields, places, timing, visa sponsorship), then one ranked list of startups and programmes together.
  - Each result is labelled Startup or with its programme type, and says why it matches, e.g. "Cell culture · Cambridge · Seed-funded in the last 6 months · Internship chance 43%".
  - Startups whose founders have confirmed they're open to interns get a boost and a badge.
  - Closed programmes, and ones that don't fit (year group, placement degree, visa), are hidden behind "Show closed and not-eligible", with the reason.
  - Star startups and save programmes from the list. "Edit my answers" and "Clear". The answers stay in this browser and, when signed in, in the account.
  - Scores are a ranking aid built in `match.js`, not a probability.
- **What’s new** (`#/new`): what changed on the tracker, week by week: new startups and funding rounds, hiring news, confirmed websites and careers pages, new internships and placements, opened applications, confirmed dates and adverts taken down. Each links to its page and its source.
  - Follow it by RSS (`feed.xml`, linked in the page head and the footer) or by a weekly email (double opt-in, unsubscribe link in every email, sent only in weeks with news).
  - Nothing is written by hand: `scripts/build-changes.mjs` compares each commit to `data.js` and `programmes.js` since launch with the one before, and reads confirmed opening dates.
- **Events** (`#/events`): UK life science networking evenings, careers fairs, talks and conferences for the next six months, each checked on the organiser's own page (`data/events.json`; how they were found and what was left out is in `research/events/coverage.md`).
  - Grouped under month headings. Filters for type and city, plus "Free only", "Online", "Student friendly" and "Show past events" chips, all kept in the URL (`#/events?type=Careers+fair&free=1`).
  - Each event has Register, the organiser's page and "Add to calendar" (`.ics`); "Add these to my calendar" downloads every event on screen in one file.
  - Events that have ended are hidden automatically (shown greyed out with "Show past events").
  - "Student friendly" always says why, from the organiser's page. A startup page lists an event only when its source names that startup (`companySlugs`).
  - "Suggest an event" (with the backend set up) goes to the admin's Events queue and appears once approved.
- **For founders** (`#/for-founders`, and "Is this your company? Update it" on every company page, which opens `#/manage/<slug>`):
  - A founder signs in with their work email. The claim is verified at once ONLY if the email's domain is the company's confirmed website domain (or a subdomain), the domain isn't a free email provider, and it isn't a shared domain (universities, NHS, gov.uk, site builders) or one used by two companies (`api/_lib/claims.js`). Otherwise it goes to the admin queue as "Manual check needed", and the founder sees the reason and the status.
  - Verified founders can say whether they're **open to interns**: roles (lab, data, business, other), timing, paid (with a short minimum-wage explanation linking GOV.UK), how to apply, and a valid-until date of at most 6 months. It's live at once, logged in the audit log, and an admin can withdraw it; it expires by itself.
  - A live "yes" shows the badge "Open to interns · confirmed by the founders, Mar 2027", the details on the company page, a quick filter "Open to interns (confirmed)" (shown once there's one), the sort "Open to interns first", and +30 points to the internship chance, capped at 65% (shown in "Why X%" and on the Method page).
  - **Corrections**, each with a source link, go to the admin's Corrections queue; approved ones are written into `data.js` by the "Apply company updates" action as a pull request.
- **Outcome reports** ("What students report" on every company page):
  - Signed-in students report what happened when they wrote to a company: no reply after 2+ weeks, "not now", a call or interview, or an internship or project; the month, how they made contact (email, LinkedIn, event, careers page), their year group and an optional one-line tip.
  - The form is on the company page, and My list links to it for any company past "Not contacted". After 14 days in "Emailed" the tracker nudges: "No reply after 2 weeks? Report it".
  - Reports are stored under a salted hash of the user id, never the id; they go to the admin queue (tips are approved separately) and their author can delete them. One report per company and month per student.
  - Opt-in, unticked by default: if the Outreach coach has a sent record for the company, a box adds how the email was written: the situation, its word count and how many follow-ups went first. Nothing else (no subject, no names). These show only as totals on the outreach guide, once 30 approved reports carry them, and only for groups of 5 or more (`public_outreach_results`, migration `20261214000000_outreach_reports.sql`). Never per person or per company.
  - A company's summary (counts and shares, approved tips) appears only once it has 3 approved reports. Once there are 30 in all, the Method page compares predicted with reported by band (bands under 3 reports show no figures); this is computed on the server so no smaller counts leave it.
  - `node scripts/calibrate.mjs` (with `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the environment, or `--file reports.json`) prints the same comparison and suggested weights from a ridge-regularised least-squares fit. It changes nothing: a person decides.
- **Internships & placements** (`#/programmes`): a separate section for structured programmes at established companies and institutes (summer internships, years in industry, spring weeks, insight days), for UCL students first and UK life science students in general.
  - The deadline badge comes first on every row, worked out from today's date: "Closing in X days", "Open", "Opens soon", "Expected (not confirmed)", "Rolling", "Dates not published" or "Closed". The default order is closing soon, open, opening soon or expected, no dates, then closed (greyed out, kept for next year).
  - Filters for type, kind of work, sector, location, year of study, "Paid (published)", "International students eligible (stated)" and "Confirmed dates only", plus search. All kept in the URL (`#/programmes?type=Year+in+industry&confirmed=1`).
  - A timeline view (`#/programmes?view=timeline`): one row per programme across 12 months, with expected windows drawn dashed.
  - Programme pages (`#/programmes/<id>`) and company pages (`#/programmes/company/<slug>`). A company page lists startups only where `data.js` already names that organisation as an investor or origin.
  - Each employer's early-careers page is linked from its pages. When an advert has been taken down, its main button goes to the live careers page we found for it, or else to that early-careers page, never to the dead advert.
  - A short guide (`#/programmes/guide`): how a year in industry works, UCL routes, month by month, application stages and right to work. Every claim is cited.
  - "Add to my applications" saves a programme to the second tab of My list (`#/tracker/programmes`), with stages from Interested to Offer or Rejected, the date of the last change and a note. Export as CSV, or download an `.ics` calendar of confirmed opening and closing dates (for one programme or all saved ones).
- **Investors** (`#/investors`): every investor named in the companies' latest rounds, with the companies it backed and a count. "Show in list" filters the list to that investor.
- **Fields** (`#/fields`): how the companies split by field and stage.
- **Method** (`#/method`):
  - Where the data comes from and how each estimate is calculated.
  - "Suggest a startup", which opens a pre-filled GitHub issue.
- Light and dark mode, following the device until the switch in the header is used.
- **The look: a lab notebook.** Warm paper (`#F4F1EA`) with a graphite dark mode, ink rules instead of cards, one signal colour (`#FF4F00`), a stain colour per field, IBM Plex Sans and Mono, specimen-label IDs and numbered sections. The home page's figure is a gel: one lane per field, one band per startup. `design/style-tile.html` shows the system.
- **Motion and feedback** (`motion.js`, tokens at the top of `styles.css`), after the 12 principles of animation and the 8 laws of UX; [design/principles.md](design/principles.md) maps all 20 to where they live, with frame strips. Only `transform` and `opacity` move; durations are 100–250 ms; with reduced motion, changes are instant but ticks and messages stay.
  - Starring: the star squashes, a dot arcs into "My list" and the count ticks up. Unstarring stays quiet.
  - Used most, animated least: typing, sorting and filtering barely move (the 370-row list only crossfades). Rare moments (a first email sent, a first reply, an offer) get a short burst.
  - Wrong input shakes once and says why; exports and calendar files fill a progress bar, then tick; reports and claims update at once and roll back with a message if sending fails.
  - Every control answers a 44 × 44 px tap; forms accept "15 jan", "1.5m" and links without https:// and show the tidy value back.
  - Searches forgive messy input (`forgiving.js`): any case, accents, "&" or "and", word order, one typo, and aliases such as "cambs" or "ucl spinout".
  - Shortcuts people know from other sites: "/" jumps to the search, Ctrl K / ⌘K opens the palette, Escape closes things.

Everything you add (shortlist, tracker, email details, theme, row density) stays in your browser's localStorage. Signing in is optional: it syncs your lists between devices. The site has no analytics and no tracking cookies. What the optional backend stores is on the Privacy page (`#/privacy`).

## Architecture

```
 Browser (static files, no build step)
 ├─ data.js, programmes.js, data/*.json ── curated data, always works
 ├─ localStorage (bt-*) ────────────────── lists, answers, settings, always works
 ├─ vendor/supabase-js.mjs ─────────────── sign-in + own rows, loaded only when needed
 │        │                                     │
 │        │ HTTPS (RLS: own rows only)          │ GET /api/live (cached 5 min)
 │        ▼                                     │ POST /api/* (checked forms)
 │   Supabase (London) ◄─── secret key ─── Vercel functions /api (London)
 │   Postgres + Auth                        config · live · submit · founder · reports ·
 │   tables with RLS, public views          admin · account · subscribe · cron · updates
 │                                          (cron daily: expire openings, load events, digest)
 │                                               │            │
 │                              Cloudflare Turnstile   Brevo (email)
 │
 GitHub Actions
 ├─ Tests (every push): unit, browser (backend off + mocked), RLS + API on a local Supabase
 ├─ Weekly data check (links, Companies House, events)
 ├─ What's new (Mondays + data pushes): git history → data/changes.json + feed.xml
 └─ Apply company updates (daily): approved corrections → data.js → pull request
```

- **The site never depends on the backend.** If `/api/config` says it isn't set up, or a call times out, backend features show "unavailable right now" and everything else carries on.
- **Who can do what** is written down at the top of `supabase/migrations/20261212000000_foundation.sql`: row level security on every table; the browser reads and writes only its own quiz answers and tracker; the public reads only views of safe columns; every checked write goes through a function (captcha, rate limit, schema, HTML stripped, links only in link fields, length caps); admin decisions are checked on the server and logged.
- **data.js and programmes.js stay the source of truth.** Founders' corrections become pull requests; only "open to interns", outcome summaries, events and counts are live data layered on top.
- Setup is in [SETUP.md](SETUP.md).

## Free tiers and limits

Checked 12 Dec 2026. Free tiers change, so check each pricing page once a year.

| Service | What we use it for | Free allowance | When we'd reach it |
| --- | --- | --- | --- |
| [Supabase Free](https://supabase.com/pricing), London | accounts, tracker sync, submissions, reports, audit log | 500 MB database per project, 50,000 monthly active users, 5 GB egress + 5 GB cached egress a month, 2 projects. Paused after 7 days without activity | A user's synced tracker is a few KB, so the database lasts well past 50,000 accounts. Egress first: about 10,000 active signed-in users a month. The daily cron keeps the project from pausing |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby), `lhr1` | the static site, 10 `/api` functions, the daily cron | 100 GB Fast Data Transfer, 1M function invocations, 4 hours of Active CPU a month; at most 12 functions. When a limit is hit, the project is **paused** (not billed) | A first visit is about 330 KB gzipped (repeat visits far less), so roughly 300,000 visits a month. `/api/config` and `/api/live` are cached at the edge (5–10 minutes), so invocations stay low. Hobby is for non-commercial use only |
| [Cloudflare Turnstile Free](https://developers.cloudflare.com/turnstile/plans/) | robot check on sign-in and forms | unlimited challenges in Managed mode, up to 20 widgets, 10 hostnames per widget | Not in practice: we use one widget |
| [Brevo Free](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans) | sign-in codes (through Supabase SMTP) and the weekly digest | 300 emails a day | **The first limit we'd hit.** The digest sends at most 250 a day (`DAILY_CAP` in `api/_lib/digest.js`) and sends the rest the next day, so with 1,000 subscribers a Monday digest takes 4 days. Sign-ins are capped at 30 an hour in Supabase. Next step: Resend's free plan as well (100 a day), or Brevo's paid plan |
| GitHub | code, Actions (data checks, What's new, corrections pull requests) | Actions minutes are free for public repositories | No limit we'd reach |

## Files

- `index.html`: page markup, and the meta and sharing tags.
- `styles.css`: the one stylesheet. Design tokens (colours for light and dark, type, spacing, radii, motion) are at the top.
- `app.js`: state, routing and events (an ES module).
- `views-list.js`, `views-company.js`, `views-tracker.js`, `views-investors.js`, `views-reference.js`: render functions that turn data into HTML.
- `ui.js`: small render pieces shared by the views (chips, monograms, bars, stars, badges). `icons.js` holds the Lucide icons the site uses, inlined.
- `filters.js`: filtering, sorting and grouping the list, and the quick filters and universities.
- `model.js`: the estimates (team size, internship chance, confidence, potential). It has no DOM, so it also runs in Node.
- `outreach-rules.js`: the Outreach coach's rules (word bands, subjects, banned phrases, variants, follow-up days); tune them here. `outreach.js`: builds and checks the emails (pure functions). `app-outreach.js`: the builder on company and programme pages, and "Mark as sent". `outreach-followups.js`: the sent record, follow-up dates, follow-up drafts, the LinkedIn note and reminders (pure functions). `app-followups.js`: "Follow-ups due" on My list. `ics.js`: calendar file helpers. `outreach-stats.js`: the weekly goal, streak, funnel and reply rates (pure functions). `app-plan.js`: "Your outreach plan" on My list. `views-outreach-guide.js`: the cold email guide and its sources. `motion.js`: motion and feedback (the star, hit areas, busy buttons, shortcuts). `forgiving.js`: forgiving search and input tidying (pure functions). `tracker.js`: tracker statuses, follow-ups and CSV import/export. `investors.js`: investors read from each company's data. `freshness.js`: "Updated" and "New". `export.js`: "Export view". `suggest.js`: the GitHub issue link. `csv.js`: reading and writing CSV.
- `storage.js`: what's kept in localStorage.
  - `bt-stars`: the shortlist.
  - `bt-tracker`: status, date and note per company. It is filled in from `bt-stars` on first load, so older shortlists carry over.
  - `bt-applications`: saved programmes, with stage, date and note. Separate from the startup tracker.
  - `bt-me`: email details.
  - `bt-sync-meta` and `bt-sync-queue`: when each list item last changed here, and the changes still to send to the account (`sync.js`; the merge rules are in `tracker-sync.js`).
  - `bt-profile`: the "For you" answers and when they were last changed (newest wins when syncing with the account).
  - `bt-theme` and `bt-density`: display choices.
- An inline script at the top of `index.html` applies a saved light or dark theme before the page draws.
- `gel.js`: the gel figure on the home page and the Fields page: one lane per field, one band per startup, placed by stage and round size. Plain HTML and CSS; lanes filter the list.
- `design/style-tile.html`: the style tile for the lab-notebook look (palette with contrast ratios, stains, type, buttons, chips, rows). Open it through the local server; add `?theme=dark` for dark mode. `design/principles.md`: the 20 principles and where each lives; `design/principles/`: frame strips (`node scripts/record-motion.mjs`); `design/before-after/`: every page at 1440 and 390 px, light and dark (`node scripts/shoot-pages.mjs design/before-after/after`).
- `data.js`: one object per company. The field list is at the top of the file. Every value needs a public source; leave a field empty rather than guess.
- `programmes.js`: one object per programme (internships and placements). The field list is at the top of the file. `programmes-model.js` works out status badges, sorting, filters and the timeline; `applications.js` holds the application stages, the CSV and the `.ics` calendar; `programme-links.js` finds startups linked to an organisation; `app-programmes.js`, `views-programmes.js` and `views-guide.js` are the section's events and pages.
- `fonts/`: IBM Plex Sans and Mono, served from the site itself (SIL Open Font License, `fonts/IBM-PLEX-OFL.txt`), and the Lucide icon licence.
- `assets/illustrations/`: 16 engraved drawings (4 section plates, 8 field specimens, 4 states), made with Higgsfield (FLUX.2 Pro) and traced to SVG by `python3 scripts/slice-sheets.py` from the sheets in `design/source/higgsfield/`. Ink is `currentColor`, the orange is `--colour-signal`; `illustrations.js` inlines each one lazily. Prompts and credits: `design/higgsfield-prompts.md`, `design/higgsfield-log.md`; screenshots in `design/before-higgsfield/` and `design/after-higgsfield/`.
- `og-image.png`: the picture shown when the site is shared. `scripts/make-og-image.mjs` redraws it from the data, with Pl. 1.
- `changes-model.js`: the kinds of change and grouping by week; `app-new.js`: the `#/new` page and email signup. `scripts/build-changes.mjs` writes `data/changes.json` and `feed.xml` (run by `.github/workflows/whats-new.yml` every Monday and after data changes; it needs the full git history). The digest email is built in `api/_lib/digest.js` and sent by the daily cron on Mondays to Wednesdays (at most 250 a day, inside Brevo's 300).
- `match.js`: the "For you" scoring (pure functions); `app-for-you.js`: the quiz and results page.
- `data/skill-keywords.json` and `scripts/tag-skills.mjs`: the `skills` tags on each startup and programme (wet lab, cell culture, molecular biology, chemistry, data/Python, AI/ML, business, communication). The script matches the keyword map against each record's field, description, kinds of work and programme text, writes the tags into `data.js` and `programmes.js`, and writes `research/skills/skill-tags-review.csv` for a human check. Run `node scripts/tag-skills.mjs` after adding records; `--check` fails if any tag is out of date. Edit the keyword map, not the tags.
- `scripts/check-data.mjs`: the data check (below). `scripts/link-check.mjs` opens one link and says what it found; the check uses it for every link.
- `tests/e2e.mjs`: browser tests (below). `tests/link-check.mjs`: tests for the link checker, against a local server.
- `research/`: the research database and how it was built (see `research/README.md`). `.vercelignore` leaves the working files out of the deployed site.
- Backend (optional; see [SETUP.md](SETUP.md)):
  - `backend.js`: loads `/api/config`, the vendored supabase-js (`vendor/`, rebuilt by `scripts/vendor-supabase.mjs`), sign-in, `/api` calls and cached live data. `captcha.js`: Cloudflare Turnstile. `account.js`: the account menu. `forms.js`: sending checked forms. `app-admin.js`: `#/admin`. `nav.js`: the mobile menu.
  - `api/`: Vercel functions in plain Node (no dependencies). `api/_lib/` is shared code (not deployed as functions): settings, database calls, validation, captcha, rate limits. Hobby plans allow 12 functions, so related actions share one function.
  - `supabase/migrations/`: the database, row level security and public views. `supabase/seed.sql`: the local seed. `supabase/templates/`: the sign-in email.
  - `company-fields.js`: what founders can correct; `scripts/apply-updates.mjs` writes approved corrections into `data.js`.
  - `scripts/dev-server.mjs`: the site plus `/api` locally.

## Run locally

It's a static site with no build step. Serve the folder with any local web server, for example:

```bash
python3 -m http.server
```

## Add or update a programme

Every programme needs a public source, ideally the company's own careers page. Job boards are fine for finding programmes; confirm each one on the company's site before adding it. Never guess dates, pay or eligibility: leave a field empty or `not stated`.

1. Add or edit the object in `programmes.js`. The field list is at the top of the file. Give it a lower-case `id` that includes the cycle (e.g. `gsk-chemistry-placement-2028`).
2. Set `cycle` to the application cycle the record is for, e.g. `Summer 2028` or `Placement 2028–29`.
3. Dates:
   - `dateStatus: 'confirmed'` only when the date is on the official page for that cycle. Use `YYYY-MM-DD`, or `YYYY-MM` when the page gives only the month.
   - `'expected'` when you only know last year's timing: leave `opensDate` and `closesDate` empty and fill in `expectedWindow: { opens: 'YYYY-MM', closes: 'YYYY-MM', basis: 'what the page says' }`. The site labels it "Expected: usually opens …".
   - On any other programme, `expectedWindow` is the likely window of the **next** round (for example 2028–29), worked out from this round's real dates: same months, one year on, with a `basis` that says so. The programme page shows it as "Next round". `check-data.mjs` checks the format and that it comes after this round's dates.
   - `'rolling'` when the company reviews applications as they come in; `'unknown'` when nothing is published.
   - If the company says it may close early or "when filled", put its words in `closesEarly`.
4. Set `lastVerified` to today's date.
5. Run `node scripts/check-data.mjs --no-links`, then `node scripts/export-programmes.mjs` to refresh `research/programmes/programmes.json` and `summary.md`.

### Refreshing for a new cycle

The data check warns when a record's cycle is over (after 30 September of its last year) or when it hasn't been checked for 60 days. Each autumn:

1. For each programme, open its company page. If the new cycle's advert is up, change `id`, `cycle`, the dates (with `dateStatus: 'confirmed'`), `applyUrl` and `sourceUrl`.
2. If the new advert isn't up yet, move last cycle's dates into `expectedWindow` with `dateStatus: 'expected'` and a `basis` such as "2027 intake: opened 12 September, closed 6 October 2026". Don't copy them in as confirmed.
3. If the company no longer runs the programme, remove it and note it in `research/programmes/coverage_log.md`.

When a link check finds an advert gone (404 or 410, a "page not found" page, or a notice that the job is filled or no longer available), don't delete the record or its `sourceUrl`: add `sourceRemoved: 'YYYY-MM-DD'`. The badge then reads "Advert taken down" (unless the record's own dates already say closed or opening later) and the check stops fetching that link. Point `applyUrl` at the company's live careers page if you've confirmed one. If you leave it equal to `sourceUrl`, the page links to the employer's early-careers page (`careersHubUrl`) instead.

Each employer's early-careers page lives once in `CAREERS_HUBS` near the top of `programmes.js`, keyed by `companySlug`: the hub URL, then the page where you found it if that's a different page. Every record for that employer gets `careersHubUrl` and `careersHubSource` from it. Add an entry when you add a new employer.

Saved applications are keyed by `id`. If you change an id, the old entry stays in people's browsers but no longer matches a programme, so it drops out of their list. Give a new cycle a new id, but don't rename a record mid-cycle.

## Check the data

```bash
node scripts/check-data.mjs
```

It prints a report and exits with an error if anything needs fixing:

- Every company has the required fields (`name`, `slug`, `description`, `field`, `stage`, `sourceUrl`, `lastVerified`, `dateAdded`) in the right format.
- Every website, LinkedIn and careers link has a source, and every LinkedIn link is a LinkedIn company page.
- No two companies share a slug, a name or a website domain (a shared domain usually means one was matched to the wrong site).
- Every link still works: company `sourceUrl`, `moreSources`, `website`, `websiteSource`, `linkedinSource`, `careersUrl` and `careersSource`, and programme `applyUrl`, `sourceUrl`, `moreSources`, `careersHubUrl` and `careersHubSource`. Each is opened once with a plain GET (`scripts/link-check.mjs`), and the report groups what it finds:
  - **Problems to fix**: dead links (4xx, 5xx, no answer), parked or for-sale domains, "page not found" pages, adverts that say the job has gone or now redirect to a job search, and websites that redirect to another site. A website redirect is fine if the company's `statusNote` names the new site (e.g. "…redirects to steadystate.bio").
  - **Worth a look**: other links that redirect to another site, careers pages that say no jobs are open, adverts that say applications are closed while the site shows them as open, sites that refuse automated visits (403, 429 or a bot check), and adverts marked `sourceRemoved` that load again.
  - LinkedIn refuses automated visits, so LinkedIn links get only the address-format check.
- Every programme has its required fields and allowed values, dates in the right format, a closing date that isn't before its opening date, an early-careers page (`careersHubUrl`) with its source, a `lastVerified` within 60 days (a warning), and a cycle that isn't over (a warning).
- Every event in `data/events.json` has its required fields, a known type, dates in order, a city unless it's online, a reason for "student friendly" (or not) and known company slugs; ids are unique. Events that have ended, or that were last checked more than 60 days ago, are listed as worth a look. Event `sourceUrl` and `registrationUrl` links are checked with the rest.
- If `COMPANIES_HOUSE_API_KEY` is set, every company with a Companies House number is still "active". Get a free key from the [Companies House developer hub](https://developer.company-information.service.gov.uk/).

Options:

- `--no-links` skips the network checks.
- `--report report.md` also writes the report to a file.
- `--today YYYY-MM-DD` checks dates as if it were that day.

## The weekly check

`.github/workflows/check-data.yml` runs the data check, link check included, every Monday at 05:23 UTC. You can also run it from the repository's Actions tab with "Run workflow". If it finds problems, it opens an issue labelled `data-check` with the full report, including the "worth a look" list. If one is already open, it adds the new report as a comment instead.

To include the Companies House check, add your key as a repository secret named `COMPANIES_HOUSE_API_KEY` (Settings → Secrets and variables → Actions). The key is only read from that secret; it is never in the code.

## The placement agents

Small scripts in `agents/` that run every day (`.github/workflows/agents.yml`, 04:40 UTC, about 3 to 10 minutes) and find internships, summer placements, years in industry and spring weeks at UK biotech and life-science employers. They check each one on the employer's own site, then either publish it (high confidence) or put it in the admin queue (`#/admin` → Discovered). Everything they publish appears in Placements with "Found automatically · checked <date>", in What's new, the RSS feed and the digest, and in For you. Expired postings drop out on their own.

They run in this order, each writing a row to the `agent_runs` table and a section of the workflow's job summary:

1. **ATS collector** (`collect-ats.mjs`). Reads the public job-board JSON that Greenhouse, Lever, Ashby, Workable, Recruitee and Teamtailor publish for each employer. Which employer uses which board is in `agents/boards.json`, worked out weekly by `detect-boards.mjs` from each employer's careers page (or homepage) in `data.js` and `programmes.js`.
2. **Careers-page collector** (`collect-careers.mjs`). For employers without a public board, fetches the careers page, hashes it, and when it changes follows only links whose text names a student role. Pages that robots.txt blocks, that need JavaScript or that refuse the request go on a "check by hand" list (`#/admin` → Agents).
3. **Job boards** (`collect-jobboards.mjs`). Reed and Adzuna searches, for discovery only: a hit is published only once the same role is found on the employer's own site. **Both are off**: their robots.txt disallows automated access to their APIs (see below).
4. **Check, dedupe and score** (`verify.mjs`, `lib/rules.mjs`). Re-reads the employer's advert, takes only what it states (title, dates, location, pay, a one-line eligibility summary in our own words), classifies it with keyword rules, and scores it. An optional Claude Haiku call is used only for the ones the rules can't decide. It publishes automatically only when the advert is on the employer's own site, the score is at least `scoring.autoPublishAt` (85), and the employer is already on the site. Everything else is queued with its reasons.
5. **"Seen it on LinkedIn?"** (`submissions.mjs`). People can send a link from a form on Placements and in My applications. **The agents never open that link** and never touch LinkedIn in any way: they search the employer's own board and careers page for the same role. If found, that copy is used; if not, the submission waits in the admin queue with "only seen on LinkedIn".
6. **Expiry** (`expire.mjs`). Runs last. A posting expires when its closing date passes, it vanishes from a board that answered, its page returns 404/410, or the page says applications have closed.

### Running them

```bash
node agents/run.mjs --dry-run            # fetch and check everything, write nothing
node agents/run.mjs --dry-run --only 1,4  # just the ATS collector and the checks
node agents/run.mjs --detect --save-boards  # re-detect job boards and save boards.json
```

Without `SUPABASE_URL` and `SUPABASE_SECRET_KEY` a run is always a dry run. Each run commits `data/found-postings.json` (what's published, so the site works with the backend down) and `agents/boards.json`.

### Being a good citizen

- Only official APIs, public job-board endpoints and public careers pages. **No LinkedIn**: `linkedin.com`, `lnkd.in` and `licdn.com` are blocked inside the HTTP client before any request, and a unit test fails if any code would request them.
- robots.txt is read and obeyed for every host. The User-Agent names the site and, from the `AGENTS_CONTACT_EMAIL` secret, a contact address.
- At most one request a second per host, with ETag/Last-Modified caching and backoff on 429 and 5xx.
- Stored per posting: title, employer, location, dates, pay if published, the apply link, the source link and a one-line summary in our own words. Never full descriptions, never recruiters' names or emails.
- Never invents a field: if the advert doesn't say it, it stays empty.

### Tuning and the kill switch

Everything is in `agents/config.json`: sources (each with `enabled`), keywords, the UK places list, scoring points and the auto-publish threshold, the Haiku daily cap (50) and monthly spend cap ($3), daily caps on new and auto-published postings, and the HTTP limits.

To stop publishing: in `#/admin` → Agents, **Turn automatic publishing off** (everything then waits in the queue), or set `"enabled": false` in `config.json` to stop the agents entirely. Disabling the workflow in GitHub's Actions tab also works.

If a source fails three days running, or more than 20% of a day's requests fail, the run opens (or comments on) an issue titled "Agents need attention".

### Sources and what's switched off

| Source | State | Why |
|---|---|---|
| Greenhouse, Lever, Ashby, Workable, Recruitee, Teamtailor | On | Public job-board endpoints meant for embedding; robots.txt allows them |
| Employer careers pages | On | Public pages, robots.txt obeyed per site |
| Reed API | **Off** | `www.reed.co.uk/robots.txt` disallows `/api/`. Turn on only with Reed's written OK (`sources.reed.enabled` and `ignoreRobots`) |
| Adzuna API | **Off** | `api.adzuna.com/robots.txt` disallows everything. Same as Reed |
| SmartRecruiters | **Off** | `api.smartrecruiters.com/robots.txt` disallows everyone but LinkedIn's bot |
| Workday, Oracle, SuccessFactors, iCIMS, Taleo | Not used | No public feed; these employers are covered by their careers page or listed to check by hand |

### Cost

£0 without the model: GitHub Actions minutes on a public repository are free, and the agents use the existing Supabase project. With `ANTHROPIC_API_KEY` set, Claude Haiku checks at most 50 unclear postings a day, roughly $0.0002 each, so at most about 30p a month; the hard cap is `llm.monthlySpendCapUsd` ($3).

### Overlap with the daily update

The daily Claude session below also re-checks placements by hand-style research. The agents add *new* adverts; the daily update keeps `programmes.js` (the curated list) right. When an agent finds a new round of a listed programme it attaches to that programme (`programmeId`) rather than adding a duplicate.

## The daily update

A scheduled Claude session (a Claude Code scheduled task on the owner's account, not a GitHub Action) runs every day at 05:13 UK time. It re-checks the oldest events, placements and companies against their official pages, looks for new ones, runs the data check and the tests, and pushes the changes to `main` with a log entry in `research/daily-updates.md`. Its instructions are `agents/daily-update.md`: edit that file to change what it does. It never invents data: every change needs a public source, and anything uncertain goes under "Needs a human" in the log. If its checks fail, it pushes to a `daily-update/YYYY-MM-DD` branch instead of `main`.

## Tests

```bash
npm install --no-save playwright && npx playwright install chromium
node tests/e2e.mjs
```

The backend has its own tests (they also run in GitHub Actions on every push):

- `node --test tests/unit/*.test.mjs`: pure functions (forgiving search and input tidying, the Outreach coach's checklist rules, follow-up dates across time zones and clock changes, stopping on a reply, follow-up drafts under 60 words and LinkedIn notes under 300 characters for every company, reminders, the sent record through sync, leaders parsing, subjects for every company and the send links, the list drawn in pieces matching the whole list, applying corrections to `data.js`, the "For you" scoring, the tracker merge, What's new and the digest, events: filters, past events, months and `.ics`, founder claims, the 6-month limit and the +30 factor, outcome months, the 14-day nudge, summaries, bands and `calibrate.mjs`).
- `node tests/e2e-outreach.mjs`: the Outreach coach in the browser, at 1440px and 390px, light and dark (building an email end to end, the checklist, the Gmail, Outlook and mailto links with £, accents and line breaks, the variants by keyboard, the programme page, that existing tracker data still works; then, on a fixed clock: "Mark as sent", "Follow-ups due" with drafts and their send links, the `.ics` reminders, the LinkedIn note counter, events, "Closed: no reply", "They replied" by keyboard and the reply draft; the plan; the guide: its sections, the annotated examples, deep links and the sources).
- `node tests/e2e-motion.mjs`: motion and feedback in the browser, at 1440px and 390px, light and dark, and with reduced motion (the star's squash, arc and count bump; no layout shift on the home page; 44 px hit areas scanned on ten pages; "/" and Escape; forgiving search; the builder tidying an address and a link; a guide section drawing the eye; a wrong field shaking, the first email and an offer celebrated, an export ticking; with reduced motion, the feedback still landing).
- `node tests/e2e-backend.mjs`: browser tests for every backend feature with the backend switched off and with it mocked (`tests/fake-supabase.mjs` plus mocked `/api`). `E2E_ONLY=events` runs just the flows whose name contains that word.
- With a local Supabase (`npx supabase@3 start`): `node --test --test-concurrency=1 tests/backend/*.test.mjs` (the row level security proof for anonymous, student, other student, founder and admin, and the `/api` tests with malicious input), then `E2E_SUPABASE=1 node tests/e2e-backend.mjs` (the same browser flows against the real stack).

The tests serve the site themselves and run at 1440px and 390px, in light and dark mode. They check:

- the hero search;
- tracker statuses and notes surviving a reload;
- the CSV export and import round trip;
- that a shared filtered URL shows the same list;
- the pre-filled GitHub issue;
- the Website, Careers and LinkedIn buttons on a company page (and none for a company without links);
- the "Has website" and "Has careers page" chips: the counts, the list, the URL, a reload, that the website icon in a row can be clicked, and the links in "Export view";
- internships & placements, with the clock fixed at 5 January 2027: status badges and their order, a taken-down advert linking to a live careers page, filters kept in a shared URL, the timeline, saved programmes with stage and note surviving a reload (without touching the startup tracker), the applications CSV, the `.ics` files (one programme and all saved), and the cross-links;
- that the whole company list arrives (the first screen is drawn at once, the rest just after), with every group complete;
- the stepped "For you" quiz (one question at a time, Back and Next, an empty submit explained);
- that no page logs a console error or scrolls sideways.

`E2E_SHOTS=<folder>` with `tests/e2e-backend.mjs` saves full-page screenshots of the new pages.

### Lighthouse

Mobile, measured 13 Dec 2026 on a local HTTP/2 + gzip server standing in for Vercel, with the backend not set up: every page scores 90+ for performance (home 90–93 with its 370 rows; most pages 95–100) and 100 for accessibility, best practices and SEO, with CLS 0. The table is in [design/principles.md](design/principles.md). The worst interaction (INP) measured at 4× CPU slowdown is 176 ms. What keeps it there:

- the 370-row list is drawn in pieces, on first load and on every filter change (`renderListSlice` in `views-list.js`; the list is `aria-busy` until complete);
- the gel and pages whose content loads later hold their space, so nothing jumps;
- non-urgent setup (sync, prefetch, account) runs after the first paint.

The link checker has its own tests, which need no browser or internet:

```bash
node tests/link-check.mjs
```

To run the browser tests against another server, such as Python's:

```bash
python3 -m http.server 8000
```

```bash
E2E_BASE=http://localhost:8000/ node tests/e2e.mjs
```

## Deploy

Import the repo on Vercel with Framework Preset "Other" and no build command.
