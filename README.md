# UK Biotech Tracker

A website mapping early-stage UK biotech startups, so students can find early internships and investors can spot companies sooner.

- **Overview**: headline numbers and a plate map of every startup
- **For students**: profiles, who to contact, estimated internship chance, and an email draft
- **For investors**: stage, rounds, investors, total raised and a potential score
- **Estimates**: team size, internship chance and potential, compared with benchmark data
- **Method & sources**: how every number is calculated

Company data comes from public funding announcements (each profile links to its source) and lives in `data.js`. Estimates are a rough published model, not facts about any company and not investment advice.

## Run locally

It's a static site with no build step. Open `index.html` through any local web server, for example:

```
python3 -m http.server
```

## Deploy

Import the repo on Vercel with Framework Preset "Other" and no build command.
