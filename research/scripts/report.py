"""Write output/summary.md and the unverified Companies House candidate tab."""
import csv, json, collections, re

rows = list(csv.DictReader(open('output/companies.csv')))
border = list(csv.DictReader(open('output/borderline.csv')))
excl = list(csv.DictReader(open('output/excluded.csv')))
unm = list(csv.DictReader(open('output/unmatched.csv')))
A = json.load(open('work/assembled.json'))
meta = {r['companies_house_number']: r for r in A['rows']}

# ---- unverified CH-only candidates: strongest signals (biotech SIC + bio name + campus), not already covered
covered = {r['companies_house_number'] for r in rows + border + excl}
cand = [r for r in csv.DictReader(open('work/shortlist.csv')) if int(r['score']) >= 9 and r['company_number'] not in covered]
with open('output/candidates_unverified.csv', 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['name', 'companies_house_number', 'incorporation_date', 'registered_address', 'sic_codes', 'why_listed', 'source_url', 'confidence'])
    for r in cand:
        w.writerow([r['company_name'].title(), r['company_number'], r['incorporation_date'], r['registered_office_address'], r['sics'],
                    'Active, incorporated 2018+, biotech/pharma SIC, life-science name and campus/innovation-centre address; not yet checked against a website or announcement',
                    'https://find-and-update.company-information.service.gov.uk/company/' + r['company_number'], 'low'])

def stage_bucket(s):
    s = s.lower()
    for k in ['pre-seed', 'seed', 'series a']:
        if s.startswith(k):
            return k.title().replace('Pre-Seed', 'Pre-seed')
    if s.startswith('grant'):
        return 'Grant-funded only'
    return 'Unknown'

def score(r):
    m = meta.get(r['companies_house_number'], {})
    s, why = 0, []
    if r['internship_or_placement_signal'].startswith('Y'):
        s += 4; why.append('UKRI studentship/placement-type award with the company')
    if m.get('_recent_funding'):
        s += 3; why.append(f"fresh funding ({r['last_round_type']} {r['last_round_date']})")
    if m.get('_led', 0) >= 2:
        s += 2; why.append(f"{m['_led']} UKRI company grants (active R&D projects)")
    elif m.get('_led', 0) == 1:
        s += 1; why.append('UKRI company grant')
    if r['spinout_from'] not in ('unknown', 'none known'):
        s += 1; why.append(f"university link ({r['spinout_from'].split(' (')[0]})")
    if r['campus_or_incubator'] != 'unknown':
        s += 1; why.append(f"based at {r['campus_or_incubator']}")
    if r['stage'].startswith(('Seed', 'Series A')):
        s += 1
    if r['confidence'] == 'high':
        s += 1
    if r['activity_flag']:
        s -= 5
    return s, why

ranked = sorted(rows, key=lambda r: -score(r)[0])[:20]

def tab(counter):
    return '\n'.join(f"| {k} | {v} |" for k, v in counter.most_common())

L = []
L.append('# UK early-stage biotech database: summary\n')
L.append(f"Last verified: 2026-12-10. Main table: **{len(rows)} companies** (`output/companies.csv`, `output/companies.json`).\n")
L.append(f"Also: {len(border)} borderline (`borderline.csv`), {len(excl)} checked and excluded with a reason (`excluded.csv`), "
         f"{len(unm)} found on the web but not yet matched to Companies House (`unmatched.csv`), and {len(cand)} unverified Companies House candidates (`candidates_unverified.csv`).\n")
L.append('## By region\n\n| Region | Companies |\n|---|---|\n' + tab(collections.Counter(r['city_region'].split(', ')[-1] for r in rows)) + '\n')
L.append('## By subsector\n\n| Subsector | Companies |\n|---|---|\n' + tab(collections.Counter(r['subsector'] for r in rows)) + '\n')
L.append('## By stage\n\n| Stage | Companies |\n|---|---|\n' + tab(collections.Counter(stage_bucket(r['stage']) for r in rows)) + '\n')
L.append('## By confidence\n\n| Confidence | Companies |\n|---|---|\n' + tab(collections.Counter(r['confidence'] for r in rows)) + '\n')
L.append('## 20 strongest internship signals\n')
L.append('No company website could be checked for careers pages or internship posts (see coverage log), so this ranking uses evidence from public records: '
         'UKRI studentship or placement-type awards involving the company (strongest), funding in 2025-2026, active UKRI company grants, a university link and a campus base. '
         'Treat it as a list of where to ask first, not a list of open internships.\n')
