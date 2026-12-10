# UK early-stage biotech database: summary

Last verified: 2026-12-10. Main table: **142 companies** (`output/companies.csv`, `output/companies.json`).

Also: 12 borderline (`borderline.csv`), 75 checked and excluded with a reason (`excluded.csv`), 33 found on the web but not yet matched to Companies House (`unmatched.csv`), and 141 unverified Companies House candidates (`candidates_unverified.csv`).

## By region

| Region | Companies |
|---|---|
| London | 42 |
| East of England | 32 |
| South East | 24 |
| Scotland | 18 |
| North West | 11 |
| Yorkshire and the Humber | 5 |
| West Midlands | 4 |
| Wales | 2 |
| South West | 1 |
| East Midlands | 1 |
| North East | 1 |
| Unknown | 1 |

## By subsector

| Subsector | Companies |
|---|---|
| therapeutics | 55 |
| techbio / AI for drug discovery | 23 |
| cell and gene therapy | 21 |
| genomics | 14 |
| diagnostics | 7 |
| agri / food biotech | 6 |
| biomanufacturing | 6 |
| unknown | 5 |
| climate / industrial biotech | 3 |
| research tools | 1 |
| synthetic biology | 1 |

## By stage

| Stage | Companies |
|---|---|
| Seed | 55 |
| Unknown | 37 |
| Series A | 28 |
| Pre-seed | 21 |
| Grant-funded only | 1 |

## By confidence

| Confidence | Companies |
|---|---|
| high | 109 |
| medium | 33 |

## 20 strongest internship signals

No company website could be checked for careers pages or internship posts (see coverage log), so this ranking uses evidence from public records: UKRI studentship or placement-type awards involving the company (strongest), funding in 2025-2026, active UKRI company grants, a university link and a campus base. Treat it as a list of where to ask first, not a list of open internships.

| # | Company | City / region | Subsector | Stage | Why |
|---|---|---|---|---|---|
| 1 | Resurrect Bio Ltd | London, London | cell and gene therapy | Series A | UKRI studentship/placement-type award with the company; fresh funding (Series A 2026-02); 4 UKRI company grants (active R&D projects); university link (Imperial) |
| 2 | Neobe Therapeutics Ltd | Cambridge, East of England | therapeutics | Seed | UKRI studentship/placement-type award with the company; fresh funding (Seed 2026); 3 UKRI company grants (active R&D projects); based at Stevenage Bioscience Catalyst |
| 3 | Scarlet Therapeutics Limited | Bristol, South West | cell and gene therapy | Seed | fresh funding (Seed 2026-05); 2 UKRI company grants (active R&D projects); university link (Bristol) |
| 4 | Tagomics Ltd | Birmingham, West Midlands | diagnostics | Seed | fresh funding (Seed 2026); 2 UKRI company grants (active R&D projects); university link (Birmingham) |
| 5 | Trimtech Therapeutics Limited | Cambridge, East of England | therapeutics | Seed | fresh funding (Seed 2025-03); university link (Cambridge); based at Babraham Research Campus |
| 6 | Wild Bioscience Ltd | Oxford, South East | agri / food biotech | unknown (shares allotted per Companies H | UKRI studentship/placement-type award with the company; UKRI company grant; university link (Oxford) |
| 7 | Imperagen Limited | Manchester, North West | techbio / AI for drug discovery | Seed | fresh funding (Seed 2026-05); university link (Manchester); based at Science Park (see address) |
| 8 | Pictura Bio Ltd | Yorkshire and the Humber | techbio / AI for drug discovery | unknown (shares allotted per Companies H | UKRI studentship/placement-type award with the company; 2 UKRI company grants (active R&D projects) |
| 9 | Houdini Bio Ltd | London, London | cell and gene therapy | Pre-seed | fresh funding (Pre-seed 2026-06); UKRI company grant; university link (Cambridge) |
| 10 | Korecyte Bio Ltd | London, London | cell and gene therapy | Seed | fresh funding (Seed 2026-05); university link (King's) |
| 11 | Daltontx Limited | London, London | techbio / AI for drug discovery | Seed | fresh funding (Seed 2025-09); university link (Oxford-linked) |
| 12 | Tessellate Bio Limited | London, London | therapeutics | unknown | UKRI studentship/placement-type award with the company; based at Stevenage Bioscience Catalyst |
| 13 | Trogenix Ltd | London, London | therapeutics | Series A | fresh funding (Series A 2025-10); university link (Edinburgh) |
| 14 | Base Rx Limited | Cambridge, East of England | therapeutics | Pre-seed | fresh funding (Pre-seed programme 2026); university link (Cambridge); based at Wellcome Genome Campus |
| 15 | Infinitopes Limited | Oxford, South East | therapeutics | Seed | 2 UKRI company grants (active R&D projects); university link (Oxford); based at Oxford BioEscalator |
| 16 | Cytotrait Limited | Manchester, North West | agri / food biotech | Seed | fresh funding (Seed 2026-03); university link (Manchester) |
| 17 | Crucible Therapeutics Limited | Sheffield, Yorkshire and the Humber | genomics | Seed | 2 UKRI company grants (active R&D projects); university link (Sheffield); based at Innovation Centre (see address) |
| 18 | Metallobio Limited | Sheffield, Yorkshire and the Humber | therapeutics | Seed | 6 UKRI company grants (active R&D projects); university link (Sheffield); based at Innovation Centre (see address) |
| 19 | Biocaptiva Limited | Edinburgh, Scotland | diagnostics | Seed | fresh funding (Seed 2026-03); university link (Edinburgh) |
| 20 | Tilebio Ltd | Edinburgh, Scotland | techbio / AI for drug discovery | Seed | fresh funding (Seed 2026-03); university link (Glasgow) |

## Field notes

- `founders`: where the tracker already had named leaders they come first; otherwise this lists current directors from Companies House, who are not always the founders.
- `website`, `careers_page_url`, `hiring_now`, `approx_headcount`, `general_contact_email`: `unknown` for every row, because company websites were blocked from this research environment. These are the next fields to fill.
- `stage`: from announcements where found. Without an announcement it is based on Companies House and UKRI: "Grant-funded (no share allotment in recent Companies House filings)" or "unknown (shares allotted...)".
- `last_round_amount_gbp`: amounts announced in another currency are kept as announced and marked.
- `confidence`: high = Companies House match plus an official or primary source (university, investor, company, UKRI grant); medium = Companies House plus a directory listing or grant title only; low = aggregator-only or name-only match.
- `activity_flag`: "possibly dormant" when Companies House shows dormant accounts or no filing for 18+ months (a stand-in for the website check).
