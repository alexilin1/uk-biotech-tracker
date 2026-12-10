"""Assemble the UK early-stage biotech database from collected sources.

Inputs (research/work): web_found.jsonl, web_nums.json, gtr.json, ch_profile.json, ch_all.csv
Outputs (research/output): companies.csv/.json, borderline.csv, excluded.csv, unmatched.csv
"""
import csv, json, re, os, collections, datetime

W = 'work/'
OUT = 'output/'
os.makedirs(OUT, exist_ok=True)
TODAY = '2026-12-10'
CH_URL = 'https://find-and-update.company-information.service.gov.uk/company/'

web = [json.loads(l) for l in open(W + 'web_found.jsonl')]
OVR = json.load(open(W + 'desc_overrides.json'))
def bia_tags(r):
    m = re.search(r'tags (.*)$', r.get('note', ''))
    return m.group(1).replace(', See full profile', '') if m else ''
name2num = json.load(open(W + 'web_nums.json'))
gtr = json.load(open(W + 'gtr.json'))
prof = json.load(open(W + 'ch_profile.json'))
chcsv = {r['company_number']: r for r in csv.DictReader(open(W + 'ch_all.csv'))}

AGGREGATORS = ('dealroom', 'seedtable', 'cbinsights', 'crunchbase', 'ellty', 'pulse2', 'startupmag', 'vestbee',
               'parsers.vc', 'nordic9', 'funding.tech.eu', 'startuprise', 'startupsmagazine', 'techfundingnews', 'ycombinator-multichannel')

# ---------- helpers ----------
def parse_date(s):
    for f in ('%d %B %Y', '%d %b %Y', '%Y-%m-%d'):
        try:
            return datetime.datetime.strptime(s.strip(), f).date()
        except Exception:
            pass
    return None

PC_REGION = [
    (r'^(EC|WC|E|N|NW|SE|SW|W)\d', 'London', 'London'),
    (r'^(BR|CR|DA|EN|HA|IG|KT|RM|SM|TW|UB|WD)\d', 'London', 'Greater London'),
    (r'^CB\d', 'East of England', 'Cambridge'), (r'^SG\d', 'East of England', 'Stevenage/Herts'),
    (r'^(IP|NR|CO|CM|AL|LU|PE|SS)\d', 'East of England', ''),
    (r'^OX\d', 'South East', 'Oxford'),
    (r'^(RG|GU|MK|HP|SL|BN|CT|ME|TN|RH|PO|SO)\d', 'South East', ''),
    (r'^M\d', 'North West', 'Manchester'), (r'^SK\d', 'North West', 'Cheshire (incl. Alderley Park)'), (r'^L\d', 'North West', 'Liverpool'),
    (r'^(WA|CH|PR|BB|BL|OL|WN|CW|FY|LA|CA)\d', 'North West', ''),
    (r'^S\d', 'Yorkshire and the Humber', 'Sheffield'), (r'^LS\d', 'Yorkshire and the Humber', 'Leeds'), (r'^YO\d', 'Yorkshire and the Humber', 'York'),
    (r'^(BD|HD|HX|HG|WF|HU|DN)\d', 'Yorkshire and the Humber', ''),
    (r'^(NE|SR|DH|DL|TS)\d', 'North East', ''),
    (r'^B\d', 'West Midlands', 'Birmingham'), (r'^CV\d', 'West Midlands', 'Coventry'), (r'^(WV|WS|DY|ST|TF|WR|HR)\d', 'West Midlands', ''),
    (r'^NG\d', 'East Midlands', 'Nottingham'), (r'^(DE|LE|NN|LN)\d', 'East Midlands', ''),
    (r'^BS\d', 'South West', 'Bristol'), (r'^(BA|EX|PL|TQ|TR|GL|SN|SP|DT|BH|TA)\d', 'South West', ''),
    (r'^EH\d', 'Scotland', 'Edinburgh'), (r'^G\d', 'Scotland', 'Glasgow'), (r'^DD\d', 'Scotland', 'Dundee'), (r'^AB\d', 'Scotland', 'Aberdeen'),
    (r'^(KY|FK|PA|IV|KA|ML|PH|TD|DG|ZE|KW|HS)\d', 'Scotland', ''),
    (r'^CF\d', 'Wales', 'Cardiff'), (r'^SA\d', 'Wales', 'Swansea'), (r'^(NP|LL|SY|LD)\d', 'Wales', ''),
    (r'^BT\d', 'Northern Ireland', 'Belfast'),
]
def region(addr):
    m = re.findall(r'\b([A-Z]{1,2}\d[A-Z\d]?)\s*\d[A-Z]{2}\b', addr.upper())
    if not m:
        return 'Unknown', ''
    pc = m[-1]
    for rx, reg, city in PC_REGION:
        if re.match(rx, pc):
            return reg, city
    return 'Unknown', ''

