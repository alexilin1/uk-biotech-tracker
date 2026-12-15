// The site's own data, as the agents see it: every employer we already list
// (data.js startups and programmes.js employers), with the pages to look for
// job boards on. Never reads or returns anyone's LinkedIn link.

import { COMPANIES } from '../../data.js';
import { PROGRAMMES } from '../../programmes.js';
import { normaliseEmployer } from './text.mjs';
import { isBlockedUrl } from './http.mjs';

const usable = url => typeof url === 'string' && /^https?:\/\//.test(url) && !isBlockedUrl(url);

// [{ slug, name, kind: 'startup'|'programme', pages: [url, ...], careersHub }]
export function employers() {
  const bySlug = new Map();
  for (const company of COMPANIES) {
    bySlug.set(company.slug, {
      slug: company.slug, name: company.name, kind: 'startup',
      pages: [company.careersUrl, company.website].filter(usable),
      careersHub: '',
    });
  }
  for (const programme of PROGRAMMES) {
    const slug = programme.companySlug;
    const entry = bySlug.get(slug) || { slug, name: programme.company, kind: 'programme', pages: [], careersHub: '' };
    if (entry.kind !== 'startup') entry.kind = 'programme';
    if (usable(programme.careersHubUrl) && !entry.careersHub) entry.careersHub = programme.careersHubUrl;
    for (const url of [programme.careersHubUrl, programme.applyUrl]) if (usable(url) && !entry.pages.includes(url)) entry.pages.push(url);
    bySlug.set(slug, entry);
  }
  return [...bySlug.values()];
}

export function employerIndex(list = employers()) {
  const byName = new Map();
  for (const employer of list) {
    byName.set(normaliseEmployer(employer.name), employer);
  }
  const bySlug = new Map(list.map(employer => [employer.slug, employer]));
  return {
    bySlug,
    // Matches "GSK plc" or "GlaxoSmithKline UK Ltd" style names to our slugs.
    find(name) {
      const key = normaliseEmployer(name);
      if (!key) return null;
      if (byName.has(key)) return byName.get(key);
      for (const [known, employer] of byName) {
        if (known.length >= 4 && (key === known || key.startsWith(`${known} `) || known.startsWith(`${key} `))) return employer;
      }
      return null;
    },
  };
}

export { PROGRAMMES, COMPANIES };
