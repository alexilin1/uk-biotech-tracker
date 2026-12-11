"""Step 1: find candidate websites that independent pages already link to.

Reads every page a company record cites (sourceUrl, moreSources) and the saved
directory pages in research/raw/pages (incubators, universities, investors,
BIA). A link becomes a candidate for a company only when the page links to it
next to the company's name and the domain carries a distinctive word of the
name, or the link text is the name itself. No URL is ever built from a name.

Usage: python3 research/websites/scripts/harvest.py <companies.json>
Writes research/websites/work/candidates.json
"""
import hashlib, html, json, os, re, sys, time, urllib.parse, urllib.request
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
CACHE = os.path.join(ROOT, 'research', 'websites', 'cache')
WORK = os.path.join(ROOT, 'research', 'websites', 'work')
os.makedirs(CACHE, exist_ok=True)
os.makedirs(WORK, exist_ok=True)
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'

# Hosts that are never a company's own site.
NOT_COMPANY = re.compile(r'(^|\.)(linkedin|twitter|x|facebook|instagram|youtube|youtu|google|goo|bit|t|apple|microsoft|github|wikipedia|'
                         r'gov|ac|nhs|ukri|europa|nih|crunchbase|dealroom|pitchbook|cbinsights|tracxn|medium|substack|wordpress|wix|'
                         r'bioindustry|bbc|ft|reuters|businesswire|prnewswire|globenewswire|fiercebiotech|endpts|labiotech|uktech|'
                         r'sifted|techcrunch|businessweekly|cambridgenetwork|pulse2|startupmag|bdaily|insidermedia|irishtimes|'
                         r'eventbrite|mailchimp|hubspot|vimeo|soundcloud|spotify|tiktok|whatsapp|addtoany|sharethis|'
                         r'cookiebot|onetrust|gstatic|googleapis|cloudflare|jsdelivr|typekit|w3|schema|creativecommons|'
                         r'companieshouse|company-information|opencorporates|endole|find-and-update)\.')
GENERIC = {'therapeutics', 'therapeutic', 'therapies', 'bio', 'biotech', 'biotechnology', 'biosciences', 'bioscience', 'ltd', 'limited',
           'the', 'health', 'healthcare', 'medical', 'medicine', 'medicines', 'pharma', 'pharmaceuticals', 'technologies', 'technology',
           'tech', 'diagnostics', 'diagnostic', 'ai', 'labs', 'lab', 'sciences', 'science', 'systems', 'uk', 'group', 'and', 'of',
           'solutions', 'innovations', 'innovation', 'company', 'co', 'research', 'oncology', 'genomics', 'bioworks', 'biologics',
           'cell', 'cells', 'gene', 'global', 'international', 'ventures', 'holdings', 'plc', 'llp', 'scientific', 'biomedical',
           'materials', 'robotics', 'analytics', 'data', 'digital', 'imaging', 'devices', 'vaccines', 'foods', 'food', 'agri', 'one'}


def norm(text):
    return re.sub(r'[^a-z0-9]+', ' ', html.unescape(text).lower()).strip()


def tokens(name):
    words = [w for w in norm(name).split() if w]
    distinct = [w for w in words if w not in GENERIC and len(w) >= 4]
    joined = ''.join(w for w in words if w not in {'ltd', 'limited', 'the'})
    out = set(distinct)
    if len(joined) >= 5:
        out.add(joined)
    if len(words) >= 2:
        out.add(words[0] + words[1])
    return out


def render(url):
    """Renders url in headless Chromium (render.mjs) and returns fetch(url)."""
    import subprocess
    subprocess.run(['node', os.path.join(HERE, 'render.mjs'), url], capture_output=True, timeout=90)
    return fetch(url)


