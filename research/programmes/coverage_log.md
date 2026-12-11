# Coverage log: structured programmes (checked 10–11 December 2026)

## How each company was checked

1. **Discovery.** Job boards (TARGETjobs, Bright Network, Higherin/RateMyPlacement, Gradcracker, Milkround, Prospects) and general web searches, to find which companies advertise UK student programmes for the current cycle.
2. **Confirmation.** Every record in `programmes.json` is confirmed on the company's or institute's **own site**, and its `sourceUrl` points there. Job boards are never the source.
3. **Method limit.** The page reader could not reach company websites from the research sandbox, so confirmation used web searches restricted to each company's own domain. In those searches the search engine reads and quotes the official page. The bad side of this is that when the quoted text didn't include a closing date, we left the date empty rather than guessing. That is why 25 records show "Dates not published". `scripts/check-data.mjs` opens every `applyUrl` and `sourceUrl` each week, so dead links will show up.

Status key: **Found**: at least one UK programme confirmed and added. **Found (no dates)**: a confirmed programme page, but no dates for this cycle. **Not found**: no UK undergraduate programme on the company's own site. **Previous cycle only**: only last year's advert, so dates are stored as "expected".

## Pharma and big biotech

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| AstraZeneca | Found | 4 | Biosciences UIPS (confirmed, closed 2 Oct 2026), R&D UIPS page (marked closed), PT&D placement (opens 18 Feb 2027), UK summer internships (adverts launched in January; year not stated, so "expected"). An Alexion/AZ 6–9-month regulatory placement on TARGETjobs could not be confirmed on careers.astrazeneca.com. Graduate programmes (open 7 Dec 2026 to 2–3 Jan 2027) are out of scope. |
| GSK | Found | 9 | Closing dates read for 5 adverts (6 Oct to 9 Dec 2026); 4 adverts without readable dates. The Engineering advert gave two different dates. A Bright Network "GSK Revealed" first-year event had no year and wasn't on gsk.com, so it was not added. |
| Pfizer | Found | 4 | Programme page plus two vacancies with confirmed (passed) deadlines; Summer Student Programme 2027 opens mid-March 2027. |
| Novartis | Not found | 0 | UK roles found are postgraduate (regulatory affairs programme). Next Generation Scientist 2027 is in Basel. |
| Roche | Found | 2 | Bioanalysis placement (closed 30 Oct 2026, no visa sponsorship, 2 places); Data Science placement (dates not readable). Older Welwyn adverts from the 2025–26 cycle were ignored. |
| Sanofi | Found | 4 | Four Reading placements starting July 2027; no deadlines readable. Regulatory Affairs assessment days were in December 2026. |
| MSD | Found | 2 | Both closed 13 Oct 2026. MSD says roles usually open in October. |
| Eli Lilly | Found (no dates) | 1 | Lilly UK pages describe 12-month placements; the Technology & Data page says applications are reviewed from 1 September to the end of November, stored as "expected". |
| Johnson & Johnson | Found | 1 | Clinical Trial Assistant placement, June 2027 start; no deadline readable. |
| Bayer | Found (no dates) | 1 | 2027/28 intake is "register your interest" only. |
| Boehringer Ingelheim | Found | 4 | Closing date 26 Oct 2026 read for Supply Chain and Finance; another copy said 17 Nov 2026. Finance, Sales & Marketing and Oncology Marketing internships exist but were not added (business roles with no science link beyond the company). |
| UCB | Not found | 0 | Only experienced roles at Slough on careers.ucb.com. |
| Novo Nordisk | Not found | 0 | Only the master's-level graduate programme (mostly Denmark). |
| Takeda | Found (no dates) | 1 | UK sandwich placement page has no dates or cycle. |
| Astellas | Not found | 0 | Addlestone roles found are senior. |
| Bristol Myers Squibb | Not found | 0 | UK careers page describes internships but gives no UK cycle; global page is US-centred. |
| Ipsen | Not found | 0 | Slough office merged into Paddington; only a Wrexham graduate programme mentioned. |
| Amgen | Not found | 0 | 2027 internships are US-only ("must be located in the United States"). |
| Gilead | Not found | 0 | Internships "primarily based in the U.S." with US work authorisation. |
| Biogen | Not found | 0 | Student programmes are US. Note: biogen.co.uk is an unrelated energy company. |
| Moderna | Not found | 0 | Harwell site; UK student offer is research fellowships, not placements. |
| Haleon | Found | 3 | £28,860, June 2027 start. Medical & Scientific Affairs page says closed. Product Development deadline (22 Oct 2026) seen only on Bright Network, so not stored. |

