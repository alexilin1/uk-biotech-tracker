"""Append web-discovered companies. Usage: python3 scripts/add.py <<< 'name|origin|round|amount|date|investors|url1 url2|note' (one per line). Source-tag via env SRC."""
import sys, json, os
src = os.environ.get('SRC', '')
with open('work/web_found.jsonl', 'a') as f:
    for line in sys.stdin:
        line = line.strip()
        if not line or line.startswith('#'): continue
        p = (line.split('|') + [''] * 8)[:8]
        f.write(json.dumps(dict(zip(['name','origin','round','amount','date','investors','urls','note'], [x.strip() for x in p])) | {'found_via': src}) + '\n')