def fetch(url, timeout=25):
    key = hashlib.sha1(url.encode()).hexdigest()[:20]
    path = os.path.join(CACHE, key + '.html')
    meta = path + '.json'
    if os.path.exists(meta) and json.load(open(meta)).get('status', 0) in (0, 403, 429):
        os.remove(meta)  # Retry earlier network failures.
    if os.path.exists(meta):
        info = json.load(open(meta))
        body = open(path, encoding='utf-8', errors='replace').read() if os.path.exists(path) else ''
        return info, body
    info = {'url': url}
    body = ''
    try:
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en-GB,en;q=0.8'})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            info['status'] = resp.status
            info['final'] = resp.geturl()
            raw = resp.read(3_000_000)
            body = raw.decode(resp.headers.get_content_charset() or 'utf-8', errors='replace')
    except urllib.error.HTTPError as err:
        info['status'] = err.code
        info['final'] = err.geturl() if hasattr(err, 'geturl') else url
    except Exception as err:  # DNS, TLS, timeout
        info['status'] = 0
        info['error'] = f'{type(err).__name__}: {err}'[:200]
    if info.get('status') in (0, 403, 429, 503) or (info.get('status') == 200 and not body):
        curl_info, curl_body = fetch_curl(url, timeout)
        if curl_info.get('status'):
            info, body = curl_info, curl_body
    info['fetched'] = time.strftime('%Y-%m-%d')
    if not info.get('status') or info['status'] >= 500:
        return info, body  # Not cached: network trouble is retried next run.
    with open(path, 'w', encoding='utf-8') as f:
        f.write(body)
    json.dump(info, open(meta, 'w'))
    return info, body


def fetch_curl(url, timeout):
    """Some servers drop Python's client but answer curl."""
    import subprocess
    result = ({'url': url, 'status': 0}, '')
    # A few hosts refuse browser-like user agents but answer curl's own.
    for agent in (['-A', UA], []):
        try:
            proc = subprocess.run(['curl', '-s', '-L', '--compressed', '-m', str(timeout), *agent, '-H', 'Accept-Language: en-GB,en;q=0.8',
                                   '-w', '\\n%{http_code} %{url_effective}', url], capture_output=True, timeout=timeout + 5)
            out = proc.stdout.decode('utf-8', errors='replace')
            body, _, tail = out.rpartition('\n')
            code, _, final = tail.partition(' ')
            result = ({'url': url, 'status': int(code or 0), 'final': final or url, 'via': 'curl'}, body)
            if result[0]['status'] and result[0]['status'] < 400:
                return result
        except Exception as err:
            result = ({'url': url, 'status': 0, 'error': str(err)[:200]}, '')
    return result


