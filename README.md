# UK Biotech Tracker

A website mapping early-stage UK biotech startups, so students can find early internships and investors can spot companies sooner.

- **Overview**: headline numbers and a plate map of every startup
- **For students**: profiles, who to contact, estimated internship chance, and an email draft
- **For investors**: stage, rounds, investors, total raised and a potential score
- **Estimates**: team size, internship chance and potential, compared with benchmark data
- **Method & sources**: how every number is calculated

Company data comes from public funding announcements (each profile links to its source). Estimates are a rough published model, not facts about any company and not investment advice.

## Files

- `index.html`: page markup
- `styles.css`: the one stylesheet; design tokens at the top
- `app.js`: filters, sorting, pages and the company view (an ES module)
- `model.js`: the estimates (team size, internship chance, confidence, potential); no DOM, so it also runs in Node
- `storage.js`: the shortlist (`bt-stars`) and email details (`bt-me`) kept in the browser's localStorage
- `data.js`: one object per company; the field list is at the top of the file
- `scripts/convert-data.mjs`: the one-off script that turned the old positional rows into named objects and checked every field

## Run locally

It's a static site with no build step. Open `index.html` through any local web server, for example:

```
python3 -m http.server
```

## Deploy

Import the repo on Vercel with Framework Preset "Other" and no build command.
