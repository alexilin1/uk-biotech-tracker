"""Step 2: open each candidate website and score it against the company record.

Signals (the brief's numbering):
  S1  the site shows the company's Companies House number, or its registered
      office postcode (from research/work/ch_profile.json)
  S2  an independent page links to this domain (harvested, or found by search
      and opened)
  S3  the site's content matches the record: a named founder, leader or current
      director, or the same city together with the same technology
  S4  the company's LinkedIn page links to the domain (not used: LinkedIn pages
      don't open without signing in)
Confidence: high = S1, or three signals; medium = two signals; else low.

Also collects, from the site itself: a careers page (and whether it mentions
internships or placements) and a LinkedIn company link.

Usage: python3 research/websites/scripts/verify.py <companies.json>
Reads  work/candidates.json and work/searched.json (candidates found by search)
Writes work/verified.json
"""
import json, os, re, sys, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from harvest import fetch, render, parse_links, host_of, norm, tokens, ROOT, WORK

PROFILES = json.load(open(os.path.join(ROOT, 'research', 'work', 'ch_profile.json')))
SUBPAGE = re.compile(r'privacy|terms|legal|contact|about|team|people|imprint|cookie|careers|jobs|join|vacanc|work-with-us|leadership|company|who-we-are|founders|board', re.I)
CAREERS = re.compile(r'career|jobs|join[- ]?(us|the[- ]team|our[- ]team)|vacanc|work[- ]with[- ]us|opportunities|hiring', re.I)
ATS = re.compile(r'(greenhouse\.io|lever\.co|workable\.com|ashbyhq\.com|teamtailor\.com|bamboohr\.com|recruitee\.com|personio\.|breezy\.hr|smartrecruiters\.com|jobs\.)', re.I)
PARKED = re.compile(r'domain (is )?for sale|buy this domain|this domain may be for sale|parked free|domain parking|hugedomains|sedo\.com|dan\.com|afternic|is available for purchase|related searches', re.I)
PLACEHOLDER = re.compile(r'coming soon|under construction|launching soon|website is on its way', re.I)
INTERN = re.compile(r'\bintern(ship)?s?\b|placement student|industrial placement|summer student|year in industry', re.I)
POSTCODE = re.compile(r'([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\s*$', re.I)


def text_of(body):
    body = re.sub(r'(?is)<(script|style|noscript)[^>]*>.*?</\1>', ' ', body)
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', body))


def people(company):
    names = set()
    for part in re.split(r'[,;]| and ', re.sub(r'\([^)]*\)', '', company.get('leaders', ''))):
        words = [w for w in re.findall(r"[A-Za-z][A-Za-z'\-]+", part) if w.lower() not in {'dr', 'prof', 'professor', 'sir', 'dame', 'mr', 'mrs', 'ms'}]
        if len(words) >= 2:
            names.add((words[0].lower(), words[-1].lower()))
    profile = PROFILES.get(company.get('companyNumber', ''), {})
    for officer in profile.get('officers', []):
        if officer.get('resigned') or 'director' not in officer.get('role', '').lower():
            continue
        if ',' in officer['name']:
            last, first = officer['name'].split(',', 1)
            first = first.split()[0] if first.split() else ''
            if first and len(last) > 2:
                names.add((first.lower(), last.strip().split()[-1].lower()))
    return names


def topic_words(company):
    stop = {'with', 'that', 'from', 'into', 'their', 'which', 'using', 'based', 'company', 'develops', 'developing', 'making',
            'platform', 'discovery', 'technology', 'technologies', 'biology', 'improve', 'better', 'faster', 'cheaper', 'people',
            'health', 'medicine', 'medicines', 'research', 'products', 'product', 'solutions', 'design', 'development', 'clinical',
            'conditions', 'treatment', 'targets', 'target', 'safety', 'security', 'biotech', 'scientists', 'science',
            'treat', 'treatments', 'therapies', 'therapy', 'new', 'patients', 'cancer', 'disease', 'diseases', 'drug', 'drugs'}
    return {w for w in norm(company.get('description', '')).split() if len(w) >= 6 and w not in stop}


# Live directory pages (incubators, universities, investors, BIA) that list
# companies with links to their sites.
LIVE_DIRECTORIES = [
    'https://www.bioindustry.org/member-directory.html',
    'https://www.babraham.com/campus-companies',
    'https://www.babraham.com/start-ups',
    'https://www.stevenagecatalyst.com/whos-here/',
    'https://www.stevenagecatalyst.com/community/',
    'https://www.cancerresearchhorizons.com/our-portfolio/our-start-up-portfolio',
    'https://www.cancerresearchhorizons.com/our-portfolio',
    'https://edinburgh-innovations.ed.ac.uk/our-companies',
    'https://edinburgh-innovations.ed.ac.uk/occ-portfolio',
    'https://www.cic.vc/companies/',
    'https://www.iqcapital.vc/portfolio',
    'https://www.enterprise.cam.ac.uk/our-portfolio/',
    'https://www.syncona.com/portfolio/',
    'https://www.oxfordscienceenterprises.com/portfolio/',
    'https://innovation.ox.ac.uk/spinout-companies/',
]


