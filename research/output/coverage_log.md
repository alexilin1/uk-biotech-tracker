# Coverage log

Research run: 2026-12-10. "Leads" = companies the source gave; then how many ended up in the main table, borderline, excluded (checked but failing a rule), or unmatched (no Companies House match yet).

## Automated sources

| # | Source | Status | What was done | Result |
|---|---|---|---|---|
| 1 | Companies House advanced search (SIC 72110, 72190, 21100, 21200; incorporated 2018+; active) | done | Downloaded every match year by year (15,137 companies), scored by name, SIC and campus address | 1,725 likely-biotech shortlist; 99 strongest unverified candidates in `candidates_unverified.csv`; officers and filing history pulled for every company in the outputs |
| 4 | UKRI Gateway to Research (incl. Innovate UK projects) | done | Looked up all 1,725 shortlisted companies by exact organisation name | 282 have UKRI projects; 257 rows in the main table show grant funding |

## Web sources (companies per source)

| Source group | Leads | Main | Borderline | Excluded | Unmatched |
|---|---|---|---|---|---|
| directory:BIA | 108 | 67 | 7 | 23 | 9 |
| existing:data.js | 66 | 49 | 4 | 6 | 7 |
| investor:OSE | 41 | 10 | 8 | 18 | 4 |
| campus:SBC | 35 | 16 | 4 | 10 | 2 |
| investor:CIC,IQ | 30 | 9 | 5 | 9 | 4 |
| investor:OldCollegeCapital | 27 | 15 | 2 | 7 | 2 |
| univ:oxford,cambridge,imperial,ucl | 21 | 16 | 0 | 2 | 3 |
| univ:edinburgh,glasgow,dundee,bristol,birmingham,sheffield,manchester,southampton | 21 | 12 | 2 | 4 | 2 |
| grants/YC/agrifood/campuses | 14 | 10 | 0 | 1 | 2 |
| investors:SV,LifeArc,Syncona;programmes:Milner,Accelerate@Babraham,MDC | 11 | 9 | 0 | 1 | 1 |
| regions:NI,NE;climate | 11 | 7 | 0 | 3 | 1 |
| accelerators/investors:DSV,EF,SynbiCITE,Epidarex | 10 | 4 | 2 | 4 | 0 |
| news:businessweekly,uktn,labiotech,techbio | 10 | 7 | 1 | 0 | 1 |
| incubators:babraham,sbc,crh | 7 | 4 | 1 | 1 | 0 |
| univ:kings,oxford;regions:wales;investors:NG | 3 | 2 | 1 | 0 | 0 |

## Source checklist

| Source | Status |
|---|---|
| Companies House | done (bulk CSV + company, officer and filing pages) |
| Oxford University Innovation | partial: spinout list page not found (404); covered through web search and the OSE portfolio |
| Cambridge Enterprise | partial: portfolio page not found (404); covered through web search, CIC and Babraham/Milner news |
| UCL Business | blocked: uclb.com redirects to uclventures.com, which is not allowed; covered through web search |
| Imperial Enterprise | web search only (site not allowed) |
| King's College London | web search only |
| Edinburgh Innovations | done: Old College Capital portfolio page parsed, plus web search |
| Manchester (UMIP), Bristol, Glasgow, Dundee, Nottingham, Birmingham, Sheffield, Southampton | web search only; Nottingham and Southampton gave no in-window biotech |
| Babraham Research Campus | partial: directory URL returned 404; web search covered Accelerate@Babraham cohorts |
| Stevenage Bioscience Catalyst | done: "Who's here" directory parsed |
| Harwell, BioCity/BioHub, Imperial White City Incubator, LBIC, Milner, Accelerate Cambridge | web search only; no directory reachable |
| Start Codon | web search: absorbed into CIC in 2025; portfolio covered through the CIC companies page |
| Petri, SynbiCITE, Deep Science Ventures, Entrepreneur First, Nucleate UK | web search only; no portfolio pages reachable |
| MedCity, Cancer Research Horizons, LifeArc, Wellcome programmes | CRH portfolio page loads companies with JavaScript (not parsable); web search used |
| Y Combinator (UK bio) | web search of YC directory pages |
| UKRI Gateway to Research / Innovate UK | done (API) |
| Biomedical Catalyst winner lists | web search only; partial lists |
| Oxford Science Enterprises | done: portfolio page parsed (life-science companies only) |
| Cambridge Innovation Capital | done: companies page parsed |
| IQ Capital | done: companies page parsed |
| Syncona | portfolio URL 404; web search used |
| Northern Gritstone | blocked: site is northern-gritstone.com (hyphenated), which was not on the allowlist; web search used |
| Parkwalk | blocked: site redirects to parkwalkadvisors.com without www (not allowed) |
| Kindred, Octopus Ventures, SV Health, Advent, Ahren, Epidarex, Eos Advisory, British Business Bank funds | web search only |
| BIA member directory | done: all pre-seed, seed and Series A members (108) parsed |
| OBN, One Nucleus, UKBAA | not accessed (sites not allowed) |
| Labiotech, Endpoints, Fierce Biotech, Business Weekly, BioPharma Dealmakers | web search results only |
| Crunchbase / Dealroom free pages | only as search results; rows that rely on them alone are marked low confidence |
| Snowballing (co-founders, campus neighbours, co-investors) | partial: campus and investor portfolios used; co-founder histories not done (needs LinkedIn/company sites) |

## Could not access

- **Company websites**: this environment allowed only a short list of hosts, so no company website, careers page or contact page could be opened. Website, careers URL, hiring status, headcount and contact email are therefore `unknown` throughout, and the "website down / no posts for 18 months" dormancy check was replaced with a Companies House filing check.
- Directory or portfolio pages that returned 404 or redirected to hosts outside the allowlist (listed above).
- LinkedIn (for founder profiles).
