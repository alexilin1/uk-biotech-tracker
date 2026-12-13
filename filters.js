// Filtering, sorting and grouping the company list. Pure functions: no DOM.

import { cityKey } from './format.js';
import { isUniversitySpinout } from './model.js';
import { investorKeys } from './investors.js';
import { fieldLabel, REGION_ORDER } from './ui.js';
import { foldCache, matchesQuery } from './forgiving.js';

// Whole calendar months from a "YYYY-MM" round date to now; null for a year-only or missing date.
export function monthsSince(roundDate, now = new Date()) {
  const match = /^(\d{4})-(\d{2})/.exec(roundDate || '');
  if (!match) return null;
  return (now.getFullYear() - Number(match[1])) * 12 + (now.getMonth() + 1 - Number(match[2]));
}

// One-click filters above the list. Each is on or off, and kept in the URL as key=1.
export const QUICK_FILTERS = {
  recent: {
    label: 'Funded in last 6 months',
    test: (company, now) => {
      const months = monthsSince(company.roundDate, now);
      return months != null && months >= 0 && months <= 6;
    },
  },
  hiring: { label: 'Hiring signal', test: company => Boolean(company.hiringSignal) },
  spinout: { label: 'University spinout', test: isUniversitySpinout },
  intern30: { label: 'Internship chance ≥ 30%', test: company => company.estimate.internChance >= 30 },
  website: { label: 'Has website', test: company => Boolean(company.website) },
  careers: { label: 'Has careers page', test: company => Boolean(company.careersUrl) },
  // Live answers from verified founders (see app-founder.js); hidden while none are live.
  open: { label: 'Open to interns (confirmed)', test: company => Boolean(company.estimate.confirmedOpen), live: true },
};

// Universities and institutes companies came out of, matched in the origin
// field ("Cambridge (Sanger Institute)", "UCL and King's College London").
// A company can match more than one.
export const ORIGINS = {
  cambridge: { label: 'Cambridge', pattern: /Cambridge/ },
  oxford: { label: 'Oxford', pattern: /Oxford(?!-trained)/ },
  imperial: { label: 'Imperial', pattern: /Imperial/ },
  ucl: { label: 'UCL', pattern: /UCL/ },
  kings: { label: "King's College London", pattern: /King's/ },
  edinburgh: { label: 'Edinburgh', pattern: /Edinburgh/ },
  glasgow: { label: 'Glasgow', pattern: /Glasgow/ },
  dundee: { label: 'Dundee', pattern: /Dundee/ },
  bristol: { label: 'Bristol', pattern: /Bristol/ },
  bath: { label: 'Bath', pattern: /Bath/ },
  sheffield: { label: 'Sheffield', pattern: /Sheffield/ },
  newcastle: { label: 'Newcastle', pattern: /Newcastle/ },
  manchester: { label: 'Manchester', pattern: /Manchester/ },
  liverpool: { label: 'Liverpool', pattern: /Liverpool/ },
  birmingham: { label: 'Birmingham', pattern: /Birmingham/ },
  nottingham: { label: 'Nottingham', pattern: /Nottingham/ },
  southampton: { label: 'Southampton', pattern: /Southampton/ },
  uea: { label: 'East Anglia (UEA)', pattern: /East Anglia/ },
  cardiff: { label: 'Cardiff', pattern: /Cardiff/ },
  bangor: { label: 'Bangor', pattern: /Bangor/ },
  belfast: { label: "Queen's University Belfast", pattern: /Queen's University Belfast/ },
  icr: { label: 'Institute of Cancer Research', pattern: /Institute of Cancer Research/ },
  crick: { label: 'Francis Crick Institute', pattern: /Crick/ },
  lmb: { label: 'MRC Laboratory of Molecular Biology', pattern: /MRC Laboratory of Molecular Biology/ },
};

export const matchesOrigin = (company, origin) => Boolean(ORIGINS[origin]?.pattern.test(company.origin || ''));

// Location values: a city ("Oxford"), a whole region ("region:Scotland") or "none".
export function matchesLocation(company, location) {
  if (location.startsWith('region:')) return company.region === location.slice('region:'.length);
  if (location === 'none') return !company.region;
  return cityKey(company.city) === location;
}

export function searchText(company) {
  return [
    company.name, company.description, company.city, company.origin,
    company.investors, company.leaders, fieldLabel(company),
    // So "ucl spinout" or "spin-out" finds university spinouts.
    isUniversitySpinout(company) ? 'university spinout' : '',
  ].join(' ').toLowerCase();
}

// The search reads the query the way people type it: any case, accents or
// none, "&" or "and", words in any order ("oxford cancer" finds Oxford cancer companies).
const foldedText = foldCache(searchText);

// filters: { query, field, location, origin, investor, stage, quick: [keys], shortlistOnly }; shortlist: a Set of slugs.
export function matches(company, filters, shortlist, now = new Date()) {
  if (filters.field && company.field !== filters.field) return false;
  if (filters.origin && !matchesOrigin(company, filters.origin)) return false;
  if (filters.investor && !investorKeys(company).has(filters.investor)) return false;
  if ((filters.quick || []).some(key => QUICK_FILTERS[key] && !QUICK_FILTERS[key].test(company, now))) return false;
  if (filters.stage && company.stage !== filters.stage) return false;
  if (filters.location && !matchesLocation(company, filters.location)) return false;
  if (filters.shortlistOnly && !shortlist.has(company.slug)) return false;
  return !filters.query || matchesQuery(foldedText(company), filters.query);
}

const byName = (a, b) => a.name.localeCompare(b.name);
const teamSize = company => company.estimate.team.known ?? company.estimate.team.mid;
const regionRank = company => (company.region ? REGION_ORDER.indexOf(company.region) : REGION_ORDER.length);

export const DEFAULT_SORT = 'date';

export const SORTS = {
  date: (a, b) => (b.roundDate || '0').localeCompare(a.roundDate || '0') || byName(a, b),
  city: (a, b) => regionRank(a) - regionRank(b) || cityKey(a.city).localeCompare(cityKey(b.city)) || byName(a, b),
  area: (a, b) => fieldLabel(a).localeCompare(fieldLabel(b)) || byName(a, b),
  intern: (a, b) => b.estimate.internChance - a.estimate.internChance || byName(a, b),
  // Founder-confirmed "open to interns" first, then by internship chance.
  open: (a, b) => Number(Boolean(b.estimate.confirmedOpen)) - Number(Boolean(a.estimate.confirmedOpen))
    || b.estimate.internChance - a.estimate.internChance || byName(a, b),
  conf: (a, b) => b.estimate.confidence - a.estimate.confidence
    || b.estimate.internChance - a.estimate.internChance || byName(a, b),
  potential: (a, b) => b.estimate.potential - a.estimate.potential || byName(a, b),
  team: (a, b) => teamSize(b) - teamSize(a) || byName(a, b),
  name: byName,
};

// Headings shown in the list for sorts that fall into groups.
export const GROUP_LABELS = {
  date: company => (company.roundDate ? `Funded in ${company.roundDate.slice(0, 4)}` : 'Funding date not stated'),
  city: company => company.region || 'Region not stated',
  area: fieldLabel,
};

export function filterAndSort(companies, filters, shortlist) {
  return companies.filter(company => matches(company, filters, shortlist)).sort(SORTS[filters.sort] || SORTS[DEFAULT_SORT]);
}