CAMPUSES = [('babraham', 'Babraham Research Campus'), ('bioscience catalyst', 'Stevenage Bioscience Catalyst'), ('gunnels wood', 'Stevenage Bioscience Catalyst'),
            ('harwell', 'Harwell Campus'), ('biocity', 'BioCity'), ('biohub', 'BioHub Birmingham'), ('alderley', 'Alderley Park'),
            ('london bioscience innovation', 'London BioScience Innovation Centre'), ('scale space', 'Scale Space / White City'), ('white city', 'White City'),
            ('i-hub', 'Imperial Translation & Innovation Hub (White City)'), ('translation & innovation hub', 'Imperial Translation & Innovation Hub (White City)'),
            ('milner', 'Milner Therapeutics Institute'), ('granta park', 'Granta Park'), ('genome campus', 'Wellcome Genome Campus'), ('hinxton', 'Wellcome Genome Campus'),
            ('cambridge science park', 'Cambridge Science Park'), ('milton road', 'Cambridge Science Park'), ('oxford science park', 'Oxford Science Park'), ('magdalen centre', 'Oxford Science Park'),
            ('begbroke', 'Begbroke Science Park'), ('bioescalator', 'Oxford BioEscalator'), ('old road campus', 'Oxford Old Road Campus'), ('roslin', 'Roslin Innovation Centre / Easter Bush'),
            ('bioquarter', 'Edinburgh BioQuarter'), ('pentlands science park', 'Pentlands Science Park'), ('medicity', 'MediCity Nottingham'), ('norwich research park', 'Norwich Research Park'),
            ('colworth', 'Colworth Park'), ('chesterford', 'Chesterford Research Park'), ('rosalind franklin', 'Rosalind Franklin Institute'), ('wood centre', 'Wood Centre for Innovation'),
            ('unity campus', 'Unity Campus'), ('moneta', 'Moneta (Babraham)'), ('cambridge biomedical campus', 'Cambridge Biomedical Campus'), ('discovery park', 'Discovery Park (Sandwich)'),
            ('sci-tech daresbury', 'Sci-Tech Daresbury'), ('daresbury', 'Sci-Tech Daresbury'), ('wellcome', 'Wellcome-linked site'), ('bristol & bath science park', 'Bristol & Bath Science Park'),
            ('innovation centre', 'Innovation Centre (see address)'), ('science park', 'Science Park (see address)')]
def campus(addr, extra=''):
    a = (addr + ' ' + extra).lower()
    for k, v in CAMPUSES:
        if k in a:
            return v
    return 'unknown'

