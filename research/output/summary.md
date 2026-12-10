# UK early-stage biotech database: summary

Last verified: 2026-12-10. Main table: **377 companies** (`output/companies.csv`, `output/companies.json`).

Also: 42 borderline (`borderline.csv`), 83 checked and excluded with a reason (`excluded.csv`), 34 found on the web but not yet matched to Companies House (`unmatched.csv`), and 99 unverified Companies House candidates (`candidates_unverified.csv`).

## By region

| Region | Companies |
|---|---|
| London | 108 |
| East of England | 79 |
| South East | 44 |
| Scotland | 32 |
| North West | 24 |
| South West | 20 |
| Yorkshire and the Humber | 17 |
| West Midlands | 14 |
| Wales | 13 |
| East Midlands | 11 |
| Northern Ireland | 10 |
| North East | 5 |

## By subsector

| Subsector | Companies |
|---|---|
| therapeutics | 119 |
| agri / food biotech | 51 |
| techbio / AI for drug discovery | 47 |
| diagnostics | 43 |
| cell and gene therapy | 41 |
| climate / industrial biotech | 29 |
| genomics | 19 |
| unknown | 12 |
| biomanufacturing | 8 |
| synthetic biology | 6 |
| research tools | 2 |

## By stage

| Stage | Companies |
|---|---|
| Unknown | 187 |
| Seed | 68 |
| Grant-funded only | 61 |
| Series A | 31 |
| Pre-seed | 30 |

## By confidence

| Confidence | Companies |
|---|---|
| medium | 239 |
| high | 118 |
| low | 20 |

## 20 strongest internship signals

No company website could be checked for careers pages or internship posts (see coverage log), so this ranking uses evidence from public records: UKRI studentship or placement-type awards involving the company (strongest), funding in 2025-2026, active UKRI company grants, a university link and a campus base. Treat it as a list of where to ask first, not a list of open internships.

| # | Company | City / region | Subsector | Stage | Why |
|---|---|---|---|---|---|
| 1 | Resurrect Bio Ltd | London, London | agri / food biotech | Series A | UKRI studentship/placement-type award with the company; fresh funding (Series A 2026-02); 4 UKRI company grants (active R&D projects); university link (Imperial) |
| 2 | Neobe Therapeutics Ltd | Cambridge, East of England | therapeutics | Seed | UKRI studentship/placement-type award with the company; fresh funding (Seed 2026); 3 UKRI company grants (active R&D projects); based at Stevenage Bioscience Catalyst |
| 3 | Scarlet Therapeutics Limited | Bristol, South West | cell and gene therapy | Seed | fresh funding (Seed 2026-05); 2 UKRI company grants (active R&D projects); university link (Bristol) |
| 4 | Tagomics Ltd | Birmingham, West Midlands | diagnostics | Seed | fresh funding (Seed 2026); 2 UKRI company grants (active R&D projects); university link (Birmingham) |
| 5 | Microfluidx Ltd | Stevenage/Herts, East of England | cell and gene therapy | unknown (shares allotted per Companies H | UKRI studentship/placement-type award with the company; 6 UKRI company grants (active R&D projects); based at Stevenage Bioscience Catalyst |
| 6 | Trimtech Therapeutics Limited | Cambridge, East of England | therapeutics | Seed | fresh funding (Seed 2025-03); university link (Cambridge); based at Babraham Research Campus |
| 7 | Laverock Therapeutics Limited | South East | cell and gene therapy | Seed | fresh funding (Seed 2026-06); 3 UKRI company grants (active R&D projects) |
| 8 | Erebagen Ltd | Oxford, South East | genomics | unknown (shares allotted per Companies H | UKRI studentship/placement-type award with the company; 3 UKRI company grants (active R&D projects); based at Begbroke Science Park |
| 9 | Re-Aim Therapeutics Ltd | Oxford, South East | therapeutics | Seed | fresh funding (Seed 2026-05); university link (Oxford); based at Oxford Old Road Campus |
| 10 | Revolver Therapeutics Limited | South West | therapeutics | Pre-seed | fresh funding (Pre-seed 2026); 2 UKRI company grants (active R&D projects); university link (Bath) |
| 11 | Cytecom Ltd | Coventry, West Midlands | diagnostics | unknown (shares allotted per Companies H | UKRI studentship/placement-type award with the company; 3 UKRI company grants (active R&D projects); based at Science Park (see address) |
| 12 | Healome Therapeutics Ltd | Birmingham, West Midlands | therapeutics | Seed | fresh funding (Seed 2026-07); UKRI company grant; university link (Birmingham) |
| 13 | Imperagen Limited | Manchester, North West | techbio / AI for drug discovery | Seed | fresh funding (Seed 2026-05); university link (Manchester); based at Science Park (see address) |
| 14 | Rinri Therapeutics Limited | Sheffield, Yorkshire and the Humber | cell and gene therapy | unknown (shares allotted per Companies H | UKRI studentship/placement-type award with the company; 3 UKRI company grants (active R&D projects); based at Innovation Centre (see address) |
| 15 | Multus Biotechnology Limited | London, London | agri / food biotech | unknown (shares allotted per Companies H | UKRI studentship/placement-type award with the company; 9 UKRI company grants (active R&D projects) |
| 16 | Houdini Bio Ltd | London, London | cell and gene therapy | Pre-seed | fresh funding (Pre-seed 2026-06); UKRI company grant; university link (Cambridge) |
| 17 | Korecyte Bio Ltd | London, London | cell and gene therapy | Seed | fresh funding (Seed 2026-05); university link (King's) |
| 18 | Aureum Diagnostics Limited | London, London | diagnostics | Grant-funded | fresh funding (Grant 2025); 2 UKRI company grants (active R&D projects) |
| 19 | Sparta Biodiscovery Limited | London, London | diagnostics | unknown (shares allotted per Companies H | UKRI studentship/placement-type award with the company; UKRI company grant; based at Scale Space / White City |
| 20 | Bactobio Ltd | London, London | techbio / AI for drug discovery | unknown (shares allotted per Companies H | UKRI studentship/placement-type award with the company; 12 UKRI company grants (active R&D projects) |

## Field notes

- `founders`: where the tracker already had named leaders they come first; otherwise this lists current directors from Companies House, who are not always the founders.
- `website`, `careers_page_url`, `hiring_now`, `approx_headcount`, `general_contact_email`: `unknown` for every row, because company websites were blocked from this research environment. These are the next fields to fill.
- `stage`: from announcements where found. Without an announcement it is based on Companies House and UKRI: "Grant-funded (no share allotment in recent Companies House filings)" or "unknown (shares allotted...)".
- `last_round_amount_gbp`: amounts announced in another currency are kept as announced and marked.
- `confidence`: high = Companies House match plus an official or primary source (university, investor, company, UKRI grant); medium = Companies House plus a directory listing or grant title only; low = aggregator-only or name-only match.
- `activity_flag`: "possibly dormant" when Companies House shows dormant accounts or no filing for 18+ months (a stand-in for the website check).
