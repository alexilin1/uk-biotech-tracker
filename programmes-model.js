// Programmes (internships and placements): dates, status badges, sorting,
// filtering and grouping. Pure functions: no DOM, so scripts and tests can use them.

import { PROGRAMMES, PROGRAMME_SECTORS, PROGRAMME_TYPES, PROGRAMME_FUNCTIONS } from './programmes.js';
import { foldCache, matchesQuery } from './forgiving.js';

export { PROGRAMMES, PROGRAMME_SECTORS, PROGRAMME_TYPES, PROGRAMME_FUNCTIONS };

const DAY = 86400000;
// "Closing in X days" (and the "Closing soon" group) covers the next four weeks.
export const CLOSING_SOON_DAYS = 28;
// "Opens soon" covers the next eight weeks; anything later is "Opens <month>".
export const OPENS_SOON_DAYS = 56;

// Today as a UTC midnight timestamp, so day counts don't drift with time zones.
export function startOfDay(now = new Date()) {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

// "2027-01-15" -> that day; "2027-01" -> the 1st (edge "start") or the last day
// (edge "end") of the month. Returns a UTC timestamp, or null.
export function parseProgrammeDate(value, edge = 'start') {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value || '');
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  if (day) return Date.UTC(year, month - 1, day);
  return edge === 'end' ? Date.UTC(year, month, 0) : Date.UTC(year, month - 1, 1);
}

export const isMonthOnly = value => /^\d{4}-\d{2}$/.test(value || '');