## Life science tools, diagnostics and medtech

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| Thermo Fisher Scientific | Found, not added | 0 | Manufacturing Engineering placements in Paisley and Swindon, for engineering students only, so out of the life-science scope. |
| Illumina | Not found | 0 | Generic 12-week internship description, no UK cycle. |
| Oxford Nanopore | Found | 1 | 2027 Intern Programme opens December 2026; 26 places from ~2,600 applications in 2025. |
| Abcam (Danaher) | Not found | 0 | |
| Agilent | Found | 1 | Year-round student hiring (rolling). |
| Merck Life Science | Not found | 0 | |
| Roche Diagnostics | Not found | 0 | Only Roche Pharma (Welwyn) placements found; see Roche above. |
| Siemens Healthineers | Found (no dates) | 1 | Programme page for 12-month placements; current adverts are for the 2026–27 cycle. |
| Smith+Nephew | Found (no dates) | 1 | Year in Industry in the UK (Hull named). |
| Medtronic | Not found | 0 | UK early careers page is a postgraduate academy. |

## CROs and services

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| IQVIA | Not found | 0 | A 9-month home-based CRA internship (graduate-level, no start date) and a 2025–26 finance placement. Neither is a 2027 undergraduate programme. |
| Labcorp | Not found | 0 | |
| Charles River | Not found | 0 | Tranent roles are permanent or fixed-term. |
| ICON | Not found | 0 | An expired 12-month finance placement (Reading/Swansea) shows the scheme has existed. |
| Parexel | Not found | 0 | No results on its own site. |
| Syneos Health | Not found | 0 | No results on its own site. |

## Consumer, agri and industrial bio

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| Unilever | Found | 1 | R&D placement, opened 12 Oct 2026, rolling deadline. |
| Procter & Gamble | Found | 1 | Discovered via Bright Network, confirmed on pgcareers.com. Closed 13 Nov 2026. |
| Reckitt | Previous cycle only | 1 | June 2026 advert (closed 8 Sept 2025); stored as expected. |
| Syngenta | Found (no dates) | 1 | |
| Croda | Found (no dates) | 1 | |
| Johnson Matthey | Found, not added | 0 | "Interns and summer students" mentioned, with no programme detail. |
| Givaudan | Not found | 0 | Ashford internships are one-year graduate contracts. |

## Research institutes and public bodies

| Organisation | Status | Records | Notes and problems |
|---|---|---|---|
| Francis Crick Institute | Found | 2 | Sandwich programme (closed 30 Nov 2026, starts 2 July 2027); summer programme (spring, restricted eligibility). |
| Wellcome Sanger Institute | Not found | 0 | Graduate scheme paused in 2026; the Sanger Prize is for students in low and middle income countries. |
| MRC Laboratory of Molecular Biology | Not found | 0 | Summer studentships are arranged lab by lab; no central dates found. |
| John Innes Centre | Found | 2 | Summer school (closes 15 Jan 2027, open worldwide); Year in Industry (2026 timing only). |
| Babraham Institute | Found (no dates) | 1 | Research Access Programme via In2Research. |
| Rothamsted Research | Not found | 0 | Occasional short projects only. |
| Pirbright Institute | Not found | 0 | |
| MHRA | Not found | 0 | Only a graduate scheme. |
| UKHSA | Not found | 0 | |
| NHS | Found | 1 | Scientist Training Programme (graduate scheme, expected to open January 2027), tagged "Other". |

## Adjacent roles

