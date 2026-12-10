"""Look up shortlisted companies in UKRI Gateway to Research. Output: work/gtr.json (cached, resumable)."""
import csv, json, re, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
H = {'Accept': 'application/vnd.rcuk.gtr.json-v7'}
CACHE = 'work/gtr.json'
cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
def norm(s):
    s = s.lower().replace('&', 'and')
    s = re.sub(r'\b(limited|ltd|plc|llp|uk|the)\b\.?', ' ', s)
    return re.sub(r'[^a-z0-9]', '', s)
def get(url):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=40) as r:
                return json.load(r)
        except Exception as e:
            err = e; time.sleep(2 * (i + 1))
    raise err
def look(row):
    num, name = row['company_number'], row['company_name']
    if num in cache: return
    q = re.sub(r'\b(limited|ltd)\b\.?', '', name, flags=re.I).strip()
    try:
        d = get('https://gtr.ukri.org/gtr/api/organisations?' + urllib.parse.urlencode({'q': q, 'f': 'org.n', 's': 10}))
    except Exception as e:
        cache[num] = {'orgs': [], 'projects': []} if '404' in str(e) else {'error': str(e)}; return
    hits = [o for o in d.get('organisation', []) if norm(o['name']) == norm(name)]
    projects = []
    for o in hits:
        try:
            p = get(f"https://gtr.ukri.org/gtr/api/organisations/{o['id']}/projects?s=50")
        except Exception:
            continue
        for pr in p.get('project', []):
            fund = None
            projects.append({'id': pr['id'], 'title': pr.get('title'), 'grantCategory': pr.get('grantCategory'),
                             'leadFunder': pr.get('leadFunder'), 'start': pr.get('start'), 'abstract': (pr.get('abstractText') or '')[:400]})
    cache[num] = {'orgs': [{'id': o['id'], 'name': o['name']} for o in hits], 'projects': projects}
rows = list(csv.DictReader(open(sys.argv[1] if len(sys.argv) > 1 else 'work/shortlist.csv')))
with ThreadPoolExecutor(4) as ex:
    for i, _ in enumerate(ex.map(look, rows)):
        if i % 100 == 0:
            json.dump(cache, open(CACHE, 'w')); print(i, flush=True)
json.dump(cache, open(CACHE, 'w'))
print('done', sum(1 for v in cache.values() if v.get('projects')), 'with projects')
