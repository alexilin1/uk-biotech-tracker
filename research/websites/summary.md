# Company websites and link check: summary, 11 December 2026

Every company in `data.js` (370) was checked for an official website. Links already on the site were opened again, both company links and programme links.

## The rule

A domain was used only if we found it linked or shown somewhere, then opened it and checked it. Domains were never built from a company's name. Each candidate was scored on four independent signals:

- **S1**: the site shows the company's Companies House number or registered office.
- **S2**: an independent trusted page links to the site, such as a university, investor, incubator, funder or news page.
- **S3**: the site's content matches the record: the same founders or directors, technology or city.
- **S4**: the company's LinkedIn page links to the site.

| Confidence | Rule | Where it goes |
|---|---|---|
| high | a company-number match, or 3+ signals | `data.js` |
| medium | 2 signals | `data.js` |
| low or none | 1 signal, or a problem with the site | `review.csv` only |

`websites.csv` has one row per company, with its signals and sources. `review.csv` lists candidates that were *not* used, and why. The pipeline is `scripts/harvest.py` → `verify.py` → `decide.py` (with hand-checked cases in `work/manual.json`). `node scripts/add-company-links.mjs` then copies confirmed links into `data.js`.

## Numbers

| | Companies |
|---|---|
| Checked | 370 |
| Website confirmed, high | 150 |
| Website confirmed, medium | 100 |
| **Website shown on the site** | **250 (68%)** |
| Company number or registered office on the site (S1) | 156 |
| No confirmed website | 120 |
| In `review.csv` (a candidate exists but isn't confirmed) | 13 |
| Careers page found on the confirmed site | 87 |
| LinkedIn company page (linked from the confirmed site) | 177 |

Of the 250 confirmed sites, 109 rest on exactly 2 signals, 137 on 3 and 4 on all four.

Why the other 120 have no website:

- **103**: searched, and nothing could be confirmed. Most are very young companies known only from Companies House or UKRI records.
- **9**: the obvious domain belongs to a different company (a name clash).
- **5**: a candidate exists but is in `review.csv` (one signal only, or a placeholder page).
- **3**: the domain is dead or has been taken over: singulabio.com no longer resolves; bloomsburygtx.com now serves a lottery page; and sterlingbiomachines.com was not reachable when checked.

## Programme links fixed

`research/programmes/work/link-check-2026-12-11.md` has the details. All 74 programme links were opened:

- Two Pfizer UK pages that had been marked taken down load again. The mark was removed.
- Crick sandwich students: the deadline was **6 October 2026**, not 30 November (that was the interview day). The programme is now marked closed.
- AstraZeneca Biosciences UIPS: now marked closed (the advert is gone and the programme page says closed).
- Reckitt Year in Industry ("this position has been filled") and Smith+Nephew Year in Industry (redirects to "page not found"): marked taken down.
- 20 GSK, Roche, Sanofi, MSD, J&J, P&G and ZS adverts were confirmed gone again. Each company's careers site was searched for a replacement advert, and none was found yet.
- Every one of the 29 employers now has an early-careers page (`careersHubUrl`). A taken-down advert's button links there instead of to a dead page.

## Company links fixed

The full link check opened 1,105 links. Fixes:

- **EpilepsyGTx**: dead source replaced with the UCL news page.
- **Trogenix**: dead source replaced with the Edinburgh Innovations page.
- **MarraBio**: dead source replaced with Maven Capital Partners' page, and its investors filled in from it.
- **Axovia Therapeutics**: dead source replaced with the UCL Ventures page. The record now says ALSA Ventures launched the company, which bought the earlier Axovia Therapeutics Inc.
- **Neobe Therapeutics**: website source moved to frenchtechlondon.com.
- **Vitarka Therapeutics**: website source moved to the SOSV page.

After these fixes, `node scripts/check-data.mjs` reports 0 problems. It also shows 16 "worth a look" links from sites that refuse automated visits (lilly.com, syngenta.co.uk, pfizer.com, ox.ac.uk, businessweekly.co.uk and others). These were not worked around.

## Renamed, acquired, dormant or otherwise changed

Shown on the site as a status note:

- **Biozeroc** now trades as **Steadystate Bio** (same company number) and builds enzyme processing equipment.
- **Change Bio** trades as **nfin**.
- **Mana Biosystems** now trades as **Flybox** (insect farms).
- **4D Medicine** trades as **4D Biomaterials**.
- **Corryn Biotechnologies**: its site redirects to its product, **DermaWeave**.
- **CellVoyant**: **in administration** on Companies House.
- **Arden Biotechnology**: possibly dormant (latest accounts filed as dormant).

Seen in sources, not confirmed, not shown:

- **EpilepsyGTx**: its domain redirects to **Focalis Bio**, which names the same CEO and founder. It may have been renamed.
- **CC Biotech**: one source (an NBIC annual report) says it was acquired by Precisio Biotix Therapeutics in 2024.
- **Axovia Therapeutics**: launched by ALSA Ventures (see above).
- **Deliver Biosciences** was formerly ImmTune, and **Valink Therapeutics** was formerly LiliumX.
- **Uncommon Bio** pivoted from cultivated meat (as Higher Steaks) to RNA therapeutics.

## Records that look wrong

- **QMatter**: the funding in our record (55 North, XTX, April 2026) belongs to QMatter the quantum-software company. Our record describes an Edinburgh liquid-biopsy company. The record itself needs rechecking.
- **Empyrean Therapeutics**: its old domain now redirects to Empyrean Neuroscience, a different company.
- **Santo Therapeutics**: the only site found is its Chinese parent's. It doesn't mention the UK company.
- **Bloomsbury Genetic Therapies**: its domain has lapsed and been taken over. The company may no longer be active.
- Location in the record differs from what sources say: Arden (Lincolnshire), Bactery (Bath), Cellsway (Alderley Park), Jantomarna (Rugby), Exogene (Oxford), Transdermal Diagnostics (Bath), VacV (QMUL), SilviBio (Livingston) and Sun Bear Biofuture (Oxford).
