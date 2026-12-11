"""Step 3: decide each company's website from the evidence, and write the outputs.

Inputs (research/websites/work/):
  companies.json  the companies, in data.js order (exported by export-companies.mjs)
  verified.json   per candidate site: signals found automatically (verify.py)
  manual.json     checks made by hand: extra signals read off a site or a
                  search result, rejections, confirming pages that have moved,
                  and notes (see README)
  searchlog.json  per company: the searches tried and what they turned up
Outputs (research/websites/):
  progress.jsonl  one line per company checked so far, in data order
  websites.csv    every company checked, with its website (or none) and evidence
  review.csv      low-confidence, clashing or unconfirmable matches to check by hand
  work/websites.json  confirmed links only, read by scripts/add-company-links.mjs

Confidence: high = the site shows the Companies House number, or three
signals; medium = two signals. Only high and medium reach the site.

Usage: python3 research/websites/scripts/decide.py [--upto N]
"""
import csv, json, os, sys, urllib.parse
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.abspath(os.path.join(HERE, '..'))
WORK = os.path.join(BASE, 'work')
RANK = ['none', 'low', 'medium', 'high']
SIGNAL_NAMES = {'S1': 'Companies House number or registered office on the site', 'S2': 'independent page links to it',
                'S3': 'content matches the record', 'S4': 'LinkedIn page links to it'}


def load(name, default):
    path = os.path.join(WORK, name)
    return json.load(open(path)) if os.path.exists(path) else default


def host(url):
    h = urllib.parse.urlparse(url).hostname or ''
    return h[4:] if h.startswith('www.') else h


def root_of(url):
    p = urllib.parse.urlparse(url)
    return f'https://{p.hostname}/'


def host_of(url):
    host = urllib.parse.urlparse(url).hostname or ''
    return host[4:] if host.startswith('www.') else host


def confidence(signals, name_on_site=True, blocked=False):
    if blocked or not name_on_site:
        return 'low'
    if signals.get('S1', '').startswith('Companies House number'):
        return 'high'
    count = len([k for k in signals if k in ('S1', 'S2', 'S3', 'S4')])  # Notes such as redirect_ok are not signals.
    return 'high' if count >= 3 else 'medium' if count == 2 else 'low'


