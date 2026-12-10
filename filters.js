// Filtering, sorting and grouping the company list. Pure functions: no DOM.

import { cityKey } from './format.js';
import { fieldLabel, REGION_ORDER } from './ui.js';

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
  ].join(' ').toLowerCase();
}

// filters: { query, field, location, stage, shortlistOnly }; shortlist: a Set of slugs.
export function matches(company, filters, shortlist) {
  if (filters.field && company.field !== filters.field) return false;
  if (filters.stage && company.stage !== filters.stage) return false;
  if (filters.location && !matchesLocation(company, filters.location)) return false;
  if (filters.shortlistOnly && !shortlist.has(company.slug)) return false;
  return !filters.query || searchText(company).includes(filters.query);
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
