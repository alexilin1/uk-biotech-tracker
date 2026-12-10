"""Match web-found names to Companies House via public search. Output work/ch_match.json"""
import json, re, os, time, html, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
OUT = 'work/ch_match.json'
cache = json.load(open(OUT)) if os.path.exists(OUT) else {}
def norm(s):
    s = s.lower().replace('&', 'and')
    s = re.sub(r'\((.*?)\)', ' ', s)
    s = re.sub(r'\b(limited|ltd|plc|llp|the|uk)\b\.?', ' ', s)
    return re.sub(r'[^a-z0-9]', '', s)
def get(u):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40) as r:
                return r.read().decode('utf-8', 'ignore')
        except Exception as e:
            err = e; time.sleep(2 + 3 * i)
    raise err
def search(name):
    s = get('https://find-and-update.company-information.service.gov.uk/search/companies?' + urllib.parse.urlencode({'q': name}))
    res = []
    for m in re.finditer(r'<li class="type-company">(.*?)</li>', s, re.S):
        b = m.group(1)
        num = re.search(r'href="/company/([A-Z0-9]+)"', b)
        nm = re.search(r'<a [^>]*href="/company/[A-Z0-9]+"[^>]*>(.*?)</a>', b, re.S)
        meta = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', b))
        if num and nm:
            res.append({'number': num.group(1), 'name': html.unescape(re.sub(r'<[^>]+>|\s+', ' ', nm.group(1))).strip(), 'meta': html.unescape(meta)[:300]})
    return res
def look(name):
    if name in cache: return
    try:
        res = search(name)
    except Exception as e:
        print('ERR', name, e); return
    n = norm(name)
    exact = [r for r in res if norm(r['name']) == n]
    loose = [r for r in res if norm(r['name']).startswith(n) or n.startswith(norm(r['name'])) and len(norm(r['name'])) > 4]
    cache[name] = {'exact': exact, 'loose': loose[:3], 'top': res[:3]}
names = list(dict.fromkeys(json.loads(l)['name'] for l in open('work/web_found.jsonl')))
with ThreadPoolExecutor(3) as ex: list(ex.map(look, names))
json.dump(cache, open(OUT, 'w'), indent=0)
print(len(cache), sum(1 for v in cache.values() if v['exact']), 'exact')
