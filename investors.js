// Investors, read from each company's investors text
// ("Octopus Ventures (lead), Horizons Ventures, Air Street Capital").

// Notes after a name that aren't part of it.
const ANNOTATION = /\s*\((lead|co-lead|co-leads|[SW]\d{4})\)\s*$/i;
const LEAD = /\((lead|co-lead|co-leads)\)/i;
const AMONG = /\s+among investors$/i;

// The same investor written two ways in the sources.
const ALIASES = {
  'Twin Path Ventures': 'TwinPath Ventures',
  Parkwalk: 'Parkwalk Advisors',
};

export const investorKey = name => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// [{ name, key, lead }] for one company, each investor once.
export function parseInvestors(company) {
  const found = new Map();
  for (const part of (company.investors || '').split(/,\s*/)) {
    const isLead = LEAD.test(part);
    // "Macmillan Ventures and Hargreave Hale AIM VCT (co-leads)" names two investors.
    const names = /\(co-leads\)/i.test(part) ? part.replace(ANNOTATION, '').split(/\s+and\s+/) : [part];
    for (const raw of names) {
      let name = raw.replace(ANNOTATION, '').replace(AMONG, '').trim();
      name = ALIASES[name] || name;
      if (!name) continue;
      const key = investorKey(name);
      const existing = found.get(key);
      if (existing) existing.lead ||= isLead;
      else found.set(key, { name, key, lead: isLead });
    }
  }
  return [...found.values()];
}

const cache = new WeakMap();
export function investorKeys(company) {
  if (!cache.has(company)) cache.set(company, new Set(parseInvestors(company).map(investor => investor.key)));
  return cache.get(company);
}

// Every investor with the companies it backed, most companies first.
export function investorIndex(companies) {
  const index = new Map();
  for (const company of companies) {
    for (const { name, key, lead } of parseInvestors(company)) {
      if (!index.has(key)) index.set(key, { name, key, companies: [], leads: 0 });
      const investor = index.get(key);
      investor.companies.push(company);
      if (lead) investor.leads += 1;
    }
  }
  return [...index.values()].sort((a, b) => b.companies.length - a.companies.length || a.name.localeCompare(b.name));
}