L.append('| # | Company | City / region | Subsector | Stage | Why |\n|---|---|---|---|---|---|')
for i, r in enumerate(ranked, 1):
    L.append(f"| {i} | {r['name']} | {r['city_region']} | {r['subsector']} | {r['stage'][:40]} | {'; '.join(score(r)[1])} |")
L.append('\n## Field notes\n')
L.append('- `founders`: where the tracker already had named leaders they come first; otherwise this lists current directors from Companies House, who are not always the founders.')
L.append('- `website`, `careers_page_url`, `hiring_now`, `approx_headcount`, `general_contact_email`: `unknown` for every row, because company websites were blocked from this research environment. These are the next fields to fill.')
L.append('- `stage`: from announcements where found. Without an announcement it is based on Companies House and UKRI: "Grant-funded (no share allotment in recent Companies House filings)" or "unknown (shares allotted...)".')
L.append('- `last_round_amount_gbp`: amounts announced in another currency are kept as announced and marked.')
L.append('- `confidence`: high = Companies House match plus an official or primary source (university, investor, company, UKRI grant); medium = Companies House plus a directory listing or grant title only; low = aggregator-only or name-only match.')
L.append('- `activity_flag`: "possibly dormant" when Companies House shows dormant accounts or no filing for 18+ months (a stand-in for the website check).')
open('output/summary.md', 'w').write('\n'.join(L) + '\n')
print('summary written; candidates_unverified', len(cand))

# ---------------- coverage log ----------------
web = [json.loads(l) for l in open('work/web_found.jsonl')]
name2num = json.load(open('work/web_nums.json'))
status_of = {}
for lst, lab in [(rows, 'main'), (border, 'borderline'), (excl, 'excluded')]:
    for r in lst:
        status_of[r['companies_house_number']] = lab
src_counts = collections.defaultdict(collections.Counter)
for r in web:
    num = name2num.get(r['name'])
    src_counts[r['found_via']][status_of.get(num, 'unmatched' if not num else 'not assembled')] += 1
gtr = json.load(open('work/gtr.json'))
n_gtr = sum(1 for v in gtr.values() if v.get('projects'))
gtr_main = sum(1 for r in rows if not r['grant_funded'].startswith('N'))
ch_total = sum(1 for _ in open('work/ch_all.csv')) - 1
short = sum(1 for _ in open('work/shortlist.csv')) - 1
C = []
C.append('# Coverage log\n')
C.append('Research run: 2026-12-10. "Leads" = companies the source gave; then how many ended up in the main table, borderline, excluded (checked but failing a rule), or unmatched (no Companies House match yet).\n')
C.append('## Automated sources\n')
C.append('| # | Source | Status | What was done | Result |\n|---|---|---|---|---|')
C.append(f'| 1 | Companies House advanced search (SIC 72110, 72190, 21100, 21200; incorporated 2018+; active) | done | Downloaded every match year by year ({ch_total:,} companies), scored by name, SIC and campus address | {short:,} likely-biotech shortlist; {len(cand)} strongest unverified candidates in `candidates_unverified.csv`; officers and filing history pulled for every company in the outputs |')
C.append(f'| 4 | UKRI Gateway to Research (incl. Innovate UK projects) | done | Looked up all {short:,} shortlisted companies by exact organisation name | {n_gtr} have UKRI projects; {gtr_main} rows in the main table show grant funding |')
C.append('\n## Web sources (companies per source)\n')
C.append('| Source group | Leads | Main | Borderline | Excluded | Unmatched |\n|---|---|---|---|---|---|')
for k, c in sorted(src_counts.items(), key=lambda x: -sum(x[1].values())):
    C.append(f"| {k} | {sum(c.values())} | {c['main']} | {c['borderline']} | {c['excluded']} | {c['unmatched']} |")
