"""Shows what a candidate site says, for checking by hand.
Usage: python3 peek.py <url> [word ...]   (prints the start of the text and lines around each word)
"""
import re, sys
from harvest import fetch, render
from verify import text_of
url, words = sys.argv[1], sys.argv[2:]
info, body = fetch(url)
text = text_of(body)
if len(text) < 1500:
    info, body = render(url)
    text = text_of(body)
print(info.get('status'), info.get('final'), len(text), 'chars')
print(text[:700])
for w in words:
    for m in list(re.finditer(re.escape(w), text, re.I))[:2]:
        print(f'  [{w}] …{text[max(0, m.start() - 120):m.end() + 120]}…')