| Organisation | Status | Records | Notes and problems |
|---|---|---|---|
| ClearView Healthcare Partners | Found | 1 | UK applications open in September; 2027 dates seen only on a job board. |
| ZS | Found | 1 | London 2027 intern advert; no deadline readable. |
| L.E.K. Consulting | Found, not added | 0 | Summer Associate exists, but no UK 2027 detail. |
| Access Infinity | Not found | 0 | Bright Network listing not confirmed on its own site. |
| Carpmaels & Ransford | Found | 1 | Spring open day: apply January to February 2027. |
| Dehns | Found (no dates) | 1 | Paid two-week summer placement. |
| HGF | Found, not added | 0 | Life sciences open days for the 2026 trainee intake; closed. |
| Marks & Clerk, J A Kemp, Mewburn Ellis | Not found | 0 | Trainee hiring only. |
| Biotech VC analyst internships | Not found | 0 | No structured UK undergraduate scheme found. |
| Science communication | Partly | 0 | GSK's Data Generation and Scientific Communication placement is listed under GSK. |

## Spring weeks and insight days

No life-science spring week was confirmed on a company site for 2027. Gradcracker lists general STEM insight events (Easter 2027, closing 15 January 2027), mostly engineering and finance employers. The only insight event added is Carpmaels & Ransford's open day.

## Discovery sources

| Source | Used for | Result |
|---|---|---|
| TARGETjobs | GSK, AstraZeneca adverts | Discovery only |
| Bright Network | Haleon, P&G, ClearView, Access Infinity, GSK Revealed | Discovery only; P&G and Haleon confirmed |
| Higherin (RateMyPlacement) | GSK, AstraZeneca | Discovery only |
| Gradcracker | Insight events, summer placements | Discovery only |
| Milkround, Prospects, Nature Careers, PharmiWeb | Searched | Nothing extra found for this cycle |
| LinkedIn | Not used | Pages need sign-in |

## Recheck of existing records (11 December 2026)

This time company pages were opened directly: plain GET requests, the public job-search feeds behind Workday and Eightfold careers sites, and a headless browser only for pages that load but build their text with JavaScript. Pages that refuse automated visits (403 or a bot check) were left alone. The Internet Archive could not be reached from the research machine, so adverts already taken down could not be read again: their missing dates stay missing.

| Company | Result | Change |
|---|---|---|
| Pfizer | Found | New: Oncology Undergraduate Regulatory Strategist placement, posted 23 Nov 2026, closes 13 Dec 2026. An AI Application Developer placement (closes 3 Jan 2027) is a computing role, so it was not added. |
| Haleon | Closed | All three 2027 adverts say "No longer accepting applications". Start date 28 June 2027, £28,860, interviews Nov–Dec 2026. Marked closed. |
| GSK | Not added | One new 2027 advert, HR (Multiple Roles), London, closes 16 Dec 2026: an HR role for HR, business or psychology students, so out of scope. The 9 science adverts are still gone. |
| AstraZeneca | No change | The R&D placements page still says "Applications are now CLOSED". |
| Takeda | Found (no dates) | UK page unchanged; no placement advert on its job site. |
| Bayer | Found (no dates) | Still "register your interest" for 2027/28. |
| Reckitt | Previous cycle only | No UK placement on its own job site (graduates and interns list: 18 roles, none in the UK). A job board lists a 2027 R&D Year in Industry with assessment centres on 9–13 Nov 2026, but it could not be confirmed on careers.reckitt.com. |
| Croda | Found (no dates) | No placement visible in current vacancies. Job boards list a 2027–28 analytical placement at Rawcliffe Bridge; not confirmed on croda.com. |
| Siemens Healthineers | Found (no dates) | No 2027–28 adverts found. |
| Smith+Nephew | Advert taken down | No UK student role on its Workday site. |
| Eli Lilly, Syngenta | Not rechecked | lilly.com and syngenta.co.uk refuse automated visits. |
| Boehringer Ingelheim | Not rechecked | Adverts load only behind a bot check. |
| Babraham, Dehns | No change | No 2027 dates published. |