class Links(HTMLParser):
    """Collects (href, anchor text, position in the text stream)."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links, self.text, self.stack = [], [], []

    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            self.stack.append([dict(attrs).get('href') or '', [], len(''.join(self.text))])

    def handle_endtag(self, tag):
        if tag == 'a' and self.stack:
            href, parts, pos = self.stack.pop()
            self.links.append((href, ' '.join(parts), pos))

    def handle_data(self, data):
        self.text.append(data + ' ')
        for item in self.stack:
            item[1].append(data)


def parse_links(body, base):
    parser = Links()
    try:
        parser.feed(body)
    except Exception:
        pass
    text = ''.join(parser.text)
    out = []
    for href, anchor, pos in parser.links:
        url = urllib.parse.urljoin(base, href.strip())
        if not url.startswith('http'):
            continue
        shown = anchor.strip()
        # Press-release wires wrap links in click trackers; the anchor text then shows the real address.
        if re.fullmatch(r'(https?://)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(/\S*)?', shown, re.I) and host_of(shown if '://' in shown else 'https://' + shown) != host_of(url):
            url = shown if '://' in shown else 'https://' + shown
        out.append((url, shown, norm(text[max(0, pos - 400):pos + 300])))
    return out


def host_of(url):
    host = urllib.parse.urlparse(url).hostname or ''
    return host[4:] if host.startswith('www.') else host


def domain_label(host):
    parts = host.split('.')
    # example.co.uk -> example; app.example.com -> example
    if len(parts) >= 3 and parts[-2] in {'co', 'org', 'ac', 'com', 'net'} and len(parts[-1]) == 2:
        return parts[-3]
    return parts[-2] if len(parts) >= 2 else host


def main():
    companies = json.load(open(sys.argv[1] if len(sys.argv) > 1 else os.path.join(WORK, 'companies.json')))
    pages = []  # (page url, body, is_directory)
    seen = set()
    for company in companies:
        for url in [company.get('sourceUrl', '')] + list(company.get('moreSources') or []):
            if not url or url in seen or 'gtr.ukri.org' in url or 'company-information.service.gov.uk' in url:
                continue
            seen.add(url)
    # Pages found by searching for a company (add_search.py): read for that company only.
    search_path = os.path.join(WORK, 'search_pages.json')
    search_pages = json.load(open(search_path)) if os.path.exists(search_path) else {}
    # Trading names found in sources (searchlog "aliases") match links as the company name does.
    log_path = os.path.join(WORK, 'searchlog.json')
    aliases = {k: v.get('aliases', []) for k, v in (json.load(open(log_path)) if os.path.exists(log_path) else {}).items()}
    seen |= {u for urls in search_pages.values() for u in urls}
    print('fetching', len(seen), 'cited and searched pages', file=sys.stderr)
    cited = {}
    for i, url in enumerate(sorted(seen)):
        info, body = fetch(url)
        cited[url] = (info, body)
        if i % 25 == 0:
            print(' ', i, file=sys.stderr)
    raw_dir = os.path.join(ROOT, 'research', 'raw', 'pages')
    directories = []
    for name in sorted(os.listdir(raw_dir)):
        if name.endswith('.html'):
            directories.append((name, open(os.path.join(raw_dir, name), encoding='utf-8', errors='replace').read()))

    parsed_cited = {url: parse_links(body, info.get('final') or url) for url, (info, body) in cited.items()}
    # Directory base URLs are approximate (relative links are ignored anyway).
    parsed_dirs = {name: parse_links(body, 'https://example.invalid/') for name, body in directories}

    result = {}
    for company in companies:
        names = [company['name']] + aliases.get(company['slug'], [])
        toks = set().union(*(tokens(n) for n in names))
        name_n = norm(company['name'])
        found = {}  # root url -> {pages, linkedin}

        def consider(url, anchor, context, page, directory):
            host = host_of(url)
            page_host = '' if directory else host_of(page)
            if not host:
                return
            if 'linkedin.com' in host and '/company/' in url:
                slug = url.split('/company/')[1].split('/')[0].split('?')[0]
                if any(t in norm(slug).replace(' ', '') for t in toks) and (not directory or name_n in context):
                    found.setdefault('linkedin', {}).setdefault(f'https://www.linkedin.com/company/{slug}/', set()).add(page)
                return
            if NOT_COMPANY.search(host + '.'):
                return
            label = domain_label(host).replace('-', '')
            anchor_n = norm(anchor)
            by_domain = any(t in label for t in toks)
            by_anchor = any(anchor_n == norm(n) or anchor_n.startswith(norm(n)) for n in names)
            # The page's own internal links (a profile page on the directory)
            # never count: the domain must carry a distinctive word of the name.
            if host == page_host:
                return
            ok = by_domain and (any(norm(n) in context for n in names) or by_anchor or not directory)
            if ok:
                found.setdefault('sites', {}).setdefault(f'https://{host}/', set()).add(page)

        for url in [company.get('sourceUrl', '')] + list(company.get('moreSources') or []) + search_pages.get(company['slug'], []):
            for link in parsed_cited.get(url, []):
                consider(*link, url, False)
        for name, links in parsed_dirs.items():
            for link in links:
                consider(*link, 'research/raw/pages/' + name, True)
        result[company['slug']] = {k: {u: sorted(p) for u, p in v.items()} for k, v in found.items()}
    json.dump(result, open(os.path.join(WORK, 'candidates.json'), 'w'), indent=1)
    have = sum(1 for v in result.values() if v.get('sites'))
    print('companies with a site candidate:', have, 'with linkedin candidate:', sum(1 for v in result.values() if v.get('linkedin')))
    fails = {u: i for u, (i, _) in cited.items() if i.get('status') != 200}
    json.dump(fails, open(os.path.join(WORK, 'cited_fetch_failures.json'), 'w'), indent=1)
    print('cited pages that did not load:', len(fails))


if __name__ == '__main__':
    main()