C.append('\n## Source checklist\n')
CHECK = [
 ('Companies House', 'done (bulk CSV + company, officer and filing pages)'),
 ('Oxford University Innovation', 'partial: spinout list page not found (404); covered through web search and the OSE portfolio'),
 ('Cambridge Enterprise', 'partial: portfolio page not found (404); covered through web search, CIC and Babraham/Milner news'),
 ('UCL Business', 'blocked: uclb.com redirects to uclventures.com, which is not allowed; covered through web search'),
 ('Imperial Enterprise', 'web search only (site not allowed)'),
 ("King's College London", 'web search only'),
 ('Edinburgh Innovations', 'done: Old College Capital portfolio page parsed, plus web search'),
 ('Manchester (UMIP), Bristol, Glasgow, Dundee, Nottingham, Birmingham, Sheffield, Southampton', 'web search only; Nottingham and Southampton gave no in-window biotech'),
 ('Babraham Research Campus', 'partial: directory URL returned 404; web search covered Accelerate@Babraham cohorts'),
 ('Stevenage Bioscience Catalyst', "done: \"Who's here\" directory parsed"),
 ('Harwell, BioCity/BioHub, Imperial White City Incubator, LBIC, Milner, Accelerate Cambridge', 'web search only; no directory reachable'),
 ('Start Codon', 'web search: absorbed into CIC in 2025; portfolio covered through the CIC companies page'),
 ('Petri, SynbiCITE, Deep Science Ventures, Entrepreneur First, Nucleate UK', 'web search only; no portfolio pages reachable'),
 ('MedCity, Cancer Research Horizons, LifeArc, Wellcome programmes', 'CRH portfolio page loads companies with JavaScript (not parsable); web search used'),
 ('Y Combinator (UK bio)', 'web search of YC directory pages'),
 ('UKRI Gateway to Research / Innovate UK', 'done (API)'),
 ('Biomedical Catalyst winner lists', 'web search only; partial lists'),
 ('Oxford Science Enterprises', 'done: portfolio page parsed (life-science companies only)'),
 ('Cambridge Innovation Capital', 'done: companies page parsed'),
 ('IQ Capital', 'done: companies page parsed'),
 ('Syncona', 'portfolio URL 404; web search used'),
 ('Northern Gritstone', 'blocked: site is northern-gritstone.com (hyphenated), which was not on the allowlist; web search used'),
 ('Parkwalk', 'blocked: site redirects to parkwalkadvisors.com without www (not allowed)'),
 ('Kindred, Octopus Ventures, SV Health, Advent, Ahren, Epidarex, Eos Advisory, British Business Bank funds', 'web search only'),
 ('BIA member directory', 'done: all pre-seed, seed and Series A members (108) parsed'),
 ('OBN, One Nucleus, UKBAA', 'not accessed (sites not allowed)'),
 ('Labiotech, Endpoints, Fierce Biotech, Business Weekly, BioPharma Dealmakers', 'web search results only'),
 ('Crunchbase / Dealroom free pages', 'only as search results; rows that rely on them alone are marked low confidence'),
 ('Snowballing (co-founders, campus neighbours, co-investors)', 'partial: campus and investor portfolios used; co-founder histories not done (needs LinkedIn/company sites)'),
]
C.append('| Source | Status |\n|---|---|')
for a, b in CHECK:
    C.append(f'| {a} | {b} |')
C.append('\n## Could not access\n')
C.append('- **Company websites**: this environment allowed only a short list of hosts, so no company website, careers page or contact page could be opened. Website, careers URL, hiring status, headcount and contact email are therefore `unknown` throughout, and the "website down / no posts for 18 months" dormancy check was replaced with a Companies House filing check.')
C.append('- Directory or portfolio pages that returned 404 or redirected to hosts outside the allowlist (listed above).')
C.append('- LinkedIn (for founder profiles).')
open('output/coverage_log.md', 'w').write('\n'.join(C) + '\n')
print('coverage log written')