def main():
    upto = int(sys.argv[sys.argv.index('--upto') + 1]) if '--upto' in sys.argv else None
    companies = load('companies.json', [])
    verified = load('verified.json', {})
    manual = load('manual.json', {})
    searchlog = load('searchlog.json', {})
    today = date.today().isoformat()
    rows, review, confirmed = [], [], {}
    for index, company in enumerate(companies[:upto]):
        slug = company['slug']
        fix = manual.get(slug, {})
        options = []
        for result in verified.get(slug, []):
            if result.get('status') != 200:
                continue
            signals = dict(result.get('signals', {}))
            # Hand checks are keyed by site root; match with or without www.
            same = lambda key: host_of(key) in (host_of(result['url']), host_of(result.get('final') or result['url']))
            extra = next((v for k, v in fix.get('signals', {}).items() if same(k)), {})
            signals.update(extra)
            rejected = next((v for k, v in fix.get('reject', {}).items() if same(k)), None)
            final = root_of(result.get('final') or result['url'])
            conf = 'none' if rejected else confidence(signals, result.get('name_on_site') or bool(extra), result.get('parked'))
            redirect_note = [n for n in result.get('notes', []) if n.startswith('redirect target')]
            if redirect_note and not extra.get('redirect_ok'):
                conf = 'low'
            options.append({'result': result, 'signals': signals, 'conf': conf, 'final': final, 'rejected': rejected})
        options.sort(key=lambda o: RANK.index(o['conf']), reverse=True)
        good = [o for o in options if o['conf'] in ('high', 'medium')]
        distinct = {host(o['final']) for o in good}
        row = {'name': company['name'], 'slug': slug, 'website': '', 'confidence': '', 'signals': '', 'websiteSource': '',
               'careersUrl': '', 'careersSource': '', 'linkedin': '', 'linkedinSource': '', 'interns': '', 'notes': ''}
        notes = list(fix.get('notes', []))
        if len(distinct) > 1:
            review.append({'name': company['name'], 'slug': slug, 'candidate': ' | '.join(o['final'] for o in good), 'confidence': 'clash',
                           'signals': ' | '.join(','.join(sorted(o['signals'])) for o in good),
                           'why': 'two or more different sites each have two signals'})
            notes.append('clash between candidate sites: see review.csv')
        elif good:
            best = good[0]
            result, signals = best['result'], best['signals']
            s1 = signals.get('S1', '')
            if s1.startswith('Companies House number'):
                source = s1.rsplit(' on ', 1)[1]
            elif result.get('independent'):
                source = result['independent'][0]
                if source.startswith('research/raw/'):
                    source = fix.get('directory_url', {}).get(source, source)
            else:
                source = s1.rsplit(' on ', 1)[1] if ' on ' in s1 else next(iter(fix.get('sources', [])), best['final'])
            if source.startswith('research/raw/'):
                source = DIRECTORY_URLS.get(os.path.basename(source), source)
            # A confirming page that has since moved to a new address (checked by hand to
            # still link to the site): manual.json "moved": {old: new}.
            source = fix.get('moved', {}).get(source, source)
            row.update(website=best['final'], confidence=best['conf'], websiteSource=source,
                       signals='; '.join(f'{k}: {v}' for k, v in sorted(signals.items())))
            for n in result.get('notes', []):
                if n.startswith('redirects to') or n.startswith('placeholder'):
                    notes.append(n)
            careers = fix.get('careers', result.get('careers'))
            if careers and careers.get('url'):
                row.update(careersUrl=careers['url'], careersSource=careers['source'])
                if careers.get('interns'):
                    row['interns'] = f"careers page mentions internships or placements (\"{careers['interns']}\", seen {result.get('seen', today)})"
            linkedin = fix.get('linkedin', result.get('linkedin'))
            if linkedin and linkedin.get('url'):
                row.update(linkedin=linkedin['url'], linkedinSource=linkedin['source'])
            confirmed[slug] = {k: row[k] for k in ('website', 'websiteSource', 'careersUrl', 'careersSource', 'linkedin', 'linkedinSource', 'interns', 'confidence')}
            if fix.get('statusNote'):
                confirmed[slug]['statusNote'] = fix['statusNote']
        else:
            for o in options:
                why = o['rejected'] or ', '.join(o['result'].get('notes', [])) or 'only ' + (', '.join(sorted(o['signals'])) or 'no signals')
                review.append({'name': company['name'], 'slug': slug, 'candidate': o['final'], 'confidence': o['conf'],
                               'signals': '; '.join(f'{k}: {v}' for k, v in sorted(o['signals'].items())), 'why': why})
            log = searchlog.get(slug)
            if fix.get('linkedin_only'):
                row.update(linkedin=fix['linkedin_only']['url'], linkedinSource=fix['linkedin_only']['source'])
                confirmed[slug] = {'linkedin': row['linkedin'], 'linkedinSource': row['linkedinSource']}
            if log:
                notes.append('searched, none confirmed: ' + '; '.join(log.get('queries', []))[:400] + (f" ({log['note']})" if log.get('note') else ''))
            elif not options:
                notes.append('no candidate yet')
        row['notes'] = ' / '.join(notes)
        rows.append(row)
        if fix.get('statusNote'):
            confirmed.setdefault(slug, {})['statusNote'] = fix['statusNote']

    # The same domain for two companies is a sign of a wrong match.
    by_domain = {}
    for row in rows:
        if row['website']:
            by_domain.setdefault(host(row['website']), []).append(row['slug'])
    for domain, slugs in by_domain.items():
        if len(slugs) > 1:
            for slug in slugs:
                confirmed.pop(slug, None)
                review.append({'name': slug, 'slug': slug, 'candidate': domain, 'confidence': 'clash', 'signals': '',
                               'why': f'same domain as {", ".join(s for s in slugs if s != slug)}'})

    with open(os.path.join(BASE, 'progress.jsonl'), 'w') as f:
        for row in rows:
            f.write(json.dumps({**row, 'checked': today}) + '\n')
    fields = ['name', 'slug', 'website', 'confidence', 'signals', 'websiteSource', 'careersUrl', 'linkedin', 'notes']
    with open(os.path.join(BASE, 'websites.csv'), 'w', newline='') as f:
        w = csv.DictWriter(f, fields, extrasaction='ignore')
        w.writeheader()
        w.writerows(rows)
    with open(os.path.join(BASE, 'review.csv'), 'w', newline='') as f:
        w = csv.DictWriter(f, ['name', 'slug', 'candidate', 'confidence', 'signals', 'why'])
        w.writeheader()
        w.writerows(review)
    json.dump(confirmed, open(os.path.join(WORK, 'websites.json'), 'w'), indent=1)
    found = [r for r in rows if r['website'] and r['slug'] in confirmed]
    print(f"{len(rows)} checked: {sum(r['confidence'] == 'high' for r in found)} high, {sum(r['confidence'] == 'medium' for r in found)} medium, "
          f"{len(rows) - len(found)} without a confirmed site; {sum(bool(r['careersUrl']) for r in found)} careers pages, "
          f"{sum(bool(r['linkedin']) for r in rows)} LinkedIn; {len(review)} rows to review")


# Saved directory pages and the public pages they were saved from.
DIRECTORY_URLS = {
    'bia_all.html': 'https://www.bioindustry.org/member-directory.html',
    'bia_f.html': 'https://www.bioindustry.org/member-directory.html',
    'bia_lm.html': 'https://www.bioindustry.org/member-directory.html',
    'www_bioindustry_org_member-directory_html.html': 'https://www.bioindustry.org/member-directory.html',
    'p_www_bioindustry_org_membership_directory_html.html': 'https://www.bioindustry.org/membership/directory.html',
    'edinburgh-innovations_ed_ac_uk_our-companies.html': 'https://edinburgh-innovations.ed.ac.uk/our-companies',
    'p_edinburgh-innovations_ed_ac_uk_occ-portfolio.html': 'https://edinburgh-innovations.ed.ac.uk/occ-portfolio',
    'innovation_ox_ac_uk_spinouts_.html': 'https://innovation.ox.ac.uk/spinouts/',
    'www_babraham_com_campus-companies.html': 'https://www.babraham.com/campus-companies',
    'www_babraham_com_start-ups.html': 'https://www.babraham.com/start-ups',
    'www_cancerresearchhorizons_com_our-portfolio.html': 'https://www.cancerresearchhorizons.com/our-portfolio',
    'p_www_cancerresearchhorizons_com_our-portfolio_our-start-up-portfolio.html': 'https://www.cancerresearchhorizons.com/our-portfolio/our-start-up-portfolio',
    'www_cic_vc_portfolio_.html': 'https://www.cic.vc/portfolio/',
    'p_www_cic_vc_companies_.html': 'https://www.cic.vc/companies/',
    'www_enterprise_cam_ac_uk_our-portfolio_.html': 'https://www.enterprise.cam.ac.uk/our-portfolio/',
    'www_iqcapital_vc_portfolio.html': 'https://www.iqcapital.vc/portfolio',
    'p_www_iqcapital_vc_companies.html': 'https://www.iqcapital.vc/companies',
    'sbc_whos.html': 'https://www.stevenagecatalyst.com/whos-here',
}

if __name__ == '__main__':
    main()
