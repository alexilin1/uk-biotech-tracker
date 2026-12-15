// "What's new": the kinds of change in data/changes.json and how they're grouped
// by week. Pure functions, shared by the #/new page, scripts/build-changes.mjs
// (which also writes feed.xml) and the weekly email digest.

export const CHANGE_KINDS = {
  'company-added': { label: 'New startups', one: 'New startup', type: 'startup' },
  round: { label: 'New funding rounds', one: 'New funding round', type: 'startup' },
  hiring: { label: 'Hiring news', one: 'Hiring news', type: 'startup' },
  website: { label: 'Websites confirmed', one: 'Website confirmed', type: 'startup' },
  careers: { label: 'Careers pages found', one: 'Careers page found', type: 'startup' },
  'programme-added': { label: 'New internships and placements', one: 'New internship or placement', type: 'programme' },
  'applications-open': { label: 'Applications opened', one: 'Applications opened', type: 'programme' },
  'dates-confirmed': { label: 'Dates confirmed', one: 'Dates confirmed', type: 'programme' },
  'advert-removed': { label: 'Adverts taken down', one: 'Advert taken down', type: 'programme' },
  // From the placement agents (data/found-postings.json).
  'posting-found': { label: 'New adverts found', one: 'New advert found', type: 'programme' },
  'closing-soon': { label: 'Closing in the next two weeks', one: 'Closing soon', type: 'programme' },
};

// The order kinds are shown in, most useful first.
export const KIND_ORDER = ['closing-soon', 'applications-open', 'posting-found', 'programme-added', 'round', 'company-added', 'hiring', 'dates-confirmed', 'careers', 'website', 'advert-removed'];

const DAY = 86400000;
const parseDay = iso => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const isoDay = time => new Date(time).toISOString().slice(0, 10);

// The Monday of the week a YYYY-MM-DD date falls in.
export function weekOf(iso) {
  const time = parseDay(iso);
  const weekday = (new Date(time).getUTCDay() + 6) % 7;
  return isoDay(time - weekday * DAY);
}

// "Week of 7 Dec 2026"
export function weekLabel(monday) {
  const date = new Date(parseDay(monday));
  return `Week of ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`;
}

export const itemHref = item => (item.itemType === 'programme' ? `#/programmes/${item.itemId}` : `#/company/${item.itemId}`);

// [{ week, groups: [{ kind, label, items }] }], newest week first.
export function groupByWeek(items) {
  const weeks = new Map();
  for (const item of items) {
    const week = weekOf(item.date);
    if (!weeks.has(week)) weeks.set(week, new Map());
    const kinds = weeks.get(week);
    if (!kinds.has(item.kind)) kinds.set(item.kind, []);
    kinds.get(item.kind).push(item);
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([week, kinds]) => ({
      week,
      groups: KIND_ORDER.filter(kind => kinds.has(kind)).map(kind => ({
        kind,
        label: CHANGE_KINDS[kind].label,
        items: kinds.get(kind).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title)),
      })),
    }));
}

// Items from the last `days` days up to `today` (YYYY-MM-DD).
export function recentItems(items, today, days = 7) {
  const from = isoDay(parseDay(today) - days * DAY);
  return items.filter(item => item.date > from && item.date <= today);
}

// One line per group for feeds and emails: "Websites confirmed: 41 startups"
// or the names when there are few.
export function groupSummary(group, max = 5) {
  const names = group.items.map(item => item.title);
  if (names.length <= max) return `${group.label}: ${names.join(', ')}`;
  return `${group.label}: ${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}