def links_to(page, root, final_host):
    info, body = fetch(page)
    if info.get('status') != 200:
        return False
    hosts = {host_of(root), final_host}
    return any(host_of(u) in hosts for u, _, _ in parse_links(body, info.get('final', page)))


def check_site(company, root, sources, harvested_sources=()):
    out = {'url': root, 'independent': sources, 'notes': []}
    info, body = fetch(root)
    if info.get('status') == 200 and len(text_of(body)) < 1500:
        r_info, r_body = render(root)  # Sites that build their text with JavaScript.
        if r_info.get('status') == 200 and len(text_of(r_body)) > len(text_of(body)):
            info, body = r_info, r_body
            out['rendered'] = True
    # A site that refuses plain requests (403, bot checks) is not opened in the
    # browser instead: that would get around the site's own block.
    out['status'] = info.get('status')
    out['final'] = info.get('final', root)
    if info.get('status') != 200 or not body:
        out['notes'].append(f"does not load ({info.get('status')} {info.get('error', '')})".strip())
        out['confidence'] = 'none'
        return out
    final_host = host_of(out['final'])
    if final_host != host_of(root):
        out['notes'].append(f'redirects to {final_host}')
    pages = {out['final']: body}
    links = parse_links(body, out['final'])
    sub = []
    for url, anchor, _ in links:
        if host_of(url) == final_host and (SUBPAGE.search(url) or SUBPAGE.search(anchor)) and url.split('#')[0] not in pages:
            sub.append(url.split('#')[0])
    for url in list(dict.fromkeys(sub))[:10]:
        sub_info, sub_body = fetch(url)
        if out.get('rendered') and sub_info.get('status') == 200 and len(text_of(sub_body)) < 800:
            sub_info, sub_body = render(url)
        if sub_info.get('status') == 200 and sub_body:
            pages[url] = sub_body
            links += parse_links(sub_body, url)
    texts = {url: text_of(b) for url, b in pages.items()}
    alltext = ' '.join(texts.values())
    lower = alltext.lower()
    home_text = texts[out['final']]

    if PARKED.search(home_text) and len(home_text) < 4000:
        out['notes'].append('looks parked or for sale')
        out['parked'] = True
    if PLACEHOLDER.search(home_text) and len(home_text) < 2500:
        out['notes'].append('placeholder page ("coming soon")')
    name_n = norm(company['name'])
    names = [company['name']] + company.get('aliases', [])
    out['name_on_site'] = any(norm(n) in norm(alltext) for n in names) or any(t in norm(alltext).replace(' ', '') for n in names for t in tokens(n) if len(t) >= 6)

    signals = {}
    number = company.get('companyNumber', '')
    compact = re.sub(r'\s+', '', alltext)
    if number:
        variants = {number, number.lstrip('0')} if number.isdigit() else {number}
        for url, t in texts.items():
            c = re.sub(r'\s+', '', t)
            if any(re.search(r'(?<!\d)' + re.escape(v) + r'(?!\d)', c) for v in variants if len(v) >= 6):
                signals['S1'] = f'Companies House number {number} shown on {url}'
                break
        if 'S1' not in signals:
            address = PROFILES.get(number, {}).get('address', '')
            m = POSTCODE.search(address)
            if m:
                pc = re.sub(r'\s+', '', m.group(1)).lower()
                for url, t in texts.items():
                    if pc in re.sub(r'\s+', '', t).lower():
                        signals['S1'] = f'registered office postcode {m.group(1).upper()} shown on {url}'
                        break
    # Independent pages: harvested ones are known to link here; pages found by
    # search are opened now and must link to this domain to count.
    confirmed = []
    for source in sources:
        if source.startswith('search:'):
            out['notes'].append(f'domain shown in {source}; not counted as an independent link')
            continue
        if source.startswith('research/raw/'):
            # A saved directory page: cite the live directory if it still links here.
            live = next((u for u in LIVE_DIRECTORIES if links_to(u, root, final_host)), None)
            confirmed.append(live or source)
            continue
        if source in harvested_sources:
            confirmed.append(source)
            continue
        s_info, s_body = fetch(source)
        if s_info.get('status') == 200 and any(host_of(u) in (host_of(root), final_host) for u, _, _ in parse_links(s_body, s_info.get('final', source))):
            confirmed.append(source)
        else:
            out['notes'].append(f'search result {source} does not link to the site')
    out['independent'] = confirmed
    if confirmed:
        signals['S2'] = 'linked from ' + ', '.join(confirmed[:3])
    matched_people = sorted({f'{f} {l}' for f, l in people(company) if re.search(rf'\b{re.escape(f)}\b[^.]{{0,25}}\b{re.escape(l)}\b', lower)})
    city = (company.get('city') or '').split('(')[0].split(',')[0].strip().lower()
    topic = sorted(w for w in topic_words(company) if w in lower)
    if matched_people:
        signals['S3'] = 'names ' + ', '.join(matched_people[:3])
    elif city and city in lower and len(topic) >= 2:
        signals['S3'] = f'same city ({city}) and technology ({", ".join(topic[:4])})'
    elif len(topic) >= 3:
        signals['S3'] = f'same technology ({", ".join(topic[:5])})'
    out['signals'] = signals
    count = len(signals)
    if not out['name_on_site'] or out.get('parked'):
        out['confidence'] = 'low'
    elif 'S1' in signals and signals['S1'].startswith('Companies House number'):
        out['confidence'] = 'high'
    elif count >= 3:
        out['confidence'] = 'high'
    elif count == 2:
        out['confidence'] = 'medium'
    else:
        out['confidence'] = 'low'
    if any(n.startswith('redirects to') for n in out['notes']) and not any(t in final_host.replace('-', '') for t in tokens(company['name'])):
        out['confidence'] = 'low'
        out['notes'].append('redirect target does not carry the company name: check for an acquisition')

    # Careers and LinkedIn, from the site's own pages.
    careers = None
    for url, anchor, _ in links:
        h = host_of(url)
        if (h == final_host and CAREERS.search(urllib.parse.urlparse(url).path)) or ATS.search(h):
            if 'linkedin' in h:
                continue
            c_info, c_body = fetch(url.split('#')[0])
            if c_info.get('status') == 200:
                careers = {'url': c_info.get('final', url), 'source': next((u for u, b in pages.items() if url in b or urllib.parse.urlparse(url).path in b), out['final'])}
                ctext = text_of(c_body)
                if INTERN.search(ctext):
                    careers['interns'] = INTERN.search(ctext).group(0)
                break
    if careers:
        out['careers'] = careers
    for url, anchor, _ in links:
        if 'linkedin.com/company/' in url:
            slug = url.split('/company/')[1].split('/')[0].split('?')[0]
            if slug:
                page = f'https://www.linkedin.com/company/{slug}/'
                status = fetch(page)[0].get('status')
                if status == 200:
                    out['linkedin'] = {'url': page, 'source': out['final']}
                    break
                out['notes'].append(f'site links a LinkedIn page that does not load ({status}): {page}')
    return out


