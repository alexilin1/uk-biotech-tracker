# UK Biotech Tracker

A website mapping early-stage UK biotech startups, so students can find early internships and investors can spot companies sooner. Live at https://uk-biotech-tracker.vercel.app.

Company data comes from public funding announcements, university and incubator pages, UKRI's Gateway to Research and Companies House (each company links to its sources). Estimates are a rough published model, not facts about any company and not investment advice.

## Features

- **Companies** (home): a one-line pitch, the live number of startups, search as the main action, and a dot field drawn from the data (one dot per company, grouped by field, sized by internship chance). Below it, "Recently funded" cards, then the full list.
- **The list**: every company with its field, place, latest round, internship chance (with its likely range and a "Why" breakdown), potential and confidence.
  - Filters: field, location, university or institute, and stage.
  - Quick chips: "Funded in last 6 months", "Hiring signal", "University spinout" and "Internship chance ≥ 30%".
  - Sorts. Group headings appear when sorted by date, location or field.
  - Comfortable or compact rows.
  - Filters and sort live in the URL (`#/?origin=cambridge&spinout=1&sort=intern`), so a filtered list can be shared.
  - "Export view" downloads the companies on screen as CSV.
- **Company pages** (`#/company/<slug>`):
  - Three big figures, then About, Funding, People, Estimates and "Write my email".
  - Each page shows "Updated <month year>". Companies added in the last 30 days get a "New" badge.
- **Write my email**:
  - Pick what you can offer (lab work; data and computational; business and market research; or general) and add your own one-line hook. The draft changes with the company's field and description, and stays under 150 words.
  - "Who to email" lists founders or directors from the data, with public links where a source exists. Email addresses are never listed or guessed.
- **My list** (`#/tracker`), the outreach tracker:
  - Star a company to track it from "Not contacted" to "Emailed", "Replied", "Call / interview", "Offer" or "No", with the date of the last change and a note.
  - A "Follow up" badge appears when a company has been "Emailed" for 7+ days with no change.
  - "Export my list" and "Import" move the list between browsers as CSV.
- **Investors** (`#/investors`): every investor named in the companies' latest rounds, with the companies it backed and a count. "Show in list" filters the list to that investor.
- **Fields** (`#/fields`): how the companies split by field and stage.
- **Method** (`#/method`):
  - Where the data comes from and how each estimate is calculated.
  - "Suggest a startup", which opens a pre-filled GitHub issue.
- Light and dark mode, following the device until the switch in the header is used.

Everything you add (shortlist, tracker, email details, theme, row density) stays in your browser's localStorage. Nothing is sent anywhere. Visits are counted with Vercel Web Analytics, which uses no cookies.

## Files

- `index.html`: page markup, and the meta and sharing tags.
- `styles.css`: the one stylesheet. Design tokens (colours for light and dark, type, spacing, radii, motion) are at the top.
- `app.js`: state, routing and events (an ES module).
- `views-list.js`, `views-company.js`, `views-tracker.js`, `views-investors.js`, `views-reference.js`: render functions that turn data into HTML.
- `ui.js`: small render pieces shared by the views (chips, monograms, bars, stars, badges). `icons.js` holds the Lucide icons the site uses, inlined.
- `filters.js`: filtering, sorting and grouping the list, and the quick filters and universities.
- `model.js`: the estimates (team size, internship chance, confidence, potential). It has no DOM, so it also runs in Node.
- `email.js`: the email drafts. `tracker.js`: tracker statuses, follow-ups and CSV import/export. `investors.js`: investors read from each company's data. `freshness.js`: "Updated" and "New". `export.js`: "Export view". `suggest.js`: the GitHub issue link. `csv.js`: reading and writing CSV.
- `storage.js`: what's kept in localStorage.
  - `bt-stars`: the shortlist.
  - `bt-tracker`: status, date and note per company. It is filled in from `bt-stars` on first load, so older shortlists carry over.
  - `bt-me`: email details.
  - `bt-theme` and `bt-density`: display choices.
- `theme.js`: applies a saved light or dark theme before the page draws.
- `data.js`: one object per company. The field list is at the top of the file. Every value needs a public source; leave a field empty rather than guess.
- `fonts/`: Inter and Space Grotesk, served from the site itself (SIL Open Font License, `fonts/SPACE-GROTESK-OFL.txt`), and the Lucide icon licence.
- `og-image.png`: the picture shown when the site is shared. `scripts/make-og-image.mjs` redraws it from the data.
- `scripts/check-data.mjs`: the data check (below).
- `tests/e2e.mjs`: browser tests (below).
- `research/`: the research database and how it was built (see `research/README.md`). `.vercelignore` leaves the working files out of the deployed site.

## Run locally

It's a static site with no build step. Serve the folder with any local web server, for example:

```bash
python3 -m http.server
```

## Check the data

```bash
node scripts/check-data.mjs
```

It prints a report and exits with an error if anything needs fixing:

- Every company has the required fields (`name`, `slug`, `description`, `field`, `stage`, `sourceUrl`, `lastVerified`, `dateAdded`) in the right format.
- Every website, LinkedIn and careers link has a source.
- No two companies share a slug, a name or a website domain.
- Every source, website, LinkedIn and careers link still loads. Sites that refuse automated visits (LinkedIn does) are listed as "worth a look", not as failures.
- If `COMPANIES_HOUSE_API_KEY` is set, every company with a Companies House number is still "active". Get a free key from the [Companies House developer hub](https://developer.company-information.service.gov.uk/).

Options:

- `--no-links` skips the network checks.
- `--report report.md` also writes the report to a file.

## The weekly check

`.github/workflows/check-data.yml` runs the data check every Monday at 05:23 UTC. You can also run it from the repository's Actions tab with "Run workflow". If it finds problems, it opens an issue labelled `data-check` with the report. If one is already open, it adds the new report as a comment instead.

To include the Companies House check, add your key as a repository secret named `COMPANIES_HOUSE_API_KEY` (Settings → Secrets and variables → Actions). The key is only read from that secret; it is never in the code.

## Tests

```bash
npm install --no-save playwright && npx playwright install chromium
node tests/e2e.mjs
```

The tests serve the site themselves and run at 1440px and 390px, in light and dark mode. They check:

- the hero search;
- tracker statuses and notes surviving a reload;
- the CSV export and import round trip;
- that a shared filtered URL shows the same list;
- the pre-filled GitHub issue;
- that no page logs a console error.

## Deploy

Import the repo on Vercel with Framework Preset "Other" and no build command. To count visits, turn on Web Analytics in the Vercel project's Analytics tab; the script tag is already in `index.html`.