// "2027-01-15" -> "15 Jan 2027"; "2027-01" -> "Jan 2027".
export function formatProgrammeDate(value, fallback = 'Not published') {
  const time = parseProgrammeDate(value);
  if (time == null) return fallback;
  const options = isMonthOnly(value)
    ? { month: 'short', year: 'numeric', timeZone: 'UTC' }
    : { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' };
  return new Date(time).toLocaleDateString('en-GB', options);
}

// "2026-09" -> "Sept"; used for "Expected: usually opens Sept, closes Oct".
export function monthName(value) {
  const time = parseProgrammeDate(value);
  if (time == null) return '';
  const name = new Date(time).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  return name === 'Sep' ? 'Sept' : name;
}

export function expectedLabel(programme) {
  const window = programme.expectedWindow;
  if (!window) return '';
  const parts = [];
  if (window.opens) parts.push(`opens ${monthName(window.opens)}`);
  if (window.closes) parts.push(`closes ${monthName(window.closes)}`);
  return parts.length ? `Expected: usually ${parts.join(', ')}` : 'Expected';
}

// For a programme with its own dates (anything but "expected"), expectedWindow holds the
// likely window of the NEXT round (for example 2028–29), worked out from this round's real dates.
// For an "expected" programme it is this round's window, so there is no next-round window.
export function nextRoundWindow(programme) {
  if (programme.dateStatus === 'expected') return null;
  const window = programme.expectedWindow;
  return window && (window.opens || window.closes) ? window : null;
}

// "opens Sept 2027, closes Oct 2027"; '' when there is no next-round window.
export function nextRoundLabel(programme) {
  const window = nextRoundWindow(programme);
  if (!window) return '';
  const when = value => `${monthName(value)} ${value.slice(0, 4)}`;
  const parts = [];
  if (window.opens) parts.push(`opens ${when(window.opens)}`);
  if (window.closes) parts.push(`closes ${when(window.closes)}`);
  return parts.join(', ');
}

// Each status has a badge label, a group for the default sort and a colour key
// (styles.css: .deadline-<tone>).
export const STATUS_GROUPS = {
  closing: { order: 0, label: 'Closing soon' },
  open: { order: 1, label: 'Open now' },
  upcoming: { order: 2, label: 'Opens soon or expected' },
  unknown: { order: 3, label: 'Dates not published' },
  closed: { order: 4, label: 'Closed: kept for next year' },
};

const daysBetween = (from, to) => Math.round((to - from) / DAY);

function confirmedStatus(programme, today) {
  const opens = parseProgrammeDate(programme.opensDate, 'start');
  const closes = parseProgrammeDate(programme.closesDate, 'end');
  if (closes != null && closes < today) {
    return { key: 'closed', label: 'Closed', tone: 'closed', group: 'closed', sortTime: closes };
  }
  // A month-only opening date ("2026-12") stays "Opens Dec 2026" until the month ends,
  // because the page hasn't said which day it opens (even if a closing month is given).
  const opensMonthEnd = isMonthOnly(programme.opensDate) ? parseProgrammeDate(programme.opensDate, 'end') : null;
  if (opensMonthEnd != null && opens <= today && today <= opensMonthEnd) {
    return { key: 'opens-soon', label: `Opens ${formatProgrammeDate(programme.opensDate)}`, tone: 'upcoming', group: 'upcoming', sortTime: opens, days: 0 };
  }
  if (opens != null && opens > today) {
    const days = daysBetween(today, opens);
    const label = days <= OPENS_SOON_DAYS ? 'Opens soon' : `Opens ${formatProgrammeDate(programme.opensDate)}`;
    return { key: 'opens-soon', label, tone: 'upcoming', group: 'upcoming', sortTime: opens, days };
  }
  if (closes != null) {
    const days = daysBetween(today, closes);
    if (days <= CLOSING_SOON_DAYS) {
      const label = days === 0 ? 'Closes today' : `Closing in ${days} day${days === 1 ? '' : 's'}`;
      return { key: 'closing', label, tone: 'closing', group: 'closing', sortTime: closes, days };
    }
    return { key: 'open', label: 'Open', tone: 'open', group: 'open', sortTime: closes, days };
  }
  if (opens != null) return { key: 'open', label: 'Open', tone: 'open', group: 'open', sortTime: Infinity };
  return { key: 'unknown', label: 'Dates not published', tone: 'unknown', group: 'unknown', sortTime: Infinity };
}

function expectedStatus(programme, today) {
  const window = programme.expectedWindow || {};
  const opens = parseProgrammeDate(window.opens, 'start');
  const closes = parseProgrammeDate(window.closes, 'end');
  if (closes != null && closes < today) {
    return { key: 'expected-closed', label: 'Expected: probably closed', tone: 'closed', group: 'closed', sortTime: closes };
  }
  return { key: 'expected', label: 'Expected (not confirmed)', tone: 'expected', group: 'upcoming', sortTime: opens ?? closes ?? Infinity };
}

// The deadline badge for one programme, worked out from today's date.
export function programmeStatus(programme, now = new Date()) {
  const today = startOfDay(now);
  if (programme.applicationState === 'closed') {
    return { key: 'closed', label: 'Closed', tone: 'closed', group: 'closed', sortTime: -Infinity };
  }
  if (programme.dateStatus === 'confirmed') {
    const status = confirmedStatus(programme, today);
    // A confirmed future opening stands: a moved page doesn't cancel the programme.
    if (status.key === 'closed' || status.key === 'opens-soon' || !programme.sourceRemoved) return status;
  }
  // The advert has gone (404 or 410). Usually that means the company has stopped taking
  // applications, but it hasn't said so, so the badge states only what we saw.
  if (programme.sourceRemoved) {
    return { key: 'removed', label: 'Advert taken down', tone: 'closed', group: 'closed', sortTime: parseProgrammeDate(programme.sourceRemoved) };
  }
  if (programme.dateStatus === 'expected') return expectedStatus(programme, today);
  if (programme.dateStatus === 'rolling') {
    const opens = parseProgrammeDate(programme.opensDate, 'start');
    if (opens != null && opens > today) return confirmedStatus(programme, today);
    return { key: 'rolling', label: 'Rolling', tone: 'open', group: 'open', sortTime: Infinity };
  }
  return { key: 'unknown', label: 'Dates not published', tone: 'unknown', group: 'unknown', sortTime: Infinity };
}

// Where "Apply" goes. Never a taken-down advert: then the live careers page applyUrl
// was pointed at, else the employer's early-careers page, else nowhere ('').
export function applyTarget(programme) {
  if (!programme.sourceRemoved || programme.applyUrl !== programme.sourceUrl) return programme.applyUrl;
  return programme.careersHubUrl || '';
}

// Closing soonest first within each group; closed ones most recent first.
export function compareByDeadline(a, b, now = new Date()) {
  const sa = programmeStatus(a, now);
  const sb = programmeStatus(b, now);
  const groupDiff = STATUS_GROUPS[sa.group].order - STATUS_GROUPS[sb.group].order;
  if (groupDiff) return groupDiff;
  if (sa.sortTime !== sb.sortTime) {
    const direction = sa.group === 'closed' ? -1 : 1;
    return sa.sortTime < sb.sortTime ? -direction : direction;
  }
  return a.company.localeCompare(b.company) || a.programmeName.localeCompare(b.programmeName);
}

// ---------- Filters (kept in the URL, like the startup list) ----------

export const YEAR_GROUPS = {
  first: 'First year',
  second: 'Second year',
  penultimate: 'Penultimate year',
  final: 'Final year',
  graduate: 'Graduates',
};

// Toggle filters: each is on or off, kept in the URL as key=1.
export const PROGRAMME_TOGGLES = {
  paid: { label: 'Paid (published)', test: programme => Boolean(programme.pay) && !/not published/i.test(programme.pay) },
  intl: { label: 'International students eligible (stated)', test: programme => programme.internationalEligible === 'yes' },
  confirmed: { label: 'Confirmed dates only', test: programme => programme.dateStatus === 'confirmed' },
};

export const PROGRAMME_SORTS = {
  deadline: { label: 'Closing date' },
  company: { label: 'Company A–Z' },
  type: { label: 'Programme type' },
};

export const slugify = text => String(text).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Locations grouped for the filter: "Reading (hybrid)" files under "Reading".
export const locationKey = location => location.split(/ \(|,/)[0].trim();

export function locationOptions(programmes = PROGRAMMES) {
  const counts = new Map();
  for (const programme of programmes) {
    for (const key of new Set(programme.locations.map(locationKey))) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, count]) => ({ name, count }));
}

