# UK Biotech Tracker

A website mapping early-stage UK biotech startups, so students can find early internships and investors can spot companies sooner.

- **Companies** (home): the searchable, filterable list, with an estimated internship chance, potential and confidence for every company
- **Company pages** (`#/company/<slug>`): facts, sources, the breakdown behind each estimate and an email draft. Each has its own address, so it can be shared
- **By field**: how the companies split by field and stage, with every name listed
- **Method**: where the data comes from, how each estimate is calculated, and how the estimates compare with published figures

Company data comes from public funding announcements, university and incubator pages, UKRI's Gateway to Research and Companies House (each company links to its sources). Estimates are a rough published model, not facts about any company and not investment advice.

## Files

- `index.html`: page markup
- `styles.css`: the one stylesheet; design tokens at the top
- `app.js`: state, filters, sorting, routing and events (an ES module)
- `views.js`: render functions that turn data into HTML
- `format.js`: small formatting helpers
- `model.js`: the estimates (team size, internship chance, confidence, potential); no DOM, so it also runs in Node
- `storage.js`: the shortlist (`bt-stars`), email details (`bt-me`) and theme (`bt-theme`) kept in the browser's localStorage
- `theme.js`: applies a saved light or dark theme before the page draws
- `data.js`: one object per company; the field list is at the top of the file
- `fonts/`: Inter, served from the site itself (SIL Open Font License)
- `scripts/convert-data.mjs`: the one-off script that turned the old positional rows into named objects and checked every field
- `scripts/add-research-companies.mjs`: adds companies from the research database to `data.js`, with the companies left out and the reasons why (`node scripts/add-research-companies.mjs --dry-run` to preview)
- `research/`: the research database and how it was built (see `research/README.md`). `research/raw` and `research/work` are left out of the deployed site by `.vercelignore`

## Run locally

It's a static site with no build step. Open `index.html` through any local web server, for example:

```
python3 -m http.server
```

## Deploy

Import the repo on Vercel with Framework Preset "Other" and no build command.