SUBSECTORS = [
    ('cell and gene therapy', r'gene therap|\baav\b|car-?t\b|cell therap|crispr|gene edit|genome edit|capsid|viral vector|lentivir|stem cell|\batmp\b|tcr\b|t[- ]cell therap|car-nk|gene control|cell and gene|gene-?therapy'),
    ('techbio / AI for drug discovery', r'\bai\b|a\.i\.|machine learning|deep learning|artificial intelligence|computational|in silico|foundation model|generative|virtual scientist|data platform|algorithm|neural network|quantum'),
    ('diagnostics', r'diagnos|\bassay|biomarker|liquid biopsy|\bdx\b|detection|screening test|point[- ]of[- ]care|\btest\b|companion diagnostic|pathology|biopsy|sensor'),
    ('genomics', r'genom|sequenc|methylation|epigenom|\bomics|transcriptom|proteom|multi-?omic|genetic'),
    ('agri / food biotech', r'\bcrop|plant|agri|food|livestock|animal health|veterinar|aquacult|insect|pest|herbicid|weed|dairy|\bmeat\b|cultivated|seed\b|soil|fung(al|i)|mycel|pet\b|feed\b|wheat|biopesticide'),
    ('climate / industrial biotech', r'enzym|biofuel|carbon|plastic|industrial|chemical|material|biochar|algae|textile|bioremed|mineral|waste|sustainab|fermentation|yeast oil|biomanufactur'),
    ('synthetic biology', r'synthetic biolog|engineering biology|engineered biolog|synbio|biofoundry|biophoundry|genetic circuit|cell-free|dna synthes|biodesign'),
    ('biomanufacturing', r'manufactur|bioprocess|\bcdmo|scale-?up|bioreactor|downstream|upstream|purification|cell culture media'),
    ('research tools', r'reagent|research tool|microscop|instrument|organoid|cell culture|in vitro model|lab automation|single[- ]cell|mass spectrometr|platform technolog|\bcro\b|screening platform|antibody discovery tool|nanoparticle tracking|flow cytometr'),
    ('therapeutics', r'therapeut|antibod|drug|small molecule|peptide|vaccin|oncolog|cancer|immun|inhibitor|degrader|molecular glue|radiopharm|\brna\b|mrna|sirna|antisense|oligonucleotide|biologic|treatment|therapy|pharma|medicine|antimicrob|antibiotic|phage|microbiome|neuro|fibrosis|obesity|\btx\b|\brx\b|bio\b'),
]
def subsector(text):
    t = text.lower()
    if re.search(r'\bcrop|\bplant|agri|wheat|maize|livestock|aquacult|herbicid|weed', t) and not re.search(r'implant|plant-based medicine', t):
        return 'agri / food biotech'
    for name, rx in SUBSECTORS:
        if re.search(rx, t):
            return name
    return 'unknown'

BIO_RX = re.compile(r'bio|thera|pharm|gene|genom|omic|cell|immun|onco|antibod|protein|peptid|rna|dna|crispr|vaccin|molecul|enzym|ferment|microb|bacteri|phage|vir|diagnos|assay|synth|drug|lipid|neuro|regen|tissue|organoid|stem|vector|nucle|metabol|life scien|discover|\btx\b|\brx\b|\bdx\b|algae|yeast|mycel|fung|plant|crop|cancer|tumou?r|disease|clinical|medicine|antimicrob|infect|patholog|biomarker', re.I)
MEDTECH_RX = re.compile(r'\bdevice|implant|surgical|surgery|wearable|software|\bapp\b|digital|robot|imaging|ultrasound|echocardiograph|stent|catheter|prosthe|orthop|dental|sensor hardware|telehealth|platform for clinicians|electronic|bioelectronic|neurostimulat|laser|optic|photonic|radar|monitor', re.I)

ROUND_ORDER = {'pre-seed': 'Pre-seed', 'seed': 'Seed', 'series a': 'Series A', 'grant': 'Grant-funded'}
def norm_round(s):
    s = (s or '').lower()
    if re.search(r'series [b-z]\b|series b\+|growth|ipo', s):
        return 'LATE'
    if 'pre-series a' in s or 'pre series a' in s:
        return 'Seed'
    if 'series a' in s:
        return 'Series A'
    if 'pre-seed' in s or 'preseed' in s or 'pre seed' in s:
        return 'Pre-seed'
    if 'seed' in s:
        return 'Seed'
    if 'grant' in s:
        return 'Grant-funded'
    return ''

COMPANY_LED = {'Collaborative R&D', 'Grant for R&D', 'Feasibility Studies', 'Study', 'Fast Start Response', 'Launchpad', 'Investment Accelerator',
               'Small Business Research Initiative', 'CR&D Bilateral', 'Research and Innovation', 'Smart', 'Knowledge Transfer Partnership', 'EU-Funded'}

def norm_name(n):
    return re.sub(r'[^a-z0-9]', '', re.sub(r'\b(limited|ltd)\b', '', n.lower()))

def money_gbp(amount):
    a = (amount or '').strip()
    if not a or a.lower() == 'unknown':
        return 'unknown'
    if a.startswith('£'):
        return a.split(' ')[0] if '(' not in a else a
    return a + ' (not GBP; as announced)'

def is_aggregator(u):
    return any(x in u for x in AGGREGATORS)

# ---------- group web-found records by company number ----------
by_num = collections.defaultdict(list)
unmatched = []
for r in web:
    num = name2num.get(r['name'])
    if num:
        by_num[num].append(r)
    else:
        unmatched.append(r)

grant_nums = {k for k, v in gtr.items() if v.get('projects')}
all_nums = set(by_num) | grant_nums

