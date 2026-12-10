import sys,re,html
s=open(sys.argv[1],encoding='utf-8',errors='ignore').read()
s=re.sub(r'(?is)<(script|style|noscript|svg)[^>]*>.*?</\1>',' ',s)
s=re.sub(r'(?i)<(br|/p|/div|/li|/h\d|/a|/span|/article)[^>]*>','\n',s)
s=re.sub(r'<[^>]+>',' ',s); s=html.unescape(s)
lines=[re.sub(r'\s+',' ',l).strip() for l in s.split('\n')]
out=[];[out.append(l) for l in lines if l and (not out or out[-1]!=l)]
print('\n'.join(out))