## Mid-size and specialist pharma (11 December 2026)

Each company's own careers site was opened first. Job boards (Bright Network, TargetJobs, Higherin, Cogent Skills, RateMyPlacement) were used only to find leads; a lead counts only if the company's own site confirms it.

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| Vertex | Found | 1 | UK placement page gives the 2027–28 timeline (recruitment from Oct 2026, interviews Nov 2026 – Mar 2027, start Sept 2027). No adverts on its Workday site on 11 Dec. |
| Chiesi | Not found | 0 | Only a 12-month public affairs internship in Manchester: not a science role. |
| Norgine | Not found | 0 | Workable job list has no student roles. |
| Hikma | Not found | 0 | No UK student roles. |
| Indivior | Not found | 0 | Business placements only. |
| Napp / Mundipharma | Not found | 0 | ABPI lists it as offering sandwich placements, but napp.co.uk/careers returns 404 and nothing was found on its own site. |
| Jazz | Previous cycle only | 0 | A BSO analyst placement ran through Cogent Skills for a 2025 start; nothing on careers.jazzpharma.com now. |
| Daiichi Sankyo | Not found | 0 | |
| Kyowa Kirin | Not confirmed | 0 | Higherin lists a 2027–28 internship in Marlow (assessment centres 1–5 Feb 2027, no visa sponsorship), but its own iCIMS site shows no UK student role. |
| Otsuka | Previous cycle only | 0 | Job boards show a one-year internship (June 2025 – June 2026, Wexham). Its Workday site could not be queried. |
| Grünenthal | Not found | 0 | Working-student roles in Aachen only. |
| Teva | Not confirmed | 0 | Boards show a Runcorn device engineering placement (engineering) and a Larne analytical placement (2025). Nothing found on Teva's own search. |
| Viatris | Not confirmed | 0 | An aggregator lists a Canterbury materials scientist placement; Viatris's job site could not be queried. |
| Sandoz | Out of scope | 0 | Cambridge device development placements are engineering only. |
| UCB | Not confirmed | 0 | ABPI lists Slough sandwich placements and Cogent Skills ran earlier rounds; nothing on UCB's own site now. |
| Accord, Bausch, Galderma, Almirall, Ipsen | Not found | 0 | No UK placement text on their careers pages. |

## Contract manufacturers (CDMOs) (11 December 2026)

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| Lonza (Slough) | Found (no dates) | 1 | Placement page gives a yearly timeline (Cogent Skills applications in December, July start). Cogent Skills had no live vacancies on 11 Dec 2026, so recorded as expected. |
| Almac | Found | 1 | "Applications for Almac's 2027/28 Industrial Placement Programme are now closed!" No dates on Almac's own site. |
| FUJIFILM Biotechnologies (Billingham) | Not found | 0 | No placement text on its careers pages; search only found news on the site expansion. |
| Catalent | Not found | 0 | |
| Oxford Biomedica (OXB) | Not found | 0 | Early careers page offers apprenticeships only. |
| Cytiva | Not confirmed | 0 | Bright Network lists a 13-month lab filtration R&D placement in Portsmouth (no year). Danaher's Workday site shows only an IT undergraduate analyst role (Pall, Portsmouth). |
| Ipsen (Wrexham) | Out of scope | 0 | A 12-month HR placement in Wrexham; the last science placement seen was in 2022. |
| Piramal (Morpeth), Seqens | Not found | 0 | |

## Animal health (11 December 2026)

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| Zoetis | Not found | 0 | No UK student roles on its Workday site. Boards show 12-month HR and commercial internships in Leatherhead, which are out of scope. |
| MSD Animal Health | Out of scope | 0 | Higherin lists a "register your interest" IT automation placement for 2027 in Milton Keynes, which is out of scope. MSD's Workday site had no UK student roles on 11 Dec 2026. |
| Elanco | Out of scope | 0 | Placements at Hook are IT and marketing only (£25,000). |
| Boehringer Ingelheim Animal Health | Not checked | 0 | Boehringer's job pages load only behind a bot check. |
| Dechra | Not found | 0 | Generic early-careers page only. |