rows, borderline, excluded, nonuk = [], [], [], []
missing_profile = []
for num in sorted(all_nums):
    p = prof.get(num)
    recs = by_num.get(num, [])
    if not p:
        missing_profile.append(num)
        continue
    inc = parse_date(p.get('incorporated', ''))
    status = p.get('status', '')
    name = p.get('name') or (recs[0]['name'] if recs else num)
    addr = p.get('address', '')
    reasons = []
    if 'active' not in status.lower() or 'liquidation' in status.lower() or 'proposal to strike off' in status.lower():
        reasons.append(f'CH status: {status or "unknown"}')
    if not inc or inc < datetime.date(2018, 1, 1):
        reasons.append(f'incorporated {inc or "unknown"} (before 2018)')
    rounds = [norm_round(r.get('round', '')) for r in recs]
    if 'LATE' in rounds:
        reasons.append('raised Series B or later / not early stage')
    if 'public limited' in (p.get('type') or '').lower() or name.upper().endswith(' PLC'):
        reasons.append('public limited company (listed or past early stage)')
    if 'IPO' in ' '.join(r.get('round', '') for r in recs):
        reasons.append('listed company')
    # projects
    projects = gtr.get(num, {}).get('projects', [])
    led = [x for x in projects if x.get('grantCategory') in COMPANY_LED or x.get('leadFunder') in ('Innovate UK', 'ISCF', 'TMF')]
    stud = [x for x in projects if x.get('grantCategory') in ('Studentship', 'Knowledge Transfer Partnership') or 'Inn.Scholar' in (x.get('leadFunder') or '')]
    filings = p.get('filings', [])
    codes = [f[1] for f in filings if len(f) > 1]
    sh01 = [f for f in filings if len(f) > 1 and f[1] == 'SH01']
    last_filing = max([d for d in (parse_date(f[0]) for f in filings) if d] or [None]) if filings else None
    aa = [f for f in filings if len(f) > 2 and f[1].startswith('AA')]
    dormant_flag = ''
    if aa and 'dormant' in aa[0][2].lower():
        dormant_flag = 'possibly dormant (latest accounts filed as dormant)'
    elif last_filing and (datetime.date(2026, 12, 10) - last_filing).days > 548:
        dormant_flag = 'possibly dormant (no Companies House filing in 18+ months)'
    # text for classification
    notes = '; '.join([r.get('note', '') for r in recs])
    ptxt = ' '.join([(x.get('title') or '') + ' ' + (x.get('abstract') or '')[:200] for x in projects])
    sics = ' '.join(p.get('sic', [])) or chcsv.get(num, {}).get('sics', '')
    text = f"{name} {notes} {ptxt}"
    BIA_MAP = {'ATMP': 'cell and gene therapy', 'Agri biotech': 'agri / food biotech', 'Genomics': 'genomics', 'Tech Bio': 'techbio / AI for drug discovery'}
    clean_notes = re.sub(r'BIA member; region [^;]*; tags [^;]*|OSE tagline:|OCC sector: [^;]*|campus:[^;]*|(IQ Capital|CIC) portfolio', '', notes)
    ov_txt = ' '.join(OVR.get(r['name'], '') for r in recs)
    biat = [bia_tags(r).split(', ')[0] for r in recs if r.get('found_via') == 'directory:BIA']
    sub = subsector(ov_txt + ' ' + clean_notes) if (ov_txt + clean_notes).strip(' ;') else 'unknown'
    if sub == 'unknown' and biat and biat[0] in BIA_MAP:
        sub = BIA_MAP[biat[0]]
    if sub == 'unknown':
        sub = subsector(' '.join(bia_tags(r).replace('Platform Technology', '') for r in recs) + ' ' + ' '.join(x.get('title') or '' for x in projects))
    if sub == 'unknown':
        sub = subsector(name)
    if sub == 'unknown':
        sub = subsector(text + ' ' + sics)
    if sub == 'unknown' and any(x.startswith(('72110', '21')) for x in sics.split()):
        sub = 'therapeutics (unconfirmed)' if any(x.startswith('21') for x in sics.split()) else 'unknown'
    bio_evidence = bool(BIO_RX.search(name + ' ' + notes + ' ' + ' '.join(x.get('title') or '' for x in projects))) or any(s.startswith(('72110', '21')) for s in sics.split())
    border_reasons = []
    if MEDTECH_RX.search(name + ' ' + notes + ' ' + ' '.join(x.get('title') or '' for x in projects)) and not re.search(r'therapeut|antibod|gene|cell therap|diagnos|assay|biomarker|drug|protein|rna|microb|enzym|vaccin', (name + ' ' + notes + ' ' + ' '.join(x.get('title') or '' for x in projects)).lower()):
        border_reasons.append('mainly device/software/digital; biology component unclear')
    LIFE_SIC = ('72', '21', '20', '32', '86', '01', '10', '26', '7120', '7490', '4646')
    if recs and not BIO_RX.search(name) and not any(x.startswith(LIFE_SIC) for x in sics.split()):
        border_reasons.append('Companies House match is by name only and registered SIC is not life-science: check this is the right company')
    if 'borderline' in notes.lower() or 'check bio' in notes.lower():
        border_reasons.append('flagged during research as borderline')
    if not bio_evidence:
        border_reasons.append('biotech activity not confirmed from name, SIC or grants')
    # stage
    known = [x for x in rounds if x and x != 'LATE']
    order = ['Grant-funded', 'Pre-seed', 'Seed', 'Series A']
    stage = max(known, key=order.index) if known else ''
    last = None
    for r in recs:
        if norm_round(r.get('round', '')) == stage and r.get('round'):
            if not last or ((r.get('date') or '').replace('unknown', '')) > ((last.get('date') or '').replace('unknown', '')):
                last = r
    if not stage:
        if led and not sh01:
            stage = 'Grant-funded (no share allotment in recent Companies House filings)'
        elif sh01:
            stage = 'unknown (shares allotted per Companies House; round not public)'
        elif led:
            stage = 'Grant-funded'
        else:
            stage = 'unknown'
    if stage.startswith('unknown') and recs and inc and inc.year <= 2021 and any(r.get('found_via', '').startswith(('investor:', 'directory:', 'campus:')) for r in recs):
        border_reasons.append('stage not verified: venture-backed since 2021 or earlier and may be past Series A')
    reg, city = region(addr)
    origin = next((r['origin'] for r in recs if r.get('origin') and r['origin'] not in ('none', 'unknown')), '')
    spin = re.sub(r'\s*\((OSE|OCC) portfolio\)', '', origin) if origin and 'portfolio' not in origin.lower() or origin.startswith(('Oxford (OSE', 'Edinburgh (OCC')) else ''
    if origin.startswith('Oxford (OSE'):
        spin = 'Oxford (via Oxford Science Enterprises portfolio; spinout status not confirmed)'
    if origin.startswith('Edinburgh (OCC'):
        spin = 'Edinburgh (Old College Capital portfolio)'
    investors = '; '.join(dict.fromkeys(i.strip() for r in recs for i in re.split(r',|;', r.get('investors', '')) if i.strip() and i.strip().lower() != 'unknown')) or 'unknown'
    urls = list(dict.fromkeys(u for r in recs for u in r.get('urls', '').split() if u.startswith('http')))
    urls.append(CH_URL + num)
    urls += ['https://gtr.ukri.org/projects?ref=' + x['id'] if False else 'https://gtr.ukri.org/project/' + x['id'] for x in led[:2]]
    primary = [u for u in urls if not is_aggregator(u)]
    grant_str = 'N (none found in UKRI Gateway to Research)'
    if led:
        funders = sorted(set(x.get('leadFunder') or '' for x in led))
        grant_str = f"Y - {len(led)} UKRI project(s) as company (funders: {', '.join(funders)}); e.g. https://gtr.ukri.org/project/{led[0]['id']}"
    elif any(r.get('round', '').lower().startswith('grant') for r in recs):
        g = next(r for r in recs if r.get('round', '').lower().startswith('grant'))
        grant_str = f"Y - {g.get('amount')} ({g.get('investors')}); {g.get('urls').split()[0]}"
    elif projects:
        grant_str = f"partner only - named on {len(projects)} UKRI academic project(s)"
    directors = [o for o in p.get('officers', []) if not o['resigned'] and 'director' in o['role'].lower() and not re.search(r'\b(LIMITED|LTD|LLP|PLC|NOMINEES|SERVICES)\b', o['name'])]
    def fmt(n):
        if ',' in n:
            last_, first = n.split(',', 1)
            first = re.sub(r'\b(Dr|Prof|Professor|Mr|Mrs|Ms|Doctor|Sir)\b\.?', '', first).strip()
            return f"{first.split()[0] if first else ''} {last_.title()}".strip()
        return n.title()
    founders = ('Directors (Companies House): ' + '; '.join(fmt(o['name']) for o in directors[:6])) if directors else 'unknown'
    leaders = next((r['note'].split('leaders: ', 1)[1] for r in recs if 'leaders: ' in r.get('note', '')), '')
    if leaders:
        founders = f"{leaders} | {founders}"
    # internship signal
    if stud:
        intern = f"Y - UKRI studentship/placement-type award: {stud[0].get('title','')[:90]} (https://gtr.ukri.org/project/{stud[0]['id']})"
    else:
        intern = 'unknown'
    # description in own words
    desc_bits = []
    note_clean = re.sub(r'(OSE tagline:[^;]*|BIA member; region [^;]*; tags [^;]*|campus:[^;]*|OCC sector: [^;]*|existing tracker: |; leaders:.*|aggregator only|check [a-z ]+|;?\\s*borderline|(IQ Capital|CIC) portfolio|\\bSBC\\b|Harwell|Milner ecosystem|DSV alumni)', '', notes)
    note_clean = re.sub(r'\\s*;\\s*(;\\s*)+', '; ', note_clean).strip(' ;,')
    if 'existing tracker: ' in notes:
        note_clean = next(r['note'].split('existing tracker: ', 1)[1].split('; leaders:')[0] for r in recs if 'existing tracker: ' in r.get('note', ''))
    if note_clean:
        desc_bits.append(note_clean[:160])
    if led and not note_clean:
        cands = [x.get('title') or '' for x in led if norm_name(name) not in re.sub(r'[^a-z0-9]', '', (x.get('title') or '').lower())] or [led[0].get('title') or '']
        t = cands[0]
        desc_bits.append(f"{sub[0].upper() + sub[1:]} company; UKRI project: {t[:110].rstrip('.')}")
    if not desc_bits:
        desc_bits.append(f"{sub} company (SIC {sics.split(' - ')[0] if sics else 'n/a'})")
    desc = desc_bits[0]
    ov = next((OVR[r['name']] for r in recs if r['name'] in OVR), None)
    bia = next((r for r in recs if r.get('found_via') == 'directory:BIA'), None)
    if ov:
        desc = ov
    elif bia and not note_clean.replace(bia_tags(bia), '').strip(' ;,'):
        tt = bia_tags(bia)
        tech, areas = (tt.split(', ')[0], [x for x in tt.split(', ')[1:] if x not in ('Any', 'Platform Technology', 'See full profile')])
        desc = f"{', '.join(dict.fromkeys(areas)) or 'Life-science'} focus; BIA directory lists it as {tech}" + (f"; {led[0].get('title','')[:80].lower()} (UKRI project)" if led else '')
    # confidence
    if not reasons:
        if (any(not is_aggregator(u) and 'company-information' not in u for u in urls) or led) and bio_evidence:
            conf = 'high' if (led or any(re.search(r'\.ac\.uk|gov\.uk|catapult|ukri|syncona|synconaltd|oxfordscience|cic\.vc|iqcapital|edinburgh-innovations|stevenagecatalyst|ycombinator|developmentbank|cancerresearchhorizons|icr\.ac|sanger|milner|ox\.ac|uclb|british-business-bank|northern-gritstone|sciencecreates|mrclmb|bioescalator|kcl\.ac|crick', u) for u in urls if 'company-information' not in u)) else 'medium'
        else:
            conf = 'medium' if bio_evidence else 'low'
        if urls and all(is_aggregator(u) or 'company-information' in u for u in urls) and not led:
            conf = 'low'
    else:
        conf = ''
    if conf == 'high' and not recs:
        conf = 'medium'  # biotech status inferred from Companies House + UKRI grant titles only
    row = {
        'name': name.title() if name.isupper() else name,
        'website': 'unknown',
        'companies_house_number': num,
        'incorporation_date': inc.isoformat() if inc else 'unknown',
        'city_region': f"{city + ', ' if city else ''}{reg}",
        'region': reg,
        'campus_or_incubator': campus(addr, ' '.join(r.get('note', '') for r in recs)),
        'spinout_from': spin or 'unknown',
        'subsector': sub,
        'one_line_description': desc,
        'technology_modality': (biat[0] + ' (BIA category)') if biat and not ov else ('see description' if desc else 'unknown'),
        'stage': stage,
        'last_round_type': (last or {}).get('round', 'unknown') if last else 'unknown',
        'last_round_amount_gbp': money_gbp((last or {}).get('amount')) if last else 'unknown',
        'last_round_date': (last or {}).get('date', 'unknown') if last else 'unknown',
        'known_investors': investors,
        'grant_funded': grant_str,
        'founders': founders,
        'approx_headcount': 'unknown',
        'careers_page_url': 'unknown',
        'hiring_now': 'unknown',
        'internship_or_placement_signal': intern,
        'general_contact_email': 'unknown',
        'source_urls': ' '.join(dict.fromkeys(urls)),
        'confidence': conf,
        'last_verified_date': TODAY,
        'activity_flag': dormant_flag,
        'registered_address': addr,
        'sic_codes': sics,
        'found_via': '; '.join(dict.fromkeys(r.get('found_via', '') for r in recs)) or 'Companies House SIC search + UKRI GtR',
        '_recent_funding': bool(last) and (last.get('date') or '')[:4] in ('2025', '2026'),
        '_led': len(led), '_stud': len(stud),
    }
    if row['spinout_from'] == 'unknown' and recs and any(r.get('origin') in ('none',) for r in recs):
        row['spinout_from'] = 'none known'
    if num.startswith(('BR', 'FC', 'OE')) or re.search(r'\b(CO\.,? LTD|INC\.?|GMBH|B\.V\.|S\.A\.|AG)$', name.upper()) or re.search(r'\b(UK|\(UK\)|U\.K\.|EUROPE|INTERNATIONAL)\s+(LIMITED|LTD\.?)$', name.upper()):
        row['note'] = 'non-UK company with a UK establishment, or likely UK subsidiary of a non-UK company (name ends in UK/Europe/International Ltd)' 
        nonuk.append(row)
    elif reasons:
        if recs and not BIO_RX.search(name) and not any(x.startswith(('72', '21', '20', '32', '86', '01', '10', '26')) for x in sics.split()):
            reasons.append('NOTE: matched by name only and SIC is not life-science, so this may be a different company with the same name')
        row['exclusion_reason'] = '; '.join(reasons)
        excluded.append(row)
    elif border_reasons:
        row['borderline_reason'] = '; '.join(border_reasons)
        borderline.append(row)
    else:
        rows.append(row)

