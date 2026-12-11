"""Merges checks made by hand into work/manual.json.
Usage: python3 add_manual.py < checks.json
checks.json: {"<slug>": {"signals": {"<site root>": {"S3": "what the site shows"}},
                         "reject": {"<site root>": "why"}, "notes": ["..."],
                         "statusNote": "...", "careers": {...}, "linkedin": {...}}}
"""
import json, os, sys
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'work', 'manual.json')
manual = json.load(open(path)) if os.path.exists(path) else {}
for slug, item in json.load(sys.stdin).items():
    entry = manual.setdefault(slug, {})
    for key, value in item.items():
        if isinstance(value, dict) and isinstance(entry.get(key), dict):
            for k, v in value.items():
                if isinstance(v, dict) and isinstance(entry[key].get(k), dict):
                    entry[key][k].update(v)
                else:
                    entry[key][k] = v
        elif isinstance(value, list):
            entry[key] = list(dict.fromkeys(entry.get(key, []) + value))
        else:
            entry[key] = value
json.dump(manual, open(path, 'w'), indent=1)
print(len(manual), 'companies with manual checks')