## CROs and drug discovery services (11 December 2026)

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| Pharmaron | Found | 6 | Six 2027–28 placements on its own job site: four in Hoddesdon chemistry (analytical, synthetic, automation, product development), DMPK at Hoddesdon and metabolism at Rushden. All closed between 16 Oct and 27 Nov 2026. Pay "competitive". |
| Concept Life Sciences | Found (no dates) | 1 | Careers page describes "Year in Industry" placements; no adverts. |
| LGC | Found (no dates) | 1 | Careers page says it offers year-in-industry placements; no adverts found. Its job site could not be queried. |
| Sygnature Discovery | Not found | 0 | Only PhD professional internships at Macclesfield. |
| Evotec | Previous cycle only | 0 | Its 2025 placement advert (Abingdon) now returns 404; no 2027 adverts on careers.evotec.com. |
| Domainex | Previous cycle only | 0 | A board lists a 12-month chemistry placement starting Sept 2025. careers.domainex.co.uk returned 503 and the careers page lists no placements. |
| Quotient Sciences | Previous cycle only | 0 | Last round's Nottingham sandwich placements were posted 19 Dec 2025, expiring 31 Jan 2026 (boards). Its Dayforce job board had no placements on 11 Dec 2026. |
| Eurofins | Not found | 0 | Only an old 2020/21 placement and apprenticeships. |
| Intertek, Charnwood Molecular, Peak Proteins | Not found | 0 | |

## Tools, diagnostics and instruments (11 December 2026)

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| Revvity (Euroimmun) | Found | 1 | Open: assay development placement at East Boldon for summer 2027; interviews from January. No closing date. The only placement on jobs.revvity.com. |
| Thermo Fisher Scientific | Not confirmed | 0 | Bright Network lists a Basingstoke microbiology R&D placement (start 30 June 2027) for the Oxoid/Remel microbiology business, which the advert says has been acquired from Thermo Fisher. Thermo Fisher's Workday site shows only engineering and marketing interns in Paisley. |
| Qiagen (Manchester) | Previous cycle only | 0 | A molecular assay development placement ran for a Sept 2025 start (no visa sponsorship). Its Workday site could not be queried. |
| Malvern Panalytical | Previous cycle only | 0 | Its own article describes 15 year-in-industry placements for July 2022 – July 2023; boards show 2024–25 science and engineering placements. Nothing current found. |
| Randox | Not confirmed | 0 | Randox's news pages describe a long-running placement programme (60+ students a year in 2019), and boards show science placements in Antrim and Crumlin. Its job portal (GetGot) showed no placement adverts. |
| Bio-Techne | Out of scope | 0 | Only an 8–12 week customer experience summer internship at Abingdon. |
| Sartorius, Bruker, Illumina | Not found | 0 | No UK student roles on their job sites. |
| Promega UK, NEB UK, Horizon (Revvity), Cellular Highways, Genedrive, Abcam | Not found | 0 | No placement adverts. NEB Abingdon has taken placement students before (a Surrey graduate profile), but nothing is advertised. |

## Scale-ups and startups (11 December 2026)

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| Immunocore | Found | 15 | 23 year-in-industry adverts on its own Salesforce job site, all closing 11 Jan 2027 (assessment centres 22–25 Feb 2027, start 6 Sept 2027, Abingdon). The 15 that take science students were added. The 8 business-only ones (communications, finance, HR, two IT, legal, market access, marketing) were left out. |
| Alchemab | Previous cycle only | 0 | Investor job boards list 9–12 month placements for a Sept 2026 start (posted Apr 2026). Its careers page says "We currently have no open positions." |
| Isomorphic Labs | Not offered | 0 | Its FAQ answers "Not at the moment" to internships and placements. |
| Bicycle, bit.bio, Recursion (Exscientia), Mogrify, Achilles, Abcam | Not found | 0 | No placement text on their careers pages. |
| Autolus | Not checked | 0 | Site returned 403. |
| Verona Pharma | Not found | 0 | Now part of Merck & Co. (the site redirects to merck.com); see MSD. |
| 250 startups in data.js | Not found | 0 | A crawler opened each startup's home page and careers links and searched for placement text. None advertise an undergraduate placement year; APIS Assay Technologies offers PhD internships only. |

