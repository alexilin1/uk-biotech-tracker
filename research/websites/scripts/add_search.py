"""Records searches: the query tried and the result pages worth reading.

Usage: python3 add_search.py < batch.json
batch.json: {"<slug>": {"q": "<query>", "pages": ["<url>", ...], "sites": ["https://<domain>/"], "note": "..."}, ...}
Appends to work/searchlog.json (queries) and work/search_pages.json (pages
that harvest.py reads for that company only).
"""
import json, os, sys
WORK = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'work')
def load(name):
    path = os.path.join(WORK, name)
    return json.load(open(path)) if os.path.exists(path) else {}
log, pages, searched = load('searchlog.json'), load('search_pages.json'), load('searched.json')
for slug, item in json.load(sys.stdin).items():
    entry = log.setdefault(slug, {'queries': []})
    for q in ([item['q']] if isinstance(item.get('q'), str) else item.get('q', [])):
        if q not in entry['queries']:
            entry['queries'].append(q)
    for alias in item.get('aliases', []):  # Trading names shown in sources.
        entry.setdefault('aliases', [])
        if alias not in entry['aliases']:
            entry['aliases'].append(alias)
    if item.get('note'):
        entry['note'] = item['note']
    pages[slug] = sorted(set(pages.get(slug, [])) | set(item.get('pages', [])))
    # "sites": domains shown in the search results themselves. They become
    # candidates, but a search hit never counts as an independent link (S2).
    for url in item.get('sites', []):
        q = item['q'] if isinstance(item.get('q'), str) else item['q'][0]
        site = {'url': url, 'sources': [f'search: "{q}"']}
        have = searched.setdefault(slug, {}).setdefault('sites', [])
        if not any(x['url'] == url for x in have):
            have.append(site)
json.dump(log, open(os.path.join(WORK, 'searchlog.json'), 'w'), indent=1)
json.dump(pages, open(os.path.join(WORK, 'search_pages.json'), 'w'), indent=1)
json.dump(searched, open(os.path.join(WORK, 'searched.json'), 'w'), indent=1)
print(len(log), 'companies searched so far')
