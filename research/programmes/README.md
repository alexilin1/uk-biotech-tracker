# Structured programmes research (December 2026)

Summer internships, years in industry, spring weeks and insight days at established UK life science organisations, for the "Internships & placements" section of the site.

| File | What it is |
|---|---|
| `programmes.json` | Every programme, exported from `../../programmes.js` (the site's data file and the source of truth) |
| `summary.md` | Counts by type, sector and date status, and what closes or opens in the next 6 weeks |
| `coverage_log.md` | Every company and source checked, found or not found, and problems |
| `universities.md` | UCL degree routes onto placements and years abroad, UCL Careers schemes, other universities, and the visa rules for placements, all cited |
| `work/notes.md` | Raw notes taken while checking each company (not deployed) |
| `work/link-check-2026-12-11.md` | The link check of every programme link on 11 December 2026: what changed, and the search for replacement adverts |

Rebuild `programmes.json` and `summary.md` after editing `programmes.js`:

```bash
node scripts/export-programmes.mjs
```