def main():
    companies = {c['slug']: c for c in json.load(open(sys.argv[1]))}
    log_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'work', 'searchlog.json')
    for slug, entry in (json.load(open(log_path)) if os.path.exists(log_path) else {}).items():
        if slug in companies and entry.get('aliases'):
            companies[slug]['aliases'] = entry['aliases']
    candidates = json.load(open(os.path.join(WORK, 'candidates.json')))
    searched_path = os.path.join(WORK, 'searched.json')
    searched = json.load(open(searched_path)) if os.path.exists(searched_path) else {}
    jobs = []
    for slug, company in companies.items():
        sites = dict(candidates.get(slug, {}).get('sites', {}))
        harvested = {u for srcs in sites.values() for u in srcs}
        for item in searched.get(slug, {}).get('sites', []):
            root = item['url']
            sites[root] = sorted(set(sites.get(root, [])) | set(item.get('sources', [])))
        for root, sources in sites.items():
            jobs.append((slug, root, sources, harvested))
    only = set(sys.argv[2:])
    if only:
        jobs = [j for j in jobs if j[0] in only]
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(lambda j: (j[0], check_site(companies[j[0]], j[1], j[2], j[3])), jobs))
    out_path = os.path.join(WORK, 'verified.json')
    verified = json.load(open(out_path)) if os.path.exists(out_path) and only else {}
    for slug in only:
        verified.pop(slug, None)
    for slug, result in results:
        verified.setdefault(slug, []).append(result)
    json.dump(verified, open(out_path, 'w'), indent=1)
    counts = {}
    for slug, results in verified.items():
        best = max((r['confidence'] for r in results), key=['none', 'low', 'medium', 'high'].index)
        counts[best] = counts.get(best, 0) + 1
    print('checked', len(jobs), 'sites for', len({j[0] for j in jobs}), 'companies; best per company:', counts)


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    main()
