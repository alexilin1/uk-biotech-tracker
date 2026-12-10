# UK Biotech Tracker

A website mapping early-stage UK biotech startups, so students can find early internships and investors can spot companies sooner.

- **Companies** (home): the searchable, filterable list, with an estimated internship chance, potential and confidence for every company
- **By field**: how the companies split by field and stage, with every name listed
- **Method**: where the data comes from, how each estimate is calculated, and how the estimates compare with published figures

Company data comes from public funding announcements (each profile links to its source). Estimates are a rough published model, not facts about any company and not investment advice.

## Files

- `index.html`: page markup
- `styles.css`: the one stylesheet; design tokens at the top
- `app.js`: state, filters, sorting, routing and events (an ES module)
- `views.js`: render functions that turn data into HTML
- `format.js`: small formatting helpers
- `model.js`: the estimates (team size, internship chance, confidence, potential); no DOM, so it also runs in Node
- `storage.js`: the shortlist (`bt-stars`) and email details (`bt-me`) kept in the browser's localStorage
- `data.js`: one object per company; the field list is at the top of the file
- `fonts/`: Inter, served from the site itself (SIL Open Font License)
- `scripts/convert-data.mjs`: the one-off script that turned the old positional rows into named objects and checked every field

## Run locally

It's a static site with no build step. Open `index.html` through any local web server, for example:

```
python3 -m http.server
```

## Deploy

Import the repo on Vercel with Framework Preset "Other" and no build command.
