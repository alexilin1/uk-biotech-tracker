# UK early-stage biotech database (research)

A source-linked database of UK biotech startups founded in 2018 or later that are still active and at pre-seed, seed, Series A or grant-funded stage. It is built to feed the tracker site.

## Outputs (`output/`)

| File | What it is |
|---|---|
| `companies.csv`, `companies.json` | Main table, sorted by region, then subsector |
| `borderline.csv` | Possible matches held back: unclear biology component, a name-only Companies House match, or stage not verified |
| `non_uk_with_uk_site.csv` | Non-UK companies with a UK branch or UK subsidiary |
| `excluded.csv` | Checked and rejected, with the reason (founded before 2018, dissolved or in administration, plc, past Series A) |
| `unmatched.csv` | Found on the web but not yet matched to a Companies House record |
| `candidates_unverified.csv` | Strong Companies House leads (biotech SIC, life-science name, campus address) not yet checked against any other source |
| `coverage_log.md` | Every source, its status, and how many companies it gave |
| `summary.md` | Counts by region, subsector, stage and confidence, plus the 20 strongest internship signals |

Columns follow the brief: name, website, companies_house_number, incorporation_date, city_region, campus_or_incubator, spinout_from, subsector, one_line_description, technology_modality, stage, last_round_type, last_round_amount_gbp, last_round_date, known_investors, grant_funded, founders, approx_headcount, careers_page_url, hiring_now, internship_or_placement_signal, general_contact_email, source_urls, confidence, last_verified_date. Four extra columns are added: `activity_flag`, `registered_address`, `sic_codes` and `found_via`.

## Rebuild

From this folder:

```bash
python3 scripts/shortlist.py        # score raw/ch/*.csv (Companies House downloads)
python3 scripts/gtr.py              # UKRI Gateway to Research lookups (cached in work/gtr.json)
python3 scripts/ch_match.py         # match web-found names to Companies House
python3 scripts/ch_profile.py work/web_nums.txt   # company, officer and filing pages
python3 scripts/assemble.py         # build output/*.csv
python3 scripts/report.py           # summary, coverage log, unverified candidates
```

To add web finds, use `scripts/add.py` (one pipe-separated line per company, with `SRC=` set to the source label), then run match, profile, assemble and report again.

## Known limits

- Company websites could not be opened from the research environment. Website, careers page, hiring status, headcount and contact email are `unknown` for every row and are the next fields to fill.
- `founders` lists current Companies House directors unless the tracker already had named leaders. Directors are not always founders.
- `city_region` comes from the registered office, which is sometimes an accountant's or lawyer's address rather than the lab.
- Subsector labels come from keyword rules over notes, directory tags and UKRI project titles. Spot-check them before relying on them.

## Publishing on the site

`scripts/add-research-companies.mjs` (at the repository root) adds this table to the site's `data.js`. Before publishing, every new row was checked by hand:

- 24 rows were left out, each with its reason and evidence in the script's `LEAVE_OUT` list: raised past Series A, a subsidiary of another company (Companies House register of people with significant control), headquartered abroad, not biotech, or grant records matched to the wrong organisation.
- The field shown on the site was corrected for about 80 rows where the keyword-based subsector was wrong or missing (`FIELD_CHECKED`), and a few thin descriptions were rewritten (`DESCRIPTION_CHECKED`).
