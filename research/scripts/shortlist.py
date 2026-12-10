"""Score Companies House companies for biotech likelihood. Output: work/ch_all.csv, work/shortlist.csv"""
import csv, glob, re, os
os.makedirs('work', exist_ok=True)
rows = {}
for f in sorted(glob.glob('raw/ch/*.csv')):
    for r in csv.DictReader(open(f, encoding='utf-8')):
        rows.setdefault(r['company_number'], r)

NAME_STRONG = r'(bio|thera|pharm|gene|genom|omics|cell|cyte|immun|onco|antibod|protein|peptid|rna\b|dna\b|crispr|vaccin|vax|molecul|enzym|ferment|microb|bacteri|phage|viral|virus|diagnos|assay|synth|cure|medicin|drug|lipid|glyco|neuro|cardio|derm|regen|tissue|organoid|stem|vector|capsid|nucle|chem|metabol|lab(s)?\b|life ?scien|precision|discover|translat|tx\b|rx\b|dx\b|ome\b|algae|yeast|mycel|fung|plant|crop|seed|agri|biom)'
NAME_NEG = r'(cbd|cannabi|hemp|consult|recruit|property|propert|estate|trading|holdings? ltd$|beauty|cosmetic|skin ?care|supplement|nutrition|wellness|vape|hair|clinic\b|dental|aesthetic|training|academy|education|software|digital|marketing|media|security|energy|solar|engineering|construction|environmental consult|geolog|archaeo|ecolog|survey|water|food services)'
CAMPUS = r'(babraham|bioscience catalyst|gunnels wood|harwell|biocity|biohub|bioincubator|scale space|white city|translation(al)? (&|and )?innovation hub|i-hub|milner|granta park|wellcome genome|genome campus|hinxton|alderley|roslin|begbroke|wood centre|bioinnovation|biopark|bio ?park|science park|innovation centre|enterprise centre|nucleus|london bioscience|lbic|francis crick|kings cross|stevenage|chesterford|moneta|unity campus|cambridge biomedical|biomedical campus|bio ?hub|medicity|biospace|imperial|university|college|bioquarter|bio ?quarter|discovery park|colworth|norwich research park|edinburgh technopole|rosalind franklin|bristol|exeter science|sci-tech daresbury|daresbury|mereside|inovo|bioscience|dewpoint|accelerat|start codon|petri|carbon|cpc|catapult)'
SIC_W = {'72110': 3, '21100': 2, '21200': 1, '72190': 0}
out = []
for r in rows.values():
    n = r['company_name'].lower(); a = r['registered_office_address'].lower()
    sics = re.findall(r'\d{5}', r['nature_of_business'])
    s = max([SIC_W.get(x, 0) for x in sics] + [0])
    if re.search(NAME_STRONG, n): s += 3
    if re.search(CAMPUS, a): s += 3
    if re.search(NAME_NEG, n): s -= 4
    if any(x.startswith(('62', '70', '74', '85', '86', '47', '46')) for x in sics): s -= 1
    r['score'] = s; r['sics'] = ' '.join(sics)
    out.append(r)
out.sort(key=lambda r: -r['score'])
f = ['company_number','company_name','incorporation_date','sics','registered_office_address','score']
for name, rs in [('ch_all.csv', out), ('shortlist.csv', [r for r in out if r['score'] >= 6])]:
    with open('work/' + name, 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=f, extrasaction='ignore'); w.writeheader(); w.writerows(rs)
import collections
print(len(out), collections.Counter(r['score'] for r in out).most_common())