## Food, consumer and industrial (11 December 2026)

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| Church & Dwight (Folkestone) | Found | 1 | Open: R&D Intern placement from June 2027, posted 2 Oct 2026, no closing date (Workday). Found through the Leeds placement list. |
| Nestlé (York) | Not checked | 0 | nestle.co.uk returned 403 ("temporarily unavailable"). Boards list a 2027 R&D Product Experience placement in York (£26,000 pro rata, start 14 June 2027, applications from 2 Nov 2026), unconfirmed. |
| PepsiCo | Out of scope | 0 | UK placement year is supply chain and engineering (Leicester sites). |
| Cargill | Out of scope | 0 | Its university page offers a 13-month UK engineering placement programme. A board lists a 2027 R&D placement, not found on Cargill's site. |
| Kerry | Not confirmed | 0 | Its UK early-careers page mentions work placements; no UK science placement found in its job search. |
| Mondelez, Danone/Nutricia, AB Mauri / British Sugar, Quorn, Tate & Lyle, Diageo, BASF, Ecolab, Lubrizol, Novonesis, dsm-firmenich | Not found | 0 | No placement-year text on their careers pages; Diageo offers graduate schemes only. |

## Government bodies and research institutes (11 December 2026)

| Organisation | Status | Records | Notes and problems |
|---|---|---|---|
| Earlham Institute | Found | 1 | Year in Industry: applications 1–31 Oct 2026, start 8 Sept 2027, stipend £20,434 (2026/27), up to 2 places, UK students only. |
| The Pirbright Institute | Found | 1 | 11-month undergraduate internships (Sept–Aug); "next internship opportunities will be advertised in January 2027". |
| LifeArc | Found (no dates) | 1 | Page still shows the Sept 2026 intake (£26,000 + £1,300) as closed; no 2027 dates. |
| STFC (ISIS) | Found (no dates) | 1 | Yearly pattern: projects announced in September, applications in autumn, interviews Dec–Jan. Mostly physics, engineering and computing; some chemistry and biology roles. |
| Dstl | Previous cycle only | 1 | GOV.UK page says placement roles were added 23 Mar 2026 and expired 13 Apr 2026. Recorded as expected for the same months in 2027. |
| NPL | Out of scope | 0 | Its job site lists finance and economics sandwich placements; no science placement found. |
| Cefas | Out of scope | 0 | Placements are for college students, advertised during British Science Week. |
| Quadram Institute | Not found | 0 | Says it hosts "internships, placements and undergraduate students", but no placement-year scheme or adverts. |
| CRUK Scotland Institute | Out of scope | 0 | 8-week In2research summer placements only. |
| Rosalind Franklin Institute | Out of scope | 0 | School work-experience weeks only. |
| Rothamsted | Not found | 0 | "We're not accepting work experience placements currently." |
| Fera | Not checked | 0 | Site returned 429 (too many requests). |
| Diamond Light Source | Not checked | 0 | Site returned 403. |
| APHA, UKHSA, MHRA/NIBSC, Sanger, Genomics England, CRUK Manchester Institute, NIAB, James Hutton, Moredun | Not found | 0 | No undergraduate placement-year text on their careers pages. |

## Adjacent roles (11 December 2026)

| Company | Status | Records | Notes and problems |
|---|---|---|---|
| Amgen (Cambridge, Uxbridge) | Not confirmed | 0 | Higherin and Bright Network list "register your interest" 2027–28 placements in clinical operations, pharmacovigilance and biostatistics (start 26 June 2027). Amgen's Workday site had no UK placements and amgen.co.uk has no placement page. |
| Fortrea (Leeds) | Found | 4 | Business development, proposals and pricing placements for July 2027 that ask for life science students. A contracts placement (business, finance or law) was left out. Found via the Leeds list. |
| Inizio, L.E.K., Clarivate | Not found | 0 | No placement-year text on their careers pages. |
| IQVIA | Not checked | 0 | jobs.iqvia.com returned 403. |
| Avalere | Not found | 0 | |
| Patent firms (Mewburn Ellis, Carpmaels, Mathys & Squire, Reddie & Grose, Kilburn & Strode, HLK) | Out of scope | 0 | Graduate trainee roles only; no undergraduate placement year. Dehns and Carpmaels already have records. |

