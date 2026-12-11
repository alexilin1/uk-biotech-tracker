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
- **Write my email**:
  - Pick what you can offer (lab work; data and computational; business and market research; or general) and add your own one-line hook. The draft changes with the company's field and description, and stays under 150 words.
  - "Who to email" lists founders or directors from the data, with public links where a source exists. Email addresses are never listed or guessed.
- **My list** (`#/tracker`), the outreach tracker:
  - Star a company to track it from "Not contacted" to "Emailed", "Replied", "Call / interview", "Offer" or "No", with the date of the last change and a note.
  - A "Follow up" badge appears when a company has been "Emailed" for 7+ days with no change.
  - "Export my list" and "Import" move the list between browsers as CSV.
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
  - `bt-applications`: saved programmes, with stage, date and note. Separate from the startup tracker.
  - `bt-me`: email details.
  - `bt-theme` and `bt-density`: display choices.
- `theme.js`: applies a saved light or dark theme before the page draws.
- `cells.js`: the glowing cells: the home hero (every startup as a cell, clustered by field) and the Fields page bubble chart. One canvas each; it pauses off screen or in a hidden tab and stands still with reduced motion.
- `design/style-tile.html`: the style tile for the current look (palette with contrast ratios, type, buttons, chips, rows, rings). Open it through the local server; add `?theme=dark` for dark mode.
- `data.js`: one object per company. The field list is at the top of the file. Every value needs a public source; leave a field empty rather than guess.
- `programmes.js`: one object per programme (internships and placements). The field list is at the top of the file. `programmes-model.js` works out status badges, sorting, filters and the timeline; `applications.js` holds the application stages, the CSV and the `.ics` calendar; `programme-links.js` finds startups linked to an organisation; `app-programmes.js`, `views-programmes.js` and `views-guide.js` are the section's events and pages.
- `fonts/`: Inter and Space Grotesk, served from the site itself (SIL Open Font License, `fonts/SPACE-GROTESK-OFL.txt`), and the Lucide icon licence.
- `og-image.png`: the picture shown when the site is shared. `scripts/make-og-image.mjs` redraws it from the data.
- `scripts/check-data.mjs`: the data check (below). `scripts/link-check.mjs` opens one link and says what it found; the check uses it for every link.
- `tests/e2e.mjs`: browser tests (below). `tests/link-check.mjs`: tests for the link checker, against a local server.
- `research/`: the research database and how it was built (see `research/README.md`). `.vercelignore` leaves the working files out of the deployed site.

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
- If `COMPANIES_HOUSE_API_KEY` is set, every company with a Companies House number is still "active". Get a free key from the [Companies House developer hub](https://developer.company-information.service.gov.uk/).

Options:

- `--no-links` skips the network checks.
- `--report report.md` also writes the report to a file.
- `--today YYYY-MM-DD` checks dates as if it were that day.

## The weekly check

`.github/workflows/check-data.yml` runs the data check, link check included, every Monday at 05:23 UTC. You can also run it from the repository's Actions tab with "Run workflow". If it finds problems, it opens an issue labelled `data-check` with the full report, including the "worth a look" list. If one is already open, it adds the new report as a comment instead.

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
- the Website, Careers and LinkedIn buttons on a company page (and none for a company without links);
- the "Has website" and "Has careers page" chips: the counts, the list, the URL, a reload, that the website icon in a row can be clicked, and the links in "Export view";
- internships & placements, with the clock fixed at 5 January 2027: status badges and their order, a taken-down advert linking to a live careers page, filters kept in a shared URL, the timeline, saved programmes with stage and note surviving a reload (without touching the startup tracker), the applications CSV, the `.ics` files (one programme and all saved), and the cross-links;
- that no page logs a console error or scrolls sideways.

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

Import the repo on Vercel with Framework Preset "Other" and no build command. To count visits, turn on Web Analytics in the Vercel project's Analytics tab; the script tag is already in `index.html`.
