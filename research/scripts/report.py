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
