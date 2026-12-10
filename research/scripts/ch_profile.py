"""Fetch CH profile + officers + filing history for company numbers. Output work/ch_profile.json"""
import json, re, os, sys, time, html, urllib.request
from concurrent.futures import ThreadPoolExecutor
OUT = 'work/ch_profile.json'
cache = json.load(open(OUT)) if os.path.exists(OUT) else {}
B = 'https://find-and-update.company-information.service.gov.uk/company/'
def get(u):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40) as r:
                return r.read().decode('utf-8', 'ignore')
        except Exception as e:
            err = e; time.sleep(2 + 3 * i)
    raise err
txt = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()
def dd(s, id_):
    m = re.search(r'id="%s"[^>]*>(.*?)</(dd|p|div)>' % id_, s, re.S)
    return txt(m.group(1)) if m else ''
def prof(num):
    if num in cache: return
    try:
        p = get(B + num)
        o = get(B + num + '/officers')
        f = get(B + num + '/filing-history')
    except Exception as e:
        print('ERR', num, e); return
    name = txt(re.search(r'<h1[^>]*>(.*?)</h1>', p, re.S).group(1)) if '<h1' in p else ''
    sics = re.findall(r'id="sic\d+"[^>]*>\s*(.*?)\s*</span>', p, re.S)
    officers = []
    for b in re.split(r'class="appointment-\d+"', o)[1:]:
        nm = re.search(r'id="officer-name-\d+"[^>]*>(.*?)</span>', b, re.S)
        role = re.search(r'id="officer-role-\d+"[^>]*>(.*?)</dd>', b, re.S)
        res = re.search(r'id="officer-resigned-on-\d+"', b)
        app = re.search(r'id="officer-appointed-on-\d+"[^>]*>(.*?)</dd>', b, re.S)
        if nm: officers.append({'name': txt(nm.group(1)), 'role': txt(role.group(1)) if role else '', 'resigned': bool(res), 'appointed': txt(app.group(1)) if app else ''})
    filings = []
    for row in re.findall(r'<tr>(.*?)</tr>', f, re.S)[1:30]:
        cells = [txt(c) for c in re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)]
        if cells: filings.append(cells[:3])
    cache[num] = {'name': name, 'status': dd(p, 'company-status'), 'incorporated': dd(p, 'company-creation-date'),
                  'address': dd(p, 'reg-address') or txt((re.search(r'Registered office address</dt>\s*<dd[^>]*>(.*?)</dd>', p, re.S) or re.search('()', '')).group(1)),
                  'type': dd(p, 'company-type'), 'sic': [txt(x) for x in sics], 'officers': officers, 'filings': filings,
                  'accounts_next': dd(p, 'accounts-next-due') if 'accounts-next-due' in p else ''}
nums = [l.strip() for l in open(sys.argv[1]) if l.strip()]
with ThreadPoolExecutor(3) as ex:
    for i, _ in enumerate(ex.map(prof, nums)):
        if i % 50 == 0: json.dump(cache, open(OUT, 'w')); print(i, flush=True)
json.dump(cache, open(OUT, 'w'))
print('profiles', len(cache))