# dedupe by name (same company, different CH numbers is unusual; keep first)
FIELDS = ['name', 'website', 'companies_house_number', 'incorporation_date', 'city_region', 'campus_or_incubator', 'spinout_from', 'subsector',
          'one_line_description', 'technology_modality', 'stage', 'last_round_type', 'last_round_amount_gbp', 'last_round_date', 'known_investors',
          'grant_funded', 'founders', 'approx_headcount', 'careers_page_url', 'hiring_now', 'internship_or_placement_signal', 'general_contact_email',
          'source_urls', 'confidence', 'last_verified_date', 'activity_flag', 'registered_address', 'sic_codes', 'found_via']
REG_ORDER = ['London', 'East of England', 'South East', 'South West', 'West Midlands', 'East Midlands', 'North West', 'Yorkshire and the Humber', 'North East', 'Scotland', 'Wales', 'Northern Ireland', 'Unknown']
key = lambda r: (REG_ORDER.index(r['region']) if r['region'] in REG_ORDER else 99, r['subsector'], r['name'].lower())
for lst, fn, extra in [(rows, 'companies', []), (borderline, 'borderline', ['borderline_reason']), (excluded, 'excluded', ['exclusion_reason']), (nonuk, 'non_uk_with_uk_site', ['note', 'exclusion_reason'])]:
    lst.sort(key=key)
    with open(OUT + fn + '.csv', 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=FIELDS + extra, extrasaction='ignore'); w.writeheader(); w.writerows(lst)
json.dump([{k: r[k] for k in FIELDS} for r in rows], open(OUT + 'companies.json', 'w'), indent=1, ensure_ascii=False)
seen = set(); um = []
for r in unmatched:
    if r['name'] in seen: continue
    seen.add(r['name']); um.append(r)
with open(OUT + 'unmatched.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=['name', 'origin', 'round', 'amount', 'date', 'investors', 'urls', 'note', 'found_via']); w.writeheader(); w.writerows(um)
json.dump({'rows': rows, 'borderline': borderline, 'excluded': excluded}, open(W + 'assembled.json', 'w'), default=str)
print('non-UK', len(nonuk), 'main', len(rows), 'borderline', len(borderline), 'excluded', len(excluded), 'unmatched', len(um), 'missing profile', len(missing_profile))