export const EMPTY_PROGRAMME_FILTERS = { q: '', type: '', function: '', sector: '', location: '', year: '', sort: 'deadline', paid: false, intl: false, confirmed: false };

const foldedProgramme = foldCache(programme => `${programme.company} ${programme.programmeName} ${programme.function || ''} ${programme.type || ''}`);
function matchesSearch(programme, query) {
  return !query || matchesQuery(foldedProgramme(programme), query);
}

export function matchesProgramme(programme, filters) {
  if (!matchesSearch(programme, filters.q)) return false;
  if (filters.type && programme.type !== filters.type) return false;
  if (filters.function && programme.function !== filters.function) return false;
  if (filters.sector && programme.companySector !== filters.sector) return false;
  if (filters.location && !programme.locations.some(location => locationKey(location) === filters.location)) return false;
  if (filters.year && !programme.eligibility.yearGroups.includes(filters.year)) return false;
  return Object.entries(PROGRAMME_TOGGLES).every(([key, toggle]) => !filters[key] || toggle.test(programme));
}

export function filterAndSortProgrammes(filters, programmes = PROGRAMMES, now = new Date()) {
  const list = programmes.filter(programme => matchesProgramme(programme, filters));
  const byDeadline = (a, b) => compareByDeadline(a, b, now);
  if (filters.sort === 'company') return list.sort((a, b) => a.company.localeCompare(b.company) || byDeadline(a, b));
  if (filters.sort === 'type') return list.sort((a, b) => PROGRAMME_TYPES.indexOf(a.type) - PROGRAMME_TYPES.indexOf(b.type) || byDeadline(a, b));
  return list.sort(byDeadline);
}

// ---------- Companies ----------

export function programmeCompanies(programmes = PROGRAMMES) {
  const companies = new Map();
  for (const programme of programmes) {
    if (!companies.has(programme.companySlug)) {
      companies.set(programme.companySlug, { slug: programme.companySlug, name: programme.company, sector: programme.companySector, programmes: [] });
    }
    companies.get(programme.companySlug).programmes.push(programme);
  }
  return [...companies.values()];
}

export const findProgramme = id => PROGRAMMES.find(programme => programme.id === id);
export const findProgrammeCompany = slug => programmeCompanies().find(company => company.slug === slug);

// ---------- Timeline ----------

// The months a programme's application window touches, as "YYYY-MM" keys, with
// whether each is confirmed or expected. Used by the month-by-month strip.
export function applicationWindow(programme) {
  if (programme.dateStatus === 'confirmed' || programme.dateStatus === 'rolling') {
    return { opens: programme.opensDate, closes: programme.closesDate, certainty: 'confirmed' };
  }
  if (programme.dateStatus === 'expected' && programme.expectedWindow) {
    return { opens: programme.expectedWindow.opens, closes: programme.expectedWindow.closes, certainty: 'expected' };
  }
  return { opens: '', closes: '', certainty: 'unknown' };
}

export const monthKey = time => new Date(time).toISOString().slice(0, 7);

// Twelve month keys starting from the month before today's.
export function timelineMonths(now = new Date(), count = 12) {
  const months = [];
  for (let i = -1; i < count - 1; i += 1) months.push(monthKey(Date.UTC(now.getFullYear(), now.getMonth() + i, 1)));
  return months;
}