## University placement lists used

Public pages only; most university placement portals need a student login.

| University | Page | What it gave |
|---|---|---|
| Leeds (Faculty of Biological Sciences) | fbsplacements.leeds.ac.uk/placement-locations-2027-28/ | Employers expected to recruit for 2027–28. New leads: Church & Dwight (added), Fortrea (added), Labcorp (no UK placements on its Workday site), L'Oréal (site 404), STFC (added). Also confirms Almac, Bayer, Haleon, J&J, MSD, Sanofi, P&G and Unilever, which are already covered. |
| Manchester (Biosciences) | bmh.manchester.ac.uk/study/biosciences/options/industrial-experience/ | Past hosts: AstraZeneca, GSK, Pfizer, Unilever, Eurofins Agroscience, CRUK Manchester (Paterson) Institute. No new employers. |
| Newcastle (Biomedical Sciences) | ncl.ac.uk/bns/.../bbs-placements | Past hosts: AstraZeneca, GSK, Pfizer, L'Oréal, Reckitt, J&J. No new employers. |
| Queen's University Belfast (Biological Sciences) | qub.ac.uk/schools/SchoolofBiologicalSciences/... | Past hosts include Almac, AFBI and GSK. New: AFBI (added, unpaid). |
| Sheffield (Biosciences) | sheffield.ac.uk/biosciences/news/spending-year-industry-2019-placements | 2019 list (RB, AstraZeneca, GSK). Too old to use. |
| Nottingham (Biosciences) | Year in industry FAQ (PDF) | Says company lists exist per subject area, but they are not public. |
| Bath, Surrey, Kent, Reading, Cardiff, Birmingham, Loughborough, UCL | Not found | No public employer list found (pages 404 or behind a login). |
| Aston | Not checked | Returned a bot check (403). |

## Professional bodies and schemes

| Source | What it gave |
|---|---|
| ABPI recruiter pages | Leads only: Napp, UCB and Pharmaron list sandwich placements. Pharmaron confirmed; Napp and UCB not. |
| Cogent Skills | Runs Lonza's Slough placements (no live vacancies on 11 Dec 2026). Its job board lists only apprenticeships. |
| In2research | 8-week summer research placements (e.g. CRUK Scotland Institute): not placement years. |
| RSB job board | Returned 403. |
| Biochemical Society, SCI, EDT Year in Industry | Their careers pages moved (404); not used. |

## Job boards (discovery only)

Leads from these boards were checked on the employer's own site, and only confirmed ones were added.

| Board | Useful hits | Confirmed on employer site |
|---|---|---|
| Bright Network | Vertex, Pharmaron, Revvity, Immunocore, Amgen, Thermo Fisher (Oxoid), Nestlé, Malvern Panalytical, Evotec (old) | Vertex, Pharmaron, Revvity, Immunocore |
| TargetJobs | Almac 2027/28 placements, Pharmaron, Quotient (old), Zoetis, LGC | Almac (programme page), Pharmaron |
| Higherin / RateMyPlacement | Amgen, MSD (register interest), Kyowa Kirin, LGC, STFC | STFC (programme page only) |
| StudentJob / YoungCapital | Immunocore year-in-industry adverts | Immunocore |
| Gradcracker | PepsiCo (supply chain), Cambridge Consultants, patent firms | None in scope |
| Cogent Skills vacancies | Lonza (last cycle), Jazz (2025) | Lonza (programme page) |
| Investor job boards (RA Capital, DCVC) | Alchemab (Sept 2026 start) | None (careers page shows no open roles) |
