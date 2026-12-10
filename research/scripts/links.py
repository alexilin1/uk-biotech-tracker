import sys,re,html
s=open(sys.argv[1],encoding='utf-8',errors='ignore').read()
own=sys.argv[2]
seen=set()
for m in re.finditer(r'(?is)<a[^>]+href="(https?://[^"]+)"[^>]*>(.*?)</a>',s):
    u=m.group(1); 
    if own in u or any(x in u for x in ['linkedin','twitter','facebook','instagram','youtube','google','x.com','vimeo']): continue
    alt=re.findall(r'alt="([^"]*)"',m.group(2)); t=re.sub(r'<[^>]+>',' ',m.group(2))
    t=html.unescape(re.sub(r'\s+',' ',t).strip() or ' '.join(alt))
    d=re.sub(r'https?://(www\.)?','',u).split('/')[0]
    if d in seen: continue
    seen.add(d); print(d,'|',t[:80])
